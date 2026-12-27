import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as authStorage from '../src/lib/couple-auth-storage.ts'

const scripts = new Map(['NestReadingSettings', 'NestJournal'].map(name => {
  const { descriptor } = parse(readFileSync(new URL(`../src/components/${name}.vue`, import.meta.url), 'utf8'))
  const content = compileScript(descriptor, { id: `overlay-${name}` }).content
  return [name, ts.transpileModule(content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText]
}))

function component(t, name, initialProps = {}, onEmit, storageWritable = true) {
  const module = { exports: {} }
  const events = []
  const storageWrites = []
  const preferences = vue.ref({ fontSize: 'standard', lineHeight: 'comfortable', paper: 'light' })
  const props = vue.reactive(initialProps)
  const imports = {
    vue: { ...vue, useId: () => 'reading-settings', onMounted() {}, onBeforeUnmount() {}, onUnmounted() {} },
    'vue-router': { onBeforeRouteLeave() {} },
    '@/composables/useNestReadingPreferences': { useNestReadingPreferences: () => preferences },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref({}) },
    '@/nest/bookshelf-catalog': {},
    '@/lib/api': {},
    '@/lib/nest-journal': {},
    '@/lib/nest-journal-index': {},
    '@/lib/couple-auth-storage': authStorage,
    '@/utils': {
      safeStorage: { get: () => null, set: (...values) => { storageWrites.push(values); return storageWritable }, remove() {} },
    },
  }
  vm.runInNewContext(scripts.get(name), {
    module, exports: module.exports,
    require(id) {
      if (id.endsWith('.vue')) return {}
      assert.ok(id in imports, `Unexpected dependency: ${id}`)
      return imports[id]
    },
    window: { innerHeight: 812 }, document: {},
    setTimeout: () => 1, clearTimeout() {}, console,
  })
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  const state = scope.run(() => module.exports.default.setup(props, {
    expose() {}, emit: (...values) => { events.push(values); onEmit?.(...values) },
  }))
  return { state, props, events, storageWrites }
}

function escape() {
  return { key: 'Escape', isComposing: false, keyCode: 27, prevented: false, stopped: false,
    preventDefault() { this.prevented = true }, stopPropagation() { this.stopped = true } }
}

test('Escape closes reading settings, then bubbles from its trigger to close the book', async t => {
  const journal = component(t, 'NestJournal')
  journal.state.settingsOpen.value = true
  let focused = 0
  const settings = component(t, 'NestReadingSettings', { open: true }, (event, value) => {
    if (event === 'update:open') {
      settings.props.open = value
      journal.state.settingsOpen.value = value
    }
  })
  settings.state.trigger.value = { focus() { focused++ } }
  const first = escape()
  settings.state.keydown(first)
  if (!first.stopped) journal.state.keydown(first)
  await vue.nextTick()
  assert.equal(settings.props.open, false)
  assert.equal(first.stopped, true)
  assert.equal(focused, 1, 'Closing settings restores focus to its trigger')
  assert.deepEqual(journal.events, [])

  const second = escape()
  settings.state.keydown(second)
  assert.equal(second.stopped, false, 'Closed settings must let Escape reach the enclosing book')
  if (!second.stopped) journal.state.keydown(second)
  assert.deepEqual(journal.events, [['close']])
})

test('Escape dismisses the private-book chooser and restores its trigger before closing the book', async t => {
  const { state, events } = component(t, 'NestJournal')
  let focused = 0
  state.shell.value = { querySelector: selector => selector === '.change-book' ? { focus() { focused++ } } : null }
  state.chooserOpen.value = true
  await vue.nextTick()
  state.keydown(escape())
  await vue.nextTick()
  assert.equal(state.chooserOpen.value, false)
  assert.equal(focused, 1)
  assert.deepEqual(events, [], 'Dismissing the chooser must not close the private book')
  state.keydown(escape())
  assert.deepEqual(events, [['close']])
})

test('dismissing the chooser preserves the draft and the next Escape retains failed-storage protection', async t => {
  const { state, events, storageWrites } = component(t, 'NestJournal', {}, undefined, false)
  state.author.value = 'tangwz'
  state.editing.value = true
  state.form.value.title = '未保存的书页'
  state.chooserOpen.value = true
  await vue.nextTick()
  state.keydown(escape())
  await vue.nextTick()
  assert.equal(state.chooserOpen.value, false)
  assert.equal(storageWrites.length, 0, 'Closing only the chooser must not attempt to leave the editor')
  assert.equal(state.forceClose.value, false)
  assert.deepEqual(events, [])
  state.keydown(escape())
  assert.equal(storageWrites.length, 1)
  assert.equal(state.forceClose.value, true, 'A failed draft save must still prevent closing the book')
  assert.deepEqual(events, [])
})

test('opening reading settings replaces the chooser without immediately closing both panels', async t => {
  const { state, events } = component(t, 'NestJournal')
  state.chooserOpen.value = true
  await vue.nextTick()
  state.settingsOpen.value = true
  await vue.nextTick()
  assert.equal(state.chooserOpen.value, false)
  assert.equal(state.settingsOpen.value, true, 'Closing the replaced chooser must leave newly opened settings visible')

  state.chooserOpen.value = true
  await vue.nextTick()
  assert.equal(state.chooserOpen.value, true)
  assert.equal(state.settingsOpen.value, false)
  assert.deepEqual(events, [])
})
