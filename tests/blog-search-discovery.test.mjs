import * as blogCollections from '../src/lib/blog-collections.ts'
import { suggestLoadedBlogFilters } from '../src/lib/blog-search-suggestions.ts'
import * as blogArchive from '../src/lib/blog-archive.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const noop = () => {}
const key = 'tangwz:blog-search-history'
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
function memoryStorage(raw) {
  const data = new Map(raw === undefined ? [] : [[key, raw]])
  const writes = []
  return {
    data, writes,
    getItem: name => data.get(name) ?? null,
    setItem(name, value) { writes.push([name, value]); data.set(name, value) },
    removeItem(name) { writes.push([name, null]); data.delete(name) },
  }
}
function harness({ storage = memoryStorage(), initial = rows(0), restored = true, query = {}, restoreOffset = initial.length,
  fetchPosts = async (_limit, offset) => ({ posts: rows(offset), hasMore: true }) } = {}) {
  const scope = vue.effectScope(), mounted = [], unmounted = [], timers = new Map(), calls = [], snapshots = []
  let timerId = 0, leave
  const savedSlugs = vue.shallowRef(new Set())
  const bookmarkUnavailable = vue.ref(false)
  const bookmarkSessionOnly = vue.ref(false)
  let bookmarkRetry = () => {}
  const document = { activeElement: null, addEventListener: noop, removeEventListener: noop }
  const savedToggle = vue.markRaw({ focusCalls: [], focus(options) { this.focusCalls.push(options); document.activeElement = 'saved-toggle' } })
  const route = vue.reactive({ name: 'blog', path: '/blog', fullPath: '/blog', query, hash: '#keep' })
  const router = {
    async replace({ query, hash }) { route.query = query; route.hash = hash },
    resolve(path) { return { query: Object.fromEntries(new URL(path, 'https://test.invalid').searchParams) } },
  }
  const media = { matches: false, addEventListener: noop, removeEventListener: noop }
  const window = { matchMedia: () => media, get localStorage() { if (storage instanceof Error) throw storage; return storage } }
  const imports = {
    'vue-router': { useRoute: () => route, useRouter: () => router, onBeforeRouteLeave: fn => { leave = fn } },
    '@/composables/useSiteSettings': { useSiteSettings: () => vue.ref(null) },
    '@/composables/useSiteConfig': { useSiteConfig: () => ({}) },
    '@/composables/useProfileHome': { useProfileHome: () => ({ homePath: vue.computed(() => '/') }) },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null) },
    '@/composables/usePausableInterval': { usePausableInterval: noop },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs, sessionOnly: bookmarkSessionOnly, readUnavailable: bookmarkUnavailable,
      refresh: () => bookmarkRetry(), toggleBookmark: noop,
      removeBookmarks(slugs) { savedSlugs.value = new Set([...savedSlugs.value].filter(slug => !slugs.includes(slug))) } }) },
    '@/composables/blogBrowseCache': {
      trackBlogBrowseNavigation: noop, clearBlogBrowseSnapshot: noop, saveBlogBrowseSnapshot: snapshot => snapshots.push(snapshot),
      takeBlogBrowseSnapshot: () => restored ? { listPath: '/blog', posts: initial, nextOffset: restoreOffset, hasMore: true } : undefined,
    },
    '@/config': { blogConfig: {}, coupleConfig: { names: ['A', 'B'] } },
    '@/lib/blog-collections': blogCollections,
    '@/lib/blog-collections-minimal': blogCollections,
    '@/lib/blog-collection-browser': blogCollections,
    '@/lib/blog-search-suggestions': { suggestLoadedBlogFilters },
    '@/lib/blog-archive': blogArchive,
    '@/lib/api': { fetchPosts: (limit, offset, signal) => { calls.push({ limit, offset, signal }); return fetchPosts(limit, offset, signal) } },
  }
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, AbortController, Date, document, window,
    setTimeout(fn) { timers.set(++timerId, fn); return timerId }, clearTimeout(id) { timers.delete(id) },
    require(id) {
      if (id === 'vue') return { ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) }
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), `Missing test dependency: ${id}`)
      return imports[id]
    },
  })
  const state = scope.run(() => module.exports.default.setup({}, { expose: noop }))
  state.savedToggle.value = savedToggle
  return {
    state, calls, savedSlugs, route, snapshots, storage, bookmarkUnavailable, savedToggle, document,
    setBookmarkRefresh(callback) { bookmarkRetry = callback },
    mount() { for (const fn of mounted) fn() },
    leave() { leave({ name: 'blog-post' }, route) },
    unmount() { for (const fn of unmounted) fn(); scope.stop() },
    async submit(extra = {}) { state.submitSearch({ isComposing: false, keyCode: 13, preventDefault: noop, ...extra }); await settle() },
  }
}
const values = value => Array.from(value)
function evaluate(text, dependencies) {
  const module = { exports: {} }
  vm.runInNewContext(ts.transpileModule(text, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  } }).outputText, { module, exports: module.exports, require(id) {
    assert.ok(Object.hasOwn(dependencies, id), `Unexpected template dependency: ${id}`)
    return dependencies[id]
  } })
  return module.exports
}
function nodes(node) {
  if (!node || typeof node !== 'object') return []
  return [node, ...(Array.isArray(node.children) ? node.children.flatMap(nodes) : [])]
}
function text(node) {
  if (typeof node === 'string') return node
  if (!node || node.type === vue.Comment) return ''
  return Array.isArray(node.children) ? node.children.map(text).join('') : typeof node.children === 'string' ? node.children : ''
}
const bookmarkTemplate = descriptor.template.content.match(/<div v-if="readUnavailable" class="bookmark-note">[\s\S]*?<p v-else-if="sessionOnly"[^>]*>[\s\S]*?<\/p>/)[0]
const compiledBookmarkStatus = compileTemplate({ source: bookmarkTemplate, filename: 'BlogListView.vue', id: 'bookmark-status',
  compilerOptions: { bindingMetadata: script.bindings } })
