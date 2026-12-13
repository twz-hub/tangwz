import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCollabFocusDigestV15,
  buildTodosCollabV15Report,
  computeCollabHealthV15,
} from '../src/lib/todos-collab-v15.ts'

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

test('todos-collab-v15: computeCollabHealthV15 evaluates score, grade, completionRate, and balanceRatio', () => {
  const report = buildTodosCollabV15Report(todos, collabMap)

  assert.equal(report.health.completionRate, 0.33)
  assert.equal(report.health.balanceRatio, 0)
  assert.ok(report.health.score >= 0 && report.health.score <= 100)
  assert.equal(report.health.grade, 'attention')
  assert.match(report.health.summary, /负载不均|待提醒/)
})

test('todos-collab-v15: buildCollabFocusDigestV15 groups actions per actor and picks recommendedNextActor', () => {
  const report = buildTodosCollabV15Report(todos, collabMap)
  const digest = buildCollabFocusDigestV15(report.v14)

  assert.equal(digest.totalActionCount, 4)
  assert.equal(digest.recommendedNextActor, 'lixq')
  assert.equal(digest.actors.tangwz.actionCount, 2)
  assert.equal(digest.actors.lixq.actionCount, 2)
  assert.ok(digest.actors.tangwz.topAction)
  assert.ok(digest.actors.lixq.topAction)
})

test('todos-collab-v15: handles balanced and empty inputs with excellent health', () => {
  const emptyReport = buildTodosCollabV15Report([], {})
  assert.equal(emptyReport.health.score, 100)
  assert.equal(emptyReport.health.grade, 'excellent')
  assert.equal(emptyReport.health.completionRate, 1)
  assert.equal(emptyReport.health.balanceRatio, 1)
  assert.equal(emptyReport.focusDigest.totalActionCount, 0)
  assert.equal(emptyReport.focusDigest.recommendedNextActor, null)

  const balancedTodos = [
    { id: 1, content: 'A', done: 1, author: 'tangwz', created_at: '2026-12-01' },
    { id: 2, content: 'B', done: 1, author: 'lixq', created_at: '2026-12-01' },
  ]
  const balancedReport = buildTodosCollabV15Report(balancedTodos, {
    1: { assignee: 'tangwz', checkins: [] },
    2: { assignee: 'lixq', checkins: [] },
  })
  const health = computeCollabHealthV15(balancedTodos, balancedReport.v14)
  assert.equal(health.score, 100)
  assert.equal(health.grade, 'excellent')
})
