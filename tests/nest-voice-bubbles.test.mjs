import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as voice from '../src/nest/voice-bubbles.ts'

const filename = new URL('../src/components/NestVoiceBubbles.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const modelSource = readFileSync(new URL('../src/nest/voice-bubbles.ts', import.meta.url), 'utf8')
const { descriptor } = parse(source)
const script = compileScript(descriptor, { id: 'voice-bubbles-test', inlineTemplate: true })
const compiled = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

function queue(...ids) { return ids.reduce(voice.pushVoiceBubble, voice.createVoiceBubbleQueue()) }

function component(state = voice.createVoiceBubbleQueue()) {
  const events = [], focus = []
  const node = (type, text = '') => ({ type, text, children: [], props: {}, parent: null, focus(options) { focus.push(options) } })
  const root = node('root')
  const renderer = vue.createRenderer({
    createElement: type => node(type), createText: text => node('#text', text), createComment: text => node('#comment', text),
    setText(value, text) { value.text = text }, setElementText(value, text) { value.text = text; value.children = [] },
    parentNode: value => value.parent,
    nextSibling(value) { const siblings = value.parent?.children ?? []; return siblings[siblings.indexOf(value) + 1] ?? null },
    patchProp(value, key, previous, next) { value.props[key] = next },
    insert(value, parent, anchor = null) {
      if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1)
      value.parent = parent
      const index = anchor ? parent.children.indexOf(anchor) : -1
      if (index < 0) parent.children.push(value); else parent.children.splice(index, 0, value)
    },
    remove(value) { if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1); value.parent = null },
  })
  const module = { exports: {} }
  vm.runInNewContext(compiled, { module, exports: module.exports,
    require(id) {
      if (id === 'vue') return vue
      if (id === '@/nest/voice-bubbles') return voice
      throw new Error(`Unexpected dependency: ${id}`)
    },
  })
  const props = vue.shallowReactive({ state })
  const app = renderer.createApp({ render: () => vue.h(module.exports.default, { ...props,
    onDismiss: id => events.push(['dismiss', id]), onAdvance: () => events.push(['advance']),
  }) })
  app.mount(root)
  function all(value = root) { return [value, ...value.children.flatMap(child => all(child))] }
  const text = () => all().map(value => value.text).join(' ')
  const section = () => all().find(value => value.type === 'section')
  const buttons = () => all().filter(value => value.type === 'button')
  return { props, app, events, focus, all, text, section, buttons }
}

function event(key, extra = {}) {
  return { key, isComposing: false, keyCode: 0, stopped: false, prevented: false,
    stopPropagation() { this.stopped = true }, preventDefault() { this.prevented = true }, ...extra }
}

test('fixed catalog accepts only primitive white-listed mood or bubble ids, with bounded Unicode text', () => {
  assert.deepEqual(voice.VOICE_BUBBLES.map(item => item.id), ['calm', 'curious', 'affectionate', 'playful', 'cat', 'feed', 'toy'])
  assert.equal(voice.VOICE_BUBBLE_CAPACITY, 3)
  assert.equal(voice.VOICE_BUBBLE_TEXT_LIMIT, 80)
  assert.ok(Object.isFrozen(voice.VOICE_BUBBLES))
  for (const item of voice.VOICE_BUBBLES) {
    assert.equal(voice.getVoiceBubble(item.id), item)
    assert.ok(['calm', 'curious', 'affectionate', 'playful'].includes(item.mood))
    assert.ok(Array.from(item.text).length > 0 && Array.from(item.text).length <= 80)
    assert.ok(Object.isFrozen(item))
    assert.deepEqual(Object.keys(item), ['id', 'mood', 'text'])
    assert.doesNotMatch(item.text, /听见|听到|识别|共享|发送|\p{Extended_Pictographic}/u)
  }
  for (const bad of ['', 'meow', 'hello visitor', '<script>', 'constructor', '__proto__', '𠮷'.repeat(81), null, undefined, {}, 1, new String('cat')]) {
    assert.equal(voice.getVoiceBubble(bad), null)
    assert.deepEqual(voice.pushVoiceBubble(voice.createVoiceBubbleQueue(), bad), [])
  }
})

test('FIFO queue caps at three, rejects overflow and duplicates, and never changes old snapshots', () => {
  const empty = voice.createVoiceBubbleQueue()
  const first = voice.pushVoiceBubble(empty, 'cat')
  const full = queue('cat', 'feed', 'toy')
  assert.deepEqual(empty, [])
  assert.deepEqual(first.map(item => item.id), ['cat'])
  assert.deepEqual(voice.pushVoiceBubble(full, 'curious'), full)
  assert.deepEqual(voice.pushVoiceBubble(first, 'cat'), first)
  const removed = voice.dismissVoiceBubble(full, 'feed')
  assert.deepEqual(removed.map(item => item.id), ['cat', 'toy'])
  assert.deepEqual(voice.pushVoiceBubble(removed, 'calm').map(item => item.id), ['cat', 'toy', 'calm'])
  assert.deepEqual(full.map(item => item.id), ['cat', 'feed', 'toy'])
  assert.ok(Object.isFrozen(empty) && Object.isFrozen(full) && Object.isFrozen(removed))
  assert.throws(() => full.push(voice.getVoiceBubble('curious')), TypeError)
})

