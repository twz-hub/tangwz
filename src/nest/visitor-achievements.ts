/** Finite, visitor-local keepsakes; never stores identity, text, dates or scene revisions. */
export const VISITOR_ACHIEVEMENTS_KEY = 'tangwz:nest-achievements'
export const VISITOR_ACHIEVEMENTS_MAX_BYTES = 2048
export const VISITOR_ACHIEVEMENT_OBJECTS = ['cat', 'tea', 'curtain', 'fire', 'art', 'yarn'] as const
export type VisitorAchievementObject = typeof VISITOR_ACHIEVEMENT_OBJECTS[number]

export interface VisitorAchievementState {
  version: 1
  interactions: readonly VisitorAchievementObject[]
  memoryWon: boolean
  photoCaptured: boolean
}

/** The caller forwards completed actions only, never menu clicks or restored discoveries.
 * A photo event means a real, nonempty capture Blob was produced, not opening photo mode.
 * A game event means the memory game's win condition was met, not starting/leaving it.
 */
export type VisitorAchievementEvent =
  | { type: 'interaction'; object: VisitorAchievementObject }
  | { type: 'game-won'; game: 'memory' }
  | { type: 'photo-captured' }

export type VisitorAchievementCategory = 'objects' | 'activities'

export interface VisitorAchievementBadge {
  id: 'first-pet' | 'room-explorer' | 'memory-winner' | 'first-photo' | 'object-collector' | 'visit-trifecta'
  category: VisitorAchievementCategory
  title: string
  description: string
  unlocked: boolean
  progressText?: string
}

export function createVisitorAchievementState(): VisitorAchievementState {
  return { version: 1, interactions: [], memoryWon: false, photoCaptured: false }
}

function validObject(value: unknown): value is VisitorAchievementObject {
  return VISITOR_ACHIEVEMENT_OBJECTS.some(object => object === value)
}

function canonicalState(state: VisitorAchievementState): VisitorAchievementState {
  return {
    version: 1,
    interactions: VISITOR_ACHIEVEMENT_OBJECTS.filter(object => state.interactions.includes(object)),
    memoryWon: state.memoryWon === true,
    photoCaptured: state.photoCaptured === true,
  }
}

/** Immutable and monotonic between explicit user resets; each kind can count only once. */
export function applyVisitorAchievementEvent(state: VisitorAchievementState, event: unknown): VisitorAchievementState {
  if (!event || typeof event !== 'object' || Array.isArray(event)) return state
  const value = event as Record<string, unknown>
  if (value.type === 'interaction' && validObject(value.object)) {
    if (state.interactions.includes(value.object)) return state
    const object = value.object
    return { ...canonicalState(state), interactions: VISITOR_ACHIEVEMENT_OBJECTS.filter(item => item === object || state.interactions.includes(item)) }
  }
  if (value.type === 'game-won' && value.game === 'memory' && !state.memoryWon) {
    return { ...canonicalState(state), memoryWon: true }
  }
  if (value.type === 'photo-captured' && !state.photoCaptured) {
    return { ...canonicalState(state), photoCaptured: true }
  }
  return state
}

