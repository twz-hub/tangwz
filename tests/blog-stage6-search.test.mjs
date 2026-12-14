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
const key = 'tangwz:blog-search-history'
const noop = () => {}
const settle = async () => { await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }
export function harness({ history = ['Alpha', 'Beta', 'Gamma'], mobile = false, query = {}, loadHighlight } = {}) {
  const mounted = [], unmounted = [], calls = [], focus = [], storage = new Map([[key, JSON.stringify(history)]])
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
  for (const name of ['SocialLinks', 'PageFooter', 'EmptyState', 'BlogPostTags', 'BlogBookmarkButton', 'BlogFeedLinks', 'BlogSearchHighlight', 'BlogAnnualArchive']) imports[`@/components/${name}.vue`] = {}
  if (loadHighlight) Object.defineProperty(imports, '@/components/BlogSearchHighlight.vue', { get: loadHighlight })
  const media = { matches: mobile, addEventListener: noop, removeEventListener: noop }
  const document = { activeElement: null, addEventListener: noop, removeEventListener: noop }
  class TestNode {}
  const component = evaluate(script.content, imports, {
    AbortController, Date, Node: TestNode, setTimeout: () => 1, clearTimeout: noop,
    document,
    window: { matchMedia: () => media, localStorage: { getItem: name => storage.get(name), setItem: (name, text) => storage.set(name, text), removeItem: name => storage.delete(name) } },
  }).default
  const state = scope.run(() => component.setup({}, { expose: noop }))
  state.searchInput.value = { focus() { focus.push('input'); document.activeElement = this } }
  state.historyList.value = { querySelectorAll: () => state.searchHistory.value.map(text => ({ focus() { focus.push(text); document.activeElement = this } })) }
  for (const fn of mounted) fn()
  return { state, focus, calls, storage, savedSlugs, route, media, document, TestNode, stop() { for (const fn of unmounted) fn(); scope.stop() } }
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

test('search history restores six distinct NFKC-equivalent terms without rewriting storage or the query', () => {
  const history = ['Café', 'Café', 'Ａｌｐｈａ', 'alpha', '①', '1', '中文', '😀', 'last', 'overflow']
  const h = harness({ history, query: { q: '  Café  ' } })
  try {
    assert.deepEqual(Array.from(h.state.searchHistory.value), ['Café', 'Ａｌｐｈａ', '①', '中文', '😀', 'last'])
    assert.deepEqual(JSON.parse(h.storage.get(key)), history, 'loading history must not overwrite stored content')
    assert.equal(h.state.search.value, '  Café  ')
    assert.equal(h.calls.length, 0)
  } finally { h.stop() }
})

test('search history treats Greek final sigma variants as equivalent while retaining display spelling', async () => {
  const stored = ['ΟΣ', 'οσ', 'Other']
  const restored = harness({ history: stored })
  try {
    assert.deepEqual(Array.from(restored.state.searchHistory.value), ['ΟΣ', 'Other'])
    assert.deepEqual(JSON.parse(restored.storage.get(key)), stored, 'restoring history must not rewrite stored spelling')
  } finally { restored.stop() }

  const submitted = harness({ history: ['Other', 'ΟΣ', 'Notes'] })
  try {
    submitted.state.hasMore.value = false
    submitted.state.search.value = 'οσ'
    submitted.state.submitSearch(keyEvent('Enter'))
    await settle()
    const expected = ['οσ', 'Other', 'Notes']
    assert.deepEqual(Array.from(submitted.state.searchHistory.value), expected)
    assert.deepEqual(JSON.parse(submitted.storage.get(key)), expected)
    assert.equal(submitted.state.search.value, 'οσ', 'folding must not rewrite the active query')
    assert.equal(submitted.route.query.q, 'οσ')
    assert.equal(submitted.calls.length, 0)
  } finally { submitted.stop() }
})

test('restoring search history skips malformed UTF-16 terms without dropping complete supplementary characters', () => {
  const stored = ['before \ud83d after', '\ude00', '😀', '𐐀', 'Alpha']
  const h = harness({ history: stored })
  try {
    assert.deepEqual(Array.from(h.state.searchHistory.value), ['😀', '𐐀', 'Alpha'])
    assert.deepEqual(JSON.parse(h.storage.get(key)), stored, 'restoring must not rewrite persisted history')
    assert.equal(h.calls.length, 0)
  } finally { h.stop() }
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
      assert.deepEqual(JSON.parse(h.storage.get(key)), ['Alpha', 'Beta', 'Gamma'])
      assert.equal(h.state.search.value, query, 'validation must not erase the draft query')
    } finally { h.stop() }
  }
})

