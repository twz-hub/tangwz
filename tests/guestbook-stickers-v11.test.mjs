import test from 'node:test'
import assert from 'node:assert/strict'
import {
  extractStickerTokensV11,
  summarizeStickerCombosV11,
  suggestStickersForTextV11,
} from '../src/lib/guestbook-stickers-v11.ts'

test('guestbook-stickers-v11: extractStickerTokensV11 extracts valid sticker tokens', () => {
  const tokens = extractStickerTokensV11('今天开心 [比心] [抱抱] [不存在]')
  assert.deepEqual(tokens, ['[比心]', '[抱抱]'])
})

test('guestbook-stickers-v11: summarizeStickerCombosV11 counts and ranks top stickers', () => {
  const summary = summarizeStickerCombosV11([
    '早安 [比心] [比心]',
    '晚安 [抱抱] [比心]',
  ])
  assert.equal(summary.totalStickers, 4)
  assert.equal(summary.uniqueStickers, 2)
  assert.equal(summary.topStickers[0].token, '[比心]')
  assert.equal(summary.topStickers[0].count, 3)
})

test('guestbook-stickers-v11: suggestStickersForTextV11 matches keywords and season', () => {
  const suggestions = suggestStickersForTextV11('天气好冷想拥抱', { season: 'winter', limit: 3 })
  assert.equal(suggestions.length, 3)
  assert.equal(suggestions[0].sticker.token, '[抱抱]')
  assert.equal(suggestions[0].matchedKeyword, '拥抱')
})
