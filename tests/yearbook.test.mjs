import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildYearbookHtml, isInlineYearbookPhoto, sortYearbookRecords } from '../src/lib/yearbook.ts'
import {
  buildMultiYearTrend,
  buildYearbookCompareInsights,
  buildYearbookCompareReport,
  compareSeasonalRhythm,
  compareYearbookMilestones,
  diffYearbookHighlights,
  summarizeSingleYear,
} from '../src/lib/yearbook-compare.ts'

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l1cAAAAASUVORK5CYII='
const record = (patch = {}) => ({
  key: 'diary:1', source: 'diary', title: '一起走过的一天', date: '2026-11-18', author: 'Tangwz',
  content: '一起散步，经过河边。', photos: [], ...patch,
})
const options = (records) => ({ year: 2026, title: '我们的 2026', names: ['Tangwz', 'Lixq'], records })

test('offline yearbook includes selected inline photos and chronological text without remote resources', () => {
  const html = buildYearbookHtml(options([
    record({ key: 'moment:3', date: '2026-12-01', source: 'moment', title: '十二月', photos: [
      { dataUrl: png, caption: '晚饭后' },
      { dataUrl: 'https://example.com/private-photo.jpg', caption: '不得自动拉取' },
    ] }),
    record({ key: 'daily:2', date: '2026-01-05', source: 'daily', title: '一月' }),
  ]))
  assert.ok(html.indexOf('<h2>一月</h2>') < html.indexOf('<h2>十二月</h2>'))
  assert.ok(html.includes(`src="${png}"`))
  assert.ok(html.includes('<figcaption>晚饭后</figcaption>'))
  assert.match(html, /1 张远程或不可嵌入的照片未纳入离线册/)
  assert.doesNotMatch(html, /https?:|<script\b|@import|url\(/i)
  assert.match(html, /default-src 'none'; img-src data:/)
  assert.match(html, /@media print/)
})

test('all supplied text is escaped and image MIME names cannot carry executable markup', () => {
  const malicious = '<script>alert("x")</script><img src=x onerror="alert(1)"> & \'quoted\''
  const html = buildYearbookHtml({
    ...options([record({ title: malicious, author: malicious, content: malicious, photos: [
      { dataUrl: png, caption: malicious },
      { dataUrl: `data:image/svg+xml;base64,${Buffer.from('<svg onload="alert(1)"/>').toString('base64')}`, caption: 'SVG' },
    ] })]),
    title: malicious,
    names: [malicious],
  })
  assert.doesNotMatch(html, /<script\b|<img src=x|onerror="alert/i)
  assert.ok(html.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'))
  assert.ok(html.includes('&#39;quoted&#39;'))
  assert.doesNotMatch(html, /data:image\/svg\+xml/)
})

test('image signatures, unsupported payloads and oversized photos are rejected', () => {
  assert.equal(isInlineYearbookPhoto(png), true)
  assert.equal(isInlineYearbookPhoto('data:image/png;base64,SGVsbG8='), false)
  assert.equal(isInlineYearbookPhoto('data:image/jpeg;base64,/9j/'), true)
  assert.equal(isInlineYearbookPhoto('javascript:alert(1)'), false)
  assert.equal(isInlineYearbookPhoto('data:image/png;base64,' + 'A'.repeat(400_000)), false)
})

test('year selection cannot accidentally export records from another year or invalid calendar dates', () => {
  assert.throws(() => buildYearbookHtml(options([record({ date: '2025-11-18' })])), /不属于选定年份/)
  assert.throws(() => buildYearbookHtml(options([record({ date: '2026-02-30' })])), /不属于选定年份/)
  assert.throws(() => buildYearbookHtml(options([])), /请选择/)
  assert.throws(() => buildYearbookHtml(options(Array.from({ length: 21 }, (_, index) => record({ key: `diary:${index}` })))), /请选择/)
})

test('stable date ordering leaves the source selection unchanged', () => {
  const records = [record({ key: 'moment:4' }), record({ key: 'diary:2' }), record({ key: 'album:3', date: '2026-03-01' })]
  assert.deepEqual(sortYearbookRecords(records).map(({ key }) => key), ['album:3', 'diary:2', 'moment:4'])
  assert.deepEqual(records.map(({ key }) => key), ['moment:4', 'diary:2', 'album:3'])
})

test('buildYearbookCompareInsights summarizes category balance and photo density', () => {
  const report = buildYearbookCompareReport([
    { date: '2026-02-14', source: 'album', photoCount: 4, author: 'tangwz', title: '情人节' },
    { date: '2026-05-20', source: 'diary', photoCount: 2, author: 'lixq', title: '五月' },
    { date: '2026-08-01', source: 'album', photoCount: 3, author: 'tangwz', title: '八月' },
    { date: '2025-03-01', source: 'daily', photoCount: 1, author: 'tangwz', title: '日常' },
    { date: '2025-04-01', source: 'daily', photoCount: 1, author: 'lixq', title: '春日' },
  ], 2026, 2025)
  const insights = buildYearbookCompareInsights(report)
  assert.equal(insights.hasData, true)
  assert.equal(insights.categoryBalance.dominantSourceA, 'album')
  assert.equal(insights.categoryBalance.dominantSourceB, 'daily')
  assert.equal(insights.categoryBalance.shifted, true)
  assert.equal(insights.categoryBalance.diversityCountA, 2)
  assert.equal(insights.photoDensity.photosPerEntryA, 3)
  assert.equal(insights.photoDensity.photosPerEntryB, 1)
  assert.equal(insights.photoDensity.trend, 'up')
  assert.ok(insights.highlights.length >= 2)
})

test('buildYearbookCompareInsights handles empty comparison reports safely', () => {
  const emptyReport = buildYearbookCompareReport([], 2026, 2025)
  const insights = buildYearbookCompareInsights(emptyReport)
  assert.equal(insights.hasData, false)
  assert.equal(insights.categoryBalance.dominantSourceA, null)
  assert.equal(insights.categoryBalance.balanceScoreA, 0)
  assert.equal(insights.photoDensity.trend, 'same')
  assert.deepEqual(insights.highlights, [])
})

test('buildMultiYearTrend computes year-over-year entry and photo deltas', () => {
  const items = [
    { date: '2024-05-01', source: 'diary', photoCount: 2, author: 'tangwz' },
    { date: '2025-02-14', source: 'album', photoCount: 5, author: 'lixq' },
    { date: '2025-06-01', source: 'daily', photoCount: 1, author: 'tangwz' },
    { date: '2026-01-10', source: 'moment', photoCount: 3, author: 'lixq' },
  ]
  const trend = buildMultiYearTrend(items, [2026, 2024, 2025])
  assert.deepEqual(trend, [
    { year: 2024, entries: 1, photos: 2, entriesDelta: null, photosDelta: null },
    { year: 2025, entries: 2, photos: 6, entriesDelta: 1, photosDelta: 4 },
    { year: 2026, entries: 1, photos: 3, entriesDelta: -1, photosDelta: -3 },
  ])
})

test('compareYearbookMilestones summarizes differences between two year stats', () => {
  const report = buildYearbookCompareReport([
    { date: '2026-02-14', source: 'album', photoCount: 4, author: 'tangwz' },
    { date: '2026-05-20', source: 'diary', photoCount: 2, author: 'lixq' },
    { date: '2025-03-01', source: 'daily', photoCount: 1, author: 'tangwz' },
  ], 2026, 2025)
  const diff = compareYearbookMilestones(report.statsA, report.statsB)
  assert.equal(diff.entriesDiff, 1)
  assert.equal(diff.photosDiff, 5)
  assert.equal(diff.activeMonthsDiff, 1)
  assert.equal(diff.busiestMonthChanged, true)
  assert.match(diff.summary, /2026 年较 2025 年记录增加 1 条，照片增加 5 张/)
})

test('diffYearbookHighlights compares active months and top memories', () => {
  const items = [
    { date: '2025-03-10', source: 'diary', photoCount: 2, author: 'Tangwz', title: '春游' },
    { date: '2025-07-20', source: 'album', photoCount: 4, author: 'Lixq', title: '夏日海边' },
    { date: '2026-03-15', source: 'diary', photoCount: 6, author: 'Tangwz', title: '樱花季' },
    { date: '2026-10-01', source: 'moment', photoCount: 3, author: 'Lixq', title: '秋日漫步' },
  ]
  const stats2026 = summarizeSingleYear(items, 2026)
  const stats2025 = summarizeSingleYear(items, 2025)
  const diff = diffYearbookHighlights(stats2026, stats2025)
  assert.deepEqual(diff.sharedActiveMonths, [3])
  assert.deepEqual(diff.onlyInAMonths, [10])
  assert.deepEqual(diff.onlyInBMonths, [7])
  assert.equal(diff.topPhotoDelta, 2)
  assert.equal(diff.topMemoryA?.title, '樱花季')
  assert.equal(diff.topMemoryB?.title, '夏日海边')
})

test('compareSeasonalRhythm detects peak season shifts', () => {
  const itemsA = [
    { date: '2026-09-10', source: 'diary', photoCount: 3, author: 'Tangwz' },
    { date: '2026-10-05', source: 'album', photoCount: 5, author: 'Lixq' },
  ]
  const itemsB = [
    { date: '2025-04-01', source: 'diary', photoCount: 2, author: 'Tangwz' },
    { date: '2025-05-12', source: 'daily', photoCount: 1, author: 'Lixq' },
  ]
  const rhythm = compareSeasonalRhythm(itemsA, itemsB)
  assert.equal(rhythm.peakSeasonA, 'autumn')
  assert.equal(rhythm.peakSeasonB, 'spring')
  assert.equal(rhythm.isPeakShifted, true)
  assert.equal(rhythm.biggestShiftSeason, 'spring')
  assert.equal(rhythm.biggestShiftDelta, -2)
})
