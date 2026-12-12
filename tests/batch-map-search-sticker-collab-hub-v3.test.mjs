import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ROUTE_BUDGETS } from '../scripts/check-performance-budget.mjs'
import {
  aggregateTravelMap,
  buildTravelMapCorridors,
  buildTravelTrajectory,
  computeRegionalCoverage,
  estimateMapDistanceKm,
  exportTravelMapGeoJson,
  filterTravelMapAggregation,
  formatTravelMapMarkdownReport,
  inferTravelSeason,
} from '../src/lib/travel-map-aggregation.ts'
import {
  DEFAULT_YEARBOOK_SEARCH_PRESETS,
  buildYearbookSearchSnippet,
  buildYearbookSearchStats,
  parseYearbookSearchQuery,
  recordYearbookSearchHistory,
  removeYearbookSavedSearch,
  resolveSeasonFromMonth,
  scoreYearbookCandidate,
  searchYearbookCandidates,
  upsertYearbookSavedSearch,
} from '../src/lib/yearbook-search.ts'
import {
  GUESTBOOK_STICKER_COMBOS_V3,
  buildStickerComboText,
  computeStickerMoodMatrix,
  recommendStickersForDraft,
  removeCustomKaomoji,
  sanitizeCustomKaomojiList,
  sanitizeStickerTokenList,
  toggleFavoriteSticker,
  upsertCustomKaomoji,
} from '../src/lib/guestbook-stickers.ts'
import {
  COLLAB_PLAYBOOK_TEMPLATES,
  appendTodoCollabCheckin,
  applyCollabPlaybookTemplate,
  applyWorkloadRebalance,
  buildTodosCollabBoard,
  computeCollabVelocityMetrics,
  exportCollabBoardJson,
  sanitizeTodoCollabMap,
  setTodoCollabBlocker,
  setTodoEffortPoints,
  suggestWorkloadRebalance,
} from '../src/lib/todosCollab.ts'
import {
  HUB_AMBIENT_SCENES,
  computeHubCountdownSummary,
  computeHubFocusStreak,
  formatAmbientMixSummary,
  formatHubDashboardMarkdown,
  normalizeHubDailyState,
  removeHubCoupleCapsule,
  sanitizeHubCoupleCapsules,
  sanitizeHubFocusHistory,
  upsertHubCoupleCapsule,
  upsertHubFocusHistory,
  HUB_QUOTES_V2,
} from '../src/lib/hubWidgets.ts'

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8')

