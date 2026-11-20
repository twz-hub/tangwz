import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { installDomStub } from './helpers/dom-stub.mjs'
import { batchStaticMeshes } from '../src/nest/batch-static.ts'

const restore = installDomStub()
const { buildRoomDecor } = await import('../src/nest/build-room-decor.ts')
process.on('exit', restore)

test('bookshelf exposes three labelled journal volumes without making the planks clickable', () => {
  const decor = buildRoomDecor()
  assert.equal(decor.bookshelf.name, 'nest-bookshelf')
  assert.deepEqual(Object.keys(decor.journalBooks).sort(), ['album', 'daily', 'diary'])
  for (const [section, book] of Object.entries(decor.journalBooks)) {
    assert.equal(book.name, `nest-bookshelf-book-${section}`)
    assert.equal(book.userData.kind, 'book')
    assert.equal(book.userData.interactive, true)
    assert.equal(book.userData.journalSection, section)
    const label = book.getObjectByName(`${book.name}-label`)
    assert.ok(label?.material.map?.isCanvasTexture)
    assert.equal(label.userData.interactive, true)
    assert.equal(label.userData.kind, 'book')
    assert.equal(label.userData.journalSection, section)
  }
  assert.equal(decor.bookshelf.userData.interactive, undefined)
  const planks = decor.bookshelf.children.filter((object) => !object.name.startsWith('nest-bookshelf-book-'))
  assert.ok(planks.length >= 6)
  assert.ok(planks.every((object) => !object.userData.interactive))
})

test('featured book picks and marker anchors survive static batching', () => {
  const decor = buildRoomDecor()
  const before = Object.fromEntries(Object.entries(decor.journalBooks).map(([section, book]) => [section, book.getWorldPosition(new THREE.Vector3())]))
  assert.ok(batchStaticMeshes(decor.group) > 0)
  for (const [section, book] of Object.entries(decor.journalBooks)) {
    assert.equal(decor.group.getObjectByName(`nest-bookshelf-book-${section}`), book)
    assert.ok(book.getWorldPosition(new THREE.Vector3()).distanceTo(before[section]) < 1e-6)
    const position = book.getWorldPosition(new THREE.Vector3())
    const ray = new THREE.Raycaster(position.clone().add(new THREE.Vector3(1, 0, 0)), new THREE.Vector3(-1, 0, 0))
    const hits = ray.intersectObject(book, true)
    assert.ok(hits.length > 0)
    assert.equal(hits[0].object.userData.kind, 'book')
    assert.equal(hits[0].object.userData.journalSection, section)
  }
})
