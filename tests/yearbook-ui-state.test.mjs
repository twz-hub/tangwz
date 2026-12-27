import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as authStorage from '../src/lib/couple-auth-storage.ts'
import { registerCoupleAuthCases } from './helpers/couple-auth-cases.mjs'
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
function fixture(api = {}, { storage = new Map(), querySelector = () => null } = {}) {
  const downloadTextLimits = []
  const module = { exports: {} }
  const unmounts = []
  const imports = {
    vue: { ...vue, useId: () => 'test-instance', onMounted: noop, onBeforeUnmount: fn => unmounts.push(fn) },
    '@/lib/api': { coupleCheckAuth: api.coupleCheckAuth ?? (async () => 'tangwz') },
    '@/lib/couple-auth-storage': authStorage,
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
        get: key => storage.get(key) ?? null, set: (key, value) => (storage.set(key, value), true),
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
  const downloads = []
  const revokedUrls = []
  const objectUrls = []
  class TestBlob {
    constructor(parts, options = {}) {
      this.content = parts.map(String).join('')
      this.type = options.type ?? ''
      this.size = yearbook.countYearbookUtf8Bytes(this.content) + (api.blobSizeDelta ?? 0)
    }
    text() { return Promise.resolve(this.content) }
  }
  const timers = new Map()
  let nextTimer = 0
  let nextObjectUrl = 0
  const fakeUrl = {
    __blobText: new Map(),
    createObjectURL: blob => { const url = `blob:test-${++nextObjectUrl}`; objectUrls.push(url); fakeUrl.__blobText.set(url, blob); return url },
    revokeObjectURL: url => revokedUrls.push(url),
  }
  const fakeDocument = {
    querySelector,
    createElement: () => ({ click() {
      downloads.push({ name: this.download, href: this.href })
      const blob = this.href ? fakeUrl.__blobText.get(this.href) : undefined
      if (blob) downloadTextLimits.push(blob.size)
    }, remove() {} }),
    body: { append() {} },
  }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, AbortController, URL: fakeUrl, URLSearchParams, Blob: TestBlob, Date,
    TextEncoder, setTimeout: fn => { const id = ++nextTimer; timers.set(id, fn); return id },
    clearTimeout: id => timers.delete(id), document: fakeDocument, downloads,
    require(id) {
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), `Missing dependency: ${id}`)
      return imports[id]
    },
  })
  const flushTimers = () => { for (const [id, fn] of [...timers]) { timers.delete(id); fn() } }
  return { state: module.exports.default.setup({}, { expose: noop }), storage, downloads, downloadTextLimits, objectUrls, revokedUrls, readBlobText: url => fakeUrl.__blobText.get(url).text(), flushTimers, unmount: () => unmounts.forEach(fn => fn()) }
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

registerCoupleAuthCases('yearbook', (_, storage, coupleCheckAuth) => fixture({ coupleCheckAuth }, { storage }).state)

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

test('yearbook cancels pending playback on photo open, preview reset and session expiry', async () => {
  let focused = ''
  const { state } = fixture({
    listJournalEntries: async (_token, book) => ({ entries: book === 'diary' ? [entry(1)] : [], hasMore: false }),
    getJournalEntry: async () => entry(1, { photos: [{ dataUrl: 'test.png', caption: 'Test photo' }] }),
  }, { querySelector: selector => ({ focus() { focused = selector } }) })
  await state.login('test-token-yearbook')
  state.year.value = 2026
  await vue.nextTick()
  await state.loadDirectory()
  state.selection.value = new Set(['diary:1'])
  await state.generatePreview()
  const trigger = Object.freeze({ focus() {} })
  state.openSlideshow({ currentTarget: trigger })
  assert.equal(state.slideshowTrigger.value, trigger)
  state.openAlbumLightbox(0)
  assert.ok(state.lightbox.value)
  assert.equal(state.slideshowTrigger.value, null)
  state.lightbox.value = null
  state.openSlideshow({ currentTarget: trigger })
  state.clearPreview()
  assert.equal(state.slideshowTrigger.value, null)
  await state.generatePreview()
  state.openAlbumLightbox(0)
  assert.ok(state.lightbox.value)
  state.handleFailure(new HttpError(401))
  assert.equal(state.lightbox.value, null, 'the private photo must not survive a locked session')
  await vue.nextTick()
  assert.equal(focused, '#yearbook-token')
})

