import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as objects from '../src/content/nest-objects.ts'
import * as discoveries from '../src/lib/nest-object-discoveries.ts'
import * as station from '../src/content/nest-station.ts'
import * as reaction from '../src/nest/visitor-reaction.ts'
import * as greetings from '../src/nest/visitor-greetings.ts'
import * as growth from '../src/nest/room-growth.ts'
import * as accessibility from '../src/nest/accessibility-policy.ts'
import * as achievements from '../src/nest/visitor-achievements.ts'
import * as achievementGuide from '../src/nest/visitor-achievement-guide.ts'
import * as bubbles from '../src/nest/voice-bubbles.ts'
import * as rankings from '../src/nest/visitor-leaderboard.ts'
import * as care from '../src/nest/cat-growth.ts'
import * as collection from '../src/nest/cat-collection.ts'
import * as board from '../src/nest/visitor-board.ts'
import * as games from '../src/nest/cat-games.ts'
import * as gameRecord from '../src/nest/game-record.ts'
import * as shop from '../src/nest/decoration-shop.ts'
import * as catStatus from '../src/nest/cat-status.ts'
import * as catRoutine from '../src/nest/cat-routine.ts'
import * as visitorActivity from '../src/nest/visitor-activity.ts'
import * as weatherPreview from '../src/nest/offline-weather-preview.ts'
import * as planner from '../src/nest/decoration-planner.ts'
import * as furniture from '../src/nest/furniture-editor.ts'
import * as touchControls from '../src/nest/touch-controls.ts'
import * as visitorJourney from '../src/nest/visitor-journey.ts'
import * as ambience from '../src/nest/room-ambience.ts'
import * as ambienceFavorites from '../src/nest/room-ambience-favorites.ts'
import * as routineReminder from '../src/nest/routine-reminder.ts'
import * as ambienceRotation from '../src/nest/room-ambience-rotation.ts'

const transpile = source => ts.transpileModule(source.replaceAll('import.meta.env.DEV', 'false'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

function compile(name, isView = false) {
  const filename = new URL(`../src/components/${name}.vue`, import.meta.url)
  const { descriptor, errors } = parse(readFileSync(filename, 'utf8'))
  assert.deepEqual(errors, [])
  const script = compileScript(descriptor, { id: `twelfth-${name}`, inlineTemplate: !isView })
  if (!isView) return { script: transpile(script.content) }
  const template = compileTemplate({ source: descriptor.template.content, filename: filename.pathname,
    id: `twelfth-${name}`, compilerOptions: { bindingMetadata: script.bindings, expressionPlugins: ['typescript'] } })
  assert.deepEqual(template.errors, [])
  return { script: transpile(script.content), template: transpile(template.code) }
}
const code = Object.fromEntries(['NestDecorationShop', 'NestAchievementWall', 'NestCatStatus', 'NestCatGames'].map(name => [name, compile(name)]))
const viewCode = compile('NestExperience', true)

class TrustedMouseEvent {
  constructor(trusted = true) { this.type = 'click'; this.isTrusted = trusted }
}
class ShareInputElement { constructor(value = '') { this.value = value } }

// A small native-host stand-in runs real Vue renders, watchers, emits and child lifecycles.
// The parent uses its actual compiled template, not a reconstructed event/prop recipe.
function fixture(t, { storageFails = false, enhancedModule = {}, stored = {} } = {}) {
  const writes = [], mounted = [], unmounted = [], calls = [], events = [], frames = []
  const listeners = new Map()
  class HTMLElement {
    isConnected = true
    focus() { calls.push('focus') }
  }
  const document = {
    hidden: false, activeElement: new HTMLElement(), body: { style: { overflow: 'auto' } },
    addEventListener(name, callback) { listeners.set(name, callback) },
    removeEventListener(name, callback) { if (listeners.get(name) === callback) listeners.delete(name) },
    querySelector() { return null },
  }
  const forbidden = name => () => assert.fail(`Unexpected ${name} in local feature integration`)
  const window = { matchMedia: () => ({ matches: true }), addEventListener() {}, removeEventListener() {} }
  Object.defineProperty(window, 'localStorage', { get() { throw new Error('storage unavailable') } })
  const shared = {
    vue,
    '@/nest/decoration-shop': shop,
    '@/nest/cat-games': games,
    '@/nest/game-record': gameRecord,
    '@/nest/cat-status': catStatus,
    '@/nest/cat-routine': catRoutine,
    '@/nest/room-growth': growth,
    '@/nest/visitor-achievements': achievements,
    '@/nest/visitor-achievement-guide': achievementGuide,
    '@/nest/cat-growth': care,
    '@/nest/cat-collection': collection,
    '@/nest/visitor-board': board,
    '@/nest/visitor-activity': visitorActivity,
    '@/nest/offline-weather-preview': weatherPreview,
    '@/nest/decoration-planner': planner,
    '@/nest/furniture-editor': furniture,
    '@/nest/touch-controls': touchControls,
    '@/nest/visitor-journey': visitorJourney,
    '@/components/NestVisitorJourney.vue': { default: { name: 'NestVisitorJourney' } },
    '@/nest/visitor-reaction': reaction,
    '@/nest/visitor-greetings': greetings,
    '@/nest/accessibility-policy': accessibility,
    '@/nest/voice-bubbles': bubbles,
    '@/nest/visitor-leaderboard': rankings,
    '@/nest/cat-seasonal-activity': { sampleCatSeasonalActivity: () => ({ title: '', description: '', headTilt: 0, tailSway: 0, earTilt: 0 }) },
    '@/nest/room-ambience': ambience,
    '@/nest/room-ambience-favorites': ambienceFavorites,
    '@/nest/routine-reminder': routineReminder,
    '@/nest/room-ambience-rotation': ambienceRotation,
    '@/content/nest-objects': objects, '@/content/nest-station': station,
    '@/lib/nest-object-discoveries': discoveries,
    '@/nest/bookshelf-catalog': { getShelfBook() {} },
    '@/nest/build-cat': {}, '@/nest/enhanced-scene': enhancedModule,
    '@/config': { coupleConfig: { names: ['A', 'B'] } },
    '@/composables/useProfileHome': { useProfileHome: () => ({ homePath: vue.ref('/') }) },
    '@/utils': { safeStorage: { get: key => stored[key] ?? null, set: (...args) => { writes.push(args); return !storageFails } } },
  }
  for (const name of ['NestStation', 'NestVisitorNote', 'NestVisitorGreetings', 'NestCatInteractionCards', 'NestRoomGrowth', 'NestAudioControls', 'NestObjectAtlas', 'NestPhotoMode', 'NestVisitorWall', 'NestVisitorPhotos', 'NestCatDiaryLane13', 'NestVisitorActivity', 'NestDecorationPlanner', 'NestWeatherPreview']) {
    shared[`@/components/${name}.vue`] = { default: { name } }
  }
  function load(source, imports = shared) {
    const module = { exports: {} }
    vm.runInNewContext(source, {
      module, exports: module.exports, console, document, window, HTMLElement, Node: HTMLElement,
      MouseEvent: TrustedMouseEvent, HTMLInputElement: ShareInputElement, performance: { now: () => 10000 },
      fetch: forbidden('network request'), XMLHttpRequest: forbidden('XHR'),
      localStorage: new Proxy({}, { get: forbidden('direct storage access') }),
      sessionStorage: new Proxy({}, { get: forbidden('session storage access') }),
      setTimeout: forbidden('timer'), setInterval: forbidden('interval'),
      requestAnimationFrame: callback => { frames.push(callback); return frames.length }, cancelAnimationFrame() {},
      ResizeObserver: class { observe() {} disconnect() {} },
      require(id) { assert.ok(id in imports, `Unregistered integration dependency: ${id}`); return imports[id] },
    })
    return module.exports
  }
  const components = Object.fromEntries(Object.entries(code).map(([name, source]) => [name, load(source.script).default]))
  for (const [name, component] of Object.entries(components)) shared[`@/components/${name}.vue`] = { __esModule: true, default: component }
  const scope = vue.effectScope()
  const viewImports = { ...shared, vue: { ...vue,
    onMounted: callback => mounted.push(callback), onBeforeUnmount: callback => unmounted.push(callback),
    resolveComponent: name => ({ name }),
    // The full parent tree is inspected for child VNodes, not mounted as a browser page.
    withDirectives: vnode => vnode,
  } }
  const state = scope.run(() => load(viewCode.script, viewImports).default.setup({}, { expose() {} }))
  const renderView = load(viewCode.template, viewImports).render
  state.scene = {
    stopMoving() {}, pointerCancel() {}, isRunning: () => true,
    stop: () => calls.push('stop'), start: () => calls.push('start'), dispose: () => calls.push('dispose'),
    setRoomGrowth: value => calls.push(['growth', value]),
  }
  state.state.value = { ...state.state.value, phase: 'inside', mode: 'walk', bookOpen: false }
  state.ready.value = true
  state.settledInside.value = true
  state.actionsOpen.value = true
  function parentNodes() {
    const result = []
    function visit(node) {
      if (!node || typeof node !== 'object') return
      if (Array.isArray(node)) { node.forEach(visit); return }
      result.push(node)
      // Setup-local functional renderers keep their actual native controls behind a VNode boundary.
      if (typeof node.type === 'function') visit(node.type(node.props ?? {}, {}))
      if (Array.isArray(node.children)) node.children.forEach(visit)
    }
    visit(renderView({}, [], {}, vue.proxyRefs(state), {}, {}))
    return result
  }
  function node(type, text = '') {
    const value = { type, text, children: [], props: {}, parent: null }
    if (type === 'dialog') {
      value.open = false
      value.showModal = () => { value.open = true }
      value.close = () => { value.open = false; value.props.onClose?.({}) }
    }
    return value
  }
  const root = node('root'), body = node('body')
  const renderer = vue.createRenderer({
    createElement: node, createText: text => node('#text', text), createComment: text => node('#comment', text),
    setText(value, text) { value.text = text },
    setElementText(value, text) { value.text = text; value.children = [] },
    patchProp(value, key, _previous, next) { value.props[key] = next },
    parentNode: value => value.parent,
    nextSibling: value => value.parent?.children[value.parent.children.indexOf(value) + 1] ?? null,
    insert(value, parent, anchor = null) {
      if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, value)
      value.parent = parent
    },
    remove(value) { if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1); value.parent = null },
    querySelector(selector) { assert.equal(selector, 'body'); return body },
  })
  let alive = true
  function unmount() {
    if (!alive) return
    alive = false
    renderer.render(null, root)
    unmounted.forEach(callback => callback())
    scope.stop()
  }
  t.after(unmount)
  function all() {
    const result = []
    function visit(value) { result.push(value); value.children.forEach(visit) }
    visit(root); visit(body)
    return result
  }
  function childVNode(name) { return parentNodes().find(value => value.type === components[name] || value.type === state[name]) }
  async function sync(name) {
    await vue.nextTick()
    const vnode = childVNode(name)
    if (vnode?.type.__asyncLoader) {
      assert.equal(await vnode.type.__asyncLoader(), components[name], 'lazy loader resolves the registered real child')
    }
    renderer.render(vnode && name === 'NestCatGames'
      ? vue.cloneVNode(vnode, { onCompleted: (...args) => events.push(args) })
      : vnode ?? null, root)
    await vue.nextTick()
  }
  async function panel(name, component) {
    state.toggleLocalPanel(name)
    await sync(component)
  }
  async function click(value, trusted = true) {
    assert.ok(value, 'Expected rendered control')
    value.props.onClick(new TrustedMouseEvent(trusted))
    await vue.nextTick()
  }
  return {
    state, writes, calls, events, frames, document, listeners, components, parentNodes, childVNode, sync, panel, click, unmount,
    all, find: predicate => all().find(predicate), text: () => all().map(value => value.text).join(' '),
    async flush() { await vue.nextTick(); return vue.nextTick() },
  }
}

