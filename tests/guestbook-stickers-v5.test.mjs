import test from 'node:test'
import assert from 'node:assert/strict'
import {
  getSeasonalStickerSpotlight,
  formatStickerDateKey,
  sanitizeStickerUsageLedger,
  recordStickerUsageDay,
  computeStickerStreakStats,
  buildStickerEchoChain,
  exportStickerWorkshopPackV5,
  importStickerWorkshopPackV5,
} from '../src/lib/guestbook-stickers.ts'

test('Guestbook Stickers v5: seasonal spotlight adapts to morning, afternoon, and night', () => {
  const morning = getSeasonalStickerSpotlight(new Date(2026, 11, 12, 8, 30, 0))
  assert.equal(morning.period, 'morning')
  assert.equal(morning.badge, '早安打卡')
  assert.deepEqual(morning.tokens, ['[加油]', '[喝茶]', '[打卡]'])
  assert.equal(morning.stickers.length, 3)

  const afternoon = getSeasonalStickerSpotlight(new Date(2026, 11, 12, 14, 15, 0))
  assert.equal(afternoon.period, 'afternoon')
  assert.equal(afternoon.badge, '午后元气')
  assert.deepEqual(afternoon.tokens, ['[比心]', '[收到]', '[期待]'])

  const night = getSeasonalStickerSpotlight(new Date(2026, 11, 12, 22, 45, 0))
  assert.equal(night.period, 'night')
  assert.equal(night.badge, '夜色温柔')
  assert.deepEqual(night.tokens, ['[晚安]', '[抱抱]', '[贴贴]'])
})

test('Guestbook Stickers v5: usage ledger sanitizes, records, and computes streak stats', () => {
  const clean = sanitizeStickerUsageLedger({
    '2026-12-10': 2,
    '2026-12-11': 3.8,
    '2026-12-12': 1,
    'bad-key': 5,
    '2026-12-09': -1,
  })
  assert.deepEqual(clean, {
    '2026-12-12': 1,
    '2026-12-11': 3,
    '2026-12-10': 2,
  })

  const updated = recordStickerUsageDay(clean, new Date(2026, 11, 12, 10, 0, 0), 2)
  assert.equal(updated['2026-12-12'], 3)

  const stats = computeStickerStreakStats(updated, formatStickerDateKey(new Date(2026, 11, 12)))
  assert.equal(stats.currentStreak, 3)
  assert.equal(stats.longestStreak, 3)
  assert.equal(stats.totalDays, 3)
  assert.equal(stats.totalCount, 8)
  assert.equal(stats.todayCount, 3)
  assert.equal(stats.milestoneLabel, '连签 3 天')
})

test('Guestbook Stickers v5: echo chain extracts dominant sticker and formats reply', () => {
  const empty = buildStickerEchoChain([{ content: 'hello world' }])
  assert.equal(empty, '')

  const echo = buildStickerEchoChain([
    { content: '今天也来 [抱抱] 一下' },
    { content: '我也 [抱抱] [比心]' },
  ])
  assert.equal(echo, '[抱抱] [抱抱] (つ´ω`)つ')
})

test('Guestbook Stickers v5: pack v5 export/import merges usage ledger and stays v4 compatible', () => {
  const exported = exportStickerWorkshopPackV5({
    favorites: ['[抱抱]', '[比心]'],
    customKaomojis: [],
    customCombos: [],
    usageLedger: { '2026-12-12': 4 },
  })
  const parsed = JSON.parse(exported)
  assert.equal(parsed.version, 5)
  assert.deepEqual(parsed.usageLedger, { '2026-12-12': 4 })

  const imported = importStickerWorkshopPackV5(exported, {
    favorites: ['[晚安]'],
    customKaomojis: [],
    customCombos: [],
    usageLedger: { '2026-12-11': 2, '2026-12-12': 1 },
  })
  assert.equal(imported.ok, true)
  assert.deepEqual(imported.usageLedger, { '2026-12-12': 4, '2026-12-11': 2 })
  assert.ok(imported.favorites.includes('[抱抱]'))
  assert.ok(imported.favorites.includes('[晚安]'))
})
