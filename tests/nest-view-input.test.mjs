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
import * as growth from '../src/nest/room-growth.ts'
import * as accessibility from '../src/nest/accessibility-policy.ts'
import * as achievements from '../src/nest/visitor-achievements.ts'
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
import * as gameRecord from '../src/nest/game-record.ts'
import * as touchControls from '../src/nest/touch-controls.ts'
import * as visitorJourney from '../src/nest/visitor-journey.ts'
import * as ambienceFavorites from '../src/nest/room-ambience-favorites.ts'
import * as routineReminder from '../src/nest/routine-reminder.ts'
import * as ambienceRotation from '../src/nest/room-ambience-rotation.ts'

const { descriptor } = parse(readFileSync(new URL('../src/components/NestExperience.vue', import.meta.url), 'utf8'))
const scriptSetup = compileScript(descriptor, { id: 'nest-view-input' })
const script = scriptSetup.content.replaceAll('import.meta.env.DEV', 'false')
const compilerOptions = { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
const compiled = ts.transpileModule(script, { compilerOptions }).outputText
const viewTemplate = compileTemplate({ source: descriptor.template.content, filename: 'NestExperience.vue', id: 'nest-view-input', compilerOptions: { bindingMetadata: scriptSetup.bindings, hoistStatic: false } })
assert.deepEqual(viewTemplate.errors, [])
const templateModule = { exports: {} }
vm.runInNewContext(ts.transpileModule(viewTemplate.code, { compilerOptions }).outputText, {
  module: templateModule, exports: templateModule.exports,
  require(name) { assert.equal(name, 'vue'); return { ...vue, resolveComponent: name => ({ name }), withDirectives: vnode => vnode } },
})
const renderView = state => templateModule.exports.render({}, [], {}, vue.proxyRefs(state), {}, {})
const nodes = node => !node || typeof node !== 'object' ? [] : [node, ...(Array.isArray(node.children) ? node.children.flatMap(nodes) : [])]
const vnodeText = node => typeof node === 'string' ? node : typeof node?.children === 'string' ? node.children : (node?.children ?? []).map(vnodeText).join('')
const keyEvent = (target, key, code = key, extra = {}) => ({
  target, key, code, defaultPrevented: false, isComposing: false, keyCode: 0,
  ctrlKey: false, metaKey: false, altKey: false, repeat: false,
  preventDefault() { this.defaultPrevented = true }, ...extra,
})

function view({ storageFails = false, atlasFails = false, catModule = {}, enhancedModule = {}, stored = {}, documentHidden = false, journeyImport = { default: { name: 'NestVisitorJourney' } } } = {}) {
  const module = { exports: {} }
  const writes = []
  const loads = []
  const frames = []
  const unmounted = []
  const document = { hidden: documentHidden }
  const sceneStats = { fps: 59, avgFps: 58, minFps: 50, limited: false, preset: 'medium' }
  let now = 10000
  const imports = {
    vue: { ...vue, onMounted() {}, onBeforeUnmount: fn => unmounted.push(fn) },
    '@/nest/cat-growth': { createCatGrowthVisit },
    '@/nest/cat-seasonal-activity': { sampleCatSeasonalActivity: () => ({ title: '', description: '', headTilt: 0, tailSway: 0, earTilt: 0 }) },
    '@/nest/visitor-greetings': { isVisitorGreetingMood: value => ['calm', 'curious', 'affectionate', 'playful'].includes(value) },
    '@/nest/cat-collection': catCollection,
    '@/nest/visitor-board': { createVisitorBoard },
    '@/nest/visitor-activity': visitorActivity,
    '@/nest/offline-weather-preview': weatherPreview,
    '@/nest/decoration-planner': planner,
    '@/nest/furniture-editor': furniture,
    '@/config': { coupleConfig: { names: ['A', 'B'] } },
    '@/composables/useProfileHome': { useProfileHome: () => ({ homePath: vue.computed(() => '/') }) },
    '@/nest/build-cat': catModule, '@/nest/enhanced-scene': enhancedModule,
    '@/nest/bookshelf-catalog': { getShelfBook() {} },
    '@/content/nest-objects': objectContent,
    '@/content/nest-station': station,
    '@/components/NestStation.vue': { default: {} },
    '@/components/NestCatDiaryLane13.vue': { default: {} },
    '@/components/NestVisitorActivity.vue': { default: {} },
    '@/components/NestVisitorJourney.vue': journeyImport,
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
    '@/nest/room-growth': growth,
    '@/nest/room-ambience': { ROOM_AMBIENCES: [{ id: 'home', label: 'Home' }, { id: 'reading', label: 'Read' }, { id: 'cinema', label: 'Cinema' }] },
    '@/nest/room-ambience-favorites': ambienceFavorites,
    '@/nest/routine-reminder': routineReminder,
    '@/nest/room-ambience-rotation': ambienceRotation,
    '@/nest/accessibility-policy': accessibility,
    '@/nest/visitor-achievements': achievements,
    '@/nest/voice-bubbles': bubbles,
    '@/nest/visitor-leaderboard': rankings,
    '@/nest/game-record': gameRecord,
    '@/nest/touch-controls': touchControls,
    '@/nest/visitor-journey': visitorJourney,
    '@/lib/nest-object-discoveries': discoveries,
    '@/utils': { safeStorage: { get: key => stored[key] ?? null, set: (...args) => { writes.push(args); return !storageFails } } },
    '@/components/NestObjectAtlas.vue': { default: {} },
    '@/components/NestPhotoMode.vue': { default: {} },
    '@/components/NestVisitorWall.vue': { default: {} },
    '@/components/NestVisitorPhotos.vue': { default: {} },
    '@/components/NestCatGames.vue': { default: {} },
  }
  class TestMouseEvent {}
  vm.runInNewContext(compiled, { module, exports: module.exports, console,
    window: { matchMedia: () => ({ matches: true }), removeEventListener() {} },
    document: Object.assign(document, { removeEventListener() {} }), MouseEvent: TestMouseEvent, performance: { now: () => now },
    requestAnimationFrame(callback) { frames.push(callback); return frames.length },
    cancelAnimationFrame() {},
    require(id) { loads.push(id); if (atlasFails && id === '@/components/NestObjectAtlas.vue') throw new Error('Unavailable atlas'); assert.ok(id in imports, `Unexpected dependency: ${id}`); return imports[id] },
  })
  const state = module.exports.default.setup({}, { expose() {} })
  const moves = []
  const captures = []
  state.scene = { setMovement: (...args) => moves.push(args), stopMoving: () => moves.push('stop'), setRoomGrowth() {}, isRunning: () => true, getPerformanceStats: () => sceneStats }
  state.state.value = { ...state.state.value, mode: 'walk', phase: 'inside' }
  state.joystickRef.value = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 104, height: 104 }) }
  function down(pointerId, clientX, clientY, isPrimary = true) {
    state.joystickDown({ pointerId, button: 0, clientX, clientY, isPrimary, pointerType: 'touch',
      currentTarget: { setPointerCapture: id => captures.push(id) }, preventDefault() {} })
  }
  return { state, moves, captures, down, writes, loads, frames, document, sceneStats, MouseEvent: TestMouseEvent, advance: ms => { now += ms }, unmount: () => unmounted.forEach(fn => fn()) }
}

