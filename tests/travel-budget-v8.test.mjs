import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildTravelBudgetV8Summary,
  forecastBudgetRunway,
  summarizePendingPayments,
} from '../src/lib/travel-budget.ts'

test('forecastBudgetRunway projects burn rate, overrun status, and recommended daily cap', () => {
  const items = [
    {
      id: '1',
      name: '机票',
      category: '交通',
      estimated: 1200,
      actual: 1200,
      shared: true,
      paid: true,
      currency: 'CNY',
    },
    {
      id: '2',
      name: '酒店',
      category: '住宿',
      estimated: 800,
      actual: 0,
      shared: true,
      paid: false,
      currency: 'CNY',
    },
  ]

  const runway = forecastBudgetRunway(items, 2000, 4, 2)
  assert.equal(runway.tripDays, 4)
  assert.equal(runway.elapsedDays, 2)
  assert.equal(runway.remainingDays, 2)
  assert.equal(runway.actualSpentCny, 1200)
  assert.equal(runway.unpaidPlannedCny, 800)
  assert.equal(runway.burnRatePerDayCny, 600)
  assert.equal(runway.projectedTotalCny, 2400)
  assert.equal(runway.projectedVarianceCny, 400)
  assert.equal(runway.projectedStatus, 'over')
  assert.equal(runway.recommendedDailyCapCny, 400)
})

test('forecastBudgetRunway handles elapsedDays = 0 without dividing by zero', () => {
  const items = [
    {
      id: '1',
      name: '餐饮',
      category: '餐饮',
      estimated: 600,
      actual: 0,
      shared: true,
      paid: false,
      currency: 'CNY',
    },
  ]

  const runway = forecastBudgetRunway(items, 1500, 3, 0)
  assert.equal(runway.burnRatePerDayCny, 200)
  assert.equal(runway.projectedTotalCny, 600)
  assert.equal(runway.projectedStatus, 'under')
  assert.equal(runway.recommendedDailyCapCny, 500)
})

test('summarizePendingPayments counts unpaid and refundable items and sorts topPending', () => {
  const items = [
    {
      id: '1',
      name: '门票',
      category: '门票',
      estimated: 200,
      actual: 200,
      shared: true,
      paid: true,
      refundable: true,
    },
    {
      id: '2',
      name: '酒店',
      category: '住宿',
      estimated: 1000,
      actual: 0,
      shared: true,
      paid: false,
      refundable: true,
    },
    {
      id: '3',
      name: '包车',
      category: '交通',
      estimated: 500,
      actual: 0,
      shared: true,
      paid: false,
      refundable: false,
    },
  ]

  const pending = summarizePendingPayments(items)
  assert.equal(pending.unpaidCount, 2)
  assert.equal(pending.unpaidTotalCny, 1500)
  assert.equal(pending.refundableCount, 2)
  assert.equal(pending.refundableTotalCny, 1200)
  assert.equal(pending.topPending.length, 2)
  assert.equal(pending.topPending[0].id, '2')
  assert.equal(pending.topPending[1].id, '3')
})

test('buildTravelBudgetV8Summary aggregates v7, runway, and pending', () => {
  const items = [
    {
      id: '1',
      name: '酒店',
      category: '住宿',
      estimated: 1000,
      actual: 1000,
      shared: true,
      paid: true,
      payer: 'tangwz',
      splitMode: 'aa',
      currency: 'CNY',
    },
    {
      id: '2',
      name: '餐饮',
      category: '餐饮',
      estimated: 400,
      actual: 0,
      shared: true,
      paid: false,
      refundable: false,
      payer: 'lixq',
      splitMode: 'aa',
      currency: 'CNY',
    },
  ]

  const summary = buildTravelBudgetV8Summary(items, 2000, 4, 2, ['Tangwz', 'Lixq'])
  assert.equal(summary.v7.v6.totalCny, 1400)
  assert.equal(summary.runway.actualSpentCny, 1000)
  assert.equal(summary.pending.unpaidCount, 1)
  assert.equal(summary.pending.unpaidTotalCny, 400)
})
