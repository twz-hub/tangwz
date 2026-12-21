import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import vm from 'node:vm'
import { gzipSync } from 'node:zlib'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import MarkdownIt from 'markdown-it/browser'
import { paragraphAnchorId } from '../src/lib/blog-paragraph-anchor.ts'
import { applyMarkdownImageDimensions } from '../src/lib/markdown-image-size.ts'
import { collectClosure, ROUTE_ENTRIES } from '../scripts/check-performance-budget.mjs'
import { privateManifestPath } from '../scripts/private-build-manifest.mjs'

const source = readFileSync(new URL('../src/views/BlogPostView.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor
const noop = () => {}
const settle = async () => { await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }
function deferred() { let resolve; const promise = new Promise(yes => { resolve = yes }); return { promise, resolve } }
function harness(loader) {
  const mounted = [], unmounted = []
  const route = vue.reactive({ params: { slug: '' }, path: '/blog/', query: {}, hash: '' })
  const imports = {
    vue: { ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) },
    'vue-router': { useRoute: () => route, useRouter: () => ({}) },
    'markdown-it/browser': MarkdownIt,
    '@/lib/api': { ApiError: class extends Error {}, fetchPost: async slug => ({ post: { slug, title: slug, tags: '', created_at: 1, content_md: '## Title\n\nArticle text.' }, previous: null, next: null }) },
    '@/lib/markdown-image-size': { applyMarkdownImageDimensions },
    '@/lib/blog-recommendations': { rankLoadedBlogRecommendations: () => [] },
    '@/lib/blog-paragraph-anchor': { paragraphAnchorId },
    '@/lib/blog-reading-memory': { readReadingMemory: () => ({ record: null, sessionOnly: false }), writeReadingMemory: () => false },
    '@/lib/site-metadata': { articleMetadata: noop, errorMetadata: noop }, '@/lib/seo': { applyMetadata: noop },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs: vue.ref(new Set()), sessionOnly: vue.ref(false), toggleBookmark: noop }) },
    '@/components/BlogReadingSettings.vue': {}, '@/components/BlogArticleSearch.vue': {},
    '@/lib/blog-article-search': { articleSearchQuery: () => '' },
    ...Object.fromEntries(['BlogReadingMode', 'BlogPostTags', 'BlogBookmarkButton', 'BackTop', 'PageNav', 'Lightbox'].map(name => [`@/components/${name}.vue`, {}])),
  }
  let code = ts.transpileModule(compileScript(descriptor, { id: 'post-budget10' }).content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
  const expression = "Promise.resolve().then(() => __importStar(require('@/components/BlogPostInteractions.vue')))"
  assert.ok(code.includes(expression), 'Feedback implementation must remain an explicit dynamic import')
  code = code.replace(expression, '__loadInteractions()')
  const window = { clearTimeout: noop, addEventListener: noop, removeEventListener: noop, requestAnimationFrame: () => 1, cancelAnimationFrame: noop }
  const module = { exports: {} }
  vm.runInNewContext(code, { module, exports: module.exports, AbortController, window, __loadInteractions: loader, require(id) { assert.ok(Object.hasOwn(imports, id), `Unexpected static dependency ${id}`); return imports[id] } })
  const scope = vue.effectScope()
  const state = scope.run(() => module.exports.default.setup({}, { expose: noop }))
  let stopped = false
  return { state, mount() { mounted.forEach(fn => fn()) }, async navigate(slug) { route.params.slug = slug; await settle() }, stop() { if (stopped) return; stopped = true; unmounted.forEach(fn => fn()); scope.stop() } }
}

