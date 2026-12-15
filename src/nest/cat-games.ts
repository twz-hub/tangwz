// Entirely local, deterministic rules: dates are explicit inputs; no timers, persistence or scene dependencies.
import { isGameRecord } from './game-record.ts'

export type CatGameId = 'memory' | 'sequence' | 'memory-challenge'
export type MemoryPairId = 'cat' | 'yarn' | 'fish' | 'paw' | 'leaf' | 'bell'
export const MEMORY_PAIRS: ReadonlyArray<Readonly<{ id: MemoryPairId; label: string; path: string }>> = Object.freeze([
  Object.freeze({ id: 'cat', label: '麦麦', path: 'M4 11 3 3l6 4h6l6-4-1 8v5c0 4-16 4-16 0v-5Zm4 1h1v2H8Zm7 0h1v2h-1Zm-5 4h4l-2 2-2-2Z' }),
  Object.freeze({ id: 'yarn', label: '毛线球', path: 'M12 3a9 9 0 1 0 9 9 9 9 0 0 0-9-9Zm-6 5c4 0 8 3 10 8M4 12c4 0 7 2 9 6M10 4c-1 4 1 8 5 10m0-9c-3 4-2 7 3 10m0 3c4 0 4 4 1 4' }),
  Object.freeze({ id: 'fish', label: '小鱼', path: 'M3 12c5-8 10-8 15-2l4-4v12l-4-4c-5 6-10 6-15-2Zm5-2h1' }),
  Object.freeze({ id: 'paw', label: '爪印', path: 'M8 14c-4 5-1 8 4 6 5 2 8-1 4-6-2-3-6-3-8 0ZM5 8c-3 0-3 5 0 5s3-5 0-5Zm5-5c-3 0-3 6 0 6s3-6 0-6Zm5 0c-3 0-3 6 0 6s3-6 0-6Zm5 5c-3 0-3 5 0 5s3-5 0-5Z' }),
])
export const MEMORY_PAIR_COUNT = 4
export const MEMORY_CHALLENGE_PAIRS: ReadonlyArray<Readonly<{ id: MemoryPairId; label: string; path: string }>> = Object.freeze([
  ...MEMORY_PAIRS,
  Object.freeze({ id: 'leaf' as const, label: '小叶子', path: 'M20 4C10 4 4 8 4 14c0 4 4 6 8 4 5-3 7-8 8-14ZM5 20c3-5 7-8 12-11' }),
  Object.freeze({ id: 'bell' as const, label: '小铃铛', path: 'M6 16V10a6 6 0 0 1 12 0v6l2 3H4l2-3Zm4 5a2 2 0 0 0 4 0' }),
])
export const MEMORY_CHALLENGE_MAX_MOVES = 24
export interface MemoryCard {
  readonly id: number
  readonly pair: MemoryPairId
}
export interface MemoryRound {
  readonly cards: readonly MemoryCard[]
  readonly revealed: readonly number[]
  readonly matched: readonly number[]
  readonly moves: number
  /** Consecutive correct pairs within this round; a mismatch resets only this streak. */
  readonly streak: number
  readonly bestStreak: number
  readonly phase: 'playing' | 'mismatch' | 'won' | 'exhausted'
}

function snapshot(round: MemoryRound): MemoryRound {
  return Object.freeze({ ...round, revealed: Object.freeze([...round.revealed]), matched: Object.freeze([...round.matched]) })
}

/** Exactly eight cards and seven Fisher–Yates swaps, even for seed zero. */
export function createMemoryRound(seed: number): MemoryRound {
  return shuffledMemoryRound(seed, MEMORY_PAIRS)
}

function shuffledMemoryRound(seed: number, pairs: typeof MEMORY_PAIRS): MemoryRound {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('Memory seed must be a uint32')
  let value = seed >>> 0
  const random = (): number => {
    value = (value + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(value ^ (value >>> 15), value | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 0x100000000
  }
  const cards: MemoryCard[] = pairs.flatMap((pair, index) => [0, 1].map(copy => Object.freeze({ id: index * 2 + copy, pair: pair.id })))
  for (let index = cards.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1))
    ;[cards[index], cards[other]] = [cards[other]!, cards[index]!]
  }
  return snapshot({ cards: Object.freeze(cards), revealed: [], matched: [], moves: 0, streak: 0, bestStreak: 0, phase: 'playing' })
}

