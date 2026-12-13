import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import { renderToString } from '@vue/server-renderer'
import ts from 'typescript'
import * as vue from 'vue'
import * as collection from '../src/nest/cat-collection.ts'
import { NestScene } from '../src/nest/scene.ts'

const { CAT_COLLECTION_CATALOG: catalog, createCatCollectionState: empty,
  recordCatCollectionInteraction: record, catCollectionEntries: entries } = collection
const sceneEvent = (kind, revision = 1) => ({ kind, revision })
const discoveredAll = () => catalog.reduce((state, item, index) => record(state, sceneEvent(item.kind, index + 1)), empty())
const source = readFileSync(new URL('../src/components/NestCatCollection.vue', import.meta.url), 'utf8')
const { descriptor, errors } = parse(source)
assert.deepEqual(errors, [])
const script = compileScript(descriptor, { id: 'cat-collection-test', inlineTemplate: true })
const compiled = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const module = { exports: {} }
vm.runInNewContext(compiled, {
  module, exports: module.exports,
  require(id) {
    if (id === 'vue') return vue
    if (id === '@/nest/cat-collection') return collection
    assert.fail(`Unexpected dependency ${id}`)
  },
})
const Component = module.exports.default

function mount(initial = empty()) {
  const element = (type, text = '') => ({ type, text, props: {}, children: [], parent: null, focus() {} })
  let focused = null
  const renderer = vue.createRenderer({
    createElement: element, createText: text => element('#text', text), createComment: text => element('#comment', text),
    setText(node, text) { node.text = text }, setElementText(node, text) { node.text = text; node.children = [] },
    patchProp(node, key, _previous, value) { node.props[key] = value }, parentNode: node => node.parent,
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    insert(node, parent, anchor = null) {
      if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, node)
      node.parent = parent
    },
    remove(node) { if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = null },
  })
  const state = vue.shallowRef(initial), events = [], root = element('root')
  const app = renderer.createApp({ render: () => vue.h(Component, { state: state.value, onReset: () => events.push('reset') }) })
  app.mount(root)
  const text = (node = root) => node.text + node.children.map(child => text(child)).join('')
  const findAll = (type, node = root) => [...(node.type === type ? [node] : []), ...node.children.flatMap(child => findAll(type, child))]
  const button = label => { const result = findAll('button').find(node => text(node) === label); assert.ok(result, label); return result }
  return { app, root, state, events, text, findAll, button, click(label) { button(label).props.onClick() } }
}

function key(keyName, extra = {}) {
  return { key: keyName, stopped: false, prevented: false, stopPropagation() { this.stopped = true }, preventDefault() { this.prevented = true }, ...extra }
}

test('catalog contains only fixed fictional authored stories mapped to real supported completion IDs', () => {
  assert.deepEqual(catalog.map(({ kind }) => kind), ['cat', 'feed', 'yarn', 'wand', 'curtain', 'plant'])
  assert.equal(new Set(catalog.map(item => item.id)).size, catalog.length)
  assert.ok(catalog.every(item => Object.keys(item).join(',') === 'id,kind,title,hint,note'))
  assert.ok(catalog.every(item => [item.id, item.kind, item.title, item.hint, item.note].every(value => typeof value === 'string' && value.length > 0)))
  assert.ok(catalog.every(item => !/buy|purchase|owned item|实物|购买|商品/.test(item.note)))
  assert.deepEqual(empty(), 0)
  assert.equal(entries(empty()).every(item => item.discovered === false), true)
})

