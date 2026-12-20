import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import { browseBlogCollections, extractBlogCollections, loadedBlogCollectionDirectory, parseBlogCollectionTag } from '../src/lib/blog-collections.ts'
import * as blogArchive from '../src/lib/blog-archive.ts'
import { suggestLoadedBlogFilters } from '../src/lib/blog-search-suggestions.ts'

const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const viewSource = source('src/views/BlogListView.vue')
const descriptor = parse(viewSource).descriptor
const script = compileScript(descriptor, { id: 'stage8-collections' })
const transpile = text => ts.transpileModule(text, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
} }).outputText
const noop = () => {}
const settle = async () => { await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }
// Exercise the actual facet bindings and click handler, not a duplicated key comparison.
const facetTemplate = descriptor.template.content.match(/<ul v-else class="collection-list">[\s\S]*?<\/ul>/)[0].replace('v-else ', '')
const compiledFacets = compileTemplate({ source: facetTemplate, filename: 'BlogListView.vue', id: 'collection-facets',
  compilerOptions: { bindingMetadata: script.bindings } })
assert.deepEqual(compiledFacets.errors, [])
const renderFacets = evaluate(compiledFacets.code, { vue }).render
function collectionButtons(state) {
  const walk = node => !node || typeof node !== 'object' ? []
    : [...(node.type === 'button' ? [node] : []), ...(Array.isArray(node.children) ? node.children.flatMap(walk) : [])]
  return walk(renderFacets({}, [], {}, vue.proxyRefs(state)))
}

function evaluate(text, imports, globals = {}) {
  const module = { exports: {} }
  vm.runInNewContext(transpile(text), { module, exports: module.exports, ...globals, require(id) {
    assert.ok(Object.hasOwn(imports, id), `Unexpected import ${id}`)
    return imports[id]
  } })
  return module.exports
}

function post(slug, tags, title = 'needle title', summary = 'needle summary') {
  return { slug, title, summary, tags, author: 'tangwz', created_at: 1000, updated_at: 1000 }
}

