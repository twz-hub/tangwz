import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as festivalGuide from '../src/nest/room-festival-guide.ts'
const { ROOM_FESTIVAL_GUIDE, roomFestivalApplicationChecklist, roomFestivalCatalogComparison, roomFestivalCommitId, roomFestivalComparison, roomFestivalGuide } = festivalGuide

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
    '@/nest/room-festival-guide': festivalGuide,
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

// Execute the real inline template with Vue lifecycle/prop updates, without a browser.
const renderedScript = compileScript(descriptor, { id: 'festival-catalog-render-test', inlineTemplate: true })
const renderedCode = ts.transpileModule(renderedScript.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

function renderedPanel(initial = {}) {
  const node = (type, text = '') => ({ type, text, children: [], props: {}, parent: null })
  const root = node('root')
  const listeners = new Map()
  const document = {
    hidden: false,
    addEventListener(name, callback) { listeners.set(name, callback) },
    removeEventListener(name, callback) { if (listeners.get(name) === callback) listeners.delete(name) },
  }
  const renderer = vue.createRenderer({
    createElement: type => node(type),
    createText: text => node('#text', text),
    createComment: text => node('#comment', text),
    setText(value, text) { value.text = text },
    setElementText(value, text) { value.text = text; value.children = [] },
    parentNode: value => value.parent,
    nextSibling(value) {
      const siblings = value.parent?.children ?? []
      return siblings[siblings.indexOf(value) + 1] ?? null
    },
    patchProp(value, name, _previous, next) { value.props[name] = next },
    insert(value, parent, anchor = null) {
      if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1)
      value.parent = parent
      const index = anchor ? parent.children.indexOf(anchor) : -1
      if (index < 0) parent.children.push(value)
      else parent.children.splice(index, 0, value)
    },
    remove(value) {
      if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1)
      value.parent = null
    },
  })
  const module = { exports: {} }
  vm.runInNewContext(renderedCode, {
    module, exports: module.exports, document, MouseEvent: TestMouseEvent,
    require(name) {
      if (name === 'vue') return vue
      if (name === '@/nest/room-festival-guide') return festivalGuide
      assert.fail(`Unexpected festival dependency ${name}`)
    },
  })
  const props = { selected: 'none', disabled: false, visible: true, ...initial }
  const events = []
  const render = () => renderer.render(vue.h(module.exports.default, {
    ...props, onSelect: value => events.push(value),
  }), root)
  const all = (value = root) => [value, ...value.children.flatMap(child => all(child))]
  const find = name => all().find(value => value.props[name] !== undefined)
  render()
  return {
    all, find, events, document, listeners,
    update(next) { Object.assign(props, next); render() },
    unmount() { renderer.render(null, root) },
  }
}
const textOf = node => [node.text, ...node.children.map(textOf)].join(' ')

function key(key, extra = {}) {
  return { key, type: 'keydown', isComposing: false, keyCode: 0, stopped: false, prevented: false,
    stopPropagation() { this.stopped = true }, preventDefault() { this.prevented = true }, ...extra }
}

function preview(component, id) {
  component.result.selectPreview(trustedClick(), id)
}

test('theme choice group describes preview and separate confirmation across candidates and cleanup', async t => {
  const c = renderedPanel()
  t.after(() => c.unmount())
  const verify = () => {
    const group = c.all().find(node => node.props['aria-label'] === '选择房间装饰主题')
    assert.equal(group.props.role, 'group')
    const id = group.props['aria-describedby']
    assert.ok(id)
    const descriptions = c.all().filter(node => node.props.id === id)
    assert.equal(descriptions.length, 1)
    assert.match(textOf(descriptions[0]), /不代表真实节假日/)
    assert.match(textOf(descriptions[0]), /手动选主题仍需预览后再次确认/)
    assert.match(textOf(descriptions[0]), /自动模式仅按本地月份轮换春\/冬装饰/)
    assert.equal(id, c.find('data-room-festivals').props['aria-describedby'])
    assert.deepEqual(c.events, [])
  }
  verify()
  for (const current of ROOM_FESTIVAL_GUIDE) {
    c.update({ selected: current.id })
    for (const candidate of ROOM_FESTIVAL_GUIDE) {
      c.all().find(node => node.props['data-room-festival'] === candidate.id).props.onClick(trustedClick())
      await vue.nextTick()
      verify()
    }
  }
  c.find('data-room-festival-cancel').props.onClick(trustedClick())
  await vue.nextTick()
  verify()
  c.update({ disabled: true })
  verify()
  c.update({ disabled: false })
  c.document.hidden = true
  c.listeners.get('visibilitychange')()
  await vue.nextTick()
  verify()
  c.document.hidden = false
  c.listeners.get('visibilitychange')()
  await vue.nextTick()
  assert.equal(c.find('data-room-festival-apply'), undefined)
  verify()
  c.update({ visible: false })
  assert.equal(c.find('data-room-festivals'), undefined)
  c.update({ visible: true })
  verify()
})

test('theme buttons keep the parent selection distinct from a temporary preview through cleanup and apply', async t => {
  const c = renderedPanel()
  t.after(() => c.unmount())
  const button = id => c.all().find(node => node.props['data-room-festival'] === id)
  const choose = async id => {
    button(id).props.onClick(trustedClick())
    await vue.nextTick()
  }
  const verify = (current, preview) => {
    const cancel = c.find('data-room-festival-cancel')
    if (preview) assert.equal(textOf(cancel), `取消「${roomFestivalGuide(preview).label}」预览`)
    else assert.equal(cancel, undefined, 'clearing the preview removes its cancel target')
    for (const { id, label } of ROOM_FESTIVAL_GUIDE) {
      const name = label + (id === current ? '（当前）' : id === preview ? '（预览中）' : '')
      assert.equal(textOf(button(id)).trim(), name)
      assert.equal(button(id).props['aria-label'], `${name}装饰主题`)
      assert.equal(button(id).props['aria-pressed'], id === current)
    }
  }
  for (const current of ROOM_FESTIVAL_GUIDE) {
    c.update({ selected: current.id })
    verify(current.id)
    for (const candidate of ROOM_FESTIVAL_GUIDE) {
      await choose(candidate.id)
      verify(current.id, candidate.id)
      assert.equal(textOf(c.find('data-room-festival-apply')),
        current.id === candidate.id ? '主题未改变' : `应用主题「${roomFestivalGuide(candidate.id).label}」`)
    }
  }
  await choose('spring')
  const section = c.find('data-room-festivals')
  section.props.onCompositionstart({ stopPropagation() {} })
  section.props.onCompositionend({ stopPropagation() {} })
  await vue.nextTick()
  verify('winter')
  assert.deepEqual(c.events, [])
  await choose('none')
  c.find('data-room-festival-apply').props.onClick(trustedClick())
  await vue.nextTick()
  assert.deepEqual(c.events, ['none'])
  verify('winter')
  c.update({ selected: 'none' })
  verify('none')
})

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

test('catalog comparison derives all three fixed motifs and exactly one current choice from the shared guide', () => {
  const original = JSON.stringify(ROOM_FESTIVAL_GUIDE)
  for (const current of ROOM_FESTIVAL_GUIDE) {
    const catalog = roomFestivalCatalogComparison(current.id)
    assert.ok(Object.isFrozen(catalog))
    assert.deepEqual(catalog.map(entry => entry.guide.id), ['none', 'spring', 'winter'])
    assert.equal(catalog.filter(entry => entry.current).length, 1)
    for (const [index, entry] of catalog.entries()) {
      assert.ok(Object.isFrozen(entry))
      assert.equal(entry.guide, ROOM_FESTIVAL_GUIDE[index], 'motifs reuse the guide, not a second catalog')
      assert.equal(entry.current, entry.guide.id === current.id)
      assert.equal(roomFestivalApplicationChecklist(current.id, entry.guide.id).changed, !entry.current)
      assert.throws(() => { entry.current = !entry.current }, TypeError)
    }
    assert.throws(() => { catalog.push(catalog[0]) }, TypeError)
  }
  for (const invalid of [null, undefined, '', 'summer', 'SPRING', {}, 0, ['winter']]) {
    assert.equal(roomFestivalCatalogComparison(invalid), null)
  }
  assert.equal(JSON.stringify(ROOM_FESTIVAL_GUIDE), original)
})

