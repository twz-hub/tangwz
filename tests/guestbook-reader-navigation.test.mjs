import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const panelSource = readFileSync(new URL('../src/composables/useGuestbookReaderPanel.ts', import.meta.url), 'utf8')
const navigationSource = readFileSync(new URL('../src/composables/useGuestbookReaderNavigation.ts', import.meta.url), 'utf8')
const viewSource = readFileSync(new URL('../src/views/GuestbookView.vue', import.meta.url), 'utf8')
const threadSource = readFileSync(new URL('../src/components/guestbook/GuestbookThreadNode.vue', import.meta.url), 'utf8')

function compile(source) {
  return ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText
}
const panelCode = compile(panelSource)
const navigationCode = compile(navigationSource)
const flush = () => new Promise(resolve => setImmediate(resolve))
function deferred() {
  let resolve
  let reject
  const promise = new Promise((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}

function harness(code, exported, options, { hidden = false, reducedMotion = false } = {}) {
  const mounted = []
  const unmounted = []
  const scope = vue.effectScope()
  const document = Object.assign(new EventTarget(), { hidden, activeElement: null })
  const window = { matchMedia: () => ({ matches: reducedMotion }) }
  const module = { exports: {} }
  vm.runInNewContext(code, {
    module, exports: module.exports, document, window, Event,
    require(id) {
      assert.equal(id, 'vue')
      return {
        ...vue,
        onMounted: callback => mounted.push(callback),
        onBeforeUnmount: callback => unmounted.push(callback),
      }
    },
  })
  const state = scope.run(() => module.exports[exported](...options))
  mounted.forEach(callback => callback())
  return {
    state, document,
    unmount() {
      unmounted.forEach(callback => callback())
      scope.stop()
    },
  }
}

function focusTarget(document, events, { visible = true, connected = true, hidden = false } = {}) {
  return {
    isConnected: connected,
    closest: () => hidden ? { hidden: true } : null,
    getClientRects: () => visible ? [{}] : [],
    focus(options) {
      events.push(['focus', options])
      document.activeElement = this
    },
    scrollIntoView(options) {
      events.push(['scroll', options, document.activeElement === this])
    },
  }
}

function navigationFixture({ ids = [4, 8], enabled, prepare, resolve, context, reducedMotion = false } = {}) {
  const sourceIds = vue.ref(ids)
  const allowed = vue.ref(enabled ?? true)
  const revisionContext = vue.ref(context ?? 0)
  const events = []
  let target = null
  let instance
  const options = {
    ids: () => sourceIds.value,
    enabled: () => allowed.value,
    context: () => revisionContext.value,
    prepare: id => { prepare?.(id); if (!resolve) target = focusTarget(instance.document, events) },
    resolve: id => resolve ? resolve(id, events, instance.document) : target,
    label: id => `第 ${id} 楼`,
  }
  instance = harness(navigationCode, 'useGuestbookReaderNavigation', [options], { reducedMotion })
  return { ...instance, ids: sourceIds, allowed, revisionContext, events }
}

function panelFixture(load, { hidden = false } = {}) {
  const instance = harness(panelCode, 'useGuestbookReaderPanel', [load], { hidden })
  const events = []
  const trigger = {
    isConnected: true,
    focus(options) { events.push(options); instance.document.activeElement = this },
  }
  const child = {}
  const region = {
    isConnected: true,
    contains: element => element === child || element === region,
    focus(options) { events.push(['region-focus', options]); instance.document.activeElement = this },
  }
  instance.state.trigger.value = trigger
  instance.state.region.value = region
  return { ...instance, events, trigger, child }
}

test('reader options import only after explicit open and reuse loaded code', async () => {
  let calls = 0
  const loaded = { name: 'ReaderOptions' }
  const panel = panelFixture(async () => { calls++; return loaded })
  assert.equal(panel.state.open.value, false)
  assert.equal(panel.state.stage.value, 'idle')
  assert.equal(calls, 0)
  panel.state.toggle()
  await flush()
  assert.equal(calls, 1)
  assert.equal(panel.state.stage.value, 'ready')
  assert.equal(panel.state.component.value, loaded)
  panel.state.toggle()
  panel.state.toggle()
  await flush()
  assert.equal(calls, 1)
  assert.equal(panel.state.stage.value, 'ready')
  panel.unmount()
})

test('reader options expose an error and retry only after explicit request', async () => {
  let calls = 0
  const loaded = { name: 'RecoveredReaderOptions' }
  const panel = panelFixture(async () => {
    calls++
    if (calls === 1) throw new Error('chunk unavailable')
    return loaded
  })
  panel.state.toggle()
  await flush()
  assert.equal(panel.state.stage.value, 'error')
  assert.equal(panel.state.component.value, undefined)
  assert.equal(calls, 1)
  await panel.state.retry()
  assert.equal(panel.state.stage.value, 'ready')
  assert.equal(panel.state.component.value, loaded)
  assert.equal(calls, 2)
  panel.unmount()
})

test('keyboard retry keeps focus within the open panel while loading replaces its retry action', async () => {
  let calls = 0
  const panel = panelFixture(async () => {
    calls++
    if (calls === 1) throw new Error('chunk unavailable')
    return { name: 'RecoveredReaderOptions' }
  })
  panel.state.toggle()
  await flush()
  assert.equal(panel.state.stage.value, 'error')
  panel.document.activeElement = panel.child
  await panel.state.retry()
  assert.equal(panel.events.length, 1)
  assert.equal(panel.events[0][0], 'region-focus')
  assert.equal(panel.events[0][1].preventScroll, true)
  assert.equal(panel.document.activeElement, panel.state.region.value)
  assert.equal(panel.state.stage.value, 'ready')
  assert.equal(panel.state.component.value?.name, 'RecoveredReaderOptions')
  panel.unmount()
})

test('close during lazy import invalidates it and Escape restores focus to its trigger', async () => {
  const request = deferred()
  const panel = panelFixture(() => request.promise)
  panel.state.toggle()
  assert.equal(panel.state.stage.value, 'loading')
  let prevented = false
  let stopped = false
  panel.state.onKeydown({ key: 'Escape', isComposing: false, keyCode: 27, defaultPrevented: false,
    preventDefault() { prevented = true }, stopPropagation() { stopped = true } })
  await vue.nextTick()
  await flush()
  assert.equal(prevented, true)
  assert.equal(stopped, true)
  assert.equal(panel.state.open.value, false)
  assert.equal(panel.events.length, 1)
  assert.equal(panel.events[0].preventScroll, true)
  request.resolve({ name: 'StaleReaderOptions' })
  await flush()
  assert.equal(panel.state.component.value, undefined)
  assert.equal(panel.state.stage.value, 'idle')
  panel.state.toggle()
  assert.equal(panel.state.stage.value, 'loading')
  panel.unmount()
})

test('IME Escape is ignored and visibility cancels a pending import without restoring hidden focus', async () => {
  const request = deferred()
  const panel = panelFixture(() => request.promise)
  panel.state.toggle()
  let prevented = false
  panel.state.onKeydown({ key: 'Escape', isComposing: true, keyCode: 229, defaultPrevented: false,
    preventDefault() { prevented = true }, stopPropagation() {} })
  assert.equal(prevented, false)
  assert.equal(panel.state.open.value, true)
  panel.document.hidden = true
  panel.document.dispatchEvent(new Event('visibilitychange'))
  await vue.nextTick()
  assert.equal(panel.state.open.value, false)
  request.resolve({ name: 'HiddenReaderOptions' })
  await flush()
  assert.equal(panel.state.component.value, undefined)
  assert.deepEqual(panel.events, [])
  panel.unmount()
})

test('unmount cancels an outstanding reader import and clears any mounted code reference', async () => {
  const request = deferred()
  const panel = panelFixture(() => request.promise)
  panel.state.toggle()
  panel.unmount()
  request.resolve({ name: 'UnmountedReaderOptions' })
  await flush()
  assert.equal(panel.state.open.value, false)
  assert.equal(panel.state.component.value, undefined)
  assert.equal(panel.state.stage.value, 'loading')
})

test('root navigation sanitizes IDs and cycles through explicit display order', async () => {
  const nav = navigationFixture({ ids: [17, 4, 17, 0, -1, 2.5, 9] })
  assert.equal(nav.state.total.value, 3)
  assert.equal(await nav.state.step('next'), true)
  assert.equal(nav.state.activeId.value, 17)
  assert.equal(nav.state.position.value, 1)
  assert.equal(await nav.state.step('next'), true)
  assert.equal(nav.state.activeId.value, 4)
  assert.equal(nav.state.position.value, 2)
  assert.equal(await nav.state.step('prev'), true)
  assert.equal(nav.state.activeId.value, 17)
  assert.equal(await nav.state.step('prev'), true)
  assert.equal(nav.state.activeId.value, 9)
  assert.deepEqual(nav.events.filter(event => event[0] === 'scroll').map(event => event[2]), [true, true, true, true])
  nav.unmount()
})

test('navigation waits for expansion, focuses before scrolling, and honors reduced motion', async () => {
  let target = null
  const nav = navigationFixture({
    ids: [101], reducedMotion: true,
    prepare: () => { target = focusTarget(nav.document, nav.events) },
    resolve: () => target,
  })
  assert.equal(await nav.state.goTo(101), true)
  assert.equal(nav.state.message.value, '已定位第 101 楼（1/1）。')
  assert.deepEqual(nav.events.map(event => event[0]), ['focus', 'scroll'])
  assert.equal(nav.events[1][1].behavior, 'auto')
  assert.equal(nav.events[1][1].block, 'nearest')
  assert.equal(nav.events[1][2], true)
  nav.unmount()
})

test('unavailable navigation does not focus a hidden destination or report success', async () => {
  let target
  const nav = navigationFixture({
    ids: [7],
    prepare: () => { target = focusTarget(nav.document, nav.events, { visible: false, hidden: true }) },
    resolve: () => target,
  })
  assert.equal(await nav.state.goTo(7), false)
  assert.equal(nav.state.activeId.value, null)
  assert.match(nav.state.message.value, /筛选条件未改变/)
  assert.deepEqual(nav.events, [])
  nav.unmount()
})

test('filter, sort, result and mode changes invalidate pending navigation', async () => {
  for (const mutate of [
    nav => { nav.revisionContext.value++ },
    nav => { nav.ids.value = [8, 4] },
    nav => { nav.allowed.value = false },
  ]) {
    const nav = navigationFixture({ ids: [4, 8] })
    nav.state.goTo(4)
    mutate(nav)
    await vue.nextTick()
    assert.equal(nav.state.pending.value, false)
    assert.equal(nav.state.activeId.value, null)
    assert.equal(nav.state.message.value, '')
    assert.deepEqual(nav.events, [])
    nav.unmount()
  }
})

test('disabled and hidden destinations cannot retain navigation state', async () => {
  const nav = navigationFixture({ ids: [3], enabled: false })
  assert.equal(await nav.state.step('next'), false)
  assert.equal(nav.state.pending.value, false)
  assert.match(nav.state.message.value, /筛选条件未改变/)
  nav.allowed.value = true
  await vue.nextTick()
  assert.equal(await nav.state.goTo(3), true)
  nav.document.hidden = true
  nav.document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(nav.state.activeId.value, null)
  assert.equal(nav.state.message.value, '')
  nav.unmount()
})

test('lazy reader controls emit updates without adding Vue model runtime or mutating parent props', () => {
  const source = readFileSync(new URL('../src/components/guestbook/GuestbookReaderOptions.vue', import.meta.url), 'utf8')
  const script = compileScript(parse(source).descriptor, { id: 'reader-options-test' }).content
  assert.doesNotMatch(script, /\buseModel\s+as\b|\b_useModel\s*\(/)
  const module = { exports: {} }
  vm.runInNewContext(compile(script), {
    module, exports: module.exports,
    require(id) {
      if (id === 'vue') return { ...vue, useId: () => 'reader-options-test' }
      assert.equal(id, '@/components/DatePicker.vue')
      return { default: {} }
    },
  })
  const values = {
    dateFrom: ['', '2026-12-01'], dateTo: ['', '2026-12-18'],
    searchScope: ['all', 'author'], replyFacet: ['all', 'replied'],
    filterMode: ['all', 'sticker'], onlyFeatured: [false, true],
    sortOrder: ['newest', 'oldest'],
  }
  const props = vue.reactive(Object.fromEntries(Object.entries(values).map(([key, [value]]) => [key, value])))
  const emitted = []
  const state = module.exports.default.setup(props, { expose() {}, emit: (...args) => emitted.push(args) })
  for (const [key, [initial, next]] of Object.entries(values)) {
    assert.equal(state[key].value, initial)
    state[key].value = next
    assert.equal(props[key], initial, `${key} must remain parent-controlled`)
    assert.equal(emitted.at(-1)[0], `update:${key}`)
    assert.equal(emitted.at(-1)[1], next)
    props[key] = next
    assert.equal(state[key].value, next)
  }
})

test('public Guestbook and thread components wire explicit panels and focus-safe visible targets', () => {
  assert.match(viewSource, /useGuestbookReaderPanel\(\(\) => import\('@\/components\/guestbook\/GuestbookReaderOptions\.vue'\)/)
  assert.match(viewSource, /:hidden="!readerOptionsOpen"/)
  assert.match(viewSource, /role="region"\s+tabindex="-1"/)
  assert.match(viewSource, /@keydown="onReaderOptionsKeydown"/)
  assert.match(viewSource, /ids: \(\) => \[\.\.\.pinnedMessages\.value, \.\.\.unpinnedMessages\.value\]/)
  assert.match(viewSource, /wallTab\.value === 'all'/)
  assert.equal((viewSource.match(/:data-message-id="message\.id"\s+tabindex="-1"/g) ?? []).length, 2)
  assert.doesNotMatch(viewSource, /GuestbookModerationPanel|留言审核工作台|管理令牌/)

  assert.match(threadSource, /useGuestbookReaderNavigation/)
  assert.match(threadSource, /prepare: \(id\) => \{\s*if \(!isThreadExpanded\.value\) emit\('toggle-expand', true\)\s*isThreadExpanded\.value = true/)
  assert.match(threadSource, /resolve: \(id\) => threadRegion\.value\?\.querySelector/)
  assert.match(threadSource, /:hidden="!threadOptionsOpen"/)
  assert.match(threadSource, /@keydown="onThreadOptionsKeydown"/)
  assert.match(navigationSource, /target\.focus\(\{ preventScroll: true \}\)/)
  assert.match(threadSource, /class="gb-reply-item"\s+tabindex="-1"/)
  assert.match(threadSource, /\.gb-reply-item:focus\s*\{\s*outline:/)
  assert.match(threadSource, /@media\s*\(forced-colors:\s*active\)\s*\{\s*\.gb-reply-item:focus\s*\{\s*outline-color:\s*Highlight/)
  assert.match(viewSource, /\.message\[tabindex="-1"\]:focus\s*,\s*\.guestbook-page \.reader-options-region:focus\s*\{\s*outline:/)
  assert.match(viewSource, /@media\s*\(forced-colors:\s*active\)\s*\{[^}]*\.message\[tabindex="-1"\]:focus\s*,\s*\.guestbook-page \.reader-options-region:focus\s*\{\s*outline-color:\s*Highlight/)
  assert.match(threadSource, /await writeCopyText\(text/)
  assert.match(threadSource, /watch\(\s*\(\) => props\.rootMessage\.id/)
  assert.match(threadSource, /onVisibilityChange/)
  assert.match(threadSource, /const isThreadExpanded = ref\(props\.expanded\)/)
  assert.match(threadSource, /props\.expanded, \(expanded\) => \{\s*isThreadExpanded\.value = expanded/)
  assert.match(threadSource, /@click="toggleMainThreadExpansion"/)
})