/** Invalid, already visible, matched, pending-mismatch and post-win flips are no-ops. */
export function flipMemoryCard(round: MemoryRound, index: number): MemoryRound {
  if (round.phase !== 'playing' || !Number.isInteger(index) || index < 0 || index >= round.cards.length || round.matched.includes(index) || round.revealed.includes(index)) return round
  if (round.revealed.length === 0) return snapshot({ ...round, revealed: [index] })
  const first = round.revealed[0]!
  const moves = Math.min(Number.MAX_SAFE_INTEGER, round.moves + 1)
  if (round.cards[first]!.pair !== round.cards[index]!.pair) return snapshot({ ...round, revealed: [first, index], moves, streak: 0, phase: 'mismatch' })
  const matched = [...round.matched, first, index]
  const streak = Math.min(round.cards.length / 2, round.streak + 1)
  return snapshot({ ...round, matched, revealed: [], moves, streak, bestStreak: Math.max(round.bestStreak, streak), phase: matched.length === round.cards.length ? 'won' : 'playing' })
}

/** Mismatches stay face up until the player explicitly continues; no speed requirement. */
export function concealMemoryMismatch(round: MemoryRound): MemoryRound {
  return round.phase === 'mismatch' ? snapshot({ ...round, revealed: [], phase: 'playing' }) : round
}

export interface MemoryChallengeRound extends MemoryRound {
  readonly maxMoves: typeof MEMORY_CHALLENGE_MAX_MOVES
}
function challengeSnapshot(round: MemoryChallengeRound): MemoryChallengeRound {
  return Object.freeze({ ...round, revealed: Object.freeze([...round.revealed]), matched: Object.freeze([...round.matched]) })
}
/** Separate six-pair challenge; no effect on canonical four-pair history or badges. */
export function createMemoryChallengeRound(seed: number): MemoryChallengeRound {
  const base = shuffledMemoryRound(seed, MEMORY_CHALLENGE_PAIRS)
  return challengeSnapshot({ ...base, maxMoves: MEMORY_CHALLENGE_MAX_MOVES })
}
export function flipMemoryChallengeCard(round: MemoryChallengeRound, index: number): MemoryChallengeRound {
  if (round.phase !== 'playing') return round
  const next = flipMemoryCard(round, index)
  if (next === round) return round
  if (next.phase !== 'won' && next.moves >= round.maxMoves) return challengeSnapshot({ ...next, maxMoves: round.maxMoves, phase: 'exhausted' })
  return challengeSnapshot({ ...next, maxMoves: round.maxMoves })
}
export function concealMemoryChallengeMismatch(round: MemoryChallengeRound): MemoryChallengeRound {
  const next = concealMemoryMismatch(round)
  return next === round ? round : challengeSnapshot({ ...next, maxMoves: round.maxMoves })
}

