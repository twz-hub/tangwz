import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const require = createRequire(import.meta.url)
const { descriptor } = parse(readFileSync(new URL('../src/views/TravelView.vue', import.meta.url), 'utf8'))
const compiled = ts.transpileModule(compileScript(descriptor, { id: 'travel-state-test' }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

class HttpError extends Error {
  constructor(status) { super('Synthetic request failed'); this.status = status }
}

function fixture(api = {}, { confirm = () => true, documentMock = { activeElement: null, body: {}, getElementById: () => null } } = {}) {
  const storage = new Map()
  const module = { exports: {} }
  const travel = {
    listTrips: async () => ({ trips: [], hasMore: false }),
    listPlaces: async () => ({ places: [], hasMore: false }),
    buildTravelShareCardData: () => null,
    buildTravelShareText: () => '',
    ...api,
  }
  const mocks = {
    vue: { ...vue, onMounted() {}, onBeforeUnmount() {} },
    'vue-router': { onBeforeRouteLeave() {}, useRoute: () => ({ query: {} }) },
    '@/lib/api': { coupleCheckAuth: async (token) => token === 'lixq' ? 'lixq' : 'tangwz' },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null) },
    '@/lib/couple-travel': travel,
    '@/lib/travel-story': { buildTravelStorySlides: () => [] },
    '@/utils': {
      HttpError, imageFilesFrom: () => [], fileToPhotoDataUrl: async () => '',
      safeStorage: { get: (key) => storage.get(key), set: (key, value) => storage.set(key, value), remove: (key) => storage.delete(key) },
    },
    '@/utils/travelOfflinePack': { downloadTravelOfflinePack() {} },
    '@/composables/useCopyActionFeedback': {
      useCopyActionFeedback: () => ({
        state: vue.ref('idle'), message: vue.ref(''), manualText: vue.ref(''),
        copyText: async () => 'copied', reset() {},
      }),
    },
  }
  vm.runInNewContext(compiled, {
    module, exports: module.exports,
    require: (name) => name in mocks ? mocks[name] : name.endsWith('.vue') ? {} : require(name),
    window: { confirm, addEventListener() {}, removeEventListener() {} },
    document: documentMock, AbortController, crypto, console, Error, Object, Boolean, String, Set, JSON, Math, Date, HTMLElement: class HTMLElement {},
  })
  const state = module.exports.default.setup({}, { expose() {} })
  return { state, storage, template: descriptor.template.content }
}

