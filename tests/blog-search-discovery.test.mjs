import * as blogCollections from '../src/lib/blog-collections-minimal.ts'
import { suggestLoadedBlogFilters } from '../src/lib/blog-search-suggestions.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const noop = () => {}
const source = readFileSync(new URL('../src/views/BlogListView.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor
const script = compileScript(descriptor, { id: 'search-discovery' })
const compiled = ts.transpileModule(script.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const row = (slug, tags = 'Notes', summary = '') => ({ slug, title: slug, tags, summary, created_at: 1000 })
const rows = offset => Array.from({ length: 50 }, (_, index) => row(`essay-${offset + index}`))
async function settle() {
  await vue.nextTick()
  await new Promise(resolve => setImmediate(resolve))
  await vue.nextTick()
}
function harness({ initial = rows(0), restored = true, query = {}, restoreOffset = initial.length,
  fetchPosts = async (_limit, offset) => ({ posts: rows(offset), hasMore: true }) } = {}) {
  const scope = vue.effectScope(), mounted = [], unmounted = [], timers = new Map(), calls = [], snapshots = []
  let timerId = 0, leave
  const savedSlugs = vue.shallowRef(new Set())
  const route = vue.reactive({ name: 'blog', path: '/blog', fullPath: '/blog', query, hash: '#keep' })
  const router = {
    async replace({ query, hash }) { route.query = query; route.hash = hash },
    resolve(path) { return { query: Object.fromEntries(new URL(path, 'https://test.invalid').searchParams) } },
  }
  const imports = {
    'vue-router': { useRoute: () => route, useRouter: () => router, onBeforeRouteLeave: fn => { leave = fn } },
    '@/composables/useSiteSettings': { useSiteSettings: () => vue.ref(null) },
    '@/composables/useSiteConfig': { useSiteConfig: () => ({}) },
    '@/composables/useProfileHome': { useProfileHome: () => ({ homePath: vue.computed(() => '/') }) },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null) },
    '@/composables/usePausableInterval': { usePausableInterval: noop },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs, sessionOnly: vue.ref(false), toggleBookmark: noop,
      removeBookmarks(slugs) { savedSlugs.value = new Set([...savedSlugs.value].filter(slug => !slugs.includes(slug))) } }) },
    '@/composables/blogBrowseCache': {
      trackBlogBrowseNavigation: noop, clearBlogBrowseSnapshot: noop, saveBlogBrowseSnapshot: snapshot => snapshots.push(snapshot),
      takeBlogBrowseSnapshot: () => restored ? { listPath: '/blog', posts: initial, nextOffset: restoreOffset, hasMore: true } : undefined,
    },
    '@/config': { blogConfig: {}, coupleConfig: { names: ['A', 'B'] } },
    '@/lib/blog-collections-minimal': blogCollections,
    '@/lib/blog-search-suggestions': { suggestLoadedBlogFilters },
    '@/lib/api': { fetchPosts: (limit, offset, signal) => { calls.push({ limit, offset, signal }); return fetchPosts(limit, offset, signal) } },
  }
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, AbortController, Date,
    setTimeout(fn) { timers.set(++timerId, fn); return timerId }, clearTimeout(id) { timers.delete(id) },
    require(id) {
      if (id === 'vue') return { ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) }
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), `Missing test dependency: ${id}`)
      return imports[id]
    },
  })
  const state = scope.run(() => module.exports.default.setup({}, { expose: noop }))
  return {
    state, calls, savedSlugs, route, snapshots,
    mount() { for (const fn of mounted) fn() },
    leave() { leave({ name: 'blog-post' }, route) },
    unmount() { for (const fn of unmounted) fn(); scope.stop() },
    async submit(extra = {}) { state.submitSearch({ isComposing: false, keyCode: 13, preventDefault: noop, ...extra }); await settle() },
  }
}
const values = value => Array.from(value)

