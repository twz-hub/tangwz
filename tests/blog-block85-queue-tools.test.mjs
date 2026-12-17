import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as trends from '../src/lib/blog-queue-tag-trends.ts'

const request = (at, kind, scope, format, rows, characters) => ({ at, kind, scope, format,
  observations: kind === 'comparison' ? 2 : 1, rows, characters })

test('Block85 export-request statistics and filters share bounded canonical redacted projections', () => {
  let history = []
  history = trends.appendQueueTagExportRequest(history, request(1_000, 'statistics', 'queue', 'json', 3, 120))
  history = trends.appendQueueTagExportRequest(history, request(2_000, 'comparison', 'changed', 'csv', 1, 80))
  history = trends.appendQueueTagExportRequest(history, request(3_000, 'series', 'tag', 'json', 5, 220))
  const filter = { ...trends.emptyQueueTagExportFilter(), kind: 'series', scope: 'limited', minRows: 2 }
  const rows = trends.filterQueueTagExportRequests(history, filter)
  assert.deepEqual(rows.map(row => row.id), [3])
  assert.equal(rows[0], history[2], 'visible rows preserve canonical metadata identity')
  assert.deepEqual(trends.summarizeQueueTagExportRequests(rows), { requests: 1, statistics: 0, comparison: 0, series: 1,
    whole: 0, limited: 1, json: 1, csv: 0, markdown: 0, observations: 1, rows: 5, characters: 220 })
  const payload = JSON.parse(trends.encodeQueueTagExportRequests(history, filter, 'json'))
  assert.equal(payload.retained, 3)
  assert.equal(payload.summary.requests, 1)
  assert.deepEqual(payload.entries.map(row => row.id), [3])
  assert.equal(JSON.stringify(payload).includes('filename'), false)
  assert.equal(JSON.stringify(payload).includes('https://'), false)
  assert.match(trends.encodeQueueTagExportRequests(history, filter, 'csv'), /仅下载发起/u)
  assert.deepEqual(trends.filterQueueTagExportRequests(history, { ...filter, minRows: 99 }), [])
  assert.throws(() => trends.encodeQueueTagExportRequests(history, filter, 'bad'), /history/u)
  assert.throws(() => trends.encodeQueueTagExportRequests([...history, { ...history[0], id: 4, kind: 'other' }], filter, 'json'), /request/u)
  assert.throws(() => trends.encodeQueueTagExportRequests([...history, { ...history[0], id: 4, url: 'secret' }], filter, 'json'), /history/u)
  assert.throws(() => trends.encodeQueueTagExportRequests(history, filter, 'json'.repeat(3)), /history/u)
})

test('Block85 export history keeps six records, rejects unsafe append input, and clarifies base scope', () => {
  let history = []
  for (let i = 1; i <= 8; i++) history = trends.appendQueueTagExportRequest(history,
    request(i * 1_000, 'statistics', 'queue', 'json', i, 120))
  assert.deepEqual(history.map(row => row.id), [3, 4, 5, 6, 7, 8])
  const filter = trends.emptyQueueTagExportFilter()
  const payload = JSON.parse(trends.encodeQueueTagExportRequests(history, filter, 'json'))
  assert.match(payload.scopeMeaning, /基础范围.*不记录额外行级筛选/u)
  assert.equal(payload.summary.whole, 6, 'whole describes base queue scope, not whether row filters were used')
  assert.throws(() => trends.appendQueueTagExportRequest([{ ...history[0], url: 'private' }],
    request(9_000, 'series', 'all', 'csv', 2, 120)), /history/u)
  assert.throws(() => trends.appendQueueTagExportRequest(history,
    request(9_000, 'comparison', 'queue', 'csv', 2, 120)), /request/u)
  assert.match(trends.encodeQueueTagExportRequests(history, filter, 'csv'), /仅基础选项，不记录额外行级筛选/u)
})

test('Block85 comparison selection is explicit, chronological, bounded and exact-history guarded', () => {
  const first = trends.captureQueueTagSnapshot([{ slug: 'private-one', title: 'Secret', tags: ['a'] }], 10_000)
  const second = trends.captureQueueTagSnapshot([{ slug: 'private-one', title: 'Secret', tags: ['b'] }], 20_000)
  const third = trends.captureQueueTagSnapshot([{ slug: 'private-one', title: 'Secret', tags: ['c'] }], 30_000)
  const history = [first, second, third]
  assert.deepEqual(trends.selectQueueTagComparison(history, [30_000, 10_000]), { from: 10_000, to: 30_000 })
  assert.equal(trends.selectQueueTagComparison(history, [10_000, 10_000]), null)
  assert.equal(trends.selectQueueTagComparison(history, [10_000, 999_000]), null)
  const plan = trends.planQueueTagComparison(history, [30_000, 10_000])
  assert.deepEqual(trends.applyQueueTagComparison(history, plan), { from: 10_000, to: 30_000 })
  assert.equal(trends.applyQueueTagComparison([...history], plan), null, 'identity changes invalidate the old plan')
  assert.equal(trends.applyQueueTagComparison(history, { history, from: 10_000, to: 30_000 }), null, 'forged plans cannot apply')

  const mutable = [...history]
  const mutablePlan = trends.planQueueTagComparison(mutable, [10_000, 30_000])
  mutable[0] = { ...mutable[0], at: 15_000 }
  assert.equal(trends.applyQueueTagComparison(mutable, mutablePlan), null,
    'in-place replacement invalidates a preview whose chronological endpoints no longer match')
  mutable[0] = history[0]
  const endpointPlan = trends.planQueueTagComparison(mutable, [10_000, 30_000])
  mutable[0] = { ...mutable[0], total: 1 }
  assert.equal(trends.applyQueueTagComparison(mutable, endpointPlan), null,
    'in-place edits of an endpoint invalidate the captured confirmation')
})
