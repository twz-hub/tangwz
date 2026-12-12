import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as THREE from 'three'

import { buildCat } from '../src/nest/build-cat.ts'
import { buildRoom } from '../src/nest/build-room.ts'
import { TrackedResources } from '../src/nest/resource-manager.ts'
import { installDomStub } from './helpers/dom-stub.mjs'

function track(cat) {
  const resources = new TrackedResources()
  resources.track(cat.group)
  return resources
}

function assertNear(actual, expected, message, tolerance = 1e-6) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${message}: ${actual} vs ${expected}`)
}

function meshesOf(group) {
  const meshes = []
  group.traverse((object) => { if (object.isMesh) meshes.push(object) })
  return meshes
}

test('toon cat is normalized to room units at every accepted quality without root scaling', () => {
  for (const quality of ['low', 'medium', 'high']) {
    const cat = buildCat(quality)
    const resources = track(cat)
    try {
      const bounds = new THREE.Box3().setFromObject(cat.group)
      const size = bounds.getSize(new THREE.Vector3())
      assertNear(size.y, 0.7, `${quality} height`)
      assertNear(bounds.min.y, 0, `${quality} feet on cushion`)
      assert.ok(size.x > 0.4 && size.x < 0.65, `${quality} seated width: ${size.x}`)
      assert.ok(size.z > 0.3 && size.z < 0.55, `${quality} curled-tail depth: ${size.z}`)
      assert.deepEqual(cat.group.scale.toArray(), [1, 1, 1])
      for (const mesh of meshesOf(cat.group)) {
        assert.deepEqual(mesh.scale.toArray(), [1, 1, 1], 'dimensions are baked into geometry')
      }
      // The main animation loop replaces this value; it must not undo the model's room sizing.
      cat.group.scale.y = 1.012
      cat.group.scale.y = 1
      assertNear(new THREE.Box3().setFromObject(cat.group).getSize(new THREE.Vector3()).y, size.y,
        'breathing baseline preserves size')
    } finally {
      resources.dispose()
    }
  }
})

test('head, tail, eyes, paw and ears expose independent stable animation pivots', () => {
  const cat = buildCat()
  const resources = track(cat)
  try {
    assert.ok(cat.head.isGroup)
    assert.ok(cat.tail.isGroup)
    assert.ok(cat.paw.isGroup)
    assert.equal(cat.eyes.length, 2)
    assert.equal(cat.ears.length, 2)
    assert.ok(cat.eyes.every((eye) => eye.isGroup && eye.parent === cat.head))
    assert.ok(cat.ears.every((ear) => ear.isMesh && ear.parent === cat.head))
    assert.equal(typeof cat.head.userData.baseY, 'number')
    assert.equal(cat.head.userData.baseY, cat.head.position.y)
    assert.ok(cat.head.position.y > 0.4 && cat.head.position.y < 0.5)
    const headY = cat.head.userData.baseY
    const earAngles = cat.ears.map((ear) => ear.userData.baseRotationZ)
    assert.deepEqual(earAngles, cat.ears.map((ear) => ear.rotation.z))

    const nose = cat.group.getObjectByName('Maimai_Nose')
    const tailTip = cat.group.getObjectByName('Maimai_TailTip')
    const pawTip = cat.paw.getObjectByName('Maimai_FrontPaw_1')
    const worldPosition = (object) => object.getWorldPosition(new THREE.Vector3())
    const initial = [nose, tailTip, pawTip].map(worldPosition)
    cat.head.rotation.y = 0.4
    cat.tail.rotation.z = 0.3
    cat.paw.rotation.x = -0.8
    cat.group.updateMatrixWorld(true)
    for (const [index, object] of [nose, tailTip, pawTip].entries()) {
      assert.ok(worldPosition(object).distanceTo(initial[index]) > 0.01, `${object.name} follows its pivot`)
    }
    cat.head.rotation.y = cat.tail.rotation.z = cat.paw.rotation.x = 0
    for (let frame = 0; frame < 120; frame++) {
      cat.head.position.y = headY + Math.sin(frame * 0.1) * 0.005
      cat.ears.forEach((ear, index) => { ear.rotation.z = earAngles[index] + 0.05 })
      cat.eyes.forEach((eye) => { eye.scale.y = 0.06 })
    }
    assert.equal(cat.head.userData.baseY, headY)
    assert.deepEqual(cat.ears.map((ear) => ear.userData.baseRotationZ), earAngles)
    cat.head.position.y = headY
    cat.ears.forEach((ear, index) => { ear.rotation.z = earAngles[index] })
    cat.eyes.forEach((eye) => { eye.scale.y = 1 })
    cat.group.updateMatrixWorld(true)
    for (const [index, object] of [nose, tailTip, pawTip].entries()) {
      assert.ok(worldPosition(object).distanceTo(initial[index]) < 1e-8, `${object.name} restores without drift`)
    }
  } finally {
    resources.dispose()
  }
})

test('all model meshes remain interactive dynamic cat targets with ordinary raycasts', () => {
  const cat = buildCat('low')
  const resources = track(cat)
  try {
    cat.group.traverse((object) => {
      assert.equal(object.userData.kind, 'cat', object.name)
      assert.equal(object.userData.interactive, true, object.name)
      assert.equal(object.userData.dynamic, true, object.name)
    })
    const raycaster = new THREE.Raycaster()
    for (const name of ['Maimai_Body', 'Maimai_Head', 'Maimai_TailTip', 'Maimai_FrontPaw_1', 'Maimai_Ear_-1']) {
      const mesh = cat.group.getObjectByName(name)
      mesh.geometry.computeBoundingBox()
      const center = mesh.geometry.boundingBox.getCenter(new THREE.Vector3())
      mesh.localToWorld(center)
      raycaster.set(center.clone().add(new THREE.Vector3(0, 0, 2)), new THREE.Vector3(0, 0, -1))
      const hits = raycaster.intersectObject(mesh, false)
      assert.ok(hits.length > 0, `${name} can be picked without a hidden hit proxy`)
      assert.ok(hits.every((hit) => hit.object.userData.kind === 'cat'))
      assert.equal(mesh.raycast, THREE.Mesh.prototype.raycast, `${name} has no fur-style disabled picking`)
    }
  } finally {
    resources.dispose()
  }
})

test('toon geometry stays below 22000 rendered triangles and has no fur or skinned meshes', () => {
  for (const quality of ['low', 'medium', 'high']) {
    const cat = buildCat(quality)
    const resources = track(cat)
    try {
      let triangles = 0
      const meshes = meshesOf(cat.group)
      for (const mesh of meshes) {
        assert.ok(!mesh.isSkinnedMesh, mesh.name)
        assert.ok(!/fur|surface|bake/i.test(mesh.name), mesh.name)
        assert.equal(mesh.geometry.getAttribute('skinIndex'), undefined)
        assert.equal(mesh.geometry.getAttribute('skinWeight'), undefined)
        const positions = mesh.geometry.getAttribute('position')
        assert.ok(Array.from(positions.array).every(Number.isFinite), `${mesh.name} has finite vertices`)
        triangles += (mesh.geometry.index?.count ?? positions.count) / 3
      }
      assert.ok(meshes.length > 20 && meshes.length < 80, `${quality}: ${meshes.length} meshes`)
      assert.ok(triangles > 1000 && triangles <= 22000, `${quality}: ${triangles} rendered triangles`)
      assert.equal(cat.group.getObjectByName('Maimai_ContinuousCoat'), undefined)
      assert.equal(cat.group.getObjectByName('Maimai_ShortFur'), undefined)
    } finally {
      resources.dispose()
    }
  }
  const source = readFileSync(new URL('../src/nest/build-cat.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /from\s+['"].*cat-(?:surface|fur|bake|features)/)
})

test('toon shading owns one nearest-filter gradient per cat, independent of DOM availability', () => {
  const cats = [buildCat(), buildCat()]
  const resources = cats.map(track)
  try {
    const gradients = cats.map((cat) => {
      const toonMaterials = meshesOf(cat.group).flatMap((mesh) =>
        Array.isArray(mesh.material) ? mesh.material : [mesh.material])
        .filter((material) => material.isMeshToonMaterial)
      assert.ok(toonMaterials.length > 0)
      const maps = new Set(toonMaterials.map((material) => material.gradientMap))
      assert.equal(maps.size, 1)
      const [gradient] = maps
      assert.ok(gradient.isDataTexture)
      assert.deepEqual(Array.from(gradient.image.data), [90, 170, 255])
      assert.equal(gradient.minFilter, THREE.NearestFilter)
      assert.equal(gradient.magFilter, THREE.NearestFilter)
      assert.equal(gradient.generateMipmaps, false)
      return gradient
    })
    assert.notEqual(gradients[0], gradients[1], 'no module-global texture that a prior scene can dispose')
  } finally {
    resources.forEach((resource) => resource.dispose())
  }
})

test('tracked material disposal releases the gradient exactly once without affecting another cat', () => {
  const first = buildCat()
  const second = buildCat()
  const firstResources = track(first)
  const secondResources = track(second)
  const firstGradient = first.group.getObjectByName('Maimai_Body').material.gradientMap
  const secondGradient = second.group.getObjectByName('Maimai_Body').material.gradientMap
  let firstDisposals = 0
  let secondDisposals = 0
  firstGradient.addEventListener('dispose', () => { firstDisposals++ })
  secondGradient.addEventListener('dispose', () => { secondDisposals++ })
  firstResources.dispose()
  firstResources.dispose()
  assert.equal(firstDisposals, 1)
  assert.equal(secondDisposals, 0)
  assert.deepEqual(firstResources.getStats(), { geometries: 0, materials: 0, textures: 0 })
  // The native scene also deduplicates and disposes materials directly.
  const materials = new Set(meshesOf(first.group).flatMap((mesh) =>
    Array.isArray(mesh.material) ? mesh.material : [mesh.material]))
  materials.forEach((material) => material.dispose())
  assert.equal(firstDisposals, 1, 'gradient ownership is idempotent across disposal paths')
  secondResources.dispose()
  assert.equal(secondDisposals, 1)
})

test('partial material disposal keeps the shared gradient alive until its last distinct owner', () => {
  const cat = buildCat()
  const resources = track(cat)
  try {
    const materials = [...new Set(meshesOf(cat.group).flatMap((mesh) =>
      Array.isArray(mesh.material) ? mesh.material : [mesh.material]))]
      .filter((material) => material.isMeshToonMaterial)
    const gradient = materials[0].gradientMap
    let disposals = 0
    gradient.addEventListener('dispose', () => { disposals++ })
    for (const material of materials.slice(0, -1)) {
      material.dispose()
      material.dispose()
      assert.equal(disposals, 0, 'one live material must retain the gradient')
    }
    materials.at(-1).dispose()
    assert.equal(disposals, 1)
    materials.at(-1).dispose()
    assert.equal(disposals, 1)
  } finally {
    resources.dispose()
  }
})

test('room factory preserves the sofa placement and exposes the new animation controls', () => {
  const restore = installDomStub()
  const resources = new TrackedResources()
  try {
    let requestedQuality
    const room = buildRoom((quality) => { requestedQuality = quality; return buildCat(quality) }, 'medium')
    resources.track(room.group)
    assert.equal(requestedQuality, 'medium')
    assert.equal(room.cat.parent, room.sofa)
    assert.deepEqual(room.cat.position.toArray(), [-0.3, 0.59, 0.06])
    assert.deepEqual(room.sofa.position.toArray(), [-0.86, 0.02, 1.55])
    assert.equal(room.sofa.rotation.y, Math.PI)
    assert.ok(room.catHead.isGroup)
    assert.ok(room.catTail.isGroup)
    assert.equal(room.catHead, room.cat.getObjectByName('nest-cat-head'))
    assert.equal(room.catTail, room.cat.getObjectByName('nest-cat-tail'))
    assert.equal(room.catPaw, room.cat.getObjectByName('nest-cat-paw'))
    assert.equal(room.catEyes.length, 2)
    assert.equal(room.catEars.length, 2)
  } finally {
    resources.dispose()
    restore()
  }
})
