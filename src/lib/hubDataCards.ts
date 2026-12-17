export type HubCardCategory = 'all' | 'love' | 'content' | 'system'

export interface HubDataMetricCard {
  id: 'days' | 'posts' | 'guestbook' | 'couple' | 'devices' | 'habits'
  label: string
  value: string
  subtext: string
  to: string
  tone: 'pink' | 'indigo' | 'emerald' | 'amber'
  badge?: string
  category?: Exclude<HubCardCategory, 'all'>
  trendDelta?: string
  sparkline?: number[]
  progressRing?: number
}

export interface HubDataSnapshotInput {
  anniversary?: string
  blogSince?: string
  nowMs?: number
  posts?: Array<{ slug: string; title: string; author: string; created_at: number }>
  guestbook?: Array<{ id: number; nickname: string; content: string; created_at: number }>
  wishes?: Array<{ id: number; done: boolean }>
  dates?: Array<{ id: number; title: string; date: string; repeat: boolean }>
  devices?: Array<{ id: string; name: string; online: boolean; author: string }>
  habitCompletedToday?: number
  habitTotal?: number
}

export interface HubDataSummaryReport {
  daysTogether: number
  runningDays: number
  postCount: number
  latestPostTitle: string
  guestbookCount: number
  recentGuestbook7d: number
  wishTotal: number
  wishDone: number
  wishCompletionPct: number
  onlineDeviceCount: number
  totalDeviceCount: number
  cards: HubDataMetricCard[]
}

export interface SiteVitalityIndex {
  score: number
  level: 'vibrant' | 'steady' | 'calm'
  label: string
}

export type HubViewMode = 'detailed' | 'compact'

export type HubDensityMode = 'cozy' | 'dense'

export type HubCardTrendDirection = 'up' | 'flat' | 'down'

export type HubLayoutPreset = 'balanced' | 'focus-love' | 'focus-content' | 'compact-pin'

export interface HubLayoutPresetSpec {
  id: HubLayoutPreset
  label: string
  category: HubCardCategory
  viewMode: HubViewMode
  preferredOrder: HubDataMetricCard['id'][]
}

export interface HubCrossCardTrendSummary {
  totalSparkPoints: number
  positiveTrendCount: number
  peakCardId: HubDataMetricCard['id'] | null
  summaryLabel: string
}

export interface HubProgressRingMetrics {
  pct: number
  circumference: number
  dashOffset: number
}

export type HubCardHealthStatus = 'healthy' | 'attention' | 'idle'

export interface HubCardHealthItem {
  cardId: HubDataMetricCard['id']
  status: HubCardHealthStatus
  reason: string
}

export interface HubHealthOverview {
  items: HubCardHealthItem[]
  healthyCount: number
  attentionCount: number
  idleCount: number
  statusLabel: string
}

export interface HubActionPrompt {
  id: string
  cardId: HubDataMetricCard['id']
  title: string
  actionLabel: string
  to: string
  priority: 'high' | 'normal'
}

export interface HubSnapshotComparison {
  postsDelta: number
  guestbookDelta: number
  wishPctDelta: number
  onlineDeviceDelta: number
  hasChanges: boolean
  summaryText: string
}

export interface HubMilestoneItem {
  id: string
  label: string
  targetValue: number
  currentValue: number
  remainingDays: number
  progressPct: number
  kind: 'together' | 'running' | 'anniversary'
}

function calcDaysSince(isoDate: string | undefined, nowMs: number, fallbackIso = '2026-10-24'): number {
  const raw = (isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate.trim()) ? isoDate.trim() : fallbackIso)
  const [y, m, d] = raw.split('-').map(Number)
  const now = new Date(nowMs)
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const sinceUtc = Date.UTC(y || 2026, (m || 1) - 1, d || 1)
  return Math.max(1, Math.floor((todayUtc - sinceUtc) / 86_400_000) + 1)
}

function isValidObservedTimestamp(timestamp: number, nowMs: number): boolean {
  return Number.isFinite(timestamp) && timestamp >= 0 && timestamp <= nowMs
}

function buildDailyBuckets(timestamps: readonly number[], nowMs: number, days = 7): number[] | undefined {
  const validTimestamps = timestamps.filter((timestamp) => isValidObservedTimestamp(timestamp, nowMs))
  if (validTimestamps.length === 0) return undefined
  const now = new Date(nowMs)
  if (!Number.isFinite(now.getTime())) return undefined
  const starts = Array.from({ length: days }, (_, offset) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1 - offset)).getTime(),
  )
  const buckets = new Array<number>(days).fill(0)
  for (const timestamp of validTimestamps) {
    const created = new Date(timestamp)
    if (!Number.isFinite(created.getTime())) continue
    const localMidnight = new Date(created.getFullYear(), created.getMonth(), created.getDate()).getTime()
    const index = starts.indexOf(localMidnight)
    if (index !== -1) buckets[index] = (buckets[index] ?? 0) + 1
  }
  return buckets
}

export function buildHubDataSummary(input: HubDataSnapshotInput = {}): HubDataSummaryReport {
  const nowMs = input.nowMs ?? Date.now()
  const daysTogether = calcDaysSince(input.anniversary, nowMs, '2023-05-20')
  const runningDays = calcDaysSince(input.blogSince, nowMs, '2026-10-24')

  const posts = input.posts ?? []
  const postCount = posts.length
  const latestPostTitle = posts[0]?.title?.trim() || '记录生活与技术笔记'
  const cutoff30d = nowMs - 30 * 86_400_000
  const recentPosts30d = posts.filter((p) => isValidObservedTimestamp(p.created_at, nowMs) && p.created_at >= cutoff30d).length

  const guestbook = input.guestbook ?? []
  const guestbookCount = guestbook.length
  const cutoff7d = nowMs - 7 * 86_400_000
  const recentGuestbook7d = guestbook.filter((m) => isValidObservedTimestamp(m.created_at, nowMs) && m.created_at >= cutoff7d).length

  const wishes = input.wishes ?? []
  const wishTotal = wishes.length
  const wishDone = wishes.filter((w) => w.done).length
  const wishCompletionPct = wishTotal > 0 ? Math.round((wishDone / wishTotal) * 100) : 0

  const devices = input.devices ?? []
  const totalDeviceCount = devices.length
  const onlineDeviceCount = devices.filter((d) => d.online).length

  const habitDone = input.habitCompletedToday ?? 0
  const habitTotal = input.habitTotal ?? 0
  const habitPct = habitTotal > 0 ? Math.round((habitDone / habitTotal) * 100) : 0

  const gbSpark = buildDailyBuckets(guestbook.map((m) => m.created_at), nowMs, 7)
  const postSpark = buildDailyBuckets(posts.map((p) => p.created_at), nowMs, 7)

  const cards: HubDataMetricCard[] = [
    {
      id: 'days',
      label: '相伴时光',
      value: `${daysTogether} 天`,
      subtext: `小站已运行 ${runningDays} 天`,
      to: '/love',
      tone: 'pink',
      badge: '纪念日',
      category: 'love',
      sparkline: undefined,
    },
    {
      id: 'posts',
      label: '博客随笔',
      value: `${postCount} 篇`,
      subtext: postCount > 0 ? `最新：《${latestPostTitle.slice(0, 14)}》` : '点击浏览全部文章',
      to: '/blog',
      tone: 'indigo',
      badge: postCount > 0 ? '已同步' : '文章',
      category: 'content',
      trendDelta: recentPosts30d > 0 ? `近30天新增 ${recentPosts30d} 篇（当前已载入样本）` : '近30天载入样本无新增',
      sparkline: postSpark,
    },
    {
      id: 'guestbook',
      label: '留言互动',
      value: `${guestbookCount} 条`,
      subtext: recentGuestbook7d > 0 ? `近 7 天新增 ${recentGuestbook7d} 条` : '路过留下一句话吧',
      to: '/guestbook',
      tone: 'emerald',
      badge: recentGuestbook7d > 0 ? `+${recentGuestbook7d}` : '公开墙',
      category: 'content',
      trendDelta: recentGuestbook7d > 0 ? `近7天载入样本新增 ${recentGuestbook7d} 条` : '近7天载入样本无新增',
      sparkline: gbSpark,
    },
    {
      id: 'couple',
      label: '心愿达成',
      value: wishTotal > 0 ? `${wishDone}/${wishTotal}` : '心愿单',
      subtext: wishTotal > 0 ? `完成率 ${wishCompletionPct}%` : '两个人的共同心愿',
      to: '/love',
      tone: 'amber',
      badge: wishTotal > 0 ? `${wishCompletionPct}%` : '情侣空间',
      category: 'love',
      trendDelta: wishTotal > 0 ? `达成 ${wishDone} 项` : '共创清单',
      sparkline: undefined,
    },
    {
      id: 'devices',
      label: '设备在线',
      value: totalDeviceCount > 0 ? `${onlineDeviceCount}/${totalDeviceCount}` : '实时状态',
      subtext: onlineDeviceCount > 0 ? `${onlineDeviceCount} 台设备在线中` : '双人设备心跳面板',
      to: '/tangwz',
      tone: 'emerald',
      badge: onlineDeviceCount > 0 ? '在线' : '待机',
      category: 'system',
      trendDelta: totalDeviceCount > 0 ? `在线率 ${Math.round((onlineDeviceCount / totalDeviceCount) * 100)}%` : '心跳就绪',
      sparkline: undefined,
    },
    {
      id: 'habits',
      label: '今日打卡',
      value: habitTotal > 0 ? `${habitDone}/${habitTotal}` : '想做的事',
      subtext: habitTotal > 0 ? '日常习惯与愿望清单' : '前往管理待办与习惯',
      to: '/todos',
      tone: 'indigo',
      badge: '清单',
      category: 'system',
      trendDelta: habitTotal > 0 ? `今日 ${habitPct}%` : '日常推进',
      sparkline: undefined,
    },
  ]

  return {
    daysTogether,
    runningDays,
    postCount,
    latestPostTitle,
    guestbookCount,
    recentGuestbook7d,
    wishTotal,
    wishDone,
    wishCompletionPct,
    onlineDeviceCount,
    totalDeviceCount,
    cards,
  }
}

