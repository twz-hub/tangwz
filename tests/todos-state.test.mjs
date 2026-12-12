import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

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

function setup(api = {}) {
  const module = { exports: {} }
  const imports = {
    '@/lib/api': { coupleCheckAuth: async () => 'tangwz', fetchCoupleTodos: async () => [{ ...todo }], ...api },
    '@/lib/todoQuadrants': {
      QUADRANT_META: [],
      classifyTodoQuadrant: () => 'q4',
      groupTodosByQuadrant: () => ({ q1: [], q2: [], q3: [], q4: [] }),
      isTodoQuadrantKey: (v) => v === 'q1' || v === 'q2' || v === 'q3' || v === 'q4',
    },
    '@/lib/todosWeeklyReport': {
      buildWeeklyReport: () => ({ weekLabel: '', addedCount: 0, completedCount: 0, completionRate: 0, byAuthor: {}, byTag: [], highlights: [] }),
      formatWeeklyReportMarkdown: () => '',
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

test('TodosView delete buttons provide contextual aria labels', () => {
  assert.match(source, /aria-label="`删除待办：\$\{todo\.content\}`"/, 'Delete buttons must specify which todo they target')
})
