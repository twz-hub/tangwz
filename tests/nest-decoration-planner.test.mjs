import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileStyle, compileTemplate, parse } from '@vue/compiler-sfc'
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
  const mounted = []
  const cleanup = []
  const listeners = new Map()
  const document = {
    hidden: false,
    addEventListener(name, callback) { listeners.set(name, callback) },
    removeEventListener(name, callback) { if (listeners.get(name) === callback) listeners.delete(name) },
  }
  const imports = {
    vue: { ...vue, useId: () => 'planner-test', onMounted: callback => mounted.push(callback), onBeforeUnmount: callback => cleanup.push(callback) },
    '@/nest/decoration-planner': planner,
    '@/nest/furniture-editor': editor,
  }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, MouseEvent: TestMouseEvent, document,
    require(name) { assert.ok(Object.hasOwn(imports, name), name); return imports[name] },
  })
  const result = module.exports.default.setup(props, { expose() {}, emit: (...args) => events.push(args) })
  return { props, result, events, mounted, cleanup, listeners, document }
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
  const comparison = planner.decorationLayoutComparison(state, 'original', 'airy')
  assert.equal(comparison.changedCount, 2)
  assert.deepEqual(comparison.items.filter(item => item.changed).map(item => item.id), ['wall-sprig', 'woven-banner'])
  assert.equal(comparison.items.find(item => item.id === 'wall-sprig').beforeLabel, '左墙 · Y 2.48 / Z -1.72')
  assert.equal(comparison.items.find(item => item.id === 'wall-sprig').afterLabel, '左墙 · Y 2.54 / Z -1.78')
  assert.equal(planner.decorationLayoutComparison(state, 'airy', 'airy').changedCount, 0)
  const empty = planner.decorationLayoutPlan(growth.createRoomGrowthState(), 'original')
  assert.match(empty.guidance, /完成真实物件互动/)
  const cleared = planner.decorationLayoutPlan({ ...all(), selected: [] }, 'original')
  assert.match(cleared.guidance, /均已收起/)
  assert.equal(planner.decorationLayoutCommitId('original', 'airy'), 'airy')
  assert.equal(planner.decorationLayoutCommitId('airy', 'airy'), null)
  assert.equal(planner.decorationLayoutCommitId('original', '__proto__'), null)
  assert.equal(planner.decorationLayoutCommitId('original', 'airy', true), null)
  assert.equal(planner.decorationThemeLabel('none'), '无装饰')
  assert.equal(planner.decorationThemeLabel('spring'), '春日')
  assert.equal(planner.decorationThemeLabel('winter'), '冬日')
})

test('balanced preset is preview-only until a separate trusted adoption and never bypasses decoration unlocks', async () => {
  const state = { ...all(), selected: ['wall-sprig'] }
  const option = planner.decorationLayoutCatalog(state, 'original').find(item => item.id === 'balanced')
  assert.ok(option)
  assert.equal(option.commitId, 'balanced')
  assert.deepEqual(option.items.map(item => item.effect), ['moved', 'stored', 'stored'])
  assert.equal(planner.decorationPlanToggleId({ ...growth.createRoomGrowthState(), selected: [] }, 'keepsake-shelf'), null)

  const control = panel({ state })
  control.result.selectPreview(click(), 'balanced')
  assert.equal(control.result.previewLayout.value, 'balanced')
  assert.deepEqual(control.events, [], 'preview does not change the parent layout')
  control.result.applyPreview(new TestMouseEvent())
  assert.deepEqual(control.events, [], 'untrusted adoption is ignored')
  control.result.applyPreview(click())
  assert.deepEqual(control.events, [['select-layout', 'balanced']])
  assert.deepEqual(control.props.state, state, 'layout adoption leaves unlock/progress state untouched')
  assert.equal(control.props.selectedLayout, 'original', 'parent remains authoritative')
})

test('current summary derives placement counts and real-interaction thresholds from the existing catalog', () => {
  const state = { version: 1, interactions: ['cat', 'tea', 'curtain', 'art', 'art', 'not-an-interaction'], selected: ['wall-sprig'] }
  const summary = planner.decorationCurrentSummary(state, 'airy')
  assert.deepEqual([summary.total, summary.placed, summary.stored, summary.locked], [3, 1, 1, 1])
  assert.deepEqual(summary.items.map(item => item.id), growth.ROOM_GROWTH_DECORATIONS.map(item => item.id))
  assert.deepEqual(summary.items.map(item => item.required), [2, 4, 6])
  assert.deepEqual(summary.items.map(item => item.interactionCount), [4, 4, 4])
  assert.deepEqual(summary.items.map(item => item.conditionLabel), [
    '真实物件互动 4/2 种，已满足',
    '真实物件互动 4/4 种，已满足',
    '真实物件互动 4/6 种，未满足',
  ])
  assert.deepEqual(summary.items.map(item => item.selected), [true, false, false])
  assert.deepEqual(summary.items.map(item => item.placementLabel), [
    '左墙 · Y 2.54 / Z -1.78', '已收起，不占位置', '尚未解锁，不占位置',
  ])
  const empty = planner.decorationCurrentSummary(growth.createRoomGrowthState(), 'original')
  assert.deepEqual([empty.placed, empty.stored, empty.locked], [0, 0, 3])
  assert.deepEqual(empty.items.map(item => item.interactionCount), [0, 0, 0])
})