test('Enter still records and discovers complete supplementary-character searches', async () => {
  for (const query of ['😀', '𐐀']) {
    const h = harness()
    try {
      h.state.search.value = query
      h.state.submitSearch(keyEvent('Enter'))
      await settle()
      assert.deepEqual(h.calls, [1, 2, 3])
      assert.deepEqual(JSON.parse(h.storage.get(key)), [query, 'Alpha', 'Beta', 'Gamma'])
    } finally { h.stop() }
  }
})

test('submitting an equivalent search moves one history entry to the front and retains the latest spelling', async () => {
  for (const [previous, query] of [['Café', '  Café  '], ['Ａｌｐｈａ', 'alpha'], ['①', '1']]) {
    const h = harness({ history: ['Other', previous, '中文', '😀'] })
    try {
      h.state.hasMore.value = false
      h.state.search.value = query
      h.state.submitSearch(keyEvent('Enter'))
      await settle()
      const expected = [query.trim(), 'Other', '中文', '😀']
      assert.deepEqual(Array.from(h.state.searchHistory.value), expected)
      assert.deepEqual(JSON.parse(h.storage.get(key)), expected)
      assert.equal(h.state.search.value, query, 'normalization must not rewrite the typed query')
      assert.equal(h.route.query.q, query)
      assert.equal(h.calls.length, 0)
    } finally { h.stop() }
  }
})

test('compiled keyboard controls focus real history buttons, Enter selects locally, only the next explicit Enter discovers', async () => {
  const h = harness()
  try {
    const { state: s } = h
    s.search.value = 'draft'
    s.onSearchKeydown(keyEvent('ArrowDown')); await settle()
    assert.equal(h.focus.at(-1), 'Alpha')
    assert.equal(s.focusedHistory.value, 'Alpha')
    s.onHistoryKeydown(keyEvent('ArrowDown'), 0); await settle()
    assert.equal(h.focus.at(-1), 'Beta')
    s.onHistoryKeydown(keyEvent('End'), 1); await settle()
    assert.equal(h.focus.at(-1), 'Gamma')
    s.onHistoryKeydown(keyEvent('ArrowDown'), 2); await settle()
    assert.equal(h.focus.at(-1), 'Alpha')
    s.onHistoryKeydown(keyEvent('ArrowUp'), 0); await settle()
    assert.equal(h.focus.at(-1), 'Gamma')
    s.onHistoryKeydown(keyEvent('Home'), 2); await settle()
    assert.equal(h.focus.at(-1), 'Alpha')
    s.onHistoryKeydown(keyEvent('Enter'), 1); await settle()
    assert.equal(s.search.value, 'Beta')
    assert.equal(h.focus.at(-1), 'input')
    assert.equal(s.focusedHistory.value, '')
    assert.deepEqual(JSON.parse(h.storage.get(key)), ['Beta', 'Alpha', 'Gamma'])
    assert.equal(h.calls.length, 0)
    s.submitSearch(keyEvent('Enter')); await settle()
    assert.deepEqual(h.calls, [1, 2, 3])
    await settle(); assert.equal(h.calls.length, 3)
  } finally { h.stop() }
})

test('IME/229 and modified/repeated keys do not select, record, fetch or hijack navigation', async () => {
  const h = harness()
  try {
    h.state.search.value = '输入中'
    for (const extra of [{ isComposing: true }, { keyCode: 229 }, { ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }]) {
      const arrow = keyEvent('ArrowDown', extra)
      h.state.onSearchKeydown(arrow)
      assert.equal(arrow.prevented, false)
      const enter = keyEvent('Enter', extra)
      h.state.onHistoryKeydown(enter, 1)
      assert.equal(enter.prevented, true, `${JSON.stringify(extra)} must not activate the history button via native click`)
      h.state.submitSearch(keyEvent('Enter', extra))
    }
    h.state.onHistoryKeydown(keyEvent('Enter', { repeat: true }), 1)
    h.state.submitSearch(keyEvent('Enter', { repeat: true }))
    for (const key of ['PageDown', 'PageUp', 'Tab', 'ArrowLeft', 'ArrowRight', 'Home', 'End']) {
      const event = keyEvent(key)
      h.state.onSearchKeydown(event)
      assert.equal(event.prevented, false)
    }
    await settle()
    assert.equal(h.state.search.value, '输入中')
    assert.equal(h.calls.length, 0)
    assert.equal(h.focus.length, 0)
    assert.deepEqual(JSON.parse(h.storage.get(key)), ['Alpha', 'Beta', 'Gamma'])
  } finally { h.stop() }
})

