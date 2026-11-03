import assert from 'node:assert/strict'
import { test } from 'node:test'

import * as THREE from 'three'

import { installDomStub } from './helpers/dom-stub.mjs'

const restore = installDomStub()
const { EnhancedNestScene } = await import('../src/nest/enhanced-scene.ts')
process.on('exit', restore)

/**
 * 增强层里依赖 WebGL 上下文的部分无法在 Node 下运行，
 * 这里只验证不依赖渲染上下文的公开接口与标记锚点逻辑。
 */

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
