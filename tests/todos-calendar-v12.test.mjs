import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildTodosCalendarMonth,
  computeMonthCarryOverForecast,
  computeQuickReschedulePlan,
} from '../src/lib/todosCalendar.ts'

const NOW_2026_12_13 = new Date(2026, 11, 13, 12, 0, 0).getTime()

function makeTodo(id, content, author, done, createdAt = '2026-12-01T10:00:00Z') {
  return {
    id,
    content,
    author,
    done,
    created_at: createdAt,
  }
}

test('computeQuickReschedulePlan moves pending items to next free day and preserves time', () => {
  const model = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    nowMs: NOW_2026_12_13,
    todos: [
      makeTodo(1, '带时间待办', 'tangwz', false),
      makeTodo(2, '无时间待办', 'lixq', false),
      makeTodo(3, '已完成不顺延', 'tangwz', true),
    ],
    reminders: {
      '1': { dueAt: '2026-12-15T09:30', priority: 'high' },
      '2': { dueAt: '2026-12-15', priority: 'normal' },
      '3': { dueAt: '2026-12-15T14:00', priority: 'normal' },
    },
  })

  const plan = computeQuickReschedulePlan(model, '2026-12-15')
  assert.equal(plan.fromDateKey, '2026-12-15')
  assert.equal(plan.targetDateKey, '2026-12-16')
  assert.equal(plan.movableCount, 2)
  assert.deepEqual(plan.suggestedItemIds, [1, 2])
  assert.equal(plan.suggestedDueAtById[1], '2026-12-16T09:30')
  assert.equal(plan.suggestedDueAtById[2], '2026-12-16T18:00')
  assert.equal(plan.reason, '建议顺延 2 项至 12-16')
})

test('computeQuickReschedulePlan respects onlyOverdue, maxItems, and explicit targetDateKey', () => {
  const model = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    nowMs: NOW_2026_12_13,
    todos: [
      makeTodo(1, '逾期1', 'tangwz', false),
      makeTodo(2, '逾期2', 'lixq', false),
      makeTodo(3, '已完成', 'tangwz', true),
    ],
    reminders: {
      '1': { dueAt: '2026-12-10T08:00', priority: 'high' },
      '2': { dueAt: '2026-12-10T11:00', priority: 'normal' },
      '3': { dueAt: '2026-12-10T12:00', priority: 'normal' },
    },
  })

  const plan = computeQuickReschedulePlan(model, '2026-12-10', '2026-12-18', {
    onlyOverdue: true,
    maxItems: 1,
  })
  assert.equal(plan.targetDateKey, '2026-12-18')
  assert.equal(plan.movableCount, 1)
  assert.deepEqual(plan.suggestedItemIds, [1])
  assert.equal(plan.suggestedDueAtById[1], '2026-12-18T08:00')
})

test('computeQuickReschedulePlan handles missing date and empty pending list', () => {
  const model = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    nowMs: NOW_2026_12_13,
    todos: [makeTodo(1, '已完成', 'tangwz', true)],
    reminders: {
      '1': { dueAt: '2026-12-15T10:00', priority: 'normal' },
    },
  })

  const missing = computeQuickReschedulePlan(model, '2026-10-01')
  assert.equal(missing.movableCount, 0)
  assert.equal(missing.reason, '未找到指定日期')

  const noPending = computeQuickReschedulePlan(model, '2026-12-15')
  assert.equal(noPending.movableCount, 0)
  assert.equal(noPending.reason, '无待改期事项')
})

test('computeMonthCarryOverForecast computes streak, overdue carry-over, upcoming pending, and risk', () => {
  const model = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    nowMs: NOW_2026_12_13,
    todos: [
      makeTodo(1, '完成1', 'tangwz', true),
      makeTodo(2, '完成2', 'lixq', true),
      makeTodo(3, '完成3', 'tangwz', true),
      makeTodo(4, '逾期1', 'tangwz', false),
      makeTodo(5, '逾期2', 'lixq', false),
      makeTodo(6, '逾期3', 'tangwz', false),
      makeTodo(7, '逾期4', 'lixq', false),
      makeTodo(8, '未来待办', 'tangwz', false),
    ],
    reminders: {
      '1': { dueAt: '2026-12-02T10:00', priority: 'normal' },
      '2': { dueAt: '2026-12-03T10:00', priority: 'normal' },
      '3': { dueAt: '2026-12-04T10:00', priority: 'normal' },
      '4': { dueAt: '2026-12-08T10:00', priority: 'high' },
      '5': { dueAt: '2026-12-09T10:00', priority: 'normal' },
      '6': { dueAt: '2026-12-10T10:00', priority: 'normal' },
      '7': { dueAt: '2026-12-11T10:00', priority: 'normal' },
      '8': { dueAt: '2026-12-20T10:00', priority: 'normal' },
    },
  })

  const forecast = computeMonthCarryOverForecast(model, '2026-12-13')
  assert.equal(forecast.activeCompletionStreakDays, 3)
  assert.equal(forecast.overdueCarryOverCount, 4)
  assert.equal(forecast.upcomingPendingCount, 1)
  assert.equal(forecast.projectedMonthCompletionPct, 38)
  assert.equal(forecast.carryOverRisk, 'high')
})

test('computeMonthCarryOverForecast returns low risk when no overdue items exist', () => {
  const model = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    nowMs: NOW_2026_12_13,
    todos: [makeTodo(1, '未来待办', 'tangwz', false)],
    reminders: {
      '1': { dueAt: '2026-12-20T10:00', priority: 'normal' },
    },
  })

  const forecast = computeMonthCarryOverForecast(model, '2026-12-13')
  assert.deepEqual(forecast, {
    overdueCarryOverCount: 0,
    upcomingPendingCount: 1,
    activeCompletionStreakDays: 0,
    projectedMonthCompletionPct: 0,
    carryOverRisk: 'low',
  })
})
