import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  buildTravelPhotoActivityCalendar,
  extractTravelWallPhotos,
  pickRandomTravelPhoto,
  summarizeTravelPhotoInsights,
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
    visited_on: '2026-04-02',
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
    visited_on: '2025-11-20',
    author: 'tangwz',
    note: '海风 #海边',
    photos: [
      { id: 'p4', dataUrl: 'data:image/jpeg;base64,d', caption: '海边日落' },
    ],
  },
]

test('buildTravelPhotoActivityCalendar builds 12-month heat matrix for target year', () => {
  const photos = extractTravelWallPhotos(samplePlaces)
  const cal = buildTravelPhotoActivityCalendar(photos, '2026')

  assert.equal(cal.year, '2026')
  assert.deepEqual(cal.availableYears, ['2026', '2025'])
  assert.equal(cal.months.length, 12)
  assert.equal(cal.maxCount, 3)

  const apr = cal.months[3]
  assert.equal(apr.month, '04')
  assert.equal(apr.count, 3)
  assert.equal(apr.level, 3)
  assert.deepEqual(apr.cities, ['杭州'])

  const jan = cal.months[0]
  assert.equal(jan.count, 0)
  assert.equal(jan.level, 0)

  const emptyCal = buildTravelPhotoActivityCalendar([])
  assert.equal(emptyCal.months.length, 12)
  assert.equal(emptyCal.maxCount, 0)
})

test('summarizeTravelPhotoInsights computes caption rate, favorites, top city/season, and author breakdown', () => {
  const photos = extractTravelWallPhotos(samplePlaces)
  const insights = summarizeTravelPhotoInsights(photos, new Set(['p1', 'p4']))

  assert.equal(insights.totalCount, 4)
  assert.equal(insights.captionedCount, 3)
  assert.equal(insights.uncaptionedCount, 1)
  assert.equal(insights.captionRate, 75)
  assert.equal(insights.favoritedCount, 2)
  assert.equal(insights.topCity, '杭州')
  assert.equal(insights.topSeason, 'spring')
  assert.deepEqual(insights.byAuthor.tangwz, { count: 3, captioned: 2 })
  assert.deepEqual(insights.byAuthor.lixq, { count: 1, captioned: 1 })

  const emptyInsights = summarizeTravelPhotoInsights([])
  assert.equal(emptyInsights.totalCount, 0)
  assert.equal(emptyInsights.captionRate, 0)
  assert.equal(emptyInsights.topSeason, null)
})

test('pickRandomTravelPhoto handles empty, single, and excludeKey avoidance', () => {
  assert.equal(pickRandomTravelPhoto([]), null)

  const photos = extractTravelWallPhotos(samplePlaces)
  const single = pickRandomTravelPhoto([photos[0]])
  assert.equal(single?.photo.id, 'p1')
  assert.equal(single?.index, 0)

  const picked = pickRandomTravelPhoto(photos, 'p1', () => 0)
  assert.ok(picked)
  assert.notEqual(picked.photo.id, 'p1')
})

test('TravelPhotoWall.vue integrates v14 activityCalendar, photoInsights, onlyUncaptioned, and handleRandomWalk', async () => {
  const vueSrc = await readFile('src/components/travel/TravelPhotoWall.vue', 'utf8')
  assert.match(vueSrc, /buildTravelPhotoActivityCalendar/)
  assert.match(vueSrc, /summarizeTravelPhotoInsights/)
  assert.match(vueSrc, /pickRandomTravelPhoto/)
  assert.match(vueSrc, /onlyUncaptioned/)
  assert.match(vueSrc, /handleRandomWalk/)
})
