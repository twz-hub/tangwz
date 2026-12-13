export type TimelineCategory = '全部' | '里程碑' | '功能' | '工程'
export type TimelineSortOrder = 'asc' | 'desc'
export type TimelineViewMode = 'timeline' | 'phases' | 'compare'

export interface TimelineMetric {
  label: string
  value: string
}

export interface TimelineMilestone {
  id: string
  date: string
  title: string
  category: Exclude<TimelineCategory, '全部'>
  summary: string
  highlights: string[]
  version?: string
  route?: string
  routeLabel?: string
  impactScore?: number
  metrics?: TimelineMetric[]
  relatedIds?: string[]
}

export interface TimelineFilterOptions {
  category?: TimelineCategory
  period?: string
  query?: string
  highlightTag?: string
  sortOrder?: TimelineSortOrder
  onlyMajor?: boolean
}

export interface TimelineStats {
  total: number
  span: string
  byCategory: Record<Exclude<TimelineCategory, '全部'>, number>
  majorCount?: number
  avgImpactScore?: number
  latestVersion?: string
}

export interface TimelineHighlightTagCount {
  tag: string
  count: number
}

export interface TimelinePhaseGroup {
  period: string
  label: string
  count: number
  items: TimelineMilestone[]
  categories: Record<Exclude<TimelineCategory, '全部'>, number>
}

export interface TimelineComparisonResult {
  earlier: TimelineMilestone
  later: TimelineMilestone
  monthDiff: number
  sameCategory: boolean
  sharedTags: string[]
  summaryText: string
}

export const DEFAULT_TIMELINE_MILESTONES: TimelineMilestone[] = [
  {
    id: 'origin',
    date: '2026-10',
    title: '小站启程',
    category: '里程碑',
    summary: '确立 Tangwz 与 Lixq 的双人共同主页与独立个人主页架构，上线深色液态玻璃视觉体系。',
    highlights: ['双人门户 / 与 /tangwz、/lixq', '昼夜动态视频背景'],
    version: 'v1.0',
    route: '/',
    routeLabel: '共同门户',
    impactScore: 98,
    metrics: [
      { label: '核心门户', value: '3 入口' },
      { label: '视觉体系', value: '液态玻璃' },
    ],
    relatedIds: ['edge-api', 'couple-space'],
  },
  {
    id: 'edge-api',
    date: '2026-10',
    title: '边缘接口与 D1 落库',
    category: '工程',
    summary: '零依赖 Cloudflare Worker + D1 投入使用，承担设备在线心跳、博客文章与口令鉴权。',
    highlights: ['PC / 手机在线状态', 'SHA-256 口令校验'],
    version: 'v1.2',
    route: '/blog',
    routeLabel: '博客仪表盘',
    impactScore: 92,
    metrics: [
      { label: '运行时依赖', value: '0 第三方' },
      { label: '心跳阈值', value: '3m / 10m' },
    ],
    relatedIds: ['origin', 'hardening'],
  },
  {
    id: 'couple-space',
    date: '2026-11',
    title: '情侣空间与私密清单',
    category: '功能',
    summary: '上线情侣空间、纪念日倒计时、心愿单与「想做的事」，双人口令各自归属、互不越权。',
    highlights: ['本地压缩照片直存', '双人字段级权限隔离'],
    version: 'v1.5',
    route: '/love',
    routeLabel: '情侣空间',
    impactScore: 95,
    metrics: [
      { label: '照片体积上限', value: '≤350 KB' },
      { label: '权限粒度', value: '双槽隔离' },
    ],
    relatedIds: ['origin', 'memories-trips'],
  },
  {
    id: 'nest-3d',
    date: '2026-11',
    title: '我们的小窝 3D 庭院',
    category: '功能',
    summary: '引入 Three.js 打造可交互小猫庭院，支持室内外穿梭、动作触发与桌面/移动端适配。',
    highlights: ['室内外平滑切换', '减少动态效果适配'],
    version: 'v1.8',
    route: '/nest',
    routeLabel: '我们的小窝',
    impactScore: 89,
    metrics: [
      { label: '场景空间', value: '室内 + 庭院' },
      { label: '无障碍适配', value: 'Reduced Motion' },
    ],
    relatedIds: ['couple-space', 'hardening'],
  },
  {
    id: 'memories-trips',
    date: '2026-12',
    title: '一起出发与年度回忆册',
    category: '功能',
    summary: '补齐旅行计划、行前清单与年度回忆册，支持导出独立单文件 HTML 离线长期留存。',
    highlights: ['独立 HTML 离线导出', '多尺寸排版自适应'],
    version: 'v2.1',
    route: '/memories',
    routeLabel: '年度回忆册',
    impactScore: 94,
    metrics: [
      { label: '归档格式', value: '单文件 HTML' },
      { label: '自适应画幅', value: '3 种尺寸' },
    ],
    relatedIds: ['couple-space', 'hardening'],
  },
  {
    id: 'hardening',
    date: '2026-12',
    title: '性能预算与自动化回归',
    category: '工程',
    summary: '建立 12 路由 gzip 闭包预算、D1 原子限频与端到端回归套件，持续打磨细节体验。',
    highlights: ['400+ 工程检查项', '零第三方追踪'],
    version: 'v2.4',
    route: '/about',
    routeLabel: '关于本站',
    impactScore: 96,
    metrics: [
      { label: '回归检查', value: '400+ 项' },
      { label: '闭包预算', value: '12 路由监控' },
    ],
    relatedIds: ['edge-api', 'memories-trips'],
  },
]

