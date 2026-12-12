import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  computeCollabMilestoneProgress,
  mergeCollabBatchSync,
  evaluateHandoffReadiness,
  buildCollabRetroSummary,
} from '../src/lib/todos-collab-v7.ts'

describe('Todos Collab v7', () => {
  it('computeCollabMilestoneProgress groups by month, computes weighted rates, and classifies health', () => {
    const todos = [
      { id: 1, author: 'tangwz', content: '完成 11 月目标', done: true },
      { id: 2, author: 'lixq', content: '12 月正常推进', done: false },
      { id: 3, author: 'tangwz', content: '12 月受阻任务', done: false },
      { id: 4, author: 'lixq', content: '未排期事项', done: false },
    ]
    const collabMap = {
      '1': { targetDate: '2026-11-20', effortPoints: 5 },
      '2': { targetDate: '2026-12-20', effortPoints: 3 },
      '3': { targetDate: '2026-12-25', effortPoints: 2, blocker: 'blocked' },
      '4': { effortPoints: 2 },
    }

    const report = computeCollabMilestoneProgress(todos, {
      collabMap,
      todayStr: '2026-12-12',
    })

    assert.equal(report.totalTodos, 4)
    assert.equal(report.completedTodos, 1)
    assert.equal(report.overallCompletionRate, 25)
    assert.equal(report.overallPointsRate, Math.round((5 / 12) * 100))
    assert.equal(report.buckets.length, 3)

    assert.equal(report.buckets[0].key, '2026-11')
    assert.equal(report.buckets[0].health, 'completed')
    assert.equal(report.buckets[1].key, '2026-12')
    assert.equal(report.buckets[1].health, 'at-risk')
    assert.equal(report.buckets[2].key, 'unscheduled')
    assert.equal(report.buckets[2].health, 'on-track')
  })

  it('mergeCollabBatchSync merges scalar fields by LWW and unions subtasks and checkins', () => {
    const localMap = {
      '1': {
        assignee: 'tangwz',
        note: '旧备注',
        updatedAt: 1000,
        subtasks: [
          { id: 's1', title: '子任务1', assignee: 'tangwz', done: false },
        ],
        checkins: [
          { id: 'c1', author: 'tangwz', message: '开始处理', createdAt: 900 },
        ],
      },
      '2': {
        assignee: 'lixq',
        updatedAt: 2000,
      },
    }

    const remoteMap = {
      '1': {
        assignee: 'shared',
        note: '新备注',
        updatedAt: 2000,
        subtasks: [
          { id: 's1', title: '子任务1', assignee: 'tangwz', done: true },
          { id: 's2', title: '子任务2', assignee: 'lixq', done: false },
        ],
        checkins: [
          { id: 'c2', author: 'lixq', message: '补充进度', createdAt: 1500 },
        ],
      },
      '3': {
        assignee: 'lixq',
        effortPoints: 3,
        updatedAt: 1800,
      },
    }

    const result = mergeCollabBatchSync(localMap, remoteMap)
    assert.deepEqual(result.addedIds, ['3'])
    assert.deepEqual(result.updatedIds, ['1'])
    assert.equal(result.conflictsResolved, 1)

    assert.equal(result.mergedMap['1'].assignee, 'shared')
    assert.equal(result.mergedMap['1'].note, '新备注')
    assert.equal(result.mergedMap['1'].subtasks.length, 2)
    assert.equal(result.mergedMap['1'].subtasks[0].done, true)
    assert.equal(result.mergedMap['1'].checkins.length, 2)
    assert.equal(result.mergedMap['2'].assignee, 'lixq')
    assert.equal(result.mergedMap['3'].effortPoints, 3)
  })

  it('evaluateHandoffReadiness flags missing context and blockers on active handoffs', () => {
    const todos = [
      { id: 1, author: 'tangwz', content: '有说明的交接', done: false },
      { id: 2, author: 'lixq', content: '无说明且受阻的交接', done: false },
      { id: 3, author: 'tangwz', content: '常规任务不计入', done: false },
    ]
    const collabMap = {
      '1': { assignee: 'tangwz', handoff: 'needs-review', note: '请看 PR #12' },
      '2': { assignee: 'lixq', handoff: 'waiting-partner', blocker: 'blocked' },
      '3': { assignee: 'tangwz', handoff: 'none' },
    }

    const report = evaluateHandoffReadiness(todos, { collabMap })
    assert.equal(report.items.length, 2)
    assert.equal(report.readyCount, 1)
    assert.equal(report.needsContextCount, 1)
    assert.equal(report.readinessScore, 50)
    assert.equal(report.items[0].ready, true)
    assert.equal(report.items[1].ready, false)
    assert.equal(report.items[1].missingReasons.length, 2)
  })

  it('buildCollabRetroSummary summarizes completed points, top partner, and focus recommendations', () => {
    const todos = [
      { id: 1, author: 'tangwz', content: '完成任务A', done: true },
      { id: 2, author: 'lixq', content: '完成任务B', done: true },
      { id: 3, author: 'lixq', content: '受阻待办C', done: false },
    ]
    const collabMap = {
      '1': { assignee: 'tangwz', effortPoints: 5 },
      '2': { assignee: 'lixq', effortPoints: 3 },
      '3': { assignee: 'lixq', effortPoints: 8, blocker: 'waiting-external' },
    }

    const summary = buildCollabRetroSummary(todos, { collabMap })
    assert.equal(summary.completedCount, 2)
    assert.equal(summary.pendingCount, 1)
    assert.equal(summary.completedPoints, 8)
    assert.equal(summary.pendingPoints, 8)
    assert.equal(summary.topPartner, 'tangwz')
    assert.equal(summary.focusRecommendations.length, 1)
    assert.ok(summary.focusRecommendations[0].includes('1 项受阻或等外部的待办'))

    const emptySummary = buildCollabRetroSummary([])
    assert.equal(emptySummary.topPartner, 'none')
    assert.equal(emptySummary.focusRecommendations.length, 0)
  })
})