export function computeSiteVitalityIndex(report: HubDataSummaryReport): SiteVitalityIndex {
  const postScore = Math.min(25, report.postCount * 3)
  const gbScore = Math.min(25, report.guestbookCount * 2 + report.recentGuestbook7d * 4)
  const wishScore = Math.min(20, Math.round(report.wishCompletionPct * 0.2))
  const devScore = report.onlineDeviceCount > 0 ? Math.min(15, report.onlineDeviceCount * 7) : 4
  const runScore = Math.min(15, Math.max(5, Math.floor(report.runningDays / 10)))

  const score = Math.max(10, Math.min(100, postScore + gbScore + wishScore + devScore + runScore))
  if (score >= 75) {
    return { score, level: 'vibrant', label: '高频活跃' }
  }
  if (score >= 45) {
    return { score, level: 'steady', label: '平稳运行' }
  }
  return { score, level: 'calm', label: '静谧沉淀' }
}

export function togglePinnedHubCard(current: readonly string[], cardId: string): string[] {
  const clean = cardId.trim()
  if (!clean) return [...current]
  const set = new Set(current)
  if (set.has(clean)) {
    set.delete(clean)
  } else {
    set.add(clean)
  }
  return Array.from(set)
}

export function filterAndSortHubCards(
  cards: readonly HubDataMetricCard[],
  options: { category?: HubCardCategory; pinnedIds?: readonly string[] } = {},
): HubDataMetricCard[] {
  const cat = options.category ?? 'all'
  const pinnedSet = new Set(options.pinnedIds ?? [])

  const filtered = cards.filter((c) => {
    if (cat === 'all') return true
    return c.category === cat
  })

  return [...filtered].sort((a, b) => {
    const aPin = pinnedSet.has(a.id) ? 1 : 0
    const bPin = pinnedSet.has(b.id) ? 1 : 0
    return bPin - aPin
  })
}

export function buildCardSparklinePoints(
  values: readonly number[] | undefined,
  width = 56,
  height = 18,
): string {
  const pts = values && values.length >= 2 ? values : [1, 2, 2, 3, 2, 4, 4]
  const min = Math.min(...pts)
  const max = Math.max(...pts)
  const range = max - min || 1
  const pad = 2
  const innerW = Math.max(4, width - pad * 2)
  const innerH = Math.max(4, height - pad * 2)

  return pts
    .map((val, idx) => {
      const x = pad + (idx / (pts.length - 1)) * innerW
      const y = pad + innerH - ((val - min) / range) * innerH
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}

export function formatHubDataMarkdown(report: HubDataSummaryReport): string {
  const vitality = computeSiteVitalityIndex(report)
  const lines = [
    '# 全站实时脉冲摘要',
    '',
    `- **站点活力指数**：${vitality.score} / 100（${vitality.label}）`,
    `- **相伴与运行**：相伴 ${report.daysTogether} 天 · 小站运行 ${report.runningDays} 天`,
    '',
    '## 核心指标',
    ...report.cards.map(
      (c) => `- **${c.label}**：${c.value}（${c.subtext}${c.trendDelta ? ` · ${c.trendDelta}` : ''}）`,
    ),
  ]
  return lines.join('\n')
}

function nextHundredStep(current: number): number {
  const safe = Math.max(1, Math.floor(current))
  return Math.ceil((safe + 1) / 100) * 100
}

function calcNextAnniversaryDays(isoDate: string | undefined, nowMs: number): number | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate.trim())) return null
  const [, m, d] = isoDate.trim().split('-').map(Number)
  if (!m || !d) return null
  const now = new Date(nowMs)
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  let nextUtc = Date.UTC(now.getFullYear(), m - 1, d)
  if (nextUtc <= todayUtc) {
    nextUtc = Date.UTC(now.getFullYear() + 1, m - 1, d)
  }
  return Math.max(0, Math.round((nextUtc - todayUtc) / 86_400_000))
}

export function computeHubMilestones(
  report: HubDataSummaryReport,
  options: { anniversary?: string; nowMs?: number } = {},
): HubMilestoneItem[] {
  const nowMs = options.nowMs ?? Date.now()
  const togetherTarget = nextHundredStep(report.daysTogether)
  const togetherPrev = Math.max(0, togetherTarget - 100)
  const togetherPct = Math.min(
    100,
    Math.max(0, Math.round(((report.daysTogether - togetherPrev) / 100) * 100)),
  )

  const runningTarget = nextHundredStep(report.runningDays)
  const runningPrev = Math.max(0, runningTarget - 100)
  const runningPct = Math.min(
    100,
    Math.max(0, Math.round(((report.runningDays - runningPrev) / 100) * 100)),
  )

  const items: HubMilestoneItem[] = [
    {
      id: 'together-milestone',
      label: `相伴 ${togetherTarget} 天`,
      targetValue: togetherTarget,
      currentValue: report.daysTogether,
      remainingDays: Math.max(0, togetherTarget - report.daysTogether),
      progressPct: togetherPct,
      kind: 'together',
    },
    {
      id: 'running-milestone',
      label: `建站 ${runningTarget} 天`,
      targetValue: runningTarget,
      currentValue: report.runningDays,
      remainingDays: Math.max(0, runningTarget - report.runningDays),
      progressPct: runningPct,
      kind: 'running',
    },
  ]

  const annivDays = calcNextAnniversaryDays(options.anniversary, nowMs)
  if (annivDays !== null) {
    const elapsed = Math.max(0, 365 - annivDays)
    items.push({
      id: 'next-anniversary',
      label: '下个周年日',
      targetValue: 365,
      currentValue: elapsed,
      remainingDays: annivDays,
      progressPct: Math.min(100, Math.max(0, Math.round((elapsed / 365) * 100))),
      kind: 'anniversary',
    })
  }

  return items
}

export function exportHubDataJson(
  report: HubDataSummaryReport,
  options: { generatedAtMs?: number; milestones?: HubMilestoneItem[] } = {},
): string {
  const generatedAtMs = options.generatedAtMs ?? Date.now()
  const vitality = computeSiteVitalityIndex(report)
  const milestones = options.milestones ?? computeHubMilestones(report, { nowMs: generatedAtMs })
  return JSON.stringify(
    {
      version: 3,
      generatedAt: new Date(generatedAtMs).toISOString(),
      vitality,
      summary: {
        daysTogether: report.daysTogether,
        runningDays: report.runningDays,
        postCount: report.postCount,
        guestbookCount: report.guestbookCount,
        recentGuestbook7d: report.recentGuestbook7d,
        wishTotal: report.wishTotal,
        wishDone: report.wishDone,
        wishCompletionPct: report.wishCompletionPct,
        onlineDeviceCount: report.onlineDeviceCount,
        totalDeviceCount: report.totalDeviceCount,
      },
      milestones,
      cards: report.cards,
    },
    null,
    2,
  )
}

export const HUB_LAYOUT_PRESETS: HubLayoutPresetSpec[] = [
  {
    id: 'balanced',
    label: '均衡全景',
    category: 'all',
    viewMode: 'detailed',
    preferredOrder: ['days', 'posts', 'guestbook', 'couple', 'devices', 'habits'],
  },
  {
    id: 'focus-love',
    label: '双人纪念',
    category: 'love',
    viewMode: 'detailed',
    preferredOrder: ['days', 'couple', 'posts', 'guestbook', 'devices', 'habits'],
  },
  {
    id: 'focus-content',
    label: '内容脉冲',
    category: 'content',
    viewMode: 'detailed',
    preferredOrder: ['posts', 'guestbook', 'days', 'couple', 'devices', 'habits'],
  },
  {
    id: 'compact-pin',
    label: '极简看板',
    category: 'all',
    viewMode: 'compact',
    preferredOrder: ['days', 'devices', 'habits', 'posts', 'guestbook', 'couple'],
  },
]

export function applyHubLayoutPreset(
  cards: readonly HubDataMetricCard[],
  preset: HubLayoutPreset,
  pinnedIds: readonly string[] = [],
): HubDataMetricCard[] {
  const spec = HUB_LAYOUT_PRESETS.find((p) => p.id === preset) ?? HUB_LAYOUT_PRESETS[0]!
  const orderMap = new Map<string, number>(spec.preferredOrder.map((id, idx) => [id, idx]))
  const pinnedSet = new Set(pinnedIds)

  const filtered = cards.filter((c) => spec.category === 'all' || c.category === spec.category)
  return [...filtered].sort((a, b) => {
    const aPin = pinnedSet.has(a.id) ? 1 : 0
    const bPin = pinnedSet.has(b.id) ? 1 : 0
    if (aPin !== bPin) return bPin - aPin
    const aOrd = orderMap.get(a.id) ?? 99
    const bOrd = orderMap.get(b.id) ?? 99
    return aOrd - bOrd
  })
}

export function computeCrossCardTrendDelta(
  cards: readonly HubDataMetricCard[],
): HubCrossCardTrendSummary {
  let totalSparkPoints = 0
  let positiveTrendCount = 0
  let peakCardId: HubDataMetricCard['id'] | null = null
  let peakSlope = -Infinity

  for (const card of cards) {
    const pts = card.sparkline ?? []
    totalSparkPoints += pts.length
    if (card.trendDelta && (card.trendDelta.includes('+') || card.trendDelta.includes('%'))) {
      positiveTrendCount += 1
    }
    if (pts.length >= 2) {
      const slope = (pts[pts.length - 1] ?? 0) - (pts[0] ?? 0)
      if (slope > peakSlope) {
        peakSlope = slope
        peakCardId = card.id
      }
    }
  }

  const summaryLabel =
    positiveTrendCount > 0 ? `${positiveTrendCount} 项指标上行` : '全站指标平稳'

  return {
    totalSparkPoints,
    positiveTrendCount,
    peakCardId,
    summaryLabel,
  }
}

