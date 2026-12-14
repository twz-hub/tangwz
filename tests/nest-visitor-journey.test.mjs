import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileStyle, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as journey from '../src/nest/visitor-journey.ts'

const componentPath = new URL('../src/components/NestVisitorJourney.vue', import.meta.url)
const source = readFileSync(componentPath, 'utf8')
const parsed = parse(source, { filename: componentPath.pathname })
assert.deepEqual(parsed.errors, [])
const compiled = ts.transpileModule(compileScript(parsed.descriptor, { id: 'visitor-journey-test', inlineTemplate: true }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }, reportDiagnostics: true,
})
assert.deepEqual(compiled.diagnostics, [])

class TestMouseEvent extends Event {
  constructor(type = 'click', trusted = true) { super(type); Object.defineProperty(this, 'isTrusted', { value: trusted }) }
}
const click = (trusted = true) => new TestMouseEvent('click', trusted)

function mount(initialState = journey.createVisitorJourneyState(), initialProps = {}) {
  const node = type => vue.markRaw({ type, text: '', children: [], props: {}, parent: null })
  const root = node('root')
  const renderer = vue.createRenderer({
    createElement: node, createText: text => Object.assign(node('#text'), { text }), createComment: text => Object.assign(node('#comment'), { text }),
    setText(value, text) { value.text = text }, setElementText(value, text) { value.text = text; value.children = [] },
    patchProp(value, key, _old, next) { value.props[key] = next },
    parentNode: value => value.parent, nextSibling(value) { const siblings = value.parent?.children ?? []; return siblings[siblings.indexOf(value) + 1] ?? null },
    insert(value, parent, anchor = null) { if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1); value.parent = parent; const index = anchor ? parent.children.indexOf(anchor) : -1; parent.children.splice(index < 0 ? parent.children.length : index, 0, value) },
    remove(value) { if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1); value.parent = null },
  })
  const listeners = new Map()
  const document = { hidden: false, addEventListener(name, fn) { listeners.set(name, fn) }, removeEventListener(name, fn) { if (listeners.get(name) === fn) listeners.delete(name) } }
  const module = { exports: {} }
  const context = { module, exports: module.exports, document, MouseEvent: TestMouseEvent,
    require(name) { if (name === 'vue') return vue; if (name === '@/nest/visitor-journey') return journey; if (name === '@/nest/visitor-reaction') return {}; assert.fail(`Unexpected import ${name}`) } }
  for (const name of ['fetch', 'localStorage', 'sessionStorage', 'setTimeout', 'setInterval', 'requestAnimationFrame']) Object.defineProperty(context, name, { get() { assert.fail(`unexpected ${name}`) } })
  vm.runInNewContext(compiled.outputText, context)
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
  assert.equal(panel.text().includes('满屋星笺 · 本次相伴'), false)
  card.props.onClick(click())
  await vue.nextTick()
  assert.match(panel.text(), /满屋星笺 · 本次相伴/)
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
  assert.equal(panel.text().includes('满屋星笺 · 本次相伴'), false)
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

test('panel keeps text, storage, network, persistence and scene-writing outside its API', () => {
  const script = parsed.descriptor.scriptSetup.content
  assert.doesNotMatch(script, /textarea|contenteditable|v-html|localStorage|sessionStorage|fetch\s*\(|sendBeacon|setTimeout|setInterval|new Date|visitor identity/)
  assert.match(source, /react: \[event: MouseEvent, mood: VisitorMood, sessionToken: number, sceneGeneration: number\]/)
  const style = parsed.descriptor.styles[0]
  assert.equal(style.scoped, true)
  assert.deepEqual(compileStyle({ source: style.content, filename: componentPath.pathname, id: 'journey-test', scoped: true }).errors, [])
})
