export type YarnPushDirection = 'up' | 'right' | 'down' | 'left'
export type YarnPushBoardId = 'porch' | 'window' | 'alcove'
export type YarnPushPhase = 'playing' | 'won' | 'exhausted' | 'expired'
export const YARN_PUSH_MAX_MOVES = 100
export const YARN_PUSH_SCORE_LIMIT = 5
export const YARN_PUSH_DIRECTIONS = Object.freeze([
  Object.freeze({ id: 'up' as const, label: '向上', dx: 0, dy: -1 }),
  Object.freeze({ id: 'right' as const, label: '向右', dx: 1, dy: 0 }),
  Object.freeze({ id: 'down' as const, label: '向下', dx: 0, dy: 1 }),
  Object.freeze({ id: 'left' as const, label: '向左', dx: -1, dy: 0 }),
])
export interface YarnPushBoard {
  readonly id: YarnPushBoardId
  readonly label: string
  readonly width: number
  readonly height: number
  readonly walls: readonly number[]
  readonly targets: readonly number[]
  readonly crates: readonly number[]
  readonly player: number
}
interface YarnPushPose {
  readonly player: number
  readonly crates: readonly number[]
  readonly pushes: number
}
export interface YarnPushRound extends YarnPushPose {
  readonly boardId: YarnPushBoardId
  readonly day: string | null
  readonly moves: number
  readonly phase: YarnPushPhase
  readonly history: readonly YarnPushPose[]
}
export interface YarnPushScore {
  readonly boardId: YarnPushBoardId
  readonly moves: number
  readonly pushes: number
}

function authoredBoard(id: YarnPushBoardId, label: string, rows: readonly string[]): YarnPushBoard {
  const width = rows[0]!.length
  const walls: number[] = [], targets: number[] = [], crates: number[] = [], players: number[] = []
  rows.forEach((row, y) => {
    if (row.length !== width) throw new Error('Uneven yarn-push board')
    Array.from(row).forEach((cell, x) => {
      const index = y * width + x
      if (!'# .@$'.includes(cell)) throw new Error('Unknown yarn-push cell')
      if (cell === '#') walls.push(index)
      if (cell === '.') targets.push(index)
      if (cell === '$') crates.push(index)
      if (cell === '@') players.push(index)
      if ((x === 0 || y === 0 || x === width - 1 || y === rows.length - 1) && cell !== '#') {
        throw new Error('Open yarn-push boundary')
      }
    })
  })
  if (players.length !== 1 || !crates.length || crates.length !== targets.length) throw new Error('Invalid yarn-push actors')
  return Object.freeze({ id, label, width, height: rows.length,
    walls: Object.freeze(walls), targets: Object.freeze(targets), crates: Object.freeze(crates), player: players[0]!,
  })
}
// Fixed, authored puzzles. The local daily choice rotates these three boards;
// it is neither a generated daily puzzle nor an online competition.
export const YARN_PUSH_BOARDS: readonly YarnPushBoard[] = Object.freeze([
  authoredBoard('porch', '门廊归位', ['######', '# . .#', '# $ $#', '# @  #', '#    #', '######']),
  authoredBoard('window', '窗边转弯', ['######', '# .  #', '# $ .#', '#  $ #', '# @  #', '######']),
  authoredBoard('alcove', '休息角', ['######', '# .. #', '#    #', '# $$ #', '#  @ #', '######']),
])
export function getYarnPushBoard(id: unknown): YarnPushBoard | null {
  return YARN_PUSH_BOARDS.find(board => board.id === id) ?? null
}

