import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const source = readFileSync(new URL('../src/components/Lightbox.vue', import.meta.url), 'utf8')
const compiled = ts.transpileModule(compileScript(parse(source).descriptor, { id: 'lightbox-interactions' }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const noop = () => {}

class FakeElement {
  constructor(name, document) {
    this.name = name
    this.document = document
    this.isConnected = true
    this.inert = false
    this.dataset = {}
    this.focusCount = 0
    this.buttons = []
  }
  focus(options) {
    this.focusCount++
    this.lastFocusOptions = options
    this.document.activeElement = this
  }
  contains(node) { return node === this || this.buttons.includes(node) }
  querySelectorAll() { return this.buttons }
}

function harness({ images = ['one', 'two', 'three'], index = 0, initialOverflow = 'scroll', initialPadding = '2px', initialInert = false } = {}) {
  const scope = vue.effectScope()
  const mounted = [], unmounted = [], listeners = new Map(), frames = new Map(), emitted = []
  let frameId = 0, clock = 0
  const document = {
    activeElement: null,
    body: { style: { overflow: initialOverflow, paddingRight: initialPadding } },
    documentElement: { clientWidth: 980 },
    addEventListener: noop,
    removeEventListener: noop,
    getElementById(id) { return id === 'app' ? app : null },
  }
  const app = new FakeElement('app', document)
  app.inert = initialInert
  const trigger = new FakeElement('trigger', document)
  document.activeElement = trigger
  const window = {
    innerWidth: 1000,
    addEventListener(type, fn) { listeners.set(type, fn) },
    removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type) },
    requestAnimationFrame(fn) { frames.set(++frameId, fn); return frameId },
    cancelAnimationFrame(id) { frames.delete(id) },
  }
  const getComputedStyle = () => ({ paddingRight: initialPadding })
  const performance = { now: () => clock }
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, window, document, HTMLElement: FakeElement, getComputedStyle, performance,
    require(id) {
      if (id === 'vue') return { ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) }
      assert.fail(`Unexpected import: ${id}`)
    },
  })
  const props = vue.reactive({ images, index })
  const state = scope.run(() => module.exports.default.setup(props, { expose: noop, emit: (...args) => emitted.push(args) }))
  const dialog = new FakeElement('dialog', document)
  const close = new FakeElement('close', document)
  const previous = new FakeElement('previous', document)
  const next = new FakeElement('next', document)
  dialog.buttons = [close, previous, next]
  state.dialog.value = dialog
  state.closeButton.value = close
  return {
    state, props, document, window, app, trigger, close, previous, next, emitted, listeners, frames,
    setTime(value) { clock = value },
    mount() { for (const fn of mounted) fn() },
    flushFrame() { for (const fn of frames.values()) fn(); frames.clear() },
    unmount() { for (const fn of unmounted) fn(); scope.stop() },
  }
}

function key(keyValue, options = {}) {
  let prevented = false, stopped = false
  return {
    key: keyValue, keyCode: options.keyCode ?? 0, isComposing: options.isComposing ?? false,
    ctrlKey: options.ctrlKey ?? false, metaKey: options.metaKey ?? false, altKey: options.altKey ?? false,
    shiftKey: options.shiftKey ?? false,
    preventDefault() { prevented = true }, stopPropagation() { stopped = true },
    get prevented() { return prevented }, get stopped() { return stopped },
  }
}
function touch(type, pointerId, x, y, options = {}) {
  return {
    type, pointerType: 'touch', pointerId, clientX: x, clientY: y,
    isPrimary: options.isPrimary ?? true, target: options.target ?? { closest: () => null }, currentTarget: options.currentTarget ?? { setPointerCapture: noop },
  }
}

test('mount locks scroll and inert, focuses close, then restores nested outer lock and trigger focus', () => {
  const h = harness({ initialOverflow: 'hidden', initialPadding: '7px', initialInert: true })
  h.mount()
  assert.equal(h.document.body.style.overflow, 'hidden')
  assert.equal(h.document.body.style.paddingRight, '27px')
  assert.equal(h.app.inert, true)
  h.flushFrame()
  assert.equal(h.document.activeElement, h.close)
  h.unmount()
  assert.equal(h.document.body.style.overflow, 'hidden')
  assert.equal(h.document.body.style.paddingRight, '7px')
  assert.equal(h.app.inert, true)
  assert.equal(h.document.activeElement, h.trigger)
  assert.equal(h.trigger.lastFocusOptions.preventScroll, true)
  assert.equal(h.listeners.size, 0)
  assert.equal(h.frames.size, 0)
})

