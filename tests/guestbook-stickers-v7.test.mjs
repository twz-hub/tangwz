import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CUSTOM_PACKS_STORAGE_KEY_V7,
  BUILTIN_STICKER_PACKS_V7,
  detectMoodFromText,
  recommendStickersByMood,
  createCustomStickerPack,
  resolveStickerPackItems,
  evaluateStickerChain,
  computeStickerUsageStats,
} from '../src/lib/guestbook-stickers-v7.ts'

test('Guestbook Stickers v7: detectMoodFromText and recommendStickersByMood', () => {
  assert.equal(detectMoodFromText(''), null)
  assert.equal(detectMoodFromText('今天天气真好'), null)
  assert.equal(detectMoodFromText('考试加油一定行！'), 'cheer')
  assert.equal(detectMoodFromText('早点休息，晚安好梦'), 'chill')
  assert.equal(detectMoodFromText('生日快乐，干杯庆祝'), 'celebrate')

  const cheerRecs = recommendStickersByMood('cheer', 3)
  assert.equal(cheerRecs.length, 3)
  assert.equal(cheerRecs[0]?.token, '[加油]')

  const fallbackRecs = recommendStickersByMood(null, 2)
  assert.equal(fallbackRecs.length, 2)
  assert.equal(fallbackRecs[0]?.token, '[抱抱]')
})

test('Guestbook Stickers v7: custom sticker pack creation, validation, and resolution', () => {
  assert.equal(CUSTOM_PACKS_STORAGE_KEY_V7, 'tangwz:gb-custom-packs-v7')
  assert.equal(BUILTIN_STICKER_PACKS_V7.length, 3)

  // Empty name or no valid tokens should be ignored
  const unchanged1 = createCustomStickerPack([], '   ', ['[抱抱]'])
  assert.equal(unchanged1.length, 0)

  const unchanged2 = createCustomStickerPack([], '无效包', ['[不存在]'])
  assert.equal(unchanged2.length, 0)

  // Valid pack deduplicates tokens and strips invalid ones
  const created = createCustomStickerPack(
    [],
    '我的最爱',
    ['[抱抱]', '[不存在]', '[抱抱]', '[比心]'],
    '日常使用',
  )
  assert.equal(created.length, 1)
  assert.equal(created[0]?.name, '我的最爱')
  assert.deepEqual(created[0]?.tokens, ['[抱抱]', '[比心]'])
  assert.equal(created[0]?.isBuiltin, false)

  const resolved = resolveStickerPackItems(created[0])
  assert.equal(resolved.length, 2)
  assert.equal(resolved[0]?.token, '[抱抱]')
  assert.equal(resolved[1]?.token, '[比心]')
})

test('Guestbook Stickers v7: evaluateStickerChain detects named combos and repeat combos', () => {
  const none = evaluateStickerChain('普通留言没有表情')
  assert.equal(none.matched, false)
  assert.equal(none.multiplier, 1)

  const warmCombo = evaluateStickerChain('送你一个 [抱抱] 和 [比心]')
  assert.equal(warmCombo.matched, true)
  assert.equal(warmCombo.title, '双倍暖心')
  assert.equal(warmCombo.multiplier, 2)
  assert.deepEqual(warmCombo.matchedTokens, ['[抱抱]', '[比心]'])

  const repeatCombo = evaluateStickerChain('[加油][加油][加油] 冲呀')
  assert.equal(repeatCombo.matched, true)
  assert.equal(repeatCombo.title, '超级连击 ×3')
  assert.equal(repeatCombo.multiplier, 3)
  assert.deepEqual(repeatCombo.matchedTokens, ['[加油]'])
})

test('Guestbook Stickers v7: computeStickerUsageStats aggregates totals, categories, and diversity', () => {
  const emptyStats = computeStickerUsageStats([])
  assert.equal(emptyStats.totalStickers, 0)
  assert.equal(emptyStats.uniqueStickers, 0)
  assert.equal(emptyStats.topCategory, null)
  assert.equal(emptyStats.diversityScore, 0)

  const stats = computeStickerUsageStats([
    { content: '[抱抱] [比心]' },
    { content: '[抱抱] [加油]' },
    { content: null },
  ])
  assert.equal(stats.totalStickers, 4)
  assert.equal(stats.uniqueStickers, 3)
  assert.equal(stats.topCategory, 'warm')
  assert.equal(stats.categoryCounts.warm, 3)
  assert.equal(stats.categoryCounts.celebrate, 1)
  assert.ok(stats.diversityScore > 0)
})
