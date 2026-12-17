import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import { filterTodoManagementQueue, replaceOwnedTodoMetadata } from '../src/lib/todo-management-queue.ts'

const source = readFileSync(new URL('../src/views/TodosView.vue', import.meta.url), 'utf8')
const script = ts.transpileModule(compileScript(parse(source).descriptor, { id: 'TodosView' }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const noop = () => {}
const todo = { id: 1, author: 'tangwz', content: 'A plan', done: false, created_at: 1 }

function deferred() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

function setup(api = {}, managementFilter = (items) => items) {
  const module = { exports: {} }
  const imports = {
    '@/lib/api': { coupleCheckAuth: async () => 'tangwz', fetchCoupleTodos: async () => [{ ...todo }], ...api },
    '@/lib/todoQuadrants': {
      QUADRANT_META: [],
      classifyTodoQuadrant: () => 'q4',
      groupTodosByQuadrant: () => ({ q1: [], q2: [], q3: [], q4: [] }),
      isTodoQuadrantKey: (v) => v === 'q1' || v === 'q2' || v === 'q3' || v === 'q4',
    },
    '@/lib/todo-management-queue': {
      filterTodoManagementQueue: managementFilter,
      replaceOwnedTodoMetadata,
    },
    '@/lib/todosWeeklyReport': {
      buildWeeklyReport: () => ({ weekLabel: '', addedCount: 0, completedCount: 0, completionRate: 0, byAuthor: {}, byTag: [], highlights: [] }),
      formatWeeklyReportMarkdown: () => '',
    },
    '@/composables/useCopyActionFeedback': {
      useCopyActionFeedback: () => ({
        state: vue.ref('idle'), message: vue.ref(''), manualText: vue.ref(''),
        copyText: async () => 'copied', reset() {},
      }),
    },
    '@/lib/todosCollaboration': {
      addTodoComment: (map) => ({ next: map, comment: null }),
      deleteTodoComment: (map) => map,
      appendTodoActivity: (logs, entry) => [...logs, entry],
      sanitizeTodoComments: (v) => v || {},
      sanitizeTodoActivityLog: (v) => Array.isArray(v) ? v : [],
    },
    '@/utils': { safeStorage: { get: () => null, set: noop, remove: noop } },
  }
  vm.runInNewContext(script, {
    module, exports: module.exports, console, window: { confirm: () => true },
    require(id) {
      if (id === 'vue') return { ...vue, onMounted: noop, onUnmounted: noop }
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), `Missing dependency: ${id}`)
      return imports[id]
    },
  })
  return module.exports.default.setup({}, { expose: noop })
}

test('collaboration panels can clear own metadata without altering another authors data', async () => {
  const state = setup({ fetchCoupleTodos: async () => [
    { ...todo },
    { ...todo, id: 2, author: 'lixq', content: 'Their plan' },
  ] })
  await state.login('token')
  state.todoAssignees.value = { '1': 'shared', '2': 'lixq' }
  state.updateAssignees({ '2': 'tangwz' })
  assert.deepEqual(state.todoAssignees.value, { '2': 'lixq' })

  state.collabMap.value = { '1': { note: 'mine' }, '2': { note: 'other' } }
  state.updateCollabMap({ '2': { note: 'tampered' } })
  assert.deepEqual(state.collabMap.value, { '2': { note: 'other' } })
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

function loadTodoReminders() {
  const remindersSource = readFileSync(new URL('../src/lib/todoReminders.ts', import.meta.url), 'utf8')
  const remindersScript = ts.transpileModule(remindersSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText
  const module = { exports: {} }
  vm.runInNewContext(remindersScript, { module, exports: module.exports, console, Date, Math, Number, Array, Object, JSON })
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

test('export candidates follow real management filters, rendered order and readable other-author completed items', async () => {
  const state = setup({ fetchCoupleTodos: async () => [
    { ...todo, id: 1, content: 'Shared plan one' },
    { ...todo, id: 2, content: 'Shared plan two' },
    { ...todo, id: 3, content: 'Shared completed', author: 'lixq', done: true },
    { ...todo, id: 4, content: 'Hidden unrelated' },
  ] }, filterTodoManagementQueue)
  await state.login('token')
  state.customOrder.value = [2, 1]
  state.managementQuery.value = 'Shared'
  state.showSelectionExport.value = true
  state.selectedTodoIds.value = [1]
  assert.deepEqual(Array.from(state.selectionExportTodos.value, item => item.id), [2, 1, 3])
  const firstScope = state.selectionExportScope.value
  state.managementQuery.value = 'shared'
  assert.notEqual(state.selectionExportScope.value, firstScope, 'even equal-result filter changes invalidate export context')
  state.managementStatus.value = 'done'
  assert.deepEqual(Array.from(state.selectionExportTodos.value, item => item.id), [3])
  assert.deepEqual(sameArray(state.selectedTodoIds.value), [1], 'export filtering does not alter write-batch selection')
  state.setViewMode('calendar')
  assert.equal(state.showSelectionExport.value, false)
  state.showSelectionExport.value = true
  state.lock()
  assert.equal(state.showSelectionExport.value, false)
  assert.equal(state.selectionExportTodos.value.length, 0)
})

function sameArray(value) { return Array.from(value) }