export const MAZE_SIZE = 5
export const MAZE_START = 20
export const MAZE_MAX_MOVES = 24
export const MAZE_WALLS: ReadonlySet<number> = new Set([2, 7, 12, 17])
export interface MazeRound {
  readonly position: number
  readonly treats: readonly number[]
  readonly collected: readonly number[]
  readonly moves: number
  readonly phase: 'playing' | 'won' | 'exhausted'
}
function mazeSnapshot(round: MazeRound): MazeRound {
  return Object.freeze({ ...round, treats: Object.freeze([...round.treats]), collected: Object.freeze([...round.collected]) })
}
/** Three deterministic targets in the existing room grid. The board is never stored. */
export function createMazeRound(seed = 1): MazeRound {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('Maze seed must be a uint32')
  const candidates = Array.from({ length: MAZE_SIZE * MAZE_SIZE }, (_, index) => index)
    .filter(index => index !== MAZE_START && !MAZE_WALLS.has(index))
  let state = seed >>> 0
  for (let index = candidates.length - 1; index > 0; index--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const other = state % (index + 1)
    ;[candidates[index], candidates[other]] = [candidates[other]!, candidates[index]!]
  }
  return mazeSnapshot({ position: MAZE_START, treats: candidates.slice(0, 3), collected: [], moves: 0, phase: 'playing' })
}
export function moveMazeCat(round: MazeRound, direction: 'up' | 'right' | 'down' | 'left'): MazeRound {
  if (round.phase !== 'playing') return round
  const delta = direction === 'up' ? -MAZE_SIZE : direction === 'right' ? 1 : direction === 'down' ? MAZE_SIZE : direction === 'left' ? -1 : 0
  const next = round.position + delta
  if (!delta || next < 0 || next >= MAZE_SIZE * MAZE_SIZE || (Math.abs(delta) === 1 && Math.floor(next / MAZE_SIZE) !== Math.floor(round.position / MAZE_SIZE)) || MAZE_WALLS.has(next)) return round
  const moves = round.moves + 1
  const collected = round.treats.includes(next) && !round.collected.includes(next) ? [...round.collected, next] : [...round.collected]
  return mazeSnapshot({ position: next, treats: [...round.treats], collected, moves,
    phase: collected.length === round.treats.length ? 'won' : moves >= MAZE_MAX_MOVES ? 'exhausted' : 'playing' })
}

export const SLIDING_MAX_MOVES = 120
export interface SlidingRound {
  readonly tiles: readonly number[]
  readonly moves: number
  readonly phase: 'playing' | 'won' | 'exhausted'
}
function slidingSnapshot(tiles: number[], moves: number): SlidingRound {
  return Object.freeze({ tiles: Object.freeze(tiles), moves,
    phase: tiles.every((tile, index) => tile === (index + 1) % 9) ? 'won' : moves >= SLIDING_MAX_MOVES ? 'exhausted' : 'playing' })
}
/** Shuffle using legal moves only; no unsolvable permutations or random dependency. */
export function createSlidingRound(seed = 1): SlidingRound {
  const tiles = [1, 2, 3, 4, 5, 6, 7, 8, 0]
  let blank = 8, previous = -1, state = seed >>> 0
  for (let step = 0; step < 24; step++) {
    const neighbors = [0,1,2,3,4,5,6,7,8].filter(i => i !== previous && Math.abs(i % 3 - blank % 3) + Math.abs(Math.floor(i / 3) - Math.floor(blank / 3)) === 1)
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const next = neighbors[state % neighbors.length]!
    tiles[blank] = tiles[next]!; tiles[next] = 0; previous = blank; blank = next
  }
  if (tiles.every((tile, index) => tile === (index + 1) % 9)) { tiles[8] = 8; tiles[7] = 0 }
  return slidingSnapshot(tiles, 0)
}
export function moveSlidingTile(round: SlidingRound, index: number): SlidingRound {
  if (round.phase !== 'playing' || !Number.isInteger(index) || index < 0 || index > 8) return round
  const blank = round.tiles.indexOf(0)
  if (Math.abs(index % 3 - blank % 3) + Math.abs(Math.floor(index / 3) - Math.floor(blank / 3)) !== 1) return round
  const tiles = [...round.tiles]
  tiles[blank] = tiles[index]!; tiles[index] = 0
  return slidingSnapshot(tiles, round.moves + 1)
}

