import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildReminderCenterModel,
  analyzeTodoReminderV15SnoozeHealth,
  buildTodoReminderV15DigestBatches,
  summarizeTodoReminderV15StreakAndEscalation,
  formatV15ReminderDigestText,
} from '../src/lib/todoReminders.ts'

describe('Todos Reminders v15', () => {
  it('analyzeTodoReminderV15SnoozeHealth handles empty and healthy models', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const emptyModel = buildReminderCenterModel([], {}, now)
    const emptyReport = analyzeTodoReminderV15SnoozeHealth(emptyModel)

    assert.equal(emptyReport.totalPending, 0)
    assert.equal(emptyReport.healthScore, 100)
    assert.equal(emptyReport.healthStatus, 'healthy')
    assert.equal(emptyReport.fatiguedItems.length, 0)

    const todos = [
      { id: 1, content: '按时完成', author: 'tangwz', done: false },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-13T14:00', priority: 'normal', snoozeCount: 0 },
    }
    const model = buildReminderCenterModel(todos, reminders, now)
    const report = analyzeTodoReminderV15SnoozeHealth(model)

    assert.equal(report.totalPending, 1)
    assert.equal(report.fatiguedCount, 0)
    assert.equal(report.watchCount, 0)
    assert.equal(report.healthScore, 100)
    assert.equal(report.healthStatus, 'healthy')
  })

  it('analyzeTodoReminderV15SnoozeHealth detects watch and fatigued items and caps output', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const todos = [
      { id: 1, content: '多次延后', author: 'tangwz', done: false },
      { id: 2, content: '逾期且延后', author: 'lixq', done: false },
      { id: 3, content: '轻度延后', author: 'tangwz', done: false },
      { id: 4, content: '已完成忽略', author: 'tangwz', done: true },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-13T16:00', priority: 'high', snoozeCount: 4, snoozedUntil: '2026-12-13T15:00' },
      '2': { dueAt: '2026-12-13T07:00', priority: 'high', snoozeCount: 2 },
      '3': { dueAt: '2026-12-14T10:00', priority: 'normal', snoozeCount: 1 },
      '4': { dueAt: '2026-12-12T10:00', priority: 'high', snoozeCount: 5 },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const report = analyzeTodoReminderV15SnoozeHealth(model, { maxFatiguedItems: 2 })

    assert.equal(report.totalPending, 3)
    assert.equal(report.snoozedCount, 1)
    assert.equal(report.totalSnoozes, 7)
    assert.equal(report.fatiguedCount, 2)
    assert.equal(report.watchCount, 1)
    assert.equal(report.healthStatus, 'critical')
    assert.equal(report.fatiguedItems.length, 2)
    assert.equal(report.fatiguedItems[0].id, 1)
    assert.equal(report.fatiguedItems[0].risk, 'fatigued')
    assert.equal(report.fatiguedItems[1].id, 2)
    assert.equal(report.fatiguedItems[1].risk, 'fatigued')
  })

  it('buildTodoReminderV15DigestBatches groups by bucket, author, and category', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const todos = [
      { id: 1, content: '逾期高优', author: 'tangwz', done: false },
      { id: 2, content: '今日普通', author: 'lixq', done: false },
      { id: 3, content: '今日高优', author: 'tangwz', done: false },
      { id: 4, content: '未排期项', author: 'lixq', done: false },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-13T08:00', priority: 'high', category: '出行' },
      '2': { dueAt: '2026-12-13T18:00', priority: 'normal', category: '生活' },
      '3': { dueAt: '2026-12-13T15:00', priority: 'high', category: '出行' },
      '4': { priority: 'normal' },
    }

    const model = buildReminderCenterModel(todos, reminders, now)

    const bucketBatches = buildTodoReminderV15DigestBatches(model, {
      groupBy: 'bucket',
      maxItemsPerBatch: 1,
      includeUnscheduled: false,
    })
    assert.deepEqual(
      bucketBatches.map((b) => b.key),
      ['overdue', 'today'],
    )
    assert.equal(bucketBatches[1].totalCount, 2)
    assert.equal(bucketBatches[1].highPriorityCount, 1)
    assert.equal(bucketBatches[1].hasMore, true)
    assert.equal(bucketBatches[1].items.length, 1)
    assert.equal(bucketBatches[1].items[0].id, 3)

    const authorBatches = buildTodoReminderV15DigestBatches(model, { groupBy: 'author' })
    assert.equal(authorBatches.length, 2)
    assert.equal(authorBatches[0].totalCount, 2)

    const categoryBatches = buildTodoReminderV15DigestBatches(model, { groupBy: 'category' })
    assert.equal(categoryBatches[0].key, '出行')
    assert.equal(categoryBatches[0].totalCount, 2)
  })

  it('summarizeTodoReminderV15StreakAndEscalation and formatV15ReminderDigestText work together', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const emptyModel = buildReminderCenterModel([], {}, now)
    const emptyHealth = analyzeTodoReminderV15SnoozeHealth(emptyModel)
    assert.equal(formatV15ReminderDigestText(emptyHealth, []), '【提醒摘要 v15】当前暂无待办事项')

    const todos = [
      { id: 1, content: '严重逾期任务', author: 'tangwz', done: false },
      { id: 2, content: '每日打卡', author: 'lixq', done: false },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-11T09:00', priority: 'high', snoozeCount: 3, streakCount: 2 },
      '2': { dueAt: '2026-12-13T20:00', priority: 'normal', repeat: 'daily', streakCount: 7 },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const health = analyzeTodoReminderV15SnoozeHealth(model)
    const batches = buildTodoReminderV15DigestBatches(model)
    const streakSummary = summarizeTodoReminderV15StreakAndEscalation(model)

    assert.equal(streakSummary.activeStreakCount, 2)
    assert.equal(streakSummary.maxStreak, 7)
    assert.equal(streakSummary.totalStreakPoints, 9)
    assert.equal(streakSummary.criticalCount, 1)

    const digest = formatV15ReminderDigestText(health, batches, streakSummary)
    assert.match(digest, /【提醒摘要 v15】/)
    assert.match(digest, /分组概览：/)
    assert.match(digest, /严重逾期 1 项，最长连击 7 次/)
  })
})