const control = (f, attribute, value) => f.find(node => node.props[attribute] === value)
const buttonText = (f, label) => f.find(node => node.type === 'button'
  && (node.text === label || node.props['aria-label']?.startsWith(`${label}，`)))

function unlockFirstDecoration(state) {
  let next = growth.createRoomGrowthState()
  for (const kind of ['cat', 'tea']) next = growth.recordRoomGrowthInteraction(next, kind)
  state.roomGrowth.value = next
}

function earnTwoCategories(state) {
  let next = achievements.createVisitorAchievementState()
  next = achievements.applyVisitorAchievementEvent(next, { type: 'interaction', object: 'cat' })
  next = achievements.applyVisitorAchievementEvent(next, { type: 'game-won', game: 'memory' })
  state.achievements.value = next
}

test('real shop controls cannot equip locked items; only an unlocked trusted click reaches existing growth persistence', async t => {
  const f = fixture(t, { storageFails: true })
  await f.panel('shop', 'NestDecorationShop')
  assert.ok(f.childVNode('NestDecorationShop'), 'shop is wired through the production local panel')
  for (const id of growth.ROOM_GROWTH_DECORATIONS.map(item => item.id)) {
    const button = control(f, 'data-decoration-toggle', id)
    assert.equal(button.props.disabled, true)
    await f.click(button) // Deliberately bypass native disabled behavior to exercise the live guard.
  }
  await f.click(control(f, 'data-decoration-preview', 'woven-banner'))
  assert.match(f.text(), /柔软挂毯：/)
  assert.deepEqual(f.writes, [])
  assert.deepEqual(f.calls, [])
  assert.deepEqual(f.state.roomGrowth.value, growth.createRoomGrowthState())
  unlockFirstDecoration(f.state)
  await f.sync('NestDecorationShop')
  const unlocked = control(f, 'data-decoration-toggle', 'wall-sprig')
  assert.equal(unlocked.props.disabled, false)
  await f.click(unlocked, false)
  assert.deepEqual(f.writes, [])
  await f.click(unlocked)
  assert.deepEqual([...f.state.roomGrowth.value.selected], [])
  assert.deepEqual(f.writes.map(([key]) => key), [growth.ROOM_GROWTH_KEY])
  assert.equal(f.state.growthStored.value, false, 'denied persistence retains the new in-memory selection')
  assert.equal(f.state.achievements.value.memoryWon, false)
  assert.equal(f.calls.length, 1)
  assert.equal(f.calls[0][0], 'growth')
  assert.deepEqual([...f.calls[0][1]], [], 'unlocking auto-equips; the first click removes the decoration')
  await f.sync('NestDecorationShop')
  assert.match(f.text(), /仅本页会话保留/)
  await f.click(control(f, 'data-decoration-toggle', 'wall-sprig'))
  assert.deepEqual([...f.state.roomGrowth.value.selected], ['wall-sprig'])
  assert.deepEqual([...f.calls[1][1]], ['wall-sprig'], 'the second click equips through the same scene bridge')
  assert.deepEqual(f.writes.map(([key]) => key), [growth.ROOM_GROWTH_KEY, growth.ROOM_GROWTH_KEY])
})

test('achievement wall derives only earned badges; viewing and changing filters never awards or persists', async t => {
  const f = fixture(t)
  await f.panel('achievement-wall', 'NestAchievementWall')
  assert.ok(f.childVNode('NestAchievementWall'))
  assert.match(f.text(), /还没有获得徽章/)
  assert.equal(f.all().filter(node => node.type === 'h3').length, 0)
  earnTwoCategories(f.state)
  const before = achievements.serializeVisitorAchievements(f.state.achievements.value)
  await f.sync('NestAchievementWall')
  assert.deepEqual(f.all().filter(node => node.type === 'h3').map(node => node.text), ['初次摸摸', '记忆搭档'])
  await f.click(buttonText(f, '游戏与拍照'))
  assert.deepEqual(f.all().filter(node => node.type === 'h3').map(node => node.text), ['记忆搭档'])
  assert.equal(buttonText(f, '游戏与拍照').props['aria-pressed'], true)
  const event = { stopped: false, prevented: false, stopPropagation() { this.stopped = true }, preventDefault() { this.prevented = true } }
  f.find(node => node.type === 'section').props.onKeydown(event)
  assert.equal(event.stopped, true)
  assert.equal(event.prevented, false, 'native keyboard activation is not suppressed')
  assert.equal(achievements.serializeVisitorAchievements(f.state.achievements.value), before)
  assert.deepEqual(f.writes, [])
  assert.deepEqual(f.calls, [])
})

test('menu close, visibility loss, panel replacement and unmount discard readonly wall filters and shop previews', async t => {
  const f = fixture(t)
  earnTwoCategories(f.state)
  for (const reason of ['toggle', 'escape', 'hidden', 'replace']) {
    f.document.hidden = false
    f.state.actionsOpen.value = true
    await f.panel('achievement-wall', 'NestAchievementWall')
    await f.click(buttonText(f, '游戏与拍照'))
    if (reason === 'toggle') await f.state.toggleActions()
    if (reason === 'escape') f.state.actionsKey({ key: 'Escape', preventDefault() {} })
    if (reason === 'hidden') { f.document.hidden = true; f.state.visibilityChanged() }
    if (reason === 'replace') f.state.toggleLocalPanel('shop')
    await f.sync('NestAchievementWall')
    assert.equal(f.childVNode('NestAchievementWall'), undefined, reason)
    assert.equal(f.all().filter(node => node.type === 'h3').length, 0, reason)
    f.document.hidden = false
    f.state.actionsOpen.value = true
    await f.panel('achievement-wall', 'NestAchievementWall')
    assert.equal(buttonText(f, '全部已获得').props['aria-pressed'], true, reason)
    f.state.clearLocalPanel()
    await f.sync('NestAchievementWall')
  }
  await f.panel('shop', 'NestDecorationShop')
  await f.click(control(f, 'data-decoration-preview', 'wall-sprig'))
  assert.match(f.text(), /一枝墙绿：/)
  f.document.hidden = true
  f.state.visibilityChanged()
  await f.sync('NestDecorationShop')
  assert.equal(f.childVNode('NestDecorationShop'), undefined)
  f.document.hidden = false
  f.state.actionsOpen.value = true
  await f.panel('shop', 'NestDecorationShop')
  assert.match(f.text(), /选择查看介绍，仅预览文字/)
  f.unmount()
  assert.equal(f.state.disposed, true)
  assert.equal(f.all().filter(node => node.type === 'section').length, 0, 'unmount destroys the child and its local preview')
  assert.deepEqual(f.writes, [])
})

async function openGame(f) {
  await f.state.openFeature('game')
  await f.sync('NestCatGames')
  assert.equal(f.state.gameOpen.value, true)
  assert.equal(f.find(node => node.type === 'dialog').open, true)
}