export function normalizeProgressRing(
  value: number,
  max = 100,
  radius = 6,
): HubProgressRingMetrics {
  const safeMax = max > 0 && Number.isFinite(max) ? max : 100
  const safeVal = Number.isFinite(value) ? value : 0
  const pct = Math.max(0, Math.min(100, Math.round((safeVal / safeMax) * 100)))
  const safeRadius = Math.max(2, radius)
  const circumference = Number((2 * Math.PI * safeRadius).toFixed(2))
  const dashOffset = Number((circumference * (1 - pct / 100)).toFixed(2))
  return { pct, circumference, dashOffset }
}

export function evaluateHubCardHealth(report: HubDataSummaryReport): HubHealthOverview {
  const items: HubCardHealthItem[] = report.cards.map((card) => {
    if (card.id === 'devices') {
      if (report.totalDeviceCount > 0 && report.onlineDeviceCount === 0) {
        return { cardId: card.id, status: 'attention', reason: '暂无在线设备' }
      }
      return { cardId: card.id, status: 'healthy', reason: '设备状态正常' }
    }
    if (card.id === 'guestbook') {
      if (report.recentGuestbook7d === 0) {
        return { cardId: card.id, status: 'idle', reason: '近 7 天暂无新留言' }
      }
      return { cardId: card.id, status: 'healthy', reason: '近期有新留言' }
    }
    if (card.id === 'habits') {
      if (card.value.startsWith('0/')) {
        return { cardId: card.id, status: 'idle', reason: '今日尚未打卡' }
      }
      return { cardId: card.id, status: 'healthy', reason: '习惯保持中' }
    }
    if (card.id === 'couple') {
      if (report.wishTotal > 0 && report.wishCompletionPct < 50) {
        return { cardId: card.id, status: 'idle', reason: '心愿待继续推进' }
      }
      return { cardId: card.id, status: 'healthy', reason: '双人空间活跃' }
    }
    return { cardId: card.id, status: 'healthy', reason: '运行平稳' }
  })

  const healthyCount = items.filter((i) => i.status === 'healthy').length
  const attentionCount = items.filter((i) => i.status === 'attention').length
  const idleCount = items.filter((i) => i.status === 'idle').length
  const statusLabel =
    attentionCount > 0
      ? `${attentionCount} 项需关注`
      : idleCount > 0
        ? `${healthyCount}/${items.length} 项活跃`
        : '全站健康'

  return {
    items,
    healthyCount,
    attentionCount,
    idleCount,
    statusLabel,
  }
}

export function buildHubActionPrompts(
  report: HubDataSummaryReport,
  milestones: readonly HubMilestoneItem[] = [],
  limit = 3,
): HubActionPrompt[] {
  const prompts: HubActionPrompt[] = []

  const soonMilestone = milestones.find((m) => m.remainingDays <= 7)
  if (soonMilestone) {
    prompts.push({
      id: `milestone-${soonMilestone.id}`,
      cardId: 'days',
      title: `${soonMilestone.label}仅剩 ${soonMilestone.remainingDays} 天`,
      actionLabel: '查看纪念',
      to: '/love',
      priority: 'high',
    })
  }

  if (report.totalDeviceCount > 0 && report.onlineDeviceCount === 0) {
    prompts.push({
      id: 'devices-offline',
      cardId: 'devices',
      title: '当前设备均离线',
      actionLabel: '检查状态',
      to: '/tangwz',
      priority: 'high',
    })
  }

  if (report.wishTotal > 0 && report.wishCompletionPct < 100) {
    prompts.push({
      id: 'wishes-pending',
      cardId: 'couple',
      title: `心愿已完成 ${report.wishCompletionPct}%`,
      actionLabel: '去看看',
      to: '/love',
      priority: 'normal',
    })
  }

  if (report.recentGuestbook7d === 0) {
    prompts.push({
      id: 'guestbook-quiet',
      cardId: 'guestbook',
      title: '近 7 天暂无新留言',
      actionLabel: '写一条',
      to: '/guestbook',
      priority: 'normal',
    })
  }

  const safeLimit = Math.max(1, limit)
  return prompts.slice(0, safeLimit)
}

export function buildHubComparisonDigest(
  current: HubDataSummaryReport,
  previous: HubDataSummaryReport | null | undefined,
): HubSnapshotComparison {
  if (!previous) {
    return {
      postsDelta: 0,
      guestbookDelta: 0,
      wishPctDelta: 0,
      onlineDeviceDelta: 0,
      hasChanges: false,
      summaryText: '首次记录快照',
    }
  }

  const postsDelta = current.postCount - previous.postCount
  const guestbookDelta = current.guestbookCount - previous.guestbookCount
  const wishPctDelta = current.wishCompletionPct - previous.wishCompletionPct
  const onlineDeviceDelta = current.onlineDeviceCount - previous.onlineDeviceCount

  const parts: string[] = []
  if (postsDelta !== 0) parts.push(`文章 ${postsDelta > 0 ? `+${postsDelta}` : postsDelta}`)
  if (guestbookDelta !== 0) parts.push(`留言 ${guestbookDelta > 0 ? `+${guestbookDelta}` : guestbookDelta}`)
  if (wishPctDelta !== 0) parts.push(`心愿 ${wishPctDelta > 0 ? `+${wishPctDelta}%` : `${wishPctDelta}%`}`)
  if (onlineDeviceDelta !== 0) {
    parts.push(`在线设备 ${onlineDeviceDelta > 0 ? `+${onlineDeviceDelta}` : onlineDeviceDelta}`)
  }

  const hasChanges = parts.length > 0
  return {
    postsDelta,
    guestbookDelta,
    wishPctDelta,
    onlineDeviceDelta,
    hasChanges,
    summaryText: hasChanges ? parts.join(' · ') : '较上次无变化',
  }
}

export type HubCardComparisonDeltaMap = Partial<Record<HubDataMetricCard['id'], string>>

export function buildCardComparisonDeltaMap(
  current: HubDataSummaryReport,
  previous: HubDataSummaryReport | null | undefined,
): HubCardComparisonDeltaMap {
  if (!previous) return {}
  const map: HubCardComparisonDeltaMap = {}
  const postsDiff = current.postCount - previous.postCount
  if (postsDiff !== 0) map.posts = postsDiff > 0 ? `+${postsDiff} 篇` : `${postsDiff} 篇`

  const gbDiff = current.guestbookCount - previous.guestbookCount
  if (gbDiff !== 0) map.guestbook = gbDiff > 0 ? `+${gbDiff} 条` : `${gbDiff} 条`

  const wishDiff = current.wishCompletionPct - previous.wishCompletionPct
  if (wishDiff !== 0) map.couple = wishDiff > 0 ? `+${wishDiff}%` : `${wishDiff}%`

  const devDiff = current.onlineDeviceCount - previous.onlineDeviceCount
  if (devDiff !== 0) map.devices = devDiff > 0 ? `+${devDiff} 台` : `${devDiff} 台`

  return map
}

export function moveHubCardInOrder(
  currentOrder: readonly HubDataMetricCard['id'][],
  cardId: HubDataMetricCard['id'],
  direction: 'left' | 'right',
): HubDataMetricCard['id'][] {
  const list = [...currentOrder]
  const idx = list.indexOf(cardId)
  if (idx === -1) return list
  const targetIdx = direction === 'left' ? idx - 1 : idx + 1
  if (targetIdx < 0 || targetIdx >= list.length) return list
  const [item] = list.splice(idx, 1)
  if (item) {
    list.splice(targetIdx, 0, item)
  }
  return list
}

export function reorderHubCards(
  cards: readonly HubDataMetricCard[],
  customOrder: readonly HubDataMetricCard['id'][],
  pinnedIds: readonly string[] = [],
): HubDataMetricCard[] {
  const orderMap = new Map<string, number>(customOrder.map((id, idx) => [id, idx]))
  const pinnedSet = new Set(pinnedIds)
  return [...cards].sort((a, b) => {
    const aPin = pinnedSet.has(a.id) ? 1 : 0
    const bPin = pinnedSet.has(b.id) ? 1 : 0
    if (aPin !== bPin) return bPin - aPin
    const aOrd = orderMap.get(a.id) ?? 99
    const bOrd = orderMap.get(b.id) ?? 99
    return aOrd - bOrd
  })
}

export const HUB_DEFAULT_CARD_ORDER: readonly HubDataMetricCard['id'][] = [
  'days',
  'posts',
  'guestbook',
  'couple',
  'devices',
  'habits',
]

export function resetHubCardOrder(): HubDataMetricCard['id'][] {
  return [...HUB_DEFAULT_CARD_ORDER]
}

export function resolveCardTrendDirection(card: HubDataMetricCard): HubCardTrendDirection {
  const pts = card.sparkline
  if (pts && pts.length >= 2) {
    const first = pts[0] ?? 0
    const last = pts[pts.length - 1] ?? 0
    if (last > first) return 'up'
    if (last < first) return 'down'
  }
  if (card.trendDelta) {
    if (card.trendDelta.includes('+')) return 'up'
    if (card.trendDelta.includes('-')) return 'down'
  }
  return 'flat'
}

export interface HubSnapshotExportBundle {
  version: 6
  generatedAt: string
  markdown: string
  json: string
  comparisonDigest: HubSnapshotComparison
}

export function buildHubSnapshotExportBundle(
  report: HubDataSummaryReport,
  options: {
    generatedAtMs?: number
    milestones?: HubMilestoneItem[]
    previousReport?: HubDataSummaryReport | null
  } = {},
): HubSnapshotExportBundle {
  const generatedAtMs = options.generatedAtMs ?? Date.now()
  return {
    version: 6,
    generatedAt: new Date(generatedAtMs).toISOString(),
    markdown: formatHubDataMarkdown(report),
    json: exportHubDataJson(report, {
      generatedAtMs,
      milestones: options.milestones,
    }),
    comparisonDigest: buildHubComparisonDigest(report, options.previousReport),
  }
}

export type HubQuickFilterMode = 'all' | 'pinned' | 'attention'

