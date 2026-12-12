import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import { ROOM_FESTIVAL_GUIDE, roomFestivalApplicationChecklist, roomFestivalCommitId, roomFestivalComparison, roomFestivalGuide } from '../src/nest/room-festival-guide.ts'

const filename = new URL('../src/components/NestRoomFestivals.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor, errors } = parse(source, { filename: filename.pathname })
assert.deepEqual(errors, [])
const script = compileScript(descriptor, { id: 'room-festival-guide-test' })
const compiled = ts.transpileModule(script.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

class TestMouseEvent extends Event {
  constructor(type = 'click', trusted = false) {
    super(type)
    if (trusted) Object.defineProperty(this, 'isTrusted', { value: true })
  }
}
const trustedClick = () => new TestMouseEvent('click', true)

function panel(initial = {}) {
  const props = vue.reactive({ selected: 'none', disabled: false, visible: true, ...initial })
  const events = []
  const mounted = []
  const cleanup = []
  const listeners = new Map()
  const document = {
    hidden: false,
    addEventListener(name, callback) { listeners.set(name, callback) },
    removeEventListener(name, callback) { if (listeners.get(name) === callback) listeners.delete(name) },
  }
  const module = { exports: {} }
  const imports = {
    vue: {
      ...vue,
      useId: () => 'festival-test',
      onMounted: callback => mounted.push(callback),
      onBeforeUnmount: callback => cleanup.push(callback),
    },
    '@/nest/room-festival-guide': { ROOM_FESTIVAL_GUIDE, roomFestivalApplicationChecklist, roomFestivalCommitId, roomFestivalComparison, roomFestivalGuide },
  }
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    MouseEvent: TestMouseEvent,
    document,
    require(name) { assert.ok(Object.hasOwn(imports, name), name); return imports[name] },
  })
  const scope = vue.effectScope()
  const result = scope.run(() => module.exports.default.setup(props, {
    expose() {}, emit: (...args) => events.push(args),
  }))
  for (const callback of mounted) callback()
  return {
    props, result, events, mounted, cleanup, listeners, document,
    unmount() { for (const callback of cleanup) callback(); scope.stop() },
  }
}

function key(key, extra = {}) {
  return { key, type: 'keydown', isComposing: false, keyCode: 0, stopped: false, prevented: false,
    stopPropagation() { this.stopped = true }, preventDefault() { this.prevented = true }, ...extra }
}

function preview(component, id) {
  component.result.selectPreview(trustedClick(), id)
}

test('guide provides fixed authored copy for only the existing motifs', () => {
  assert.deepEqual(ROOM_FESTIVAL_GUIDE.map(option => option.id), ['none', 'spring', 'winter'])
  assert.equal(new Set(ROOM_FESTIVAL_GUIDE.map(option => option.inspiration)).size, 3)
  for (const option of ROOM_FESTIVAL_GUIDE) {
    assert.ok(option.label.length && option.motif.length && option.inspiration.length && option.preview.length)
    assert.equal(roomFestivalGuide(option.id), option)
  }
  assert.equal(roomFestivalGuide('summer'), null)
  for (const current of ROOM_FESTIVAL_GUIDE) for (const proposed of ROOM_FESTIVAL_GUIDE) {
    const comparison = roomFestivalComparison(current.id, proposed.id)
    assert.equal(comparison?.current, current)
    assert.equal(comparison?.proposed, proposed)
    assert.equal(comparison?.changed, current.id !== proposed.id)
  }
  assert.equal(roomFestivalComparison('none', 'summer'), null)
  assert.equal(roomFestivalCommitId('none', 'spring'), 'spring')
  assert.equal(roomFestivalCommitId('spring', 'spring'), null)
  assert.equal(roomFestivalCommitId('none', 'winter', true), null)
  assert.equal(roomFestivalCommitId('none', 'invalid'), null)
})