async function winMemory(f, seed = 1) {
  const round = games.createMemoryRound(seed)
  for (const pair of games.MEMORY_PAIRS) {
    for (const [index, card] of round.cards.entries()) {
      if (card.pair === pair.id) await f.click(control(f, 'data-memory-card', index))
    }
  }
}

test('real sequence win emits its own id without awarding memory care, badges, rankings or storage', async t => {
  const f = fixture(t)
  const before = JSON.stringify(f.state.catGrowth.value)
  await openGame(f)
  assert.equal(f.all().filter(node => node.props['data-memory-card'] !== undefined).length, 0)
  await f.click(control(f, 'data-game-select', 'sequence'))
  assert.equal(f.all().filter(node => node.props['data-sequence-step'] !== undefined).length, 0, 'selecting never starts a round')
  await f.click(control(f, 'data-game-start', ''))
  for (const { id } of games.SEQUENCE_STEPS) await f.click(control(f, 'data-sequence-step', id))
  await f.click(control(f, 'data-sequence-submit', ''))
  assert.deepEqual(f.events, [['sequence', 1]])
  assert.match(f.text(), /顺序正确/)
  assert.equal(f.state.achievements.value.memoryWon, false)
  assert.equal(f.state.leaderboard.value.entries.length, 0)
  assert.equal(JSON.stringify(f.state.catGrowth.value), before)
  assert.deepEqual(f.writes, [])
  await f.click(control(f, 'data-sequence-submit', ''))
  assert.deepEqual(f.events, [['sequence', 1]], 'already won sequence emits only once')
  await f.click(control(f, 'data-game-select', 'memory'))
  await f.click(control(f, 'data-game-start', ''))
  await winMemory(f)
  assert.deepEqual(f.events, [['sequence', 1], ['memory', 4]])
  assert.equal(f.state.achievements.value.memoryWon, true)
  assert.equal(f.state.leaderboard.value.entries.length, 1)
  assert.deepEqual(f.writes.map(([key]) => key), [achievements.VISITOR_ACHIEVEMENTS_KEY, gameRecord.GAME_RECORD_KEY])
})

test('game close, hide and unmount clear rounds, native modality and old child handlers', async t => {
  for (const reason of ['close', 'hidden', 'unmount']) {
    const f = fixture(t)
    await openGame(f)
    await f.click(control(f, 'data-game-select', 'sequence'))
    await f.click(control(f, 'data-game-start', ''))
    for (const { id } of games.SEQUENCE_STEPS) await f.click(control(f, 'data-sequence-step', id))
    const submit = control(f, 'data-sequence-submit', '')
    const dialog = f.find(node => node.type === 'dialog')
    assert.equal(f.document.body.style.overflow, 'hidden')
    if (reason === 'close') await f.click(f.find(node => node.props['aria-label'] === '关闭游戏并清空本轮'))
    if (reason === 'hidden') {
      f.document.hidden = true
      f.listeners.get('visibilitychange')?.()
      f.state.visibilityChanged()
    }
    if (reason === 'unmount') f.unmount()
    else await f.sync('NestCatGames')
    assert.equal(f.state.gameOpen.value, false, reason)
    assert.equal(dialog.open, false, reason)
    assert.equal(f.document.body.style.overflow, 'auto', reason)
    assert.equal(f.listeners.size, 0, reason)
    await f.click(submit)
    assert.deepEqual(f.events, [], reason)
    assert.deepEqual(f.writes, [], reason)
    if (reason !== 'unmount') {
      f.document.hidden = false
      await openGame(f)
      assert.equal(f.all().filter(node => node.props['data-memory-card'] !== undefined || node.props['data-sequence-step'] !== undefined).length, 0, reason)
      assert.equal(control(f, 'data-game-select', 'memory').props['aria-pressed'], true)
      await f.click(submit)
      assert.deepEqual(f.events, [], 'old child cannot complete against the replacement modal')
    }
  }
})

test('preset sharing exports only fixed IDs, previews without applying, and requires a fresh accepted confirmation', async t => {
  const f = await roomFrameFixture(t)
  f.state.actionsOpen.value = true
  await f.flush()
  const switches = []
  f.state.scene.setRoomAmbience = id => { switches.push(id); return true }
  const marked = attribute => f.parentNodes().find(node => node?.props?.[attribute] !== undefined)
  const details = () => marked('data-room-ambience-share')
  assert.ok(details())
  const exported = () => marked('data-room-ambience-share-export')
  assert.equal(exported().props.value, 'nest-ambience:1:home')
  assert.ok(Object.hasOwn(exported().props, 'readonly'))
  assert.doesNotMatch(exported().props.value, /light|state|position|date/i)
  const input = () => marked('data-room-ambience-share-input')
  const previewButton = () => marked('data-room-ambience-share-preview')
  const applyButton = () => marked('data-room-ambience-share-apply')
  const treeText = value => typeof value === 'string' ? value : Array.isArray(value) ? value.map(treeText).join(' ')
    : value && typeof value === 'object' ? `${value.children ? treeText(value.children) : ''} ${treeText(value.props?.['aria-label'] ?? '')}` : ''
  const status = () => {
    const node = f.parentNodes().find(value => value?.props?.id?.endsWith('-room-ambience-share-status') && value.props.role === 'status')
    return treeText(node)
  }
  const setInput = async value => {
    input().props.onInput({ target: new ShareInputElement(value) })
    await f.flush()
  }
  await setInput('nest-ambience:1:reading')
  const stalePreview = previewButton().props.onClick
  await f.click(previewButton(), false)
  assert.equal(f.state.roomAmbience.value, 'home')
  assert.deepEqual(switches, [])
  await f.click(previewButton())
  assert.match(status(), /预演：当前「日常小屋」→「暖灯阅读」/)
  assert.match(treeText(applyButton()), /确认应用「暖灯阅读」/)
  assert.equal(f.state.roomAmbience.value, 'home', 'preview has no scene effect')
  assert.deepEqual(switches, [])
  const staleApply = applyButton().props.onClick
  staleApply(Object.assign(new TrustedMouseEvent(), { isComposing: true }))
  staleApply(Object.assign(new TrustedMouseEvent(), { keyCode: 229 }))
  await f.flush()
  assert.deepEqual(switches, [], 'IME confirmation cannot apply')
  await setInput('nest-ambience:1:cinema')
  staleApply(new TrustedMouseEvent())
  stalePreview(new TrustedMouseEvent())
  await f.flush()
  assert.deepEqual(switches, [], 'editing retires captured preview and apply handlers')
  assert.equal(f.state.roomAmbienceSharePreview.value, null)
  const eventHandler = (node, name) => {
    const key = Object.keys(node.props).find(key => key.toLowerCase() === `on${name}`.toLowerCase())
    return node.props[key]
  }
  await setInput('nest-ambience:1:reading')
  const composingInput = input()
  const compositionStart = eventHandler(composingInput, 'compositionstart')
  const compositionEnd = eventHandler(composingInput, 'compositionend')
  assert.equal(typeof compositionStart, 'function')
  assert.equal(typeof compositionEnd, 'function')
  compositionStart({})
  composingInput.props.onInput({ target: new ShareInputElement('nest-ambience:1:reading') })
  const composingPreview = previewButton().props.onClick
  composingPreview(new TrustedMouseEvent())
  await f.flush()
  assert.equal(f.state.roomAmbienceShareComposing.value, true)
  assert.equal(f.state.roomAmbienceSharePreview.value, null, 'IME composition cannot create a preview')
  compositionEnd({})
  await f.flush()
  await f.click(previewButton())
  assert.equal(f.state.roomAmbienceSharePreview.value?.status, 'conflict', 'preview is allowed after composition ends')
  for (const [code, expected] of [
    ['nest-ambience:2:reading', /版本不兼容/],
    ['nest-ambience:1:private', /不在固定目录/],
    ['nest-ambience:1:reading:extra', /格式无效/],
    ['nest-ambience:1:reading'.padEnd(49, 'x'), /格式无效/],
    ['nest-ambience:1:home', /与当前相同/],
  ]) {
    await setInput(code)
    await f.click(previewButton())
    assert.match(status(), expected)
    assert.equal(applyButton(), undefined)
    assert.deepEqual(switches, [])
  }
  await setInput('nest-ambience:1:reading')
  await f.click(previewButton())
  const apply = applyButton().props.onClick
  f.state.scene.setRoomAmbience = () => false
  await f.click(applyButton())
  assert.deepEqual(switches, [])
  assert.match(status(), /场景暂未接受该预设，当前灯光未变/)
  assert.equal(f.state.roomAmbience.value, 'home')
  assert.equal(f.state.roomAmbienceSharePreview.value, null, 'a trusted but rejected application is not retried implicitly')
  apply(new TrustedMouseEvent())
  assert.deepEqual(switches, [], 'rejected apply retires captured callbacks')

  f.state.scene.setRoomAmbience = id => { switches.push(id); return true }
  await setInput('nest-ambience:1:reading')
  await f.click(previewButton())
  const currentApply = applyButton().props.onClick
  f.state.actionsOpen.value = false
  currentApply(new TrustedMouseEvent())
  await f.flush()
  assert.deepEqual(switches, [], 'closing the actions panel invalidates imports')
  f.state.actionsOpen.value = true
  await f.flush()
  await setInput('nest-ambience:1:reading')
  await f.click(previewButton())
  const staleForDifferentPreset = applyButton().props.onClick
  f.state.roomAmbience.value = 'cinema'
  staleForDifferentPreset(new TrustedMouseEvent())
  await f.flush()
  assert.deepEqual(switches, [], 'a scene preset change clears a stale import')
  assert.equal(f.state.roomAmbienceSharePreview.value, null)
  f.state.roomAmbience.value = 'home'
  await f.flush()
  await setInput('nest-ambience:1:reading')
  await f.click(previewButton())
  const acceptedApply = applyButton().props.onClick
  await f.click(applyButton())
  assert.deepEqual(switches, ['reading'])
  assert.equal(f.state.roomAmbience.value, 'reading')
  assert.equal(f.state.roomAmbienceSharePreview.value, null)
  assert.match(status(), /已应用分享的固定光影预设/)
  acceptedApply(new TrustedMouseEvent())
  assert.deepEqual(switches, ['reading'], 'successful apply retires its callback')
  assert.deepEqual(f.writes, [], 'preset sharing is transient and adds no storage')

  await setInput('nest-ambience:1:cinema')
  await f.click(previewButton())
  const hiddenApply = applyButton().props.onClick
  f.document.hidden = true
  f.state.visibilityChanged()
  hiddenApply(new TrustedMouseEvent())
  await f.flush()
  assert.deepEqual(switches, ['reading'], 'hidden page clears and invalidates the pending import')
  assert.equal(f.state.roomAmbienceShareInput.value, '')
  assert.equal(f.state.roomAmbienceSharePreview.value, null)
})

