import test from 'node:test'
import assert from 'node:assert/strict'

import {
  parseGuestbookStickers,
  detectStickerBurst,
  computeAuthorStickerAffinity,
  computeTrendingStickerWindow,
  checkAuthorStickerRateLimit,
  analyzeStickerCoOccurrence,
  computeStickerDiversityScore,
  suggestReplyStickersForMessage,
  computeStickerPackCompletion,
  analyzeStickerSpamScore,
  computeThreadStickerMoodBalance,
  buildStickerUsageTimeline,
  detectStickerEchoChamber,
  rankStickerCombosForThread,
  rankStickersByRecencyAndFrequency,
  computeStickerPackAvailability,
  summarizeStickerUsageByHour,
  filterMessagesByStickerCategory,
} from '../src/lib/guestbook-stickers.ts'

test('parseGuestbookStickers splits text and sticker tokens', () => {
  const parts = parseGuestbookStickers('你好 [抱抱] 呀 [比心]')
  assert.equal(parts.length, 4)
  assert.equal(parts[0].type, 'text')
  assert.equal(parts[1].type, 'sticker')
  assert.equal(parts[1].sticker.key, '抱抱')
})

test('detectStickerBurst detects consecutive repeated stickers and ignores singletons', () => {
  const res = detectStickerBurst('加油 [抱抱][抱抱][抱抱] 谢谢 [比心] [撒花] [撒花]')
  assert.equal(res.hasBurst, true)
  assert.equal(res.bursts.length, 2)
  assert.equal(res.bursts[0].token, '[抱抱]')
  assert.equal(res.bursts[0].count, 3)
  assert.equal(res.bursts[1].token, '[撒花]')
  assert.equal(res.bursts[1].count, 2)
  assert.equal(res.totalBurstStickers, 5)

  const none = detectStickerBurst('只有单个 [抱抱] 和文字 [比心]')
  assert.equal(none.hasBurst, false)
  assert.equal(none.totalBurstStickers, 0)
})

test('computeAuthorStickerAffinity summarizes author favorite stickers and dominant category', () => {
  const messages = [
    { nickname: 'Alice', content: '[抱抱] [比心] [抱抱]' },
    { nickname: 'alice ', content: '[贴贴]' },
    { nickname: 'Bob', content: '[撒花] [干杯]' },
  ]
  const affinity = computeAuthorStickerAffinity(messages, 'Alice', 2)
  assert.equal(affinity.totalStickers, 4)
  assert.equal(affinity.dominantCategory, 'warm')
  assert.equal(affinity.topStickers[0].token, '[抱抱]')
  assert.equal(affinity.topStickers[0].count, 2)
})

test('computeTrendingStickerWindow filters messages by time window', () => {
  const now = 1_700_000_000_000
  const messages = [
    { content: '[撒花] [撒花]', createdAt: now - 10_000 },
    { content: '[比心]', createdAt: now - 20_000 },
    { content: '[晚安] [晚安] [晚安]', createdAt: now - 100_000_000 },
  ]
  const trending = computeTrendingStickerWindow(messages, { nowMs: now, windowMs: 60_000, topN: 3 })
  assert.equal(trending.length, 2)
  assert.equal(trending[0].token, '[撒花]')
  assert.equal(trending[0].count, 2)
})

test('checkAuthorStickerRateLimit enforces sliding window limits', () => {
  const now = 100_000
  const underLimit = checkAuthorStickerRateLimit([90_000, 95_000], now, {
    windowMs: 60_000,
    maxInWindow: 3,
  })
  assert.equal(underLimit.allowed, true)
  assert.equal(underLimit.remaining, 1)
  assert.equal(underLimit.resetInMs, 0)

  const atLimit = checkAuthorStickerRateLimit([50_000, 80_000, 95_000], now, {
    windowMs: 60_000,
    maxInWindow: 3,
  })
  assert.equal(atLimit.allowed, false)
  assert.equal(atLimit.remaining, 0)
  assert.equal(atLimit.resetInMs, 10_000)
})

test('analyzeStickerCoOccurrence counts unique sticker pairs per message and respects minCount/topN', () => {
  const messages = [
    { content: '[抱抱] [抱抱] [比心]' },
    { content: '[抱抱] [比心] [贴贴]' },
    { content: '[撒花] [干杯]' },
    { content: '纯文本没有表情' },
  ]
  const pairs = analyzeStickerCoOccurrence(messages, { minCount: 2, topN: 3 })
  assert.equal(pairs.length, 1)
  assert.deepEqual(pairs[0].pair, ['[抱抱]', '[比心]'])
  assert.equal(pairs[0].count, 2)

  const allPairs = analyzeStickerCoOccurrence(messages, { minCount: 1, topN: 10 })
  assert.equal(allPairs.length, 4)
})