function parseYearMonth(dateStr: string): number {
  const m = /^(\d{4})-(\d{2})/.exec(dateStr.trim())
  if (!m) return 0
  return Number(m[1]) * 12 + Number(m[2])
}

function formatPeriodLabel(period: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(period.trim())
  if (!m) return period
  return `${m[1]} 年 ${Number(m[2])} 月`
}

export function getTimelinePeriods(milestones: readonly TimelineMilestone[]): string[] {
  const seen = new Set<string>()
  for (const item of milestones) {
    if (item.date) seen.add(item.date)
  }
  return ['全部', ...Array.from(seen).sort()]
}

export function filterMilestones(
  milestones: readonly TimelineMilestone[],
  options: TimelineFilterOptions = {},
): TimelineMilestone[] {
  const {
    category = '全部',
    period = '全部',
    query = '',
    highlightTag = '全部',
    sortOrder = 'asc',
    onlyMajor = false,
  } = options

  const normalizedQuery = query.trim().toLowerCase()
  const normalizedTag = highlightTag.trim()

  const filtered = milestones.filter((item) => {
    const matchCategory = category === '全部' || item.category === category
    const matchPeriod =
      !period || period === '全部' || item.date === period || item.date.startsWith(period)
    if (!matchCategory || !matchPeriod) return false

    if (onlyMajor) {
      const isMajor = item.category === '里程碑' || (item.impactScore ?? 0) >= 94
      if (!isMajor) return false
    }

    if (normalizedTag && normalizedTag !== '全部') {
      if (!item.highlights.some((tag) => tag === normalizedTag || tag.includes(normalizedTag))) {
        return false
      }
    }

    if (normalizedQuery) {
      const inTitle = item.title.toLowerCase().includes(normalizedQuery)
      const inSummary = item.summary.toLowerCase().includes(normalizedQuery)
      const inDate = item.date.toLowerCase().includes(normalizedQuery)
      const inVersion = (item.version ?? '').toLowerCase().includes(normalizedQuery)
      const inRouteLabel = (item.routeLabel ?? '').toLowerCase().includes(normalizedQuery)
      const inHighlights = item.highlights.some((h) => h.toLowerCase().includes(normalizedQuery))
      const inMetrics = (item.metrics ?? []).some(
        (m) =>
          m.label.toLowerCase().includes(normalizedQuery) ||
          m.value.toLowerCase().includes(normalizedQuery),
      )
      if (
        !inTitle &&
        !inSummary &&
        !inDate &&
        !inVersion &&
        !inRouteLabel &&
        !inHighlights &&
        !inMetrics
      ) {
        return false
      }
    }

    return true
  })

  if (sortOrder === 'desc') {
    return [...filtered].reverse()
  }

  return filtered
}

export function getTimelineStats(milestones: readonly TimelineMilestone[]): TimelineStats {
  const byCategory: Record<Exclude<TimelineCategory, '全部'>, number> = {
    里程碑: 0,
    功能: 0,
    工程: 0,
  }
  const dates: string[] = []
  let majorCount = 0
  let scoreSum = 0
  let scoreCount = 0
  let latestVersion = ''

  for (const item of milestones) {
    byCategory[item.category] = (byCategory[item.category] ?? 0) + 1
    if (item.date) dates.push(item.date)
    if (item.category === '里程碑' || (item.impactScore ?? 0) >= 94) {
      majorCount += 1
    }
    if (typeof item.impactScore === 'number') {
      scoreSum += item.impactScore
      scoreCount += 1
    }
    if (item.version) {
      latestVersion = item.version
    }
  }
  dates.sort()
  const span =
    dates.length === 0
      ? '暂无'
      : dates[0] === dates[dates.length - 1]
        ? dates[0]!
        : `${dates[0]} ~ ${dates[dates.length - 1]}`

  return {
    total: milestones.length,
    span,
    byCategory,
    majorCount,
    avgImpactScore: scoreCount > 0 ? Math.round(scoreSum / scoreCount) : 0,
    latestVersion: latestVersion || undefined,
  }
}

