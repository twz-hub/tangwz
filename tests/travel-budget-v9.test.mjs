import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeCategoryVariances,
  buildTravelBudgetV9Summary,
  computeBudgetHealthScoreV9,
} from '../src/lib/travel-budget.ts'

test('analyzeCategoryVariances computes variance, cap usage, and sorts by abs variance', () => {
  const items = [
    {
      id: '1',
      name: '机票',
      category: '交通',
      estimated: 1000,
      actual: 1300,
      shared: true,
      paid: true,
      currency: 'CNY',
    },
    {
      id: '2',
      name: '酒店',
      category: '住宿',
      estimated: 1000,
      actual: 800,
      shared: true,
      paid: true,
      currency: 'CNY',
    },
    {
      id: '3',
      name: '晚餐',
      category: '餐饮',
      estimated: 300,
      actual: 300,
      shared: true,
      paid: true,
      currency: 'CNY',
    },
  ]

  const variances = analyzeCategoryVariances(items, { 交通: 1200, 住宿: 1000 })
  assert.equal(variances.length, 3)
  assert.equal(variances[0].category, '交通')
  assert.equal(variances[0].varianceCny, 300)
  assert.equal(variances[0].variancePct, 30)
  assert.equal(variances[0].capCny, 1200)
  assert.equal(variances[0].capUsagePct, 108.33)
  assert.equal(variances[0].status, 'over')

  assert.equal(variances[1].category, '住宿')
  assert.equal(variances[1].varianceCny, -200)
  assert.equal(variances[1].status, 'under')

  assert.equal(variances[2].category, '餐饮')
  assert.equal(variances[2].varianceCny, 0)
  assert.equal(variances[2].status, 'on_track')
})

test('analyzeCategoryVariances handles empty items and cap-only categories', () => {
  const empty = analyzeCategoryVariances([])
  assert.deepEqual(empty, [])

  const capOnly = analyzeCategoryVariances([], { 购物: 500 })
  assert.equal(capOnly.length, 1)
  assert.equal(capOnly[0].category, '购物')
  assert.equal(capOnly[0].itemCount, 0)
  assert.equal(capOnly[0].capCny, 500)
  assert.equal(capOnly[0].capUsagePct, 0)
  assert.equal(capOnly[0].status, 'on_track')
})

test('computeBudgetHealthScoreV9 penalizes overruns and unpaid ratio', () => {
  const summary = buildTravelBudgetV9Summary(
    [
      {
        id: '1',
        name: '机票',
        category: '交通',
        estimated: 1000,
        actual: 1500,
        shared: true,
        paid: true,
        currency: 'CNY',
      },
      {
        id: '2',
        name: '酒店',
        category: '住宿',
        estimated: 1200,
        actual: 0,
        shared: true,
        paid: false,
        currency: 'CNY',
      },
    ],
    2000,
    4,
    2,
    ['Tangwz', 'Lixq'],
    { 交通: 1200 },
  )

  assert.equal(summary.v8.runway.projectedStatus, 'over')
  assert.ok(summary.health.score < 85)
  assert.ok(['B', 'C', 'D'].includes(summary.health.grade))
  assert.ok(summary.health.reasons.length >= 2)
})

test('computeBudgetHealthScoreV9 returns grade A for healthy budget', () => {
  const healthy = buildTravelBudgetV9Summary(
    [
      {
        id: '1',
        name: '高铁',
        category: '交通',
        estimated: 500,
        actual: 500,
        shared: true,
        paid: true,
        currency: 'CNY',
      },
    ],
    2000,
    3,
    1,
  )

  assert.equal(healthy.health.score, 100)
  assert.equal(healthy.health.grade, 'A')
  assert.equal(healthy.health.label, '健康')
})
