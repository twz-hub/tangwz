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
  const needle = query.trim().toLocaleLowerCase()
  if (!needle || hasResults || !Number.isSafeInteger(limit) || limit < 1) return []
  const suggestions: BlogSearchSuggestion[] = []
  const seen = new Set<string>()
  const push = (key: string, value: BlogSearchSuggestion) => {
    if (!value.label || !value.value || !Number.isSafeInteger(value.count) || value.count < 0 || seen.has(key)) return
    seen.add(key)
    suggestions.push(value)
  }
  for (const tag of tags) {
    if (suggestions.length >= limit) break
    if (tag.name.toLocaleLowerCase().includes(needle)) push(`tag:${tag.name.toLocaleLowerCase()}`, { kind: 'tag', label: tag.name, value: tag.name, count: tag.count })
  }
  for (const collection of collections) {
    if (suggestions.length >= limit) break
    if (collection.name.toLocaleLowerCase().includes(needle)) push(`collection:${collection.key}`, { kind: 'collection', label: `${collection.kindLabel} · ${collection.name}`, value: collection.tag, count: collection.count })
  }
  return suggestions
}
