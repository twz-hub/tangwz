import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  buildHubDataSummary,
  buildHubPinnedSummary,
} from '../src/lib/hubDataCards.ts'

test('hub-cards v11: buildHubPinnedSummary returns empty state when no cards are pinned', () => {
  const report = buildHubDataSummary({
    anniversary: '2024-05-20',
    blogSince: '2024-01-01',
    nowMs: Date.parse('2026-12-13T00:00:00Z'),
  })

  const summary = buildHubPinnedSummary(report.cards, [])
  assert.equal(summary.count, 0)
  assert.equal(summary.hasPinned, false)
  assert.equal(summary.items.length, 0)
  assert.equal(summary.summaryLabel, '未置顶指标')
})

test('hub-cards v11: buildHubPinnedSummary preserves pin order, deduplicates, and ignores unknown ids', () => {
  const report = buildHubDataSummary({
    anniversary: '2024-05-20',
    blogSince: '2024-01-01',
    nowMs: Date.parse('2026-12-13T00:00:00Z'),
    posts: [{ slug: 'hello', title: 'Hello', author: 'tangwz', created_at: 1700000000 }],
    devices: [{ id: 'd1', name: 'PC', online: true, author: 'tangwz' }],
  })

  const summary = buildHubPinnedSummary(report.cards, ['devices', 'unknown-id', 'posts', 'devices'])
  assert.equal(summary.count, 2)
  assert.equal(summary.hasPinned, true)
  assert.deepEqual(
    summary.items.map((item) => item.id),
    ['devices', 'posts'],
  )
  assert.ok(summary.summaryLabel.startsWith('已置顶 2 项 · '))
  assert.ok(summary.summaryLabel.includes(`${summary.items[0].label} ${summary.items[0].value}`))
  assert.ok(summary.summaryLabel.includes(`${summary.items[1].label} ${summary.items[1].value}`))
})

test('hub-cards v11: HubDataCards.vue integrates buildHubPinnedSummary', () => {
  const vue = readFileSync('src/components/HubDataCards.vue', 'utf8')
  assert.ok(vue.includes('buildHubPinnedSummary'))
  assert.ok(vue.includes('pinnedSummary.hasPinned'))
  assert.ok(vue.includes('data-pinned-summary="true"'))
})
