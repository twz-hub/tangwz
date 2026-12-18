export const READING_MEMORY_KEY = 'tangwz:blog-reading-progress'
export const MAX_READING_RECORDS = 60
export const MAX_READING_CHARACTERS = 20_000
export const READING_WRITE_DELAY = 1000
export interface ReadingRecord { ratio: number; updatedAt: number }
export interface ReadingMemoryExport { slug: string; ratio: number; updatedAt: number }
export const READING_MEMORY_EXPORT_FORMAT = 'tangwz-reading-progress'

/** An ephemeral observation, never persisted or included in an export. */
export interface ReadingMemoryCheckpoint {
  readonly raw: string | null
  readonly record: ReadingRecord | null
}
export interface ReadingMemoryWrite {
  observedAt: number
  checkpoint?: ReadingMemoryCheckpoint
}
export interface ReadingMemoryResult {
  record: ReadingRecord | null
  sessionOnly: boolean
  checkpoint: ReadingMemoryCheckpoint
}
interface ReadingStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}
type RecordEntries = [string, ReadingRecord][]
interface StorageSnapshot {
  storage: ReadingStorage
  raw: string | null
  entries: RecordEntries
}

const validSlug = (slug: unknown): slug is string => typeof slug === 'string' && slug.length > 0 && slug.length <= 200 && !/[\u0000-\u001f\u007f]/.test(slug)
const validRatio = (ratio: unknown): ratio is number => typeof ratio === 'number' && Number.isFinite(ratio) && ratio >= 0 && ratio <= 1
const validTime = (time: unknown, now: number): time is number => typeof time === 'number' && Number.isSafeInteger(time) && time >= 0 && time <= now + 60_000
const copyRecord = (value: ReadingRecord): ReadingRecord => ({ ratio: value.ratio, updatedAt: value.updatedAt })
const sameRecord = (left: ReadingRecord | null | undefined, right: ReadingRecord | null | undefined): boolean =>
  left?.ratio === right?.ratio && left?.updatedAt === right?.updatedAt

function orderedEntries(values: Iterable<[string, ReadingRecord]>): RecordEntries {
  // Resolve duplicate slugs before limiting, so duplicates cannot evict real records.
  const unique = new Map<string, ReadingRecord>()
  for (const [slug, record] of values) {
    const previous = unique.get(slug)
    if (!previous || record.updatedAt >= previous.updatedAt) unique.set(slug, copyRecord(record))
  }
  // Modern engines use stable sort: equal millisecond timestamps retain the
  // storage/insertion order, so a just-written record remains newest at the cap.
  return [...unique].sort((a, b) => a[1].updatedAt - b[1].updatedAt).slice(-MAX_READING_RECORDS)
}

function boundedEntries(values: Iterable<[string, ReadingRecord]>): { entries: RecordEntries; raw: string } {
  const entries = orderedEntries(values)
  let raw = JSON.stringify(entries)
  // The character cap includes escaped slugs, independently of the record-count cap.
  while (raw.length > MAX_READING_CHARACTERS && entries.length > 0) {
    entries.shift()
    raw = JSON.stringify(entries)
  }
  return { entries, raw }
}

function storedRecords(raw: string | null, now: number): RecordEntries {
  if (raw === null) return []
  if (typeof raw !== 'string' || raw.length > MAX_READING_CHARACTERS) throw new Error('Oversized reading memory')
  const parsed: unknown = JSON.parse(raw)
  if (!Array.isArray(parsed)) throw new Error('Invalid reading memory')
  const entries: RecordEntries = []
  for (const entry of parsed) {
    if (!Array.isArray(entry) || entry.length !== 2 || !validSlug(entry[0])) continue
    const record = entry[1] as Partial<ReadingRecord> | null
    if (!record || typeof record !== 'object' || Array.isArray(record) || !validRatio(record.ratio) || !validTime(record.updatedAt, now)) continue
    entries.push([entry[0], { ratio: record.ratio, updatedAt: record.updatedAt }])
  }
  return boundedEntries(entries).entries
}