test('loaded filter suggestions prioritize match quality across facets, then tag and loaded-count ties', () => {
  const suggestions = suggestLoadedBlogFilters(' garden ', false, [
    { name: 'Kitchen garden', count: 8 },
    { name: 'Garden', count: 1 },
    { name: 'Gardening notes', count: 2 },
    { name: 'Garden design', count: 5 },
  ], [
    { key: 'series:Garden notes', name: 'Garden notes', tag: '系列:Garden notes', kindLabel: '系列', count: 20 },
  ], 5)
  assert.deepEqual(suggestions, [
    { kind: 'tag', label: 'Garden', value: 'Garden', count: 1 },
    { kind: 'tag', label: 'Garden design', value: 'Garden design', count: 5 },
    { kind: 'tag', label: 'Gardening notes', value: 'Gardening notes', count: 2 },
    { kind: 'collection', label: '系列 · Garden notes', value: '系列:Garden notes', count: 20 },
    { kind: 'tag', label: 'Kitchen garden', value: 'Kitchen garden', count: 8 },
  ])
})

test('exact collection suggestions survive the shared limit ahead of looser tag matches', () => {
  const tags = Array.from({ length: 6 }, (_, index) => ({ name: `My garden ${index}`, count: 100 - index }))
  const collections = [
    { key: 'series:Garden', name: 'Garden', tag: '系列:Garden', kindLabel: '系列', count: 1 },
    { key: 'column:Garden notes', name: 'Garden notes', tag: '专栏:Garden notes', kindLabel: '专栏', count: 2 },
  ]
  const suggestions = suggestLoadedBlogFilters(' GARDEN ', false, tags, collections)
  assert.equal(suggestions.length, 5)
  assert.deepEqual(suggestions.map(item => item.value), [
    '系列:Garden', '专栏:Garden notes', 'My garden 0', 'My garden 1', 'My garden 2',
  ])
  assert.deepEqual(suggestLoadedBlogFilters('garden', false, tags, collections, 1), [suggestions[0]])
  assert.deepEqual(suggestLoadedBlogFilters('garden', true, tags, collections), [])
  assert.deepEqual(suggestLoadedBlogFilters('garden', false, tags, collections, 0), [])
  assert.deepEqual(suggestLoadedBlogFilters('missing', false, tags, collections), [])
})

test('saved-only suggestions count only loaded bookmarks and never offer unsaved matches', async () => {
  const h = harness({ initial: [
    row('one', 'Garden,系列:Garden'),
    row('two', 'Garden,系列:Garden,专栏:Garden notes'),
  ] })
  try {
    const s = h.state
    s.hasMore.value = false
    s.savedOnly.value = true
    s.search.value = 'garden'
    s.activeTag.value = 'Other'
    await settle()
    assert.equal(s.searchSuggestions.value.length, 0)
    h.savedSlugs.value = new Set(['one'])
    await settle()
    assert.deepEqual(values(s.searchSuggestions.value).map(item => [item.kind, item.value, item.count]), [
      ['tag', 'Garden', 1], ['tag', '系列:Garden', 1],
    ])
    assert.equal(s.allTags.value.find(item => item.name === 'Garden').count, 2)
    s.selectSearchSuggestion(s.searchSuggestions.value[1])
    await settle()
    assert.equal(s.savedOnly.value, true)
    assert.deepEqual(values(s.filteredPosts.value).map(item => item.slug), ['one'])
    assert.equal(h.calls.length, 0)
  } finally { h.unmount() }
})

test('compiled empty-result suggestions rank loaded exact series first without fetching or changing filters', async () => {
  const h = harness({ initial: [
    row('one', 'Garden design,系列:Garden'),
    row('two', 'Kitchen garden,专栏:Garden notes'),
  ] })
  try {
    h.state.hasMore.value = false
    h.state.search.value = 'garden'
    h.state.activeTag.value = 'Unloaded tag'
    await settle()
    assert.equal(h.state.filteredPosts.value.length, 0)
    const suggestions = h.state.searchSuggestions.value
    assert.ok(suggestions.every(item => item.kind === 'tag'))
    assert.ok(suggestions.some(item => item.value === 'Garden design'))
    assert.equal(h.state.search.value, 'garden')
    assert.equal(h.state.activeTag.value, 'Unloaded tag')
    assert.equal(h.calls.length, 0)
    h.state.activeTag.value = ''
    await settle()
    assert.equal(h.state.filteredPosts.value.length, 2)
    assert.equal(h.state.searchSuggestions.value.length, 0)
    assert.equal(h.calls.length, 0)
  } finally { h.unmount() }
})

