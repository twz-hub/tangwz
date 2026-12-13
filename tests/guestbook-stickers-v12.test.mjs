import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseStickerSegmentsV12,
  analyzeStickerSeasonsV12,
  recommendStickersWithHistoryV12,
} from '../src/lib/guestbook-stickers-v12.ts'

test('guestbook-stickers-v12: parseStickerSegmentsV12 splits text and valid stickers', () => {
  const segments = parseStickerSegmentsV12('早安 [比心] 今天也要加油 [不存在] [抱抱]')
  assert.deepEqual(
    segments.map((seg) => (seg.type === 'text' ? seg.value : seg.token)),
    ['早安 ', '[比心]', ' 今天也要加油 [不存在] ', '[抱抱]'],
  )
  assert.equal(segments[1].type, 'sticker')
  if (segments[1].type === 'sticker') {
    assert.equal(segments[1].sticker.token, '[比心]')
  }
})

test('guestbook-stickers-v12: analyzeStickerSeasonsV12 groups sticker usage by season', () => {
  const breakdown = analyzeStickerSeasonsV12([
    '冬天好冷 [抱抱] [抱抱]',
    '春天来了 [比心]',
  ])
  assert.equal(breakdown.length >= 1, true)
  const totalCount = breakdown.reduce((sum, item) => sum + item.count, 0)
  assert.equal(totalCount, 3)
  assert.equal(breakdown[0].count >= breakdown[breakdown.length - 1].count, true)
})

test('guestbook-stickers-v12: recommendStickersWithHistoryV12 combines text match and history', () => {
  const recommendations = recommendStickersWithHistoryV12(
    '天气好冷想拥抱',
    ['最近常发 [比心]', '再来一个 [比心]'],
    { season: 'winter', limit: 3 },
  )
  assert.equal(recommendations.length, 3)
  assert.equal(recommendations[0].sticker.token, '[抱抱]')
  assert.equal(recommendations[0].reason, 'keyword')
})
