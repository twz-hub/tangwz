import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { receiveCoupleTravel } from '../worker/src/couple-travel.ts'

const schema = readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8')
const migration = readFileSync(new URL('../worker/migrations/0007_couple_travel.sql', import.meta.url), 'utf8')
const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg=='
const tripInput = (patch = {}) => ({
  title: 'A weekend together', destination: 'Hangzhou', start_date: '2026-11-21', end_date: '2026-11-23', status: 'planning',
  itinerary: [{ id: 'day-1', date: '2026-11-21', content: 'Walk by the lake' }],
  checklist: [{ id: 'packing-1', content: 'Bring the camera', done: false }], ...patch,
})
const placeInput = (patch = {}) => ({ name: 'Lakeside', city: 'Hangzhou', visited_on: '2026-11-21', note: 'A quiet afternoon', photos: [], ...patch })

function fixture(t) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  sqlite.exec(schema)
  t.after(() => sqlite.close())
  let queryCount = 0
  const DB = {
    prepare(sql) {
      queryCount++
      let parameters = {}
      const execute = () => {
        const statement = sqlite.prepare(sql)
        const result = statement.run(parameters)
        return { success: true, meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) } }
      }
      return {
        bind(...args) { parameters = Object.fromEntries(args.map((value, i) => [`?${i + 1}`, value])); return this },
        async first() { return sqlite.prepare(sql).get(parameters) ?? null },
        async all() { return { results: sqlite.prepare(sql).all(parameters), success: true } },
        async run() { return execute() },
        execute,
      }
    },
    async batch(statements) {
      sqlite.exec('BEGIN')
      try {
        const results = statements.map((statement) => statement.execute())
        sqlite.exec('COMMIT')
        return results
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  }
  const request = (path, { method = 'GET', author = 'tangwz', body, rawBody, headers = {} } = {}) => receiveCoupleTravel(new Request(`https://api.test/api/couple${path}`, {
    method,
    headers: { ...(body !== undefined || rawBody !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    ...(body !== undefined || rawBody !== undefined ? { body: rawBody ?? JSON.stringify(body) } : {}),
  }), DB, author, (data, status = 200) => Response.json(data, { status }))
  const createTrip = async (patch = {}, author = 'tangwz') => {
    const response = await request('/trips', { method: 'POST', author, body: tripInput(patch) })
    assert.equal(response.status, 201)
    return (await response.json()).trip
  }
  const createPlace = async (patch = {}, author = 'tangwz') => {
    const response = await request('/places', { method: 'POST', author, body: placeInput(patch) })
    assert.equal(response.status, 201)
    return (await response.json()).place
  }
  return {
    sqlite, DB, request, createTrip, createPlace,
    queryCount: () => queryCount,
    resetQueryCount: () => { queryCount = 0 },
  }
}

test('every travel endpoint requires authentication and marks all responses private', async (t) => {
  const { request } = fixture(t)
  for (const path of ['/trips', '/trips/1', '/trips/1/todos', '/trips/1/journal', '/places', '/places/1']) {
    const response = await request(path, { author: null })
    assert.equal(response.status, 401, path)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow')
    assert.equal(response.headers.get('Vary'), 'Origin, Authorization')
  }
})

test('a trip is shared and versioned while deletion stays with its creator', async (t) => {
  const { request, createTrip } = fixture(t)
  const trip = await createTrip()
  assert.equal(trip.author, 'tangwz')
  assert.equal(trip.version, 1)
  assert.equal(trip.checklist[0].todo_id, undefined)
  const listed = await (await request('/trips', { author: 'lixq' })).json()
  assert.equal(listed.author, 'lixq')
  assert.equal(listed.trips[0].itinerary[0].content, 'Walk by the lake')
  const update = await request(`/trips/${trip.id}`, { method: 'PUT', author: 'lixq', body: { ...tripInput({ destination: 'West lake' }), author: 'lixq', version: 1 } })
  assert.equal(update.status, 200)
  const changed = (await update.json()).trip
  assert.equal(changed.author, 'tangwz')
  assert.equal(changed.version, 2)
  assert.equal(changed.destination, 'West lake')
  assert.equal((await request(`/trips/${trip.id}`, { method: 'DELETE', author: 'lixq', body: { version: 2 } })).status, 403)
  assert.equal((await request(`/trips/${trip.id}`, { method: 'DELETE', body: { version: 1 } })).status, 409)
  assert.equal((await request(`/trips/${trip.id}`, { method: 'DELETE', body: { version: 2 } })).status, 200)
  assert.equal((await request(`/trips/${trip.id}`)).status, 404)
})

test('trip and place lists reject repeated offsets only after authentication', async (context) => {
  const { request } = fixture(context)
  for (const list of ['trips', 'places']) {
    const path = `/${list}?offset=0&offset=20`
    assert.equal((await request(path, { author: null })).status, 401)
    for (const query of ['offset=0&offset=20', 'offset=1&offset=1']) {
      const response = await request(`/${list}?${query}`)
      assert.equal(response.status, 400, `${list}: ${query}`)
      assert.equal(response.headers.get('Cache-Control'), 'no-store')
      assert.match((await response.json()).error, /重复/)
    }
    const page = await request(`/${list}?offset=0&tag=a&tag=b`)
    assert.equal(page.status, 200)
    assert.deepEqual((await page.json())[list], [])
  }
})

test('trip pages batch-load checklist links in one additional query', async (t) => {
  const { request, sqlite, queryCount, resetQueryCount } = fixture(t)
  const tripIds = []
  const insertTrip = sqlite.prepare(`INSERT INTO couple_trips
    (title, destination, start_date, end_date, status, itinerary, checklist, author, created_at, updated_at, version)
    VALUES (?, ?, ?, ?, 'completed', ?, ?, 'tangwz', ?, ?, 1)`)
  for (let index = 0; index < 22; index++) {
    const result = insertTrip.run(
      `Trip ${index + 1}`, 'Hangzhou', '2026-11-21', '2026-11-23',
      JSON.stringify([{ id: `day-${index}`, date: '2026-11-21', content: `Walk ${index}` }]),
      JSON.stringify([{ id: `item-${index}`, content: `Pack ${index}`, done: false }]),
      index, index,
    )
    tripIds.push(Number(result.lastInsertRowid))
  }
  const todo = sqlite.prepare('INSERT INTO couple_todos(content, done, author, created_at) VALUES (?, 0, ?, 0)')
    .run('Imported checklist item', 'lixq')
  sqlite.prepare('INSERT INTO couple_trip_todos(trip_id, item_id, todo_id, author, operation_id) VALUES (?, ?, ?, ?, ?)')
    .run(tripIds.at(-1), 'item-21', Number(todo.lastInsertRowid), 'lixq', 'operation-22')

  resetQueryCount()
  const response = await request('/trips', { author: 'lixq' })
  assert.equal(response.status, 200)
  const page = await response.json()
  assert.equal(queryCount(), 2)
  assert.equal(page.author, 'lixq')
  assert.equal(page.hasMore, true)
  assert.deepEqual(page.trips.map((trip) => trip.id), tripIds.slice(-20).reverse())
  assert.equal(page.trips[0].author, 'tangwz')
  assert.equal(page.trips[0].itinerary[0].content, 'Walk 21')
  assert.equal(page.trips[0].checklist[0].todo_id, Number(todo.lastInsertRowid))
  assert.equal('todo_id' in page.trips[1].checklist[0], false)
})

test('only one planning trip is created even by competing authors and version conflicts do not overwrite', async (t) => {
  const { request, createTrip } = fixture(t)
  const responses = await Promise.all([
    request('/trips', { method: 'POST', body: tripInput() }),
    request('/trips', { method: 'POST', author: 'lixq', body: tripInput({ title: 'A competing journey' }) }),
  ])
  assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409])
  const active = (await (await request('/trips')).json()).trips[0]
  const updates = await Promise.all([
    request(`/trips/${active.id}`, { method: 'PUT', body: { ...tripInput({ title: 'First change' }), version: 1 } }),
    request(`/trips/${active.id}`, { method: 'PUT', author: 'lixq', body: { ...tripInput({ title: 'Second change' }), version: 1 } }),
  ])
  assert.deepEqual(updates.map((response) => response.status).sort(), [200, 409])
  assert.equal((await request(`/trips/${active.id}`, { method: 'PUT', body: { ...tripInput({ status: 'completed' }), version: 2 } })).status, 200)
  const next = await createTrip({ title: 'Next outing' })
  assert.equal(next.status, 'planning')
  const list = await (await request('/trips')).json()
  assert.equal(list.trips[0].id, next.id)
})

