import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { createMemoryHistory, createRouter } from 'vue-router'
import * as metadata from '../src/lib/site-metadata.ts'
import * as resolver from '../src/lib/resolve-metadata.ts'

const module = { exports: {} }
const source = readFileSync(new URL('../functions/_middleware.ts', import.meta.url), 'utf8')
let upstreamFetch = globalThis.fetch
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, {
  module, exports: module.exports, Request, Response, Headers, URL, AbortSignal,
  fetch(...args) { return upstreamFetch(...args) },
  HTMLRewriter: class {
    on() { return this }
    transform(response) {
      assert.notEqual(response.body, null, 'HTML rewriting requires a response body')
      return response
    }
  },
  require(id) {
    if (id === '../src/lib/site-metadata') return metadata
    if (id === '../src/lib/resolve-metadata') return resolver
    throw new Error(`Unexpected middleware dependency: ${id}`)
  },
})

function directives(value) {
  assert.ok(value, 'policy response header must be present')
  return Object.fromEntries(value.split(';').map(part => part.trim().split(/\s+/)).filter(parts => parts[0])
    .map(([name, ...sources]) => [name, sources]))
}

async function response(path = '/', method = 'GET') {
  return module.exports.onRequest({
    request: new Request(`https://www.tangwz.cn${path}`, { method }), env: {},
    next: async (request) => new Response(request.method === 'HEAD' ? null : '<!doctype html><title>Site</title>', {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    }),
  })
}

async function sitemapResponse(method = 'GET') {
  return module.exports.onRequest({
    request: new Request('https://www.tangwz.cn/sitemap.xml', { method }), env: {},
    next: async () => { throw new Error('Sitemap requests must be proxied before asset handling') },
  })
}

const routeParityRouter = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: '/', name: 'home', component: {} },
    { path: '/blog', name: 'blog', component: {} },
    { path: '/blog/:slug', name: 'blog-post', component: {} },
    { path: '/love', name: 'love', component: {} },
    { path: '/:pathMatch(.*)*', name: 'not-found', component: {} },
  ],
})

test('HTML responses allow the Cloudflare base and versioned beacon without opening arbitrary scripts', async () => {
  const policy = directives((await response()).headers.get('Content-Security-Policy-Report-Only'))
  assert.deepEqual(policy['script-src'], [
    "'self'", 'https://static.cloudflareinsights.com/beacon.min.js',
    'https://static.cloudflareinsights.com/beacon.min.js/',
  ])
  assert.deepEqual(policy['default-src'], ["'self'"])
  assert.deepEqual(policy['connect-src'], [
    "'self'", 'https://srv.tangwz.cn', 'https://geocoding-api.open-meteo.com',
    'https://api.open-meteo.com', 'https://v1.hitokoto.cn',
  ])
})

test('public, private and missing GET/HEAD HTML keep enforced protections and the same reporting policy', async () => {
  const expectedReporting = (await response()).headers.get('Content-Security-Policy-Report-Only')
  for (const [path, status] of [['/', 200], ['/admin', 200], ['/missing-policy-check', 404]]) {
    for (const method of ['GET', 'HEAD']) {
      const result = await response(path, method)
      assert.equal(result.status, status)
      assert.deepEqual(directives(result.headers.get('Content-Security-Policy')), {
        'base-uri': ["'self'"], 'object-src': ["'none'"], 'frame-ancestors': ["'none'"],
      })
      assert.equal(result.headers.get('Content-Security-Policy-Report-Only'), expectedReporting)
      assert.equal(result.headers.get('X-Content-Type-Options'), 'nosniff')
      if (method === 'HEAD') assert.equal(await result.text(), '')
    }
  }
})

test('Pages status agrees with case-insensitive client routes and optional single trailing slash', async () => {
  for (const [path, expectedStatus] of [
    ['/BLOG', 200],
    ['/lOvE/', 200],
    ['/blog//', 404],
    ['/blog///', 404],
  ]) {
    assert.equal(routeParityRouter.resolve(path).name === 'not-found' ? 404 : 200, expectedStatus, `client route ${path}`)
    const result = await response(path)
    assert.equal(result.status, expectedStatus, `Pages route ${path}`)
    if (expectedStatus === 404) assert.equal(result.headers.get('X-Robots-Tag'), 'noindex, nofollow')
  }
})

