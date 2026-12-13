import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { ROUTE_BUDGETS } from '../scripts/check-performance-budget.mjs'
import {
  BUDGET_PAYMENT_METHODS,
  computeDailyBurnSchedule,
  exportBudgetCsvReport,
  generateBudgetOptimizationSuggestions,
  normalizeBudgetItem,
  summarizePaymentMethods,
} from '../src/lib/travel-budget.ts'
import {
  buildYearbookCompareReport,
  computeQuarterlyMomentum,
  computeYearbookGrowthRadar,
  exportYearbookCompareJson,
  findSameCalendarDayEchoes,
} from '../src/lib/yearbook-compare.ts'
import {
  analyzeDiscussionThreadTrees,
  computeAuthorHonorBadges,
  computeGuestbookPulse,
  computeGuestbookWeeklyTrend,
  exportGuestbookHotSnapshotJson,
  rankHotGuestbookMessages,
} from '../src/lib/guestbook-hot.ts'
import {
  advanceRecurringReminderWithStreak,
  buildReminderCenterModel,
  buildRemindersIcsCalendar,
  computeNextRepeatDueAt,
  detectReminderScheduleConflicts,
  evaluateOverdueEscalations,
  formatReminderBriefingMarkdown,
  resolveEscalationTier,
} from '../src/lib/todoReminders.ts'
import {
  HUB_COMMAND_MACROS,
  buildQuickActionEntries,
  buildRouteEntries,
  evaluateHubInstantCommand,
  parseHubSearchQuery,
  postsToSearchEntries,
  recordEntryUsage,
  searchHubEntriesV2,
} from '../src/lib/hubSearch.ts'

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8')

test('performance budgets remain strictly untouched for Phase 4 batch', () => {
  assert.equal(ROUTE_BUDGETS.AboutView.css, 13_000)
  assert.equal(ROUTE_BUDGETS.GuestbookView.css, 14_000)
  assert.equal(ROUTE_BUDGETS.GuestbookView.js, 85_000)
  assert.equal(ROUTE_BUDGETS.TodosView.css, 14_000)
  assert.equal(ROUTE_BUDGETS.TodosView.js, 85_000)
  assert.equal(ROUTE_BUDGETS.TravelView.js, 95_000)
  assert.equal(ROUTE_BUDGETS.TravelView.css, 15_000)
  assert.equal(ROUTE_BUDGETS.YearbookView.js, 90_000)
  assert.equal(ROUTE_BUDGETS.YearbookView.css, 14_000)
})

test('Travel Budget v4 supports daily burn schedule, payment methods, refund tracking, optimization suggestions, and CSV export', () => {
  assert.equal(BUDGET_PAYMENT_METHODS.length, 4)

  const items = [
    normalizeBudgetItem({
      id: 'b1',
      name: '双人往返机票',
      category: '交通',
      estimated: 1600,
      actual: 1600,
      dayIndex: 0,
      paymentMethod: 'card',
      refundable: true,
      paid: true,
    }),
    normalizeBudgetItem({
      id: 'b2',
      name: 'Day1 海景酒店',
      category: '住宿',
      estimated: 1100,
      actual: 1200,
      dayIndex: 1,
      paymentMethod: 'wechat',
      refundable: true,
      paid: true,
    }),
    normalizeBudgetItem({
      id: 'b3',
      name: 'Day2 海鲜夜市',
      category: '餐饮',
      estimated: 400,
      actual: 450,
      dayIndex: 2,
      paymentMethod: 'alipay',
      refundable: false,
      paid: false,
    }),
  ]

  const burn = computeDailyBurnSchedule(items, 3100, 3)
  assert.equal(burn.tripDays, 3)
  assert.equal(burn.sharedTripFixedCny, 1600)
  // (3100 - 1600) / 3 = 500 per day
  assert.equal(burn.dailyAllowanceCny, 500)
  assert.equal(burn.rows[0].activeCny, 1200)
  assert.equal(burn.rows[0].isOverDailyCap, true)
  assert.equal(burn.peakDay?.dayIndex, 1)
  assert.ok(burn.projectedTotalCny > 3100)

  const pmSummary = summarizePaymentMethods(items)
  const cardRow = pmSummary.find((r) => r.method === 'card')
  assert.ok(cardRow)
  assert.equal(cardRow.amountCny, 1600)
  assert.equal(cardRow.refundableCny, 1600)

  const suggestions = generateBudgetOptimizationSuggestions(items, 3000, 2, { 住宿: 1000 })
  assert.ok(suggestions.some((s) => s.category === '总预算'))
  assert.ok(suggestions.some((s) => s.category === '住宿'))

  const csv = exportBudgetCsvReport(items, ['Tangwz', 'Lixq'])
  assert.match(csv, /双人往返机票/)
  assert.match(csv, /信用卡\/银联/)
  assert.match(csv, /可退/)

  const calcVue = read('src/components/TravelBudgetCalc.vue')
  assert.match(calcVue, /computeDailyBurnSchedule/)
  assert.match(calcVue, /exportBudgetCsvReport/)
})

