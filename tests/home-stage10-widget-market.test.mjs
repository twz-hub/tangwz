import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, compileStyle, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const { descriptor, errors } = parse(read('src/components/HomeWidgetMarket.vue'))
assert.deepEqual(errors, [])
const id = 'data-v-widget-market'
const transpile = text => ts.transpileModule(text, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const helperCode = transpile(read('src/lib/home-widget-market.ts'))
const componentCode = transpile(compileScript(descriptor, { id, inlineTemplate: true }).content)
const defaults = ['music', 'podcast', 'countdown']
const key = profile => `tangwz:home-widgets:${profile}`

function fixture() {
  const values = new Map()
  const reads = []
  const writes = []
  let denied = false
  let quotaExceeded = false
  const window = {
    get localStorage() {
      if (denied) throw new Error('Storage not available')
      return {
        getItem(name) { reads.push(name); return values.get(name) ?? null },
        setItem(name, value) {
          if (quotaExceeded) throw new Error('Storage full')
          writes.push(name)
          values.set(name, value)
        },
      }
    },
  }
  function evaluate(code, require) {
    const module = { exports: {} }
    vm.runInNewContext(code, { module, exports: module.exports, window, require })
    return module.exports
  }
  const helper = evaluate(helperCode, name => assert.fail(`Unexpected helper dependency: ${name}`))
  const component = evaluate(componentCode, name => {
    if (name === 'vue') return vue
    if (name === '@/lib/home-widget-market') return helper
    assert.fail(`Unexpected component dependency: ${name}`)
  }).default
  return {
    ...helper, component, values, reads, writes,
    deny(value) { denied = value },
    setQuotaExceeded(value) { quotaExceeded = value },
  }
}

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
const text = item => item.tag === 'comment' ? '' : item.text + item.children.map(text).join('')

// Exercise the compiled template, emitted events and reactive props with Vue's renderer and a controlled host.
function mount(f, initialProfile = 'tangwz') {
  const profileKey = vue.ref(initialProfile)
  const enabled = vue.shallowRef(f.loadHomeWidgetPreferences(initialProfile))
  const updates = []
  const root = node('root')
  const app = renderer.createApp({ render: () => vue.h(f.component, {
    profileKey: profileKey.value,
    enabled: enabled.value,
    'onUpdate:enabled': value => { updates.push([...value]); enabled.value = value },
  }) })
  app.mount(root)
  const nodes = () => descendants(root)
  const buttons = () => nodes().filter(item => item.tag === 'button')
  return {
    nodes, buttons, updates,
    async switchProfile(profile) {
      profileKey.value = profile
      enabled.value = f.loadHomeWidgetPreferences(profile)
      await vue.nextTick()
    },
    async click(index) {
      buttons()[index].props.onClick()
      await vue.nextTick()
    },
    message: () => text(nodes().find(item => item.props.role === 'status')),
    unmount: () => app.unmount(),
  }
}

const pressed = h => h.buttons().slice(0, 3).map(button => button.props['aria-pressed'])

test('preference storage is read-only at initialization, canonical and scoped to the two profiles', () => {
  const f = fixture()
  for (const profile of ['tangwz', 'lixq', 'unknown']) assert.deepEqual([...f.loadHomeWidgetPreferences(profile)], defaults)
  assert.deepEqual(f.reads, [key('tangwz'), key('lixq')])
  assert.deepEqual(f.writes, [])
  assert.equal(f.saveHomeWidgetPreferences('unknown', ['music']), false)
  assert.equal(f.saveHomeWidgetPreferences('tangwz', ['countdown', 'music']), true)
  assert.equal(f.values.get(key('tangwz')), '["music","countdown"]')
  assert.deepEqual([...f.loadHomeWidgetPreferences('tangwz')], ['music', 'countdown'])
  assert.deepEqual([...f.loadHomeWidgetPreferences('lixq')], defaults)
  assert.equal(f.saveHomeWidgetPreferences('lixq', []), true)
  assert.deepEqual([...f.loadHomeWidgetPreferences('lixq')], [])
  assert.deepEqual(f.writes, [key('tangwz'), key('lixq')])
})

test('malformed, over-bound, duplicate or unknown selections fall back without storage repair or invalid writes', () => {
  const f = fixture()
  for (const raw of ['not json', 'null', '{}', '"music"', '[null]', '["web"]', '["music","music"]',
    '["music","podcast","countdown","fourth"]', ' '.repeat(126) + '[]' + ' ']) {
    f.values.set(key('tangwz'), raw)
    assert.deepEqual([...f.loadHomeWidgetPreferences('tangwz')], defaults, raw)
  }
  f.values.set(key('tangwz'), ' '.repeat(126) + '[]')
  assert.deepEqual([...f.loadHomeWidgetPreferences('tangwz')], [])
  for (const invalid of [null, ['web'], ['music', 'music'], ['music', 'podcast', 'countdown', 'fourth']]) {
    assert.equal(f.saveHomeWidgetPreferences('tangwz', invalid), false)
  }
  f.deny(true)
  assert.deepEqual([...f.loadHomeWidgetPreferences('tangwz')], defaults)
  assert.equal(f.saveHomeWidgetPreferences('tangwz', []), false)
  assert.deepEqual(f.writes, [])
})

test('compiled catalog toggles tools, keeps empty selections, initializes on profile change and resets only the active profile', async () => {
  const f = fixture()
  const h = mount(f)
  try {
    assert.deepEqual(pressed(h), [true, true, true])
    assert.deepEqual(f.writes, [])
    for (const index of [0, 1, 2]) await h.click(index)
    assert.deepEqual(h.updates, [['podcast', 'countdown'], ['countdown'], []])
    assert.deepEqual(pressed(h), [false, false, false])
    assert.equal(f.values.get(key('tangwz')), '[]')
    await h.switchProfile('lixq')
    assert.deepEqual(pressed(h), [true, true, true])
    assert.equal(f.values.has(key('lixq')), false)
    await h.click(1)
    assert.deepEqual(pressed(h), [true, false, true])
    await h.switchProfile('tangwz')
    assert.deepEqual(pressed(h), [false, false, false])
    await h.click(3)
    assert.deepEqual(pressed(h), [true, true, true])
    assert.match(h.message(), /已恢复默认显示/)
    assert.deepEqual([...f.loadHomeWidgetPreferences('tangwz')], defaults)
    assert.deepEqual([...f.loadHomeWidgetPreferences('lixq')], ['music', 'countdown'])
    await h.switchProfile('lixq')
    assert.equal(h.message(), '')
  } finally { h.unmount() }
})

test('failed writes still update the active page, announce the limitation and leave the previous saved selection intact', async () => {
  const f = fixture()
  assert.equal(f.saveHomeWidgetPreferences('tangwz', ['music']), true)
  f.setQuotaExceeded(true)
  const h = mount(f)
  try {
    assert.deepEqual(pressed(h), [true, false, false])
    await h.click(0)
    assert.deepEqual(pressed(h), [false, false, false])
    assert.deepEqual(h.updates, [[]])
    assert.match(h.message(), /仅对当前页面有效/)
    await h.click(3)
    assert.deepEqual(pressed(h), [true, true, true])
    assert.match(h.message(), /仅对当前页面有效/)
    assert.deepEqual([...f.loadHomeWidgetPreferences('tangwz')], ['music'])
    f.setQuotaExceeded(false)
    await h.click(2)
    assert.equal(h.message(), '')
    assert.deepEqual([...f.loadHomeWidgetPreferences('tangwz')], ['music', 'podcast'])
  } finally { h.unmount() }
})

test('compiled catalog has labelled native controls, a focus ring and 44px targets without media elements', async () => {
  const h = mount(fixture())
  try {
    const items = h.nodes()
    assert.equal(items.find(item => item.tag === 'section').props['aria-labelledby'], items.find(item => item.tag === 'h2').props.id)
    const buttons = h.buttons()
    assert.equal(buttons.length, 4)
    assert.ok(buttons.every(button => button.props.type === 'button'))
    for (const button of buttons.slice(0, 3)) {
      assert.ok(items.some(item => item.tag === 'p' && item.props.id === button.props['aria-describedby']))
      assert.match(button.props['aria-label'], /显示/)
      assert.match(text(button), /已显示/)
    }
    const name = buttons[0].props['aria-label']
    await h.click(0)
    assert.equal(h.buttons()[0].props['aria-label'], name)
    assert.match(text(h.buttons()[0]), /已隐藏/)
    assert.ok(items.every(item => !['a', 'audio', 'video', 'iframe', 'script', 'embed', 'object'].includes(item.tag)))
  } finally { h.unmount() }
  const style = compileStyle({ source: descriptor.styles[0].content, filename: 'HomeWidgetMarket.vue', id, scoped: true })
  assert.deepEqual(style.errors, [])
  assert.match(style.code, /button\[data-v-widget-market\]\s*\{[^}]*min-width:\s*44px;[^}]*min-height:\s*44px;/)
  assert.match(style.code, /button\[data-v-widget-market\]:focus-visible\s*\{[^}]*outline:/)
})