function createHarness({
  posts = [post('one', 'Topic,系列:旅途'), post('two', 'Topic,系列:短札')],
  query = {}, fullPath,
  listPath = '/blog',
  hasMore = false,
  mobile = false,
  saved = [],
  fetchPosts = async () => ({ posts: [], hasMore: false }),
} = {}) {
  const mounted = [], unmounted = [], calls = [], focus = [], timers = new Map(), listeners = new Map()
  let timerId = 0
  const route = vue.reactive({ name: 'blog', fullPath: fullPath ?? (Object.keys(query).length ? `/blog?${new URLSearchParams(query)}` : '/blog'), query: { ...query }, hash: '#preserve' })
  const router = {
    async replace(location) {
      calls.push(location)
      route.query = { ...location.query }
      route.hash = location.hash
      const params = new URLSearchParams()
      for (const [key, value] of Object.entries(route.query)) if (value !== undefined) params.set(key, String(value))
      route.fullPath = `/blog${params.size ? `?${params}` : ''}${route.hash}`
    },
    resolve(path) {
      const parsed = new URL(path, 'https://collections.test')
      return { query: Object.fromEntries(parsed.searchParams) }
    },
  }
  const savedSlugs = vue.ref(new Set(saved))
  const media = { matches: mobile, addEventListener: noop, removeEventListener: noop }
  const restore = {
    listPath,
    posts,
    nextOffset: posts.length,
    hasMore,
    search: '',
    activeTag: '',
    filtersOpen: mobile,
    loadMoreError: '',
  }
  const imports = {
    vue: { ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) },
    'vue-router': {
      useRoute: () => route,
      useRouter: () => router,
      onBeforeRouteLeave: noop,
    },
    '@/config': { blogConfig: { since: '2020-01-01', notice: '', now: '' }, coupleConfig: { names: ['A', 'B'] } },
    '@/lib/api': { fetchPosts: (...args) => { calls.push({ fetch: args }); return fetchPosts(...args) } },
    '@/lib/blog-collections': { browseBlogCollections, extractBlogCollections, loadedBlogCollectionDirectory, parseBlogCollectionTag },
    '@/lib/blog-collections-minimal': { browseBlogCollections, extractBlogCollections, loadedBlogCollectionDirectory, parseBlogCollectionTag },
    '@/lib/blog-collection-browser': { browseBlogCollections, extractBlogCollections, loadedBlogCollectionDirectory, parseBlogCollectionTag },
    '@/lib/blog-search-suggestions': { suggestLoadedBlogFilters },
    '@/lib/blog-archive': blogArchive,
    '@/composables/useSiteConfig': { useSiteConfig: () => ({ name: 'Blog', quote: '', avatar: '' }) },
    '@/composables/useProfileHome': { useProfileHome: () => ({ homePath: vue.computed(() => '/') }) },
    '@/composables/useSiteSettings': { useSiteSettings: () => vue.ref(null) },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null) },
    '@/composables/usePausableInterval': { usePausableInterval: noop },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({
      savedSlugs, sessionOnly: vue.ref(false), toggleBookmark: noop, removeBookmarks: noop,
    }) },
    '@/composables/blogBrowseCache': {
      trackBlogBrowseNavigation: noop, clearBlogBrowseSnapshot: noop, saveBlogBrowseSnapshot: noop,
      takeBlogBrowseSnapshot: () => restore,
    },
  }
  for (const name of ['SocialLinks', 'PageFooter', 'EmptyState', 'BlogPostTags', 'BlogBookmarkButton', 'BlogFeedLinks', 'BlogSearchHighlight', 'BlogAnnualArchive']) {
    imports[`@/components/${name}.vue`] = {}
  }
  const document = {
    addEventListener(type, fn) { listeners.set(type, fn) },
    removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type) },
  }
  const storage = { getItem: () => null, setItem: noop, removeItem: noop }
  const component = evaluate(script.content, imports, {
    AbortController,
    Date,
    document,
    window: { matchMedia: () => media, localStorage: storage },
    setTimeout(fn) { const id = ++timerId; timers.set(id, fn); return id },
    clearTimeout(id) { timers.delete(id) },
  }).default
  const scope = vue.effectScope()
  const state = scope.run(() => component.setup({}, { expose: noop }))
  const collectionButton = { focus() { focus.push('collection') } }
  state.collectionSection.value = { querySelector: () => collectionButton }
  state.filterToggle.value = {
    focus() { focus.push('filter-toggle') },
    closest: () => ({ getBoundingClientRect: () => ({ bottom: 40 }) }),
  }
  state.resultsHeader.value = {
    getBoundingClientRect: () => ({ top: 100 }),
    scrollIntoView: noop,
  }
  for (const fn of mounted) fn()
  return {
    state, route, calls, focus, timers, listeners, savedSlugs,
    async flushTimers() {
      const callbacks = [...timers.values()]
      timers.clear()
      for (const callback of callbacks) callback()
      await settle()
      await settle()
    },
    stop() {
      for (const fn of unmounted) fn()
      scope.stop()
    },
  }
}

test('collection directory and browser are deterministic, loaded-only and preserve canonical collection filtering', () => {
  const rows = [post('late', '系列：Road', 5000), post('early', '系列:Road', 1000), post('early', '系列:Road', 700), post('column', '专栏:Road', 0)]
  assert.deepEqual(loadedBlogCollectionDirectory(rows, '系列:Road').map(item => item.slug), ['early', 'late'])
  assert.deepEqual(loadedBlogCollectionDirectory(rows, '专栏:Road').map(item => item.slug), ['column'])
  assert.deepEqual(loadedBlogCollectionDirectory(rows, '系列:missing'), [])
  const catalog = extractBlogCollections(rows)
  assert.deepEqual(browseBlogCollections(catalog, { kind: 'series', query: 'road', order: 'loaded' }).map(item => item.kind), ['series'])
})

