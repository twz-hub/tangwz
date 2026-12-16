import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  applyLocalBatchRollback, decodeLocalBatchFilter, emptyLocalBatchFilter, emptyLocalBatchHistory, emptyLocalBatchDetailFilter, encodeLocalBatchFilter,
  encodeLocalBatchHistory, encodeLocalBatchFilterBundle, decodeLocalBatchFilterBundle, filterLocalBatchHistory,
  projectLocalBatchHistory, invalidateLocalBatches, localBatchHistoryExportLimit, planLocalBatchHistoryExport,
  localBatchHistoryLimit, planLocalBatchRollback, recordLocalBatch, saveLocalBatchFilterPreset, updateLocalBatchFilterPreset,
} from '../src/lib/local-batch-history.ts'

const entry = (from, to, changed = 1, blocked = 0) => ({
  action: to, selected: changed + blocked, changed, blocked,
  transitions: [{ from, to, count: changed }],
})

test('local bulk history bounds immutable redacted decisions and ignores no-op attempts', () => {
  let history = emptyLocalBatchHistory()
  assert.equal(recordLocalBatch(history, '{}', '{}', entry('skip', 'copy')), history)
  for (let i = 0; i < 7; i++) history = recordLocalBatch(history, JSON.stringify([i]), JSON.stringify([i + 1]), entry(i % 2 ? 'copy' : 'skip', i % 2 ? 'skip' : 'copy', 1, 1))
  assert.equal(history.entries.length, localBatchHistoryLimit)
  assert.equal(history.next, 8)
  assert.equal(history.entries[0].id, 2)
  assert.equal(history.entries.at(-1).blocked, 1)
  assert.equal(history.entries.reduce((sum, row) => sum + row.transitions.reduce((n, transition) => n + transition.count, 0), 0), 6)
  assert.ok(history.entries.every(row => row.before.length <= 4096 && row.after.length <= 4096))
  assert.equal(JSON.stringify(history).includes('secret'), false)
  assert.throws(() => recordLocalBatch(history, 'x'.repeat(4097), 'safe', entry('skip', 'copy')), /invalid batch/u)
  assert.throws(() => recordLocalBatch(history, 'a', 'b', { ...entry('skip', 'copy'), changed: 2, selected: 1 }), /invalid batch/u)
})

test('Block83 history filters share through a versioned preview and export redacted decisions only', () => {
  const filter = { query: '阻止', action: 'copy', state: 'active', blocked: 'blocked' }
  const raw = encodeLocalBatchFilter(filter)
  assert.deepEqual(decodeLocalBatchFilter(raw), filter)
  assert.equal(raw.includes('secret'), false)
  assert.throws(() => decodeLocalBatchFilter(JSON.stringify({ format: 'tangwz-batch-history-filter', version: 1, filter, extra: 1 })), /format/u)
  assert.throws(() => decodeLocalBatchFilter(JSON.stringify({ format: 'wrong', version: 1, filter })), /format/u)
  let history = emptyLocalBatchHistory()
  history = recordLocalBatch(history, 'private-before', 'private-after', entry('skip', 'copy', 1, 1))
  const json = encodeLocalBatchHistory(history, filter, 'json')
  assert.equal(JSON.parse(json).version, 2, 'the expanded statistics envelope uses an explicit new version')
  assert.deepEqual(JSON.parse(json).entries[0], { id: 1, action: 'copy', state: 'active', selected: 2, changed: 1, blocked: 1,
    transitions: [{ from: 'skip', to: 'copy', count: 1 }] })
  assert.equal(json.includes('private-before'), false)
  assert.ok(encodeLocalBatchHistory(history, filter, 'csv').includes('决定变化'))
  assert.ok(encodeLocalBatchHistory(history, filter, 'json').length <= localBatchHistoryExportLimit)
})

