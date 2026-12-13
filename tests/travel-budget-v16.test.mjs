import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzePayerBreakdownV16,
  buildTravelBudgetV16Summary,
} from '../src/lib/travel-budget.ts'

test('analyzePayerBreakdownV16 computes payer totals, paid/unpaid split, split modes, and net balances', () => {
  const res = analyzePayerBreakdownV16(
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
        estimated: 1000,
        actual: 0,
        shared: true,
        currency: 'CNY',
        payer: 'lixq',
        splitMode: 'custom',
        tangwzRatio: 70,
        paid: false,
      },
      {
        id: '3',
        name: '个人伴手礼',
        category: '购物',
        estimated: 200,
        actual: 200,
        shared: false,
        currency: 'CNY',
        payer: 'lixq',
        splitMode: 'payer_only',
        paid: true,
      },
    ],
    ['Tangwz', 'Lixq'],
  )

  assert.equal(res.totalActiveCny, 1800)
  assert.equal(res.tangwz.paidCny, 600)
  assert.equal(res.tangwz.unpaidCny, 0)
  assert.equal(res.tangwz.totalCny, 600)
  assert.equal(res.tangwz.shareCny, 1000) // 300 (aa) + 700 (70% of 1000)
  assert.equal(res.tangwz.netBalanceCny, -400)
  assert.equal(res.tangwz.itemCount, 1)

  assert.equal(res.lixq.paidCny, 200)
  assert.equal(res.lixq.unpaidCny, 1000)
  assert.equal(res.lixq.totalCny, 1200)
  assert.equal(res.lixq.shareCny, 800) // 300 (aa) + 300 (30% of 1000) + 200 (payer_only)
  assert.equal(res.lixq.netBalanceCny, 400)
  assert.equal(res.lixq.itemCount, 2)

  assert.deepEqual(res.bySplitMode, {
    aaCount: 1,
    aaCny: 600,
    payerOnlyCount: 1,
    payerOnlyCny: 200,
    customCount: 1,
    customCny: 1000,
  })
  assert.match(res.headline, /Lixq 垫付较多（净多付 ¥400）/)
})

test('analyzePayerBreakdownV16 handles empty and balanced edge cases', () => {
  const emptyRes = analyzePayerBreakdownV16([])
  assert.equal(emptyRes.totalActiveCny, 0)
  assert.equal(emptyRes.headline, '暂无有效分摊项目')

  const balanced = analyzePayerBreakdownV16([
    {
      id: '1',
      name: '正餐',
      category: '餐饮',
      estimated: 200,
      actual: 200,
      shared: true,
      payer: 'tangwz',
      splitMode: 'aa',
      paid: true,
    },
    {
      id: '2',
      name: '门票',
      category: '门票',
      estimated: 200,
      actual: 200,
      shared: true,
      payer: 'lixq',
      splitMode: 'aa',
      paid: true,
    },
  ])
  assert.equal(balanced.tangwz.netBalanceCny, 0)
  assert.equal(balanced.lixq.netBalanceCny, 0)
  assert.match(balanced.headline, /各自承担均衡/)
})

test('buildTravelBudgetV16Summary integrates v15 summary and payerBreakdown', () => {
  const summary = buildTravelBudgetV16Summary(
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

  assert.equal(summary.v15.refundRisk.totalActiveCny, 750)
  assert.equal(summary.payerBreakdown.totalActiveCny, 750)
  assert.equal(summary.payerBreakdown.tangwz.totalCny, 250)
  assert.equal(summary.payerBreakdown.lixq.totalCny, 500)
  assert.equal(summary.payerBreakdown.tangwz.netBalanceCny, -125)
  assert.equal(summary.payerBreakdown.lixq.netBalanceCny, 125)
})
