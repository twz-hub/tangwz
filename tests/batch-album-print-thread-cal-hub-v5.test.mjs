import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

import {
  buildTravelPhotoStoryChapters,
  computeTravelPhotoCollageLayout,
  summarizeTravelPhotoMetadata,
  buildTravelPhotoExportManifest,
} from '../src/lib/travel-photo-wall.ts'

const yearbookPrintSource = readFileSync(new URL('../src/lib/yearbook-print.ts', import.meta.url), 'utf8')
const yearbookUrl = new URL('../src/lib/yearbook.ts', import.meta.url).href
const transpiledYearbookPrint = ts.transpileModule(
  yearbookPrintSource.replace("from './yearbook'", `from '${yearbookUrl}'`),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } },
).outputText
const {
  YEARBOOK_PRINT_THEME_PRESETS,
  getYearbookPrintThemePreset,
  buildYearbookBleedCropConfig,
  buildYearbookBookletImposition,
  buildYearbookChapterSummaries,
} = await import(`data:text/javascript;base64,${Buffer.from(transpiledYearbookPrint).toString('base64')}`)

import {
  computeThreadActivityBadge,
  extractNodeMentionChain,
  buildSmartThreadDigest,
} from '../src/lib/guestbook-replies.ts'

import {
  computeHeatmapIntensity,
  buildMonthAgendaList,
  groupCalendarTodosSmart,
} from '../src/lib/todosCalendar.ts'

import {
  HUB_LAYOUT_PRESETS,
  applyHubLayoutPreset,
  computeCrossCardTrendDelta,
  normalizeProgressRing,
} from '../src/lib/hubDataCards.ts'

test('Travel Photo Wall v5: story chapters, collage layout, metadata summary & export manifest', () => {
  const photos = [
    { id: 'p1', url: 'data:image/jpeg;base64,aaa', caption: '外滩夜景', city: '上海', visitedOn: '2026-10-01', photoIndex: 0, tags: ['夜景'], favorite: true },
    { id: 'p2', url: 'data:image/jpeg;base64,bbb', caption: '', city: '上海', visitedOn: '2026-10-02', photoIndex: 1, tags: [], favorite: false },
    { id: 'p3', url: 'data:image/jpeg;base64,ccc', caption: '西湖日落', city: '杭州', visitedOn: '2026-11-05', photoIndex: 0, tags: ['风景', '日落'], favorite: false },
  ]

  const chapters = buildTravelPhotoStoryChapters(photos, 'city-month')
  assert.equal(chapters.length, 2)
  assert.ok(chapters[0].photos.length > 0)

  const collage = computeTravelPhotoCollageLayout(photos)
  assert.equal(collage.length, 3)
  assert.equal(collage[0].span, 'hero')

  const meta = summarizeTravelPhotoMetadata(photos)
  assert.equal(meta.total, 3)
  assert.equal(meta.captionedCount, 2)

  const manifest = buildTravelPhotoExportManifest(photos, { includeDataUrls: false })
  assert.equal(manifest.version, 5)
  assert.equal(manifest.count, 3)
  assert.equal(manifest.items[0].url, undefined)
})

test('Yearbook Print v4: theme presets, bleed/crop config, booklet imposition & chapter summaries', () => {
  assert.ok(YEARBOOK_PRINT_THEME_PRESETS.length >= 4)
  const preset = getYearbookPrintThemePreset('high-contrast-mono')
  assert.equal(preset.id, 'high-contrast-mono')

  const bleed = buildYearbookBleedCropConfig({ marginPreset: 'wide', columnLayout: 'two-column', includeBleedMarks: true })
  assert.equal(bleed.bleedMm, 3)
  assert.equal(bleed.safeMarginMm, 24)
  assert.equal(bleed.gutterMm, 8)

  const sheets = buildYearbookBookletImposition(5)
  assert.equal(sheets.length, 2)
  assert.equal(sheets[0].frontLeft, null)
  assert.equal(sheets[0].frontRight, 1)

  const chapters = buildYearbookChapterSummaries([
    { id: 1, date: '2026-01-05', title: 'A', body: 'Hello', photos: [] },
    { id: 2, date: '2026-01-20', title: 'B', body: 'World', photos: [] },
    { id: 3, date: '2026-02-10', title: 'C', body: 'Next', photos: [] },
  ])
  assert.equal(chapters.length, 2)
  assert.ok(chapters[0].startPage >= 1)
})

