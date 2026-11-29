import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { installDomStub } from './helpers/dom-stub.mjs'
import { batchStaticMeshes } from '../src/nest/batch-static.ts'

const restore = installDomStub()
const { buildRoomDecor } = await import('../src/nest/build-room-decor.ts')
const { NestScene } = await import('../src/nest/scene.ts')
process.on('exit', restore)

function sceneFixture(reducedMotion = false) {
  const decor = buildRoomDecor()
  const states = []
  let requested = 0
  const scene = Object.create(NestScene.prototype)
  Object.assign(scene, {
    decor, artIndex: 0, artwork: decor.artwork, reducedMotion,
    view: 'inside', transition: null, walk: { isLying: false },
    activity: { art: 0 }, hovered: null, hoverMesh: null, hoverMaterials: null,
    onState: state => states.push(state), requestRender: () => requested++,
  })
  return { scene, decor, states, requested: () => requested }
}

test('wall artwork and its wooden frame retain independent art picks after static batching', () => {
  const decor = buildRoomDecor()
  const art = decor.artwork
  const frame = art.getObjectByName('nest-wall-art-frame')
  assert.equal(decor.artworks.length, 3)
  assert.equal(new Set(decor.artworks.map(({ map }) => map)).size, 3)
  assert.equal(decor.artworks[0].title, '我们的角落')
  assert.equal(art.material.map, decor.artworks[0].map, 'the original abstract picture stays the default')
  assert.ok(decor.artworks.every(({ map }) => map.isCanvasTexture && map.image.width === 384 && map.image.height === 448))
  const before = art.getWorldPosition(new THREE.Vector3())
  assert.ok(batchStaticMeshes(decor.group) > 0)
  assert.equal(art.parent, decor.group)
  assert.equal(frame.parent, art)
  assert.ok(art.getWorldPosition(new THREE.Vector3()).distanceTo(before) < 1e-6)
  const meshes = []
  decor.group.traverse(object => { if (object.isMesh) meshes.push(object) })
  for (const [mesh, x] of [[art, 0], [frame, 0.36]]) {
    const ray = new THREE.Raycaster(before.clone().add(new THREE.Vector3(x, 0, 1)), new THREE.Vector3(0, 0, -1))
    const hit = ray.intersectObjects(meshes, false)[0]
    assert.equal(hit?.object.name, mesh.name)
    assert.ok(hit?.object === mesh)
    assert.equal(hit.object.userData.interactive, true)
    assert.equal(hit.object.userData.kind, 'art')
  }
})

test('art clicks immediately cycle cached paintings with the matching title and wrap to the first', () => {
  for (const reducedMotion of [false, true]) {
    const { scene, decor, states, requested } = sceneFixture(reducedMotion)
    const material = decor.artwork.material
    for (const index of [1, 2, 0, 1]) {
      scene.activate('art')
      assert.equal(scene.artIndex, index)
      assert.equal(decor.artwork.material, material, 'switching does not allocate a material')
      assert.equal(material.map, decor.artworks[index].map)
      assert.equal(states.at(-1).feedback, `换上《${decor.artworks[index].title}》`)
      assert.equal(scene.activity.art, reducedMotion ? 0 : 1.2)
    }
    assert.equal(requested(), 4)
    assert.equal(states.length, 4)
  }
})

test('changing an artwork while its face or frame is hovered survives clearing the highlight', () => {
  for (const target of ['face', 'frame']) {
    const { scene, decor } = sceneFixture()
    const material = decor.artwork.material
    const hovered = target === 'face' ? decor.artwork : decor.artwork.getObjectByName('nest-wall-art-frame')
    scene.setHover(hovered)
    scene.activate('art')
    assert.equal(decor.artwork.material.map, decor.artworks[1].map, `${target} hover must show the new painting immediately`)
    scene.clearHover()
    assert.equal(decor.artwork.material, material)
    assert.equal(material.map, decor.artworks[1].map)
  }
})

test('queued indoor art interaction switches only after the existing camera transition finishes', () => {
  const { scene, decor, requested } = sceneFixture(true)
  scene.transition = { target: 'inside', spot: 'entry' }
  scene.activate('art')
  assert.equal(scene.pendingInteraction, 'art')
  assert.equal(decor.artwork.material.map, decor.artworks[0].map)
  assert.equal(requested(), 0)
  scene.transition = null
  scene.activate(scene.pendingInteraction)
  assert.equal(decor.artwork.material.map, decor.artworks[1].map)
})

test('scene disposal releases displayed and idle painting textures exactly once, including active hover', t => {
  const previousCancel = globalThis.cancelAnimationFrame
  const previousClearTimeout = window.clearTimeout
  const previousRemove = document.removeEventListener
  globalThis.cancelAnimationFrame = () => {}
  window.clearTimeout = () => {}
  document.removeEventListener = () => {}
  t.after(() => {
    if (previousCancel) globalThis.cancelAnimationFrame = previousCancel
    else delete globalThis.cancelAnimationFrame
    window.clearTimeout = previousClearTimeout
    document.removeEventListener = previousRemove
  })
  const { scene, decor } = sceneFixture()
  const root = new THREE.Scene()
  root.add(decor.group)
  batchStaticMeshes(root)
  const disposed = decor.artworks.map(({ map }) => {
    const count = { value: 0 }
    map.addEventListener('dispose', () => count.value++)
    return count
  })
  scene.setHover(decor.artwork)
  scene.activate('art')
  Object.assign(scene, {
    scene: root, frameId: 0, pickFrame: 0, idleTimer: 0,
    motionPreference: { removeEventListener() {} },
    walk: { dispose() {} }, controls: { dispose() {}, removeEventListener() {} },
    renderer: { dispose() {}, domElement: { removeEventListener() {} } },
    canvas: { removeEventListener() {} },
    bedsideDayTexture: new THREE.Texture(), bedsideNightTexture: new THREE.Texture(),
  })
  scene.dispose()
  assert.deepEqual(disposed.map(({ value }) => value), [1, 1, 1])
  assert.equal(scene.disposed, true)
})
