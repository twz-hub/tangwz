import assert from 'node:assert/strict'
import test from 'node:test'
import * as batchHistory from '../src/lib/local-batch-history.ts'
import {
  BLOG_OFFLINE_CLEANUP_KEY, BLOG_OFFLINE_CLEANUP_PRESET_LIMIT, BLOG_OFFLINE_CLEANUP_PRESET_NAME_LIMIT,
  BLOG_OFFLINE_CLEANUP_REPORT_LIMIT, BLOG_OFFLINE_CLEANUP_REPORT_TTL,
  confirmBlogOfflineCleanupRulePreview, copyBlogOfflineCleanupPreset, encodeBlogOfflineCleanupReports,
  encodeBlogOfflineCleanupReportsCsv, filterBlogOfflineCleanupReports, previewBlogOfflineCleanupRule,
  readBlogOfflineCleanup, runDueBlogOfflineCleanup, summarizeBlogOfflineCleanupReports,
} from '../src/lib/blog-offline-storage.ts'
import {
  batchActivityViewActions, filterViewResolutionRecords, readViewResolutions, resolutionRecordTTL,
} from '../src/lib/home-activity-wall.ts'

const filters = (query = '') => ({ q: query, tag: '', collection: '', saved: false, match: 'phrase', in: 'all', sort: 'loaded', where: [] })
const report = (at, outcome = 'ok', minExpiredDays = 3, removedCount = 1, retainedCount = 0) => ({
  at, outcome, minExpiredDays, removedCount, retainedCount,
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

test('Block85 history filter presets copy and validate base plus detail fields, including updates', () => {
  const filter = { query: '阻止', action: 'copy', state: 'active', blocked: 'blocked' }
  const details = { minChanged: 2, minBlocked: 1, from: 'skip', to: 'copy' }
  const saved = batchHistory.saveLocalBatchFilterPreset([], '有阻止', filter, details)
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
})

test('Block87 batch-history count-only summaries validate exact projections and omit labels and snapshots', () => {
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

test('Block77 cleanup report search and exports preserve bounded metadata only', () => {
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
  assert.equal(failuresOnly.confirmedRemoved, 0)
  assert.equal(summarizeBlogOfflineCleanupReports([], now).successRatePermille, null)
})

test('Block77 only reports can extend legacy schedules, an unknown scope cannot authorize cleanup', () => {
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

test('Block90 cleanup presets stay strict, bounded, preview-only, and bound to the exact snapshot', () => {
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
  const preview = previewBlogOfflineCleanupRule(storage, origin, { minExpiredDays: 3, intervalDays: 7 }, now)
  assert.equal(preview.eligibleCount, 0)
  assert.equal(preview.totalCount, 0)
  assert.equal(confirmBlogOfflineCleanupRulePreview(storage, preview, now + 1), true)
  assert.equal(Object.isFrozen(preview), true)
  assert.equal(confirmBlogOfflineCleanupRulePreview(storage, { ...preview }, now + 1), false)
  assert.equal(values.size, 0)
  const changed = { getItem(key) { return key === 'tangwz:blog-offline-library:v1' ? '{' : null }, setItem() { throw Error('must not write') }, removeItem() {} }
  assert.equal(confirmBlogOfflineCleanupRulePreview(changed, preview, now + 1), false)
  assert.equal(confirmBlogOfflineCleanupRulePreview(storage, preview, now - 1), false)
})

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
