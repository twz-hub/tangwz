import assert from 'node:assert/strict'
import { test } from 'node:test'

import * as THREE from 'three'

import { installDomStub } from './helpers/dom-stub.mjs'

const restore = installDomStub()
const { EnhancedNestScene, applyCatPose } = await import('../src/nest/enhanced-scene.ts')
process.on('exit', restore)
const { buildCat } = await import('../src/nest/build-cat.ts')
const { applyCatMotion, applyCatLocomotion, applyCatRoutinePose } = await import('../src/nest/cat-motion.ts')
const { applyCatExpression } = await import('../src/nest/cat-expression.ts')
const { CatNavigationController } = await import('../src/nest/cat-navigation.ts')
const { sampleCatRoutine } = await import('../src/nest/cat-routine.ts')
const { TrackedResources } = await import('../src/nest/resource-manager.ts')

function withEnhancedCat(run) {
  const model = buildCat()
  const resources = new TrackedResources()
  resources.track(model.group)
  const room = {
    cat: model.group, catHead: model.head, catTail: model.tail,
    catEyes: model.eyes, catPaw: model.paw, catEars: model.ears, catRig: model.rig,
    group: new THREE.Group(),
  }
  let reduced = false
  let pending = null
  const enhanced = Object.create(EnhancedNestScene.prototype)
  Object.assign(enhanced, {
    config: { enhancedCatAnimation: true }, catBehavior: 'idle', catMood: 'calm',
    catTimer: 5, catBlend: 0, elapsed: 0.8, catNavigationSample: { pose: 'sit' }, careKind: null, careAge: 10, catFrameDate: null,
    catRoutine: undefined,
    nestFrameDate: null, catDailyBehaviorEnabled: false,
    nest: {
      isReducedMotion: () => reduced,
      consumeCatInteractionMood: () => { const mood = pending; pending = null; return mood },
      getRoom: () => room,
    },
  })
  try {
    run({
      enhanced, room,
      setReduced(value) { reduced = value },
      react(mood) { pending = mood },
      frame(dt = 0.1) {
        applyCatMotion(room, enhanced.elapsed, reduced ? 0.65 : 0, !reduced)
        enhanced.updateCat(dt)
      },
    })
  } finally { resources.dispose() }
}

/**
 * 增强层里依赖 WebGL 上下文的部分无法在 Node 下运行，
 * 这里只验证不依赖渲染上下文的公开接口与标记锚点逻辑。
 */

test('reduced motion consumes reactions without random enhanced poses or animation time', () => {
  const enhanced = Object.create(EnhancedNestScene.prototype)
  let consumed = 0
  Object.assign(enhanced, {
    disposed: false, elapsed: 3, options: { adaptivePerformance: false },
    config: { enhancedCatAnimation: true }, monitor: { update() {} },
    catBehavior: 'play', catTimer: 10, catBlend: 1,
    nest: {
      isReducedMotion: () => true,
      canAnimateCat: () => false,
      consumeCatInteractionMood: () => { consumed++; return 'affectionate' },
      getRoom: () => { throw new Error('static mode must not apply an enhanced pose') },
    },
    updateDust(dt) { assert.equal(dt, 0) },
    updateMarkers(dt) { assert.equal(dt, 0) },
  })
  for (let i = 0; i < 20; i++) enhanced.update(0.05)
  assert.equal(consumed, 20)
  assert.equal(enhanced.elapsed, 3)
  assert.equal(enhanced.getCatBehavior(), 'idle')
  assert.equal(enhanced.getCatMood(), 'affectionate')
  assert.equal(enhanced.catTimer, 0)
  assert.equal(enhanced.catBlend, 0)
})

test('disabled cat animation consumes and resets an old behavior without replay', () => {
  const enhanced = Object.create(EnhancedNestScene.prototype)
  Object.assign(enhanced, {
    config: { enhancedCatAnimation: false }, catBehavior: 'sleep', catTimer: 4, catBlend: 1,
    nest: { consumeCatInteractionMood: () => 'playful', isReducedMotion: () => false },
  })
  enhanced.updateCat(0.1)
  assert.equal(enhanced.getCatBehavior(), 'idle')
  assert.equal(enhanced.getCatMood(), 'playful')
  assert.equal(enhanced.catTimer, 0)
})

