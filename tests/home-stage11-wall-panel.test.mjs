import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, compileStyle, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const { descriptor, errors } = parse(read('src/components/HomeActivityWall.vue'))
assert.deepEqual(errors, [])
const id = 'data-v-home-wall'
const transpile = source => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const componentCode = transpile(compileScript(descriptor, { id, inlineTemplate: true }).content)
const helperCode = transpile(read('src/lib/home-activity-wall.ts'))
const forbidden = name => () => assert.fail(`Presentation panel attempted ${name}`)
function evaluate(code, imports) {
  const module = { exports: {} }
  const browser = {}
  for (const name of ['localStorage', 'sessionStorage', 'indexedDB']) {
    Object.defineProperty(browser, name, { get: forbidden(name) })
  }
  vm.runInNewContext(code, {
    module, exports: module.exports, window: browser, document: browser,
    fetch: forbidden('fetch'), setTimeout: forbidden('setTimeout'), setInterval: forbidden('setInterval'),
    require(name) {
      assert.ok(Object.hasOwn(imports, name), `Unexpected dependency: ${name}`)
      return imports[name]
    },
  })
  return module.exports
}
const helper = evaluate(helperCode, {})
const batchHistory = evaluate(transpile(read('src/lib/local-batch-history.ts')), {})
const component = evaluate(componentCode, {
  vue,
  '@/lib/home-activity-wall': helper,
  '@/lib/local-batch-history': batchHistory,
  '@/composables/useSiteConfig': { resolveProfile: key => ({ name: key === 'lixq' ? 'Lixq' : 'Tangwz' }) },
  '@/utils': { safeStorage: { get: () => null, set: () => true } },
}).default

const node = (tag, text = '') => ({ tag, text, props: {}, children: [], parent: null })
const renderer = vue.createRenderer({
  createElement: tag => node(tag), createText: text => node('text', text), createComment: text => node('comment', text),
  setText: (item, text) => { item.text = text },
  setElementText: (item, text) => { item.text = text; item.children = [] },
  parentNode: item => item.parent,
  nextSibling: item => item.parent?.children[item.parent.children.indexOf(item) + 1] ?? null,
  patchProp: (item, key, _old, value) => { item.props[key] = value },
  insert(item, parent, anchor = null) {
    if (item.parent) item.parent.children.splice(item.parent.children.indexOf(item), 1)
    parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, item)
    item.parent = parent
  },
  remove(item) {
    if (item.parent) item.parent.children.splice(item.parent.children.indexOf(item), 1)
    item.parent = null
  },
})
const descendants = item => [item, ...item.children.flatMap(descendants)]
const text = item => !item || item.tag === 'comment' ? '' : item.text + item.children.map(text).join('')
const post = (slug, author = 'tangwz', created_at = 1797033600000) => ({
  slug, author, title: `Title ${slug}`, summary: `Summary ${slug}`, tags: '', created_at, updated_at: created_at,
})
const moment = (id, author = 'lixq', created_at = 1797033601000) => ({
  id, author, content: `Moment ${id}`, created_at,
})
function mount(initial = {}, count = 1) {
  const props = vue.reactive({ posts: [post('first')], moments: [moment(1)], postsStatus: 'ready', ...initial })
  const root = node('root')
  const app = renderer.createApp({ render: () => vue.h('div', Array.from({ length: count }, (_, index) => vue.h(component, { ...props, key: index }))) })
  app.component('RouterLink', {
    props: ['to'],
    setup: (props, { slots }) => () => vue.h('a', { href: props.to }, slots.default?.()),
  })
  app.mount(root)
  const nodes = () => descendants(root)
  const selects = () => nodes().filter(item => item.tag === 'select')
  const searchInputs = () => nodes().filter(item => item.tag === 'input')
  return {
    props, root, nodes, selects, searchInputs,
    cards: () => nodes().filter(item => item.tag === 'article'),
    links: () => nodes().filter(item => item.tag === 'a' && item.props.download !== 'tangwz-home-activity.json'),
    messages: () => nodes().filter(item => item.props.role === 'status').map(text).join(' '),
    async select(index, value) { selects()[index].props.onChange({ target: { value } }); await vue.nextTick() },
    async update(values) { Object.assign(props, values); await vue.nextTick() },
    async clear() { nodes().find(item => item.tag === 'button').props.onClick(); await vue.nextTick() },
    unmount: () => app.unmount(),
  }
}

