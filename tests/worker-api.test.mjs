import assert from 'node:assert/strict'
import { timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

import { groupGuestbookReplies } from '../src/lib/guestbook-replies.ts'
import worker from '../worker/src/index.ts'

// Node has Web Crypto, but this constant-time helper is a Workers extension.
Object.defineProperty(crypto.subtle, 'timingSafeEqual', {
  value: (a, b) => timingSafeEqual(new Uint8Array(a), new Uint8Array(b)),
  configurable: true,
})
globalThis.caches = {
  default: {
    async match() { return undefined },
    async put() {},
    async delete() { return true },
  },
}

const schema = readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8')
const indexMigration = readFileSync(new URL('../worker/migrations/0003_query_indexes.sql', import.meta.url), 'utf8')

function fixture(t, gatedSelect) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(schema)
  t.after(() => sqlite.close())
  let releaseReads
  let waiting = 0
  const readGate = new Promise((resolve) => { releaseReads = resolve })
  const DB = {
    prepare(sql) {
      let parameters = {}
      return {
        bind(...args) {
          parameters = Object.fromEntries(args.map((value, i) => [`?${i + 1}`, value]))
          return this
        },
        async first() {
          const row = sqlite.prepare(sql).get(parameters) ?? null
          // Hold both old read-modify-write snapshots to make lost updates deterministic.
          if (gatedSelect?.test(sql)) {
            if (++waiting === 2) releaseReads()
            await readGate
          }
          return row
        },
        async all() {
          return { results: sqlite.prepare(sql).all(parameters), success: true }
        },
        async run() {
          const result = sqlite.prepare(sql).run(parameters)
          return {
            success: true,
            meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) },
          }
        },
      }
    },
    // D1 batch 隐式事务、顺序执行；夹具按同样语义逐条跑
    async batch(statements) {
      const results = []
      for (const statement of statements) results.push(await statement.run())
      return results
    },
  }
  const env = {
    DB,
    ALLOWED_ORIGINS: 'https://site.test',
    ADMIN_TOKEN: 'test-admin',
    TANGWZ_TOKEN: 'test-tangwz',
    LIXQ_TOKEN: 'test-lixq',
    DEVICE_TOKENS: 'tangwz-pc:test-device',
    PUBLIC_IMG_BASE: 'https://images.test/gallery',
  }
  async function request(path, { method = 'GET', body, token, headers = {} } = {}) {
    const pending = []
    const response = await worker.fetch(new Request(`https://api.test${path}`, {
      method,
      headers: {
        Origin: 'https://site.test',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }), env, { waitUntil: (promise) => pending.push(promise) })
    await Promise.all(pending)
    return response
  }
  return { sqlite, env, request }
}

function seedPost(sqlite, slug, author = 'tangwz', status = 'published', createdAt = 1) {
  sqlite.prepare(
    'INSERT INTO posts (slug, title, content_md, author, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(slug, slug, 'Example body', author, status, createdAt, createdAt)
}

test('invalid JSON shapes and field types return 400 without writes', async (t) => {
  const { request, sqlite } = fixture(t)
  const cases = [
    ['/api/guestbook', { content: 42 }],
    ['/api/guestbook', []],
    ['/api/admin/posts', { title: 42, content_md: 'body' }],
    ['/api/couple/moments', { content: {} }],
    ['/api/couple/wishes', { content: false }],
    ['/api/couple/todos', { content: ['todo'] }],
    ['/api/couple/dates', { title: 'date', date: 123 }],
    ['/api/couple/profile', { avatar1: null }, 'PUT'],
    ['/api/site/settings', { tangwz_city: 42 }, 'PUT'],
  ]
  for (const [path, body, method = 'POST'] of cases) {
    const response = await request(path, { method, body, token: 'test-tangwz' })
    assert.equal(response.status, 400, path)
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://site.test')
  }
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM guestbook').get().n, 0)
})

test('post pagination normalizes fractional and non-finite parameters', async (t) => {
  const { request, sqlite } = fixture(t)
  seedPost(sqlite, 'first', 'tangwz', 'published', 1)
  seedPost(sqlite, 'second', 'tangwz', 'published', 2)
  seedPost(sqlite, 'third', 'tangwz', 'published', 3)
  const fractional = await request('/api/posts?limit=1.9&offset=1.2')
  assert.equal(fractional.status, 200)
  assert.deepEqual((await fractional.json()).posts.map((p) => p.slug), ['second'])
  const infinite = await request('/api/posts?limit=Infinity&offset=Infinity')
  assert.equal(infinite.status, 200)
  assert.equal((await infinite.json()).posts.length, 3)
})

test('HEAD for public API post reads mirrors GET status and headers without a body', async (t) => {
  const { request, sqlite } = fixture(t)
  seedPost(sqlite, 'head-check')
  seedPost(sqlite, 'head-draft', 'tangwz', 'draft')
  for (const [path, status] of [
    ['/api/posts', 200],
    ['/api/posts/head-check', 200],
    ['/api/posts/missing', 404],
    ['/api/posts/head-draft', 404],
    ['/api/posts?offset=10001', 400],
  ]) {
    const get = await request(path)
    const head = await request(path, { method: 'HEAD' })
    assert.equal(get.status, status, `GET ${path}`)
    assert.equal(head.status, get.status, `HEAD ${path}`)
    assert.ok(get.headers.has('Access-Control-Allow-Origin'), `GET ${path} origin`)
    assert.deepEqual([...head.headers], [...get.headers], `HEAD ${path} headers`)
    assert.equal(head.body, null, `HEAD ${path} body`)
  }
})

test('post pagination rejects repeated limit or offset but ignores unrelated query keys', async (t) => {
  const { request, sqlite } = fixture(t)
  seedPost(sqlite, 'first', 'tangwz', 'published', 1)
  seedPost(sqlite, 'second', 'tangwz', 'published', 2)
  const page = await request('/api/posts?limit=1&offset=1&tag=a&tag=b')
  assert.equal(page.status, 200)
  assert.deepEqual((await page.json()).posts.map((p) => p.slug), ['first'])

  for (const query of ['limit=1&limit=2', 'offset=0&offset=1', 'limit=1&limit=1', 'offset=&offset=0']) {
    const response = await request(`/api/posts?${query}`)
    assert.equal(response.status, 400, query)
    assert.equal(response.headers.get('Cache-Control'), 'no-store', query)
    const body = await response.json()
    assert.match(body.error, /重复/, query)
    assert.equal('posts' in body, false, query)
  }
})

test('post pagination rejects positions beyond its scan limit without replaying the capped page', async (t) => {
  const { request, sqlite } = fixture(t)
  sqlite.exec(`WITH RECURSIVE sequence(n) AS (
    SELECT 1 UNION ALL SELECT n + 1 FROM sequence WHERE n < 10052
  ) INSERT INTO posts (slug, title, content_md, author, status, created_at, updated_at)
    SELECT 'post-' || n, 'Post ' || n, 'Body', 'tangwz', 'published', n, n FROM sequence`)
  const lastAllowed = await request('/api/posts?limit=50&offset=10000')
  assert.equal(lastAllowed.status, 200)
  const page = await lastAllowed.json()
  assert.equal(page.posts.length, 50)
  assert.equal(page.hasMore, true, 'remaining published records must not be presented as a complete catalog')
  for (const offset of [10001, 10050, 9007199254740992]) {
    const response = await request(`/api/posts?limit=50&offset=${offset}`)
    assert.equal(response.status, 400)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    assert.equal('posts' in await response.json(), false)
  }
})

test('legacy JSON endpoints enforce their actual byte limit with absent or understated content length', async (t) => {
  const { request, sqlite } = fixture(t)
  const body = { content: 'Message', padding: '\u4e2d'.repeat(1_500_000) }
  for (const headers of [{}, { 'Content-Length': '2' }]) {
    const response = await request('/api/guestbook', { method: 'POST', body, headers })
    assert.equal(response.status, 413)
  }
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM guestbook').get().n, 0)
  assert.equal((await request('/api/guestbook', { method: 'POST', body: { content: 'A normal message' } })).status, 200)
})

test('oversized JSON streams are cancelled before their remaining chunks are read', async (t) => {
  const { env, sqlite } = fixture(t)
  let reads = 0
  let cancelled = false
  const body = new ReadableStream({
    pull(controller) {
      reads++
      if (reads <= 6) controller.enqueue(new Uint8Array(1_000_000).fill(0x20))
      else controller.close()
    },
    cancel() { cancelled = true },
  }, { highWaterMark: 0 })
  const response = await worker.fetch(new Request('https://api.test/api/guestbook', {
    method: 'POST',
    headers: { Origin: 'https://site.test', 'Content-Type': 'application/json' },
    body,
    duplex: 'half',
  }), env, { waitUntil() {} })
  assert.equal(response.status, 413)
  assert.equal(cancelled, true)
  // 留言是未登录写入口，body 上限 16KB：第一个 1MB chunk 就超限并取消流
  assert.equal(reads, 1)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM guestbook').get().n, 0)
})

test('guestbook rejects bodies above its small unauthenticated limit but accepts normal messages', async (t) => {
  const { request, sqlite } = fixture(t)
  const oversized = { content: 'Message', padding: 'x'.repeat(20_000) }
  assert.equal((await request('/api/guestbook', { method: 'POST', body: oversized })).status, 413)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM guestbook').get().n, 0)
  assert.equal((await request('/api/guestbook', { method: 'POST', body: { nickname: '访客', content: '你好'.repeat(250) } })).status, 200)
})

test('guestbook rejects overlong names and messages without cutting an emoji or consuming the posting slot', async (t) => {
  const { request } = fixture(t)
  const post = body => request('/api/guestbook', { method: 'POST', body })
  const nickname = '名'.repeat(18) + '🐾'
  const content = '文'.repeat(498) + '🐾'
  assert.equal((await post({ nickname: '超' + nickname, content })).status, 400)
  assert.equal((await post({ nickname, content: '超' + content })).status, 400)
  assert.equal((await post({ nickname, content })).status, 200)
  const { messages } = await (await request('/api/guestbook')).json()
  assert.deepEqual(messages.map(row => [row.nickname, row.content]), [[nickname, content]])
})

test('bounded JSON reads preserve multibyte text split across stream chunks', async (t) => {
  const { env, sqlite } = fixture(t)
  const content = '\u4f60\u597d'
  const bytes = new TextEncoder().encode(JSON.stringify({ content }))
  const body = new ReadableStream({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
      controller.close()
    },
  })
  const response = await worker.fetch(new Request('https://api.test/api/guestbook', {
    method: 'POST',
    headers: { Origin: 'https://site.test', 'Content-Type': 'application/json' },
    body,
    duplex: 'half',
  }), env, { waitUntil() {} })
  assert.equal(response.status, 200)
  assert.equal(sqlite.prepare('SELECT content FROM guestbook').get().content, content)
})

