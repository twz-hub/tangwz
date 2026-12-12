export type HomeFootprint = { path: string; at: number }
export type HomeFootprintStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
export type HomeFootprintSnapshot = {
  enabled: boolean
  visits: HomeFootprint[]
  volatile: boolean
  eraseFailed: boolean
}

export const HOME_FOOTPRINT_STORAGE_KEY = 'tangwz:home-footprints:v1'
export const HOME_FOOTPRINT_MAX = 12
const VERSION = 1
const EARLIEST_TIMESTAMP = Date.UTC(2000, 0, 1)
const publicPages = new Set(['/', '/tangwz', '/lixq', '/blog', '/love', '/guestbook', '/about'])

export function isPublicFootprintPath(value: unknown): value is string {
  return typeof value === 'string'
    && (publicPages.has(value) || /^\/blog\/[a-z0-9-]{1,200}$/.test(value))
}

export function isValidHomeFootprint(value: unknown, now: number): value is HomeFootprint {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<HomeFootprint>
  return isPublicFootprintPath(item.path)
    && typeof item.at === 'number'
    && Number.isSafeInteger(item.at)
    && item.at >= EARLIEST_TIMESTAMP
    && item.at <= now
}

export function createHomeFootprintStore(storage?: HomeFootprintStorage) {
  let loaded = false
  let enabled = false
  let visits: HomeFootprint[] = []
  let volatile = !storage
  let eraseFailed = false

  const snapshot = (): HomeFootprintSnapshot => ({
    enabled,
    visits: visits.map(item => ({ ...item })),
    volatile,
    eraseFailed,
  })
  const persist = (): void => {
    if (!enabled || volatile || !storage) return
    try {
      storage.setItem(HOME_FOOTPRINT_STORAGE_KEY, JSON.stringify({ version: VERSION, enabled: true, visits }))
    } catch {
      volatile = true
      // Do not keep a stale consent/history snapshot after a failed write.
      erase()
    }
  }
  const erase = (): void => {
    if (!storage) return
    try {
      storage.removeItem(HOME_FOOTPRINT_STORAGE_KEY)
      eraseFailed = false
    } catch {
      eraseFailed = true
    }
  }
  const restore = (now = Date.now()): void => {
    if (loaded) return
    loaded = true
    if (!storage) return
    try {
      const raw = storage.getItem(HOME_FOOTPRINT_STORAGE_KEY)
      // Missing/corrupt data stays untouched: consent is never inferred or rewritten.
      if (!raw || raw.length > 8192) return
      const data: unknown = JSON.parse(raw)
      if (!data || typeof data !== 'object') return
      const value = data as { version?: unknown; enabled?: unknown; visits?: unknown }
      if (value.version !== VERSION || value.enabled !== true || !Array.isArray(value.visits)
        || value.visits.length > HOME_FOOTPRINT_MAX
        || !value.visits.every(item => isValidHomeFootprint(item, now))) return
      const seen = new Set<string>()
      visits = (value.visits as HomeFootprint[]).slice().sort((a, b) => b.at - a.at)
        .filter(item => {
          if (seen.has(item.path)) return false
          seen.add(item.path)
          return true
        })
        .map(item => ({ path: item.path, at: item.at }))
      enabled = true
    } catch {
      volatile = true
    }
  }
  const enable = (): void => {
    enabled = true
    persist()
  }
  const record = (path: unknown, at = Date.now()): void => {
    const now = Date.now()
    const candidate = { path, at }
    if (!enabled || !isValidHomeFootprint(candidate, now)) return
    if (visits[0]?.path === candidate.path) return
    visits = [candidate, ...visits.filter(item => item.path !== candidate.path && isValidHomeFootprint(item, now))]
      .slice(0, HOME_FOOTPRINT_MAX)
    persist()
  }
  const deleteAndDisable = (): void => {
    enabled = false
    visits = []
    erase()
  }
  return {
    restore,
    enable,
    record,
    deleteAndDisable,
    snapshot,
    get loaded() { return loaded },
  }
}