test('shared toolbar preserves garden, room and overview tools, names, flags and original actions', () => {
  const { state, writes } = view()
  const calls = []
  state.scene = { visit: id => calls.push(['visit', id]), activate: id => calls.push(['activate', id]), zoom: value => calls.push(['zoom', value]) }
  state.settledInside.value = false
  state.state.value = { ...state.state.value, phase: 'far', mode: 'overview', gardenLightsOn: false }
  const tools = () => [...state.toolbarTools.value].filter(([id]) => id !== 'in' && id !== 'out')
  assert.deepEqual(tools().map(([id, label]) => [id, label]), [['garden', '庭院'], ['bench', '长椅'], ['gardenLight', '灯光'], ['chime', '风铃'], ['birdbath', '饮水'], ['tree', '摇树'], ['swing', '秋千']])
  assert.deepEqual(tools().map(([, , title]) => title), ['庭院漫游', '坐长椅', '开庭院灯', '轻碰风铃', '小鸟饮水', '摇一摇树', '荡秋千'])
  assert.ok(tools().every(([, , , path, run, disabled]) => !disabled && path.length > 10 && typeof run === 'function'))
  tools().forEach(([, , , , run]) => run())
  assert.deepEqual(calls.splice(0), [['visit', 'garden'], ['visit', 'bench'], ...['gardenLight', 'chime', 'birdbath', 'tree', 'swing'].map(id => ['activate', id])])
  state.state.value.gardenLightsOn = true
  assert.equal(tools()[2][6], true)
  assert.equal(tools()[2][2], '关庭院灯')
  state.state.value.phase = 'entering'
  assert.ok(tools().every(([, , , , , disabled]) => disabled))
  assert.deepEqual([...state.zoomActions], [false, true])

  state.settledInside.value = true
  state.state.value = { ...state.state.value, phase: 'inside', mode: 'overview' }
  assert.equal(tools().length, 0, 'overview does not expose walk-only room actions')
  assert.deepEqual([...state.zoomActions], [false, true])
  const zoomTools = state.toolbarTools.value.filter(([id]) => id === 'in' || id === 'out')
  assert.deepEqual([...zoomTools].map(([id, label, title]) => [id, label, title]), [['out', '缩小', '缩小'], ['in', '放大', '放大']])
  zoomTools.forEach(([, , , , run]) => run())
  assert.deepEqual(calls.splice(0), [['zoom', false], ['zoom', true]])
  state.state.value = { ...state.state.value, mode: 'walk', tvChannel: 2, lightsOn: true, lying: false }
  assert.deepEqual(tools().map(([, label]) => label), ['电视', '灯光', '摸猫', '喂猫', '浇水', '添火', '躺下'])
  assert.deepEqual(tools().map(([, , title]) => title), ['山间暮色', '关灯', '摸摸猫', '喂猫咪', '给绿萝浇水', '添一把火', '躺在床上'])
  assert.equal(tools()[0][7], true)
  assert.equal(tools()[1][6], true)
  assert.ok(tools().every(([, , , , , disabled]) => !disabled))
  tools().filter(([id]) => id !== 'pet').forEach(([, , , , run]) => run())
  assert.deepEqual(calls.splice(0), ['tv', 'lamp', 'feed', 'plant', 'fire', 'bed'].map(id => ['activate', id]))
  assert.equal(tools()[2][4], state.petCat, 'pet still passes through its original modal guard')
  state.state.value.lying = true
  state.state.value.lightsOn = false
  state.state.value.tvChannel = 0
  assert.equal(tools()[6][1], '起身')
  assert.equal(tools()[6][6], true)
  assert.equal(tools()[1][2], '开灯')
  assert.equal(tools()[0][7], false)
  state.state.value.phase = 'leaving'
  assert.ok(tools().every(([, , , , , disabled]) => disabled))
  assert.deepEqual(writes, [], 'rendering and executing original toolbar actions creates no new persistence')

  assert.deepEqual([...state.simpleTools.value.slice(0, 3)].map(([label, , pressed]) => [label, !!pressed]), [
    ['庭院', false], ['全景', false], ['进屋', true],
  ])
  const views = []
  state.scene = { stopMoving() {}, leaveNest: () => views.push('far'), inspectRoom: () => views.push('overview'), enterNest: () => views.push('walk') }
  state.simpleTools.value.slice(0, 3).forEach(([, , , run]) => run())
  assert.deepEqual(views, ['far', 'overview', 'walk'])
  assert.deepEqual([...state.headerTools].map(([label, title]) => [label, title]), [['书架', '打开书架'], ['还原', '还原视角']])
  assert.ok(state.headerTools.every(([, , path, run]) => path.length > 10 && typeof run === 'function'))
  const objectCalls = []
  state.ready.value = true
  state.error.value = false
  state.settledInside.value = true
  state.state.value = { ...state.state.value, phase: 'inside', mode: 'overview', bookOpen: false, curtainsOpen: true }
  state.scene = { stopMoving() {}, activate: id => objectCalls.push(id), playCatToy: id => { objectCalls.push(id); return true } }
  assert.deepEqual([...state.simpleTools.value.slice(3)].map(([label]) => label), ['喝杯热茶', '翻开手账', '拉上窗帘', '换幅挂画', '拨动毛线球'])
  state.simpleTools.value.slice(3).forEach(([, , , run]) => run())
  assert.deepEqual(objectCalls, ['tea', 'book', 'curtain', 'art', 'yarn'])
  state.state.value.bookOpen = true
  state.state.value.curtainsOpen = false
  assert.equal(state.simpleTools.value[4][0], '合上手账')
  assert.equal(state.simpleTools.value[4][2], true)
  assert.equal(state.simpleTools.value[5][0], '拉开窗帘')
  assert.equal(state.simpleTools.value[5][2], true)
  assert.ok(state.simpleTools.value.slice(3).every(([, , pressed]) => pressed === undefined || typeof pressed === 'boolean'))
  assert.deepEqual(writes, [], 'shared view and menu rendering adds no persistence')
  state.state.value = { ...state.state.value, bookOpen: false, curtainsOpen: true, phase: 'inside', mode: 'walk' }
})

test('shared menu disclosures retain their exact order and guarded listener props', () => {
  const { state, writes } = view()
  const panels = () => [...state.localPanelTools.value]
  assert.deepEqual(panels().map(([id, , label]) => [id, label]), [
    ['growth', '麦麦陪伴手记'], ['shop', '小窝装饰目录'], ['achievement-wall', '本机探访徽章'],
    ['status', '麦麦现在的状态'], ['visitor-journey', '本次相伴小径'], ['collection', '本次猫图鉴'], ['board', '本页访客留言板'],
  ])
  assert.equal(panels()[0][4].onGreet, state.greetFromGrowth)
  assert.equal(panels()[1][4].onToggle, state.shopToggleHandler)
  assert.equal(panels()[2][4].storageAvailable, state.achievementsStored.value)
  assert.equal(panels()[3][4].onReminder, state.reminderHandler)
  assert.equal(panels()[4][4].onReact, state.requestJourneyReaction)
  assert.equal(typeof panels()[4][5], 'function')
  assert.equal(panels()[5][4].onReset, state.resetCatCollection)
  assert.equal(panels()[6][4].board, state.visitorBoard)
  state.localPanel.value = 'shop'
  assert.ok(state.shopToggleHandler)
  assert.equal(panels()[1][4].onToggle, state.shopToggleHandler, 'a new session-bound callback is read after panel change')
  assert.deepEqual(writes, [], 'reading disclosure metadata adds no persistence')
})

test('compiled menu retains the original interleaved order, unique dialog entries and SVG primitives', () => {
  const { state, writes } = view()
  state.ready.value = true
  state.settledInside.value = true
  state.actionsOpen.value = true
  const rendered = nodes(renderView(state))
  const panel = rendered.find(node => node.props?.id === 'nest-object-actions')
  assert.ok(panel)
  const direct = children => children.flatMap(node => node?.type === vue.Fragment ? direct(node.children) : [node])
  const buttons = direct(panel.children).filter(node => node?.type === 'button')
  const labels = buttons.map(node => vnodeText(node).trim())
  const start = labels.indexOf('麦麦小游戏合集')
  assert.deepEqual(Array.from(labels.slice(start, start + 16)), [
    '麦麦小游戏合集', '本机成就徽章', '本次翻牌排行榜', '麦麦陪伴手记', '小窝装饰目录', '本机探访徽章',
    '麦麦现在的状态', '本次相伴小径', '本次访问足迹贴纸', '墙饰摆放预演', '本次猫图鉴', '本页访客留言板',
    '猫咪互动卡', '给麦麦打个招呼', '房间拍照', '本机纸条墙',
  ])
  assert.equal(labels[start + 16], '访客合影墙 · 本机临时')
  for (const label of ['麦麦小游戏合集', '房间拍照', '本机纸条墙', '访客合影墙 · 本机临时']) {
    assert.equal(labels.filter(value => value === label).length, 1)
    const button = buttons.find(node => vnodeText(node).trim() === label)
    assert.equal(button.props['aria-haspopup'], 'dialog')
    assert.equal(button.props.disabled, false)
    const svg = nodes(button).find(node => node.type === 'svg')
    assert.equal(svg.props.fill, 'none')
    assert.equal(svg.props['stroke-width'], '1.7')
  }
  const gameRects = nodes(buttons[start]).filter(node => node.type === 'rect').map(node => node.props)
  assert.deepEqual(gameRects.map(({ x, y, width, height, rx }) => [x, y, width, height, rx]), [
    ['3', '4', '7', '7', '1'], ['14', '4', '7', '7', '1'], ['3', '14', '7', '7', '1'], ['14', '14', '7', '7', '1'],
  ])
  for (const [label, cx, cy, r] of [['房间拍照', '12', '13', '4'], ['访客合影墙 · 本机临时', '9', '10', '2']]) {
    const circle = nodes(buttons.find(node => vnodeText(node).trim() === label)).find(node => node.type === 'circle')
    assert.deepEqual([circle.props.cx, circle.props.cy, circle.props.r], [cx, cy, r])
  }
  assert.deepEqual(writes, [], 'rendering the original menu never writes visitor state')
})

