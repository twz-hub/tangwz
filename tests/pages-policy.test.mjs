import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import * as metadata from '../src/lib/site-metadata.ts'
import * as resolver from '../src/lib/resolve-metadata.ts'

const module = { exports: {} }
const source = readFileSync(new URL('../functions/_middleware.ts', import.meta.url), 'utf8')
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, {
  module, exports: module.exports, Request, Response, Headers, URL, AbortSignal,
  HTMLRewriter: class {
    on() { return this }
    transform(response) { return response }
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
    next: async () => new Response('<!doctype html><title>Site</title>', {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    }),
  })
}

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
