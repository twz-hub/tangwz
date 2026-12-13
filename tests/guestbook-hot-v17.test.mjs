import assert from 'node:assert/strict'
import test from 'node:test'

const hotModule = await import('../src/lib/guestbook-hot.ts')

const {
  computeEngagementPulse,
  computeConversationBridges,
  buildGuestbookHotV17,
} = hotModule

const NOW_MS = Date.parse('2026-12-13T18:00:00Z')

test('computeEngagementPulse buckets messages, replies, reactions and detects accelerating trend', () => {
  const messages = [
    {
      id: 1,
      nickname: 'Alice',
      content: '早些时候的留言',
      created_at: NOW_MS - 20 * 3_600_000,
    },
    {
      id: 2,
      nickname: 'Bob',
      content: '最近活跃 1',
      created_at: NOW_MS - 3 * 3_600_000,
    },
    {
      id: 3,
      nickname: 'Carol',
      content: '最近回复',
      parent_id: 2,
      created_at: NOW_MS - 2 * 3_600_000,
    },
    {
      id: 4,
      nickname: 'Dave',
      content: '最近活跃 2',
      created_at: NOW_MS - 1 * 3_600_000,
    },
    {
      id: 5,
      nickname: 'Old',
      content: '窗口外留言',
      created_at: NOW_MS - 30 * 3_600_000,
    },
  ]

  const reactions = {
    '2': { '❤️': { count: 4, reacted: true } },
    '3': { '🔥': { count: 2, reacted: false } },
  }

  const pulse = computeEngagementPulse(messages, {
    reactions,
    nowMs: NOW_MS,
    windowHours: 24,
    bucketHours: 6,
  })

  assert.equal(pulse.buckets.length, 4)
  assert.equal(pulse.totalMessages, 4)
  assert.equal(pulse.totalReplies, 1)
  assert.equal(pulse.totalReactions, 6)
  assert.equal(pulse.trend, 'accelerating')
  assert.ok(pulse.peakBucket)
  assert.equal(pulse.peakBucket.bucketIndex, 3)
  // 3*2 + 1*1.5 + 6*1 = 13.5
  assert.equal(pulse.peakBucket.pulseScore, 13.5)
})

test('computeConversationBridges aggregates cross-author replies and respects includeSelfReplies', () => {
  const messages = [
    { id: 1, nickname: 'Tangwz', content: '主贴', created_at: NOW_MS - 5_000 },
    { id: 2, nickname: 'Lixq', content: '回复 1', parent_id: 1, created_at: NOW_MS - 4_000 },
    { id: 3, nickname: 'Lixq', content: '回复 2', parent_id: 1, created_at: NOW_MS - 2_000 },
    { id: 4, nickname: 'Tangwz', content: '自回复', parent_id: 1, created_at: NOW_MS - 1_000 },
    { id: 5, nickname: '   ', content: '匿名回复', parent_id: 2, created_at: NOW_MS - 500 },
    { id: 6, nickname: 'Ghost', content: '孤儿回复', parent_id: 999, created_at: NOW_MS - 100 },
  ]

  const bridges = computeConversationBridges(messages, { limit: 5 })
  assert.equal(bridges.length, 2)
  assert.deepEqual(bridges[0], {
    fromAuthor: 'Lixq',
    toAuthor: 'Tangwz',
    replyCount: 2,
    latestAt: NOW_MS - 2_000,
  })
  assert.deepEqual(bridges[1], {
    fromAuthor: '匿名',
    toAuthor: 'Lixq',
    replyCount: 1,
    latestAt: NOW_MS - 500,
  })

  const withSelf = computeConversationBridges(messages, { includeSelfReplies: true })
  assert.equal(withSelf.length, 3)
})

test('buildGuestbookHotV17 preserves v16 fields and adds engagementPulse, conversationBridges, and v17Summary', () => {
  const messages = [
    {
      id: 10,
      nickname: 'Tangwz',
      content: '十七期热榜测试',
      created_at: NOW_MS - 2 * 3_600_000,
    },
    {
      id: 11,
      nickname: 'Lixq',
      content: '一起加油',
      parent_id: 10,
      created_at: NOW_MS - 1 * 3_600_000,
    },
  ]

  const result = buildGuestbookHotV17(messages, {
    nowMs: NOW_MS,
    pulseWindowHours: 24,
    pulseBucketHours: 6,
  })

  // v16 fields preserved
  assert.ok(Array.isArray(result.authorMomentum))
  assert.ok(result.v16Summary)

  // v17 fields added
  assert.equal(result.engagementPulse.buckets.length, 4)
  assert.equal(result.conversationBridges.length, 1)
  assert.equal(result.v17Summary.pulseTrend, 'accelerating')
  assert.equal(result.v17Summary.bridgeCount, 1)
  assert.equal(result.v17Summary.topBridgePair, 'Lixq -> Tangwz')
  assert.ok(result.v17Summary.peakPulseScore > 0)
})

test('v17 functions handle empty and zero-limit inputs safely', () => {
  const emptyPulse = computeEngagementPulse([], { nowMs: NOW_MS })
  assert.equal(emptyPulse.totalMessages, 0)
  assert.equal(emptyPulse.peakBucket, null)
  assert.equal(emptyPulse.trend, 'idle')

  assert.deepEqual(computeConversationBridges([]), [])
  assert.deepEqual(
    computeConversationBridges([{ id: 1, nickname: 'A', content: 'hi', created_at: NOW_MS }], {
      limit: 0,
    }),
    [],
  )

  const emptyV17 = buildGuestbookHotV17([], { nowMs: NOW_MS })
  assert.equal(emptyV17.v17Summary.pulseTrend, 'idle')
  assert.equal(emptyV17.v17Summary.peakPulseScore, 0)
  assert.equal(emptyV17.v17Summary.bridgeCount, 0)
  assert.equal(emptyV17.v17Summary.topBridgePair, null)
})