test('trip input validates identifiers, dates, boolean states and bounds before writing', async (t) => {
  const { request, sqlite } = fixture(t)
  const bad = [
    tripInput({ title: ' ' }), tripInput({ destination: 'x'.repeat(161) }), tripInput({ status: 'active' }),
    tripInput({ start_date: '2026-02-30' }), tripInput({ start_date: '1899-01-01' }), tripInput({ end_date: '2026-11-20' }),
    tripInput({ end_date: '2028-11-23' }), tripInput({ checklist: [{ id: '../other', content: 'x', done: false }] }),
    tripInput({ checklist: [{ id: 'same', content: 'x', done: false }, { id: 'same', content: 'y', done: false }] }),
    tripInput({ checklist: [{ id: 'packing', content: 'x', done: 'false' }] }),
    tripInput({ itinerary: [{ id: 'day', date: '2026-11-24', content: 'Out of trip' }] }),
    tripInput({ itinerary: [{ id: 'day', date: '2026-11-21', content: 'x'.repeat(1001) }] }),
    tripInput({ checklist: Array.from({ length: 61 }, (_, index) => ({ id: String(index), content: 'Item', done: false })) }),
  ]
  for (const body of bad) assert.equal((await request('/trips', { method: 'POST', body })).status, 400)
  assert.equal((await request('/trips', { method: 'POST', body: tripInput(), headers: { 'Content-Length': '1800001' } })).status, 413)
  assert.equal((await request('/trips', { method: 'POST', body: tripInput(), headers: { 'Content-Type': 'text/plain' } })).status, 415)
  assert.equal((await request('/trips', { method: 'POST', rawBody: '[' })).status, 400)
  assert.equal((await request('/trips', { method: 'POST', rawBody: '[]' })).status, 400)
  const repeatedDone = JSON.stringify(tripInput()).replace('"done":false', '"done":true,"done":false')
  assert.equal((await request('/trips', { method: 'POST', rawBody: repeatedDone, headers: { 'Content-Type': 'application/json' } })).status, 400)
  assert.equal(sqlite.prepare('SELECT count(*) n FROM couple_trips').get().n, 0)
  for (const path of ['/trips?offset=-1', '/places?offset=10020', '/trips?offset=1.2']) assert.equal((await request(path)).status, 400)
  for (const path of ['/trips/0', '/trips/9007199254740992', '/trips/1/junk', '/places/1/todos']) assert.equal((await request(path)).status, 404)
})

