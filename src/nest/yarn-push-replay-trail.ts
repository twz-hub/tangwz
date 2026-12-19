import { YARN_PUSH_MAX_MOVES, getYarnPushBoard, type YarnPushBoardId } from './yarn-push.ts'
import { createYarnPushReplay, type YarnPushReplay, type YarnPushReplayFrame } from './yarn-push-replay.ts'

export const YARN_PUSH_REPLAY_TRAIL_PAGE_SIZE = 6
export const YARN_PUSH_REPLAY_TRAIL_FILTERS = Object.freeze([
  Object.freeze({ id: 'all' as const, label: '全部位置（含起点）' }),
  Object.freeze({ id: 'push' as const, label: '推动毛线箱' }),
  Object.freeze({ id: 'placed' as const, label: '本步有箱归位' }),
])
export type YarnPushReplayTrailFilter = typeof YARN_PUSH_REPLAY_TRAIL_FILTERS[number]['id']

export interface YarnPushReplayTrailEntry {
  readonly index: number
  readonly kind: YarnPushReplayFrame['kind']
  readonly placed: number
  readonly pushes: number
  readonly newlyPlaced: number
  readonly label: string
  readonly detail: string
}

export interface YarnPushReplayTrail {
  readonly boardId: YarnPushBoardId
  readonly replay: YarnPushReplay
  readonly entries: readonly YarnPushReplayTrailEntry[]
}

export interface YarnPushReplayTrailPage {
  readonly filter: YarnPushReplayTrailFilter
  readonly page: number
  readonly pageCount: number
  readonly count: number
  readonly entries: readonly YarnPushReplayTrailEntry[]
  readonly canPrevious: boolean
  readonly canNext: boolean
  readonly summary: string
}

export interface YarnPushReplayComparison {
  readonly anchor: number
  readonly current: number
  readonly player: string
  readonly vacated: readonly string[]
  readonly occupied: readonly string[]
  readonly unchanged: number
  readonly placed: string
  readonly summary: string
}

export interface YarnPushReplaySegment {
  readonly first: number
  readonly last: number
  readonly walks: number
  readonly pushes: number
  readonly placementEvents: number
  readonly summary: string
  readonly boundary: string
}