test('catalog visibility effects match the shared checklist for all nine current-to-candidate pairs and are deeply frozen', () => {
  const expected = {
    none: { none: [[], []], spring: [[], ['spring']], winter: [[], ['winter']] },
    spring: { none: [['spring'], []], spring: [[], []], winter: [['spring'], ['winter']] },
    winter: { none: [['winter'], []], spring: [['winter'], ['spring']], winter: [[], []] },
  }
  for (const [current, candidates] of Object.entries(expected)) {
    for (const entry of roomFestivalCatalogComparison(current)) {
      const { effects } = entry
      assert.deepEqual(effects, roomFestivalApplicationChecklist(current, entry.guide.id),
        'catalog effects must use the existing application checklist')
      assert.deepEqual([effects.removed.map(item => item.id), effects.shown.map(item => item.id)], candidates[entry.guide.id])
      assert.equal(effects.changed, !entry.current)
      assert.ok(Object.isFrozen(effects))
      for (const value of [effects.removed, effects.shown, effects.unchanged, effects.conditions,
        ...effects.removed, ...effects.shown, ...effects.conditions]) assert.ok(Object.isFrozen(value))
      assert.throws(() => { effects.changed = !effects.changed }, TypeError)
      assert.throws(() => { effects.removed.push(ROOM_FESTIVAL_GUIDE[1]) }, TypeError)
      assert.throws(() => { effects.shown.push(ROOM_FESTIVAL_GUIDE[2]) }, TypeError)
      assert.throws(() => { effects.unchanged[0] = 'changed' }, TypeError)
      assert.equal(effects.conditions.find(condition => condition.id === 'confirm').met, false)
    }
  }
})

test('catalog and checklist reject malformed themes without coercing them or inventing candidates', () => {
  const malformed = [null, undefined, '', 'summer', 'SPRING', ' spring ', 0, false, NaN,
    {}, ['winter'], new String('spring'), Symbol('winter'),
    { toString() { assert.fail('theme input must not be coerced') } }]
  for (const value of malformed) {
    assert.equal(roomFestivalCatalogComparison(value), null)
    for (const guide of ROOM_FESTIVAL_GUIDE) {
      assert.equal(roomFestivalApplicationChecklist(value, guide.id), null)
      assert.equal(roomFestivalApplicationChecklist(guide.id, value), null)
    }
  }
})

test('rendered catalog shows all nine visibility effects before preview and reacts only to current props', async () => {
  const component = renderedPanel()
  for (const current of ROOM_FESTIVAL_GUIDE) {
    component.update({ selected: current.id })
    await vue.nextTick()
    const catalog = component.find('data-room-festival-catalog')
    const alternatives = ROOM_FESTIVAL_GUIDE.filter(option => option.id !== current.id).map(option => option.label)
    assert.equal(textOf(catalog.children[0]), `主题目录对照 · 当前：${current.label} · 其他主题：${alternatives.join('、')}`)
    assert.equal(catalog.props.open, undefined)
    for (const entry of roomFestivalCatalogComparison(current.id)) {
      const row = component.all(catalog).find(value => value.props['data-room-festival-catalog-entry'] === entry.guide.id)
      const effects = component.all(row).find(value => value.props['data-room-festival-catalog-effects'] !== undefined)
      assert.ok(effects)
      if (entry.effects.changed) {
        assert.match(textOf(effects), new RegExp(`当前 → ${entry.guide.label}`))
        assert.match(textOf(effects), new RegExp(`收起：${entry.effects.removed.map(item => item.motif).join('、') || '无'}`))
        assert.match(textOf(effects), new RegExp(`展示：${entry.effects.shown.map(item => item.motif).join('、') || '无'}`))
      } else {
        assert.match(textOf(effects), /与当前主题相同；现有装饰显隐保持不变，不执行主题变化/)
      }
      for (const unchanged of entry.effects.unchanged) assert.ok(textOf(row).includes(unchanged))
    }
    assert.equal(component.find('data-room-festival-apply'), undefined, 'catalog reads never create a preview')
    assert.deepEqual(component.events, [])
  }
  component.unmount()
})

test('catalog disclosure leaves an existing preview and its explicit confirmation untouched', async () => {
  const component = renderedPanel({ selected: 'spring' })
  component.all().find(value => value.props['data-room-festival'] === 'winter').props.onClick(trustedClick())
  await vue.nextTick()
  const catalog = component.find('data-room-festival-catalog')
  const before = textOf(catalog)
  for (const open of [true, false, true]) {
    catalog.props.open = open
    await vue.nextTick()
    assert.equal(textOf(catalog), before, 'catalog remains based on current spring, not previewed winter')
    assert.match(textOf(component.find('data-room-festival-preview')), /预览：冬日/)
    assert.equal(component.find('data-room-festival-apply').props.disabled, false)
    assert.equal(textOf(component.find('data-room-festival-apply')), '应用主题「冬日」')
    assert.deepEqual(component.events, [], 'disclosure is not the second apply step')
  }
  component.find('data-room-festival-apply').props.onClick(trustedClick())
  await vue.nextTick()
  assert.deepEqual(component.events, ['winter'])
  component.unmount()
})

test('real template exposes a collapsed read-only catalog before choices and never wires opening to an action', async () => {
  const component = renderedPanel({ selected: 'spring' })
  const catalog = component.find('data-room-festival-catalog')
  assert.equal(catalog.type, 'details')
  assert.equal(catalog.props.open, undefined, 'native disclosure starts collapsed')
  const summary = catalog.children[0]
  assert.equal(summary.type, 'summary')
  assert.match(textOf(summary), /当前：春日/)
  assert.equal(summary.props.tabindex, undefined, 'summary retains its native focus behavior')
  assert.equal(summary.props.role, undefined, 'do not replace native disclosure semantics')
  const entries = component.all().filter(value => value.props['data-room-festival-catalog-entry'] !== undefined)
  assert.deepEqual(entries.map(value => value.props['data-room-festival-catalog-entry']), ['none', 'spring', 'winter'])
  for (const [index, entry] of entries.entries()) assert.ok(textOf(entry).includes(ROOM_FESTIVAL_GUIDE[index].motif))
  assert.match(textOf(entries[1]), /当前选择/)
  assert.equal(entries.filter(entry => textOf(entry).includes('当前选择')).length, 1)
  assert.match(textOf(catalog), /自动模式只依本地月份切换，手动模式保留二次确认/)
  assert.match(textOf(catalog), /展开目录不会预览或应用/)
  assert.ok(component.all().indexOf(catalog) < component.all().indexOf(component.find('data-room-festival')))
  assert.ok(!component.all(catalog).some(value => ['button', 'input', 'select'].includes(value.type)))
  assert.ok(!Object.keys(catalog.props).some(name => /^on/.test(name)))
  assert.ok(!Object.keys(summary.props).some(name => /^on/.test(name)))
  // Model only the host-owned disclosure state; browser default activation is not simulated here.
  catalog.props.open = true
  await vue.nextTick()
  assert.equal(component.find('data-room-festival-apply'), undefined)
  assert.match(textOf(component.find('data-room-festival-preview')), /当前主题：春日/)
  assert.deepEqual(component.events, [])
  component.unmount()
})

