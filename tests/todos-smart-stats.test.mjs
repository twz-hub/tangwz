import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildTodosStatsOverview } from '../src/lib/todosStats.ts'

const NOW = Date.parse('2026-12-14T12:00:00Z')
const DAY = 24 * 60 * 60 * 1000

const sampleTodos = [
  { id: 1, title: '逾期高优任务 #旅行', done: false, author: 'tangwz', created_at: NOW - 10 * DAY },
  { id: 2, title: '即将到期任务 #生活', done: false, author: 'lixq', created_at: NOW - 5 * DAY },
  { id: 3, title: '近期已完成 #旅行', done: true, author: 'tangwz', created_at: NOW - 2 * DAY },
  { id: 4, title: '更早已完成 #学习', done: true, author: 'lixq', created_at: NOW - 20 * DAY },
]

const sampleReminders = {
  1: { dueAt: new Date(NOW - 2 * DAY).toISOString(), priority: 'high' },
  2: { dueAt: new Date(NOW + 1 * DAY).toISOString(), priority: 'medium' },
  3: { dueAt: new Date(NOW - 1 * DAY).toISOString(), priority: 'high' },
}

const getTags = (todo) => {
  const matches = todo.title.match(/#([^\s#]+)/g) || []
  return matches.map((m) => m.slice(1))
}

test('overdue detection counts pending overdue and due-soon tasks accurately', () => {
  const stats = buildTodosStatsOverview(sampleTodos, {
    nowMs: NOW,
    reminders: sampleReminders,
    getTags,
  })
  assert.equal(stats.overduePending, 1)
  assert.equal(stats.dueSoonPending, 1)
  assert.equal(stats.pending, 2)
})

test('completion-rate trend compares 7d vs 30d velocity and overall rate', () => {
  const stats = buildTodosStatsOverview(sampleTodos, {
    nowMs: NOW,
    reminders: sampleReminders,
    getTags,
  })
  assert.equal(stats.completionRate, 50)
  assert.equal(stats.velocity7d.added, 2)
  assert.equal(stats.velocity7d.completed, 1)
  assert.equal(stats.velocity7d.rate, 50)
  assert.equal(stats.velocity30d.added, 4)
  assert.equal(stats.velocity30d.completed, 2)
  assert.equal(stats.velocity30d.rate, 50)
})

test('category and priority breakdown calculates done/total and rates', () => {
  const stats = buildTodosStatsOverview(sampleTodos, {
    nowMs: NOW,
    reminders: sampleReminders,
    getTags,
  })
  assert.deepEqual(stats.priority.high, { total: 2, done: 1 })
  assert.deepEqual(stats.priority.medium, { total: 1, done: 0 })
  assert.deepEqual(stats.priority.normal, { total: 1, done: 1 })

  const travelTag = stats.topTags.find((t) => t.tag === '旅行')
  assert.deepEqual(travelTag, { tag: '旅行', total: 2, done: 1, rate: 50 })
})

test('TodosView wires overdue banner and onlyOverdue filter', () => {
  const src = readFileSync('src/views/TodosView.vue', 'utf8')
  assert.match(src, /const onlyOverdue = ref\(false\)/)
  assert.match(src, /class="overdue-banner"/)
  assert.match(src, /仅看逾期/)
  assert.match(src, /due: managementDue\.value/)
  assert.match(src, /onlyOverdue\.value \? byTag\.filter\(\(todo\) => getDueBadge\(todo\)\?\.tone === 'overdue'\) : byTag/)
})

test('TodosStatsPanel renders completion-rate trend and horizontal breakdown bars', () => {
  const src = readFileSync('src/components/todos/TodosStatsPanel.vue', 'utf8')
  assert.match(src, /trendSummary/)
  assert.match(src, /完成率趋势/)
  assert.match(src, /priorityBars/)
  assert.match(src, /ts-bar-track/)
  assert.match(src, /分类标签达成榜/)
})
