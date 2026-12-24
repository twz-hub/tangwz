export type SearchScope = 'all' | 'title' | 'summary' | 'tags' | 'author'

export interface SearchClause {
  value: string
  field: SearchScope
  excluded: boolean
}

export interface BlogFilters {
  q: string
  tag: string
  collection: string
  saved: boolean
  match: 'phrase' | 'all' | 'any' | 'advanced'
  in: SearchScope
  sort: 'loaded' | 'newest' | 'oldest' | 'title' | 'relevance'
  where: SearchClause[]
}
