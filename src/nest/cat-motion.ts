import type { RoomCore } from './build-room.ts'

/** Animation pivots supplied by buildRoom/buildCat; no scene or renderer is required. */
export type CatMotionRig = Pick<RoomCore,
  'cat' | 'catHead' | 'catTail' | 'catEyes' | 'catPaw' | 'catEars'>

function wave(t: number, frequency: number): number {
  // Reduce before multiplying, so even very large finite timestamps remain finite.
  return Math.sin((t % (2 * Math.PI / frequency)) * frequency)
}

/** A short, smoothly closed pulse inside a repeating interval, including negative time. */
function pulse(t: number, period: number, start: number, duration: number): number {
  const phase = ((t % period) + period) % period
  if (phase <= start || phase >= start + duration) return 0
  return Math.sin((phase - start) / duration * Math.PI) ** 2
}

/**
 * Sample the toon cat pose at elapsed seconds t. attention is the caller's already
 * smoothed 0..1 pet envelope (invalid inputs fall back to zero). No state, timers,
 * frame deltas or cumulative transforms are retained here.
 *
 * Owns root scale XYZ, head position Y/rotation XYZ, tail XYZ rotation, eye Y
 * scale, paw X/Z rotation and ear X/Z rotation. Head X/Y and ear X are reset
 * before enhanced poses so disabling that overlay cannot leave stale transforms.
 * Assigns every owned channel even when motion is disabled. Head/ear baselines
 * come from buildCat's immutable userData values.
 * Root position/orientation and all other channels remain the caller's property.
 * Apply before any deliberate enhanced-scene additive poses, never after them.
 */
export function applyCatMotion(
  room: CatMotionRig, t: number, attention: number, motion: boolean,
): void {
  const a = Number.isFinite(attention) ? Math.max(0, Math.min(1, attention)) : 0
  const time = Number.isFinite(t) ? t : 0
  const breathe = motion ? wave(time, 2) * 0.012 : 0
  // High attention compresses; its descending envelope passes through a small
  // rebound before returning to rest, without needing an interaction start time.
  const rebound = motion ? 0.04 * 4 * a * (1 - a) : 0
  const stretch = breathe * (1 - a * 0.6) - a * 0.05 + rebound
  room.cat.scale.set(1 - stretch * 0.45, 1 + stretch, 1 - stretch * 0.45)

  const nuzzle = motion ? wave(time, 3) : 0
  room.catHead.position.y = room.catHead.userData.baseY + a * (0.012 + nuzzle * 0.004)
  room.catHead.rotation.set(0, 0, a * (0.20 + nuzzle * 0.035))

  const wag = motion
    ? wave(time, 1.8) * 0.085 * (1 - a) + wave(time, 5.8) * 0.23 * a
    : 0
  // The curled tail pivots in the cushion plane, never lifts around Z.
  room.catTail.rotation.set(0, wag, 0)

  const blink = motion ? pulse(time, 5.2, 4.88, 0.32) : 0
  const eyesOpen = (1 - a * 0.68) * (1 - blink)
  for (const eye of room.catEyes) eye.scale.y = eyesOpen

  room.catPaw.rotation.x = -a * (0.55 + (motion ? wave(time, 4) * 0.06 : 0))
  room.catPaw.rotation.z = motion ? a * wave(time, 5) * 0.055 : 0
  room.catEars.forEach((ear, index) => {
    const side = index % 2 === 0 ? -1 : 1
    const twitch = motion ? pulse(time, 7.4, 2.1 + index * 0.65, 0.36) : 0
    const flick = motion ? wave(time, 7 + index * 0.4) * a * 0.045 : 0
    ear.rotation.x = 0
    ear.rotation.z = ear.userData.baseRotationZ + side * (a * 0.035 + twitch * 0.07) + flick
  })
}
