import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as collections from '../src/lib/blog-collections.ts'
import { suggestLoadedBlogFilters } from '../src/lib/blog-search-suggestions.ts'
import { createEmptyState } from './helpers/blog-list-empty.mjs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const listSource = read('src/views/BlogListView.vue')
const emptySource = read('src/components/BlogListEmpty.vue')
function compile(source, id) {
  const { descriptor, errors } = parse(source)
  assert.deepEqual(errors, [])
  return ts.transpileModule(compileScript(descriptor, { id, inlineTemplate: true,
    templateOptions: { compilerOptions: { hoistStatic: false } } }).content, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  } }).outputText
}
const importEdge = "import('@/components/BlogListEmpty.vue')"
assert.equal(listSource.split(importEdge).length, 2)
const listCode = compile(listSource.replace(importEdge, 'loadEmpty()'), 'block112-real-list')
const emptyCode = compile(emptySource, 'block112-real-empty')
const boundaryCode = compile(read('src/components/ErrorBoundary.vue'), 'block112-real-boundary')
const noop = () => {}
const settle = async () => { await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }
const walk = node => [node, ...node.children.flatMap(walk)]
const text = node => node.type === '#comment' ? '' : node.text + node.children.map(text).join('')
const row = (slug, tags) => ({ slug, tags, title: 'Loaded article', summary: '', author: 'tangwz', created_at: 1700000000000 })
const posts = [row('one', 'Road,系列:Road'), row('two', 'Road trip,专栏:Road notes'), row('three', 'Kitchen road')]

