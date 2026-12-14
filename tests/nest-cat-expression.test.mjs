import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { buildCat, CAT_MODEL_BUDGET } from '../src/nest/build-cat.ts'
import { applyCatMotion, applyCatLocomotion } from '../src/nest/cat-motion.ts'
import { applyCatExpression } from '../src/nest/cat-expression.ts'
import { TrackedResources } from '../src/nest/resource-manager.ts'

function withCat(run) {
  const cat = buildCat()
  const resources = new TrackedResources()
  resources.track(cat.group)
  const room = { cat: cat.group, catHead: cat.head, catTail: cat.tail, catEyes: cat.eyes,
    catPaw: cat.paw, catEars: cat.ears, catRig: cat.rig }
  try { run(cat, room) } finally { resources.dispose() }
}
function snapshot(cat) {
  return [...cat.expression.eyes.flatMap(eye => [...eye.scale.toArray(), eye.rotation.z]),
    ...cat.expression.lids.map(lid => lid.visible), cat.expression.mouth.visible,
    ...cat.expression.mouth.scale.toArray(), ...cat.expression.smiles.map(smile => smile.visible),
    ...cat.ears.flatMap(ear => [ear.rotation.x, ear.rotation.z])]
}
const moods = ['calm', 'playful', 'sleepy', 'curious', 'affectionate']
const behaviors = ['idle', 'groom', 'stretch', 'lookAround', 'sleep', 'play']

test('expression rig is available through existing head metadata with independent eye-child pivots', () => {
  withCat((cat) => {
    assert.equal(cat.head.userData.expression, cat.expression)
    assert.equal(cat.expression.eyes.length, 2)
    assert.equal(cat.expression.lids.length, 2)
    cat.expression.eyes.forEach((eye, index) => assert.equal(eye.parent, cat.eyes[index]))
    assert.equal(cat.expression.mouth.parent, cat.head)
    assert.ok(cat.expression.yawn.isMesh)
    assert.equal(cat.expression.mouth.visible, false)
    assert.ok(cat.expression.smiles.every(smile => smile.visible))
    for (const name of ['Maimai_ChestPatch', 'Maimai_BackPatch', 'Maimai_CheekStripe_-1', 'Maimai_CheekStripe_1']) {
      const mesh = cat.group.getObjectByName(name)
      assert.ok(mesh?.isMesh, name)
      assert.equal(mesh.material.transparent, false)
      assert.equal(mesh.material.map, null)
    }
    cat.group.traverse(part => {
      assert.equal(part.userData.kind, 'cat')
      assert.equal(part.userData.dynamic, true)
      assert.equal(part.userData.interactive, true)
    })
  })
})

test('all expression/mood transitions overwrite their channels without cumulative transforms', () => {
  withCat((cat, room) => {
    const expected = new Map()
    for (const mood of moods) for (const behavior of behaviors) {
      applyCatExpression(room, mood, behavior, 17.3, true)
      expected.set(`${mood}/${behavior}`, snapshot(cat))
    }
    for (let frame = 0; frame < 600; frame++) {
      const mood = moods[frame % moods.length]
      const behavior = behaviors[frame % behaviors.length]
      cat.expression.eyes.forEach(eye => { eye.scale.y = 20 })
      cat.expression.mouth.scale.set(8, 9, 10)
      cat.ears.forEach(ear => { ear.rotation.x = 3; ear.rotation.z = 4 })
      applyCatExpression(room, mood, behavior, 17.3, true)
      assert.deepEqual(snapshot(cat), expected.get(`${mood}/${behavior}`))
    }
  })
})

test('deterministic full blink and sleepy yawn reopen cleanly and visitor reactions suppress yawns', () => {
  withCat((cat, room) => {
    applyCatExpression(room, 'calm', 'idle', 5.04, true)
    assert.ok(cat.expression.eyes.every(eye => Math.abs(eye.scale.y) < 1e-12))
    assert.ok(cat.expression.lids.every(lid => lid.visible))
    applyCatExpression(room, 'calm', 'idle', 5.2, true)
    assert.ok(cat.expression.eyes.every(eye => eye.scale.y === 1))
    assert.ok(cat.expression.lids.every(lid => !lid.visible))
    applyCatExpression(room, 'sleepy', 'sleep', 17.3, true)
    assert.equal(cat.expression.mouth.visible, true)
    assert.equal(cat.expression.mouth.scale.y, 1)
    assert.ok(cat.expression.smiles.every(smile => !smile.visible))
    applyCatExpression(room, 'sleepy', 'sleep', 17.3, true, { reaction: true })
    assert.equal(cat.expression.mouth.visible, false)
    applyCatExpression(room, 'calm', 'idle', 17.3, true)
    assert.equal(cat.expression.mouth.visible, false)
    assert.ok(cat.expression.smiles.every(smile => smile.visible))
  })
})

