import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeRefundRiskV15,
  buildTravelBudgetV15Summary,
} from '../src/lib/travel-budget.ts'

test('analyzeRefundRiskV15 computes refundable vs non-refundable exposure, paid lock-in, and category breakdown', () => {
  const res = analyzeRefundRiskV15([
    {
      id: '1',
      name: '特价机票',
      category: '交通',
      estimated: 2000,
      actual: 2200,
      shared: true,
      currency: 'CNY',
      paid: true,
      refundable: false,
    },
    {
      id: '2',
      name: '可退酒店',
      category: '住宿',
      estimated: 1200,
      actual: 0,
      shared: true,
      currency: 'CNY',
      paid: false,
      refundable: true,
    },
    {
      id: '3',
      name: '演出门票',
      category: '门票',
      estimated: 600,
      actual: 600,
      shared: true,
      currency: 'CNY',
      paid: false,
      refundable: false,
    },
    {
      id: '4',
      name: '日元餐饮',
      category: '餐饮',
      estimated: 10000,
      actual: 0,
      shared: true,
      currency: 'JPY',
      rateToCny: 0.05,
      paid: true,
      refundable: false,
    },
  ])

  assert.equal(res.totalActiveCny, 4500)
  assert.equal(res.refundableCny, 1200)
  assert.equal(res.nonRefundableCny, 3300)
  assert.equal(res.refundablePct, 27)
  assert.equal(res.nonRefundablePct, 73)
  assert.equal(res.paidNonRefundableCny, 2700)
  assert.equal(res.unpaidNonRefundableCny, 600)
  assert.equal(res.riskLevel, 'high')
  assert.deepEqual(
    res.topLockedItems.map((i) => i.id),
    ['1', '3', '4'],
  )
  assert.equal(res.byCategory.length, 4)
  assert.match(res.headline, /不可退改 ¥3300（占比 73%），其中已支付锁定 ¥2700/)
})

test('analyzeRefundRiskV15 handles empty, all-refundable, and medium-risk edge cases', () => {
  const emptyRes = analyzeRefundRiskV15([])
  assert.equal(emptyRes.totalActiveCny, 0)
  assert.equal(emptyRes.riskLevel, 'low')
  assert.equal(emptyRes.headline, '暂无有效预算项目')

  const allRefundable = analyzeRefundRiskV15([
    {
      id: '1',
      name: '民宿',
      category: '住宿',
      estimated: 800,
      actual: 0,
      shared: true,
      currency: 'CNY',
      refundable: true,
    },
  ])
  assert.equal(allRefundable.nonRefundableCny, 0)
  assert.equal(allRefundable.riskLevel, 'low')
  assert.match(allRefundable.headline, /全部 ¥800 均为可退改项目/)

  const mediumRisk = analyzeRefundRiskV15([
    {
      id: '1',
      name: '高铁',
      category: '交通',
      estimated: 500,
      actual: 500,
      shared: true,
      currency: 'CNY',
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
      paid: false,
      refundable: true,
    },
  ])
  assert.equal(mediumRisk.nonRefundablePct, 50)
  assert.equal(mediumRisk.riskLevel, 'medium')
})

test('buildTravelBudgetV15Summary integrates v14 summary and refundRisk', () => {
  const summary = buildTravelBudgetV15Summary(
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

  assert.equal(summary.v14.variance.netVarianceCny, 50)
  assert.equal(summary.refundRisk.totalActiveCny, 750)
  assert.equal(summary.refundRisk.paidNonRefundableCny, 250)
  assert.equal(summary.refundRisk.refundableCny, 500)
})
