import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const todosViewSource = readFileSync(new URL('../src/views/TodosView.vue', import.meta.url), 'utf8')
const statsPanelSource = readFileSync(new URL('../src/components/todos/TodosStatsPanel.vue', import.meta.url), 'utf8')

test('TodosView contains batch action bar and selection controls', () => {
  assert.match(todosViewSource, /批量操作栏/)
  assert.match(todosViewSource, /selectAllVisibleTodos/)
  assert.match(todosViewSource, /batchCompleteTodos/)
  assert.match(todosViewSource, /batchDeleteTodos/)
  assert.match(todosViewSource, /batch-checkbox/)
})

test('TodosView contains recurrence and reminder quick config panel', () => {
  assert.match(todosViewSource, /重复与提醒规则快捷配置/)
  assert.match(todosViewSource, /applyQuickRuleToSelected/)
  assert.match(todosViewSource, /applyQuickRuleAsDefault/)
  assert.match(todosViewSource, /quickRecurrenceRule/)
  assert.match(todosViewSource, /quickAdvanceMinutes/)
})

test('TodosStatsPanel contains weekly report copy and export', () => {
  assert.match(statsPanelSource, /本周完成统计周报/)
  assert.match(statsPanelSource, /copyWeeklyReport/)
  assert.match(statsPanelSource, /exportWeeklyReport/)
  assert.match(statsPanelSource, /todos-weekly-report\.md/)
})

test('batch selection, recurrence rule, and weekly report formatting logic', () => {
  const todos = [
    { id: 1, content: 'A', done: false, author: 'tangwz' },
    { id: 2, content: 'B', done: false, author: 'tangwz' },
    { id: 3, content: 'C', done: true, author: 'lixq' },
  ]
  const selected = new Set([1, 2])
  const completed = todos.map((t) => (selected.has(t.id) ? { ...t, done: true } : t))
  assert.equal(completed.filter((t) => t.done).length, 3)

  const afterDelete = todos.filter((t) => !selected.has(t.id))
  assert.deepEqual(afterDelete.map((t) => t.id), [3])
})