const localDate = (month, day) => new Date(2026, month - 1, day, 12).getTime()
const click = async item => { assert.ok(item, 'control is present'); item.props.onClick(); await vue.nextTick() }
const byAttr = (h, name, value) => h.nodes().find(item => item.props[name] === value)

test('Block69 daily index aggregates both sources and selects a date while preserving month alternatives', async () => {
  const h = mount({
    posts: [post('feb-4', 'tangwz', localDate(2, 4)), post('feb-5', 'lixq', localDate(2, 5)), post('jan', 'lixq', localDate(1, 3))],
    moments: [moment(1, 'lixq', localDate(2, 4)), moment(2, 'tangwz', localDate(2, 5))],
  })
  try {
    assert.match(text(byAttr(h, 'data-activity-day', '2026-02-04')), /文章 1.*动态 1/)
    await click(byAttr(h, 'data-activity-day', '2026-02-04'))
    assert.equal(h.cards().length, 2)
    assert.equal(byAttr(h, 'data-activity-day', '2026-02-04').props['aria-pressed'], true)
    assert.ok(byAttr(h, 'data-activity-day', '2026-02-05'), 'other matching days remain available')
    assert.match(text(h.root), /当前结果：文章 1 篇、动态 1 条/)
    assert.match(text(h.root), /涉及 2 位作者、1 个发布日/)
    const month = h.searchInputs().find(item => item.props.type === 'month')
    month.props.onChange({ target: { value: '2026-01' } })
    await vue.nextTick()
    assert.equal(h.cards().length, 1, 'an explicit month switch clears only the incompatible day')
    assert.equal(byAttr(h, 'data-remove-filter', 'day'), undefined)
    assert.ok(byAttr(h, 'data-remove-filter', 'month'))
  } finally { h.unmount() }
})

test('Block69 source and author facets expose contextual counts without replacing fixed snapshot totals', async () => {
  const h = mount({ posts: [post('feb', 'tangwz', localDate(2, 4))], moments: [moment(1, 'lixq', localDate(2, 4))] })
  try {
    await h.select(0, 'posts')
    await h.select(1, 'lixq')
    assert.equal(h.cards().length, 0)
    assert.match(text(byAttr(h, 'data-activity-kind', 'posts')), /匹配 0 条/)
    assert.match(text(byAttr(h, 'data-activity-kind', 'moments')), /匹配 1 条/)
    assert.match(text(byAttr(h, 'data-activity-author', 'tangwz')), /匹配 1 条/)
    assert.equal(h.selects()[1].props.value, 'lixq', 'empty combinations are not silently broadened')
    await click(byAttr(h, 'data-activity-kind', 'moments'))
    assert.equal(h.cards().length, 1)
    assert.equal(h.selects()[0].props.value, 'moments')
    assert.match(text(h.selects()[0]), /全部类型（本次 2 条）/)
    await click(byAttr(h, 'data-activity-author', 'tangwz'))
    assert.equal(h.cards().length, 0)
    assert.equal(h.selects()[1].props.value, 'tangwz')
  } finally { h.unmount() }
})

test('Block69 removable selection summary releases one conflicting constraint without clearing the rest', async () => {
  const h = mount({ posts: [post('walk', 'tangwz', localDate(2, 4))], moments: [moment(1, 'lixq', localDate(2, 4))] })
  try {
    await click(byAttr(h, 'data-activity-day', '2026-02-04'))
    await h.select(0, 'posts')
    await h.select(1, 'lixq')
    await h.select(2, 'oldest')
    h.searchInputs()[0].props.onInput({ target: { value: 'Title walk' } })
    await vue.nextTick()
    assert.equal(h.cards().length, 0)
    assert.match(text(byAttr(h, 'data-remove-filter', 'query')), /Title walk/)
    await click(byAttr(h, 'data-remove-filter', 'author'))
    assert.equal(h.cards().length, 1)
    assert.deepEqual(h.selects().map(item => item.props.value), ['posts', 'all', 'oldest'])
    assert.equal(h.searchInputs()[0].props.value, 'Title walk')
    assert.ok(byAttr(h, 'data-remove-filter', 'day'))
    await h.clear()
    assert.equal(h.cards().length, 2)
    assert.equal(h.nodes().filter(item => item.props['data-remove-filter']).length, 0)
  } finally { h.unmount() }
})