test('only real supported scene interaction completion events discover an entry', () => {
  let state = empty()
  for (const item of catalog) state = record(state, sceneEvent(item.kind))
  assert.deepEqual(entries(state).filter(item => item.discovered).map(item => item.kind), catalog.map(item => item.kind))
  for (const kind of ['tv', 'lamp', 'sofa', 'fire', 'art', 'tea', 'book', 'door', 'gardenLight', 'chime', 'bed', 'swing', 'bench', 'tree', 'birdbath', 'unknown', '__proto__', 'constructor']) {
    assert.equal(record(empty(), sceneEvent(kind)), empty(), kind)
  }
  for (const event of [null, undefined, 1, 'cat', [], {}, { kind: 'cat' }, { revision: 1 }, { kind: 'cat', revision: 0 }, { kind: 'cat', revision: -1 }, { kind: 'cat', revision: 1.5 }, { kind: 'cat', revision: Number.MAX_SAFE_INTEGER + 1 }, { kind: 'cat', revision: '1' }, { kind: 'cat', revision: 1, text: 'private' }]) {
    assert.equal(record(empty(), event), empty())
  }
})

test('real scene emits all six unlock events, but blocked toys, queued actions and book events do not unlock', t => {
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { hidden: false } })
  t.after(() => {
    if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument)
    else delete globalThis.document
  })

  const emitted = []
  let state = empty()
  const scene = Object.assign(Object.create(NestScene.prototype), {
    running: true, view: 'inside', phase: 'inside', reducedMotion: true,
    timeOfDay: { isDay: true }, activity: {}, decor: { pinwheel: { userData: {}, rotation: {} } },
    walk: { isLying: false }, requestRender() {},
    onState(snapshot) {
      emitted.push(snapshot.interaction)
      state = record(state, snapshot.interaction)
    },
  })
  scene.transition = { target: 'inside' }
  scene.activate('cat')
  scene.activate('wand')
  assert.deepEqual(emitted, [])
  assert.equal(state, empty())
  scene.transition = null
  scene.pendingInteraction = null
  scene.activate('book')
  assert.equal(emitted.at(-1).kind, 'book')
  assert.equal(scene.playCatToy('yarn'), false)
  assert.equal(state, empty())
  scene.activate('book')
  for (const { kind } of catalog) scene.activate(kind)
  assert.deepEqual(emitted.slice(2).map(event => event.kind), catalog.map(item => item.kind))
  assert.deepEqual(emitted.slice(2).map(event => event.revision), [3, 4, 5, 6, 7, 8])
  assert.equal(state, discoveredAll())
})

test('valid events deduplicate into canonical bitset state with no revision, count or caller data', () => {
  const initial = empty()
  const first = record(initial, sceneEvent('wand', 99))
  assert.equal(initial, empty())
  assert.notEqual(first, initial)
  assert.equal(record(first, sceneEvent('wand', 100)), first)
  assert.deepEqual(entries(first).filter(item => item.discovered).map(item => item.kind), ['wand'])
  const complete = discoveredAll()
  assert.equal(complete, (1 << catalog.length) - 1)
  assert.deepEqual(Object.keys(complete), [])
  assert.doesNotMatch(JSON.stringify(complete), /wand|cat|revision|private/)
  for (const invalid of [-1, 1.25, NaN, Infinity, '1', null, {}, Number.MAX_SAFE_INTEGER, 1 << 24]) {
    assert.deepEqual(entries(invalid).filter(item => item.discovered), [])
    assert.equal(record(invalid, { kind: 'unknown', revision: 1 }), empty())
  }
})

test('invalid getters are not invoked and prototype-supplied scene event fields are rejected', () => {
  const accessor = Object.defineProperty({}, 'kind', { get() { assert.fail('kind getter must not run') } })
  const revisionAccessor = Object.defineProperty({ kind: 'cat' }, 'revision', { get() { assert.fail('revision getter must not run') } })
  for (const input of [accessor, revisionAccessor, Object.create(sceneEvent('cat'))]) assert.equal(record(empty(), input), empty())
  assert.equal(record(empty(), Object.defineProperty({}, 'kind', { value: 'cat', enumerable: true })), empty())
})

