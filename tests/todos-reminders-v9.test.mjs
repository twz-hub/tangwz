import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildReminderCenterModel,
  buildTodoReminderV9BatchPlan,
  evaluateV9NotificationGate,
  formatV9BatchPlanPlainText,
} from '../src/lib/todoReminders.ts'

describe('Todos Reminders v9', () => {
  it('buildTodoReminderV9BatchPlan groups scheduled pending items into time-window batches', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const todos = [
      { id: 1, content: '已逾期事项', author: 'tangwz', done: false },
      { id: 2, content: '一小时内到期', author: 'lixq', done: false },
      { id: 3, content: '今晚处理', author: 'tangwz', done: false },
      { id: 4, content: '明天上午', author: 'lixq', done: false },
      { id: 5, content: '下周排期', author: 'tangwz', done: false },
      { id: 6, content: '已完成忽略', author: 'tangwz', done: true },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-13T08:30', priority: 'high' },
      '2': { dueAt: '2026-12-13T11:00', priority: 'normal' },
      '3': { dueAt: '2026-12-13T19:00', priority: 'medium' },
      '4': { dueAt: '2026-12-14T10:00', priority: 'high' },
      '5': { dueAt: '2026-12-18T10:00', priority: 'normal' },
      '6': { dueAt: '2026-12-13T09:00', priority: 'high' },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const plan = buildTodoReminderV9BatchPlan(model, now)

    assert.equal(plan.totalBatched, 5)
    assert.equal(plan.batches.length, 4)
    assert.equal(plan.batches[0].key, 'immediate')
    assert.equal(plan.batches[0].count, 2)
    assert.equal(plan.batches[0].highPriorityCount, 1)
    assert.equal(plan.batches[1].key, 'todayRest')
    assert.equal(plan.batches[1].count, 1)
    assert.equal(plan.batches[2].key, 'next48h')
    assert.equal(plan.batches[2].count, 1)
    assert.equal(plan.batches[3].key, 'later')
    assert.equal(plan.batches[3].count, 1)
    assert.match(plan.nextActionSummary, /优先「立即处理」2 项（含 1 项紧急）/)

    const plain = formatV9BatchPlanPlainText(plan)
    assert.match(plain, /【分批提醒计划】/)
    assert.match(plain, /立即处理（逾期\/2小时内）：2 项（紧急 1）/)
    assert.match(plain, /今日余下时段：1 项/)
  })

  it('buildTodoReminderV9BatchPlan handles empty schedule gracefully', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const model = buildReminderCenterModel([], {}, now)
    const plan = buildTodoReminderV9BatchPlan(model, now)

    assert.equal(plan.totalBatched, 0)
    assert.deepEqual(plan.batches, [])
    assert.match(plan.headline, /暂无可分批处理的排期提醒/)
    assert.match(formatV9BatchPlanPlainText(plan), /暂无可分批处理的排期提醒/)
  })

  it('evaluateV9NotificationGate respects quiet hours, focus window, and high-priority bypass', () => {
    const nightMs = new Date('2026-12-13T23:30:00').getTime()
    const quietHours = { enabled: true, startHour: 23, endHour: 8 }

    const normalInQuiet = evaluateV9NotificationGate(nightMs, 'normal', { quietHours })
    assert.equal(normalInQuiet.shouldNotifyNow, false)
    assert.equal(normalInQuiet.reason, 'quiet-hours')
    assert.equal(normalInQuiet.holdUntilAt, '2026-12-14T08:00')

    const highBypassQuiet = evaluateV9NotificationGate(nightMs, 'high', {
      quietHours,
      allowHighPriorityInQuiet: true,
    })
    assert.equal(highBypassQuiet.shouldNotifyNow, true)
    assert.equal(highBypassQuiet.reason, 'high-priority-bypass')
    assert.equal(highBypassQuiet.holdUntilMs, null)

    const dayMs = new Date('2026-12-13T14:00:00').getTime()
    const focusUntilMs = new Date('2026-12-13T15:30:00').getTime()
    const focusBlocked = evaluateV9NotificationGate(dayMs, 'medium', {
      quietHours: { enabled: false, startHour: 23, endHour: 8 },
      focusWindow: { active: true, untilMs: focusUntilMs },
    })
    assert.equal(focusBlocked.shouldNotifyNow, false)
    assert.equal(focusBlocked.reason, 'focus-window')
    assert.equal(focusBlocked.holdUntilAt, '2026-12-13T15:30')

    const bothBlocked = evaluateV9NotificationGate(nightMs, 'normal', {
      quietHours,
      focusWindow: { active: true, untilMs: new Date('2026-12-14T09:30:00').getTime() },
    })
    assert.equal(bothBlocked.shouldNotifyNow, false)
    assert.equal(bothBlocked.reason, 'quiet-and-focus')
    assert.equal(bothBlocked.holdUntilAt, '2026-12-14T09:30')
  })
})
