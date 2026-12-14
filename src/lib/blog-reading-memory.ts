export const READING_MEMORY_KEY = 'tangwz:blog-reading-progress'
export const MAX_READING_RECORDS = 60
export const MAX_READING_CHARACTERS = 20_000
export const READING_WRITE_DELAY = 1000
export interface ReadingRecord { ratio: number; updatedAt: number }

const records = new Map<string, ReadingRecord>()
let loaded = false
let sessionOnly = false
const validSlug = (slug: unknown): slug is string => typeof slug === 'string' && slug.length > 0 && slug.length <= 200 && !/[\u0000-\u001f\u007f]/.test(slug)
const validRecord = (value: unknown): value is ReadingRecord => {
  if (!value || typeof value !== 'object') return false
  const item = value as ReadingRecord
  return Number.isFinite(item.ratio) && item.ratio >= 0 && item.ratio <= 1 &&
    Number.isSafeInteger(item.updatedAt) && item.updatedAt >= 0 && item.updatedAt <= Date.now() + 60_000
}

function load(): void {
  if (loaded) return
  loaded = true
  try {
    const raw = window.localStorage.getItem(READING_MEMORY_KEY)
    if (!raw) return
    if (raw.length > MAX_READING_CHARACTERS) throw new Error('Oversized reading memory')
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) throw new Error('Invalid reading memory')
    const valid = parsed.filter((entry): entry is [string, ReadingRecord] =>
      Array.isArray(entry) && entry.length === 2 && validSlug(entry[0]) && validRecord(entry[1]))
    valid.sort((a, b) => a[1].updatedAt - b[1].updatedAt)
    for (const [slug, value] of valid.slice(-MAX_READING_RECORDS)) records.set(slug, { ratio: value.ratio, updatedAt: value.updatedAt })
  } catch { sessionOnly = true }
}

export function readReadingMemory(slug: string): { record: ReadingRecord | null; sessionOnly: boolean } {
  load()
  const value = validSlug(slug) ? records.get(slug) : undefined
  return { record: value ? { ...value } : null, sessionOnly }
}

/** A bounded, copied snapshot for the explicitly opened local report; no article IDs. */
export function readReadingMemorySnapshot(): { records: ReadingRecord[]; sessionOnly: boolean } {
  load()
  return { records: Array.from(records.values(), value => ({ ...value })), sessionOnly }
}

export function writeReadingMemory(slug: string, ratio: number): boolean {
  load()
  if (!validSlug(slug) || !Number.isFinite(ratio) || ratio < 0 || ratio > 1) return sessionOnly
  records.delete(slug)
  records.set(slug, { ratio, updatedAt: Date.now() })
  while (records.size > MAX_READING_RECORDS) records.delete(records.keys().next().value!)
  // The size cap also covers worst-case escaped slugs, independently of the count cap.
  let raw = JSON.stringify([...records])
  while (raw.length > MAX_READING_CHARACTERS && records.size > 1) {
    records.delete(records.keys().next().value!)
    raw = JSON.stringify([...records])
  }
  if (!sessionOnly) {
    try { window.localStorage.setItem(READING_MEMORY_KEY, raw) }
    catch { sessionOnly = true }
  }
  return sessionOnly
}

export function bodyReadingRatio(body: HTMLElement, viewportHeight: number): number {
  const rect = body.getBoundingClientRect()
  const distance = rect.height - viewportHeight
  return distance > 0 ? Math.max(0, Math.min(1, -rect.top / distance)) : rect.bottom <= viewportHeight ? 1 : 0
}

export function bodyReadingTop(body: HTMLElement, ratio: number, viewportHeight: number, scrollY: number): number {
  const rect = body.getBoundingClientRect()
  return Math.max(0, scrollY + rect.top + Math.max(0, rect.height - viewportHeight) * ratio)
}

/** Decode lazy images and wait for fonts/layout, but never hold navigation hostage.
 * Aborting disposes the deadline and both animation frames immediately. */
export function waitForReadingLayout(body: HTMLElement, signal: AbortSignal, ratio = 1): Promise<boolean> {
  return new Promise(resolve => {
    if (signal.aborted) { resolve(false); return }
    let frame: number | undefined
    let timer: number | undefined
    let finished = false
    let layingOut = false
    const finish = (ready: boolean) => {
      if (finished) return
      finished = true
      if (timer !== undefined) window.clearTimeout(timer)
      if (frame !== undefined) window.cancelAnimationFrame(frame)
      signal.removeEventListener('abort', abort)
      resolve(ready)
    }
    const abort = () => finish(false)
    signal.addEventListener('abort', abort, { once: true })
    const layout = () => {
      if (finished || layingOut) return
      layingOut = true
      frame = window.requestAnimationFrame(() => {
        frame = window.requestAnimationFrame(() => finish(true))
      })
    }
    // Deadline also bounds animation frames suspended in a hidden tab.
    timer = window.setTimeout(() => finish(true), 2500)
    const rect = body.getBoundingClientRect()
    const visibleEnd = rect.top + Math.max(0, rect.height - window.innerHeight) * ratio + window.innerHeight
    const images = Array.from(body.querySelectorAll('img')).filter(image => image.getBoundingClientRect().top <= visibleEnd)
    const pending = images.map(image => {
      image.loading = 'eager'
      try { return image.decode().catch(() => {}) } catch { return Promise.resolve() }
    })
    void Promise.all([...pending, document.fonts?.ready ?? Promise.resolve()]).then(layout, layout)
  })
}
