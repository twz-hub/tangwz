import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as yearbook from '../src/lib/yearbook.ts'

const source = readFileSync(new URL('../src/views/YearbookView.vue', import.meta.url), 'utf8')
const transpile = text => ts.transpileModule(text, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const componentCode = transpile(compileScript(parse(source).descriptor, { id: 'yearbook-share-lifecycle' }).content
  .replace('import.meta.env.VITE_API_BASE', 'undefined'))
const feedbackCode = transpile(readFileSync(new URL('../src/composables/useCopyActionFeedback.ts', import.meta.url), 'utf8'))
const address = 'https://example.test/memories'
const noop = () => {}

function deferred() {
  let resolve, reject
  const promise = new Promise((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}

// Run the actual compiled view and shared Clipboard revision guard together.
function fixture(t, options = {}) {
  const scope = vue.effectScope(), unmounts = [], timers = new Map(), storage = new Map()
  const shares = [], writes = []
  let timerId = 0, closed = false
  const navigator = {}
  if (options.share) navigator.share = payload => { shares.push(payload); return options.share(payload) }
  if (options.clipboard) navigator.clipboard = { writeText: text => { writes.push(text); return options.clipboard(text) } }
  const lifecycleVue = {
    ...vue, useId: () => 'yearbook-share-test', onMounted: noop,
    onBeforeUnmount: callback => unmounts.push(callback),
  }
  const feedbackModule = { exports: {} }
  const context = {
    navigator, Error, Date, URL, URLSearchParams, AbortController, TextEncoder,
    window: { location: { href: address } },
    document: { querySelector: () => null },
    setTimeout(callback, delay) { timers.set(++timerId, { callback, delay }); return timerId },
    clearTimeout(id) { timers.delete(id) },
  }
  vm.runInNewContext(feedbackCode, {
    ...context, module: feedbackModule, exports: feedbackModule.exports,
    require(id) { assert.equal(id, 'vue'); return lifecycleVue },
  })
  const imports = {
    vue: lifecycleVue,
    'vue-router': { useRoute: () => ({ query: {} }) },
    '@/composables/useCopyActionFeedback': feedbackModule.exports,
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null) },
    '@/lib/api': { coupleCheckAuth: async () => 'tangwz' },
    '@/lib/nest-journal': {},
    '@/lib/yearbook': yearbook,
    '@/utils': {
      safeStorage: { get: key => storage.get(key), set: (key, value) => storage.set(key, value), remove: key => storage.delete(key) },
      HttpError: class HttpError extends Error {},
    },
    '@/utils/yearbookExport': { POSTER_THEMES: { midnight: { key: 'midnight' } } },
  }
  const module = { exports: {} }
  vm.runInNewContext(componentCode, {
    ...context, module, exports: module.exports,
    require(id) {
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), `Unexpected dependency: ${id}`)
      return imports[id]
    },
  })
  const state = scope.run(() => module.exports.default.setup({}, { expose: noop }))
  function close() {
    if (closed) return
    closed = true
    unmounts.forEach(callback => callback())
    scope.stop()
  }
  t.after(close)
  return { state, shares, writes, timers, storage, navigator, close }
}

async function preview(state, title = 'First private album', id = 1) {
  state.title.value = title
  await vue.nextTick()
  state.bookStates.value.diary.entries = [{
    id, book: 'diary', title: `Private memory ${id}`, entry_date: '2026-11-18',
    author: 'tangwz', excerpt: 'Private excerpt', photo_count: 0,
  }]
  // Use a public-moment candidate to generate the normal preview without a detail GET.
  state.moments.value = [{ id, author: 'tangwz', content: `Private preview ${id}`, images: [], created_at: new Date(2026, 10, 18).getTime() }]
  state.selection.value = new Set([`moment:${id}`])
  await state.generatePreview()
  assert.equal(state.previewRecords.value.length, 1)
}

async function unlocked(t, options) {
  const result = fixture(t, options)
  await result.state.login('synthetic-token')
  result.state.year.value = 2026
  await vue.nextTick()
  await preview(result.state)
  result.state.notice.value = ''
  return result
}

function assertIdle(state) {
  assert.equal(state.copyActionState.value, 'idle')
  assert.equal(state.copyActionMessage.value, '')
  assert.equal(state.copyActionText.value, '')
}

const denied = () => new Error('Synthetic native share failure')