export function filterHubCardsByQuickMode(
  cards: readonly HubDataMetricCard[],
  options: {
    mode?: HubQuickFilterMode
    pinnedIds?: readonly string[]
    healthOverview?: HubHealthOverview
    comparisonDeltas?: HubCardComparisonDeltaMap
  } = {},
): HubDataMetricCard[] {
  const mode = options.mode ?? 'all'
  if (mode === 'all') return [...cards]

  if (mode === 'pinned') {
    const pinnedSet = new Set(options.pinnedIds ?? [])
    return cards.filter((c) => pinnedSet.has(c.id))
  }

  const healthMap = new Map(
    (options.healthOverview?.items ?? []).map((item) => [item.cardId, item.status]),
  )
  const deltas = options.comparisonDeltas ?? {}
  return cards.filter((c) => {
    const status = healthMap.get(c.id)
    return status === 'attention' || status === 'idle' || Boolean(deltas[c.id])
  })
}

export function nextHubQuickFilterMode(current: HubQuickFilterMode): HubQuickFilterMode {
  if (current === 'all') return 'pinned'
  if (current === 'pinned') return 'attention'
  return 'all'
}

export function getHubQuickFilterLabel(mode: HubQuickFilterMode): string {
  if (mode === 'pinned') return '仅置顶'
  if (mode === 'attention') return '待关注'
  return '全部'
}

export type HubCardThresholdLevel = 'goal-met' | 'warning' | 'normal'

export interface HubCardThresholdStatus {
  cardId: HubDataMetricCard['id']
  level: HubCardThresholdLevel
  label: string
}

export function evaluateHubCardThresholds(
  report: HubDataSummaryReport,
): Record<HubDataMetricCard['id'], HubCardThresholdStatus> {
  const daysLevel: HubCardThresholdLevel =
    report.daysTogether >= 1000
      ? 'goal-met'
      : report.daysTogether % 100 >= 95
        ? 'warning'
        : 'normal'
  const daysLabel =
    daysLevel === 'goal-met'
      ? '千日里程碑'
      : daysLevel === 'warning'
        ? '临近整百'
        : '持续累计'

  const postsLevel: HubCardThresholdLevel =
    report.postCount >= 10 ? 'goal-met' : report.postCount === 0 ? 'warning' : 'normal'
  const postsLabel =
    postsLevel === 'goal-met' ? '高产沉淀' : postsLevel === 'warning' ? '待发布' : '稳步更新'

  const gbLevel: HubCardThresholdLevel =
    report.recentGuestbook7d >= 3
      ? 'goal-met'
      : report.guestbookCount === 0
        ? 'warning'
        : 'normal'
  const gbLabel =
    gbLevel === 'goal-met' ? '互动活跃' : gbLevel === 'warning' ? '暂无留言' : '正常互动'

  const coupleLevel: HubCardThresholdLevel =
    report.wishTotal > 0 && report.wishCompletionPct >= 80
      ? 'goal-met'
      : report.wishTotal > 0 && report.wishCompletionPct < 25
        ? 'warning'
        : 'normal'
  const coupleLabel =
    coupleLevel === 'goal-met' ? '心愿将满' : coupleLevel === 'warning' ? '待推进' : '共创中'

  const devicesLevel: HubCardThresholdLevel =
    report.totalDeviceCount > 0 && report.onlineDeviceCount === report.totalDeviceCount
      ? 'goal-met'
      : report.totalDeviceCount > 0 && report.onlineDeviceCount === 0
        ? 'warning'
        : 'normal'
  const devicesLabel =
    devicesLevel === 'goal-met'
      ? '全员在线'
      : devicesLevel === 'warning'
        ? '全员离线'
        : '部分在线'

  const habitsCard = report.cards.find((c) => c.id === 'habits')
  const habitsAllDone = Boolean(
    habitsCard && habitsCard.value.includes('/') && habitsCard.value.split('/')[0] === habitsCard.value.split('/')[1],
  )
  const habitsLevel: HubCardThresholdLevel = habitsAllDone ? 'goal-met' : 'normal'
  const habitsLabel = habitsAllDone ? '今日全勤' : '日常打卡'

  return {
    days: { cardId: 'days', level: daysLevel, label: daysLabel },
    posts: { cardId: 'posts', level: postsLevel, label: postsLabel },
    guestbook: { cardId: 'guestbook', level: gbLevel, label: gbLabel },
    couple: { cardId: 'couple', level: coupleLevel, label: coupleLabel },
    devices: { cardId: 'devices', level: devicesLevel, label: devicesLabel },
    habits: { cardId: 'habits', level: habitsLevel, label: habitsLabel },
  }
}

export function countHubThresholdSummary(
  thresholds: Record<HubDataMetricCard['id'], HubCardThresholdStatus>,
): { goalMetCount: number; warningCount: number } {
  let goalMetCount = 0
  let warningCount = 0
  for (const item of Object.values(thresholds)) {
    if (item.level === 'goal-met') goalMetCount += 1
    else if (item.level === 'warning') warningCount += 1
  }
  return { goalMetCount, warningCount }
}

export type HubDataFreshnessLevel = 'fresh' | 'aging' | 'stale'

export interface HubDataFreshnessSummary {
  level: HubDataFreshnessLevel
  ageMinutes: number | null
  ageLabel: string
  statusLabel: string
  needsRefresh: boolean
}

export function evaluateHubDataFreshness(
  lastSyncedAtMs: number | null | undefined,
  nowMs = Date.now(),
): HubDataFreshnessSummary {
  if (typeof lastSyncedAtMs !== 'number' || !Number.isFinite(lastSyncedAtMs) || lastSyncedAtMs <= 0) {
    return {
      level: 'stale',
      ageMinutes: null,
      ageLabel: '未同步',
      statusLabel: '待同步',
      needsRefresh: true,
    }
  }

  const diffMs = Math.max(0, nowMs - lastSyncedAtMs)
  const ageMinutes = Math.floor(diffMs / 60_000)

  if (ageMinutes < 5) {
    return {
      level: 'fresh',
      ageMinutes,
      ageLabel: ageMinutes === 0 ? '刚刚' : `${ageMinutes} 分钟前`,
      statusLabel: '数据新鲜',
      needsRefresh: false,
    }
  }

  if (ageMinutes < 30) {
    return {
      level: 'aging',
      ageMinutes,
      ageLabel: `${ageMinutes} 分钟前`,
      statusLabel: '稍早同步',
      needsRefresh: false,
    }
  }

  return {
    level: 'stale',
    ageMinutes,
    ageLabel: ageMinutes >= 60 ? `${Math.floor(ageMinutes / 60)} 小时前` : `${ageMinutes} 分钟前`,
    statusLabel: '建议刷新',
    needsRefresh: true,
  }
}

export interface HubPinnedSummaryItem {
  id: HubDataMetricCard['id']
  label: string
  value: string
  to: string
  tone: HubDataMetricCard['tone']
}

export interface HubPinnedSummary {
  count: number
  items: HubPinnedSummaryItem[]
  summaryLabel: string
  hasPinned: boolean
}

export function buildHubPinnedSummary(
  cards: HubDataMetricCard[],
  pinnedIds: string[],
): HubPinnedSummary {
  const seen = new Set<string>()
  const items: HubPinnedSummaryItem[] = []
  const byId = new Map(cards.map((c) => [c.id, c]))

  for (const id of pinnedIds) {
    if (seen.has(id)) continue
    const card = byId.get(id as HubDataMetricCard['id'])
    if (card) {
      seen.add(id)
      items.push({
        id: card.id,
        label: card.label,
        value: card.value,
        to: card.to,
        tone: card.tone,
      })
    }
  }

  const count = items.length
  const summaryLabel =
    count === 0
      ? '未置顶指标'
      : `已置顶 ${count} 项 · ${items.map((item) => `${item.label} ${item.value}`).join(' / ')}`

  return {
    count,
    items,
    summaryLabel,
    hasPinned: count > 0,
  }
}

export interface HubCategoryBreakdownItem {
  category: Exclude<HubCardCategory, 'all'>
  label: string
  count: number
}

export interface HubCategoryBreakdown {
  visibleCount: number
  totalCount: number
  items: HubCategoryBreakdownItem[]
  dominantCategory: Exclude<HubCardCategory, 'all'> | null
  summaryLabel: string
}

const HUB_CATEGORY_LABELS: Record<Exclude<HubCardCategory, 'all'>, string> = {
  love: '恋爱',
  content: '内容',
  system: '系统',
}

export function buildHubCategoryBreakdown(
  visibleCards: HubDataMetricCard[],
  totalCount = visibleCards.length,
): HubCategoryBreakdown {
  const counts: Record<Exclude<HubCardCategory, 'all'>, number> = {
    love: 0,
    content: 0,
    system: 0,
  }

  for (const card of visibleCards) {
    if (card.category && card.category in counts) {
      counts[card.category] += 1
    }
  }

  const order: Array<Exclude<HubCardCategory, 'all'>> = ['love', 'content', 'system']
  const items: HubCategoryBreakdownItem[] = order.map((category) => ({
    category,
    label: HUB_CATEGORY_LABELS[category],
    count: counts[category],
  }))

  let dominantCategory: Exclude<HubCardCategory, 'all'> | null = null
  let maxCount = 0
  for (const item of items) {
    if (item.count > maxCount) {
      maxCount = item.count
      dominantCategory = item.category
    }
  }

  const visibleCount = visibleCards.length
  const nonZeroParts = items
    .filter((item) => item.count > 0)
    .map((item) => `${item.label} ${item.count}`)
  const summaryLabel =
    visibleCount === 0
      ? `显示 0/${totalCount} 项`
      : `显示 ${visibleCount}/${totalCount} 项 · ${nonZeroParts.join(' · ')}`

  return {
    visibleCount,
    totalCount,
    items,
    dominantCategory,
    summaryLabel,
  }
}

export interface HubTrendMomentumSummary {
  totalCount: number
  upCount: number
  flatCount: number
  downCount: number
  overallDirection: HubCardTrendDirection
  topRisingCardId: HubDataMetricCard['id'] | null
  summaryLabel: string
}