// The full actual parent, actual lazy child, and actual ErrorBoundary run in a
// Vue memory renderer. Browser directives/services/layout are deliberately stubbed.
function mount({ query = { q: 'road', tag: 'Missing' }, mobile = false, saved = [], initial = posts } = {}) {
  const requests = [], writes = [], errors = [], warnings = [], telemetry = [], pending = [], focusMoves = []
  const timers = new Map(), listeners = new Map(), mediaListeners = new Map()
  const savedSlugs = vue.shallowRef(new Set(saved)), readUnavailable = vue.ref(false)
  const route = vue.reactive({ name: 'blog', path: '/blog', fullPath: `/blog?${new URLSearchParams(query)}#keep`, query: { ...query }, hash: '#keep' })
  const document = { body: null, activeElement: null,
    addEventListener: (type, fn) => listeners.set(type, fn), removeEventListener: type => listeners.delete(type) }
  const media = { matches: mobile, addEventListener: (type, fn) => mediaListeners.set(type, fn), removeEventListener: type => mediaListeners.delete(type) }
  const imports = {
    vue: { ...vue, vModelText: {}, vModelSelect: {} },
    'vue-router': { useRoute: () => route, onBeforeRouteLeave: noop, useRouter: () => ({
      resolve: path => ({ query: Object.fromEntries(new URL(path, 'https://test.invalid').searchParams) }),
      async replace(value) { writes.push(['route', value]); route.query = value.query; route.hash = value.hash },
    }) },
    '@/config': { blogConfig: {}, coupleConfig: { names: ['Tangwz', 'Lixq'] } },
    '@/composables/useSiteConfig': { useSiteConfig: () => ({ name: 'Blog' }) },
    '@/composables/useProfileHome': { useProfileHome: () => ({ homePath: vue.ref('/') }) },
    '@/composables/useSiteSettings': { useSiteSettings: () => vue.ref(null) },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null) },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs, readUnavailable,
      sessionOnly: vue.ref(false), toggleBookmark: noop, removeBookmarks: noop, refresh: noop }) },
    '@/composables/blogBrowseCache': { trackBlogBrowseNavigation: noop, saveBlogBrowseSnapshot: noop, clearBlogBrowseSnapshot: noop,
      takeBlogBrowseSnapshot: () => ({ listPath: '/blog', posts: initial, nextOffset: initial.length, hasMore: false, filtersOpen: mobile }) },
    '@/lib/api': { fetchPosts: async (...args) => { requests.push(args); throw Error('Unexpected public request') } },
    '@/lib/blog-collections-minimal': collections,
    '@/lib/blog-collection-browser': collections,
    '@/lib/blog-search-suggestions': { suggestLoadedBlogFilters },
    '@/lib/telemetry': { reportCapturedError: error => telemetry.push(error) },
  }
  const support = { props: ['text'], setup: props => () => vue.h('span', null, props.text ?? '') }
  function evaluate(code) {
    const module = { exports: {} }
    vm.runInNewContext(code, { module, exports: module.exports, Error, AbortController, URL, Date, document,
      console: { error: (...args) => errors.push(args) },
      window: { matchMedia: () => media, location: { reload: noop }, localStorage: {
        getItem: () => null, setItem: (...args) => writes.push(['storage', ...args]), removeItem: (...args) => writes.push(['storage', ...args]),
      } },
      setTimeout(fn) { const id = timers.size + 1; timers.set(id, fn); return id }, clearTimeout: id => timers.delete(id),
      loadEmpty() {
        const task = {}; task.promise = new Promise((resolve, reject) => Object.assign(task, { resolve, reject }))
        pending.push(task); return task.promise
      },
      require(id) {
        if (id.endsWith('.vue')) return { __esModule: true, default: support }
        assert.ok(Object.hasOwn(imports, id), `Unexpected dependency: ${id}`)
        return imports[id]
      },
    })
    return module.exports.default
  }
  function matches(node, selector) {
    if (selector.startsWith('.')) return (node.props.class ?? '').split(/\s+/).includes(selector.slice(1))
    if (selector.startsWith('[')) {
      const [, attr, value] = selector.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/) ?? []
      return attr && Object.hasOwn(node.props, attr) && (value === undefined || node.props[attr] === value)
    }
    return node.type === selector
  }
  const host = (type, content = '') => vue.markRaw({ type, text: content, children: [], props: {}, parent: null, open: false,
    get parentElement() { return this.parent },
    contains(node) { return walk(this).includes(node) },
    closest(selector) { return selector.split(',').some(s => matches(this, s.trim())) ? this : this.parent?.closest(selector) ?? null },
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null },
    querySelectorAll(selector) { return walk(this).filter(node => node !== this && selector.split(',').some(s => matches(node, s.trim()))) },
    getBoundingClientRect: () => ({ top: 100, bottom: 120 }), scrollIntoView: noop,
    focus(options) { document.activeElement = this; focusMoves.push({ node: this, options }) },
  })
  function detach(node) { if (node.parent) { const index = node.parent.children.indexOf(node); if (index >= 0) node.parent.children.splice(index, 1) }; node.parent = null }
  function insert(node, parent, anchor) { detach(node); node.parent = parent; const index = anchor ? parent.children.indexOf(anchor) : -1; parent.children.splice(index < 0 ? parent.children.length : index, 0, node) }
  const body = host('body'); document.body = body; document.activeElement = body
  const renderer = vue.createRenderer({
    createElement: type => host(type), createText: content => host('#text', content), createComment: content => host('#comment', content),
    insert, remove: detach, setText: (node, content) => { node.text = content },
    setElementText(node, content) { for (const child of node.children) child.parent = null; node.text = content; node.children = [] },
    parentNode: node => node.parent, nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    patchProp(node, key, _old, value) { node.props[key] = value; if (key === 'open') node.open = value },
    querySelector: () => body,
    insertStaticContent(content, parent, anchor) { const node = host('#static', content); insert(node, parent, anchor); return [node, node] },
  })
  const root = host('root'), list = evaluate(listCode), boundary = evaluate(boundaryCode), empty = evaluate(emptyCode)
  const app = renderer.createApp({ render: () => vue.h(boundary, null, { default: () => vue.h(list) }) })
  app.component('RouterLink', { props: ['to'], setup(_props, { slots }) { return () => vue.h('a', null, slots.default?.()) } })
  app.directive('reveal', {})
  app.config.warnHandler = warning => warnings.push(warning)
  app.config.errorHandler = error => errors.push(error)
  app.mount(root)
  const suggestions = () => walk(root).filter(node => node.type === 'button' && node.props.class?.includes('suggestion-chip'))
  const search = () => walk(root).find(node => node.props['aria-label'] === '搜索文章')
  const findButton = label => walk(root).find(node => node.type === 'button' && text(node).trim() === label)
  return { root, pending, route, savedSlugs, readUnavailable, focusMoves, errors, warnings, telemetry, writes, requests, suggestions, search, findButton,
    async resolve() { assert.equal(pending.length, 1); pending[0].resolve({ __esModule: true, default:empty }); await settle() },
    async type(value) { search().props['onUpdate:modelValue'](value); await settle() },
    assertLocal() { assert.deepEqual(requests, []); assert.deepEqual(writes, []); assert.deepEqual(errors, []); assert.deepEqual(telemetry, []); assert.deepEqual(warnings, []) },
    unmount() { app.unmount(); assert.equal(listeners.size, 0); assert.equal(mediaListeners.size, 0); assert.equal(timers.size, 0) },
  }
}
function press(h, target, key, extra = {}) {
  const list = target.parent.parent
  assert.equal(list.type, 'ul')
  const event = { key, target, currentTarget: list, prevented: false, stopped: false,
    preventDefault() { this.prevented = true }, stopPropagation() { this.stopped = true }, ...extra }
  list.props.onKeydown(event)
  return event
}

