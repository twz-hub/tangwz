import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import MarkdownIt from 'markdown-it'
import ts from 'typescript'
import * as vue from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

const scripts = new Map()
const noop = () => {}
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
    'markdown-it': MarkdownIt,
    '@/lib/api': { ApiError, fetchPost },
    '@/lib/site-metadata': { articleMetadata: () => 200, errorMetadata: (_path, code) => code },
    '@/lib/seo': { applyMetadata: code => metadata.push(code) },
  }, { document, window: { requestAnimationFrame: () => 1 } })
  route.params.slug = 'essay'
  return { state, router, document, heading, metadata }
}

test('following a Chinese article heading retains query parameters and yields a directly shareable fragment', async () => {
  const { state, router, heading } = await article(noop)
  state.markdownRef.value = { contains: value => value === heading }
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

test('blog search covers later pages, keeps tags exact and follows the saved author profile', async () => {
  const profile = vue.ref({ name1: '第一位', name2: '第二位' })
  const makePost = (slug, title, tags, summary = '') => ({ slug, title, tags, summary })
  const initial = makePost('one', 'One', 'NoteBook')
  const offsets = []
  const state = setup('BlogListView', {
    'vue-router': { useRouter: () => ({}), useRoute: () => ({ query: {}, name: 'blog' }), onBeforeRouteLeave: noop },
    '@/composables/useSiteSettings': { useSiteSettings: () => vue.ref(null) },
    '@/composables/useSiteConfig': { useSiteConfig: () => ({}) },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => profile },
    '@/composables/usePausableInterval': { usePausableInterval: noop },
    '@/composables/blogBrowseCache': { trackBlogBrowseNavigation: noop, takeBlogBrowseSnapshot: () => ({ posts: [initial], nextOffset: 1, hasMore: true }) },
    '@/config': { blogConfig: {}, coupleConfig: { names: ['A', 'B'] } },
    '@/lib/api': { fetchPosts: async (_limit, offset) => {
      offsets.push(offset)
      return { posts: [initial, makePost('two', 'TWO', ' Notes , Music ', 'needle')], hasMore: false }
    } },
  }, { setTimeout: () => 1, clearTimeout: noop })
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

test('couple counts and quotes follow local calendar days through DST and skip animation under reduced motion', () => {
  const previousTZ = process.env.TZ
  process.env.TZ = 'America/New_York'
  try {
    let frames = 0
    const state = setup('CoupleView', {
      '@/config': { coupleConfig: { names: ['A', 'B'], anniversary: '2024-01-01', quotes: ['a', 'b', 'c'] } },
      '@/composables/useSiteSettings': { useSiteSettings: () => vue.ref(null) },
      '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null) },
      '@/composables/usePausableInterval': { usePausableInterval: noop }, '@/lib/api': {},
    }, { window: { matchMedia: () => ({ matches: true }), clearTimeout: noop }, cancelAnimationFrame: noop, requestAnimationFrame: () => ++frames })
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
