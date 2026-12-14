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
function validNote(value: unknown): value is ParagraphNote {
  if (!validQuote(value)) return false
  const item = value as ParagraphNote
  return typeof item.id === 'string' && /^[a-z0-9-]{1,80}$/.test(item.id) && typeof item.note === 'string' &&
    item.note.length <= PARAGRAPH_NOTE_LIMIT && !controls.test(item.note) && Number.isSafeInteger(item.createdAt) && item.createdAt >= 0 && item.createdAt <= Date.now() + 60_000
}
const records = new Map<string, ParagraphNote[]>()
let loaded = false
let sessionOnly = false
let sequence = 0
function boundedRaw(): string {
  let raw = JSON.stringify([...records])
  const count = () => [...records.values()].reduce((total, notes) => total + notes.length, 0)
  while (records.size > NOTES_ARTICLES || count() > NOTES_TOTAL || raw.length > NOTES_STORAGE_LIMIT) {
    const oldest = records.keys().next().value
    if (oldest === undefined) break
    const notes = records.get(oldest)!
    notes.shift()
    if (!notes.length) records.delete(oldest)
    raw = JSON.stringify([...records])
  }
  return raw
}
function load(): void {
  if (loaded) return
  loaded = true
  try {
    const raw = window.localStorage.getItem(PARAGRAPH_NOTES_KEY)
    if (!raw) return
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
      }).slice(-NOTES_PER_ARTICLE).map(item => ({ id: item.id, paragraph: item.paragraph, quote: item.quote, start: item.start, note: item.note, createdAt: item.createdAt }))
      if (notes.length) records.set(entry[0], notes)
    }
    boundedRaw()
  } catch { sessionOnly = true }
}
export function readParagraphNotes(slug: string): { notes: ParagraphNote[]; sessionOnly: boolean } {
  load()
  return { notes: (records.get(slug) ?? []).map(item => ({ ...item })), sessionOnly }
}
function persist(): void {
  const raw = boundedRaw()
  if (!sessionOnly) {
    try { window.localStorage.setItem(PARAGRAPH_NOTES_KEY, raw) } catch { sessionOnly = true }
  }
}
export function saveParagraphNote(slug: string, quote: QuoteSelection, note: string): boolean {
  load()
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
  load()
  const notes = records.get(slug)
  if (!notes?.some(item => item.id === id)) return false
  const next = notes.filter(item => item.id !== id)
  if (next.length) records.set(slug, next)
  else records.delete(slug)
  persist()
  return true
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
