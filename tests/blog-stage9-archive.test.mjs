import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import vm from 'node:vm'
import * as vue from 'vue'
import * as blogArchive from '../src/lib/blog-archive.ts'
import * as collections from '../src/lib/blog-collections.ts'
import { suggestLoadedBlogFilters } from '../src/lib/blog-search-suggestions.ts'
import {
  archiveMonths,
  getBlogArchiveDate,
  matchesBlogArchiveFilter,
  summarizeBlogArchive,
} from '../src/lib/blog-archive.ts'

const source = readFileSync(new URL('../src/views/BlogListView.vue', import.meta.url), 'utf8')
const archive = readFileSync(new URL('../src/components/BlogAnnualArchive.vue', import.meta.url), 'utf8')

test('annual archive counts only valid, unique loaded summary dates by local year and month', () => {
  const jan = new Date(2024, 0, 2).getTime()
  const feb = new Date(2024, 1, 2).getTime()
  const old = new Date(2023, 11, 31).getTime()
  assert.deepEqual(summarizeBlogArchive([
    { slug: 'a', created_at: jan },
    { slug: 'a', created_at: feb },
    { slug: 'b', created_at: feb },
    { slug: 'c', created_at: old },
    { slug: 'bad', created_at: 0 },
    { slug: 'bad-2', created_at: '2024-01-01' },
  ]), [
    { year: 2024, count: 2, months: [
      { month: 1, count: 1 }, { month: 2, count: 1 },
      ...Array.from({ length: 10 }, (_, index) => ({ month: index + 3, count: 0 })),
    ] },
    { year: 2023, count: 1, months: [
      ...Array.from({ length: 11 }, (_, index) => ({ month: index + 1, count: 0 })),
      { month: 12, count: 1 },
    ] },
  ])
  assert.deepEqual(getBlogArchiveDate(jan), { year: 2024, month: 1 })
  assert.equal(getBlogArchiveDate(Number.NaN), null)
})

test('archive month aggregation and filtering stay bounded to supplied summaries', () => {
  const posts = [
    { slug: 'jan', created_at: new Date(2024, 0, 1).getTime() },
    { slug: 'feb', created_at: new Date(2024, 1, 1).getTime() },
    { slug: 'other', created_at: new Date(2023, 1, 1).getTime() },
  ]
  assert.equal(archiveMonths(posts, 2024).find(item => item.month === 1)?.count, 1)
  assert.equal(archiveMonths(posts, null).find(item => item.month === 2)?.count, 2)
  assert.equal(matchesBlogArchiveFilter(posts[0], { year: 2024, month: 1 }), true)
  assert.equal(matchesBlogArchiveFilter(posts[1], { year: 2024, month: 1 }), false)
  assert.equal(matchesBlogArchiveFilter(posts[2], { year: null, month: 2 }), true)
  assert.equal(matchesBlogArchiveFilter({ slug: 'missing', created_at: null }, { year: null, month: null }), false)
})

test('archive component is a native accessible table with zero baseline and hover/focus titles', () => {
  const descriptor = parse(archive).descriptor
  const script = compileScript(descriptor, { id: 'stage9-archive' })
  const compiled = compileTemplate({
    source: descriptor.template.content,
    filename: 'BlogAnnualArchive.vue',
    id: 'stage9-archive',
    compilerOptions: { bindingMetadata: script.bindings },
  })
  assert.deepEqual(compiled.errors, [])
  assert.match(descriptor.template.content, /<select/)
  assert.match(descriptor.template.content, /aria-pressed/)
  assert.match(descriptor.template.content, /:title=/)
  assert.match(descriptor.template.content, />0<\/span>/)
  assert.match(archive, /:style.*width.*item\.count.*maximum/)
  assert.match(archive, /focus-visible.*archive-tooltip/)
})

