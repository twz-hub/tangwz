import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileStyle, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as journey from '../src/nest/visitor-journey.ts'
import * as route from '../src/nest/visitor-journey-route.ts'

const componentPath = new URL('../src/components/NestVisitorJourney.vue', import.meta.url)
const routePath = new URL('../src/nest/visitor-journey-route.ts', import.meta.url)
const source = readFileSync(componentPath, 'utf8')
const routeSource = readFileSync(routePath, 'utf8')
const parsed = parse(source, { filename: componentPath.pathname })
assert.deepEqual(parsed.errors, [])
const compiled = ts.transpileModule(compileScript(parsed.descriptor, { id: 'visitor-journey-test', inlineTemplate: true }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }, reportDiagnostics: true,
})
assert.deepEqual(compiled.diagnostics, [])

class TestMouseEvent extends Event {
  constructor(type = 'click', trusted = true) { super(type, { cancelable: true }); Object.defineProperty(this, 'isTrusted', { value: trusted }) }
}
class TestInputEvent extends Event {
  constructor(trusted = true) { super('input', { cancelable: true, bubbles: true }); Object.defineProperty(this, 'isTrusted', { value: trusted }) }
}
const click = (trusted = true) => new TestMouseEvent('click', trusted)
const keyboardClick = () => Object.defineProperty(click(), 'detail', { value: 0 })
const keyEvent = (type, key, options = {}) => {
  const event = new Event(type, { cancelable: true })
  for (const [name, value] of Object.entries({ key, isComposing: false, keyCode: 0, repeat: false, ...options })) {
    Object.defineProperty(event, name, { value })
  }
  return event
}
const currentTarget = (event, button) => Object.defineProperties(event, { currentTarget: { value: button }, target: { value: button } })
const delegated = (event, button, surface) => Object.defineProperties(event, { currentTarget: { value: surface }, target: { value: button } })
const isRouteControl = (node, action, id) => node.props['data-route-action'] === action && (id === undefined || node.props['data-route-id'] === id)

function mount(initialState = journey.createVisitorJourneyState(), initialProps = {}) {
  const node = type => vue.markRaw({ type, text: '', children: [], props: {}, parent: null, open: false,
    getAttribute(name) { const value = this.props?.[name]; return value === undefined ? null : String(value) },
    querySelectorAll(selector) { return selector === 'input' ? this.children.flatMap(child => child.type === 'input' ? [child] : child.querySelectorAll?.(selector) ?? []) : [] },
    closest(selector) { return selector === this.type ? this : this.parent?.closest(selector) ?? null },
    get disabled() { return this.props.disabled === true }, get tagName() { return this.type.toUpperCase() },
    focus() { document.activeElement = this },
    contains(target) { return this === target || this.children.some(child => child.contains?.(target)) },
    querySelector(selector) { return selector === 'summary' ? this.children.find(child => child.type === 'summary') ?? this.children.map(child => child.querySelector?.(selector)).find(Boolean) : selector === 'input' || selector === '[data-route-import]' ? this.querySelectorAll('input').find(child => selector === 'input' || child.props['data-route-import'] !== undefined) ?? null : null } })
  const root = node('root')
  const renderer = vue.createRenderer({
    createElement: node, createText: text => Object.assign(node('#text'), { text }), createComment: text => Object.assign(node('#comment'), { text }),
    setText(value, text) { value.text = text }, setElementText(value, text) { value.text = text; value.children = [] },
    patchProp(value, key, _old, next) { value.props[key] = next },
    setScopeId(value, id) { (value.scopeIds ??= new Set()).add(id) },
    parentNode: value => value.parent, nextSibling(value) { const siblings = value.parent?.children ?? []; return siblings[siblings.indexOf(value) + 1] ?? null },
    insert(value, parent, anchor = null) { if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1); value.parent = parent; const index = anchor ? parent.children.indexOf(anchor) : -1; parent.children.splice(index < 0 ? parent.children.length : index, 0, value) },
    remove(value) { if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1); value.parent = null },
  })
  const listeners = new Map()
  const document = { hidden: false, activeElement: null, addEventListener(name, fn) { listeners.set(name, fn) }, removeEventListener(name, fn) { if (listeners.get(name) === fn) listeners.delete(name) } }
  const module = { exports: {} }
  const context = { module, exports: module.exports, document, MouseEvent: TestMouseEvent,
    require(name) { if (name === 'vue') return vue; if (name === '@/nest/visitor-journey') return journey; if (name === '@/nest/visitor-journey-route') return route; if (name === '@/nest/visitor-reaction') return {}; assert.fail(`Unexpected import ${name}`) } }
  for (const name of ['fetch', 'localStorage', 'sessionStorage', 'setTimeout', 'setInterval', 'requestAnimationFrame']) Object.defineProperty(context, name, { get() { assert.fail(`unexpected ${name}`) } })
  vm.runInNewContext(compiled.outputText, context)
  module.exports.default.__scopeId = 'data-v-journey-test'
  const props = vue.reactive({ state: initialState, sessionToken: initialState.sessionToken, sceneGeneration: initialState.sceneGeneration, visible: true, disabled: false, ...initialProps })
  const emitted = []
  const app = renderer.createApp({ render: () => vue.h(module.exports.default, { ...props, onReact: (...args) => emitted.push(args) }) })
  app.mount(root)
  const all = (value = root) => [value, ...value.children.flatMap(child => all(child))]
  const text = value => value.text + value.children.map(text).join('')
  const buttons = () => all().filter(value => value.type === 'button')
  const byLabel = label => buttons().find(button => text(button).trim() === label)
  const rewardButton = id => all().find(value => value.props['data-journey-reward'] === id)?.children.flatMap(child => all(child)).find(value => value.type === 'button')
  const selectedKeepsake = () => all().find(value => value.props.class === 'keepsake')
  return { app, props, emitted, document, listeners, all, text: () => text(root), buttons, byLabel, rewardButton, selectedKeepsake }
}

const complete = (state, revision, kind, extra = {}) => journey.reduceVisitorJourney(state, { type: 'completion', sessionToken: state.sessionToken, sceneGeneration: state.sceneGeneration, revision, kind, eligible: true, ...extra })

test('journey reducer counts only current-scene genuine completion categories and consumes stale or ineligible revisions', () => {
  let state = journey.createVisitorJourneyState(4, 10)
  const before = state
  state = journey.reduceVisitorJourney(state, { type: 'completion', sessionToken: state.sessionToken, sceneGeneration: 3, revision: 11, kind: 'cat', eligible: true })
  assert.equal(state, before)
  state = journey.reduceVisitorJourney(state, { type: 'completion', sessionToken: state.sessionToken, sceneGeneration: 4, revision: 11, kind: 'cat', eligible: false, text: 'secret', identity: 'visitor' })
  assert.deepEqual(state.categories, [])
  assert.equal(state.lastRevision, 11)
  const consumed = state
  assert.equal(journey.reduceVisitorJourney(state, { type: 'completion', sessionToken: state.sessionToken, sceneGeneration: 4, revision: 11, kind: 'feed', eligible: true }), consumed)
  state = complete(state, 12, 'cat', { text: 'arbitrary text', identity: 'private', message: 'hello' })
  assert.deepEqual(state.categories, ['pet'])
  assert.equal('text' in state, false)
  state = complete(state, 13, 'feed')
  state = complete(state, 14, 'wand')
  state = complete(state, 15, 'yarn')
  state = complete(state, 16, 'tea')
  state = complete(state, 17, 'tea')
  state = complete(state, 18, 'curtain')
  assert.deepEqual(state.categories, ['pet', 'feed', 'play', 'objects'])
  assert.deepEqual(state.objects, ['tea', 'curtain'])
  assert.equal(journey.visitorJourneyRewards(state).filter(item => item.earned).length, 3)
  assert.equal(Object.isFrozen(state) && Object.isFrozen(state.categories) && Object.isFrozen(state.objects), true)
  const next = journey.reduceVisitorJourney(state, { type: 'scene', sceneGeneration: 5, revision: 0 })
  assert.equal(next.sceneGeneration, 5)
  assert.deepEqual(next.categories, state.categories, 'scene rebuild keeps visit-local facts')
  assert.equal(journey.reduceVisitorJourney(next, { type: 'completion', sessionToken: state.sessionToken, sceneGeneration: 4, revision: 19, kind: 'fire', eligible: true }), next)
  const newVisit = journey.reduceVisitorJourney(next, { type: 'session', sessionToken: 1, sceneGeneration: 5, revision: 0 })
  assert.equal(newVisit.sessionToken, 1)
  assert.deepEqual(newVisit.categories, [])
  assert.deepEqual(newVisit.objects, [])
  assert.equal(journey.reduceVisitorJourney(newVisit, { type: 'completion', sessionToken: 0, sceneGeneration: 5, revision: 1, kind: 'cat', eligible: true }), newVisit)
})

test('visit rewards have fixed thresholds and map to fixed mood enums only', () => {
  let state = journey.createVisitorJourneyState(1)
  assert.equal(journey.visitorJourneyRewards(state).some(item => item.earned), false)
  assert.equal(journey.visitorJourneyMood(state, 'arrival'), null)
  state = complete(state, 1, 'cat')
  assert.equal(journey.visitorJourneyMood(state, 'arrival'), 'curious')
  assert.equal(journey.visitorJourneyMood(state, 'companion'), null)
  state = complete(state, 2, 'cat')
  assert.equal(journey.visitorJourneyMood(state, 'companion'), null)
  state = complete(state, 3, 'feed')
  assert.equal(journey.visitorJourneyMood(state, 'companion'), 'affectionate')
  state = complete(state, 4, 'wand')
  state = complete(state, 5, 'tea')
  state = complete(state, 6, 'tea')
  assert.equal(journey.visitorJourneyMood(state, 'whole-visit'), null, 'one distinct object cannot satisfy two-object threshold')
  state = complete(state, 7, 'curtain')
  assert.equal(journey.visitorJourneyMood(state, 'whole-visit'), 'calm')
  assert.equal(journey.visitorJourneyMood(state, 'arbitrary text'), null)
})

