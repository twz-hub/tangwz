import assert from 'node:assert/strict'
import test from 'node:test'

const hotModule = await import('../src/lib/guestbook-hot.ts')

const {
  buildGuestbookHotV13,
  computeGuestbookV13Digest,
  computeTopicMomentumStreak,
} = hotModule

const NOW_MS = Date.parse('2026-12-13T14:30:00Z')

test('computeTopicMomentumStreak ranks topics by consecutive day streak and mentions', () => {
  const messages = [
    {
      id: 1,
      nickname: 'Alice',
      content: '今天也在折腾 #前端',
      created_at: Date.parse('2026-12-13T09:00:00Z'),
    },
    {
      id: 2,
      nickname: 'Bob',
      content: '支持 #前端',
      parent_id: 1,
      created_at: Date.parse('2026-12-12T10:00:00Z'),
    },
    {
      id: 3,
      nickname: 'Carol',
      content: '继续 #前端',
      created_at: Date.parse('2026-12-11T11:00:00Z'),
    },
    {
      id: 4,
      nickname: 'Dave',
      content: '聊聊 #随笔',
      created_at: Date.parse('2026-12-12T12:00:00Z'),
    },
    {
      id: 5,
      nickname: 'Old',
      content: '很久以前的 #归档',
      created_at: Date.parse('2026-11-01T12:00:00Z'),
    },
    {
      id: 6,
      nickname: 'Future',
      content: '未来 #未来',
      created_at: Date.parse('2026-12-15T12:00:00Z'),
    },
  ]

  const streaks = computeTopicMomentumStreak(messages, {
    nowMs: NOW_MS,
    windowDays: 14,
    limit: 5,
  })

  assert.equal(streaks.length, 2)
  assert.equal(streaks[0].topic, '#前端')
  assert.equal(streaks[0].consecutiveDays, 3)
  assert.equal(streaks[0].activeDays, 3)
  assert.equal(streaks[0].totalMentions, 3)
  assert.equal(streaks[0].uniqueAuthors, 3)
  assert.equal(streaks[0].streakLabel, '🔥 连续霸榜')

  assert.equal(streaks[1].topic, '#随笔')
  assert.equal(streaks[1].consecutiveDays, 1)
  assert.equal(streaks[1].streakLabel, '💬 近期活跃')
})

test('computeGuestbookV13Digest summarizes counts, authors, topTopic and hottestHourLabel', () => {
  const messages = [
    {
      id: 10,
      nickname: 'Tangwz',
      content: '早安 #小窝',
      created_at: Date.parse('2026-12-13T14:05:00Z'),
    },
    {
      id: 11,
      nickname: 'Lixq',
      content: '早呀 #小窝',
      parent_id: 10,
      created_at: Date.parse('2026-12-13T14:20:00Z'),
    },
    {
      id: 12,
      nickname: '  ',
      content: '路过打卡',
      created_at: Date.parse('2026-12-13T08:00:00Z'),
    },
  ]

  const digest = computeGuestbookV13Digest(messages)
  assert.equal(digest.totalMessages, 3)
  assert.equal(digest.topLevelCount, 2)
  assert.equal(digest.replyCount, 1)
  assert.equal(digest.uniqueAuthors, 3)
  assert.equal(digest.topTopic, '#小窝')
  assert.equal(digest.hottestHourLabel, '14:00-15:00')
  assert.match(digest.digestText, /共 3 条留言（2 主贴 \/ 1 回复），3 位访客参与，热门话题 #小窝/)
})

test('buildGuestbookHotV13 preserves v12 fields and adds topicStreaks, v13Digest and v13Summary', () => {
  const messages = [
    {
      id: 20,
      nickname: 'Tangwz',
      content: '十三期上线 #小窝',
      created_at: Date.parse('2026-12-13T14:00:00Z'),
    },
    {
      id: 21,
      nickname: 'Lixq',
      content: '支持 #小窝',
      parent_id: 20,
      created_at: Date.parse('2026-12-12T14:00:00Z'),
    },
  ]

  const result = buildGuestbookHotV13(messages, {
    nowMs: NOW_MS,
    topicStreakWindowDays: 14,
    topicStreakLimit: 5,
  })

  assert.ok(Array.isArray(result.risingEntries))
  assert.ok(Array.isArray(result.authorHeatBreakdown))
  assert.ok(result.v12Summary)
  assert.equal(result.topicStreaks.length, 1)
  assert.equal(result.topicStreaks[0].topic, '#小窝')
  assert.equal(result.v13Digest.totalMessages, 2)
  assert.equal(result.v13Summary.activeTopicCount, 1)
  assert.equal(result.v13Summary.topStreakTopic, '#小窝')
  assert.equal(result.v13Summary.digestText, result.v13Digest.digestText)
})

test('v13 functions handle empty input safely', () => {
  assert.deepEqual(computeTopicMomentumStreak([], { nowMs: NOW_MS }), [])

  const emptyDigest = computeGuestbookV13Digest([])
  assert.equal(emptyDigest.totalMessages, 0)
  assert.equal(emptyDigest.topTopic, null)
  assert.equal(emptyDigest.hottestHourLabel, '暂无')
  assert.equal(emptyDigest.digestText, '暂无留言动态')

  const emptyV13 = buildGuestbookHotV13([], { nowMs: NOW_MS })
  assert.deepEqual(emptyV13.topicStreaks, [])
  assert.equal(emptyV13.v13Summary.activeTopicCount, 0)
  assert.equal(emptyV13.v13Summary.topStreakTopic, null)
})