test('rendered catalog tracks only parent selection, not previews, and keeps trusted confirmation and no-op guards', async () => {
  const component = renderedPanel({ selected: 'spring' })
  const choose = id => component.all().find(value => value.props['data-room-festival'] === id).props.onClick(trustedClick())
  choose('winter')
  await vue.nextTick()
  assert.match(textOf(component.find('data-room-festival-catalog')), /当前：春日/)
  assert.match(textOf(component.find('data-room-festival-preview')), /预览：冬日/)
  const previewStatus = component.find('data-room-festival-preview-status')
  assert.equal(previewStatus.type, 'strong')
  assert.equal(previewStatus.props.role, 'status')
  assert.equal(previewStatus.props['aria-live'], 'polite')
  assert.equal(previewStatus.props['aria-atomic'], 'true')
  assert.equal(textOf(previewStatus), '预览：冬日')
  assert.deepEqual(component.events, [])
  component.find('data-room-festival-apply').props.onClick(new TestMouseEvent())
  assert.deepEqual(component.events, [])
  component.find('data-room-festival-apply').props.onClick(trustedClick())
  await vue.nextTick()
  assert.deepEqual(component.events, ['winter'])
  assert.match(textOf(component.find('data-room-festival-catalog')), /当前：春日/, 'only the parent can change selection')
  component.update({ selected: 'winter' })
  await vue.nextTick()
  assert.match(textOf(component.find('data-room-festival-catalog')), /当前：冬日/)
  choose('winter')
  await vue.nextTick()
  assert.equal(component.find('data-room-festival-apply').props.disabled, true)
  component.find('data-room-festival-apply').props.onClick(trustedClick())
  assert.deepEqual(component.events, ['winter'])
  component.unmount()
})

test('rendered lifecycle invalidates pending apply across prop changes, hiding and unmount without catalog side effects', async () => {
  const component = renderedPanel()
  const choose = () => component.all().find(value => value.props['data-room-festival'] === 'spring').props.onClick(trustedClick())
  const invalidate = async action => {
    choose()
    await vue.nextTick()
    const staleApply = component.find('data-room-festival-apply').props.onClick
    action()
    staleApply(trustedClick())
    await vue.nextTick()
    assert.equal(component.find('data-room-festival-apply'), undefined)
    assert.deepEqual(component.events, [])
  }
  await invalidate(() => component.update({ selected: 'winter' }))
  assert.match(textOf(component.find('data-room-festival-catalog')), /当前：冬日/)
  await invalidate(() => component.update({ disabled: true }))
  assert.ok(component.find('data-room-festival-catalog'), 'disabled applications do not disable reading the catalog')
  component.update({ disabled: false })
  await invalidate(() => component.update({ visible: false }))
  assert.equal(component.find('data-room-festival-catalog'), undefined)
  component.update({ visible: true })
  assert.equal(component.find('data-room-festival-catalog').props.open, undefined, 'remounted disclosure starts collapsed')
  await invalidate(() => {
    component.document.hidden = true
    component.listeners.get('visibilitychange')()
  })
  component.document.hidden = false
  await invalidate(() => component.unmount())
  assert.equal(component.listeners.size, 0)
  assert.equal(component.find('data-room-festival-catalog'), undefined)
})

test('summary activation and native editing defaults survive key isolation, Tab and IME while Escape still cancels previews', () => {
  const component = panel()
  const target = { closest: selector => selector.includes('summary') }
  for (const type of ['keydown', 'keyup']) for (const name of ['Enter', ' ', 'ArrowDown', 'ArrowUp', 'Home', 'End', 'a']) {
    const event = key(name, { type, target })
    component.result.guardKeyboard(event)
    assert.equal(event.prevented, false, `${name} native default is preserved`)
    assert.equal(event.stopped, true, 'non-Tab keys do not drive parent menu navigation')
  }
  const tab = key('Tab', { target })
  component.result.guardKeyboard(tab)
  assert.equal(tab.prevented, false)
  assert.equal(tab.stopped, false)
  const escape = key('Escape', { target })
  component.result.guardKeyboard(escape)
  assert.equal(escape.stopped, false, 'no preview means Escape can close the parent')
  for (const native of ['input', 'textarea', 'summary', '[contenteditable="true"]']) {
    const event = key('Enter', { isComposing: true, target: { closest: selector => selector.includes(native) } })
    component.result.guardKeyboard(event)
    assert.equal(event.prevented, false, `IME default on ${native} is preserved`)
  }
  preview(component, 'winter')
  const ime = key('Escape', { keyCode: 229, target })
  component.result.guardKeyboard(ime)
  assert.equal(component.result.previewId.value, 'winter', 'IME Escape does not cancel a preview')
  const cancel = key('Escape', { target })
  component.result.guardKeyboard(cancel)
  assert.equal(component.result.previewId.value, null)
  assert.equal(cancel.stopped, true)
  assert.equal(cancel.prevented, true)
  const paired = key('Escape', { target, type: 'keyup' })
  component.result.guardKeyboard(paired)
  assert.equal(paired.stopped, true)
  assert.deepEqual(component.events, [])
  component.unmount()
})

test('catalog application conditions reuse the checklist for all nine pairs in both disabled states', () => {
  const original = JSON.stringify(ROOM_FESTIVAL_GUIDE)
  for (const disabled of [false, true]) for (const current of ROOM_FESTIVAL_GUIDE) {
    const catalog = roomFestivalCatalogComparison(current.id, disabled)
    assert.ok(Object.isFrozen(catalog))
    for (const entry of catalog) {
      assert.deepEqual(entry.effects, roomFestivalApplicationChecklist(current.id, entry.guide.id, disabled))
      assert.deepEqual(entry.effects.conditions.map(({ id, met }) => [id, met]), [
        ['different', current.id !== entry.guide.id], ['enabled', !disabled], ['confirm', false],
      ])
      assert.equal(entry.current, current.id === entry.guide.id)
      assert.ok(Object.isFrozen(entry.effects.conditions))
      for (const condition of entry.effects.conditions) {
        assert.ok(Object.isFrozen(condition))
        assert.throws(() => { condition.met = true }, TypeError)
      }
    }
    if (!disabled) assert.deepEqual(catalog, roomFestivalCatalogComparison(current.id), 'default stays enabled')
  }
  assert.equal(JSON.stringify(ROOM_FESTIVAL_GUIDE), original)
})

test('catalog availability never coerces malformed current themes or candidate checklist inputs', () => {
  const malformed = [undefined, null, '', 'summer', 'SPRING', ' spring ', 0, false, NaN,
    {}, ['winter'], new String('spring'), Symbol('winter'),
    { toString() { assert.fail('catalog conditions must not coerce theme input') } }]
  for (const disabled of [false, true]) for (const value of malformed) {
    assert.equal(roomFestivalCatalogComparison(value, disabled), null)
    for (const guide of ROOM_FESTIVAL_GUIDE) {
      assert.equal(roomFestivalApplicationChecklist(value, guide.id, disabled), null)
      assert.equal(roomFestivalApplicationChecklist(guide.id, value, disabled), null)
    }
  }
})

test('rendered candidate conditions react to all nine pairs and disabled states without selecting or emitting', async () => {
  const component = renderedPanel()
  try {
    for (const disabled of [false, true, false]) for (const current of ROOM_FESTIVAL_GUIDE) {
      component.update({ selected: current.id, disabled })
      await vue.nextTick()
      for (const entry of roomFestivalCatalogComparison(current.id, disabled)) {
        const disclosure = component.all().find(value => value.props['data-room-festival-catalog-conditions'] === entry.guide.id)
        assert.ok(disclosure)
        const conditions = component.all(disclosure).filter(value => value.props['data-room-festival-catalog-condition'] !== undefined)
        assert.deepEqual(conditions.map(value => value.props['data-room-festival-catalog-condition']), ['different', 'enabled', 'confirm'])
        for (const [index, condition] of entry.effects.conditions.entries()) {
          const status = condition.met ? '满足' : condition.id === 'different' ? '不执行变更'
            : condition.id === 'enabled' ? '当前不可用' : '待明确操作'
          assert.equal(textOf(conditions[index]).trim(), `${status}：${condition.label}`)
        }
        assert.match(textOf(disclosure), /先在下方明确点击候选主题，再单独点击“应用主题”，两步均须可信点击/)
      }
      assert.match(textOf(component.find('data-room-festival-preview')), new RegExp(`当前主题：${current.label}`))
      assert.equal(component.find('data-room-festival-apply'), undefined)
      assert.deepEqual(component.events, [])
    }
  } finally { component.unmount() }
})

