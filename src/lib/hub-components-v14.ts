import type { HubDataSummaryReport } from './hubDataCards.ts'
import type { HubFreshnessResult } from './hub-components-v6.ts'
import type { HubLayoutPresetInput } from './hub-components-v9.ts'
import type { HubQuickActionV11 } from './hub-components-v11.ts'
import {
  buildHubComponentViewV13,
  pinAndSortHubActionsV13,
  resolveHubColumnDensityV13,
  type HubComponentOptionsV13,
  type HubComponentViewV13,
} from './hub-components-v13.ts'

export type HubBreakpointV14 = 'mobile' | 'tablet' | 'desktop'

export type HubReadinessStatusV14 = 'ready' | 'degraded' | 'empty'

export interface HubComponentOptionsV14 extends HubComponentOptionsV13 {
  maxVisibleActions?: number
}

export interface HubVisibilityV14 {
  breakpoint: HubBreakpointV14
  maxVisibleActions: number
  visibleActions: HubQuickActionV11[]
  hiddenActionCount: number
  showSecondaryDetails: boolean
}

export interface HubReadinessSummaryV14 {
  status: HubReadinessStatusV14
  hasActions: boolean
  hasPinnedActions: boolean
  highPriorityCount: number
  needsAttention: boolean
  reason: string
}

export interface HubComponentViewV14 extends HubComponentViewV13 {
  visibility: HubVisibilityV14
  readiness: HubReadinessSummaryV14
}

export { pinAndSortHubActionsV13, resolveHubColumnDensityV13 }

const DEFAULT_MAX_ACTIONS: Record<HubBreakpointV14, number> = {
  mobile: 2,
  tablet: 4,
  desktop: 6,
}

export function resolveHubBreakpointV14(viewportWidth = 1280): HubBreakpointV14 {
  const safeWidth = Number.isFinite(viewportWidth) ? Math.max(0, viewportWidth) : 1280
  if (safeWidth < 640) return 'mobile'
  if (safeWidth < 1024) return 'tablet'
  return 'desktop'
}

export function resolveHubVisibilityV14(
  orderedActions: readonly HubQuickActionV11[],
  viewportWidth = 1280,
  maxActionsOverride?: number,
): HubVisibilityV14 {
  const breakpoint = resolveHubBreakpointV14(viewportWidth)
  const rawLimit =
    maxActionsOverride !== undefined && Number.isFinite(maxActionsOverride)
      ? Math.max(0, Math.floor(maxActionsOverride))
      : DEFAULT_MAX_ACTIONS[breakpoint]

  const visibleActions = orderedActions.slice(0, rawLimit)
  const hiddenActionCount = Math.max(0, orderedActions.length - visibleActions.length)

  return {
    breakpoint,
    maxVisibleActions: rawLimit,
    visibleActions,
    hiddenActionCount,
    showSecondaryDetails: breakpoint !== 'mobile',
  }
}

export function summarizeHubReadinessV14(
  view: Pick<HubComponentViewV13, 'orderedActions' | 'pinnedCount' | 'digest'>,
): HubReadinessSummaryV14 {
  const hasActions = view.orderedActions.length > 0
  const hasPinnedActions = view.pinnedCount > 0
  const highPriorityCount = view.orderedActions.filter((a) => a.priority === 'high').length
  const needsAttention = highPriorityCount > 0

  if (!hasActions) {
    return {
      status: 'empty',
      hasActions: false,
      hasPinnedActions: false,
      highPriorityCount: 0,
      needsAttention: false,
      reason: '暂无可用快捷操作',
    }
  }

  if (needsAttention) {
    return {
      status: 'degraded',
      hasActions: true,
      hasPinnedActions,
      highPriorityCount,
      needsAttention: true,
      reason: `有 ${highPriorityCount} 项高优先级操作待处理（${view.digest.statusLabel}）`,
    }
  }

  return {
    status: 'ready',
    hasActions: true,
    hasPinnedActions,
    highPriorityCount: 0,
    needsAttention: false,
    reason: '组件状态正常',
  }
}

export function buildHubComponentViewV14(
  report: HubDataSummaryReport,
  freshness?: HubFreshnessResult,
  layoutInput?: HubLayoutPresetInput,
  options: HubComponentOptionsV14 = {},
): HubComponentViewV14 {
  const baseView = buildHubComponentViewV13(report, freshness, layoutInput, options)
  const visibility = resolveHubVisibilityV14(
    baseView.orderedActions,
    options.viewportWidth,
    options.maxVisibleActions,
  )
  const readiness = summarizeHubReadinessV14(baseView)

  return {
    ...baseView,
    visibility,
    readiness,
  }
}