test('scene initialization defers both implementations and retains replacement, resize and ready lifecycle', async () => {
  const calls = []
  const buildCat = () => {}
  const canvas = vue.markRaw({})
  const { state, loads, frames } = view({ catModule: { buildCat }, enhancedModule: {
    EnhancedNestScene: class {
      constructor(element, reducedMotion, builder, onState, options) {
        assert.equal(element, canvas)
        assert.equal(reducedMotion, true)
        assert.equal(builder, buildCat)
        assert.equal(typeof onState, 'function')
        assert.equal(options.autoConfig, true)
        assert.equal(options.adaptivePerformance, true)
        calls.push('construct')
      }
      resize(width, height) { calls.push(['resize', width, height]) }
      setRoomFestival() {}
      setSeasonalRoomFestivals() {}
      setFurnitureLayout() {}
      setCatOutfit() {}
      start() { calls.push('start') }
    },
  } })
  assert.ok(!loads.includes('@/nest/build-cat'))
  assert.ok(!loads.includes('@/nest/enhanced-scene'))
  state.canvasRef.value = canvas
  state.stageRef.value = { clientWidth: 640, clientHeight: 480 }
  state.scene = { stopMoving() { calls.push('stop') }, dispose() { calls.push('dispose') } }
  await state.initialize()
  assert.equal(state.error.value, false)
  assert.equal(state.canvasKey.value, 1)
  assert.deepEqual(loads.filter(id => id.startsWith('@/nest/') && !['@/nest/bookshelf-catalog', '@/nest/visitor-reaction', '@/nest/room-growth', '@/nest/accessibility-policy', '@/nest/visitor-achievements', '@/nest/voice-bubbles', '@/nest/visitor-leaderboard', '@/nest/cat-growth', '@/nest/cat-collection', '@/nest/visitor-board', '@/nest/visitor-activity', '@/nest/offline-weather-preview', '@/nest/decoration-planner', '@/nest/furniture-editor', '@/nest/cat-seasonal-activity', '@/nest/visitor-greetings', '@/nest/touch-controls', '@/nest/visitor-journey', '@/nest/cat-status', '@/nest/room-ambience', '@/nest/room-ambience-favorites', '@/nest/routine-reminder', '@/nest/room-ambience-rotation'].includes(id)),
    ['@/nest/build-cat', '@/nest/enhanced-scene'])
  assert.ok(!loads.includes('@/components/NestAudioControls.vue'))
  assert.equal(state.audioMounted.value, false)
  assert.deepEqual(calls, ['stop', 'dispose', 'construct', ['resize', 640, 480], 'start'])
  assert.equal(state.ready.value, false)
  frames[0]()
  assert.equal(state.ready.value, true)
})

test('scene replacement retains chosen room light mode across synchronous constructor state', async () => {
  let onState
  const calls = []
  const { state } = view({ enhancedModule: { EnhancedNestScene: class {
    constructor(canvas, reduced, builder, callback) {
      onState = callback
      callback({ phase: 'far', mode: 'overview', bookOpen: false, roomTimeMode: 'auto' })
    }
    setRoomTimeMode(mode) { calls.push(mode); onState({ phase: 'far', mode: 'overview', bookOpen: false, roomTimeMode: mode }) }
    setRoomFestival() {}
    setSeasonalRoomFestivals() {}
    setFurnitureLayout() {}
    setCatOutfit() {}
    resize() {}
    start() {}
  } } })
  state.canvasRef.value = {}
  state.scene = null
  state.roomTimeMode.value = 'night'
  await state.initialize()
  assert.deepEqual(calls, ['night'])
  assert.equal(state.roomTimeMode.value, 'night')
  onState({ phase: 'inside', mode: 'overview', bookOpen: false, roomTimeMode: 'day' })
  assert.equal(state.roomTimeMode.value, 'day', 'scene mode callbacks update the controls')
})

test('scene replacement restores the visit-local indoor light detail toggle after synchronous state defaults', async () => {
  let onState
  const calls = []
  const { state } = view({ enhancedModule: { EnhancedNestScene: class {
    constructor(canvas, reduced, builder, callback) {
      onState = callback
      callback({ phase: 'far', mode: 'overview', bookOpen: false, roomTimeMode: 'auto' })
    }
    setRoomLightDetail(enabled) { calls.push(enabled) }
    setRoomFestival() {}
    setSeasonalRoomFestivals() {}
    setFurnitureLayout() {}
    setCatOutfit() {}
    resize() {}
    start() {}
  } } })
  state.canvasRef.value = {}
  state.state.value = { ...state.state.value, phase: 'inside', mode: 'walk' }
  state.settledInside.value = true
  state.ready.value = true
  state.actionsOpen.value = true
  state.scene = { dispose() {}, stopMoving() {}, setRoomLightDetail(enabled) { calls.push(enabled) } }
  state.toggleRoomLightDetail()
  assert.equal(state.roomLightDetailEnabled.value, true)
  await state.initialize()
  assert.deepEqual(calls, [true, true])
  assert.equal(state.roomLightDetailEnabled.value, true)
  onState({ phase: 'inside', mode: 'overview', bookOpen: false, roomTimeMode: 'auto' })
  assert.equal(state.roomLightDetailEnabled.value, true)
})

test('a hidden completed interaction revision is consumed and cannot replay when visible', () => {
  const { state, writes, document } = view()
  state.state.value = { ...state.state.value, phase: 'inside', bookOpen: false }
  state.settledInside.value = true
  const care = state.catGrowthVisit.beginScene()
  document.hidden = true
  state.recordInteraction({ kind: 'cat', revision: 1 }, care)
  assert.equal(state.achievements.value.interactions.length, 0)
  assert.deepEqual(writes, [])
  document.hidden = false
  state.recordInteraction({ kind: 'cat', revision: 1 }, care)
  assert.equal(state.achievements.value.interactions.length, 0)
  assert.deepEqual(writes, [])
})

test('unmounting while deferred scene modules load does not construct or start a scene', async () => {
  const { state, frames } = view({ enhancedModule: {
    EnhancedNestScene: class { constructor() { assert.fail('disposed view must not construct a scene') } },
  } })
  state.canvasRef.value = {}
  state.scene = { stopMoving() {}, dispose() {} }
  const pending = state.initialize()
  state.disposed = true
  await pending
  assert.equal(state.scene, null)
  assert.equal(state.ready.value, false)
  assert.equal(state.error.value, false)
  assert.equal(frames.length, 0)
})

test('canvas-focused keyboard controls walk, rotate, zoom and reset without consuming Tab', () => {
  const { state, moves, writes } = view()
  state.ready.value = true
  state.canvasRef.value = vue.markRaw({})
  const canvas = () => nodes(renderView(state)).find(node => node.type === 'canvas')
  const press = (key, code, extra) => {
    const event = keyEvent(state.canvasRef.value, key, code, extra)
    canvas().props.onKeydown(event)
    return event
  }
  assert.equal(canvas().props['aria-label'], '小窝场景：WASD移动；方向键环顾，Home还原，+/-缩放')
  assert.equal(press('w', 'KeyW').defaultPrevented, true)
  assert.deepEqual(moves.at(-1), [1, 0])
  state.error.value = true
  const unavailable = press('ArrowLeft')
  assert.equal(unavailable.defaultPrevented, false)
  state.error.value = false
  press('d', 'KeyD')
  assert.deepEqual(moves.at(-1), [1, 1])
  press('s', 'KeyS')
  assert.deepEqual(moves.at(-1), [0, 1])
  state.onKeyUp(keyEvent({}, 's', 'KeyS'))
  assert.deepEqual(moves.at(-1), [1, 1], 'a key release outside the canvas still releases an owned key')
  press('w', 'KeyW', { repeat: true })
  assert.deepEqual(moves.at(-1), [1, 1])
  canvas().props.onBlur()
  assert.deepEqual(moves.at(-1), [0, 0])
  press('w', 'KeyW', { repeat: true })
  assert.deepEqual(moves.at(-1), [0, 0], 'focus return with a held-key repeat cannot restart walking')

  const calls = []
  state.scene = { rotate: (...args) => calls.push(['rotate', ...args]), zoom: value => calls.push(['zoom', value]),
    stopMoving: () => calls.push(['stop']), resetView: () => calls.push(['reset']) }
  for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', 'Home']) {
    assert.equal(press(key).defaultPrevented, true, key)
  }
  assert.deepEqual(calls, [['rotate', 0.12, 0], ['rotate', -0.12, 0], ['rotate', 0, 0.1], ['rotate', 0, -0.1],
    ['zoom', true], ['zoom', true], ['zoom', false], ['stop'], ['reset']])
  for (const shiftKey of [true, false]) assert.equal(press('Tab', 'Tab', { shiftKey }).defaultPrevented, false)
  const joystick = nodes(renderView(state)).find(node => node.props?.class === 'walk-joystick')
  assert.equal(joystick.props.role, 'group')
  assert.equal(joystick.props['aria-label'], '虚拟摇杆（触控备用）')
  state.state.value.mode = 'overview'
  assert.equal(canvas().props['aria-label'], '小窝场景：方向键环顾，Home还原，+/-缩放')
  assert.equal(press('w', 'KeyW').defaultPrevented, false, 'overview does not accept walk keys')
  assert.deepEqual(writes, [], 'keyboard navigation does not record completed interactions')
})

