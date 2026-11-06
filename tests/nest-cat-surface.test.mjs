import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { buildCat } from '../src/nest/build-cat.ts'

test('Maimai has one connected coat, normalized weights and deforming head/paw controls', () => {
  const cat = buildCat()
  const mesh = cat.group.getObjectByName('Maimai_ContinuousCoat')
  const geometry = mesh.geometry
  const fur = cat.group.getObjectByName('Maimai_ShortFur')
  assert.ok(fur?.isSkinnedMesh)
  assert.equal(fur.skeleton, mesh.skeleton)
  assert.ok(fur.geometry.attributes.position.count > 30000)
  const furWeights = fur.geometry.attributes.skinWeight
  for (let i = 0; i < furWeights.count; i++) {
    assert.ok(Math.abs(furWeights.getX(i)+furWeights.getY(i)+furWeights.getZ(i)+furWeights.getW(i)-1)<1e-6)
  }
  const pos = geometry.attributes.position
  const weights = geometry.attributes.skinWeight
  const parent = Array.from({length: pos.count}, (_, i) => i)
  const root = (i) => parent[i] === i ? i : (parent[i] = root(parent[i]))
  for(let i = 0; i < geometry.index.count; i += 3) {
    const a = geometry.index.getX(i)
    for(let j = 1; j < 3; j++) parent[root(geometry.index.getX(i+j))] = root(a)
  }
  assert.equal(new Set(parent.map((_, i) => root(i))).size, 1)
  for(let i = 0; i < pos.count; i++) {
    assert.ok(Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i)))
    assert.ok(Math.abs(weights.getX(i)+weights.getY(i)+weights.getZ(i)+weights.getW(i)-1)<1e-6)
  }
  const before = Array.from({length:pos.count}, (_, i) => mesh.getVertexPosition(i,new THREE.Vector3()))
  cat.head.rotation.z = 0.25
  cat.paw.rotation.x = -0.9
  cat.group.updateMatrixWorld(true)
  mesh.skeleton.update()
  let moved = 0
  before.forEach((p,i) => {if(p.distanceTo(mesh.getVertexPosition(i,new THREE.Vector3())) > 0.01) moved++})
  assert.ok(moved > 100)
})
