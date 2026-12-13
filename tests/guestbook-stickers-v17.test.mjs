import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyStickerCooldownAndDedupV17,
  buildTrendingStickerLeaderboardV17,
  detectStickerBurstV17,
  filterEntriesBySeasonalPackV17,
  getSeasonalCouplePackV17,
  recommendRelatedStickersV16,
} from '../src/lib/guestbook-stickers-v17.ts'

test('guestbook-stickers-v17: preserves v16 recommendation exports', () => {
  const recs = recommendRelatedStickersV16('[比心]', [{ content: '[比心] [抱抱]' }], { limit: 1 })
  assert.equal(recs.length, 1)
  assert.equal(recs[0].token, '[抱抱]')
})

test('guestbook-stickers-v17: detectStickerBurstV17 detects bursts within sliding window', () => {
  const base = 1_700_000_000_000
  const bursts = detectStickerBurstV17(
    [
      { author: 'Alice', content: '[比心]', createdAt: base },
      { author: 'Bob', content: '[比心]', createdAt: base + 10_000 },
      { author: 'Carol', content: '[比心]', createdAt: base + 25_000 },
      { author: 'Dave', content: '[比心]', createdAt: base + 40_000 },
      { author: 'Eve', content: '[加油]', createdAt: base },
      { author: 'Frank', content: '[加油]', createdAt: base + 120_000 },
    ],
    { windowMs: 60_000, minCount: 3 },
  )

  assert.equal(bursts.length, 1)
  assert.equal(bursts[0].token, '[比心]')
  assert.equal(bursts[0].count, 4)
  assert.equal(bursts[0].uniqueAuthors, 4)
  assert.equal(bursts[0].durationMs, 40_000)
  assert.equal(bursts[0].intensity, 'hot')
})

test('guestbook-stickers-v17: seasonal and couple sticker packs filter entries', () => {
  const coupleDaily = getSeasonalCouplePackV17('couple-daily')
  assert.ok(coupleDaily)
  assert.equal(coupleDaily.isCoupleExclusive, true)
  assert.equal(getSeasonalCouplePackV17('non-existent'), null)

  const entries = [
    { id: 1, content: '春天来了 [加油]' },
    { id: 2, content: '贴贴 [比心]' },
    { id: 3, content: '纯文字' },
  ]

  const coupleMatches = filterEntriesBySeasonalPackV17(entries, { coupleOnly: true })
  assert.equal(coupleMatches.length, 1)
  assert.equal(coupleMatches[0].entry.id, 2)
  assert.deepEqual(coupleMatches[0].matchedTokens, ['[比心]'])

  const springMatches = filterEntriesBySeasonalPackV17(entries, { season: 'spring' })
  assert.equal(springMatches.length, 1)
  assert.equal(springMatches[0].entry.id, 1)
})

test('guestbook-stickers-v17: applyStickerCooldownAndDedupV17 enforces cooldown and deduplication', () => {
  const result = applyStickerCooldownAndDedupV17(
    [
      { author: 'Alice', token: '[比心]', timestamp: 10_000 },
      { author: 'Alice', token: '[比心]', timestamp: 12_000 },
      { author: 'Alice', token: '[抱抱]', timestamp: 13_000 },
      { author: 'Alice', token: '[抱抱]', timestamp: 20_000 },
      { author: 'Bob', token: '[比心]', timestamp: 11_000 },
    ],
    { cooldownMs: 5_000, dedupWindowMs: 30_000 },
  )

  assert.equal(result.accepted.length, 3)
  assert.equal(result.rejected.length, 2)
  assert.equal(result.rejected[0].reason, 'duplicate')
  assert.equal(result.rejected[1].reason, 'cooldown')
})

test('guestbook-stickers-v17: buildTrendingStickerLeaderboardV17 ranks by weighted score', () => {
  const leaderboard = buildTrendingStickerLeaderboardV17(
    [
      { author: 'Alice', content: '[比心] [比心] [比心]' },
      { author: 'Bob', content: '[比心] [比心]' },
      { author: 'Carol', content: '[加油]' },
    ],
    { limit: 2 },
  )

  assert.equal(leaderboard.length, 2)
  assert.equal(leaderboard[0].rank, 1)
  assert.equal(leaderboard[0].token, '[比心]')
  assert.equal(leaderboard[0].trendBadge, 'hot')
  assert.equal(leaderboard[1].rank, 2)
  assert.equal(leaderboard[1].token, '[加油]')
  assert.equal(leaderboard[1].trendBadge, 'steady')
})
