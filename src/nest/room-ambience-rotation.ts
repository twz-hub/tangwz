import { isRoomAmbienceId, type RoomAmbienceId } from './room-ambience.ts'
import { ROOM_AMBIENCE_FAVORITES_LIMIT } from './room-ambience-favorites.ts'

export const ROOM_AMBIENCE_ROTATION_MINUTES = 5

export interface RoomAmbienceRotationState {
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

const paused: RoomAmbienceRotationState = Object.freeze({ paused: true, order: Object.freeze([]), lastMinute: null })

export function createRoomAmbienceRotationState(): RoomAmbienceRotationState { return paused }

export function pauseRoomAmbienceRotation(): RoomAmbienceRotationState { return paused }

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
export function resumeRoomAmbienceRotation(frame: RoomAmbienceRotationFrame): RoomAmbienceRotationState {
  const input = readFrame(frame)
  if (!input) return paused
  return Object.freeze({ paused: false, order: Object.freeze(input.order), lastMinute: input.minute })
}

/** Consume the returned state before requesting a scene change: the setter can
 * synchronously publish another sample. Advance from the actual preset, so a
 * rejected request cannot skip a favorite. A time jump yields at most one step. */
export function sampleRoomAmbienceRotation(
  state: RoomAmbienceRotationState, frame: RoomAmbienceRotationFrame,
): RoomAmbienceRotationStep {
  if (state.paused || state.lastMinute === null) return Object.freeze({ state: paused, candidate: null })
  const input = readFrame(frame)
  if (!input || state.order.length !== input.order.length
    || input.order.some((id, i) => state.order[i] !== id)) {
    return Object.freeze({ state: paused, candidate: null })
  }
  if (input.minute - state.lastMinute < ROOM_AMBIENCE_ROTATION_MINUTES) return Object.freeze({ state, candidate: null })
  const next = (input.order.indexOf(input.current) + 1) % input.order.length
  return Object.freeze({ state: Object.freeze({ ...state, lastMinute: input.minute }), candidate: input.order[next] })
}