test('readonly layout catalog covers every current layout, unlock level and selected subset without mutations', () => {
  let combinations = 0
  for (let count = 0; count <= growth.ROOM_GROWTH_INTERACTIONS.length; count++) {
    for (let mask = 0; mask < 8; mask++) {
      const state = Object.freeze({ version: 1,
        interactions: Object.freeze(growth.ROOM_GROWTH_INTERACTIONS.slice(0, count)),
        selected: Object.freeze(growth.ROOM_GROWTH_DECORATIONS.filter((_, index) => mask & (1 << index)).map(item => item.id)),
      })
      const snapshot = JSON.stringify(state)
      for (const current of editor.FURNITURE_LAYOUTS) {
        const catalog = planner.decorationLayoutCatalog(state, current.id)
        const summary = planner.decorationCurrentSummary(state, current.id)
        assert.deepEqual(catalog.map(item => item.id), editor.FURNITURE_LAYOUTS.map(item => item.id))
        assert.deepEqual(catalog.map(item => item.label), editor.FURNITURE_LAYOUTS.map(item => item.label))
        assert.deepEqual(catalog.filter(item => item.current).map(item => item.id), [current.id])
        for (const option of catalog) {
          const before = editor.sampleFurnitureLayout(current.id)
          const after = editor.sampleFurnitureLayout(option.id)
          const expected = summary.items.filter(item => item.selected).filter(item => {
            const oldPose = before.find(pose => pose.id === item.id)
            const newPose = after.find(pose => pose.id === item.id)
            return oldPose.rotationY !== newPose.rotationY || oldPose.position.some((value, index) => value !== newPose.position[index])
          }).length
          assert.equal(option.changedCount, expected)
          assert.equal(option.changedCount, planner.decorationLayoutComparison(state, current.id, option.id).changedCount)
          assert.ok(option.changedCount <= summary.placed)
          const checklist = planner.decorationLayoutChecklist(state, current.id, option.id)
          const effectCounts = Object.fromEntries(['moved', 'unchanged', 'stored', 'locked'].map(effect =>
            [effect, checklist.items.filter(item => item.effect === effect).length]))
          assert.deepEqual(option.effectCounts, effectCounts)
          assert.equal(Object.values(option.effectCounts).reduce((sum, count) => sum + count, 0), growth.ROOM_GROWTH_DECORATIONS.length)
          assert.equal(option.effectCounts.moved, expected)
          assert.equal(option.effectCounts.moved + option.effectCounts.unchanged, summary.placed)
          assert.equal(option.effectCounts.stored, summary.stored)
          assert.equal(option.effectCounts.locked, summary.locked)
          assert.deepEqual(option.items.map(item => item.id), growth.ROOM_GROWTH_DECORATIONS.map(item => item.id))
          option.items.forEach((item, index) => {
            const status = summary.items[index]
            const oldPose = before[index]
            const newPose = after[index]
            const moves = status.unlocked && status.selected && (oldPose.rotationY !== newPose.rotationY
              || oldPose.position.some((value, axis) => value !== newPose.position[axis]))
            const effect = !status.unlocked ? 'locked' : !status.selected ? 'stored' : moves ? 'moved' : 'unchanged'
            assert.equal(item.effect, effect)
            assert.equal(item.beforeLabel, status.placementLabel)
            assert.equal(item.conditionLabel, checklist.items[index].conditionLabel)
            assert.equal(item.afterLabel, status.selected
              ? `左墙 · Y ${newPose.position[1].toFixed(2)} / Z ${newPose.position[2].toFixed(2)}` : status.placementLabel)
            assert.equal(item.effectLabel, moves ? '已摆放，采用此布局时才移动。' : checklist.items[index].effectLabel)
            if (effect === 'stored') assert.match(item.effectLabel, /不会自动摆放/)
            if (effect === 'locked') assert.match(item.effectLabel, /不会解锁或摆放/)
            if (option.current) assert.notEqual(item.effect, 'moved')
          })
          assert.equal(option.items.filter(item => item.effect === 'moved').length, expected)
          if (option.current || !summary.placed) assert.equal(option.changedCount, 0)
        }
        assert.equal(JSON.stringify(state), snapshot)
        combinations++
      }
    }
  }
  assert.equal(combinations, 360, 'includes selected-but-locked inputs and fully stored catalogs across five layouts')
})

test('candidate effect summaries count only allowlisted wall decorations and are detached read-only results', () => {
  const state = Object.freeze({ version: 1,
    interactions: Object.freeze(['cat', 'tea', 'curtain', 'art', 'cat', 'unknown', '__proto__']),
    selected: Object.freeze(['wall-sprig', 'wall-sprig', 'woven-banner', 'unknown', '__proto__']),
  })
  const snapshot = JSON.stringify(state)
  for (const current of editor.FURNITURE_LAYOUTS) {
    const catalog = planner.decorationLayoutCatalog(state, current.id)
    const disabled = planner.decorationLayoutCatalog(state, current.id, true)
    catalog.forEach((option, index) => {
      assert.deepEqual(option.effectCounts, option.current
        ? { moved: 0, unchanged: 1, stored: 1, locked: 1 }
        : { moved: 1, unchanged: 0, stored: 1, locked: 1 })
      assert.deepEqual(disabled[index].effectCounts, option.effectCounts, 'availability changes adoption, not effects')
      assert.equal(disabled[index].commitId, null)
      assert.deepEqual(option.items.map(item => item.id), growth.ROOM_GROWTH_DECORATIONS.map(item => item.id))
      option.effectCounts.moved = 99
      option.effectCounts.stored = 99
      const fresh = planner.decorationLayoutCatalog(state, current.id)[index]
      assert.equal(fresh.effectCounts.moved, option.current ? 0 : 1)
      assert.equal(fresh.effectCounts.stored, 1)
      assert.equal(fresh.effectCounts.locked, 1, 'selected-but-locked remains locked and is not placed')
    })
  }
  assert.equal(JSON.stringify(state), snapshot)
})

test('layout catalog keeps existing unknown-current fallback and cannot become a mutable layout owner', () => {
  for (const current of [undefined, null, '__proto__', 'airy\0', {}]) {
    const catalog = planner.decorationLayoutCatalog(all(), current)
    assert.deepEqual(catalog, planner.decorationLayoutCatalog(all(), 'original'))
    catalog[0].label = 'changed local result'
    catalog[0].changedCount = 99
    catalog[0].items[0].afterLabel = 'caller placement'
    catalog[0].items[0].effect = 'locked'
    catalog[0].items.pop()
    const fresh = planner.decorationLayoutCatalog(all(), current)
    assert.equal(fresh[0].label, editor.FURNITURE_LAYOUTS[0].label)
    assert.equal(fresh[0].changedCount, 0)
    assert.equal(fresh[0].items.length, growth.ROOM_GROWTH_DECORATIONS.length)
    assert.equal(fresh[0].items[0].effect, 'unchanged')
    assert.equal(fresh[0].items[0].afterLabel, '左墙 · Y 2.48 / Z -1.72')
  }
})

test('adoption checklist covers every catalog item and derives eligibility from the existing allowlist', () => {
  const mixed = { version: 1, interactions: ['cat', 'tea', 'curtain', 'art'], selected: ['wall-sprig'] }
  const result = planner.decorationLayoutChecklist(mixed, 'original', 'airy')
  assert.deepEqual(result.items.map(item => item.id), growth.ROOM_GROWTH_DECORATIONS.map(item => item.id))
  assert.deepEqual(result.items.map(item => item.effect), ['moved', 'stored', 'locked'])
  assert.deepEqual(result.items.map(item => item.effectLabel), [
    '已摆放，将移动到预演位置。',
    '已解锁但已收起，不占位置；采用布局不会自动摆放。',
    '未解锁，不占位置；采用布局不会解锁或摆放。',
  ])
  assert.equal(result.commitId, 'airy')
  assert.equal(result.conditions.every(condition => condition.met), true)
  assert.equal(planner.decorationLayoutChecklist(mixed, 'airy', 'airy').commitId, null)
  assert.equal(planner.decorationLayoutChecklist(mixed, 'original', 'airy', true).commitId, null)
  assert.equal(planner.decorationLayoutChecklist(mixed, 'original', '__proto__'), null)
  const nonePlaced = planner.decorationLayoutChecklist({ ...all(), selected: [] }, 'original', 'airy')
  assert.deepEqual(nonePlaced.items.map(item => item.effect), ['stored', 'stored', 'stored'])
  assert.equal(nonePlaced.commitId, 'airy', 'existing layout adoption remains available with no placed keepsakes')
  const unchanged = planner.decorationLayoutChecklist(mixed, 'original', 'original')
  assert.equal(unchanged.items[0].effect, 'unchanged')
})