test('panel requires trusted current-session events; reactions carry fixed mood only and stale handlers expire', async t => {
  const state = ['cat', 'feed', 'wand', 'tea', 'curtain'].reduce((current, kind, index) => complete(current, index + 1, kind), journey.createVisitorJourneyState(8))
  const panel = mount(state)
  t.after(() => panel.app.unmount())
  assert.match(panel.text(), /摸摸麦麦 · 已体验/)
  assert.match(panel.text(), /屋里风物 · 已体验/)
  assert.match(panel.text(), /全部都是自选体验/)
  const card = panel.rewardButton('whole-visit')
  assert.ok(card)
  card.props.onClick(click(false))
  assert.equal(panel.text().includes('满屋星笺 · 离页清空'), false)
  card.props.onClick(click())
  await vue.nextTick()
  assert.match(panel.text(), /满屋星笺 · 离页清空/)
  const action = panel.byLabel('请求：安静陪伴')
  assert.ok(action)
  const staleHandler = action.props.onClick
  staleHandler(click(false))
  assert.equal(panel.emitted.length, 0)
  staleHandler(click())
  assert.equal(panel.emitted.length, 1)
  const [event, mood, sessionToken, generation] = panel.emitted[0]
  assert.equal(event.isTrusted, true)
  assert.equal(mood, 'calm')
  assert.equal(sessionToken, 0)
  assert.equal(generation, 8)
  assert.equal(panel.emitted[0].length, 4, 'the event contains no note or visitor identity payload')
  await vue.nextTick()
  assert.equal(panel.byLabel('请求：安静陪伴').props.disabled, true)
  panel.props.sessionToken++
  await vue.nextTick()
  assert.equal(panel.text().includes('满屋星笺 · 离页清空'), false)
  staleHandler(click())
  assert.equal(panel.emitted.length, 1)
  assert.deepEqual([...panel.listeners.keys()], ['visibilitychange'])
})

test('hide, disable, scene generation and unmount clear selected keepsakes without replay', async () => {
  const state = ['cat', 'feed'].reduce((value, kind, index) => complete(value, index + 1, kind), journey.createVisitorJourneyState(2))
  for (const change of [panel => { panel.props.visible = false }, panel => { panel.props.disabled = true }, panel => { panel.props.sceneGeneration = 3; panel.props.state = journey.reduceVisitorJourney(panel.props.state, { type: 'scene', sceneGeneration: 3, revision: 0 }) }]) {
    const panel = mount(state)
    const reward = panel.rewardButton('companion')
    reward.props.onClick(click())
    await vue.nextTick()
    assert.ok(panel.selectedKeepsake())
    change(panel)
    await vue.nextTick()
    assert.equal(panel.selectedKeepsake(), undefined)
    reward.props.onClick(click())
    assert.equal(panel.selectedKeepsake(), undefined)
    panel.app.unmount()
    assert.equal(panel.listeners.size, 0)
  }
  const panel = mount(state)
  const reward = panel.rewardButton('companion')
  reward.props.onClick(click())
  await vue.nextTick()
  panel.document.hidden = true
  panel.listeners.get('visibilitychange')()
  await vue.nextTick()
  assert.equal(panel.selectedKeepsake(), undefined)
  panel.app.unmount()
  assert.equal(panel.listeners.size, 0)
})

test('route presets and custom lists are fixed, bounded projections of real visit facts', () => {
  assert.deepEqual(route.VISITOR_JOURNEY_ROUTE_PRESETS.map(item => item.id), ['company', 'quiet', 'room'])
  assert.ok(route.VISITOR_JOURNEY_ROUTE_PRESETS.every(item => item.stops.length >= 1 && item.stops.length <= route.VISITOR_JOURNEY_ROUTE_LIMIT))
  let facts = journey.createVisitorJourneyState(7, 0, 4)
  const preset = route.createVisitorJourneyRoute('company')
  assert.deepEqual(preset.stops, ['pet', 'feed', 'play'])
  assert.equal(Object.isFrozen(preset) && Object.isFrozen(preset.stops), true)
  let view = route.visitorJourneyRouteView(preset, facts)
  assert.equal(view.completed, 0)
  assert.equal(view.rows.length - view.completed, 3)
  assert.equal(view.rows.find(row => !row.completed).id, 'pet')
  assert.match(view.summary, /下一项自选建议：摸摸麦麦/)

  // Real facts may arrive in any order and do not imply a prescribed itinerary.
  for (const [revision, kind] of [[1, 'feed'], [2, 'tea'], [3, 'wand'], [4, 'cat'], [5, 'tea'], [6, 'yarn']]) {
    facts = complete(facts, revision, kind)
  }
  view = route.visitorJourneyRouteView(preset, facts)
  assert.equal(view.completed, 3)
  assert.equal(view.rows.length - view.completed, 0)
  assert.equal(view.rows.find(row => !row.completed), undefined)
  assert.match(view.summary, /所选项目都已体验/)
  assert.deepEqual(view.rows.map(row => row.completed), [true, true, true])
  assert.deepEqual([...route.visitorJourneyRouteView(preset, facts).rows.map(row => row.id)], ['pet', 'feed', 'play'])

  const quiet = route.createVisitorJourneyRoute('quiet')
  const quietView = route.visitorJourneyRouteView(quiet, facts)
  assert.deepEqual([...quietView.rows.map(row => [row.id, row.completed])], [['tea', true], ['curtain', false], ['art', false]])
  assert.equal(quietView.rows.find(row => !row.completed).id, 'curtain')
  assert.match(quietView.summary, /下一项自选建议：看看窗帘/)
  assert.equal(quietView.rows.find(row => row.id === 'tea').entrance, '更多互动「喝杯热茶」')
  assert.equal(quietView.rows.some(row => row.id === 'unknown'), false)
})

test('route edits are immutable, unique, bounded, reorderable and cannot change visit facts', () => {
  let current = route.createVisitorJourneyRoute('company')
  assert.equal(route.applyVisitorJourneyRouteAction(current, 'unsupported', 'pet'), null)
  assert.equal(route.applyVisitorJourneyRouteAction(current, 'move', 'pet', 0), null)
  const original = current
  current = route.applyVisitorJourneyRouteAction(current, 'toggle', 'tea')
  current = route.applyVisitorJourneyRouteAction(current, 'toggle', 'fire')
  assert.equal(route.applyVisitorJourneyRouteAction(current, 'toggle', 'art'), null, 'the fifth-stop cap rejects a sixth item')
  current = route.applyVisitorJourneyRouteAction(current, 'toggle', 'pet')
  assert.equal(current.presetId, 'custom')
  assert.deepEqual(current.stops, ['feed', 'play', 'tea', 'fire'])
  assert.deepEqual(original.stops, ['pet', 'feed', 'play'], 'edits never mutate preset snapshots')
  current = route.applyVisitorJourneyRouteAction(current, 'toggle', 'art')
  assert.equal(current.stops.length, route.VISITOR_JOURNEY_ROUTE_LIMIT)
  assert.equal(route.applyVisitorJourneyRouteAction(current, 'toggle', 'curtain'), null)
  const facts = journey.createVisitorJourneyState(3)
  const beforeFacts = JSON.stringify(facts)
  assert.deepEqual(route.applyVisitorJourneyRouteAction(current, 'move', 'feed', 1).stops.slice(0, 2), ['play', 'feed'])
  assert.equal(route.applyVisitorJourneyRouteAction(current, 'move', 'art', 1), null, 'last row cannot move beyond the list')
  assert.equal(route.applyVisitorJourneyRouteAction(current, 'move', 'absent', -1), null)
  assert.equal(route.applyVisitorJourneyRouteAction(current, 'move', 'feed', 0), null)
  assert.equal(route.applyVisitorJourneyRouteAction(current, 'move', 'feed', '1'), null)
  assert.equal(JSON.stringify(facts), beforeFacts)
  const custom = route.applyVisitorJourneyRouteAction(current, 'move', 'art', -1)
  assert.deepEqual(custom.stops, ['feed', 'play', 'tea', 'art', 'fire'])
  assert.equal(Object.isFrozen(custom.stops), true)

  assert.equal(route.createVisitorJourneyRoute('__proto__'), null)
  assert.equal(route.visitorJourneyRouteView({ presetId: 'company', stops: ['pet', 'pet'] }, facts), null)
  assert.equal(route.visitorJourneyRouteView({ presetId: 'company', stops: ['pet', 'feed'] }, facts), null)
  assert.equal(route.visitorJourneyRouteView({ presetId: 'custom', stops: ['pet', 'feed', 'play', 'tea', 'fire', 'art'] }, facts), null)
  assert.equal(route.visitorJourneyRouteView({ presetId: 'custom', stops: ['pet', 'feed', 'play', 'tea', 'fire'] }, { ...facts, objects: ['tea', 'tea'] }), null)
  assert.equal(route.visitorJourneyRouteView({ presetId: 'custom', stops: ['pet'] }, { ...facts, categories: ['pet', 'objects'] }), null)
  assert.equal(route.visitorJourneyRouteView({ presetId: 'custom', stops: ['pet'] }, { ...facts, lastRevision: -1 }), null)
  const throwing = new Proxy([], { get() { throw new Error('malformed route') } })
  assert.equal(route.visitorJourneyRouteView({ presetId: 'custom', stops: throwing }, facts), null)
  const malformedFacts = new Proxy({}, { get() { throw new Error('malformed facts') } })
  assert.equal(route.visitorJourneyRouteView({ presetId: 'custom', stops: ['pet'] }, malformedFacts), null)
  assert.equal(route.visitorJourneyRouteView({ presetId: 'custom', stops: throwing }, facts), null)
  let getterReads = 0
  const accessorRoute = Object.defineProperty({ stops: ['pet'] }, 'presetId', { enumerable: true, get() { getterReads++; return 'custom' } })
  assert.equal(route.visitorJourneyRouteView(accessorRoute, facts), null)
  assert.equal(getterReads, 0, 'untrusted getters are rejected without evaluation')
  assert.equal(route.visitorJourneyRouteView({ presetId: 'custom', stops: ['pet'], extra: true }, facts), null)
  const extraStops = ['pet']; extraStops.note = 'invalid'
  assert.equal(route.visitorJourneyRouteView({ presetId: 'custom', stops: extraStops }, facts), null)
  assert.equal(route.visitorJourneyRouteView(null, facts), null)

  const single = Object.freeze({ presetId: 'custom', stops: Object.freeze(['tea']) })
  assert.equal(route.applyVisitorJourneyRouteAction(single, 'toggle', 'tea'), null, 'the last selected stop cannot be removed')
  assert.equal(route.visitorJourneyRouteView(single, facts).rows.length, 1)
  assert.equal(route.visitorJourneyRouteView(current, facts).rows.length, route.VISITOR_JOURNEY_ROUTE_LIMIT)
  for (const malformed of [[], new Array(2), ['pet', , 'feed'], ['pet', '__proto__'], ['pet', 'pet']]) {
    assert.equal(route.visitorJourneyRouteView({ presetId: 'custom', stops: malformed }, facts), null)
  }
  for (const malformed of [{ ...facts, categories: new Array(1) }, { ...facts, objects: new Array(1) },
    { ...facts, sessionToken: NaN }, { ...facts, sceneGeneration: '3' },
    { ...facts, categories: [], objects: ['tea'] }]) {
    assert.equal(route.visitorJourneyRouteView(single, malformed), null)
  }
  const foreign = vm.runInNewContext('({presetId:"custom", stops:["tea", "pet"]})')
  const foreignView = route.visitorJourneyRouteView(foreign, facts)
  assert.deepEqual([...foreignView.rows.map(row => row.id)], ['tea', 'pet'])
  assert.equal(Object.isFrozen(foreignView) && Object.isFrozen(foreignView.rows) && foreignView.rows.every(Object.isFrozen), true)
})

