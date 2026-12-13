import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildReminderCenterModel,
  buildTodoReminderV18DailyLoadForecast,
  detectTodoReminderV18StaleItems,
  summarizeTodoReminderV18CoupleBalance,
} from '../src/lib/todoReminders.ts'

describe('Todos Reminders v18', () => {
  it('buildTodoReminderV18DailyLoadForecast buckets scheduled items and identifies peakDateKey', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const emptyModel = buildReminderCenterModel([], {}, now)
    const emptyForecast = buildTodoReminderV18DailyLoadForecast(emptyModel, now, { days: 3 })
    assert.equal(emptyForecast.overdueCount, 0)
    assert.equal(emptyForecast.unscheduledCount, 0)
    assert.equal(emptyForecast.totalInWindow, 0)
    assert.equal(emptyForecast.peakDateKey, null)
    assert.equal(emptyForecast.days.length, 3)
    assert.equal(emptyForecast.days[0].dayLabel, '今天')
    assert.equal(emptyForecast.days[1].dayLabel, '明天')
    assert.equal(emptyForecast.days[2].dayLabel, '12/15')

    const todos = [
      { id: 1, content: '昨日逾期', author: 'tangwz', done: false },
      { id: 2, content: '今天高优', author: 'tangwz', done: false },
      { id: 3, content: '明天普通', author: 'lixq', done: false },
      { id: 4, content: '明天重复', author: 'lixq', done: false },
      { id: 5, content: '未排期高优', author: 'tangwz', done: false },
      { id: 6, content: '窗口外', author: 'lixq', done: false },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-12T09:00', priority: 'high' },
      '2': { dueAt: '2026-12-13T18:00', priority: 'high' },
      '3': { dueAt: '2026-12-14T10:00', priority: 'normal' },
      '4': { dueAt: '2026-12-14T15:00', priority: 'medium', repeat: 'weekly' },
      '5': { priority: 'high' },
      '6': { dueAt: '2026-12-20T10:00', priority: 'normal' },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const forecast = buildTodoReminderV18DailyLoadForecast(model, now, { days: 5 })

    assert.equal(forecast.overdueCount, 1)
    assert.equal(forecast.unscheduledCount, 1)
    assert.equal(forecast.totalInWindow, 3)
    assert.equal(forecast.peakDateKey, '2026-12-14')
    assert.equal(forecast.days[0].totalCount, 1)
    assert.equal(forecast.days[0].highPriorityCount, 1)
    assert.equal(forecast.days[1].totalCount, 2)
    assert.equal(forecast.days[1].recurringCount, 1)
    assert.deepEqual(forecast.days[1].itemIds, [4, 3])
  })

  it('detectTodoReminderV18StaleItems flags chronically snoozed and long-overdue items', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const todos = [
      { id: 1, content: '反复顺延且逾期', author: 'tangwz', done: false },
      { id: 2, content: '仅多次顺延', author: 'lixq', done: false },
      { id: 3, content: '仅逾期超24h', author: 'tangwz', done: false },
      { id: 4, content: '刚逾期2h', author: 'lixq', done: false },
      { id: 5, content: '已完成不计入', author: 'tangwz', done: true },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-11T08:00', priority: 'high', snoozeCount: 3 },
      '2': { dueAt: '2026-12-13T15:00', priority: 'medium', snoozeCount: 2 },
      '3': { dueAt: '2026-12-12T08:00', priority: 'normal', snoozeCount: 0 },
      '4': { dueAt: '2026-12-13T08:00', priority: 'normal', snoozeCount: 1 },
      '5': { dueAt: '2026-12-10T08:00', priority: 'high', snoozeCount: 4 },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const report = detectTodoReminderV18StaleItems(model, now)

    assert.equal(report.totalStale, 3)
    assert.equal(report.items[0].id, 1)
    assert.equal(report.items[0].reason, 'both')
    assert.equal(report.items[1].id, 2)
    assert.equal(report.items[1].reason, 'snoozed')
    assert.equal(report.items[2].id, 3)
    assert.equal(report.items[2].reason, 'overdue')
  })

  it('summarizeTodoReminderV18CoupleBalance compares tangwz and lixq workloads', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const emptyModel = buildReminderCenterModel([], {}, now)
    const emptyBalance = summarizeTodoReminderV18CoupleBalance(emptyModel)
    assert.equal(emptyBalance.heavierAuthor, 'balanced')
    assert.equal(emptyBalance.gapCount, 0)
    assert.equal(emptyBalance.summaryLabel, '双方待办均衡')

    const todos = [
      { id: 1, content: 'T1', author: 'tangwz', done: false },
      { id: 2, content: 'T2', author: 'tangwz', done: false },
      { id: 3, content: 'L1', author: 'lixq', done: false },
      { id: 4, content: 'Other', author: 'guest', done: false },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-12T09:00', priority: 'high' },
      '2': { dueAt: '2026-12-13T12:00', priority: 'normal' },
      '3': { dueAt: '2026-12-14T09:00', priority: 'medium' },
      '4': { dueAt: '2026-12-14T10:00', priority: 'normal' },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const balance = summarizeTodoReminderV18CoupleBalance(model)

    assert.equal(balance.tangwz.pendingCount, 2)
    assert.equal(balance.tangwz.overdueCount, 1)
    assert.equal(balance.tangwz.highPriorityCount, 1)
    assert.equal(balance.lixq.pendingCount, 1)
    assert.equal(balance.otherCount, 1)
    assert.equal(balance.heavierAuthor, 'tangwz')
    assert.equal(balance.gapCount, 1)
    assert.equal(balance.summaryLabel, 'Tangwz 待办多 1 项')
  })
})
