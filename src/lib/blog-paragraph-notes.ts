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
let retryPersistence: 'read' | 'write' | null = null
let sessionBase: Map<string, ParagraphNote[]> | null = null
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
function markReadFailure(): void {
  if (!sessionOnly) sessionBase = new Map([...records].map(([slug, notes]) => [slug, notes.map(cloneNote)]))
  sessionOnly = true
  retryPersistence = 'read'
}
function mergeRecoveredRecords(durable: Map<string, ParagraphNote[]>): Map<string, ParagraphNote[]> {
  const baseline = sessionBase ?? new Map<string, ParagraphNote[]>()
  for (const slug of new Set([...baseline.keys(), ...records.keys()])) {
    const before = new Map((baseline.get(slug) ?? []).map(note => [note.id, note]))
    const current = new Map((records.get(slug) ?? []).map(note => [note.id, note]))
    const changed = JSON.stringify(baseline.get(slug) ?? []) !== JSON.stringify(records.get(slug) ?? [])
    if (!changed) continue
    const merged = new Map((durable.get(slug) ?? []).map(note => [note.id, cloneNote(note)]))
    for (const id of before.keys()) if (!current.has(id)) merged.delete(id)
    for (const [id, note] of current) {
      if (!before.has(id) || JSON.stringify(note) !== JSON.stringify(before.get(id))) merged.set(id, cloneNote(note))
    }
    durable.delete(slug)
    if (merged.size) durable.set(slug, [...merged.values()])
  }
  return durable
}
function load(): void {
  if (loaded) return
  loaded = true
  let raw: string | null
  try {
    raw = window.localStorage.getItem(PARAGRAPH_NOTES_KEY)
  } catch { markReadFailure(); return }
  try {
    replaceRecords(decodeStored(raw))
    lastStorageRaw = raw
  } catch { sessionOnly = true; retryPersistence = null; sessionBase = null }
}
/** Re-read before edits/transfer so ordinary cross-tab changes are not overwritten.
 * localStorage has no multi-tab transaction; the import check and write stay synchronous. */
function synchronize(): void {
  load()
  if (sessionOnly) {
    if (retryPersistence !== 'read') return
    let raw: string | null
    try { raw = window.localStorage.getItem(PARAGRAPH_NOTES_KEY) }
    catch { return }
    let durable: Map<string, ParagraphNote[]>
    try { durable = decodeStored(raw) }
    catch { retryPersistence = null; sessionBase = null; return }
    replaceRecords(mergeRecoveredRecords(durable))
    lastStorageRaw = raw
    retryPersistence = 'write'
    sessionBase = null
    return
  }
  try {
    const raw = window.localStorage.getItem(PARAGRAPH_NOTES_KEY)
    if (raw === lastStorageRaw) return
    replaceRecords(decodeStored(raw))
    lastStorageRaw = raw
  } catch { markReadFailure(); revision++ }
}
export function readParagraphNotes(slug: string): { notes: ParagraphNote[]; sessionOnly: boolean } {
  synchronize()
  return { notes: (records.get(slug) ?? []).map(item => ({ ...item })), sessionOnly }
}
function persist(): void {
  const raw = boundedRaw()
  revision++
  if (!sessionOnly || retryPersistence === 'write') {
    try {
      window.localStorage.setItem(PARAGRAPH_NOTES_KEY, raw)
      lastStorageRaw = raw
      sessionOnly = false
      retryPersistence = null
    } catch { sessionOnly = true; retryPersistence = 'write' }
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
          try { replaceRecords(decodeStored(raw)); lastStorageRaw = raw } catch { sessionOnly = true; retryPersistence = null; sessionBase = null }
        }
        return { ok: false, reason: 'stale' }
      }
    } catch { markReadFailure(); revision++; return { ok: false, reason: 'unavailable' } }
  }
  synchronize()
  if (revision !== plan.revision || sessionOnly !== plan.sessionOnly || lastStorageRaw !== plan.storageRaw || JSON.stringify([...records]) !== plan.memoryRaw) return { ok: false, reason: 'stale' }
  replaceRecords(plan.next)
  persist()
  return { ok: true, added: plan.added, sessionOnly }
}

