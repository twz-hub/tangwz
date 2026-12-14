import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

const source = readFileSync(new URL('../src/lib/guestbook-hot.ts', import.meta.url), 'utf8')
const script = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText

const module = { exports: {} }
vm.runInNewContext(script, { module, exports: module.exports })
const {
  countMessageReactions,
  scoreGuestbookMessage,
  rankHotGuestbookMessages,
  rankActiveGuestbookAuthors,
  extractHotGuestbookTopics,
  buildGuestbookRisingHighlights,
  diversifyHotGuestbookList,
  aggregateGuestbookTopicHeat,
  scoreEngagementVelocity,
  rankThreadMomentum,
  computeAuthorDiversityEntropy,
  buildCuratedGuestbookDigest,
  detectGuestbookSpamDampening,
  rankSpamDampenedHotMessages,
  detectBreakoutGuestbookMessages,
  scoreAuthorRisingStars,
  computeEngagementDecayLeaderboard,
} = module.exports

const NOW = 1_700_000_000_000

test('countMessageReactions sums positive reaction counts for a message', () => {
  const reactions = {
    '10': {
      '❤️': { count: 3, reacted: true },
      '👍': { count: 2, reacted: false },
      '🎉': { count: 0, reacted: false },
    },
  }
  assert.equal(countMessageReactions(reactions, 10), 5)
  assert.equal(countMessageReactions(reactions, 99), 0)
  assert.equal(countMessageReactions(undefined, 10), 0)
})

test('rankHotGuestbookMessages ranks by engagement, pin status, length, and recency', () => {
  const messages = [
    { id: 1, nickname: 'A', content: 'hi', created_at: NOW - 30 * 86_400_000 },
    { id: 2, nickname: 'B', content: 'A very thoughtful and detailed message for the guestbook!', created_at: NOW - 2 * 86_400_000 },
    { id: 3, nickname: 'C', content: 'Popular', created_at: NOW - 10 * 86_400_000 },
    { id: 4, nickname: 'D', content: 'Pinned', created_at: NOW - 20 * 86_400_000 },
  ]
  const reactions = {
    '3': { '❤️': { count: 4, reacted: true } },
    '2': { '👍': { count: 1, reacted: false } },
  }

  const ranked = rankHotGuestbookMessages(messages, {
    reactions,
    pinnedIds: [4],
    nowMs: NOW,
    limit: 3,
  })

  assert.equal(ranked.length, 3)
  assert.deepEqual(
    ranked.map((item) => ({ id: item.message.id, rank: item.rank })),
    [
      { id: 3, rank: 1 },
      { id: 4, rank: 2 },
      { id: 2, rank: 3 },
    ],
  )
  assert.equal(ranked[0].reactionCount, 4)
  assert.equal(ranked[1].isPinned, true)
  assert.ok(scoreGuestbookMessage(messages[2], { reactions, nowMs: NOW }).score > 40)
})

test('guestbook hotlist v2 supports reply boost, timeRange filter, active authors, and hot topics', () => {
  const messages = [
    { id: 10, nickname: 'Alice', content: 'Old post [抱抱] #旅行', created_at: NOW - 45 * 86_400_000 },
    { id: 11, nickname: 'Bob', content: 'Recent post [抱抱] [比心] #旅行', created_at: NOW - 3 * 86_400_000 },
    { id: 12, nickname: 'Alice', content: 'Reply msg', created_at: NOW - 2 * 86_400_000, parent_id: 11 },
  ]
  const repliesByParent = new Map([[11, [messages[2]]]])
  const reactions = {
    '11': { '❤️': { count: 2, reacted: true } },
  }

  const recent7d = rankHotGuestbookMessages([messages[0], messages[1]], {
    reactions,
    repliesByParent,
    timeRange: '7d',
    nowMs: NOW,
  })
  assert.equal(recent7d.length, 1)
  assert.equal(recent7d[0].message.id, 11)
  assert.equal(recent7d[0].replyCount, 1)
  assert.ok(recent7d[0].badge.length > 0)

  const authors = rankActiveGuestbookAuthors(messages, reactions, 5)
  assert.equal(authors.length, 2)
  assert.ok(authors.some((a) => a.nickname === 'Alice' && a.messageCount === 2))
  assert.ok(authors.some((a) => a.nickname === 'Bob' && a.reactionReceived === 2))

  const topics = extractHotGuestbookTopics(messages, 5)
  assert.ok(topics.some((t) => t.topic === '[抱抱]' && t.count === 2))
  assert.ok(topics.some((t) => t.topic === '#旅行' && t.count === 2))
})

