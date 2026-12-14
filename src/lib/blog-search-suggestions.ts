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
  const needle = query.trim().normalize('NFKC').toLowerCase().replaceAll('ς', 'σ')
  // Unicode mode treats valid surrogate pairs as one code point, outside this range.
  if (!needle || hasResults || !Number.isSafeInteger(limit) || limit < 1 || /[\ud800-\udfff]/u.test(needle)) return []
  const buckets = new Map<string, { suggestion: BlogSearchSuggestion; score: number; order: number }[]>()
  const seen = new Set<string>()
  let order = 0
  const push = (key: string, text: string, value: BlogSearchSuggestion) => {
    const position = order++
    if (!value.label || !value.value || !Number.isSafeInteger(value.count) || value.count < 0 || seen.has(key)) return
    const normalized = text.normalize('NFKC').toLowerCase().replaceAll('ς', 'σ')
    const score = normalized === needle ? 0 : normalized.startsWith(needle) ? 1 : normalized.includes(needle) ? 2 : -1
    if (score < 0) return
    seen.add(key)
    const bucketKey = `${value.kind}:${score}`
    const bucket = buckets.get(bucketKey) ?? []
    bucket.push({ suggestion: value, score, order: position })
    bucket.sort((a, b) => b.suggestion.count - a.suggestion.count || a.order - b.order)
    if (bucket.length > limit) bucket.pop()
    buckets.set(bucketKey, bucket)
  }
  for (const tag of tags) {
    push(`tag:${tag.name.normalize('NFKC').toLowerCase().replaceAll('ς', 'σ')}`, tag.name, { kind: 'tag', label: tag.name, value: tag.name, count: tag.count })
  }
  for (const collection of collections) {
    push(`collection:${collection.key}`, collection.name, { kind: 'collection', label: `${collection.kindLabel} · ${collection.name}`, value: collection.tag, count: collection.count })
  }
  const ranked = [...buckets.values()].flat()
  ranked.sort((a, b) => a.score - b.score
    || (a.suggestion.kind === b.suggestion.kind ? 0 : a.suggestion.kind === 'tag' ? -1 : 1)
    || b.suggestion.count - a.suggestion.count || a.order - b.order)
  return ranked.slice(0, limit).map(({ suggestion }) => suggestion)
}