test('collection parser recognizes only explicit, canonical, bounded public tags', () => {
  assert.equal(parseBlogCollectionTag('系列:漫游札记').tag, '系列:漫游札记')
  assert.equal(parseBlogCollectionTag('系列：漫游札记').tag, '系列：漫游札记')
  assert.equal(parseBlogCollectionTag('专栏:阅读').kind, 'column')
  for (const malformed of [
    '', 'ordinary-topic', '系列:', '系列: 有前导空格', '专栏: 名称 ',
    `系列:${'名'.repeat(81)}`, '系列:control\u0001tag', null, 42, {},
  ]) assert.equal(parseBlogCollectionTag(malformed), null)
})

test('series collection selection uses canonical aliases for results, facets and toggling in either loaded order', async () => {
  const spellings = ['系列:Road', '系列：Road']
  for (const rows of [
    [post('half', spellings[0]), post('full', spellings[1]), post('column', '专栏:Road')],
    [post('full', spellings[1]), post('half', spellings[0]), post('column', '专栏:Road')],
  ]) {
    const first = rows[0].tags.split(',')[0]
    const alias = spellings.find(value => value !== first)
    assert.ok(alias)
    const h = createHarness({ posts: rows, query: { collection: alias } })
    try {
      await settle()
      assert.equal(h.state.selectedCollection.value, alias, 'the URL keeps its supported selected spelling')
      assert.deepEqual(Array.from(h.state.filteredPosts.value, item => item.slug).sort(), ['full', 'half'])
      const buttons = collectionButtons(h.state)
      const selected = buttons.find(button => button.props['aria-pressed'] === true)
      assert.equal(buttons.filter(button => button.props['aria-pressed'] === true).length, 1, 'the single canonical series facet is visibly and accessibly selected')
      assert.equal(h.state.selectedCollectionInfo.value.tag, first, 'the loaded group uses first-seen presentation')
      assert.equal(h.state.selectedCollectionInfo.value.count, 2)
      assert.match(selected.props['aria-label'], /^系列：Road，已加载 2 篇$/)
      assert.match(selected.props.class, /is-active/)
      selected.props.onClick()
      await settle()
      assert.equal(h.state.selectedCollection.value, '', 'clicking either spelling of the selected logical series clears the filter')
      assert.ok(collectionButtons(h.state).every(button => !button.props['aria-pressed'] && !button.props.class.includes('is-active')))
      assert.deepEqual(Array.from(h.state.filteredPosts.value, item => item.slug).sort(), ['column', 'full', 'half'])
      await h.flushTimers()
      assert.equal(h.route.query.collection, undefined)
      assert.equal(h.route.hash, '#preserve')
      assert.equal(h.calls.filter(call => call.fetch).length, 0)
    } finally { h.stop() }
  }
})

test('collection identity preserves kind, literal name case and exact ordinary tag filters', async () => {
  const rows = [post('half', '系列:Road,Topic'), post('full', '系列：Road,topic'), post('column', '专栏:Road,Topic'),
    post('lower', '系列:road,Topic'), post('full-name', '系列:Ｒｏａｄ,Topic')]
  for (const [collection, expected, label] of [
    ['系列：Road', ['half'], '系列：Road，已加载 2 篇'],
    ['专栏:Road', ['column'], '专栏：Road，已加载 1 篇'],
    ['系列:road', ['lower'], '系列：road，已加载 1 篇'],
    ['系列:Ｒｏａｄ', ['full-name'], '系列：Ｒｏａｄ，已加载 1 篇'],
  ]) {
    const h = createHarness({ posts: rows, query: { collection, tag: 'Topic', keep: 'yes' } })
    try {
      await settle()
      assert.deepEqual(Array.from(h.state.filteredPosts.value, item => item.slug), expected)
      const buttons = collectionButtons(h.state)
      assert.deepEqual(buttons.filter(button => button.props['aria-pressed']).map(button => button.props['aria-label']), [label])
      assert.equal(h.state.selectedCollection.value, collection)
      assert.equal(h.calls.filter(call => call.query || call.fetch).length, 0, 'reading the selected state does not rewrite the URL or request data')
      h.state.selectCollection('ordinary-tag')
      h.state.selectCollection('系列:')
      assert.equal(h.state.selectedCollection.value, collection, 'invalid selection does not clear a valid collection')
      buttons.find(button => button.props['aria-pressed']).props.onClick()
      await settle()
      await h.flushTimers()
      assert.equal(h.state.selectedCollection.value, '')
      assert.equal(h.state.activeTag.value, 'Topic')
      assert.equal(h.route.query.tag, 'Topic')
      assert.equal(h.route.query.keep, 'yes')
      assert.equal(h.route.query.collection, undefined)
      assert.deepEqual(Array.from(h.state.filteredPosts.value, item => item.slug), ['half', 'column', 'lower', 'full-name'])
    } finally { h.stop() }
  }
})

