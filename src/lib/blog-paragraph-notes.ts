export const PARAGRAPH_NOTES_KEY = 'tangwz:blog-paragraph-notes'
export const QUOTE_LIMIT = 600
export const PARAGRAPH_NOTE_LIMIT = 400
export const NOTES_PER_ARTICLE = 20
export const NOTES_TOTAL = 120
export const NOTES_ARTICLES = 40
export const NOTES_STORAGE_LIMIT = 100_000
export interface QuoteSelection { paragraph: string; quote: string; start: number }
export interface ParagraphNote extends QuoteSelection { id: string; note: string; createdAt: number }
const controls = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/
const validSlug = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 200 && !/[\u0000-\u001f\u007f]/.test(value)
const validParagraph = (value: unknown): value is string => typeof value === 'string' && /^p-[a-z0-9]+(?:-\d+)?$/.test(value) && value.length <= 80
function validQuote(value: unknown): value is QuoteSelection {
  if (!value || typeof value !== 'object') return false
  const item = value as QuoteSelection
  return validParagraph(item.paragraph) && typeof item.quote === 'string' && item.quote.trim().length > 0 &&
    item.quote.length <= QUOTE_LIMIT && !controls.test(item.quote) && Number.isSafeInteger(item.start) && item.start >= 0 && item.start <= 1_500_000
}
const validTimestamp = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 8_640_000_000_000_000
function validNote(value: unknown): value is ParagraphNote {
  if (!validQuote(value)) return false
  const item = value as ParagraphNote
  return typeof item.id === 'string' && /^[a-z0-9-]{1,80}$/.test(item.id) && typeof item.note === 'string' &&
    item.note.length <= PARAGRAPH_NOTE_LIMIT && !controls.test(item.note) && validTimestamp(item.createdAt) && item.createdAt <= Date.now() + 60_000
}
const records = new Map<string, ParagraphNote[]>()
let loaded = false
let sessionOnly = false
let sequence = 0
let revision = 0
let lastStorageRaw: string | null = null
function cloneNote(item: ParagraphNote): ParagraphNote {
  return { id: item.id, paragraph: item.paragraph, quote: item.quote, start: item.start, note: item.note, createdAt: item.createdAt }
}
function boundedRaw(source = records): string {
  let raw = JSON.stringify([...source])
  const count = () => [...source.values()].reduce((total, notes) => total + notes.length, 0)
  while (source.size > NOTES_ARTICLES || count() > NOTES_TOTAL || raw.length > NOTES_STORAGE_LIMIT) {
    const oldest = source.keys().next().value
    if (oldest === undefined) break
    const notes = source.get(oldest)!
    notes.shift()
    if (!notes.length) source.delete(oldest)
    raw = JSON.stringify([...source])
  }
  return raw
}
function decodeStored(raw: string | null): Map<string, ParagraphNote[]> {
  const result = new Map<string, ParagraphNote[]>()
  if (!raw) return result
  if (raw.length > NOTES_STORAGE_LIMIT) throw new Error('Oversized annotations')
  const parsed: unknown = JSON.parse(raw)
  if (!Array.isArray(parsed)) throw new Error('Invalid annotations')
  for (const entry of parsed.slice(0, NOTES_ARTICLES)) {
    if (!Array.isArray(entry) || entry.length !== 2 || !validSlug(entry[0]) || !Array.isArray(entry[1])) continue
    const seen = new Set<string>()
    const notes = entry[1].filter((item): item is ParagraphNote => {
      if (!validNote(item) || seen.has(item.id)) return false
      seen.add(item.id)
      return true
    }).slice(-NOTES_PER_ARTICLE).map(cloneNote)
    if (notes.length) result.set(entry[0], notes)
  }
  boundedRaw(result)
  return result
}
function replaceRecords(next: Map<string, ParagraphNote[]>): void {
  records.clear()
  for (const [slug, notes] of next) records.set(slug, notes.map(cloneNote))
  revision++
}
function load(): void {
  if (loaded) return
  loaded = true
  try {
    const raw = window.localStorage.getItem(PARAGRAPH_NOTES_KEY)
    replaceRecords(decodeStored(raw))
    lastStorageRaw = raw
  } catch { sessionOnly = true }
}
/** Re-read before edits/transfer so ordinary cross-tab changes are not overwritten.
 * localStorage has no multi-tab transaction; the import check and write stay synchronous. */