/** Badge status and progress are derived from v1 completion flags, never persisted. */
export function visitorAchievementBadges(state: VisitorAchievementState): VisitorAchievementBadge[] {
  const progress = canonicalState(state)
  const objectCount = progress.interactions.length
  const objectTotal = VISITOR_ACHIEVEMENT_OBJECTS.length
  const pettedCat = progress.interactions.includes('cat')
  const remaining = [
    pettedCat ? '' : '摸麦麦',
    progress.memoryWon ? '' : '赢一局记忆配对',
    progress.photoCaptured ? '' : '成功拍摄场景照片',
  ].filter(Boolean)
  return [
    { id: 'first-pet', category: 'objects', title: '初次摸摸', description: '在场景中实际完成一次摸麦麦的互动。', unlocked: pettedCat },
    {
      id: 'room-explorer', category: 'objects', title: '小窝探访者',
      description: '实际互动过麦麦、茶杯、窗帘、壁炉、挂画、毛线球中的四种；重复同一种不累加。',
      unlocked: objectCount >= 4, progressText: `已完成 ${objectCount} 种互动，目标 4 种。`,
    },
    { id: 'memory-winner', category: 'activities', title: '记忆搭档', description: '完整赢得一局记忆配对游戏。', unlocked: progress.memoryWon },
    { id: 'first-photo', category: 'activities', title: '留住一帧', description: '在拍照模式中成功生成一张场景照片；仅打开相机不计入。', unlocked: progress.photoCaptured },
    {
      id: 'object-collector', category: 'objects', title: '小窝六景',
      description: '在场景中与麦麦、茶杯、窗帘、壁炉、挂画、毛线球各完成一次互动。',
      unlocked: objectCount === objectTotal, progressText: `已完成 ${objectCount} 种互动，共 ${objectTotal} 种。`,
    },
    {
      id: 'visit-trifecta', category: 'activities', title: '一趟满载而归',
      description: '实际摸过麦麦、赢得一局记忆配对并成功拍摄一张场景照片；不必在同一次探访完成。',
      unlocked: remaining.length === 0,
      progressText: `已完成 ${3 - remaining.length} 项，共 3 项。${remaining.length ? `还需：${remaining.join('、')}。` : ''}`,
    },
  ]
}

/** Reject corrupt/oversized envelopes; retain only fixed v1 fields and whitelisted values. */
export function parseVisitorAchievements(raw: string | null | undefined): VisitorAchievementState {
  if (typeof raw !== 'string' || raw.length > VISITOR_ACHIEVEMENTS_MAX_BYTES
    || new TextEncoder().encode(raw).byteLength > VISITOR_ACHIEVEMENTS_MAX_BYTES) return createVisitorAchievementState()
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return createVisitorAchievementState()
    const record = value as Record<string, unknown>
    if (record.version !== 1 || !Array.isArray(record.interactions)
      || record.interactions.length > VISITOR_ACHIEVEMENT_OBJECTS.length
      || typeof record.memoryWon !== 'boolean' || typeof record.photoCaptured !== 'boolean') return createVisitorAchievementState()
    const interactions = record.interactions
    return {
      version: 1,
      interactions: VISITOR_ACHIEVEMENT_OBJECTS.filter(object => interactions.includes(object)),
      memoryWon: record.memoryWon,
      photoCaptured: record.photoCaptured,
    }
  } catch { return createVisitorAchievementState() }
}

/** A fully unlocked v1 payload is under 200 ASCII bytes; caller extras never serialize. */
export function serializeVisitorAchievements(state: VisitorAchievementState): string {
  return JSON.stringify(canonicalState(state))
}

export type VisitorAchievementStorage = Pick<Storage, 'getItem' | 'setItem'>

/** Storage is injected by the owner; even a throwing localStorage getter stays outside. */
export function loadVisitorAchievements(storage: VisitorAchievementStorage | null): { state: VisitorAchievementState; storageAvailable: boolean } {
  try {
    if (storage) return { state: parseVisitorAchievements(storage.getItem(VISITOR_ACHIEVEMENTS_KEY)), storageAvailable: true }
  } catch { /* Denied storage must not block the in-memory experience. */ }
  return { state: createVisitorAchievementState(), storageAvailable: false }
}

/** Returns availability only. Never mutates or discards the caller's in-memory state. */
export function saveVisitorAchievements(storage: VisitorAchievementStorage | null, state: VisitorAchievementState): boolean {
  try {
    if (storage) {
      storage.setItem(VISITOR_ACHIEVEMENTS_KEY, serializeVisitorAchievements(state))
      return true
    }
  } catch { /* Quota/security failures leave progress in the caller's memory. */ }
  return false
}
