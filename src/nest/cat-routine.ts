import type { CatBehavior, CatMood } from './types.ts'

export type CatPresentationCue = 'rest' | 'observe' | 'play' | 'feed' | 'pet' | 'after-feed' | 'after-play'
export type CatCareKind = 'cat' | 'feed' | 'wand' | 'yarn'
export interface CatPresentationSnapshot {
  readonly available: boolean
  readonly routine: CatRoutineActivity
  readonly behavior: CatBehavior
  readonly mood: CatMood
  readonly cause: 'routine' | 'interaction' | 'aftercare'
  readonly cue: CatPresentationCue | null
}

export interface CatAftercare {
  readonly behavior: CatBehavior
  readonly mood: CatMood
  readonly cue: CatPresentationCue
}
const AFTERCARE: Readonly<Record<CatCareKind, CatAftercare>> = Object.freeze({
  cat: Object.freeze({ behavior: 'idle', mood: 'affectionate', cue: 'pet' }),
  feed: Object.freeze({ behavior: 'groom', mood: 'calm', cue: 'after-feed' }),
  wand: Object.freeze({ behavior: 'lookAround', mood: 'playful', cue: 'after-play' }),
  yarn: Object.freeze({ behavior: 'lookAround', mood: 'playful', cue: 'after-play' }),
})

/** Presentation only: no care meter, completion event, clock read or retained log. */
export function sampleCatAftercare(kind: unknown, ageSeconds: number): CatAftercare | null {
  return typeof kind === 'string' && Object.hasOwn(AFTERCARE, kind)
    && Number.isFinite(ageSeconds) && ageSeconds >= 2.4 && ageSeconds < 10
    ? AFTERCARE[kind as CatCareKind] : null
}

/** A bounded accent for existing indoor window light, never domestic baselines. */
export function catPresentationWindowScale(cue: CatPresentationCue | null): number {
  switch (cue) {
    case 'rest': return 0.76
    case 'pet': return 0.9
    case 'feed': return 0.94
    case 'after-feed': return 0.88
    case 'play': return 1.04
    case 'after-play': return 1.1
    default: return 1
  }
}

export type CatRoutineActivity = 'sleep' | 'wake' | 'play' | 'feed'
export interface CatRoutineSample {
  readonly activity: CatRoutineActivity
  readonly behavior: 'sleep' | 'lookAround' | 'play' | 'idle'
  /** Ask navigation to stop at its next supported, stationary route stage. */
  readonly hold: boolean
}

const ROUTINES: Readonly<Record<CatRoutineActivity, CatRoutineSample>> = Object.freeze({
  sleep: Object.freeze({ activity: 'sleep', behavior: 'sleep', hold: true }),
  wake: Object.freeze({ activity: 'wake', behavior: 'lookAround', hold: false }),
  play: Object.freeze({ activity: 'play', behavior: 'play', hold: false }),
  feed: Object.freeze({ activity: 'feed', behavior: 'idle', hold: true }),
})

/** A modest daily rhythm in the visitor's local time, not a simulated hunger meter.
 * The caller supplies its frame Date (constructed with new Date()); this pure
 * sampler never reads the clock, random state, timers or storage itself.
 * Feeding is only a head/attention pose at an existing safe rest, not a new route.
 */
export function sampleCatRoutine(date: Date): CatRoutineSample {
  const minute = date.getHours() * 60 + date.getMinutes()
  if (!Number.isFinite(minute)) return ROUTINES.wake
  if (minute < 360 || minute >= 1320 || (minute >= 600 && minute < 960)) return ROUTINES.sleep
  if ((minute >= 420 && minute < 440) || (minute >= 1080 && minute < 1100)) return ROUTINES.feed
  if ((minute >= 440 && minute < 600) || (minute >= 1100 && minute < 1260)) return ROUTINES.play
  return ROUTINES.wake
}

export interface CatDailyBehaviorSample {
  readonly behavior: CatBehavior
  readonly mood: CatMood
  readonly blend: number
}

const smooth = (value: number): number => value * value * (3 - 2 * value)
function envelope(progress: number): number {
  return smooth(Math.max(0, Math.min(1, progress * 5, (1 - progress) * 5)))
}

/** Absolute daily vignette at existing supported rests. Wake hours alternate
 * surveying, grooming, quiet rest and stretching; play hours have short bouts
 * with pauses. Existing current-session aftercare influences the next vignette,
 * without extending the immediate reaction, progress or presentation light cue.
 * Date and care age are supplied by the owning frame; no clock or RNG is read.
 */
export function sampleCatDailyBehavior(
  date: Date, routine: CatRoutineSample, careKind: CatCareKind | null, careAge: number,
): CatDailyBehaviorSample {
  if (routine.hold) return { behavior: routine.behavior, mood: routine.activity === 'sleep' ? 'sleepy' : 'calm', blend: 0 }
  if (careKind && Number.isFinite(careAge) && careAge >= 10 && careAge < 18) {
    const progress = (careAge - 10) / 8
    const behavior = careKind === 'cat' ? 'groom' : careKind === 'feed' ? 'stretch' : 'groom'
    return { behavior, mood: 'calm', blend: envelope(progress) * 0.65 }
  }
  const seconds = date.getMinutes() * 60 + date.getSeconds() + date.getMilliseconds() / 1000
  const phase = Number.isFinite(seconds) ? ((seconds % 16) + 16) % 16 : 8
  const play = routine.activity === 'play'
  const behavior: CatBehavior = phase < 4 ? play ? 'play' : 'lookAround'
    : phase < 8 ? play ? 'lookAround' : 'groom' : phase < 12 ? 'idle' : play ? 'groom' : 'stretch'
  return { behavior, mood: behavior === 'play' ? 'playful' : behavior === 'lookAround' ? 'curious' : 'calm',
    blend: envelope((phase % 4) / 4) * (play ? 0.75 : 0.55) }
}
