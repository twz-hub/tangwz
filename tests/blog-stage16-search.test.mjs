import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import vm from 'node:vm'
import * as vue from 'vue'
import * as blogCollections from '../src/lib/blog-collections.ts'
import { suggestLoadedBlogFilters } from '../src/lib/blog-search-suggestions.ts'
import { listSuggestions } from './helpers/blog-list-empty.mjs'
import { highlightSearchText } from '../src/lib/blog-search-highlight.ts'
import * as blogArchive from '../src/lib/blog-archive.ts'

const source = readFileSync(new URL('../src/views/BlogListView.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor
const script = compileScript(descriptor, { id: 'stage16-search' })
const compiled = ts.transpileModule(script.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const noop = () => {}

function harness(posts, snapshot) {
  let beforeLeave, savedSnapshot
  const storage = new Map()
  const query = Object.fromEntries(new URL(snapshot?.listPath ?? '/blog', 'https://example.org').searchParams)
  const fullPath = snapshot?.listPath ?? '/blog'
  const scope = vue.effectScope()
  const mounted = [], unmounted = [], calls = []
  const coupleProfile = vue.ref(null)
  const resolve = path => ({ query: Object.fromEntries(new URL(path, 'https://example.org').searchParams) })
  const route = vue.reactive({ name: 'blog', path: '/blog', fullPath, query, hash: new URL(fullPath, 'https://example.org').hash })
  const router = { replace: async ({ query, hash }) => { route.query = query; if (hash !== undefined) route.hash = hash }, resolve }
  const imports = {
    'vue-router': { useRoute: () => route, useRouter: () => router, onBeforeRouteLeave: fn => { beforeLeave = fn } },
    '@/composables/useSiteSettings': { useSiteSettings: () => vue.ref(null) },
    '@/composables/useSiteConfig': { useSiteConfig: () => ({ name: 'Site', quote: '', avatar: '' }) },
    '@/composables/useProfileHome': { useProfileHome: () => ({ homePath: vue.computed(() => '/') }) },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => coupleProfile },
    '@/composables/usePausableInterval': { usePausableInterval: noop },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs: vue.ref(new Set()), sessionOnly: vue.ref(false), toggleBookmark: noop, removeBookmarks: noop }) },
    '@/composables/blogBrowseCache': {
      trackBlogBrowseNavigation: noop, clearBlogBrowseSnapshot: noop,
      takeBlogBrowseSnapshot: () => ({ listPath: '/blog', posts, nextOffset: posts.length, hasMore: false, ...snapshot }),
      saveBlogBrowseSnapshot: value => { savedSnapshot = value },
    },
    '@/config': { blogConfig: { since: '2020-01-01' }, coupleConfig: { names: ['Tangwz', 'Lixq'] } },
    '@/lib/blog-collections': blogCollections,
    '@/lib/blog-collections-minimal': blogCollections,
    '@/lib/blog-collection-browser': blogCollections,
    '@/lib/blog-search-suggestions': { suggestLoadedBlogFilters },
    '@/lib/blog-archive': { ...blogArchive, matchesBlogArchiveFilter: () => false },
    '@/lib/api': { fetchPosts: async (...args) => { calls.push(args); return { posts: [], hasMore: false } } },
    '@/lib/blog-search-highlight': { highlightSearchText },
    '@/lib/blog-article-search': { articleSearchQuery: value => typeof value === 'string' ? value : '' },
  }
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, AbortController, Date,
    document: { addEventListener: noop, removeEventListener: noop },
    window: { matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }), localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) } },
    setTimeout: () => 1, clearTimeout: noop,
    require(id) {
      if (id === 'vue') return { ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) }
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), `Missing test dependency: ${id}`)
      return imports[id]
    },
  })
  const state = scope.run(() => module.exports.default.setup({}, { expose: noop }))
  return {
    state, coupleProfile, route, storage, calls,
    leave() { beforeLeave({ name: 'blog-post' }, route); return savedSnapshot },
    close() { unmounted.forEach(fn => fn()); scope.stop() },
  }
}