export function buildHubTrendMomentum(
  cards: HubDataMetricCard[],
): HubTrendMomentumSummary {
  let upCount = 0
  let flatCount = 0
  let downCount = 0
  let topRisingCardId: HubDataMetricCard['id'] | null = null

  for (const card of cards) {
    const dir = resolveCardTrendDirection(card)
    if (dir === 'up') {
      upCount += 1
      if (!topRisingCardId) {
        topRisingCardId = card.id
      }
    } else if (dir === 'down') {
      downCount += 1
    } else {
      flatCount += 1
    }
  }

  const overallDirection: HubCardTrendDirection =
    upCount > downCount ? 'up' : downCount > upCount ? 'down' : 'flat'

  let summaryLabel = '暂无趋势数据'
  if (cards.length > 0) {
    const parts: string[] = []
    if (upCount > 0) parts.push(`上升 ${upCount}`)
    if (flatCount > 0) parts.push(`持平 ${flatCount}`)
    if (downCount > 0) parts.push(`下降 ${downCount}`)
    summaryLabel = `趋势 · ${parts.join(' · ')}`
  }

  return {
    totalCount: cards.length,
    upCount,
    flatCount,
    downCount,
    overallDirection,
    topRisingCardId,
    summaryLabel,
  }
}

export interface HubGoalCompletionSummary {
  trackedCount: number
  completedCount: number
  averagePercent: number
  topProgressCardId: HubDataMetricCard['id'] | null
  summaryLabel: string
}

export function buildHubGoalCompletionSummary(
  cards: readonly HubDataMetricCard[],
): HubGoalCompletionSummary {
  let trackedCount = 0
  let completedCount = 0
  let totalPercent = 0
  let topProgressCardId: HubDataMetricCard['id'] | null = null
  let topPercent = -1

  for (const card of cards) {
    if (card.progressRing == null) continue
    const percent = normalizeProgressRing(card.progressRing).pct
    trackedCount += 1
    totalPercent += percent
    if (percent >= 100) completedCount += 1
    if (percent > topPercent) {
      topPercent = percent
      topProgressCardId = card.id
    }
  }

  if (trackedCount === 0) {
    return {
      trackedCount: 0,
      completedCount: 0,
      averagePercent: 0,
      topProgressCardId: null,
      summaryLabel: '暂无进度追踪',
    }
  }

  const averagePercent = Math.round(totalPercent / trackedCount)
  return {
    trackedCount,
    completedCount,
    averagePercent,
    topProgressCardId,
    summaryLabel: `进度 · 均值 ${averagePercent}% · 满额 ${completedCount}/${trackedCount}`,
  }
}

export interface HubCompactKpiDelta {
  delta: number
  direction: HubCardTrendDirection
  formatted: string
}

export function formatCompactKpiDelta(
  current: number,
  previous: number,
  unit = '',
): HubCompactKpiDelta {
  const safeCurrent = Number.isFinite(current) ? current : 0
  const safePrevious = Number.isFinite(previous) ? previous : 0
  const delta = Math.round((safeCurrent - safePrevious) * 10) / 10
  const direction: HubCardTrendDirection =
    delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'
  const sign = delta > 0 ? '+' : ''
  const formatted = `${sign}${delta}${unit}`

  return {
    delta,
    direction,
    formatted,
  }
}

export interface HubFreshnessSummary {
  totalCount: number
  activeSignalCount: number
  coveragePercent: number
  summaryLabel: string
}

export function buildHubFreshnessSummary(
  cards: readonly HubDataMetricCard[],
): HubFreshnessSummary {
  const totalCount = cards.length
  if (totalCount === 0) {
    return {
      totalCount: 0,
      activeSignalCount: 0,
      coveragePercent: 0,
      summaryLabel: '暂无数据卡',
    }
  }

  let activeSignalCount = 0
  for (const card of cards) {
    const hasSignal =
      Boolean(card.badge) ||
      Boolean(card.trendDelta) ||
      (Array.isArray(card.sparkline) && card.sparkline.length > 0) ||
      card.progressRing != null
    if (hasSignal) activeSignalCount += 1
  }

  const coveragePercent = Math.round((activeSignalCount / totalCount) * 100)
  return {
    totalCount,
    activeSignalCount,
    coveragePercent,
    summaryLabel: `信号 · 覆盖 ${activeSignalCount}/${totalCount} (${coveragePercent}%)`,
  }
}

export function filterHubCardsByTone(
  cards: readonly HubDataMetricCard[],
  tone: HubDataMetricCard['tone'] | 'all' = 'all',
): HubDataMetricCard[] {
  if (tone === 'all') {
    return [...cards]
  }
  return cards.filter((card) => card.tone === tone)
}

export interface HubSparklineTrendSummary {
  pointCount: number
  min: number
  max: number
  latest: number
  direction: HubCardTrendDirection
  summaryLabel: string
}

export function buildHubSparklineTrendSummary(
  sparkline: readonly number[],
  unit = '',
): HubSparklineTrendSummary {
  const points = sparkline.filter((n) => Number.isFinite(n))
  if (points.length === 0) {
    return {
      pointCount: 0,
      min: 0,
      max: 0,
      latest: 0,
      direction: 'flat',
      summaryLabel: '暂无趋势',
    }
  }

  let min = points[0]
  let max = points[0]
  for (let i = 1; i < points.length; i += 1) {
    if (points[i] < min) min = points[i]
    if (points[i] > max) max = points[i]
  }

  const first = points[0]
  const latest = points[points.length - 1]
  const direction: HubCardTrendDirection =
    points.length < 2
      ? 'flat'
      : latest > first
        ? 'up'
        : latest < first
          ? 'down'
          : 'flat'

  return {
    pointCount: points.length,
    min,
    max,
    latest,
    direction,
    summaryLabel: `最新 ${latest}${unit} · 区间 ${min}-${max}${unit}`,
  }
}

export interface HubCardDeltaSummary {
  delta: number
  percent: number | null
  direction: HubCardTrendDirection
  formatted: string
}

export function formatHubCardDelta(
  current: number,
  previous: number,
  unit = '',
): HubCardDeltaSummary {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) {
    return {
      delta: 0,
      percent: null,
      direction: 'flat',
      formatted: '持平',
    }
  }

  const delta = current - previous
  if (delta === 0) {
    return {
      delta: 0,
      percent: 0,
      direction: 'flat',
      formatted: '持平',
    }
  }

  const direction: HubCardTrendDirection = delta > 0 ? 'up' : 'down'
  const sign = delta > 0 ? '+' : ''
  const percent = previous !== 0 ? Math.round((delta / Math.abs(previous)) * 100) : null
  const pctText = percent !== null ? ` (${percent > 0 ? '+' : ''}${percent}%)` : ''

  return {
    delta,
    percent,
    direction,
    formatted: `${sign}${delta}${unit}${pctText}`,
  }
}

export type HubFreshnessStatus = 'fresh' | 'aging' | 'stale' | 'unknown'

export interface HubCardFreshnessSummary {
  status: HubFreshnessStatus
  ageMinutes: number | null
  label: string
}

export function buildHubCardFreshnessSummary(
  updatedAtMs: number | null | undefined,
  nowMs = Date.now(),
): HubCardFreshnessSummary {
  if (
    updatedAtMs === null ||
    updatedAtMs === undefined ||
    !Number.isFinite(updatedAtMs) ||
    !Number.isFinite(nowMs)
  ) {
    return {
      status: 'unknown',
      ageMinutes: null,
      label: '暂无更新',
    }
  }

  const ageMinutes = Math.max(0, Math.floor((nowMs - updatedAtMs) / 60_000))

  if (ageMinutes === 0) {
    return {
      status: 'fresh',
      ageMinutes: 0,
      label: '刚刚更新',
    }
  }

  if (ageMinutes <= 15) {
    return {
      status: 'fresh',
      ageMinutes,
      label: `${ageMinutes}分钟前`,
    }
  }

  if (ageMinutes <= 180) {
    const label = ageMinutes >= 60 ? `${Math.floor(ageMinutes / 60)}小时前` : `${ageMinutes}分钟前`
    return {
      status: 'aging',
      ageMinutes,
      label,
    }
  }

  const label =
    ageMinutes >= 1440
      ? `${Math.floor(ageMinutes / 1440)}天前`
      : `${Math.floor(ageMinutes / 60)}小时前`

  return {
    status: 'stale',
    ageMinutes,
    label,
  }
}

export interface HubSpotlightCard {
  id: HubDataMetricCard['id']
  label: string
  value: string
  badge: string
  tone: HubDataMetricCard['tone']
  to: string
  highlightText: string
}

export function buildHubSpotlightCard(
  cards: readonly HubDataMetricCard[],
  preferredId?: HubDataMetricCard['id'],
): HubSpotlightCard | null {
  if (cards.length === 0) {
    return null
  }

  let selected = preferredId ? cards.find((c) => c.id === preferredId) : undefined

  if (!selected) {
    let bestScore = -Infinity
    for (const card of cards) {
      const points = (card.sparkline ?? []).filter((n) => Number.isFinite(n))
      const latest = points.length > 0 ? points[points.length - 1] : 0
      if (latest > bestScore) {
        bestScore = latest
        selected = card
      }
    }
    selected = selected ?? cards[0]
  }

  return {
    id: selected.id,
    label: selected.label,
    value: selected.value,
    badge: selected.badge ?? '精选',
    tone: selected.tone,
    to: selected.to,
    highlightText: selected.trendDelta || selected.subtext,
  }
}

export type HubDeltaDirection = 'up' | 'down' | 'flat'

export interface HubCardSparklineStats {
  count: number
  min: number | null
  max: number | null
  average: number | null
  latest: number | null
  deltaFromStart: number
  trend: HubDeltaDirection
}

export function buildHubCardSparklineStats(
  sparkline: readonly number[] | null | undefined,
): HubCardSparklineStats {
  const points = (sparkline ?? []).filter((n) => Number.isFinite(n))
  if (points.length === 0) {
    return {
      count: 0,
      min: null,
      max: null,
      average: null,
      latest: null,
      deltaFromStart: 0,
      trend: 'flat',
    }
  }

  let min = points[0]
  let max = points[0]
  let sum = 0
  for (const p of points) {
    if (p < min) min = p
    if (p > max) max = p
    sum += p
  }

  const first = points[0]
  const latest = points[points.length - 1]
  const deltaFromStart = latest - first
  const trend: HubDeltaDirection =
    deltaFromStart > 0 ? 'up' : deltaFromStart < 0 ? 'down' : 'flat'

  return {
    count: points.length,
    min,
    max,
    average: Number((sum / points.length).toFixed(2)),
    latest,
    deltaFromStart,
    trend,
  }
}

