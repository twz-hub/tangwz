import * as blogCollections from '../src/lib/blog-collections.ts'
import { suggestLoadedBlogFilters } from '../src/lib/blog-search-suggestions.ts'
import * as blogArchive from '../src/lib/blog-archive.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import { renderToString } from '@vue/server-renderer'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const source = read('src/views/BlogListView.vue')
const descriptor = parse(source).descriptor
const script = compileScript(descriptor, { id: 'stage6-search' })
const highlightSource = read('src/components/BlogSearchHighlight.vue')
const transpile = text => ts.transpileModule(text, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
} }).outputText
function evaluate(text, imports, globals = {}) {
  const module = { exports: {} }
  vm.runInNewContext(transpile(text), { module, exports: module.exports, ...globals, require(id) {
    assert.ok(Object.hasOwn(imports, id), `Unexpected import ${id}`)
    return imports[id]
  } })
  return module.exports
}
const helpers = evaluate(read('src/lib/blog-search-highlight.ts'), {})
const noop = () => {}
const settle = async () => { await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }
export function harness({ query = {}, loadHighlight } = {}) {
  const mounted = [], unmounted = [], calls = [], focus = [], document = { activeElement: null }
  const scope = vue.effectScope()
  const route = vue.reactive({ name: 'blog', fullPath: Object.keys(query).length ? `/blog?${new URLSearchParams(query)}` : '/blog', query, hash: '#keep' })
  const initial = [{ slug: 'one', title: 'Alpha <script>', summary: 'ALPHA [a-z]+', tags: 'Notes,Notebook' }]
  const savedSlugs = vue.ref(new Set())
  const imports = {
    vue: { ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) },
    'vue-router': { useRoute: () => route, useRouter: () => ({ replace: async next => { route.query = next.query }, resolve: () => ({ query: {} }) }), onBeforeRouteLeave: noop },
    '@/config': { blogConfig: {}, coupleConfig: { names: ['A', 'B'] } },
    '@/lib/blog-collections': blogCollections,
    '@/lib/blog-collections-minimal': blogCollections,
    '@/lib/blog-collection-browser': blogCollections,
    '@/lib/blog-search-suggestions': { suggestLoadedBlogFilters },
    '@/lib/blog-archive': blogArchive,
    '@/lib/api': { fetchPosts: async (_limit, offset) => { calls.push(offset); return { posts: [{ slug: `page-${offset}`, title: 'Alpha', summary: '', tags: '' }], hasMore: true } } },
    '@/composables/useSiteConfig': { useSiteConfig: () => ({}) },
    '@/composables/useProfileHome': { useProfileHome: () => ({ homePath: '/' }) },
    '@/composables/useSiteSettings': { useSiteSettings: () => vue.ref(null) },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null) },
    '@/composables/usePausableInterval': { usePausableInterval: noop },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs, sessionOnly: vue.ref(false), toggleBookmark: noop, removeBookmarks: noop }) },
    '@/composables/blogBrowseCache': { trackBlogBrowseNavigation: noop, clearBlogBrowseSnapshot: noop, saveBlogBrowseSnapshot: noop,
      takeBlogBrowseSnapshot: () => ({ listPath: '/blog', posts: initial, nextOffset: 1, hasMore: true }) },
    '@/lib/blog-search-highlight': helpers,
  }
  for (const name of ['SocialLinks', 'PageFooter', 'EmptyState', 'BlogPostTags', 'BlogBookmarkButton', 'BlogSearchHighlight']) imports[`@/components/${name}.vue`] = {}
  if (loadHighlight) Object.defineProperty(imports, '@/components/BlogSearchHighlight.vue', { get: loadHighlight })
  const component = evaluate(script.content, imports, {
    AbortController, Date, setTimeout: () => 1, clearTimeout: noop,
  }).default
  const state = scope.run(() => component.setup({}, { expose: noop }))
  state.searchInput.value = { focus() { focus.push('input') } }
  for (const fn of mounted) fn()
  return { state, focus, calls, savedSlugs, route, document, stop() { for (const fn of unmounted) fn(); scope.stop() } }
}
function keyEvent(key, extra = {}) {
  return { key, prevented: false, stopped: false, preventDefault() { this.prevented = true }, stopPropagation() { this.stopped = true }, ...extra }
}

