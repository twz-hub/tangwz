import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  buildTravelCityComparison,
  buildTravelStorylineArc,
  extractTravelWallPhotos,
  formatTravelAlbumComparisonMarkdown,
} from '../src/lib/travel-photo-wall.ts'

const samplePlaces = [
  {
    id: 1,
    name: '西湖断桥',
    city: '杭州',
    visited_on: '2026-04-12',
    author: 'tangwz',
    note: '春风拂面 #西湖',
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
    note: '海风 #海边',
    photos: [
      { id: 'p3', dataUrl: 'data:image/jpeg;base64,c', caption: '海边日落' },
    ],
  },
  {
    id: 3,
    name: '灵隐寺',
    city: '杭州',
    visited_on: '2026-05-01',
    author: 'lixq',
    note: '静谧',
    photos: [
      { id: 'p4', dataUrl: 'data:image/jpeg;base64,d', caption: '古刹' },
    ],
  },
]

test('buildTravelCityComparison aggregates per-city counts, authors, places, and limit', () => {
  const photos = extractTravelWallPhotos(samplePlaces)
  const comparison = buildTravelCityComparison(photos)

  assert.equal(comparison.length, 2)
  assert.equal(comparison[0].city, '杭州')
  assert.equal(comparison[0].photoCount, 3)
  assert.equal(comparison[0].placeCount, 2)
  assert.equal(comparison[0].captionedCount, 2)
  assert.equal(comparison[0].tangwzCount, 2)
  assert.equal(comparison[0].lixqCount, 1)
  assert.equal(comparison[0].latestDate, '2026-05-01')

  assert.equal(comparison[1].city, '厦门')
  assert.equal(comparison[1].photoCount, 1)
  assert.equal(comparison[1].placeCount, 1)
  assert.equal(comparison[1].lixqCount, 1)

  const limited = buildTravelCityComparison(photos, 1)
  assert.equal(limited.length, 1)
  assert.equal(limited[0].city, '杭州')

  assert.deepEqual(buildTravelCityComparison([]), [])
})

test('buildTravelStorylineArc orders stops chronologically and respects maxStops', () => {
  const photos = extractTravelWallPhotos(samplePlaces)
  const arc = buildTravelStorylineArc(photos)

  assert.equal(arc.totalPhotos, 4)
  assert.equal(arc.totalCities, 2)
  assert.deepEqual(arc.dateRange, { start: '2025-07-18', end: '2026-05-01' })
  assert.deepEqual(
    arc.stops.map((s) => s.placeName),
    ['鼓浪屿', '西湖断桥', '灵隐寺'],
  )
  assert.equal(arc.stops[1].photoCount, 2)
  assert.equal(arc.stops[1].leadCaption, '晨雾中的断桥')

  const capped = buildTravelStorylineArc(photos, 2)
  assert.equal(capped.stops.length, 2)
  assert.deepEqual(
    capped.stops.map((s) => s.placeName),
    ['鼓浪屿', '西湖断桥'],
  )

  assert.deepEqual(buildTravelStorylineArc([]), {
    totalPhotos: 0,
    totalCities: 0,
    dateRange: { start: '', end: '' },
    stops: [],
  })
})

test('formatTravelAlbumComparisonMarkdown formats empty and populated albums', () => {
  const emptyMd = formatTravelAlbumComparisonMarkdown([])
  assert.match(emptyMd, /暂无照片记录/)

  const photos = extractTravelWallPhotos(samplePlaces)
  const md = formatTravelAlbumComparisonMarkdown(photos, '双人旅行报告')
  assert.match(md, /^# 双人旅行报告/)
  assert.match(md, /## 城市对比/)
  assert.match(md, /\*\*杭州\*\*：3 张（2 处足迹/)
  assert.match(md, /## 故事线/)
  assert.match(md, /2025-07-18 · 厦门 · 鼓浪屿/)
})

test('TravelPhotoWall.vue integrates v18 cityComparison and storylineArc', async () => {
  const vueSrc = await readFile('src/components/travel/TravelPhotoWall.vue', 'utf8')
  assert.match(vueSrc, /buildTravelCityComparison/)
  assert.match(vueSrc, /buildTravelStorylineArc/)
  assert.match(vueSrc, /cityComparison/)
  assert.match(vueSrc, /storylineArc/)
})