test('rendered favorite controls identify the preset and switch only when the current scene accepts it', async t => {
  const f = fixture(t)
  const switches = []
  let accept = false
  f.state.scene.setRoomAmbience = id => { switches.push(id); return accept }
  const toggles = () => f.parentNodes().filter(node => node.props?.class === 'favorite-toggle')
  const saved = () => f.parentNodes().find(node => node.props?.['aria-label'] === '切换已收藏光影')
  const quickSwitch = () => f.parentNodes().find(node => node.props?.['data-room-ambience-favorite-apply'] !== undefined && node.children === '暖灯阅读')
  assert.deepEqual(toggles().map(node => node.props['aria-label']), ['收藏日常小屋', '收藏暖灯阅读', '收藏静夜观影'])
  assert.equal(saved(), undefined)
  await f.click(toggles()[1], false)
  assert.deepEqual(f.writes, [])
  await f.click(toggles()[1])
  assert.deepEqual(toggles().map(node => node.props['aria-pressed']), [false, true, false])
  assert.deepEqual(f.writes, [[ambienceFavorites.ROOM_AMBIENCE_FAVORITES_KEY, '{"version":1,"ids":["reading"]}']])
  assert.deepEqual(switches, [])
  assert.ok(saved())
  const captured = quickSwitch()
  assert.equal(captured.children, '暖灯阅读')
  await f.click(captured, false)
  assert.deepEqual(switches, [])
  await f.click(captured)
  assert.equal(quickSwitch().props['aria-pressed'], false, 'scene rejected the first change')
  accept = true
  await f.click(captured)
  assert.equal(quickSwitch().props['aria-pressed'], true)
  assert.equal(f.writes.length, 1, 'applying does not save the active preset')
  await f.click(toggles()[1])
  assert.equal(saved(), undefined)
  assert.equal(f.state.roomAmbience.value, 'reading', 'unpinning leaves the light on')
  await f.click(captured)
  assert.deepEqual(switches, ['reading', 'reading'], 'removed favorites cannot switch through the captured quick control')
  const oldToggle = toggles()[1]
  f.unmount()
  await f.click(oldToggle)
  assert.equal(f.writes.length, 2, 'unmounted controls cannot write to storage')
})

test('favorite rotation order controls reorder only saved IDs, revoke active rotation, and reject stale or inactive clicks', async t => {
  const f = fixture(t, { stored: {
    [ambienceFavorites.ROOM_AMBIENCE_FAVORITES_KEY]: '{"version":1,"ids":["home","reading","cinema"]}',
  } })
  const switches = []
  f.state.scene.setRoomAmbience = id => { switches.push(id); return true }
  const original = f.state.roomAmbienceFavorites.value
  f.state.ambienceRotation.value = ambienceRotation.resumeRoomAmbienceRotation({
    date: new Date(2026, 11, 15, 8), favorites: original, order: original, current: 'home', available: true,
  })
  const controls = () => f.parentNodes().filter(node => /^将.*轮换顺序(?:上移|下移)$/.test(node.props?.['aria-label'] ?? ''))
  const move = label => controls().find(node => node.props['aria-label'] === label)
  assert.deepEqual(controls().map(node => node.props['aria-label']), [
    '将日常小屋轮换顺序上移', '将日常小屋轮换顺序下移',
    '将暖灯阅读轮换顺序上移', '将暖灯阅读轮换顺序下移',
    '将静夜观影轮换顺序上移', '将静夜观影轮换顺序下移',
  ])
  assert.ok(move('将日常小屋轮换顺序上移').props.disabled)
  assert.ok(move('将静夜观影轮换顺序下移').props.disabled)
  const oldReading = move('将暖灯阅读轮换顺序下移').props.onClick
  const oldOrder = [...original]
  await f.click(move('将暖灯阅读轮换顺序下移'), false)
  assert.deepEqual([...f.state.roomAmbienceFavorites.value], oldOrder)
  const composing = new TrustedMouseEvent()
  composing.isComposing = true
  oldReading(composing)
  await f.flush()
  assert.deepEqual([...f.state.roomAmbienceFavorites.value], oldOrder, 'IME composition is ignored')
  f.document.hidden = true
  oldReading(new TrustedMouseEvent())
  f.document.hidden = false
  await f.flush()
  assert.deepEqual([...f.state.roomAmbienceFavorites.value], oldOrder, 'hidden page clicks are ignored')
  await f.click(move('将暖灯阅读轮换顺序下移'))
  assert.deepEqual([...f.state.roomAmbienceFavorites.value], ['home', 'cinema', 'reading'])
  assert.deepEqual(f.writes, [[ambienceFavorites.ROOM_AMBIENCE_FAVORITES_KEY,
    '{"version":1,"ids":["home","cinema","reading"]}']])
  assert.ok(f.state.ambienceRotation.value.paused)
  assert.deepEqual(f.state.ambienceRotation.value.order, [])
  assert.equal(f.state.roomAmbience.value, 'home')
  assert.deepEqual(switches, [], 'ordering favorites never applies a lighting preset')
  oldReading(new TrustedMouseEvent())
  await f.flush()
  assert.deepEqual([...f.state.roomAmbienceFavorites.value], ['home', 'cinema', 'reading'], 'stale order handlers cannot reorder again')
  const inactiveControl = move('将静夜观影轮换顺序上移')
  f.state.settledInside.value = false
  inactiveControl.props.onClick(new TrustedMouseEvent())
  await f.flush()
  assert.deepEqual([...f.state.roomAmbienceFavorites.value], ['home', 'cinema', 'reading'], 'inactive scene controls cannot reorder')
})

async function roomFrameFixture(t, options = {}) {
  const owners = [], switches = []
  let minute = 439, available = true, accept = true
  let frame = new Date(2026, 11, 15, 0, minute)
  const f = fixture(t, { ...options, enhancedModule: { EnhancedNestScene: class {
    constructor(_canvas, _reduced, _builder, onState, _options, onPresentation) {
      this.onState = onState
      this.onPresentation = onPresentation
      owners.push(this)
      // Construction may publish synchronously, before the parent owns the scene.
      onPresentation({ available: true, routine: 'feed', cue: null })
    }
    getCatPresentation() { return { available, routine: 'feed' } }
    getFrameDate() { return frame }
    getCatBehavior() { return 'idle' }
    getCatMood() { return 'calm' }
    publish() { this.onPresentation({ available, routine: 'feed', cue: null }) }
    clearCatPresentation() {}
    setRoomAmbience(id) {
      switches.push(id)
      if (!accept) return false
      this.onState({ ...f.state.state.value, roomAmbience: id })
      // Reentrant callbacks must consume the interval before applying lighting.
      this.publish()
      return true
    }
    resize() {}
    start() {}
    isRunning() { return true }
    stopMoving() {}
    pointerCancel() {}
    dispose() {}
  } } })
  f.state.canvasRef.value = {}
  await f.state.initialize()
  assert.equal(f.state.error.value, false)
  f.frames.at(-1)()
  const inside = () => owners.at(-1).onState({ ...f.state.state.value, phase: 'inside', mode: 'walk', bookOpen: false })
  inside()
  f.state.actionsOpen.value = false
  const sample = (nextMinute, nextAvailable = true) => {
    minute = nextMinute
    available = nextAvailable
    frame = new Date(2026, 11, 15, 0, minute)
    owners.at(-1).publish()
  }
  const rotationButton = () => f.parentNodes().find(node => node.type === 'button'
    && typeof node.children === 'string' && /(?:开始|暂停)自动轮换/.test(node.children))
  return { ...f, owners, switches, inside, sample, rotationButton, reject: () => { accept = false }, accept: () => { accept = true } }
}

