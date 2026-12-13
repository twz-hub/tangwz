import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeQuietHoursAwareSnooze,
  buildWorkloadBalancedDigest,
} from '../src/lib/todoReminders.ts'

function makeItem(overrides = {}) {
  return {
    id: 1,
    content: 'Default task',
    author: 'tangwz',
    done: false,
    dueAt: null,
    dueMs: null,
    priority: 'normal',
    repeat: 'none',
    bucket: 'today',
    remainingLabel: '今天',
    urgencyScore: 10,
    isDueSoon: false,
    snoozeCount: 0,
    leadMinutes: 15,
    streakCount: 0,
    escalationTier: 'none',
    ...overrides,
  }
}

test('computeQuietHoursAwareSnooze returns raw target when no quiet hours or outside window', () => {
  const nowMs = Date.parse('2026-12-13T10:00:00.000Z')
  const noWindow = computeQuietHoursAwareSnooze({ nowMs, delayMinutes: 30 })
  assert.equal(noWindow.shiftedByQuietHours, false)
  assert.equal(noWindow.deferredMinutes, 0)
  assert.equal(noWindow.targetIso, '2026-12-13T10:30:00.000Z')

  const outside = computeQuietHoursAwareSnooze({
    nowMs,
    delayMinutes: 60,
    quietHours: { startHour: 22, endHour: 8 },
  })
  assert.equal(outside.shiftedByQuietHours, false)
  assert.equal(outside.targetIso, '2026-12-13T11:00:00.000Z')
})

test('computeQuietHoursAwareSnooze shifts overnight quiet-hours target to endHour + buffer', () => {
  const nowMs = Date.parse('2026-12-13T22:30:00.000Z')
  const res = computeQuietHoursAwareSnooze({
    nowMs,
    delayMinutes: 60, // 23:30 UTC -> inside 22..8
    quietHours: { startHour: 22, endHour: 8 },
    minBufferMinutes: 15,
  })
  assert.equal(res.shiftedByQuietHours, true)
  assert.equal(res.targetIso, '2026-12-14T08:15:00.000Z')
  assert.equal(res.deferredMinutes, 525)
})

test('computeQuietHoursAwareSnooze shifts daytime quiet-hours target', () => {
  const nowMs = Date.parse('2026-12-13T12:10:00.000Z')
  const res = computeQuietHoursAwareSnooze({
    nowMs,
    delayMinutes: 20, // 12:30 UTC -> inside 12..14
    quietHours: { startHour: 12, endHour: 14 },
  })
  assert.equal(res.shiftedByQuietHours, true)
  assert.equal(res.targetIso, '2026-12-13T14:00:00.000Z')
  assert.equal(res.deferredMinutes, 90)
})

test('buildWorkloadBalancedDigest scores, balances focusNow/queueToday/deferrable, and summarizes authors', () => {
  const items = [
    makeItem({ id: 1, author: 'tangwz', done: true, bucket: 'overdue', priority: 'high' }),
    makeItem({ id: 2, author: 'tangwz', bucket: 'overdue', priority: 'high', snoozeCount: 2, urgencyScore: 40 }),
    makeItem({ id: 3, author: 'lixq', bucket: 'today', priority: 'medium', streakCount: 3, urgencyScore: 20 }),
    makeItem({ id: 4, author: 'lixq', bucket: 'today', priority: 'normal', urgencyScore: 5 }),
    makeItem({ id: 5, author: 'tangwz', bucket: 'upcoming', priority: 'high', urgencyScore: 15 }),
  ]

  const digest = buildWorkloadBalancedDigest(items, { maxDailyFocusItems: 2 })

  assert.equal(digest.focusNow.length, 2)
  assert.equal(digest.focusNow[0].item.id, 2)
  assert.equal(digest.focusNow[0].recommendedSlot, 'now')
  assert.match(digest.focusNow[0].rationale, /已逾期/)
  assert.match(digest.focusNow[0].rationale, /已顺延2次/)

  assert.equal(digest.focusNow[1].item.id, 3)
  assert.equal(digest.queueToday.length, 1)
  assert.equal(digest.queueToday[0].item.id, 4)
  assert.equal(digest.queueToday[0].recommendedSlot, 'today')
  assert.equal(digest.overloadCount, 1)

  assert.equal(digest.deferrable.length, 1)
  assert.equal(digest.deferrable[0].item.id, 5)
  assert.equal(digest.deferrable[0].recommendedSlot, 'defer')

  assert.deepEqual(digest.authorBreakdown, {
    tangwz: { pending: 2, overdue: 1, highPriority: 2 },
    lixq: { pending: 2, overdue: 0, highPriority: 0 },
  })
})
