import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildReminderCenterModel,
  evaluateTodoReminderV16QuietHours,
  suggestTodoReminderV16Reschedules,
  scoreTodoReminderV16EscalationPriority,
} from '../src/lib/todoReminders.ts'

describe('Todos Reminders v16', () => {
  it('evaluateTodoReminderV16QuietHours handles overnight, daytime, and disabled ranges', () => {
    const night = new Date('2026-12-13T23:30:00').getTime()
    const nightStatus = evaluateTodoReminderV16QuietHours(night)
    assert.equal(nightStatus.inQuietHours, true)
    assert.equal(nightStatus.nextActiveLabel, '08:00')
    assert.equal(
      nightStatus.nextActiveAtMs,
      new Date('2026-12-14T08:00:00').getTime(),
    )

    const earlyMorning = new Date('2026-12-13T06:15:00').getTime()
    const earlyStatus = evaluateTodoReminderV16QuietHours(earlyMorning)
    assert.equal(earlyStatus.inQuietHours, true)
    assert.equal(
      earlyStatus.nextActiveAtMs,
      new Date('2026-12-13T08:00:00').getTime(),
    )

    const noon = new Date('2026-12-13T12:00:00').getTime()
    const noonStatus = evaluateTodoReminderV16QuietHours(noon)
    assert.equal(noonStatus.inQuietHours, false)
    assert.equal(noonStatus.nextActiveLabel, '立即可达')
    assert.equal(noonStatus.nextActiveAtMs, noon)

    const napTime = new Date('2026-12-13T13:20:00').getTime()
    const napStatus = evaluateTodoReminderV16QuietHours(napTime, {
      startHour: 13,
      endHour: 14,
    })
    assert.equal(napStatus.inQuietHours, true)
    assert.equal(napStatus.nextActiveLabel, '14:00')

    const equalRange = evaluateTodoReminderV16QuietHours(night, {
      startHour: 22,
      endHour: 22,
    })
    assert.equal(equalRange.inQuietHours, false)
  })

  it('suggestTodoReminderV16Reschedules generates quiet-hour-aware suggestions and caps results', () => {
    const now = new Date('2026-12-13T21:45:00').getTime()
    const todos = [
      { id: 1, content: '严重逾期', author: 'tangwz', done: false },
      { id: 2, content: '多次延后', author: 'lixq', done: false },
      { id: 3, content: '正常今日', author: 'tangwz', done: false },
      { id: 4, content: '已完成逾期', author: 'tangwz', done: true },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-10T10:00', priority: 'high', snoozeCount: 1 },
      '2': { dueAt: '2026-12-14T10:00', priority: 'normal', snoozeCount: 3 },
      '3': { dueAt: '2026-12-13T23:00', priority: 'normal', snoozeCount: 0 },
      '4': { dueAt: '2026-12-12T09:00', priority: 'high', snoozeCount: 4 },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const plan = suggestTodoReminderV16Reschedules(model, now, {
      maxSuggestions: 1,
      quietHours: { startHour: 22, endHour: 8 },
    })

    assert.equal(plan.totalCandidates, 2)
    assert.equal(plan.suggestions.length, 1)
    assert.equal(plan.suggestions[0].id, 1)
    assert.equal(plan.suggestions[0].actionLabel, '优先重排')
    assert.equal(plan.suggestions[0].suggestedDueAtIso, '2026-12-14T08:00')
  })

  it('scoreTodoReminderV16EscalationPriority ranks pending items with escalation and snooze weights', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const emptyModel = buildReminderCenterModel([], {}, now)
    const emptyReport = scoreTodoReminderV16EscalationPriority(emptyModel)
    assert.equal(emptyReport.totalPending, 0)
    assert.equal(emptyReport.topItemId, null)
    assert.equal(emptyReport.rankedItems.length, 0)

    const todos = [
      { id: 1, content: '普通待办', author: 'tangwz', done: false },
      { id: 2, content: '严重逾期且延后', author: 'lixq', done: false },
      { id: 3, content: '已完成不计入', author: 'tangwz', done: true },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-13T16:00', priority: 'normal', snoozeCount: 0 },
      '2': { dueAt: '2026-12-12T08:00', priority: 'high', snoozeCount: 3 },
      '3': { dueAt: '2026-12-11T08:00', priority: 'high', snoozeCount: 5 },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const report = scoreTodoReminderV16EscalationPriority(model)

    assert.equal(report.totalPending, 2)
    assert.equal(report.topItemId, 2)
    assert.equal(report.criticalCount, 1)
    assert.equal(report.rankedItems[0].id, 2)
    assert.equal(report.rankedItems[0].rank, 1)
    assert.equal(report.rankedItems[1].id, 1)
    assert.equal(report.rankedItems[1].rank, 2)
    assert.ok(
      report.rankedItems[0].escalationPriorityScore >
        report.rankedItems[1].escalationPriorityScore,
    )
  })
})
