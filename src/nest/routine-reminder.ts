import { CAT_ROUTINE_SCHEDULE, type CatRoutineSlot } from './cat-routine.ts'

export interface RoutineReminderState {
  readonly muted: boolean
  /** Snooze lasts for one local calendar slot, including a brief loss of the frame. */
  readonly snoozed: boolean
  readonly slotKey: number | null
  readonly weekday: number | null
  readonly slot: CatRoutineSlot | null
}

export type RoutineReminderAction = 'mute' | 'unmute' | 'snooze' | 'resume'

export function createRoutineReminderState(): RoutineReminderState {
  return Object.freeze({ muted: false, snoozed: false, slotKey: null, weekday: null, slot: null })
}

/** Scene snapshots only. Keep a single local day/slot key so a recycled Date,
 * duplicate state callbacks and the two adjacent night slots are unambiguous.
 * A missing frame removes all displayable information until a fresh sample. */
export function sampleRoutineReminder(
  state: RoutineReminderState, date: unknown, available: boolean, hidden = false,
): RoutineReminderState {
  let day: number, minute: number, weekday: number
  const clear = () => state.slot === null ? state : Object.freeze({ ...state, weekday: null, slot: null })
  if (available !== true || hidden !== false) return clear()
  try {
    if (!Number.isFinite(Date.prototype.getTime.call(date))) return clear()
    day = (Date.prototype.getFullYear.call(date) * 12 + Date.prototype.getMonth.call(date)) * 31 + Date.prototype.getDate.call(date)
    weekday = Date.prototype.getDay.call(date)
    minute = Date.prototype.getHours.call(date) * 60 + Date.prototype.getMinutes.call(date)
  } catch { return clear() }
  const slot = CAT_ROUTINE_SCHEDULE.find(item => minute >= item.startMinute && minute < item.endMinute)
  if (!slot) return clear()
  const slotKey = day * 1440 + slot.startMinute
  // An out-of-order frame must not clear a snooze or present a past slot.
  if (state.slotKey !== null && slotKey < state.slotKey) return clear()
  if (state.slotKey === slotKey && state.slot === slot) return state
  return Object.freeze({ muted: state.muted, snoozed: state.snoozed && state.slotKey === slotKey, slotKey, weekday, slot })
}

/** Explicit commands are idempotent. Nothing is queued for later delivery. */
export function changeRoutineReminder(state: RoutineReminderState, action: unknown): RoutineReminderState {
  if (!state.slot) return state
  switch (action) {
    case 'mute': return state.muted ? state : Object.freeze({ ...state, muted: true, snoozed: false })
    case 'unmute': return state.muted ? Object.freeze({ ...state, muted: false }) : state
    case 'snooze': return state.muted || state.snoozed ? state : Object.freeze({ ...state, snoozed: true })
    case 'resume': return state.snoozed ? Object.freeze({ ...state, snoozed: false }) : state
    default: return state
  }
}
