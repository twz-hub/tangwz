import assert from 'node:assert/strict'
import test from 'node:test'

import {
  sortHubDataCards,
  buildHubCardComparison,
  checkHubCardThresholdAlerts,
  exportHubDataCardsMarkdown,
} from '../src/lib/hubDataCards.ts'

const sampleCards = [
  {
    id: 'blog',
    label: '博客文章',
    value: '42 篇',
    subtext: '本月 +3',
    tone: 'indigo',
    to: '/blog',
    sparkline: [35, 38, 42],
    trendDelta: '+7',
  },
  {
    id: 'todos',
    label: '待办清单',
    value: '12 项',
    subtext: '待完成',
    tone: 'amber',
    to: '/todos',
    sparkline: [20, 15, 12],
    trendDelta: '-8',
  },
  {
    id: 'guestbook',
    label: '留言板',
    value: '88 条',
    subtext: '最近活跃',
    tone: 'emerald',
    to: '/guestbook',
    sparkline: [80, 84, 88],
    trendDelta: '+8',
  },
]

test('sortHubDataCards sorts by sparkline-desc, delta-desc, and label-asc', () => {
  const byLatest = sortHubDataCards(sampleCards, 'sparkline-desc')
  assert.deepEqual(byLatest.map((c) => c.id), ['guestbook', 'blog', 'todos'])

  const byDelta = sortHubDataCards(sampleCards, 'delta-desc')
  assert.deepEqual(byDelta.map((c) => c.id), ['guestbook', 'blog', 'todos'])

  const byLabel = sortHubDataCards(sampleCards, 'label-asc')
  assert.equal(byLabel.length, 3)
})

test('buildHubCardComparison detects added, removed, changed, and unchanged cards', () => {
  const prev = [sampleCards[0], sampleCards[1]]
  const curr = [
    { ...sampleCards[0], value: '45 篇' },
    sampleCards[2],
  ]
  const diffs = buildHubCardComparison(prev, curr)
  const byId = new Map(diffs.map((d) => [d.id, d]))
  assert.equal(byId.get('blog')?.status, 'changed')
  assert.equal(byId.get('blog')?.previousValue, '42 篇')
  assert.equal(byId.get('blog')?.currentValue, '45 篇')
  assert.equal(byId.get('guestbook')?.status, 'added')
  assert.equal(byId.get('todos')?.status, 'removed')
})

test('checkHubCardThresholdAlerts triggers alerts when out of bounds', () => {
  const alerts = checkHubCardThresholdAlerts(sampleCards, [
    { cardId: 'todos', maxLatest: 10, severity: 'warning', message: '待办积压' },
    { cardId: 'blog', minLatest: 50, severity: 'info', message: '文章数未达50' },
  ])
  assert.equal(alerts.length, 2)
  assert.equal(alerts[0].cardId, 'todos')
  assert.equal(alerts[1].cardId, 'blog')
})

test('exportHubDataCardsMarkdown renders markdown table', () => {
  const md = exportHubDataCardsMarkdown(sampleCards, '测试概览')
  assert.match(md, /^## 测试概览/m)
  assert.match(md, /\| 博客文章 \| 42 篇 \| up \(\+7\) \| \+7 \|/)
})
