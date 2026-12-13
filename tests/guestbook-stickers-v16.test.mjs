import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeStickerPairsV15,
  buildStickerCooccurrenceMatrixV16,
  recommendRelatedStickersV16,
  summarizeStickerStreakLeaderboardV16,
} from '../src/lib/guestbook-stickers-v16.ts'

test('guestbook-stickers-v16: preserves v15 pair analysis', () => {
  const pairs = analyzeStickerPairsV15([
    { content: '你好 [比心] [抱抱]' },
    { content: '再见 [抱抱] [比心]' },
  ])
  assert.equal(pairs.length, 1)
  assert.equal(pairs[0].messageCount, 2)
})

test('guestbook-stickers-v16: recommendRelatedStickersV16 prioritizes co-occurrence and falls back to popular', () => {
  const entries = [
    { content: '[比心] [抱抱]' },
    { content: '[比心] [抱抱]' },
    { content: '[加油] [加油] [加油]' },
  ]

  const recs = recommendRelatedStickersV16('[比心]', entries, { limit: 2 })
  assert.equal(recs.length, 2)
  assert.equal(recs[0].token, '[抱抱]')
  assert.equal(recs[0].reason, 'co-occurrence')
  assert.equal(recs[0].coOccurrenceCount, 2)
  assert.equal(recs[1].token, '[加油]')
  assert.equal(recs[1].reason, 'popular-fallback')

  assert.deepEqual(recommendRelatedStickersV16('', entries), [])
  assert.deepEqual(recommendRelatedStickersV16('[比心]', entries, { limit: 0 }), [])
})

test('guestbook-stickers-v16: buildStickerCooccurrenceMatrixV16 computes partner affinities', () => {
  const matrix = buildStickerCooccurrenceMatrixV16(
    [
      { content: '[比心] [抱抱]' },
      { content: '[比心] [加油]' },
      { content: '[比心]' },
    ],
    { partnerLimit: 2 },
  )

  const heart = matrix.find((item) => item.token === '[比心]')
  assert.ok(heart)
  assert.equal(heart.messageCount, 3)
  assert.equal(heart.partners.length, 2)
  assert.equal(heart.partners[0].count, 1)
  assert.ok(Math.abs(heart.partners[0].affinity - 0.3333) < 0.001)
})

test('guestbook-stickers-v16: summarizeStickerStreakLeaderboardV16 ranks authors by max streak', () => {
  const leaderboard = summarizeStickerStreakLeaderboardV16(
    [
      { author: 'Alice', content: '早安 [比心][比心]' },
      { author: 'Bob', content: '冲呀 [加油][加油][加油]' },
      { author: '', content: '路过 [抱抱]' },
    ],
    { limit: 3 },
  )

  assert.equal(leaderboard.length, 3)
  assert.equal(leaderboard[0].author, 'Bob')
  assert.equal(leaderboard[0].maxStreak, 3)
  assert.equal(leaderboard[0].streakToken, '[加油]')
  assert.equal(leaderboard[1].author, 'Alice')
  assert.equal(leaderboard[1].maxStreak, 2)
  assert.equal(leaderboard[2].author, '匿名')
  assert.equal(leaderboard[2].maxStreak, 0)
})
