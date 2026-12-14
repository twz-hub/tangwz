import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { CAT_ROUTINE_SCHEDULE } from '../src/nest/cat-routine.ts'
import {
  changeRoutineReminder as change,
  createRoutineReminderState as create,
  sampleRoutineReminder as sample,
} from '../src/nest/routine-reminder.ts'

const at = (minute, day = 15) => new Date(2026, 11, day, 0, minute)

test('every local minute belongs to exactly one canonical reminder, with no extra updates inside a slot', () => {
  let state = create()
  assert.ok(Object.isFrozen(state))
  assert.equal(state.slot, null)
  for (const slot of CAT_ROUTINE_SCHEDULE) {
    const before = state
    for (let minute = slot.startMinute; minute < slot.endMinute; minute++) {
      const next = sample(state, at(minute), true)
      assert.equal(next.slot, slot)
      assert.equal(next === state, minute !== slot.startMinute)
      assert.equal(sample(next, at(minute), true), next)
      assert.ok(Object.isFrozen(next))
      state = next
    }
    assert.notEqual(state.slotKey, before.slotKey)
  }
})

test('snooze is confined to one local date and slot, including both sides of midnight', () => {
  const frame = at(1439, 31)
  const active = sample(create(), frame, true)
  const snoozed = change(active, 'snooze')
  assert.equal(snoozed.snoozed, true)
  assert.equal(active.snoozed, false)
  assert.equal(change(snoozed, 'snooze'), snoozed)
  assert.equal(change(snoozed, 'resume').snoozed, false)
  assert.equal(sample(snoozed, frame, true), snoozed)
  frame.setMinutes(60)
  const midnight = sample(snoozed, frame, true)
  assert.equal(midnight.slot.label, active.slot.label)
  assert.equal(midnight.slot.startMinute, 0)
  assert.equal(active.slot.startMinute, 1320, 'a reused scene Date cannot mutate an old sample')
  assert.equal(midnight.snoozed, false)
  const breakfast = change(sample(create(), at(420), true), 'snooze')
  assert.equal(sample(breakfast, at(439), true), breakfast)
  assert.equal(sample(breakfast, at(440), true).snoozed, false)
  assert.equal(sample(breakfast, at(420, 16), true).snoozed, false)
  assert.equal(sample(breakfast, at(420, 22), true).snoozed, false, 'same weekday next week is a new slot')
})

test('mute survives day changes and lost frames, and only an explicit unmute restores reminders', () => {
  const active = sample(create(), at(420), true)
  const muted = change(change(active, 'snooze'), 'mute')
  assert.equal(muted.muted, true)
  assert.equal(muted.snoozed, false)
  for (const action of ['mute', 'resume', 'snooze']) assert.equal(change(muted, action), muted)
  const hidden = sample(muted, at(440), true, true)
  assert.equal(hidden.slot, null)
  assert.equal(change(hidden, 'unmute'), hidden)
  const restored = sample(hidden, at(440, 16), true)
  assert.equal(restored.muted, true)
  assert.equal(restored.slot.startMinute, 440)
  assert.equal(change(restored, 'unmute').muted, false)
  assert.equal(create().muted, false, 'a separate visit has independent preferences')
})

test('hidden, unavailable and invalid frames clear display data without replay or trusting Date lookalikes', () => {
  const frame = vm.runInNewContext('new Date(2026, 11, 15, 7, 19)')
  frame.getHours = () => 23
  const slot = sample(create(), frame, true)
  assert.equal(slot.slot.startMinute, 420)
  const snoozed = change(slot, 'snooze')
  for (const args of [[frame, false], [frame, true, true], [frame, 'true'], [undefined, true], [null, true],
    ['2026-12-15', true], [new Date(NaN), true], [{ getTime: () => 0, getHours: () => 7 }, true],
    [new Proxy(frame, {}), true]]) {
    const hidden = sample(snoozed, ...args)
    assert.equal(hidden.slot, null)
    assert.ok(Object.isFrozen(hidden))
    assert.equal(sample(hidden, ...args), hidden)
    assert.equal(change(hidden, 'resume'), hidden)
    assert.equal(sample(hidden, frame, true).snoozed, true)
    assert.equal(sample(hidden, at(960), true).snoozed, false)
  }
})

test('a late callback cannot lift the current snooze or reintroduce a past slot', () => {
  const current = change(sample(create(), at(440), true), 'snooze')
  for (const late of [at(439), at(440, 14)]) {
    const stale = sample(current, late, true)
    assert.equal(stale.slot, null)
    assert.equal(stale.weekday, null)
    assert.equal(stale.snoozed, true)
    assert.equal(sample(stale, late, true), stale)
    const restored = sample(stale, at(441), true)
    assert.equal(restored.weekday, at(441).getDay())
    assert.equal(restored.snoozed, true)
    assert.equal(sample(restored, at(600), true).snoozed, false)
  }
})

test('only the fixed reminder commands and frozen schedule entries are accepted', () => {
  const state = sample(create(), at(600), true)
  for (const value of [undefined, null, false, 'feed', 'constructor', '__proto__', ['mute'], { type: 'mute' }, 600]) {
    assert.equal(change(state, value), state)
  }
  assert.throws(() => { state.slot.label = 'other' }, TypeError)
  assert.throws(() => { state.muted = true }, TypeError)
  const src = readFileSync(new URL('../src/nest/routine-reminder.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(src, /Date\.now\(|new Date\(\s*\)|setInterval|setTimeout|requestAnimationFrame|fetch\(|Storage|Notification/)
})
