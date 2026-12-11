import assert from 'node:assert/strict'
import { test } from 'node:test'
import { installDomStub } from './helpers/dom-stub.mjs'

const restore = installDomStub()
const { NestScene } = await import('../src/nest/scene.ts')
process.on('exit', restore)

function sceneFixture(reducedMotion) {
  const scene = Object.create(NestScene.prototype)
  Object.assign(scene, {
    view: 'inside', mode: 'walk', phase: 'inside', spot: 'entry',
    reducedMotion, transition: null, queuedSpot: null, pendingInteraction: null,
    gardenLightsOn: false, activity: { chime: 0, swing: 0, tree: 0, birdbath: 0 },
    walk: { stop() {} }, controls: { enabled: true },
    clearHover() {}, emitState() {}, requestRender() {},
    applyView(view, mode, spot) { Object.assign(this, { view, mode, spot }) },
  })
  return scene
}

test('reduced-motion outdoor interactions execute after leaving the room synchronously', () => {
  for (const [kind, spot, feedback] of [
    ['gardenLight', 'garden', '庭院的灯亮了'],
    ['chime', 'garden', '风铃轻轻摇了摇'],
    ['tree', 'garden', '树叶沙沙作响'],
    ['birdbath', 'garden', '小鸟扑棱着翅膀来喝水'],
    ['swing', 'swing', '在秋千上轻轻摇晃'],
    ['bench', 'bench', undefined],
  ]) {
    const scene = sceneFixture(true)
    scene.activate(kind)
    assert.equal(scene.view, 'far', `${kind}: leave the room`)
    assert.equal(scene.spot, spot, `${kind}: reach the selected outdoor station`)
    assert.equal(scene.transition, null, `${kind}: reduced motion has no deferred transition`)
    assert.equal(scene.pendingInteraction, null, `${kind}: the interaction must not remain deferred`)
    if (feedback) assert.equal(scene.feedback, feedback, `${kind}: execute the selected interaction`)
    if (kind === 'gardenLight') assert.equal(scene.gardenLightsOn, true)
  }
})

test('animated outdoor interactions still wait for the camera transition and execute once', () => {
  const scene = sceneFixture(false)
  scene.activate('gardenLight')
  assert.equal(scene.gardenLightsOn, false)
  assert.equal(scene.pendingInteraction, 'gardenLight')
  const { target, mode, spot } = scene.transition
  scene.applyView(target, mode, spot)
  scene.phase = target
  scene.transition = null
  scene.finishTransition()
  assert.equal(scene.gardenLightsOn, true)
  assert.equal(scene.pendingInteraction, null)
  scene.finishTransition()
  assert.equal(scene.gardenLightsOn, true, 'The transition must not replay the action')
})
