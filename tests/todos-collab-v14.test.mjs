import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeActorWorkloadSummaryV14,
  buildCollabActionPlanV14,
  buildTodosCollabV14Report,
} from '../src/lib/todos-collab-v14.ts'

const todos = [
  { id: 1, content: '买车票', done: 1, author: 'tangwz', created_at: '2026-12-01' },
  { id: 2, content: '订酒店', done: 0, author: 'tangwz', created_at: '2026-12-02' },
  { id: 3, content: '整理行李', done: 0, author: 'tangwz', created_at: '2026-12-03' },
  { id: 4, content: '查攻略', done: 0, author: 'tangwz', created_at: '2026-12-04' },
  { id: 5, content: '带相机', done: 1, author: 'lixq', created_at: '2026-12-05' },
  { id: 6, content: '买零食', done: 0, author: 'lixq', created_at: '2026-12-06' },
]

const collabMap = {
  1: { assignee: 'tangwz', checkins: [{ actor: 'tangwz', at: '2026-12-01T10:00:00Z' }] },
  2: { assignee: 'tangwz', checkins: [{ actor: 'tangwz', at: '2026-12-02T10:00:00Z' }] },
  3: { assignee: 'tangwz', checkins: [] },
  4: { assignee: 'tangwz', checkins: [] },
  5: { assignee: 'lixq', checkins: [{ actor: 'lixq', at: '2026-12-05T10:00:00Z' }] },
  6: { checkins: [] },
}

test('todos-collab-v14: computeActorWorkloadSummaryV14 aggregates per-actor workload and unassigned count', () => {
  const workload = computeActorWorkloadSummaryV14(todos, collabMap)

  assert.equal(workload.actors.tangwz.openCount, 3)
  assert.equal(workload.actors.tangwz.doneCount, 1)
  assert.equal(workload.actors.tangwz.checkinCount, 2)
  assert.equal(workload.actors.tangwz.pendingNudgeCount, 2)
  assert.equal(workload.actors.tangwz.outgoingHandoffCount, 1)
  assert.equal(workload.actors.tangwz.incomingHandoffCount, 0)

  assert.equal(workload.actors.lixq.openCount, 0)
  assert.equal(workload.actors.lixq.doneCount, 1)
  assert.equal(workload.actors.lixq.checkinCount, 1)
  assert.equal(workload.actors.lixq.incomingHandoffCount, 1)

  assert.equal(workload.unassignedOpenCount, 1)
  assert.equal(workload.imbalanceGap, 3)
  assert.equal(workload.lessLoadedActor, 'lixq')
})

test('todos-collab-v14: buildCollabActionPlanV14 includes handoff, checkin-nudge, and assign items', () => {
  const plan = buildCollabActionPlanV14(todos, collabMap)
  assert.match(plan.headline, /负载差值 3/)
  assert.equal(plan.items.length, 4)

  const assignItem = plan.items.find((item) => item.kind === 'assign')
  assert.ok(assignItem)
  assert.equal(assignItem.todoId, 6)
  assert.equal(assignItem.recipient, 'lixq')
  assert.equal(assignItem.priority, 'normal')
})

test('todos-collab-v14: handles empty input gracefully', () => {
  const report = buildTodosCollabV14Report([], {})
  assert.equal(report.v13.streak.activeDays, 0)
  assert.equal(report.workload.unassignedOpenCount, 0)
  assert.equal(report.workload.imbalanceGap, 0)
  assert.equal(report.actionPlan.items.length, 0)
  assert.equal(
    report.actionPlan.headline,
    '当前双方协作负载均衡，暂无待处理交接或认领事项',
  )
})
