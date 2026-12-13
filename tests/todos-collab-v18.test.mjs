import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildTodosCollabV18Report,
  computeCollabMomentumV18,
  evaluateCollabHealthV18,
  planWorkloadRebalanceV18,
} from '../src/lib/todos-collab-v18.ts'
import { buildTodosCollabV17Report } from '../src/lib/todos-collab-v17.ts'

const todos = [
  { id: 1, content: '买车票', done: 1, author: 'tangwz', created_at: '2026-12-01' },
  { id: 2, content: '订酒店', done: 0, author: 'tangwz', created_at: '2026-12-02' },
  { id: 3, content: '整理行李', done: 0, author: 'tangwz', created_at: '2026-12-03' },
  { id: 4, content: '确认行程', done: 0, author: 'tangwz', created_at: '2026-12-04' },
  { id: 5, content: '带相机', done: 1, author: 'lixq', created_at: '2026-12-05' },
]

const collabMap = {
  1: { assignee: 'tangwz', checkins: [{ author: 'tangwz', at: '2026-12-01T10:00:00Z' }] },
  2: { assignee: 'tangwz', checkins: [{ author: 'tangwz', at: '2026-12-10T10:00:00Z' }] },
  3: { assignee: 'tangwz', checkins: [{ author: 'tangwz', at: '2026-12-11T10:00:00Z' }] },
  4: { assignee: 'tangwz', checkins: [{ author: 'lixq', at: '2026-12-12T10:00:00Z' }] },
  5: { assignee: 'lixq', checkins: [{ author: 'lixq', at: '2026-12-13T08:00:00Z' }] },
}

test('todos-collab-v18: planWorkloadRebalanceV18 suggests non-ping-pong open todos to balance workload', () => {
  const plan = planWorkloadRebalanceV18(todos, collabMap, undefined, [2])
  assert.equal(plan.needed, true)
  assert.equal(plan.fromActor, 'tangwz')
  assert.equal(plan.toActor, 'lixq')
  assert.deepEqual(plan.suggestedTodoIds, [3])
  assert.deepEqual(plan.projectedOpenCounts, { tangwz: 2, lixq: 1 })
  assert.ok(plan.projectedFairnessScore > 0)

  const balancedPlan = planWorkloadRebalanceV18([], {})
  assert.equal(balancedPlan.needed, false)
  assert.equal(balancedPlan.fromActor, null)
  assert.deepEqual(balancedPlan.suggestedTodoIds, [])
  assert.equal(balancedPlan.projectedFairnessScore, 100)
})

test('todos-collab-v18: computeCollabMomentumV18 computes window checkins, streak, and momentum level', () => {
  const momentum = computeCollabMomentumV18(collabMap, '2026-12-13T12:00:00Z', 7)
  assert.equal(momentum.windowDays, 7)
  assert.deepEqual(momentum.checkinsInWindow, { tangwz: 2, lixq: 2 })
  assert.equal(momentum.totalCheckinsInWindow, 4)
  assert.equal(momentum.activeDaysInWindow, 4)
  assert.equal(momentum.consecutiveActiveDays, 4)
  assert.equal(momentum.level, 'steady')

  const idleMomentum = computeCollabMomentumV18({}, '2026-12-13T12:00:00Z', 7)
  assert.equal(idleMomentum.totalCheckinsInWindow, 0)
  assert.equal(idleMomentum.consecutiveActiveDays, 0)
  assert.equal(idleMomentum.level, 'idle')
})

test('todos-collab-v18: evaluateCollabHealthV18 generates score, grade, and actionable nudges', () => {
  const v17 = buildTodosCollabV17Report(todos, collabMap, {
    handoffs: [
      { todoId: 2, fromActor: 'tangwz', toActor: 'lixq', at: '2026-12-10T11:00:00Z' },
      { todoId: 2, fromActor: 'lixq', toActor: 'tangwz', at: '2026-12-10T12:00:00Z' },
    ],
    rituals: [
      { id: 'weekly-sync', title: '周末对账', cadenceDays: 7, lastCompletedAt: '2026-12-01T00:00:00Z', owner: 'tangwz' },
    ],
    nowIso: '2026-12-13T12:00:00Z',
  })
  const plan = planWorkloadRebalanceV18(todos, collabMap, v17.workloadBalance, v17.handoffChain.pingPongTodoIds)
  const momentum = computeCollabMomentumV18(collabMap, '2026-12-13T12:00:00Z', 7)
  const health = evaluateCollabHealthV18(v17, plan, momentum)

  assert.ok(health.score >= 0 && health.score <= 100)
  assert.equal(health.grade, 'at_risk')
  assert.ok(health.nudges.some((n) => n.kind === 'rebalance'))
  assert.ok(health.nudges.some((n) => n.kind === 'ritual_due' && n.ritualId === 'weekly-sync'))
  assert.ok(health.nudges.some((n) => n.kind === 'ping_pong'))
})

test('todos-collab-v18: buildTodosCollabV18Report composes v17 with v18 modules', () => {
  const report = buildTodosCollabV18Report(todos, collabMap, {
    handoffs: [{ todoId: 3, fromActor: 'tangwz', toActor: 'lixq', at: '2026-12-11T11:00:00Z' }],
    rituals: [{ id: 'sync', title: '周同步', cadenceDays: 7, lastCompletedAt: '2026-12-10T00:00:00Z' }],
    nowIso: '2026-12-13T12:00:00Z',
    momentumWindowDays: 7,
  })

  assert.equal(report.v17.workloadBalance.overloadedActor, 'tangwz')
  assert.equal(report.rebalancePlan.needed, true)
  assert.equal(report.momentum.consecutiveActiveDays, 4)
  assert.ok(report.health.score > 0)
})