test('Block112 real parent passes live saved facets through a delayed lazy child and preserves grid siblings', async () => {
  const h = mount({ query: { q: 'old', tag: 'Missing', saved: '1' }, saved: ['one'] })
  try {
    await settle()
    assert.equal(h.pending.length, 1)
    assert.equal(h.suggestions().length, 0)
    await h.type('road')
    await h.resolve()
    assert.deepEqual(h.suggestions().map(text), ['Road1', '系列 · Road1', '系列:Road1'])
    const ul = h.suggestions()[0].parent.parent
    assert.equal(ul.parent.props.class, 'state')
    assert.ok(ul.parent.children.some(node => node.type === 'div' && node.children.some(child => text(child).includes('已加载文章中没有匹配项'))))
    h.savedSlugs.value = new Set(['two'])
    await settle()
    assert.deepEqual(h.suggestions().map(text), ['Road trip1', '专栏 · Road notes1', '专栏:Road notes1'])
    h.readUnavailable.value = true; await settle()
    assert.equal(h.suggestions().length, 0)
    assert.match(text(h.root), /本机收藏状态尚未核实/)
    h.readUnavailable.value = false; await settle()
    assert.equal(h.suggestions().length, 3)
    h.assertLocal()
  } finally { h.unmount() }
})

test('Block112 actual suggestion buttons support bounded arrows, Home/End and Escape without changing filters', async () => {
  const h = mount()
  try {
    await settle(); await h.resolve()
    const buttons = h.suggestions()
    assert.equal(buttons.length, 5)
    assert.ok(buttons.every(node => node.props.type === 'button' && node.props.tabindex === undefined))
    const before = JSON.stringify(h.route)
    assert.equal(press(h, buttons[0], 'ArrowDown').prevented, true)
    assert.equal(h.focusMoves.at(-1).node, buttons[1])
    assert.equal(h.focusMoves.at(-1).options.preventScroll, true)
    press(h, buttons[1], 'End'); assert.equal(h.focusMoves.at(-1).node, buttons.at(-1))
    press(h, buttons.at(-1), 'ArrowDown'); assert.equal(h.focusMoves.at(-1).node, buttons.at(-1))
    press(h, buttons.at(-1), 'Home'); assert.equal(h.focusMoves.at(-1).node, buttons[0])
    press(h, buttons[0], 'ArrowUp'); assert.equal(h.focusMoves.at(-1).node, buttons[0])
    for (const extra of [{ isComposing: true }, { keyCode: 229 }, { altKey: true }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { defaultPrevented: true }]) {
      for (const key of ['ArrowDown', 'Home', 'Escape']) {
        const count = h.focusMoves.length
        assert.equal(press(h, buttons[0], key, extra).prevented, false)
        assert.equal(h.focusMoves.length, count)
      }
    }
    for (const key of ['Tab', 'Enter', ' ', 'ArrowLeft', 'ArrowRight']) assert.equal(press(h, buttons[0], key).prevented, false)
    const escape = press(h, buttons[1], 'Escape')
    assert.equal(escape.prevented, true); assert.equal(escape.stopped, true)
    assert.equal(h.focusMoves.at(-1).node, h.search())
    assert.equal(h.suggestions()[0], buttons[0], 'navigation never selects a filter or replaces the list')
    assert.equal(JSON.stringify(h.route), before)
    assert.match(text(h.root), /Missing/)
    h.assertLocal()
  } finally { h.unmount() }
})

