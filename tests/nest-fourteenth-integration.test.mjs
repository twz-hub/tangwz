import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as activity from '../src/nest/visitor-activity.ts'
import * as planner from '../src/nest/decoration-planner.ts'
import * as growth from '../src/nest/room-growth.ts'
import * as furniture from '../src/nest/furniture-editor.ts'
import * as weatherPreview from '../src/nest/offline-weather-preview.ts'
import * as visitorReaction from '../src/nest/visitor-reaction.ts'
import * as greetings from '../src/nest/visitor-greetings.ts'
import * as accessibility from '../src/nest/accessibility-policy.ts'
import * as achievements from '../src/nest/visitor-achievements.ts'
import * as bubbles from '../src/nest/voice-bubbles.ts'
import * as rankings from '../src/nest/visitor-leaderboard.ts'
import * as care from '../src/nest/cat-growth.ts'
import * as collection from '../src/nest/cat-collection.ts'
import * as board from '../src/nest/visitor-board.ts'
import * as catStatus from '../src/nest/cat-status.ts'
import * as objects from '../src/content/nest-objects.ts'
import * as discoveries from '../src/lib/nest-object-discoveries.ts'
import * as station from '../src/content/nest-station.ts'
import * as catCards from '../src/nest/cat-interaction-cards.ts'
import * as touchControls from '../src/nest/touch-controls.ts'
import * as visitorJourney from '../src/nest/visitor-journey.ts'
import * as ambienceFavorites from '../src/nest/room-ambience-favorites.ts'
import * as routineReminder from '../src/nest/routine-reminder.ts'
import * as ambienceRotation from '../src/nest/room-ambience-rotation.ts'

