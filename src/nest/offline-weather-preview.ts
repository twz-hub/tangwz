import {
  ROOM_WEATHER_LABEL,
  sampleRoomWeather,
  type RoomWeatherKind,
  type RoomWeatherSample,
  type RoomWeatherCycle,
} from './room-weather.ts'
import type { RoomSeason } from './room-atmosphere.ts'

/**
 * A visit-local visual choice for the existing window illustration.
 * `auto` follows the supplied local calendar date; the other modes only
 * replace the illustrated precipitation motif. They are not observations or
 * forecasts and do not affect the room clock, cat routines, or garden light.
 */
export type OfflineWeatherPreviewMode = 'auto' | 'rain' | 'cloud' | 'snow'

export const OFFLINE_WEATHER_PREVIEW_MODES = ['auto', 'rain', 'cloud', 'snow'] as const

export interface OfflineWeatherPreviewGuide {
  readonly mode: OfflineWeatherPreviewMode
  readonly label: string
  readonly description: string
}

/** Fixed authored descriptions, not weather observations or a forecast. */
export const OFFLINE_WEATHER_PREVIEW_GUIDE: readonly OfflineWeatherPreviewGuide[] = Object.freeze([
  Object.freeze({ mode: 'auto', label: '自动', description: '恢复按访客本地月份选择的离线季节插画，不读取真实天气。' }),
  Object.freeze({ mode: 'rain', label: '细雨', description: '仅把现有窗外插画切换为细雨图案，不代表真实降雨。' }),
  Object.freeze({ mode: 'cloud', label: '云影', description: '仅把现有窗外插画切换为云影图案，不代表真实云量。' }),
  Object.freeze({ mode: 'snow', label: '小雪', description: '仅把现有窗外插画切换为小雪图案，不代表真实降雪。' }),
] satisfies OfflineWeatherPreviewGuide[])

export function offlineWeatherPreviewGuide(value: unknown): OfflineWeatherPreviewGuide | null {
  return OFFLINE_WEATHER_PREVIEW_GUIDE.find(option => option.mode === value) ?? null
}

export interface OfflineWeatherPreviewCatalogOption extends OfflineWeatherPreviewGuide {
  readonly changed: boolean
  readonly panelEligible: boolean
  readonly unmetConditions: readonly OfflineWeatherPreviewCondition[]
  readonly summary: string
  readonly conditions: readonly OfflineWeatherPreviewCondition[]
  readonly effects: readonly OfflineWeatherPreviewEffect[]
}

/**
 * Read-only current-to-candidate descriptions, not active previews. Application
 * availability is always false here: viewing the catalog cannot confirm a mode.
 */
export function offlineWeatherPreviewCatalog(
  current: unknown,
  panelAvailable = true,
  unavailableReason = '隐藏、禁用、输入法组合或页面后台',
): {
  readonly current: OfflineWeatherPreviewGuide
  readonly options: readonly OfflineWeatherPreviewCatalogOption[]
} | null {
  const guide = offlineWeatherPreviewGuide(current)
  if (!guide) return null
  const options = Object.freeze(OFFLINE_WEATHER_PREVIEW_GUIDE.map(option => {
    const application = offlineWeatherPreviewApplication(guide.mode, option.mode, false, {
      available: panelAvailable, unavailableReason,
    })!
    const changed = application.conditions.find(condition => condition.key === 'different-choice')!.satisfied
    const panelEligible = application.conditions.find(condition => condition.key === 'panel-eligible')!.satisfied
    const unmetConditions = Object.freeze(application.conditions.filter(condition => !condition.satisfied))
    const summary = !changed
      ? '候选与当前相同；无需预演或应用。'
      : !panelEligible
        ? '候选与当前不同，但面板当前不具备选择与确认资格。'
        : '候选与当前不同且面板具备资格；目录尚未创建预演，也未确认或应用。'
    return Object.freeze({
      ...option,
      changed,
      panelEligible,
      unmetConditions,
      summary,
      conditions: application.conditions,
      effects: application.effects,
    })
  }))
  return Object.freeze({ current: guide, options })
}

/** Pure text comparison; unknown runtime values are never proposed as modes. */
export function offlineWeatherPreviewComparison(current: unknown, proposed: unknown): {
  readonly current: OfflineWeatherPreviewGuide
  readonly proposed: OfflineWeatherPreviewGuide
  readonly changed: boolean
} | null {
  const currentGuide = offlineWeatherPreviewGuide(current)
  const proposedGuide = offlineWeatherPreviewGuide(proposed)
  return currentGuide && proposedGuide
    ? Object.freeze({ current: currentGuide, proposed: proposedGuide, changed: currentGuide.mode !== proposedGuide.mode })
    : null
}

export interface OfflineWeatherPreviewCondition {
  readonly key: 'valid-modes' | 'different-choice' | 'panel-eligible' | 'available'
  readonly satisfied: boolean
  readonly text: string
}

export interface OfflineWeatherPreviewEffect {
  readonly key: 'illustration' | 'local-time' | 'cat-routine' | 'garden-cycle' | 'weather-link'
  readonly text: string
}

export interface OfflineWeatherPreviewApplication {
  readonly current: OfflineWeatherPreviewGuide
  readonly proposed: OfflineWeatherPreviewGuide
  readonly conditions: readonly OfflineWeatherPreviewCondition[]
  readonly effects: readonly OfflineWeatherPreviewEffect[]
  readonly canApply: boolean
}

