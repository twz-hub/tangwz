import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'

import { installDomStub } from './helpers/dom-stub.mjs'

const restore = installDomStub()
const { buildHouse } = await import('../src/nest/build-house.ts')
process.on('exit', restore)

test('gable vent has a through-opening with louvered front and recessed backstop', () => {
  const house = buildHouse()
  house.group.updateMatrixWorld(true)
  const gableFront = house.group.getObjectByName('nest-gable-front')
  const gableShell = house.group.getObjectByName('nest-gable-shell')
  const backstop = house.group.getObjectByName('nest-gable-vent-backstop')
  const louvers = Array.from({ length: 4 }, (_, index) =>
    house.group.getObjectByName(`nest-gable-vent-louver-${index + 1}`))
  assert.ok(gableFront && gableShell && backstop && louvers.every(Boolean))
  const raycaster = new THREE.Raycaster()
  const castFrom = (y) => {
    raycaster.set(new THREE.Vector3(0, y, 1.5), new THREE.Vector3(0, 0, -1))
    return raycaster.intersectObjects([gableFront, gableShell, backstop, ...louvers], true)[0]?.object
  }

  assert.equal(castFrom(1.58)?.name, 'nest-gable-vent-backstop',
    'a ray through the lower gap must enter the aperture and reach its recessed backstop')
  assert.equal(castFrom(1.751)?.name, 'nest-gable-vent-louver-3',
    'a ray through a blade must meet the louver before the backstop')
})

test('porch posts sit on the platform and meet the canopy underside', () => {
  const house = buildHouse()
  house.group.updateMatrixWorld(true)
  const porch = house.group.getObjectByName('nest-porch-platform')
  const deck = house.group.getObjectByName('nest-porch-awning-deck')
  assert.ok(porch && deck)
  const porchBounds = new THREE.Box3().setFromObject(porch)

  for (const side of ['left', 'right']) {
    const post = house.group.getObjectByName(`nest-porch-post-${side}`)
    const base = house.group.getObjectByName(`nest-porch-post-base-${side}`)
    const capital = house.group.getObjectByName(`nest-porch-post-capital-${side}`)
    assert.ok(post && base && capital)
    const baseBounds = new THREE.Box3().setFromObject(base)
    assert.ok(Math.abs(baseBounds.min.y - porchBounds.max.y) < 1e-6,
      `${side} post base must sit on the porch surface`)
    assert.ok(baseBounds.min.x >= porchBounds.min.x && baseBounds.max.x <= porchBounds.max.x)
    assert.ok(baseBounds.min.z >= porchBounds.min.z && baseBounds.max.z <= porchBounds.max.z)

    const postPoint = post.getWorldPosition(new THREE.Vector3())
    const deckBottomY = -deck.geometry.parameters.height / 2
    const deckBottomZ = (post.position.z - deck.position.z - deckBottomY * Math.sin(deck.rotation.x))
      / Math.cos(deck.rotation.x)
    const deckPoint = new THREE.Vector3(post.position.x, deckBottomY, deckBottomZ)
    deck.localToWorld(deckPoint)
    const capitalTop = capital.localToWorld(new THREE.Vector3(0, capital.geometry.parameters.height / 2, 0))
    assert.ok(capitalTop.distanceTo(deckPoint) < 1e-6,
      `${side} capital must meet the sloped canopy underside`)
  }
})
