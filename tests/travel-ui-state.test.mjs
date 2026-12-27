import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const require = createRequire(import.meta.url)
const { descriptor } = parse(readFileSync(new URL('../src/views/TravelView.vue', import.meta.url), 'utf8'))
const componentScript = compileScript(descriptor, { id: 'travel-state-test' })
const compilerOptions = { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
const compiled = ts.transpileModule(componentScript.content, { compilerOptions }).outputText
const template = ts.transpileModule(compileTemplate({
  source: descriptor.template.content, filename: 'TravelView.vue', id: 'travel-state-test',
  compilerOptions: { bindingMetadata: componentScript.bindings },
}).code, {
  compilerOptions,
}).outputText

class HttpError extends Error {
  constructor(status) { super('Synthetic request failed'); this.status = status }
}

function fixture(api = {}, { confirm = () => true, query = {}, getElementById = () => null } = {}) {
  const storage = new Map()
  const module = { exports: {} }
  const document = { activeElement: null, getElementById }
  const travel = {
    listTrips: async () => ({ trips: [], hasMore: false }),
    listPlaces: async () => ({ places: [], hasMore: false }),
    buildTravelShareCardData: () => null,
    buildTravelShareText: () => '',
    ...api,
  }
  const mocks = {
    vue: { ...vue, onMounted() {}, onBeforeUnmount() {} },
    'vue-router': { onBeforeRouteLeave() {}, useRoute: () => ({ query }) },
    '@/lib/api': { coupleCheckAuth: async (token) => token === 'lixq' ? 'lixq' : 'tangwz' },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null) },
    '@/lib/couple-travel': travel,
    '@/lib/travel-story': { buildTravelStorySlides: () => [] },
    '@/utils': {
      HttpError, imageFilesFrom: () => [], fileToPhotoDataUrl: async () => '',
      safeStorage: { get: (key) => storage.get(key), set: (key, value) => storage.set(key, value), remove: (key) => storage.delete(key) },
    },
    '@/utils/travelOfflinePack': { downloadTravelOfflinePack() {} },
  }
  vm.runInNewContext(compiled, {
    module, exports: module.exports,
    require: (name) => name in mocks ? mocks[name] : name.endsWith('.vue') ? {} : require(name),
    window: { confirm, addEventListener() {}, removeEventListener() {} },
    document, AbortController, crypto, console, Error,
  })
  const state = module.exports.default.setup({}, { expose() {} })
  return { state, storage, document }
}

function focusable(document, name) {
  return Object.freeze({
    name,
    isConnected: true,
    focus() { document.activeElement = this },
  })
}

const trip = (id) => ({
  id, title: `Trip ${id}`, destination: 'Synthetic city', start_date: '2026-11-21', end_date: '2026-11-22',
  status: 'completed', itinerary: [], checklist: [], author: 'tangwz', journal_id: null, version: 1,
})
function renderControl(state, matches) {
  const module = { exports: {} }
  vm.runInNewContext(template, {
    module, exports: module.exports,
    require: () => ({ ...vue, withDirectives: node => node, resolveComponent: name => name }),
  })
  const visit = node => {
    if (!node || typeof node !== 'object') return undefined
    if (matches(node)) return node
    if (Array.isArray(node.children)) {
      for (const child of node.children) {
        const found = visit(child)
        if (found) return found
      }
    }
  }
  return visit(module.exports.render({}, [], {}, vue.proxyRefs(state)))
}

test('switching from the photo wall loads trips and focuses the plans tab', async () => {
  const reads = []
  const focused = []
  const { state } = fixture({
    listPlaces: async () => { reads.push('places'); return { places: [], hasMore: false } },
    listTrips: async () => { reads.push('trips'); return { trips: [trip(1)], hasMore: false } },
  }, {
    query: { view: 'places' },
    getElementById: id => ({ focus: () => { focused.push(id) } }),
  })
  await state.login('test-token')
  assert.deepEqual(reads, ['places'])
  const wall = renderControl(state, node => node.type === state.TravelPhotoWall)
  assert.equal(typeof wall?.props?.onSwitchToPlans, 'function')
  wall.props['onUpdate:linkedCity']('Synthetic city')
  await wall.props.onSwitchToPlans()
  assert.equal(state.tab.value, 'plans')
  assert.deepEqual(reads, ['places', 'trips'])
  assert.deepEqual(focused, ['trip-tab'])
  assert.ok(renderControl(state, node => node.type === 'h3' && node.children === 'Trip 1'))
})

