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
  toLocalDateKey,
  stepDateKey,
  computeOverdueDaysCount,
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
  summarizeOverdueRollover,
  computeMonthPriorityAndWeekendSplit,
  findFreeTimeSlotsForDay,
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

test('calendar maps instants to local days but rejects invalid dates before applying offsets', () => {
  for (const input of [0, -1, '2024-02-29T23:30:00-08:00', '2024-02-29T00:30:00Z']) {
    const instant = new Date(input)
    const local = new Date(instant.getTime() - instant.getTimezoneOffset() * 60_000)
    assert.equal(toLocalDateKey(input), local.toISOString().slice(0, 10))
  }
  for (const suffix of ['T10:00', 'T00:00:00Z', 'T23:30:00-08:00']) {
    assert.equal(toLocalDateKey(`2024-02-30${suffix}`), null)
  }
  assert.equal(toLocalDateKey(Number.NaN), null)
})

test('calendar date keys preserve low years and reject rollover dates', () => {
  assert.equal(toLocalDateKey('0000-02-29'), '0000-02-29')
  assert.equal(toLocalDateKey('0001-01-01'), '0001-01-01')
  assert.equal(toLocalDateKey('0099-12-31'), '0099-12-31')
  assert.equal(toLocalDateKey('2024-02-29'), '2024-02-29')
  assert.equal(toLocalDateKey('2024-02-30'), null)
  assert.equal(toLocalDateKey('1900-02-29'), null)
  assert.equal(stepDateKey('0099-12-31', 1), '0100-01-01')
  assert.equal(stepDateKey('0001-01-01', -1), '0000-12-31')
  assert.equal(stepDateKey('2024-02-30', 1), '2024-02-30')
  assert.equal(computeOverdueDaysCount('0000-02-28', '0000-03-01'), 2)
  assert.equal(computeOverdueDaysCount('2024-02-30', '2024-03-03'), 0)
  const earlyStreaks = analyzeHabitStreaks([
    { id: 'early', name: 'early', dates: ['0000-02-28', '0000-02-29', '0000-03-01'] },
  ], '0000-03-01')
  assert.deepEqual({ ...earlyStreaks[0] }, {
    habitId: 'early',
    habitName: 'early',
    totalCheckins: 3,
    currentStreak: 3,
    longestStreak: 3,
    lastCheckinDateKey: '0000-03-01',
  })
})

test('calendar month grids retain year 0001 and 0099 dates across month boundaries', () => {
  for (const [year, month] of [[1, 1], [99, 12]]) {
    const model = buildTodosCalendarMonth({ year, month, todos: [], nowMs: 0 })
    const inMonth = model.cells.filter((cell) => cell.inCurrentMonth)
    assert.equal(inMonth.length, 31)
    assert.ok(inMonth.every((cell) => cell.dateKey.startsWith(`${String(year).padStart(4, '0')}-`)))
    assert.equal(new Set(model.cells.map((cell) => cell.dateKey)).size, 42)
  }
  const january = buildTodosCalendarMonth({
    year: 1, month: 1, todos: [sampleTodos[0]],
    reminders: { '1': { dueAt: '0001-01-07T12:00' } },
  })
  assert.equal(january.cells[6].dateKey, '0001-01-07')
  assert.equal(computeMonthPriorityAndWeekendSplit(january).weekendPendingCount, 1)
})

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

test('summarizeOverdueRollover aggregates overdue items and suggests lightest rollover day', () => {
  const overdueTodos = [
    { id: 1, content: '逾期高优', author: 'tangwz', done: false, created_at: Date.UTC(2026, 11, 5) },
    { id: 2, content: '逾期普通', author: 'lixq', done: false, created_at: Date.UTC(2026, 11, 6) },
    { id: 3, content: '已完成不计', author: 'tangwz', done: true, created_at: Date.UTC(2026, 11, 6) },
    { id: 4, content: '今日正常', author: 'lixq', done: false, created_at: Date.UTC(2026, 11, 10) },
  ]
  const overdueReminders = {
    '1': { dueAt: '2026-12-05T09:00', priority: 'high' },
    '2': { dueAt: '2026-12-06T14:00', priority: 'normal' },
    '3': { dueAt: '2026-12-06T10:00', priority: 'high' },
    '4': { dueAt: '2026-12-10T18:00', priority: 'medium' },
  }
  const monthModel = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    todos: overdueTodos,
    reminders: overdueReminders,
    nowMs: new Date(2026, 11, 10, 12, 0).getTime(),
  })

  const rollover = summarizeOverdueRollover(monthModel, '2026-12-10')
  assert.equal(rollover.totalOverdueCount, 2)
  assert.deepEqual(JSON.parse(JSON.stringify(rollover.byAuthor)), { tangwz: 1, lixq: 1 })
  assert.deepEqual(JSON.parse(JSON.stringify(rollover.byPriority)), { high: 1, medium: 0, normal: 1 })
  assert.equal(rollover.oldestOverdueDateKey, '2026-12-05')
  assert.equal(rollover.items[0].id, 1)
  assert.equal(rollover.suggestedRolloverDateKey, '2026-12-11')
})

