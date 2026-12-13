import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  buildTravelCaptionCoverage,
  buildTravelYearSummary,
  extractTravelWallPhotos,
  filterTravelPhotosByKeyword,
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
    author: 'tangwz',
    note: '暖冬',
    photos: [
      { id: 'p5', dataUrl: 'data:image/jpeg;base64,e', caption: '' },
    ],
  },
]

test('buildTravelYearSummary aggregates counts, cities, and captions per year', () => {
  const photos = extractTravelWallPhotos(samplePlaces)
  const summary = buildTravelYearSummary(photos)

  assert.equal(summary.length, 2)
  assert.deepEqual(
    summary.map((s) => s.year),
    ['2026', '2025'],
  )

  const y2026 = summary[0]
  assert.equal(y2026.count, 2)
  assert.equal(y2026.cityCount, 1)
  assert.deepEqual(y2026.cities, ['杭州'])
  assert.equal(y2026.captionedCount, 1)
  assert.equal(y2026.coverDataUrl, 'data:image/jpeg;base64,a')

  const y2025 = summary[1]
  assert.equal(y2025.count, 3)
  assert.equal(y2025.cityCount, 3)
  assert.equal(y2025.captionedCount, 2)

  assert.deepEqual(buildTravelYearSummary([]), [])
})

test('buildTravelCaptionCoverage computes captioned, uncaptioned, and coverageRate', () => {
  const photos = extractTravelWallPhotos(samplePlaces)
  const coverage = buildTravelCaptionCoverage(photos)

  assert.deepEqual(coverage, {
    total: 5,
    captioned: 3,
    uncaptioned: 2,
    coverageRate: 60,
  })

  assert.deepEqual(buildTravelCaptionCoverage([]), {
    total: 0,
    captioned: 0,
    uncaptioned: 0,
    coverageRate: 0,
  })
})

test('filterTravelPhotosByKeyword matches place, city, caption, note, and tags', () => {
  const photos = extractTravelWallPhotos(samplePlaces)

  assert.equal(filterTravelPhotosByKeyword(photos, '').length, 5)
  assert.equal(filterTravelPhotosByKeyword(photos, '   ').length, 5)
  assert.equal(filterTravelPhotosByKeyword(photos, '杭州').length, 2)
  assert.equal(filterTravelPhotosByKeyword(photos, '日落').length, 1)
  assert.equal(filterTravelPhotosByKeyword(photos, '海边').length, 1)
  assert.equal(filterTravelPhotosByKeyword(photos, '红叶').length, 1)
  assert.equal(filterTravelPhotosByKeyword(photos, '不存在').length, 0)
})

test('TravelPhotoWall.vue integrates v17 yearSummary and captionCoverage', async () => {
  const vueSrc = await readFile('src/components/travel/TravelPhotoWall.vue', 'utf8')
  assert.match(vueSrc, /buildTravelYearSummary/)
  assert.match(vueSrc, /buildTravelCaptionCoverage/)
  assert.match(vueSrc, /yearSummary/)
  assert.match(vueSrc, /captionCoverage/)
})
