/** Browser-local room keepsakes. No dates, counters, identity or private content. */
export const ROOM_GROWTH_KEY = 'tangwz:nest-room-growth'
export const ROOM_GROWTH_MAX_BYTES = 2048
export const ROOM_GROWTH_INTERACTIONS = ['cat', 'tea', 'curtain', 'art', 'yarn', 'plant', 'fire', 'lamp'] as const
export type RoomGrowthInteractionKind = typeof ROOM_GROWTH_INTERACTIONS[number]
export type RoomGrowthDecorationId = 'wall-sprig' | 'keepsake-shelf' | 'woven-banner'

export const ROOM_GROWTH_DECORATIONS: readonly {
  id: RoomGrowthDecorationId; title: string; description: string; required: number
}[] = [
  { id: 'wall-sprig', title: '一枝墙绿', description: '墙边的小枝叶', required: 2 },
  { id: 'keepsake-shelf', title: '小小置物架', description: '留住片刻的小陶罐', required: 4 },
  { id: 'woven-banner', title: '柔软挂毯', description: '一块安静的织物', required: 6 },
]

export interface RoomGrowthState {
  version: 1
  interactions: readonly RoomGrowthInteractionKind[]
  selected: readonly RoomGrowthDecorationId[]
}

export function createRoomGrowthState(): RoomGrowthState {
  return { version: 1, interactions: [], selected: [] }
}

function validKind(value: unknown): value is RoomGrowthInteractionKind {
  return ROOM_GROWTH_INTERACTIONS.some(kind => kind === value)
}

export function unlockedRoomGrowthIds(state: RoomGrowthState): RoomGrowthDecorationId[] {
  const count = new Set(state.interactions.filter(validKind)).size
  return ROOM_GROWTH_DECORATIONS.filter(item => count >= item.required).map(item => item.id)
}

/** Strict bounded envelope; unknown/old versions never carry progress forward. */
export function parseRoomGrowth(raw: string | null | undefined): RoomGrowthState {
  if (typeof raw !== 'string' || raw.length > ROOM_GROWTH_MAX_BYTES
    || new TextEncoder().encode(raw).byteLength > ROOM_GROWTH_MAX_BYTES) return createRoomGrowthState()
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return createRoomGrowthState()
    const record = value as Record<string, unknown>
    if (record.version !== 1 || !Array.isArray(record.interactions) || !Array.isArray(record.selected)
      || record.interactions.length > ROOM_GROWTH_INTERACTIONS.length
      || record.selected.length > ROOM_GROWTH_DECORATIONS.length) return createRoomGrowthState()
    const interactionValues = record.interactions
    const selectedValues = record.selected
    const interactions = ROOM_GROWTH_INTERACTIONS.filter(kind => interactionValues.includes(kind))
    const unlocked = unlockedRoomGrowthIds({ version: 1, interactions, selected: [] })
    return { version: 1, interactions, selected: unlocked.filter(id => selectedValues.includes(id)) }
  } catch { return createRoomGrowthState() }
}

export function serializeRoomGrowth(state: RoomGrowthState): string {
  // Persist only the bounded allowlist, never caller extras, revisions or timestamps.
  const interactions = ROOM_GROWTH_INTERACTIONS.filter(kind => state.interactions.includes(kind))
  const unlocked = unlockedRoomGrowthIds({ version: 1, interactions, selected: [] })
  return JSON.stringify({ version: 1, interactions, selected: unlocked.filter(id => state.selected.includes(id)) })
}

/** Call only for a newly accepted scene interaction revision, not UI clicks/onState repeats.
 * Each kind counts once for all time; revisions are scene-local and deliberately not stored.
 */
export function recordRoomGrowthInteraction(state: RoomGrowthState, kind: unknown): RoomGrowthState {
  if (!validKind(kind) || state.interactions.includes(kind)) return state
  const before = unlockedRoomGrowthIds(state)
  const interactions = ROOM_GROWTH_INTERACTIONS.filter(item => item === kind || state.interactions.includes(item))
  const after = unlockedRoomGrowthIds({ version: 1, interactions, selected: [] })
  return { version: 1, interactions, selected: after.filter(id => !before.includes(id) || state.selected.includes(id)) }
}

export function toggleRoomGrowthDecoration(state: RoomGrowthState, id: unknown): RoomGrowthState {
  const unlocked = unlockedRoomGrowthIds(state)
  if (!unlocked.some(candidate => candidate === id)) return state
  return { ...state, selected: unlocked.filter(candidate => candidate === id
    ? !state.selected.includes(candidate) : state.selected.includes(candidate)) }
}
