import type { HubDataSummaryReport } from './hubDataCards.ts'
import type { HubFreshnessResult } from './hub-components-v6.ts'
import type { HubLayoutPresetInput } from './hub-components-v9.ts'
import type { HubBreakpointV14 } from './hub-components-v14.ts'
import {
  aggregateHubProfileBadgesV16,
  buildHubComponentViewV16,
  buildHubDiagnosticV15,
  computeHubResponsiveGridV16,
  groupHubActionsV15,
  pinAndSortHubActionsV13,
  resolveHubBreakpointV14,
  resolveHubColumnDensityV13,
  resolveHubVisibilityV14,
  summarizeHubReadinessV14,
  validateHubLayoutPresetV16,
  type HubComponentOptionsV16,
  type HubComponentViewV16,
} from './hub-components-v16.ts'

export type HubLayoutDensityV17 = 'compact' | 'comfortable' | 'spacious'
export type HubWidgetHealthStatusV17 = 'healthy' | 'stale' | 'error'
export type HubWidgetOverallToneV17 = 'healthy' | 'warning' | 'critical'

export interface HubDensityPresetV17 {
  breakpoint: HubBreakpointV14
  density: HubLayoutDensityV17
  gapPx: number
  cardPaddingPx: number
  maxContentWidthPx: number
}

export interface HubWidgetHealthInputV17 {
  id: string
  label?: string
  staleSeconds?: number
  errorCount?: number
  degraded?: boolean
}

export interface HubWidgetHealthItemV17 {
  id: string
  label: string
  status: HubWidgetHealthStatusV17
  badge: string
}

export interface HubWidgetHealthSummaryV17 {
  total: number
  healthyCount: number
  staleCount: number
  errorCount: number
  overallTone: HubWidgetOverallToneV17
  items: HubWidgetHealthItemV17[]
  badges: string[]
}

export interface HubQuickDockActionV17 {
  id: string
  label: string
  priority?: number
  pinned?: boolean
  enabled?: boolean
}

export interface HubQuickDockResultV17 {
  docked: HubQuickDockActionV17[]
  overflow: HubQuickDockActionV17[]
  totalEnabled: number
}

export interface HubSnapshotV17 {
  columns: number
  density: HubLayoutDensityV17
  onlineCount: number
  pendingTotal: number
  visibleActionIds: readonly string[]
}

export interface HubSnapshotDiffV17 {
  changed: boolean
  changedFields: string[]
  addedActionIds: string[]
  removedActionIds: string[]
}

export interface HubComponentOptionsV17 extends HubComponentOptionsV16 {
  preferredDensity?: HubLayoutDensityV17
  widgets?: readonly HubWidgetHealthInputV17[]
  staleThresholdSeconds?: number
  dockActions?: readonly HubQuickDockActionV17[]
  maxDockItems?: number
  previousSnapshot?: HubSnapshotV17
}

export interface HubComponentViewV17 extends HubComponentViewV16 {
  densityPreset: HubDensityPresetV17
  widgetHealth: HubWidgetHealthSummaryV17
  quickDock: HubQuickDockResultV17
  snapshot: HubSnapshotV17
  snapshotDiff?: HubSnapshotDiffV17
}

export {
  aggregateHubProfileBadgesV16,
  buildHubComponentViewV16,
  buildHubDiagnosticV15,
  computeHubResponsiveGridV16,
  groupHubActionsV15,
  pinAndSortHubActionsV13,
  resolveHubBreakpointV14,
  resolveHubColumnDensityV13,
  resolveHubVisibilityV14,
  summarizeHubReadinessV14,
  validateHubLayoutPresetV16,
}

export function resolveHubDensityPresetV17(
  viewportWidth: number,
  preferredDensity?: HubLayoutDensityV17,
): HubDensityPresetV17 {
  const breakpoint = resolveHubBreakpointV14(viewportWidth)
  let density: HubLayoutDensityV17 =
    preferredDensity ??
    (breakpoint === 'mobile'
      ? 'compact'
      : breakpoint === 'tablet'
        ? 'comfortable'
        : 'spacious')

  if (breakpoint === 'mobile' && density === 'spacious') {
    density = 'comfortable'
  }

  const gapPx = density === 'compact' ? 12 : density === 'comfortable' ? 20 : 28
  const cardPaddingPx = density === 'compact' ? 16 : density === 'comfortable' ? 24 : 30
  const maxContentWidthPx =
    breakpoint === 'mobile' ? 480 : breakpoint === 'tablet' ? 840 : 1120

  return {
    breakpoint,
    density,
    gapPx,
    cardPaddingPx,
    maxContentWidthPx,
  }
}