test('Yearbook Compare v4 supports same-calendar-day echoes, quarterly momentum, 5-axis growth radar, and JSON export', () => {
  const items = [
    { date: '2026-05-20', source: 'album', photoCount: 8, author: 'tangwz', title: '2026纪念日看海 #纪念日', excerpt: '海边烟花' },
    { date: '2026-08-12', source: 'diary', photoCount: 4, author: 'lixq', title: '夏日音乐节', excerpt: '晚风与乐队' },
    { date: '2025-05-20', source: 'moment', photoCount: 6, author: 'lixq', title: '2025纪念日晚餐 #纪念日', excerpt: '烛光晚餐' },
    { date: '2025-02-14', source: 'daily', photoCount: 2, author: 'tangwz', title: '冬日电影', excerpt: '热可可' },
  ]

  const report = buildYearbookCompareReport(items, 2026, 2025)
  assert.equal(report.sameDayEchoes.length, 1)
  assert.equal(report.sameDayEchoes[0].monthDay, '05-20')
  assert.equal(report.sameDayEchoes[0].totalPhotos, 14)

  const echoes = findSameCalendarDayEchoes(
    items.filter((i) => i.date.startsWith('2026-')),
    items.filter((i) => i.date.startsWith('2025-')),
  )
  assert.equal(echoes.length, 1)

  const qm = computeQuarterlyMomentum(
    items.filter((i) => i.date.startsWith('2026-')),
    items.filter((i) => i.date.startsWith('2025-')),
  )
  assert.equal(qm.length, 4)
  const q2 = qm.find((q) => q.quarter === 'Q2')
  assert.ok(q2 && q2.entriesA === 1 && q2.entriesB === 1)

  const radar = computeYearbookGrowthRadar(report.statsA, report.statsB, report.synergy)
  assert.equal(radar.length, 5)
  assert.ok(radar.every((axis) => axis.scoreA >= 0 && axis.scoreA <= 100))

  const jsonRaw = exportYearbookCompareJson(report)
  const parsed = JSON.parse(jsonRaw)
  assert.equal(parsed.version, 5)
  assert.equal(parsed.sameDayEchoesCount, 1)

  const cmpVue = read('src/components/yearbook/YearbookComparePanel.vue')
  assert.match(cmpVue, /exportYearbookCompareJson/)
  assert.match(cmpVue, /sameDayEchoes/)
})

