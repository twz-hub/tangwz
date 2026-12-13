import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  buildTravelCouplePhotoBalance,
  buildTravelSeasonSummary,
  extractTravelWallPhotos,
} from '../src/lib/travel-photo-wall.ts'

const samplePlaces = [
  {
    id: 1,
    name: '西湖断桥',
    city: '杭州',
    visited_on: '2026-04-12',
    author: 'tangwz',
    note: '春风拂面',
    photos: [
      { id: 'p1', dataUrl: 'data:image/jpeg;base64,a', caption: '晨雾中的断桥' },
      { id: 'p2', dataUrl: 'data:image/jpeg;base64,b', caption: '' },
    ],
  },
  {
    id: 2,
    name: '鼓浪屿',
    city: '厦门',
    visited_on: '2025-07-18',
    author: 'lixq',
    note: '海风',
    photos: [
      { id: 'p3', dataUrl: 'data:image/jpeg;base64,c', caption: '海边日落' },
    ],
  },
  {
    id: 3,
    name: '香山',
    city: '北京',
    visited_on: '2025-10-20',
    author: 'lixq',
    note: '红叶',
    photos: [
      { id: 'p4', dataUrl: 'data:image/jpeg;base64,d', caption: '秋色' },
    ],
  },
  {
    id: 4,
    name: '雪乡',
    city: '牡丹江',
    visited_on: '2025-12-25',
    author: 'guest',
    note: '暖冬',
    photos: [
      { id: 'p5', dataUrl: 'data:image/jpeg;base64,e', caption: '雪夜木屋' },
    ],
  },
]

test('buildTravelSeasonSummary aggregates counts and unique cities per season', () => {
  const photos = extractTravelWallPhotos(samplePlaces)
  const summary = buildTravelSeasonSummary(photos)

  assert.equal(summary.length, 4)
  assert.deepEqual(
    summary.map((s) => s.season),
    ['spring', 'summer', 'autumn', 'winter'],
  )

  const bySeason = Object.fromEntries(summary.map((s) => [s.season, s]))
  assert.equal(bySeason.spring.count, 2)
  assert.equal(bySeason.spring.cityCount, 1)
  assert.equal(bySeason.summer.count, 1)
  assert.equal(bySeason.summer.cityCount, 1)
  assert.equal(bySeason.autumn.count, 1)
  assert.equal(bySeason.autumn.cityCount, 1)
  assert.equal(bySeason.winter.count, 1)
  assert.equal(bySeason.winter.cityCount, 1)

  const emptySummary = buildTravelSeasonSummary([])
  assert.equal(emptySummary.length, 4)
  assert.equal(emptySummary.every((s) => s.count === 0 && s.cityCount === 0), true)
})

test('buildTravelCouplePhotoBalance computes author counts and leader', () => {
  const photos = extractTravelWallPhotos(samplePlaces)
  const balance = buildTravelCouplePhotoBalance(photos)

  assert.equal(balance.tangwz, 3)
  assert.equal(balance.lixq, 2)
  assert.equal(balance.other, 0)
  assert.equal(balance.total, 5)
  assert.equal(balance.leader, 'tangwz')

  const emptyBalance = buildTravelCouplePhotoBalance([])
  assert.deepEqual(emptyBalance, {
    tangwz: 0,
    lixq: 0,
    other: 0,
    total: 0,
    leader: 'none',
  })
})

test('TravelPhotoWall.vue integrates v16 seasonSummary and couplePhotoBalance', async () => {
  const vueSrc = await readFile('src/components/travel/TravelPhotoWall.vue', 'utf8')
  assert.match(vueSrc, /buildTravelSeasonSummary/)
  assert.match(vueSrc, /buildTravelCouplePhotoBalance/)
  assert.match(vueSrc, /seasonSummary/)
  assert.match(vueSrc, /couplePhotoBalance/)
})
