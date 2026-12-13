import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { buildCat } from '../src/nest/build-cat.ts'
import { sampleCatSeasonalActivity } from '../src/nest/cat-seasonal-activity.ts'
import { installDomStub } from './helpers/dom-stub.mjs'

const restore = installDomStub()
process.on('exit', restore)

// Replace only the WebGL renderer. Both constructors, the base frame, the
// registered enhancement callback, navigation, reactions and the real rig run.
const threeUrl = import.meta.resolve('three')
const rendererFacade = `data:text/javascript,${encodeURIComponent(`
  export * from ${JSON.stringify(threeUrl)};
  export class WebGLRenderer {
    constructor({ canvas }) {
      this.domElement = canvas;
      this.shadowMap = {};
      this.capabilities = { maxTextureSize: 4096, getMaxAnisotropy: () => 4 };
    }
    setClearColor() {}
    render(scene) { scene.updateMatrixWorld(true); this.domElement.onRender(); }
    dispose() {}
  }
`)}`
const tag = '?seasonal-scene-integration'
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier === './scene.ts' && context.parentURL?.endsWith(`enhanced-scene.ts${tag}`)) {
    return next(`${specifier}${tag}`, context)
  }
  if (specifier === 'three' && context.parentURL?.endsWith(`/scene.ts${tag}`)) {
    return { url: rendererFacade, shortCircuit: true }
  }
  return next(specifier, context)
} })
const { EnhancedNestScene } = await import('../src/nest/enhanced-scene.ts?seasonal-scene-integration')
  .finally(() => hooks.deregister())

const RealDate = Date
const localDate = (month = 2, hour = 17, minute = 0) => new RealDate(2026, month, 1, hour, minute)
const noop = () => {}

function readPose(room) {
  return {
    head: room.catHead.rotation.z,
    tail: room.catTail.rotation.y,
    ears: room.catEars.map(ear => ear.rotation.z),
    other: {
      root: [...room.cat.position, ...room.cat.quaternion, ...room.cat.scale],
      head: [...room.catHead.position, room.catHead.rotation.x, room.catHead.rotation.y],
      tail: [room.catTail.rotation.x, room.catTail.rotation.z],
      ears: room.catEars.map(ear => [ear.rotation.x, ear.rotation.y]),
      lids: room.catHead.userData.expression.lids.map(lid => lid.visible),
      eyes: room.catEyes.map(eye => eye.scale.y),
      paws: [...room.catPaw.rotation],
    },
  }
}

