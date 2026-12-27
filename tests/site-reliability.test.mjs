import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { readFileSync } from 'node:fs'
import { restoreDrill } from '../scripts/db-backup.mjs'
import { pageMetadata, articleMetadata, errorMetadata, metadataFields } from '../src/lib/site-metadata.ts'
import { sanitizeTelemetry, diagnosticRoute } from '../src/lib/telemetry-data.ts'
import { receiveTelemetry } from '../worker/src/telemetry.ts'
import { verifyAndRemoveHandoff } from '../scripts/credential-handoff.mjs'
import { resolveMetadata } from '../src/lib/resolve-metadata.ts'

test('edge metadata distinguishes missing, draft and unavailable articles without forwarding credentials', async () => {
  let outgoing
  const published = await resolveMetadata('/blog/example', 'https://api.test', async (url, options) => {
    outgoing = { url, options }
    return Response.json({ post: { status: 'published', title: 'Article <safe>', summary: 'Summary' } })
  })
  assert.equal(published.status, 200)
  assert.equal(published.title, 'Article <safe> · Blog')
  assert.equal(outgoing.url, 'https://api.test/api/posts/example')
  assert.deepEqual(outgoing.options.headers, { Accept: 'application/json' })
  assert.equal(outgoing.options.redirect, 'manual')
  assert.equal((await resolveMetadata('/blog/redirect', 'https://api.test', async () => new Response(null, { status: 302, headers: { Location: 'https://other.test' } }))).status, 503)
  assert.equal((await resolveMetadata('/blog/missing', 'https://api.test', async () => new Response(null, { status: 404 }))).status, 404)
  assert.equal((await resolveMetadata('/blog/draft', 'https://api.test', async () => Response.json({ post: { status: 'draft' } }))).status, 404)
  assert.equal((await resolveMetadata('/blog/offline', 'https://api.test', async () => { throw new Error('offline') })).status, 503)
  assert.equal((await resolveMetadata('/blog/broken', 'https://api.test', async () => new Response('oops'))).status, 503)
  assert.equal((await resolveMetadata('/blog/%zz', 'https://api.test')).status, 404)
})

test('metadata separates public, private, unknown and unavailable pages', () => {
  assert.equal(pageMetadata('/blog/').status, 200)
  assert.equal(pageMetadata('/unknown').status, 404)
  assert.equal(pageMetadata('/admin/love').noindex, true)
  assert.equal(pageMetadata('/todos').noindex, true)
  for (const path of ['/trips', '/memories']) {
    assert.equal(pageMetadata(path).status, 200)
    assert.equal(pageMetadata(path).noindex, true)
  }
  const post = articleMetadata('/blog/example', { title: 'An article', summary: 'Its summary' })
  assert.equal(metadataFields(post)['og:url'], 'https://www.tangwz.cn/blog/example')
  assert.equal(metadataFields(post)['og:type'], 'article')
  assert.equal(errorMetadata('/blog/example', 503).status, 503)
  assert.equal(errorMetadata('/blog/example', 404).noindex, true)
})

test('diagnostics discard private data, query parameters and arbitrary text', () => {
  const event = sanitizeTelemetry({ kind: 'error', code: 'TypeError', route: '/blog/private-title?token=secret#private', release: 'abc.123', source: 'at https://site.test/assets/index-ABC.js:1:30?token=secret', message: 'private', token: 'secret', stack: 'private' })
  assert.deepEqual(event, { kind: 'error', code: 'TypeError', route: '/blog/:slug', release: 'abc.123', source: '/assets/index-ABC.js:1:30' })
  assert.equal(diagnosticRoute('/admin?token=secret'), '/other')
  assert.equal(sanitizeTelemetry({ ...event, code: 'private message' }), null)
  assert.equal(sanitizeTelemetry({ ...event, kind: 'vital', code: 'LCP', value: Infinity }), null)
})

test('telemetry validates origin, bounded body and rate limiter before logging', async () => {
  const make = (body, origin = 'https://site.test') => new Request('https://api.test/api/telemetry', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body })
  assert.equal((await receiveTelemetry(make('{}', 'https://other.test'), 'https://site.test')).status, 403)
  assert.equal((await receiveTelemetry(make('x'.repeat(2100)), 'https://site.test')).status, 413)
  assert.equal((await receiveTelemetry(make('{}'), 'https://site.test', { limit: async () => ({ success: false }) })).status, 429)
  assert.equal((await receiveTelemetry(make('{}'), 'https://site.test')).status, 400)
  const wrongType = make('{}')
  wrongType.headers.set('Content-Type', 'application/jsonp')
  assert.equal((await receiveTelemetry(wrongType, 'https://site.test')).status, 415)
  const old = console.info
  const logs = []
  console.info = (value) => logs.push(value)
  try {
    const duplicate = make('{"kind":"api","code":"network","code":"timeout","route":"/","release":"test"}')
    assert.equal((await receiveTelemetry(duplicate, 'https://site.test')).status, 400)
    assert.equal(logs.length, 0)
    const response = await receiveTelemetry(make(JSON.stringify({ kind: 'api', code: 'http-503', route: '/blog?secret=x', release: 'abc', secret: 'hidden' })), 'https://site.test')
    assert.equal(response.status, 204)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    assert.equal(logs.length, 1)
    assert.ok(!logs[0].includes('secret'))
    assert.ok(!logs[0].includes('hidden'))
  } finally { console.info = old }
})

test('credential handoff is removed only after verification succeeds', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'credential-handoff-'))
  const file = path.join(directory, 'handoff.txt')
  await writeFile(file, 'placeholder')
  try {
    await assert.rejects(verifyAndRemoveHandoff(file, async () => { throw new Error('verification failed') }), /verification failed/)
    assert.equal(await readFile(file, 'utf8'), 'placeholder')
    await verifyAndRemoveHandoff(file, async () => {})
    await assert.rejects(readFile(file), { code: 'ENOENT' })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('backup restore drill validates schema and reconstructs actual records', () => {
  const schema = readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8')
  const counts = restoreDrill(schema + "\nINSERT INTO guestbook(nickname,content,created_at) VALUES ('test','preserved',1);")
  assert.equal(counts.guestbook, 1)
  assert.equal(counts.posts, 0)
  assert.throws(() => restoreDrill('CREATE TABLE unrelated(id INTEGER);'), /Missing required table/)
  assert.throws(() => restoreDrill(schema + 'INVALID SQL;'))
})
