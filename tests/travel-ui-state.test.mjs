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

function fixture(api = {}, { confirm = () => true } = {}) {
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
    document: { getElementById: () => null }, AbortController, crypto, console, Error,
  })
  const state = module.exports.default.setup({}, { expose() {} })
  return { state, storage }
}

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

test('travel empty states are shown only after the matching list loaded successfully', async () => {
  const { state } = fixture({ listTrips: async () => { throw new Error('Network unavailable') } })
  await state.login('tangwz')
  assert.equal(state.tripsLoaded.value, false)
  assert.equal(state.trips.value.length, 0)
  assert.match(state.error.value, /Network unavailable/)
  assert.match(descriptor.template.content, /tripsLoaded && !linkedTrips\.length && !loading/)
  assert.match(descriptor.template.content, /v-else-if="tripsLoaded && !loading && trips\.length === 0"/)
  assert.match(descriptor.template.content, /placesLoaded && !filteredPlaces\.length && !loading/)
  assert.match(descriptor.template.content, /v-else-if="placesLoaded && !loading && places\.length === 0"/)
})
