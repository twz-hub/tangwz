import type { RoomAtmosphere, RoomPhase } from './room-atmosphere.ts'

export interface RoomLightDetail {
  readonly windowScale: number
  readonly contactOpacity: number
  readonly warmth: number
}

export type RoomLightDetailOut = { -readonly [K in keyof RoomLightDetail]: RoomLightDetail[K] }

const NEUTRAL: RoomLightDetail = Object.freeze({ windowScale: 1, contactOpacity: 1, warmth: 0 })
const PHASE_DETAIL: Record<RoomPhase, RoomLightDetail> = {
  dawn: Object.freeze({ windowScale: 1.02, contactOpacity: 0.99, warmth: 0.04 }),
  day: Object.freeze({ windowScale: 0.94, contactOpacity: 0.95, warmth: 0.01 }),
  dusk: Object.freeze({ windowScale: 1.04, contactOpacity: 1.03, warmth: 0.055 }),
  night: Object.freeze({ windowScale: 0.97, contactOpacity: 1.06, warmth: 0.025 }),
}

function copyDetail(detail: RoomLightDetail, out?: RoomLightDetailOut): RoomLightDetail {
  return out ? Object.assign(out, detail) : detail
}

/**
 * Optional indoor detail; the scene supplies its already-selected atmosphere in
 * all modes, including manual day/night. Apply windowScale to window contributions
 * only, alongside the caller's curtain and weather factors. contactOpacity is a
 * multiplier for existing contact shadows; warmth is a window tint blend weight.
 * Domestic light baselines stay separate. Pass reusable out to avoid per-call allocation.
 */
export function sampleRoomLightDetail(
  atmosphere: Readonly<RoomAtmosphere>, enabled: boolean, roomTimeMode: 'auto' | 'day' | 'night',
  out?: RoomLightDetailOut,
): RoomLightDetail {
  if (enabled !== true || !atmosphere || (roomTimeMode !== 'auto' && roomTimeMode !== 'day' && roomTimeMode !== 'night')) {
    return copyDetail(NEUTRAL, out)
  }

  const { phaseFrom, phaseTo, phaseMix } = atmosphere
  if (typeof phaseFrom !== 'string' || typeof phaseTo !== 'string' || !Number.isFinite(phaseMix)
    || !Object.hasOwn(PHASE_DETAIL, phaseFrom) || !Object.hasOwn(PHASE_DETAIL, phaseTo)) return copyDetail(NEUTRAL, out)

  const from = PHASE_DETAIL[phaseFrom], to = PHASE_DETAIL[phaseTo]
  // The atmosphere already smoothsteps its transition. These endpoint ranges
  // bound the result when interpolating with a weight in [0, 1].
  if (phaseMix <= 0 || from === to) return copyDetail(from, out)
  if (phaseMix >= 1) return copyDetail(to, out)
  const detail = out ?? { ...NEUTRAL }
  detail.windowScale = from.windowScale + (to.windowScale - from.windowScale) * phaseMix
  detail.contactOpacity = from.contactOpacity + (to.contactOpacity - from.contactOpacity) * phaseMix
  detail.warmth = from.warmth + (to.warmth - from.warmth) * phaseMix
  return detail
}
