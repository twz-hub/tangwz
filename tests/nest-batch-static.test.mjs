import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { batchStaticMeshes } from '../src/nest/batch-static.ts'

const material = () => new THREE.MeshStandardMaterial({ color: 0x789987 })
const cube = (mat) => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat)

test('static batches preserve nested world transforms and interaction metadata', () => {
  const root = new THREE.Group()
  root.position.set(2, 3, 4)
  root.rotation.y = 0.3
  const parent = new THREE.Group()
  parent.position.x = 2
  parent.rotation.z = 0.2
  root.add(parent)
  const mat = material()
  for (const x of [-1, 1]) {
    const mesh = cube(mat)
    mesh.position.x = x
    mesh.castShadow = mesh.receiveShadow = true
    mesh.userData = { interactive: true, kind: 'sofa' }
    parent.add(mesh)
  }
  const before = new THREE.Box3().setFromObject(root, true)
  assert.equal(batchStaticMeshes(root), 1)
  const batch = root.getObjectByName('nest-static-batch')
  const after = new THREE.Box3().setFromObject(root, true)
  assert.ok(after.min.distanceTo(before.min) < 1e-6)
  assert.ok(after.max.distanceTo(before.max) < 1e-6)
  assert.equal(batch.material, mat)
  assert.equal(batch.castShadow, true)
  assert.equal(batch.receiveShadow, true)
  assert.deepEqual(batch.userData, { interactive: true, kind: 'sofa' })
})

test('static batches preserve target-specific click-through metadata', () => {
  const root = new THREE.Group()
  const mat = material()
  for (let i = 0; i < 2; i++) {
    const mesh = cube(mat)
    mesh.position.x = i * 2
    mesh.userData.clickThroughFor = ['swing']
    root.add(mesh)
  }

  assert.equal(batchStaticMeshes(root), 1)
  const batch = root.getObjectByName('nest-static-batch')
  assert.deepEqual(batch.userData.clickThroughFor, ['swing'])
})

test('dynamic and hidden branches, transparent objects and parent meshes are retained', () => {
  const root = new THREE.Group()
  const mat = material()
  const dynamic = new THREE.Group()
  dynamic.userData.dynamic = true
  dynamic.add(cube(mat), cube(mat))
  const hidden = new THREE.Group()
  hidden.visible = false
  hidden.add(cube(mat), cube(mat))
  const parent = cube(mat)
  const animatedChild = cube(mat)
  animatedChild.userData.dynamic = true
  parent.add(animatedChild)
  const transparent = mat.clone()
  transparent.transparent = true
  const glass = cube(transparent)
  root.add(dynamic, hidden, parent, glass, cube(mat), cube(mat))
  assert.equal(batchStaticMeshes(root), 1)
  assert.equal(dynamic.children.length, 2)
  assert.equal(hidden.children.length, 2)
  assert.equal(parent.parent, root)
  assert.equal(glass.parent, root)
})

test('different actions and shadow or material states cannot be batched together', () => {
  const root = new THREE.Group()
  const mat = material()
  const variants = [cube(mat), cube(mat), cube(mat), cube(mat), cube(mat.clone())]
  variants[0].userData = { interactive: true, kind: 'cat' }
  variants[1].userData = { interactive: true, kind: 'sofa' }
  variants[2].castShadow = true
  variants[3].receiveShadow = true
  root.add(...variants)
  assert.equal(batchStaticMeshes(root), 0)
})

test('shared geometry is only disposed after its last retained reference is removed', () => {
  const scene = new THREE.Scene()
  const root = new THREE.Group()
  const mat = material()
  const first = cube(mat)
  const second = first.clone()
  let disposed = 0
  first.geometry.addEventListener('dispose', () => disposed++)
  const retained = first.clone()
  scene.add(root, retained)
  root.add(first, second)
  assert.equal(batchStaticMeshes(root), 1)
  assert.equal(disposed, 0)
  retained.removeFromParent()
  root.add(first, second)
  assert.equal(batchStaticMeshes(root), 2)
  assert.equal(disposed, 1)
})

test('partial geometry and mirrored transforms remain independent', () => {
  const root = new THREE.Group()
  const mat = material()
  const partial = cube(mat)
  partial.geometry.setDrawRange(0, 3)
  const mirrored = cube(mat)
  mirrored.scale.x = -1
  root.add(partial, mirrored, cube(mat))
  assert.equal(batchStaticMeshes(root), 0)
})

test('custom raycast, render hooks, hitTestOnly and gpuType mismatches stay separate', () => {
  const root = new THREE.Group()
  const mat = material()
  const noPick = cube(mat)
  noPick.raycast = () => {}
  const customHook = cube(mat)
  customHook.onBeforeRender = () => {}
  const customShadow = cube(mat)
  customShadow.onBeforeShadow = () => {}
  const hitProxy = cube(mat)
  hitProxy.userData.hitTestOnly = true
  const diffGpu = cube(mat)
  diffGpu.geometry.getAttribute('position').gpuType = THREE.IntType
  const plainA = cube(mat)
  const plainB = cube(mat)
  root.add(noPick, customHook, customShadow, hitProxy, diffGpu, plainA, plainB)

  assert.equal(batchStaticMeshes(root), 1)
  assert.equal(noPick.parent, root)
  assert.equal(customHook.parent, root)
  assert.equal(customShadow.parent, root)
  assert.equal(hitProxy.parent, root)
  assert.equal(diffGpu.parent, root)
})

