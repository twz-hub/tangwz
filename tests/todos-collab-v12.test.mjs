import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeCollabMomentumV12,
  suggestRebalanceV12,
  buildTodosCollabV12Report,
} from '../src/lib/todos-collab-v12.ts'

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

test('todos-collab-v12: computeCollabMomentumV12 computes check-in coverage and momentum score', () => {
  const momentum = computeCollabMomentumV12(todos, collabMap)
  assert.equal(momentum.totalTodos, 5)
  assert.equal(momentum.completedTodos, 2)
  assert.equal(momentum.totalCheckins, 3)
  assert.equal(momentum.todosWithCheckins, 3)
  assert.equal(momentum.checkinCoverage, 60)
  // 40% completion * 0.7 + 60% checkinCoverage * 0.3 = 28 + 18 = 46
  assert.equal(momentum.momentumScore, 46)
  assert.equal(momentum.status, 'steady')
})

test('todos-collab-v12: suggestRebalanceV12 suggests moving pending items from busier actor', () => {
  const plan = suggestRebalanceV12(todos, collabMap)
  assert.equal(plan.needsRebalance, true)
  assert.equal(plan.busierActor, 'tangwz')
  assert.equal(plan.pendingGap, 3)
  assert.equal(plan.suggestions.length, 1)
  assert.equal(plan.suggestions[0].todoId, 2)
  assert.equal(plan.suggestions[0].fromActor, 'tangwz')
  assert.equal(plan.suggestions[0].toActor, 'lixq')
})

test('todos-collab-v12: suggestRebalanceV12 returns no suggestions when balanced', () => {
  const balancedTodos = [
    { id: 1, content: '买车票', done: 0, author: 'tangwz', created_at: '2026-12-01' },
    { id: 2, content: '带相机', done: 0, author: 'lixq', created_at: '2026-12-02' },
  ]
  const balancedMap = {
    1: { assignee: 'tangwz', checkins: [] },
    2: { assignee: 'lixq', checkins: [] },
  }
  const plan = suggestRebalanceV12(balancedTodos, balancedMap)
  assert.equal(plan.needsRebalance, false)
  assert.equal(plan.busierActor, 'balanced')
  assert.equal(plan.pendingGap, 0)
  assert.deepEqual(plan.suggestions, [])
})

test('todos-collab-v12: buildTodosCollabV12Report combines v11 report, momentum, and rebalance plan', () => {
  const report = buildTodosCollabV12Report(todos, collabMap)
  assert.ok(report.v11)
  assert.equal(report.v11.balance.busierActor, 'tangwz')
  assert.equal(report.momentum.status, 'steady')
  assert.equal(report.rebalance.needsRebalance, true)
})
