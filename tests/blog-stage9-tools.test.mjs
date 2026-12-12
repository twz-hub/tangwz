import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse, compileTemplate } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import MarkdownIt from 'markdown-it/browser'
import { paragraphAnchorId } from '../src/lib/blog-paragraph-anchor.ts'
import { applyMarkdownImageDimensions } from '../src/lib/markdown-image-size.ts'

const source = readFileSync(new URL('../src/views/BlogPostView.vue', import.meta.url), 'utf8')
const names = { compare: 'BlogCompareReading', gallery: 'BlogImageGallery', mindMap: 'BlogMindMap' }
const settle = async () => { await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
function harness(loader) {
  const unmounted = [], noop = () => {}, replacements = []
  const route = vue.reactive({ params: { slug: '' }, path: '/blog/', fullPath: '/blog/', query: { q: 'keep' }, hash: '' })
  const imports = {
    vue: { ...vue, onMounted: noop, onUnmounted: fn => unmounted.push(fn) },
    'vue-router': { useRoute: () => route, useRouter: () => ({ replace: async value => { replacements.push(value); route.hash = value.hash } }) },
    'markdown-it/browser': MarkdownIt,
    '@/lib/api': { ApiError: class extends Error {}, fetchPost: async slug => ({ post: { slug, title: slug, tags: '', created_at: 1, content_md: '' }, previous: null, next: null }) },
    '@/lib/markdown-image-size': { applyMarkdownImageDimensions },
    '@/lib/blog-paragraph-anchor': { paragraphAnchorId },
    '@/lib/blog-reading-memory': { readReadingMemory: () => ({ record: null, sessionOnly: false }), writeReadingMemory: () => false },
    '@/lib/site-metadata': { articleMetadata: noop, errorMetadata: noop }, '@/lib/seo': { applyMetadata: noop },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs: vue.ref(new Set()), sessionOnly: vue.ref(false), toggleBookmark: noop }) },
    ...Object.fromEntries(['BlogReadingMode', 'BlogPostTags', 'BlogBookmarkButton', 'BackTop', 'BlogPostInteractions', 'PageNav', 'Lightbox'].map(name => [`@/components/${name}.vue`, {}])),
  }
  let code = ts.transpileModule(compileScript(parse(source).descriptor, { id: 'tools9' }).content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
  for (const [tool, name] of Object.entries(names)) {
    const expression = `Promise.resolve().then(() => __importStar(require('@/components/${name}.vue')))`
    assert.ok(code.includes(expression), `Expected deferred ${name}`)
    code = code.replace(expression, `__loadTool('${tool}')`)
  }
  const window = { clearTimeout: noop, removeEventListener: noop, requestAnimationFrame: () => 1, cancelAnimationFrame: noop, matchMedia: () => ({ matches: false }) }
  const document = { getElementById: () => null }
  const module = { exports: {} }
  vm.runInNewContext(code, { module, exports: module.exports, AbortController, window, document, __loadTool: loader, require(id) { assert.ok(Object.hasOwn(imports, id), `Unexpected ${id}`); return imports[id] } })
  const scope = vue.effectScope(), state = scope.run(() => module.exports.default.setup({}, { expose: noop }))
  let stopped = false
  return { state, route, replacements, async navigate(slug) { route.params.slug = slug; await settle() }, stop() { if (stopped) return; stopped = true; unmounted.forEach(fn => fn()); scope.stop() } }
}

test('article tools load only after explicit action, reuse modules, switch exclusively and clear inline lightbox', async () => {
  const calls = []
  const h = harness(async tool => { calls.push(tool); return { default: { name: names[tool] } } })
  try {
    await h.navigate('essay')
    assert.deepEqual(calls, [])
    h.state.lightbox.value = { images: ['/image.webp'], index: 0 }
    await h.state.toggleArticleTool('gallery')
    assert.equal(h.state.lightbox.value, null)
    assert.equal(h.state.articleTool.value, 'gallery')
    assert.equal(h.state.articleTools.value.gallery.name, 'BlogImageGallery')
    await h.state.toggleArticleTool('compare')
    assert.equal(h.state.articleTool.value, 'compare')
    await h.state.toggleArticleTool('compare')
    assert.equal(h.state.articleTool.value, null)
    await h.state.toggleArticleTool('gallery')
    assert.deepEqual(calls, ['gallery', 'compare'])
    await h.navigate('replacement')
    assert.equal(h.state.articleTool.value, null)
  } finally { h.stop() }
})

test('article tool chunk failures allow retry; close, switch, route change and unmount invalidate late results', async () => {
  let calls = 0
  const h = harness(async () => { if (++calls === 1) throw new Error('chunk'); return { default: { name: 'Map' } } })
  try {
    await h.navigate('essay'); await h.state.toggleArticleTool('mindMap')
    assert.match(h.state.articleToolError.value, /重试/)
    assert.equal(h.state.articleTool.value, null)
    await h.state.toggleArticleTool('mindMap')
    assert.equal(h.state.articleTool.value, 'mindMap')
    assert.equal(h.state.articleToolError.value, '')
  } finally { h.stop() }
  for (const change of ['close', 'switch', 'route', 'unmount']) {
    const pending = deferred(), g = harness(tool => tool === 'gallery' ? pending.promise : Promise.resolve({ default: { name: 'Compare' } }))
    try {
      await g.navigate('essay')
      const work = g.state.toggleArticleTool('gallery')
      if (change === 'close') await g.state.toggleArticleTool('gallery')
      if (change === 'switch') await g.state.toggleArticleTool('compare')
      if (change === 'route') await g.navigate('other')
      if (change === 'unmount') g.stop()
      pending.resolve({ default: { name: 'Stale' } }); await work
      assert.equal(g.state.articleTools.value.gallery, undefined, change)
      assert.notEqual(g.state.articleTool.value, change === 'unmount' ? 'impossible' : 'gallery')
    } finally { g.stop() }
  }
})

test('article tool template compiles, binds real article identity and hides tools in print', () => {
  const descriptor = parse(source).descriptor
  const result = compileTemplate({ source: descriptor.template.content, filename: 'BlogPostView.vue', id: 'tools9', compilerOptions: { bindingMetadata: compileScript(descriptor, { id: 'tools9' }).bindings } })
  assert.deepEqual(result.errors, [])
  assert.match(source, /:body="markdownRef \?\? null"/)
  assert.match(source, /:content="post.content_md"/)
  assert.match(source, /@navigate="navigateMindMap"/)
  assert.match(source, /@media print[^}]*\.article-tool-entry[^}]*display: none/s)
  for (const name of Object.values(names)) assert.doesNotMatch(source, new RegExp(`^import .*${name}`, 'm'))
})
