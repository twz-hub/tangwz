import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildYearbookCompareReport,
  buildYearbookCompareV13,
  computeAuthorSynergySummary,
  computeSeasonalRhythmSummary,
} from '../src/lib/yearbook-compare.ts'

const sampleItems = [
  { date: '2026-01-10', source: 'diary', photoCount: 3, author: 'tangwz', title: '冬日散步' },
  { date: '2026-02-14', source: 'diary', photoCount: 2, author: 'lixq', title: '情人节' },
  { date: '2026-03-08', source: 'album', photoCount: 5, author: 'tangwz', title: '春游' },
  { date: '2026-03-20', source: 'daily', photoCount: 2, author: 'lixq', title: '春日周末' },
  { date: '2025-01-10', source: 'moment', photoCount: 1, author: 'tangwz', title: '冬日散步' },
  { date: '2025-06-01', source: 'moment', photoCount: 1, author: 'lixq', title: '夏初' },
]

test('computeAuthorSynergySummary computes author shares, deltas, and synergy verdict', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const synergy = computeAuthorSynergySummary(report)

  assert.equal(synergy.authors.length, 2)

  const tangwz = synergy.authors.find((a) => a.author === 'tangwz')
  assert.equal(tangwz?.countA, 2)
  assert.equal(tangwz?.countB, 1)
  assert.equal(tangwz?.delta, 1)
  assert.equal(tangwz?.shareA, 50)
  assert.equal(tangwz?.shareB, 50)
  assert.equal(tangwz?.shareDelta, 0)
  assert.equal(tangwz?.trend, 'up')

  const lixq = synergy.authors.find((a) => a.author === 'lixq')
  assert.equal(lixq?.countA, 2)
  assert.equal(lixq?.countB, 1)
  assert.equal(lixq?.delta, 1)
  assert.equal(lixq?.trend, 'up')

  assert.equal(synergy.leadingAuthorA, 'tie')
  assert.equal(synergy.leadingAuthorB, 'tie')
  assert.equal(synergy.synergyVerdict, '双人均衡协同')
})

test('computeSeasonalRhythmSummary identifies peak, growing, and declining seasons', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const rhythm = computeSeasonalRhythmSummary(report)

  assert.equal(rhythm.peakSeasonA?.season, 'spring')
  assert.equal(rhythm.peakSeasonA?.countA, 2)
  assert.equal(rhythm.topGrowingSeason?.season, 'spring')
  assert.equal(rhythm.topGrowingSeason?.delta, 2)
  assert.equal(rhythm.topDecliningSeason?.season, 'summer')
  assert.equal(rhythm.topDecliningSeason?.delta, -1)
  assert.match(rhythm.rhythmBadge, /旺季/)
  assert.match(rhythm.rhythmBadge, /增幅最大/)
})

test('buildYearbookCompareV13 produces coherent v13Headline for active comparison', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const v13 = buildYearbookCompareV13(report)

  assert.match(v13.v13Headline, /双人均衡协同/)
  assert.match(v13.v13Headline, /旺季/)
})

test('buildYearbookCompareV13 handles empty items gracefully', () => {
  const emptyReport = buildYearbookCompareReport([], 2026, 2025)
  const v13 = buildYearbookCompareV13(emptyReport)

  assert.equal(v13.authorSynergy.leadingAuthorA, null)
  assert.equal(v13.authorSynergy.leadingAuthorB, null)
  assert.equal(v13.authorSynergy.synergyVerdict, '暂无作者数据')
  assert.equal(v13.seasonalRhythm.peakSeasonA, null)
  assert.equal(v13.seasonalRhythm.peakSeasonB, null)
  assert.equal(v13.seasonalRhythm.topGrowingSeason, null)
  assert.equal(v13.seasonalRhythm.topDecliningSeason, null)
  assert.equal(v13.seasonalRhythm.rhythmBadge, '暂无季节节奏变化')
  assert.equal(v13.v13Headline, '暂无作者协同与季节节奏对比')
})