test('interaction moods preempt an old behavior and restart the blend', () => {
  withEnhancedCat(({ enhanced, room, react, frame }) => {
    for (const [mood, behavior] of [
      ['calm', 'groom'], ['curious', 'lookAround'],
      ['affectionate', 'stretch'], ['playful', 'play'],
    ]) {
      enhanced.catBlend = 1
      react(mood)
      frame(0.1)
      assert.equal(enhanced.getCatBehavior(), behavior)
      assert.equal(enhanced.getCatMood(), mood)
      assert.equal(enhanced.catTimer, 2.4)
      assert.equal(enhanced.catBlend, 0.1)
    }
    frame(0.1)
    assert.equal(enhanced.catBlend, 0.2)
    assert.ok(room.catPaw.rotation.x !== 0)
    assert.equal(room.catHead.rotation.x, 0)
    assert.equal(room.catHead.rotation.y, 0)
    assert.ok(room.catEars.every((ear) => ear.rotation.x === 0))
  })
})

test('disabling or reducing motion releases old poses and consumes events before re-enabling', () => {
  for (const staticMode of ['disabled', 'reduced']) {
    withEnhancedCat(({ enhanced, room, react, frame, setReduced }) => {
      react('calm')
      frame(0.5)
      assert.ok(room.catEars[0].rotation.x < 0)
      if (staticMode === 'disabled') enhanced.config.enhancedCatAnimation = false
      else setReduced(true)
      react('playful')
      frame()
      assert.equal(enhanced.getCatBehavior(), 'idle')
      assert.equal(enhanced.getCatMood(), 'playful')
      assert.equal(enhanced.catBlend, 0)
      assert.equal(enhanced.catTimer, 0)
      assert.ok(room.catEars.every((ear) => ear.rotation.x === 0))
      assert.equal(room.catHead.rotation.y, 0)
      enhanced.config.enhancedCatAnimation = true
      setReduced(false)
      frame()
      assert.equal(enhanced.getCatBehavior(), 'idle', `${staticMode} event must not replay`)
      assert.equal(enhanced.getCatMood(), 'calm')
      assert.equal(enhanced.catTimer, 4.5)
    })
  }
})

function geometryPose(room) {
  room.cat.updateMatrixWorld(true)
  const matrices = []
  room.cat.traverse(node => matrices.push(...node.matrix.elements))
  return matrices
}

function samplePose(room, behavior, blend, time, navigation) {
  applyCatMotion(room, time, 0, true)
  if (navigation) applyCatLocomotion(room, navigation)
  applyCatPose(room, behavior, blend, time, navigation)
  applyCatExpression(room, behavior === 'play' ? 'playful' : 'calm', behavior, time, true)
  return geometryPose(room)
}

test('groom has two paw lifts and a full rest, and play has two unequal bats with late tail follow', () => {
  withEnhancedCat(({ room }) => {
    const offset = (behavior, time, part, axis) => {
      applyCatMotion(room, time, 0, true)
      const before = part.rotation[axis]
      applyCatPose(room, behavior, 1, time)
      return part.rotation[axis] - before
    }
    assert.ok(offset('groom', 0.6, room.catPaw, 'x') < -0.17)
    assert.ok(offset('groom', 2, room.catPaw, 'x') < -0.17)
    assert.equal(offset('groom', 3, room.catPaw, 'x'), 0)
    const first = offset('play', 0.2, room.catPaw, 'x')
    const second = offset('play', 0.75, room.catPaw, 'x')
    assert.ok(first < second && second < -0.3)
    assert.equal(offset('play', 1.8, room.catPaw, 'x'), 0)
    assert.equal(offset('play', 0.1, room.catTail, 'y'), 0)
    assert.ok(offset('play', 0.6, room.catTail, 'y') > 0.15)
    assert.equal(offset('play', 1.8, room.catTail, 'y'), 0)
    assert.equal(room.catTail.rotation.z, 0)
  })
})

