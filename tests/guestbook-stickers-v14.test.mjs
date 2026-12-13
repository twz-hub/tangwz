import test from 'node:test'
import assert from 'node:assert/strict'
import {
  detectStickerCombosV14,
  rankStickerMessagesV14,
  filterStickersByPackV14,
  summarizeTrendingStickersV14,
  summarizeAuthorStickersV14,
} from '../src/lib/guestbook-stickers-v14.ts'

test('guestbook-stickers-v14: preserves v13 combo detection and message ranking', () => {
  const report = detectStickerCombosV14('早安[比心][比心][比心]加油[抱抱][抱抱]')
  assert.equal(report.totalCount, 5)
  assert.equal(report.uniqueCount, 2)
  assert.equal(report.maxStreak, 3)

  const ranked = rankStickerMessagesV14(
    [
      { id: 'a', content: '纯文字' },
      { id: 'b', content: '一个 [比心]' },
      { id: 'c', content: '连击 [抱抱][抱抱][抱抱]' },
    ],
    { season: 'winter', limit: 2 },
  )
  assert.equal(ranked.length, 2)
  assert.equal(ranked[0].id, 'c')
})

test('guestbook-stickers-v14: filterStickersByPackV14 supports token whitelist and sorting', () => {
  const filtered = filterStickersByPackV14('all', '', {
    tokens: ['[抱抱]', '[比心]'],
    sortBy: 'token',
  })
  assert.equal(filtered.total, 2)
  assert.deepEqual(
    filtered.items.map((item) => item.token),
    ['[抱抱]', '[比心]'],
  )
})

test('guestbook-stickers-v14: summarizeTrendingStickersV14 aggregates counts, messages, and streaks', () => {
  const trending = summarizeTrendingStickersV14(
    [
      { content: '你好 [比心][比心][比心]' },
      { content: '再来 [比心] 和 [抱抱]' },
      { content: '纯文本' },
    ],
    { limit: 5 },
  )

  assert.equal(trending.length, 2)
  assert.equal(trending[0].token, '[比心]')
  assert.equal(trending[0].totalCount, 4)
  assert.equal(trending[0].messageCount, 2)
  assert.equal(trending[0].maxStreak, 3)
  assert.equal(trending[1].token, '[抱抱]')
  assert.equal(trending[1].totalCount, 1)
  assert.equal(trending[1].messageCount, 1)

  const empty = summarizeTrendingStickersV14([{ content: '无贴纸' }])
  assert.deepEqual(empty, [])
})

test('guestbook-stickers-v14: summarizeAuthorStickersV14 summarizes per-author usage and normalizes empty author', () => {
  const authors = summarizeAuthorStickersV14([
    { author: 'Tangwz', content: '早安 [比心][比心]' },
    { author: 'Tangwz', content: '晚安 [抱抱]' },
    { author: '  ', content: '路过 [比心]' },
    { author: null, content: '纯文字' },
  ])

  assert.equal(authors.length, 2)
  assert.equal(authors[0].author, 'Tangwz')
  assert.equal(authors[0].totalMessages, 2)
  assert.equal(authors[0].messagesWithStickers, 2)
  assert.equal(authors[0].totalStickers, 3)
  assert.equal(authors[0].uniqueStickers, 2)
  assert.equal(authors[0].maxStreak, 2)
  assert.equal(authors[0].favoriteToken, '[比心]')
  assert.equal(authors[0].favoriteCount, 2)

  assert.equal(authors[1].author, '匿名')
  assert.equal(authors[1].totalMessages, 2)
  assert.equal(authors[1].messagesWithStickers, 1)
  assert.equal(authors[1].totalStickers, 1)
})
