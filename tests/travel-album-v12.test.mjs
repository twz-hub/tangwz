import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  extractTravelWallPhotos,
  buildTravelCityPassports,
  buildTravelMemoryFlashbacks,
  filterTravelPhotosByQuickPreset,
} from '../src/lib/travel-photo-wall.ts'

const samplePlaces = [
  {
    id: 1,
    name: '西湖断桥',
    city: '杭州',
    visited_on: '2026-04-12',
    author: 'tangwz',
    note: '春风拂面 #西湖 #春游',
    photos: [
      { id: 'p1', dataUrl: 'data:image/jpeg;base64,a', caption: '晨雾中的断桥' },
      { id: 'p2', dataUrl: 'data:image/jpeg;base64,b', caption: '' },
    ],
  },
  {
    id: 2,
    name: '九溪烟树',
    city: '杭州',
    visited_on: '2025-04-12',
    author: 'lixq',
    note: '春雨初歇 #西湖 #徒步',
    photos: [
      { id: 'p3', dataUrl: 'data:image/jpeg;base64,c', caption: '九溪石阶' },
    ],
  },
  {
    id: 3,
    name: '鼓浪屿',
    city: '厦门',
    visited_on: '2024-04-20',
    author: 'tangwz',
    note: '海风 #海边',
    photos: [
      { id: 'p4', dataUrl: 'data:image/jpeg;base64,d', caption: '海边日落' },
    ],
  },
]

test('buildTravelCityPassports aggregates city visits, photos, favorites, and tags', () => {
  const photos = extractTravelWallPhotos(samplePlaces)
  const passports = buildTravelCityPassports(photos, new Set(['p1', 'p4']))

  assert.equal(passports.length, 2)
  assert.equal(passports[0].city, '杭州')
  assert.equal(passports[0].visitCount, 2)
  assert.equal(passports[0].photoCount, 3)
  assert.equal(passports[0].favoritedCount, 1)
  assert.equal(passports[0].firstVisit, '2025-04-12')
  assert.equal(passports[0].lastVisit, '2026-04-12')
  assert.deepEqual(passports[0].seasons, ['spring'])
  assert.equal(passports[0].topTags[0], '西湖')

  assert.equal(passports[1].city, '厦门')
  assert.equal(passports[1].visitCount, 1)
  assert.equal(passports[1].photoCount, 1)
  assert.equal(passports[1].favoritedCount, 1)

  assert.deepEqual(buildTravelCityPassports([]), [])
})

test('buildTravelMemoryFlashbacks finds exact-day and same-month memories from past years', () => {
  const photos = extractTravelWallPhotos(samplePlaces)
  const flashbacks = buildTravelMemoryFlashbacks(photos, '2026-04-12')

  assert.equal(flashbacks.length, 2)
  assert.equal(flashbacks[0].yearsAgo, 1)
  assert.equal(flashbacks[0].year, '2025')
  assert.equal(flashbacks[0].matchMode, 'exact-day')
  assert.equal(flashbacks[0].label, '1 年前今日')
  assert.deepEqual(flashbacks[0].cities, ['杭州'])
  assert.equal(flashbacks[0].photos[0].id, 'p3')

  assert.equal(flashbacks[1].yearsAgo, 2)
  assert.equal(flashbacks[1].year, '2024')
  assert.equal(flashbacks[1].matchMode, 'same-month')
  assert.equal(flashbacks[1].label, '2 年前同月')
  assert.deepEqual(flashbacks[1].cities, ['厦门'])

  assert.deepEqual(buildTravelMemoryFlashbacks(photos, 'invalid'), [])
})

test('filterTravelPhotosByQuickPreset filters all, favorited, uncaptioned, and captioned', () => {
  const photos = extractTravelWallPhotos(samplePlaces)
  const favs = new Set(['p1'])

  assert.equal(filterTravelPhotosByQuickPreset(photos, 'all', favs).length, 4)
  assert.deepEqual(
    filterTravelPhotosByQuickPreset(photos, 'favorited', favs).map((p) => p.id),
    ['p1'],
  )
  assert.deepEqual(
    filterTravelPhotosByQuickPreset(photos, 'uncaptioned', favs).map((p) => p.id),
    ['p2'],
  )
  assert.equal(filterTravelPhotosByQuickPreset(photos, 'captioned', favs).length, 3)
})

test('TravelPhotoWall.vue integrates v12 cityPassports and memoryFlashbacks', async () => {
  const vueSrc = await readFile('src/components/travel/TravelPhotoWall.vue', 'utf8')
  assert.match(vueSrc, /buildTravelCityPassports/)
  assert.match(vueSrc, /buildTravelMemoryFlashbacks/)
  assert.match(vueSrc, /cityPassports\.length/)
  assert.match(vueSrc, /memoryFlashbacks\.length/)
})
