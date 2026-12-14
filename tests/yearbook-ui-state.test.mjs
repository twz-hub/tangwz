import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as yearbook from '../src/lib/yearbook.ts'

const source = readFileSync(new URL('../src/views/YearbookView.vue', import.meta.url), 'utf8')
const compiled = ts.transpileModule(compileScript(parse(source).descriptor, { id: 'yearbook-state' }).content
  .replace('import.meta.env.VITE_API_BASE', 'undefined'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const noop = () => {}
const turn = () => new Promise(resolve => setImmediate(resolve))
function deferred() {
  let resolve, reject
  const promise = new Promise((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}
class HttpError extends Error {
  constructor(status) { super(`Synthetic status ${status}`); this.status = status }
}
function fixture(api = {}) {
  const storage = new Map()
  const module = { exports: {} }
  const unmounts = []
  const imports = {
    vue: { ...vue, onMounted: noop, onBeforeUnmount: fn => unmounts.push(fn) },
    '@/lib/api': { coupleCheckAuth: api.coupleCheckAuth ?? (async () => 'tangwz') },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null) },
    '@/lib/yearbook': yearbook,
    '@/lib/nest-journal': {
      listJournalEntries: async () => ({ entries: [], hasMore: false }),
      getJournalEntry: async () => entry(1),
      ...api,
    },
    '@/utils': {
      fetchJson: api.fetchJson ?? (async () => ({ moments: [] })), HttpError,
      safeStorage: {
        get: key => storage.get(key), set: (key, value) => storage.set(key, value),
        remove: key => storage.delete(key),
      },
    },
    '@/utils/yearbookExport': {
      computeDaysTogether: () => 0,
      computeMonthlyDistribution: () => Array.from({ length: 12 }, () => 0),
      downloadYearbookPoster: async () => {},
      POSTER_THEMES: {
        midnight: { key: 'midnight', label: '深夜星空' },
        aurora: { key: 'aurora', label: '极光青翠' },
        'warm-paper': { key: 'warm-paper', label: '暖暮典藏' },
      },
    },
    'vue-router': { useRoute: () => ({ query: {} }) },
  }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, AbortController, URL, URLSearchParams, Blob, Date,
    setTimeout, clearTimeout, document: { querySelector: () => null },
    require(id) {
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), `Missing dependency: ${id}`)
      return imports[id]
    },
  })
  return { state: module.exports.default.setup({}, { expose: noop }), storage, unmount: () => unmounts.forEach(fn => fn()) }
}
const entry = (id, patch = {}) => ({
  id, book: 'diary', title: `Memory ${id}`, entry_date: '2026-11-18', mood: '', author: 'tangwz',
  content: `Private content ${id}`, photos: [], version: 1, excerpt: `Summary ${id}`, photo_count: 0,
  ...patch,
})

test('a cancelled old yearbook login cannot unlock or reset a later login', async () => {
  const oldAuth = deferred(), newAuth = deferred()
  let attempts = 0
  const { state, storage } = fixture({ coupleCheckAuth: () => ++attempts === 1 ? oldAuth.promise : newAuth.promise })
  const oldLogin = state.login('old-token')
  state.lock()
  const newLogin = state.login('new-token')
  oldAuth.resolve('tangwz')
  await oldLogin
  assert.equal(state.authenticating.value, true)
  assert.equal(state.author.value, null)
  newAuth.resolve('lixq')
  await newLogin
  assert.equal(state.author.value, 'lixq')
  assert.equal(storage.get('tangwz:couple-token'), 'new-token')
  assert.equal(state.authenticating.value, false)
})

test('locked yearbook directories ignore old responses and old authentication failures after a fresh unlock', async () => {
  const reads = new Map()
  const { state, storage } = fixture({ listJournalEntries: (_token, book) => {
    const result = deferred()
    reads.set(book, result)
    return result.promise
  } })
  await state.login('old-token')
  const loading = state.loadDirectory()
  assert.equal(reads.size, 3)
  state.lock()
  await state.login('new-token')
  reads.get('diary').resolve({ entries: [entry(1)], hasMore: false })
  reads.get('daily').reject(new HttpError(401))
  reads.get('album').resolve({ entries: [entry(2, { book: 'album' })], hasMore: false })
  await loading
  assert.equal(state.author.value, 'tangwz')
  assert.equal(storage.get('tangwz:couple-token'), 'new-token')
  assert.equal(state.candidates.value.length, 0)
  assert.equal(state.loading.value, false)
  assert.equal(state.authError.value, '')
})

test('locking a pending preview aborts its detail request and never reads the next selected private page', async () => {
  const detail = deferred()
  const calls = []
  let signal
  const { state } = fixture({
    listJournalEntries: async (_token, book) => ({ entries: book === 'diary' ? [entry(1), entry(2)] : [], hasMore: false }),
    getJournalEntry: (_token, id, requestSignal) => { calls.push(id); signal = requestSignal; return detail.promise },
  })
  await state.login('test-token')
  state.year.value = 2026
  await vue.nextTick()
  await state.loadDirectory()
  state.selection.value = new Set(['diary:1', 'diary:2'])
  const preview = state.generatePreview()
  assert.equal(state.previewLoading.value, true)
  state.lock()
  assert.equal(signal.aborted, true)
  detail.resolve(entry(1))
  await preview
  assert.deepEqual(calls, [1])
  assert.equal(state.previewHtml.value, '')
  assert.equal(state.previewRecords.value.length, 0)
  assert.equal(state.selection.value.size, 0)
  assert.equal(state.author.value, null)
})

test('an expired preview locks and clears private memories without reading remaining details', async () => {
  const calls = []
  const { state, storage } = fixture({
    listJournalEntries: async (_token, book) => ({ entries: book === 'diary' ? [entry(1), entry(2)] : [], hasMore: false }),
    getJournalEntry: async (_token, id) => { calls.push(id); throw new HttpError(401) },
  })
  await state.login('test-token')
  state.year.value = 2026
  await vue.nextTick()
  await state.loadDirectory()
  state.selection.value = new Set(['diary:1', 'diary:2'])
  await state.generatePreview()
  assert.deepEqual(calls, [1])
  assert.equal(state.author.value, null)
  assert.equal(state.candidates.value.length, 0)
  assert.equal(state.previewHtml.value, '')
  assert.equal(state.previewLoading.value, false)
  assert.equal(storage.has('tangwz:couple-token'), false)
  assert.match(state.authError.value, /失效/)
})

test('unmounting a yearbook cancels an active directory and suppresses late private data', async () => {
  const result = deferred()
  let signal
  const { state, unmount } = fixture({ listJournalEntries: (_token, _book, _offset, requestSignal) => {
    signal = requestSignal
    return result.promise
  } })
  await state.login('test-token')
  const pending = state.loadBook('diary')
  unmount()
  assert.equal(signal.aborted, true)
  result.resolve({ entries: [entry(1)], hasMore: false })
  await pending
  await turn()
  assert.equal(state.candidates.value.length, 0)
  assert.equal(state.previewRecords.value.length, 0)
})
