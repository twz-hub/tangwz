import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import vm from 'node:vm'
import * as vue from 'vue'
import * as blogCollections from '../src/lib/blog-collections.ts'
import { suggestLoadedBlogFilters } from '../src/lib/blog-search-suggestions.ts'
import * as blogArchive from '../src/lib/blog-archive.ts'

const source = readFileSync(new URL('../src/views/BlogListView.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor
const script = compileScript(descriptor, { id: 'stage16-search' })
const compiled = ts.transpileModule(script.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const noop = () => {}

function harness(posts) {
  const scope = vue.effectScope()
  const mounted = [], unmounted = []
  const coupleProfile = vue.ref(null)
  const route = vue.reactive({ name: 'blog', path: '/blog', fullPath: '/blog', query: {}, hash: '' })
  const router = { replace: async ({ query }) => { route.query = query }, resolve: () => ({ query: {} }) }
  const imports = {
    'vue-router': { useRoute: () => route, useRouter: () => router, onBeforeRouteLeave: noop },
    '@/composables/useSiteSettings': { useSiteSettings: () => vue.ref(null) },
    '@/composables/useSiteConfig': { useSiteConfig: () => ({ name: 'Site', quote: '', avatar: '' }) },
    '@/composables/useProfileHome': { useProfileHome: () => ({ homePath: vue.computed(() => '/') }) },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => coupleProfile },
    '@/composables/usePausableInterval': { usePausableInterval: noop },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs: vue.ref(new Set()), sessionOnly: vue.ref(false), toggleBookmark: noop, removeBookmarks: noop }) },
    '@/composables/blogBrowseCache': { trackBlogBrowseNavigation: noop, takeBlogBrowseSnapshot: () => ({ listPath: '/blog', posts, nextOffset: posts.length, hasMore: false }), clearBlogBrowseSnapshot: noop, saveBlogBrowseSnapshot: noop },
    '@/config': { blogConfig: { since: '2020-01-01' }, coupleConfig: { names: ['Tangwz', 'Lixq'] } },
    '@/lib/blog-collections': blogCollections,
    '@/lib/blog-search-suggestions': { suggestLoadedBlogFilters },
    '@/lib/blog-archive': blogArchive,
    '@/lib/api': { fetchPosts: async () => ({ posts: [], hasMore: false }) },
  }
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, AbortController, Date,
    document: { addEventListener: noop, removeEventListener: noop },
    window: { matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }), localStorage: { getItem: () => null, setItem: noop, removeItem: noop } },
    setTimeout: () => 1, clearTimeout: noop,
    require(id) {
      if (id === 'vue') return { ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) }
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), `Missing test dependency: ${id}`)
      return imports[id]
    },
  })
  const state = scope.run(() => module.exports.default.setup({}, { expose: noop }))
  return { state, coupleProfile, close() { unmounted.forEach(fn => fn()); scope.stop() } }
}

const row = (slug, author, tags = 'Notes') => ({ slug, author, title: `${slug} title`, summary: '', tags, created_at: 1000 })

test('search matches loaded article author names and highlights author text without requesting more summaries', async () => {
  const h = harness([row('first', 'tangwz'), row('second', 'lixq')])
  try {
    h.state.search.value = 'tangwz'
    await vue.nextTick()
    assert.deepEqual(Array.from(h.state.filteredPosts.value, post => post.slug), ['first'])
    assert.equal(h.state.posts.value.length, 2)
    assert.match(descriptor.template.content, /<span class="post-author"><BlogSearchHighlight :text="authorName\(post\.author\)" :query="search" \/><\/span>/)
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

test('search affordance describes all searchable loaded summary fields', () => {
  assert.match(source, /placeholder="搜索标题、摘要、标签或作者…"/)
  assert.match(script.content, /entry\.author !== author/)
  assert.match(script.content, /authorName\(post\.author\)\.toLowerCase\(\)/)
})
