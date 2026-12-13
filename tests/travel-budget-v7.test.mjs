import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeCategoryVariance,
  buildTravelBudgetV7Summary,
  computeBudgetHealthScore,
} from '../src/lib/travel-budget.ts'

test('analyzeCategoryVariance computes per-category variance, cap usage, and riskLevel', () => {
  const items = [
    {
      id: '1',
      name: '机票',
      category: '交通',
      estimated: 1000,
      actual: 1250,
      shared: true,
      currency: 'CNY',
    },
    {
      id: '2',
      name: '酒店',
      category: '住宿',
      estimated: 800,
      actual: 850,
      shared: true,
      currency: 'CNY',
    },
    {
      id: '3',
      name: '拉面',
      category: '餐饮',
      estimated: 4000,
      actual: 4000,
      shared: true,
      currency: 'JPY',
      rateToCny: 0.05,
    },
  ]

  const rows = analyzeCategoryVariance(items, { 交通: 1200, 住宿: 1000 })
  assert.equal(rows.length, 3)

  const transport = rows.find((r) => r.category === '交通')
  assert.ok(transport)
  assert.equal(transport.varianceCny, 250)
  assert.equal(transport.variancePct, 25)
  assert.equal(transport.capUsagePct, 104)
  assert.equal(transport.riskLevel, 'over')

  const hotel = rows.find((r) => r.category === '住宿')
  assert.ok(hotel)
  assert.equal(hotel.varianceCny, 50)
  assert.equal(hotel.capUsagePct, 85)
  assert.equal(hotel.riskLevel, 'warning')

  const food = rows.find((r) => r.category === '餐饮')
  assert.ok(food)
  assert.equal(food.activeCny, 200)
  assert.equal(food.riskLevel, 'ok')
})

test('computeBudgetHealthScore evaluates pacing, over-budget penalties, and grades', () => {
  const healthyItems = [
    { id: '1', name: '高铁', category: '交通', estimated: 500, actual: 500, shared: true },
  ]
  const healthy = computeBudgetHealthScore(healthyItems, 3000, 4, 2)
  assert.equal(healthy.grade, 'A')
  assert.equal(healthy.pacingStatus, 'under')
  assert.ok(healthy.score >= 85)

  const overItems = [
    { id: '1', name: '机票', category: '交通', estimated: 1000, actual: 2500, shared: true },
    { id: '2', name: '酒店', category: '住宿', estimated: 1000, actual: 2000, shared: true },
  ]
  const over = computeBudgetHealthScore(overItems, 3000, 4, 2, { 交通: 1500, 住宿: 1500 })
  assert.equal(over.pacingStatus, 'over')
  assert.ok(over.score < 50)
  assert.equal(over.grade, 'D')
})

test('buildTravelBudgetV7Summary aggregates v6, categoryVariance, health, and alertCount', () => {
  const items = [
    {
      id: '1',
      name: '酒店',
      category: '住宿',
      estimated: 1000,
      actual: 1300,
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

  const v7 = buildTravelBudgetV7Summary(items, 4000, 4, 1, ['Tangwz', 'Lixq'], { 住宿: 1200 })
  assert.equal(v7.v6.actualCny, 2000)
  assert.equal(v7.categoryVariance.length, 2)
  assert.equal(v7.alertCount, 1)
  assert.ok(v7.health.score > 0 && v7.health.score <= 100)
})
