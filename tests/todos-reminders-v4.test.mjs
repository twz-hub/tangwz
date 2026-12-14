import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildReminderCenterModel,
  buildReminderDailyDigest,
  rescheduleOverdueWithSpacing,
  shouldTriggerReminderNotification,
} from '../src/lib/todoReminders.ts'

describe('Todos Reminders v4', () => {
  it('buildReminderDailyDigest summarizes counts and top action items', () => {
    const now = new Date('2026-12-12T10:00:00').getTime()
    const todos = [
      { id: 1, content: '交水电费', author: 'tangwz', done: false },
      { id: 2, content: '买礼物', author: 'lixq', done: false },
      { id: 3, content: '已完成事项', author: 'tangwz', done: true },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-12T08:00', priority: 'high' },
      '2': { dueAt: '2026-12-12T10:30', priority: 'medium' },
      '3': { dueAt: '2026-12-12T07:00', priority: 'high' },
    }
    const model = buildReminderCenterModel(todos, reminders, now)
    const digest = buildReminderDailyDigest(model)

    assert.equal(digest.overdueCount, 1)
    assert.equal(digest.todayCount, 1)
    assert.equal(digest.highPriorityCount, 1)
    assert.equal(digest.topActionItems.length, 2)
    assert.equal(digest.topActionItems[0].id, 1)
    assert.match(digest.digestText, /逾期 1 项/)
    assert.match(digest.digestText, /今日 1 项/)
  })

  it('rescheduleOverdueWithSpacing spreads items 30m apart and respects quiet hours', () => {
    const now = new Date('2026-12-12T23:10:00').getTime()
    const reminders = {
      '10': { dueAt: '2026-12-12T18:00', snoozeCount: 0 },
      '11': { dueAt: '2026-12-12T19:00', snoozeCount: 1 },
    }
    const quietHours = { enabled: true, startHour: 23, endHour: 8 }
    const updated = rescheduleOverdueWithSpacing(reminders, [10, 11], now, 30, quietHours)

    assert.equal(updated['10'].dueAt, '2026-12-13T08:00')
    assert.equal(updated['10'].snoozeCount, 1)
    assert.equal(updated['11'].dueAt, '2026-12-13T08:30')
    assert.equal(updated['11'].snoozeCount, 2)
  })

  it('shouldTriggerReminderNotification respects quiet hours and high priority bypass', () => {
    const now = new Date('2026-12-12T23:30:00').getTime()
    const dueMs = new Date('2026-12-12T23:30:00').getTime()
    const quietHours = { enabled: true, startHour: 23, endHour: 8 }

    const normalDecision = shouldTriggerReminderNotification(
      { done: false, dueMs, leadMinutes: 0, priority: 'normal', escalationTier: 'none' },
      false,
      now,
      quietHours,
      true,
    )
    assert.equal(normalDecision.shouldNotify, false)
    assert.equal(normalDecision.reason, 'quiet_suppressed')

    const highDecision = shouldTriggerReminderNotification(
      { done: false, dueMs, leadMinutes: 0, priority: 'high', escalationTier: 'none' },
      false,
      now,
      quietHours,
      true,
    )
    assert.equal(highDecision.shouldNotify, true)
    assert.equal(highDecision.reason, 'due')

    const leadDecision = shouldTriggerReminderNotification(
      { done: false, dueMs: dueMs + 10 * 60_000, leadMinutes: 15, priority: 'normal', escalationTier: 'none' },
      false,
      now,
      { enabled: false, startHour: 23, endHour: 8 },
    )
    assert.equal(leadDecision.shouldNotify, true)
    assert.equal(leadDecision.reason, 'lead')
  })
})
