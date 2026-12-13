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
