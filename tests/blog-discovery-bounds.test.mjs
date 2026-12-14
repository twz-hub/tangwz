import * as blogCollections from '../src/lib/blog-collections.ts'
import { suggestLoadedBlogFilters } from '../src/lib/blog-search-suggestions.ts'
import * as blogArchive from '../src/lib/blog-archive.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const noop = () => {}
const source = readFileSync(new URL('../src/views/BlogListView.vue', import.meta.url), 'utf8')
const compiled = ts.transpileModule(compileScript(parse(source).descriptor, { id: 'discovery-bounds' }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const row = (slug, tags = 'Notes', summary = '') => ({ slug, title: slug, tags, summary, created_at: 1000 })
const rows = offset => Array.from({ length: 50 }, (_, index) => row(`essay-${offset + index}`))
function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
async function settle() {
  await vue.nextTick()
  await new Promise(resolve => setImmediate(resolve))
  await vue.nextTick()
}

function listHarness({ fetchPosts, initial = rows(0), restored = true, restoreOffset = initial.length, query = {} }) {
  const scope = vue.effectScope(), mounted = [], unmounted = [], listeners = new Map(), timers = new Map()
  const savedSlugs = vue.shallowRef(new Set())
  let timerId = 0
  const route = vue.reactive({ name: 'blog', path: '/blog', fullPath: '/blog', query, hash: '' })
  const router = {
    async replace({ query }) { route.query = query },
    resolve(path) { return { query: Object.fromEntries(new URL(path, 'https://test.invalid').searchParams) } },
  }
  const document = {
    addEventListener(type, fn) { listeners.set(type, fn) },
    removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type) },
  }
  const media = { matches: false, addEventListener: noop, removeEventListener: noop }
  const imports = {
    'vue-router': { useRoute: () => route, useRouter: () => router, onBeforeRouteLeave: noop },
    '@/composables/useSiteSettings': { useSiteSettings: () => vue.ref(null) },
    '@/composables/useSiteConfig': { useSiteConfig: () => ({}) },
    '@/composables/useProfileHome': { useProfileHome: () => ({ homePath: vue.computed(() => '/') }) },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null) },
    '@/composables/usePausableInterval': { usePausableInterval: noop },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs, sessionOnly: vue.ref(false), toggleBookmark: noop, removeBookmarks: noop }) },
    '@/composables/blogBrowseCache': {
      trackBlogBrowseNavigation: noop, clearBlogBrowseSnapshot: noop, saveBlogBrowseSnapshot: noop,
      takeBlogBrowseSnapshot: () => restored ? { listPath: '/blog', posts: initial, nextOffset: restoreOffset, hasMore: true } : undefined,
    },
    '@/config': { blogConfig: {}, coupleConfig: { names: ['A', 'B'] } },
    '@/lib/blog-collections': blogCollections,
    '@/lib/blog-collections-minimal': blogCollections,
    '@/lib/blog-collection-browser': blogCollections,
    '@/lib/blog-search-suggestions': { suggestLoadedBlogFilters },
    '@/lib/blog-archive': blogArchive,
    '@/lib/api': { fetchPosts },
  }
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, AbortController, Date, document, window: { matchMedia: () => media },
    setTimeout(fn) { timers.set(++timerId, fn); return timerId }, clearTimeout(id) { timers.delete(id) },
    require(id) {
      if (id === 'vue') return { ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn), onBeforeUnmount: fn => unmounted.push(fn) }
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), `Missing test dependency: ${id}`)
      return imports[id]
    },
  })
  const state = scope.run(() => module.exports.default.setup({}, { expose: noop }))
  let disposed = false
  return {
    state, route, savedSlugs, listeners, timers,
    mount() { for (const fn of mounted) fn() },
    submit() { state.submitSearch({ isComposing: false, keyCode: 13, preventDefault: noop }) },
    unmount() { if (disposed) return; disposed = true; for (const fn of unmounted) fn(); scope.stop() },
  }
}

test('search discovery stops after three summary pages and resumes only on an explicit load', async () => {
  const requests = []
  const h = listHarness({ fetchPosts: async (limit, offset, signal) => {
    requests.push({ limit, offset, signal })
    if (requests.length > 10) throw new Error('test safety stop: unbounded discovery')
    return { posts: rows(offset), hasMore: true }
  } })
  try {
    h.state.search.value = 'needle'
    h.submit()
    await settle()
    assert.deepEqual(requests.map(item => item.offset), [50, 100, 150])
    assert.ok(requests.every(item => item.limit === 50))
    assert.equal(h.state.posts.value.length, 200)
    assert.equal(h.state.filteredPosts.value.length, 0)
    assert.equal(h.state.moreResults.value, true)
    assert.equal(h.state.loadingMore.value, false)
    await settle()
    assert.equal(requests.length, 3, 'settling must not schedule another automatic batch')
    await h.state.loadMore()
    assert.deepEqual(requests.map(item => item.offset), [50, 100, 150, 200, 250, 300])
    assert.equal(h.state.posts.value.length, 350)
    assert.equal(h.state.moreResults.value, true)
  } finally { h.unmount() }
})

