import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { receiveBlogFeed } from '../worker/src/feed.ts'
import worker from '../worker/src/index.ts'

const publishedAt = Date.UTC(2026, 10, 21, 3, 30)
const updatedAt = Date.UTC(2026, 10, 21, 8, 40)

function fixture(t) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(`CREATE TABLE posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL, title TEXT NOT NULL,
    summary TEXT NOT NULL, content_md TEXT NOT NULL, tags TEXT NOT NULL,
    status TEXT NOT NULL, author TEXT NOT NULL, created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`)
  t.after(() => sqlite.close())
  const DB = {
    prepare(sql) {
      return { async all() { return { results: sqlite.prepare(sql).all(), success: true } } }
    },
  }
  const add = (changes = {}) => {
    const row = {
      slug: 'an-article', title: 'A public article', summary: 'A short public summary',
      content_md: 'Private-by-omission article body', tags: 'Notes,Life', status: 'published',
      author: 'tangwz', created_at: publishedAt, updated_at: updatedAt, ...changes,
    }
    sqlite.prepare('INSERT INTO posts (slug,title,summary,content_md,tags,status,author,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(row.slug, row.title, row.summary, row.content_md, row.tags, row.status, row.author, row.created_at, row.updated_at)
  }
  const request = (format = 'rss', method = 'GET', headers = {}) => receiveBlogFeed(
    new Request(`https://api.test/${format === 'rss' ? 'feed' : 'atom'}.xml`, { method }),
    DB, format, headers,
  )
  const route = (path, options = {}) => worker.fetch(new Request(`https://api.test${path}`, options), {
    DB, ALLOWED_ORIGINS: 'https://site.test',
  })
  return { sqlite, add, request, route }
}

test('feeds select only forty recent published summaries in deterministic order', async (t) => {
  const { add, request } = fixture(t)
  for (let index = 0; index < 45; index++) add({ slug: `public-${index}`, title: `Public ${index}` })
  add({ slug: 'private-draft', title: 'DO NOT LEAK DRAFT', status: 'draft', created_at: updatedAt + 1000 })

  const rss = await request()
  assert.equal(rss.status, 200)
  const xml = await rss.text()
  assert.equal((xml.match(/<item>/g) ?? []).length, 40)
  assert.ok(xml.indexOf('/blog/public-44') < xml.indexOf('/blog/public-43'))
  assert.ok(xml.includes('/blog/public-5'))
  assert.ok(!xml.includes('/blog/public-4<'))
  assert.ok(!xml.includes('DO NOT LEAK DRAFT'))
  assert.ok(!xml.includes('Private-by-omission article body'))
  assert.ok(!xml.includes('/admin'))
  assert.ok(!xml.includes('/nest'))
  assert.equal(rss.headers.get('Content-Type'), 'application/rss+xml; charset=utf-8')
  assert.equal(rss.headers.get('Cache-Control'), 'public, max-age=300')
  assert.equal(rss.headers.get('X-Content-Type-Options'), 'nosniff')

  const atom = await request('atom')
  assert.equal(atom.headers.get('Content-Type'), 'application/atom+xml; charset=utf-8')
  const atomXml = await atom.text()
  assert.equal((atomXml.match(/<entry>/g) ?? []).length, 40)
  assert.ok(!atomXml.includes('DO NOT LEAK DRAFT'))
  assert.ok(!atomXml.includes('Private-by-omission article body'))
})

test('feeds escape XML text, strip forbidden characters and preserve plain-text summaries', async (t) => {
  const { add, request } = fixture(t)
  add({
    slug: 'special/中文?&', title: `中文 & <标题> "quotes" 'single'\u0000\ud800`,
    summary: 'A <script>alert(1)</script> & B ]]>\u0001',
    tags: 'One & Two,One & Two,\"/><unsafe>',
  })
  const rss = await (await request()).text()
  assert.ok(rss.includes('中文 &amp; &lt;标题&gt; &quot;quotes&quot; &apos;single&apos;'))
  assert.ok(rss.includes('<description>A &amp;lt;script&amp;gt;alert(1)&amp;lt;/script&amp;gt; &amp;amp; B ]]&amp;gt;</description>'))
  assert.ok(rss.includes('https://www.tangwz.cn/blog/special%2F%E4%B8%AD%E6%96%87%3F%26'))
  assert.equal((rss.match(/<category>One &amp; Two<\/category>/g) ?? []).length, 1)
  assert.doesNotMatch(rss, /\u0000|\u0001|\ud800|<script>|<unsafe>/)

  const atom = await (await request('atom')).text()
  assert.ok(atom.includes('<summary type="text">A &lt;script&gt;alert(1)&lt;/script&gt; &amp; B ]]&gt;</summary>'))
  assert.ok(atom.includes('<category term="&quot;/&gt;&lt;unsafe&gt;" />'))
  assert.doesNotMatch(atom, /\u0000|\u0001|\ud800|<script>|<unsafe>/)
  assert.match(atom, /<feed xmlns="http:\/\/www\.w3\.org\/2005\/Atom"/)
})

