import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as slideshow from '../src/lib/yearbook-slideshow.ts'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const transpile = (source) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

function mount(path, props) {
  const document = new EventTarget()
  const window = new EventTarget()
  window.matchMedia = () => ({ matches: true })
  class Element {
    constructor(tag) { this.tag = tag; this.props = {}; this.parent = null; this.children = [] }
    get ownerDocument() { return document }
    get isConnected() { return this === document.body || Boolean(this.parent?.isConnected) }
    get tabIndex() { return Number(this.props.tabindex ?? (this.tag === 'button' ? 0 : -1)) }
    focus() { document.activeElement = this }
    contains(node) { return this === node || this.children.some(child => child.contains(node)) }
    querySelectorAll(selector) {
      assert.equal(selector, 'button:not(:disabled)')
      return this.children.flatMap(child => [
        ...(child.tag === 'button' && !child.props.disabled ? [child] : []),
        ...child.querySelectorAll(selector),
      ])
    }
    getClientRects() { return [{}] }
  }
  document.body = new Element('body')
  const remove = (node) => {
    if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
    if (node.contains(document.activeElement)) document.activeElement = document.body
    node.parent = null
  }
  const renderer = vue.createRenderer({
    createElement: tag => vue.markRaw(new Element(tag)),
    createText: () => new Element('#text'), createComment: () => new Element('#comment'),
    setText() {}, setElementText() {},
    parentNode: node => node.parent,
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    insert(node, parent, anchor) {
      if (node.parent) remove(node)
      node.parent = parent
      parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, node)
    },
    remove,
    patchProp(node, key, _old, value) { node.props[key] = value },
  })
  const modules = { vue, '@/lib/yearbook-slideshow': slideshow }
  const evaluate = (source) => {
    const exports = {}
    vm.runInNewContext(transpile(source), {
      exports, window, document, HTMLElement: Element, HTMLButtonElement: Element,
      require(id) { assert.ok(Object.hasOwn(modules, id), `Unexpected import ${id}`); return modules[id] },
    })
    return exports
  }
  const focusPath = 'src/composables/useButtonDialogFocus.ts'
  modules['@/composables/useButtonDialogFocus'] = evaluate(read(focusPath))
  const descriptor = parse(read(path)).descriptor
  const Dialog = evaluate(compileScript(descriptor, { id: 'playback-dialog', inlineTemplate: true }).content).default
  const open = vue.ref(false)
  let trigger
  const app = renderer.createApp({ setup: () => () => vue.h('div', [
    vue.h('button', { onClick: event => { trigger = event?.currentTarget; open.value = true } }, 'Open'),
    open.value ? vue.h(Dialog, { ...props, opener: trigger, onClose: () => { open.value = false } }) : null,
    vue.h('button', {}, 'After'),
  ]) })
  app.mount(document.body)
  const container = document.body.children[0]
  const opener = container.children[0]
  const press = (key, target, init = {}) => {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key, ...init })
    Object.defineProperty(event, 'target', { value: target })
    document.dispatchEvent(event)
    window.dispatchEvent(event)
    return event.defaultPrevented
  }
  return { document, container, opener, press, dispose: () => app.unmount() }
}

const photos = [{ id: 'one', title: 'Spring', date: '2026-04-04', images: [] }]
const slides = [1, 2].map(id => ({ id: String(id), placeName: `Stop ${id}`, city: 'Test city', stationIndex: id, visitedOn: '2026-04-04' }))

for (const [label, path, props] of [
  ['Yearbook slideshow', 'src/components/YearbookSlideshow.vue', { entries: photos }],
  ['Travel story', 'src/components/travel/TravelStoryPlayer.vue', { slides }],
]) {
  test(`${label} locks keyboard focus while open and restores its opener after Escape`, async t => {
    const { document, container, opener, press, dispose } = mount(path, props)
    t.after(dispose)
    opener.focus()
    opener.props.onClick()
    await vue.nextTick()
    const dialog = container.children.find(child => child.props.role === 'dialog')
    assert.ok(dialog)
    const buttons = dialog.querySelectorAll('button:not(:disabled)')
    assert.ok(buttons.length > 1)
    assert.ok(document.activeElement === dialog, 'move focus out of the background on mount')
    assert.equal(Number(dialog.props.tabindex), -1)
    assert.equal(press('Tab', dialog, { shiftKey: true }), true)
    assert.ok(document.activeElement === buttons.at(-1), 'Shift+Tab from the dialog focuses the last button')
    assert.equal(press('Tab', buttons.at(-1)), true)
    assert.ok(document.activeElement === buttons[0], 'Tab from the last button wraps to the first')
    assert.equal(press(' ', buttons[0]), false, 'Space must activate the focused button, not the global playback shortcut')
    assert.equal(press('Escape', buttons[0], { isComposing: true }), false)
    await vue.nextTick()
    assert.ok(dialog.isConnected, 'IME cancellation must not close the overlay')
    assert.equal(press('Escape', buttons[0]), true)
    await vue.nextTick()
    assert.equal(dialog.isConnected, false)
    assert.ok(document.activeElement === opener, 'restore focus to the opener')
    assert.equal(press('Escape', opener), false, 'unmount removes shortcuts')
    assert.equal(press('Tab', opener), false, 'unmount removes the Tab trap')
  })

  test(`${label} preserves the original trigger through delayed mount and rapid reopen`, async () => {
    const { document, container, opener, press, dispose } = mount(path, props)
    const after = container.children.at(-1)
    opener.props.onClick({ currentTarget: opener })
    after.focus()
    await vue.nextTick()
    assert.equal(document.activeElement.props.role, 'dialog')
    assert.equal(press('Escape', document.activeElement), true)
    await vue.nextTick()
    assert.ok(document.activeElement === opener, 'restore the clicked button, not focus at lazy mount')
    opener.props.onClick({ currentTarget: opener })
    await vue.nextTick()
    assert.equal(press('Escape', document.activeElement), true)
    after.focus()
    await vue.nextTick()
    assert.ok(document.activeElement === after, 'do not steal focus from a newer target')
    opener.props.onClick({ currentTarget: opener })
    await vue.nextTick()
    dispose()
    assert.equal(press('Tab', document.body), false)
    assert.equal(press('Escape', document.body), false)
  })
}
