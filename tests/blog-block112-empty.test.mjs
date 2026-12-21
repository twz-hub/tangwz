import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as collections from '../src/lib/blog-collections.ts'
import * as archive from '../src/lib/blog-archive.ts'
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
const listCode = compile(listSource.replace(importEdge, 'loadEmpty()')
  .replace("import('@/components/BlogAnnualArchive.vue')", 'loadArchive()')
  .replace("import('@/lib/blog-archive')", 'loadArchiveDates()'), 'block112-real-list')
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
function mount({ query = { q: 'road', tag: 'Missing' }, mobile = false, saved = [], initial = posts, hasMore = false, unavailable = false, now = new Date('2025-02-01T12:00:00Z') } = {}) {
  const requests = [], writes = [], errors = [], warnings = [], telemetry = [], pending = [], focusMoves = []
  const timers = new Map(), listeners = new Map(), mediaListeners = new Map()
  const savedSlugs = vue.shallowRef(new Set(saved)), readUnavailable = vue.ref(unavailable)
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
      takeBlogBrowseSnapshot: () => ({ listPath: '/blog', posts: initial, nextOffset: initial.length, hasMore, filtersOpen: mobile }) },
    '@/lib/api': { fetchPosts: async (...args) => { requests.push(args); throw Error('Unexpected public request') } },
    '@/lib/blog-collections-minimal': collections,
    '@/lib/blog-collection-browser': collections,
    '@/lib/blog-search-suggestions': { suggestLoadedBlogFilters },
    '@/lib/telemetry': { reportCapturedError: error => telemetry.push(error) },
  }
  const support = { props: ['text'], setup: props => () => vue.h('span', null, props.text ?? '') }
  function evaluate(code) {
    const module = { exports: {} }
    vm.runInNewContext(code, { module, exports: module.exports, Error, AbortController, URL, Date: class extends Date { constructor(...args) { super(...(args.length ? args : [now])) } }, document,
      console: { error: (...args) => errors.push(args) },
      window: { matchMedia: () => media, location: { reload: noop }, localStorage: {
        getItem: () => null, setItem: (...args) => writes.push(['storage', ...args]), removeItem: (...args) => writes.push(['storage', ...args]),
      } },
      setTimeout(fn) { const id = timers.size + 1; timers.set(id, fn); return id }, clearTimeout: id => timers.delete(id),
      loadArchive: async () => ({ __esModule: true, default: { props: ['modelValue'],
        setup: (_props, { emit }) => () => vue.h('button', { type: 'button', onClick: () => emit('update:modelValue', { year: 2025, month: 1 }) }, '选用测试年月') } }),
      loadArchiveDates: async () => archive,
      loadEmpty() {
        const task = {}; task.promise = new Promise((resolve, reject) => Object.assign(task, { resolve, reject }))
        pending.push(task); return task.promise
      },
      require(id) {
        if (id.endsWith('.vue')) return { __esModule: true, default: support }
        if (id === '@/lib/blog-search-filters') return {}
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
    get dataset() { return { recoveryClause: this.props['data-recovery-clause'] } },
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
  const recoveries = () => walk(root).filter(node => node.type === 'button' && node.props.class?.includes('clause-recovery'))
  return { root, pending, route, savedSlugs, readUnavailable, focusMoves, errors, warnings, telemetry, writes, requests, suggestions, recoveries, search, findButton,
    activeElement: () => document.activeElement,
    flushTimers() { const queued = [...timers.values()]; timers.clear(); for (const fn of queued) fn() },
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

const clauseQuery = (where, extra = {}) => ({ where: JSON.stringify(where), ...extra })
const clause = (value, field = 'title', excluded = false) => ({ value, field, excluded })
const makeListPost = (slug, tags, title, summary, author = 'lixq', created_at = new Date(2025, 0, 10).getTime()) => ({ slug, tags, title, summary, author, created_at })

test('Block113 clause-only recovery plans current loaded results without query, requests or persistence', async () => {
  const h = mount({ query: clauseQuery([clause('Absent')]), hasMore: true })
  try {
    await settle()
    assert.equal(h.recoveries().length, 0, 'no planner UI before lazy resolution')
    await h.resolve()
    const buttons = h.recoveries()
    assert.equal(buttons.length, 1)
    assert.match(text(buttons[0]), /仅移除「包含 · 标题 · Absent」· 已加载 3 篇/)
    assert.equal(buttons[0].props.type, 'button')
    assert.match(text(h.root), /其余关键词、标签、合集、收藏、年月与排序保持不变/)
    h.assertLocal()
    buttons[0].props.onClick(); await settle()
    assert.match(text(h.root), /当前显示 3 篇/)
    assert.equal(h.recoveries().length, 0)
    assert.equal(h.focusMoves.at(-1).node, h.search())
    assert.equal(h.focusMoves.at(-1).options.preventScroll, true)
    h.assertLocal()
    h.flushTimers(); await settle()
    assert.equal(h.route.query.where, undefined)
    assert.equal(h.route.hash, '#keep')
    assert.equal(h.writes.length, 1)
    assert.equal(h.writes[0][0], 'route')
    assert.deepEqual(h.requests, [], 'recovery never discovers more pages, even with hasMore')
  } finally { h.unmount() }
})

for (const mobile of [false, true]) test(`Block113 narrow recovery preserves the entire ${mobile ? 'mobile' : 'desktop'} combination including local archive`, async () => {
  const blocking = clause('Weekend', 'title', true), retained = clause('Lixq', 'author')
  const data = [
    makeListPost('old', 'Road,系列:Road', 'Weekend', 'road walk'),
    makeListPost('new', 'Road,系列：Road', 'Weekend', 'walk road', 'lixq', new Date(2025, 0, 20).getTime()),
    makeListPost('other-month', 'Road,系列:Road', 'Weekend', 'road walk', 'lixq', new Date(2025, 1, 10).getTime()),
    makeListPost('wrong-tag', 'Road trip,系列:Road', 'Weekend', 'road walk'),
    makeListPost('wrong-author', 'Road,系列:Road', 'Weekend', 'road walk', 'tangwz'),
    makeListPost('wrong-scope', 'Road,系列:Road', 'Weekend road walk', ''),
    makeListPost('unsaved', 'Road,系列:Road', 'Weekend', 'road walk'),
  ]
  const query = clauseQuery([blocking, retained], { q: 'road walk', match: 'all', in: 'summary', sort: 'oldest', tag: 'Road', collection: '系列：Road', saved: '1', extra: 'keep' })
  const h = mount({ query, mobile, initial: data, saved: data.filter(p => p.slug !== 'unsaved').map(p => p.slug), hasMore: true })
  try {
    await settle()
    const summary = walk(h.root).find(n => n.type === 'summary' && text(n) === '更多本机工具与站点信息')
    summary.parent.props.onClick({ target: summary, currentTarget: summary.parent, preventDefault: noop }); await settle()
    const archive = walk(h.root).find(n => n.type === 'summary' && text(n) === '年度归档').parent
    archive.open = true; await archive.props.onToggle({ currentTarget: archive }); await settle()
    h.findButton('选用测试年月').props.onClick(); await settle()
    await h.resolve()
    assert.equal(h.recoveries().length, 1)
    const button = h.recoveries()[0]
    assert.match(text(button), /仅移除「排除 · 标题 · Weekend」· 已加载 2 篇/)
    h.assertLocal()
    button.props.onClick(); await settle()
    assert.match(text(h.root), /当前显示 2 篇/)
    assert.match(text(h.root), /2025 年 · 1 月（本次列表）/)
    const cards = walk(h.root).filter(n => n.props['data-search-slug'])
    assert.deepEqual(cards.map(n => n.props['data-search-slug']), ['old', 'new'])
    assert.equal(h.focusMoves.at(-1).node, h.search())
    h.assertLocal()
    h.flushTimers(); await settle()
    const { where: _where, ...other } = query
    for (const [key, value] of Object.entries(other)) assert.equal(h.route.query[key], value, key)
    assert.deepEqual(JSON.parse(h.route.query.where), [retained])
    assert.equal(h.route.hash, '#keep')
    assert.deepEqual(h.requests, [])
    assert.ok(h.writes.every(([kind]) => kind === 'route'))
  } finally { h.unmount() }
})

test('Block113 canonical keyword modes, scopes, Unicode and exclusions are reused by recovery counts', async () => {
  for (const [query, expected] of [
    [{ q: 'road walk', match: 'phrase' }, 1],
    [{ q: 'road walk', match: 'all' }, 2],
    [{ q: 'road walk', match: 'any' }, 3],
    [{ q: 'road walk', match: 'advanced' }, 2],
    [{ q: 'road', in: 'title' }, 1],
    [{ q: 'road', in: 'summary' }, 1],
    [{ q: 'road', in: 'tags' }, 1],
    [{ q: 'lixq', in: 'author' }, 3],
    [{ q: 'σ' }, 1], [{ q: 'Café' }, 1], [{ q: '𐐨' }, 1],
  ]) {
    const data = [
      makeListPost('phrase', '', 'road walk', ''),
      makeListPost('split', '', 'walk', 'road', 'lixq'),
      makeListPost('tag', 'road', 'ΟΣ Café 𐐀', ''),
    ]
    const h = mount({ query: clauseQuery([clause('Absent')], query), initial: data })
    try {
      await settle(); await h.resolve()
      const expectedCount = expected
      assert.equal(h.recoveries().length, 1, JSON.stringify(query))
      assert.match(text(h.recoveries()[0]), new RegExp(`已加载 ${expectedCount} 篇$`), JSON.stringify(query))
      h.recoveries()[0].props.onClick(); await settle()
      assert.match(text(h.root), new RegExp(`当前显示 ${expectedCount} 篇`))
      h.assertLocal()
    } finally { h.unmount() }
  }
})

test('Block113 shows at most three productive single-clause relaxations in original order', async () => {
  const clauses = ['A', 'B', 'C', 'D'].map(value => clause(value))
  const initial = [
    makeListPost('miss-a', '', 'B C D', ''),
    makeListPost('miss-b', '', 'A C D', ''),
    makeListPost('miss-c', '', 'A B D', ''),
    makeListPost('miss-d', '', 'A B C', ''),
  ]
  const h = mount({ query: clauseQuery(clauses), initial })
  try {
    await settle(); await h.resolve()
    assert.deepEqual(h.recoveries().map(text), [
      '仅移除「包含 · 标题 · A」· 已加载 1 篇',
      '仅移除「包含 · 标题 · B」· 已加载 1 篇',
      '仅移除「包含 · 标题 · C」· 已加载 1 篇',
    ])
    h.assertLocal()
  } finally { h.unmount() }
})

test('Block113 unproductive combinations, malformed/long queries and unavailable bookmarks never claim a recovery', async () => {
  for (const options of [
    { query: clauseQuery([clause('Absent'), clause('Another absent')]) },
    { query: clauseQuery([clause('Absent')], { tag: 'road' }) },
    { query: clauseQuery([clause('Absent')], { collection: '系列:road' }) },
    { query: clauseQuery([clause('Absent')], { q: 'x'.repeat(81) }) },
    { query: clauseQuery([clause('Absent')], { q: '\ud83d' }) },
    { query: clauseQuery([clause('Absent')], { saved: '1' }), unavailable: true, saved: ['one'] },
    { query: clauseQuery([clause('Absent')], { saved: '1' }), saved: [] },
  ]) {
    const h = mount(options)
    try { await settle(); await h.resolve(); assert.equal(h.recoveries().length, 0); h.assertLocal() } finally { h.unmount() }
  }
})

test('Block113 live invalidation moves focus only when the focused recovery is removed', async () => {
  const h = mount({ query: clauseQuery([clause('Absent')], { saved: '1' }), saved: ['one'] })
  try {
    await settle(); await h.resolve()
    h.recoveries()[0].focus()
    h.savedSlugs.value = new Set(); await settle()
    assert.equal(h.recoveries().length, 0)
    assert.equal(h.focusMoves.at(-1).node, h.search())
    h.savedSlugs.value = new Set(['one']); await settle()
    assert.equal(h.recoveries().length, 1)
    h.recoveries()[0].focus()
    const count = h.focusMoves.length
    h.readUnavailable.value = true; await settle()
    assert.equal(h.recoveries().length, 0)
    assert.equal(h.focusMoves.at(-1).node, h.search(), 'loss of bookmark certainty moves focus from a removed recovery')
    assert.equal(h.focusMoves.length, count + 1)
    h.readUnavailable.value = false; await settle()
    h.recoveries()[0].focus()
    h.readUnavailable.value = true; await settle()
    assert.equal(h.focusMoves.at(-1).node, h.search())
    h.readUnavailable.value = false; await settle()
    h.recoveries()[0].focus()
    h.search().focus()
    const externalFocusCount = h.focusMoves.length
    h.savedSlugs.value = new Set(); await settle()
    assert.equal(h.recoveries().length, 0)
    assert.equal(h.focusMoves.length, externalFocusCount, 'invalidating a recovery must not steal focus from another control')
    assert.equal(h.activeElement(), h.search())
    h.assertLocal()
  } finally { h.unmount() }
})

test('Block113 detached recovery controls cannot remove changed conditions, act on stale bookmarks or after unmount', async () => {
  const h = mount({ query: clauseQuery([clause('Absent')]), saved: ['one'] })
  await settle(); await h.resolve()
  const staleClick = h.recoveries()[0].props.onClick
  h.route.query = clauseQuery([clause('Different')]); await settle()
  const focusBefore = h.focusMoves.length
  staleClick(); await settle()
  assert.equal(h.recoveries().length, 1)
  assert.match(text(h.recoveries()[0]), /Different/)
  assert.equal(h.focusMoves.length, focusBefore, 'a stale callback cannot remove the replacement clause or move focus')
  h.route.query = clauseQuery([clause('Absent'), clause('road', 'title', true)]); await settle()
  const current = h.recoveries()[0]
  assert.ok(current)
  h.readUnavailable.value = true; await settle()
  current.props.onClick(); await settle()
  assert.equal(h.recoveries().length, 0)
  h.readUnavailable.value = false; await settle()
  const detached = h.recoveries()[0]
  const focusCount = h.focusMoves.length
  h.unmount(); detached.props.onClick(); await settle()
  assert.equal(h.focusMoves.length, focusCount)
  h.assertLocal()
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