test('per-candidate native disclosures are read-only even with an existing preview or disabled panel', async () => {
  const component = renderedPanel({ selected: 'spring' })
  try {
    const readDisclosures = async () => {
      const disclosures = component.all().filter(value => value.props['data-room-festival-catalog-conditions'] !== undefined)
      assert.equal(disclosures.length, 3)
      for (const disclosure of disclosures) {
        assert.equal(disclosure.type, 'details')
        assert.equal(disclosure.props.open, undefined, 'native candidate disclosure initially collapsed')
        const summary = disclosure.children[0]
        assert.equal(summary.type, 'summary')
        assert.equal(summary.props.role, undefined)
        assert.equal(summary.props.tabindex, undefined)
        assert.match(textOf(summary), /应用条件/)
        assert.ok(!component.all(disclosure).some(value => ['button', 'input', 'select'].includes(value.type)))
        for (const value of component.all(disclosure)) {
          assert.ok(!Object.keys(value.props).some(name => /^on/.test(name)), 'reading conditions has no action handlers')
        }
        const before = textOf(disclosure)
        // Host-owned state only: this does not simulate browser default activation.
        for (const open of [true, false]) {
          disclosure.props.open = open
          await vue.nextTick()
          assert.equal(textOf(disclosure), before)
          assert.deepEqual(component.events, [])
        }
        delete disclosure.props.open
      }
    }
    await readDisclosures()
    assert.equal(component.find('data-room-festival-apply'), undefined)
    component.all().find(value => value.props['data-room-festival'] === 'winter').props.onClick(trustedClick())
    await vue.nextTick()
    const apply = component.find('data-room-festival-apply').props.onClick
    await readDisclosures()
    assert.match(textOf(component.find('data-room-festival-preview')), /预览：冬日/)
    assert.equal(component.find('data-room-festival-apply').props.disabled, false)
    component.update({ disabled: true })
    await vue.nextTick()
    await readDisclosures()
    apply(trustedClick())
    assert.equal(component.find('data-room-festival-apply'), undefined, 'disabled invalidates the earlier preview')
    assert.deepEqual(component.events, [])
    component.update({ disabled: false })
    await vue.nextTick()
    apply(trustedClick())
    assert.deepEqual(component.events, [], 'availability returning does not restore the old choice')
  } finally { component.unmount() }
})

test('candidate conditions cannot replace either trusted choice or separate confirmation in any theme pair', async () => {
  for (const disabled of [false, true]) for (const current of ROOM_FESTIVAL_GUIDE) for (const candidate of ROOM_FESTIVAL_GUIDE) {
    const component = renderedPanel({ selected: current.id, disabled })
    try {
      const disclosure = component.all().find(value => value.props['data-room-festival-catalog-conditions'] === candidate.id)
      disclosure.props.open = true
      await vue.nextTick()
      assert.equal(component.find('data-room-festival-apply'), undefined)
      const choose = component.all().find(value => value.props['data-room-festival'] === candidate.id).props.onClick
      choose(new TestMouseEvent())
      await vue.nextTick()
      assert.equal(component.find('data-room-festival-apply'), undefined, 'untrusted choice is never a preview')
      choose(trustedClick())
      await vue.nextTick()
      assert.deepEqual(component.events, [], 'choice is not confirmation')
      const apply = component.find('data-room-festival-apply')
      if (disabled) {
        assert.equal(apply, undefined, 'disabled panel rejects even trusted choices')
      } else {
        assert.equal(apply.props.disabled, current.id === candidate.id)
        apply.props.onClick(new TestMouseEvent())
        assert.deepEqual(component.events, [], 'untrusted confirmation cannot apply')
        apply.props.onClick(trustedClick())
        await vue.nextTick()
        assert.deepEqual(component.events, current.id === candidate.id ? [] : [candidate.id])
        assert.match(textOf(component.find('data-room-festival-catalog')), new RegExp(`当前：${current.label}`), 'parent remains authoritative')
      }
    } finally { component.unmount() }
  }
})

test('candidate summary counts derive only from the same application effects for all pairs and availability states', () => {
  const original = JSON.stringify(ROOM_FESTIVAL_GUIDE)
  for (const disabled of [false, true]) for (const current of ROOM_FESTIVAL_GUIDE) {
    for (const entry of roomFestivalCatalogComparison(current.id, disabled)) {
      const checklist = roomFestivalApplicationChecklist(current.id, entry.guide.id, disabled)
      assert.deepEqual(entry.effects, checklist)
      assert.deepEqual(entry.summary, {
        removedCount: checklist.removed.length,
        shownCount: checklist.shown.length,
        unchangedCategoryCount: checklist.unchanged.length,
      })
      assert.equal(entry.summary.removedCount, current.id !== entry.guide.id && current.id !== 'none' ? 1 : 0)
      assert.equal(entry.summary.shownCount, current.id !== entry.guide.id && entry.guide.id !== 'none' ? 1 : 0)
      assert.equal(entry.summary.unchangedCategoryCount, 4, 'counts categories, not physical objects or theme candidates')
      assert.equal(checklist.conditions.find(item => item.id === 'confirm').met, false)
    }
    assert.deepEqual(roomFestivalCatalogComparison(current.id, disabled).map(entry => entry.summary),
      roomFestivalCatalogComparison(current.id, !disabled).map(entry => entry.summary),
      'availability changes conditions, never the existing effect counts')
  }
  assert.equal(JSON.stringify(ROOM_FESTIVAL_GUIDE), original)
})

test('candidate summaries are frozen snapshots and reject invalid current themes without coercion', () => {
  const catalog = roomFestivalCatalogComparison('spring')
  const before = JSON.stringify(catalog)
  for (const entry of catalog) {
    assert.ok(Object.isFrozen(entry.summary))
    for (const field of ['removedCount', 'shownCount', 'unchangedCategoryCount']) {
      assert.throws(() => { entry.summary[field] = 999 }, TypeError)
    }
    assert.throws(() => { entry.summary = {} }, TypeError)
  }
  roomFestivalCatalogComparison('winter', true)
  assert.equal(JSON.stringify(catalog), before, 'later reads do not rewrite earlier summaries')
  for (const disabled of [false, true]) for (const value of [undefined, null, '', 'summer', ' spring ',
    0, false, NaN, {}, ['spring'], new String('spring'), Symbol('spring'),
    { toString() { assert.fail('summary must not coerce themes') } }]) {
    assert.equal(roomFestivalCatalogComparison(value, disabled), null)
  }
})

test('real rendered summaries react to all current themes and disabled states without actions or previews', async () => {
  const component = renderedPanel()
  try {
    for (const disabled of [false, true, false]) for (const current of ROOM_FESTIVAL_GUIDE) {
      component.update({ selected: current.id, disabled })
      await vue.nextTick()
      const catalog = component.find('data-room-festival-catalog')
      assert.match(textOf(catalog), /主题只改变现有装饰的显隐/)
      assert.match(textOf(catalog), /按主题装饰类别和不变项目类别计数，不代表物件数量或已应用/)
      assert.match(textOf(catalog), /自动模式只依本地月份切换，手动模式保留二次确认/)
      const summaries = component.all(catalog).filter(value => value.props['data-room-festival-catalog-summary'] !== undefined)
      assert.equal(summaries.length, 3)
      for (const [index, entry] of roomFestivalCatalogComparison(current.id, disabled).entries()) {
        const summary = summaries[index]
        assert.equal(summary.type, 'p')
        assert.equal(textOf(summary).replace(/\s+/g, ' ').trim(),
          `${current.label} → ${entry.guide.label}： 收起 ${entry.summary.removedCount} 类、展示 ${entry.summary.shownCount} 类现有主题装饰； ${entry.summary.unchangedCategoryCount} 类房间内容保持不变。`)
        assert.ok(!component.all(summary).some(value => ['button', 'input', 'select'].includes(value.type)))
        assert.ok(component.all(summary).every(value => !Object.keys(value.props).some(name => /^on/.test(name))))
      }
      for (const open of [true, false]) {
        catalog.props.open = open // host disclosure state, not browser default activation
        await vue.nextTick()
        assert.equal(component.find('data-room-festival-apply'), undefined)
        assert.match(textOf(component.find('data-room-festival-preview')), new RegExp(`当前主题：${current.label}`))
        assert.deepEqual(component.events, [])
      }
    }
  } finally { component.unmount() }
})