test('mixed-case published article routes preserve the canonical slug and no-store HTML policy', async () => {
  const originalFetch = globalThis.fetch
  try {
    globalThis.fetch = async (input) => {
      assert.equal(String(input), 'https://srv.tangwz.cn/api/posts/CaseSensitive')
      return Response.json({ post: { status: 'published', title: 'Case-sensitive slug', summary: 'Summary' } })
    }
    for (const method of ['GET', 'HEAD']) {
      const result = await response('/BlOg/CaseSensitive', method)
      assert.equal(result.status, 200)
      assert.equal(result.headers.get('Cache-Control'), 'no-store')
      if (method === 'HEAD') assert.equal(await result.text(), '')
    }
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('build metadata is blocked before a static response or SPA fallback can expose it', async () => {
  for (const path of ['/.vite/manifest.json', '/.vite/', '/assets/.vite/manifest.json', '/%2evite/manifest.json', '/assets/index.js.map', '/assets/index.js%2emap']) {
    for (const method of ['GET', 'HEAD', 'POST']) {
      const result = await module.exports.onRequest({
        request: new Request(`https://www.tangwz.cn${path}`, { method }), env: {},
        next: async () => { throw new Error('Private metadata reached the asset handler') },
      })
      assert.equal(result.status, 404, `${method} ${path}`)
      assert.equal(result.headers.get('Cache-Control'), 'no-store')
      assert.equal(result.headers.get('X-Robots-Tag'), 'noindex, nofollow')
      assert.equal(await result.text(), '')
    }
  }
})

test('PWA manifests and regular static assets remain public', async () => {
  for (const path of ['/manifest.webmanifest', '/assets/index.js']) {
    const result = await module.exports.onRequest({
      request: new Request(`https://www.tangwz.cn${path}`), env: {},
      next: async () => new Response('public asset', { headers: { 'Content-Type': 'application/octet-stream' } }),
    })
    assert.equal(result.status, 200)
    assert.equal(await result.text(), 'public asset')
  }
})

test('static asset HEAD preserves GET metadata without returning its body', async () => {
  const headers = { 'Content-Type': 'application/octet-stream', 'Content-Length': '12', ETag: '"test-asset"' }
  const result = await module.exports.onRequest({
    request: new Request('https://static.test/assets/index.js', { method: 'HEAD' }), env: {},
    next: async (request) => new Response(request.method === 'HEAD' ? null : 'public asset', { headers }),
  })
  assert.equal(result.status, 200)
  for (const [name, value] of Object.entries(headers)) assert.equal(result.headers.get(name), value)
  assert.equal(result.body, null)
})

test('static 304 responses preserve validators without HTML rewriting', async () => {
  const headers = { 'Content-Type': 'text/css', ETag: '"asset-validator"', 'Cache-Control': 'public, max-age=300' }
  const result = await module.exports.onRequest({
    request: new Request('https://static.test/assets/site.css', { headers: { 'If-None-Match': '"asset-validator"' } }),
    env: {},
    next: async request => request.headers.get('If-None-Match') === headers.ETag
      ? new Response(null, { status: 304, headers })
      : new Response('body {}', { headers }),
  })
  assert.equal(result.status, 304)
  for (const [name, value] of Object.entries(headers)) assert.equal(result.headers.get(name), value)
  assert.equal(result.body, null)
})

test('sitemap upstream failures and timeouts return retryable 502 responses', async () => {
  const originalFetch = upstreamFetch
  try {
    for (const failure of [
      async (_url, init) => {
        assert.equal(init.signal.aborted, false)
        throw new DOMException('The operation timed out', 'TimeoutError')
      },
      async () => new Response(null, { status: 503 }),
    ]) {
      upstreamFetch = failure
      const result = await sitemapResponse()
      assert.equal(result.status, 502)
      assert.equal(result.headers.get('Cache-Control'), 'no-store')
      assert.equal(result.headers.get('Retry-After'), '60')
      assert.equal(await result.text(), '')
    }
  } finally {
    upstreamFetch = originalFetch
  }
})

test('sitemap body interruptions and oversized responses return retryable 502 responses', async () => {
  const originalFetch = upstreamFetch
  try {
    upstreamFetch = async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('<urlset>'))
        controller.error(new Error('Upstream body interrupted'))
      },
    }))
    const interrupted = await sitemapResponse()
    assert.equal(interrupted.status, 502)
    assert.equal(interrupted.headers.get('Cache-Control'), 'no-store')
    assert.equal(interrupted.headers.get('Retry-After'), '60')
    assert.equal(await interrupted.text(), '')

    upstreamFetch = async () => new Response(new Uint8Array(1_000_001))
    const oversized = await sitemapResponse()
    assert.equal(oversized.status, 502)
    assert.equal(oversized.headers.get('Cache-Control'), 'no-store')
    assert.equal(oversized.headers.get('Retry-After'), '60')
    assert.equal(await oversized.text(), '')
  } finally {
    upstreamFetch = originalFetch
  }
})

test('sitemap GET buffers the successful body and keeps the public response headers', async () => {
  const originalFetch = upstreamFetch
  try {
    upstreamFetch = async () => new Response('<urlset/>', {
      headers: { 'Content-Type': 'application/xml', 'X-Upstream': 'kept' },
    })
    const result = await sitemapResponse()
    assert.equal(result.status, 200)
    assert.equal(result.headers.get('Content-Type'), 'application/xml; charset=utf-8')
    assert.equal(result.headers.get('Cache-Control'), 'public, max-age=300')
    assert.equal(result.headers.get('X-Content-Type-Options'), 'nosniff')
    assert.equal(result.headers.get('X-Upstream'), 'kept')
    assert.equal(await result.text(), '<urlset/>')
  } finally {
    upstreamFetch = originalFetch
  }
})

test('sitemap HEAD is proxied upstream as HEAD and returns no body', async () => {
  const originalFetch = upstreamFetch
  let upstreamRequest
  try {
    upstreamFetch = async (input, init) => {
      upstreamRequest = { url: String(input), method: init?.method, signal: init?.signal }
      return new Response(null, { headers: { 'Content-Type': 'application/xml' } })
    }
    const result = await sitemapResponse('HEAD')
    assert.equal(result.status, 200)
    assert.equal(upstreamRequest.url, 'https://srv.tangwz.cn/sitemap.xml')
    assert.equal(upstreamRequest.method, 'HEAD')
    assert.ok(upstreamRequest.signal)
    assert.equal(upstreamRequest.signal.aborted, false)
    assert.equal(result.headers.get('Content-Type'), 'application/xml; charset=utf-8')
    assert.equal(await result.text(), '')
  } finally {
    upstreamFetch = originalFetch
  }
})