test('reminder history reaches the real status panel only for live transitions and rejects hidden or retired scene callbacks', async t => {
  const f = await roomFrameFixture(t)
  assert.deepEqual([...f.state.routineReminderHistory.value], [])
  f.sample(439)
  assert.equal(f.state.routineReminderHistory.value.length, 0, 'first sample is a silent baseline')
  f.sample(440)
  const first = f.state.routineReminderHistory.value
  assert.equal(first.length, 1)
  assert.equal(first[0].label, '晨间玩耍')
  f.sample(441)
  assert.equal(f.state.routineReminderHistory.value, first)
  f.state.actionsOpen.value = true
  await f.panel('status', 'NestCatStatus')
  assert.equal(f.childVNode('NestCatStatus').props.history, first)
  assert.match(f.text(), /本次访问近期提醒 · 1 条/)
  const historyList = f.find(node => 'data-routine-reminder-history' in node.props)
  assert.equal(historyList.type, 'details')
  assert.equal(Object.hasOwn(historyList.props, 'open'), false)
  f.document.hidden = true
  f.state.visibilityChanged()
  f.sample(600)
  assert.equal(f.state.routineReminderHistory.value, first)
  f.document.hidden = false
  f.sample(601)
  assert.equal(f.state.routineReminderHistory.value, first, 'a missed reminder is not delivered on recovery')
  f.sample(960)
  const second = f.state.routineReminderHistory.value
  assert.deepEqual(second.map(entry => entry.label), ['醒来整理', '晨间玩耍'])
  f.sample(1320)
  assert.equal(f.state.routineReminderHistory.value, second, 'quiet hours add no history')
  const oldOwner = f.owners.at(-1)
  await f.state.initialize()
  f.frames.at(-1)()
  f.inside()
  f.sample(1800)
  oldOwner.publish()
  assert.equal(f.state.routineReminderHistory.value, second, 'replacement and old callbacks cannot replay a missed transition')
  const owner = f.owners.at(-1)
  f.unmount()
  owner.publish()
  assert.equal(f.state.routineReminderHistory.value, second)
  assert.deepEqual(f.writes, [], 'history is visit-local memory, not persisted')
})

test('ambience combination controls save and remove only the explicit order, without applying lighting or rotation', async t => {
  const f = await roomFrameFixture(t, { stored: {
    [ambienceFavorites.ROOM_AMBIENCE_FAVORITES_KEY]: '{"version":1,"ids":["home","reading","cinema"]}',
    [ambienceFavorites.ROOM_AMBIENCE_COMBOS_KEY]: '{"version":1,"combos":[{"ids":["cinema","reading"]}]}',
  } })
  assert.deepEqual(f.writes, [])
  assert.deepEqual(f.switches, [], 'loading combinations never applies them')
  f.sample(500)
  f.state.actionsOpen.value = true
  const button = text => f.parentNodes().find(node => node.type === 'button' && typeof node.children === 'string' && node.children.trim() === text)
  const current = f.state.roomAmbience.value
  const rotation = f.state.ambienceRotation.value
  const favorites = f.state.roomAmbienceFavorites.value
  const staleSave = button('保存当前组合')
  for (const event of [new TrustedMouseEvent(false), { isTrusted: true, type: 'click' },
    Object.assign(new TrustedMouseEvent(), { type: 'keydown' }),
    Object.assign(new TrustedMouseEvent(), { isComposing: true }), Object.assign(new TrustedMouseEvent(), { keyCode: 229 })]) staleSave.props.onClick(event)
  assert.deepEqual(f.writes, [])
  await f.click(staleSave)
  assert.deepEqual(f.state.roomAmbienceCombos.value.map(combo => [...combo.ids]), [['cinema', 'reading'], ['home', 'reading', 'cinema']])
  assert.deepEqual(f.writes.map(([key, raw]) => [key, JSON.parse(raw).combos.map(combo => combo.ids)]), [
    [ambienceFavorites.ROOM_AMBIENCE_COMBOS_KEY, [['cinema', 'reading'], ['home', 'reading', 'cinema']]],
  ])
  await f.click(staleSave)
  assert.equal(f.writes.length, 1, 'a detached save handler cannot write twice')
  await f.click(button('保存当前组合'))
  assert.equal(f.writes.length, 1, 'a duplicate combination is not another write')
  assert.match(f.state.roomAmbienceComboNotice.value, /当前顺序已收藏/)
  const staleSecond = button('移除组合 2')
  const first = button('移除组合 1')
  const descriptionId = first.props['aria-describedby']
  assert.equal(f.parentNodes().filter(node => node.props?.id === descriptionId).length, 1)
  await f.click(first)
  assert.deepEqual(f.state.roomAmbienceCombos.value.map(combo => [combo.slot, [...combo.ids]]), [[0, ['home', 'reading', 'cinema']]])
  await f.click(staleSecond)
  assert.equal(f.writes.length, 2, 'reindexing revokes old remove controls')
  assert.equal(f.state.roomAmbience.value, current)
  assert.equal(f.state.ambienceRotation.value, rotation)
  assert.equal(f.state.roomAmbienceFavorites.value, favorites)
  assert.deepEqual(f.switches, [], 'saving and deleting never call the lighting setter')
})

test('ambience combination writes degrade to page memory and lifecycle changes retire captured controls', async t => {
  const f = await roomFrameFixture(t, { storageFails: true })
  f.state.roomAmbienceFavorites.value = ambienceFavorites.parseRoomAmbienceFavorites('{"version":1,"ids":["reading","cinema"]}')
  f.sample(500)
  f.state.actionsOpen.value = true
  const button = text => f.parentNodes().find(node => node.type === 'button' && typeof node.children === 'string' && node.children.trim() === text)
  await f.click(button('保存当前组合'))
  assert.equal(f.state.roomAmbienceCombos.value.length, 1)
  assert.match(f.state.roomAmbienceComboNotice.value, /未能保存.*本次页面/)
  const hiddenRemove = button('移除组合 1')
  f.document.hidden = true
  f.state.visibilityChanged()
  f.document.hidden = false
  f.sample(501)
  f.state.actionsOpen.value = true
  await f.click(hiddenRemove)
  assert.equal(f.writes.length, 1)
  const favoriteRemove = button('移除组合 1')
  f.state.roomAmbienceFavorites.value = ambienceFavorites.parseRoomAmbienceFavorites('{"version":1,"ids":["home","cinema"]}')
  await f.click(favoriteRemove)
  assert.equal(f.writes.length, 1)
  const sceneRemove = button('移除组合 1')
  await f.state.initialize()
  f.frames.at(-1)()
  f.inside()
  f.sample(600)
  f.state.actionsOpen.value = true
  await f.click(sceneRemove)
  assert.equal(f.writes.length, 1)
  const unmountedRemove = button('移除组合 1')
  f.unmount()
  await f.click(unmountedRemove)
  assert.equal(f.writes.length, 1)
  assert.equal(f.state.roomAmbienceCombos.value.length, 1)
  assert.deepEqual(f.switches, [])
})

test('real reminder controls mute and snooze only the current scene slot, never stale or synthetic clicks', async t => {
  const f = await roomFrameFixture(t)
  f.sample(439)
  f.state.actionsOpen.value = true
  await f.panel('status', 'NestCatStatus')
  const button = text => f.find(node => node.type === 'button' && node.text.includes(text))
  const mute = button('静音作息提醒')
  const oldMute = mute.props.onClick
  await f.click(mute, false)
  assert.equal(f.state.routineReminder.value.muted, false)
  const childReminder = f.childVNode('NestCatStatus')
  assert.equal(typeof childReminder.props.onReminder, 'function')
  await f.click(mute)
  assert.equal(f.state.routineReminder.value.muted, true, 'the real child event must reach the parent reducer')
  await f.sync('NestCatStatus')
  assert.match(f.text(), /本次访问的作息提醒已静音/)
  const unmute = button('取消静音')
  await f.click(unmute)
  await f.sync('NestCatStatus')
  const snooze = button('暂缓至下个时段')
  await f.click(snooze)
  assert.equal(f.state.routineReminder.value.snoozed, true)
  await f.sync('NestCatStatus')
  oldMute(new TrustedMouseEvent(true))
  await vue.nextTick()
  assert.equal(f.state.routineReminder.value.muted, false, 'detached controls cannot change a newer reminder sample')
  const oldSnooze = snooze.props.onClick
  f.sample(440)
  await f.sync('NestCatStatus')
  assert.equal(f.state.routineReminder.value.snoozed, false)
  oldSnooze(new TrustedMouseEvent(true))
  await vue.nextTick()
  assert.equal(f.state.routineReminder.value.snoozed, false, 'a previous slot cannot snooze this slot')
  const currentMute = button('静音作息提醒')
  const oldCurrentMute = currentMute.props.onClick
  f.state.actionsOpen.value = false
  f.state.actionsOpen.value = true
  await f.panel('status', 'NestCatStatus')
  oldCurrentMute(new TrustedMouseEvent(true))
  await vue.nextTick()
  assert.equal(f.state.routineReminder.value.muted, false, 'reopening does not revive the old panel handler')
  assert.deepEqual(f.writes, [])
})

