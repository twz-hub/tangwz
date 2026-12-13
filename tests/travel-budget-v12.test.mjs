import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildTravelBudgetV12Summary,
  forecastEndOfTripBudgetV12,
} from '../src/lib/travel-budget.ts'

test('forecastEndOfTripBudgetV12 projects end-of-trip spend and per-person split', () => {
  const res = forecastEndOfTripBudgetV12(
    [
      {
        id: '1',
        name: '高铁',
        category: '交通',
        estimated: 500,
        actual: 600,
        shared: true,
        currency: 'CNY',
        paid: true,
      },
      {
        id: '2',
        name: '酒店',
        category: '住宿',
        estimated: 800,
        actual: 0,
        shared: true,
        currency: 'CNY',
        paid: false,
      },
    ],
    4000,
    4,
    2,
    2,
  )

  assert.equal(res.activeTotalCny, 1400)
  assert.equal(res.paidTotalCny, 600)
  assert.equal(res.unpaidTotalCny, 800)
  assert.equal(res.dailyBurnRateCny, 700)
  assert.equal(res.remainingDays, 2)
  assert.equal(res.projectedTotalCny, 2800)
  assert.equal(res.projectedVarianceCny, 1200)
  assert.equal(res.perPersonActiveCny, 700)
  assert.equal(res.perPersonProjectedCny, 1400)
  assert.equal(res.status, 'on_track')
})

test('forecastEndOfTripBudgetV12 classifies tight and over_projected statuses', () => {
  const tightRes = forecastEndOfTripBudgetV12(
    [
      {
        id: '1',
        name: '机票',
        category: '交通',
        estimated: 900,
        actual: 920,
        shared: true,
        currency: 'CNY',
      },
    ],
    1000,
    2,
    0,
    2,
  )
  assert.equal(tightRes.status, 'tight')
  assert.equal(tightRes.projectedTotalCny, 920)

  const overRes = forecastEndOfTripBudgetV12(
    [
      {
        id: '1',
        name: '购物',
        category: '购物',
        estimated: 500,
        actual: 600,
        shared: true,
        currency: 'CNY',
      },
    ],
    1000,
    4,
    2,
    2,
  )
  assert.equal(overRes.status, 'over_projected')
  assert.equal(overRes.projectedTotalCny, 1200)
  assert.equal(overRes.projectedVarianceCny, -200)
})

test('forecastEndOfTripBudgetV12 handles edge cases (zero target, invalid days/people)', () => {
  const res = forecastEndOfTripBudgetV12([], 0, 0, 5, 0)
  assert.equal(res.tripDays, 1)
  assert.equal(res.elapsedDays, 1)
  assert.equal(res.remainingDays, 0)
  assert.equal(res.peopleCount, 1)
  assert.equal(res.activeTotalCny, 0)
  assert.equal(res.status, 'on_track')
})

test('buildTravelBudgetV12Summary integrates v11 summary and v12 forecast', () => {
  const summary = buildTravelBudgetV12Summary(
    [
      {
        id: '1',
        name: '门票',
        category: '门票',
        estimated: 200,
        actual: 200,
        shared: true,
        currency: 'CNY',
        paid: true,
      },
    ],
    1000,
    2,
    1,
    ['Tangwz', 'Lixq'],
    undefined,
    5,
    2,
  )

  assert.equal(summary.v11.overrunAlert.overallTier, 'safe')
  assert.equal(summary.forecast.projectedTotalCny, 400)
  assert.equal(summary.forecast.perPersonProjectedCny, 200)
})
