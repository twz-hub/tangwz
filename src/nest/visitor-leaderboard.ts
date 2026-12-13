/** Anonymous memory wins for this page visit only. The owner holds state in memory. */
export const VISITOR_LEADERBOARD_LIMIT = 5
export const VISITOR_LEADERBOARD_MAX_MOVES = 10000
export interface VisitorLeaderboardInput {
  readonly challenge: 'memory'
  readonly moves: number
}
export interface VisitorLeaderboardEntry extends VisitorLeaderboardInput {
  /** Visit-local ordinal, not an identity, timestamp or persisted game identifier. */
  readonly round: number
}
export interface VisitorLeaderboardState {
  readonly entries: readonly VisitorLeaderboardEntry[]
  readonly nextRound: number
}

/** Exact own data fields only: never coerce text/names, retain extras or invoke accessors. */
function exactFields(value: unknown, fields: readonly string[]): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const keys = Reflect.ownKeys(value)
  return keys.length === fields.length && fields.every(field => {
    const descriptor = Object.getOwnPropertyDescriptor(value, field)
    return !!descriptor && 'value' in descriptor
  })
}
function validMoves(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 4 && value <= VISITOR_LEADERBOARD_MAX_MOVES
}
export function isVisitorLeaderboardScore(value: unknown): value is VisitorLeaderboardInput {
  return exactFields(value, ['challenge', 'moves']) && value.challenge === 'memory' && validMoves(value.moves)
}
export function isVisitorLeaderboardState(value: unknown): value is VisitorLeaderboardState {
  if (!exactFields(value, ['entries', 'nextRound']) || !Array.isArray(value.entries)
    || value.entries.length > VISITOR_LEADERBOARD_LIMIT || typeof value.nextRound !== 'number'
    || !Number.isSafeInteger(value.nextRound) || value.nextRound < 1) return false
  let previous = 0
  // Array.every would accept sparse holes; descriptors also exclude element accessors.
  for (let index = 0; index < value.entries.length; index++) {
    const descriptor = Object.getOwnPropertyDescriptor(value.entries, String(index))
    if (!descriptor || !('value' in descriptor)) return false
    const entry: unknown = descriptor.value
    if (!exactFields(entry, ['challenge', 'moves', 'round']) || entry.challenge !== 'memory' || !validMoves(entry.moves)
      || typeof entry.round !== 'number' || !Number.isSafeInteger(entry.round)
      || entry.round <= previous || entry.round >= value.nextRound) return false
    previous = entry.round
  }
  return true
}
function snapshot(entries: readonly VisitorLeaderboardEntry[], nextRound: number): VisitorLeaderboardState {
  return Object.freeze({
    entries: Object.freeze(entries.map(entry => Object.freeze({ challenge: entry.challenge, moves: entry.moves, round: entry.round }))),
    nextRound,
  })
}
export function createVisitorLeaderboardState(): VisitorLeaderboardState {
  return snapshot([], 1)
}
/** Owner forwards each REAL completed memory win once, never menu/start/open events.
 * Invalid values are no-ops, not clamped. Identical wins remain distinct anonymous attempts.
 * Only the five most recent wins remain; ordinal allocation is bounded to safe integers.
 */
export function recordVisitorLeaderboardScore(state: VisitorLeaderboardState, input: unknown): VisitorLeaderboardState {
  if (!isVisitorLeaderboardState(state) || !isVisitorLeaderboardScore(input) || state.nextRound >= Number.MAX_SAFE_INTEGER) return state
  const entry: VisitorLeaderboardEntry = { challenge: 'memory', moves: input.moves, round: state.nextRound }
  return snapshot([...state.entries, entry].slice(-VISITOR_LEADERBOARD_LIMIT), state.nextRound + 1)
}
/** Fewer attempts rank first, with earlier anonymous round first for ties. Never mutates state. */
export function visitorLeaderboardScores(state: unknown): readonly VisitorLeaderboardEntry[] {
  if (!isVisitorLeaderboardState(state)) return Object.freeze([])
  return Object.freeze([...state.entries]
    .sort((a, b) => a.moves - b.moves || a.round - b.round)
    .map(entry => Object.freeze({ challenge: entry.challenge, moves: entry.moves, round: entry.round })))
}
/** Explicit owner reset also restarts anonymous numbering; no other progress is touched. */
export function clearVisitorLeaderboard(state: VisitorLeaderboardState): VisitorLeaderboardState {
  return isVisitorLeaderboardState(state) && state.entries.length === 0 && state.nextRound === 1 ? state : createVisitorLeaderboardState()
}
