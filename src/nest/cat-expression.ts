import type { CatHead, CatEar } from './build-cat.ts'
import type { CatBehavior, CatMood } from './types.ts'

/** Structural subset of RoomCore; metadata is supplied by buildCat, not RoomCore. */
export interface CatExpressionRoom {
  catHead: CatHead
  catEars: CatEar[]
}

export interface CatExpressionOptions {
  /** False while hidden, outside, transitioning, reading, disposed or disabled. */
  active?: boolean
  /** Visitor reactions take priority over autonomous sleepy yawns. */
  reaction?: boolean
}

function pulse(t: number, period: number, start: number, duration: number): number {
  const phase = ((t % period) + period) % period
  if (phase <= start || phase >= start + duration) return 0
  return Math.sin((phase - start) / duration * Math.PI) ** 2
}

/**
 * Final overlay: apply AFTER base motion, locomotion, routine and enhanced poses.
 * Owns expression-eye child Y scale, lids/mouth/smile visibility, mouth XY scale
 * and ear X/Z rotations (absolute from immutable baseRotationZ). Never owns head
 * transforms, parent eye scales, ear Y, limbs, tail or root transforms.
 *
 * Parent eye closure (base blink, pet squint, routine sleep) can never be reopened.
 * No random source, timers, clocks, retained frame state or cumulative transforms.
 * motion=false has static mood/behavior only; active=false restores neutral child
 * channels and ears without reopening any parent blink or disturbing navigation.
 */
export function applyCatExpression(
  room: CatExpressionRoom, mood: CatMood, behavior: CatBehavior,
  t: number, motion: boolean, options: CatExpressionOptions = {},
): void {
  const rig = room.catHead.userData.expression
  if (!rig) return // Alternate/legacy factory without this optional rig.
  const active = options.active !== false
  const moving = active && motion
  const time = Number.isFinite(t) ? t : 0
  const sleepy = active && (mood === 'sleepy' || behavior === 'sleep')
  const affectionate = active && mood === 'affectionate'
  const curious = active && (mood === 'curious' || behavior === 'lookAround')
  const playful = active && (mood === 'playful' || behavior === 'play')
  // Deterministic, rare yawn; reaction and movement gates never leave a held mouth.
  const yawn = moving && sleepy && !options.reaction ? pulse(time, 23, 16, 2.6) : 0
  const blink = moving ? pulse(time, 5.2, 4.88, 0.32) : 0
  const openness = (sleepy ? 0.18 : affectionate ? 0.55 : 1) * (1 - blink) * (1 - yawn * 0.85)
  for (const eye of rig.eyes) eye.scale.y = openness
  rig.lids.forEach((lid) => {
    lid.visible = active && openness < 0.22
  })
  rig.mouth.visible = yawn > 0.001
  rig.mouth.scale.set(0.65 + yawn * 0.35, 0.08 + yawn * 0.92, 1)
  rig.smiles.forEach((smile) => { smile.visible = !rig.mouth.visible })

  room.catEars.forEach((ear, index) => {
    const side = index % 2 === 0 ? -1 : 1
    const twitch = moving ? pulse(time, 7.4, 2.1 + index * 0.65, 0.36) : 0
    // Keep the existing groom silhouette, while expressions own the final axes.
    ear.rotation.x = active && behavior === 'groom' ? -0.16
      : sleepy ? -0.10 : curious ? 0.10 : 0
    const spread = sleepy ? 0.08 : affectionate ? 0.035 : playful ? 0.05 : curious ? -0.045 : 0
    ear.rotation.z = ear.userData.baseRotationZ + side * (spread + twitch * 0.055)
  })
}
