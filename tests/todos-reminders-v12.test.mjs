import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildReminderCenterModel,
  computeQuietHoursDeferralWindow,
  buildTodoReminderV12UrgencyGroups,
  computeSmartRescheduleWindow,
  formatV12UrgencyDigestText,
} from '../src/lib/todoReminders.ts'

describe('Todos Reminders v12', () => {
  it('computeQuietHoursDeferralWindow defers overnight quiet hours to morning endHour', () => {
    const config = { enabled: true, startHour: 22, endHour: 8 }

    // 23:30 -> 次日 08:00 (8.5 hours = 510 minutes)
    const lateNight = new Date('2026-12-13T23:30:00').getTime()
    const resLate = computeQuietHoursDeferralWindow(lateNight, config)
    assert.equal(resLate.deferred, true)
    assert.equal(resLate.resumeAt, '2026-12-14T08:00')
    assert.equal(resLate.deferredMinutes, 510)

    // 06:15 -> 当日 08:00 (105 minutes)
    const earlyMorning = new Date('2026-12-14T06:15:00').getTime()
    const resEarly = computeQuietHoursDeferralWindow(earlyMorning, config)
    assert.equal(resEarly.deferred, true)
    assert.equal(resEarly.resumeAt, '2026-12-14T08:00')
    assert.equal(resEarly.deferredMinutes, 105)

    // 14:00 -> 不在静默时段
    const afternoon = new Date('2026-12-14T14:00:00').getTime()
    const resDay = computeQuietHoursDeferralWindow(afternoon, config)
    assert.equal(resDay.deferred, false)
    assert.equal(resDay.deferredMinutes, 0)
  })

  it('buildTodoReminderV12UrgencyGroups groups pending items by urgency window', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const todos = [
      { id: 1, content: '已逾期事项', author: 'tangwz', done: false },
      { id: 2, content: '45分钟后到期', author: 'lixq', done: false },
      { id: 3, content: '4小时后到期', author: 'tangwz', done: false },
      { id: 4, content: '今晚到期', author: 'lixq', done: false },
      { id: 5, content: '三天后到期', author: 'tangwz', done: false },
      { id: 6, content: '未排期高优', author: 'lixq', done: false },
      { id: 7, content: '已完成忽略', author: 'tangwz', done: true },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-13T09:00', priority: 'high' },
      '2': { dueAt: '2026-12-13T10:45', priority: 'medium' },
      '3': { dueAt: '2026-12-13T14:00', priority: 'normal' },
      '4': { dueAt: '2026-12-13T21:00', priority: 'normal' },
      '5': { dueAt: '2026-12-16T10:00', priority: 'normal' },
      '6': { priority: 'high' },
      '7': { dueAt: '2026-12-13T08:00', priority: 'high' },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const grouped = buildTodoReminderV12UrgencyGroups(model, now)

    assert.equal(grouped.totalPending, 6)
    assert.equal(grouped.hasImmediate, true)
    assert.deepEqual(grouped.counts, {
      immediate: 2,
      soon: 1,
      today: 1,
      later: 1,
      unscheduled: 1,
    })
  })

  it('computeSmartRescheduleWindow adapts to priority and avoids quiet hours', () => {
    const quiet = { enabled: true, startHour: 22, endHour: 8 }
    const nowLate = new Date('2026-12-13T21:30:00').getTime()

    // 高优 +1h 为 22:30，落入静默时段，应顺延至次日 08:00
    const highSuggestion = computeSmartRescheduleWindow(
      { priority: 'high', snoozeCount: 2 },
      nowLate,
      quiet,
    )
    assert.equal(highSuggestion.deferredByQuietHours, true)
    assert.equal(highSuggestion.dueAt, '2026-12-14T08:00')
    assert.match(highSuggestion.reason, /已避开静默时段/)

    // 普通优先级在白天顺延至明早 09:00，不触发静默顺延
    const nowDay = new Date('2026-12-13T10:00:00').getTime()
    const normalSuggestion = computeSmartRescheduleWindow(
      { priority: 'normal', snoozeCount: 0 },
      nowDay,
      quiet,
    )
    assert.equal(normalSuggestion.deferredByQuietHours, false)
    assert.equal(normalSuggestion.dueAt, '2026-12-14T09:00')
  })

  it('formatV12UrgencyDigestText formats empty and populated digests', () => {
    const now = new Date('2026-12-13T23:00:00').getTime()
    const emptyModel = buildReminderCenterModel([], {}, now)
    const emptyGrouped = buildTodoReminderV12UrgencyGroups(emptyModel, now)
    assert.equal(formatV12UrgencyDigestText(emptyGrouped), '【提醒摘要 v12】当前暂无待办事项')

    const model = buildReminderCenterModel(
      [{ id: 1, content: '测试任务', author: 'tangwz', done: false }],
      { '1': { dueAt: '2026-12-13T23:30', priority: 'high' } },
      now,
    )
    const grouped = buildTodoReminderV12UrgencyGroups(model, now)
    const deferral = computeQuietHoursDeferralWindow(now, { enabled: true, startHour: 22, endHour: 8 })
    const text = formatV12UrgencyDigestText(grouped, deferral)

    assert.match(text, /【提醒摘要 v12】共 1 项待办/)
    assert.match(text, /立即处理 1/)
    assert.match(text, /静默时段顺延：将在 2026-12-14T08:00/)
  })
})