test('curiosity and play animate eye direction while motion is enabled and freeze without drift', () => {
  withCat((cat, room) => {
    applyCatExpression(room, 'curious', 'lookAround', 0.9, true)
    const glance = snapshot(cat)
    assert.notEqual(cat.expression.eyes[0].rotation.z, 0)
    applyCatExpression(room, 'playful', 'play', 0.9, true)
    assert.notDeepEqual(snapshot(cat), glance)
    applyCatExpression(room, 'curious', 'lookAround', 0.9, false)
    const frozen = snapshot(cat)
    applyCatExpression(room, 'curious', 'lookAround', 10.9, false)
    assert.deepEqual(snapshot(cat), frozen)
    assert.ok(cat.expression.eyes.every(eye => eye.scale.x === 1))
  })
})

test('playful expression adds a deterministic staggered wink without changing inactive or reaction gates', () => {
  withCat((cat, room) => {
    applyCatExpression(room, 'playful', 'play', 1.2, true)
    const first = cat.expression.eyes.map(eye => eye.scale.y)
    assert.ok(first[0] < first[1], 'left eye should lead the playful wink')
    applyCatExpression(room, 'playful', 'play', 1.2, true, { reaction: true })
    assert.deepEqual(cat.expression.eyes.map(eye => eye.scale.y), [1, 1])
    applyCatExpression(room, 'playful', 'play', 1.2, false)
    assert.deepEqual(cat.expression.eyes.map(eye => eye.scale.y), [1, 1])
  })
})

test('reduced motion and low-performance motion gate keep static mood at any timestamp', () => {
  withCat((cat, room) => {
    for (const mood of moods) for (const behavior of behaviors) {
      applyCatExpression(room, mood, behavior, 0, false)
      const expected = snapshot(cat)
      for (const t of [-100, 5.04, 17.3, 1000, Number.MAX_VALUE, NaN, Infinity]) {
        applyCatExpression(room, 'sleepy', 'sleep', 17.3, true)
        applyCatExpression(room, mood, behavior, t, false)
        assert.deepEqual(snapshot(cat), expected)
        assert.equal(cat.expression.mouth.visible, false)
      }
    }
  })
})

test('revision-scoped care accents distinguish pet, feed and play then expire deterministically', () => {
  withCat((cat, room) => {
    applyCatExpression(room, 'calm', 'idle', 0.7, true, { careKind: 'cat', careAge: 0.2 })
    const pet = snapshot(cat)
    applyCatExpression(room, 'calm', 'idle', 0.7, true, { careKind: 'feed', careAge: 0.2 })
    const feed = snapshot(cat)
    assert.notDeepEqual(pet, feed)
    assert.equal(cat.expression.mouth.visible, true)
    applyCatExpression(room, 'calm', 'idle', 0.7, true, { careKind: 'wand', careAge: 0.2 })
    assert.notDeepEqual(snapshot(cat), feed)
    applyCatExpression(room, 'playful', 'play', 0.7, true, { careKind: 'wand', careAge: 2.4 })
    const expired = snapshot(cat)
    applyCatExpression(room, 'playful', 'play', 0.7, true, { careKind: null, careAge: 10 })
    assert.deepEqual(snapshot(cat), expired)
    applyCatExpression(room, 'calm', 'idle', 0.7, false, { careKind: 'feed', careAge: 0.2 })
    assert.equal(cat.expression.mouth.visible, false)
  })
})

test('inactive reading/hidden/disabled gate resets owned channels without opening parent eyes', () => {
  withCat((cat, room) => {
    cat.eyes.forEach(eye => { eye.scale.y = 0.04 })
    applyCatExpression(room, 'calm', 'idle', 0, false, { active: false })
    const expected = snapshot(cat)
    for (const mood of moods) for (const behavior of behaviors) {
      applyCatExpression(room, mood, behavior, 17.3, true)
      applyCatExpression(room, mood, behavior, 17.3, true, { active: false })
      assert.deepEqual(snapshot(cat), expected)
      assert.ok(cat.eyes.every(eye => eye.scale.y === 0.04))
      assert.ok(cat.expression.eyes.every(eye => eye.scale.y === 1))
    }
  })
})

test('final overlay cannot reopen base/routine/pet closures and leaves navigation and head untouched', () => {
  withCat((cat, room) => {
    cat.group.position.set(-0.3, 0.59, 0.06)
    cat.group.rotation.y = 0.6
    for (const attention of [0, 0.65, 1]) for (const t of [0.8, 5.04]) {
      applyCatMotion(room, t, attention, true)
      applyCatLocomotion(room, { pose: 'walk', poseBlend: 1, gait: 1 })
      // Simulate final enhanced pose ownership before expression pass.
      cat.head.rotation.set(0.2, -0.3, 0.1)
      cat.ears.forEach(ear => { ear.rotation.x = -0.4 })
      const unowned = [cat.group, cat.head, cat.tail, cat.paw, cat.rig.torso, ...cat.rig.hindlegs]
      const before = unowned.map(part => [...part.position.toArray(), ...part.rotation.toArray(), ...part.scale.toArray()])
      const parentEye = cat.eyes.map(eye => eye.scale.y)
      const earY = cat.ears.map(ear => ear.rotation.y)
      for (const mood of moods) {
        applyCatExpression(room, mood, 'sleep', 17.3, true)
        assert.deepEqual(unowned.map(part => [...part.position.toArray(), ...part.rotation.toArray(), ...part.scale.toArray()]), before)
        assert.deepEqual(cat.eyes.map(eye => eye.scale.y), parentEye)
        assert.deepEqual(cat.ears.map(ear => ear.rotation.y), earY)
        cat.expression.eyes.forEach((eye, index) => assert.ok(eye.scale.y * parentEye[index] <= parentEye[index]))
      }
    }
  })
})

