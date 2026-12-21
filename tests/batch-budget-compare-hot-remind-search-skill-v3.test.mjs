import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  BUDGET_CATEGORIES,
  BUDGET_CURRENCIES,
  BUDGET_TEMPLATES,
  getBudgetStorageKey,
  convertToCny,
  normalizeBudgetItem,
  summarizeBudget,
  computeBudgetSettlement,
  formatBudgetMarkdownReport,
} from '../src/lib/travel-budget.ts'

import {
  buildSeasonalComparison,
  computeAuthorSynergy,
  compareYearlyTopics,
  buildYearbookCompareReport,
  formatYearbookCompareMarkdown,
} from '../src/lib/yearbook-compare.ts'

import {
  buildReminderCenterModel,
  sortReminderCenterItems,
  computePresetDueAt,
  batchSnoozeOverdueReminders,
  isWithinQuietHours,
  buildRemindersIcsCalendar,
} from '../src/lib/todoReminders.ts'

test('travel-budget v3 supports multi-currency conversion, split modes, AA settlement, category alerts, and markdown report', () => {
  assert.equal(BUDGET_CATEGORIES.length, 6)
  assert.ok(BUDGET_CURRENCIES.some((c) => c.code === 'JPY'))
  assert.ok(BUDGET_TEMPLATES.length >= 3)
  assert.equal(getBudgetStorageKey(9), 'tangwz:travel-budget:9')
  assert.equal(getBudgetStorageKey(null), 'tangwz:travel-budget:draft')

  // 10000 JPY at 0.048 = 480 CNY
  assert.equal(convertToCny(10000, 'JPY'), 480)
  // Custom rate override
  assert.equal(convertToCny(100, 'USD', 7.1), 710)

  const items = [
    normalizeBudgetItem({
      id: 'b1',
      name: '新干线车票',
      category: '交通',
      estimated: 10000,
      actual: 10000,
      currency: 'JPY',
      payer: 'tangwz',
      splitMode: 'aa',
      dayIndex: 1,
      paid: true,
    }),
    normalizeBudgetItem({
      id: 'b2',
      name: '温泉酒店',
      category: '住宿',
      estimated: 1200,
      actual: 1200,
      currency: 'CNY',
      payer: 'lixq',
      splitMode: 'aa',
      dayIndex: 1,
      paid: true,
    }),
    normalizeBudgetItem({
      id: 'b3',
      name: '相机镜头滤镜',
      category: '购物',
      estimated: 300,
      actual: 320,
      currency: 'CNY',
      payer: 'tangwz',
      splitMode: 'payer_only',
      dayIndex: 2,
      paid: false,
    }),
  ]

  const summary = summarizeBudget(items, 1800, 2, { 住宿: 1000 })
  // 480 + 1200 + 320 = 2000
  assert.equal(summary.totalActual, 2000)
  assert.equal(summary.paidTotal, 1680)
  assert.equal(summary.unpaidTotal, 320)
  assert.equal(summary.isOverBudget, true)
  assert.ok(summary.alertCategories.includes('住宿'))

  const settlement = computeBudgetSettlement(items, ['Tangwz', 'Lixq'])
  // Tangwz paid 480 + 320 = 800; Lixq paid 1200
  // Tangwz share = 240 + 600 + 320 = 1160; Lixq share = 240 + 600 = 840
  // Net: Tangwz paid 800 < 1160, so Tangwz owes Lixq 360
  assert.equal(settlement.tangwzPaid, 800)
  assert.equal(settlement.lixqPaid, 1200)
  assert.equal(settlement.tangwzShare, 1160)
  assert.equal(settlement.lixqShare, 840)
  assert.equal(settlement.from, 'Tangwz')
  assert.equal(settlement.to, 'Lixq')
  assert.equal(settlement.amount, 360)
  assert.match(settlement.settlementText, /Tangwz 需转给 Lixq ¥360\.00/)

  const md = formatBudgetMarkdownReport('关西秋日漫游', items, 1800, 2)
  assert.match(md, /# 关西秋日漫游 · 旅行预算账单/)
  assert.match(md, /双人 AA 结算单/)
  assert.match(md, /新干线车票/)
})

test('yearbook-compare v3 computes seasonal shifts, author synergy index, topic evolution, and markdown export', () => {
  const items = [
    { date: '2026-04-10', source: 'diary', photoCount: 3, author: 'tangwz', title: '青岛看海 #旅行', excerpt: '春天的海风与栈桥散步' },
    { date: '2026-04-18', source: 'album', photoCount: 5, author: 'lixq', title: '八大关落日 #旅行', excerpt: '一起看海拍了很多胶片' },
    { date: '2026-05-12', source: 'moment', photoCount: 2, author: 'tangwz', title: '露营野餐 #周末', excerpt: '草坪咖啡与飞盘' },
    { date: '2025-04-05', source: 'diary', photoCount: 2, author: 'lixq', title: '去年看海 #旅行', excerpt: '第一次去海边小镇' },
    { date: '2025-10-20', source: 'daily', photoCount: 1, author: 'tangwz', title: '秋日桂花糕', excerpt: '满陇桂雨的甜香' },
  ]

  const report = buildYearbookCompareReport(items, 2026, 2025)
  assert.equal(report.seasonal.length, 4)
  const spring = report.seasonal.find((s) => s.season === 'spring')
  assert.ok(spring)
  assert.equal(spring.countA, 3)
  assert.equal(spring.countB, 1)
  assert.equal(spring.photosA, 10)
  assert.equal(spring.delta, 2)

  assert.equal(report.synergy.coActiveMonthsA, 1) // 2026-04 has both tangwz and lixq
  assert.equal(report.synergy.longestStreakA, 2) // April & May
  assert.ok(report.synergy.balanceScoreA > 0)
  assert.equal(report.synergy.photoDensityA, 3.3)

  assert.ok(report.topics.sharedTopics.some((t) => t.token === '#旅行' || t.token === '看海'))
  assert.ok(report.topics.emergingInA.some((t) => t.token === '#周末' || t.token === '露营野餐'))
  assert.ok(report.topics.fadingFromB.some((t) => t.token === '秋日桂花糕' || t.token === '满陇桂雨'))
  assert.ok(report.insightHighlights.length >= 3)

  const md = formatYearbookCompareMarkdown(report)
  assert.match(md, /# 2026 vs 2025 年度深度对比报告/)
  assert.match(md, /四季节律对照/)
  assert.match(md, /共创默契指标/)
})

test('todoReminders v2 supports smart presets, batch overdue snooze, quiet hours, sort modes, and RFC5545 ICS export', () => {
  const nowMs = new Date(2026, 11, 12, 10, 0, 0).getTime()
  const todos = [
    { id: 1, content: '逾期买礼物', author: 'tangwz', done: false },
    { id: 2, content: '马上开会预警', author: 'lixq', done: false },
    { id: 3, content: '每周健身打卡', author: 'tangwz', done: false },
  ]
  const reminders = {
    '1': { dueAt: '2026-12-11T18:00', priority: 'normal', repeat: 'none', snoozeCount: 1 },
    '2': { dueAt: '2026-12-12T10:20', priority: 'high', repeat: 'none', leadMinutes: 30, note: '带笔记本', category: '工作' },
    '3': { dueAt: '2026-12-15T19:00', priority: 'medium', repeat: 'weekly', leadMinutes: 15 },
  }

  const model = buildReminderCenterModel(todos, reminders, nowMs, { sortMode: 'priorityDesc' })
  assert.equal(model.summary.overdueCount, 1)
  assert.equal(model.summary.dueSoonCount, 1)
  assert.equal(model.summary.recurringCount, 1)
  assert.equal(model.items[0].id, 2) // high priority first under priorityDesc
  assert.equal(model.items[0].isDueSoon, true)

  const sortedByDue = sortReminderCenterItems(model.items, 'dueAsc')
  assert.equal(sortedByDue[0].id, 1)

  const tonight = computePresetDueAt('tonight_20', nowMs)
  assert.equal(tonight, '2026-12-12T20:00')

  const batched = batchSnoozeOverdueReminders(reminders, [1], 'tomorrow9am', nowMs)
  assert.equal(batched['1'].dueAt, '2026-12-13T09:00')
  assert.equal(batched['1'].snoozeCount, 2)

  // Quiet hours 23:00 -> 08:00
  const nightMs = new Date(2026, 11, 12, 23, 30, 0).getTime()
  const dayMs = new Date(2026, 11, 12, 14, 0, 0).getTime()
  assert.equal(isWithinQuietHours(nightMs, { enabled: true, startHour: 23, endHour: 8 }), true)
  assert.equal(isWithinQuietHours(dayMs, { enabled: true, startHour: 23, endHour: 8 }), false)
  assert.equal(isWithinQuietHours(nightMs, { enabled: false, startHour: 23, endHour: 8 }), false)

  const ics = buildRemindersIcsCalendar(model.items, '双人待办日历')
  assert.match(ics, /BEGIN:VCALENDAR/)
  assert.match(ics, /SUMMARY:马上开会预警/)
  assert.match(ics, /RRULE:FREQ=WEEKLY/)
  assert.match(ics, /TRIGGER:-PT30M/)
})
