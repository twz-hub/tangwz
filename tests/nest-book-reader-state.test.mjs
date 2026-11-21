import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const { descriptor } = parse(readFileSync(new URL('../src/components/NestBookReader.vue', import.meta.url), 'utf8'))
const compiled = ts.transpileModule(compileScript(descriptor, { id: 'reading-state' }).content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
function reader(continuous, reduced = true) {
  const module = { exports: {} }
  const events = []
  const timers = []
  vm.runInNewContext(compiled, {
    module, exports: module.exports,
    require: () => ({ ...vue, onMounted() {}, onBeforeUnmount() {} }),
    window: { matchMedia: () => ({ matches: reduced }) },
    cancelAnimationFrame() {}, requestAnimationFrame: () => 1,
    setTimeout: (callback) => { timers.push(callback); return timers.length }, clearTimeout() {}, console,
  })
  const props = { entry: { title: 'Chapter', content: 'Body', entry_date: '', photos: [] }, busy: false, suspended: false, continuous, hasPreviousEntry: true, hasNextEntry: true }
  const state = module.exports.default.setup(props, { expose() {}, emit: (...values) => events.push(values) })
  state.pages.value = [{ content: 'First' }, { content: 'Second' }]
  return { state, events, timers }
}
test('a continuous reading volume turns across chapter boundaries in both directions', () => {
  const { state, events } = reader(true)
  state.turn(-1)
  assert.deepEqual(events, [['previousEntry']])
  state.pageIndex.value = 1
  state.turn(1)
  assert.deepEqual(events.at(-1), ['nextEntry'])
})
test('private journal page arrows retain their existing entry boundary behavior', () => {
  const { state, events } = reader(false)
  state.turn(-1)
  state.pageIndex.value = 1
  state.turn(1)
  assert.deepEqual(events, [])
})
test('turning within a chapter reports the new bookmark without changing entries', () => {
  const { state, events } = reader(true)
  state.turn(1)
  assert.equal(state.pageIndex.value, 1)
  assert.deepEqual(events, [['position', 1]])
})
test('a chapter boundary finishes its paper turn before opening the next chapter', () => {
  const { state, events, timers } = reader(true, false)
  state.pageIndex.value = 1
  state.turn(1)
  assert.equal(state.boundaryTurning.value, true)
  assert.ok(state.turningLeaf.value)
  assert.deepEqual(events, [])
  state.turn(1)
  assert.equal(timers.length, 1, 'Repeated input must not schedule several chapter changes')
  timers[0]()
  assert.deepEqual(events, [['nextEntry']])
  assert.equal(state.boundaryTurning.value, false)
})