test('only the explicitly supported series colon alias expands collection filtering', async () => {
  const rows = [post('column-ascii', '专栏:Road'), post('column-fullwidth', '专栏：Road'),
    post('series-ascii', '系列:Road'), post('series-fullwidth', '系列：Road')]
  const h = createHarness({ posts: rows })
  try {
    await settle()
    assert.deepEqual(extractBlogCollections(rows).map(group => [group.key, group.count]), [
      ['column:Road', 1], ['series:Road', 2],
    ])
    const directory = loadedBlogCollectionDirectory(rows, '专栏:Road')
    assert.deepEqual(Array.from(directory, item => item.slug), ['column-ascii'])

    const selectedColumn = collectionButtons(h.state).find(button => button.props['aria-label'] === '专栏：Road，已加载 1 篇')
    assert.ok(selectedColumn)
    selectedColumn.props.onClick()
    await settle()
    assert.equal(h.state.selectedCollection.value, '专栏:Road')
    assert.deepEqual(Array.from(h.state.filteredPosts.value, item => item.slug), ['column-ascii'])
    assert.deepEqual(Array.from(loadedBlogCollectionDirectory(h.state.filteredPosts.value, h.state.selectedCollection.value), item => item.slug), ['column-ascii'])

    h.state.selectedCollection.value = ''
    h.state.activeTag.value = '专栏：Road'
    await settle()
    assert.deepEqual(Array.from(h.state.filteredPosts.value, item => item.slug), ['column-fullwidth'],
      'an unsupported collection-like spelling remains an ordinary exact tag')
    assert.deepEqual(h.calls.filter(call => call.query || call.fetch), [])
  } finally { h.stop() }
})

test('canonical selection follows URL aliases, restored snapshots and changing loaded groups without writing its spelling', async () => {
  const h = createHarness({ posts: [post('full', '系列：Road')], query: {},
    listPath: '/blog?collection=' + encodeURIComponent('系列:Road') })
  try {
    await settle()
    assert.equal(h.state.selectedCollection.value, '系列:Road')
    assert.equal(collectionButtons(h.state).filter(button => button.props['aria-pressed']).length, 1)
    const initialCalls = h.calls.length // Snapshot restoration intentionally syncs its remembered URL once.
    h.state.posts.value = [post('half', '系列:Road'), post('full', '系列：Road')]
    await settle()
    assert.equal(h.state.selectedCollectionInfo.value.count, 2)
    assert.equal(h.state.selectedCollectionInfo.value.tag, '系列:Road')
    h.route.query = { collection: '系列：Road', keep: 'yes' }
    h.route.fullPath = '/blog?collection=' + encodeURIComponent('系列：Road') + '&keep=yes#preserve'
    await settle()
    assert.equal(h.state.selectedCollection.value, '系列：Road')
    assert.equal(collectionButtons(h.state).filter(button => button.props['aria-pressed']).length, 1)
    assert.equal(h.calls.length, initialCalls, 'changing aliases or loaded presentation adds no URL rewrite or request')
    h.state.collectionKind.value = 'column'
    await settle()
    assert.equal(collectionButtons(h.state).length, 0, 'catalog browsing does not silently clear selection')
    assert.equal(h.state.selectedCollection.value, '系列：Road')
    h.state.posts.value = [post('other', '专栏:Elsewhere')]
    await settle()
    assert.equal(h.state.selectedCollectionInfo.value.key, 'series:Road', 'a missing loaded group keeps its existing parsed fallback')
    assert.equal(h.state.selectedCollectionInfo.value.name, 'Road')
    assert.deepEqual(Array.from(h.state.filteredPosts.value), [])
    assert.ok(collectionButtons(h.state).every(button => !button.props['aria-pressed']))
  } finally { h.stop() }
})

