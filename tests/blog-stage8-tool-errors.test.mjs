import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const listSource = readFileSync(new URL('../src/views/BlogListView.vue', import.meta.url), 'utf8')
const boundarySource = readFileSync(new URL('../src/components/ErrorBoundary.vue', import.meta.url), 'utf8')
const tools = [
  { name: 'BlogSearchOptions', summary: '热门词 · 搜索历史 · 组合筛选与本机方案' },
  { name: 'BlogReadingQueue', summary: '本机阅读清单 · 离线全文搜索 · 订阅提醒' },
  { name: 'BlogListInfo', summary: '站点信息与已加载文章统计' },
  { name: 'BlogFeedLinks', summary: '打开博客订阅', standalone: true },
]
let controlledSource = listSource
for (const { name } of tools) {
  const specifier = `import('@/components/${name}.vue')`
  assert.equal(controlledSource.split(specifier).length, 2, `intercept only the ${name} import`)
  controlledSource = controlledSource.replace(specifier, `loadOptionalTool('${name}')`)
}
function compile(source, id) {
  const { descriptor, errors } = parse(source)
  assert.deepEqual(errors, [])
  const script = compileScript(descriptor, { id, inlineTemplate: true,
    templateOptions: { compilerOptions: { hoistStatic: false } } }).content
  return ts.transpileModule(script, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  } }).outputText
}
const listCode = compile(controlledSource, 'block107-real-list')
const boundaryCode = compile(boundarySource, 'block107-real-error-boundary')
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
const noop = () => {}
const settle = async () => { await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }
const walk = node => [node, ...node.children.flatMap(walk)]
const textOf = node => node.type === '#comment' ? '' : node.text + node.children.map(textOf).join('')

