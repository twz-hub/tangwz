import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  clearBlogBrowseSnapshot,
  saveBlogBrowseSnapshot,
  takeBlogBrowseSnapshot,
  trackBlogBrowseNavigation,
} from '../src/composables/blogBrowseCache.ts'

function fixture() {
  clearBlogBrowseSnapshot()
  const hooks = []
  const router = { afterEach: (hook) => hooks.push(hook) }
  trackBlogBrowseNavigation(router)
  const navigate = (from, to, failure) => hooks.forEach((hook) => hook({ name: to }, { name: from }, failure))
  const browsing = {
    listPath: '/blog?q=reading&tag=notes',
    posts: [{ slug: 'sample', title: 'Original title', tags: 'notes', summary: 'reading' }],
    nextOffset: 100,
    hasMore: true,
    search: 'reading',
    activeTag: 'notes',
    filtersOpen: true,
    loadMoreError: '',
  }
  return { router, hooks, navigate, browsing }
}

test('an article chain preserves loaded pages and filters without sharing mutable summaries', () => {
  const { navigate, browsing } = fixture()
  saveBlogBrowseSnapshot(browsing)
  browsing.posts[0].title = 'Changed after leaving'
  navigate('blog', 'blog-post')
  navigate('blog-post', 'blog-post')
  navigate('blog-post', 'blog')
  const restored = takeBlogBrowseSnapshot()
  assert.equal(restored.posts[0].title, 'Original title')
  assert.equal(restored.nextOffset, 100)
  assert.equal(restored.hasMore, true)
  assert.equal(restored.search, 'reading')
  assert.equal(restored.activeTag, 'notes')
  assert.equal(restored.filtersOpen, true)
  assert.equal(takeBlogBrowseSnapshot(), undefined)
})

test('visiting management invalidates old summaries before returning to the blog', () => {
  const { navigate, browsing } = fixture()
  saveBlogBrowseSnapshot(browsing)
  navigate('blog', 'blog-post')
  navigate('blog-post', 'admin')
  navigate('admin', 'blog-post')
  navigate('blog-post', 'blog')
  assert.equal(takeBlogBrowseSnapshot(), undefined)
})

test('expired browse snapshots are not reused', (t) => {
  const { navigate, browsing } = fixture()
  let now = 1000
  t.mock.method(Date, 'now', () => now)
  saveBlogBrowseSnapshot(browsing)
  navigate('blog', 'blog-post')
  now += 120_001
  navigate('blog-post', 'blog')
  assert.equal(takeBlogBrowseSnapshot(), undefined)
})

test('cancelled navigation does not invalidate an article chain and hooks install once', () => {
  const { router, hooks, navigate, browsing } = fixture()
  trackBlogBrowseNavigation(router)
  assert.equal(hooks.length, 1)
  saveBlogBrowseSnapshot(browsing)
  navigate('blog', 'blog-post')
  navigate('blog-post', 'about', new Error('cancelled'))
  navigate('blog-post', 'blog')
  assert.equal(takeBlogBrowseSnapshot()?.search, 'reading')
})
