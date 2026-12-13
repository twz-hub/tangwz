import type { HubDataSummaryReport } from './hubDataCards.ts'
import type { HubFreshnessResult } from './hub-components-v6.ts'
import type { HubLayoutPresetInput } from './hub-components-v9.ts'
import type { HubBreakpointV14, HubComponentOptionsV14 } from './hub-components-v14.ts'
import {
  buildHubComponentViewV15,
  buildHubDiagnosticV15,
  groupHubActionsV15,
  pinAndSortHubActionsV13,
  resolveHubBreakpointV14,
  resolveHubColumnDensityV13,
  resolveHubVisibilityV14,
  summarizeHubReadinessV14,
  type HubComponentViewV15,
} from './hub-components-v15.ts'

export type HubProfileIdV16 = 'tangwz' | 'lixq'
export type HubProfilePresenceToneV16 = 'active' | 'quiet' | 'offline'

export interface HubProfileStatusInputV16 {
  id: HubProfileIdV16
  label?: string
  online: boolean
  pendingCount?: number
  badgeLabel?: string
}

export interface HubProfileBadgeSummaryV16 {
  totalProfiles: number
  onlineCount: number
  totalPending: number
  tone: HubProfilePresenceToneV16
  badges: string[]
  summaryText: string
}

export interface HubLayoutValidationV16 {
  valid: boolean
  warnings: string[]
  normalizedColumns: number
}

export interface HubResponsiveGridV16 {
  breakpoint: HubBreakpointV14
  columns: number
  rows: number
  isSingleColumn: boolean
}

export interface HubComponentOptionsV16 extends HubComponentOptionsV14 {
  profiles?: readonly HubProfileStatusInputV16[]
  maxColumns?: number
}

export interface HubComponentViewV16 extends HubComponentViewV15 {
  layoutValidation: HubLayoutValidationV16
  responsiveGrid: HubResponsiveGridV16
  profileSummary: HubProfileBadgeSummaryV16
}

export {
  buildHubDiagnosticV15,
  groupHubActionsV15,
  pinAndSortHubActionsV13,
  resolveHubBreakpointV14,
  resolveHubColumnDensityV13,
  resolveHubVisibilityV14,
  summarizeHubReadinessV14,
}

export function validateHubLayoutPresetV16(
  layoutPreset?: HubLayoutPresetInput,
): HubLayoutValidationV16 {
  const warnings: string[] = []
  const rawColumns =
    typeof layoutPreset === 'object' && layoutPreset !== null && 'columns' in layoutPreset
      ? (layoutPreset as { columns?: unknown }).columns
      : undefined

  let normalizedColumns = 2
  if (typeof rawColumns === 'number') {
    if (!Number.isFinite(rawColumns) || rawColumns < 1) {
      warnings.push('columns 必须为正整数，已回退为 1')
      normalizedColumns = 1
    } else if (rawColumns > 4) {
      warnings.push('columns 超出上限 4，已限制为 4')
      normalizedColumns = 4
    } else {
      normalizedColumns = Math.floor(rawColumns)
      if (normalizedColumns !== rawColumns) {
        warnings.push('columns 包含小数，已向下取整')
      }
    }
  }

  return {
    valid: warnings.length === 0,
    warnings,
    normalizedColumns,
  }
}

export function aggregateHubProfileBadgesV16(
  profiles: readonly HubProfileStatusInputV16[] = [],
): HubProfileBadgeSummaryV16 {
  const totalProfiles = profiles.length
  let onlineCount = 0
  let totalPending = 0
  const badges: string[] = []

  for (const profile of profiles) {
    if (profile.online) {
      onlineCount += 1
    }
    const pending = Math.max(0, Math.floor(profile.pendingCount ?? 0))
    totalPending += pending

    if (profile.badgeLabel && profile.badgeLabel.trim().length > 0) {
      badges.push(profile.badgeLabel.trim())
    } else if (pending > 0) {
      badges.push(`${profile.label ?? profile.id}:${pending}`)
    }
  }

  const tone: HubProfilePresenceToneV16 =
    onlineCount === 0 ? 'offline' : totalPending > 0 ? 'active' : 'quiet'

  const summaryText =
    totalProfiles === 0
      ? '暂无双人状态'
      : `${onlineCount}/${totalProfiles} 在线 · ${totalPending} 项待处理`

  return {
    totalProfiles,
    onlineCount,
    totalPending,
    tone,
    badges,
    summaryText,
  }
}

export function computeHubResponsiveGridV16(
  viewportWidth: number,
  itemCount: number,
  maxColumns = 4,
): HubResponsiveGridV16 {
  const breakpoint = resolveHubBreakpointV14(viewportWidth)
  const safeMax = Math.max(1, Math.min(4, Math.floor(maxColumns)))
  const baseColumns = breakpoint === 'mobile' ? 1 : breakpoint === 'tablet' ? 2 : 3
  const columns = Math.min(baseColumns, safeMax)
  const safeItems = Math.max(0, Math.floor(itemCount))
  const rows = safeItems === 0 ? 0 : Math.ceil(safeItems / columns)

  return {
    breakpoint,
    columns,
    rows,
    isSingleColumn: columns === 1,
  }
}

export function buildHubComponentViewV16(
  report: HubDataSummaryReport,
  freshness?: HubFreshnessResult,
  layoutPreset?: HubLayoutPresetInput,
  options: HubComponentOptionsV16 = {},
): HubComponentViewV16 {
  const v15View = buildHubComponentViewV15(report, freshness, layoutPreset, options)
  const layoutValidation = validateHubLayoutPresetV16(layoutPreset)
  const responsiveGrid = computeHubResponsiveGridV16(
    options.viewportWidth ?? 1280,
    v15View.visibility.visibleActions.length,
    options.maxColumns ?? layoutValidation.normalizedColumns,
  )
  const profileSummary = aggregateHubProfileBadgesV16(options.profiles)

  return {
    ...v15View,
    layoutValidation,
    responsiveGrid,
    profileSummary,
  }
}
