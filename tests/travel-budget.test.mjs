import test from 'node:test'
import assert from 'node:assert/strict'

const CATEGORIES = ['交通', '住宿', '餐饮', '门票', '购物', '其他']

function storageKey(tripId) {
  return tripId != null ? `tangwz:travel-budget:${tripId}` : 'tangwz:travel-budget:draft'
}

function summarizeBudget(items, targetBudget, peopleCount) {
  const count = Math.max(1, Math.floor(peopleCount || 1))
  const totalEstimated = Math.round(items.reduce((s, it) => s + it.estimated, 0) * 100) / 100
  const totalActual = Math.round(items.reduce((s, it) => s + it.actual, 0) * 100) / 100
  const activeTotal = totalActual > 0 ? totalActual : totalEstimated
  const perPersonCost = Math.round(
    items.reduce((s, it) => {
      const base = it.actual > 0 ? it.actual : it.estimated
      return s + (it.shared ? base / count : base)
    }, 0) * 100,
  ) / 100
  const budgetDiff = Math.round((targetBudget - activeTotal) * 100) / 100
  const isOverBudget = targetBudget > 0 && budgetDiff < 0
  const breakdown = CATEGORIES.map((cat) => {
    const catItems = items.filter((it) => it.category === cat)
    const value = catItems.reduce((s, it) => s + (it.actual > 0 ? it.actual : it.estimated), 0)
    const pct = activeTotal > 0 ? Math.round((value / activeTotal) * 100) : 0
    return { category: cat, value: Math.round(value * 100) / 100, pct }
  })
  return { totalEstimated, totalActual, activeTotal, perPersonCost, budgetDiff, isOverBudget, breakdown }
}

test('storageKey uses tripId or draft', () => {
  assert.equal(storageKey(42), 'tangwz:travel-budget:42')
  assert.equal(storageKey(null), 'tangwz:travel-budget:draft')
  assert.equal(storageKey(undefined), 'tangwz:travel-budget:draft')
})

test('summarizeBudget computes AA per-person, category breakdown, and over-budget', () => {
  const items = [
    { id: '1', name: '高铁', category: '交通', estimated: 600, actual: 600, shared: true },
    { id: '2', name: '民宿', category: '住宿', estimated: 1000, actual: 1200, shared: true },
    { id: '3', name: '纪念品', category: '购物', estimated: 200, actual: 300, shared: false },
  ]
  const res = summarizeBudget(items, 2000, 2)
  assert.equal(res.totalEstimated, 1800)
  assert.equal(res.totalActual, 2100)
  assert.equal(res.perPersonCost, 1200) // (600/2) + (1200/2) + 300
  assert.equal(res.budgetDiff, -100)
  assert.equal(res.isOverBudget, true)
  assert.equal(res.breakdown.find((b) => b.category === '住宿')?.pct, 57)
})
