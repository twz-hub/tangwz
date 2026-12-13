import test from 'node:test'
import assert from 'node:assert/strict'

import {
  formatCompactKpiDelta,
  buildHubFreshnessSummary,
} from '../src/lib/hubDataCards.ts'

test('formatCompactKpiDelta formats positive, negative, and flat deltas', () => {
  assert.deepEqual(formatCompactKpiDelta(12, 8, '篇'), {
    delta: 4,
    direction: 'up',
    formatted: '+4篇',
  })

  assert.deepEqual(formatCompactKpiDelta(5, 8, '%'), {
    delta: -3,
    direction: 'down',
    formatted: '-3%',
  })

  assert.deepEqual(formatCompactKpiDelta(10, 10), {
    delta: 0,
    direction: 'flat',
    formatted: '0',
  })
})

test('formatCompactKpiDelta handles decimals and non-finite inputs', () => {
  assert.deepEqual(formatCompactKpiDelta(1.26, 1.01), {
    delta: 0.3,
    direction: 'up',
    formatted: '+0.3',
  })

  assert.deepEqual(formatCompactKpiDelta(Number.NaN, 5), {
    delta: -5,
    direction: 'down',
    formatted: '-5',
  })

  assert.deepEqual(formatCompactKpiDelta(Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY), {
    delta: 0,
    direction: 'flat',
    formatted: '0',
  })
})

test('buildHubFreshnessSummary handles empty card list', () => {
  assert.deepEqual(buildHubFreshnessSummary([]), {
    totalCount: 0,
    activeSignalCount: 0,
    coveragePercent: 0,
    summaryLabel: '暂无数据卡',
  })
})

test('buildHubFreshnessSummary counts cards with active signals', () => {
  const cards = [
    {
      id: 'days',
      label: '相恋天数',
      value: '100',
      subtext: 'days',
      to: '/love',
      tone: 'pink',
      badge: '纪念',
    },
    {
      id: 'posts',
      label: '博客文章',
      value: '12',
      subtext: 'posts',
      to: '/blog',
      tone: 'indigo',
      sparkline: [1, 2, 3],
    },
    {
      id: 'habits',
      label: '今日习惯',
      value: '2/4',
      subtext: 'habits',
      to: '/todos',
      tone: 'emerald',
      progressRing: 50,
    },
    {
      id: 'devices',
      label: '在线设备',
      value: '1/2',
      subtext: 'devices',
      to: '/about',
      tone: 'amber',
      sparkline: [],
    },
  ]

  assert.deepEqual(buildHubFreshnessSummary(cards), {
    totalCount: 4,
    activeSignalCount: 3,
    coveragePercent: 75,
    summaryLabel: '信号 · 覆盖 3/4 (75%)',
  })
})
