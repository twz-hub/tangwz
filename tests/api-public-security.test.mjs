import assert from 'node:assert/strict'
import { timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import worker from '../worker/src/index.ts'

Object.defineProperty(crypto.subtle, 'timingSafeEqual', {
  value: (a, b) => timingSafeEqual(new Uint8Array(a), new Uint8Array(b)),
  configurable: true,
})

const schema = readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8')

function fixture(t) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(schema)
  t.after(() => sqlite.close())
  const queries = []
  const cache = new Map()
  globalThis.caches = { default: {
    async match(key) { return cache.get(key.url)?.clone() },
    async put(key, response) { cache.set(key.url, response.clone()) },
    async delete(key) { return cache.delete(key.url) },
  } }
  const DB = {
    prepare(sql) {
      queries.push(sql)
      let parameters = {}
      return {
        bind(...values) {
          parameters = Object.fromEntries(values.map((value, i) => [`?${i + 1}`, value]))
          return this
        },
        async first() { return sqlite.prepare(sql).get(parameters) ?? null },
        async all() { return { results: sqlite.prepare(sql).all(parameters), success: true } },
        async run() {
          const result = sqlite.prepare(sql).run(parameters)
          return { success: true, meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) } }
        },
      }
    },
  }
  const env = {
    DB, ALLOWED_ORIGINS: 'https://site.test,https://other-site.test',
    ADMIN_TOKEN: 'synthetic-admin', TANGWZ_TOKEN: 'synthetic-tangwz', LIXQ_TOKEN: 'synthetic-lixq',
    DEVICE_TOKENS: 'tangwz-pc:synthetic-device', PUBLIC_IMG_BASE: 'https://images.test',
  }
  const request = async (path, options = {}) => {
    const pending = []
    const response = await worker.fetch(new Request(`https://api.test${path}`, options), env, {
      waitUntil(promise) { pending.push(promise) },
    })
    await Promise.all(pending)
    return response
  }
  return { sqlite, env, request, queries, cache }
}

test('anonymous guestbook rejects browser-simple media types without writing a message', async (t) => {
  const { request, sqlite } = fixture(t)
  const message = JSON.stringify({ nickname: 'Forged visitor', content: 'Cross-origin message' })
  for (const contentType of [undefined, 'text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x']) {
    const response = await request('/api/guestbook', {
      method: 'POST',
      headers: { Origin: 'https://unrelated.test', ...(contentType ? { 'Content-Type': contentType } : {}) },
      body: message,
    })
    assert.equal(response.status, 415, String(contentType))
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), null)
  }
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM guestbook').get().n, 0)
  const valid = await request('/api/guestbook', {
    method: 'POST', headers: { Origin: 'https://site.test', 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ nickname: 'Visitor', content: 'A normal message' }),
  })
  assert.equal(valid.status, 200)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM guestbook').get().n, 1)
})

test('JSON writes reject ambiguous keys without losing quoted text or sibling fields', async (context) => {
  const { request, sqlite, env } = fixture(context)
  env.TANGWZ_TOKEN = 'test-token-json'
  const post = body => request('/api/couple/todos', {
    method: 'POST', headers: { Authorization: `Bearer ${env.TANGWZ_TOKEN}`, 'Content-Type': 'application/json' }, body,
  })
  for (const body of [
    '{"content":"one","content":"two"}',
    '{"content":"one","cont\\u0065nt":"two"}',
    '{"content":"one","extra":[{"done":true,"done":false}]}',
    'null', 'true', '[]', '"text"',
  ]) {
    const response = await post(body)
    assert.equal(response.status, 400)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
  }
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM couple_todos').get().n, 0)
  const content = '正文: \\ "content": {"done":true} 🐾'
  const response = await post(JSON.stringify({ content, extra: [{ done: true }, { done: false }] }))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
  assert.equal(sqlite.prepare('SELECT content FROM couple_todos').get().content, content)
})

test('JSON writers require the exact JSON media type and reject malformed UTF-8 before writing', async (context) => {
  const { request, sqlite, env } = fixture(context)
  env.TANGWZ_TOKEN = 'test-token-media'
  const post = (type, body = Buffer.from('{"content":"Test message"}')) => request('/api/couple/todos', {
    method: 'POST', headers: { Authorization: `Bearer ${env.TANGWZ_TOKEN}`, 'Content-Type': type }, body,
  })
  for (const type of ['text/plain', 'application/jsonp', 'application/json-seq']) {
    assert.equal((await post(type)).status, 415)
  }
  const invalid = Buffer.concat([Buffer.from('{"content":"'), Buffer.of(0xff), Buffer.from('"}')])
  assert.equal((await post('application/json', invalid)).status, 400)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM couple_todos').get().n, 0)
  const valid = await post('Application/JSON; charset=UTF-8')
  assert.equal(valid.status, 200)
})

