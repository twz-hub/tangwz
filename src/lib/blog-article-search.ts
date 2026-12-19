import { highlightSearchText, SEARCH_QUERY_LIMIT, HIGHLIGHT_TEXT_LIMIT, HIGHLIGHT_MATCH_LIMIT } from './blog-search-highlight.ts'

export const ARTICLE_SEARCH_TEXT_LIMIT = 100_000
export const ARTICLE_SEARCH_HIT_LIMIT = 200
export const ARTICLE_SEARCH_NODE_LIMIT = 8_000
export const ARTICLE_SEARCH_FRAGMENT_LIMIT = 800
const DEPTH_LIMIT = 128
const INLINE_TAGS = new Set('a abbr b bdi bdo cite code del em i ins kbd q s samp small span strong sub sup time u var'.split(' '))
const EXCLUDED = 'script, style, svg, math, textarea, button, select, input, img, br, hr, iframe, canvas, video, audio, object, embed, mark, [hidden], [inert], [aria-hidden="true"], [contenteditable]:not([contenteditable="false"])'
interface TextSegment { node: Text; start: number; end: number }
interface TextRun { text: string; segments: TextSegment[] }
interface HitPiece { node: Text; start: number; end: number; hit: HTMLElement[] }

export function articleSearchQuery(value: unknown): string {
  if (typeof value !== 'string' || value.length > SEARCH_QUERY_LIMIT) return ''
  const query = value.trim()
  for (const character of query) {
    const code = character.charCodeAt(0)
    if (character.length === 1 && code >= 0xd800 && code <= 0xdfff) return ''
  }
  return query
}

/** Search contiguous inline text, then wrap only its text fragments, never HTML. */
export function markArticleSearch(body: HTMLElement, value: unknown): { marks: HTMLElement[]; hits: HTMLElement[][]; limited: boolean; clear: () => void } {
  const query = articleSearchQuery(value)
  const marks: HTMLElement[] = [], hits: HTMLElement[][] = []
  const clear = () => {
    const parents = new Set<Node>()
    for (const mark of marks) {
      const parent = mark.parentNode
      if (!parent) continue
      parents.add(parent)
      mark.replaceWith(...Array.from(mark.childNodes))
    }
    for (const parent of parents) parent.normalize()
    marks.length = hits.length = 0
  }
  if (!query) return { marks, hits, limited: false, clear }
  const document = body.ownerDocument
  const runs: TextRun[] = []
  let run: TextRun = { text: '', segments: [] }
  let characters = 0, visited = 0, fragments = 0
  let limited = false, scanStopped = false, truncatedRun = false
  const flush = () => {
    if (run.text) runs.push(run)
    run = { text: '', segments: [] }
    truncatedRun = false
  }
  // Visit elements as well as text: a text-free image/BR/hidden element is a
  // real search boundary, not permission to join its two neighbouring words.
  function visit(node: Node, depth: number): void {
    if (scanStopped) return
    if (++visited > ARTICLE_SEARCH_NODE_LIMIT) { limited = scanStopped = true; return }
    if (depth > DEPTH_LIMIT) { limited = true; flush(); return }
    if (node.nodeType === 3) {
      const text = node as Text
      if (characters + text.length > ARTICLE_SEARCH_TEXT_LIMIT) { limited = scanStopped = true; return }
      characters += text.length
      if (!text.length || truncatedRun) return
      const available = HIGHLIGHT_TEXT_LIMIT - run.text.length
      const value = text.data.slice(0, available)
      if (value) {
        run.segments.push({ node: text, start: run.text.length, end: run.text.length + value.length })
        run.text += value
      }
      if (value.length < text.length) limited = truncatedRun = true
      return
    }
    if (node.nodeType !== 1) return
    const element = node as HTMLElement
    if (element.matches(EXCLUDED)) { flush(); return }
    const style = document.defaultView?.getComputedStyle(element)
    if (style?.display === 'none' || style?.visibility === 'hidden' || style?.visibility === 'collapse' || style?.contentVisibility === 'hidden') { flush(); return }
    const block = !INLINE_TAGS.has(element.tagName.toLowerCase())
      || (style?.display && !['inline', 'contents', 'ruby', 'ruby-base', 'ruby-text'].includes(style.display))
    if (block) flush()
    const closedDetails = element.tagName === 'DETAILS' && !element.hasAttribute('open')
    for (let child = element.firstChild; child && !scanStopped; child = child.nextSibling) {
      if (closedDetails && (child.nodeType !== 1 || (child as Element).tagName !== 'SUMMARY')) { flush(); continue }
      visit(child, depth + 1)
    }
    if (block) flush()
  }
  visit(body, 0)
  flush()

  const replacements = new Map<Text, HitPiece[]>()
  // A scan limit stops collection, not searching runs already collected.
  let matchingStopped = false
  for (const current of runs) {
    const parts = highlightSearchText(current.text, query)
    const matched = parts.filter(part => part.matched)
    if (matched.length >= HIGHLIGHT_MATCH_LIMIT) limited = true
    let offset = 0, segmentIndex = 0
    for (const part of parts) {
      const end = offset + part.text.length
      if (part.matched) {
        if (hits.length >= ARTICLE_SEARCH_HIT_LIMIT) { limited = matchingStopped = true; break }
        const hit: HTMLElement[] = [], pieces: HitPiece[] = []
        while (segmentIndex < current.segments.length && current.segments[segmentIndex]!.end <= offset) segmentIndex++
        for (let i = segmentIndex; i < current.segments.length; i++) {
          const segment = current.segments[i]!
          if (segment.start >= end) break
          pieces.push({ node: segment.node, start: Math.max(offset, segment.start) - segment.start, end: Math.min(end, segment.end) - segment.start, hit })
        }
        // Never expose half an occurrence when the fragment budget is reached.
        if (fragments + pieces.length > ARTICLE_SEARCH_FRAGMENT_LIMIT) { limited = matchingStopped = true; break }
        fragments += pieces.length
        hits.push(hit)
        for (const piece of pieces) {
          const ranges = replacements.get(piece.node) ?? []
          ranges.push(piece)
          replacements.set(piece.node, ranges)
        }
      }
      offset = end
    }
    if (matchingStopped || hits.length >= ARTICLE_SEARCH_HIT_LIMIT) { limited = true; break }
  }
  // All source offsets are captured before mutation, preserving inline elements,
  // links, paragraph IDs, code-copy bytes and the original spelling of matches.
  for (const [node, pieces] of replacements) {
    const fragment = document.createDocumentFragment()
    let offset = 0
    for (const piece of pieces) {
      if (piece.start > offset) fragment.append(document.createTextNode(node.data.slice(offset, piece.start)))
      const mark = document.createElement('mark')
      mark.className = 'article-search-hit'
      mark.tabIndex = -1
      mark.textContent = node.data.slice(piece.start, piece.end)
      fragment.append(mark)
      marks.push(mark)
      piece.hit.push(mark)
      offset = piece.end
    }
    if (offset < node.length) fragment.append(document.createTextNode(node.data.slice(offset)))
    node.replaceWith(fragment)
  }
  return { marks, hits, limited, clear }
}
