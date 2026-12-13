import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as visitor from '../src/nest/visitor-reaction.ts'
import * as wall from '../src/nest/visitor-wall.ts'

const filename = new URL('../src/components/NestVisitorWall.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor } = parse(source)
const script = compileScript(descriptor, { id: 'visitor-wall-test' })
const compiled = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
function FakeHTMLElement() {}

function component({ available = true, result = 'accepted' } = {}) {
  const module = { exports: {} }
  const calls = []
  const events = []
  const cleanup = []
  const mounted = []
  const app = { inert: false }
  const doc = {
    body: { style: { overflow: '' } }, hidden: false,
    activeElement: null,
    getElementById: () => app,
    addEventListener() {}, removeEventListener() {},
  }
  const imports = {
    vue: { ...vue, useId: () => 'wall-test', onMounted: callback => mounted.push(callback), onBeforeUnmount: callback => cleanup.push(callback) },
    '@/nest/visitor-reaction': visitor,
    '@/nest/visitor-wall': wall,
  }
  vm.runInNewContext(compiled, { module, exports: module.exports, document: doc, HTMLElement: FakeHTMLElement,
    require(id) { assert.ok(id in imports, `Unexpected visitor dependency: ${id}`); return imports[id] },
  })
  const state = module.exports.default.setup({ available, react: mood => { calls.push(mood); return result } }, {
    expose() {}, emit: (...args) => events.push(args),
  })
  return { state, calls, events, cleanup, mounted, app, doc }
}

function event(value, extra = {}) {
  return { target: { value }, key: '', isComposing: false, keyCode: 0, stopped: false, prevented: false,
    stopPropagation() { this.stopped = true }, preventDefault() { this.prevented = true }, ...extra }
}

test('wall model accepts fixed moods, bounds Unicode, and never returns raw HTML', () => {
  assert.equal(wall.isVisitorWallMood('playful'), true)
  assert.equal(wall.isVisitorWallMood('surprised'), false)
  assert.equal(Array.from(wall.visitorWallText('𠮷'.repeat(130))).length, 120)
  assert.equal(wall.visitorWallText('<img src=x onerror=alert(1)>'), '<img src=x onerror=alert(1)>')
  assert.equal(wall.createVisitorWallEntry('  hi  ', 'calm', () => 'accepted').text, 'hi')
  assert.equal(wall.createVisitorWallEntry('hi', 'invalid', () => 'accepted'), null)
  assert.equal(wall.createVisitorWallEntry(' ', 'calm', () => 'accepted'), null)
})

test('adding a wall entry passes mood only, retains text, and truthfully records gate results', () => {
  for (const result of ['accepted', 'cooldown', 'unavailable']) {
    const { state, calls } = component({ result })
    state.text.value = 'literal <b>message</b>'
    state.mood.value = 'curious'
    state.add()
    assert.deepEqual(calls, ['curious'])
    assert.equal(state.notes.value.length, 1)
    assert.equal(state.notes.value[0].text, 'literal <b>message</b>')
    assert.equal(state.notes.value[0].reaction, result)
    assert.match(state.status.value, result === 'accepted' ? /已触发/ : result === 'cooldown' ? /没有触发/ : /未发送/)
  }
})

test('cooldown and unavailable preserve local text without retrying or pretending reaction', () => {
  const unavailable = component({ available: false })
  unavailable.state.text.value = 'still local'
  unavailable.state.add()
  assert.equal(unavailable.calls.length, 0)
  assert.equal(unavailable.state.notes.value[0].reaction, 'unavailable')
  assert.equal(unavailable.state.text.value, '')
  const cooldown = component({ result: 'cooldown' })
  cooldown.state.text.value = 'keep it'
  cooldown.state.add()
  assert.equal(cooldown.state.notes.value[0].reaction, 'cooldown')
  assert.match(cooldown.state.notes.value[0].text, /keep it/)
})

test('input bounds pasted values, preserves IME composition, and Escape is guarded', () => {
  const { state, events } = component()
  const long = '𠮷'.repeat(130)
  state.input(event(long))
  assert.equal(Array.from(state.text.value).length, 120)
  state.composing.value = true
  state.input(event('正在输入'))
  assert.equal(state.text.value, '正在输入')
  state.keydown(event('', { key: 'Escape', isComposing: true }))
  assert.equal(events.length, 0)
  state.composing.value = false
  state.keydown(event('', { key: 'Escape' }))
  assert.deepEqual(events, [['close']])
})

test('wall caps six entries, removes entries, and clears all private memory', () => {
  const { state } = component()
  for (let i = 0; i < 6; i++) { state.text.value = `note ${i}`; state.add() }
  assert.equal(state.notes.value.length, 6)
  state.text.value = 'seventh'
  state.add()
  assert.equal(state.notes.value.length, 6)
  state.remove(state.notes.value[0].id)
  assert.equal(state.notes.value.length, 5)
  state.text.value = 'draft'
  state.clear()
  assert.equal(state.notes.value.length, 0)
  assert.equal(state.text.value, '')
})

test('native dialog lifecycle restores inert, scroll and focus, while unmount clears state', () => {
  const focus = Object.assign(new FakeHTMLElement(), { isConnected: true, focus() { this.focused = true } })
  const { state, mounted, cleanup, app, doc } = component()
  const calls = []
  doc.body.style.overflow = 'scroll'
  doc.activeElement = focus
  globalThis.document = doc
  state.panel.value = { showModal() { calls.push('open') }, close() { calls.push('close') } }
  state.text.value = 'temporary'
  mounted[0]()
  assert.equal(calls[0], 'open')
  assert.equal(app.inert, true)
  cleanup[0]()
  assert.deepEqual(calls, ['open', 'close'])
  assert.equal(doc.body.style.overflow, 'scroll')
  assert.equal(app.inert, false)
  assert.equal(focus.focused, true)
  assert.equal(state.text.value, '')
  assert.equal(state.notes.value.length, 0)
})

test('template compiles with escaped interpolation and no persistence or network APIs', () => {
  const result = compileTemplate({ source: descriptor.template.content, filename: filename.pathname, id: 'visitor-wall-test', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(result.errors, [])
  assert.match(descriptor.template.content, /本次访问的本机留言墙/)
  assert.match(descriptor.template.content, /不会上传、发送给站主或共享给其他访客/)
  assert.match(descriptor.template.content, /\{\{ note\.text \}\}/)
  assert.doesNotMatch(source, /v-html|localStorage|sessionStorage|fetch\(|sendBeacon|navigator\.sendBeacon/)
  assert.match(descriptor.styles[0].content, /max-height: calc\(100dvh - 24px\)/)
})
