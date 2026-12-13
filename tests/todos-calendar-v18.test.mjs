import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildTodosCalendarMonth,
  computeMonthPendingPrioritySummary,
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

test('computeMonthPendingPrioritySummary handles empty month', () => {
  const nowMs = new Date(2026, 10, 1, 8, 0, 0).getTime()
  const emptyMonth = buildTodosCalendarMonth({
    year: 2026,
    month: 11,
    todos: [],
    reminders: {},
    nowMs,
  })

  assert.deepEqual(computeMonthPendingPrioritySummary(emptyMonth), {
    totalPendingCount: 0,
    highPendingCount: 0,
    normalPendingCount: 0,
    lowPendingCount: 0,
    overduePendingCount: 0,
    highPriorityDaysCount: 0,
    highPrioritySharePct: 0,
  })
})

test('computeMonthPendingPrioritySummary counts pending priorities, overdue items, and high-priority days', () => {
  const nowMs = new Date(2026, 10, 10, 12, 0, 0).getTime()
  const month = buildTodosCalendarMonth({
    year: 2026,
    month: 11,
    todos: [
      makeTodo({ id: 1, content: '逾期高优', done: 0 }),
      makeTodo({ id: 2, content: '同日高优', done: 0 }),
      makeTodo({ id: 3, content: '普通待办', done: 0 }),
      makeTodo({ id: 4, content: '低优待办', done: 0 }),
      makeTodo({ id: 5, content: '已完成高优', done: 1 }),
    ],
    reminders: {
      1: { dueAt: '2026-11-05T09:00', priority: 'high', notifyMinutesBefore: 15 },
      2: { dueAt: '2026-11-05T14:00', priority: 'high', notifyMinutesBefore: 15 },
      3: { dueAt: '2026-11-12T09:00', priority: 'normal', notifyMinutesBefore: 15 },
      4: { dueAt: '2026-11-18T09:00', priority: 'low', notifyMinutesBefore: 15 },
      5: { dueAt: '2026-11-20T09:00', priority: 'high', notifyMinutesBefore: 15 },
    },
    nowMs,
  })

  assert.deepEqual(computeMonthPendingPrioritySummary(month), {
    totalPendingCount: 4,
    highPendingCount: 2,
    normalPendingCount: 2,
    lowPendingCount: 0,
    overduePendingCount: 2,
    highPriorityDaysCount: 1,
    highPrioritySharePct: 50,
  })
})

test('computeMonthPendingPrioritySummary ignores out-of-month padding cells and done-only months', () => {
  const nowMs = new Date(2026, 10, 1, 8, 0, 0).getTime()
  const month = buildTodosCalendarMonth({
    year: 2026,
    month: 11,
    todos: [
      makeTodo({ id: 1, content: '十月末高优', done: 0 }),
      makeTodo({ id: 2, content: '十一月已完成', done: 1 }),
    ],
    reminders: {
      1: { dueAt: '2026-10-31T09:00', priority: 'high', notifyMinutesBefore: 15 },
      2: { dueAt: '2026-11-01T09:00', priority: 'high', notifyMinutesBefore: 15 },
    },
    nowMs,
  })

  assert.deepEqual(computeMonthPendingPrioritySummary(month), {
    totalPendingCount: 0,
    highPendingCount: 0,
    normalPendingCount: 0,
    lowPendingCount: 0,
    overduePendingCount: 0,
    highPriorityDaysCount: 0,
    highPrioritySharePct: 0,
  })
})
