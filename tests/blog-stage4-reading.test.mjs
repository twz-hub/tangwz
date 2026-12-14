import { paragraphAnchorId } from '../src/lib/blog-paragraph-anchor.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import MarkdownIt from 'markdown-it/browser'
import ts from 'typescript'
import * as vue from 'vue'
import { applyMarkdownImageDimensions } from '../src/lib/markdown-image-size.ts'

const source = readFileSync(new URL('../src/views/BlogPostView.vue', import.meta.url), 'utf8')
const compiled = ts.transpileModule(compileScript(parse(source).descriptor, { id: 'blog-stage4-reading' }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const noop = () => {}
const summary = slug => ({ slug, title: slug, tags: '', summary: '', created_at: 1000 })
const post = (slug, content_md) => ({ ...summary(slug), content_md, updated_at: 1000 })
const response = article => ({ post: article, previous: null, next: null })

async function settle() {
  await vue.nextTick()
  await new Promise(resolve => setImmediate(resolve))
  await vue.nextTick()
}

function articleHarness(fetchPost, { failCode = false } = {}) {
  const scope = vue.effectScope()
  const mounted = [], unmounted = [], metadata = []
  const route = vue.reactive({ params: { slug: '' }, path: '/blog/', query: {}, hash: '' })
  const body = { contains: () => false }
  const elements = new Map()
  const clipboardWrites = []
  const document = {
    body, activeElement: body, documentElement: { scrollHeight: 0 },
    getElementById: id => elements.get(id) ?? null,
    createElement: tag => new FakeElement(tag),
  }
  const window = {
    innerHeight: 800, scrollY: 0,
    requestAnimationFrame: () => 1, cancelAnimationFrame: noop,
    addEventListener: noop, removeEventListener: noop,
    setTimeout, clearTimeout, matchMedia: () => ({ matches: false }),
  }
  class ResizeObserver { observe() {} disconnect() {} }
  const codeTools = { exports: {} }
  const navigator = { clipboard: { writeText: async value => { clipboardWrites.push(value) } } }
  const imports = {
    'vue-router': { useRoute: () => route, useRouter: () => ({ replace: async () => {} }) },
    'markdown-it/browser': MarkdownIt,
    '@/components/BlogReadingMode.vue': {},
    '@/components/BlogReadingSettings.vue': {},
    '@/components/BlogArticleSearch.vue': {},
    '@/lib/blog-article-search': { articleSearchQuery: value => typeof value === 'string' ? value : '' },
    'markdown-it': MarkdownIt,
    '@/lib/api': { ApiError: class ApiError extends Error {}, fetchPost, fetchPosts: async () => ({ posts: [], hasMore: false }) },
    '@/lib/markdown-image-size': { applyMarkdownImageDimensions },
    '@/lib/blog-recommendations': { rankLoadedBlogRecommendations: () => [] },
    '@/lib/blog-paragraph-anchor': { paragraphAnchorId },
    '@/lib/blog-reading-memory': { readReadingMemory: () => ({ record: null, sessionOnly: false }), writeReadingMemory: () => false },
    '@/lib/site-metadata': { articleMetadata: () => ({}), errorMetadata: () => ({}) },
    '@/lib/seo': { applyMetadata: value => metadata.push(value) },
    '@/components/BlogPostTags.vue': {}, '@/components/BlogBookmarkButton.vue': {},
    '@/components/BlogPostInteractions.vue': {},
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs: vue.shallowRef(new Set()), sessionOnly: vue.ref(false), toggleBookmark: noop }) },
    '@/components/BackTop.vue': {}, '@/components/Lightbox.vue': {}, '@/components/PageNav.vue': {},
  }
  let codeLoads = 0
  Object.defineProperty(imports, '@/lib/blog-code-blocks', { get() {
    codeLoads++
    if (failCode) throw Error('offline')
    const source = readFileSync(new URL('../src/lib/blog-code-blocks.ts', import.meta.url), 'utf8')
    vm.runInNewContext(ts.transpileModule(source, { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    } }).outputText, { exports: codeTools.exports, document, window, navigator })
    return codeTools.exports
  } })
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, AbortController, Date, setTimeout, clearTimeout, document, window,
    navigator,
    ResizeObserver, HTMLElement: class HTMLElement {}, Node: { DOCUMENT_POSITION_FOLLOWING: 4 },
    require(id) {
      if (id === 'vue') return { ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn), onBeforeUnmount: fn => unmounted.push(fn) }
      assert.ok(Object.hasOwn(imports, id), `Missing test dependency: ${id}`)
      return imports[id]
    },
  })
  const state = scope.run(() => module.exports.default.setup({}, { expose: noop }))
  return {
    state, route, body, document, clipboardWrites, metadata, get codeLoads() { return codeLoads },
    async navigate(slug, setupBody) {
      route.path = `/blog/${slug}`
      route.params.slug = slug
      if (setupBody) setupBody()
      await settle()
    },
    unmount() { for (const fn of unmounted) fn(); scope.stop() },
  }
}

