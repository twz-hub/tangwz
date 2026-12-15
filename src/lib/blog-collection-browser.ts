import type { BlogCollection } from './blog-collections-minimal.ts'
export { loadedBlogCollectionDirectory } from './blog-collection-directory.ts'

/** Local catalog browsing never changes the article query or loads another page. */
export function browseBlogCollections(
  groups: readonly BlogCollection[],
  options: { kind: 'all' | 'series' | 'column'; query: string; order: 'loaded' | 'count' },
): BlogCollection[] {
  if (options.query.length > 80) return []
  const query = options.query.trim().normalize('NFKC').toLowerCase()
  const result = groups.filter(group => (options.kind === 'all' || group.kind === options.kind)
    && group.name.normalize('NFKC').toLowerCase().includes(query))
  return options.order === 'count' ? result.sort((a, b) => b.count - a.count) : result
}
