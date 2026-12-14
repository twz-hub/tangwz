import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  inferSeason,
  computeTripDurationDays,
  buildTravelFootprintStats,
  formatFootprintReportText,
} from '../src/lib/travel-footprint-stats.ts'

import {
  extractSlideshowMonth,
  formatSlideshowMonthLabel,
  filterSlideshowEntries,
  flattenSlideshowFrames,
  groupSlideshowChapters,
  computeSlideshowProgress,
} from '../src/lib/yearbook-slideshow.ts'

import {
  buildGuestbookThreadTree,
  flattenThreadReplies,
  summarizeGuestbookThread,
  extractReplyTargetContext,
} from '../src/lib/guestbook-replies.ts'

import {
  toLocalDateKey,
  extractTimeLabel,
  stepYearMonth,
  buildTodosCalendarMonth,
  getDayAgenda,
} from '../src/lib/todosCalendar.ts'

import {
  buildRouteEntries,
  buildQuickActionEntries,
  postsToSearchEntries,
  parseHubSearchQuery,
  searchHubEntriesV2,
  highlightSearchMatch,
  extractPopularPostTags,
  recordSearchHistory,
} from '../src/lib/hubSearch.ts'

import {
  DEFAULT_TIMELINE_MILESTONES,
  filterMilestones,
  getTimelineStats,
  extractTimelineHighlightTags,
  buildTimelinePhaseGroups,
  compareTimelineMilestones,
  formatTimelineMarkdown,
} from '../src/lib/aboutTimeline.ts'

test('travel footprint stats v2 computes seasonal breakdown, yearly trend, author breakdown, top cities, milestones, and report text', () => {
  assert.equal(inferSeason('2026-04-12'), 'spring')
  assert.equal(inferSeason('2026-07-20'), 'summer')
  assert.equal(inferSeason('2026-10-03'), 'autumn')
  assert.equal(inferSeason('2026-12-25'), 'winter')
  assert.equal(inferSeason('invalid'), null)

  assert.equal(computeTripDurationDays('2026-10-01', '2026-10-05'), 5)
  assert.equal(computeTripDurationDays('2026-10-05', '2026-10-01'), 1)

  const trips = [
    {
      id: 1,
      author: 'tangwz',
      title: '京都枫叶行',
      destination: '杭州',
      start_date: '2025-11-10',
      end_date: '2025-11-14',
      status: 'completed',
      itinerary: [],
      checklist: [],
      journal_id: null,
      version: 1,
      created_at: 1,
      updated_at: 1,
    },
    {
      id: 2,
      author: 'lixq',
      title: '海边跨年',
      destination: '厦门',
      start_date: '2026-04-02',
      end_date: '2026-04-04',
      status: 'planning',
      itinerary: [],
      checklist: [],
      journal_id: null,
      version: 1,
      created_at: 2,
      updated_at: 2,
    },
  ]

  const places = [
    {
      id: 10,
      author: 'tangwz',
      name: '西湖日落',
      city: '杭州',
      visited_on: '2025-11-11',
      note_preview: '好看',
      cover_photo: null,
      photo_count: 3,
      created_at: 10,
      updated_at: 10,
    },
    {
      id: 11,
      author: 'lixq',
      name: '鼓浪屿漫步',
      city: '厦门',
      visited_on: '2026-04-03',
      note_preview: '海风',
      cover_photo: null,
      photo_count: 2,
      created_at: 11,
      updated_at: 11,
    },
  ]

  const stats = buildTravelFootprintStats(trips, places)
  assert.equal(stats.totalTrips, 2)
  assert.equal(stats.completedTrips, 1)
  assert.equal(stats.planningTrips, 1)
  assert.equal(stats.totalTripDays, 8)
  assert.equal(stats.totalPlaces, 2)
  assert.equal(stats.totalCities, 2)
  assert.equal(stats.totalPhotos, 5)
  assert.deepEqual(stats.availableYears, ['2026', '2025'])
  assert.equal(stats.yearlyTrend.length, 2)
  assert.equal(stats.milestones.longestTrip?.days, 5)
  assert.equal(stats.milestones.firstFootprint?.date, '2025-11-10')
  assert.equal(stats.milestones.latestFootprint?.date, '2026-04-03')
  assert.equal(stats.authorBreakdown.tangwz.trips, 1)
  assert.equal(stats.authorBreakdown.lixq.places, 1)

  const filtered2026 = buildTravelFootprintStats(trips, places, { year: '2026', author: 'lixq' })
  assert.equal(filtered2026.totalTrips, 1)
  assert.equal(filtered2026.totalPlaces, 1)
  assert.equal(filtered2026.totalPhotos, 2)

  const report = formatFootprintReportText(stats, ['Tangwz', 'Lixq'])
  assert.match(report, /旅行足迹统计报告 · Tangwz & Lixq/)
  assert.match(report, /行程 2 次/)
  assert.match(report, /点亮 2 座城市/)
})

