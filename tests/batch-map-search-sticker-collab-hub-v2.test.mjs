import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ROUTE_BUDGETS } from '../scripts/check-performance-budget.mjs'
import {
  buildTravelMapCorridors,
  buildTravelMapSummaryText,
  computeClusterHeatTier,
  extractTravelMapYears,
  filterTravelMapAggregation,
} from '../src/lib/travel-map-aggregation.ts'
import {
  extractYearbookSearchSuggestions,
  highlightYearbookText,
  parseYearbookSearchQuery,
  scoreYearbookCandidate,
  searchYearbookCandidates,
} from '../src/lib/yearbook.ts'
import {
  GUESTBOOK_STICKERS_V2,
  REACTION_PALETTE_V2,
  filterStickersByCategory,
  parseGuestbookStickers,
  recordRecentSticker,
  summarizeStickerUsage,
} from '../src/lib/guestbook-stickers.ts'
import {
  batchAssignTodos,
  buildTodosCollabBoard,
  formatCollabSummaryMarkdown,
  getEffectiveAssignee,
  removeTodoSubtask,
  sanitizeTodoCollabMap,
  toggleTodoSubtask,
  upsertTodoSubtask,
} from '../src/lib/todosCollab.ts'
import {
  HUB_MOOD_OPTIONS,
  HUB_POMO_PRESETS,
  computeHubCountdownSummary,
  filterHubQuotes,
  formatPomoClock,
  normalizeHubDailyState,
  recordFocusCompletion,
  toggleQuoteFavorite,
} from '../src/lib/hubWidgets.ts'

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8')

test('performance budgets remain untouched at strict caps', () => {
  assert.equal(ROUTE_BUDGETS.AboutView.css, 13_000)
  assert.equal(ROUTE_BUDGETS.GuestbookView.css, 14_000)
  assert.equal(ROUTE_BUDGETS.GuestbookView.js, 85_000)
  assert.equal(ROUTE_BUDGETS.TodosView.css, 14_000)
  assert.equal(ROUTE_BUDGETS.TodosView.js, 85_000)
  assert.equal(ROUTE_BUDGETS.YearbookView.js, 90_000)
})

test('Travel Map v2 supports multi-dimension filtering, heat tiers, corridors, and summary text', () => {
  const trips = [
    {
      id: 1,
      title: '成都春日慢游',
      destination: '成都',
      start_date: '2025-04-10',
      end_date: '2025-04-14',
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
      title: '重庆山城夜行',
      destination: '重庆',
      start_date: '2026-05-01',
      end_date: '2026-05-04',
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
      id: 10,
      name: '锦里古街',
      city: '成都',
      visited_on: '2026-02-15',
      rating: 5,
      notes: '',
      photo_count: 6,
      author: 'tangwz',
      version: 1,
      created_at: 3,
      updated_at: 3,
    },
    {
      id: 11,
      name: '西湖断桥',
      city: '杭州',
      visited_on: '2026-10-02',
      rating: 5,
      notes: '',
      photo_count: 4,
      author: 'lixq',
      version: 1,
      created_at: 4,
      updated_at: 4,
    },
  ]

  const years = extractTravelMapYears(trips, places)
  assert.deepEqual(years, ['2026', '2025'])

  const filtered2026 = filterTravelMapAggregation(trips, places, { year: '2026' })
  assert.equal(filtered2026.totalRecords, 3)
  assert.equal(filtered2026.totalDestinations, 3)

  const filteredPlacesOnly = filterTravelMapAggregation(trips, places, { recordKind: 'place', query: '杭州' })
  assert.equal(filteredPlacesOnly.totalRecords, 1)
  assert.equal(filteredPlacesOnly.clusters[0]?.destination, '杭州')

  assert.equal(computeClusterHeatTier(4, 4), 'peak')
  assert.equal(computeClusterHeatTier(2, 4), 'high')
  assert.equal(computeClusterHeatTier(1, 4), 'medium')
  assert.equal(computeClusterHeatTier(0, 4), 'low')

  const corridors = buildTravelMapCorridors(trips, places)
  assert.equal(corridors.length, 2)
  assert.ok(corridors[0].distanceScore > 0)

  const summary = buildTravelMapSummaryText(filtered2026, corridors)
  assert.match(summary, /旅行足迹地图摘要：共打卡 3 个目的地/)
  assert.match(summary, /主要路线走廊/)

  const mapVue = read('src/components/travel/TravelMapAggregation.vue')
  assert.match(mapVue, /filterTravelMapAggregation/)
  assert.match(mapVue, /buildTravelMapCorridors/)
})