test('importing a preparation item is atomic and idempotent across both authors', async (t) => {
  const { request, createTrip, sqlite } = fixture(t)
  const trip = await createTrip()
  const imported = await request(`/trips/${trip.id}/todos`, { method: 'POST', author: 'lixq', body: { item_id: 'packing-1', version: 1 } })
  assert.equal(imported.status, 200)
  const first = await imported.json()
  assert.equal(first.alreadyImported, false)
  assert.equal(first.trip.version, 2)
  assert.equal(first.trip.checklist[0].todo_id, first.todo_id)
  const todo = sqlite.prepare('SELECT * FROM couple_todos WHERE id=?').get(first.todo_id)
  assert.equal(todo.author, 'lixq')
  assert.equal(todo.content, 'Bring the camera')
  const again = await (await request(`/trips/${trip.id}/todos`, { method: 'POST', body: { item_id: 'packing-1', version: 1 } })).json()
  assert.equal(again.alreadyImported, true)
  assert.equal(again.todo_id, first.todo_id)
  assert.equal(again.trip.version, 2)
  assert.equal(sqlite.prepare('SELECT count(*) n FROM couple_todos').get().n, 1)
  assert.equal((await request(`/trips/${trip.id}/todos`, { method: 'POST', body: { item_id: 'absent', version: 2 } })).status, 404)
  assert.equal((await request(`/trips/${trip.id}/todos`, { method: 'POST', body: { item_id: 'packing-1' } })).status, 400)
})