test('Escape preserves query, closes mobile history panel and returns focus; delete and changed/empty histories stay safe', async () => {
  const h = harness({ mobile: true })
  try {
    const s = h.state
    s.search.value = 'keep this'
    const esc = keyEvent('Escape')
    s.onSearchKeydown(esc)
    assert.equal(esc.prevented, true)
    assert.equal(s.filtersOpen.value, false)
    s.onSearchKeydown(keyEvent('ArrowDown'))
    s.onSearchKeydown(keyEvent('Escape'))
    s.closeMobileFilters()
    await settle()
    assert.equal(s.focusedHistory.value, '')
    assert.equal(h.focus.includes('Alpha'), false)
    s.onSearchKeydown(keyEvent('ArrowUp')); await settle()
    assert.equal(s.filtersOpen.value, true)
    assert.equal(h.focus.at(-1), 'Gamma')
    const fromHistory = keyEvent('Escape')
    s.onHistoryKeydown(fromHistory, 2)
    assert.equal(fromHistory.stopped, true)
    assert.equal(s.filtersOpen.value, false)
    assert.equal(s.focusedHistory.value, '')
    assert.equal(s.search.value, 'keep this')
    assert.equal(h.focus.at(-1), 'input')
    await s.removeHistory('Beta')
    assert.deepEqual(JSON.parse(h.storage.get(key)), ['Alpha', 'Gamma'])
    s.onSearchKeydown(keyEvent('ArrowDown'))
    await s.removeHistory() // a queued focus cannot address a removed option
    await settle()
    assert.equal(h.focus.at(-1), 'input')
    assert.equal(s.focusedHistory.value, '')
    const down = keyEvent('ArrowDown')
    s.onSearchKeydown(down)
    s.onHistoryKeydown(keyEvent('ArrowDown'), 0)
    s.onHistoryKeydown(keyEvent('Enter'), 0)
    await settle()
    assert.equal(down.prevented, false)
    assert.equal(s.search.value, 'keep this')
    assert.equal(h.calls.length, 0)
  } finally { h.stop() }
})

test('Tab cancels queued history focus without preventing native forward or backward navigation', async () => {
  for (const fromHistory of [false, true]) {
    for (const shiftKey of [false, true]) {
      const h = harness()
      try {
        h.state.search.value = 'keep this'
        if (fromHistory) h.state.onHistoryKeydown(keyEvent('ArrowDown'), 0)
        else h.state.onSearchKeydown(keyEvent('ArrowDown'))
        const tab = keyEvent('Tab', { shiftKey })
        if (fromHistory) h.state.onHistoryKeydown(tab, 0)
        else h.state.onSearchKeydown(tab)
        await settle()
        assert.equal(tab.prevented, false)
        assert.equal(tab.stopped, false)
        assert.deepEqual(h.focus, [], 'queued history focus must not steal focus after native Tab')
        assert.equal(h.state.focusedHistory.value, '')
        assert.equal(h.state.search.value, 'keep this')
        assert.equal(h.calls.length, 0)
        assert.deepEqual(JSON.parse(h.storage.get(key)), ['Alpha', 'Beta', 'Gamma'])
      } finally { h.stop() }
    }
  }
})

