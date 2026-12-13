import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

const source = readFileSync(new URL('../src/lib/todosCalendar.ts', import.meta.url), 'utf8')
const script = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText

const module = { exports: {} }
vm.runInNewContext(script, { module, exports: module.exports })
const {
  buildTodosCalendarMonth,
  buildTodosCalendarWeek,
  detectCalendarTimeConflicts,
  buildCalendarIcsEvents,
  projectRecurringTodoDates,
  computePeriodCompletionStats,
  findLightestAvailableDay,
  recommendRescheduleSlots,
  compareWeekWorkloads,
  analyzeHabitStreaks,
} = module.exports

const sampleTodos = [
  { id: 1, content: '买菜做饭', author: 'tangwz', done: false, created_at: Date.UTC(2026, 11, 10) },
  { id: 2, content: '看电影', author: 'lixq', done: false, created_at: Date.UTC(2026, 11, 10) },
  { id: 3, content: '取快递', author: 'tangwz', done: true, created_at: Date.UTC(2026, 11, 10) },
]

const sampleReminders = {
  '1': { dueAt: '2026-12-10T18:00', priority: 'high' },
  '2': { dueAt: '2026-12-10T18:00', priority: 'medium' },
  '3': { dueAt: '2026-12-10T18:00', priority: 'normal' },
}

test('buildTodosCalendarMonth and buildTodosCalendarWeek compute month and week grids', () => {
  const monthModel = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    todos: sampleTodos,
    reminders: sampleReminders,
    nowMs: new Date(2026, 11, 10, 12, 0).getTime(),
  })

  assert.equal(monthModel.cells.length, 42)
  assert.equal(monthModel.summary.totalScheduledInMonth, 3)
  assert.equal(monthModel.summary.pendingInMonth, 2)
  assert.equal(monthModel.summary.doneInMonth, 1)

  const weekModel = buildTodosCalendarWeek(monthModel, '2026-12-10')
  assert.equal(weekModel.days.length, 7)
  assert.equal(weekModel.totalPending, 2)
  assert.equal(weekModel.totalDone, 1)
})

test('detectCalendarTimeConflicts finds same-day same-time pending collisions', () => {
  const monthModel = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    todos: sampleTodos,
    reminders: sampleReminders,
    nowMs: new Date(2026, 11, 10, 12, 0).getTime(),
  })

  const pendingConflicts = detectCalendarTimeConflicts(monthModel, false)
  assert.equal(pendingConflicts.length, 1)
  assert.equal(pendingConflicts[0].dateKey, '2026-12-10')
  assert.equal(pendingConflicts[0].timeLabel, '18:00')
  assert.equal(pendingConflicts[0].conflictCount, 2)

  const allConflicts = detectCalendarTimeConflicts(monthModel, true)
  assert.equal(allConflicts[0].conflictCount, 3)
})

test('buildCalendarIcsEvents and projectRecurringTodoDates prepare iCal and recurring projections', () => {
  const monthModel = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    todos: sampleTodos,
    reminders: sampleReminders,
    nowMs: new Date(2026, 11, 10, 12, 0).getTime(),
  })

  const events = buildCalendarIcsEvents(monthModel, { includeDone: false })
  assert.equal(events.length, 2)
  assert.equal(events[0].dtStart, '20261210T180000')
  assert.equal(events[0].status, 'CONFIRMED')

  const projections = projectRecurringTodoDates(sampleTodos[0], '2026-12-25', 7, 3, monthModel)
  assert.deepEqual(
    Array.from(projections.map((p) => p.dateKey)),
    ['2026-12-25'],
  )
})

test('computePeriodCompletionStats and findLightestAvailableDay summarize period workload', () => {
  const monthModel = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    todos: sampleTodos,
    reminders: sampleReminders,
    nowMs: new Date(2026, 11, 10, 12, 0).getTime(),
  })

  const weekModel = buildTodosCalendarWeek(monthModel, '2026-12-10')
  const stats = computePeriodCompletionStats(weekModel.days)
  assert.equal(stats.dayCount, 7)
  assert.equal(stats.totalTodos, 3)
  assert.equal(stats.doneTodos, 1)
  assert.equal(stats.pendingTodos, 2)
  assert.equal(stats.completionRatePct, 33)

  const lightestWeekday = findLightestAvailableDay(weekModel.days, {
    afterDateKey: '2026-12-10',
    excludeWeekends: true,
  })
  assert.equal(lightestWeekday?.dateKey, '2026-12-11')
})

test('recommendRescheduleSlots balances overloaded days and overdue todos', () => {
  const heavyTodos = [
    { id: 1, content: '任务A', author: 'tangwz', done: false, created_at: Date.UTC(2026, 11, 8) },
    { id: 2, content: '任务B', author: 'lixq', done: false, created_at: Date.UTC(2026, 11, 8) },
    { id: 3, content: '任务C', author: 'tangwz', done: false, created_at: Date.UTC(2026, 11, 10) },
  ]
  const heavyReminders = {
    '1': { dueAt: '2026-12-08T09:00', priority: 'high' },
    '2': { dueAt: '2026-12-08T10:00', priority: 'high' },
    '3': { dueAt: '2026-12-10T11:00', priority: 'normal' },
  }
  const monthModel = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    todos: heavyTodos,
    reminders: heavyReminders,
    nowMs: new Date(2026, 11, 10, 12, 0).getTime(),
  })

  const suggestions = recommendRescheduleSlots(monthModel, {
    fromDateKey: '2026-12-10',
    excludeWeekends: true,
    maxSuggestions: 2,
  })

  assert.equal(suggestions.length, 2)
  assert.equal(suggestions[0].reason, 'overdue')
  assert.notEqual(suggestions[0].suggestedDateKey, suggestions[1].suggestedDateKey)
})

test('compareWeekWorkloads and analyzeHabitStreaks compute week deltas and habit streaks', () => {
  const monthModel = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    todos: sampleTodos,
    reminders: sampleReminders,
    nowMs: new Date(2026, 11, 10, 12, 0).getTime(),
  })

  const prevWeek = buildTodosCalendarWeek(monthModel, '2026-12-03')
  const currWeek = buildTodosCalendarWeek(monthModel, '2026-12-10')
  const comparison = compareWeekWorkloads(currWeek.days, prevWeek.days)
  assert.equal(comparison.pendingDelta, 2)
  assert.equal(comparison.doneDelta, 1)
  assert.equal(comparison.trend, 'heavier')

  const streaks = analyzeHabitStreaks(
    [
      { id: 'h1', name: '早睡', dates: ['2026-12-08', '2026-12-09', '2026-12-09', '2026-12-10'] },
      { id: 'h2', name: '喝水', dates: ['2026-12-01', '2026-12-02', '2026-12-05'] },
      { id: 'h3', name: '空习惯', dates: [] },
    ],
    '2026-12-10',
  )

  assert.deepEqual(JSON.parse(JSON.stringify(streaks[0])), {
    habitId: 'h1',
    habitName: '早睡',
    totalCheckins: 3,
    currentStreak: 3,
    longestStreak: 3,
    lastCheckinDateKey: '2026-12-10',
  })
  assert.equal(streaks[1].currentStreak, 0)
  assert.equal(streaks[1].longestStreak, 2)
  assert.equal(streaks[2].totalCheckins, 0)
  assert.equal(streaks[2].lastCheckinDateKey, null)
})
