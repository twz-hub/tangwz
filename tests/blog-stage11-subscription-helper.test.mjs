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
  vm.runInNewContext(code, { ...globals, URL, TextEncoder, JSON, Array, Object, String, RegExp, module, exports: module.exports })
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

test('OPML titles remove XML-forbidden Unicode without damaging valid supplementary characters', () => {
  const { api } = load()
  for (const format of ['rss', 'atom']) {
    const title = '订阅\uD800 & \uDC00\ufffe\uffff𠮷😀'
    const subscription = api.createBlogSubscription('https://example.test/blog', format, title)
    assert.equal(subscription.title, '订阅 & 𠮷😀')
    const xml = api.createBlogSubscriptionOpml('https://example.test/blog', format, title)
    assert.match(xml, /<title>订阅 &amp; 𠮷😀<\/title>/)
    assert.match(xml, /text="订阅 &amp; 𠮷😀" title="订阅 &amp; 𠮷😀"/)
    assert.doesNotMatch(xml, /[\uD800-\uDFFF\ufffe\uffff]/u, 'every exported title uses XML-valid characters')
    const fallback = api.createBlogSubscriptionOpml('https://example.test/blog', format, '\uD800\ufffe\uDC00\uffff')
    assert.match(fallback, /<title>博客订阅<\/title>/)
    assert.match(fallback, /text="博客订阅" title="博客订阅"/)
  }
  const bounded = api.createBlogSubscription('https://example.test', 'rss', '\uD800' + '𠮷'.repeat(161))
  assert.equal(bounded.title, '𠮷'.repeat(160), 'the existing title limit counts valid Unicode characters')
})

for (const format of ['rss', 'atom']) {
  test(`${format} OPML preserves title whitespace through XML attribute and line-ending normalization`, () => {
    const { api } = load()
    const title = '第一行\t& <第二行>\n"第三行"\r第四行 &#10; 𠮷'
    const escaped = '第一行&#9;&amp; &lt;第二行&gt;&#10;&quot;第三行&quot;&#13;第四行 &amp;#10; 𠮷'
    const xml = api.createBlogSubscriptionOpml('https://example.test/blog', format, title)
    assert.equal(api.createBlogSubscription('https://example.test/blog', format, title).title, title)
    assert.ok(xml.includes(`<title>${escaped}</title>`), 'character references preserve carriage returns in the document title')
    assert.ok(xml.includes(`text="${escaped}" title="${escaped}"`), 'attribute whitespace must use character references instead of being normalized to spaces')
    assert.ok(xml.includes(`xmlUrl="https://example.test/${format === 'rss' ? 'feed' : 'atom'}.xml"`))
  })
}

test('reader handoffs encode only the selected fixed public feed and reject arbitrary destinations', () => {
  const { api, unexpected } = load()
  for (const format of ['rss', 'atom']) {
    const feed = `https://preview.example:8443/${format === 'rss' ? 'feed' : 'atom'}.xml`
    for (const reader of ['feedly', 'inoreader']) {
      const result = api.createBlogSubscriptionHandoff('https://preview.example:8443/blog?token=secret#private', format, reader)
      assert.equal(result.feedUrl, feed)
      assert.equal(result.reader, reader)
      const target = new URL(result.url)
      assert.equal(target.protocol, 'https:')
      assert.equal(target.hostname, result.host)
      if (reader === 'feedly') {
        assert.equal(target.origin, 'https://feedly.com')
        assert.equal(decodeURIComponent(target.pathname), `/i/subscription/feed/${feed}`)
        assert.equal(target.search, '')
      } else {
        assert.equal(target.origin, 'https://www.inoreader.com')
        assert.equal(target.searchParams.get('add_feed'), feed)
        assert.equal(target.searchParams.size, 1)
      }
      assert.equal(target.hash, '')
      assert.doesNotMatch(result.url, /token|secret|private|www\.tangwz\.cn/)
    }
  }
  for (const page of ['/blog', 'data:text/plain,x', 'file:///blog', 'https://user:pass@example.test/blog']) {
    assert.equal(api.createBlogSubscriptionHandoff(page, 'rss', 'feedly'), null)
  }
  assert.equal(api.createBlogSubscriptionHandoff('https://example.test', 'json', 'feedly'), null)
  for (const reader of ['https://evil.test', '__proto__', '', null]) {
    assert.equal(api.createBlogSubscriptionHandoff('https://example.test', 'rss', reader), null)
  }
  const unicode = api.createBlogSubscriptionHandoff('https://例子.test/blog', 'atom', 'inoreader')
  assert.equal(new URL(unicode.url).searchParams.get('add_feed'), 'https://xn--fsqu00a.test/atom.xml')
  assert.deepEqual(unexpected, [], 'constructing destinations never navigates or fetches')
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

test('preference size limit measures UTF-8 bytes, including multibyte JSON fields', () => {
  const { api } = load()
  const base = JSON.stringify({ version: 1, format: 'atom', note: '' })
  const remaining = api.BLOG_SUBSCRIPTION_PREFERENCE_MAX_BYTES - Buffer.byteLength(base, 'utf8')
  for (const character of ['界', '😀']) {
    const width = Buffer.byteLength(character, 'utf8')
    const note = character.repeat(Math.floor(remaining / width)) + 'x'.repeat(remaining % width)
    const atLimit = JSON.stringify({ version: 1, format: 'atom', note })
    const overLimit = JSON.stringify({ version: 1, format: 'atom', note: note + 'x' })
    assert.equal(Buffer.byteLength(atLimit, 'utf8'), api.BLOG_SUBSCRIPTION_PREFERENCE_MAX_BYTES)
    assert.ok(overLimit.length < api.BLOG_SUBSCRIPTION_PREFERENCE_MAX_BYTES, 'character count alone misses the oversized record')
    assert.deepEqual({ ...api.loadBlogSubscriptionPreference(fakeStorage(atLimit)) }, { ok: true, format: 'atom', stored: true })
    assert.deepEqual({ ...api.loadBlogSubscriptionPreference(fakeStorage(overLimit)) }, { ok: false, reason: 'invalid' })
  }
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