test('Block85 v2 shares and history statistics use strict bounded exact projections', () => {
  const filter = { query: '阻止', action: 'copy', state: 'active', blocked: 'blocked' }
  const details = { minChanged: 2, minBlocked: 1, from: 'skip', to: 'copy' }
  const rawV2 = encodeLocalBatchFilterBundle(filter, details)
  assert.ok(rawV2.length <= 1024)
  assert.deepEqual(JSON.parse(rawV2), { format: 'tangwz-batch-history-filter', version: 2, filter: { ...filter, ...details } })
  assert.deepEqual(Object.keys(JSON.parse(rawV2).filter).sort(), ['action', 'blocked', 'from', 'minBlocked', 'minChanged', 'query', 'state', 'to'])
  assert.deepEqual(decodeLocalBatchFilterBundle(rawV2), { version: 2, filter, details })
  const legacy = encodeLocalBatchFilter(filter)
  assert.deepEqual(decodeLocalBatchFilterBundle(legacy), { version: 1, filter, details: emptyLocalBatchDetailFilter() })
  assert.throws(() => decodeLocalBatchFilterBundle(JSON.stringify({ format: 'tangwz-batch-history-filter', version: 2,
    filter: { ...filter, ...details, secret: 'x' } })), /format/u)
  assert.throws(() => decodeLocalBatchFilterBundle(JSON.stringify({ format: 'tangwz-batch-history-filter', version: 2,
    filter: { ...filter, ...details, minChanged: 9 } })), /filter/u)
  assert.throws(() => encodeLocalBatchFilterBundle(filter, { ...details, to: 'private' }), /filter/u)

  let history = emptyLocalBatchHistory()
  history = recordLocalBatch(history, 'a', 'b', entry('skip', 'copy', 2, 1))
  history = recordLocalBatch(history, 'b', 'c', entry('copy', 'replace', 1, 0))
  assert.equal(planLocalBatchRollback(history, 1, 'c').steps, 2, 'presentation filters do not trim the active rollback suffix')
  history = invalidateLocalBatches(history)
  history = { ...history, entries: [{ ...history.entries[0], state: 'undone', before: '', after: '' }, history.entries[1]] }
  const projection = projectLocalBatchHistory(history, emptyLocalBatchFilter(), emptyLocalBatchDetailFilter())
  assert.deepEqual(projection.statistics, { retained: 2, displayed: 2, active: 0, undone: 1, invalid: 1,
    selected: 4, changed: 3, blocked: 1 })
  const invalidDisplayFilter = projectLocalBatchHistory(history, emptyLocalBatchFilter(),
    { ...emptyLocalBatchDetailFilter(), minChanged: 9 })
  assert.equal(invalidDisplayFilter.retained, 2, 'invalid presentation filters do not hide the canonical retained count')
  assert.equal(invalidDisplayFilter.statistics.retained, 2)
  assert.deepEqual(invalidDisplayFilter.entries, [])
  assert.deepEqual(JSON.parse(encodeLocalBatchHistory(history, emptyLocalBatchFilter(), 'json')).statistics, projection.statistics)
  const filtered = encodeLocalBatchHistory(history, { ...emptyLocalBatchFilter(), action: 'copy' }, 'json', details)
  assert.deepEqual(JSON.parse(filtered).statistics, { retained: 2, displayed: 1, active: 0, undone: 1, invalid: 0,
    selected: 3, changed: 2, blocked: 1 })
  assert.match(encodeLocalBatchHistory(history, { ...emptyLocalBatchFilter(), action: 'copy' }, 'csv', details), /重复改变项数合计（非唯一项目数）,2/u)
  assert.equal(filtered.includes('\"before\"'), false, 'export never includes reversible snapshots')
  assert.equal(filtered.includes('\"after\"'), false, 'export never includes reversible snapshots')
  const plan = planLocalBatchHistoryExport(history, { ...emptyLocalBatchFilter(), action: 'copy' }, 'json', details)
  assert.equal(plan.payload, filtered, 'preflight and exported bytes share the exact same serializer output')
  assert.equal(plan.characters, filtered.length)
  assert.equal(plan.limit, localBatchHistoryExportLimit)
  assert.ok(plan.characters <= plan.limit)
  assert.equal(plan.retained, 2)
  assert.equal(plan.displayed, 1)
  const emptyPlan = planLocalBatchHistoryExport(history, { ...emptyLocalBatchFilter(), query: 'missing' }, 'json')
  assert.equal(emptyPlan.displayed, 0)
  assert.equal(JSON.parse(emptyPlan.payload).entries.length, 0,
    'empty export preflight cannot broaden to the retained history')
})

test('batch-history filter presets are copied, bounded and presentation-only', () => {
  const filter = { query: '阻止', action: 'copy', state: 'active', blocked: 'blocked' }
  const saved = saveLocalBatchFilterPreset([], '阻止批次', filter)
  assert.ok(saved)
  filter.query = 'private payload'
  assert.equal(saved[0].filter.query, '阻止')
  assert.equal(saveLocalBatchFilterPreset(saved, '阻止批次', filter), null)
  assert.equal(saveLocalBatchFilterPreset(saved, 'x'.repeat(25), filter), null)
  assert.equal(saveLocalBatchFilterPreset(saved, '第二个', { ...filter, query: '' }).length, 2)
  assert.equal(saveLocalBatchFilterPreset(saved, '坏\u0000名', filter), null)
})

test('batch-history filters search only bounded fixed decision metadata and never change rollback scope', () => {
  let history = emptyLocalBatchHistory()
  history = recordLocalBatch(history, 'secret-name secret-filter', 'other-secret', {
    ...entry('skip', 'copy', 1, 1), action: 'copy', transitions: [{ from: 'skip', to: 'copy', count: 1 }],
  })
  history = recordLocalBatch(history, 'other-secret', 'third-secret', entry('copy', 'replace'))
  const filtered = filterLocalBatchHistory(history, { ...emptyLocalBatchFilter(), action: 'copy', query: '阻止 1 项' })
  assert.deepEqual(filtered.map(row => row.id), [1])
  assert.equal(filterLocalBatchHistory(history, { ...emptyLocalBatchFilter(), state: 'active', blocked: 'blocked' }).length, 1)
  assert.equal(filterLocalBatchHistory(history, { ...emptyLocalBatchFilter(), query: 'secret-name' }).length, 0)
  assert.equal(filterLocalBatchHistory(history, { ...emptyLocalBatchFilter(), query: 'x'.repeat(81) }).length, 0)
  const plan = planLocalBatchRollback(history, 1, 'third-secret')
  assert.equal(plan.steps, 2, 'rollback still covers hidden suffix entries regardless of presentation filters')
})

