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
  scoreHandoffEscalationRisk,
  computeCollabCadenceSummary,
  recommendBatchReassignPlan,
  buildHandoffBottleneckReport,
  computePartnerResponseLatency,
  planCollabDailyStandup,
  detectTodoTargetDateConflicts,
  batchTransitionTodoHandoff,
  detectStaleTodoNudges,
  computeHandoffThroughputSummary,
  rankBlockerImpacts,
  buildWeeklyCollabHealthDigest,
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

test('scoreHandoffEscalationRisk ranks blocked and SLA-breached handoffs highest', () => {
  const now = 1_000_000_000
  const hour = 60 * 60 * 1000
  const todos = [
    { id: 1, author: 'tangwz', content: 'Blocked & waiting', done: false },
    { id: 2, author: 'lixq', content: 'Fresh co-working', done: false },
    { id: 3, author: 'tangwz', content: 'Done item', done: true },
  ]
  const collabMap = {
    '1': { blocker: 'blocked', handoff: 'waiting-partner', updatedAt: now - 60 * hour },
    '2': { blocker: 'clear', handoff: 'co-working', updatedAt: now - 4 * hour },
    '3': { blocker: 'blocked', handoff: 'waiting-partner', updatedAt: now - 100 * hour },
  }

  const report = scoreHandoffEscalationRisk(todos, { collabMap, nowMs: now, slaHours: 48 })
  assert.equal(report.items.length, 2)
  assert.equal(report.items[0].todoId, 1)
  assert.equal(report.items[0].riskLevel, 'high')
  assert.equal(report.items[0].breachedSla, true)
  assert.equal(report.items[1].todoId, 2)
  assert.equal(report.items[1].riskLevel, 'low')
  assert.equal(report.highRiskCount, 1)
  assert.equal(report.breachedCount, 1)
})

test('computeCollabCadenceSummary measures recent checkins, active days, and partner participation', () => {
  const day = 24 * 60 * 60 * 1000
  const now = 1_700_000_000_000
  const todos = [
    { id: 1, author: 'tangwz', content: 'T1', done: false },
    { id: 2, author: 'lixq', content: 'T2', done: false },
  ]
  const collabMap = {
    '1': {
      checkins: [
        { id: 'c1', author: 'tangwz', message: 'a', createdAt: now - 1 * day },
        { id: 'c2', author: 'tangwz', message: 'b', createdAt: now - 2 * day },
        { id: 'c3', author: 'lixq', message: 'c', createdAt: now - 3 * day },
      ],
    },
    '2': {
      checkins: [
        { id: 'c4', author: 'lixq', message: 'd', createdAt: now - 4 * day },
        { id: 'c5', author: 'tangwz', message: 'e', createdAt: now - 5 * day },
        { id: 'c6', author: 'tangwz', message: 'old', createdAt: now - 20 * day },
      ],
    },
  }

  const summary = computeCollabCadenceSummary(todos, { collabMap, nowMs: now, windowDays: 7 })
  assert.equal(summary.totalCheckins, 5)
  assert.equal(summary.byAuthor.tangwz, 3)
  assert.equal(summary.byAuthor.lixq, 2)
  assert.equal(summary.activeDays, 5)
  assert.equal(summary.bothPartnersActive, true)
  assert.equal(summary.cadenceLevel, 'vibrant')

  const quiet = computeCollabCadenceSummary(todos, { collabMap: {}, nowMs: now })
  assert.equal(quiet.cadenceLevel, 'quiet')
  assert.equal(quiet.bothPartnersActive, false)
})

