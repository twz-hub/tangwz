import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildYearbookCompareReport,
  buildYearbookCompareV14,
  computeMonthlyVolatilitySummary,
  computeSourceMixSummary,
} from '../src/lib/yearbook-compare.ts'

const sampleItems = [
  { date: '2026-01-10', source: 'diary', photoCount: 3, author: 'tangwz', title: '冬日散步' },
  { date: '2026-02-14', source: 'diary', photoCount: 2, author: 'lixq', title: '情人节' },
  { date: '2026-03-08', source: 'album', photoCount: 5, author: 'tangwz', title: '春游' },
  { date: '2026-03-20', source: 'album', photoCount: 2, author: 'lixq', title: '春日周末' },
  { date: '2025-01-10', source: 'moment', photoCount: 1, author: 'tangwz', title: '冬日散步' },
  { date: '2025-06-01', source: 'moment', photoCount: 1, author: 'lixq', title: '夏初' },
]

test('computeSourceMixSummary computes source shares, deltas, and mix verdict', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const mix = computeSourceMixSummary(report)

  assert.equal(mix.sources.length, 4)

  const diary = mix.sources.find((s) => s.source === 'diary')
  assert.equal(diary?.countA, 2)
  assert.equal(diary?.countB, 0)
  assert.equal(diary?.delta, 2)
  assert.equal(diary?.shareA, 50)
  assert.equal(diary?.shareB, 0)
  assert.equal(diary?.shareDelta, 50)
  assert.equal(diary?.trend, 'up')

  const moment = mix.sources.find((s) => s.source === 'moment')
  assert.equal(moment?.countA, 0)
  assert.equal(moment?.countB, 2)
  assert.equal(moment?.delta, -2)
  assert.equal(moment?.trend, 'down')

  assert.equal(mix.dominantSourceA?.source, 'diary')
  assert.equal(mix.dominantSourceB?.source, 'moment')
  assert.equal(mix.topGrowingSource?.source, 'diary')
  assert.equal(mix.topDecliningSource?.source, 'moment')
  assert.match(mix.mixVerdict, /重心倾向/)
})

test('computeMonthlyVolatilitySummary identifies active months, peaks, and monthly extremes', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const vol = computeMonthlyVolatilitySummary(report)

  assert.equal(vol.activeMonthsA, 3)
  assert.equal(vol.activeMonthsB, 2)
  assert.equal(vol.activeMonthsDelta, 1)
  assert.equal(vol.peakMonthA?.month, 3)
  assert.equal(vol.peakMonthA?.count, 2)
  assert.equal(vol.mostImprovedMonth?.month, 3)
  assert.equal(vol.mostImprovedMonth?.delta, 2)
  assert.equal(vol.mostDeclinedMonth?.month, 6)
  assert.equal(vol.mostDeclinedMonth?.delta, -1)
  assert.match(vol.consistencyVerdict, /波峰集中/)
})

test('buildYearbookCompareV14 produces coherent v14Headline for active comparison', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const v14 = buildYearbookCompareV14(report)

  assert.match(v14.v14Headline, /重心倾向/)
  assert.match(v14.v14Headline, /波峰集中/)
  assert.match(v14.v14Headline, /单月增幅最大/)
})

test('buildYearbookCompareV14 handles empty items gracefully', () => {
  const emptyReport = buildYearbookCompareReport([], 2026, 2025)
  const v14 = buildYearbookCompareV14(emptyReport)

  assert.equal(v14.sourceMix.dominantSourceA, null)
  assert.equal(v14.sourceMix.dominantSourceB, null)
  assert.equal(v14.sourceMix.topGrowingSource, null)
  assert.equal(v14.sourceMix.topDecliningSource, null)
  assert.equal(v14.sourceMix.mixVerdict, '暂无来源数据')
  assert.equal(v14.monthlyVolatility.peakMonthA, null)
  assert.equal(v14.monthlyVolatility.peakMonthB, null)
  assert.equal(v14.monthlyVolatility.mostImprovedMonth, null)
  assert.equal(v14.monthlyVolatility.mostDeclinedMonth, null)
  assert.equal(v14.monthlyVolatility.consistencyVerdict, '暂无月度数据')
  assert.equal(v14.v14Headline, '暂无来源结构与月度波动对比')
})