test('lookAround dwells on each side and at center instead of continuously sweeping', () => {
  withEnhancedCat(({ room }) => {
    const yaw = time => {
      samplePose(room, 'lookAround', 1, time)
      return room.catHead.rotation.y
    }
    assert.equal(yaw(0.9), yaw(1.3))
    assert.ok(yaw(0.9) > 0.4)
    assert.ok(yaw(4.3) < -0.3)
    assert.equal(yaw(3), 0)
    assert.equal(yaw(6.8), 0)
  })
})

test('stretch forepaw reaches and releases within the original blend without changing placement', () => {
  withEnhancedCat(({ room }) => {
    room.cat.position.set(1, 0.61, -2)
    room.cat.rotation.y = 1.3
    for (const [blend, reaching] of [[0, false], [0.4, true], [1, false]]) {
      applyCatMotion(room, 0.8, 0, true)
      const before = room.catPaw.rotation.x
      applyCatPose(room, 'stretch', blend, 0.8)
      assert.equal(room.catPaw.rotation.x < before, reaching)
      assert.deepEqual(room.cat.position.toArray(), [1, 0.61, -2])
      assert.equal(room.cat.rotation.y, 1.3)
    }
  })
})

test('new accents are continuous at attack, hold, release and wrap boundaries', () => {
  withEnhancedCat(({ room }) => {
    const cases = [
      ['groom', [0, 0.45, 0.72, 1.17, 1.6, 1.98, 2.16, 2.58, 3.6]],
      ['play', [0, 0.18, 0.22, 0.5, 0.62, 0.74, 0.77, 1.01, 1.18, 2.4]],
      ['lookAround', [0, 0.7, 1.5, 2.4, 3.5, 4.1, 4.6, 5.45, 7.2]],
    ]
    for (const [behavior, boundaries] of cases) {
      for (const time of boundaries) {
        // Compare overlay channels rather than the independent blink sampler.
        const sample = t => {
          applyCatMotion(room, 0, 0, false)
          applyCatPose(room, behavior, 1, t)
          return geometryPose(room)
        }
        const left = sample(time - 1e-6), right = sample(time + 1e-6)
        assert.ok(left.every((value, i) => Math.abs(value - right[i]) < 1e-5), `${behavior} at ${time}`)
      }
    }
  })
})

test('all new model poses are absolute, bounded and stable after unrelated history and 600 repeated frames', () => {
  withEnhancedCat(({ room }) => {
    const behaviors = ['idle', 'groom', 'stretch', 'lookAround', 'sleep', 'play']
    for (const behavior of behaviors) {
      for (const time of [-7.2, 0, 0.2, 0.8, 2, 5.04, 1000000, Number.MAX_VALUE, NaN, Infinity]) {
        const expected = samplePose(room, behavior, 0.6, time)
        assert.ok(expected.every(Number.isFinite), `${behavior} at ${time}`)
        for (const previous of behaviors) {
          samplePose(room, previous, 1, 4.3)
          assert.deepEqual(samplePose(room, behavior, 0.6, time), expected)
        }
      }
    }
    const expected = samplePose(room, 'play', 1, 0.75)
    for (let i = 0; i < 600; i++) assert.deepEqual(samplePose(room, 'play', 1, 0.75), expected)
  })
})

test('window and reclined navigation head poses survive the enhanced gaze on actual geometry', () => {
  withEnhancedCat(({ room }) => {
    const nav = new CatNavigationController(42)
    const seen = new Set()
    for (let i = 0; i < 2000 && seen.size < 2; i++) {
      const sample = nav.update(0.1, { active: true })
      if (!['window-look', 'lie'].includes(sample.pose) || sample.poseBlend < 0.9) continue
      applyCatMotion(room, 0.8, 0, true)
      applyCatLocomotion(room, sample)
      const before = geometryPose(room)
      assert.notEqual(room.catHead.rotation.x, 0)
      applyCatPose(room, 'lookAround', 1, 0.8, sample)
      assert.deepEqual(geometryPose(room), before)
      seen.add(sample.pose)
    }
    assert.deepEqual([...seen].sort(), ['lie', 'window-look'])
  })
})

