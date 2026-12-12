export interface SearchTextPart {
  text: string
  matched: boolean
}

export const SEARCH_QUERY_LIMIT = 80
export const HIGHLIGHT_TEXT_LIMIT = 4096
export const HIGHLIGHT_MATCH_LIMIT = 32

/** Literal text only: never interpret a query as a regex or produce HTML. */
export function highlightSearchText(text: string, query: string): SearchTextPart[] {
  const plain = () => [{ text, matched: false }]
  if (!query || query.length > SEARCH_QUERY_LIMIT) return plain()
  const needle = query.trim().toLowerCase()
  if (!needle) return plain()
  // UTF-16 substring matching must not turn a lone surrogate into a full mark.
  for (const character of needle) {
    const code = character.charCodeAt(0)
    if (character.length === 1 && code >= 0xd800 && code <= 0xdfff) return plain()
  }
  let prefix = text.slice(0, HIGHLIGHT_TEXT_LIMIT)
  // Never end the inspected prefix halfway through a supplementary character.
  const last = prefix.charCodeAt(prefix.length - 1)
  const next = text.charCodeAt(prefix.length)
  if (last >= 0xd800 && last <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) prefix = prefix.slice(0, -1)
  // Case conversion can change UTF-16 length (e.g. İ → i + combining dot).
  // Map folded positions back to original code-point boundaries, never slice
  // the original with offsets from a differently sized lowercase string.
  const folded = prefix.toLowerCase()
  const starts: number[] = []
  const ends: number[] = []
  let offset = 0
  for (const character of prefix) {
    const lower = character.toLowerCase()
    for (let i = 0; i < lower.length; i++) {
      starts.push(offset)
      ends.push(offset + character.length)
    }
    offset += character.length
  }
  const parts: SearchTextPart[] = []
  let cursor = 0
  let from = 0
  let matches = 0
  while (matches < HIGHLIGHT_MATCH_LIMIT) {
    const found = folded.indexOf(needle, from)
    if (found < 0) break
    const start = starts[found]!
    const end = ends[found + needle.length - 1]!
    from = found + needle.length
    if (start < cursor) continue
    if (start > cursor) parts.push({ text: text.slice(cursor, start), matched: false })
    parts.push({ text: text.slice(start, end), matched: true })
    cursor = end
    matches++
  }
  if (!parts.length) return plain()
  if (cursor < text.length) parts.push({ text: text.slice(cursor), matched: false })
  return parts
}
