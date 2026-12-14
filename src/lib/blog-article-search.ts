import { highlightSearchText, SEARCH_QUERY_LIMIT, HIGHLIGHT_TEXT_LIMIT, HIGHLIGHT_MATCH_LIMIT } from './blog-search-highlight.ts'

export const ARTICLE_SEARCH_TEXT_LIMIT = 100_000
export const ARTICLE_SEARCH_HIT_LIMIT = 200

export function articleSearchQuery(value: unknown): string {
  if (typeof value !== 'string' || value.length > SEARCH_QUERY_LIMIT) return ''
  const query = value.trim()
  for (const character of query) {
    const code = character.charCodeAt(0)
    if (character.length === 1 && code >= 0xd800 && code <= 0xdfff) return ''
  }
  return query
}

/** Highlight text nodes only; never interpolate the query into HTML or a selector. */
export function markArticleSearch(body: HTMLElement, value: unknown): { marks: HTMLElement[]; limited: boolean; clear: () => void } {
  const query = articleSearchQuery(value)
  const marks: HTMLElement[] = []
  const clear = () => {
    for (const mark of marks) {
      const parent = mark.parentNode
      if (!parent) continue
      mark.replaceWith(...Array.from(mark.childNodes))
      parent.normalize()
    }
    marks.length = 0
  }
  if (!query) return { marks, limited: false, clear }
  const document = body.ownerDocument
  const walker = document.createTreeWalker(body, 4)
  const nodes: Text[] = []
  let characters = 0
  let limited = false
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    if (node.parentElement?.closest('script, style, svg, math, textarea, button, [aria-hidden="true"], mark')) continue
    if (characters + node.length > ARTICLE_SEARCH_TEXT_LIMIT) { limited = true; break }
    characters += node.length
    nodes.push(node)
  }
  for (const node of nodes) {
    if (marks.length >= ARTICLE_SEARCH_HIT_LIMIT) { limited = true; break }
    if (node.length > HIGHLIGHT_TEXT_LIMIT) limited = true
    const parts = highlightSearchText(node.data, query)
    if (parts.some(part => part.matched && part.text.length >= HIGHLIGHT_TEXT_LIMIT)) limited = true
    if (parts.reduce((total, part) => total + Number(part.matched), 0) >= HIGHLIGHT_MATCH_LIMIT) limited = true
    if (!parts.some(part => part.matched)) continue
    const fragment = document.createDocumentFragment()
    for (const part of parts) {
      if (part.matched && marks.length < ARTICLE_SEARCH_HIT_LIMIT) {
        const mark = document.createElement('mark')
        mark.className = 'article-search-hit'
        mark.tabIndex = -1
        mark.textContent = part.text
        fragment.append(mark)
        marks.push(mark)
      } else {
        if (part.matched) limited = true
        fragment.append(document.createTextNode(part.text))
      }
    }
    node.replaceWith(fragment)
  }
  return { marks, limited, clear }
}
