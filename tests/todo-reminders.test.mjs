import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeQuietHoursAwareSnooze,
  buildWorkloadBalancedDigest,
  buildRemindersIcsCalendar,
  recommendRescheduleWindow,
  computeNextRepeatDueAt,
  partitionOverdueEscalationBatches,
  evaluateSnoozeEscalationCap,
  detectRecurrenceWindowConflicts,
  planQuietHoursDeferralBatch,
  groupRemindersIntoDigestWindows,
  computeSnoozeBudgetStatus,
} from '../src/lib/todoReminders.ts'

test('reminder recurrence keeps low years, leap days and the local wall time', () => {
  assert.equal(computeNextRepeatDueAt('0099-12-31T12:34', 'daily'), '0100-01-01T12:34')
  assert.equal(computeNextRepeatDueAt('0004-01-31T09:30', 'monthly'), '0004-02-29T09:30')
  assert.equal(computeNextRepeatDueAt('0001-01-31T09:30', 'monthly'), '0001-02-28T09:30')
  assert.equal(computeNextRepeatDueAt('0001-01-01T09:30', 'weekly'), '0001-01-08T09:30')
  assert.equal(computeNextRepeatDueAt('0001-01-01T09:30', 'biweekly'), '0001-01-15T09:30')
  assert.equal(computeNextRepeatDueAt('0001-01-05T09:30', 'workdays'), '0001-01-08T09:30')
  assert.equal(computeNextRepeatDueAt('0099-12-31', 'daily'), '0100-01-01T00:00')
  assert.equal(computeNextRepeatDueAt('0099-12-31', 'monthly'), '0100-01-31T00:00')
  assert.equal(computeNextRepeatDueAt('0001-02-29T09:30', 'daily'), null)
  assert.equal(computeNextRepeatDueAt('2026-13-01T09:30', 'daily'), null)
  assert.match(computeNextRepeatDueAt('', 'daily'), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)

  const dueAt = '0099-12-31T23:45:00Z'
  const calendar = buildRemindersIcsCalendar([makeItem({ dueAt, dueMs: Date.parse(dueAt) })])
  assert.match(calendar, /DTSTART:00991231T234500Z\r\nDTEND:01000101T001500Z/)
})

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

test('recommendRescheduleWindow avoids existing schedule conflicts and quiet hours', () => {
  const nowMs = Date.parse('2026-12-13T10:00:00.000Z')
  const existingDueMs = [
    Date.parse('2026-12-13T10:30:00.000Z'),
    Date.parse('2026-12-13T11:00:00.000Z'),
  ]

  const normalRec = recommendRescheduleWindow(
    makeItem({ priority: 'normal', snoozeCount: 0, escalationTier: 'none' }),
    { nowMs, existingDueMs, minGapMinutes: 30, stepMinutes: 30 },
  )
  assert.equal(normalRec.avoidedConflicts, 2)
  assert.equal(normalRec.shiftedByQuietHours, false)
  assert.equal(normalRec.recommendedIso, '2026-12-13T11:30:00.000Z')
  assert.match(normalRec.reason, /避开 2 处排期冲突/)

  const quietRec = recommendRescheduleWindow(
    makeItem({ priority: 'high', snoozeCount: 0, escalationTier: 'critical' }),
    {
      nowMs: Date.parse('2026-12-13T22:30:00.000Z'),
      quietHours: { startHour: 22, endHour: 8, enabled: true },
    },
  )
  assert.equal(quietRec.shiftedByQuietHours, true)
  assert.equal(quietRec.recommendedIso, '2026-12-14T08:10:00.000Z')
  assert.match(quietRec.reason, /高优优先近窗/)
  assert.match(quietRec.reason, /已避开免打扰时段/)
})

test('partitionOverdueEscalationBatches groups overdue items by escalation tier and priority', () => {
  const nowMs = Date.parse('2026-12-13T12:00:00.000Z')
  const items = [
    makeItem({ id: 1, done: true, dueMs: nowMs - 5 * 3_600_000, escalationTier: 'critical' }),
    makeItem({ id: 2, dueMs: nowMs + 3_600_000, escalationTier: 'none' }), // not overdue
    makeItem({ id: 3, dueMs: nowMs - 10 * 3_600_000, priority: 'high', escalationTier: 'warn' }),
    makeItem({ id: 4, dueMs: nowMs - 4 * 3_600_000, priority: 'normal', escalationTier: 'warn' }),
    makeItem({ id: 5, dueMs: nowMs - 2 * 3_600_000, priority: 'normal', escalationTier: 'gentle' }),
  ]

  const batches = partitionOverdueEscalationBatches(items, nowMs)
  assert.equal(batches.length, 3)

  assert.equal(batches[0].key, 'immediate')
  assert.deepEqual(batches[0].items.map((it) => it.id), [3])
  assert.equal(batches[0].totalOverdueHours, 10)

  assert.equal(batches[1].key, 'today')
  assert.deepEqual(batches[1].items.map((it) => it.id), [4])
  assert.equal(batches[1].totalOverdueHours, 4)

  assert.equal(batches[2].key, 'gentle')
  assert.deepEqual(batches[2].items.map((it) => it.id), [5])
  assert.equal(batches[2].totalOverdueHours, 2)
})