test('computeStickerDiversityScore scores balanced categories higher than single-category usage', () => {
  const empty = computeStickerDiversityScore([{ content: 'hello' }])
  assert.equal(empty.totalStickers, 0)
  assert.equal(empty.diversityScore, 0)

  const singleCat = computeStickerDiversityScore([{ content: '[抱抱] [比心] [贴贴]' }])
  assert.equal(singleCat.activeCategories, 1)
  assert.equal(singleCat.diversityScore, 0)

  const balanced = computeStickerDiversityScore([
    { content: '[抱抱] [撒花]' },
    { content: '[打卡] [害羞]' },
  ])
  assert.equal(balanced.totalStickers, 4)
  assert.equal(balanced.uniqueStickers, 4)
  assert.equal(balanced.activeCategories, 4)
  assert.equal(balanced.diversityScore, 100)
})

test('suggestReplyStickersForMessage excludes already-used stickers by default and respects mood', () => {
  const suggestions = suggestReplyStickersForMessage('祝你们周年快乐 [撒花]', { limit: 3 })
  assert.equal(suggestions.length, 3)
  assert.equal(suggestions.some((s) => s.token === '[撒花]'), false)

  const includingUsed = suggestReplyStickersForMessage('祝你们周年快乐 [撒花]', {
    limit: 3,
    excludeUsed: false,
  })
  assert.equal(includingUsed.length, 3)
  assert.equal(includingUsed[0].token, '[撒花]')
})

test('computeStickerPackCompletion tracks unlocked tokens and missing tokens per category', () => {
  const empty = computeStickerPackCompletion([])
  assert.equal(empty.unlockedCount, 0)
  assert.equal(empty.completionPct, 0)
  assert.equal(empty.isAllUnlocked, false)
  assert.equal(empty.byCategory.warm.unlocked, 0)

  const partial = computeStickerPackCompletion([
    '[抱抱]',
    '[不存在]',
    { content: '开心 [比心] [撒花] [害羞]' },
    { content: null },
  ])
  assert.equal(partial.totalStickersInCatalog, 14)
  assert.equal(partial.unlockedCount, 4)
  assert.equal(partial.byCategory.warm.unlocked, 2)
  assert.equal(partial.byCategory.warm.completionPct, 50)
  assert.deepEqual(partial.byCategory.warm.missingTokens, ['[贴贴]', '[摸头]'])
  assert.equal(partial.byCategory.celebrate.unlocked, 1)
  assert.equal(partial.byCategory.kaomoji.unlocked, 1)
})

test('analyzeStickerSpamScore flags excessive stickers, bursts, and sticker-only floods', () => {
  const normal = analyzeStickerSpamScore('今天天气真好 [比心] [撒花]')
  assert.equal(normal.riskLevel, 'normal')
  assert.equal(normal.spamScore, 0)
  assert.deepEqual(normal.reasons, [])

  const flood = analyzeStickerSpamScore('[抱抱][抱抱][抱抱][抱抱][比心][撒花][打卡]')
  assert.equal(flood.totalStickers, 7)
  assert.equal(flood.maxBurstLength, 4)
  assert.equal(flood.textLength, 0)
  assert.equal(flood.riskLevel, 'high')
  assert.equal(flood.reasons.includes('excessive-stickers'), true)
  assert.equal(flood.reasons.includes('burst-repeat'), true)
  assert.equal(flood.reasons.includes('sticker-only-flood'), true)
})

test('computeThreadStickerMoodBalance identifies underrepresented categories and balance ratio', () => {
  const empty = computeThreadStickerMoodBalance([{ content: '纯文本' }])
  assert.equal(empty.totalStickers, 0)
  assert.equal(empty.dominantCategory, null)
  assert.equal(empty.balanceRatio, 0)
  assert.equal(empty.recommendedCategory, 'warm')

  const skewed = computeThreadStickerMoodBalance([
    { content: '[抱抱] [比心] [贴贴]' },
    { content: '[撒花]' },
  ])
  assert.equal(skewed.dominantCategory, 'warm')
  assert.deepEqual(skewed.underrepresentedCategories, ['daily', 'kaomoji'])
  assert.equal(skewed.recommendedCategory, 'daily')
  assert.equal(skewed.balanceRatio > 0 && skewed.balanceRatio < 1, true)

  const balanced = computeThreadStickerMoodBalance([
    { content: '[抱抱] [撒花] [打卡] [害羞]' },
  ])
  assert.equal(balanced.balanceRatio, 1)
})

test('buildStickerUsageTimeline groups messages into chronological buckets and skips invalid timestamps', () => {
  const bucketMs = 3_600_000
  const base = 1_700_000_000_000
  const timeline = buildStickerUsageTimeline(
    [
      { content: '[抱抱] [比心]', createdAt: base + 10_000 },
      { content: '[抱抱]', createdAt: base + 20_000 },
      { content: '[撒花]', createdAt: base + bucketMs + 10_000 },
      { content: '纯文本', createdAt: base + 30_000 },
      { content: '[晚安]', createdAt: 'not-a-date' },
    ],
    bucketMs,
  )

  assert.equal(timeline.length, 2)
  assert.equal(timeline[0].messageCount, 2)
  assert.equal(timeline[0].totalStickers, 3)
  assert.equal(timeline[0].topToken, '[抱抱]')
  assert.equal(timeline[1].messageCount, 1)
  assert.equal(timeline[1].topToken, '[撒花]')
})