test('Block69 day selection survives empty combinations but follows replacement data and resets on empty snapshots', async () => {
  const h = mount({ posts: [post('day4', 'tangwz', localDate(2, 4))], moments: [] })
  try {
    await click(byAttr(h, 'data-activity-day', '2026-02-04'))
    await h.select(0, 'moments')
    assert.equal(h.cards().length, 0)
    assert.ok(byAttr(h, 'data-remove-filter', 'day'), 'a valid day is retained when another filter excludes its records')
    await h.update({ moments: [moment(1, 'lixq', localDate(2, 4))] })
    assert.equal(h.cards().length, 1)
    await h.update({ posts: [], moments: [moment(2, 'lixq', localDate(3, 5))] })
    assert.equal(byAttr(h, 'data-remove-filter', 'day'), undefined)
    assert.equal(h.cards().length, 1)
    await click(byAttr(h, 'data-activity-day', '2026-03-05'))
    await h.update({ moments: [], postsStatus: 'empty' })
    assert.equal(h.nodes().filter(item => item.props['data-remove-filter']).length, 0)
  } finally { h.unmount() }
})

test('real Vue panel renders bounded semantic cards, safe public destinations and one text excerpt per moment', () => {
  const posts = [post('first'), post('second', 'lixq'), post('third'), post('outside-post')]
  const moments = [moment(1), moment(2, 'tangwz'), moment(3)]
  const h = mount({ posts, moments })
  try {
    assert.equal(h.cards().length, 5)
    assert.deepEqual(h.links().map(item => item.props.href), ['/love', '/love', '/blog/first', '/blog/second', '/blog/third'])
    assert.equal(h.nodes().filter(item => item.tag === 'ol').length, 1)
    assert.equal(h.nodes().filter(item => item.tag === 'li').length, 5)
    assert.equal(h.nodes().filter(item => item.tag === 'time').length, 5)
    assert.ok(h.nodes().filter(item => item.tag === 'time').every(item => Number.isFinite(Date.parse(item.props.datetime))))
    assert.equal(text(h.root).includes('outside-post'), false)
    assert.equal(text(h.root).includes('Moment 3'), false)
    assert.equal(text(h.root).split('Moment 1').length - 1, 1)
    assert.match(text(h.root), /最多 3 篇文章与 2 条公开动态/)
    assert.match(text(h.root), /不代表完整历史/)
    assert.match(text(h.root), /不会自动刷新或补页/)
    assert.match(text(h.root), /排序依据内容发布时间，不是接收时间/)
    assert.ok(h.nodes().every(item => !['img', 'picture', 'audio', 'video', 'iframe', 'script', 'canvas', 'svg'].includes(item.tag)))
    assert.deepEqual(posts.map(item => item.slug), ['first', 'second', 'third', 'outside-post'])
  } finally { h.unmount() }
})

test('article receipt time renders valid Unix epoch zero only after a successful article read', async () => {
  const h = mount({ postsReadAt: 0, postsStatus: 'loading' })
  try {
    const receipt = () => h.nodes().find(item => item.tag === 'time' && item.props.datetime === '1970-01-01T00:00:00.000Z' && text(item.parent).includes('文章摘要接收于'))
    assert.equal(receipt() === undefined, true, 'a pending request must not display the zero-value sentinel')
    await h.update({ postsStatus: 'ready' })
    assert.ok(receipt(), 'epoch zero is a valid receipt time, not an absent value')
    await h.update({ posts: [post('epoch', 'tangwz', 0)], postsStatus: 'ready' })
    assert.ok(h.nodes().some(item => item.tag === 'time' && item.props.datetime === '1970-01-01T00:00:00.000Z' && text(item.parent).includes('发布于')),
      'the zero-timestamp post remains renderable alongside the receipt timestamp')
    assert.equal(h.cards().length, 2)
    await h.update({ postsStatus: 'error' })
    assert.equal(receipt() === undefined, true, 'failed reads must not retain receipt claims')
    await h.update({ postsStatus: 'empty' })
    assert.ok(receipt(), 'a successful empty response can have a valid receipt time')
  } finally { h.unmount() }
})

