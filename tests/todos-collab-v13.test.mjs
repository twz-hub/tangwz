import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildHandoffNotificationsV13,
  computeCollabStreakSummaryV13,
  buildTodosCollabV13Report,
} from '../src/lib/todos-collab-v13.ts'

const todos = [
  { id: 1, content: '买车票', done: 1, author: 'tangwz', created_at: '2026-12-01' },
  { id: 2, content: '订酒店', done: 0, author: 'tangwz', created_at: '2026-12-02' },
  { id: 3, content: '整理行李', done: 0, author: 'tangwz', created_at: '2026-12-03' },
  { id: 4, content: '查攻略', done: 0, author: 'tangwz', created_at: '2026-12-04' },
  { id: 5, content: '带相机', done: 1, author: 'lixq', created_at: '2026-12-05' },
]

const collabMap = {
  1: { assignee: 'tangwz', checkins: [{ actor: 'tangwz', at: '2026-12-01T10:00:00Z' }] },
  2: { assignee: 'tangwz', checkins: [{ actor: 'tangwz', at: '2026-12-02T10:00:00Z' }] },
  3: { assignee: 'tangwz', checkins: [] },
  4: { assignee: 'tangwz', checkins: [] },
  5: { assignee: 'lixq', checkins: [{ actor: 'lixq', at: '2026-12-05T10:00:00Z' }] },
}

test('todos-collab-v13: buildHandoffNotificationsV13 emits handoff and checkin-nudge notifications', () => {
  const notifications = buildHandoffNotificationsV13(todos, collabMap)
  assert.equal(notifications.length, 3)

  const handoff = notifications.find((n) => n.kind === 'handoff')
  assert.ok(handoff)
  assert.equal(handoff.todoId, 2)
  assert.equal(handoff.priority, 'high')
  assert.equal(handoff.recipient, 'lixq')

  const nudges = notifications.filter((n) => n.kind === 'checkin-nudge')
  assert.equal(nudges.length, 2)
  assert.deepEqual(
    nudges.map((n) => n.todoId),
    [3, 4],
  )
  assert.equal(nudges[0].priority, 'normal')
  assert.equal(nudges[0].recipient, 'tangwz')
})

test('todos-collab-v13: computeCollabStreakSummaryV13 tracks active days, streaks, and both-actor participation', () => {
  const streak = computeCollabStreakSummaryV13(todos, collabMap)
  assert.equal(streak.activeDays, 3)
  assert.equal(streak.longestStreakDays, 2)
  assert.equal(streak.currentStreakDays, 1)
  assert.equal(streak.bothActorsActive, true)
  assert.match(streak.summaryText, /双方已共同参与协作/)
})

test('todos-collab-v13: computeCollabStreakSummaryV13 handles empty input', () => {
  const streak = computeCollabStreakSummaryV13([], {})
  assert.equal(streak.activeDays, 0)
  assert.equal(streak.longestStreakDays, 0)
  assert.equal(streak.currentStreakDays, 0)
  assert.equal(streak.bothActorsActive, false)
  assert.equal(streak.summaryText, '暂无协作打卡或完成记录')
})

test('todos-collab-v13: buildTodosCollabV13Report combines v12 report, notifications, and streak summary', () => {
  const report = buildTodosCollabV13Report(todos, collabMap)
  assert.ok(report.v12)
  assert.equal(report.v12.rebalance.needsRebalance, true)
  assert.equal(report.notifications.length, 3)
  assert.equal(report.streak.bothActorsActive, true)
})