test('recommendBatchReassignPlan selects non-blocked items to reduce workload delta', () => {
  const todos = [
    { id: 1, author: 'tangwz', content: 'Blocked heavy', done: false },
    { id: 2, author: 'tangwz', content: 'Light 1', done: false },
    { id: 3, author: 'tangwz', content: 'Light 2', done: false },
    { id: 4, author: 'lixq', content: 'Lixq item', done: false },
  ]
  const collabMap = {
    '1': { effortPoints: 5, blocker: 'blocked' },
    '2': { effortPoints: 2 },
    '3': { effortPoints: 3 },
    '4': { effortPoints: 1 },
  }

  const plan = recommendBatchReassignPlan(todos, { collabMap })
  assert.equal(plan.shouldReassign, true)
  assert.equal(plan.fromAssignee, 'tangwz')
  assert.equal(plan.toAssignee, 'lixq')
  assert.deepEqual(plan.todoIds, [2, 3])
  assert.equal(plan.shiftedPoints, 5)
  assert.equal(plan.beforeDelta, 9)
  assert.equal(plan.afterDelta, 1)

  const evenPlan = recommendBatchReassignPlan([{ id: 1, author: 'tangwz', content: 'A', done: false }])
  assert.equal(evenPlan.shouldReassign, false)
  assert.deepEqual(evenPlan.todoIds, [])
})

test('buildHandoffBottleneckReport identifies primary handoff bottleneck and ignores done items', () => {
  const now = 1_000_000_000
  const hour = 60 * 60 * 1000
  const todos = [
    { id: 1, author: 'tangwz', content: 'Review A', done: false },
    { id: 2, author: 'lixq', content: 'Review B', done: false },
    { id: 3, author: 'tangwz', content: 'Waiting C', done: false },
    { id: 4, author: 'lixq', content: 'Done review', done: true },
  ]
  const collabMap = {
    '1': { handoff: 'needs-review', effortPoints: 3, updatedAt: now - 10 * hour },
    '2': { handoff: 'needs-review', effortPoints: 5, updatedAt: now - 20 * hour },
    '3': { handoff: 'waiting-partner', effortPoints: 2, updatedAt: now - 5 * hour },
    '4': { handoff: 'needs-review', effortPoints: 8, updatedAt: now - 50 * hour },
  }

  const report = buildHandoffBottleneckReport(todos, { collabMap, nowMs: now })
  assert.equal(report.totalActiveHandoffs, 3)
  assert.equal(report.bottleneckState, 'needs-review')
  assert.equal(report.buckets['needs-review'].count, 2)
  assert.equal(report.buckets['needs-review'].effortPoints, 8)
  assert.equal(report.buckets['needs-review'].oldestAgeHours, 20)
  assert.equal(report.byPartner.tangwz, 2)
  assert.equal(report.byPartner.lixq, 1)

  const empty = buildHandoffBottleneckReport([])
  assert.equal(empty.totalActiveHandoffs, 0)
  assert.equal(empty.bottleneckState, null)
})

test('computePartnerResponseLatency measures alternating partner reply times', () => {
  const hour = 60 * 60 * 1000
  const todos = [{ id: 1 }, { id: 2 }]
  const collabMap = {
    '1': {
      checkins: [
        { id: 'c1', author: 'tangwz', message: 'ping', createdAt: 10 * hour },
        { id: 'c2', author: 'tangwz', message: 'follow-up', createdAt: 11 * hour },
        { id: 'c3', author: 'lixq', message: 'pong', createdAt: 13 * hour },
        { id: 'c4', author: 'tangwz', message: 'ack', createdAt: 17 * hour },
      ],
    },
    '2': {
      checkins: [{ id: 'c5', author: 'shared', message: 'note', createdAt: 20 * hour }],
    },
  }

  const latency = computePartnerResponseLatency(todos, { collabMap })
  assert.equal(latency.lixq.replyCount, 1)
  assert.equal(latency.lixq.averageReplyHours, 2)
  assert.equal(latency.tangwz.replyCount, 1)
  assert.equal(latency.tangwz.averageReplyHours, 4)
  assert.equal(latency.overallAverageHours, 3)
  assert.equal(latency.totalReplies, 2)

  const empty = computePartnerResponseLatency([])
  assert.equal(empty.totalReplies, 0)
  assert.equal(empty.overallAverageHours, null)
})

