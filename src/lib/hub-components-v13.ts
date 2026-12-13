import type { HubDataSummaryReport } from './hubDataCards.ts'
import type { HubFreshnessResult } from './hub-components-v6.ts'
import type { HubLayoutPresetInput } from './hub-components-v9.ts'
import type { HubQuickActionV11 } from './hub-components-v11.ts'
import {
  buildHubComponentDigestV12,
  type HubComponentDigestV12,
} from './hub-components-v12.ts'

export type HubColumnDensityV13 = 'compact' | 'balanced' | 'spacious'

export interface HubLayoutDensityV13 {
  density: HubColumnDensityV13
  columns: 1 | 2 | 3
}

export interface HubComponentOptionsV13 {
  pendingTodos?: number
  unreadGuestbook?: number
  pinnedActionIds?: readonly string[]
  viewportWidth?: number
}

export interface HubComponentViewV13 {
  digest: HubComponentDigestV12
  orderedActions: HubQuickActionV11[]
  pinnedCount: number
  layout: HubLayoutDensityV13
}

const PRIORITY_RANK: Record<HubQuickActionV11['priority'], number> = {
  high: 0,
  normal: 1,
}

export function pinAndSortHubActionsV13(
  actions: readonly HubQuickActionV11[],
  pinnedActionIds: readonly string[] = [],
): { orderedActions: HubQuickActionV11[]; pinnedCount: number } {
  const pinOrder = new Map<string, number>()
  pinnedActionIds.forEach((id, index) => {
    if (!pinOrder.has(id)) pinOrder.set(id, index)
  })

  const pinned: HubQuickActionV11[] = []
  const unpinned: HubQuickActionV11[] = []

  for (const action of actions) {
    if (pinOrder.has(action.id)) {
      pinned.push(action)
    } else {
      unpinned.push(action)
    }
  }

  pinned.sort((a, b) => (pinOrder.get(a.id) ?? 0) - (pinOrder.get(b.id) ?? 0))
  unpinned.sort((a, b) => (PRIORITY_RANK[a.priority] ?? 99) - (PRIORITY_RANK[b.priority] ?? 99))

  return {
    orderedActions: [...pinned, ...unpinned],
    pinnedCount: pinned.length,
  }
}

export function resolveHubColumnDensityV13(
  actionCount: number,
  viewportWidth = 1280,
): HubLayoutDensityV13 {
  if (viewportWidth < 640) {
    return { density: 'compact', columns: 1 }
  }
  if (viewportWidth < 1024 || actionCount <= 2) {
    return { density: 'balanced', columns: 2 }
  }
  return { density: 'spacious', columns: 3 }
}

export function buildHubComponentViewV13(
  report: HubDataSummaryReport,
  freshness?: HubFreshnessResult,
  layoutInput?: HubLayoutPresetInput,
  options: HubComponentOptionsV13 = {},
): HubComponentViewV13 {
  const digest = buildHubComponentDigestV12(report, freshness, layoutInput, {
    pendingTodos: options.pendingTodos,
    unreadGuestbook: options.unreadGuestbook,
  })
  const { orderedActions, pinnedCount } = pinAndSortHubActionsV13(
    digest.snapshot.actions,
    options.pinnedActionIds,
  )
  const layout = resolveHubColumnDensityV13(orderedActions.length, options.viewportWidth)

  return {
    digest,
    orderedActions,
    pinnedCount,
    layout,
  }
}
