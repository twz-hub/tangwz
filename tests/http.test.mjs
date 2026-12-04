import assert from 'node:assert/strict'
import { test } from 'node:test'

import { fetchJson, HttpError, safeStorage } from '../src/utils.ts'

test('JSON requests preserve method, auth and headers', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://example.test/write')
    assert.equal(options.method, 'PUT')
    assert.equal(options.headers.get('Authorization'), 'Bearer test-only')
    assert.equal(options.headers.get('Accept'), 'application/json')
    assert.equal(options.body, '{"name":"test"}')
    return Response.json({ ok: true })
  })
  assert.deepEqual(await fetchJson('https://example.test/write', 100, {
    method: 'PUT',
    headers: { Authorization: 'Bearer test-only' },
    body: '{"name":"test"}',
  }), { ok: true })
})

test('JSON requests preserve an explicit cache mode for frequently refreshed public data', async (t) => {
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.equal(options.cache, 'no-store')
    return Response.json({ devices: [] })
  })
  assert.deepEqual(await fetchJson('https://example.test/status', 100, { cache: 'no-store' }), { devices: [] })
})

test('HTTP failures retain status and API message', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'slow down' }, { status: 429 }))
  await assert.rejects(fetchJson('https://example.test'), (error) =>
    error instanceof HttpError && error.status === 429 && error.message === 'slow down')
})

test('HTML success responses cannot masquerade as a JSON API', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('<html>SPA fallback</html>'))
  await assert.rejects(fetchJson('https://example.test'), /无效数据/)
})

test('timeout aborts the pending request with a useful error', async (t) => {
  t.mock.method(globalThis, 'fetch', (_url, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true })
  }))
  await assert.rejects(fetchJson('https://example.test', 5), /请求超时/)
})

test('caller cancellation is not mislabeled as a timeout', async (t) => {
  const controller = new AbortController()
  t.mock.method(globalThis, 'fetch', (_url, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true })
  }))
  const pending = fetchJson('https://example.test', 1000, { signal: controller.signal })
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
})

test('already cancelled callers never receive a successful response', async (t) => {
  const controller = new AbortController()
  controller.abort()
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    options.signal.throwIfAborted()
    return Response.json({ ok: true })
  })
  await assert.rejects(fetchJson('https://example.test', 100, { signal: controller.signal }), {
    name: 'AbortError',
  })
})

test('storage restrictions do not interrupt editing or login', (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new DOMException('blocked', 'SecurityError') },
  })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
  assert.equal(safeStorage.get('test'), null)
  assert.equal(safeStorage.set('test', 'value'), false)
  assert.doesNotThrow(() => safeStorage.remove('test'))
})
