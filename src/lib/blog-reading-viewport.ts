import { bodyReadingRatio, bodyReadingTop } from './blog-reading-memory.ts'

/** These are per explicit reflow, not a document-wide index or a scroll listener. */
export const READING_PASSAGE_LIMITS = Object.freeze({ nodes: 600, characters: 160_000, ancestors: 32, probes: 24 })
const excluded = 'pre,code,table,img,figure,.article-image,.image-caption,rt,rp,button,input,textarea,select,svg,math,script,style,[contenteditable]:not([contenteditable="false"]),[hidden],[inert],[aria-hidden="true"]'
const prose = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,dt,dd'

interface GlyphBox { top: number; bottom: number; width: number; height: number }
interface Passage {
  node: Text
  offset: number
  length: number
  contextStart: number
  context: string
  viewportTop: number
}
export interface BlogReadingPassage {
  readonly body: HTMLElement
  readonly ratio: number
  readonly passage?: Readonly<Passage>
}
export interface BlogReadingDestination { top: number; method: 'passage' | 'ratio' }

function validViewport(height: number): boolean { return Number.isFinite(height) && height > 0 }
function connected(body: HTMLElement): boolean { return body.isConnected !== false }
function finiteBox(box: GlyphBox): boolean {
  return [box.top, box.bottom, box.width, box.height].every(Number.isFinite) && box.height > 0 && box.width > 0
}

/** Never walk out of the supplied Markdown body or keep an unbounded ancestor path. */
function readable(node: Text, body: HTMLElement): boolean {
  if (!body.contains(node) || !node.parentElement) return false
  let parent: HTMLElement | null = node.parentElement
  let hasProse = false
  for (let depth = 0; parent && depth < READING_PASSAGE_LIMITS.ancestors; depth++, parent = parent.parentElement) {
    if (parent.matches(excluded)) return false
    if (parent.matches('details:not([open])') && !parent.querySelector('summary')?.contains(node)) return false
    const style = body.ownerDocument.defaultView?.getComputedStyle(parent)
    if (style && (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || style.contentVisibility === 'hidden' || style.opacity === '0')) return false
    if (style?.writingMode && style.writingMode !== 'horizontal-tb') return false
    hasProse ||= parent.matches(prose)
    if (parent === body) return hasProse
  }
  return false
}

function characterStart(text: string, offset: number): number {
  if (!text.length) return 0
  const bounded = Math.max(0, Math.min(text.length - 1, offset))
  const unit = text.charCodeAt(bounded)
  return bounded > 0 && unit >= 0xdc00 && unit <= 0xdfff && /[\ud800-\udbff]/.test(text[bounded - 1]!) ? bounded - 1 : bounded
}
function characterEnd(text: string, offset: number): number {
  return Math.min(text.length, offset + ((text.codePointAt(offset) ?? 0) > 0xffff ? 2 : 1))
}

function glyph(range: Range, node: Text, offset: number): GlyphBox | null {
  const text = node.data
  if (!text.length) return null
  const start = characterStart(text, offset)
  try {
    range.setStart(node, start)
    range.setEnd(node, characterEnd(text, start))
    const rect = range.getBoundingClientRect()
    return finiteBox(rect) ? rect : null
  } catch { return null }
}

/** Locate a line with logarithmic probes, including a very long single paragraph.
 * Whitespace can have an empty box, so probe a bounded neighborhood afterwards. */
function nearLine(range: Range, node: Text, line: number, height: number): { offset: number; box: GlyphBox } | null {
  let low = 0
  let high = node.data.length - 1
  let probes = 0
  while (low < high && probes++ < READING_PASSAGE_LIMITS.probes) {
    const middle = Math.floor((low + high) / 2)
    const box = glyph(range, node, middle)
    if (!box) break
    if (box.bottom > line) high = middle
    else low = middle + 1
  }
  for (let shift = 0; shift < 12; shift++) {
    const offset = characterStart(node.data, Math.min(node.data.length - 1, low + shift))
    const box = glyph(range, node, offset)
    if (box && box.bottom > 0 && box.top < height) return { offset, box }
  }
  return null
}

function snapshot(node: Text, offset: number, box: GlyphBox): Passage {
  const contextStart = Math.max(0, offset - 24)
  return { node, offset, length: node.data.length, contextStart,
    context: node.data.slice(contextStart, offset + 26), viewportTop: box.top }
}

/** Browser caret APIs are a fast path, not a required capability. No selection is
 * created or changed; an active text selection and keyboard focus remain owned by
 * the reader. Incorrect/outside/hidden hits are rejected before Range measurement. */
