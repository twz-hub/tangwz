import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, compileStyle, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const source = readFileSync(new URL('../src/views/HomeView.vue', import.meta.url), 'utf8')
const script = compileScript(parse(source).descriptor, { id: 'home-latest-posts' }).content
const code = ts.transpileModule(script, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const flush = () => new Promise(resolve => setImmediate(resolve))
const post = (slug, author = 'tangwz') => ({
  slug, author, title: `Title ${slug}`, summary: `Summary ${slug}`, tags: '',
  created_at: 1797033600000, updated_at: 1797033600000,
})

function mount({ minimalMode = false } = {}) {
  const scope = vue.effectScope()
  const unmounted = [], calls = []
  const route = vue.reactive({ meta: { profile: 'tangwz' } })
  const minimal = vue.ref(minimalMode)
  const imports = {
    vue: { ...vue, onUnmounted: fn => unmounted.push(fn) },
    'vue-router': { useRoute: () => route },
    '@/composables/useSiteConfig': { resolveProfile: key => ({ name: key === 'lixq' ? 'Lixq' : 'Tangwz' }) },
    '@/composables/useMinimal': { useMinimal: () => ({ minimal, toggle: () => { minimal.value = !minimal.value } }) },
    '@/lib/home-appearance': {},
    '@/lib/home-widget-market': { DEFAULT_HOME_WIDGETS: ['music', 'podcast', 'countdown'], loadHomeWidgetPreferences: () => ['music', 'podcast', 'countdown'], saveHomeWidgetPreferences: () => true },
    '@/lib/api': { fetchPosts(limit, offset, signal) {
      const pending = Promise.withResolvers()
      calls.push({ limit, offset, signal, ...pending })
      return pending.promise
    } },
  }
  const module = { exports: {} }
  vm.runInNewContext(code, {
    module, exports: module.exports, AbortController,
    window: { matchMedia: () => ({ matches: true }) },
    require(id) {
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), id)
      return imports[id]
    },
  })
  const state = scope.run(() => module.exports.default.setup({}, { expose() {} }))
  return {
    state, calls, route, minimal,
    unmount() { scope.stop(); unmounted.forEach(fn => fn()) },
  }
}

test('home discovery requests only three public summaries and labels authors independently of the selected home', async () => {
  const page = mount()
  try {
    assert.equal(page.calls.length, 1)
    assert.equal(page.calls[0].limit, 3)
    assert.equal(page.calls[0].offset, 0)
    assert.equal(page.state.latestStatus.value, 'loading')
    page.calls[0].resolve({ posts: [post('one', 'lixq'), post('two'), post('three'), post('extra')], hasMore: true })
    await flush()
    assert.equal(page.state.latestStatus.value, 'ready')
    assert.deepEqual(Array.from(page.state.latestPosts.value, item => item.slug), ['one', 'two', 'three'])
    assert.equal(page.calls.length, 1, 'discovery must not walk further summary pages')
    assert.equal(page.state.articleAuthor('lixq'), 'Lixq')
    assert.equal(page.state.articleAuthor('tangwz'), 'Tangwz')
    assert.equal(page.state.articleAuthor('unrecognized'), '博客作者')
    assert.match(page.state.articleDate(0), /^1970\.01\.01$/)
    for (const invalid of [-1, NaN, Infinity, 9e20]) assert.equal(page.state.articleDate(invalid), '')
    assert.match(page.state.articleDate(post('one').created_at), /^\d{4}\.\d{2}\.\d{2}$/)
  } finally { page.unmount() }
})

test('recent cards skip unusable and duplicate slugs without pulling in a fourth result', async () => {
  for (const invalid of [null, post(''), post('.'), post('..'), post('bad\ud800'), post(' a'), post('x'.repeat(201)), post('夜🌙')]) {
    const page = mount()
    try {
      page.calls[0].resolve({ posts: [post('夜🌙'), invalid, post('third'), post('extra')] })
      await flush()
      assert.deepEqual(Array.from(page.state.recommendedPosts.value, item => item?.slug), ['夜🌙', 'third'])
      assert.equal(page.state.latestStatus.value, 'ready')
      assert.equal(page.calls.length, 1)
    } finally { page.unmount() }
  }
})

test('empty discovery and a failed request remain distinct and do not invent articles', async () => {
  const empty = mount()
  empty.calls[0].resolve({ posts: [], hasMore: false })
  await flush()
  assert.equal(empty.state.latestStatus.value, 'empty')
  assert.equal(empty.state.latestPosts.value.length, 0)
  empty.unmount()

  const failed = mount()
  failed.calls[0].reject(new Error('offline'))
  await flush()
  assert.equal(failed.state.latestStatus.value, 'error')
  assert.equal(failed.state.latestPosts.value.length, 0)
  assert.equal(failed.calls.length, 1)
  failed.unmount()
})