test('buildGuestbookRisingHighlights computes velocity, momentumLabel, and respects windowHours & limit', () => {
  assert.equal(buildGuestbookRisingHighlights([], { nowMs: NOW }).length, 0)

  const hour = 3_600_000
  const messages = [
    // 2h old, 3 reactions (6 pts) + 1 reply (3 pts) = 9 pts -> velocity 4.5/h -> surging
    { id: 101, nickname: 'A', content: 'Surging post', created_at: NOW - 2 * hour },
    // 10h old, 2 reactions (4 pts) + 1 reply (3 pts) = 7 pts -> velocity 0.7/h -> rising
    { id: 102, nickname: 'B', content: 'Rising post', created_at: NOW - 10 * hour },
    // 48h old, 1 reaction (2 pts) -> velocity 0.04/h -> steady
    { id: 103, nickname: 'C', content: 'Steady post', created_at: NOW - 48 * hour },
    // 100h old -> outside default 72h window
    { id: 104, nickname: 'D', content: 'Expired post', created_at: NOW - 100 * hour },
    // Reply to 101 (excluded by default)
    { id: 105, nickname: 'E', content: 'Reply to 101', created_at: NOW - 1 * hour, parent_id: 101 },
    // Reply to 102 (excluded by default)
    { id: 106, nickname: 'F', content: 'Reply to 102', created_at: NOW - 5 * hour, parent_id: 102 },
  ]

  const reactions = {
    '101': { '❤️': { count: 3, reacted: true } },
    '102': { '👍': { count: 2, reacted: false } },
    '103': { '🎉': { count: 1, reacted: false } },
    '104': { '❤️': { count: 10, reacted: true } },
  }

  const highlights = buildGuestbookRisingHighlights(messages, {
    reactions,
    nowMs: NOW,
    windowHours: 72,
    limit: 3,
  })

  assert.equal(highlights.length, 3)
  assert.equal(
    JSON.stringify(highlights.map((h) => ({ id: h.message.id, rank: h.rank, label: h.momentumLabel }))),
    JSON.stringify([
      { id: 101, rank: 1, label: 'surging' },
      { id: 102, rank: 2, label: 'rising' },
      { id: 103, rank: 3, label: 'steady' },
    ]),
  )
  assert.equal(highlights[0].reactionCount, 3)
  assert.equal(highlights[0].replyCount, 1)
  assert.equal(highlights[0].velocityPerHour, 4.5)

  const withReplies = buildGuestbookRisingHighlights(messages, {
    reactions,
    nowMs: NOW,
    includeReplies: true,
    limit: 10,
  })
  assert.ok(withReplies.some((h) => h.message.id === 105))
})

test('diversifyHotGuestbookList caps entries per author and re-indexes rank', () => {
  const messages = [
    { id: 1, nickname: 'Alice', content: 'Post 1', created_at: NOW - 1000 },
    { id: 2, nickname: 'Alice', content: 'Post 2', created_at: NOW - 2000 },
    { id: 3, nickname: 'Alice', content: 'Post 3', created_at: NOW - 3000 },
    { id: 4, nickname: 'Bob', content: 'Post 4', created_at: NOW - 4000 },
  ]
  const reactions = {
    '1': { '❤️': { count: 5, reacted: true } },
    '2': { '❤️': { count: 4, reacted: true } },
    '3': { '❤️': { count: 3, reacted: true } },
    '4': { '❤️': { count: 2, reacted: true } },
  }
  const ranked = rankHotGuestbookMessages(messages, { reactions, nowMs: NOW, limit: 10 })
  const diversified = diversifyHotGuestbookList(ranked, 2, 3)
  assert.equal(
    JSON.stringify(diversified.map((item) => ({ id: item.message.id, rank: item.rank }))),
    JSON.stringify([
      { id: 1, rank: 1 },
      { id: 2, rank: 2 },
      { id: 4, rank: 3 },
    ]),
  )
})