export const PARAGRAPH_REPAIR_MAX_SCAN_CHARS = 300_000
export const PARAGRAPH_REPAIR_MAX_PARAGRAPHS = 2_000
export const PARAGRAPH_REPAIR_MAX_CANDIDATES = 8
export const PARAGRAPH_REPAIR_MAX_BODY_CHARS = 1_600_000
export const PARAGRAPH_REPAIR_CONTEXT_CHARS = 52
const PARAGRAPH_REPAIR_MAX_RANGE_NODES = 8_000
const PARAGRAPH_REPAIR_MAX_TEXT_NODES = 12_000
const PARAGRAPH_REPAIR_MAX_EXCLUDED_NODES = 20_000
const PARAGRAPH_REPAIR_MAX_TOTAL_TEXT_NODES = 40_000
const PARAGRAPH_REPAIR_MAX_TOTAL_DOM_NODES = 50_000
const PARAGRAPH_REPAIR_MAX_ATTEMPTS = 256
const paragraphRepairExcluded = 'pre,code,img,.article-image,.image-caption,figcaption,button,input,textarea,select,[contenteditable],[hidden],[aria-hidden],[inert],script,style,svg'
export interface ParagraphRepairCandidate {
  readonly key: string
  readonly paragraph: string
  readonly start: number
  readonly ordinal: number
  readonly context: string
}
export interface ParagraphRepairPreview {
  readonly slug: string
  readonly noteId: string
  readonly oldParagraph: string
  readonly oldStart: number
  readonly paragraph: string
  readonly start: number
  readonly quote: string
  readonly context: string
}
export type ParagraphRepairFailure = 'invalid' | 'missing' | 'already-located' | 'stale' | 'unavailable' | 'capacity'
interface ParagraphRepairSnapshot {
  body: HTMLElement
  slug: string
  note: ParagraphNote
  revision: number
  storageRaw: string | null
  memoryRaw: string
  sessionOnly: boolean
  bodySignature: string
}
interface ParagraphRepairCandidatePlan extends ParagraphRepairSnapshot {
  paragraph: string
  start: number
  context: string
  element: HTMLElement
  paragraphText: string
  paragraphComplete: boolean
}
interface ParagraphRepairCommitPlan extends ParagraphRepairCandidatePlan {
  preview: ParagraphRepairPreview
}
const paragraphRepairCandidates = new WeakMap<ParagraphRepairCandidate, ParagraphRepairCandidatePlan>()
const paragraphRepairPreviews = new WeakMap<ParagraphRepairPreview, ParagraphRepairCommitPlan>()
const PARAGRAPH_REPAIR_MAX_PENDING = 8
const pendingParagraphRepairPlans = new Set<ParagraphRepairCandidate | ParagraphRepairPreview>()

function rangeAtTextOffset(paragraph: HTMLElement, start: number, length: number): Range | null {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(length) || start < 0 || length <= 0) return null
  const endTarget = start + length
  if (!Number.isSafeInteger(endTarget)) return null
  let walker: TreeWalker
  try { walker = paragraph.ownerDocument.createTreeWalker(paragraph, 4 /* NodeFilter.SHOW_TEXT */) } catch { return null }
  try {
    const range = paragraph.ownerDocument.createRange()
    let offset = 0, started = false, visited = 0
    let node: Node | null
    while ((node = walker.nextNode())) {
      if (++visited > PARAGRAPH_REPAIR_MAX_RANGE_NODES) return null
      const size = node.textContent?.length ?? 0
      const end = offset + size
      if (!started && start < end) {
        range.setStart(node, start - offset)
        started = true
      }
      if (started && endTarget <= end) {
        range.setEnd(node, endTarget - offset)
        return range
      }
      offset = end
    }
  } catch { /* A removed/unsupported DOM target must not become a candidate. */ }
  return null
}