export function filterHubDataCardsByTone(
  cards: readonly HubDataMetricCard[],
  tones: readonly HubDataMetricCard['tone'][],
): HubDataMetricCard[] {
  if (tones.length === 0) {
    return [...cards]
  }
  const allowed = new Set(tones)
  return cards.filter((card) => allowed.has(card.tone))
}

export interface HubDataCardDigest {
  totalCards: number
  tones: HubDataMetricCard['tone'][]
  freshness: HubCardFreshnessSummary
  spotlight: HubSpotlightCard | null
}

export function buildHubDataCardDigest(
  cards: readonly HubDataMetricCard[],
  updatedAtMs?: number | null,
  nowMs = Date.now(),
): HubDataCardDigest {
  const tones: HubDataMetricCard['tone'][] = []
  const seen = new Set<HubDataMetricCard['tone']>()
  for (const card of cards) {
    if (!seen.has(card.tone)) {
      seen.add(card.tone)
      tones.push(card.tone)
    }
  }

  return {
    totalCards: cards.length,
    tones,
    freshness: buildHubCardFreshnessSummary(updatedAtMs, nowMs),
    spotlight: buildHubSpotlightCard(cards),
  }
}

export type HubCardSortStrategy = 'sparkline-desc' | 'delta-desc' | 'label-asc'

export function sortHubDataCards(
  cards: readonly HubDataMetricCard[],
  strategy: HubCardSortStrategy = 'sparkline-desc',
): HubDataMetricCard[] {
  const copy = [...cards]
  if (strategy === 'label-asc') {
    return copy.sort((a, b) => a.label.localeCompare(b.label, 'zh-CN'))
  }
  if (strategy === 'delta-desc') {
    return copy.sort((a, b) => {
      const da = buildHubCardSparklineStats(a.sparkline).deltaFromStart
      const db = buildHubCardSparklineStats(b.sparkline).deltaFromStart
      return db - da
    })
  }
  return copy.sort((a, b) => {
    const la = buildHubCardSparklineStats(a.sparkline).latest ?? -Infinity
    const lb = buildHubCardSparklineStats(b.sparkline).latest ?? -Infinity
    return lb - la
  })
}

export interface HubCardSnapshotDiff {
  id: HubDataMetricCard['id']
  label: string
  status: 'added' | 'removed' | 'changed' | 'unchanged'
  previousValue: string | null
  currentValue: string | null
}

export function buildHubCardComparison(
  previousCards: readonly HubDataMetricCard[],
  currentCards: readonly HubDataMetricCard[],
): HubCardSnapshotDiff[] {
  const prevMap = new Map<string, HubDataMetricCard>()
  for (const c of previousCards) {
    prevMap.set(c.id, c)
  }
  const currMap = new Map<string, HubDataMetricCard>()
  for (const c of currentCards) {
    currMap.set(c.id, c)
  }

  const diffs: HubCardSnapshotDiff[] = []
  for (const curr of currentCards) {
    const prev = prevMap.get(curr.id)
    if (!prev) {
      diffs.push({
        id: curr.id,
        label: curr.label,
        status: 'added',
        previousValue: null,
        currentValue: curr.value,
      })
    } else if (prev.value !== curr.value) {
      diffs.push({
        id: curr.id,
        label: curr.label,
        status: 'changed',
        previousValue: prev.value,
        currentValue: curr.value,
      })
    } else {
      diffs.push({
        id: curr.id,
        label: curr.label,
        status: 'unchanged',
        previousValue: prev.value,
        currentValue: curr.value,
      })
    }
  }

  for (const prev of previousCards) {
    if (!currMap.has(prev.id)) {
      diffs.push({
        id: prev.id,
        label: prev.label,
        status: 'removed',
        previousValue: prev.value,
        currentValue: null,
      })
    }
  }

  return diffs
}

export interface HubCardThresholdAlertRule {
  cardId: HubDataMetricCard['id']
  minLatest?: number
  maxLatest?: number
  message: string
  severity: 'info' | 'warning' | 'critical'
}

export interface HubCardThresholdAlertItem {
  cardId: HubDataMetricCard['id']
  label: string
  latestValue: number
  severity: 'info' | 'warning' | 'critical'
  message: string
}

export function checkHubCardThresholdAlerts(
  cards: readonly HubDataMetricCard[],
  rules: readonly HubCardThresholdAlertRule[],
): HubCardThresholdAlertItem[] {
  const cardMap = new Map<string, HubDataMetricCard>()
  for (const c of cards) {
    cardMap.set(c.id, c)
  }

  const alerts: HubCardThresholdAlertItem[] = []
  for (const rule of rules) {
    const card = cardMap.get(rule.cardId)
    if (!card) continue
    const latest = buildHubCardSparklineStats(card.sparkline).latest
    if (latest === null) continue

    const belowMin = rule.minLatest !== undefined && latest < rule.minLatest
    const aboveMax = rule.maxLatest !== undefined && latest > rule.maxLatest
    if (belowMin || aboveMax) {
      alerts.push({
        cardId: card.id,
        label: card.label,
        latestValue: latest,
        severity: rule.severity,
        message: rule.message,
      })
    }
  }
  return alerts
}

export function exportHubDataCardsMarkdown(
  cards: readonly HubDataMetricCard[],
  title = 'Hub 数据卡概览',
): string {
  const lines = [`## ${title}`, '', '| 指标 | 当前值 | 趋势 | 备注 |', '| --- | --- | --- | --- |']
  for (const card of cards) {
    const stats = buildHubCardSparklineStats(card.sparkline)
    const trendLabel =
      stats.count > 0 ? `${stats.trend} (${stats.deltaFromStart >= 0 ? '+' : ''}${stats.deltaFromStart})` : '-'
    const note = (card.trendDelta || card.subtext || '-').replace(/\|/g, '\\|')
    lines.push(`| ${card.label} | ${card.value} | ${trendLabel} | ${note} |`)
  }
  return lines.join('\n')
}

export function normalizeCardSparklineSeries(
  values: readonly number[] | undefined,
  targetMin = 0,
  targetMax = 100,
): number[] {
  if (!values || values.length === 0) return []
  const finite = values.filter((v) => Number.isFinite(v))
  if (finite.length === 0) return []

  const min = Math.min(...finite)
  const max = Math.max(...finite)
  const span = max - min
  const outSpan = targetMax - targetMin

  if (span === 0) {
    const mid = Number((targetMin + outSpan / 2).toFixed(2))
    return finite.map(() => mid)
  }

  return finite.map((v) => Number((targetMin + ((v - min) / span) * outSpan).toFixed(2)))
}

export interface HubCardDeltaBadge {
  id: HubDataMetricCard['id']
  label: string
  badgeText: string
  direction: 'up' | 'down' | 'flat' | 'new'
  numericDelta: number | null
}

export function buildHubCardDeltaBadges(
  previousCards: readonly HubDataMetricCard[],
  currentCards: readonly HubDataMetricCard[],
): HubCardDeltaBadge[] {
  const prevMap = new Map<string, HubDataMetricCard>()
  for (const c of previousCards) {
    prevMap.set(c.id, c)
  }

  return currentCards.map((curr) => {
    const prev = prevMap.get(curr.id)
    if (!prev) {
      return {
        id: curr.id,
        label: curr.label,
        badgeText: 'NEW',
        direction: 'new',
        numericDelta: null,
      }
    }

    const prevLatest = buildHubCardSparklineStats(prev.sparkline).latest
    const currLatest = buildHubCardSparklineStats(curr.sparkline).latest
    if (prevLatest !== null && currLatest !== null) {
      const diff = Number((currLatest - prevLatest).toFixed(2))
      if (diff > 0) {
        return {
          id: curr.id,
          label: curr.label,
          badgeText: `+${diff}`,
          direction: 'up',
          numericDelta: diff,
        }
      }
      if (diff < 0) {
        return {
          id: curr.id,
          label: curr.label,
          badgeText: `${diff}`,
          direction: 'down',
          numericDelta: diff,
        }
      }
      return {
        id: curr.id,
        label: curr.label,
        badgeText: '0',
        direction: 'flat',
        numericDelta: 0,
      }
    }

    return {
      id: curr.id,
      label: curr.label,
      badgeText: prev.value !== curr.value ? '已更新' : '持平',
      direction: 'flat',
      numericDelta: null,
    }
  })
}

export interface HubCompactCardsDigest {
  totalCards: number
  upCount: number
  downCount: number
  flatCount: number
  topCards: Array<{
    id: HubDataMetricCard['id']
    label: string
    value: string
    trend: HubCardTrendDirection
  }>
  oneLiner: string
}

export function buildCompactHubCardsDigest(
  cards: readonly HubDataMetricCard[],
  maxCards = 3,
): HubCompactCardsDigest {
  let upCount = 0
  let downCount = 0
  let flatCount = 0

  for (const card of cards) {
    const dir = resolveCardTrendDirection(card)
    if (dir === 'up') upCount += 1
    else if (dir === 'down') downCount += 1
    else flatCount += 1
  }

  const safeLimit = Math.max(0, Math.floor(maxCards))
  const topCards = cards.slice(0, safeLimit).map((c) => ({
    id: c.id,
    label: c.label,
    value: c.value,
    trend: resolveCardTrendDirection(c),
  }))

  const oneLiner =
    cards.length === 0
      ? '暂无数据卡'
      : `共 ${cards.length} 项：${upCount} 上行 / ${downCount} 下行 / ${flatCount} 持平`

  return {
    totalCards: cards.length,
    upCount,
    downCount,
    flatCount,
    topCards,
    oneLiner,
  }
}

export type HubCardAnomalyKind =
  | 'missing-sparkline'
  | 'flat-series'
  | 'sharp-drop'
  | 'empty-value'

export interface HubCardAnomalyItem {
  cardId: HubDataMetricCard['id']
  label: string
  kind: HubCardAnomalyKind
  severity: 'warning' | 'info'
  detail: string
}