test('compiled accessible panel gives safe empty content and never discovers from viewing', async () => {
  const card = mount()
  try {
    assert.match(card.text(), /麦麦的发现图鉴/)
    assert.match(card.text(), /虚构的小窝故事/)
    assert.match(card.text(), /不是实物或商品/)
    assert.match(card.text(), /本次访问的内存/)
    assert.match(card.text(), /不上传/)
    assert.match(card.text(), /不写入浏览器存储/)
    assert.match(card.text(), /刷新或离开小窝后清空/)
    assert.ok(card.text().includes(`已发现 0 / ${catalog.length} 项`))
    assert.equal(card.findAll('li').length, catalog.length)
    assert.equal(card.button('清空本次图鉴…').props.disabled, true)
    assert.ok(card.findAll('button').every(button => button.props.type === 'button'))
    assert.deepEqual(card.events, [])
    assert.equal(card.state.value, empty())
    card.state.value = discoveredAll()
    await vue.nextTick()
    assert.ok(card.text().includes(`已发现 ${catalog.length} / ${catalog.length} 项`))
    assert.equal(card.findAll('li').filter(node => card.text(node).includes('已发现：')).length, catalog.length)
    assert.deepEqual(card.events, [])
  } finally { card.app.unmount() }
})

test('reset requires explicit confirmation, cancellation preserves state, confirmation emits without mutating props', async () => {
  const initial = discoveredAll(), card = mount(initial)
  try {
    card.click('清空本次图鉴…'); await vue.nextTick()
    assert.match(card.text(), /清空本次图鉴进度/)
    assert.deepEqual(card.events, [])
    card.click('取消'); await vue.nextTick()
    assert.deepEqual(card.events, [])
    card.click('清空本次图鉴…'); await vue.nextTick()
    const confirm = card.button('确定清空本次图鉴').props.onClick
    confirm()
    confirm()
    await vue.nextTick()
    assert.deepEqual(card.events, ['reset'])
    assert.equal(card.state.value, initial)
    assert.equal(entries(card.state.value).filter(item => item.discovered).length, catalog.length)
    card.state.value = empty(); await vue.nextTick()
    assert.equal(card.button('清空本次图鉴…').props.disabled, true)
    assert.doesNotMatch(card.text(), /清空本次图鉴进度/)
  } finally { card.app.unmount() }
})

test('Escape stays with enclosing menu unless the explicit reset prompt is open; IME is isolated', async () => {
  const card = mount(discoveredAll())
  try {
    const section = card.findAll('section')[0]
    const ordinary = key('Escape')
    section.props.onKeydownCapture(ordinary)
    assert.equal(ordinary.stopped, false)
    assert.equal(ordinary.prevented, false)
    card.click('清空本次图鉴…'); await vue.nextTick()
    const escape = key('Escape')
    section.props.onKeydownCapture(escape)
    assert.equal(escape.stopped, true)
    assert.equal(escape.prevented, true)
    assert.deepEqual(card.events, [])
    for (const extra of [{ isComposing: true }, { keyCode: 229 }]) {
      const ime = key('Escape', extra)
      section.props.onKeydownCapture(ime)
      assert.equal(ime.stopped, true)
      assert.equal(ime.prevented, false)
    }
  } finally { card.app.unmount() }
})

test('multiple component instances have unique native accessible IDs and no persistence, storage, or network', async () => {
  const html = await renderToString(vue.createSSRApp({ render: () => vue.h('div', [
    vue.h(Component, { state: empty() }), vue.h(Component, { state: discoveredAll() }),
  ]) }))
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1])
  assert.equal(ids.length, 4)
  assert.equal(new Set(ids).size, ids.length)
  const labels = [...html.matchAll(/aria-(?:labelledby|describedby)="([^"]+)"/g)].map(match => match[1])
  assert.deepEqual(labels.sort(), ids.sort())
  assert.match(source, /useId\(\)/)
  for (const value of [source, readFileSync(new URL('../src/nest/cat-collection.ts', import.meta.url), 'utf8')]) {
    assert.doesNotMatch(value, /localStorage|sessionStorage|indexedDB|fetch\(|sendBeacon|XMLHttpRequest|WebSocket|v-html/)
  }
  assert.match(descriptor.styles[0].content, /min-height: 44px/)
  assert.match(descriptor.styles[0].content, /:focus-visible/)
})
