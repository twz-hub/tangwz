import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as objectContent from '../src/content/nest-objects.ts'
import * as discoveries from '../src/lib/nest-object-discoveries.ts'
import * as station from '../src/content/nest-station.ts'
import * as visitorReaction from '../src/nest/visitor-reaction.ts'
import * as greetings from '../src/nest/visitor-greetings.ts'
import * as growth from '../src/nest/room-growth.ts'
import * as accessibility from '../src/nest/accessibility-policy.ts'
import * as achievements from '../src/nest/visitor-achievements.ts'
import * as achievementGuide from '../src/nest/visitor-achievement-guide.ts'
import * as bubbles from '../src/nest/voice-bubbles.ts'
import * as rankings from '../src/nest/visitor-leaderboard.ts'
import { createCatGrowthVisit } from '../src/nest/cat-growth.ts'
import * as catCollection from '../src/nest/cat-collection.ts'
import * as catStatus from '../src/nest/cat-status.ts'
import { createVisitorBoard } from '../src/nest/visitor-board.ts'
import * as visitorActivity from '../src/nest/visitor-activity.ts'
import * as weatherPreview from '../src/nest/offline-weather-preview.ts'
import * as planner from '../src/nest/decoration-planner.ts'
import * as furniture from '../src/nest/furniture-editor.ts'
import * as touchControls from '../src/nest/touch-controls.ts'
import * as visitorJourney from '../src/nest/visitor-journey.ts'
import * as ambienceFavorites from '../src/nest/room-ambience-favorites.ts'
import * as routineReminder from '../src/nest/routine-reminder.ts'
import * as ambienceRotation from '../src/nest/room-ambience-rotation.ts'