export function yarnPushDay(date: Date): string | null {
  const year = date.getFullYear(), month = date.getMonth(), day = date.getDate()
  if (![year, month, day].every(Number.isInteger) || year < 1 || year > 9999) return null
  return `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}
export function dailyYarnPushBoard(date: Date): YarnPushBoard | null {
  const day = yarnPushDay(date)
  if (!day) return null
  // A civil-date hash, independent of timezone offsets and DST-length days.
  let seed = 0
  for (const character of day) seed = (seed * 31 + character.charCodeAt(0)) >>> 0
  return YARN_PUSH_BOARDS[seed % YARN_PUSH_BOARDS.length]!
}
export function createYarnPushRound(id: unknown, date?: Date): YarnPushRound | null {
  const board = getYarnPushBoard(id)
  const day = date ? yarnPushDay(date) : null
  if (!board || (date && (!day || dailyYarnPushBoard(date)?.id !== id))) return null
  return Object.freeze({ boardId: board.id, day, player: board.player, crates: board.crates,
    pushes: 0, moves: 0, phase: 'playing', history: Object.freeze([]),
  })
}
function currentDay(round: YarnPushRound, date?: Date): boolean {
  // Date-less model calls cannot prove rollover; only expire when a caller
  // supplies the current civil date and it differs from the round snapshot.
  return round.day === null || date === undefined || yarnPushDay(date) === round.day
}
export function refreshYarnPushRound(round: YarnPushRound, date?: Date): YarnPushRound {
  if (round.phase === 'expired' || currentDay(round, date)) return round
  // Expired boards cannot be revived by changing the browser clock backwards.
  return Object.freeze({ ...round, phase: 'expired', history: Object.freeze([]) })
}
function neighbour(board: YarnPushBoard, index: number, direction: YarnPushDirection): number | null {
  const step = YARN_PUSH_DIRECTIONS.find(value => value.id === direction)
  if (!step) return null
  const x = index % board.width + step.dx, y = Math.floor(index / board.width) + step.dy
  if (x < 0 || y < 0 || x >= board.width || y >= board.height) return null
  const target = y * board.width + x
  return board.walls.includes(target) ? null : target
}
export interface YarnPushMoveGuide {
  readonly direction: YarnPushDirection
  readonly next: number | null
  readonly destination: number | null
  readonly kind: 'walk' | 'push' | 'blocked' | 'inactive'
  readonly label: string
  readonly corner: boolean
}
function isWallCorner(board: YarnPushBoard, index: number): boolean {
  if (board.targets.includes(index)) return false
  const vertical = neighbour(board, index, 'up') === null || neighbour(board, index, 'down') === null
  const horizontal = neighbour(board, index, 'left') === null || neighbour(board, index, 'right') === null
  return vertical && horizontal
}
// This guide describes one immediate move, not a solver or a promise that the
// remaining puzzle is solvable. A corner warning never blocks an otherwise legal push.
export function getYarnPushMoveGuide(round: YarnPushRound, direction: YarnPushDirection, date?: Date): YarnPushMoveGuide {
  const step = YARN_PUSH_DIRECTIONS.find(value => value.id === direction)
  const board = getYarnPushBoard(round.boardId)
  const guide = (kind: YarnPushMoveGuide['kind'], label: string, next: number | null = null,
    destination: number | null = null, corner = false): YarnPushMoveGuide =>
    Object.freeze({ direction, kind, label, next, destination, corner })
  if (!step || !board) return guide('blocked', '方向无效。')
  if (!currentDay(round, date) || round.phase === 'expired') return guide('inactive', '日期已变化，请重新开始今天的题目。')
  if (round.phase === 'won') return guide('inactive', '本局已经全部归位。')
  if (round.phase === 'exhausted') return guide('inactive', '本局步数已用完，可撤回或重新开始。')
  const next = neighbour(board, round.player, direction)
  if (next === null) return guide('blocked', `${step.label}是墙，位置未改变。`)
  if (!round.crates.includes(next)) return guide('walk', `${step.label}走一步。`, next)
  const destination = neighbour(board, next, direction)
  if (destination === null) return guide('blocked', `${step.label}的毛线箱后面是墙，不能推动。`)
  if (round.crates.includes(destination)) return guide('blocked', `${step.label}的毛线箱后面还有箱子，不能连推。`)
  const corner = isWallCorner(board, destination)
  return guide('push', `${step.label}推动毛线箱${corner ? '；将进入非目标墙角，可用撤回恢复' : ''}。`, next, destination, corner)
}
export function yarnPushRoundSummary(round: YarnPushRound): string {
  const board = getYarnPushBoard(round.boardId)
  if (!board) return '题目不可用。'
  const placed = round.crates.filter(cell => board.targets.includes(cell)).length
  const position = `麦麦位于第 ${Math.floor(round.player / board.width) + 1} 行第 ${round.player % board.width + 1} 列`
  return `${board.label}：已归位 ${placed} / ${board.targets.length} 箱；${position}；${round.moves} / ${YARN_PUSH_MAX_MOVES} 步，推动 ${round.pushes} 次。`
}
export function moveYarnPush(round: YarnPushRound, direction: YarnPushDirection, date?: Date): YarnPushRound {
  const fresh = refreshYarnPushRound(round, date)
  if (fresh !== round || round.phase !== 'playing') return fresh
  const board = getYarnPushBoard(round.boardId)
  if (!board) return round
  const guide = getYarnPushMoveGuide(round, direction, date)
  if (guide.kind === 'blocked' || guide.kind === 'inactive' || guide.next === null) return round
  const next = guide.next, crateIndex = round.crates.indexOf(next)
  const crates = guide.kind === 'push'
    ? Object.freeze(round.crates.map((cell, index) => index === crateIndex ? guide.destination! : cell))
    : round.crates
  const moves = round.moves + 1
  const won = crates.every(cell => board.targets.includes(cell))
  const previous = Object.freeze({ player: round.player, crates: round.crates, pushes: round.pushes })
  return Object.freeze({ ...round, player: next, crates, moves, pushes: round.pushes + Number(crateIndex >= 0),
    phase: won ? 'won' : moves >= YARN_PUSH_MAX_MOVES ? 'exhausted' : 'playing',
    history: Object.freeze([...round.history, previous]),
  })
}
export function undoYarnPush(round: YarnPushRound, date?: Date): YarnPushRound {
  const fresh = refreshYarnPushRound(round, date)
  if (fresh !== round || round.phase === 'won' || round.phase === 'expired') return fresh
  const previous = round.history.at(-1)
  if (!previous) return round
  return Object.freeze({ ...round, ...previous, moves: round.moves - 1, phase: 'playing',
    history: Object.freeze(round.history.slice(0, -1)),
  })
}
export function yarnPushCellLabel(round: YarnPushRound, index: number): string {
  const board = getYarnPushBoard(round.boardId)
  if (!board || !Number.isInteger(index) || index < 0 || index >= board.width * board.height) return ''
  const prefix = `第 ${Math.floor(index / board.width) + 1} 行第 ${index % board.width + 1} 列：`
  if (board.walls.includes(index)) return `${prefix}墙`
  const goal = board.targets.includes(index)
  if (round.crates.includes(index)) return `${prefix}${goal ? '毛线已归位' : '毛线箱'}`
  if (round.player === index) return `${prefix}麦麦${goal ? '，目标垫' : ''}`
  return `${prefix}${goal ? '目标垫' : '通道'}`
}
export function recordYarnPushScore(scores: readonly YarnPushScore[], round: YarnPushRound): readonly YarnPushScore[] {
  const board = getYarnPushBoard(round.boardId)
  if (round.phase !== 'won' || !board || !Number.isInteger(round.moves) || !Number.isInteger(round.pushes)
    || round.moves < 1 || round.moves > YARN_PUSH_MAX_MOVES || round.pushes < 1 || round.pushes > round.moves
    || round.crates.length !== board.targets.length || new Set(round.crates).size !== board.targets.length
    || !round.crates.every(cell => board.targets.includes(cell))) return scores
  const score = Object.freeze({ boardId: round.boardId, moves: round.moves, pushes: round.pushes })
  return Object.freeze([...scores, score].slice(-YARN_PUSH_SCORE_LIMIT))
}
export function rankYarnPushScores(scores: readonly YarnPushScore[], id: YarnPushBoardId): readonly YarnPushScore[] {
  // Compare only the same fixed board, never scores from different puzzles.
  return Object.freeze(scores.filter(score => score.boardId === id)
    .sort((a, b) => a.moves - b.moves || a.pushes - b.pushes))
}
