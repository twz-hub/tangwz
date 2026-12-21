import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as collections from '../src/lib/blog-collections.ts'
import { suggestLoadedBlogFilters } from '../src/lib/blog-search-suggestions.ts'
import vm from 'node:vm'
import * as vue from 'vue'
import { listSuggestions } from './helpers/blog-list-empty.mjs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const source = read('src/views/BlogListView.vue')
const descriptor = parse(source).descriptor
const script = compileScript(descriptor, { id: 'stage12-search' })
const template = compileTemplate({ source: descriptor.template.content, filename: 'BlogListView.vue', id: 'stage12-search', compilerOptions: { bindingMetadata: script.bindings } })

function harness(initial) {
  const scope = vue.effectScope(), unmounted = []
  const route = vue.reactive({ name: 'blog', fullPath: '/blog', query: {}, hash: '' })
  const imports = {
    vue: { ...vue, onMounted() {}, onUnmounted: fn => unmounted.push(fn) },
    'vue-router': { useRoute: () => route, useRouter: () => ({ replace() {}, resolve: () => ({ query: {} }) }), onBeforeRouteLeave() {} },
    '@/config': { blogConfig: {}, coupleConfig: { names: [] } },
    '@/lib/blog-collections': collections,
    '@/lib/blog-collections-minimal': collections,
    '@/lib/blog-collection-browser': collections,
    '@/lib/blog-search-suggestions': { suggestLoadedBlogFilters },
    '@/lib/blog-archive': {},
    '@/lib/api': { fetchPosts: async () => ({ posts: [], hasMore: false }) },
    '@/composables/useSiteConfig': { useSiteConfig: () => ({}) },
    '@/composables/useProfileHome': { useProfileHome: () => ({ homePath: '/' }) },
    '@/composables/useSiteSettings': { useSiteSettings: () => vue.ref(null) },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null) },
    '@/composables/usePausableInterval': { usePausableInterval() {} },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs: vue.ref(new Set()), sessionOnly: vue.ref(false), toggleBookmark() {}, removeBookmarks() {} }) },
    '@/composables/blogBrowseCache': { trackBlogBrowseNavigation() {}, takeBlogBrowseSnapshot: () => ({ posts: initial, listPath: '/blog', hasMore: false, nextOffset: initial.length }), clearBlogBrowseSnapshot() {}, saveBlogBrowseSnapshot() {} },
  }
  const module = { exports: {} }
  vm.runInNewContext(ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, {
    module, exports: module.exports, AbortController, Date, document: { addEventListener() {}, removeEventListener() {} },
    window: { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }), localStorage: { getItem: () => null, setItem() {}, removeItem() {} } },
    setTimeout: () => 1, clearTimeout() {},
    require(id) { if (id.endsWith('.vue')) return {}; assert.ok(Object.hasOwn(imports, id), id); return imports[id] },
  })
  const state = scope.run(() => module.exports.default.setup({}, { expose() {} }))
  return { state, close() { unmounted.forEach(fn => fn()); scope.stop() } }
}

test('no-result suggestions use only loaded tags and collections, deduplicate, and remain bounded', async () => {
  const h = harness([
    { slug: 'one', title: 'needle', summary: '', tags: 'Road,系列:Road Trip', created_at: 1000 },
    { slug: 'two', title: 'needle', summary: '', tags: 'road,专栏:Road Trip', created_at: 1000 },
    { slug: 'three', title: 'needle', summary: '', tags: 'Broad', created_at: 1000 },
  ])
  try {
    h.state.search.value = ' road '
    h.state.activeTag.value = 'Missing filter'
    await vue.nextTick()
    assert.deepEqual(Array.from(listSuggestions(h.state), item => ({ ...item })), [
      { kind: 'tag', label: 'Road', value: 'Road', count: 1 },
      { kind: 'collection', label: '系列 · Road Trip', value: '系列:Road Trip', count: 1 },
      { kind: 'collection', label: '专栏 · Road Trip', value: '专栏:Road Trip', count: 1 },
      { kind: 'tag', label: '系列:Road Trip', value: '系列:Road Trip', count: 1 },
      { kind: 'tag', label: '专栏:Road Trip', value: '专栏:Road Trip', count: 1 },
    ])
    h.state.search.value = 'needles'
    await vue.nextTick()
    assert.equal(listSuggestions(h.state).length, 0)
    h.state.search.value = 'x'.repeat(81)
    await vue.nextTick()
    assert.equal(listSuggestions(h.state).length, 0)
  } finally { h.close() }
})

test('the actual BlogList template wires compact typed suggestions without expanding search scope', () => {
  assert.deepEqual(template.errors, [])
  assert.match(script.content, /defineAsyncComponent<Component>\(\{\s*loader: \(\) => import\('@\/components\/BlogSearchHighlight\.vue'\)\.catch\(\(\) => BlogSearchTextFallback\)/)
  assert.doesNotMatch(script.content, /^import\s+BlogSearchHighlight/m)
  const empty = read('src/components/BlogListEmpty.vue')
  const { descriptor: emptyDescriptor } = parse(empty)
  assert.match(source, /<BlogListEmpty[^>]+:query="search"[^>]+:has-results="filteredPosts\.length > 0"/)
  assert.match(source, /@suggest="selectSearchSuggestion"/)
  assert.match(empty, /suggestLoadedBlogFilters\(query, false, props\.tags \?\? \[\], props\.collections \?\? \[\]\)/)
  assert.match(emptyDescriptor.template.content, /v-if="suggestions\.length" class="search-suggestions" aria-label="已加载标签建议"/)
  assert.match(emptyDescriptor.template.content, /@click="emit\('suggest', suggestion\)"/)
  assert.match(empty, /\.suggestion-chip[^}]*min-height: 48px/)
  assert.doesNotMatch(source, /suggestLoadedBlogFilters|searchSuggestions/)
  assert.match(descriptor.template.content, /feedLinksComponent/)
  assert.doesNotMatch(descriptor.template.content, /v-html/)
})

test('highlight component remains literal-text-only and budget-critical route functions move behind user intent', () => {
  const highlight = read('src/components/BlogSearchHighlight.vue')
  assert.match(highlight, /\{\{ part\.text \}\}/)
  assert.doesNotMatch(highlight, /v-html|innerHTML/)
  assert.match(source, /import\('\@\/components\/BlogAnnualArchive\.vue'\)/)
  assert.match(source, /import\('\@\/components\/BlogReadingYearReport\.vue'\)/)
  assert.match(source, /DISCOVERY_PAGE_LIMIT = 3/)
  assert.match(source, /requests\.abort\(\)/)
  assert.match(source, /collection: next\.collection \|\| undefined/)
})
