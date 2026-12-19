import type { YarnPushBoardId } from './yarn-push.ts'
import type { YarnPushReplay } from './yarn-push-replay.ts'

/** Replay-view preferences are deliberately separate from game records and scores. */
export const YARN_PUSH_REPLAY_MEMORY_KEY = 'tangwz:yarn-push-replay-memory'
export const YARN_PUSH_REPLAY_MEMORY_VERSION = 1 as const
export const YARN_PUSH_REPLAY_MEMORY_MAX_BYTES = 4096
export const YARN_PUSH_REPLAY_BOARD_IDS = Object.freeze(['porch', 'window', 'alcove'] as const)
export const YARN_PUSH_REPLAY_STEP_SIZES = Object.freeze([1, 5, 10] as const)

export type YarnPushReplayStepSize = typeof YARN_PUSH_REPLAY_STEP_SIZES[number]
export type YarnPushReplayMemoryBoardId = typeof YARN_PUSH_REPLAY_BOARD_IDS[number]

export interface YarnPushReplayBookmark {
  readonly fingerprint: string
  readonly cursor: number
  readonly stepSize: YarnPushReplayStepSize
}

export interface YarnPushReplayMemory {
  readonly version: typeof YARN_PUSH_REPLAY_MEMORY_VERSION
  readonly boards: Readonly<Partial<Record<YarnPushReplayMemoryBoardId, YarnPushReplayBookmark>>>
}

export type YarnPushReplayMemoryParse =
  | Readonly<{ status: 'missing'; memory: YarnPushReplayMemory }>
  | Readonly<{ status: 'invalid'; memory: null }>
  | Readonly<{ status: 'valid'; memory: YarnPushReplayMemory }>

export type YarnPushReplayMemoryLookupStatus = 'none' | 'restored' | 'path-mismatch' | 'cursor-invalid'

export interface YarnPushReplayMemoryLookup {
  readonly status: YarnPushReplayMemoryLookupStatus
  readonly cursor: number
  readonly stepSize: YarnPushReplayStepSize
}

const emptyBoards: Readonly<Partial<Record<YarnPushReplayMemoryBoardId, YarnPushReplayBookmark>>> = Object.freeze({})
const emptyMemory: YarnPushReplayMemory = Object.freeze({
  version: YARN_PUSH_REPLAY_MEMORY_VERSION,
  boards: emptyBoards,
})

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function isBoardId(value: string): value is YarnPushReplayMemoryBoardId {
  return (YARN_PUSH_REPLAY_BOARD_IDS as readonly string[]).includes(value)
}

export function isYarnPushReplayStepSize(value: unknown): value is YarnPushReplayStepSize {
  return (YARN_PUSH_REPLAY_STEP_SIZES as readonly number[]).includes(value as number)
}

function isFingerprint(value: unknown): value is string {
  return typeof value === 'string' && /^v1-[0-9a-f]{8}$/.test(value)
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value)
  return actual.length === keys.length && keys.every(key => Object.hasOwn(value, key))
}

function utf8ByteLength(value: string, limit: number): number {
  let bytes = 0
  for (const character of value) {
    const point = character.codePointAt(0)!
    bytes += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4
    if (bytes > limit) return bytes
  }
  return bytes
}

function validBookmark(value: unknown): value is YarnPushReplayBookmark {
  if (!isRecord(value) || !exactKeys(value, ['fingerprint', 'cursor', 'stepSize'])) return false
  return isFingerprint(value.fingerprint)
    && typeof value.cursor === 'number' && Number.isSafeInteger(value.cursor) && value.cursor >= 0 && value.cursor <= 100
    && isYarnPushReplayStepSize(value.stepSize)
}

function freezeBookmark(value: YarnPushReplayBookmark): YarnPushReplayBookmark {
  return Object.freeze({ fingerprint: value.fingerprint, cursor: value.cursor, stepSize: value.stepSize })
}

function freezeMemory(boards: Partial<Record<YarnPushReplayMemoryBoardId, YarnPushReplayBookmark>>): YarnPushReplayMemory {
  const normalized: Partial<Record<YarnPushReplayMemoryBoardId, YarnPushReplayBookmark>> = {}
  for (const board of YARN_PUSH_REPLAY_BOARD_IDS) {
    const bookmark = boards[board]
    if (bookmark) normalized[board] = freezeBookmark(bookmark)
  }
  return Object.freeze({ version: YARN_PUSH_REPLAY_MEMORY_VERSION, boards: Object.freeze(normalized) })
}

export function emptyYarnPushReplayMemory(): YarnPushReplayMemory {
  return emptyMemory
}

