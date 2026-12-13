import test from 'node:test'
import assert from 'node:assert/strict'

import {
  checkAssigneeCapacity,
  validateHandoffTransition,
  mergeStaleTodoCollabMeta,
  buildCollabActivityDigest,
} from '../src/lib/todosCollab.ts'

test('checkAssigneeCapacity detects over-capacity partner by count or effort points', () => {
  const todos = [
    { id: 1, author: 'tangwz', content: 'A', done: false },
    { id: 2, author: 'tangwz', content: 'B', done: false },
    { id: 3, author: 'lixq', content: 'C', done: false },
  ]
  const collabMap = {
    '1': { effortPoints: 8 },
    '2': { effortPoints: 5 },
    '3': { effortPoints: 2 },
  }
  const report = checkAssigneeCapacity(todos, {
    collabMap,
    maxPendingPerPartner: 2,
    maxPointsPerPartner: 10,
  })
  assert.equal(report.balanced, false)
  assert.deepEqual(report.overCapacity, ['tangwz'])
  assert.equal(report.details.tangwz.overPoints, true)
  assert.equal(report.details.tangwz.overCount, false)
  assert.equal(report.details.lixq.overPoints, false)
})

test('validateHandoffTransition blocks direct needs-review to waiting-partner', () => {
  assert.equal(validateHandoffTransition('none', 'needs-review').valid, true)
  assert.equal(validateHandoffTransition('needs-review', 'co-working').valid, true)
  assert.equal(validateHandoffTransition('needs-review', 'waiting-partner').valid, false)
})

test('mergeStaleTodoCollabMeta merges newer fields and unions subtasks & checkins', () => {
  const local = {
    assignee: 'tangwz',
    note: 'local note',
    updatedAt: 1000,
    subtasks: [
      { id: 's1', title: 'Sub 1', assignee: 'tangwz', done: true },
      { id: 's2', title: 'Sub 2', assignee: 'lixq', done: false },
    ],
    checkins: [{ id: 'c1', author: 'tangwz', message: 'started', createdAt: 900 }],
  }
  const remote = {
    assignee: 'lixq',
    note: 'remote newer note',
    updatedAt: 2000,
    subtasks: [
      { id: 's1', title: 'Sub 1', assignee: 'tangwz', done: false },
      { id: 's3', title: 'Sub 3', assignee: 'shared', done: false },
    ],
    checkins: [{ id: 'c2', author: 'lixq', message: 'updated', createdAt: 1800 }],
  }

  const merged = mergeStaleTodoCollabMeta(local, remote, 2500)
  assert.equal(merged.assignee, 'lixq')
  assert.equal(merged.note, 'remote newer note')
  assert.equal(merged.updatedAt, 2500)
  assert.equal(merged.subtasks.length, 3)
  assert.equal(merged.subtasks.find((s) => s.id === 's1').done, true)
  assert.equal(merged.checkins.length, 2)
  assert.equal(merged.checkins[0].id, 'c1')
  assert.equal(merged.checkins[1].id, 'c2')
})

test('buildCollabActivityDigest summarizes recent checkins and updated todos', () => {
  const now = 500_000
  const todos = [
    { id: 1, author: 'tangwz', content: 'Task 1', done: false },
    { id: 2, author: 'lixq', content: 'Task 2', done: true },
  ]
  const collabMap = {
    '1': {
      updatedAt: now - 10_000,
      checkins: [
        { id: 'c1', author: 'tangwz', message: 'hi', createdAt: now - 5_000 },
        { id: 'c2', author: 'lixq', message: 'old', createdAt: now - 200_000 },
      ],
    },
  }
  const digest = buildCollabActivityDigest(todos, { collabMap, nowMs: now, windowMs: 60_000 })
  assert.equal(digest.updatedTodoCount, 1)
  assert.equal(digest.recentCheckinCount, 1)
  assert.deepEqual(digest.activeAuthors, ['tangwz'])
})
