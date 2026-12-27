import * as blogCollections from '../src/lib/blog-collections-minimal.ts'
import * as blogRecommendations from '../src/lib/blog-recommendations.ts'
import { suggestLoadedBlogFilters } from '../src/lib/blog-search-suggestions.ts'
import { paragraphAnchorId } from '../src/lib/blog-paragraph-anchor.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import MarkdownIt from 'markdown-it'
import { applyMarkdownImageDimensions } from '../src/lib/markdown-image-size.ts'
import * as coupleCountdown from '../src/lib/coupleCountdown.ts'
import ts from 'typescript'
import * as vue from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

const scripts = new Map()
const noop = () => {}
const emptyBookmarks = () => ({ savedSlugs: vue.shallowRef(new Set()), sessionOnly: vue.ref(false), toggleBookmark: noop })
function setup(name, imports, globals = {}) {
  if (!scripts.has(name)) {
    const source = readFileSync(new URL(`../src/views/${name}.vue`, import.meta.url), 'utf8')
    const script = compileScript(parse(source).descriptor, { id: name }).content
    scripts.set(name, ts.transpileModule(script, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText)
  }
  const module = { exports: {} }
  vm.runInNewContext(scripts.get(name), {
    module, exports: module.exports, AbortController, Date, ...globals,
    require(id) {
      if (id === 'vue') return { ...vue, onMounted: noop, onUnmounted: noop, onBeforeUnmount: noop }
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), `Missing test dependency: ${id}`)
      return imports[id]
    },
  })
  return module.exports.default.setup({}, { expose: noop })
}

class ApiError extends Error {
  constructor(status) { super(); this.status = status }
}
async function article(fetchPost) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/blog/:slug', component: {} }] })
  await router.push('/blog/essay?source=feed')
  const route = { params: {}, path: '/blog/essay', get query() { return router.currentRoute.value.query }, get hash() { return router.currentRoute.value.hash } }
  const heading = { id: '十二月', isConnected: true, focus: noop }
  const document = { activeElement: null, body: {}, getElementById: id => id === heading.id ? heading : null }
  const metadata = []
  const state = setup('BlogPostView', {
    'vue-router': { useRoute: () => route, useRouter: () => router },
    'markdown-it/browser': MarkdownIt,
    'markdown-it': MarkdownIt,
    '@/lib/api': { ApiError, fetchPost },
    '@/lib/blog-recommendations': blogRecommendations,
    '@/lib/markdown-image-size': { applyMarkdownImageDimensions },
    '@/lib/blog-paragraph-anchor': { paragraphAnchorId },
    '@/lib/blog-reading-memory': { readReadingMemory: () => ({ record: null, sessionOnly: false }), writeReadingMemory: () => false },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: emptyBookmarks },
    '@/lib/site-metadata': { articleMetadata: () => 200, errorMetadata: (_path, code) => code },
    '@/lib/seo': { applyMetadata: code => metadata.push(code) },
  }, { document, window: { requestAnimationFrame: () => 1 } })
  route.params.slug = 'essay'
  return { state, router, document, heading, metadata }
}

test('following a Chinese article heading retains query parameters and yields a directly shareable fragment', async () => {
  const { state, router, heading } = await article(noop)
  state.markdownRef.value = { contains: value => value === heading, querySelectorAll: () => [] }
  let prevented = false
  await state.onHeadingLink({ button: 0, preventDefault() { prevented = true },
    target: { closest: () => ({ getAttribute: () => `#${encodeURIComponent(heading.id)}` }) } })
  assert.equal(prevented, true)
  const url = new URL(router.currentRoute.value.fullPath, 'https://test.invalid')
  assert.equal(url.searchParams.get('source'), 'feed')
  assert.equal(decodeURIComponent(url.hash.slice(1)), heading.id)
  assert.equal(router.resolve(url.pathname + url.search + url.hash).hash, `#${heading.id}`)
})

