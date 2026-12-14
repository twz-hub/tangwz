import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as collections from '../src/lib/blog-collections.ts'
import { suggestLoadedBlogFilters } from '../src/lib/blog-search-suggestions.ts'

const source = readFileSync(new URL('../src/views/BlogListView.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor
const script = compileScript(descriptor, { id: 'report-integration' }).content
const reportMarkup = descriptor.template.content.match(/<details[^>]+ref="reportDetails"[\s\S]*?<\/details>/)?.[0]
assert.ok(reportMarkup, 'exercise the actual report disclosure markup, not a test replica')
const template = compileTemplate({ source: reportMarkup, filename: 'BlogListView.vue', id: 'report-integration' })
assert.deepEqual(template.errors, [])
const transpile = text => ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
const noop = () => {}

function harness() {
  let loads = 0, reads = 0, mounts = 0, focused = 0
  const importsPending = []
  const unmounts = []
  const report = { props: ['open'], emits: ['close'], setup(_props, { emit }) {
    mounts++
    reads++ // a mounted report is the boundary at which private local reading may begin
    return () => vue.h('button', { onClick: () => emit('close') }, 'close-report')
  } }
  const route = vue.reactive({ name: 'blog', fullPath: '/blog', hash: '', query: {} })
  const imports = {
    vue: { ...vue, onMounted: noop, onUnmounted: callback => unmounts.push(callback) },
    'vue-router': { useRoute: () => route, useRouter: () => ({ replace: noop, resolve: () => ({ query: {} }) }), onBeforeRouteLeave: noop },
    '@/lib/blog-collections': collections,
    '@/lib/blog-collections-minimal': collections,
    '@/lib/blog-collection-browser': collections,
    '@/lib/blog-search-suggestions': { suggestLoadedBlogFilters },
    '@/lib/api': { fetchPosts: () => assert.fail('report disclosure must not fetch posts') },
    '@/config': { blogConfig: {}, coupleConfig: { names: [] } },
    '@/composables/useSiteConfig': { useSiteConfig: () => ({}) },
    '@/composables/useProfileHome': { useProfileHome: () => ({ homePath: '/' }) },
    '@/composables/useSiteSettings': { useSiteSettings: () => vue.ref(null) },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null) },
    '@/composables/usePausableInterval': { usePausableInterval: noop },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs: vue.ref(new Set()), sessionOnly: vue.ref(false), toggleBookmark: noop, removeBookmarks: noop }) },
    '@/composables/blogBrowseCache': { trackBlogBrowseNavigation: noop, takeBlogBrowseSnapshot: () => ({ posts: [], listPath: '/blog', hasMore: false, nextOffset: 0 }), clearBlogBrowseSnapshot: noop, saveBlogBrowseSnapshot: noop },
  }
  function evaluate(code) {
    const module = { exports: {} }
    vm.runInNewContext(transpile(code), {
      module, exports: module.exports, AbortController, Date, setTimeout: () => 1, clearTimeout: noop,
      document: { removeEventListener: noop },
      loadReport() { loads++; const task = deferred(); importsPending.push(task); return task.promise },
      require(id) { if (id.endsWith('.vue')) return {}; assert.ok(Object.hasOwn(imports, id), id); return imports[id] },
    })
    return module.exports
  }
  const component = evaluate(script.replaceAll("import('@/components/BlogReadingYearReport.vue')", 'loadReport()')).default
  const scope = vue.effectScope()
  const state = scope.run(() => component.setup({}, { expose: noop }))
  const render = evaluate(template.code).render
  const host = (type, text = '') => ({ type, text, props: {}, children: [], parent: null, open: false,
    querySelector: () => ({ focus: () => focused++ }) })
  function detach(node) { if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = null }
  const renderer = vue.createRenderer({
    createElement: type => host(type), createText: text => host('#text', text), createComment: text => host('#comment', text),
    insert(node, parent, anchor = null) { detach(node); const at = anchor ? parent.children.indexOf(anchor) : -1; if (at < 0) parent.children.push(node); else parent.children.splice(at, 0, node); node.parent = parent },
    remove: detach, setText: (node, text) => { node.text = text }, setElementText: (node, text) => { node.text = text; node.children = [] },
    parentNode: node => node.parent, nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    patchProp: (node, key, _old, value) => { node.props[key] = value },
  })
  const context = vue.proxyRefs(state)
  const cache = []
  const root = host('root')
  const app = renderer.createApp({ render: () => render.call(context, context, cache) })
  app.mount(root)
  const find = (node, type) => node.type === type ? node : node.children.map(child => find(child, type)).find(Boolean)
  state.reportDetails.value = find(root, 'details')
  let stopped = false
  return {
    state, report, pending: importsPending,
    get loads() { return loads }, get reads() { return reads }, get mounts() { return mounts }, get focused() { return focused },
    toggle(open) { const node = find(root, 'details'); node.open = open; return node.props.onToggle({ currentTarget: node }) },
    close() { find(root, 'button').props.onClick() },
    async flush() { await vue.nextTick() },
    stop() { if (stopped) return; stopped = true; unmounts.forEach(callback => callback()); app.unmount(); scope.stop() },
  }
}