test('an already imported preparation item returns a trip version that includes the import', async (t) => {
  const { request, createTrip, sqlite, DB } = fixture(t)
  const trip = await createTrip()
  let signalSnapshot
  const snapshotRead = new Promise((resolve) => { signalSnapshot = resolve })
  let releaseSnapshot
  const snapshotGate = new Promise((resolve) => { releaseSnapshot = resolve })
  t.after(() => releaseSnapshot())
  const prepare = DB.prepare.bind(DB)
  let holdNextTripRead = true
  t.mock.method(DB, 'prepare', (sql) => {
    const statement = prepare(sql)
    if (holdNextTripRead && sql === 'SELECT * FROM couple_trips WHERE id = ?1') {
      holdNextTripRead = false
      const first = statement.first.bind(statement)
      statement.first = async () => {
        const snapshot = await first()
        signalSnapshot()
        await snapshotGate
        return snapshot
      }
    }
    return statement
  })

  const delayedImport = request(`/trips/${trip.id}/todos`, {
    method: 'POST', author: 'lixq', body: { item_id: 'packing-1', version: trip.version },
  })
  await snapshotRead
  const firstImport = await request(`/trips/${trip.id}/todos`, {
    method: 'POST', body: { item_id: 'packing-1', version: trip.version },
  })
  assert.equal(firstImport.status, 200)
  const imported = await firstImport.json()
  assert.equal(imported.trip.version, 2)
  releaseSnapshot()

  const retry = await delayedImport
  assert.equal(retry.status, 200)
  const replay = await retry.json()
  assert.equal(replay.alreadyImported, true)
  assert.equal(replay.todo_id, imported.todo_id)
  assert.equal(replay.trip.checklist[0].todo_id, imported.todo_id)
  assert.equal(replay.trip.version, imported.trip.version)
  assert.equal(sqlite.prepare('SELECT count(*) n FROM couple_todos').get().n, 1)
  const save = await request(`/trips/${trip.id}`, {
    method: 'PUT', author: 'lixq', body: { ...tripInput({ title: 'Ready for our trip' }), version: replay.trip.version },
  })
  assert.equal(save.status, 200)
  assert.equal((await save.json()).trip.version, 3)
})

test('competing imports create one todo and failed link creation rolls back every row', async (t) => {
  const { request, createTrip, sqlite } = fixture(t)
  const trip = await createTrip()
  const attempts = await Promise.all([
    request(`/trips/${trip.id}/todos`, { method: 'POST', body: { item_id: 'packing-1', version: 1 } }),
    request(`/trips/${trip.id}/todos`, { method: 'POST', author: 'lixq', body: { item_id: 'packing-1', version: 1 } }),
  ])
  assert.deepEqual(attempts.map((response) => response.status), [200, 200])
  assert.equal(sqlite.prepare('SELECT count(*) n FROM couple_todos').get().n, 1)
  assert.equal(sqlite.prepare('SELECT version FROM couple_trips WHERE id=?').get(trip.id).version, 2)
  sqlite.exec('DELETE FROM couple_trip_todos; DELETE FROM couple_todos; CREATE TRIGGER fail_trip_link BEFORE INSERT ON couple_trip_todos BEGIN SELECT RAISE(ABORT, \'Private SQL data\'); END;')
  const original = console.error
  const logs = []
  console.error = (...args) => logs.push(args.join(' '))
  try {
    assert.equal((await request(`/trips/${trip.id}/todos`, { method: 'POST', body: { item_id: 'packing-1', version: 2 } })).status, 503)
    assert.equal(sqlite.prepare('SELECT count(*) n FROM couple_todos').get().n, 0)
    assert.equal(sqlite.prepare('SELECT count(*) n FROM couple_trip_todos').get().n, 0)
    assert.deepEqual(logs, ['Couple travel storage unavailable'])
  } finally { console.error = original }
})

test('a completed journey is archived once and stale or unfinished archives do not write', async (t) => {
  const { request, createTrip, sqlite } = fixture(t)
  const trip = await createTrip()
  const body = { version: 1, book: 'album', content: 'This is our trip memory', photos: [{ id: 'view', dataUrl: pixel, caption: 'View' }] }
  assert.equal((await request(`/trips/${trip.id}/journal`, { method: 'POST', body })).status, 409)
  const update = await request(`/trips/${trip.id}`, { method: 'PUT', body: { ...tripInput({ status: 'completed' }), version: 1 } })
  assert.equal(update.status, 200)
  assert.equal((await request(`/trips/${trip.id}/journal`, { method: 'POST', body })).status, 409)
  const attempts = await Promise.all([
    request(`/trips/${trip.id}/journal`, { method: 'POST', author: 'lixq', body: { ...body, version: 2 } }),
    request(`/trips/${trip.id}/journal`, { method: 'POST', body: { ...body, version: 2 } }),
  ])
  assert.deepEqual(attempts.map((response) => response.status), [200, 200])
  const [first, again] = await Promise.all(attempts.map((response) => response.json()))
  assert.equal(first.journal_id, again.journal_id)
  assert.equal(first.trip.version, 3)
  assert.equal(again.alreadyArchived, true)
  assert.equal(sqlite.prepare('SELECT count(*) n FROM nest_journal').get().n, 1)
  const page = sqlite.prepare('SELECT * FROM nest_journal').get()
  assert.equal(page.author, 'lixq')
  assert.equal(page.book, 'album')
  assert.equal(page.entry_date, '2026-11-23')
  assert.equal(JSON.parse(page.photos)[0].caption, 'View')
})