test('read-only application checklist covers visibility, unchanged room contents and explicit conditions', () => {
  const unchanged = ['家具位置与墙饰布局不变', '书架、藏书与阅读内容不变', '猫的装扮、作息与互动状态不变', '真实时钟、庭院时段与室内昼夜不变']
  for (const current of ['none', 'spring', 'winter']) for (const proposed of ['none', 'spring', 'winter']) {
    const checklist = roomFestivalApplicationChecklist(current, proposed)
    assert.ok(checklist)
    assert.equal(checklist.changed, current !== proposed)
    assert.deepEqual(checklist.unchanged, unchanged)
    assert.equal(checklist.conditions.find(condition => condition.id === 'different')?.met, current !== proposed)
    assert.equal(checklist.conditions.find(condition => condition.id === 'confirm')?.met, false,
      'a read-only checklist cannot stand in for the second confirmation')
    assert.equal(checklist.removed.map(option => option.id).join(','), current !== proposed && current !== 'none' ? current : '')
    assert.equal(checklist.shown.map(option => option.id).join(','), current !== proposed && proposed !== 'none' ? proposed : '')
  }
  assert.equal(roomFestivalApplicationChecklist('spring', 'winter', true)?.conditions.find(condition => condition.id === 'enabled')?.met, false)
  assert.equal(roomFestivalApplicationChecklist('spring', 'winter')?.conditions.find(condition => condition.id === 'enabled')?.met, true)
  assert.equal(roomFestivalApplicationChecklist('spring', 'invalid'), null)
  assert.equal(roomFestivalApplicationChecklist('spring', 'winter')?.changed, true)
  assert.equal(roomFestivalApplicationChecklist('spring', 'spring')?.changed, false)
  assert.equal(Object.isFrozen(roomFestivalApplicationChecklist('spring', 'winter')?.removed), true)
  assert.equal(Object.isFrozen(roomFestivalApplicationChecklist('spring', 'winter')?.conditions[0]), true)
})

test('component renders current-to-proposed checklist without changing its parent-controlled selection', () => {
  const component = panel({ selected: 'spring' })
  const initial = component.result.applicationChecklist()
  assert.equal(initial?.changed, false)
  assert.deepEqual(initial?.shown.map(option => option.id), [])
  preview(component, 'winter')
  const proposed = component.result.applicationChecklist()
  assert.equal(proposed?.changed, true)
  assert.deepEqual(proposed?.removed.map(option => option.id), ['spring'])
  assert.deepEqual(proposed?.shown.map(option => option.id), ['winter'])
  assert.deepEqual(component.events, [], 'the effect checklist does not call the parent setter')
  component.unmount()
})

test('same-theme previews cannot apply and prop changes invalidate pending commits synchronously', () => {
  const component = panel()
  preview(component, 'none')
  assert.equal(component.result.canApplyPreview(), false)
  component.result.applyPreview(trustedClick())
  assert.deepEqual(component.events, [], 'an unchanged theme never emits')

  preview(component, 'spring')
  assert.equal(component.result.canApplyPreview(), true)
  component.props.selected = 'winter'
  assert.equal(component.result.previewId.value, null, 'selection changes clear preview before another event can apply it')
  component.result.applyPreview(trustedClick())
  assert.deepEqual(component.events, [])

  preview(component, 'spring')
  assert.equal(component.result.canApplyPreview(), true, 'a new preview uses the latest parent selection')
  component.result.applyPreview(trustedClick())
  assert.deepEqual(component.events, [['select', 'spring']])
  preview(component, 'winter')
  component.unmount()
  assert.equal(component.result.canApplyPreview(), false)
  component.result.applyPreview(trustedClick())
  assert.deepEqual(component.events, [['select', 'spring']], 'unmounted panels cannot apply stale state')
})

test('setup previews copy but emits only when a trusted click explicitly applies it', () => {
  const component = panel()
  assert.equal(component.result.previewId.value, null)
  assert.equal(component.result.displayedGuide().inspiration, ROOM_FESTIVAL_GUIDE[0].inspiration)

  component.result.selectPreview(new TestMouseEvent('click', false), 'spring')
  assert.equal(component.result.previewId.value, null, 'untrusted clicks are ignored')
  preview(component, 'spring')
  assert.equal(component.result.previewId.value, 'spring')
  assert.equal(component.result.displayedGuide().inspiration, ROOM_FESTIVAL_GUIDE[1].inspiration)
  assert.equal(component.result.displayedGuide().preview, ROOM_FESTIVAL_GUIDE[1].preview)
  assert.deepEqual(component.events, [], 'selection remains parent-controlled before apply')
  assert.equal(roomFestivalCommitId(component.props.selected, component.result.previewId.value), 'spring')

  component.result.applyPreview(new TestMouseEvent('click', false))
  assert.deepEqual(component.events, [])
  component.result.applyPreview(trustedClick())
  assert.deepEqual(component.events, [['select', 'spring']])
  assert.equal(component.result.previewId.value, null)
  component.props.selected = 'spring'
  assert.equal(component.result.displayedGuide().id, 'spring')
  component.unmount()
})

