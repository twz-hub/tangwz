import assert from 'node:assert/strict'
import test from 'node:test'

const hotModule = await import('../src/lib/guestbook-hot.ts')

const {
  buildGuestbookHotV15,
  computeReplyChainMomentum,
  computeGuestbookWindowComparison,
} = hotModule

const NOW_MS = Date.parse('2026-12-13T14:30:00Z')

test('computeReplyChainMomentum scores nested reply chains, participants, reactions, and recency', () => {
  const messages = [
    {
      id: 1,
      nickname: 'Alice',
      content: '发起一个深度讨论帖 #小窝',
      created_at: Date.parse('2026-12-12T10:00:00Z'),
    },
    {
      id: 2,
      nickname: 'Bob',
      content: '第一层回复',
      parent_id: 1,
      created_at: Date.parse('2026-12-13T10:00:00Z'),
    },
    {
      id: 3,
      nickname: 'Carol',
      content: '第二层嵌套回复',
      parent_id: 2,
      created_at: Date.parse('2026-12-13T12:00:00Z'),
    },
    {
      id: 4,
      nickname: 'Dave',
      content: '普通单条留言',
      created_at: Date.parse('2026-12-10T08:00:00Z'),
    },
  ]

  const reactions = {
    '1': { '❤️': { count: 3, reacted: true } },
    '3': { '🔥': { count: 1, reacted: false } },
  }

  const chains = computeReplyChainMomentum(messages, {
    reactions,
    nowMs: NOW_MS,
    recentWindowHours: 24,
    limit: 5,
  })

  assert.equal(chains.length, 2)
  assert.equal(chains[0].rootId, 1)
  assert.equal(chains[0].directReplies, 1)
  assert.equal(chains[0].totalReplies, 2)
  assert.equal(chains[0].maxDepth, 2)
  assert.equal(chains[0].uniqueParticipants, 3)
  assert.equal(chains[0].reactionCount, 4)
  assert.equal(chains[0].recentActivityCount, 2)
  // 2*2.5 + 2*3 + 3*2 + 4*1.5 + 2*2 = 5 + 6 + 6 + 6 + 4 = 27
  assert.equal(chains[0].momentumScore, 27)
  assert.equal(chains[0].momentumLabel, '🔥 高能讨论')

  assert.equal(chains[1].rootId, 4)
  assert.equal(chains[1].totalReplies, 0)
  assert.equal(chains[1].momentumLabel, '🌱 刚刚起步')
})

test('computeGuestbookWindowComparison compares current and previous time windows', () => {
  const messages = [
    // Current 7d window (Dec 6 14:30 .. Dec 13 14:30)
    {
      id: 10,
      nickname: 'Alice',
      content: '本周留言1',
      created_at: Date.parse('2026-12-12T10:00:00Z'),
    },
    {
      id: 11,
      nickname: 'Bob',
      content: '本周回复1',
      parent_id: 10,
      created_at: Date.parse('2026-12-13T09:00:00Z'),
    },
    {
      id: 12,
      nickname: 'Carol',
      content: '本周留言2',
      created_at: Date.parse('2026-12-08T10:00:00Z'),
    },
    // Previous 7d window (Nov 29 14:30 .. Dec 6 14:30)
    {
      id: 13,
      nickname: 'Dave',
      content: '上周留言1',
      created_at: Date.parse('2026-12-03T10:00:00Z'),
    },
    {
      id: 14,
      nickname: 'Eve',
      content: '上周回复1',
      parent_id: 13,
      created_at: Date.parse('2026-12-04T10:00:00Z'),
    },
  ]

  const reactions = {
    '10': { '👍': { count: 2, reacted: true } },
    '13': { '❤️': { count: 1, reacted: false } },
  }

  const cmp = computeGuestbookWindowComparison(messages, {
    reactions,
    nowMs: NOW_MS,
    windowHours: 24 * 7,
  })

  assert.equal(cmp.windowHours, 168)
  assert.equal(cmp.currentCount, 3)
  assert.equal(cmp.previousCount, 2)
  assert.equal(cmp.countDelta, 1)
  assert.equal(cmp.countChangePct, 50)
  assert.equal(cmp.currentReplies, 1)
  assert.equal(cmp.previousReplies, 1)
  assert.equal(cmp.currentReactions, 2)
  assert.equal(cmp.previousReactions, 1)
  assert.equal(cmp.trend, 'up')
  assert.match(cmp.comparisonText, /近 7 天共 3 条留言（较前周期 \+50\.0%）/)
})

test('buildGuestbookHotV15 preserves v14 fields and adds replyChainMomentum, windowComparison, and v15Summary', () => {
  const messages = [
    {
      id: 100,
      nickname: 'Tangwz',
      content: '十五期上线测试',
      created_at: Date.parse('2026-12-13T10:00:00Z'),
    },
    {
      id: 101,
      nickname: 'Lixq',
      content: '支持支持',
      parent_id: 100,
      created_at: Date.parse('2026-12-13T11:00:00Z'),
    },
  ]

  const result = buildGuestbookHotV15(messages, {
    nowMs: NOW_MS,
    replyChainLimit: 3,
    comparisonWindowHours: 24 * 7,
  })

  // v14 fields preserved
  assert.ok(Array.isArray(result.authorEngagement))
  assert.equal(result.v14Highlights.topEngagedAuthor, 'Tangwz')
  assert.ok(result.v14Summary)

  // v15 fields added
  assert.equal(result.replyChainMomentum.length, 1)
  assert.equal(result.replyChainMomentum[0].rootId, 100)
  assert.equal(result.windowComparison.currentCount, 2)
  assert.equal(result.v15Summary.activeChainCount, 1)
  assert.equal(result.v15Summary.hottestChainRootId, 100)
  assert.equal(result.v15Summary.trend, 'up')
  assert.match(result.v15Summary.comparisonText, /近 7 天共 2 条留言（上周期无留言）/)
})

test('v15 functions handle empty input safely', () => {
  assert.deepEqual(computeReplyChainMomentum([]), [])

  const emptyCmp = computeGuestbookWindowComparison([], { nowMs: NOW_MS })
  assert.equal(emptyCmp.currentCount, 0)
  assert.equal(emptyCmp.previousCount, 0)
  assert.equal(emptyCmp.countChangePct, 0)
  assert.equal(emptyCmp.trend, 'flat')
  assert.equal(emptyCmp.comparisonText, '近 7 天暂无留言')

  const emptyV15 = buildGuestbookHotV15([], { nowMs: NOW_MS })
  assert.deepEqual(emptyV15.replyChainMomentum, [])
  assert.equal(emptyV15.v15Summary.activeChainCount, 0)
  assert.equal(emptyV15.v15Summary.hottestChainRootId, null)
  assert.equal(emptyV15.v15Summary.trend, 'flat')
})