/** Conservative visibility check; no geometry reads, text extraction or HTML mutation. */
function repairElementIsExcluded(element: Element, cache = new WeakMap<Element, boolean>()): boolean {
  const knownElement = cache.get(element)
  if (knownElement !== undefined) return knownElement
  const visited: Element[] = []
  const remember = (excluded: boolean) => {
    for (const item of visited) cache.set(item, excluded)
    return excluded
  }
  try {
    const view = element.ownerDocument.defaultView
    for (let current: Element | null = element; current; current = current.parentElement) {
      const known = cache.get(current)
      if (known !== undefined) return remember(known)
      // If this ancestry walk is incomplete, fail closed for this element only. Do not poison its
      // unverified ancestors in the shared cache; a sibling's own visibility must be evaluated.
      if (visited.length >= 256) return true
      visited.push(current)
      if (current.matches?.(paragraphRepairExcluded)) return remember(true)
      // Exclude the whole closed disclosure, including its summary, rather than guess its rendered descendants.
      if (current.tagName === 'DETAILS' && !current.hasAttribute('open')) return remember(true)
      if (view?.getComputedStyle) {
        const style = view.getComputedStyle(current)
        if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || style.contentVisibility === 'hidden') return remember(true)
      }
    }
    return remember(false)
  } catch { return true }
}

function readRepairText(paragraph: HTMLElement, limit: number, maxNodes = PARAGRAPH_REPAIR_MAX_TEXT_NODES): { text: string; searchText: string; complete: boolean; visited: number } {
  const pieces: string[] = [], searchPieces: string[] = []
  const excludedParents = new WeakMap<Element, boolean>()
  let length = 0, visited = 0
  const result = (complete: boolean) => ({ text: pieces.join(''), searchText: searchPieces.join(''), complete, visited })
  try {
    const walker = paragraph.ownerDocument.createTreeWalker(paragraph, 4 /* SHOW_TEXT */)
    let node: Node | null
    while ((node = walker.nextNode())) {
      if (++visited > maxNodes) return result(false)
      const value = node.textContent ?? ''
      const piece = value.slice(0, limit - length)
      const parent = node.parentElement
      if (!parent) return result(false)
      let excluded = excludedParents.get(parent)
      if (excluded === undefined) excluded = repairElementIsExcluded(parent, excludedParents)
      pieces.push(piece)
      // Keep UTF-16 offsets aligned with DOM Range, while preventing matches/context from crossing hidden or non-prose text.
      searchPieces.push(excluded ? ' '.repeat(piece.length) : piece)
      length += piece.length
      if (piece.length < value.length) return result(false)
    }
    return result(true)
  } catch { return result(false) }
}

function repairElementsWithin(root: HTMLElement, limit: number): { excluded: Element[]; paragraphs: HTMLElement[]; nodes: number } | null {
  try {
    const excluded: Element[] = [], paragraphs: HTMLElement[] = []
    const descendants = root.querySelectorAll('*')
    if (descendants.length > limit) return null
    const visibility = new WeakMap<Element, boolean>()
    for (const element of descendants) {
      if (repairElementIsExcluded(element, visibility)) excluded.push(element)
      if (element.matches('p[data-paragraph][id]')) paragraphs.push(element as HTMLElement)
    }
    return { excluded, paragraphs, nodes: descendants.length }
  } catch { return null }
}

function rangeIsRepairable(paragraph: HTMLElement, range: Range, excluded?: readonly Element[]): boolean | null {
  try {
    if (repairElementIsExcluded(paragraph)) return false
    const safeElements = excluded ?? repairElementsWithin(paragraph, PARAGRAPH_REPAIR_MAX_EXCLUDED_NODES)?.excluded
    if (!safeElements) return null
    for (const element of safeElements) if (range.intersectsNode(element)) return false
    return true
  } catch { return null }
}

function validRepairTarget(body: HTMLElement, paragraphId: string, start: number, quote: string): boolean | null {
  if (!body.isConnected || !body.matches('.markdown') || !validParagraph(paragraphId) || !validQuote({ paragraph: paragraphId, start, quote })) return false
  const safeBody = repairElementsWithin(body, PARAGRAPH_REPAIR_MAX_TOTAL_DOM_NODES)
  if (!safeBody || safeBody.paragraphs.length > PARAGRAPH_REPAIR_MAX_PARAGRAPHS) return null
  let paragraph: HTMLElement | undefined
  for (const candidate of safeBody.paragraphs) {
    if (candidate.id !== paragraphId) continue
    if (paragraph) return false
    paragraph = candidate
  }
  if (!paragraph) return false
  const content = readRepairText(paragraph, start + quote.length, PARAGRAPH_REPAIR_MAX_TEXT_NODES)
  if (content.text.length < start + quote.length) return content.complete ? false : null
  if (content.text.slice(start, start + quote.length) !== quote) return false
  const range = rangeAtTextOffset(paragraph, start, quote.length)
  if (!range) return null
  const safeDom = repairElementsWithin(paragraph, PARAGRAPH_REPAIR_MAX_EXCLUDED_NODES)
  if (!safeDom) return null
  const repairable = rangeIsRepairable(paragraph, range, safeDom.excluded)
  if (repairable !== true) return repairable
  // If Range.toString is available, require the DOM range itself to resolve to the same exact quote.
  try { if (range.toString() !== quote) return false } catch { return null }
  return true
}

