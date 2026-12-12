import test from 'node:test'
import assert from 'node:assert/strict'
import {
  rankHotMomentum,
  applyAuthorDiversityCap,
  buildGuestbookHotV6,
  rankHotGuestbookMessages,
} from '../src/lib/guestbook-hot.ts'

const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000
const NOW = Date.UTC(2026, 11, 12, 12, 0, 0)

test('rankHotMomentum ranks recent high-velocity messages and ignores replies/old posts', () => {
  const messages = [
    { id: 1, nickname: 'Tangwz', content: '刚发的热门动态', created_at: NOW - 2 * HOUR_MS },
    { id: 2, nickname: 'Lixq', content: '较早一点的动态', created_at: NOW - 20 * HOUR_MS },
    { id: 3, nickname: 'ReplyUser', content: '这是一条回复', created_at: NOW - 1 * HOUR_MS, parent_id: 1 },
    { id: 4, nickname: 'OldUser', content: '三天前的留言', created_at: NOW - 72 * HOUR_MS },
  ]
  const reactions = {
    '1': { '🔥': { count: 3, reacted: true } }, // 30 + 12(1 reply) + 4 = 46
    '2': { '👍': { count: 1, reacted: false } }, // 10 + 4 = 14
  }
  const repliesByParent = {
    1: [messages[2]],
  }

  const momentum = rankHotMomentum(messages, {
    reactions,
    repliesByParent,
    nowMs: NOW,
    windowHours: 48,
    limit: 5,
  })

  assert.equal(momentum.length, 2)
  assert.equal(momentum[0].message.id, 1)
  assert.equal(momentum[0].rank, 1)
  assert.equal(momentum[0].momentumLabel, '🚀 极速飙升')
  assert.equal(momentum[0].recentReplies, 1)
  assert.equal(momentum[0].reactionCount, 3)
  assert.ok(momentum[0].velocityPerHour > momentum[1].velocityPerHour)
  assert.equal(momentum[1].message.id, 2)
  assert.equal(momentum[1].rank, 2)
})

test('applyAuthorDiversityCap limits repeated authors and re-ranks cleanly', () => {
  const messages = [
    { id: 1, nickname: 'Tangwz', content: 'post 1', created_at: NOW - 1 * HOUR_MS },
    { id: 2, nickname: 'Tangwz', content: 'post 2', created_at: NOW - 2 * HOUR_MS },
    { id: 3, nickname: 'Tangwz', content: 'post 3', created_at: NOW - 3 * HOUR_MS },
    { id: 4, nickname: 'Lixq', content: 'post 4', created_at: NOW - 4 * HOUR_MS },
    { id: 5, nickname: '', content: 'anon post', created_at: NOW - 5 * HOUR_MS },
  ]
  const reactions = {
    '1': { '❤️': { count: 5, reacted: false } },
    '2': { '❤️': { count: 4, reacted: false } },
    '3': { '❤️': { count: 3, reacted: false } },
    '4': { '❤️': { count: 2, reacted: false } },
    '5': { '❤️': { count: 1, reacted: false } },
  }

  const raw = rankHotGuestbookMessages(messages, { reactions, nowMs: NOW, limit: 10 })
  const capped = applyAuthorDiversityCap(raw, 2, 4)

  assert.equal(capped.length, 4)
  assert.deepEqual(
    capped.map((it) => it.message.id),
    [1, 2, 4, 5],
  )
  assert.deepEqual(
    capped.map((it) => it.rank),
    [1, 2, 3, 4],
  )
  assert.equal(applyAuthorDiversityCap(raw, 0, 4).length, 0)
  assert.equal(applyAuthorDiversityCap(raw, 2, 0).length, 0)
})

test('buildGuestbookHotV6 integrates diversity-capped hotTop, momentumTop, and diversityRatioPct', () => {
  const messages = [
    { id: 1, nickname: 'Tangwz', content: 'A1', created_at: NOW - 1 * HOUR_MS },
    { id: 2, nickname: 'Tangwz', content: 'A2', created_at: NOW - 2 * HOUR_MS },
    { id: 3, nickname: 'Tangwz', content: 'A3', created_at: NOW - 3 * HOUR_MS },
    { id: 4, nickname: 'Lixq', content: 'B1', created_at: NOW - 4 * HOUR_MS },
  ]
  const reactions = {
    '1': { '🔥': { count: 4, reacted: false } },
    '2': { '🔥': { count: 3, reacted: false } },
    '3': { '🔥': { count: 2, reacted: false } },
    '4': { '❤️': { count: 1, reacted: false } },
  }

  const v6 = buildGuestbookHotV6(messages, {
    reactions,
    nowMs: NOW,
    limit: 3,
    maxPerAuthor: 1,
    momentumLimit: 2,
  })

  assert.equal(v6.hotTop.length, 2)
  assert.equal(v6.uniqueAuthors, 2)
  assert.equal(v6.diversityRatioPct, 100)
  assert.equal(v6.momentumTop.length, 2)
  assert.equal(v6.velocityWindow.windowHours, 24)
  assert.equal(v6.pulse.totalMessages, 4)
})

test('buildGuestbookHotV6 handles empty input safely', () => {
  const v6 = buildGuestbookHotV6([], { nowMs: NOW })
  assert.deepEqual(v6.hotTop, [])
  assert.deepEqual(v6.momentumTop, [])
  assert.equal(v6.uniqueAuthors, 0)
  assert.equal(v6.diversityRatioPct, 0)
})
