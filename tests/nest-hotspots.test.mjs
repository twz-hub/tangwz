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
import * as visitor from '../src/nest/visitor-reaction.ts'
import * as growth from '../src/nest/room-growth.ts'
import * as accessibility from '../src/nest/accessibility-policy.ts'
import * as achievements from '../src/nest/visitor-achievements.ts'
import * as voiceBubbles from '../src/nest/voice-bubbles.ts'
import * as visitorLeaderboard from '../src/nest/visitor-leaderboard.ts'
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

function compile(path) {
  const { descriptor, errors } = parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
  assert.deepEqual(errors, [])
  const script = compileScript(descriptor, { id: path })
  const template = compileTemplate({ source: descriptor.template.content, filename: path, id: path,
    compilerOptions: { bindingMetadata: script.bindings, expressionPlugins: ['typescript'] } })
  assert.deepEqual(template.errors, [])
  const transpile = code => ts.transpileModule(code.replaceAll('import.meta.env.DEV', 'false'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  return { script: transpile(script.content), template: transpile(template.code) }
}
const hotspotCode = compile('../src/components/NestHotspots.vue')
const viewCode = compile('../src/components/NestExperience.vue')
// Keep lazy dependencies explicit: an unregistered future import must still fail.
const lazyViewComponents = [
  'NestHotspots', 'NestAudioControls', 'NestJournal', 'NestReadingBook', 'NestRecordBook', 'NestObjectAtlas',
  'NestCatDiary', 'NestPhotoMode', 'NestVisitorWall', 'NestVisitorPhotos', 'NestCatGames',
  'NestCatOutfits', 'NestRoomFestivals', 'NestAchievements', 'NestCatStatus',
  'NestVoiceBubbles', 'NestFurnitureEditor', 'NestVisitorLeaderboard', 'NestCatGrowth', 'NestCatCollection', 'NestVisitorBoard',
  'NestCatDiaryLane13', 'NestVisitorActivity', 'NestDecorationPlanner', 'NestWeatherPreview', 'NestCatInteractionCards', 'NestAchievementWall', 'NestYarnPush',
]

function fixture(t, code = hotspotCode, initial = {}) {
  const mounted = [], unmounted = [], emitted = [], listeners = new Map(), windowListeners = new Map(), timers = new Map()
  const eventTarget = entries => ({
    addEventListener(type, fn, capture = false) { entries.set(type, { fn, capture }) },
    removeEventListener(type, fn, capture = false) {
      const entry = entries.get(type)
      if (entry?.fn === fn && entry.capture === capture) entries.delete(type)
    },
  })
  const document = { hidden: false, ...eventTarget(listeners) }
  let time = 0, timerId = 0
  const imports = {
    ...Object.fromEntries(lazyViewComponents.map(name => [
      `@/components/${name}.vue`, { __esModule: true, default: { name } },
    ])),
    vue: { ...vue, onMounted: fn => mounted.push(fn), onBeforeUnmount: fn => unmounted.push(fn) },
    '@/components/NestStation.vue': {},
    '@/components/NestVisitorNote.vue': {},
    '@/components/NestVisitorGreetings.vue': {},
    '@/components/NestCatInteractionCards.vue': { __esModule: true, default: { name: 'NestCatInteractionCards' } },
    '@/components/NestDecorationShop.vue': {},
    '@/components/NestAchievementWall.vue': { __esModule: true, default: { name: 'NestAchievementWall' } },
    '@/nest/cat-status': catStatus,
    '@/components/NestRoomGrowth.vue': {},
    '@/nest/visitor-reaction': visitor,
    '@/nest/room-growth': growth,
    '@/nest/accessibility-policy': accessibility,
    '@/nest/visitor-achievements': achievements,
    '@/nest/voice-bubbles': voiceBubbles,
    '@/nest/visitor-leaderboard': visitorLeaderboard,
    '@/nest/cat-growth': { createCatGrowthVisit },
    '@/nest/cat-seasonal-activity': { sampleCatSeasonalActivity: () => ({ title: '', description: '', headTilt: 0, tailSway: 0, earTilt: 0 }) },
    '@/nest/visitor-greetings': { isVisitorGreetingMood: value => ['calm', 'curious', 'affectionate', 'playful'].includes(value) },
    '@/nest/cat-collection': catCollection,
    '@/nest/visitor-board': { createVisitorBoard },
    '@/nest/visitor-activity': visitorActivity,
    '@/nest/offline-weather-preview': weatherPreview,
    '@/nest/decoration-planner': planner,
    '@/nest/furniture-editor': furniture,
    '@/nest/room-ambience': { ROOM_AMBIENCES: [{ id: 'home', label: 'Home' }, { id: 'reading', label: 'Read' }, { id: 'cinema', label: 'Cinema' }] },
    '@/nest/room-ambience-favorites': ambienceFavorites,
    '@/nest/routine-reminder': routineReminder,
    '@/nest/room-ambience-rotation': ambienceRotation,
    '@/nest/cat-seasonal-activity': { sampleCatSeasonalActivity() {} },
    '@/nest/touch-controls': touchControls,
    '@/nest/visitor-journey': visitorJourney,
    '@/components/NestVisitorJourney.vue': { __esModule: true, default: { name: 'NestVisitorJourney' } },
    '@/composables/useProfileHome': { useProfileHome: () => ({ homePath: vue.ref('/') }) },
    '@/nest/bookshelf-catalog': { getShelfBook: () => null },
    '@/content/nest-objects': objects, '@/content/nest-station': station,
    '@/lib/nest-object-discoveries': discoveries,
    '@/utils': { safeStorage: { get: () => null, set: () => true } },
  }
  function load(source) {
    const module = { exports: {} }
    vm.runInNewContext(source, { module, exports: module.exports, console, document,
      Date: class extends Date { static now() { return time } },
      window: { matchMedia: () => ({ matches: true }), ...eventTarget(windowListeners) },
      setTimeout: (fn, delay) => { const id = ++timerId; timers.set(id, { fn, delay }); return id },
      clearTimeout: id => timers.delete(id),
      require: id => { assert.ok(id in imports, `Unexpected dependency ${id}`); return imports[id] },
    })
    return module.exports
  }
  if (code === viewCode) { imports.vue.onMounted = () => {}; imports.vue.onBeforeUnmount = () => {} }
  const props = vue.reactive({ enabled: true, sample: () => [], ...initial })
  const scope = vue.effectScope()
  const state = scope.run(() => load(code.script).default.setup(props, { expose() {}, emit: (...args) => emitted.push(args) }))
  let disposed = false
  function unmount() { if (disposed) return; disposed = true; unmounted.forEach(fn => fn()); scope.stop() }
  t.after(unmount)
  return { state, props, timers, emitted, document, listeners, windowListeners, unmount,
    dispatch(type, event = {}) { listeners.get(type)?.fn(event) },
    mount() { mounted.forEach(fn => fn()) },
    tick() { assert.equal(timers.size, 1); const [id, entry] = [...timers][0]; timers.delete(id); time += entry.delay; entry.fn(); return entry.delay },
    render() { return load(code.template).render({}, [], props, vue.proxyRefs(state), {}, {}) },
  }
}

function buttons(vnode) {
  if (!vnode || typeof vnode !== 'object') return []
  return [...(vnode.type === 'button' ? [vnode] : []), ...(Array.isArray(vnode.children) ? vnode.children.flatMap(buttons) : [])]
}
function pointer(overrides = {}) { return { pointerId: 1, isPrimary: true, button: 0, clientX: 100, clientY: 80, ...overrides } }

function hotspots(t, sample) {
  const result = fixture(t, hotspotCode, { sample })
  result.state.root.value = { clientWidth: 320, clientHeight: 220 }
  return result
}

test('actual component samples immediately, stays below 8Hz, pauses when disabled/hidden and cleans up', async t => {
  let calls = 0
  const f = hotspots(t, () => { calls++; return [{ kind: 'tea', label: '喝杯热茶', x: 110, y: 90 }] })
  f.mount()
  assert.equal(calls, 1); assert.equal(f.state.hotspots.value.length, 1)
  for (let i = 0; i < 7; i++) assert.ok(f.tick() >= 125)
  assert.equal(calls, 8)
  f.document.hidden = true; f.dispatch('visibilitychange')
  assert.equal(f.timers.size, 0); assert.equal(f.state.hotspots.value.length, 0)
  f.document.hidden = false; f.dispatch('visibilitychange')
  assert.equal(calls, 9); assert.equal(f.timers.size, 1)
  f.props.enabled = false; await vue.nextTick()
  assert.equal(f.timers.size, 0); assert.equal(f.state.hotspots.value.length, 0)
  f.props.enabled = true; await vue.nextTick()
  assert.equal(calls, 10)
  f.unmount(); assert.equal(f.timers.size, 0); assert.equal(f.listeners.size, 0)
})

test('rendered buttons use sample coordinates, edge-safe targets and visible labels without manufacturing books', t => {
  const f = hotspots(t, () => [
    { kind: 'tea', label: '喝杯热茶', x: 90, y: 80 },
    { kind: 'lamp', label: '落地灯', x: 317, y: 200 },
    { kind: 'tea', label: '重复', x: 200, y: 10 },
    { kind: 'bad', label: '不在画面', x: -1, y: 0 },
    { kind: 'nan', label: '无效', x: NaN, y: 10 },
  ])
  f.mount()
  const nodes = buttons(f.render())
  assert.deepEqual(nodes.map(node => node.props['data-hotspot']), ['tea', 'lamp'])
  assert.equal(nodes[0].props.style.left, '90px'); assert.equal(nodes[0].props['aria-label'], '喝杯热茶')
  assert.equal(nodes[1].props.style.left, '298px'); assert.equal(nodes[1].props.style.top, '198px')
  assert.ok(f.state.hotspots.value.every(item => item.labelSide))
  f.props.sample = () => []
  f.tick(); assert.equal(buttons(f.render()).length, 0)
})

function gesture(f, button = buttons(f.render())[0]) {
  const captured = new Set()
  let stopped = 0
  const target = {
    setPointerCapture: id => captured.add(id), hasPointerCapture: id => captured.has(id),
    releasePointerCapture(id) {
      captured.delete(id)
      button.props.onLostpointercapture({ pointerId: id, stopPropagation() {} })
    },
    getBoundingClientRect: () => ({ left: 78, top: 58, right: 122, bottom: 102 }),
  }
  const event = overrides => ({ stopPropagation() { stopped++ }, currentTarget: target, pointerType: 'touch', ...pointer(overrides) })
  const names = { pointerdown: 'onPointerdown', pointermove: 'onPointermove', pointerup: 'onPointerup', pointercancel: 'onPointercancel' }
  return {
    captured, target,
    get stopped() { return stopped },
    send(type, overrides, onButton = true) {
      const e = event(overrides)
      f.dispatch(type, e)
      if (onButton) button.props[names[type]]?.(e)
    },
    click(overrides = {}) { button.props.onClick({ detail: 1, pointerId: 1, pointerType: 'touch', stopPropagation() { stopped++ }, ...overrides }) },
  }
}

test('native button activation emits only on click, accepts keyboard/AT and consumes each completed pointer once', t => {
  const f = hotspots(t, () => [{ kind: 'cat', label: '摸摸猫', x: 100, y: 80 }])
  f.mount()
  const button = buttons(f.render())[0], g = gesture(f, button)
  g.send('pointerdown'); assert.equal(g.captured.has(1), true)
  g.send('pointerup'); assert.equal(g.captured.size, 0)
  assert.equal(f.emitted.length, 0)
  g.click()
  assert.deepEqual(f.emitted[0], ['activate', 'cat']); assert.equal(g.stopped, 3)
  g.click(); assert.equal(f.emitted.length, 1)
  assert.equal(f.state.activeKind.value, 'cat')
  for (let i = 0; i < 4; i++) f.tick()
  assert.equal(f.state.activeKind.value, null)
  // Vue's stop modifier must not prevent the button's native Enter/Space default.
  for (const key of ['Enter', ' ']) {
    let stopped = false, prevented = false
    button.props.onKeydown({ key, stopPropagation() { stopped = true }, preventDefault() { prevented = true } })
    assert.equal(stopped, true); assert.equal(prevented, false)
    g.click({ detail: 0, pointerId: -1, pointerType: '' })
  }
  assert.equal(f.emitted.length, 3)
  f.document.hidden = true
  g.click({ detail: 0, pointerId: -1, pointerType: '' })
  assert.equal(f.emitted.length, 3)
})

test('drag, cancellation, lost capture, outside release and unrelated click cannot activate', t => {
  const f = hotspots(t, () => [{ kind: 'cat', label: '摸摸猫', x: 100, y: 80 }])
  f.mount()
  const button = buttons(f.render())[0], g = gesture(f, button)
  const attempts = [
    () => { g.send('pointermove', { clientX: 120 }, false); g.send('pointermove', { clientX: 100 }, false); g.send('pointerup') },
    () => g.send('pointercancel', {}, false),
    () => { button.props.onLostpointercapture({ pointerId: 1, stopPropagation() {} }); g.send('pointerup') },
    () => g.send('pointerup', { clientX: 130 }, false),
    () => { g.send('pointerup'); g.click({ pointerId: 2 }) },
    () => { g.send('pointerup'); g.click({ detail: 0, pointerId: 2 }) },
  ]
  for (const attempt of attempts) {
    g.send('pointerdown'); attempt(); g.click()
    assert.equal(f.emitted.length, 0)
    // End any remaining physical pointer before trying a fresh gesture.
    g.send('pointercancel', {}, false)
  }
  g.send('pointerdown'); g.send('pointerup'); g.click()
  assert.equal(f.emitted.length, 1)
})

test('multiple touches anywhere invalidate a hotspot until all fingers have lifted', t => {
  const f = hotspots(t, () => [{ kind: 'cat', label: '摸摸猫', x: 100, y: 80 }])
  f.mount()
  const g = gesture(f)
  g.send('pointerdown')
  g.send('pointerdown', { pointerId: 2, isPrimary: false }, false)
  g.send('pointerup'); g.click(); assert.equal(f.emitted.length, 0)
  g.send('pointerup', { pointerId: 2, isPrimary: false }, false)
  // A canvas/joystick finger already held must also block a new hotspot press.
  g.send('pointerdown', { pointerId: 2 }, false)
  g.send('pointerdown', { isPrimary: false }); g.send('pointerup'); g.click()
  assert.equal(f.emitted.length, 0)
  g.send('pointerup', { pointerId: 2 }, false)
  g.send('pointerdown'); g.send('pointerup'); g.click()
  assert.equal(f.emitted.length, 1)
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) assert.equal(f.listeners.get(type).capture, true)
})

test('disable, visibility loss, blur and unmount cancel pending gestures and release capture/listeners', t => {
  const f = hotspots(t, () => [{ kind: 'cat', label: '摸摸猫', x: 100, y: 80 }])
  f.mount()
  const g = gesture(f)
  g.send('pointerdown'); f.props.enabled = false
  assert.equal(g.captured.size, 0); assert.equal(f.state.hotspots.value.length, 0)
  f.props.enabled = true; g.send('pointerup'); g.click()
  assert.equal(f.emitted.length, 0)
  g.send('pointerdown'); f.document.hidden = true; f.dispatch('visibilitychange')
  assert.equal(g.captured.size, 0)
  f.document.hidden = false; f.dispatch('visibilitychange'); g.send('pointerup'); g.click()
  assert.equal(f.emitted.length, 0)
  g.send('pointerdown'); f.windowListeners.get('blur').fn(); g.send('pointerup'); g.click()
  assert.equal(f.emitted.length, 0)
  g.send('pointerdown'); f.unmount()
  assert.equal(g.captured.size, 0); assert.equal(f.listeners.size, 0); assert.equal(f.windowListeners.size, 0)
})

test('NestView gates hints around modals/transitions, uses the real scene sampler and activates without visiting', t => {
  const f = fixture(t, viewCode)
  const calls = []
  const sample = [{ kind: 'tea', label: '喝杯热茶', x: 100, y: 80 }]
  f.state.scene = { getNestScene: () => ({ getInteractionHotspots: () => sample }),
    stopMoving: () => calls.push('stop'), activate: kind => calls.push(kind), dispose() {} }
  assert.equal(f.state.sampleHotspots(), sample)
  assert.equal(f.state.hotspotsAvailable.value, false)
  f.state.ready.value = true; f.state.settledInside.value = true
  f.state.state.value.phase = 'inside'; f.state.hotspotsEnabled.value = true
  assert.equal(f.state.hotspotsVisible.value, true)
  f.state.activateHotspot('tea'); assert.deepEqual(calls, ['stop', 'tea'])
  f.state.activateHotspot('book'); assert.deepEqual(calls, ['stop', 'tea'])
  for (const field of ['atlasLoading', 'atlasOpen', 'stationOpen', 'shelfSwitching', 'error']) {
    f.state[field].value = true
    assert.equal(f.state.hotspotsAvailable.value, false, field)
    f.state.activateHotspot('lamp'); assert.equal(calls.length, 2)
    f.state[field].value = false
  }
  f.state.state.value.bookOpen = true; assert.equal(f.state.hotspotsVisible.value, false)
  f.state.activateHotspot('tea'); assert.equal(calls.length, 2)
  f.state.state.value.bookOpen = false
  for (const phase of ['entering', 'leaving']) {
    f.state.state.value.phase = phase; assert.equal(f.state.hotspotsVisible.value, false)
    f.state.activateHotspot('tea'); assert.equal(calls.length, 2)
  }
  f.state.state.value.phase = 'inside'
  f.state.settledInside.value = false; assert.equal(f.state.hotspotsVisible.value, false)
  f.state.settledInside.value = true
  f.state.dragging.value = true; assert.equal(f.state.hotspotsVisible.value, false)
  f.state.dragging.value = false
  f.state.actionsOpen.value = true; assert.equal(f.state.hotspotsVisible.value, false)
  f.state.actionsOpen.value = false
  f.state.hotspotsEnabled.value = false; assert.equal(f.state.hotspotsVisible.value, false)
  // Avoid invoking the unrelated page-unmount browser/scene lifecycle in this setup-only fixture.
  f.state.scene = null
})

test('NestView async component loaders resolve only explicitly registered fixture dependencies', async t => {
  const f = fixture(t, viewCode)
  const loaders = Object.entries(f.state).filter(([, component]) => component?.__asyncLoader)
  assert.ok(loaders.length > 0)
  for (const [name, component] of loaders) {
    assert.ok(lazyViewComponents.includes(name), `Unregistered lazy component ${name}`)
    assert.equal((await component.__asyncLoader()).name, name)
  }
  for (const name of ['NestCatOutfits', 'NestRoomFestivals', 'NestCatDiaryLane13', 'NestDecorationPlanner', 'NestRecordBook']) {
    assert.ok(loaders.some(([binding]) => binding === name), `${name} must stay lazy`)
  }
})

test('visitor photo overlay loading/open state blocks hotspots and competing overlays until close', async t => {
  const f = fixture(t, viewCode), calls = []
  f.state.scene = {
    stopMoving() {}, pointerCancel() {}, isRunning: () => true,
    stop: () => calls.push('stop'), start: () => calls.push('start'),
    activate: kind => calls.push(kind),
  }
  f.state.ready.value = true; f.state.settledInside.value = true
  f.state.state.value.phase = 'inside'; f.state.hotspotsEnabled.value = true
  assert.equal(f.state.hotspotsVisible.value, true)
  const pending = f.state.openFeature('photos')
  assert.equal(f.state.featureLoading.value, true)
  assert.equal(f.state.hotspotsAvailable.value, false)
  f.state.activateHotspot('cat'); assert.deepEqual(calls, [])
  await pending
  assert.equal(f.state.featureError.value, '')
  assert.equal(f.state.NestVisitorPhotos.value.name, 'NestVisitorPhotos')
  assert.equal(f.state.visitorPhotosOpen.value, true)
  assert.equal(f.state.featureLoading.value, false)
  assert.equal(f.state.hotspotsVisible.value, false)
  assert.equal(f.state.audioPaused.value, true)
  f.state.activateHotspot('cat')
  f.state.openJournal(); f.state.openStation(); f.state.openVisitorNote()
  await f.state.openAtlas(); await f.state.openFeature('game')
  for (const field of ['photoOpen', 'wallOpen', 'gameOpen', 'stationOpen', 'visitorOpen', 'atlasOpen', 'atlasLoading']) {
    assert.equal(f.state[field].value, false, field)
  }
  assert.equal(f.state.state.value.bookOpen, false)
  assert.deepEqual(calls, ['stop'])
  await f.state.closeFeature()
  assert.equal(f.state.visitorPhotosOpen.value, false)
  assert.equal(f.state.hotspotsVisible.value, true)
  assert.equal(f.state.audioPaused.value, false)
  f.state.activateHotspot('cat')
  assert.deepEqual(calls, ['stop', 'start', 'cat'])
  f.state.scene = null
})

test('NestView keeps hints disabled for every canvas finger and resets on cancel, external release, blur and hide', t => {
  const f = fixture(t, viewCode)
  f.state.scene = { pointerDown() {}, pointerUp() {}, pointerCancel() {}, stopMoving() {} }
  f.state.ready.value = true; f.state.settledInside.value = true
  f.state.state.value.phase = 'inside'; f.state.hotspotsEnabled.value = true
  f.state.onDown(pointer())
  f.state.onDown(pointer({ pointerId: 2, isPrimary: false }))
  assert.equal(f.state.hotspotsVisible.value, false)
  f.state.onUp(pointer({ pointerId: 2, isPrimary: false }))
  assert.equal(f.state.dragging.value, true)
  assert.equal(f.state.hotspotsVisible.value, false)
  f.state.endCanvasPointer(pointer({ pointerId: 99 }))
  assert.equal(f.state.dragging.value, true)
  f.state.endCanvasPointer(pointer())
  assert.equal(f.state.hotspotsVisible.value, true)
  f.state.onDown(pointer()); f.state.cancelPointer(pointer())
  assert.equal(f.state.hotspotsVisible.value, true)
  f.state.onDown(pointer()); f.state.pauseInput()
  assert.equal(f.state.hotspotsVisible.value, true)
  f.state.onDown(pointer()); f.document.hidden = true; f.state.visibilityChanged()
  assert.equal(f.state.dragging.value, false)
  assert.equal(f.state.canvasPointers.size, 0)
  f.state.scene = null
})

test('feedback does not animate target positions and reduced motion removes mark transitions', () => {
  const { descriptor } = parse(readFileSync(new URL('../src/components/NestHotspots.vue', import.meta.url), 'utf8'))
  const css = descriptor.styles.map(style => style.content).join('\n')
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*\.hotspot-mark\s*\{\s*transition:\s*none/)
  assert.match(css, /\.hotspot-mark\s*\{[^}]*transition:\s*background\s*\.15s,\s*box-shadow\s*\.15s/)
  assert.doesNotMatch(css, /animation\s*:|transition:\s*(?:all|transform|left|top)/)
})

test('crowded targets retain accessible names without overlapping labels', t => {
  const f = hotspots(t, () => [
    { kind: 'cat', label: '摸摸猫', x: 110, y: 90 },
    { kind: 'tea', label: '喝杯热茶', x: 155, y: 90 },
    { kind: 'lamp', label: '落地灯', x: 200, y: 90 },
  ])
  f.mount()
  assert.equal(f.state.hotspots.value.find(item => item.kind === 'tea').labelSide, null)
  assert.equal(buttons(f.render())[1].props['aria-label'], '喝杯热茶')
})