// Real compiled list/template and parent boundary, with in-memory renderer and
// controlled imports/services. This is not browser chunk-network or layout E2E.
function mount() {
  const pending = [], telemetry = [], uncaught = [], warnings = [], requests = [], writes = [], errors = []
  const listeners = new Map(), mediaListeners = new Map(), timers = new Map()
  const route = vue.reactive({ name: 'blog', fullPath: '/blog', hash: '', query: {} })
  const post = { slug: 'public-article', title: '可读的公开文章', summary: '可选工具失败不移除文章', tags: '', author: 'tangwz', created_at: 1700000000000 }
  const media = { matches: false, addEventListener: (type, fn) => mediaListeners.set(type, fn), removeEventListener: type => mediaListeners.delete(type) }
  const document = { body: {}, activeElement: null,
    addEventListener: (type, fn) => listeners.set(type, fn), removeEventListener: type => listeners.delete(type) }
  document.activeElement = document.body
  const imports = {
    // Browser input-value directives are outside this renderer's error contract.
    vue: { ...vue, vModelText: {}, vModelSelect: {} },
    'vue-router': { useRoute: () => route,
      useRouter: () => ({ resolve: () => ({ query: {} }), replace: (...args) => { writes.push(args); return Promise.resolve() } }), onBeforeRouteLeave: noop },
    '@/config': { blogConfig: {}, coupleConfig: { names: ['Tangwz', 'Lixq'] } },
    '@/composables/useSiteConfig': { useSiteConfig: () => ({ name: 'Tangwz', quote: '公开文章' }) },
    '@/composables/useProfileHome': { useProfileHome: () => ({ homePath: vue.ref('/') }) },
    '@/composables/useSiteSettings': { useSiteSettings: () => vue.ref(null) },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null) },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs: vue.ref(new Set()), sessionOnly: vue.ref(false), toggleBookmark: noop, removeBookmarks: noop }) },
    '@/composables/blogBrowseCache': { trackBlogBrowseNavigation: noop,
      takeBlogBrowseSnapshot: () => ({ listPath: '/blog', posts: [post], nextOffset: 1, hasMore: false }), saveBlogBrowseSnapshot: noop, clearBlogBrowseSnapshot: noop },
    '@/lib/api': { fetchPosts: async (...args) => { requests.push(args); throw Error('Unexpected request') } },
    '@/lib/blog-collections-minimal': { extractBlogCollections: () => [], parseBlogCollectionTag: () => null },
    '@/lib/blog-collection-browser': { browseBlogCollections: () => [] },
    '@/lib/blog-search-suggestions': { suggestLoadedBlogFilters: () => [] },
    '@/lib/telemetry': { reportCapturedError: error => telemetry.push(error) },
  }
  const supportComponent = { props: ['text'], setup: props => () => vue.h('span', null, props.text ?? '') }
  function evaluate(code) {
    const module = { exports: {} }
    vm.runInNewContext(code, { module, exports: module.exports, Error, AbortController,
      console: { error: (...args) => errors.push(args) }, document,
      window: { matchMedia: () => media, location: { reload: noop }, localStorage: {
        getItem: () => null, setItem: (...args) => writes.push(args), removeItem: (...args) => writes.push(args),
      } },
      setTimeout(fn) { const id = timers.size + 1; timers.set(id, fn); return id }, clearTimeout: id => timers.delete(id),
      loadOptionalTool(name) { const task = { name, ...deferred() }; pending.push(task); return task.promise },
      require(id) {
        if (id.endsWith('.vue')) return { __esModule: true, default: supportComponent }
        assert.ok(Object.hasOwn(imports, id), `Unexpected import ${id}`)
        return imports[id]
      },
    })
    return module.exports.default
  }
  const list = evaluate(listCode), boundary = evaluate(boundaryCode)
  const host = (type, text = '') => vue.markRaw({ type, text, props: {}, children: [], parent: null, open: false,
    get parentElement() { return this.parent },
    contains(node) { return walk(this).includes(node) },
    closest(selector) { return this.type === selector ? this : this.parent?.closest(selector) ?? null },
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null },
    querySelectorAll(selector) { return walk(this).filter(node => node !== this && node.type === selector) },
  })
  function detach(node) { if (node.parent) { const index = node.parent.children.indexOf(node); if (index >= 0) node.parent.children.splice(index, 1) } node.parent = null }
  function insert(node, parent, anchor = null) { detach(node); node.parent = parent; const index = anchor ? parent.children.indexOf(anchor) : -1; parent.children.splice(index < 0 ? parent.children.length : index, 0, node) }
  const body = host('body')
  const renderer = vue.createRenderer({
    createElement: type => host(type), createText: text => host('#text', text), createComment: text => host('#comment', text),
    insert, remove: detach, setText: (node, text) => { node.text = text },
    setElementText(node, text) { for (const child of node.children) child.parent = null; node.text = text; node.children = [] },
    parentNode: node => node.parent, nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    patchProp(node, key, _old, value) { node.props[key] = value; if (key === 'open') node.open = value },
    querySelector: () => body,
    insertStaticContent(content, parent, anchor) { const node = host('#static', content); insert(node, parent, anchor); return [node, node] },
  })
  const root = host('root')
  const app = renderer.createApp({ render: () => vue.h(boundary, null, { default: () => vue.h(list) }) })
  app.component('RouterLink', { props: ['to'], setup(_props, { slots }) { return () => vue.h('a', null, slots.default?.()) } })
  app.directive('reveal', {})
  app.config.errorHandler = (error, instance, info) => uncaught.push({ error, info })
  app.config.warnHandler = warning => warnings.push(warning)
  app.mount(root)
  const findText = text => textOf(root).includes(text)
  const article = () => walk(root).find(node => node.type === 'li' && node.props['data-search-slug'] === post.slug)
  function disclosure(summary) {
    const node = walk(root).find(node => node.type === 'details' && node.children.some(child => child.type === 'summary' && textOf(child) === summary))
    assert.ok(node, `real disclosure: ${summary}`)
    return node
  }
  function outer(open) {
    const node = disclosure('更多本机工具与站点信息')
    if (node.open !== open) node.props.onClick({ currentTarget: node, target: node.children.find(child => child.type === 'summary'), preventDefault: noop })
  }
  return { root, pending, telemetry, uncaught, warnings, errors, requests, writes, findText, article,
    async open(tool = tools[0]) { if (!tool.standalone) { outer(true); await settle() }; const node = disclosure(tool.summary); node.open = true; node.props.onToggle({ currentTarget: node }); await settle() },
    async close(tool = tools[0]) { const node = disclosure(tool.summary); node.open = false; node.props.onToggle({ currentTarget: node }); await settle() },
    async closeOuter() { outer(false); await settle() },
    assertLocal() { assert.deepEqual(telemetry, []); assert.deepEqual(uncaught, []); assert.deepEqual(warnings, []); assert.deepEqual(errors, []); assert.deepEqual(requests, []); assert.deepEqual(writes, []) },
    flush: settle,
    unmount() { app.unmount(); assert.equal(listeners.size, 0); assert.equal(mediaListeners.size, 0); assert.equal(timers.size, 0) },
  }
}