test('routine notices use only live slot transitions, quiet hours, mute and fresh visible baselines', async t => {
  const f = await roomFrameFixture(t)
  assert.equal(f.state.routineReminder.value.slot, null, 'a synchronous constructor callback is not a visible frame')
  f.sample(439)
  assert.equal(f.state.routineNotice.value, '', 'the first eligible sample is a silent baseline')
  f.sample(440)
  assert.match(f.state.routineNotice.value, /晨间玩耍/)
  f.sample(441, false)
  assert.equal(f.state.routineReminder.value.slot, null)
  assert.equal(f.state.routineNotice.value, '', 'an unavailable presentation cannot leave a stale notice')
  f.sample(599)
  assert.equal(f.state.routineNotice.value, '')
  f.sample(600)
  assert.match(f.state.routineNotice.value, /午间小睡/)
  f.sample(1320)
  assert.equal(f.state.routineNotice.value, '', '22:00 starts the fixed quiet interval')
  f.sample(1440)
  assert.equal(f.state.routineNotice.value, '', 'midnight does not end the quiet interval')
  f.sample(1800)
  assert.match(f.state.routineNotice.value, /醒来巡视/, '06:00 ends the fixed quiet interval')
  f.state.actionsOpen.value = true
  await f.panel('status', 'NestCatStatus')
  await f.click(f.find(node => node.type === 'button' && node.text.includes('静音作息提醒')))
  f.state.actionsOpen.value = false
  f.sample(1860)
  assert.equal(f.state.routineNotice.value, '')
  f.document.hidden = true
  f.state.visibilityChanged()
  f.document.hidden = false
  f.sample(1880)
  assert.equal(f.state.routineNotice.value, '')
  assert.equal(f.state.routineReminder.value.muted, true, 'visit-local mute survives fresh frames and is not cleared by hidden state')
  assert.deepEqual(f.writes, [])
})

test('parent applies lead choices only to the current panel and announces live windows without replay', async t => {
  const f = await roomFrameFixture(t)
  f.sample(580)
  f.state.actionsOpen.value = true
  await f.panel('status', 'NestCatStatus')
  const button = text => f.find(node => node.type === 'button' && node.text === text)
  const five = button('提前 5 分钟')
  await f.click(five, false)
  assert.equal(f.state.routineReminder.value.advanceMinutes, 0)
  await f.click(five)
  assert.equal(f.state.routineReminder.value.advanceMinutes, 5)
  await f.sync('NestCatStatus')
  const stale = button('提前 10 分钟').props.onClick
  f.state.actionsOpen.value = false
  f.sample(594)
  assert.equal(f.state.routineNotice.value, '')
  f.sample(595)
  assert.match(f.state.routineNotice.value, /即将开始 · 10:00–16:00 · 午间小睡/)
  f.sample(599)
  assert.match(f.state.routineNotice.value, /午间小睡/)
  f.sample(600)
  assert.equal(f.state.routineNotice.value, '', 'the target slot clears the old upcoming notice')
  f.document.hidden = true
  f.state.visibilityChanged()
  f.document.hidden = false
  f.sample(955)
  f.sample(956)
  assert.equal(f.state.routineNotice.value, '', 'recovery inside a missed lead window establishes a silent baseline')
  assert.equal(f.state.routineReminder.value.advanceMinutes, 5)
  f.state.actionsOpen.value = true
  await f.panel('status', 'NestCatStatus')
  stale(new TrustedMouseEvent())
  assert.equal(f.state.routineReminder.value.advanceMinutes, 5)
  await f.click(button('静音作息提醒'))
  await f.sync('NestCatStatus')
  await f.click(button('提前 10 分钟'))
  assert.equal(f.state.routineReminder.value.advanceMinutes, 10)
  assert.equal(f.state.routineReminder.value.muted, true, 'lead preference never unmutes the reminder')
  assert.equal(f.state.routineNotice.value, '')
  assert.deepEqual(f.writes, [])
})

test('parent cadence controls pause, preserve preferences, reject stale clicks and use the actual applied reverse order', async t => {
  const f = await roomFrameFixture(t)
  f.state.roomAmbienceFavorites.value = ambienceFavorites.parseRoomAmbienceFavorites('{"version":1,"ids":["cinema","home","reading"]}')
  f.sample(500)
  f.state.actionsOpen.value = true
  const option = text => f.parentNodes().find(node => node.type === 'button' && node.children === text)
  await f.click(option('10 分钟'), false)
  assert.equal(f.state.ambienceRotation.value.intervalMinutes, 5)
  const staleFive = option('5 分钟')
  await f.click(option('10 分钟'))
  await f.click(option('逆序'))
  assert.equal(f.state.ambienceRotation.value.intervalMinutes, 10)
  assert.equal(f.state.ambienceRotation.value.direction, 'reverse')
  assert.equal(f.state.ambienceRotation.value.paused, true)
  assert.deepEqual(f.switches, [])
  await f.click(staleFive)
  assert.equal(f.state.ambienceRotation.value.intervalMinutes, 10)
  await f.click(f.rotationButton())
  f.sample(509)
  assert.deepEqual(f.switches, [])
  f.sample(510)
  assert.deepEqual(f.switches, ['cinema'], 'reverse follows the previous saved ID from actual home')
  const stalePause = f.rotationButton()
  await f.click(option('15 分钟'))
  assert.equal(f.state.ambienceRotation.value.paused, true)
  assert.equal(f.state.ambienceRotation.value.lastMinute, null)
  f.sample(900)
  await f.click(stalePause)
  assert.equal(f.state.ambienceRotation.value.paused, true)
  await f.click(f.rotationButton())
  f.sample(914)
  assert.equal(f.switches.length, 1)
  f.reject()
  f.sample(915)
  assert.deepEqual(f.switches, ['cinema', 'reading'])
  f.accept()
  f.sample(930)
  assert.deepEqual(f.switches, ['cinema', 'reading', 'reading'])
  f.document.hidden = true
  f.state.visibilityChanged()
  assert.equal(f.state.ambienceRotation.value.direction, 'reverse')
  assert.equal(f.state.ambienceRotation.value.intervalMinutes, 15)
  f.document.hidden = false
  f.sample(1000)
  assert.equal(f.state.ambienceRotation.value.paused, true)
  f.state.actionsOpen.value = true
  await f.click(f.rotationButton())
  f.sample(1014)
  assert.equal(f.switches.length, 3)
  f.sample(1015)
  assert.equal(f.switches.at(-1), 'home')
  assert.deepEqual(f.writes, [], 'cadence and order are visit memory only')
})

test('trusted rotation follows saved order, consumes reentrant frames and retries rejected candidates without skipping', async t => {
  const f = await roomFrameFixture(t)
  f.state.roomAmbienceFavorites.value = ambienceFavorites.parseRoomAmbienceFavorites('{"version":1,"ids":["cinema","home","reading"]}')
  f.sample(500)
  f.state.actionsOpen.value = true
  assert.deepEqual(f.switches, [])
  await f.click(f.rotationButton(), false)
  assert.equal(f.state.ambienceRotation.value.paused, true)
  await f.click(f.rotationButton())
  assert.equal(f.state.ambienceRotation.value.paused, false)
  assert.deepEqual(f.switches, [], 'starting does not immediately apply a preset')
  f.sample(504)
  assert.deepEqual(f.switches, [])
  f.sample(505)
  assert.deepEqual(f.switches, ['reading'], 'home advances to reading in the saved order')
  f.reject()
  f.sample(510)
  assert.deepEqual(f.switches, ['reading', 'cinema'])
  assert.equal(f.state.roomAmbience.value, 'reading', 'a rejected setter cannot change the selected preset')
  f.accept()
  f.sample(515)
  assert.deepEqual(f.switches, ['reading', 'cinema', 'cinema'], 'rejection does not skip the next favorite')
  f.sample(520)
  assert.deepEqual(f.switches, ['reading', 'cinema', 'cinema', 'home'])
  await f.click(f.rotationButton())
  f.sample(800)
  assert.equal(f.switches.length, 4, 'explicit pause cannot catch up later')
  await f.click(f.rotationButton())
  f.sample(804)
  assert.equal(f.switches.length, 4)
  f.sample(805)
  assert.equal(f.switches.at(-1), 'reading')
  assert.deepEqual(f.writes, [], 'rotation itself never changes stored favorites or progress')
})