test('planCollabDailyStandup prioritizes overdue/blocked items and builds unblock queue', () => {
  const todos = [
    { id: 1, author: 'tangwz', content: 'Overdue blocked', done: false },
    { id: 2, author: 'tangwz', content: 'Normal', done: false },
    { id: 3, author: 'lixq', content: 'Waiting ext', done: false },
    { id: 4, author: 'lixq', content: 'Done item', done: true },
  ]
  const collabMap = {
    '1': { blocker: 'blocked', targetDate: '2026-12-10', effortPoints: 3 },
    '2': { effortPoints: 5 },
    '3': { blocker: 'waiting-external', targetDate: '2026-12-15', effortPoints: 2 },
    '4': { blocker: 'blocked', targetDate: '2026-12-01' },
  }

  const plan = planCollabDailyStandup(todos, { collabMap, todayIso: '2026-12-13' })
  assert.equal(plan.overdueCount, 1)
  assert.equal(plan.unblockQueue.length, 2)
  assert.equal(plan.unblockQueue[0].todoId, 1)
  assert.equal(plan.focusItemsByPartner.tangwz[0].todoId, 1)
  assert.ok(plan.standupHeadline.includes('3 项待办'))
})

test('detectTodoTargetDateConflicts flags same-day item and effort point overloads', () => {
  const todos = [
    { id: 1, author: 'tangwz', content: 'Task 1', done: false },
    { id: 2, author: 'tangwz', content: 'Task 2', done: false },
    { id: 3, author: 'tangwz', content: 'Task 3', done: false },
    { id: 4, author: 'lixq', content: 'Heavy task', done: false },
    { id: 5, author: 'tangwz', content: 'Done task', done: false },
  ]
  todos[4].done = true
  const collabMap = {
    '1': { targetDate: '2026-12-15', effortPoints: 3 },
    '2': { targetDate: '2026-12-15', effortPoints: 2 },
    '3': { targetDate: '2026-12-15', effortPoints: 2 },
    '4': { targetDate: '2026-12-16', effortPoints: 10 },
    '5': { targetDate: '2026-12-15', effortPoints: 8 },
  }

  const report = detectTodoTargetDateConflicts(todos, {
    collabMap,
    maxItemsPerDay: 2,
    maxPointsPerDay: 8,
  })
  assert.equal(report.totalConflictDays, 2)
  assert.deepEqual(report.affectedTodoIds, [1, 2, 3, 4])
  assert.equal(report.conflicts[0].targetDate, '2026-12-15')
  assert.equal(report.conflicts[0].assignee, 'tangwz')
  assert.equal(report.conflicts[1].targetDate, '2026-12-16')
  assert.equal(report.conflicts[1].totalPoints, 10)
})

test('batchTransitionTodoHandoff validates transitions and skips invalid or unchanged items', () => {
  const collabMap = {
    '1': { handoff: 'none' },
    '2': { handoff: 'needs-review' },
    '3': { handoff: 'waiting-partner' },
  }

  const res = batchTransitionTodoHandoff(collabMap, [1, 2, 3, 1], 'waiting-partner', 9999)
  assert.deepEqual(res.updatedIds, [1])
  assert.equal(res.collabMap['1'].handoff, 'waiting-partner')
  assert.equal(res.collabMap['1'].updatedAt, 9999)
  assert.equal(res.collabMap['2'].handoff, 'needs-review')
  assert.equal(res.skipped.length, 2)
})

test('detectStaleTodoNudges ranks blocked and long-idle tasks by urgency', () => {
  const day = 24 * 60 * 60 * 1000
  const now = 1_700_000_000_000
  const todos = [
    { id: 1, author: 'tangwz', content: 'Fresh', done: false },
    { id: 2, author: 'lixq', content: 'Medium stale', done: false },
    { id: 3, author: 'tangwz', content: 'Blocked stale', done: false },
    { id: 4, author: 'lixq', content: 'Done stale', done: true },
  ]
  const collabMap = {
    '1': { updatedAt: now - 2 * day },
    '2': { updatedAt: now - 6 * day },
    '3': { blocker: 'blocked', updatedAt: now - 5 * day },
    '4': { updatedAt: now - 20 * day },
  }

  const nudges = detectStaleTodoNudges(todos, { collabMap, nowMs: now, staleDays: 5 })
  assert.equal(nudges.length, 2)
  assert.equal(nudges[0].todoId, 3)
  assert.equal(nudges[0].urgency, 'high')
  assert.equal(nudges[1].todoId, 2)
  assert.equal(nudges[1].urgency, 'medium')
})

