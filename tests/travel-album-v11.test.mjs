import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  extractTravelWallPhotos,
  auditTravelPhotoWallCaptions,
  buildTravelAlbumSeasonalDigest,
  applyBatchCaptionPrefix,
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
    visited_on: '2026-10-03',
    author: 'lixq',
    note: '秋叶渐黄 #秋日',
    photos: [
      { id: 'p3', dataUrl: 'data:image/jpeg;base64,c', caption: '晨雾中的断桥' },
      { id: 'p4', dataUrl: 'data:image/jpeg;base64,d', caption: '溪水石阶' },
    ],
  },
  {
    id: 3,
    name: '鼓浪屿',
    city: '厦门',
    visited_on: '2025-07-20',
    author: 'tangwz',
    note: '',
    photos: [
      { id: 'p5', dataUrl: 'data:image/jpeg;base64,e', caption: '海边日落' },
    ],
  },
]

test('auditTravelPhotoWallCaptions computes coverage, uncaptioned IDs, and duplicates', () => {
  const photos = extractTravelWallPhotos(samplePlaces)
  const audit = auditTravelPhotoWallCaptions(photos)

  assert.equal(audit.total, 5)
  assert.equal(audit.captionedCount, 4)
  assert.equal(audit.uncaptionedCount, 1)
  assert.equal(audit.coveragePercent, 80)
  assert.equal(audit.taggedCount, 4)
  assert.equal(audit.untaggedCount, 1)
  assert.deepEqual(audit.uncaptionedPhotoIds, ['p2'])
  assert.equal(audit.duplicateCaptions.length, 1)
  assert.equal(audit.duplicateCaptions[0].caption, '晨雾中的断桥')
  assert.equal(audit.duplicateCaptions[0].count, 2)
  assert.deepEqual(audit.duplicateCaptions[0].photoIds, ['p3', 'p1'])
})

test('auditTravelPhotoWallCaptions handles empty input', () => {
  const audit = auditTravelPhotoWallCaptions([])
  assert.equal(audit.total, 0)
  assert.equal(audit.coveragePercent, 0)
  assert.deepEqual(audit.uncaptionedPhotoIds, [])
  assert.deepEqual(audit.duplicateCaptions, [])
})

test('buildTravelAlbumSeasonalDigest groups by year-season newest first', () => {
  const photos = extractTravelWallPhotos(samplePlaces)
  const digest = buildTravelAlbumSeasonalDigest(photos, new Set(['p1', 'p4']))

  assert.equal(digest.length, 3)
  assert.equal(digest[0].key, '2026-autumn')
  assert.equal(digest[0].seasonLabel, '金秋')
  assert.equal(digest[0].count, 2)
  assert.equal(digest[0].favoritedCount, 1)
  assert.deepEqual(digest[0].cities, ['杭州'])

  assert.equal(digest[1].key, '2026-spring')
  assert.equal(digest[1].seasonLabel, '春日')
  assert.equal(digest[1].count, 2)
  assert.equal(digest[1].favoritedCount, 1)

  assert.equal(digest[2].key, '2025-summer')
  assert.equal(digest[2].seasonLabel, '盛夏')
  assert.deepEqual(digest[2].cities, ['厦门'])
})

test('applyBatchCaptionPrefix prepends prefix immutably and respects onlyEmpty', () => {
  const photos = extractTravelWallPhotos(samplePlaces)
  const updated = applyBatchCaptionPrefix(photos, ['p1', 'p2'], '[杭州行]', { onlyEmpty: true })

  const byId = (list, id) => list.find((p) => p.id === id)
  assert.equal(byId(updated, 'p1').caption, '晨雾中的断桥')
  assert.equal(byId(updated, 'p2').caption, '[杭州行]')
  assert.equal(byId(photos, 'p2').caption, '')

  const updatedAll = applyBatchCaptionPrefix(photos, ['p1', 'p2'], '[杭州行]')
  assert.equal(byId(updatedAll, 'p1').caption, '[杭州行] 晨雾中的断桥')
  assert.equal(byId(updatedAll, 'p2').caption, '[杭州行]')
})

test('TravelPhotoWall.vue integrates auditTravelPhotoWallCaptions', async () => {
  const vueSrc = await readFile('src/components/travel/TravelPhotoWall.vue', 'utf8')
  assert.match(vueSrc, /auditTravelPhotoWallCaptions/)
  assert.match(vueSrc, /captionAudit\.coveragePercent/)
})