test('structured export stays scoped to preview selections and refuses stale or oversized files', async () => {
  const { state, downloads, downloadTextLimits, objectUrls, revokedUrls, readBlobText, flushTimers } = fixture({
    listJournalEntries: async (_token, book) => ({ entries: book === 'diary' ? [entry(1), entry(2)] : [], hasMore: false }),
    getJournalEntry: async (_token, id) => entry(id, {
      content: `Private content ${id}`,
      photos: [{ dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l1cAAAAASUVORK5CYII=', caption: 'only-preview-caption' }],
    }),
  })
  await state.login('test-token')
  state.year.value = 2026
  await vue.nextTick()
  await state.loadDirectory()
  state.selection.value = new Set(['diary:2'])
  await state.generatePreview()
  assert.deepEqual(state.previewRecords.value.map(item => item.key), ['diary:2'])
  assert.equal(state.exportSummary.value.recordCount, 1)
  assert.equal(state.exportOptionsOpen.value, false)
  state.exportOptionsOpen.value = true
  await state.downloadStructuredExport()
  assert.equal(downloads.length, 1)
  assert.equal(downloadTextLimits.length, 1)
  assert.match(state.notice.value, /是否保存由浏览器决定/)
  assert.equal(state.exportCompleted.value, true)
  const firstUrl = objectUrls[0]
  const firstJson = JSON.parse(await readBlobText(firstUrl))
  assert.equal(firstJson.records.length, 1)
  assert.equal(firstJson.records[0].key, 'diary:2')
  assert.equal(firstJson.records[0].photos[0].caption, 'only-preview-caption')
  assert.equal(firstJson.records[0].photos[0].includedOffline, true)
  assert.equal(revokedUrls.includes(firstUrl), false)
  await state.downloadStructuredExport()
  const secondUrl = objectUrls[1]
  assert.ok(revokedUrls.includes(firstUrl), 'starting another export revokes its predecessor URL')
  flushTimers()
  assert.ok(revokedUrls.includes(secondUrl), 'the latest timer revokes only the latest URL')
  assert.equal(revokedUrls.filter(url => url === secondUrl).length, 1)
  assert.equal(downloadTextLimits.length, 2)
  state.exportFormat.value = 'csv'
  await vue.nextTick()
  assert.equal(state.exportSummary.value.textBytes > 0, true)
  await state.downloadStructuredExport()
  const csvText = await readBlobText(objectUrls[2])
  assert.equal(state.selectedExportBuild.value.bytes, new TextEncoder().encode(csvText).length)
  assert.equal(csvText.startsWith('﻿'), true)
  state.exportByteLimit.value = 128
  await vue.nextTick()
  assert.equal(state.exportTooLarge.value, true)
  assert.equal(state.exportReady.value, false)
  const objectUrlCount = objectUrls.length
  await state.downloadStructuredExport()
  assert.equal(objectUrls.length, objectUrlCount, 'oversized output does not create a Blob URL')
  state.exportByteLimit.value = 250_000
  state.exportFormat.value = 'json'
  state.exportIncludePhotos.value = false
  await vue.nextTick()
  assert.equal(state.exportTooLarge.value, false)
  await state.downloadStructuredExport()
  const noPhotoJson = JSON.parse(await readBlobText(objectUrls[3]))
  assert.equal(noPhotoJson.records[0].photos[0].dataUrl, null)
  assert.equal(noPhotoJson.records[0].photos[0].caption, '')
  state.clearPreview()
  assert.ok(revokedUrls.includes(secondUrl), 'clearing preview revokes any current object URL')
  assert.ok(revokedUrls.includes(objectUrls[2]), 'starting the photo-free export revokes the prior CSV URL')
  assert.ok(revokedUrls.includes(objectUrls[3]), 'clearing preview revokes the photo-free export URL too')
  assert.equal(state.previewRecords.value.length, 0)
  assert.equal(state.exportReady.value, false)
  assert.equal(state.exportOptionsOpen.value, false)
  assert.equal(downloads.length, 4)
})

test('structured export blocks a Blob size mismatch before creating its URL', async () => {
  const { state, downloads, objectUrls } = fixture({
    blobSizeDelta: 1,
    listJournalEntries: async (_token, book) => ({ entries: book === 'diary' ? [entry(1)] : [], hasMore: false }),
    getJournalEntry: async (_token, id) => entry(id),
  })
  await state.login('test-token')
  state.year.value = 2026
  await vue.nextTick()
  await state.loadDirectory()
  state.selection.value = new Set(['diary:1'])
  await state.generatePreview()
  state.exportOptionsOpen.value = true
  await state.downloadStructuredExport()
  assert.equal(objectUrls.length, 0)
  assert.equal(downloads.length, 0)
  assert.match(state.error.value, /预检未通过/)
  assert.equal(state.exportCompleted.value, false)
})

test('structured export panel is accessible, explains privacy and applies the selected size limit', () => {
  assert.match(source, /aria-controls="`\$\{exportInstanceId\}-panel`"/)
  assert.match(source, /aria-labelledby="`\$\{exportInstanceId\}-heading`"/)
  assert.match(source, /仅包含本次明确选择并已生成预览/)
  assert.match(source, /不会携带 URL/)
  assert.match(source, /:disabled="!exportReady"/)
  assert.match(source, /buildYearbookCsvExport\(exportOptions\.value, exportIncludePhotos\.value, exportByteLimit\.value\)/)
  assert.match(source, /超限下界/)
  assert.match(source, /selectedExportByteLabel/)
  assert.match(source, /YearbookStructuredExport\.css/)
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