test('a failed article can be retried once in place; a missing article cannot', async () => {
  let calls = 0, complete
  const { state, metadata } = await article(() => {
    calls++
    if (calls === 1) throw new ApiError(503)
    if (calls === 2) return new Promise(resolve => { complete = resolve })
    throw new ApiError(404)
  })
  await state.loadPost('essay')
  assert.equal(state.canRetry.value, true)
  const retry = state.retryPost()
  await state.retryPost()
  assert.equal(calls, 2)
  complete({ post: { title: '回来了', content_md: '正文' }, previous: null, next: null })
  await retry
  assert.equal(state.post.value.title, '回来了')
  assert.equal(state.errorText.value, '')
  await state.loadPost('essay')
  await state.retryPost()
  assert.equal(calls, 3)
  assert.equal(state.canRetry.value, false)
  assert.deepEqual(metadata, [503, 200, 404])
})

function listState({ initial, fetchPosts, profile = vue.ref(null), bookmarks = emptyBookmarks(), restored = true, path = '/blog' }) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ name: 'blog', path: '/blog', component: {} }] })
  const route = router.resolve(path)
  return setup('BlogListView', {
    'vue-router': { useRouter: () => router, useRoute: () => route, onBeforeRouteLeave: noop },
    '@/composables/useSiteSettings': { useSiteSettings: () => vue.ref(null) },
    '@/composables/useSiteConfig': { useSiteConfig: () => ({}) },
    '@/composables/useProfileHome': { useProfileHome: () => ({ homePath: vue.computed(() => '/') }) },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => profile },
    '@/composables/usePausableInterval': { usePausableInterval: noop },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => bookmarks },
    '@/composables/blogBrowseCache': { trackBlogBrowseNavigation: noop, takeBlogBrowseSnapshot: () => restored ? ({ listPath: '/blog', posts: initial, nextOffset: initial.length, hasMore: true }) : undefined },
    '@/config': { blogConfig: {}, coupleConfig: { names: ['A', 'B'] } },
    '@/lib/blog-collections-minimal': blogCollections,
    '@/lib/blog-search-suggestions': { suggestLoadedBlogFilters },
    '@/lib/api': { fetchPosts },
  }, { setTimeout: () => 1, clearTimeout: noop })
}

function coupleState({ coupleListMomentsPaged = async () => [], coupleConfig = { names: ['A', 'B'], anniversary: '2024-01-01', quotes: [] }, document = { activeElement: null }, globals = {} } = {}) {
  return setup('CoupleView', {
    '@/config': { coupleConfig },
    '@/composables/useSiteSettings': { useSiteSettings: () => vue.ref(null) },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null) },
    '@/composables/usePausableInterval': { usePausableInterval: noop },
    '@/lib/api': { coupleListMomentsPaged, fetchCoupleDates: async () => [] },
    '@/lib/coupleCountdown': coupleCountdown,
  }, {
    window: { matchMedia: () => ({ matches: true }), clearTimeout: noop },
    document,
    cancelAnimationFrame: noop,
    requestAnimationFrame: () => 1,
    ...globals,
  })
}

test('repeated blog filters are ignored instead of arbitrarily applying their first value', () => {
  const state = listState({ initial: [], path: '/blog?q=one&q=two&saved=1&saved=0&sort=oldest&sort=oldest&tag=Notes' })
  assert.equal(state.search.value, '')
  assert.equal(state.savedOnly.value, false)
  assert.equal(state.searchOrder.value, 'loaded')
  assert.equal(state.activeTag.value, 'Notes')
})

test('blog search covers later pages, keeps tags exact and follows the saved author profile', async () => {
  const profile = vue.ref({ name1: '第一位', name2: '第二位' })
  const makePost = (slug, title, tags, summary = '') => ({ slug, title, tags, summary })
  const initial = makePost('one', 'One', 'NoteBook')
  const offsets = []
  const state = listState({ initial: [initial], profile, fetchPosts: async (_limit, offset) => {
      offsets.push(offset)
      return { posts: [initial, makePost('two', 'TWO', ' Notes , Music ', 'needle')], hasMore: false }
    } })
  state.search.value = 'NEEDLE'
  state.activeTag.value = 'Notes'
  await vue.nextTick()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(offsets, [1])
  assert.deepEqual(Array.from(state.filteredPosts.value, post => post.slug), ['two'])
  state.activeTag.value = 'Note'
  assert.equal(state.filteredPosts.value.length, 0)
  state.activeTag.value = ''; state.search.value = 'oNe'
  assert.deepEqual(Array.from(state.filteredPosts.value, post => post.slug), ['one'])
  assert.equal(state.authorName('lixq'), '第二位')
  profile.value.name2 = ''
  assert.equal(state.authorName('lixq'), 'B')
})