test('summary browsing preserves previews and cannot replace either trusted click for any theme pair', async () => {
  for (const current of ROOM_FESTIVAL_GUIDE) for (const candidate of ROOM_FESTIVAL_GUIDE) {
    const component = renderedPanel({ selected: current.id })
    try {
      const summaries = () => component.all().filter(value => value.props['data-room-festival-catalog-summary'] !== undefined).map(textOf)
      const before = summaries()
      const choose = component.all().find(value => value.props['data-room-festival'] === candidate.id).props.onClick
      choose(new TestMouseEvent())
      await vue.nextTick()
      assert.equal(component.find('data-room-festival-apply'), undefined)
      choose(trustedClick())
      await vue.nextTick()
      assert.deepEqual(summaries(), before, 'candidate previews do not change current-to-candidate summaries')
      const catalog = component.find('data-room-festival-catalog')
      for (const open of [true, false, true]) {
        catalog.props.open = open
        await vue.nextTick()
        assert.deepEqual(summaries(), before)
        assert.match(textOf(component.find('data-room-festival-preview')), new RegExp(`预览：${candidate.label}`))
        assert.deepEqual(component.events, [])
      }
      const apply = component.find('data-room-festival-apply')
      assert.equal(apply.props.disabled, current.id === candidate.id)
      apply.props.onClick(new TestMouseEvent())
      assert.deepEqual(component.events, [])
      apply.props.onClick(trustedClick())
      await vue.nextTick()
      assert.deepEqual(component.events, current.id === candidate.id ? [] : [candidate.id])
      assert.deepEqual(summaries(), before, 'only a parent prop update can change the summary')
    } finally { component.unmount() }
  }
})

test('summary reads never restore invalidated previews after lifecycle changes or IME guards', async () => {
  const component = renderedPanel({ selected: 'spring' })
  const choose = () => component.all().find(value => value.props['data-room-festival'] === 'winter').props.onClick(trustedClick())
  const assertReadOnly = () => {
    const catalog = component.find('data-room-festival-catalog')
    catalog.props.open = true
    assert.equal(component.all(catalog).filter(value => value.props['data-room-festival-catalog-summary'] !== undefined).length, 3)
    assert.equal(component.find('data-room-festival-apply'), undefined)
    assert.deepEqual(component.events, [])
  }
  try {
    for (const [invalidate, restore] of [
      [() => component.update({ selected: 'none' }), () => component.update({ selected: 'spring' })],
      [() => component.update({ disabled: true }), () => component.update({ disabled: false })],
      [() => component.update({ visible: false }), () => component.update({ visible: true })],
      [() => { component.document.hidden = true; component.listeners.get('visibilitychange')() },
        () => { component.document.hidden = false }],
    ]) {
      choose()
      await vue.nextTick()
      const staleApply = component.find('data-room-festival-apply').props.onClick
      invalidate()
      await vue.nextTick()
      restore()
      await vue.nextTick()
      assertReadOnly()
      staleApply(trustedClick())
      assert.deepEqual(component.events, [])
    }
    const section = component.find('data-room-festivals')
    section.props.onCompositionstart({ stopPropagation() {} })
    choose()
    await vue.nextTick()
    assertReadOnly()
    section.props.onCompositionend({ stopPropagation() {} })
    choose()
    await vue.nextTick()
    const staleApply = component.find('data-room-festival-apply').props.onClick
    component.unmount()
    staleApply(trustedClick())
    assert.equal(component.find('data-room-festival-catalog-summary'), undefined)
    assert.equal(component.listeners.size, 0)
    assert.deepEqual(component.events, [])
  } finally { component.unmount() }
})

test('compact candidate rows keep shared counts visible while detailed effects and conditions start closed', async () => {
  const component = renderedPanel()
  try {
    for (const disabled of [false, true, false]) for (const current of ROOM_FESTIVAL_GUIDE) {
      component.update({ selected: current.id, disabled })
      await vue.nextTick()
      const catalog = component.find('data-room-festival-catalog')
      catalog.props.open = true // Host-owned state only; native browser activation is not simulated.
      const comparison = catalog.children.find(value => value.type === 'ul')
      assert.equal(comparison.props['aria-label'], '现有主题与当前选择对照')
      const notes = catalog.children.filter(value => value.type === 'p')
      assert.equal(notes.length, 2)
      assert.match(textOf(notes[0]), /展开目录不会预览或应用/)
      assert.match(textOf(notes[1]), /按主题装饰类别和不变项目类别计数，不代表物件数量或已应用/)
      for (const note of notes) {
        assert.ok(note.props.id)
        assert.equal(component.all().filter(value => value.props.id === note.props.id).length, 1)
      }
      assert.equal(comparison.props['aria-describedby'], notes.map(note => note.props.id).join(' '))
      for (const entry of roomFestivalCatalogComparison(current.id, disabled)) {
        const row = component.all(catalog).find(value => value.props['data-room-festival-catalog-entry'] === entry.guide.id)
        const compact = row.children.find(value => value.props['data-room-festival-catalog-summary'] !== undefined)
        const details = row.children.find(value => value.props['data-room-festival-catalog-conditions'] === entry.guide.id)
        assert.ok(compact, 'compact count summary is outside the closed candidate disclosure')
        assert.equal(compact.parent, row)
        assert.equal(details.type, 'details')
        assert.equal(details.props.open, undefined, 'detailed candidate effects initially closed')
        assert.equal(details.children[0].type, 'summary')
        const summary = details.children[0]
        assert.ok(textOf(summary).startsWith(`${entry.guide.label} · `))
        assert.match(textOf(summary), /详细效果与应用条件/)
        assert.ok(summary.props.id?.endsWith(`-catalog-conditions-${entry.guide.id}`))
        const list = details.children.find(value => value.type === 'ul')
        assert.equal(list.props['aria-labelledby'], summary.props.id)
        assert.equal(component.all().filter(value => value.props.id === summary.props.id).length, 1)
        assert.equal(details.children[0].props.role, undefined)
        assert.equal(details.children[0].props.tabindex, undefined)
        const effects = component.all(row).find(value => value.props['data-room-festival-catalog-effects'] !== undefined)
        assert.equal(effects.parent, details, 'full effect text is inside the same disclosure as conditions')
        assert.ok(!row.children.some(value => value.text.startsWith('保持不变：')), 'expanded unchanged list is no longer in the compact row')
        assert.equal(textOf(compact).replace(/\s+/g, ' ').trim(),
          `${current.label} → ${entry.guide.label}： 收起 ${entry.effects.removed.length} 类、展示 ${entry.effects.shown.length} 类现有主题装饰； ${entry.effects.unchanged.length} 类房间内容保持不变。`)
        const conditions = component.all(details).filter(value => value.props['data-room-festival-catalog-condition'] !== undefined)
        assert.equal(conditions.length, entry.effects.conditions.length)
        for (const [index, condition] of entry.effects.conditions.entries()) {
          assert.ok(textOf(conditions[index]).includes(condition.label))
          assert.ok(textOf(conditions[index]).startsWith(condition.met ? '满足' : condition.id === 'different' ? '不执行变更'
            : condition.id === 'enabled' ? '当前不可用' : '待明确操作'))
        }
        assert.ok(component.all(details).every(value => !Object.keys(value.props).some(name => /^on/.test(name))))
        for (const open of [true, false]) {
          details.props.open = open
          await vue.nextTick()
          assert.equal(component.find('data-room-festival-apply'), undefined)
          assert.match(textOf(component.find('data-room-festival-preview')), new RegExp(`当前主题：${current.label}`))
          assert.deepEqual(component.events, [])
        }
        delete details.props.open
      }
    }
  } finally { component.unmount() }
})