function safeContext(text: string, start: number, quote: string): string {
  let left = Math.max(0, start - PARAGRAPH_REPAIR_CONTEXT_CHARS)
  let right = Math.min(text.length, start + quote.length + PARAGRAPH_REPAIR_CONTEXT_CHARS)
  const isHigh = (value: number) => value >= 0xd800 && value <= 0xdbff
  const isLow = (value: number) => value >= 0xdc00 && value <= 0xdfff
  if (left > 0 && isHigh(text.charCodeAt(left - 1)) && isLow(text.charCodeAt(left))) left++
  if (right < text.length && right > 0 && isHigh(text.charCodeAt(right - 1)) && isLow(text.charCodeAt(right))) right--
  return `${left ? '…' : ''}${text.slice(left, start)}「${quote}」${text.slice(start + quote.length, right)}${right < text.length ? '…' : ''}`
}

function articleBodySignature(body: HTMLElement): string | null {
  const bodyDom = repairElementsWithin(body, PARAGRAPH_REPAIR_MAX_TOTAL_DOM_NODES)
  if (!bodyDom || bodyDom.paragraphs.length > PARAGRAPH_REPAIR_MAX_PARAGRAPHS) return null
  const uniqueIds = new Set<string>()
  const paragraphTexts: string[] = []
  let characters = 0
  let textNodes = 0
  for (const paragraph of bodyDom.paragraphs) {
    if (!validParagraph(paragraph.id) || uniqueIds.has(paragraph.id) || !body.contains(paragraph)) return null
    uniqueIds.add(paragraph.id)
    const paragraphExcluded = repairElementIsExcluded(paragraph)
    const remainingCharacters = PARAGRAPH_REPAIR_MAX_BODY_CHARS - characters
    const remainingNodes = PARAGRAPH_REPAIR_MAX_TOTAL_TEXT_NODES - textNodes
    if (remainingCharacters <= 0 || remainingNodes <= 0) return null
    const content = readRepairText(paragraph, remainingCharacters, Math.min(PARAGRAPH_REPAIR_MAX_TEXT_NODES, remainingNodes))
    textNodes += content.visited
    if (!content.complete) return null
    characters += content.text.length
    paragraphTexts.push(JSON.stringify([paragraph.id, paragraphExcluded, content.text, content.searchText]))
  }
  return JSON.stringify(paragraphTexts)
}

function cloneSnapshot(slug: string, note: ParagraphNote, body: HTMLElement): ParagraphRepairSnapshot | null {
  const bodySignature = articleBodySignature(body)
  if (bodySignature === null) return null
  return { body, slug, note: cloneNote(note), revision, storageRaw: lastStorageRaw, memoryRaw: JSON.stringify([...records]), sessionOnly, bodySignature }
}

function validateRepairSnapshot(snapshot: ParagraphRepairSnapshot, body: HTMLElement): ParagraphRepairFailure | null {
  if (body !== snapshot.body || !body.isConnected || !body.matches('.markdown')) return 'stale'
  const bodySignature = articleBodySignature(body)
  if (bodySignature === null || bodySignature !== snapshot.bodySignature) return 'stale'
  if (sessionOnly !== snapshot.sessionOnly) return 'stale'
  if (!snapshot.sessionOnly) {
    try {
      const raw = window.localStorage.getItem(PARAGRAPH_NOTES_KEY)
      if (raw !== snapshot.storageRaw) {
        if (raw !== lastStorageRaw) {
          try { replaceRecords(decodeStored(raw)); lastStorageRaw = raw } catch { sessionOnly = true; retryPersistence = null; sessionBase = null; revision++ }
        }
        return sessionOnly ? 'unavailable' : 'stale'
      }
    } catch { markReadFailure(); revision++; return 'unavailable' }
  }
  synchronize()
  if (revision !== snapshot.revision || sessionOnly !== snapshot.sessionOnly || lastStorageRaw !== snapshot.storageRaw || JSON.stringify([...records]) !== snapshot.memoryRaw) return 'stale'
  const current = records.get(snapshot.slug)?.find(item => item.id === snapshot.note.id)
  if (!current || current.createdAt !== snapshot.note.createdAt || !sameContent(current, snapshot.note)) return 'stale'
  return null
}