test('status caches public device data once across preview origins and arbitrary query strings', async (t) => {
  const { request, queries, cache } = fixture(t)
  for (const [index, origin] of [
    'https://first.tangwz.pages.dev', 'https://second.tangwz.pages.dev', 'https://third.tangwz.pages.dev',
    'https://site.test', 'https://other-site.test', 'https://unrelated.test', '',
  ].entries()) {
    const response = await request(`/api/status?cache-buster=${index}`, { headers: origin ? { Origin: origin } : {} })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin && origin !== 'https://unrelated.test' ? origin : null)
    assert.match(response.headers.get('Vary') ?? '', /Origin/i)
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=30')
    assert.deepEqual(await response.json(), { devices: [] })
  }
  assert.equal(queries.filter((sql) => /FROM devices/.test(sql)).length, 1)
  assert.equal(cache.size, 1)
  const stored = [...cache.values()][0]
  assert.equal(stored.headers.get('Access-Control-Allow-Origin'), null)
  assert.equal(stored.headers.get('Vary'), null)
})

test('heartbeat uses only the device bound to its token and validates its optional fields', async (t) => {
  const { request, sqlite } = fixture(t)
  const response = await request('/api/heartbeat', {
    method: 'POST', headers: { Authorization: 'Bearer synthetic-device', 'Content-Type': 'application/json' },
    body: JSON.stringify({ device_id: 'lixq-phone', author: 'lixq', battery: 82.7, charging: true }),
  })
  assert.equal(response.status, 200)
  const device = sqlite.prepare('SELECT device_id, author, battery, charging FROM devices').get()
  assert.deepEqual({ ...device }, { device_id: 'tangwz-pc', author: 'tangwz', battery: 83, charging: 1 })
  const invalid = await request('/api/heartbeat', {
    method: 'POST', headers: { Authorization: 'Bearer synthetic-device', 'Content-Type': 'application/json' },
    body: JSON.stringify({ battery: 'not-a-number' }),
  })
  assert.equal(invalid.status, 400)
  assert.equal(sqlite.prepare('SELECT battery FROM devices').get().battery, 83)
})

test('anonymous and invalid credentials cannot write protected public or device resources', async (t) => {
  const { request, sqlite, env } = fixture(t)
  let storageCalls = 0
  env.IMAGES = { async head() { storageCalls++; return null }, async put() { storageCalls++ } }
  for (const token of [null, 'invalid-synthetic-token']) {
    for (const [path, method] of [
      ['/api/heartbeat', 'POST'], ['/api/admin/posts', 'POST'], ['/api/upload', 'POST'],
      ['/api/site/settings', 'PUT'], ['/api/couple/profile', 'PUT'], ['/api/couple/moments', 'POST'],
      ['/api/couple/dates', 'POST'], ['/api/couple/wishes', 'POST'], ['/api/couple/todos', 'POST'],
      ['/api/guestbook/1', 'DELETE'],
    ]) {
      const response = await request(path, {
        method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: '{}',
      })
      assert.equal(response.status, 401, `${method} ${path}`)
      assert.equal(response.headers.get('Cache-Control'), 'no-store')
    }
  }
  for (const table of ['devices', 'posts', 'site_settings', 'couple_profile', 'couple_moments', 'couple_dates', 'couple_wishes', 'couple_todos']) {
    assert.equal(sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get().n, 0, table)
  }
  assert.equal(storageCalls, 0)
})

test('guestbook public output omits client IPs and unrelated credentials cannot delete entries', async (t) => {
  const { request, sqlite } = fixture(t)
  sqlite.prepare('INSERT INTO guestbook(nickname,content,ip,created_at) VALUES (?,?,?,?)')
    .run('Visitor', 'Public message', '192.0.2.74', 1)
  const list = await request('/api/guestbook?include_ip=true&fields=*')
  assert.equal(list.status, 200)
  const body = await list.text()
  assert.doesNotMatch(body, /192\.0\.2\.74|"ip"/)
  for (const token of ['synthetic-tangwz', 'synthetic-lixq', 'synthetic-device']) {
    const response = await request('/api/guestbook/1', { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })
    assert.equal(response.status, 401)
  }
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM guestbook').get().n, 1)
})

test('geo responses remain private and ignore forged geographic query parameters', async (t) => {
  const { request } = fixture(t)
  const response = await request('/api/geo?latitude=1&longitude=2&city=forged')
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
  assert.deepEqual(await response.json(), { city: '', latitude: null, longitude: null })
})

test('unsupported public and device methods do not mutate business records', async (t) => {
  const { request, sqlite } = fixture(t)
  for (const [path, method] of [
    ['/api/heartbeat', 'GET'], ['/api/heartbeat', 'PUT'], ['/api/status', 'DELETE'], ['/api/geo', 'POST'],
    ['/api/upload', 'PUT'], ['/api/guestbook', 'PUT'], ['/api/guestbook/1', 'POST'], ['/api/telemetry', 'GET'],
    ['/sitemap.xml', 'POST'],
  ]) {
    const response = await request(path, { method })
    assert.equal(response.status, 404, `${method} ${path}`)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
  }
  for (const table of ['devices', 'guestbook', 'posts']) {
    assert.equal(sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get().n, 0)
  }
})
