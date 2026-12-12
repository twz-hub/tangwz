import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildReminderCenterModel,
  buildTodoReminderV7DigestGroups,
  deferQuietHoursReminders,
  evaluateSnoozeLimitAlerts,
  formatV7DigestPlainText,
} from '../src/lib/todoReminders.ts'

describe('Todos Reminders v7', () => {
  it('buildTodoReminderV7DigestGroups groups pending items into immediate, today_later, and upcoming_horizon', () => {
    const now = new Date('2026-12-12T10:00:00').getTime()
    const todos = [
      { id: 1, content: '已逾期任务', author: 'tangwz', done: false },
      { id: 2, content: '今日晚些', author: 'lixq', done: false },
      { id: 3, content: '明日计划', author: 'tangwz', done: false },
      { id: 4, content: '已完成忽略', author: 'tangwz', done: true },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-12T08:00', priority: 'high' },
      '2': { dueAt: '2026-12-12T19:00', priority: 'medium' },
      '3': { dueAt: '2026-12-13T10:00', priority: 'normal' },
      '4': { dueAt: '2026-12-12T07:00', priority: 'high' },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const digest = buildTodoReminderV7DigestGroups(model)

    assert.equal(digest.totalPendingScheduled, 3)
    assert.equal(digest.groups.length, 3)
    assert.deepEqual(
      digest.groups.map((g) => [g.key, g.count]),
      [
        ['immediate', 1],
        ['today_later', 1],
        ['upcoming_horizon', 1],
      ],
    )
    assert.equal(digest.groups[0].topPriority, 'high')
    assert.match(digest.headline, /立即处理 1 项 · 今日稍后 1 项 · 近期排期 1 项/)

    const plain = formatV7DigestPlainText(digest)
    assert.match(plain, /【待办分组摘要】/)
    assert.match(plain, /已逾期任务/)
  })

  it('buildTodoReminderV7DigestGroups handles empty schedule gracefully', () => {
    const now = new Date('2026-12-12T10:00:00').getTime()
    const model = buildReminderCenterModel([], {}, now)
    const digest = buildTodoReminderV7DigestGroups(model)

    assert.equal(digest.totalPendingScheduled, 0)
    assert.match(digest.headline, /暂无待处理排期提醒/)
    assert.match(formatV7DigestPlainText(digest), /暂无待处理排期提醒/)
  })

  it('evaluateSnoozeLimitAlerts flags items reaching or exceeding snooze threshold', () => {
    const now = new Date('2026-12-12T10:00:00').getTime()
    const todos = [
      { id: 1, content: '顺延5次', author: 'tangwz', done: false },
      { id: 2, content: '顺延3次', author: 'lixq', done: false },
      { id: 3, content: '顺延2次', author: 'tangwz', done: false },
      { id: 4, content: '已完成顺延4次', author: 'lixq', done: true },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-12T14:00', snoozeCount: 5 },
      '2': { dueAt: '2026-12-12T15:00', snoozeCount: 3 },
      '3': { dueAt: '2026-12-12T16:00', snoozeCount: 2 },
      '4': { dueAt: '2026-12-12T17:00', snoozeCount: 4 },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const alerts = evaluateSnoozeLimitAlerts(model.items, 3)

    assert.equal(alerts.length, 2)
    assert.equal(alerts[0].id, 1)
    assert.equal(alerts[0].exceededBy, 2)
    assert.match(alerts[0].recommendation, /拆分为更小步骤/)
    assert.equal(alerts[1].id, 2)
    assert.equal(alerts[1].exceededBy, 0)
    assert.match(alerts[1].recommendation, /专注时段/)
  })

  it('deferQuietHoursReminders defers non-high-priority items in quiet window with spacing', () => {
    const now = new Date('2026-12-12T20:00:00').getTime()
    const todos = [
      { id: 1, content: '深夜普通1', author: 'tangwz', done: false },
      { id: 2, content: '深夜普通2', author: 'lixq', done: false },
      { id: 3, content: '深夜紧急', author: 'tangwz', done: false },
      { id: 4, content: '白天普通', author: 'lixq', done: false },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-12T23:30', priority: 'normal', notified: true },
      '2': { dueAt: '2026-12-13T01:00', priority: 'medium', notified: true },
      '3': { dueAt: '2026-12-13T00:30', priority: 'high', notified: false },
      '4': { dueAt: '2026-12-13T10:00', priority: 'normal', notified: false },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const quiet = { enabled: true, startHour: 23, endHour: 8 }
    const res = deferQuietHoursReminders(reminders, model.items, quiet, 15, false)

    assert.deepEqual(res.deferredIds, [1, 2])
    assert.equal(res.wakeUpAt, '2026-12-13T08:00')
    assert.equal(res.updatedReminders['1'].dueAt, '2026-12-13T08:00')
    assert.equal(res.updatedReminders['1'].notified, false)
    assert.equal(res.updatedReminders['2'].dueAt, '2026-12-13T08:15')
    assert.equal(res.updatedReminders['3'].dueAt, '2026-12-13T00:30')
    assert.equal(res.updatedReminders['4'].dueAt, '2026-12-13T10:00')
  })

  it('deferQuietHoursReminders is a no-op when quietHours is disabled', () => {
    const now = new Date('2026-12-12T20:00:00').getTime()
    const todos = [{ id: 1, content: '深夜普通', author: 'tangwz', done: false }]
    const reminders = { '1': { dueAt: '2026-12-12T23:30', priority: 'normal' } }
    const model = buildReminderCenterModel(todos, reminders, now)

    const res = deferQuietHoursReminders(reminders, model.items, { enabled: false, startHour: 23, endHour: 8 })
    assert.deepEqual(res.deferredIds, [])
    assert.equal(res.wakeUpAt, null)
    assert.equal(res.updatedReminders['1'].dueAt, '2026-12-12T23:30')
  })
})
