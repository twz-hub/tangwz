import assert from 'node:assert/strict'
import test from 'node:test'
import * as batchHistory from '../src/lib/local-batch-history.ts'
import { comparePresetFilters, planPresetImport } from '../src/lib/blog-search-filters.ts'
import { encodeQueueTagStatistics, encodeQueueTagStatisticsCsv, encodeQueueTagStatisticsMarkdown, encodeQueueTagStatisticsCounts, filterQueueTagStatistics, queueTagStatistics } from '../src/lib/blog-reading-queue.ts'
import {
  appendQueueTagSnapshot, applyQueueTagSnapshotRemoval, captureQueueTagSnapshot, compareQueueTagSnapshots, queueTagSnapshotSteps,
  encodeQueueTagSnapshotSeries, encodeQueueTagTrend, encodeQueueTagTrendCsv,
  planQueueTagSnapshotRemoval, queueTagSnapshotLimit, queueTagTrendExportLimit, summarizeQueueTagTrendRows,
} from '../src/lib/blog-queue-tag-trends.ts'
import * as queueTrends from '../src/lib/blog-queue-tag-trends.ts'
import { encodeBlogOfflineCleanupReportsCsv, summarizeBlogOfflineCleanupReports } from '../src/lib/blog-offline-storage.ts'
import { BLOG_OFFLINE_CLEANUP_PRESET_LIMIT, BLOG_OFFLINE_CLEANUP_PRESET_NAME_LIMIT, confirmBlogOfflineCleanupRulePreview, copyBlogOfflineCleanupPreset, previewBlogOfflineCleanupRule } from '../src/lib/blog-offline-storage.ts'
import { batchActivityViewActions } from '../src/lib/home-activity-wall.ts'
import { filterViewResolutionRecords, readViewResolutions, resolutionRecordTTL } from '../src/lib/home-activity-wall.ts'
import {
  BLOG_OFFLINE_CLEANUP_KEY, BLOG_OFFLINE_CLEANUP_REPORT_LIMIT, BLOG_OFFLINE_CLEANUP_REPORT_TTL,
  encodeBlogOfflineCleanupReports, filterBlogOfflineCleanupReports, readBlogOfflineCleanup, runDueBlogOfflineCleanup,
} from '../src/lib/blog-offline-storage.ts'

const filters = (q = '') => ({ q, tag: '', collection: '', saved: false, match: 'phrase', in: 'all', sort: 'loaded', where: [] })
const report = (at, outcome = 'ok', minExpiredDays = 3, removedCount = 1, retainedCount = 0) => ({
  at, outcome, minExpiredDays, removedCount, retainedCount,
})

test('Block77 preset planning handles skip, copy, replace, duplicate filters and malformed rows safely', () => {
  const current = [
    { ...filters('old'), name: '本机', default: true },
    { ...filters('keep'), name: '保留' },
  ]
  const preview = planPresetImport(current, [
    { filters: filters('new'), name: '本机', include: true, replace: false },
    { filters: filters('same'), name: '另存', include: true, replace: false, action: 'copy' },
    { filters: filters('same'), name: '另存二', include: true, replace: false, action: 'copy' },
  ])
  assert.equal(preview.canApply, true)
  assert.equal(preview.rows[0].action, 'skip')
  assert.equal(preview.rows[0].conflict, 'name')
  assert.equal(preview.rows[2].warning.includes('相同'), true)
  const resolved = planPresetImport(current, [
    { filters: filters('new'), name: '本机', include: true, replace: false, action: 'replace' },
    { filters: filters('newer'), name: '复制', include: true, replace: false, action: 'copy' },
  ])
  assert.equal(resolved.canApply, true)
  assert.deepEqual(resolved.presets.map(row => row.name), ['本机', '保留', '复制'])
  assert.equal(resolved.presets[0].default, true)
  assert.equal(resolved.presets[0].q, 'new')
  assert.equal(planPresetImport(current, [null]).canApply, false)
  const duplicateName = planPresetImport([], [
    { filters: filters('a'), name: 'A', include: true, replace: false, action: 'copy' },
    { filters: filters('b'), name: 'A', include: true, replace: false, action: 'copy' },
  ])
  assert.equal(duplicateName.rows[1].conflict, 'duplicate-name')
  const equivalent = planPresetImport([{ ...filters('same'), name: 'Existing' }], [
    { filters: filters('same'), name: 'Alias', include: true, replace: false, action: 'copy' },
  ])
  assert.match(equivalent.rows[0].warning, /本机「Existing」/u)
  assert.deepEqual(comparePresetFilters({ ...filters('old'), name: 'x' }, filters('new')).filter(row => row.changed).map(row => row.field), ['关键词'])
  assert.equal(comparePresetFilters(undefined, filters('new')).every(row => row.changed), true)
})

test('Block77 preset capacity overflow leaves the original local list untouched', () => {
  const current = Array.from({ length: 4 }, (_, i) => ({ ...filters(`local-${i}`), name: `Local ${i}` }))
  const plan = planPresetImport(current, [
    { filters: filters('a'), name: 'A', include: true, replace: false, action: 'copy' },
    { filters: filters('b'), name: 'B', include: true, replace: false, action: 'copy' },
  ])
  assert.equal(plan.canApply, false)
  assert.equal(plan.overBy, 1)
  assert.equal(plan.added, 2, 'preview keeps proposed copy count visible even when blocked')
  assert.equal(plan.remaining, -1)
  assert.equal(plan.proposed.length, 6)
  assert.equal(plan.proposedCount, 6)
  assert.equal(plan.rows.every(row => row.error), true)
  const blockedRows = planPresetImport(current, [
    { filters: filters('a'), name: 'A', include: true, replace: false, action: 'copy' },
    { filters: filters('b'), name: 'A', include: true, replace: false, action: 'copy' },
  ])
  assert.equal(blockedRows.proposedCount, 6, 'candidate count includes both selected duplicate rows')
  assert.equal(blockedRows.proposed.length, 6)
  assert.equal(blockedRows.proposed.filter(row => row.name === 'A').length, 2, 'the preview surfaces both incoming proposals instead of silently hiding one')
  assert.equal(blockedRows.proposed.filter(row => row.default).length, 0, 'duplicate proposals cannot displace the local default')
  assert.equal(blockedRows.canApply, false)
  assert.deepEqual(blockedRows.presets, current)
  assert.deepEqual(plan.presets, current)
  const duplicateLocal = [current[0], { ...current[0], q: 'duplicate copy' }]
  const unsafeReplace = planPresetImport(duplicateLocal, [
    { filters: filters('untrusted'), name: 'Local 0', include: true, replace: true, action: 'replace' },
  ])
  assert.equal(unsafeReplace.canApply, false)
  assert.match(unsafeReplace.rows[0].error, /多个同名方案/u)
  assert.deepEqual(unsafeReplace.presets, duplicateLocal)
})