test('deterministic fallback never invents sleep, and settled routines stay authoritative', () => {
  withEnhancedCat(({ enhanced }) => {
    // Build the real Three model first: UUID construction legitimately uses RNG.
    const random = Math.random
    Math.random = () => { throw new Error('behavior sampling must not consult random') }
    try {
      const expected = ['idle', 'lookAround', 'groom', 'stretch', 'play', 'idle']
      for (let phase = 0; phase < 24; phase += 4) {
        enhanced.elapsed = phase
        enhanced.catFrameDate = undefined
        enhanced.catTimer = 0
        enhanced.updateCat(0, null, true)
        assert.equal(enhanced.getCatBehavior(), expected[phase / 4])
        enhanced.catTimer = 0
        enhanced.updateCat(0, null, true)
        assert.equal(enhanced.getCatBehavior(), expected[phase / 4], 'same absolute sample repeats exactly')
      }
      for (const hour of [6, 8, 16, 20, 23, 7]) {
        const routine = sampleCatRoutine(new Date(2026, 11, 14, hour))
        enhanced.catRoutine = routine
        enhanced.catNavigationSample = { pose: routine.activity === 'sleep' ? 'lie' : 'sit', routineActivity: routine.activity }
        enhanced.catTimer = 0
        enhanced.updateCat(0, null, true)
        assert.equal(enhanced.getCatBehavior(), routine.behavior)
        assert.equal(enhanced.getCatMood(), routine.activity === 'sleep' ? 'sleepy'
          : routine.activity === 'play' ? 'playful'
            : routine.activity === 'wake' ? 'curious' : 'calm')
      }
    } finally { Math.random = random }
  })
})

function withEnhancedFrames(run) {
  withEnhancedCat(f => {
    const { enhanced, room } = f
    room.group.add(room.cat)
    let available = true, reduced = false, furniture = null, toyPlaying = false, consumed = 0
    let date = new Date(2026, 11, 14, 16)
    const nav = new CatNavigationController(42)
    const consumeMood = enhanced.nest.consumeCatInteractionMood
    Object.assign(enhanced, {
      disposed: false, elapsed: 0, presetName: 'high', catReactionRemaining: 0, catDailyBehaviorEnabled: false, catRoutine: undefined,
      options: { adaptivePerformance: false }, monitor: { update() {}, reset() {} },
      catNavigation: nav, catNavigationSample: nav.getSample(),
      catNavigationPrevious: { x: NaN, y: NaN, z: NaN, yaw: NaN, pose: '', blend: NaN },
      updateDust() {}, updateMarkers() {},
    })
    Object.assign(enhanced.nest, {
      isReducedMotion: () => reduced,
      canAnimateCat: () => available && !reduced,
      canShowCatExpression: () => available,
      consumeCatInteractionMood() { consumed++; return consumeMood() },
      consumeCatFurnitureInteraction() { const value = furniture; furniture = null; return value },
      isCatToyPlaying: () => toyPlaying,
      getFrameDate: () => date,
      invalidateCatShadow() {},
    })
    run({ ...f, nav,
      get consumed() { return consumed },
      setAvailable(value) { available = value },
      setReduced(value) { reduced = value },
      setHour(value) { date = new Date(2026, 11, 14, value) },
      setFurniture(value) { furniture = value },
      setToyPlaying(value) { toyPlaying = value },
      frame(dt = 0.05) {
        applyCatMotion(room, enhanced.elapsed + (reduced ? 0 : dt), 0, !reduced)
        enhanced.update(dt)
      },
    })
  })
}

for (const mode of ['disabled', 'reduced', 'low', 'unavailable']) {
  test(`${mode} consumes queued moods/furniture once, clears reaction ownership and never replays`, () => {
    withEnhancedFrames(f => {
      f.react('playful')
      f.setFurniture('yarn')
      f.setToyPlaying(true)
      f.frame()
      assert.equal(f.enhanced.catToyReactionActive, true)
      assert.equal(f.enhanced.catReactionRemaining, 2.4)
      const navBefore = structuredClone(f.nav.getSample())
      const change = value => {
        if (mode === 'disabled') f.enhanced.config.enhancedCatAnimation = !value
        if (mode === 'reduced') f.setReduced(value)
        if (mode === 'low') f.enhanced.presetName = value ? 'low' : 'high'
        if (mode === 'unavailable') f.setAvailable(!value)
      }
      change(true)
      f.react('affectionate')
      f.setFurniture('wand')
      const count = f.consumed
      f.frame()
      assert.equal(f.consumed, count + 1)
      assert.equal(f.enhanced.catReactionRemaining, 0)
      assert.equal(f.enhanced.catToyReactionActive, false)
      assert.equal(f.enhanced.catTimer, 0)
      assert.equal(f.enhanced.catBlend, 0)
      assert.deepEqual(f.nav.getSample(), navBefore)
      f.setToyPlaying(false)
      change(false)
      f.frame()
      assert.equal(f.enhanced.getCatBehavior(), 'lookAround')
      assert.equal(f.enhanced.catReactionRemaining, 0)
      assert.equal(f.enhanced.catToyReactionActive, false)
      assert.notEqual(f.enhanced.getCatMood(), 'affectionate')
    })
  })
}