test('loaded public summaries group names in first-seen order and count duplicate tags/slugs once', () => {
  const groups = extractBlogCollections([
    post('newer', '主题,系列:漫游,系列:漫游,专栏:旅行'),
    post('older', '系列:漫游,专栏:旅行,专栏:阅读'),
    post('older', '系列:duplicate-slug-is-ignored'),
    post('malformed-tags', ['系列:not-a-string']),
    post('oversized-tags', 'x'.repeat(1001)),
    { slug: '', tags: '专栏:ignored' },
    { slug: 17, tags: '专栏:ignored' },
    post('other', '普通标签,系列:有效'),
  ])
  assert.deepEqual(groups, [
    { key: 'series:漫游', tag: '系列:漫游', name: '漫游', kind: 'series', kindLabel: '系列', count: 2 },
    { key: 'column:旅行', tag: '专栏:旅行', name: '旅行', kind: 'column', kindLabel: '专栏', count: 2 },
    { key: 'column:阅读', tag: '专栏:阅读', name: '阅读', kind: 'column', kindLabel: '专栏', count: 1 },
    { key: 'series:有效', tag: '系列:有效', name: '有效', kind: 'series', kindLabel: '系列', count: 1 },
  ])
})

test('Vue collection selection creates a query-backed page while preserving search, exact tags, bookmarks and hash', async () => {
  const rows = [
    post('a', '主题,系列:远行', 'needle match'),
    post('b', '主题,系列:远行', 'needle second'),
    post('c', '主题,系列:短札', 'needle third'),
    post('d', '另一个,系列:远行', 'needle fourth'),
  ]
  const h = createHarness({
    posts: rows,
    listPath: '/blog?q=needle&tag=%E4%B8%BB%E9%A2%98&saved=1',
    query: { q: 'needle', tag: '主题', saved: '1', keep: 'yes' },
    fullPath: '/blog?q=needle&tag=%E4%B8%BB%E9%A2%98&saved=1&keep=yes#preserve',
    saved: ['a', 'b', 'c', 'd'],
    mobile: true,
  })
  try {
    const s = h.state
    assert.deepEqual(Array.from(s.collectionGroups.value, item => [item.tag, item.count]), [['系列:远行', 3], ['系列:短札', 1]])
    s.selectCollection('系列:远行')
    await settle()
    assert.equal(s.selectedCollection.value, '系列:远行')
    assert.deepEqual(Array.from(s.filteredPosts.value, item => item.slug), ['a', 'b'])
    assert.equal(s.search.value, 'needle')
    assert.equal(s.activeTag.value, '主题')
    assert.equal(s.savedOnly.value, true)
    assert.equal(s.filtersOpen.value, false)
    assert.equal(h.focus.at(-1), 'filter-toggle')
    await h.flushTimers()
    const navigation = h.calls.find(call => call.query)
    assert.deepEqual({ ...navigation.query }, { q: 'needle', tag: '主题', saved: '1', keep: 'yes', collection: '系列:远行' })
    assert.equal(navigation.hash, '#preserve')
    assert.equal(h.calls.filter(call => call.fetch).length, 0, 'collection extraction and selection add no request when the loaded scope is complete')

    s.returnToCollectionIndex()
    await settle()
    assert.equal(s.selectedCollection.value, '')
    assert.equal(s.filtersOpen.value, true)
    assert.equal(h.focus.at(-1), 'collection')
    await h.flushTimers()
    const clearNavigation = h.calls.filter(call => call.query).at(-1)
    assert.equal(clearNavigation.query.collection, undefined)
    assert.equal(clearNavigation.query.keep, 'yes')
    assert.equal(clearNavigation.query.q, 'needle')
  } finally { h.stop() }
})