test('yearbook slideshow v2 filters entries, expands multi-photo frames, groups chapters, and computes progress', () => {
  assert.equal(extractSlideshowMonth('2026-05-19'), '2026-05')
  assert.equal(formatSlideshowMonthLabel('2026-05'), '5月')

  const entries = [
    {
      id: 'm1',
      title: '春日野餐',
      date: '2026-03-15',
      authorLabel: 'Tangwz',
      summary: '在公园晒太阳',
      images: ['data:image/png;base64,a', 'data:image/png;base64,b'],
    },
    {
      id: 'm2',
      title: '纯文字日记',
      date: '2026-05-20',
      authorLabel: 'Lixq',
      summary: '纪念日快乐',
      images: [],
    },
  ]

  const onlyPhotos = filterSlideshowEntries(entries, { onlyWithPhotos: true })
  assert.equal(onlyPhotos.length, 1)
  assert.equal(onlyPhotos[0].id, 'm1')

  const byMonth = filterSlideshowEntries(entries, { month: '2026-05' })
  assert.equal(byMonth.length, 1)
  assert.equal(byMonth[0].id, 'm2')

  const framesExpanded = flattenSlideshowFrames(entries, true)
  assert.equal(framesExpanded.length, 3)
  assert.equal(framesExpanded[0].frameKey, 'm1#0')
  assert.equal(framesExpanded[1].frameKey, 'm1#1')
  assert.equal(framesExpanded[1].totalPhotosInEntry, 2)
  assert.equal(framesExpanded[2].frameKey, 'm2#0')

  const framesCollapsed = flattenSlideshowFrames(entries, false)
  assert.equal(framesCollapsed.length, 2)

  const chapters = groupSlideshowChapters(entries)
  assert.equal(chapters.length, 2)
  assert.equal(chapters[0].label, '3月')
  assert.equal(chapters[1].label, '5月')

  assert.deepEqual(computeSlideshowProgress(1, 4), { current: 2, total: 4, percentage: 50 })
  assert.deepEqual(computeSlideshowProgress(0, 0), { current: 0, total: 0, percentage: 0 })
})

test('guestbook nested replies v2 builds deep thread tree, flattens with branch collapse and sort, summarizes thread, and extracts context chain', () => {
  const messages = [
    { id: 1, nickname: 'Alice', content: '主楼留言内容', created_at: 1000, parent_id: null },
    { id: 2, nickname: 'Bob', content: '二楼回复主楼', created_at: 2000, parent_id: 1 },
    { id: 3, nickname: 'Alice', content: '三楼楼主回复二楼', created_at: 3000, parent_id: 2 },
    { id: 4, nickname: 'Carol', content: '四楼回复三楼', created_at: 4000, parent_id: 3 },
  ]

  const tree = buildGuestbookThreadTree(messages, 1)
  assert.equal(tree.length, 1)
  assert.equal(tree[0].message.id, 2)
  assert.equal(tree[0].depth, 1)
  assert.equal(tree[0].floorNumber, 1)
  assert.equal(tree[0].children[0].message.id, 3)
  assert.equal(tree[0].children[0].depth, 2)
  assert.equal(tree[0].children[0].replyToNickname, 'Bob')

  const flatAll = flattenThreadReplies(tree, { maxVisualDepth: 2 })
  assert.equal(flatAll.length, 3)
  assert.equal(flatAll[2].depth, 3)
  assert.equal(flatAll[2].visualDepth, 2)

  const flatCollapsed = flattenThreadReplies(tree, { collapseIds: new Set([2]) })
  assert.equal(flatCollapsed.length, 1)
  assert.equal(flatCollapsed[0].isCollapsedBranch, true)
  assert.equal(flatCollapsed[0].hiddenDescendantCount, 2)

  const summary = summarizeGuestbookThread(messages, 1)
  assert.equal(summary.totalReplies, 3)
  assert.equal(summary.maxDepth, 3)
  assert.equal(summary.participantCount, 3)
  assert.equal(summary.hasSubThreads, true)

  const ctx = extractReplyTargetContext(messages, 4)
  assert.ok(ctx)
  assert.equal(ctx.root.id, 1)
  assert.equal(ctx.target.id, 4)
  assert.deepEqual(ctx.chain.map((m) => m.id), [1, 2, 3, 4])
})

