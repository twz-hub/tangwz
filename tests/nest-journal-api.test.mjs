import assert from 'node:assert/strict'
import { timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import worker from '../worker/src/index.ts'

Object.defineProperty(crypto.subtle, 'timingSafeEqual', {
  value: (a, b) => timingSafeEqual(new Uint8Array(a), new Uint8Array(b)), configurable: true,
})

const schema = readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8')
const migration = readFileSync(new URL('../worker/migrations/0006_nest_journal.sql', import.meta.url), 'utf8')
const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5l0AAAAASUVORK5CYII='
const input = (patch = {}) => ({ book: 'diary', title: 'A day together', entry_date: '2026-11-19', mood: 'happy', content: 'Private journal text', photos: [], ...patch })

function fixture(t) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(schema)
  t.after(() => sqlite.close())
  const DB = {
    prepare(sql) {
      let parameters = {}
      return {
        bind(...args) { parameters = Object.fromEntries(args.map((value, i) => [`?${i + 1}`, value])); return this },
        async first() { return sqlite.prepare(sql).get(parameters) ?? null },
        async all() { return { results: sqlite.prepare(sql).all(parameters), success: true } },
        async run() { const result = sqlite.prepare(sql).run(parameters); return { success: true, meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) } } },
      }
    },
  }
  const env = { DB, ALLOWED_ORIGINS: 'https://site.test', ADMIN_TOKEN: 'test-admin', TANGWZ_TOKEN: 'test-tangwz', LIXQ_TOKEN: 'test-lixq', DEVICE_TOKENS: '' }
  const request = (path = '', { method = 'GET', body, token = 'test-tangwz', rawBody, headers = {} } = {}) => worker.fetch(new Request(`https://api.test/api/nest/journal${path}`, {
    method,
    headers: { Origin: 'https://site.test', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined || rawBody !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    ...(body !== undefined || rawBody !== undefined ? { body: rawBody ?? JSON.stringify(body) } : {}),
  }), env, { waitUntil() {} })
  const create = async (patch) => { const response = await request('', { method: 'POST', body: input(patch) }); assert.equal(response.status, 201); return (await response.json()).entry }
  return { sqlite, request, create }
}

test('all journal routes require authentication and keep responses private', async (t) => {
  const { request } = fixture(t)
  for (const [path, method] of [['', 'GET'], ['/1', 'GET'], ['', 'POST'], ['/1', 'PUT'], ['/1', 'DELETE']]) {
    const response = await request(path, { method, token: '', ...(method === 'POST' || method === 'PUT' || method === 'DELETE' ? { body: {} } : {}) })
    assert.equal(response.status, 401)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow')
  }
  const options = await request('', { method: 'OPTIONS', token: '', headers: { 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'authorization,content-type' } })
  assert.equal(options.status, 204)
  assert.equal(options.headers.get('Access-Control-Allow-Origin'), 'https://site.test')
  assert.match(options.headers.get('Access-Control-Allow-Methods'), /PUT/)
})

test('both authors read entries while only their creator can edit or delete', async (t) => {
  const { request, create } = fixture(t)
  const created = await create({ photos: [{ id: 'memory-1', dataUrl: pixel, caption: 'A photo' }] })
  assert.equal(created.author, 'tangwz')
  assert.equal(created.version, 1)
  const list = await request('?book=diary', { token: 'test-lixq' })
  assert.equal(list.status, 200)
  const page = await list.json()
  assert.equal(page.author, 'lixq')
  assert.equal(page.entries[0].photo_count, 1)
  assert.ok(!('photos' in page.entries[0]))
  assert.ok(!('content' in page.entries[0]))
  assert.equal((await (await request(`/${created.id}`, { token: 'test-lixq' })).json()).entry.photos[0].caption, 'A photo')
  for (const method of ['PUT', 'DELETE']) {
    const response = await request(`/${created.id}`, { method, token: 'test-lixq', body: { ...input(), version: 1 } })
    assert.equal(response.status, 403)
  }
  const changed = await request(`/${created.id}`, { method: 'PUT', body: { ...input({ title: 'Changed title' }), author: 'lixq', version: 1 } })
  assert.equal(changed.status, 200)
  const entry = (await changed.json()).entry
  assert.equal(entry.author, 'tangwz')
  assert.equal(entry.version, 2)
  assert.equal(entry.title, 'Changed title')
  assert.equal((await request(`/${created.id}`, { method: 'DELETE', body: { version: 2 } })).status, 200)
  assert.equal((await request(`/${created.id}`)).status, 404)
})

test('journal versions prevent stale saves and stale deletions', async (t) => {
  const { request, create } = fixture(t)
  const created = await create()
  const save = (version, title) => request(`/${created.id}`, { method: 'PUT', body: { ...input({ title }), version } })
  const concurrent = await Promise.all([save(1, 'First save'), save(1, 'Second save')])
  assert.deepEqual(concurrent.map((response) => response.status).sort(), [200, 409])
  assert.equal((await request(`/${created.id}`, { method: 'DELETE', body: { version: 1 } })).status, 409)
  assert.equal((await request(`/${created.id}`, { method: 'PUT', body: input() })).status, 400)
})