test('literal Unicode highlighting preserves all source text and never treats markup or regex characters as code', async () => {
  const component = evaluate(compileScript(parse(highlightSource).descriptor, { id: 'safe-highlight', inlineTemplate: true }).content,
    { vue, '@/lib/blog-search-highlight': helpers }).default
  for (const [text, query, expected] of [
    ['Alpha ALPHA alpha', 'aLpHa', ['Alpha', 'ALPHA', 'alpha']],
    ['before <script>alert(1)</script> after', '<SCRIPT>', ['<script>']],
    ['literal [a-z]+ (x).* $1 \\ and [A-Z]+', '[a-z]+', ['[a-z]+', '[A-Z]+']],
    ['你好世界，你好', '你好', ['你好', '你好']],
    ['Café café', 'café', ['Café', 'café']],
    ['İstanbul ISTANBUL 😀😀', 'istanbul', ['ISTANBUL']],
    ['İstanbul', 'i', ['İ']],
    ['ΟΣ ος', 'ος', ['ΟΣ', 'ος']],
    ['x😀😀y', '😀', ['😀', '😀']],
  ]) {
    const parts = helpers.highlightSearchText(text, query)
    assert.equal(parts.map(part => part.text).join(''), text)
    assert.deepEqual(Array.from(parts.filter(part => part.matched), part => part.text), expected)
    const html = await renderToString(vue.createSSRApp(component, { text, query }))
    assert.equal((html.match(/<mark /g) ?? []).length, expected.length)
    assert.doesNotMatch(html, /<script>|<img |onerror=/)
    if (query === '<SCRIPT>') assert.match(html, /&lt;script&gt;/)
  }
  assert.doesNotMatch(highlightSource, /v-html|innerHTML|RegExp/)
})

test('blank filters skip the highlighter and failed imports preserve escaped title, summary and author', async () => {
  let calls = 0
  const list = harness({ loadHighlight() { calls++; throw Error('offline') } })
  try {
    for (const query of ['', '   ', 'text']) {
      list.state.search.value = query
      const component = list.state.BlogSearchHighlight.value
      const html = await renderToString(vue.h('div', ['<title & text>', 'summary text', 'author text'].map(
        text => vue.h(component, { text, query }),
      )))
      assert.equal(calls, query.trim() ? 1 : 0)
      assert.match(html, /&lt;title &amp; text&gt;/)
      assert.match(html, /summary text/)
      assert.match(html, /author text/)
      assert.doesNotMatch(html, /<title|<img/)
    }
  } finally { list.stop() }
})

test('pending highlighter renders the current text immediately, then highlights it when loaded', async () => {
  const highlight = evaluate(compileScript(parse(highlightSource).descriptor, { id: 'lazy-highlight', inlineTemplate: true }).content,
    { vue, '@/lib/blog-search-highlight': helpers }).default
  const list = harness({ loadHighlight: () => ({ __esModule: true, default: highlight }) })
  const node = (tag, text = '') => ({ tag, text, children: [] })
  const render = vue.createRenderer({
    createElement: node, createText: text => node('text', text), createComment: node, patchProp: noop,
    setText: (el, text) => { el.text = text }, setElementText: (el, text) => { el.text = text },
    insert(el, parent) { el.parent = parent; parent.children.push(el) },
    remove(el) { el.parent.children.splice(el.parent.children.indexOf(el), 1) },
    parentNode: el => el.parent, nextSibling: () => null,
  }).render
  const root = node('div')
  try {
    list.state.search.value = 'Alpha'
    const component = list.state.BlogSearchHighlight.value
    render(vue.h(component, { text: 'Alpha', query: 'Alpha' }), root)
    assert.equal(root.children[0].text, 'Alpha')
    await settle()
    assert.ok(root.children[0].children.some(el => el.tag === 'mark' && el.text === 'Alpha'))
  } finally { render(null, root); list.stop() }
})