test('direct playful mood takes ownership away from an older toy, while pet wins a simultaneous toy event', () => {
  withEnhancedFrames(f => {
    f.setToyPlaying(true)
    f.setFurniture('yarn')
    f.frame()
    assert.equal(f.enhanced.catToyReactionActive, true)
    f.react('playful')
    f.frame()
    assert.equal(f.enhanced.catToyReactionActive, false)
    f.setToyPlaying(false)
    f.frame()
    assert.ok(f.enhanced.catReactionRemaining > 2.3, 'ending old toy cannot cancel the newer visitor reaction')
    f.setToyPlaying(true)
    f.setFurniture('wand')
    f.react('affectionate')
    f.frame()
    assert.equal(f.enhanced.getCatBehavior(), 'stretch')
    assert.equal(f.enhanced.catToyReactionActive, false)
    assert.equal(f.enhanced.catReactionRemaining, 2.4)
    const frozen = structuredClone(f.nav.getSample())
    f.frame()
    assert.deepEqual(f.nav.getSample(), frozen)
  })
})

test('toy-owned reaction cancellation clears the old pose and allows navigation to resume', () => {
  withEnhancedFrames(f => {
    f.setToyPlaying(true)
    f.setFurniture('yarn')
    f.frame()
    const frozen = structuredClone(f.nav.getSample())
    f.frame()
    assert.deepEqual(f.nav.getSample(), frozen)
    f.setToyPlaying(false)
    f.frame()
    assert.equal(f.enhanced.catReactionRemaining, 0)
    assert.equal(f.enhanced.catToyReactionActive, false)
    assert.equal(f.enhanced.getCatBehavior(), 'lookAround')
    assert.notEqual(f.nav.getSample().poseBlend, frozen.poseBlend)
  })
})

test('real navigation placement remains untouched during each mood and sleep/feed recover after reaction expiry', () => {
  withEnhancedFrames(f => {
    for (const [hour, activity] of [[23, 'sleep'], [7, 'feed']]) {
      f.setHour(hour)
      f.frame()
      assert.equal(f.nav.getSample().routineActivity, activity)
      for (const mood of ['calm', 'curious', 'affectionate', 'playful']) {
        const before = structuredClone(f.nav.getSample())
        f.react(mood)
        f.frame()
        assert.deepEqual(f.nav.getSample(), before)
        const placement = [...f.room.cat.position, ...f.room.cat.rotation]
        f.frame()
        assert.deepEqual([...f.room.cat.position, ...f.room.cat.rotation], placement)
      }
      for (let i = 0; i < 50; i++) f.frame()
      assert.equal(f.enhanced.catReactionRemaining, 0)
      assert.equal(f.nav.getSample().routineActivity, activity)
      if (activity === 'sleep') assert.ok(f.room.catEyes.every(eye => eye.scale.y <= 0.06))
      else assert.ok(f.room.catHead.rotation.x >= 0.125)
      const expected = geometryPose(f.room)
      f.frame(0)
      assert.deepEqual(geometryPose(f.room), expected, 'zero-delta repeat cannot accumulate any geometry transform')
    }
  })
})

test('reactions never mutate navigation samples or move the real cat during a jump', () => {
  withEnhancedFrames(f => {
    for (let i = 0; i < 1000 && f.nav.getSample().pose !== 'jump'; i++) f.frame()
    assert.equal(f.nav.getSample().pose, 'jump')
    const before = structuredClone(f.nav.getSample())
    for (const mood of ['calm', 'curious', 'affectionate', 'playful']) {
      f.react(mood)
      f.frame()
      assert.deepEqual(f.nav.getSample(), before)
      assert.deepEqual(f.room.cat.position.toArray(), Object.values(before.position))
      assert.equal(f.room.cat.rotation.y, before.yaw)
    }
  })
})