/** Search only an explicitly supplied rendered article body. Matching is exact, bounded and never fuzzy. */
export function findParagraphNoteRepairCandidates(body: HTMLElement, slug: string, noteId: string):
  | { ok: true; candidates: readonly ParagraphRepairCandidate[]; scannedCharacters: number; truncated: boolean }
  | { ok: false; reason: ParagraphRepairFailure } {
  if (!body?.isConnected || !body.matches('.markdown') || !validSlug(slug) || typeof noteId !== 'string' || !/^[a-z0-9-]{1,80}$/.test(noteId)) return { ok: false, reason: 'invalid' }
  synchronize()
  const initialSignature = articleBodySignature(body)
  if (initialSignature === null) return { ok: false, reason: 'capacity' }
  const note = records.get(slug)?.find(item => item.id === noteId)
  if (!note) return { ok: false, reason: 'missing' }
  const existingTarget = validRepairTarget(body, note.paragraph, note.start, note.quote)
  if (existingTarget === true) return { ok: false, reason: 'already-located' }
  if (existingTarget === null) return { ok: false, reason: 'capacity' }
  let paragraphs: NodeListOf<HTMLElement>
  try { paragraphs = body.querySelectorAll<HTMLElement>('p[data-paragraph][id]') } catch { return { ok: false, reason: 'invalid' } }
  const snapshot = cloneSnapshot(slug, note, body)
  if (!snapshot) return { ok: false, reason: 'capacity' }
  if (snapshot.bodySignature !== initialSignature) return { ok: false, reason: 'stale' }
  const candidates: ParagraphRepairCandidate[] = []
  let scannedCharacters = 0, bodyCharacters = 0, bodyTextNodes = 0, bodyDomNodes = 0, attempts = 0, truncated = paragraphs.length > PARAGRAPH_REPAIR_MAX_PARAGRAPHS, ordinal = 0
  const limit = Math.min(paragraphs.length, PARAGRAPH_REPAIR_MAX_PARAGRAPHS)
  for (let index = 0; index < limit; index++) {
    const paragraph = paragraphs[index]!
    try { if (!validParagraph(paragraph.id) || !body.contains(paragraph) || repairElementIsExcluded(paragraph)) continue }
    catch { truncated = true; continue }
    const bodyRemaining = PARAGRAPH_REPAIR_MAX_BODY_CHARS - bodyCharacters
    if (bodyRemaining <= 0) { truncated = true; break }
    const remaining = Math.min(PARAGRAPH_REPAIR_MAX_SCAN_CHARS - scannedCharacters, bodyRemaining)
    if (remaining <= 0) { truncated = true; break }
    const remainingTextNodes = PARAGRAPH_REPAIR_MAX_TOTAL_TEXT_NODES - bodyTextNodes
    if (remainingTextNodes <= 0) { truncated = true; break }
    const remainingDomNodes = PARAGRAPH_REPAIR_MAX_TOTAL_DOM_NODES - bodyDomNodes
    if (remainingDomNodes <= 0) { truncated = true; break }
    const safeDom = repairElementsWithin(paragraph, Math.min(PARAGRAPH_REPAIR_MAX_EXCLUDED_NODES, remainingDomNodes))
    if (!safeDom) { truncated = true; break }
    bodyDomNodes += safeDom.nodes
    const read = readRepairText(paragraph, remaining, Math.min(PARAGRAPH_REPAIR_MAX_TEXT_NODES, remainingTextNodes))
    const searchable = read.searchText
    bodyTextNodes += read.visited
    bodyCharacters += searchable.length
    scannedCharacters += searchable.length
    if (!read.complete) { truncated = true; break }
    let offset = 0
    while (offset <= searchable.length - note.quote.length) {
      const start = searchable.indexOf(note.quote, offset)
      if (start < 0) break
      offset = start + 1 // include overlapping repetitions; ambiguity must remain visible
      if (++attempts > PARAGRAPH_REPAIR_MAX_ATTEMPTS) { truncated = true; break }
      const range = rangeAtTextOffset(paragraph, start, note.quote.length)
      if (!range) { truncated = true; continue }
      const repairable = rangeIsRepairable(paragraph, range, safeDom.excluded)
      if (repairable === null) { truncated = true; continue }
      if (!repairable) continue
      ordinal++
      if (candidates.length >= PARAGRAPH_REPAIR_MAX_CANDIDATES) { truncated = true; break }
      const candidate = Object.freeze({ key: `${paragraph.id}:${start}:${ordinal}`, paragraph: paragraph.id, start,
        ordinal, context: safeContext(searchable, start, note.quote) })
      while (pendingParagraphRepairPlans.size >= PARAGRAPH_REPAIR_MAX_PENDING) {
        const oldest = pendingParagraphRepairPlans.values().next().value
        if (oldest) { paragraphRepairCandidates.delete(oldest as ParagraphRepairCandidate); paragraphRepairPreviews.delete(oldest as ParagraphRepairPreview); pendingParagraphRepairPlans.delete(oldest) }
      }
      paragraphRepairCandidates.set(candidate, { ...snapshot, paragraph: paragraph.id, start, context: candidate.context,
        element: paragraph, paragraphText: read.text, paragraphComplete: read.complete })
      pendingParagraphRepairPlans.add(candidate)
      candidates.push(candidate)
    }
    if (attempts > PARAGRAPH_REPAIR_MAX_ATTEMPTS || candidates.length >= PARAGRAPH_REPAIR_MAX_CANDIDATES) {
      // A visible truncation flag is set only when this scan actually stopped early or hit another match.
      if (attempts > PARAGRAPH_REPAIR_MAX_ATTEMPTS || searchable.indexOf(note.quote, offset) >= 0 || index + 1 < limit ||
          bodyCharacters >= PARAGRAPH_REPAIR_MAX_BODY_CHARS || scannedCharacters >= PARAGRAPH_REPAIR_MAX_SCAN_CHARS) truncated = true
      break
    }
    if (!read.complete) break
  }
  return { ok: true, candidates: Object.freeze(candidates), scannedCharacters, truncated }
}

