export interface BlogSearchSuggestion {
  kind: 'tag' | 'collection'
  label: string
  value: string
  count: number
}

/** Suggest only from the loaded public window; callers retain normal bounded filter semantics. */
export function suggestLoadedBlogFilters(
  query: string,
  hasResults: boolean,
  tags: readonly { name: string; count: number }[],
  collections: readonly { key: string; name: string; tag: string; kindLabel: string; count: number }[],
  limit = 5,
): BlogSearchSuggestion[] {
  const fold = (value: string) => value.normalize('NFKC').toLowerCase().replaceAll('ς', 'σ')
  const needle = fold(query.trim())
  if (!needle || hasResults || !Number.isSafeInteger(limit) || limit < 1 || /[\ud800-\udfff]/u.test(needle)) return []
  const ranked: { suggestion: BlogSearchSuggestion; score: number }[] = []
  const seen = new Set<string>()
  const push = (key: string, normalized: string, suggestion: BlogSearchSuggestion) => {
    if (!suggestion.label || !suggestion.value || !Number.isSafeInteger(suggestion.count) || suggestion.count < 0 || seen.has(key)) return
    if (!normalized.includes(needle)) return
    seen.add(key)
    // Exact, prefix, then substring. Tags win equal-quality ties, then count and stable source order.
    const quality = normalized === needle ? 0 : normalized.startsWith(needle) ? 2 : 4
    ranked.push({ suggestion, score: quality + Number(suggestion.kind === 'collection') })
    ranked.sort((a, b) => a.score - b.score || b.suggestion.count - a.suggestion.count)
    if (ranked.length > limit) ranked.pop()
  }
  for (const { name, count } of tags) {
    const normalized = fold(name)
    push(`tag:${normalized}`, normalized, { kind: 'tag', label: name, value: name, count })
  }
  for (const { key, name, tag, kindLabel, count } of collections) {
    push(`collection:${key}`, fold(name), { kind: 'collection', label: `${kindLabel} · ${name}`, value: tag, count })
  }
  return ranked.map(item => item.suggestion)
}
