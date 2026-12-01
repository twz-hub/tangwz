import assert from 'node:assert/strict'
import test from 'node:test'
import { broadcast, catMood, houseChannel, noteCatAction, parseCatNotes } from '../src/content/nest-station.ts'

const at = h => new Date(2026, 11, 1, h)
test('open curtains follow room lighting, closed curtains take precedence, and all four stations cycle through original texts', () => {
  assert.equal(houseChannel(at(6), true), 'night')
  assert.equal(houseChannel(at(7), true), 'day')
  assert.equal(houseChannel(at(19), true), 'night')
  assert.equal(houseChannel(at(12), false), 'curtain')
  const copy = new Set()
  for (const channel of ['rain', 'night', 'day', 'curtain']) {
    for (let n = 0; n < 3; n++) copy.add(broadcast(channel, n)[1])
    assert.deepEqual(broadcast(channel, 3), broadcast(channel, 0))
  }
  assert.equal(copy.size, 12)
})
test('fresh interactions determine mood until they expire; idle mood follows room and time', () => {
  const now = at(12)
  for (const [kind, mood] of [['cat', '想挨着你'], ['feed', '吃饱了'], ['yarn', '还想玩']]) {
    assert.equal(catMood(now, true, { kind, at: +now - 1799999 })[0], mood)
    assert.equal(catMood(now, true, { kind, at: +now - 1800000 })[0], '守着窗边')
  }
  assert.equal(catMood(now, false)[0], '想玩')
  assert.equal(catMood(at(18), true)[0], '等你回家')
  assert.equal(catMood(at(23), true)[0], '困了')
})
test('local visit history is bounded, deduplicated and rejects damaged, unknown or future entries', () => {
  const now = +at(12)
  let notes = []
  for (const [i, kind] of ['cat', 'feed', 'yarn', 'cat'].entries()) notes = noteCatAction(notes, kind, now - 3 + i)
  assert.deepEqual(parseCatNotes(JSON.stringify(notes), now), notes)
  assert.deepEqual(notes.map(x => x.kind), ['cat', 'yarn', 'feed'])
  assert.deepEqual(parseCatNotes('bad', now), [])
  assert.deepEqual(parseCatNotes(JSON.stringify([{ kind: 'yarn', at: now + 1 }, { kind: 'constructor', at: now }, { kind: 'cat', at: 0 }]), now), [])
})
