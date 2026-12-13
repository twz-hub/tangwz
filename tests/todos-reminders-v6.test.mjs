import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildFocusWindowPlan,
  buildReminderCenterModel,
  buildTodoReminderV6Health,
  resolveScheduleConflictsWithSpacing,
} from '../src/lib/todoReminders.ts'

describe('Todos Reminders v6', () => {
  it('buildTodoReminderV6Health scores healthy schedule with streaks and categories', () => {
    const now = new Date('2026-12-12T10:00:00').getTime()
    const todos = [
      { id: 1, content: '晨跑', author: 'tangwz', done: false },
      { id: 2, content: '买菜', author: 'lixq', done: false },
      { id: 3, content: '已完成', author: 'tangwz', done: true },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-12T18:00', priority: 'normal', category: '日常', streakCount: 3 },
      '2': { dueAt: '2026-12-13T10:00', priority: 'normal', category: '购物' },
      '3': { dueAt: '2026-12-12T08:00', category: '日常' },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const health = buildTodoReminderV6Health(model, now, 30)

    assert.equal(health.score, 100)
    assert.equal(health.grade, 'excellent')
    assert.equal(health.gradeLabel, '从容有序')
    assert.equal(health.conflictCount, 0)
    assert.equal(health.recurringStreakTotal, 3)
    assert.deepEqual(health.categoryBreakdown, [
      { category: '日常', count: 1 },
      { category: '购物', count: 1 },
    ])
    assert.match(health.headline, /健康度 100/)
  })

  it('buildTodoReminderV6Health penalizes overdue, critical escalations, and conflicts', () => {
    const now = new Date('2026-12-12T18:00:00').getTime()
    const todos = [
      { id: 1, content: '严重逾期', author: 'tangwz', done: false },
      { id: 2, content: '撞车A', author: 'lixq', done: false },
      { id: 3, content: '撞车B', author: 'tangwz', done: false },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-10T08:00', priority: 'high', snoozeCount: 3 },
      '2': { dueAt: '2026-12-12T19:00', priority: 'medium' },
      '3': { dueAt: '2026-12-12T19:10', priority: 'normal' },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const health = buildTodoReminderV6Health(model, now, 30)

    assert.equal(health.conflictCount, 1)
    assert.ok(health.score < 90)
    assert.match(health.headline, /时段冲突 1 处/)
  })

  it('buildFocusWindowPlan selects top urgent items and defers the rest', () => {
    const now = new Date('2026-12-12T14:00:00').getTime()
    const todos = [
      { id: 1, content: '普通未来', author: 'tangwz', done: false },
      { id: 2, content: '紧急逾期', author: 'lixq', done: false },
      { id: 3, content: '今日重要', author: 'tangwz', done: false },
      { id: 4, content: '另一普通', author: 'lixq', done: false },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-13T10:00', priority: 'normal' },
      '2': { dueAt: '2026-12-12T12:00', priority: 'high' },
      '3': { dueAt: '2026-12-12T16:00', priority: 'medium' },
      '4': { dueAt: '2026-12-14T10:00', priority: 'normal' },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const plan = buildFocusWindowPlan(model, now, 60, 2)

    assert.equal(plan.durationMinutes, 60)
    assert.equal(plan.focusEndMs, now + 60 * 60_000)
    assert.deepEqual(plan.selectedIds, [2, 3])
    assert.deepEqual(plan.deferredIds, [1, 4])
    assert.match(plan.summaryText, /专注 60 分钟：锁定 2 项，顺延 2 项至 15:00 后/)
  })

  it('buildFocusWindowPlan handles empty scheduled items gracefully', () => {
    const now = new Date('2026-12-12T14:00:00').getTime()
    const model = buildReminderCenterModel([], {}, now)
    const plan = buildFocusWindowPlan(model, now, 5, 3)

    assert.equal(plan.durationMinutes, 15)
    assert.deepEqual(plan.selectedIds, [])
    assert.deepEqual(plan.deferredIds, [])
    assert.match(plan.summaryText, /暂无可纳入专注窗口/)
  })

  it('resolveScheduleConflictsWithSpacing shifts lower-urgency conflicting item forward', () => {
    const now = new Date('2026-12-12T10:00:00').getTime()
    const todos = [
      { id: 1, content: '高优会议', author: 'tangwz', done: false },
      { id: 2, content: '普通电话', author: 'lixq', done: false },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-12T15:00', priority: 'high', notified: true },
      '2': { dueAt: '2026-12-12T15:10', priority: 'normal', notified: true },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const updated = resolveScheduleConflictsWithSpacing(reminders, model.items, now, 30)

    assert.equal(updated['1'].dueAt, '2026-12-12T15:00')
    assert.equal(updated['2'].dueAt, '2026-12-12T15:40')
    assert.equal(updated['2'].notified, false)
  })
})
