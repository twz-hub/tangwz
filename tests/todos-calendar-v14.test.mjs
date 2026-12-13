import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildTodosCalendarMonth,
  computeMonthPriorityAndWeekendSplit,
  computeSelectedDayFocusBrief,
  getDayAgenda,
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

test('computeSelectedDayFocusBrief handles null, clear, done, overdue, busy, and normal states', () => {
  assert.deepEqual(computeSelectedDayFocusBrief(null), {
    dateKey: null,
    totalCount: 0,
    pendingCount: 0,
    doneCount: 0,
    overdueCount: 0,
    highPriorityPendingCount: 0,
    completionPct: 0,
    focusLabel: 'clear',
  })

  const todos = [
    makeTodo({ id: 1, content: '全部完成1', done: 1 }),
    makeTodo({ id: 2, content: '逾期高优', done: 0 }),
    makeTodo({ id: 3, content: '高优1', done: 0 }),
    makeTodo({ id: 4, content: '高优2', done: 0 }),
    makeTodo({ id: 5, content: '普通待办', done: 0 }),
  ]
  const reminders = {
    1: { dueAt: '2026-11-02T09:00', priority: 'normal', notifyMinutesBefore: 15 },
    2: { dueAt: '2026-11-03T09:00', priority: 'high', notifyMinutesBefore: 15 },
    3: { dueAt: '2026-11-05T10:00', priority: 'high', notifyMinutesBefore: 15 },
    4: { dueAt: '2026-11-05T14:00', priority: 'high', notifyMinutesBefore: 15 },
    5: { dueAt: '2026-11-06T11:00', priority: 'normal', notifyMinutesBefore: 15 },
  }
  const nowMs = new Date(2026, 10, 4, 12, 0, 0).getTime()
  const month = buildTodosCalendarMonth({
    year: 2026,
    month: 11,
    todos,
    reminders,
    nowMs,
  })

  const clearDay = computeSelectedDayFocusBrief(getDayAgenda(month, '2026-11-01'))
  assert.equal(clearDay.focusLabel, 'clear')
  assert.equal(clearDay.totalCount, 0)

  const doneDay = computeSelectedDayFocusBrief(getDayAgenda(month, '2026-11-02'))
  assert.equal(doneDay.focusLabel, 'done')
  assert.equal(doneDay.completionPct, 100)

  const overdueDay = computeSelectedDayFocusBrief(getDayAgenda(month, '2026-11-03'))
  assert.equal(overdueDay.focusLabel, 'overdue')
  assert.equal(overdueDay.overdueCount, 1)
  assert.equal(overdueDay.highPriorityPendingCount, 1)

  const busyDay = computeSelectedDayFocusBrief(getDayAgenda(month, '2026-11-05'))
  assert.equal(busyDay.focusLabel, 'busy')
  assert.equal(busyDay.highPriorityPendingCount, 2)

  const normalDay = computeSelectedDayFocusBrief(getDayAgenda(month, '2026-11-06'))
  assert.equal(normalDay.focusLabel, 'normal')
  assert.equal(normalDay.completionPct, 0)
})

test('computeMonthPriorityAndWeekendSplit counts high-priority pending and weekend share', () => {
  const todos = [
    makeTodo({ id: 1, content: '周一高优', done: 0 }),
    makeTodo({ id: 2, content: '周三普通', done: 0 }),
    makeTodo({ id: 3, content: '周六高优', done: 0 }),
    makeTodo({ id: 4, content: '周日已完成高优', done: 1 }),
  ]
  const reminders = {
    1: { dueAt: '2026-11-02T09:00', priority: 'high', notifyMinutesBefore: 15 },
    2: { dueAt: '2026-11-04T09:00', priority: 'normal', notifyMinutesBefore: 15 },
    3: { dueAt: '2026-11-07T10:00', priority: 'high', notifyMinutesBefore: 15 },
    4: { dueAt: '2026-11-08T10:00', priority: 'high', notifyMinutesBefore: 15 },
  }
  const nowMs = new Date(2026, 10, 1, 8, 0, 0).getTime()
  const month = buildTodosCalendarMonth({
    year: 2026,
    month: 11,
    todos,
    reminders,
    nowMs,
  })

  const split = computeMonthPriorityAndWeekendSplit(month)
  assert.equal(split.highPriorityPendingInMonth, 2)
  assert.equal(split.weekdayPendingCount, 2)
  assert.equal(split.weekendPendingCount, 1)
  assert.equal(split.weekendSharePct, 33)

  const emptyMonth = buildTodosCalendarMonth({
    year: 2026,
    month: 11,
    todos: [],
    reminders: {},
    nowMs,
  })
  assert.deepEqual(computeMonthPriorityAndWeekendSplit(emptyMonth), {
    highPriorityPendingInMonth: 0,
    weekdayPendingCount: 0,
    weekendPendingCount: 0,
    weekendSharePct: 0,
  })
})
