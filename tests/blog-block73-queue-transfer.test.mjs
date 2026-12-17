import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import * as queue from '../src/lib/blog-reading-queue.ts'
import * as tagTrends from '../src/lib/blog-queue-tag-trends.ts'

const source = readFileSync(new URL('../src/components/BlogReadingQueue.vue', import.meta.url), 'utf8')
const { descriptor, errors } = parse(source)
assert.deepEqual(errors, [])
const script = compileScript(descriptor, { id: 'block73-queue', inlineTemplate: true }).content
const compiled = ts.transpileModule(script, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} }).outputText
const article = (slug, title = slug) => ({ slug, title })
const text = node => node.type === '#comment' ? '' : node.text + node.children.map(text).join('')
const all = (root, tag) => [...(root.type === tag ? [root] : []), ...root.children.flatMap(child => all(child, tag))]
const element = (type, text = '') => vue.markRaw({ type, text, children: [], props: {}, parent: null })
function remove(node) {
  if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
  node.parent = null
}
const renderer = vue.createRenderer({
  createElement: type => element(type), createText: value => element('#text', value), createComment: () => element('#comment'),
  setText(node, value) { node.text = value }, setElementText(node, value) { node.text = value; node.children = [] },
  parentNode: node => node.parent, nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
  patchProp(node, key, _previous, value) { node.props[key] = value }, remove,
  insertStaticContent(content, parent, anchor = null) {
    const node = element('#static', content)
    parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, node)
    node.parent = parent
    return [node, node]
  },
  insert(node, parent, anchor = null) {
    remove(node)
    parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, node)
    node.parent = parent
  },
})

function mount(t, initial = [], { results = [], denied = '', clipboardWrite, now = () => Date.now() } = {}) {
  const values = new Map([[queue.queueKey, queue.encodeQueue(initial)]])
  const writes = []
  const clipboard = []
  const listeners = new Map()
  const storage = {
    getItem(key) {
      if (denied === 'read') throw Error('denied')
      return values.get(key) ?? null
    },
    setItem(key, value) {
      writes.push(key)
      if (denied === 'write') throw Error('quota')
      values.set(key, value)
    },
  }
  const queueStore = queue.createQueueStore(() => storage)
  const window = { localStorage: storage, addEventListener: (key, fn) => listeners.set(key, fn), removeEventListener: key => listeners.delete(key) }
  const imports = {
    vue, '@/lib/blog-reading-queue': { ...queue, queueStore },
    '@/lib/blog-queue-tag-trends': tagTrends,
    '@/lib/blog-reading-memory': { READING_MEMORY_KEY: 'progress', readReadingMemory: () => ({ record: { ratio: .4 }, sessionOnly: false }) },
  }
  const module = { exports: {} }
  vm.runInNewContext(compiled, { window, module, exports: module.exports, Set, Date: class extends Date { static now() { return now() } }, navigator: { clipboard: { writeText: clipboardWrite ?? (async value => clipboard.push(value)) } }, clearTimeout, setTimeout,
    require(id) { assert.ok(Object.hasOwn(imports, id), `Unexpected import ${id}`); return imports[id] },
  })
  const root = element('root')
  const app = renderer.createApp(module.exports.default, { posts: results, results, saved: new Set() })
  app.component('RouterLink', { props: ['to'], setup(props, { slots }) {
    return () => vue.h('a', { to: props.to }, slots.default())
  } })
  app.mount(root)
  let mounted = true
  const unmount = () => { if (!mounted) return; mounted = false; if (listeners.size) app.unmount(); assert.equal(listeners.size, 0) }
  t.after(unmount)
  const button = label => all(root, 'button').find(node => (node.props['aria-label'] ?? text(node).trim()) === label)
  const list = label => [...all(root, 'ul'), ...all(root, 'ol')].find(node => node.props['aria-label'] === label)
  const rows = label => all(list(label), 'li').map(node => text(node).trim())
  const check = (label, index) => all(list(label), 'input')[index]
  const input = () => all(root, 'input').find(node => node.props.type === 'file' && !node.props['aria-label'])
  const filterInput = () => all(root, 'input').find(node => node.props.type === 'file' && node.props['aria-label'] === '导入阅读清单筛选 JSON')
  const link = () => all(root, 'a').find(node => node.props.download === 'tangwz-reading-queue.json')
  const exported = () => JSON.parse(decodeURIComponent(link().props.href.split(',')[1]))
  const links = () => all(root, 'a').filter(node => node.props.to).map(node => node.props.to)
  async function click(label) {
    const node = button(label)
    assert.ok(node && !node.props.disabled, `Expected enabled ${label}`)
    node.props.onClick()
    await vue.nextTick()
  }
  async function select(label, index, checked) {
    const node = check(label, index)
    assert.ok(!node.props.disabled)
    node.props.onChange({ target: { checked } })
    await vue.nextTick()
  }
  async function toggle(summary, open) {
    const details = all(root, 'summary').find(node => text(node).startsWith(summary)).parent
    details.props.onToggle({ currentTarget: { open } })
    await vue.nextTick()
  }
  async function choose(file) {
    const target = { value: 'queue.json', files: [file] }
    await input().props.onChange({ target })
    assert.equal(target.value, '', 'the same file can be re-selected')
    await vue.nextTick()
  }
  const read = raw => choose({ size: Buffer.byteLength(raw), text: async () => raw })
  const startFilterRead = file => {
    const target = { value: 'queue-filter.json', files: [file] }
    assert.ok(filterInput(), 'filter file input remains mounted')
    const pending = filterInput().props.onChange({ target })
    assert.equal(target.value, '', 'filter files can be selected again')
    return pending
  }
  const readFilter = async raw => {
    await startFilterRead({ size: Buffer.byteLength(raw), text: async () => raw })
    await vue.nextTick()
  }
  const cancelFilterRead = () => filterInput().props.onCancel()
  const load = items => read(queue.encodeQueue(items))
  const editor = () => all(list('阅读顺序'), 'input').find(node => node.props.maxlength === '240' || node.props.maxlength === 240)
  const group = () => all(root, 'select')[0]
  const batchInput = () => all(root, 'input').find(node => Number(node.props.maxlength) === 120)
  async function filterTag(key, checked) {
    const node = all(root, 'input').find(input => input.props['aria-label'] === `筛选清单标签：${key}`)
    assert.ok(node, `Expected filter checkbox ${key}`)
    node.props.onChange({ target: { checked } })
    await vue.nextTick()
  }
  async function selectBatch(slug, checked) {
    const node = all(root, 'input').find(input => input.props['aria-label'] === `批量选择：${slug}`)
    assert.ok(node, `Expected batch checkbox ${slug}`)
    node.props.onChange({ target: { checked } })
    await vue.nextTick()
  }
  async function typeBatch(value) {
    batchInput().props.onInput({ target: { value } })
    await vue.nextTick()
  }
  async function titleQuery(value) {
    const node = all(root, 'input').find(input => input.props['aria-label'] === '按清单标题筛选')
    assert.ok(node, 'Expected title-query input')
    node.props.onInput({ target: { value } })
    await vue.nextTick()
  }
  async function browse(value) {
    assert.ok(all(group(), 'option').some(node => node.props.value === value))
    group().props.onChange({ target: { value } })
    await vue.nextTick()
  }
  async function refineNumber(label, value) {
    const node = all(root, 'input').find(input => input.props['aria-label'] === label)
    assert.ok(node, `Expected range input ${label}`)
    node.props.onInput({ target: { value: String(value) } })
    await vue.nextTick()
  }
  async function selectValue(label, value) {
    const node = all(root, 'select').find(select => select.props['aria-label'] === label)
    assert.ok(node, `Expected select ${label}`)
    node.props.onChange({ target: { value } })
    await vue.nextTick()
  }
  async function activateDownload(filename) {
    const node = all(root, 'a').find(anchor => anchor.props.download === filename)
    assert.ok(node, `Expected download link ${filename}`)
    const event = { currentTarget: { getAttribute: key => node.props[key] ?? null }, defaultPrevented: false, preventDefault() { this.defaultPrevented = true } }
    node.props.onClick(event)
    await vue.nextTick()
    return { node, event }
  }
  async function excludeTag(key, checked) {
    const node = all(root, 'input').find(input => input.props['aria-label'] === `排除清单标签：${key}`)
    assert.ok(node, `Expected exclusion checkbox ${key}`)
    node.props.onChange({ target: { checked } })
    await vue.nextTick()
  }
  async function typeTags(value) {
    editor().props.onInput({ target: { value } })
    await vue.nextTick()
  }
  return { root, input, writes, listeners, values, links, exported, link, rows, list, check, button, select, click, toggle,
    editor, group, browse, titleQuery, typeTags, filterTag, excludeTag, refineNumber, selectValue, activateDownload, selectBatch, batchInput, typeBatch, choose, read, load, unmount,
    filterInput, startFilterRead, readFilter, cancelFilterRead, text: () => text(root), stored: () => queue.decodeQueue(values.get(queue.queueKey)), clipboard, storageWrites: writes }
}

