import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as record from '../src/nest/game-record.ts'

const { GAME_RECORD_KEY: KEY, GAME_RECORD_MAX_BYTES: MAX_BYTES, GAME_RECORD_MAX_MOVES: MAX_MOVES,
  createGameRecord: empty, isGameRecord: valid, isMemoryWinScore: validWin,
  parseGameRecord: parse, serializeGameRecord: serialize, recordGameWin: win, clearGameRecord: clear } = record

test('game record is a single minimal local-only historical memory best', () => {
  assert.equal(KEY, 'tangwz:nest-game-best')
  assert.equal(MAX_BYTES, 128)
  assert.equal(MAX_MOVES, 10000)
  assert.deepEqual(empty(), { version: 1, memoryBestMoves: null })
  assert.ok(Object.isFrozen(empty()))
  assert.deepEqual(parse(serialize(empty())), empty())
  const best = win(empty(), 'memory', 7)
  assert.deepEqual(best, { version: 1, memoryBestMoves: 7 })
  assert.ok(Object.isFrozen(best))
  assert.equal(win(best, 'memory', 8), best, 'worse win does not replace best')
  assert.equal(win(best, 'memory', 7), best, 'ties are no-ops')
  assert.deepEqual(win(best, 'memory', 5), { version: 1, memoryBestMoves: 5 })
  assert.equal(clear(best).memoryBestMoves, null)
  const noRecord = empty()
  assert.equal(clear(noRecord), noRecord)
})

test('only bounded genuine memory win score shape can improve the best', () => {
  for (const moves of [4, 5, MAX_MOVES]) assert.equal(validWin('memory', moves), true)
  for (const game of ['sequence', 'memory-challenge', 'memory ', '__proto__', null, undefined]) assert.equal(validWin(game, 4), false)
  assert.equal(record.isMemoryChallengeScore('memory-challenge', 6), true)
  assert.equal(record.isMemoryChallengeScore('memory-challenge', 24), true)
  for (const moves of [5, 25, 6.5, '6', Number.MAX_SAFE_INTEGER]) assert.equal(record.isMemoryChallengeScore('memory-challenge', moves), false)
  assert.deepEqual(win(empty(), 'memory-challenge', 6), empty(), 'challenge never changes the historical four-pair best')
  assert.equal(serialize(empty()), '{"version":1,"memoryBestMoves":null}', 'persisted schema remains unchanged')
  for (const moves of [null, undefined, '4', true, 3, -1, 0, -0, 4.5, NaN, Infinity, MAX_MOVES + 1, Number.MAX_SAFE_INTEGER, 4n, new Number(4)]) {
    assert.equal(validWin('memory', moves), false)
    const emptyState = empty()
    assert.equal(win(emptyState, 'memory', moves), emptyState)
  }
  for (const input of [null, undefined, 'sequence', {}, { challenge: 'memory', moves: 4 }]) {
    const emptyState = empty()
    assert.equal(win(emptyState, input?.game, input?.moves), emptyState)
  }
})

test('parser accepts only exact canonical bounded envelopes and resets corrupt or oversized values', () => {
  assert.equal(valid(empty()), true)
  for (const raw of [null, undefined, '', '{', 'null', '[]', '"memory"',
    '{"version":2,"memoryBestMoves":4}', '{"version":1,"memoryBestMoves":3}',
    '{"version":1,"memoryBestMoves":10001}', '{"version":1,"memoryBestMoves":"4"}',
    '{"version":1,"memoryBestMoves":null,"name":"private"}',
    JSON.stringify({ version: 1, memoryBestMoves: 4 }).padEnd(MAX_BYTES + 1, ' '),
    JSON.stringify({ version: 1, memoryBestMoves: 4 }) + ' '.repeat(MAX_BYTES + 1)]) {
    assert.deepEqual(parse(raw), empty(), String(raw).slice(0, 80))
  }
  assert.equal(valid({ version: 1, memoryBestMoves: Number.NaN }), false)
  assert.equal(valid({ version: 1, memoryBestMoves: 4, identity: 'private' }), false)
  assert.equal(valid(Object.create(empty())), false)
  const getter = Object.defineProperty({ version: 1 }, 'memoryBestMoves', { get() { assert.fail('must not invoke accessor') } })
  assert.equal(valid(getter), false)
  const json = serialize({ version: 1, memoryBestMoves: 4, identity: 'private' })
  assert.equal(json, '{"version":1,"memoryBestMoves":null}')
  assert.doesNotMatch(json, /private|identity|cards|seed|achievement/i)
})

test('sequence and non-win completions never affect memory record; helpers perform no I/O', () => {
  const state = win(empty(), 'memory', 6)
  for (const [game, moves] of [['sequence', 1], ['memory', 3], ['memory', 10001], ['menu-opened', 4], [null, 4]]) {
    assert.equal(win(state, game, moves), state)
  }
  const source = readFileSync(new URL('../src/nest/game-record.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /localStorage|sessionStorage|indexedDB|fetch\(|sendBeacon|XMLHttpRequest|WebSocket|Date\(|setInterval|setTimeout/)
})
