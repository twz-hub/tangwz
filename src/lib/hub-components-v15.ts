import type { HubDataSummaryReport } from './hubDataCards.ts'
import type { HubFreshnessResult } from './hub-components-v6.ts'
import type { HubLayoutPresetInput } from './hub-components-v9.ts'
import type { HubQuickActionV11 } from './hub-components-v11.ts'
import {
  buildHubComponentViewV14,
  pinAndSortHubActionsV13,
  resolveHubBreakpointV14,
  resolveHubColumnDensityV13,
  resolveHubVisibilityV14,
  summarizeHubReadinessV14,
  type HubBreakpointV14,
  type HubComponentOptionsV14,
  type HubComponentViewV14,
  type HubReadinessStatusV14,
} from './hub-components-v14.ts'

export type HubBannerToneV15 = 'neutral' | 'warning' | 'muted'

export interface HubActionGroupingV15 {
  pinnedVisible: HubQuickActionV11[]
  unpinnedVisible: HubQuickActionV11[]
  hiddenActions: HubQuickActionV11[]
  hasOverflow: boolean
  overflowLabel: string
}

export interface HubDiagnosticV15 {
  status: HubReadinessStatusV14
  breakpoint: HubBreakpointV14
  density: HubComponentViewV14['layout']['density']
  columns: number
  visibleRatio: number
  bannerTone: HubBannerToneV15
  bannerMessage: string
}

export interface HubComponentViewV15 extends HubComponentViewV14 {
  grouping: HubActionGroupingV15
  diagnostic: HubDiagnosticV15
}

export {
  pinAndSortHubActionsV13,
  resolveHubBreakpointV14,
  resolveHubColumnDensityV13,
  resolveHubVisibilityV14,
  summarizeHubReadinessV14,
}

export function groupHubActionsV15(
  orderedActions: readonly HubQuickActionV11[],
  visibleActions: readonly HubQuickActionV11[],
  pinnedCount: number,
): HubActionGroupingV15 {
  const safePinned = Math.max(0, Math.min(pinnedCount, visibleActions.length))
  const pinnedVisible = visibleActions.slice(0, safePinned)
  const unpinnedVisible = visibleActions.slice(safePinned)
  const hiddenActions = orderedActions.slice(visibleActions.length)
  const hasOverflow = hiddenActions.length > 0

  return {
    pinnedVisible,
    unpinnedVisible,
    hiddenActions,
    hasOverflow,
    overflowLabel: hasOverflow ? `还有 ${hiddenActions.length} 项` : '',
  }
}

export function buildHubDiagnosticV15(
  view: Pick<HubComponentViewV14, 'orderedActions' | 'visibility' | 'readiness' | 'layout'>,
): HubDiagnosticV15 {
  const total = view.orderedActions.length
  const visible = view.visibility.visibleActions.length
  const visibleRatio = total > 0 ? Number((visible / total).toFixed(2)) : 1

  const status = view.readiness.status
  const bannerTone: HubBannerToneV15 =
    status === 'degraded' ? 'warning' : status === 'empty' ? 'muted' : 'neutral'

  const bannerMessage =
    status === 'degraded'
      ? `有 ${view.readiness.highPriorityCount} 项高优先级操作待处理`
      : status === 'empty'
        ? '当前暂无快捷操作'
        : '所有快捷操作状态正常'

  return {
    status,
    breakpoint: view.visibility.breakpoint,
    density: view.layout.density,
    columns: view.layout.columns,
    visibleRatio,
    bannerTone,
    bannerMessage,
  }
}

export function buildHubComponentViewV15(
  report: HubDataSummaryReport,
  freshness?: HubFreshnessResult,
  layoutPreset?: HubLayoutPresetInput,
  options: HubComponentOptionsV14 = {},
): HubComponentViewV15 {
  const v14View = buildHubComponentViewV14(report, freshness, layoutPreset, options)
  const grouping = groupHubActionsV15(
    v14View.orderedActions,
    v14View.visibility.visibleActions,
    v14View.pinnedCount,
  )
  const diagnostic = buildHubDiagnosticV15(v14View)

  return {
    ...v14View,
    grouping,
    diagnostic,
  }
}
