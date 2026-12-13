import test from 'node:test'
import assert from 'node:assert/strict'

import {
  filterHubCardsByTone,
  buildHubSparklineTrendSummary,
} from '../src/lib/hubDataCards.ts'

const SAMPLE_CARDS = [
  {
    id: 'days',
    label: '相恋天数',
    value: '100',
    subtext: 'days',
    to: '/love',
    tone: 'pink',
  },
  {
    id: 'posts',
    label: '博客文章',
    value: '12',
    subtext: 'posts',
    to: '/blog',
    tone: 'indigo',
  },
  {
    id: 'habits',
    label: '今日习惯',
    value: '2/4',
    subtext: 'habits',
    to: '/todos',
    tone: 'emerald',
  },
]

test('filterHubCardsByTone returns all cards for default or all, and filters by tone', () => {
  const allDefault = filterHubCardsByTone(SAMPLE_CARDS)
  assert.equal(allDefault.length, 3)
  assert.notEqual(allDefault, SAMPLE_CARDS)

  const allExplicit = filterHubCardsByTone(SAMPLE_CARDS, 'all')
  assert.equal(allExplicit.length, 3)

  const pinkOnly = filterHubCardsByTone(SAMPLE_CARDS, 'pink')
  assert.deepEqual(
    pinkOnly.map((c) => c.id),
    ['days'],
  )

  const amberOnly = filterHubCardsByTone(SAMPLE_CARDS, 'amber')
  assert.deepEqual(amberOnly, [])
})

test('buildHubSparklineTrendSummary handles empty and non-finite inputs', () => {
  assert.deepEqual(buildHubSparklineTrendSummary([]), {
    pointCount: 0,
    min: 0,
    max: 0,
    latest: 0,
    direction: 'flat',
    summaryLabel: '暂无趋势',
  })

  assert.deepEqual(
    buildHubSparklineTrendSummary([Number.NaN, Number.POSITIVE_INFINITY]),
    {
      pointCount: 0,
      min: 0,
      max: 0,
      latest: 0,
      direction: 'flat',
      summaryLabel: '暂无趋势',
    },
  )
})

test('buildHubSparklineTrendSummary computes up, down, flat, and single-point summaries', () => {
  assert.deepEqual(buildHubSparklineTrendSummary([4, 8, 6, 12], '篇'), {
    pointCount: 4,
    min: 4,
    max: 12,
    latest: 12,
    direction: 'up',
    summaryLabel: '最新 12篇 · 区间 4-12篇',
  })

  assert.deepEqual(buildHubSparklineTrendSummary([10, 7, 3]), {
    pointCount: 3,
    min: 3,
    max: 10,
    latest: 3,
    direction: 'down',
    summaryLabel: '最新 3 · 区间 3-10',
  })

  assert.deepEqual(buildHubSparklineTrendSummary([5, Number.NaN, 5]), {
    pointCount: 2,
    min: 5,
    max: 5,
    latest: 5,
    direction: 'flat',
    summaryLabel: '最新 5 · 区间 5-5',
  })

  assert.deepEqual(buildHubSparklineTrendSummary([9], '%'), {
    pointCount: 1,
    min: 9,
    max: 9,
    latest: 9,
    direction: 'flat',
    summaryLabel: '最新 9% · 区间 9-9%',
  })
})
