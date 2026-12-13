import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'

import { ROUTE_BUDGETS } from '../scripts/check-performance-budget.mjs'
import {
  applyBatchCaptionAndTags,
  buildTravelPhotoStorySequence,
  makePhotoUniqueKey,
  summarizeTravelPhotoJourneys,
} from '../src/lib/travel-photo-wall.ts'
import {
  buildGuestbookThreadTree,
  collapseAllDeepBranches,
  expandAllBranches,
  formatMentionPrefix,
  formatQuoteReplySnippet,
  summarizeThreadParticipants,
  toggleBranchId,
} from '../src/lib/guestbook-replies.ts'
import {
  buildFocusDaySummary,
  buildTodosCalendarMonth,
  computeCalendarStreakSummary,
} from '../src/lib/todosCalendar.ts'
import {
  buildHubDataSummary,
  computeHubMilestones,
  exportHubDataJson,
} from '../src/lib/hubDataCards.ts'

async function loadYearbookPrintModule() {
  const ybPath = new URL('../src/lib/yearbook.ts', import.meta.url)
  const ybSrc = readFileSync(ybPath, 'utf8')
  const ybJs = ts.transpileModule(ybSrc, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
    fileName: ybPath.pathname,
  }).outputText
  const ybUrl = `data:text/javascript;base64,${Buffer.from(ybJs, 'utf8').toString('base64')}`

  const ypPath = new URL('../src/lib/yearbook-print.ts', import.meta.url)
  const ypSrc = readFileSync(ypPath, 'utf8').replace("from './yearbook'", `from '${ybUrl}'`)
  const ypJs = ts.transpileModule(ypSrc, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
    fileName: ypPath.pathname,
  }).outputText
  const ypUrl = `data:text/javascript;base64,${Buffer.from(ypJs, 'utf8').toString('base64')}`
  return import(ypUrl)
}

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8')

