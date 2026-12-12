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
