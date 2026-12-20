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
  const downloadTextLimits = []
  const module = { exports: {} }
  const unmounts = []
  const imports = {
    vue: { ...vue, useId: () => 'test-instance', onMounted: noop, onBeforeUnmount: fn => unmounts.push(fn) },
    '@/lib/api': { coupleCheckAuth: api.coupleCheckAuth ?? (async () => 'tangwz') },
    '@/composables/useCopyActionFeedback': {
      useCopyActionFeedback: () => ({
        state: vue.ref('idle'), message: vue.ref(''), manualText: vue.ref(''),
        copyText: async () => 'copied', reset() {},
      }),
    },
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
    activeElement: null,
    querySelector: () => null,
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
  return { state: module.exports.default.setup({}, { expose: noop }), document: fakeDocument, storage, downloads, downloadTextLimits, objectUrls, revokedUrls, readBlobText: url => fakeUrl.__blobText.get(url).text(), flushTimers, unmount: () => unmounts.forEach(fn => fn()) }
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

test('source coverage distinguishes untouched, pending, partially read and fully read empty years', async () => {
  const diary = deferred()
  const { state } = fixture({ listJournalEntries: (_token, book) => book === 'diary' ? diary.promise : Promise.resolve({ entries: [], hasMore: false }) })
  await state.login('test-token')
  state.year.value = 2026
  assert.match(state.candidateEmptyText.value, /目录还没有翻开/)
  assert.equal(state.sourceCoverage.value.unread, 4)
  const pending = state.loadDirectory()
  assert.equal(state.sourceCoverage.value.loading, 3)
  assert.match(state.sourceCoverageText.value, /3 个读取中/)
  assert.match(state.candidateEmptyText.value, /正在读取/)
  await turn()
  assert.equal(state.sourceCoverage.value.complete, 2)
  assert.equal(state.sourceCoverage.value.loading, 1)
  diary.resolve({ entries: [], hasMore: false })
  await pending
  assert.equal(state.sourceCoverage.value.unread, 1)
  assert.match(state.candidateEmptyText.value, /来源尚未读完/)
  assert.doesNotMatch(state.candidateEmptyText.value, /四个来源已读取完毕/)
  await state.loadMoments()
  assert.equal(state.sourceCoverage.value.complete, 4)
  assert.match(state.candidateEmptyText.value, /四个来源已读取完毕，没有这一年的记录/)
  state.lock()
  assert.equal(state.sourceCoverage.value.unread, 4)
})

test('partial source failures keep successful records and selections through repeated retries', async () => {
  const reads = []
  let dailyAttempts = 0
  let retry
  const { state } = fixture({ listJournalEntries: (_token, book, offset) => {
    reads.push([book, offset])
    if (book === 'diary') return Promise.resolve({ entries: [entry(1)], hasMore: false })
    if (book === 'daily') {
      dailyAttempts++
      if (dailyAttempts < 3) return Promise.reject(new Error('Synthetic unavailable'))
      retry = deferred()
      return retry.promise
    }
    return Promise.resolve({ entries: [], hasMore: false })
  } })
  await state.login('test-token')
  state.year.value = 2026
  await state.loadAllSources()
  assert.equal(state.candidates.value.length, 1)
  assert.equal(state.sourceCoverage.value.error, 1)
  assert.match(state.sourceCoverageText.value, /1 个读取失败，可在下方重试/)
  state.selection.value = new Set(['diary:1'])
  await state.loadBook('daily')
  assert.equal(state.selection.value.has('diary:1'), true)
  assert.equal(state.sourceCoverage.value.error, 1)
  const pending = state.loadBook('daily')
  assert.equal(state.sourceCoverage.value.loading, 1)
  assert.equal(state.candidates.value.length, 1, 'pending retry does not hide successful candidates')
  assert.match(state.sourceCoverageText.value, /1 个读取中/)
  assert.equal(state.selection.value.has('diary:1'), true)
  retry.resolve({ entries: [entry(2, { book: 'daily' })], hasMore: false })
  await pending
  assert.equal(state.sourceCoverage.value.complete, 4)
  assert.equal(state.bookStates.value.daily.error, '')
  assert.equal(state.selection.value.has('diary:1'), true)
  assert.deepEqual(reads.filter(([book]) => book === 'daily').map(([, offset]) => offset), [0, 0, 0])
  assert.deepEqual(Array.from(state.candidates.value, item => item.key).sort(), ['daily:2', 'diary:1'])
})

test('first directory and all-source reads retain choices made in another source', async () => {
  for (const action of ['loadDirectory', 'loadAllSources']) {
    const pending = deferred()
    let dailyAttempts = 0
    const { state } = fixture({
      listJournalEntries: (_token, book) => {
        if (book === 'daily') {
          dailyAttempts++
          if (dailyAttempts === 1) return Promise.reject(new Error('Synthetic first journal failure'))
        }
        return pending.promise
      },
      fetchJson: async () => { throw new Error('Synthetic first moment failure') },
    })
    await state.login('test-token')
    state.year.value = 2026
    await vue.nextTick()
    state.moments.value = [{ id: 8, author: 'tangwz', content: 'Synthetic chosen memory', images: [], created_at: Date.UTC(2026, 9, 8) }]
    state.momentsLoaded.value = true
    state.selection.value = new Set(['moment:8'])
    const reading = state[action]()
    assert.equal(state.selection.value.has('moment:8'), true, `${action}: first read retains the choice while pending`)
    pending.resolve({ entries: [], hasMore: false })
    await reading
    assert.equal(state.selection.value.has('moment:8'), true, `${action}: first read does not discard another source choice`)
    if (action === 'loadDirectory') assert.equal(state.sourceCoverage.value.error, 1)
    assert.equal(state.moments.value.length, 1)
    if (action === 'loadAllSources') {
      assert.equal(state.sourceCoverage.value.error, 1)
      await state.loadAllSources()
      assert.equal(state.selection.value.has('moment:8'), true, 'aggregate retry preserves selection while recovering failed and unread sources')
      assert.equal(state.sourceCoverage.value.complete, 4)
    }
  }
})

test('aggregate recovery after initial partial reads preserves selections and healthy data', async () => {
  let fail = true
  const requests = []
  const { state } = fixture({
    listJournalEntries: async (_token, book, offset) => {
      requests.push([book, offset])
      if (book === 'daily' && fail) throw new Error('Synthetic unavailable')
      if (book === 'diary') return { entries: [entry(1)], hasMore: false }
      return { entries: book === 'daily' ? [entry(2, { book })] : [], hasMore: false }
    },
    fetchJson: async () => ({ moments: [] }),
  })
  await state.login('test-token')
  state.year.value = 2026
  await state.loadDirectory()
  assert.equal(state.sourceCoverage.value.error, 1)
  state.selection.value = new Set(['diary:1'])
  assert.equal(state.bookStates.value.diary.entries.length, 1)
  fail = false
  requests.length = 0
  await state.loadDirectory()
  assert.deepEqual(requests, [['daily', 0]], 'retry only the failed source and leave healthy data intact')
  assert.equal(state.bookStates.value.diary.entries.length, 1)
  assert.equal(state.bookStates.value.daily.entries.length, 1)
  assert.equal(state.selection.value.has('diary:1'), true)
})

test('failed direct rereads preserve existing choices and successful retries keep them for both source types', async () => {
  for (const sourceType of ['diary', 'moment']) {
    let pending
    let attempts = 0
    const memory = { id: 8, author: 'tangwz', content: 'Synthetic chosen memory', images: [], created_at: Date.UTC(2026, 9, 8) }
    const { state } = fixture({
      listJournalEntries: async (_token, book) => book === 'diary' ? pending.promise : { entries: [], hasMore: false },
      fetchJson: async () => { attempts++; return pending.promise },
    })
    await state.login('test-token')
    state.year.value = 2026
    await vue.nextTick()
    state.bookStates.value.diary = { ...state.bookStates.value.diary, loaded: true, entries: [entry(1)], offset: 1 }
    state.momentsLoaded.value = true
    state.moments.value = [memory]
    state.selection.value = new Set(['diary:1', 'moment:8'])
    const read = () => sourceType === 'diary' ? state.loadBook('diary') : state.loadMoments()
    const result = () => sourceType === 'diary' ? { entries: [entry(1)], hasMore: false } : { moments: [memory] }
    pending = deferred()
    const failed = read()
    assert.equal(state.selection.value.size, 2, 'pending reread does not clear choices')
    pending.reject(new Error('Synthetic reread failure'))
    await failed
    assert.equal(state.selection.value.size, 2, 'a failed reread does not clear choices')
    assert.equal(state.bookStates.value.diary.entries.length, 1)
    assert.equal(state.moments.value.length, 1)
    pending = deferred()
    const retry = read()
    pending.resolve(result())
    await retry
    assert.equal(state.selection.value.size, 2, 'a successful retry retains choices')
    if (sourceType === 'moment') assert.equal(attempts, 2)
    pending = deferred()
    const reread = read()
    assert.equal(state.selection.value.size, 2)
    pending.resolve(result())
    await reread
    assert.equal(state.selection.value.size, 0, 'a successful explicit direct reread clears choices only after its response succeeds')
    if (sourceType === 'diary') {
      assert.equal(state.bookStates.value.diary.error, '')
      assert.equal(state.sourceCoverage.value.complete, 2)
    }
    if (sourceType === 'moment') assert.equal(attempts, 3)
  }
})

test('a direct reread does not clear choices while another source is failing or pending', async () => {
  for (const action of ['loadBook', 'loadMoments']) {
    for (const sibling of ['failed', 'pending']) {
      const memory = { id: 8, author: 'tangwz', content: 'Synthetic chosen memory', images: [], created_at: Date.UTC(2026, 9, 8) }
      const { state } = fixture({
        listJournalEntries: async () => ({ entries: [entry(1)], hasMore: false }),
        fetchJson: async () => ({ moments: [memory] }),
      })
      await state.login('test-token')
      state.year.value = 2026
      await vue.nextTick()
      state.bookStates.value.diary = { ...state.bookStates.value.diary, loaded: true, entries: [entry(1)] }
      state.bookStates.value.daily = { ...state.bookStates.value.daily, loaded: true, error: sibling === 'failed' ? 'Synthetic sibling failure' : '', loading: sibling === 'pending' }
      state.momentsLoaded.value = true
      state.moments.value = [memory]
      state.selection.value = new Set(['diary:1', 'moment:8'])
      if (action === 'loadBook') await state.loadBook('diary')
      else await state.loadMoments()
      assert.equal(state.selection.value.size, 2, `${action}: ${sibling} sibling keeps choices`)
      assert.equal(state.bookStates.value.daily.loading, sibling === 'pending')
      assert.equal(!!state.bookStates.value.daily.error, sibling === 'failed')
    }
  }
})

test('aggregate rereads clear choices only after full success, while failed-source recovery retains them', async () => {
  for (const action of ['loadDirectory', 'loadAllSources']) {
    let fail = true
    const requests = []
    const memory = { id: 8, author: 'tangwz', content: 'Synthetic chosen memory', images: [], created_at: Date.UTC(2026, 9, 8) }
    const { state } = fixture({
      listJournalEntries: async (_token, book) => {
        requests.push(book)
        if (book === 'daily' && fail) throw new Error('Synthetic reread failure')
        return { entries: book === 'diary' ? [entry(1)] : book === 'daily' ? [entry(2, { book })] : [], hasMore: false }
      },
      fetchJson: async () => ({ moments: [memory] }),
    })
    await state.login('test-token')
    state.year.value = 2026
    await vue.nextTick()
    state.bookStates.value.diary = { ...state.bookStates.value.diary, loaded: true, entries: [entry(1)] }
    state.bookStates.value.daily = { ...state.bookStates.value.daily, loaded: true, entries: [entry(2, { book: 'daily' })] }
    state.bookStates.value.album = { ...state.bookStates.value.album, loaded: true }
    state.momentsLoaded.value = true
    state.moments.value = [memory]
    state.selection.value = new Set(['diary:1', 'daily:2', 'moment:8'])
    await state[action]()
    assert.deepEqual(requests, ['diary', 'daily', 'album'])
    assert.equal(state.bookStates.value.daily.error, '这一册没能取回来')
    assert.equal(state.selection.value.size, 3, `${action}: one source failure must not clear choices after sibling requests succeeded`)
    fail = false
    requests.length = 0
    await state[action]()
    assert.deepEqual(requests, ['daily'], 'recovery does not reread healthy sources')
    assert.equal(state.selection.value.size, 3, 'successful recovery keeps the visitor choices')
    assert.equal(state.sourceCoverage.value.complete, 4)
    requests.length = 0
    await state[action]()
    assert.deepEqual(requests, ['diary', 'daily', 'album'])
    assert.equal(state.selection.value.size, 0, 'only a subsequent successful explicit full reread clears choices')
  }
})

test('late aggregate rereads cannot clear choices from a new unlocked session', async () => {
  for (const action of ['loadDirectory', 'loadAllSources']) {
    let blocked = false
    const reads = new Map(['diary', 'daily', 'album'].map(book => [book, deferred()]))
    const oldMoments = deferred()
    const memory = { id: 8, author: 'lixq', content: 'Synthetic new session memory', images: [], created_at: Date.UTC(2026, 9, 8) }
    const { state } = fixture({
      coupleCheckAuth: async token => token === 'new-token' ? 'lixq' : 'tangwz',
      listJournalEntries: async (_token, book) => blocked ? reads.get(book).promise : { entries: book === 'diary' ? [entry(1)] : [], hasMore: false },
      fetchJson: async () => blocked ? oldMoments.promise : { moments: [memory] },
    })
    await state.login('old-token')
    state.year.value = 2026
    await vue.nextTick()
    await state.loadAllSources()
    blocked = true
    const oldReread = state[action]()
    assert.equal(state.loading.value, true)
    state.lock()
    await state.login('new-token')
    blocked = false
    await state.loadAllSources()
    state.selection.value = new Set(['diary:1', 'moment:8'])
    for (const read of reads.values()) read.resolve({ entries: [entry(99)], hasMore: false })
    oldMoments.resolve({ moments: [] })
    await oldReread
    assert.equal(state.author.value, 'lixq')
    assert.equal(state.selection.value.size, 2, `${action}: old aggregate completion must not clear new choices`)
    assert.deepEqual(Array.from(state.candidates.value, item => item.key).sort(), ['diary:1', 'moment:8'])
  }
})

test('aggregate recovery retries only incomplete sources at their failed page and keeps successful records', async () => {
  const journalCalls = [], momentCalls = []
  let failOlder = true
  const momentPage = Array.from({ length: 20 }, (_, index) => ({ id: 40 - index, author: 'tangwz', content: 'Synthetic older moment', images: [], created_at: Date.UTC(2026, 9, 8) }))
  const { state } = fixture({
    listJournalEntries: async (_token, book, offset) => {
      journalCalls.push([book, offset])
      if (book !== 'diary') return { entries: book === 'daily' ? [entry(7, { book })] : [], hasMore: false }
      if (offset === 0) return { entries: [entry(1)], hasMore: true }
      if (failOlder) throw new Error('Synthetic older diary failure')
      return { entries: [entry(2)], hasMore: false }
    },
    fetchJson: async (url) => {
      momentCalls.push(url)
      if (!url.includes('before_id=')) return { moments: momentPage }
      if (failOlder) throw new Error('Synthetic older moment failure')
      return { moments: [] }
    },
  })
  await state.login('test-token')
  state.year.value = 2026
  await vue.nextTick()
  await state.loadAllSources()
  assert.equal(state.sourceCoverage.value.complete, 2)
  state.selection.value = new Set(['diary:1', 'daily:7', 'moment:40'])
  await state.loadBook('diary', true)
  await state.loadMoments(true)
  assert.equal(state.sourceCoverage.value.error, 2)
  journalCalls.length = 0
  momentCalls.length = 0
  failOlder = false
  await state.loadAllSources()
  assert.deepEqual(journalCalls, [['diary', 1]], 'recovery resumes the failed page without refetching healthy sources')
  assert.equal(momentCalls.length, 1)
  assert.match(momentCalls[0], /before_id=21$/)
  assert.deepEqual(Array.from(state.bookStates.value.diary.entries, item => item.id), [1, 2])
  assert.equal(state.bookStates.value.daily.entries[0].id, 7)
  assert.equal(state.moments.value.length, 20)
  assert.equal(state.selection.value.size, 3, 'a recovery batch preserves existing user choices')
  assert.equal(state.sourceCoverage.value.complete, 4)
})

test('all failed sources stay incomplete and never claim a successfully read empty year', async () => {
  const { state } = fixture({ listJournalEntries: async () => { throw new Error('Synthetic unavailable') }, fetchJson: async () => { throw new Error('Synthetic unavailable') } })
  await state.login('test-token')
  await state.loadAllSources()
  assert.equal(state.anyLoaded.value, false)
  assert.equal(state.sourceCoverage.value.error, 4)
  assert.equal(state.sourceCoverage.value.unread, 0)
  assert.match(state.sourceCoverageText.value, /4 个读取失败/)
  assert.match(state.candidateEmptyText.value, /来源未成功读取/)
  assert.doesNotMatch(state.candidateEmptyText.value, /目录还没有翻开|四个来源已读取完毕/)
})

test('journal pagination retains coverage on failure and advances offsets by returned rather than deduplicated rows', async () => {
  const offsets = []
  let attempt = 0
  const { state } = fixture({ listJournalEntries: async (_token, book, offset) => {
    if (book !== 'diary') return { entries: [], hasMore: false }
    offsets.push(offset)
    attempt++
    if (attempt === 1) return { entries: [entry(1, { entry_date: '2025-11-18' })], hasMore: true }
    if (attempt === 2) throw new Error('Synthetic older page unavailable')
    if (attempt === 3) return { entries: [entry(1, { entry_date: '2025-11-18' }), entry(2, { entry_date: '2025-10-01' })], hasMore: true }
    return { entries: [entry(3)], hasMore: false }
  } })
  await state.login('test-token')
  state.year.value = 2026
  await state.loadAllSources()
  assert.equal(state.sourceCoverage.value.more, 1)
  assert.match(state.sourceCoverageText.value, /1 个仍有更早记录/)
  assert.match(state.candidateEmptyText.value, /来源尚未读完/)
  await state.loadBook('diary', true)
  assert.equal(state.sourceCoverage.value.error, 1)
  assert.equal(state.bookStates.value.diary.retryMore, true)
  assert.equal(state.bookStates.value.diary.entries.length, 1)
  await state.loadBook('diary', true)
  assert.equal(state.bookStates.value.diary.entries.length, 2)
  assert.equal(state.bookStates.value.diary.offset, 3)
  assert.equal(state.sourceCoverage.value.more, 1)
  await state.loadBook('diary', true)
  assert.deepEqual(offsets, [0, 1, 1, 3])
  assert.equal(state.sourceCoverage.value.complete, 4)
  assert.equal(state.candidates.value.length, 1)
})

test('journal offset ceiling remains explicitly unverified on a full final page', async () => {
  const offsets = []
  let finalPageCount = 20
  const { state } = fixture({ listJournalEntries: async (_token, book, offset) => {
    if (book !== 'diary') return { entries: [], hasMore: false }
    offsets.push(offset)
    const count = offset === 9_980 ? 20 : offset === 10_000 ? finalPageCount : 0
    return { entries: Array.from({ length: count }, (_, index) => entry(offset + index + 1, { entry_date: '2025-11-18' })), hasMore: offset === 9_980 }
  } })
  await state.login('test-token')
  state.year.value = 2026
  await state.loadAllSources()
  const diary = state.bookStates.value.diary
  diary.loaded = true
  diary.offset = 9_980
  diary.entries = [entry(1)]
  state.selection.value = new Set(['diary:1'])
  await state.loadBook('diary', true)
  assert.equal(diary.offset, 10_000)
  assert.equal(diary.limited, false, 'the page at offset 10,000 remains readable')
  assert.equal(diary.hasMore, true)
  await state.loadBook('diary', true)
  assert.equal(diary.limited, true)
  assert.equal(diary.hasMore, false)
  assert.equal(state.sourceCoverage.value.complete, 3)
  assert.equal(state.sourceCoverage.value.limited, 1)
  assert.equal(diary.entries.length, 41)
  assert.equal(state.selection.value.has('diary:1'), true)
  assert.match(state.sourceCoverageText.value, /已到读取上限，更早记录未确认/)
  assert.doesNotMatch(state.candidateEmptyText.value, /四个来源已读取完毕/)
  await state.loadBook('diary', true)
  assert.deepEqual(offsets, [0, 9_980, 10_000], 'no request is made beyond the API limit')
  state.lock()
  assert.equal(state.bookStates.value.diary.limited, false)
  assert.equal(state.sourceCoverage.value.unread, 4)

  const shortPage = fixture({ listJournalEntries: async (_token, book, offset) => ({
    entries: book === 'diary' && offset === 10_000 ? Array.from({ length: 19 }, (_, index) => entry(index + 10_001, { entry_date: '2025-11-18' })) : [],
    hasMore: false,
  }) })
  await shortPage.state.login('test-token')
  shortPage.state.bookStates.value.diary = { ...shortPage.state.bookStates.value.diary, loaded: true, offset: 10_000, hasMore: true }
  await shortPage.state.loadBook('diary', true)
  assert.equal(shortPage.state.bookStates.value.diary.limited, false, 'a short final page proves there is no more data')
  assert.equal(shortPage.state.sourceCoverage.value.complete, 1)
  assert.equal(shortPage.state.sourceCoverage.value.unread, 3)
})

test('an empty journal page claiming more rows remains retryable rather than complete without clearing other selections', async () => {
  let attempt = 0
  const { state } = fixture({ listJournalEntries: async (_token, book) => book === 'diary'
    ? ++attempt === 1 ? { entries: [], hasMore: true } : { entries: [], hasMore: false }
    : { entries: book === 'daily' ? [entry(2, { book: 'daily', entry_date: '2025-11-18' })] : [], hasMore: false } })
  await state.login('test-token')
  state.year.value = 2026
  await state.loadAllSources()
  assert.equal(state.sourceCoverage.value.complete, 3)
  assert.equal(state.sourceCoverage.value.error, 1)
  assert.match(state.candidateEmptyText.value, /来源未成功读取/)
  state.year.value = 2025
  await vue.nextTick()
  state.selection.value = new Set(['daily:2'])
  await state.readSource('diary', { currentTarget: { isConnected: true } })
  assert.equal(state.sourceCoverage.value.complete, 4)
  assert.equal(state.selection.value.has('daily:2'), true)
})

test('moments pagination uses the oldest cursor, preserves data and selection and detects stalled full pages', async () => {
  const page = Array.from({ length: 20 }, (_, index) => ({ id: 40 - index, author: 'tangwz', content: 'Synthetic moment', images: [], created_at: Date.UTC(2025, 9, 8) }))
  const calls = []
  let attempt = 0
  const final = deferred()
  const { state } = fixture({ fetchJson: (url, _timeout, options) => {
    calls.push({ url, options })
    attempt++
    if (attempt === 1) return Promise.resolve({ moments: page })
    if (attempt === 2) return Promise.reject(new Error('Synthetic moment failure'))
    if (attempt === 3) return Promise.resolve({ moments: page })
    return final.promise
  } })
  await state.login('test-token')
  state.year.value = 2026
  await state.loadAllSources()
  assert.equal(state.sourceCoverage.value.more, 1)
  assert.match(state.candidateEmptyText.value, /来源尚未读完/)
  state.selection.value = new Set(['moment:40'])
  await state.loadMoments(true)
  assert.equal(state.sourceCoverage.value.error, 1)
  assert.equal(state.moments.value.length, 20)
  await state.loadMoments(true)
  assert.equal(state.sourceCoverage.value.error, 1, 'a full repeated page is not evidence of completion')
  assert.equal(state.momentsRetryMore.value, true)
  const pending = state.loadMoments(true)
  assert.equal(state.sourceCoverage.value.loading, 1)
  assert.equal(state.selection.value.has('moment:40'), true)
  final.resolve({ moments: [{ ...page[0], id: 20, created_at: Date.UTC(2026, 9, 8) }] })
  await pending
  assert.equal(state.sourceCoverage.value.complete, 4)
  assert.equal(state.moments.value.length, 21)
  assert.equal(state.selection.value.has('moment:40'), true)
  assert.equal(state.candidates.value.length, 1)
  assert.match(calls[0].url, /\?limit=20$/)
  assert.ok(calls.slice(1).every(call => call.url.endsWith('?limit=20&before_id=21')))
  assert.ok(calls.every(({ options }) => options.cache === 'no-store' && options.credentials === 'omit' && options.referrerPolicy === 'no-referrer'))
})

test('source recovery remains focusable while pending and moves only removed focused actions to their surviving source status', async () => {
  const h = fixture()
  const status = { isConnected: true, focus(options) { assert.equal(options.preventScroll, true); h.document.activeElement = this } }
  const trigger = { isConnected: true, previousElementSibling: status }
  h.document.activeElement = trigger
  h.state.finishSourceRead(trigger)
  trigger.isConnected = false
  h.document.activeElement = h.document.body
  await vue.nextTick()
  assert.equal(h.document.activeElement, status)

  for (const condition of ['survives', 'visitor-moved', 'source-removed', 'locked']) {
    trigger.isConnected = true
    status.isConnected = true
    h.document.activeElement = trigger
    h.state.finishSourceRead(trigger)
    if (condition !== 'survives') trigger.isConnected = false
    h.document.activeElement = condition === 'survives' ? trigger : condition === 'visitor-moved' ? {} : h.document.body
    if (condition === 'source-removed') status.isConnected = false
    if (condition === 'locked') { status.isConnected = false; h.state.lock() }
    const expected = h.document.activeElement
    await vue.nextTick()
    assert.equal(h.document.activeElement, expected, condition)
  }
})

test('source retry handler guards pending activation and preserves the original paging action', async () => {
  const result = deferred()
  let calls = 0
  const h = fixture({ listJournalEntries: async () => { calls++; return result.promise } })
  await h.state.login('test-token')
  h.state.bookStates.value.diary = { entries: [entry(1)], offset: 1, loaded: true, loading: false, error: 'Synthetic error', retryMore: true, hasMore: true }
  const trigger = { isConnected: true }
  h.document.activeElement = trigger
  const pending = h.state.readSource('diary', { currentTarget: trigger })
  await h.state.readSource('diary', { currentTarget: trigger })
  assert.equal(calls, 1)
  result.resolve({ entries: [entry(2)], hasMore: false })
  await pending
  assert.equal(h.state.bookStates.value.diary.entries.length, 2)
})

test('source coverage uses one concise persistent live status with scoped native retry actions', () => {
  assert.match(source, /<span role="status" aria-live="polite" aria-atomic="true">\{\{ sourceCoverageText \}\}<\/span>/)
  assert.equal((source.match(/\{\{ sourceCoverageText \}\}/g) ?? []).length, 1)
  assert.match(source, /v-for="book in books"/)
  assert.match(source, /data-source="moment"/)
  assert.match(source, /<div tabindex="-1"><strong>/)
  assert.match(source, /:aria-disabled="bookStates\[book\]\.loading \|\| previewLoading"/)
  assert.match(source, /:aria-disabled="momentsLoading \|\| previewLoading"/)
  assert.match(source, /@click="readSource\(book, \$event\)"/)
  assert.match(source, /@click="readSource\('moment', \$event\)"/)
  assert.match(source, /已读取范围内没有符合当前筛选的记录/)
  assert.doesNotMatch(source, /v-if="loading && !candidates.length"/)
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
