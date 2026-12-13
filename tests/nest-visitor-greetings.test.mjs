import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as greetings from '../src/nest/visitor-greetings.ts'
import { visitorMoods } from '../src/nest/visitor-reaction.ts'

const filename = new URL('../src/components/NestVisitorGreetings.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor, errors } = parse(source, { filename: filename.pathname })
assert.deepEqual(errors, [])
const script = compileScript(descriptor, { id: 'visitor-greetings-test', inlineTemplate: true })
const compiled = ts.transpileModule(script.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

// A test double for the browser-only MouseEvent interface. Event instances are
// untrusted by default; trusted branches are simulated, not browser asserted.
class TestMouseEvent extends Event {
  constructor(type, { trusted = false, detail = 1 } = {}) {
    super(type)
    this.detail = detail
    if (trusted) Object.defineProperty(this, 'isTrusted', { value: true })
  }
}

function panel(props = {}) {
  const module = { exports: {} }
  const imports = { vue: { ...vue, useId: () => 'greetings-test' }, '@/nest/visitor-greetings': greetings }
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    MouseEvent: TestMouseEvent,
    require(name) { assert.ok(Object.hasOwn(imports, name), `Unexpected greeting dependency: ${name}`); return imports[name] },
  })
  const events = []
  const render = module.exports.default.setup(props, { expose() {}, emit(...args) { events.push(args) } })
  const tree = () => render({}, [])
  const buttons = () => tree().children.find(node => node.type === 'ul').children[0].children.map(li => li.children[0])
  const status = () => tree().children.find(node => node.props?.role === 'status')
  return { tree, events, buttons, status }
}

function keyEvent(key, overrides) {
  return {
    key, isComposing: false, keyCode: 0, stopped: false, prevented: false,
    stopPropagation() { this.stopped = true },
    preventDefault() { this.prevented = true },
    ...overrides,
  }
}

test('the four fixed cards reuse every shared mood once and have distinct authored text', () => {
  const { VISITOR_GREETINGS, isVisitorGreetingMood } = greetings
  assert.equal(VISITOR_GREETINGS.length, 4)
  assert.deepEqual(VISITOR_GREETINGS.map(card => ({ value: card.mood, label: card.label })), visitorMoods)
  assert.equal(new Set(VISITOR_GREETINGS.map(card => card.text)).size, 4)
  assert.ok(Object.isFrozen(VISITOR_GREETINGS))
  for (const card of VISITOR_GREETINGS) {
    assert.ok(Object.isFrozen(card))
    assert.ok(card.text.includes('麦麦'))
    assert.equal(isVisitorGreetingMood(card.mood), true)
  }
  for (const invalid of [undefined, null, '', 0, 'Calm', 'calm ', '__proto__', ['calm'], { mood: 'calm' }]) {
    assert.equal(isVisitorGreetingMood(invalid), false)
  }
})

test('only trusted MouseEvent clicks emit fixed moods; keyboard-generated clicks need no pointer detail', () => {
  const { buttons, events } = panel()
  const first = buttons()[0]
  first.props.onClick(new TestMouseEvent('click'))
  first.props.onClick(new TestMouseEvent('pointerdown', { trusted: true }))
  first.props.onClick({ type: 'click', isTrusted: true })
  first.props.onClick(new Event('click'))
  first.props.onClick(undefined)
  assert.deepEqual(events, [])

  buttons().forEach((button, index) => button.props.onClick(new TestMouseEvent('click', { trusted: true, detail: index % 2 })))
  assert.deepEqual(events, greetings.VISITOR_GREETINGS.map(card => ['greet', card.mood]))
})

test('disabled blocks the handler and the parent supplies the live status', () => {
  const props = { disabled: true, status: '' }
  const { buttons, events, status } = panel(props)
  assert.ok(buttons().every(button => button.props.disabled && button.props.type === 'button'))
  const click = new TestMouseEvent('click', { trusted: true })
  buttons()[0].props.onClick(click)
  assert.deepEqual(events, [])
  props.disabled = false
  buttons()[0].props.onClick(click)
  assert.equal(events.length, 1)
  assert.equal(status().children, '')
  props.status = '麦麦暂时没空。'
  assert.equal(status().children, props.status)
  assert.equal(status().props['aria-atomic'], 'true')
})

test('IME does not activate cards, native button and panel keyboard behavior remain intact', () => {
  const { tree, events, buttons } = panel()
  const root = tree()
  for (const guard of [root.props.onKeydown, root.props.onKeyup]) {
    for (const key of ['Tab', 'Escape']) {
      const event = keyEvent(key)
      guard(event)
      assert.equal(event.stopped, false, key)
      assert.equal(event.prevented, false, key)
    }
    for (const key of ['Enter', ' ', 'ArrowUp', 'w']) {
      const event = keyEvent(key)
      guard(event)
      assert.equal(event.stopped, true, key)
      assert.equal(event.prevented, false, key)
    }
    for (const event of [keyEvent('Enter', { isComposing: true }), keyEvent(' ', { keyCode: 229 })]) {
      guard(event)
      assert.equal(event.stopped, true)
      assert.equal(event.prevented, true)
    }
    const escapeDuringComposition = keyEvent('Escape', { isComposing: true })
    guard(escapeDuringComposition)
    assert.equal(escapeDuringComposition.stopped, true)
    assert.equal(escapeDuringComposition.prevented, false)
  }
  const click = new TestMouseEvent('click', { trusted: true, detail: 0 })
  root.props.onCompositionstart(keyEvent(''))
  buttons()[0].props.onClick(click)
  assert.deepEqual(events, [])
  root.props.onCompositionend(keyEvent(''))
  buttons()[0].props.onClick(click)
  assert.equal(events.length, 1)
  root.props.onCompositionstart(keyEvent(''))
  root.props.onFocusout()
  buttons()[0].props.onClick(click)
  assert.equal(events.length, 2)
})

test('markup is an inline, named section with complete card text, visible focus and no motion or data side effects', () => {
  const { tree, buttons } = panel()
  const root = tree()
  assert.equal(root.type, 'section')
  assert.equal(root.props['aria-labelledby'], root.children[0].props.id)
  assert.equal(root.props['aria-describedby'], root.children[1].props.id)
  assert.match(root.children[1].children, /只在当前页面显示.*不会保存、上传或发送给站主/)
  assert.deepEqual(Array.from(buttons(), button => Array.from(button.children, node => node.children)),
    greetings.VISITOR_GREETINGS.map(({ label, text }) => [label, text]))
  assert.doesNotMatch(descriptor.template.content, /<(?:dialog|details|summary|input|textarea|form)\b|contenteditable|aria-modal|v-html/)
  const modelSource = readFileSync(new URL('../src/nest/visitor-greetings.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(source + modelSource, /localStorage|sessionStorage|indexedDB|fetch\s*\(|sendBeacon|setTimeout|setInterval|requestAnimationFrame/)
  const css = descriptor.styles[0].content
  assert.match(css, /min-height: 44px/)
  assert.match(css, /min-width: 44px/)
  assert.match(css, /button:focus-visible\s*\{[^}]*outline:/)
  assert.doesNotMatch(css, /\b(?:animation|transition|transform)\s*:/)
})
