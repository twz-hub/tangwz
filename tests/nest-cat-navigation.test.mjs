import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { CatNavigationController, canAnimateCat } from '../src/nest/cat-navigation.ts'
import { buildCat } from '../src/nest/build-cat.ts'
import { applyCatLocomotion, applyCatMotion } from '../src/nest/cat-motion.ts'
import { TrackedResources } from '../src/nest/resource-manager.ts'
import { installDomStub } from './helpers/dom-stub.mjs'

const active = { active: true }
const copy = (sample) => structuredClone(sample)
function near(a, b, message, tolerance = 1e-8) {
  assert.ok(Math.abs(a - b) < tolerance, `${message}: ${a} vs ${b}`)
}

test('navigation uses only seeded elapsed dt and reuses its output', () => {
  const first = new CatNavigationController(42)
  const second = new CatNavigationController(42)
  const different = new CatNavigationController(43)
  const sample = first.getSample()
  let diverged = false
  for (let frame = 0; frame < 20000; frame++) {
    assert.equal(first.update(1 / 60, active), sample)
    assert.deepEqual(sample, second.update(1 / 60, active))
    if (JSON.stringify(sample) !== JSON.stringify(different.update(1 / 60, active))) diverged = true
    assert.ok(Object.values(sample.position).every(Number.isFinite))
    assert.ok(sample.position.x >= -0.56 && sample.position.x <= 1.45)
    assert.ok(sample.position.z >= 0.65 && sample.position.z <= 1.49)
    assert.ok(sample.position.y >= 0.012 && sample.position.y <= 1.03)
  }
  assert.ok(diverged, 'different seeds vary rest durations')
})

test('all scene gates and reactions freeze exact positions/poses even mid jump or stride', () => {
  for (const pose of ['sit', 'jump', 'walk', 'lie', 'stretch', 'window-look']) {
    const nav = new CatNavigationController(1)
    for (let frame = 0; frame < 10000 && nav.getSample().pose !== pose; frame++) nav.update(0.05, active)
    assert.equal(nav.getSample().pose, pose)
    nav.update(0.1, active)
    const expected = copy(nav.getSample())
    for (const options of [
      { active: false }, { active: true, reducedMotion: true },
      { active: true, lowPerformance: true }, { active: true, reaction: true },
    ]) {
      assert.equal(canAnimateCat(options), false)
      for (let frame = 0; frame < 200; frame++) assert.deepEqual(nav.update(0.2, options), expected)
    }
    for (const dt of [0, -1, NaN, Infinity, -Infinity]) assert.deepEqual(nav.update(dt, active), expected)
    assert.equal(canAnimateCat(active), true)
    assert.notDeepEqual(nav.update(0.1, active), expected, 'resume continues rather than restarting')
  }
})

test('reasonable dt partitions give the same route pose and large resume deltas are bounded', () => {
  const a = new CatNavigationController(5)
  const b = new CatNavigationController(5)
  for (let frame = 0; frame < 12000; frame++) a.update(1 / 60, active)
  for (let frame = 0; frame < 6000; frame++) b.update(1 / 30, active)
  const left = a.getSample(), right = b.getSample()
  assert.equal(left.pose, right.pose)
  for (const axis of ['x', 'y', 'z']) near(left.position[axis], right.position[axis], axis)
  near(left.yaw, right.yaw, 'yaw')
  near(left.gait, right.gait, 'gait')
  const huge = new CatNavigationController(2)
  const clamped = new CatNavigationController(2)
  assert.deepEqual(huge.update(Number.MAX_VALUE, active), clamped.update(0.25, active))
})

test('full cat mesh bounds clear real furniture and supports on outbound and reverse jumps', async () => {
  const restore = installDomStub()
  const { buildRoom } = await import('../src/nest/build-room.ts')
  const room = buildRoom(buildCat)
  const resources = new TrackedResources()
  resources.track(room.group)
  const rig = room.catRig ?? {
    torso: room.cat.getObjectByName('nest-cat-torso'),
    forelegs: ['nest-cat-resting-paw', 'nest-cat-paw'].map((name) => room.cat.getObjectByName(name)),
    hindlegs: ['nest-cat-hindleg--1', 'nest-cat-hindleg-1'].map((name) => room.cat.getObjectByName(name)),
  }
  const moving = { ...room, catRig: rig }
  const obstacles = []
  const meshes = []
  room.group.updateMatrixWorld(true)
  room.group.traverse((object) => {
    if (!object.isMesh) return
    if (object.userData.kind === 'cat') meshes.push(object)
    else if (object.userData.kind === 'sofa' || object.userData.kind === 'bed' ||
      object.parent?.name === 'nest-coffee-table' ||
      (object.parent === room.group && object.position.y === 0.025)) obstacles.push({ object, box: new THREE.Box3().setFromObject(object) })
  })
  const nav = new CatNavigationController(1)
  const local = new THREE.Vector3()
  const bounds = new THREE.Box3()
  const seen = new Set()
  let reversals = 0
  let previousZ = 1.49
  try {
    // Covers more than two complete seeded cycles, every turn, ascent and descent.
    for (let frame = 0; frame < 8000; frame++) {
      const sample = nav.update(1 / 60, active)
      seen.add(sample.pose)
      if (sample.pose === 'jump' && sample.position.z > previousZ + 1e-7) reversals++
      previousZ = sample.position.z
      local.set(sample.position.x, sample.position.y, sample.position.z)
      room.group.localToWorld(local)
      room.cat.parent.worldToLocal(local)
      room.cat.position.copy(local)
      room.cat.rotation.y = sample.yaw - room.sofa.rotation.y
      applyCatMotion(moving, frame / 60, 0, true)
      applyCatLocomotion(moving, sample)
      room.group.updateMatrixWorld(true)
      let low = Infinity
      for (const mesh of meshes) {
        bounds.setFromObject(mesh)
        low = Math.min(low, bounds.min.y)
        for (const { object, box } of obstacles) {
          const dx = Math.min(bounds.max.x, box.max.x) - Math.max(bounds.min.x, box.min.x)
          const dy = Math.min(bounds.max.y, box.max.y) - Math.max(bounds.min.y, box.min.y)
          const dz = Math.min(bounds.max.z, box.max.z) - Math.max(bounds.min.z, box.min.z)
          if (dx >= 0.001 && dy >= 0.001 && dz >= 0.001) {
            assert.fail(`${sample.pose} frame ${frame} ${mesh.name} at ${JSON.stringify(sample.position)} intersects ${object.name || object.id} bounds ${box.min.toArray()}/${box.max.toArray()}: ${dx}/${dy}/${dz}`)
          }
        }
      }
      assert.ok(low >= sample.position.y - 0.012, `${sample.pose} feet below root: ${low} < ${sample.position.y}`)
      assert.ok(low >= 0.011, 'no mesh penetrates room floor')
      assert.ok(sample.supportY <= low + 0.012, `receiver is below geometry: ${sample.supportY}/${low}`)
      assert.equal(room.cat.parent, room.sofa)
    }
    assert.equal(seen.size, 6)
    assert.ok(reversals > 50, 'reverse airborne translation was exercised')
  } finally {
    resources.dispose()
    restore()
  }
})
