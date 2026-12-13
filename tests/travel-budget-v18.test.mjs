import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeCategoryVarianceV18,
  buildTravelBudgetV18Summary,
} from '../src/lib/travel-budget.ts'

test('analyzeCategoryVarianceV18 computes category variance, cap utilization, and alert statuses', () => {
  const report = analyzeCategoryVarianceV18(
    [
      {
        id: '1',
        name: '往返机票',
        category: '交通',
        estimated: 1200,
        actual: 1400,
        paid: true,
      },
      {
        id: '2',
        name: '海景酒店',
        category: '住宿',
        estimated: 1000,
        actual: 850,
        paid: true,
      },
      {
        id: '3',
        name: '海鲜大餐',
        category: '餐饮',
        estimated: 500,
        actual: 0,
        paid: false,
      },
      {
        id: '4',
        name: '免税店',
        category: '购物',
        estimated: 300,
        actual: 300,
        paid: true,
      },
    ],
    {
      交通: 1300,
      住宿: 1000,
      餐饮: 1000,
    },
  )

  assert.equal(report.totalEstimatedCny, 3000)
  assert.equal(report.totalActualCny, 2550)
  assert.equal(report.totalActiveCny, 3050)
  assert.deepEqual(report.overCapCategories, ['交通'])
  assert.deepEqual(report.nearCapCategories, ['住宿'])
  assert.equal(report.topSpendCategory, '交通')
  assert.match(report.headline, /交通超出分类上限/)

  const traffic = report.categories.find((c) => c.category === '交通')
  assert.ok(traffic)
  assert.equal(traffic.varianceCny, 200)
  assert.equal(traffic.variancePct, 16.67)
  assert.equal(traffic.capCny, 1300)
  assert.equal(traffic.capUtilizationPct, 107.69)
  assert.equal(traffic.status, 'over_cap')

  const hotel = report.categories.find((c) => c.category === '住宿')
  assert.ok(hotel)
  assert.equal(hotel.varianceCny, -150)
  assert.equal(hotel.status, 'near_cap')

  const food = report.categories.find((c) => c.category === '餐饮')
  assert.ok(food)
  assert.equal(food.status, 'ok')

  const shopping = report.categories.find((c) => c.category === '购物')
  assert.ok(shopping)
  assert.equal(shopping.capCny, null)
  assert.equal(shopping.status, 'no_cap')
})

test('analyzeCategoryVarianceV18 handles foreign currencies and empty edge cases', () => {
  const emptyReport = analyzeCategoryVarianceV18([])
  assert.equal(emptyReport.categories.length, 0)
  assert.equal(emptyReport.totalActiveCny, 0)
  assert.equal(emptyReport.topSpendCategory, null)
  assert.equal(emptyReport.headline, '暂无分类支出数据')

  const fxReport = analyzeCategoryVarianceV18(
    [
      {
        id: 'fx-1',
        name: '东京塔门票',
        category: '门票',
        estimated: 10000,
        actual: 12000,
        currency: 'JPY',
        rateToCny: 0.05,
        paid: true,
      },
    ],
    {
      门票: 1000,
    },
  )

  assert.equal(fxReport.totalEstimatedCny, 500)
  assert.equal(fxReport.totalActualCny, 600)
  assert.equal(fxReport.totalActiveCny, 600)
  assert.equal(fxReport.topSpendCategory, '门票')
  assert.deepEqual(fxReport.overCapCategories, [])
  assert.deepEqual(fxReport.nearCapCategories, [])
  assert.match(fxReport.headline, /各分类支出可控/)
})

test('buildTravelBudgetV18Summary integrates v17 summary and categoryVariance', () => {
  const summary = buildTravelBudgetV18Summary(
    [
      {
        id: '1',
        name: '高铁票',
        category: '交通',
        estimated: 400,
        actual: 400,
        shared: true,
        currency: 'CNY',
        payer: 'tangwz',
        splitMode: 'aa',
        paid: true,
      },
      {
        id: '2',
        name: '民宿',
        category: '住宿',
        estimated: 600,
        actual: 0,
        shared: true,
        currency: 'CNY',
        payer: 'lixq',
        splitMode: 'aa',
        paid: false,
      },
    ],
    2000,
    2,
    1,
    ['Tangwz', 'Lixq'],
    { 交通: 500, 住宿: 800 },
    5,
    2,
  )

  assert.equal(summary.v17.burnForecast.totalActiveCny, 1000)
  assert.equal(summary.categoryVariance.totalActiveCny, 1000)
  assert.equal(summary.categoryVariance.topSpendCategory, '住宿')
  assert.deepEqual(summary.categoryVariance.nearCapCategories, ['交通'])
})
