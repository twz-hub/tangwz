import assert from 'node:assert/strict'
import test from 'node:test'

const hotModule = await import('../src/lib/guestbook-hot.ts')

const {
  computeReplyLatencyStats,
  computeThreadDepthDistribution,
  buildGuestbookHotV18,
} = hotModule

const NOW_MS = Date.parse('2026-12-13T18:00:00Z')

test('computeReplyLatencyStats computes average, median, min/max, and 1h rate', () => {
  const messages = [
    { id: 1, nickname: 'Tangwz', content: '主贴', created_at: NOW_MS - 10 * 3_600_000 },
    // latency: 30m (1_800_000)
    { id: 2, nickname: 'Lixq', content: '快回复', parent_id: 1, created_at: NOW_MS - 9.5 * 3_600_000 },
    // latency: 60m (3_600_000)
    { id: 3, nickname: 'Alice', content: '一小时内', parent_id: 1, created_at: NOW_MS - 9 * 3_600_000 },
    // latency: 3h (10_800_000)
    { id: 4, nickname: 'Bob', content: '三小时后', parent_id: 1, created_at: NOW_MS - 7 * 3_600_000 },
    // orphan reply (ignored)
    { id: 5, nickname: 'Ghost', content: '孤儿', parent_id: 999, created_at: NOW_MS - 1_000 },
    // negative latency (ignored)
    { id: 6, nickname: 'TimeTraveler', content: '早于父贴', parent_id: 1, created_at: NOW_MS - 12 * 3_600_000 },
  ]

  const stats = computeReplyLatencyStats(messages, { nowMs: NOW_MS })
  assert.equal(stats.replyCount, 3)
  assert.equal(stats.fastestLatencyMs, 1_800_000)
  assert.equal(stats.slowestLatencyMs, 10_800_000)
  assert.equal(stats.medianLatencyMs, 3_600_000)
  assert.equal(stats.averageLatencyMs, 5_400_000)
  assert.equal(stats.withinOneHourCount, 2)
  assert.equal(stats.withinOneHourRate, 0.6667)

  // Window filter: only id 4 (7h ago) is within last 8 hours
  const windowed = computeReplyLatencyStats(messages, { nowMs: NOW_MS, windowHours: 8 })
  assert.equal(windowed.replyCount, 1)
  assert.equal(windowed.medianLatencyMs, 10_800_000)
  assert.equal(windowed.withinOneHourRate, 0)
})

test('computeThreadDepthDistribution computes depths, counts, and handles cycles safely', () => {
  const messages = [
    { id: 1, nickname: 'Tangwz', content: 'root 1', created_at: NOW_MS - 5_000 },
    { id: 2, nickname: 'Lixq', content: 'depth 2', parent_id: 1, created_at: NOW_MS - 4_000 },
    { id: 3, nickname: 'Tangwz', content: 'depth 3', parent_id: 2, created_at: NOW_MS - 3_000 },
    { id: 4, nickname: 'Alice', content: 'root 2 (orphan)', parent_id: 999, created_at: NOW_MS - 2_000 },
  ]

  const dist = computeThreadDepthDistribution(messages)
  assert.equal(dist.maxDepth, 3)
  assert.equal(dist.rootCount, 2)
  assert.equal(dist.nestedReplyCount, 2)
  assert.equal(dist.averageDepth, 1.75)
  assert.deepEqual(dist.byDepth, [
    { depth: 1, count: 2 },
    { depth: 2, count: 1 },
    { depth: 3, count: 1 },
  ])

  // Cycle protection: 10 -> 11 -> 10
  const cyclic = [
    { id: 10, nickname: 'A', content: 'c1', parent_id: 11, created_at: NOW_MS - 2_000 },
    { id: 11, nickname: 'B', content: 'c2', parent_id: 10, created_at: NOW_MS - 1_000 },
  ]
  const cyclicDist = computeThreadDepthDistribution(cyclic)
  assert.ok(cyclicDist.maxDepth >= 1)
  assert.equal(cyclicDist.rootCount + cyclicDist.nestedReplyCount, 2)
})

test('buildGuestbookHotV18 preserves v17 fields and adds replyLatency, threadDepth, and v18Summary', () => {
  const messages = [
    { id: 10, nickname: 'Tangwz', content: '十八期热榜', created_at: NOW_MS - 2 * 3_600_000 },
    { id: 11, nickname: 'Lixq', content: '收到', parent_id: 10, created_at: NOW_MS - 1.5 * 3_600_000 },
  ]

  const result = buildGuestbookHotV18(messages, { nowMs: NOW_MS })

  // v17 fields preserved
  assert.ok(result.engagementPulse)
  assert.ok(Array.isArray(result.conversationBridges))
  assert.ok(result.v17Summary)

  // v18 fields added
  assert.equal(result.replyLatency.replyCount, 1)
  assert.equal(result.replyLatency.medianLatencyMs, 1_800_000)
  assert.equal(result.threadDepth.maxDepth, 2)
  assert.deepEqual(result.v18Summary, {
    replyCount: 1,
    medianReplyLatencyMs: 1_800_000,
    withinOneHourRate: 1,
    maxThreadDepth: 2,
  })
})

test('v18 functions handle empty inputs safely', () => {
  const emptyLatency = computeReplyLatencyStats([], { nowMs: NOW_MS })
  assert.equal(emptyLatency.replyCount, 0)
  assert.equal(emptyLatency.fastestLatencyMs, null)
  assert.equal(emptyLatency.slowestLatencyMs, null)
  assert.equal(emptyLatency.withinOneHourRate, 0)

  const emptyDepth = computeThreadDepthDistribution([])
  assert.equal(emptyDepth.maxDepth, 0)
  assert.equal(emptyDepth.averageDepth, 0)
  assert.deepEqual(emptyDepth.byDepth, [])

  const emptyV18 = buildGuestbookHotV18([], { nowMs: NOW_MS })
  assert.deepEqual(emptyV18.v18Summary, {
    replyCount: 0,
    medianReplyLatencyMs: 0,
    withinOneHourRate: 0,
    maxThreadDepth: 0,
  })
})