function deferred() {
  let resolve, reject
  const promise = new Promise((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}

const place = (id, patch = {}) => ({
  id, name: `Place ${id}`, city: 'Synthetic city', visited_on: '2026-11-21', note: '', photos: [],
  photo_count: 0, author: 'tangwz', version: 1, ...patch,
})
const trip = (id) => ({
  id, title: `Trip ${id}`, destination: 'Synthetic city', start_date: '2026-11-21', end_date: '2026-11-22',
  status: 'completed', itinerary: [], checklist: [], author: 'tangwz', journal_id: null, version: 1,
})

test('Trips keeps a full-width shell and independently sizes the lock card and shortcut', () => {
  const template = descriptor.template.content
  const style = `${descriptor.styles.map((item) => item.content).join('\n')}\n${readFileSync(new URL('../src/views/TravelView.css', import.meta.url), 'utf8')}`
  assert.match(template, /class="travel-page" :class="\{ 'is-locked': !author \}"/)
  assert.match(template, /class="travel-heading"/)
  assert.match(style, /\.travel-container\s*\{[^}]*width:\s*min\(1080px,\s*100%\)/)
  assert.match(style, /\.travel-page\.is-locked \.travel-container\s*\{[^}]*width:\s*min\(1080px,\s*100%\)/)
  assert.match(style, /\.travel-page\.is-locked \.travel-unlock\s*\{[^}]*width:\s*min\(560px,\s*100%\)/)
  assert.match(style, /\.travel-unlock \.form-row\s*\{[^}]*flex-wrap:\s*wrap/)
  assert.match(style, /\.travel-header-actions\s*\{[^}]*flex-wrap:\s*wrap/)
  assert.doesNotMatch(style, /\.travel-page\.is-locked \.travel-container\s*\{[^}]*max-width:\s*440px/)
  assert.match(style, /\.travel-page\.is-locked \.travel-heading\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/)
  assert.doesNotMatch(style, /\.travel-page\.is-locked \.travel-heading\s*\{[^}]*width:/)
  assert.match(style, /\.travel-page\.is-locked \.travel-heading > div:first-child\s*\{[^}]*display:\s*none/)
  assert.match(style, /\.travel-page\.is-locked \.travel-header-actions\s*\{[^}]*justify-content:\s*flex-start/)
  assert.match(style, /\.travel-page\.is-locked \.travel-header-actions a\s*\{[^}]*border:\s*1px solid/)
})

test('a linked-city banner spans both workspace columns instead of displacing the detail into the index track', () => {
  const style = readFileSync(new URL('../src/views/TravelView.css', import.meta.url), 'utf8')
  assert.match(descriptor.template.content, /class="travel-workspace">\s*<div v-if="linkedCity !== 'all'" class="travel-linkage-banner"/)
  assert.match(style, /\.travel-workspace > \.travel-linkage-banner\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/)
  assert.match(style, /\.travel-detail-heading\s*\{[^}]*flex-wrap:\s*wrap/)
  assert.match(style, /\.travel-detail-tools\s*\{[^}]*flex-wrap:\s*wrap/)
})

test('locking while login waits for the first trip page permits a new login and ignores the old page', async () => {
  let resolveFirst
  let calls = 0
  const firstPage = new Promise((resolve) => { resolveFirst = resolve })
  const { state } = fixture({ listTrips: () => ++calls === 1 ? firstPage : Promise.resolve({ trips: [trip(2)], hasMore: false }) })
  const pending = state.login('tangwz')
  for (let attempt = 0; attempt < 8 && !state.loading.value; attempt++) await Promise.resolve()
  assert.equal(state.loading.value, true)
  assert.equal(state.authenticating.value, true)
  state.lock()
  assert.equal(state.authenticating.value, false)
  assert.equal(state.author.value, null)
  await state.login('tangwz')
  assert.equal(state.author.value, 'tangwz')
  assert.equal(state.trips.value[0].id, 2)
  resolveFirst({ trips: [trip(1)], hasMore: false })
  await pending
  assert.equal(state.trips.value[0].id, 2)
  assert.equal(state.authenticating.value, false)
})

test('an expired archive draft keeps its author and original trip when that trip is outside the refreshed page', async () => {
  let calls = 0
  const offsets = []
  const { state } = fixture({ listTrips: async (_token, offset) => {
    offsets.push(offset)
    return { trips: [trip(++calls === 1 ? 42 : 1)], hasMore: true }
  } })
  await state.login('tangwz')
  state.archiveOpen.value = true
  state.archiveContent.value = 'A draft belonging to trip 42'
  state.handleError(new HttpError(401))
  assert.equal(state.author.value, null)
  await state.login('lixq')
  assert.equal(state.author.value, null)
  assert.match(state.authError.value, /刚才的身份/)
  assert.equal(state.archiveContent.value, 'A draft belonging to trip 42')
  await state.login('tangwz')
  assert.equal(state.author.value, 'tangwz')
  assert.equal(state.selectedTrip.value.id, 42)
  assert.equal(state.archiveContent.value, 'A draft belonging to trip 42')
  assert.equal(state.archiveOpen.value, true)
  await state.loadTripList(true)
  assert.deepEqual(offsets, [0, 0, 1])
})

for (const kind of ['Trips', 'Places']) {
  test(`${kind.toLowerCase()} pagination advances by response length when a shifted page contains duplicates`, async () => {
    const offsets = []
    const responseKey = kind.toLowerCase()
    const pages = [[trip(1), trip(2)], [trip(2), trip(3)], [trip(4)]]
    const { state } = fixture({ [`list${kind}`]: async (_token, offset) => {
      offsets.push(offset)
      return { [responseKey]: pages[offsets.length - 1] ?? [], hasMore: offsets.length < 3 }
    } })
    if (kind === 'Places') state.tab.value = 'places'
    await state.login('tangwz')
    await state[`load${kind === 'Trips' ? 'Trip' : 'Place'}List`](true)
    await state[`load${kind === 'Trips' ? 'Trip' : 'Place'}List`](true)
    assert.deepEqual(offsets, [0, 2, 4])
    assert.deepEqual([...state[responseKey].value.map((item) => item.id)], [1, 2, 3, 4])
  })

  test(`${kind.toLowerCase()} pagination cannot overlap deletion and restore a deleted record`, async () => {
    let finishDelete, finishPage
    const deletion = new Promise((resolve) => { finishDelete = resolve })
    const stalePage = new Promise((resolve) => { finishPage = resolve })
    let reads = 0
    const responseKey = kind.toLowerCase()
    const source = kind === 'Trips' ? trip(1) : {
      id: 1, name: 'Riverside', city: 'Synthetic city', visited_on: '2026-11-21',
      note: '', photos: [], photo_count: 0, author: 'tangwz', version: 1,
    }
    const target = kind === 'Trips' ? 'trip' : 'place'
    const { state } = fixture({
      [`list${kind}`]: async (_token, offset) => {
        reads++
        if (offset > 0) return stalePage
        return { [responseKey]: reads === 1 ? [source] : [], hasMore: reads === 1 }
      },
      [`delete${target[0].toUpperCase() + target.slice(1)}`]: () => deletion,
    })
    if (kind === 'Places') state.tab.value = 'places'
    await state.login('tangwz')
    if (kind === 'Places') state.selectedPlace.value = source
    state.deleteTarget.value = target
    const removing = state.removeSelected()
    assert.equal(state.busy.value, true)
    const paginating = state[`load${target[0].toUpperCase() + target.slice(1)}List`](true)
    finishDelete()
    await removing
    finishPage({ [responseKey]: [source], hasMore: false })
    await paginating
    assert.equal(reads, 2, 'the successful deletion still refreshes the first page')
    assert.deepEqual([...state[responseKey].value], [])
    assert.equal(state.busy.value, false)
  })
}

test('deleting a trip with an archive draft can be cancelled without losing the draft', async () => {
  let deletions = 0, confirmations = 0
  const { state } = fixture({
    listTrips: async () => ({ trips: [trip(1), trip(2)], hasMore: false }),
    deleteTrip: async () => { deletions++ },
  }, { confirm: () => { confirmations++; return false } })
  await state.login('tangwz')
  state.archiveOpen.value = true
  state.archiveContent.value = 'A memory belonging to trip 1'
  state.archivePhotos.value = [{ id: 'photo-1', dataUrl: 'synthetic-photo', caption: 'Keep this caption' }]
  state.deleteTarget.value = 'trip'

  await state.removeSelected()

  assert.equal(confirmations, 1)
  assert.equal(deletions, 0)
  assert.equal(state.selectedTrip.value.id, 1)
  assert.equal(state.archiveContent.value, 'A memory belonging to trip 1')
  assert.equal(state.archivePhotos.value[0].caption, 'Keep this caption')
  assert.equal(state.archiveOpen.value, true)
  assert.equal(state.busy.value, false)
})

test('a successful trip deletion clears its archive draft before another trip becomes selected', async () => {
  let reads = 0, confirmations = 0
  const archives = []
  const { state } = fixture({
    listTrips: async () => ({ trips: ++reads === 1 ? [trip(1), trip(2)] : [trip(2)], hasMore: false }),
    deleteTrip: async () => {},
    archiveTripJournal: async (_token, id, input) => {
      archives.push({ id, content: input.content, photos: [...input.photos] })
      return { trip: { ...trip(id), journal_id: 10 }, alreadyArchived: false }
    },
  }, { confirm: () => { confirmations++; return true } })
  await state.login('tangwz')
  state.archiveOpen.value = true
  state.archiveContent.value = 'A memory belonging only to trip 1'
  state.archivePhotos.value = [{ id: 'photo-1', dataUrl: 'synthetic-photo', caption: 'Trip 1 photo' }]
  state.deleteTarget.value = 'trip'

  await state.removeSelected()

  assert.equal(confirmations, 1)
  assert.equal(state.selectedTrip.value.id, 2)
  assert.equal(state.archiveOpen.value, false)
  assert.equal(state.archiveContent.value, '')
  assert.equal(state.archivePhotos.value.length, 0)
  state.archiveOpen.value = true
  state.archiveContent.value = 'A separate memory for trip 2'
  await state.archiveTrip()
  assert.deepEqual(archives, [{ id: 2, content: 'A separate memory for trip 2', photos: [] }])
})

test('a failed trip deletion leaves its archive draft attached to the original trip', async () => {
  const { state } = fixture({
    listTrips: async () => ({ trips: [trip(1), trip(2)], hasMore: false }),
    deleteTrip: async () => { throw new Error('Synthetic deletion failed') },
  })
  await state.login('tangwz')
  state.archiveOpen.value = true
  state.archiveContent.value = 'Retain this draft after a failed deletion'
  state.archivePhotos.value = [{ id: 'photo-1', dataUrl: 'synthetic-photo', caption: 'Keep this photo' }]
  state.deleteTarget.value = 'trip'

  await state.removeSelected()

  assert.equal(state.selectedTrip.value.id, 1)
  assert.equal(state.archiveOpen.value, true)
  assert.equal(state.archiveContent.value, 'Retain this draft after a failed deletion')
  assert.equal(state.archivePhotos.value[0].caption, 'Keep this photo')
  assert.match(state.error.value, /Synthetic deletion failed/)
  assert.equal(state.busy.value, false)
})

test('successful checklist import applies the updated trip instead of treating its current generation as stale', async () => {
  let request
  const updated = { ...trip(1), version: 2, checklist: [{ id: 'item-1', content: 'Bring a camera', done: false, todo_id: 8 }] }
  const { state } = fixture({
    listTrips: async () => ({ trips: [trip(1)], hasMore: false }),
    importTripTodo: async (...args) => { request = args; return { trip: updated, alreadyImported: false } },
  })
  await state.login('tangwz')

  await state.importTodo('item-1')

  assert.deepEqual(request.slice(1), [1, 'item-1', 1])
  assert.equal(state.selectedTrip.value.version, 2)
  assert.equal(state.selectedTrip.value.checklist[0].todo_id, 8)
  assert.equal(state.notice.value, '已加入你的想做的事')
  assert.equal(state.busy.value, false)
})

test('successful travel archive applies the updated trip and clears only the saved draft', async () => {
  let request
  const updated = { ...trip(1), version: 2, journal_id: 91 }
  const { state } = fixture({
    listTrips: async () => ({ trips: [trip(1)], hasMore: false }),
    archiveTripJournal: async (...args) => { request = args; return { trip: updated, alreadyArchived: false } },
  })
  await state.login('tangwz')
  state.archiveOpen.value = true
  state.archiveBook.value = 'album'
  state.archiveContent.value = 'An evening beside the lake'
  state.archivePhotos.value = [{ id: 'photo-1', dataUrl: 'synthetic-photo', caption: 'Evening' }]

  await state.archiveTrip()

  assert.equal(request[1], 1)
  assert.equal(request[2].book, 'album')
  assert.equal(request[2].content, 'An evening beside the lake')
  assert.equal(request[2].photos[0].caption, 'Evening')
  assert.equal(state.selectedTrip.value.version, 2)
  assert.equal(state.selectedTrip.value.journal_id, 91)
  assert.equal(state.archiveOpen.value, false)
  assert.equal(state.archiveContent.value, '')
  assert.equal(state.archivePhotos.value.length, 0)
  assert.equal(state.notice.value, '旅行回忆已存入书架')
})

test('empty lists remain truthful and a network failure exposes a source-labelled retry without writes', async () => {
  let attempts = 0
  const { state, template } = fixture({ listTrips: async () => {
    if (++attempts === 1) throw new Error('Network unavailable')
    return { trips: [], hasMore: false }
  } })
  await state.login('tangwz')
  assert.equal(state.tripsLoaded.value, false)
  assert.equal(state.trips.value.length, 0)
  assert.match(state.tripReadFailure.value.message, /Network unavailable/)
  assert.match(template, /tripsLoaded && !linkedTrips\.length && !loading/)
  assert.match(template, /v-else-if="tripsLoaded && !loading && trips\.length === 0"/)
  assert.match(template, /placesLoaded && !filteredPlaces\.length && !loading/)
  assert.match(template, /v-else-if="placesLoaded && !loading && places\.length === 0"/)
  assert.match(template, /@click="retryRead"/)
  assert.match(template, /:role="readIssuePending \? undefined : 'alert'">\{\{ readIssue\.message \}\}/)

  await state.retryRead()

  assert.equal(attempts, 2)
  assert.equal(state.tripsLoaded.value, true)
  assert.equal(state.tripReadFailure.value, null)
  assert.match(state.tripReadStatus.value, /已读取 0 个行程/)
  assert.match(template, /role="status" aria-live="polite" aria-atomic="true"/)
})

test('failed trip pagination retains loaded rows, selection and the exact next-page retry', async () => {
  const offsets = []
  let pages = 0
  const focusTarget = { focused: false, focus() { this.focused = true } }
  const { state } = fixture({ listTrips: async (_token, offset) => {
    offsets.push(offset)
    if (offset === 1 && ++pages === 1) throw new Error('Older trips unavailable')
    return offset === 0
      ? { trips: [trip(1)], hasMore: true }
      : { trips: [trip(2)], hasMore: false }
  } }, { documentMock: { activeElement: null, body: {}, getElementById: (id) => id === 'trip-read-status' ? focusTarget : null } })
  await state.login('tangwz')
  const existingSelection = state.selectedTripId.value
  await state.loadTripList(true)

  assert.deepEqual(offsets, [0, 1])
  assert.deepEqual(Array.from(state.trips.value, (item) => item.id), [1])
  assert.equal(state.selectedTripId.value, existingSelection)
  assert.equal(state.tripReadFailure.value.more, true)
  assert.equal(focusTarget.focused, false, 'a still-visible retry button keeps keyboard focus')
  assert.match(state.tripReadStatus.value, /已读内容保留/)

  await state.retryRead()

  assert.equal(focusTarget.focused, false, 'focus is not stolen after a visitor activates retry with another input method')
  assert.deepEqual(offsets, [0, 1, 1])
  assert.deepEqual(Array.from(state.trips.value, (item) => item.id), [1, 2])
  assert.equal(state.tripReadFailure.value, null)
  assert.equal(state.tripsMore.value, false)
})

test('a failed place refresh preserves loaded entries and active filters until successful retry', async () => {
  let attempts = 0
  const original = place(1)
  const { state } = fixture({ listPlaces: async () => {
    if (++attempts === 1) return { places: [original], hasMore: false }
    if (attempts === 2) throw new Error('Places unavailable')
    return { places: [place(1, { city: 'Changed city' }), place(2, { city: '杭州' })], hasMore: false }
  } }, { documentMock: { activeElement: null, body: {}, getElementById: () => null } })
  state.tab.value = 'places'
  await state.login('tangwz')
  state.placesCity.value = 'Synthetic city'
  assert.match(state.placeReadStatus.value, /已读取 1 条足迹，当前显示 1 条/)

  state.placesCity.value = '杭州'
  await state.loadPlaceList()

  assert.equal(state.places.value[0].name, 'Place 1')
  assert.equal(state.placesCity.value, '杭州')
  assert.equal(state.filteredPlaces.value.length, 0)
  assert.equal(state.placeReadFailure.value.more, false)
  assert.match(state.placeReadStatus.value, /已读内容和筛选保留/)

  await state.retryRead()

  assert.equal(state.placesCity.value, '杭州')
  assert.deepEqual(state.places.value.map((item) => item.id), [1, 2])
  assert.equal(state.filteredPlaces.value.length, 1)
  assert.equal(state.placeReadFailure.value, null)
})

test('failed place detail retains the prior place and retry opens only the requested detail', async () => {
  const failedDetail = deferred()
  const recoveredDetail = deferred()
  let detailAttempts = 0
  let focusedId = null
  let activeElement = null
  const document = {
    body: {},
    get activeElement() { return activeElement },
    set activeElement(value) { activeElement = value },
    getElementById(id) { return ['place-detail-status', 'place-read-status'].includes(id) ? { focus() { focusedId = id; activeElement = this } } : null },
  }
  const { state } = fixture({
    listPlaces: async () => ({ places: [place(1), place(2)], hasMore: false }),
    getPlace: async (_token, id) => {
      if (id === 1) return place(id)
      if (++detailAttempts === 1) return failedDetail.promise
      return recoveredDetail.promise
    },
  }, { documentMock: document })
  state.tab.value = 'places'
  await state.login('tangwz')
  state.selectedPlace.value = place(1)
  const pending = state.openPlace(place(2))
  assert.equal(state.detailPending.value.id, 2)
  assert.match(state.detailReadStatus.value, /正在读取「Place 2」详情。仍显示「Place 1」/)
  failedDetail.reject(new Error('Detail unavailable'))
  await pending

  assert.equal(state.selectedPlace.value.id, 1)
  assert.equal(state.detailReadFailure.value.place.id, 2)
  assert.equal(state.detailReadStatus.value, '当前详情：「Place 1」。')
  assert.match(state.readIssue.value.message, /「Place 2」详情读取失败：Detail unavailable/)
  assert.doesNotMatch(state.detailReadStatus.value, /失败|重试/, 'read errors have one alert, not a second live announcement')
  assert.equal(focusedId, null, 'the failure leaves focus on the row action that invoked it')

  const retryTrigger = { isConnected: true, focus() {} }
  document.activeElement = retryTrigger
  const retrying = state.retryRead({ currentTarget: retryTrigger })
  assert.equal(state.detailPending.value.id, 2)
  assert.equal(state.detailReadFailure.value.place.id, 2, 'the retry action survives while the request is pending')
  assert.equal(state.readIssuePending.value, true)
  await state.retryRead({ currentTarget: retryTrigger })
  assert.equal(detailAttempts, 2, 'aria-disabled retry is also guarded against repeated activation')
  retryTrigger.isConnected = false
  document.activeElement = document.body
  recoveredDetail.resolve(place(2))
  await retrying

  assert.equal(focusedId, 'place-detail-status', 'a removed keyboard retry returns focus to the durable detail status')
  assert.equal(state.selectedPlace.value.id, 2)
  assert.equal(state.detailReadFailure.value, null)
  assert.equal(state.detailReadStatus.value, '当前详情：「Place 2」。')
})

for (const kind of ['plans', 'places']) {
  test(`${kind} retries stay focusable and preserve data across repeated failures and tab changes`, async () => {
    const request = deferred()
    let attempts = 0
    const api = kind === 'plans' ? 'listTrips' : 'listPlaces'
    const rows = kind === 'plans' ? 'trips' : 'places'
    const record = kind === 'plans' ? trip : place
    const statusId = kind === 'plans' ? 'trip-read-status' : 'place-read-status'
    const document = { body: {}, activeElement: null, getElementById: () => null }
    let focused = 0
    document.getElementById = (id) => id === statusId ? { focus() { focused++ } } : null
    const { state, template } = fixture({ [api]: async () => {
      if (++attempts === 1) return { [rows]: [record(1)], hasMore: true }
      if (attempts === 2) throw new Error('Older page unavailable')
      return request.promise
    } }, { documentMock: document })
    state.tab.value = kind
    await state.login('tangwz')
    const loadMore = () => kind === 'plans' ? state.loadTripList(true) : state.loadPlaceList(true)
    await loadMore()
    const failure = kind === 'plans' ? state.tripReadFailure : state.placeReadFailure
    assert.equal(failure.value.more, true)
    await state.changeTab('planner')
    await state.changeTab(kind)
    assert.equal(failure.value.more, true, 'switching tabs must not erase a retryable paging failure')
    assert.equal(attempts, 2)
    const trigger = { isConnected: true }
    document.activeElement = trigger
    const retry = state.retryRead({ currentTarget: trigger })
    assert.equal(failure.value.more, true, 'pending retry keeps the original control mounted')
    assert.equal(state.readIssuePending.value, true)
    await state.retryRead({ currentTarget: trigger })
    assert.equal(attempts, 3)
    request.reject(new Error('Still unavailable'))
    await retry
    assert.equal(failure.value.more, true)
    assert.equal(document.activeElement, trigger)
    assert.equal(focused, 0, 'a surviving retry keeps its focus after another failure')
    assert.deepEqual(Array.from(state[rows].value, (item) => item.id), [1])
    assert.match(template, /<span :role="readIssuePending \? undefined : 'alert'">\{\{ readIssue\.message \}\}<\/span>/)
    assert.match(template, /:aria-disabled="working \|\| tripEditor \|\| placeEditor \? 'true' : undefined" @click="retryRead"/)
  })

  test(`${kind} empty continuation pages remain retryable without advancing the source offset`, async () => {
    const api = kind === 'plans' ? 'listTrips' : 'listPlaces'
    const rows = kind === 'plans' ? 'trips' : 'places'
    const record = kind === 'plans' ? trip : place
    const offsets = []
    const { state } = fixture({ [api]: async (_token, offset) => {
      offsets.push(offset)
      if (offsets.length === 2) return { [rows]: [], hasMore: true }
      return { [rows]: [record(offset + 1)], hasMore: offsets.length === 1 }
    } })
    state.tab.value = kind
    await state.login('tangwz')
    if (kind === 'plans') await state.loadTripList(true)
    else await state.loadPlaceList(true)
    assert.equal(state.readIssue.value.more, true)
    assert.deepEqual(Array.from(state[rows].value, (item) => item.id), [1])
    await state.retryRead()
    assert.deepEqual(offsets, [0, 1, 1])
    assert.deepEqual(Array.from(state[rows].value, (item) => item.id), [1, 2])
    assert.equal(state.readIssue.value, null)
  })
}

test('terminal focus recovery never steals an intentionally moved focus or revives a locked session', async () => {
  const request = deferred()
  const body = {}
  const visitorTarget = {}
  let focused = 0
  const document = { body, activeElement: body, getElementById: () => ({ focus() { focused++ } }) }
  let attempts = 0
  const { state } = fixture({ listTrips: async () => {
    if (++attempts === 1) throw new Error('Initial read failed')
    return request.promise
  } }, { documentMock: document })
  await state.login('tangwz')
  const trigger = { isConnected: true }
  document.activeElement = trigger
  const retry = state.retryRead({ currentTarget: trigger })
  trigger.isConnected = false
  document.activeElement = visitorTarget
  request.resolve({ trips: [trip(1)], hasMore: false })
  await retry
  assert.equal(focused, 0)
  assert.equal(document.activeElement, visitorTarget)
  state.tripReadFailure.value = { message: 'Retry needed', more: false }
  state.lock()
  assert.equal(state.tripReadFailure.value, null)
  assert.equal(state.readIssue.value, null)
})

for (const kind of ['plans', 'places', 'detail']) {
  test(`${kind} late read results cannot restore errors, private content or focus after locking`, async () => {
    const request = deferred()
    let attempts = 0
    let focused = 0
    const trigger = { isConnected: true }
    const document = { body: {}, activeElement: trigger, getElementById: () => ({ focus() { focused++ } }) }
    const api = kind === 'plans' ? 'listTrips' : kind === 'places' ? 'listPlaces' : 'getPlace'
    const { state } = fixture({ [api]: async () => {
      if (++attempts === 1) throw new Error('Read failed')
      return request.promise
    } }, { documentMock: document })
    state.tab.value = kind === 'plans' ? 'plans' : 'places'
    await state.login('tangwz')
    if (kind === 'detail') {
      state.selectedPlace.value = place(0)
      state.detailReadFailure.value = { message: 'Read failed', place: place(1) }
    }
    const retry = state.retryRead({ currentTarget: trigger })
    trigger.isConnected = false
    document.activeElement = document.body
    state.handleError(new HttpError(401))
    if (kind === 'detail') request.resolve(place(1))
    else request.reject(new Error('Late failure'))
    await retry
    assert.equal(state.author.value, null)
    assert.equal(state.readIssue.value, null)
    assert.equal(state.trips.value.length, 0)
    assert.equal(state.places.value.length, 0)
    assert.equal(state.selectedPlace.value, null)
    assert.equal(focused, 0)
  })
}

test('tab selection and focus move before a cold list request settles', async () => {
  const firstPlaces = deferred()
  let active = null
  let reads = 0
  const tabButtons = {
    plans: { focus() { active = this } },
    places: { focus() { active = this } },
    planner: { focus() { active = this } },
  }
  const { state, template } = fixture({ listPlaces: async () => { reads++; return firstPlaces.promise } }, {
    documentMock: {
      activeElement: null, body: {},
      getElementById(id) { return tabButtons[id === 'trip-tab' ? 'plans' : id === 'place-tab' ? 'places' : 'planner'] },
    },
  })
  await state.login('tangwz')
  const pending = state.changeTab('places')
  assert.equal(state.tab.value, 'places')
  assert.equal(active, tabButtons.places, 'the selected tab receives focus on keyboard activation')
  assert.equal(reads, 1)
  assert.equal(state.loading.value, true)
  assert.match(template, /id="place-tab"[^>]*:aria-disabled=/)
  assert.doesNotMatch(template, /id="place-tab"[^>]*:disabled=/, 'pending reads must not blur the selected tab')
  await state.changeTab('plans')
  assert.equal(state.tab.value, 'places', 'pending tab interactions are guarded without disabling the focused node')
  firstPlaces.resolve({ places: [], hasMore: false })
  await pending
  assert.equal(state.placesLoaded.value, true)
  assert.equal(active, tabButtons.places)
})