test('loaded suggestions use the same locale-independent case folding as search and deduplication', t => {
  const localeLower = String.prototype.toLocaleLowerCase
  t.mock.method(String.prototype, 'toLocaleLowerCase', function () { return localeLower.call(this, 'tr') })
  assert.equal('INDEX'.toLocaleLowerCase(), 'ındex')
  const tags = [{ name: 'INDEX', count: 1 }, { name: 'index', count: 9 }]
  const collections = [{ key: 'series:INDEX', name: 'INDEX', tag: '系列:INDEX', kindLabel: '系列', count: 2 }]
  const expected = [
    { kind: 'tag', label: 'INDEX', value: 'INDEX', count: 1 },
    { kind: 'collection', label: '系列 · INDEX', value: '系列:INDEX', count: 2 },
  ]
  assert.deepEqual(suggestLoadedBlogFilters(' index ', false, tags, collections), expected)
  assert.deepEqual(suggestLoadedBlogFilters(' INDEX ', false, tags, collections), expected)
  assert.deepEqual(suggestLoadedBlogFilters('index', false, tags, collections, 1), [expected[0]])
  assert.deepEqual(suggestLoadedBlogFilters('index', true, tags, collections), [])
})

test('suggestions fold Greek final sigma consistently for matching, ranking and tag deduplication', () => {
  const tags = [
    { name: 'ΟΣ', count: 2 },
    { name: 'οσ', count: 9 },
    { name: 'σ notes', count: 4 },
    { name: 'A σ', count: 8 },
  ]
  const collections = [{ key: 'series:ΟΣ', name: 'ΟΣ', tag: '系列:ΟΣ', kindLabel: '系列', count: 3 }]
  const expected = [
    { kind: 'tag', label: 'ΟΣ', value: 'ΟΣ', count: 2 },
    { kind: 'collection', label: '系列 · ΟΣ', value: '系列:ΟΣ', count: 3 },
  ]
  for (const query of ['οσ', 'ος', 'ΟΣ']) {
    assert.deepEqual(suggestLoadedBlogFilters(query, false, tags, collections), expected)
  }
  for (const query of ['σ', 'ς', 'Σ']) {
    assert.deepEqual(suggestLoadedBlogFilters(query, false, tags, collections).map(item => item.value), [
      'σ notes', 'A σ', 'ΟΣ', '系列:ΟΣ',
    ])
  }
})

test('locale-independent suggestions agree with compiled loaded search without requests or filter changes', async t => {
  const localeLower = String.prototype.toLocaleLowerCase
  t.mock.method(String.prototype, 'toLocaleLowerCase', function () { return localeLower.call(this, 'tr') })
  const h = harness({ initial: [row('one', 'INDEX,系列:INDEX')] })
  try {
    h.state.hasMore.value = false
    h.state.search.value = 'index'
    h.state.activeTag.value = 'Unloaded tag'
    await settle()
    assert.equal(h.state.filteredPosts.value.length, 0)
    assert.deepEqual(values(h.state.searchSuggestions.value).map(item => item.value), ['INDEX', '系列:INDEX'])
    assert.equal(h.state.search.value, 'index')
    assert.equal(h.state.activeTag.value, 'Unloaded tag')
    assert.equal(h.state.savedOnly.value, false)
    assert.equal(h.calls.length, 0)
    h.state.activeTag.value = ''
    await settle()
    assert.equal(h.state.filteredPosts.value.length, 1)
    assert.equal(h.state.searchSuggestions.value.length, 0)
    assert.equal(h.calls.length, 0)
  } finally { h.unmount() }
})

