import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildTodosCalendarMonth,
  buildTodosCalendarWeek,
  computeQuickDateJumpTargets,
  computeWeekCompletionMomentum,
} from '../src/lib/todosCalendar.ts'

function makeTodo(overrides) {
  return {
    id: 1,
    content: '默认事项',
    author: 'tangwz',
    done: 0,
    created_at: '2026-11-01T08:00:00',
    done_at: null,
    ...overrides,
  }
}

test('computeWeekCompletionMomentum computes completion rate, active days, top day, and ahead momentum', () => {
  const todos = [
    makeTodo({ id: 1, content: '周一已完成1', done: 1 }),
    makeTodo({ id: 2, content: '周一已完成2', done: 1 }),
    makeTodo({ id: 3, content: '周三已完成', done: 1 }),
    makeTodo({ id: 4, content: '周三待办', done: 0 }),
  ]
  const reminders = {
    1: { dueAt: '2026-11-02T09:00', priority: 'normal', notifyMinutesBefore: 15 },
    2: { dueAt: '2026-11-02T14:00', priority: 'high', notifyMinutesBefore: 15 },
    3: { dueAt: '2026-11-04T10:00', priority: 'normal', notifyMinutesBefore: 15 },
    4: { dueAt: '2026-11-04T18:00', priority: 'normal', notifyMinutesBefore: 15 },
  }
  const nowMs = new Date(2026, 10, 2, 8, 0, 0).getTime()
  const month = buildTodosCalendarMonth({
    year: 2026,
    month: 11,
    todos,
    reminders,
    nowMs,
  })
  const week = buildTodosCalendarWeek(month, '2026-11-02')
  const result = computeWeekCompletionMomentum(week)

  assert.equal(result.totalScheduled, 4)
  assert.equal(result.completionPct, 75)
  assert.equal(result.activeDaysCount, 2)
  assert.equal(result.topDayDateKey, '2026-11-02')
  assert.equal(result.momentum, 'ahead')
})

test('computeWeekCompletionMomentum reports behind when overdue items exist and steady when empty', () => {
  const nowMs = new Date(2026, 10, 10, 12, 0, 0).getTime()
  const emptyMonth = buildTodosCalendarMonth({
    year: 2026,
    month: 11,
    todos: [],
    reminders: {},
    nowMs,
  })
  const emptyWeek = buildTodosCalendarWeek(emptyMonth, '2026-11-09')
  const emptyResult = computeWeekCompletionMomentum(emptyWeek)

  assert.equal(emptyResult.totalScheduled, 0)
  assert.equal(emptyResult.completionPct, 0)
  assert.equal(emptyResult.activeDaysCount, 0)
  assert.equal(emptyResult.topDayDateKey, null)
  assert.equal(emptyResult.momentum, 'steady')

  const overdueMonth = buildTodosCalendarMonth({
    year: 2026,
    month: 11,
    todos: [makeTodo({ id: 10, content: '逾期事项', done: 0 })],
    reminders: {
      10: { dueAt: '2026-11-09T09:00', priority: 'high', notifyMinutesBefore: 15 },
    },
    nowMs,
  })
  const overdueWeek = buildTodosCalendarWeek(overdueMonth, '2026-11-09')
  const overdueResult = computeWeekCompletionMomentum(overdueWeek)

  assert.equal(overdueResult.momentum, 'behind')
})

test('computeQuickDateJumpTargets locates today, first overdue, next pending, and next free day', () => {
  const todos = [
    makeTodo({ id: 1, content: '逾期事项', done: 0 }),
    makeTodo({ id: 2, content: '今日待办', done: 0 }),
    makeTodo({ id: 3, content: '未来待办', done: 0 }),
  ]
  const reminders = {
    1: { dueAt: '2026-11-05T10:00', priority: 'high', notifyMinutesBefore: 15 },
    2: { dueAt: '2026-11-10T18:00', priority: 'normal', notifyMinutesBefore: 15 },
    3: { dueAt: '2026-11-12T15:00', priority: 'normal', notifyMinutesBefore: 15 },
  }
  const nowMs = new Date(2026, 10, 10, 12, 0, 0).getTime()
  const month = buildTodosCalendarMonth({
    year: 2026,
    month: 11,
    todos,
    reminders,
    nowMs,
  })

  const targets = computeQuickDateJumpTargets(month, '2026-11-10')
  assert.equal(targets.todayDateKey, '2026-11-10')
  assert.equal(targets.firstOverdueDateKey, '2026-11-05')
  assert.equal(targets.nextPendingDateKey, '2026-11-10')
  assert.equal(targets.nextFreeDateKey, '2026-11-11')
})

test('computeQuickDateJumpTargets handles out-of-month todayKey and no overdue items', () => {
  const todos = [makeTodo({ id: 1, content: '月初待办', done: 0 })]
  const reminders = {
    1: { dueAt: '2026-11-03T10:00', priority: 'normal', notifyMinutesBefore: 15 },
  }
  const nowMs = new Date(2026, 10, 1, 8, 0, 0).getTime()
  const month = buildTodosCalendarMonth({
    year: 2026,
    month: 11,
    todos,
    reminders,
    nowMs,
  })

  const targets = computeQuickDateJumpTargets(month, '')
  assert.equal(targets.todayDateKey, null)
  assert.equal(targets.firstOverdueDateKey, null)
  assert.equal(targets.nextPendingDateKey, '2026-11-03')
  assert.equal(targets.nextFreeDateKey, '2026-11-02')
})