function synchronize(): void {
  load()
  if (sessionOnly) return
  try {
    const raw = window.localStorage.getItem(PARAGRAPH_NOTES_KEY)
    if (raw === lastStorageRaw) return
    replaceRecords(decodeStored(raw))
    lastStorageRaw = raw
  } catch { sessionOnly = true; revision++ }
}
export function readParagraphNotes(slug: string): { notes: ParagraphNote[]; sessionOnly: boolean } {
  synchronize()
  return { notes: (records.get(slug) ?? []).map(item => ({ ...item })), sessionOnly }
}
function persist(): void {
  const raw = boundedRaw()
  revision++
  if (!sessionOnly) {
    try { window.localStorage.setItem(PARAGRAPH_NOTES_KEY, raw); lastStorageRaw = raw } catch { sessionOnly = true }
  }
}
export function saveParagraphNote(slug: string, quote: QuoteSelection, note: string): boolean {
  synchronize()
  if (!validSlug(slug) || !validQuote(quote) || typeof note !== 'string' || note.length > PARAGRAPH_NOTE_LIMIT || controls.test(note)) return false
  const notes = records.get(slug) ?? []
  if (notes.length >= NOTES_PER_ARTICLE) return false
  let id: string
  do { id = `${Date.now().toString(36)}-${(++sequence).toString(36)}` } while (notes.some(item => item.id === id))
  notes.push({ paragraph: quote.paragraph, quote: quote.quote, start: quote.start, note: note.trim(), id, createdAt: Date.now() })
  // Recently changed articles are retained last; oldest articles are pruned first.
  records.delete(slug)
  records.set(slug, notes)
  persist()
  return true
}
export function deleteParagraphNote(slug: string, id: string): boolean {
  synchronize()
  const notes = records.get(slug)
  if (!notes?.some(item => item.id === id)) return false
  const next = notes.filter(item => item.id !== id)
  if (next.length) records.set(slug, next)
  else records.delete(slug)
  persist()
  return true
}

export const NOTES_TRANSFER_BYTES = 400_000
const transferFormat = 'tangwz-paragraph-notes'
type TransferArticle = { slug: string; notes: ParagraphNote[] }
export interface ParagraphNotesExport {
  text: string; bytes: number; articles: number; notes: number; filename: string
}
export type ImportDisposition = 'add' | 'duplicate' | 'conflict' | 'capacity'
export interface ParagraphImportRow {
  slug: string; note: Readonly<ParagraphNote>; disposition: ImportDisposition; reason: string
}
export interface ParagraphImportPreview {
  rows: readonly ParagraphImportRow[]
  added: number; duplicates: number; conflicts: number; capacity: number; excluded: number
  resultingNotes: number; resultingArticles: number; storageChars: number; sessionOnly: boolean
}
interface ImportPlan {
  revision: number; storageRaw: string | null; memoryRaw: string; sessionOnly: boolean
  next: Map<string, ParagraphNote[]>; added: number
}
const importPlans = new WeakMap<ParagraphImportPreview, ImportPlan>()
const pendingPreviews = new Set<ParagraphImportPreview>()
const MAX_PENDING_IMPORTS = 8
const noteCount = (source: Map<string, ParagraphNote[]>) => [...source.values()].reduce((sum, notes) => sum + notes.length, 0)
const exactKeys = (value: object, keys: string[]) => {
  const actual = Object.keys(value)
  return actual.length === keys.length && keys.every(key => Object.hasOwn(value, key))
}
const objectValue = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const validTime = (value: unknown): value is number => validTimestamp(value) && value <= Date.now() + 60_000
function transferArticles(scope: string | null): TransferArticle[] {
  return [...records].filter(([slug]) => scope === null || slug === scope).map(([slug, notes]) => ({ slug, notes: notes.map(cloneNote) }))
}
/** Only annotation fields are copied; no app credentials, article bodies or URL metadata are collected.
 * User-entered excerpts/notes remain plaintext and may themselves contain sensitive text. */
