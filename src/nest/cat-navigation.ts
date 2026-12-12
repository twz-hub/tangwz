import type { CatRoutineActivity, CatRoutineSample } from './cat-routine.ts'

export type CatNavigationPose = 'sit' | 'walk' | 'jump' | 'lie' | 'stretch' | 'window-look'
export interface CatNavigationSample {
  position: { x: number; y: number; z: number }
  yaw: number
  pose: CatNavigationPose
  /** Continuous leg cycle in radians; never based on wall time. */
  gait: number
  poseBlend: number
  shadow: boolean
  support: 'sofa' | 'floor' | 'air'
  supportY: number
  /** Present only after a routine hold reaches a supported stationary stage. */
  routineActivity?: CatRoutineActivity
}
export interface CatNavigationOptions {
  active: boolean
  reducedMotion?: boolean
  lowPerformance?: boolean
  reaction?: boolean
  routine?: CatRoutineSample
}
export function canAnimateCat(options: CatNavigationOptions): boolean {
  return options.active && !options.reducedMotion && !options.lowPerformance && !options.reaction
}

type Point = readonly [number, number, number]
interface Stage { from: Point; to: Point; seconds: number; pose: CatNavigationPose; yaw: number; nextYaw?: number }
const SOFA: Point = [-0.56, 0.61, 1.49]
const RUG: Point = [-0.56, 0.05, 0.65]
const RUG_EDGE: Point = [1.2, 0.05, 0.65]
const FLOOR_EDGE: Point = [1.2, 0.012, 0.65]
const AISLE: Point = [1.45, 0.012, 0.65]
const LIFT_SOFA: Point = [-0.56, 1.03, 1.49]
const LIFT_RUG: Point = [-0.56, 1.03, 0.65]
const smooth = (x: number): number => x * x * (3 - 2 * x)
const mix = (a: number, b: number, t: number): number => a + (b - a) * t

/** Authored, bounded route. The window is observed from the clear east aisle;
 * the bed, blanket edge and window sill are deliberately never traversed.
 * Jump clearance is symmetric: lift above the entire sofa before translating,
 * and land only after the full cat footprint clears its front edge (both ways).
 */
export class CatNavigationController {
  private readonly stages: Stage[]
  private index = 0
  private time = 0
  private readonly sample: CatNavigationSample = {
    position: { x: SOFA[0], y: SOFA[1], z: SOFA[2] }, yaw: Math.PI,
    pose: 'sit', gait: 0, poseBlend: 0, shadow: true, support: 'sofa', supportY: 0.61,
  }
  constructor(seed = 1) {
    let state = Number.isFinite(seed) ? seed >>> 0 : 1
    const rest = (): number => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return 4 + state / 4294967296 * 4
    }
    const stage = (from: Point, to: Point, seconds: number, pose: CatNavigationPose, yaw: number, nextYaw?: number): Stage =>
      ({ from, to, seconds, pose, yaw, nextYaw })
    this.stages = [
      stage(SOFA, SOFA, rest() + 5, 'sit', Math.PI),
      stage(SOFA, LIFT_SOFA, 0.5, 'jump', Math.PI),
      stage(LIFT_SOFA, LIFT_RUG, 0.8, 'jump', Math.PI),
      stage(LIFT_RUG, RUG, 0.65, 'jump', Math.PI),
      stage(RUG, RUG, rest(), 'stretch', Math.PI),
      stage(RUG, RUG, 0.7, 'sit', Math.PI, Math.PI / 2),
      stage(RUG, RUG_EDGE, 5, 'walk', Math.PI / 2),
      stage(RUG_EDGE, FLOOR_EDGE, 0.3, 'walk', Math.PI / 2),
      stage(FLOOR_EDGE, AISLE, 1, 'walk', Math.PI / 2),
      stage(AISLE, AISLE, 0.7, 'sit', Math.PI / 2, Math.PI),
      stage(AISLE, AISLE, rest() + 3, 'window-look', Math.PI),
      stage(AISLE, AISLE, rest(), 'lie', Math.PI),
      stage(AISLE, AISLE, 0.7, 'sit', Math.PI, Math.PI * 1.5),
      stage(AISLE, FLOOR_EDGE, 1, 'walk', Math.PI * 1.5),
      stage(FLOOR_EDGE, RUG_EDGE, 0.3, 'walk', Math.PI * 1.5),
      stage(RUG_EDGE, RUG, 5, 'walk', Math.PI * 1.5),
      stage(RUG, RUG, 0.7, 'sit', Math.PI * 1.5, Math.PI * 2),
      stage(RUG, LIFT_RUG, 0.65, 'jump', Math.PI * 2),
      stage(LIFT_RUG, LIFT_SOFA, 0.8, 'jump', Math.PI * 2),
      // Turn above the pillows, not while descending through their volume.
      stage(LIFT_SOFA, LIFT_SOFA, 0.7, 'jump', Math.PI * 2, Math.PI * 3),
      stage(LIFT_SOFA, SOFA, 0.5, 'jump', Math.PI * 3),
    ]
  }
  /** Reused output; callers retaining samples must copy position and scalar values. */
  getSample(): CatNavigationSample { return this.sample }

  /** A seated pose alone is not enough: route turns also use 'sit'. */
  isStationarySit(): boolean {
    const stage = this.stages[this.index]!
    return stage.pose === 'sit' && stage.from === stage.to && stage.nextYaw === undefined
  }

  update(dt: number, options: CatNavigationOptions): CatNavigationSample {
    if (!canAnimateCat(options) || !Number.isFinite(dt) || dt <= 0) return this.sample
    // A suspended tab cannot fast-forward through the house on its next frame.
    let remaining = Math.min(dt, 0.25)
    while (remaining > 0) {
      const stage = this.stages[this.index]!
      // A clock boundary is not a movement gate: finish the authored jump/walk
      // chain and turns before resting. Never invent a shortcut to a bed/bowl.
      if (options.routine?.hold && stage.pose !== 'jump' &&
        stage.from === stage.to && stage.nextYaw === undefined) break
      const step = Math.min(remaining, stage.seconds - this.time)
      this.time += step
      remaining -= step
      if (this.time >= stage.seconds) {
        this.index = (this.index + 1) % this.stages.length
        this.time = 0
      }
    }
    const stage = this.stages[this.index]!
    const p = smooth(this.time / stage.seconds)
    const position = this.sample.position
    position.x = mix(stage.from[0], stage.to[0], p)
    position.y = mix(stage.from[1], stage.to[1], p)
    position.z = mix(stage.from[2], stage.to[2], p)
    this.sample.yaw = mix(stage.yaw, stage.nextYaw ?? stage.yaw, p)
    this.sample.pose = stage.pose
    this.sample.gait = this.time * 8
    this.sample.poseBlend = smooth(Math.min(1, this.time / 0.35, (stage.seconds - this.time) / 0.35))
    // Project the receiver below the root; no airborne/floating contact blob.
    this.sample.supportY = position.z > 1.05 ? 0.61 : position.x < 1.2 ? 0.0425 : 0.012
    this.sample.support = stage.pose === 'jump' ? 'air' : position.z > 1.05 ? 'sofa' : 'floor'
    this.sample.shadow = true
    delete this.sample.routineActivity
    if (options.routine?.hold && this.sample.support !== 'air' &&
      stage.from === stage.to && stage.nextYaw === undefined) {
      this.sample.routineActivity = options.routine.activity
      this.sample.pose = options.routine.activity === 'sleep' ? 'lie' : 'sit'
      this.sample.poseBlend = 1
    }
    return this.sample
  }
}
