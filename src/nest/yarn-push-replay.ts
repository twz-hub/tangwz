import {
  YARN_PUSH_DIRECTIONS, YARN_PUSH_MAX_MOVES, createYarnPushRound, dailyYarnPushBoard,
  getYarnPushBoard, moveYarnPush, yarnPushDay,
  type YarnPushBoard, type YarnPushBoardId, type YarnPushDirection,
  type YarnPushPhase, type YarnPushRound,
} from './yarn-push.ts'

export interface YarnPushReplayFrame {
  readonly index: number
  readonly player: number
  readonly crates: readonly number[]
  readonly pushes: number
  readonly placed: number
  readonly direction: YarnPushDirection | null
  readonly directionLabel: string
  readonly kind: 'start' | 'walk' | 'push'
  readonly label: string
  readonly playerFrom: number | null
  readonly crateFrom: number | null
  readonly crateTo: number | null
  readonly newlyPlaced: readonly number[]
}

export interface YarnPushReplay {
  readonly boardId: YarnPushBoardId
  readonly day: string | null
  readonly phase: Exclude<YarnPushPhase, 'expired'>
  readonly moves: number
  readonly pushes: number
  readonly frames: readonly YarnPushReplayFrame[]
}

export type YarnPushReplayAction = 'first' | 'previous' | 'next' | 'last'

export interface YarnPushReplayNavigation {
  readonly index: number
  readonly count: number
  readonly canPrevious: boolean
  readonly canNext: boolean
  readonly first: number
  readonly previous: number
  readonly next: number
  readonly last: number
}

interface Pose {
  readonly player: number
  readonly crates: readonly number[]
  readonly pushes: number
}

function validPose(value: unknown, board: YarnPushBoard): value is Pose {
  if (!value || typeof value !== 'object') return false
  const pose = value as Pose
  const validCell = (cell: number): boolean => Number.isSafeInteger(cell)
    && cell >= 0 && cell < board.width * board.height && !board.walls.includes(cell)
  return validCell(pose.player)
    && Array.isArray(pose.crates)
    && pose.crates.length === board.crates.length
    && pose.crates.every(validCell)
    && new Set(pose.crates).size === pose.crates.length
    && !pose.crates.includes(pose.player)
    && Number.isSafeInteger(pose.pushes)
    && pose.pushes >= 0 && pose.pushes <= YARN_PUSH_MAX_MOVES
}

function samePose(left: Pose, right: Pose): boolean {
  return left.player === right.player && left.pushes === right.pushes
    && left.crates.length === right.crates.length
    && left.crates.every((cell, index) => cell === right.crates[index])
}

function directionBetween(board: YarnPushBoard, from: number, to: number): YarnPushDirection | null {
  const dx = to % board.width - from % board.width
  const dy = Math.floor(to / board.width) - Math.floor(from / board.width)
  return YARN_PUSH_DIRECTIONS.find(step => step.dx === dx && step.dy === dy)?.id ?? null
}

function frameFor(round: YarnPushRound, board: YarnPushBoard, direction: YarnPushDirection | null,
  previous: YarnPushRound | null): YarnPushReplayFrame {
  const pushed = previous !== null && round.pushes > previous.pushes
  const kind = direction === null ? 'start' : pushed ? 'push' : 'walk'
  const directionLabel = YARN_PUSH_DIRECTIONS.find(step => step.id === direction)?.label ?? ''
  const crateFrom = pushed && previous ? previous.crates.find(cell => !round.crates.includes(cell)) ?? null : null
  const crateTo = pushed && previous ? round.crates.find(cell => !previous.crates.includes(cell)) ?? null : null
  const newlyPlaced = previous
    ? round.crates.filter(cell => board.targets.includes(cell) && !previous.crates.some(prior => board.targets.includes(prior) && prior === cell))
    : round.crates.filter(cell => board.targets.includes(cell))
  return Object.freeze({
    index: round.moves,
    player: round.player,
    crates: Object.freeze([...round.crates]),
    pushes: round.pushes,
    placed: round.crates.filter(cell => board.targets.includes(cell)).length,
    direction,
    directionLabel,
    kind,
    label: kind === 'start' ? '起始位置' : `${directionLabel}${pushed ? '推动毛线箱' : '走一步'}`,
    playerFrom: previous?.player ?? null,
    crateFrom,
    crateTo,
    newlyPlaced: Object.freeze(newlyPlaced),
  })
}

