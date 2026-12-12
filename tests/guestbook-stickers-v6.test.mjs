import test from 'node:test'
import assert from 'node:assert/strict'
import {
  GUESTBOOK_STICKERS_V2,
  PINNED_STICKERS_STORAGE_KEY,
  togglePinnedSticker,
  mergeStickerTrayOrder,
  buildStickerComboReaction,
  checkReactionCooldown,
  computeTrendingStickers,
  formatStickerAriaLabel,
} from '../src/lib/guestbook-stickers.ts'

test('Guestbook Stickers v6: togglePinnedSticker pins, unpins, deduplicates, and enforces maxPinned', () => {
  assert.equal(PINNED_STICKERS_STORAGE_KEY, 'tangwz:gb-pinned-stickers-v6')

  // Pinning a valid token prepends it
  const p1 = togglePinnedSticker([], '[抱抱]')
  assert.deepEqual(p1, ['[抱抱]'])

  // Unpinning removes it
  const p2 = togglePinnedSticker(p1, '[抱抱]')
  assert.deepEqual(p2, [])

  // Invalid tokens are ignored and existing invalid tokens are stripped
  const p3 = togglePinnedSticker(['[不存在]', '[抱抱]', '[抱抱]'], '[未知]')
  assert.deepEqual(p3, ['[抱抱]'])

  // Enforces maxPinned cap
  const p4 = togglePinnedSticker(['[比心]', '[贴贴]', '[摸头]'], '[加油]', 3)
  assert.deepEqual(p4, ['[加油]', '[比心]', '[贴贴]'])
})

test('Guestbook Stickers v6: mergeStickerTrayOrder prioritizes pinned > favorites > recents > built-in without duplicates', () => {
  const ordered = mergeStickerTrayOrder(
    ['[晚安]', '[不存在]'],
    ['[比心]', '[晚安]'],
    ['[加油]', '[比心]'],
  )

  assert.equal(ordered.length, GUESTBOOK_STICKERS_V2.length)
  assert.equal(ordered[0]?.token, '[晚安]')
  assert.equal(ordered[1]?.token, '[比心]')
  assert.equal(ordered[2]?.token, '[加油]')

  const uniqueTokens = new Set(ordered.map((s) => s.token))
  assert.equal(uniqueTokens.size, GUESTBOOK_STICKERS_V2.length)

  // Empty inputs fall back to built-in order
  const fallback = mergeStickerTrayOrder([], [], [])
  assert.deepEqual(
    fallback.map((s) => s.token),
    GUESTBOOK_STICKERS_V2.map((s) => s.token),
  )
})

test('Guestbook Stickers v6: buildStickerComboReaction formats valid tokens and handles empty/edge cases', () => {
  const empty = buildStickerComboReaction([])
  assert.deepEqual(empty, { tokens: [], text: '', icons: '' })

  const combo = buildStickerComboReaction(['[不存在]', '[抱抱]', '[比心]', '[加油]', '[干杯]', '[撒花]'], 3)
  assert.deepEqual(combo, {
    tokens: ['[抱抱]', '[比心]', '[加油]'],
    text: '[抱抱] [比心] [加油]',
    icons: '🫂🫶💪',
  })
})

test('Guestbook Stickers v6: checkReactionCooldown handles null, active cooldown, elapsed, and zero cooldown', () => {
  const first = checkReactionCooldown(null, 10_000, 1500)
  assert.deepEqual(first, { allowed: true, remainingMs: 0, nextAllowedAt: 10_000 })

  const blocked = checkReactionCooldown(10_000, 10_400, 1500)
  assert.deepEqual(blocked, { allowed: false, remainingMs: 1100, nextAllowedAt: 11_500 })

  const exact = checkReactionCooldown(10_000, 11_500, 1500)
  assert.deepEqual(exact, { allowed: true, remainingMs: 0, nextAllowedAt: 11_500 })

  const zeroCooldown = checkReactionCooldown(10_000, 10_001, 0)
  assert.deepEqual(zeroCooldown, { allowed: true, remainingMs: 0, nextAllowedAt: 10_001 })
})

test('Guestbook Stickers v6: computeTrendingStickers aggregates counts, shares, and handles empty messages', () => {
  assert.deepEqual(computeTrendingStickers([]), [])
  assert.deepEqual(computeTrendingStickers([{ content: '' }, { content: 'plain text' }]), [])

  const trending = computeTrendingStickers(
    [
      { content: '你好 [抱抱] [比心]' },
      { content: '再来一个 [抱抱]' },
      { content: '[加油] 冲鸭' },
      { content: null },
    ],
    2,
  )

  assert.equal(trending.length, 2)
  assert.equal(trending[0]?.token, '[抱抱]')
  assert.equal(trending[0]?.count, 2)
  assert.equal(trending[0]?.share, 0.5)
  assert.equal(trending[1]?.count, 1)
})

test('Guestbook Stickers v6: formatStickerAriaLabel formats picker, message, reaction, and unknown tokens', () => {
  assert.equal(formatStickerAriaLabel('[抱抱]', 'picker'), '插入表情 温暖拥抱 [抱抱]')
  assert.equal(formatStickerAriaLabel('[抱抱]', 'reaction'), '回应表情 温暖拥抱 [抱抱]')
  assert.equal(formatStickerAriaLabel('[抱抱]'), '温暖拥抱 [抱抱]')

  const item = GUESTBOOK_STICKERS_V2[1]
  assert.equal(formatStickerAriaLabel(item, 'picker'), '插入表情 双手比心 [比心]')

  assert.equal(formatStickerAriaLabel('[未知]'), '表情 [未知]')
  assert.equal(formatStickerAriaLabel('   '), '表情')
})
