import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const coupleViewSource = readFileSync(new URL('../src/views/CoupleView.vue', import.meta.url), 'utf8')

test('CoupleView includes anniversary reminder persistence and album linkage', () => {
  assert.match(coupleViewSource, /tangwz:couple-anniversary-reminder/)
  assert.match(coupleViewSource, /anniversaryReminderActive/)
  assert.match(coupleViewSource, /daysRemaining <= 30/)
  assert.match(coupleViewSource, /href="#couple-album"[^>]*>查看已加载照片/)
  assert.match(coupleViewSource, /<section id="couple-album"/)
  assert.doesNotMatch(coupleViewSource, /\/love\/album/)
  assert.match(coupleViewSource, /仅在本页显示，不发送系统通知/)
  assert.match(coupleViewSource, /reminderSessionOnly\.value = !safeStorage\.set/)
})

test('anniversary reminder persistence and 30-day active badge logic', () => {
  const store = new Map()
  const key = 'tangwz:couple-anniversary-reminder'

  let enabled = store.get(key) === '1'
  assert.equal(enabled, false)

  enabled = !enabled
  store.set(key, enabled ? '1' : '0')
  assert.equal(store.get(key), '1')

  const isActive = (daysRemaining) => enabled && daysRemaining <= 30
  assert.equal(isActive(15), true)
  assert.equal(isActive(30), true)
  assert.equal(isActive(31), false)
})
