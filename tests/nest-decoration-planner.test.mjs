import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as planner from '../src/nest/decoration-planner.ts'
import * as growth from '../src/nest/room-growth.ts'
import * as editor from '../src/nest/furniture-editor.ts'

const modelSource = readFileSync(new URL('../src/nest/decoration-planner.ts', import.meta.url), 'utf8')
const filename = new URL('../src/components/NestDecorationPlanner.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor, errors } = parse(source, { filename: filename.pathname })
assert.deepEqual(errors, [])
const script = compileScript(descriptor, { id: 'planner-test' })
const compiled = ts.transpileModule(script.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

class TestMouseEvent extends Event {
  constructor(type = 'click', trusted = false) {
    super(type)
    if (trusted) Object.defineProperty(this, 'isTrusted', { value: true })
  }
}
const click = () => new TestMouseEvent('click', true)
const all = () => growth.ROOM_GROWTH_INTERACTIONS.reduce(growth.recordRoomGrowthInteraction, growth.createRoomGrowthState())

function panel(extra = {}) {
  const props = vue.reactive({ state: all(), selectedLayout: 'original', theme: 'none', disabled: false, visible: true, ...extra })
  const events = []
  const module = { exports: {} }
  const imports = {
    vue: { ...vue, useId: () => 'planner-test' },
    '@/nest/decoration-planner': planner,
    '@/nest/furniture-editor': editor,
  }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, MouseEvent: TestMouseEvent,
    require(name) { assert.ok(Object.hasOwn(imports, name), name); return imports[name] },
  })
  const result = module.exports.default.setup(props, { expose() {}, emit: (...args) => events.push(args) })
  return { props, result, events }
}

function key(key, extra = {}) {
  return { key, isComposing: false, keyCode: 0, stopped: false, prevented: false,
    stopPropagation() { this.stopped = true }, preventDefault() { this.prevented = true }, ...extra }
}

test('planner derives only existing catalog/layout/theme state and never owns a second selection', () => {
  const state = { ...all(), selected: ['wall-sprig', 'woven-banner'] }
  const plan = planner.decorationLayoutPlan(state, 'airy')
  assert.equal(plan.layout.id, 'airy')
  assert.deepEqual(plan.placed.map(item => item.id), ['wall-sprig', 'woven-banner'])
  assert.deepEqual(plan.items.map(item => item.id), growth.ROOM_GROWTH_DECORATIONS.map(item => item.id))
  assert.equal(planner.decorationLayoutPlan(state, '__proto__').layout.id, 'original')
  assert.equal(planner.decorationLayoutCommitId('original', 'airy'), 'airy')
  assert.equal(planner.decorationLayoutCommitId('airy', 'airy'), null)
  assert.equal(planner.decorationLayoutCommitId('original', '__proto__'), null)
  assert.equal(planner.decorationLayoutCommitId('original', 'airy', true), null)
  assert.equal(planner.decorationThemeLabel('none'), '无装饰')
  assert.equal(planner.decorationThemeLabel('spring'), '春日')
  assert.equal(planner.decorationThemeLabel('winter'), '冬日')
})

test('planner toggle delegates live unlock guard and does not alter parent state', () => {
  const state = { ...all(), selected: [] }
  assert.equal(planner.decorationPlanToggleId(state, 'wall-sprig'), 'wall-sprig')
  assert.equal(planner.decorationPlanToggleId({ ...growth.createRoomGrowthState(), selected: ['wall-sprig'] }, 'wall-sprig'), null)
  assert.equal(planner.decorationPlanToggleId(state, 'wall-sprig', true), null)
  assert.deepEqual(state.selected, [])
})

test('component accepts trusted preview, emits existing ids, and keeps parent state authoritative', async () => {
  const control = panel()
  for (const value of ['__proto__', {}, null, 'airy\0']) control.result.selectPreview(click(), value)
  assert.equal(control.result.previewLayout.value, null)
  control.result.selectPreview(new TestMouseEvent(), 'airy')
  assert.equal(control.result.previewLayout.value, null)
  control.result.selectPreview(click(), 'airy')
  assert.equal(control.result.previewLayout.value, 'airy')
  assert.equal(control.result.preview.value.layout.id, 'airy')
  control.result.applyPreview(click())
  assert.deepEqual(control.events, [['select-layout', 'airy']])
  assert.equal(control.result.previewLayout.value, null)
  assert.equal(control.props.selectedLayout, 'original')

  control.result.toggleDecoration(click(), 'wall-sprig')
  assert.deepEqual(control.events, [['select-layout', 'airy'], ['toggle-decoration', 'wall-sprig']])
  control.props.state = { ...growth.createRoomGrowthState(), interactions: ['cat'], selected: [] }
  control.result.toggleDecoration(click(), 'wall-sprig')
  assert.equal(control.events.length, 2, 'locked live state wins over stale panel intent')

  control.result.selectPreview(click(), 'compact')
  control.props.disabled = true
  await vue.nextTick()
  assert.equal(control.result.previewLayout.value, null)
  control.result.selectPreview(click(), 'airy')
  control.result.applyPreview(click())
  assert.equal(control.events.length, 2)
  control.props.disabled = false
  control.props.visible = false
  await vue.nextTick()
  control.result.selectPreview(click(), 'airy')
  assert.equal(control.result.previewLayout.value, null)
})

test('component keyboard guard isolates room movement while preserving native Tab/Escape and IME safety', () => {
  const control = panel()
  for (const name of ['Tab', 'Escape']) {
    const event = key(name)
    control.result.guardKeyboard(event)
    assert.equal(event.stopped, false)
    assert.equal(event.prevented, false)
  }
  for (const name of ['Enter', ' ', 'ArrowDown', 'w']) {
    const event = key(name)
    control.result.guardKeyboard(event)
    assert.equal(event.stopped, true)
    assert.equal(event.prevented, false)
  }
  for (const event of [key('Enter', { isComposing: true }), key(' ', { keyCode: 229 })]) {
    control.result.guardKeyboard(event)
    assert.equal(event.stopped, true)
    assert.equal(event.prevented, true)
  }
  control.result.composing.value = true
  control.result.selectPreview(click(), 'airy')
  assert.equal(control.result.previewLayout.value, null)
})

test('template and model stay static, visit-local and resource-free', () => {
  const template = compileTemplate({ source: descriptor.template.content, filename: filename.pathname, id: 'planner-test', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(template.errors, [])
  assert.match(source, /不购买、不上传、不新增保存/)
  assert.match(source, /关闭或离开后预演清空/)
  assert.match(source, /aria-pressed/)
  assert.match(source, /@compositionstart\.stop/)
  assert.match(source, /watch\(\(\) => \[props\.state, props\.selectedLayout, props\.theme, props\.disabled, props\.visible\], clearPreview\)/)
  assert.match(source, /onBeforeUnmount\(clearPreview\)/)
  assert.match(descriptor.styles[0].content, /min-width: 44px; min-height: 44px/)
  assert.doesNotMatch(source + modelSource, /localStorage|sessionStorage|indexedDB|fetch\s*\(|sendBeacon|telemetry|three|setTimeout|setInterval|requestAnimationFrame|new\s+Image/)
  assert.doesNotMatch(descriptor.template.content, /v-html|contenteditable|<(?:input|textarea|form|dialog|Teleport)\b/)
})