export function prepareParagraphNotesExport(scope: string | null = null, now = Date.now()): ParagraphNotesExport | null {
  synchronize()
  if ((scope !== null && !validSlug(scope)) || !validTimestamp(now) || now > Date.now() + 60_000) return null
  const articles = transferArticles(scope)
  if (!articles.length) return null
  if (articles.some(article => article.notes.length > NOTES_PER_ARTICLE) || noteCount(new Map(articles.map(article => [article.slug, article.notes]))) > NOTES_TOTAL || articles.length > NOTES_ARTICLES) return null
  const text = JSON.stringify({ format: transferFormat, version: 1, exportedAt: now, articles }, null, 2)
  const bytes = utf8Bytes(text)
  if (bytes > NOTES_TRANSFER_BYTES) return null
  return { text, bytes, articles: articles.length, notes: articles.reduce((sum, article) => sum + article.notes.length, 0),
    filename: `paragraph-notes-${scope === null ? 'all' : 'article'}-${new Date(now).toISOString().slice(0, 10)}.json` }
}
function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length
}
function decodeTransfer(text: string): TransferArticle[] {
  if (typeof text !== 'string' || text.length > NOTES_TRANSFER_BYTES || utf8Bytes(text) > NOTES_TRANSFER_BYTES) throw new Error('备份文件超过 400,000 字节。')
  let value: unknown
  try { value = JSON.parse(text) } catch { throw new Error('不是有效的 JSON 备份；没有修改本地摘录。') }
  if (!objectValue(value) || !exactKeys(value, ['format', 'version', 'exportedAt', 'articles']) || value.format !== transferFormat || value.version !== 1 || !validTime(value.exportedAt)) throw new Error('备份格式或版本不受支持。')
  if (!Array.isArray(value.articles) || !value.articles.length || value.articles.length > NOTES_ARTICLES) throw new Error('备份须包含 1–40 篇文章。')
  const result: TransferArticle[] = [], slugs = new Set<string>()
  let count = 0
  for (const article of value.articles) {
    if (!objectValue(article) || !exactKeys(article, ['slug', 'notes']) || !validSlug(article.slug) || slugs.has(article.slug) || !Array.isArray(article.notes) || !article.notes.length || article.notes.length > NOTES_PER_ARTICLE) throw new Error('文章标识重复或无效，或单篇摘录超过 20 条。')
    const ids = new Set<string>(), notes: ParagraphNote[] = []
    for (const item of article.notes) {
      if (!objectValue(item) || !exactKeys(item, ['id', 'paragraph', 'quote', 'start', 'note', 'createdAt']) || !validNote(item) || ids.has(item.id)) throw new Error('摘录字段、段落、长度、时间或 ID 无效；整份备份未导入。')
      ids.add(item.id)
      notes.push(cloneNote(item))
    }
    count += notes.length
    if (count > NOTES_TOTAL) throw new Error('备份总摘录超过 120 条。')
    slugs.add(article.slug)
    result.push({ slug: article.slug, notes })
  }
  if (JSON.stringify(result.map(article => [article.slug, article.notes])).length > NOTES_STORAGE_LIMIT) throw new Error('备份的摘录数据超过 100,000 个存储字符。')
  if (JSON.stringify(result).length > NOTES_TRANSFER_BYTES) throw new Error('备份数据展开后超过安全读取限制。')
  return result
}
function sameContent(a: ParagraphNote, b: ParagraphNote): boolean {
  return a.paragraph === b.paragraph && a.start === b.start && a.quote === b.quote && a.note === b.note
}
function capacityReason(next: Map<string, ParagraphNote[]>, slug: string, note: ParagraphNote): string {
  const notes = next.get(slug) ?? []
  if (notes.length >= NOTES_PER_ARTICLE) return '单篇 20 条上限'
  if (!next.has(slug) && next.size >= NOTES_ARTICLES) return '40 篇文章上限'
  if (noteCount(next) >= NOTES_TOTAL) return '总计 120 条上限'
  const candidate = new Map(next)
  candidate.set(slug, [...notes, note])
  return JSON.stringify([...candidate]).length > NOTES_STORAGE_LIMIT ? '100,000 个存储字符上限' : ''
}
/** Preview is non-destructive: skip conflicts/capacity rather than evicting old articles.
 * An opaque, one-use plan binds the visible preview to exact local bytes and revision. */
