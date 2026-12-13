import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  mergeCollabMaps,
  buildWeeklyFocusPlan,
  evaluateCollabHealth,
  computePartnerMomentum,
} from '../src/lib/todos-collab-v9.ts'

describe('Todos Collab v9', () => {
  it('mergeCollabMaps resolves scalar conflicts by updatedAt and unions checkins', () => {
    const local = {
      '1': {
        assignee: 'tangwz',
        handoff: 'needs-review',
        updatedAt: 2000,
        checkins: [
          { id: 'c1', author: 'tangwz', message: '本地打卡1', createdAt: 1000 },
          { id: 'c2', author: 'tangwz', message: '本地打卡2', createdAt: 2000 },
        ],
      },
      '2': {
        assignee: 'lixq',
        updatedAt: 500,
      },
    }
    const remote = {
      '1': {
        assignee: 'lixq',
        handoff: 'none',
        updatedAt: 1500,
        checkins: [
          { id: 'c1', author: 'tangwz', message: '本地打卡1', createdAt: 1000 },
          { id: 'c3', author: 'lixq', message: '远端打卡', createdAt: 1500 },
        ],
      },
      '3': {
        assignee: 'shared',
        updatedAt: 3000,
      },
    }

    const result = mergeCollabMaps(local, remote)

    assert.equal(result.mergedCount, 3)
    assert.equal(result.conflicts.length, 1)
    assert.equal(result.conflicts[0].todoId, '1')
    assert.equal(result.conflicts[0].winner, 'local')
    assert.equal(result.merged['1'].assignee, 'tangwz')
    assert.equal(result.merged['1'].checkins?.length, 3)
    assert.equal(result.merged['1'].checkins?.[1].id, 'c3')
    assert.equal(result.merged['3'].assignee, 'shared')
  })

  it('buildWeeklyFocusPlan prioritizes overdue and due-soon items within capacity', () => {
    const todos = [
      { id: 1, author: 'tangwz', content: '已逾期', done: false },
      { id: 2, author: 'tangwz', content: '本周到期', done: false },
      { id: 3, author: 'tangwz', content: '超出容量', done: false },
      { id: 4, author: 'lixq', content: '待交接', done: false },
      { id: 5, author: 'tangwz', content: '已完成忽略', done: true },
    ]
    const collabMap = {
      '1': { assignee: 'tangwz', targetDate: '2026-12-10', effortPoints: 5 },
      '2': { assignee: 'tangwz', targetDate: '2026-12-15', effortPoints: 5 },
      '3': { assignee: 'tangwz', targetDate: '2026-12-25', effortPoints: 5 },
      '4': { assignee: 'lixq', handoff: 'waiting-partner', effortPoints: 3 },
      '5': { assignee: 'tangwz', targetDate: '2026-12-01', effortPoints: 8 },
    }

    const plan = buildWeeklyFocusPlan(todos, {
      collabMap,
      todayStr: '2026-12-12',
      windowDays: 7,
      maxPointsPerPartner: 10,
    })

    assert.equal(plan.windowStart, '2026-12-12')
    assert.equal(plan.windowEnd, '2026-12-19')
    assert.equal(plan.planned.length, 3)
    assert.equal(plan.planned[0].todoId, 1)
    assert.equal(plan.planned[0].bucket, 'overdue')
    assert.equal(plan.planned[1].todoId, 2)
    assert.equal(plan.planned[1].bucket, 'due-soon')
    assert.equal(plan.planned[2].todoId, 4)
    assert.equal(plan.planned[2].bucket, 'handoff-pending')
    assert.equal(plan.deferred.length, 1)
    assert.equal(plan.deferred[0].todoId, 3)
  })

  it('evaluateCollabHealth computes score, grade, and actionable recommendations', () => {
    const todos = [
      { id: 1, author: 'tangwz', content: '逾期受阻', done: false },
      { id: 2, author: 'lixq', content: '待交接', done: false },
      { id: 3, author: 'tangwz', content: '已完成', done: true },
    ]
    const collabMap = {
      '1': { targetDate: '2026-12-01', blocker: 'blocked' },
      '2': { handoff: 'needs-review' },
    }

    const report = evaluateCollabHealth(todos, {
      collabMap,
      todayStr: '2026-12-12',
      nowTs: 10_000,
    })

    assert.equal(report.metrics.overdueCount, 1)
    assert.equal(report.metrics.blockedCount, 1)
    assert.equal(report.metrics.pendingHandoffCount, 1)
    assert.equal(report.grade, 'attention')
    assert.ok(report.score < 70)
    assert.ok(report.recommendations.length >= 3)
  })

  it('computePartnerMomentum aggregates completed points and checkins per partner', () => {
    const todos = [
      { id: 1, author: 'tangwz', content: '完成1', done: true },
      { id: 2, author: 'lixq', content: '完成2', done: true },
      { id: 3, author: 'tangwz', content: '共同完成', done: true },
      { id: 4, author: 'lixq', content: '未完成', done: false },
    ]
    const collabMap = {
      '1': {
        assignee: 'tangwz',
        effortPoints: 5,
        checkins: [{ id: 'c1', author: 'tangwz', message: 'done', createdAt: 100 }],
      },
      '2': {
        assignee: 'lixq',
        effortPoints: 3,
        checkins: [{ id: 'c2', author: 'lixq', message: 'done', createdAt: 200 }],
      },
      '3': { assignee: 'shared', effortPoints: 2 },
    }

    const momentum = computePartnerMomentum(todos, { collabMap })

    assert.equal(momentum.tangwz.completedCount, 1)
    assert.equal(momentum.tangwz.completedPoints, 5)
    assert.equal(momentum.tangwz.checkinCount, 1)
    assert.equal(momentum.lixq.completedCount, 1)
    assert.equal(momentum.lixq.completedPoints, 3)
    assert.equal(momentum.sharedCompletedCount, 1)
    assert.equal(momentum.totalCompleted, 3)
    assert.equal(momentum.totalPointsCompleted, 10)
    assert.equal(momentum.leadingPartner, 'tangwz')
  })
})