test('heartbeat keeps the optional-body contract and validates supplied battery data', async (t) => {
  const { request, sqlite } = fixture(t)
  assert.equal((await request('/api/heartbeat', { method: 'POST', token: 'test-device' })).status, 200)
  assert.equal(sqlite.prepare('SELECT battery FROM devices').get().battery, null)
  assert.equal((await request('/api/heartbeat', {
    method: 'POST', token: 'test-device', body: { battery: 101.8, charging: true },
  })).status, 200)
  assert.equal(sqlite.prepare('SELECT battery FROM devices').get().battery, 100)
  assert.equal((await request('/api/heartbeat', {
    method: 'POST', token: 'test-device', body: { battery: '100' },
  })).status, 400)
  assert.equal((await request('/api/heartbeat', {
    method: 'POST', token: 'test-device', body: { battery: 50, padding: 'x'.repeat(5000) },
  })).status, 413)
})

test('ip geo returns null coordinates when edge data is missing', async (t) => {
  const { request } = fixture(t)
  const res = await request('/api/geo')
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { city: '', latitude: null, longitude: null })
})

test('avatar writes mirror between couple profile and site settings', async (t) => {
  const { request } = fixture(t)
  // Lixq 在情侣槽位上传头像 → 系统设置同步，Tangwz 侧不受影响
  assert.equal((await request('/api/couple/profile', {
    method: 'PUT', token: 'test-lixq', body: { avatar2: 'data:image/jpeg;base64,AAA', expected: { avatar2: '' } },
  })).status, 200)
  const site = await (await request('/api/site/settings')).json()
  assert.equal(site.settings.lixq_avatar, 'data:image/jpeg;base64,AAA')
  assert.equal(site.settings.tangwz_avatar, '')
  // 反向：管理令牌在系统设置换 Tangwz 头像 → 情侣槽位同步
  assert.equal((await request('/api/site/settings', {
    method: 'PUT', token: 'test-admin', body: { tangwz_avatar: 'data:image/jpeg;base64,BBB', expected: { tangwz_avatar: '' } },
  })).status, 200)
  const profile = await (await request('/api/couple/profile')).json()
  assert.equal(profile.profile.avatar1, 'data:image/jpeg;base64,BBB')
  assert.equal(profile.profile.avatar2, 'data:image/jpeg;base64,AAA')
  // 非头像字段的更新不触发镜像
  assert.equal((await request('/api/site/settings', {
    method: 'PUT', token: 'test-admin', body: { notice: '公告', expected: { notice: '' } },
  })).status, 200)
  const profile2 = await (await request('/api/couple/profile')).json()
  assert.equal(profile2.profile.avatar1, 'data:image/jpeg;base64,BBB')
})

test('CORS still supports PUT and never reflects an unrelated origin', async (t) => {
  const { request } = fixture(t)
  const allowed = await request('/api/couple/profile', { method: 'OPTIONS' })
  assert.equal(allowed.status, 204)
  assert.ok(allowed.headers.get('Access-Control-Allow-Methods').split(',').includes('PUT'))
  const denied = await request('/api/couple/profile', { method: 'OPTIONS', headers: { Origin: 'https://unrelated.test' } })
  assert.equal(denied.headers.get('Access-Control-Allow-Origin'), null)
})

test('draft content stays private on both article routes', async (t) => {
  const { request, sqlite } = fixture(t)
  seedPost(sqlite, 'private', 'lixq', 'draft')
  assert.equal((await request('/api/posts/private')).status, 404)
  assert.equal((await request('/api/posts/private', { token: 'test-tangwz' })).status, 404)
  // 后台路由同样不泄露对方草稿存在性
  assert.equal((await request('/api/admin/posts/private', { token: 'test-tangwz' })).status, 404)
  for (const token of ['test-lixq', 'test-admin']) {
    const response = await request('/api/posts/private', { token })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
  }
})

test('saving without an explicit publication status never publishes new or existing drafts', async (t) => {
  const { request, sqlite } = fixture(t)
  seedPost(sqlite, 'private', 'lixq', 'draft')
  const save = (slug, token, status) => request('/api/admin/posts', {
    method: 'POST', token, body: {
      slug, title: 'Updated', content_md: 'Revision', status,
      ...sqlite.prepare('SELECT id AS expected_post_id, updated_at AS expected_updated_at FROM posts WHERE slug = ?').get(slug),
    },
  })
  for (const token of ['test-lixq', 'test-admin']) {
    assert.equal((await save('private', token)).status, 200)
    assert.equal((await request('/api/posts/private')).status, 404)
  }
  assert.equal((await save('new', 'test-lixq')).status, 200)
  assert.equal((await request('/api/posts/new')).status, 404)
  assert.deepEqual((await (await request('/api/posts')).json()).posts, [])
  assert.equal((await save('private', 'test-lixq', 'published')).status, 200)
  assert.equal((await save('private', 'test-admin')).status, 200)
  const published = await request('/api/posts/private')
  assert.equal(published.status, 200)
  assert.equal((await published.json()).post.content_md, 'Revision')
})