test('route snapshots reject array accessors and hidden extras without invoking getters or iterators', () => {
  const facts = journey.createVisitorJourneyState()
  let reads = 0
  const accessor = ['pet']
  Object.defineProperty(accessor, '0', { enumerable: true, get() { reads++; return 'pet' } })
  const ownIterator = ['pet']
  Object.defineProperty(ownIterator, Symbol.iterator, { get() { reads++; throw new Error('must not iterate input') } })
  const hidden = ['pet']
  Object.defineProperty(hidden, 'extra', { value: 'not route data' })
  const inherited = new Array(1)
  Object.setPrototypeOf(inherited, { 0: 'pet' })
  const extraSymbol = Object.assign(['pet'], { [Symbol('extra')]: true })
  for (const stops of [accessor, ownIterator, hidden, inherited, extraSymbol]) {
    const value = { presetId: 'custom', stops }
    assert.equal(route.visitorJourneyRouteView(value, facts), null)
    assert.equal(route.applyVisitorJourneyRouteAction(value, 'toggle', 'tea'), null)
  }
  const safe = { presetId: 'custom', stops: ['pet'] }
  const badFacts = { ...facts, categories: accessor }
  assert.equal(route.visitorJourneyRouteView(safe, badFacts), null)
  const symbolRecord = { ...safe, [Symbol('extra')]: true }
  assert.equal(route.visitorJourneyRouteView(symbolRecord, facts), null)
  const hiddenRecord = Object.defineProperty({ ...safe }, 'extra', { value: true })
  assert.equal(route.visitorJourneyRouteView(hiddenRecord, facts), null)
  const throwing = new Proxy(['pet'], { ownKeys() { throw new Error('descriptor unavailable') } })
  assert.equal(route.visitorJourneyRouteView({ ...safe, stops: throwing }, facts), null)
  const inheritedIterator = ['pet']
  Object.setPrototypeOf(inheritedIterator, { [Symbol.iterator]() { reads++; throw new Error('not called') } })
  assert.equal(route.visitorJourneyRouteView({ ...safe, stops: inheritedIterator }, facts).rows[0].id, 'pet')
  assert.equal(reads, 0)
})

test('route view exposes its immutable item count', () => {
  const facts = journey.createVisitorJourneyState()
  assert.equal(route.visitorJourneyRouteView({ presetId: 'custom', stops: ['tea'] }, facts).count, 1)
  assert.equal(route.visitorJourneyRouteView(route.createVisitorJourneyRoute('room'), facts).count, 5)
  assert.equal(Object.isFrozen(route.visitorJourneyRouteView(route.createVisitorJourneyRoute('room'), facts)), true)
})

test('route interaction stays inside the collapsed visit panel and cannot request or write scene actions', async t => {
  const state = ['cat', 'tea'].reduce((value, kind, index) => complete(value, index + 1, kind), journey.createVisitorJourneyState(9, 0, 2))
  const panel = mount(state)
  t.after(() => panel.app.unmount())
  const routeDisclosure = panel.all().find(value => value.props['data-journey-route'] !== undefined)
  assert.ok(routeDisclosure)
  assert.equal(routeDisclosure.open, false, 'the route starts collapsed')
  routeDisclosure.open = true
  routeDisclosure.props.onToggle({ currentTarget: routeDisclosure })
  await vue.nextTick()
  assert.match(panel.text(), /自选探访小径/)
  assert.match(panel.text(), /已体验 1\/3 项/)
  assert.match(panel.text(), /下一项自选建议：喂一口饭/)
  assert.match(panel.text(), /顺序自选/)
  assert.match(panel.text(), /不自动移动\/互动/)

  const routeActionHandler = routeDisclosure.props.onClick
  const presetButton = id => panel.all().find(value => isRouteControl(value, 'preset', id))
  const routeClick = button => routeDisclosure.props.onClick(delegated(click(), button, routeDisclosure))
  assert.ok(presetButton('company'))
  const choices = panel.all().filter(value => isRouteControl(value, 'toggle'))
  assert.equal(choices.length, 7)
  assert.equal(choices.filter(value => value.props['aria-pressed'] === true).length, 3)
  assert.ok(choices.every(value => typeof value.props.disabled === 'boolean'))
  assert.equal(choices.every(value => value.props.onClick === undefined), true, 'route controls delegate to the enclosing disclosure')
  assert.equal(routeDisclosure.props.onClick, routeActionHandler, 'the route disclosure owns the shared versioned click handler')
  assert.ok(panel.all().filter(value => !value.type.startsWith('#') && value.type !== 'root').every(value => value.scopeIds?.has('data-v-journey-test')),
    'rendered native descendants retain the parent scoped-style context')
  const stalePresetButton = presetButton('quiet')
  const stalePreset = routeDisclosure.props.onClick
  stalePreset(delegated(click(false), stalePresetButton, routeDisclosure))
  assert.equal(presetButton('company').props['aria-pressed'], true)
  stalePreset(delegated(click(), stalePresetButton, routeDisclosure))
  await vue.nextTick()
  assert.equal(presetButton('quiet').props['aria-pressed'], true)
  assert.match(panel.text(), /看看窗帘/)
  assert.equal(panel.emitted.length, 0, 'route controls never emit the existing cat reaction event')

  const oldChoice = panel.all().find(value => isRouteControl(value, 'toggle', 'fire'))
  const oldToggle = routeDisclosure.props.onClick
  const prevented = click()
  prevented.preventDefault()
  assert.equal(prevented.defaultPrevented, true)
  oldToggle(delegated(prevented, oldChoice, routeDisclosure))
  await vue.nextTick()
  assert.equal(panel.all().find(value => isRouteControl(value, 'toggle', 'fire')).props['aria-pressed'], false,
    'prevented events cannot edit a temporary route')
  const composing = click()
  Object.defineProperty(composing, 'isComposing', { value: true })
  oldToggle(delegated(composing, oldChoice, routeDisclosure))
  await vue.nextTick()
  assert.equal(panel.all().find(value => isRouteControl(value, 'toggle', 'fire')).props['aria-pressed'], false,
    'IME composition events cannot edit a temporary route')
  oldToggle(delegated(click(), oldChoice, routeDisclosure))
  await vue.nextTick()
  assert.equal(panel.all().find(value => isRouteControl(value, 'toggle', 'fire')).props['aria-pressed'], true)
  assert.notEqual(routeDisclosure.props.onClick, oldToggle, 'the bound listener is replaced with each route snapshot')
  oldToggle(delegated(click(), oldChoice, routeDisclosure))
  await vue.nextTick()
  assert.equal(panel.all().find(value => isRouteControl(value, 'toggle', 'fire')).props['aria-pressed'], true,
    'a captured handler cannot toggle a second time after its route snapshot changes')

  const beforeFacts = JSON.stringify(panel.props.state)
  assert.match(panel.text(), /下一项自选建议：看看窗帘/)
  assert.equal(panel.buttons().some(value => textOf(value).includes('建议')), false, 'the next-item suggestion is informational, not an action')
  const initialRows = panel.all().filter(value => value.props['data-journey-route-stop'] !== undefined)
  assert.deepEqual(initialRows.map(value => value.props['data-journey-route-stop']), ['tea', 'curtain', 'art', 'fire'])
  const artRow = initialRows.find(value => value.props['data-journey-route-stop'] === 'art')
  routeClick(panel.all(artRow).find(value => isRouteControl(value, 'move', 'art') && value.props['data-route-direction'] === -1))
  await vue.nextTick()
  const reorderedRows = panel.all().filter(value => value.props['data-journey-route-stop'] !== undefined)
  assert.deepEqual(reorderedRows.map(value => value.props['data-journey-route-stop']), ['tea', 'art', 'curtain', 'fire'])
  assert.match(panel.text(), /下一项自选建议：换幅挂画/)
  assert.equal(JSON.stringify(panel.props.state), beforeFacts, 'reading or reordering the next suggestion changes no completion')
  assert.equal(panel.emitted.length, 0, 'route controls never emit the existing cat reaction event')

  panel.props.state = complete(panel.props.state, 4, 'curtain')
  await vue.nextTick()
  const curtainRow = panel.all().find(value => value.props['data-journey-route-stop'] === 'curtain')
  assert.match(textOf(curtainRow), /已体验/)
  assert.match(panel.text(), /下一项自选建议：换幅挂画/)
  assert.equal(panel.emitted.length, 0, 'only the genuine fact state can mark an itinerary item complete')
})

