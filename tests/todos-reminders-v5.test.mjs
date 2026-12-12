import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildReminderCenterModel,
  buildTodoReminderV5Digest,
  deferRemindersForFocusWindow,
  evaluateReminderEscalation,
} from '../src/lib/todoReminders.ts'

describe('Todos Reminders v5', () => {
  it('buildTodoReminderV5Digest summarizes escalations and quiet-hours deferral', () => {
    const now = new Date('2026-12-12T23:30:00').getTime()
    const todos = [
      { id: 1, content: '紧急逾期事项', author: 'tangwz', done: false },
      { id: 2, content: '普通逾期事项', author: 'lixq', done: false },
      { id: 3, content: '已完成事项', author: 'tangwz', done: true },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-10T08:00', priority: 'high', snoozeCount: 3 },
      '2': { dueAt: '2026-12-12T20:00', priority: 'normal', snoozeCount: 0 },
      '3': { dueAt: '2026-12-12T07:00', priority: 'high' },
    }
    const model = buildReminderCenterModel(todos, reminders, now)
    const quietHours = { enabled: true, startHour: 23, endHour: 8 }
    const digest = buildTodoReminderV5Digest(model, now, quietHours)

    assert.equal(digest.overdueCount, 2)
    assert.equal(digest.quietActive, true)
    assert.equal(digest.deferredCount, 1)
    assert.equal(digest.escalationCounts.critical, 1)
    assert.equal(digest.escalationCounts.total, 2)
    assert.equal(digest.topEscalated?.id, 1)
    assert.match(digest.digestText, /L3升级 1/)
    assert.match(digest.digestText, /免打扰延后 1 项/)
  })

  it('buildTodoReminderV5Digest handles empty model cleanly', () => {
    const now = new Date('2026-12-12T10:00:00').getTime()
    const model = buildReminderCenterModel([], {}, now)
    const digest = buildTodoReminderV5Digest(model, now, { enabled: false, startHour: 23, endHour: 8 })

    assert.equal(digest.overdueCount, 0)
    assert.equal(digest.quietActive, false)
    assert.equal(digest.deferredCount, 0)
    assert.equal(digest.escalationCounts.total, 0)
    assert.equal(digest.topEscalated, null)
    assert.match(digest.digestText, /暂无待处理排期提醒/)
  })

  it('evaluateReminderEscalation computes tier, overdueHours, and quiet-hours deferral', () => {
    const now = new Date('2026-12-12T23:20:00').getTime()
    const quietHours = { enabled: true, startHour: 23, endHour: 8 }

    const normalOverdue = evaluateReminderEscalation(
      {
        done: false,
        dueMs: now - 2 * 3_600_000,
        priority: 'normal',
        snoozeCount: 0,
        escalationTier: 'gentle',
      },
      now,
      quietHours,
    )
    assert.equal(normalOverdue.tier, 'gentle')
    assert.equal(normalOverdue.overdueHours, 2)
    assert.equal(normalOverdue.shouldDeferInQuietHours, true)
    assert.equal(normalOverdue.actionLabel, '顺延/安排')

    const criticalOverdue = evaluateReminderEscalation(
      {
        done: false,
        dueMs: now - 48 * 3_600_000,
        priority: 'high',
        snoozeCount: 2,
        escalationTier: 'critical',
      },
      now,
      quietHours,
    )
    assert.equal(criticalOverdue.tier, 'critical')
    assert.equal(criticalOverdue.shouldDeferInQuietHours, false)
    assert.equal(criticalOverdue.actionLabel, '立即处理')

    const futureItem = evaluateReminderEscalation(
      {
        done: false,
        dueMs: now + 3_600_000,
        priority: 'normal',
        snoozeCount: 0,
        escalationTier: 'none',
      },
      now,
      quietHours,
    )
    assert.equal(futureItem.tier, 'none')
    assert.equal(futureItem.overdueHours, 0)
    assert.equal(futureItem.shouldDeferInQuietHours, false)
    assert.equal(futureItem.actionLabel, '按计划')
  })

  it('deferRemindersForFocusWindow spaces items from focusEndMs and clamps min spacing', () => {
    const focusEndMs = new Date('2026-12-12T15:00:45').getTime()
    const reminders = {
      '10': { dueAt: '2026-12-12T14:00', snoozeCount: 0, notified: true },
      '11': { dueAt: '2026-12-12T14:15', snoozeCount: 2, snoozedUntil: '2026-12-12T14:30' },
    }

    const updated = deferRemindersForFocusWindow(reminders, [10, 999, 11], focusEndMs, 2)
    assert.equal(updated['10'].dueAt, '2026-12-12T15:00')
    assert.equal(updated['10'].snoozeCount, 1)
    assert.equal(updated['10'].notified, false)
    assert.equal(updated['11'].dueAt, '2026-12-12T15:05')
    assert.equal(updated['11'].snoozeCount, 3)
    assert.equal(updated['11'].snoozedUntil, undefined)
    assert.equal(updated['999'], undefined)
  })
})