assert.deepEqual(compiledBookmarkStatus.errors, [])
const renderBookmarkStatus = evaluate(compiledBookmarkStatus.code, { vue }).render
const emptyDescriptor = parse(readFileSync(new URL('../src/components/BlogListEmpty.vue', import.meta.url), 'utf8')).descriptor
const emptyScript = compileScript(emptyDescriptor, { id: 'bookmark-empty', inlineTemplate: true })
const emptyComponent = evaluate(emptyScript.content, { vue, './EmptyState.vue': {} }).default
function renderEmpty(options = {}) {
  const props = { savedOnly: true, hasSaved: false, bookmarksUnavailable: false, filtering: false,
    hasPosts: true, hasMore: false, searching: false, hasFacets: false, ...options }
  return emptyComponent.setup(props, { expose: noop, emit: noop })({}, [])
}
function emptyMessage(tree) { return nodes(tree).find(node => node.props?.text)?.props.text }

test('saved-filter empty output separates unavailable, confirmed empty and non-public bookmarks', () => {
  for (const hasSaved of [false, true]) {
    for (const hasMore of [false, true]) {
      const output = renderEmpty({ bookmarksUnavailable: true, hasSaved, hasMore, filtering: true, searching: true, hasFacets: true })
      assert.equal(emptyMessage(output), '本机收藏状态尚未核实')
      assert.match(text(output), /此时列表不代表已核实的收藏内容/)
      assert.doesNotMatch(text(output), /先浏览文章|换个已加载标签|保留关键词/)
      assert.equal(nodes(output).filter(node => node.type === 'button').length, 0, 'do not suggest another filter as storage recovery')
    }
  }
  const empty = renderEmpty()
  assert.equal(emptyMessage(empty), '还没有收藏文章')
  assert.match(text(empty), /先浏览文章，点击书签即可加入本机收藏/)
  assert.doesNotMatch(text(empty), /尚未核实|此时列表/)
  assert.equal(emptyMessage(renderEmpty({ hasSaved: true })), '收藏的文章目前没有公开内容')
  assert.equal(emptyMessage(renderEmpty({ hasSaved: true, hasMore: true })), '已加载范围内暂无收藏内容')
  assert.equal(emptyMessage(renderEmpty({ savedOnly: false, bookmarksUnavailable: true, filtering: true })), '已加载文章中没有匹配项')
})

