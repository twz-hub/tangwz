import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeStickerPairsV15,
  computeStickerEngagementV15,
  detectStickerCombosV14,
  summarizeStickerSeasonsV15,
} from '../src/lib/guestbook-stickers-v15.ts'

test('guestbook-stickers-v15: preserves v14 combo detection', () => {
  const report = detectStickerCombosV14('早安[比心][比心]加油[抱抱]')
  assert.equal(report.totalCount, 3)
  assert.equal(report.uniqueCount, 2)
  assert.equal(report.maxStreak, 2)
})

test('guestbook-stickers-v15: analyzeStickerPairsV15 finds co-occurring sticker pairs', () => {
  const pairs = analyzeStickerPairsV15(
    [
      { content: '你好 [比心] [抱抱]' },
      { content: '再见 [抱抱] [比心] [比心]' },
      { content: '单独 [比心]' },
    ],
    { limit: 3 },
  )

  assert.equal(pairs.length, 1)
  assert.deepEqual(pairs[0].pair, ['[抱抱]', '[比心]'])
  assert.equal(pairs[0].messageCount, 2)
})

test('guestbook-stickers-v15: summarizeStickerSeasonsV15 computes season shares', () => {
  const seasons = summarizeStickerSeasonsV15([
    { content: '[比心][比心]' },
    { content: '[抱抱]' },
    { content: '纯文字' },
  ])

  assert.ok(seasons.length >= 1)
  const totalShare = seasons.reduce((sum, s) => sum + s.share, 0)
  assert.ok(Math.abs(totalShare - 100) < 0.5)

  assert.deepEqual(summarizeStickerSeasonsV15([{ content: '无贴纸' }]), [])
})

test('guestbook-stickers-v15: computeStickerEngagementV15 calculates engagement metrics', () => {
  const report = computeStickerEngagementV15([
    { content: '你好 [比心][比心]' },
    { content: '早安 [抱抱]' },
    { content: '纯文字' },
    { content: '也是纯文字' },
  ])

  assert.equal(report.totalMessages, 4)
  assert.equal(report.messagesWithStickers, 2)
  assert.equal(report.stickerRate, 0.5)
  assert.equal(report.totalStickers, 3)
  assert.equal(report.avgStickersPerMessage, 0.75)
  assert.ok(report.topSeason !== null)

  const empty = computeStickerEngagementV15([])
  assert.equal(empty.totalMessages, 0)
  assert.equal(empty.topSeason, null)
})
