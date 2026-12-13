import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  buildTravelPhotoMilestones,
  extractTravelWallPhotos,
  findOnThisDayTravelPhotos,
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
    visited_on: '2025-04-12',
    author: 'lixq',
    note: '海风',
    photos: [
      { id: 'p3', dataUrl: 'data:image/jpeg;base64,c', caption: '海边日落' },
    ],
  },
  {
    id: 3,
    name: '橘子洲',
    city: '长沙',
    visited_on: '2025-07-18',
    author: 'tangwz',
    note: '盛夏',
    photos: [
      { id: 'p4', dataUrl: 'data:image/jpeg;base64,d', caption: '夏夜湘江' },
    ],
  },
  {
    id: 4,
    name: '香山',
    city: '北京',
    visited_on: '2025-10-20',
    author: 'lixq',
    note: '红叶',
    photos: [
      { id: 'p5', dataUrl: 'data:image/jpeg;base64,e', caption: '秋色' },
    ],
  },
  {
    id: 5,
    name: '雪乡',
    city: '牡丹江',
    visited_on: '2025-12-25',
    author: 'tangwz',
    note: '暖冬',
    photos: [
      { id: 'p6', dataUrl: 'data:image/jpeg;base64,f', caption: '雪夜木屋' },
    ],
  },
]

test('buildTravelPhotoMilestones computes milestone progress and achievement flags', () => {
  const photos = extractTravelWallPhotos(samplePlaces)
  const milestones = buildTravelPhotoMilestones(photos)

  assert.equal(milestones.length, 5)

  const byId = Object.fromEntries(milestones.map((m) => [m.id, m]))
  assert.equal(byId['first-shot'].achieved, true)
  assert.equal(byId['first-shot'].current, 1)
  assert.equal(byId['ten-shots'].achieved, false)
  assert.equal(byId['ten-shots'].current, 6)
  assert.equal(byId['five-cities'].achieved, true)
  assert.equal(byId['five-cities'].current, 5)
  assert.equal(byId['four-seasons'].achieved, true)
  assert.equal(byId['four-seasons'].current, 4)
  assert.equal(byId['story-teller'].achieved, false)
  assert.equal(byId['story-teller'].current, 5)

  const emptyMilestones = buildTravelPhotoMilestones([])
  assert.equal(emptyMilestones.every((m) => !m.achieved && m.current === 0), true)
})

test('findOnThisDayTravelPhotos matches MM-DD across years and sorts newest first', () => {
  const photos = extractTravelWallPhotos(samplePlaces)
  const matches = findOnThisDayTravelPhotos(photos, '2027-04-12')

  assert.equal(matches.length, 3)
  assert.equal(matches[0].visitedOn, '2026-04-12')
  assert.equal(matches[2].visitedOn, '2025-04-12')

  assert.deepEqual(findOnThisDayTravelPhotos(photos, '2026-01-01'), [])
  assert.deepEqual(findOnThisDayTravelPhotos(photos, 'invalid-date'), [])
  assert.deepEqual(findOnThisDayTravelPhotos([], '2026-04-12'), [])
})

test('TravelPhotoWall.vue integrates v15 photoMilestones and onThisDayPhotos', async () => {
  const vueSrc = await readFile('src/components/travel/TravelPhotoWall.vue', 'utf8')
  assert.match(vueSrc, /buildTravelPhotoMilestones/)
  assert.match(vueSrc, /findOnThisDayTravelPhotos/)
  assert.match(vueSrc, /photoMilestones/)
  assert.match(vueSrc, /onThisDayPhotos/)
})