test('reading compact disclosures cannot retain an old preview across IME start and end', async () => {
  const component = renderedPanel({ selected: 'spring' })
  try {
    const choose = () => component.all().find(value => value.props['data-room-festival'] === 'winter').props.onClick(trustedClick())
    choose()
    await vue.nextTick()
    const oldApply = component.find('data-room-festival-apply').props.onClick
    const section = component.find('data-room-festivals')
    section.props.onCompositionstart({ stopPropagation() {} })
    await vue.nextTick()
    assert.equal(component.find('data-room-festival-apply'), undefined, 'IME immediately invalidates pending preview')
    section.props.onCompositionend({ stopPropagation() {} })
    for (const details of component.all().filter(value => value.props['data-room-festival-catalog-conditions'] !== undefined)) {
      details.props.open = true
    }
    await vue.nextTick()
    oldApply(trustedClick())
    await vue.nextTick()
    assert.equal(component.find('data-room-festival-apply'), undefined, 'IME end and browsing do not restore pending confirmation')
    assert.match(textOf(component.find('data-room-festival-preview')), /当前主题：春日/)
    assert.deepEqual(component.events, [])
    choose()
    await vue.nextTick()
    component.find('data-room-festival-apply').props.onClick(trustedClick())
    assert.deepEqual(component.events, ['winter'], 'a fresh trusted two-step still works')
  } finally { component.unmount() }
})

test('rendered motif disclosures stay compact and derive honest labels across all theme pairs and availability states', async () => {
  const component = renderedPanel()
  try {
    for (const disabled of [false, true, false]) for (const current of ROOM_FESTIVAL_GUIDE) {
      component.update({ selected: current.id, disabled })
      await vue.nextTick()
      for (const entry of roomFestivalCatalogComparison(current.id, disabled)) {
        const row = component.all().find(value => value.props['data-room-festival-catalog-entry'] === entry.guide.id)
        const details = row.children.find(value => value.props['data-room-festival-catalog-conditions'] === entry.guide.id)
        const summary = details.children[0]
        const motif = component.all(row).find(value => value.props['data-room-festival-catalog-motif'] !== undefined)
        const status = entry.current ? '当前主题'
          : entry.effects.conditions.find(condition => condition.id === 'enabled').met ? '仍需预览确认' : '面板不可用'
        assert.equal(details.type, 'details')
        assert.equal(details.props.open, undefined, 'each candidate starts collapsed')
        assert.equal(summary.type, 'summary')
        assert.equal(textOf(summary), `${entry.guide.label} · ${status} · 详细效果与应用条件`)
        assert.doesNotMatch(textOf(summary), /已应用|场景接受|完成|可以应用/)
        assert.equal(motif.parent, details, 'long motif belongs inside the existing candidate disclosure')
        assert.equal(textOf(motif), `${entry.guide.motif}。`)
        const compactText = row.children.filter(value => value !== details).map(textOf).join(' ')
        assert.ok(!compactText.includes(entry.guide.motif), 'opening the outer catalog does not expose long motif copy')
        assert.ok(!textOf(summary).includes(entry.guide.motif))
        const counts = row.children.find(value => value.props['data-room-festival-catalog-summary'] !== undefined)
        assert.equal(textOf(counts).replace(/\s+/g, ' ').trim(),
          `${current.label} → ${entry.guide.label}： 收起 ${entry.summary.removedCount} 类、展示 ${entry.summary.shownCount} 类现有主题装饰； ${entry.summary.unchangedCategoryCount} 类房间内容保持不变。`)
        assert.ok(component.all(details).every(value => !Object.keys(value.props).some(name => /^on/.test(name))))
        for (const open of [true, false]) {
          details.props.open = open // Host-owned disclosure state, not browser default activation.
          await vue.nextTick()
          assert.equal(textOf(summary), `${entry.guide.label} · ${status} · 详细效果与应用条件`)
          assert.equal(component.find('data-room-festival-apply'), undefined)
          assert.deepEqual(component.events, [])
        }
        delete details.props.open
      }
    }
  } finally { component.unmount() }
})

test('motif browsing and compact eligibility labels neither accept a scene change nor replace two trusted clicks', async () => {
  for (const current of ROOM_FESTIVAL_GUIDE) for (const candidate of ROOM_FESTIVAL_GUIDE) {
    const component = renderedPanel({ selected: current.id })
    try {
      const details = component.all().find(value => value.props['data-room-festival-catalog-conditions'] === candidate.id)
      const label = textOf(details.children[0])
      const choose = component.all().find(value => value.props['data-room-festival'] === candidate.id).props.onClick
      choose(new TestMouseEvent())
      await vue.nextTick()
      assert.equal(component.find('data-room-festival-apply'), undefined)
      choose(trustedClick())
      await vue.nextTick()
      for (const open of [true, false, true]) {
        details.props.open = open
        await vue.nextTick()
        assert.equal(textOf(details.children[0]), label, 'previewing never upgrades a catalog label to scene acceptance')
        assert.match(textOf(component.find('data-room-festival-preview')), new RegExp(`预览：${candidate.label}`))
        assert.deepEqual(component.events, [])
      }
      const apply = component.find('data-room-festival-apply')
      assert.equal(apply.props.disabled, current.id === candidate.id)
      apply.props.onClick(new TestMouseEvent())
      assert.deepEqual(component.events, [])
      apply.props.onClick(trustedClick())
      await vue.nextTick()
      assert.deepEqual(component.events, current.id === candidate.id ? [] : [candidate.id])
      assert.equal(textOf(details.children[0]), label, 'emission is not parent selection or scene acceptance')
    } finally { component.unmount() }
  }
})

test('motif disclosures cannot restore previews invalidated by props, document hiding, IME or unmount', async () => {
  const component = renderedPanel({ selected: 'spring' })
  const choose = () => component.all().find(value => value.props['data-room-festival'] === 'winter').props.onClick(trustedClick())
  const composition = type => component.find('data-room-festivals').props[type]({ stopPropagation() {} })
  try {
    for (const [invalidate, restore] of [
      [() => component.update({ selected: 'none' }), () => component.update({ selected: 'spring' })],
      [() => component.update({ disabled: true }), () => component.update({ disabled: false })],
      [() => component.update({ visible: false }), () => component.update({ visible: true })],
      [() => { component.document.hidden = true; component.listeners.get('visibilitychange')() },
        () => { component.document.hidden = false }],
      [() => composition('onCompositionstart'), () => composition('onCompositionend')],
    ]) {
      choose()
      await vue.nextTick()
      const staleApply = component.find('data-room-festival-apply').props.onClick
      invalidate()
      await vue.nextTick()
      assert.equal(component.find('data-room-festival-apply'), undefined, 'invalidation clears pending preview immediately')
      staleApply(trustedClick())
      restore()
      await vue.nextTick()
      for (const details of component.all().filter(value => value.props['data-room-festival-catalog-conditions'] !== undefined)) {
        details.props.open = true
        assert.ok(component.all(details).some(value => value.props['data-room-festival-catalog-motif'] !== undefined))
      }
      await vue.nextTick()
      staleApply(trustedClick())
      await vue.nextTick()
      assert.equal(component.find('data-room-festival-apply'), undefined, 'restoring availability and reading motifs cannot replay a preview')
      assert.match(textOf(component.find('data-room-festival-preview')), /当前主题：春日/)
      assert.deepEqual(component.events, [])
    }
    choose()
    await vue.nextTick()
    const staleApply = component.find('data-room-festival-apply').props.onClick
    component.unmount()
    staleApply(trustedClick())
    assert.equal(component.find('data-room-festival-catalog-motif'), undefined)
    assert.equal(component.listeners.size, 0)
    assert.deepEqual(component.events, [])
  } finally { component.unmount() }
})