test('clearing result filters returns focus to search without dropping saved scope or fetching', async () => {
  const h = harness({ query: { q: 'Alpha', tag: 'Notes', collection: '系列:Alpha', saved: '1', keep: 'yes' } })
  try {
    const s = h.state
    s.archiveFilter.value = { year: 2025, month: 2 }
    s.onSearchKeydown(keyEvent('ArrowDown'))
    const clearAction = descriptor.template.content.match(/v-if="activeTag \|\| search \|\| selectedCollection \|\| archiveFiltering \|\| refined"[\s\S]*?@click="([^"]+)"/)[1]
    const handler = vm.runInNewContext(clearAction, vue.proxyRefs(s))
    if (typeof handler === 'function') handler()
    await settle()
    assert.deepEqual(h.focus, ['input'], 'focus must survive removal of the clear button and cancel queued history navigation')
    assert.equal(s.focusedHistory.value, '')
    assert.equal(s.search.value, '')
    assert.equal(s.activeTag.value, '')
    assert.equal(s.selectedCollection.value, '')
    assert.equal(s.archiveFiltering.value, false)
    assert.equal(s.savedOnly.value, true)
    await s.syncQuery()
    assert.deepEqual({ ...h.route.query }, { q: undefined, tag: undefined, collection: undefined, saved: '1', keep: 'yes' })
    assert.equal(h.route.hash, '#keep')
    assert.equal(h.calls.length, 0)
    assert.deepEqual(JSON.parse(h.storage.get(key)), ['Alpha', 'Beta', 'Gamma'])
    assert.match(descriptor.template.content, /@click="clearResultFilters"/)
  } finally { h.stop() }
})

test('desktop-to-mobile layout change rescues focus from search history hidden by the closed sidebar', async () => {
  const h = harness()
  try {
    const s = h.state
    const historyButton = {}
    s.sidebar.value = { contains: node => node === historyButton }
    s.search.value = 'keep this'
    s.onSearchKeydown(keyEvent('ArrowDown'))
    await settle()
    assert.equal(h.focus.at(-1), 'Alpha')
    h.document.activeElement = historyButton
    // Another history move may already be waiting for the next Vue render.
    s.onHistoryKeydown(keyEvent('ArrowDown'), 0)
    h.media.matches = true
    s.syncLayout()
    await settle()
    assert.deepEqual(h.focus, ['Alpha', 'input'])
    assert.equal(s.mobileLayout.value, true)
    assert.equal(s.filtersOpen.value, false)
    assert.equal(s.focusedHistory.value, '')
    assert.equal(s.search.value, 'keep this')
    assert.equal(h.calls.length, 0)
    assert.deepEqual(JSON.parse(h.storage.get(key)), ['Alpha', 'Beta', 'Gamma'])
  } finally { h.stop() }
})

test('desktop-to-mobile layout change cancels history focus queued from the search input', async () => {
  for (const key of ['ArrowDown', 'ArrowUp']) {
    const h = harness()
    try {
      const s = h.state
      s.search.value = 'keep this'
      h.document.activeElement = s.searchInput.value
      s.sidebar.value = { contains: node => node !== s.searchInput.value }
      s.onSearchKeydown(keyEvent(key))
      // Cross the breakpoint before focusHistory resumes after the Vue render.
      h.media.matches = true
      s.syncLayout()
      await settle()
      assert.deepEqual(h.focus, [], 'history in a closed mobile sidebar must not receive queued focus')
      assert.equal(h.document.activeElement, s.searchInput.value)
      assert.equal(s.filtersOpen.value, false)
      assert.equal(s.focusedHistory.value, '')
      assert.equal(s.search.value, 'keep this')
      assert.equal(h.calls.length, 0)
      assert.equal(h.storage.has(key), false, 'breakpoint changes must not persist or rewrite search history')
    } finally { h.stop() }
  }
})

test('desktop-to-mobile layout change retains queued history focus when the mobile panel is open', async () => {
  const h = harness()
  try {
    const s = h.state
    s.filtersOpen.value = true
    s.onSearchKeydown(keyEvent('ArrowDown'))
    h.media.matches = true
    s.syncLayout()
    await settle()
    assert.deepEqual(h.focus, ['Alpha'])
    assert.equal(s.filtersOpen.value, true)
    assert.equal(s.focusedHistory.value, 'Alpha')
    assert.equal(h.calls.length, 0)
  } finally { h.stop() }
})

test('mobile layout changes leave focus outside the sidebar or inside its visible panel alone', async () => {
  for (const [inside, open] of [[false, false], [true, true]]) {
    const h = harness()
    try {
      const target = {}
      h.state.sidebar.value = { contains: node => inside && node === target }
      h.document.activeElement = target
      h.state.filtersOpen.value = open
      h.media.matches = true
      h.state.syncLayout()
      await settle()
      assert.deepEqual(h.focus, [])
      assert.equal(h.state.filtersOpen.value, open)
      assert.equal(h.calls.length, 0)
    } finally { h.stop() }
  }
})

