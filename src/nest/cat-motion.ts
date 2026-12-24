import type { RoomCore } from './build-room.ts'
import type { CatLocomotionRig } from './build-cat.ts'
import type { CatNavigationSample } from './cat-navigation.ts'
import type { CatRoutineSample } from './cat-routine.ts'

/** Animation pivots supplied by buildRoom/buildCat; no scene or renderer is required. */
export type CatMotionRig = Pick<RoomCore,
  'cat' | 'catHead' | 'catTail' | 'catEyes' | 'catPaw' | 'catEars'>

function wave(t: number, frequency: number): number {
  // Reduce before multiplying, so even very large finite timestamps remain finite.
  return Math.sin((t % (2 * Math.PI / frequency)) * frequency)
}

function ease(value: number): number {
  return value * value * (3 - 2 * value)
}

/** A closed C1 pulse; optional fast attack/hold, including negative time. */
function pulse(t: number, period: number, start: number, duration: number, attack = 0.5, hold = 0): number {
  const phase = ((t % period) + period) % period
  if (phase <= start || phase >= start + duration) return 0
  const progress = (phase - start) / duration
  return ease(Math.min(progress / attack, (1 - progress) / (1 - attack - hold), 1))
}

/** Dwell at each end of a nuzzle instead of reversing every part like a metronome. */
function nuzzleWave(t: number): number {
  const value = wave(t, 3)
  return value * (1.5 - 0.5 * value * value)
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

  // The body reacts first; eased attention softens the head/paw entry and release.
  // Phase offsets supply follow-through without remembering a previous frame.
  const affection = ease(a)
  const nuzzle = motion ? nuzzleWave(time) : 0
  room.catHead.position.y = room.catHead.userData.baseY + affection * (0.012 + nuzzle * 0.004)
  room.catHead.rotation.set(0, 0, affection * (0.20 + nuzzle * 0.035))

  const wag = motion
    ? wave(time, 1.8) * 0.085 * (1 - affection) + wave(time - 0.16, 6) * 0.23 * affection
    : 0
  // The curled tail pivots in the cushion plane, never lifts around Z.
  room.catTail.rotation.set(0, wag, 0)

  // Close in 100 ms, hold 60 ms, reopen over 160 ms with zero endpoint velocity.
  const blink = motion ? pulse(time, 5.2, 4.88, 0.32, 0.3125, 0.1875) : 0
  const eyesOpen = (1 - affection * 0.68) * (1 - blink)
  for (const eye of room.catEyes) eye.scale.y = eyesOpen

  const pawFollow = motion ? nuzzleWave(time - 0.12) : 0
  room.catPaw.rotation.x = -affection * (0.55 + pawFollow * 0.06)
  room.catPaw.rotation.z = motion ? affection * nuzzleWave(time - 0.2) * 0.055 : 0
  room.catEars.forEach((ear, index) => {
    const side = index % 2 === 0 ? -1 : 1
    const twitch = motion ? pulse(time, 7.4, 2.1 + index * 0.65, 0.36) : 0
    const flick = motion ? nuzzleWave(time - 0.08 - index * 0.04) * affection * 0.045 : 0
    ear.rotation.x = 0
    ear.rotation.z = ear.userData.baseRotationZ + side * (affection * 0.035 + twitch * 0.07) + flick
  })
}

/** Rig-local overlay. Call once after applyCatMotion, before pet/furniture poses.
 * Never changes root placement, orientation or scale. A frozen navigation sample
 * reproduces the same pose, including mid-stride/mid-jump, without advancing time.
 */