test('performance budgets remain strictly untouched for Phase 3 batch', () => {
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

test('Travel Map v3 supports seasonal/author filters, trajectory playback mileage, 8-region coverage, and GeoJSON/Markdown export', () => {
  assert.equal(inferTravelSeason('2026-04-12'), 'spring')
  assert.equal(inferTravelSeason('2026-07-18'), 'summer')
  assert.equal(inferTravelSeason('2026-10-03'), 'autumn')
  assert.equal(inferTravelSeason('2026-12-25'), 'winter')
  assert.equal(inferTravelSeason('invalid'), 'unknown')

  const trips = [
    {
      id: 1,
      title: '春日江南行',
      destination: '杭州',
      start_date: '2026-04-02',
      end_date: '2026-04-05',
      status: 'completed',
      itinerary: [],
      checklist: [],
      author: 'tangwz',
      journal_id: null,
      version: 1,
      created_at: 1,
      updated_at: 1,
    },
    {
      id: 2,
      title: '冬日冰雪奇缘',
      destination: '哈尔滨',
      start_date: '2026-12-10',
      end_date: '2026-12-14',
      status: 'completed',
      itinerary: [],
      checklist: [],
      author: 'lixq',
      journal_id: null,
      version: 1,
      created_at: 2,
      updated_at: 2,
    },
  ]
  const places = [
    {
      id: 11,
      name: '洱海生态廊道',
      city: '大理',
      visited_on: '2026-08-15',
      rating: 5,
      notes: '',
      photo_count: 9,
      author: 'tangwz',
      version: 1,
      created_at: 3,
      updated_at: 3,
    },
  ]

  const springTangwz = filterTravelMapAggregation(trips, places, { season: 'spring', author: 'tangwz' })
  assert.equal(springTangwz.totalRecords, 1)
  assert.equal(springTangwz.clusters[0]?.destination, '杭州')

  const winterLixq = filterTravelMapAggregation(trips, places, { season: 'winter', author: 'lixq' })
  assert.equal(winterLixq.totalRecords, 1)
  assert.equal(winterLixq.clusters[0]?.destination, '哈尔滨')

  assert.ok(estimateMapDistanceKm(100, 100, 200, 200) > 0)

  const trajectory = buildTravelTrajectory(trips, places, '北京')
  assert.equal(trajectory.stops.length, 3)
  assert.equal(trajectory.stops[0]?.destination, '杭州')
  assert.equal(trajectory.stops[1]?.destination, '大理')
  assert.equal(trajectory.stops[2]?.destination, '哈尔滨')
  assert.equal(trajectory.stops[0]?.legKm, 0)
  assert.ok(trajectory.stops[1].legKm > 0)
  assert.ok(trajectory.totalDistanceKm > 0)
  assert.ok(trajectory.farthestCity)
  assert.ok(trajectory.spanDays > 200)

  const fullAgg = aggregateTravelMap(trips, places)
  const coverage = computeRegionalCoverage(fullAgg)
  assert.equal(coverage.totalRegionsPool, 8)
  assert.equal(coverage.unlockedRegions, 3)
  assert.ok(coverage.overallCoveragePct > 0)
  assert.ok(coverage.topRegion)

  const corridors = buildTravelMapCorridors(trips, places)
  const geoJsonRaw = exportTravelMapGeoJson(fullAgg, corridors)
  const geoJson = JSON.parse(geoJsonRaw)
  assert.equal(geoJson.type, 'FeatureCollection')
  assert.ok(geoJson.features.some((f) => f.geometry.type === 'Point'))
  assert.ok(geoJson.features.some((f) => f.geometry.type === 'LineString'))

  const md = formatTravelMapMarkdownReport(fullAgg, corridors, trajectory)
  assert.match(md, /# 旅行地图三期 · 足迹与轨迹报告/)
  assert.match(md, /杭州/)
  assert.match(md, /哈尔滨/)

  const mapVue = read('src/components/travel/TravelMapAggregation.vue')
  assert.match(mapVue, /buildTravelTrajectory/)
  assert.match(mapVue, /computeRegionalCoverage/)
  assert.match(mapVue, /exportTravelMapGeoJson/)
})

test('Yearbook Search v3 parses exclusions, date/season/photo filters, snippets, presets, history, and stats', () => {
  assert.equal(resolveSeasonFromMonth('04'), 'spring')
  assert.equal(resolveSeasonFromMonth('08'), 'summer')
  assert.equal(resolveSeasonFromMonth('10'), 'autumn')
  assert.equal(resolveSeasonFromMonth('01'), 'winter')

  const parsed = parseYearbookSearchQuery(
    '看海 -加班 -#焦虑 season:summer from:2026-06-01 to:2026-08-31 photos:>=3 author:tangwz',
  )
  assert.deepEqual(parsed.keywords, ['看海'])
  assert.deepEqual(parsed.excludedKeywords, ['加班'])
  assert.deepEqual(parsed.excludedTags, ['焦虑'])
  assert.equal(parsed.season, 'summer')
  assert.equal(parsed.dateFrom, '2026-06-01')
  assert.equal(parsed.dateTo, '2026-08-31')
  assert.equal(parsed.minPhotos, 3)
  assert.equal(parsed.author, 'tangwz')

  const items = [
    {
      key: 'album:1',
      source: 'album',
      title: '威海夏日看海 #旅行 #海边',
      excerpt: '海风很舒服，拍了超多胶片',
      date: '2026-07-15',
      author: 'tangwz',
      photoCount: 6,
    },
    {
      key: 'diary:2',
      source: 'diary',
      title: '看海前还在加班 #焦虑',
      excerpt: '虽然去了海边但还在回消息',
      date: '2026-07-16',
      author: 'tangwz',
      photoCount: 5,
    },
    {
      key: 'daily:3',
      source: 'daily',
      title: '春日樱花漫步 #春天',
      excerpt: '公园散步',
      date: '2026-04-05',
      author: 'lixq',
      photoCount: 2,
    },
  ]

  assert.ok(scoreYearbookCandidate(items[0], parsed) > 0)
  assert.equal(scoreYearbookCandidate(items[1], parsed), 0)
  assert.equal(scoreYearbookCandidate(items[2], parsed), 0)

  const matched = searchYearbookCandidates(items, '看海 -加班 photos:>=3')
  assert.equal(matched.length, 1)
  assert.equal(matched[0]?.key, 'album:1')

  const snippet = buildYearbookSearchSnippet(
    '这是一段很长很长的夏日回忆正文，我们一起去威海看海吹风，傍晚在沙滩上捡贝壳看日落。',
    '看海 日落',
    36,
  )
  assert.ok(snippet.matchedCount >= 1)
  assert.ok(snippet.segments.some((s) => s.matched && s.text === '看海'))

  let history = []
  history = recordYearbookSearchHistory(history, 'season:summer has:photo', 5)
  history = recordYearbookSearchHistory(history, '#旅行', 5)
  history = recordYearbookSearchHistory(history, 'SEASON:SUMMER has:photo', 5)
  assert.equal(history.length, 2)
  assert.equal(history[0], 'SEASON:SUMMER has:photo')

  assert.ok(DEFAULT_YEARBOOK_SEARCH_PRESETS.length >= 4)
  let saved = upsertYearbookSavedSearch([], { label: '夏日看海', query: '看海 season:summer', pinned: true }, 1000)
  assert.equal(saved.length, 1)
  saved = removeYearbookSavedSearch(saved, saved[0].id)
  assert.equal(saved.length, 0)

  const stats = buildYearbookSearchStats(items, '看海 -加班')
  assert.equal(stats.totalItems, 3)
  assert.equal(stats.matchedItems, 1)
  assert.equal(stats.totalPhotos, 6)
  assert.equal(stats.bySeason.summer, 1)

  const sbVue = read('src/components/yearbook/YearbookSearchBar.vue')
  assert.match(sbVue, /DEFAULT_YEARBOOK_SEARCH_PRESETS/)
  assert.match(sbVue, /recordYearbookSearchHistory/)
})

test('Guestbook Stickers v3 supports favorites, combo packs, custom kaomoji workshop, smart draft recommendations, and mood matrix', () => {
  const fav1 = toggleFavoriteSticker([], '[比心]')
  const fav2 = toggleFavoriteSticker(fav1, '[撒花]')
  assert.deepEqual(fav2, ['[比心]', '[撒花]'])
  const favRemoved = toggleFavoriteSticker(fav2, '[比心]')
  assert.deepEqual(favRemoved, ['[撒花]'])
  assert.deepEqual(sanitizeStickerTokenList(['[比心]', '[不存在]', '[比心]']), ['[比心]'])

  assert.ok(GUESTBOOK_STICKER_COMBOS_V3.length >= 4)
  const comboText = buildStickerComboText(GUESTBOOK_STICKER_COMBOS_V3[0], true)
  assert.match(comboText, /\[抱抱\]/)

  let kaomojis = upsertCustomKaomoji([], { label: '开心转圈', kaomoji: 'ヽ(✿ﾟ▽ﾟ)ノ', category: 'celebrate' }, 1000)
  assert.equal(kaomojis.length, 1)
  assert.equal(sanitizeCustomKaomojiList(kaomojis).length, 1)
  kaomojis = removeCustomKaomoji(kaomojis, kaomojis[0].id)
  assert.equal(kaomojis.length, 0)

  const nightRecs = recommendStickersForDraft('太晚啦准备睡觉，祝你们晚安好梦', 3)
  assert.ok(nightRecs.some((s) => s.token === '[晚安]'))
  const partyRecs = recommendStickersForDraft('祝你们周年快乐，干杯庆祝！', 3)
  assert.ok(partyRecs.some((s) => s.token === '[撒花]' || s.token === '[干杯]'))

  const matrix = computeStickerMoodMatrix(
    [
      { nickname: 'Alice', content: '太甜啦 [比心] [抱抱] [贴贴]' },
      { nickname: 'Bob', content: '打卡祝福 [撒花] [打卡]' },
      { nickname: 'Carol', content: '纯文字路过支持' },
    ],
    {
      1: { '❤️': { count: 4, reacted: true } },
    },
  )
  assert.equal(matrix.byCategory.warm, 3)
  assert.equal(matrix.byCategory.celebrate, 1)
  assert.equal(matrix.byCategory.daily, 1)
  assert.equal(matrix.dominantCategory, 'warm')
  assert.equal(matrix.activeStickerAuthors, 2)
  assert.ok(matrix.stickerDensityPct > 50)
  assert.match(matrix.markdownSummary, /留言表情情绪矩阵简报/)

  const popVue = read('src/components/guestbook/GuestbookStickerPopover.vue')
  assert.match(popVue, /GUESTBOOK_STICKER_COMBOS_V3/)
  assert.match(popVue, /recommendStickersForDraft/)
  assert.match(popVue, /computeStickerMoodMatrix/)
})

test('Todos Collaboration v3 supports effort points, blockers, check-in logs, workload rebalance, playbook templates, and velocity metrics', () => {
  let meta = setTodoEffortPoints(undefined, 5, 1000)
  meta = setTodoCollabBlocker(meta, 'blocked', '等待机票促销价', 2000)
  meta = appendTodoCollabCheckin(meta, { author: 'tangwz', message: '已对比三家航司航班' }, 3000)
  assert.equal(meta.effortPoints, 5)
  assert.equal(meta.blocker, 'blocked')
  assert.equal(meta.blockerReason, '等待机票促销价')
  assert.equal(meta.checkins?.length, 1)

  const templated = applyCollabPlaybookTemplate(meta, COLLAB_PLAYBOOK_TEMPLATES[0].id, 4000)
  assert.ok((templated.subtasks?.length ?? 0) >= 3)

  const sanitized = sanitizeTodoCollabMap({ 1: templated })
  assert.equal(sanitized['1']?.blocker, 'blocked')
  assert.equal(sanitized['1']?.checkins?.length, 1)

  const todos = [
    { id: 1, author: 'tangwz', content: '任务一', done: false },
    { id: 2, author: 'tangwz', content: '任务二', done: false },
    { id: 3, author: 'tangwz', content: '任务三', done: false },
    { id: 4, author: 'lixq', content: '任务四', done: true },
  ]
  const assignees = { 1: 'tangwz', 2: 'tangwz', 3: 'tangwz', 4: 'lixq' }
  const collabMap = {
    1: { assignee: 'tangwz', effortPoints: 5, blocker: 'blocked', blockerReason: '等回复', checkins: meta.checkins },
    2: { assignee: 'tangwz', effortPoints: 3 },
    3: { assignee: 'tangwz', effortPoints: 2 },
    4: { assignee: 'lixq', effortPoints: 3 },
  }

  const velocity = computeCollabVelocityMetrics(todos, { assignees, collabMap })
  assert.equal(velocity.totalEffortPoints, 13)
  assert.equal(velocity.completedEffortPoints, 3)
  assert.equal(velocity.blockedCount, 1)
  assert.equal(velocity.checkinCount, 1)
  assert.equal(velocity.tangwzPoints, 10)

  const rec = suggestWorkloadRebalance(todos, { assignees, collabMap })
  assert.equal(rec.overloadedAssignee, 'tangwz')
  assert.equal(rec.underloadedAssignee, 'lixq')
  assert.ok(rec.candidateTodoIds.length > 0)
  assert.ok(rec.estimatedPointsShift > 0)

  const rebalanced = applyWorkloadRebalance(assignees, collabMap, rec, 'shared', 5000)
  for (const movedId of rec.candidateTodoIds) {
    assert.equal(rebalanced.assignees[String(movedId)], 'shared')
  }

  const board = buildTodosCollabBoard(todos, rebalanced)
  const jsonRaw = exportCollabBoardJson(board, velocity)
  const parsedJson = JSON.parse(jsonRaw)
  assert.equal(parsedJson.version, 4)
  assert.equal(parsedJson.velocity.totalEffortPoints, 13)

  const panelVue = read('src/components/todos/TodosCollabPanel.vue')
  assert.match(panelVue, /computeCollabVelocityMetrics/)
  assert.match(panelVue, /suggestWorkloadRebalance/)
  assert.match(panelVue, /COLLAB_PLAYBOOK_TEMPLATES/)
})

test('Hub Widgets v3 supports ambient soundscapes, 7-day focus streak ledger, couple status capsules, and dashboard markdown export', () => {
  assert.equal(HUB_AMBIENT_SCENES.length, 5)
  assert.match(formatAmbientMixSummary('rain-window', 70), /窗边听雨/)

  const day1 = normalizeHubDailyState(
    { date: '2026-12-11', mood: 'sunny', memo: 'Day 1', focusSessions: 2, focusMinutes: 50 },
    '2026-12-11',
  )
  const day2 = normalizeHubDailyState(
    { date: '2026-12-12', mood: 'sparkle', memo: 'Day 2', focusSessions: 3, focusMinutes: 75 },
    '2026-12-12',
  )

  let history = upsertHubFocusHistory([], day1, 60)
  history = upsertHubFocusHistory(history, day2, 60)
  assert.equal(sanitizeHubFocusHistory(history).length, 2)

  const streak = computeHubFocusStreak(history, '2026-12-12')
  assert.equal(streak.streakDays, 2)
  assert.equal(streak.weeklyMinutes, 125)
  assert.equal(streak.weeklySessions, 5)
  assert.equal(streak.goalMetToday, true)
  assert.equal(streak.last7Days.length, 7)

  let capsules = upsertHubCoupleCapsule([], { author: 'tangwz', statusText: '正在写三期代码', emoji: '💻' }, 1000)
  capsules = upsertHubCoupleCapsule(capsules, { author: 'lixq', statusText: '准备切水果啦', emoji: '🍓' }, 2000)
  assert.equal(sanitizeHubCoupleCapsules(capsules).length, 2)

  const countdown = computeHubCountdownSummary('2023-05-20', new Date('2026-12-12T10:00:00Z'))
  const md = formatHubDashboardMarkdown({
    countdown,
    daily: day2,
    streak,
    quote: HUB_QUOTES_V2[0],
    capsules,
  })
  assert.match(md, /# Hub 今日伴侣工作台简报/)
  assert.match(md, /正在写三期代码/)
  assert.match(md, /准备切水果啦/)

  capsules = removeHubCoupleCapsule(capsules, capsules[0].id)
  assert.equal(capsules.length, 1)

  const hubBarVue = read('src/components/HubWidgetsBar.vue')
  assert.match(hubBarVue, /HUB_AMBIENT_SCENES/)
  assert.match(hubBarVue, /computeHubFocusStreak/)
  assert.match(hubBarVue, /upsertHubCoupleCapsule/)
})
