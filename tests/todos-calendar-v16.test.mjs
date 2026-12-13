import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildTodosCalendarMonth,
  computeMonthPeakDaySummary,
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

test('computeMonthPeakDaySummary handles empty month', () => {
  const nowMs = new Date(2026, 10, 1, 8, 0, 0).getTime()
  const emptyMonth = buildTodosCalendarMonth({
    year: 2026,
    month: 11,
    todos: [],
    reminders: {},
    nowMs,
  })

  assert.deepEqual(computeMonthPeakDaySummary(emptyMonth), {
    peakDateKey: null,
    peakTotalCount: 0,
    peakPendingCount: 0,
    peakDoneCount: 0,
    multiItemDays: 0,
    singleItemDays: 0,
  })
})

test('computeMonthPeakDaySummary identifies peak day and single/multi item days', () => {
  const nowMs = new Date(2026, 10, 1, 8, 0, 0).getTime()
  const month = buildTodosCalendarMonth({
    year: 2026,
    month: 11,
    todos: [
      makeTodo({ id: 1, content: '单日1', done: 0 }),
      makeTodo({ id: 2, content: '峰值1', done: 0 }),
      makeTodo({ id: 3, content: '峰值2', done: 0 }),
      makeTodo({ id: 4, content: '峰值3', done: 1 }),
    ],
    reminders: {
      1: { dueAt: '2026-11-03T09:00', priority: 'normal', notifyMinutesBefore: 15 },
      2: { dueAt: '2026-11-12T09:00', priority: 'high', notifyMinutesBefore: 15 },
      3: { dueAt: '2026-11-12T10:00', priority: 'normal', notifyMinutesBefore: 15 },
      4: { dueAt: '2026-11-12T11:00', priority: 'normal', notifyMinutesBefore: 15 },
    },
    nowMs,
  })

  assert.deepEqual(computeMonthPeakDaySummary(month), {
    peakDateKey: '2026-11-12',
    peakTotalCount: 3,
    peakPendingCount: 2,
    peakDoneCount: 1,
    multiItemDays: 1,
    singleItemDays: 1,
  })
})

test('computeMonthPeakDaySummary breaks ties by higher pendingCount then earlier date', () => {
  const nowMs = new Date(2026, 10, 1, 8, 0, 0).getTime()
  const month = buildTodosCalendarMonth({
    year: 2026,
    month: 11,
    todos: [
      // 2026-11-05: 2 items (0 pending, 2 done)
      makeTodo({ id: 1, content: '已完成1', done: 1 }),
      makeTodo({ id: 2, content: '已完成2', done: 1 }),
      // 2026-11-15: 2 items (2 pending, 0 done) -> should win tie
      makeTodo({ id: 3, content: '待办1', done: 0 }),
      makeTodo({ id: 4, content: '待办2', done: 0 }),
      // 2026-11-20: 2 items (2 pending, 0 done) -> equal pending, later date loses
      makeTodo({ id: 5, content: '待办3', done: 0 }),
      makeTodo({ id: 6, content: '待办4', done: 0 }),
    ],
    reminders: {
      1: { dueAt: '2026-11-05T09:00', priority: 'normal', notifyMinutesBefore: 15 },
      2: { dueAt: '2026-11-05T10:00', priority: 'normal', notifyMinutesBefore: 15 },
      3: { dueAt: '2026-11-15T09:00', priority: 'normal', notifyMinutesBefore: 15 },
      4: { dueAt: '2026-11-15T10:00', priority: 'normal', notifyMinutesBefore: 15 },
      5: { dueAt: '2026-11-20T09:00', priority: 'normal', notifyMinutesBefore: 15 },
      6: { dueAt: '2026-11-20T10:00', priority: 'normal', notifyMinutesBefore: 15 },
    },
    nowMs,
  })

  assert.deepEqual(computeMonthPeakDaySummary(month), {
    peakDateKey: '2026-11-15',
    peakTotalCount: 2,
    peakPendingCount: 2,
    peakDoneCount: 0,
    multiItemDays: 3,
    singleItemDays: 0,
  })
})
