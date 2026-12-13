import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildTodosCalendarMonth,
  computeMonthCompletionStreakSummary,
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

test('computeMonthCompletionStreakSummary handles empty month', () => {
  const nowMs = new Date(2026, 10, 1, 8, 0, 0).getTime()
  const emptyMonth = buildTodosCalendarMonth({
    year: 2026,
    month: 11,
    todos: [],
    reminders: {},
    nowMs,
  })

  assert.deepEqual(computeMonthCompletionStreakSummary(emptyMonth), {
    longestDoneStreak: 0,
    doneDaysCount: 0,
    zeroDonePendingDaysCount: 0,
    bestStreakRange: null,
  })
})

test('computeMonthCompletionStreakSummary computes longest streak, done days, and pending-only days', () => {
  const nowMs = new Date(2026, 10, 1, 8, 0, 0).getTime()
  const month = buildTodosCalendarMonth({
    year: 2026,
    month: 11,
    todos: [
      makeTodo({ id: 1, content: '连击1', done: 1 }),
      makeTodo({ id: 2, content: '连击2', done: 1 }),
      makeTodo({ id: 3, content: '连击3', done: 1 }),
      makeTodo({ id: 4, content: '未完成1', done: 0 }),
      makeTodo({ id: 5, content: '单日完成', done: 1 }),
    ],
    reminders: {
      1: { dueAt: '2026-11-04T09:00', priority: 'normal', notifyMinutesBefore: 15 },
      2: { dueAt: '2026-11-05T09:00', priority: 'normal', notifyMinutesBefore: 15 },
      3: { dueAt: '2026-11-06T09:00', priority: 'normal', notifyMinutesBefore: 15 },
      4: { dueAt: '2026-11-10T09:00', priority: 'high', notifyMinutesBefore: 15 },
      5: { dueAt: '2026-11-15T09:00', priority: 'normal', notifyMinutesBefore: 15 },
    },
    nowMs,
  })

  assert.deepEqual(computeMonthCompletionStreakSummary(month), {
    longestDoneStreak: 3,
    doneDaysCount: 4,
    zeroDonePendingDaysCount: 1,
    bestStreakRange: {
      startDateKey: '2026-11-04',
      endDateKey: '2026-11-06',
    },
  })
})

test('computeMonthCompletionStreakSummary keeps earlier range on equal-length streak tie', () => {
  const nowMs = new Date(2026, 10, 1, 8, 0, 0).getTime()
  const month = buildTodosCalendarMonth({
    year: 2026,
    month: 11,
    todos: [
      makeTodo({ id: 1, content: '早连1', done: 1 }),
      makeTodo({ id: 2, content: '早连2', done: 1 }),
      makeTodo({ id: 3, content: '晚连1', done: 1 }),
      makeTodo({ id: 4, content: '晚连2', done: 1 }),
    ],
    reminders: {
      1: { dueAt: '2026-11-02T09:00', priority: 'normal', notifyMinutesBefore: 15 },
      2: { dueAt: '2026-11-03T09:00', priority: 'normal', notifyMinutesBefore: 15 },
      3: { dueAt: '2026-11-20T09:00', priority: 'normal', notifyMinutesBefore: 15 },
      4: { dueAt: '2026-11-21T09:00', priority: 'normal', notifyMinutesBefore: 15 },
    },
    nowMs,
  })

  assert.deepEqual(computeMonthCompletionStreakSummary(month), {
    longestDoneStreak: 2,
    doneDaysCount: 4,
    zeroDonePendingDaysCount: 0,
    bestStreakRange: {
      startDateKey: '2026-11-02',
      endDateKey: '2026-11-03',
    },
  })
})

test('computeMonthCompletionStreakSummary ignores out-of-month grid padding cells', () => {
  const nowMs = new Date(2026, 10, 1, 8, 0, 0).getTime()
  const month = buildTodosCalendarMonth({
    year: 2026,
    month: 11,
    todos: [
      makeTodo({ id: 1, content: '十月末', done: 1 }),
      makeTodo({ id: 2, content: '十一月初', done: 1 }),
    ],
    reminders: {
      1: { dueAt: '2026-10-31T09:00', priority: 'normal', notifyMinutesBefore: 15 },
      2: { dueAt: '2026-11-01T09:00', priority: 'normal', notifyMinutesBefore: 15 },
    },
    nowMs,
  })

  assert.deepEqual(computeMonthCompletionStreakSummary(month), {
    longestDoneStreak: 1,
    doneDaysCount: 1,
    zeroDonePendingDaysCount: 0,
    bestStreakRange: {
      startDateKey: '2026-11-01',
      endDateKey: '2026-11-01',
    },
  })
})