test('a fresh URL-filtered catalog loads one known page and waits for manual discovery', async () => {
  const offsets = []
  const h = listHarness({ restored: false, query: { q: 'needle' }, fetchPosts: async (_limit, offset) => {
    offsets.push(offset)
    if (offsets.length > 10) throw new Error('test safety stop: unbounded initial discovery')
    return { posts: rows(offset), hasMore: true }
  } })
  try {
    h.mount()
    await settle()
    assert.deepEqual(offsets, [0])
    assert.equal(h.state.posts.value.length, 50)
    assert.equal(h.state.loading.value, false)
    assert.equal(h.state.loadingMore.value, false)
    assert.equal(h.state.moreResults.value, true)
    await settle()
    assert.equal(offsets.length, 1)
  } finally { h.unmount() }
})

test('loaded-range search and exact tag filtering keep partial results when a later page fails and resume at the failed offset', async () => {
  const offsets = []
  let fail = true
  const h = listHarness({ initial: [row('initial', 'Notes', 'needle')], fetchPosts: async (_limit, offset) => {
    offsets.push(offset)
    if (offset === 1) return { posts: [row('loaded', 'Notes', 'needle'), row('wrong-tag', 'NoteBook', 'needle')], hasMore: true }
    if (fail) throw new Error('temporary service outage')
    return { posts: [row('last', ' Notes , Travel ', 'NEEDLE')], hasMore: false }
  } })
  try {
    h.state.search.value = 'needle'
    h.state.activeTag.value = 'Notes'
    h.submit()
    await settle()
    assert.deepEqual(offsets, [1, 3])
    assert.deepEqual(Array.from(h.state.filteredPosts.value, post => post.slug), ['initial', 'loaded'])
    assert.equal(h.state.posts.value.length, 3)
    assert.ok(h.state.loadMoreError.value)
    assert.equal(h.state.errorText.value, '')
    assert.equal(h.state.moreResults.value, true)
    await settle()
    assert.deepEqual(offsets, [1, 3], 'a failed scan must wait for explicit retry')
    fail = false
    await h.state.loadMore()
    assert.deepEqual(offsets, [1, 3, 3])
    assert.deepEqual(Array.from(h.state.filteredPosts.value, post => post.slug), ['initial', 'loaded', 'last'])
    assert.equal(h.state.loadMoreError.value, '')
    assert.equal(h.state.moreResults.value, false)
  } finally { h.unmount() }
})

test('a bounded batch deduplicates displayed summaries but advances using raw server row counts', async () => {
  const offsets = []
  const h = listHarness({ initial: [row('same')], fetchPosts: async (_limit, offset) => {
    offsets.push(offset)
    if (offset === 1) return { posts: [row('same'), row('second')], hasMore: true }
    return { posts: [row('third')], hasMore: false }
  } })
  try {
    h.state.search.value = 'essay'
    h.submit()
    await settle()
    assert.deepEqual(offsets, [1, 3])
    assert.deepEqual(Array.from(h.state.posts.value, post => post.slug), ['same', 'second', 'third'])
    assert.equal(h.state.loadMoreError.value, '')
  } finally { h.unmount() }
})

test('duplicate-only pagination stops honestly and allows retry without skipping the uncertain page', async () => {
  const offsets = []
  let duplicate = true
  const h = listHarness({ initial: [row('same')], fetchPosts: async (_limit, offset) => {
    offsets.push(offset)
    return { posts: [row(duplicate ? 'same' : 'new')], hasMore: duplicate }
  } })
  try {
    h.state.search.value = 'new'
    h.submit()
    await settle()
    assert.deepEqual(offsets, [1])
    assert.ok(h.state.loadMoreError.value)
    assert.equal(h.state.hasMore.value, true)
    assert.equal(h.state.filteredPosts.value.length, 0)
    duplicate = false
    await h.state.loadMore()
    assert.deepEqual(offsets, [1, 1])
    assert.deepEqual(Array.from(h.state.filteredPosts.value, post => post.slug), ['new'])
    assert.equal(h.state.moreResults.value, false)
  } finally { h.unmount() }
})