test('search typing stays local; Enter starts only an explicit bounded discovery', async () => {
  const h = harness()
  try {
    h.mount()
    await settle()
    assert.equal(h.calls.length, 0)
    for (const text of ['n', 'ne', 'needle']) { h.state.search.value = text; await settle() }
    assert.equal(h.calls.length, 0)
    await h.submit()
    assert.deepEqual(h.calls.map(call => call.offset), [50, 100, 150])
    assert.ok(h.calls.every(call => call.limit === 50))
    assert.equal(h.route.query.q, 'needle')
    assert.equal(h.route.hash, '#keep')
    await settle()
    assert.equal(h.calls.length, 3)
    await h.state.loadMore()
    assert.deepEqual(h.calls.map(call => call.offset), [50, 100, 150, 200, 250, 300])
  } finally { h.unmount() }
})

test('IME Enter and whitespace do not start discovery', async () => {
  const h = harness()
  try {
    h.mount()
    h.state.search.value = '输入中'
    await h.submit({ isComposing: true })
    await h.submit({ keyCode: 229 })
    h.state.search.value = '  '
    await h.submit()
    assert.equal(h.calls.length, 0)
  } finally { h.unmount() }
})

test('fresh filtered entry loads one page, ordinary continuation loads one, explicit discovery loads at most three', async () => {
  const h = harness({ restored: false, query: { q: 'essay', tag: 'Notes', source: 'keep' } })
  try {
    h.mount(); await settle()
    assert.deepEqual(h.calls.map(call => call.offset), [0])
    h.state.resetFilters(); await settle()
    assert.equal(h.calls.length, 1)
    await h.state.loadMore()
    assert.deepEqual(h.calls.map(call => call.offset), [0, 50])
    h.state.search.value = 'missing'; await h.submit()
    assert.deepEqual(h.calls.map(call => call.offset), [0, 50, 100, 150, 200])
    assert.equal(h.route.query.source, 'keep')
    h.state.clearSearch(); await settle()
    assert.equal(h.calls.length, 5)
  } finally { h.unmount() }
})

for (const query of [{ tag: 'Notes' }, { collection: '系列:旅行' }, { saved: '1' }]) {
  test(`restoring ${Object.keys(query)[0]} from history only filters loaded summaries until explicit discovery`, async () => {
    const catalog = harness({ initial: [row('trip', 'Notes,系列:旅行'), row('other', 'Diary')] })
    try {
      catalog.mount()
      catalog.savedSlugs.value = new Set(['trip', 'not-loaded'])
      await settle()
      catalog.route.query = { ...query, source: 'keep' }
      await settle()
      assert.deepEqual(catalog.calls.map(call => call.offset), [])
      assert.deepEqual(Array.from(catalog.state.filteredPosts.value, post => post.slug), ['trip'])
      assert.equal(catalog.route.query.source, 'keep')
      assert.equal(catalog.route.hash, '#keep')
      await catalog.state.loadMore()
      assert.deepEqual(catalog.calls.map(call => call.offset), [2, 52, 102])
    } finally { catalog.unmount() }
  })
}

for (const [filter, value] of [['tag', 'Notes'], ['collection', '系列:旅行'], ['saved', true]]) {
  test(`actively selecting ${filter} still starts bounded discovery`, async () => {
    const catalog = harness({ initial: [row('trip', 'Notes,系列:旅行'), row('other', 'Diary')] })
    try {
      catalog.mount()
      catalog.savedSlugs.value = new Set(['not-loaded'])
      await settle()
      if (filter === 'tag') catalog.state.activeTag.value = value
      else if (filter === 'collection') catalog.state.selectedCollection.value = value
      else catalog.state.savedOnly.value = value
      await settle()
      assert.deepEqual(catalog.calls.map(call => call.offset), [2, 52, 102])
    } finally { catalog.unmount() }
  })
}

