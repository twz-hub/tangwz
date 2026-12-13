import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildDelegationQueue,
  applyDelegationAction,
  computeWorkloadBalance,
  buildCollabActivityDigest,
  evaluateBlockerEscalations,
} from '../src/lib/todos-collab-v8.ts'

describe('Todos Collab v8', () => {
  it('buildDelegationQueue separates incoming and outgoing handoffs and prioritizes overdue incoming items', () => {
    const todos = [
      { id: 1, author: 'tangwz', content: '自己发起的待审', done: false },
      { id: 2, author: 'lixq', content: '对方交接且已逾期', done: false },
      { id: 3, author: 'lixq', content: '对方交接未逾期', done: false },
      { id: 4, author: 'tangwz', content: '已完成不计入', done: true },
    ]
    const collabMap = {
      '1': { assignee: 'tangwz', handoff: 'needs-review', effortPoints: 3 },
      '2': { assignee: 'lixq', handoff: 'waiting-partner', targetDate: '2026-12-01', effortPoints: 2 },
      '3': { assignee: 'lixq', handoff: 'needs-review', targetDate: '2026-12-20', effortPoints: 5 },
      '4': { assignee: 'lixq', handoff: 'waiting-partner' },
    }

    const report = buildDelegationQueue(todos, 'tangwz', {
      collabMap,
      todayStr: '2026-12-12',
    })

    assert.equal(report.incomingCount, 2)
    assert.equal(report.outgoingCount, 1)
    assert.equal(report.items[0].todoId, 2)
    assert.equal(report.items[0].isOverdue, true)
    assert.equal(report.items[1].todoId, 3)
    assert.equal(report.items[2].todoId, 1)
  })

  it('applyDelegationAction transitions assignee, handoff, blocker, and appends checkin', () => {
    const initial = {
      assignee: 'lixq',
      handoff: 'waiting-partner',
      blocker: 'waiting-external',
      updatedAt: 1000,
    }

    const accepted = applyDelegationAction(initial, 'accept', 'tangwz', {
      note: '我来跟进',
      nowTs: 2000,
    })

    assert.equal(accepted.assignee, 'tangwz')
    assert.equal(accepted.handoff, 'none')
    assert.equal(accepted.blocker, 'clear')
    assert.equal(accepted.updatedAt, 2000)
    assert.equal(accepted.checkins?.length, 1)
    assert.equal(accepted.checkins?.[0].message, '我来跟进')

    const requested = applyDelegationAction(accepted, 'request-changes', 'lixq', {
      nowTs: 3000,
    })
    assert.equal(requested.handoff, 'waiting-partner')
    assert.equal(requested.checkins?.length, 2)
  })

  it('computeWorkloadBalance detects skew and suggests movable tasks to rebalance', () => {
    const todos = [
      { id: 1, author: 'tangwz', content: '轻任务1', done: false },
      { id: 2, author: 'tangwz', content: '重任务2', done: false },
      { id: 3, author: 'tangwz', content: '受阻任务不建议迁移', done: false },
      { id: 4, author: 'lixq', content: '对方任务', done: false },
      { id: 5, author: 'tangwz', content: '共同任务', done: false },
    ]
    const collabMap = {
      '1': { assignee: 'tangwz', effortPoints: 3 },
      '2': { assignee: 'tangwz', effortPoints: 5 },
      '3': { assignee: 'tangwz', effortPoints: 3, blocker: 'blocked' },
      '4': { assignee: 'lixq', effortPoints: 2 },
      '5': { assignee: 'shared', effortPoints: 4 },
    }

    const report = computeWorkloadBalance(todos, {
      collabMap,
      skewThresholdPoints: 4,
    })

    assert.equal(report.tangwz.pendingPoints, 11)
    assert.equal(report.lixq.pendingPoints, 2)
    assert.equal(report.sharedPendingCount, 1)
    assert.equal(report.sharedPendingPoints, 4)
    assert.equal(report.status, 'skewed-tangwz')
    assert.ok(report.suggestions.length >= 1)
    assert.equal(report.suggestions[0].from, 'tangwz')
    assert.equal(report.suggestions[0].to, 'lixq')
    assert.notEqual(report.suggestions[0].todoId, 3)
  })

  it('buildCollabActivityDigest filters by sinceTs and sorts newest first', () => {
    const todos = [
      { id: 1, author: 'tangwz', content: '任务A', done: false },
      { id: 2, author: 'lixq', content: '任务B', done: true },
    ]
    const collabMap = {
      '1': {
        checkins: [
          { id: 'c1', author: 'tangwz', message: '旧打卡', createdAt: 500 },
          { id: 'c2', author: 'lixq', message: '新打卡1', createdAt: 1500 },
        ],
      },
      '2': {
        checkins: [
          { id: 'c3', author: 'tangwz', message: '新打卡2', createdAt: 2000 },
        ],
      },
    }

    const digest = buildCollabActivityDigest(todos, {
      collabMap,
      sinceTs: 1000,
    })

    assert.equal(digest.totalCheckins, 2)
    assert.equal(digest.tangwzCheckins, 1)
    assert.equal(digest.lixqCheckins, 1)
    assert.equal(digest.activeTodoCount, 2)
    assert.equal(digest.entries[0].checkinId, 'c3')
    assert.equal(digest.entries[1].checkinId, 'c2')
  })

  it('evaluateBlockerEscalations classifies critical, warning, and watch items', () => {
    const todos = [
      { id: 1, author: 'tangwz', content: '逾期且受阻', done: false },
      { id: 2, author: 'lixq', content: '仅逾期', done: false },
      { id: 3, author: 'tangwz', content: '等外部反馈', done: false },
      { id: 4, author: 'lixq', content: '正常待办', done: false },
    ]
    const collabMap = {
      '1': { blocker: 'blocked', targetDate: '2026-12-01', effortPoints: 2 },
      '2': { targetDate: '2026-12-10', effortPoints: 2 },
      '3': { blocker: 'waiting-external', effortPoints: 2 },
      '4': { targetDate: '2026-12-20', effortPoints: 2 },
    }

    const report = evaluateBlockerEscalations(todos, {
      collabMap,
      todayStr: '2026-12-12',
    })

    assert.equal(report.criticalCount, 1)
    assert.equal(report.warningCount, 1)
    assert.equal(report.watchCount, 1)
    assert.equal(report.items.length, 3)
    assert.equal(report.items[0].severity, 'critical')
    assert.equal(report.items[1].severity, 'warning')
    assert.equal(report.items[2].severity, 'watch')
  })
})
