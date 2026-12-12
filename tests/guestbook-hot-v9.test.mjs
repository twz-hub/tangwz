import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeRisingStarAuthors,
  computeGuestbookInteractionBalance,
  buildGuestbookHotV9,
} from '../src/lib/guestbook-hot.ts'

const DAY_MS = 86_400_000
const NOW = Date.UTC(2026, 11, 12, 12, 0, 0)

test('computeRisingStarAuthors detects newcomers and active recent authors', () => {
  const messages = [
    { id: 1, nickname: 'NewStar', content: '第一次来留言打卡！', created_at: NOW - 1 * DAY_MS },
    { id: 2, nickname: 'Returning', content: '又来逛逛了', created_at: NOW - 2 * DAY_MS },
    { id: 3, nickname: 'Returning', content: '很久以前来过', created_at: NOW - 20 * DAY_MS },
    { id: 4, nickname: 'OldOnly', content: '一个月前的留言', created_at: NOW - 25 * DAY_MS },
  ]
  const reactions = {
    '1': { '🔥': { count: 3, reacted: false } },
    '2': { '❤️': { count: 1, reacted: false } },
  }

  const stars = computeRisingStarAuthors(messages, {
    reactions,
    nowMs: NOW,
    windowDays: 7,
    limit: 5,
  })

  assert.equal(stars.length, 2)
  assert.equal(stars[0].nickname, 'NewStar')
  assert.equal(stars[0].isNewcomer, true)
  assert.equal(stars[0].starLabel, '🌟 新星崛起')
  assert.equal(stars[1].nickname, 'Returning')
  assert.equal(stars[1].isNewcomer, false)
  assert.equal(stars[1].recentMessages, 1)
  assert.equal(stars[1].totalMessages, 2)
})

test('computeGuestbookInteractionBalance classifies dialogue-heavy vs reaction-heavy vs balanced', () => {
  const roots = [
    { id: 1, nickname: 'A', content: '主贴1', created_at: NOW - 3 * DAY_MS },
    { id: 2, nickname: 'B', content: '主贴2', created_at: NOW - 2 * DAY_MS },
  ]
  const withReplies = [
    ...roots,
    { id: 3, nickname: 'C', content: '回复1', created_at: NOW - 1 * DAY_MS, parent_id: 1 },
    { id: 4, nickname: 'D', content: '回复2', created_at: NOW - 1 * DAY_MS, parent_id: 1 },
    { id: 5, nickname: 'E', content: '回复3', created_at: NOW - 1 * DAY_MS, parent_id: 2 },
  ]

  const dialogue = computeGuestbookInteractionBalance(withReplies)
  assert.equal(dialogue.rootCount, 2)
  assert.equal(dialogue.replyCount, 3)
  assert.equal(dialogue.replyToRootRatio, 1.5)
  assert.equal(dialogue.balanceLabel, '💬 深度对话型')

  const reactionHeavy = computeGuestbookInteractionBalance(roots, {
    '1': { '❤️': { count: 4, reacted: false } },
    '2': { '🔥': { count: 2, reacted: false } },
  })
  assert.equal(reactionHeavy.reactionCount, 6)
  assert.equal(reactionHeavy.reactionToRootRatio, 3)
  assert.equal(reactionHeavy.balanceLabel, '❤️ 表情共鸣型')
})

test('buildGuestbookHotV9 preserves v8 fields and adds risingStars and interactionBalance', () => {
  const messages = [
    { id: 1, nickname: 'Tangwz', content: '九期测试 [撒花] #日常', created_at: NOW - 1 * DAY_MS },
    { id: 2, nickname: 'Lixq', content: '回复一下', created_at: NOW - 1 * DAY_MS, parent_id: 1 },
  ]
  const reactions = {
    '1': { '🔥': { count: 2, reacted: false } },
  }

  const v9 = buildGuestbookHotV9(messages, {
    reactions,
    nowMs: NOW,
    limit: 3,
    risingStarLimit: 2,
  })

  assert.ok(Array.isArray(v9.hotTop))
  assert.ok(Array.isArray(v9.topicClusters))
  assert.ok(Array.isArray(v9.risingStars))
  assert.equal(v9.risingStars.length, 2)
  assert.equal(v9.interactionBalance.balanceLabel, '❤️ 表情共鸣型')
})

test('v9 functions handle empty input and non-positive limits safely', () => {
  assert.deepEqual(computeRisingStarAuthors([], { nowMs: NOW }), [])
  assert.deepEqual(
    computeRisingStarAuthors([{ id: 1, nickname: 'A', content: 'hi', created_at: NOW }], { limit: 0, nowMs: NOW }),
    [],
  )
  const emptyBalance = computeGuestbookInteractionBalance([])
  assert.equal(emptyBalance.balanceLabel, '🌱 静待互动')
  assert.equal(emptyBalance.rootCount, 0)

  const emptyV9 = buildGuestbookHotV9([], { nowMs: NOW })
  assert.deepEqual(emptyV9.risingStars, [])
  assert.equal(emptyV9.interactionBalance.balanceLabel, '🌱 静待互动')
})