export function evaluateHubWidgetHealthV17(
  widgets: readonly HubWidgetHealthInputV17[] = [],
  staleThresholdSeconds = 300,
): HubWidgetHealthSummaryV17 {
  const threshold = Math.max(1, Math.floor(staleThresholdSeconds))
  const items: HubWidgetHealthItemV17[] = []
  const badges: string[] = []
  let healthyCount = 0
  let staleCount = 0
  let errorCount = 0

  for (const widget of widgets) {
    const label = widget.label?.trim() || widget.id
    const errors = Math.max(0, Math.floor(widget.errorCount ?? 0))
    const staleSeconds = Math.max(0, Math.floor(widget.staleSeconds ?? 0))

    let status: HubWidgetHealthStatusV17 = 'healthy'
    let badge = `${label}:正常`

    if (errors > 0 || widget.degraded) {
      status = 'error'
      errorCount += 1
      badge = errors > 0 ? `${label}:异常(${errors})` : `${label}:降级`
    } else if (staleSeconds > threshold) {
      status = 'stale'
      staleCount += 1
      badge = `${label}:陈旧(${staleSeconds}s)`
    } else {
      healthyCount += 1
    }

    items.push({ id: widget.id, label, status, badge })
    badges.push(badge)
  }

  const overallTone: HubWidgetOverallToneV17 =
    errorCount > 0 ? 'critical' : staleCount > 0 ? 'warning' : 'healthy'

  return {
    total: widgets.length,
    healthyCount,
    staleCount,
    errorCount,
    overallTone,
    items,
    badges,
  }
}

export function orderHubQuickDockV17(
  actions: readonly HubQuickDockActionV17[] = [],
  maxVisible = 4,
): HubQuickDockResultV17 {
  const limit = Math.max(0, Math.floor(maxVisible))
  const enabled = actions
    .filter((action) => action.enabled !== false)
    .slice()
    .sort((a, b) => {
      const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
      if (pinDiff !== 0) return pinDiff
      const priorityDiff = (b.priority ?? 0) - (a.priority ?? 0)
      if (priorityDiff !== 0) return priorityDiff
      return a.id.localeCompare(b.id)
    })

  return {
    docked: enabled.slice(0, limit),
    overflow: enabled.slice(limit),
    totalEnabled: enabled.length,
  }
}

export function diffHubSnapshotsV17(
  prev: HubSnapshotV17,
  next: HubSnapshotV17,
): HubSnapshotDiffV17 {
  const changedFields: string[] = []
  if (prev.columns !== next.columns) changedFields.push('columns')
  if (prev.density !== next.density) changedFields.push('density')
  if (prev.onlineCount !== next.onlineCount) changedFields.push('onlineCount')
  if (prev.pendingTotal !== next.pendingTotal) changedFields.push('pendingTotal')

  const prevSet = new Set(prev.visibleActionIds)
  const nextSet = new Set(next.visibleActionIds)
  const addedActionIds = next.visibleActionIds.filter((id) => !prevSet.has(id))
  const removedActionIds = prev.visibleActionIds.filter((id) => !nextSet.has(id))

  if (addedActionIds.length > 0 || removedActionIds.length > 0) {
    changedFields.push('visibleActionIds')
  }

  return {
    changed: changedFields.length > 0,
    changedFields,
    addedActionIds,
    removedActionIds,
  }
}

export function buildHubComponentViewV17(
  report: HubDataSummaryReport,
  freshness?: HubFreshnessResult,
  layoutPreset?: HubLayoutPresetInput,
  options: HubComponentOptionsV17 = {},
): HubComponentViewV17 {
  const v16View = buildHubComponentViewV16(report, freshness, layoutPreset, options)
  const densityPreset = resolveHubDensityPresetV17(
    options.viewportWidth ?? 1280,
    options.preferredDensity,
  )
  const widgetHealth = evaluateHubWidgetHealthV17(
    options.widgets,
    options.staleThresholdSeconds,
  )
  const quickDock = orderHubQuickDockV17(
    options.dockActions,
    options.maxDockItems ?? 4,
  )

  const snapshot: HubSnapshotV17 = {
    columns: v16View.responsiveGrid.columns,
    density: densityPreset.density,
    onlineCount: v16View.profileSummary.onlineCount,
    pendingTotal: v16View.profileSummary.totalPending,
    visibleActionIds: v16View.visibility.visibleActions.map((a) => a.id),
  }

  const snapshotDiff = options.previousSnapshot
    ? diffHubSnapshotsV17(options.previousSnapshot, snapshot)
    : undefined

  return {
    ...v16View,
    densityPreset,
    widgetHealth,
    quickDock,
    snapshot,
    snapshotDiff,
  }
}