test('native bookmark retry preserves URL, all active filters and public loading; success restores persistent control focus', async () => {
  const query = { saved: '1', q: 'needle', tag: 'Notes', collection: '系列:Road', source: 'keep' }
  const h = harness({ initial: [], query })
  try {
    h.bookmarkUnavailable.value = true
    h.savedSlugs.value = new Set(['known-outside-loaded-posts'])
    const retryElement = {}
    h.state.bookmarkRetryButton.value = retryElement
    h.document.activeElement = retryElement
    h.mount()
    await settle()
    assert.equal(h.calls.length, 0, 'unreadable bookmark state never starts saved-only pagination')
    assert.equal(h.state.filteredPosts.value.length, 0)
    assert.equal(h.state.hasMore.value, true)
    const before = JSON.stringify({ query: h.route.query, hash: h.route.hash, filters: h.state.currentFilters.value })
    const output = () => renderBookmarkStatus({}, [], {}, vue.proxyRefs(h.state))
    assert.match(text(output()), /本机收藏存储暂时无法读取/)
    const button = nodes(output()).find(node => node.type === 'button')
    assert.equal(button.props.type, 'button')
    assert.equal(button.props.tabindex, undefined, 'the retry stays in native keyboard tab order')
    assert.equal(button.props.disabled, undefined)
    assert.match(text(button), /重试读取本机收藏/)
    assert.match(source, /bookmarks-unavailable="readUnavailable"/)
    assert.match(source, /<button ref="bookmarkRetryButton" class="saved-filter" type="button" @click="retryBookmarkRead">/)
    assert.match(source, /\.saved-filter:focus-visible\s*\{[^}]*outline:/)

    let reads = 0
    h.setBookmarkRefresh(() => {
      reads++
      h.savedSlugs.value = new Set(h.savedSlugs.value)
      if (reads > 1) {
        h.savedSlugs.value = new Set([...h.savedSlugs.value, 'recovered-outside-loaded-posts'])
        h.bookmarkUnavailable.value = false
      }
    })
    button.props.onClick()
    await settle()
    assert.equal(reads, 1)
    assert.equal(h.bookmarkUnavailable.value, true)
    assert.deepEqual(h.savedToggle.focusCalls, [], 'failed retry keeps focus on its still-mounted button')
    assert.equal(h.calls.length, 0, 'failed retry never paginates public articles')
    assert.equal(nodes(output()).filter(node => node.type === 'button').length, 1)

    nodes(output()).find(node => node.type === 'button').props.onClick()
    await settle()
    assert.equal(reads, 2)
    assert.equal(h.bookmarkUnavailable.value, false)
    assert.equal(h.savedToggle.focusCalls.length, 1)
    assert.equal(h.savedToggle.focusCalls[0].preventScroll, true)
    assert.equal(nodes(output()).filter(node => node.type === 'button').length, 0)
    assert.equal(h.calls.length, 0, 'successful retry never paginates public articles')
    assert.equal(JSON.stringify({ query: h.route.query, hash: h.route.hash, filters: h.state.currentFilters.value }), before)
    assert.equal(h.calls.length, 0, 'retry never requests more public articles')
    assert.equal(h.storage.writes.length, 0, 'retry never saves search history or presets')
  } finally { h.unmount() }
})

