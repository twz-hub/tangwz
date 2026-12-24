import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { installDomStub } from './helpers/dom-stub.mjs'
import { batchStaticMeshes } from '../src/nest/batch-static.ts'
import { SHELF_BOOKS, getShelfBook, shelfBookAt } from '../src/nest/bookshelf-catalog.ts'

const restore = installDomStub()
const { buildRoomDecor } = await import('../src/nest/build-room-decor.ts')
const { NestScene } = await import('../src/nest/scene.ts')
process.on('exit', restore)

test('each physical bookshelf slot has one distinct volume while the three private books keep their positions', () => {
  const volumes = Array.from({ length: 3 }, (_, row) => Array.from({ length: 6 }, (_, column) => shelfBookAt(row, column))).flat().filter(Boolean)
  assert.equal(volumes.length, 16)
  assert.equal(new Set(volumes.map(({ id }) => id)).size, 16)
  assert.deepEqual(new Set(volumes.map(({ id }) => id)), new Set(SHELF_BOOKS.map(({ id }) => id)))
  assert.equal(shelfBookAt(0, 2).id, 'diary')
  assert.equal(shelfBookAt(1, 1).id, 'daily')
  assert.equal(shelfBookAt(2, 3).id, 'album')
  assert.equal(shelfBookAt(1, 4), undefined)
  assert.equal(shelfBookAt(2, 2).id, 'twelve-windows')
  assert.equal(shelfBookAt(-1, 0), undefined)
  assert.equal(getShelfBook('unknown'), undefined)
  assert.equal(getShelfBook({ id: 'diary' }), undefined)
  assert.equal(SHELF_BOOKS.filter(({ kind }) => kind === 'record').length, 6)
  assert.equal(SHELF_BOOKS.filter(({ kind }) => kind === 'poetry').length, 6)
  assert.equal(SHELF_BOOKS.filter(({ kind }) => kind === 'essay').length, 1)
  assert.deepEqual(new Set(SHELF_BOOKS.filter(({ kind }) => kind === 'record').map(({ id }) => id)), new Set([
    'couple-album', 'couple-travel', 'couple-yearbook', 'blog-tangwz', 'blog-lixq', 'couple-moments',
  ]))
})

test('bookshelf exposes three labelled journal volumes without making the planks clickable', () => {
  const decor = buildRoomDecor()
  assert.equal(decor.bookshelf.name, 'nest-bookshelf')
  assert.deepEqual(Object.keys(decor.journalBooks).sort(), ['album', 'daily', 'diary'])
  for (const [section, book] of Object.entries(decor.journalBooks)) {
    assert.equal(book.name, `nest-bookshelf-book-${section}`)
    assert.equal(book.userData.kind, 'book')
    assert.equal(book.userData.interactive, true)
    assert.equal(book.userData.journalSection, section)
    assert.equal(book.userData.shelfBookId, section)
    const label = book.getObjectByName(`${book.name}-label`)
    assert.ok(label?.material.map?.isCanvasTexture)
    assert.equal(label.userData.interactive, true)
    assert.equal(label.userData.kind, 'book')
    assert.equal(label.userData.journalSection, section)
    assert.equal(label.userData.shelfBookId, section)
  }
  assert.equal(decor.bookshelf.userData.interactive, undefined)
  const planks = decor.bookshelf.children.filter((object) => !object.name.startsWith('nest-bookshelf-book-'))
  assert.ok(planks.length >= 6)
  assert.ok(planks.every((object) => !object.userData.interactive))
})