test('journal input validates dates, bounded text, photo data and empty pages before writing', async (t) => {
  const { sqlite, request } = fixture(t)
  const badInputs = [
    input({ book: 'other' }), input({ entry_date: '2026-02-30' }), input({ entry_date: '0000-01-01' }),
    input({ mood: 'secret arbitrary mood' }), input({ content: 'x'.repeat(12_001) }), input({ title: 'x'.repeat(121) }),
    input({ content: '', photos: [] }), input({ photos: Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, dataUrl: pixel, caption: '' })) }),
    input({ photos: [{ id: 'bad', dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+', caption: '' }] }),
    input({ photos: [{ id: 'bad', dataUrl: 'data:image/png;base64,SGVsbG8=', caption: '' }] }),
    input({ photos: [{ id: 'bad', dataUrl: 'https://images.test/private.jpg', caption: '' }] }),
    input({ photos: [{ id: 'same', dataUrl: pixel, caption: '' }, { id: 'same', dataUrl: pixel, caption: '' }] }),
    input({ photos: [{ id: 'caption', dataUrl: pixel, caption: 'x'.repeat(241) }] }),
  ]
  for (const body of badInputs) assert.equal((await request('', { method: 'POST', body })).status, 400)
  assert.equal((await request('', { method: 'POST', body: input(), headers: { 'Content-Length': '1800001' } })).status, 413)
  assert.equal((await request('', { method: 'POST', rawBody: '{' })).status, 400)
  assert.equal((await request('', { method: 'POST', rawBody: '[]' })).status, 400)
  const repeatedTitle = JSON.stringify(input()).replace('{', '{"title":"Earlier title",')
  assert.equal((await request('', { method: 'POST', rawBody: repeatedTitle, headers: { 'Content-Type': 'application/json' } })).status, 400)
  assert.equal((await request('', { method: 'POST', body: input(), headers: { 'Content-Type': 'text/plain' } })).status, 415)
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM nest_journal').get().count, 0)
})

test('journal list rejects repeated book and offset only after authentication', async (context) => {
  const { request } = fixture(context)
  assert.equal((await request('?book=daily&book=diary', { token: '' })).status, 401)
  for (const query of ['book=daily&book=diary', 'book=daily&book=daily', 'offset=0&offset=20', 'offset=0&offset=0']) {
    const response = await request(`?${query}`)
    assert.equal(response.status, 400, query)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    assert.match((await response.json()).error, /重复/)
  }
  const page = await request('?book=daily&offset=0&tag=a&tag=b')
  assert.equal(page.status, 200)
  assert.deepEqual((await page.json()).entries, [])
})

test('journal pagination has deterministic ordering and never includes photo bytes', async (t) => {
  const { sqlite, request } = fixture(t)
  const statement = sqlite.prepare('INSERT INTO nest_journal(book,title,entry_date,mood,content,photos,photo_count,author,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
  for (let i = 0; i < 22; i++) statement.run('daily', `Page ${i}`, '2026-11-19', '', 'Private body', JSON.stringify([{ id: 'p1', dataUrl: pixel, caption: '' }]), 1, 'tangwz', i, i)
  const page = await (await request('?book=daily')).json()
  assert.equal(page.entries.length, 20)
  assert.equal(page.hasMore, true)
  assert.equal(page.entries[0].id, 22)
  assert.ok(!JSON.stringify(page).includes('base64'))
  const last = await (await request('?book=daily&offset=20')).json()
  assert.equal(last.entries.length, 2)
  assert.equal(last.hasMore, false)
  assert.equal((await (await request('?book=album')).json()).entries.length, 0)
  assert.equal((await request('?book=other')).status, 400)
})

test('journal storage failures remain private and never expose SQL or submitted content', async (t) => {
  const { sqlite, request } = fixture(t)
  sqlite.exec('DROP TABLE nest_journal')
  const old = console.error
  const messages = []
  console.error = (...args) => messages.push(args.join(' '))
  try {
    for (const [path, method, body] of [['', 'GET'], ['/1', 'GET'], ['', 'POST', input()]]) {
      const response = await request(path, { method, ...(body ? { body } : {}) })
      assert.equal(response.status, 503)
      assert.equal(response.headers.get('Cache-Control'), 'no-store')
      assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow')
      assert.equal(response.headers.get('Retry-After'), '60')
      assert.ok(!(await response.text()).includes('nest_journal'))
    }
    assert.equal(messages.length, 3)
    assert.ok(messages.every((message) => message === 'Nest journal storage unavailable'))
  } finally { console.error = old }
})

test('journal pagination stops at its offset cap instead of repeating the final page', async (t) => {
  const { sqlite, request } = fixture(t)
  const statement = sqlite.prepare('INSERT INTO nest_journal(book,title,entry_date,author,created_at,updated_at) VALUES (?,?,?,?,?,?)')
  for (let i = 0; i < 10_022; i++) statement.run('daily', `Page ${i}`, '2026-11-19', 'tangwz', i, i)
  const beforeCap = await (await request('?book=daily&offset=9980')).json()
  assert.equal(beforeCap.entries.length, 20)
  assert.equal(beforeCap.hasMore, true)
  const capped = await (await request('?book=daily&offset=10000')).json()
  assert.equal(capped.entries.length, 20)
  assert.equal(capped.hasMore, false)
  const nonAligned = await (await request('?book=daily&offset=9995')).json()
  assert.equal(nonAligned.hasMore, false)
  const beyond = await request('?book=daily&offset=10020')
  assert.equal(beyond.status, 400)
  assert.equal(beyond.headers.get('Cache-Control'), 'no-store')
})

test('journal migration is idempotent and preserves existing records', () => {
  const sqlite = new DatabaseSync(':memory:')
  try {
    sqlite.exec(migration)
    sqlite.prepare('INSERT INTO nest_journal(book,title,entry_date,author,created_at,updated_at) VALUES (?,?,?,?,?,?)').run('diary', 'Kept', '2026-11-19', 'tangwz', 1, 1)
    sqlite.exec(migration)
    assert.equal(sqlite.prepare('SELECT title FROM nest_journal').get().title, 'Kept')
    assert.ok(sqlite.prepare("SELECT name FROM sqlite_master WHERE name='idx_nest_journal_book_date'").get())
  } finally { sqlite.close() }
})