export function decodeReadingMemoryExport(raw: string, now = Date.now()): ReadingMemoryExport[] {
  if (raw.length > MAX_READING_CHARACTERS * 2) throw new Error('size')
  let value: unknown
  try { value = JSON.parse(raw) } catch { throw new Error('format') }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('format')
  const bundle = value as Record<string, unknown>
  if (bundle.format !== READING_MEMORY_EXPORT_FORMAT || bundle.version !== 1 || !Array.isArray(bundle.entries)
    || bundle.entries.length > MAX_READING_RECORDS) throw new Error('format')
  const seen = new Set<string>()
  const entries: ReadingMemoryExport[] = []
  for (const entry of bundle.entries) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error('entry')
    const item = entry as Record<string, unknown>
    if (!validSlug(item.slug) || item.slug === '.' || item.slug === '..' || seen.has(item.slug)
      || !validRatio(item.ratio) || !validTime(item.updatedAt, now)) throw new Error('entry')
    seen.add(item.slug)
    entries.push({ slug: item.slug, ratio: item.ratio, updatedAt: item.updatedAt })
  }
  return entries.sort((a, b) => a.updatedAt - b.updatedAt)
}

export function encodeReadingMemoryExport(entries: readonly ReadingMemoryExport[]): string {
  return JSON.stringify({ format: READING_MEMORY_EXPORT_FORMAT, version: 1, entries: entries.slice(-MAX_READING_RECORDS) })
}

/**
 * A store represents one tab's bounded fallback, not a second authoritative database.
 * Every healthy read/write re-reads storage. Never union a stale tab Map into it:
 * absence may mean another tab deliberately removed or evicted that record.
 *
 * localStorage has no atomic compare-and-swap. This rebases sequential operations
 * and rejects observed stale work; genuinely overlapping read/set operations and
 * an unobserved remove/recreate ABA remain outside that guarantee. No spin/retry,
 * BroadcastChannel, extra key, persistent tombstone, polling or lock is introduced.
 */