test('queue labels round-trip v1, normalize and deduplicate, and reject malformed tag fields atomically', async t => {
  const h = mount(t, [article('kept')])
  const raw = tags => JSON.stringify({ format: 'tangwz-reading-queue', version: 1,
    items: [article('legacy'), { ...article('other'), tags, ignored: 'extra' }] })
  for (const tags of [null, true, 'news', {}, [1], [''], [' '], ['a,b'], ['a、b'], ['a，b'], ['\u0000'],
    ['\ud800'], ['a\nb'], ['x'.repeat(21)], ['1', '2', '3', '4', '5', '6']]) {
    await h.read(raw(tags))
    assert.match(h.text(), /无法读取清单/)
    assert.equal(h.list('文件中的文章'), undefined)
  }
  assert.deepEqual(h.writes, [])
  const long = '𠮷'.repeat(20)
  await h.read(raw([' 随笔 ', '随笔', 'é', 'é', long]))
  await h.click('确认追加 2 篇')
  assert.deepEqual(h.exported().items, [article('kept'), article('legacy'), { ...article('other'), tags: ['随笔', 'é', long] }])
  assert.deepEqual(queue.decodeQueue(raw([])), [article('legacy'), article('other')])
})

test('personal queue labels support IME, validation, cancellation and clearing independently of public post tags', async t => {
  const h = mount(t, [], { results: [{ ...article('a'), tags: '公开,标签' }] })
  await h.click('加入 · a')
  assert.deepEqual(h.stored(), [article('a')])
  await h.click('编辑标签：a')
  await h.typeTags('学习、待查，学习, 资料')
  const key = h.editor().props.onKeydown
  key({ key: 'Enter', isComposing: true })
  key({ key: 'Enter', keyCode: 229 })
  assert.deepEqual(h.writes, [queue.queueKey])
  key({ key: 'Enter', preventDefault() {} })
  await vue.nextTick()
  const tagged = [{ ...article('a'), tags: ['学习', '待查', '资料'] }]
  assert.deepEqual(h.stored(), tagged)
  assert.deepEqual(h.exported().items, tagged)
  assert.match(h.rows('阅读顺序')[0], /上次约 40%.*#学习 · #待查 · #资料/)
  await h.click('编辑标签：a')
  assert.equal(h.editor().props.value, '学习、待查、资料')
  for (const draft of ['1,2,3,4,5,6', '标签,,重复', '长'.repeat(21)]) {
    await h.typeTags(draft)
    await h.click('保存标签')
    assert.match(h.text(), /最多 5 个非空标签/)
    assert.equal(h.editor().props.value, draft)
  }
  h.editor().props.onKeydown({ key: 'Escape' })
  await vue.nextTick()
  assert.equal(h.editor(), undefined)
  assert.deepEqual(h.stored(), tagged)
  assert.deepEqual(h.writes, [queue.queueKey, queue.queueKey])
  await h.click('编辑标签：a')
  await h.typeTags('')
  await h.click('保存标签')
  assert.deepEqual(h.stored(), [article('a')])
})

test('oversize tag edits leave v1 storage and the draft intact for a shorter retry', async t => {
  const items = Array.from({ length: 27 }, (_, i) => article(String(i), '\u0001'.repeat(240)))
  items.push(article('target'), article('padding', 'x'))
  items.at(-1).title = '\u0001'.repeat(Math.floor((39_965 - queue.encodeQueue(items).length) / 6))
  const h = mount(t, items)
  const draft = '一'.repeat(20) + '、' + '二'.repeat(20)
  await h.click('编辑标签：target')
  await h.typeTags(draft)
  await h.click('保存标签')
  assert.match(h.text(), /清单过大/)
  assert.deepEqual(h.writes, [])
  assert.equal(h.editor().props.value, draft)
  assert.deepEqual(h.stored(), items)
  await h.typeTags('短')
  await h.click('保存标签')
  assert.deepEqual(h.stored().at(-2).tags, ['短'])
})

test('queue groups follow global positions and never replace the export selection or move hidden articles', async t => {
  const a = { ...article('a'), tags: ['未标记', '甲'] }
  const b = article('b')
  const c = { ...article('c'), tags: ['乙', '甲'] }
  const h = mount(t, [a, b, c])
  assert.deepEqual(all(h.group(), 'option').map(text), ['全部（3 篇）', '#未标记（1 篇）', '#甲（2 篇）', '未标记（1 篇）', '#乙（1 篇）'])
  await h.browse('#甲')
  assert.deepEqual(h.links().map(link => link.params.slug), ['a', 'c'])
  assert.deepEqual(all(h.list('阅读顺序'), 'li').map(node => node.props.value), [1, 3])
  assert.equal(h.button('上移：c'), undefined)
  await h.browse('未标记')
  assert.deepEqual(h.links().map(link => link.params.slug), ['b'])
  await h.browse('#未标记')
  assert.deepEqual(h.links().map(link => link.params.slug), ['a'])
  assert.deepEqual(h.writes, [])
  await h.toggle('选择导出文章与顺序', true)
  await h.select('选择导出文章', 1, false)
  await h.click('导出上移：c')
  await h.click('编辑标签：a')
  await h.typeTags('甲')
  await h.click('保存标签')
  assert.equal(h.group().props.value, '', 'last member left the active group')
  const edited = { ...article('a'), tags: ['甲'] }
  assert.deepEqual(h.stored(), [edited, b, c])
  assert.deepEqual(h.exported().items, [c, edited])
  await h.click('置顶：c')
  await h.browse('#甲')
  assert.deepEqual(h.links().map(link => link.params.slug), ['c', 'a'])
  await h.click('移除：a')
  assert.deepEqual(h.stored(), [c, b])
  assert.deepEqual(h.exported().items, [c])
})

test('queue imports carry new tags while duplicate priority merges preserve local titles and tags', async t => {
  const local = { ...article('b', '本机'), tags: ['本机组'] }
  const incoming = [{ ...article('b', '文件'), tags: ['文件组'] }, { ...article('c'), tags: ['本机组', '新组'] }]
  const h = mount(t, [article('a'), local])
  await h.load(incoming)
  assert.match(h.rows('文件中的文章')[0], /文件组/)
  assert.match(h.rows('合并后的阅读顺序')[1], /本机组/)
  await h.click('所选优先')
  await h.click('全选可导入文章')
  assert.match(h.rows('合并后的阅读顺序')[0], /本机组/)
  assert.deepEqual(h.writes, [])
  await h.click('确认优先合并 2 篇')
  assert.deepEqual(h.stored(), [local, incoming[1], article('a')])
  await h.browse('#本机组')
  assert.deepEqual(h.links().map(link => link.params.slug), ['b', 'c'])
  assert.deepEqual(h.writes, [queue.queueKey])
})

test('editing tags invalidates pending merges, refuses stale saves, and uses session fallback on write errors', async t => {
  const h = mount(t, [article('a')])
  await h.load([article('other')])
  const confirm = h.button('确认追加 1 篇').props.onClick
  await h.click('编辑标签：a')
  await h.typeTags('本机')
  await h.click('保存标签')
  confirm()
  assert.equal(h.list('文件中的文章'), undefined)
  await h.click('编辑标签：a')
  await h.typeTags('冲突')
  const external = { ...article('a'), tags: ['外部'] }
  h.values.set(queue.queueKey, queue.encodeQueue([external]))
  await h.click('保存标签')
  assert.match(h.text(), /其他页面已更改清单/)
  assert.deepEqual(h.exported().items, [external])
  await h.click('编辑标签：a')
  const stale = h.button('保存标签').props.onClick
  h.listeners.get('storage')({ key: queue.queueKey })
  await vue.nextTick()
  assert.match(h.text(), /已取消标签编辑/)
  await h.click('编辑标签：a')
  await h.typeTags('新草稿')
  stale()
  const afterLeaving = h.button('保存标签').props.onClick
  h.unmount()
  afterLeaving()
  assert.deepEqual(h.writes, [queue.queueKey])
  assert.deepEqual(h.stored(), [external])

  const denied = mount(t, [article('b')], { denied: 'write' })
  await denied.click('编辑标签：b')
  await denied.typeTags('临时')
  await denied.click('保存标签')
  assert.match(denied.text(), /仅本次会话清单已更新/)
  assert.deepEqual(denied.stored(), [article('b')])
  assert.deepEqual(denied.exported().items, [{ ...article('b'), tags: ['临时'] }])
})

test('queue transfer downloads a separately ordered subset and restores exact named article routes on another device', async t => {
  const posts = ['next?draft=1', 'older#part', 'keep-local', '目录/chapter%20'].map((slug, i) => ({
    slug, title: `第 ${i} 篇`, author: 'author', created_at: 1, saved: true, summary: 'private', ratio: .35,
  }))
  const items = posts.map(({ slug, title }) => ({ slug, title }))
  const h = mount(t, [], { results: posts })
  await h.click('按结果顺序加入前 4 篇')
  assert.deepEqual(h.exported().items, items)
  await h.toggle('选择导出文章与顺序', true)
  await h.select('选择导出文章', 2, false)
  await h.click('导出上移：第 3 篇')
  const chosen = [items[0], items[3], items[1]]
  const file = h.exported()
  assert.deepEqual(file, { format: 'tangwz-reading-queue', version: 1, items: chosen })
  assert.equal(h.rows('导出顺序').length, 3)
  await h.click('清空导出选择')
  assert.equal(h.link(), undefined)
  await h.select('选择导出文章', 3, true)
  await h.select('选择导出文章', 0, true)
  assert.deepEqual(h.exported().items, [items[3], items[0]])
  await h.click('全选并恢复清单顺序')
  assert.deepEqual(h.exported().items, items)
  assert.deepEqual(h.stored(), items)
  assert.deepEqual(h.writes, [queue.queueKey])

  const destination = mount(t)
  await destination.read(JSON.stringify(file))
  assert.deepEqual(destination.writes, [])
  await destination.click('确认追加 3 篇')
  assert.deepEqual(destination.stored(), chosen)
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/blog/:slug', name: 'blog-post', component: {} }] })
  const resolved = destination.links().map(to => router.resolve(router.resolve(to).fullPath))
  assert.deepEqual(resolved.map(route => route.params.slug), chosen.map(item => item.slug))
  assert.ok(resolved.every(route => route.name === 'blog-post' && !route.hash && !Object.keys(route.query).length))
  assert.deepEqual(destination.writes, [queue.queueKey])
})

test('queue transfer previews duplicate titles, priority order and selection without applying stale confirmations', async t => {
  const initial = [article('a'), article('b', '本机标题'), article('c')]
  const h = mount(t, initial)
  await h.load([article('d'), article('b', '文件标题'), article('e')])
  assert.match(h.text(), /新文章 2 篇、本机已有 1 篇。清单还能加入 27 篇/)
  assert.equal(h.check('文件中的文章', 1).props.disabled, true)
  assert.deepEqual(h.rows('合并后的阅读顺序'), ['a（a）', '本机标题（b）', 'c（c）', 'd（d）', 'e（e）'])
  const stale = h.button('确认追加 2 篇').props.onClick
  await h.click('所选优先')
  assert.equal(h.check('文件中的文章', 1).props.checked, false)
  await h.click('全选可导入文章')
  await h.select('文件中的文章', 0, false)
  assert.deepEqual(h.rows('合并后的阅读顺序'), ['本机标题（b）', 'e（e）', 'a（a）', 'c（c）'])
  stale()
  assert.deepEqual(h.writes, [])
  assert.deepEqual(h.stored(), initial)
  const confirm = h.button('确认优先合并 2 篇').props.onClick
  await h.click('确认优先合并 2 篇')
  confirm()
  assert.deepEqual(h.writes, [queue.queueKey])
  assert.deepEqual(h.stored(), [initial[1], article('e'), initial[0], initial[2]])
  assert.equal(h.list('文件中的文章'), undefined)
  assert.match(h.text(), /上次约 40%/)
})

test('queue transfer never evicts on overflow and allows explicit duplicate reordering even at capacity', async t => {
  const initial = Array.from({ length: 29 }, (_, i) => article(`p${i}`))
  const h = mount(t, initial)
  await h.load([article('one'), initial[0], article('two')])
  assert.match(h.text(), /合并后 31 \/ 30 篇。.*至少取消勾选 1 篇新文章/)
  assert.equal(h.button('确认追加 2 篇').props.disabled, true)
  h.button('确认追加 2 篇').props.onClick()
  await h.click('清空导入选择')
  assert.equal(h.button('确认追加 0 篇').props.disabled, true)
  assert.deepEqual(h.writes, [])
  await h.select('文件中的文章', 2, true)
  await h.click('确认追加 1 篇')
  assert.deepEqual(h.stored(), [...initial, article('two')])
  await h.load([article('two')])
  assert.match(h.text(), /清单没有变化/)
  await h.click('所选优先')
  await h.select('文件中的文章', 0, true)
  await h.click('追加新文章')
  assert.equal(h.check('文件中的文章', 0).props.checked, false)
  await h.click('所选优先')
  await h.select('文件中的文章', 0, true)
  await h.click('确认优先合并 1 篇')
  assert.deepEqual(h.stored(), [article('two'), ...initial])
  await h.load([article('two')])
  await h.click('所选优先')
  await h.select('文件中的文章', 0, true)
  assert.equal(h.button('确认优先合并 1 篇').props.disabled, true, 'already first')
})

test('queue transfer rejects malformed, duplicate, oversized and unsafe files without retaining an old plan', async t => {
  const h = mount(t, [article('kept')])
  await h.load([article('valid')])
  const stale = h.button('确认追加 1 篇').props.onClick
  let reads = 0
  await h.choose({ size: 120_001, text() { reads++; return queue.encodeQueue([]) } })
  assert.equal(reads, 0)
  assert.match(h.text(), /无法读取清单/)
  stale()
  const raw = items => JSON.stringify({ format: 'tangwz-reading-queue', version: 1, items })
  for (const invalid of [
    '{', ' '.repeat(40_001) + raw([]), raw([]).replace('"version":1', '"version":2'),
    raw([article('dup'), article('dup', 'duplicate')]), raw(Array.from({ length: 31 }, (_, i) => article(String(i)))),
    raw([article('a', '')]), raw([article('a', 'x'.repeat(241))]), raw([article('a', '\ud800')]),
    ...['', ' ', '..', '../escape', 'book/../other', '//outside', '/post', 'https://example.com', 'a\u0000b', '\udfff', 'a'.repeat(201)]
      .map(slug => raw([article(slug, 'invalid')])),
  ]) {
    await h.read(invalid)
    assert.match(h.text(), /无法读取清单/)
    assert.equal(h.list('文件中的文章'), undefined)
  }
  await h.load([])
  assert.match(h.text(), /文件中的清单为空/)
  assert.deepEqual(h.writes, [])
  assert.deepEqual(h.stored(), [article('kept')])
})

test('queue transfer blocks oversized serialized merges even when the article count fits', async t => {
  const articles = Array.from({ length: 30 }, (_, index) => article(String(index), '\u0001'.repeat(240)))
  const h = mount(t, articles.slice(0, 15))
  await h.load(articles.slice(15))
  assert.match(h.text(), /合并后文件过大/)
  const confirm = h.button('确认追加 15 篇')
  assert.equal(confirm.props.disabled, true)
  confirm.props.onClick()
  assert.deepEqual(h.writes, [])
  await h.click('清空导入选择')
  await h.select('文件中的文章', 0, true)
  await h.click('确认追加 1 篇')
  assert.deepEqual(h.stored(), articles.slice(0, 16))
})

test('queue transfer cancels pending reads on close, replacement, cancellation, edits and navigation', async t => {
  const h = mount(t, [article('kept')], { results: [article('local')] })
  const start = async () => {
    const deferred = Promise.withResolvers()
    const ready = h.choose({ size: 200, text: () => deferred.promise })
    await vue.nextTick()
    assert.match(h.text(), /正在读取文件/)
    return async () => { deferred.resolve(queue.encodeQueue([article('obsolete')])); await ready }
  }
  for (const cancel of [() => h.click('取消导入'), () => h.toggle('迁移清单', false), () => h.input().props.onCancel(), () => h.click('加入 · local')]) {
    const release = await start()
    await cancel()
    await release()
    assert.equal(h.list('文件中的文章'), undefined)
  }
  const release = await start()
  await h.load([article('active')])
  await release()
  assert.deepEqual(h.rows('文件中的文章'), ['新文章 · active（active）'])
  const stale = h.button('确认追加 1 篇').props.onClick
  const late = await start()
  h.unmount()
  await late()
  stale()
  assert.deepEqual(h.writes, [queue.queueKey])
  assert.deepEqual(h.stored(), [article('kept'), article('local')])
})

test('queue transfer invalidates stale previews on cross-tab update, unmount or storage conflict', async t => {
  const h = mount(t, [article('old')])
  await h.load([article('new')])
  const confirm = h.button('确认追加 1 篇').props.onClick
  h.values.set(queue.queueKey, queue.encodeQueue([article('external')]))
  h.listeners.get('storage')({ key: queue.queueKey })
  confirm()
  await vue.nextTick()
  assert.match(h.text(), /已取消导入/)
  assert.deepEqual(h.exported().items, [article('external')])
  await h.load([article('next')])
  h.values.set(queue.queueKey, queue.encodeQueue([article('external2')]))
  await h.click('确认追加 1 篇')
  assert.match(h.text(), /其他页面已更改清单/)
  assert.equal(h.list('文件中的文章'), undefined)
  assert.deepEqual(h.exported().items, [article('external2')])
  await h.load([article('pending')])
  const afterLeaving = h.button('确认追加 1 篇').props.onClick
  h.unmount()
  afterLeaving()
  assert.deepEqual(h.writes, [])
  assert.deepEqual(h.stored(), [article('external2')])
})

test('queue transfer keeps confirmed imports in memory and reports denied reads or writes', async t => {
  for (const denied of ['read', 'write']) {
    const h = mount(t, [article('persisted')], { denied })
    await h.load([article('new')])
    assert.deepEqual(h.writes, [])
    await h.click('确认追加 1 篇')
    assert.match(h.text(), /仅本次会话清单已更新/)
    assert.deepEqual(h.stored(), [article('persisted')])
    assert.deepEqual(h.exported().items, denied === 'write' ? [article('persisted'), article('new')] : [article('new')])
    assert.deepEqual(h.writes, denied === 'write' ? [queue.queueKey] : [])
  }
})

test('Block87 batch move uses exact full-queue order and rejects malformed, duplicate or stale plans', () => {
  const rows = [article('a'), article('b'), article('c'), article('d')]
  const plan = queue.planQueueBatchMove(rows, ['c', 'a'], 'front')
  assert.ok(plan)
  assert.ok(Object.isFrozen(plan) && Object.isFrozen(plan.selected) && Object.isFrozen(plan.affectedPositions), 'the displayed plan cannot be changed before confirmation')
  assert.deepEqual(Array.from(plan.selected), ['a', 'c'], 'selection follows queue order, not checkbox order')
  assert.deepEqual(plan.positions.map(row => [row.slug, row.from, row.to]), [['a', 1, 1], ['c', 3, 2]])
  assert.deepEqual(plan.affectedPositions.map(row => [row.slug, row.from, row.to, row.selected]), [['b', 2, 3, false], ['c', 3, 2, true]])
  assert.equal(plan.shiftedOthers, 1)
  assert.deepEqual(queue.applyQueueBatchMove(rows, plan), [rows[0], rows[2], rows[1], rows[3]])
  assert.equal(queue.applyQueueBatchMove([...rows], plan), null, 'same contents in a different source array invalidate identity-bound previews')
  const staleFingerprint = { ...plan, source: rows, fingerprint: `${plan.fingerprint} ` }
  assert.equal(queue.applyQueueBatchMove(rows, staleFingerprint), null, 'confirmation rejects a stale source fingerprint even when its array identity is reused')
  const back = queue.planQueueBatchMove(rows, ['b', 'd'], 'back')
  assert.ok(back)
  assert.deepEqual(queue.applyQueueBatchMove(rows, back), [rows[0], rows[2], rows[1], rows[3]])
  assert.deepEqual(queue.applyQueueBatchMove(rows, queue.planQueueBatchMove(rows, ['c'], 'back')), [rows[0], rows[1], rows[3], rows[2]])
  assert.equal(queue.planQueueBatchMove(rows, [], 'front'), null)
  assert.equal(queue.planQueueBatchMove(rows, ['a', 'a'], 'front'), null)
  assert.equal(queue.planQueueBatchMove(rows, ['missing'], 'front'), null)
  assert.equal(queue.planQueueBatchMove(rows, ['a'], 'middle'), null)
  assert.equal(queue.planQueueBatchMove(rows, ['c'], 'back').changed, true)
  assert.equal(queue.planQueueBatchMove(rows, ['d'], 'back').changed, false, 'already-satisfied order is not writable')
  const before = queue.planQueueBatchMove(rows, ['c', 'a'], 'before', 'd')
  assert.ok(before)
  assert.equal(before.anchorTitle, 'd')
  assert.equal(before.anchorPosition, 4)
  assert.deepEqual(queue.applyQueueBatchMove(rows, before).map(row => row.slug), ['b', 'a', 'c', 'd'])
  const after = queue.planQueueBatchMove(rows, ['a'], 'after', 'c')
  assert.deepEqual(queue.applyQueueBatchMove(rows, after).map(row => row.slug), ['b', 'c', 'a', 'd'])
  assert.equal(queue.planQueueBatchMove(rows, ['a'], 'before', 'a'), null, 'selected anchor is invalid')
  assert.equal(queue.planQueueBatchMove(rows, ['a'], 'after', 'missing'), null, 'missing anchor is invalid')
  assert.equal(queue.planQueueBatchMove(rows, ['a'], 'front', 'b'), null, 'front/back reject unused anchor payloads')
  assert.equal(queue.planQueueBatchMove(rows, ['a'], 'before', 'b').changed, false, 'an already adjacent insertion is a no-op')
})

test('Block87 filtered batch move preserves hidden and selected relative order, confirms once and rejects stale UI actions', async t => {
  const initial = [
    { ...article('a', 'Alpha'), tags: ['甲'] },
    { ...article('b', 'Beta'), tags: ['乙'] },
    { ...article('c', 'Gamma'), tags: ['甲'] },
    { ...article('d', 'Delta'), tags: ['乙'] },
  ]
  const h = mount(t, initial)
  await h.filterTag('#甲', true)
  await h.selectBatch('Gamma', true)
  await h.selectBatch('Alpha', true)
  const before = h.button('预览批量排序').props.onClick
  before()
  await vue.nextTick()
  assert.match(h.text(), /已选文章彼此保持原顺序/u)
  assert.match(h.text(), /1 篇未选文章位置将变化/u)
  assert.ok(all(h.root, 'ol').some(node => node.props['aria-label'] === '批量排序全部受影响文章位置变化'))
  assert.match(h.text(), /Beta（未选，含筛选隐藏项）：第 2 → 第 3 位/u)
  assert.deepEqual(h.stored(), initial, 'preview never writes')
  assert.deepEqual(h.writes, [])
  const confirm = h.button('确认批量排序').props.onClick
  await h.click('移至队尾')
  confirm()
  assert.deepEqual(h.stored(), initial, 'changing the target invalidates captured confirmation')
  assert.match(h.text(), /排序目标已变化/u)
  await h.click('预览批量排序')
  const staleSelectionConfirm = h.button('确认批量排序').props.onClick
  await h.selectBatch('Gamma', false)
  staleSelectionConfirm()
  assert.deepEqual(h.stored(), initial, 'selection changes invalidate captured confirmation')
  await h.selectBatch('Gamma', true)
  await h.click('置于队首')
  const secondPreview = h.button('预览批量排序').props.onClick
  secondPreview()
  await vue.nextTick()
  const staleFilterConfirm = h.button('确认批量排序').props.onClick
  await h.filterTag('#甲', false)
  await vue.nextTick()
  staleFilterConfirm()
  assert.deepEqual(h.stored(), initial, 'filter changes invalidate captured confirmation')
  await h.filterTag('#甲', true)
  await h.selectBatch('Alpha', true)
  await h.selectBatch('Gamma', true)
  await h.click('预览批量排序')
  await h.click('确认批量排序')
  assert.match(h.text(), /本机清单已更新/u)
  assert.deepEqual(h.stored().map(row => row.slug), ['a', 'c', 'b', 'd'])
  assert.deepEqual(h.writes, [queue.queueKey])
  await h.filterTag('#甲', false)
  await h.selectBatch('Beta', true)
  await h.click('移至队尾')
  await h.click('预览批量排序')
  const stale = h.button('确认批量排序').props.onClick
  h.values.set(queue.queueKey, queue.encodeQueue([article('external')]))
  h.listeners.get('storage')({ key: queue.queueKey })
  stale()
  await vue.nextTick()
  assert.deepEqual(h.stored(), [article('external')], 'cross-tab queue writes win over stale reorder plans')
  assert.match(h.text(), /清单已变化/u)
})

test('Block89 anchor batch move uses a full canonical unselected anchor with hidden entries and stale guards', async t => {
  const initial = [
    { ...article('a', 'Alpha'), tags: ['甲'] }, { ...article('b', 'Beta'), tags: ['乙'] },
    { ...article('c', 'Gamma'), tags: ['甲'] }, { ...article('d', 'Delta'), tags: ['乙'] },
  ]
  const h = mount(t, initial)
  await h.filterTag('#甲', true)
  await h.selectBatch('Gamma', true)
  await h.click('移至参照之前')
  const anchor = all(h.root, 'select').find(node => node.props['aria-label'] === '批量排序参照文章')
  assert.ok(anchor)
  assert.match(text(anchor), /Alpha.*Beta.*Delta/u, 'anchor options use the full canonical queue, including filter-hidden rows')
  assert.doesNotMatch(text(anchor), /Gamma/u, 'selected rows are not valid anchors')
  anchor.props.onChange({ target: { value: 'b' } }); await vue.nextTick()
  await h.click('预览批量排序')
  assert.match(h.text(), /移至「Beta」之前（参照文章原第 2 位）/u)
  assert.deepEqual(h.stored(), initial, 'preview does not persist')
  const stale = h.button('确认批量排序').props.onClick
  anchor.props.onChange({ target: { value: 'd' } }); await vue.nextTick()
  stale()
  assert.deepEqual(h.stored(), initial, 'anchor changes revoke captured confirmation')
  anchor.props.onChange({ target: { value: 'b' } }); await vue.nextTick()
  await h.click('预览批量排序')
  assert.match(h.text(), /移至「Beta」之前/u)
  await h.click('确认批量排序')
  assert.deepEqual(h.stored().map(row => row.slug), ['a', 'c', 'b', 'd'])
  assert.deepEqual(h.writes, [queue.queueKey])
})

test('Block89 queue anchor move denies storage and preserves the existing session-only behavior', async t => {
  const initial = [article('a', 'Alpha'), article('b', 'Beta'), article('c', 'Gamma')]
  const h = mount(t, initial, { denied: 'write' })
  await h.selectBatch('Gamma', true)
  await h.click('移至参照之前')
  const anchor = all(h.root, 'select').find(node => node.props['aria-label'] === '批量排序参照文章')
  anchor.props.onChange({ target: { value: 'b' } }); await vue.nextTick()
  await h.click('预览批量排序')
  await h.click('确认批量排序')
  assert.deepEqual(h.stored(), initial, 'denied write never changes persistent queue')
  assert.deepEqual(h.exported().items.map(row => row.slug), ['a', 'c', 'b'], 'confirmed session move remains available in memory')
  assert.match(h.text(), /排序仅在本次会话内更新/u)
})

test('Block87 queue reorder truthfully reports when storage falls back to this session', async t => {
  const initial = [article('first'), article('second')]
  const h = mount(t, initial, { denied: 'write' })
  await h.selectBatch('second', true)
  await h.click('置于队首')
  await h.click('预览批量排序')
  await h.click('确认批量排序')
  assert.deepEqual(h.stored(), initial, 'a denied write does not alter persistent storage')
  assert.deepEqual(h.exported().items.map(row => row.slug), ['second', 'first'], 'the current session still receives the approved order')
  assert.match(h.text(), /排序仅在本次会话内更新，未保存到本机存储/u)
})

test('Block87 trend count share uses displayed outcomes, revokes stale views and copies only on explicit action', async t => {
  const clipboard = []
  let pendingCopy
  let now = 1000
  const initial = [{ ...article('a'), tags: ['alpha'] }]
  const h = mount(t, initial, { now: () => now, clipboardWrite: async value => { clipboard.push(value); return pendingCopy ?? Promise.resolve() } })
  try {
    await h.click('记录当前全清单快照')
    h.values.set(queue.queueKey, queue.encodeQueue([...initial, { ...article('b'), tags: ['beta'] }]))
    h.listeners.get('storage')({ key: queue.queueKey })
    await vue.nextTick()
    now = 2000
    await h.click('记录当前全清单快照')
    assert.match(h.text(), /新增 1，消失 0，增加 0，减少 0/u)
    const search = all(h.root, 'input').find(node => node.props['aria-label'] === '查找趋势标签')
    search.props.onInput({ target: { value: 'beta' } }); await vue.nextTick()
    assert.match(h.text(), /当前筛选显示 1 行：新增 1/u)
    const generate = all(h.root, 'button').find(node => text(node) === '生成趋势计数预览')
    assert.ok(generate)
    generate.props.onClick(); await vue.nextTick()
    const payload = JSON.parse(all(h.root, 'textarea').find(node => node.props['aria-label'] === '当前趋势计数分享 JSON').props.value)
    assert.equal(payload.scope, 'visible-rows')
    assert.equal(JSON.stringify(payload).includes('beta'), false)
    assert.equal(JSON.stringify(payload).includes('query'), false)
    assert.deepEqual(payload.outcomes, { appeared: 1, disappeared: 0, increased: 0, decreased: 0, unchanged: 0 })
    assert.deepEqual(clipboard, [], 'generating a preview never accesses the clipboard')
    const copy = all(h.root, 'button').find(node => text(node) === '复制趋势计数')
    await copy.props.onClick(); await vue.nextTick()
    assert.deepEqual(JSON.parse(clipboard[0]), payload, 'explicit copy sends the exact preview bytes')
    assert.match(h.text(), /浏览器已确认复制当前趋势计数摘要/u)
    const regenerate = all(h.root, 'button').find(node => text(node) === '生成趋势计数预览')
    regenerate.props.onClick(); await vue.nextTick()
    const stale = all(h.root, 'button').find(node => text(node) === '复制趋势计数').props.onClick
    let resolveCopy
    pendingCopy = new Promise(resolve => { resolveCopy = resolve })
    const inFlight = stale()
    assert.equal(clipboard.length, 2, 'the explicit click starts one clipboard operation')
    search.props.onInput({ target: { value: 'alpha' } }); await vue.nextTick()
    assert.match(h.text(), /复制回执均已清除/u, 'filter changes revoke an in-flight copy receipt')
    await h.click('生成趋势计数预览')
    const newPreview = all(h.root, 'textarea').find(node => node.props['aria-label'] === '当前趋势计数分享 JSON').props.value
    assert.equal(all(h.root, 'textarea').find(node => node.props['aria-label'] === '当前趋势计数分享 JSON').props.value, newPreview)
    assert.match(h.text(), /预览只含当前筛选行/u, 'new preview remains available while the old clipboard call is pending')
    assert.doesNotMatch(h.text(), /浏览器已确认复制/u, 'pending old copy cannot claim the replacement preview was copied')
    const replacementCopy = h.button('复制趋势计数')
    assert.equal(replacementCopy.props.disabled, false, 'a stale in-flight operation cannot keep the new copy control disabled')
    await stale(); await vue.nextTick()
    assert.equal(clipboard.length, 2, 'the captured old action cannot copy a replacement preview')
    let resolveNewCopy
    pendingCopy = new Promise(resolve => { resolveNewCopy = resolve })
    const newInFlight = replacementCopy.props.onClick()
    await vue.nextTick()
    assert.ok(h.button('正在复制…').props.disabled)
    resolveCopy()
    await inFlight; await vue.nextTick()
    assert.ok(h.button('正在复制…').props.disabled, 'the old finally block cannot clear the newer copy state')
    resolveNewCopy()
    await newInFlight; await vue.nextTick()
    pendingCopy = undefined
    assert.equal(clipboard.length, 3)
    assert.equal(clipboard.at(-1), newPreview)
    assert.match(h.text(), /浏览器已确认复制当前趋势计数摘要/u)
  } finally { h.unmount() }
})

test('Block89 trend endpoint ranges drive table, summary and JSON/CSV exports from one fail-closed projection', async t => {
  let now = 1_000
  const initial = [{ ...article('private-1'), tags: ['alpha'] }, { ...article('private-2'), tags: ['beta'] }]
  const h = mount(t, initial, { now: () => now })
  await h.click('记录当前全清单快照')
  now = 2_000
  const next = [{ ...article('private-1'), tags: ['alpha', 'beta'] }, { ...article('private-2'), tags: ['beta'] }, article('private-3')]
  h.values.set(queue.queueKey, queue.encodeQueue(next))
  h.listeners.get('storage')({ key: queue.queueKey })
  now = 3_000
  await h.click('记录当前全清单快照')
  assert.ok(h.text().includes('当前筛选显示'))
  await h.refineNumber('趋势终点最高篇数', 1)
  assert.match(h.text(), /当前筛选显示 1 行/u)
  assert.equal(all(h.list('阅读顺序'), 'li').length, 3, 'trend filter does not rewrite queue selection')
  const before = tagTrends.captureQueueTagSnapshot(initial, 1_000)
  const after = tagTrends.captureQueueTagSnapshot(next, 3_000)
  const filter = { ...tagTrends.emptyQueueTagTrendFilter(), maxCurrent: 1 }
  const expectedRows = tagTrends.filterQueueTagTrendRows(tagTrends.compareQueueTagSnapshots(before, after).rows, false, filter)
  assert.equal(expectedRows.length, 1)
  await h.selectValue('个人标签趋势导出格式', 'json')
  let link = all(h.root, 'a').find(row => row.props.download?.startsWith('tangwz-reading-queue-tag-trend-'))
  const json = JSON.parse(decodeURIComponent(link.props.href.split(',')[1]))
  assert.deepEqual(json.rows.map(row => row[0]), expectedRows.map(row => row.tag))
  assert.doesNotMatch(JSON.stringify(json), /private-[123]/u)
  assert.equal(h.rows('阅读顺序').length, 3)
  await h.refineNumber('趋势起点最低篇数', 2)
  assert.match(h.text(), /当前筛选显示 0 行/u, 'contradictory endpoint filters produce an empty projection')
  link = all(h.root, 'a').find(row => row.props.download?.startsWith('tangwz-reading-queue-tag-trend-'))
  assert.equal(JSON.parse(decodeURIComponent(link.props.href.split(',')[1])).rows.length, 0, 'JSON shares the same empty projection')
  await h.selectValue('个人标签趋势导出格式', 'csv')
  link = all(h.root, 'a').find(row => row.props.download?.startsWith('tangwz-reading-queue-tag-trend-'))
  assert.doesNotMatch(decodeURIComponent(link.props.href.split(',')[1]), /alpha|beta/u, 'CSV uses the same filtered row projection')
  assert.deepEqual(h.storageWrites, [], 'trend filters are display-only')
})

test('Block89 selected export history preview validates filter scope, exact links, copy-free activation and no recursive record', async t => {
  let now = 1_000
  const h = mount(t, [{ ...article('private'), tags: ['secret'] }], { now: () => now })
  await h.toggle('阅读清单标签统计', true)
  const statsLink = all(h.root, 'a').find(node => node.props.download === 'tangwz-reading-queue-tags-queue.json')
  assert.ok(statsLink)
  statsLink.props.onClick({ currentTarget: { getAttribute: key => statsLink.props[key] ?? null }, defaultPrevented: false })
  await vue.nextTick()
  now = 2_000
  await h.toggle('标签统计趋势', true)
  await h.click('记录当前全清单快照')
  now = 3_000
  await h.click('记录当前全清单快照')
  const seriesLink = all(h.root, 'a').find(node => node.props.download === 'tangwz-reading-queue-tag-series-all.json')
  assert.ok(seriesLink)
  seriesLink.props.onClick({ currentTarget: { getAttribute: key => seriesLink.props[key] ?? null }, defaultPrevented: false })
  await vue.nextTick()
  await h.toggle('导出发起记录', true)
  await h.click('选择当前筛选记录')
  assert.match(h.text(), /选集 2 条/u)
  const preflightStartedAt = Date.now()
  await h.click('预检所选历史导出（2）')
  const preflightFinishedAt = Date.now()
  const report = () => all(h.root, 'a').find(node => node.props.download?.startsWith('tangwz-reading-queue-selected-requests.'))
  assert.ok(report())
  const json = JSON.parse(decodeURIComponent(report().props.href.split(',')[1]))
  assert.equal(json.version, 4)
  const generatedAt = Date.parse(json.generatedAt)
  assert.equal(json.generatedAt, new Date(generatedAt).toISOString())
  assert.ok(generatedAt >= preflightStartedAt && generatedAt <= preflightFinishedAt,
    'the imported projection helper timestamps the explicit preflight using its host clock')
  assert.equal(json.matched, 2)
  assert.equal(json.selected, 2)
  assert.deepEqual(json.entries.map(row => row.id), [1, 2])
  assert.doesNotMatch(JSON.stringify(json), /secret|private/u)
  const validDownload = report()
  let prevented = false
  validDownload.props.onClick({ currentTarget: { getAttribute: key => validDownload.props[key] ?? null }, defaultPrevented: false,
    preventDefault() { prevented = true } })
  await vue.nextTick()
  assert.equal(prevented, false, 'the exact current preview link may initiate a download')
  assert.match(h.text(), /已允许发起当前选集下载/u)
  assert.match(h.text(), /保留 2 次，当前显示 2 次/u, 'activating a selected-history export does not recursively append export history')
  const stale = report().props.onClick
  await h.selectValue('导出记录导出格式', 'csv')
  assert.equal(report(), undefined, 'changing format invalidates the preview before download')
  let stalePrevented = false
  stale({ currentTarget: { getAttribute: () => 'stale' }, defaultPrevented: false, preventDefault() { stalePrevented = true } })
  assert.equal(stalePrevented, true, 'a captured stale link is explicitly canceled')
  await h.click('预检所选历史导出（2）')
  const csv = report()
  assert.ok(csv)
  assert.match(decodeURIComponent(csv.props.href.split(',')[1]), /明确选中请求数,2/u)
  await h.selectValue('导出记录类型', 'series')
  assert.equal(report(), undefined, 'filter changes invalidate previous subset')
  await h.selectValue('导出记录导出格式', 'json')
  await h.click('选择当前筛选记录')
  assert.match(h.text(), /选集 1 条/u)
  await h.click('预检所选历史导出（1）')
  assert.equal(JSON.parse(decodeURIComponent(report().props.href.split(',')[1])).entries[0].kind, 'series')
  await h.click('清空导出选集')
  assert.equal(report(), undefined)
  assert.deepEqual(h.storageWrites, [], 'history exports are session-local and never write queue storage')
})

test('Block89 count-only statistics share previews numerical aggregates and invalidates stale clipboard replies', async t => {
  const initial = [{ ...article('private-slug', 'Secret title'), tags: ['private-label', 'second'] }, article('other')]
  let resolveFirst
  let resolveSecond
  let clipboardCalls = 0
  const h = mount(t, initial, { clipboardWrite: async () => {
    clipboardCalls++
    if (clipboardCalls === 1) return new Promise(resolve => { resolveFirst = resolve })
    if (clipboardCalls === 2) return new Promise(resolve => { resolveSecond = resolve })
  } })
  await h.toggle('阅读清单标签统计', true)
  await h.toggle('分享统计计数', true)
  await h.click('生成统计计数预览')
  const readPayload = () => JSON.parse(all(h.root, 'textarea').find(node => node.props['aria-label'] === '当前统计计数分享 JSON').props.value)
  const first = readPayload()
  assert.equal(first.format, 'tangwz-reading-queue-statistics-counts')
  assert.equal(first.displayed.minimum, 1)
  assert.doesNotMatch(JSON.stringify(first), /private-label|Secret title|private-slug/u)
  assert.deepEqual(h.clipboard, [], 'preview does not touch the clipboard')
  const oldCopy = h.button('复制统计计数').props.onClick
  const pending = oldCopy()
  await vue.nextTick()
  await h.refineNumber('统计标签最高篇数', 1)
  assert.equal(all(h.root, 'textarea').find(node => node.props['aria-label'] === '当前统计计数分享 JSON'), undefined, 'filter changes remove the old display')
  assert.match(h.text(), /旧计数预览与复制回执已失效/u)
  await h.click('生成统计计数预览')
  const replacement = readPayload()
  const newCopy = h.button('复制统计计数').props.onClick
  const pendingNew = newCopy()
  await vue.nextTick()
  assert.ok(h.button('正在复制统计计数…').props.disabled, 'the replacement copy action can start while the stale request remains pending')
  resolveFirst()
  await pending
  await vue.nextTick()
  assert.deepEqual(readPayload(), replacement, 'late clipboard completion cannot replace current preview')
  assert.ok(h.button('正在复制统计计数…').props.disabled, 'the stale finally block cannot clear the replacement copy state')
  assert.doesNotMatch(h.text(), /浏览器已确认复制/u, 'stale copy cannot claim the new state')
  resolveSecond()
  await pendingNew
  await vue.nextTick()
  assert.match(h.text(), /浏览器已确认复制当前统计计数/u)
  await h.click('清除统计计数显示')
  h.unmount()
})

test('queue title query composes with group and personal tags without reordering or storage effects', async t => {
  const initial = [
    { ...article('first', 'Café Notes'), tags: ['甲', '乙'] },
    { ...article('second', 'CAFÉ Journal'), tags: ['甲'] },
    { ...article('third', 'Other'), tags: ['乙'] },
    article('fourth', 'Unlabelled café'),
  ]
  const h = mount(t, initial)
  await h.titleQuery('ＣＡＦÉ')
  assert.deepEqual(h.links().map(link => link.params.slug), ['first', 'second', 'fourth'], 'NFKC and case-insensitive matching compose on local titles')
  assert.deepEqual(queue.filterQueueItems(initial, [], 'any', 'x'.repeat(81)), [], 'oversized local title queries fail closed')
  assert.deepEqual(queue.filterQueueItems(initial, [], 'invalid', ''), [], 'unknown tag-match modes fail closed')
  assert.deepEqual(all(h.list('阅读顺序'), 'li').map(node => node.props.value), [1, 2, 4], 'filtered display keeps canonical positions')
  assert.equal(h.button('上移：Café Notes'), undefined, 'reorder controls are unavailable during title filters')
  await h.selectBatch('Café Notes', true)
  await h.titleQuery('unmatched')
  assert.match(h.text(), /筛选变化会清空批量勾选/u)
  assert.match(h.text(), /当前选中 0 \/ 4 篇/u)
  assert.equal(h.button('移除：Café Notes'), undefined)
  await h.titleQuery('caf')
  await h.filterTag('#甲', true)
  assert.deepEqual(h.links().map(link => link.params.slug), ['first', 'second'])
  await h.click('全部标签')
  await h.titleQuery('caf')
  await h.browse('#甲')
  assert.deepEqual(h.links().map(link => link.params.slug), ['first', 'second'])
  await h.titleQuery('missing')
  assert.equal(h.links().length, 0)
  assert.match(h.text(), /不会自动显示全部/u)
  assert.deepEqual(h.writes, [], 'title filters never write or fetch')
})

test('queue filter sharing round-trips exact conditions and rejects missing-label widening', async t => {
  const initial = [
    { ...article('a', 'Alpha'), tags: ['甲', '乙'] },
    { ...article('b', 'Beta'), tags: ['甲'] },
    { ...article('c', 'Gamma'), tags: ['乙'] },
    article('d', 'Delta'),
  ]
  const h = mount(t, initial)
  await h.filterTag('#甲', true)
  await h.excludeTag('#乙', true)
  await h.refineNumber('清单筛选起始位置', 2)
  await h.titleQuery('a')
  await h.click('生成筛选分享预览')
  const textarea = () => all(h.root, 'textarea').find(node => node.props['aria-label'] === '当前阅读清单筛选分享 JSON')
  const payload = JSON.parse(textarea().props.value)
  assert.deepEqual(payload.filter, { group: '', tags: ['#甲'], match: 'any', query: 'a', refinement: { excluded: ['#乙'], from: 2, to: 30 } })
  assert.equal(JSON.stringify(payload).includes('slug'), false)
  assert.deepEqual(h.clipboard, [], 'preview alone never accesses clipboard')
  await h.click('复制筛选条件')
  assert.equal(h.clipboard[0], textarea().props.value)
  const profile = { group: '', tags: ['#甲'], match: 'any', query: 'a', refinement: { excluded: ['#乙'], from: 2, to: 30 } }
  const missingFile = queue.encodeQueueFilterProfile({ ...profile, tags: ['#丙'] })
  await h.readFilter(missingFile)
  assert.match(h.text(), /不会移除未知标签后扩大筛选/u)
  assert.equal(h.button('确认仅本页应用筛选').props.disabled, true)
  await h.readFilter(queue.encodeQueueFilterProfile(profile))
  assert.ok(h.button('确认仅本页应用筛选'))
  await h.click('确认仅本页应用筛选')
  assert.deepEqual(h.links().map(link => link.params.slug), ['b'], 'recipient projection reflects the exact imported conditions')
  assert.deepEqual(h.storageWrites, [], 'sharing never writes the queue or saved search')
  assert.throws(() => queue.decodeQueueFilterProfile(JSON.stringify({ format: 'tangwz-reading-queue-filter', version: 1,
    filter: { ...profile, private: 'secret' } })), /filter/u)
  await h.readFilter('x'.repeat(queue.queueFilterShareLimit + 1))
  assert.match(h.text(), /无法读取筛选文件/u)
})

test('cancelled or stale queue-filter file reads never publish a preview', async t => {
  const h = mount(t, [article('local')])
  const raw = queue.encodeQueueFilterProfile({ group: '', tags: [], match: 'any', query: '',
    refinement: queue.emptyQueueFilterRefinement() })
  let resolveRead
  const pending = h.startFilterRead({ size: Buffer.byteLength(raw), text: () => new Promise(resolve => { resolveRead = resolve }) })
  assert.equal(typeof resolveRead, 'function', 'the browser read has started but has not resolved')
  h.cancelFilterRead()
  resolveRead(raw)
  await pending
  await vue.nextTick()
  assert.equal(h.button('确认仅本页应用筛选'), undefined, 'a late cancelled read cannot appear as a new preview')
  assert.equal(h.storageWrites.length, 0)

  await h.readFilter(raw)
  assert.ok(h.button('确认仅本页应用筛选'))
  await h.titleQuery('changed')
  assert.equal(h.button('确认仅本页应用筛选'), undefined, 'local filter changes invalidate the preview')
  assert.match(h.text(), /接收预览已作废/u)
  assert.equal(h.storageWrites.length, 0)

  const panel = mount(t, [article('local')])
  await panel.toggle('分享 / 接收当前清单筛选', true)
  await panel.readFilter(raw)
  await panel.click('生成筛选分享预览')
  await panel.toggle('分享 / 接收当前清单筛选', false)
  assert.equal(panel.button('确认仅本页应用筛选'), undefined, 'collapsing the manager clears received previews')
  assert.equal(all(panel.root, 'textarea').find(node => node.props['aria-label'] === '当前阅读清单筛选分享 JSON'), undefined,
    'collapsing the manager clears outgoing previews')
  assert.match(panel.text(), /分享面板已收起/u)
})

test('multi-tag filters support any/all, counts, reset and preserve global queue positions', async t => {
  const initial = [
    { ...article('a'), tags: ['甲', '乙'] },
    { ...article('b'), tags: ['甲'] },
    { ...article('c'), tags: ['乙'] },
    article('d'),
  ]
  const h = mount(t, initial)
  assert.deepEqual(queue.filterQueueItems(initial, ['#甲', '#乙'], 'any').map(row => row.slug), ['a', 'b', 'c'])
  assert.deepEqual(queue.filterQueueItems(initial, ['#甲', '#乙'], 'all').map(row => row.slug), ['a'])
  assert.deepEqual(queue.filterQueueItems(initial, ['未标记'], 'any').map(row => row.slug), ['d'])
  assert.match(h.text(), /#甲（2）/)
  assert.match(h.text(), /#乙（2）/)
  await h.filterTag('#甲', true)
  await h.filterTag('#乙', true)
  assert.deepEqual(h.links().map(link => link.params.slug), ['a', 'b', 'c'])
  assert.match(h.text(), /命中任一项 · 当前 3 \/ 4 篇/)
  await h.click('全部标签')
  assert.deepEqual(h.links().map(link => link.params.slug), ['a'])
  await h.click('重置多标签')
  assert.deepEqual(h.links().map(link => link.params.slug), ['a', 'b', 'c', 'd'])
  assert.deepEqual(h.writes, [])
})

test('queue exclusions and canonical position windows compose with filters and reset safely', async t => {
  const initial = [
    { ...article('a', 'Alpha'), tags: ['甲', '乙'] },
    { ...article('b', 'Beta'), tags: ['甲'] },
    { ...article('c', 'Gamma'), tags: ['乙'] },
    article('d', 'Delta'),
    { ...article('tagged-marker'), tags: ['未标记'] },
  ]
  const h = mount(t, initial)
  assert.deepEqual(queue.refineQueueItems(initial, initial, queue.emptyQueueFilterRefinement()).map(row => row.slug), ['a', 'b', 'c', 'd', 'tagged-marker'])
  assert.deepEqual(queue.refineQueueItems(initial, initial, { ...queue.emptyQueueFilterRefinement(), excluded: ['未标记'] }).map(row => row.slug), ['a', 'b', 'c', 'tagged-marker'], 'the no-tag pseudo group does not alias a literal label of the same text')
  assert.deepEqual(queue.refineQueueItems(initial, initial, { ...queue.emptyQueueFilterRefinement(), excluded: ['#未标记'] }).map(row => row.slug), ['a', 'b', 'c', 'd'], 'a literal personal tag remains independently addressable')
  await h.excludeTag('#甲', true)
  assert.deepEqual(h.links().map(link => link.params.slug), ['c', 'd', 'tagged-marker'], 'excluding one label preserves rows with unrelated literal labels')
  await h.refineNumber('清单筛选起始位置', 2)
  await h.refineNumber('清单筛选结束位置', 3)
  assert.deepEqual(h.links().map(link => link.params.slug), ['c'], 'position bounds refer to original full-queue positions')
  assert.equal(all(h.list('阅读顺序'), 'li')[0].props.value, 3, 'filtered rows do not receive a new ordinal')
  await h.titleQuery('gamma')
  assert.deepEqual(h.links().map(link => link.params.slug), ['c'], 'title and position/exclusion filters compose')
  assert.equal(h.button('上移：Gamma'), undefined)
  await h.titleQuery('no match')
  assert.equal(h.links().length, 0, 'empty result does not broaden')
  await h.click('重置清单筛选')
  assert.deepEqual(h.links().map(link => link.params.slug), ['a', 'b', 'c', 'd', 'tagged-marker'])
  assert.deepEqual(h.storageWrites, [], 'local refinement and reset do not persist changes')
  assert.deepEqual(queue.refineQueueItems(initial, initial, { ...queue.emptyQueueFilterRefinement(), from: 4, to: 2 }), [])
})

test('batch labels preview and atomically add/remove only selected visible rows', async t => {
  const initial = [
    { ...article('a'), tags: ['甲', '乙'] },
    { ...article('b'), tags: ['甲'] },
    { ...article('c'), tags: ['乙'] },
  ]
  const h = mount(t, initial)
  await h.filterTag('#甲', true)
  await h.click('选择筛选结果（2 篇）')
  await h.typeBatch('新标签')
  assert.match(h.text(), /2 篇已选，2 篇将更改，0 篇无需更改/)
  await h.click('保存批量标签')
  assert.deepEqual(h.stored(), [
    { ...article('a'), tags: ['甲', '乙', '新标签'] },
    { ...article('b'), tags: ['甲', '新标签'] },
    initial[2],
  ])
  assert.deepEqual(h.exported().items, h.stored(), 'batch edits use the existing v1 export format')
  assert.deepEqual(h.writes, [queue.queueKey])

  await h.selectBatch('a', true)
  await h.selectBatch('b', true)
  await h.typeBatch('甲')
  await h.click('移除输入标签')
  assert.match(h.text(), /2 篇已选，2 篇将更改/)
  await h.click('保存批量标签')
  assert.deepEqual(h.stored(), [
    { ...article('a'), tags: ['乙', '新标签'] },
    { ...article('b'), tags: ['新标签'] },
    initial[2],
  ])
  assert.deepEqual(h.writes, [queue.queueKey, queue.queueKey])
})

test('batch labels reject invalid, unchanged and per-article over-limit previews without writes', async t => {
  const full = { ...article('full'), tags: ['一', '二', '三', '四', '五'] }
  const partial = { ...article('partial'), tags: ['一', '二', '三', '四'] }
  const h = mount(t, [full, partial, article('untagged')])
  await h.selectBatch('full', true)
  await h.selectBatch('partial', true)
  await h.typeBatch('新')
  assert.match(h.text(), /1 篇会超过每篇 5 个标签上限/)
  assert.equal(h.button('保存批量标签').props.disabled, true)
  await h.typeBatch('非法,标签,,空')
  assert.match(h.text(), /请填写最多 5 个非空合法标签/)
  assert.equal(h.button('保存批量标签').props.disabled, true)
  await h.typeBatch('一')
  assert.match(h.text(), /没有可保存的变化/)
  assert.equal(h.button('保存批量标签').props.disabled, true)
  assert.deepEqual(h.writes, [])
  assert.deepEqual(h.stored(), [full, partial, article('untagged')])
})

test('changing multi-tag filters clears batch selection and prevents edits to hidden rows', async t => {
  const initial = [
    { ...article('甲文'), tags: ['甲'] },
    { ...article('乙文'), tags: ['乙'] },
  ]
  const h = mount(t, initial)
  await h.filterTag('#甲', true)
  await h.selectBatch('甲文', true)
  await h.typeBatch('不应写入')
  await h.filterTag('#乙', true)
  await h.click('全部标签')
  assert.deepEqual(h.links().map(link => link.params.slug), [])
  assert.match(h.text(), /当前选中 0 \/ 2 篇/)
  assert.equal(h.button('保存批量标签').props.disabled, true)
  await h.filterTag('#甲', false)
  assert.deepEqual(h.links().map(link => link.params.slug), ['乙文'])
  assert.deepEqual(h.stored(), initial)
  assert.deepEqual(h.writes, [])
})