test('catalog adoption conditions match the existing checklist and commit guard for every state and layout pair', () => {
  let combinations = 0
  for (let count = 0; count <= growth.ROOM_GROWTH_INTERACTIONS.length; count++) {
    for (let mask = 0; mask < 8; mask++) {
      const state = Object.freeze({ version: 1,
        interactions: Object.freeze(growth.ROOM_GROWTH_INTERACTIONS.slice(0, count)),
        selected: Object.freeze(growth.ROOM_GROWTH_DECORATIONS.filter((_, index) => mask & (1 << index)).map(item => item.id)),
      })
      const snapshot = JSON.stringify(state)
      for (const current of editor.FURNITURE_LAYOUTS) {
        for (const disabled of [false, true]) {
          const catalog = planner.decorationLayoutCatalog(state, current.id, disabled)
          for (const option of catalog) {
            const checklist = planner.decorationLayoutChecklist(state, current.id, option.id, disabled)
            assert.deepEqual(option.conditions, checklist.conditions)
            assert.equal(option.commitId, checklist.commitId)
            assert.equal(option.commitId, planner.decorationLayoutCommitId(current.id, option.id, disabled))
            assert.deepEqual(option.conditions.map(condition => [condition.id, condition.met]), [
              ['layout', true], ['different', option.id !== current.id], ['available', !disabled],
            ])
            assert.equal(option.conditions.every(condition => condition.met), option.commitId !== null)
            if (option.current) {
              assert.equal(option.changedCount, 0)
              assert.match(option.adoptionLabel, /这是当前布局，无需重复采用/)
            } else {
              assert.doesNotMatch(option.adoptionLabel, /这是当前布局|已采用/)
              assert.match(option.adoptionLabel, disabled ? /当前不满足采用条件/ : /仍需选择预演并确认/)
            }
            assert.match(option.adoptionLabel, option.current ? /无需重复采用/ : /查看目录不会/)
            combinations++
          }
          assert.equal(JSON.stringify(state), snapshot)
        }
      }
    }
  }
  assert.equal(combinations, 3600, '360 state/current combinations × 2 disabled values × 5 candidates')
})

test('zero moved keepsakes do not imply the candidate layout is current or block existing adoption', () => {
  for (const state of [growth.createRoomGrowthState(), { ...all(), selected: [] },
    { ...growth.createRoomGrowthState(), selected: ['wall-sprig', 'wall-sprig', 'not-a-decoration'] }]) {
    for (const current of editor.FURNITURE_LAYOUTS) {
      for (const disabled of [false, true]) {
        const catalog = planner.decorationLayoutCatalog(state, current.id, disabled)
        assert.equal(catalog.filter(option => option.current).length, 1)
        for (const option of catalog) {
          assert.equal(option.changedCount, 0)
          assert.equal(option.effectCounts.moved, 0)
          assert.equal(option.effectCounts.unchanged, 0)
          assert.equal(option.effectCounts.stored + option.effectCounts.locked, growth.ROOM_GROWTH_DECORATIONS.length)
          assert.equal(option.commitId, !disabled && !option.current ? option.id : null)
          assert.ok(option.items.every(item => item.effect === 'stored' || item.effect === 'locked'))
          if (!option.current) assert.doesNotMatch(option.adoptionLabel, /这是当前布局|已采用/)
        }
      }
    }
  }
})

test('catalog keeps invalid-current fallback, rejects illegal draft ids and returns detached adoption conditions', () => {
  const invalid = [undefined, null, '__proto__', 'constructor', 'airy\0', '', {}, ['airy'], 0, false]
  for (const disabled of [false, true]) {
    for (const current of invalid) {
      const catalog = planner.decorationLayoutCatalog(all(), current, disabled)
      assert.deepEqual(catalog, planner.decorationLayoutCatalog(all(), 'original', disabled))
      assert.equal(catalog[0].commitId, null)
      assert.equal(catalog[0].current, true)
      catalog[0].conditions[0].met = false
      catalog[0].conditions[0].label = 'caller text'
      catalog[0].conditions.pop()
      catalog[1].commitId = '__proto__'
      catalog[1].adoptionLabel = '已采用'
      const fresh = planner.decorationLayoutCatalog(all(), current, disabled)
      assert.deepEqual(fresh, planner.decorationLayoutCatalog(all(), 'original', disabled))
      assert.equal(fresh[1].conditions[0].met, true)
    }
    for (const current of editor.FURNITURE_LAYOUTS) {
      for (const draft of invalid) {
        assert.equal(planner.decorationLayoutChecklist(all(), current.id, draft, disabled), null)
        assert.equal(planner.decorationLayoutCommitId(current.id, draft, disabled), null)
      }
    }
  }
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

  const lifecycle = panel()
  lifecycle.mounted.forEach(callback => callback())
  assert.equal(lifecycle.listeners.has('visibilitychange'), true)
  lifecycle.result.selectPreview(click(), 'airy')
  lifecycle.document.hidden = true
  lifecycle.listeners.get('visibilitychange')()
  assert.equal(lifecycle.result.previewLayout.value, null)
  lifecycle.document.hidden = false
  lifecycle.result.selectPreview(click(), 'airy')
  lifecycle.document.hidden = true
  lifecycle.result.selectPreview(click(), 'compact')
  lifecycle.result.applyPreview(click())
  assert.equal(lifecycle.result.previewLayout.value, 'airy', 'hidden trusted clicks cannot change or apply a preview')
  assert.deepEqual(lifecycle.events, [])
  lifecycle.cleanup.forEach(callback => callback())
  assert.equal(lifecycle.listeners.has('visibilitychange'), false)
  assert.equal(lifecycle.result.previewLayout.value, null)
})