export function cancelParagraphNoteRepairCandidates(candidates: readonly ParagraphRepairCandidate[]): void {
  for (const candidate of candidates) { paragraphRepairCandidates.delete(candidate); pendingParagraphRepairPlans.delete(candidate) }
}

/** Selecting a candidate makes a read-only confirmation preview; it does not update the note. */
export function previewParagraphNoteRepair(candidate: ParagraphRepairCandidate, body: HTMLElement):
  | { ok: true; preview: ParagraphRepairPreview }
  | { ok: false; reason: ParagraphRepairFailure } {
  const plan = paragraphRepairCandidates.get(candidate)
  paragraphRepairCandidates.delete(candidate)
  pendingParagraphRepairPlans.delete(candidate)
  if (!plan) return { ok: false, reason: 'unavailable' }
  const stale = validateRepairSnapshot(plan, body)
  if (stale) return { ok: false, reason: stale }
  if (!body.contains(plan.element) || plan.element.id !== plan.paragraph) return { ok: false, reason: 'stale' }
  const currentText = readRepairText(plan.element, PARAGRAPH_REPAIR_MAX_BODY_CHARS)
  if (!currentText.complete || !plan.paragraphComplete || currentText.text !== plan.paragraphText) return { ok: false, reason: 'stale' }
  const target = validRepairTarget(body, plan.paragraph, plan.start, plan.note.quote)
  if (target !== true) return { ok: false, reason: target === null ? 'unavailable' : 'stale' }
  const preview: ParagraphRepairPreview = Object.freeze({ slug: plan.slug, noteId: plan.note.id,
    oldParagraph: plan.note.paragraph, oldStart: plan.note.start, paragraph: plan.paragraph, start: plan.start,
    quote: plan.note.quote, context: plan.context })
  while (pendingParagraphRepairPlans.size >= PARAGRAPH_REPAIR_MAX_PENDING) {
    const oldest = pendingParagraphRepairPlans.values().next().value
    if (oldest) { paragraphRepairCandidates.delete(oldest as ParagraphRepairCandidate); paragraphRepairPreviews.delete(oldest as ParagraphRepairPreview); pendingParagraphRepairPlans.delete(oldest) }
  }
  paragraphRepairPreviews.set(preview, { ...plan, preview })
  pendingParagraphRepairPlans.add(preview)
  return { ok: true, preview }
}