function caretPassage(body: HTMLElement, line: number, height: number, range: Range): Passage | undefined {
  const doc = body.ownerDocument as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
    caretRangeFromPoint?: (x: number, y: number) => Range | null
  }
  const rect = body.getBoundingClientRect()
  const width = doc.documentElement?.clientWidth || doc.defaultView?.innerWidth || 0
  if (!width || !Number.isFinite(rect.left) || !Number.isFinite(rect.right)) return
  const left = Math.max(0, rect.left)
  const right = Math.min(width, rect.right)
  if (right - left < 4) return
  for (const fraction of [0.15, 0.5, 0.85]) {
    const x = left + (right - left) * fraction
    let node: Node | null = null
    let offset = 0
    try {
      if (doc.caretPositionFromPoint) {
        const caret = doc.caretPositionFromPoint(x, line)
        node = caret?.offsetNode ?? null
        offset = caret?.offset ?? 0
      } else if (doc.caretRangeFromPoint) {
        const caret = doc.caretRangeFromPoint(x, line)
        node = caret?.startContainer ?? null
        offset = caret?.startOffset ?? 0
      }
      if (node?.nodeType !== 3 || !Number.isInteger(offset) || offset < 0 || offset >= (node as Text).data.length) continue
      const text = node as Text
      if (!text.data.trim() || text.data.length > READING_PASSAGE_LIMITS.characters || !readable(text, body)) continue
      offset = characterStart(text.data, offset)
      const box = glyph(range, text, offset)
      if (box && box.bottom > 0 && box.top < height && Math.abs(box.top - line) <= Math.max(48, box.height * 2)) return snapshot(text, offset, box)
    } catch { /* Unsupported caret/Range behavior falls back to the bounded walk. */ }
  }
}

/** Ephemeral identity: only a Text reference and short validation context. Never
 * serialize this value, put it in a URL, or use it as a replacement progress store. */
export function captureBlogReadingPassage(body: HTMLElement, viewportHeight: number): BlogReadingPassage | null {
  if (!connected(body) || !validViewport(viewportHeight)) return null
  const rect = body.getBoundingClientRect()
  if (![rect.top, rect.bottom, rect.height].every(Number.isFinite) || rect.top > 0 || rect.bottom <= 0) return null
  const anchor = { body, ratio: bodyReadingRatio(body, viewportHeight) }
  const doc = body.ownerDocument
  if (!doc?.createRange || !doc.createTreeWalker) return anchor
  const line = Math.min(160, viewportHeight * 0.25)
  let range: Range | undefined
  try {
    range = doc.createRange()
    const fast = caretPassage(body, line, viewportHeight, range)
    if (fast) return { ...anchor, passage: Object.freeze(fast) }
    // SHOW_TEXT = 4; no global NodeFilter dependency or parser import.
    const walker = doc.createTreeWalker(body, 4)
    let seen = 0
    let characters = 0
    let current: Node | null
    let best: Passage | undefined
    let bestDistance = Infinity
    while (seen < READING_PASSAGE_LIMITS.nodes && (current = walker.nextNode())) {
      seen++
      const node = current as Text
      characters += node.data.length
      if (characters > READING_PASSAGE_LIMITS.characters) break
      if (!node.data.trim() || !readable(node, body)) continue
      if (node.data.length > 4096) continue
      range.selectNodeContents(node)
      const bounds = range.getBoundingClientRect()
      if (!finiteBox(bounds) || bounds.bottom <= 0 || bounds.top >= viewportHeight) continue
      const result = nearLine(range, node, line, viewportHeight)
      if (!result) continue
      const distance = Math.abs(result.box.top - line)
      if (distance < bestDistance) {
        best = snapshot(node, result.offset, result.box)
        bestDistance = distance
        if (distance <= result.box.height) break
      }
    }
    return best ? { ...anchor, passage: Object.freeze(best) } : anchor
  } catch { return anchor }
  finally { range?.detach?.() }
}

/** Resolve once, synchronously, after the caller has applied the new CSS. Any DOM
 * replacement, edited text, hidden target or unsupported geometry uses only the
 * original ratio. A detached body is never a valid destination. */
export function resolveBlogReadingPassage(anchor: BlogReadingPassage, viewportHeight: number, scrollY: number): BlogReadingDestination | null {
  const { body, passage, ratio } = anchor
  if (!connected(body) || !validViewport(viewportHeight) || !Number.isFinite(scrollY) || !Number.isFinite(ratio) || ratio < 0 || ratio > 1) return null
  if (passage && passage.node.isConnected !== false && passage.node.data.length === passage.length &&
    passage.node.data.slice(passage.contextStart, passage.offset + 26) === passage.context && readable(passage.node, body)) {
    let range: Range | undefined
    try {
      range = body.ownerDocument.createRange()
      const box = glyph(range, passage.node, passage.offset)
      if (box && Number.isFinite(passage.viewportTop)) {
        const top = scrollY + box.top - passage.viewportTop
        if (Number.isFinite(top)) return { top: Math.max(0, top), method: 'passage' }
      }
    } catch { /* Ratio retains the previous reader behavior. */ }
    finally { range?.detach?.() }
  }
  const top = bodyReadingTop(body, ratio, viewportHeight, scrollY)
  return Number.isFinite(top) ? { top, method: 'ratio' } : null
}