test('todos calendar builds 42-day month grid, maps due/created/habit items, and computes summary and day agenda', () => {
  assert.equal(toLocalDateKey('2026-12-15'), '2026-12-15')
  assert.equal(extractTimeLabel('2026-12-15T14:30'), '14:30')
  assert.deepEqual(stepYearMonth(2026, 12, 1), { year: 2027, month: 1 })
  assert.deepEqual(stepYearMonth(2026, 1, -1), { year: 2025, month: 12 })

  const nowMs = new Date(2026, 11, 12, 12, 0, 0).getTime()
  const todos = [
    { id: 1, author: 'tangwz', content: '买圣诞树', done: false, created_at: nowMs },
    { id: 2, author: 'lixq', content: '订餐厅', done: false, created_at: nowMs },
    { id: 3, author: 'tangwz', content: '寄明信片', done: true, created_at: nowMs },
  ]
  const reminders = {
    '1': { dueAt: '2026-12-10T10:00', priority: 'high' },
    '2': { dueAt: '2026-12-24T19:00', priority: 'medium' },
  }
  const habits = [{ id: 'h1', name: '早睡', dates: ['2026-12-12', '2026-12-24'] }]

  const model = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    todos,
    reminders,
    habits,
    nowMs,
    includeUnscheduledByCreated: true,
  })

  assert.equal(model.cells.length, 42)
  assert.equal(model.weeks.length, 6)
  assert.equal(model.summary.totalScheduledInMonth, 3)
  assert.equal(model.summary.pendingInMonth, 2)
  assert.equal(model.summary.doneInMonth, 1)
  assert.equal(model.summary.overdueInMonth, 1)
  assert.equal(model.summary.habitCheckinTotal, 2)

  const dec10 = getDayAgenda(model, '2026-12-10')
  assert.ok(dec10)
  assert.equal(dec10.overdueCount, 1)
  assert.equal(dec10.items[0].timeLabel, '10:00')

  const dec24 = getDayAgenda(model, '2026-12-24')
  assert.ok(dec24)
  assert.deepEqual(dec24.habitCheckins, ['早睡'])
})

test('hub search v2 parses scope/tag prefixes, ranks multi-token queries, highlights segments safely, and manages history', () => {
  const parsedAction = parseHubSearchQuery('> 极简')
  assert.equal(parsedAction.scope, 'action')
  assert.equal(parsedAction.cleanQuery, '极简')

  const parsedTag = parseHubSearchQuery('post: #vue 笔记')
  assert.equal(parsedTag.scope, 'post')
  assert.equal(parsedTag.tagFilter, 'vue')
  assert.deepEqual(parsedTag.tokens, ['笔记'])

  const routes = buildRouteEntries('Tangwz', 'Lixq')
  const actions = buildQuickActionEntries()
  const posts = [
    { slug: 'vue-guide', title: 'Vue 3 液态玻璃实践笔记', summary: '手写毛玻璃组件', tags: 'Vue, CSS, 前端', author: 'tangwz', created_at: 100, updated_at: 200 },
  ]
  const allEntries = [...routes, ...actions, ...postsToSearchEntries(posts)]

  const actionHits = searchHubEntriesV2(allEntries, '> 极简')
  assert.ok(actionHits.length > 0)
  assert.equal(actionHits[0].kind, 'action')

  const tagHits = searchHubEntriesV2(allEntries, '#vue 笔记')
  assert.equal(tagHits.length, 1)
  assert.equal(tagHits[0].id, 'post:vue-guide')

  const segments = highlightSearchMatch('Vue 3 液态玻璃实践笔记', '液态 笔记')
  assert.deepEqual(
    segments.filter((s) => s.matched).map((s) => s.text),
    ['液态', '笔记'],
  )

  const popularTags = extractPopularPostTags(posts)
  assert.equal(popularTags.length, 3)
  assert.equal(popularTags[0].count, 1)

  const hist = recordSearchHistory(['旅行', '回忆册'], '旅行', 5)
  assert.deepEqual(hist, ['旅行', '回忆册'])
})

test('about timeline v3 filters by query/tag/major, groups phases, compares milestones, and exports markdown', () => {
  const tags = extractTimelineHighlightTags(DEFAULT_TIMELINE_MILESTONES)
  assert.ok(tags.length > 0)

  const majorOnly = filterMilestones(DEFAULT_TIMELINE_MILESTONES, { onlyMajor: true })
  assert.ok(majorOnly.length > 0)
  assert.ok(majorOnly.every((m) => m.category === '里程碑' || (m.impactScore ?? 0) >= 94))

  const byQuery = filterMilestones(DEFAULT_TIMELINE_MILESTONES, { query: 'Three.js' })
  assert.equal(byQuery.length, 1)
  assert.equal(byQuery[0].id, 'nest-3d')

  const phases = buildTimelinePhaseGroups(DEFAULT_TIMELINE_MILESTONES, 'asc')
  assert.equal(phases.length, 3)
  assert.equal(phases[0].period, '2026-10')

  const cmp = compareTimelineMilestones(
    DEFAULT_TIMELINE_MILESTONES[0],
    DEFAULT_TIMELINE_MILESTONES[DEFAULT_TIMELINE_MILESTONES.length - 1],
  )
  assert.equal(cmp.earlier.id, 'origin')
  assert.equal(cmp.later.id, 'hardening')
  assert.equal(cmp.monthDiff, 2)
  assert.match(cmp.summaryText, /跨越 2 个月/)

  const stats = getTimelineStats(DEFAULT_TIMELINE_MILESTONES)
  const md = formatTimelineMarkdown(DEFAULT_TIMELINE_MILESTONES, stats)
  assert.match(md, /# 站点演进时间线报告/)
  assert.match(md, /小站启程/)
})
