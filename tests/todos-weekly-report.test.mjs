import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildWeeklyReport,
  formatWeeklyReportMarkdown,
  getWeekRange,
  normalizeTodoTimestampMs,
} from '../src/lib/todosWeeklyReport.ts'

test('normalizeTodoTimestampMs handles seconds and milliseconds', () => {
  assert.equal(normalizeTodoTimestampMs(1700000000), 1700000000000)
  assert.equal(normalizeTodoTimestampMs(1700000000000), 1700000000000)
  assert.equal(normalizeTodoTimestampMs(0), 0)
  assert.equal(normalizeTodoTimestampMs(-10), 0)
})

test('getWeekRange computes Monday-to-Sunday ranges with weekOffset', () => {
  // 2026-12-09 is a Wednesday
  const ref = new Date(2026, 11, 9, 15, 30, 0)
  const current = getWeekRange(ref, 0)
  assert.equal(current.startDateKey, '2026-12-07')
  assert.equal(current.endDateKey, '2026-12-13')
  assert.equal(current.label, '2026-12-07 ~ 2026-12-13')

  const prev = getWeekRange(ref, -1)
  assert.equal(prev.startDateKey, '2026-11-30')
  assert.equal(prev.endDateKey, '2026-12-06')

  const next = getWeekRange(ref, 1)
  assert.equal(next.startDateKey, '2026-12-14')
  assert.equal(next.endDateKey, '2026-12-20')
})

test('buildWeeklyReport aggregates counts, completion rate, author/tag breakdown, and highlights', () => {
  const ref = new Date(2026, 11, 9, 12, 0, 0)
  const todos = [
    {
      id: 1,
      content: '一起去看极光',
      done: true,
      author: 'tangwz',
      created_at: Math.floor(new Date(2026, 11, 8, 10, 0, 0).getTime() / 1000),
    },
    {
      id: 2,
      content: '买猫粮',
      done: false,
      author: 'lixq',
      created_at: new Date(2026, 11, 9, 11, 0, 0).getTime(),
    },
    {
      id: 3,
      content: '整理相册',
      done: true,
      author: 'lixq',
      created_at: Math.floor(new Date(2026, 11, 10, 9, 0, 0).getTime() / 1000),
    },
    {
      id: 4,
      content: '上周旧事',
      done: true,
      author: 'tangwz',
      created_at: Math.floor(new Date(2026, 11, 3, 9, 0, 0).getTime() / 1000),
    },
  ]

  const tagsMap = {
    1: ['旅行', '约定'],
    2: ['日常'],
    3: ['旅行'],
  }

  const report = buildWeeklyReport(todos, {
    referenceDate: ref,
    weekOffset: 0,
    getTags: (todo) => tagsMap[todo.id] ?? [],
  })

  assert.equal(report.addedCount, 3)
  assert.equal(report.completedCount, 2)
  assert.equal(report.completionRate, 67)
  assert.deepEqual(report.byAuthor, [
    { author: 'lixq', total: 2, completed: 1 },
    { author: 'tangwz', total: 1, completed: 1 },
  ])
  assert.deepEqual(report.byTag, [
    { tag: '旅行', total: 2, completed: 2 },
    { tag: '日常', total: 1, completed: 0 },
    { tag: '约定', total: 1, completed: 1 },
  ])
  assert.equal(report.highlights.length, 2)
  assert.equal(report.highlights[0].id, 3)
  assert.equal(report.highlights[1].id, 1)

  const prevReport = buildWeeklyReport(todos, {
    referenceDate: ref,
    weekOffset: -1,
  })
  assert.equal(prevReport.addedCount, 1)
  assert.equal(prevReport.completedCount, 1)
  assert.equal(prevReport.completionRate, 100)
})

test('formatWeeklyReportMarkdown formats clean Markdown summary', () => {
  const ref = new Date(2026, 11, 9, 12, 0, 0)
  const report = buildWeeklyReport(
    [
      {
        id: 1,
        content: '一起去看极光',
        done: true,
        author: 'tangwz',
        created_at: Math.floor(new Date(2026, 11, 8, 10, 0, 0).getTime() / 1000),
      },
    ],
    {
      referenceDate: ref,
      weekOffset: 0,
      getTags: () => ['旅行'],
    },
  )

  const md = formatWeeklyReportMarkdown(report, (a) => (a === 'tangwz' ? 'Tangwz' : a))
  assert.match(md, /^## 待办周报 \(2026-12-07 ~ 2026-12-13\)/)
  assert.match(md, /- 新增待办：1 项/)
  assert.match(md, /- 已完成：1 项/)
  assert.match(md, /- 完成率：100%/)
  assert.match(md, /- Tangwz：完成 1 \/ 1 项/)
  assert.match(md, /- #旅行：完成 1 \/ 1 项/)
  assert.match(md, /- \[x\] 一起去看极光（Tangwz）/)
})