function assertRenderedApplicationChecklist(component, current, proposed = current, disabled = false, composing = false, hidden = false) {
  const model = roomFestivalApplicationChecklist(current, proposed, disabled)
  const details = component.find('data-room-festival-checklist')
  assert.equal(details.type, 'details')
  assert.match(details.props.class, /\bfestival-catalog\b/)
  assert.match(details.props.class, /\bfestival-checklist\b/)
  const summary = details.children[0]
  assert.equal(summary.type, 'summary')
  const currentLabel = roomFestivalGuide(current).label
  const proposedLabel = roomFestivalGuide(proposed).label
  const prerequisites = model.conditions.filter(condition => condition.id !== 'confirm')
  const confirmation = disabled ? '面板已停用 · 当前无可确认预览'
    : composing ? '输入法组合中 · 当前无可确认预览'
      : hidden ? '页面已隐藏 · 当前无可确认预览'
        : current !== proposed ? '当前预览可确认' : '当前无可确认预览'
  assert.equal(textOf(summary).replace(/\s+/g, ' ').trim(),
    `应用效果与条件 · ${currentLabel} → ${proposedLabel} · ${model.changed ? '仅调整现有主题装饰显隐' : '主题相同，不执行变更'} · 效果：收起 ${model.removed.length} 类、展示 ${model.shown.length} 类、保持 ${model.unchanged.length} 类 · 前置条件满足 ${prerequisites.filter(condition => condition.met).length}/${prerequisites.length} · 仍需可信点击确认，不代表已应用 · ${confirmation}`)
  const list = details.children.find(value => value.type === 'ul')
  assert.equal(list.props['aria-label'], `${proposedLabel}主题应用条件`)
  assert.ok(summary.props.id)
  assert.equal(list.props['aria-describedby'], summary.props.id)
  assert.equal(component.all().filter(value => value.props.id === summary.props.id).length, 1)
  const conditions = component.all(details).filter(value => value.props['data-room-festival-condition'] !== undefined)
  assert.deepEqual(conditions.map(value => value.props['data-room-festival-condition']), model.conditions.map(condition => condition.id))
  assert.deepEqual(conditions.map(textOf), model.conditions.map(condition => `${condition.met ? '满足' : '待确认'}：${condition.label}`))
  const paragraphs = details.children.filter(value => value.type === 'p').map(textOf)
  const motifs = entries => entries.length ? entries.map(item => `${item.motif}装饰`).join('、') : '无'
  assert.equal(paragraphs[0].replace(/\s+/g, ' ').trim(), model.changed
    ? `收起：${motifs(model.removed)}； 展示：${motifs(model.shown)}。`
    : '当前与拟议主题相同；不执行主题变化。')
  assert.equal(paragraphs[1], `保持不变：${model.unchanged.join('；')}。`)
  assert.ok(component.all(details).every(value => !Object.keys(value.props).some(name => /^on/.test(name))),
    'the application disclosure has no event handlers or apply controls')
  return details
}

test('application disclosure is collapsed and read-only across all nine actual preview transitions', async () => {
  for (const current of ROOM_FESTIVAL_GUIDE) for (const candidate of ROOM_FESTIVAL_GUIDE) {
    const component = renderedPanel({ selected: current.id })
    try {
      const initial = assertRenderedApplicationChecklist(component, current.id)
      assert.equal(initial.props.open, undefined, 'no preview starts with a native collapsed disclosure')
      initial.props.open = true // Simulate host-owned state; this is not browser activation coverage.
      await vue.nextTick()
      assert.equal(component.find('data-room-festival-apply'), undefined)
      assert.deepEqual(component.events, [])
      const choose = component.all().find(value => value.props['data-room-festival'] === candidate.id).props.onClick
      choose(new TestMouseEvent())
      await vue.nextTick()
      assertRenderedApplicationChecklist(component, current.id)
      assert.equal(component.find('data-room-festival-apply'), undefined)
      choose(trustedClick())
      await vue.nextTick()
      const details = assertRenderedApplicationChecklist(component, current.id, candidate.id)
      for (const open of [false, true, false]) {
        details.props.open = open
        await vue.nextTick()
        assertRenderedApplicationChecklist(component, current.id, candidate.id)
        assert.match(textOf(component.find('data-room-festival-preview')), new RegExp(`预览：${candidate.label}`))
        assert.deepEqual(component.events, [], 'reading effects and conditions never applies a preview')
      }
      const apply = component.find('data-room-festival-apply')
      assert.equal(apply.props.disabled, current.id === candidate.id)
      const descriptionId = apply.props['aria-describedby']
      assert.ok(descriptionId)
      const descriptions = component.all().filter(node => node.props.id === descriptionId)
      assert.equal(descriptions.length, 1, 'application links to exactly one current preview summary')
      assert.equal(descriptions[0], details.children[0])
      assert.match(textOf(descriptions[0]), new RegExp(`${current.label} → ${candidate.label}`))
      apply.props.onClick(new TestMouseEvent())
      assert.deepEqual(component.events, [])
      apply.props.onClick(trustedClick())
      await vue.nextTick()
      assert.deepEqual(component.events, current.id === candidate.id ? [] : [candidate.id])
      assertRenderedApplicationChecklist(component, current.id, current.id)
      assert.match(textOf(component.find('data-room-festival-catalog')), new RegExp(`当前：${current.label}`),
        'a select event does not apply the parent-controlled selection')
    } finally { component.unmount() }
  }
})

test('application disclosure remains readable without a preview while disabled and preserves native summary keys', async () => {
  for (const current of ROOM_FESTIVAL_GUIDE) {
    const component = renderedPanel({ selected: current.id, disabled: true })
    try {
      const details = assertRenderedApplicationChecklist(component, current.id, current.id, true)
      assert.equal(details.props.open, undefined)
      const summary = details.children[0]
      assert.equal(summary.props.tabindex, undefined, 'native summary remains focusable')
      assert.equal(summary.props.disabled, undefined, 'disabled application does not disable reading')
      for (const candidate of ROOM_FESTIVAL_GUIDE) {
        component.all().find(value => value.props['data-room-festival'] === candidate.id).props.onClick(trustedClick())
        await vue.nextTick()
        assertRenderedApplicationChecklist(component, current.id, current.id, true)
        assert.equal(component.find('data-room-festival-apply'), undefined)
      }
      for (const name of ['onKeydown', 'onKeyup']) for (const value of ['Enter', ' ', 'ArrowDown']) {
        const event = key(value, {
          type: name === 'onKeydown' ? 'keydown' : 'keyup',
          target: { closest: selectors => selectors.includes('summary') },
        })
        component.find('data-room-festivals').props[name](event)
        assert.equal(event.prevented, false, 'summary keeps its native key default')
      }
      details.props.open = true
      await vue.nextTick()
      assertRenderedApplicationChecklist(component, current.id, current.id, true)
      assert.deepEqual(component.events, [])
    } finally { component.unmount() }
  }
  assert.match(descriptor.styles[0].content, /\.festival-catalog summary\s*\{[^}]*min-height:\s*44px/)
  assert.match(descriptor.styles[0].content, /\.festival-catalog summary:focus-visible\s*\{[^}]*outline:/)
})

