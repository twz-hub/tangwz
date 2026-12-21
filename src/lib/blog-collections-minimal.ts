/** Parse supported public series and column tags without pulling article helpers. */
const PREFIXES = [
  { prefix: '系列:', kind: 'series' as const, label: '系列' as const },
  { prefix: '系列：', kind: 'series' as const, label: '系列' as const },
  { prefix: '专栏:', kind: 'column' as const, label: '专栏' as const },
]
const MAX_NAME = 80

export function parseBlogCollectionTag(value: unknown) {
  if (typeof value !== 'string') return null
  const tag = value.trim()
  if (/[\u0000-\u001F\u007F]/.test(tag)) return null
  for (const { prefix, kind, label: kindLabel } of PREFIXES) {
    if (!tag.startsWith(prefix)) continue
    const name = tag.slice(prefix.length)
    if (!name || name.length > MAX_NAME || name.trim() !== name) return null
    return { key: `${kind}:${name}`, tag: `${prefix}${name}`, name, kind, kindLabel }
  }
  return null
}