const viewFilename = new URL('../src/components/NestExperience.vue', import.meta.url)
const viewSource = readFileSync(viewFilename, 'utf8')
const { descriptor: viewDescriptor, errors: viewErrors } = parse(viewSource)
assert.deepEqual(viewErrors, [])
const viewScript = compileScript(viewDescriptor, { id: 'nest-eleventh-visitor-integration' }).content.replaceAll('import.meta.env.DEV', 'false')
const compiledView = ts.transpileModule(viewScript, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

const greetingsFilename = new URL('../src/components/NestVisitorGreetings.vue', import.meta.url)
const greetingsSource = readFileSync(greetingsFilename, 'utf8')
const { descriptor: greetingsDescriptor, errors: greetingsErrors } = parse(greetingsSource)
assert.deepEqual(greetingsErrors, [])
const greetingsScript = compileScript(greetingsDescriptor, { id: 'nest-eleventh-greetings', inlineTemplate: true })
const compiledGreetings = ts.transpileModule(greetingsScript.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

class TrustedMouseEvent {
  constructor(type, isTrusted = true) { this.type = type; this.isTrusted = isTrusted }
}

function mountView({ hidden = false, storageFails = false, now = 10000 } = {}) {
  const module = { exports: {} }
  const writes = []
  const frames = []
  const listeners = new Map()
  const document = {
    hidden,
    addEventListener(name, callback) { listeners.set(name, callback) },
    removeEventListener(name, callback) { if (listeners.get(name) === callback) listeners.delete(name) },
  }
  const window = {
    matchMedia: () => ({ matches: true }),
    addEventListener() {}, removeEventListener() {},
  }
  const imports = {
    vue: { ...vue, onMounted() {}, onBeforeUnmount() {} },
    '@/nest/cat-growth': { createCatGrowthVisit },
    '@/nest/visitor-activity': visitorActivity,
    '@/nest/offline-weather-preview': weatherPreview,
    '@/nest/decoration-planner': planner,
    '@/nest/furniture-editor': furniture,
    '@/nest/touch-controls': touchControls,
    '@/nest/visitor-journey': visitorJourney,
    '@/components/NestVisitorJourney.vue': { default: {} },
    '@/nest/cat-collection': catCollection,
    '@/nest/cat-seasonal-activity': { sampleCatSeasonalActivity: () => ({ title: '', description: '', headTilt: 0, tailSway: 0, earTilt: 0 }) },
    '@/nest/visitor-board': { createVisitorBoard },
    '@/config': { coupleConfig: { names: ['A', 'B'] } },
    '@/composables/useProfileHome': { useProfileHome: () => ({ homePath: vue.computed(() => '/') }) },
    '@/nest/build-cat': {}, '@/nest/enhanced-scene': {},
    '@/nest/bookshelf-catalog': { getShelfBook() {} },
    '@/content/nest-objects': objectContent,
    '@/content/nest-station': station,
    '@/components/NestStation.vue': { default: {} },
    '@/components/NestCatDiaryLane13.vue': { default: {} },
    '@/components/NestVisitorActivity.vue': { default: {} },
    '@/components/NestDecorationPlanner.vue': { default: {} },
    '@/components/NestWeatherPreview.vue': { default: {} },
    '@/components/NestVisitorNote.vue': { default: {} },
    '@/components/NestVisitorGreetings.vue': { default: {} },
    '@/components/NestCatInteractionCards.vue': { default: {} },
    '@/components/NestDecorationShop.vue': { default: {} },
    '@/components/NestAchievementWall.vue': { default: {} },
    '@/components/NestCatStatus.vue': { default: {} },
    '@/nest/cat-status': catStatus,
    '@/components/NestRoomGrowth.vue': { default: {} },
    '@/components/NestAudioControls.vue': { default: { name: 'NestAudioControls' } },
    '@/nest/visitor-reaction': visitorReaction,
    '@/nest/visitor-greetings': greetings,
    '@/nest/room-growth': growth,
    '@/nest/room-ambience': { ROOM_AMBIENCES: [{ id: 'home', label: 'Home' }, { id: 'reading', label: 'Read' }, { id: 'cinema', label: 'Cinema' }] },
    '@/nest/room-ambience-favorites': ambienceFavorites,
    '@/nest/routine-reminder': routineReminder,
    '@/nest/room-ambience-rotation': ambienceRotation,
    '@/nest/accessibility-policy': accessibility,
    '@/nest/visitor-achievements': achievements,
    '@/nest/visitor-achievement-guide': achievementGuide,
    '@/nest/voice-bubbles': bubbles,
    '@/nest/visitor-leaderboard': rankings,
    '@/lib/nest-object-discoveries': discoveries,
    '@/utils': { safeStorage: { get: () => null, set: (...args) => { writes.push(args); return !storageFails } } },
    '@/components/NestObjectAtlas.vue': { default: {} },
    '@/components/NestPhotoMode.vue': { default: {} },
    '@/components/NestVisitorWall.vue': { default: {} },
    '@/components/NestVisitorPhotos.vue': { default: {} },
    '@/components/NestCatGames.vue': { default: {} },
  }
  vm.runInNewContext(compiledView, {
    module, exports: module.exports, console, window, document, Node: class Node {}, HTMLElement: class HTMLElement {},
    MouseEvent: TrustedMouseEvent,
    performance: { now: () => now }, requestAnimationFrame(callback) { frames.push(callback); return frames.length }, cancelAnimationFrame() {},
    ResizeObserver: class { observe() {} disconnect() {} },
    require(id) { assert.ok(id in imports, `Unexpected NestView dependency: ${id}`); return imports[id] },
  })
  const state = module.exports.default.setup({}, { expose() {} })
  state.state.value = { ...state.state.value, phase: 'inside', mode: 'walk', bookOpen: false }
  state.ready.value = true
  state.settledInside.value = true
  state.actionsOpen.value = true
  state.localPanel.value = 'greetings'
  const calls = []
  const activeScene = {
    reactToVisitor(mood) { calls.push(['react', mood]); return true },
    stopMoving() { calls.push(['stopMoving']) }, pointerCancel() { calls.push(['pointerCancel']) },
  }
  state.scene = activeScene
  return {
    state, writes, calls, frames, document, listeners,
    rebuild() { state.scene = { ...activeScene, reactToVisitor(mood) { calls.push(['replacement-react', mood]); return true } } },
    setNow(value) { now = value },
  }
}

function mountGreetings({ disabled = false, status = '' } = {}) {
  const module = { exports: {} }
  const events = []
  vm.runInNewContext(compiledGreetings, {
    module, exports: module.exports, MouseEvent: TrustedMouseEvent,
    require(id) {
      if (id === 'vue') return vue
      if (id === '@/nest/visitor-greetings') return greetings
      assert.fail(`Unexpected greetings dependency: ${id}`)
    },
  })
  const CompiledGreetings = module.exports.default
  const element = (type, text = '') => ({ type, text, children: [], props: {}, parent: null })
  const renderer = vue.createRenderer({
    createElement: element, createText: text => element('#text', text), createComment: text => element('#comment', text),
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
    remove(node) { if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = null },
  })
  const root = element('root')
  const app = renderer.createApp({ render: () => vue.h(CompiledGreetings, { disabled, status, onGreet: mood => events.push(['greet', mood]) }) })
  app.mount(root)
  function findAll(type, node = root) { return [...(node.type === type ? [node] : []), ...node.children.flatMap(child => findAll(type, child))] }
  function click(mood, trusted = true) {
    const index = greetings.VISITOR_GREETINGS.findIndex(card => card.mood === mood)
    assert.notEqual(index, -1, `Unknown greeting fixture ${mood}`)
    const button = findAll('button')[index]
    assert.ok(button)
    button.props.onClick(new TrustedMouseEvent('click', trusted))
  }
  return { app, events, findAll, click }
}

test('trusted fixed greeting reaches NestView through its child event and shares the five-second reaction cooldown', () => {
  const sourceTemplate = viewDescriptor.template.content
  assert.match(sourceTemplate, /<NestVisitorGreetings[^>]*:disabled="[^"]*"[^>]*:status="[^"]*"[^>]*@greet="greetVisitor"/s)
  assert.match(sourceTemplate, /id="nest-visitor-greetings"/)
  const { state, calls, writes } = mountView()
  const child = mountGreetings()
  child.click('curious')
  assert.deepEqual(child.events, [['greet', 'curious']])
  assert.equal(state.greetVisitor(child.events[0][1]), 'accepted')
  assert.deepEqual(calls, [['react', 'curious']])
  state.openVisitorNote()
  assert.equal(state.reactToVisitor('calm'), 'cooldown', 'greeting and note must share the same gate')
  state.wallOpen.value = true
  assert.equal(state.reactFromWall('playful'), 'cooldown', 'greeting and wall must share the same gate')
  assert.deepEqual(writes, [], 'greetings do not write text or award persistent progress')
  assert.deepEqual(state.achievements.value, achievements.createVisitorAchievementState())
})

test('untrusted or unsupported component greeting never emits; coordinator rejects hidden, inactive, reading and rebuilt states', () => {
  const child = mountGreetings()
  child.click('calm', false)
  assert.deepEqual(child.events, [])
  const disabled = mountGreetings({ disabled: true })
  assert.ok(disabled.findAll('button').every(button => button.props.disabled))
  disabled.app.unmount()
  const fixture = mountView()
  const { state, calls, document, writes } = fixture
  for (const block of [
    () => { state.localPanel.value = 'board' },
    () => { state.localPanel.value = 'greetings'; state.actionsOpen.value = false },
    () => { state.actionsOpen.value = true; state.settledInside.value = false },
    () => { state.settledInside.value = true; state.state.value.bookOpen = true },
    () => { state.state.value.bookOpen = false; state.shelfSwitching.value = true },
    () => { state.shelfSwitching.value = false; state.disposed = true },
    () => { state.disposed = false; document.hidden = true },
  ]) {
    block()
    assert.equal(state.greetVisitor('affectionate'), 'unavailable')
    assert.equal(calls.length, 0)
    assert.deepEqual(writes, [])
  }
  document.hidden = false
  state.ready.value = true
  state.settledInside.value = true
  state.state.value.bookOpen = false
  state.shelfSwitching.value = false
  state.disposed = false
  state.localPanel.value = 'greetings'
  state.actionsOpen.value = true
  state.ready.value = false
  assert.equal(state.greetVisitor('affectionate'), 'unavailable', 'the rebuild gap cannot target the disposed scene')
  fixture.rebuild()
  state.ready.value = true
  assert.equal(state.greetVisitor('affectionate'), 'accepted', 'a valid greeting acts on the current replacement scene')
  assert.deepEqual(calls, [['replacement-react', 'affectionate']])
  assert.deepEqual(state.achievements.value, achievements.createVisitorAchievementState())
})

test('greeting never creates achievements and confirmation reset cannot itself award a badge', () => {
  const { state, calls, writes } = mountView({ storageFails: true })
  state.achievements.value = achievements.applyVisitorAchievementEvent(state.achievements.value, { type: 'interaction', object: 'cat' })
  state.actionsOpen.value = true
  state.localPanel.value = 'greetings'
  assert.equal(state.greetVisitor('playful'), 'accepted')
  assert.deepEqual(state.achievements.value.interactions, ['cat'])
  assert.deepEqual(writes, [])
  state.resetAchievements()
  assert.deepEqual(state.achievements.value, achievements.createVisitorAchievementState())
  assert.deepEqual(writes.map(([key]) => key), [achievements.VISITOR_ACHIEVEMENTS_KEY])
  assert.deepEqual(calls, [['react', 'playful']])
  assert.doesNotMatch(viewSource, /greeting[^\n]*recordAchievement|recordAchievement[^\n]*greeting/i)
})

test('greeting integration compiles and keeps fixed presentation text out of its handler and storage paths', () => {
  const result = compileTemplate({ source: greetingsDescriptor.template.content, filename: greetingsFilename.pathname, id: 'nest-eleventh-greetings', compilerOptions: { bindingMetadata: greetingsScript.bindings } })
  assert.deepEqual(result.errors, [])
  assert.match(greetingsDescriptor.template.content, /@click="greet\(\$event, card\.mood\)"/)
  assert.match(greetingsSource, /emit\('greet', mood\)/)
  assert.match(viewSource, /function greetVisitor\(mood: VisitorMood\)/)
  assert.match(viewSource, /scene\?\.reactToVisitor\?\.\(mood\) === true/)
  assert.doesNotMatch(viewSource, /greetVisitor\([^)]*text|recordAchievement\(\{[^}]*text/)
  assert.doesNotMatch(greetingsSource, /localStorage|sessionStorage|fetch\(|sendBeacon|v-html/)
})