for (const mobile of [false, true]) test(`Block112 real child suggestion event selects a facet and restores ${mobile ? 'mobile toggle' : 'desktop search'} focus`, async () => {
  const h = mount({ mobile })
  try {
    await settle(); await h.resolve()
    const button = h.suggestions().find(node => text(node) === '系列 · Road1')
    assert.ok(button)
    button.props.onClick(); await settle()
    assert.equal(h.suggestions().length, 0)
    assert.equal(typeof h.search().props['onUpdate:modelValue'], 'function')
    assert.match(text(h.root), /当前显示 1 篇/)
    assert.match(text(h.root), /系列：Road/)
    assert.equal(h.focusMoves.at(-1).node.props['aria-label'], mobile ? '筛选文章' : '搜索文章')
    if (mobile) {
      assert.equal(h.focusMoves.at(-1).options.preventScroll, true)
      assert.equal(h.focusMoves.at(-1).node.props['aria-expanded'], false)
    }
    h.assertLocal()
  } finally { h.unmount() }
})

test('Block112 lazy empty import failure stays local with a real reset control and explicit remount retry', async () => {
  const h = mount()
  try {
    await settle(); h.pending[0].reject(new Error('simulated empty chunk failure')); await settle()
    assert.match(text(h.root), /筛选说明暂未加载/)
    assert.doesNotMatch(text(h.root), /这一页出了点小问题/)
    const reset = h.findButton('清除全部筛选，浏览文章')
    assert.ok(reset); assert.equal(reset.props.type, 'button')
    reset.props.onClick(); await settle()
    assert.equal(h.focusMoves.at(-1).node, h.search())
    assert.match(text(h.root), /当前显示 3 篇/)
    await h.type('unmatched'); await settle()
    assert.equal(h.pending.length, 2, 'new empty-state mount retries the failed chunk without an automatic loop')
    h.pending[1].resolve({ __esModule: true, default:{ setup: () => () => vue.h('p', null, '已恢复空态说明') } }); await settle()
    assert.match(text(h.root), /已恢复空态说明/)
    h.assertLocal()
  } finally { h.unmount() }
})

test('Block112 unmounted lazy empty callback cannot restore UI or focus', async () => {
  const h = mount()
  await settle()
  h.unmount()
  const focusCount = h.focusMoves.length
  h.pending[0].reject(new Error('late empty rejection')); await settle()
  assert.equal(h.focusMoves.length, focusCount)
  assert.equal(h.root.children.length, 0)
  h.assertLocal()
})

test('Block112 loaded empty component runtime errors are not mistaken for import failures', async () => {
  const h = mount()
  try {
    await settle()
    const error = new Error('loaded empty setup failure')
    h.pending[0].resolve({ __esModule: true, default:{ setup() { throw error } } }); await settle()
    assert.match(text(h.root), /这一页出了点小问题/)
    assert.deepEqual(h.telemetry, [error])
    assert.equal(h.errors.length, 1)
    assert.deepEqual(h.requests, [])
    assert.deepEqual(h.writes, [])
  } finally { h.unmount() }
})

test('Block112 actual child preserves 80-unit and supplementary Unicode boundaries and rejects isolated surrogates', () => {
  for (const query of ['x'.repeat(80), '😀', '𐐨', 'Café']) {
    const name = query === '𐐨' ? '𐐀' : query === 'Café' ? 'Café' : query
    const h = createEmptyState({ savedOnly: false, query, tags: [{ name, count: 1 }] })
    try { assert.equal(h.setup.suggestions.value[0].value, name) } finally { h.stop() }
  }
  for (const query of ['x'.repeat(81), '\ud83d', '\ude00', '😀\ud83d', '\ude00\ud83d']) {
    const h = createEmptyState({ savedOnly: false, query, tags: [{ name: query, count: 1 }] })
    try { assert.deepEqual(Array.from(h.setup.suggestions.value), []) } finally { h.stop() }
  }
  assert.match(listSource, /\.tag-count\s*\{[^}]*font-variant-numeric: tabular-nums/)
  assert.match(emptySource, /\.tag-chip\.suggestion-chip\s*\{\s*min-height: 48px/)
  assert.match(emptySource, /\.tag-chip:focus-visible\s*\{[^}]*outline:/)
})