/**
 * Pure, fixed checklist for the existing illustration setter. This describes
 * only a proposed presentation change; it never applies a mode or reads time.
 */
export function offlineWeatherPreviewApplication(
  current: unknown,
  proposed: unknown,
  available: boolean,
  panel: { readonly available: boolean; readonly unavailableReason: string } = {
    available: available, unavailableReason: '面板不可用',
  },
): OfflineWeatherPreviewApplication | null {
  const comparison = offlineWeatherPreviewComparison(current, proposed)
  if (!comparison) return null

  const conditions = Object.freeze([
    Object.freeze({
      key: 'valid-modes' as const,
      satisfied: true,
      text: '当前与拟议模式均为现有的自动、细雨、云影或小雪插画。',
    }),
    Object.freeze({
      key: 'different-choice' as const,
      satisfied: comparison.changed,
      text: comparison.changed ? '拟议模式与当前不同。' : '拟议模式与当前相同，无需应用。',
    }),
    Object.freeze({
      key: 'panel-eligible' as const,
      satisfied: panel.available,
      text: panel.available
        ? '当前面板允许可信选择与单独确认；不代表场景已接受。'
        : `当前面板因${panel.unavailableReason}暂不可选择或确认。`,
    }),
    Object.freeze({
      key: 'available' as const,
      satisfied: available && comparison.changed,
      text: available && comparison.changed
        ? '文字预演仍有效；确认仅向原父级请求切换。'
        : '尚无有效文字预演或模式未改变，不可确认；须可信选择后再单独确认。',
    }),
  ])
  const illustration = comparison.proposed.mode === 'auto'
    ? '恢复按访客本地月份选择的离线季节插画；不读取实时天气或天气预报。'
    : `仅将窗外插画切换为“${comparison.proposed.label}”图案；不代表真实天气观测或预报。`
  const effects = Object.freeze([
    Object.freeze({ key: 'illustration' as const, text: comparison.changed ? illustration : '窗外插画图案不变。' }),
    Object.freeze({ key: 'local-time' as const, text: '不改变访客的实际本地日期或时钟。' }),
    Object.freeze({ key: 'cat-routine' as const, text: '不改变猫作息。' }),
    Object.freeze({ key: 'garden-cycle' as const, text: '不改变庭院昼夜时段。' }),
    Object.freeze({
      key: 'weather-link' as const,
      text: '不改变已启用窗光联动沿用的本地日期/时间天气周期采样；该采样不是实时天气观测或预报。',
    }),
  ])
  return Object.freeze({
    current: comparison.current,
    proposed: comparison.proposed,
    conditions,
    effects,
    canApply: conditions.every(condition => condition.satisfied),
  })
}

/** The weather sample shape accepted by the existing room illustration. */
export interface OfflineWeatherPreviewSample extends RoomWeatherSample {
  /** The selected visual mode, for UI/state reporting only. */
  previewMode: OfflineWeatherPreviewMode
}

export interface OfflineWeatherPreviewController {
  getMode(): OfflineWeatherPreviewMode
  setMode(mode: OfflineWeatherPreviewMode): boolean
  reset(): boolean
  sample(date: Date, out?: OfflineWeatherPreviewSample): OfflineWeatherPreviewSample
}

/**
 * Samples a fictional, offline window motif from an already-owned Date.
 * Supplying `out` reuses the caller's sample and cycle; no clock read, Date
 * construction, timer, storage, network, or rendering resource is performed.
 * Manual modes deliberately preserve the real local season and clock cycle and
 * override only `kind`, so they cannot alter cat/garden schedules.
 */
export function sampleOfflineWeatherPreview(
  date: Date,
  mode: OfflineWeatherPreviewMode = 'auto',
  out?: OfflineWeatherPreviewSample,
): OfflineWeatherPreviewSample {
  const selected = normalizeMode(mode)
  const result = sampleRoomWeather(date, out)
  result.kind = selected === 'auto' ? result.kind : selected
  result.label = ROOM_WEATHER_LABEL
  ;(result as OfflineWeatherPreviewSample).previewMode = selected
  return result as OfflineWeatherPreviewSample
}

/**
 * A tiny state holder for a visit-local preview selector. It intentionally
 * stores only the mode: the caller owns the real frame Date and sampling
 * cadence, so this controller cannot create a second clock or timer loop.
 */
export function createOfflineWeatherPreviewController(
  initial: OfflineWeatherPreviewMode = 'auto',
): OfflineWeatherPreviewController {
  let mode = normalizeMode(initial)
  return {
    getMode: () => mode,
    setMode(next: OfflineWeatherPreviewMode): boolean {
      const selected = normalizeMode(next)
      if (selected === mode) return false
      mode = selected
      return true
    },
    reset(): boolean {
      if (mode === 'auto') return false
      mode = 'auto'
      return true
    },
    sample(date: Date, out?: OfflineWeatherPreviewSample): OfflineWeatherPreviewSample {
      return sampleOfflineWeatherPreview(date, mode, out)
    },
  }
}

function normalizeMode(mode: OfflineWeatherPreviewMode): OfflineWeatherPreviewMode {
  return mode === 'rain' || mode === 'cloud' || mode === 'snow' ? mode : 'auto'
}

// Keep these type references part of the module's public contract without
// importing runtime values from the existing renderer implementation.
export type { RoomSeason, RoomWeatherKind, RoomWeatherCycle }
