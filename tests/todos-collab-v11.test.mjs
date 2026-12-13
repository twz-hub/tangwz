import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeCollabBalanceV11,
  getPendingHandoffsV11,
  buildTodosCollabV11Report,
} from '../src/lib/todos-collab-v11.ts'

const todos = [
  { id: 1, content: '买车票', done: 1, author: 'tangwz', created_at: '2026-12-01' },
  { id: 2, content: '订酒店', done: 0, author: 'tangwz', created_at: '2026-12-02' },
  { id: 3, content: '带相机', done: 0, author: 'lixq', created_at: '2026-12-03' },
  { id: 4, content: '选餐厅', done: 0, author: 'lixq', created_at: '2026-12-04' },
]

const collabMap = {
  1: { assignee: 'tangwz', checkins: [] },
  2: { assignee: 'tangwz', checkins: [] },
  3: { assignee: 'lixq', checkins: [] },
  4: { assignee: 'shared', checkins: [] },
}

test('todos-collab-v11: computeCollabBalanceV11 computes per-actor workload and balance', () => {
  const balance = computeCollabBalanceV11(todos, collabMap)
  assert.equal(balance.actors.tangwz.total, 2)
  assert.equal(balance.actors.tangwz.completed, 1)
  assert.equal(balance.actors.tangwz.pending, 1)
  assert.equal(balance.actors.tangwz.completionRate, 50)
  assert.equal(balance.actors.lixq.pending, 1)
  assert.equal(balance.balanceScore, 100)
  assert.equal(balance.busierActor, 'balanced')
})

test('todos-collab-v11: getPendingHandoffsV11 includes both-assigned and actor-assigned pending items', () => {
  const tangwzPending = getPendingHandoffsV11(todos, collabMap, 'tangwz')
  assert.deepEqual(
    tangwzPending.map((t) => t.id),
    [2, 4],
  )
})

test('todos-collab-v11: buildTodosCollabV11Report combines digest, balance, and pending queues', () => {
  const report = buildTodosCollabV11Report(todos, collabMap)
  assert.ok(report.digest)
  assert.equal(report.balance.balanceScore, 100)
  assert.equal(report.pendingTangwz.length, 2)
  assert.equal(report.pendingLixq.length, 2)
})