test('invalid receipt timestamps cannot break the wall and a valid receipt can recover', async () => {
  const h = mount()
  try {
    for (const postsReadAt of [NaN, Infinity, -Infinity, 8_640_000_000_000_001]) {
      await h.update({ postsReadAt })
      assert.equal(h.nodes().filter(item => item.tag === 'time').length, 2, 'invalid receipt metadata is omitted without losing publication times')
      assert.equal(h.cards().length, 2)
      assert.doesNotMatch(text(h.root), /文章摘要接收于|Invalid Date/)
    }
    await h.update({ postsReadAt: 0 })
    assert.equal(h.nodes().filter(item => item.tag === 'time').length, 3)
    assert.match(text(h.root), /文章摘要接收于/)
    await h.update({ postsReadAt: undefined })
    assert.equal(h.nodes().filter(item => item.tag === 'time').length, 2)
  } finally { h.unmount() }
})

test('markerless activity list retains explicit list semantics through local filtering and restoration', async () => {
  const h = mount({
    posts: [post('first'), post('second', 'lixq'), post('third'), post('outside')],
    moments: [moment(1), moment(2), moment(3)],
  })
  const list = () => h.nodes().find(item => item.tag === 'ol')
  const assertList = count => {
    assert.equal(list().props.role, 'list', 'markerless lists need explicit semantics for assistive technology')
    assert.equal(list().children.filter(item => item.tag === 'li').length, count)
    assert.equal(h.links().length, count)
  }
  try {
    assertList(5)
    await h.select(2, 'oldest')
    assertList(5)
    assert.equal(list().props['aria-label'], '本次公开片段，按发布时间从旧到新排列')
    await h.select(0, 'posts')
    assertList(3)
    h.searchInputs()[0].props.onInput({ target: { value: 'no matching snippet' } })
    await vue.nextTick()
    assert.equal(list(), undefined, 'empty matches do not expose an empty list')
    assert.match(h.messages(), /没有符合当前筛选/)
    await h.clear()
    assertList(5)
    assert.equal(list().props['aria-label'], '本次公开片段，按发布时间从新到旧排列')
    assert.ok(h.links().every(item => item.props.href !== '/blog/outside'))
  } finally { h.unmount() }
})

test('type counts describe only valid unique cards in the bounded loaded snapshot', () => {
  const h = mount({
    posts: [post('first'), post('first'), post('invalid', 'unknown'), post('outside')],
    moments: [moment(1), moment(0), moment(2)],
  })
  try {
    const options = h.selects()[0].children.filter(item => item.tag === 'option')
    assert.deepEqual(options.map(text), ['全部类型（本次 2 条）', '博客文章（本次 1 篇）', '公开动态（本次 1 条）'])
    assert.equal(h.cards().length, 2)
    assert.match(text(h.root), /类型数量为本次可展示片段数，不随筛选变化/)
    assert.match(text(h.root), /不代表完整历史/)
  } finally { h.unmount() }
})