test('a failed checklist activation prevents the native toggle and keeps the confirmed state', async () => {
  let rejectUpdate
  const update = new Promise((_, reject) => { rejectUpdate = reject })
  const source = { ...trip(1), checklist: [{ id: 'bag-1', content: 'Pack a bag', done: false }] }
  const { state } = fixture({
    listTrips: async () => ({ trips: [source], hasMore: false }),
    updateTrip: async () => update,
  })
  await state.login('test-token')
  const checkbox = renderControl(state, node => node.type === 'input' && node.props?.type === 'checkbox')
  assert.equal(typeof checkbox?.props?.onClick, 'function')
  let prevented = false
  checkbox.props.onClick({ preventDefault: () => { prevented = true } })
  rejectUpdate(new Error('Synthetic checklist conflict'))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(prevented, true)
  assert.equal(state.selectedTrip.value.checklist[0].done, false)
  assert.match(state.error.value, /Synthetic checklist conflict/)
})

test('repeated checklist clicks while a write is pending issue only one update', async () => {
  let updates = 0
  let finishUpdate
  const pending = new Promise(resolve => { finishUpdate = resolve })
  const source = { ...trip(1), checklist: [{ id: 'bag-1', content: 'Pack a bag', done: false }] }
  const { state } = fixture({
    listTrips: async () => ({ trips: [source], hasMore: false }),
    updateTrip: async () => { updates++; return pending },
  })
  await state.login('test-token')
  const checkbox = renderControl(state, node => node.type === 'input' && node.props?.type === 'checkbox')
  checkbox.props.onClick({ preventDefault() {} })
  checkbox.props.onClick({ preventDefault() {} })
  assert.equal(updates, 1)
  finishUpdate({ ...source, version: 2, checklist: [{ ...source.checklist[0], done: true }] })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(state.selectedTrip.value.checklist[0].done, true)
})

