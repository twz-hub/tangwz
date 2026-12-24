import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import {
  addTodoComment,
  appendTodoActivity,
  deleteTodoComment,
  sanitizeTodoActivityLog,
  sanitizeTodoComments,
} from '../src/lib/todosCollaboration.ts'

test('the collaboration checkbox and disclosure identify the todo they control', () => {
  const panel = readFileSync(new URL('../src/components/todos/TodosCollabPanel.vue', import.meta.url), 'utf8')
  const checkbox = panel.match(/<input\b[^>]*@change="toggleSelect\(item.id\)"[^>]*>/)?.[0]
  assert.match(checkbox, /:aria-label="`选择待办：\$\{item.content\}`"/)
  const expand = panel.match(/<button\b[^>]*class="cp-expand-btn"[^>]*>/)?.[0]
  assert.match(expand, /:aria-expanded="expandedTodoId === item.id"/)
  assert.match(expand, /:aria-label="`[^`]*\$\{item.content\}/)
})

test('todos collaboration: add, sanitize, and delete comments', () => {
  const empty = {}
  const ignored = addTodoComment(empty, 101, 'tangwz', '   ', 1000)
  assert.equal(ignored.comment, null)
  assert.deepEqual(ignored.next, {})

  const { next: afterFirst, comment: c1 } = addTodoComment(empty, 101, 'tangwz', '记得带伞', 1000)
  assert.ok(c1)
  assert.equal(c1.todoId, 101)
  assert.equal(c1.author, 'tangwz')
  assert.equal(c1.text, '记得带伞')

  const { next: afterSecond, comment: c2 } = addTodoComment(afterFirst, 101, 'lixq', '收到啦', 2000)
  assert.ok(c2)
  assert.equal(afterSecond['101'].length, 2)

  const sanitized = sanitizeTodoComments({
    '101': [c1, c2, { id: '', todoId: 101, author: 'tangwz', text: 'bad', createdAt: 1 }],
    bad: 'not-array',
  })
  assert.equal(sanitized['101'].length, 2)
  assert.equal(sanitized.bad, undefined)

  const afterDelete = deleteTodoComment(afterSecond, 101, c1.id)
  assert.equal(afterDelete['101'].length, 1)
  assert.equal(afterDelete['101'][0].id, c2.id)

  const afterDeleteAll = deleteTodoComment(afterDelete, 101, c2.id)
  assert.equal(afterDeleteAll['101'], undefined)
})

test('todos collaboration: append and sanitize activity log', () => {
  let log = []
  log = appendTodoActivity(
    log,
    {
      todoId: 7,
      todoContent: '买菜',
      type: 'assignee',
      actor: 'tangwz',
      detail: '负责人切换为 共同',
    },
    1000,
  )
  log = appendTodoActivity(
    log,
    {
      todoId: 7,
      todoContent: '买菜',
      type: 'status',
      actor: 'lixq',
      detail: '标记为已完成',
    },
    2000,
  )
  log = appendTodoActivity(
    log,
    {
      todoId: 7,
      todoContent: '买菜',
      type: 'comment-add',
      actor: 'lixq',
      detail: '新增评论：买好了',
    },
    3000,
  )

  assert.equal(log.length, 3)
  assert.equal(log[0].type, 'comment-add')
  assert.equal(log[1].type, 'status')
  assert.equal(log[2].type, 'assignee')

  const sanitized = sanitizeTodoActivityLog([
    ...log,
    { id: '', todoId: 7, todoContent: 'x', type: 'status', actor: 'tangwz', detail: 'bad', createdAt: 1 },
  ])
  assert.equal(sanitized.length, 3)
})

test('TodosView wires assignee, comment drawer, and activity log panel', () => {
  const src = readFileSync(new URL('../src/views/TodosView.vue', import.meta.url), 'utf8')
  assert.match(src, /cycleAssignee/)
  assert.match(src, /showActivityLogPanel/)
  assert.match(src, /clearTodoActivityLog/)
  assert.match(src, /submitTodoComment/)
  assert.match(src, /removeTodoComment/)
  assert.match(src, /TODO_COMMENTS_STORAGE_KEY/)
  assert.match(src, /TODO_ACTIVITY_STORAGE_KEY/)
})