for (const tool of tools) test(`${tool.name} import failure stays local, preserves real articles and retries after reopening`, async () => {
  const h = mount()
  try {
    await h.flush()
    h.assertLocal()
    const article = h.article()
    assert.ok(article)
    assert.equal(h.findText('可读的公开文章'), true)
    assert.equal(h.pending.length, 0, 'closed tools do not start optional imports')
    await h.open(tool)
    assert.equal(h.pending.length, 1)
    assert.equal(h.pending[0].name, tool.name)
    h.pending[0].reject(new Error('simulated optional chunk failure')); await h.flush()
    assert.equal(h.findText('工具未加载，请收起后重新打开。'), true)
    assert.equal(h.findText('这一页出了点小问题'), false)
    assert.equal(h.article(), article, 'the existing real article node is not replaced')
    h.assertLocal()
    await h.close(tool)
    assert.equal(h.findText('工具未加载，请收起后重新打开。'), false)
    await h.open(tool)
    assert.equal(h.pending.length, 2)
    h.pending[1].resolve({ name: 'RecoveredOptionalTool', setup: () => () => vue.h('p', null, '可选工具恢复') }); await h.flush()
    assert.equal(h.findText('可选工具恢复'), true)
    assert.equal(h.article(), article)
    h.assertLocal()
  } finally { h.unmount() }
})

for (const phase of ['setup', 'render']) test(`loaded-tool ${phase} errors still reach the actual global ErrorBoundary`, async () => {
  const h = mount()
  try {
    await h.open()
    const error = new Error(`loaded tool ${phase} error`)
    h.pending[0].resolve({ name: 'BrokenLoadedTool', setup() {
      if (phase === 'setup') throw error
      return () => { throw error }
    } }); await h.flush()
    assert.equal(h.findText('这一页出了点小问题'), true)
    assert.equal(h.findText('工具未加载，请收起后重新打开。'), false)
    assert.equal(h.article(), undefined)
    assert.equal(h.telemetry.length, 1); assert.equal(h.telemetry[0], error)
    assert.equal(h.errors.length, 1)
    assert.deepEqual(h.uncaught, [])
  } finally { h.unmount() }
})

test('closing the actual outer tools disclosure ignores a late optional import rejection', async () => {
  const h = mount()
  try {
    await h.open()
    const article = h.article()
    await h.closeOuter()
    h.pending[0].reject(new Error('late abandoned import')); await h.flush()
    assert.equal(h.findText('工具未加载，请收起后重新打开。'), false)
    assert.equal(h.findText('这一页出了点小问题'), false)
    assert.equal(h.article(), article)
    h.assertLocal()
  } finally { h.unmount() }
})

test('unmounting the actual list ignores a late optional import rejection and detaches listeners', async () => {
  const h = mount()
  await h.open()
  h.unmount()
  h.pending[0].reject(new Error('late unmounted import')); await h.flush()
  h.assertLocal()
})