test('creating at an occupied slug cannot overwrite an article even with edit permission', async (t) => {
  const { request, sqlite } = fixture(t)
  const save = (token, intent, content_md) => request('/api/admin/posts', {
    method: 'POST', token, body: {
      slug: 'shared', title: 'Title', content_md, status: 'draft', intent,
      ...sqlite.prepare('SELECT id AS expected_post_id, updated_at AS expected_updated_at FROM posts WHERE slug = ?').get('shared'),
    },
  })
  assert.equal((await save('test-lixq', 'create', 'Original')).status, 200)
  for (const token of ['test-lixq', 'test-admin', 'test-tangwz']) {
    const conflict = await save(token, 'create', 'Replacement')
    assert.equal(conflict.status, 409)
    assert.equal(sqlite.prepare('SELECT content_md FROM posts').get().content_md, 'Original')
  }
  assert.equal((await save('test-lixq', 'update', 'Real edit')).status, 200)
  assert.equal(sqlite.prepare('SELECT content_md FROM posts').get().content_md, 'Real edit')
})

test('versioned updates cannot discover another draft or recreate a deleted article', async (t) => {
  const { request, sqlite } = fixture(t)
  seedPost(sqlite, 'private', 'lixq', 'draft')
  const update = (slug, intent) => request('/api/admin/posts', {
    method: 'POST', token: 'test-tangwz', body: { slug, title: 'Title', content_md: 'Edit', intent, expected_post_id: 1, expected_updated_at: 1 },
  })
  for (const [slug, intent] of [['private', 'update'], ['gone', 'update'], ['gone', undefined]]) {
    const response = await update(slug, intent)
    assert.equal(response.status, 404)
    assert.deepEqual(await response.json(), { error: 'not found' })
  }
  assert.equal((await update('', 'update')).status, 400)
  assert.equal((await update('gone', 'invalid')).status, 400)
  assert.deepEqual(sqlite.prepare('SELECT slug FROM posts').all().map(row => row.slug), ['private'])
})

test('stale article tabs cannot overwrite newer content or unpublish a newer revision', async (t) => {
  const { request, sqlite } = fixture(t)
  seedPost(sqlite, 'shared', 'tangwz', 'draft')
  const firstTab = (await (await request('/api/admin/posts/shared', { token: 'test-tangwz' })).json()).post
  const secondTab = (await (await request('/api/admin/posts/shared', { token: 'test-tangwz' })).json()).post
  const save = (post, patch = {}, token = 'test-tangwz') => request('/api/admin/posts', {
    method: 'POST', token, body: { ...post, intent: 'update', expected_post_id: post.id, expected_updated_at: post.updated_at, ...patch },
  })
  const first = await save(firstTab, { content_md: 'New content from the first tab', status: 'published' })
  assert.equal(first.status, 200)
  const saved = await first.json()
  assert.equal(saved.id, firstTab.id)
  assert.ok(saved.updated_at > firstTab.updated_at)
  for (const token of ['test-tangwz', 'test-admin']) {
    const stale = await save(secondTab, { title: 'Stale tab title' }, token)
    assert.equal(stale.status, 409)
    assert.equal(stale.headers.get('Cache-Control'), 'no-store')
  }
  const current = sqlite.prepare('SELECT title, content_md, status, updated_at FROM posts WHERE slug = ?').get('shared')
  assert.equal(current.title, 'shared')
  assert.equal(current.content_md, 'New content from the first tab')
  assert.equal(current.status, 'published')
  assert.equal(current.updated_at, saved.updated_at)
  assert.equal((await save({ ...firstTab, updated_at: saved.updated_at }, { content_md: 'Second edit after successful save' })).status, 200)
})

test('article updates require a valid opened revision, including the legacy slug save path', async (t) => {
  const { request, sqlite } = fixture(t)
  seedPost(sqlite, 'shared', 'tangwz', 'draft')
  for (const intent of ['update', undefined]) {
    const invalidFields = [undefined, null, -1, 1.5, '1'].flatMap(value => [
      { expected_post_id: 1, expected_updated_at: value },
      { expected_post_id: value, expected_updated_at: 1 },
    ])
    for (const fields of invalidFields) {
      const response = await request('/api/admin/posts', {
        method: 'POST', token: 'test-tangwz',
        body: { slug: 'shared', title: 'Replacement', content_md: 'Would overwrite', intent, ...fields },
      })
      assert.equal(response.status, 400)
    }
  }
  const staleLegacy = await request('/api/admin/posts', {
    method: 'POST', token: 'test-tangwz',
    body: { slug: 'shared', title: 'Replacement', content_md: 'Would overwrite', expected_post_id: 1, expected_updated_at: 0 },
  })
  assert.equal(staleLegacy.status, 409)
  assert.equal(sqlite.prepare('SELECT content_md FROM posts WHERE slug = ?').get('shared').content_md, 'Example body')
})

test('creating a slug without an existing row still works without a revision', async (t) => {
  const { request, sqlite } = fixture(t)
  const response = await request('/api/admin/posts', {
    method: 'POST', token: 'test-tangwz',
    body: { slug: 'new-article', title: 'New article', content_md: 'New body' },
  })
  assert.equal(response.status, 200)
  assert.equal(sqlite.prepare('SELECT content_md FROM posts WHERE slug = ?').get('new-article').content_md, 'New body')
})

test('concurrent article saves with a shared revision have exactly one winner', async (t) => {
  const { request, sqlite } = fixture(t)
  seedPost(sqlite, 'shared', 'tangwz', 'draft')
  const responses = await Promise.all(['First edit', 'Second edit'].map(content_md => request('/api/admin/posts', {
    method: 'POST', token: 'test-tangwz',
    body: { slug: 'shared', title: 'Shared', content_md, intent: 'update', expected_post_id: 1, expected_updated_at: 1 },
  })))
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 409])
  const winner = responses.findIndex(response => response.status === 200)
  assert.equal(sqlite.prepare('SELECT content_md FROM posts WHERE slug = ?').get('shared').content_md, ['First edit', 'Second edit'][winner])
})

test('article revisions advance even when saved in the same millisecond', async (t) => {
  const { request, sqlite } = fixture(t)
  const futureRevision = Date.now() + 60_000
  seedPost(sqlite, 'shared', 'tangwz', 'draft', futureRevision)
  const update = expected_updated_at => request('/api/admin/posts', {
    method: 'POST', token: 'test-tangwz',
    body: { slug: 'shared', title: 'Shared', content_md: 'Updated', intent: 'update', expected_post_id: 1, expected_updated_at },
  })
  const first = await update(futureRevision)
  assert.equal(first.status, 200)
  assert.equal((await first.json()).updated_at, futureRevision + 1)
  assert.equal((await update(futureRevision)).status, 409)
  const second = await update(futureRevision + 1)
  assert.equal(second.status, 200)
  assert.equal((await second.json()).updated_at, futureRevision + 2)
})

test('admin listing filters every author at the server while retaining the admin overview', async (t) => {
  const { request, sqlite } = fixture(t)
  seedPost(sqlite, 'tangwz-draft', 'tangwz', 'draft', 1)
  seedPost(sqlite, 'lixq-draft', 'lixq', 'draft', 2)
  seedPost(sqlite, 'tangwz-public', 'tangwz', 'published', 3)
  seedPost(sqlite, 'lixq-public', 'lixq', 'published', 4)
  assert.equal((await request('/api/admin/posts')).status, 401)
  assert.equal((await request('/api/admin/posts', { token: 'wrong-token' })).status, 401)
  for (const author of ['tangwz', 'lixq']) {
    const response = await request('/api/admin/posts', { token: `test-${author}` })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    const { posts } = await response.json()
    assert.equal(posts.length, 2)
    assert.ok(posts.every((post) => post.author === author))
    assert.deepEqual(new Set(posts.map((post) => post.status)), new Set(['draft', 'published']))
  }
  const admin = await request('/api/admin/posts', { token: 'test-admin' })
  assert.equal(admin.status, 200)
  assert.equal((await admin.json()).posts.length, 4)
})

test('existing delete ownership rule and admin override remain intact', async (t) => {
  const { request, sqlite } = fixture(t)
  seedPost(sqlite, 'owned-by-lixq', 'lixq')
  const body = { expected_post_id: 1, expected_updated_at: 1 }
  // 对方文章与不存在统一 404，不泄露存在性；文章本身不被删除
  assert.equal((await request('/api/admin/posts/owned-by-lixq', { method: 'DELETE', token: 'test-tangwz', body })).status, 404)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM posts').get().n, 1)
  assert.equal((await request('/api/admin/posts/owned-by-lixq', { method: 'DELETE', token: 'test-admin', body })).status, 200)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM posts').get().n, 0)
})