test('list imports and mounts no reading report before user open; close event restores the summary', async () => {
  const h = harness()
  try {
    await h.flush()
    await h.toggle(false)
    assert.equal(h.loads, 0)
    assert.equal(h.reads, 0)
    assert.equal(h.mounts, 0)
    const opened = h.toggle(true)
    assert.equal(h.loads, 1)
    assert.equal(h.reads, 0, 'local reading is not read while import is pending')
    await h.toggle(true)
    assert.equal(h.loads, 1, 'duplicate open while loading does not duplicate imports')
    h.pending[0].resolve({ default: h.report })
    await opened
    await h.flush()
    assert.equal(h.mounts, 1)
    h.close()
    await h.flush()
    assert.equal(h.state.reportOpen.value, false)
    assert.equal(h.state.reportDetails.value.open, false)
    assert.equal(h.focused, 1)
    await h.toggle(true)
    await h.flush()
    assert.equal(h.loads, 1, 'reopen uses the cached component')
    assert.equal(h.mounts, 2)
  } finally { h.stop() }
})

test('late report import after disclosure close never mounts or reads until another explicit open', async () => {
  const h = harness()
  try {
    const opened = h.toggle(true)
    await h.toggle(false)
    h.pending[0].resolve({ default: h.report })
    await opened
    await h.flush()
    assert.equal(h.state.reportOpen.value, false)
    assert.equal(h.mounts, 0)
    assert.equal(h.reads, 0)
    await h.toggle(true)
    await h.flush()
    assert.equal(h.mounts, 1)
    assert.equal(h.loads, 1)
  } finally { h.stop() }
})

test('report import errors allow a fresh close/reopen retry without mounting the failed attempt', async () => {
  const h = harness()
  try {
    const first = h.toggle(true)
    h.pending[0].reject(new Error('offline'))
    await first
    await h.flush()
    assert.equal(h.state.reportError.value, true)
    assert.equal(h.state.reportLoading.value, false)
    assert.equal(h.reads, 0)
    await h.toggle(false)
    const retry = h.toggle(true)
    assert.equal(h.loads, 2)
    assert.equal(h.state.reportError.value, false)
    h.pending[1].resolve({ default: h.report })
    await retry
    await h.flush()
    assert.equal(h.mounts, 1)
  } finally { h.stop() }
})

for (const failure of [false, true]) test(`unmount invalidates a pending reading report ${failure ? 'rejection' : 'resolution'}`, async () => {
  const h = harness()
  const pending = h.toggle(true)
  h.stop()
  if (failure) h.pending[0].reject(new Error('late offline'))
  else h.pending[0].resolve({ default: h.report })
  await pending
  await h.flush()
  assert.equal(h.state.reportPanel.value, undefined)
  assert.equal(h.state.reportError.value, false)
  assert.equal(h.mounts, 0)
  assert.equal(h.reads, 0)
})