test('Guestbook Hotlist v4 supports author honor badges, nested thread heat analysis, weekly trends, and JSON snapshot', () => {
  const nowMs = new Date(2026, 11, 13, 12, 0, 0).getTime()
  const messages = [
    { id: 1, nickname: '阿泽', content: '置顶主贴', created_at: nowMs - 2 * 86_400_000 },
    { id: 2, nickname: '阿泽', content: '阿泽二帖', created_at: nowMs - 5 * 86_400_000 },
    { id: 3, nickname: '阿泽', content: '阿泽三帖', created_at: nowMs - 9 * 86_400_000 },
    { id: 4, nickname: '小林', content: '一层回复', created_at: nowMs - 1 * 86_400_000, parent_id: 1 },
    { id: 5, nickname: 'Tangwz', content: '二层嵌套回复', created_at: nowMs - 12 * 3_600_000, parent_id: 4 },
  ]
  const reactions = {
    '1': { '❤️': { count: 5, reacted: true } },
    '4': { '👍': { count: 2, reacted: false } },
  }

  const badges = computeAuthorHonorBadges(messages, reactions, [1], 5)
  assert.equal(badges[0].nickname, '阿泽')
  assert.equal(badges[0].tier, 'legend')
  assert.match(badges[0].badgeLabel, /传奇常客/)

  const threads = analyzeDiscussionThreadTrees(messages, reactions, 5)
  assert.equal(threads.length, 1)
  assert.equal(threads[0].rootId, 1)
  assert.equal(threads[0].totalReplies, 2)
  assert.equal(threads[0].maxDepth, 2)
  assert.equal(threads[0].uniqueRepliers, 2)

  const trend = computeGuestbookWeeklyTrend(messages, reactions, nowMs, 4)
  assert.equal(trend.length, 4)
  assert.equal(trend[3].label, '本周')
  assert.ok(trend[3].engagementScore > 0)

  const pulse = computeGuestbookPulse(messages, reactions, undefined, nowMs)
  const hotTop = rankHotGuestbookMessages(messages.filter((m) => !m.parent_id), { reactions, nowMs })
  const snap = JSON.parse(exportGuestbookHotSnapshotJson(hotTop, pulse, threads, badges))
  assert.equal(snap.version, 5)
  assert.equal(snap.hotThreads.length, 1)

  const hotVue = read('src/components/guestbook/GuestbookHotBoard.vue')
  assert.match(hotVue, /computeAuthorHonorBadges/)
  assert.match(hotVue, /analyzeDiscussionThreadTrees/)
})

test('Todos Reminders v3 supports workdays/biweekly repeat rules, conflict detection, overdue escalation, and streak advancement', () => {
  // Friday 2026-12-11 -> next workday is Monday 2026-12-14
  assert.equal(computeNextRepeatDueAt('2026-12-11T09:30', 'workdays'), '2026-12-14T09:30')
  assert.equal(computeNextRepeatDueAt('2026-12-01T09:30', 'biweekly'), '2026-12-15T09:30')

  const nowMs = new Date('2026-12-13T12:00').getTime()
  assert.equal(resolveEscalationTier(nowMs - 60 * 3_600_000, nowMs, 0, false), 'critical')
  assert.equal(resolveEscalationTier(nowMs - 15 * 3_600_000, nowMs, 0, false), 'warn')
  assert.equal(resolveEscalationTier(nowMs - 2 * 3_600_000, nowMs, 0, false), 'gentle')

  const todos = [
    { id: 1, content: '严重逾期任务', author: 'tangwz', done: false },
    { id: 2, content: '早会A', author: 'tangwz', done: false },
    { id: 3, content: '早会B撞车', author: 'lixq', done: false },
  ]
  const reminders = {
    '1': { dueAt: '2026-12-10T09:00', priority: 'high', repeat: 'workdays', snoozeCount: 3, streakCount: 2 },
    '2': { dueAt: '2026-12-13T15:00', priority: 'medium', repeat: 'biweekly' },
    '3': { dueAt: '2026-12-13T15:15', priority: 'normal', repeat: 'none' },
  }

  const model = buildReminderCenterModel(todos, reminders, nowMs)
  const conflicts = detectReminderScheduleConflicts(model.items, 30)
  assert.equal(conflicts.length, 1)
  assert.equal(conflicts[0].gapMinutes, 15)

  const escalations = evaluateOverdueEscalations(model.items, nowMs)
  assert.equal(escalations.length, 1)
  assert.equal(escalations[0].tier, 'critical')

  const advanced = advanceRecurringReminderWithStreak(reminders['1'], '2026-12-11T09:00', nowMs)
  assert.equal(advanced.streakCount, 3)
  assert.ok(advanced.lastCompletedAt)

  const ics = buildRemindersIcsCalendar(model.items)
  assert.match(ics, /BYDAY=MO,TU,WE,TH,FR/)
  assert.match(ics, /INTERVAL=2/)

  const md = formatReminderBriefingMarkdown(model, nowMs)
  assert.match(md, /智能提醒三期简报/)
  assert.match(md, /早会A/)

  const rcVue = read('src/components/todos/TodosReminderCenter.vue')
  assert.match(rcVue, /detectReminderScheduleConflicts/)
  assert.match(rcVue, /advanceRecurringReminderWithStreak/)
})

