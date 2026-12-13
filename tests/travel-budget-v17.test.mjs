import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeDailyBurnForecastV17,
  buildTravelBudgetV17Summary,
} from '../src/lib/travel-budget.ts'

test('analyzeDailyBurnForecastV17 computes daily burn rate, remaining allowance, and safe status', () => {
  const res = analyzeDailyBurnForecastV17(
    [
      {
        id: '1',
        name: '高铁票',
        category: '交通',
        estimated: 600,
        actual: 600,
        shared: true,
        currency: 'CNY',
        payer: 'tangwz',
        splitMode: 'aa',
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
        payer: 'lixq',
        splitMode: 'aa',
        paid: false,
      },
    ],
    4000,
    4,
    2,
  )

  assert.equal(res.targetBudgetCny, 4000)
  assert.equal(res.totalActiveCny, 1400)
  assert.equal(res.paidCny, 600)
  assert.equal(res.unpaidCny, 800)
  assert.equal(res.remainingBudgetCny, 2600)
  assert.equal(res.tripDays, 4)
  assert.equal(res.elapsedDays, 2)
  assert.equal(res.remainingDays, 2)
  assert.equal(res.plannedDailyCny, 1000)
  assert.equal(res.actualDailyBurnCny, 300)
  assert.equal(res.safeRemainingDailyCny, 1300)
  assert.equal(res.projectedTotalCny, 1400)
  assert.equal(res.projectedVarianceCny, 2600)
  assert.equal(res.utilizationPct, 35)
  assert.equal(res.alertLevel, 'safe')
  assert.match(res.headline, /预算健康/)
})

test('analyzeDailyBurnForecastV17 handles caution, warning, over, and empty edge cases', () => {
  const emptyRes = analyzeDailyBurnForecastV17([], 2000, 3, 1)
  assert.equal(emptyRes.totalActiveCny, 0)
  assert.equal(emptyRes.alertLevel, 'safe')
  assert.equal(emptyRes.headline, '暂无有效支出，日均消耗待统计')

  const cautionRes = analyzeDailyBurnForecastV17(
    [
      {
        id: '1',
        name: '餐饮',
        category: '餐饮',
        estimated: 800,
        actual: 800,
        paid: true,
      },
    ],
    1000,
    4,
    4,
  )
  assert.equal(cautionRes.utilizationPct, 80)
  assert.equal(cautionRes.alertLevel, 'caution')
  assert.match(cautionRes.headline, /预算使用率 80%/)

  const warningRes = analyzeDailyBurnForecastV17(
    [
      {
        id: '1',
        name: '机票',
        category: '交通',
        estimated: 920,
        actual: 920,
        paid: true,
      },
    ],
    1000,
    4,
    2,
  )
  assert.equal(warningRes.utilizationPct, 92)
  assert.equal(warningRes.projectedTotalCny, 1840)
  assert.equal(warningRes.alertLevel, 'warning')
  assert.match(warningRes.headline, /预算预警/)

  const overRes = analyzeDailyBurnForecastV17(
    [
      {
        id: '1',
        name: '购物',
        category: '购物',
        estimated: 1200,
        actual: 1200,
        paid: true,
      },
    ],
    1000,
    2,
    1,
  )
  assert.equal(overRes.remainingBudgetCny, -200)
  assert.equal(overRes.safeRemainingDailyCny, 0)
  assert.equal(overRes.alertLevel, 'over')
  assert.match(overRes.headline, /已超支 ¥200/)
})

test('buildTravelBudgetV17Summary integrates v16 summary and burnForecast', () => {
  const summary = buildTravelBudgetV17Summary(
    [
      {
        id: '1',
        name: '门票',
        category: '门票',
        estimated: 200,
        actual: 250,
        shared: true,
        currency: 'CNY',
        payer: 'tangwz',
        splitMode: 'aa',
        paid: true,
        refundable: false,
      },
      {
        id: '2',
        name: '酒店',
        category: '住宿',
        estimated: 500,
        actual: 0,
        shared: true,
        currency: 'CNY',
        payer: 'lixq',
        splitMode: 'aa',
        paid: false,
        refundable: true,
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

  assert.equal(summary.v16.payerBreakdown.totalActiveCny, 750)
  assert.equal(summary.burnForecast.totalActiveCny, 750)
  assert.equal(summary.burnForecast.paidCny, 250)
  assert.equal(summary.burnForecast.unpaidCny, 500)
  assert.equal(summary.burnForecast.actualDailyBurnCny, 250)
  assert.equal(summary.burnForecast.utilizationPct, 75)
  assert.equal(summary.burnForecast.alertLevel, 'caution')
})
