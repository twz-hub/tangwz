import { validCollectionSlug } from './blog-collections-minimal.ts'

export const queueKey = 'tangwz:blog-reading-queue:v1'
export const reminderKey = 'tangwz:blog-update-checkpoint:v1'
export const queueLimit = 30
export interface QueueItem { slug: string; title: string }

export function queueItem(post: QueueItem): QueueItem {
  const title = post.title.trim().slice(0, 240).replace(/[\ud800-\udbff]$/, '')
  return { slug: post.slug, title: title || post.slug }
}
export function encodeQueue(items: readonly QueueItem[]): string {
  return JSON.stringify({ format: 'tangwz-reading-queue', version: 1, items: items.map(queueItem) })
}
export function decodeQueue(raw: string): QueueItem[] {
  if (raw.length > 40_000) throw new Error('size')
  const bundle = JSON.parse(raw)
  if (bundle?.format !== 'tangwz-reading-queue' || bundle.version !== 1
    || !Array.isArray(bundle.items) || bundle.items.length > queueLimit) throw new Error('format')
  const seen = new Set<string>()
  return bundle.items.map((row: QueueItem) => {
    if (!row || !validCollectionSlug(row.slug) || /[/?#\\]/u.test(row.slug) || seen.has(row.slug)
      || typeof row.title !== 'string' || !row.title.trim() || row.title.length > 240
      || /[\ud800-\udfff]/u.test(row.title)) throw new Error('item')
    seen.add(row.slug)
    return queueItem(row)
  })
}

/** Keep an unsaved list through article navigation, even if the browser refuses storage. */
export function createQueueStore(getStorage: () => Pick<Storage, 'getItem' | 'setItem'>) {
  let volatile: QueueItem[] | undefined
  let base: string | null = null
  function read() {
    if (volatile) return { items: volatile, sessionOnly: true }
    try {
      base = getStorage().getItem(queueKey)
      return { items: base === null ? [] : decodeQueue(base), sessionOnly: false }
    } catch {
      volatile = []
      return { items: volatile, sessionOnly: true }
    }
  }
  function write(next: QueueItem[]) {
    const raw = encodeQueue(next)
    const items = decodeQueue(raw)
    if (!volatile) {
      try {
        const storage = getStorage()
        if (storage.getItem(queueKey) !== base) return { ...read(), conflict: true }
        storage.setItem(queueKey, raw)
        base = raw
        return { items, sessionOnly: false, conflict: false }
      } catch { /* keep the edits in memory */ }
    }
    volatile = items
    return { items, sessionOnly: true, conflict: false }
  }
  return { read, write }
}
export const queueStore = createQueueStore(() => window.localStorage)