test('actual posed geometry stays above support within existing model bounds through expression extremes', () => {
  withCat((cat, room) => {
    for (const pose of ['sit', 'walk', 'jump', 'lie', 'stretch', 'window-look']) {
      for (const mood of moods) for (const t of [0, 2.28, 5.04, 17.3]) {
        applyCatMotion(room, 0, 0, false)
        applyCatLocomotion(room, { pose, poseBlend: 1, gait: Math.PI / 2 })
        applyCatExpression(room, mood, mood === 'sleepy' ? 'sleep' : 'idle', t, true)
        const bounds = new THREE.Box3().setFromObject(cat.group)
        assert.ok(bounds.min.y >= -1e-6, `${pose}/${mood} support ${bounds.min.y}`)
        assert.ok(bounds.max.y <= 0.71, `${pose}/${mood} height ${bounds.max.y}`)
      }
    }
  })
})

test('all quality tiers obey explicit unchanged triangle ceiling including hidden mouth/lid geometry', () => {
  for (const quality of ['low', 'medium', 'high']) {
    const cat = buildCat(quality)
    const resources = new TrackedResources()
    resources.track(cat.group)
    try {
      const meshes = [], materials = new Set(), gradients = new Set()
      let triangles = 0
      cat.group.traverse(part => {
        if (!part.isMesh) return
        meshes.push(part)
        triangles += (part.geometry.index?.count ?? part.geometry.attributes.position.count) / 3
        materials.add(part.material)
        if (part.material.gradientMap) gradients.add(part.material.gradientMap)
      })
      assert.equal(CAT_MODEL_BUDGET.triangles, 22000)
      assert.ok(meshes.length <= CAT_MODEL_BUDGET.meshes)
      assert.ok(triangles <= CAT_MODEL_BUDGET.triangles)
      assert.ok(materials.size <= CAT_MODEL_BUDGET.materials)
      assert.equal(gradients.size, CAT_MODEL_BUDGET.textures)
    } finally { resources.dispose() }
  }
})

test('expression resources are instance-owned and disposed exactly once, including hidden geometry', () => {
  const cats = [buildCat(), buildCat()]
  const resources = cats.map(cat => { const r = new TrackedResources(); r.track(cat.group); return r })
  const collect = cat => {
    const geometry = new Set(), materials = new Set(), textures = new Set()
    cat.group.traverse(part => {
      if (!part.isMesh) return
      geometry.add(part.geometry)
      materials.add(part.material)
      if (part.material.gradientMap) textures.add(part.material.gradientMap)
    })
    return [...geometry, ...materials, ...textures]
  }
  const first = collect(cats[0]), second = collect(cats[1])
  const counts = new Map([...first, ...second].map(resource => [resource, 0]))
  for (const resource of counts.keys()) resource.addEventListener('dispose', () => counts.set(resource, counts.get(resource) + 1))
  assert.ok(first.every(resource => !second.includes(resource)))
  resources[0].dispose(); resources[0].dispose()
  assert.ok(first.every(resource => counts.get(resource) === 1))
  assert.ok(second.every(resource => counts.get(resource) === 0))
  resources[1].dispose()
  assert.ok(second.every(resource => counts.get(resource) === 1))
})

test('extreme timestamps stay finite and sampling never consumes randomness or wall time', () => {
  withCat((cat, room) => {
    const random = Math.random
    const now = Date.now
    Math.random = Date.now = () => { throw new Error('expression must be an absolute sample') }
    try {
      for (const t of [NaN, Infinity, -Infinity, Number.MAX_VALUE, -Number.MAX_VALUE, -5.04]) {
        for (const mood of moods) for (const motion of [true, false]) {
          applyCatExpression(room, mood, 'sleep', t, motion)
          assert.ok(cat.expression.eyes.every(eye => Number.isFinite(eye.scale.y) && eye.scale.y >= 0 && eye.scale.y <= 1))
          assert.ok(cat.expression.mouth.scale.toArray().every(Number.isFinite))
          assert.ok(cat.ears.every(ear => Number.isFinite(ear.rotation.x) && Number.isFinite(ear.rotation.z)))
        }
      }
    } finally { Math.random = random; Date.now = now }
  })
})

test('legacy factories without optional expression metadata are accepted', () => {
  assert.doesNotThrow(() => applyCatExpression({ catHead: { userData: {} }, catEars: [] }, 'calm', 'idle', 0, true))
})
