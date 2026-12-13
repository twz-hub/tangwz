export const COMPARE_MAX_CHARACTERS = 12_000
export const COMPARE_MAX_PARAGRAPHS = 80
export const COMPARE_MAX_NODES = 10_000
export const COMPARE_MAX_SCANNED_CHARACTERS = 48_000

export interface CompareText {
  paragraphs: string[]
  truncated: boolean
}

export interface CompareRow {
  current: string
  pasted: string
}

const EXCLUDED = 'pre,code,kbd,samp,script,style,noscript,template,img,svg,figure,figcaption,.article-image,.image-caption,button,input,textarea,select,audio,video,iframe,[hidden],[aria-hidden="true"],[inert],[contenteditable]'
const BLOCKS = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE', 'BR', 'TR', 'TD', 'TH', 'HR'])

/** The native textarea limit is UTF-16 units. Do not cut a surrogate pair. */
export function boundCompareInput(value: string): string {
  let end = Math.min(value.length, COMPARE_MAX_CHARACTERS)
  if (end < value.length && end > 0 && /[\uD800-\uDBFF]/.test(value[end - 1]!)) end--
  return value.slice(0, end)
}

function collector() {
  const paragraphs: string[] = []
  let buffer = ''
  let characters = 0
  let scanned = 0
  let truncated = false
  const flush = (): void => {
    if (buffer.trim()) paragraphs.push(buffer.trim())
    buffer = ''
  }
  const push = (value: string): void => {
    for (const point of value) {
      scanned += point.length
      if (scanned > COMPARE_MAX_SCANNED_CHARACTERS) { truncated = true; break }
      if (point === '\n' || point === '\r') { flush(); continue }
      const char = /\s/u.test(point) ? ' ' : point
      if (char === ' ' && (!buffer || buffer.endsWith(' '))) continue
      if (characters + char.length > COMPARE_MAX_CHARACTERS || paragraphs.length >= COMPARE_MAX_PARAGRAPHS) {
        truncated = true
        break
      }
      buffer += char
      characters += char.length
    }
  }
  return { push, flush, get truncated() { return truncated }, finish(extra = false): CompareText {
    flush()
    return { paragraphs, truncated: truncated || extra }
  } }
}

/** Plain text only: newlines separate paragraphs, HTML-looking text stays text. */
export function parseCompareText(value: string): CompareText {
  const bounded = boundCompareInput(value)
  const result = collector()
  result.push(bounded)
  return result.finish(bounded.length < value.length)
}

function excluded(element: HTMLElement): boolean {
  if (element.matches(EXCLUDED) || (element.tagName === 'DETAILS' && !element.hasAttribute('open'))) return true
  const style = element.ownerDocument.defaultView?.getComputedStyle(element)
  return style?.display === 'none' || style?.visibility === 'hidden' || style?.visibility === 'collapse' || style?.contentVisibility === 'hidden'
}

/** Snapshot rendered prose, never markup. Offscreen paragraphs are still prose.
 * Pointer traversal and scan budgets bound both output and whitespace-only input.
 */
export function extractCompareProse(body: HTMLElement): CompareText {
  if (!body.isConnected) return { paragraphs: [], truncated: false }
  for (let ancestor: HTMLElement | null = body; ancestor; ancestor = ancestor.parentElement) {
    if (excluded(ancestor)) return { paragraphs: [], truncated: false }
  }
  const result = collector()
  let visited = 0
  let limited = false
  let node: Node | null = body.firstChild
  while (node && !result.truncated) {
    if (++visited > COMPARE_MAX_NODES) { limited = true; break }
    if (node.nodeType === 3) result.push(node.textContent ?? '')
    else if (node.nodeType === 1) {
      const element = node as HTMLElement
      if (!excluded(element)) {
        if (BLOCKS.has(element.tagName)) result.flush()
        if (element.firstChild) { node = element.firstChild; continue }
      } else result.push(' ')
    }
    // Flush on block exit too: nested blocks must not merge with following text.
    if (node.nodeType === 1 && BLOCKS.has((node as HTMLElement).tagName)) result.flush()
    if (node.nextSibling) { node = node.nextSibling; continue }
    let parent = node.parentNode as HTMLElement | null
    node = null
    while (parent && parent !== body) {
      if (BLOCKS.has(parent.tagName)) result.flush()
      if (parent.nextSibling) { node = parent.nextSibling; break }
      parent = parent.parentNode as HTMLElement | null
    }
  }
  return result.finish(limited)
}

/** Ordinal alignment, not translation, semantic matching or a difference engine. */
export function alignCompareParagraphs(current: CompareText, pasted: CompareText): CompareRow[] {
  const count = Math.min(COMPARE_MAX_PARAGRAPHS, Math.max(current.paragraphs.length, pasted.paragraphs.length))
  return Array.from({ length: count }, (_, index) => ({
    current: current.paragraphs[index] ?? '',
    pasted: pasted.paragraphs[index] ?? '',
  }))
}