const row = (slug, author, tags = 'Notes') => ({ slug, author, title: `${slug} title`, summary: '', tags, created_at: 1000 })

test('loaded article search and suggestions treat canonically equivalent Unicode as the same text', async () => {
  const post = { ...row('cafe', 'lixq', 'Café'), title: 'Café', summary: '' }
  const h = harness([post])
  try {
    h.state.search.value = 'Café'
    await vue.nextTick()
    assert.deepEqual(Array.from(h.state.filteredPosts.value, item => item.slug), ['cafe'])
    h.state.activeTag.value = 'Missing'
    await vue.nextTick()
    assert.equal(h.state.filteredPosts.value.length, 0)
    assert.deepEqual(listSuggestions(h.state).map(item => [item.kind, item.value]), [['tag', 'Café']])
    assert.deepEqual(Array.from(h.state.allTags.value, item => item.name), ['Café'])
  } finally { h.close() }
})

test('suggestions match complete supplementary characters but reject unpaired query surrogates', () => {
  const tags = [{ name: '😀 notes', count: 2 }, { name: '𐐀 notes', count: 1 }]
  const collections = tags.map(({ name, count }, index) => ({
    key: `series-${index}`, name, tag: `系列:${name}`, kindLabel: '系列', count,
  }))
  for (const [query, expected] of [['😀', '😀 notes'], ['𐐨', '𐐀 notes']]) {
    assert.deepEqual(suggestLoadedBlogFilters(query, false, tags, collections).map(item => [item.kind, item.value]), [
      ['tag', expected], ['collection', `系列:${expected}`],
    ])
  }
  for (const query of ['\ud83d', '\ude00', '\ude00 notes', '\ud801', '\udc28', '\udc00 notes', '😀\ud83d', '\ude00\ud83d']) {
    assert.deepEqual(suggestLoadedBlogFilters(query, false, tags, collections), [], `Incomplete query ${JSON.stringify(query)}`)
  }
})

test('search highlighting maps NFKC syllables across compatibility jamo back to the original text', () => {
  const text = '前ㄱㅏ가後'
  for (const query of ['가', 'ㄱㅏ']) {
    assert.deepEqual(highlightSearchText(text, query), [
      { text: '前', matched: false },
      { text: 'ㄱㅏ', matched: true },
      { text: '가', matched: true },
      { text: '後', matched: false },
    ])
  }
  assert.deepEqual(highlightSearchText(text, 'ㄱ'), [{ text, matched: false }])
})

test('Greek sigma search matches case-equivalent text in results and highlights', async () => {
  const h = harness([{ ...row('greek', 'lixq'), title: 'ΟΣ', summary: '' }])
  try {
    h.state.search.value = 'σ'
    await vue.nextTick()
    assert.deepEqual(Array.from(h.state.filteredPosts.value, post => post.slug), ['greek'])
    assert.deepEqual(highlightSearchText('ΟΣ', 'σ'), [
      { text: 'Ο', matched: false }, { text: 'Σ', matched: true },
    ])
  } finally { h.close() }
})

test('Greek sigma empty-result suggestions recover the same loaded article as direct search', async () => {
  for (const query of ['σ', 'ς', 'Σ']) {
    for (const kind of ['tag', 'collection']) {
      const h = harness([row('greek', 'lixq', 'ΟΣ,系列:ΟΣ')])
      try {
        const s = h.state
        s.search.value = query
        await vue.nextTick()
        assert.deepEqual(Array.from(s.filteredPosts.value, post => post.slug), ['greek'])
        s.activeTag.value = 'Missing'
        await vue.nextTick()
        assert.equal(s.filteredPosts.value.length, 0)
        const suggestion = listSuggestions(s).find(item => item.kind === kind)
        assert.ok(suggestion, `${JSON.stringify(query)} must suggest the loaded ${kind}`)
        s.selectSearchSuggestion(suggestion)
        await vue.nextTick()
        assert.deepEqual(Array.from(s.filteredPosts.value, post => post.slug), ['greek'])
        assert.equal(s.search.value, query)
        assert.equal(s.searchHistory.value.length, 0)
        assert.equal(s.posts.value.length, 1)
      } finally { h.close() }
    }
  }
})