export function getAdjacentMilestoneId(
  milestones: readonly TimelineMilestone[],
  currentId: string,
  direction: 'prev' | 'next',
): string | null {
  if (milestones.length === 0) return null
  const idx = milestones.findIndex((item) => item.id === currentId)
  if (idx === -1) return milestones[0]!.id
  const nextIdx = direction === 'prev' ? idx - 1 : idx + 1
  if (nextIdx < 0 || nextIdx >= milestones.length) return null
  return milestones[nextIdx]!.id
}

export function extractTimelineHighlightTags(
  milestones: readonly TimelineMilestone[],
): TimelineHighlightTagCount[] {
  const counts = new Map<string, number>()
  for (const item of milestones) {
    for (const rawTag of item.highlights) {
      const tag = rawTag.trim()
      if (!tag) continue
      counts.set(tag, (counts.get(tag) ?? 0) + 1)
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-CN'))
}

export function buildTimelinePhaseGroups(
  milestones: readonly TimelineMilestone[],
  sortOrder: TimelineSortOrder = 'asc',
): TimelinePhaseGroup[] {
  const map = new Map<string, TimelineMilestone[]>()
  for (const item of milestones) {
    const period = item.date ? item.date.slice(0, 7) : '未定'
    const list = map.get(period)
    if (list) {
      list.push(item)
    } else {
      map.set(period, [item])
    }
  }

  const periods = Array.from(map.keys()).sort((a, b) =>
    sortOrder === 'desc' ? b.localeCompare(a) : a.localeCompare(b),
  )

  return periods.map((period) => {
    const rawItems = map.get(period) ?? []
    const items = sortOrder === 'desc' ? [...rawItems].reverse() : [...rawItems]
    const categories: Record<Exclude<TimelineCategory, '全部'>, number> = {
      里程碑: 0,
      功能: 0,
      工程: 0,
    }
    for (const m of items) {
      categories[m.category] = (categories[m.category] ?? 0) + 1
    }
    return {
      period,
      label: formatPeriodLabel(period),
      count: items.length,
      items,
      categories,
    }
  })
}

export function compareTimelineMilestones(
  a: TimelineMilestone,
  b: TimelineMilestone,
): TimelineComparisonResult {
  const ymA = parseYearMonth(a.date)
  const ymB = parseYearMonth(b.date)
  const isAEarlier = ymA <= ymB
  const earlier = isAEarlier ? a : b
  const later = isAEarlier ? b : a
  const monthDiff = Math.max(0, Math.abs(ymB - ymA))
  const sameCategory = a.category === b.category

  const setA = new Set(a.highlights)
  const sharedTags = b.highlights.filter((tag) => setA.has(tag))

  const versionPart =
    earlier.version && later.version && earlier.version !== later.version
      ? `版本由 ${earlier.version} 演进至 ${later.version}`
      : '同阶段持续迭代'
  const spanPart = monthDiff === 0 ? '处于同一月份阶段' : `跨越 ${monthDiff} 个月`
  const catPart = sameCategory
    ? `均聚焦于「${earlier.category}」维度`
    : `从「${earlier.category}」延伸至「${later.category}」`

  const summaryText = `从「${earlier.title}」到「${later.title}」：${spanPart}，${versionPart}，${catPart}。`

  return {
    earlier,
    later,
    monthDiff,
    sameCategory,
    sharedTags,
    summaryText,
  }
}

export function formatTimelineMarkdown(
  milestones: readonly TimelineMilestone[],
  stats?: TimelineStats,
): string {
  const computedStats = stats ?? getTimelineStats(milestones)
  const lines: string[] = [
    '# 站点演进时间线报告',
    '',
    `- **统计跨度**：${computedStats.span}`,
    `- **收录节点**：共 ${computedStats.total} 项（里程碑 ${computedStats.byCategory.里程碑} · 功能 ${computedStats.byCategory.功能} · 工程 ${computedStats.byCategory.工程}）`,
    '',
  ]

  for (const item of milestones) {
    const ver = item.version ? ` \`${item.version}\`` : ''
    lines.push(`## [${item.date}] ${item.title}${ver} (${item.category})`)
    lines.push('')
    lines.push(item.summary)
    if (item.highlights.length > 0) {
      lines.push(`- **核心亮点**：${item.highlights.join(' · ')}`)
    }
    if (item.metrics && item.metrics.length > 0) {
      lines.push(
        `- **关键指标**：${item.metrics.map((m) => `${m.label}: ${m.value}`).join(' | ')}`,
      )
    }
    if (item.route) {
      lines.push(`- **关联入口**：${item.routeLabel ?? item.route} (\`${item.route}\`)`)
    }
    lines.push('')
  }

  return lines.join('\n').trimEnd()
}