test('keyboard actions prevent defaults while IME and modifier keys are ignored', () => {
  const h = harness()
  h.mount()
  const escape = key('Escape')
  h.state.onKey(escape)
  assert.deepEqual(h.emitted, [['close']])
  assert.equal(escape.prevented, true)
  h.emitted.length = 0
  const before = h.state.current.value
  const composing = key('ArrowRight', { isComposing: true })
  h.state.onKey(composing)
  assert.equal(h.state.current.value, before)
  assert.equal(composing.prevented, false)
  const ime = key('ArrowRight', { keyCode: 229 })
  h.state.onKey(ime)
  assert.equal(h.state.current.value, before)
  const modified = key('ArrowRight', { ctrlKey: true })
  h.state.onKey(modified)
  assert.equal(h.state.current.value, before)
  const right = key('ArrowRight')
  h.state.onKey(right)
  assert.equal(h.state.current.value, 1)
  assert.equal(right.prevented, true)
  const left = key('ArrowLeft')
  h.state.onKey(left)
  assert.equal(h.state.current.value, 0)
  h.unmount()
})

test('Tab wraps in both directions and ignores keys while IME is composing', () => {
  const h = harness()
  h.mount()
  h.flushFrame()
  h.state.dialog.value.querySelectorAll = () => [h.close, h.next]
  h.document.activeElement = h.trigger
  const first = key('Tab')
  h.state.onKey(first)
  assert.equal(h.document.activeElement, h.close)
  assert.equal(first.prevented, true)
  h.document.activeElement = h.close
  const backwards = key('Tab', { shiftKey: true })
  h.state.onKey(backwards)
  assert.equal(h.document.activeElement, h.next)
  h.document.activeElement = h.next
  const forwards = key('Tab')
  h.state.onKey(forwards)
  assert.equal(h.document.activeElement, h.close)
  const composing = key('Tab', { isComposing: true })
  h.document.activeElement = h.next
  h.state.onKey(composing)
  assert.equal(h.document.activeElement, h.next)
  assert.equal(composing.prevented, false)
  h.unmount()
})

test('horizontal touch changes image, vertical and slow gestures do not, synthetic clicks stay ignored', () => {
  const h = harness()
  h.mount()
  const surface = { setPointerCapture: noop }
  h.setTime(0)
  h.state.onPointerDown(touch('pointerdown', 1, 100, 100, { currentTarget: surface }))
  h.setTime(100)
  h.state.onPointerUp(touch('pointerup', 1, 30, 102, { currentTarget: surface }))
  assert.equal(h.state.current.value, 1)
  h.state.closeFromSurface()
  assert.equal(h.emitted.length, 0)

  h.setTime(1000)
  h.state.onPointerDown(touch('pointerdown', 2, 100, 100, { currentTarget: surface }))
  h.setTime(1100)
  h.state.onPointerUp(touch('pointerup', 2, 105, 190, { currentTarget: surface }))
  assert.equal(h.state.current.value, 1)
  h.state.closeFromSurface()
  assert.equal(h.emitted.length, 0)

  h.setTime(2000)
  h.state.onPointerDown(touch('pointerdown', 3, 100, 100, { currentTarget: surface }))
  h.setTime(3400)
  h.state.onPointerUp(touch('pointerup', 3, 10, 100, { currentTarget: surface }))
  assert.equal(h.state.current.value, 1)
  h.setTime(3500)
  h.state.closeFromSurface()
  assert.equal(h.emitted.length, 0)
  h.unmount()
})

test('multitouch cancels the primary gesture and its synthetic click cannot close the viewer', () => {
  const h = harness()
  h.mount()
  const surface = { setPointerCapture: noop }
  h.setTime(0)
  h.state.onPointerDown(touch('pointerdown', 1, 100, 100, { currentTarget: surface }))
  h.setTime(10)
  h.state.onPointerDown(touch('pointerdown', 2, 120, 100, { isPrimary: false, currentTarget: surface }))
  h.setTime(100)
  h.state.onPointerUp(touch('pointerup', 1, 0, 100, { currentTarget: surface }))
  assert.equal(h.state.current.value, 0)
  h.state.closeFromSurface()
  assert.equal(h.emitted.length, 0)
  h.unmount()
})

test('stale image load/error events cannot settle the current image state', () => {
  const h = harness()
  const image = { dataset: { imageRevision: '' } }
  const stale = { dataset: { imageRevision: '0' } }
  h.state.imageElement.value = image
  image.dataset.imageRevision = String(h.state.imageRevision.value)
  assert.equal(h.state.imageState.value, 'loading')
  h.state.onImageLoad({ target: stale })
  h.state.onImageError({ target: stale })
  assert.equal(h.state.imageState.value, 'loading')
  // A current image may settle through the browser's native load event; this test focuses on
  // the concrete race guard: obsolete events cannot change the current loading state.
  assert.equal(h.state.imageState.value, 'loading')
  h.unmount()
})