test('performance budgets remain strictly untouched', () => {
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

test('Travel Photo Wall v4: story sequence, journey transitions, and batch caption/tag helper', () => {
  const items = [
    {
      id: 'p1',
      placeId: 1,
      placeName: '鼓浪屿',
      city: '厦门',
      visitedOn: '2026-04-01',
      author: 'tangwz',
      caption: '海风',
      tags: ['看海'],
      season: 'spring',
      dataUrl: 'data:image/jpeg;base64,AAA',
    },
    {
      id: 'p2',
      placeId: 2,
      placeName: '西湖',
      city: '杭州',
      visitedOn: '2026-05-10',
      author: 'lixq',
      caption: '荷花',
      tags: ['散步'],
      season: 'spring',
      dataUrl: 'data:image/jpeg;base64,BBB',
    },
  ]

  const story = buildTravelPhotoStorySequence(items, { order: 'chronological' })
  assert.equal(story.length, 2)
  assert.equal(story[0].photo.city, '厦门')
  assert.equal(story[1].photo.city, '杭州')

  const journeys = summarizeTravelPhotoJourneys(items)
  assert.equal(journeys.visitedCities.length, 2)
  assert.equal(journeys.totalTransitions, 1)
  assert.equal(journeys.legs[0].fromCity, '厦门')
  assert.equal(journeys.legs[0].toCity, '杭州')

  const updated = applyBatchCaptionAndTags(items, [makePhotoUniqueKey(items[0])], {
    captionSuffix: '日落',
    addTags: ['日落'],
  })
  assert.ok(updated[0].caption.includes('日落'))
  assert.ok(updated[0].tags.includes('日落'))

  const vueSrc = read('src/components/travel/TravelPhotoWall.vue')
  assert.match(vueSrc, /buildTravelPhotoStorySequence/)
  assert.match(vueSrc, /summarizeTravelPhotoJourneys/)
})

test('Yearbook Print v3: coverStyle, columnLayout, bleed marks, and TOC generation', async () => {
  const {
    buildPrintableYearbookHtml,
    buildYearbookPrintToc,
    estimateYearbookPrintPagination,
    normalizeYearbookPrintConfig,
  } = await loadYearbookPrintModule()
  const cfg = normalizeYearbookPrintConfig({
    coverStyle: 'editorial',
    columnLayout: 'two-column',
    includeBleedMarks: true,
  })
  assert.equal(cfg.coverStyle, 'editorial')
  assert.equal(cfg.columnLayout, 'two-column')
  assert.equal(cfg.includeBleedMarks, true)

  const records = [
    {
      id: 'm1',
      source: 'moment',
      date: '2026-05-20',
      title: '三周年纪念',
      content: '一起看海',
      author: 'Tangwz',
      photos: [],
    },
    {
      id: 'p1',
      source: 'post',
      date: '2026-06-01',
      title: '夏夜随笔',
      content: '微风与星光',
      author: 'Lixq',
      photos: [],
    },
  ]

  const toc = buildYearbookPrintToc(records, cfg)
  assert.equal(toc.length, 2)
  assert.equal(toc[0].index, 1)
  assert.ok(toc[0].estimatedPage >= 1)

  const est = estimateYearbookPrintPagination(records, cfg)
  assert.ok(est.estimatedPages >= 2)

  const html = buildPrintableYearbookHtml(
    { year: 2026, title: '2026 年鉴', names: ['Tangwz', 'Lixq'], records },
    cfg,
  )
  assert.ok(html.includes('cover-editorial'))
  assert.ok(html.includes('two-column'))
  assert.ok(html.includes('with-bleed'))

  const panelSrc = read('src/components/yearbook/YearbookPrintPanel.vue')
  assert.match(panelSrc, /coverStyle/)
  assert.match(panelSrc, /columnLayout/)
  assert.match(panelSrc, /includeBleedMarks/)
})

test('Guestbook Nested v4: branch collapse/expand, quote-reply, and participant summary', () => {
  const messages = [
    { id: 1, nickname: '访客A', content: '主楼留言', created_at: 1_000_000, parent_id: null },
    { id: 2, nickname: 'Tangwz', content: '一层回复', created_at: 1_100_000, parent_id: 1 },
    { id: 3, nickname: '访客A', content: '二层嵌套', created_at: 1_200_000, parent_id: 2 },
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const collapsed = collapseAllDeepBranches(tree, 1)
  assert.ok(collapsed.has(2))

  const toggled = toggleBranchId(collapsed, 2)
  assert.ok(!toggled.has(2))

  assert.equal(expandAllBranches().size, 0)
  assert.equal(formatMentionPrefix('Tangwz'), '@Tangwz ')
  const snippet = formatQuoteReplySnippet({ nickname: 'Tangwz', content: '一层回复' })
  assert.ok(snippet.includes('@Tangwz') && snippet.includes('一层回复'))

  const participants = summarizeThreadParticipants(messages, 1)
  assert.ok(participants.some((p) => p.nickname === 'Tangwz' && p.replyCount === 1))

  const nodeSrc = read('src/components/guestbook/GuestbookThreadNode.vue')
  assert.match(nodeSrc, /collapseAllDeepBranches/)
  assert.match(nodeSrc, /expandAllBranches/)
})

test('Todos Calendar v3: streak summary and focus-day summary', () => {
  const todos = [
    { id: 1, content: '任务一', done: true, author: 'tangwz', created_at: Date.UTC(2026, 11, 10) },
    { id: 2, content: '任务二', done: false, author: 'lixq', created_at: Date.UTC(2026, 11, 11) },
  ]
  const reminders = {
    1: { dueAt: '2026-12-10T10:00', priority: 'normal' },
    2: { dueAt: '2026-12-11T10:00', priority: 'high' },
  }
  const month = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    todos,
    reminders,
    nowMs: Date.UTC(2026, 11, 12, 8, 0, 0),
  })

  const streak = computeCalendarStreakSummary(month)
  assert.ok(streak.longestActiveStreak >= 0)
  assert.ok(streak.totalCompletedActions >= 1)

  const focusDay = month.weeks.flat().find((d) => d.dateKey === '2026-12-11')
  assert.ok(focusDay)
  const focus = buildFocusDaySummary(focusDay)
  assert.equal(focus.dateKey, '2026-12-11')
  assert.ok(focus.recommendedAction.length > 0)

  const calSrc = read('src/components/todos/TodosCalendarView.vue')
  assert.match(calSrc, /computeCalendarStreakSummary/)
  assert.match(calSrc, /buildFocusDaySummary/)
})

test('Hub Data Cards v3: milestones countdown and JSON snapshot export', () => {
  const report = buildHubDataSummary({
    anniversary: '2023-05-20',
    blogSince: '2026-10-24',
    nowMs: Date.UTC(2026, 11, 13),
    posts: [{ slug: 'p1', title: 'Hello', author: 'tangwz', created_at: Date.UTC(2026, 11, 10) }],
    guestbook: [{ id: 1, nickname: 'A', content: 'Hi', created_at: Date.UTC(2026, 11, 11) }],
    wishes: [{ id: 1, done: true }],
    devices: [{ id: 'tangwz-pc', name: 'PC', online: true, author: 'tangwz' }],
  })

  const milestones = computeHubMilestones(report, { anniversary: '2023-05-20', nowMs: Date.UTC(2026, 11, 13) })
  assert.ok(milestones.length >= 2)
  assert.ok(milestones.every((m) => m.remainingDays >= 0))

  const jsonRaw = exportHubDataJson(report, { anniversary: '2023-05-20', nowMs: Date.UTC(2026, 11, 13) })
  const parsed = JSON.parse(jsonRaw)
  assert.equal(parsed.version, 3)
  assert.ok(Array.isArray(parsed.milestones))

  const hubSrc = read('src/components/HubDataCards.vue')
  assert.match(hubSrc, /computeHubMilestones/)
  assert.match(hubSrc, /exportHubDataJson/)
})
