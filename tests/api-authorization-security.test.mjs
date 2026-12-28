import assert from 'node:assert/strict'
import { timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import worker from '../worker/src/index.ts'

Object.defineProperty(crypto.subtle, 'timingSafeEqual', {
  value: (a, b) => timingSafeEqual(new Uint8Array(a), new Uint8Array(b)), configurable: true,
})
globalThis.caches = { default: { async match() {}, async put() {}, async delete() { return true } } }

const schema = readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8')
const authors = ['tangwz', 'lixq']
const tokenFor = (author) => `test-${author}`
const postInput = (patch = {}) => ({ title: 'Updated title', content_md: 'Updated private content', status: 'draft', ...patch })

function fixture(t) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  sqlite.exec(schema)
  t.after(() => sqlite.close())
  const DB = {
    prepare(sql) {
      let parameters = {}
      return {
        bind(...args) { parameters = Object.fromEntries(args.map((value, index) => [`?${index + 1}`, value])); return this },
        async first() { return sqlite.prepare(sql).get(parameters) ?? null },
        async all() { return { results: sqlite.prepare(sql).all(parameters), success: true } },
        execute() {
          const result = sqlite.prepare(sql).run(parameters)
          return { success: true, meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) } }
        },
        async run() { return this.execute() },
      }
    },
    async batch(statements) {
      sqlite.exec('BEGIN')
      try {
        const results = statements.map((statement) => statement.execute())
        sqlite.exec('COMMIT')
        return results
      } catch (cause) { sqlite.exec('ROLLBACK'); throw cause }
    },
  }
  const env = {
    DB, ALLOWED_ORIGINS: 'https://site.test', ADMIN_TOKEN: 'test-admin',
    TANGWZ_TOKEN: tokenFor('tangwz'), LIXQ_TOKEN: tokenFor('lixq'), DEVICE_TOKENS: 'tangwz-pc:test-device',
  }
  let sequence = 0
  async function request(path, { method = 'GET', token, body } = {}) {
    const pending = []
    // Each synthetic request has its own IP so authorization is tested independently of rate limits.
    const response = await worker.fetch(new Request(`https://api.test${path}`, {
      method,
      headers: {
        Origin: 'https://site.test', 'CF-Connecting-IP': `198.51.100.${++sequence}`,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': body instanceof Blob ? body.type : 'application/json' } : {}),
      },
      body: body instanceof Blob ? body : JSON.stringify(body),
    }), env, { waitUntil: (promise) => pending.push(promise) })
    await Promise.all(pending)
    return response
  }
  for (const [index, author] of authors.entries()) {
    const id = index + 1
    sqlite.prepare('INSERT INTO posts(slug,title,content_md,status,author,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
      .run(`${author}-draft`, `${author} draft`, `${author} confidential body`, 'draft', author, id, id)
    sqlite.prepare('INSERT INTO posts(slug,title,content_md,status,author,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
      .run(`${author}-published`, `${author} published`, `${author} public body`, 'published', author, id, id)
    sqlite.prepare('INSERT INTO couple_moments(id,author,content,images,created_at) VALUES (?,?,?,?,?)').run(id, author, 'A moment', '[]', id)
    sqlite.prepare('INSERT INTO couple_dates(id,title,date,author,created_at) VALUES (?,?,?,?,?)').run(id, 'A date', '2026-12-04', author, id)
    for (const table of ['couple_wishes', 'couple_todos']) sqlite.prepare(`INSERT INTO ${table}(id,content,author,created_at) VALUES (?,?,?,?)`).run(id, 'A wish or todo', author, id)
    sqlite.prepare('INSERT INTO nest_journal(id,book,title,entry_date,content,author,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(id, 'diary', 'A journal page', '2026-12-04', 'Journal confidential body', author, id, id)
    sqlite.prepare('INSERT INTO couple_trips(id,title,destination,start_date,end_date,status,author,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(id, 'A trip', 'A destination', '2026-12-04', '2026-12-05', 'completed', author, id, id)
    sqlite.prepare('INSERT INTO couple_places(id,name,city,visited_on,note,author,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(id, 'A place', 'A city', '2026-12-04', 'Place confidential note', author, id, id)
  }
  return { sqlite, request, env }
}

test('anonymous and invalid credentials cannot read private collections or perform any protected write', async (t) => {
  const { sqlite, request, env } = fixture(t)
  sqlite.exec("INSERT INTO guestbook(id,nickname,content,created_at) VALUES(1,'Guest','Kept message',1)")
  const businessTables = sqlite.prepare(`SELECT name FROM sqlite_schema
    WHERE type = 'table' AND name NOT GLOB 'sqlite_*' AND name != 'rate_limit'`).all()
  sqlite.exec('CREATE TEMP TABLE business_writes (resource TEXT, operation TEXT)')
  for (const { name } of businessTables) {
    for (const operation of ['INSERT', 'UPDATE', 'DELETE']) {
      sqlite.exec(`CREATE TEMP TRIGGER record_${name}_${operation} AFTER ${operation} ON main.${name}
        BEGIN INSERT INTO business_writes VALUES ('${name}', '${operation}'); END`)
    }
  }
  const writes = sqlite.prepare('SELECT * FROM business_writes')
  const changes = sqlite.prepare('SELECT total_changes() AS count')
  env.PUBLIC_IMG_BASE = 'https://images.test/gallery'
  env.IMAGES = {
    async head() { return null },
    async put() { sqlite.exec("INSERT INTO business_writes VALUES ('images', 'PUT')") },
  }
  const routes = [
    ['/api/admin/posts', 'GET'], ['/api/admin/posts/tangwz-draft', 'GET'], ['/api/admin/posts', 'POST'], ['/api/admin/posts/tangwz-draft', 'DELETE'],
    ['/api/couple/check', 'GET'], ['/api/couple/profile', 'PUT'], ['/api/site/settings', 'PUT'],
    ['/api/couple/moments', 'POST'], ['/api/couple/moments/1', 'DELETE'],
    ['/api/couple/dates', 'POST'], ['/api/couple/dates/1', 'DELETE'],
    ['/api/couple/wishes', 'POST'], ['/api/couple/wishes/1', 'PUT'], ['/api/couple/wishes/1', 'DELETE'],
    ['/api/couple/todos', 'GET'], ['/api/couple/todos', 'POST'], ['/api/couple/todos/1', 'PUT'], ['/api/couple/todos/1', 'DELETE'],
    ['/api/nest/journal', 'GET'], ['/api/nest/journal/1', 'GET'], ['/api/nest/journal', 'POST'], ['/api/nest/journal/1', 'PUT'], ['/api/nest/journal/1', 'DELETE'],
    ['/api/couple/trips', 'GET'], ['/api/couple/trips/1', 'GET'], ['/api/couple/trips', 'POST'], ['/api/couple/trips/1', 'PUT'], ['/api/couple/trips/1', 'DELETE'],
    ['/api/couple/trips/1/todos', 'POST'], ['/api/couple/trips/1/journal', 'POST'],
    ['/api/couple/places', 'GET'], ['/api/couple/places/1', 'GET'], ['/api/couple/places', 'POST'], ['/api/couple/places/1', 'PUT'], ['/api/couple/places/1', 'DELETE'],
    ['/api/guestbook/1', 'DELETE'], ['/api/upload', 'POST'], ['/api/heartbeat', 'POST'],
  ]
  for (const token of [undefined, 'test-invalid']) {
    for (const [path, method] of routes) {
      const before = changes.get().count
      const body = path === '/api/upload' ? new Blob(['test image'], { type: 'image/png' }) : method === 'GET' ? undefined : {}
      const response = await request(path, { token, method, body })
      assert.equal(response.status, 401, `${method} ${path}`)
      assert.equal(response.headers.get('Cache-Control'), 'no-store', path)
      const privateCollection = /^\/api\/(?:nest\/journal|couple\/(?:trips|places))/.test(path)
      assert.deepEqual(await response.json(), { error: privateCollection ? '请先输入两个人的空间口令' : 'unauthorized' }, `${method} ${path}`)
      if (!token) assert.equal(changes.get().count, before, `anonymous ${method} ${path} must not write any rows`)
      assert.deepEqual(writes.all(), [], `${method} ${path} must not write business data`)
    }
  }
})

test('drafts stay author-scoped in lists and both detail routes while published posts remain public', async (t) => {
  const { request } = fixture(t)
  const publicList = await (await request('/api/posts')).json()
  assert.deepEqual(publicList.posts.map((post) => post.slug).sort(), ['lixq-published', 'tangwz-published'])
  for (const author of authors) {
    const other = authors.find((value) => value !== author)
    const token = tokenFor(author)
    const ownList = await (await request('/api/admin/posts', { token })).json()
    assert.deepEqual(ownList.posts.map((post) => post.author), [author, author])
    for (const prefix of ['/api/posts', '/api/admin/posts']) {
      assert.equal((await request(`${prefix}/${author}-draft`, { token })).status, 200)
      const denied = await request(`${prefix}/${other}-draft`, { token })
      // 对方草稿与不存在的 slug 响应一致，不泄露草稿存在性
      assert.equal(denied.status, 404)
      assert.deepEqual(await denied.json(), { error: 'not found' })
    }
    assert.equal((await request(`/api/posts/${author}-draft`)).status, 404)
    assert.equal((await request(`/api/posts/${author}-published`)).status, 200)
    assert.equal((await request(`/api/posts/${author}-draft`, { token: 'test-admin' })).status, 200)
  }
})

test('post writes preserve ownership and reject cross-author modification and deletion', async (t) => {
  const { sqlite, request } = fixture(t)
  for (const author of authors) {
    const other = authors.find((value) => value !== author)
    const token = tokenFor(author)
    const previous = sqlite.prepare('SELECT id, updated_at, content_md FROM posts WHERE slug=?').get(`${other}-draft`)
    // 撞对方 slug 与普通 slug 占用同为 409，删对方文章与不存在同为 404：不泄露草稿存在性
    assert.equal((await request('/api/admin/posts', { method: 'POST', token, body: postInput({ slug: `${other}-draft`, author }) })).status, 409)
    assert.equal((await request(`/api/admin/posts/${other}-draft`, {
      method: 'DELETE', token,
      body: { expected_post_id: previous.id, expected_updated_at: previous.updated_at },
    })).status, 404)
    assert.equal(sqlite.prepare('SELECT content_md FROM posts WHERE slug=?').get(`${other}-draft`).content_md, previous.content_md)
    assert.equal((await request('/api/admin/posts', { method: 'POST', token, body: postInput({ slug: `${author}-new`, author: other }) })).status, 200)
    assert.equal(sqlite.prepare('SELECT author FROM posts WHERE slug=?').get(`${author}-new`).author, author)
    assert.equal((await request('/api/admin/posts', {
      method: 'POST', token: 'test-admin',
      body: postInput({
        slug: `${author}-draft`, author: other,
        expected_post_id: sqlite.prepare('SELECT id FROM posts WHERE slug=?').get(`${author}-draft`).id,
        expected_updated_at: sqlite.prepare('SELECT updated_at FROM posts WHERE slug=?').get(`${author}-draft`).updated_at,
      }),
    })).status, 200)
    assert.equal(sqlite.prepare('SELECT author FROM posts WHERE slug=?').get(`${author}-draft`).author, author)
  }
})

test('legacy couple collections infer authors and enforce ownership for toggles and deletion', async (t) => {
  const { sqlite, request } = fixture(t)
  for (const [collection, body, toggle] of [
    ['moments', { content: 'A new moment', images: [] }, false],
    ['dates', { title: 'A date', date: '2026-12-04', repeat: true }, false],
    ['wishes', { content: 'A new wish' }, true],
    ['todos', { content: 'A new todo' }, true],
  ]) {
    for (const [index, author] of authors.entries()) {
      const other = authors.find((value) => value !== author)
      const otherId = index === 0 ? 2 : 1
      const token = tokenFor(author)
      const denied = await request(`/api/couple/${collection}/${otherId}`, { method: 'DELETE', token })
      assert.equal(denied.status, 403, collection)
      if (toggle) assert.equal((await request(`/api/couple/${collection}/${otherId}`, { method: 'PUT', token, body: { expected_done: false } })).status, 403, collection)
      const created = await request(`/api/couple/${collection}`, { method: 'POST', token, body: { ...body, author: other } })
      assert.equal(created.status, 200, collection)
      const id = (await created.json()).id
      assert.equal(sqlite.prepare(`SELECT author FROM couple_${collection} WHERE id=?`).get(id).author, author)
      if (toggle) {
        assert.equal((await request(`/api/couple/${collection}/${id}`, { method: 'PUT', token, body: { expected_done: false } })).status, 200)
        assert.equal(sqlite.prepare(`SELECT done FROM couple_${collection} WHERE id=?`).get(id).done, 1)
      }
      assert.equal((await request(`/api/couple/${collection}/${id}`, { method: 'DELETE', token })).status, 200)
      assert.equal((await request(`/api/couple/${collection}/${id}`, { method: 'DELETE', token })).status, 404)
    }
  }
})

test('profile and system-settings partial updates preserve the other author and mirror allowed avatars', async (t) => {
  const { sqlite, request } = fixture(t)
  sqlite.exec("INSERT INTO couple_profile(id,name1,name2,avatar1,avatar2) VALUES(1,'Name One','Name Two','/one.png','/two.png')")
  sqlite.exec("INSERT INTO site_settings(id,tangwz_avatar,lixq_avatar,tangwz_city,lixq_city) VALUES(1,'/one.png','/two.png','City One','City Two')")
  assert.equal((await request('/api/couple/profile', { method: 'PUT', token: tokenFor('tangwz'), body: {
    name1: 'New One', name2: 'Unwanted', avatar1: '/new-one.png', avatar2: 'javascript:unwanted', quotes: 'Shared quote',
    expected: { name1: 'Name One', avatar1: '/one.png', quotes: '' },
  } })).status, 200)
  const profile = sqlite.prepare('SELECT * FROM couple_profile').get()
  assert.equal(profile.name1, 'New One')
  assert.equal(profile.name2, 'Name Two')
  assert.equal(profile.avatar2, '/two.png')
  assert.equal(profile.quotes, 'Shared quote')
  assert.equal(sqlite.prepare('SELECT tangwz_avatar FROM site_settings').get().tangwz_avatar, '/new-one.png')
  assert.equal((await request('/api/site/settings', { method: 'PUT', token: tokenFor('lixq'), body: {
    tangwz_avatar: 'javascript:unwanted', lixq_avatar: '/new-two.png', tangwz_city: 'Unwanted', lixq_city: 'New City Two', notice: 'Shared notice',
    expected: { lixq_avatar: '/two.png', lixq_city: 'City Two', notice: '' },
  } })).status, 200)
  const settings = sqlite.prepare('SELECT * FROM site_settings').get()
  assert.equal(settings.tangwz_avatar, '/new-one.png')
  assert.equal(settings.tangwz_city, 'City One')
  assert.equal(settings.lixq_city, 'New City Two')
  assert.equal(settings.notice, 'Shared notice')
  assert.equal(sqlite.prepare('SELECT avatar2 FROM couple_profile').get().avatar2, '/new-two.png')
  assert.equal((await request('/api/site/settings', { method: 'PUT', token: tokenFor('lixq'), body: { lixq_avatar: 'javascript:unwanted', expected: { lixq_avatar: '/new-two.png' } } })).status, 400)
})

test('journal and travel reject cross-author destructive writes, stale versions, and route suffix tricks', async (t) => {
  const { sqlite, request } = fixture(t)
  const token = tokenFor('lixq')
  for (const path of ['/api/nest/journal/1', '/api/couple/trips/1', '/api/couple/places/1']) {
    assert.equal((await request(path, { method: 'DELETE', token, body: { version: 1 } })).status, 403, path)
    assert.equal((await request(path, { method: 'DELETE', token: tokenFor('tangwz'), body: { version: 2 } })).status, 409, path)
    assert.equal((await request(path, { token })).status, 200, 'the two authors intentionally share reads')
    for (const suffix of ['.0', 'x', '/unexpected', '%00']) assert.equal((await request(`${path}${suffix}`, { method: 'DELETE', token, body: { version: 1 } })).status, 404)
  }
  for (const table of ['nest_journal', 'couple_trips', 'couple_places']) assert.equal(sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n, 2)
})

test('couple and device tokens cannot delete public guestbook messages', async (t) => {
  const { sqlite, request } = fixture(t)
  sqlite.exec("INSERT INTO guestbook(id,nickname,content,created_at) VALUES(1,'Guest','Kept message',1)")
  for (const token of [tokenFor('tangwz'), tokenFor('lixq'), 'test-device']) assert.equal((await request('/api/guestbook/1', { method: 'DELETE', token })).status, 401)
  const listed = await (await request('/api/guestbook')).json()
  assert.equal(listed.messages[0].content, 'Kept message')
  assert.ok(!('ip' in listed.messages[0]))
  assert.equal((await request('/api/guestbook/1', { method: 'DELETE', token: 'test-admin' })).status, 200)
  assert.equal((await request('/api/guestbook/1', { method: 'DELETE', token: 'test-admin' })).status, 404)
})