test('footprints are shared for reading but creator-only for mutation with private paginated summaries', async (t) => {
  const { request, createPlace } = fixture(t)
  const place = await createPlace({ photos: [{ id: 'view', dataUrl: pixel, caption: 'A view' }] })
  const response = await request('/places', { author: 'lixq' })
  const list = await response.json()
  assert.equal(list.author, 'lixq')
  assert.equal(list.places[0].photo_count, 1)
  assert.equal('photos' in list.places[0], false)
  assert.ok(!JSON.stringify(list).includes('base64'))
  const detail = await (await request(`/places/${place.id}`, { author: 'lixq' })).json()
  assert.equal(detail.place.photos[0].caption, 'A view')
  for (const method of ['PUT', 'DELETE']) assert.equal((await request(`/places/${place.id}`, { method, author: 'lixq', body: { ...placeInput(), version: 1 } })).status, 403)
  const changes = await Promise.all([
    request(`/places/${place.id}`, { method: 'PUT', body: { ...placeInput({ note: 'First' }), version: 1 } }),
    request(`/places/${place.id}`, { method: 'PUT', body: { ...placeInput({ note: 'Second' }), version: 1 } }),
  ])
  assert.deepEqual(changes.map((result) => result.status).sort(), [200, 409])
  assert.equal((await request(`/places/${place.id}`, { method: 'DELETE', body: { version: 1 } })).status, 409)
  assert.equal((await request(`/places/${place.id}`, { method: 'DELETE', body: { version: 2 } })).status, 200)
})

test('footprint validation rejects invalid photos and size while pagination is deterministic', async (t) => {
  const { request, sqlite, createPlace } = fixture(t)
  for (const body of [
    placeInput({ visited_on: '2026-02-30' }), placeInput({ note: 'x'.repeat(12001) }),
    placeInput({ photos: [{ id: 'p', dataUrl: 'https://example.com/photo.jpg', caption: '' }] }),
    placeInput({ photos: [{ id: 'p', dataUrl: 'data:image/png;base64,aGVsbG8=', caption: '' }] }),
    placeInput({ photos: [{ id: 'p', dataUrl: pixel, caption: 'x'.repeat(241) }] }),
    placeInput({ photos: [{ id: 'same', dataUrl: pixel, caption: '' }, { id: 'same', dataUrl: pixel, caption: '' }] }),
  ]) assert.equal((await request('/places', { method: 'POST', body })).status, 400)
  for (let i = 0; i < 22; i++) await createPlace({ name: `Place ${i}` })
  const first = await (await request('/places')).json()
  assert.equal(first.places.length, 20)
  assert.equal(first.hasMore, true)
  assert.equal(first.places[0].id, 22)
  const last = await (await request('/places?offset=20')).json()
  assert.equal(last.places.length, 2)
  assert.equal(last.hasMore, false)
  assert.equal(sqlite.prepare('SELECT count(*) n FROM couple_places').get().n, 22)
})

test('travel migration is additive and idempotent and storage failures have value-free diagnostics', async (t) => {
  const { sqlite, request, createTrip } = fixture(t)
  const trip = await createTrip()
  sqlite.exec(migration)
  sqlite.exec(migration)
  assert.equal(sqlite.prepare('SELECT title FROM couple_trips WHERE id=?').get(trip.id).title, trip.title)
  assert.ok(sqlite.prepare('SELECT name FROM sqlite_master WHERE name=\'idx_couple_trips_one_planning\'').get())
  sqlite.exec('DROP TABLE couple_trip_todos; DROP TABLE couple_trips;')
  const original = console.error
  const logs = []
  console.error = (...args) => logs.push(args.join(' '))
  try {
    const response = await request('/trips')
    assert.equal(response.status, 503)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    assert.equal(response.headers.get('Retry-After'), '60')
    assert.ok(!(await response.text()).includes('couple_trips'))
    assert.deepEqual(logs, ['Couple travel storage unavailable'])
  } finally { console.error = original }
})