const transpile = source => ts.transpileModule(source.replaceAll('import.meta.env.DEV', 'false'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

function compileSfc(filename, id, inlineTemplate = false) {
  const { descriptor, errors } = parse(readFileSync(filename, 'utf8'), { filename })
  assert.deepEqual(errors, [])
  return { descriptor, script: compileScript(descriptor, { id, inlineTemplate }) }
}

const cardFilename = new URL('../src/components/NestCatInteractionCards.vue', import.meta.url)
const cardSfc = compileSfc(cardFilename.pathname, 'fourteenth-cards', true)
const cardCode = transpile(cardSfc.script.content)
const viewFilename = new URL('../src/components/NestExperience.vue', import.meta.url)
const viewSfc = compileSfc(viewFilename.pathname, 'fourteenth-parent')
const viewCode = transpile(viewSfc.script.content)
const viewTemplateCompiled = compileTemplate({
  source: viewSfc.descriptor.template.content,
  filename: viewFilename.pathname,
  id: 'fourteenth-parent-template',
  compilerOptions: { bindingMetadata: viewSfc.script.bindings, expressionPlugins: ['typescript'] },
})
assert.deepEqual(viewTemplateCompiled.errors, [])
const viewTemplateCode = transpile(viewTemplateCompiled.code)

class TrustedMouseEvent {
  constructor(type = 'click', trusted = true) {
    this.type = type
    this.isTrusted = trusted
  }
}

function element(type, text = '') {
  return { type, text, children: [], props: {}, parent: null }
}

function makeRenderer(body) {
  return vue.createRenderer({
    createElement: element,
    createText: text => element('#text', text),
    createComment: text => element('#comment', text),
    setText(node, text) { node.text = text },
    setElementText(node, text) { node.text = text; node.children = [] },
    patchProp(node, key, _previous, next) { node.props[key] = next },
    parentNode: node => node.parent,
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    insert(node, parent, anchor = null) {
      if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, node)
      node.parent = parent
    },
    remove(node) {
      if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
      node.parent = null
    },
    querySelector(selector) { assert.equal(selector, 'body'); return body },
    insertStaticContent(content, parent, anchor) {
      const start = element('#static-start', content)
      const end = element('#static-end')
      const index = anchor ? parent.children.indexOf(anchor) : -1
      const at = index < 0 ? parent.children.length : index
      parent.children.splice(at, 0, start, end)
      start.parent = parent
      end.parent = parent
      return [start, end]
    },
  })
}

function compileModule(source, imports, host) {
  const module = { exports: {} }
  vm.runInNewContext(source, {
    module, exports: module.exports, console,
    document: host.document,
    window: host.window,
    Node: class Node {},
    HTMLElement: class HTMLElement {},
    MouseEvent: TrustedMouseEvent,
    performance: { now: () => 10_000 },
    requestAnimationFrame: callback => { host.frames.push(callback); return host.frames.length },
    cancelAnimationFrame() {},
    require(id) {
      assert.ok(id in imports, `Unregistered integration dependency: ${id}`)
      return imports[id]
    },
  })
  return module.exports
}

function fixture() {
  const host = { frames: [], listeners: new Map(), scenes: [], calls: [], writes: [] }
  const body = element('body')
  host.document = {
    hidden: false,
    activeElement: body,
    body: { style: { overflow: 'auto' } },
    addEventListener(name, callback) { host.listeners.set(name, callback) },
    removeEventListener(name, callback) { if (host.listeners.get(name) === callback) host.listeners.delete(name) },
    querySelector() { return null },
  }
  host.window = { matchMedia: () => ({ matches: true }), addEventListener() {}, removeEventListener() {} }
  let state
  class FakeScene {
    constructor(_canvas, _reduced, _builder, onState) {
      this.onState = onState
      this.disposed = false
      host.scenes.push(this)
    }
    stopMoving() { host.calls.push(['stop-moving']) }
    pointerCancel() {}
    resize() {}
    start() {}
    stop() {}
    isRunning() { return true }
    dispose() { this.disposed = true }
    visit(spot) { host.calls.push(['visit', spot]) }
    activate(kind) { host.calls.push(['activate', kind]) }
    playCatToy(kind) { host.calls.push(['toy', kind]); return true }
    setRoomGrowth(value) { host.calls.push(['growth', value]) }
    emitInteraction(kind, revision) {
      this.onState({ ...state.state.value, phase: 'inside', mode: 'walk', bookOpen: false,
        interaction: { kind, revision } })
    }
  }

  const componentModule = compileModule(cardCode, { vue, '@/nest/cat-interaction-cards': catCards }, host)
  const imports = {
    vue: { ...vue, onMounted() {}, onBeforeUnmount() {} },
    '@/nest/cat-growth': { createCatGrowthVisit: care.createCatGrowthVisit },
    '@/nest/cat-collection': collection,
    '@/nest/cat-seasonal-activity': { sampleCatSeasonalActivity: () => ({ title: '', description: '', headTilt: 0, tailSway: 0, earTilt: 0 }) },
    '@/nest/visitor-greetings': greetings,
    '@/nest/visitor-reaction': visitorReaction,
    '@/nest/visitor-activity': activity,
    '@/nest/offline-weather-preview': weatherPreview,
    '@/nest/decoration-planner': planner,
    '@/nest/furniture-editor': furniture,
    '@/nest/touch-controls': touchControls,
    '@/nest/visitor-journey': visitorJourney,
    '@/components/NestVisitorJourney.vue': { default: {} },
    '@/nest/room-growth': growth,
    '@/nest/accessibility-policy': accessibility,
    '@/nest/visitor-achievements': achievements,
    '@/nest/voice-bubbles': bubbles,
    '@/nest/visitor-leaderboard': rankings,
    '@/nest/visitor-board': board,
    '@/nest/room-ambience': { ROOM_AMBIENCES: [{ id: 'home', label: 'Home' }, { id: 'reading', label: 'Read' }, { id: 'cinema', label: 'Cinema' }] },
    '@/nest/room-ambience-favorites': ambienceFavorites,
    '@/nest/routine-reminder': routineReminder,
    '@/nest/room-ambience-rotation': ambienceRotation,
    '@/nest/cat-status': catStatus,
    '@/config': { coupleConfig: { names: ['A', 'B'] } },
    '@/composables/useProfileHome': { useProfileHome: () => ({ homePath: vue.computed(() => '/') }) },
    '@/nest/build-cat': { buildCat() {} },
    '@/nest/enhanced-scene': { EnhancedNestScene: FakeScene },
    '@/nest/bookshelf-catalog': { getShelfBook() {} },
    '@/content/nest-objects': objects,
    '@/content/nest-station': station,
    '@/lib/nest-object-discoveries': discoveries,
    '@/utils': { safeStorage: { get: () => null, set: (...args) => { host.writes.push(args); return true } } },
    '@/components/NestCatInteractionCards.vue': componentModule,
  }
  for (const name of ['NestCatDiaryLane13', 'NestVisitorActivity', 'NestDecorationPlanner', 'NestWeatherPreview', 'NestStation', 'NestVisitorNote',
    'NestVisitorGreetings', 'NestRoomGrowth', 'NestDecorationShop', 'NestAchievementWall', 'NestCatStatus', 'NestAudioControls',
    'NestObjectAtlas', 'NestPhotoMode', 'NestVisitorWall', 'NestVisitorPhotos', 'NestCatGames', 'NestCatOutfits', 'NestRoomFestivals',
    'NestAchievements', 'NestVoiceBubbles', 'NestFurnitureEditor', 'NestVisitorLeaderboard', 'NestCatGrowth', 'NestCatCollection', 'NestVisitorBoard']) {
    imports[`@/components/${name}.vue`] = { default: {} }
  }
  const parentModule = compileModule(viewCode, imports, host)
  state = parentModule.default.setup({}, { expose() {} })
  const templateModule = compileModule(viewTemplateCode, {
    vue: { ...vue, resolveComponent: name => ({ name }), withDirectives: vnode => vnode },
  }, host)
  const renderView = templateModule.render
  const root = element('root')
  const renderer = makeRenderer(body)
  state.state.value = { ...state.state.value, phase: 'inside', mode: 'walk', bookOpen: false }
  state.ready.value = true
  state.settledInside.value = true
  state.actionsOpen.value = true

  const all = () => {
    const result = []
    function visit(node) { result.push(node); node.children.forEach(visit) }
    visit(root)
    return result
  }
  const find = predicate => all().find(predicate)
  const cardButton = id => find(node => node.props['data-cat-interaction-card'] === id)
  const performButton = () => find(node => Object.hasOwn(node.props, 'data-cat-interaction-perform'))
  const childVNode = () => {
    const result = []
    const visit = node => {
      if (!node || typeof node !== 'object') return
      result.push(node)
      if (Array.isArray(node.children)) node.children.forEach(visit)
    }
    visit(renderView({}, [], {}, vue.proxyRefs(state), {}, {}))
    return result.find(node => node.type === componentModule.default || node.type === state.NestCatInteractionCards)
  }
  async function syncPanel() {
    await vue.nextTick()
    const vnode = childVNode()
    if (vnode?.type.__asyncLoader) {
      assert.equal(await vnode.type.__asyncLoader(), componentModule.default, 'lazy loader resolves the registered real interaction card')
    }
    renderer.render(childVNode() ?? null, root)
    await vue.nextTick()
  }
  async function initializeScene() {
    state.canvasRef.value = { focus() {} }
    await state.initialize()
    host.frames.at(-1)?.()
    await vue.nextTick()
    state.state.value = { ...state.state.value, phase: 'inside', mode: 'walk', bookOpen: false }
    state.ready.value = true
    state.settledInside.value = true
    state.actionsOpen.value = true
    await vue.nextTick()
    return host.scenes.at(-1)
  }
  async function openPanel() {
    state.actionsOpen.value = true
    state.toggleLocalPanel('cat-interactions')
    await syncPanel()
  }
  async function click(node, event = new TrustedMouseEvent()) {
    assert.ok(node, 'expected a rendered card button')
    node.props.onClick(event)
    await vue.nextTick()
    return event
  }
  return {
    ...host, state, root, all, find, cardButton, performButton, childVNode, initializeScene, openPanel, syncPanel, click,
    text: () => all().map(node => node.text ?? '').join(' '),
    unmount() { renderer.render(null, root); state.scene?.dispose() },
  }
}

const trustedClick = () => new TrustedMouseEvent('click', true)

async function executeCard(f, action) {
  await f.openPanel()
  const activityBefore = [...f.state.visitorActivityLog.entries]
  const achievementsBefore = f.state.achievements.value
  await f.click(f.cardButton(action))
  assert.ok(f.performButton(), 'selecting a card only exposes explicit confirmation')
  const confirmation = f.performButton()
  const click = trustedClick()
  confirmation.props.onClick(click)
  await vue.nextTick()
  await f.syncPanel()
  return { click, activityBefore, achievementsBefore }
}

function parentCallback(f) {
  const vnode = f.childVNode()
  assert.ok(vnode, 'the real compiled parent template mounts the card component')
  assert.equal(typeof vnode.props.onPerform, 'function')
  return { callback: vnode.props.onPerform, session: vnode.props.sessionToken, generation: vnode.props.sceneGeneration }
}

test('compiled NestView and real interaction cards dispatch pet, wand and yarn without fabricating progress', async t => {
  const f = fixture()
  t.after(() => f.unmount())
  const scene = await f.initializeScene()
  assert.ok(scene)

  for (const [action, expected, kind, achievementObject] of [
    ['pet', [['stop-moving'], ['visit', 'cat'], ['activate', 'cat']], 'cat', 'cat'],
    ['wand', [['stop-moving'], ['toy', 'wand']], 'wand', undefined],
    ['yarn', [['stop-moving'], ['toy', 'yarn']], 'yarn', 'yarn'],
  ]) {
    f.calls.length = 0
    const receiptBefore = f.state.catInteractionReceipt.value
    const { activityBefore, achievementsBefore } = await executeCard(f, action)
    assert.deepEqual(f.calls, expected, `parent delegates ${action} to the existing scene action`)
    assert.equal(f.state.actionsOpen.value, false, 'successful request closes the action menu')
    assert.equal(f.state.catInteractionReceipt.value, receiptBefore, 'successful request alone does not change the scene receipt')
    assert.equal(f.state.localPanel.value, undefined, 'successful request closes and invalidates its local panel')
    assert.deepEqual(f.state.visitorActivityLog.entries, [], 'requesting an action clears the local panel; it does not record completion')
    assert.equal(f.state.achievements.value, achievementsBefore, 'card selection and request do not award achievements')
    assert.deepEqual(activityBefore, [], 'opening a local panel starts with a clean visit-only log')

    const previousRevision = f.state.state.value.interaction?.revision ?? 0
    scene.emitInteraction(kind, previousRevision + 1)
    assert.equal(f.state.catInteractionReceipt.value, action, 'only the matching real scene revision sets its fixed receipt')
    assert.equal(f.state.visitorActivityLog.entries.length, 1, 'only an actual scene revision records activity')
    if (achievementObject) {
      assert.ok(f.state.achievements.value.interactions.includes(achievementObject), 'allowlisted scene revisions may update their achievement')
      assert.notEqual(f.state.achievements.value, achievementsBefore)
    } else {
      assert.equal(f.state.achievements.value, achievementsBefore, 'unlisted toy actions do not fabricate an achievement')
    }
  }
})

test('receipts require a deduplicated safe scene revision, survive panel closure, and clear on ineligibility or generation reset', async t => {
  const f = fixture()
  t.after(() => f.unmount())
  const scene = await f.initializeScene()
  const assertReceipt = (expected, message) => assert.equal(f.state.catInteractionReceipt.value, expected, message)

  await f.openPanel()
  await f.click(f.cardButton('pet'))
  f.performButton().props.onClick(trustedClick())
  assertReceipt(null)
  assert.equal(f.state.actionsOpen.value, false)

  scene.emitInteraction('cat', 1)
  assertReceipt('pet')
  assert.equal(f.state.actionsOpen.value, false, 'receipt does not require the action menu to stay open')
  await f.openPanel()
  await f.syncPanel()
  assert.match(f.text(), /场景已确认：摸摸麦麦/)
  scene.emitInteraction('cat', 1)
  assertReceipt('pet')
  scene.emitInteraction('feed', 2)
  assertReceipt('pet')
  scene.emitInteraction('tea', 3)
  assertReceipt('pet')
  scene.emitInteraction('wand', 4)
  assertReceipt('wand')
  scene.emitInteraction('yarn', 5)
  assertReceipt('yarn')

  scene.emitInteraction('cat', Number.MAX_SAFE_INTEGER + 1)
  assertReceipt('yarn')
  scene.emitInteraction('feed', 6)
  assertReceipt('yarn', 'feed is not a receipt kind')

  const callback = parentCallback(f)
  callback.callback(trustedClick(), 'pet', callback.session - 1, callback.generation)
  assertReceipt('yarn', 'stale callbacks cannot set or clear accepted receipts')

  f.document.hidden = true
  f.state.visibilityChanged()
  assertReceipt(null)
  f.document.hidden = false
  await f.initializeScene()
  assertReceipt(null)
  const replacement = f.scenes.at(-1)
  replacement.emitInteraction('wand', 1)
  assertReceipt('wand')

  f.state.state.value = { ...f.state.state.value, phase: 'leaving' }
  await vue.nextTick()
  assertReceipt(null)
  f.state.state.value = { ...f.state.state.value, phase: 'inside', bookOpen: true }
  await vue.nextTick()
  assertReceipt(null)
  f.state.state.value = { ...f.state.state.value, bookOpen: false }
  replacement.emitInteraction('yarn', 2)
  assertReceipt('yarn')
  f.state.error.value = true
  await vue.nextTick()
  assertReceipt(null)
})

test('captured callbacks reject stale panel tokens, replaced scenes, hidden documents and closed menus', async t => {
  const f = fixture()
  t.after(() => f.unmount())
  const firstScene = await f.initializeScene()

  await f.openPanel()
  f.calls.length = 0
  const currentPanel = parentCallback(f)
  const activityBefore = [...f.state.visitorActivityLog.entries]
  const achievementsBefore = JSON.stringify(f.state.achievements.value)
  currentPanel.callback(trustedClick(), 'pet', currentPanel.session - 1, currentPanel.generation)
  currentPanel.callback(trustedClick(), 'pet', currentPanel.session, currentPanel.generation - 1)
  assert.deepEqual(f.calls, [], 'mismatched session tokens and scene generations cannot dispatch')
  assert.deepEqual(f.state.visitorActivityLog.entries, activityBefore, 'stale child callbacks cannot record visit progress')
  assert.equal(JSON.stringify(f.state.achievements.value), achievementsBefore, 'stale child callbacks cannot award achievements')

  const fromClosedPanel = currentPanel
  f.state.toggleLocalPanel('status')
  await f.syncPanel()
  fromClosedPanel.callback(trustedClick(), 'pet', fromClosedPanel.session, fromClosedPanel.generation)
  assert.deepEqual(f.calls, [], 'a replaced menu invalidates a captured child callback')

  await f.openPanel()
  const fromOldScene = parentCallback(f)
  await f.initializeScene()
  const replacement = f.scenes.at(-1)
  assert.notEqual(replacement, firstScene)
  assert.equal(firstScene.disposed, true)
  f.calls.length = 0
  fromOldScene.callback(trustedClick(), 'wand', fromOldScene.session, fromOldScene.generation)
  assert.deepEqual(f.calls, [], 'a prior scene generation cannot dispatch into a replacement scene')

  await f.openPanel()
  const fromHiddenView = parentCallback(f)
  f.document.hidden = true
  f.state.visibilityChanged()
  await f.syncPanel()
  f.calls.length = 0
  fromHiddenView.callback(trustedClick(), 'yarn', fromHiddenView.session, fromHiddenView.generation)
  assert.deepEqual(f.calls, [], 'hidden views close the menu and reject saved callbacks')
  assert.equal(f.state.localPanel.value, undefined)
  assert.equal(f.state.actionsOpen.value, false)
})

test('real component selection, scene failure and dismissals cannot count as completed actions', async t => {
  const f = fixture()
  t.after(() => f.unmount())
  const scene = await f.initializeScene()
  await f.openPanel()

  await f.click(f.cardButton('pet'))
  assert.equal(f.performButton().props.disabled, false)
  assert.equal(f.state.achievements.value.interactionCount, undefined)
  assert.deepEqual(f.state.visitorActivityLog.entries, [])
  await f.click(f.cardButton('wand'), new TrustedMouseEvent('click', false))
  assert.deepEqual(f.state.visitorActivityLog.entries, [], 'untrusted selection cannot generate progress')

  f.state.state.value = { ...f.state.state.value, phase: 'leaving' }
  const callback = parentCallback(f)
  callback.callback(trustedClick(), 'pet', callback.session, callback.generation)
  assert.deepEqual(f.calls, [], 'feature and scene lifecycle guards reject actions once leaving')
  assert.deepEqual(f.state.visitorActivityLog.entries, [])
  assert.equal(f.state.achievements.value.catInteractions, undefined)
  assert.equal(scene.disposed, false)
})
