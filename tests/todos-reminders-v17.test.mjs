import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildReminderCenterModel,
  buildTodoReminderV17AuthorDigest,
  detectTodoReminderV17CategoryClusters,
  planTodoReminderV17FocusBatch,
} from '../src/lib/todoReminders.ts'

describe('Todos Reminders v17', () => {
  it('buildTodoReminderV17AuthorDigest groups pending items by author and identifies busiestAuthor', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const emptyModel = buildReminderCenterModel([], {}, now)
    const emptyDigest = buildTodoReminderV17AuthorDigest(emptyModel)
    assert.equal(emptyDigest.totalPending, 0)
    assert.equal(emptyDigest.busiestAuthor, null)
    assert.equal(emptyDigest.authors.length, 0)

    const todos = [
      { id: 1, content: '整理行李', author: 'tangwz', done: false },
      { id: 2, content: '订酒店', author: 'tangwz', done: false },
      { id: 3, content: '买车票', author: 'lixq', done: false },
      { id: 4, content: '已完成事项', author: 'lixq', done: true },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-10T09:00', priority: 'high', snoozeCount: 3 },
      '2': { dueAt: '2026-12-13T10:20', priority: 'medium' },
      '3': { dueAt: '2026-12-14T09:00', priority: 'normal' },
      '4': { dueAt: '2026-12-11T09:00', priority: 'high' },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const digest = buildTodoReminderV17AuthorDigest(model)

    assert.equal(digest.totalPending, 3)
    assert.equal(digest.busiestAuthor, 'tangwz')
    assert.equal(digest.authors.length, 2)
    assert.equal(digest.authors[0].author, 'tangwz')
    assert.equal(digest.authors[0].totalPending, 2)
    assert.equal(digest.authors[0].overdueCount, 1)
    assert.equal(digest.authors[0].dueSoonCount, 1)
    assert.equal(digest.authors[0].highPriorityCount, 1)
    assert.equal(digest.authors[0].criticalCount, 1)
    assert.equal(digest.authors[0].topItemId, 1)
    assert.equal(digest.authors[1].author, 'lixq')
    assert.equal(digest.authors[1].totalPending, 1)
  })

  it('detectTodoReminderV17CategoryClusters groups by category and respects minCount', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const todos = [
      { id: 1, content: '买牛奶', author: 'tangwz', done: false },
      { id: 2, content: '买面包', author: 'lixq', done: false },
      { id: 3, content: '写周报', author: 'tangwz', done: false },
      { id: 4, content: '无分类高优', author: 'lixq', done: false },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-12T10:00', priority: 'high', category: '采购' },
      '2': { dueAt: '2026-12-13T12:00', priority: 'normal', category: '采购' },
      '3': { dueAt: '2026-12-14T10:00', priority: 'medium', category: '工作' },
      '4': { priority: 'high' },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const allClusters = detectTodoReminderV17CategoryClusters(model)
    assert.equal(allClusters.length, 3)
    assert.equal(allClusters[0].category, '采购')
    assert.equal(allClusters[0].count, 2)
    assert.equal(allClusters[0].overdueCount, 1)
    assert.equal(allClusters[0].highPriorityCount, 1)
    assert.deepEqual(allClusters[0].itemIds, [1, 2])

    const minTwo = detectTodoReminderV17CategoryClusters(model, { minCount: 2 })
    assert.equal(minTwo.length, 1)
    assert.equal(minTwo[0].category, '采购')
  })

  it('planTodoReminderV17FocusBatch builds a capped focus plan with estimated minutes', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const emptyModel = buildReminderCenterModel([], {}, now)
    const emptyPlan = planTodoReminderV17FocusBatch(emptyModel)
    assert.equal(emptyPlan.totalEligible, 0)
    assert.equal(emptyPlan.estimatedMinutes, 0)
    assert.equal(emptyPlan.summaryLabel, '暂无待专注事项')

    const todos = [
      { id: 1, content: '高优逾期', author: 'tangwz', done: false },
      { id: 2, content: '中优今日', author: 'lixq', done: false },
      { id: 3, content: '未排期高优', author: 'tangwz', done: false },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-12T09:00', priority: 'high' },
      '2': { dueAt: '2026-12-13T15:00', priority: 'medium' },
      '3': { priority: 'high' },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const scheduledOnly = planTodoReminderV17FocusBatch(model, { maxItems: 5 })
    assert.equal(scheduledOnly.totalEligible, 2)
    assert.equal(scheduledOnly.items.length, 2)
    assert.equal(scheduledOnly.estimatedMinutes, 40)
    assert.equal(scheduledOnly.summaryLabel, '精选 2 项 · 预计 40 分钟')

    const tangwzOnly = planTodoReminderV17FocusBatch(model, {
      includeUnscheduled: true,
      author: 'tangwz',
      maxItems: 1,
    })
    assert.equal(tangwzOnly.totalEligible, 2)
    assert.equal(tangwzOnly.items.length, 1)
    assert.equal(tangwzOnly.items[0].id, 1)
    assert.equal(tangwzOnly.estimatedMinutes, 25)
  })
})
