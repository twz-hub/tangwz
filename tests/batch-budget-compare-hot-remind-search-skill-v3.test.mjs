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
  scoreGuestbookMessage,
  rankHotGuestbookMessages,
  summarizeReactionLeaderboard,
  computeGuestbookPulse,
  formatGuestbookHotReport,
} from '../src/lib/guestbook-hot.ts'

import {
  buildReminderCenterModel,
  sortReminderCenterItems,
  computePresetDueAt,
  batchSnoozeOverdueReminders,
  isWithinQuietHours,
  buildRemindersIcsCalendar,
} from '../src/lib/todoReminders.ts'

import {
  buildRouteEntries,
  buildQuickActionEntries,
  postsToSearchEntries,
  isSubsequenceMatch,
  computeFuzzyTokenScore,
  searchHubEntriesV2,
  sortHubSearchEntries,
  evaluateHubInstantCommand,
  togglePinnedQuery,
} from '../src/lib/hubSearch.ts'

import {
  DEFAULT_SKILL_NODES,
  buildSkillRadarMetrics,
  computeRadarPolygonPoints,
  computeOwnerSkillSynergy,
  extractProjectStacks,
  filterSkillNodes,
  formatSkillMatrixMarkdown,
} from '../src/lib/aboutSkillGraph.ts'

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