test('browsers without grapheme segmentation keep the complete original text', () => {
  const fallback = evaluate(read('src/lib/blog-search-highlight.ts'), {}, { Intl: {} })
  const text = 'Cafe\u0301 中文'
  const parts = fallback.highlightSearchText(text, 'Café')
  assert.equal(parts.length, 1)
  assert.equal(parts[0].text, text)
  assert.equal(parts[0].matched, false)
})

test('incomplete supplementary query characters never falsely highlight a complete character', async () => {
  const component = evaluate(compileScript(parse(highlightSource).descriptor, { id: 'complete-highlight', inlineTemplate: true }).content,
    { vue, '@/lib/blog-search-highlight': helpers }).default
  const text = 'before 😀 after 𐐀'
  for (const query of ['\ud83d', '\ude00', 'before \ud83d', '\ud801', '\udc28']) {
    const parts = helpers.highlightSearchText(text, query)
    assert.equal(parts.map(part => part.text).join(''), text)
    assert.equal(parts.some(part => part.matched), false, `Incomplete query ${JSON.stringify(query)}`)
    const html = await renderToString(vue.createSSRApp(component, { text, query }))
    assert.doesNotMatch(html, /<mark /)
  }
  // Complete surrogate pairs still match, including supplementary case folding.
  for (const [query, expected] of [['😀', '😀'], ['𐐨', '𐐀']]) {
    const parts = helpers.highlightSearchText(text, query)
    assert.deepEqual(Array.from(parts.filter(part => part.matched), part => part.text), [expected])
    assert.equal(parts.map(part => part.text).join(''), text)
  }
})

test('highlight work bounds query, inspected prefix and number of marks without truncating visible text', () => {
  for (const query of ['', '  ', 'x'.repeat(81), 'x'.repeat(1_000_000)]) {
    const parts = helpers.highlightSearchText('xx', query)
    assert.equal(parts.length, 1)
    assert.equal(parts[0].matched, false)
  }
  const text = 'x'.repeat(10_000)
  const parts = helpers.highlightSearchText(text, 'x')
  assert.equal(parts.filter(part => part.matched).length, 32)
  assert.equal(parts.map(part => part.text).join(''), text)
  const late = helpers.highlightSearchText('a'.repeat(4096) + 'needle', 'needle')
  assert.equal(late.some(part => part.matched), false)
  const boundary = 'a'.repeat(4095) + '😀tail'
  const boundaryParts = helpers.highlightSearchText(boundary, String.fromCharCode(0xd83d))
  assert.equal(boundaryParts.some(part => part.matched), false)
  assert.equal(boundaryParts.map(part => part.text).join(''), boundary)
})

test('Enter on malformed UTF-16 search neither records an impossible query nor discovers more pages', async () => {
  for (const query of ['\ud83d', '\ude00', 'before \ud83d after', '😀\ud83d']) {
    const h = harness()
    try {
      h.state.search.value = query
      const enter = keyEvent('Enter')
      h.state.submitSearch(enter)
      await settle()
      assert.deepEqual(Array.from(h.state.filteredPosts.value), [])
      assert.deepEqual(h.calls, [], `Impossible query ${JSON.stringify(query)} must not fetch summaries`)
      assert.equal(h.state.search.value, query, 'validation must not erase the draft query')
    } finally { h.stop() }
  }
})

test('Enter discovers complete supplementary-character searches', async () => {
  for (const query of ['😀', '𐐀']) {
    const h = harness()
    try {
      h.state.search.value = query
      h.state.submitSearch(keyEvent('Enter'))
      await settle()
      assert.deepEqual(h.calls, [1, 2, 3])
    } finally { h.stop() }
  }
})

