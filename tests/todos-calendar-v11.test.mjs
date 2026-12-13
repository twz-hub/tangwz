import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildTodosCalendarMonth,
  computeMonthlyWorkloadBalance,
  computeOverdueClusterSummary,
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

test('computeOverdueClusterSummary summarizes overdue days, oldest age, high priority, and heaviest day', () => {
  const model = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    nowMs: NOW_2026_12_13,
    todos: [
      makeTodo(1, '最早逾期高优', 'tangwz', false),
      makeTodo(2, '同日普通逾期', 'lixq', false),
      makeTodo(3, '另一天逾期1', 'tangwz', false),
      makeTodo(4, '另一天逾期2', 'lixq', false),
      makeTodo(5, '另一天逾期3', 'tangwz', false),
      makeTodo(6, '已完成不计入逾期', 'tangwz', true),
      makeTodo(7, '未来待办', 'lixq', false),
    ],
    reminders: {
      '1': { dueAt: '2026-12-05T09:00', priority: 'high' },
      '2': { dueAt: '2026-12-05T14:00', priority: 'normal' },
      '3': { dueAt: '2026-12-10T09:00', priority: 'normal' },
      '4': { dueAt: '2026-12-10T10:00', priority: 'high' },
      '5': { dueAt: '2026-12-10T11:00', priority: 'normal' },
      '6': { dueAt: '2026-12-03T09:00', priority: 'high' },
      '7': { dueAt: '2026-12-20T18:00', priority: 'normal' },
    },
  })

  const summary = computeOverdueClusterSummary(model, '2026-12-13')
  assert.equal(summary.totalOverdue, 5)
  assert.equal(summary.overdueDaysCount, 2)
  assert.equal(summary.oldestOverdueDateKey, '2026-12-05')
  assert.equal(summary.maxOverdueAgeDays, 8)
  assert.equal(summary.highPriorityOverdueCount, 2)
  assert.equal(summary.heaviestOverdueDateKey, '2026-12-10')
  assert.equal(summary.heaviestOverdueCount, 3)
})

test('computeOverdueClusterSummary returns zeros when no overdue items exist', () => {
  const model = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    nowMs: NOW_2026_12_13,
    todos: [makeTodo(1, '未来事项', 'tangwz', false)],
    reminders: {
      '1': { dueAt: '2026-12-20T10:00', priority: 'normal' },
    },
  })

  const summary = computeOverdueClusterSummary(model, '2026-12-13')
  assert.deepEqual(summary, {
    totalOverdue: 0,
    overdueDaysCount: 0,
    oldestOverdueDateKey: null,
    maxOverdueAgeDays: 0,
    highPriorityOverdueCount: 0,
    heaviestOverdueDateKey: null,
    heaviestOverdueCount: 0,
  })
})

test('computeMonthlyWorkloadBalance detects empty month', () => {
  const model = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    nowMs: NOW_2026_12_13,
    todos: [],
  })

  const balance = computeMonthlyWorkloadBalance(model)
  assert.equal(balance.weekdayPending, 0)
  assert.equal(balance.weekendPending, 0)
  assert.equal(balance.heavyOrOverloadDays, 0)
  assert.equal(balance.idleDays, 31)
  assert.equal(balance.averageDailyLoadScore, 0)
  assert.equal(balance.balanceHint, '本月暂无排期')
})

test('computeMonthlyWorkloadBalance detects weekend-heavy pending distribution', () => {
  // 2026-12-19 is Saturday, 2026-12-20 is Sunday, 2026-12-15 is Tuesday
  const model = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    nowMs: NOW_2026_12_13,
    todos: [
      makeTodo(1, '周六1', 'tangwz', false),
      makeTodo(2, '周六2', 'lixq', false),
      makeTodo(3, '周日1', 'tangwz', false),
      makeTodo(4, '周二1', 'lixq', false),
    ],
    reminders: {
      '1': { dueAt: '2026-12-19T10:00', priority: 'normal' },
      '2': { dueAt: '2026-12-19T14:00', priority: 'normal' },
      '3': { dueAt: '2026-12-20T10:00', priority: 'normal' },
      '4': { dueAt: '2026-12-15T10:00', priority: 'normal' },
    },
  })

  const balance = computeMonthlyWorkloadBalance(model)
  assert.equal(balance.weekendPending, 3)
  assert.equal(balance.weekdayPending, 1)
  assert.equal(balance.balanceHint, '周末待办偏多，注意留白')
  assert.ok(balance.averageDailyLoadScore > 0)
})

test('computeMonthlyWorkloadBalance detects heavy/overload day concentration', () => {
  // 2026-12-15, 2026-12-16, 2026-12-17 are Tue/Wed/Thu; 2 high-priority pending items each => score = 2*2 + 2*2 = 8 (heavy)
  const model = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    nowMs: NOW_2026_12_13,
    todos: [
      makeTodo(1, 'T1', 'tangwz', false),
      makeTodo(2, 'T2', 'tangwz', false),
      makeTodo(3, 'W1', 'lixq', false),
      makeTodo(4, 'W2', 'lixq', false),
      makeTodo(5, 'Th1', 'tangwz', false),
      makeTodo(6, 'Th2', 'lixq', false),
    ],
    reminders: {
      '1': { dueAt: '2026-12-15T09:00', priority: 'high' },
      '2': { dueAt: '2026-12-15T10:00', priority: 'high' },
      '3': { dueAt: '2026-12-16T09:00', priority: 'high' },
      '4': { dueAt: '2026-12-16T10:00', priority: 'high' },
      '5': { dueAt: '2026-12-17T09:00', priority: 'high' },
      '6': { dueAt: '2026-12-17T10:00', priority: 'high' },
    },
  })

  const balance = computeMonthlyWorkloadBalance(model)
  assert.equal(balance.heavyOrOverloadDays, 3)
  assert.equal(balance.weekdayPending, 6)
  assert.equal(balance.weekendPending, 0)
  assert.equal(balance.balanceHint, '高负荷日较集中，建议分散顺延')
})
