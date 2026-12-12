import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildReminderCenterModel,
  buildTodoReminderV8OwnerDigest,
  computeNextActiveWindowStatus,
  formatV8OwnerDigestPlainText,
} from '../src/lib/todoReminders.ts'

describe('Todos Reminders v8', () => {
  it('computeNextActiveWindowStatus reports active state when quiet hours are disabled or outside window', () => {
    const dayMs = new Date('2026-12-12T14:00:00').getTime()
    const disabled = computeNextActiveWindowStatus(dayMs, {
      enabled: false,
      startHour: 23,
      endHour: 8,
    })
    assert.equal(disabled.isQuietNow, false)
    assert.equal(disabled.nextActiveAt, null)
    assert.equal(disabled.remainingQuietMinutes, 0)
    assert.equal(disabled.label, '当前可正常提醒')

    const activeDay = computeNextActiveWindowStatus(dayMs, {
      enabled: true,
      startHour: 23,
      endHour: 8,
    })
    assert.equal(activeDay.isQuietNow, false)
    assert.equal(activeDay.nextActiveAt, null)
    assert.equal(activeDay.remainingQuietMinutes, 0)
  })

  it('computeNextActiveWindowStatus computes next active window across midnight and before wake hour', () => {
    const lateNightMs = new Date('2026-12-12T23:30:00').getTime()
    const lateStatus = computeNextActiveWindowStatus(lateNightMs, {
      enabled: true,
      startHour: 23,
      endHour: 8,
    })
    assert.equal(lateStatus.isQuietNow, true)
    assert.equal(lateStatus.nextActiveAt, '2026-12-13T08:00')
    assert.equal(lateStatus.remainingQuietMinutes, 510)
    assert.match(lateStatus.label, /免打扰中 · 08:00 恢复/)

    const earlyMorningMs = new Date('2026-12-13T06:45:00').getTime()
    const earlyStatus = computeNextActiveWindowStatus(earlyMorningMs, {
      enabled: true,
      startHour: 23,
      endHour: 8,
    })
    assert.equal(earlyStatus.isQuietNow, true)
    assert.equal(earlyStatus.nextActiveAt, '2026-12-13T08:00')
    assert.equal(earlyStatus.remainingQuietMinutes, 75)
  })

  it('buildTodoReminderV8OwnerDigest groups pending scheduled items by owner and sorts by urgency/overdue', () => {
    const now = new Date('2026-12-12T10:00:00').getTime()
    const todos = [
      { id: 1, content: '逾期高优', author: 'lixq', done: false },
      { id: 2, content: '今日普通', author: 'tangwz', done: false },
      { id: 3, content: '明日高优', author: 'tangwz', done: false },
      { id: 4, content: '已完成忽略', author: 'lixq', done: true },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-12T08:00', priority: 'high' },
      '2': { dueAt: '2026-12-12T16:00', priority: 'normal' },
      '3': { dueAt: '2026-12-13T09:00', priority: 'high' },
      '4': { dueAt: '2026-12-12T07:00', priority: 'high' },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const digest = buildTodoReminderV8OwnerDigest(model)

    assert.equal(digest.totalPendingScheduled, 3)
    assert.equal(digest.owners.length, 2)
    assert.equal(digest.owners[0].author, 'lixq')
    assert.equal(digest.owners[0].overdueCount, 1)
    assert.equal(digest.owners[0].highPriorityCount, 1)
    assert.equal(digest.owners[0].nextDueAt, '2026-12-12T08:00')
    assert.equal(digest.owners[1].author, 'tangwz')
    assert.equal(digest.owners[1].totalCount, 2)
    assert.equal(digest.owners[1].nextDueAt, '2026-12-12T16:00')

    const plain = formatV8OwnerDigestPlainText(digest)
    assert.match(plain, /【按归属待办摘要】/)
    assert.match(plain, /lixq 1 项 · 逾期 1 · 紧急 1/)
    assert.match(plain, /tangwz 2 项 · 紧急 1/)
  })

  it('buildTodoReminderV8OwnerDigest handles empty schedule gracefully', () => {
    const now = new Date('2026-12-12T10:00:00').getTime()
    const model = buildReminderCenterModel([], {}, now)
    const digest = buildTodoReminderV8OwnerDigest(model)

    assert.equal(digest.totalPendingScheduled, 0)
    assert.deepEqual(digest.owners, [])
    assert.match(digest.headline, /暂无待处理排期提醒/)
    assert.match(formatV8OwnerDigestPlainText(digest), /暂无待处理排期提醒/)
  })
})