export function previewParagraphNotesImport(text: string, scope: string | null = null): { ok: true; preview: ParagraphImportPreview } | { ok: false; error: string } {
  let articles: TransferArticle[]
  try {
    if (scope !== null && !validSlug(scope)) throw new Error('当前文章标识无效。')
    articles = decodeTransfer(text)
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : '无法校验备份。' } }
  synchronize()
  const next = new Map<string, ParagraphNote[]>([...records].map(([slug, notes]) => [slug, notes.map(cloneNote)]))
  const rows: ParagraphImportRow[] = []
  let excluded = 0
  for (const article of articles) {
    if (scope !== null && article.slug !== scope) { excluded += article.notes.length; continue }
    for (const note of article.notes) {
      const existing = next.get(article.slug) ?? []
      const sameId = existing.find(item => item.id === note.id)
      let disposition: ImportDisposition, reason: string
      if (sameId) {
        disposition = sameContent(sameId, note) && sameId.createdAt === note.createdAt ? 'duplicate' : 'conflict'
        reason = disposition === 'duplicate' ? '同 ID 与内容已存在' : '同 ID 内容不同，保留本机版本'
      } else if (existing.some(item => sameContent(item, note))) {
        disposition = 'duplicate'; reason = '同段落、位置、摘录与附言已存在'
      } else {
        const limit = capacityReason(next, article.slug, note)
        disposition = limit ? 'capacity' : 'add'
        reason = limit || '确认后新增，不覆盖原有摘录'
        if (!limit) next.set(article.slug, [...existing, cloneNote(note)])
      }
      rows.push(Object.freeze({ slug: article.slug, note: Object.freeze(cloneNote(note)), disposition, reason }))
    }
  }
  const counts = { add: 0, duplicate: 0, conflict: 0, capacity: 0 }
  for (const row of rows) counts[row.disposition]++
  const resultingNotes = noteCount(next)
  const storageChars = JSON.stringify([...next]).length
  while (pendingPreviews.size >= MAX_PENDING_IMPORTS) cancelParagraphNotesImport(pendingPreviews.values().next().value!)
  const preview: ParagraphImportPreview = Object.freeze({ rows: Object.freeze(rows), added: counts.add, duplicates: counts.duplicate,
    conflicts: counts.conflict, capacity: counts.capacity, excluded, resultingNotes, resultingArticles: next.size,
    storageChars, sessionOnly })
  importPlans.set(preview, { revision, storageRaw: lastStorageRaw, memoryRaw: JSON.stringify([...records]), sessionOnly, next, added: preview.added })
  pendingPreviews.add(preview)
  return { ok: true, preview }
}
export function cancelParagraphNotesImport(preview: ParagraphImportPreview): void {
  importPlans.delete(preview)
  pendingPreviews.delete(preview)
}
export function commitParagraphNotesImport(preview: ParagraphImportPreview): { ok: true; added: number; sessionOnly: boolean } | { ok: false; reason: 'stale' | 'unavailable' } {
  const plan = importPlans.get(preview)
  cancelParagraphNotesImport(preview)
  if (!plan || !plan.added) return { ok: false, reason: 'unavailable' }
  // While storage is blocked, avoid committing a snapshot from before the block.
  if (sessionOnly !== plan.sessionOnly) return { ok: false, reason: 'stale' }
  // Never persist a plan over the existing store when storage becomes unavailable after preview.
  if (!plan.sessionOnly) {
    try {
      const raw = window.localStorage.getItem(PARAGRAPH_NOTES_KEY)
      if (raw !== plan.storageRaw) {
        if (raw !== lastStorageRaw) {
          try { replaceRecords(decodeStored(raw)); lastStorageRaw = raw } catch { sessionOnly = true }
        }
        return { ok: false, reason: 'stale' }
      }
    } catch { sessionOnly = true; revision++; return { ok: false, reason: 'unavailable' } }
  }
  synchronize()
  if (revision !== plan.revision || sessionOnly !== plan.sessionOnly || lastStorageRaw !== plan.storageRaw || JSON.stringify([...records]) !== plan.memoryRaw) return { ok: false, reason: 'stale' }
  replaceRecords(plan.next)
  persist()
  return { ok: true, added: plan.added, sessionOnly }
}

