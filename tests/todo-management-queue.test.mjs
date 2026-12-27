import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { filterTodoManagementQueue, replaceOwnedTodoMetadata } from '../src/lib/todo-management-queue.ts'

const at = (value) => new Date(value).getTime()
const todos = [
  { id: 1, content: 'Book a table', done: false, author: 'tangwz', created_at: 1 },
  { id: 2, content: 'Buy flowers', done: false, author: 'lixq', created_at: 2 },
  { id: 3, content: 'Send photos', done: true, author: 'tangwz', created_at: 3 },
  { id: 4, content: 'Walk together', done: false, author: 'lixq', created_at: 4 },
]
const data = {
  currentAuthor: 'tangwz',
  nowMs: at('2025-01-15T12:00:00'),
  reminders: {
    '1': { dueAt: '2025-01-15T13:00:00', priority: 'high' },
    '2': { dueAt: '2025-01-14T13:00:00', priority: 'medium' },
    '3': { dueAt: '2025-01-15T13:00:00', priority: 'high' },
  },
  tags: { '1': ['date-night'], '2': ['flowers'] },
  assignees: { '1': 'shared', '2': 'tangwz' },
  comments: { '4': [{ text: 'ask about the reservation' }] },
}

test('management queue composes text, tag, status, author ownership, and priority facets', () => {
  const result = filterTodoManagementQueue(todos, {
    ...data,
    query: 'date-night',
    status: 'pending',
    owner: 'mine',
    priority: 'high',
  })
  assert.deepEqual(result.map((todo) => todo.id), [1])
})

test('management ownership follows immutable server author, never a local shared assignee', () => {
  assert.deepEqual(filterTodoManagementQueue(todos, { ...data, owner: 'mine' }).map((todo) => todo.id), [1, 3])
  assert.deepEqual(filterTodoManagementQueue(todos, { ...data, owner: 'others' }).map((todo) => todo.id), [2, 4])
  assert.deepEqual(filterTodoManagementQueue(todos, { ...data, currentAuthor: null, owner: 'mine' }), [])
})

test('management queue searches locally stored comments and assignee labels', () => {
  assert.deepEqual(filterTodoManagementQueue(todos, { ...data, query: 'reservation' }).map((todo) => todo.id), [4])
  assert.deepEqual(filterTodoManagementQueue(todos, { ...data, query: 'shared' }).map((todo) => todo.id), [1])
})

test('date facets classify local today, overdue, scheduled, and unscheduled items correctly', () => {
  assert.deepEqual(filterTodoManagementQueue(todos, { ...data, due: 'today' }).map((todo) => todo.id), [1])
  assert.deepEqual(filterTodoManagementQueue(todos, { ...data, due: 'overdue' }).map((todo) => todo.id), [2])
  assert.deepEqual(filterTodoManagementQueue(todos, { ...data, due: 'scheduled' }).map((todo) => todo.id), [1, 2, 3])
  assert.deepEqual(filterTodoManagementQueue(todos, { ...data, due: 'unscheduled' }).map((todo) => todo.id), [4])
  assert.deepEqual(filterTodoManagementQueue(todos, { ...data, status: 'done', due: 'today' }), [])
  assert.deepEqual(filterTodoManagementQueue(todos, { ...data, due: 'today', nowMs: Number.NaN }), [])
})

test('editable local metadata is replaced for owned todos while other-author values stay untouched', () => {
  const current = { '1': 'old-tangwz', '2': 'old-lixq', '3': 'old-tangwz-2', '9': 'orphan' }
  const next = { '2': 'forged-change', '3': 'new-tangwz' }
  assert.deepEqual(replaceOwnedTodoMetadata(current, next, todos.slice(0, 3), 'tangwz'), {
    '2': 'old-lixq', '3': 'new-tangwz', '9': 'orphan',
  })
  assert.deepEqual(replaceOwnedTodoMetadata(current, { '3': undefined }, todos.slice(0, 3), 'tangwz'), {
    '2': 'old-lixq', '9': 'orphan',
  })
  assert.deepEqual(replaceOwnedTodoMetadata(current, {}, todos.slice(0, 3), 'lixq'), {
    '1': 'old-tangwz', '3': 'old-tangwz-2', '9': 'orphan',
  })
})

test('TodosView gates server writes by author and clears selection on lock or session change', () => {
  const source = readFileSync(new URL('../src/views/TodosView.vue', import.meta.url), 'utf8')
  assert.match(source, /if \(!todo \|\| !isMine\(todo\)\) return false/)
  assert.match(source, /if \(!loggedIn\.value \|\| !todo \|\| !isMine\(todo\) \|\| removing\.value\.has\(id\) \|\| toggling\.value\.has\(id\)\) return false/)
  assert.match(source, /if \(currentSession !== sessionId \|\| !loggedIn\.value\) return/)
  assert.match(source, /batchMode\.value = false\s+batchBusy\.value = false\s+selectedTodoIds\.value = \[\]/)
  assert.match(source, /仅可批量处理服务端 author 与当前登录身份一致/)
  assert.match(source, /失败项保留/)
  assert.match(source, /此操作逐条执行/)
  assert.match(source, /function setTodoRecurrence\(id: number, rule: TodoRecurrenceRule\): void \{\s+const todo = todos\.value\.find\(\(item\) => item\.id === id\)\s+if \(!loggedIn\.value \|\| !todo \|\| !isMine\(todo\)\) return/)
  assert.match(source, /filterTodoManagementQueue\(todos\.value/)
})
