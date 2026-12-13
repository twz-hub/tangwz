import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildTodosCalendarMonth,
  computeMonthDensitySummary,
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

test('computeMonthDensitySummary handles empty month as calm', () => {
  const nowMs = new Date(2026, 10, 1, 8, 0, 0).getTime()
  const emptyMonth = buildTodosCalendarMonth({
    year: 2026,
    month: 11,
    todos: [],
    reminders: {},
    nowMs,
  })

  assert.deepEqual(computeMonthDensitySummary(emptyMonth), {
    totalDaysInMonth: 30,
    activeDays: 0,
    idleDays: 30,
    heavyOrOverloadDays: 0,
    avgItemsPerActiveDay: 0,
    densityTier: 'calm',
  })
})

test('computeMonthDensitySummary distinguishes calm, balanced, and packed months', () => {
  const nowMs = new Date(2026, 10, 1, 8, 0, 0).getTime()

  // Balanced: 1 day with 2 items, avg 2.0, 0 heavy days
  const balancedMonth = buildTodosCalendarMonth({
    year: 2026,
    month: 11,
    todos: [
      makeTodo({ id: 1, content: '事项1', done: 0 }),
      makeTodo({ id: 2, content: '事项2', done: 1 }),
    ],
    reminders: {
      1: { dueAt: '2026-11-05T09:00', priority: 'normal', notifyMinutesBefore: 15 },
      2: { dueAt: '2026-11-05T14:00', priority: 'normal', notifyMinutesBefore: 15 },
    },
    nowMs,
  })
  const balanced = computeMonthDensitySummary(balancedMonth)
  assert.equal(balanced.totalDaysInMonth, 30)
  assert.equal(balanced.activeDays, 1)
  assert.equal(balanced.idleDays, 29)
  assert.equal(balanced.avgItemsPerActiveDay, 2)
  assert.equal(balanced.densityTier, 'balanced')

  // Packed: 4 pending items on a single day -> avg 4.0 >= 3.5 -> packed
  const packedMonth = buildTodosCalendarMonth({
    year: 2026,
    month: 11,
    todos: [
      makeTodo({ id: 11, content: '密集1', done: 0 }),
      makeTodo({ id: 12, content: '密集2', done: 0 }),
      makeTodo({ id: 13, content: '密集3', done: 0 }),
      makeTodo({ id: 14, content: '密集4', done: 0 }),
    ],
    reminders: {
      11: { dueAt: '2026-11-10T09:00', priority: 'high', notifyMinutesBefore: 15 },
      12: { dueAt: '2026-11-10T10:00', priority: 'high', notifyMinutesBefore: 15 },
      13: { dueAt: '2026-11-10T11:00', priority: 'normal', notifyMinutesBefore: 15 },
      14: { dueAt: '2026-11-10T12:00', priority: 'normal', notifyMinutesBefore: 15 },
    },
    nowMs,
  })
  const packed = computeMonthDensitySummary(packedMonth)
  assert.equal(packed.activeDays, 1)
  assert.equal(packed.heavyOrOverloadDays, 1)
  assert.equal(packed.avgItemsPerActiveDay, 4)
  assert.equal(packed.densityTier, 'packed')
})