test('saved search pages in bounded batches and stops as soon as every bookmark is present', async () => {
  const offsets = []
  const bookmarks = emptyBookmarks()
  const rows = (offset) => Array.from({ length: 50 }, (_, i) => ({
    slug: `essay-${offset + i}`, title: `Essay ${offset + i}`, tags: '', summary: '',
  }))
  const state = listState({ initial: rows(0), bookmarks, fetchPosts: async (_, offset) => {
    offsets.push(offset)
    return { posts: rows(offset), hasMore: offset < 300 }
  } })
  state.savedOnly.value = true
  await vue.nextTick()
  assert.deepEqual(offsets, [])
  bookmarks.savedSlugs.value = new Set(['essay-10', 'essay-215'])
  await vue.nextTick()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(offsets, [50, 100, 150])
  assert.deepEqual(Array.from(state.filteredPosts.value, post => post.slug), ['essay-10'])
  await state.loadMore()
  assert.deepEqual(offsets, [50, 100, 150, 200])
  assert.deepEqual(Array.from(state.filteredPosts.value, post => post.slug), ['essay-10', 'essay-215'])
  assert.equal(state.moreResults.value, false)
})

test('bookmark cleanup waits for successful complete pagination and preserves articles outside search results', async () => {
  const row = slug => ({ slug, title: slug, tags: 'notes', summary: '' })
  const savedSlugs = vue.shallowRef(new Set(['first', 'later', 'gone']))
  const removed = [], offsets = []
  const bookmarks = { ...emptyBookmarks(), savedSlugs, removeBookmarks(slugs) {
    removed.push(...slugs)
    savedSlugs.value = new Set([...savedSlugs.value].filter(slug => !slugs.includes(slug)))
  } }
  let attempt = 0
  const state = listState({ initial: [row('first')], bookmarks, fetchPosts: async (_, offset) => {
    offsets.push(offset)
    return ++attempt === 1 ? { posts: [row('first')], hasMore: true } : { posts: [row('later')], hasMore: false }
  } })
  state.savedOnly.value = true
  await vue.nextTick()
  await new Promise(resolve => setImmediate(resolve))
  assert.ok(state.loadMoreError.value)
  await state.clearUnavailableBookmarks()
  assert.deepEqual(removed, [])
  state.search.value = 'first'
  await state.loadMore()
  await vue.nextTick()
  assert.deepEqual(offsets, [1, 1])
  assert.deepEqual(Array.from(state.filteredPosts.value, post => post.slug), ['first'])
  await state.clearUnavailableBookmarks()
  assert.deepEqual(removed, [])
  state.search.value = ''
  state.activeTag.value = 'no-match'
  await state.clearUnavailableBookmarks()
  assert.deepEqual(removed, [])
  state.activeTag.value = ''
  let focused = false
  state.savedToggle.value = { focus: () => { focused = true } }
  await state.clearUnavailableBookmarks()
  assert.deepEqual(removed, ['gone'])
  assert.deepEqual([...savedSlugs.value], ['first', 'later'])
  assert.equal(focused, true)
})

test('bookmark cleanup cannot run before the first catalog load or after its failure', async () => {
  const savedSlugs = vue.shallowRef(new Set(['published', 'gone']))
  const removed = []
  const bookmarks = { ...emptyBookmarks(), savedSlugs, removeBookmarks(slugs) {
    removed.push(...slugs)
    savedSlugs.value = new Set([...savedSlugs.value].filter(slug => !slugs.includes(slug)))
  } }
  let unavailable = true
  const state = listState({ initial: [], restored: false, bookmarks, fetchPosts: async () => {
    if (unavailable) throw new Error('temporary API failure')
    return { posts: [{ slug: 'published', title: 'Published', tags: '', summary: '' }], hasMore: false }
  } })
  state.savedOnly.value = true
  await state.clearUnavailableBookmarks()
  assert.deepEqual(removed, [])
  await state.loadInitial()
  assert.ok(state.errorText.value)
  await state.clearUnavailableBookmarks()
  assert.deepEqual(removed, [])

  unavailable = false
  await state.loadInitial()
  await state.clearUnavailableBookmarks()
  assert.deepEqual(removed, ['gone'])
  assert.deepEqual([...savedSlugs.value], ['published'])
})

