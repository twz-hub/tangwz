import assert from 'node:assert/strict'
import test from 'node:test'

import {
  sortHubDataCards,
  buildHubCardComparison,
  checkHubCardThresholdAlerts,
  exportHubDataCardsMarkdown,
  normalizeCardSparklineSeries,
  buildHubCardDeltaBadges,
  buildCompactHubCardsDigest,
  detectHubCardAnomalies,
  planHubCardGridLayout,
  scoreHubCardPriority,
  buildHubCrossCardDigestLines,
  buildHubAnomalyHighlightDigest,
  auditHubCardFreshnessAndStaleness,
  computeHubCardVolatilityMetrics,
  buildHubCardRefreshPlan,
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

test('normalizeCardSparklineSeries normalizes values and handles flat/empty series', () => {
  assert.deepEqual(normalizeCardSparklineSeries([]), [])
  assert.deepEqual(normalizeCardSparklineSeries([5, 5, 5], 0, 100), [50, 50, 50])
  assert.deepEqual(normalizeCardSparklineSeries([10, 20, 30], 0, 100), [0, 50, 100])
})

test('buildHubCardDeltaBadges computes up, down, flat, and new badges', () => {
  const prev = [sampleCards[0], sampleCards[1]]
  const curr = [
    { ...sampleCards[0], sparkline: [35, 38, 45] },
    { ...sampleCards[1], sparkline: [20, 15, 10] },
    sampleCards[2],
  ]
  const badges = buildHubCardDeltaBadges(prev, curr)
  assert.equal(badges.length, 3)
  assert.deepEqual(badges[0], {
    id: 'blog',
    label: '博客文章',
    badgeText: '+3',
    direction: 'up',
    numericDelta: 3,
  })
  assert.deepEqual(badges[1], {
    id: 'todos',
    label: '待办清单',
    badgeText: '-2',
    direction: 'down',
    numericDelta: -2,
  })
  assert.deepEqual(badges[2], {
    id: 'guestbook',
    label: '留言板',
    badgeText: 'NEW',
    direction: 'new',
    numericDelta: null,
  })
})

test('buildCompactHubCardsDigest summarizes trends and top cards', () => {
  const digest = buildCompactHubCardsDigest(sampleCards, 2)
  assert.equal(digest.totalCards, 3)
  assert.equal(digest.upCount, 2)
  assert.equal(digest.downCount, 1)
  assert.equal(digest.flatCount, 0)
  assert.equal(digest.topCards.length, 2)
  assert.equal(digest.oneLiner, '共 3 项：2 上行 / 1 下行 / 0 持平')
})

test('detectHubCardAnomalies identifies empty values, missing/flat sparklines, and sharp drops', () => {
  const report = detectHubCardAnomalies([
    { ...sampleCards[0], sparkline: [10, 12, 15] },
    { ...sampleCards[1], value: '--', sparkline: [5] },
    { ...sampleCards[2], sparkline: [8, 8, 8] },
    {
      id: 'devices',
      label: '设备在线',
      value: '1/4',
      subtext: '在线',
      to: '/tangwz',
      tone: 'emerald',
      sparkline: [10, 10, 5],
    },
  ])

  assert.equal(report.totalCards, 4)
  assert.equal(report.healthyCount, 1)
  assert.deepEqual(report.affectedCardIds, ['todos', 'guestbook', 'devices'])
  assert.equal(report.anomalies.length, 4)
  assert.deepEqual(
    report.anomalies.map((a) => a.kind),
    ['empty-value', 'missing-sparkline', 'flat-series', 'sharp-drop'],
  )

  const cleanReport = detectHubCardAnomalies([sampleCards[0]])
  assert.equal(cleanReport.anomalies.length, 0)
  assert.equal(cleanReport.healthyCount, 1)
  assert.equal(cleanReport.summaryText, '全部 1 张卡片数据正常')
})

test('planHubCardGridLayout packs pinned and wide cards into responsive rows', () => {
  const plan = planHubCardGridLayout(sampleCards, {
    columns: 3,
    pinnedIds: ['guestbook'],
  })

  assert.equal(plan.columns, 3)
  assert.equal(plan.totalRows, 2)
  assert.equal(plan.items[0].card.id, 'guestbook')
  assert.equal(plan.items[0].pinned, true)
  assert.equal(plan.items[0].colSpan, 2)
  assert.equal(plan.items[0].rowIndex, 0)
  assert.equal(plan.items[0].colStart, 1)

  assert.equal(plan.items[1].card.id, 'blog')
  assert.equal(plan.items[1].colSpan, 1)
  assert.equal(plan.items[1].rowIndex, 0)
  assert.equal(plan.items[1].colStart, 3)

  assert.equal(plan.items[2].card.id, 'todos')
  assert.equal(plan.items[2].rowIndex, 1)
  assert.equal(plan.items[2].colStart, 1)

  const compactPlan = planHubCardGridLayout(sampleCards, {
    columns: 2,
    pinnedIds: ['guestbook'],
    compact: true,
  })
  assert.equal(compactPlan.totalRows, 2)
  assert.ok(compactPlan.items.every((item) => item.colSpan === 1))

  const emptyPlan = planHubCardGridLayout([])
  assert.equal(emptyPlan.totalRows, 0)
  assert.deepEqual(emptyPlan.items, [])
})

test('scoreHubCardPriority ranks pinned and declining cards higher', () => {
  const cards = [
    { ...sampleCards[0], badge: '活跃' },
    { ...sampleCards[1], sparkline: [20, 14, 10] },
    { ...sampleCards[2] },
  ]
  const scored = scoreHubCardPriority(cards, { pinnedIds: ['guestbook'] })
  assert.equal(scored.length, 3)
  assert.equal(scored[0].cardId, 'guestbook')
  assert.equal(scored[0].score, 60)
  assert.equal(scored[0].tier, 'critical')
  assert.equal(scored[1].cardId, 'todos')
  assert.equal(scored[1].score, 45)
  assert.equal(scored[1].tier, 'elevated')
  assert.equal(scored[2].cardId, 'blog')
  assert.equal(scored[2].score, 20)
  assert.equal(scored[2].tier, 'normal')
})

test('buildHubCrossCardDigestLines formats headline and per-card digest lines', () => {
  const digest = buildHubCrossCardDigestLines(sampleCards, { maxItems: 2 })
  assert.equal(digest.headline, '3 项指标概况：2 项上行，1 项下行，0 项持平')
  assert.equal(digest.lines.length, 2)
  assert.equal(digest.lines[0], '[↑] 博客文章：42 篇（+7）')
  assert.equal(digest.lines[1], '[↓] 待办清单：12 项（-8）')
  assert.ok(digest.text.includes(digest.headline))
})

test('buildHubAnomalyHighlightDigest combines anomaly detection and priority ranking', () => {
  const cards = [
    { ...sampleCards[0] },
    { ...sampleCards[1], value: '--', sparkline: [20, 14, 10] },
    { ...sampleCards[2], sparkline: [5, 5, 5] },
  ]
  const digest = buildHubAnomalyHighlightDigest(cards, { maxHighlights: 2, pinnedIds: ['todos'] })
  assert.equal(digest.totalCards, 3)
  assert.equal(digest.anomalyCount, 2)
  assert.deepEqual(digest.affectedCardIds, ['todos', 'guestbook'])
  assert.deepEqual(digest.topHighlightIds, ['todos', 'guestbook'])
  assert.match(digest.summaryText, /发现 2 处异常/)

  const clean = buildHubAnomalyHighlightDigest([sampleCards[0]])
  assert.equal(clean.anomalyCount, 0)
  assert.equal(clean.summaryText, '全部 1 项指标运行正常')
})

test('auditHubCardFreshnessAndStaleness classifies fresh, aging, and stale cards', () => {
  const nowMs = 1_700_000_000_000
  const audit = auditHubCardFreshnessAndStaleness(sampleCards, {
    nowMs,
    lastSyncedAtByCardId: {
      blog: nowMs - 2 * 60_000,
      todos: nowMs - 15 * 60_000,
      guestbook: nowMs - 90 * 60_000,
    },
  })
  assert.equal(audit.totalCards, 3)
  assert.equal(audit.freshCount, 1)
  assert.equal(audit.agingCount, 1)
  assert.equal(audit.staleCount, 1)
  assert.deepEqual(audit.staleCardIds, ['guestbook'])
  assert.equal(audit.overallLevel, 'stale')
})

test('computeHubCardVolatilityMetrics computes range, mean, stdDev, and tier', () => {
  const metrics = computeHubCardVolatilityMetrics([
    { ...sampleCards[0], sparkline: [10, 10, 10] },
    { ...sampleCards[1], sparkline: [10, 20, 30] },
    { ...sampleCards[2], sparkline: [] },
  ])
  assert.equal(metrics.length, 3)
  assert.equal(metrics[0].volatilityTier, 'steady')
  assert.equal(metrics[0].range, 0)
  assert.equal(metrics[1].volatilityTier, 'volatile')
  assert.equal(metrics[1].mean, 20)
  assert.equal(metrics[2].volatilityTier, 'steady')
  assert.equal(metrics[2].stdDev, 0)
})

test('buildHubCardRefreshPlan prioritizes stale and high-priority aging cards', () => {
  const nowMs = 1_700_000_000_000
  const plan = buildHubCardRefreshPlan(sampleCards, {
    nowMs,
    pinnedIds: ['todos'],
    lastSyncedAtByCardId: {
      blog: nowMs - 2 * 60_000,
      todos: nowMs - 15 * 60_000,
      guestbook: nowMs - 90 * 60_000,
    },
  })
  assert.deepEqual(plan.immediateIds.sort(), ['guestbook', 'todos'])
  assert.deepEqual(plan.skipIds, ['blog'])
  assert.match(plan.summaryText, /需立即刷新 2 项/)
})

