import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  buildHubDataSummary,
  buildHubTrendMomentum,
} from '../src/lib/hubDataCards.ts'

test('hub-cards v13: buildHubTrendMomentum summarizes rising, flat, and falling cards', () => {
  const report = buildHubDataSummary({
    anniversary: '2024-05-20',
    blogSince: '2024-01-01',
    nowMs: Date.parse('2026-12-13T00:00:00Z'),
    posts: [
      { slug: 'p1', title: 'First', author: 'tangwz', created_at: 1700000000 },
    ],
    guestbook: [
      { id: 1, nickname: 'a', content: 'hi', created_at: Math.floor(Date.parse('2026-12-12T00:00:00Z') / 1000) },
    ],
    wishes: [{ id: 1, done: true }, { id: 2, done: false }],
    devices: [{ id: 'd1', name: 'PC', online: true, author: 'tangwz' }],
    habitCompletedToday: 2,
    habitTotal: 3,
  })

  const momentum = buildHubTrendMomentum(report.cards)
  assert.equal(momentum.totalCount, report.cards.length)
  assert.equal(momentum.upCount + momentum.flatCount + momentum.downCount, report.cards.length)
  assert.ok(['up', 'flat', 'down'].includes(momentum.overallDirection))
  assert.ok(momentum.summaryLabel.startsWith('趋势 · '))
})

test('hub-cards v13: buildHubTrendMomentum handles mixed trends and empty list', () => {
  const mixed = buildHubTrendMomentum([
    {
      id: 'days',
      label: 'Days',
      value: '100',
      subtext: '',
      to: '/love',
      tone: 'pink',
      trendDelta: '+1',
    },
    {
      id: 'posts',
      label: 'Posts',
      value: '10',
      subtext: '',
      to: '/blog',
      tone: 'indigo',
      trendDelta: '0',
    },
    {
      id: 'devices',
      label: 'Devices',
      value: '1/2',
      subtext: '',
      to: '/tangwz',
      tone: 'amber',
      trendDelta: '-1',
    },
    {
      id: 'habits',
      label: 'Habits',
      value: '2/2',
      subtext: '',
      to: '/todos',
      tone: 'emerald',
      trendDelta: '+2',
    },
  ])

  assert.equal(mixed.totalCount, 4)
  assert.equal(mixed.upCount, 2)
  assert.equal(mixed.flatCount, 1)
  assert.equal(mixed.downCount, 1)
  assert.equal(mixed.overallDirection, 'up')
  assert.equal(mixed.topRisingCardId, 'days')
  assert.equal(mixed.summaryLabel, '趋势 · 上升 2 · 持平 1 · 下降 1')

  const empty = buildHubTrendMomentum([])
  assert.equal(empty.totalCount, 0)
  assert.equal(empty.upCount, 0)
  assert.equal(empty.flatCount, 0)
  assert.equal(empty.downCount, 0)
  assert.equal(empty.overallDirection, 'flat')
  assert.equal(empty.topRisingCardId, null)
  assert.equal(empty.summaryLabel, '暂无趋势数据')
})

test('hub-cards v13: HubDataCards.vue integrates buildHubTrendMomentum', () => {
  const vue = readFileSync('src/components/HubDataCards.vue', 'utf8')
  assert.ok(vue.includes('buildHubTrendMomentum'))
  assert.ok(vue.includes('trendMomentum.summaryLabel'))
  assert.ok(vue.includes('data-trend-momentum="true"'))
  assert.ok(vue.includes(':data-trend-direction="trendMomentum.overallDirection"'))
})