test('all sixteen book covers and spines preserve their distinct picks after scene batching', () => {
  const decor = buildRoomDecor()
  const books = decor.bookshelf.children.filter((object) => object.name.startsWith('nest-bookshelf-book-'))
  assert.equal(books.length, 16)
  const positions = new Map(books.map((book) => [book, book.getWorldPosition(new THREE.Vector3())]))
  assert.ok(batchStaticMeshes(decor.group) > 0)
  for (const book of books) {
    const volume = getShelfBook(book.userData.shelfBookId)
    assert.ok(volume, book.name)
    assert.equal(book.parent, decor.bookshelf)
    assert.ok(book.getWorldPosition(new THREE.Vector3()).distanceTo(positions.get(book)) < 1e-6)
    const label = book.getObjectByName(`${book.name}-label`)
    assert.equal(label.userData.shelfBookId, volume.id)
    assert.equal(label.userData.kind, 'book')
    assert.ok(label.material.map?.isCanvasTexture)
    assert.equal(book.material.color.getHexString(), volume.color.slice(1))
    const position = book.getWorldPosition(new THREE.Vector3())
    const ray = new THREE.Raycaster(position.clone().add(new THREE.Vector3(1, 0, 0)), new THREE.Vector3(-1, 0, 0))
    const hits = ray.intersectObject(decor.bookshelf, true)
    assert.ok(hits.length > 0, volume.id)
    assert.equal(hits[0].object.userData.shelfBookId, volume.id)
    assert.equal(hits[0].object.userData.kind, 'book')
    // The inset page block is visible from above, including on leaning books.
    // It must resolve to its own volume instead of blocking a valid book pick.
    const pages = book.getObjectByName(`${book.name}-pages`)
    assert.ok(pages?.isMesh, volume.id)
    pages.geometry.computeBoundingBox()
    const pageRay = new THREE.Raycaster(
      pages.localToWorld(new THREE.Vector3(0, pages.geometry.boundingBox.max.y + 0.02, 0)),
      new THREE.Vector3(0, -1, 0).transformDirection(pages.matrixWorld),
    )
    const pageHits = pageRay.intersectObject(book, true)
    assert.equal(pageHits[0]?.object, pages, volume.id)
    assert.equal(pageHits[0].object.userData.shelfBookId, volume.id)
    assert.equal(pageHits[0].object.userData.kind, 'book')
    assert.equal(pageHits[0].object.userData.journalSection, book.userData.journalSection)
  }
})

test('clicking a spine sends its book identity without converting records into private API sections', () => {
  const scene = Object.create(NestScene.prototype)
  scene.journalSection = 'diary'
  const selected = []
  scene.activate = (kind) => selected.push({ kind, book: scene.shelfBookId, journal: scene.journalSection })
  for (const volume of SHELF_BOOKS) {
    scene.pointerStart = { id: 1, moved: false }
    scene.pick = () => ({ kind: 'book', object: { userData: { shelfBookId: volume.id } } })
    scene.pointerUp({ pointerId: 1, type: 'pointerup', clientX: 0, clientY: 0 })
    assert.equal(selected.at(-1).book, volume.id)
    assert.equal(selected.at(-1).kind, 'book')
    assert.ok(['diary', 'daily', 'album'].includes(selected.at(-1).journal))
  }
  scene.pointerStart = { id: 1, moved: false }
  scene.pick = () => ({ kind: 'book', object: { userData: {} } })
  scene.pointerUp({ pointerId: 1, type: 'pointerup', clientX: 0, clientY: 0 })
  assert.equal(selected.at(-1).book, 'diary')
  const count = selected.length
  scene.pointerStart = { id: 2, moved: true }
  scene.pointerUp({ pointerId: 2, type: 'pointerup', clientX: 0, clientY: 0 })
  scene.pointerStart = { id: 3, moved: false }
  scene.pointerUp({ pointerId: 3, type: 'pointercancel', clientX: 0, clientY: 0 })
  assert.equal(selected.length, count)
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

test('book binding surfaces do not compete at the same depth and shelf feet meet the floor', () => {
  const decor = buildRoomDecor()
  decor.group.updateWorldMatrix(true, true)
  for (const book of decor.bookshelf.children.filter((object) => object.userData.shelfBookId)) {
    book.geometry.computeBoundingBox()
    const bounds = book.geometry.boundingBox
    // Sample the outside of the binding join, away from triangle edges.
    const ray = new THREE.Raycaster(
      book.localToWorld(new THREE.Vector3(bounds.max.x - 0.022, bounds.max.y * 0.137, bounds.max.z + 0.1)),
      new THREE.Vector3(0, 0, -1).transformDirection(book.matrixWorld),
    )
    const hits = ray.intersectObject(book, false)
    assert.ok(hits.length >= 2, book.userData.shelfBookId)
    assert.ok(hits[1].distance - hits[0].distance > 1e-5, `${book.userData.shelfBookId} binding has coplanar faces`)
  }
  const feet = decor.bookshelf.children.filter((object) => object.geometry?.type === 'CylinderGeometry')
  assert.equal(feet.length, 4)
  const bottomBoard = decor.bookshelf.children.find((object) => object.geometry?.parameters?.height === 0.047)
  assert.ok(bottomBoard)
  const underside = new THREE.Box3().setFromObject(bottomBoard).min.y
  for (const foot of feet) {
    const bounds = new THREE.Box3().setFromObject(foot)
    // buildRoom places the floor's top at y = 0.
    assert.ok(Math.abs(bounds.min.y) < 1e-6, 'shelf foot must touch the floor')
    assert.ok(Math.abs(bounds.max.y - underside) < 1e-6, 'shelf foot must support the bottom board')
  }
})
