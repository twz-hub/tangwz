import type { CatHead, CatEar } from './build-cat.ts'
import type { CatBehavior, CatMood } from './types.ts'
import type { CatCareKind } from './cat-routine.ts'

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
  /** Supplied only by the current scene's validated care revision. */
  careKind?: CatCareKind | null
  careAge?: number
}

function pulse(t: number, period: number, start: number, duration: number): number {
  const phase = ((t % period) + period) % period
  if (phase <= start || phase >= start + duration) return 0
  return Math.sin((phase - start) / duration * Math.PI) ** 2
}

/**
 * Final overlay: apply AFTER base motion, locomotion, routine and enhanced poses.
 * Owns expression-eye child XY scale/Z roll, lids/mouth/smile visibility, mouth XY scale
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
  const careAge = Number.isFinite(options.careAge) ? Math.max(0, options.careAge!) : 10
  const careAccent = moving && options.careKind && careAge < 2.4 ? 1 - careAge / 2.4 : 0
  const sleepy = active && (mood === 'sleepy' || behavior === 'sleep')
  const affectionate = active && (mood === 'affectionate' || (careAccent > 0 && options.careKind === 'cat'))
  const curious = active && (mood === 'curious' || behavior === 'lookAround')
  const playful = active && (mood === 'playful' || behavior === 'play'
    || (careAccent > 0 && (options.careKind === 'wand' || options.careKind === 'yarn')))
  // Deterministic, rare yawn; reaction and movement gates never leave a held mouth.
  const yawn = moving && sleepy && !options.reaction ? pulse(time, 23, 16, 2.6) : 0
  const blink = moving ? pulse(time, 5.2, 4.88, 0.32) : 0
  const openness = (sleepy ? 0.18 : affectionate ? 0.55 : 1) * (1 - blink) * (1 - yawn * 0.85)
  const gaze = curious && moving ? Math.sin((time % (2 * Math.PI / 1.7)) * 1.7) * 0.22
    : playful && moving ? Math.sin((time % (2 * Math.PI / 3.1)) * 3.1) * 0.12 : 0
  const sparkle = moving && affectionate ? pulse(time, 3.8, 1.2, 0.48) : 0
  // A paired, staggered wink gives play a readable beat without new rig parts.
  const wink = moving && playful && !options.reaction ? pulse(time, 4.6, 1.05, 0.42) : 0
  rig.eyes.forEach((eye, index) => {
    const winkAmount = index === 0 ? wink * 0.78 : wink * 0.22
    eye.scale.set(1 + (sparkle * 0.12 + (playful ? 0.07 : 0) * (1 - blink)), openness * (1 - winkAmount), 1)
    eye.rotation.z = gaze + (careAccent && options.careKind === 'feed' ? -0.08 * careAccent : 0)
  })
  rig.lids.forEach((lid) => {
    lid.visible = active && openness < 0.22
  })
  const feeding = careAccent && options.careKind === 'feed'
  const nibble = feeding ? Math.max(0, 1 - Math.abs(careAge - 0.24) / 0.24)
    + Math.max(0, 1 - Math.abs(careAge - 0.78) / 0.2) * 0.7 : 0
  const mouthOpen = Math.max(yawn, nibble * 0.22)
  rig.mouth.visible = mouthOpen > 0.001
  rig.mouth.scale.set(0.65 + mouthOpen * 0.35, 0.08 + mouthOpen * 0.92, 1)
  rig.smiles.forEach((smile) => { smile.visible = !rig.mouth.visible })

  room.catEars.forEach((ear, index) => {
    const side = index % 2 === 0 ? -1 : 1
    const twitch = moving ? pulse(time, 7.4, 2.1 + index * 0.65, 0.36) : 0
    // Keep the existing groom silhouette, while expressions own the final axes.
    ear.rotation.x = active && behavior === 'groom' ? -0.16
      : sleepy ? -0.10 : curious ? 0.10 : 0
    const spread = sleepy ? 0.08 : affectionate ? 0.035 : playful ? 0.09 : curious ? -0.065 : 0
    const careSpread = careAccent && options.careKind === 'cat' ? 0.08 * careAccent
      : careAccent && (options.careKind === 'wand' || options.careKind === 'yarn') ? -0.07 * careAccent
        : careAccent && options.careKind === 'feed' ? 0.035 * careAccent : 0
    ear.rotation.z = ear.userData.baseRotationZ + side * (spread + careSpread + twitch * 0.055)
  })
}