test('current system share announces only after resolution and keeps the existing summary payload', async t => {
  const native = deferred()
  const { state, shares, writes, timers } = await unlocked(t, { share: () => native.promise, clipboard: async () => {} })
  const sharing = state.share()
  assert.equal(state.notice.value, '')
  assert.equal(shares.length, 1)
  assert.equal(shares[0].title, 'First private album')
  assert.equal(shares[0].text, 'First private album · 收录 1 段回忆（Tangwz & Lixq）')
  assert.equal(shares[0].url, address)
  native.resolve()
  await sharing
  assert.equal(state.notice.value, '已调用系统分享')
  assert.deepEqual(writes, [])
  assertIdle(state)
  assert.equal(timers.size, 0)
})

for (const mode of ['unavailable', 'denied', 'clipboard-denied']) {
  test(`${mode} native/clipboard path preserves the exact current manual or copied fallback`, async t => {
    const options = mode === 'unavailable' ? {} : { share: async () => { throw denied() } }
    options.clipboard = mode === 'clipboard-denied'
      ? async () => { throw new Error('Synthetic Clipboard rejection') }
      : async () => {}
    const { state, shares, writes } = await unlocked(t, options)
    await state.share()
    const expected = `First private album · 收录 1 段回忆（Tangwz & Lixq）\n${address}`
    assert.deepEqual(writes, [expected])
    assert.equal(shares.length, mode === 'unavailable' ? 0 : 1)
    assert.equal(state.copyActionState.value, mode === 'clipboard-denied' ? 'manual' : 'copied')
    assert.equal(state.copyActionText.value, mode === 'clipboard-denied' ? expected : '')
  })
}

test('unavailable Clipboard retains exact share text, while user cancellation never copies', async t => {
  const manual = await unlocked(t)
  await manual.state.share()
  assert.equal(manual.state.copyActionState.value, 'manual')
  assert.equal(manual.state.copyActionText.value, `First private album · 收录 1 段回忆（Tangwz & Lixq）\n${address}`)
  const cancelled = await unlocked(t, { share: async () => { throw Object.assign(new Error('Cancelled'), { name: 'AbortError' }) }, clipboard: async () => {} })
  await cancelled.state.share()
  assert.deepEqual(cancelled.writes, [])
  assertIdle(cancelled.state)
  assert.equal(cancelled.state.notice.value, '')
})

for (const outcome of ['success', 'failure']) {
  for (const boundary of ['lock', 're-unlock', 'clear-preview', 'new-preview', 'title', 'year', 'unmount']) {
    test(`late native ${outcome} after ${boundary} cannot restore old feedback or start Clipboard fallback`, async t => {
      const native = deferred()
      const result = await unlocked(t, { share: () => native.promise, clipboard: async () => {} })
      const { state, writes, timers, close } = result
      const sharing = state.share()
      // Queue the native continuation first; a title/year change must invalidate synchronously.
      const queuedFirst = boundary === 'title' || boundary === 'year'
      if (queuedFirst) {
        if (outcome === 'success') native.resolve()
        else native.reject(denied())
      }
      if (boundary === 'lock') state.lock()
      if (boundary === 're-unlock') { state.lock(); await state.login('new-synthetic-token'); await preview(state, 'New session album', 2) }
      if (boundary === 'clear-preview') state.clearPreview()
      if (boundary === 'new-preview') await state.generatePreview()
      if (boundary === 'title') state.title.value = 'Changed album title'
      if (boundary === 'year') state.year.value = 2025
      if (queuedFirst) {
        assert.equal(state.previewRecords.value.length, 0, 'synchronous invalidation before microtasks')
        assert.equal(state.previewHtml.value, '')
      }
      if (boundary === 'new-preview') {
        assert.equal(state.previewRecords.value.length, 1)
        assert.equal(state.title.value, 'First private album')
        assert.ok(state.selection.value.has('moment:1'))
      }
      if (boundary === 'unmount') close()
      state.notice.value = 'New context notice'
      if (!queuedFirst) {
        if (outcome === 'success') native.resolve()
        else native.reject(denied())
      }
      await sharing
      await vue.nextTick()
      assert.deepEqual(writes, [])
      assertIdle(state)
      assert.notEqual(state.notice.value, '已调用系统分享')
      assert.equal(timers.size, 0)
    })
  }
}