test('findFreeTimeSlotsForDay excludes occupied pending times and handles null cell', () => {
  const emptyResult = findFreeTimeSlotsForDay(null)
  assert.equal(emptyResult.dateKey, '')
  assert.deepEqual(JSON.parse(JSON.stringify(emptyResult.freeSlots)), [])

  const monthModel = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    todos: sampleTodos,
    reminders: sampleReminders,
    nowMs: new Date(2026, 11, 10, 12, 0).getTime(),
  })
  const dayCell = monthModel.cells.find((c) => c.dateKey === '2026-12-10')
  const slots = findFreeTimeSlotsForDay(dayCell, { startHour: 17, endHour: 20, slotMinutes: 60 })
  assert.equal(slots.dateKey, '2026-12-10')
  assert.deepEqual(JSON.parse(JSON.stringify(slots.occupiedTimes)), ['18:00'])
  assert.deepEqual(JSON.parse(JSON.stringify(slots.freeSlots)), [
    { startTime: '17:00', endTime: '18:00' },
    { startTime: '19:00', endTime: '20:00' },
  ])
})

test('evaluateCalendarStreakAndBalance detects active streaks and workload balance tier', () => {
  const { evaluateCalendarStreakAndBalance } = module.exports
  const monthModel = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    todos: [
      ...sampleTodos,
      { id: 4, content: '昨日完成', author: 'tangwz', done: true, created_at: Date.UTC(2026, 11, 9) },
    ],
    reminders: {
      ...sampleReminders,
      '4': { dueAt: '2026-12-09T10:00', priority: 'normal' },
    },
    nowMs: new Date(2026, 11, 10, 12, 0).getTime(),
  })

  const report = evaluateCalendarStreakAndBalance(monthModel)
  assert.equal(report.activeDaysCount, 2)
  assert.equal(report.longestStreakDays, 2)
  assert.equal(report.currentStreakDays, 2)
  assert.equal(report.weekdayPending, 2)
  assert.equal(report.weekendPending, 0)
  assert.equal(report.balanceScore, 98)
  assert.equal(report.balanceTier, 'balanced')
})

test('findMultiDayFreeWindows scans multi-day window and picks best day', () => {
  const { findMultiDayFreeWindows } = module.exports
  const monthModel = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    todos: sampleTodos,
    reminders: sampleReminders,
    nowMs: new Date(2026, 11, 10, 12, 0).getTime(),
  })

  const result = findMultiDayFreeWindows(monthModel, {
    fromDateKey: '2026-12-10',
    days: 3,
    startHour: 17,
    endHour: 20,
    slotMinutes: 60,
  })
  assert.equal(result.days.length, 3)
  assert.equal(result.days[0].dateKey, '2026-12-10')
  assert.equal(result.days[0].occupiedCount, 1)
  assert.equal(result.days[0].freeSlotCount, 2)
  assert.equal(result.days[1].freeSlotCount, 3)
  assert.equal(result.totalFreeSlots, 8)
  assert.equal(result.bestDateKey, '2026-12-11')
})

test('computeAgendaRangeSummary aggregates custom inclusive date range', () => {
  const { computeAgendaRangeSummary } = module.exports
  const monthModel = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    todos: sampleTodos,
    reminders: sampleReminders,
    habits: [{ id: 'h1', name: '早睡', dates: ['2026-12-10', '2026-12-11'] }],
    nowMs: new Date(2026, 11, 10, 12, 0).getTime(),
  })

  const summary = computeAgendaRangeSummary(monthModel, '2026-12-12', '2026-12-10')
  assert.equal(summary.startDateKey, '2026-12-10')
  assert.equal(summary.endDateKey, '2026-12-12')
  assert.equal(summary.dayCount, 3)
  assert.equal(summary.totalItems, 3)
  assert.equal(summary.pendingCount, 2)
  assert.equal(summary.doneCount, 1)
  assert.equal(summary.habitCheckinTotal, 2)
  assert.equal(summary.busiestDateKey, '2026-12-10')
})

test('findAuthorOverlapDays detects days where both authors have scheduled todos', () => {
  const { findAuthorOverlapDays } = module.exports
  const monthModel = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    todos: [
      ...sampleTodos,
      { id: 4, content: '单人事项', author: 'tangwz', done: false, created_at: Date.UTC(2026, 11, 12) },
    ],
    reminders: {
      ...sampleReminders,
      '4': { dueAt: '2026-12-12T09:00', priority: 'normal' },
    },
    nowMs: new Date(2026, 11, 10, 12, 0).getTime(),
  })

  const overlaps = findAuthorOverlapDays(monthModel)
  assert.equal(overlaps.length, 1)
  assert.deepEqual(JSON.parse(JSON.stringify(overlaps[0])), {
    dateKey: '2026-12-10',
    tangwzCount: 2,
    lixqCount: 1,
    totalCount: 3,
  })
})