test('cancel and parent state changes clear preview without applying selection', async () => {
  const component = panel()
  preview(component, 'winter')
  component.result.cancelPreview(new TestMouseEvent('click', false))
  assert.equal(component.result.previewId.value, 'winter')
  component.result.cancelPreview(trustedClick())
  assert.equal(component.result.previewId.value, null)

  preview(component, 'spring')
  component.props.selected = 'winter'
  await vue.nextTick()
  assert.equal(component.result.previewId.value, null)
  preview(component, 'spring')
  component.props.disabled = true
  await vue.nextTick()
  assert.equal(component.result.previewId.value, null)
  assert.equal(component.result.trustedClick(trustedClick()), false)
  component.props.disabled = false
  component.result.selectPreview(trustedClick(), 'spring')
  component.props.visible = false
  await vue.nextTick()
  assert.equal(component.result.previewId.value, null)
  assert.equal(component.result.trustedClick(trustedClick()), false)
  assert.deepEqual(component.events, [])
  component.unmount()
})

test('document hiding clears preview and rejects future hidden-document clicks', async () => {
  const component = panel()
  preview(component, 'spring')
  assert.ok(component.listeners.has('visibilitychange'))
  component.document.hidden = true
  component.listeners.get('visibilitychange')()
  assert.equal(component.result.previewId.value, null)
  preview(component, 'winter')
  assert.equal(component.result.previewId.value, null)
  component.document.hidden = false
  component.result.selectPreview(trustedClick(), 'winter')
  assert.equal(component.result.previewId.value, 'winter')
  component.unmount()
  assert.equal(component.listeners.size, 0)
  assert.equal(component.result.previewId.value, null)
})

test('Escape reaches parent without a preview, cancels local preview, guards IME and preserves native select keys', () => {
  const component = panel()
  let event = key('Escape')
  component.result.guardKeyboard(event)
  assert.equal(event.stopped, false)
  assert.equal(event.prevented, false)

  preview(component, 'spring')
  event = key('Escape')
  component.result.guardKeyboard(event)
  assert.equal(event.stopped, true)
  assert.equal(event.prevented, true)
  assert.equal(component.result.previewId.value, null)
  const keyup = key('Escape', { type: 'keyup' })
  component.result.guardKeyboard(keyup)
  assert.equal(keyup.stopped, true, 'paired keyup stays with the local cancellation')

  event = key('ArrowDown', { target: { closest: selector => selector === 'select' } })
  component.result.guardKeyboard(event)
  assert.equal(event.stopped, false, 'native select navigation is not absorbed')

  event = key('Enter', { isComposing: true })
  component.result.guardKeyboard(event)
  assert.equal(event.stopped, true)
  assert.equal(event.prevented, true)
  component.result.composing.value = true
  component.result.selectPreview(trustedClick(), 'winter')
  assert.equal(component.result.previewId.value, null)
  component.result.composing.value = false
  component.result.selectPreview(trustedClick(), 'winter')
  assert.equal(component.result.previewId.value, 'winter')
  component.unmount()
})

test('template compiles, retains selected/select API, and stays text-only and side-effect free', () => {
  const compiledTemplate = compileTemplate({
    source: descriptor.template.content,
    filename: filename.pathname,
    id: 'room-festival-guide-test',
    compilerOptions: { bindingMetadata: script.bindings },
  })
  assert.deepEqual(compiledTemplate.errors, [])
  assert.match(descriptor.template.content, /:aria-pressed="props\.selected === option\.id"/)
  assert.match(source, /emit\('select', selected\)/)
  assert.match(source, /data-room-festival-preview/)
  assert.match(source, /data-room-festival-apply/)
  assert.match(source, /data-room-festival-cancel/)
  assert.match(source, /data-room-festival-checklist/)
  assert.match(source, /data-room-festival-condition/)
  assert.doesNotMatch(source, /<img|<canvas|<video|<select|localStorage|sessionStorage|fetch\(|sendBeacon|https?:\/\/|Date\.now|setInterval|setTimeout/)
})