test('concurrent load actions share the active batch and unmount cancels it without appending late data', async () => {
  const pending = deferred(), requests = []
  const h = listHarness({ fetchPosts: (limit, offset, signal) => {
    requests.push({ limit, offset, signal })
    return pending.promise
  } })
  h.mount()
  h.state.search.value = 'needle'
  h.submit()
  await settle()
  await h.state.loadMore()
  assert.equal(requests.length, 1)
  const before = Array.from(h.state.posts.value, post => post.slug)
  assert.ok(h.timers.size > 0)
  h.unmount()
  assert.equal(requests[0].signal.aborted, true)
  assert.equal(h.timers.size, 0)
  assert.equal(h.listeners.size, 0)
  pending.resolve({ posts: rows(50), hasMore: true })
  await settle()
  assert.deepEqual(Array.from(h.state.posts.value, post => post.slug), before)
  assert.equal(requests.length, 1)
  assert.equal(h.state.loadMoreError.value, '')
})

test('a bookmark-set change starts one bounded batch without recursive continuation from missing-state updates', async () => {
  const offsets = []
  const h = listHarness({ fetchPosts: async (_limit, offset) => {
    offsets.push(offset)
    if (offsets.length > 10) throw new Error('test safety stop: recursive bookmark discovery')
    return { posts: rows(offset), hasMore: true }
  } })
  try {
    h.state.savedOnly.value = true
    await settle()
    assert.deepEqual(offsets, [])
    h.savedSlugs.value = new Set(['essay-10', 'essay-500'])
    await settle()
    assert.deepEqual(offsets, [50, 100, 150])
    assert.deepEqual(Array.from(h.state.filteredPosts.value, post => post.slug), ['essay-10'])
    assert.equal(h.state.moreResults.value, true)
    await settle()
    assert.equal(offsets.length, 3)
    h.savedSlugs.value = new Set(['essay-10', 'essay-215', 'essay-500'])
    await settle()
    assert.deepEqual(offsets, [50, 100, 150, 200, 250, 300])
    assert.deepEqual(Array.from(h.state.filteredPosts.value, post => post.slug), ['essay-10', 'essay-215'])
    assert.equal(h.state.moreResults.value, true)
    await settle()
    assert.equal(offsets.length, 6)
  } finally { h.unmount() }
})

test('the public offset ceiling stops discovery honestly without requesting beyond the supported range', async () => {
  const offsets = []
  const h = listHarness({ initial: [row('last-supported')], restoreOffset: 10_001, fetchPosts: async (_limit, offset) => {
    offsets.push(offset)
    return { posts: [row(`unexpected-${offset}`)], hasMore: true }
  } })
  try {
    h.state.search.value = 'nothing'
    h.submit()
    await settle()
    assert.deepEqual(offsets, [])
    assert.equal(h.state.moreResults.value, false)
    assert.match(h.state.discoveryScope.value, /已加载/)
    await h.state.loadMore()
    assert.deepEqual(offsets, [])
    assert.match(h.state.discoveryScope.value, /已加载/)
  } finally { h.unmount() }
})

test('a discovery batch stops immediately after the last supported offset even while hasMore stays true', async () => {
  const offsets = []
  const h = listHarness({ initial: [row('known')], restoreOffset: 10_000, fetchPosts: async (_limit, offset) => {
    offsets.push(offset)
    return { posts: rows(offset), hasMore: true }
  } })
  try {
    h.state.search.value = 'missing'
    h.submit()
    await settle()
    assert.deepEqual(offsets, [10_000])
    assert.equal(h.state.nextOffset.value, 10_050)
    assert.equal(h.state.moreResults.value, false)
    assert.equal(h.state.hasMore.value, true, 'unread rows must not look like a complete catalog')
    assert.match(h.state.discoveryScope.value, /已加载/)
    await h.state.loadMore()
    assert.deepEqual(offsets, [10_000])
  } finally { h.unmount() }
})

test('unmount cancels the initial catalog request and ignores a late error', async () => {
  const pending = deferred()
  let signal
  const h = listHarness({ restored: false, fetchPosts: (_limit, _offset, value) => { signal = value; return pending.promise } })
  h.mount()
  await settle()
  h.unmount()
  assert.equal(signal.aborted, true)
  pending.reject(new Error('aborted upstream request'))
  await settle()
  assert.equal(h.state.posts.value.length, 0)
  assert.equal(h.state.errorText.value, '')
})