test('loaded search rejects incomplete surrogate queries instead of matching malformed summaries', async () => {
  const h = harness([{ ...row('malformed', 'lixq'), title: 'before \ud83d after', summary: '' }])
  try {
    h.state.search.value = '\ud83d'
    await vue.nextTick()
    assert.deepEqual(Array.from(h.state.filteredPosts.value), [])
    assert.equal(highlightSearchText('before \ud83d after', '\ud83d').some(part => part.matched), false)
  } finally { h.close() }
})

test('search matches loaded article author names and highlights author text without requesting more summaries', async () => {
  const h = harness([row('first', 'tangwz'), row('second', 'lixq')])
  try {
    h.state.search.value = 'tangwz'
    await vue.nextTick()
    assert.deepEqual(Array.from(h.state.filteredPosts.value, post => post.slug), ['first'])
    assert.equal(h.state.posts.value.length, 2)
    assert.match(descriptor.template.content, /<span class="post-author" data-search-location="作者"><BlogSearchHighlight :text="authorName\(post\.author\)" :query="search" @ready="scheduleSearchLocations" \/><\/span>/)
    const template = compileTemplate({ source: descriptor.template.content, filename: 'BlogListView.vue', id: 'stage16-search', compilerOptions: { bindingMetadata: script.bindings } })
    assert.deepEqual(template.errors, [])
  } finally { h.close() }
})

test('search author index follows profile-name updates and remains composable with tag filters', async () => {
  const h = harness([row('one', 'lixq', 'Travel'), row('two', 'tangwz', 'Notes')])
  try {
    h.state.search.value = 'lixq'
    h.state.activeTag.value = 'Travel'
    await vue.nextTick()
    assert.deepEqual(Array.from(h.state.filteredPosts.value, post => post.slug), ['one'])

    h.coupleProfile.value = { name1: 'Alice', name2: 'Beatrice' }
    h.state.search.value = 'beatrice'
    await vue.nextTick()
    assert.deepEqual(Array.from(h.state.filteredPosts.value, post => post.slug), ['one'])

    h.state.search.value = 'lixq'
    await vue.nextTick()
    assert.deepEqual(Array.from(h.state.filteredPosts.value), [])
  } finally { h.close() }
})

test('search matches individual tag labels, not their storage separators, but keeps literal commas in summaries', () => {
  const h = harness([
    row('separate', 'tangwz', 'Road,Trip'),
    { ...row('literal', 'lixq'), summary: 'Road,Trip' },
  ])
  try {
    const matches = query => {
      h.state.search.value = query
      return Array.from(h.state.filteredPosts.value, post => post.slug)
    }
    assert.deepEqual(matches('road,trip'), ['literal'])
    assert.deepEqual(matches(','), ['literal'])
    h.state.activeTag.value = 'Road'
    assert.deepEqual(matches(' tri '), ['separate'])
    assert.deepEqual(matches('road,trip'), [])
  } finally { h.close() }
})

for (const kind of ['collection', 'tag']) {
  test(`choosing an empty-result ${kind} suggestion replaces the conflicting filter and keeps the query`, async () => {
    const h = harness([row('trip', 'lixq', 'Road,系列:Road'), row('other', 'tangwz', 'Home,系列:Home')])
    try {
      const s = h.state
      s.search.value = ' road '
      if (kind === 'collection') s.activeTag.value = 'Home'
      else s.selectedCollection.value = '系列:Home'
      await vue.nextTick()
      assert.equal(s.filteredPosts.value.length, 0)
      const suggestion = listSuggestions(s).find(item => item.kind === kind)
      assert.ok(suggestion)
      s.selectSearchSuggestion(suggestion)
      await vue.nextTick()
      assert.deepEqual(Array.from(s.filteredPosts.value, post => post.slug), ['trip'])
      assert.equal(s.activeTag.value, kind === 'tag' ? 'Road' : '')
      assert.equal(s.selectedCollection.value, kind === 'collection' ? '系列:Road' : '')
      assert.equal(s.search.value, ' road ')
      assert.equal(s.searchHistory.value.length, 0)
      assert.equal(listSuggestions(s).length, 0)
    } finally { h.close() }
  })
}

