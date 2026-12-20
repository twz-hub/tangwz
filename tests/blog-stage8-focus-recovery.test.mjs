import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import vm from 'node:vm'
import * as vue from 'vue'

const source = readFileSync(new URL('../src/views/BlogListView.vue', import.meta.url), 'utf8')
const { descriptor, errors } = parse(source)
assert.deepEqual(errors, [])
const script = compileScript(descriptor, { id: 'block106-focus' })
const template = compileTemplate({ source: descriptor.template.content, filename: 'BlogListView.vue',
  id: 'block106-focus', compilerOptions: { bindingMetadata: script.bindings } })
assert.deepEqual(template.errors, [])
const code = ts.transpileModule(script.content, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
} }).outputText
const noop = () => {}
const settle = async () => { await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }

function harness({ mobile = false, filtersOpen = false } = {}) {
  const mounted = [], unmounted = [], mediaListeners = new Map(), listeners = new Map()
  const focus = [], requests = [], queryWrites = [], storageWrites = [], timers = new Map()
  const document = { body: {}, activeElement: null,
    addEventListener(type, fn) { listeners.set(type, fn) },
    removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type) },
  }
  document.activeElement = document.body
  const media = { matches: mobile,
    addEventListener(type, fn) { mediaListeners.set(type, fn) },
    removeEventListener(type, fn) { if (mediaListeners.get(type) === fn) mediaListeners.delete(type) },
  }
  const route = vue.reactive({ name: 'blog', fullPath: '/blog', query: {}, hash: '' })
  const imports = {
    vue: { ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) },
    'vue-router': { useRoute: () => route,
      useRouter: () => ({ resolve: () => ({ query: {} }), replace: async location => { queryWrites.push(location) } }),
      onBeforeRouteLeave: noop,
    },
    '@/config': { blogConfig: {}, coupleConfig: { names: [] } },
    '@/composables/useSiteConfig': { useSiteConfig: () => ({}) },
    '@/composables/useProfileHome': { useProfileHome: () => ({ homePath: vue.ref('/') }) },
    '@/composables/useSiteSettings': { useSiteSettings: () => vue.ref(null) },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null) },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs: vue.ref(new Set()), sessionOnly: vue.ref(false),
      toggleBookmark: noop, removeBookmarks: noop }) },
    '@/composables/blogBrowseCache': { trackBlogBrowseNavigation: noop,
      takeBlogBrowseSnapshot: () => ({ listPath: '/blog', posts: [], nextOffset: 0, hasMore: false, search: '', activeTag: '', filtersOpen }),
      saveBlogBrowseSnapshot: noop, clearBlogBrowseSnapshot: noop },
    '@/lib/api': { fetchPosts: async (...args) => { requests.push(args); throw Error('Unexpected request') } },
    '@/lib/blog-collections-minimal': { extractBlogCollections: () => [], parseBlogCollectionTag: () => null },
    '@/lib/blog-collection-browser': { browseBlogCollections: () => [] },
    '@/lib/blog-search-suggestions': { suggestLoadedBlogFilters: () => [] },
  }
  const module = { exports: {} }
  vm.runInNewContext(code, { document,
    window: { matchMedia: () => media, localStorage: { getItem: () => null,
      setItem: (...args) => storageWrites.push(args), removeItem: (...args) => storageWrites.push(args) } },
    setTimeout(fn) { const id = timers.size + 1; timers.set(id, fn); return id },
    clearTimeout: id => timers.delete(id), AbortController,
    module, exports: module.exports, require(id) {
      assert.ok(Object.hasOwn(imports, id), `Unexpected import: ${id}`)
      return imports[id]
    },
  })
  const scope = vue.effectScope()
  const state = scope.run(() => module.exports.default.setup({}, { expose: noop }))
  function element(name, owner) {
    return vue.markRaw({ name, owner, isConnected: true,
      focus(options) { focus.push({ name, options, toolConnected: tool.isConnected }); document.activeElement = this },
    })
  }
  const tool = element('tool-input', 'tools')
  const summary = element('tools-summary', 'tools')
  const search = element('search')
  const sidebarButton = element('sidebar-button', 'sidebar')
  const outside = element('outside')
  const history = element('history', 'sidebar')
  const listTools = vue.markRaw({ open: false, contains: node => node?.owner === 'tools',
    querySelector: selector => selector === 'summary' ? summary : null })
  state.listTools.value = listTools
  state.searchInput.value = search
  state.sidebar.value = vue.markRaw({ contains: node => node?.owner === 'sidebar' })
  state.historyList.value = vue.markRaw({ querySelectorAll: () => [history] })
  mounted.forEach(fn => fn())
  let stopped = false
  return { state, document, focus, tool, summary, search, outside, sidebarButton, listTools, requests, queryWrites, storageWrites,
    mediaListeners, listeners, timers,
    resize(next) {
      const changed = media.matches !== next
      media.matches = next
      if (!changed) return
      assert.ok(mediaListeners.has('change'), 'real mounted callback is registered')
      mediaListeners.get('change')()
      // Model only the existing v-if removal: a focused removed descendant loses
      // focus to body, while the outer details/summary and outside nodes persist.
      if (!state.listToolsOpen.value) {
        tool.isConnected = false
        if (document.activeElement === tool) document.activeElement = document.body
      }
    },
    openTools() {
      state.listToolsOpen.value = listTools.open = true
      state.optionsOpen.value = state.queueOpen.value = state.infoOpen.value = true
      tool.isConnected = true
    },
    stop() {
      if (stopped) return
      stopped = true
      unmounted.forEach(fn => fn())
      scope.stop()
    },
  }
}

