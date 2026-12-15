import { CAT_ROUTINE_SCHEDULE, type CatRoutineSlot } from './cat-routine.ts'

export const ROUTINE_REMINDER_ADVANCE_OPTIONS = Object.freeze([0, 5, 10] as const)
type RoutineReminderAdvance = typeof ROUTINE_REMINDER_ADVANCE_OPTIONS[number]

export interface RoutineReminderState {
  readonly muted: boolean
  readonly advanceMinutes: RoutineReminderAdvance
  /** Snooze lasts for one local calendar slot, including a brief loss of the frame. */
  readonly snoozed: boolean
  readonly slotKey: number | null
  /** Latest target consumed, including silent baselines and dismissed notices. */
  readonly notifiedKey: number | null
  readonly weekday: number | null
  readonly slot: CatRoutineSlot | null
}

export type RoutineReminderAction = 'mute' | 'unmute' | 'snooze' | 'resume' | RoutineReminderAdvance

export const ROUTINE_REMINDER_HISTORY_LIMIT = 5
export interface RoutineReminderHistoryEntry {
  readonly key: number
  readonly dateLabel: string
  readonly timeLabel: string
  readonly label: string
  readonly advanceMinutes: RoutineReminderAdvance
}
export type RoutineReminderHistory = readonly RoutineReminderHistoryEntry[]

export function createRoutineReminderHistory(): RoutineReminderHistory {
  return Object.freeze([])
}

function normalizeHistoryEntry(value: unknown): RoutineReminderHistoryEntry | null {
  if (!value || typeof value !== 'object') return null
  const entry = value as RoutineReminderHistoryEntry
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(entry.dateLabel)
  const target = CAT_ROUTINE_SCHEDULE.find(slot => slot.timeLabel === entry.timeLabel && slot.label === entry.label)
  if (!match || !target || !Number.isSafeInteger(entry.key) || !ROUTINE_REMINDER_ADVANCE_OPTIONS.includes(entry.advanceMinutes)) return null
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3])
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]
  const dayKey = (year * 12 + month - 1) * 31 + day
  if (!daysInMonth || day < 1 || day > daysInMonth || entry.key !== dayKey * 1440 + target.startMinute) return null
  return Object.freeze({
    key: entry.key,
    dateLabel: entry.dateLabel,
    timeLabel: target.timeLabel,
    label: target.label,
    advanceMinutes: entry.advanceMinutes,
  })
}

/** Earliest local minute consistent with a retained reminder, not its delivery timestamp. */
export function routineReminderWindowStart(value: unknown): number | null {
  const entry = normalizeHistoryEntry(value)
  if (!entry) return null
  const target = entry.key % 1440
  const start = target - entry.advanceMinutes
  return start >= 360 && target < 1320 ? start : null
}

/** Reuse the live transition rule: silent baselines can never become history. */
export function recordRoutineReminder(
  history: RoutineReminderHistory, previous: RoutineReminderState, date: unknown,
): RoutineReminderHistory {
  if (!Array.isArray(history) || previous.muted || previous.snoozed
    || !CAT_ROUTINE_SCHEDULE.includes(previous.slot!)
    || !ROUTINE_REMINDER_ADVANCE_OPTIONS.includes(previous.advanceMinutes)) return history
  const state = sampleRoutineReminder(previous, date, true)
  if (!routineReminderText(previous, state) || state.notifiedKey === null || !Number.isSafeInteger(state.notifiedKey)) return history
  const target = state.advanceMinutes
    ? CAT_ROUTINE_SCHEDULE.find(item => item.startMinute === state.slot!.endMinute)!
    : state.slot!
  let year: number, month: number, day: number
  try {
    if (!Number.isFinite(Date.prototype.getTime.call(date))) return history
    year = Date.prototype.getFullYear.call(date)
    month = Date.prototype.getMonth.call(date) + 1
    day = Date.prototype.getDate.call(date)
  } catch { return history }
  const existing = history.map(normalizeHistoryEntry).filter((entry): entry is RoutineReminderHistoryEntry => !!entry)
  if (existing.some(entry => entry.key === state.notifiedKey)) return history
  const entry = Object.freeze({
    key: state.notifiedKey,
    dateLabel: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    timeLabel: target.timeLabel,
    label: target.label,
    advanceMinutes: state.advanceMinutes,
  })
  return Object.freeze([entry, ...existing].slice(0, ROUTINE_REMINDER_HISTORY_LIMIT))
}

export function createRoutineReminderState(): RoutineReminderState {
  return Object.freeze({ muted: false, advanceMinutes: 0, snoozed: false, slotKey: null, notifiedKey: null, weekday: null, slot: null })
}

/** Keep the real calendar slot even when the reminder is for the following one.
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
  if (state.slotKey !== null && slotKey < state.slotKey) return clear()

  // All lead times fit inside the shortest slot. Both the frame and the target
  // must be outside quiet hours. Identify a whole window by its fixed boundary.
  const boundary = state.advanceMinutes ? slot.endMinute : slot.startMinute
  const key = day * 1440 + boundary
  const due = minute >= 360 && minute < 1320 && boundary < 1320 && minute >= boundary - state.advanceMinutes
  const notifiedKey = due && (state.notifiedKey === null || key > state.notifiedKey) ? key : state.notifiedKey
  if (state.slotKey === slotKey && state.slot === slot && state.notifiedKey === notifiedKey) return state
  return Object.freeze({ ...state, snoozed: state.snoozed && state.slotKey === slotKey, slotKey, notifiedKey, weekday, slot })
}

/** Compare consecutive live samples. The caller clears the bubble on invalidation. */
export function routineReminderText(previous: RoutineReminderState, next: RoutineReminderState): string {
  if (!previous.slot || !next.slot || next.muted || next.snoozed || previous.notifiedKey === next.notifiedKey) return ''
  const current = next.slot
  const target = next.advanceMinutes ? CAT_ROUTINE_SCHEDULE.find(item => item.startMinute === current.endMinute) : current
  const quiet = target && (target.startMinute >= 1320 || target.startMinute < 360)
  return target && !quiet ? `${next.advanceMinutes ? '即将开始 · ' : ''}${target.timeLabel} · ${target.label}` : ''
}

/** Explicit commands are idempotent. Nothing is queued for later delivery. */
export function changeRoutineReminder(state: RoutineReminderState, action: unknown): RoutineReminderState {
  if (!state.slot) return state
  const minutes = ROUTINE_REMINDER_ADVANCE_OPTIONS.find(value => value === action)
  if (minutes !== undefined && state.advanceMinutes !== minutes) {
    return Object.freeze({ ...state, advanceMinutes: minutes })
  }
  switch (action) {
    case 'mute': return state.muted ? state : Object.freeze({ ...state, muted: true, snoozed: false })
    case 'unmute': return state.muted ? Object.freeze({ ...state, muted: false }) : state
    case 'snooze': return state.muted || state.snoozed ? state : Object.freeze({ ...state, snoozed: true })
    case 'resume': return state.snoozed ? Object.freeze({ ...state, snoozed: false }) : state
    default: return state
  }
}
