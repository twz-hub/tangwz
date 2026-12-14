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
const click = { type: 'click', isTrusted: true }
const cards = wall.VISITOR_WALL_TEMPLATES

function component({ available = true, result = 'accepted', silentFailure = false } = {}) {
  const module = { exports: {} }
  const calls = [], events = [], listeners = new Map()
  let mount, unmount
  const app = { inert: false }
  const opener = Object.assign(new FakeHTMLElement(), { isConnected: true, focus() { this.focused = true } })
  const doc = {
    body: { style: { overflow: 'scroll' } }, hidden: false, activeElement: opener,
    getElementById: () => app,
    addEventListener(name, fn) { listeners.set(name, fn) },
    removeEventListener(name, fn) { if (listeners.get(name) === fn) listeners.delete(name) },
  }
  const imports = {
    vue: { ...vue, useId: () => 'wall-test', onMounted: callback => { mount = callback }, onBeforeUnmount: callback => { unmount = callback } },
    '@/nest/visitor-reaction': visitor,
    '@/nest/visitor-wall': wall,
  }
  vm.runInNewContext(compiled, { module, exports: module.exports, document: doc, HTMLElement: FakeHTMLElement,
    require(id) { assert.ok(id in imports, `Unexpected visitor dependency: ${id}`); return imports[id] },
  })
  const state = module.exports.default.setup({ available, react: (...args) => { calls.push(args); return result } }, {
    expose() {}, emit: (...args) => events.push(args),
  })
  state.panel.value = { open: false, showModal() { this.open = !silentFailure }, close() { this.open = false } }
  mount()
  function choose(card, greet = false) {
    state.select(click, card)
    return state.postClick(state.selected.value, greet)
  }
  return { state, calls, events, unmount, app, doc, opener, choose, listeners }
}

test('only frozen allowlisted template IDs resolve; untrusted text and lookalikes never reach the scene', () => {
  assert.equal(cards.length, 6)
  assert.equal(new Set(cards.map(card => card.id)).size, 6)
  assert.ok(Object.isFrozen(cards))
  for (const card of cards) {
    assert.ok(Object.isFrozen(card))
    assert.ok(visitor.visitorMoods.some(mood => mood.value === card.mood))
    assert.deepEqual(wall.createVisitorWallEntry(card.id), { template: card, reaction: null })
  }
  const calls = []
  for (const value of ['<img>', '🌙', ' sun ', 'constructor', null, { ...cards[0] }, ['sun'], 1]) {
    assert.equal(wall.createVisitorWallEntry(value, mood => calls.push(mood)), null)
  }
  assert.deepEqual(calls, [])
  assert.equal(wall.createVisitorWallEntry('sun', () => { throw Error('scene lost') }).reaction, 'unavailable')
  assert.equal(wall.createVisitorWallEntry('sun', () => 'other').reaction, 'unavailable')
})

test('local posting works without the scene and never implicitly greets or auto-retries', () => {
  const { state, choose, calls } = component({ available: false })
  choose(cards[2], true)(click)
  assert.equal(state.notes.value.length, 0)
  state.postClick(state.selected.value)(click)
  assert.equal(state.notes.value[0].template, cards[2])
  assert.equal(state.notes.value[0].reaction, null)
  assert.equal(state.selected.value, undefined)
  assert.deepEqual(calls, [])
})

test('explicit greeting forwards just the authored mood once, preserving the note on cooldown and failure', () => {
  for (const result of ['accepted', 'cooldown', 'unavailable']) {
    const { state, calls, choose } = component({ result })
    const post = choose(cards[2], true)
    assert.equal(state.greeting.value, visitor.visitorMoods.find(m => m.value === cards[2].mood).label)
    assert.deepEqual(calls, [])
    post(click); post(click)
    assert.deepEqual(calls, [['curious']])
    assert.equal(state.notes.value.length, 1)
    assert.equal(state.notes.value[0].reaction, result)
    assert.match(state.status.value, result === 'accepted' ? /已触发/ : result === 'cooldown' ? /没有触发/ : /暂时无法/)
  }
})