test('compiled Vue component keeps catalog viewing side-effect-free across live prop updates and trusted preview/apply', async () => {
  const tree = compileTemplate({
    source: descriptor.template.content, filename: filename.pathname, id: 'planner-render-test',
    compilerOptions: { bindingMetadata: script.bindings },
  })
  assert.deepEqual(tree.errors, [])
  const inline = compileScript(descriptor, { id: 'planner-render-test', inlineTemplate: true })
  const output = ts.transpileModule(inline.content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const module = { exports: {} }
  const listeners = new Map()
  const document = {
    hidden: false,
    addEventListener(name, callback) { listeners.set(name, callback) },
    removeEventListener(name, callback) { if (listeners.get(name) === callback) listeners.delete(name) },
  }
  vm.runInNewContext(output, {
    module, exports: module.exports, MouseEvent: TestMouseEvent, document,
    require(name) {
      if (name === 'vue') return vue
      if (name === '@/nest/decoration-planner') return planner
      if (name === '@/nest/furniture-editor') return editor
      assert.fail(`Unexpected decoration planner dependency ${name}`)
    },
  })
  const node = (type, text = '') => ({ type, text, children: [], props: {}, parent: null })
  const root = node('root')
  const renderer = vue.createRenderer({
    createElement: type => node(type), createText: text => node('#text', text), createComment: text => node('#comment', text),
    setText(value, text) { value.text = text }, setElementText(value, text) { value.text = text; value.children = [] },
    parentNode: value => value.parent,
    nextSibling(value) { const list = value.parent?.children ?? []; return list[list.indexOf(value) + 1] ?? null },
    patchProp(value, key, _old, next) { value.props[key] = next },
    insert(value, parent, anchor = null) {
      if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1)
      value.parent = parent
      const index = anchor ? parent.children.indexOf(anchor) : -1
      if (index < 0) parent.children.push(value); else parent.children.splice(index, 0, value)
    },
    remove(value) { if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1); value.parent = null },
  })
  const state = vue.reactive({ version: 1, interactions: ['cat', 'tea', 'curtain', 'art'], selected: ['wall-sprig'] })
  const events = []
  const props = vue.reactive({ selectedLayout: 'original', theme: 'none', disabled: false, visible: true })
  const Host = vue.defineComponent({ setup() { return () => vue.h(module.exports.default, {
    state, ...props, onSelectLayout: value => events.push(['select-layout', value]),
    onToggleDecoration: value => events.push(['toggle-decoration', value]),
  }) } })
  const app = renderer.createApp(Host)
  app.mount(root)
  const allNodes = () => { const result = []; const visit = value => { result.push(value); value.children.forEach(visit) }; visit(root); return result }
  const descendants = value => [value, ...value.children.flatMap(descendants)]
  const nodeText = value => descendants(value).filter(child => child.type !== '#comment')
    .map(child => child.text).join(' ').replace(/\s+/g, ' ').trim()
  const textContent = () => allNodes().map(value => value.text).join(' ')
  const catalogNode = () => allNodes().find(value => value.props['data-decoration-layout-catalog'] !== undefined)
  const catalogRows = () => allNodes().filter(value => value.props['data-decoration-layout-option'] !== undefined)
  const applyButton = () => allNodes().find(value => value.props['data-decoration-plan-apply'] !== undefined)
  const adoptionStatus = () => allNodes().find(value => value.props.class === 'adoption')
  const readinessSeen = new Set()
  const verifyCatalog = () => {
    const frames = allNodes().filter(value => 'data-layout-frame' in value.props)
    const chosenLayout = allNodes().find(value => 'data-decoration-plan-preview' in value.props && value.props['aria-pressed'])?.props['data-decoration-plan-preview']
    assert.equal(frames.length, chosenLayout ? 2 : 0, 'comparison exists only during a live preview')
    frames.forEach((frame, index) => {
      const layout = index === 0 ? props.selectedLayout : chosenLayout
      const expectedPlan = planner.decorationLayoutPlan(state, layout)
      assert.equal(frame.props['data-layout-frame'], index === 0 ? 'current' : 'candidate')
      assert.equal(nodeText(frame.children[0]), index === 0 ? `当前：${expectedPlan.layout.label}` : `预演：${expectedPlan.layout.label}（尚未采用）`)
      const ornaments = descendants(frame).filter(value => 'data-preview-ornament' in value.props)
      assert.deepEqual(ornaments.map(value => value.props['data-preview-ornament']), expectedPlan.placed.map(item => item.id))
      ornaments.forEach((ornament, i) => {
        const pose = expectedPlan.placed[i].placement.position
        assert.equal(ornament.props.transform, `translate(${18 + ((pose[2] + 2.1) / 2.6) * 112} ${43 - ((pose[1] - 2.1) / .7) * 28})`)
        assert.equal(ornament.props.onClick, undefined)
      })
      const moves = descendants(frame).filter(value => 'data-layout-move' in value.props)
      const expectedMoves = index === 0 ? [] : planner.decorationLayoutComparison(state, props.selectedLayout, chosenLayout).items.filter(item => item.changed)
      assert.deepEqual(moves.map(value => value.props['data-layout-move']), expectedMoves.map(item => item.id))
      moves.forEach((move, i) => {
        const item = expectedMoves[i]
        const from = planner.decorationLayoutPlan(state, props.selectedLayout).placed.find(placed => placed.id === item.id).placement.position
        const to = expectedPlan.placed.find(placed => placed.id === item.id).placement.position
        const point = pose => ({ x: 18 + ((pose[2] + 2.1) / 2.6) * 112, y: 43 - ((pose[1] - 2.1) / .7) * 28 })
        const origin = move.children.find(value => value.type === 'circle')
        const trail = move.children.find(value => value.type === 'line')
        assert.deepEqual([origin.props.cx, origin.props.cy, origin.props.r], [point(from).x, point(from).y, '5.5'])
        assert.deepEqual([trail.props.x1, trail.props.y1, trail.props.x2, trail.props.y2], [point(from).x, point(from).y, point(to).x, point(to).y])
        assert.ok(descendants(move).every(value => !Object.keys(value.props).some(key => key.startsWith('on'))))
      })
      assert.equal(descendants(frame).some(value => value.props.class === 'empty-wall'), expectedPlan.placed.length === 0)
      const svg = descendants(frame).find(value => value.type === 'svg')
      assert.equal(svg.props['aria-hidden'], 'true')
      assert.equal(svg.props.focusable, 'false')
      assert.equal(svg.props.onClick, undefined)
    })
    assert.equal(catalogNode().type, 'details')
    assert.equal(catalogNode().children[0].type, 'summary')
    const catalogSummary = catalogNode().children[0]
    assert.ok(catalogSummary.props.id)
    assert.equal(catalogNode().props['aria-labelledby'], catalogSummary.props.id)
    assert.equal(allNodes().filter(value => value.props.id === catalogSummary.props.id).length, 1)
    assert.equal(catalogNode().props.onToggle, undefined)
    assert.equal(catalogNode().children[0].props.onClick, undefined)
    assert.equal(catalogNode().children[0].props.onKeydown, undefined)
    const expected = planner.decorationLayoutCatalog(state, props.selectedLayout, props.disabled)
    const items = planner.decorationLayoutPlan(state, props.selectedLayout).items
    for (const item of items) {
      const button = allNodes().find(value => value.props['data-decoration-plan-toggle'] === item.id)
      const action = item.unlocked ? item.selected ? '收起' : '摆放' : '未解锁'
      const label = `${action}「${item.title}」`
      assert.equal(nodeText(button), label)
      assert.equal(button.props['aria-label'], `${label}，${item.unlocked ? item.selected ? '已摆放' : '已解锁' : '尚未解锁'}`)
      assert.equal(button.props.disabled, props.disabled || !item.unlocked)
      assert.equal(button.props['aria-pressed'], item.selected)
    }
    assert.deepEqual(allNodes().filter(value => 'data-decoration-layout-catalog-summary' in value.props), [catalogSummary])
    assert.equal(nodeText(catalogNode()).match(/采用条件满足 \d+\/\d+ 个候选/g)?.length, 1, 'no duplicate count after expansion')
    const alternatives = expected.filter(option => !option.current)
    const eligible = alternatives.filter(option => option.commitId !== null).length
    assert.equal(catalogSummary.text,
      `安全布局 ${expected.length} 种 · 当前：${planner.decorationLayoutPlan(state, props.selectedLayout).layout.label} · 采用条件满足 ${eligible}/${alternatives.length} 个候选（仍需有效预演与确认） · 展开仅查看`)
    assert.equal(catalogSummary.props.onClick, undefined, 'the count is read-only')
    assert.equal(catalogRows().length, editor.FURNITURE_LAYOUTS.length)
    const buttons = allNodes().filter(value => 'data-decoration-plan-preview' in value.props)
    assert.equal(buttons.length, expected.length)
    const layoutGroup = allNodes().find(value => value.props.class === 'layouts')
    assert.equal(layoutGroup.props.role, 'group')
    const descriptionId = layoutGroup.props['aria-describedby']
    assert.ok(descriptionId)
    const descriptions = allNodes().filter(value => value.props.id === descriptionId)
    assert.equal(descriptions.length, 1)
    assert.match(nodeText(descriptions[0]), /选择布局仅建立预演，采用仍需另一次可信点击确认/)
    assert.equal(descriptionId, allNodes().find(value => value.props['data-decoration-planner'] !== undefined).props['aria-describedby'])
    const chosen = buttons.find(button => button.props['aria-pressed'])?.props['data-decoration-plan-preview']
    const target = expected.find(option => option.id === chosen)
    assert.equal(applyButton().text, !target ? '请先预演布局' : target.current
      ? `已是「${target.label}」，无需切换` : `采用布局「${target.label}」`)
    const cancel = allNodes().find(value => 'data-decoration-plan-cancel' in value.props)
    if (target) {
      assert.equal(nodeText(cancel), `取消布局「${target.label}」预演`)
      assert.equal(cancel.props.disabled, props.disabled)
    } else assert.equal(cancel, undefined, 'cleared preview has no stale cancellation target')
    buttons.forEach((button, index) => {
      const option = expected[index]
      const preset = editor.FURNITURE_LAYOUTS[index]
      const moved = option.items.filter(item => item.effect === 'moved').length
      const impact = moved ? ` · 采用后移动 ${moved} 件墙饰` : ' · 墙饰位置不变'
      const marker = option.current ? '（当前）' : button.props['aria-pressed'] ? '（预演中）' : ''
      const label = preset.label + marker
      const description = preset.description + (option.current ? '' : impact)
      assert.equal(button.props['data-decoration-plan-preview'], option.id)
      assert.equal(nodeText(button), `${label} ${description}`)
      assert.equal(button.props['aria-label'], `${label}：${description}`)
      const miniature = descendants(button).find(child => child.type === 'svg')
      assert.equal(miniature.props['aria-hidden'], 'true')
      assert.equal(miniature.props.viewBox, '0 0 150 50')
      const ornaments = descendants(miniature).filter(child => child.type === 'g')
      assert.equal(ornaments.length, growth.ROOM_GROWTH_DECORATIONS.length)
      editor.sampleFurnitureLayout(option.id).forEach((pose, poseIndex) => {
        const ornament = ornaments[poseIndex]
        assert.equal(ornament.props.transform, `translate(${18 + ((pose.position[2] + 2.1) / 2.6) * 112} ${43 - ((pose.position[1] - 2.1) / .7) * 28})`)
        assert.ok(ornament.props.class.includes(`ornament-${pose.id}`))
        assert.equal(ornament.props.class.includes('is-stored'), !items.find(item => item.id === pose.id).selected)
        assert.equal(ornament.props.onClick, undefined, 'miniature cannot apply coordinates or unlock decorations')
      })
    })
    catalogRows().forEach((row, index) => {
      assert.equal(row.props['data-decoration-layout-option'], expected[index].id)
      assert.equal(row.children[0].text, `${expected[index].label}${expected[index].current ? ' · 当前布局' : ''}`)
      const detail = row.children[1]
      const effectSummary = descendants(detail.children[0]).find(child => child.props['data-decoration-layout-effect-summary'] !== undefined)
      assert.ok(effectSummary, 'counts belong to the native impact disclosure summary')
      assert.equal(effectSummary.parent, detail.children[0])
      assert.equal(effectSummary.props['data-decoration-layout-effect-summary'], expected[index].id)
      const counts = expected[index].effectCounts
      assert.equal(effectSummary.text, `采用时：移动 ${counts.moved} · 原位不变 ${counts.unchanged} · 已收起 ${counts.stored} · 未解锁 ${counts.locked}（件墙饰）`)
      assert.equal(counts.moved, expected[index].changedCount)
      assert.equal(counts.moved + counts.unchanged + counts.stored + counts.locked, growth.ROOM_GROWTH_DECORATIONS.length)
      assert.equal(row.props.onClick, undefined)
      assert.equal(descendants(row).some(child => child.type === 'button'), false)
      assert.equal(row.children.filter(child => child.type === 'span').length, 0, 'no duplicate standalone impact count row')
      assert.equal(detail.type, 'details')
      assert.equal(detail.props['data-decoration-layout-detail'], expected[index].id)
      assert.ok(detail.children[0].props.id)
      assert.equal(allNodes().filter(value => value.props.id === detail.children[0].props.id).length, 1)
      assert.ok(detail.children[0].props.id.endsWith(`-layout-impact-${expected[index].id}`))
      assert.equal(detail.props.onToggle, undefined)
      assert.equal(detail.props.onClick, undefined)
      assert.equal(detail.children[0].type, 'summary')
      assert.equal(nodeText(detail.children[0]), `${expected[index].label}：逐件位置与影响（只读） · ${effectSummary.text}`)
      assert.doesNotMatch(nodeText(detail.children[0]), /已采用|场景已接受|已完成/)
      assert.equal(effectSummary.props.onClick, undefined)
      assert.equal(detail.children[0].props.onClick, undefined)
      assert.equal(detail.children[0].props.onKeydown, undefined)
      assert.equal(detail.children[1].props['aria-labelledby'], detail.children[0].props.id)
      assert.equal(detail.children[1].props['aria-label'], undefined)
      const impacts = descendants(detail).filter(child => child.props['data-layout-decoration'] !== undefined)
      assert.equal(impacts.length, growth.ROOM_GROWTH_DECORATIONS.length)
      impacts.forEach((impact, itemIndex) => {
        const item = expected[index].items[itemIndex]
        assert.equal(impact.props['data-layout-decoration'], item.id)
        assert.equal(impact.props['data-layout-effect'], item.effect)
        const positionText = item.effect === 'moved' || item.effect === 'unchanged'
          ? ` 当前：${item.beforeLabel} 采用后：${item.afterLabel}` : ''
        assert.equal(nodeText(impact), `${item.title} ${item.conditionLabel} ${item.effectLabel}${positionText}`)
        assert.equal(impact.props.onClick, undefined)
      })
      const conditionsDetail = row.children[2]
      assert.equal(conditionsDetail.type, 'details')
      assert.equal(conditionsDetail.props['data-decoration-layout-conditions'], expected[index].id)
      assert.ok(conditionsDetail.children[0].props.id)
      assert.equal(conditionsDetail.props['aria-labelledby'], conditionsDetail.children[0].props.id)
      assert.equal(allNodes().filter(value => value.props.id === conditionsDetail.children[0].props.id).length, 1)
      assert.ok(conditionsDetail.children[0].props.id.endsWith(`-layout-conditions-${expected[index].id}`))
      assert.equal(conditionsDetail.children[1].props['aria-labelledby'], conditionsDetail.children[0].props.id)
      assert.equal(conditionsDetail.props.onToggle, undefined)
      assert.equal(conditionsDetail.props.onClick, undefined)
      const readiness = expected[index].current ? '当前布局，无需重复采用'
        : expected[index].commitId ? '布局条件满足，仍需有效预演与确认' : '布局条件未满足'
      readinessSeen.add(readiness)
      const satisfiedConditions = expected[index].conditions.filter(condition => condition.met).length
      const remainingConditions = expected[index].conditions.length - satisfiedConditions
      const remainingSummary = expected[index].current ? '当前布局无需采用'
        : expected[index].conditions.every(condition => condition.met) ? '采用条件已满足'
          : `仍需满足 ${remainingConditions} 项`
      assert.equal(conditionsDetail.children[0].text, `${expected[index].label}：${readiness} · 已满足 ${satisfiedConditions}/${expected[index].conditions.length} 项条件 · ${remainingSummary} · 查看采用条件（只读）`)
      assert.doesNotMatch(conditionsDetail.children[0].text, /已经采用|场景已接受|已完成/)
      if (expected[index].current) assert.match(conditionsDetail.children[0].text, /当前布局无需采用/)
      else if (expected[index].conditions.every(condition => condition.met)) assert.match(conditionsDetail.children[0].text, /采用条件已满足/)
      else assert.match(conditionsDetail.children[0].text, new RegExp(`仍需满足 ${remainingConditions} 项`))
      assert.equal(conditionsDetail.props.onKeydown, undefined)
      assert.equal(conditionsDetail.props.onKeyup, undefined)
      assert.equal(conditionsDetail.children[0].props.onClick, undefined)
      assert.equal(conditionsDetail.children[0].props.onKeydown, undefined)
      assert.equal(conditionsDetail.children[1].props['aria-label'], undefined)
      const conditions = descendants(conditionsDetail).filter(child => child.props['data-layout-condition'] !== undefined)
      assert.equal(conditions.length, 3)
      conditions.forEach((condition, conditionIndex) => {
        const item = expected[index].conditions[conditionIndex]
        assert.equal(condition.props['data-layout-condition'], item.id)
        assert.equal(nodeText(condition), `${item.met ? '满足' : '不满足'} ${item.label}`)
        assert.equal(condition.children[0].props['aria-label'], item.met ? '满足' : '不满足')
      })
      assert.equal(conditionsDetail.children[2].text, expected[index].adoptionLabel)
      if (!expected[index].current && !expected[index].changedCount) {
        assert.match(nodeText(conditionsDetail), /移动数为零，不代表已采用此布局/)
        assert.doesNotMatch(expected[index].adoptionLabel, /这是当前布局|已采用/)
      } else {
        assert.doesNotMatch(nodeText(conditionsDetail), /移动数为零/)
      }
    })
    const summary = planner.decorationCurrentSummary(state, props.selectedLayout)
    assert.match(textContent(), new RegExp(`已收起 ${summary.stored} 件、未解锁 ${summary.locked} 件均不受影响`))
  }
  const viewCatalog = async () => {
    verifyCatalog()
    const beforeState = JSON.stringify(state)
    const beforeProps = JSON.stringify(props)
    const beforeText = textContent()
    const beforeEvents = [...events]
    const beforeDisabled = applyButton().props.disabled
    const previewSelection = () => allNodes().filter(value => value.props['data-decoration-plan-preview'] !== undefined)
      .map(value => value.props['aria-pressed'])
    const beforeSelection = previewSelection()
    // Only the host's native open bit changes; there are no Vue selection/toggle handlers.
    const disclosures = [catalogNode(), ...catalogRows().flatMap(row => [row.children[1], row.children[2]])]
    const section = allNodes().find(value => value.props['data-decoration-planner'] !== undefined)
    for (const detail of disclosures) {
      detail.props.open = !detail.props.open
      section.props.onClick({ stopPropagation() {} })
      for (const name of ['Enter', ' ', 'ArrowDown', 'ArrowUp', 'Home', 'End', 'Tab']) {
        for (const handler of ['onKeydown', 'onKeyup']) {
          const event = key(name, { target: detail.children[0] })
          section.props[handler](event)
          assert.equal(event.prevented, false, 'native summary activation/navigation stays available')
        }
      }
    }
    await vue.nextTick()
    assert.equal(textContent(), beforeText)
    assert.equal(applyButton().props.disabled, beforeDisabled)
    assert.deepEqual(previewSelection(), beforeSelection)
    assert.equal(JSON.stringify(state), beforeState)
    assert.equal(JSON.stringify(props), beforeProps)
    assert.deepEqual(events, beforeEvents)
  }
  assert.equal(catalogNode().props.open, undefined, 'catalog is compact before any preview')
  catalogRows().forEach(row => {
    assert.equal(row.children[1].props.open, undefined, 'each optional impact disclosure starts closed')
    assert.equal(row.children[2].props.open, undefined, 'each optional adoption disclosure starts closed')
  })
  assert.ok(allNodes().indexOf(catalogNode()) < allNodes().findIndex(value => value.props['data-decoration-plan-preview']))
  await viewCatalog()
  assert.equal(applyButton().props.disabled, true)
  assert.deepEqual(events, [])
  const summary = allNodes().find(value => value.props['data-current-decoration-summary'] !== undefined)
  assert.ok(summary, 'current inventory is available before any preview is selected')
  assert.equal(summary.props.open, undefined, 'the detailed catalog is compact by default')
  assert.equal(summary.children[0].text, `当前墙饰：共 ${growth.ROOM_GROWTH_DECORATIONS.length} 件 · 已摆放 1 · 已收起 1 · 未解锁 1`)
  assert.match(textContent(), /当前安全布局：原来位置；本次采用只会比较 1 件已摆放墙饰的位置，已收起 1 件、未解锁 1 件均不自动摆放。/)
  assert.equal(allNodes().filter(value => value.props['data-current-decoration']).length, growth.ROOM_GROWTH_DECORATIONS.length)
  assert.match(textContent(), /真实物件互动 4\/2 种，已满足/)
  assert.match(textContent(), /真实物件互动 4\/4 种，已满足/)
  assert.match(textContent(), /真实物件互动 4\/6 种，未满足/)
  let renderedCombinations = 0
  for (const layout of editor.FURNITURE_LAYOUTS) {
    props.selectedLayout = layout.id
    for (let count = 0; count <= growth.ROOM_GROWTH_INTERACTIONS.length; count++) {
      state.interactions = growth.ROOM_GROWTH_INTERACTIONS.slice(0, count)
      for (let mask = 0; mask < 8; mask++) {
        state.selected = growth.ROOM_GROWTH_DECORATIONS.filter((_, index) => mask & (1 << index)).map(item => item.id)
        for (const disabled of [false, true]) {
          props.disabled = disabled
          await vue.nextTick()
          await viewCatalog()
          assert.equal(applyButton().props.disabled, true)
          assert.deepEqual(events, [])
          renderedCombinations++
        }
      }
    }
  }
  assert.equal(renderedCombinations, 720, 'all five candidates rendered in every state/current/disabled combination')
  props.disabled = false
  let comparedPairs = 0
  for (const current of editor.FURNITURE_LAYOUTS) {
    props.selectedLayout = current.id
    for (const candidate of editor.FURNITURE_LAYOUTS) {
      for (let mask = 0; mask < 8; mask++) {
        state.interactions = [...growth.ROOM_GROWTH_INTERACTIONS]
        state.selected = growth.ROOM_GROWTH_DECORATIONS.filter((_, i) => mask & (1 << i)).map(item => item.id)
        await vue.nextTick()
        allNodes().find(value => value.props['data-decoration-plan-preview'] === candidate.id).props.onClick(click())
        await vue.nextTick()
        verifyCatalog()
        assert.deepEqual(events, [], 'drawing previews never applies or places keepsakes')
        comparedPairs++
      }
    }
  }
  assert.equal(comparedPairs, 200, 'five current layouts × five candidates × eight selected-decoration subsets')
  props.disabled = true
  await vue.nextTick()
  verifyCatalog()
  assert.deepEqual([...readinessSeen].sort(), [
    '当前布局，无需重复采用', '布局条件满足，仍需有效预演与确认', '布局条件未满足',
  ].sort(), 'compact summaries cover current, eligible and disabled states without claiming application')
  for (const current of ['__proto__', 'constructor', 'airy\0', '']) {
    props.selectedLayout = current
    await vue.nextTick()
    await viewCatalog()
    assert.equal(catalogRows()[0].children[0].text, `${editor.FURNITURE_LAYOUTS[0].label} · 当前布局`)
    assert.equal(applyButton().props.disabled, true)
    assert.deepEqual(events, [])
  }
  props.disabled = false
  props.selectedLayout = 'compact'
  state.interactions = []
  state.selected = []
  await vue.nextTick()
  await viewCatalog()
  const zeroMovePreview = allNodes().find(value => value.props['data-decoration-plan-preview'] === 'airy')
  zeroMovePreview.props.onClick(click())
  await vue.nextTick()
  const assertConditionLabel = layout => {
    const list = allNodes().find(value => value.props.class === 'conditions')
    assert.ok(list?.props['aria-labelledby'])
    const headings = allNodes().filter(value => value.props.id === list.props['aria-labelledby'])
    assert.equal(headings.length, 1)
    assert.equal(headings[0].type, 'h4')
    const label = editor.FURNITURE_LAYOUTS.find(item => item.id === layout).label
    const checklist = planner.decorationLayoutChecklist(state, props.selectedLayout, layout, props.disabled)
    assert.equal(nodeText(headings[0]), `「${label}」采用条件`)
    assert.equal(list.children.filter(value => value.type === 'li').length, checklist.conditions.length)
    const impacts = allNodes().find(value => value.props.class === 'comparison')
    assert.equal(impacts.props['aria-label'], `「${label}」全部墙饰采用影响`)
    const summaryId = impacts.props['aria-describedby']
    assert.ok(summaryId)
    const summaries = allNodes().filter(value => value.props.id === summaryId)
    assert.equal(summaries.length, 1)
    assert.equal(summaries[0].props.class, 'impact-summary')
    assert.ok(nodeText(summaries[0]).startsWith(`${checklist.changedCount} 件已摆放墙饰将移动`))
  }
  const adoptionText = () => nodeText(adoptionStatus())
  assertConditionLabel('airy')
  assert.match(adoptionText(), /墙饰位置不变，但布局尚未切换；点击下方按钮才会采用此布局/)
  assert.equal(applyButton().text, '采用布局「舒展错落」')
  assert.equal(applyButton().props.disabled, false, 'zero movement does not block adopting another safe layout')
  assert.equal(applyButton().props['aria-describedby'], adoptionStatus().props.id, 'the adoption action references the current preview guidance')
  assert.equal(allNodes().filter(value => value.props.id === applyButton().props['aria-describedby']).length, 1)
  assert.deepEqual(events, [], 'the zero-movement message does not adopt the layout')
  const currentLayoutPreview = allNodes().find(value => value.props['data-decoration-plan-preview'] === 'compact')
  currentLayoutPreview.props.onClick(click())
  await vue.nextTick()
  assertConditionLabel('compact')
  assert.equal(adoptionText(), '这是当前布局，无需重复采用。')
  assert.equal(applyButton().text, '已是「紧凑相伴」，无需切换')
  assert.equal(applyButton().props.disabled, true, 'the current layout still cannot be adopted again')
  assert.deepEqual(events, [], 'reading current-layout guidance does not emit an action')
  state.interactions.push(...growth.ROOM_GROWTH_INTERACTIONS)
  state.selected.push('wall-sprig')
  await vue.nextTick()
  await viewCatalog()
  assert.equal(planner.decorationLayoutCatalog(state, 'compact')[0].changedCount, 1)
  state.selected.splice(0)
  await vue.nextTick()
  await viewCatalog()
  assert.equal(planner.decorationLayoutCatalog(state, 'compact')[0].changedCount, 0)
  assert.deepEqual(events, [], 'nested reactive inventory changes only refresh read-only conditions and impacts')
  props.selectedLayout = 'original'
  state.interactions = []
  state.selected = []
  await vue.nextTick()
  assert.match(allNodes().find(value => value.props['data-current-decoration-summary'] !== undefined).children[0].text, /已摆放 0 · 已收起 0 · 未解锁 3/)
  assert.match(textContent(), /真实物件互动 0\/2 种，未满足/)
  state.interactions = ['cat', 'tea', 'curtain', 'art']
  state.selected = ['wall-sprig']
  await vue.nextTick()
  const previewButton = allNodes().find(value => value.props['data-decoration-plan-preview'] === 'airy')
  previewButton.props.onClick(click())
  await vue.nextTick()
  assert.match(textContent(), /采用条件/)
  assertConditionLabel('airy')
  assert.match(textContent(), /完整影响/)
  assert.match(textContent(), /一枝墙绿 已解锁.*已摆放，将移动到预演位置/)
  assert.match(textContent(), /小小置物架 已解锁.*已解锁但已收起，不占位置/)
  assert.match(textContent(), /柔软挂毯 未解锁.*未解锁，不占位置/)
  assert.match(textContent(), /点击下方按钮才会采用此布局/)
  assert.equal(allNodes().filter(value => value.props['data-impact']).length, 3)
  await viewCatalog()
  assert.deepEqual(events, [], 'viewing a catalog during preview does not apply it')
  applyButton().props.onClick(new TestMouseEvent())
  assert.deepEqual(events, [], 'synthetic apply remains rejected')
  applyButton().props.onClick(click())
  await vue.nextTick()
  assert.deepEqual(events, [['select-layout', 'airy']])
  assert.equal(props.selectedLayout, 'original', 'parent remains authoritative after emit')
  assert.equal(applyButton().props.disabled, true)
  assert.equal(applyButton().props['aria-describedby'], undefined, 'emitting the request clears the preview description')
  assert.equal(allNodes().find(value => value.props.class === 'conditions'), undefined, 'request clears the named preview conditions')
  props.selectedLayout = 'airy'
  await vue.nextTick()
  await viewCatalog()
  assert.match(catalogRows()[1].children[0].text, /当前布局/)
  for (const update of [{ theme: 'winter' }, { disabled: true }, { disabled: false, visible: false }, { visible: true }]) {
    Object.assign(props, update)
    await vue.nextTick()
    await viewCatalog()
    assert.equal(applyButton().props.disabled, true)
    assert.deepEqual(events, [['select-layout', 'airy']])
  }
  const section = allNodes().find(value => value.props['data-decoration-planner'] !== undefined)
  const compactPreviewButton = allNodes().find(value => value.props['data-decoration-plan-preview'] === 'compact')
  for (const invalidate of [
    async () => { props.visible = false; await vue.nextTick(); props.visible = true },
    async () => { props.disabled = true; await vue.nextTick(); props.disabled = false },
    async () => { props.theme = 'spring' },
    async () => {
      document.hidden = true
      listeners.get('visibilitychange')()
      await vue.nextTick()
      document.hidden = false
      listeners.get('visibilitychange')()
    },
  ]) {
    compactPreviewButton.props.onClick(click())
    await vue.nextTick()
    assert.equal(compactPreviewButton.props['aria-pressed'], true)
    assertConditionLabel('compact')
    await invalidate()
    await vue.nextTick()
    await viewCatalog()
    assert.equal(compactPreviewButton.props['aria-pressed'], false, 'invalidated previews never return with eligibility')
    assert.equal(allNodes().find(value => value.props.class === 'conditions'), undefined, 'invalidation removes the preview conditions and label')
    assert.equal(allNodes().some(value => ['comparison', 'impact-summary'].includes(value.props.class)), false,
      'invalidation removes both the layout-specific impact list and its description')
    assert.equal(applyButton().props.disabled, true)
    applyButton().props.onClick(click())
    assert.deepEqual(events, [['select-layout', 'airy']], 'summary viewing cannot restore or apply an invalidated preview')
  }
  compactPreviewButton.props.onClick(click())
  await vue.nextTick()
  assert.equal(compactPreviewButton.props['aria-pressed'], true)
  assert.equal(applyButton().props.disabled, false)
  section.props.onCompositionstart({ stopPropagation() {} })
  await vue.nextTick()
  assert.equal(compactPreviewButton.props['aria-pressed'], false, 'composition start immediately clears an active preview')
  assert.equal(applyButton().props.disabled, true)
  assert.deepEqual(events, [['select-layout', 'airy']], 'composition start cannot apply the active preview')
  section.props.onCompositionend({ stopPropagation() {} })
  await vue.nextTick()
  applyButton().props.onClick(click())
  await vue.nextTick()
  assert.equal(compactPreviewButton.props['aria-pressed'], false, 'composition end does not restore a cleared preview')
  assert.equal(applyButton().props.disabled, true)
  assert.deepEqual(events, [['select-layout', 'airy']], 'composition end cannot replay the cleared apply')
  compactPreviewButton.props.onClick(click())
  await vue.nextTick()
  assert.equal(compactPreviewButton.props['aria-pressed'], true, 'a new trusted selection is required')
  applyButton().props.onClick(click())
  await vue.nextTick()
  assert.deepEqual(events, [['select-layout', 'airy'], ['select-layout', 'compact']])
  app.unmount()
  assert.equal(listeners.size, 0, 'renderer unmount removes the visibility listener')
})

