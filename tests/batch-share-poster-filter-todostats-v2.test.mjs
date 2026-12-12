import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ROUTE_BUDGETS } from '../scripts/check-performance-budget.mjs'
import {
  buildTravelShareCardData,
  buildTravelShareMarkdown,
  buildTravelShareText,
} from '../src/lib/couple-travel.ts'
import {
  POSTER_THEMES,
  buildYearbookPosterSummary,
  computeMonthlyDistribution,
} from '../src/utils/yearbookExport.ts'
import {
  applyGuestbookFilters,
  hasGuestbookSticker,
} from '../src/lib/guestbook-replies.ts'
import { buildTodosStatsOverview } from '../src/lib/todosStats.ts'

test('performance budgets for AboutView and GuestbookView are restored to strict caps', () => {
  assert.equal(ROUTE_BUDGETS.AboutView.css, 13_000)
  assert.equal(ROUTE_BUDGETS.GuestbookView.css, 14_500)
  assert.equal(ROUTE_BUDGETS.TodosView.css, 14_500)
  assert.equal(ROUTE_BUDGETS.CoupleView.css, 15_000)
})

test('Travel Share v2 supports summary, detailed, and markdown templates plus card data', () => {
  const trip = {
    id: 7,
    title: '深秋京都行',
    destination: '京都',
    start_date: '2026-11-10',
    end_date: '2026-11-12',
    status: 'planning',
    itinerary: [
      { id: 'i2', date: '2026-11-11', content: '岚山小火车' },
      { id: 'i1', date: '2026-11-10', content: '清水寺赏枫' },
    ],
    checklist: [
      { id: 'c1', content: '护照与签证', done: true },
      { id: 'c2', content: '转换插头', done: false },
    ],
    author: 'tangwz',
    journal_id: null,
    version: 1,
    created_at: 1,
    updated_at: 1,
  }

  const card = buildTravelShareCardData(trip, ['Tangwz', 'Lixq'])
  assert.equal(card.days, 3)
  assert.equal(card.checklistPercent, 50)
  assert.equal(card.itineraryPreview[0].date, '2026-11-10')
  assert.deepEqual(card.pendingChecklist, ['转换插头'])

  const detailed = buildTravelShareText(trip, ['Tangwz', 'Lixq'], {
    template: 'detailed',
    customNote: '期待红叶季',
  })
  assert.match(detailed, /💬 期待红叶季/)
  assert.match(detailed, /Day 1 \(2026-11-10\)：清水寺赏枫/)
  assert.match(detailed, /☑ 护照与签证/)
  assert.match(detailed, /☐ 转换插头/)

  const md = buildTravelShareMarkdown(trip, ['Tangwz', 'Lixq'], {
    customNote: '带好胶片机',
  })
  assert.match(md, /# ✈️ 深秋京都行 · 京都/)
  assert.match(md, /带好胶片机/)
  assert.match(md, /## 📅 每日行程/)
  assert.match(md, /- \[x\] 护照与签证/)
})

test('Yearbook Poster v2 computes monthly distribution and theme summary', () => {
  assert.ok(POSTER_THEMES.midnight)
  assert.ok(POSTER_THEMES.aurora)
  assert.ok(POSTER_THEMES['warm-paper'])

  const dist = computeMonthlyDistribution(
    ['2026-01-05', '2026-05-20', '2026-05-21', '2025-05-01', '2026-12-31'],
    2026,
  )
  assert.equal(dist.length, 12)
  assert.equal(dist[0], 1)
  assert.equal(dist[4], 2)
  assert.equal(dist[11], 1)

  const summary = buildYearbookPosterSummary({
    year: 2026,
    title: '2026 年度回忆册',
    names: ['Tangwz', 'Lixq'],
    stats: {
      diary: 2,
      daily: 3,
      album: 1,
      moment: 4,
      totalEntries: 10,
      totalPhotos: 8,
      activeMonths: 3,
    },
    theme: 'aurora',
    monthlyCounts: dist,
    topTags: [
      { tag: '旅行', count: 5 },
      { tag: '纪念日', count: 3 },
    ],
  })
  assert.equal(summary.themeConfig.label, '极光青翠')
  assert.deepEqual(summary.peakMonth, { month: 5, count: 2 })
  assert.deepEqual(summary.topTagLabels, ['#旅行(5)', '#纪念日(3)'])
})

test('Guestbook Filter v2 supports with-replies, with-stickers, and multi-condition filtering', () => {
  assert.equal(hasGuestbookSticker('今天好开心 [比心]'), true)
  assert.equal(hasGuestbookSticker('普通留言内容'), false)

  const messages = [
    { id: 1, nickname: 'Alice', content: '第一条 [抱抱]', created_at: 1000, parent_id: null },
    { id: 2, nickname: 'Bob', content: '第二条普通留言', created_at: 2000, parent_id: null },
    { id: 3, nickname: 'Carol', content: '第三条置顶', created_at: 3000, parent_id: null },
  ]
  const repliesMap = {
    2: [{ id: 4, nickname: 'Tangwz', content: '谢谢 Bob [干杯]', created_at: 2500, parent_id: 2 }],
  }

  const withReplies = applyGuestbookFilters(messages, {
    mode: 'with-replies',
    repliesFor: (id) => repliesMap[id] ?? [],
  })
  assert.deepEqual(
    withReplies.map((m) => m.id),
    [2],
  )

  const withStickers = applyGuestbookFilters(messages, {
    mode: 'with-stickers',
    repliesFor: (id) => repliesMap[id] ?? [],
  })
  assert.deepEqual(
    withStickers.map((m) => m.id),
    [1, 2],
  )
})

test('Todos Stats v2 computes priority distribution, collaboration ratio, velocity, and habit consistency', () => {
  const nowMs = Date.parse('2026-12-12T12:00:00Z')
  const dayMs = 86_400_000
  const todos = [
    { id: 1, author: 'tangwz', content: '买机票 #旅行', done: true, created_at: nowMs - 2 * dayMs },
    { id: 2, author: 'lixq', content: '订酒店 #旅行', done: false, created_at: nowMs - 3 * dayMs },
    { id: 3, author: 'tangwz', content: '纪念日晚餐 #纪念日', done: true, created_at: nowMs - 15 * dayMs },
  ]
  const overview = buildTodosStatsOverview(todos, {
    nowMs,
    reminders: {
      1: { priority: 'high', dueAt: '2026-12-10T10:00' },
      2: { priority: 'medium', dueAt: '2026-12-08T10:00' },
    },
    assignees: {
      1: 'shared',
      2: 'lixq',
      3: 'shared',
    },
    getTags: (t) => [...t.content.matchAll(/#([^\s#]+)/g)].map((m) => m[1]),
    habits: [
      { id: 'h1', name: '早睡', dates: ['2026-12-12', '2026-12-11', '2026-12-10'] },
      { id: 'h2', name: '阅读', dates: ['2026-12-12'] },
    ],
  })

  assert.equal(overview.total, 3)
  assert.equal(overview.completed, 2)
  assert.equal(overview.overduePending, 1)
  assert.equal(overview.priority.high.done, 1)
  assert.equal(overview.priority.medium.total, 1)
  assert.equal(overview.collaboration.shared.total, 2)
  assert.equal(overview.collaboration.sharedRatio, 67)
  assert.equal(overview.velocity7d.added, 2)
  assert.equal(overview.velocity7d.completed, 1)
  assert.equal(overview.velocity30d.added, 3)
  assert.equal(overview.topTags[0].tag, '旅行')
  assert.equal(overview.habits.activeToday, 2)

  const todosVue = readFileSync(new URL('../src/views/TodosView.vue', import.meta.url), 'utf8')
  assert.match(todosVue, /TodosStatsPanel/)
  assert.match(todosVue, /统计面板/)
})
