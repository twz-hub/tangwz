import test from 'node:test'
import assert from 'node:assert/strict'
import {
  detectStickerCombosV13,
  rankStickerMessagesV13,
  filterStickersByPackV13,
} from '../src/lib/guestbook-stickers-v13.ts'

test('guestbook-stickers-v13: detectStickerCombosV13 tracks consecutive streaks and totals', () => {
  const report = detectStickerCombosV13('早安[比心][比心][比心]加油[抱抱][抱抱]')
  assert.equal(report.totalCount, 5)
  assert.equal(report.uniqueCount, 2)
  assert.equal(report.maxStreak, 3)
  assert.equal(report.streaks.length, 2)
  assert.equal(report.streaks[0].token, '[比心]')
  assert.equal(report.streaks[0].count, 3)
  assert.equal(report.streaks[1].token, '[抱抱]')
  assert.equal(report.streaks[1].count, 2)

  const empty = detectStickerCombosV13('纯文本消息')
  assert.equal(empty.totalCount, 0)
  assert.equal(empty.maxStreak, 0)
  assert.deepEqual(empty.streaks, [])
})

test('guestbook-stickers-v13: rankStickerMessagesV13 ranks entries by reaction score and season', () => {
  const ranked = rankStickerMessagesV13(
    [
      { id: 'a', content: '纯文字' },
      { id: 'b', content: '一个 [比心]' },
      { id: 'c', content: '连击 [抱抱][抱抱][抱抱]' },
      { id: 'd', content: '多样 [比心] [抱抱]' },
    ],
    { season: 'winter', limit: 2 },
  )

  assert.equal(ranked.length, 2)
  assert.equal(ranked[0].id, 'c')
  assert.equal(ranked[0].maxStreak, 3)
  assert.equal(ranked.some((item) => item.id === 'a'), false)
})

test('guestbook-stickers-v13: filterStickersByPackV13 filters by season and query', () => {
  const all = filterStickersByPackV13('all')
  assert.equal(all.total > 0, true)

  const winter = filterStickersByPackV13('winter')
  assert.equal(
    winter.items.every((item) => item.season === 'winter'),
    true,
  )

  const byQuery = filterStickersByPackV13('all', '比心')
  assert.equal(byQuery.total >= 1, true)
  assert.equal(byQuery.items.some((item) => item.token === '[比心]'), true)
})