test('external bookmark storage recovery returns focus from the disappearing retry button', async () => {
  const h = harness({ initial: [], query: { saved: '1' } })
  try {
    h.bookmarkUnavailable.value = true
    h.mount()
    await settle()
    const retryElement = 'retry-button'
    h.state.bookmarkRetryButton.value = retryElement
    h.document.activeElement = retryElement
    assert.equal(h.state.bookmarkRetryButton.value, retryElement)
    assert.equal(h.document.activeElement, h.state.bookmarkRetryButton.value)

    // A storage event from another tab makes the recovery control disappear.
    h.bookmarkUnavailable.value = false
    await settle()
    assert.equal(h.bookmarkUnavailable.value, false)
    assert.equal(h.savedToggle.focusCalls.length, 1)
    assert.equal(h.savedToggle.focusCalls[0].preventScroll, true)
    assert.equal(h.document.activeElement, 'saved-toggle')
    assert.equal(h.calls.length, 0)
  } finally { h.unmount() }
})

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
      ['tag', 'Garden', 1], ['collection', '系列:Garden', 1], ['tag', '系列:Garden', 1],
    ])
    assert.equal(s.allTags.value.find(item => item.name === 'Garden').count, 2)
    assert.equal(s.collectionGroups.value.find(item => item.name === 'Garden').count, 2)
    s.selectSearchSuggestion(s.searchSuggestions.value[1])
    await settle()
    assert.equal(s.savedOnly.value, true)
    assert.deepEqual(values(s.filteredPosts.value).map(item => item.slug), ['one'])
    assert.equal(h.calls.length, 0)
    assert.equal(h.storage.writes.length, 0)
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
    assert.equal(suggestions[0].kind, 'collection')
    assert.equal(suggestions[0].value, '系列:Garden')
    assert.equal(suggestions[0].count, 1)
    assert.equal(suggestions[1].value, 'Garden design') // tag wins an equal-quality tie
    assert.equal(h.state.search.value, 'garden')
    assert.equal(h.state.activeTag.value, 'Unloaded tag')
    assert.equal(h.calls.length, 0)
    assert.equal(h.storage.writes.length, 0)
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
    assert.deepEqual(values(h.state.searchSuggestions.value).map(item => item.value), ['INDEX', '系列:INDEX', '系列:INDEX'])
    assert.equal(h.state.search.value, 'index')
    assert.equal(h.state.activeTag.value, 'Unloaded tag')
    assert.equal(h.state.savedOnly.value, false)
    assert.equal(h.state.searchHistory.value.length, 0)
    assert.equal(h.calls.length, 0)
    assert.equal(h.storage.writes.length, 0)
    h.state.activeTag.value = ''
    await settle()
    assert.equal(h.state.filteredPosts.value.length, 1)
    assert.equal(h.state.searchSuggestions.value.length, 0)
    assert.equal(h.calls.length, 0)
  } finally { h.unmount() }
})

test('history load and keystrokes stay local; Enter records only an explicit bounded search', async () => {
  const storage = memoryStorage(JSON.stringify(['old search']))
  const h = harness({ storage })
  try {
    h.mount()
    await settle()
    assert.deepEqual(values(h.state.searchHistory.value), ['old search'])
    assert.equal(h.calls.length, 0)
    for (const text of ['n', 'ne', 'needle']) { h.state.search.value = text; await settle() }
    assert.equal(h.calls.length, 0)
    assert.equal(storage.writes.length, 0)
    await h.submit()
    assert.deepEqual(h.calls.map(call => call.offset), [50, 100, 150])
    assert.ok(h.calls.every(call => call.limit === 50))
    assert.deepEqual(JSON.parse(storage.data.get(key)), ['needle', 'old search'])
    assert.equal(h.route.query.q, 'needle')
    assert.equal(h.route.hash, '#keep')
    await settle()
    assert.equal(h.calls.length, 3)
    await h.state.loadMore()
    assert.deepEqual(h.calls.map(call => call.offset), [50, 100, 150, 200, 250, 300])
  } finally { h.unmount() }
})

test('history is trimmed, case-deduplicated, newest first, limited to six and rejects oversized or control text', async () => {
  const h = harness({ restoreOffset: 10_001 })
  try {
    h.mount()
    for (const text of ['one', 'two', 'three', 'four', 'five', 'six', 'seven', ' TWO ']) {
      h.state.search.value = text
      await h.submit()
    }
    assert.deepEqual(values(h.state.searchHistory.value), ['TWO', 'seven', 'six', 'five', 'four', 'three'])
    const before = h.storage.writes.length
    for (const text of ['', '   ', 'x'.repeat(81), 'private\nline']) { h.state.search.value = text; await h.submit() }
    assert.equal(h.storage.writes.length, before)
    h.state.search.value = 'x'.repeat(80)
    await h.submit()
    assert.equal(h.state.searchHistory.value[0].length, 80)
    assert.equal(h.state.searchHistory.value.length, 6)
    assert.equal(h.calls.length, 0)
  } finally { h.unmount() }
})

