import type {
  HubCardCategory,
  HubDataMetricCard,
  HubDataSnapshotInput,
  HubDataSummaryReport,
} from './hubDataCards.ts'

export type HubDensityPreset = 'comfortable' | 'cozy' | 'compact'

export interface HubDensityOrderOptions {
  category?: HubCardCategory
  density?: HubDensityPreset
  pinnedIds?: readonly string[]
  customOrder?: readonly HubDataMetricCard['id'][]
}

export interface HubDensityOrderResult {
  cards: HubDataMetricCard[]
  density: HubDensityPreset
  pinnedCount: number
  gridClass: string
}

export function applyHubCardDensityAndPinOrder(
  cards: readonly HubDataMetricCard[],
  options: HubDensityOrderOptions = {},
): HubDensityOrderResult {
  const category = options.category ?? 'all'
  const density: HubDensityPreset = options.density ?? 'comfortable'
  const pinnedIds = options.pinnedIds ?? []
  const pinnedSet = new Set(pinnedIds)
  const orderMap = new Map<string, number>(
    (options.customOrder ?? []).map((id, idx) => [id, idx]),
  )

  const filtered =
    category === 'all' ? [...cards] : cards.filter((card) => card.category === category)

  const sorted = filtered.sort((a, b) => {
    const aPin = pinnedSet.has(a.id) ? 1 : 0
    const bPin = pinnedSet.has(b.id) ? 1 : 0
    if (aPin !== bPin) return bPin - aPin
    if (aPin === 1 && bPin === 1) {
      return pinnedIds.indexOf(a.id) - pinnedIds.indexOf(b.id)
    }
    const aOrd = orderMap.has(a.id) ? (orderMap.get(a.id) ?? 99) : 99
    const bOrd = orderMap.has(b.id) ? (orderMap.get(b.id) ?? 99) : 99
    return aOrd - bOrd
  })

  const pinnedCount = sorted.filter((c) => pinnedSet.has(c.id)).length
  const gridClass = density === 'compact' ? 'is-compact' : `is-${density}`

  return {
    cards: sorted,
    density,
    pinnedCount,
    gridClass,
  }
}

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
