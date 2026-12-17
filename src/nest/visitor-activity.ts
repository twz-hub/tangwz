import { shallowRef } from 'vue'

/** Fixed, presentation-only visitor stickers for one Nest page visit. */
export const VISITOR_ACTIVITY_CAPACITY = 12

/** Parent-only sources. The parent must call record after a real completion, never for menu clicks or text. */
export const VISITOR_ACTIVITY_KINDS = ['explore', 'care', 'play', 'keepsake'] as const
export type VisitorActivityKind = typeof VISITOR_ACTIVITY_KINDS[number]
/** Parent-facing fixed source names; callers forward only these explicit categories. */
export const VISITOR_ACTIVITY_EVENT_SOURCES = Object.freeze({
  explore: 'explore',
  care: 'care',
  play: 'play',
  keepsake: 'keepsake',
  yarnPushReplay: 'yarn-push-replay',
} as const)
export type VisitorActivityEventSource = typeof VISITOR_ACTIVITY_EVENT_SOURCES[keyof typeof VISITOR_ACTIVITY_EVENT_SOURCES]
export const VISITOR_ACTIVITY_REPLAY_BOARD_IDS = Object.freeze(['porch', 'window', 'alcove'] as const)
export type VisitorActivityReplayBoardId = typeof VISITOR_ACTIVITY_REPLAY_BOARD_IDS[number]

export interface VisitorActivityDefinition {
  readonly kind: VisitorActivityKind
  readonly label: string
  readonly description: string
}

export const VISITOR_ACTIVITY_DEFINITIONS: ReadonlyArray<VisitorActivityDefinition> = Object.freeze([
  Object.freeze({ kind: 'explore', label: '逛逛小窝', description: '场景完成一次房间或庭院探索。' }),
  Object.freeze({ kind: 'care', label: '陪麦麦', description: '场景完成一次陪伴互动。' }),
  Object.freeze({ kind: 'play', label: '玩一会儿', description: '场景完成一次小游戏或玩耍。' }),
  Object.freeze({ kind: 'keepsake', label: '留住一刻', description: '场景完成一次纪念物制作。' }),
])

export interface VisitorActivityEntry {
  readonly id: number
  readonly kind: VisitorActivityKind
  readonly label: string
  /** Only the authored replay bridge may set these provenance fields. */
  readonly source?: 'yarn-push-replay'
  readonly replayBoardId?: VisitorActivityReplayBoardId
}

export type VisitorActivityRecordResult = 'added' | 'full' | 'invalid' | 'disposed' | 'duplicate'

const emptyEntries: readonly VisitorActivityEntry[] = Object.freeze([])

export function isVisitorActivityKind(value: unknown): value is VisitorActivityKind {
  return VISITOR_ACTIVITY_KINDS.some(kind => kind === value)
}

export function isVisitorActivityReplayBoardId(value: unknown): value is VisitorActivityReplayBoardId {
  return typeof value === 'string' && VISITOR_ACTIVITY_REPLAY_BOARD_IDS.some(board => board === value)
}

export function visitorActivityDefinition(kind: unknown): VisitorActivityDefinition | undefined {
  return isVisitorActivityKind(kind)
    ? VISITOR_ACTIVITY_DEFINITIONS.find(definition => definition.kind === kind)
    : undefined
}

/** Create once per Nest page visit. It deliberately accepts only fixed marker IDs. */
export function createVisitorActivityLog() {
  const entries = shallowRef(emptyEntries)
  let nextId = 1
  let disposed = false

  function clear(): void {
    entries.value = emptyEntries
  }

  return {
    get entries(): readonly VisitorActivityEntry[] { return entries.value },
    record(kind: unknown): VisitorActivityRecordResult {
      if (disposed) return 'disposed'
      const definition = visitorActivityDefinition(kind)
      if (!definition) return 'invalid'
      if (entries.value.length >= VISITOR_ACTIVITY_CAPACITY) return 'full'
      const entry = Object.freeze({ id: nextId++, kind: definition.kind, label: definition.label })
      entries.value = Object.freeze([...entries.value, entry])
      return 'added'
    },
    /** Record one fixed replay keepsake per authored board for this page visit. */
    recordReplayKeepsake(boardId: unknown): VisitorActivityRecordResult {
      if (disposed) return 'disposed'
      if (!isVisitorActivityReplayBoardId(boardId)) return 'invalid'
      if (entries.value.some(entry => entry.source === 'yarn-push-replay' && entry.replayBoardId === boardId)) return 'duplicate'
      if (entries.value.length >= VISITOR_ACTIVITY_CAPACITY) return 'full'
      const definition = visitorActivityDefinition('keepsake')!
      const entry = Object.freeze({
        id: nextId++, kind: definition.kind, label: definition.label,
        source: 'yarn-push-replay' as const, replayBoardId: boardId,
      })
      entries.value = Object.freeze([...entries.value, entry])
      return 'added'
    },
    clear(): void {
      if (!disposed) clear()
    },
    reset(): void {
      if (!disposed) clear()
    },
    dispose(): void {
      disposed = true
      clear()
    },
  }
}

export type VisitorActivityLog = ReturnType<typeof createVisitorActivityLog>