test('hub and couple countdowns use the configured date when the saved anniversary is impossible', () => {
  const today = new Date(2027, 0, 1, 0, 0, 1)
  const coupleConfig = { names: ['A', 'B'], anniversary: '2026-12-31', quotes: [] }
  const profile = vue.ref({ anniversary: '2026-02-30' })
  const hub = setup('HubView', {
    '@/config': { coupleConfig, tangwzConfig: {}, lixqConfig: {} },
    '@/composables/useSiteSettings': { useSiteSettings: () => vue.ref(null) },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => profile },
    '@/composables/useCalendarToday': { useCalendarToday: () => vue.ref(today) },
    '@/lib/coupleCountdown': coupleCountdown,
  })
  const couple = coupleState({ coupleConfig })
  couple.now.value = today
  couple.profile.value = profile.value
  assert.equal(hub.daysTogether.value, 2)
  assert.equal(couple.daysTogether.value, 2)
  profile.value.anniversary = '2026-12-30'
  assert.equal(hub.daysTogether.value, 3)
  assert.equal(couple.daysTogether.value, 3)
})

test('couple counts and quotes follow local calendar days through DST and skip animation under reduced motion', () => {
  const previousTZ = process.env.TZ
  process.env.TZ = 'America/New_York'
  try {
    let frames = 0
    const state = coupleState({
      coupleConfig: { names: ['A', 'B'], anniversary: '2024-01-01', quotes: ['a', 'b', 'c'] },
      globals: { requestAnimationFrame: () => ++frames },
    })
    state.now.value = new Date(2024, 2, 11, 0, 1)
    assert.equal(state.daysTogether.value, 71)
    assert.equal(state.todayQuote.value, 'c')
    state.now.value = new Date(2024, 2, 11, 23, 59)
    assert.equal(state.todayQuote.value, 'c')
    state.now.value = new Date(2024, 2, 12, 0, 0)
    assert.equal(state.daysTogether.value, 72)
    assert.equal(state.todayQuote.value, 'a')
    state.animateDaysTo(state.daysTogether.value)
    assert.equal(state.animatedDays.value, 72)
    assert.equal(frames, 0)
  } finally {
    if (previousTZ === undefined) delete process.env.TZ
    else process.env.TZ = previousTZ
  }
})

test('couple empty states distinguish author filters, photo filters, and unloaded pages', () => {
  const state = coupleState()
  state.moments.value = [{ id: 1, author: 'tangwz', content: '散步', images: [], created_at: 1700000000000 }]
  state.photosOnly.value = true
  assert.equal(state.momentEmptyText.value, '还没有带照片的动态。')
  state.hasMore.value = true
  assert.equal(state.momentEmptyText.value, '已加载的动态里还没有照片。')
  state.photosOnly.value = false
  state.hasMore.value = false
  state.authorFilter.value = 'lixq'
  assert.deepEqual(state.visibleMoments.value, [])
  assert.equal(state.momentEmptyText.value, '还没有B的动态。')
  state.hasMore.value = true
  assert.equal(state.momentEmptyText.value, '已加载的动态里还没有B的动态。')
  state.photosOnly.value = true
  assert.equal(state.momentEmptyText.value, '已加载的动态里还没有B发布的照片动态。')
  state.authorFilter.value = 'tangwz'
  assert.equal(state.momentEmptyText.value, '已加载的动态里还没有A发布的照片动态。')
})

test('only keyboard pagination focuses the first newly loaded ordinary moment row', async () => {
  for (const detail of [0, 1]) {
    const trigger = {}
    const document = { activeElement: trigger }
    const older = [2, 1].map(id => ({ id, author: 'lixq', content: '较早动态', images: [] }))
    const state = coupleState({ coupleListMomentsPaged: async () => older, document })
    state.moments.value = [{ id: 3, author: 'lixq', content: '已有动态', images: [] }]
    state.hasMore.value = true
    const row = { focus() { document.activeElement = row } }
    state.momentList.value = { querySelector: selector => selector === '[data-moment-id="2"]' ? row : null }

    await state.loadMoreMoments({ currentTarget: trigger, detail })

    assert.equal(state.momentPageError.value, false)
    assert.equal(document.activeElement, detail === 0 ? row : trigger)
  }
})