test('aggregateGuestbookTopicHeat ranks topics by total reactions and replies', () => {
  const messages = [
    { id: 201, nickname: 'A', content: 'Hello #旅行 [抱抱]', created_at: NOW - 1000 },
    { id: 202, nickname: 'B', content: 'Again #旅行', created_at: NOW - 2000 },
    { id: 203, nickname: 'C', content: 'Other #美食', created_at: NOW - 3000 },
  ]
  const reactions = {
    '201': { '❤️': { count: 3, reacted: true } },
    '202': { '👍': { count: 2, reacted: false } },
    '203': { '🎉': { count: 1, reacted: false } },
  }
  const repliesByParent = new Map([[201, [{ id: 204, nickname: 'D', content: 'nice', created_at: NOW }]]])
  const heat = aggregateGuestbookTopicHeat(messages, reactions, repliesByParent, 5)
  assert.equal(
    JSON.stringify(heat),
    JSON.stringify([
      { topic: '#旅行', messageCount: 2, totalEngagement: 6, avgEngagement: 3 },
      { topic: '[抱抱]', messageCount: 1, totalEngagement: 4, avgEngagement: 4 },
      { topic: '#美食', messageCount: 1, totalEngagement: 1, avgEngagement: 1 },
    ]),
  )
})

test('scoreEngagementVelocity applies exponential time decay to engagement', () => {
  const freshMsg = { id: 301, nickname: 'Alice', content: 'Fresh post', created_at: NOW - 2 * 3_600_000 }
  const oldMsg = { id: 302, nickname: 'Bob', content: 'Old post', created_at: NOW - 96 * 3_600_000 }
  const reactions = {
    '301': { '❤️': { count: 4, reacted: true } },
    '302': { '❤️': { count: 4, reacted: true } },
  }
  const repliesByParent = new Map([[301, [{ id: 303, nickname: 'C', content: 'hi', created_at: NOW }]]])

  const fresh = scoreEngagementVelocity(freshMsg, { reactions, repliesByParent, nowMs: NOW, halfLifeHours: 48 })
  const old = scoreEngagementVelocity(oldMsg, { reactions, nowMs: NOW, halfLifeHours: 48 })

  assert.equal(fresh.engagementTotal, 11)
  assert.equal(fresh.tier, 'surging')
  assert.ok(fresh.velocityScore > old.velocityScore)
  assert.equal(old.decayFactor, 0.25)
  assert.equal(old.tier, 'cooling')
})

test('rankThreadMomentum ranks root threads by replies, unique repliers, reactions, and recency', () => {
  const messages = [
    { id: 401, nickname: 'Alice', content: 'Root 1', created_at: NOW - 2 * 86_400_000 },
    { id: 402, nickname: 'Bob', content: 'Reply 1a', created_at: NOW - 86_400_000, parent_id: 401 },
    { id: 403, nickname: 'Carol', content: 'Reply 1b', created_at: NOW - 3_600_000, parent_id: 401 },
    { id: 404, nickname: 'Dave', content: 'Root 2', created_at: NOW - 20 * 86_400_000 },
    { id: 405, nickname: 'Eve', content: 'Reply 2a', created_at: NOW - 19 * 86_400_000, parent_id: 404 },
  ]
  const reactions = {
    '401': { '❤️': { count: 2, reacted: true } },
    '403': { '👍': { count: 1, reacted: false } },
  }

  const ranked = rankThreadMomentum(messages, reactions, NOW, 5)
  assert.equal(ranked.length, 2)
  assert.equal(ranked[0].rootId, 401)
  assert.equal(ranked[0].replyCount, 2)
  assert.equal(ranked[0].uniqueRepliers, 2)
  assert.equal(ranked[0].reactionCount, 3)
  assert.equal(ranked[0].momentumLabel, '🔥 高能讨论')
  assert.equal(ranked[1].rootId, 404)
  assert.ok(ranked[0].momentumScore > ranked[1].momentumScore)
})

test('computeAuthorDiversityEntropy measures Shannon entropy and dominant author share', () => {
  const empty = computeAuthorDiversityEntropy([])
  assert.equal(empty.totalMessages, 0)
  assert.equal(empty.diversityLabel, '🫧 暂无数据')

  const balanced = computeAuthorDiversityEntropy([
    { id: 1, nickname: 'Alice', content: 'a', created_at: NOW },
    { id: 2, nickname: 'Bob', content: 'b', created_at: NOW },
    { id: 3, nickname: 'Carol', content: 'c', created_at: NOW },
    { id: 4, nickname: 'Dave', content: 'd', created_at: NOW },
  ])
  assert.equal(balanced.uniqueAuthors, 4)
  assert.equal(balanced.normalizedEntropy, 1)
  assert.equal(balanced.dominantSharePct, 25)
  assert.equal(balanced.diversityLabel, '🌈 多元共鸣')

  const dominated = computeAuthorDiversityEntropy([
    { id: 1, nickname: 'Alice', content: '1', created_at: NOW },
    { id: 2, nickname: 'Alice', content: '2', created_at: NOW },
    { id: 3, nickname: 'Alice', content: '3', created_at: NOW },
    { id: 4, nickname: 'Alice', content: '4', created_at: NOW },
    { id: 5, nickname: 'Bob', content: '5', created_at: NOW },
  ])
  assert.equal(dominated.dominantAuthor, 'Alice')
  assert.equal(dominated.dominantSharePct, 80)
  assert.ok(dominated.normalizedEntropy < 0.8)
})