export const YARN_SORT_CAPACITY = 3
export const YARN_SORT_MAX_MOVES = 40
export type YarnSortPattern = 'cat' | 'yarn' | 'fish'
/** Baskets are bottom-to-top. Authored puzzles, never scene inventory or stored progress. */
export const YARN_SORT_LEVELS: ReadonlyArray<Readonly<{ name: string; baskets: readonly (readonly YarnSortPattern[])[] }>> = Object.freeze([
  { name: '两种小物', baskets: [['cat', 'cat', 'yarn'], ['yarn', 'yarn', 'cat'], [], []] },
  { name: '三筐交错', baskets: [['cat', 'yarn', 'cat'], ['fish', 'cat', 'yarn'], ['yarn', 'fish', 'fish'], []] },
  { name: '层层归筐', baskets: [['cat', 'yarn', 'fish'], ['yarn', 'fish', 'cat'], ['fish', 'cat', 'yarn'], []] },
].map(level => Object.freeze({ ...level, baskets: Object.freeze(level.baskets.map(basket => Object.freeze(basket as YarnSortPattern[]))) })))
export interface YarnSortRound {
  readonly level: number
  readonly baskets: readonly (readonly YarnSortPattern[])[]
  readonly moves: number
  readonly phase: 'playing' | 'won' | 'exhausted'
}
function yarnSortSnapshot(round: YarnSortRound): YarnSortRound {
  return Object.freeze({ ...round, baskets: Object.freeze(round.baskets.map(basket => Object.freeze([...basket]))) })
}
export function createYarnSortRound(level = 0): YarnSortRound {
  if (!Number.isInteger(level) || !YARN_SORT_LEVELS[level]) throw new RangeError('Invalid yarn sorting level')
  return yarnSortSnapshot({ level, baskets: YARN_SORT_LEVELS[level]!.baskets, moves: 0, phase: 'playing' })
}
/** One top ball per turn, onto the same pattern or an empty basket. Illegal moves cost nothing. */
export function moveYarnBall(round: YarnSortRound, from: number, to: number): YarnSortRound {
  if (round.phase !== 'playing' || !Number.isInteger(from) || !Number.isInteger(to) || from === to) return round
  const source = round.baskets[from], target = round.baskets[to]
  if (!source?.length || !target || target.length >= YARN_SORT_CAPACITY) return round
  const ball = source[source.length - 1]!
  if (target.length && target[target.length - 1] !== ball) return round
  const baskets = round.baskets.map(basket => [...basket])
  baskets[from]!.pop()
  baskets[to]!.push(ball)
  const moves = round.moves + 1
  const won = baskets.every(basket => !basket.length || (basket.length === YARN_SORT_CAPACITY && basket.every(pattern => pattern === basket[0])))
  return yarnSortSnapshot({ ...round, baskets, moves, phase: won ? 'won' : moves >= YARN_SORT_MAX_MOVES ? 'exhausted' : 'playing' })
}
/** Advancing always requires a separate action; the third level never wraps or auto-starts. */
export function nextYarnSortLevel(round: YarnSortRound): YarnSortRound {
  return round.phase === 'won' && round.level + 1 < YARN_SORT_LEVELS.length ? createYarnSortRound(round.level + 1) : round
}