test('guestbook-hot v3 supports multi-dimensional ranking, emoji leaderboard, community pulse, and hotlist report', () => {
  const nowMs = new Date(2026, 11, 12, 20, 0, 0).getTime()
  const messages = [
    { id: 1, nickname: '阿泽', content: '祝你们永远开心 [比心] #祝福', created_at: nowMs - 20 * 86_400_000 },
    { id: 2, nickname: '小林', content: '新发的热门留言！Three.js 小窝太惊艳了 #小窝', created_at: nowMs - 1 * 86_400_000 },
    { id: 3, nickname: '路人甲', content: '盖楼讨论帖', created_at: nowMs - 10 * 86_400_000 },
    { id: 4, nickname: 'Tangwz', content: '回复路人甲 1', created_at: nowMs - 9 * 86_400_000, parent_id: 3 },
    { id: 5, nickname: 'Lixq', content: '回复路人甲 2', created_at: nowMs - 8 * 86_400_000, parent_id: 3 },
    { id: 6, nickname: '访客C', content: '回复路人甲 3', created_at: nowMs - 7 * 86_400_000, parent_id: 3 },
  ]
  const repliesByParent = new Map([
    [3, [messages[3], messages[4], messages[5]]],
  ])
  const reactions = {
    '1': { '❤️': { count: 6, reacted: true }, '🎉': { count: 2, reacted: false } },
    '2': { '🔥': { count: 4, reacted: true }, '❤️': { count: 2, reacted: false } },
    '3': { '👍': { count: 1, reacted: false } },
  }

  const rootMsgs = messages.filter((m) => !m.parent_id)
  const byReactions = rankHotGuestbookMessages(rootMsgs, {
    reactions,
    repliesByParent,
    dimension: 'reactions',
    nowMs,
  })
  assert.equal(byReactions[0].message.id, 1)
  assert.equal(byReactions[0].reactionCount, 8)
  assert.equal(byReactions[0].topEmojis[0].emoji, '❤️')

  const byReplies = rankHotGuestbookMessages(rootMsgs, {
    reactions,
    repliesByParent,
    dimension: 'replies',
    nowMs,
  })
  assert.equal(byReplies[0].message.id, 3)
  assert.equal(byReplies[0].replyCount, 3)

  const byRising = rankHotGuestbookMessages(rootMsgs, {
    reactions,
    repliesByParent,
    dimension: 'rising',
    nowMs,
  })
  assert.equal(byRising[0].message.id, 2)
  assert.ok(byRising[0].risingScore > 0)

  const emojiBoard = summarizeReactionLeaderboard(rootMsgs, reactions, 5)
  assert.equal(emojiBoard[0].emoji, '❤️')
  assert.equal(emojiBoard[0].count, 8)
  assert.equal(emojiBoard[0].messageCount, 2)

  const pulse = computeGuestbookPulse(messages, reactions, repliesByParent, nowMs)
  assert.equal(pulse.totalMessages, 6)
  assert.equal(pulse.totalReactions, 15)
  assert.equal(pulse.totalReplies, 3)
  assert.equal(pulse.interactionRatePct, 100)

  const reportText = formatGuestbookHotReport(byReactions, pulse, [{ topic: '#小窝', count: 1 }])
  assert.match(reportText, /留言板热榜速报/)
  assert.match(reportText, /#小窝/)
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

test('hubSearch v3 supports pinyin/alias/subsequence fuzzy matching, instant math/date commands, sorting, and pinned queries', () => {
  assert.equal(isSubsequenceMatch('情侣册', '情侣年度回忆册'), true)
  assert.equal(isSubsequenceMatch('旅预', '旅行预算'), true)
  assert.equal(isSubsequenceMatch('无关', '情侣年度回忆册'), false)

  const routes = buildRouteEntries('Tangwz', 'Lixq')
  const actions = buildQuickActionEntries()
  const posts = postsToSearchEntries([
    { slug: 'p1', title: '旧文章', summary: 'A', tags: '前端', author: 'tangwz', created_at: 100, updated_at: 100 },
    { slug: 'p2', title: '新文章', summary: 'B', tags: '前端', author: 'lixq', created_at: 500, updated_at: 500 },
  ])
  const all = [...routes, ...actions, ...posts]

  // Pinyin initials lookup: 'qlkj' -> 情侣空间, 'hyc' -> 年度回忆册
  const qlHits = searchHubEntriesV2(all, 'qlkj')
  assert.ok(qlHits.some((e) => e.id === 'route:love'))

  const hycHits = searchHubEntriesV2(all, 'hyc')
  assert.ok(hycHits.some((e) => e.id === 'route:memories'))

  // Subsequence match: '回忆册' or '年册' -> 年度回忆册
  const subHits = searchHubEntriesV2(all, '年册')
  assert.ok(subHits.some((e) => e.id === 'route:memories'))
  assert.ok(computeFuzzyTokenScore(routes.find((r) => r.id === 'route:memories'), '年册').score > 0)

  // Sort by newest
  const newestPosts = sortHubSearchEntries(posts, 'newest')
  assert.equal(newestPosts[0].id, 'post:p2')

  // Instant math calculator
  const mathAns = evaluateHubInstantCommand('= (120 + 80) * 2.5')
  assert.ok(mathAns)
  assert.equal(mathAns.type, 'math')
  assert.equal(mathAns.primaryValue, '= 500')
  assert.equal(mathAns.copyText, '500')

  // Instant anniversary counter
  const nowMs = Date.UTC(2026, 11, 12, 8, 0, 0)
  const loveAns = evaluateHubInstantCommand('纪念日', { anniversary: '2024-05-20', nowMs })
  assert.ok(loveAns)
  assert.equal(loveAns.type, 'anniversary')
  assert.match(loveAns.primaryValue, /\d+ 天/)

  const dateAns = evaluateHubInstantCommand('date:2026-12-31', { nowMs })
  assert.ok(dateAns)
  assert.equal(dateAns.type, 'date')

  // Pinned queries toggle
  const pins1 = togglePinnedQuery([], '  #前端 笔记 ')
  assert.deepEqual(pins1, ['#前端 笔记'])
  const pins2 = togglePinnedQuery(pins1, '#前端 笔记')
  assert.deepEqual(pins2, [])
})

test('aboutSkillGraph v3 computes 4-domain radar metrics, SVG polygon points, owner synergy, project stack inspector, and markdown export', () => {
  const radar = buildSkillRadarMetrics(DEFAULT_SKILL_NODES)
  assert.equal(radar.length, 4)
  assert.ok(radar.every((axis) => axis.avgLevel > 0 && axis.tangwzAvg > 0 && axis.lixqAvg > 0))

  const poly = computeRadarPolygonPoints(radar.map((a) => a.avgLevel))
  assert.equal(poly.split(' ').length, 4)

  const synergy = computeOwnerSkillSynergy(DEFAULT_SKILL_NODES)
  assert.equal(synergy.domainCoveragePct, 100)
  assert.ok(synergy.complementarityScore >= 80)
  assert.ok(synergy.totalProjects >= 5)
  assert.ok(synergy.topSharedSkills.includes('Three.js'))

  const stacks = extractProjectStacks(DEFAULT_SKILL_NODES)
  assert.ok(stacks.length >= 5)
  const nestStack = stacks.find((s) => s.projectName.includes('/nest'))
  assert.ok(nestStack)
  assert.ok(nestStack.skillIds.includes('three'))

  const filteredByProj = filterSkillNodes(DEFAULT_SKILL_NODES, {
    project: '我们的小窝 (/nest)',
    query: 'Three',
  })
  assert.equal(filteredByProj.length, 1)
  assert.equal(filteredByProj[0].id, 'three')

  const md = formatSkillMatrixMarkdown(DEFAULT_SKILL_NODES)
  assert.match(md, /# Tangwz & Lixq 全站技术栈与技能矩阵/)
  assert.match(md, /Cloudflare Workers/)
})