test('desktop suggestion selection restores search focus after the suggestion disappears', async () => {
  for (const kind of ['tag', 'collection']) {
    const h = harness([row('trip', 'lixq', 'Road,系列:Road')])
    try {
      const s = h.state
      let focused = 0
      s.searchInput.value = { focus() { focused++; assert.equal(listSuggestions(s).length, 0) } }
      s.search.value = ' road '
      s.activeTag.value = 'Missing'
      await vue.nextTick()
      const suggestion = listSuggestions(s).find(item => item.kind === kind)
      assert.ok(suggestion)
      s.selectSearchSuggestion(suggestion)
      await vue.nextTick()
      assert.equal(focused, 1, `${kind} selection must not leave focus on a removed button`)
      assert.equal(s.search.value, ' road ')
      assert.equal(s.filteredPosts.value[0].slug, 'trip')
      assert.equal(s.searchHistory.value.length, 0)
    } finally { h.close() }
  }
})

test('queued suggestion focus does not leave the mobile filter toggle or outlive the search view', async () => {
  for (const mobile of [false, true]) {
    const h = harness([row('trip', 'lixq', 'Road')])
    let inputFocus = 0, toggleFocus = 0
    const s = h.state
    s.searchInput.value = { focus() { inputFocus++ } }
    s.filterToggle.value = { focus() { toggleFocus++ }, closest: () => null }
    s.mobileLayout.value = mobile
    s.filtersOpen.value = mobile
    s.search.value = 'road'
    s.activeTag.value = 'Missing'
    await vue.nextTick()
    s.selectSearchSuggestion(listSuggestions(s)[0])
    h.close()
    await vue.nextTick()
    assert.equal(inputFocus, 0)
    assert.equal(toggleFocus, mobile ? 1 : 0)
    if (mobile) assert.equal(s.filtersOpen.value, false)
  }
})

test('selecting a loaded tag suggestion clears the archive filter and retains the keyword', async () => {
  const h = harness([row('trip', 'lixq', 'Road')])
  try {
    const s = h.state
    s.search.value = 'road'
    s.activeTag.value = 'Missing'
    await vue.nextTick()
    await s.openArchive()
    s.archiveFilter.value = { year: 2025, month: null }
    assert.equal(s.archiveFiltering.value, true)
    assert.equal(s.search.value, 'road')
    const suggestion = listSuggestions(s).find(item => item.kind === 'tag' && item.value === 'Road')
    assert.ok(suggestion)
    s.selectSearchSuggestion(suggestion)
    await vue.nextTick()
    assert.equal(s.archiveFiltering.value, false)
    assert.equal(s.search.value, 'road')
    assert.equal(s.activeTag.value, 'Road')
  } finally { h.close() }
})

test('returning before URL sync keeps the suggestion and does not revive the previous collection', async () => {
  const posts = [row('trip', 'lixq', 'Road'), row('other', 'tangwz', '系列:Home')]
  const h = harness(posts, { listPath: '/blog?q=road&collection=系列:Home', search: 'road' })
  let snapshot
  try {
    const s = h.state
    assert.equal(s.selectedCollection.value, '系列:Home')
    s.selectSearchSuggestion(listSuggestions(s).find(item => item.kind === 'tag'))
    await vue.nextTick()
    assert.equal(s.filteredPosts.value.length, 1)
    snapshot = h.leave()
  } finally { h.close() }
  const back = harness(posts, snapshot)
  try {
    assert.equal(back.state.selectedCollection.value, '')
    assert.equal(back.state.activeTag.value, 'Road')
    assert.equal(back.state.filteredPosts.value[0].slug, 'trip')
  } finally { back.close() }
})

