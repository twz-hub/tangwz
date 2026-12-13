import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildYearbookCompareReport,
  buildYearbookCompareV17,
  computeBalanceMomentumComparison,
  computePhotoDensityComparison,
} from '../src/lib/yearbook-compare.ts'

const sampleItems = [
  { date: '2026-01-10', source: 'diary', photoCount: 4, author: 'tangwz', title: '冬日散步' },
  { date: '2026-02-14', source: 'diary', photoCount: 3, author: 'lixq', title: '情人节' },
  { date: '2026-03-08', source: 'album', photoCount: 5, author: 'tangwz', title: '春游' },
  { date: '2026-03-20', source: 'album', photoCount: 2, author: 'lixq', title: '春日周末' },
  { date: '2025-01-10', source: 'moment', photoCount: 1, author: 'tangwz', title: '冬日散步' },
  { date: '2025-06-01', source: 'moment', photoCount: 1, author: 'lixq', title: '夏初' },
]

test('computePhotoDensityComparison computes photo totals, per-entry averages, and tiers', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const density = computePhotoDensityComparison(report)

  assert.equal(density.photosA, 14)
  assert.equal(density.photosB, 2)
  assert.equal(density.photosDelta, 12)
  assert.equal(density.photosPerEntryA, 3.5)
  assert.equal(density.photosPerEntryB, 1)
  assert.equal(density.photosPerEntryDelta, 2.5)
  assert.equal(density.densityTierA, 'rich')
  assert.equal(density.densityTierB, 'light')
  assert.match(density.densityVerdict, /篇均影像升至 3\.5 张 \(\+2\.5\)/)
})

test('computeBalanceMomentumComparison tracks balance score and co-active months direction', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const momentum = computeBalanceMomentumComparison(report)

  assert.equal(momentum.coActiveMonthsA, report.synergy.coActiveMonthsA)
  assert.equal(momentum.coActiveMonthsB, report.synergy.coActiveMonthsB)
  assert.equal(momentum.coActiveMonthsDelta, report.synergy.coActiveMonthsA - report.synergy.coActiveMonthsB)
  assert.equal(momentum.balanceScoreA, report.synergy.balanceScoreA)
  assert.equal(momentum.balanceScoreB, report.synergy.balanceScoreB)
  assert.equal(momentum.synergyDirection, 'improving')
  assert.match(momentum.momentumVerdict, /共同活跃月份增至|双人均衡度提升至/)
})

test('buildYearbookCompareV17 produces coherent v17Headline for active comparison', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const v17 = buildYearbookCompareV17(report)

  assert.match(v17.v17Headline, /篇均影像升至 3\.5 张/)
  assert.match(v17.v17Headline, / · /)
})

test('buildYearbookCompareV17 handles empty items gracefully', () => {
  const emptyReport = buildYearbookCompareReport([], 2026, 2025)
  const v17 = buildYearbookCompareV17(emptyReport)

  assert.equal(v17.photoDensity.photosA, 0)
  assert.equal(v17.photoDensity.photosB, 0)
  assert.equal(v17.photoDensity.photosDelta, 0)
  assert.equal(v17.photoDensity.photosPerEntryA, 0)
  assert.equal(v17.photoDensity.photosPerEntryB, 0)
  assert.equal(v17.photoDensity.densityTierA, 'empty')
  assert.equal(v17.photoDensity.densityTierB, 'empty')
  assert.equal(v17.photoDensity.densityVerdict, '暂无影像密度对比数据')

  assert.equal(v17.balanceMomentum.balanceDelta, 0)
  assert.equal(v17.balanceMomentum.coActiveMonthsDelta, 0)
  assert.equal(v17.balanceMomentum.synergyDirection, 'empty')
  assert.equal(v17.balanceMomentum.momentumVerdict, '暂无双人协同动量数据')

  assert.equal(v17.v17Headline, '暂无影像密度与协同动量对比')
})
