import test from 'node:test'
import assert from 'node:assert/strict'

import {
  checkAssigneeCapacity,
  validateHandoffTransition,
  mergeStaleTodoCollabMeta,
  buildCollabActivityDigest,
  computePartnerWorkloadFairness,
  detectStalledHandoffs,
  summarizeSubtasksAndBlockers,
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

test('computePartnerWorkloadFairness calculates points, counts, and fairness index', () => {
  const todos = [
    { id: 1, author: 'tangwz', content: 'T1', done: false },
    { id: 2, author: 'tangwz', content: 'T2', done: false },
    { id: 3, author: 'lixq', content: 'T3', done: false },
    { id: 4, author: 'shared', content: 'T4', done: false },
    { id: 5, author: 'lixq', content: 'Done task', done: true },
  ]
  const collabMap = {
    '1': { effortPoints: 5 },
    '2': { effortPoints: 3 },
    '3': { effortPoints: 4 },
    '4': { assignee: 'shared', effortPoints: 2 },
    '5': { effortPoints: 10 },
  }

  const report = computePartnerWorkloadFairness(todos, { collabMap })
  assert.equal(report.tangwzCount, 2)
  assert.equal(report.lixqCount, 1)
  assert.equal(report.sharedCount, 1)
  assert.equal(report.tangwzPoints, 8)
  assert.equal(report.lixqPoints, 4)
  assert.equal(report.sharedPoints, 2)
  assert.equal(report.pointsDelta, 4)
  assert.equal(report.countDelta, 1)
  assert.equal(report.heavierPartner, 'tangwz')
  assert.equal(report.fairnessIndex, 0.6667)

  const emptyReport = computePartnerWorkloadFairness([])
  assert.equal(emptyReport.heavierPartner, 'even')
  assert.equal(emptyReport.fairnessIndex, 1)
})

test('detectStalledHandoffs flags aged review/waiting handoffs and sorts by age descending', () => {
  const now = 1_000_000_000
  const hour = 60 * 60 * 1000
  const todos = [
    { id: 1, author: 'tangwz', content: 'Old review', done: false },
    { id: 2, author: 'lixq', content: 'Older waiting', done: false },
    { id: 3, author: 'tangwz', content: 'Fresh checkin', done: false },
    { id: 4, author: 'lixq', content: 'Co-working', done: false },
    { id: 5, author: 'tangwz', content: 'Completed', done: true },
  ]
  const collabMap = {
    '1': { handoff: 'needs-review', updatedAt: now - 50 * hour },
    '2': { handoff: 'waiting-partner', updatedAt: now - 72 * hour },
    '3': {
      handoff: 'needs-review',
      updatedAt: now - 60 * hour,
      checkins: [{ id: 'c1', author: 'lixq', message: 'ping', createdAt: now - 10 * hour }],
    },
    '4': { handoff: 'co-working', updatedAt: now - 60 * hour },
    '5': { handoff: 'needs-review', updatedAt: now - 100 * hour },
  }

  const defaultReport = detectStalledHandoffs(todos, { collabMap, nowMs: now })
  assert.equal(defaultReport.stalledCount, 2)
  assert.deepEqual(
    defaultReport.items.map((item) => item.todoId),
    [2, 1],
  )

  const withCoWorking = detectStalledHandoffs(todos, {
    collabMap,
    nowMs: now,
    includeCoWorking: true,
  })
  assert.equal(withCoWorking.stalledCount, 3)
  assert.deepEqual(
    withCoWorking.items.map((item) => item.todoId),
    [2, 4, 1],
  )
})

test('summarizeSubtasksAndBlockers aggregates blockers and subtask completion', () => {
  const todos = [
    { id: 1, author: 'tangwz', content: 'Blocked item', done: false },
    { id: 2, author: 'lixq', content: 'Waiting item', done: false },
    { id: 3, author: 'shared', content: 'Done blocked item', done: true },
  ]
  const collabMap = {
    '1': {
      blocker: 'blocked',
      subtasks: [
        { id: 's1', title: 'A', assignee: 'tangwz', done: true },
        { id: 's2', title: 'B', assignee: 'lixq', done: false },
      ],
    },
    '2': {
      blocker: 'waiting-external',
      subtasks: [{ id: 's3', title: 'C', assignee: 'shared', done: false }],
    },
    '3': {
      blocker: 'blocked',
      subtasks: [{ id: 's4', title: 'D', assignee: 'tangwz', done: true }],
    },
  }

  const summary = summarizeSubtasksAndBlockers(todos, { collabMap })
  assert.equal(summary.pendingTodoCount, 2)
  assert.equal(summary.blockedCount, 1)
  assert.equal(summary.waitingExternalCount, 1)
  assert.deepEqual(summary.blockedTodoIds, [1])
  assert.equal(summary.totalSubtasks, 4)
  assert.equal(summary.completedSubtasks, 2)
  assert.equal(summary.completionRate, 0.5)
  assert.deepEqual(summary.pendingByAssignee, {
    tangwz: 0,
    lixq: 1,
    shared: 1,
  })
})