// A projection of the retained undo path, not a second game engine. Validate
// every transition with the canonical mover. No frame can be applied to a game.
// This also rejects truncated, reordered or invented history instead of silently
// treating it as a valid path. Work is bounded to 100 moves on a 6 × 6 board.
export function createYarnPushReplay(value: unknown): YarnPushReplay | null {
  if (!value || typeof value !== 'object') return null
  const source = value as YarnPushRound
  const board = getYarnPushBoard(source.boardId)
  if (!board || !validPose(source, board)) return null
  if (!Number.isSafeInteger(source.moves) || source.moves < 1 || source.moves > YARN_PUSH_MAX_MOVES) return null
  if (!Array.isArray(source.history) || source.history.length !== source.moves) return null
  if (source.day !== null && (typeof source.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(source.day))) return null
  if (!['playing', 'won', 'exhausted'].includes(source.phase)) return null
  if (source.day !== null) {
    const parsedDay = new Date(`${source.day}T12:00:00`)
    if (!Number.isFinite(parsedDay.getTime()) || yarnPushDay(parsedDay) !== source.day
      || dailyYarnPushBoard(parsedDay)?.id !== board.id) return null
  }
  let cursor = createYarnPushRound(board.id)!
  if (!validPose(source.history[0], board) || !samePose(cursor, source.history[0]!)) return null
  const frames: YarnPushReplayFrame[] = [frameFor(cursor, board, null, null)]
  for (let index = 1; index <= source.moves; index++) {
    const pose = index === source.moves ? source : source.history[index]
    if (!validPose(pose, board)) return null
    const direction = directionBetween(board, cursor.player, pose.player)
    if (!direction) return null
    const next = moveYarnPush(cursor, direction)
    if (next === cursor || !samePose(next, pose)) return null
    frames.push(frameFor(next, board, direction, cursor))
    cursor = next
  }
  if (cursor.phase !== source.phase || cursor.moves !== source.moves) return null
  return Object.freeze({
    boardId: board.id,
    day: source.day,
    phase: source.phase as YarnPushReplay['phase'],
    moves: source.moves,
    pushes: source.pushes,
    frames: Object.freeze(frames),
  })
}

export function yarnPushReplayFrame(replay: YarnPushReplay | null, index: number): YarnPushReplayFrame | null {
  if (!replay || !Number.isSafeInteger(index) || index < 0 || index >= replay.frames.length) return null
  return replay.frames[index] ?? null
}

export function yarnPushReplayNavigation(replay: YarnPushReplay | null, index: number): YarnPushReplayNavigation | null {
  if (!yarnPushReplayFrame(replay, index)) return null
  const count = replay!.frames.length
  return Object.freeze({
    index,
    count,
    canPrevious: index > 0,
    canNext: index < count - 1,
    first: 0,
    previous: Math.max(0, index - 1),
    next: Math.min(count - 1, index + 1),
    last: count - 1,
  })
}

export function moveYarnPushReplay(replay: YarnPushReplay | null, index: number,
  action: YarnPushReplayAction): number | null {
  const navigation = yarnPushReplayNavigation(replay, index)
  if (!navigation) return null
  switch (action) {
    case 'first': return navigation.first
    case 'previous': return navigation.previous
    case 'next': return navigation.next
    case 'last': return navigation.last
    default: return null
  }
}

/** Move a bounded number of manual frames; it never creates or applies a game pose. */
export function moveYarnPushReplayBy(replay: YarnPushReplay | null, index: number, delta: number): number | null {
  const navigation = yarnPushReplayNavigation(replay, index)
  if (!navigation || !Number.isSafeInteger(delta)) return null
  return Math.max(navigation.first, Math.min(navigation.last, index + delta))
}

export function yarnPushReplayStatus(replay: YarnPushReplay | null, index: number): string {
  const frame = yarnPushReplayFrame(replay, index)
  if (!frame) return '没有可回看的本局步骤。'
  const board = getYarnPushBoard(replay!.boardId)!
  const step = frame.index === 0 ? '起点' : `第 ${frame.index} 步：${frame.label}`
  return `${board.label}复盘，${step}；共 ${replay!.moves} 步中的 ${frame.index} 步，`
    + `累计推动 ${frame.pushes} 次，已归位 ${frame.placed} / ${board.targets.length} 箱。回看不会改变当前局面。`
}

export function yarnPushReplayCellLabel(replay: YarnPushReplay | null, index: number, cell: number): string {
  const frame = yarnPushReplayFrame(replay, index)
  const board = replay && getYarnPushBoard(replay.boardId)
  if (!frame || !board || !Number.isSafeInteger(cell) || cell < 0 || cell >= board.width * board.height) return ''
  const prefix = `复盘第 ${index} 步，第 ${Math.floor(cell / board.width) + 1} 行第 ${cell % board.width + 1} 列：`
  if (board.walls.includes(cell)) return `${prefix}墙`
  const target = board.targets.includes(cell)
  if (frame.crates.includes(cell)) return `${prefix}${target ? '毛线已归位' : '毛线箱'}`
  if (frame.player === cell) return `${prefix}麦麦${target ? '，目标垫' : ''}`
  return `${prefix}${target ? '目标垫' : '通道'}`
}
