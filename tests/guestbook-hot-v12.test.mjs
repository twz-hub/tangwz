import assert from 'node:assert/strict'
import test from 'node:test'

const hotModule = await import('../src/lib/guestbook-hot.ts')

const {
  buildGuestbookHotV12,
  computeAuthorHeatBreakdown,
  computeRisingEntryVelocity,
} = hotModule

const NOW_MS = Date.parse('2026-12-13T12:00:00Z')

test('computeRisingEntryVelocity ranks recent top-level posts by velocity and excludes replies/stale posts', () => {
  const messages = [
    {
      id: 1,
      nickname: 'Alice',
      content: '刚刚发的新动态 #前端',
      created_at: Date.parse('2026-12-13T10:00:00Z'), // 2h ago
    },
    {
      id: 2,
      nickname: 'Bob',
      content: '支持一下',
      parent_id: 1,
      created_at: Date.parse('2026-12-13T10:30:00Z'),
    },
    {
      id: 3,
      nickname: 'Carol',
      content: '也来聊聊',
      parent_id: 1,
      created_at: Date.parse('2026-12-13T11:00:00Z'),
    },
    {
      id: 4,
      nickname: 'Dave',
      content: '两天前的普通留言',
      created_at: Date.parse('2026-12-11T12:00:00Z'), // 48h ago
    },
    {
      id: 5,
      nickname: 'Old',
      content: '超过窗口的旧留言',
      created_at: Date.parse('2026-12-01T12:00:00Z'),
    },
    {
      id: 6,
      nickname: 'Future',
      content: '未来时间',
      created_at: Date.parse('2026-12-14T12:00:00Z'),
    },
  ]

  const reactions = {
    1: { '🔥': { count: 3, reacted: true } },
  }

  const rising = computeRisingEntryVelocity(messages, {
    reactions,
    nowMs: NOW_MS,
    windowHours: 72,
    limit: 5,
  })

  assert.equal(rising.length, 2)
  assert.equal(rising[0].message.id, 1)
  assert.equal(rising[0].ageHours, 2)
  assert.equal(rising[0].reactionCount, 3)
  assert.equal(rising[0].replyCount, 2)
  assert.equal(rising[0].velocityLabel, '🚀 极速蹿升')
  assert.ok(rising[0].velocityScore > rising[1].velocityScore)
  assert.equal(rising[1].message.id, 4)
  assert.equal(rising[1].velocityLabel, '✨ 新鲜冒泡')
})

test('computeAuthorHeatBreakdown aggregates author heat scores, shares and top topics', () => {
  const messages = [
    {
      id: 10,
      nickname: 'Tangwz',
      content: '更新 #小窝 和 #前端',
      created_at: Date.parse('2026-12-13T08:00:00Z'),
    },
    {
      id: 11,
      nickname: 'Lixq',
      content: '收到 #小窝',
      parent_id: 10,
      created_at: Date.parse('2026-12-13T09:00:00Z'),
    },
    {
      id: 12,
      nickname: '   ',
      content: '匿名路过',
      created_at: Date.parse('2026-12-13T10:00:00Z'),
    },
  ]

  const reactions = {
    10: { '❤️': { count: 2, reacted: true } },
  }

  const breakdown = computeAuthorHeatBreakdown(messages, { reactions, limit: 5 })
  assert.equal(breakdown.length, 3)
  assert.equal(breakdown[0].nickname, 'Tangwz')
  assert.equal(breakdown[0].postCount, 1)
  assert.equal(breakdown[0].reactionReceived, 2)
  assert.equal(breakdown[0].heatScore, 5)
  assert.deepEqual(breakdown[0].topTopics, ['#前端', '#小窝'])
  assert.equal(breakdown[1].nickname, 'Lixq')
  assert.equal(breakdown[1].replyCount, 1)
  assert.equal(breakdown[2].nickname, '匿名')

  const totalShare = breakdown.reduce((sum, item) => sum + item.heatSharePct, 0)
  assert.ok(Math.abs(totalShare - 100) <= 0.2)
})

test('buildGuestbookHotV12 preserves v11 fields and adds risingEntries, authorHeatBreakdown and v12Summary', () => {
  const messages = [
    {
      id: 20,
      nickname: 'Tangwz',
      content: '十二期热榜测试 #小窝',
      created_at: Date.parse('2026-12-13T11:00:00Z'),
    },
    {
      id: 21,
      nickname: 'Lixq',
      content: '点赞支持',
      parent_id: 20,
      created_at: Date.parse('2026-12-13T11:30:00Z'),
    },
  ]

  const result = buildGuestbookHotV12(messages, {
    reactions: { 20: { '🔥': { count: 2, reacted: true } } },
    nowMs: NOW_MS,
  })

  assert.ok(result.interactionDensity)
  assert.ok(result.windvane)
  assert.equal(result.risingEntries.length, 1)
  assert.equal(result.authorHeatBreakdown.length, 2)
  assert.equal(result.v12Summary.risingCount, 1)
  assert.equal(result.v12Summary.topVelocityAuthor, 'Tangwz')
  assert.equal(result.v12Summary.topHeatAuthor, 'Tangwz')
})

test('v12 functions handle empty input safely', () => {
  assert.deepEqual(computeRisingEntryVelocity([], { nowMs: NOW_MS }), [])
  assert.deepEqual(computeAuthorHeatBreakdown([]), [])

  const v12 = buildGuestbookHotV12([], { nowMs: NOW_MS })
  assert.deepEqual(v12.risingEntries, [])
  assert.deepEqual(v12.authorHeatBreakdown, [])
  assert.equal(v12.v12Summary.risingCount, 0)
  assert.equal(v12.v12Summary.topVelocityAuthor, null)
  assert.equal(v12.v12Summary.topHeatAuthor, null)
})
