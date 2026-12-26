import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

function loadTsModule(relativePath) {
  const source = readFileSync(new URL(relativePath, import.meta.url), 'utf8')
  const script = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText
  const module = { exports: {} }
  vm.runInNewContext(script, { module, exports: module.exports })
  return module.exports
}

const routeAnim = loadTsModule('../src/lib/travel-route-animation.ts')
const ybCompare = loadTsModule('../src/lib/yearbook-compare.ts')
const todosGantt = loadTsModule('../src/lib/todosGantt.ts')

test('todosGantt parses and steps low-year calendar dates without rollover', () => {
  assert.equal(todosGantt.formatLocalDateKey(todosGantt.parseLocalDateKey('0001-01-01')), '0001-01-01')
  assert.equal(todosGantt.formatLocalDateKey(todosGantt.parseLocalDateKey('0099-12-31')), '0099-12-31')
  assert.equal(todosGantt.formatLocalDateKey(todosGantt.parseLocalDateKey('0000-02-29')), '0000-02-29')
  assert.equal(todosGantt.parseLocalDateKey('2024-02-30'), null)
  assert.equal(todosGantt.addDaysToDateKey('0099-12-31', 1), '0100-01-01')
  assert.equal(todosGantt.addDaysToDateKey('2024-02-30', 1), '2024-02-30')
  assert.equal(todosGantt.diffDaysBetweenKeys('0000-02-28', '0000-03-01'), 2)

  const now = new Date(0)
  now.setFullYear(99, 11, 15)
  const model = todosGantt.buildTodosGanttModel([], { nowMs: now.getTime(), offsetDays: 0, windowDays: 7 })
  assert.ok(model.days.every((day) => day.dateKey.startsWith('0099-12-')))
})

test('todosGantt ignores invalid schedules without treating epoch creation as missing', () => {
  const invalidSchedule = todosGantt.buildTodosGanttModel([
    { id: 7, content: 'Invalid date fixture', done: 0, author: 'tangwz', created_at: new Date(2026, 1, 28).getTime() },
  ], {
    nowMs: new Date(2026, 1, 28).getTime(),
    schedules: { '7': { startDate: '2024-02-30', endDate: '2026-03-02' } },
  })
  assert.equal(invalidSchedule.rows[0].startDate, '2026-02-28')
  assert.equal(invalidSchedule.scheduledCount, 1)

  const unscheduled = todosGantt.buildTodosGanttModel([
    { id: 8, content: 'Epoch fixture', done: 0, author: 'tangwz', created_at: 0 },
  ], {
    nowMs: new Date(2026, 1, 28).getTime(),
    reminders: { '8': { dueAt: '2024-02-30T12:00:00Z' } },
  })
  assert.equal(unscheduled.scheduledCount, 0)
  assert.equal(unscheduled.rows[0].startDate, todosGantt.formatLocalDateKey(new Date(0)))
  assert.equal(unscheduled.rows[0].durationDays, 3)
})

test('travel-route-animation builds ordered stops, SVG path, and interpolates positions', () => {
  const places = [
    { id: 2, name: '西湖', city: '杭州', visited_on: '2026-05-02', note: '散步', photo_count: 3, author: 'tangwz', version: 1 },
    { id: 1, name: '外滩', city: '上海', visited_on: '2026-05-01', note: '看夜景', photo_count: 2, author: 'lixq', version: 1 },
    { id: 3, name: '鸡鸣寺', city: '南京', visited_on: '2026-05-04', note: '', photo_count: 0, author: 'tangwz', version: 1 },
  ]
  const stops = routeAnim.buildRouteStopNodes(places, 'places')
  assert.equal(stops.length, 3)
  assert.equal(stops[0].label, '外滩')
  assert.equal(stops[1].label, '西湖')
  assert.equal(stops[2].label, '鸡鸣寺')
  assert.equal(stops[0].progress, 0)
  assert.equal(stops[2].progress, 1)

  const svgPath = routeAnim.buildRouteSvgPath(stops)
  assert.ok(svgPath.startsWith('M '))
  assert.ok(svgPath.includes(' C '))

  const startPt = routeAnim.interpolateRoutePoint(stops, 0)
  assert.equal(startPt.x, stops[0].x)
  assert.equal(startPt.y, stops[0].y)
  assert.equal(startPt.activeIndex, 0)

  const endPt = routeAnim.interpolateRoutePoint(stops, 1)
  assert.equal(endPt.x, stops[2].x)
  assert.equal(endPt.y, stops[2].y)
  assert.equal(endPt.activeIndex, 2)
})

test('yearbook-compare builds comprehensive dual-year comparison report', () => {
  const items = [
    { date: '2026-03-15', source: 'diary', photoCount: 2, author: 'tangwz', title: '春游' },
    { date: '2026-03-20', source: 'album', photoCount: 4, author: 'lixq', title: '海边' },
    { date: '2026-08-10', source: 'moment', photoCount: 1, author: 'tangwz', title: '七夕' },
    { date: '2025-03-12', source: 'diary', photoCount: 1, author: 'lixq', title: '去年春天' },
  ]
  const report = ybCompare.buildYearbookCompareReport(items, 2026, 2025)
  assert.equal(report.entries.a, 3)
  assert.equal(report.entries.b, 1)
  assert.equal(report.entries.delta, 2)
  assert.equal(report.entries.badge, '+2')
  assert.equal(report.photos.a, 7)
  assert.equal(report.photos.b, 1)
  assert.equal(report.activeMonths.a, 2)
  assert.equal(report.activeMonths.b, 1)
  assert.equal(report.monthlySeries.length, 12)
  assert.equal(report.monthlySeries[2].countA, 2)
  assert.equal(report.monthlySeries[2].countB, 1)
  assert.equal(report.busiestMonthA?.month, 3)
  assert.equal(report.byAuthor.tangwz.a, 2)
  assert.equal(report.byAuthor.lixq.a, 1)
})

test('todosGantt builds timeline axis, row bars, and status summary', () => {
  const nowMs = new Date(2026, 11, 10, 12, 0, 0).getTime()
  const todos = [
    { id: 1, content: '订机票', done: 0, author: 'tangwz', created_at: nowMs - 86_400_000 },
    { id: 2, content: '办签证', done: 1, author: 'lixq', created_at: nowMs - 3 * 86_400_000 },
  ]
  const model = todosGantt.buildTodosGanttModel(todos, {
    windowDays: 14,
    offsetDays: -2,
    nowMs,
    reminders: {
      '1': { dueAt: '2026-12-12T18:00', priority: 'high' },
    },
    schedules: {
      '2': { startDate: '2026-12-08', endDate: '2026-12-10' },
    },
  })

  assert.equal(model.days.length, 14)
  assert.equal(model.rows.length, 2)
  assert.equal(model.total, 2)
  assert.equal(model.doneCount, 1)
  assert.ok(model.rows[0].widthPct > 0)
  assert.equal(model.rows[0].priority, 'high')
  assert.equal(model.rows[1].status, 'done')
})