test('submitting an equivalent search preserves the typed spelling and URL query', async () => {
  for (const query of ['  Café  ', 'alpha', '1']) {
    const h = harness()
    try {
      h.state.hasMore.value = false
      h.state.search.value = query
      h.state.submitSearch(keyEvent('Enter'))
      await settle()
      assert.equal(h.state.search.value, query, 'normalization must not rewrite the typed query')
      assert.equal(h.route.query.q, query)
      assert.equal(h.calls.length, 0)
    } finally { h.stop() }
  }
})

test('IME/229 and modified/repeated Enter keys do not fetch or hijack navigation', async () => {
  const h = harness()
  try {
    h.state.search.value = '输入中'
    for (const extra of [{ isComposing: true }, { keyCode: 229 }, { ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }]) {
      const enter = keyEvent('Enter', extra)
      h.state.submitSearch(enter)
      assert.equal(enter.prevented, false, `${JSON.stringify(extra)} must not submit`)
    }
    h.state.submitSearch(keyEvent('Enter', { repeat: true }))
    await settle()
    assert.equal(h.state.search.value, '输入中')
    assert.equal(h.calls.length, 0)
    assert.equal(h.focus.length, 0)
  } finally { h.stop() }
})

test('clearing result filters returns focus to search without dropping saved scope or fetching', async () => {
  const h = harness({ query: { q: 'Alpha', tag: 'Notes', collection: '系列:Alpha', saved: '1', keep: 'yes' } })
  try {
    const s = h.state
    const clearAction = descriptor.template.content.match(/v-if="activeTag \|\| search \|\| selectedCollection \|\| refined"[\s\S]*?@click="([^"]+)"/)[1]
    const handler = vm.runInNewContext(clearAction, vue.proxyRefs(s))
    if (typeof handler === 'function') handler()
    await settle()
    assert.deepEqual(h.focus, ['input'], 'focus must survive removal of the clear button')
    assert.equal(s.search.value, '')
    assert.equal(s.activeTag.value, '')
    assert.equal(s.selectedCollection.value, '')
    assert.equal(s.savedOnly.value, true)
    await s.syncQuery()
    assert.deepEqual({ ...h.route.query }, { q: undefined, tag: undefined, collection: undefined, saved: '1', keep: 'yes' })
    assert.equal(h.route.hash, '#keep')
    assert.equal(h.calls.length, 0)
    assert.match(descriptor.template.content, /@click="clearResultFilters"/)
  } finally { h.stop() }
})

test('compiled filters keep exact tags and bookmarks with oversized URL queries bounded', async () => {
  const h = harness({ query: { q: 'x'.repeat(100_000) } })
  try {
    const s = h.state
    assert.equal(s.searchTooLong.value, true)
    assert.equal(s.filteredPosts.value.length, 0)
    s.submitSearch(keyEvent('Enter')); await settle()
    assert.equal(h.calls.length, 0)
    s.search.value = 'ALPHA'
    s.activeTag.value = 'Note'
    assert.equal(s.filteredPosts.value.length, 0)
    s.activeTag.value = 'Notes'
    assert.equal(s.filteredPosts.value.length, 1)
    h.savedSlugs.value = new Set(['one'])
    s.savedOnly.value = true
    assert.equal(s.filteredPosts.value.length, 1)
  } finally { h.stop() }
})

test('actual compiled template wires search and literal highlights without a history UI', () => {
  const result = compileTemplate({ source: descriptor.template.content, filename: 'BlogListView.vue', id: 'stage6-search', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(result.errors, [])
  assert.match(result.code, /submitSearch/)
  assert.match(descriptor.template.content, /:maxlength="SEARCH_TEXT_LIMIT"/)
  assert.match(descriptor.template.content, /BlogSearchHighlight :text="post.title" :query="search"/)
  assert.match(descriptor.template.content, /BlogSearchHighlight :text="post.summary" :query="search"/)
  assert.doesNotMatch(descriptor.template.content, /history|v-html|role="(?:listbox|combobox|option)"/i)
})
