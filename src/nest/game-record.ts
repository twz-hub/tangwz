/** One browser-local aggregate, separate from canonical v1 achievements and visit rankings. */
export const GAME_RECORD_KEY = 'tangwz:nest-game-best'
export const GAME_RECORD_MAX_BYTES = 128
export const GAME_RECORD_MAX_MOVES = 10000
export interface GameRecord {
  readonly version: 1
  readonly memoryBestMoves: number | null
}

export function createGameRecord(): GameRecord {
  return Object.freeze({ version: 1, memoryBestMoves: null })
}
/** Caller must first establish a real completed round in its current modal/scene session. */
export function isMemoryWinScore(game: unknown, moves: unknown): moves is number {
  return game === 'memory' && typeof moves === 'number' && Number.isSafeInteger(moves)
    && moves >= 4 && moves <= GAME_RECORD_MAX_MOVES
}
export function isGameRecord(value: unknown): value is GameRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const keys = Reflect.ownKeys(value)
  if (keys.length !== 2 || !['version', 'memoryBestMoves'].every(key => {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    return !!descriptor && 'value' in descriptor
  })) return false
  const record = value as GameRecord
  return record.version === 1 && (record.memoryBestMoves === null || isMemoryWinScore('memory', record.memoryBestMoves))
}
export function parseGameRecord(raw: string | null | undefined): GameRecord {
  if (typeof raw !== 'string' || raw.length > GAME_RECORD_MAX_BYTES
    || new TextEncoder().encode(raw).byteLength > GAME_RECORD_MAX_BYTES) return createGameRecord()
  try {
    const value: unknown = JSON.parse(raw)
    if (isGameRecord(value)) return Object.freeze({ version: 1, memoryBestMoves: value.memoryBestMoves })
  } catch { /* Corrupt storage cannot prevent playing. */ }
  return createGameRecord()
}
/** Never serialize caller extras, round state, identity, text or achievement flags. */
export function serializeGameRecord(state: GameRecord): string {
  return JSON.stringify(isGameRecord(state)
    ? { version: 1, memoryBestMoves: state.memoryBestMoves }
    : createGameRecord())
}
/** Challenge scores are session-only; the canonical record remains memory-four-pairs only. */
export function isMemoryChallengeScore(game: unknown, moves: unknown): moves is number {
  return game === 'memory-challenge' && typeof moves === 'number' && Number.isSafeInteger(moves)
    && moves >= 6 && moves <= 24
}
export function recordGameWin(state: GameRecord, game: unknown, moves: unknown): GameRecord {
  if (!isGameRecord(state) || !isMemoryWinScore(game, moves)
    || (state.memoryBestMoves !== null && moves >= state.memoryBestMoves)) return state
  return Object.freeze({ version: 1, memoryBestMoves: moves })
}
/** Only explicit confirmed owner reset; independent of achievements and visit leaderboard. */
export function clearGameRecord(state: GameRecord): GameRecord {
  return isGameRecord(state) && state.memoryBestMoves === null ? state : createGameRecord()
}
