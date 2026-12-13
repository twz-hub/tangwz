import test from 'node:test'
import assert from 'node:assert/strict'

import {
  formatHubCardDelta,
  buildHubCardFreshnessSummary,
  buildHubSpotlightCard,
} from '../src/lib/hubDataCards.ts'

test('formatHubCardDelta handles non-finite and zero-delta inputs', () => {
  assert.deepEqual(formatHubCardDelta(Number.NaN, 10), {
    delta: 0,
    percent: null,
    direction: 'flat',
    formatted: '持平',
  })

  assert.deepEqual(formatHubCardDelta(5, 5, '篇'), {
    delta: 0,
    percent: 0,
    direction: 'flat',
    formatted: '持平',
  })
})

test('formatHubCardDelta formats positive, negative, and zero-baseline deltas', () => {
  assert.deepEqual(formatHubCardDelta(12, 8, '篇'), {
    delta: 4,
    percent: 50,
    direction: 'up',
    formatted: '+4篇 (+50%)',
  })

  assert.deepEqual(formatHubCardDelta(8, 10), {
    delta: -2,
    percent: -20,
    direction: 'down',
    formatted: '-2 (-20%)',
  })

  assert.deepEqual(formatHubCardDelta(3, 0, '条'), {
    delta: 3,
    percent: null,
    direction: 'up',
    formatted: '+3条',
  })
})

test('buildHubCardFreshnessSummary classifies unknown, fresh, aging, and stale timestamps', () => {
  const nowMs = 1_700_000_000_000

  assert.deepEqual(buildHubCardFreshnessSummary(null, nowMs), {
    status: 'unknown',
    ageMinutes: null,
    label: '暂无更新',
  })

  assert.deepEqual(buildHubCardFreshnessSummary(nowMs + 5_000, nowMs), {
    status: 'fresh',
    ageMinutes: 0,
    label: '刚刚更新',
  })

  assert.deepEqual(buildHubCardFreshnessSummary(nowMs - 10 * 60_000, nowMs), {
    status: 'fresh',
    ageMinutes: 10,
    label: '10分钟前',
  })

  assert.deepEqual(buildHubCardFreshnessSummary(nowMs - 90 * 60_000, nowMs), {
    status: 'aging',
    ageMinutes: 90,
    label: '1小时前',
  })

  assert.deepEqual(buildHubCardFreshnessSummary(nowMs - 5 * 60 * 60_000, nowMs), {
    status: 'stale',
    ageMinutes: 300,
    label: '5小时前',
  })

  assert.deepEqual(buildHubCardFreshnessSummary(nowMs - 2 * 24 * 60 * 60_000, nowMs), {
    status: 'stale',
    ageMinutes: 2880,
    label: '2天前',
  })
})

test('buildHubSpotlightCard selects preferred card, highest sparkline card, or returns null for empty', () => {
  assert.equal(buildHubSpotlightCard([]), null)

  const cards = [
    {
      id: 'days',
      label: '相伴时光',
      value: '100 天',
      subtext: '小站已运行 10 天',
      to: '/love',
      tone: 'pink',
      sparkline: [1, 2, 7],
    },
    {
      id: 'posts',
      label: '博客随笔',
      value: '12 篇',
      subtext: '最新随笔',
      to: '/blog',
      tone: 'indigo',
      badge: '已同步',
      trendDelta: '近30天 +3',
      sparkline: [2, 5, 12],
    },
  ]

  assert.deepEqual(buildHubSpotlightCard(cards), {
    id: 'posts',
    label: '博客随笔',
    value: '12 篇',
    badge: '已同步',
    tone: 'indigo',
    to: '/blog',
    highlightText: '近30天 +3',
  })

  assert.deepEqual(buildHubSpotlightCard(cards, 'days'), {
    id: 'days',
    label: '相伴时光',
    value: '100 天',
    badge: '精选',
    tone: 'pink',
    to: '/love',
    highlightText: '小站已运行 10 天',
  })
})
