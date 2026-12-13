import type { HubDataSummaryReport } from './hubDataCards.ts'
import type { HubFreshnessResult } from './hub-components-v6.ts'
import type { HubLayoutPresetInput } from './hub-components-v9.ts'
import {
  computeHubHealthScore,
  type HubHealthScore,
  type HubHealthTier,
} from './hub-components-v10.ts'

export interface HubQuickActionV11 {
  id: string
  label: string
  route: string
  priority: 'high' | 'normal'
}

export interface HubComponentSnapshotV11 {
  health: HubHealthScore
  actions: HubQuickActionV11[]
  hasAlerts: boolean
}

export function buildHubQuickActionsV11(
  tier: HubHealthTier,
  options: { pendingTodos?: number; unreadGuestbook?: number } = {},
): HubQuickActionV11[] {
  const actions: HubQuickActionV11[] = []
  const pendingTodos = options.pendingTodos ?? 0
  const unreadGuestbook = options.unreadGuestbook ?? 0

  if (tier !== 'optimal') {
    actions.push({
      id: 'refresh-status',
      label: '刷新设备状态',
      route: '/tangwz',
      priority: 'high',
    })
  }

  if (pendingTodos > 0) {
    actions.push({
      id: 'open-todos',
      label: `处理待办 (${pendingTodos})`,
      route: '/todos',
      priority: 'high',
    })
  }

  if (unreadGuestbook > 0) {
    actions.push({
      id: 'open-guestbook',
      label: `查看留言 (${unreadGuestbook})`,
      route: '/guestbook',
      priority: 'normal',
    })
  }

  actions.push({
    id: 'open-love',
    label: '情侣空间',
    route: '/love',
    priority: 'normal',
  })

  return actions
}

export function buildHubComponentSnapshotV11(
  report: HubDataSummaryReport,
  freshness?: HubFreshnessResult,
  _layoutInput?: HubLayoutPresetInput,
  options: { pendingTodos?: number; unreadGuestbook?: number } = {},
): HubComponentSnapshotV11 {
  const health = computeHubHealthScore(report, freshness)
  const actions = buildHubQuickActionsV11(health.tier, options)
  return {
    health,
    actions,
    hasAlerts: health.tier !== 'optimal' || (options.pendingTodos ?? 0) > 0,
  }
}