export function cancelParagraphNoteRepairPreview(preview: ParagraphRepairPreview): void {
  paragraphRepairPreviews.delete(preview)
  pendingParagraphRepairPlans.delete(preview)
}

/** Apply only the selected anchor after rechecking the exact note, store bytes and live rendered target. */
export function commitParagraphNoteRepair(preview: ParagraphRepairPreview, body: HTMLElement):
  | { ok: true; sessionOnly: boolean }
  | { ok: false; reason: ParagraphRepairFailure } {
  const plan = paragraphRepairPreviews.get(preview)
  paragraphRepairPreviews.delete(preview)
  pendingParagraphRepairPlans.delete(preview)
  if (!plan || plan.preview !== preview) return { ok: false, reason: 'unavailable' }
  const stale = validateRepairSnapshot(plan, body)
  if (stale) return { ok: false, reason: stale }
  if (!body.contains(plan.element) || plan.element.id !== plan.paragraph) return { ok: false, reason: 'stale' }
  const currentText = readRepairText(plan.element, PARAGRAPH_REPAIR_MAX_BODY_CHARS)
  if (!currentText.complete || !plan.paragraphComplete || currentText.text !== plan.paragraphText) return { ok: false, reason: 'stale' }
  if (validRepairTarget(body, plan.note.paragraph, plan.note.start, plan.note.quote) === true) return { ok: false, reason: 'stale' }
  if (validRepairTarget(body, plan.paragraph, plan.start, plan.note.quote) !== true) return { ok: false, reason: 'stale' }
  const next = new Map<string, ParagraphNote[]>([...records].map(([key, notes]) => [key, notes.map(cloneNote)]))
  const notes = next.get(plan.slug)
  const index = notes?.findIndex(item => item.id === plan.note.id) ?? -1
  const current = notes?.[index]
  if (!notes || !current || current.createdAt !== plan.note.createdAt || !sameContent(current, plan.note)) return { ok: false, reason: 'stale' }
  notes[index] = { ...notes[index]!, paragraph: plan.paragraph, start: plan.start }
  // A longer replacement anchor could increase serialized storage; fail closed instead of pruning old notes.
  if (JSON.stringify([...next]).length > NOTES_STORAGE_LIMIT) return { ok: false, reason: 'capacity' }
  replaceRecords(next)
  persist()
  return { ok: true, sessionOnly }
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
  try {
    const paragraphs = body.querySelectorAll<HTMLElement>('p[data-paragraph][id]')
    if (paragraphs.length > PARAGRAPH_REPAIR_MAX_PARAGRAPHS) return null
    const matches = Array.from(paragraphs).filter(item => item.id === note.paragraph)
    if (matches.length !== 1) return null
    const paragraph = matches[0]!
    const targetEnd = note.start + note.quote.length
    const content = readRepairText(paragraph, PARAGRAPH_REPAIR_MAX_BODY_CHARS, PARAGRAPH_REPAIR_MAX_TEXT_NODES)
    if (!content.complete || paragraph.textContent !== content.text || content.text.length < targetEnd || content.text.slice(note.start, targetEnd) !== note.quote) return null
    const safeDom = repairElementsWithin(paragraph, PARAGRAPH_REPAIR_MAX_EXCLUDED_NODES)
    if (!safeDom) return null
    const range = rangeAtTextOffset(paragraph, note.start, note.quote.length)
    if (!range || rangeIsRepairable(paragraph, range, safeDom.excluded) !== true) return null
    return paragraph
  } catch { return null }
}

/** A detached Range paints via CSS Highlights without replacing Markdown/code/image nodes. */
export function rangeForNote(body: HTMLElement, note: QuoteSelection): Range | null {
  const paragraph = paragraphForNote(body, note)
  return paragraph ? rangeAtTextOffset(paragraph, note.start, note.quote.length) : null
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
