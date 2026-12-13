import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzePaymentReadinessV13,
  buildTravelBudgetV13Summary,
} from '../src/lib/travel-budget.ts'

test('analyzePaymentReadinessV13 computes paid/unpaid totals and top unpaid items', () => {
  const res = analyzePaymentReadinessV13([
    {
      id: '1',
      name: '机票',
      category: '交通',
      estimated: 1200,
      actual: 1200,
      shared: true,
      currency: 'CNY',
      paid: true,
      refundable: false,
    },
    {
      id: '2',
      name: '酒店',
      category: '住宿',
      estimated: 1000,
      actual: 0,
      shared: true,
      currency: 'CNY',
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
      currency: 'CNY',
      paid: false,
      refundable: false,
    },
    {
      id: '4',
      name: '门票',
      category: '门票',
      estimated: 200,
      actual: 0,
      shared: true,
      currency: 'CNY',
      paid: false,
      refundable: true,
    },
    {
      id: '5',
      name: '餐饮',
      category: '餐饮',
      estimated: 100,
      actual: 0,
      shared: true,
      currency: 'CNY',
      paid: false,
      refundable: false,
    },
  ])

  assert.equal(res.totalItems, 5)
  assert.equal(res.paidCount, 1)
  assert.equal(res.unpaidCount, 4)
  assert.equal(res.paidTotalCny, 1200)
  assert.equal(res.unpaidTotalCny, 1800)
  assert.equal(res.completionPct, 40)
  assert.equal(res.refundableUnpaidCny, 1200)
  assert.equal(res.nonRefundablePaidCny, 1200)
  assert.equal(res.topUnpaidItems.length, 3)
  assert.deepEqual(
    res.topUnpaidItems.map((i) => i.id),
    ['2', '3', '4'],
  )
})

test('analyzePaymentReadinessV13 handles empty and all-paid edge cases', () => {
  const emptyRes = analyzePaymentReadinessV13([])
  assert.equal(emptyRes.totalItems, 0)
  assert.equal(emptyRes.completionPct, 100)
  assert.equal(emptyRes.headline, '暂无预算项目')

  const allPaidRes = analyzePaymentReadinessV13([
    {
      id: '1',
      name: '高铁',
      category: '交通',
      estimated: 300,
      actual: 300,
      shared: true,
      currency: 'CNY',
      paid: true,
    },
  ])
  assert.equal(allPaidRes.unpaidCount, 0)
  assert.equal(allPaidRes.completionPct, 100)
  assert.match(allPaidRes.headline, /全部 1 项已结清/)
})

test('buildTravelBudgetV13Summary integrates v12 summary and paymentReadiness', () => {
  const summary = buildTravelBudgetV13Summary(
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

  assert.equal(summary.v12.forecast.activeTotalCny, 500)
  assert.equal(summary.paymentReadiness.paidTotalCny, 200)
  assert.equal(summary.paymentReadiness.unpaidTotalCny, 300)
  assert.equal(summary.paymentReadiness.completionPct, 40)
})
