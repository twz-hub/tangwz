import { sampleRoomWeatherAccent, type RoomWeatherSample } from './room-weather.ts'

/**
 * Static response to the authored local-month/clock illustration (not a forecast).
 * Sample the weather with the actual frame Date, not the manual room light Date.
 * Multiply only indoor window contributions and the floor patch opacity, in
 * addition to curtain transmission. Do not multiply domestic baselines or feed
 * the result back into the illustration, cat routines, or garden lighting.
 *
 * Neutral is 1; the response is bounded to [0.72, 1.12]. There is no separate
 * animation: reduced motion uses the same target with the scene's existing snap.
 */
export function sampleRoomWeatherLink(
  weather: Readonly<RoomWeatherSample>, enabled: boolean, roomTimeMode: 'auto' | 'day' | 'night',
): number {
  if (enabled !== true || roomTimeMode !== 'auto') return 1
  const cycle = weather.cycle
  if (!cycle || !Number.isFinite(cycle.daylight) || cycle.daylight <= 0) return 1
  const daylight = Math.min(1, cycle.daylight)
  const detail = weather.kind === 'cloud' ? cycle.cloudCover : cycle.precipitation
  if (!Number.isFinite(detail)) return 1
  // Shared twilight haze eases the weather contrast toward neutral, without
  // touching domestic baselines or overriding explicit room day/night.
  const strength = daylight * Math.min(1, Math.max(0, detail)) * (1 - sampleRoomWeatherAccent(weather))
  switch (weather.kind) {
    case 'rain': return 1 - 0.28 * strength // Diffuse spring light.
    case 'cloud': return 1 - 0.10 * strength // Slightly soften overcast light.
    case 'snow': return 1 + 0.12 * strength // A little reflected light from the snow.
    default: return 1
  }
}
