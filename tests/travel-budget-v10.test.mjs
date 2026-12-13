import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeCategoryVariances,
  buildTravelBudgetV10Summary,
  simulateCurrencyBufferV10,
  suggestCategoryReallocationsV10,
} from '../src/lib/travel-budget.ts'

test('simulateCurrencyBufferV10 applies buffer only to non-CNY items and sorts by delta', () => {
  const items = [
    {
      id: '1',
      name: '国内机票',
      category: '交通',
      estimated: 1000,
      actual: 1000,
      shared: true,
      currency: 'CNY',
    },
    {
      id: '2',
      name: '东京酒店',
      category: '住宿',
      estimated: 20000,
      actual: 20000,
      shared: true,
      currency: 'JPY',
      rateToCny: 0.05,
    },
    {
      id: '3',
      name: '美元门票',
      category: '门票',
      estimated: 100,
      actual: 100,
      shared: true,
      currency: 'USD',
      rateToCny: 7.2,
    },
  ]

  const res = simulateCurrencyBufferV10(items, 10)
  assert.equal(res.bufferPct, 10)
  assert.equal(res.baseCny, 2720)
  assert.equal(res.bufferedCny, 2892)
  assert.equal(res.totalDeltaCny, 172)
  assert.equal(res.currencies.length, 2)
  assert.equal(res.currencies[0].currency, 'JPY')
  assert.equal(res.currencies[0].bufferDeltaCny, 100)
  assert.equal(res.currencies[1].currency, 'USD')
  assert.equal(res.currencies[1].bufferDeltaCny, 72)
})

test('simulateCurrencyBufferV10 returns zero delta for CNY-only items', () => {
  const res = simulateCurrencyBufferV10(
    [
      {
        id: '1',
        name: '高铁',
        category: '交通',
        estimated: 500,
        actual: 500,
        shared: true,
        currency: 'CNY',
      },
    ],
    5,
  )

  assert.equal(res.totalDeltaCny, 0)
  assert.equal(res.baseCny, 500)
  assert.equal(res.bufferedCny, 500)
  assert.deepEqual(res.currencies, [])
})

test('suggestCategoryReallocationsV10 pairs under-budget surplus with over-budget categories', () => {
  const variances = analyzeCategoryVariances(
    [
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
        actual: 750,
        shared: true,
        currency: 'CNY',
      },
    ],
    { 交通: 1200 },
  )

  const reallocations = suggestCategoryReallocationsV10(variances)
  assert.equal(reallocations.length, 1)
  assert.equal(reallocations[0].fromCategory, '住宿')
  assert.equal(reallocations[0].toCategory, '交通')
  assert.equal(reallocations[0].amountCny, 250)
})

test('buildTravelBudgetV10Summary integrates v9 summary, fxBuffer, and reallocations', () => {
  const summary = buildTravelBudgetV10Summary(
    [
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
        estimated: 20000,
        actual: 15000,
        shared: true,
        paid: true,
        currency: 'JPY',
        rateToCny: 0.05,
      },
    ],
    3000,
    4,
    2,
    ['Tangwz', 'Lixq'],
    { 交通: 1200 },
    5,
  )

  assert.equal(summary.v9.categoryVariances.length, 2)
  assert.equal(summary.fxBuffer.bufferPct, 5)
  assert.equal(summary.fxBuffer.totalDeltaCny, 37.5)
  assert.equal(summary.reallocations.length, 1)
  assert.equal(summary.reallocations[0].fromCategory, '住宿')
  assert.equal(summary.reallocations[0].toCategory, '交通')
  assert.equal(summary.reallocations[0].amountCny, 250)
})
