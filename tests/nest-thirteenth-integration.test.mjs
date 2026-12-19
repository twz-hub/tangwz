import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as diary13 from '../src/nest/cat-diary-lane13.ts'
import * as activity from '../src/nest/visitor-activity.ts'
import * as activityAlbum from '../src/nest/visitor-activity-album.ts'
import * as planner from '../src/nest/decoration-planner.ts'
import * as growth from '../src/nest/room-growth.ts'
import * as furniture from '../src/nest/furniture-editor.ts'
import * as weatherPreview from '../src/nest/offline-weather-preview.ts'
import * as roomFestivalGuide from '../src/nest/room-festival-guide.ts'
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
import * as touchControls from '../src/nest/touch-controls.ts'
import * as visitorJourney from '../src/nest/visitor-journey.ts'
import * as ambienceFavorites from '../src/nest/room-ambience-favorites.ts'
import * as routineReminder from '../src/nest/routine-reminder.ts'
import * as ambienceRotation from '../src/nest/room-ambience-rotation.ts'
import * as gameRecord from '../src/nest/game-record.ts'

const transpile = source => ts.transpileModule(source.replaceAll('import.meta.env.DEV', 'false'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

function compileComponent(name) {
  const filename = new URL(`../src/components/${name}.vue`, import.meta.url)
  const { descriptor, errors } = parse(readFileSync(filename, 'utf8'))
  assert.deepEqual(errors, [])
  const script = compileScript(descriptor, { id: `thirteenth-${name}`, inlineTemplate: true })
  return transpile(script.content)
}

const componentCode = {
  NestCatDiaryLane13: compileComponent('NestCatDiaryLane13'),
  NestVisitorActivity: compileComponent('NestVisitorActivity'),
  NestDecorationPlanner: compileComponent('NestDecorationPlanner'),
}

const viewFilename = new URL('../src/components/NestExperience.vue', import.meta.url)
const viewSource = readFileSync(viewFilename, 'utf8')
const { descriptor: viewDescriptor, errors: viewErrors } = parse(viewSource)
assert.deepEqual(viewErrors, [])
const viewScript = transpile(compileScript(viewDescriptor, { id: 'nest-thirteenth-view' }).content)
const viewTemplate = transpile(compileTemplate({
  source: viewDescriptor.template.content,
  filename: viewFilename.pathname,
  id: 'nest-thirteenth-view',
  compilerOptions: { bindingMetadata: compileScript(viewDescriptor, { id: 'nest-thirteenth-template' }).bindings, expressionPlugins: ['typescript'] },
}).code)

class TrustedMouseEvent {
  constructor(type = 'click', trusted = true) {
    this.type = type
    this.isTrusted = trusted
  }
}

function element(type, text = '') {
  return { type, text, children: [], props: {}, parent: null }
}

function createHost() {
  const listeners = new Map()
  const document = {
    hidden: false,
    activeElement: element('body'),
    body: { style: { overflow: 'auto' } },
    addEventListener(name, callback) { listeners.set(name, callback) },
    removeEventListener(name, callback) { if (listeners.get(name) === callback) listeners.delete(name) },
  }
  const window = { matchMedia: () => ({ matches: true }), addEventListener() {}, removeEventListener() {} }
  const renderer = vue.createRenderer({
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
  })
  const root = element('root')
  function all() {
    const result = []
    function visit(node) { result.push(node); node.children.forEach(visit) }
    visit(root)
    return result
  }
  return { document, window, renderer, root, listeners, all }
}

function load(source, imports, host) {
  const module = { exports: {} }
  const executable = source
    .replaceAll("Promise.resolve().then(() => require('@/nest/game-record'))", "Promise.resolve(require('@/nest/game-record'))")
    .replaceAll("Promise.resolve().then(() => require('@/components/NestCatGames.vue'))", "Promise.resolve(require('@/components/NestCatGames.vue'))")
  vm.runInNewContext(executable, {
    module,
    exports: module.exports,
    console,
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

function mountComponent(name, props, overrides = {}) {
  const host = createHost()
  host.frames = []
  const imports = {
    vue,
    '@/nest/cat-diary-lane13': diary13,
    '@/nest/visitor-activity': activity,
    '@/nest/visitor-activity-album': activityAlbum,
    '@/nest/decoration-planner': planner,
    '@/nest/furniture-editor': furniture,
    '@/nest/room-growth': growth,
    ...overrides,
  }
  const component = load(componentCode[name], imports, host).default
  const current = vue.shallowRef({ ...props })
  const app = host.renderer.createApp({ render: () => vue.h(component, current.value) })
  app.mount(host.root)
  function update(next) { current.value = { ...current.value, ...next }; return vue.nextTick() }
  function findAll(predicate) { return host.all().filter(predicate) }
  function find(predicate) { return findAll(predicate)[0] }
  function text() { return host.all().map(node => node.text ?? '').join(' ') }
  return { ...host, app, component, current, update, findAll, find, text }
}

function parentFixture({ scene = {} } = {}) {
  const host = createHost()
  host.frames = []
  const writes = []
  const imports = {
    vue: { ...vue, onMounted() {}, onBeforeUnmount() {} },
    '@/nest/cat-growth': { createCatGrowthVisit: care.createCatGrowthVisit },
    '@/nest/cat-collection': collection,
    '@/nest/cat-seasonal-activity': { sampleCatSeasonalActivity: () => ({ title: '', description: '', headTilt: 0, tailSway: 0, earTilt: 0 }) },
    '@/nest/room-ambience': { ROOM_AMBIENCES: [{ id: 'home', label: 'Home' }, { id: 'reading', label: 'Read' }, { id: 'cinema', label: 'Cinema' }] },
    '@/nest/room-ambience-favorites': ambienceFavorites,
    '@/nest/routine-reminder': routineReminder,
    '@/nest/room-ambience-rotation': ambienceRotation,
    '@/nest/visitor-greetings': greetings,
    '@/nest/visitor-reaction': visitorReaction,
    '@/nest/visitor-activity': activity,
    '@/nest/visitor-activity-album': activityAlbum,
    '@/nest/game-record': gameRecord,
    '@/nest/offline-weather-preview': weatherPreview,
    '@/nest/room-festival-guide': roomFestivalGuide,
    '@/nest/decoration-planner': planner,
    '@/nest/furniture-editor': furniture,
    '@/nest/room-growth': growth,
    '@/nest/accessibility-policy': accessibility,
    '@/nest/visitor-achievements': achievements,
    '@/nest/voice-bubbles': bubbles,
    '@/nest/visitor-leaderboard': rankings,
    '@/nest/visitor-board': board,
    '@/nest/cat-status': catStatus,
    '@/nest/touch-controls': touchControls,
    '@/nest/visitor-journey': visitorJourney,
    '@/components/NestVisitorJourney.vue': { default: {} },
    '@/config': { coupleConfig: { names: ['A', 'B'] } },
    '@/composables/useProfileHome': { useProfileHome: () => ({ homePath: vue.computed(() => '/') }) },
    '@/nest/build-cat': {},
    '@/nest/enhanced-scene': {},
    '@/nest/bookshelf-catalog': { getShelfBook() {} },
    '@/content/nest-objects': objects,
    '@/content/nest-station': station,
    '@/lib/nest-object-discoveries': discoveries,
    '@/utils': { safeStorage: { get: () => null, set: (...args) => { writes.push(args); return true } } },
    '@/components/NestCatDiaryLane13.vue': { default: {} },
    '@/components/NestVisitorActivity.vue': { default: {} },
    '@/components/NestCatGames.vue': { default: {} },
    '@/components/NestDecorationPlanner.vue': { default: {} },
    '@/components/NestWeatherPreview.vue': { default: {} },
    '@/components/NestStation.vue': { default: {} },
    '@/components/NestVisitorNote.vue': { default: {} },
    '@/components/NestVisitorGreetings.vue': { default: {} },
    '@/components/NestCatInteractionCards.vue': { default: {} },
    '@/components/NestRoomGrowth.vue': { default: {} },
    '@/components/NestDecorationShop.vue': { default: {} },
    '@/components/NestAchievementWall.vue': { default: {} },
    '@/components/NestCatStatus.vue': { default: {} },
    '@/components/NestAudioControls.vue': { default: {} },
    '@/components/NestObjectAtlas.vue': { default: {} },
    '@/components/NestPhotoMode.vue': { default: {} },
    '@/components/NestVisitorWall.vue': { default: {} },
    '@/components/NestVisitorPhotos.vue': { default: {} },
    '@/components/NestCatGames.vue': { default: {} },
  }
  const mounted = [], unmounted = []
  const viewImports = {
    ...imports,
    vue: {
      ...vue,
      onMounted: callback => mounted.push(callback),
      onBeforeUnmount: callback => unmounted.push(callback),
      resolveComponent: name => ({ name }),
      withDirectives: vnode => vnode,
    },
  }
  const scope = vue.effectScope()
  const state = scope.run(() => load(viewScript, viewImports, host).default.setup({}, { expose() {} }))
  const renderView = load(viewTemplate, viewImports, host).render
  state.scene = { stopMoving() {}, pointerCancel() {}, isRunning: () => false, stop() {}, ...scene }
  state.state.value = { ...state.state.value, phase: 'inside', mode: 'walk', bookOpen: false }
  state.ready.value = true
  state.settledInside.value = true
  state.actionsOpen.value = true
  async function prepareGameReplayHandler() {
    await state.openFeature('game')
    assert.equal(state.gameOpen.value, true, state.featureError.value)
    return state.gameReplayKeepsakeHandler
  }
  function dispose() {
    state.visitorActivityLog.dispose()
    state.invalidateFeatures()
    scope.stop()
  }
  function parentNodes() {
    const result = []
    function visit(node) {
      if (!node || typeof node !== 'object') return
      result.push(node)
      if (Array.isArray(node.children)) node.children.forEach(visit)
    }
    visit(renderView({}, [], {}, vue.proxyRefs(state), {}, {}))
    return result
  }
  return { ...host, state, writes, mounted, unmounted, parentNodes, renderView, prepareGameReplayHandler, dispose }
}

const controls = (mounted, attribute, value) => mounted.find(node => node.props[attribute] === value)
const buttons = mounted => mounted.findAll(node => node.type === 'button')

// Standalone panel regressions use the real compiled SFCs and the same tiny native
// renderer style as the existing Nest integration tests; no browser or full build.
test('lane13 diary chapters are visit-local, date-driven and reset on remount', async t => {
  const first = mountComponent('NestCatDiaryLane13', { date: new Date(2026, 11, 12, 12) })
  t.after(() => first.app.unmount())
  const chapterButtons = buttons(first)
  assert.equal(chapterButtons.length, 3)
  assert.equal(chapterButtons[0].props['aria-pressed'], true)
  const noticeTitle = first.find(node => node.type === 'h4')?.text
  chapterButtons[1].props.onClick(new TrustedMouseEvent())
  await vue.nextTick()
  assert.equal(chapterButtons[1].props['aria-pressed'], true)
  assert.notEqual(first.find(node => node.type === 'h4')?.text, noticeTitle)
  await first.update({ date: new Date(NaN) })
  assert.match(first.text(), /暂时无法读取本地日期/)
  first.app.unmount()
  const second = mountComponent('NestCatDiaryLane13', { date: new Date(2026, 11, 13, 12) })
  t.after(() => second.app.unmount())
  assert.equal(buttons(second)[0].props['aria-pressed'], true)
  assert.match(second.text(), /非实时天气/)
})

test('visitor activity records only fixed local markers and clears on close, hide and dispose', async t => {
  const log = activity.createVisitorActivityLog()
  const mounted = mountComponent('NestVisitorActivity', { log, visible: true })
  t.after(() => mounted.app.unmount())
  // The panel has no self-recording controls; only the parent forwards fixed
  // categories after a real completion.
  assert.equal(log.record('explore'), 'added')
  assert.equal(log.record('care'), 'added')
  await vue.nextTick()
  assert.deepEqual(log.entries.map(entry => entry.kind), ['explore', 'care'])
  assert.equal(log.record('not-allowlisted'), 'invalid')
  const section = mounted.find(node => node.type === 'section')
  section.props.onKeydown({ key: 'Escape', stopPropagation() {}, preventDefault() {} })
  await vue.nextTick()
  assert.deepEqual(log.entries, [])
  assert.equal(mounted.find(node => node.type === 'section'), undefined)
  assert.equal(mounted.listeners.size, 1, 'closing clears the panel but keeps its mounted visibility listener')
  await mounted.update({ visible: true })
  assert.equal(log.entries.length, 0, 'reopening cannot restore cleared entries')
  mounted.document.hidden = true
  mounted.listeners.get('visibilitychange')?.()
  assert.deepEqual(log.entries, [])
  mounted.app.unmount()
  assert.equal(log.record('care'), 'disposed')
})

test('decoration planner previews without mutation and emits only trusted current allowlist actions', async t => {
  let state = growth.createRoomGrowthState()
  for (const kind of ['cat', 'tea']) state = growth.recordRoomGrowthInteraction(state, kind)
  const events = []
  const mounted = mountComponent('NestDecorationPlanner', {
    state,
    selectedLayout: 'original',
    theme: 'spring',
    onSelectLayout: value => events.push(['layout', value]),
    onToggleDecoration: value => events.push(['toggle', value]),
  })
  t.after(() => mounted.app.unmount())
  const preview = controls(mounted, 'data-decoration-plan-preview', 'airy')
  preview.props.onClick(new TrustedMouseEvent())
  await vue.nextTick()
  assert.equal(preview.props['aria-pressed'], true)
  assert.deepEqual(events, [])
  const apply = mounted.find(node => node.props['data-decoration-plan-apply'] !== undefined)
  apply.props.onClick(new TrustedMouseEvent())
  assert.deepEqual(events, [['layout', 'airy']])
  const decor = controls(mounted, 'data-decoration-plan-toggle', 'wall-sprig')
  decor.props.onClick(new TrustedMouseEvent())
  assert.deepEqual(events, [['layout', 'airy'], ['toggle', 'wall-sprig']])
  preview.props.onClick(new TrustedMouseEvent('click', false))
  assert.deepEqual(events, [['layout', 'airy'], ['toggle', 'wall-sprig']], 'untrusted preview cannot create an apply event')
  assert.equal(planner.decorationPlanToggleId(state, 'keepsake-shelf'), null, 'locked decorations stay inert')
})

test('offline weather preview changes only its local motif and resets without clock or persistence side effects', () => {
  const controller = weatherPreview.createOfflineWeatherPreviewController()
  const date = new Date(2026, 2, 15, 16, 30)
  const auto = controller.sample(date)
  assert.equal(auto.previewMode, 'auto')
  const cycle = auto.cycle
  assert.equal(controller.setMode('snow'), true)
  const manual = controller.sample(date)
  assert.equal(manual.previewMode, 'snow')
  assert.equal(manual.season, auto.season)
  assert.deepEqual(manual.cycle, cycle)
  assert.equal(controller.setMode('snow'), false)
  assert.equal(controller.reset(), true)
  assert.equal(controller.getMode(), 'auto')
  assert.equal(controller.reset(), false)
  assert.equal(controller.setMode('invalid'), false)
  assert.equal(controller.getMode(), 'auto')
})

// These source/parent checks intentionally target the coordinator's named bridge;
// they become executable once the menu wiring lands, without modifying NestView.
test('NestExperience accepts only current-session replay keepsakes and preserves them for the existing album', async t => {
  const fixture = parentFixture()
  const { state } = fixture
  t.after(() => fixture.dispose())
  const before = JSON.stringify({ growth: state.catGrowth.value, achievements: state.achievements.value, ranking: state.leaderboard.value, game: state.gameRecord.value })
  const reportResult = handler => boardId => {
    let result
    handler(boardId, value => { result = value })
    return result
  }
  const current = await fixture.prepareGameReplayHandler()
  const record = reportResult(current)
  assert.equal(record('invalid'), 'invalid')
  assert.deepEqual(state.visitorActivityLog.entries, [])
  assert.equal(record('window'), 'added')
  assert.equal(record('window'), 'duplicate')
  const marked = state.visitorActivityLog.entries
  await state.closeFeature()
  assert.equal(record('alcove'), 'invalid')
  assert.equal(state.visitorActivityLog.entries, marked, 'closing the game keeps the confirmed visit mark but rejects old callbacks')
  state.actionsOpen.value = true
  state.toggleVisitorActivity()
  assert.equal(state.visitorActivityOpen.value, true)
  assert.equal(state.visitorActivityLog.entries, marked, 'opening the existing album preserves the current visit mark')
  state.toggleVisitorActivity()
  assert.equal(state.visitorActivityLog.entries.length, 0, 'closing the album clears visit-local records')

  const hiddenHandler = await fixture.prepareGameReplayHandler()
  fixture.document.hidden = true
  state.visibilityChanged()
  assert.equal(reportResult(hiddenHandler)('porch'), 'invalid')
  assert.deepEqual(state.visitorActivityLog.entries, [], 'hidden document rejects replay confirmation')
  fixture.document.hidden = false

  const oldSession = await fixture.prepareGameReplayHandler()
  await state.closeFeature()
  const nextSession = await fixture.prepareGameReplayHandler()
  assert.equal(reportResult(oldSession)('porch'), 'invalid')
  assert.deepEqual(state.visitorActivityLog.entries, [], 'superseded game session cannot leave a mark')
  assert.equal(reportResult(nextSession)('porch'), 'added')
  assert.equal(state.visitorActivityLog.entries.length, 1)
  for (let index = 1; index < activity.VISITOR_ACTIVITY_CAPACITY; index++) state.visitorActivityLog.record('care')
  assert.equal(reportResult(nextSession)('alcove'), 'full')
  assert.equal(state.visitorActivityLog.entries.length, activity.VISITOR_ACTIVITY_CAPACITY)
  assert.equal(JSON.stringify({ growth: state.catGrowth.value, achievements: state.achievements.value, ranking: state.leaderboard.value, game: state.gameRecord.value }), before)
  assert.deepEqual(fixture.writes, [], 'a replay marker never writes game, growth, achievement or leaderboard state')
})

test('NestExperience replay keepsake bridge is separate from game completion and constrained to the existing album path', () => {
  assert.match(viewSource, /function recordReplayKeepsake\([\s\S]*?boardId: unknown/)
  assert.match(viewSource, /visitorActivityLog\.recordReplayKeepsake\(boardId\)/)
  assert.match(viewSource, /@replay-keepsake="gameReplayKeepsakeHandler"/)
  assert.match(viewSource, /function completeGame\(/)
  assert.doesNotMatch(viewSource.slice(viewSource.indexOf('function recordReplayKeepsake'), viewSource.indexOf('function completeGame')), /completeGame|recordAchievement|recordVisitorLeaderboardScore|recordGameWin/)
  assert.match(viewSource, /clearLocalPanel\(false\)/)
})

test('NestView exposes all block13 lifecycle bridges in its actual template and script', () => {
  for (const name of ['visitorActivityLog', 'visitorActivityOpen', 'toggleVisitorActivity',
    'diaryLane13Open', 'diaryLane13Date', 'toggleDiaryLane13',
    'weatherPreviewMode', 'setWeatherPreview',
    'decorationPlannerOpen', 'toggleDecorationPlanner']) {
    assert.match(viewSource, new RegExp(`\\b${name}\\b`), name)
  }
  assert.match(viewSource, /NestVisitorActivity/)
  assert.match(viewSource, /:log="visitorActivityLog"/)
  assert.match(viewSource, /:visible="visitorActivityOpen"/)
  assert.match(viewSource, /@close="toggleVisitorActivity"/)
  assert.match(viewSource, /NestCatDiaryLane13/)
  assert.match(viewSource, /:date="diaryLane13Date"/)
  assert.match(viewSource, /diaryLane13Open/)
  assert.match(viewSource, /NestDecorationPlanner/)
  assert.match(viewSource, /:state="roomGrowth"/)
  assert.match(viewSource, /:selected-layout="furnitureLayout"/)
  assert.match(viewSource, /:theme="roomFestival"/)
  assert.match(viewSource, /<NestWeatherPreview/)
  assert.match(viewSource, /:selected="weatherPreviewMode"/)
  assert.match(viewSource, /:visible="actionsOpen && featureAvailable\(\)"/)
  assert.match(viewSource, /:disabled="!featureAvailable\(\)"/)
  assert.match(viewSource, /@select="setWeatherPreview"/)
  assert.match(viewSource, /setRoomWeatherPreview/)
})

test('NestView weather preview bridge forwards only the mode when the feature is available', () => {
  const calls = []
  const scene = {
    setRoomWeatherPreview: mode => calls.push(['preview', mode]),
    setRoomTimeMode: mode => calls.push(['room-time', mode]),
    setCatSeasonalActivity: value => calls.push(['cat-season', value]),
  }
  const fixture = parentFixture({ scene })
  const { state } = fixture
  const roomTime = state.roomTimeMode.value
  const gardenLights = state.state.value.gardenLightsOn
  state.setWeatherPreview('rain')
  assert.equal(state.weatherPreviewMode.value, 'rain')
  assert.deepEqual(calls, [['preview', 'rain']])
  assert.equal(state.roomTimeMode.value, roomTime)
  assert.equal(state.state.value.gardenLightsOn, gardenLights)
  state.setWeatherPreview('auto')
  assert.deepEqual(calls, [['preview', 'rain'], ['preview', 'auto']])
  state.actionsOpen.value = false
  state.setWeatherPreview('cloud')
  state.actionsOpen.value = true
  fixture.document.hidden = true
  state.setWeatherPreview('snow')
  assert.deepEqual(calls, [['preview', 'rain'], ['preview', 'auto']], 'closed or hidden feature cannot update scene')
})

test('NestView activity and diary bridges clear visit-local state across close and refresh', () => {
  const fixture = parentFixture()
  const { state } = fixture
  assert.equal(state.visitorActivityLog.record('care'), 'added')
  state.toggleVisitorActivity()
  assert.equal(state.visitorActivityOpen.value, true)
  state.toggleVisitorActivity()
  assert.equal(state.visitorActivityOpen.value, false)
  assert.deepEqual(state.visitorActivityLog.entries, [])
  state.diaryLane13Date.value = new Date(0)
  state.toggleDiaryLane13()
  assert.equal(state.diaryLane13Open.value, true)
  assert.notEqual(state.diaryLane13Date.value.getTime(), 0)
  state.toggleDiaryLane13()
  assert.equal(state.diaryLane13Open.value, false)
})

test('NestView decoration planner bridge uses existing furniture and growth setters only', () => {
  const calls = []
  const scene = {
    setFurnitureLayout: value => calls.push(['layout', value]),
    setRoomGrowth: value => calls.push(['growth', value]),
  }
  const fixture = parentFixture({ scene })
  const { state } = fixture
  state.toggleDecorationPlanner()
  assert.equal(state.decorationPlannerOpen.value, true)
  state.selectFurniture('airy')
  assert.deepEqual(calls, [['layout', 'airy']])
  let before = state.roomGrowth.value
  before = growth.recordRoomGrowthInteraction(before, 'cat')
  before = growth.recordRoomGrowthInteraction(before, 'tea')
  state.roomGrowth.value = before
  state.updateRoomGrowth(growth.toggleRoomGrowthDecoration(before, 'wall-sprig'))
  assert.deepEqual(calls[1]?.[0], 'growth')
  assert.equal(state.decorationPlannerOpen.value, true)
})