test('Block72 match modes tokenize bounded query and compose with every explicit field scope', async () => {
  const h = harness([
    { ...row('split', 'lixq', 'Travel'), title: 'Weekend journal', summary: 'quiet seaside trip' },
    { ...row('title', 'tangwz', 'Notes'), title: 'Seaside travel', summary: 'quiet journal' },
    { ...row('author', 'lixq', 'Notes'), title: 'Weekend', summary: 'quiet journal' },
  ])
  try {
    const s = h.state
    const slugs = () => Array.from(s.filteredPosts.value, post => post.slug)
    s.search.value = 'weekend seaside'
    assert.deepEqual(slugs(), []) // phrase is the legacy literal-substring default
    s.searchMode.value = 'all'
    assert.deepEqual(slugs(), ['split'])
    s.searchMode.value = 'any'
    assert.deepEqual(slugs(), ['split', 'title', 'author'])
    s.searchScope.value = 'title'
    assert.deepEqual(slugs(), ['split', 'title', 'author'])
    s.searchScope.value = 'summary'
    assert.deepEqual(slugs(), ['split'])
    s.searchScope.value = 'tags'
    assert.deepEqual(slugs(), [])
    s.searchScope.value = 'author'
    s.search.value = 'TANGWZ'
    assert.deepEqual(slugs(), ['title'])
    s.searchMode.value = 'phrase'
    s.searchScope.value = 'all'
    s.search.value = 'seaside trip'
    assert.deepEqual(slugs(), ['split'])
    s.search.value = ''
    s.searchMode.value = 'advanced'
    s.searchClauses.value = [{ value: 'seaside', field: 'summary', excluded: false }, { value: 'weekend', field: 'title', excluded: true }]
    assert.deepEqual(slugs(), []) // the conjunction of positive and exclusion clauses is intentional
    s.searchClauses.value = [{ value: 'seaside', field: 'summary', excluded: false }]
    assert.deepEqual(slugs(), ['split'])
    assert.equal(s.posts.value.length, 3, 'search refinements only inspect currently loaded summaries')
  } finally { h.close() }
})

test('Block104 any-word searches ignore empty tokens introduced by Unicode compatibility folding', async () => {
  const posts = [
    { ...row('plain', 'tangwz'), title: 'Plain text', summary: 'No accented content' },
    { ...row('second', 'lixq'), title: 'Weekend journal', summary: 'quiet trip' },
  ]
  for (const query of ['¨', '¯', '´', '゛']) {
    const h = harness(posts, { listPath: `/blog?q=${encodeURIComponent(query)}&match=any`, search: query })
    try {
      const s = h.state
      assert.equal(s.search.value, query)
      for (const field of ['all', 'title', 'summary', 'tags', 'author']) {
        s.searchScope.value = field
        assert.deepEqual(Array.from(s.filteredPosts.value, post => post.slug), [], `${JSON.stringify(query)} in ${field} must not match an empty token`)
      }
      s.searchScope.value = 'all'
      s.search.value = `${query} Plain`
      assert.deepEqual(Array.from(s.filteredPosts.value, post => post.slug), ['plain'], 'a genuine any-word match still qualifies')
      s.searchMode.value = 'all'
      assert.deepEqual(Array.from(s.filteredPosts.value, post => post.slug), [], 'all-word mode still requires the nonempty accent token')
      s.search.value = ''
      assert.equal(s.filteredPosts.value.length, posts.length, 'a genuinely empty query keeps ordinary browsing')
      await vue.nextTick()
      assert.equal(s.posts.value, posts, 'matching neither replaces nor reorders loaded summaries')
      assert.equal(h.storage.size, 0, 'filter evaluation does not persist search history')
      assert.deepEqual(h.calls, [], 'filter evaluation does not discover pages or load article bodies')
    } finally { h.close() }
  }
})