test('selection, posting and removal reject synthetic events, stale previews and hidden pages', () => {
  const { state, calls, choose, doc } = component()
  const fake = { ...click, isTrusted: false }
  state.select(fake, cards[0]); state.select(click, { ...cards[0], text: 'forged' })
  assert.equal(state.selected.value, undefined)
  const previous = choose(cards[1], true)
  const post = choose(cards[1], true)
  previous(click); post(fake); post({ ...click, type: 'keydown' })
  doc.hidden = true; post(click); doc.hidden = false
  assert.deepEqual(calls, [])
  assert.equal(state.notes.value.length, 0)
  post(click)
  state.remove(fake, state.notes.value[0].id)
  assert.equal(state.notes.value.length, 1)
  assert.deepEqual(calls, [[cards[1].mood]])
})

test('capacity is six even for greetings; remove by ID and reset invalidate the right notes', () => {
  const { state, choose, calls } = component()
  for (const card of cards) choose(card)(click)
  assert.equal(state.full.value, true)
  assert.deepEqual(Array.from(state.notes.value, note => note.template.id), cards.map(card => card.id).reverse())
  choose(cards[0], true)(click)
  assert.deepEqual(calls, [])
  assert.equal(state.notes.value.length, 6)
  const old = state.notes.value[1].id
  state.remove(click, old)
  assert.equal(state.full.value, false)
  choose(cards[0])(click); state.remove(click, old)
  assert.equal(state.notes.value.length, 6)
  const stale = choose(cards[2], true)
  state.reset(); stale(click)
  assert.deepEqual(calls, [])
  assert.equal(state.notes.value.length, 0)
  assert.equal(state.selected.value, undefined)
})

test('Escape stays inside the dialog and closes it without any composition or implicit action', () => {
  const { state, events, calls, choose } = component()
  choose(cards[2], true)
  const escape = { key: 'Escape', stopPropagation() { this.stopped = true }, preventDefault() { this.prevented = true } }
  state.keydown(escape); state.cancel(escape)
  assert.ok(escape.stopped && escape.prevented)
  assert.deepEqual(calls, [])
  assert.deepEqual(events, [['close']])
  assert.doesNotMatch(source, /compositionstart|compositionend|contenteditable|textarea|<input/i)
})

test('close, hiding and unmount clear notes and selection, restore scroll and focus, and retire detached actions', () => {
  for (const reason of ['close', 'hide', 'unmount']) {
    const { state, app, doc, opener, choose, unmount, listeners, calls, events } = component()
    assert.equal(app.inert, true)
    assert.equal(doc.body.style.overflow, 'hidden')
    choose(cards[0])(click)
    const stale = choose(cards[2], true)
    if (reason === 'hide') { doc.hidden = true; listeners.get('visibilitychange')(); doc.hidden = false }
    else if (reason === 'unmount') unmount()
    else state.close()
    stale(click); state.close()
    assert.equal(listeners.size, 0)
    assert.equal(doc.body.style.overflow, 'scroll')
    assert.equal(app.inert, false)
    assert.equal(opener.focused, true)
    assert.equal(state.notes.value.length, 0)
    assert.equal(state.selected.value, undefined)
    assert.equal(state.status.value, '')
    assert.deepEqual(calls, [])
    assert.deepEqual(events, reason === 'unmount' ? [] : [['close']])
  }
  const failed = component({ silentFailure: true })
  assert.equal(failed.app.inert, false)
  assert.equal(failed.listeners.size, 0)
  assert.deepEqual(failed.events, [['close']])
})

test('wall compiles with fixed stationery, no text entry, persistence or network APIs', () => {
  const result = compileTemplate({ source: descriptor.template.content, filename: filename.pathname, id: 'visitor-wall-test', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(result.errors, [])
  assert.match(descriptor.template.content, /本次访问的本机留言墙/)
  assert.match(descriptor.template.content, /不会上传、发送给站主或共享给其他访客/)
  assert.match(descriptor.template.content, /\{\{ note\.template\.text \}\}/)
  assert.match(descriptor.template.content, /只贴纸条/)
  assert.match(descriptor.template.content, /贴上并招呼麦麦/)
  assert.doesNotMatch(source + readFileSync(new URL('../src/nest/visitor-wall.ts', import.meta.url), 'utf8'), /<input|textarea|contenteditable|v-html|v-model|localStorage|sessionStorage|fetch\(|sendBeacon|setInterval|setTimeout/i)
  assert.match(descriptor.styles[0].content, /max-height: calc\(100dvh - 24px\)/)
})
