import test from 'node:test'
import assert from 'node:assert/strict'
import {
  QUADRANT_META,
  classifyTodoQuadrant,
  groupTodosByQuadrant,
} from '../src/lib/todoQuadrants.ts'

test('QUADRANT_META defines all 4 Eisenhower quadrants in order', () => {
  assert.deepEqual(
    QUADRANT_META.map((q) => q.key),
    ['q1', 'q2', 'q3', 'q4'],
  )
})

test('classifyTodoQuadrant respects explicit quadrantMap over derived metadata', () => {
  const todo = { id: 10, content: '普通事项' }
  assert.equal(
    classifyTodoQuadrant(todo, {
      quadrantMap: { '10': 'q1' },
      reminders: { '10': { priority: 'normal' } },
    }),
    'q1',
  )
})

test('classifyTodoQuadrant derives quadrants from priority, dueAt, and keywords', () => {
  const nowMs = Date.parse('2026-12-12T00:00:00Z')

  // high priority -> important & urgent (q1)
  assert.equal(
    classifyTodoQuadrant(
      { id: 1, content: '买机票' },
      { reminders: { '1': { priority: 'high' } }, nowMs },
    ),
    'q1',
  )

  // medium priority without near due date -> important & not urgent (q2)
  assert.equal(
    classifyTodoQuadrant(
      { id: 2, content: '年度体检' },
      {
        reminders: { '2': { priority: 'medium', dueAt: '2026-12-30T00:00:00Z' } },
        nowMs,
      },
    ),
    'q2',
  )

  // normal priority with dueAt within 48h -> urgent & not important (q3)
  assert.equal(
    classifyTodoQuadrant(
      { id: 3, content: '取快递' },
      {
        reminders: { '3': { priority: 'normal', dueAt: '2026-12-13T12:00:00Z' } },
        nowMs,
      },
    ),
    'q3',
  )

  // keyword #紧急 -> q3
  assert.equal(
    classifyTodoQuadrant({ id: 4, content: '交水电费 #紧急' }, { nowMs }),
    'q3',
  )

  // no metadata or keywords -> q4
  assert.equal(
    classifyTodoQuadrant({ id: 5, content: '整理书架' }, { nowMs }),
    'q4',
  )
})

test('groupTodosByQuadrant groups todos into q1..q4 buckets', () => {
  const todos = [
    { id: 1, content: '重要且紧急 #重要 #紧急' },
    { id: 2, content: '重要不紧急 #重要' },
    { id: 3, content: '紧急不重要 #紧急' },
    { id: 4, content: '随便看看' },
  ]
  const grouped = groupTodosByQuadrant(todos)
  assert.deepEqual(grouped.q1.map((t) => t.id), [1])
  assert.deepEqual(grouped.q2.map((t) => t.id), [2])
  assert.deepEqual(grouped.q3.map((t) => t.id), [3])
  assert.deepEqual(grouped.q4.map((t) => t.id), [4])
})
