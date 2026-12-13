import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as growth from '../src/nest/room-growth.ts'
import * as shop from '../src/nest/decoration-shop.ts'

const all = () => growth.ROOM_GROWTH_INTERACTIONS.reduce(growth.recordRoomGrowthInteraction, growth.createRoomGrowthState())
const filename = new URL('../src/components/NestDecorationShop.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor, errors } = parse(source, { filename: filename.pathname })
assert.deepEqual(errors, [])
const script = compileScript(descriptor, { id: 'shop-test' })
const compiled = ts.transpileModule(script.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const inline = ts.transpileModule(compileScript(descriptor, { id: 'shop-test', inlineTemplate: true }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

// Simulates trusted branches only, not a browser proof of trusted input.
class TestMouseEvent extends Event {
  constructor(type = 'click', { trusted = false, detail = 1 } = {}) {
    super(type)
    this.detail = detail
    if (trusted) Object.defineProperty(this, 'isTrusted', { value: true })
  }
}
const click = () => new TestMouseEvent('click', { trusted: true })
function panel(state = all(), extra = {}, code = compiled) {
  const props = vue.reactive({ state, storageAvailable: true, disabled: false, ...extra })
  const events = [], module = { exports: {} }
  const imports = {
    vue: { ...vue, useId: () => 'shop-test' },
    '@/nest/decoration-shop': shop,
  }
  vm.runInNewContext(code, { module, exports: module.exports, MouseEvent: TestMouseEvent,
    require(name) { assert.ok(Object.hasOwn(imports, name), name); return imports[name] },
  })
  const result = module.exports.default.setup(props, { expose() {}, emit: (...args) => events.push(args) })
  return { props, events, result }
}
function key(key, extra = {}) {
  return { key, isComposing: false, keyCode: 0, stopped: false, prevented: false,
    stopPropagation() { this.stopped = true }, preventDefault() { this.prevented = true }, ...extra }
}
function nodes(tree) {
  return [tree, ...(Array.isArray(tree?.children) ? tree.children.flatMap(nodes) : [])]
}

test('catalog derives exactly the three existing decorations and unique allowlisted progress', () => {
  const state = { version: 1, interactions: ['cat', 'tea', 'cat', 'unknown', { kind: 'art' }], selected: ['wall-sprig', 'woven-banner'] }
  const catalog = shop.decorationShopCatalog(state)
  assert.equal(catalog.count, 2)
  assert.deepEqual(catalog.items.map(({ unlocked, selected, ...item }) => item), growth.ROOM_GROWTH_DECORATIONS)
  assert.deepEqual(catalog.items.map(item => [item.unlocked, item.selected]), [[true, true], [false, false], [false, false]])
  catalog.items[0].title = 'caller-local change'
  assert.equal(growth.ROOM_GROWTH_DECORATIONS[0].title, '一枝墙绿')
})

test('catalog unlock thresholds match room-growth for every progress length; reads never mutate state', () => {
  for (let count = 0; count <= growth.ROOM_GROWTH_INTERACTIONS.length; count++) {
    const state = Object.freeze({ version: 1,
      interactions: Object.freeze(growth.ROOM_GROWTH_INTERACTIONS.slice(0, count)),
      selected: Object.freeze(['wall-sprig', 'keepsake-shelf', 'woven-banner']),
    })
    const snapshot = structuredClone(state)
    assert.deepEqual(shop.decorationShopCatalog(state).items.filter(item => item.unlocked).map(item => item.id), growth.unlockedRoomGrowthIds(state))
    assert.deepEqual(state, snapshot)
  }
})

test('toggle allowlist rejects invalid ids, selected-but-locked ids and disabled state', () => {
  for (const invalid of [undefined, null, '', 1, {}, ['wall-sprig'], '__proto__', 'wall-sprig ', '<img src=x onerror=alert(1)>']) {
    assert.equal(shop.decorationShopToggleId(all(), invalid), null)
  }
  const forged = { ...growth.createRoomGrowthState(), selected: ['wall-sprig'] }
  assert.equal(shop.decorationShopToggleId(forged, 'wall-sprig'), null)
  for (const { id } of growth.ROOM_GROWTH_DECORATIONS) {
    assert.equal(shop.decorationShopToggleId(all(), id), id)
    assert.equal(shop.decorationShopToggleId(all(), id, true), null)
  }
})

test('only trusted click emits unlocked id, including native keyboard click detail zero', () => {
  const { result, events, props } = panel()
  const snapshot = structuredClone(vue.toRaw(props.state))
  for (const event of [undefined, null, {}, { type: 'click', isTrusted: true }, new Event('click'), new TestMouseEvent(), new TestMouseEvent('keydown', { trusted: true })]) {
    result.toggle(event, 'wall-sprig')
  }
  for (const id of [undefined, null, {}, ['wall-sprig'], '__proto__', 'unknown']) result.toggle(click(), id)
  assert.deepEqual(events, [])
  result.toggle(new TestMouseEvent('click', { trusted: true, detail: 0 }), 'wall-sprig')
  result.toggle(click(), 'woven-banner')
  assert.deepEqual(events, [['toggle', 'wall-sprig'], ['toggle', 'woven-banner']])
  assert.deepEqual(vue.toRaw(props.state), snapshot, 'emission never updates selection/progress')
})

test('live parent disable/lock updates defeat stale handlers and preview cannot unlock anything', () => {
  const { result, events, props } = panel()
  result.selectPreview(click(), 'woven-banner')
  assert.equal(result.preview.value.id, 'woven-banner')
  props.state = { ...growth.createRoomGrowthState(), selected: ['woven-banner'] }
  assert.equal(result.preview.value.unlocked, false)
  assert.equal(result.preview.value.selected, false)
  result.toggle(click(), 'woven-banner')
  props.state = all()
  props.disabled = true
  result.toggle(click(), 'woven-banner')
  result.selectPreview(click(), 'wall-sprig')
  assert.equal(result.previewId.value, 'woven-banner')
  assert.deepEqual(events, [])
  props.disabled = false
  result.toggle(click(), 'woven-banner')
  assert.deepEqual(events, [['toggle', 'woven-banner']])
})

test('preview accepts only fixed ids and trusted input; fresh mount has no previous preview', () => {
  const { result, events } = panel(growth.createRoomGrowthState())
  for (const invalid of ['<script>alert(1)</script>', '__proto__', null, {}, ['wall-sprig']]) result.selectPreview(click(), invalid)
  result.selectPreview(new TestMouseEvent(), 'wall-sprig')
  assert.equal(result.previewId.value, null)
  result.selectPreview(click(), 'wall-sprig')
  assert.equal(result.preview.value.unlocked, false, 'locked entries can be read, never equipped')
  assert.deepEqual(events, [])
  assert.equal(panel().result.previewId.value, null, 'parent unmount/remount discards local preview')
})

test('native keyboard behavior survives and IME never toggles or changes preview', () => {
  const { result, events } = panel()
  for (const name of ['Tab', 'Escape', 'Enter', ' ', 'ArrowDown', 'w']) {
    const event = key(name)
    result.guardKeyboard(event)
    assert.equal(event.prevented, false, name)
    assert.equal(event.stopped, !['Tab', 'Escape'].includes(name), name)
  }
  for (const event of [key('Enter', { isComposing: true }), key(' ', { keyCode: 229 })]) {
    result.guardKeyboard(event)
    assert.equal(event.prevented, true)
    assert.equal(event.stopped, true)
  }
  result.composing.value = true
  result.toggle(click(), 'wall-sprig')
  result.selectPreview(click(), 'wall-sprig')
  assert.deepEqual(events, [])
  assert.equal(result.previewId.value, null)
  const escape = key('Escape')
  result.guardKeyboard(escape)
  assert.equal(escape.stopped, true)
  result.composing.value = false
  result.toggle(click(), 'wall-sprig')
  assert.equal(events.length, 1)
})

test('compiled template has real disabled/pressed buttons and reads current parent selection', () => {
  const { result: render, props, events } = panel(growth.createRoomGrowthState(), {}, inline)
  let tree = render({}, [])
  assert.equal(tree.type, 'section')
  assert.equal(tree.props['aria-labelledby'], 'shop-test-title')
  const buttons = () => nodes(render({}, [])).filter(node => node.type === 'button')
  const toggles = () => buttons().filter(node => node.props['data-decoration-toggle'])
  assert.equal(buttons().length, 6)
  assert.ok(toggles().every(button => button.props.disabled && !button.props['aria-pressed']))
  toggles()[0].props.onClick(click())
  assert.deepEqual(events, [])
  props.state = all()
  assert.ok(toggles().every(button => !button.props.disabled && button.props['aria-pressed']))
  toggles()[0].props.onClick(click())
  assert.deepEqual(events, [['toggle', 'wall-sprig']])
  assert.equal(toggles()[0].props['aria-pressed'], true, 'parent, not shop, owns selection')
  tree.props.onCompositionstart(key(''))
  toggles()[0].props.onClick(click())
  tree.props.onCompositionend(key(''))
  toggles()[0].props.onClick(click())
  tree.props.onCompositionstart(key(''))
  tree.props.onFocusout()
  toggles()[0].props.onClick(click())
  assert.equal(events.length, 3)
})

test('catalog is inline, safely rendered, input-isolated and has no persistence/network/geometry', () => {
  const template = compileTemplate({ source: descriptor.template.content, filename: filename.pathname,
    id: 'shop-test', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(template.errors, [])
  const model = readFileSync(new URL('../src/nest/decoration-shop.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(source + model, /localStorage|sessionStorage|indexedDB|fetch\s*\(|sendBeacon|telemetry|three|setTimeout|setInterval|requestAnimationFrame|recordRoomGrowthInteraction|toggleRoomGrowthDecoration/)
  assert.doesNotMatch(descriptor.template.content, /v-html|contenteditable|<(?:input|textarea|form|dialog|Teleport)\b/)
  assert.match(source, /不用购买/)
  assert.match(source, /不上传、不同步/)
  assert.match(source, /仅本页会话保留/)
  assert.match(source, /介绍预览关闭后清空/)
  const css = descriptor.styles[0].content
  assert.match(css, /min-height: 44px/)
  assert.match(css, /min-width: 44px/)
  assert.match(css, /button:focus-visible[^}]+outline:/)
  assert.doesNotMatch(css, /\b(?:animation|transition|transform)\s*:/)
})