test('dismiss and advance require explicit calls and tolerate empty queues or unknown ids', () => {
  const full = queue('cat', 'feed', 'toy')
  assert.deepEqual(voice.dismissVoiceBubble(full, 'invalid'), full)
  assert.deepEqual(voice.advanceVoiceBubble(full).map(item => item.id), ['feed', 'toy'])
  const empty = voice.advanceVoiceBubble(voice.advanceVoiceBubble(voice.advanceVoiceBubble(full)))
  assert.deepEqual(empty, [])
  assert.deepEqual(voice.advanceVoiceBubble(empty), [])
  assert.deepEqual(voice.dismissVoiceBubble(empty, 'cat'), [])
  assert.deepEqual(voice.createVoiceBubbleQueue(), [])
})

test('canonical snapshots discard injected text/identity fields and retain fixed captions only', () => {
  const forged = [{ id: 'cat', text: 'private visitor text', identity: 'visitor' }, { id: 'unknown', text: 'arbitrary' }, { id: 'cat' }]
  const result = voice.pushVoiceBubble(forged, 'feed')
  assert.deepEqual(result, [voice.getVoiceBubble('cat'), voice.getVoiceBubble('feed')])
  assert.doesNotMatch(JSON.stringify(result), /private|identity|arbitrary/)
  assert.deepEqual(voice.advanceVoiceBubble(forged), [])
})

test('actual compiled inline UI renders fixed text, bounds forged state and emits only ids', async () => {
  const ui = component([{ id: 'cat', text: 'PRIVATE' }, { id: 'feed' }, { id: 'toy' }, { id: 'curious' }])
  assert.match(ui.text(), /创作猫语字幕/)
  assert.match(ui.text(), /不是语音识别/)
  assert.match(ui.text(), /不表示麦麦听见了你/)
  assert.doesNotMatch(ui.text(), /PRIVATE/)
  assert.equal(ui.all().filter(node => node.type === 'li').length, 3)
  assert.equal(ui.all().filter(node => node.props.role === 'status').length, 1)
  assert.equal(ui.section().props.tabindex, '-1')
  ui.buttons()[1].props.onClick()
  assert.deepEqual(ui.events, [['dismiss', 'feed']])
  assert.equal(ui.focus.length, 1)
  assert.equal(ui.props.state.length, 4, 'controlled props are not mutated')
  ui.buttons().at(-1).props.onClick()
  assert.deepEqual(ui.events.at(-1), ['advance'])
  ui.props.state = voice.createVoiceBubbleQueue()
  await vue.nextTick()
  assert.equal(ui.buttons().length, 0)
  assert.match(ui.text(), /暂时没有/)
  ui.app.unmount()
})

test('native keyboard defaults remain usable, room keyboard/pointer events are isolated, and IME blocks activation', async () => {
  const ui = component(queue('cat'))
  for (const key of ['w', 'ArrowLeft', 'Tab', 'Enter', ' ', 'Escape']) {
    const input = event(key)
    ui.section().props.onKeydown(input)
    assert.equal(input.stopped, true)
    assert.equal(input.prevented, false, `preserve native ${key}`)
  }
  for (const name of ['onKeyup', 'onKeypress', 'onPointerdown', 'onClick']) {
    const input = event('w')
    ui.section().props[name](input)
    assert.equal(input.stopped, true)
  }
  for (const extra of [{ isComposing: true }, { keyCode: 229 }]) {
    for (const key of ['Enter', ' ', 'Escape']) {
      const input = event(key, extra)
      ui.section().props.onKeydown(input)
      assert.equal(input.prevented, true)
    }
  }
  ui.section().props.onCompositionstart(event(''))
  await vue.nextTick()
  assert.ok(ui.buttons().every(button => button.props.disabled))
  for (const button of ui.buttons()) button.props.onClick()
  assert.deepEqual(ui.events, [])
  ui.section().props.onCompositionend(event(''))
  await vue.nextTick()
  ui.buttons()[0].props.onClick()
  assert.deepEqual(ui.events, [['dismiss', 'cat']])
  ui.app.unmount()
})

test('inline UI never opens dialogs, changes global state or starts network, storage, audio, recording or timers', () => {
  assert.doesNotMatch(source + modelSource, /v-html|localStorage|sessionStorage|fetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|speechSynthesis|SpeechRecognition|AudioContext|getUserMedia|MediaRecorder|setTimeout|setInterval|requestAnimationFrame|Date\.now|Math\.random/)
  assert.doesNotMatch(source, /Teleport|<dialog|showModal|document\.|window\.|autofocus/)
  assert.match(source, /min-height: 44px/)
  assert.match(source, /@media \(prefers-reduced-motion: reduce\)/)
  assert.match(source, /button:hover, button:focus-visible, button:active \{ transition: none; animation: none; transform: none;/)
  assert.match(source, /fill="currentColor"/)
  assert.doesNotMatch(source, /\p{Extended_Pictographic}/u)
})
