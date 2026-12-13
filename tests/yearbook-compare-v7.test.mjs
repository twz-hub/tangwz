import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildYearbookCompareReport,
  buildYearbookCompareV7,
  computeAuthorBalanceShift,
  computeQuarterlyShift,
} from '../src/lib/yearbook-compare.ts'

const sampleItems = [
  { date: '2026-01-10', source: 'diary', photoCount: 3, author: 'tangwz', title: '冬日散步', excerpt: '海边咖啡' },
  { date: '2026-02-14', source: 'moment', photoCount: 2, author: 'lixq', title: '情人节', excerpt: '一起做饭' },
  { date: '2026-03-08', source: 'album', photoCount: 5, author: 'tangwz', title: '春游', excerpt: '樱花公园' },
  { date: '2026-04-20', source: 'daily', photoCount: 2, author: 'lixq', title: '周末', excerpt: '电影与晚风' },
  { date: '2025-01-10', source: 'diary', photoCount: 1, author: 'tangwz', title: '去年冬日', excerpt: '雪夜火锅' },
  { date: '2025-06-01', source: 'moment', photoCount: 1, author: 'lixq', title: '夏初', excerpt: '散步' },
]

test('computeQuarterlyShift identifies best quarters and biggest gain/drop', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const shift = computeQuarterlyShift(report.quarterlyMomentum)
  assert.equal(shift.bestQuarterA?.quarter, 'Q1')
  assert.equal(shift.bestQuarterB?.quarter, 'Q1')
  assert.equal(shift.biggestGainQuarter?.quarter, 'Q1')
  assert.equal(shift.biggestDropQuarter, null)

  const reversedReport = buildYearbookCompareReport(sampleItems, 2025, 2026)
  const reversedShift = computeQuarterlyShift(reversedReport.quarterlyMomentum)
  assert.equal(reversedShift.biggestDropQuarter?.quarter, 'Q1')
})

test('computeAuthorBalanceShift computes shares and balance trend', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const balance = computeAuthorBalanceShift(report)
  assert.equal(balance.tangwzShareA, 50)
  assert.equal(balance.lixqShareA, 50)
  assert.equal(balance.tangwzShareB, 50)
  assert.equal(balance.lixqShareB, 50)
  assert.equal(balance.tangwzShareDelta, 0)
  assert.equal(balance.balanceDelta, 0)
  assert.equal(balance.balanceTrend, 'steady')
})

test('computeAuthorBalanceShift detects more-balanced and less-balanced trends', () => {
  const skewedItems = [
    { date: '2026-01-01', source: 'diary', photoCount: 1, author: 'tangwz' },
    { date: '2026-02-01', source: 'diary', photoCount: 1, author: 'lixq' },
    { date: '2025-01-01', source: 'diary', photoCount: 1, author: 'tangwz' },
    { date: '2025-02-01', source: 'diary', photoCount: 1, author: 'tangwz' },
    { date: '2025-03-01', source: 'diary', photoCount: 1, author: 'tangwz' },
  ]
  const moreBalancedReport = buildYearbookCompareReport(skewedItems, 2026, 2025)
  const moreBalanced = computeAuthorBalanceShift(moreBalancedReport)
  assert.equal(moreBalanced.balanceTrend, 'more-balanced')
  assert.ok(moreBalanced.balanceDelta > 0)

  const lessBalancedReport = buildYearbookCompareReport(skewedItems, 2025, 2026)
  const lessBalanced = computeAuthorBalanceShift(lessBalancedReport)
  assert.equal(lessBalanced.balanceTrend, 'less-balanced')
  assert.ok(lessBalanced.balanceDelta < 0)
})

test('buildYearbookCompareV7 summarizes echoDensityRate and v7Headline', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const v7 = buildYearbookCompareV7(report)
  // 1 same-day echo (01-10) out of 4 entries in 2026 => 25%
  assert.equal(v7.echoDensityRate, 25)
  assert.equal(v7.v7Headline, '高光季度 Q1 · 共创均衡度持平 · 同日回响率 25%')
})

test('buildYearbookCompareV7 handles empty items gracefully', () => {
  const emptyReport = buildYearbookCompareReport([], 2026, 2025)
  const v7 = buildYearbookCompareV7(emptyReport)
  assert.equal(v7.quarterlyShift.bestQuarterA, null)
  assert.equal(v7.quarterlyShift.bestQuarterB, null)
  assert.equal(v7.quarterlyShift.biggestGainQuarter, null)
  assert.equal(v7.quarterlyShift.biggestDropQuarter, null)
  assert.equal(v7.authorShift.tangwzShareA, 0)
  assert.equal(v7.echoDensityRate, 0)
  assert.equal(v7.v7Headline, '暂无季度峰值 · 共创均衡度持平 · 同日回响率 0%')
})