test('route collapse, menu invalidation, hiding and unmount reject detached controls and clear the temporary list', async t => {
  const state = ['cat', 'feed', 'tea'].reduce((value, kind, index) => complete(value, index + 1, kind), journey.createVisitorJourneyState(5))
  const panel = mount(state)
  const disclosure = panel.all().find(value => value.props['data-journey-route'] !== undefined)
  disclosure.open = true
  disclosure.props.onToggle({ currentTarget: disclosure })
  await vue.nextTick()
  const oldButton = panel.all().find(value => isRouteControl(value, 'preset', 'quiet'))
  const oldHandler = disclosure.props.onClick
  panel.document.activeElement = oldButton
  disclosure.open = false
  disclosure.props.onToggle({ currentTarget: disclosure })
  await vue.nextTick()
  assert.equal(panel.document.activeElement, disclosure.children.find(value => value.type === 'summary'),
    'collapsing a focused route restores focus to its disclosure summary')
  oldHandler(delegated(click(), oldButton, disclosure))
  assert.equal(panel.all().some(value => isRouteControl(value, 'preset')), false)
  assert.equal(panel.emitted.length, 0)

  disclosure.open = true
  disclosure.props.onToggle({ currentTarget: disclosure })
  await vue.nextTick()
  const hiddenButton = panel.all().find(value => isRouteControl(value, 'preset', 'quiet'))
  const hiddenHandler = disclosure.props.onClick
  panel.document.hidden = true
  panel.listeners.get('visibilitychange')()
  await vue.nextTick()
  hiddenHandler(delegated(click(), hiddenButton, disclosure))
  assert.equal(panel.all().some(value => isRouteControl(value, 'preset')), false)
  assert.equal(panel.emitted.length, 0)

  panel.document.hidden = false
  panel.listeners.get('visibilitychange')()
  await vue.nextTick()
  panel.props.visible = false
  await vue.nextTick()
  assert.equal(panel.all().some(value => value.props['data-journey-route'] !== undefined), false)
  panel.app.unmount()
  assert.equal(panel.listeners.size, 0)
})

test('route controls expire on disable, session, scene, facts and unmount without restoring old lists', async () => {
  const initial = journey.createVisitorJourneyState(12, 0, 3)
  for (const invalidate of [
    panel => { panel.props.disabled = true },
    panel => { panel.props.state = journey.reduceVisitorJourney(panel.props.state, { type: 'session', sessionToken: 4 }); panel.props.sessionToken = 4 },
    panel => { panel.props.state = journey.reduceVisitorJourney(panel.props.state, { type: 'scene', sceneGeneration: 13 }); panel.props.sceneGeneration = 13 },
  ]) {
    const panel = mount(initial)
    const disclosure = panel.all().find(value => value.props['data-journey-route'] !== undefined)
    disclosure.open = true
    disclosure.props.onToggle({ currentTarget: disclosure })
    await vue.nextTick()
    const staleButton = panel.all().find(value => isRouteControl(value, 'preset', 'quiet'))
    const stale = disclosure.props.onClick
    invalidate(panel)
    await vue.nextTick()
    stale(delegated(click(), staleButton, disclosure))
    assert.equal(disclosure.open, false)
    assert.equal(panel.all().some(value => isRouteControl(value, 'toggle')), false)
    panel.props.disabled = false
    await vue.nextTick()
    disclosure.open = true
    disclosure.props.onToggle({ currentTarget: disclosure })
    await vue.nextTick()
    assert.equal(panel.all().find(value => isRouteControl(value, 'preset', 'company')).props['aria-pressed'], true)
    const liveQuietButton = panel.all().find(value => isRouteControl(value, 'preset', 'quiet'))
    assert.equal(disclosure.contains(liveQuietButton), true)
    stale(delegated(click(), liveQuietButton, disclosure))
    await vue.nextTick()
    assert.equal(panel.all().find(value => isRouteControl(value, 'preset', 'company')).props['aria-pressed'], true)
    const staleFactsButton = panel.all().find(value => isRouteControl(value, 'toggle', 'tea'))
    const staleFacts = disclosure.props.onClick
    panel.props.state = complete(panel.props.state, 1, 'tea')
    await vue.nextTick()
    assert.equal(disclosure.contains(staleFactsButton), true, 'facts invalidation must reject a still-mounted control')
    staleFacts(delegated(click(), staleFactsButton, disclosure))
    await vue.nextTick()
    assert.equal(panel.all().find(value => isRouteControl(value, 'toggle', 'tea')).props['aria-pressed'], false)
    const detachedButton = panel.all().find(value => isRouteControl(value, 'preset', 'quiet'))
    const detached = disclosure.props.onClick
    panel.app.unmount()
    detached(delegated(click(), detachedButton, disclosure))
    assert.equal(panel.emitted.length, 0)
    assert.equal(panel.listeners.size, 0)
  }
})

test('route editor bounds immutable undo/redo history and branches only after a real edit', () => {
  const editor = route.createVisitorJourneyRouteEditor()
  const initial = editor.getState()
  assert.deepEqual(Object.keys(initial).sort(), ['redo', 'route', 'undo'])
  assert.deepEqual([initial.undo, initial.redo], [0, 0])
  assert.ok(Object.isFrozen(editor) && Object.isFrozen(initial) && Object.isFrozen(initial.route.stops))
  assert.equal(editor.apply('undo'), null)
  assert.equal(editor.apply('redo'), null)
  assert.equal(editor.apply('preset', 'company'), null)
  assert.equal(editor.getState(), initial, 'a no-op does not add an undo entry')
  const quiet = editor.apply('preset', 'quiet')
  const changed = editor.apply('toggle', 'fire')
  const moved = editor.apply('move', 'fire', -1)
  assert.deepEqual(moved.route.stops, ['tea', 'curtain', 'fire', 'art'])
  assert.deepEqual([moved.undo, moved.redo], [3, 0])
  const back = editor.apply('undo')
  assert.equal(back.route, changed.route)
  assert.deepEqual([back.undo, back.redo], [2, 1])
  assert.equal(editor.apply('move', 'tea', -1), null)
  assert.equal(editor.apply('toggle', 'unknown'), null)
  assert.equal(editor.apply('preset', 'custom'), null)
  assert.equal(editor.getState(), back, 'invalid edits preserve the redo branch and its envelope')
  assert.equal(editor.apply('redo').route, moved.route)
  assert.equal(editor.apply('undo').route, changed.route)
  const branch = editor.apply('toggle', 'pet')
  assert.equal(branch.redo, 0)
  assert.equal(editor.apply('redo'), null)
  assert.deepEqual(branch.route.stops, ['tea', 'curtain', 'art', 'fire', 'pet'])
  assert.deepEqual(quiet.route.stops, ['tea', 'curtain', 'art'], 'past snapshots never mutate')
  while (editor.getState().undo) editor.apply('undo')
  assert.equal(editor.getState().route, initial.route)
  const roundTrip = editor.apply('redo')
  assert.equal(roundTrip.route, quiet.route)
  assert.notEqual(roundTrip, quiet, 'returning to a route must not revive an old callback envelope')
})

test('route editor retains at most six edits and matches a bounded reference history', () => {
  assert.equal(route.VISITOR_JOURNEY_ROUTE_HISTORY_LIMIT, 6)
  const editor = route.createVisitorJourneyRouteEditor()
  let frames = [route.createVisitorJourneyRoute()], cursor = 0
  const edits = [
    ['preset', 'quiet'], ['toggle', 'fire'], ['move', 'art', -1], ['undo'], ['redo'],
    ['preset', 'room'], ['toggle', 'curtain'], ['toggle', 'feed'], ['toggle', 'art'], ['move', 'art', -1],
    ['toggle', 'pet'], ['preset', 'quiet'], ['preset', 'company'], ['undo'], ['undo'], ['redo'],
    ['toggle', 'tea'], ['move', 'play', -1], ['undo'], ['preset', '__proto__'],
  ]
  for (const action of [...edits, ...edits, ...Array.from({ length: 10 }, () => ['undo']), ...Array.from({ length: 10 }, () => ['redo'])]) {
    const [kind, id, direction] = action
    const before = editor.getState()
    let changed = false
    if (kind === 'undo' || kind === 'redo') {
      const target = cursor + (kind === 'undo' ? -1 : 1)
      if (target >= 0 && target < frames.length) { cursor = target; changed = true }
    } else {
      const next = route.applyVisitorJourneyRouteAction(frames[cursor], kind, id, direction)
      if (next) { frames = [...frames.slice(0, cursor + 1), next].slice(-7); cursor = frames.length - 1; changed = true }
    }
    const result = editor.apply(...action), current = editor.getState()
    assert.equal(result !== null, changed)
    assert.equal(result ?? before, current)
    assert.deepEqual(current.route, frames[cursor])
    assert.deepEqual([current.undo, current.redo], [cursor, frames.length - cursor - 1])
    assert.ok(current.undo + current.redo <= 6)
    assert.ok(Object.isFrozen(current) && Object.isFrozen(current.route) && Object.isFrozen(current.route.stops))
  }
  const other = route.createVisitorJourneyRouteEditor()
  assert.deepEqual([other.getState().undo, other.getState().redo], [0, 0], 'editors never share their history')
  assert.deepEqual(other.getState().route.stops, ['pet', 'feed', 'play'])
})

function routeHarness(panel) {
  const surface = () => panel.all().find(value => value.props['data-journey-route'] !== undefined)
  const control = (action, id) => panel.all().find(value => isRouteControl(value, action, id))
  const send = async (action, id, event = click()) => {
    const disclosure = surface(), button = control(action, id)
    assert.ok(button, `missing ${action} ${id ?? ''}`)
    disclosure.props.onClick(delegated(event, button, disclosure))
    await vue.nextTick()
  }
  const open = async () => { const disclosure = surface(); disclosure.open = true; disclosure.props.onToggle({ currentTarget: disclosure }); await vue.nextTick() }
  const counts = () => ['undo', 'redo'].map(action => Number(textOf(control(action)).match(/（(\d+)）/)[1]))
  const rows = () => panel.all().filter(value => value.props['data-journey-route-stop'] !== undefined).map(value => value.props['data-journey-route-stop'])
  return { surface, control, send, open, counts, rows }
}

