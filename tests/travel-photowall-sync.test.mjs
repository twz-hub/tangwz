import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const travelViewPath = resolve('src/views/TravelView.vue')
const photoWallPath = resolve('src/components/travel/TravelPhotoWall.vue')

test('TravelView passes linkedCity and sync handlers to TravelPhotoWall', () => {
  const src = readFileSync(travelViewPath, 'utf8')
  assert.match(src, /const LINKED_CITY_KEY = 'tangwz:travel-linked-city'/)
  assert.match(src, /:linked-city="linkedCity"/)
  assert.match(src, /@update:linked-city="setLinkedCity\(\$event\)"/)
  assert.match(src, /@switch-to-plans="tab = 'plans'"/)
})

test('TravelPhotoWall accepts linkedCity prop, syncs cityFilter, and renders linkage empty-state guide', () => {
  const src = readFileSync(photoWallPath, 'utf8')
  assert.match(src, /linkedCity\?: string/)
  assert.match(src, /'update:linkedCity': \[city: string\]/)
  assert.match(src, /switchToPlans: \[\]/)
  assert.match(src, /watch\(\(\) => props\.linkedCity/)
  assert.match(src, /watch\(cityFilter/)
  assert.match(src, /class="tpw-linkage-empty"/)
  assert.match(src, /已联动城市/)
  assert.match(src, /清除筛选 \/ 查看全部照片/)
  assert.match(src, /切回行程时间线/)
})