test('page and unavailable-canvas keys never move the scene or consume native controls', () => {
  const { state, moves, writes, document, unmount } = view()
  state.ready.value = true
  state.canvasRef.value = vue.markRaw({})
  const calls = []
  state.scene = { rotate: () => calls.push('rotate'), zoom: () => calls.push('zoom'),
    resetView: () => calls.push('reset'), stopMoving() {}, setMovement: (...args) => moves.push(args), dispose() {} }
  const send = (target, key, code, extra) => {
    const event = keyEvent(target, key, code, extra)
    state.onKey(event)
    state.onPageKey(event)
    assert.equal(event.defaultPrevented, false, `${key} remains native outside the active canvas`)
  }
  for (const actionsOpen of [false, true]) {
    state.actionsOpen.value = actionsOpen
    for (const tagName of ['BUTTON', 'A', 'SELECT', 'INPUT', 'TEXTAREA', 'SUMMARY', 'DIV']) {
      const target = { tagName }
      for (const [key, code] of [['w', 'KeyW'], ['a', 'KeyA'], ['s', 'KeyS'], ['d', 'KeyD'], ['ArrowLeft', 'ArrowLeft'], ['Home', 'Home'], ['+', 'Equal'], ['Tab', 'Tab'], ['Enter', 'Enter'], [' ', 'Space']]) send(target, key, code)
    }
  }
  state.actionsOpen.value = false
  const blocked = () => {
    send(state.canvasRef.value, 'w', 'KeyW')
    send(state.canvasRef.value, 'ArrowLeft', 'ArrowLeft')
  }
  for (const key of ['bookOpen']) { state.state.value[key] = true; blocked(); state.state.value[key] = false }
  for (const phase of ['entering', 'leaving']) { state.state.value.phase = phase; blocked() }
  state.state.value.phase = 'inside'
  for (const key of ['error', 'shelfSwitching', 'atlasLoading', 'atlasOpen', 'stationOpen', 'visitorOpen', 'photoOpen', 'wallOpen', 'visitorPhotosOpen', 'gameOpen', 'featureLoading']) {
    state[key].value = true; blocked(); state[key].value = false
  }
  state.ready.value = false; blocked(); state.ready.value = true
  document.hidden = true; blocked(); document.hidden = false
  for (const extra of [{ isComposing: true }, { keyCode: 229 }, { ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
    send(state.canvasRef.value, 'w', 'KeyW', extra)
    send(state.canvasRef.value, 'ArrowLeft', 'ArrowLeft', extra)
  }
  assert.deepEqual(moves, [])
  assert.deepEqual(calls, [])
  unmount()
  moves.length = 0
  blocked()
  assert.deepEqual(moves, [], 'disposed canvases cannot accept input')
  assert.deepEqual(calls, [])
  assert.deepEqual(writes, [])
})

test('more-actions toggle focuses its first control, returns to its trigger, and drops a cancelled opening', async () => {
  const { state } = view()
  state.ready.value = true
  state.settledInside.value = true
  const calls = []
  state.actionsRef.value = { querySelector(selector) {
    assert.equal(selector, '.actions-panel button:not(:disabled)')
    return { focus: () => calls.push('first') }
  } }
  state.actionsButton.value = { focus: options => calls.push(options?.preventScroll ? 'trigger' : 'escape') }
  const trigger = () => nodes(renderView(state)).find(node => node.props?.['aria-controls'] === 'nest-object-actions')
  assert.equal(trigger().props['aria-label'], '更多互动')
  await trigger().props.onClick()
  assert.equal(trigger().props['aria-label'], '更多互动')
  assert.equal(trigger().props['aria-expanded'], true)
  assert.deepEqual(calls, ['first'])
  await trigger().props.onClick()
  assert.equal(trigger().props['aria-label'], '更多互动')
  assert.deepEqual(calls, ['first', 'trigger'])
  const pending = state.toggleActions()
  state.actionsOpen.value = false
  await pending
  assert.deepEqual(calls, ['first', 'trigger'], 'an obsolete nextTick cannot steal focus')
})

test('mobile joystick pace filters jitter, lowers speed on precise mode, and frame snapshot samples on demand', () => {
  const { state, moves, sceneStats, document } = view()
  state.ready.value = true; state.state.value = { ...state.state.value, mode: 'walk', phase: 'inside' }
  state.setTouchPace()
  assert.equal(state.touchPace.value, 'precise')
  state.joystickDown({ pointerId: 5, button: 0, clientX: 52, clientY: 32,
    currentTarget: { setPointerCapture() {} }, preventDefault() {} })
  const movement = moves.find(Array.isArray)
  assert.ok(movement[0] > 0 && movement[0] < 0.5)
  state.joystickUp({ pointerId: 5 })
  state.sampleTouchFrames()
  assert.deepEqual(state.touchFrames.value, { fps: 59, avgFps: 58, minFps: 50, limited: false, preset: 'medium' })
  document.hidden = true
  state.sampleTouchFrames()
  assert.equal(state.touchFrames.value, null)
})

test('a second joystick touch cannot replace the first pointer or stop its movement on release', () => {
  const { state, moves, captures, down } = view()
  down(1, 52, 20)
  assert.equal(moves[0][0], 1)
  down(2, 84, 52, false)
  state.joystickUp({ pointerId: 2 })
  assert.equal(moves.length, 1, 'The second touch must neither redirect nor stop the owned movement')
  assert.deepEqual(captures, [1])

  state.joystickMove({ pointerId: 1, clientX: 52, clientY: 10 })
  assert.equal(moves.length, 2)
  assert.equal(moves[1][0], 1)
  state.joystickUp({ pointerId: 1 })
  assert.equal(moves.at(-1), 'stop')
  assert.equal(state.joystickX.value, 0)
  assert.equal(state.joystickY.value, 0)
})

test('an unowned joystick still accepts a nonprimary touch while another finger looks around', () => {
  const { moves, captures, down } = view()
  down(2, 52, 20, false)
  assert.equal(moves[0][0], 1)
  assert.deepEqual(captures, [2])
})

test('only completed object interactions record discoveries once across repeated state emissions', () => {
  const { state, writes } = view()
  const care = state.catGrowthVisit.beginScene()
  state.recordInteraction(undefined, care)
  state.recordInteraction({ kind: 'lamp', revision: 1 }, care)
  assert.deepEqual(writes.map(([key]) => key), [growth.ROOM_GROWTH_KEY])
  state.recordInteraction({ kind: 'tea', revision: 2 }, care)
  state.recordInteraction({ kind: 'tea', revision: 2 }, care)
  state.recordInteraction({ kind: 'tea', revision: 3 }, care)
  assert.deepEqual([...state.discoveredObjects.value], ['tea'])
  assert.equal(writes.filter(([key]) => key === discoveries.OBJECT_DISCOVERIES_KEY).length, 1)
  state.recordInteraction({ kind: 'cat', revision: 4 }, care)
  assert.deepEqual([...state.discoveredObjects.value], ['tea', 'cat'])
  assert.equal(state.latestObject.value.id, 'cat')
  assert.deepEqual(writes.filter(([key]) => key !== growth.ROOM_GROWTH_KEY && key !== achievements.VISITOR_ACHIEVEMENTS_KEY).map(([key]) => key),
    [discoveries.OBJECT_DISCOVERIES_KEY, station.CAT_NOTES_KEY, discoveries.OBJECT_DISCOVERIES_KEY])
})

test('cat booklet records only completed pet, feed and play, including feed without atlas entry', () => {
  const { state, writes } = view({ storageFails: true })
  const care = state.catGrowthVisit.beginScene()
  for (const [revision, kind] of [[1, 'cat'], [2, 'feed'], [2, 'feed'], [3, 'yarn'], [4, 'cat'], [5, 'book']]) {
    state.recordInteraction({ kind, revision }, care)
  }
  assert.equal(writes.filter(([key]) => key === station.CAT_NOTES_KEY).length, 4)
  assert.deepEqual(Array.from(state.catNotes.value, x => x.kind), ['cat', 'yarn', 'feed'])
  assert.equal(state.catStored.value, false)
})

test('station pauses the previously running scene, blocks competing atlas and movement, then restores focus', async () => {
  const { state } = view()
  const calls = []
  state.scene = { stopMoving() {}, isRunning: () => true, stop: () => calls.push('stop'), start: () => calls.push('start') }
  state.stationTrigger.value = { focus: () => calls.push('focus') }
  state.ready.value = true
  state.openStation()
  state.openStation()
  await state.openAtlas('cat')
  assert.equal(state.atlasOpen.value, false)
  state.onKey({ target: null, key: 'w', code: 'KeyW', preventDefault: () => assert.fail('station must not dispatch movement') })
  await state.closeStation()
  assert.deepEqual(calls, ['stop', 'start', 'focus'])
  state.error.value = true
  state.ready.value = false
  state.scene = null
  state.openStation()
  assert.equal(state.stationOpen.value, true, 'text remains accessible without WebGL')
})

test('denied discovery storage keeps discoveries available during the current visit', () => {
  const { state } = view({ storageFails: true })
  state.recordInteraction({ kind: 'fire', revision: 1 }, state.catGrowthVisit.beginScene())
  assert.equal(state.discoveriesStored.value, false)
  assert.deepEqual([...state.discoveredObjects.value], ['fire'])
})

test('the atlas stops movement and rendering, then restores only a previously running scene', async () => {
  for (const wasRunning of [true, false]) {
    const { state } = view()
    const calls = []
    state.scene = { stopMoving: () => calls.push('movement'), isRunning: () => wasRunning,
      stop: () => calls.push('stop'), start: () => calls.push('start') }
    state.ready.value = true
    await state.openAtlas('curtain')
    assert.equal(state.atlasOpen.value, true)
    assert.equal(state.atlasInitialId.value, 'curtain')
    assert.deepEqual(calls, ['movement', 'stop'])
    await state.openAtlas('tea')
    assert.equal(state.atlasInitialId.value, 'curtain', 'repeated opens do not overwrite the resume state')
    await state.closeAtlas()
    assert.equal(state.atlasOpen.value, false)
    assert.equal(calls.includes('start'), wasRunning)
  }
})

test('an open book prevents overlapping atlas locks and atlas keyboard input never moves the scene', () => {
  const { state, moves } = view()
  state.ready.value = true
  state.state.value.bookOpen = true
  state.openAtlas()
  assert.equal(state.atlasOpen.value, false)
  state.state.value.bookOpen = false
  state.atlasOpen.value = true
  state.onKey({ target: null, key: 'w', code: 'KeyW', preventDefault: () => assert.fail('atlas must not intercept movement keys') })
  assert.equal(moves.length, 0)
})

test('visiting an atlas object releases the modal before moving to and activating the exact object', async () => {
  const { state } = view()
  const calls = []
  state.ready.value = true
  state.scene = { stopMoving() {}, isRunning: () => true, stop() {}, start: () => calls.push('start'),
    visit: id => { assert.equal(state.atlasOpen.value, false); calls.push(id) }, activate: id => calls.push(id) }
  await state.openAtlas('yarn')
  await state.visitAtlasObject('yarn')
  assert.deepEqual(calls, ['start', 'yarn', 'yarn'])
})

test('failed lazy atlas loading leaves the room running and can be retried', async () => {
  const { state } = view({ atlasFails: true })
  state.ready.value = true
  for (let attempt = 0; attempt < 2; attempt++) {
    await state.openAtlas()
    assert.equal(state.atlasOpen.value, false)
    assert.equal(state.atlasLoading.value, false)
    assert.equal(state.atlasLoadError.value, true)
  }
})

test('opening a book while the atlas loads cannot create overlapping modal locks', async () => {
  const { state } = view()
  state.ready.value = true
  const pending = state.openAtlas()
  state.state.value.bookOpen = true
  await pending
  assert.equal(state.atlasOpen.value, false)
})

test('visitor dialog keeps rendering alive, sends only mood, throttles across reopen, and restores the surviving trigger', async () => {
  const { state, writes, advance } = view()
  const calls = []
  state.ready.value = true
  state.settledInside.value = true
  state.hotspotsEnabled.value = true
  state.scene = { stopMoving: () => calls.push('stopMoving'), pointerCancel: () => calls.push('cancel'),
    stop: () => assert.fail('visitor dialog must keep scene running'), reactToVisitor: (...args) => { calls.push(args); return true } }
  state.actionsButton.value = { focus: () => calls.push('focus') }
  state.openVisitorNote()
  assert.equal(state.visitorOpen.value, true)
  assert.equal(state.hotspotsAvailable.value, false)
  assert.equal(state.reactToVisitor('affectionate'), 'accepted')
  assert.deepEqual(calls.at(-1), ['affectionate'])
  assert.equal(state.reactToVisitor('playful'), 'cooldown')
  await state.closeVisitorNote()
  assert.equal(calls.at(-1), 'focus')
  state.openVisitorNote()
  assert.equal(state.reactToVisitor('curious'), 'cooldown', 'closing cannot bypass visit-local limit')
  advance(5000)
  assert.equal(state.reactToVisitor('curious'), 'accepted')
  assert.deepEqual(calls.at(-1), ['curious'])
  assert.deepEqual(writes, [], 'visitor reactions do not create cat notes or discovery persistence')
})

test('visitor rejection, visibility and private reading conflicts never claim success or invoke scene reactions', async () => {
  const { state, document } = view()
  state.ready.value = true
  state.settledInside.value = true
  let calls = 0
  state.scene = { stopMoving() {}, pointerCancel() {}, reactToVisitor() { calls++; return false } }
  state.openVisitorNote()
  assert.equal(state.reactToVisitor('calm'), 'unavailable')
  assert.equal(calls, 1)
  for (const flag of ['bookOpen', 'shelfSwitching', 'stationOpen', 'atlasOpen', 'atlasLoading', 'disposed']) {
    if (flag === 'bookOpen') state.state.value.bookOpen = true
    else if (flag === 'disposed') state.disposed = true
    else state[flag].value = true
    assert.equal(state.reactToVisitor('calm'), 'unavailable', flag)
    if (flag === 'bookOpen') state.state.value.bookOpen = false
    else if (flag === 'disposed') state.disposed = false
    else state[flag].value = false
  }
  assert.equal(calls, 1)
  document.hidden = true
  state.visibilityChanged()
  assert.equal(state.visitorOpen.value, false, 'unmount on hidden clears component-only text')
  assert.equal(state.reactToVisitor('calm'), 'unavailable')
  document.hidden = false
  state.settledInside.value = false
  state.openVisitorNote()
  assert.equal(state.visitorOpen.value, false, 'outside view does not open the room-only dialog')
})

test('visitor modal excludes station, reading, atlas, camera, joystick and page shortcuts', async () => {
  const { state, moves, down } = view()
  state.ready.value = true
  state.visitorOpen.value = true
  state.scene = { visit: () => assert.fail('modal must not move scene'), activate: () => assert.fail('modal must not activate scene') }
  state.openStation()
  state.openJournal()
  await state.openAtlas()
  state.changeView('walk')
  state.petCat()
  state.performAction('book')
  state.onDown({})
  down(1, 52, 20)
  state.onPageKey({ target: {}, key: 'w', code: 'KeyW' })
  state.onKey({ target: null, key: 'w', code: 'KeyW' })
  assert.equal(state.stationOpen.value, false)
  assert.equal(state.atlasOpen.value, false)
  assert.equal(state.state.value.bookOpen, false)
  assert.deepEqual(moves, [])
})

test('outer action controls retain native arrow, Home and End handling instead of pseudo-menu roving', () => {
  const { state, document } = view()
  state.actionsOpen.value = true
  let hiddenFocus = 0
  const activeButton = { focus() {} }
  const hiddenDisclosureButton = { focus() { hiddenFocus++ } }
  document.activeElement = activeButton
  state.actionsRef.value = { querySelectorAll: () => [hiddenDisclosureButton, activeButton] }
  for (const key of ['ArrowUp', 'ArrowDown', 'Home', 'End']) {
    const event = { key, target: activeButton, isComposing: false, keyCode: 0, defaultPrevented: false, preventDefault() { this.defaultPrevented = true } }
    state.actionsKey(event)
    assert.equal(event.defaultPrevented, false, `${key} is not intercepted by the outer action group`)
    assert.equal(state.actionsOpen.value, true)
  }
  assert.equal(hiddenFocus, 0, 'outer navigation cannot focus a button hidden inside a closed disclosure')
})

test('parent Escape closes the menu left available by a collapsed route and restores its trigger', () => {
  const { state } = view()
  let focus = 0
  state.actionsOpen.value = true
  state.localPanel.value = 'visitor-journey'
  state.actionsButton.value = { focus: () => { focus++ } }
  const event = { key: 'Escape', isComposing: false, keyCode: 0, defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true } }
  state.onPageKey(event)
  assert.equal(event.defaultPrevented, true)
  assert.equal(state.actionsOpen.value, false)
  assert.equal(state.localPanel.value, undefined)
  assert.equal(focus, 1)
})

test('trusted room ambience selection forwards allowlisted mode without persistent writes', () => {
  const { state, writes, MouseEvent } = view()
  const modes=[]
  state.ready.value=true; state.settledInside.value=true; state.actionsOpen.value=true
  state.scene={ setRoomAmbience(value) { modes.push(value); return true } }
  const trusted = value => Object.assign(new MouseEvent(), { isTrusted:value })
  for(const value of ['reading','cinema','home']) state.changeRoomAmbience(value,trusted(true))
  state.changeRoomAmbience('reading',trusted(false))
  state.scene={ setRoomAmbience() { return false } }; state.changeRoomAmbience('cinema',trusted(true))
  assert.deepEqual(modes,['reading','cinema','home'])
  assert.deepEqual(writes,[])
})

test('ambience favorites persist only after a trusted explicit toggle and never auto-apply', () => {
  const stored = { [ambienceFavorites.ROOM_AMBIENCE_FAVORITES_KEY]: JSON.stringify({ version: 1, ids: ['reading'] }) }
  const { state, writes, MouseEvent, document } = view({ stored })
  const modes = []
  const trusted = flag => Object.assign(new MouseEvent(), { isTrusted: flag })
  state.ready.value = true; state.settledInside.value = true; state.actionsOpen.value = true
  state.scene = { setRoomAmbience(value) { modes.push(value); return true } }
  assert.deepEqual([...state.roomAmbienceFavorites.value], ['reading'])
  assert.deepEqual(modes, [], 'loading favorites is not permission to change lighting')
  state.toggleRoomAmbienceFavorite('cinema', trusted(false))
  assert.deepEqual(writes, [])
  state.toggleRoomAmbienceFavorite('cinema', trusted(true))
  assert.deepEqual([...state.roomAmbienceFavorites.value], ['reading', 'cinema'])
  assert.deepEqual([...state.roomAmbienceFavoriteOptions.value].map(option => option.id), ['reading', 'cinema'], 'favorite switch controls follow saved order, not catalog order')
  assert.deepEqual(writes, [[ambienceFavorites.ROOM_AMBIENCE_FAVORITES_KEY, JSON.stringify({ version: 1, ids: ['reading', 'cinema'] })]])
  assert.deepEqual(modes, [])
  document.hidden = true
  state.toggleRoomAmbienceFavorite('home', trusted(true))
  assert.equal(writes.length, 1)
  document.hidden = false
  state.changeRoomAmbience('reading', trusted(true))
  assert.deepEqual(modes, ['reading'])
})

test('failed favorite storage retains a bounded current-page fallback with notice', () => {
  const { state, MouseEvent } = view({ storageFails: true })
  state.ready.value = true; state.settledInside.value = true; state.actionsOpen.value = true
  state.toggleRoomAmbienceFavorite('cinema', Object.assign(new MouseEvent(), { isTrusted: true }))
  assert.deepEqual([...state.roomAmbienceFavorites.value], ['cinema'])
  assert.match(state.roomAmbienceFavoriteNotice.value, /未能保存/)
})

test('time-based suggestion uses the scene frame and changes light only after trusted click', () => {
  const { state, writes, MouseEvent } = view()
  const modes = []
  state.ready.value = true; state.settledInside.value = true
  state.scene = { getFrameDate: () => new Date(2026, 11, 15, 16), setRoomAmbience(value) { modes.push(value); return true } }
  state.actionsOpen.value = true
  assert.equal(state.roomAmbienceSuggestion.value.ambience, 'reading')
  assert.deepEqual(modes, [])
  state.changeSuggestedRoomAmbience(Object.assign(new MouseEvent(), { isTrusted: false }))
  assert.deepEqual(modes, [])
  state.changeSuggestedRoomAmbience(Object.assign(new MouseEvent(), { isTrusted: true }))
  assert.deepEqual(modes, ['reading'])
  assert.deepEqual(writes, [])
  state.actionsOpen.value = false
  assert.equal(state.roomAmbienceSuggestion.value, null)
})

test('room light preference forwards one mode and remains visit-local', () => {
  const { state, writes } = view()
  const modes = []
  state.ready.value = true
  state.scene = { stopMoving() {}, setRoomTimeMode: mode => modes.push(mode) }
  for (const mode of ['day', 'night', 'auto']) {
    state.changeRoomTime(mode)
    assert.equal(state.roomTimeMode.value, mode)
  }
  state.visitorOpen.value = true
  state.changeRoomTime('day')
  assert.deepEqual(modes, ['day', 'night', 'auto'])
  assert.deepEqual(writes, [])
})


test('photo mode is intent-loaded, stops rendering, blocks input and resumes only its own running scene', async () => {
  const { state, loads, moves, down } = view()
  const calls = []
  state.ready.value = true
  state.settledInside.value = true
  state.scene = { stopMoving() {}, pointerCancel() {}, isRunning: () => true,
    stop: () => calls.push('stop'), start: () => calls.push('start'), capturePhoto: async () => new Blob(['snapshot'], { type: 'image/png' }) }
  assert.ok(!loads.includes('@/components/NestPhotoMode.vue'))
  await state.openFeature('photo')
  assert.equal(state.photoOpen.value, true)
  assert.deepEqual(calls, ['stop'])
  assert.equal(state.audioPaused.value, true)
  assert.equal(await (await state.capturePhoto()).text(), 'snapshot')
  state.onKey({ target: null, key: 'w', code: 'KeyW' })
  state.onPageKey({ target: {}, key: 'w', code: 'KeyW' })
  down(1, 52, 20)
  assert.deepEqual(moves, [])
  state.openStation()
  state.openVisitorNote()
  assert.equal(state.stationOpen.value, false)
  assert.equal(state.visitorOpen.value, false)
  await state.closeFeature()
  assert.equal(state.photoOpen.value, false)
  assert.deepEqual(calls, ['stop', 'start'])
  await assert.rejects(state.capturePhoto(), /照片/)
})

test('hidden view invalidates lazy photo load and prevents an obsolete modal from pausing rendering', async () => {
  const { state, document } = view()
  state.ready.value = true
  state.settledInside.value = true
  state.scene = { stopMoving() {}, pointerCancel() {}, stop: () => assert.fail('obsolete load must not stop scene') }
  const pending = state.openFeature('photo')
  document.hidden = true
  state.visibilityChanged()
  await pending
  assert.equal(state.featureLoading.value, false)
  assert.equal(state.photoOpen.value, false)
})

test('local wall shares the visitor mood gate, never writes or passes its text, and is cleared on hide', async () => {
  const { state, writes, document, advance } = view()
  state.ready.value = true
  state.settledInside.value = true
  const calls = []
  state.scene = { stopMoving() {}, pointerCancel() {}, reactToVisitor: mood => { calls.push(mood); return true } }
  await state.openFeature('wall')
  assert.equal(state.wallOpen.value, true)
  assert.equal(state.reactFromWall('calm'), 'accepted')
  assert.equal(state.reactFromWall('curious'), 'cooldown')
  await state.closeFeature()
  state.openVisitorNote()
  assert.equal(state.reactToVisitor('affectionate'), 'cooldown')
  advance(5000)
  assert.equal(state.reactToVisitor('affectionate'), 'accepted')
  assert.deepEqual(calls, ['calm', 'affectionate'])
  assert.deepEqual(writes, [])
  await state.closeVisitorNote()
  await state.openFeature('wall')
  document.hidden = true
  state.visibilityChanged()
  assert.equal(state.wallOpen.value, false)
  assert.equal(state.reactFromWall('calm'), 'unavailable')
})

test('closing photo mode preserves a previously stopped scene and diary refresh never persists', async () => {
  const { state, writes, loads } = view()
  state.ready.value = true
  state.settledInside.value = true
  state.scene = { stopMoving() {}, pointerCancel() {}, isRunning: () => false, stop() {}, start: () => assert.fail('must stay stopped') }
  await state.openFeature('photo')
  await state.closeFeature()
  state.toggleDiary()
  assert.equal(state.diaryOpen.value, true)
  state.toggleDiary()
  assert.equal(state.diaryOpen.value, false)
  assert.deepEqual(writes, [])
  assert.ok(!loads.includes('@/components/NestVisitorWall.vue'))
})


test('game intent load pauses scene, blocks movement and awards only completed visible memory wins', async () => {
  const { state, loads, writes, down, moves, document } = view({ storageFails: true })
  const calls = []
  state.ready.value = true; state.settledInside.value = true
  state.scene = { stopMoving() {}, pointerCancel() {}, isRunning: () => true,
    stop: () => calls.push('stop'), start: () => calls.push('start') }
  state.completeGame('memory', 4)
  assert.equal(writes.length, 0)
  assert.ok(!loads.includes('@/components/NestCatGames.vue'))
  await state.openFeature('game')
  assert.equal(state.gameOpen.value, true)
  assert.equal(state.audioPaused.value, true)
  state.onKey({ target: null, key: 'w', code: 'KeyW' }); down(1, 52, 20)
  await state.openFeature('photo'); state.openVisitorNote()
  assert.deepEqual(moves, []); assert.equal(state.photoOpen.value, false); assert.equal(state.visitorOpen.value, false)
  state.completeGame('other', 4); assert.equal(writes.length, 0)
  state.completeGame('memory', 4); state.completeGame('memory', 4)
  assert.equal(writes.length, 2); assert.equal(state.achievements.value.memoryWon, true)
  assert.equal(state.achievementsStored.value, false)
  document.hidden = true; state.visibilityChanged()
  assert.equal(state.gameOpen.value, false); assert.deepEqual(calls, ['stop', 'start'])
  state.completeGame('memory', 4); assert.equal(writes.length, 2)
})

test('achievements use fresh deduped interactions, preserve progress after write failure and reset explicitly', () => {
  const { state, writes } = view({ storageFails: true })
  state.recordInteraction({ kind: 'cat', revision: 1 })
  state.recordInteraction({ kind: 'cat', revision: 1 })
  state.recordInteraction({ kind: 'cat', revision: 2 })
  assert.deepEqual([...state.achievements.value.interactions], ['cat'])
  assert.equal(writes.filter(([key]) => key === achievements.VISITOR_ACHIEVEMENTS_KEY).length, 1)
  assert.equal(state.achievementsStored.value, false)
  state.resetAchievements(); assert.equal(state.achievements.value.interactions.length, 1)
  state.actionsOpen.value = true; state.resetAchievements()
  assert.equal(state.achievements.value.interactions.length, 0)
  state.recordInteraction({ kind: 'cat', revision: 2 })
  assert.equal(state.achievements.value.interactions.length, 0, 'reset must not replay the last scene revision')
})

test('photo achievement waits for nonempty capture and rejects stale close, replacement, empty and failed results', async () => {
  const { state, writes } = view()
  let finish
  const capture = () => new Promise(resolve => { finish = resolve })
  state.ready.value = true; state.settledInside.value = true
  state.scene = { stopMoving() {}, pointerCancel() {}, isRunning: () => false, stop() {}, capturePhoto: capture }
  await state.openFeature('photo')
  const stale = state.capturePhoto(); await state.closeFeature(); finish(new Blob(['old']))
  await stale; assert.equal(writes.length, 0)
  await state.openFeature('photo')
  const empty = state.capturePhoto(); finish(new Blob()); await empty
  assert.equal(writes.length, 0)
  state.scene.capturePhoto = async () => { throw new Error('encode failed') }
  await assert.rejects(state.capturePhoto(), /encode failed/); assert.equal(writes.length, 0)
  state.scene.capturePhoto = capture
  const valid = state.capturePhoto(); finish(new Blob(['png'], { type: 'image/png' })); await valid
  assert.equal(state.achievements.value.photoCaptured, true); assert.equal(writes.length, 1)
  const replaced = state.capturePhoto(); state.scene = { capturePhoto: capture }; finish(new Blob(['old']))
  await replaced; assert.equal(writes.length, 1)
})

test('stale game close cannot restart a rebuilt scene and hidden pending game never opens', async () => {
  const { state, document } = view()
  state.ready.value = true; state.settledInside.value = true
  state.scene = { stopMoving() {}, pointerCancel() {}, isRunning: () => true, stop() {}, start() { assert.fail('old scene restart') } }
  await state.openFeature('game')
  const closing = state.closeFeature()
  state.scene = { stopMoving() {}, pointerCancel() {}, start() { assert.fail('replacement scene restart') } }
  await closing
  const opening = state.openFeature('game'); document.hidden = true; state.visibilityChanged(); await opening
  assert.equal(state.gameOpen.value, false)
})

test('visitor photo wall pauses scene, captures synchronously through the scene bridge, and clears on hide', async () => {
  const { state, loads, writes, document } = view()
  state.ready.value = true; state.settledInside.value = true
  const calls = []
  let finish
  state.scene = {
    stopMoving() {}, pointerCancel() {}, isRunning: () => true,
    stop: () => calls.push('stop'), start: () => calls.push('start'),
    capturePhoto: () => { calls.push('capture'); return new Promise(resolve => { finish = resolve }) },
  }
  assert.ok(!loads.includes('@/components/NestVisitorPhotos.vue'))
  await state.openFeature('photos')
  assert.equal(state.visitorPhotosOpen.value, true)
  assert.equal(state.audioPaused.value, true)
  assert.deepEqual(calls, ['stop'])
  const capture = state.captureVisitorPhoto()
  assert.deepEqual(calls, ['stop', 'capture'], 'scene capture starts before the first async continuation')
  finish(new Blob(['png bytes'], { type: 'image/png' }))
  await capture
  assert.equal(state.achievements.value.photoCaptured, true)
  assert.equal(writes.filter(([key]) => key === achievements.VISITOR_ACHIEVEMENTS_KEY).length, 1)
  assert.equal(state.inputOverlayBlocked.value, true)
  await state.closeFeature()
  assert.equal(state.visitorPhotosOpen.value, false)
  assert.deepEqual(calls, ['stop', 'capture', 'start'])

  await state.openFeature('photos')
  const stale = state.captureVisitorPhoto()
  await state.closeFeature()
  finish(new Blob(['late']))
  await stale
  assert.equal(writes.filter(([key]) => key === achievements.VISITOR_ACHIEVEMENTS_KEY).length, 1)

  await state.openFeature('photos')
  document.hidden = true
  state.visibilityChanged()
  assert.equal(state.visitorPhotosOpen.value, false)
  assert.deepEqual(calls.slice(-2), ['stop', 'start'])
})

test('menu-only callbacks keep their parent-open guard after shared availability cleanup', () => {
  const actions = [
    ['toggleGrowth', 'cushion'], ['selectCatOutfit', 'bow'], ['selectRoomFestival', 'winter'],
    ['setSeasonalRoomFestivals', true], ['selectFurniture', 'cozy'],
    ['toggleDiaryLane13'], ['toggleVisitorActivity'], ['toggleDecorationPlanner'], ['toggleDecoration', 'cushion'],
    ['setWeatherPreview', 'rain'], ['toggleWeatherLink'], ['toggleRoomLightDetail'],
    ['toggleLocalPanel', 'visitor-journey'], ['greetVisitor', 'calm'], ['greetFromGrowth'],
  ]
  for (const [method, ...args] of actions) {
    const { state, document, loads, writes } = view()
    const calls = []
    state.ready.value = true; state.settledInside.value = true
    state.scene = Object.fromEntries(['setRoomGrowth', 'setCatOutfit', 'setRoomFestival', 'setSeasonalRoomFestivals',
      'setFurnitureLayout', 'setRoomWeatherPreview', 'setRoomWeatherLink', 'setRoomLightDetail', 'reactToVisitor']
      .map(name => [name, (...values) => { calls.push([name, ...values]); return true }]))
    const snapshot = () => JSON.stringify([state.roomGrowth.value, state.catOutfit.value, state.roomFestival.value,
      state.roomFestivalSeasonal.value, state.furnitureLayout.value, state.diaryLane13Open.value,
      state.diaryLane13Date.value, state.visitorActivityOpen.value, state.decorationPlannerOpen.value,
      state.weatherPreviewMode.value, state.weatherLinked.value, state.roomLightDetailEnabled.value, state.localPanel.value])
    for (const blocked of ['closed', 'hidden', 'overlay', 'unready', 'disposed']) {
      state.actionsOpen.value = blocked !== 'closed'
      document.hidden = blocked === 'hidden'
      state.photoOpen.value = blocked === 'overlay'
      state.ready.value = blocked !== 'unready'
      state.disposed = blocked === 'disposed'
      const before = snapshot(), dependencies = loads.length
      state[method](...args)
      assert.equal(snapshot(), before, `${method}: ${blocked} cannot mutate menu state`)
      assert.deepEqual(calls, [], `${method}: ${blocked} cannot invoke scene controls`)
      assert.deepEqual(writes, [], `${method}: ${blocked} cannot write preferences`)
      assert.equal(loads.length, dependencies, `${method}: ${blocked} cannot load a panel`)
      state.disposed = false; state.photoOpen.value = false; state.ready.value = true; document.hidden = false
    }
  }
})

test('outfit and festival choices are visit-local scene controls and survive scene recreation', async () => {
  const rebuilt = []
  const { state, writes } = view({ enhancedModule: { EnhancedNestScene: class {
    setCatOutfit(value) { rebuilt.push(['outfit', value]) }
    setRoomFestival(value) { rebuilt.push(['festival', value]) }
    setSeasonalRoomFestivals(value) { rebuilt.push(['seasonal', value]) }
    resize() {}
    start() {}
  } } })
  const calls = []
  state.ready.value = true; state.settledInside.value = true; state.actionsOpen.value = true
  state.scene = {
    setCatOutfit: value => calls.push(['outfit', value]),
    setRoomFestival: value => calls.push(['festival', value]),
    setSeasonalRoomFestivals: value => calls.push(['seasonal', value]),
  }
  state.selectCatOutfit('bow')
  state.selectRoomFestival('winter')
  assert.equal(state.catOutfit.value, 'bow')
  assert.equal(state.roomFestival.value, 'winter')
  assert.deepEqual(calls, [['outfit', 'bow'], ['festival', 'winter']])
  assert.deepEqual(writes, [], 'selections are visit-local and never persisted')
  state.scene = null
  state.canvasRef.value = {}
  await state.initialize()
  state.ready.value = true; state.settledInside.value = true; state.actionsOpen.value = true
  state.setSeasonalRoomFestivals(true)
  assert.deepEqual(rebuilt, [['outfit', 'bow'], ['festival', 'winter'], ['seasonal', true]])
  assert.equal(state.roomFestivalSeasonal.value, true)
  assert.deepEqual(calls, [['outfit', 'bow'], ['festival', 'winter']])
  assert.deepEqual(writes, [], 'automatic selection remains visit-local and never persists')
})


test('journey retains real scene completions across menu closure without replaying hidden facts', async () => {
  const { state, document, writes } = view()
  state.ready.value = true; state.settledInside.value = true
  state.recordInteraction({ kind: 'cat', revision: 1 })
  state.actionsOpen.value = true
  state.toggleLocalPanel('visitor-journey')
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual([...state.visitorJourney.value.categories], ['pet'])
  assert.ok(state.NestVisitorJourneyComponent.value)
  state.actionsOpen.value = false
  state.recordInteraction({ kind: 'feed', revision: 2 })
  state.actionsOpen.value = true
  state.toggleLocalPanel('visitor-journey')
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual([...state.visitorJourney.value.categories], ['pet', 'feed'])
  document.hidden = true
  state.pageHidden()
  state.recordInteraction({ kind: 'wand', revision: 3 })
  document.hidden = false
  state.recordInteraction({ kind: 'wand', revision: 3 })
  assert.equal(state.visitorJourney.value.categories.length, 0)
  state.recordInteraction({ kind: 'tea', revision: 4 })
  assert.deepEqual([...state.visitorJourney.value.objects], ['tea'])
  assert.ok(!writes.some(([key]) => /journey/.test(key)))
})

test('opening a journey synchronizes its session before lazy imports can race a genuine completion', async () => {
  const { state } = view()
  state.ready.value = true; state.settledInside.value = true
  state.actionsOpen.value = true
  state.toggleLocalPanel('visitor-journey')
  state.recordInteraction({ kind: 'cat', revision: 1 })
  assert.deepEqual([...state.visitorJourney.value.categories], ['pet'])
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual([...state.visitorJourney.value.categories], ['pet'])
  state.recordInteraction({ kind: 'cat', revision: 1 })
  assert.equal(state.visitorJourney.value.categories.length, 1)
})

test('journey component loading is the only lazy import and stale async sessions cannot publish a panel', async () => {
  for (const invalidate of [
    ({ state }) => { state.toggleLocalPanel('visitor-journey') },
    ({ state }) => { state.toggleLocalPanel('status') },
    ({ state }) => { state.actionsOpen.value = false },
    ({ state, document }) => { document.hidden = true; state.pageHidden() },
    ({ state }) => { state.sceneGeneration++ },
    ({ unmount }) => { unmount() },
  ]) {
    let resolveComponent
    const fixture = view({ journeyImport: new Promise(resolve => { resolveComponent = resolve }) })
    const { state, loads, writes } = fixture
    state.scene.dispose = () => {}
    state.ready.value = true; state.settledInside.value = true; state.actionsOpen.value = true
    state.toggleLocalPanel('visitor-journey')
    state.recordInteraction({ kind: 'cat', revision: 1 })
    const factWrites = structuredClone(writes)
    assert.equal(state.visitorJourneyOpen.value, false, 'not ready before its component loads')
    await Promise.resolve()
    invalidate(fixture)
    resolveComponent({ default: { name: 'StaleJourney' } })
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(state.NestVisitorJourneyComponent.value, null, 'expired component resolution cannot publish into the live session')
    assert.equal(state.visitorJourneyOpen.value, false)
    assert.equal(loads.filter(id => id === '@/nest/visitor-journey').length, 1, 'canonical facts module is only imported once statically')
    assert.equal(loads.filter(id => id === '@/components/NestVisitorJourney.vue').length, 1)
    assert.deepEqual(writes, factWrites, 'opening a viewer does not add persistence writes beyond genuine completion')
  }
})

test('a loaded journey reuses its component without a second module handle and gates fixed reactions until ready', async () => {
  let resolveComponent
  const { state, loads, MouseEvent, writes } = view({ journeyImport: new Promise(resolve => { resolveComponent = resolve }) })
  state.ready.value = true; state.settledInside.value = true; state.actionsOpen.value = true
  const reactions = []
  state.scene = { reactToVisitor: mood => { reactions.push(mood); return true }, stopMoving() {} }
  state.toggleLocalPanel('visitor-journey')
  state.recordInteraction({ kind: 'cat', revision: 1 })
  const factWrites = structuredClone(writes)
  const trusted = () => Object.assign(new MouseEvent(), { type: 'click', isTrusted: true })
  state.requestJourneyReaction(trusted(), 'curious', state.visitorJourney.value.sessionToken, state.sceneGeneration)
  assert.deepEqual(reactions, [], 'loading is not readiness')
  resolveComponent({ default: { name: 'ReadyJourney' } })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(state.visitorJourneyOpen.value, true)
  assert.deepEqual([...state.visitorJourney.value.categories], ['pet'])
  state.requestJourneyReaction(trusted(), 'calm', state.visitorJourney.value.sessionToken, state.sceneGeneration)
  assert.deepEqual(reactions, [], 'an unearned fixed mood remains ineligible')
  state.requestJourneyReaction(trusted(), 'curious', state.visitorJourney.value.sessionToken, state.sceneGeneration)
  assert.deepEqual(reactions, ['curious'])
  const oldToken = state.visitorJourney.value.sessionToken
  state.toggleLocalPanel('visitor-journey')
  state.requestJourneyReaction(trusted(), 'curious', oldToken, state.sceneGeneration)
  assert.deepEqual(reactions, ['curious'], 'closed sessions cannot request reactions')
  state.toggleLocalPanel('visitor-journey')
  assert.equal(state.visitorJourneyOpen.value, true)
  assert.equal(loads.filter(id => id === '@/components/NestVisitorJourney.vue').length, 1)
  assert.equal(loads.filter(id => id === '@/nest/visitor-journey').length, 1)
  assert.deepEqual(writes, factWrites, 'the route panel and fixed reaction do not add persistent writes')
})

test('challenge wins update only visit-local challenge best, not the original memory record or badge', async () => {
  const { state, writes } = view()
  state.ready.value = true; state.settledInside.value = true
  state.scene = { stopMoving() {}, pointerCancel() {}, isRunning: () => true, stop() {}, start() {} }
  await state.openFeature('game')
  state.completeGame('memory-challenge', 12)
  state.completeGame('memory-challenge', 9)
  state.completeGame('memory-challenge', 5)
  assert.equal(state.challengeBestMoves.value, 9)
  assert.equal(state.achievements.value.memoryWon, false)
  assert.equal(state.gameRecord.value.memoryBestMoves, null)
  assert.equal(state.leaderboard.value.entries.length, 0)
  assert.equal(writes.length, 0)
})

test('fresh completed interactions create only fixed bubble subtitles and winning rounds create session rankings', async () => {
  const { state, writes } = view()
  state.recordInteraction({ kind: 'cat', revision: 1 })
  state.recordInteraction({ kind: 'cat', revision: 1 })
  state.recordInteraction({ kind: 'feed', revision: 2 })
  state.recordInteraction({ kind: 'wand', revision: 3 })
  assert.deepEqual([...state.voiceBubbles.value].map(entry => entry.id), ['cat', 'feed', 'toy'])
  state.dismissBubble('feed')
  assert.deepEqual([...state.voiceBubbles.value].map(entry => entry.id), ['cat', 'toy'])
  state.advanceBubble()
  assert.deepEqual([...state.voiceBubbles.value].map(entry => entry.id), ['toy'])
  state.completeGame('memory', 4)
  assert.equal(state.leaderboard.value.entries.length, 0)
  state.ready.value = true; state.settledInside.value = true
  state.scene = { stopMoving() {}, pointerCancel() {}, isRunning: () => true, stop() {}, start() {} }
  await state.openFeature('game')
  assert.equal(state.gameOpen.value, true)
  state.completeGame('memory', 8)
  state.completeGame('memory', 4)
  state.completeGame('memory', NaN)
  assert.deepEqual(rankings.visitorLeaderboardScores(state.leaderboard.value).map(entry => entry.moves), [4, 8])
  assert.ok(!writes.some(([key]) => /leaderboard|bubble/.test(key)))
  state.gameOpen.value = false
  state.actionsOpen.value = true
  state.clearLeaderboard()
  assert.equal(state.leaderboard.value.entries.length, 0)
})