test('Guestbook Nested v5: thread activity badge, mention chain & smart digest', () => {
  const hotBadge = computeThreadActivityBadge({
    totalReplies: 12,
    maxDepth: 3,
    participantCount: 4,
    opReplyCount: 2,
  })
  assert.equal(hotBadge.level, 'hot')

  const mentionInfo = extractNodeMentionChain(
    {
      message: {
        id: 2,
        parent_id: 1,
        nickname: 'Tangwz',
        content: '回复 @Lixq 和 @Visitor 看看这个',
        created_at: 1700000000,
      },
      depth: 1,
      replyToNickname: 'Lixq',
      children: [],
    },
    'Lixq',
  )
  assert.equal(mentionInfo.isOp, false)
  assert.equal(mentionInfo.isReplyToOp, true)
  assert.deepEqual(mentionInfo.mentions, ['Lixq', 'Visitor'])

  const digest = buildSmartThreadDigest(
    [
      { id: 1, parent_id: null, nickname: 'Lixq', content: 'Root', created_at: 100 },
      { id: 2, parent_id: 1, nickname: 'Tangwz', content: 'Hi', created_at: 200 },
      { id: 3, parent_id: 2, nickname: 'Lixq', content: 'Hello', created_at: 300 },
    ],
    1,
  )
  assert.ok(digest.includes('2 条回复'))
  assert.ok(digest.includes('2 人参与'))
})

test('Todos Calendar v4: heatmap intensity, agenda list & smart grouping', () => {
  const level3 = computeHeatmapIntensity({
    dateKey: '2026-12-12',
    day: 12,
    inCurrentMonth: true,
    isToday: true,
    totalCount: 3,
    doneCount: 2,
    pendingCount: 1,
    items: [
      { id: 1, title: 'A', done: 1, dateKey: '2026-12-12', priority: 'normal', created_at: 1 },
      { id: 2, title: 'B', done: 1, dateKey: '2026-12-12', priority: 'normal', created_at: 2 },
      { id: 3, title: 'C', done: 0, dateKey: '2026-12-12', priority: 'normal', created_at: 3 },
    ],
    habitCheckins: 1,
  })
  assert.equal(level3.completionRatePct, 67)
  assert.ok(level3.level >= 2)

  const monthModel = {
    year: 2026,
    month: 12,
    cells: [
      {
        dateKey: '2026-12-10',
        day: 10,
        inCurrentMonth: true,
        isToday: false,
        totalCount: 1,
        doneCount: 0,
        pendingCount: 1,
        items: [{ id: 10, title: 'Overdue', done: 0, dateKey: '2026-12-10', priority: 'high', created_at: 1 }],
        habitCheckins: 0,
      },
      {
        dateKey: '2026-12-13',
        day: 13,
        inCurrentMonth: true,
        isToday: true,
        totalCount: 1,
        doneCount: 0,
        pendingCount: 1,
        items: [{ id: 11, title: 'Today', done: 0, dateKey: '2026-12-13', priority: 'normal', created_at: 2 }],
        habitCheckins: 1,
      },
    ],
  }

  const agenda = buildMonthAgendaList(monthModel)
  assert.equal(agenda.length, 2)
  assert.equal(agenda[0].dateKey, '2026-12-10')

  const nowMs = new Date(2026, 11, 13, 12, 0, 0).getTime()
  const groups = groupCalendarTodosSmart(monthModel, nowMs)
  assert.equal(groups.overdue.length, 1)
  assert.equal(groups.today.length, 1)
})

test('Hub Data Cards v4: layout presets, cross-card trend delta & progress ring', () => {
  assert.ok(HUB_LAYOUT_PRESETS.length >= 4)

  const cards = [
    { id: 'c1', category: 'content', title: 'Posts', value: '12', trendDelta: '+3', sparkline: [1, 2, 3] },
    { id: 'c2', category: 'love', title: 'Days', value: '100', trendDelta: '+1', sparkline: [1, 1, 2] },
    { id: 'c3', category: 'activity', title: 'Commits', value: '50', trendDelta: '+8', sparkline: [2, 5, 10] },
  ]

  const ordered = applyHubLayoutPreset(cards, 'focus-love', ['c1'])
  assert.equal(ordered[0].category, 'love')

  const trend = computeCrossCardTrendDelta(cards)
  assert.equal(trend.positiveTrendCount, 3)
  assert.equal(trend.peakCardId, 'c3')

  const ring = normalizeProgressRing(50, 100, 14)
  assert.equal(ring.pct, 50)
  assert.ok(ring.circumference > 80)
  assert.ok(Math.abs(ring.dashOffset - ring.circumference / 2) < 0.01)
})