test('evaluateSnoozeEscalationCap enforces caps and high-priority escalation', () => {
  const normalFresh = makeItem({ priority: 'normal', snoozeCount: 1, escalationTier: 'gentle' })
  const res1 = evaluateSnoozeEscalationCap(normalFresh, { maxSnoozes: 3 })
  assert.equal(res1.allowSnooze, true)
  assert.equal(res1.recommendedAction, 'snooze')
  assert.equal(res1.remainingSnoozes, 2)

  const highSnoozed = makeItem({ priority: 'high', snoozeCount: 1, escalationTier: 'warn' })
  const res2 = evaluateSnoozeEscalationCap(highSnoozed, { maxSnoozes: 3, blockHighPriorityAfter: 1 })
  assert.equal(res2.allowSnooze, false)
  assert.equal(res2.recommendedAction, 'complete_now')

  const critical = makeItem({ priority: 'normal', snoozeCount: 3, escalationTier: 'critical' })
  const res3 = evaluateSnoozeEscalationCap(critical, { maxSnoozes: 3 })
  assert.equal(res3.allowSnooze, false)
  assert.equal(res3.recommendedAction, 'split_or_delegate')
})

test('detectRecurrenceWindowConflicts projects recurring reminders and finds overlapping windows', () => {
  const nowMs = new Date(2026, 11, 13, 8, 0, 0, 0).getTime()
  const items = [
    makeItem({
      id: 10,
      content: 'Daily standup',
      repeat: 'daily',
      dueAt: '2026-12-13T10:00',
      dueMs: new Date(2026, 11, 13, 10, 0, 0, 0).getTime(),
    }),
    makeItem({
      id: 11,
      content: 'Weekly sync',
      repeat: 'weekly',
      dueAt: '2026-12-13T10:15',
      dueMs: new Date(2026, 11, 13, 10, 15, 0, 0).getTime(),
    }),
    makeItem({
      id: 12,
      content: 'Evening walk',
      repeat: 'daily',
      dueAt: '2026-12-13T20:00',
      dueMs: new Date(2026, 11, 13, 20, 0, 0, 0).getTime(),
    }),
  ]

  const conflicts = detectRecurrenceWindowConflicts(items, 7, 30, nowMs)
  assert.equal(conflicts.length >= 1, true)
  assert.equal(conflicts[0].itemAId, 10)
  assert.equal(conflicts[0].itemBId, 11)
  assert.equal(conflicts[0].gapMinutes, 15)
})

test('planQuietHoursDeferralBatch shifts only active items inside quiet hours', () => {
  const inQuietMs = new Date(2026, 11, 13, 23, 0, 0, 0).getTime()
  const outsideQuietMs = new Date(2026, 11, 13, 14, 0, 0, 0).getTime()
  const items = [
    makeItem({ id: 1, content: 'Late task', dueMs: inQuietMs }),
    makeItem({ id: 2, content: 'Afternoon task', dueMs: outsideQuietMs }),
    makeItem({ id: 3, content: 'Done late task', done: true, dueMs: inQuietMs }),
    makeItem({ id: 4, content: 'Unscheduled', dueMs: null }),
  ]

  const disabled = planQuietHoursDeferralBatch(items, { enabled: false, startHour: 22, endHour: 8 })
  assert.equal(disabled.deferred.length, 0)
  assert.deepEqual(disabled.untouchedIds, [1, 2, 4])

  const plan = planQuietHoursDeferralBatch(
    items,
    { enabled: true, startHour: 22, endHour: 8 },
    { minBufferMinutes: 15 },
  )
  assert.equal(plan.deferred.length, 1)
  assert.equal(plan.deferred[0].id, 1)
  assert.equal(plan.deferred[0].deferredMinutes, 555)
  assert.deepEqual(plan.untouchedIds, [2, 4])
  assert.equal(plan.totalDeferredMinutes, 555)
})

test('groupRemindersIntoDigestWindows buckets active items into ordered time windows', () => {
  const nowMs = new Date(2026, 11, 13, 10, 0, 0, 0).getTime()
  const items = [
    makeItem({ id: 1, done: true, dueMs: nowMs - 1000 }),
    makeItem({ id: 2, priority: 'high', dueMs: nowMs - 3_600_000 }),
    makeItem({ id: 3, priority: 'medium', dueMs: nowMs + 60 * 60_000 }),
    makeItem({ id: 4, priority: 'normal', dueMs: nowMs + 5 * 3_600_000 }),
    makeItem({ id: 5, priority: 'normal', dueMs: new Date(2026, 11, 14, 11, 0, 0, 0).getTime() }),
    makeItem({ id: 6, priority: 'normal', dueMs: new Date(2026, 11, 17, 11, 0, 0, 0).getTime() }),
    makeItem({ id: 7, priority: 'normal', dueMs: null }),
  ]

  const groups = groupRemindersIntoDigestWindows(items, nowMs)
  assert.deepEqual(
    groups.map((g) => g.key),
    ['overdue', 'next_2h', 'later_today', 'tomorrow', 'this_week', 'later'],
  )
  assert.equal(groups[0].highestPriority, 'high')
  assert.equal(groups[0].count, 1)
})

test('computeSnoozeBudgetStatus tracks remaining budget and flags over-snoozed high-priority items', () => {
  const items = [
    makeItem({ id: 1, priority: 'high', snoozeCount: 2 }),
    makeItem({ id: 2, priority: 'normal', snoozeCount: 3 }),
    makeItem({ id: 3, done: true, priority: 'high', snoozeCount: 5 }),
  ]

  const under = computeSnoozeBudgetStatus(items, { maxTotalSnoozesPerDay: 6, highPrioritySnoozeLimit: 1 })
  assert.equal(under.totalSnoozes, 5)
  assert.equal(under.remainingBudget, 1)
  assert.equal(under.overBudget, false)
  assert.deepEqual(under.flaggedHighPriorityIds, [1])
  assert.match(under.statusLabel, /剩余顺延额度 1 次/)

  const over = computeSnoozeBudgetStatus(items, { maxTotalSnoozesPerDay: 4 })
  assert.equal(over.overBudget, true)
  assert.equal(over.remainingBudget, 0)
  assert.match(over.statusLabel, /已超额/)
})