test('component keyboard guard isolates room movement while preserving native Tab/Escape and IME safety', () => {
  const control = panel()
  const tab = key('Tab')
  control.result.guardKeyboard(tab)
  assert.equal(tab.stopped, false)
  assert.equal(tab.prevented, false)
  const escapeWithoutDraft = key('Escape')
  control.result.guardKeyboard(escapeWithoutDraft)
  assert.equal(escapeWithoutDraft.stopped, false)
  assert.equal(escapeWithoutDraft.prevented, false)

  control.result.selectPreview(click(), 'airy')
  const cancelDraft = key('Escape')
  control.result.guardKeyboard(cancelDraft)
  assert.equal(control.result.previewLayout.value, null)
  assert.equal(cancelDraft.stopped, true)
  assert.equal(cancelDraft.prevented, true)
  const escapeAfterCancel = key('Escape')
  control.result.guardKeyboard(escapeAfterCancel)
  assert.equal(escapeAfterCancel.stopped, false, 'a later Escape bubbles to the enclosing menu')
  assert.equal(escapeAfterCancel.prevented, false)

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
  assert.match(source, /layout-miniature/)
  assert.match(source, /sampleFurnitureLayout\(id\)/)
  assert.match(descriptor.styles[0].content, /\.layout-ornament/)
  const css = descriptor.styles[0].content
  assert.deepEqual(compileStyle({ source: css, filename: filename.pathname, id: 'planner-test', scoped: true }).errors, [])
  assert.match(css, /\.preview-diptych\s*\{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/)
  assert.match(css, /max-width: 360px[^}]*\.preview-diptych\s*\{ grid-template-columns: 1fr;/)
  assert.match(css, /data-layout-frame='candidate'[^}]*border-style: dashed/)
  assert.doesNotMatch(css, /animation\s*:|transition\s*:/, 'comparison has no motion or delayed state')
  assert.match(source, /选择布局仅建立预演，采用仍需另一次可信点击确认/)
  assert.match(source, /@compositionstart\.stop/)
  assert.match(source, /watch\(\(\) => \[props\.state, props\.selectedLayout, props\.theme, props\.disabled, props\.visible\], clearPreview\)/)
  assert.match(source, /onBeforeUnmount\(clearPreview\)/)
  assert.match(descriptor.styles[0].content, /min-width: 44px; min-height: 44px/)
  assert.doesNotMatch(source + modelSource, /localStorage|sessionStorage|indexedDB|fetch\s*\(|sendBeacon|telemetry|three|setTimeout|setInterval|requestAnimationFrame|new\s+Image/)
  assert.doesNotMatch(descriptor.template.content, /v-html|contenteditable|<(?:input|textarea|form|dialog|Teleport)\b/)
})
