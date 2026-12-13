import test from 'node:test'
import assert from 'node:assert/strict'
import {
  FAVORITE_STICKERS_STORAGE_KEY_V10,
  getStickerMetadata,
  filterStickersBySeason,
  getStickerBundles,
  getStickerBundleById,
  toggleFavoriteSticker,
  rankStickersForPicker,
} from '../src/lib/guestbook-stickers-v10.ts'

test('Guestbook Stickers v10: metadata and seasonal filtering', () => {
  assert.equal(FAVORITE_STICKERS_STORAGE_KEY_V10, 'tangwz:gb-favorite-stickers-v10')

  const heart = getStickerMetadata('[比心]')
  assert.ok(heart)
  assert.equal(heart.animated, true)
  assert.equal(heart.motion, 'sparkle')
  assert.equal(heart.season, 'anniversary')

  assert.equal(getStickerMetadata('[不存在]'), null)

  const winter = filterStickersBySeason('winter')
  assert.ok(winter.some((s) => s.token === '[抱抱]'))
  assert.ok(winter.some((s) => s.token === '[晚安]'))
  assert.ok(winter.some((s) => s.token === '[贴贴]')) // 'all' season included
  assert.ok(!winter.some((s) => s.token === '[干杯]')) // 'summer' excluded
})

test('Guestbook Stickers v10: sticker pack bundles', () => {
  const bundles = getStickerBundles()
  assert.equal(bundles.length, 3)
  assert.deepEqual(
    bundles.map((b) => b.id),
    ['cozy-couple', 'festival-cheer', 'daily-ritual'],
  )

  const cozy = getStickerBundleById('cozy-couple')
  assert.ok(cozy)
  assert.deepEqual(cozy.packIds, ['warmth', 'daily'])
  assert.ok(cozy.stickers.some((s) => s.token === '[抱抱]'))
  assert.ok(cozy.stickers.some((s) => s.token === '[晚安]'))
})

test('Guestbook Stickers v10: toggleFavoriteSticker and rankStickersForPicker', () => {
  assert.deepEqual(toggleFavoriteSticker(['[抱抱]'], '[不存在]'), ['[抱抱]'])
  assert.deepEqual(toggleFavoriteSticker(['[抱抱]'], '[比心]', 2), ['[比心]', '[抱抱]'])
  assert.deepEqual(toggleFavoriteSticker(['[比心]', '[抱抱]'], '[比心]', 2), ['[抱抱]'])

  const ranked = rankStickersForPicker({
    favoriteTokens: ['[晚安]'],
    recentTokens: ['[加油]', '[比心]'],
    usageCounts: { '[加油]': 3 },
    season: 'anniversary',
    limit: 3,
  })

  assert.equal(ranked.length, 3)
  assert.equal(ranked[0].sticker.token, '[晚安]')
  assert.equal(ranked[0].isFavorite, true)
  assert.equal(ranked[1].sticker.token, '[比心]')
  assert.equal(ranked[1].isRecent, true)
  assert.equal(ranked[2].sticker.token, '[加油]')
})
