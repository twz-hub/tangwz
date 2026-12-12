import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

const source = readFileSync(new URL('../src/lib/blog-subscription.ts', import.meta.url), 'utf8')
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

function load() {
  const module = { exports: {} }
  const unexpected = []
  const globals = Object.defineProperties({}, Object.fromEntries(
    ['fetch', 'XMLHttpRequest', 'WebSocket', 'localStorage', 'sessionStorage', 'navigator', 'window', 'document']
      .map(name => [name, { get() { unexpected.push(name); throw new Error(`Unexpected access: ${name}`) } }]),
  ))
  vm.runInNewContext(code, { ...globals, URL, JSON, Array, Object, String, RegExp, module, exports: module.exports })
  return { api: module.exports, unexpected }
}

function fakeStorage(initial = null) {
  let value = initial
  return {
    getItem(key) { assert.equal(key, 'tangwz:blog-subscription:v1'); return value },
    setItem(key, next) { assert.equal(key, 'tangwz:blog-subscription:v1'); value = next },
    get value() { return value },
  }
}

test('creates only fixed same-origin RSS or Atom summary feeds from valid page origins', () => {
  const { api } = load()
  const rss = api.createBlogSubscription('https://example.test:8443/blog/post?q=x#comments', 'rss', '我的博客')
  assert.deepEqual({ ...rss }, {
    format: 'rss', title: '我的博客', url: 'https://example.test:8443/feed.xml',
    type: 'application/rss+xml', htmlUrl: 'https://example.test:8443/blog', scope: 'recent40-summary',
  })
  const atom = api.createBlogSubscription('http://example.test/blog', 'atom')
  assert.equal(atom.url, 'http://example.test/atom.xml')
  assert.equal(atom.type, 'application/atom+xml')
  assert.equal(atom.title, '博客订阅')
  assert.equal(api.createBlogSubscription('https://u:p@example.test/blog'), null)
  assert.equal(api.createBlogSubscription('javascript:alert(1)'), null)
  assert.equal(api.createBlogSubscription('/blog'), null)
  assert.equal(api.createBlogSubscription('https://example.test', 'json'), null)
  assert.equal(api.createBlogSubscription(`https://example.test/${'x'.repeat(8200)}`), null)
})

test('OPML exports exactly the fixed same-origin feed and escapes XML metacharacters', () => {
  const { api } = load()
  const xml = api.createBlogSubscriptionOpml(
    'https://example.test/blog', 'atom', `A&B <notes> "quoted" 'title'`,
  )
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/)
  assert.match(xml, /<title>A&amp;B &lt;notes&gt; &quot;quoted&quot; &apos;title&apos;<\/title>/)
  assert.match(xml, /type="rss" xmlUrl="https:\/\/example\.test\/atom\.xml" htmlUrl="https:\/\/example\.test\/blog"/)
  const exportedUrls = [...xml.matchAll(/(?:xmlUrl|htmlUrl)="([^"]+)"/g)].map(match => match[1])
  assert.deepEqual(exportedUrls, ['https://example.test/atom.xml', 'https://example.test/blog'])
  assert.equal(api.createBlogSubscriptionOpml('https://user@example.test', 'rss', '<bad>'),
    null, 'credential-bearing origins cannot be exported')
  const long = api.createBlogSubscription('https://example.test', 'rss', 'x'.repeat(500))
  assert.equal(Array.from(long.title).length, 160)
})

test('serializes clipboard reservations across panel instances', () => {
  const { api } = load()
  assert.equal(api.acquireBlogSubscriptionClipboard(), true)
  assert.equal(api.acquireBlogSubscriptionClipboard(), false)
  api.releaseBlogSubscriptionClipboard()
  assert.equal(api.acquireBlogSubscriptionClipboard(), true)
  api.releaseBlogSubscriptionClipboard()
})

test('loads and saves only bounded, versioned namespaced preferences with honest outcomes', () => {
  const { api } = load()
  const storage = fakeStorage()
  assert.deepEqual({ ...api.loadBlogSubscriptionPreference(storage) }, { ok: true, format: 'rss', stored: false })
  assert.deepEqual({ ...api.saveBlogSubscriptionPreference('atom', storage) }, { ok: true, format: 'atom', stored: true })
  assert.equal(storage.value, '{"version":1,"format":"atom"}')
  assert.deepEqual({ ...api.loadBlogSubscriptionPreference(storage) }, { ok: true, format: 'atom', stored: true })
  assert.deepEqual({ ...api.saveBlogSubscriptionPreference('json', storage) }, { ok: false, reason: 'invalid' })
  for (const malformed of ['{', 'null', '[]', '{"version":2,"format":"rss"}', '{"version":1,"format":"feed"}']) {
    assert.deepEqual({ ...api.loadBlogSubscriptionPreference(fakeStorage(malformed)) }, { ok: false, reason: 'invalid' })
  }
  const tooLong = ' '.repeat(api.BLOG_SUBSCRIPTION_PREFERENCE_MAX_BYTES + 1)
  assert.deepEqual({ ...api.loadBlogSubscriptionPreference(fakeStorage(tooLong)) }, { ok: false, reason: 'invalid' })
})

test('storage failures and omitted storage are explicit, and helpers perform no browser or network access', () => {
  const { api, unexpected } = load()
  assert.deepEqual({ ...api.loadBlogSubscriptionPreference() }, { ok: false, reason: 'unavailable' })
  assert.deepEqual({ ...api.saveBlogSubscriptionPreference('rss') }, { ok: false, reason: 'unavailable' })
  const failingGet = { getItem() { throw new Error('blocked') } }
  const failingSet = { setItem() { throw new Error('quota') } }
  assert.deepEqual({ ...api.loadBlogSubscriptionPreference(failingGet) }, { ok: false, reason: 'unavailable' })
  assert.deepEqual({ ...api.saveBlogSubscriptionPreference('rss', failingSet) }, { ok: false, reason: 'unavailable' })
  api.createBlogSubscription('https://example.test/blog', 'rss')
  api.createBlogSubscriptionOpml('https://example.test/blog', 'atom')
  assert.deepEqual(unexpected, [])
})