test('detectGuestbookSpamDampening and rankSpamDampenedHotMessages penalize burst, duplicate, and ultra-short posts', () => {
  const min = 60_000
  const messages = [
    { id: 501, nickname: 'Spammer', content: 'hi', created_at: NOW - 3 * min },
    { id: 502, nickname: 'Spammer', content: 'hi', created_at: NOW - 2 * min },
    { id: 503, nickname: 'Spammer', content: 'Another burst', created_at: NOW - 1 * min },
    { id: 504, nickname: 'Alice', content: 'A thoughtful and unique guestbook message!', created_at: NOW - 5 * min },
  ]
  const reactions = {
    '501': { '❤️': { count: 3, reacted: true } },
    '504': { '❤️': { count: 2, reacted: true } },
  }

  const dampen = detectGuestbookSpamDampening(messages)
  const spamEntry = dampen.get(501)
  assert.ok(spamEntry)
  assert.ok(spamEntry.reasons.includes('burst_flood'))
  assert.ok(spamEntry.reasons.includes('duplicate_content'))
  assert.ok(spamEntry.reasons.includes('ultra_short'))
  assert.ok(spamEntry.dampenFactor < 0.5)

  const cleanEntry = dampen.get(504)
  assert.equal(cleanEntry.dampenFactor, 1)
  assert.equal(cleanEntry.reasons.length, 0)

  const ranked = rankSpamDampenedHotMessages(messages, { reactions, nowMs: NOW, limit: 4 })
  assert.equal(ranked[0].message.id, 504)
  assert.equal(ranked[0].rank, 1)
  assert.ok(ranked.find((x) => x.message.id === 501).score < ranked[0].score)
})

test('detectBreakoutGuestbookMessages identifies breakout vs steady messages and excludes replies', () => {
  assert.equal(detectBreakoutGuestbookMessages([], { nowMs: NOW }).length, 0)

  const hour = 3_600_000
  const messages = [
    // Fresh 2h old with 3 reactions (6 pts) + 1 reply (3 pts) = 9 pts -> breakout
    { id: 601, nickname: 'Alice', content: 'Breakout post', created_at: NOW - 2 * hour },
    // Older 48h old with 2 reactions (4 pts) -> steady
    { id: 602, nickname: 'Bob', content: 'Steady post', created_at: NOW - 48 * hour },
    // Below minEngagement (1 reaction = 2 pts, if minEngagement=3)
    { id: 603, nickname: 'Carol', content: 'Low engagement', created_at: NOW - 1 * hour },
    // Reply to 601 (should be excluded)
    { id: 604, nickname: 'Dave', content: 'Reply', created_at: NOW - 1 * hour, parent_id: 601 },
  ]
  const reactions = {
    '601': { '❤️': { count: 3, reacted: true } },
    '602': { '👍': { count: 2, reacted: false } },
    '603': { '🎉': { count: 1, reacted: false } },
  }
  const repliesByParent = new Map([[601, [messages[3]]]])

  const breakouts = detectBreakoutGuestbookMessages(messages, {
    reactions,
    repliesByParent,
    nowMs: NOW,
    recentWindowHours: 12,
    minEngagement: 3,
    limit: 5,
  })

  assert.equal(breakouts.length, 2)
  assert.equal(breakouts[0].message.id, 601)
  assert.equal(breakouts[0].rank, 1)
  assert.equal(breakouts[0].tier, 'breakout')
  assert.equal(breakouts[0].isBreakout, true)
  assert.ok(breakouts[0].breakoutRatio >= 2)
  assert.equal(breakouts[1].message.id, 602)
  assert.equal(breakouts[1].tier, 'accelerating')
  assert.equal(breakouts[1].isBreakout, false)
})

