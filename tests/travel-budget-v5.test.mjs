import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeRemainingSafeSpend,
  summarizeCurrencyExposure,
} from '../src/lib/travel-budget.ts'

test('computeRemainingSafeSpend computes healthy, caution, and over states', () => {
  const items = [
    { id: '1', name: '机票', category: '交通', estimated: 1000, actual: 1000, shared: true },
    { id: '2', name: '酒店', category: '住宿', estimated: 800, actual: 0, shared: true },
  ]

  const healthy = computeRemainingSafeSpend(items, 3000, 4, 1)
  assert.equal(healthy.remainingDays, 3)
  assert.equal(healthy.remainingBudgetCny, 1200)
  assert.equal(healthy.safeDailySpendCny, 400)
  assert.equal(healthy.status, 'healthy')
  assert.equal(healthy.statusLabel, '预算充裕')

  const caution = computeRemainingSafeSpend(items, 2000, 4, 2)
  assert.equal(caution.remainingDays, 2)
  assert.equal(caution.remainingBudgetCny, 200)
  assert.equal(caution.safeDailySpendCny, 100)
  assert.equal(caution.status, 'caution')
  assert.equal(caution.statusLabel, '接近上限')

  const over = computeRemainingSafeSpend(items, 1500, 4, 2)
  assert.equal(over.remainingBudgetCny, -300)
  assert.equal(over.safeDailySpendCny, 0)
  assert.equal(over.status, 'over')
  assert.equal(over.statusLabel, '已超预算')

  const finished = computeRemainingSafeSpend(items, 3000, 3, 5)
  assert.equal(finished.remainingDays, 0)
  assert.equal(finished.safeDailySpendCny, 0)
})

test('summarizeCurrencyExposure aggregates original and CNY totals by currency', () => {
  const items = [
    { id: '1', name: 'JR Pass', category: '交通', estimated: 10000, actual: 0, shared: true, currency: 'JPY', rateToCny: 0.05 },
    { id: '2', name: '拉面', category: '餐饮', estimated: 2000, actual: 2500, shared: true, currency: 'JPY', rateToCny: 0.05 },
    { id: '3', name: '高铁', category: '交通', estimated: 300, actual: 300, shared: true, currency: 'CNY' },
  ]

  const exposure = summarizeCurrencyExposure(items)
  assert.equal(exposure.length, 2)

  const cny = exposure.find((e) => e.currency === 'CNY')
  const jpy = exposure.find((e) => e.currency === 'JPY')
  assert.ok(cny && jpy)
  assert.equal(cny.originalTotal, 300)
  assert.equal(cny.cnyTotal, 300)
  assert.equal(cny.count, 1)

  assert.equal(jpy.originalTotal, 12500)
  assert.equal(jpy.cnyTotal, 625)
  assert.equal(jpy.count, 2)
  assert.equal(jpy.symbol, 'JP¥')

  assert.deepEqual(summarizeCurrencyExposure([]), [])
})