for (const action of ['import', 'archive']) {
  const isArchive = action === 'archive'
  const apiMethod = isArchive ? 'archiveTripJournal' : 'importTripTodo'
  const invoke = state => isArchive ? state.archiveTrip() : state.importTodo('packing')
  const source = { ...trip(1), checklist: [{ id: 'packing', content: 'Pack a bag', done: false }] }
  const saved = { ...source, version: 2, journal_id: isArchive ? 18 : null,
    checklist: [{ ...source.checklist[0], todo_id: isArchive ? null : 51 }] }
  const response = alreadyDone => ({ trip: saved, [isArchive ? 'alreadyArchived' : 'alreadyImported']: alreadyDone })

  for (const alreadyDone of [false, true]) {
    const scenario = isArchive && alreadyDone
      ? 'preserves its unconfirmed draft when the trip is already archived'
      : `applies its current-session ${alreadyDone ? 'idempotent' : 'new'} acknowledgement`
    test(`${action} ${scenario}`, async () => {
      const requests = []
      const { state } = fixture({
        listTrips: async () => ({ trips: [source], hasMore: false }),
        [apiMethod]: async (...args) => { requests.push(args); return response(alreadyDone) },
      })
      await state.login('test-travel-token')
      if (isArchive) {
        state.archiveOpen.value = true
        state.archiveContent.value = 'Keep this travel memory'
        state.archivePhotos.value = [{ id: 'photo-1', dataUrl: 'synthetic-photo', caption: 'Riverside' }]
      }

      await invoke(state)

      assert.equal(requests.length, 1)
      assert.equal(requests[0][0], 'test-travel-token')
      assert.equal(requests[0][1], 1)
      if (isArchive) {
        assert.equal(requests[0][2].version, 1)
        assert.equal(requests[0][2].content, 'Keep this travel memory')
        assert.equal(requests[0][2].photos[0].caption, 'Riverside')
        assert.equal(state.selectedTrip.value.journal_id, 18)
        assert.equal(state.archiveOpen.value, alreadyDone)
        assert.equal(state.archiveContent.value, alreadyDone ? 'Keep this travel memory' : '')
        assert.equal(state.archivePhotos.value.length, alreadyDone ? 1 : 0)
        if (alreadyDone) {
          assert.equal(state.archivePhotos.value[0].caption, 'Riverside')
          const submit = renderControl(state, node => node.type === 'button' && node.children === '存入书架')
          assert.equal(submit?.props?.disabled, true)
          const closeDraft = renderControl(state, node => node.type === 'button' && node.children === '收起草稿')
          assert.equal(typeof closeDraft?.props?.onClick, 'function')
          closeDraft.props.onClick()
          assert.equal(state.archiveOpen.value, false)
          const reopenDraft = renderControl(state, node => node.type === 'button' && node.children === '继续编辑草稿')
          assert.equal(typeof reopenDraft?.props?.onClick, 'function')
          reopenDraft.props.onClick()
          assert.equal(state.archiveOpen.value, true)
          await invoke(state)
          assert.equal(requests.length, 1)
        }
      } else {
        assert.equal(requests[0][2], 'packing')
        assert.equal(requests[0][3], 1)
        assert.equal(state.selectedTrip.value.checklist[0].todo_id, 51)
      }
      assert.equal(state.selectedTrip.value.version, 2)
      assert.equal(state.notice.value, isArchive
        ? alreadyDone ? '这个行程已存入书架，本次没有写入，草稿仍留在本页。' : '旅行回忆已存入书架'
        : alreadyDone ? '这项已经加入想做的事' : '已加入你的想做的事')
      assert.equal(state.busy.value, false)
    })
  }

  for (const reauthenticate of [false, true]) {
    test(`${action} ignores an old acknowledgement after ${reauthenticate ? 'reauthentication' : 'authentication expiry'}`, async () => {
      let finishAction, reads = 0
      const pendingResponse = new Promise(resolve => { finishAction = resolve })
      const refreshed = { ...source, title: 'Current session trip', version: 10 }
      const { state } = fixture({
        listTrips: async () => ({ trips: [++reads === 1 ? source : refreshed], hasMore: false }),
        [apiMethod]: () => pendingResponse,
      })
      await state.login('tangwz')
      if (isArchive) {
        state.archiveOpen.value = true
        state.archiveContent.value = 'Keep the unacknowledged draft'
      }
      const pending = invoke(state)
      state.handleError(new HttpError(401))
      if (reauthenticate) await state.login('tangwz')
      const before = JSON.stringify({ trips: state.trips.value, content: state.archiveContent.value, open: state.archiveOpen.value })

      finishAction(response(false))
      await pending

      assert.equal(JSON.stringify({ trips: state.trips.value, content: state.archiveContent.value, open: state.archiveOpen.value }), before)
      assert.equal(state.author.value, reauthenticate ? 'tangwz' : null)
      assert.equal(state.notice.value, '')
      assert.equal(state.busy.value, false)
    })
  }

  test(`${action} retains its current trip and archive draft when the write fails`, async () => {
    const { state } = fixture({
      listTrips: async () => ({ trips: [source], hasMore: false }),
      [apiMethod]: async () => { throw new Error('Synthetic travel write failed') },
    })
    await state.login('tangwz')
    if (isArchive) {
      state.archiveOpen.value = true
      state.archiveContent.value = 'Retain this failed archive'
    }

    await invoke(state)

    assert.equal(state.selectedTrip.value.version, 1)
    assert.equal(state.selectedTrip.value.journal_id, null)
    if (isArchive) {
      assert.equal(state.archiveContent.value, 'Retain this failed archive')
      assert.equal(state.archiveOpen.value, true)
    }
    assert.match(state.error.value, /Synthetic travel write failed/)
    assert.equal(state.notice.value, '')
    assert.equal(state.busy.value, false)
  })
}

