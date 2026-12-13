import assert from 'node:assert/strict'
import test from 'node:test'

const hotModule = await import('../src/lib/guestbook-hot.ts')

const {
  buildGuestbookHotV11,
  computeHotlistWindvane,
  computeInteractionDensity,
} = hotModule

const NOW_MS = Date.parse('2026-12-13T12:00:00Z')

test('computeInteractionDensity aggregates window posts, replies, reactions and peak day', () => {
  const messages = [
    {
      id: 1,
      nickname: 'Alice',
      content: '聊一下 #前端 架构',
      created_at: '2026-12-12T08:00:00Z',
    },
    {
      id: 2,
      nickname: 'Bob',
      content: '赞同这个方向',
      parent_id: 1,
      created_at: '2026-12-12T09:00:00Z',
    },
    {
      id: 3,
      nickname: 'Carol',
      content: '补充一点细节',
      parent_id: 1,
      created_at: '2026-12-12T10:00:00Z',
    },
    {
      id: 4,
      nickname: 'Dave',
      content: '今天天气不错',
      created_at: '2026-12-10T08:00:00Z',
    },
    {
      id: 5,
      nickname: 'OldUser',
      content: '很久以前的留言',
      created_at: '2026-11-01T08:00:00Z',
    },
  ]

  const reactions = {
    1: { '🔥': { count: 2, reacted: true }, '👍': { count: 1, reacted: false } },
  }

  const res = computeInteractionDensity(messages, {
    reactions,
    nowMs: NOW_MS,
    windowDays: 7,
  })

  assert.equal(res.windowDays, 7)
  assert.equal(res.totalPosts, 2)
  assert.equal(res.totalReplies, 2)
  assert.equal(res.totalReactions, 3)
  assert.equal(res.averageDensity, 2.5)
  assert.equal(res.densityLabel, '🔥 高密度热聊')
  assert.equal(res.days.length, 7)
  assert.equal(res.peakDay?.date, '2026-12-12')
  assert.equal(res.peakDay?.density, 5)
})

test('buildGuestbookHotV11 preserves v10 fields and adds interactionDensity and windvane', () => {
  const messages = [
    {
      id: 10,
      nickname: 'Tangwz',
      content: '一起来聊 #小窝 更新计划',
      created_at: '2026-12-13T08:00:00Z',
    },
    {
      id: 11,
      nickname: 'Lixq',
      content: '好呀，#小窝 新版很期待',
      parent_id: 10,
      created_at: '2026-12-13T09:00:00Z',
    },
    {
      id: 12,
      nickname: 'Tangwz',
      content: '马上安排',
      parent_id: 11,
      created_at: '2026-12-13T10:00:00Z',
    },
  ]

  const result = buildGuestbookHotV11(messages, {
    reactions: { 10: { '❤️': { count: 2, reacted: true } } },
    nowMs: NOW_MS,
    densityWindowDays: 7,
  })

  assert.ok(Array.isArray(result.topicMomentum))
  assert.ok(Array.isArray(result.topicMomentum))
  assert.ok(Array.isArray(result.authorReciprocity))
  assert.equal(result.interactionDensity.totalPosts, 1)
  assert.equal(result.interactionDensity.totalReplies, 2)
  assert.equal(result.interactionDensity.totalReactions, 2)
  assert.equal(result.windvane.leadTopic, '#小窝')
  assert.ok(result.windvane.summaryText.includes('#小窝'))
  assert.ok(result.windvane.summaryText.includes('近7天互动密度'))
})

test('v11 functions handle empty input safely', () => {
  const density = computeInteractionDensity([], { nowMs: NOW_MS, windowDays: 0 })
  assert.equal(density.windowDays, 1)
  assert.equal(density.totalPosts, 0)
  assert.equal(density.averageDensity, 0)
  assert.equal(density.densityLabel, '🌱 轻度冒泡')
  assert.equal(density.peakDay, null)

  const v11 = buildGuestbookHotV11([], { nowMs: NOW_MS })
  const windvane = computeHotlistWindvane(v11, density)
  assert.equal(windvane.tone, '🌿 温和交流')
  assert.equal(windvane.leadTopic, null)
  assert.equal(windvane.leadAuthor, null)
})
