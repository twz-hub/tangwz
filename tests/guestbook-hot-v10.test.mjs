import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeTopicMomentum,
  computeAuthorReciprocity,
  buildGuestbookHotV10,
} from '../src/lib/guestbook-hot.ts'

const DAY_MS = 86_400_000
const NOW = Date.UTC(2026, 11, 13, 12, 0, 0)

test('computeTopicMomentum ranks surging recent topics above older steady topics', () => {
  const messages = [
    { id: 1, nickname: 'A', content: '今天打卡 #冬日碎片 [撒花]', created_at: NOW - 1 * DAY_MS },
    { id: 2, nickname: 'B', content: '我也来 #冬日碎片', created_at: NOW - 2 * DAY_MS },
    { id: 3, nickname: 'C', content: '以前聊过 #旧日回忆', created_at: NOW - 15 * DAY_MS },
    { id: 4, nickname: 'D', content: '以前也聊过 #旧日回忆', created_at: NOW - 20 * DAY_MS },
    { id: 5, nickname: 'E', content: '最近提一次 #日常', created_at: NOW - 3 * DAY_MS },
  ]
  const reactions = {
    '1': { '🔥': { count: 2, reacted: false } },
  }

  const momentum = computeTopicMomentum(messages, {
    reactions,
    nowMs: NOW,
    windowDays: 7,
    limit: 5,
  })

  assert.equal(momentum[0].topic, '#冬日碎片')
  assert.equal(momentum[0].recentCount, 2)
  assert.equal(momentum[0].olderCount, 0)
  assert.equal(momentum[0].trendLabel, '🚀 飙升')

  const daily = momentum.find((m) => m.topic === '#日常')
  assert.ok(daily)
  assert.equal(daily.trendLabel, '📈 升温')

  const oldTopic = momentum.find((m) => m.topic === '#旧日回忆')
  assert.ok(oldTopic)
  assert.equal(oldTopic.recentCount, 0)
  assert.equal(oldTopic.olderCount, 2)
  assert.equal(oldTopic.trendLabel, '🔁 延续')
})

test('computeAuthorReciprocity measures mutual reply pairs and ignores self-replies', () => {
  const messages = [
    { id: 1, nickname: 'Tangwz', content: '主贴', created_at: NOW - 3 * DAY_MS },
    { id: 2, nickname: 'Lixq', content: '回复 Tangwz', created_at: NOW - 2 * DAY_MS, parent_id: 1 },
    { id: 3, nickname: 'Tangwz', content: '回访 Lixq', created_at: NOW - 1 * DAY_MS, parent_id: 2 },
    { id: 4, nickname: 'Tangwz', content: '自言自语', created_at: NOW - 1 * DAY_MS, parent_id: 1 },
    { id: 5, nickname: 'Guest', content: '单向回复', created_at: NOW - 1 * DAY_MS, parent_id: 1 },
  ]

  const reciprocity = computeAuthorReciprocity(messages, { limit: 5 })
  assert.equal(reciprocity.length, 3)

  const tangwz = reciprocity.find((r) => r.nickname === 'Tangwz')
  const lixq = reciprocity.find((r) => r.nickname === 'Lixq')
  const guest = reciprocity.find((r) => r.nickname === 'Guest')

  assert.ok(tangwz && lixq && guest)
  assert.equal(tangwz.mutualPartners, 1)
  assert.equal(tangwz.repliesGiven, 1)
  assert.equal(tangwz.repliesReceived, 2)
  assert.equal(tangwz.reciprocityLabel, '🤝 双向奔赴')

  assert.equal(lixq.mutualPartners, 1)
  assert.equal(lixq.reciprocityLabel, '🤝 双向奔赴')

  assert.equal(guest.mutualPartners, 0)
  assert.equal(guest.repliesGiven, 1)
  assert.equal(guest.repliesReceived, 0)
  assert.equal(guest.reciprocityLabel, '🌱 初次搭话')
})

test('buildGuestbookHotV10 preserves v9 fields and adds topicMomentum and authorReciprocity', () => {
  const messages = [
    { id: 1, nickname: 'Tangwz', content: '十期测试 #十期 [抱抱]', created_at: NOW - 1 * DAY_MS },
    { id: 2, nickname: 'Lixq', content: '十期互动 #十期', created_at: NOW - 1 * DAY_MS, parent_id: 1 },
    { id: 3, nickname: 'Tangwz', content: '收到！', created_at: NOW - 1 * DAY_MS, parent_id: 2 },
  ]
  const reactions = {
    '1': { '❤️': { count: 3, reacted: false } },
  }

  const v10 = buildGuestbookHotV10(messages, {
    reactions,
    nowMs: NOW,
    limit: 3,
    topicMomentumLimit: 3,
    reciprocityLimit: 2,
  })

  assert.ok(Array.isArray(v10.hotTop))
  assert.ok(Array.isArray(v10.risingStars))
  assert.ok(v10.interactionBalance)
  assert.ok(Array.isArray(v10.topicMomentum))
  assert.ok(Array.isArray(v10.authorReciprocity))
  assert.equal(v10.topicMomentum[0].topic, '#十期')
  assert.equal(v10.authorReciprocity.length, 2)
})

test('v10 functions handle empty input and non-positive limits safely', () => {
  assert.deepEqual(computeTopicMomentum([], { nowMs: NOW }), [])
  assert.deepEqual(
    computeTopicMomentum([{ id: 1, nickname: 'A', content: '#tag', created_at: NOW }], { limit: 0, nowMs: NOW }),
    [],
  )
  assert.deepEqual(computeAuthorReciprocity([]), [])
  assert.deepEqual(
    computeAuthorReciprocity([{ id: 1, nickname: 'A', content: 'hi', created_at: NOW }], { limit: 0 }),
    [],
  )

  const emptyV10 = buildGuestbookHotV10([], { nowMs: NOW })
  assert.deepEqual(emptyV10.topicMomentum, [])
  assert.deepEqual(emptyV10.authorReciprocity, [])
})
