import type { CatBehavior, CatMood } from './types.ts'
import type { RoomWeatherSample } from './room-weather.ts'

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

export interface CatRoutineSlot {
  readonly startMinute: number
  readonly endMinute: number
  readonly timeLabel: string
  readonly label: string
  readonly activity: CatRoutineActivity
}

// One immutable table for the frame sampler and the read-only routine panel.
// Diary slots retain these authored boundaries plus the shared 19:00 daylight edge.
export const CAT_ROUTINE_SCHEDULE: readonly CatRoutineSlot[] = Object.freeze([
  { startMinute: 0, endMinute: 360, timeLabel: '00:00–06:00', label: '夜间休息', activity: 'sleep' },
  { startMinute: 360, endMinute: 420, timeLabel: '06:00–07:00', label: '醒来巡视', activity: 'wake' },
  { startMinute: 420, endMinute: 440, timeLabel: '07:00–07:20', label: '早餐姿态', activity: 'feed' },
  { startMinute: 440, endMinute: 600, timeLabel: '07:20–10:00', label: '晨间玩耍', activity: 'play' },
  { startMinute: 600, endMinute: 960, timeLabel: '10:00–16:00', label: '午间小睡', activity: 'sleep' },
  { startMinute: 960, endMinute: 1080, timeLabel: '16:00–18:00', label: '醒来整理', activity: 'wake' },
  { startMinute: 1080, endMinute: 1100, timeLabel: '18:00–18:20', label: '晚餐姿态', activity: 'feed' },
  { startMinute: 1100, endMinute: 1260, timeLabel: '18:20–21:00', label: '晚间玩耍', activity: 'play' },
  { startMinute: 1260, endMinute: 1320, timeLabel: '21:00–22:00', label: '睡前巡视', activity: 'wake' },
  { startMinute: 1320, endMinute: 1440, timeLabel: '22:00–24:00', label: '夜间休息', activity: 'sleep' },
].map(slot => Object.freeze(slot as CatRoutineSlot)))

/** A modest daily rhythm in the visitor's local time, not a simulated hunger meter.
 * The caller supplies its frame Date (constructed with new Date()); this pure
 * sampler never reads the clock, random state, timers or storage itself.
 * Feeding is only a head/attention pose at an existing safe rest, not a new route.
 */
export function sampleCatRoutine(date: Date): CatRoutineSample {
  const minute = date.getHours() * 60 + date.getMinutes()
  if (Number.isFinite(minute)) {
    const localMinute = Math.max(0, Math.min(1439, Math.floor(minute)))
    for (const slot of CAT_ROUTINE_SCHEDULE) {
      if (localMinute >= slot.startMinute && localMinute < slot.endMinute) return ROUTINES[slot.activity]
    }
  }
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
  weather?: Readonly<RoomWeatherSample>,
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
  let behavior: CatBehavior = phase < 4 ? play ? 'play' : 'lookAround'
    : phase < 8 ? play ? 'lookAround' : 'groom' : phase < 12 ? 'idle' : play ? 'groom' : 'stretch'
  // Only the automatic, same-frame calendar illustration is supplied here, never
  // manual preview or room-light overrides. Authored rain invites washing and
  // watching; snow alternates quiet rest and grooming; summer clouds leave a
  // longer pause; autumn clouds invite a short seated bat at imagined leaves.
  // These are waking vignettes, not weather-driven sleep, hunger or new routes.
  const daylight = weather?.cycle?.daylight
  const linked = Number.isFinite(daylight) && daylight! > 0
  if (linked && phase >= 4) {
    if (weather?.kind === 'rain') behavior = phase < 8 ? 'groom' : phase < 12 ? 'idle' : 'lookAround'
    else if (weather?.kind === 'snow') behavior = phase < 8 ? 'idle' : phase < 12 ? 'groom' : 'stretch'
    else if (weather?.kind === 'cloud' && weather.season === 'summer') behavior = phase < 12 ? 'idle' : 'stretch'
    else if (weather?.kind === 'cloud' && weather.season === 'autumn') behavior = phase < 8 ? 'lookAround' : phase < 12 ? 'idle' : 'play'
  }
  return { behavior, mood: behavior === 'play' ? 'playful' : behavior === 'lookAround' ? 'curious' : 'calm',
    blend: envelope((phase % 4) / 4) * (play ? 0.75 : 0.55) }
}