export interface YarnPushReplayTrailNeighbours {
  readonly previous: number | null
  readonly next: number | null
  readonly summary: string
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function coordinate(cell: number, width: number): string {
  return `第 ${Math.floor(cell / width) + 1} 行第 ${cell % width + 1} 列`
}

/** Rebuild from poses with the canonical validator; never trust supplied annotations. */
export function createYarnPushReplayTrail(value: unknown): YarnPushReplayTrail | null {
  if (!record(value) || !Array.isArray(value.frames) || !Number.isSafeInteger(value.moves)
    || (value.moves as number) < 1 || (value.moves as number) > YARN_PUSH_MAX_MOVES
    || value.frames.length !== (value.moves as number) + 1) return null
  if (Array.from(value.frames).some(frame => !record(frame))) return null
  const frames = value.frames as Record<string, unknown>[]
  const last = frames[frames.length - 1]!
  const replay = createYarnPushReplay({
    boardId: value.boardId, day: value.day, phase: value.phase,
    moves: value.moves, pushes: value.pushes, player: last.player, crates: last.crates,
    history: frames.slice(0, -1).map(frame => ({ player: frame.player, crates: frame.crates, pushes: frame.pushes })),
  })
  if (!replay || last.pushes !== replay.pushes) return null
  const board = getYarnPushBoard(replay.boardId)!
  const entries = replay.frames.map(frame => Object.freeze({
    index: frame.index,
    kind: frame.kind,
    placed: frame.placed,
    pushes: frame.pushes,
    newlyPlaced: frame.newlyPlaced.length,
    label: frame.index === 0 ? '起始位置' : `第 ${frame.index} 步：${frame.label}`,
    detail: `麦麦在${coordinate(frame.player, board.width)}；累计推动 ${frame.pushes} 次，`
      + `此时归位 ${frame.placed} / ${board.targets.length} 箱。`
      + (frame.newlyPlaced.length ? `本步有 ${frame.newlyPlaced.length} 箱归位，不代表后续不会移走。` : ''),
  }))
  return Object.freeze({ boardId: board.id, replay, entries: Object.freeze(entries) })
}

export function isYarnPushReplayTrailFilter(value: unknown): value is YarnPushReplayTrailFilter {
  return YARN_PUSH_REPLAY_TRAIL_FILTERS.some(option => option.id === value)
}

function filteredEntries(trail: YarnPushReplayTrail, filter: YarnPushReplayTrailFilter): readonly YarnPushReplayTrailEntry[] {
  if (filter === 'push') return trail.entries.filter(entry => entry.kind === 'push')
  if (filter === 'placed') return trail.entries.filter(entry => entry.index > 0 && entry.newlyPlaced > 0)
  return trail.entries
}

/** A bounded native list, not an autoplay timeline or a game solver. */
export function yarnPushReplayTrailPage(trail: YarnPushReplayTrail | null, filter: YarnPushReplayTrailFilter,
  page: number): YarnPushReplayTrailPage | null {
  if (!trail || !isYarnPushReplayTrailFilter(filter) || !Number.isSafeInteger(page) || page < 0) return null
  const entries = filteredEntries(trail, filter)
  const count = entries.length
  const pageCount = Math.max(1, Math.ceil(count / YARN_PUSH_REPLAY_TRAIL_PAGE_SIZE))
  if (page >= pageCount) return null
  const label = YARN_PUSH_REPLAY_TRAIL_FILTERS.find(option => option.id === filter)!.label
  return Object.freeze({
    filter, page, pageCount, count,
    entries: Object.freeze(entries.slice(page * YARN_PUSH_REPLAY_TRAIL_PAGE_SIZE, (page + 1) * YARN_PUSH_REPLAY_TRAIL_PAGE_SIZE)),
    canPrevious: page > 0,
    canNext: page + 1 < pageCount,
    summary: `${label}，共 ${count} 条；第 ${page + 1} / ${pageCount} 页。仅列本局已走路径，查看目录不会移动回放。`,
  })
}

export function yarnPushReplayTrailTarget(trail: YarnPushReplayTrail | null,
  filter: YarnPushReplayTrailFilter, page: number, index: number): number | null {
  const projection = yarnPushReplayTrailPage(trail, filter, page)
  if (!projection || !Number.isSafeInteger(index)) return null
  return projection.entries.some(entry => entry.index === index) ? index : null
}

/** Count transitions in chronological order, even while reviewing backwards. */
export function yarnPushReplaySegment(trail: YarnPushReplayTrail | null, anchor: number,
  current: number): YarnPushReplaySegment | null {
  if (!trail || !Number.isSafeInteger(anchor) || !Number.isSafeInteger(current)
    || !trail.entries[anchor] || !trail.entries[current]) return null
  const first = Math.min(anchor, current), last = Math.max(anchor, current)
  const interval = trail.entries.slice(first + 1, last + 1)
  const walks = interval.filter(entry => entry.kind === 'walk').length
  const pushes = interval.filter(entry => entry.kind === 'push').length
  const placementEvents = interval.reduce((sum, entry) => sum + entry.newlyPlaced, 0)
  return Object.freeze({
    first, last, walks, pushes, placementEvents,
    summary: first === last ? '两端是同一步，没有区间移动。'
      : `第 ${first} 步之后至第 ${last} 步：行走 ${walks} 步、推动 ${pushes} 次；发生 ${placementEvents} 次箱子归位。`,
    boundary: '归位次数是经过目标垫的事件数，不是不同箱子数、净增加数、成绩或最优路线评价。',
  })
}

export function yarnPushReplayTrailNeighbours(trail: YarnPushReplayTrail | null,
  filter: YarnPushReplayTrailFilter, cursor: number): YarnPushReplayTrailNeighbours | null {
  if (!trail || !isYarnPushReplayTrailFilter(filter) || !Number.isSafeInteger(cursor)
    || !trail.entries[cursor]) return null
  const matching = filteredEntries(trail, filter)
  const previous = matching.filter(entry => entry.index < cursor).at(-1)?.index ?? null
  const next = matching.find(entry => entry.index > cursor)?.index ?? null
  const label = YARN_PUSH_REPLAY_TRAIL_FILTERS.find(option => option.id === filter)!.label
  return Object.freeze({ previous, next,
    summary: `${label}：前一处${previous === null ? '无' : `第 ${previous} 步`}，后一处${next === null ? '无' : `第 ${next} 步`}。只在已走路径内查找。`,
  })
}

/** Compare occupancy only: two identical boxes have no stable individual identity. */
export function compareYarnPushReplayFrames(trail: YarnPushReplayTrail | null, anchor: number,
  current: number): YarnPushReplayComparison | null {
  if (!trail || !Number.isSafeInteger(anchor) || !Number.isSafeInteger(current)) return null
  const from = trail.replay.frames[anchor], to = trail.replay.frames[current]
  if (!from || !to) return null
  const board = getYarnPushBoard(trail.boardId)!
  const vacated = from.crates.filter(cell => !to.crates.includes(cell)).map(cell => coordinate(cell, board.width))
  const occupied = to.crates.filter(cell => !from.crates.includes(cell)).map(cell => coordinate(cell, board.width))
  const player = from.player === to.player ? `麦麦位置不变：${coordinate(to.player, board.width)}。`
    : `麦麦：${coordinate(from.player, board.width)} → ${coordinate(to.player, board.width)}。`
  return Object.freeze({
    anchor, current, player,
    vacated: Object.freeze(vacated),
    occupied: Object.freeze(occupied),
    unchanged: from.crates.length - vacated.length,
    placed: `目标垫上的箱子：${from.placed} → ${to.placed} / ${board.targets.length}。`,
    summary: `对照所夹第 ${anchor} 步与当前第 ${current} 步。仅比较两个位置快照，不识别同一箱子的身份，也不表示中间的行走路线。`,
  })
}
