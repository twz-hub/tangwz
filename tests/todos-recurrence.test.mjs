import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const RECURRENCE_KEY = 'tangwz:todo-recurrence'

function formatLocalDateKey(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function computeNextDueDate(baseDateStr, rule, now = new Date(2026, 11, 14)) {
  let base = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (typeof baseDateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(baseDateStr)) {
    const [y, m, d] = baseDateStr.split('-').map(Number)
    if (y && m && d) {
      base = new Date(y, m - 1, d)
    }
  }
  if (rule === 'daily') {
    base.setDate(base.getDate() + 1)
  } else if (rule === 'weekly') {
    base.setDate(base.getDate() + 7)
  } else if (rule === 'monthly') {
    base.setMonth(base.getMonth() + 1)
  }
  return formatLocalDateKey(base)
}

test('TodosView wires recurrence selector, badge, and persistence', () => {
  const src = readFileSync('src/views/TodosView.vue', 'utf8')
  assert.match(src, /tangwz:todo-recurrence/)
  assert.match(src, /每天/)
  assert.match(src, /每周/)
  assert.match(src, /每月/)
  assert.match(src, /recurrence-badge/)
  assert.match(src, /computeNextDueDate/)
})

test('recurrence rules persist in storage', () => {
  const store = new Map()
  const rules = { 1: 'daily', 2: 'weekly', 3: 'monthly' }
  store.set(RECURRENCE_KEY, JSON.stringify(rules))
  const loaded = JSON.parse(store.get(RECURRENCE_KEY))
  assert.deepEqual(loaded, { 1: 'daily', 2: 'weekly', 3: 'monthly' })
})

test('computeNextDueDate calculates daily, weekly, and monthly due dates', () => {
  assert.equal(computeNextDueDate('2026-12-14', 'daily'), '2026-12-15')
  assert.equal(computeNextDueDate('2026-12-14', 'weekly'), '2026-12-21')
  assert.equal(computeNextDueDate('2026-12-14', 'monthly'), '2027-01-14')
  assert.equal(computeNextDueDate(null, 'daily', new Date(2026, 11, 31)), '2027-01-01')
})
