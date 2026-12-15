import { isRoomAmbienceId, type RoomAmbienceId } from './room-ambience.ts'
import { ROOM_AMBIENCE_FAVORITES_LIMIT } from './room-ambience-favorites.ts'

export const ROOM_AMBIENCE_ROTATION_MINUTES = 5
export const ROTATION_INTERVALS = Object.freeze([ROOM_AMBIENCE_ROTATION_MINUTES, 10, 15] as const)
export const ROTATION_DIRECTIONS = Object.freeze(['forward', 'reverse'] as const)
type Interval = typeof ROTATION_INTERVALS[number]
type Direction = typeof ROTATION_DIRECTIONS[number]
export type RotationChoice = Interval | Direction

export interface RoomAmbienceRotationState {
  readonly intervalMinutes: Interval
  readonly direction: Direction
  readonly paused: boolean
  readonly order: readonly RoomAmbienceId[]
  readonly lastMinute: number | null
}

export interface RoomAmbienceRotationFrame {
  readonly date?: Date
  readonly favorites: readonly RoomAmbienceId[]
  readonly current: RoomAmbienceId
  readonly available: boolean
  readonly hidden?: boolean
}

export interface RoomAmbienceRotationStep {
  readonly state: RoomAmbienceRotationState
  readonly candidate: RoomAmbienceId | null
}

const paused: RoomAmbienceRotationState = Object.freeze({
  paused: true, order: Object.freeze([]), lastMinute: null,
  intervalMinutes: ROOM_AMBIENCE_ROTATION_MINUTES, direction: 'forward',
})

export function createRoomAmbienceRotationState(): RoomAmbienceRotationState { return paused }

export function pauseRoomAmbienceRotation(state = paused): RoomAmbienceRotationState {
  return state.paused ? state : Object.freeze({ ...paused, intervalMinutes: state.intervalMinutes, direction: state.direction })
}

/** Changing the cadence revokes the old start, never the visitor's saved order. */
export function changeRotationChoice(state: RoomAmbienceRotationState, choice: unknown): RoomAmbienceRotationState {
  const intervalMinutes = ROTATION_INTERVALS.find(value => choice === value) ?? state.intervalMinutes
  const direction = ROTATION_DIRECTIONS.find(value => choice === value) ?? state.direction
  if (intervalMinutes === state.intervalMinutes && direction === state.direction) return state
  return Object.freeze({ ...paused, intervalMinutes, direction })
}

function readFrame(frame: RoomAmbienceRotationFrame) {
  if (frame?.available !== true || (frame.hidden !== undefined && frame.hidden !== false)) return null
  const { current, favorites } = frame
  if (!isRoomAmbienceId(current) || !Array.isArray(favorites)) return null
  const count = favorites.length
  if (count < 2 || count > ROOM_AMBIENCE_FAVORITES_LIMIT) return null
  // Read each ID once and never retain or iterate the caller's array.
  const order: RoomAmbienceId[] = []
  for (let i = 0; i < count; i++) {
    const id = favorites[i]
    if (!isRoomAmbienceId(id) || order.includes(id)) return null
    order.push(id)
  }
  try {
    const time = Date.prototype.getTime.call(frame.date)
    return Number.isFinite(time) ? { minute: Math.floor(time / 60_000), order, current } : null
  } catch { return null }
}

/** Only the owner’s explicit start/resume action can arm a new order. It never
 * requests a change on that frame, even after a long pause. */
export function resumeRoomAmbienceRotation(frame: RoomAmbienceRotationFrame, state = paused): RoomAmbienceRotationState {
  const input = readFrame(frame)
  if (!input) return pauseRoomAmbienceRotation(state)
  return Object.freeze({ ...state, paused: false, order: Object.freeze(input.order), lastMinute: input.minute })
}

/** Consume the returned state before requesting a scene change: the setter can
 * synchronously publish another sample. Advance from the actual preset, so a
 * rejected request cannot skip a favorite. A time jump yields at most one step. */
export function sampleRoomAmbienceRotation(
  state: RoomAmbienceRotationState, frame: RoomAmbienceRotationFrame,
): RoomAmbienceRotationStep {
  if (state.paused || state.lastMinute === null) return Object.freeze({ state: pauseRoomAmbienceRotation(state), candidate: null })
  const input = readFrame(frame)
  if (!input || state.order.length !== input.order.length
    || input.order.some((id, i) => state.order[i] !== id)) {
    return Object.freeze({ state: pauseRoomAmbienceRotation(state), candidate: null })
  }
  if (input.minute - state.lastMinute < state.intervalMinutes) return Object.freeze({ state, candidate: null })
  const current = state.order.indexOf(input.current)
  const count = state.order.length
  // From outside the list, start at the first favorite in the chosen direction.
  const next = state.direction === 'reverse' ? (Math.max(0, current) + count - 1) % count : (current + 1) % count
  return Object.freeze({ state: Object.freeze({ ...state, lastMinute: input.minute }), candidate: state.order[next]! })
}
