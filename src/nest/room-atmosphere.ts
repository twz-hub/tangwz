import * as THREE from 'three'

export type RoomPhase = 'dawn' | 'day' | 'dusk' | 'night'
export type RoomSeason = 'spring' | 'summer' | 'autumn' | 'winter'

/** Northern-hemisphere calendar motif, not geolocation or observed weather. */
export function getLocalRoomSeason(date: Date): RoomSeason {
  const month = date.getMonth()
  if (month >= 2 && month <= 4) return 'spring'
  if (month >= 5 && month <= 7) return 'summer'
  if (month >= 8 && month <= 10) return 'autumn'
  return 'winter' // Also a deterministic fallback for invalid dates.
}

export interface RoomAtmosphere {
  phaseFrom: RoomPhase
  phaseTo: RoomPhase
  phaseMix: number
  keyColor: THREE.Color
  fillColor: THREE.Color
  ambientColor: THREE.Color
  patchColor: THREE.Color
  /** Domestic baselines: curtains must not multiply these values. */
  hemiIntensity: number
  keyIntensity: number
  fillIntensity: number
  topIntensity: number
  warmIntensity: number
  /** Add each contribution multiplied by curtain transmission to its baseline. */
  hemiWindowIntensity: number
  keyWindowIntensity: number
  fillWindowIntensity: number
  /** Informational daylight weight; contributions above already include it. */
  windowStrength: number
  patchOpacity: number
}

type PhaseStyle = Omit<RoomAtmosphere, 'phaseFrom' | 'phaseTo' | 'phaseMix'>

const style = (
  key: number, fill: number, ambient: number, patch: number,
  windowStrength: number, patchOpacity: number,
  hemiWindowIntensity: number, keyWindowIntensity: number, fillWindowIntensity: number,
  hemiIntensity: number, keyIntensity: number, fillIntensity: number,
  topIntensity: number, warmIntensity: number,
): PhaseStyle => ({
  keyColor: new THREE.Color(key), fillColor: new THREE.Color(fill),
  ambientColor: new THREE.Color(ambient), patchColor: new THREE.Color(patch),
  hemiIntensity, keyIntensity, fillIntensity, topIntensity, warmIntensity,
  hemiWindowIntensity, keyWindowIntensity, fillWindowIntensity,
  windowStrength, patchOpacity,
})

// Shared immutable targets; lerpColors writes only into the caller's output colors.
const STYLES: Record<RoomPhase, PhaseStyle> = {
  dawn: style(0xffd5ac, 0xc8dce5, 0xe5ded1, 0xffd5a3, 0.65, 0.14, 0.43, 0.85, 0.24, 0.76, 0.39, 0.36, 1.72, 2.12),
  day: style(0xfff4e3, 0xc6dfea, 0xdce9e6, 0xffedca, 1, 0.18, 0.65, 1.2, 0.38, 0.95, 0.45, 0.42, 2.6, 1.95),
  dusk: style(0xffc29e, 0xc6c9e3, 0xe0d3cc, 0xffbb92, 0.45, 0.12, 0.3, 0.65, 0.2, 0.8, 0.38, 0.36, 2.05, 2.18),
  night: style(0xbacded, 0xb8cde1, 0xc8d5df, 0xb4c9ef, 0, 0.07, 0.08, 0.16, 0.08, 0.68, 0.32, 0.3, 1.55, 2.25),
}

/**
 * Visitor-local room atmosphere. Pass the scene's existing Date and reusable out;
 * no clock reads, timers, texture work or per-sample allocation occur with out.
 * The room's warm domestic lights remain independent of curtain transmission.
 * Invalid dates fall back to the quiet night state.
 */
export function sampleRoomAtmosphere(date: Date, out?: RoomAtmosphere): RoomAtmosphere {
  const hour = date.getHours() + date.getMinutes() / 60
    + date.getSeconds() / 3600 + date.getMilliseconds() / 3_600_000
  let phaseFrom: RoomPhase = 'night'
  let phaseTo: RoomPhase = 'night'
  let progress = 0
  if (hour >= 7 && hour < 8) {
    phaseTo = 'dawn'
    progress = hour - 7
  } else if (hour >= 8 && hour < 10) {
    phaseFrom = 'dawn'; phaseTo = 'day'
    progress = (hour - 8) / 2
  } else if (hour >= 10 && hour < 16) {
    phaseFrom = phaseTo = 'day'
  } else if (hour >= 16 && hour < 18) {
    phaseFrom = 'day'; phaseTo = 'dusk'
    progress = (hour - 16) / 2
  } else if (hour >= 18 && hour < 19) {
    phaseFrom = 'dusk'; phaseTo = 'night'
    progress = hour - 18
  }
  const mix = progress * progress * (3 - 2 * progress)
  const from = STYLES[phaseFrom], to = STYLES[phaseTo]
  const result = out ?? {
    ...from, keyColor: new THREE.Color(), fillColor: new THREE.Color(),
    ambientColor: new THREE.Color(), patchColor: new THREE.Color(),
    phaseFrom, phaseTo, phaseMix: mix,
  }
  result.phaseFrom = phaseFrom
  result.phaseTo = phaseTo
  result.phaseMix = mix
  result.keyColor.lerpColors(from.keyColor, to.keyColor, mix)
  result.fillColor.lerpColors(from.fillColor, to.fillColor, mix)
  result.ambientColor.lerpColors(from.ambientColor, to.ambientColor, mix)
  result.patchColor.lerpColors(from.patchColor, to.patchColor, mix)
  result.hemiIntensity = from.hemiIntensity + (to.hemiIntensity - from.hemiIntensity) * mix
  result.keyIntensity = from.keyIntensity + (to.keyIntensity - from.keyIntensity) * mix
  result.fillIntensity = from.fillIntensity + (to.fillIntensity - from.fillIntensity) * mix
  result.topIntensity = from.topIntensity + (to.topIntensity - from.topIntensity) * mix
  result.warmIntensity = from.warmIntensity + (to.warmIntensity - from.warmIntensity) * mix
  result.hemiWindowIntensity = from.hemiWindowIntensity + (to.hemiWindowIntensity - from.hemiWindowIntensity) * mix
  result.keyWindowIntensity = from.keyWindowIntensity + (to.keyWindowIntensity - from.keyWindowIntensity) * mix
  result.fillWindowIntensity = from.fillWindowIntensity + (to.fillWindowIntensity - from.fillWindowIntensity) * mix
  result.windowStrength = from.windowStrength + (to.windowStrength - from.windowStrength) * mix
  result.patchOpacity = from.patchOpacity + (to.patchOpacity - from.patchOpacity) * mix
  return result
}