test('article feedback loads only on explicit open, suppresses duplicates and retains the mounted draft on collapse', async () => {
  const pending = deferred(), calls = []
  const h = harness(() => { calls.push('load'); return pending.promise })
  try {
    await h.state.toggleInteractions()
    await h.navigate('essay')
    h.mount()
    await settle()
    assert.deepEqual(calls, [])
    assert.match(h.state.renderedArticle.value.html, /Article text\./)
    assert.equal(h.state.renderedArticle.value.headings.length, 1)
    const work = h.state.toggleInteractions()
    assert.equal(h.state.interactionsLoading.value, true)
    await h.state.toggleInteractions()
    assert.deepEqual(calls, ['load'])
    pending.resolve({ default: { name: 'LocalFeedback' } }); await work
    assert.equal(h.state.interactionsPanel.value.name, 'LocalFeedback')
    assert.equal(h.state.interactionsOpen.value, true)
    assert.equal(h.state.interactionsActivated.value, true)
    await h.state.toggleInteractions()
    assert.equal(h.state.interactionsOpen.value, false)
    assert.equal(h.state.interactionsActivated.value, true, 'Collapse must not unmount an unsaved note')
    await h.state.toggleInteractions()
    assert.equal(h.state.interactionsOpen.value, true)
    assert.deepEqual(calls, ['load'])
    await h.navigate('other')
    assert.equal(h.state.interactionsOpen.value, false)
    assert.equal(h.state.interactionsActivated.value, false, 'Next article must not mount local state before explicit open')
    await h.state.toggleInteractions()
    assert.equal(h.state.interactionsActivated.value, true)
    assert.deepEqual(calls, ['load'], 'Loaded module can be reused across articles')
  } finally { h.stop() }
})

test('feedback chunk failure offers retry, and navigation or unmount cannot attach a stale panel', async () => {
  let calls = 0
  const h = harness(async () => { if (++calls === 1) throw new Error('offline'); return { default: { name: 'Recovered' } } })
  try {
    await h.navigate('essay'); await h.state.toggleInteractions()
    assert.match(h.state.interactionsError.value, /重试/)
    assert.equal(h.state.interactionsLoading.value, false)
    assert.equal(h.state.interactionsActivated.value, false)
    await h.state.toggleInteractions()
    assert.equal(h.state.interactionsError.value, '')
    assert.equal(h.state.interactionsOpen.value, true)
  } finally { h.stop() }
  for (const change of ['route', 'unmount']) {
    const old = deferred(), current = deferred()
    let requests = 0
    const g = harness(() => ++requests === 1 ? old.promise : current.promise)
    try {
      await g.navigate('essay')
      const staleWork = g.state.toggleInteractions()
      let currentWork
      if (change === 'route') {
        await g.navigate('other')
        assert.equal(g.state.interactionsLoading.value, false)
        currentWork = g.state.toggleInteractions()
      } else g.stop()
      old.resolve({ default: { name: 'Stale' } }); await staleWork
      assert.equal(g.state.interactionsPanel.value, undefined, change)
      assert.equal(g.state.interactionsActivated.value, false, change)
      if (currentWork) {
        assert.equal(g.state.interactionsLoading.value, true, 'Old finally must not clear a newer request')
        current.resolve({ default: { name: 'Current' } }); await currentWork
        assert.equal(g.state.interactionsPanel.value.name, 'Current')
        assert.equal(g.state.interactionsOpen.value, true)
      }
    } finally { g.stop() }
  }
})

