import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildYearbookCompareReport,
  buildYearbookCompareV18,
  computeSourceMixComparison,
  formatYearbookCompareV18Markdown,
} from '../src/lib/yearbook-compare.ts'

const sampleItems = [
  { date: '2026-01-10', source: 'diary', photoCount: 4, author: 'tangwz', title: '冬日散步' },
  { date: '2026-02-14', source: 'diary', photoCount: 3, author: 'lixq', title: '情人节' },
  { date: '2026-03-08', source: 'album', photoCount: 5, author: 'tangwz', title: '春游' },
  { date: '2026-03-20', source: 'album', photoCount: 2, author: 'lixq', title: '春日周末' },
  { date: '2025-01-10', source: 'moment', photoCount: 1, author: 'tangwz', title: '冬日散步' },
  { date: '2025-06-01', source: 'moment', photoCount: 1, author: 'lixq', title: '夏初' },
]

test('computeSourceMixComparison computes source shares, trends, and dominant shift', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const mix = computeSourceMixComparison(report)

  assert.equal(mix.dominantSourceA, 'album')
  assert.equal(mix.dominantSourceB, 'moment')
  assert.equal(mix.shiftedDominant, true)
  assert.equal(mix.mixVerdict, '主力来源由 moment 转向 album')

  const diaryRow = mix.rows.find((row) => row.source === 'diary')
  const momentRow = mix.rows.find((row) => row.source === 'moment')
  assert.ok(diaryRow)
  assert.ok(momentRow)
  assert.equal(diaryRow.shareA, 50)
  assert.equal(diaryRow.shareB, 0)
  assert.equal(diaryRow.trend, 'expanding')
  assert.equal(momentRow.shareA, 0)
  assert.equal(momentRow.shareB, 100)
  assert.equal(momentRow.trend, 'shrinking')
})

test('formatYearbookCompareV18Markdown renders structured markdown summary', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const md = formatYearbookCompareV18Markdown(report)

  assert.match(md, /^# 2026 vs 2025 年鉴对比报告/m)
  assert.match(md, /- 记录条数：4 vs 2 \(\+2\)/)
  assert.match(md, /- 影像数量：14 vs 2 \(\+12\)/)
  assert.match(md, /## 来源分布/)
  assert.match(md, /- diary: 2 \(50%\) vs 0 \(0%\) \[\+2\]/)
})

test('buildYearbookCompareV18 combines sourceMix, markdownReport, and v18Headline', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const v18 = buildYearbookCompareV18(report)

  assert.equal(v18.v18Headline, '主力来源由 moment 转向 album · 2026 vs 2025')
  assert.equal(v18.sourceMix.shiftedDominant, true)
  assert.match(v18.markdownReport, /2026 vs 2025 年鉴对比报告/)
})

test('buildYearbookCompareV18 handles empty items gracefully', () => {
  const emptyReport = buildYearbookCompareReport([], 2026, 2025)
  const v18 = buildYearbookCompareV18(emptyReport)

  assert.deepEqual(v18.sourceMix.rows, [])
  assert.equal(v18.sourceMix.dominantSourceA, null)
  assert.equal(v18.sourceMix.dominantSourceB, null)
  assert.equal(v18.sourceMix.shiftedDominant, false)
  assert.equal(v18.sourceMix.mixVerdict, '暂无内容来源分布对比数据')
  assert.equal(v18.v18Headline, '暂无来源结构与对比报告数据')
  assert.match(v18.markdownReport, /# 2026 vs 2025 年鉴对比报告/)
})
