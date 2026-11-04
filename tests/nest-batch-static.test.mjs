import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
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