function fixture(t, cores = 8) {
  const cleanups = []
  const replace = (object, key, value) => {
    const before = Object.getOwnPropertyDescriptor(object, key)
    Object.defineProperty(object, key, { value, writable: true, configurable: true })
    cleanups.push(() => before ? Object.defineProperty(object, key, before) : delete object[key])
  }
  let enhanced
  t.after(() => {
    try { enhanced?.dispose() }
    finally { cleanups.reverse().forEach(cleanup => cleanup()) }
  })
  let date = localDate()
  replace(globalThis, 'Date', class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [date.getTime()])) }
  })
  const preference = { matches: false, addEventListener: noop, removeEventListener: noop }
  replace(window, 'matchMedia', () => preference)
  replace(window, 'setTimeout', () => 1)
  replace(window, 'clearTimeout', noop)
  replace(document, 'addEventListener', noop)
  replace(document, 'removeEventListener', noop)
  replace(globalThis, 'requestAnimationFrame', () => 1)
  replace(globalThis, 'cancelAnimationFrame', noop)
  replace(navigator, 'hardwareConcurrency', cores)
  const createElement = document.createElement
  replace(document, 'createElement', function (name) {
    const node = createElement.call(this, name)
    if (name !== 'canvas') return node
    const getContext = node.getContext.bind(node)
    node.getContext = type => type === 'webgl2' ? {
      MAX_TEXTURE_SIZE: 1, getParameter: () => 4096, getExtension: () => null, drawArraysInstanced: noop,
    } : getContext(type)
    return node
  })
  let rendered, renderCount = 0
  const canvas = {
    style: {}, ownerDocument: document, clientWidth: 800, clientHeight: 600,
    addEventListener: noop, removeEventListener: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    onRender() { rendered = readPose(enhanced.getNestScene().getRoom()); renderCount++ },
  }
  enhanced = new EnhancedNestScene(canvas, false, buildCat)
  const scene = enhanced.getNestScene()
  let now = 1000
  const frame = (advance = 50) => {
    const count = renderCount
    scene.frame(now += advance)
    assert.equal(renderCount, count + 1, 'sample the rig handed to the renderer by the real frame')
    return rendered
  }
  enhanced.start()
  enhanced.inspectRoom()
  for (let frames = 0; !scene.canAnimateCat() && frames < 40; frames++) frame()
  assert.equal(scene.canAnimateCat(), true, 'finish the production room-entry transition')
  return {
    enhanced, scene, frame,
    sample: () => structuredClone(enhanced.catNavigation.getSample()),
    setDate(value) { date = value },
    forceSleep() {
      const nav = enhanced.catNavigation
      nav.update(20, { active: true, routine: { activity: 'sleep', behavior: 'sleep', hold: true } })
      enhanced.catNavigationSample = nav.getSample()
    },
    forceFeed() {
      const nav = enhanced.catNavigation
      nav.update(20, { active: true, routine: { activity: 'feed', behavior: 'idle', hold: true } })
      enhanced.catNavigationSample = nav.getSample()
    },
    setReduced(value) { preference.matches = value; scene.syncMotionPreference() },
    baseline() {
      // Turn off just seasonal eligibility, leaving that timestamp's base,
      // locomotion, routine, behavior and expression untouched.
      const nav = enhanced.catNavigation
      nav.isStationarySit = () => false
      try { return frame(0) }
      finally { delete nav.isStationarySit }
    },
  }
}

function assertOverlay(actual, base, sample = { headTilt: 0, tailSway: 0, earTilt: 0 }, label = '') {
  const near = (actual, expected, axis) => assert.ok(Math.abs(actual - expected) < 1e-12,
    `${label} ${axis}: ${actual} vs ${expected}`)
  near(actual.head, base.head + sample.headTilt, 'head roll')
  near(actual.tail, base.tail + sample.tailSway, 'tail yaw')
  assert.equal(actual.ears.length, 2)
  near(actual.ears[0], base.ears[0] + sample.earTilt, 'first ear roll')
  near(actual.ears[1], base.ears[1] - sample.earTilt, 'second ear roll')
  assert.deepEqual(actual.other, base.other, `${label}: unrelated rig channels are unchanged`)
}

function assertAwakeOverlay(f, date) {
  const actual = f.frame()
  assert.equal(f.scene.getFrameDate().getTime(), date.getTime())
  assert.equal(f.sample().pose, 'sit')
  assert.ok(['idle', 'lookAround'].includes(f.enhanced.getCatBehavior()))
  assertOverlay(actual, f.baseline(), sampleCatSeasonalActivity(date), 'awake sit')
  return actual
}

test('real rendered awake sit reads the same local frame month and offsets head, tail and both final expression ears', t => {
  const f = fixture(t)
  f.enhanced.setRoomTimeMode('night')
  for (const month of [2, 5, 8, 11]) {
    const date = localDate(month)
    f.setDate(date)
    const navBefore = f.sample()
    assertAwakeOverlay(f, date)
    const navAfter = f.sample()
    assert.deepEqual(navAfter.position, navBefore.position)
    assert.equal(navAfter.yaw, navBefore.yaw)
  }
})

test('seasonal offsets do not accumulate on identical frames and update cleanly when the month changes', t => {
  const f = fixture(t)
  const firstDate = localDate()
  const first = assertAwakeOverlay(f, firstDate)
  for (let i = 0; i < 120; i++) assert.deepEqual(f.frame(0), first, `same sample, frame ${i + 1}`)
  const nextDate = localDate(5)
  f.setDate(nextDate)
  const next = f.frame(0)
  assert.notDeepEqual(next, first)
  assertOverlay(next, f.baseline(), sampleCatSeasonalActivity(nextDate), 'next season without scene rebuild')
})

