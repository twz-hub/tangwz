import type { Router } from 'vue-router'

import type { PostSummary } from '@/lib/api'

export interface BlogBrowseSnapshot {
  listPath: string
  posts: PostSummary[]
  nextOffset: number
  hasMore: boolean
  search: string
  activeTag: string
  selectedCollection?: string
  // A card can open before the 180 ms URL debounce has completed.
  refinements?: { match: string; in: string; sort: string; where: string; saved: string }
  filtersOpen: boolean
  loadMoreError: string
}

const CACHE_MS = 2 * 60 * 1000
const trackedRouters = new WeakSet<Router>()
let snapshot: (BlogBrowseSnapshot & { savedAt: number }) | undefined
let returningFromArticle = false

export function clearBlogBrowseSnapshot(): void {
  snapshot = undefined
  returningFromArticle = false
}

export function trackBlogBrowseNavigation(router: Router): void {
  if (trackedRouters.has(router)) return
  trackedRouters.add(router)
  router.afterEach((to, from, failure) => {
    if (failure) return
    returningFromArticle = to.name === 'blog' && from.name === 'blog-post'
    const readingArticle = to.name === 'blog-post'
      && (from.name === 'blog' || from.name === 'blog-post')
    if (!returningFromArticle && !readingArticle) clearBlogBrowseSnapshot()
  })
}

export function saveBlogBrowseSnapshot(value: BlogBrowseSnapshot): void {
  snapshot = {
    ...value, posts: value.posts.map(post => ({ ...post })), savedAt: Date.now(),
    refinements: value.refinements && { ...value.refinements },
  }
}

/** 只在文章阅读链返回时使用，不把后台发布前的旧列表带回来。 */
export function takeBlogBrowseSnapshot(): BlogBrowseSnapshot | undefined {
  const cached = returningFromArticle && snapshot && Date.now() - snapshot.savedAt < CACHE_MS
    ? snapshot
    : undefined
  clearBlogBrowseSnapshot()
  return cached && {
    ...cached, posts: cached.posts.map(post => ({ ...post })),
    refinements: cached.refinements && { ...cached.refinements },
  }
}
