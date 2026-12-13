import test from 'node:test'
import assert from 'node:assert/strict'
import {
  rankHotResonance,
  discoverQuietGems,
  buildGuestbookHotV7,
} from '../src/lib/guestbook-hot.ts'

const HOUR_MS = 3_600_000
const NOW = Date.UTC(2026, 11, 12, 12, 0, 0)

test('rankHotResonance scores multi-party replies and emoji variety over single-reaction posts', () => {
  const messages = [
    { id: 1, nickname: 'Tangwz', content: '大家周末去哪玩？', created_at: NOW - 4 * HOUR_MS },
    { id: 2, nickname: 'Lixq', content: '今天天气不错', created_at: NOW - 3 * HOUR_MS },
    { id: 3, nickname: 'Alice', content: '去公园！', created_at: NOW - 2 * HOUR_MS, parent_id: 1 },
    { id: 4, nickname: 'Bob', content: '我也去', created_at: NOW - 1 * HOUR_MS, parent_id: 1 },
  ]
  const reactions = {
    '1': { '🔥': { count: 2, reacted: false }, '❤️': { count: 1, reacted: true } },
    '2': { '👍': { count: 5, reacted: false } },
  }
  const repliesByParent = {
    1: [messages[2], messages[3]],
  }

  const ranked = rankHotResonance(messages, { reactions, repliesByParent, limit: 5 })
  assert.equal(ranked.length, 2)
  assert.equal(ranked[0].message.id, 1)
  assert.equal(ranked[0].rank, 1)
  assert.equal(ranked[0].uniqueRepliers, 2)
  assert.equal(ranked[0].emojiVariety, 2)
  assert.equal(ranked[0].resonanceLabel, '🌊 强共鸣')
  assert.equal(ranked[1].message.id, 2)
  assert.equal(ranked[1].emojiVariety, 1)
})

test('discoverQuietGems excludes hotTop ids and surfaces thoughtful or lightly engaged posts', () => {
  const messages = [
    { id: 1, nickname: 'Tangwz', content: '置顶热门', created_at: NOW - 1 * HOUR_MS },
    { id: 2, nickname: 'Lixq', content: '这是一条非常走心的长留言，记录了今天散步看到的晚霞与微风。', created_at: NOW - 5 * HOUR_MS },
    { id: 3, nickname: 'Bob', content: '短', created_at: NOW - 2 * HOUR_MS },
    { id: 4, nickname: 'Carol', content: '虽然简短但有回应', created_at: NOW - 6 * HOUR_MS },
  ]
  const reactions = {
    '4': { '✨': { count: 1, reacted: false } },
  }

  const gems = discoverQuietGems(messages, {
    reactions,
    excludeIds: [1],
    minLength: 16,
    limit: 3,
  })

  assert.equal(gems.length, 2)
  assert.equal(gems[0].message.id, 2)
  assert.equal(gems[0].gemReason, '📝 走心长留言')
  assert.equal(gems[1].message.id, 4)
  assert.equal(gems[1].gemReason, '✨ 有人点赞共鸣')
})

test('buildGuestbookHotV7 integrates v6 metrics with resonanceTop, quietGems, and communityHealthLabel', () => {
  const messages = [
    { id: 1, nickname: 'Tangwz', content: '第一条热门动态', created_at: NOW - 1 * HOUR_MS },
    { id: 2, nickname: 'Lixq', content: '第二条热门动态', created_at: NOW - 2 * HOUR_MS },
    { id: 3, nickname: 'Alice', content: '这是一条没有进主榜但写得很认真的长留言内容。', created_at: NOW - 10 * HOUR_MS },
    { id: 4, nickname: 'Bob', content: '回复第一条', created_at: NOW - 1 * HOUR_MS, parent_id: 1 },
  ]
  const reactions = {
    '1': { '🔥': { count: 4, reacted: false }, '❤️': { count: 2, reacted: false } },
    '2': { '👍': { count: 3, reacted: false } },
  }
  const repliesByParent = {
    1: [messages[3]],
  }

  const v7 = buildGuestbookHotV7(messages, {
    reactions,
    repliesByParent,
    nowMs: NOW,
    limit: 2,
    resonanceLimit: 2,
    quietGemLimit: 2,
  })

  assert.equal(v7.hotTop.length, 2)
  assert.equal(v7.resonanceTop.length, 2)
  assert.equal(v7.quietGems.length, 1)
  assert.equal(v7.quietGems[0].message.id, 3)
  assert.ok(v7.avgResonanceScore > 0)
  assert.equal(v7.communityHealthLabel, '🔥 社区沸腾')
})

test('buildGuestbookHotV7 handles empty input safely', () => {
  const v7 = buildGuestbookHotV7([], { nowMs: NOW })
  assert.deepEqual(v7.hotTop, [])
  assert.deepEqual(v7.resonanceTop, [])
  assert.deepEqual(v7.quietGems, [])
  assert.equal(v7.avgResonanceScore, 0)
  assert.equal(v7.communityHealthLabel, '🌙 静谧时刻')
})