test('locked Trips view constrains the shell and aligns the Memories shortcut with its lock card', () => {
  const template = descriptor.template.content
  const style = `${descriptor.styles.map((item) => item.content).join('\n')}\n${readFileSync(new URL('../src/views/TravelView.css', import.meta.url), 'utf8')}`
  assert.match(template, /class="travel-page" :class="\{ 'is-locked': !author \}"/)
  assert.match(template, /class="travel-heading"/)
  assert.match(style, /\.travel-page\.is-locked \.travel-container\s*\{[^}]*max-width:\s*440px/)
  assert.match(style, /\.travel-page\.is-locked \.travel-heading\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/)
  assert.match(style, /\.travel-page\.is-locked \.travel-heading > div:first-child\s*\{[^}]*display:\s*none/)
  assert.match(style, /\.travel-page\.is-locked \.travel-header-actions\s*\{[^}]*justify-content:\s*flex-start/)
  assert.match(style, /\.travel-page\.is-locked \.travel-header-actions a\s*\{[^}]*border:\s*1px solid/)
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

test('locking or expiring the session clears transient travel previews and share options', async () => {
  const setupPreview = state => {
    state.posterOpen.value = true
    state.shareCardOpen.value = true
    state.storyState.value = { title: 'Synthetic story', slides: [] }
    state.shareTemplate.value = 'markdown'
    state.shareIncludeItinerary.value = true
    state.shareIncludeChecklist.value = true
    state.shareNote.value = 'Transient note'
  }

  const locked = fixture({ listTrips: async () => ({ trips: [trip(1)], hasMore: false }) })
  await locked.state.login('tangwz')
  setupPreview(locked.state)
  locked.state.lock()
  assert.equal(locked.state.posterOpen.value, false)
  assert.equal(locked.state.shareCardOpen.value, false)
  assert.equal(locked.state.storyState.value, null)
  assert.equal(locked.state.shareTemplate.value, 'summary')
  assert.equal(locked.state.shareIncludeItinerary.value, true)
  assert.equal(locked.state.shareIncludeChecklist.value, false)
  assert.equal(locked.state.shareNote.value, '')

  const expired = fixture({ listTrips: async () => ({ trips: [trip(1)], hasMore: false }) })
  await expired.state.login('tangwz')
  setupPreview(expired.state)
  expired.state.handleError(new HttpError(401))
  assert.equal(expired.state.posterOpen.value, false)
  assert.equal(expired.state.shareCardOpen.value, false)
  assert.equal(expired.state.storyState.value, null)
  assert.equal(expired.state.shareTemplate.value, 'summary')
  assert.equal(expired.state.shareIncludeItinerary.value, true)
  assert.equal(expired.state.shareIncludeChecklist.value, false)
  assert.equal(expired.state.shareNote.value, '')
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

test('a retained archive draft can reopen after another tab archived the trip and moved it back to planning', async () => {
  const completed = { ...trip(1), status: 'completed' }
  const archived = { ...completed, status: 'planning', version: 3, journal_id: 18 }
  const { state } = fixture({
    listTrips: async () => ({ trips: [completed], hasMore: false }),
    archiveTripJournal: async () => ({ trip: archived, journal_id: 18, alreadyArchived: true }),
  })
  await state.login('test-travel-token')
  state.archiveOpen.value = true
  state.archiveContent.value = 'Draft from this tab'
  await state.archiveTrip()

  assert.equal(state.selectedTrip.value.status, 'planning')
  const closeDraft = renderControl(state, node => node.type === 'button' && node.children === '收起草稿')
  assert.equal(typeof closeDraft?.props?.onClick, 'function')
  closeDraft.props.onClick()
  assert.equal(state.archiveOpen.value, false)
  const reopenDraft = renderControl(state, node => node.type === 'button' && node.children === '继续编辑草稿')
  assert.equal(typeof reopenDraft?.props?.onClick, 'function')
  reopenDraft.props.onClick()
  assert.equal(state.archiveOpen.value, true)
  assert.equal(state.archiveContent.value, 'Draft from this tab')
  const submit = renderControl(state, node => node.type === 'button' && node.children === '存入书架')
  assert.equal(submit?.props?.disabled, true)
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

test('travel dialogs focus their close control and return focus when closed', async () => {
  const { state, document } = fixture({ listTrips: async () => ({ trips: [trip(1)], hasMore: false }) })
  const posterOpener = focusable(document, 'poster-opener')
  const posterClose = focusable(document, 'poster-close')
  const shareOpener = focusable(document, 'share-opener')
  const shareClose = focusable(document, 'share-close')

  await state.login('tangwz')
  state.posterCloseButton.value = posterClose
  document.activeElement = posterOpener
  await state.openPoster()
  assert.equal(document.activeElement?.name, posterClose.name)
  const posterDialog = renderControl(state, node => node.props?.role === 'dialog' && node.props?.['aria-label'] === '旅行足迹海报')
  assert.equal(typeof posterDialog?.props?.onKeydown, 'function')
  posterDialog.props.onKeydown({ key: 'Escape' })
  assert.equal(state.posterOpen.value, false)
  assert.equal(document.activeElement?.name, posterOpener.name)

  state.shareCloseButton.value = shareClose
  document.activeElement = shareOpener
  await state.openShareCard()
  assert.equal(document.activeElement?.name, shareClose.name)
  const shareDialog = renderControl(state, node => node.props?.role === 'dialog' && node.props?.['aria-label'] === '旅行分享卡')
  assert.equal(typeof shareDialog?.props?.onKeydown, 'function')
  shareDialog.props.onKeydown({ key: 'Escape' })
  assert.equal(state.shareCardOpen.value, false)
  assert.equal(document.activeElement?.name, shareOpener.name)
})
