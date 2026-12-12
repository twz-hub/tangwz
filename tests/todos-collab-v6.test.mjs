import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  computeCollabFairnessReport,
  buildCollabNudgeQueue,
  suggestCollabTemplates,
  buildCollabActivityDigest,
} from '../src/lib/todos-collab-v6.ts'

describe('Todos Collab v6', () => {
  it('computeCollabFairnessReport calculates balanced and imbalanced workloads with rebalance suggestions', () => {
    const todos = [
      { id: 1, author: 'tangwz', content: '重构前端路由', done: false },
      { id: 2, author: 'tangwz', content: '编写部署脚本', done: false },
      { id: 3, author: 'lixq', content: '准备旅行清单', done: false },
      { id: 4, author: 'lixq', content: '已完成事项', done: true },
    ]
    const collabMap = {
      '1': { assignee: 'tangwz', effortPoints: 8 },
      '2': { assignee: 'tangwz', effortPoints: 3 },
      '3': { assignee: 'lixq', effortPoints: 1 },
      '4': { assignee: 'lixq', effortPoints: 5 },
    }

    const report = computeCollabFairnessReport(todos, { collabMap })
    assert.equal(report.tangwz.pendingPoints, 11)
    assert.equal(report.lixq.pendingPoints, 1)
    assert.equal(report.lixq.completedPoints, 5)
    assert.equal(report.heavierPartner, 'tangwz')
    assert.ok(report.fairnessScore < 30)
    assert.equal(report.rebalanceSuggestions.length, 2)
    assert.equal(report.rebalanceSuggestions[0].todoId, 1)
    assert.equal(report.rebalanceSuggestions[0].to, 'shared')
    assert.equal(report.rebalanceSuggestions[1].todoId, 2)
    assert.equal(report.rebalanceSuggestions[1].to, 'lixq')
  })

  it('computeCollabFairnessReport handles empty todos gracefully', () => {
    const report = computeCollabFairnessReport([])
    assert.equal(report.fairnessScore, 100)
    assert.equal(report.heavierPartner, 'balanced')
    assert.equal(report.rebalanceSuggestions.length, 0)
  })

  it('buildCollabNudgeQueue prioritizes overdue and blocked items and routes handoffs to partner', () => {
    const todos = [
      { id: 1, author: 'tangwz', content: '等待确认的方案', done: false },
      { id: 2, author: 'lixq', content: '逾期机票预订', done: false },
      { id: 3, author: 'tangwz', content: '受阻联调任务', done: false },
      { id: 4, author: 'lixq', content: '已完成忽略', done: true },
    ]
    const collabMap = {
      '1': { assignee: 'tangwz', handoff: 'needs-review' },
      '2': { assignee: 'lixq', targetDate: '2026-12-10' },
      '3': { assignee: 'shared', blocker: 'blocked', blockerReason: '缺少测试账号' },
      '4': { assignee: 'lixq', targetDate: '2026-12-01' },
    }

    const queue = buildCollabNudgeQueue(todos, { collabMap, todayStr: '2026-12-12' })
    assert.equal(queue.totalCount, 3)
    assert.equal(queue.highPriorityCount, 2)
    assert.equal(queue.items[0].todoId, 2)
    assert.equal(queue.items[0].kind, 'overdue')
    assert.equal(queue.items[1].todoId, 3)
    assert.equal(queue.items[1].kind, 'blocked')
    assert.equal(queue.items[2].todoId, 1)
    assert.equal(queue.items[2].kind, 'handoff-waiting')
    assert.equal(queue.items[2].nudgeTarget, 'lixq')
  })

  it('suggestCollabTemplates filters out existing pending duplicates and respects maxSuggestions', () => {
    const todos = [
      { id: 1, author: 'tangwz', content: '周末双人复盘与下周计划', done: false },
      { id: 2, author: 'lixq', content: '月度账单与共同开支核对', done: true },
    ]

    const suggestions = suggestCollabTemplates(todos, { maxSuggestions: 2 })
    assert.equal(suggestions.length, 2)
    assert.ok(suggestions.every((s) => s.title !== '周末双人复盘与下周计划'))

    const emptySuggestions = suggestCollabTemplates([])
    assert.equal(emptySuggestions.length, 4)
  })

  it('buildCollabActivityDigest aggregates recent checkins and updates within window', () => {
    const nowMs = Date.UTC(2026, 11, 13, 12, 0, 0)
    const todos = [
      { id: 1, author: 'tangwz', content: '整理相册', done: false },
      { id: 2, author: 'lixq', content: '旧任务', done: true },
    ]
    const collabMap = {
      '1': {
        assignee: 'tangwz',
        updatedAt: nowMs - 2 * 3600 * 1000,
        checkins: [
          { id: 'c1', author: 'lixq', message: '已上传一半', createdAt: nowMs - 1 * 3600 * 1000 },
          { id: 'c2', author: 'tangwz', message: '太早的打卡', createdAt: nowMs - 100 * 3600 * 1000 },
        ],
      },
      '2': {
        assignee: 'lixq',
        updatedAt: nowMs - 90 * 3600 * 1000,
      },
    }

    const digest = buildCollabActivityDigest(todos, { collabMap, nowMs, windowHours: 72 })
    assert.equal(digest.totalEvents, 2)
    assert.equal(digest.checkinCount, 1)
    assert.equal(digest.updatedTodoCount, 1)
    assert.equal(digest.mostActivePartner, 'balanced')
    assert.equal(digest.recentEvents[0].kind, 'checkin')
    assert.equal(digest.recentEvents[1].kind, 'update')

    const emptyDigest = buildCollabActivityDigest([], { nowMs })
    assert.equal(emptyDigest.totalEvents, 0)
    assert.equal(emptyDigest.mostActivePartner, 'none')
  })
})
