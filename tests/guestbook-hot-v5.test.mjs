import test from 'node:test'
import assert from 'node:assert/strict'
import {
  explainGuestbookHotness,
  computeAuthorStreaks,
  computeGuestbookVelocityWindow,
  exportGuestbookHotSnapshotJson,
  rankHotGuestbookMessages,
  computeGuestbookPulse,
} from '../src/lib/guestbook-hot.ts'

const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000
const NOW = Date.UTC(2026, 11, 12, 12, 0, 0)

test('explainGuestbookHotness returns detailed score breakdown and summary', () => {
  const msg = {
    id: 1,
    nickname: 'Tangwz',
    content: '这是一条长度超过四十个字符的精选置顶留言，用于测试热度拆解功能是否正常工作。',
    created_at: NOW - 2 * DAY_MS,
  }
  const reactions = {
    '1': { '❤️': { count: 2, reacted: false }, '🔥': { count: 1, reacted: true } },
  }
  const repliesByParent = {
    1: [{ id: 2, nickname: 'Lixq', content: '支持！', created_at: NOW - DAY_MS, parent_id: 1 }],
  }
  const breakdown = explainGuestbookHotness(msg, {
    reactions,
    pinnedIds: [1],
    repliesByParent,
    nowMs: NOW,
  })

  assert.equal(breakdown.reactionScore, 30)
  assert.equal(breakdown.replyBonus, 8)
  assert.equal(breakdown.pinBonus, 25)
  assert.equal(breakdown.recencyBonus, 8)
  assert.ok(breakdown.lengthBonus >= 1)
  assert.equal(
    breakdown.totalScore,
    breakdown.reactionScore + breakdown.replyBonus + breakdown.pinBonus + breakdown.lengthBonus + breakdown.recencyBonus,
  )
  assert.match(breakdown.summary, /回应\+30/)
  assert.match(breakdown.summary, /回复\+8/)
  assert.match(breakdown.summary, /置顶\+25/)
})

test('computeAuthorStreaks calculates consecutive active days and labels', () => {
  const messages = [
    { id: 1, nickname: 'Lixq', content: 'day 0', created_at: NOW - 1 * HOUR_MS },
    { id: 2, nickname: 'Lixq', content: 'day -1', created_at: NOW - 1 * DAY_MS },
    { id: 3, nickname: 'Lixq', content: 'day -2', created_at: NOW - 2 * DAY_MS },
    { id: 4, nickname: 'Tangwz', content: 'only today', created_at: NOW - 2 * HOUR_MS },
    { id: 5, nickname: 'OldUser', content: 'long ago', created_at: NOW - 10 * DAY_MS },
  ]

  const streaks = computeAuthorStreaks(messages, NOW, 5)
  assert.equal(streaks[0].nickname, 'Lixq')
  assert.equal(streaks[0].currentStreakDays, 3)
  assert.equal(streaks[0].activeDays, 3)
  assert.equal(streaks[0].streakLabel, '🔥3天连签')

  const tangwz = streaks.find((s) => s.nickname === 'Tangwz')
  assert.ok(tangwz)
  assert.equal(tangwz.currentStreakDays, 1)
  assert.equal(tangwz.streakLabel, '✨活跃')

  const oldUser = streaks.find((s) => s.nickname === 'OldUser')
  assert.ok(oldUser)
  assert.equal(oldUser.currentStreakDays, 0)
})

test('computeGuestbookVelocityWindow compares recent 24h vs previous 24h', () => {
  const messages = [
    { id: 1, nickname: 'A', content: 'cur 1', created_at: NOW - 2 * HOUR_MS },
    { id: 2, nickname: 'B', content: 'cur 2', created_at: NOW - 5 * HOUR_MS },
    { id: 3, nickname: 'C', content: 'prev 1', created_at: NOW - 30 * HOUR_MS },
  ]
  const reactions = {
    '1': { '👍': { count: 1, reacted: false } }, // cur weight = 1+1 + 1 = 3, prev weight = 1
  }

  const vel = computeGuestbookVelocityWindow(messages, reactions, NOW, 24)
  assert.equal(vel.windowHours, 24)
  assert.equal(vel.currentCount, 3)
  assert.equal(vel.previousCount, 1)
  assert.equal(vel.deltaPct, 200)
  assert.equal(vel.trendLabel, '📈 +200%')
})

test('exportGuestbookHotSnapshotJson outputs version 5 with velocityWindow', () => {
  const messages = [
    { id: 1, nickname: 'Tangwz', content: 'Hello v5', created_at: NOW - HOUR_MS },
  ]
  const hot = rankHotGuestbookMessages(messages, { nowMs: NOW })
  const pulse = computeGuestbookPulse(messages, {}, undefined, NOW)
  const vel = computeGuestbookVelocityWindow(messages, {}, NOW, 24)
  const parsed = JSON.parse(exportGuestbookHotSnapshotJson(hot, pulse, [], [], vel))

  assert.equal(parsed.version, 5)
  assert.equal(parsed.velocityWindow.currentCount, 1)
  assert.equal(parsed.hotTop.length, 1)
})