test('Block77 queue tag JSON and CSV exports stay aggregate-only, scoped and bounded', () => {
  const items = [
    { slug: 'private-slug', title: 'Private title', tags: ['待读', '含逗号'] },
    { slug: 'other', title: 'Other title' },
  ]
  const stats = queueTagStatistics(items, items.slice(0, 1))
  const generatedAt = 1_700_000_000_000
  const json = JSON.parse(encodeQueueTagStatistics(stats, 'filtered', stats.rows, generatedAt))
  assert.equal(json.version, 2)
  assert.equal(json.generatedAt, '2023-11-14T22:13:20.000Z')
  assert.match(json.scopeMeaning, /标签间可能重叠/u)
  assert.equal(json.scope, 'filtered')
  assert.equal(json.rows.length, 2)
  assert.equal('slug' in json, false)
  assert.equal(JSON.stringify(json).includes('private-slug'), false)
  assert.equal(JSON.stringify(json).includes('Private title'), false)
  const csv = encodeQueueTagStatisticsCsv(stats, 'queue', stats.rows, generatedAt)
  assert.match(csv, /生成时间（UTC）,2023-11-14T22:13:20\.000Z/u)
  assert.match(csv, /待读/u)
  assert.match(csv, /未标记（无标签）/u)
  const markdown = encodeQueueTagStatisticsMarkdown(stats, 'filtered', stats.rows, generatedAt)
  assert.match(markdown, /^# 阅读清单个人标签统计/u)
  assert.match(markdown, /生成时间（UTC）：2023-11-14T22:13:20\.000Z/u)
  assert.match(markdown, /口径：全清单篇数取当前队列/u)
  assert.throws(() => encodeQueueTagStatisticsMarkdown(stats, 'queue', stats.rows, Number.NaN), /statistics/u)
  assert.ok(markdown.includes('| 含逗号 |'))
  assert.match(markdown, /未标记（无标签）/u)
  const unsafeItems = [{ slug: 'secret', title: 'never export title', tags: ['[x](https://e.co)', '<script>', '`code`', 'pipe|row', 'line⁦break'] }]
  const escaped = encodeQueueTagStatisticsMarkdown(queueTagStatistics(unsafeItems), 'queue')
  assert.doesNotMatch(escaped, /<script>|\[x\]\(https:/u)
  for (const label of unsafeItems[0].tags.slice(0, 4)) {
    const literal = [...label].map(char => /[\p{P}\p{S}]/u.test(char) ? `\\${char}` : char).join('')
    assert.ok(escaped.includes(literal), `Markdown escapes ${label} as literal table text`)
  }
  assert.match(escaped, /line�break/u)
  assert.doesNotMatch(markdown, /private-slug|Private title|other/u)
  assert.throws(() => encodeQueueTagStatisticsMarkdown(stats, 'bad'), /scope/)
  assert.throws(() => encodeQueueTagStatistics(stats, 'bad'), /scope/)
})

test('Block83 statistics row filtering preserves canonical identity and adjacent trends keep first point without delta', () => {
  const items = [{ slug: 'a', title: 'private', tags: ['alpha'] }, { slug: 'b', title: 'private', tags: ['beta'] }]
  const stats = queueTagStatistics(items, items.slice(0, 1))
  const rows = filterQueueTagStatistics(stats, 'queue', { query: 'AL', minCount: 1, presence: 'all' })
  assert.equal(rows[0], stats.rows[0])
  assert.deepEqual(filterQueueTagStatistics(stats, 'filtered', { query: '', minCount: 1, presence: 'visible' }), [stats.rows[0]])
  assert.deepEqual(filterQueueTagStatistics(stats, 'queue', { query: '', minCount: 99, presence: 'all' }), [])
  assert.equal(JSON.parse(encodeQueueTagStatistics(stats, 'queue', rows)).rows[0].tag, 'alpha')
  const first = captureQueueTagSnapshot(items, 1000)
  const second = captureQueueTagSnapshot([{ ...items[0], tags: ['beta'] }], 2000)
  const steps = queueTagSnapshotSteps([first, second])
  assert.equal(steps[0].totalDelta, null)
  assert.equal(steps[0].outcomes, null)
  assert.equal(steps[1].totalDelta, -1)
  assert.equal(steps[1].outcomes.appeared, 0)
})

test('Block84 aggregate exports and retained-observation summaries use the same validated projections', () => {
  const items = [
    { slug: 'a', title: 'private', tags: ['alpha', '=formula'] },
    { slug: 'b', title: 'private', tags: ['alpha', 'beta'] },
    { slug: 'c', title: 'private', tags: ['beta'] },
  ]
  const stats = queueTagStatistics(items, items.slice(0, 2))
  const range = { query: '', minCount: 1, maxCount: 2, presence: 'all' }
  const selected = filterQueueTagStatistics(stats, 'queue', range)
  assert.deepEqual(selected.map(row => row.tag), ['alpha', 'beta', '=formula'])
  assert.equal(selected[0], stats.rows[0], 'filtered table/export projection retains source row identity')
  assert.deepEqual(filterQueueTagStatistics(stats, 'filtered', { ...range, maxCount: 1 }).map(row => row.tag), ['beta', '=formula'])
  assert.deepEqual(filterQueueTagStatistics(stats, 'queue', { ...range, minCount: 3 }), [], 'reversed range fails closed')
  assert.deepEqual(JSON.parse(encodeQueueTagStatistics(stats, 'queue', selected)).rows.map(row => row.tag), ['alpha', 'beta', '=formula'])
  const statsCsv = encodeQueueTagStatisticsCsv(stats, 'queue', selected)
  assert.match(statsCsv, /alpha/u)
  assert.match(statsCsv, /'=formula/u, 'canonical formula-like tags remain included and safely escaped')
  assert.throws(() => encodeQueueTagStatistics(stats, 'queue', [structuredClone(stats.rows[0])]), /rows/u)

  const one = captureQueueTagSnapshot([{ slug: 'a', title: 'private', tags: ['alpha'] }], 1_000)
  const two = captureQueueTagSnapshot([{ slug: 'a', title: 'private', tags: ['alpha', 'beta'] }], 2_000)
  const three = captureQueueTagSnapshot([{ slug: 'a', title: 'private', tags: ['beta'] }], 3_000)
  const statsTrend = queueTrends.queueTagObservationStatistics([one, two, three], 'alpha')
  assert.deepEqual(statsTrend, { observations: 3, first: 1, last: 0, minimum: 0, maximum: 1, range: 1, delta: -1,
    increasing: 0, decreasing: 1, unchanged: 1, positiveDelta: 0, negativeDelta: 1 })
  assert.deepEqual(queueTrends.queueTagObservationStatistics([one], 'alpha'), { observations: 1, first: 1, last: 1,
    minimum: 1, maximum: 1, range: 0, delta: 0, increasing: 0, decreasing: 0, unchanged: 0, positiveDelta: 0, negativeDelta: 0 })
  const pair = compareQueueTagSnapshots(one, two)
  const filter = { query: 'B', state: '新增标签', minDelta: 1, maxDelta: 1,
    minPrevious: 0, maxPrevious: 0, minCurrent: 1, maxCurrent: 1 }
  assert.deepEqual(queueTrends.filterQueueTagTrendRows(pair.rows, false, filter).map(row => row.tag), ['beta'])
  assert.deepEqual(queueTrends.filterQueueTagTrendRows(pair.rows, false, { ...filter, state: '已消失标签' }), [])
  const filteredJson = JSON.parse(encodeQueueTagTrend(one, two, false, filter))
  assert.deepEqual(filteredJson.rows.map(row => row[0]), ['beta'])
  assert.match(encodeQueueTagTrendCsv(one, two, false, filter), /beta/u)
  assert.doesNotMatch(encodeQueueTagTrendCsv(one, two, false, filter), /alpha/u)
  assert.deepEqual(queueTrends.filterQueueTagTrendRows(pair.rows, false, { ...filter, minDelta: 30 }), [])
  assert.deepEqual(queueTrends.filterQueueTagTrendRows(pair.rows, false, { ...filter, minCurrent: 2 }), [], 'endpoint bounds are closed and do not widen')
  assert.deepEqual(queueTrends.filterQueueTagTrendRows(pair.rows, false, { ...filter, maxPrevious: -1 }), [], 'invalid range fails closed')
  assert.deepEqual(queueTrends.filterQueueTagTrendRows(pair.rows, false, { ...filter, minCurrent: 2, maxCurrent: 1 }), [], 'reversed endpoint range fails closed')
  assert.deepEqual(queueTrends.filterQueueTagTrendRows(pair.rows, false, { ...filter, secret: 1 }), [], 'unknown filter fields fail closed')
  const displayed = queueTrends.filterQueueTagTrendRows(pair.rows, false, filter)
  assert.deepEqual(summarizeQueueTagTrendRows(displayed), { appeared: 1, disappeared: 0, increased: 0, decreased: 0, unchanged: 0, labels: 1 })
  assert.deepEqual(summarizeQueueTagTrendRows([]), { appeared: 0, disappeared: 0, increased: 0, decreased: 0, unchanged: 0, labels: 0 })
  assert.deepEqual(summarizeQueueTagTrendRows(undefined), { appeared: 0, disappeared: 0, increased: 0, decreased: 0, unchanged: 0, labels: 0 })
  assert.equal(displayed.length, filteredJson.rows.length, 'the displayed statistics use exactly the exported row projection')
  assert.deepEqual(JSON.parse(encodeQueueTagTrend(one, two, false, { ...filter, query: 'missing' })).rows, [])
})

test('Block88 interval projections preserve actual adjacent windows and export groups reconcile filtered history', () => {
  const one = captureQueueTagSnapshot([{ slug: 'a', title: 'private', tags: ['alpha'] }], 1_000)
  const two = captureQueueTagSnapshot([{ slug: 'a', title: 'private', tags: ['alpha', 'beta'] }, { slug: 'b', title: 'secret', tags: ['beta'] }], 2_000)
  const three = captureQueueTagSnapshot([{ slug: 'a', title: 'private', tags: ['beta'] }], 3_000)
  const history = [one, two, three]
  assert.deepEqual(queueTrends.filterQueueTagIntervals(history, { direction: 'increase', minDelta: 1 }).map(row => [row.from, row.to, row.delta]), [[1_000, 2_000, 1]])
  assert.deepEqual(queueTrends.filterQueueTagIntervals(history, { direction: 'decrease', minDelta: 1 }).map(row => [row.from, row.to, row.delta]), [[2_000, 3_000, -1]])
  assert.deepEqual(queueTrends.filterQueueTagIntervals(history, { direction: 'unchanged', minDelta: 0 }), [])
  assert.deepEqual(queueTrends.filterQueueTagIntervals(history, { direction: 'all', minDelta: 0 }).map(row => row.delta), [1, -1])
  assert.deepEqual(queueTrends.filterQueueTagIntervals(history.slice(1), { direction: 'all', minDelta: 0 }).map(row => [row.from, row.to]), [[2_000, 3_000]], 'removal makes the remaining first observation a baseline, not a zero-delta interval')
  assert.deepEqual(queueTrends.filterQueueTagIntervals(history, { direction: 'wat', minDelta: 0 }), [])

  const markdownRecord = { id: 4, at: 4, kind: 'statistics', scope: 'queue', format: 'markdown', observations: 1, rows: 2, characters: 240 }
  const records = [
    { id: 1, at: 1, kind: 'statistics', scope: 'queue', format: 'json', observations: 1, rows: 2, characters: 120 },
    { id: 2, at: 2, kind: 'statistics', scope: 'queue', format: 'json', observations: 1, rows: 2, characters: 120 },
    { id: 3, at: 3, kind: 'comparison', scope: 'changed', format: 'csv', observations: 2, rows: 0, characters: 50 },
  ]
  const comparisonRecord = { ...records[2], id: 5, at: 5 }
  const groups = queueTrends.groupQueueTagExportRequests([...records, markdownRecord])
  assert.deepEqual(groups, [
    { kind: 'statistics', format: 'json', requests: 2, empty: 0, rows: 4, characters: 240, smallest: 120, largest: 120 },
    { kind: 'statistics', format: 'markdown', requests: 1, empty: 0, rows: 2, characters: 240, smallest: 240, largest: 240 },
    { kind: 'comparison', format: 'csv', requests: 1, empty: 1, rows: 0, characters: 50, smallest: 50, largest: 50 },
  ])
  assert.deepEqual(queueTrends.groupQueueTagExportRequests([records[2]]), [groups[2]], 'groups consume the already selected safe projection')
  const exportFilter = { kind: 'statistics', format: 'json', scope: 'whole', minRows: 2 }
  const markdownFilter = { ...exportFilter, format: 'markdown' }
  assert.deepEqual(queueTrends.filterQueueTagExportRequests([...records, markdownRecord], markdownFilter), [markdownRecord])
  const markdownHistory = queueTrends.encodeQueueTagExportRequests([...records, markdownRecord], markdownFilter, 'markdown', 1_700_000_000_000)
  assert.match(markdownHistory, /^# 阅读清单导出发起记录/u)
  assert.match(markdownHistory, /报告生成时间（UTC）：2023-11-14T22:13:20\.000Z/u)
  assert.match(markdownHistory, /statistics \| markdown/u)
  assert.doesNotMatch(markdownHistory, /private|secret|title/u)
  const mixedHistoryReport = queueTrends.encodeQueueTagExportRequests([...records, markdownRecord, comparisonRecord],
    { ...queueTrends.emptyQueueTagExportFilter(), kind: 'all', format: 'all', scope: 'all' }, 'markdown')
  assert.match(mixedHistoryReport, /comparison \| csv/u, 'Markdown can report every kind of safe request metadata')
  const emptyMarkdownFilter = { ...queueTrends.emptyQueueTagExportFilter(), kind: 'all', format: 'markdown', scope: 'all' }
  assert.match(queueTrends.encodeQueueTagExportRequests(records, emptyMarkdownFilter, 'markdown'), /^# 阅读清单导出发起记录/u,
    'an empty result remains an explicit empty Markdown report instead of widening')
  const markdownSelected = queueTrends.planQueueTagSelectedExport([...records, markdownRecord], markdownFilter, [4], 'markdown')
  assert.ok(markdownSelected)
  assert.equal(markdownSelected.format, 'markdown')
  assert.match(markdownSelected.payload, /^# 阅读清单导出发起记录/u)
  const markdownHistoryInput = [...records, markdownRecord]
  const markdownExportPlan = queueTrends.planQueueTagSelectedExport(markdownHistoryInput, markdownFilter, [4], 'markdown')
  assert.ok(markdownExportPlan)
  assert.equal(queueTrends.currentQueueTagSelectedExport(markdownHistoryInput, markdownFilter, [4], 'markdown', markdownExportPlan), true)
  assert.doesNotMatch(markdownSelected.payload, /private|secret|title|https?:\/\//iu)
  const json = JSON.parse(queueTrends.encodeQueueTagExportRequests(records, exportFilter, 'json', 1_700_000_000_000))
  assert.equal(json.version, 3, 'group summaries use an explicit export envelope version')
  assert.equal(json.generatedAt, '2023-11-14T22:13:20.000Z')
  assert.equal(json.retained, 3, 'filtering changes the visible export projection but keeps the retained count')
  assert.deepEqual(json.groups, [groups[0]])
  assert.deepEqual(json.entries.map(row => row.id), [1, 2])
  assert.equal(json.summary.requests, 2)
  assert.equal(JSON.stringify(json).includes('private'), false, 'export history contains request metadata only')
  const csv = queueTrends.encodeQueueTagExportRequests(records, exportFilter, 'csv', 1_700_000_000_000)
  assert.match(csv, /报告生成时间（UTC）,2023-11-14T22:13:20\.000Z/u)
  assert.match(csv, /statistics,json,2,0,4,240,120,120/u, 'CSV includes the same filtered kind/format groups')
  assert.doesNotMatch(csv, /comparison,csv,1,1/u)
  assert.throws(() => queueTrends.groupQueueTagExportRequests([{ ...records[0], title: 'private' }]), /history/u)
  const plan = queueTrends.planQueueTagSelectedExport(records, exportFilter, [2, 1], 'json')
  assert.ok(plan)
  assert.deepEqual(Array.from(plan.ids), [1, 2], 'selection output follows retained canonical history, not click order')
  assert.equal(plan.retained, 3)
  assert.equal(plan.matched, 2)
  assert.equal(plan.selected, 2)
  assert.equal(plan.characters, plan.payload.length)
  const selected = JSON.parse(plan.payload)
  assert.equal(selected.version, 4)
  assert.deepEqual(selected.entries.map(row => row.id), [1, 2])
  assert.deepEqual(selected.groups, [groups[0]])
  assert.equal(queueTrends.currentQueueTagSelectedExport(records, exportFilter, [1, 2], 'json', plan), true)
  assert.equal(queueTrends.currentQueueTagSelectedExport(records, exportFilter, [2], 'json', plan), false, 'partial edits invalidate confirmation')
  assert.equal(queueTrends.currentQueueTagSelectedExport(records, exportFilter, [1, 2], 'csv', plan), false, 'format edits invalidate confirmation')
  assert.equal(queueTrends.currentQueueTagSelectedExport([...records], exportFilter, [1, 2], 'json', plan), false, 'equal history replacement invalidates identity-bound plans')
  assert.equal(queueTrends.planQueueTagSelectedExport(records, exportFilter, [], 'json'), null, 'empty selection never widens')
  assert.equal(queueTrends.planQueueTagSelectedExport(records, exportFilter, [1, 99], 'json'), null, 'stale or filtered-away ids fail closed')
  assert.equal(queueTrends.planQueueTagSelectedExport(records, exportFilter, [1, 1], 'json'), null, 'duplicate ids fail closed')
  for (const format of ['json', 'csv']) {
    const selectedPlan = queueTrends.planQueueTagSelectedExport(records, exportFilter, [2], format)
    assert.ok(selectedPlan)
    if (format === 'json') assert.equal(JSON.parse(selectedPlan.payload).summary.requests, 1)
    else assert.match(selectedPlan.payload, /明确选中请求数,1/u)
    assert.ok(selectedPlan.characters <= queueTagTrendExportLimit)
  }
})

test('Block89 statistics count share is label-free, validates source aggregates, and preserves empty null extrema', () => {
  const items = [{ slug: 'secret-slug', title: 'Secret title', tags: ['private-label', 'second'] }, { slug: 'another-secret' }]
  const stats = queueTagStatistics(items, items.slice(0, 1))
  const visible = filterQueueTagStatistics(stats, 'queue', { query: 'private', minCount: 1, maxCount: 2, presence: 'all' })
  const payload = JSON.parse(encodeQueueTagStatisticsCounts(stats, 'queue', visible))
  assert.equal(payload.format, 'tangwz-reading-queue-statistics-counts')
  assert.equal(payload.queue.total, 2)
  assert.equal(payload.displayed.labels, 1)
  assert.equal(JSON.stringify(payload).includes('private-label'), false)
  assert.equal(JSON.stringify(payload).includes('Secret title'), false)
  assert.equal(JSON.stringify(payload).includes('secret-slug'), false)
  const empty = JSON.parse(encodeQueueTagStatisticsCounts(stats, 'filtered', []))
  assert.equal(empty.displayed.labels, 0)
  assert.equal(empty.displayed.minimum, null)
  assert.equal(empty.displayed.maximum, null)
  assert.throws(() => encodeQueueTagStatisticsCounts({ ...stats, assignments: 99 }, 'queue', visible), /statistics/u)
  assert.throws(() => encodeQueueTagStatisticsCounts(stats, 'queue', [structuredClone(stats.rows[0])]), /statistics/u)
  assert.throws(() => encodeQueueTagStatisticsCounts({ ...stats, private: 'extra' }, 'queue', stats.rows), /statistics/u)
})

test('Block78 batch actions only update selected safe drafts and block ambiguous or multiply claimed replacements', () => {
  const current = [
    { id: 'a', name: 'A', ...filters('a') },
    { id: 'b', name: 'B', ...filters('b') },
  ]
  const incoming = [
    { id: 'a', name: 'A', ...filters('incoming-a') },
    { id: 'b', name: 'B', ...filters('incoming-b') },
    { id: 'new', name: 'New', ...filters('new') },
  ]
  const safe = batchActivityViewActions(current, incoming, {}, new Set(['a', 'new']), 'copy')
  assert.deepEqual(safe.actions, { a: 'copy', new: 'copy' })
  assert.equal(safe.blocked, 0)
  assert.deepEqual(batchActivityViewActions(current, incoming, safe.actions, new Set(['a']), 'skip').actions,
    { a: 'skip', new: 'copy' }, 'bulk skip does not alter unselected drafts')
  const contested = [{ ...incoming[0] }, { ...incoming[0], id: 'other' }]
  const replace = batchActivityViewActions(current, contested, {}, new Set(['a', 'other']), 'replace')
  assert.equal(replace.changed, 0)
  assert.equal(replace.blocked, 2, 'two incoming names cannot both replace the same target')
  const ambiguous = [{ ...current[0], id: 'c', name: 'A' }, { ...current[0], id: 'd', name: 'A' }]
  const ambiguousIncoming = { ...incoming[0], name: 'A', id: 'imported' }
  assert.equal(batchActivityViewActions(ambiguous, [ambiguousIncoming], {}, new Set(['imported']), 'replace').blocked, 1)
  assert.equal(batchActivityViewActions(current, incoming, {}, new Set(['new']), 'replace').blocked, 1)
})

test('Block78 personal tag trends compare manual bounded aggregate snapshots only', () => {
  const first = captureQueueTagSnapshot([
    { slug: 'private-one', title: 'Secret one', tags: ['read', 'later'] }, { slug: 'private-two', title: 'Secret two' },
  ], 1_000)
  const second = captureQueueTagSnapshot([
    { slug: 'private-one', title: 'Secret one', tags: ['read'] }, { slug: 'private-three', title: 'Secret three', tags: ['new'] },
  ], 2_000)
  assert.deepEqual(Object.keys(first).sort(), ['assignments', 'at', 'multiple', 'rows', 'tagged', 'total', 'untagged'])
  assert.equal(JSON.stringify(first).includes('private-one'), false)
  assert.equal(JSON.stringify(first).includes('Secret one'), false)
  const history = appendQueueTagSnapshot([first], second)
  const delta = compareQueueTagSnapshots(first, second)
  assert.equal(delta.totalDelta, 0)
  assert.equal(delta.untaggedDelta, -1)
  assert.deepEqual(delta.rows.map(row => [row.tag, row.delta, row.state]), [
    ['later', -1, '已消失标签'], ['new', 1, '新增标签'], ['read', 0, '未变化'],
  ])
  assert.equal(queueTagSnapshotLimit, 6)
  assert.throws(() => appendQueueTagSnapshot(history, second), /time order/)
  assert.throws(() => captureQueueTagSnapshot([], NaN), /time/)
  const bounded = Array.from({ length: 8 }, (_, index) => ({ ...first, at: 3_000 + index }))
    .reduce((rows, row) => appendQueueTagSnapshot(rows, row), [])
  assert.equal(bounded.length, 6)
  assert.equal(compareQueueTagSnapshots(second, first), null)
  const json = encodeQueueTagTrend(first, second)
  const payload = JSON.parse(json)
  assert.equal(payload.format, 'tangwz-reading-queue-tag-trend')
  assert.equal(payload.rows.some(row => row.includes('private-one') || row.includes('Secret one')), false)
  assert.equal(json.length <= queueTagTrendExportLimit, true)
  const csv = encodeQueueTagTrendCsv(first, second)
  assert.match(csv, /个人标签,起点篇数,终点篇数,变化篇数,状态/u)
  assert.equal(csv.includes('private-one'), false)
  assert.throws(() => encodeQueueTagTrend(first, first), /time order/)
})

test('Block81 queue history exports every bounded manual snapshot or an exact selected tag without article fields', () => {
  const first = captureQueueTagSnapshot([{ slug: 'secret-slug', title: 'private title', tags: ['=unsafe'] }], 1_000)
  const second = captureQueueTagSnapshot([{ slug: 'other-secret', title: 'another private title', tags: ['=unsafe', 'new'] }], 2_000)
  const history = [first, second]
  const all = JSON.parse(encodeQueueTagSnapshotSeries(history, 'json'))
  assert.equal(all.scope, 'all')
  assert.equal(all.snapshots.length, 2)
  assert.equal(JSON.stringify(all).includes('secret-slug'), false)
  assert.equal(JSON.stringify(all).includes('private title'), false)
  assert.throws(() => encodeQueueTagSnapshotSeries(history, 'json', 'missing'), /scope/u)
  const oneTag = JSON.parse(encodeQueueTagSnapshotSeries(history, 'json', '=unsafe'))
  assert.equal(oneTag.scope, 'tag')
  assert.deepEqual(oneTag.snapshots.map(row => row.rows), [[['=unsafe', 1]], [['=unsafe', 1]]])
  const csv = encodeQueueTagSnapshotSeries(history, 'csv', '=unsafe')
  assert.match(csv, /'=unsafe/u, 'CSV personal labels are spreadsheet-safe')
  const plan = planQueueTagSnapshotRemoval(history, [first.at])
  assert.ok(plan)
  assert.deepEqual(applyQueueTagSnapshotRemoval(history, plan), [second])
  assert.equal(applyQueueTagSnapshotRemoval([first, { ...second, total: 9 }], plan), null,
    'removal preview is tied to the exact history identity')
  assert.equal(planQueueTagSnapshotRemoval(history, [first.at, first.at]), null)
  const injected = [{ ...first, title: 'not allowed' }]
  assert.throws(() => encodeQueueTagSnapshotSeries(injected, 'json'), /snapshots/u)
})

test('Block82 snapshot filters and trend summaries remain presentation-only and truthful', () => {
  const first = captureQueueTagSnapshot([
    { slug: 'a', title: 'private', tags: ['alpha'] }, { slug: 'b', title: 'private' },
  ], 10_000)
  const second = captureQueueTagSnapshot([
    { slug: 'a', title: 'private', tags: ['alpha', 'beta'] }, { slug: 'c', title: 'private', tags: ['beta'] },
  ], 20_000)
  const history = [first, second]
  assert.deepEqual(queueTrends.filterQueueTagSnapshots(history, { tag: 'alpha', population: 'tagged', minTotal: 2 }).map(row => row.at), [10_000, 20_000])
  assert.deepEqual(queueTrends.filterQueueTagSnapshots(history, { tag: 'missing', population: 'all', minTotal: 0 }), [])
  assert.deepEqual(queueTrends.filterQueueTagSnapshots(history, { tag: '', population: 'untagged', minTotal: 3 }), [])
  assert.deepEqual(history.map(row => row.at), [10_000, 20_000], 'filtering cannot replace canonical history')
  assert.deepEqual(queueTrends.summarizeQueueTagComparison(first, second), { appeared: 1, disappeared: 0, increased: 0, decreased: 0, unchanged: 1, labels: 2 })
  assert.deepEqual(queueTrends.queueTagObservationStatistics(history, 'alpha'), { observations: 2, first: 1, last: 1, minimum: 1, maximum: 1,
    range: 0, delta: 0, increasing: 0, decreasing: 0, unchanged: 1, positiveDelta: 0, negativeDelta: 0 })
  assert.equal(queueTrends.queueTagObservationStatistics(history, 'missing'), null)
})

test('Block85 history filter presets copy and validate base plus detail fields, including updates', () => {
  let presets = []
  const filter = { query: '阻止', action: 'copy', state: 'active', blocked: 'blocked' }
  const details = { minChanged: 2, minBlocked: 1, from: 'skip', to: 'copy' }
  const saved = batchHistory.saveLocalBatchFilterPreset(presets, '有阻止', filter, details)
  assert.ok(saved)
  filter.query = 'secret'
  details.minChanged = 7
  assert.equal(saved[0].filter.query, '阻止')
  assert.equal(saved[0].details.minChanged, 2)
  const renamed = batchHistory.updateLocalBatchFilterPreset(saved, saved[0], '改名', saved[0].filter)
  assert.deepEqual(renamed[0].details, { minChanged: 2, minBlocked: 1, from: 'skip', to: 'copy' })
  assert.equal(batchHistory.saveLocalBatchFilterPreset(saved, '有阻止', filter), null)
  assert.equal(batchHistory.saveLocalBatchFilterPreset(saved, 'x'.repeat(25), filter), null)
  assert.equal(batchHistory.saveLocalBatchFilterPreset(saved, '第二个', { ...filter, query: '' })?.length, 2)
  const legacy = [{ name: '旧版', filter: { query: '', action: 'all', state: 'all', blocked: 'all' } }]
  const upgraded = batchHistory.saveLocalBatchFilterPreset(legacy, '第二个旧版', filter)
  assert.deepEqual(upgraded[0].details, batchHistory.emptyLocalBatchDetailFilter(), 'old presets without details copy neutral defaults')
  assert.equal(batchHistory.saveLocalBatchFilterPreset([], 'invalid', filter, { ...details, minBlocked: 9 }), null)
  assert.equal(batchHistory.updateLocalBatchFilterPreset(renamed, renamed[0], 'bad update', filter,
    { ...details, from: 'private' }), null)
  const stored = Array.from({ length: 7 }, (_, index) => queueTrends.appendQueueTagExportRequest(
    index ? [] : [], { at: index + 1, kind: 'series', scope: 'all', format: 'json', observations: 1, rows: 1, characters: 10 }))
  assert.equal(stored.at(-1).length, 1)
  let history = []
  for (let index = 0; index < 7; index++) history = queueTrends.appendQueueTagExportRequest(history,
    { at: index + 1, kind: index % 2 ? 'comparison' : 'series', scope: index % 2 ? 'changed' : 'tag', format: 'csv', observations: index % 2 ? 2 : 1, rows: 0, characters: 10 })
  assert.equal(history.length, queueTrends.queueTagExportHistoryLimit)
  assert.equal(Object.hasOwn(history[0], 'filename'), false)
  assert.throws(() => queueTrends.appendQueueTagExportRequest(history, { at: 8, kind: 'series', scope: 'all', format: 'json', observations: 1, rows: 0, characters: 24_001 }), /request/u)
})

test('Block82 valid six-snapshot five-tag aggregate series stays within the existing character cap', () => {
  const history = Array.from({ length: 6 }, (_, snapshotIndex) => captureQueueTagSnapshot(
    Array.from({ length: 30 }, (_, articleIndex) => ({ slug: `private-${snapshotIndex}-${articleIndex}`, title: 'private',
      tags: Array.from({ length: 5 }, (_, tagIndex) => `标签${tagIndex}🌱`), })), 100_000 + snapshotIndex))
  for (const format of ['json', 'csv']) {
    const output = encodeQueueTagSnapshotSeries(history, format)
    assert.ok(output.length <= queueTagTrendExportLimit, `${format} valid bounded output should fit`)
  }
})

test('Block87 count-only summaries validate exact projections and omit user-provided labels and snapshots', () => {
  const first = captureQueueTagSnapshot([{ slug: 'private-id', title: 'private title', tags: ['secret-label'] }], 10_000)
  const second = captureQueueTagSnapshot([{ slug: 'other-id', title: 'other title', tags: ['new-secret'] }], 20_000)
  const comparison = compareQueueTagSnapshots(first, second)
  const trendRaw = queueTrends.encodeQueueTagTrendCountSummary(comparison.rows)
  const trend = JSON.parse(trendRaw)
  assert.deepEqual(trend, { format: 'tangwz-reading-queue-trend-counts', version: 1, scope: 'visible-rows', rows: 2,
    outcomes: { appeared: 1, disappeared: 1, increased: 0, decreased: 0, unchanged: 0 } })
  assert.equal(trendRaw.includes('secret-label'), false)
  assert.equal(trendRaw.includes('private-id'), false)
  const labelsForSnapshot = prefix => Array.from({ length: 30 }, (_, item) => ({ slug: `${prefix}-${item}`, title: 'private',
    tags: Array.from({ length: 5 }, (_, tag) => `${prefix}${item}-${tag}`) }))
  const maxUnion = compareQueueTagSnapshots(captureQueueTagSnapshot(labelsForSnapshot('left'), 30_000),
    captureQueueTagSnapshot(labelsForSnapshot('right'), 40_000))
  assert.equal(JSON.parse(queueTrends.encodeQueueTagTrendCountSummary(maxUnion.rows)).rows, 300,
    'two valid endpoint snapshots may contribute a 300-label union')
  assert.throws(() => queueTrends.encodeQueueTagTrendCountSummary([{ ...comparison.rows[0], extra: 'private' }]), /rows/u)
  assert.throws(() => queueTrends.encodeQueueTagTrendCountSummary([{ ...comparison.rows[0], delta: 900 }]), /rows/u)
  assert.throws(() => queueTrends.encodeQueueTagTrendCountSummary([comparison.rows[0], comparison.rows[0]]), /rows/u)
  assert.throws(() => queueTrends.encodeQueueTagTrendCountSummary([{ ...comparison.rows[0], tag: 'bad,tag' }]), /tag|rows/u)

  let history = batchHistory.emptyLocalBatchHistory()
  history = batchHistory.recordLocalBatch(history, 'private-before', 'private-after', {
    action: 'copy', selected: 2, changed: 1, blocked: 1, transitions: [{ from: 'skip', to: 'copy', count: 1 }],
  })
  history = batchHistory.recordLocalBatch(history, 'other-before', 'other-after', {
    action: 'replace', selected: 1, changed: 1, blocked: 0, transitions: [{ from: 'copy', to: 'replace', count: 1 }],
  })
  const filter = { ...batchHistory.emptyLocalBatchFilter(), query: 'second-private-query' }
  const details = batchHistory.emptyLocalBatchDetailFilter()
  const raw = batchHistory.encodeLocalBatchCountSummary(history, filter, details)
  const summary = JSON.parse(raw)
  assert.deepEqual(summary.statistics, batchHistory.projectLocalBatchHistory(history, filter, details).statistics)
  for (const secret of ['private-before', 'private-after', 'other-before', 'other-after', 'second-private-query', 'transitions']) {
    assert.equal(raw.includes(secret), false, `count-only share omits ${secret}`)
  }
  const noMatches = JSON.parse(batchHistory.encodeLocalBatchCountSummary(history,
    { ...filter, query: 'not-present' }, details))
  assert.equal(noMatches.statistics.displayed, 0, 'empty filtered history does not expand to all retained rows')
  assert.equal(noMatches.statistics.retained, 2)
})

test('Block79 trend exports are formula-safe and explicitly refuse oversized aggregate labels', () => {
  const make = (at, suffix) => captureQueueTagSnapshot([
    { slug: `one-${suffix}`, title: 'private', tags: ['=formula', `tag-${suffix}`] },
  ], at)
  const first = make(10_000, 'first')
  const second = make(20_000, 'second')
  assert.match(encodeQueueTagTrendCsv(first, second), /'=formula/u)
  const huge = captureQueueTagSnapshot([{ slug: 's', title: 'private', tags: Array.from({ length: 5 }, (_, j) => `tag-${j}-${'x'.repeat(10)}`) }], 30_000)
  huge.rows = Array.from({ length: 600 }, (_, i) => ({ tag: `tag-${i}-${'x'.repeat(20)}`, count: i % 4 }))
  const later = { ...huge, at: 40_000, rows: huge.rows.map((row, i) => ({ tag: `new-${i}-${'y'.repeat(20)}`, count: (i + 1) % 4 })) }
  assert.throws(() => encodeQueueTagTrend(huge, later), /size/)
  assert.throws(() => encodeQueueTagTrendCsv(huge, later), /size/)
})

test('Block77 resolution search examines bounded metadata and respects 7/30-day windows', () => {
  const now = Date.now()
  const records = [
    { at: now - 1_000, name: '秋日', action: 'copy', conflict: 'name', result: '秋日（导入 1）' },
    { at: now - 8 * 86_400_000, name: '冬日', action: 'replace', conflict: 'both', result: '冬日' },
    { at: now - resolutionRecordTTL - 1, name: '旧', action: 'skip', conflict: 'id', result: '' },
  ]
  assert.equal(filterViewResolutionRecords(records, { query: '秋日' }, now).length, 1)
  assert.equal(filterViewResolutionRecords(records, { action: 'replace', period: '7d' }, now).length, 0)
  assert.equal(filterViewResolutionRecords(records, { period: '30d' }, now).length, 2)
  assert.deepEqual(filterViewResolutionRecords(records, { query: 1 }, now), [])
  assert.throws(() => readViewResolutions(JSON.stringify({ version: 1, profile: 'lixq', records }), 'tangwz', now), /record|format/)
})

test('Block77 cleanup report search and JSON export preserve bounded metadata only', () => {
  const now = Date.now()
  const reports = [
    report(now - 1_000, 'ok', 3, 2, 1), report(now - 8 * 86_400_000, 'failed', 7, 0, 0),
    report(now - 31 * 86_400_000, 'unknown', 0, 0, 0),
  ]
  assert.equal(filterBlogOfflineCleanupReports(reports, { outcome: 'failed' }, now).length, 1)
  assert.equal(filterBlogOfflineCleanupReports(reports, { query: '失败', period: 'all' }, now).length, 1)
  assert.equal(filterBlogOfflineCleanupReports(reports, { period: '30d' }, now).length, 2)
  assert.equal(filterBlogOfflineCleanupReports(reports, { minRemoved: 0 }, now).length, 1)
  assert.equal(filterBlogOfflineCleanupReports(reports, { minRetained: 0 }, now).length, 1)
  assert.deepEqual(filterBlogOfflineCleanupReports(reports, { query: 1 }, now), [])
  const raw = encodeBlogOfflineCleanupReports(reports.slice(0, 2), now)
  assert.equal(JSON.parse(raw).reports.length, 2)
  assert.equal(raw.includes('article'), false)
  assert.equal(raw.includes('slug'), false)
  assert.equal(BLOG_OFFLINE_CLEANUP_REPORT_LIMIT, 6)
  assert.equal(BLOG_OFFLINE_CLEANUP_REPORT_TTL, 90 * 86_400_000)
  const csv = encodeBlogOfflineCleanupReportsCsv([report(now - 1_000, 'failed', 3, 0, 0)], now)
  assert.match(csv, /^执行时间,到期门槛（天）,结果,移除篇数,保留篇数\n/u)
  assert.match(csv, /失败/u)
  assert.equal(csv.endsWith('\n'), true)
  assert.equal(csv.includes('slug'), false)
  assert.deepEqual(summarizeBlogOfflineCleanupReports(reports, now), {
    total: 3, ok: 1, failed: 1, unknown: 1, successRatePermille: 333, confirmedRemoved: 2, confirmedRetained: 1,
    zeroRemovalSuccesses: 0, positiveRemovalSuccesses: 1, maxConfirmedRemoved: 2, maxConfirmedRetained: 1,
    averageConfirmedRemoved: 2,
    thresholds: [{ minExpiredDays: 3, count: 1 }, { minExpiredDays: 7, count: 1 }, { minExpiredDays: 0, count: 1 }],
    outcomesByThreshold: [
      { minExpiredDays: 3, ok: 1, failed: 0, unknown: 0 },
      { minExpiredDays: 7, ok: 0, failed: 1, unknown: 0 },
      { minExpiredDays: 0, ok: 0, failed: 0, unknown: 1 },
    ],
  })
  assert.throws(() => encodeBlogOfflineCleanupReportsCsv([report(now + 1)], now), /invalid reports/)
})

test('Block81 cleanup statistics distinguish zero-removal successes from failed and unknown outcomes', () => {
  const now = Date.now()
  const rows = [
    report(now - 1_000, 'ok', 3, 0, 2),
    report(now - 2_000, 'ok', 3, 4, 0),
    report(now - 3_000, 'failed', 3, 0, 0),
    report(now - 4_000, 'unknown', 7, 0, 0),
  ]
  const summary = summarizeBlogOfflineCleanupReports(rows, now)
  assert.equal(summary.successRatePermille, 500)
  assert.equal(summary.zeroRemovalSuccesses, 1)
  assert.equal(summary.positiveRemovalSuccesses, 1)
  assert.equal(summary.averageConfirmedRemoved, 2)
  assert.equal(summary.maxConfirmedRemoved, 4)
  assert.deepEqual(summary.outcomesByThreshold, [
    { minExpiredDays: 3, ok: 2, failed: 1, unknown: 0 },
    { minExpiredDays: 7, ok: 0, failed: 0, unknown: 1 },
  ])
  const failuresOnly = summarizeBlogOfflineCleanupReports(rows.slice(2), now)
  assert.equal(failuresOnly.successRatePermille, 0)
  assert.equal(failuresOnly.averageConfirmedRemoved, null)
  assert.equal(failuresOnly.confirmedRemoved, 0, 'unknown and failed counts never masquerade as confirmed zero removals')
  assert.equal(summarizeBlogOfflineCleanupReports([], now).successRatePermille, null)
})

test('Block77 only reports can extend legacy schedules, an unknown scope cannot authorize a cleanup', () => {
  const now = Date.now()
  const origin = 'https://example.test'
  const legacy = { version: 1, origin, enabled: true, revision: 1, minExpiredDays: 3, intervalDays: 7, dueAt: now, last: null }
  const writes = []
  let raw = JSON.stringify(legacy)
  const storage = {
    getItem: key => key === BLOG_OFFLINE_CLEANUP_KEY ? raw : null,
    setItem: key => writes.push(key),
    removeItem: key => writes.push(key),
  }
  assert.deepEqual(readBlogOfflineCleanup(storage, origin, now), legacy)
  raw = JSON.stringify({ ...legacy, reports: [] })
  assert.deepEqual(readBlogOfflineCleanup(storage, origin, now), { ...legacy, reports: [] })
  raw = JSON.stringify({ ...legacy, scope: 'selected' })
  assert.throws(() => runDueBlogOfflineCleanup(storage, origin, now), { code: 'corrupt' })
  assert.deepEqual(writes, [])
})

test('Block90 cleanup presets are strict, bounded, preview-only rules with an identity-bound current snapshot', () => {
  assert.equal(BLOG_OFFLINE_CLEANUP_PRESET_LIMIT, 4)
  assert.equal(BLOG_OFFLINE_CLEANUP_PRESET_NAME_LIMIT, 24)
  const valid = { name: '周末整理', minExpiredDays: 3, intervalDays: 7 }
  assert.deepEqual(copyBlogOfflineCleanupPreset(valid), valid)
  assert.equal(copyBlogOfflineCleanupPreset({ ...valid, name: '😀'.repeat(24) })?.name, '😀'.repeat(24))
  assert.equal(copyBlogOfflineCleanupPreset({ ...valid, name: '😀'.repeat(25) }), null)
  for (const bad of [null, [], { ...valid, extra: 'body' }, { ...valid, name: 'x'.repeat(25) },
    { ...valid, name: 'bad‮' }, { ...valid, minExpiredDays: 1 }, { ...valid, intervalDays: 30 }]) {
    assert.equal(copyBlogOfflineCleanupPreset(bad), null)
  }
  const now = 1_700_000_000_000
  const origin = 'https://example.test'
  const values = new Map()
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) }
  const snapshot = offlineSnapshotStorage(origin, now)
  const preview = previewBlogOfflineCleanupRule(snapshot, origin, { minExpiredDays: 3, intervalDays: 7 }, now)
  assert.equal(preview.eligibleCount, 0)
  assert.equal(preview.totalCount, 0)
  assert.equal(confirmBlogOfflineCleanupRulePreview(snapshot, preview, now + 1), true)
  assert.equal(Object.isFrozen(preview), true, 'the visible preview values cannot be altered after capture')
  assert.equal(confirmBlogOfflineCleanupRulePreview(snapshot, { ...preview }, now + 1), false, 'cloned/forged previews lack their weak identity')
  assert.equal(values.size, 0, 'neither preview nor verification writes a schedule or library key')
  const changed = { getItem(key) { return key === 'tangwz:blog-offline-library:v1' ? '{' : null }, setItem() { throw Error('must not write') }, removeItem() {} }
  assert.equal(confirmBlogOfflineCleanupRulePreview(changed, preview, now + 1), false, 'exact source bytes invalidate a preview')
  assert.equal(confirmBlogOfflineCleanupRulePreview(snapshot, preview, now - 1), false, 'clock rollback invalidates a preview')
})

function offlineSnapshotStorage(_origin, _now) {
  const values = new Map()
  return { getItem: key => values.get(key) ?? null, setItem(key, value) { values.set(key, value) }, removeItem(key) { values.delete(key) } }
}

test('Block77 six retained cleanup reports fit within the persisted v1 schedule bound', () => {
  const now = Date.now()
  const origin = 'https://example.test'
  const reports = Array.from({ length: BLOG_OFFLINE_CLEANUP_REPORT_LIMIT }, (_, index) =>
    report(now - index * 86_400_000, 'unknown', [0, 3, 7][index % 3], 0, 0))
  const schedule = { version: 1, origin, enabled: true, revision: 0xffff_ffff, minExpiredDays: 3,
    intervalDays: 7, dueAt: now + 7 * 86_400_000, last: reports[0], reports }
  const values = new Map([[BLOG_OFFLINE_CLEANUP_KEY, JSON.stringify(schedule)]])
  assert.ok(values.get(BLOG_OFFLINE_CLEANUP_KEY).length <= 1024)
  assert.equal(readBlogOfflineCleanup({ getItem: key => values.get(key) ?? null }, origin, now).reports.length,
    BLOG_OFFLINE_CLEANUP_REPORT_LIMIT)
})