test('tag counts use loaded unique-per-article tags and reset never requests despite missing bookmarks', async () => {
  const h = harness({ initial: [row('one', ' Notes, Notes ,Travel'), row('two', 'Notes'), row('three', '')] })
  try {
    h.mount()
    assert.deepEqual(values(h.state.allTags.value).map(tag => ({ ...tag })), [{ name: 'Notes', count: 2 }, { name: 'Travel', count: 1 }])
    h.savedSlugs.value = new Set(['not-loaded'])
    h.state.savedOnly.value = true
    await settle()
    const before = h.calls.length
    h.state.search.value = 'missing'
    h.state.activeTag.value = 'Travel'
    h.state.resetFilters()
    await settle()
    assert.equal(h.calls.length, before)
    assert.equal(h.state.search.value, '')
    assert.equal(h.state.activeTag.value, '')
    assert.equal(h.state.savedOnly.value, false)
  } finally { h.unmount() }
})

test('explicit discovery keeps partial results and retries the failed raw offset', async () => {
  let fail = true
  const h = harness({ initial: [row('initial', 'Notes', 'needle')], fetchPosts: async (_limit, offset) => {
    if (offset === 1) return { posts: [row('initial'), row('second', 'Notes', 'needle')], hasMore: true }
    if (fail) throw Error('temporary')
    return { posts: [row('last', 'Notes', 'needle')], hasMore: false }
  } })
  try {
    h.mount(); h.state.search.value = 'needle'; await h.submit()
    assert.deepEqual(h.calls.map(call => call.offset), [1, 3])
    assert.deepEqual(values(h.state.filteredPosts.value).map(post => post.slug), ['initial', 'second'])
    assert.ok(h.state.loadMoreError.value)
    await settle(); assert.equal(h.calls.length, 2)
    fail = false; await h.state.loadMore()
    assert.deepEqual(h.calls.map(call => call.offset), [1, 3, 3])
    assert.equal(h.state.hasMore.value, false)
    assert.equal(h.state.loadMoreError.value, '')
    h.leave()
    assert.equal(h.snapshots[0].search, 'needle')
    assert.equal(h.snapshots[0].nextOffset, 4)
  } finally { h.unmount() }
})

test('duplicate pages stop at the uncertain offset; empty guidance never bypasses pagination ceiling', async () => {
  const h = harness({ initial: [row('same')], fetchPosts: async () => ({ posts: [row('same')], hasMore: true }) })
  try {
    h.mount(); h.state.search.value = 'missing'; await h.submit()
    assert.deepEqual(h.calls.map(call => call.offset), [1])
    assert.equal(h.state.nextOffset.value, 1)
    assert.ok(h.state.loadMoreError.value)
    h.state.nextOffset.value = 10_001
    await h.state.loadMore()
    assert.equal(h.calls.length, 1)
    assert.match(h.state.discoveryScope.value, /已加载/)
    assert.equal(h.state.moreResults.value, false)
  } finally { h.unmount() }
})

test('overlapping Enter actions share the active batch and disposal ignores late summaries', async () => {
  let complete
  const h = harness({ fetchPosts: () => new Promise(resolve => { complete = resolve }) })
  h.mount(); h.state.search.value = 'missing'; await h.submit(); await h.submit()
  assert.equal(h.calls.length, 1)
  const before = h.state.posts.value.length
  h.unmount()
  assert.equal(h.calls[0].signal.aborted, true)
  complete({ posts: rows(50), hasMore: true })
  await settle()
  assert.equal(h.state.posts.value.length, before)
  assert.equal(h.calls.length, 1)
})

test('search, loaded suggestions and actionable empty guidance compile with actual template bindings', () => {
  const result = compileTemplate({ source: descriptor.template.content, filename: 'BlogListView.vue', id: 'search-discovery',
    compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(result.errors, [])
  assert.match(result.code, /submitSearch/)
  assert.match(result.code, /selectSearchSuggestion/)
  assert.match(result.code, /resetFilters/)
  assert.match(result.code, /Enter 查找更多/)
  assert.match(descriptor.template.content, /placeholder="搜索标题、摘要、标签或作者…"/)
  assert.match(descriptor.template.content, /class="post-list"/)
})
