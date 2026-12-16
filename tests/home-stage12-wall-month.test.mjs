import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const transpile = source => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
function evaluate(code, imports = {}) {
  const module = { exports: {} }
  vm.runInNewContext(code, {
    module, exports: module.exports,
    require(name) {
      assert.ok(Object.hasOwn(imports, name), `Unexpected dependency: ${name}`)
      return imports[name]
    },
  })
  return module.exports
}
const helper = evaluate(transpile(read('src/lib/home-activity-wall.ts')))
const post = (slug, created_at) => ({ slug, author: 'tangwz', title: slug, summary: slug, created_at })
const moment = (id, created_at) => ({ id, author: 'lixq', content: `moment ${id}`, created_at })
const localDate = (year, month, day = 15) => new Date(year, month - 1, day, 12).getTime()

test('month options and filtering stay within valid normalized items and use local publication dates', () => {
  const items = helper.buildHomeActivityWall([
    post('feb', localDate(2026, 2)), post('jan', localDate(2026, 1)), post('feb-2', localDate(2026, 2, 2)),
  ], [moment(1, localDate(2025, 12))])
  assert.deepEqual(Array.from(helper.homeActivityWallMonths(items)), ['2026-02', '2026-01', '2025-12'])
  assert.deepEqual(Array.from(helper.filterHomeActivityWall(items, {
    kind: 'all', author: 'all', month: '2026-02',
  }), item => item.key), ['post:feb', 'post:feb-2'])
  assert.deepEqual(Array.from(helper.filterHomeActivityWall(items, {
    kind: 'all', author: 'all', month: '2026-02', query: 'feb-2',
  }), item => item.key), ['post:feb-2'])
  assert.deepEqual(Array.from(helper.filterHomeActivityWall(items, {
    kind: 'all', author: 'all', month: '2026-13',
  })), [])
  assert.deepEqual(Array.from(helper.homeActivityWallMonths([])), [])
})

test('mixed four- and five-digit years keep month bounds in chronological order', () => {
  const items = helper.buildHomeActivityWall([
    post('future', localDate(10000, 2)), post('earlier', localDate(9999, 12)), post('present', localDate(2026, 1)),
  ], [])
  assert.deepEqual(Array.from(helper.homeActivityWallMonths(items)), ['10000-02', '9999-12', '2026-01'])
  assert.deepEqual(Array.from(helper.filterHomeActivityWall(items, {
    kind: 'all', author: 'all', month: '10000-02',
  }), item => item.key), ['post:future'])
})

test('month helpers omit out-of-range item dates instead of exposing a nonselectable month', () => {
  const invalid = [{ createdAt: 8.64e15 + 1, key: 'outside' }]
  assert.deepEqual(Array.from(helper.homeActivityWallMonths(invalid)), [])
  const valid = localDate(2026, 5)
  const items = [{ createdAt: valid, key: 'valid' }, ...invalid]
  assert.deepEqual(Array.from(helper.homeActivityWallMonths(items)), ['2026-05'])
  assert.deepEqual(Array.from(helper.filterHomeActivityWall(items, { kind: 'all', author: 'all', month: '2026-05' }), item => item.key), ['valid'])
})

test('activity wall exposes an accessible month control and describes its bounded local scope', () => {
  const { descriptor, errors } = parse(read('src/components/HomeActivityWall.vue'))
  assert.deepEqual(errors, [])
  assert.match(descriptor.template.content, /发布时间月份/)
  assert.match(descriptor.template.content, /type="month"/)
  assert.match(descriptor.template.content, /:aria-describedby="`\$\{id\}-month-scope`"/)
  assert.match(descriptor.template.content, /本次已读取片段实际覆盖的月份/)
  assert.match(descriptor.scriptSetup.content, /homeActivityWallMonths/)
  assert.match(descriptor.scriptSetup.content, /month\.value = 'all'/)
})

test('month options follow loaded-item changes without retaining an unavailable month selection', async () => {
  const { descriptor } = parse(read('src/components/HomeActivityWall.vue'))
  const code = transpile(compileScript(descriptor, { id: 'stage12-wall', inlineTemplate: true }).content)
  const batchHistory = evaluate(transpile(read('src/lib/local-batch-history.ts')))
  const component = evaluate(code, {
    vue,
    '@/lib/home-activity-wall': helper,
    '@/lib/local-batch-history': batchHistory,
    '@/composables/useSiteConfig': { resolveProfile: key => ({ name: key }) },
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
  const root = node('root')
  const props = vue.reactive({
    posts: [post('feb', localDate(2026, 2)), post('jan', localDate(2026, 1))],
    moments: [moment(1, localDate(2025, 12))], postsStatus: 'ready', profileKey: 'tangwz',
  })
  const app = renderer.createApp({ render: () => vue.h(component, props) })
  app.component('RouterLink', { props: ['to'], setup: (p, { slots }) => () => vue.h('a', { href: p.to }, slots.default?.()) })
  app.mount(root)
  const nodes = () => [root, ...root.children.flatMap(walk)]
  function walk(item) { return [item, ...item.children.flatMap(walk)] }
  const monthInputs = () => nodes().filter(item => item.tag === 'input' && item.props.type === 'month')
  try {
    const monthInput = () => monthInputs()[0]
    assert.equal(monthInput().props.value, '')
    assert.equal(monthInput().props.min, '2025-12')
    assert.equal(monthInput().props.max, '2026-02')
    monthInput().props.onChange({ target: { value: '2026-03' } })
    assert.equal(monthInput().props.value, '', 'months absent from the loaded subset are rejected')
    monthInput().props.onChange({ target: { value: '2026-02' } })
    await vue.nextTick()
    assert.deepEqual(nodes().filter(item => item.tag === 'a' && item.props.download !== 'tangwz-home-activity.json').map(item => item.props.href), ['/blog/feb'])
    props.posts = [post('jan-only', localDate(2026, 1))]
    props.moments = []
    await vue.nextTick()
    assert.equal(monthInput().props.value, '')
    assert.deepEqual(nodes().filter(item => item.tag === 'a' && item.props.download !== 'tangwz-home-activity.json').map(item => item.props.href), ['/blog/jan-only'])
  } finally { app.unmount() }
})