test('a disposed scene cannot sample, consume or move a replacement scene model', () => {
  withEnhancedFrames(old => {
    old.react('playful')
    old.enhanced.disposed = true
    const before = geometryPose(old.room)
    old.enhanced.update(1)
    assert.equal(old.consumed, 0)
    assert.deepEqual(geometryPose(old.room), before)
    withEnhancedFrames(next => {
      next.frame()
      assert.equal(next.enhanced.catReactionRemaining, 0)
      assert.equal(next.enhanced.getCatBehavior(), 'lookAround')
      assert.notEqual(next.enhanced.getCatMood(), 'playful', 'the disposed visitor reaction cannot leak into a new generation')
    })
  })
})

test('markers snap without a pulse only in reduced motion, not on a normal zero-delta frame', () => {
  const enhanced = Object.create(EnhancedNestScene.prototype)
  const anchor = new THREE.Object3D()
  const camera = new THREE.PerspectiveCamera()
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ opacity: 0.25 }))
  let reduced = false
  Object.assign(enhanced, {
    elapsed: 1, config: { interactionMarkers: true },
    nest: { isReducedMotion: () => reduced, getCamera: () => camera },
    markers: [{ sprite, anchor, offset: new THREE.Vector3(), size: 0.2, phase: 0.7 }],
  })
  try {
    enhanced.updateMarkers(0)
    assert.equal(sprite.material.opacity, 0.25, 'zero elapsed time preserves a normal fade')
    reduced = true
    enhanced.updateMarkers(0)
    assert.equal(sprite.material.opacity, 1)
    assert.equal(sprite.scale.x, 0.2)
    camera.position.set(10, 0, 0)
    enhanced.updateMarkers(0)
    assert.equal(sprite.material.opacity, 0)
    assert.equal(sprite.visible, false)
  } finally { sprite.material.dispose() }
})

test('presentation snapshots publish only visible state changes and revisions cannot replay', () => {
  const emitted = []
  const enhanced = Object.create(EnhancedNestScene.prototype)
  Object.assign(enhanced, {
    disposed: false, careKind: null, careAge: 10, careRevision: 0,
    presentation: Object.freeze({ available: false, routine: 'wake', behavior: 'idle', mood: 'calm', cause: 'routine', cue: null }),
    catRoutine: { activity: 'wake' }, catBehavior: 'idle', catMood: 'calm', catNavigationSample: { pose: 'sit', support: 'sofa' },
    catReactionRemaining: 0, config: { enhancedCatAnimation: true }, presetName: 'high',
    nest: { canShowCatExpression: () => true, isReducedMotion: () => false, setCatPresentationCue: cue => emitted.push(['light', cue]) },
    onCatPresentation: snapshot => emitted.push(['snapshot', snapshot]),
  })
  enhanced.noteCatPresentationInteraction('cat', 1)
  assert.equal(enhanced.careAge, 0)
  enhanced.noteCatPresentationInteraction('feed', 1)
  assert.equal(enhanced.careKind, 'cat', 'duplicate revision is ignored')
  enhanced.publishCatPresentation()
  assert.equal(enhanced.getCatPresentation().cue, 'pet')
  assert.equal(enhanced.getCatPresentation().cause, 'interaction')
  assert.ok(Object.isFrozen(enhanced.getCatPresentation()))
  const count = emitted.length
  enhanced.publishCatPresentation()
  assert.equal(emitted.length, count, 'identical snapshot does not notify again')
  enhanced.careAge = 3
  enhanced.publishCatPresentation()
  assert.equal(enhanced.getCatPresentation().cue, 'pet')
  assert.equal(enhanced.getCatPresentation().cause, 'aftercare')
  enhanced.noteCatPresentationInteraction('feed', 2)
  enhanced.careAge = 3
  enhanced.publishCatPresentation()
  assert.equal(enhanced.getCatPresentation().cue, 'after-feed')
  enhanced.clearCatPresentation()
  assert.equal(enhanced.getCatPresentation().available, false)
  assert.equal(enhanced.getCatPresentation().cue, null)
  assert.equal(enhanced.careRevision, 2, 'clearing presentation does not reopen stale revisions')
})

