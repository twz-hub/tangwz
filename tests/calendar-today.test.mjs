import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import * as vue from 'vue'
import ts from 'typescript'

const source = readFileSync(new URL('../src/composables/useCalendarToday.ts', import.meta.url), 'utf8')
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

function harness(t, initialDate) {
  let currentTime = initialDate.getTime()
  let nextTimerId = 0
  const timers = new Map()
  const listeners = new Map()

  class TestDate extends Date {
    constructor(...args) {
      super(...(args.length ? args : [currentTime]))
    }

    static now() {
      return currentTime
    }
  }

  const document = {
    hidden: false,
    addEventListener(type, callback) {
      const callbacks = listeners.get(type) ?? new Set()
      callbacks.add(callback)
      listeners.set(type, callbacks)
    },
    removeEventListener(type, callback) {
      listeners.get(type)?.delete(callback)
    },
    dispatch(type) {
      for (const callback of listeners.get(type) ?? []) callback()
    },
  }

  const module = { exports: {} }
  vm.runInNewContext(code, {
    module,
    exports: module.exports,
    Date: TestDate,
    document,
    setTimeout(callback, delay) {
      const id = ++nextTimerId
      timers.set(id, { callback, deadline: currentTime + delay })
      return id
    },
    clearTimeout(id) {
      timers.delete(id)
    },
    require(id) {
      assert.equal(id, 'vue')
      return vue
    },
  })

  let today
  const app = vue.createRenderer({
    createElement: () => ({}),
    createText: () => ({}),
    createComment: () => ({}),
    setText() {},
    setElementText() {},
    parentNode: () => null,
    nextSibling: () => null,
    insert() {},
    remove() {},
    patchProp() {},
  }).createApp({
    setup() {
      today = module.exports.useCalendarToday()
      return () => null
    },
  })
  app.mount({})
  t.after(() => app.unmount())

  function advanceTo(time) {
    while (true) {
      const due = [...timers].filter(([, timer]) => timer.deadline <= time).sort((left, right) => left[1].deadline - right[1].deadline)[0]
      if (!due) break
      currentTime = due[1].deadline
      timers.delete(due[0])
      due[1].callback()
    }
    currentTime = time
  }

  return { today, timers, document, advanceTo, unmount: () => app.unmount(), listenerCount: () => listeners.get('visibilitychange')?.size ?? 0 }
}

test('local calendar date advances at midnight without profile changes', async t => {
  const clock = harness(t, new Date(2026, 11, 27, 23, 59, 59))
  const before = clock.today.value.getDate()
  clock.advanceTo(new Date(2026, 11, 28, 0, 0, 1).getTime())
  await vue.nextTick()
  assert.notEqual(clock.today.value.getDate(), before)
  assert.equal(clock.today.value.getDate(), 28)
})

test('a hidden calendar stops polling and resumes from the current local date', async t => {
  const clock = harness(t, new Date(2026, 11, 27, 23, 59, 59))
  clock.document.hidden = true
  clock.document.dispatch('visibilitychange')
  assert.equal(clock.timers.size, 0)

  clock.advanceTo(new Date(2026, 11, 29, 12, 0).getTime())
  clock.document.hidden = false
  clock.document.dispatch('visibilitychange')
  await vue.nextTick()
  assert.equal(clock.today.value.getDate(), 29)
  assert.equal(clock.timers.size, 1)
})

test('unmount clears the midnight timer and visibility listener', t => {
  const clock = harness(t, new Date(2026, 11, 27, 12, 0))
  assert.equal(clock.timers.size, 1)
  clock.unmount()
  assert.equal(clock.timers.size, 0)
  assert.equal(clock.listenerCount(), 0)
})
