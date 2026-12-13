import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCollabReminderAggregateV16,
  buildTodosCollabV16Report,
  computeActorCompletionComparisonV16,
} from '../src/lib/todos-collab-v16.ts'

const todos = [
  { id: 1, content: '买车票', done: 1, author: 'tangwz', created_at: '2026-12-01' },
  { id: 2, content: '订酒店', done: 0, author: 'tangwz', created_at: '2026-12-02' },
  { id: 3, content: '整理行李', done: 0, author: 'tangwz', created_at: '2026-12-03' },
  { id: 4, content: '查攻略', done: 0, author: 'tangwz', created_at: '2026-12-04' },
  { id: 5, content: '带相机', done: 1, author: 'lixq', created_at: '2026-12-05' },
  { id: 6, content: '买零食', done: 0, author: 'lixq', created_at: '2026-12-06' },
]

const collabMap = {
  1: { assignee: 'tangwz', checkins: [{ author: 'tangwz', at: '2026-12-01T10:00:00Z' }] },
  2: { assignee: 'tangwz', checkins: [{ author: 'tangwz', at: '2026-12-02T10:00:00Z' }] },
  3: { assignee: 'tangwz', checkins: [] },
  4: { assignee: 'tangwz', checkins: [] },
  5: { assignee: 'lixq', checkins: [{ author: 'lixq', at: '2026-12-05T10:00:00Z' }] },
  6: { checkins: [] },
}

test('todos-collab-v16: computeActorCompletionComparisonV16 compares completion rates and unassigned tasks', () => {
  const comparison = computeActorCompletionComparisonV16(todos, collabMap)

  assert.equal(comparison.actors.tangwz.assignedCount, 4)
  assert.equal(comparison.actors.tangwz.doneCount, 1)
  assert.equal(comparison.actors.tangwz.openCount, 3)
  assert.equal(comparison.actors.tangwz.completionRate, 0.25)

  assert.equal(comparison.actors.lixq.assignedCount, 1)
  assert.equal(comparison.actors.lixq.doneCount, 1)
  assert.equal(comparison.actors.lixq.openCount, 0)
  assert.equal(comparison.actors.lixq.completionRate, 1)

  assert.equal(comparison.unassignedTotal, 1)
  assert.equal(comparison.unassignedOpen, 1)
  assert.equal(comparison.rateGap, 0.75)
  assert.equal(comparison.leadingActor, 'lixq')
})

test('todos-collab-v16: buildTodosCollabV16Report aggregates unassigned, pending checkin, and handover reminders', () => {
  const report = buildTodosCollabV16Report(todos, collabMap)

  assert.equal(report.reminders.unassignedReminders.length, 1)
  assert.equal(report.reminders.unassignedReminders[0].todoId, 6)
  assert.equal(report.reminders.unassignedReminders[0].suggestedActor, 'lixq')

  assert.equal(report.reminders.pendingCheckinReminders.length, 2)
  assert.deepEqual(
    report.reminders.pendingCheckinReminders.map((r) => r.todoId),
    [3, 4],
  )

  assert.equal(report.reminders.handoverSuggestions.length, 1)
  assert.equal(report.reminders.handoverSuggestions[0].fromActor, 'tangwz')
  assert.equal(report.reminders.handoverSuggestions[0].toActor, 'lixq')

  assert.equal(report.reminders.totalReminders, 4)
  assert.equal(report.reminders.hasUrgent, true)
})

test('todos-collab-v16: handles empty and balanced completed inputs cleanly', () => {
  const emptyReport = buildTodosCollabV16Report([], {})
  assert.equal(emptyReport.completionComparison.leadingActor, null)
  assert.equal(emptyReport.completionComparison.rateGap, 0)
  assert.equal(emptyReport.reminders.totalReminders, 0)
  assert.equal(emptyReport.reminders.hasUrgent, false)

  const balancedTodos = [
    { id: 1, content: 'A', done: 1, author: 'tangwz', created_at: '2026-12-01' },
    { id: 2, content: 'B', done: 1, author: 'lixq', created_at: '2026-12-01' },
  ]
  const balancedMap = {
    1: { assignee: 'tangwz', checkins: [{ actor: 'tangwz', at: '2026-12-01T10:00:00Z' }] },
    2: { assignee: 'lixq', checkins: [{ actor: 'lixq', at: '2026-12-01T10:00:00Z' }] },
  }
  const balancedReport = buildTodosCollabV16Report(balancedTodos, balancedMap)
  const reminders = buildCollabReminderAggregateV16(balancedTodos, balancedMap, balancedReport.v15)

  assert.equal(balancedReport.completionComparison.leadingActor, null)
  assert.equal(balancedReport.completionComparison.rateGap, 0)
  assert.equal(reminders.totalReminders, 0)
  assert.equal(reminders.hasUrgent, false)
})