test('stale article deletes cannot erase a newer edit or a replacement at the same slug', async (t) => {
  const { request, sqlite } = fixture(t)
  seedPost(sqlite, 'shared', 'tangwz', 'draft')
  const path = '/api/admin/posts/shared'
  const token = 'test-tangwz'
  const remove = (expected_updated_at, actor = token) => request(path, {
    method: 'DELETE', token: actor, body: { expected_post_id: posts[0].id, expected_updated_at },
  })
  const { posts } = await (await request('/api/admin/posts', { token })).json()
  const previous = posts[0].updated_at
  const update = await request('/api/admin/posts', {
    method: 'POST', token,
    body: { slug: 'shared', intent: 'update', title: 'Updated', content_md: 'New draft', expected_post_id: posts[0].id, expected_updated_at: previous },
  })
  assert.equal(update.status, 200)
  const { updated_at } = await update.json()
  for (const actor of [token, 'test-admin']) {
    const conflict = await remove(previous, actor)
    assert.equal(conflict.status, 409)
    assert.equal(conflict.headers.get('Cache-Control'), 'no-store')
    assert.match((await conflict.json()).error, /删除/)
  }
  assert.equal((await remove(previous, 'test-lixq')).status, 404)
  assert.equal(sqlite.prepare('SELECT content_md FROM posts').get().content_md, 'New draft')
  assert.equal((await remove(updated_at)).status, 200)
  assert.equal((await remove(updated_at)).status, 404)
  seedPost(sqlite, 'shared', 'tangwz', 'draft', updated_at + 1)
  assert.equal((await remove(updated_at)).status, 409)
  assert.equal(sqlite.prepare('SELECT updated_at FROM posts').get().updated_at, updated_at + 1)
})

for (const action of ['update', 'delete']) {
  test(`stale article ${action} cannot affect a recreated slug with the same timestamp`, async (t) => {
    t.mock.method(Date, 'now', () => 1_800_000_000_000)
    const { request, sqlite, env } = fixture(t)
    const token = env.TANGWZ_TOKEN
    const slug = 'shared'
    const path = `/api/admin/posts/${slug}`
    const create = content_md => request('/api/admin/posts', {
      method: 'POST', token, body: { slug, title: 'Shared', content_md, intent: 'create' },
    })
    assert.equal((await create('Original draft')).status, 200)
    const oldResponse = await request(path, { token })
    assert.equal(oldResponse.status, 200)
    const { post } = await oldResponse.json()
    const expected = { expected_updated_at: post.updated_at, expected_post_id: post.id }
    assert.equal((await request(path, { method: 'DELETE', token, body: expected })).status, 200)
    const replacement = await create('Replacement draft')
    assert.equal(replacement.status, 200)
    const revision = await replacement.json()
    assert.notEqual(revision.id, post.id)
    assert.equal(revision.updated_at, post.updated_at)

    const stale = action === 'delete'
      ? await request(path, { method: 'DELETE', token, body: expected })
      : await request('/api/admin/posts', {
        method: 'POST', token, body: { slug, title: 'Stale tab', content_md: 'Old draft', intent: 'update', ...expected },
      })
    assert.equal(stale.status, 409)
    assert.equal(sqlite.prepare('SELECT content_md FROM posts WHERE slug = ?').get(slug).content_md, 'Replacement draft')
  })
}

