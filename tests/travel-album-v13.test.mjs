import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  extractTravelWallPhotos,
  groupTravelPhotosByMonth,
  selectSmartAlbumCover,
  summarizeTravelPhotoTagCloud,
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

test('groupTravelPhotosByMonth groups photos by YYYY-MM sorted newest-first', () => {
  const photos = extractTravelWallPhotos(samplePlaces)
  const clusters = groupTravelPhotosByMonth(photos)

  assert.equal(clusters.length, 2)
  assert.equal(clusters[0].monthKey, '2026-04')
  assert.equal(clusters[0].monthLabel, '2026 年 04 月')
  assert.equal(clusters[0].photoCount, 3)
  assert.equal(clusters[0].captionedCount, 2)
  assert.deepEqual(clusters[0].cities, ['杭州'])
  assert.equal(clusters[0].coverDataUrl, 'data:image/jpeg;base64,a')

  assert.equal(clusters[1].monthKey, '2025-11')
  assert.equal(clusters[1].monthLabel, '2025 年 11 月')
  assert.equal(clusters[1].photoCount, 1)

  assert.deepEqual(groupTravelPhotosByMonth([]), [])
})

test('selectSmartAlbumCover scores favorites, captions, tags, and recency', () => {
  const photos = extractTravelWallPhotos(samplePlaces)

  // Without favorites: p1 (captioned + tagged + newest) wins
  const bestNoFav = selectSmartAlbumCover(photos)
  assert.equal(bestNoFav?.id, 'p1')

  // With p4 favorited: p4 gets +4 and beats p1
  const bestWithFav = selectSmartAlbumCover(photos, new Set(['p4']))
  assert.equal(bestWithFav?.id, 'p4')

  assert.equal(selectSmartAlbumCover([]), null)
})

test('summarizeTravelPhotoTagCloud aggregates tags by frequency and recency', () => {
  const photos = extractTravelWallPhotos(samplePlaces)
  const cloud = summarizeTravelPhotoTagCloud(photos, 2)

  assert.equal(cloud.length, 2)
  assert.equal(cloud[0].tag, '西湖')
  assert.equal(cloud[0].count, 3)
  assert.deepEqual(cloud[0].cities, ['杭州'])
  assert.equal(cloud[0].latestDate, '2026-04-12')

  assert.deepEqual(summarizeTravelPhotoTagCloud([], 5), [])
  assert.deepEqual(summarizeTravelPhotoTagCloud(photos, 0), [])
})

test('TravelPhotoWall.vue integrates v13 monthClusters, smartCoverPhoto, and tagCloudSummary', async () => {
  const vueSrc = await readFile('src/components/travel/TravelPhotoWall.vue', 'utf8')
  assert.match(vueSrc, /groupTravelPhotosByMonth/)
  assert.match(vueSrc, /selectSmartAlbumCover/)
  assert.match(vueSrc, /summarizeTravelPhotoTagCloud/)
  assert.match(vueSrc, /monthClusters\.length/)
  assert.match(vueSrc, /smartCoverPhoto/)
  assert.match(vueSrc, /tagCloudSummary\.length/)
})
