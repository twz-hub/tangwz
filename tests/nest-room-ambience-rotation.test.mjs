import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import {
  changeRotationChoice as change,
  createRoomAmbienceRotationState as create,
  ROTATION_DIRECTIONS,
  ROTATION_INTERVALS,
  pauseRoomAmbienceRotation as pause,
  resumeRoomAmbienceRotation as resume,
  ROOM_AMBIENCE_ROTATION_MINUTES as interval,
  sampleRoomAmbienceRotation as sample,
} from '../src/nest/room-ambience-rotation.ts'
import { sampleRoomAmbienceSuggestion } from '../src/nest/room-ambience-favorites.ts'

const at = minute => new Date(2026, 11, 31, 23, 55 + minute)
const frame = (minute, current = 'home', favorites = ['cinema', 'reading', 'home']) =>
  ({ date: at(minute), favorites, current, available: true })

test('favorites, suggestions, and frame callbacks cannot start rotation without explicit resume', () => {
  const paused = create()
  assert.ok(Object.isFrozen(paused))
  assert.ok(Object.isFrozen(paused.order))
  assert.equal(paused.paused, true)
  assert.equal(paused.lastMinute, null)
  for (const minute of [0, interval, 30, 600]) {
    const input = frame(minute)
    assert.ok(sampleRoomAmbienceSuggestion(input.date))
    const step = sample(paused, input)
    assert.equal(step.candidate, null)
    assert.equal(step.state, paused)
  }
  assert.equal(resume(frame(0)).paused, false)
  const src = readFileSync(new URL('../src/nest/room-ambience-rotation.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(src, /Date\.now\(|new Date\(\s*\)|setInterval|setTimeout|requestAnimationFrame|fetch\(|Storage|setRoomAmbience|sampleRoomAmbienceSuggestion/)
})

test('advance once per interval across midnight, in favorite order, based on the actual applied preset', () => {
  let state = resume(frame(0))
  assert.equal(interval, 5)
  for (let minute = 0; minute < interval; minute++) {
    const input = frame(minute)
    input.date.setSeconds(59, 999)
    const step = sample(state, input)
    assert.equal(step.candidate, null)
    assert.equal(step.state, state)
  }
  let elapsed = 0
  for (const [current, expected] of [['home', 'cinema'], ['cinema', 'reading'], ['reading', 'home']]) {
    elapsed += interval
    const step = sample(state, frame(elapsed, current))
    assert.equal(step.candidate, expected)
    assert.ok(Object.isFrozen(step))
    assert.ok(Object.isFrozen(step.state))
    state = step.state
    for (const duplicate of [current, expected]) {
      const replay = sample(state, frame(elapsed, duplicate))
      assert.equal(replay.candidate, null, 'duplicate callback including a synchronous scene setter callback')
      assert.equal(replay.state, state)
    }
  }
  const jump = sample(state, frame(elapsed + 600))
  assert.equal(jump.candidate, 'cinema', 'a large jump has no catch-up loop')
  assert.equal(sample(jump.state, frame(elapsed)).candidate, null, 'an old frame cannot repeat a step')
  assert.equal(sample(jump.state, frame(elapsed + 600 + interval)).candidate, 'cinema', 'a rejected request must not skip a favorite')
})

test('pause drops the baseline and explicit resume waits a full interval from its new scene frame', () => {
  const running = resume(frame(0))
  const stopped = pause()
  assert.equal(stopped.paused, true)
  assert.equal(running.paused, false)
  assert.equal(stopped.lastMinute, null)
  assert.equal(sample(stopped, frame(800)).candidate, null)
  const restarted = resume(frame(800))
  assert.equal(sample(restarted, frame(800)).candidate, null)
  assert.equal(sample(restarted, frame(800 + interval - 1)).candidate, null)
  assert.equal(sample(restarted, frame(800 + interval)).candidate, 'cinema')
})

test('a changed or missing favorite order pauses and resuming with an unfavorited current preset starts at the first favorite', () => {
  const running = resume(frame(0))
  for (const order of [['reading', 'home', 'cinema'], ['cinema', 'reading'], ['reading'], []]) {
    const step = sample(running, frame(interval, 'home', order))
    assert.equal(step.state.paused, true)
    assert.equal(step.candidate, null)
    assert.equal(sample(step.state, frame(90)).candidate, null)
  }
  const favorites = ['reading', 'cinema']
  const revised = resume(frame(0, 'home', favorites))
  assert.equal(sample(revised, frame(interval, 'home', favorites)).candidate, 'reading')
  assert.equal(sample(revised, frame(interval, 'cinema', favorites)).candidate, 'reading')
})

test('a validated saved combination is snapshotted as its own order and favorite fallback cannot override it', () => {
  const favorites = ['home', 'reading', 'cinema']
  const combo = ['cinema', 'reading']
  const input = { ...frame(0), favorites, order: combo }
  const running = resume(input)
  assert.equal(running.paused, false)
  assert.deepEqual(running.order, ['cinema', 'reading'])
  assert.equal(sample(running, { ...frame(interval), favorites, order: combo }).candidate, 'cinema',
    'an active preset outside the selected combination previews its first item')
  combo.reverse()
  favorites.splice(0, favorites.length, 'home', 'cinema')
  assert.deepEqual(running.order, ['cinema', 'reading'], 'the live state is a bounded immutable order snapshot')
  assert.equal(sample(running, { ...frame(interval), favorites: ['home', 'reading', 'cinema'], order: ['cinema', 'reading'] }).candidate, 'cinema')
  assert.equal(sample(running, { ...frame(interval), favorites: ['home', 'reading', 'cinema'], order: ['reading', 'cinema'] }).state.paused, true,
    'a combination reorder invalidates the captured playlist')
  assert.equal(resume({ ...frame(0), order: undefined }).paused, false, 'an omitted optional plan uses the existing favorites fallback')
  for (const order of [null, [], ['home'], ['home', 'home'], ['home', 'invalid'], ['home', 'reading', 'cinema', 'home']]) {
    assert.equal(resume({ ...frame(0), order }).paused, true, 'invalid explicit plans never fall back to unrelated favorites')
  }
})

test('unavailable or hidden scenes, invalid IDs and invalid dates cannot arm, advance or replay on recovery', () => {
  const running = resume(frame(0))
  const invalid = [
    { hidden: true }, { available: false }, { available: 'true' }, { available: undefined },
    ...[null, undefined, 0, '2026-12-15', new Date(NaN), { getTime: () => 0 }, new Proxy(at(0), {})].map(date => ({ date })),
    ...['__proto__', 'constructor', 'bad', null, ['home'], { id: 'home' }].map(current => ({ current })),
    ...[null, undefined, [], ['home'], ['home', 'home'], ['home', 'bad'], ['__proto__', 'cinema'],
      ['home', 'reading', 'cinema', 'home'], new Array(10_000), ['reading', ['cinema']], 'cinema'].map(favorites => ({ favorites })),
  ]
  for (const patch of invalid) {
    const input = { ...frame(interval), ...patch }
    assert.equal(resume(input).paused, true)
    const stopped = sample(running, input)
    assert.equal(stopped.candidate, null)
    assert.equal(stopped.state.paused, true)
    assert.equal(sample(stopped.state, frame(600)).candidate, null)
  }
})

test('favorites are bounded by their validated indices even with a caller-defined iterator', () => {
  const favorites = ['cinema', 'reading']
  favorites[Symbol.iterator] = function* () { yield 'invalid' }
  const state = resume(frame(0, 'home', favorites))
  assert.deepEqual(state.order, ['cinema', 'reading'])
  assert.equal(sample(state, frame(interval, 'home', favorites)).candidate, 'cinema')
  assert.equal(state.order[Symbol.iterator], Array.prototype[Symbol.iterator])
})

test('cadence and order choices are allowlisted, immutable, and require a new explicit start', () => {
  assert.deepEqual(ROTATION_INTERVALS, [5, 10, 15])
  assert.deepEqual(ROTATION_DIRECTIONS, ['forward', 'reverse'])
  assert.ok(Object.isFrozen(ROTATION_INTERVALS))
  assert.ok(Object.isFrozen(ROTATION_DIRECTIONS))
  for (const minutes of ROTATION_INTERVALS) {
    for (const direction of ROTATION_DIRECTIONS) {
      const preferences = change(change(create(), minutes), direction)
      assert.equal(preferences.paused, true)
      assert.equal(preferences.lastMinute, null)
      assert.equal(preferences.order.length, 0)
      assert.equal(preferences.intervalMinutes, minutes)
      assert.equal(preferences.direction, direction)
      assert.ok(Object.isFrozen(preferences))
      assert.equal(sample(preferences, frame(800)).candidate, null)
      const running = resume(frame(800), preferences)
      assert.equal(running.intervalMinutes, minutes)
      assert.equal(running.direction, direction)
      assert.equal(sample(running, frame(800 + minutes - 1)).candidate, null)
      const next = sample(running, frame(800 + minutes))
      assert.equal(next.candidate, direction === 'forward' ? 'cinema' : 'reading')
      assert.equal(sample(next.state, frame(800 + 2 * minutes)).candidate, next.candidate,
        'the rejected actual preset must retry the same candidate in either direction')
      assert.equal(sample(next.state, frame(9000)).candidate, next.candidate, 'no catch-up')
      assert.equal(pause(running).intervalMinutes, minutes)
      assert.equal(pause(running).direction, direction)
      assert.equal(pause(running).lastMinute, null)
    }
  }
  const running = resume(frame(0))
  for (const choice of [undefined, null, false, 0, 4, 20, '5', NaN, 'random', '__proto__', ['reverse'], { valueOf: () => 10 }]) {
    assert.equal(change(running, choice), running)
  }
  assert.equal(change(running, 5), running, 're-selecting the same choice has no side effects')
  for (const choice of [10, 15, 'reverse']) {
    const paused = change(running, choice)
    assert.equal(paused.paused, true)
    assert.equal(paused.lastMinute, null)
    assert.deepEqual(paused.order, [])
    assert.equal(sample(paused, frame(9000)).candidate, null)
  }
})

test('reverse traversal wraps favorites and starts from the last favorite when the active preset is absent', () => {
  let state = resume(frame(0), change(create(), 'reverse'))
  let minute = 0
  for (const [current, expected] of [['home', 'reading'], ['reading', 'cinema'], ['cinema', 'home']]) {
    minute += 5
    const step = sample(state, frame(minute, current))
    assert.equal(step.candidate, expected)
    state = step.state
  }
  const favorites = ['reading', 'cinema']
  const running = resume(frame(0, 'home', favorites), change(create(), 'reverse'))
  assert.equal(sample(running, frame(5, 'home', favorites)).candidate, 'cinema')
  const changed = sample(running, { ...frame(5, 'home', favorites), hidden: true }).state
  assert.equal(changed.paused, true)
  assert.equal(changed.direction, 'reverse')
  const recovered = resume(frame(700, 'home', favorites), changed)
  assert.equal(sample(recovered, frame(704, 'home', favorites)).candidate, null)
  assert.equal(sample(recovered, frame(705, 'home', favorites)).candidate, 'cinema')
})

test('real cross-realm scene Dates work and caller mutation cannot rewrite the bounded snapshot', () => {
  const date = vm.runInNewContext('new Date(2026, 11, 31, 23, 55)')
  date.getTime = () => NaN
  const favorites = ['cinema', 'reading', 'home']
  const input = { date, favorites, current: 'home', available: true, ignored: 'private-text' }
  const running = resume(input)
  assert.equal(running.paused, false)
  assert.notEqual(running.order, favorites)
  assert.throws(() => running.order.reverse(), TypeError)
  assert.throws(() => { running.paused = true }, TypeError)
  favorites.splice(1, 1)
  date.setMinutes(60)
  assert.deepEqual(running.order, ['cinema', 'reading', 'home'])
  assert.equal(sample(running, frame(interval)).candidate, 'cinema')
  assert.equal(sample(running, input).state.paused, true)
  assert.doesNotMatch(JSON.stringify(running), /private-text/)
})