class FakeElement {
  constructor(tag) {
    this.tagName = tag.toUpperCase()
    this.attributes = new Map()
    this.children = []
    this.listeners = new Map()
    this.disabled = false
    this.className = ''
    this.classList = {
      add: name => { this.classes.add(name) },
      remove: name => { this.classes.delete(name) },
      toggle: (name, enabled) => enabled ? this.classes.add(name) : this.classes.delete(name),
    }
    this.classes = new Set()
    this.path = { setAttribute: (name, value) => { this.path[name] = value } }
  }
  setAttribute(name, value) { this.attributes.set(name, value) }
  getAttribute(name) { return this.attributes.get(name) ?? null }
  addEventListener(name, callback) { this.listeners.set(name, callback) }
  appendChild(child) { this.children.push(child); return child }
  prepend(child) { this.children.unshift(child) }
  querySelector(selector) {
    if (selector === 'path' && this.tagName === 'BUTTON') return this.path
    if (selector === 'code') return this.code ?? this.children.find(child => child.tagName === 'CODE') ?? null
    if (selector === '.code-copy') return this.children.find(child => child.className === 'code-copy') ?? null
    return null
  }
}

function codeBlock(codeText) {
  const pre = new FakeElement('pre')
  const code = new FakeElement('code')
  code.textContent = codeText
  pre.code = code
  pre.querySelectorAll = selector => selector === 'pre' ? [pre] : []
  return { pre, code }
}

test('line numbers stay outside the original code text and copy preserves exact multiline bytes', async () => {
  const h = articleHarness(async slug => response(post(slug, '正文')))
  const original = 'const greeting = "你好"\n\nconsole.log(greeting)\n'
  const { pre, code } = codeBlock(original)
  const markdown = new FakeElement('div')
  markdown.querySelectorAll = selector => selector === 'pre' ? [pre] : []
  try {
    await h.navigate('copy', () => { h.state.markdownRef.value = markdown })
    const gutter = pre.children.find(child => child.className === 'code-lines')
    const numbers = gutter.children.find(child => child.className === 'code-line-numbers')
    assert.equal(numbers.textContent, '1\n2\n3')
    assert.equal(numbers.getAttribute('aria-hidden'), 'true')
    assert.equal(code.textContent, original, 'decoration must not alter the code node')
    assert.equal(pre.querySelectorAll('pre').length, 1)
    const button = pre.children.find(child => child.className === 'code-copy')
    assert.ok(button)
    assert.equal(button.getAttribute('aria-label'), '复制代码')
    await button.listeners.get('click')()
    assert.deepEqual(h.clipboardWrites, [original])
    assert.equal(code.textContent, original)
    assert.equal(button.getAttribute('aria-label'), '代码已复制')
  } finally { h.unmount() }
})

test('plain articles skip code tools, and chunk failure preserves raw code and reading navigation', async () => {
  const h = articleHarness(async slug => response(post(slug, '##\n\n正文')), { failCode: true })
  const { pre, code } = codeBlock('keep me')
  try {
    await h.navigate('plain', () => { h.state.markdownRef.value = { querySelectorAll: () => [] } })
    assert.equal(h.codeLoads, 0)
    const heading = h.state.renderedArticle.value.headings[0]
    assert.equal(heading.title, 'section')
    h.state.activeHeadingId.value = heading.id
    assert.equal(h.state.activeHeadingTitle.value, 'section')
    await h.navigate('with-code', () => { h.state.markdownRef.value = pre })
    assert.equal(h.codeLoads, 1)
    assert.equal(code.textContent, 'keep me')
    assert.equal(pre.querySelector('.code-copy'), null)
    assert.match(h.state.copyStatus.value, /手动选择/)
    assert.equal(h.state.preparingAnchor.value, false)
    assert.equal(h.state.errorText.value, '')
  } finally { h.unmount() }
})

test('reading stats use parsed visible text, count Chinese characters and Latin words separately, and exclude image bytes', async () => {
  const chineseAndEnglish = "中文阅读 Alpha beta's guide\n\n![ ](data:image/png;base64," + 'A'.repeat(50000) + ')'
  const h = articleHarness(async slug => response(post(slug, chineseAndEnglish)))
  try {
    await h.navigate('stats')
    assert.deepEqual({ ...h.state.renderedArticle.value.stats }, { hanCharacters: 4, latinWords: 3 })
    assert.equal(h.state.readMinutes.value, 1)
    assert.match(parse(source).descriptor.template.content, /renderedArticle\.stats\.hanCharacters[^\n]*字/)
    assert.match(parse(source).descriptor.template.content, /renderedArticle\.stats\.latinWords[^\n]*词/)
    assert.match(parse(source).descriptor.template.content, /约 \{\{ readMinutes \}\} 分钟/)
  } finally { h.unmount() }
})

test('built-in Markdown reference links and blockquotes render safely without pretending [^label] is a footnote', async () => {
  const content = '[Guide][docs]\n\n[docs]: https://example.com/reference "Reference"\n\n> Quoted source.\n\n[^not-a-plugin]\n\n<script>alert(1)</script>'
  const h = articleHarness(async slug => response(post(slug, content)))
  try {
    await h.navigate('references')
    const html = h.state.renderedArticle.value.html
    assert.match(html, /<a href="https:\/\/example\.com\/reference" title="Reference">Guide<\/a>/)
    assert.match(html, /<blockquote>/)
    assert.match(html, /\[\^not-a-plugin\]/)
    assert.doesNotMatch(html, /class="footnote|id="fn(?:ref)?-/)
    assert.doesNotMatch(html, /<script>/)
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
    assert.match(source, /\.markdown :deep\(a\) \{ color:/, 'rendered reference links share the article anchor style')
    assert.match(source, /\.markdown :deep\(blockquote\)/, 'actual rendered quotations retain their dedicated style')
  } finally { h.unmount() }
})