test('computeHandoffThroughputSummary aggregates completed points and active handoffs by partner', () => {
  const day = 24 * 60 * 60 * 1000
  const now = 1_700_000_000_000
  const todos = [
    { id: 1, author: 'tangwz', content: 'Recent done', done: true },
    { id: 2, author: 'lixq', content: 'Old done', done: true },
    { id: 3, author: 'lixq', content: 'Active handoff', done: false },
    { id: 4, author: 'shared', content: 'Normal open', done: false },
  ]
  const collabMap = {
    '1': { effortPoints: 5, updatedAt: now - 2 * day },
    '2': { effortPoints: 3, updatedAt: now - 20 * day },
    '3': { handoff: 'needs-review', effortPoints: 2 },
    '4': { handoff: 'none' },
  }

  const summary = computeHandoffThroughputSummary(todos, { collabMap, nowMs: now, windowDays: 7 })
  assert.equal(summary.totalCompleted, 1)
  assert.equal(summary.totalCompletedPoints, 5)
  assert.equal(summary.activeHandoffs, 1)
  assert.equal(summary.byPartner.tangwz.completedCount, 1)
  assert.equal(summary.byPartner.lixq.activeHandoffCount, 1)
  assert.ok(summary.headline.includes('完成 1 项'))
})

test('rankBlockerImpacts scores blocked, overdue, and subtask-heavy items highest', () => {
  const todos = [
    { id: 1, author: 'tangwz', content: 'Blocked overdue', done: false },
    { id: 2, author: 'lixq', content: 'Waiting ext', done: false },
    { id: 3, author: 'tangwz', content: 'Done blocked', done: true },
    { id: 4, author: 'shared', content: 'Not blocked', done: false },
  ]
  const collabMap = {
    '1': {
      blocker: 'blocked',
      effortPoints: 5,
      targetDate: '2026-12-10',
      handoff: 'waiting-partner',
      subtasks: [
        { id: 's1', title: 'A', done: false },
        { id: 's2', title: 'B', done: true },
      ],
    },
    '2': { blocker: 'waiting-external', effortPoints: 2 },
    '3': { blocker: 'blocked', effortPoints: 8 },
  }

  const ranked = rankBlockerImpacts(todos, { collabMap, todayIso: '2026-12-13' })
  assert.equal(ranked.length, 2)
  assert.equal(ranked[0].todoId, 1)
  assert.equal(ranked[0].overdueDays, 3)
  assert.equal(ranked[0].incompleteSubtasks, 1)
  assert.ok(ranked[0].impactScore > ranked[1].impactScore)
  assert.equal(ranked[1].todoId, 2)
})

test('buildWeeklyCollabHealthDigest computes health score, status, and action items', () => {
  const day = 24 * 60 * 60 * 1000
  const now = 1_700_000_000_000
  const todos = [
    { id: 1, author: 'tangwz', content: 'Blocked stale', done: false },
    { id: 2, author: 'lixq', content: 'Done', done: true },
  ]
  const collabMap = {
    '1': {
      blocker: 'blocked',
      updatedAt: now - 6 * day,
      checkins: [{ id: 'c1', author: 'tangwz', message: 'ping', createdAt: now - 6 * day }],
    },
    '2': {
      checkins: [{ id: 'c2', author: 'lixq', message: 'done', createdAt: now - 1 * day }],
    },
  }

  const digest = buildWeeklyCollabHealthDigest(todos, { collabMap, nowMs: now, windowDays: 7, staleDays: 5 })
  assert.equal(digest.openCount, 1)
  assert.equal(digest.doneCount, 1)
  assert.equal(digest.blockedCount, 1)
  assert.equal(digest.staleCount, 1)
  assert.equal(digest.recentCheckinCount, 2)
  assert.equal(digest.healthScore, 75)
  assert.equal(digest.status, 'attention')
  assert.equal(digest.actionItems.length, 2)
})