test('failed bounded discovery can be explicitly retried and records response receipt, not publication time', async () => {
  const page = mount()
  try {
    page.calls[0].reject(new Error('offline'))
    await flush()
    assert.equal(page.state.latestStatus.value, 'error')
    assert.equal(page.state.latestReadAt.value, 0)
    page.state.retryLatestPosts()
    assert.equal(page.calls.length, 2)
    assert.equal(page.calls[1].limit, 3)
    assert.equal(page.calls[1].offset, 0)
    assert.equal(page.state.latestRetrying.value, true)
    page.calls[1].resolve({ posts: [post('retry')], hasMore: true })
    await flush()
    assert.equal(page.state.latestStatus.value, 'ready')
    assert.ok(page.state.latestReadAt.value > 0)
    assert.equal(page.state.latestRetrying.value, false)
    assert.equal(page.calls.length, 2, 'retry does not walk later pages')
  } finally { page.unmount() }
})

test('switching profiles cancels old discovery and ignores its late success and failure', async () => {
  const page = mount()
  try {
    const first = page.calls[0]
    page.route.meta.profile = 'lixq'
    await flush()
    assert.equal(first.signal.aborted, true)
    assert.equal(page.calls.length, 2)
    const second = page.calls[1]
    second.resolve({ posts: [post('current', 'lixq')], hasMore: false })
    await flush()
    first.resolve({ posts: [post('stale')], hasMore: false })
    await flush()
    assert.equal(page.state.latestPosts.value[0].slug, 'current')
    assert.equal(page.state.latestStatus.value, 'ready')

    page.route.meta.profile = 'tangwz'
    await flush()
    const third = page.calls[2]
    page.route.meta.profile = 'lixq'
    await flush()
    assert.equal(third.signal.aborted, true)
    third.reject(new Error('late failure'))
    await flush()
    assert.equal(page.state.latestStatus.value, 'loading')
    page.calls[3].resolve({ posts: [], hasMore: false })
    await flush()
    assert.equal(page.state.latestStatus.value, 'empty')
  } finally { page.unmount() }
})

test('minimal home skips discovery, cancels hidden work, and loads once when restored', async () => {
  const page = mount({ minimalMode: true })
  try {
    assert.equal(page.calls.length, 0)
    page.route.meta.profile = 'lixq'
    await flush()
    assert.equal(page.calls.length, 0, 'switching minimal profiles must not request invisible articles')
    page.minimal.value = false
    await flush()
    assert.equal(page.calls.length, 1)
    const hidden = page.calls[0]
    page.minimal.value = true
    await flush()
    assert.equal(hidden.signal.aborted, true)
    hidden.resolve({ posts: [post('hidden')], hasMore: false })
    await flush()
    assert.equal(page.state.latestPosts.value.length, 0)
    page.minimal.value = false
    await flush()
    assert.equal(page.calls.length, 2)
    page.calls[1].resolve({ posts: [post('visible')], hasMore: false })
    await flush()
    assert.equal(page.state.latestPosts.value[0].slug, 'visible')
    assert.equal(page.state.latestStatus.value, 'ready')
  } finally { page.unmount() }
})

test('leaving home aborts discovery and discards a response even if the transport ignores cancellation', async () => {
  const page = mount()
  const pending = page.calls[0]
  page.unmount()
  assert.equal(pending.signal.aborted, true)
  pending.resolve({ posts: [post('too-late')], hasMore: false })
  await flush()
  assert.equal(page.state.latestPosts.value.length, 0)
  assert.notEqual(page.state.latestStatus.value, 'ready')
})

test('latest article cards have clear boundaries with reduced-motion and keyboard-focus support', () => {
  const { descriptor } = parse(source)
  const style = compileStyle({ source: descriptor.styles[0].content, filename: 'HomeView.vue', id: 'home-latest-cards', scoped: true })
  assert.deepEqual(style.errors, [])
  assert.match(style.code, /\.latest-article[^}]*min-height:\s*100%/)
  assert.match(style.code, /\.latest-article[^}]*border:\s*1px solid var\(--home-ink-line\)/)
  assert.match(style.code, /\.latest-article\[data-v-home-latest-cards\]:focus-visible[^}]*border-color:\s*var\(--home-accent-focus\)/)
  assert.match(style.code, /\.latest-article\[data-v-home-latest-cards\]:hover[^}]*border-color:\s*color-mix/)
  assert.match(style.code, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.latest-article\[data-v-home-latest-cards\]\s*\{[^}]*transition:\s*none/)
})