/** Parse untrusted localStorage text without throwing into the game component. */
export function parseYarnPushReplayMemory(raw: unknown): YarnPushReplayMemoryParse {
  if (raw === null || raw === undefined) return Object.freeze({ status: 'missing', memory: emptyMemory })
  if (typeof raw !== 'string' || raw.length === 0 || utf8ByteLength(raw, YARN_PUSH_REPLAY_MEMORY_MAX_BYTES) > YARN_PUSH_REPLAY_MEMORY_MAX_BYTES) {
    return Object.freeze({ status: 'invalid', memory: null })
  }
  let value: unknown
  try { value = JSON.parse(raw) } catch { return Object.freeze({ status: 'invalid', memory: null }) }
  if (!isRecord(value) || !exactKeys(value, ['version', 'boards'])
    || value.version !== YARN_PUSH_REPLAY_MEMORY_VERSION || !isRecord(value.boards)) {
    return Object.freeze({ status: 'invalid', memory: null })
  }
  const boards = value.boards
  const keys = Object.keys(boards)
  if (!exactKeys(boards, keys) || keys.length > YARN_PUSH_REPLAY_BOARD_IDS.length || keys.some(key => !isBoardId(key))) {
    return Object.freeze({ status: 'invalid', memory: null })
  }
  const normalized: Partial<Record<YarnPushReplayMemoryBoardId, YarnPushReplayBookmark>> = {}
  for (const key of keys) {
    const bookmark = boards[key]
    if (!validBookmark(bookmark)) return Object.freeze({ status: 'invalid', memory: null })
    normalized[key as YarnPushReplayMemoryBoardId] = bookmark
  }
  return Object.freeze({ status: 'valid', memory: freezeMemory(normalized) })
}

/** A small deterministic fingerprint binds a cursor to the exact retained path. */
export function yarnPushReplayFingerprint(replay: YarnPushReplay | null): string {
  if (!replay || !isBoardId(replay.boardId)) return ''
  const signature = [replay.boardId, replay.phase, replay.moves, replay.pushes,
    ...replay.frames.map(frame => [frame.index, frame.player, frame.crates.join(','), frame.pushes, frame.direction ?? ''].join(':'))].join('|')
  let hash = 0x811c9dc5
  for (let index = 0; index < signature.length; index++) {
    hash ^= signature.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return `v1-${(hash >>> 0).toString(16).padStart(8, '0')}`
}

export function lookupYarnPushReplayBookmark(
  memory: YarnPushReplayMemory,
  replay: YarnPushReplay | null,
): YarnPushReplayMemoryLookup {
  if (!replay || !isBoardId(replay.boardId)) return Object.freeze({ status: 'none', cursor: 0, stepSize: 1 })
  const bookmark = memory.boards[replay.boardId]
  if (!bookmark) return Object.freeze({ status: 'none', cursor: 0, stepSize: 1 })
  if (bookmark.fingerprint !== yarnPushReplayFingerprint(replay)) {
    return Object.freeze({ status: 'path-mismatch', cursor: 0, stepSize: bookmark.stepSize })
  }
  if (bookmark.cursor < 0 || bookmark.cursor >= replay.frames.length) {
    return Object.freeze({ status: 'cursor-invalid', cursor: 0, stepSize: bookmark.stepSize })
  }
  return Object.freeze({ status: 'restored', cursor: bookmark.cursor, stepSize: bookmark.stepSize })
}

export function rememberYarnPushReplayPosition(
  memory: YarnPushReplayMemory,
  replay: YarnPushReplay | null,
  cursor: number,
  stepSize: YarnPushReplayStepSize,
): YarnPushReplayMemory | null {
  if (!replay || !isBoardId(replay.boardId) || !Number.isSafeInteger(cursor)
    || cursor < 0 || cursor >= replay.frames.length || !isYarnPushReplayStepSize(stepSize)) return null
  return freezeMemory({ ...memory.boards, [replay.boardId]: {
    fingerprint: yarnPushReplayFingerprint(replay), cursor, stepSize,
  } })
}

export function serializeYarnPushReplayMemory(memory: YarnPushReplayMemory): string {
  const boards: Partial<Record<YarnPushReplayMemoryBoardId, YarnPushReplayBookmark>> = {}
  for (const board of YARN_PUSH_REPLAY_BOARD_IDS) {
    const bookmark = memory.boards[board]
    if (bookmark) boards[board] = bookmark
  }
  return JSON.stringify({ version: YARN_PUSH_REPLAY_MEMORY_VERSION, boards })
}

export function yarnPushReplayMemoryStatus(status: YarnPushReplayMemoryLookupStatus | 'invalid' | 'unavailable' | 'write-failed'): string {
  switch (status) {
    case 'restored': return '已恢复本题上次看到的步骤。'
    case 'path-mismatch': return '本题步骤路径已变化，旧回看位置已忽略，从起点开始。'
    case 'cursor-invalid': return '本题回看位置已失效，从起点开始。'
    case 'invalid': return '本机回看记忆内容无效，已从起点开始；当前游玩不受影响。'
    case 'unavailable': return '无法读取本机回看记忆，已从起点开始；当前游玩不受影响。'
    case 'write-failed': return '本机回看进度无法写入本机，当前回看仍可继续。'
    default: return ''
  }
}

export function isYarnPushReplayBoardId(value: unknown): value is YarnPushBoardId {
  return typeof value === 'string' && isBoardId(value)
}
