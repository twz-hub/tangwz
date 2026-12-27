import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildYearbookCsvExport,
  buildYearbookExportSummary,
  buildYearbookHtml,
  buildYearbookJsonExport,
  escapeYearbookCsvCell,
  isInlineYearbookPhoto,
  countYearbookUtf8Bytes,
  sanitizeYearbookFilenamePart,
  sortYearbookRecords,
  YearbookExportTooLargeError,
} from '../src/lib/yearbook.ts'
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
  const orderedRecordTitles = Array.from(html.matchAll(/<h2>(.*?)<\/h2>/g), match => match[1])
  assert.deepEqual(orderedRecordTitles, ['一月', '十二月'])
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

test('structured export summary validates selection and computes source, author, month and offline-photo accounting', () => {
  const summary = buildYearbookExportSummary(options([
    record({ key: 'moment:3', source: 'moment', date: '2026-12-01', author: 'Lixq', photos: [
      { dataUrl: png, caption: '冬日' },
      { dataUrl: 'https://private.invalid/photo.jpg', caption: '远程图' },
    ] }),
    record({ key: 'daily:2', source: 'daily', date: '2026-01-05', author: 'Tangwz', photos: [] }),
  ]))
  assert.equal(summary.recordCount, 2)
  assert.deepEqual(summary.sourceCounts, { diary: 0, daily: 1, album: 0, moment: 1 })
  assert.deepEqual(summary.authorCounts.map((item) => item.author), ['Lixq', 'Tangwz'])
  assert.deepEqual(summary.monthCounts.map((item) => [item.month, item.count, item.photoCount]), [['01', 1, 0], ['12', 1, 2]])
  assert.equal(summary.totalPhotos, 2)
  assert.equal(summary.inlinePhotoCount, 1)
  assert.equal(summary.omittedPhotoCount, 1)
  assert.equal(summary.csvPhotoPolicy, 'omitted-inline-image-data')
  assert.ok(summary.textBytes > 0)
  assert.equal(countYearbookUtf8Bytes('Aé中😀'), 10)
  assert.equal(countYearbookUtf8Bytes('x\ud800'), 4)
  assert.ok(summary.inlinePhotoBytes > 0)
  assert.ok(summary.largestRecordBytes >= png.length)
  assert.equal(buildYearbookExportSummary(options([record({ photos: [{ dataUrl: png, caption: 'caption' }] })]), {
    includeInlinePhotos: false, includePhotoCaptions: false,
  }).inlinePhotoCount, 0)
  assert.equal(buildYearbookExportSummary(options([record({ photos: [{ dataUrl: png, caption: 'caption' }] })]), {
    includeInlinePhotos: false, includePhotoCaptions: false,
  }).omittedPhotoCount, 1)
  assert.throws(() => buildYearbookExportSummary(options([record({ key: 'daily:1' })])), /来源不匹配/)
  assert.throws(() => buildYearbookExportSummary(options([record(), record()])), /重复/)
  assert.throws(() => buildYearbookExportSummary(options([record({ key: 'diary:1', date: 'not-a-date' })])), /日期/)
  assert.throws(() => buildYearbookExportSummary(options([record({ key: 'diary:01' })])), /来源不匹配/)
  assert.throws(() => buildYearbookExportSummary(options([record({ key: 'diary:9007199254740992' })])), /来源不匹配/)
  assert.equal(buildYearbookExportSummary(options([record({ title: 'x'.repeat(121) })])).recordCount, 1)
  assert.throws(() => buildYearbookExportSummary(options(Array.from({ length: 21 }, (_, index) => record({ key: `diary:${index + 1}` })))), /1 至 20/)
})

test('JSON export sorts selected records, embeds only valid offline photos, and never leaks remote URLs', () => {
  const json = JSON.parse(buildYearbookJsonExport(options([
    record({ key: 'moment:2', source: 'moment', date: '2026-12-01', title: '后选', photos: [
      { dataUrl: 'https://secret.invalid/never-include.jpg', caption: '远程' },
      { dataUrl: png, caption: '内嵌' },
    ] }),
    record({ key: 'diary:2', date: '2026-01-03', title: '先选' }),
  ])))
  assert.deepEqual(json.records.map((item) => item.title), ['先选', '后选'])
  assert.equal(json.records[1].photos[0].dataUrl, null)
  assert.equal(json.records[1].photos[0].includedOffline, false)
  assert.equal(json.records[1].photos[1].dataUrl, png)
  assert.equal(json.records[1].photos[1].includedOffline, true)
  assert.doesNotMatch(JSON.stringify(json), /secret\.invalid/)
  const lean = JSON.parse(buildYearbookJsonExport(options([record({ photos: [{ dataUrl: png, caption: '私密说明' }] })]), false))
  assert.equal(lean.records[0].photos[0].dataUrl, null)
  assert.doesNotMatch(JSON.stringify(lean), /私密说明/)
})

test('CSV export quotes cells, preserves line breaks, prefixes formulas, and omits image payloads', () => {
  const csv = buildYearbookCsvExport(options([record({
    title: '=HYPERLINK("https://evil.invalid")',
    author: '  +cmd',
    content: '第一行, "引号"\r\n第二行',
    photos: [{ dataUrl: png, caption: '@SUM(1,1)' }, { dataUrl: 'https://secret.invalid/a', caption: '照片' }],
  })]))
  assert.ok(csv.startsWith('﻿'))
  assert.match(csv, /\r\n/)
  assert.ok(csv.includes("'=HYPERLINK("))
  assert.ok(csv.includes("'  +cmd"))
  assert.ok(csv.includes("'@SUM(1,1)"))
  assert.ok(csv.includes('"第一行, ""引号""\r\n第二行"'))
  assert.ok(csv.includes('"2","1"'))
  assert.doesNotMatch(csv, /data:image|secret\.invalid/)
  const noCaptions = buildYearbookCsvExport(options([record({ photos: [{ dataUrl: png, caption: '不可导出说明' }] })]), false)
  assert.doesNotMatch(noCaptions, /不可导出说明/)
})

test('CSV formula escaping and file-name sanitization cover controls, reserved names and Unicode', () => {
  assert.equal(escapeYearbookCsvCell('=1+1'), `"'=1+1"`)
  assert.equal(escapeYearbookCsvCell('-2'), `"'-2"`)
  assert.equal(sanitizeYearbookFilenamePart('../夜\\\u0000晚:*?<>|'), '-夜-晚-')
  assert.equal(sanitizeYearbookFilenamePart('CON.txt'), '_CON.txt')
  assert.equal(sanitizeYearbookFilenamePart('😀😀', 1), '😀')
  assert.equal(sanitizeYearbookFilenamePart('... '), '年度回忆册')
  assert.equal(sanitizeYearbookFilenamePart('报告', Number.NaN), '报告')
  assert.equal(sanitizeYearbookFilenamePart(`report${String.fromCharCode(0x202e)}gpj.exe`).includes(String.fromCharCode(0x202e)), false)
})

test('structured export hard byte limit aborts before producing oversized JSON or CSV', () => {
  assert.throws(
    () => buildYearbookJsonExport(options([record({ content: '长文'.repeat(500) })]), false, 128),
    (error) => error instanceof YearbookExportTooLargeError && error.limitBytes === 128 && error.observedBytes > 128,
  )
  assert.throws(
    () => buildYearbookCsvExport(options([record({ content: '长文'.repeat(500) })]), true, 128),
    YearbookExportTooLargeError,
  )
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
