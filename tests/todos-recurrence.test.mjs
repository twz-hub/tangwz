import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('TodosView wires recurrence selector, badge, and persistence', () => {
  const src = readFileSync('src/views/TodosView.vue', 'utf8')
  assert.match(src, /tangwz:todo-recurrence/)
  assert.match(src, /每天/)
  assert.match(src, /每周/)
  assert.match(src, /每月/)
  assert.match(src, /recurrence-badge/)
  assert.match(src, /computeNextDueDate/)
})
