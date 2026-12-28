import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as authStorage from '../src/lib/couple-auth-storage.ts'
import { registerCoupleAuthCases } from './helpers/couple-auth-cases.mjs'
import * as reminderTools from '../src/lib/todoReminders.ts'
import * as collaborationTools from '../src/lib/todosCollaboration.ts'
import * as managementQueue from '../src/lib/todo-management-queue.ts'
import * as todoDateTools from '../src/lib/todo-date.ts'
import * as weeklyTools from '../src/lib/todosWeeklyReport.ts'

const source = readFileSync(new URL('../src/views/TodosView.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor
const componentScript = compileScript(descriptor, { id: 'TodosView' })
const script = ts.transpileModule(componentScript.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const template = ts.transpileModule(compileTemplate({
  source: descriptor.template.content, filename: 'TodosView.vue', id: 'TodosView',
  compilerOptions: { bindingMetadata: componentScript.bindings },
}).code, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const noop = () => {}
const todo = { id: 1, author: 'tangwz', content: 'A plan', done: false, created_at: 1 }

test('a stale todo toggle keeps another tab’s completion and cannot advance local recurrence or activity', async () => {
  const savedTodo = { ...todo }
  const requests = []
  const api = {
    fetchCoupleTodos: async () => [{ ...savedTodo }],
    coupleToggleTodo: async (_token, id, expectedDone) => {
      requests.push([id, expectedDone])
      if (expectedDone !== undefined && expectedDone !== savedTodo.done) throw new Error('Todo changed; refresh before retrying')
      savedTodo.done = !savedTodo.done
    },
  }
  const first = setup(api)
  const second = setup(api)
  await first.login('test-token-xxx')
  await second.login('test-token-xxx')
  second.setTodoRecurrence(1, 'daily')
  second.reminders.value = { 1: { dueAt: '2026-12-27T18:00', priority: 'medium', notified: false } }
  const remindersBefore = JSON.stringify(second.reminders.value)
  await first.toggle(1)
  assert.equal(first.todos.value[0].done, true)
  assert.equal(await second.toggle(1), false)
  assert.equal(savedTodo.done, true)
  assert.equal(second.todos.value[0].done, false)
  assert.notEqual(second.actionError.value, '')
  assert.equal(JSON.stringify(second.reminders.value), remindersBefore)
  assert.equal(second.todoActivityLog.value.length, 0)
  assert.equal(second.toggling.value.size, 0)
  second.todos.value = [{ ...savedTodo }]
  assert.equal(await second.toggle(1), true)
  assert.equal(savedTodo.done, false)
  assert.equal(second.todos.value[0].done, false)
  assert.equal(second.actionError.value, '')
  assert.deepEqual(requests, [[1, false], [1, false], [1, true]])
})

function deferred() {
  let resolve, reject
  const promise = new Promise((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}

function setup(api = {}, { Notification, storage = new Map(), storageEvents, navigator: browserNavigator, timers = new Map() } = {}) {
  const module = { exports: {} }
  const storageAdapter = storage instanceof Map ? {
    get: key => storage.get(key) ?? null,
    set: (key, value) => (storage.set(key, value), true),
    remove: key => storage.delete(key),
  } : storage
  const imports = {
    '@/lib/api': { coupleCheckAuth: async () => 'tangwz', fetchCoupleTodos: async () => [{ ...todo }], ...api },
    '@/lib/couple-auth-storage': authStorage,
    '@/lib/todoReminders': reminderTools,
    '@/lib/todo-date': todoDateTools,
    '@/lib/todoQuadrants': {
      QUADRANT_META: [],
      classifyTodoQuadrant: () => 'q4',
      groupTodosByQuadrant: () => ({ q1: [], q2: [], q3: [], q4: [] }),
      isTodoQuadrantKey: (v) => v === 'q1' || v === 'q2' || v === 'q3' || v === 'q4',
    },
    '@/lib/todo-management-queue': managementQueue,
    '@/lib/todosWeeklyReport': weeklyTools,
    '@/lib/todosCollaboration': collaborationTools,
    '@/utils': { safeStorage: storageAdapter },
  }
  vm.runInNewContext(script, {
    module, exports: module.exports, console, Notification,
    navigator: browserNavigator ?? { clipboard: { writeText: async () => {} } },
    setTimeout: (callback, delay) => { timers.set(callback, delay); return callback },
    clearTimeout: callback => timers.delete(callback),
    window: {
      confirm: () => true,
      localStorage: storage,
      setInterval: () => 1,
      clearInterval: noop,
      addEventListener: (type, listener) => storageEvents?.set(type, listener),
      removeEventListener: (type, listener) => {
        if (storageEvents?.get(type) === listener) storageEvents.delete(type)
      },
      ...(Notification ? { Notification } : {}),
    },
    require(id) {
      if (id === 'vue') return {
        ...vue,
        onMounted: callback => storageEvents && callback(),
        onUnmounted: callback => storageEvents?.set('unmount', callback),
      }
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), `Missing dependency: ${id}`)
      return imports[id]
    },
  })
  return module.exports.default.setup({}, { expose: noop })
}

function renderControl(state, matches) {
  const module = { exports: {} }
  vm.runInNewContext(template, {
    module, exports: module.exports,
    require: () => ({ ...vue, withDirectives: node => node, resolveComponent: name => name }),
  })
  const visit = node => {
    if (!node || typeof node !== 'object') return undefined
    if (matches(node)) return node
    if (Array.isArray(node.children)) {
      for (const child of node.children) {
        const found = visit(child)
        if (found) return found
      }
    }
  }
  return visit(module.exports.render({}, [], {}, vue.proxyRefs(state)))
}

async function openTwoTodoTabs(api = {}, storage = new Map()) {
  const secondTodo = { ...todo, id: 2, content: 'Another plan' }
  const sharedApi = { fetchCoupleTodos: async () => [todo, secondTodo], ...api }
  const first = setup(sharedApi, { storage })
  const second = setup(sharedApi, { storage })
  first.tokenInput.value = 'test-token-first'
  second.tokenInput.value = 'test-token-second'
  await Promise.all([first.login(), second.login()])
  assert.equal(first.loggedIn.value, true)
  assert.equal(second.loggedIn.value, true)
  return { first, second, storage, secondTodo }
}

test('stale todo tabs retain parallel reminders, recurrence edits and removals', async () => {
  const { first, second, storage } = await openTwoTodoTabs()
  const firstReminder = { dueAt: '2026-12-27T18:00' }
  const secondReminder = { dueAt: '2026-12-28T18:00' }
  first.updateReminderConfig(1, firstReminder)
  second.updateReminderConfig(2, secondReminder)
  assert.deepEqual(JSON.parse(storage.get('tangwz:todo-reminders')), { 1: firstReminder, 2: secondReminder })
  first.clearReminderFor(1)
  assert.deepEqual(JSON.parse(storage.get('tangwz:todo-reminders')), { 2: secondReminder })

  first.setTodoRecurrence(1, 'daily')
  second.setTodoRecurrence(2, 'weekly')
  assert.deepEqual(JSON.parse(storage.get('tangwz:todo-recurrence')), { 1: 'daily', 2: 'weekly' })
  first.setTodoRecurrence(1, 'none')
  assert.deepEqual(JSON.parse(storage.get('tangwz:todo-recurrence')), { 2: 'weekly' })
})

test('a failed quick-rule save does not announce the reminder settings as applied', async () => {
  const storage = {
    get: () => null,
    set: () => false,
    remove: noop,
  }
  const state = setup({}, { storage })
  await state.login('test-token-storage-failure')
  state.batchMode.value = true
  state.selectedTodoIds.value = [todo.id]
  state.applyQuickRuleToSelected()

  assert.equal(state.recurrenceNotice.value, '')
  assert.match(state.actionError.value, /未能保存/)
})

test('completing a repeat does not announce a new due date if only the reminder write fails', async () => {
  const saved = new Map()
  const storage = {
    get: key => saved.get(key) ?? null,
    set: (key, value) => key !== 'tangwz:todo-reminders' && Boolean(saved.set(key, value)),
    remove: key => saved.delete(key),
  }
  const state = setup({ coupleToggleTodo: async () => {} }, { storage })
  await state.login('test-token-recurrence')
  state.setTodoRecurrence(todo.id, 'daily')
  state.recurrenceNotice.value = 'Previous success'
  assert.equal(await state.toggle(todo.id), true)
  assert.equal(state.todos.value[0].done, true)
  assert.equal(saved.has('tangwz:todo-reminders'), false)
  assert.match(state.actionError.value, /提醒设置未能保存/)
  assert.equal(state.recurrenceNotice.value, '')
})

test('todo storage events read the latest value without clearing errors or accepting another storage area', async () => {
  const storage = new Map()
  const storageEvents = new Map()
  const state = setup({}, { storage, storageEvents })
  await state.login('test-token-storage-event')
  state.actionError.value = 'An existing error'
  const key = 'tangwz:todo-recurrence'
  storage.set(key, JSON.stringify({ 1: 'daily' }))
  storageEvents.get('storage')({ key, storageArea: new Map() })
  assert.equal(state.getTodoRecurrence(1), 'none')
  storageEvents.get('storage')({ key, storageArea: storage, newValue: JSON.stringify({ 1: 'weekly' }) })
  assert.equal(state.getTodoRecurrence(1), 'daily')
  assert.equal(state.actionError.value, 'An existing error')
  storage.clear()
  storageEvents.get('storage')({ key: null, storageArea: storage })
  assert.equal(state.getTodoRecurrence(1), 'none')
  storageEvents.get('unmount')()
  assert.equal(storageEvents.has('storage'), false)
})

test('stale todo tabs preserve independent tags, comments, activity entries and habit edits', async () => {
  const { first, second, storage } = await openTwoTodoTabs()
  first.draftTag.value = 'first-tag'
  first.addTodoTag(1)
  second.draftTag.value = 'second-tag'
  second.addTodoTag(1)
  first.removeTodoTag(1, 'first-tag')

  first.commentDrafts.value = { 1: 'First comment' }
  first.submitTodoComment(todo)
  second.commentDrafts.value = { 1: 'Second comment' }
  second.submitTodoComment(todo)
  const [firstComment, secondComment] = JSON.parse(storage.get(collaborationTools.TODO_COMMENTS_STORAGE_KEY))[1]
  assert.equal(firstComment.text, 'First comment')
  assert.equal(secondComment.text, 'Second comment')
  first.removeTodoComment(todo, firstComment.id)
  assert.deepEqual(JSON.parse(storage.get(collaborationTools.TODO_COMMENTS_STORAGE_KEY))[1], [secondComment])
  const activity = JSON.parse(storage.get(collaborationTools.TODO_ACTIVITY_STORAGE_KEY))
  assert.deepEqual(activity.map(entry => entry.type), ['comment-delete', 'comment-add', 'comment-add'])

  first.newHabitName.value = 'First habit'
  first.addHabit()
  second.newHabitName.value = 'Second habit'
  second.addHabit()
  first.toggleHabitToday(first.habits.value.find(habit => habit.name === 'First habit').id)
  const habits = JSON.parse(storage.get('tangwz:habit-checkins'))
  assert.equal(habits.find(habit => habit.name === 'First habit').dates.length, 1)
  assert.equal(habits.find(habit => habit.name === 'Second habit').dates.length, 0)
  assert.deepEqual(JSON.parse(storage.get('tangwz:todo-tags')), { 1: ['second-tag'] })
})

test('a late recurring completion cannot overwrite a reminder edited while it was pending', async () => {
  const pending = deferred()
  const { first, second, storage } = await openTwoTodoTabs({ coupleToggleTodo: () => pending.promise })
  first.setTodoRecurrence(1, 'daily')
  first.updateReminderConfig(1, { dueAt: '2026-12-27T18:00' })
  const completing = first.toggle(1)
  second.updateReminderConfig(1, { dueAt: '2026-12-31T18:00' })
  second.updateReminderConfig(2, { dueAt: '2027-01-01T18:00' })
  pending.resolve()
  assert.equal(await completing, true)
  assert.equal(first.todos.value[0].done, true)
  assert.deepEqual(JSON.parse(storage.get('tangwz:todo-reminders')), {
    1: { dueAt: '2026-12-31T18:00' },
    2: { dueAt: '2027-01-01T18:00' },
  })
})

test('collaboration editors retain different tasks edited from stale snapshots', async () => {
  const { first, second, storage } = await openTwoTodoTabs()
  first.updateAssignees({ 1: 'shared' })
  second.updateAssignees({ 2: 'lixq' })
  assert.deepEqual(JSON.parse(storage.get('tangwz:todo-assignees')), { 1: 'shared', 2: 'lixq' })

  first.updateCollabMap({ 1: { note: 'First note' } })
  second.updateCollabMap({ 2: { note: 'Second note' } })
  assert.deepEqual(JSON.parse(storage.get('tangwz:todo-collab-v2')), {
    1: { note: 'First note' },
    2: { note: 'Second note' },
  })
})

test('stale collaboration edits to separate fields retain both tab changes', async () => {
  const storage = new Map([
    ['tangwz:todo-collab-v2', JSON.stringify({ 1: { note: 'Original note' } })],
  ])
  const { first, second } = await openTwoTodoTabs({ fetchCoupleTodos: async () => [{ ...todo }] }, storage)
  first.updateCollabMap({ 1: { note: 'Saved in the first tab' } })
  second.updateCollabMap({ 1: { note: 'Original note', handoff: 'needs-review' } })

  assert.deepEqual(JSON.parse(storage.get('tangwz:todo-collab-v2'))[1], {
    note: 'Saved in the first tab',
    handoff: 'needs-review',
  })
})

test('the list assignee button updates the displayed collaboration assignment', async () => {
  const { first, second, storage } = await openTwoTodoTabs()
  first.updateAssignees({ 1: 'tangwz' })
  first.updateCollabMap({ 1: { assignee: 'tangwz', note: 'Keep this note' } })
  second.updateCollabMap({ 2: { note: 'Edited in another tab' } })

  first.cycleAssignee(todo)

  assert.equal(first.getTodoAssignee(todo), 'lixq')
  assert.equal(JSON.parse(storage.get('tangwz:todo-assignees'))[1], 'lixq')
  const metadata = JSON.parse(storage.get('tangwz:todo-collab-v2'))
  assert.equal(metadata[1].assignee, 'lixq')
  assert.equal(metadata[1].note, 'Keep this note')
  assert.equal(metadata[2].note, 'Edited in another tab')
})

test('assignee rotation uses the latest value instead of toggling a stale tab snapshot', async () => {
  const { first, second, storage } = await openTwoTodoTabs()
  first.updateCollabMap({ 1: { note: 'preserve', assignee: 'tangwz' } })
  first.cycleAssignee(todo)
  second.cycleAssignee(todo)

  assert.equal(first.getTodoAssignee(todo), 'lixq')
  assert.equal(second.getTodoAssignee(todo), 'shared')
  assert.equal(JSON.parse(storage.get('tangwz:todo-assignees'))[1], 'shared')
  const metadata = JSON.parse(storage.get('tangwz:todo-collab-v2'))[1]
  assert.equal(metadata.note, 'preserve')
  assert.equal(metadata.assignee, 'shared')
  assert.equal(typeof metadata.updatedAt, 'number')
})

test('collaboration panels can clear own metadata without altering another authors data', async () => {
  const storage = new Map([
    ['tangwz:todo-assignees', JSON.stringify({ '1': 'shared', '2': 'lixq' })],
    ['tangwz:todo-collab-v2', JSON.stringify({ '1': { note: 'mine' }, '2': { note: 'other' } })],
  ])
  const state = setup({ fetchCoupleTodos: async () => [
    { ...todo },
    { ...todo, id: 2, author: 'lixq', content: 'Their plan' },
  ] }, { storage })
  await state.login('test-token-collaboration')
  state.updateAssignees({ '2': 'tangwz' })
  assert.deepEqual(JSON.parse(storage.get('tangwz:todo-assignees')), { '2': 'lixq' })

  state.updateCollabMap({ '2': { note: 'tampered' } })
  assert.deepEqual(JSON.parse(storage.get('tangwz:todo-collab-v2')), { '2': { note: 'other' } })
})

test('locking a pending todo unlock permits a new unlock without an old completion clearing its loading state', async () => {
  const first = deferred(), second = deferred()
  let attempts = 0
  const state = setup({ coupleCheckAuth: () => ++attempts === 1 ? first.promise : second.promise })
  const previous = state.login('first-token')
  assert.equal(state.authenticating.value, true)
  state.lock()
  assert.equal(state.authenticating.value, false)
  const current = state.login('second-token')
  assert.equal(attempts, 2)
  first.resolve('tangwz')
  await previous
  assert.equal(state.authenticating.value, true)
  second.resolve('lixq')
  await current
  assert.equal(state.author.value, 'lixq')
  assert.equal(state.authenticating.value, false)
})

registerCoupleAuthCases('todos', (_, storage, coupleCheckAuth) => setup({ coupleCheckAuth }, { storage }))

test('a shared logout during the first todo fetch cannot be undone by the delayed response', async () => {
  const storage = new Map([['tangwz:couple-token', 'test-token-old'], ['tangwz:couple-author', 'tangwz']])
  const listing = deferred()
  const started = deferred()
  const state = setup({ fetchCoupleTodos: token => { started.resolve(token); return listing.promise } }, { storage })
  const pending = state.login('test-token-old')
  assert.equal(await started.promise, 'test-token-old')
  storage.clear()
  listing.resolve([todo])
  await pending
  assert.equal(state.author.value, null)
  assert.equal(state.loggedIn.value, false)
  assert.equal(state.todos.value.length, 0)
  assert.match(state.authError.value, /共享登录状态已变化/)
  assert.equal(storage.has('tangwz:couple-token'), false)
})

test('locking clears every queue filter before unlocking as a different author', async () => {
  const state = setup({
    coupleCheckAuth: async (token) => token === 'second-token' ? 'lixq' : 'tangwz',
    fetchCoupleTodos: async () => [
      { ...todo },
      { ...todo, id: 2, author: 'lixq', content: 'Their plan' },
    ],
  })
  await state.login('first-token')
  state.filterAuthor.value = 'tangwz'
  state.managementQuery.value = 'Old search'
  state.managementStatus.value = 'done'
  state.managementOwner.value = 'mine'
  state.managementPriority.value = 'high'
  state.managementDue.value = 'overdue'
  state.onlyOverdue.value = true
  state.selectedTag.value = 'old-tag'
  state.lock()
  await state.login('second-token')
  assert.equal(state.author.value, 'lixq')
  for (const field of ['filterAuthor', 'managementStatus', 'managementOwner', 'managementPriority', 'managementDue', 'selectedTag']) {
    assert.equal(state[field].value, 'all', `${field} must not survive the previous session`)
  }
  assert.equal(state.managementQuery.value, '')
  assert.equal(state.onlyOverdue.value, false)
  assert.deepEqual(Array.from(state.filteredTodos.value, (item) => item.id), [1, 2])
})

test('the todo composer keeps invalid drafts intact and accepts exactly 100 characters including an emoji', async () => {
  const writes = []
  const state = setup({ coupleCreateTodo: async (_token, content) => writes.push(content) })
  await state.login('token')
  const valid = '文'.repeat(98) + '🐾'
  for (const text of ['   ', '前' + valid]) {
    state.content.value = text
    await state.add()
    assert.equal(state.content.value, text)
    assert.match(state.composerError.value, text.trim() ? /100/ : /填|写|空/)
  }
  assert.deepEqual(writes, [])
  const composerInput = renderControl(state, node => node.type === 'input' && node.props?.['aria-label'] === '想做的事')
  assert.equal(composerInput.props.maxlength, undefined)
  state.content.value = valid
  state.onComposerEnter({ repeat: true })
  state.onComposerEnter({ isComposing: true })
  state.onComposerEnter({ keyCode: 229 })
  assert.deepEqual(writes, [])
  await state.add()
  assert.deepEqual(writes, [valid])
  assert.equal(state.content.value, '')
  assert.equal(state.composerError.value, '')
})

test('recurrence and calendar scheduling use the returned ID, never the latest matching title', async () => {
  const items = [{ ...todo }]
  const state = setup({
    fetchCoupleTodos: async () => items.slice(),
    coupleCreateTodo: async () => {
      const id = items.length + 1
      items.push({ ...todo, id }, { ...todo, id: id + 1 })
      return id
    },
  })
  await state.login('token')
  state.content.value = todo.content
  state.newTodoRecurrence.value = 'weekly'
  await state.add()
  assert.deepEqual({ ...state.todoRecurrences.value }, { 2: 'weekly' })
  state.content.value = '尚未提交的新草稿'
  state.newTodoRecurrence.value = 'daily'
  assert.equal(await state.createTodo(todo.content, '2026-12-27'), true)
  assert.deepEqual(Object.keys(state.reminders.value), ['4'])
  assert.equal(state.reminders.value[4].dueAt, '2026-12-27T18:00')
  assert.equal(state.content.value, '尚未提交的新草稿')
  assert.equal(state.newTodoRecurrence.value, 'daily')
  state.lock()
  assert.equal(state.newTodoRecurrence.value, 'none')
})

test('recurrence rules persist through the actual view storage adapter and reload', async () => {
  const storage = new Map()
  const api = { fetchCoupleTodos: async () => [1, 2, 3].map(id => ({ ...todo, id })) }
  const state = setup(api, { storage })
  await state.login('token')
  state.setTodoRecurrence(1, 'daily')
  state.setTodoRecurrence(2, 'weekly')
  state.setTodoRecurrence(3, 'monthly')
  assert.deepEqual(JSON.parse(storage.get('tangwz:todo-recurrence')), { 1: 'daily', 2: 'weekly', 3: 'monthly' })
  const restored = setup(api, { storage })
  await restored.login('token')
  assert.deepEqual([1, 2, 3].map(id => restored.getTodoRecurrence(id)), ['daily', 'weekly', 'monthly'])
})

test('the view advances local scheduled dates without losing the time or skipping a short month', () => {
  const { computeNextDueDate } = setup()
  assert.equal(computeNextDueDate('2026-12-14', 'daily'), '2026-12-15')
  assert.equal(computeNextDueDate('2026-12-14', 'weekly'), '2026-12-21')
  assert.equal(computeNextDueDate('2026-12-14', 'monthly'), '2027-01-14')
  assert.equal(computeNextDueDate(null, 'daily', new Date(2026, 11, 31)), '2027-01-01')
  assert.equal(computeNextDueDate('2026-01-31T18:30', 'monthly'), '2026-02-28T18:30')
  assert.equal(computeNextDueDate('2028-01-31T18:30', 'monthly'), '2028-02-29T18:30')
  assert.equal(computeNextDueDate('0099-12-31', 'daily'), '0100-01-01')
  assert.equal(computeNextDueDate('0004-01-31T18:30', 'monthly'), '0004-02-29T18:30')
  assert.equal(computeNextDueDate('0001-02-29', 'weekly', new Date(2026, 11, 31)), '2027-01-07')
})

test('due badges and queue filters agree with reminder buckets on local midnight and invalid leap days', async () => {
  const state = setup()
  await state.login('test-token-dates')
  for (const [dueAt, expected] of [['2026-01-02', 'today'], ['2026-02-29T12:00', 'unscheduled']]) {
    state.updateReminderConfig(todo.id, { dueAt })
    state.nowMs.value = new Date(2026, 0, 2).getTime()
    state.managementDue.value = expected
    assert.equal(reminderTools.computeReminderBucket(todo, { dueAt }, state.nowMs.value), expected)
    assert.equal(state.getDueBadge(todo)?.tone ?? 'unscheduled', expected)
    assert.deepEqual(Array.from(state.filteredTodos.value, item => item.id), [todo.id])
  }
})

test('default lead time and repeat rule take effect, survive rescheduling and reset on lock', async () => {
  const items = []
  const state = setup({
    fetchCoupleTodos: async () => items.slice(),
    coupleCreateTodo: async () => items.push({ ...todo, id: items.length + 1 }),
    coupleToggleTodo: async () => {},
  })
  await state.login('token')
  state.quickRecurrenceRule.value = 'weekly'
  state.quickAdvanceMinutes.value = 30
  state.applyQuickRuleAsDefault()
  state.content.value = todo.content
  await state.add()
  assert.equal(state.newTodoRecurrence.value, 'weekly')
  assert.equal(state.getReminder(1).leadMinutes, 30)
  state.openReminderEditor(1)
  state.draftDueAt.value = '2026-12-27T18:00'
  state.saveReminderFor(1)
  assert.equal(state.getReminder(1).leadMinutes, 30)
  assert.equal(state.getReminder(1).dueAt, '2026-12-27T18:00')
  await state.toggle(1)
  assert.equal(state.getReminder(1).dueAt, '2027-01-03T18:00')
  assert.equal(state.getReminder(1).leadMinutes, 30)
  assert.match(state.recurrenceNotice.value, /已完成重复任务/)
  await state.createTodo(todo.content, '2026-12-28')
  assert.equal(state.getReminder(2).leadMinutes, 30)
  assert.equal(state.getTodoRecurrence(2), 'weekly')
  state.lock()
  assert.equal(state.recurrenceNotice.value, '')
  assert.equal(state.defaultAdvanceMinutes.value, 0)
  assert.equal(state.defaultRecurrence.value, 'none')
})

test('failed reload or missing created ID never invites a duplicate POST or overwrites a namesake', async () => {
  let reads = 0
  const state = setup({
    fetchCoupleTodos: async () => {
      if (++reads === 3) throw new Error('offline')
      return [todo]
    },
    coupleCreateTodo: async () => undefined,
  })
  await state.login('token')
  assert.equal(await state.createTodo(todo.content, '2026-12-27'), true)
  assert.match(state.actionError.value, /已添加.*无法定位/)
  assert.equal(await state.createTodo(todo.content, '2026-12-27'), true)
  assert.match(state.actionError.value, /已添加.*刷新失败/)
  assert.deepEqual(Object.keys(state.reminders.value), [])
})

test('a late calendar reload cannot schedule or display errors in the next session', async () => {
  const started = deferred()
  const refresh = deferred()
  let reads = 0
  const state = setup({
    fetchCoupleTodos: async () => {
      if (++reads !== 2) return [todo]
      started.resolve()
      return refresh.promise
    },
    coupleCreateTodo: async () => todo.id,
  })
  await state.login('token')
  const pending = state.createTodo(todo.content, '2026-12-27')
  await started.promise
  assert.equal(reads, 2)
  state.lock()
  await state.login('next-token')
  refresh.resolve([todo])
  assert.equal(await pending, false)
  assert.deepEqual(Object.keys(state.reminders.value), [])
  assert.equal(state.composerError.value, '')
  assert.equal(state.actionError.value, '')
})

test('notification dispatch honors the reminder controls and does not acknowledge a failed notification', async () => {
  const sent = []
  let blocked = true
  class Notification {
    static permission = 'granted'
    constructor(_title, { body }) {
      if (blocked) throw new Error('blocked')
      sent.push(body)
    }
  }
  const storage = new Map([['tangwz:todo-quiet-hours', JSON.stringify({ enabled: true, startHour: 0, endHour: 0 })]])
  const state = setup({}, { Notification, storage })
  await state.login('token')
  state.updateReminderConfig(todo.id, { dueAt: new Date(Date.now() + 300_000).toISOString(), leadMinutes: 15, notified: false })
  await state.checkDueNotifications()
  assert.equal(state.actionError.value, '')
  state.toggleQuietHours()
  await state.checkDueNotifications()
  assert.match(state.actionError.value, /提醒发送失败/)
  assert.equal(state.getReminder(todo.id).notified, false)
  blocked = false
  await state.checkDueNotifications()
  await state.checkDueNotifications()
  assert.deepEqual(sent, [todo.content])
  assert.equal(state.getReminder(todo.id).notified, true)
})

test('local storage failure is reported for reminders, repeat rules and quiet hours', async () => {
  const state = setup({}, { storage: { get: () => null, set: () => false, remove: noop } })
  await state.login('token')
  state.updateReminderConfig(todo.id, { dueAt: '2026-12-27T10:00' })
  assert.match(state.actionError.value, /提醒设置未能保存/)
  state.setTodoRecurrence(todo.id, 'daily')
  assert.match(state.actionError.value, /重复周期未能保存/)
  state.toggleQuietHours()
  assert.match(state.actionError.value, /免打扰设置未能保存/)
})

function todoAlert(state) {
  return renderControl(state, node => node.props?.role === 'alert')?.children ?? ''
}

async function openWeeklyReport(writeText, options = {}) {
  const state = setup({}, { ...options, navigator: { clipboard: { writeText } } })
  await state.login('test-token-xxx')
  state.showWeeklyReport.value = true
  return state
}

test('weekly copy failure is visible and a successful retry clears only the clipboard warning', async () => {
  const timers = new Map()
  const writes = []
  const state = await openWeeklyReport(async markdown => {
    writes.push(markdown)
    if (writes.length === 1) throw new Error('clipboard blocked')
  }, { timers })
  await state.copyWeeklyMarkdown()
  assert.match(todoAlert(state), /周报复制失败.*剪贴板权限/)
  assert.equal(state.weeklyCopied.value, false)
  await state.copyWeeklyMarkdown()
  assert.equal(writes.length, 2)
  assert.ok(writes.every(text => text.includes(`待办周报 (${state.weeklyReport.value.label})`)))
  assert.equal(state.weeklyCopied.value, true)
  assert.equal(todoAlert(state), '')
  const [[expire, delay]] = timers
  assert.equal(delay, 2000)
  expire()
  assert.equal(state.weeklyCopied.value, false)
})

for (const outcome of ['resolve', 'reject']) {
  test(`a weekly clipboard ${outcome} after relogin cannot change the next session`, async () => {
    const pending = deferred()
    const timers = new Map()
    const state = await openWeeklyReport(() => pending.promise, { timers })
    const copying = state.copyWeeklyMarkdown()
    state.lock()
    await state.login('test-token-second')
    assert.equal(state.loggedIn.value, true)
    state.showWeeklyReport.value = true
    state.actionError.value = 'Current todo failed'
    if (outcome === 'resolve') pending.resolve()
    else pending.reject(new Error('old clipboard result'))
    await copying
    assert.equal(state.weeklyCopied.value, false)
    assert.equal(timers.size, 0)
    assert.equal(todoAlert(state), 'Current todo failed')
  })
}

test('a late clipboard failure cannot replace a newer week’s copy success', async () => {
  const previous = deferred()
  const writes = []
  const timers = new Map()
  const state = await openWeeklyReport(async markdown => {
    writes.push(markdown)
    if (writes.length === 1) return previous.promise
  }, { timers })
  const copying = state.copyWeeklyMarkdown()
  state.weeklyOffset.value--
  await state.copyWeeklyMarkdown()
  assert.notEqual(writes[0], writes[1])
  assert.equal(state.weeklyCopied.value, true)
  previous.reject(new Error('old permission denied'))
  await copying
  assert.equal(state.weeklyCopied.value, true)
  assert.equal(todoAlert(state), '')
  state.weeklyOffset.value++
  assert.equal(state.weeklyCopied.value, false)
  assert.equal(timers.size, 0)
})

test('returning to the original week does not revive a pending weekly copy', async () => {
  const pending = deferred()
  const state = await openWeeklyReport(() => pending.promise)
  const copying = state.copyWeeklyMarkdown()
  state.weeklyOffset.value--
  state.weeklyOffset.value++
  pending.resolve()
  await copying
  assert.equal(state.weeklyCopied.value, false)
  assert.equal(todoAlert(state), '')
})

test('weekly copy failures and retries preserve todo errors', async () => {
  let attempts = 0
  const state = await openWeeklyReport(async () => {
    if (++attempts === 1) throw new Error('permission denied')
  })
  state.actionError.value = 'Todo update failed'
  await state.copyWeeklyMarkdown()
  assert.match(todoAlert(state), /周报复制失败/)
  assert.match(todoAlert(state), /Todo update failed/)
  await state.copyWeeklyMarkdown()
  assert.equal(todoAlert(state), 'Todo update failed')
})

test('a changed weekly report and unmount both release the copy feedback timer', async () => {
  const timers = new Map(), storageEvents = new Map()
  const state = await openWeeklyReport(async () => {}, { timers, storageEvents })
  await state.copyWeeklyMarkdown()
  assert.equal(timers.size, 1)
  state.todos.value.push({ ...todo, id: 2, created_at: state.nowMs.value })
  assert.equal(state.weeklyReport.value.addedCount, 1)
  assert.equal(state.weeklyCopied.value, false)
  assert.equal(timers.size, 0)
  await state.copyWeeklyMarkdown()
  assert.equal(timers.size, 1)
  storageEvents.get('unmount')()
  assert.equal(timers.size, 0)
})

test('an unmounted report cannot retain the success timer or start one from a late result', async () => {
  for (const late of [false, true]) {
    const timers = new Map(), storageEvents = new Map()
    const pending = deferred()
    const state = await openWeeklyReport(() => pending.promise, { timers, storageEvents })
    const copying = state.copyWeeklyMarkdown()
    if (late) storageEvents.get('unmount')()
    pending.resolve()
    await copying
    if (!late) storageEvents.get('unmount')()
    assert.equal(timers.size, 0)
    assert.equal(state.weeklyCopied.value, false)
  }
})

test('locking during todo creation releases the next session and ignores the previous completion', async () => {
  const first = deferred(), second = deferred()
  let writes = 0
  const state = setup({ coupleCreateTodo: () => ++writes === 1 ? first.promise : second.promise })
  await state.login('first-token')
  state.content.value = 'Old input'
  const previous = state.add()
  state.lock()
  assert.equal(state.adding.value, false)
  await state.login('second-token')
  state.content.value = 'New input'
  const current = state.add()
  assert.equal(writes, 2)
  first.resolve()
  await previous
  assert.equal(state.adding.value, true)
  assert.equal(state.content.value, 'New input')
  second.resolve()
  await current
  assert.equal(state.adding.value, false)
})

for (const [action, api, busy] of [['toggle', 'coupleToggleTodo', 'toggling'], ['remove', 'coupleDeleteTodo', 'removing']]) {
  test(`locking resets pending todo ${action} ownership and an old response cannot unlock the new operation`, async () => {
    const first = deferred(), second = deferred()
    let writes = 0
    const state = setup({ [api]: () => ++writes === 1 ? first.promise : second.promise })
    await state.login('first-token')
    const previous = state[action](todo.id)
    state.lock()
    assert.equal(state[busy].value.size, 0)
    await state.login('second-token')
    const current = state[action](todo.id)
    assert.equal(writes, 2)
    first.resolve()
    await previous
    assert.equal(state[busy].value.has(todo.id), true)
    assert.equal(state.todos.value.length, 1)
    assert.equal(state.todos.value[0].done, false)
    second.resolve()
    await current
    assert.equal(state[busy].value.size, 0)
    assert.equal(state.todos.value.length, action === 'remove' ? 0 : 1)
    if (action === 'toggle') assert.equal(state.todos.value[0].done, true)
  })
}

for (const [action, api, otherAction, otherApi, batchAction, batchFailure] of [
  ['toggle', 'coupleToggleTodo', 'remove', 'coupleDeleteTodo', 'batchDeleteTodos', '删除失败'],
  ['remove', 'coupleDeleteTodo', 'toggle', 'coupleToggleTodo', 'batchCompleteTodos', '完成失败'],
]) {
  for (const succeeds of [true, false]) {
    test(`an in-flight todo ${action} blocks ${otherAction} only for that item (${succeeds ? 'success' : 'failure'})`, async () => {
      const pending = deferred()
      const writes = []
      const state = setup({
        fetchCoupleTodos: async () => [todo, { ...todo, id: 2 }],
        [api]: async (_token, id) => {
          writes.push([action, id])
          await pending.promise
          if (!succeeds) throw new Error('Synthetic write failure')
        },
        [otherApi]: async (_token, id) => { writes.push([otherAction, id]) },
      })
      await state.login('test-token-pending-todo')

      const writing = state[action](1)
      const blocked = await state[otherAction](1)
      const independent = await state[otherAction](2)
      pending.resolve()

      assert.equal(await writing, succeeds)
      assert.equal(blocked, false)
      assert.equal(independent, true)
      assert.deepEqual(writes, [[action, 1], [otherAction, 2]])
      const canRetry = action === 'toggle' || !succeeds
      assert.equal(await state[otherAction](1), canRetry)
      assert.deepEqual(writes, [[action, 1], [otherAction, 2], ...(canRetry ? [[otherAction, 1]] : [])])
    })
  }

  test(`a batch reports a todo with pending ${action} as failed and keeps it selected`, async () => {
    const pending = deferred()
    const writes = []
    const state = setup({
      fetchCoupleTodos: async () => [todo, { ...todo, id: 2 }],
      [api]: async (_token, id) => {
        writes.push([action, id])
        await pending.promise
        throw new Error('Synthetic write failure')
      },
      [otherApi]: async (_token, id) => { writes.push([otherAction, id]) },
    })
    await state.login('test-token-batch-todo')
    const writing = state[action](1)
    state.toggleBatchMode()
    state.toggleSelectTodo(1)
    const onlyBusySelection = state.canRunSelectedBatch.value
    state.toggleSelectTodo(2)
    assert.equal(state.canRunSelectedBatch.value, true)

    await state[batchAction]()
    const batchError = state.actionError.value
    const batchSelection = [...state.selectedTodoIds.value]
    pending.resolve()

    assert.equal(await writing, false)
    assert.deepEqual(writes, [[action, 1], [otherAction, 2]])
    assert.equal(onlyBusySelection, false)
    assert.deepEqual(batchSelection, [1])
    assert.match(batchError, new RegExp(`1 项${batchFailure}，失败项保留选择：条目正在处理中`))
    assert.equal(state.canRunSelectedBatch.value, true)
    await state[batchAction]()
    assert.deepEqual(writes, [[action, 1], [otherAction, 2], [otherAction, 1]])
    assert.equal(state.selectedTodoIds.value.length, 0)
    assert.equal(state.actionError.value, '')
  })
}

test('batch selection controls remain in sync while the real queue is writing', async () => {
  const pending = deferred()
  const writes = []
  const state = setup({
    fetchCoupleTodos: async () => [todo, { ...todo, id: 2, content: 'Another plan' }],
    coupleToggleTodo: async (_token, id) => { writes.push(id); await pending.promise },
  })
  const control = label => renderControl(state, node => node.children === label || node.props?.['aria-label'] === label)
  await state.login('test-token-xxx')
  control('批量操作').props.onClick()
  control('选择待办：A plan').props.onChange()
  const batch = state.batchCompleteTodos()
  const selector = control('选择待办：Another plan')
  const mode = control('退出批量')
  const duringWrite = [selector.props.disabled, mode.props.disabled]
  selector.props.onChange()
  mode.props.onClick()
  assert.deepEqual([...state.selectedTodoIds.value], [1])
  pending.resolve()
  await batch
  assert.deepEqual(duringWrite, [true, true])
  assert.deepEqual(writes, [1])
  assert.equal(control('选择待办：Another plan').props.disabled, false)
  assert.equal(control('退出批量').props.disabled, false)
})

for (const [label, batchMethod] of [['完成', 'toggle'], ['删除', 'delete']]) {
  test(`batch ${batchMethod} skips a queued row that lost its selection while waiting`, async () => {
    const pending = deferred()
    const writes = []
    const write = async (method, id, expected) => {
      writes.push([method, id, expected])
      if (method === batchMethod && id === 1) await pending.promise
    }
    const state = setup({
      fetchCoupleTodos: async () => [todo, { ...todo, id: 2, content: 'Another plan' }],
      coupleToggleTodo: (_token, id, expected) => write('toggle', id, expected),
      coupleDeleteTodo: (_token, id, expected) => write('delete', id, expected),
    })
    const control = label => renderControl(state, node => node.type === 'button' && node.children?.trim?.() === label || node.props?.['aria-label'] === label)
    await state.login('test-token-todo-selection')
    control('批量操作').props.onClick()
    control('选择待办：A plan').props.onChange()
    control('选择待办：Another plan').props.onChange()
    const batch = control(`批量${label} (2)`).props.onClick()
    assert.deepEqual(writes, [[batchMethod, 1, false]])

    await control('标记完成：Another plan').props.onClick()
    await control('恢复未完成').props.onClick()
    assert.equal(control('选择待办：Another plan').props.checked, false)
    assert.deepEqual([...state.selectedTodoIds.value], [1])

    pending.resolve()
    await batch
    assert.deepEqual(writes, [[batchMethod, 1, false], ['toggle', 2, false], ['toggle', 2, true]])
    assert.equal(state.todos.value.find(item => item.id === 2)?.done, false)
    assert.equal(state.selectedTodoIds.value.length, 0)
    assert.equal(state.actionError.value, '')
  })
}

test('a stale bulk delete cannot erase a task just completed by another tab', async () => {
  const saved = new Map([[1, { ...todo }], [2, { ...todo, id: 2 }]])
  const attempts = []
  const { first, second } = await openTwoTodoTabs({
    fetchCoupleTodos: async () => Array.from(saved.values(), item => ({ ...item })),
    coupleToggleTodo: async (_token, id) => { saved.get(id).done = true },
    coupleDeleteTodo: async (_token, id, expected) => {
      attempts.push([id, expected])
      if (expected !== undefined && saved.get(id).done !== expected) throw new Error('Task changed')
      saved.delete(id)
    },
  })
  second.toggleBatchMode()
  second.selectAllVisibleTodos()
  assert.equal(await first.toggle(1), true)
  await second.batchDeleteTodos()
  assert.deepEqual(attempts, [[1, false], [2, false]])
  assert.deepEqual([...saved.keys()], [1])
  assert.equal(saved.get(1).done, true)
  assert.deepEqual([...second.selectedTodoIds.value], [1])
  assert.match(second.actionError.value, /1 项删除失败/)
  assert.equal(await first.remove(1), true)
  assert.deepEqual(attempts.at(-1), [1, true])
  assert.equal(saved.size, 0)
})

test('batch actions use the real filtered selection and keep the other author’s items unchanged', async () => {
  for (const action of ['batchCompleteTodos', 'batchDeleteTodos']) {
    const written = []
    const state = setup({
      fetchCoupleTodos: async () => [todo, { ...todo, id: 2 }, { ...todo, id: 3, author: 'lixq' }, { ...todo, id: 4, done: true }],
      coupleToggleTodo: async (_token, id) => written.push(['toggle', id]),
      coupleDeleteTodo: async (_token, id) => written.push(['delete', id]),
    })
    await state.login('token')
    state.toggleBatchMode()
    state.selectAllVisibleTodos()
    assert.deepEqual(Array.from(state.selectedTodoIds.value), [1, 2])
    state.applyQuickRuleToSelected()
    assert.deepEqual({ ...state.todoRecurrences.value }, { 1: 'weekly', 2: 'weekly' })
    await state[action]()
    const operation = action === 'batchCompleteTodos' ? 'toggle' : 'delete'
    assert.deepEqual(written, [[operation, 1], [operation, 2]])
    assert.deepEqual(Array.from(state.visiblePending.value, item => item.id), [3])
    assert.deepEqual(Array.from(state.visibleDone.value, item => item.id), operation === 'toggle' ? [1, 2, 4] : [4])
  }
})

test('batch completion continues after an item fails and retains only the failed selection', async () => {
  const twoTodos = [
    { ...todo, id: 1 },
    { ...todo, id: 2, content: 'Another plan' },
  ]
  const state = setup({
    fetchCoupleTodos: async () => twoTodos.map((item) => ({ ...item })),
    coupleToggleTodo: async (_token, id) => { if (id === 1) throw new Error('first failed') },
  })
  await state.login('token')
  state.batchMode.value = true
  state.selectedTodoIds.value = [1, 2]
  await state.batchCompleteTodos()
  assert.deepEqual(state.todos.value.map((item) => item.done), [false, true])
  assert.deepEqual(state.selectedTodoIds.value, [1])
  assert.match(state.actionError.value, /1 项完成失败/)
  assert.match(state.actionError.value, /更新失败/)
})

test('batch deletion continues after an item fails and retains it for retry', async () => {
  const twoTodos = [
    { ...todo, id: 1 },
    { ...todo, id: 2, content: 'Another plan' },
  ]
  const state = setup({
    fetchCoupleTodos: async () => twoTodos.map((item) => ({ ...item })),
    coupleDeleteTodo: async (_token, id) => { if (id === 1) throw new Error('first delete failed') },
  })
  await state.login('token')
  state.batchMode.value = true
  state.selectedTodoIds.value = [1, 2]
  await state.batchDeleteTodos()
  assert.deepEqual(state.todos.value.map((item) => item.id), [1])
  assert.deepEqual(state.selectedTodoIds.value, [1])
  assert.match(state.actionError.value, /1 项删除失败/)
  assert.match(state.actionError.value, /删除失败/)
})

test('locking during a batch stops queued writes and clears the prior session selection', async () => {
  const pending = deferred()
  const twoTodos = [
    { ...todo, id: 1 },
    { ...todo, id: 2, content: 'Another plan' },
  ]
  let writes = 0
  const state = setup({
    fetchCoupleTodos: async () => twoTodos.map((item) => ({ ...item })),
    coupleToggleTodo: () => { writes++; return pending.promise },
  })
  await state.login('token')
  state.batchMode.value = true
  state.selectedTodoIds.value = [1, 2]
  const batch = state.batchCompleteTodos()
  assert.equal(writes, 1)
  state.lock()
  pending.resolve()
  await batch
  assert.equal(writes, 1)
  assert.equal(state.selectedTodoIds.value.length, 0)
  assert.equal(state.loggedIn.value, false)
})

test('TodosView delete buttons provide contextual aria labels', () => {
  assert.match(source, /aria-label="`删除待办：\$\{todo\.content\}`"/, 'Delete buttons must specify which todo they target')
})

for (const { scenario, ids, id, done = false, succeeds, moveFocus, lock, expectedFocus } of [
  { scenario: 'focuses the next row', ids: [1, 2, 3], id: 2, succeeds: true, expectedFocus: [3] },
  { scenario: 'focuses the next completed row', ids: [1, 2, 3], id: 2, done: true, succeeds: true, expectedFocus: [3] },
  { scenario: 'focuses the previous row at the end', ids: [1, 2], id: 2, succeeds: true, expectedFocus: [1] },
  { scenario: 'focuses the composer when the list disappears', ids: [1], id: 1, succeeds: true, expectedFocus: ['composer'] },
  { scenario: 'focuses the composer when the completed list disappears', ids: [1], id: 1, done: true, succeeds: true, expectedFocus: ['composer'] },
  { scenario: 'restores the original button on failure', ids: [1, 2], id: 1, succeeds: false, expectedFocus: ['delete'] },
  { scenario: 'leaves focus alone if the user moved it', ids: [1, 2], id: 1, succeeds: true, moveFocus: true, expectedFocus: [] },
  { scenario: 'does not restore focus after locking', ids: [1, 2], id: 1, succeeds: true, lock: true, expectedFocus: [] },
]) {
  test(`a single todo deletion ${scenario}`, async (t) => {
    const request = deferred()
    const writes = []
    const state = setup({
      fetchCoupleTodos: async () => ids.map(itemId => ({ ...todo, content: `Plan ${itemId}`, id: itemId, done })),
      coupleDeleteTodo: async (_token, itemId) => {
        writes.push(itemId)
        await request.promise
        if (!succeeds) throw new Error('Could not delete this todo')
      },
    })
    await state.login('test-token-todo-focus')

    const focusCalls = []
    const listeners = new Set()
    const body = {}
    const ownerDocument = {
      body, activeElement: body, hasFocus: () => true,
      addEventListener: (type, handler) => { if (type === 'focusin') listeners.add(handler) },
      removeEventListener: (type, handler) => { if (type === 'focusin') listeners.delete(handler) },
    }
    const setFocus = (target) => {
      ownerDocument.activeElement = target
      for (const handler of listeners) handler({ target })
    }
    const control = (label) => ({
      isConnected: true,
      focus() {
        assert.equal(this.isConnected, true)
        assert.notEqual(this.disabled, true)
        focusCalls.push(label)
        setFocus(this)
      },
    })
    const list = { isConnected: true, children: [] }
    const rows = new Map(ids.map(itemId => [itemId, { parentElement: list, isConnected: true, querySelector: () => control(itemId) }]))
    const trigger = { ...control('delete'), ownerDocument, closest: () => rows.get(id), disabled: false, isConnected: true }
    state.todoComposerInput.value = control('composer')
    const stopRender = vue.watchEffect(() => {
      list.children = state.todos.value.map(item => rows.get(item.id))
      list.isConnected = list.children.length > 0
      for (const row of rows.values()) row.isConnected = list.children.includes(row)
      trigger.isConnected = list.children.includes(rows.get(id))
      trigger.disabled = state.removing.value.has(id)
      if (trigger.disabled && ownerDocument.activeElement === trigger) setFocus(body)
    }, { flush: 'post' })
    t.after(stopRender)
    await vue.nextTick()

    setFocus(trigger)
    const deleteButton = () => renderControl(state, node => node.type === 'button' && node.props?.['aria-label'] === `删除待办：Plan ${id}`)
    assert.equal(deleteButton().props.disabled, false)
    const deleting = deleteButton().props.onClick({ currentTarget: trigger })
    await vue.nextTick()
    assert.deepEqual(writes, [id])
    assert.equal(trigger.disabled, true)
    assert.equal(deleteButton().props.disabled, true)
    assert.equal(ownerDocument.activeElement, body)
    assert.deepEqual(focusCalls, [])
    if (moveFocus) {
      setFocus({})
      setFocus(body)
    }
    if (lock) state.lock()

    request.resolve()
    await deleting
    assert.deepEqual(Array.from(state.todos.value, item => item.id), ids.filter(itemId => !lock && (!succeeds || itemId !== id)))
    assert.equal(state.loggedIn.value, !lock)
    assert.equal(trigger.disabled, false)
    assert.equal(Boolean(state.actionError.value), !succeeds)
    assert.equal(deleteButton()?.props.disabled, succeeds ? undefined : false)
    assert.deepEqual(focusCalls, expectedFocus)
    assert.equal(listeners.size, 0)
  })
}

function loadTodoReminders() {
  const remindersSource = readFileSync(new URL('../src/lib/todoReminders.ts', import.meta.url), 'utf8')
  const remindersScript = ts.transpileModule(remindersSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText
  const module = { exports: {} }
  vm.runInNewContext(remindersScript, {
    module, exports: module.exports, console, Date, Math, Number, Array, Object, JSON,
    require(id) {
      assert.equal(id, './todo-date.ts')
      return todoDateTools
    },
  })
  return module.exports
}

test('buildTodoReminderDigest summarizes pending, overdue, today, and top focus items', () => {
  const { buildTodoReminderDigest } = loadTodoReminders()
  const now = Date.parse('2026-12-13T10:00:00.000Z')
  const todos = [
    { id: 1, content: 'Overdue high', author: 'tangwz', done: false },
    { id: 2, content: 'Due today', author: 'lixq', done: false },
    { id: 3, content: 'Done item', author: 'tangwz', done: true },
    { id: 4, content: 'Unscheduled', author: 'lixq', done: false },
  ]
  const reminders = {
    '1': { dueAt: '2026-12-12T08:00:00.000Z', priority: 'high' },
    '2': { dueAt: '2026-12-13T12:00:00.000Z', priority: 'medium' },
    '3': { dueAt: '2026-12-12T08:00:00.000Z', priority: 'high' },
  }
  const digest = buildTodoReminderDigest(todos, reminders, now, 2)
  assert.equal(digest.totalPending, 2)
  assert.equal(digest.overdueCount, 1)
  assert.equal(digest.todayCount, 1)
  assert.equal(digest.highPriorityCount, 1)
  assert.equal(digest.topFocusItems.length, 2)
  assert.equal(digest.topFocusItems[0].id, 1)
  assert.match(digest.headline, /已逾期 1 项/)
  assert.match(digest.headline, /今日待办 1 项/)

  const emptyDigest = buildTodoReminderDigest([], {}, now)
  assert.equal(emptyDigest.totalPending, 0)
  assert.equal(emptyDigest.headline, '暂无待办')
})

test('buildOverdueEscalationSummary counts escalation tiers and orders top escalated items', () => {
  const { buildOverdueEscalationSummary } = loadTodoReminders()
  const now = Date.parse('2026-12-13T10:00:00.000Z')
  const todos = [
    { id: 10, content: 'Critical overdue', author: 'tangwz', done: false },
    { id: 11, content: 'Gentle overdue', author: 'lixq', done: false },
    { id: 12, content: 'Future todo', author: 'tangwz', done: false },
  ]
  const reminders = {
    '10': { dueAt: '2026-12-10T08:00:00.000Z', priority: 'high' },
    '11': { dueAt: '2026-12-13T09:00:00.000Z', priority: 'normal' },
    '12': { dueAt: '2026-12-14T10:00:00.000Z', priority: 'normal' },
  }
  const summary = buildOverdueEscalationSummary(todos, reminders, now)
  assert.equal(summary.totalOverdue, 2)
  assert.equal(summary.criticalCount, 1)
  assert.equal(summary.highestTier, 'critical')
  assert.equal(summary.topEscalated[0].id, 10)
  assert.match(summary.summaryLabel, /严重逾期 1 项/)

  const clean = buildOverdueEscalationSummary([todos[2]], reminders, now)
  assert.equal(clean.totalOverdue, 0)
  assert.equal(clean.highestTier, 'none')
  assert.equal(clean.summaryLabel, '无逾期升级项')
})

test('computeSnoozeUntil clamps duration and returns future ISO timestamp', () => {
  const { computeSnoozeUntil } = loadTodoReminders()
  const now = Date.parse('2026-12-13T10:00:00.000Z')
  assert.equal(computeSnoozeUntil(now, 30), '2026-12-13T10:30:00.000Z')
  assert.equal(computeSnoozeUntil(now, 0), '2026-12-13T10:01:00.000Z')
  assert.equal(computeSnoozeUntil(now, 99999, 24), '2026-12-14T10:00:00.000Z')
})

test('computeNextRecurringDueAt advances daily, workdays, and monthly rules past nowMs', () => {
  const { computeNextRecurringDueAt } = loadTodoReminders()
  assert.equal(computeNextRecurringDueAt('2026-12-13T10:00:00.000Z', 'none'), null)
  assert.equal(computeNextRecurringDueAt('invalid', 'daily'), null)
  assert.equal(
    computeNextRecurringDueAt('2026-12-13T10:00:00.000Z', 'daily'),
    '2026-12-14T10:00:00.000Z',
  )
  // 2026-12-11 is Friday; next workday is Monday 2026-12-14
  assert.equal(
    computeNextRecurringDueAt('2026-12-11T10:00:00.000Z', 'workdays'),
    '2026-12-14T10:00:00.000Z',
  )
  // Advance past nowMs
  const now = Date.parse('2026-12-15T12:00:00.000Z')
  assert.equal(
    computeNextRecurringDueAt('2026-12-13T10:00:00.000Z', 'daily', now),
    '2026-12-16T10:00:00.000Z',
  )
})

test('filterRemindersForQuietHours defers non-critical items during overnight quiet hours', () => {
  const { buildReminderCenterModel, filterRemindersForQuietHours } = loadTodoReminders()
  const nowLocalQuiet = new Date(2026, 11, 13, 23, 30, 0).getTime()
  const todos = [
    { id: 1, content: 'High priority', author: 'tangwz', done: false },
    { id: 2, content: 'Normal item', author: 'lixq', done: false },
  ]
  const reminders = {
    '1': { dueAt: new Date(2026, 11, 13, 23, 45, 0).toISOString(), priority: 'high' },
    '2': { dueAt: new Date(2026, 11, 13, 23, 45, 0).toISOString(), priority: 'normal' },
  }
  const { items } = buildReminderCenterModel(todos, reminders, nowLocalQuiet)
  const result = filterRemindersForQuietHours(items, 22, 8, nowLocalQuiet)
  assert.equal(result.inQuietHours, true)
  assert.equal(result.deliverable.length, 1)
  assert.equal(result.deliverable[0].id, 1)
  assert.equal(result.deferred.length, 1)
  assert.equal(result.deferred[0].id, 2)

  const daytime = new Date(2026, 11, 13, 14, 0, 0).getTime()
  const dayResult = filterRemindersForQuietHours(items, 22, 8, daytime)
  assert.equal(dayResult.inQuietHours, false)
  assert.equal(dayResult.deliverable.length, 2)
  assert.equal(dayResult.deferred.length, 0)
})

test('evaluateSnoozeEscalationPolicy enforces snooze limits, critical escalation, and presets', () => {
  const { evaluateSnoozeEscalationPolicy } = loadTodoReminders()

  const highNormal = evaluateSnoozeEscalationPolicy({
    id: 1,
    priority: 'high',
    snoozeCount: 1,
    escalationTier: 'gentle',
  })
  assert.equal(highNormal.canSnooze, true)
  assert.equal(highNormal.remainingSnoozes, 2)
  assert.equal(highNormal.shouldEscalate, false)
  assert.equal(highNormal.recommendedPreset, '1h')

  const warned = evaluateSnoozeEscalationPolicy({
    id: 2,
    priority: 'medium',
    snoozeCount: 2,
    escalationTier: 'warn',
  })
  assert.equal(warned.canSnooze, true)
  assert.equal(warned.remainingSnoozes, 1)
  assert.equal(warned.shouldEscalate, true)
  assert.equal(warned.recommendedPreset, '3h')

  const maxedOut = evaluateSnoozeEscalationPolicy({
    id: 3,
    priority: 'normal',
    snoozeCount: 3,
    escalationTier: 'none',
  })
  assert.equal(maxedOut.canSnooze, false)
  assert.equal(maxedOut.remainingSnoozes, 0)
  assert.equal(maxedOut.shouldEscalate, true)
  assert.equal(maxedOut.recommendedPreset, null)

  const critical = evaluateSnoozeEscalationPolicy({
    id: 4,
    priority: 'high',
    snoozeCount: 0,
    escalationTier: 'critical',
  })
  assert.equal(critical.canSnooze, false)
  assert.equal(critical.shouldEscalate, true)
  assert.equal(critical.recommendedPreset, null)
})

test('groupRemindersByDigestBucket groups pending items by bucket and counts actionable/high-priority items', () => {
  const { buildReminderCenterModel, groupRemindersByDigestBucket } = loadTodoReminders()
  const now = new Date(2026, 11, 13, 10, 0, 0).getTime()
  const todos = [
    { id: 1, content: 'Overdue high', author: 'tangwz', done: false },
    { id: 2, content: 'Today normal', author: 'lixq', done: false },
    { id: 3, content: 'Upcoming high', author: 'tangwz', done: false },
    { id: 4, content: 'Done item', author: 'lixq', done: true },
  ]
  const reminders = {
    '1': { dueAt: new Date(2026, 11, 12, 9, 0, 0).toISOString(), priority: 'high' },
    '2': { dueAt: new Date(2026, 11, 13, 18, 0, 0).toISOString(), priority: 'normal' },
    '3': { dueAt: new Date(2026, 11, 15, 9, 0, 0).toISOString(), priority: 'high' },
    '4': { dueAt: new Date(2026, 11, 12, 9, 0, 0).toISOString(), priority: 'high' },
  }
  const { items } = buildReminderCenterModel(todos, reminders, now)
  const digest = groupRemindersByDigestBucket(items)
  assert.equal(digest.totalActionable, 2)
  assert.equal(digest.groups.overdue.count, 1)
  assert.equal(digest.groups.overdue.highPriorityCount, 1)
  assert.equal(digest.groups.today.count, 1)
  assert.equal(digest.groups.today.highPriorityCount, 0)
  assert.equal(digest.groups.upcoming.count, 1)
  assert.equal(digest.groups.upcoming.highPriorityCount, 1)
  assert.equal(digest.groups.snoozed.count, 0)
})
