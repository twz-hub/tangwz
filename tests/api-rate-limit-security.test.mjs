import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import worker from '../worker/src/index.ts'

function minuteClock(t) {
  let now = Date.UTC(2026, 11, 4, 4, 12, 10)
  t.mock.method(Date, 'now', () => now)
  return (milliseconds) => { now += milliseconds }
}

function fixture(t, beforeFirst) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec('CREATE TABLE rate_limit(key TEXT PRIMARY KEY, bucket INTEGER NOT NULL, count INTEGER NOT NULL)')
  t.after(() => sqlite.close())
  const metrics = { queries: 0, rowChanges: 0 }
  const DB = {
    prepare(sql) {
      let parameters = {}
      return {
        bind(...values) {
          parameters = Object.fromEntries(values.map((value, i) => [`?${i + 1}`, value]))
          return this
        },
        async first() {
          assert.match(sql, /rate_limit/, 'the unknown API path must not access business tables')
          if (beforeFirst) await beforeFirst(parameters)
          metrics.queries++
          const before = sqlite.prepare('SELECT total_changes() AS n').get().n
          const result = sqlite.prepare(sql).get(parameters) ?? null
          metrics.rowChanges += sqlite.prepare('SELECT total_changes() AS n').get().n - before
          return result
        },
        async run() {
          assert.match(sql, /rate_limit/, 'the unknown API path must not access business tables')
          metrics.queries++
          const before = sqlite.prepare('SELECT total_changes() AS n').get().n
          sqlite.prepare(sql).run(parameters)
          metrics.rowChanges += sqlite.prepare('SELECT total_changes() AS n').get().n - before
          return { meta: { changes: sqlite.prepare('SELECT changes() AS n').get().n } }
        },
      }
    },
  }
  const env = { DB, ALLOWED_ORIGINS: 'https://site.test' }
  const request = (ip = '192.0.2.40', token = 'intentionally-invalid') => worker.fetch(new Request('https://api.test/api/does-not-exist', {
    headers: { Authorization: `Bearer ${token}`, 'CF-Connecting-IP': ip },
  }), env, { waitUntil() {} })
  return { sqlite, env, request, metrics }
}

test('saturated auth buckets stop at thirty row changes and denied retries avoid D1', async (t) => {
  minuteClock(t)
  const { sqlite, request, metrics } = fixture(t)
  const statuses = []
  for (let index = 0; index < 80; index++) statuses.push((await request()).status)
  assert.equal(statuses.filter((status) => status === 404).length, 30)
  assert.equal(statuses.filter((status) => status === 429).length, 50)
  assert.equal(metrics.queries, 32, 'one retention cleanup plus the first denied request discovering saturation; subsequent retries use its cache')
  assert.equal(metrics.rowChanges, 30)
  assert.equal(sqlite.prepare('SELECT count FROM rate_limit').get().count, 30)
  const denied = await request()
  assert.equal(denied.status, 429)
  assert.equal(denied.headers.get('Cache-Control'), 'no-store')
  assert.equal(denied.headers.get('Retry-After'), '60')
  assert.equal(metrics.queries, 32)
})

test('parallel auth requests share the atomic database cap before the local denial cache fills', async (t) => {
  minuteClock(t)
  const { sqlite, request, metrics } = fixture(t)
  const responses = await Promise.all(Array.from({ length: 80 }, () => request()))
  assert.equal(responses.filter((response) => response.status === 404).length, 30)
  assert.equal(responses.filter((response) => response.status === 429).length, 50)
  assert.equal(metrics.rowChanges, 30)
  assert.equal(sqlite.prepare('SELECT count FROM rate_limit').get().count, 30)
  assert.ok(metrics.queries <= 81, 'one retention cleanup plus at most one admission query per request')
  const queriesAfterRace = metrics.queries
  assert.equal((await request()).status, 429)
  assert.equal(metrics.queries, queriesAfterRace)
})

test('a cached rejection is isolated by database binding and client IP rather than bearer token', async (t) => {
  minuteClock(t)
  const first = fixture(t)
  const second = fixture(t)
  for (let index = 0; index < 31; index++) await first.request()
  assert.equal(first.metrics.queries, 32)
  assert.equal((await first.request('192.0.2.40', 'a-different-invalid-token')).status, 429)
  assert.equal(first.metrics.queries, 32, 'rotating an invalid token cannot escape the cached IP rejection')
  assert.equal((await first.request('192.0.2.41')).status, 404)
  assert.equal(first.metrics.queries, 33)
  assert.equal((await second.request()).status, 404)
  assert.equal(second.metrics.queries, 2)
  assert.equal(second.sqlite.prepare('SELECT count FROM rate_limit').get().count, 1)
})

test('a new minute invalidates local rejection and resets the saturated row atomically', async (t) => {
  const advance = minuteClock(t)
  const { sqlite, request, metrics } = fixture(t)
  for (let index = 0; index < 31; index++) await request()
  const oldBucket = sqlite.prepare('SELECT bucket FROM rate_limit').get().bucket
  assert.equal(metrics.queries, 32)
  advance(60_000)
  assert.equal((await request()).status, 404)
  assert.equal(metrics.queries, 34, 'bucket roll runs one retention cleanup plus the admission query')
  assert.equal(metrics.rowChanges, 31)
  const row = sqlite.prepare('SELECT bucket, count FROM rate_limit').get()
  assert.equal(row.bucket, oldBucket + 1)
  assert.equal(row.count, 1)
  for (let index = 0; index < 29; index++) assert.equal((await request()).status, 404)
  assert.equal((await request()).status, 429)
  assert.equal(sqlite.prepare('SELECT count FROM rate_limit').get().count, 30)
})