test('article keeps direct Markdown, lazy image Lightbox, accessible feedback scope and existing body measurement', () => {
  const result = compileTemplate({ source: descriptor.template.content, filename: 'BlogPostView.vue', id: 'post-budget10', compilerOptions: { bindingMetadata: compileScript(descriptor, { id: 'post-budget10' }).bindings } })
  assert.deepEqual(result.errors, [])
  assert.match(source, /import\('markdown-it\/browser'\)/)
  assert.match(source, /const markdownParser = shallowRef<MarkdownItType>\(\)/)
  assert.match(source, /if \(!post\.value \|\| !md\) return/)
  assert.doesNotMatch(source, /^import MarkdownIt(?:\s|\{).*from 'markdown-it\/browser'/m)
  assert.doesNotMatch(source, /^import Lightbox from '@\/components\/Lightbox.vue'/m)
  assert.match(source, /await import\('@\/components\/Lightbox\.vue'\)/)
  assert.match(source, /defineAsyncComponent\(\(\) => import\('@\/components\/BlogReadingMode\.vue'\)\)/)
  assert.match(source, /const \[\{ default: MarkdownIt \}, \{ applyMarkdownImageDimensions \}, \{ paragraphAnchorId \}\] = await Promise\.all\(/)
  assert.match(source, /api = await import\('@\/lib\/api'\)/)
  assert.doesNotMatch(source, /^import \{[^\n]*(?:fetchPost|fetchPosts|applyMarkdownImageDimensions)/m)
  assert.match(descriptor.template.content, /<ArticleLightbox\s+v-if="lightbox && ArticleLightbox"/)
  assert.doesNotMatch(source, /^import .*BlogPostInteractions/m)
  assert.doesNotMatch(source, /^import .*BlogReadAloud/m)
  assert.match(source, /import\('@\/components\/BlogReadAloud\.vue'\)/)
  assert.doesNotMatch(source, /^import .*BlogShareCard/m)
  assert.match(source, /import\('@\/components\/BlogShareCard\.vue'\)/)
  assert.match(source, /v-html="renderedArticle.html"/)
  assert.match(source, /:disabled="interactionsLoading" :aria-expanded="interactionsOpen" @click="toggleInteractions"/)
  assert.match(source, /反馈与笔记仅保存在当前浏览器，不会上传；当前未开放公开评论/)
  assert.match(source, /v-if="interactionsActivated && interactionsPanel" v-show="interactionsOpen" :key="post.slug" :slug="post.slug" :title="post.title"/)
  assert.match(source, /ref="outlineRef" class="post-outline" @toggle="queueProgressUpdate"/)
  assert.match(source, /progressObserver.observe\(body\)/)
  assert.match(source, /@media print[^}]*\.interaction-entry[^}]*display: none/s)
})

// Source tests run before build. Main integration runs this gate after its fresh build:
// BLOG_STAGE10_BUILD=1 node --test tests/blog-stage10-post-budget.test.mjs
// Never use a previous artifact to claim this split's byte savings.
test('fresh build article cold JS stays within 114750 bytes and optional feedback/speech/share card remain outside every cold route', {
  skip: process.env.BLOG_STAGE10_BUILD !== '1' && 'Run explicitly after fresh integration build with BLOG_STAGE10_BUILD=1',
}, async () => {
  const manifest = JSON.parse(await readFile(privateManifestPath, 'utf8'))
  const articleKey = 'src/views/BlogPostView.vue'
  const deferredKeys = ['src/components/BlogPostInteractions.vue', 'src/components/BlogReadAloud.vue', 'src/components/BlogShareCard.vue']
  for (const key of deferredKeys) {
    assert.equal(manifest[key]?.isDynamicEntry, true)
    assert.ok(manifest[articleKey].dynamicImports?.includes(key), `${key} remains an explicit article import`)
  }
  const cold = new Set([...collectClosure(manifest, 'index.html'), ...collectClosure(manifest, articleKey)])
  for (const name of ['Lightbox', 'BackTop', 'blog-code-blocks']) {
    const chunk = Object.values(manifest).find(entry => entry.name === name)
    assert.ok(chunk, `${name} has a separate chunk`)
    for (const file of [chunk.file, ...(chunk.css ?? [])]) assert.ok(!cold.has(file), `${file} stays deferred`)
  }
  const totals = { js: 0, css: 0 }
  for (const file of cold) {
    const type = file.endsWith('.js') ? 'js' : file.endsWith('.css') ? 'css' : null
    if (type) totals[type] += gzipSync(await readFile(resolve('site-dist', file))).byteLength
  }
  assert.ok(totals.js <= 114_750, `Article cold JS ${totals.js} exceeds unchanged 114750-byte limit`)
  assert.ok(totals.css <= 12_750, `Article cold CSS ${totals.css} exceeds unchanged 12750-byte limit`)
  for (const name of ROUTE_ENTRIES) {
    const files = new Set([...collectClosure(manifest, 'index.html'), ...collectClosure(manifest, `src/views/${name}.vue`)])
    for (const key of deferredKeys) {
      assert.equal(files.has(manifest[key].file), false, `${name} must not statically load ${key}`)
      for (const css of manifest[key].css ?? []) assert.equal(files.has(css), false, `${name} must not statically load ${key} CSS`)
    }
  }
  console.log(JSON.stringify({ articleCold: totals, jsSafetyRoom: 114_750 - totals.js }))
})
