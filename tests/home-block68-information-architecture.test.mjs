import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, compileStyle, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const transpile = source => ts.transpileModule(source.replaceAll('import.meta.env.VITE_API_BASE', 'undefined'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const forbidden = name => () => assert.fail(`Unexpected side effect: ${name}`)
function evaluate(source, imports = {}, globals = {}) {
  const module = { exports: {} }
  vm.runInNewContext(transpile(source), {
    module, exports: module.exports, AbortController, ...globals,
    fetch: forbidden('fetch'), setTimeout: forbidden('timer'), setInterval: forbidden('interval'),
    require(name) {
      assert.ok(Object.hasOwn(imports, name), `Unexpected dependency: ${name}`)
      return imports[name]
    },
  })
  return module.exports
}
function component(path, imports, globals) {
  const { descriptor, errors } = parse(read(path))
  assert.deepEqual(errors, [])
  return evaluate(compileScript(descriptor, { id: 'block68', inlineTemplate: true }).content, imports, globals).default
}
const helper = evaluate(read('src/lib/home-activity-wall.ts'), {}, { TextEncoder, TextDecoder, atob, btoa })
const appearance = evaluate(read('src/lib/home-appearance.ts'))
const profile = { resolveProfile: key => ({ name: key === 'lixq' ? 'Lixq' : 'Tangwz' }) }
const storage = new Map()
const homeClipboard = []
let homeClipboardWrite = async value => { homeClipboard.push(value) }
const batchHistory = evaluate(read('src/lib/local-batch-history.ts'))
const Wall = component('src/components/HomeActivityWall.vue', {
  vue, '@/lib/home-activity-wall': helper, '@/lib/local-batch-history': batchHistory, '@/composables/useSiteConfig': profile,
  '@/utils': { safeStorage: { get: key => storage.get(key) ?? null, set: (key, value) => { storage.set(key, value); return true } } },
}, { window: { location: { origin: 'https://example.test' } }, navigator: { clipboard: { writeText: value => homeClipboardWrite(value) } } })
const node = (tag, text = '') => ({ tag, text, props: {}, children: [], parent: null, style: {}, listeners: {},
  focus(options) { this.focused = options }, scrollIntoView(options) { this.scrolled = options },
  matches() { return false }, addEventListener(name, handler) { this.listeners[name] = handler }, removeEventListener(name) { delete this.listeners[name] }, getRootNode() { return { activeElement: null } },
  get options() { return this.children.filter(child => child.tag === 'option') },
  get tagName() { return this.tag.toUpperCase() },
  get value() { return this.props.value }, set value(next) { this.props.value = next },
})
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
const walk = item => [item, ...item.children.flatMap(walk)]
const text = item => item.tag === 'comment' ? '' : item.text + item.children.map(text).join('')
const flush = async () => { await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }
function mount(Component, initial = {}) {
  const props = vue.reactive(initial)
  const root = node('root')
  const app = renderer.createApp({ render: () => vue.h(Component, props) })
  app.component('RouterLink', { props: ['to'], setup: (p, { slots }) => () => vue.h('a', { href: p.to }, slots.default?.()) })
  app.directive('reveal', {})
  app.mount(root)
  return { props, root, app, nodes: () => walk(root), unmount: () => app.unmount() }
}
const date = month => new Date(2026, month - 1, 15, 12).getTime()
const post = (slug, month, author = 'tangwz') => ({ slug, author, title: slug, summary: 'walking', created_at: date(month) })
const moment = (id, month, author = 'lixq') => ({ id, author, content: 'walking together', created_at: date(month) })
const wallProps = () => ({ posts: [post('feb', 2), post('jan', 1, 'lixq')], moments: [moment(1, 1)], postsStatus: 'ready' })
const select = (h, index) => h.nodes().filter(n => n.tag === 'select')[index]
const button = (h, label) => h.nodes().find(n => n.tag === 'button' && text(n).startsWith(label))
const click = async item => { assert.ok(item); item.props.onClick(); await vue.nextTick() }
const links = h => h.nodes().filter(n => n.tag === 'a' && n.props.download !== 'tangwz-home-activity.json' && !String(n.props.download ?? '').endsWith('-views.json')).map(n => n.props.href)

test('Block70 empty-result recovery previews each single relaxation and preserves other selected conditions', async () => {
  const h = mount(Wall, { ...wallProps(), profileKey: 'tangwz' })
  try {
    button(h, '只看动态').props.onClick(); await vue.nextTick()
    button(h, '2026-02').props.onClick(); await vue.nextTick()
    const choices = () => h.nodes().filter(n => n.props['data-recover-filter'])
    assert.deepEqual(choices().map(n => [n.props['data-recover-filter'], text(n)]), [
      ['kind', '仅移除类型：动态，显示 1 条'], ['month', '仅移除月份：2026-02，显示 1 条'],
    ])
    choices().find(n => n.props['data-recover-filter'] === 'month').props.onClick(); await vue.nextTick()
    assert.equal(select(h, 0).props.value, 'moments')
    assert.deepEqual(links(h), ['/love'])
    assert.equal(choices().length, 0)
    h.nodes().find(n => n.props.type === 'search').props.onInput({ target: { value: 'missing' } }); await vue.nextTick()
    assert.deepEqual(choices().map(n => n.props['data-recover-filter']), ['query'])
    choices()[0].props.onClick(); await vue.nextTick()
    assert.equal(select(h, 0).props.value, 'moments')
    assert.deepEqual(links(h), ['/love'])
  } finally { h.unmount() }
})

test('activity export downloads only the currently filtered public projection without request side effects', async () => {
  const h = mount(Wall, { ...wallProps(), profileKey: 'tangwz' })
  try {
    const getExport = () => h.nodes().find(n => n.tag === 'a' && n.props.download === 'tangwz-home-activity.json')
    let link = getExport()
    assert.ok(link)
    let payload = JSON.parse(decodeURIComponent(link.props.href.split(',')[1]))
    assert.equal(payload.length, 3)
    assert.deepEqual(Object.keys(payload[0]).sort(), ['author', 'createdAt', 'href', 'kind', 'text', 'title'])
    assert.equal(payload.some(item => 'content' in item || 'images' in item || 'summary' in item), false)
    button(h, '只看动态').props.onClick(); await vue.nextTick()
    link = getExport()
    payload = JSON.parse(decodeURIComponent(link.props.href.split(',')[1]))
    assert.deepEqual(payload.map(item => item.href), ['/love'])
    assert.equal(payload[0].kind, 'moment')
    assert.equal(payload[0].createdAt, new Date(date(1)).toISOString())
  } finally { h.unmount() }
})

test('activity-wall views persist bounded filter combinations per profile and can be applied or deleted', async () => {
  storage.clear()
  const h = mount(Wall, { ...wallProps(), profileKey: 'tangwz' })
  try {
    button(h, '只看动态').props.onClick(); await vue.nextTick()
    const name = h.nodes().find(n => n.tag === 'input' && n.props.id.endsWith('-view-name'))
    assert.ok(name)
    name.props.onInput({ target: { value: 'Only moments' } }); await vue.nextTick()
    const form = h.nodes().find(n => n.tag === 'form')
    form.props.onSubmit({ preventDefault() {} }); await vue.nextTick()
    const saved = JSON.parse(storage.get('tangwz:home-activity-views:tangwz'))
    assert.equal(saved.length, 1)
    assert.equal(saved[0].name, 'Only moments')
    assert.equal(saved[0].kind, 'moments')
    assert.deepEqual(links(h), ['/love'])
    await click(button(h, '清除搜索、筛选与排序'))
    assert.equal(links(h).length, 3)
    await click(button(h, 'Only moments'))
    assert.equal(links(h).length, 1)
    assert.deepEqual(links(h), ['/love'])
    await click(h.nodes().find(n => n.props['aria-label'] === '删除视图：Only moments'))
    assert.deepEqual(JSON.parse(storage.get('tangwz:home-activity-views:tangwz')), [])
    assert.equal(h.nodes().some(n => text(n) === 'Only moments'), false)
  } finally { h.unmount(); storage.clear() }
})

const viewsKey = profile => `tangwz:home-activity-views:${profile}`
const savedView = (id, patch = {}) => ({ id, name: id, kind: 'all', author: 'all', order: 'newest',
  month: 'all', day: 'all', query: '', ...patch })
const byLabel = (h, label) => h.nodes().find(n => n.props['aria-label'] === label)
const shareHash = view => new URL(helper.activityViewPath('tangwz', view), 'https://example.test').hash

test('Block74 home view import previews per-item actions, preserves defaults and rejects stale confirmations', async () => {
  storage.clear()
  const key = viewsKey('tangwz')
  const local = [savedView('current-id', { name: 'Winter', query: 'local', isDefault: true })]
  storage.set(key, JSON.stringify(local))
  const incoming = [savedView('current-id', { name: 'Winter', kind: 'posts', query: 'imported', isDefault: true }),
    savedView('new-id', { name: 'Fresh', kind: 'moments' })]
  const file = rows => ({ size: 200, text: async () => JSON.stringify({ format: 'tangwz-home-activity-views', version: 1, profile: 'tangwz', views: rows }) })
  const h = mount(Wall, { ...wallProps(), profileKey: 'tangwz' })
  try {
    await click(byLabel(h, '分享视图：Winter'))
    assert.ok(button(h, '复制链接'))
    await click(button(h, '导入与合并视图'))
    const input = () => h.nodes().find(n => n.tag === 'input' && n.props.type === 'file')
    input().props.onChange({ target: { files: [file(incoming)], value: 'selected.json' } })
    await flush()
    assert.deepEqual(JSON.parse(storage.get(key)), local, 'file selection only previews')
    assert.match(text(h.root), /已预览，尚未写入/)
    assert.match(text(h.root), /只看文章 · 全部作者 · 全部月份 · 不限日期 · 最新发布优先 · 搜索「imported」/)
    assert.match(text(h.root), /ID 和名称均相同 · 本机目标「Winter」（本机默认）.*搜索「local」/)
    assert.equal(h.nodes().find(n => n.tag === 'select' && n.props['aria-label'] === '合并方式：Winter').props.value, 'skip')
    const choose = (name, value) => h.nodes().find(n => n.tag === 'select' && n.props['aria-label'] === `合并方式：${name}`).props.onChange({ target: { value } })
    choose('Winter', 'replace'); await vue.nextTick()
    assert.match(text(h.root), /预计另存 1 个、替换 1 个、跳过 0 个/)
    await click(button(h, '确认合并视图'))
    const merged = JSON.parse(storage.get(key))
    assert.equal(merged.length, 2)
    assert.deepEqual(merged.map(row => row.name), ['Winter', 'Fresh'])
    assert.equal(merged[0].isDefault, true)
    assert.equal(merged[0].query, 'imported')
    assert.equal(merged[1].isDefault, undefined)
    assert.ok(!button(h, '复制链接'), 'replacement must revoke the old share URL even though the ID is unchanged')
    await click(byLabel(h, '分享视图：Winter'))
    const newLink = h.nodes().find(n => n.tag === 'input' && Object.hasOwn(n.props, 'readonly'))
    assert.equal(new URL(newLink.props.value).hash, shareHash(merged[0]))
    assert.match(text(h.root), /默认标记未从文件导入/)
    assert.equal(select(h, 0).props.value, 'all', 'merge does not apply the imported type')
    assert.equal(select(h, 1).props.value, 'all', 'merge does not apply the imported author')
    assert.equal(h.nodes().find(n => n.tag === 'input' && n.props.type === 'search').props.value, 'local', 'merge does not apply the imported query')
  } finally { h.unmount(); storage.clear() }

  storage.set(key, JSON.stringify(local))
  const stale = mount(Wall, { ...wallProps(), profileKey: 'tangwz' })
  try {
    await click(button(stale, '导入与合并视图'))
    const input = () => stale.nodes().find(n => n.tag === 'input' && n.props.type === 'file')
    input().props.onChange({ target: { files: [file(incoming)], value: 'selected.json' } })
    await flush()
    stale.props.profileKey = 'lixq'; await vue.nextTick()
    assert.equal(stale.nodes().some(n => n.props['aria-label'] === '主页视图导入预览'), false)
    assert.equal(storage.get(key), JSON.stringify(local))
  } finally { stale.unmount(); storage.clear() }

  storage.set(key, JSON.stringify(local))
  const conflict = mount(Wall, { ...wallProps(), profileKey: 'tangwz' })
  try {
    await click(button(conflict, '导入与合并视图'))
    const input = () => conflict.nodes().find(n => n.tag === 'input' && n.props.type === 'file')
    input().props.onChange({ target: { files: [file(incoming)], value: 'selected.json' } })
    await flush()
    conflict.nodes().find(n => n.tag === 'select' && n.props['aria-label'] === '合并方式：Fresh').props.onChange({ target: { value: 'copy' } })
    await vue.nextTick()
    const competing = JSON.stringify([savedView('other-tab', { name: 'Other tab' })])
    storage.set(key, competing)
    await click(button(conflict, '确认合并视图'))
    assert.equal(storage.get(key), competing, 'stale confirmation cannot overwrite newer local views')
    assert.ok(button(conflict, 'Other tab'))
    assert.match(text(conflict.root), /其他页面已更新视图/)
    assert.equal(button(conflict, '确认合并视图'), undefined)

    const staleProfile = mount(Wall, { ...wallProps(), profileKey: 'tangwz' })
    try {
      await click(button(staleProfile, '导入与合并视图'))
      const fileInput = () => staleProfile.nodes().find(n => n.tag === 'input' && n.props.type === 'file')
      fileInput().props.onChange({ target: { files: [file(incoming)], value: 'selected.json' } })
      await flush()
      staleProfile.props.profileKey = 'lixq'; await vue.nextTick()
      assert.equal(staleProfile.nodes().some(n => n.props['aria-label'] === '主页视图导入预览'), false)
      assert.equal(storage.get(key), competing)
    } finally { staleProfile.unmount() }
  } finally { conflict.unmount(); storage.clear() }
})

test('Block74 an ID and a name pointing to different local views allow only skip or copy', async () => {
  const key = viewsKey('tangwz')
  const local = [savedView('a', { name: 'Winter', isDefault: true }), savedView('b', { name: 'Summer' })]
  storage.set(key, JSON.stringify(local))
  const h = mount(Wall, { ...wallProps(), profileKey: 'tangwz' })
  try {
    await click(button(h, '导入与合并视图'))
    const raw = helper.encodeActivityViews('tangwz', [savedView('a', { name: 'summer', query: 'imported' })])
    const input = h.nodes().find(n => n.tag === 'input' && n.props.type === 'file')
    await input.props.onChange({ target: { files: [{ size: raw.length, text: async () => raw }] } })
    await flush()
    const choice = byLabel(h, '合并方式：summer')
    assert.match(text(h.root), /多个本机视图冲突，只能跳过或另存/)
    assert.match(text(h.root), /仅 ID 相同 · 本机目标「Winter」.*仅名称相同 · 本机目标「Summer」/)
    assert.match(text(h.root), /全部跳过，没有需要写入的视图/)
    assert.equal(choice.props.value, 'skip')
    assert.equal(button(h, '确认合并视图').props.disabled, true)
    assert.doesNotMatch(text(choice), /替换/)
    choice.props.onChange({ target: { value: 'copy' } })
    await vue.nextTick()
    assert.match(text(h.root), /另存为「summer（导入 1）」（非默认）.*将分配新 ID/)
    assert.equal(storage.get(key), JSON.stringify(local))
    await click(button(h, '确认合并视图'))
    const result = JSON.parse(storage.get(key))
    assert.deepEqual(result.slice(0, 2), local)
    assert.equal(result[2].name, 'summer（导入 1）')
    assert.equal(result[2].query, 'imported')
    assert.notEqual(result[2].id, 'a')
  } finally { h.unmount(); storage.clear() }
})

test('home import recalculates the whole selection, default and exact results before allowing a write', async () => {
  const key = viewsKey('tangwz')
  const local = [savedView('winter', { name: 'Winter', isDefault: true, query: 'local' }),
    ...Array.from({ length: 6 }, (_, index) => savedView(`other-${index}`))]
  const renamed = savedView('winter', { name: 'Rain', kind: 'posts', author: 'lixq', order: 'oldest',
    month: '2026-02', day: '2026-02-15', query: 'new' })
  const copy = savedView('alias', { name: 'ＷＩＮＴＥＲ', kind: 'moments', query: 'file' })
  const raw = helper.encodeActivityViews('tangwz', [renamed, { ...copy, isDefault: true }, savedView('fresh')])
  storage.set(key, JSON.stringify(local))
  const h = mount(Wall, { ...wallProps(), profileKey: 'tangwz' })
  const confirm = () => button(h, '确认合并视图')
  const choice = name => byLabel(h, `合并方式：${name}`)
  const choose = async (name, value) => {
    choice(name).props.onChange({ target: { value } })
    await vue.nextTick()
  }
  const result = name => {
    const id = choice(name).props['aria-describedby'].split(' ')[1]
    return text(h.nodes().find(n => n.props.id === id))
  }
  try {
    await click(button(h, '导入与合并视图'))
    const input = h.nodes().find(n => n.props.type === 'file')
    await input.props.onChange({ target: { files: [{ size: raw.length, text: async () => raw }] } })
    await vue.nextTick()
    assert.equal(choice(renamed.name).props.value, 'skip')
    assert.equal(choice(copy.name).props.value, 'skip')
    const batchChoice = name => byLabel(h, `批量处理视图：${name}`)
    batchChoice(renamed.name).props.onChange({ target: { checked: true } }); await vue.nextTick()
    h.nodes().find(n => n.tag === 'button' && text(n).includes('所选唯一目标替换')).props.onClick(); await vue.nextTick()
    assert.equal(choice(renamed.name).props.value, 'replace')
    assert.match(text(h.root), /已选 1 \/ 3 项/u)
    assert.match(text(h.root), /合并后本机默认视图为/u)
    assert.match(text(h.root), /8 \/ 8 个名额，还可另存 0 个/)
    await choose(renamed.name, 'replace')
    await choose(copy.name, 'replace')
    assert.match(text(h.root), /预计另存 1 个、替换 2 个、跳过 0 个/)
    assert.match(text(h.root), /多项同时替换本机视图「Winter」/)
    assert.match(result(renamed.name), /替换「Winter」为「Rain」/)
    assert.match(result(copy.name), /替换「Winter」为「ＷＩＮＴＥＲ」/)
    assert.equal(confirm().props.disabled, true)
    await click(confirm())
    await choose(copy.name, 'copy')
    assert.match(text(h.root), /9 \/ 8 个名额，超出 1 个/)
    assert.equal(confirm().props.disabled, true)
    await click(confirm())
    await choose('fresh', 'skip')
    await choose(renamed.name, 'skip')
    assert.match(result(copy.name), /另存为「ＷＩＮＴＥＲ（导入 1）」（非默认）/)
    await choose(renamed.name, 'replace')
    assert.match(result(renamed.name), /替换「Winter」为「Rain」（保留本机默认） · 只看文章 · Lixq · 2026-02 · 2026-02-15 · 最早发布优先 · 搜索「new」/)
    assert.match(result(copy.name), /另存为「ＷＩＮＴＥＲ」（非默认） · 只看动态 · 全部作者 · 全部月份 · 不限日期 · 最新发布优先 · 搜索「file」/)
    assert.match(text(h.root), /合并后本机默认视图为「Rain」/)
    assert.equal(confirm().props.disabled, false)
    assert.equal(storage.get(key), JSON.stringify(local))
    await click(confirm())
    assert.deepEqual(JSON.parse(storage.get(key)), [{ ...renamed, isDefault: true }, ...local.slice(1), copy])
    assert.equal(h.nodes().find(n => n.props.type === 'search').props.value, 'local')
    assert.equal(select(h, 0).props.value, 'all')
  } finally { h.unmount(); storage.clear() }
})

test('Block79 batch view actions undo only the latest draft change without touching storage', async () => {
  const key = viewsKey('tangwz')
  const local = [savedView('winter', { name: 'Winter', isDefault: true, query: 'local' })]
  const incoming = [savedView('winter', { name: 'Winter', kind: 'posts', query: 'imported' }), savedView('fresh', { name: 'Fresh' })]
  const raw = helper.encodeActivityViews('tangwz', incoming)
  storage.set(key, JSON.stringify(local))
  const h = mount(Wall, { ...wallProps(), profileKey: 'tangwz' })
  try {
    await click(button(h, '导入与合并视图'))
    const input = h.nodes().find(n => n.tag === 'input' && n.props.type === 'file')
    await input.props.onChange({ target: { files: [{ size: raw.length, text: async () => raw }] } })
    await flush()
    const checkbox = name => byLabel(h, `批量处理视图：${name}`)
    checkbox('Winter').props.onChange({ target: { checked: true } }); await vue.nextTick()
    await click(button(h, '所选全部另存'))
    assert.equal(byLabel(h, '合并方式：Winter').props.value, 'copy')
    assert.ok(button(h, '撤销最近批量操作'))
    assert.equal(storage.get(key), JSON.stringify(local), 'batch editing is draft-only')

    await click(button(h, '所选全部另存'))
    assert.ok(button(h, '撤销最近批量操作'), 'a no-op batch keeps the useful undo entry')
    const undoButton = button(h, '撤销最近批量操作')
    undoButton.props.onClick()
    await vue.nextTick()
    assert.equal(byLabel(h, '合并方式：Winter').props.value, 'skip')
    assert.equal(byLabel(h, '合并方式：Fresh').props.value, 'copy')
    assert.equal(button(h, '撤销最近批量操作').props.disabled, true)
    assert.equal(storage.get(key), JSON.stringify(local), 'undo performs no localStorage write')

    checkbox('Winter').props.onChange({ target: { checked: true } }); await vue.nextTick()
    await click(button(h, '所选全部另存'))
    await click(button(h, '所选全部跳过'))
    assert.ok(button(h, '撤销最近批量操作'))
    byLabel(h, '合并方式：Winter').props.onChange({ target: { value: 'copy' } }); await vue.nextTick()
    assert.equal(button(h, '撤销最近批量操作').props.disabled, true, 'a per-row action invalidates the draft undo')
    assert.equal(storage.get(key), JSON.stringify(local))
  } finally { h.unmount(); storage.clear() }
})

test('Block81 Home batch-history filters only redacted decision summaries and leave full rollback available', async () => {
  homeClipboard.length = 0
  homeClipboardWrite = async value => { homeClipboard.push(value) }
  const key = viewsKey('tangwz')
  const local = [savedView('winter', { name: 'Winter', isDefault: true })]
  const incoming = [savedView('winter', { name: 'Winter' }), savedView('fresh', { name: 'Fresh' })]
  const raw = helper.encodeActivityViews('tangwz', incoming)
  storage.set(key, JSON.stringify(local))
  const h = mount(Wall, { ...wallProps(), profileKey: 'tangwz' })
  try {
    await click(button(h, '导入与合并视图'))
    await h.nodes().find(n => n.tag === 'input' && n.props.type === 'file').props.onChange({ target: { files: [{ size: raw.length, text: async () => raw }] } })
    await flush()
    await click(button(h, '选择全部导入项'))
    await click(button(h, '所选全部另存'))
    await click(button(h, '清空批量选择'))
    await click(button(h, '选择全部导入项'))
    await click(button(h, '所选全部跳过'))
    await click(button(h, '清空批量选择'))
    const details = h.nodes().find(n => n.tag === 'details' && text(n).includes('本次批量决定历史'))
    details.props.onToggle({ currentTarget: { open: true } }); await vue.nextTick()
    const query = h.nodes().find(n => n.tag === 'input' && n.props.type === 'search' && n.props['aria-label'] === '查找批量历史摘要')
    assert.ok(query)
    query.props.onInput({ target: { value: '跳过' } }); await vue.nextTick()
    assert.match(text(h.root), /匹配 2 \/ 6 次/u)
    assert.match(text(h.root), /活动 2、已撤销 0、已失效 0/u)
    assert.match(text(h.root), /覆盖项重复合计/u)
    const historyExport = h.nodes().find(n => n.tag === 'a' && n.props.download === 'tangwz-home-batch-decisions.json')
    assert.ok(historyExport)
    const preflight = h.nodes().find(n => n.tag === 'span' && text(n).includes('导出预览：'))
    const plannedRaw = decodeURIComponent(historyExport.props.href.split(',')[1])
    const planned = JSON.parse(plannedRaw)
    assert.match(text(preflight), new RegExp(`显示 ${planned.displayed} / 保留 ${planned.retained} 次 .*${plannedRaw.length} 字符（上限 12000）`, 'u'))
    const exportedHistory = JSON.parse(decodeURIComponent(historyExport.props.href.split(',')[1]))
    assert.equal(exportedHistory.retained, 6)
    assert.equal(exportedHistory.displayed, 2)
    assert.equal(exportedHistory.statistics.displayed, 2)
    assert.equal(exportedHistory.statistics.retained, 6)
    assert.equal(JSON.stringify(exportedHistory).includes('Winter'), false, 'history exports stay redacted')
    assert.match(text(h.root), /回退仍包含被筛选隐藏的后续活动批次/u)
    await click(button(h, '生成计数分享预览'))
    const countArea = () => h.nodes().find(n => n.tag === 'textarea' && n.props['aria-label'] === '当前批量历史计数分享 JSON')
    const countPayload = countArea().props.value
    assert.equal(JSON.parse(countPayload).format, 'tangwz-batch-count-summary')
    assert.equal(JSON.stringify(JSON.parse(countPayload)).includes('跳过'), false, 'count share omits the active history query')
    assert.equal(countArea().props.readonly, '')
    const staleCountCopy = button(h, '复制计数摘要').props.onClick
    query.props.onInput({ target: { value: 'Winter' } }); await vue.nextTick()
    assert.equal(countArea(), undefined, 'changing the history filter clears the old count share')
    await staleCountCopy(); await vue.nextTick()
    assert.deepEqual(homeClipboard, [], 'a stale share never accesses the clipboard')
    assert.doesNotMatch(text(h.root), /已确认复制当前计数摘要/u, 'the invalidated preview cannot report an old copy')
    assert.match(text(h.root), /匹配 0 \/ 6 次/u)
    const presetName = h.nodes().find(n => n.tag === 'input' && n.props['aria-label'] === '历史筛选预设名称')
    const detailInput = label => h.nodes().find(n => n.tag === 'input' && n.props['aria-label'] === label)
    const detailSelect = label => h.nodes().find(n => n.tag === 'select' && n.props['aria-label'] === label)
    detailInput('历史最低改变项数').props.onInput({ target: { value: '9' } }); await vue.nextTick()
    assert.match(text(h.root), /匹配 0 \/ 6 次；当前显示 0 条 \/ 保留 6 条/u, 'invalid numeric filters preserve retained count')
    detailInput('历史最低改变项数').props.onInput({ target: { value: '0' } }); await vue.nextTick()
    detailInput('历史最低改变项数').props.onInput({ target: { value: '2' } }); await vue.nextTick()
    detailInput('历史最低阻止项数').props.onInput({ target: { value: '0' } }); await vue.nextTick()
    detailSelect('历史转移前').props.onChange({ target: { value: '原状态' } }); await vue.nextTick()
    detailSelect('历史转移后').props.onChange({ target: { value: 'select-all' } }); await vue.nextTick()
    presetName.props.onInput({ target: { value: '仅看冬天' } }); await vue.nextTick()
    h.nodes().find(n => n.tag === 'button' && text(n) === '保存当前历史筛选').props.onClick(); await vue.nextTick()
    assert.match(text(h.root), /历史筛选预设 · 1 \/ 3/u)
    h.nodes().find(n => n.tag === 'input' && n.props['aria-label'] === '更新预设时替换全部八项筛选').props.onChange({ target: { checked: true } }); await vue.nextTick()
    const updatePreview = h.nodes().find(n => n.tag === 'button' && text(n).includes('预览更新筛选「仅看冬天」'))
    await click(updatePreview)
    assert.ok(h.nodes().some(n => text(n).includes('更新预设只会更新预设') || text(n).includes('确认只更新预设')))
    const staleUpdate = h.nodes().find(n => n.tag === 'button' && text(n) === '确认更新筛选预设').props.onClick
    query.props.onInput({ target: { value: 'changed after preview' } }); await vue.nextTick()
    await staleUpdate(); await vue.nextTick()
    assert.match(text(h.root), /匹配 0 \/ 6 次/u, 'stale preset update cannot apply')
    query.props.onInput({ target: { value: '' } }); await vue.nextTick()
    assert.match(text(h.root), /匹配 2 \/ 6 次/u, 'the transition detail filter still limits display to the two select-all decisions')
    await click(button(h, '重置历史筛选'))
    await click(button(h, '生成计数分享预览'))
    const currentCount = h.nodes().find(n => n.tag === 'textarea' && n.props['aria-label'] === '当前批量历史计数分享 JSON').props.value
    await button(h, '复制计数摘要').props.onClick(); await vue.nextTick()
    assert.deepEqual(homeClipboard, [currentCount], 'an explicit successful copy sends only the visible aggregate envelope')
    assert.match(text(h.root), /浏览器已确认复制当前计数摘要/u)
    let releaseClipboard
    homeClipboardWrite = () => new Promise(resolve => { releaseClipboard = resolve })
    await click(button(h, '生成计数分享预览'))
    const stalePendingCopy = button(h, '复制计数摘要').props.onClick
    const pendingCopy = stalePendingCopy()
    assert.equal(homeClipboard.length, 1, 'the delayed stub has not added a completed clipboard value')
    await click(button(h, '重置历史筛选'))
    await click(button(h, '生成计数分享预览'))
    const newCount = h.nodes().find(n => n.tag === 'textarea' && n.props['aria-label'] === '当前批量历史计数分享 JSON').props.value
    assert.equal(button(h, '复制计数摘要').props.disabled, false, 'invalidation releases the old busy state immediately')
    assert.match(text(h.root), /预览仅含当前筛选的计数/u, 'the replacement preview does not inherit an old success')
    homeClipboardWrite = async value => { homeClipboard.push(value) }
    await stalePendingCopy(); await vue.nextTick()
    assert.equal(homeClipboard.length, 1, 'an old callback cannot copy the new preview even when its count bytes match')
    let releaseNewClipboard
    homeClipboardWrite = value => new Promise(resolve => { releaseNewClipboard = () => { homeClipboard.push(value); resolve() } })
    const newPendingCopy = button(h, '复制计数摘要').props.onClick()
    await vue.nextTick()
    assert.ok(button(h, '正在复制…').props.disabled)
    releaseClipboard()
    await pendingCopy; await vue.nextTick()
    assert.equal(h.nodes().find(n => n.tag === 'textarea' && n.props['aria-label'] === '当前批量历史计数分享 JSON').props.value, newCount)
    assert.doesNotMatch(text(h.root), /浏览器已确认复制/u, 'late success cannot claim the replacement preview was copied')
    assert.ok(button(h, '正在复制…').props.disabled, 'the old finally block cannot clear a newer pending copy')
    releaseNewClipboard()
    await newPendingCopy; await vue.nextTick()
    homeClipboardWrite = async value => { homeClipboard.push(value) }
    assert.deepEqual(homeClipboard, [currentCount, newCount])
    assert.match(text(h.root), /浏览器已确认复制当前计数摘要/u)
    detailInput('历史最低改变项数').props.onInput({ target: { value: '2' } }); await vue.nextTick()
    detailSelect('历史转移前').props.onChange({ target: { value: '原状态' } }); await vue.nextTick()
    detailSelect('历史转移后').props.onChange({ target: { value: 'select-all' } }); await vue.nextTick()
    assert.match(text(h.root), /匹配 2 \/ 6 次/u, 'restore the intended detail filters after the share-invalidation resets')
    presetName.props.onInput({ target: { value: '已更新筛选' } }); await vue.nextTick()
    await click(h.nodes().find(n => n.tag === 'button' && text(n).includes('预览更新筛选「仅看冬天」')))
    assert.match(text(h.root), /最低改变 2、最低阻止 0、转移前 原状态、转移后 select-all/u)
    await click(h.nodes().find(n => n.tag === 'button' && text(n) === '确认更新筛选预设'))
    assert.match(text(h.root), /匹配 2 \/ 6 次/u, 'confirm updates the preset but does not apply it')
    await click(button(h, '重置历史筛选'))
    assert.match(text(h.root), /匹配 6 \/ 6 次/u)
    await click(button(h, '应用筛选「已更新筛选」'))
    assert.match(text(h.root), /匹配 2 \/ 6 次/u, 'applying the updated preset restores its transition details')
    assert.equal(detailInput('历史最低改变项数').props.value, 2)
    assert.equal(detailSelect('历史转移后').props.value, 'select-all')
    const action = h.nodes().find(n => n.tag === 'select' && n.props['aria-label'] === '历史批量动作')
    action.props.onChange({ target: { value: 'select-all' } }); await vue.nextTick()
    assert.match(text(h.root), /匹配 2 \/ 6 次/u)
    detailInput('历史最低改变项数').props.onInput({ target: { value: '2' } }); await vue.nextTick()
    detailInput('历史最低阻止项数').props.onInput({ target: { value: '1' } }); await vue.nextTick()
    detailSelect('历史转移前').props.onChange({ target: { value: '原状态' } }); await vue.nextTick()
    detailSelect('历史转移后').props.onChange({ target: { value: 'select-all' } }); await vue.nextTick()
    presetName.props.onInput({ target: { value: '分享细分' } }); await vue.nextTick()
    await click(button(h, '保存当前历史筛选'))
    await click(button(h, '分享筛选「分享细分」'))
    const shared = h.nodes().find(n => n.tag === 'textarea' && n.props['aria-label'] === '历史筛选分享数据')
    const sharedValue = shared.props.value
    assert.equal(JSON.parse(sharedValue).version, 2)
    assert.deepEqual(JSON.parse(sharedValue).filter, { query: '', action: 'select-all', state: 'all', blocked: 'all',
      minChanged: 2, minBlocked: 1, from: '原状态', to: 'select-all' })
    const incoming = h.nodes().find(n => n.tag === 'textarea' && n.props['aria-label'] === '历史筛选分享数据输入')
    incoming.props.onInput({ target: { value: sharedValue } }); await vue.nextTick()
    await click(button(h, '预览分享筛选'))
    assert.match(text(h.root), /分享 v2 八项：.*最低改变 2.*最低阻止 1.*转移前 原状态.*转移后 select-all/u)
    presetName.props.onInput({ target: { value: '收到细分' } }); await vue.nextTick()
    await click(button(h, '确认接收为本地预设'))
    detailInput('历史最低改变项数').props.onInput({ target: { value: '0' } }); await vue.nextTick()
    detailInput('历史最低阻止项数').props.onInput({ target: { value: '0' } }); await vue.nextTick()
    detailSelect('历史转移前').props.onChange({ target: { value: 'all' } }); await vue.nextTick()
    detailSelect('历史转移后').props.onChange({ target: { value: 'all' } }); await vue.nextTick()
    await click(button(h, '应用筛选「收到细分」'))
    assert.equal(detailInput('历史最低改变项数').props.value, 2)
    assert.equal(detailInput('历史最低阻止项数').props.value, 1)
    assert.equal(detailSelect('历史转移前').props.value, '原状态')
    assert.equal(detailSelect('历史转移后').props.value, 'select-all')
    await click(button(h, '移除筛选「分享细分」'))
    detailInput('历史最低改变项数').props.onInput({ target: { value: '2' } }); await vue.nextTick()
    detailInput('历史最低阻止项数').props.onInput({ target: { value: '1' } }); await vue.nextTick()
    detailSelect('历史转移前').props.onChange({ target: { value: 'skip' } }); await vue.nextTick()
    detailSelect('历史转移后').props.onChange({ target: { value: 'copy' } }); await vue.nextTick()
    const legacy = batchHistory.encodeLocalBatchFilter({ query: 'legacy', action: 'all', state: 'all', blocked: 'all' })
    incoming.props.onInput({ target: { value: legacy } }); await vue.nextTick()
    await click(button(h, '预览分享筛选'))
    assert.match(text(h.root), /分享 v1 八项：.*最低改变 0.*最低阻止 0.*转移前 all.*转移后 all/u)
    presetName.props.onInput({ target: { value: '旧版分享' } }); await vue.nextTick()
    await click(button(h, '确认接收为本地预设'))
    await click(button(h, '应用筛选「旧版分享」'))
    assert.equal(detailInput('历史最低改变项数').props.value, 0, 'v1 application resets stale details')
    assert.equal(detailInput('历史最低阻止项数').props.value, 0)
    assert.equal(detailSelect('历史转移前').props.value, 'all')
    assert.equal(detailSelect('历史转移后').props.value, 'all')
    const receiveTarget = h.nodes().find(n => n.tag === 'select' && n.props['aria-label'] === '历史筛选接收方式')
    receiveTarget.props.onChange({ target: { value: 0 } }); await vue.nextTick()
    const replacementRaw = batchHistory.encodeLocalBatchFilter({ query: 'incoming replacement', action: 'all', state: 'all', blocked: 'all' })
    incoming.props.onInput({ target: { value: replacementRaw } }); await vue.nextTick()
    await click(button(h, '预览分享筛选'))
    assert.match(text(h.root), /本地目标「已更新筛选」当前/u)
    assert.match(text(h.root), /分享 v1 八项：关键词「incoming replacement」/u)
    await click(button(h, '确认替换「已更新筛选」'))
    assert.match(text(h.root), /历史筛选预设 · 3 \/ 3/u, 'replacement works at capacity without appending')
    assert.ok(button(h, '应用筛选「已更新筛选」'), 'replacement preserves the local name and position')
    assert.equal(h.nodes().find(n => n.tag === 'input' && n.props['aria-label'] === '查找批量历史摘要').props.value, 'legacy',
      'receiving a replacement does not apply it to the active filter')
    h.nodes().find(n => n.tag === 'button' && text(n).includes('重置历史筛选')).props.onClick(); await vue.nextTick()
    assert.match(text(h.root), /匹配 6 \/ 6 次/u)
    const rollbacks = h.nodes().filter(n => n.tag === 'button' && text(n).startsWith('预览回退此批及后续批次'))
    assert.equal(rollbacks.length, 6)
    rollbacks[0].props.onClick(); await vue.nextTick()
    assert.match(text(h.root), /回退会覆盖 6 次后续批量决定/u)
    assert.equal(storage.get(key), JSON.stringify(local))
  } finally { h.unmount(); storage.clear() }
})

test('Block80 an older Home bulk decision previews and rolls back its full suffix as a draft only', async () => {
  const key = viewsKey('tangwz')
  const local = [savedView('winter', { name: 'Winter', isDefault: true })]
  const incoming = [savedView('winter', { name: 'Winter', kind: 'posts' }), savedView('fresh', { name: 'Fresh' })]
  const raw = helper.encodeActivityViews('tangwz', incoming)
  storage.set(key, JSON.stringify(local))
  const h = mount(Wall, { ...wallProps(), profileKey: 'tangwz' })
  try {
    await click(button(h, '导入与合并视图'))
    await h.nodes().find(n => n.tag === 'input' && n.props.type === 'file').props.onChange({ target: { files: [{ size: raw.length, text: async () => raw }] } })
    await flush()
    await click(button(h, '选择全部导入项'))
    await click(button(h, '所选唯一目标替换'))
    assert.match(text(h.root), /1 项因目标不唯一或重复占用/u)
    await click(button(h, '所选全部跳过'))
    await click(button(h, '选择全部导入项'))
    const history = h.nodes().find(n => n.tag === 'details' && text(n).includes('本次批量决定历史'))
    history.props.onToggle({ currentTarget: { open: true } }); await vue.nextTick()
    const rollbackButtons = () => h.nodes().filter(n => n.tag === 'button' && text(n).startsWith('预览回退此批及后续批次'))
    assert.equal(rollbackButtons().length, 3)
    rollbackButtons()[0].props.onClick(); await vue.nextTick()
    assert.match(text(h.root), /回退会覆盖 3 次后续批量决定/u)
    assert.match(text(h.root), /回退后的整份计划/u)
    const confirmation = button(h, '确认回退草案').props.onClick
    await click(button(h, '取消回退预览'))
    await confirmation(); await vue.nextTick()
    assert.equal(h.nodes().find(n => n.tag === 'select' && n.props['aria-label'] === '合并方式：Winter').props.value, 'skip', 'cancelled callbacks cannot alter current row decisions')
    assert.equal(h.nodes().find(n => n.tag === 'select' && n.props['aria-label'] === '合并方式：Fresh').props.value, 'skip')
    assert.match(text(h.root), /已选 2 \/ 2 项/u, 'cancellation leaves current selection intact')
    rollbackButtons()[0].props.onClick(); await vue.nextTick()
    const current = button(h, '确认回退草案').props.onClick
    await current(); await vue.nextTick()
    assert.equal(h.nodes().find(n => n.tag === 'select' && n.props['aria-label'] === '合并方式：Winter').props.value, 'skip')
    assert.equal(h.nodes().find(n => n.tag === 'select' && n.props['aria-label'] === '合并方式：Fresh').props.value, 'copy')
    assert.match(text(h.root), /已选 0 \/ 2 项/u, 'the first snapshot restores its original empty selection')
    assert.equal(storage.get(key), JSON.stringify(local), 'multi-step rollback is draft-only')
  } finally { h.unmount(); storage.clear() }
})

test('cancelled home file reads cannot replace a newer preview or introduce a default', async () => {
  storage.clear()
  const h = mount(Wall, { ...wallProps(), profileKey: 'lixq' })
  try {
    await click(button(h, '导入与合并视图'))
    const readFile = text => h.nodes().find(n => n.props.type === 'file').props.onChange({ target: { files: [{ size: 200, text }] } })
    const deferred = Promise.withResolvers()
    const oldRead = readFile(() => deferred.promise)
    await vue.nextTick()
    await click(button(h, '取消本次导入'))
    await readFile(async () => helper.encodeActivityViews('lixq', [savedView('new', { isDefault: true })]))
    deferred.resolve(helper.encodeActivityViews('lixq', [savedView('old')]))
    await oldRead
    await vue.nextTick()
    assert.ok(byLabel(h, '合并方式：new'))
    assert.equal(byLabel(h, '合并方式：old'), undefined)
    assert.match(text(h.root), /合并后仍未设置本机默认视图/)
    assert.equal(storage.size, 0)
    await click(button(h, '确认合并视图'))
    assert.deepEqual(JSON.parse(storage.get(viewsKey('lixq'))), [savedView('new')])
    assert.equal(storage.has(viewsKey('tangwz')), false)
  } finally { h.unmount(); storage.clear() }
})

test('Block73 defaults are exclusive, profile-specific, removable and never auto-written on restore', async () => {
  const key = viewsKey('tangwz')
  const other = JSON.stringify([savedView('other', { kind: 'posts', isDefault: true })])
  storage.set(key, JSON.stringify([savedView('first'), savedView('second', { kind: 'moments' })]))
  storage.set(viewsKey('lixq'), other)
  const defaults = () => JSON.parse(storage.get(key)).filter(row => row.isDefault).map(row => row.name)
  const h = mount(Wall, { ...wallProps(), profileKey: 'tangwz' })
  try {
    await click(byLabel(h, '设为默认视图：first'))
    assert.deepEqual(defaults(), ['first'])
    await click(byLabel(h, '设为默认视图：second'))
    assert.deepEqual(defaults(), ['second'])
    assert.equal(links(h).length, 3, 'changing the default does not change the current filters')
    h.props.profileKey = 'lixq'; await vue.nextTick()
    assert.deepEqual(links(h), ['/blog/feb', '/blog/jan'])
    assert.equal(button(h, 'second'), undefined)
    h.props.profileKey = 'tangwz'; await vue.nextTick()
    assert.deepEqual(links(h), ['/love'])
    assert.match(text(h.root), /已恢复本机默认视图「second」/)
    await click(byLabel(h, '取消默认视图：second'))
    assert.deepEqual(defaults(), [])
    await click(byLabel(h, '设为默认视图：first'))
    await click(byLabel(h, '删除视图：first'))
    assert.deepEqual(defaults(), [])
    assert.equal(storage.get(viewsKey('lixq')), other)
  } finally { h.unmount(); storage.clear() }
})

test('Block73 shared filters win over defaults, survive staggered responses and never broaden empty results', async () => {
  const key = viewsKey('tangwz')
  const local = JSON.stringify([savedView('posts', { kind: 'posts', isDefault: true })])
  storage.set(key, local)
  const shared = savedView('hidden', { kind: 'moments', author: 'lixq', order: 'oldest', month: '2026-01', day: '2026-01-15', query: 'walking' })
  const h = mount(Wall, { profileKey: 'tangwz', posts: [], moments: [], postsStatus: 'loading', viewHash: shareHash(shared) })
  try {
    assert.match(text(h.root), /已从分享链接恢复筛选/)
    assert.equal(select(h, 1).props.value, 'lixq')
    assert.ok(select(h, 1).options.some(option => option.props.value === 'lixq'))
    h.props.posts = [post('feb', 2)]; h.props.postsStatus = 'ready'; await vue.nextTick()
    assert.deepEqual(links(h), [])
    assert.equal(select(h, 2).props.value, 'oldest')
    assert.equal(h.nodes().find(n => n.props.type === 'month').props.value, '2026-01')
    assert.match(text(h.root), /移除发布日：2026-01-15/)
    h.props.moments = [moment(1, 1), moment(2, 2)]; await vue.nextTick()
    assert.deepEqual(links(h), ['/love'])
    await click(button(h, '清除搜索、筛选与排序'))
    h.props.moments = [moment(3, 2)]; await vue.nextTick()
    assert.deepEqual(links(h), ['/blog/feb', '/love'])
    h.props.viewHash = '#wall-v1=invalid'; await vue.nextTick()
    assert.match(text(h.root), /分享链接无效，已忽略。已恢复本机默认视图/)
    assert.deepEqual(links(h), ['/blog/feb'])
    h.props.viewHash = shareHash(savedView('all')); await vue.nextTick()
    assert.equal(links(h).length, 2)
    h.props.profileKey = 'lixq'; h.props.viewHash = ''; await vue.nextTick()
    assert.doesNotMatch(text(h.root), /已从分享链接|已恢复本机默认/)
    assert.equal(storage.get(key), local)
    assert.equal(storage.size, 1)
  } finally { h.unmount(); storage.clear() }
})

test('Block73 view sharing previews only controls and ignores a stale clipboard completion on another link', async () => {
  const records = [savedView('first', { query: '中文 %20 + 🐈' }), savedView('second', { kind: 'moments' })]
  const pending = Promise.withResolvers(), copies = []
  const ShareWall = component('src/components/HomeActivityWall.vue', {
    vue, '@/lib/home-activity-wall': helper, '@/lib/local-batch-history': batchHistory, '@/composables/useSiteConfig': profile,
    '@/utils': { safeStorage: { get: () => JSON.stringify(records), set: forbidden('write on share') } },
  }, { window: { location: { origin: 'https://example.test' } }, navigator: { clipboard: {
    writeText(url) { copies.push(url); return copies.length === 1 ? pending.promise : Promise.reject(Error('denied')) },
  } } })
  const h = mount(ShareWall, { ...wallProps(), profileKey: 'tangwz' })
  const input = () => h.nodes().find(n => n.tag === 'input' && Object.hasOwn(n.props, 'readonly'))
  try {
    await click(byLabel(h, '分享视图：first'))
    assert.match(text(h.root), /接收方能看到搜索文字「中文 %20 \+ 🐈」/)
    assert.equal(input().props.value, `https://example.test/tangwz${shareHash(records[0])}`)
    assert.deepEqual(copies, [])
    const firstCopy = button(h, '复制链接').props.onClick
    firstCopy(); firstCopy(); await vue.nextTick()
    assert.deepEqual(copies, [input().props.value])
    await click(byLabel(h, '分享视图：second'))
    assert.equal(input().props.value, `https://example.test/tangwz${shareHash(records[1])}`)
    await click(button(h, '复制链接')); await flush()
    assert.equal(copies[1], input().props.value)
    pending.resolve(); await flush()
    assert.match(text(h.root), /请从上方地址手动复制/)
    assert.doesNotMatch(text(h.root), /已复制视图链接/)
    await click(byLabel(h, '分享视图：second'))
    assert.equal(input(), undefined)
  } finally { pending.resolve(); h.unmount() }
})

test('Block77 resolution records can be searched and filtered without reading or changing activity payloads', async () => {
  storage.clear()
  const now = Date.now()
  const key = helper.resolutionRecordKey('tangwz')
  const records = [
    { at: now - 1_000, name: 'Autumn set', action: 'copy', conflict: 'name', result: 'Autumn set（导入 1）' },
    { at: now - 8 * 86_400_000, name: 'Winter set', action: 'replace', conflict: 'both', result: 'Winter set' },
  ]
  storage.set(key, JSON.stringify({ version: 1, profile: 'tangwz', records }))
  const h = mount(Wall, { ...wallProps(), profileKey: 'tangwz' })
  try {
    assert.match(text(h.root), /最近冲突解决记录（2 \/ 16）/)
    const search = h.nodes().find(n => n.tag === 'input' && n.props.placeholder === '名称、日期、动作或冲突类型')
    search.props.onInput({ target: { value: 'autumn' } }); await vue.nextTick()
    assert.match(text(h.root), /匹配 1 \/ 2 条/)
    assert.match(text(h.root), /Autumn set/)
    assert.doesNotMatch(text(h.root), /Winter set/)
    search.props.onInput({ target: { value: 'winter' } }); await vue.nextTick()
    assert.match(text(h.root), /匹配 1 \/ 2 条/)
    const actionFilter = h.nodes().find(n => n.tag === 'select' && text(n.parent).includes('处理动作'))
    actionFilter.props.onChange({ target: { value: 'copy' } }); await vue.nextTick()
    assert.match(text(h.root), /匹配 0 \/ 2 条/)
    search.props.onInput({ target: { value: '' } }); await vue.nextTick()
    actionFilter.props.onChange({ target: { value: 'replace' } }); await vue.nextTick()
    assert.match(text(h.root), /匹配 1 \/ 2 条/)
    const period = h.nodes().find(n => n.tag === 'select' && text(n.parent).includes('时间范围'))
    period.props.onChange({ target: { value: '7d' } }); await vue.nextTick()
    assert.match(text(h.root), /匹配 0 \/ 2 条/)
    assert.equal(storage.get(key), JSON.stringify({ version: 1, profile: 'tangwz', records }), 'search is read-only')
    h.props.profileKey = 'lixq'; await vue.nextTick()
    assert.doesNotMatch(text(h.root), /Autumn set|Winter set/)
    assert.equal(storage.get(key), JSON.stringify({ version: 1, profile: 'tangwz', records }), 'profile switch does not migrate records')
  } finally { h.unmount(); storage.clear() }
})

test('Block73 default writes re-read competing changes and disclose unavailable storage', async () => {
  const key = viewsKey('tangwz')
  storage.set(key, JSON.stringify([savedView('old')]))
  const h = mount(Wall, { ...wallProps(), profileKey: 'tangwz' })
  try {
    const newer = JSON.stringify([savedView('new')])
    storage.set(key, newer)
    await click(byLabel(h, '设为默认视图：old'))
    assert.equal(storage.get(key), newer)
    assert.match(text(h.root), /其他页面已更新视图/)
    assert.ok(byLabel(h, '设为默认视图：new'))
  } finally { h.unmount(); storage.clear() }
  const TemporaryWall = component('src/components/HomeActivityWall.vue', {
    vue, '@/lib/home-activity-wall': helper, '@/lib/local-batch-history': batchHistory, '@/composables/useSiteConfig': profile,
    '@/utils': { safeStorage: { get: () => JSON.stringify([savedView('local')]), set: () => false } },
  })
  const denied = mount(TemporaryWall, { ...wallProps(), profileKey: 'tangwz' })
  try {
    await click(byLabel(denied, '设为默认视图：local'))
    assert.match(text(denied.root), /仅在当前活动墙打开期间有效/)
    assert.doesNotMatch(text(denied.root), /下次打开活动墙将使用默认/)
  } finally { denied.unmount() }
})

test('real wall type cards, native controls, month index and month-grouped results cross-filter together', async () => {
  const h = mount(Wall, { ...wallProps(), profileKey: 'tangwz' })
  try {
    assert.deepEqual(links(h), ['/blog/feb', '/blog/jan', '/love'])
    assert.deepEqual(h.nodes().filter(n => n.props.class === 'activity-month-heading').map(text), ['2026-02 发布片段', '2026-01 发布片段'])
    button(h, '只看动态').props.onClick()
    await vue.nextTick()
    assert.equal(select(h, 0).props.value, 'moments')
    assert.deepEqual(links(h), ['/love'])
    assert.equal(text(button(h, '2026-02')), '2026-02 · 匹配 0 条')
    assert.equal(text(button(h, '2026-01')), '2026-01 · 匹配 1 条')
    button(h, '2026-02').props.onClick()
    await vue.nextTick()
    assert.deepEqual(links(h), [])
    assert.equal(h.nodes().find(n => n.props.type === 'month').props.value, '2026-02')
    assert.match(text(h.root), /没有符合当前筛选/)
    assert.equal(button(h, '2026-02').props['aria-pressed'], true)
    assert.equal(button(h, '2026-01').props['aria-pressed'], false)
    assert.equal(text(button(h, '2026-01')), '2026-01 · 匹配 1 条', 'other month remains reachable after an empty selection')
    button(h, '2026-01').props.onClick()
    await vue.nextTick()
    assert.deepEqual(links(h), ['/love'])
    select(h, 0).props.onChange({ target: { value: 'posts' } })
    await vue.nextTick()
    assert.equal(button(h, '只看文章').props['aria-pressed'], true)
    assert.deepEqual(links(h), ['/blog/jan'])
    for (const control of h.nodes().filter(n => n.props['aria-controls'])) {
      assert.ok(h.nodes().some(n => n.props.id === control.props['aria-controls']))
    }
  } finally { h.unmount() }
})

test('month matching respects author and text, keeps empty selections, and clears stale indexes on supplied data changes', async () => {
  const h = mount(Wall, { ...wallProps(), profileKey: 'tangwz' })
  try {
    select(h, 1).props.onChange({ target: { value: 'tangwz' } })
    await vue.nextTick()
    assert.equal(text(button(h, '2026-01')), '2026-01 · 匹配 0 条')
    h.nodes().find(n => n.props.type === 'search').props.onInput({ target: { value: 'unmatched' } })
    await vue.nextTick()
    assert.equal(text(button(h, '2026-02')), '2026-02 · 匹配 0 条')
    button(h, '2026-01').props.onClick()
    await vue.nextTick()
    assert.equal(h.nodes().find(n => n.props.type === 'search').props.value, 'unmatched')
    assert.equal(select(h, 1).props.value, 'tangwz')
    button(h, '清除搜索').props.onClick()
    await vue.nextTick()
    assert.deepEqual(links(h), ['/blog/feb', '/blog/jan', '/love'])
    button(h, '2026-02').props.onClick()
    await vue.nextTick()
    h.props.posts = [post('march', 3)]
    h.props.moments = []
    await vue.nextTick()
    assert.equal(button(h, '2026-02'), undefined)
    assert.equal(button(h, '全部月份').props['aria-pressed'], true)
    assert.deepEqual(links(h), ['/blog/march'])
  } finally { h.unmount() }
})

test('month group order follows publication sorting and separate explorers keep independent controls and result IDs', async () => {
  const Pair = { render: () => vue.h('div', [vue.h(Wall, { ...wallProps(), profileKey: 'tangwz' }), vue.h(Wall, { ...wallProps(), profileKey: 'lixq' })]) }
  const h = mount(Pair)
  try {
    const walls = h.nodes().filter(n => n.props.class === 'activity-wall')
    const groups = root => walk(root).filter(n => n.props.class === 'activity-month-heading').map(text)
    const first = { nodes: () => walk(walls[0]) }
    const second = { nodes: () => walk(walls[1]) }
    select(first, 2).props.onChange({ target: { value: 'oldest' } })
    await vue.nextTick()
    assert.deepEqual(groups(walls[0]), ['2026-01 发布片段', '2026-02 发布片段'])
    assert.deepEqual(groups(walls[1]), ['2026-02 发布片段', '2026-01 发布片段'])
    assert.notEqual(button(first, '只看动态').props['aria-controls'], button(second, '只看动态').props['aria-controls'])
    button(first, '只看动态').props.onClick()
    await vue.nextTick()
    assert.deepEqual(links(first), ['/love'])
    assert.equal(button(second, '全部片段').props['aria-pressed'], true)
    assert.equal(links(second).length, 3)
  } finally { h.unmount() }
})

function homeHarness() {
  const requests = [], imports = []
  const minimal = vue.ref(false)
  const route = vue.reactive({ meta: { profile: 'tangwz' }, hash: '' })
  const passthrough = { inheritAttrs: false, setup: (_, { slots }) => () => slots.default?.() }
  const deps = {
    vue: { ...vue, Transition: passthrough }, 'vue-router': { useRoute: () => route },
    '@/composables/useSiteConfig': { ...profile, resolveProfile: key => ({ ...profile.resolveProfile(key), sites: [{ name: 'Blog' }, { name: 'Love' }, { name: 'Todos' }] }) },
    '@/composables/useMinimal': { useMinimal: () => ({ minimal, toggle: () => { minimal.value = !minimal.value } }) },
    '@/lib/home-appearance': appearance,
    '@/lib/api': { fetchPosts: (limit, offset, signal) => {
      requests.push({ limit, offset, signal })
      return Promise.resolve({ posts: [post('loaded', 2)] })
    } },
  }
  for (const name of ['DevicePanel', 'HeroCard', 'HomeGreeting', 'PageFooter', 'SiteList', 'TimePanel']) {
    deps[`@/components/${name}.vue`] = { default: { render: () => vue.h('div', { 'data-stub': name }) } }
  }
  deps['@/components/ProfileScope.vue'] = { default: passthrough }
  deps['@/components/HomeTimeline.vue'] = { get default() { imports.push('timeline'); return { props: ['viewHash'], render: p => vue.h('div', { 'data-view-hash': p.viewHash ?? '' }, 'timeline') } } }
  deps['@/components/HomeOptionalTools.vue'] = { get default() { imports.push('tools'); return { render: () => vue.h('div', 'optional') } } }
  const h = mount(component('src/views/HomeView.vue', deps))
  return { ...h, requests, imports, minimal, route }
}

test('real Home section directory navigates to all four headings without loading optional code or issuing more requests', async () => {
  const h = homeHarness()
  try {
    await flush()
    const directory = h.nodes().find(n => n.props['aria-label'] === '本页内容导航')
    const items = walk(directory).filter(n => n.tag === 'a')
    assert.equal(items.length, 4)
    assert.match(text(directory), /最近写下.*公开片段.*可选工具.*两人空间/)
    for (const link of items) {
      const target = h.nodes().find(n => `#${n.props.id}` === link.props.href)
      assert.ok(target, 'each directory link resolves inside this home instance')
      let prevented = false
      link.props.onClick({ button: 0, preventDefault() { prevented = true } })
      assert.equal(prevented, true)
      const heading = walk(target).find(n => n.tag === 'h2')
      assert.equal(heading.focused.preventScroll, true)
      assert.equal(heading.scrolled.block, 'start')
      assert.equal(heading.scrolled.behavior, 'auto', 'navigation adds no motion')
    }
    assert.deepEqual(h.imports, [])
    assert.deepEqual(h.requests.map(r => [r.limit, r.offset]), [[3, 0]])
    assert.match(text(directory), /进入后解锁/)
    assert.equal(h.nodes().some(n => n.props['data-stub'] === 'HeroCard'), true)
    assert.equal(h.nodes().filter(n => n.props.class === 'col-side' || n.props.class === 'col-main').length, 2)
    for (const flags of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      items[0].props.onClick({ button: 0, ...flags, preventDefault: forbidden('modified navigation interception') })
    }
    h.minimal.value = true
    await vue.nextTick()
    assert.equal(h.nodes().some(n => n.props['aria-label'] === '本页内容导航'), false)
    assert.deepEqual(h.imports, [])
  } finally { h.unmount() }
})

test('Block73 shared Home link points to the timeline, preserves its hash, and only reads moments after explicit consent', async () => {
  const hash = shareHash(savedView('shared', { kind: 'moments', query: '猫 %20 + 🐈' }))
  const h = homeHarness()
  try {
    h.route.hash = hash
    await flush()
    assert.deepEqual(h.requests.map(item => item.limit), [3])
    assert.equal(h.imports.includes('timeline'), false)
    assert.match(text(h.root), /此链接包含活动墙视图/)
    assert.match(text(h.root), /点击「加载公开动态」后查看分享的筛选/)
    const jump = button(h, '前往最近的片段')
    assert.ok(jump)
    jump.props.onClick({ button: 0, preventDefault() {} })
    const heading = h.nodes().find(n => n.tag === 'h2' && text(n) === '最近的片段')
    assert.equal(heading.focused.preventScroll, true)
    assert.equal(heading.scrolled.block, 'start')
    assert.equal(h.requests.length, 1)
    await click(button(h, '加载公开动态'))
    await flush()
    assert.equal(h.requests.length, 1, 'sharing does not add public-moment requests')
    assert.equal(h.imports.filter(item => item === 'timeline').length, 1)
    assert.equal(h.nodes().find(n => n.props['data-view-hash'])?.props['data-view-hash'], hash)
    assert.deepEqual(h.requests.map(item => item.limit), [3])
  } finally { h.unmount() }
})

test('directory does not bypass explicit timeline and optional-tool loading gates', async () => {
  const h = homeHarness()
  try {
    await flush()
    button(h, '加载公开动态').props.onClick()
    await flush()
    assert.ok(h.imports.includes('timeline'))
    assert.equal(h.imports.includes('tools'), false)
    button(h, '打开可选工具').props.onClick()
    await flush()
    assert.ok(h.imports.includes('tools'))
    assert.equal(h.requests.length, 1)
  } finally { h.unmount() }
})

test('actual timeline + wall render no updates before attempt, one bounded anonymous page after attempt, and no requests on cross-filter', async () => {
  const calls = []
  const Timeline = component('src/components/HomeTimeline.vue', {
    vue, '@/components/HomeActivityWall.vue': { default: Wall },
    '@/utils': { fetchJson: (url, timeout, options) => {
      const pending = Promise.withResolvers()
      calls.push({ url, timeout, options, ...pending })
      return pending.promise
    } },
  })
  const h = mount(Timeline, { profileKey: 'tangwz', active: true, posts: [post('feb', 2)], postsStatus: 'ready', attempt: 0 })
  try {
    assert.equal(calls.length, 0)
    h.props.attempt = 1
    await vue.nextTick()
    assert.equal(calls.length, 1)
    assert.equal(calls[0].url, '/api/couple/moments?limit=2')
    assert.equal(calls[0].options.credentials, 'omit')
    assert.equal(calls[0].options.headers, undefined)
    calls[0].resolve({ moments: [moment(1, 1), moment(2, 2), moment(3, 3)] })
    await flush()
    assert.equal(h.nodes().filter(n => n.tag === 'article').length, 3)
    button(h, '只看动态').props.onClick()
    await vue.nextTick()
    button(h, '2026-01').props.onClick()
    await vue.nextTick()
    assert.deepEqual(links(h), ['/love'])
    assert.equal(calls.length, 1)
    assert.equal(button(h, '2026-03'), undefined, 'out-of-bound update is not indexed')
    h.props.active = false
    await vue.nextTick()
    assert.equal(calls[0].options.signal.aborted, false, 'completed request does not need cancellation')
    assert.equal(h.nodes().some(n => n.props.class === 'activity-wall'), false)
    h.props.active = true
    await vue.nextTick()
    assert.equal(calls.length, 1, 'restoring active does not auto-load')
  } finally { h.unmount() }
})

test('new organization compiles with narrow-screen layouts and retains equal columns and lazy boundaries', () => {
  for (const path of ['src/views/HomeView.vue', 'src/components/HomeActivityWall.vue']) {
    const { descriptor } = parse(read(path))
    const style = compileStyle({ source: descriptor.styles[0].content, filename: path, id: 'block68', scoped: true })
    assert.deepEqual(style.errors, [])
    assert.match(style.code, /@media \(max-width: 540px\)/)
    assert.match(style.code, /:focus-visible/)
  }
  const home = read('src/views/HomeView.vue')
  assert.match(home, /grid-template-columns: minmax\(340px, 460px\) minmax\(340px, 460px\)/)
  assert.match(home, /column-gap: 96px/)
  assert.match(home, /await import\('@\/components\/HomeTimeline.vue'\)/)
  assert.match(home, /await import\('@\/components\/HomeOptionalTools.vue'\)/)
  assert.doesNotMatch(home, /\/api\/(?:nest|couple\/trips|couple\/places)/)
})
