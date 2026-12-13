import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeBudgetOverrunV11,
  buildTravelBudgetV11Summary,
} from '../src/lib/travel-budget.ts'

test('analyzeBudgetOverrunV11 classifies safe/warning/danger/critical overall tiers', () => {
  const safeRes = analyzeBudgetOverrunV11(
    [
      {
        id: '1',
        name: '高铁',
        category: '交通',
        estimated: 600,
        actual: 600,
        shared: true,
        currency: 'CNY',
      },
    ],
    1000,
  )
  assert.equal(safeRes.overallTier, 'safe')
  assert.equal(safeRes.usagePct, 60)
  assert.equal(safeRes.remainingCny, 400)

  const warningRes = analyzeBudgetOverrunV11(
    [
      {
        id: '1',
        name: '酒店',
        category: '住宿',
        estimated: 900,
        actual: 850,
        shared: true,
        currency: 'CNY',
      },
    ],
    1000,
  )
  assert.equal(warningRes.overallTier, 'warning')
  assert.equal(warningRes.usagePct, 85)

  const dangerRes = analyzeBudgetOverrunV11(
    [
      {
        id: '1',
        name: '机票',
        category: '交通',
        estimated: 1000,
        actual: 960,
        shared: true,
        currency: 'CNY',
      },
    ],
    1000,
  )
  assert.equal(dangerRes.overallTier, 'danger')
  assert.equal(dangerRes.usagePct, 96)

  const criticalRes = analyzeBudgetOverrunV11(
    [
      {
        id: '1',
        name: '购物',
        category: '购物',
        estimated: 1000,
        actual: 1200,
        shared: true,
        currency: 'CNY',
      },
    ],
    1000,
  )
  assert.equal(criticalRes.overallTier, 'critical')
  assert.equal(criticalRes.usagePct, 120)
  assert.equal(criticalRes.remainingCny, -200)
})

test('analyzeBudgetOverrunV11 computes category share percentages and sorts by activeCny desc', () => {
  const res = analyzeBudgetOverrunV11(
    [
      {
        id: '1',
        name: '机票',
        category: '交通',
        estimated: 1000,
        actual: 1200,
        shared: true,
        currency: 'CNY',
      },
      {
        id: '2',
        name: '酒店',
        category: '住宿',
        estimated: 1000,
        actual: 800,
        shared: true,
        currency: 'CNY',
      },
    ],
    2500,
    { 交通: 1000 },
  )

  assert.equal(res.categoryShares.length, 2)
  assert.equal(res.categoryShares[0].category, '交通')
  assert.equal(res.categoryShares[0].sharePct, 60)
  assert.equal(res.categoryShares[0].overrunPct, 20)
  assert.equal(res.categoryShares[0].tier, 'critical')
  assert.equal(res.categoryShares[1].category, '住宿')
  assert.equal(res.categoryShares[1].sharePct, 40)
  assert.equal(res.categoryShares[1].tier, 'safe')
})

test('buildTravelBudgetV11Summary integrates v10 summary and overrunAlert', () => {
  const summary = buildTravelBudgetV11Summary(
    [
      {
        id: '1',
        name: '东京酒店',
        category: '住宿',
        estimated: 20000,
        actual: 22000,
        shared: true,
        paid: true,
        currency: 'JPY',
        rateToCny: 0.05,
      },
    ],
    1000,
    3,
    1,
    ['Tangwz', 'Lixq'],
    { 住宿: 1000 },
    10,
  )

  assert.equal(summary.v10.fxBuffer.totalDeltaCny, 110)
  assert.equal(summary.overrunAlert.overallTier, 'critical')
  assert.equal(summary.overrunAlert.usagePct, 110)
  assert.equal(summary.overrunAlert.categoryShares[0].category, '住宿')
})