export const DAILY_LIGHTS_MAX_MOVES = 27
export interface DailyLightsRound {
  readonly day: string
  readonly lights: number
  readonly moves: number
  readonly phase: 'playing' | 'won' | 'exhausted' | 'expired'
}
export function litCellCount(round: DailyLightsRound): number {
  return round.lights.toString(2).split('1').length - 1
}
/** Browser-local calendar day, not UTC or a server-verified date. No implicit clock read. */
export function dailyGameDay(date: Date): string {
  const year = date.getFullYear()
  if (!Number.isFinite(date.getTime()) || year < 1 || year > 9999) throw new RangeError('Invalid daily game date')
  return `${String(year).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
function toggleLights(lights: number, index: number): number {
  for (const other of [index, index - 3, index + 3, ...(index % 3 ? [index - 1] : []), ...(index % 3 < 2 ? [index + 1] : [])]) {
    if (other >= 0 && other < 9) lights ^= 1 << other
  }
  return lights
}
/** v1 seed is YYYYMMDD; scrambling legal moves from zero guarantees a solvable board. */
export function createDailyLightsRound(date: Date): DailyLightsRound {
  const day = dailyGameDay(date)
  const seed = Number(day.replaceAll('-', ''))
  const scramble = ((Math.imul(seed ^ (seed >>> 8), 0x45d9f3b) >>> 0) % 511) + 1
  let lights = 0
  for (let index = 0; index < 9; index++) if (scramble & (1 << index)) lights = toggleLights(lights, index)
  return Object.freeze({ day, lights, moves: 0, phase: 'playing' })
}
/** Date changes expire the round before any scoring, even when the old board was won. */
export function pressDailyLight(round: DailyLightsRound, index: number, date: Date): DailyLightsRound {
  if (dailyGameDay(date) !== round.day) return round.phase === 'expired' ? round : Object.freeze({ ...round, phase: 'expired' })
  if (round.phase !== 'playing' || !Number.isInteger(index) || index < 0 || index > 8) return round
  const lights = toggleLights(round.lights, index)
  const moves = round.moves + 1
  return Object.freeze({ ...round, lights, moves, phase: lights === 0 ? 'won' : moves === DAILY_LIGHTS_MAX_MOVES ? 'exhausted' : 'playing' })
}

export type SequenceStepId = 'wake' | 'stretch' | 'wash' | 'rest'
export const SEQUENCE_STEPS: ReadonlyArray<Readonly<{ id: SequenceStepId; label: string }>> = Object.freeze([
  Object.freeze({ id: 'wake', label: '醒来' }),
  Object.freeze({ id: 'stretch', label: '伸懒腰' }),
  Object.freeze({ id: 'wash', label: '洗脸' }),
  Object.freeze({ id: 'rest', label: '趴下休息' }),
])
export const SEQUENCE_LEVELS: ReadonlyArray<Readonly<{ name: string; hint: string; target: readonly SequenceStepId[] }>> = Object.freeze([
  { name: '晨起日常', hint: '醒来后伸懒腰，再洗脸，最后趴下休息。', target: ['wake', 'stretch', 'wash', 'rest'] },
  { name: '先洗脸', hint: '醒来后先洗脸，再伸懒腰，最后趴下休息。', target: ['wake', 'wash', 'stretch', 'rest'] },
  { name: '午后醒来', hint: '先趴下休息，醒来后伸懒腰，最后洗脸。', target: ['rest', 'wake', 'stretch', 'wash'] },
].map(level => Object.freeze({ ...level, target: Object.freeze(level.target as SequenceStepId[]) })))
/** Authored paper keepsakes, not inventory, pet actions or canonical achievements. */
export const SEQUENCE_KEEPSAKES = Object.freeze([
  Object.freeze({ id: 'morning', name: '晨光书签', path: 'M8 3h8v18l-4-3-4 3V3Zm2 7h4m-2-2v4M3 8l2 1m14 0 2-1M4 14h2m12 0h2', note: '纸上小景：一缕晨光夹在书页间，把不慌不忙的早晨留在这一页。' }),
  Object.freeze({ id: 'ripples', name: '涟漪纸签', path: 'M12 3c-2 3-5 6-5 9a5 5 0 0 0 10 0c0-3-3-6-5-9Zm-2 9a2 2 0 0 0 2 2M4 17c-4 5 20 5 16 0M6 22h12', note: '纸上小景：一滴水画出两圈涟漪，洗脸在前、伸展在后的节奏，有了自己的小小印记。' }),
  Object.freeze({ id: 'afternoon', name: '午后折页', path: 'M4 4h11l5 5v11H4V4Zm11 0v5h5M7 16h10M7 12h3m-2-5v2m4 1 1-1m1 4h2', note: '纸上小景：把午后折成一角，先歇一歇再醒来，日常也可以有另一种开头。' }),
])
export const SEQUENCE_MAX_ATTEMPTS = 20
export interface SequenceRound {
  readonly level: number
  readonly order: readonly SequenceStepId[]
  readonly attempts: number
  readonly phase: 'playing' | 'incorrect' | 'won' | 'exhausted'
}
function sequenceSnapshot(round: SequenceRound): SequenceRound {
  return Object.freeze({ ...round, order: Object.freeze([...round.order]) })
}
export function createSequenceRound(level = 0): SequenceRound {
  if (!Number.isInteger(level) || !SEQUENCE_LEVELS[level]) throw new RangeError('Invalid sequence level')
  return sequenceSnapshot({ level, order: [], attempts: 0, phase: 'playing' })
}
/** Pick each routine step once, in the order the player chooses. No implicit checking. */
export function chooseSequenceStep(round: SequenceRound, step: SequenceStepId): SequenceRound {
  if (round.phase !== 'playing' || round.order.length >= SEQUENCE_STEPS.length || round.order.includes(step) || !SEQUENCE_STEPS.some(item => item.id === step)) return round
  return sequenceSnapshot({ ...round, order: [...round.order, step] })
}
export function undoSequenceStep(round: SequenceRound): SequenceRound {
  return round.phase === 'playing' && round.order.length ? sequenceSnapshot({ ...round, order: round.order.slice(0, -1) }) : round
}
/** Only a complete, explicitly submitted permutation counts as an attempt. */
export function checkSequenceOrder(round: SequenceRound): SequenceRound {
  if (round.phase !== 'playing' || round.order.length !== SEQUENCE_STEPS.length) return round
  const attempts = Math.min(SEQUENCE_MAX_ATTEMPTS, round.attempts + 1)
  const correct = SEQUENCE_LEVELS[round.level]!.target.every((step, index) => round.order[index] === step)
  return sequenceSnapshot({ ...round, attempts, phase: correct ? 'won' : attempts === SEQUENCE_MAX_ATTEMPTS ? 'exhausted' : 'incorrect' })
}
/** Derived only from this submitted win; starting/advancing discards it with the round. */
export function sequenceKeepsake(round: SequenceRound | null): typeof SEQUENCE_KEEPSAKES[number] | null {
  return round?.phase === 'won' && round.attempts > 0 ? SEQUENCE_KEEPSAKES[round.level] ?? null : null
}
/** Call only after an explicit next-level action; a win alone never starts another round. */
export function nextSequenceLevel(round: SequenceRound): SequenceRound {
  return round.phase === 'won' && round.level + 1 < SEQUENCE_LEVELS.length ? createSequenceRound(round.level + 1) : round
}
/** A wrong answer remains visible until the player explicitly chooses to try again. */
export function retrySequenceRound(round: SequenceRound): SequenceRound {
  return round.phase === 'incorrect' ? sequenceSnapshot({ ...round, order: [], phase: 'playing' }) : round
}

// Four-pair history stays with the owner. Each other game stores only its lowest
// completed-round integer; no board, visit, calendar day, per-level progress or ranking.
const bestLimits = {
  'memory-challenge': [MEMORY_CHALLENGE_PAIRS.length, MEMORY_CHALLENGE_MAX_MOVES],
  sequence: [SEQUENCE_LEVELS.length, SEQUENCE_LEVELS.length * SEQUENCE_MAX_ATTEMPTS],
  'daily-lights': [1, DAILY_LIGHTS_MAX_MOVES],
  sliding: [1, SLIDING_MAX_MOVES],
  maze: [3, MAZE_MAX_MOVES],
  // Shortest paths for these three boards, checked independently by the solver tests.
  'yarn-sort': [3 + 8 + 9, YARN_SORT_LEVELS.length * YARN_SORT_MAX_MOVES],
} as const
export type PuzzleGameId = keyof typeof bestLimits
export const PUZZLE_GAMES = Object.freeze(Object.keys(bestLimits) as PuzzleGameId[])
export function puzzleBestKey(game: PuzzleGameId): string {
  return `tangwz:nest-puzzle-best:v1:${game}`
}
export function isPuzzleScore(game: PuzzleGameId, score: unknown): score is number {
  if (typeof game !== 'string' || !Object.hasOwn(bestLimits, game) || typeof score !== 'number' || !Number.isSafeInteger(score)) return false
  const [min, max] = bestLimits[game]
  return score >= min && score <= max
}
export function parsePuzzleBest(game: PuzzleGameId, raw: string | null): number | null {
  if (typeof raw !== 'string' || raw.length > 3) return null
  const score = Number(raw)
  return String(score) === raw && isPuzzleScore(game, score) ? score : null
}

/** The score is the only evidence for a puzzle badge. Never reconstruct a board or individual level results. */
const puzzleConditions = {
  'memory-challenge': { goal: `${MEMORY_CHALLENGE_MAX_MOVES} 次尝试内找齐六对`, rule: '每翻两张算一次，连对次数不影响徽章。' },
  sequence: { goal: '从第一关连续排对三关，中途不重开', rule: `每关最多提交 ${SEQUENCE_MAX_ATTEMPTS} 次，按三关提交总次数计分。` },
  'daily-lights': { goal: `${DAILY_LIGHTS_MAX_MOVES} 步内熄灭所有灯`, rule: '须在题目当天完成，最佳成绩跨日期比较。' },
  sliding: { goal: `${SLIDING_MAX_MOVES} 步内排好 1–8，空格在末尾`, rule: '每移动一个相邻数字算一步。' },
  maze: { goal: `${MAZE_MAX_MOVES} 步内找齐三个毛线球`, rule: '同一个球只收集一次，撞墙不计步。' },
  'yarn-sort': { goal: '从第一关连续完成三关归筐，中途不重开', rule: `每关最多 ${YARN_SORT_MAX_MOVES} 步，按三关移动总步数计分。` },
} satisfies Record<PuzzleGameId, { goal: string; rule: string }>

/** Four-pair best and visitor badge can be cleared independently. The six
 * puzzle badges are views of existing best scores, with no separate progress. */
export function deriveGameAchievementWall(
  owner: { readonly record: unknown; readonly memoryWon: unknown; readonly recordStorageAvailable: boolean },
  puzzleBests: Readonly<Partial<Record<PuzzleGameId, unknown>>>,
  unsaved: ReadonlySet<PuzzleGameId>,
) {
  const record = owner.record
  const memoryBest = isGameRecord(record) ? record.memoryBestMoves : null
  const memory = Object.freeze({
    id: 'memory' as const,
    best: memoryBest,
    earned: owner.memoryWon === true,
    goal: '一局找齐四对卡片',
    rule: '每翻两张算一次尝试，不限次数。六对挑战单独计分。',
    scope: memoryBest === null ? null : owner.recordStorageAvailable === true ? '本机' : '本页（保存未确认）',
  })
  const rows = Object.freeze([memory, ...PUZZLE_GAMES.map(id => {
    // Track key changes on the reactive score map without accepting inherited or accessor values.
    const score = id in puzzleBests ? Object.getOwnPropertyDescriptor(puzzleBests, id)?.value : undefined
    const best = isPuzzleScore(id, score) ? score : null
    const scope = best === null ? null : unsaved.has(id) ? '本弹窗' : '本机'
    return Object.freeze({ id, best, earned: best !== null, scope, ...puzzleConditions[id] })
  })])
  const earnedRows = Object.freeze(rows.filter(row => row.earned))
  return Object.freeze({
    memory, rows, earnedRows,
    bestCount: rows.filter(row => row.best !== null).length,
    earnedCount: earnedRows.length,
  })
}

/** A hint for an unearned badge, never evidence for awarding it. Count board
 * objectives, not attempts, and only credit levels still eligible for scoring. */
export function gameBadgeProgress(
  game: MemoryRound | SequenceRound | DailyLightsRound | SlidingRound | MazeRound | YarnSortRound,
  priorLevels: number,
  day: string | null,
): string {
  const unrecorded = '本局已完成，徽章尚未记录'
  if ('level' in game) {
    const total = 'order' in game ? SEQUENCE_LEVELS.length : YARN_SORT_LEVELS.length
    if (game.level !== priorLevels) return '本次不能连闯三关，请切换游戏后从第一关重试'
    if (game.phase === 'exhausted') return priorLevels === 0
      ? '本关已结束，请重新开始本关' : '本关已结束，请切换游戏后从第一关重试'
    const done = priorLevels + Number(game.phase === 'won')
    return done === total ? unrecorded : `连续过关 ${done} / ${total}，还差 ${total - done} 关`
  }
  if ('lights' in game && (game.phase === 'expired' || game.day !== day)) return '题目已过期，请重新开始'
  if (game.phase === 'won') return unrecorded
  if (game.phase === 'exhausted') return '本局已结束，请重新开始'
  if ('matched' in game) {
    const done = game.matched.length / 2, total = game.cards.length / 2
    return `本局配对 ${done} / ${total}，还差 ${total - done} 对`
  }
  if ('collected' in game) return `已找到 ${game.collected.length} 个毛线球，还差 ${game.treats.length - game.collected.length} 个`
  if ('lights' in game) return `本局还有 ${litCellCount(game)} 格灯亮着`
  const misplaced = game.tiles.filter((tile, index) => tile !== (index + 1) % 9).length
  return `当前有 ${misplaced} 个格子未归位`
}