test('seasonal offsets never land on a real jump, grounded walk, or in-place navigation turn', t => {
  const f = fixture(t)
  assertAwakeOverlay(f, localDate())
  const checked = new Set()
  let prior = f.sample()
  for (let i = 0; i < 800 && checked.size < 3; i++) {
    const rendered = f.frame()
    const current = f.sample()
    const turning = current.pose === 'sit' && prior.pose === 'sit' && current.yaw !== prior.yaw
    const label = turning ? 'in-place turn' : current.pose
    if (turning) assert.deepEqual(current.position, prior.position)
    if (['jump', 'walk', 'in-place turn'].includes(label) && !checked.has(label)) {
      assertOverlay(rendered, f.baseline(), undefined, label)
      checked.add(label)
    }
    prior = current
  }
  assert.deepEqual([...checked].sort(), ['in-place turn', 'jump', 'walk'])
})

test('routine sleep, feeding and play keep their own poses, and an awake rest resumes seasonal posing', t => {
  const f = fixture(t)
  assertAwakeOverlay(f, localDate())
  for (const [hour, activity, pose, behavior] of [
    [11, 'sleep', 'lie', 'sleep'], [7, 'feed', 'sit', 'idle'], [8, undefined, 'sit', 'play'],
  ]) {
    f.setDate(localDate(2, hour, 0))
    const actual = f.frame()
    assert.equal(f.sample().pose, pose)
    assert.equal(f.sample().routineActivity, activity)
    assert.equal(f.enhanced.getCatBehavior(), behavior)
    assertOverlay(actual, f.baseline(), undefined, behavior)
    if (activity === 'sleep') assert.ok(actual.other.eyes.every(scale => scale <= 0.06))
    if (activity === 'feed') assert.ok(actual.other.head[3] >= 0.125)
  }
  f.setDate(localDate())
  for (let i = 0; i < 66; i++) f.frame()
  assertAwakeOverlay(f, localDate())
})

test('real pet and furniture interactions suppress seasonal offsets through their reaction, then release them', t => {
  const f = fixture(t)
  t.mock.method(Math, 'random', () => 0) // Real cat click chooses the calm/idle reaction.
  for (const [kind, behavior] of [['cat', 'groom'], ['tea', 'lookAround']]) {
    assertAwakeOverlay(f, localDate())
    f.enhanced.activate(kind)
    let actual = f.frame()
    assert.equal(f.enhanced.getCatBehavior(), behavior, `${kind} uses an otherwise eligible behavior`)
    assert.ok(f.enhanced.catReactionRemaining > 0, `${kind} started a real reaction`)
    assertOverlay(actual, f.baseline(), undefined, kind)
    for (let i = 0; i < 12; i++) actual = f.frame()
    assert.ok(f.enhanced.catReactionRemaining > 0)
    assertOverlay(actual, f.baseline(), undefined, `${kind} after the event was drained`)
    for (let i = 0; i < 42; i++) f.frame()
    assert.equal(f.enhanced.catReactionRemaining, 0)
    assertAwakeOverlay(f, localDate())
  }
})

test('reduced motion, animation off, and a real open book remove the seasonal layer on the next render', t => {
  const f = fixture(t)
  for (const [label, change] of [
    ['reduced motion', value => f.setReduced(value)],
    ['enhanced animation off', value => f.enhanced.applyConfig({ enhancedCatAnimation: !value })],
    ['low performance', value => { f.enhanced.presetName = value ? 'low' : 'high' }],
    ['reading', () => f.enhanced.activate('book')],
  ]) {
    assertAwakeOverlay(f, localDate())
    change(true)
    assertOverlay(f.frame(), f.baseline(), undefined, label)
    change(false)
    assertAwakeOverlay(f, localDate())
  }
})
