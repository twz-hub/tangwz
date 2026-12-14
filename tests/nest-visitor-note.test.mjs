import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as visitor from '../src/nest/visitor-reaction.ts'

const filename = new URL('../src/components/NestVisitorNote.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor } = parse(source)
const script = compileScript(descriptor, { id: 'visitor-note-test' })
const compiled = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

function component({ available = true, result = 'accepted' } = {}) {
  const module = { exports: {} }
  const calls = []
  const events = []
  const cleanup = []
  const mounted = []
  const imports = {
    vue: { ...vue, useId: () => 'visitor-test', onMounted: callback => mounted.push(callback), onBeforeUnmount: callback => cleanup.push(callback) },
    '@/nest/visitor-reaction': visitor,
  }
  vm.runInNewContext(compiled, { module, exports: module.exports,
    require(id) { assert.ok(id in imports, `Unexpected visitor dependency: ${id}`); return imports[id] },
  })
  const state = module.exports.default.setup({ available, react: (...args) => { calls.push(args); return result } }, {
    expose() {}, emit: (...args) => events.push(args),
  })
  return { state, calls, events, cleanup, mounted }
}

function key(key, extra = {}) {
  return { key, isComposing: false, keyCode: 0, stopped: false, prevented: false,
    stopPropagation() { this.stopped = true }, preventDefault() { this.prevented = true }, ...extra }
}

test('visitor cooldown accepts at the boundary, rejects repeats, and does not consume rejected requests', () => {
  const gate = visitor.createVisitorReactionGate()
  let calls = 0
  const accepted = () => { calls++; return true }
  assert.equal(gate(0, () => false), 'unavailable')
  assert.equal(gate(1, accepted), 'accepted')
  assert.equal(gate(5000, accepted), 'cooldown')
  assert.equal(calls, 1)
  assert.equal(gate(5001, accepted), 'accepted')
  assert.equal(calls, 2)
})

test('preview is Unicode bounded and preserves literal markup as text', () => {
  assert.equal(visitor.visitorNotePreview(' <img src=x onerror=alert(1)> '), '<img src=x onerror=alert(1)>')
  assert.equal(Array.from(visitor.visitorNotePreview('𠮷'.repeat(130))).length, 120)
  assert.equal(visitor.visitorNotePreview('   '), '')
})

test('visitor component invokes only chosen mood, keeps text in memory and has truthful acceptance/rejection', () => {
  for (const result of ['accepted', 'cooldown', 'unavailable']) {
    const { state, calls } = component({ result })
    state.text.value = 'This text must never be passed to the scene'
    state.mood.value = 'curious'
    state.react()
    assert.deepEqual(calls, [['curious']])
    assert.equal(state.text.value, 'This text must never be passed to the scene')
    assert.match(state.status.value, result === 'accepted' ? /已触发本机/ : result === 'cooldown' ? /没有触发新的反应/ : /现在无法触发/)
    assert.match(state.status.value, /没有发送|5 秒/)
  }
})

test('unavailable scene and composition cannot trigger reactions', () => {
  const unavailable = component({ available: false })
  unavailable.state.react()
  assert.equal(unavailable.calls.length, 0)
  assert.match(unavailable.state.status.value, /现在无法触发/)
  const composing = component()
  composing.state.composing.value = true
  composing.state.react()
  assert.equal(composing.calls.length, 0)
})

test('dialog traps shortcut propagation and respects IME Escape before closing normally', () => {
  const { state, events } = component()
  for (const code of ['w', 'ArrowLeft', 'Enter']) {
    const event = key(code)
    state.keydown(event)
    assert.equal(event.stopped, true)
  }
  for (const extra of [{ isComposing: true }, { keyCode: 229 }]) {
    state.keydown(key('Escape', extra))
    assert.equal(events.length, 0)
  }
  state.composing.value = true
  state.keydown(key('Escape'))
  const cancel = key('Escape')
  state.cancel(cancel)
  assert.equal(cancel.prevented, true)
  assert.equal(events.length, 0)
  state.composing.value = false
  state.keydown(key('Escape'))
  assert.deepEqual(events, [['close']])
})

test('dialog uses native modal lifecycle and clears preview and status on unmount', () => {
  const { state, mounted, cleanup } = component()
  const calls = []
  state.panel.value = { showModal() { calls.push('open') }, close() { calls.push('close') } }
  state.text.value = 'temporary only'
  state.status.value = 'temporary status'
  mounted[0]()
  cleanup[0]()
  assert.deepEqual(calls, ['open', 'close'])
  assert.equal(state.text.value, '')
  assert.equal(state.status.value, '')
})

test('template compiles with explicit privacy, escaped interpolation, touch controls and no network/storage imports', () => {
  const result = compileTemplate({ source: descriptor.template.content, filename: filename.pathname, id: 'visitor-note-test', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(result.errors, [])
  assert.match(descriptor.template.content, /不会公开、上传或发送给站主/)
  assert.match(descriptor.template.content, /关闭即清空/)
  assert.match(descriptor.template.content, /\{\{ preview \}\}/)
  assert.doesNotMatch(source, /v-html|localStorage|sessionStorage|telemetry|fetch\(|sendBeacon/)
  assert.match(descriptor.styles[0].content, /min-height: 44px/)
  assert.match(descriptor.styles[0].content, /max-height: calc\(100dvh - 24px\)/)
})