test('application disclosure cannot replay previews invalidated by props, IME, document hiding or unmount', async () => {
  for (const invalidation of ['selected', 'disabled', 'visible', 'hidden', 'IME']) {
    const component = renderedPanel({ selected: 'spring' })
    const choose = () => component.all().find(value => value.props['data-room-festival'] === 'winter').props.onClick(trustedClick())
    const composition = type => component.find('data-room-festivals').props[type]({ stopPropagation() {} })
    try {
      choose()
      await vue.nextTick()
      const details = assertRenderedApplicationChecklist(component, 'spring', 'winter')
      details.props.open = true
      const staleApply = component.find('data-room-festival-apply').props.onClick
      if (invalidation === 'selected') component.update({ selected: 'none' })
      if (invalidation === 'disabled') component.update({ disabled: true })
      if (invalidation === 'visible') component.update({ visible: false })
      if (invalidation === 'hidden') {
        component.document.hidden = true
        component.listeners.get('visibilitychange')()
      }
      if (invalidation === 'IME') composition('onCompositionstart')
      staleApply(trustedClick())
      await vue.nextTick()
      assert.equal(component.find('data-room-festival-apply'), undefined)
      if (invalidation === 'visible') assert.equal(component.find('data-room-festival-checklist'), undefined)
      else assertRenderedApplicationChecklist(component, invalidation === 'selected' ? 'none' : 'spring',
        invalidation === 'selected' ? 'none' : 'spring', invalidation === 'disabled',
        invalidation === 'IME', invalidation === 'hidden')
      component.update({ selected: 'spring', disabled: false, visible: true })
      component.document.hidden = false
      component.listeners.get('visibilitychange')()
      if (invalidation === 'IME') composition('onCompositionend')
      await vue.nextTick()
      const restored = assertRenderedApplicationChecklist(component, 'spring')
      if (invalidation === 'visible') assert.equal(restored.props.open, undefined, 'remounted disclosure starts collapsed')
      for (const open of [true, false, true]) {
        restored.props.open = open
        staleApply(trustedClick())
        await vue.nextTick()
        assertRenderedApplicationChecklist(component, 'spring')
        assert.equal(component.find('data-room-festival-apply'), undefined, 'reading after recovery cannot restore a preview')
        assert.match(textOf(component.find('data-room-festival-preview')), /当前主题：春日/)
        assert.deepEqual(component.events, [])
      }
      choose()
      await vue.nextTick()
      assertRenderedApplicationChecklist(component, 'spring', 'winter')
      component.find('data-room-festival-apply').props.onClick(trustedClick())
      await vue.nextTick()
      assert.deepEqual(component.events, ['winter'], 'recovery still requires a fresh trusted two-step request')
      choose()
      await vue.nextTick()
      const unmountedApply = component.find('data-room-festival-apply').props.onClick
      component.unmount()
      unmountedApply(trustedClick())
      assert.equal(component.find('data-room-festival-checklist'), undefined)
      assert.equal(component.listeners.size, 0)
      assert.deepEqual(component.events, ['winter'])
    } finally { component.unmount() }
  }
})

test('application summary explains disabled, IME and hidden blockers and never revives a cleared preview', async () => {
  const component = renderedPanel({ selected: 'spring' })
  const summary = () => textOf(component.find('data-room-festival-checklist').children[0])
  const selectWinter = () => component.all().find(value => value.props['data-room-festival'] === 'winter').props.onClick(trustedClick())
  try {
    assert.match(summary(), /当前无可确认预览/)
    component.update({ disabled: true })
    await vue.nextTick()
    assert.match(summary(), /面板已停用 · 当前无可确认预览/)
    component.update({ disabled: false })
    await vue.nextTick()
    component.find('data-room-festivals').props.onCompositionstart({ stopPropagation() {} })
    await vue.nextTick()
    assert.match(summary(), /输入法组合中 · 当前无可确认预览/)
    component.find('data-room-festivals').props.onCompositionend({ stopPropagation() {} })
    await vue.nextTick()
    selectWinter()
    await vue.nextTick()
    assert.match(summary(), /当前预览可确认/)
    component.document.hidden = true
    component.listeners.get('visibilitychange')()
    await vue.nextTick()
    assert.match(summary(), /页面已隐藏 · 当前无可确认预览/)
    component.document.hidden = false
    component.listeners.get('visibilitychange')()
    await vue.nextTick()
    assert.match(summary(), /当前无可确认预览/)
    assert.doesNotMatch(summary(), /当前预览可确认/)
    assert.deepEqual(component.events, [])
  } finally { component.unmount() }
})

test('festival fifteen summary exposes canonical effect-category counts without replacing confirmation', async () => {
  for (const current of ROOM_FESTIVAL_GUIDE) for (const candidate of ROOM_FESTIVAL_GUIDE) {
    for (const disabled of [false, true]) {
      const component = renderedPanel({ selected: current.id, disabled })
      const summary = () => textOf(component.find('data-room-festival-checklist').children[0]).replace(/\s+/g, ' ').trim()
      const choose = component.all().find(value => value.props['data-room-festival'] === candidate.id).props.onClick
      try {
        const initial = roomFestivalApplicationChecklist(current.id, current.id, disabled)
        assert.match(summary(), new RegExp(`效果：收起 ${initial.removed.length} 类、展示 ${initial.shown.length} 类、保持 ${initial.unchanged.length} 类`))
        assert.match(summary(), /当前无可确认预览/)
        choose(trustedClick())
        await vue.nextTick()
        const proposed = disabled ? current.id : candidate.id
        const checklist = roomFestivalApplicationChecklist(current.id, proposed, disabled)
        assert.match(summary(), new RegExp(`效果：收起 ${checklist.removed.length} 类、展示 ${checklist.shown.length} 类、保持 ${checklist.unchanged.length} 类`))
        assert.match(summary(), disabled || current.id === candidate.id ? /当前无可确认预览/ : /当前预览可确认/)
        assert.deepEqual(component.events, [], 'effect counts remain read-only')
      } finally { component.unmount() }
    }
  }
})

test('festival fourteen summary distinguishes checklist prerequisites from a confirmable trusted preview', async () => {
  for (const current of ROOM_FESTIVAL_GUIDE) for (const candidate of ROOM_FESTIVAL_GUIDE) {
    for (const disabled of [false, true]) {
      const component = renderedPanel({ selected: current.id, disabled })
      const summary = () => textOf(component.find('data-room-festival-checklist').children[0])
      const choose = () => component.all().find(value => value.props['data-room-festival'] === candidate.id).props.onClick
      try {
        assert.match(summary(), /当前无可确认预览/)
        choose()(new TestMouseEvent())
        await vue.nextTick()
        assert.match(summary(), /当前无可确认预览/, 'an untrusted choice cannot create a confirmable preview')
        choose()(trustedClick())
        await vue.nextTick()
        const canConfirm = !disabled && current.id !== candidate.id
        const details = assertRenderedApplicationChecklist(component, current.id, disabled ? current.id : candidate.id, disabled)
        assert.match(summary(), canConfirm ? /前置条件满足 2\/2.*当前预览可确认/ : /当前无可确认预览/)
        assert.equal(details.props.open, undefined, 'the clarification remains visible in the collapsed summary')
        assert.deepEqual(component.events, [], 'readiness is not an application or scene acceptance')
        const apply = component.find('data-room-festival-apply')
        if (apply) {
          assert.equal(apply.props.disabled, !canConfirm)
          apply.props.onClick(new TestMouseEvent())
          assert.deepEqual(component.events, [], 'readiness never replaces a trusted second click')
          apply.props.onClick(trustedClick())
          await vue.nextTick()
          assert.deepEqual(component.events, canConfirm ? [candidate.id] : [])
          assert.match(summary(), /当前无可确认预览/, 'emitting clears the preview even before the parent changes')
        }
      } finally { component.unmount() }
    }
  }
})

test('festival fourteen summary clears confirmability on cancel or Escape and requires a fresh trusted preview', async () => {
  for (const cancel of ['button', 'Escape']) {
    const component = renderedPanel({ selected: 'spring' })
    const summary = () => textOf(component.find('data-room-festival-checklist').children[0])
    const choose = () => component.all().find(value => value.props['data-room-festival'] === 'winter').props.onClick(trustedClick())
    try {
      choose()
      await vue.nextTick()
      assert.match(summary(), /当前预览可确认/)
      const staleApply = component.find('data-room-festival-apply').props.onClick
      if (cancel === 'button') component.find('data-room-festival-cancel').props.onClick(trustedClick())
      else component.find('data-room-festivals').props.onKeydown(key('Escape'))
      await vue.nextTick()
      assert.match(summary(), /前置条件满足 1\/2.*当前无可确认预览/)
      assert.equal(component.find('data-room-festival-cancel'), undefined)
      staleApply(trustedClick())
      assert.deepEqual(component.events, [])
      choose()
      await vue.nextTick()
      assert.match(summary(), /当前预览可确认/)
      assert.deepEqual(component.events, [])
      component.find('data-room-festival-apply').props.onClick(trustedClick())
      await vue.nextTick()
      assert.deepEqual(component.events, ['winter'])
      assert.match(summary(), /当前无可确认预览/)
    } finally { component.unmount() }
  }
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