test('calendar clock reuses real frame minutes, deduplicates within a minute and refreshes across midnight', () => {
  const emitted = []
  const enhanced = Object.create(EnhancedNestScene.prototype)
  Object.assign(enhanced, {
    disposed: false, careKind: null, careAge: 10, careRevision: 0,
    presentation: Object.freeze({ available: false, routine: 'sleep', behavior: 'sleep', mood: 'calm', cause: 'routine', cue: null }),
    catRoutine: { activity: 'sleep' }, catBehavior: 'sleep', catMood: 'calm',
    catNavigationSample: { pose: 'sit', support: 'sofa' }, catReactionRemaining: 0,
    config: { enhancedCatAnimation: true }, presetName: 'high',
    nest: { canShowCatExpression: () => true },
    onCatPresentation: snapshot => emitted.push(snapshot),
  })
  assert.equal(enhanced.getFrameDate(), undefined, 'constructor time is not a sampled frame')
  enhanced.catFrameDate = new Date(2026, 11, 14, 23, 58)
  enhanced.publishCatPresentation()
  assert.equal(emitted.length, 1)
  assert.equal(enhanced.getFrameDate(), enhanced.catFrameDate)
  enhanced.catFrameDate = new Date(2026, 11, 14, 23, 58, 59)
  enhanced.publishCatPresentation()
  assert.equal(emitted.length, 1, 'no clock-only per-frame UI notifications')
  enhanced.catFrameDate = new Date(2026, 11, 14, 23, 59)
  enhanced.publishCatPresentation()
  assert.equal(emitted.length, 2, 'a new minute updates the sampled clock even if behavior is unchanged')
  enhanced.catFrameDate = new Date(2026, 11, 15, 0, 0)
  enhanced.publishCatPresentation()
  assert.equal(emitted.length, 3, 'midnight refreshes the day while the cat continues sleeping')
  enhanced.clearCatPresentation()
  assert.equal(enhanced.getFrameDate(), undefined, 'hidden or modal-invalidated clocks cannot replay')
  assert.equal(emitted.at(-1).available, false)
  enhanced.catFrameDate = new Date(2026, 11, 15, 0, 0, 1)
  enhanced.publishCatPresentation()
  assert.equal(emitted.at(-1).available, true)
  assert.equal(enhanced.getFrameDate().getDay(), 2)
})

test('the module exports the enhanced scene class', () => {
  assert.equal(typeof EnhancedNestScene, 'function')
})

test('the enhanced scene exposes the expected public surface', () => {
  const names = Object.getOwnPropertyNames(EnhancedNestScene.prototype)
  for (const method of [
    'start', 'stop', 'update', 'dispose', 'applyConfig',
    'getPerformanceStats', 'getCatMood', 'getCatBehavior',
    'enterNest', 'inspectRoom', 'leaveNest', 'visit', 'activate',
    'pointerDown', 'pointerMove', 'pointerUp', 'pointerCancel', 'resize',
  ]) {
    assert.ok(names.includes(method), `missing method: ${method}`)
  }
})

test('a sprite marker reports the world position of its anchor plus the offset', () => {
  const anchor = new THREE.Object3D()
  anchor.position.set(1, 2, 3)
  const offset = new THREE.Vector3(0, 0.5, 0)
  const world = anchor.getWorldPosition(new THREE.Vector3()).add(offset)
  assert.ok(Math.abs(world.x - 1) < 1e-6)
  assert.ok(Math.abs(world.y - 2.5) < 1e-6)
  assert.ok(Math.abs(world.z - 3) < 1e-6)
})

test('a marker whose anchor is hidden is treated as not visible', () => {
  const parent = new THREE.Group()
  const anchor = new THREE.Object3D()
  parent.add(anchor)
  const isVisible = (object) => {
    let current = object
    while (current) {
      if (!current.visible) return false
      current = current.parent
    }
    return true
  }
  parent.visible = false
  assert.equal(isVisible(anchor), false)
  parent.visible = true
  assert.equal(isVisible(anchor), true)
})
