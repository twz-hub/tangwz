import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCollabSprintPlan,
  buildCollabRetrospective,
  detectCollabEscalations,
} from '../src/lib/todosCollab.ts'

describe('Todos Collab v5', () => {
  it('buildCollabSprintPlan prioritizes blocked/due items and respects capacity', () => {
    const todos = [
      { id: 1, author: 'tangwz', content: '常规任务', done: false },
      { id: 2, author: 'lixq', content: '受阻关键项', done: false },
      { id: 3, author: 'tangwz', content: '已完成项', done: true },
      { id: 4, author: 'lixq', content: '高工作量延后项', done: false },
    ]
    const collabMap = {
      '1': { assignee: 'tangwz', effortPoints: 3 },
      '2': { assignee: 'shared', effortPoints: 5, blocker: 'blocked', targetDate: '2026-12-12' },
      '4': { assignee: 'lixq', effortPoints: 8 },
    }

    const plan = buildCollabSprintPlan(todos, {
      collabMap,
      targetCapacityPoints: 8,
      todayStr: '2026-12-12',
    })

    assert.equal(plan.selectedItems.length, 2)
    assert.equal(plan.selectedItems[0].todoId, 2)
    assert.equal(plan.selectedItems[1].todoId, 1)
    assert.equal(plan.deferredItems.length, 1)
    assert.equal(plan.deferredItems[0].todoId, 4)
    assert.equal(plan.selectedPoints, 8)
    assert.equal(plan.totalPendingPoints, 16)
    assert.equal(plan.overloaded, true)
    assert.equal(plan.partnerSplit.sharedPoints, 5)
    assert.equal(plan.partnerSplit.tangwzPoints, 3)
  })

  it('buildCollabRetrospective summarizes completion, blockers, handoff bottleneck, and checkins', () => {
    const todos = [
      { id: 1, author: 'tangwz', content: '已完成A', done: true },
      { id: 2, author: 'lixq', content: '待办B', done: false },
      { id: 3, author: 'tangwz', content: '待办C', done: false },
    ]
    const collabMap = {
      '1': {
        effortPoints: 5,
        checkins: [
          { id: 'c1', author: 'tangwz', message: '搞定', createdAt: 1000 },
          { id: 'c2', author: 'tangwz', message: '复核通过', createdAt: 2000 },
        ],
      },
      '2': {
        effortPoints: 3,
        blocker: 'blocked',
        handoff: 'needs-review',
        checkins: [{ id: 'c3', author: 'lixq', message: '卡住了', createdAt: 3000 }],
      },
      '3': {
        effortPoints: 2,
        handoff: 'needs-review',
      },
    }

    const retro = buildCollabRetrospective(todos, { collabMap })
    assert.equal(retro.totalTodos, 3)
    assert.equal(retro.completedTodos, 1)
    assert.equal(retro.pendingTodos, 2)
    assert.equal(retro.completionRate, 33)
    assert.equal(retro.completedPoints, 5)
    assert.equal(retro.pendingPoints, 5)
    assert.equal(retro.blockerRate, 50)
    assert.equal(retro.handoffBottleneck, 'needs-review')
    assert.equal(retro.checkinCount, 3)
    assert.equal(retro.mostActiveAuthor, 'tangwz')
    assert.ok(retro.highlights.length >= 2)
    assert.ok(retro.actionItems.length >= 2)
  })

  it('detectCollabEscalations flags overdue targets, long blockers, and stale handoffs', () => {
    const nowMs = Date.UTC(2026, 11, 13, 12, 0, 0)
    const todos = [
      { id: 1, author: 'tangwz', content: '逾期任务', done: false },
      { id: 2, author: 'lixq', content: '长期受阻', done: false },
      { id: 3, author: 'tangwz', content: '交接超时', done: false },
      { id: 4, author: 'lixq', content: '已完成忽略', done: true },
    ]
    const collabMap = {
      '1': { targetDate: '2026-12-10', assignee: 'tangwz' },
      '2': {
        blocker: 'blocked',
        blockerReason: '等接口联调',
        updatedAt: nowMs - 30 * 3600 * 1000,
      },
      '3': {
        handoff: 'waiting-partner',
        updatedAt: nowMs - 60 * 3600 * 1000,
      },
      '4': { targetDate: '2026-12-01' },
    }

    const escalations = detectCollabEscalations(todos, {
      collabMap,
      nowMs,
      todayStr: '2026-12-13',
    })

    assert.equal(escalations.length, 3)
    assert.equal(escalations[0].todoId, 1)
    assert.equal(escalations[0].kind, 'overdue-target')
    assert.equal(escalations[0].severity, 'critical')
    assert.equal(escalations[1].todoId, 2)
    assert.equal(escalations[1].kind, 'long-blocked')
    assert.equal(escalations[1].severity, 'critical')
    assert.equal(escalations[2].todoId, 3)
    assert.equal(escalations[2].kind, 'stale-handoff')
    assert.equal(escalations[2].severity, 'warning')
  })
})
