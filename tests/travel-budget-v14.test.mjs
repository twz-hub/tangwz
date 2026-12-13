import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeBudgetVarianceV14,
  buildTravelBudgetV14Summary,
} from '../src/lib/travel-budget.ts'

test('analyzeBudgetVarianceV14 computes tracked variance, overrunItems, and savedItems', () => {
  const res = analyzeBudgetVarianceV14([
    {
      id: '1',
      name: '机票',
      category: '交通',
      estimated: 1000,
      actual: 1300,
      shared: true,
      currency: 'CNY',
    },
    {
      id: '2',
      name: '酒店',
      category: '住宿',
      estimated: 1000,
      actual: 850,
      shared: true,
      currency: 'CNY',
    },
    {
      id: '3',
      name: '餐饮',
      category: '餐饮',
      estimated: 400,
      actual: 500,
      shared: true,
      currency: 'CNY',
    },
    {
      id: '4',
      name: '门票',
      category: '门票',
      estimated: 200,
      actual: 200,
      shared: true,
      currency: 'CNY',
    },
    {
      id: '5',
      name: '伴手礼',
      category: '购物',
      estimated: 300,
      actual: 0,
      shared: true,
      currency: 'CNY',
    },
  ])

  assert.equal(res.trackedCount, 4)
  assert.equal(res.untrackedCount, 1)
  assert.equal(res.trackedEstimatedCny, 2600)
  assert.equal(res.trackedActualCny, 2850)
  assert.equal(res.netVarianceCny, 250)
  assert.equal(res.variancePct, 10)
  assert.deepEqual(
    res.overrunItems.map((i) => i.id),
    ['1', '3'],
  )
  assert.deepEqual(
    res.savedItems.map((i) => i.id),
    ['2'],
  )
  assert.match(res.headline, /已录 4 项实付 · 超出预估 ¥250（\+10%）/)
})

test('analyzeBudgetVarianceV14 handles empty, untracked, savings, and exact match edge cases', () => {
  const emptyRes = analyzeBudgetVarianceV14([])
  assert.equal(emptyRes.trackedCount, 0)
  assert.equal(emptyRes.headline, '暂无预算项目')

  const untrackedRes = analyzeBudgetVarianceV14([
    {
      id: '1',
      name: '高铁',
      category: '交通',
      estimated: 300,
      actual: 0,
      shared: true,
      currency: 'CNY',
    },
  ])
  assert.equal(untrackedRes.trackedCount, 0)
  assert.equal(untrackedRes.untrackedCount, 1)
  assert.equal(untrackedRes.headline, '尚无实付记录，暂无法对比预估偏差')

  const savedRes = analyzeBudgetVarianceV14([
    {
      id: '1',
      name: '民宿',
      category: '住宿',
      estimated: 500,
      actual: 400,
      shared: true,
      currency: 'CNY',
    },
  ])
  assert.equal(savedRes.netVarianceCny, -100)
  assert.equal(savedRes.variancePct, -20)
  assert.match(savedRes.headline, /低于预估 ¥100（-20%）/)

  const exactRes = analyzeBudgetVarianceV14([
    {
      id: '1',
      name: '门票',
      category: '门票',
      estimated: 150,
      actual: 150,
      shared: true,
      currency: 'CNY',
    },
  ])
  assert.equal(exactRes.netVarianceCny, 0)
  assert.equal(exactRes.headline, '已录 1 项实付 · 与预估完全一致')
})

test('buildTravelBudgetV14Summary integrates v13 summary and variance', () => {
  const summary = buildTravelBudgetV14Summary(
    [
      {
        id: '1',
        name: '门票',
        category: '门票',
        estimated: 200,
        actual: 250,
        shared: true,
        currency: 'CNY',
        paid: true,
      },
      {
        id: '2',
        name: '晚餐',
        category: '餐饮',
        estimated: 300,
        actual: 0,
        shared: true,
        currency: 'CNY',
        paid: false,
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

  assert.equal(summary.v13.paymentReadiness.paidTotalCny, 250)
  assert.equal(summary.variance.trackedCount, 1)
  assert.equal(summary.variance.untrackedCount, 1)
  assert.equal(summary.variance.netVarianceCny, 50)
})
