import assert from 'node:assert/strict'
import test from 'node:test'

const hotModule = await import('../src/lib/guestbook-hot.ts')

const {
  buildGuestbookHotV14,
  computeAuthorEngagementLeaderboard,
  computeGuestbookV14Highlights,
} = hotModule

const NOW_MS = Date.parse('2026-12-13T14:30:00Z')

test('computeAuthorEngagementLeaderboard ranks authors by engagement score and assigns tiers', () => {
  const messages = [
    {
      id: 1,
      nickname: 'Alice',
      content: '欢迎大家来留言 #小窝',
      created_at: Date.parse('2026-12-13T09:00:00Z'),
    },
    {
      id: 2,
      nickname: 'Bob',
      content: '打卡支持！',
      parent_id: 1,
      created_at: Date.parse('2026-12-13T10:00:00Z'),
    },
    {
      id: 3,
      nickname: 'Carol',
      content: '我也来盖楼',
      parent_id: 1,
      created_at: Date.parse('2026-12-13T11:00:00Z'),
    },
    {
      id: 4,
      nickname: '  ',
      content: '路过看看',
      created_at: Date.parse('2026-12-13T12:00:00Z'),
    },
  ]

  const reactions = {
    '1': {
      '❤️': { count: 4, reacted: true },
      '👍': { count: 2, reacted: false },
    },
    '2': {
      '🔥': { count: 1, reacted: false },
    },
  }

  const board = computeAuthorEngagementLeaderboard(messages, {
    reactions,
    limit: 5,
  })

  assert.equal(board.length, 4)
  // Alice: 1*3 + 0*2 + 6*2 + 2*2.5 = 3 + 0 + 12 + 5 = 20
  assert.equal(board[0].nickname, 'Alice')
  assert.equal(board[0].messageCount, 1)
  assert.equal(board[0].replyCount, 0)
  assert.equal(board[0].reactionsReceived, 6)
  assert.equal(board[0].repliesReceived, 2)
  assert.equal(board[0].engagementScore, 20)
  assert.equal(board[0].tierLabel, '🌟 互动之星')

  // Bob: 0*3 + 1*2 + 1*2 + 0 = 4
  assert.equal(board[1].nickname, 'Bob')
  assert.equal(board[1].engagementScore, 4)
  assert.equal(board[1].tierLabel, '🌱 新晋留言')

  // 匿名: 1*3 = 3
  assert.equal(board[2].nickname, '匿名')
  assert.equal(board[2].engagementScore, 3)

  // Carol: 1*2 = 2
  assert.equal(board[3].nickname, 'Carol')
  assert.equal(board[3].engagementScore, 2)
})

test('computeGuestbookV14Highlights summarizes thread metrics and most discussed snippet', () => {
  const messages = [
    {
      id: 10,
      nickname: 'Tangwz',
      content: '今天把留言热榜升级到了第十四期，欢迎体验！',
      created_at: Date.parse('2026-12-13T08:00:00Z'),
    },
    {
      id: 11,
      nickname: 'Lixq',
      content: '赞！',
      parent_id: 10,
      created_at: Date.parse('2026-12-13T09:00:00Z'),
    },
    {
      id: 12,
      nickname: 'Visitor',
      content: '普通一条留言',
      created_at: Date.parse('2026-12-13T10:00:00Z'),
    },
  ]

  const reactions = {
    '10': { '🎉': { count: 2, reacted: true } },
  }

  const highlights = computeGuestbookV14Highlights(messages, { reactions })
  assert.equal(highlights.topEngagedAuthor, 'Tangwz')
  assert.equal(highlights.avgRepliesPerThread, 0.5)
  assert.equal(highlights.engagementRatePct, 50)
  assert.equal(highlights.mostDiscussedSnippet, '今天把留言热榜升级到了第十四期，欢迎体验！')
  assert.match(highlights.highlightText, /互动之星：Tangwz/)
  assert.match(highlights.highlightText, /线程均回复 0\.50 条/)
  assert.match(highlights.highlightText, /互动率 50\.0%/)
})

test('buildGuestbookHotV14 preserves v13 fields and adds authorEngagement, v14Highlights and v14Summary', () => {
  const messages = [
    {
      id: 100,
      nickname: 'Alice',
      content: '讨论 #Vue3 性能优化',
      created_at: Date.parse('2026-12-13T10:00:00Z'),
    },
    {
      id: 101,
      nickname: 'Bob',
      content: '同感 #Vue3',
      parent_id: 100,
      created_at: Date.parse('2026-12-13T11:00:00Z'),
    },
  ]

  const result = buildGuestbookHotV14(messages, {
    nowMs: NOW_MS,
    authorEngagementLimit: 3,
  })

  // v13 fields preserved
  assert.ok(Array.isArray(result.topicStreaks))
  assert.equal(result.v13Digest.totalMessages, 2)
  assert.ok(result.v13Summary)

  // v14 fields added
  assert.equal(result.authorEngagement.length, 2)
  assert.equal(result.v14Highlights.topEngagedAuthor, 'Alice')
  assert.equal(result.v14Summary.engagedAuthorCount, 2)
  assert.equal(result.v14Summary.topEngagedAuthor, 'Alice')
  assert.ok(result.v14Summary.highlightText.length > 0)
})

test('v14 functions handle empty input safely', () => {
  assert.deepEqual(computeAuthorEngagementLeaderboard([]), [])

  const emptyHighlights = computeGuestbookV14Highlights([])
  assert.equal(emptyHighlights.topEngagedAuthor, null)
  assert.equal(emptyHighlights.mostDiscussedSnippet, null)
  assert.equal(emptyHighlights.avgRepliesPerThread, 0)
  assert.equal(emptyHighlights.engagementRatePct, 0)
  assert.equal(emptyHighlights.highlightText, '暂无互动亮点')

  const emptyV14 = buildGuestbookHotV14([], { nowMs: NOW_MS })
  assert.deepEqual(emptyV14.authorEngagement, [])
  assert.equal(emptyV14.v14Summary.engagedAuthorCount, 0)
  assert.equal(emptyV14.v14Summary.topEngagedAuthor, null)
  assert.equal(emptyV14.v14Summary.highlightText, '暂无互动亮点')
})