test('route undo/redo restores only plans, keeps new real facts and invalidates ABA callbacks', async t => {
  const panel = mount(journey.createVisitorJourneyState(4, 0, 3))
  t.after(() => panel.app.unmount())
  const guide = routeHarness(panel)
  await guide.open()
  assert.deepEqual(guide.counts(), [0, 0])
  assert.ok(guide.control('undo').disabled && guide.control('redo').disabled)
  const group = panel.all().find(node => node.props['aria-label'] === '路线编辑')
  assert.ok(panel.all().find(node => node.props.id === group.props['aria-describedby']), 'history controls reference their own boundary')
  await guide.send('preset', 'quiet')
  const staleHandler = guide.surface().props.onClick, staleChoice = guide.control('toggle', 'fire')
  await guide.send('toggle', 'fire')
  assert.deepEqual(guide.counts(), [2, 0])
  await guide.send('undo')
  assert.deepEqual(guide.rows(), ['tea', 'curtain', 'art'])
  assert.deepEqual(guide.counts(), [1, 1])
  staleHandler(delegated(click(), staleChoice, guide.surface()))
  await vue.nextTick()
  assert.deepEqual(guide.rows(), ['tea', 'curtain', 'art'], 'ABA cannot revalidate a handler from the original quiet plan')
  panel.props.state = complete(panel.props.state, 1, 'tea')
  await vue.nextTick()
  const facts = panel.props.state
  await guide.send('redo')
  assert.deepEqual(guide.rows(), ['tea', 'curtain', 'art', 'fire'])
  assert.match(panel.text(), /已体验 1\/4 项/)
  await guide.send('undo')
  assert.match(panel.text(), /已体验 1\/3 项/)
  await guide.send('toggle', 'pet')
  assert.deepEqual(guide.counts(), [2, 0])
  assert.ok(guide.control('redo').disabled)
  assert.equal(panel.props.state, facts)
  assert.deepEqual(panel.emitted, [])
})

test('history uses current trusted events, rejects duplicate delivery and does not lose redo on blocked clicks', async t => {
  const panel = mount(journey.createVisitorJourneyState(2, 0, 1))
  t.after(() => panel.app.unmount())
  const guide = routeHarness(panel)
  await guide.open()
  await guide.send('preset', 'quiet')
  for (const event of [click(false), new TestMouseEvent('keydown'), Object.assign(click(), { isComposing: true }), Object.assign(click(), { keyCode: 229 }), (() => { const e = click(); e.preventDefault(); return e })()]) {
    await guide.send('undo', undefined, event)
    assert.deepEqual(guide.counts(), [1, 0])
  }
  const stale = guide.surface().props.onClick, undo = guide.control('undo')
  stale(delegated(click(), undo, guide.surface()))
  stale(delegated(click(), undo, guide.surface()))
  await vue.nextTick()
  assert.deepEqual(guide.counts(), [0, 1])
  await guide.send('undo')
  assert.deepEqual(guide.counts(), [0, 1], 'disabled boundary clicks do not consume history')
  await guide.send('toggle', 'tea', click(false))
  assert.deepEqual(guide.counts(), [0, 1], 'an untrusted branch edit cannot discard redo')
  const oldFacts = guide.surface().props.onClick, redo = guide.control('redo')
  panel.props.state = complete(panel.props.state, 1, 'cat')
  await vue.nextTick()
  oldFacts(delegated(click(), redo, guide.surface()))
  await vue.nextTick()
  assert.deepEqual(guide.counts(), [0, 1], 'a still-mounted history control cannot use stale facts')
  await guide.send('redo')
  assert.deepEqual(guide.counts(), [1, 0])
  assert.deepEqual(panel.emitted, [])
})

test('all route lifecycle boundaries clear undo/redo, and old handlers cannot edit a reopened guide', async () => {
  const cases = [
    panel => { const d = routeHarness(panel).surface(); d.open = false; d.props.onToggle({ currentTarget: d }) },
    panel => { panel.document.hidden = true; panel.listeners.get('visibilitychange')() },
    panel => { panel.props.disabled = true },
    panel => { panel.props.visible = false },
    panel => { panel.props.sessionToken = 2; panel.props.state = journey.reduceVisitorJourney(panel.props.state, { type: 'session', sessionToken: 2 }) },
    panel => { panel.props.sceneGeneration = 3; panel.props.state = journey.reduceVisitorJourney(panel.props.state, { type: 'scene', sceneGeneration: 3 }) },
    panel => { panel.all().find(node => node.type === 'section').props.onCompositionstart({ stopPropagation() {} }) },
  ]
  for (const invalidate of cases) {
    const panel = mount(journey.createVisitorJourneyState(2, 0, 1)), guide = routeHarness(panel)
    try {
      await guide.open(); await guide.send('preset', 'quiet'); await guide.send('undo')
      assert.deepEqual(guide.counts(), [0, 1])
      const stale = guide.surface().props.onClick
      invalidate(panel)
      await vue.nextTick()
      assert.equal(guide.control('redo'), undefined)
      panel.document.hidden = false; panel.listeners.get('visibilitychange')()
      panel.props.visible = true; panel.props.disabled = false
      await vue.nextTick()
      panel.all().find(node => node.type === 'section').props.onCompositionend({ stopPropagation() {} })
      await guide.open()
      assert.deepEqual(guide.counts(), [0, 0])
      assert.deepEqual(guide.rows(), ['pet', 'feed', 'play'])
      stale(delegated(click(), guide.control('preset', 'quiet'), guide.surface()))
      await vue.nextTick()
      assert.deepEqual(guide.counts(), [0, 0])
      await guide.send('preset', 'quiet')
      const detached = guide.surface().props.onClick, oldSurface = guide.surface(), redo = guide.control('redo')
      panel.app.unmount()
      detached(delegated(click(), redo, oldSurface))
      assert.deepEqual(panel.emitted, [])
      assert.equal(panel.listeners.size, 0)
    } finally { if (panel.listeners.size) panel.app.unmount() }
  }
})

test('pruning an itinerary uses only current completed selections, preserving order and immutable visit facts', () => {
  const facts = ['cat', 'yarn', 'tea', 'curtain'].reduce((value, kind, index) => complete(value, index + 1, kind), journey.createVisitorJourneyState(3, 0, 7))
  const current = { presetId: 'custom', stops: ['fire', 'pet', 'art', 'play', 'tea'] }
  const before = JSON.stringify({ current, facts })
  const next = route.applyVisitorJourneyRouteAction(current, 'prune', undefined, undefined, facts)
  assert.deepEqual(next, { presetId: 'custom', stops: ['fire', 'art'] })
  assert.ok(Object.isFrozen(next) && Object.isFrozen(next.stops))
  assert.equal(JSON.stringify({ current, facts }), before, 'neither input routes nor canonical visit facts are mutated')
  assert.equal(route.applyVisitorJourneyRouteAction(next, 'prune', undefined, undefined, facts), null, 'completed but unselected items cannot consume an edit')
  assert.deepEqual(route.applyVisitorJourneyRouteAction({ presetId: 'custom', stops: ['tea', 'fire'] }, 'prune', undefined, undefined, facts).stops, ['fire'])
  assert.equal(route.applyVisitorJourneyRouteAction({ presetId: 'custom', stops: ['tea'] }, 'prune', undefined, undefined, facts), null, 'a fully experienced route never becomes empty')
  assert.equal(route.applyVisitorJourneyRouteAction(route.createVisitorJourneyRoute(), 'prune', undefined, undefined, journey.createVisitorJourneyState()), null)
})

test('pruning rejects malformed or accessor facts without evaluating getters and keeps redo on every no-op', () => {
  const editor = route.createVisitorJourneyRouteEditor()
  editor.apply('preset', 'quiet')
  editor.apply('undo')
  const initial = editor.getState(), facts = journey.createVisitorJourneyState()
  let reads = 0
  const accessor = Object.defineProperty({ ...facts }, 'categories', { enumerable: true, get() { reads++; throw new Error('not data') } })
  const arrayAccessor = ['pet']
  Object.defineProperty(arrayAccessor, '0', { enumerable: true, get() { reads++; return 'pet' } })
  const iterator = ['pet']
  Object.defineProperty(iterator, Symbol.iterator, { get() { reads++; throw new Error('not iterated') } })
  const hidden = Object.defineProperty({ ...facts }, 'extra', { value: true })
  const proxy = new Proxy({}, { ownKeys() { throw new Error('unreadable') } })
  for (const bad of [undefined, null, {}, accessor, hidden, proxy, { ...facts, categories: arrayAccessor }, { ...facts, categories: iterator },
    { ...facts, categories: new Array(1) }, { ...facts, categories: ['pet', 'pet'] }, { ...facts, categories: ['objects'] },
    { ...facts, objects: ['tea'] }, { ...facts, sessionToken: -1 }, { ...facts, lastRevision: NaN }, { ...facts, [Symbol('extra')]: true }]) {
    assert.equal(editor.apply('prune', undefined, undefined, bad), null)
    assert.equal(editor.getState(), initial, 'rejected facts preserve the exact history envelope and redo branch')
  }
  const all = ['cat', 'feed', 'wand'].reduce((value, kind, index) => complete(value, index + 1, kind), facts)
  for (const noChange of [facts, all]) {
    assert.equal(editor.apply('prune', undefined, undefined, noChange), null)
    assert.equal(editor.getState(), initial)
  }
  assert.equal(reads, 0)
  const foreign = vm.runInNewContext('({sessionToken:0, sceneGeneration:0, lastRevision:1, categories:["pet"], objects:[]})')
  assert.deepEqual(editor.apply('prune', undefined, undefined, foreign).route.stops, ['feed', 'play'])
  assert.equal(editor.getState().redo, 0, 'a real prune edit branches once')
})