test('restored list snapshots restore a collection query when the return route omits it', () => {
  const h = createHarness({
    query: {}, fullPath: '/blog',
    listPath: '/blog?q=keep&collection=%E4%B8%93%E6%A0%8F%3A%E5%BD%92%E6%A1%A3&saved=1',
    posts: [post('saved', '专栏:归档')],
    saved: ['saved'],
  })
  try {
    assert.equal(h.state.selectedCollection.value, '专栏:归档')
    assert.equal(h.state.search.value, '')
    assert.equal(h.state.savedOnly.value, true)
    assert.deepEqual(Array.from(h.state.filteredPosts.value, item => item.slug), ['saved'])
  } finally { h.stop() }
})

test('collection pane caps visible groups without inventing a sort order', () => {
  const rows = Array.from({ length: 15 }, (_, index) => post(`p${index}`, `专栏:group-${index}`))
  const h = createHarness({ posts: rows })
  try {
    assert.equal(h.state.collectionGroups.value.length, 15)
    assert.equal(h.state.visibleCollectionGroups.value.length, 12)
    assert.equal(h.state.collectionGroupsTruncated.value, true)
    assert.equal(h.state.visibleCollectionGroups.value[0].tag, '专栏:group-0')
    assert.equal(h.state.visibleCollectionGroups.value.at(-1).tag, '专栏:group-11')
  } finally { h.stop() }
})

test('real list template exposes bounded loaded-window collections and collection query state accessibly', () => {
  const compiled = compileTemplate({
    source: descriptor.template.content,
    filename: 'BlogListView.vue',
    id: 'stage8-collections',
    compilerOptions: { bindingMetadata: script.bindings },
  })
  assert.deepEqual(compiled.errors, [])
  assert.match(descriptor.template.content, /最多展示|展示前/)
  assert.match(descriptor.template.content, /仅统计已加载 \$\{posts\.length\} 篇/)
  assert.match(descriptor.template.content, /data-collection-option/)
  assert.match(descriptor.template.content, /:class="\{ 'is-active': selectedCollectionKey === collection\.key \}"/)
  assert.match(descriptor.template.content, /:aria-pressed="selectedCollectionKey === collection\.key"/)
  assert.match(viewSource, /const selectedCollectionKey = computed\(\(\) => parseBlogCollectionTag\(selectedCollection\.value\)\?\.key \?\? ''\)/)
  assert.match(descriptor.template.content, /@click="selectCollection\(collection\.tag\)"/)
  assert.match(viewSource, /collection: next\.collection \|\| undefined/)
  assert.match(descriptor.template.content, /返回专栏与系列/)
  assert.match(viewSource, /min-height: 48px/)
})

test('pending collection query sync is cancelled and an in-flight page is aborted on disposal', async () => {
  let resolvePage
  const request = new Promise(resolve => { resolvePage = resolve })
  const fetched = []
  const h = createHarness({
    posts: [post('one', '系列:漫游')],
    listPath: '/blog',
    hasMore: true,
    fetchPosts: (_limit, offset, signal) => {
      fetched.push({ offset, signal })
      return request
    },
  })
  h.state.selectCollection('系列:漫游')
  await settle()
  assert.equal(fetched.length, 1)
  assert.equal(fetched[0].signal.aborted, false)
  assert.ok(h.timers.size > 0)
  h.stop()
  assert.equal(fetched[0].signal.aborted, true)
  assert.equal(h.timers.size, 0)
  resolvePage({ posts: [post('late', '系列:漫游')], hasMore: false })
  await settle()
  assert.deepEqual(Array.from(h.state.posts.value, item => item.slug), ['one'])
  assert.equal(h.calls.some(call => call.query), false)
})