test('moment row focus outranks the global negative-tabindex reset and photo rings sit outside images', () => {
  const source = readFileSync(new URL('../src/views/CoupleView.vue', import.meta.url), 'utf8')
  const { template, styles } = parse(source).descriptor
  assert.match(template.content, /<li\b[^>]*:data-moment-id="moment.id"[^>]*tabindex="-1"[^>]*class="moment\b/)
  assert.match(styles[0].content, /\.moment\[tabindex='-1'\]:focus-visible,\s*\.moment-images button:focus-visible\s*\{\s*outline:\s*2px solid #fff;\s*outline-offset:\s*1px;/)
})

test('keyboard pagination focuses the first newly loaded row matching both active couple filters', async () => {
  const document = { activeElement: null }
  const older = [
    { id: 20, author: 'lixq', content: '另一位的照片', images: ['/lixq.webp'], created_at: 1700000000000 },
    { id: 19, author: 'tangwz', content: '沒有照片', images: [], created_at: 1699999999000 },
    { id: 18, author: 'Tangwz', content: '目前的照片', images: ['/tangwz.webp'], created_at: 1699999998000 },
  ]
  const state = coupleState({ coupleListMomentsPaged: async () => older, document })
  state.moments.value = Array.from({ length: 20 }, (_, index) => ({
    id: 40 - index, author: 'tangwz', content: `已有动态 ${index}`, images: [], created_at: 1700000000000 - index,
  }))
  state.hasMore.value = true
  state.authorFilter.value = 'tangwz'
  state.photosOnly.value = true
  const trigger = {}
  const button = { focusCount: 0, focus() { this.focusCount++ } }
  const row = { querySelector: () => button }
  let selector = ''
  state.momentList.value = { querySelector: value => { selector = value; return row } }
  document.activeElement = trigger

  await state.loadMoreMoments({ currentTarget: trigger, detail: 0 })

  assert.equal(selector, '[data-moment-id="18"]')
  assert.equal(button.focusCount, 1)
})

test('keyboard pagination does not steal focus after the visitor moves during the request', async () => {
  const document = { activeElement: null }
  let complete
  const pending = new Promise(resolve => { complete = resolve })
  const state = coupleState({ coupleListMomentsPaged: () => pending, document })
  state.moments.value = Array.from({ length: 20 }, (_, index) => ({
    id: 40 - index, author: 'tangwz', content: `已有动态 ${index}`, images: [], created_at: 1700000000000 - index,
  }))
  state.hasMore.value = true
  const trigger = {}
  const visitorFocus = {}
  let focusCount = 0
  state.momentList.value = { querySelector: () => ({ focus() { focusCount++ } }) }
  document.activeElement = trigger

  const request = state.loadMoreMoments({ currentTarget: trigger, detail: 0 })
  document.activeElement = visitorFocus
  complete([{ id: 20, author: 'tangwz', content: '较早动态', images: [], created_at: 1600000000000 }])
  await request

  assert.equal(document.activeElement, visitorFocus)
  assert.equal(focusCount, 0)
})

test('keyboard pagination returns to a selected filter when the final page adds no matching moments', async () => {
  const document = { activeElement: null }
  const state = coupleState({ coupleListMomentsPaged: async () => [], document })
  state.moments.value = Array.from({ length: 20 }, (_, index) => ({
    id: 40 - index, author: 'tangwz', content: `已有动态 ${index}`, images: [], created_at: 1700000000000 - index,
  }))
  state.hasMore.value = true
  state.authorFilter.value = 'tangwz'
  state.photosOnly.value = true
  const trigger = {}
  let focusCount = 0
  let selector = ''
  state.momentList.value = { querySelector: () => null }
  state.momentFilter.value = { querySelector: value => {
    selector = value
    return { focus() { focusCount++ } }
  } }
  document.activeElement = trigger

  await state.loadMoreMoments({ currentTarget: trigger, detail: 0 })

  assert.equal(selector, '[aria-pressed="true"]')
  assert.equal(focusCount, 1)
  assert.equal(state.hasMore.value, false)
})