test('pruning is one bounded history edit and redo restores its snapshot rather than pruning against newer facts', () => {
  const editor = route.createVisitorJourneyRouteEditor()
  const firstFacts = complete(journey.createVisitorJourneyState(), 1, 'cat')
  const original = editor.getState()
  const pruned = editor.apply('prune', undefined, undefined, firstFacts)
  assert.deepEqual([pruned.undo, pruned.redo], [1, 0])
  assert.deepEqual(pruned.route.stops, ['feed', 'play'])
  const newerFacts = complete(firstFacts, 2, 'feed')
  assert.equal(editor.apply('undo').route, original.route)
  const restored = editor.apply('redo', undefined, undefined, newerFacts)
  assert.equal(restored.route, pruned.route)
  assert.deepEqual(restored.route.stops, ['feed', 'play'], 'redo is not a second prune against the new feed fact')
  assert.equal(route.visitorJourneyRouteView(restored.route, newerFacts).completed, 1)
  assert.notEqual(restored, pruned, 'restoration does not revive a prior event envelope')
  for (let index = 0; index < 8; index++) {
    editor.apply('preset', 'company')
    editor.apply('prune', undefined, undefined, firstFacts)
  }
  assert.equal(editor.getState().undo, 6)
  assert.equal(editor.getState().redo, 0)
})

test('prune control is explicit and undoable, tracks new facts without auto-editing and rejects stale facts and blocked events', async t => {
  const panel = mount(journey.createVisitorJourneyState(2, 0, 1)), guide = routeHarness(panel)
  t.after(() => panel.app.unmount())
  await guide.open()
  assert.ok(guide.control('prune').disabled)
  assert.equal(textOf(guide.control('prune')), '从路线移除已体验项')
  const group = panel.all().find(node => node.props['aria-label'] === '路线编辑')
  assert.ok(group.contains(guide.control('prune')))
  panel.props.state = complete(panel.props.state, 1, 'cat')
  await vue.nextTick()
  assert.deepEqual(guide.rows(), ['pet', 'feed', 'play'], 'completion itself never edits a route')
  assert.deepEqual(guide.counts(), [0, 0])
  assert.equal(guide.control('prune').disabled, false)
  for (const event of [click(false), new TestMouseEvent('keydown'), Object.assign(click(), { isComposing: true }), Object.assign(click(), { keyCode: 229 }), (() => { const event = click(); event.preventDefault(); return event })()]) {
    await guide.send('prune', undefined, event)
    assert.deepEqual(guide.rows(), ['pet', 'feed', 'play'])
    assert.deepEqual(guide.counts(), [0, 0])
  }
  await guide.send('prune')
  assert.deepEqual(guide.rows(), ['feed', 'play'])
  assert.deepEqual(guide.counts(), [1, 0])
  await guide.send('undo')
  const stale = guide.surface().props.onClick, button = guide.control('prune')
  panel.props.state = complete(panel.props.state, 2, 'feed')
  await vue.nextTick()
  stale(delegated(click(), button, guide.surface()))
  await vue.nextTick()
  assert.deepEqual(guide.rows(), ['pet', 'feed', 'play'])
  assert.deepEqual(guide.counts(), [0, 1])
  await guide.send('redo')
  assert.deepEqual(guide.rows(), ['feed', 'play'], 'redo restores the original two-stop snapshot')
  assert.match(panel.text(), /已体验 1\/2 项/)
  await guide.send('prune')
  assert.deepEqual(guide.rows(), ['play'])
  assert.deepEqual(guide.counts(), [2, 0])
  panel.props.state = complete(panel.props.state, 3, 'yarn')
  await vue.nextTick()
  assert.ok(guide.control('prune').disabled)
  const facts = panel.props.state
  await guide.send('prune')
  assert.deepEqual(guide.rows(), ['play'])
  assert.deepEqual(guide.counts(), [2, 0])
  assert.equal(panel.props.state, facts)
  assert.deepEqual(panel.emitted, [])
})

test('keyboard route editing preserves native controls and nests Escape dismissal with focus restoration', async t => {
  const state = ['cat', 'tea'].reduce((value, kind, index) => complete(value, index + 1, kind), journey.createVisitorJourneyState(6))
  const panel = mount(state), guide = routeHarness(panel), transfer = transferHarness(panel, guide)
  t.after(() => panel.app.unmount())
  const section = panel.all().find(value => value.type === 'section')
  const parentEscapes = []
  const deliver = event => {
    Object.defineProperty(event, 'target', { value: panel.document.activeElement })
    section.props.onKeydown(event)
    if (!event.cancelBubble && event.key === 'Escape') parentEscapes.push(event)
    return event
  }
  await guide.open()
  const disclosure = guide.surface()
  const summary = disclosure.children.find(value => value.type === 'summary')
  assert.ok(summary)
  assert.equal(disclosure.open, true)
  const hint = panel.all().find(value => /-route-boundary$/.test(value.props.id ?? ''))
  const editGroup = panel.all().find(value => value.props['aria-label'] === '路线编辑')
  assert.equal(editGroup.props['aria-describedby'], hint.props.id)
  assert.match(panel.text(), /Tab\/Shift\+Tab 浏览，Enter\/空格操作，Escape 逐层收起并回标题/)
  assert.ok(panel.buttons().filter(value => value.props['data-route-action']).every(value => value.props.type === 'button'))

  for (const key of ['Tab', 'Shift+Tab']) {
    const event = keyEvent('keydown', 'Tab', { shiftKey: key === 'Shift+Tab' })
    section.props.onKeydown(event)
    assert.equal(event.defaultPrevented, false, `${key} keeps sequential focus navigation native`)
    assert.equal(event.cancelBubble, false, `${key} is not trapped in the route`)
  }
  for (const key of ['Enter', ' ']) for (const type of ['keydown', 'keyup']) {
    const event = keyEvent(type, key)
    section.props[type === 'keydown' ? 'onKeydown' : 'onKeyup'](event)
    assert.equal(event.defaultPrevented, false, `${key} ${type} keeps native summary/button activation available`)
    assert.equal(event.cancelBubble, true, `${key} ${type} cannot reach scene keyboard controls`)
  }
  const composingEnter = keyEvent('keydown', 'Enter', { isComposing: true })
  section.props.onKeydown(composingEnter)
  assert.equal(composingEnter.defaultPrevented, true, 'IME Enter cannot activate a surrounding native control')
  assert.equal(composingEnter.cancelBubble, true, 'IME Enter cannot reach the scene keyboard controls')
  const composingTab = keyEvent('keydown', 'Tab', { isComposing: true })
  section.props.onKeydown(composingTab)
  assert.equal(composingTab.defaultPrevented, false, 'even during IME, Tab remains available to move focus')
  assert.equal(composingTab.cancelBubble, false, 'IME does not take ownership of native Tab navigation')
  const legacyImeEnter = keyEvent('keydown', 'Enter', { keyCode: 229 })
  section.props.onKeydown(legacyImeEnter)
  assert.equal(legacyImeEnter.defaultPrevented, true)
  assert.equal(legacyImeEnter.cancelBubble, true, 'legacy IME 229 also isolates Enter from the scene keyboard controls')
  const legacyImeEnterUp = keyEvent('keyup', 'Enter', { keyCode: 229 })
  section.props.onKeyup(legacyImeEnterUp)
  assert.equal(legacyImeEnterUp.defaultPrevented, false, 'IME keyup does not suppress the browser key release')

  // The fake renderer cannot run browser default actions; model the trusted click shape emitted by a keyboard-activated native button.
  const activate = (action, id) => guide.send(action, id, keyboardClick())
  assert.equal(keyboardClick().detail, 0)
  assert.equal(keyboardClick().isTrusted, true, 'the fixture models a trusted keyboard-generated click, not a browser default action')
  const keyboardButton = guide.control('preset', 'quiet')
  keyboardButton.focus()
  await activate('preset', 'quiet')
  assert.equal(panel.document.activeElement, keyboardButton, 'an edit keeps the activated native button mounted and focused')
  assert.deepEqual(guide.rows(), ['tea', 'curtain', 'art'])
  await activate('toggle', 'fire')
  assert.deepEqual(guide.rows(), ['tea', 'curtain', 'art', 'fire'])
  const move = panel.all().find(value => isRouteControl(value, 'move', 'fire') && value.props['data-route-direction'] === -1)
  move.focus()
  guide.surface().props.onClick(delegated(keyboardClick(), move, guide.surface()))
  await vue.nextTick()
  assert.deepEqual(guide.rows(), ['tea', 'curtain', 'fire', 'art'], 'keyboard-activated move reorders stops')
  assert.equal(panel.document.activeElement, move, 'keyed rows retain the focused move control after reordering')
  await activate('undo')
  assert.deepEqual(guide.rows(), ['tea', 'curtain', 'art', 'fire'])
  await activate('redo')
  assert.deepEqual(guide.rows(), ['tea', 'curtain', 'fire', 'art'])
  await activate('prune')
  assert.deepEqual(guide.rows(), ['curtain', 'fire', 'art'], 'keyboard-activated prune uses current visit facts')
  assert.deepEqual(panel.props.state, state, 'keyboard route edits never change real visit facts')
  assert.deepEqual(panel.emitted, [], 'keyboard route edits do not request a scene reaction')

  const outside = panel.rewardButton('arrival')
  outside.focus()
  const outsideEscape = deliver(keyEvent('keydown', 'Escape'))
  assert.equal(outsideEscape.cancelBubble, false, 'Escape outside the disclosure remains available to the parent menu')
  assert.equal(parentEscapes.length, 1)
  assert.equal(guide.surface().open, true, 'an outside Escape does not clear a still-open route')

  await transfer.open()
  const transferInput = transfer.draft(), transferSummary = panel.all().find(value => value.type === 'details' && value.props.class === 'route-transfer').children.find(value => value.type === 'summary')
  transferInput.focus()
  const sharingEscape = deliver(keyEvent('keydown', 'Escape'))
  assert.equal(sharingEscape.cancelBubble, true, 'Escape inside sharing is handled before the parent menu')
  await vue.nextTick()
  assert.equal(guide.surface().open, true, 'Escape inside sharing does not close the route')
  assert.equal(panel.document.activeElement, transferSummary)
  assert.equal(transfer.draft(), undefined)
  const summaryEscape = deliver(keyEvent('keydown', 'Escape'))
  await vue.nextTick()
  assert.equal(summaryEscape.cancelBubble, true, 'a separate Escape on the sharing summary closes the outer route')
  assert.equal(guide.surface().open, false)
  assert.equal(parentEscapes.length, 1)
  await guide.open()

  guide.control('prune').focus()
  const composingEscape = deliver(keyEvent('keydown', 'Escape', { isComposing: true }))
  assert.equal(composingEscape.cancelBubble, true)
  assert.equal(composingEscape.defaultPrevented, false, 'IME retains its Escape default while the parent menu is protected')
  assert.equal(parentEscapes.length, 1)
  const legacyComposition = deliver(keyEvent('keydown', 'Escape', { keyCode: 229 }))
  assert.equal(legacyComposition.cancelBubble, true)
  assert.equal(legacyComposition.defaultPrevented, false, 'legacy IME 229 retains its native Escape cancellation')
  assert.equal(guide.surface().open, true)
  const keyup = keyEvent('keyup', 'Escape')
  section.props.onKeyup(keyup)
  assert.equal(keyup.defaultPrevented, false, 'keyup cannot trigger a second dismissal')
  assert.equal(guide.surface().open, true)
  const alreadyHandled = keyEvent('keydown', 'Escape')
  alreadyHandled.preventDefault()
  deliver(alreadyHandled)
  assert.equal(alreadyHandled.cancelBubble, true)
  assert.equal(guide.surface().open, true, 'a previously consumed Escape does not dismiss the route')

  const escape = deliver(keyEvent('keydown', 'Escape'))
  assert.equal(escape.defaultPrevented, true)
  assert.equal(escape.cancelBubble, true, 'the first Escape does not reach the parent action menu')
  await vue.nextTick()
  assert.equal(guide.surface().open, false)
  assert.equal(guide.rows().length, 0, 'closing discards the temporary route and edit history')
  assert.equal(panel.document.activeElement, guide.surface().children.find(value => value.type === 'summary'))
  assert.equal(parentEscapes.length, 1)

  const repeat = deliver(keyEvent('keydown', 'Escape', { repeat: true }))
  assert.equal(repeat.cancelBubble, true, 'held Escape repeats cannot close the parent menu after the nested route closes')
  assert.equal(parentEscapes.length, 1)
  const nextEscape = deliver(keyEvent('keydown', 'Escape'))
  assert.equal(nextEscape.cancelBubble, false, 'a later independent Escape remains available to close the parent menu')
  assert.equal(parentEscapes.length, 2)

  await guide.open()
  assert.deepEqual(guide.counts(), [0, 0], 'reopening starts a fresh temporary route history')
  assert.deepEqual(guide.rows(), ['pet', 'feed', 'play'])
})