test('Hub Search v4 supports exclusion/category/author filters, command macros, currency/unit/color instant converters, and usage frequency boost', () => {
  assert.ok(HUB_COMMAND_MACROS.length >= 3)
  const parsedMacro = parseHubSearchQuery('macro:trip')
  assert.deepEqual(parsedMacro.tokens, ['旅行', '清单'])

  const parsedFilter = parseHubSearchQuery('cat:life author:tangwz -小窝 旅行')
  assert.equal(parsedFilter.categoryFilter, 'life')
  assert.equal(parsedFilter.authorFilter, 'tangwz')
  assert.deepEqual(parsedFilter.excludedTerms, ['小窝'])

  const routes = buildRouteEntries('Tangwz', 'Lixq')
  const actions = buildQuickActionEntries()
  const posts = postsToSearchEntries([
    { slug: 'a1', title: '前端笔记 A', summary: 'S', tags: '前端', author: 'tangwz', created_at: 100, updated_at: 100 },
    { slug: 'a2', title: '前端笔记 B', summary: 'S', tags: '前端', author: 'lixq', created_at: 100, updated_at: 100 },
  ])
  const all = [...routes, ...actions, ...posts]

  // Exclude filter removes matching entries
  const lifeNoNest = searchHubEntriesV2(all, 'cat:life -小窝')
  assert.ok(lifeNoNest.length > 0)
  assert.ok(lifeNoNest.every((e) => e.id !== 'route:nest'))

  // Usage frequency boost prioritizes frequently opened entry on tie
  const usage = recordEntryUsage({}, 'post:a2')
  const rankedWithUsage = searchHubEntriesV2(posts, '前端笔记', { usageCounts: usage })
  assert.equal(rankedWithUsage[0].id, 'post:a2')

  // Currency converter
  const fx = evaluateHubInstantCommand('10000 jpy to cny')
  assert.ok(fx)
  assert.equal(fx.type, 'currency')
  assert.equal(fx.primaryValue, '480.00 CNY')

  // Unit converter
  const unit = evaluateHubInstantCommand('10 km to mi')
  assert.ok(unit)
  assert.equal(unit.type, 'unit')
  assert.match(unit.primaryValue, /6\.21/)

  // Hex color converter
  const color = evaluateHubInstantCommand('#6366f1')
  assert.ok(color)
  assert.equal(color.type, 'color')
  assert.equal(color.primaryValue, 'rgb(99, 102, 241)')

  const cmdVue = read('src/components/HubCommandBar.vue')
  assert.match(cmdVue, /HUB_COMMAND_MACROS/)
  assert.match(cmdVue, /recordEntryUsage/)
  assert.match(cmdVue, /scopeCountMap\[tab\.key\]/)
  assert.match(cmdVue, /hub-search-footer/)
  assert.match(cmdVue, /正在加载文章索引/)
})

test('Visible UI deepening strips are rendered in all five target components', () => {
  assert.match(read('src/components/TravelBudgetCalc.vue'), /travel-budget-health-strip/)
  assert.match(read('src/components/yearbook/YearbookComparePanel.vue'), /yb-cmp-delta-strip/)
  assert.match(read('src/components/guestbook/GuestbookHotBoard.vue'), /gb-hot-momentum-strip/)
  assert.match(read('src/components/todos/TodosReminderCenter.vue'), /rc-rhythm-strip/)
  assert.match(read('src/components/HubCommandBar.vue'), /hub-search-status-strip/)
})