test('desktop to closed-mobile focuses the persistent summary before removing a focused tool input', async () => {
  const h = harness()
  try {
    h.openTools()
    h.document.activeElement = h.tool
    h.resize(true)
    assert.equal(h.document.activeElement, h.summary)
    assert.equal(h.focus.length, 1, 'recovery is synchronous and happens once')
    assert.equal(h.focus[0].name, 'tools-summary')
    assert.equal(h.focus[0].options.preventScroll, true)
    assert.equal(h.focus[0].toolConnected, true, 'focus moves before v-if removes the descendant')
    assert.equal(h.tool.isConnected, false)
    assert.equal(h.listTools.open, false)
    for (const name of ['listToolsOpen', 'optionsOpen', 'queueOpen', 'infoOpen']) assert.equal(h.state[name].value, false)
    await settle()
    assert.equal(h.document.activeElement, h.summary)
    assert.equal(h.focus.length, 1)
    assert.deepEqual(h.requests, [])
    assert.deepEqual(h.queryWrites, [])
    assert.deepEqual(h.storageWrites, [])
  } finally { h.stop() }
})

test('breakpoint recovery cannot reclaim focus after the visitor moves to a newer control', async () => {
  const h = harness()
  try {
    h.openTools()
    h.document.activeElement = h.tool
    h.resize(true)
    h.document.activeElement = h.outside
    const immediateCount = h.focus.length
    await settle()
    assert.equal(h.document.activeElement, h.outside)
    assert.equal(h.focus.length, immediateCount, 'no delayed focus transfer is queued')
  } finally { h.stop() }
})

test('closing tools on resize never moves unrelated outside focus', async () => {
  const h = harness()
  try {
    h.openTools()
    h.document.activeElement = h.outside
    h.resize(true)
    await settle()
    assert.equal(h.state.listToolsOpen.value, false)
    assert.equal(h.document.activeElement, h.outside)
    assert.deepEqual(h.focus, [])
  } finally { h.stop() }
})

test('an already focused summary remains on the persistent summary when tools close', async () => {
  const h = harness()
  try {
    h.openTools()
    h.document.activeElement = h.summary
    h.resize(true)
    await settle()
    assert.equal(h.document.activeElement, h.summary)
    assert.equal(h.summary.isConnected, true)
    assert.equal(h.state.listToolsOpen.value, false)
  } finally { h.stop() }
})

test('desktop to open-mobile preserves the open tools and focused input', async () => {
  const h = harness()
  try {
    h.state.filtersOpen.value = true
    h.openTools()
    h.document.activeElement = h.tool
    h.resize(true)
    await settle()
    assert.equal(h.state.filtersOpen.value, true)
    assert.equal(h.state.listToolsOpen.value, true)
    assert.equal(h.document.activeElement, h.tool)
    assert.equal(h.tool.isConnected, true)
    assert.deepEqual(h.focus, [])
  } finally { h.stop() }
})

test('mobile to desktop preserves optional tools and their focus without new recovery behavior', async () => {
  const h = harness({ mobile: true, filtersOpen: true })
  try {
    h.openTools()
    h.document.activeElement = h.tool
    h.resize(false)
    await settle()
    assert.equal(h.state.filtersOpen.value, false)
    assert.equal(h.state.listToolsOpen.value, true)
    assert.equal(h.document.activeElement, h.tool)
    assert.deepEqual(h.focus, [])
  } finally { h.stop() }
})

test('sidebar focus recovery and cancellation of queued history focus remain intact', async () => {
  const h = harness()
  try {
    h.state.searchHistory.value = ['one']
    h.document.activeElement = h.sidebarButton
    const pending = h.state.focusHistory(0)
    h.resize(true)
    await pending
    await settle()
    assert.equal(h.document.activeElement, h.search)
    assert.equal(h.focus.length, 1)
    assert.equal(h.focus[0].name, 'search')
    assert.equal(h.state.focusedHistory.value, '')
  } finally { h.stop() }
})

test('rapid breakpoint changes do not replay focus and unmount detaches actual listeners', async () => {
  const h = harness()
  try {
    h.openTools()
    h.document.activeElement = h.tool
    h.resize(true)
    h.document.activeElement = h.outside
    h.resize(false)
    h.resize(true)
    await settle()
    assert.equal(h.document.activeElement, h.outside)
    assert.equal(h.focus.length, 1)
    h.stop()
    assert.equal(h.mediaListeners.size, 0)
    assert.equal(h.listeners.size, 0)
    assert.equal(h.timers.size, 0)
    await settle()
    assert.equal(h.focus.length, 1)
  } finally { h.stop() }
})

test('the recovery target is the real persistent summary, outside the conditional tools body', () => {
  assert.match(descriptor.template.content, /<details ref="listTools"[^>]*visitor-tools-disclosure[^>]*>[\s\n]*<summary>更多本机工具与站点信息<\/summary>[\s\n]*<div v-if="listToolsOpen"/)
  assert.doesNotMatch(source, /function recoverResponsiveFocus/)
})