test('composition lifecycle alone protects Enter and Escape when browser key flags are absent', async t => {
  const panel = mount(complete(journey.createVisitorJourneyState(6), 1, 'cat'))
  const guide = routeHarness(panel)
  t.after(() => panel.app.unmount())
  await guide.open()
  guide.control('preset', 'quiet').focus()
  const section = panel.all().find(value => value.type === 'section')
  const start = new Event('compositionstart')
  section.props.onCompositionstart(start)
  assert.equal(start.cancelBubble, true)
  await vue.nextTick()
  assert.equal(guide.surface().open, false, 'starting composition keeps the existing temporary-route clearing rule')
  for (const type of ['keydown', 'keyup']) for (const key of ['Enter', 'Escape', 'Tab', ' ']) {
    const event = keyEvent(type, key)
    section.props[type === 'keydown' ? 'onKeydown' : 'onKeyup'](event)
    assert.equal(event.defaultPrevented, type === 'keydown' && key === 'Enter', `${type} ${key}: only IME Enter activation is prevented`)
    assert.equal(event.cancelBubble, key !== 'Tab', `${type} ${key}: no scene/menu action escapes composition except native Tab`)
  }
  const end = new Event('compositionend')
  section.props.onCompositionend(end)
  assert.equal(end.cancelBubble, true)
  const escape = keyEvent('keydown', 'Escape')
  section.props.onKeydown(escape)
  assert.equal(escape.cancelBubble, false, 'after composition a fresh Escape is available to the parent menu')
  assert.equal(escape.defaultPrevented, false)
  await guide.open()
  assert.deepEqual(guide.counts(), [0, 0])
})

test('Escape closes nested route sharing without losing route history or reviving stale callbacks', async t => {
  const facts = journey.createVisitorJourneyState(6)
  const panel = mount(facts), guide = routeHarness(panel), transfer = transferHarness(panel, guide)
  t.after(() => panel.app.unmount())
  await guide.open()
  await guide.send('preset', 'quiet')
  await guide.send('toggle', 'fire')
  await guide.send('undo')
  assert.deepEqual(guide.counts(), [1, 1], 'the route has both undo and redo history')
  await transfer.open()
  await transfer.enter('nest1:custom:fire,pet,tea')
  const input = transfer.draft(), staleInput = input.props.onInput
  const restore = guide.control('restore'), stale = guide.surface().props.onClick
  const summary = panel.all().find(value => value.type === 'details' && value.props.class === 'route-transfer').children.find(value => value.type === 'summary')
  const section = panel.all().find(value => value.type === 'section')
  const escape = (repeat = false) => {
    const event = keyEvent('keydown', 'Escape', { repeat })
    Object.defineProperty(event, 'target', { value: panel.document.activeElement })
    section.props.onKeydown(event)
    return event
  }
  input.focus()
  const first = escape()
  assert.equal(first.defaultPrevented, true)
  assert.equal(first.cancelBubble, true)
  await vue.nextTick()
  assert.equal(guide.surface().open, true)
  assert.deepEqual(guide.counts(), [1, 1])
  assert.deepEqual(guide.rows(), ['tea', 'curtain', 'art'])
  assert.equal(transfer.draft(), undefined)
  assert.equal(transfer.preview(), undefined)
  assert.equal(panel.document.activeElement, summary)
  assert.equal(escape(true).cancelBubble, true)
  assert.equal(guide.surface().open, true, 'holding Escape cannot close the next disclosure')
  input.value = 'nest1:custom:fire'
  staleInput(currentTarget(new TestInputEvent(), input))
  stale(delegated(click(), restore, guide.surface()))
  await vue.nextTick()
  assert.equal(transfer.draft(), undefined)
  await transfer.open()
  await transfer.enter('nest1:custom:fire,pet,tea')
  stale(delegated(click(), guide.control('restore'), guide.surface()))
  await vue.nextTick()
  assert.deepEqual(guide.counts(), [1, 1], 'reopening the same preview cannot revive its old restore callback')
  assert.deepEqual(guide.rows(), ['tea', 'curtain', 'art'])
  assert.equal(escape().cancelBubble, true)
  await vue.nextTick()
  assert.equal(guide.surface().open, true)
  assert.equal(escape().cancelBubble, true)
  await vue.nextTick()
  assert.equal(guide.surface().open, false, 'the next independent Escape closes only the outer route')
  assert.equal(panel.props.state, facts)
  assert.deepEqual(panel.emitted, [])
})

function transferHarness(panel, guide) {
  const input = label => panel.all().find(node => node.type === 'input' && node.props['aria-label'] === label)
  const draft = () => input('粘贴路线代码')
  const exported = () => panel.all().find(node => node.type === 'input' && node.props.readOnly)
  const preview = () => panel.all().find(node => node.props.class === 'route-preview')
  const open = async () => { const surface = panel.all().find(node => node.type === 'details' && node.props.class === 'route-transfer'); surface.open = true; surface.props.onToggle({ currentTarget: surface }); await vue.nextTick(); if (!draft()) { surface.open = false; surface.props.onToggle({ currentTarget: surface }); await vue.nextTick(); surface.open = true; surface.props.onToggle({ currentTarget: surface }); await vue.nextTick() } }
  const enter = async (value, event = new TestInputEvent()) => {
    const field = draft()
    assert.ok(field, 'route code field is inside the open itinerary')
    field.value = value
    field.props.onInput(currentTarget(event, field))
    await vue.nextTick()
    return draft()
  }
  return { draft, exported, preview, open, enter }
}

test('route sharing exports fixed route codes only; typing previews without applying and explicit restore is undoable', async t => {
  const initial = complete(journey.createVisitorJourneyState(6, 0, 4), 1, 'cat')
  const panel = mount(initial), guide = routeHarness(panel), transfer = transferHarness(panel, guide)
  t.after(() => panel.app.unmount())
  assert.equal(transfer.exported(), undefined, 'no code or form at the collapsed visitor entry')
  await guide.open()
  const sharing = panel.all().find(node => node.type === 'details' && node.props.class === 'route-transfer')
  assert.ok(sharing)
  assert.equal(textOf(sharing.children.find(node => node.type === 'summary')), '路线分享／恢复')
  assert.equal(sharing.open, false, 'sharing remains in a second native disclosure')
  assert.equal(transfer.exported(), undefined, 'sharing details stay unopened')
  await transfer.open()
  assert.equal(transfer.exported().props.readOnly, true)
  assert.equal(transfer.exported().props.value, 'nest1:company:pet,feed,play')
  assert.equal(transfer.draft().props.maxLength, 65)
  assert.equal(guide.control('restore').disabled, true)
  assert.ok(await transfer.enter('nest1:custom:fire,pet,tea'))
  assert.deepEqual(guide.rows(), ['pet', 'feed', 'play'], 'input never adopts a route')
  assert.deepEqual(guide.counts(), [0, 0])
  assert.ok(transfer.preview())
  assert.match(textOf(transfer.preview()), /添一把火.*摸摸麦麦.*喝杯热茶/)
  assert.equal(guide.control('restore').disabled, false)
  const facts = panel.props.state
  const transferSummary = sharing.children.find(node => node.type === 'summary')
  const restore = guide.control('restore')
  restore.focus()
  await guide.send('restore', undefined, keyboardClick())
  await vue.nextTick()
  assert.equal(panel.document.activeElement, transferSummary, 'restoring from the focused control returns focus to the surviving sharing disclosure')
  assert.deepEqual(guide.rows(), ['fire', 'pet', 'tea'])
  assert.deepEqual(guide.counts(), [1, 0])
  assert.equal(transfer.draft(), undefined, 'adoption closes sharing and clears the temporary input and preview')
  assert.equal(transfer.preview(), undefined)
  await transfer.open()
  assert.equal(transfer.exported().props.value, 'nest1:custom:fire,pet,tea')
  assert.match(panel.text(), /已体验 1\/3 项/, 'completion comes from the existing visit, not the code')
  await guide.send('undo')
  assert.deepEqual(guide.rows(), ['pet', 'feed', 'play'])
  await guide.send('redo')
  assert.deepEqual(guide.rows(), ['fire', 'pet', 'tea'])
  assert.equal(panel.props.state, facts)
  assert.deepEqual(panel.emitted, [])
})

