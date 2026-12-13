import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildTravelBudgetV6Summary,
  computeSplitSettlement,
  forecastRemainingDailyBudget,
} from '../src/lib/travel-budget.ts'

test('computeSplitSettlement calculates per-person paid, share, netBalance, and transfer', () => {
  const items = [
    {
      id: '1',
      name: '机票',
      category: '交通',
      estimated: 2000,
      actual: 2000,
      shared: true,
      payer: 'tangwz',
      splitMode: 'aa',
      currency: 'CNY',
    },
    {
      id: '2',
      name: '拉面',
      category: '餐饮',
      estimated: 4000,
      actual: 4000,
      shared: true,
      payer: 'lixq',
      splitMode: 'aa',
      currency: 'JPY',
      rateToCny: 0.05,
    },
  ]

  const s = computeSplitSettlement(items, ['Alice', 'Bob'])
  assert.equal(s.tangwzPaidCny, 2000)
  assert.equal(s.lixqPaidCny, 200)
  assert.equal(s.tangwzShareCny, 1100)
  assert.equal(s.lixqShareCny, 1100)
  assert.equal(s.netBalanceCny, 900)
  assert.equal(s.debtor, 'lixq')
  assert.equal(s.transferCny, 900)
  assert.ok(s.summaryText.includes('Bob') && s.summaryText.includes('Alice'))

  const empty = computeSplitSettlement([])
  assert.equal(empty.debtor, 'settled')
  assert.equal(empty.transferCny, 0)
  assert.equal(empty.netBalanceCny, 0)
})

test('forecastRemainingDailyBudget computes dailyAllowanceCny and dailyVarianceCny', () => {
  const items = [
    { id: '1', name: '住宿', category: '住宿', estimated: 1200, actual: 1200, shared: true },
  ]

  const forecast = forecastRemainingDailyBudget(items, 3000, 3, 1)
  assert.equal(forecast.dailyAllowanceCny, 1000)
  assert.equal(forecast.safeDailySpendCny, 900)
  assert.equal(forecast.dailyVarianceCny, -100)
  assert.equal(forecast.status, 'healthy')

  const zeroBudget = forecastRemainingDailyBudget([], 0, 2, 0)
  assert.equal(zeroBudget.dailyAllowanceCny, 0)
  assert.equal(zeroBudget.dailyVarianceCny, 0)
})

test('buildTravelBudgetV6Summary aggregates multi-currency totals, variance, settlement, and forecast', () => {
  const items = [
    {
      id: '1',
      name: '酒店',
      category: '住宿',
      estimated: 1000,
      actual: 1200,
      shared: true,
      payer: 'tangwz',
      splitMode: 'aa',
      currency: 'CNY',
    },
    {
      id: '2',
      name: '门票',
      category: '门票',
      estimated: 100,
      actual: 100,
      shared: true,
      payer: 'lixq',
      splitMode: 'aa',
      currency: 'USD',
      rateToCny: 7.0,
    },
  ]

  const v6 = buildTravelBudgetV6Summary(items, 4000, 4, 1, ['Tangwz', 'Lixq'])
  assert.equal(v6.estimatedCny, 1700)
  assert.equal(v6.actualCny, 1900)
  assert.equal(v6.totalCny, 1900)
  assert.equal(v6.varianceCny, 200)
  assert.equal(v6.dailyForecast.dailyAllowanceCny, 1000)
  assert.equal(v6.dailyForecast.safeDailySpendCny, 700)
  assert.equal(v6.settlement.debtor, 'lixq')
  assert.equal(v6.settlement.transferCny, 250)
  assert.equal(v6.currencyExposure.length, 2)
})
