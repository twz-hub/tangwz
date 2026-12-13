import test from 'node:test'
import assert from 'node:assert/strict'
import {
  FAVORITE_STICKERS_STORAGE_KEY_V8,
  toggleFavoriteSticker,
  getPersonalizedStickerTray,
  getActiveSeasonalStickers,
  computeStickerLeaderboard,
  evaluateStickerSynergy,
} from '../src/lib/guestbook-stickers-v8.ts'

test('Guestbook Stickers v8: toggleFavoriteSticker and getPersonalizedStickerTray', () => {
  assert.equal(FAVORITE_STICKERS_STORAGE_KEY_V8, 'tangwz:gb-favorite-stickers-v8')

  // Invalid token is ignored
  assert.deepEqual(toggleFavoriteSticker(['[抱抱]'], '[不存在]'), ['[抱抱]'])

  // Adds new favorite to front, removes if already present
  const added = toggleFavoriteSticker(['[抱抱]'], '[比心]')
  assert.deepEqual(added, ['[比心]', '[抱抱]'])

  const removed = toggleFavoriteSticker(added, '[抱抱]')
  assert.deepEqual(removed, ['[比心]'])

  // Personalized tray prioritizes favorites -> recent -> fallback, deduplicated
  const tray = getPersonalizedStickerTray(['[晚安]'], ['[晚安]', '[加油]'], 5)
  assert.equal(tray.length, 5)
  assert.equal(tray[0]?.token, '[晚安]')
  assert.equal(tray[1]?.token, '[加油]')
})

test('Guestbook Stickers v8: getActiveSeasonalStickers resolves holiday, weekend, and time windows', () => {
  const holiday = getActiveSeasonalStickers(new Date(2026, 4, 20, 10, 0), 3)
  assert.equal(holiday.window, 'holiday')
  assert.equal(holiday.stickers.length, 3)

  // 2026-12-12 is Saturday (weekend)
  const weekend = getActiveSeasonalStickers(new Date(2026, 11, 12, 14, 0), 4)
  assert.equal(weekend.window, 'weekend')
  assert.equal(weekend.stickers.length, 4)

  // 2026-12-14 is Monday morning
  const morning = getActiveSeasonalStickers(new Date(2026, 11, 14, 9, 0), 4)
  assert.equal(morning.window, 'morning')
  assert.equal(morning.stickers[0]?.token, '[打卡]')

  // Monday night
  const night = getActiveSeasonalStickers(new Date(2026, 11, 14, 23, 0), 2)
  assert.equal(night.window, 'night')
  assert.equal(night.stickers[0]?.token, '[晚安]')
})

test('Guestbook Stickers v8: computeStickerLeaderboard ranks stickers by frequency and share', () => {
  assert.deepEqual(computeStickerLeaderboard([]), [])

  const leaderboard = computeStickerLeaderboard(
    [
      { content: '[抱抱] [抱抱] [比心]' },
      { content: '[抱抱] [加油]' },
      { content: null },
    ],
    2,
  )

  assert.equal(leaderboard.length, 2)
  assert.equal(leaderboard[0]?.sticker.token, '[抱抱]')
  assert.equal(leaderboard[0]?.count, 3)
  assert.equal(leaderboard[0]?.share, 0.6)
  assert.equal(leaderboard[1]?.count, 1)
})

test('Guestbook Stickers v8: evaluateStickerSynergy computes chain and synergyScore', () => {
  const empty = evaluateStickerSynergy('hello world')
  assert.equal(empty.totalCount, 0)
  assert.equal(empty.uniqueCount, 0)
  assert.equal(empty.synergyScore, 0)

  const combo = evaluateStickerSynergy('[抱抱] [比心]')
  assert.equal(combo.chain.matched, true)
  assert.equal(combo.totalCount, 2)
  assert.equal(combo.uniqueCount, 2)
  assert.equal(combo.synergyScore, 2 * 10 + 2 * 5 + 2 * 15)
})
