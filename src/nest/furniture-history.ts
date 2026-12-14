import { isFurnitureLayoutId, type FurnitureLayoutId } from './furniture-editor.ts'

/** Bounded session-only history of accepted preset IDs, never coordinates or unlocks. */
export interface FurnitureHistory {
  readonly past: readonly FurnitureLayoutId[]
  readonly current: FurnitureLayoutId
  readonly future: readonly FurnitureLayoutId[]
}
export type FurnitureHistoryDirection = 'undo' | 'redo'
export const FURNITURE_HISTORY_LIMIT = 8

function state(past: readonly FurnitureLayoutId[], current: FurnitureLayoutId, future: readonly FurnitureLayoutId[]): FurnitureHistory {
  return Object.freeze({ past: Object.freeze([...past]), current, future: Object.freeze([...future]) })
}
export function createFurnitureHistory(current: FurnitureLayoutId): FurnitureHistory {
  return state([], current, [])
}
export function recordFurnitureHistory(history: FurnitureHistory, next: FurnitureLayoutId): FurnitureHistory {
  if (!isFurnitureLayoutId(next) || next === history.current) return history
  return state([...history.past, history.current].slice(-FURNITURE_HISTORY_LIMIT), next, [])
}
export function furnitureHistoryTarget(history: FurnitureHistory, direction: FurnitureHistoryDirection): FurnitureLayoutId | null {
  return direction === 'undo' ? history.past.at(-1) ?? null : direction === 'redo' ? history.future.at(-1) ?? null : null
}
/** Called only after a separate trusted confirmation against the same current selection. */
export function stepFurnitureHistory(history: FurnitureHistory, direction: FurnitureHistoryDirection, current: FurnitureLayoutId): FurnitureHistory | null {
  const target = furnitureHistoryTarget(history, direction)
  if (!target || history.current !== current) return null
  return direction === 'undo'
    ? state(history.past.slice(0, -1), target, [...history.future, current].slice(-FURNITURE_HISTORY_LIMIT))
    : state([...history.past, current].slice(-FURNITURE_HISTORY_LIMIT), target, history.future.slice(0, -1))
}
