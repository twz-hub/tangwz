import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildHubCardSparklineStats,
  filterHubDataCardsByTone,
  buildHubDataCardDigest,
} from '../src/lib/hubDataCards.ts'

test('buildHubCardSparklineStats handles empty, null, and non-finite inputs', () => {
  assert.deepEqual(buildHubCardSparklineStats(null), {
    count: 0,
    min: null,
    max: null,
    average: null,
    latest: null,
    deltaFromStart: 0,
    trend: 'flat',
  })

  assert.deepEqual(buildHubCardSparklineStats([Number.NaN, Number.POSITIVE_INFINITY]), {
    count: 0,
    min: null,
    max: null,
    average: null,
    latest: null,
    deltaFromStart: 0,
    trend: 'flat',
  })
})

test('buildHubCardSparklineStats computes min, max, average, latest, and trend', () => {
  assert.deepEqual(buildHubCardSparklineStats([2, 4, Number.NaN, 9]), {
    count: 3,
    min: 2,
    max: 9,
    average: 5,
    latest: 9,
    deltaFromStart: 7,
    trend: 'up',
  })

  assert.deepEqual(buildHubCardSparklineStats([10, 6, 4]), {
    count: 3,
    min: 4,
    max: 10,
    average: 6.67,
    latest: 4,
    deltaFromStart: -6,
    trend: 'down',
  })

  assert.deepEqual(buildHubCardSparklineStats([5, 8, 5]), {
    count: 3,
    min: 5,
    max: 8,
    average: 6,
    latest: 5,
    deltaFromStart: 0,
    trend: 'flat',
  })
})

test('filterHubDataCardsByTone filters by tones and returns copy when empty', () => {
  const cards = [
    {
      id: 'days',
      label: '相伴时光',
      value: '100 天',
      subtext: '小站已运行 10 天',
      to: '/love',
      tone: 'pink',
    },
    {
      id: 'posts',
      label: '博客文章',
      value: '20 篇',
      subtext: '最近更新',
      to: '/blog',
      tone: 'indigo',
    },
    {
      id: 'todos',
      label: '想做的事',
      value: '5 项',
      subtext: '待完成',
      to: '/todos',
      tone: 'emerald',
    },
  ]

  assert.equal(filterHubDataCardsByTone(cards, []).length, 3)
  assert.deepEqual(
    filterHubDataCardsByTone(cards, ['pink', 'emerald']).map((c) => c.id),
    ['days', 'todos'],
  )
  assert.deepEqual(filterHubDataCardsByTone(cards, ['amber']), [])
})

test('buildHubDataCardDigest summarizes cards, unique tones, freshness, and spotlight', () => {
  const nowMs = 1_700_000_000_000
  const emptyDigest = buildHubDataCardDigest([], null, nowMs)
  assert.deepEqual(emptyDigest, {
    totalCards: 0,
    tones: [],
    freshness: {
      status: 'unknown',
      ageMinutes: null,
      label: '暂无更新',
    },
    spotlight: null,
  })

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
      label: '博客文章',
      value: '20 篇',
      subtext: '最近更新',
      to: '/blog',
      tone: 'indigo',
      sparkline: [3, 5, 12],
      badge: '活跃',
      trendDelta: '+9 篇',
    },
    {
      id: 'todos',
      label: '想做的事',
      value: '5 项',
      subtext: '待完成',
      to: '/todos',
      tone: 'pink',
    },
  ]

  const digest = buildHubDataCardDigest(cards, nowMs - 10 * 60_000, nowMs)
  assert.equal(digest.totalCards, 3)
  assert.deepEqual(digest.tones, ['pink', 'indigo'])
  assert.deepEqual(digest.freshness, {
    status: 'fresh',
    ageMinutes: 10,
    label: '10分钟前',
  })
  assert.equal(digest.spotlight?.id, 'posts')
  assert.equal(digest.spotlight?.badge, '活跃')
})