test('real Vue list archive drilldown preserves existing filters and performs no navigation or fetch', async () => {
  const noop = () => {}
  const rows = [
    { slug: 'jan', title: 'needle', summary: '', tags: 'Topic,系列:Test', created_at: new Date(2024, 0, 1).getTime() },
    { slug: 'feb', title: 'needle', summary: '', tags: 'Topic,系列:Test', created_at: new Date(2024, 1, 1).getTime() },
  ]
  const route = vue.reactive({ name: 'blog', fullPath: '/blog?q=needle&tag=Topic&collection=系列:Test&saved=1', hash: '#keep', query: { q: 'needle', tag: 'Topic', collection: '系列:Test', saved: '1', custom: 'keep' } })
  const calls = []
  const imports = {
    vue: { ...vue, onMounted: noop, onUnmounted: noop },
    'vue-router': { useRoute: () => route, useRouter: () => ({ replace: (...args) => calls.push(args), resolve: () => ({ query: route.query }) }), onBeforeRouteLeave: noop },
    '@/components/BlogAnnualArchive.vue': { default: {} },
    '@/lib/blog-archive': blogArchive,
    '@/lib/blog-collections': collections,
    '@/lib/blog-collections-minimal': collections,
    '@/lib/blog-collection-browser': collections,
    '@/lib/blog-search-suggestions': { suggestLoadedBlogFilters },
    '@/lib/api': { fetchPosts: (...args) => { calls.push(args); return Promise.resolve({ posts: [], hasMore: false }) } },
    '@/config': { blogConfig: {}, coupleConfig: { names: [] } },
    '@/composables/useSiteConfig': { useSiteConfig: () => ({}) },
    '@/composables/useProfileHome': { useProfileHome: () => ({ homePath: '/' }) },
    '@/composables/useSiteSettings': { useSiteSettings: () => vue.ref(null) },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null) },
    '@/composables/usePausableInterval': { usePausableInterval: noop },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs: vue.ref(new Set(['jan', 'feb'])), sessionOnly: vue.ref(false), toggleBookmark: noop, removeBookmarks: noop }) },
    '@/composables/blogBrowseCache': { trackBlogBrowseNavigation: noop, takeBlogBrowseSnapshot: () => ({ posts: rows, listPath: '/blog', hasMore: true, nextOffset: 2 }), clearBlogBrowseSnapshot: noop, saveBlogBrowseSnapshot: noop },
  }
  const script = compileScript(parse(source).descriptor, { id: 'archive-behavior' })
  let testScript = script.content
    .replaceAll("import('@/components/BlogAnnualArchive.vue')", "Promise.resolve({ default: {} })")
    .replaceAll("import('@/lib/blog-archive')", "Promise.resolve(blogArchive)")
  testScript = testScript.replace('export default', 'module.exports.default =')
  const code = ts.transpileModule(testScript, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const module = { exports: {} }
  vm.runInNewContext(code, { module, exports: module.exports, blogArchive, AbortController, Date, setTimeout: () => 1, clearTimeout: noop, require(id) {
    if (id.endsWith('.vue')) return {}
    assert.ok(Object.hasOwn(imports, id), id)
    return imports[id]
  } })
  const scope = vue.effectScope()
  try {
    const state = scope.run(() => module.exports.default.setup({}, { expose: noop }))
    assert.equal(state.archivePanel.value, undefined, 'archive component remains unloaded until explicitly opened')
    await state.openArchive()
    assert.ok(state.archivePanel.value, `archive dynamic load failed: ${state.archiveError.value}`)
    state.archiveFilter.value = { year: 2024, month: 1 }
    await vue.nextTick()
    assert.deepEqual(Array.from(state.filteredPosts.value, post => post.slug), ['jan'])
    assert.equal(state.search.value, 'needle')
    assert.equal(state.activeTag.value, 'Topic')
    assert.equal(state.selectedCollection.value, '系列:Test')
    assert.equal(state.savedOnly.value, true)
    assert.equal(calls.length, 0)
    route.query = { ...route.query, q: 'other' }
    await vue.nextTick()
    assert.equal(state.archiveFiltering.value, false, 'external filter navigation clears the local drilldown')
    state.archiveFilter.value = { year: 2024, month: 2 }
    state.resetFilters()
    assert.equal(state.archiveFiltering.value, false)
  } finally { scope.stop() }
})

test('list integrates archive as loaded-scope local filtering without a fetch path or URL query key', () => {
  const descriptor = parse(source).descriptor
  const script = compileScript(descriptor, { id: 'stage9-list' })
  const compiled = compileTemplate({
    source: descriptor.template.content,
    filename: 'BlogListView.vue',
    id: 'stage9-list',
    compilerOptions: { bindingMetadata: script.bindings },
  })
  assert.deepEqual(compiled.errors, [])
  assert.match(source, /<details v-if="!loading && !errorText" class="archive-disclosure" @toggle="openArchive"/)
  assert.match(source, /<component :is="archivePanel" v-if="archivePanel" v-model="archiveFilter" :posts="posts" :partial="hasMore"/)
  assert.match(source, /import\('\@\/components\/BlogAnnualArchive\.vue'\)/)
  assert.match(source, /matchDate\(post, archiveFilter\.value\)/)
  assert.doesNotMatch(source, /^import\s+BlogAnnualArchive/m)
  assert.match(source, /clearArchiveFilter\(\)/)
  assert.doesNotMatch(source, /query: .*archive/)
})
