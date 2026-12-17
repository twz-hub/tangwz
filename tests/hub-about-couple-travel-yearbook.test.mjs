import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8')

test('HubView stays a minimal paired-card portal without extra dashboard badges', () => {
  const src = read('src/views/HubView.vue')
  assert.match(src, /class="profiles"/)
  assert.match(src, /class="profile-card glass spotlight"/)
  assert.match(src, /to="\/love"/)
  assert.doesNotMatch(src, /daysTogether|hub-milestone|HubWidgetsBar|HubDataCards|HubCommandBar/)
})

test('AboutView includes design principles section', () => {
  const src = read('src/views/AboutView.vue')
  assert.match(src, /设计原则/)
  assert.match(src, /class="principles-grid"/)
})

test('CoupleView composes author and photo filters with the loaded archive projection', () => {
  const src = read('src/views/CoupleView.vue')
  assert.match(src, /authorFilter/)
  assert.match(src, /photosOnly/)
  assert.match(src, /projectMomentArchive\(moments\.value/)
  assert.match(src, /author: authorFilter\.value/)
  assert.match(src, /photosOnly: photosOnly\.value/)
  assert.match(src, /CoupleMomentArchive/)
})

test('TravelRouteAtlas supports zoom, step navigation, and keyboard arrows', () => {
  const src = read('src/components/TravelRouteAtlas.vue')
  assert.match(src, /class="atlas-zoom"/)
  assert.match(src, /function stepNode/)
  assert.match(src, /function onNodeKeydown/)
  assert.match(src, /ArrowRight/)
})

test('YearbookView includes month timeline navigation', () => {
  const src = read('src/views/YearbookView.vue')
  assert.match(src, /monthTimeline/)
  assert.match(src, /monthFilter/)
  assert.match(src, /aria-label="月份时间线"/)
})
