import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeTopicClusters,
  computeDecayAdjustedHotness,
  buildGuestbookHotV8,
} from '../src/lib/guestbook-hot.ts'

const HOUR_MS = 3_600_000
const NOW = Date.UTC(2026, 11, 12, 12, 0, 0)

test('computeTopicClusters aggregates stickers and hashtags with author diversity and heat labels', () => {
  const messages = [
    { id: 1, nickname: 'Tangwz', content: '周末去散步 [打卡] #日常', created_at: NOW - 5 * HOUR_MS },
    { id: 2, nickname: 'Lixq', content: '今天也要 [加油] #日常', created_at: NOW - 4 * HOUR_MS },
    { id: 3, nickname: 'Alice', content: '一起 [打卡] 呀 #日常', created_at: NOW - 2 * HOUR_MS },
  ]
  const reactions = {
    '1': { '🔥': { count: 2, reacted: false } },
    '3': { '❤️': { count: 1, reacted: true } },
  }
  const repliesByParent = {
    1: [{ id: 4, nickname: 'Bob', content: '我也去', created_at: NOW - 1 * HOUR_MS, parent_id: 1 }],
  }

  const clusters = computeTopicClusters(messages, { reactions, repliesByParent, limit: 5 })
  assert.equal(clusters.length, 3)
  assert.equal(clusters[0].topic, '#日常')
  assert.equal(clusters[0].messageCount, 3)
  assert.equal(clusters[0].uniqueAuthors, 3)
  assert.equal(clusters[0].reactionCount, 3)
  assert.equal(clusters[0].replyCount, 1)
  assert.equal(clusters[0].heatLabel, '🔥 热门焦点')
  assert.equal(clusters[1].topic, '[打卡]')
  assert.equal(clusters[2].topic, '[加油]')
})

test('computeDecayAdjustedHotness applies half-life decay and freshness labels', () => {
  const messages = [
    { id: 1, nickname: 'Tangwz', content: '刚刚发的热门动态', created_at: NOW - 2 * HOUR_MS },
    { id: 2, nickname: 'Lixq', content: '三天前的旧动态', created_at: NOW - 72 * HOUR_MS },
    { id: 3, nickname: 'Alice', content: '十二小时前的动态', created_at: NOW - 12 * HOUR_MS },
    { id: 4, nickname: 'Bob', content: '子回复不参与主榜', created_at: NOW - 1 * HOUR_MS, parent_id: 1 },
  ]
  const reactions = {
    '1': { '🔥': { count: 3, reacted: false } },
    '2': { '🔥': { count: 4, reacted: false } },
    '3': { '👍': { count: 2, reacted: false } },
  }

  const decayed = computeDecayAdjustedHotness(messages, {
    reactions,
    nowMs: NOW,
    halfLifeHours: 36,
    limit: 5,
  })

  assert.equal(decayed.length, 3)
  assert.equal(decayed[0].message.id, 1)
  assert.equal(decayed[0].rank, 1)
  assert.equal(decayed[0].freshnessLabel, '⚡ 刚刚爆发')
  assert.ok(decayed[0].decayFactor > 0.9)
  assert.equal(decayed[1].message.id, 3)
  assert.equal(decayed[1].freshnessLabel, '🔥 当下热议')
  assert.equal(decayed[2].message.id, 2)
  assert.equal(decayed[2].freshnessLabel, '🕰️ 经典余温')
  assert.equal(decayed[2].decayFactor, 0.25)
})

test('buildGuestbookHotV8 integrates v7 metrics with topicClusters, decayHotTop, and dominantMoodLabel', () => {
  const messages = [
    { id: 1, nickname: 'Tangwz', content: '今天很开心 [撒花] #周末', created_at: NOW - 1 * HOUR_MS },
    { id: 2, nickname: 'Lixq', content: '我也来 [撒花] #周末', created_at: NOW - 2 * HOUR_MS },
    { id: 3, nickname: 'Alice', content: '这是一条没有标签但写得很认真的长留言内容。', created_at: NOW - 10 * HOUR_MS },
  ]
  const reactions = {
    '1': { '🔥': { count: 3, reacted: false } },
    '2': { '❤️': { count: 2, reacted: false } },
  }

  const v8 = buildGuestbookHotV8(messages, {
    reactions,
    nowMs: NOW,
    limit: 2,
    topicClusterLimit: 2,
    decayLimit: 2,
    halfLifeHours: 24,
  })

  assert.equal(v8.hotTop.length, 2)
  assert.equal(v8.topicClusters.length, 2)
  assert.equal(v8.decayHotTop.length, 2)
  assert.ok(v8.dominantMoodLabel.includes('🔥 热门焦点'))
})

test('buildGuestbookHotV8 handles empty input safely', () => {
  const v8 = buildGuestbookHotV8([], { nowMs: NOW })
  assert.deepEqual(v8.hotTop, [])
  assert.deepEqual(v8.topicClusters, [])
  assert.deepEqual(v8.decayHotTop, [])
  assert.equal(v8.dominantMoodLabel, '🌙 静谧时刻')
})