export function createReadingMemoryStore(getStorage: () => ReadingStorage, clock: () => number = Date.now) {
  let records = new Map<string, ReadingRecord>()
  let loaded = false
  let sessionOnly = false
  let lastRaw: string | null = null

  function inspect(): StorageSnapshot {
    const storage = getStorage()
    const raw = storage.getItem(READING_MEMORY_KEY)
    return { storage, raw, entries: storedRecords(raw, clock()) }
  }

  function adopt(entries: RecordEntries, raw: string | null): void {
    records = new Map(entries.map(([slug, record]) => [slug, copyRecord(record)]))
    lastRaw = raw
  }

  function load(): boolean {
    if (loaded) return false
    loaded = true
    try {
      const latest = inspect()
      adopt(latest.entries, latest.raw)
    } catch { sessionOnly = true }
    return true
  }

  function refresh(): void {
    if (load() || sessionOnly) return
    try {
      const latest = inspect()
      adopt(latest.entries, latest.raw)
    } catch {
      // A transient corrupt/unreadable snapshot must not erase the last usable one.
      // A later refresh may recover; a write still has to re-read before persisting.
    }
  }

  function read(slug: string): ReadingMemoryResult {
    refresh()
    const value = validSlug(slug) ? records.get(slug) : undefined
    return {
      record: value ? copyRecord(value) : null,
      sessionOnly,
      checkpoint: Object.freeze({ raw: lastRaw, record: value ? copyRecord(value) : null }),
    }
  }

  function snapshot(): { records: ReadingRecord[]; sessionOnly: boolean } {
    refresh()
    return { records: Array.from(records.values(), copyRecord), sessionOnly }
  }

  function exported(): { entries: ReadingMemoryExport[]; sessionOnly: boolean } {
    refresh()
    return { entries: Array.from(records, ([slug, record]) => ({ slug, ...copyRecord(record) })), sessionOnly }
  }

  function retainSession(slug: string, ratio: number, observedAt: number): void {
    const current = records.get(slug)
    // A delayed flush cannot roll back a more recent in-session observation either.
    if (current && current.updatedAt > observedAt) return
    const candidate = new Map(records)
    candidate.delete(slug)
    candidate.set(slug, { ratio, updatedAt: observedAt })
    const bounded = boundedEntries(candidate)
    adopt(bounded.entries, lastRaw)
  }

  function staleObservation(slug: string, latest: StorageSnapshot, context: ReadingMemoryWrite): boolean {
    if (!context.checkpoint) {
      const current = new Map(latest.entries).get(slug)
      return Boolean(current && current.updatedAt > context.observedAt)
    }
    const checkpoint = context.checkpoint
    const current = new Map(latest.entries).get(slug)
    if (checkpoint.raw === latest.raw) return false
    // An explicit whole-key removal invalidates the pending observation even when
    // its captured article did not yet have a record to put in the key.
    if (latest.raw === null) return true
    // A previously persisted record disappearing means this tab's pending sample
    // must not resurrect a clear, eviction or removal from another tab.
    if (checkpoint.record && !current) return true
    // Prefer a competing same-article write when this sample was actually observed
    // before that stored record, regardless of how far back the ratio moves.
    return !sameRecord(checkpoint.record, current) && Boolean(current && current.updatedAt >= context.observedAt)
  }

  function write(slug: string, ratio: number, context?: ReadingMemoryWrite): boolean {
    load()
    const observedAt = context?.observedAt ?? clock()
    // Legacy callers have no observation/checkpoint; sample at flush time so a
    // tab that never emitted a StorageEvent does not lose an otherwise new write.
    const observation = context ?? { observedAt }
    if (!validSlug(slug) || !validRatio(ratio) || !validTime(observedAt, clock())) return sessionOnly
    if (sessionOnly) {
      retainSession(slug, ratio, observedAt)
      return true
    }
    let latest: StorageSnapshot
    try { latest = inspect() }
    catch {
      // Do not overwrite unreadable storage with a stale Map. Keep this reading
      // session usable, but never replay its fallback back into recovered storage.
      sessionOnly = true
      retainSession(slug, ratio, observedAt)
      return true
    }
    if (staleObservation(slug, latest, observation)) {
      adopt(latest.entries, latest.raw)
      return false
    }
    const candidate = new Map(latest.entries)
    // Map.set on an existing key preserves its position. Delete first so a fresh
    // write is ordered newest when timestamps tie and character-cap pruning is needed.
    candidate.delete(slug)
    candidate.set(slug, { ratio, updatedAt: observedAt })
    const bounded = boundedEntries(candidate)
    try {
      if (bounded.raw !== latest.raw) latest.storage.setItem(READING_MEMORY_KEY, bounded.raw)
      adopt(bounded.entries, bounded.raw)
    } catch {
      sessionOnly = true
      adopt(bounded.entries, latest.raw)
    }
    return sessionOnly
  }

  function importExport(raw: string, now = clock()): { imported: number; recordCount: number; sessionOnly: boolean; applied: boolean } {
    load()
    const incoming = decodeReadingMemoryExport(raw, now)
    const unapplied = () => ({ imported: 0, recordCount: records.size, sessionOnly, applied: false })
    if (sessionOnly) return unapplied()
    let latest: StorageSnapshot
    try { latest = inspect() }
    catch { return unapplied() }
    // An explicit import may restore its own entries, but may not resurrect other
    // records merely because this tab happened to read them before their removal.
    const merged = new Map(latest.entries)
    for (const item of incoming) {
      const previous = merged.get(item.slug)
      if (!previous || item.updatedAt > previous.updatedAt) merged.set(item.slug, copyRecord(item))
    }
    const bounded = boundedEntries(merged)
    try {
      if (bounded.raw !== latest.raw) latest.storage.setItem(READING_MEMORY_KEY, bounded.raw)
    } catch {
      // Import is transactional in this tab: quota failure does not partially
      // replace its existing in-memory data or declare a successful merge.
      return unapplied()
    }
    adopt(bounded.entries, bounded.raw)
    return { imported: incoming.length, recordCount: records.size, sessionOnly, applied: true }
  }

  return { read, snapshot, exported, write, importExport }
}

const readingMemory = createReadingMemoryStore(() => window.localStorage)

export function readReadingMemory(slug: string): ReadingMemoryResult {
  return readingMemory.read(slug)
}

/** A copied snapshot for the explicitly opened local report; no article IDs. */
export function readReadingMemorySnapshot(): { records: ReadingRecord[]; sessionOnly: boolean } {
  return readingMemory.snapshot()
}

export function readReadingMemoryExport(): { entries: ReadingMemoryExport[]; sessionOnly: boolean } {
  return readingMemory.exported()
}

/** Refreshes from current storage, never from a potentially delayed event payload. */
export function refreshReadingMemoryExport(): { entries: ReadingMemoryExport[]; sessionOnly: boolean } {
  return readingMemory.exported()
}

export function importReadingMemoryExport(raw: string, now = Date.now()): { imported: number; recordCount: number; sessionOnly: boolean; applied: boolean } {
  return readingMemory.importExport(raw, now)
}

export function writeReadingMemory(slug: string, ratio: number, context?: ReadingMemoryWrite): boolean {
  return readingMemory.write(slug, ratio, context)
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
