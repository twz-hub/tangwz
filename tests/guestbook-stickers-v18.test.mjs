import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildAuthorStickerAffinityV18,
  buildStickerDigestV18,
  computeStickerMomentumV18,
  detectStickerBurstV17,
  evaluatePackCompletionV18,
  recommendRelatedStickersV16,
} from '../src/lib/guestbook-stickers-v18.ts'

test('guestbook-stickers-v18: preserves v16 and v17 exports', () => {
  const recs = recommendRelatedStickersV16('[比心]', [{ content: '[比心] [抱抱]' }], { limit: 1 })
  assert.equal(recs.length, 1)
  assert.equal(recs[0].token, '[抱抱]')

  const base = 1_700_000_000_000
  const bursts = detectStickerBurstV17(
    [
      { author: 'Alice', content: '[比心]', createdAt: base },
      { author: 'Bob', content: '[比心]', createdAt: base + 1_000 },
      { author: 'Carol', content: '[比心]', createdAt: base + 2_000 },
    ],
    { windowMs: 10_000, minCount: 3 },
  )
  assert.equal(bursts.length, 1)
  assert.equal(bursts[0].token, '[比心]')
})

test('guestbook-stickers-v18: computeStickerMomentumV18 applies exponential decay and tiers', () => {
  const now = 1_700_000_000_000
  const halfLifeMs = 10_000

  const stats = computeStickerMomentumV18(
    [
      { author: 'Alice', content: '[比心] [比心] [比心]', createdAt: now },
      { author: 'Bob', content: '[抱抱]', createdAt: now },
      { author: 'Carol', content: '[加油]', createdAt: now - halfLifeMs },
      { author: 'Dave', content: '[晚安]', createdAt: 'invalid-date' },
    ],
    { nowMs: now, halfLifeMs },
  )

  assert.equal(stats.length, 3)
  assert.equal(stats[0].token, '[比心]')
  assert.equal(stats[0].rawCount, 3)
  assert.equal(stats[0].decayedScore, 3)
  assert.equal(stats[0].momentumTier, 'surging')

  assert.equal(stats[1].token, '[抱抱]')
  assert.equal(stats[1].decayedScore, 1)
  assert.equal(stats[1].momentumTier, 'active')

  assert.equal(stats[2].token, '[加油]')
  assert.equal(stats[2].decayedScore, 0.5)
  assert.equal(stats[2].momentumTier, 'cooling')
})

test('guestbook-stickers-v18: buildAuthorStickerAffinityV18 computes author profile and couple ratio', () => {
  const entries = [
    { author: 'Tangwz', content: '[比心] [抱抱] [比心]' },
    { author: 'Tangwz', content: '[加油]' },
    { author: 'Lixq', content: '[亲亲]' },
    { content: '[晚安]' },
  ]

  const tangwz = buildAuthorStickerAffinityV18('Tangwz', entries, { topN: 2 })
  assert.equal(tangwz.author, 'Tangwz')
  assert.equal(tangwz.totalStickers, 4)
  assert.equal(tangwz.uniqueStickers, 3)
  assert.equal(tangwz.diversityScore, 0.75)
  assert.equal(tangwz.couplePackRatio, 0.75)
  assert.equal(tangwz.favoriteTokens.length, 2)
  assert.equal(tangwz.favoriteTokens[0].token, '[比心]')
  assert.equal(tangwz.favoriteTokens[0].count, 2)

  const anon = buildAuthorStickerAffinityV18('', entries)
  assert.equal(anon.author, '匿名')
  assert.equal(anon.totalStickers, 1)
  assert.equal(anon.couplePackRatio, 0)
})

test('guestbook-stickers-v18: evaluatePackCompletionV18 tracks pack progress globally and per author', () => {
  const entries = [
    { author: 'Alice', content: '[比心] [抱抱] [亲亲]' },
    { author: 'Bob', content: '[樱花] [春风]' },
  ]

  const globalPacks = evaluatePackCompletionV18(entries)
  assert.equal(globalPacks[0].packId, 'couple-daily')
  assert.equal(globalPacks[0].isComplete, false)
  assert.equal(globalPacks[0].completionRatio, 0.5)
  assert.deepEqual(globalPacks[0].missingTokens, ['[亲亲]', '[贴贴]'])

  const spring = globalPacks.find((p) => p.packId === 'spring-bloom')
  assert.ok(spring)
  assert.equal(spring.isComplete, false)
  assert.deepEqual(spring.missingTokens, ['[樱花]', '[春风]', '[加油]'])

  const bobPacks = evaluatePackCompletionV18(entries, { author: 'Bob' })
  const bobCouple = bobPacks.find((p) => p.packId === 'couple-daily')
  assert.ok(bobCouple)
  assert.equal(bobCouple.completionRatio, 0)
})

test('guestbook-stickers-v18: buildStickerDigestV18 aggregates momentum, bursts, and completed packs', () => {
  const base = 1_700_000_000_000
  const digest = buildStickerDigestV18(
    [
      { author: 'Alice', content: '[比心] [抱抱]', createdAt: base },
      { author: 'Bob', content: '[比心] [晚安]', createdAt: base + 1_000 },
      { author: 'Carol', content: '[比心] [加油]', createdAt: base + 2_000 },
    ],
    { nowMs: base + 2_000, burstWindowMs: 10_000, burstMinCount: 3 },
  )

  assert.equal(digest.totalEntries, 3)
  assert.equal(digest.totalStickers, 6)
  assert.equal(digest.uniqueStickers, 4)
  assert.equal(digest.topMomentum[0].token, '[比心]')
  assert.equal(digest.activeBursts.length, 1)
  assert.equal(digest.activeBursts[0].token, '[比心]')
  assert.deepEqual(digest.completedPacks, [])
})