test('buildCuratedGuestbookDigest ranks root messages with decay, author cap, and highlightReason', () => {
  assert.equal(buildCuratedGuestbookDigest([], { nowMs: NOW }).length, 0)

  const hour = 3_600_000
  const messages = [
    { id: 701, nickname: 'Alice', content: 'Pinned welcome message for everyone!', created_at: NOW - 12 * hour, is_pinned: true },
    { id: 702, nickname: 'Alice', content: 'Another post by Alice', created_at: NOW - 1 * hour },
    { id: 703, nickname: 'Alice', content: 'Third post by Alice should be capped', created_at: NOW - 1 * hour },
    { id: 704, nickname: 'Bob', content: 'High engagement thread', created_at: NOW - 2 * hour },
    { id: 705, nickname: 'Carol', content: 'Reply to 704', created_at: NOW - 1 * hour, parent_id: 704 },
  ]
  const reactions = {
    '701': { '❤️': { count: 2, reacted: true } },
    '702': { '👍': { count: 3, reacted: false } },
    '703': { '🎉': { count: 1, reacted: false } },
    '704': { '❤️': { count: 5, reacted: true } },
  }
  const repliesByParent = new Map([[704, [messages[4]]]])

  const digest = buildCuratedGuestbookDigest(messages, {
    reactions,
    repliesByParent,
    nowMs: NOW,
    halfLifeHours: 24,
    maxPerAuthor: 2,
    limit: 5,
  })

  // Reply 705 excluded, Alice's 3rd post (703) capped by maxPerAuthor=2
  assert.equal(digest.length, 3)
  assert.equal(digest[0].rank, 1)
  assert.equal(digest[0].message.id, 704)
  assert.equal(digest[0].highlightReason, 'high_engagement')
  const pinnedItem = digest.find((d) => d.message.id === 701)
  assert.ok(pinnedItem)
  assert.equal(pinnedItem.highlightReason, 'pinned')
  assert.equal(digest.some((d) => d.message.id === 703), false)
})

test('scoreAuthorRisingStars identifies breakout and rising authors in recent window', () => {
  assert.equal(scoreAuthorRisingStars([], undefined, { nowMs: NOW }).length, 0)

  const messages = [
    { id: 801, nickname: 'NewStar', content: 'Hello!', created_at: NOW - 2 * 86_400_000 },
    { id: 802, nickname: 'NewStar', content: 'Second post!', created_at: NOW - 1 * 86_400_000 },
    { id: 803, nickname: 'Veteran', content: 'Old post 1', created_at: NOW - 30 * 86_400_000 },
    { id: 804, nickname: 'Veteran', content: 'Old post 2', created_at: NOW - 25 * 86_400_000 },
    { id: 805, nickname: 'Veteran', content: 'Recent post', created_at: NOW - 3 * 86_400_000 },
  ]
  const reactions = {
    '801': { '❤️': { count: 3, reacted: true } },
    '803': { '👍': { count: 2, reacted: false } },
  }

  const stars = scoreAuthorRisingStars(messages, reactions, { nowMs: NOW, recentDays: 14, limit: 5 })
  assert.equal(stars.length, 2)
  assert.equal(stars[0].nickname, 'NewStar')
  assert.equal(stars[0].tier, 'breakout')
  assert.equal(stars[0].recentMessages, 2)
  assert.equal(stars[0].recentReactions, 3)
  assert.equal(stars[1].nickname, 'Veteran')
  assert.equal(stars[1].historicalMessages, 2)
})

test('computeEngagementDecayLeaderboard ranks root messages with exponential half-life decay', () => {
  assert.equal(computeEngagementDecayLeaderboard([], { nowMs: NOW }).length, 0)

  const hour = 3_600_000
  const messages = [
    { id: 901, nickname: 'A', content: 'Fresh', created_at: NOW - 0 },
    { id: 902, nickname: 'B', content: 'Half-life', created_at: NOW - 48 * hour },
    { id: 903, nickname: 'C', content: 'Reply', created_at: NOW - 1 * hour, parent_id: 901 },
  ]
  const reactions = {
    '901': { '❤️': { count: 2, reacted: true } },
    '902': { '❤️': { count: 2, reacted: true } },
  }
  const repliesByParent = new Map([[901, [messages[2]]]])

  const board = computeEngagementDecayLeaderboard(messages, {
    reactions,
    repliesByParent,
    nowMs: NOW,
    halfLifeHours: 48,
    limit: 5,
  })

  assert.equal(board.length, 2)
  assert.equal(board[0].message.id, 901)
  assert.equal(board[0].decayFactor, 1)
  assert.equal(board[0].rawEngagement, 11) // 2*3 + 1*4 + 1
  assert.equal(board[1].message.id, 902)
  assert.equal(board[1].decayFactor, 0.5)
})