export interface HubCardAnomalyReport {
  totalCards: number
  anomalies: HubCardAnomalyItem[]
  affectedCardIds: HubDataMetricCard['id'][]
  healthyCount: number
  summaryText: string
}

export function detectHubCardAnomalies(
  cards: readonly HubDataMetricCard[],
  options: { dropThresholdPct?: number } = {},
): HubCardAnomalyReport {
  const dropThresholdPct = Math.max(1, Math.min(100, options.dropThresholdPct ?? 30))
  const anomalies: HubCardAnomalyItem[] = []
  const affectedSet = new Set<HubDataMetricCard['id']>()

  for (const card of cards) {
    const cleanValue = card.value.trim()
    if (!cleanValue || cleanValue === '-' || cleanValue === '--' || cleanValue === '暂无') {
      anomalies.push({
        cardId: card.id,
        label: card.label,
        kind: 'empty-value',
        severity: 'warning',
        detail: `${card.label} 数值为空或待同步`,
      })
      affectedSet.add(card.id)
    }

    const pts = (card.sparkline ?? []).filter((v) => Number.isFinite(v))
    if (pts.length < 2) {
      anomalies.push({
        cardId: card.id,
        label: card.label,
        kind: 'missing-sparkline',
        severity: 'info',
        detail: `${card.label} 缺少有效趋势序列`,
      })
      affectedSet.add(card.id)
      continue
    }

    const min = Math.min(...pts)
    const max = Math.max(...pts)
    if (min === max) {
      anomalies.push({
        cardId: card.id,
        label: card.label,
        kind: 'flat-series',
        severity: 'info',
        detail: `${card.label} 趋势序列无波动`,
      })
      affectedSet.add(card.id)
      continue
    }

    const prev = pts[pts.length - 2] ?? 0
    const latest = pts[pts.length - 1] ?? 0
    if (prev > 0 && latest < prev) {
      const dropPct = Math.round(((prev - latest) / prev) * 100)
      if (dropPct >= dropThresholdPct) {
        anomalies.push({
          cardId: card.id,
          label: card.label,
          kind: 'sharp-drop',
          severity: 'warning',
          detail: `${card.label} 最新值较前值下降 ${dropPct}%`,
        })
        affectedSet.add(card.id)
      }
    }
  }

  const affectedCardIds = Array.from(affectedSet)
  const healthyCount = Math.max(0, cards.length - affectedCardIds.length)
  const summaryText =
    anomalies.length === 0
      ? `全部 ${cards.length} 张卡片数据正常`
      : `发现 ${anomalies.length} 处异常，涉及 ${affectedCardIds.length} 张卡片`

  return {
    totalCards: cards.length,
    anomalies,
    affectedCardIds,
    healthyCount,
    summaryText,
  }
}

export interface HubCardGridPlanItem {
  card: HubDataMetricCard
  pinned: boolean
  colSpan: number
  rowIndex: number
  colStart: number
}

export interface HubCardGridPlan {
  columns: number
  totalRows: number
  items: HubCardGridPlanItem[]
}

export function planHubCardGridLayout(
  cards: readonly HubDataMetricCard[],
  options: {
    columns?: number
    pinnedIds?: readonly string[]
    compact?: boolean
    wideCardIds?: readonly string[]
  } = {},
): HubCardGridPlan {
  const columns = Math.max(1, Math.floor(options.columns ?? 3))
  const pinnedSet = new Set(options.pinnedIds ?? [])
  const wideSet = new Set(options.wideCardIds ?? [])
  const compact = Boolean(options.compact)

  const ordered = [...cards].sort((a, b) => {
    const aPin = pinnedSet.has(a.id) ? 1 : 0
    const bPin = pinnedSet.has(b.id) ? 1 : 0
    return bPin - aPin
  })

  const items: HubCardGridPlanItem[] = []
  let rowIndex = 0
  let colCursor = 0

  for (const card of ordered) {
    const pinned = pinnedSet.has(card.id)
    const wantsWide = !compact && columns >= 2 && (pinned || wideSet.has(card.id))
    const colSpan = wantsWide ? Math.min(2, columns) : 1

    if (colCursor + colSpan > columns) {
      rowIndex += 1
      colCursor = 0
    }

    items.push({
      card,
      pinned,
      colSpan,
      rowIndex,
      colStart: colCursor + 1,
    })

    colCursor += colSpan
    if (colCursor >= columns) {
      rowIndex += 1
      colCursor = 0
    }
  }

  const totalRows = items.length === 0 ? 0 : (colCursor > 0 ? rowIndex + 1 : rowIndex)

  return {
    columns,
    totalRows,
    items,
  }
}

export interface HubCardPriorityScore {
  cardId: HubDataMetricCard['id']
  label: string
  score: number
  tier: 'critical' | 'elevated' | 'normal'
  reasons: string[]
}

export function scoreHubCardPriority(
  cards: readonly HubDataMetricCard[],
  options: {
    pinnedIds?: readonly string[]
    weights?: {
      pinned?: number
      downTrend?: number
      upTrend?: number
      hasBadge?: number
      sharpDrop?: number
    }
  } = {},
): HubCardPriorityScore[] {
  const pinnedSet = new Set(options.pinnedIds ?? [])
  const wPinned = options.weights?.pinned ?? 50
  const wDown = options.weights?.downTrend ?? 30
  const wUp = options.weights?.upTrend ?? 10
  const wBadge = options.weights?.hasBadge ?? 10
  const wDrop = options.weights?.sharpDrop ?? 15

  const scored = cards.map((card) => {
    let score = 0
    const reasons: string[] = []

    if (pinnedSet.has(card.id)) {
      score += wPinned
      reasons.push('已置顶')
    }

    const dir = resolveCardTrendDirection(card)
    if (dir === 'down') {
      score += wDown
      reasons.push('趋势下行')
    } else if (dir === 'up') {
      score += wUp
      reasons.push('趋势上行')
    }

    if (card.badge && card.badge.trim().length > 0) {
      score += wBadge
      reasons.push(`徽章:${card.badge}`)
    }

    const pts = card.sparkline ?? []
    if (pts.length >= 2) {
      const first = pts[0] ?? 0
      const last = pts[pts.length - 1] ?? 0
      if (first > 0 && last < first * 0.7) {
        score += wDrop
        reasons.push('明显回落')
      }
    }

    const tier: HubCardPriorityScore['tier'] =
      score >= 60 ? 'critical' : score >= 30 ? 'elevated' : 'normal'

    return {
      cardId: card.id,
      label: card.label,
      score,
      tier,
      reasons,
    }
  })

  return scored.sort((a, b) => b.score - a.score || a.cardId.localeCompare(b.cardId))
}

export interface HubCrossCardDigest {
  headline: string
  lines: string[]
  text: string
}

export function buildHubCrossCardDigestLines(
  cards: readonly HubDataMetricCard[],
  options: { maxItems?: number; includeFlat?: boolean } = {},
): HubCrossCardDigest {
  const maxItems = Math.max(1, Math.floor(options.maxItems ?? cards.length))
  const includeFlat = options.includeFlat ?? true

  let up = 0
  let down = 0
  let flat = 0
  const lines: string[] = []

  for (const card of cards) {
    const dir = resolveCardTrendDirection(card)
    if (dir === 'up') up += 1
    else if (dir === 'down') down += 1
    else flat += 1

    if (!includeFlat && dir === 'flat') continue
    if (lines.length >= maxItems) continue

    const arrow = dir === 'up' ? '↑' : dir === 'down' ? '↓' : '→'
    const deltaPart = card.trendDelta ? `（${card.trendDelta}）` : ''
    lines.push(`[${arrow}] ${card.label}：${card.value}${deltaPart}`)
  }

  const headline = `${cards.length} 项指标概况：${up} 项上行，${down} 项下行，${flat} 项持平`
  const text = lines.length > 0 ? `${headline}\n${lines.join('\n')}` : headline

  return { headline, lines, text }
}

// --- Hub 数据卡四期：跨卡异常高亮摘要与新鲜度审计 (Round 3) ---

export interface HubAnomalyHighlightDigest {
  totalCards: number
  anomalyCount: number
  affectedCardIds: HubDataMetricCard['id'][]
  topHighlightIds: HubDataMetricCard['id'][]
  summaryText: string
}

/**
 * 综合卡片异常检测与优先级评分，生成跨卡片异常高亮摘要。
 */
export function buildHubAnomalyHighlightDigest(
  cards: readonly HubDataMetricCard[],
  options: { maxHighlights?: number; pinnedIds?: readonly string[] } = {},
): HubAnomalyHighlightDigest {
  const maxHighlights = Math.max(1, Math.floor(options.maxHighlights ?? 3))
  const anomalyReport = detectHubCardAnomalies(cards)
  const priorityScores = scoreHubCardPriority(cards, { pinnedIds: options.pinnedIds })

  const affectedSet = new Set(anomalyReport.affectedCardIds)
  const topHighlightIds = priorityScores
    .filter((s) => affectedSet.has(s.cardId) || s.tier === 'critical')
    .slice(0, maxHighlights)
    .map((s) => s.cardId)

  const summaryText =
    anomalyReport.anomalies.length === 0
      ? `全部 ${cards.length} 项指标运行正常`
      : `发现 ${anomalyReport.anomalies.length} 处异常（涉及 ${anomalyReport.affectedCardIds.length} 张卡片）`

  return {
    totalCards: cards.length,
    anomalyCount: anomalyReport.anomalies.length,
    affectedCardIds: anomalyReport.affectedCardIds,
    topHighlightIds,
    summaryText,
  }
}

export interface HubCardFreshnessAuditItem {
  cardId: HubDataMetricCard['id']
  level: HubDataFreshnessLevel
  ageMinutes: number | null
  needsRefresh: boolean
}

export interface HubCardFreshnessAuditReport {
  totalCards: number
  freshCount: number
  agingCount: number
  staleCount: number
  staleCardIds: HubDataMetricCard['id'][]
  overallLevel: HubDataFreshnessLevel
  items: HubCardFreshnessAuditItem[]
}

