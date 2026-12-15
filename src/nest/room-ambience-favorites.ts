import { isRoomAmbienceId, ROOM_AMBIENCES, type RoomAmbienceId } from './room-ambience.ts'

export const ROOM_AMBIENCE_FAVORITES_KEY = 'tangwz:nest-room-ambience-favorites'
export const ROOM_AMBIENCE_FAVORITES_VERSION = 1
export const ROOM_AMBIENCE_FAVORITES_LIMIT = ROOM_AMBIENCES.length
export const ROOM_AMBIENCE_COMBOS_KEY = 'tangwz:nest-room-ambience-combos'
export const ROOM_AMBIENCE_COMBOS_VERSION = 1
export const ROOM_AMBIENCE_COMBOS_LIMIT = 4

export interface RoomAmbienceCombo {
  readonly slot: number
  readonly ids: readonly RoomAmbienceId[]
}

export interface RoomAmbienceSuggestion {
  readonly period: 'night' | 'morning' | 'day' | 'dusk' | 'evening'
  readonly periodLabel: string
  readonly ambience: RoomAmbienceId
}

const PERIOD_SUGGESTIONS: Readonly<Record<RoomAmbienceSuggestion['period'], RoomAmbienceSuggestion>> = Object.freeze({
  night: Object.freeze({ period: 'night', periodLabel: '夜间', ambience: 'cinema' }),
  morning: Object.freeze({ period: 'morning', periodLabel: '清晨', ambience: 'reading' }),
  day: Object.freeze({ period: 'day', periodLabel: '白天', ambience: 'home' }),
  dusk: Object.freeze({ period: 'dusk', periodLabel: '傍晚', ambience: 'reading' }),
  evening: Object.freeze({ period: 'evening', periodLabel: '夜晚', ambience: 'cinema' }),
})

function normalizeIds(value: unknown): RoomAmbienceId[] {
  if (!Array.isArray(value)) return []
  const result: RoomAmbienceId[] = []
  for (const id of value) {
    if (isRoomAmbienceId(id) && !result.includes(id)) result.push(id)
    if (result.length >= ROOM_AMBIENCE_FAVORITES_LIMIT) break
  }
  return result
}

/** Parse only the versioned, fixed-preset allowlist; malformed storage is empty. */
export function parseRoomAmbienceFavorites(raw: unknown): readonly RoomAmbienceId[] {
  if (typeof raw !== 'string' || raw.length > 512) return Object.freeze([])
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return Object.freeze([])
    const record = parsed as { version?: unknown; ids?: unknown }
    if (record.version !== ROOM_AMBIENCE_FAVORITES_VERSION) return Object.freeze([])
    return Object.freeze(normalizeIds(record.ids))
  } catch {
    return Object.freeze([])
  }
}

export function serializeRoomAmbienceFavorites(value: unknown): string {
  return JSON.stringify({ version: ROOM_AMBIENCE_FAVORITES_VERSION, ids: normalizeIds(value) })
}

function normalizeCombo(value: unknown, slot: number): RoomAmbienceCombo | null {
  if (!Array.isArray(value)) return null
  const ids = normalizeIds(value)
  if (ids.length < 2 || ids.length !== value.length) return null
  return Object.freeze({ slot, ids: Object.freeze(ids) })
}

function normalizeCombos(value: unknown): readonly RoomAmbienceCombo[] {
  if (!Array.isArray(value)) return Object.freeze([])
  try {
    const combos: RoomAmbienceCombo[] = []
    for (const candidate of value) {
      if (combos.length >= ROOM_AMBIENCE_COMBOS_LIMIT) break
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) continue
      let normalized: RoomAmbienceCombo | null = null
      try {
        normalized = normalizeCombo((candidate as { ids?: unknown }).ids, combos.length)
      } catch {
        // A malformed storage proxy or getter is simply not a combination.
      }
      if (normalized && !combos.some(item => item.ids.join(',') === normalized!.ids.join(','))) combos.push(normalized)
    }
    return Object.freeze(combos)
  } catch {
    return Object.freeze([])
  }
}

export function parseRoomAmbienceCombos(raw: unknown): readonly RoomAmbienceCombo[] {
  if (typeof raw !== 'string' || raw.length > 4096) return Object.freeze([])
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return Object.freeze([])
    const record = parsed as { version?: unknown; combos?: unknown }
    return record.version === ROOM_AMBIENCE_COMBOS_VERSION ? normalizeCombos(record.combos) : Object.freeze([])
  } catch { return Object.freeze([]) }
}

export function serializeRoomAmbienceCombos(value: unknown): string {
  try {
    return JSON.stringify({ version: ROOM_AMBIENCE_COMBOS_VERSION, combos: normalizeCombos(value) })
  } catch {
    return JSON.stringify({ version: ROOM_AMBIENCE_COMBOS_VERSION, combos: [] })
  }
}

export function saveRoomAmbienceCombo(current: readonly RoomAmbienceCombo[], ids: unknown): readonly RoomAmbienceCombo[] | null {
  const normalized = normalizeCombo(ids, 0)
  const existing = normalizeCombos(current)
  if (!normalized || !Array.isArray(current) || existing.length !== current.length) return null
  if (existing.some(item => item.ids.join(',') === normalized.ids.join(','))) return current
  if (existing.length >= ROOM_AMBIENCE_COMBOS_LIMIT) return null
  return Object.freeze([...current, Object.freeze({ slot: existing.length, ids: normalized.ids })])
}

export function removeRoomAmbienceCombo(current: readonly RoomAmbienceCombo[], slot: unknown): readonly RoomAmbienceCombo[] | null {
  const normalized = normalizeCombos(current)
  if (!Array.isArray(current) || normalized.length !== current.length
    || typeof slot !== 'number' || !Number.isInteger(slot) || slot < 0 || slot >= current.length) return null
  return Object.freeze(current.filter((_, index) => index !== slot).map((item, index) => Object.freeze({ slot: index, ids: Object.freeze([...item.ids]) })))
}

export function toggleRoomAmbienceFavorite(
  current: unknown,
  value: unknown,
): readonly RoomAmbienceId[] | null {
  if (!isRoomAmbienceId(value)) return null
  const next = normalizeIds(current)
  const index = next.indexOf(value)
  if (index >= 0) next.splice(index, 1)
  else if (next.length < ROOM_AMBIENCE_FAVORITES_LIMIT) next.push(value)
  else return Object.freeze(next)
  return Object.freeze(next)
}

export function isRoomAmbienceFavorite(current: readonly RoomAmbienceId[], value: unknown): boolean {
  return isRoomAmbienceId(value) && current.includes(value)
}

/** Advisory local-time recommendation only; callers require an explicit trusted apply click. */
export function sampleRoomAmbienceSuggestion(date: Date): RoomAmbienceSuggestion | null {
  let hour: number
  try {
    // Built-in Date accessors accept real Dates across realms, not arbitrary objects.
    if (!Number.isFinite(Date.prototype.getTime.call(date))) return null
    hour = Date.prototype.getHours.call(date)
  } catch { return null }
  const period: RoomAmbienceSuggestion['period'] = hour < 6 || hour >= 21 ? 'night'
    : hour < 10 ? 'morning'
      : hour < 16 ? 'day'
        : hour < 18 ? 'dusk' : 'evening'
  return PERIOD_SUGGESTIONS[period]
}