test('saved combo plans preview without applying, start only on a trusted click, retry rejected items, and fall back when removed', async t => {
  const f = await roomFrameFixture(t, { stored: {
    [ambienceFavorites.ROOM_AMBIENCE_FAVORITES_KEY]: '{"version":1,"ids":["home","reading","cinema"]}',
    [ambienceFavorites.ROOM_AMBIENCE_COMBOS_KEY]: '{"version":1,"combos":[{"ids":["cinema","reading"]},{"ids":["reading","home"]}]}',
  } })
  f.sample(500)
  f.state.actionsOpen.value = true
  const option = text => f.parentNodes().find(node => node.type === 'button' && node.children === text)
  const secondPlan = option('按组合 2 轮换')
  assert.equal(secondPlan.props['aria-pressed'], false)
  await f.click(secondPlan, false)
  assert.equal(f.state.rotationPlanId.value, 'favorites')
  const stalePlan = secondPlan.props.onClick
  await f.click(option('按组合 1 轮换'))
  assert.equal(f.state.rotationPlanId.value, 'combo:cinema,reading')
  assert.equal(f.state.ambienceRotation.value.paused, true)
  assert.deepEqual(f.state.ambienceRotation.value.order, [])
  assert.equal(f.parentNodes().some(node => node.type === 'small' && typeof node.children === 'string' && node.children.includes('当前已应用：日常小屋')), true)
  assert.equal(f.state.nextRotationAmbienceLabel.value, '静夜观影')
  assert.ok(f.parentNodes().some(node => node.type === 'small' && typeof node.children === 'string'
    && node.children.includes('当前已应用：日常小屋') && node.children.includes('下一档预览：静夜观影')))
  assert.deepEqual(f.switches, [], 'selecting and previewing a plan never changes scene lighting')
  assert.deepEqual(f.writes, [])
  stalePlan(new TrustedMouseEvent())
  assert.equal(f.state.rotationPlanId.value, 'combo:cinema,reading', 'captured plan actions cannot replace a newer selection')
  const reverse = option('逆序')
  await f.click(reverse)
  assert.equal(f.state.ambienceRotation.value.paused, true)
  assert.equal(f.state.nextRotationAmbienceLabel.value, '暖灯阅读')
  assert.ok(f.parentNodes().some(node => node.type === 'small' && typeof node.children === 'string'
    && node.children.includes('下一档预览：暖灯阅读')))
  const start = f.rotationButton()
  await f.click(start, false)
  assert.equal(f.state.ambienceRotation.value.paused, true)
  await f.click(f.rotationButton())
  assert.equal(f.state.ambienceRotation.value.paused, false)
  assert.deepEqual(f.switches, [], 'explicit start establishes a baseline without an immediate apply')
  f.sample(505)
  assert.deepEqual(f.switches, ['reading'], 'reverse follows the selected saved combination, not all favorites')
  f.reject()
  f.sample(510)
  assert.deepEqual(f.switches, ['reading', 'cinema'])
  f.accept()
  f.sample(515)
  assert.deepEqual(f.switches, ['reading', 'cinema', 'cinema'], 'a rejected preset is retried rather than skipped')

  const staleStart = f.rotationButton()
  const removeSecond = option('移除组合 2')
  await f.click(removeSecond)
  assert.equal(f.state.ambienceRotation.value.paused, true, 'any saved-order mutation revokes the running baseline')
  assert.equal(f.state.rotationPlanId.value, 'combo:cinema,reading', 'an unaffected selected combo remains selected')
  assert.deepEqual(f.state.roomAmbienceCombos.value.map(combo => [...combo.ids]), [['cinema', 'reading']])
  staleStart.props.onClick(new TrustedMouseEvent())
  assert.equal(f.state.ambienceRotation.value.paused, true, 'old start controls cannot resume after the saved list changes')
  const startAgain = f.rotationButton()
  await f.click(startAgain)
  f.sample(520)
  const removeSelected = option('移除组合 1')
  assert.ok(removeSelected)
  await f.click(removeSelected)
  assert.equal(f.state.ambienceRotation.value.paused, true)
  assert.equal(f.state.rotationPlanId.value, 'favorites', 'removing the active plan falls back to a valid favorites order')
  assert.deepEqual(f.state.ambienceRotation.value.order, [])
  assert.deepEqual(f.writes.map(([key]) => key), [ambienceFavorites.ROOM_AMBIENCE_COMBOS_KEY, ambienceFavorites.ROOM_AMBIENCE_COMBOS_KEY])
  assert.deepEqual(f.state.roomAmbienceFavorites.value, ['home', 'reading', 'cinema'])
})

test('favorite mutations pause a selected saved combo and retire old controls without changing its order', async t => {
  const f = await roomFrameFixture(t, { stored: {
    [ambienceFavorites.ROOM_AMBIENCE_FAVORITES_KEY]: '{"version":1,"ids":["home","reading","cinema"]}',
    [ambienceFavorites.ROOM_AMBIENCE_COMBOS_KEY]: '{"version":1,"combos":[{"ids":["cinema","reading"]}]}',
  } })
  f.sample(500)
  f.state.actionsOpen.value = true
  const option = text => f.parentNodes().find(node => node.type === 'button' && node.children === text)
  await f.click(option('按组合 1 轮换'))
  await f.click(f.rotationButton())
  const staleStart = f.rotationButton()
  f.sample(505)
  assert.deepEqual(f.switches, ['cinema'])
  f.state.toggleRoomAmbienceFavorite('home', new TrustedMouseEvent())
  assert.equal(f.state.ambienceRotation.value.paused, true)
  assert.equal(f.state.rotationPlanId.value, 'combo:cinema,reading', 'unrelated favorite edits do not change the chosen combo')
  assert.deepEqual(f.state.roomAmbienceFavorites.value, ['reading', 'cinema'])
  staleStart.props.onClick(new TrustedMouseEvent())
  f.sample(510)
  assert.equal(f.state.ambienceRotation.value.paused, true)
  assert.deepEqual(f.switches, ['cinema'])
  assert.deepEqual(f.writes.map(([key]) => key), [ambienceFavorites.ROOM_AMBIENCE_FAVORITES_KEY])
})

test('saved plans work without favorites and keep their identity through slot renumbering', async t => {
  const f = await roomFrameFixture(t, { stored: {
    [ambienceFavorites.ROOM_AMBIENCE_COMBOS_KEY]: '{"version":1,"combos":[{"ids":["reading","home"]},{"ids":["cinema","reading"]}]}',
  } })
  f.sample(500)
  f.state.actionsOpen.value = true
  const option = text => f.parentNodes().find(node => node.type === 'button' && node.children === text)
  assert.equal(option('按全部收藏轮换'), undefined)
  assert.equal(option('按组合 1 轮换').props['aria-pressed'], true)
  const oldStart = f.rotationButton()
  const second = option('按组合 2 轮换')
  for (const patch of [{ type: 'keydown' }, { isComposing: true }, { keyCode: 229 }]) {
    for (const button of [second, oldStart]) button.props.onClick(Object.assign(new TrustedMouseEvent(), patch))
  }
  assert.equal(f.state.ambienceRotation.value.paused, true)
  assert.equal(option('按组合 1 轮换').props['aria-pressed'], true)
  await f.click(oldStart)
  await f.click(option('按组合 2 轮换'))
  assert.equal(f.state.ambienceRotation.value.lastMinute, null)
  const beforeRemoval = f.rotationButton()
  await f.click(option('移除组合 1'))
  assert.equal(option('按组合 2 轮换'), undefined)
  assert.equal(option('按组合 1 轮换').props['aria-pressed'], true)
  assert.equal(f.state.nextRotationAmbienceLabel.value, '静夜观影')
  await f.click(beforeRemoval)
  f.sample(600)
  assert.equal(f.state.ambienceRotation.value.paused, true)
  assert.deepEqual(f.switches, [])
  await f.click(f.rotationButton())
  f.sample(605)
  assert.deepEqual(f.switches, ['cinema'])
  assert.equal(f.state.nextRotationAmbienceLabel.value, '暖灯阅读')
  await f.click(option('移除组合 1'))
  assert.equal(f.rotationButton(), undefined)
  assert.equal(f.state.ambienceRotation.value.paused, true)
  f.sample(700)
  assert.deepEqual(f.switches, ['cinema'])
  assert.deepEqual(f.writes.map(([key]) => key), Array(2).fill(ambienceFavorites.ROOM_AMBIENCE_COMBOS_KEY))
})

test('selected saved-combo rotation pauses on hidden and scene replacement and retires its prior controls', async t => {
  const f = await roomFrameFixture(t, { stored: {
    [ambienceFavorites.ROOM_AMBIENCE_FAVORITES_KEY]: '{"version":1,"ids":["home","reading","cinema"]}',
    [ambienceFavorites.ROOM_AMBIENCE_COMBOS_KEY]: '{"version":1,"combos":[{"ids":["reading","cinema"]}]}',
  } })
  f.sample(500)
  f.state.actionsOpen.value = true
  const option = text => f.parentNodes().find(node => node.type === 'button' && node.children === text)
  await f.click(option('按组合 1 轮换'))
  await f.click(f.rotationButton())
  const hiddenStart = f.rotationButton()
  f.document.hidden = true
  f.state.visibilityChanged()
  assert.equal(f.state.ambienceRotation.value.paused, true)
  f.sample(700)
  f.document.hidden = false
  f.state.actionsOpen.value = true
  hiddenStart.props.onClick(new TrustedMouseEvent())
  assert.equal(f.state.ambienceRotation.value.paused, true)
  await f.click(f.rotationButton())
  f.sample(704)
  assert.deepEqual(f.switches, [], 'visibility recovery still requires a fresh full interval')

  const retired = f.owners.at(-1)
  const sceneStart = f.rotationButton()
  await f.state.initialize()
  f.frames.at(-1)()
  f.inside()
  f.sample(800)
  f.state.actionsOpen.value = true
  sceneStart.props.onClick(new TrustedMouseEvent())
  retired.publish()
  assert.equal(f.state.ambienceRotation.value.paused, true)
  assert.deepEqual(f.switches, [], 'a retired scene cannot advance the saved plan')
  await f.click(f.rotationButton())
  f.sample(804)
  assert.deepEqual(f.switches, [])
  const finalOwner = f.owners.at(-1)
  const oldControl = f.rotationButton()
  f.unmount()
  finalOwner.publish()
  oldControl.props.onClick(new TrustedMouseEvent())
  assert.equal(f.state.ambienceRotation.value.paused, true)
  assert.deepEqual(f.switches, [])
  assert.deepEqual(f.writes, [])
})

