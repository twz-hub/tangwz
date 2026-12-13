import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildHandoffChainSummaryV17,
  buildTodosCollabV17Report,
  computeWorkloadBalanceV17,
  evaluateCollabRitualsV17,
  mergeCollabEntriesV17,
} from '../src/lib/todos-collab-v17.ts'

const todos = [
  { id: 1, content: '买车票', done: 1, author: 'tangwz', created_at: '2026-12-01' },
  { id: 2, content: '订酒店', done: 0, author: 'tangwz', created_at: '2026-12-02' },
  { id: 3, content: '整理行李', done: 0, author: 'tangwz', created_at: '2026-12-03' },
  { id: 4, content: '带相机', done: 1, author: 'lixq', created_at: '2026-12-04' },
]

const collabMap = {
  1: { assignee: 'tangwz', checkins: [{ author: 'tangwz', at: '2026-12-01T10:00:00Z' }] },
  2: { assignee: 'tangwz', checkins: [{ author: 'tangwz', at: '2026-12-02T10:00:00Z' }] },
  3: { assignee: 'tangwz', checkins: [] },
  4: { assignee: 'lixq', checkins: [{ author: 'lixq', at: '2026-12-04T10:00:00Z' }] },
}

test('todos-collab-v17: buildHandoffChainSummaryV17 tracks handoffs and detects ping-pong tasks', () => {
  const summary = buildHandoffChainSummaryV17([
    { todoId: 2, fromActor: 'tangwz', toActor: 'lixq', at: '2026-12-02T11:00:00Z' },
    { todoId: 2, fromActor: 'lixq', toActor: 'tangwz', at: '2026-12-02T12:00:00Z', reason: '需要确认日期' },
    { todoId: 3, fromActor: 'tangwz', toActor: 'lixq', at: '2026-12-03T09:00:00Z' },
    { todoId: 4, fromActor: 'lixq', toActor: 'lixq', at: '2026-12-04T09:00:00Z' }, // self-handoff ignored
  ])

  assert.equal(summary.totalHandoffs, 3)
  assert.equal(summary.sentByActor.tangwz, 2)
  assert.equal(summary.sentByActor.lixq, 1)
  assert.equal(summary.receivedByActor.tangwz, 1)
  assert.equal(summary.receivedByActor.lixq, 2)
  assert.deepEqual(summary.pingPongTodoIds, [2])
  assert.equal(summary.latestHandoffByTodo[2].reason, '需要确认日期')
})

test('todos-collab-v17: computeWorkloadBalanceV17 computes fairness score and overloaded actor', () => {
  const balance = computeWorkloadBalanceV17(todos, collabMap)
  assert.deepEqual(balance.openCounts, { tangwz: 2, lixq: 0 })
  assert.deepEqual(balance.openShare, { tangwz: 1, lixq: 0 })
  assert.equal(balance.overloadedActor, 'tangwz')
  assert.equal(balance.status, 'imbalanced')
  assert.ok(balance.fairnessScore < 60)

  const emptyBalance = computeWorkloadBalanceV17([], {})
  assert.equal(emptyBalance.fairnessScore, 100)
  assert.equal(emptyBalance.status, 'balanced')
  assert.equal(emptyBalance.overloadedActor, null)
})

test('todos-collab-v17: evaluateCollabRitualsV17 evaluates due and upcoming rituals', () => {
  const statuses = evaluateCollabRitualsV17(
    [
      { id: 'weekly-sync', title: '周末对账', cadenceDays: 7, lastCompletedAt: '2026-12-01T00:00:00Z', owner: 'tangwz' },
      { id: 'daily-checkin', title: '每日打卡', cadenceDays: 1, lastCompletedAt: '2026-12-12T12:00:00Z', owner: 'lixq' },
      { id: 'first-time', title: '首次清单', cadenceDays: 3 },
    ],
    '2026-12-13T00:00:00Z',
  )

  assert.equal(statuses[0].due, true)
  assert.equal(statuses[0].overdueDays, 5)
  assert.equal(statuses[1].due, false)
  assert.equal(statuses[1].overdueDays, 0)
  assert.equal(statuses[2].due, true)
  assert.equal(statuses[2].owner, null)
})

test('todos-collab-v17: mergeCollabEntriesV17 deterministically merges checkins, handoffs, and assignee', () => {
  const merged = mergeCollabEntriesV17(
    {
      assignee: 'tangwz',
      updatedAt: '2026-12-10T10:00:00Z',
      checkins: [{ author: 'tangwz', at: '2026-12-10T09:00:00Z' }],
      handoffs: [{ todoId: 2, fromActor: 'tangwz', toActor: 'lixq', at: '2026-12-10T09:30:00Z' }],
    },
    {
      assignee: 'lixq',
      updatedAt: '2026-12-11T10:00:00Z',
      checkins: [
        { author: 'tangwz', at: '2026-12-10T09:00:00Z' },
        { author: 'lixq', at: '2026-12-11T09:00:00Z' },
      ],
      handoffs: [{ todoId: 2, fromActor: 'tangwz', toActor: 'lixq', at: '2026-12-10T09:30:00Z' }],
    },
  )

  assert.equal(merged.assignee, 'lixq')
  assert.equal(merged.checkins.length, 2)
  assert.equal(merged.handoffs?.length, 1)
  assert.equal(merged.updatedAt, '2026-12-11T10:00:00Z')
})

test('todos-collab-v17: buildTodosCollabV17Report composes v16 with v17 modules', () => {
  const report = buildTodosCollabV17Report(todos, collabMap, {
    handoffs: [{ todoId: 2, fromActor: 'tangwz', toActor: 'lixq', at: '2026-12-02T11:00:00Z' }],
    rituals: [{ id: 'sync', title: '周同步', cadenceDays: 7, lastCompletedAt: '2026-12-10T00:00:00Z' }],
    nowIso: '2026-12-13T00:00:00Z',
  })

  assert.equal(report.v16.completionComparison.actors.tangwz.openCount, 2)
  assert.equal(report.handoffChain.totalHandoffs, 1)
  assert.equal(report.workloadBalance.overloadedActor, 'tangwz')
  assert.equal(report.ritualStatuses[0].due, false)
})