/** Never accepts a cross-paragraph, outside-body or caption/code/control selection.
 * UTF-16 offsets match DOM Range offsets; no HTML is extracted or inserted. */
export function captureParagraphSelection(body: HTMLElement, selection: Selection | null): QuoteSelection | null {
  if (!body.isConnected || !selection || selection.isCollapsed || selection.rangeCount !== 1) return null
  const range = selection.getRangeAt(0)
  if (!body.contains(range.startContainer) || !body.contains(range.endContainer)) return null
  const element = (node: Node) => node.nodeType === 1 ? node as Element : node.parentElement
  const first = element(range.startContainer)
  const last = element(range.endContainer)
  const paragraph = first?.closest<HTMLElement>('p[data-paragraph][id]')
  if (!paragraph || !body.contains(paragraph) || paragraph !== last?.closest('p[data-paragraph][id]')) return null
  const excluded = 'pre,code,img,.article-image,button,input,textarea,select,[contenteditable]'
  if (first?.closest(excluded) || last?.closest(excluded)) return null
  // A range spanning a caption/control is not valid even when its endpoints are prose.
  for (const child of paragraph.querySelectorAll(excluded)) if (range.intersectsNode(child)) return null
  const quote = range.toString()
  const prefix = range.cloneRange()
  prefix.selectNodeContents(paragraph)
  prefix.setEnd(range.startContainer, range.startOffset)
  const result = { paragraph: paragraph.id, quote, start: prefix.toString().length }
  return validQuote(result) ? result : null
}

export function paragraphForNote(body: HTMLElement, note: QuoteSelection): HTMLElement | null {
  if (!body.isConnected || !validQuote(note)) return null
  const paragraph = Array.from(body.querySelectorAll<HTMLElement>('p[data-paragraph][id]')).find(item => item.id === note.paragraph)
  return paragraph && paragraph.textContent?.slice(note.start, note.start + note.quote.length) === note.quote ? paragraph : null
}

/** A detached Range paints via CSS Highlights without replacing Markdown/code/image nodes. */
export function rangeForNote(body: HTMLElement, note: QuoteSelection): Range | null {
  const paragraph = paragraphForNote(body, note)
  if (!paragraph) return null
  const walker = paragraph.ownerDocument.createTreeWalker(paragraph, 4 /* SHOW_TEXT */)
  const range = paragraph.ownerDocument.createRange()
  let offset = 0
  let started = false
  let node: Node | null
  while ((node = walker.nextNode())) {
    const end = offset + (node.textContent?.length ?? 0)
    if (!started && note.start < end) { range.setStart(node, note.start - offset); started = true }
    if (started && note.start + note.quote.length <= end) {
      range.setEnd(node, note.start + note.quote.length - offset)
      return range
    }
    offset = end
  }
  return null
}

export function paragraphSharePath(path: string, paragraph: string): string | null {
  if (!path.startsWith('/') || path.startsWith('//') || !validParagraph(paragraph)) return null
  return `${path.split('#')[0]}#${encodeURIComponent(paragraph)}`
}

export async function copyParagraphPath(text: string, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return false
  try { await navigator.clipboard.writeText(text); return !signal?.aborted } catch { /* selectable manual fallback stays visible in UI */ }
  if (signal?.aborted) return false
  const previous = document.activeElement as HTMLElement | null
  const input = document.createElement('textarea')
  input.value = text
  input.readOnly = true
  input.style.cssText = 'position:fixed;opacity:0;pointer-events:none'
  document.body.appendChild(input)
  try { input.select(); return document.execCommand('copy') } catch { return false } finally {
    const restore = document.activeElement === input
    input.remove()
    if (restore && previous?.isConnected) previous.focus({ preventScroll: true })
  }
}