test('invalid, oversized, untrusted, prevented and stale restore operations do not edit or consume history', async t => {
  const panel = mount(journey.createVisitorJourneyState(2, 0, 1)), guide = routeHarness(panel), transfer = transferHarness(panel, guide)
  t.after(() => panel.app.unmount())
  await guide.open()
  await transfer.open()
  await guide.send('preset', 'quiet')
  assert.equal(transfer.draft(), undefined, 'editing clears the open sharing details and draft')
  await transfer.open()
  await guide.send('undo')
  assert.equal(transfer.draft(), undefined, 'editing history clears sharing details and draft')
  await transfer.open()
  for (const code of ['nest2:custom:tea', 'nest1:custom:tea,tea', 'nest1:custom:tea' + 'x'.repeat(1000), '']) {
    await transfer.enter(code)
    assert.equal(transfer.preview(), undefined)
    assert.equal(guide.control('restore').disabled, true)
    assert.ok(transfer.draft().props.value.length <= 65)
    await guide.send('restore')
    assert.deepEqual(guide.counts(), [0, 1])
  }
  assert.ok(await transfer.enter('nest1:company:pet,feed,play'))
  assert.ok(transfer.preview(), 'a matching code can be inspected without making a history edit')
  await guide.send('restore')
  assert.deepEqual(guide.counts(), [0, 1], 'restoring an identical code preserves redo')
  assert.ok(await transfer.enter('nest1:custom:tea,fire'))
  for (const event of [click(false), new TestMouseEvent('keydown'), Object.assign(click(), { isComposing: true }), Object.assign(click(), { keyCode: 229 }), (() => { const event = click(); event.preventDefault(); return event })()]) {
    await guide.send('restore', undefined, event)
    assert.deepEqual(guide.counts(), [0, 1])
  }
  const stale = guide.surface().props.onClick, button = guide.control('restore')
  const staleInput = transfer.draft().props.onInput, input = transfer.draft()
  assert.ok(await transfer.enter('nest1:custom:art'))
  assert.ok(await transfer.enter('nest1:custom:tea,fire'))
  input.value = 'nest1:custom:art'
  staleInput(currentTarget(new TestInputEvent(), input))
  await vue.nextTick()
  assert.equal(transfer.draft().props.value, 'nest1:custom:tea,fire', 'a stale input callback cannot revive its draft after A→B→A')
  stale(delegated(click(), button, guide.surface()))
  await vue.nextTick()
  assert.deepEqual(guide.counts(), [0, 1], 'draft A→B→A does not revive the earlier restore handler')
  const staleFacts = guide.surface().props.onClick
  panel.props.state = complete(panel.props.state, 1, 'tea')
  await vue.nextTick()
  staleFacts(delegated(click(), guide.control('restore'), guide.surface()))
  await vue.nextTick()
  assert.deepEqual(guide.counts(), [0, 1], 'new facts expire a pending action even though the input remains')
  await guide.send('restore')
  assert.deepEqual(guide.rows(), ['tea', 'fire'])
  assert.deepEqual(guide.counts(), [1, 0])
  assert.match(panel.text(), /已体验 1\/2 项/)
  assert.equal(transfer.draft(), undefined, 'adoption clears sharing')
  await transfer.open()
  const before = transfer.draft().props.value
  await transfer.enter('nest1:custom:art', new TestInputEvent(false))
  assert.equal(transfer.draft().props.value, before, 'script-dispatched input does not replace a route draft')
  assert.deepEqual(panel.emitted, [])
})

test('closing sharing, editing, all lifecycle boundaries and unmount clear drafts and expire old handlers', async () => {
  for (const invalidate of [
    async (panel, guide) => { const sharing = panel.all().find(node => node.props.class === 'route-transfer'); sharing.open = false; sharing.props.onToggle({ currentTarget: sharing }); await vue.nextTick() },
    async (_panel, guide) => { await guide.send('preset', 'quiet') },
    async (panel, guide) => { const d = guide.surface(); d.open = false; d.props.onToggle({ currentTarget: d }) },
    async panel => { panel.document.hidden = true; panel.listeners.get('visibilitychange')() },
    async panel => { panel.props.visible = false },
    async panel => { panel.props.disabled = true },
    async panel => { panel.props.sessionToken++; panel.props.state = journey.reduceVisitorJourney(panel.props.state, { type: 'session', sessionToken: panel.props.sessionToken }) },
    async panel => { panel.props.sceneGeneration++; panel.props.state = journey.reduceVisitorJourney(panel.props.state, { type: 'scene', sceneGeneration: panel.props.sceneGeneration }) },
    async panel => { panel.all().find(node => node.type === 'section').props.onCompositionstart({ stopPropagation() {} }) },
  ]) {
    const panel = mount(journey.createVisitorJourneyState(2, 0, 1)), guide = routeHarness(panel), transfer = transferHarness(panel, guide)
    try {
      await guide.open()
      await transfer.open()
      assert.ok(await transfer.enter('nest1:custom:fire,tea'))
      const oldInput = transfer.draft(), oldInputHandler = oldInput.props.onInput
      const oldClick = guide.surface().props.onClick
      await invalidate(panel, guide)
      await vue.nextTick()
      if (transfer.draft()) assert.equal(transfer.draft().props.value, '')
      panel.document.hidden = false; panel.listeners.get('visibilitychange')()
      panel.props.visible = true; panel.props.disabled = false
      await vue.nextTick()
      panel.all().find(node => node.type === 'section').props.onCompositionend({ stopPropagation() {} })
      await guide.open()
      await transfer.open()
      assert.equal(transfer.draft().props.value, '')
      const before = guide.rows()
      oldInput.value = 'nest1:custom:art'
      oldInputHandler(currentTarget(new TestMouseEvent('input'), oldInput))
      oldClick(delegated(click(), guide.control('restore'), guide.surface()))
      await vue.nextTick()
      assert.equal(transfer.draft().props.value, '')
      assert.deepEqual(guide.rows(), before)
      await transfer.enter('nest1:custom:tea')
      const detached = transfer.draft(), handler = detached.props.onInput
      panel.app.unmount()
      detached.value = 'nest1:custom:art'
      handler(currentTarget(new TestMouseEvent('input'), detached))
      assert.equal(panel.listeners.size, 0)
      assert.deepEqual(panel.emitted, [])
    } finally { if (panel.listeners.size) panel.app.unmount() }
  }
})

function textOf(value) { return value.text + value.children.map(textOf).join('') }

test('the route is a default-collapsed, disclosure-local fixed guide with no navigation, storage or visitor entry', () => {
  assert.match(source, /h\('details', \{ ref: routeSurface[^}]*'data-journey-route': ''[^}]*open: routeOpen\.value/s)
  assert.match(source, /自选探访小径（不触发互动）/)
  assert.match(source, /function routeButton[\s\S]*h\('button'[\s\S]*onClick: routeAction\.value/)
  assert.match(source, /const RouteContent = withCtx\(\(\) => \{[\s\S]*\}, getCurrentInstance\(\)\)/)
  assert.match(source, /const JourneyContent = withCtx\(\(\) => \{[\s\S]*?\}, getCurrentInstance\(\)\)/)
  assert.match(source, /顺序自选/)
  assert.match(source, /不自动移动\/互动/)
  assert.match(source, /snapshot === route\.value/)
  assert.match(source, /facts === props\.state/)
  assert.match(source, /event\.defaultPrevented/)
  assert.equal(route.VISITOR_JOURNEY_ROUTE_LIMIT, 5)
  assert.doesNotMatch(parsed.descriptor.template.content, /<input\b|<textarea\b|contenteditable|localStorage|sessionStorage/)
  assert.doesNotMatch(parsed.descriptor.scriptSetup.content, /localStorage|sessionStorage|fetch\s*\(|sendBeacon|setTimeout|setInterval|scene\.(?:visit|activate)|emit\(['"](?:visit|navigate)/)
  const styles = parsed.descriptor.styles[0]
  assert.equal(styles.scoped, true)
  assert.deepEqual(compileStyle({ source: styles.content, filename: componentPath.pathname, id: 'journey-route-test', scoped: true }).errors, [])
})

test('panel keeps text, storage, network, persistence and scene-writing outside its API', () => {
  const script = parsed.descriptor.scriptSetup.content
  assert.doesNotMatch(script, /textarea|contenteditable|v-html|localStorage|sessionStorage|fetch\s*\(|sendBeacon|setTimeout|setInterval|new Date|visitor identity/)
  assert.match(source, /react: \[event: MouseEvent, mood: VisitorMood, sessionToken: number, sceneGeneration: number\]/)
  const style = parsed.descriptor.styles[0]
  assert.equal(style.scoped, true)
  assert.deepEqual(compileStyle({ source: style.content, filename: componentPath.pathname, id: 'journey-test', scoped: true }).errors, [])
})
