import type { HubDataSummaryReport } from './hubDataCards.ts'
import type { HubFreshnessResult } from './hub-components-v6.ts'
import type { HubLayoutPresetInput } from './hub-components-v9.ts'
import {
  aggregateHubProfileBadgesV16,
  buildHubComponentViewV16,
  buildHubComponentViewV17,
  buildHubDiagnosticV15,
  computeHubResponsiveGridV16,
  diffHubSnapshotsV17,
  evaluateHubWidgetHealthV17,
  groupHubActionsV15,
  orderHubQuickDockV17,
  pinAndSortHubActionsV13,
  resolveHubBreakpointV14,
  resolveHubColumnDensityV13,
  resolveHubDensityPresetV17,
  resolveHubVisibilityV14,
  summarizeHubReadinessV14,
  validateHubLayoutPresetV16,
  type HubComponentOptionsV17,
  type HubComponentViewV17,
  type HubLayoutDensityV17,
} from './hub-components-v17.ts'

export type HubAlertSeverityV18 = 'info' | 'warning' | 'critical'
export type HubAlertBannerToneV18 = 'none' | HubAlertSeverityV18

export interface HubSurfaceTokensV18 {
  density: HubLayoutDensityV17
  backdropBlurPx: number
  borderOpacity: number
  sheenEnabled: boolean
  elevationLevel: 1 | 2 | 3
  reducedMotion: boolean
  highContrast: boolean
}

export interface HubAlertInputV18 {
  id: string
  title: string
  severity: HubAlertSeverityV18
  acknowledged?: boolean
  timestamp?: string
}

export interface HubAlertDigestV18 {
  total: number
  unacknowledgedCount: number
  criticalCount: number
  warningCount: number
  infoCount: number
  bannerTone: HubAlertBannerToneV18
  activeAlerts: HubAlertInputV18[]
}

export interface HubGridSlotInputV18 {
  id: string
  span?: number
  priority?: number
  visible?: boolean
}

export interface HubGridSlotPlacementV18 {
  id: string
  row: number
  colStart: number
  colSpan: number
}

export interface HubGridSlotAllocationV18 {
  columns: number
  totalRows: number
  placements: HubGridSlotPlacementV18[]
}

export interface HubComponentOptionsV18 extends HubComponentOptionsV17 {
  reducedMotion?: boolean
  highContrast?: boolean
  alerts?: readonly HubAlertInputV18[]
  gridSlots?: readonly HubGridSlotInputV18[]
}

export interface HubComponentViewV18 extends HubComponentViewV17 {
  surfaceTokens: HubSurfaceTokensV18
  alertDigest: HubAlertDigestV18
  slotAllocation: HubGridSlotAllocationV18
}

export {
  aggregateHubProfileBadgesV16,
  buildHubComponentViewV16,
  buildHubComponentViewV17,
  buildHubDiagnosticV15,
  computeHubResponsiveGridV16,
  diffHubSnapshotsV17,
  evaluateHubWidgetHealthV17,
  groupHubActionsV15,
  orderHubQuickDockV17,
  pinAndSortHubActionsV13,
  resolveHubBreakpointV14,
  resolveHubColumnDensityV13,
  resolveHubDensityPresetV17,
  resolveHubVisibilityV14,
  summarizeHubReadinessV14,
  validateHubLayoutPresetV16,
}

export function resolveHubSurfaceTokensV18(
  density: HubLayoutDensityV17,
  options: { reducedMotion?: boolean; highContrast?: boolean } = {},
): HubSurfaceTokensV18 {
  const reducedMotion = Boolean(options.reducedMotion)
  const highContrast = Boolean(options.highContrast)

  const baseBlur = density === 'compact' ? 20 : density === 'comfortable' ? 28 : 32
  const baseBorder = density === 'compact' ? 0.08 : density === 'comfortable' ? 0.1 : 0.12

  return {
    density,
    backdropBlurPx: highContrast ? Math.max(12, baseBlur - 8) : baseBlur,
    borderOpacity: highContrast ? Math.min(0.35, baseBorder + 0.15) : baseBorder,
    sheenEnabled: !reducedMotion && !highContrast,
    elevationLevel: density === 'compact' ? 1 : density === 'comfortable' ? 2 : 3,
    reducedMotion,
    highContrast,
  }
}

const SEVERITY_RANK: Record<HubAlertSeverityV18, number> = {
  critical: 3,
  warning: 2,
  info: 1,
}

export function summarizeHubAlertsV18(
  alerts: readonly HubAlertInputV18[] = [],
): HubAlertDigestV18 {
  const activeAlerts = alerts
    .filter((a) => !a.acknowledged)
    .slice()
    .sort((a, b) => {
      const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]
      if (sevDiff !== 0) return sevDiff
      return a.id.localeCompare(b.id)
    })

  let criticalCount = 0
  let warningCount = 0
  let infoCount = 0

  for (const alert of activeAlerts) {
    if (alert.severity === 'critical') criticalCount += 1
    else if (alert.severity === 'warning') warningCount += 1
    else infoCount += 1
  }

  const bannerTone: HubAlertBannerToneV18 =
    criticalCount > 0
      ? 'critical'
      : warningCount > 0
        ? 'warning'
        : infoCount > 0
          ? 'info'
          : 'none'

  return {
    total: alerts.length,
    unacknowledgedCount: activeAlerts.length,
    criticalCount,
    warningCount,
    infoCount,
    bannerTone,
    activeAlerts,
  }
}

export function allocateHubGridSlotsV18(
  slots: readonly HubGridSlotInputV18[] = [],
  columns = 2,
): HubGridSlotAllocationV18 {
  const safeColumns = Math.max(1, Math.floor(columns))
  const visible = slots
    .filter((s) => s.visible !== false)
    .slice()
    .sort((a, b) => {
      const prioDiff = (b.priority ?? 0) - (a.priority ?? 0)
      if (prioDiff !== 0) return prioDiff
      return a.id.localeCompare(b.id)
    })

  const placements: HubGridSlotPlacementV18[] = []
  let currentRow = 1
  let currentCol = 1

  for (const slot of visible) {
    const rawSpan = Math.max(1, Math.floor(slot.span ?? 1))
    const colSpan = Math.min(safeColumns, rawSpan)

    if (currentCol + colSpan - 1 > safeColumns) {
      currentRow += 1
      currentCol = 1
    }

    placements.push({
      id: slot.id,
      row: currentRow,
      colStart: currentCol,
      colSpan,
    })

    currentCol += colSpan
    if (currentCol > safeColumns) {
      currentRow += 1
      currentCol = 1
    }
  }

  const totalRows =
    placements.length === 0 ? 0 : placements[placements.length - 1].row

  return {
    columns: safeColumns,
    totalRows,
    placements,
  }
}

export function buildHubComponentViewV18(
  report: HubDataSummaryReport,
  freshness?: HubFreshnessResult,
  layoutPreset?: HubLayoutPresetInput,
  options: HubComponentOptionsV18 = {},
): HubComponentViewV18 {
  const v17View = buildHubComponentViewV17(report, freshness, layoutPreset, options)
  const surfaceTokens = resolveHubSurfaceTokensV18(v17View.densityPreset.density, {
    reducedMotion: options.reducedMotion,
    highContrast: options.highContrast,
  })
  const alertDigest = summarizeHubAlertsV18(options.alerts)
  const slotAllocation = allocateHubGridSlotsV18(
    options.gridSlots,
    v17View.responsiveGrid.columns,
  )

  return {
    ...v17View,
    surfaceTokens,
    alertDigest,
    slotAllocation,
  }
}