test('outside dismissal of mobile search filters rescues hidden history focus without stealing external focus', async () => {
  for (const focusInside of [true, false]) {
    const h = harness({ mobile: true })
    try {
      const s = h.state
      const historyButton = new h.TestNode()
      const outside = new h.TestNode()
      const toggle = new h.TestNode()
      toggle.contains = node => node === toggle
      toggle.focus = () => { h.focus.push('toggle'); h.document.activeElement = toggle }
      s.filterToggle.value = toggle
      s.sidebar.value = { contains: node => node === historyButton }
      s.filtersOpen.value = true
      s.search.value = 'keep this'
      h.document.activeElement = focusInside ? historyButton : outside
      // A history navigation can still be queued when a pointer/focus event dismisses the panel.
      s.onHistoryKeydown(keyEvent('ArrowDown'), 0)
      s.closeOutside({ target: outside })
      await settle()
      assert.equal(s.filtersOpen.value, false)
      assert.equal(s.focusedHistory.value, '')
      assert.equal(h.document.activeElement, focusInside ? toggle : outside,
        'dismissal must not leave focus on a display:none history button or steal it from an outside control')
      assert.deepEqual(h.focus, focusInside ? ['toggle'] : [])
      assert.equal(s.search.value, 'keep this')
      assert.equal(h.calls.length, 0)
      assert.deepEqual(JSON.parse(h.storage.get(key)), ['Alpha', 'Beta', 'Gamma'])
    } finally { h.stop() }
  }
})

test('pending history focus is cancelled on unmount without stealing focus', async () => {
  const h = harness()
  h.state.onSearchKeydown(keyEvent('ArrowDown'))
  h.stop()
  await settle()
  assert.deepEqual(h.focus, [])
  assert.equal(h.calls.length, 0)
})

test('removing search history cannot restore focus after the search view unmounts', async () => {
  for (const text of ['Beta', undefined]) {
    const h = harness()
    h.state.search.value = 'keep this'
    const removal = h.state.removeHistory(text)
    h.stop()
    await removal
    await settle()
    assert.deepEqual(h.focus, [])
    assert.equal(h.state.search.value, 'keep this')
    assert.equal(h.calls.length, 0)
    if (text) assert.deepEqual(JSON.parse(h.storage.get(key)), ['Alpha', 'Gamma'])
    else assert.equal(h.storage.has(key), false)
  }
})

test('compiled filters keep exact tags and bookmarks with oversized URL queries bounded and history still six by eighty', async () => {
  const h = harness({ history: Array.from({ length: 9 }, (_, index) => `history ${index}`), query: { q: 'x'.repeat(100_000) } })
  try {
    const s = h.state
    assert.equal(s.searchHistory.value.length, 6)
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
    s.selectHistory('Alpha'); await settle()
    assert.equal(s.activeTag.value, 'Notes')
    assert.equal(s.savedOnly.value, true)
    assert.equal(s.filteredPosts.value.length, 1)
  } finally { h.stop() }
})

test('actual compiled template wires focus controls and literal highlights to title/summary without a second history UI', () => {
  const result = compileTemplate({ source: descriptor.template.content, filename: 'BlogListView.vue', id: 'stage6-search', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(result.errors, [])
  for (const handler of ['onSearchKeydown', 'onHistoryKeydown', 'selectHistory', 'submitSearch', 'removeHistory']) assert.match(result.code, new RegExp(handler))
  assert.equal((descriptor.template.content.match(/class="history-list"/g) ?? []).length, 1)
  assert.match(descriptor.template.content, /@blur="focusedHistory = ''"/)
  assert.match(descriptor.template.content, /:maxlength="HISTORY_TEXT_LIMIT"/)
  assert.match(descriptor.template.content, /BlogSearchHighlight :text="post.title" :query="search"/)
  assert.match(descriptor.template.content, /BlogSearchHighlight :text="post.summary" :query="search"/)
  assert.doesNotMatch(descriptor.template.content, /v-html|role="(?:listbox|combobox|option)"/)
})