test('detectStickerEchoChamber flags threads dominated by a single token or category', () => {
  const empty = detectStickerEchoChamber([{ content: 'hello' }])
  assert.equal(empty.isEchoChamber, false)
  assert.equal(empty.totalStickers, 0)

  const echo = detectStickerEchoChamber([
    { content: '[抱抱] [比心] [贴贴]' },
    { content: '[撒花]' },
  ])
  assert.equal(echo.isEchoChamber, true)
  assert.equal(echo.dominantCategory, 'warm')
  assert.equal(echo.dominantCategoryShare, 0.75)

  const diverse = detectStickerEchoChamber([
    { content: '[抱抱] [撒花] [打卡] [害羞]' },
  ])
  assert.equal(diverse.isEchoChamber, false)
  assert.equal(diverse.dominantCategoryShare, 0.25)
})

test('rankStickerCombosForThread ranks recurring multi-sticker combos', () => {
  const combos = rankStickerCombosForThread(
    [
      { content: '[比心] [抱抱]' },
      { content: '[抱抱] [比心] [抱抱]' },
      { content: '[撒花] [干杯] [好运]' },
      { content: '[打卡]' },
    ],
    2,
  )

  assert.equal(combos.length, 2)
  assert.deepEqual(combos[0].tokens, ['[抱抱]', '[比心]'])
  assert.equal(combos[0].count, 2)
  assert.equal(combos[1].count, 1)
})

test('rankStickersByRecencyAndFrequency weights recent stickers higher than stale ones', () => {
  const now = 1_700_000_000_000
  const halfLifeMs = 1_000_000
  const ranked = rankStickersByRecencyAndFrequency(
    [
      { content: '[抱抱] [抱抱]', createdAt: now - 10 * halfLifeMs },
      { content: '[比心]', createdAt: now - 1_000 },
    ],
    { nowMs: now, halfLifeMs, topN: 3 },
  )
  assert.equal(ranked.length, 2)
  assert.equal(ranked[0].token, '[比心]')
  assert.ok(ranked[0].score > ranked[1].score)
})

test('computeStickerPackAvailability reports unlocked, missing, and readiness percentage', () => {
  const availability = computeStickerPackAvailability(['[抱抱]', '[比心]', '[贴贴]'])
  assert.equal(availability.length, 4)
  const warm = availability.find((p) => p.id === 'warm-trio')
  assert.equal(warm?.isReady, true)
  assert.equal(warm?.readinessPct, 100)
  assert.deepEqual(warm?.missingTokens, [])

  const celebrate = availability.find((p) => p.id === 'celebrate-cheers')
  assert.equal(celebrate?.isReady, false)
  assert.equal(celebrate?.readinessPct, 0)
  assert.equal(celebrate?.missingTokens.length, 3)
})

test('summarizeStickerUsageByHour aggregates 24h buckets and finds peak hour', () => {
  const t1 = new Date(2026, 0, 1, 9, 15, 0).getTime()
  const t2 = new Date(2026, 0, 1, 9, 45, 0).getTime()
  const t3 = new Date(2026, 0, 1, 21, 10, 0).getTime()
  const summary = summarizeStickerUsageByHour([
    { content: '[抱抱] [比心]', createdAt: t1 },
    { content: '[贴贴]', createdAt: t2 },
    { content: '[晚安]', createdAt: t3 },
    { content: 'no sticker', createdAt: t3 },
    { content: '[抱抱]', createdAt: Number.NaN },
  ])
  assert.equal(summary.totalStickers, 4)
  assert.equal(summary.peakHour, 9)
  assert.equal(summary.peakCount, 3)
  assert.equal(summary.activeHours, 2)
  assert.equal(summary.hourlyCounts[9], 3)
  assert.equal(summary.hourlyCounts[21], 1)
})

test('filterMessagesByStickerCategory filters messages by sticker category', () => {
  const msgs = [
    { id: 1, content: '早安 [抱抱]' },
    { id: 2, content: '祝贺 [干杯] [撒花]' },
    { id: 3, content: '纯文本' },
  ]
  const warm = filterMessagesByStickerCategory(msgs, 'warm')
  assert.equal(warm.length, 1)
  assert.equal(warm[0].message.id, 1)
  assert.deepEqual(warm[0].matchedTokens, ['[抱抱]'])

  const celebrate = filterMessagesByStickerCategory(msgs, 'celebrate')
  assert.equal(celebrate.length, 1)
  assert.deepEqual(celebrate[0].matchedTokens, ['[干杯]', '[撒花]'])
})
