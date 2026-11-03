import assert from 'node:assert/strict'
import { test } from 'node:test'

import * as THREE from 'three'

import { TrackedResources } from '../src/nest/resource-manager.ts'

test('tracking a mesh records its geometry and materials without duplicates', () => {
  const resources = new TrackedResources()
  const material = new THREE.MeshStandardMaterial({ color: 0x789987 })
  const group = new THREE.Group()
  const meshA = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material)
  const meshB = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material)
  group.add(meshA, meshB)
  resources.track(group)
  const stats = resources.getStats()
  assert.equal(stats.geometries, 2)
  assert.equal(stats.materials, 1)
})

test('tracking a material collects the textures it references', () => {
  const resources = new TrackedResources()
  const map = new THREE.Texture()
  const material = new THREE.MeshStandardMaterial({ map, normalMap: new THREE.Texture() })
  resources.trackMaterial(material)
  assert.equal(resources.getStats().textures, 2)
})

test('the same texture tracked twice is only counted once', () => {
  const resources = new TrackedResources()
  const map = new THREE.Texture()
  resources.trackTexture(map)
  resources.trackTexture(map)
  resources.trackMaterial(new THREE.MeshStandardMaterial({ map }))
  assert.equal(resources.getStats().textures, 1)
})

test('disposing releases every tracked resource exactly once', () => {
  const resources = new TrackedResources()
  const map = new THREE.Texture()
  const material = new THREE.MeshStandardMaterial({ map })
  const geometry = new THREE.BoxGeometry(1, 1, 1)
  const mesh = new THREE.Mesh(geometry, material)
  resources.track(mesh)
  resources.trackTexture(map)

  let disposed = 0
  const originalGeometry = geometry.dispose.bind(geometry)
  geometry.dispose = () => { disposed += 1; originalGeometry() }
  const originalMaterial = material.dispose.bind(material)
  material.dispose = () => { disposed += 1; originalMaterial() }
  const originalTexture = map.dispose.bind(map)
  map.dispose = () => { disposed += 1; originalTexture() }

  resources.dispose()
  assert.equal(disposed, 3)
  assert.deepEqual(resources.getStats(), { geometries: 0, materials: 0, textures: 0 })
})

test('disposing twice does not release resources a second time', () => {
  const resources = new TrackedResources()
  const geometry = new THREE.BoxGeometry(1, 1, 1)
  resources.track(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial()))
  let disposed = 0
  const original = geometry.dispose.bind(geometry)
  geometry.dispose = () => { disposed += 1; original() }
  resources.dispose()
  resources.dispose()
  assert.equal(disposed, 1)
})

test('tracking an object with a material array records every material', () => {
  const resources = new TrackedResources()
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial()],
  )
  resources.track(mesh)
  assert.equal(resources.getStats().materials, 2)
})

test('tracking a sprite records its material so markers are not leaked', () => {
  // 交互提示标记是 Sprite 而非 Mesh，早期的实现只收 Mesh 会漏掉它们。
  const resources = new TrackedResources()
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.Texture() }))
  resources.track(sprite)
  assert.equal(resources.getStats().materials, 1)
})

test('tracking a points cloud records its geometry and material', () => {
  // 尘埃是 Points，同样不是 Mesh，资源必须被登记。
  const resources = new TrackedResources()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3))
  const points = new THREE.Points(geometry, new THREE.PointsMaterial())
  resources.track(points)
  const stats = resources.getStats()
  assert.equal(stats.geometries, 1)
  assert.equal(stats.materials, 1)
})