test('batched geometry matches Three mergeGeometries parity and leaves retained source geometry unchanged', () => {
  const root = new THREE.Group()
  root.position.set(1.5, -0.5, 2)
  root.rotation.set(0.1, 0.4, -0.2)
  const childGroup = new THREE.Group()
  childGroup.position.set(-1, 2, 0.5)
  childGroup.rotation.set(0.25, -0.3, 0.15)
  childGroup.scale.set(1.2, 0.8, 1.5)
  root.add(childGroup)

  const mat = material()
  const makeGeom = (offset) => {
    const geom = new THREE.BoxGeometry(0.8, 1.1, 0.6)
    const count = geom.attributes.position.count
    const tangent = new Float32Array(count * 4)
    const color = new Uint8Array(count * 4)
    for (let i = 0; i < count; i++) {
      tangent[i * 4] = 1
      tangent[i * 4 + 1] = 0
      tangent[i * 4 + 2] = 0
      tangent[i * 4 + 3] = i % 2 === 0 ? 1 : -1
      color[i * 4] = (i * 17 + offset) % 256
      color[i * 4 + 1] = (i * 31 + offset) % 256
      color[i * 4 + 2] = (i * 53 + offset) % 256
      color[i * 4 + 3] = 255
    }
    geom.setAttribute('tangent', new THREE.BufferAttribute(tangent, 4))
    geom.setAttribute('color', new THREE.BufferAttribute(color, 4, true))
    return geom
  }

  const meshA = new THREE.Mesh(makeGeom(0), mat)
  meshA.position.set(0.5, 0.25, -0.4)
  meshA.rotation.set(0.3, 0.6, -0.1)
  const meshB = new THREE.Mesh(makeGeom(40), mat)
  meshB.position.set(-0.7, 1.1, 0.8)
  meshB.scale.set(0.7, 1.3, 0.9)
  childGroup.add(meshA, meshB)

  const retained = new THREE.Mesh(meshA.geometry, mat)
  const sourceSnapshot = new Float32Array(meshA.geometry.attributes.position.array)

  const scene = new THREE.Scene()
  scene.add(root, retained)
  root.updateWorldMatrix(true, true)
  const inv = root.matrixWorld.clone().invert()
  const refParts = [meshA, meshB].map((m) => m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)))
  const expected = mergeGeometries(refParts)
  refParts.forEach((p) => p.dispose())

  assert.equal(batchStaticMeshes(root), 1)
  const batch = root.getObjectByName('nest-static-batch')
  assert.ok(batch)
  assert.deepEqual(Array.from(meshA.geometry.attributes.position.array), Array.from(sourceSnapshot))

  assert.deepEqual(Array.from(batch.geometry.index.array), Array.from(expected.index.array))
  for (const name of ['position', 'normal', 'tangent', 'uv']) {
    const actual = batch.geometry.attributes[name].array
    const exp = expected.attributes[name].array
    assert.equal(actual.length, exp.length)
    for (let i = 0; i < exp.length; i++) {
      assert.ok(Math.abs(actual[i] - exp[i]) < 1e-6, `${name}[${i}]: ${actual[i]} vs ${exp[i]}`)
    }
  }
  assert.equal(batch.geometry.attributes.color.normalized, true)
  assert.equal(batch.geometry.attributes.color.array.constructor, Uint8Array)
  assert.deepEqual(Array.from(batch.geometry.attributes.color.array), Array.from(expected.attributes.color.array))
  expected.dispose()
})

test('normalized integer position and index 65535 boundary preserve Three semantics', () => {
  const root = new THREE.Group()
  const mat = material()
  const makeNormGeom = () => {
    const geom = new THREE.BufferGeometry()
    geom.setAttribute('position', new THREE.BufferAttribute(new Int16Array([0, 0, 0, 16383, 0, 0, 0, 16383, 0]), 3, true))
    geom.setAttribute('normal', new THREE.BufferAttribute(new Int8Array([0, 0, 127, 0, 0, 127, 0, 0, 127]), 3, true))
    geom.setIndex([0, 1, 2])
    return geom
  }
  const nA = new THREE.Mesh(makeNormGeom(), mat)
  nA.position.set(0.1, 0.2, 0)
  const nB = new THREE.Mesh(makeNormGeom(), mat)
  nB.rotation.z = Math.PI / 2
  root.add(nA, nB)
  root.updateWorldMatrix(true, true)
  const inv = root.matrixWorld.clone().invert()
  const refParts = [nA, nB].map((m) => m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)))
  const expectedNorm = mergeGeometries(refParts)
  refParts.forEach((p) => p.dispose())

  assert.equal(batchStaticMeshes(root), 1)
  const normBatch = root.getObjectByName('nest-static-batch')
  assert.equal(normBatch.geometry.attributes.position.array.constructor, Int16Array)
  assert.equal(normBatch.geometry.attributes.position.normalized, true)
  assert.deepEqual(Array.from(normBatch.geometry.attributes.position.array), Array.from(expectedNorm.attributes.position.array))
  assert.deepEqual(Array.from(normBatch.geometry.attributes.normal.array), Array.from(expectedNorm.attributes.normal.array))
  expectedNorm.dispose()

  const makeVertexMesh = (count) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    g.setIndex([0, 1, 2])
    return new THREE.Mesh(g, mat)
  }

  const root16 = new THREE.Group()
  root16.add(makeVertexMesh(32767), makeVertexMesh(32768)) // max vertex index 65534 -> Uint16Array
  assert.equal(batchStaticMeshes(root16), 1)
  assert.equal(root16.getObjectByName('nest-static-batch').geometry.index.array.constructor, Uint16Array)

  const root32 = new THREE.Group()
  root32.add(makeVertexMesh(32768), makeVertexMesh(32768)) // max vertex index 65535 -> Uint32Array
  assert.equal(batchStaticMeshes(root32), 1)
  assert.equal(root32.getObjectByName('nest-static-batch').geometry.index.array.constructor, Uint32Array)
})