test('snapshot type counts remain unchanged by combined local controls and an empty match', async () => {
  const h = mount({
    posts: [post('one'), post('two', 'lixq')],
    moments: [moment(1), moment(2, 'tangwz')],
  })
  const labels = () => h.selects()[0].children.filter(item => item.tag === 'option').map(text)
  const expected = ['全部类型（本次 4 条）', '博客文章（本次 2 篇）', '公开动态（本次 2 条）']
  try {
    await h.select(0, 'posts')
    await h.select(1, 'tangwz')
    await h.select(2, 'oldest')
    const month = h.searchInputs().find(item => item.props.type === 'month')
    const date = new Date(1797033600000)
    month.props.onChange({ target: { value: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}` } })
    await vue.nextTick()
    assert.equal(h.cards().length, 1)
    assert.deepEqual(labels(), expected)
    h.searchInputs()[0].props.onInput({ target: { value: 'no matching snippet' } })
    await vue.nextTick()
    assert.equal(h.cards().length, 0)
    assert.deepEqual(labels(), expected)
    await h.clear()
    assert.equal(h.cards().length, 4)
    assert.deepEqual(labels(), expected)
  } finally { h.unmount() }
})

test('snapshot type counts follow supplied cards rather than article request status', async () => {
  const h = mount({ posts: [], postsStatus: 'loading' })
  const labels = () => h.selects()[0].children.filter(item => item.tag === 'option').map(text)
  try {
    assert.deepEqual(labels(), ['全部类型（本次 1 条）', '博客文章（本次 0 篇）', '公开动态（本次 1 条）'])
    await h.select(0, 'posts')
    assert.equal(h.cards().length, 0, 'a zero-count type remains selectable without fetching')
    await h.update({ posts: [post('late')], postsStatus: 'ready' })
    assert.deepEqual(labels(), ['全部类型（本次 2 条）', '博客文章（本次 1 篇）', '公开动态（本次 1 条）'])
    assert.equal(h.cards().length, 1)
    await h.update({ postsStatus: 'error' })
    assert.deepEqual(labels(), ['全部类型（本次 2 条）', '博客文章（本次 1 篇）', '公开动态（本次 1 条）'])
    await h.update({ posts: [], moments: [], postsStatus: 'empty' })
    assert.deepEqual(labels(), ['全部类型（本次 0 条）', '博客文章（本次 0 篇）', '公开动态（本次 0 条）'])
  } finally { h.unmount() }
})

test('month help lists only months represented by valid unique items in the bounded snapshot', async () => {
  const date = month => new Date(2026, month - 1, 15, 12).getTime()
  const h = mount({
    posts: [post('one', 'tangwz', date(2)), post('one', 'tangwz', date(3)), post('bad', 'unknown', date(4)), post('outside', 'tangwz', date(5))],
    moments: [moment(1, 'lixq', date(1)), moment(2, 'tangwz', date(2)), moment(3, 'lixq', date(6))],
  })
  const input = () => h.searchInputs().find(item => item.props.type === 'month')
  const help = () => h.nodes().find(item => item.props.id === input().props['aria-describedby'])
  const counts = () => h.selects()[0].children.filter(item => item.tag === 'option').map(text)
  try {
    assert.match(text(help()), /本次可选月份：2026-02、2026-01。/)
    assert.doesNotMatch(text(help()), /2026-0[3-6]/)
    const initialHelp = text(help())
    const initialCounts = counts()
    await h.select(0, 'posts')
    await h.select(1, 'tangwz')
    await h.select(2, 'oldest')
    input().props.onChange({ target: { value: '2026-02' } })
    h.searchInputs()[0].props.onInput({ target: { value: 'no matching snippet' } })
    await vue.nextTick()
    assert.equal(h.cards().length, 0)
    assert.equal(text(help()), initialHelp, 'available months describe the snapshot, not the current matches')
    assert.deepEqual(counts(), initialCounts)
    await h.clear()
    assert.equal(h.cards().length, 3)
    assert.equal(text(help()), initialHelp)
  } finally { h.unmount() }
})

test('month help follows supplied snapshot changes and omits the list for an empty snapshot', async () => {
  const date = month => new Date(2026, month - 1, 15, 12).getTime()
  const h = mount({ posts: [], moments: [], postsStatus: 'loading' })
  const help = () => {
    const input = h.searchInputs().find(item => item.props.type === 'month')
    return h.nodes().find(item => item.props.id === input.props['aria-describedby'])
  }
  try {
    assert.doesNotMatch(text(help()), /本次可选月份/)
    assert.match(text(help()), /不会补载历史/)
    await h.update({ posts: [post('late', 'tangwz', date(7))], postsStatus: 'ready' })
    assert.match(text(help()), /本次可选月份：2026-07。/)
    await h.update({ postsStatus: 'error' })
    assert.match(text(help()), /本次可选月份：2026-07。/)
    await h.update({ posts: [], moments: [moment(9, 'lixq', date(8))] })
    assert.match(text(help()), /本次可选月份：2026-08。/)
    assert.doesNotMatch(text(help()), /2026-07/)
    await h.update({ moments: [], postsStatus: 'empty' })
    assert.doesNotMatch(text(help()), /本次可选月份/)
    assert.equal(h.cards().length, 0)
  } finally { h.unmount() }
})

test('native select interactions combine type and author and clear an intentionally empty combination', async () => {
  const h = mount({ posts: [post('first'), post('second', 'lixq')], moments: [moment(1)] })
  try {
    await h.select(0, 'posts')
    assert.deepEqual(h.links().map(item => item.props.href), ['/blog/first', '/blog/second'])
    await h.select(1, 'tangwz')
    assert.deepEqual(h.links().map(item => item.props.href), ['/blog/first'])
    await h.select(2, 'oldest')
    assert.equal(h.selects()[2].props.value, 'oldest')
    assert.deepEqual(h.links().map(item => item.props.href), ['/blog/first'])
    await h.select(0, 'moments')
    assert.equal(h.cards().length, 0)
    assert.match(h.messages(), /没有符合当前筛选/)
    assert.equal(h.selects()[1].props.value, 'tangwz', 'valid empty combinations do not silently broaden filters')
    await h.clear()
    assert.equal(h.cards().length, 3)
    assert.deepEqual(h.selects().map(item => item.props.value), ['all', 'all', 'newest'])
    assert.equal(h.nodes().find(item => item.tag === 'button').props.disabled, true)
  } finally { h.unmount() }
})

test('native local search combines with filters and sorting, announces misses, and clears without new work', async () => {
  const h = mount({
    posts: [
      { ...post('older', 'tangwz', 1000), title: '一起散步' },
      { ...post('newer', 'lixq', 3000), summary: '周末散步' },
    ],
    moments: [{ ...moment(1, 'lixq', 2000), content: '散步回来' }],
  })
  const search = () => h.searchInputs()[0]
  const input = async value => { search().props.onInput({ target: { value } }); await vue.nextTick() }
  try {
    assert.equal(search().props.type, 'search')
    assert.equal(search().props.maxlength, '120')
    assert.ok(h.nodes().some(item => item.tag === 'label' && item.props.for === search().props.id))
    assert.ok(h.nodes().some(item => item.props.id === search().props['aria-describedby']))
    assert.equal(search().props.onKeydown, undefined, 'typing and IME completion do not submit or steal focus')
    assert.match(text(h.root), /仅匹配本次片段的标题与文字摘录，不搜索全文或更早历史/)
    await input(' 散步 ')
    assert.equal(h.cards().length, 3)
    assert.equal(h.nodes().find(item => item.tag === 'button').props.disabled, false)
    assert.match(h.messages(), /已应用文字搜索/)
    await h.select(1, 'lixq')
    await h.select(2, 'oldest')
    assert.deepEqual(h.links().map(item => item.props.href), ['/love', '/blog/newer'])
    await h.select(0, 'posts')
    assert.deepEqual(h.links().map(item => item.props.href), ['/blog/newer'])
    await input('找不到')
    assert.equal(h.cards().length, 0)
    assert.match(h.messages(), /没有符合当前筛选/)
    assert.equal(search().props.value, '找不到', 'a miss must not silently remove the query')
    await h.clear()
    assert.equal(search().props.value, '')
    assert.deepEqual(h.selects().map(item => item.props.value), ['all', 'all', 'newest'])
    assert.deepEqual(h.links().map(item => item.props.href), ['/blog/newer', '/love', '/blog/older'])
    await input('') // Native search clear reports the empty input without requiring a submit.
    assert.equal(h.cards().length, 3)
  } finally { h.unmount() }
})

test('bounded pasted search never turns a valid astral character into an invalid query', async () => {
  const query = 'a'.repeat(119)
  const h = mount({ posts: [{ ...post('bounded'), title: query }], moments: [] })
  try {
    h.searchInputs()[0].props.onInput({ target: { value: `${query}😺` } })
    await vue.nextTick()
    assert.equal(h.searchInputs()[0].props.value, query)
    assert.equal(h.cards().length, 1, 'truncation must not append a lone surrogate and hide every card')
    h.searchInputs()[0].props.onInput({ target: { value: `${'a'.repeat(118)}😺` } })
    await vue.nextTick()
    assert.equal(h.searchInputs()[0].props.value, `${'a'.repeat(118)}😺`, 'a complete pair within the cap is retained')
  } finally { h.unmount() }
})

test('supported extended publication years remain selectable by the native month control', async () => {
  const date = new Date(0)
  date.setFullYear(10000, 1, 15)
  date.setHours(12, 0, 0, 0)
  const h = mount({ posts: [post('future', 'tangwz', date.getTime())], moments: [] })
  try {
    const input = h.searchInputs().find(item => item.props.type === 'month')
    assert.equal(input.props.max, '10000-02')
    input.props.onChange({ target: { value: '10000-02' } })
    await vue.nextTick()
    assert.equal(input.props.value, '10000-02', 'HTML month values permit years longer than four digits')
    assert.equal(h.cards().length, 1)
    await h.clear()
    assert.equal(input.props.value, '')
  } finally { h.unmount() }
})

test('search survives late article results but stays isolated between mounted walls and resets with an empty source', async () => {
  const h = mount({ posts: [], postsStatus: 'loading' }, 2)
  const searches = () => h.searchInputs()
  try {
    assert.notEqual(searches()[0].props.id, searches()[1].props.id)
    searches()[0].props.onInput({ target: { value: 'Title late' } })
    await vue.nextTick()
    assert.equal(searches()[1].props.value, '')
    await h.update({ posts: [post('late')], postsStatus: 'ready' })
    assert.equal(searches()[0].props.value, 'Title late')
    assert.equal(h.cards().length, 3, 'first wall matches the late article, second wall remains unfiltered')
    await h.update({ posts: [], moments: [], postsStatus: 'empty' })
    assert.ok(searches().every(item => item.props.value === ''))
  } finally { h.unmount() }
})

test('publication order is user-selectable without broadening the bounded source set', async () => {
  const h = mount({
    posts: [post('older', 'tangwz', 1000), post('newer', 'lixq', 3000)],
    moments: [moment(1, 'tangwz', 2000)],
  })
  try {
    assert.deepEqual(h.links().map(item => item.props.href), ['/blog/newer', '/love', '/blog/older'])
    await h.select(2, 'oldest')
    assert.deepEqual(h.links().map(item => item.props.href), ['/blog/older', '/love', '/blog/newer'])
    assert.equal(h.nodes().find(item => item.tag === 'ol').props['aria-label'], '本次公开片段，按发布时间从旧到新排列')
    await h.select(0, 'posts')
    assert.deepEqual(h.links().map(item => item.props.href), ['/blog/older', '/blog/newer'])
    assert.equal(h.selects()[2].props.value, 'oldest')
    await h.clear()
    assert.deepEqual(h.links().map(item => item.props.href), ['/blog/newer', '/love', '/blog/older'])
    assert.deepEqual(h.selects().map(item => item.props.value), ['all', 'all', 'newest'])
  } finally { h.unmount() }
})

test('reactive loaded props preserve valid filters, remove obsolete authors and reset on clear or remount', async () => {
  const h = mount()
  try {
    await h.select(0, 'posts')
    await h.select(1, 'tangwz')
    await h.update({ posts: [post('replacement')], moments: [moment(2)] })
    assert.deepEqual(h.selects().map(item => item.props.value), ['posts', 'tangwz', 'newest'])
    assert.deepEqual(h.links().map(item => item.props.href), ['/blog/replacement'])
    await h.update({ posts: [post('new-author', 'lixq')], moments: [moment(3)] })
    assert.deepEqual(h.selects().map(item => item.props.value), ['posts', 'all', 'newest'])
    assert.deepEqual(h.links().map(item => item.props.href), ['/blog/new-author'])
    assert.deepEqual(h.selects()[1].children.filter(item => item.tag === 'option').map(item => item.props.value), ['all', 'lixq'])
    await h.update({ posts: [], moments: [], postsStatus: 'empty' })
    assert.deepEqual(h.selects().map(item => item.props.value), ['all', 'all', 'newest'])
    assert.match(h.messages(), /本次尚无可展示/)
    await h.update({ moments: [moment(4, 'tangwz')] })
    assert.equal(h.cards().length, 1)
    assert.deepEqual(h.selects().map(item => item.props.value), ['all', 'all', 'newest'])
  } finally { h.unmount() }
  const fresh = mount()
  try { assert.deepEqual(fresh.selects().map(item => item.props.value), ['all', 'all', 'newest']) }
  finally { fresh.unmount() }
})

test('an empty loading snapshot does not announce a final empty result before completion', async () => {
  const h = mount({ posts: [], moments: [], postsStatus: 'loading' })
  try {
    assert.match(h.messages(), /文章摘要仍在读取/)
    assert.doesNotMatch(h.messages(), /尚无可展示|没有符合当前筛选/)
    await h.update({ postsStatus: 'empty' })
    assert.match(h.messages(), /本次尚无可展示/)
    await h.update({ postsStatus: 'error' })
    assert.match(h.messages(), /暂时无法读取/)
    assert.match(h.messages(), /本次尚无可展示/)
    await h.update({ postsStatus: 'loading', moments: [moment(1)] })
    await h.select(0, 'posts')
    assert.match(h.messages(), /没有符合当前筛选/)
  } finally { h.unmount() }
})

test('loading, empty and failed article states announce limits while existing public cards remain usable', async () => {
  const h = mount({ posts: [], postsStatus: 'loading' })
  try {
    assert.match(h.messages(), /文章摘要仍在读取/)
    assert.equal(h.nodes().find(item => item.tag === 'section').props['aria-busy'], true)
    assert.deepEqual(h.links().map(item => item.props.href), ['/love'])
    await h.select(0, 'moments')
    await h.update({ posts: [post('loaded')], postsStatus: 'ready' })
    assert.equal(h.selects()[0].props.value, 'moments')
    assert.equal(h.cards().length, 1)
    await h.update({ postsStatus: 'error' })
    assert.match(h.messages(), /文章摘要暂时无法读取/)
    assert.equal(h.nodes().find(item => item.tag === 'section').props['aria-busy'], false)
    await h.clear()
    assert.equal(h.cards().length, 2, 'an error does not discard already supplied cards')
    await h.update({ posts: [], postsStatus: 'empty' })
    assert.match(h.messages(), /本次没有公开文章摘要/)
    assert.equal(h.cards().length, 1)
  } finally { h.unmount() }
})

test('multiple mounted panels have unique native labels and isolated keyboard-compatible filters', async () => {
  const h = mount({}, 2)
  try {
    const controls = h.selects()
    const ids = controls.map(item => item.props.id)
    assert.equal(new Set(ids).size, 6)
    for (const control of controls) {
      assert.ok(h.nodes().some(item => item.tag === 'label' && item.props.for === control.props.id))
      assert.ok(h.nodes().some(item => item.props.id === control.props['aria-describedby']))
      assert.equal(control.props.tabindex, undefined, 'native selects remain in the normal tab order')
      assert.equal(control.props.onKeydown, undefined, 'native keyboard behavior is not intercepted')
    }
    await h.select(0, 'posts')
    assert.equal(h.selects()[0].props.value, 'posts')
    assert.equal(h.selects()[3].props.value, 'all')
    assert.equal(h.cards().length, 3)
  } finally { h.unmount() }
})

test('untrusted loaded text remains plain text and absent or invalid source data does not create fake cards', () => {
  const h = mount({
    posts: [post('safe', 'tangwz'), post('other', 'unknown')],
    moments: [{ ...moment(1), content: '<img src=x onerror=alert(1)> 😺' }, moment(0)],
  })
  try {
    assert.equal(h.cards().length, 2)
    assert.match(text(h.root), /<img src=x onerror=alert\(1\)>/)
    assert.ok(h.nodes().every(item => item.props.innerHTML === undefined && item.tag !== 'img'))
    assert.deepEqual(h.links().filter(item => item.props.download !== 'tangwz-home-activity.json').map(item => item.props.href), ['/love', '/blog/safe'])
  } finally { h.unmount() }
})

test('compiled CSS keeps home tokens, 44px targets, focus visibility, wrapping and a readable print view', () => {
  const style = compileStyle({ source: descriptor.styles[0].content, filename: 'HomeActivityWall.vue', id, scoped: true })
  assert.deepEqual(style.errors, [])
  assert.match(style.code, /select\[data-v-home-wall\],button\[data-v-home-wall\]\s*\{[^}]*min-width:\s*44px;[^}]*min-height:\s*44px;/)
  assert.match(style.code, /input\[data-v-home-wall\]\s*\{[^}]*min-width:\s*44px;[^}]*min-height:\s*44px;/)
  assert.match(style.code, /\.activity-link\[data-v-home-wall\]\s*\{[^}]*min-width:\s*44px;[^}]*min-height:\s*44px;/)
  assert.match(style.code, /:focus-visible[^}]*outline:\s*2px solid var\(--home-accent-focus\)/)
  assert.match(style.code, /flex-wrap:\s*wrap/)
  assert.match(style.code, /overflow-wrap:\s*anywhere/)
  assert.match(style.code, /@media print/)
  assert.match(style.code, /\.activity-filters\[data-v-home-wall\]\s*\{\s*display:\s*none/)
  assert.match(style.code, /break-inside:\s*avoid/)
  assert.match(style.code, /color:\s*#000/)
})
