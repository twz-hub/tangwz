import { computed, ref, shallowRef, watch } from 'vue'

export const NOTE_MAX_LENGTH = 240
export const MAX_NOTES_PER_POST = 10
const STORAGE_KEY = 'tangwz:blog-interactions'
const MAX_POSTS = 60
const MAX_PAYLOAD_LENGTH = 100_000
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/
type ReactionKey = 'like' | 'insight' | 'revisit'
type Reactions = Record<ReactionKey, boolean>
type Note = { id: string; text: string; createdAt: number }
type ArticleInteractions = { reactions: Reactions; notes: Note[]; updatedAt: number }

const records = shallowRef(new Map<string, ArticleInteractions>())
const sessionOnly = ref(false)
let lastPayload: string | null = null
let noteSequence = 0
let retryPersistence: 'read' | 'write' | null = null
let sessionBase: Map<string, ArticleInteractions> | null = null
const emptyReactions = (): Reactions => ({ like: false, insight: false, revisit: false })
const emptyRecord = (): ArticleInteractions => ({ reactions: emptyReactions(), notes: [], updatedAt: 0 })
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const validString = (value: unknown, max: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= max && !CONTROL_CHARACTERS.test(value)
const validTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 8.64e15

function boundMap(map: Map<string, ArticleInteractions>): string {
  // Map iteration is LRU order. Also cap actual serialized size (60 full note sets can exceed 100 KB).
  let payload = JSON.stringify(Object.fromEntries(map))
  while (map.size > MAX_POSTS || payload.length > MAX_PAYLOAD_LENGTH) {
    map.delete(map.keys().next().value!)
    payload = JSON.stringify(Object.fromEntries(map))
  }
  return payload
}

function readRecords(raw: string | null, preserveLocalUpdatedAt = true): Map<string, ArticleInteractions> {
  if (raw === null) return new Map()
  if (raw.length > MAX_PAYLOAD_LENGTH) throw new Error('Oversized local data')
  const parsed: unknown = JSON.parse(raw)
  if (!isObject(parsed)) throw new Error('Invalid local data')
  const entries: Array<[string, ArticleInteractions]> = []
  for (const [slug, value] of Object.entries(parsed)) {
    if (!validString(slug, 240) || !isObject(value) || !isObject(value.reactions) || !Array.isArray(value.notes) || !validTime(value.updatedAt)) continue
    const reactions = emptyReactions()
    for (const key of ['like', 'insight', 'revisit'] as const) reactions[key] = value.reactions[key] === true
    const notes: Note[] = []
    const ids = new Set<string>()
    for (const note of value.notes) {
      if (!isObject(note) || !validString(note.id, 100) || ids.has(note.id) || !validString(note.text, NOTE_MAX_LENGTH) || !note.text.trim() || !validTime(note.createdAt)) continue
      notes.push({ id: note.id, text: note.text.trim(), createdAt: note.createdAt })
      ids.add(note.id)
      if (notes.length === MAX_NOTES_PER_POST) break
    }
    const updatedAt = preserveLocalUpdatedAt ? Math.max(value.updatedAt, records.value.get(slug)?.updatedAt ?? 0) : value.updatedAt
    entries.push([slug, { reactions, notes, updatedAt }])
  }
  const map = new Map(entries.sort((a, b) => a[1].updatedAt - b[1].updatedAt))
  boundMap(map)
  return map
}

function refreshRecords(): void {
  if (sessionOnly.value) {
    if (retryPersistence !== 'read') return
    let raw: string | null
    try { raw = window.localStorage.getItem(STORAGE_KEY) }
    catch { return }
    let latest: Map<string, ArticleInteractions>
    try { latest = readRecords(raw, false) }
    catch { retryPersistence = null; sessionBase = null; return }
    const baseline = sessionBase ?? new Map<string, ArticleInteractions>()
    for (const [slug, current] of records.value) {
      const before = baseline.get(slug)
      const durable = latest.get(slug) ?? emptyRecord()
      const reactions = { ...durable.reactions }
      for (const key of ['like', 'insight', 'revisit'] as const) {
        if (current.reactions[key] !== (before?.reactions[key] ?? false)) reactions[key] = current.reactions[key]
      }
      const notes = new Map(durable.notes.map(note => [note.id, note]))
      const beforeNotes = new Map((before?.notes ?? []).map(note => [note.id, note]))
      const currentNotes = new Map(current.notes.map(note => [note.id, note]))
      for (const id of beforeNotes.keys()) if (!currentNotes.has(id)) notes.delete(id)
      for (const [id, note] of currentNotes) {
        if (!beforeNotes.has(id) || JSON.stringify(note) !== JSON.stringify(beforeNotes.get(id))) notes.set(id, note)
      }
      const changed = JSON.stringify(current) !== JSON.stringify(before ?? emptyRecord())
      if (changed) latest.set(slug, { reactions, notes: [...notes.values()], updatedAt: Math.max(durable.updatedAt, current.updatedAt) })
    }
    records.value = latest
    lastPayload = raw
    retryPersistence = 'write'
    sessionBase = null
    return
  }
  let raw: string | null
  try {
    raw = window.localStorage.getItem(STORAGE_KEY)
  } catch {
    sessionBase = new Map(records.value)
    sessionOnly.value = true
    retryPersistence = 'read'
    return
  }
  if (raw === lastPayload) return
  try {
    records.value = readRecords(raw)
    lastPayload = raw
    retryPersistence = null
  } catch {
    // Never erase or overwrite malformed storage; new actions remain in memory.
    sessionOnly.value = true
    retryPersistence = null
  }
}

function save(slug: string, record: ArticleInteractions): boolean {
  const map = new Map(records.value)
  map.delete(slug)
  // Monotonic timestamps retain LRU order even if the system clock moves backwards.
  const latestTime = Math.max(0, ...Array.from(map.values(), value => value.updatedAt))
  map.set(slug, { ...record, updatedAt: Math.max(Date.now(), latestTime + 1) })
  const size = map.size
  const payload = boundMap(map)
  const evicted = map.size < size
  records.value = map
  if (!sessionOnly.value || retryPersistence === 'write') {
    try {
      window.localStorage.setItem(STORAGE_KEY, payload)
      lastPayload = payload
      sessionOnly.value = false
      retryPersistence = null
    } catch {
      sessionOnly.value = true
      retryPersistence = 'write'
    }
  }
  return evicted
}

export function useBlogInteractions(slugSource: () => string) {
  refreshRecords()
  const slug = computed(() => validString(slugSource(), 240) ? slugSource() : '')
  const notice = ref('')
  const active = computed(() => records.value.get(slug.value) ?? emptyRecord())
  const reactions = computed(() => active.value.reactions)
  const notes = computed(() => active.value.notes)

  watch(slug, value => {
    notice.value = ''
    const existing = records.value.get(value)
    if (existing) {
      const map = new Map(records.value)
      map.delete(value)
      map.set(value, { ...existing, updatedAt: Math.max(Date.now(), ...Array.from(map.values(), record => record.updatedAt + 1)) })
      records.value = map
    }
  }, { immediate: true, flush: 'sync' })

  function toggleReaction(key: ReactionKey): boolean {
    if (!slug.value || !['like', 'insight', 'revisit'].includes(key)) return false
    const enabled = !reactions.value[key]
    refreshRecords()
    const record = active.value
    const evicted = save(slug.value, { ...record, reactions: { ...record.reactions, [key]: enabled } })
    notice.value = (enabled ? '已标记阅读反馈（仅本机）。' : '已取消阅读反馈。') + (evicted ? '容量已满，已移除较早文章的本地反馈和笔记。' : '')
    return true
  }

  function addNote(rawText: string): boolean {
    if (typeof rawText !== 'string' || !rawText.trim()) {
      notice.value = '请先写下一句笔记。'
      return false
    }
    if (rawText.length > NOTE_MAX_LENGTH) {
      notice.value = `笔记不能超过 ${NOTE_MAX_LENGTH} 字符。`
      return false
    }
    if (CONTROL_CHARACTERS.test(rawText)) {
      notice.value = '笔记不能包含控制字符。'
      return false
    }
    if (!slug.value) return false
    refreshRecords()
    if (notes.value.length >= MAX_NOTES_PER_POST) {
      notice.value = `每篇文章最多保存 ${MAX_NOTES_PER_POST} 条本地笔记，请先删除一条。`
      return false
    }
    const createdAt = Date.now()
    let id: string
    do { id = `${createdAt.toString(36)}-${(++noteSequence).toString(36)}` } while (notes.value.some(note => note.id === id))
    const note = { id, text: rawText.trim(), createdAt }
    const evicted = save(slug.value, { ...active.value, notes: [...notes.value, note] })
    notice.value = '笔记已保存（仅本机）。' + (evicted ? '容量已满，已移除较早文章的本地反馈和笔记。' : '')
    return true
  }

  function removeNote(id: string): boolean {
    refreshRecords()
    if (!slug.value || !notes.value.some(note => note.id === id)) return false
    save(slug.value, { ...active.value, notes: notes.value.filter(note => note.id !== id) })
    notice.value = '已删除这条本地笔记。'
    return true
  }

  return { reactions, notes, sessionOnly, notice, toggleReaction, addNote, removeNote }
}