test('rotation invalidation clears intent and captured controls cannot resume across hidden, favorite, modal or scene changes', async t => {
  const f = await roomFrameFixture(t)
  f.state.roomAmbienceFavorites.value = ambienceFavorites.parseRoomAmbienceFavorites('{"version":1,"ids":["reading","cinema"]}')
  f.sample(500)
  f.state.actionsOpen.value = true
  const first = f.rotationButton()
  await f.click(first)
  await f.click(first)
  assert.equal(f.state.ambienceRotation.value.paused, false, 'the old start control is not a pause toggle')
  const stalePause = f.rotationButton()
  f.document.hidden = true
  f.state.visibilityChanged()
  assert.equal(f.state.ambienceRotation.value.paused, true)
  f.document.hidden = false
  f.sample(700)
  f.state.actionsOpen.value = true
  await f.click(stalePause)
  assert.equal(f.state.ambienceRotation.value.paused, true)
  await f.click(f.rotationButton())
  f.sample(704)
  assert.deepEqual(f.switches, [], 'resume waits a new full interval')
  f.state.toggleRoomAmbienceFavorite('home', new TrustedMouseEvent())
  assert.equal(f.state.ambienceRotation.value.paused, true, 'favorite mutations revoke rotation intent')
  await f.click(f.rotationButton())
  f.sample(705, false)
  assert.equal(f.state.ambienceRotation.value.paused, true, 'an unavailable frame invalidates the rotation')
  f.sample(706)
  await f.click(f.rotationButton())
  f.state.visitorOpen.value = true
  assert.equal(f.state.ambienceRotation.value.paused, true, 'opening a modal pauses rotation')
  f.state.visitorOpen.value = false
  f.sample(800)
  const oldOwner = f.owners.at(-1)
  await f.click(f.rotationButton())
  const oldControl = f.rotationButton()
  await f.state.initialize()
  f.frames.at(-1)()
  f.inside()
  f.sample(900)
  f.state.actionsOpen.value = true
  await f.click(oldControl)
  oldOwner.publish()
  assert.equal(f.state.ambienceRotation.value.paused, true)
  assert.deepEqual(f.switches, [])
  await f.click(f.rotationButton())
  assert.equal(f.state.ambienceRotation.value.paused, false)
  const beforeUnmount = f.rotationButton()
  const currentOwner = f.owners.at(-1)
  f.unmount()
  currentOwner.publish()
  await f.click(beforeUnmount)
  assert.equal(f.state.ambienceRotation.value.paused, true, 'unmount retires state as well as scene callbacks')
  assert.equal(f.state.routineReminder.value.slot, null)
  assert.deepEqual(f.switches, [])
})

test('status panel updates from real scene callbacks with only allowlisted labels and no polling or awards', async t => {
  let callback, presentationCallback
  let behavior = 'idle'
  let mood = 'curious'
  let routine = 'feed'
  let available = true
  let frame = new Date(2026, 11, 14, 7, 19)
  const f = fixture(t, { enhancedModule: { EnhancedNestScene: class {
    constructor(_canvas, _reduced, _builder, onState, _options, onPresentation) {
      callback = onState; presentationCallback = onPresentation
    }
    getCatBehavior() { return behavior }
    getCatMood() { return mood }
    getCatPresentation() { return { available, routine } }
    getFrameDate() { return frame }
    clearCatPresentation() {
      // Like the scene, retain the last sampled routine until the next frame.
      available = false
      frame = undefined
      presentationCallback({ routine, behavior, mood, available, cause: 'routine', cue: null })
    }
    resize() {}
    start() {}
    stopMoving() {}
    pointerCancel() {}
    dispose() {}
  } } })
  f.state.canvasRef.value = {}
  await f.state.initialize()
  assert.equal(f.state.error.value, false)
  assert.equal(typeof callback, 'function')
  f.frames.at(-1)()
  const sample = { ...f.state.state.value, phase: 'inside', mode: 'walk', bookOpen: false,
    catSeasonalActivity: { title: '听一听花开' } }
  callback(sample)
  f.state.actionsOpen.value = true
  await f.panel('status', 'NestCatStatus')
  assert.ok(f.childVNode('NestCatStatus'))
  assert.match(f.text(), /安静待着/)
  assert.match(f.text(), /好奇/)
  assert.match(f.text(), /听一听花开/)
  assert.match(f.text(), /日常节律\s*进食姿态/, 'the view reads the actual routine snapshot rather than guessing from behavior')
  const activeSlot = () => f.find(node => node.props['aria-current'] === 'time')?.props['data-routine-start']
  const weekday = () => f.find(node => node.props['aria-current'] === 'date')?.props['data-routine-weekday']
  assert.equal(activeSlot(), 420)
  assert.equal(weekday(), 1)
  assert.equal(f.state.roomAmbienceSuggestion.value.period, 'morning')
  f.state.changeRoomTime('night')
  assert.equal(f.state.roomTimeMode.value, 'night')
  behavior = 'stretch'
  mood = 'affectionate'
  callback({ ...sample, catSeasonalActivity: { title: '给尾巴暖一暖' } })
  await f.sync('NestCatStatus')
  assert.match(f.text(), /伸展身体/)
  assert.match(f.text(), /亲昵/)
  assert.match(f.text(), /给尾巴暖一暖/)
  assert.match(f.text(), /07:19/, 'manual indoor night keeps the real local frame time')
  assert.equal(f.state.roomAmbienceSuggestion.value.ambience, 'reading')
  frame = new Date(2026, 11, 14, 23, 59)
  routine = 'sleep'
  presentationCallback({ routine, behavior, mood, available, cause: 'routine', cue: 'rest' })
  await f.sync('NestCatStatus')
  assert.match(f.text(), /日常节律\s*休息时段/, 'a presentation-only callback refreshes the still-open panel')
  assert.equal(activeSlot(), 1320)
  assert.equal(f.state.roomAmbienceSuggestion.value.period, 'night')
  frame = new Date(2026, 11, 15, 0, 0)
  presentationCallback({ routine, behavior, mood, available, cause: 'routine', cue: 'rest' })
  await f.sync('NestCatStatus')
  assert.equal(activeSlot(), 0)
  assert.equal(weekday(), 2, 'weekday changes while the sleeping presentation stays the same')
  f.document.hidden = true
  f.state.visibilityChanged()
  await f.sync('NestCatStatus')
  assert.equal(f.childVNode('NestCatStatus'), undefined)
  assert.equal(available, false)
  f.document.hidden = false
  f.state.visibilityChanged()
  f.state.actionsOpen.value = true
  await f.panel('status', 'NestCatStatus')
  assert.match(f.text(), /日常节律\s*未知/, 'reopening before the first visible frame must not replay the old sleep slot')
  assert.equal(activeSlot(), undefined)
  assert.equal(weekday(), undefined)
  assert.equal(f.state.roomAmbienceSuggestion.value, null)
  available = true
  frame = new Date(2026, 11, 15, 7, 20)
  routine = 'play'
  presentationCallback({ routine, behavior, mood, available, cause: 'routine', cue: 'play' })
  await f.sync('NestCatStatus')
  assert.match(f.text(), /日常节律\s*玩耍时段/, 'a fresh sample restores the routine without reopening')
  assert.equal(activeSlot(), 440)
  assert.equal(weekday(), 2)
  assert.equal(f.state.roomAmbienceSuggestion.value.period, 'morning')
  routine = undefined
  presentationCallback({ routine, behavior, mood, available, cause: 'routine', cue: null })
  await f.sync('NestCatStatus')
  assert.match(f.text(), /日常节律\s*未知/, 'missing presentation does not infer a routine from behavior or time')
  behavior = 'untrusted-health-diagnosis'
  mood = 'untrusted-mood'
  callback({ ...sample, catSeasonalActivity: { title: 'untrusted-weather' } })
  await f.sync('NestCatStatus')
  assert.doesNotMatch(f.text(), /untrusted/)
  assert.deepEqual(f.writes, [])
  f.document.hidden = true
  f.state.visibilityChanged()
  await f.sync('NestCatStatus')
  assert.equal(f.childVNode('NestCatStatus'), undefined)
  f.unmount()
  callback(sample)
  assert.equal(f.all().filter(node => node.type === 'section').length, 0)
  assert.deepEqual(f.writes, [])
})

test('captured parent completion callbacks reject old sessions, hidden views, replaced scenes and unmount', async t => {
  const f = fixture(t)
  await openGame(f)
  const obsolete = f.childVNode('NestCatGames').props.onCompleted
  await f.state.closeFeature()
  await f.sync('NestCatGames')
  obsolete('memory', 4)
  await openGame(f)
  obsolete('memory', 4)
  assert.equal(f.state.achievements.value.memoryWon, false)
  const current = f.childVNode('NestCatGames').props.onCompleted
  f.document.hidden = true
  current('memory', 4)
  f.state.visibilityChanged()
  await f.sync('NestCatGames')
  f.document.hidden = false
  await openGame(f)
  current('memory', 4)
  const replaced = f.childVNode('NestCatGames').props.onCompleted
  f.state.scene = { ...f.state.scene }
  replaced('memory', 4)
  assert.deepEqual(f.writes, [])
  assert.equal(f.state.achievements.value.memoryWon, false)
  assert.equal(f.state.leaderboard.value.entries.length, 0)
  f.unmount()
  replaced('memory', 4)
  assert.deepEqual(f.writes, [])
})
