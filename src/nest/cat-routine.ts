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