test('feed identities and timestamps are stable with valid date fallbacks', async (t) => {
  const { add, request } = fixture(t)
  add({ slug: 'dated' })
  add({ slug: 'legacy', created_at: 0, updated_at: 0 })
  const rss = await (await request()).text()
  assert.ok(rss.includes(`<pubDate>${new Date(publishedAt).toUTCString()}</pubDate>`))
  assert.ok(rss.includes(`<lastBuildDate>${new Date(updatedAt).toUTCString()}</lastBuildDate>`))
  assert.equal((rss.match(/<pubDate>/g) ?? []).length, 1)
  assert.ok(rss.includes('<guid isPermaLink="true">https://www.tangwz.cn/blog/dated</guid>'))

  const atom = await (await request('atom')).text()
  assert.ok(atom.includes(`<updated>${new Date(updatedAt).toISOString()}</updated>`))
  assert.ok(atom.includes('<id>https://www.tangwz.cn/blog/legacy</id>'))
  assert.ok(atom.includes('<updated>1970-01-01T00:00:00.000Z</updated>'))
  assert.equal((atom.match(/<published>/g) ?? []).length, 1)
  assert.ok(!atom.includes('Invalid Date'))
  assert.equal(await (await request('atom')).text(), atom)
})

test('empty feeds are valid documents and HEAD has the same headers without a body', async (t) => {
  const { request } = fixture(t)
  for (const format of ['rss', 'atom']) {
    const get = await request(format, 'GET', { 'Access-Control-Allow-Origin': 'https://site.test' })
    const head = await request(format, 'HEAD', { 'Access-Control-Allow-Origin': 'https://site.test' })
    assert.equal(get.status, 200)
    assert.equal(head.status, 200)
    assert.deepEqual([...head.headers], [...get.headers])
    assert.equal(await head.text(), '')
    const xml = await get.text()
    assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'))
    assert.equal((xml.match(format === 'rss' ? /<item>/g : /<entry>/g) ?? []).length, 0)
    assert.ok(xml.includes(format === 'rss' ? '</rss>' : '</feed>'))
  }
})

test('unsupported writes do not query D1 and storage failures remain sanitized and uncached', async () => {
  let calls = 0
  const broken = { prepare() { calls++; throw new Error('SQL token=secret private-title') } }
  const post = await receiveBlogFeed(new Request('https://api.test/feed.xml', { method: 'POST' }), broken, 'rss')
  assert.equal(post.status, 405)
  assert.equal(post.headers.get('Allow'), 'GET, HEAD')
  assert.equal(post.headers.get('Cache-Control'), 'no-store')
  assert.equal(calls, 0)
  for (const method of ['GET', 'HEAD']) {
    const response = await receiveBlogFeed(new Request('https://api.test/atom.xml', { method }), broken, 'atom')
    assert.equal(response.status, 503)
    assert.equal(response.headers.get('Retry-After'), '60')
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    const body = await response.text()
    assert.ok(!body.includes('secret'))
    assert.ok(!body.includes('SQL'))
    if (method === 'HEAD') assert.equal(body, '')
  }
})

test('Worker feed routes stay public, ignore article filters and support bodyless HEAD', async (t) => {
  const { add, route } = fixture(t)
  add({ slug: 'public-route' })
  add({ slug: 'draft-route', status: 'draft', title: 'Private draft' })
  for (const [path, mime, entry] of [
    ['/feed.xml', 'application/rss+xml', '<item>'],
    ['/atom.xml', 'application/atom+xml', '<entry>'],
  ]) {
    const response = await route(`${path}?status=draft&limit=1000&author=someone`, {
      headers: { Origin: 'https://site.test', Authorization: 'Bearer ignored-feed-token' },
    })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Content-Type'), `${mime}; charset=utf-8`)
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://site.test')
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=300')
    const body = await response.text()
    assert.ok(body.includes(entry))
    assert.ok(body.includes('/blog/public-route'))
    assert.ok(!body.includes('Private draft'))
    const head = await route(path, { method: 'HEAD' })
    assert.equal(head.status, 200)
    assert.equal(head.headers.get('Content-Type'), `${mime}; charset=utf-8`)
    assert.equal(await head.text(), '')
    const post = await route(path, { method: 'POST' })
    assert.equal(post.status, 405)
    assert.equal(post.headers.get('Allow'), 'GET, HEAD')
  }
})