/**
 * 审计每张卡片的同步新鲜度与陈旧状态，汇总需要刷新的卡片列表。
 */
export function auditHubCardFreshnessAndStaleness(
  cards: readonly HubDataMetricCard[],
  options: {
    lastSyncedAtByCardId?: Record<string, number | null | undefined>
    nowMs?: number
  } = {},
): HubCardFreshnessAuditReport {
  const nowMs = options.nowMs ?? Date.now()
  const syncMap = options.lastSyncedAtByCardId ?? {}

  let freshCount = 0
  let agingCount = 0
  let staleCount = 0
  const staleCardIds: HubDataMetricCard['id'][] = []

  const items: HubCardFreshnessAuditItem[] = cards.map((card) => {
    const freshness = evaluateHubDataFreshness(syncMap[card.id], nowMs)
    if (freshness.level === 'fresh') freshCount += 1
    else if (freshness.level === 'aging') agingCount += 1
    else {
      staleCount += 1
      staleCardIds.push(card.id)
    }
    return {
      cardId: card.id,
      level: freshness.level,
      ageMinutes: freshness.ageMinutes,
      needsRefresh: freshness.needsRefresh,
    }
  })

  const overallLevel: HubDataFreshnessLevel =
    staleCount > 0 ? 'stale' : agingCount > 0 ? 'aging' : 'fresh'

  return {
    totalCards: cards.length,
    freshCount,
    agingCount,
    staleCount,
    staleCardIds,
    overallLevel,
    items,
  }
}

export type HubCardVolatilityTier = 'steady' | 'moderate' | 'volatile'

export interface HubCardVolatilityMetric {
  cardId: HubDataMetricCard['id']
  min: number
  max: number
  range: number
  mean: number
  stdDev: number
  volatilityTier: HubCardVolatilityTier
}

/**
 * 计算每张卡片历史序列的波动率指标（极差、均值、标准差与稳定性分级）。
 */
export function computeHubCardVolatilityMetrics(
  cards: readonly HubDataMetricCard[],
): HubCardVolatilityMetric[] {
  return cards.map((card) => {
    const pts = (card.sparkline ?? []).filter((n) => Number.isFinite(n))
    if (pts.length === 0) {
      return {
        cardId: card.id,
        min: 0,
        max: 0,
        range: 0,
        mean: 0,
        stdDev: 0,
        volatilityTier: 'steady',
      }
    }
    const min = Math.min(...pts)
    const max = Math.max(...pts)
    const range = Number((max - min).toFixed(2))
    const sum = pts.reduce((acc, v) => acc + v, 0)
    const mean = Number((sum / pts.length).toFixed(2))
    const variance = pts.reduce((acc, v) => acc + (v - mean) ** 2, 0) / pts.length
    const stdDev = Number(Math.sqrt(variance).toFixed(2))
    const cv = mean > 0 ? stdDev / mean : stdDev > 0 ? 1 : 0
    const volatilityTier: HubCardVolatilityTier =
      cv >= 0.35 ? 'volatile' : cv >= 0.12 ? 'moderate' : 'steady'

    return {
      cardId: card.id,
      min,
      max,
      range,
      mean,
      stdDev,
      volatilityTier,
    }
  })
}

export interface HubCardRefreshPlanItem {
  cardId: HubDataMetricCard['id']
  action: 'immediate' | 'scheduled' | 'skip'
  priorityScore: number
  reason: string
}

export interface HubCardRefreshPlan {
  immediateIds: HubDataMetricCard['id'][]
  scheduledIds: HubDataMetricCard['id'][]
  skipIds: HubDataMetricCard['id'][]
  items: HubCardRefreshPlanItem[]
  summaryText: string
}

/**
 * 结合新鲜度审计与卡片优先级，生成分批刷新计划。
 */
export function buildHubCardRefreshPlan(
  cards: readonly HubDataMetricCard[],
  options: {
    lastSyncedAtByCardId?: Record<string, number | null | undefined>
    pinnedIds?: readonly string[]
    nowMs?: number
  } = {},
): HubCardRefreshPlan {
  const audit = auditHubCardFreshnessAndStaleness(cards, {
    lastSyncedAtByCardId: options.lastSyncedAtByCardId,
    nowMs: options.nowMs,
  })
  const priorities = scoreHubCardPriority(cards, { pinnedIds: options.pinnedIds })
  const priorityMap = new Map(priorities.map((p) => [p.cardId, p.score]))
  const auditMap = new Map(audit.items.map((a) => [a.cardId, a]))

  const items: HubCardRefreshPlanItem[] = cards.map((card) => {
    const fresh = auditMap.get(card.id)
    const score = priorityMap.get(card.id) ?? 0
    if (fresh?.level === 'stale' || (fresh?.level === 'aging' && score >= 40)) {
      return {
        cardId: card.id,
        action: 'immediate',
        priorityScore: score,
        reason: fresh.level === 'stale' ? '数据已陈旧' : '高优卡片即将过期',
      }
    }
    if (fresh?.level === 'aging') {
      return {
        cardId: card.id,
        action: 'scheduled',
        priorityScore: score,
        reason: '建议随下轮轮询刷新',
      }
    }
    return {
      cardId: card.id,
      action: 'skip',
      priorityScore: score,
      reason: '当前数据新鲜',
    }
  })

  items.sort((a, b) => b.priorityScore - a.priorityScore)

  const immediateIds = items.filter((i) => i.action === 'immediate').map((i) => i.cardId)
  const scheduledIds = items.filter((i) => i.action === 'scheduled').map((i) => i.cardId)
  const skipIds = items.filter((i) => i.action === 'skip').map((i) => i.cardId)

  const summaryText =
    immediateIds.length > 0
      ? `需立即刷新 ${immediateIds.length} 项，计划刷新 ${scheduledIds.length} 项`
      : scheduledIds.length > 0
        ? `无需立即刷新，计划刷新 ${scheduledIds.length} 项`
        : '全部卡片数据新鲜，无需刷新'

  return {
    immediateIds,
    scheduledIds,
    skipIds,
    items,
    summaryText,
  }
}




// --- Consolidated from hub-components-v6.ts ---

export type HubFreshnessLevel = 'fresh' | 'aging' | 'stale' | 'empty'

export interface HubFreshnessResult {
  status: Exclude<HubFreshnessLevel, 'empty'>
  posts: HubFreshnessLevel
  guestbook: HubFreshnessLevel
  devices: HubFreshnessLevel
  staleCount: number
  label: string
}

export function evaluateHubFreshness(
  input: HubDataSnapshotInput = {},
  nowMs = input.nowMs ?? Date.now(),
  thresholds: { freshDays?: number; staleDays?: number } = {},
): HubFreshnessResult {
  const freshMs = (thresholds.freshDays ?? 7) * 86_400_000
  const staleMs = (thresholds.staleDays ?? 30) * 86_400_000

  const classifyAge = (timestamps: readonly number[]): HubFreshnessLevel => {
    const valid = timestamps.filter((t) => Number.isFinite(t))
    if (valid.length === 0) return 'empty'
    const latest = Math.max(...valid)
    const age = Math.max(0, nowMs - latest)
    if (age <= freshMs) return 'fresh'
    if (age <= staleMs) return 'aging'
    return 'stale'
  }

  const posts = classifyAge((input.posts ?? []).map((p) => p.created_at))
  const guestbook = classifyAge((input.guestbook ?? []).map((g) => g.created_at))

  const devicesList = input.devices ?? []
  const devices: HubFreshnessLevel =
    devicesList.length === 0
      ? 'empty'
      : devicesList.some((d) => d.online)
        ? 'fresh'
        : 'stale'

  const levels = [posts, guestbook, devices]
  const staleCount = levels.filter((l) => l === 'stale').length
  const agingCount = levels.filter((l) => l === 'aging').length

  let status: HubFreshnessResult['status'] = 'fresh'
  let label = '数据新鲜'
  if (staleCount > 0) {
    status = 'stale'
    label = `${staleCount} 项较陈旧`
  } else if (agingCount > 0) {
    status = 'aging'
    label = `${agingCount} 项待更新`
  }

  return {
    status,
    posts,
    guestbook,
    devices,
    staleCount,
    label,
  }
}

export interface HubQuickActionBadges {
  pendingWishes: number
  offlineDevices: number
  recentGuestbook7d: number
  totalActionable: number
  byCardId: Partial<Record<HubDataMetricCard['id'], number>>
}

export function computeHubQuickActionBadges(
  report: HubDataSummaryReport,
): HubQuickActionBadges {
  const pendingWishes = Math.max(0, report.wishTotal - report.wishDone)
  const offlineDevices = Math.max(0, report.totalDeviceCount - report.onlineDeviceCount)
  const recentGuestbook7d = Math.max(0, report.recentGuestbook7d)
  const totalActionable = pendingWishes + offlineDevices

  const byCardId: Partial<Record<HubDataMetricCard['id'], number>> = {}
  if (pendingWishes > 0) byCardId.couple = pendingWishes
  if (offlineDevices > 0) byCardId.devices = offlineDevices
  if (recentGuestbook7d > 0) byCardId.guestbook = recentGuestbook7d

  return {
    pendingWishes,
    offlineDevices,
    recentGuestbook7d,
    totalActionable,
    byCardId,
  }
}

export interface AccessibleCardSummaryOptions {
  isPinned?: boolean
  actionCount?: number
  freshnessLabel?: string
}

export function formatAccessibleCardSummary(
  card: Pick<HubDataMetricCard, 'label' | 'value' | 'subtext'>,
  options: AccessibleCardSummaryOptions = {},
): string {
  const parts: string[] = [`${card.label}：${card.value}`]
  if (card.subtext?.trim()) {
    parts.push(card.subtext.trim())
  }
  if (options.isPinned) {
    parts.push('已置顶')
  }
  if (typeof options.actionCount === 'number' && options.actionCount > 0) {
    parts.push(`有 ${options.actionCount} 项待处理`)
  }
  if (options.freshnessLabel?.trim()) {
    parts.push(options.freshnessLabel.trim())
  }
  return parts.join('，')
}
