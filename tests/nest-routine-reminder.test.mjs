import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { CAT_ROUTINE_SCHEDULE } from '../src/nest/cat-routine.ts'
import {
  changeRoutineReminder as change,
  createRoutineReminderState as create,
  ROUTINE_REMINDER_ADVANCE_OPTIONS,
  routineReminderText as notice,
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

test('advance preferences use fixed windows once, without replay or quiet-hour notices', () => {
  assert.deepEqual(ROUTINE_REMINDER_ADVANCE_OPTIONS, [0, 5, 10])
  assert.ok(Object.isFrozen(ROUTINE_REMINDER_ADVANCE_OPTIONS))
  for (const lead of ROUTINE_REMINDER_ADVANCE_OPTIONS) {
    let state = change(sample(create(), at(580), true), lead)
    const before = sample(state, at(600 - lead - 1), true)
    assert.equal(notice(state, before), '')
    const due = sample(before, at(600 - lead), true)
    assert.match(notice(before, due), /10:00–16:00 · 午间小睡/)
    assert.equal(notice(before, due).startsWith('即将开始'), lead !== 0)
    assert.equal(sample(due, at(600 - lead), true), due)
    state = sample(due, at(600), true)
    assert.equal(notice(due, state), '', 'the same target must not repeat at its boundary')
    const silent = sample(state, at(1320 - lead), true)
    assert.equal(notice(state, silent), '')
    const midnight = sample(silent, at(1440), true)
    assert.equal(notice(silent, midnight), '')
  }
})

test('lead changes and mute are independent visit preferences; choosing within a due window is consumed silently', () => {
  let state = sample(create(), at(592), true)
  const muted = change(state, 'mute')
  const advance = change(muted, 10)
  assert.equal(advance.advanceMinutes, 10)
  assert.equal(advance.muted, true)
  const sampled = sample(advance, at(592), true)
  assert.equal(notice(advance, sampled), '')
  const restored = sample(change(sampled, 'unmute'), at(592), true)
  assert.equal(restored.muted, false)
  assert.equal(restored.advanceMinutes, 10)
  assert.equal(notice(sampled, restored), '')
  state = sample(restored, at(600), true)
  assert.equal(notice(restored, state), '')
  assert.equal(create().advanceMinutes, 0)
  for (const action of [-1, 1, 15, '5', NaN, Infinity, { valueOf: () => 10 }]) {
    assert.equal(change(state, action), state)
  }
})

test('hidden and invalid frames retain lead preferences but recovery never delivers a missed window', () => {
  for (const lead of [5, 10]) {
    const active = change(sample(create(), at(580), true), lead)
    const hidden = sample(active, at(600 - lead), true, true)
    assert.equal(hidden.slot, null)
    assert.equal(hidden.advanceMinutes, lead)
    const restored = sample(hidden, at(600 - lead + 1), true)
    assert.equal(notice(hidden, restored), '')
    const repeated = sample(restored, at(599), true)
    assert.equal(notice(restored, repeated), '')
    const next = sample(repeated, at(960 - lead), true)
    assert.match(notice(repeated, next), /醒来整理/)
    assert.equal(sample(next, at(960 - lead + 1), true), next)
  }
})

test('all live minutes emit each eligible lead window at most once and quiet hours stay silent', () => {
  for (const lead of ROUTINE_REMINDER_ADVANCE_OPTIONS) {
    let state = change(sample(create(), at(0), true), lead)
    const emitted = []
    for (let minute = 1; minute < 1440; minute++) {
      const next = sample(state, at(minute), true)
      const text = notice(state, next)
      if (text) emitted.push([minute, text])
      state = next
    }
    const expected = CAT_ROUTINE_SCHEDULE.filter(slot => slot.startMinute >= 360 + lead && slot.startMinute < 1320)
    assert.deepEqual(emitted.map(([minute]) => minute), expected.map(slot => slot.startMinute - lead))
    assert.equal(new Set(emitted.map(([, text]) => text)).size, emitted.length)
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