test('Block84 management updates one exact preset and detail filters share export scope without changing rollback suffix', () => {
  const original = saveLocalBatchFilterPreset([], '有阻止', { ...emptyLocalBatchFilter(), blocked: 'blocked' })
  const other = saveLocalBatchFilterPreset(original, '全部复制', { ...emptyLocalBatchFilter(), action: 'copy' })
  assert.ok(other)
  const target = other[0]
  const renamed = updateLocalBatchFilterPreset(other, target, '有阻止（改名）', target.filter)
  assert.equal(renamed[0].name, '有阻止(改名)', 'preset names retain existing NFKC normalization')
  assert.equal(other[0].name, '有阻止', 'update is immutable')
  assert.equal(updateLocalBatchFilterPreset(renamed, target, 'stale', target.filter), null)
  assert.equal(updateLocalBatchFilterPreset(other, target, '全部复制', target.filter), null, 'cannot collide with another preset')
  assert.equal(updateLocalBatchFilterPreset(other, target, '坏\u0000名', target.filter), null)

  let history = emptyLocalBatchHistory()
  history = recordLocalBatch(history, 'a', 'b', entry('skip', 'copy', 2, 1))
  history = recordLocalBatch(history, 'b', 'c', entry('copy', 'replace', 1, 0))
  const details = { ...emptyLocalBatchDetailFilter(), minChanged: 2, minBlocked: 1, from: 'skip', to: 'copy' }
  assert.deepEqual(filterLocalBatchHistory(history, emptyLocalBatchFilter(), details).map(row => row.id), [1])
  assert.deepEqual(JSON.parse(encodeLocalBatchHistory(history, emptyLocalBatchFilter(), 'json', details)).entries.map(row => row.id), [1])
  assert.match(encodeLocalBatchHistory(history, emptyLocalBatchFilter(), 'csv', details), /导出批次数,1/u)
  assert.deepEqual(filterLocalBatchHistory(history, emptyLocalBatchFilter(), { ...details, from: 'skip', to: 'replace' }), [])
  assert.deepEqual(filterLocalBatchHistory(history, emptyLocalBatchFilter(), { ...details, minChanged: 9 }), [])
  assert.throws(() => encodeLocalBatchHistory(history, emptyLocalBatchFilter(), 'json', { ...details, to: 'secret' }), /history/u)
  assert.equal(planLocalBatchRollback(history, 1, 'c').steps, 2, 'detail filters never trim the active rollback suffix')
})

test('rollback only consumes an exact active suffix and stale callbacks cannot replay', () => {
  let history = emptyLocalBatchHistory()
  history = recordLocalBatch(history, 'a', 'b', entry('skip', 'copy'))
  const first = history.entries[0]
  history = recordLocalBatch(history, 'b', 'c', entry('copy', 'replace', 1, 1))
  const second = history.entries[1]
  const plan = planLocalBatchRollback(history, first.id, 'c')
  assert.equal(plan.steps, 2)
  assert.equal(plan.changed, 2)
  assert.equal(plan.before, 'a')
  const undone = applyLocalBatchRollback(history, plan, 'c')
  assert.equal(undone.entries.every(row => row.state === 'undone'), true)
  assert.equal(applyLocalBatchRollback(undone, plan, 'c'), null)
  assert.equal(planLocalBatchRollback(history, first.id, 'changed'), null)
  assert.equal(planLocalBatchRollback(history, second.id, 'c').before, 'b')
  assert.deepEqual(applyLocalBatchRollback(history, plan, 'c'), undone)
  assert.equal(applyLocalBatchRollback(undone, plan, 'c'), null, 'the advanced history identity makes old callbacks stale')
})

test('manual invalidation releases reversible snapshots and a new branch cannot revive the old one', () => {
  let history = emptyLocalBatchHistory()
  history = recordLocalBatch(history, 'a', 'b', entry('skip', 'copy'))
  const old = history.entries[0]
  const invalid = invalidateLocalBatches(history)
  assert.equal(invalid.entries[0].state, 'invalid')
  assert.equal(invalid.entries[0].before, '')
  assert.equal(invalid.entries[0].after, '')
  assert.equal(planLocalBatchRollback(invalid, old.id, 'b'), null)
  const branched = recordLocalBatch(invalid, 'x', 'y', entry('copy', 'replace'))
  assert.equal(branched.entries.some(row => row.state === 'active' && row.id === old.id), false)
})