test('an empty rate-limit RETURNING result fails closed even without a cached rejection', async (t) => {
  minuteClock(t)
  const { sqlite, request, metrics } = fixture(t)
  const bucket = Math.floor(Date.now() / 60_000)
  sqlite.prepare('INSERT INTO rate_limit(key,bucket,count) VALUES (?,?,?)').run('auth:192.0.2.40', bucket, 30)
  const response = await request()
  assert.equal(response.status, 429)
  assert.equal(metrics.queries, 2, 'one retention cleanup plus the admission query')
  assert.equal(metrics.rowChanges, 0)
  assert.equal(sqlite.prepare('SELECT count FROM rate_limit').get().count, 30)
})

test('missing D1 rate-limit rows never default to an allowed request', async (t) => {
  minuteClock(t)
  const { env, request } = fixture(t)
  let queries = 0
  env.DB = { prepare() { return { bind() { return this }, async first() { queries++; return undefined }, async run() { queries++ } } } }
  const response = await request()
  assert.equal(response.status, 429)
  assert.equal(queries, 2, 'one retention cleanup plus the admission query')
  assert.equal((await request()).status, 429)
  assert.equal(queries, 2)
})

test('telemetry saturates at ten writes without consuming the separate auth bucket', async (t) => {
  minuteClock(t)
  t.mock.method(console, 'info', () => {})
  const { sqlite, env, request, metrics } = fixture(t)
  const statuses = []
  for (let index = 0; index < 35; index++) {
    const response = await worker.fetch(new Request('https://api.test/api/telemetry', {
      method: 'POST',
      headers: { Origin: 'https://site.test', 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.40' },
      body: JSON.stringify({ kind: 'error', route: '/', release: 'security-test', code: 'TypeError' }),
    }), env, { waitUntil() {} })
    statuses.push(response.status)
  }
  assert.equal(statuses.filter((status) => status === 204).length, 10)
  assert.equal(statuses.filter((status) => status === 429).length, 25)
  assert.equal(metrics.queries, 12, 'one retention cleanup plus eleven admission queries')
  assert.equal(metrics.rowChanges, 10)
  assert.equal(sqlite.prepare("SELECT count FROM rate_limit WHERE key='tel:192.0.2.40'").get().count, 10)
  assert.equal((await request()).status, 404)
  assert.equal(metrics.queries, 13)
  assert.equal(sqlite.prepare("SELECT count FROM rate_limit WHERE key='auth:192.0.2.40'").get().count, 1)
})

test('a delayed old-minute request cannot roll back or clear the new D1 bucket', async (t) => {
  const advance = minuteClock(t)
  const oldBucket = Math.floor(Date.now() / 60_000)
  let release
  let reached
  const gate = new Promise((resolve) => { release = resolve })
  const waiting = new Promise((resolve) => { reached = resolve })
  const { sqlite, request } = fixture(t, async (parameters) => {
    if (parameters['?2'] === oldBucket) {
      reached()
      await gate
    }
  })
  sqlite.prepare('INSERT INTO rate_limit(key,bucket,count) VALUES (?,?,?)').run('auth:192.0.2.40', oldBucket, 29)
  const oldRequest = request()
  await waiting
  advance(60_000)
  try {
    assert.equal((await request()).status, 404)
  } finally { release() }
  assert.equal((await oldRequest).status, 429)
  assert.deepEqual({ ...sqlite.prepare('SELECT bucket,count FROM rate_limit').get() }, { bucket: oldBucket + 1, count: 1 })
  assert.equal((await request()).status, 404)
  assert.equal(sqlite.prepare('SELECT count FROM rate_limit').get().count, 2)
})

test('the local rejection cache evicts old keys at its fixed capacity without reopening D1 admission', async (t) => {
  minuteClock(t)
  const { sqlite, request, metrics } = fixture(t)
  const bucket = Math.floor(Date.now() / 60_000)
  const insert = sqlite.prepare('INSERT INTO rate_limit(key,bucket,count) VALUES (?,?,30)')
  const ips = Array.from({ length: 2049 }, (_, index) => `2001:db8::${(index + 1).toString(16)}`)
  for (const ip of ips) insert.run(`auth:${ip}`, bucket)
  for (const ip of ips) assert.equal((await request(ip)).status, 429)
  assert.equal(metrics.queries, 2050, 'one retention cleanup plus one admission query per key')
  assert.equal(metrics.rowChanges, 0)
  assert.equal((await request(ips.at(-1))).status, 429)
  assert.equal(metrics.queries, 2050, 'the newest cached rejection should avoid D1')
  assert.equal((await request(ips[0])).status, 429)
  assert.equal(metrics.queries, 2051, 'the evicted oldest key must recheck the atomic database cap')
  assert.equal(metrics.rowChanges, 0)
  assert.equal(sqlite.prepare('SELECT max(count) AS n FROM rate_limit').get().n, 30)
})

test('stale rate-limit rows are cleaned on bucket roll while current and previous buckets stay', async (t) => {
  minuteClock(t)
  const { sqlite, request } = fixture(t)
  const bucket = Math.floor(Date.now() / 60_000)
  const insert = sqlite.prepare('INSERT INTO rate_limit(key,bucket,count) VALUES (?,?,1)')
  insert.run('auth:192.0.2.1', bucket - 5)
  insert.run('tel:192.0.2.2', bucket - 2)
  insert.run('auth:192.0.2.3', bucket - 1)
  insert.run('auth:192.0.2.4', bucket)
  assert.equal((await request()).status, 404)
  const keys = sqlite.prepare('SELECT key FROM rate_limit ORDER BY key').all().map((row) => row.key)
  assert.deepEqual(keys, ['auth:192.0.2.3', 'auth:192.0.2.4', 'auth:192.0.2.40'])
})
