import test from 'node:test'
import assert from 'node:assert/strict'
import {
  RECENT_STICKERS_STORAGE_KEY_V9,
  getStickerPacks,
  getStickerPackById,
  recordRecentSticker,
  summarizeStickerReactions,
  dedupeConsecutiveStickers,
  moderateStickerMessage,
} from '../src/lib/guestbook-stickers-v9.ts'

test('Guestbook Stickers v9: getStickerPacks and getStickerPackById', () => {
  assert.equal(RECENT_STICKERS_STORAGE_KEY_V9, 'tangwz:gb-recent-stickers-v9')

  const packs = getStickerPacks()
  assert.equal(packs.length, 4)
  assert.deepEqual(
    packs.map((p) => p.id),
    ['warmth', 'cheer', 'daily', 'celebrate'],
  )

  const warmth = getStickerPackById('warmth')
  assert.ok(warmth)
  assert.equal(warmth.label, '温柔贴贴')
  assert.ok(warmth.stickers.some((s) => s.token === '[抱抱]'))
})

test('Guestbook Stickers v9: recordRecentSticker validates, deduplicates, and caps', () => {
  assert.deepEqual(recordRecentSticker(['[抱抱]'], '[不存在]'), ['[抱抱]'])

  const updated = recordRecentSticker(['[比心]', '[抱抱]', '[加油]'], '[抱抱]', 3)
  assert.deepEqual(updated, ['[抱抱]', '[比心]', '[加油]'])

  const capped = recordRecentSticker(['[比心]', '[加油]', '[晚安]'], '[抱抱]', 2)
  assert.deepEqual(capped, ['[抱抱]', '[比心]'])
})

test('Guestbook Stickers v9: summarizeStickerReactions aggregates counts and topSticker', () => {
  const empty = summarizeStickerReactions([{ content: '纯文本留言' }, { content: null }])
  assert.equal(empty.totalStickers, 0)
  assert.equal(empty.uniqueStickers, 0)
  assert.equal(empty.topSticker, null)
  assert.deepEqual(empty.counts, {})

  const summary = summarizeStickerReactions([
    { content: '[抱抱] [比心] [抱抱]' },
    { content: '[加油] [抱抱]' },
  ])
  assert.equal(summary.totalStickers, 5)
  assert.equal(summary.uniqueStickers, 3)
  assert.equal(summary.topSticker?.token, '[抱抱]')
  assert.deepEqual(summary.counts, {
    '[抱抱]': 3,
    '[比心]': 1,
    '[加油]': 1,
  })
})

test('Guestbook Stickers v9: dedupeConsecutiveStickers collapses repeated runs', () => {
  assert.equal(
    dedupeConsecutiveStickers('你好[抱抱][抱抱][抱抱][抱抱]世界', 2),
    '你好[抱抱][抱抱]世界',
  )
  assert.equal(
    dedupeConsecutiveStickers('[抱抱] [抱抱] [抱抱] [比心]', 1),
    '[抱抱]   [比心]',
  )
  assert.equal(dedupeConsecutiveStickers('普通文本', 2), '普通文本')
})

test('Guestbook Stickers v9: moderateStickerMessage enforces total and repetition limits', () => {
  const ok = moderateStickerMessage('早安 [打卡] [加油]')
  assert.deepEqual(ok, {
    allowed: true,
    stickerCount: 2,
    uniqueCount: 2,
    reason: 'ok',
  })

  const tooMany = moderateStickerMessage(
    '[抱抱][比心][加油][干杯][喝茶][晚安][打卡][撒花][贴贴]',
    { maxStickers: 8 },
  )
  assert.equal(tooMany.allowed, false)
  assert.equal(tooMany.reason, 'too_many_stickers')

  const repeated = moderateStickerMessage('[抱抱][抱抱][抱抱][抱抱][抱抱]', {
    maxStickers: 8,
    maxSameSticker: 4,
  })
  assert.equal(repeated.allowed, false)
  assert.equal(repeated.reason, 'excessive_repetition')
})
