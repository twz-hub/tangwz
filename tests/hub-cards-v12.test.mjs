import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  buildHubCategoryBreakdown,
  buildHubDataSummary,
} from '../src/lib/hubDataCards.ts'

test('hub-cards v12: buildHubCategoryBreakdown summarizes all visible cards by category', () => {
  const report = buildHubDataSummary({
    anniversary: '2024-05-20',
    blogSince: '2024-01-01',
    nowMs: Date.parse('2026-12-13T00:00:00Z'),
  })

  const breakdown = buildHubCategoryBreakdown(report.cards, report.cards.length)
  assert.equal(breakdown.visibleCount, report.cards.length)
  assert.equal(breakdown.totalCount, report.cards.length)
  assert.deepEqual(
    breakdown.items.map((item) => [item.category, item.count]),
    [
      ['love', 2],
      ['content', 2],
      ['system', 2],
    ],
  )
  assert.equal(breakdown.dominantCategory, 'love')
  assert.equal(breakdown.summaryLabel, '显示 6/6 项 · 恋爱 2 · 内容 2 · 系统 2')
})

test('hub-cards v12: buildHubCategoryBreakdown handles filtered subset and empty list', () => {
  const report = buildHubDataSummary({
    anniversary: '2024-05-20',
    blogSince: '2024-01-01',
    nowMs: Date.parse('2026-12-13T00:00:00Z'),
  })

  const contentOnly = report.cards.filter((c) => c.category === 'content')
  const subset = buildHubCategoryBreakdown(contentOnly, report.cards.length)
  assert.equal(subset.visibleCount, 2)
  assert.equal(subset.totalCount, 6)
  assert.equal(subset.dominantCategory, 'content')
  assert.equal(subset.summaryLabel, '显示 2/6 项 · 内容 2')

  const empty = buildHubCategoryBreakdown([], report.cards.length)
  assert.equal(empty.visibleCount, 0)
  assert.equal(empty.totalCount, 6)
  assert.equal(empty.dominantCategory, null)
  assert.equal(empty.summaryLabel, '显示 0/6 项')
})

test('hub-cards v12: HubDataCards.vue integrates buildHubCategoryBreakdown', () => {
  const vue = readFileSync('src/components/HubDataCards.vue', 'utf8')
  assert.ok(vue.includes('buildHubCategoryBreakdown'))
  assert.ok(vue.includes('categoryBreakdown.summaryLabel'))
  assert.ok(vue.includes('data-category-breakdown="true"'))
})