for (const outcome of ['success', 'failure']) {
  test(`new report copy takes precedence over an older native ${outcome}`, async t => {
    const native = deferred()
    const { state, writes } = await unlocked(t, { share: () => native.promise })
    const sharing = state.share()
    await state.copyReportSummary()
    const report = state.copyActionText.value
    assert.equal(state.copyActionState.value, 'manual')
    assert.match(report, /年度报告/)
    if (outcome === 'success') native.resolve()
    else native.reject(denied())
    await sharing
    assert.equal(state.copyActionState.value, 'manual')
    assert.equal(state.copyActionText.value, report)
    assert.notEqual(state.notice.value, '已调用系统分享')
    assert.deepEqual(writes, [])
  })

  test(`newer native request wins over older native ${outcome}`, async t => {
    const older = deferred(), newer = deferred()
    let count = 0
    const { state, writes } = await unlocked(t, { share: () => ++count === 1 ? older.promise : newer.promise, clipboard: async () => {} })
    const oldShare = state.share(), newShare = state.share()
    if (outcome === 'success') older.resolve()
    else older.reject(denied())
    await oldShare
    assert.equal(state.notice.value, '')
    assert.deepEqual(writes, [])
    newer.reject(denied())
    await newShare
    assert.equal(writes.length, 1)
    assert.equal(state.copyActionState.value, 'copied')
  })
}

test('dismissing shared feedback also invalidates a native request that has not settled', async t => {
  const native = deferred()
  const { state, writes } = await unlocked(t, { share: () => native.promise, clipboard: async () => {} })
  const sharing = state.share()
  state.resetYearbookCopy()
  native.reject(denied())
  await sharing
  assert.deepEqual(writes, [])
  assertIdle(state)
})

for (const outcome of ['success', 'failure']) {
  test(`dismissing feedback invalidates an already-started Clipboard ${outcome}`, async t => {
    const clipboard = deferred()
    const { state, timers } = await unlocked(t, { clipboard: () => clipboard.promise })
    const sharing = state.share()
    assert.equal(state.copyActionState.value, 'copying')
    state.resetYearbookCopy()
    if (outcome === 'success') clipboard.resolve()
    else clipboard.reject(new Error('Late Clipboard rejection'))
    await sharing
    assertIdle(state)
    assert.equal(timers.size, 0)
  })

  test(`newer native share invalidates an older Clipboard ${outcome}`, async t => {
    const clipboard = deferred(), nextNative = deferred()
    let clipboardCalls = 0
    const { state, timers, navigator } = await unlocked(t, {
      clipboard: () => ++clipboardCalls === 1 ? clipboard.promise : Promise.resolve(),
    })
    const oldShare = state.share()
    navigator.share = () => nextNative.promise
    const newShare = state.share()
    assert.equal(state.copyActionState.value, 'idle', 'new native action clears older in-progress fallback')
    nextNative.reject(denied())
    await newShare
    assert.equal(state.copyActionState.value, 'copied')
    if (outcome === 'success') clipboard.resolve()
    else clipboard.reject(new Error('Stale Clipboard denial'))
    await oldShare
    assert.equal(state.copyActionState.value, 'copied')
    assert.equal(state.copyActionMessage.value, '已复制回忆册分享文案。')
    assert.equal(state.copyActionText.value, '')
    assert.equal(timers.size, 1)
  })
}

test('an already-started Clipboard fallback stays invalidated after locking', async t => {
  const clipboard = deferred()
  const { state, writes, timers } = await unlocked(t, { clipboard: () => clipboard.promise })
  const sharing = state.share()
  assert.equal(writes.length, 1)
  assert.equal(state.copyActionState.value, 'copying')
  state.lock()
  clipboard.reject(new Error('Late Clipboard rejection'))
  await sharing
  assertIdle(state)
  assert.equal(timers.size, 0)
})

test('locked and unmounted actions cannot start new native shares or report copies', async t => {
  const { state, shares, writes, close } = await unlocked(t, { share: async () => {}, clipboard: async () => {} })
  state.lock()
  await state.share()
  await state.copyReportSummary()
  assertIdle(state)
  assert.deepEqual(shares, [])
  assert.deepEqual(writes, [])
  await state.login('fresh-synthetic-token')
  await preview(state)
  close()
  await state.share()
  await state.copyReportSummary()
  assert.deepEqual(shares, [])
  assert.deepEqual(writes, [])
})