export function applyCatLocomotion(
  room: CatMotionRig & { catRig?: CatLocomotionRig }, sample: CatNavigationSample,
): void {
  const rig = room.catRig
  if (!rig) return
  const pawX = room.catPaw.rotation.x
  const pawZ = room.catPaw.rotation.z
  for (const part of [rig.torso, ...rig.forelegs, ...rig.hindlegs]) {
    part.position.fromArray(part.userData.basePosition)
    part.rotation.set(0, 0, 0)
    part.scale.set(1, 1, 1)
  }
  const blend = Number.isFinite(sample.poseBlend) ? Math.max(0, Math.min(1, sample.poseBlend)) : 0
  const walking = sample.pose === 'walk' ? blend : 0
  const lying = sample.pose === 'lie' ? blend : 0
  const stretching = sample.pose === 'stretch' ? Math.sin(blend * Math.PI / 2) : 0
  const jumping = sample.pose === 'jump' ? blend : 0
  const standing = Math.max(walking, jumping * 0.5)
  rig.torso.scale.set(1 - standing * 0.12, 1 - standing * 0.22 - lying * 0.38, 1 + standing * 0.3 + lying * 0.1)
  rig.torso.position.y += standing * 0.065 + stretching * 0.045
  rig.torso.rotation.x = stretching * 0.18
  room.catHead.position.y -= standing * 0.055 + lying * 0.18 + stretching * 0.03
  room.catHead.rotation.x += sample.pose === 'window-look' ? -0.22 * blend : lying * 0.12
  const phase = Number.isFinite(sample.gait) ? sample.gait : 0
  rig.forelegs.forEach((leg, index) => {
    const stride = Math.sin(phase + index * Math.PI) * walking
    leg.position.z += standing * 0.075 + stride * 0.035 + stretching * 0.055 + lying * 0.18
    // Lift only the swing foot; the opposing diagonal remains planted.
    leg.position.y += Math.max(0, stride) * 0.045
    leg.rotation.x = -Math.max(0, stride) * 0.2 - jumping * 0.25 - lying * 0.5
    // Rotating the paw forward raises its toe; keep the heel above the receiver.
    leg.position.y += (jumping * 0.25 + lying * 0.5) * 0.07
  })
  rig.hindlegs.forEach((leg, index) => {
    const stride = Math.sin(phase + (1 - index) * Math.PI) * walking
    leg.position.z -= standing * 0.095 + stride * 0.03
    leg.position.y += Math.max(0, stride) * 0.035
    leg.scale.y = 1 - lying * 0.18
  })
  room.catPaw.rotation.x += pawX
  room.catPaw.rotation.z += pawZ
}

/** Apply after base motion/locomotion and before higher-priority interactions.
 * Only a safely settled routine can sleep/feed; a schedule change in midair
 * cannot close the eyes or bend the head into a feeding pose. No root transform
 * or limb support is changed. The base sampler resets these channels each frame.
 */
export function applyCatRoutinePose(
  room: CatMotionRig, routine: CatRoutineSample, navigation: CatNavigationSample,
  t: number, motion: boolean,
): void {
  if (navigation.support === 'air' || navigation.routineActivity !== routine.activity ||
    navigation.poseBlend !== 1) return
  const time = Number.isFinite(t) ? t : 0
  if (routine.activity === 'sleep' && navigation.pose === 'lie') {
    // Quiet tail and a slow head tuck, not the awake sway or a whole-root bob.
    const tuck = motion ? pulse(time, 11, 3, 3, 0.35, 0.2) : 0
    room.catHead.position.y -= 0.006 + tuck * 0.004
    room.catHead.rotation.x += 0.04 + tuck * 0.025
    room.catTail.rotation.y *= 0.12
    for (const eye of room.catEyes) eye.scale.y *= 0.06
  } else if (routine.activity === 'feed' && navigation.pose === 'sit') {
    // Two unequal nibbles, then a sniff and a rest; no bowl or route is invented.
    const nibble = motion ? pulse(time, 4.8, 0.3, 0.54, 0.3, 0.1)
      + pulse(time, 4.8, 1.05, 0.46, 0.3, 0.1) * 0.7 : 0
    const sniff = motion ? pulse(time, 4.8, 2.4, 1.5, 0.25, 0.25) : 0
    room.catHead.rotation.x += 0.15 + nibble * 0.025 - sniff * 0.02
    room.catHead.rotation.y += sniff * 0.07
    room.catHead.position.y += sniff * 0.008 - nibble * 0.004
    room.catTail.rotation.y *= 0.45
    for (const eye of room.catEyes) eye.scale.y *= 0.8
  }
}
