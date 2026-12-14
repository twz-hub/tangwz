import assert from 'node:assert/strict'
import test from 'node:test'

import {
  collectAlbumPhotos,
  filterAlbumPhotos,
  formatAlbumDate,
} from '../src/lib/coupleAlbum.ts'

test('collectAlbumPhotos flattens images from moments and skips empty entries', () => {
  const moments = [
    { id: 1, author: 'Tangwz', content: '无图', images: [], created_at: 1700000000000 },
    { id: 2, author: 'Lixq', content: '周末散步', images: ['a.jpg', '', 'b.jpg'], created_at: 1700000100000 },
    { id: 3, author: 'Tangwz', content: '晚霞', images: ['c.jpg'], created_at: 1700000200000 },
  ]

  const photos = collectAlbumPhotos(moments)
  assert.equal(photos.length, 3)
  assert.deepEqual(
    photos.map((p) => ({ src: p.src, momentId: p.momentId, author: p.author })),
    [
      { src: 'a.jpg', momentId: 2, author: 'Lixq' },
      { src: 'b.jpg', momentId: 2, author: 'Lixq' },
      { src: 'c.jpg', momentId: 3, author: 'Tangwz' },
    ],
  )
})

test('filterAlbumPhotos filters case-insensitively by author', () => {
  const photos = [
    { src: 'a.jpg', momentId: 1, author: 'Tangwz', content: '', createdAt: 1 },
    { src: 'b.jpg', momentId: 2, author: 'Lixq', content: '', createdAt: 2 },
  ]

  assert.equal(filterAlbumPhotos(photos, 'all').length, 2)
  assert.deepEqual(filterAlbumPhotos(photos, 'tangwz').map((p) => p.src), ['a.jpg'])
  assert.deepEqual(filterAlbumPhotos(photos, 'lixq').map((p) => p.src), ['b.jpg'])
})

test('formatAlbumDate formats valid timestamps as YYYY-MM-DD and handles invalid values', () => {
  const ts = new Date(2026, 4, 9).getTime()
  assert.equal(formatAlbumDate(ts), '2026-05-09')
  assert.equal(formatAlbumDate(Number.NaN), '')
})