test('history selection filters locally, reorders history and does not reset tag or saved filters', async () => {
  const h = harness({ storage: memoryStorage(JSON.stringify(['essay-1', 'essay-2'])) })
  try {
    h.mount()
    h.state.activeTag.value = 'Notes'
    h.savedSlugs.value = new Set(['essay-2'])
    h.state.savedOnly.value = true
    await settle()
    const before = h.calls.length
    h.state.selectHistory('essay-2')
    await settle()
    assert.equal(h.state.search.value, 'essay-2')
    assert.equal(h.state.activeTag.value, 'Notes')
    assert.equal(h.state.savedOnly.value, true)
    assert.equal(h.calls.length, before)
    assert.deepEqual(values(h.state.searchHistory.value), ['essay-2', 'essay-1'])
    assert.ok(h.state.filteredPosts.value.every(post => post.title.includes('essay-2')))
  } finally { h.unmount() }
})

test('remove and clear erase persisted history, keep active search and return focus without requests', async () => {
  const h = harness({ storage: memoryStorage(JSON.stringify(['one', 'two'])) })
  try {
    h.mount()
    let focused = 0
    h.state.searchInput.value = { focus() { focused++ } }
    h.state.search.value = 'current'
    await h.state.removeHistory('one')
    assert.deepEqual(JSON.parse(h.storage.data.get(key)), ['two'])
    assert.equal(h.state.search.value, 'current')
    await h.state.removeHistory()
    assert.equal(h.storage.data.has(key), false)
    assert.equal(h.state.searchHistory.value.length, 0)
    assert.equal(focused, 2)
    await settle()
    assert.equal(h.calls.length, 0)
  } finally { h.unmount() }
})

test('corrupt, wrong-shaped and oversized stored history recover without writing or requesting', async t => {
  for (const raw of ['{broken', '{"q":"secret"}', 'x'.repeat(10_001), JSON.stringify([null, 4, '', 'x'.repeat(81), 'one', ' ONE ', 'two'])]) {
    await t.test(raw.slice(0, 25), async () => {
      const storage = memoryStorage(raw), h = harness({ storage })
      try {
        h.mount(); await settle()
        assert.deepEqual(values(h.state.searchHistory.value), raw.startsWith('[') ? ['one', 'two'] : [])
        assert.equal(storage.writes.length, 0)
        assert.equal(h.calls.length, 0)
        h.state.search.value = 'recovered'
        await h.submit()
        assert.equal(JSON.parse(storage.data.get(key))[0], 'recovered')
      } finally { h.unmount() }
    })
  }
})

test('disabled storage and write quota failure preserve usable session history and clear/remove controls', async t => {
  for (const storage of [new Error('denied'), { getItem: () => '["previous"]', setItem() { throw Error('quota') }, removeItem() { throw Error('denied') } }]) {
    await t.test(storage instanceof Error ? 'disabled getter' : 'quota', async () => {
      const h = harness({ storage })
      try {
        h.mount()
        h.state.search.value = 'session'
        await h.submit()
        assert.equal(h.state.historySessionOnly.value, true)
        assert.equal(h.state.searchHistory.value[0], 'session')
        h.state.selectHistory('again'); await settle()
        assert.equal(h.calls.length, 3)
        await h.state.removeHistory('session')
        assert.ok(!h.state.searchHistory.value.includes('session'))
        await h.state.removeHistory()
        assert.equal(h.state.searchHistory.value.length, 0)
      } finally { h.unmount() }
    })
  }
})

test('IME Enter and whitespace never save or start discovery', async () => {
  const h = harness()
  try {
    h.mount()
    h.state.search.value = '输入中'
    await h.submit({ isComposing: true })
    await h.submit({ keyCode: 229 })
    h.state.search.value = '  '
    await h.submit()
    assert.equal(h.storage.writes.length, 0)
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

test('search history, loaded tag counts and actionable empty guidance compile with actual template bindings', () => {
  const result = compileTemplate({ source: descriptor.template.content, filename: 'BlogListView.vue', id: 'search-discovery',
    compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(result.errors, [])
  assert.match(result.code, /submitSearch/)
  assert.match(result.code, /selectHistory/)
  assert.match(result.code, /removeHistory/)
  assert.match(result.code, /resetFilters/)
  assert.match(result.code, /已加载标签云/)
  assert.match(result.code, /Enter 查找更多/)
})
