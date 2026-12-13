import type { HubDataSummaryReport } from './hubDataCards.ts'
import type { HubFreshnessResult } from './hub-components-v6.ts'
import type { HubLayoutPresetInput } from './hub-components-v9.ts'
import {
  buildHubComponentSnapshotV11,
  type HubComponentSnapshotV11,
  type HubQuickActionV11,
} from './hub-components-v11.ts'

export type HubStatusLabelV12 = '需要处理' | '有待办' | '运行正常'

export interface HubComponentDigestV12 {
  snapshot: HubComponentSnapshotV11
  highPriorityCount: number
  topAction: HubQuickActionV11 | null
  statusLabel: HubStatusLabelV12
  actionRoutes: string[]
}

export function filterHubActionsByPriorityV12(
  actions: readonly HubQuickActionV11[],
  priority: HubQuickActionV11['priority'],
): HubQuickActionV11[] {
  return actions.filter((action) => action.priority === priority)
}

export function buildHubComponentDigestV12(
  report: HubDataSummaryReport,
  freshness?: HubFreshnessResult,
  layoutInput?: HubLayoutPresetInput,
  options: { pendingTodos?: number; unreadGuestbook?: number } = {},
): HubComponentDigestV12 {
  const snapshot = buildHubComponentSnapshotV11(report, freshness, layoutInput, options)
  const highPriorityActions = filterHubActionsByPriorityV12(snapshot.actions, 'high')
  const topAction = highPriorityActions[0] ?? snapshot.actions[0] ?? null

  let statusLabel: HubStatusLabelV12 = '运行正常'
  if (snapshot.health.tier !== 'optimal') {
    statusLabel = '需要处理'
  } else if ((options.pendingTodos ?? 0) > 0) {
    statusLabel = '有待办'
  }

  const actionRoutes = Array.from(new Set(snapshot.actions.map((action) => action.route)))

  return {
    snapshot,
    highPriorityCount: highPriorityActions.length,
    topAction,
    statusLabel,
    actionRoutes,
  }
}