test('article delete rejects absent, malformed and unsafe versions without removing the article', async (t) => {
  const { request, sqlite } = fixture(t)
  seedPost(sqlite, 'shared')
  const remove = body => request('/api/admin/posts/shared', { method: 'DELETE', token: 'test-tangwz', body })
  assert.equal((await remove()).status, 400)
  for (const expected_updated_at of [undefined, null, '1', -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal((await remove({ expected_post_id: 1, expected_updated_at })).status, 400)
  }
  for (const expected_post_id of [undefined, null, '1', 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal((await remove({ expected_post_id, expected_updated_at: 1 })).status, 400)
  }
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM posts').get().n, 1)
})

test('UTF-8 body limit counts Chinese bytes, not JavaScript characters', async (t) => {
  const { request, sqlite } = fixture(t)
  const response = await request('/api/admin/posts', {
    method: 'POST', token: 'test-tangwz',
    body: { title: 'Large body', content_md: '\u4e2d'.repeat(500_001) },
  })
  assert.equal(response.status, 400)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM posts').get().n, 0)
})

test('simultaneous automatic slugs create separate posts and never overwrite', async (t) => {
  const { request, sqlite } = fixture(t)
  const responses = await Promise.all(['first body', 'second body'].map((content_md) =>
    request('/api/admin/posts', {
      method: 'POST', token: 'test-tangwz',
      body: { title: 'Same title', content_md },
    }),
  ))
  assert.deepEqual(responses.map((r) => r.status), [200, 200])
  const posts = sqlite.prepare('SELECT slug, content_md FROM posts').all()
  assert.equal(posts.length, 2)
  assert.equal(new Set(posts.map((post) => post.slug)).size, 2)
  assert.deepEqual(new Set(posts.map((post) => post.content_md)), new Set(['first body', 'second body']))
})

for (const [resource, field, limit] of [['moments', 'content', 500], ['dates', 'title', 30], ['wishes', 'content', 100], ['todos', 'content', 100]]) {
  test(`${resource} rejects oversized text instead of silently publishing a truncated value`, async (t) => {
    const { request } = fixture(t)
    const path = `/api/couple/${resource}`
    const post = value => request(path, {
      method: 'POST', token: 'test-tangwz', body: { [field]: value, ...(resource === 'dates' ? { date: '2026-12-25' } : {}) },
    })
    const text = '文'.repeat(limit - 2) + '🐾'
    const rejected = await post('前' + text)
    assert.equal(rejected.status, 400)
    assert.match((await rejected.json()).error, new RegExp(String(limit)))
    assert.equal((await post(`  ${text}  `)).status, 200)
    const result = await (await request(path, resource === 'todos' ? { token: 'test-tangwz' } : {})).json()
    assert.deepEqual(result[resource].map(row => row[field]), [text])
  })
}

test('moment pictures preserve inline data and configured R2 URLs', async (t) => {
  const { request, sqlite } = fixture(t)
  const images = ['data:image/jpeg;base64,aGVsbG8=', 'https://images.test/gallery/img/photo.jpg']
  const response = await request('/api/couple/moments', {
    method: 'POST', token: 'test-tangwz', body: { content: '', images },
  })
  assert.equal(response.status, 200)
  assert.deepEqual(JSON.parse(sqlite.prepare('SELECT images FROM couple_moments').get().images), images)
  for (const invalid of [
    [], [42], ['javascript:alert(1)'], ['https://images.test.evil/gallery/img/x.jpg'],
    ['https://images.test/other/img/x.jpg'], ['data:image/svg+xml;base64,PHN2Zy8+'],
  ]) {
    const rejected = await request('/api/couple/moments', {
      method: 'POST', token: 'test-tangwz', body: { content: '', images: invalid },
    })
    assert.equal(rejected.status, 400)
  }
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM couple_moments').get().n, 1)
})

test('upload requires a usable public image base and accepts only raster MIME types', async (t) => {
  const { request, env } = fixture(t)
  const calls = []
  env.IMAGES = { async head(key) { calls.push(key); return null }, async put(key) { calls.push(key) } }
  env.PUBLIC_IMG_BASE = ''
  assert.equal((await request('/api/upload', {
    method: 'POST', token: 'test-tangwz', body: 'image', headers: { 'Content-Type': 'image/jpeg' },
  })).status, 503)
  env.PUBLIC_IMG_BASE = 'https://images.test/gallery'
  for (const contentType of ['image/svg+xml', 'constructor', '__proto__']) {
    assert.equal((await request('/api/upload', {
      method: 'POST', token: 'test-tangwz', body: 'image', headers: { 'Content-Type': contentType },
    })).status, 400, contentType)
  }
  assert.deepEqual(calls, [])
})

test('uploads enforce actual bytes and cancel oversized streams without trusting content length', async (t) => {
  const { env } = fixture(t)
  let storageCalls = 0
  env.IMAGES = { async head() { storageCalls++; return null }, async put() { storageCalls++ } }
  for (const extraHeaders of [{}, { 'Content-Length': '2' }]) {
    let reads = 0
    let cancelled = false
    const body = new ReadableStream({
      pull(controller) {
        if (++reads <= 8) controller.enqueue(new Uint8Array(1_000_000))
        else controller.close()
      },
      cancel() { cancelled = true },
    }, { highWaterMark: 0 })
    const response = await worker.fetch(new Request('https://api.test/api/upload', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-tangwz', 'Content-Type': 'image/png', ...extraHeaders },
      body,
      duplex: 'half',
    }), env, { waitUntil() {} })
    assert.equal(response.status, 413)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    assert.equal(cancelled, true)
    assert.equal(reads, 5)
  }
  assert.equal(storageCalls, 0)
})

test('upload body failures return a client error without writing storage and normal uploads still succeed', async (t) => {
  const { env } = fixture(t)
  const writes = []
  env.IMAGES = { async head() { return null }, async put(key, body) { writes.push({ key, body }) } }
  const failed = await worker.fetch(new Request('https://api.test/api/upload', {
    method: 'POST',
    headers: { Authorization: 'Bearer test-tangwz', 'Content-Type': 'image/png' },
    body: new ReadableStream({ start(controller) { controller.error(new TypeError('Disconnected upload')) } }),
    duplex: 'half',
  }), env, { waitUntil() {} })
  assert.equal(failed.status, 400)
  assert.equal(writes.length, 0)
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZsAAAAASUVORK5CYII=', 'base64')
  const response = await worker.fetch(new Request('https://api.test/api/upload', {
    method: 'POST',
    headers: { Authorization: 'Bearer test-tangwz', 'Content-Type': 'image/png' },
    body: bytes,
  }), env, { waitUntil() {} })
  assert.equal(response.status, 200)
  assert.equal(writes.length, 1)
  assert.deepEqual(Buffer.from(writes[0].body), bytes)
  assert.equal((await response.json()).url, `https://images.test/gallery/${writes[0].key}`)
})

test('JSON and upload byte limits include requests exactly at their respective maximum', async (t) => {
  const { env, sqlite } = fixture(t)
  const writtenSizes = []
  env.IMAGES = { async head() { return null }, async put(_key, body) { writtenSizes.push(body.byteLength) } }
  const prefix = '{"content":"Message","padding":"'
  // 留言未登录写入口的 body 上限为 16KB（其余 JSON 接口仍为 4.5MB）
  const jsonBody = new TextEncoder().encode(`${prefix}${' '.repeat(16_384 - prefix.length - 2)}"}`)
  assert.equal(jsonBody.byteLength, 16_384)
  for (const [path, contentType, bytes] of [
    ['/api/guestbook', 'application/json', jsonBody],
    ['/api/upload', 'image/png', new Uint8Array(4_000_000)],
  ]) {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.subarray(0, 3))
        controller.enqueue(bytes.subarray(3))
        controller.close()
      },
    })
    const response = await worker.fetch(new Request(`https://api.test${path}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer test-tangwz', 'Content-Type': contentType },
      body,
      duplex: 'half',
    }), env, { waitUntil() {} })
    assert.equal(response.status, 200, path)
  }
  assert.equal(sqlite.prepare('SELECT content FROM guestbook').get().content, 'Message')
  assert.deepEqual(writtenSizes, [4_000_000])
})

test('failed or incomplete JSON body streams remain client errors without business writes', async (t) => {
  const { env, sqlite } = fixture(t)
  let reads = 0
  const interrupted = new ReadableStream({
    pull(controller) {
      if (++reads === 1) controller.enqueue(new TextEncoder().encode('{"content":"'))
      else controller.error(new TypeError('Disconnected JSON body'))
    },
  }, { highWaterMark: 0 })
  for (const body of [interrupted, new TextEncoder().encode('{"content":'), new Uint8Array()]) {
    const response = await worker.fetch(new Request('https://api.test/api/guestbook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      duplex: 'half',
    }), env, { waitUntil() {} })
    assert.equal(response.status, 400)
    assert.equal((await response.json()).error, '\u8bf7\u6c42\u5185\u5bb9\u5fc5\u987b\u662f JSON \u5bf9\u8c61')
  }
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM guestbook').get().n, 0)
})

test('relative avatars stay on the site after browser URL normalization', async (t) => {
  const { request, sqlite } = fixture(t)
  for (const [path, field] of [['/api/couple/profile', 'avatar1'], ['/api/site/settings', 'tangwz_avatar']]) {
    for (const avatar of ['/avatar-240.webp', '/nest/photo.v2.png']) {
      assert.equal(new URL(avatar, 'https://site.test').origin, 'https://site.test')
      const previous = path === '/api/couple/profile'
        ? (sqlite.prepare('SELECT avatar1 FROM couple_profile').get()?.avatar1 ?? '')
        : (sqlite.prepare('SELECT tangwz_avatar FROM site_settings').get()?.tangwz_avatar ?? '')
      assert.equal((await request(path, { method: 'PUT', token: 'test-tangwz', body: { [field]: avatar, expected: { [field]: previous } } })).status, 200)
    }
    for (const avatar of [
      '//outside.test/avatar.png', '/\\outside.test/avatar.png',
      '/%2f%2foutside.test/avatar.png', '/%5coutside.test/avatar.png',
      '/photos/../avatar.webp', '/./avatar.webp', '/%2e%2e/avatar.webp',
    ]) {
      const response = await request(path, { method: 'PUT', token: 'test-tangwz', body: { [field]: avatar, expected: { [field]: '/nest/photo.v2.png' } } })
      assert.equal(response.status, 400, avatar)
      assert.equal(sqlite.prepare('SELECT avatar1 FROM couple_profile').get().avatar1, '/nest/photo.v2.png')
      assert.equal(sqlite.prepare('SELECT tangwz_avatar FROM site_settings').get().tangwz_avatar, '/nest/photo.v2.png')
    }
  }
})

test('calendar dates reject impossible days and permit leap days', async (t) => {
  const { request } = fixture(t)
  for (const date of ['2026-02-29', '2026-02-31', '2026-13-01']) {
    assert.equal((await request('/api/couple/dates', {
      method: 'POST', token: 'test-tangwz', body: { title: 'Date', date },
    })).status, 400)
  }
  assert.equal((await request('/api/couple/dates', {
    method: 'POST', token: 'test-tangwz', body: { title: 'Date', date: '2028-02-29', repeat: true },
  })).status, 200)
  assert.equal((await request('/api/couple/profile', {
    method: 'PUT', token: 'test-tangwz', body: { anniversary: '2026-02-30', expected: { anniversary: '' } },
  })).status, 400)
})

test('simultaneous settings patches keep both changes and respect field ownership', async (t) => {
  const { request, sqlite } = fixture(t, /SELECT .* FROM site_settings/)
  sqlite.exec("INSERT INTO site_settings (id, lixq_city, notice, now_text) VALUES (1, 'Original city', 'Old notice', 'Old now')")
  const responses = await Promise.all([
    request('/api/site/settings', { method: 'PUT', token: 'test-tangwz', body: { notice: 'New notice', lixq_city: 'Not allowed', expected: { notice: 'Old notice' } } }),
    request('/api/site/settings', { method: 'PUT', token: 'test-tangwz', body: { now_text: 'New now', expected: { now_text: 'Old now' } } }),
  ])
  assert.deepEqual(responses.map((r) => r.status), [200, 200])
  const row = sqlite.prepare('SELECT * FROM site_settings').get()
  assert.equal(row.notice, 'New notice')
  assert.equal(row.now_text, 'New now')
  assert.equal(row.lixq_city, 'Original city')
})

test('simultaneous profile patches retain disjoint fields and allow explicit clearing', async (t) => {
  const { request, sqlite } = fixture(t, /SELECT .* FROM couple_profile/)
  sqlite.exec("INSERT INTO couple_profile (id, name1, name2, quotes) VALUES (1, 'Old name', 'Lixq', 'Old quote')")
  const responses = await Promise.all([
    request('/api/couple/profile', { method: 'PUT', token: 'test-tangwz', body: { name1: 'New name', name2: 'Not allowed', expected: { name1: 'Old name' } } }),
    request('/api/couple/profile', { method: 'PUT', token: 'test-tangwz', body: { quotes: '', expected: { quotes: 'Old quote' } } }),
  ])
  assert.deepEqual(responses.map((r) => r.status), [200, 200])
  const row = sqlite.prepare('SELECT * FROM couple_profile').get()
  assert.equal(row.name1, 'New name')
  assert.equal(row.name2, 'Lixq')
  assert.equal(row.quotes, '')
})

test('settings and profile reject stale same-field writes without changing the winner', async (t) => {
  const { request, sqlite } = fixture(t)
  sqlite.exec("INSERT INTO site_settings (id, notice) VALUES (1, 'Old notice')")
  sqlite.exec("INSERT INTO couple_profile (id, quotes) VALUES (1, 'Old quote')")
  assert.equal((await request('/api/site/settings', {
    method: 'PUT', token: 'test-tangwz', body: { notice: 'Winner', expected: { notice: 'Old notice' } },
  })).status, 200)
  const staleSettings = await request('/api/site/settings', {
    method: 'PUT', token: 'test-tangwz', body: { notice: 'Loser', expected: { notice: 'Old notice' } },
  })
  assert.equal(staleSettings.status, 409)
  assert.equal(sqlite.prepare('SELECT notice FROM site_settings').get().notice, 'Winner')
  assert.equal((await request('/api/couple/profile', {
    method: 'PUT', token: 'test-tangwz', body: { quotes: 'Winner quote', expected: { quotes: 'Old quote' } },
  })).status, 200)
  const staleProfile = await request('/api/couple/profile', {
    method: 'PUT', token: 'test-tangwz', body: { quotes: 'Loser quote', expected: { quotes: 'Old quote' } },
  })
  assert.equal(staleProfile.status, 409)
  assert.equal(sqlite.prepare('SELECT quotes FROM couple_profile').get().quotes, 'Winner quote')
})

test('settings and profile writes require expected values for submitted fields', async (t) => {
  const { request, sqlite } = fixture(t)
  sqlite.exec("INSERT INTO site_settings (id, notice) VALUES (1, 'Keep')")
  sqlite.exec("INSERT INTO couple_profile (id, quotes) VALUES (1, 'Keep quote')")
  assert.equal((await request('/api/site/settings', {
    method: 'PUT', token: 'test-tangwz', body: { notice: 'No version' },
  })).status, 400)
  assert.equal((await request('/api/couple/profile', {
    method: 'PUT', token: 'test-tangwz', body: { quotes: 'No version' },
  })).status, 400)
  assert.equal(sqlite.prepare('SELECT notice FROM site_settings').get().notice, 'Keep')
  assert.equal(sqlite.prepare('SELECT quotes FROM couple_profile').get().quotes, 'Keep quote')
})

test('first profile and settings inserts ignore the other author fields and preserve partial updates', async (t) => {
  const { request, sqlite } = fixture(t)
  for (const author of ['tangwz', 'lixq']) {
    sqlite.exec('DELETE FROM site_settings; DELETE FROM couple_profile')
    const other = author === 'tangwz' ? 'lixq' : 'tangwz'
    const ownName = author === 'tangwz' ? 'name1' : 'name2'
    const otherName = author === 'tangwz' ? 'name2' : 'name1'
    const otherAvatar = author === 'tangwz' ? 'avatar2' : 'avatar1'
    const token = `test-${author}`
    const put = (path, body) => request(path, { method: 'PUT', token, body })
    assert.equal((await put('/api/site/settings', {
      [`${other}_city`]: 'Forbidden city',
      [`${other}_avatar`]: 'Forbidden avatar',
      expected: {},
    })).status, 200)
    let settings = sqlite.prepare('SELECT * FROM site_settings').get()
    assert.equal(settings[`${other}_city`], '')
    assert.equal(settings[`${other}_avatar`], '')
    assert.equal((await put('/api/site/settings', { [`${author}_city`]: 'Own city', notice: 'Keep notice', expected: { [`${author}_city`]: '', notice: '' } })).status, 200)
    assert.equal((await put('/api/site/settings', { [`${author}_city`]: '', expected: { [`${author}_city`]: 'Own city' } })).status, 200)
    settings = sqlite.prepare('SELECT * FROM site_settings').get()
    assert.equal(settings[`${author}_city`], '')
    assert.equal(settings.notice, 'Keep notice')
    assert.equal((await put('/api/site/settings', { notice: null })).status, 400)
    assert.equal(sqlite.prepare('SELECT notice FROM site_settings').get().notice, 'Keep notice')

    assert.equal((await put('/api/couple/profile', {
      [otherName]: 'Forbidden name', [otherAvatar]: 'Forbidden avatar',
      expected: {},
    })).status, 200)
    let profile = sqlite.prepare('SELECT * FROM couple_profile').get()
    assert.equal(profile[otherName], '')
    assert.equal(profile[otherAvatar], '')
    assert.equal((await put('/api/couple/profile', { [ownName]: 'Own name', quotes: 'Keep quote', expected: { [ownName]: '', quotes: '' } })).status, 200)
    assert.equal((await put('/api/couple/profile', { [ownName]: '', expected: { [ownName]: 'Own name' } })).status, 200)
    profile = sqlite.prepare('SELECT * FROM couple_profile').get()
    assert.equal(profile[ownName], '')
    assert.equal(profile.quotes, 'Keep quote')
  }
})

for (const resource of ['wishes', 'todos']) {
  test(`stale ${resource} toggles cannot reverse a newer completion`, async (t) => {
    const table = `couple_${resource}`
    const { request, sqlite } = fixture(t)
    sqlite.exec(`INSERT INTO ${table} (content, author, created_at) VALUES ('Item', 'tangwz', 1)`)
    const toggle = expected_done => request(`/api/couple/${resource}/1`, {
      method: 'PUT', token: 'test-tangwz', body: { expected_done },
    })
    assert.equal((await toggle(false)).status, 200)
    assert.equal(sqlite.prepare(`SELECT done FROM ${table} WHERE id = 1`).get().done, 1)
    const stale = await toggle(false)
    assert.equal(stale.status, 409)
    assert.equal(stale.headers.get('Cache-Control'), 'no-store')
    assert.match((await stale.json()).error, /刷新/)
    assert.equal(sqlite.prepare(`SELECT done FROM ${table} WHERE id = 1`).get().done, 1)
    assert.equal((await toggle(true)).status, 200)
    assert.equal(sqlite.prepare(`SELECT done FROM ${table} WHERE id = 1`).get().done, 0)
  })

  test(`concurrent ${resource} toggles with the same expected state have one winner`, async (t) => {
    const table = `couple_${resource}`
    const { request, sqlite } = fixture(t, new RegExp(`SELECT done, author FROM ${table}`))
    sqlite.exec(`INSERT INTO ${table} (content, author, created_at) VALUES ('Item', 'tangwz', 1)`)
    const responses = await Promise.all([1, 2].map(() => request(`/api/couple/${resource}/1`, {
      method: 'PUT', token: 'test-tangwz', body: { expected_done: false },
    })))
    assert.deepEqual(responses.map(response => response.status).sort(), [200, 409])
    assert.equal(sqlite.prepare(`SELECT done FROM ${table} WHERE id = 1`).get().done, 1)
  })

  test(`${resource} toggles reject invalid expected states without changing the item`, async (t) => {
    const table = `couple_${resource}`
    const { request, sqlite } = fixture(t)
    sqlite.exec(`INSERT INTO ${table} (content, author, created_at) VALUES ('Item', 'tangwz', 1)`)
    for (const expected_done of [null, 0, 1, 'false', [], {}]) {
      const response = await request(`/api/couple/${resource}/1`, {
        method: 'PUT', token: 'test-tangwz', body: { expected_done },
      })
      assert.equal(response.status, 400)
      assert.equal(sqlite.prepare(`SELECT done FROM ${table} WHERE id = 1`).get().done, 0)
    }
  })

  test(`${resource} toggles reject missing expected state without changing the item`, async (t) => {
    const table = `couple_${resource}`
    const { request, sqlite, env } = fixture(t)
    sqlite.exec(`INSERT INTO ${table} (content, author, created_at) VALUES ('Item', 'tangwz', 1)`)
    for (const body of [undefined, {}]) {
      const response = await request(`/api/couple/${resource}/1`, { method: 'PUT', token: env.TANGWZ_TOKEN, body })
      assert.equal(response.status, 400)
      assert.equal(sqlite.prepare(`SELECT done FROM ${table} WHERE id = 1`).get().done, 0)
    }
  })

  test(`${resource} toggles still enforce ownership with an expected state`, async (t) => {
    const table = `couple_${resource}`
    const { request, sqlite, env } = fixture(t)
    sqlite.exec(`INSERT INTO ${table} (content, author, created_at) VALUES ('Item', 'tangwz', 1)`)
    const response = await request(`/api/couple/${resource}/1`, {
      method: 'PUT', token: env.LIXQ_TOKEN, body: { expected_done: false },
    })
    assert.equal(response.status, 403)
    assert.equal(sqlite.prepare(`SELECT done FROM ${table} WHERE id = 1`).get().done, 0)
  })
}

test('todo deletion checks the expected state at write time, not just at the ownership read', async (context) => {
  const { request, sqlite, env } = fixture(context)
  env.TANGWZ_TOKEN = 'test-token-xxx'
  sqlite.exec("INSERT INTO couple_todos (content, author, created_at) VALUES ('Item', 'tangwz', 1)")
  const remove = expected_done => request('/api/couple/todos/1', {
    method: 'DELETE', token: env.TANGWZ_TOKEN, body: { expected_done },
  })
  const prepare = env.DB.prepare.bind(env.DB)
  let completed = false
  context.mock.method(env.DB, 'prepare', sql => {
    if (!completed && sql.startsWith('DELETE FROM couple_todos')) {
      sqlite.exec('UPDATE couple_todos SET done = 1 WHERE id = 1')
      completed = true
    }
    return prepare(sql)
  })
  const stale = await remove(false)
  assert.equal(completed, true)
  assert.equal(stale.status, 409)
  assert.match((await stale.json()).error, /刷新/)
  assert.equal(sqlite.prepare('SELECT done FROM couple_todos WHERE id = 1').get().done, 1)
  assert.equal((await remove(true)).status, 200)
  assert.equal(sqlite.prepare('SELECT count(*) AS total FROM couple_todos').get().total, 0)
})

test('todo deletion rejects malformed states and preserves the legacy bodyless request', async (context) => {
  const { request, sqlite, env } = fixture(context)
  env.TANGWZ_TOKEN = 'test-token-xxx'
  sqlite.exec("INSERT INTO couple_todos (content, author, created_at) VALUES ('Item', 'tangwz', 1)")
  const remove = body => request('/api/couple/todos/1', { method: 'DELETE', token: env.TANGWZ_TOKEN, body })
  for (const expected_done of [null, 0, 1, 'false', [], {}]) {
    assert.equal((await remove({ expected_done })).status, 400)
  }
  assert.equal((await remove({ expected_done: true })).status, 409)
  assert.equal(sqlite.prepare('SELECT done FROM couple_todos WHERE id = 1').get().done, 0)
  assert.equal((await remove()).status, 200)
  assert.equal(sqlite.prepare('SELECT count(*) AS total FROM couple_todos').get().total, 0)
})

for (const [resource, method, body] of [
  ['moments', 'DELETE'], ['dates', 'DELETE'], ['wishes', 'DELETE'],
  ['todos', 'DELETE'],
  ['wishes', 'PUT', { expected_done: false }], ['todos', 'PUT', { expected_done: false }],
  ['todos', 'DELETE', { expected_done: false }],
]) {
  test(`${body ? 'expected-state ' : ''}${resource} ${method} reports a competing deletion instead of a successful zero-row write`, async (t) => {
    const { request, sqlite, env } = fixture(t)
    const table = `couple_${resource}`
    sqlite.exec(resource === 'dates'
      ? `INSERT INTO ${table} (title, date, author, created_at) VALUES ('Item', '2026-12-25', 'tangwz', 1)`
      : `INSERT INTO ${table} (content, author, created_at) VALUES ('Item', 'tangwz', 1)`)
    const path = `/api/couple/${resource}/1`
    assert.equal((await request(path, { method, body })).status, 401)
    assert.equal((await request(path, { method, body, token: 'test-lixq' })).status, 403)
    assert.equal(sqlite.prepare(`SELECT count(*) AS total FROM ${table}`).get().total, 1)

    let signalSnapshot
    const snapshotRead = new Promise((resolve) => { signalSnapshot = resolve })
    let releaseSnapshot
    const snapshotGate = new Promise((resolve) => { releaseSnapshot = resolve })
    t.after(() => releaseSnapshot())
    const prepare = env.DB.prepare.bind(env.DB)
    const snapshotSql = `SELECT ${method === 'PUT' ? 'done, author' : 'author'} FROM ${table} WHERE id = ?1`
    let holdNextRead = true
    t.mock.method(env.DB, 'prepare', (sql) => {
      const statement = prepare(sql)
      if (holdNextRead && sql === snapshotSql) {
        holdNextRead = false
        const first = statement.first.bind(statement)
        statement.first = async () => {
          const snapshot = await first()
          signalSnapshot()
          await snapshotGate
          return snapshot
        }
      }
      return statement
    })

    const delayedRequest = request(path, { method, body, token: 'test-tangwz' })
    await snapshotRead
    const deleted = await request(path, { method: 'DELETE', token: 'test-tangwz' })
    assert.equal(deleted.status, 200)
    assert.deepEqual(await deleted.json(), { ok: true })
    assert.equal(sqlite.prepare(`SELECT count(*) AS total FROM ${table}`).get().total, 0)
    releaseSnapshot()

    const delayed = await delayedRequest
    assert.equal(delayed.status, 404)
    assert.deepEqual(await delayed.json(), { error: 'not found' })
    assert.equal(sqlite.prepare(`SELECT count(*) AS total FROM ${table}`).get().total, 0)
  })
}

test('guestbook replies survive Worker writes, reload and grouping under the original message', async (t) => {
  const { request } = fixture(t)
  const post = (visitor, body) => request('/api/guestbook', {
    method: 'POST', body, headers: { 'CF-Connecting-IP': `192.0.2.${visitor}` },
  })
  assert.equal((await post(1, { content: '主楼' })).status, 200)
  assert.equal((await post(2, { content: '回复', parent_id: 1 })).status, 200)
  assert.equal((await post(3, { content: '再回复', parent_id: 2 })).status, 200)
  assert.equal((await post(3, { content: '太快', parent_id: 1 })).status, 429)
  const { messages } = await (await request('/api/guestbook')).json()
  assert.deepEqual(messages.map(message => [message.id, message.parent_id]), [[3, 2], [2, 1], [1, null]])
  const grouped = groupGuestbookReplies(messages)
  assert.deepEqual(grouped.topLevel.map(message => message.content), ['主楼'])
  assert.deepEqual(grouped.repliesByParent[1].map(message => message.content), ['回复', '再回复'])
})

test('invalid and missing reply targets never create stray top-level messages or consume a posting slot', async (t) => {
  const { request, sqlite } = fixture(t)
  const post = parentId => request('/api/guestbook', { method: 'POST', body: { content: '留言', parent_id: parentId } })
  for (const invalid of [0, -1, 1.5, '1', true, 2 ** 53]) {
    assert.equal((await post(invalid)).status, 400)
  }
  assert.equal((await post(123)).status, 404)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM guestbook').get().n, 0)
  assert.equal((await post(null)).status, 200)
})

test('before 0008, the guestbook still lists and rate-limits roots without turning a reply into a new thread', async (t) => {
  const { sqlite, request } = fixture(t)
  sqlite.exec(`ALTER TABLE guestbook DROP COLUMN parent_id;
    INSERT INTO guestbook(nickname, content, ip, created_at) VALUES ('Visitor', 'Original', '192.0.2.1', 1)`)
  const path = '/api/guestbook'
  const response = await request(path)
  assert.equal(response.status, 200)
  assert.deepEqual((await response.json()).messages, [
    { id: 1, nickname: 'Visitor', content: 'Original', created_at: 1, parent_id: null },
  ])
  const reply = () => request(path, {
    method: 'POST', body: { content: 'Reply', parent_id: 1 }, headers: { 'CF-Connecting-IP': '192.0.2.2' },
  })
  const rejected = await reply()
  assert.equal(rejected.status, 503)
  assert.match((await rejected.json()).error, /回复.*暂不可用/)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM guestbook').get().n, 1)
  const post = () => request(path, { method: 'POST', body: { content: 'Another root' } })
  const results = await Promise.all([post(), post()])
  assert.deepEqual(results.map(result => result.status).sort(), [200, 429])
  assert.equal(results.find(result => result.status === 429).headers.get('Retry-After'), '60')
  sqlite.exec(readFileSync(new URL('../worker/migrations/0008_guestbook_replies.sql', import.meta.url), 'utf8'))
  assert.equal((await reply()).status, 200)
  const { messages } = await (await request(path)).json()
  assert.deepEqual(messages.map(row => [row.content, row.parent_id]), [['Reply', 1], ['Another root', null], ['Original', null]])
})

test('guestbook reply migration preserves existing messages as roots and accepts new replies', (t) => {
  const sqlite = new DatabaseSync(':memory:')
  t.after(() => sqlite.close())
  sqlite.exec(`CREATE TABLE guestbook (
    id INTEGER PRIMARY KEY AUTOINCREMENT, nickname TEXT NOT NULL, content TEXT NOT NULL,
    ip TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL
  ); INSERT INTO guestbook(nickname, content, created_at) VALUES ('Visitor', 'Original', 1)`)
  sqlite.exec(readFileSync(new URL('../worker/migrations/0008_guestbook_replies.sql', import.meta.url), 'utf8'))
  sqlite.prepare('INSERT INTO guestbook(nickname, content, created_at, parent_id) VALUES (?, ?, ?, ?)').run('Reply', 'New', 2, 1)
  const rows = sqlite.prepare('SELECT content, parent_id FROM guestbook ORDER BY id').all()
  assert.deepEqual(rows.map(row => [row.content, row.parent_id]), [['Original', null], ['New', 1]])
  assert.equal(sqlite.prepare('PRAGMA foreign_key_list(guestbook)').get(), undefined)
})

test('parallel guestbook requests share one atomic per-IP rate limit', async (t) => {
  const { request, sqlite } = fixture(t, /SELECT created_at FROM guestbook/)
  const responses = await Promise.all(['First', 'Second'].map((content) =>
    request('/api/guestbook', { method: 'POST', body: { content }, headers: { 'CF-Connecting-IP': '192.0.2.1' } }),
  ))
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 429])
  assert.equal(responses.find((r) => r.status === 429).headers.get('Retry-After'), '60')
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM guestbook').get().n, 1)
  assert.equal((await request('/api/guestbook', {
    method: 'POST', body: { content: 'Different visitor' }, headers: { 'CF-Connecting-IP': '192.0.2.2' },
  })).status, 200)
})

test('auth limiter counts per-minute window and rejects past the cap', async (t) => {
  const { request } = fixture(t)
  const statuses = []
  for (let i = 0; i < 31; i++) {
    statuses.push((await request('/api/couple/check', { token: 'test-tangwz' })).status)
  }
  assert.equal(statuses.filter((s) => s === 200).length, 30)
  assert.equal(statuses[30], 429)
  // 限频按 IP 分桶：另一个 IP 不受影响
  assert.equal((await request('/api/couple/check', { token: 'test-tangwz', headers: { 'CF-Connecting-IP': '192.0.2.9' } })).status, 200)
  // 独立计数：遥测上报有自己的上限（10/分钟），互不挤占。
  // 遥测的内存兜底限频桶是模块级共享（按 IP 键），传独立 IP 隔离其他测试的遗留计数。
  const telemetry = []
  for (let i = 0; i < 11; i++) {
    telemetry.push((await request('/api/telemetry', { method: 'POST', body: { kind: 'error', code: 'TypeError', route: '/', release: 'test' }, headers: { 'CF-Connecting-IP': '192.0.2.7' } })).status)
  }
  assert.equal(telemetry.filter((s) => s === 204).length, 10)
  assert.equal(telemetry[10], 429)
  // auth 桶与遥测桶互不干扰：遥测 429 后 auth 计数继续（31+2 = 仍超限）
  assert.equal((await request('/api/couple/check', { token: 'test-tangwz' })).status, 429)
})

test('sitemap includes public pages and published articles without private routes', async (t) => {
  const { request, sqlite } = fixture(t)
  seedPost(sqlite, 'public-article')
  seedPost(sqlite, 'private-draft', 'tangwz', 'draft')
  const response = await request('/sitemap.xml')
  assert.equal(response.status, 200)
  const xml = await response.text()
  assert.ok(xml.includes('/blog/public-article</loc>'))
  assert.ok(!xml.includes('private-draft'))
  assert.ok(!xml.includes('/todos'))
  assert.ok(!xml.includes('/admin'))
})

test('sitemap HEAD populates the GET cache with the full XML but returns no body', async (t) => {
  const { request, sqlite, env } = fixture(t)
  seedPost(sqlite, 'head-first-article')
  const stored = new Map()
  t.mock.method(caches.default, 'match', async (key) => stored.get(key.url)?.clone())
  t.mock.method(caches.default, 'put', async (key, response) => {
    assert.equal(key.method, 'GET')
    stored.set(key.url, response.clone())
  })

  const head = await request('/sitemap.xml?first=head', { method: 'HEAD' })
  assert.equal(head.status, 200)
  assert.equal(head.headers.get('Content-Type'), 'application/xml; charset=utf-8')
  assert.equal(head.headers.get('Cache-Control'), 'public, max-age=300')
  assert.equal(head.headers.get('X-Content-Type-Options'), 'nosniff')
  assert.equal(await head.text(), '')

  env.DB = { prepare() { throw new Error('GET must reuse the sitemap cached by HEAD') } }
  const get = await request('/sitemap.xml?then=get')
  assert.equal(get.status, 200)
  assert.deepEqual([...get.headers], [...head.headers])
  assert.match(await get.text(), /\/blog\/head-first-article<\/loc>/)
  assert.equal(stored.size, 1)
})

test('sitemap HEAD strips a cached GET body while preserving its status and headers', async (t) => {
  const { request, env } = fixture(t)
  env.DB = { prepare() { throw new Error('HEAD must reuse the cached sitemap') } }
  const cached = new Response('<urlset><url>cached</url></urlset>', {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
      ETag: '"cached-sitemap"',
    },
  })
  t.mock.method(caches.default, 'match', async (key) => {
    assert.equal(key.url, 'https://api.test/sitemap.xml')
    assert.equal(key.method, 'GET')
    return cached.clone()
  })
  t.mock.method(caches.default, 'put', async () => assert.fail('A cache hit must not be rewritten'))

  const response = await request('/sitemap.xml?cached=1', { method: 'HEAD' })
  assert.equal(response.status, cached.status)
  assert.deepEqual([...response.headers], [...cached.headers])
  assert.equal(await response.text(), '')
})

test('sitemap failures use the normal error envelope', async (t) => {
  const { request, env } = fixture(t)
  const original = console.error
  console.error = () => {}
  t.after(() => { console.error = original })
  env.DB = { prepare() { throw new Error('database unavailable') } }
  const response = await request('/sitemap.xml')
  assert.equal(response.status, 500)
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
  assert.ok((await response.json()).error)
})

test('query-index migration is idempotent and query plans use its indexes', (t) => {
  const { sqlite } = fixture(t)
  seedPost(sqlite, 'existing-post')
  for (const index of ['idx_posts_status_created', 'idx_posts_status_updated', 'idx_guestbook_ip_created', 'idx_guestbook_created']) {
    sqlite.exec(`DROP INDEX ${index}`)
  }
  sqlite.exec(indexMigration)
  sqlite.exec(indexMigration)
  assert.equal(sqlite.prepare('SELECT slug FROM posts').get().slug, 'existing-post')
  const plans = [
    ["SELECT slug FROM posts WHERE status = 'published' ORDER BY created_at DESC, id DESC LIMIT 20", 'idx_posts_status_created'],
    ["SELECT 1 FROM guestbook WHERE ip = '192.0.2.1' AND created_at > 0", 'idx_guestbook_ip_created'],
  ]
  for (const [sql, index] of plans) {
    assert.ok(sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all().some((row) => row.detail.includes(index)))
  }
})
