import assert from 'node:assert/strict'
import test from 'node:test'

const hotModule = await import('../src/lib/guestbook-hot.ts')

const {
  computeHotlistRankDiff,
  computeAuthorMomentum,
  buildGuestbookHotV16,
} = hotModule

const NOW_MS = Date.parse('2026-12-13T14:30:00Z')

test('computeHotlistRankDiff tracks new, up, down, same, and dropped entries', () => {
  const previous = [
    { message: { id: 1, nickname: 'Alice' }, rank: 1, score: 50 },
    { message: { id: 2, nickname: 'Bob' }, rank: 2, score: 40 },
    { message: { id: 3, nickname: 'Carol' }, rank: 3, score: 30 },
    { message: { id: 4, nickname: 'Dave' }, rank: 4, score: 20 },
  ]
  const current = [
    { message: { id: 3, nickname: 'Carol' }, rank: 1, score: 60 },
    { message: { id: 1, nickname: 'Alice' }, rank: 2, score: 52 },
    { message: { id: 5, nickname: 'Eve' }, rank: 3, score: 45 },
    { message: { id: 2, nickname: 'Bob' }, rank: 4, score: 35 },
  ]

  const diff = computeHotlistRankDiff(current, previous)
  assert.equal(diff.newCount, 1)
  assert.equal(diff.upCount, 1)
  assert.equal(diff.downCount, 2)
  assert.equal(diff.sameCount, 0)
  assert.equal(diff.droppedCount, 1)
  assert.equal(diff.topRiserId, 3)

  const byId = new Map(diff.entries.map((e) => [e.messageId, e]))
  assert.equal(byId.get(3).status, 'up')
  assert.equal(byId.get(3).rankDelta, 2)
  assert.equal(byId.get(1).status, 'down')
  assert.equal(byId.get(1).rankDelta, -1)
  assert.equal(byId.get(5).status, 'new')
  assert.equal(byId.get(5).previousRank, null)
  assert.equal(byId.get(4).status, 'dropped')
  assert.equal(byId.get(4).currentRank, null)

  const withoutDropped = computeHotlistRankDiff(current, previous, {
    includeDropped: false,
    limit: 2,
  })
  assert.equal(withoutDropped.entries.length, 2)
  assert.equal(withoutDropped.droppedCount, 1)
})

test('computeAuthorMomentum scores recent activity, replies, reactions, and assigns tiers', () => {
  const messages = [
    {
      id: 1,
      nickname: 'Alice',
      content: '近期留言 1',
      created_at: Date.parse('2026-12-12T10:00:00Z'),
    },
    {
      id: 2,
      nickname: 'Alice',
      content: '近期回复',
      parent_id: 1,
      created_at: Date.parse('2026-12-13T10:00:00Z'),
    },
    {
      id: 3,
      nickname: 'Alice',
      content: '近期留言 2',
      created_at: Date.parse('2026-12-13T12:00:00Z'),
    },
    {
      id: 4,
      nickname: 'Bob',
      content: '旧留言',
      created_at: Date.parse('2026-11-01T10:00:00Z'),
    },
    {
      id: 5,
      nickname: '   ',
      content: '匿名冒泡',
      created_at: Date.parse('2026-12-13T13:00:00Z'),
    },
  ]

  const reactions = {
    '1': { '❤️': { count: 3, reacted: true } },
    '3': { '🔥': { count: 2, reacted: false } },
  }

  const momentum = computeAuthorMomentum(messages, {
    reactions,
    nowMs: NOW_MS,
    recentWindowHours: 24 * 7,
    limit: 5,
  })

  assert.equal(momentum.length, 3)
  assert.equal(momentum[0].nickname, 'Alice')
  assert.equal(momentum[0].totalMessages, 3)
  assert.equal(momentum[0].recentMessages, 3)
  assert.equal(momentum[0].replyCount, 1)
  assert.equal(momentum[0].reactionReceived, 5)
  // 3*3 + 3*1 + 1*1.5 + 5*2 = 9 + 3 + 1.5 + 10 = 23.5
  assert.equal(momentum[0].momentumScore, 23.5)
  assert.equal(momentum[0].tier, 'supernova')

  assert.equal(momentum[1].nickname, '匿名')
  assert.equal(momentum[1].tier, 'steady')

  assert.equal(momentum[2].nickname, 'Bob')
  assert.equal(momentum[2].recentMessages, 0)
  assert.equal(momentum[2].tier, 'quiet')
})

test('buildGuestbookHotV16 preserves v15 fields and adds authorMomentum, rankDiff, and v16Summary', () => {
  const messages = [
    {
      id: 10,
      nickname: 'Tangwz',
      content: '十六期热榜测试',
      created_at: Date.parse('2026-12-13T10:00:00Z'),
    },
    {
      id: 11,
      nickname: 'Lixq',
      content: '支持支持',
      parent_id: 10,
      created_at: Date.parse('2026-12-13T11:00:00Z'),
    },
  ]

  const result = buildGuestbookHotV16(messages, {
    nowMs: NOW_MS,
    previousHotList: [
      { message: { id: 10, nickname: 'Tangwz' }, rank: 3, score: 10 },
    ],
  })

  // v15 fields preserved
  assert.ok(Array.isArray(result.replyChainMomentum))
  assert.ok(result.v15Summary)

  // v16 fields added
  assert.ok(result.authorMomentum.length >= 2)
  assert.equal(result.v16Summary.topMomentumAuthor, result.authorMomentum[0].nickname)
  assert.equal(result.rankDiff.entries.length > 0, true)
  assert.equal(result.v16Summary.topRiserId, 10)
})

test('v16 functions handle empty input safely', () => {
  assert.deepEqual(computeAuthorMomentum([]), [])
  assert.deepEqual(computeAuthorMomentum([{ id: 1, nickname: 'A', content: 'hi', created_at: NOW_MS }], { limit: 0 }), [])

  const emptyDiff = computeHotlistRankDiff([], [])
  assert.deepEqual(emptyDiff.entries, [])
  assert.equal(emptyDiff.newCount, 0)
  assert.equal(emptyDiff.topRiserId, null)

  const emptyV16 = buildGuestbookHotV16([], { nowMs: NOW_MS })
  assert.deepEqual(emptyV16.authorMomentum, [])
  assert.equal(emptyV16.v16Summary.topMomentumAuthor, null)
  assert.equal(emptyV16.v16Summary.risingAuthorCount, 0)
  assert.equal(emptyV16.v16Summary.newHotEntries, 0)
  assert.equal(emptyV16.v16Summary.topRiserId, null)
})