test('Yearbook Search v2 parses structured tokens, scores relevance, highlights text, and extracts suggestions', () => {
  const parsed = parseYearbookSearchQuery('京都 #旅行 tag:红叶 author:tangwz source:album month:11 has:photo')
  assert.deepEqual(parsed.keywords, ['京都'])
  assert.deepEqual(parsed.tags, ['旅行', '红叶'])
  assert.equal(parsed.author, 'tangwz')
  assert.equal(parsed.source, 'album')
  assert.equal(parsed.month, '11')
  assert.equal(parsed.hasPhotos, true)

  const candidates = [
    {
      key: 'album:1',
      source: 'album',
      title: '京都岚山赏枫之旅 #旅行 #红叶',
      excerpt: '一起走过竹林小径',
      date: '2026-11-15',
      author: 'tangwz',
      photoCount: 8,
    },
    {
      key: 'diary:2',
      source: 'diary',
      title: '冬日初雪日记 #日常',
      excerpt: '京都的回忆还在脑海里',
      date: '2026-12-01',
      author: 'lixq',
      photoCount: 0,
    },
  ]

  assert.ok(scoreYearbookCandidate(candidates[0], parsed) > 0)
  assert.equal(scoreYearbookCandidate(candidates[1], parsed), 0)

  const byRel = searchYearbookCandidates(candidates, '京都', { sort: 'relevance' })
  assert.equal(byRel[0]?.key, 'album:1')

  const byPhotos = searchYearbookCandidates(candidates, '', { sort: 'photos-desc' })
  assert.equal(byPhotos[0]?.key, 'album:1')

  const segments = highlightYearbookText('难忘的京都红叶季', '京都 #红叶')
  assert.deepEqual(
    segments.filter((s) => s.matched).map((s) => s.text),
    ['京都', '红叶'],
  )

  const suggestions = extractYearbookSearchSuggestions(candidates)
  assert.ok(suggestions.tags.includes('旅行'))
  assert.ok(suggestions.authors.includes('tangwz'))
  assert.ok(suggestions.months.includes('11'))

  const ybVue = read('src/views/YearbookView.vue')
  assert.match(ybVue, /YearbookSearchBar/)
  assert.match(ybVue, /searchYearbookCandidates/)
})

test('Guestbook Stickers v2 supports 14 categorized stickers, 8 reactions, recent history, and usage stats', () => {
  assert.equal(GUESTBOOK_STICKERS_V2.length, 14)
  assert.equal(REACTION_PALETTE_V2.length, 8)

  const celebrate = filterStickersByCategory('celebrate')
  assert.ok(celebrate.some((s) => s.token === '[撒花]'))

  const parts = parseGuestbookStickers('太棒啦 [撒花] 祝你们久久 [比心]！')
  const stickerTokens = parts.filter((p) => p.type === 'sticker').map((p) => p.sticker.token)
  assert.deepEqual(stickerTokens, ['[撒花]', '[比心]'])

  let recent = []
  recent = recordRecentSticker(recent, '[比心]', 4)
  recent = recordRecentSticker(recent, '[撒花]', 4)
  recent = recordRecentSticker(recent, '[比心]', 4)
  assert.deepEqual(recent, ['[比心]', '[撒花]'])

  const summary = summarizeStickerUsage(
    [
      { content: '第一条 [比心] [撒花]' },
      { content: '第二条 [比心] [晚安]' },
    ],
    {
      1: { '❤️': { count: 3, reacted: true }, '🔥': { count: 5, reacted: false } },
    },
  )
  assert.equal(summary.totalStickers, 4)
  assert.equal(summary.topStickers[0]?.token, '[比心]')
  assert.equal(summary.topStickers[0]?.count, 2)
  assert.equal(summary.totalReactions, 8)
  assert.equal(summary.topReactionEmoji, '🔥')

  const gbVue = read('src/views/GuestbookView.vue')
  const composerVue = read('src/components/guestbook/GuestbookComposer.vue')
  assert.match(gbVue, /GuestbookComposer/)
  assert.match(composerVue, /GuestbookStickerPopover/)
})