test('Block104 Unicode token cleanup preserves real accent tokens and literal phrase semantics', () => {
  for (const [query, accent] of [['¨', '̈'], ['¯', '̄'], ['´', '́'], ['゛', '゙']]) {
    const posts = [
      { ...row('plain', 'tangwz'), title: 'Plain', summary: '' },
      { ...row('bare', 'tangwz'), title: 'Plain', summary: accent },
      { ...row('spaced', 'tangwz'), title: 'Plain', summary: `before ${accent} after` },
    ]
    const h = harness(posts)
    try {
      const s = h.state
      s.search.value = query
      const slugs = () => Array.from(s.filteredPosts.value, post => post.slug)
      assert.deepEqual(slugs(), ['spaced'], 'phrase mode keeps the whitespace introduced by NFKC')
      for (const mode of ['any', 'all', 'advanced']) {
        s.searchMode.value = mode
        assert.deepEqual(slugs(), ['bare', 'spaced'], `${mode} keeps the actual combining-mark token`)
      }
      s.searchMode.value = 'any'
      s.searchClauses.value = [{ field: 'summary', value: 'before', excluded: true }]
      assert.deepEqual(slugs(), ['bare'], 'additional exclusion clauses retain their semantics')
    } finally { h.close() }
  }
})

test('Block72 modes and scopes restore from URLs, synchronize while preserving unrelated query/hash and clear to defaults', async () => {
  const h = harness([row('one', 'lixq')], { listPath: '/blog?q=Alpha&match=all&in=title&keep=yes#saved', search: 'Alpha', activeTag: '', selectedCollection: '' })
  try {
    const s = h.state
    assert.equal(s.searchMode.value, 'all')
    assert.equal(s.searchScope.value, 'title')
    s.searchMode.value = 'any'
    s.searchScope.value = 'author'
    await s.syncQuery()
    assert.deepEqual({ ...h.route.query }, { q: 'Alpha', match: 'any', in: 'author', keep: 'yes', tag: undefined, saved: undefined, collection: undefined })
    assert.equal(h.route.hash, '#saved')
    s.resetFilters()
    await s.syncQuery()
    assert.equal(s.searchMode.value, 'phrase')
    assert.equal(s.searchScope.value, 'all')
    assert.equal(s.searchOrder.value, 'loaded')
    assert.equal(s.searchClauses.value.length, 0)
    assert.deepEqual({ ...h.route.query }, { q: undefined, keep: 'yes', tag: undefined, saved: undefined, collection: undefined })
  } finally { h.close() }
})

test('Block72 advanced clauses and loaded ordering survive a pre-debounce article round trip and shared URL', async () => {
  const posts = [row('second', 'tangwz', 'Travel'), row('first', 'lixq', 'Notes')]
  const where = JSON.stringify([{ value: 'Travel', field: 'tags', excluded: true }])
  const h = harness(posts, { listPath: `/blog?match=advanced&where=${encodeURIComponent(where)}#results` })
  let snapshot
  try {
    assert.equal(h.state.searchMode.value, 'advanced')
    assert.deepEqual(Array.from(h.state.filteredPosts.value, p => p.slug), ['first'])
    h.state.searchOrder.value = 'title'
    snapshot = h.leave()
    assert.equal(snapshot.refinements.match, 'advanced')
    assert.equal(snapshot.refinements.sort, 'title')
    assert.equal(snapshot.refinements.where, where)
  } finally { h.close() }
  const back = harness(posts, snapshot)
  try {
    assert.equal(back.state.searchMode.value, 'advanced')
    assert.equal(back.state.searchOrder.value, 'title')
    assert.deepEqual(Array.from(back.state.filteredPosts.value, p => p.slug), ['first'])
    await back.state.syncQuery()
    assert.equal(back.route.query.sort, 'title')
    assert.equal(back.route.query.where, where)
    assert.equal(back.route.hash, '#results')
  } finally { back.close() }
})

test('search affordance describes all searchable loaded summary fields', () => {
  assert.match(source, /placeholder="搜索标题、摘要、标签或作者…"/)
  assert.match(script.content, /entry\.author !== author/)
  assert.match(script.content, /const author = foldSearchText\(authorName\(post\.author\)\)/)
  assert.match(script.content, /function foldSearchText\(value: string\): string[\s\S]*replaceAll\('ς', 'σ'\)/)
})
