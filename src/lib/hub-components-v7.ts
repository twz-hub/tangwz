import type {
  HubDataMetricCard,
  HubDataSummaryReport,
} from './hubDataCards.ts'
import type {
  HubDensityPreset,
  HubFreshnessResult,
} from './hub-components-v6.ts'

export type HubAdaptiveDensityInput = HubDensityPreset | 'auto'

export function resolveAdaptiveHubDensity(
  viewportWidth: number,
  cardCount: number,
  userPreference: HubAdaptiveDensityInput = 'auto',
): HubDensityPreset {
  if (userPreference !== 'auto') {
    return userPreference
  }
  const width = Number.isFinite(viewportWidth) ? Math.max(0, viewportWidth) : 1280
  const count = Number.isFinite(cardCount) ? Math.max(0, cardCount) : 0
  if (width < 640) return 'compact'
  if (width < 1024 || count >= 6) return 'cozy'
  return 'comfortable'
}

export type HubDigestStatus = 'thriving' | 'steady' | 'needs-attention'

export interface HubCrossCardDigest {
  healthScore: number
  status: HubDigestStatus
  headline: string
  highlights: string[]
  recommendedRoute: string
}

export function buildHubCrossCardDigest(
  report: HubDataSummaryReport,
  freshness?: HubFreshnessResult,
): HubCrossCardDigest {
  const deviceScore =
    report.totalDeviceCount > 0
      ? Math.round((report.onlineDeviceCount / report.totalDeviceCount) * 35)
      : 20
  const wishScore =
    report.wishTotal > 0 ? Math.round((report.wishCompletionPct / 100) * 25) : 15
  const contentScore =
    (report.postCount > 0 ? 15 : 5) + (report.recentGuestbook7d > 0 ? 15 : 5)
  const freshnessPenalty = freshness ? Math.min(20, freshness.staleCount * 10) : 0

  const healthScore = Math.max(
    0,
    Math.min(100, deviceScore + wishScore + contentScore + 10 - freshnessPenalty),
  )

  let status: HubDigestStatus = 'steady'
  let headline = '站点运行平稳'
  if (healthScore >= 80) {
    status = 'thriving'
    headline = '小站活力充沛'
  } else if (healthScore < 55 || (freshness?.staleCount ?? 0) >= 2) {
    status = 'needs-attention'
    headline = '有待关注事项'
  }

  const highlights: string[] = [
    `相伴 ${report.daysTogether} 天`,
    report.totalDeviceCount > 0
      ? `设备在线 ${report.onlineDeviceCount}/${report.totalDeviceCount}`
      : '设备状态待机',
  ]
  if (report.recentGuestbook7d > 0) {
    highlights.push(`近 7 天留言 +${report.recentGuestbook7d}`)
  }
  if (report.wishTotal > 0) {
    highlights.push(`心愿达成 ${report.wishCompletionPct}%`)
  }

  const pendingWishes = Math.max(0, report.wishTotal - report.wishDone)
  const offlineDevices = Math.max(0, report.totalDeviceCount - report.onlineDeviceCount)
  let recommendedRoute = '/blog'
  if (offlineDevices > 0) {
    recommendedRoute = '/tangwz'
  } else if (pendingWishes > 0) {
    recommendedRoute = '/love'
  } else if (report.recentGuestbook7d > 0) {
    recommendedRoute = '/guestbook'
  }

  return {
    healthScore,
    status,
    headline,
    highlights,
    recommendedRoute,
  }
}

export interface HubInteractiveActionBadge {
  cardId: HubDataMetricCard['id']
  label: string
  count: number
  to: string
  tone: HubDataMetricCard['tone']
  ariaLabel: string
}

export function buildInteractiveQuickActionBadges(
  report: HubDataSummaryReport,
  cards: readonly HubDataMetricCard[] = report.cards,
): HubInteractiveActionBadge[] {
  const cardMap = new Map(cards.map((c) => [c.id, c]))
  const badges: HubInteractiveActionBadge[] = []

  const offlineDevices = Math.max(0, report.totalDeviceCount - report.onlineDeviceCount)
  if (offlineDevices > 0) {
    const card = cardMap.get('devices')
    badges.push({
      cardId: 'devices',
      label: `${offlineDevices} 台离线`,
      count: offlineDevices,
      to: card?.to ?? '/tangwz',
      tone: card?.tone ?? 'emerald',
      ariaLabel: `查看设备状态：${offlineDevices} 台设备离线`,
    })
  }

  const pendingWishes = Math.max(0, report.wishTotal - report.wishDone)
  if (pendingWishes > 0) {
    const card = cardMap.get('couple')
    badges.push({
      cardId: 'couple',
      label: `${pendingWishes} 项心愿待完成`,
      count: pendingWishes,
      to: card?.to ?? '/love',
      tone: card?.tone ?? 'amber',
      ariaLabel: `前往情侣空间：${pendingWishes} 项心愿待完成`,
    })
  }

  if (report.recentGuestbook7d > 0) {
    const card = cardMap.get('guestbook')
    badges.push({
      cardId: 'guestbook',
      label: `近7天 +${report.recentGuestbook7d} 留言`,
      count: report.recentGuestbook7d,
      to: card?.to ?? '/guestbook',
      tone: card?.tone ?? 'emerald',
      ariaLabel: `查看留言板：近 7 天新增 ${report.recentGuestbook7d} 条`,
    })
  }

  return badges.sort((a, b) => b.count - a.count)
}