test('Todos Collaboration v2 manages subtasks, handoff states, synergy board, and markdown export', () => {
  let meta = upsertTodoSubtask(undefined, { id: 's1', title: '订机票', assignee: 'tangwz' }, 1000)
  meta = upsertTodoSubtask(meta, { id: 's2', title: '收拾行李', assignee: 'lixq' }, 2000)
  assert.equal(meta.subtasks?.length, 2)

  meta = toggleTodoSubtask(meta, 's1', 3000)
  assert.equal(meta.subtasks?.[0]?.done, true)

  const afterRemove = removeTodoSubtask(meta, 's2', 4000)
  assert.equal(afterRemove.subtasks?.length, 1)

  const assignees = batchAssignTodos({ 1: 'tangwz' }, [2, 3], 'shared')
  assert.deepEqual(assignees, { 1: 'tangwz', 2: 'shared', 3: 'shared' })

  const collabMap = sanitizeTodoCollabMap({
    1: { assignee: 'shared', handoff: 'co-working', note: '周末一起挑酒店', subtasks: meta.subtasks, updatedAt: 3000 },
  })
  assert.equal(getEffectiveAssignee({ id: 1, author: 'tangwz' }, {}, collabMap), 'shared')

  const board = buildTodosCollabBoard(
    [
      { id: 1, author: 'tangwz', content: '海边旅行计划', done: false },
      { id: 2, author: 'lixq', content: '买纪念日礼物', done: true },
    ],
    { assignees, collabMap },
  )
  assert.equal(board.lanes.shared.length, 2)
  assert.equal(board.handoffCounts['co-working'], 1)
  assert.ok(board.synergyScore > 0 && board.synergyScore <= 100)

  const md = formatCollabSummaryMarkdown(board)
  assert.match(md, /# 双人协作看板简报/)
  assert.match(md, /周末一起挑酒店/)

  const todosVue = read('src/views/TodosView.vue')
  assert.match(todosVue, /TodosCollabPanel/)
  assert.match(todosVue, /协作看板/)
})

test('Hub Widgets v2 computes anniversary/milestone countdowns, focus presets, quote favorites, and daily state', () => {
  assert.equal(HUB_POMO_PRESETS.length, 4)
  assert.equal(HUB_MOOD_OPTIONS.length, 5)
  assert.equal(formatPomoClock(25 * 60), '25:00')

  const rec1 = recordFocusCompletion(null, '2026-12-12', 25 * 60)
  assert.deepEqual(rec1, { date: '2026-12-12', sessions: 1, focusMinutes: 25 })
  const rec2 = recordFocusCompletion(rec1, '2026-12-12', 45 * 60)
  assert.deepEqual(rec2, { date: '2026-12-12', sessions: 2, focusMinutes: 70 })

  const favs1 = toggleQuoteFavorite([], 'q-shine')
  assert.deepEqual(favs1, ['q-shine'])
  const favQuotes = filterHubQuotes('all', true, favs1)
  assert.equal(favQuotes.length, 1)
  assert.equal(favQuotes[0]?.id, 'q-shine')

  const countdown = computeHubCountdownSummary('2023-05-20', new Date('2026-12-12T10:00:00Z'))
  assert.ok(countdown.daysTogether > 1000)
  assert.equal(countdown.nextAnniversaryDate, '2027-05-20')
  assert.ok(countdown.nextMilestoneDays >= countdown.daysTogether)

  const daily = normalizeHubDailyState(
    { date: '2026-12-12', mood: 'sparkle', memo: '今天也很开心', focusSessions: 3, focusMinutes: 75 },
    '2026-12-12',
  )
  assert.equal(daily.mood, 'sparkle')
  assert.equal(daily.focusSessions, 3)

  const rolledDaily = normalizeHubDailyState(daily, '2026-12-13')
  assert.equal(rolledDaily.focusSessions, 0)
  assert.equal(rolledDaily.memo, '今天也很开心')

  const hubVue = read('src/views/HubView.vue')
  assert.doesNotMatch(hubVue, /HubWidgetsBar/)
  const adminTools = read('src/components/AdminHubTools.vue')
  assert.match(adminTools, /HubWidgetsBar/)
})
