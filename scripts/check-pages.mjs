import assert from 'node:assert/strict'
const base = process.env.PAGES_BASE || 'http://127.0.0.1:8788'
const api = process.env.PAGES_API || (new URL(base).hostname === '127.0.0.1' ? 'http://127.0.0.1:8787' : 'https://srv.tangwz.cn')
for (const [path, status] of [['/', 200], ['/tangwz', 200], ['/blog', 200], ['/admin', 200], ['/trips', 200], ['/memories', 200], ['/no-such-page-20261113', 404], ['/blog/no-such-post-20261113', 404]]) {
  const response = await fetch(base + path)
  const html = await response.text()
  assert.equal(response.status, status, path)
  assert.match(html, new RegExp(`<link rel="canonical" href="https://www.tangwz.cn${path.replaceAll('/', '\\/')}"`))
  assert.match(response.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/)
  const reporting = response.headers.get('Content-Security-Policy-Report-Only')
  assert.ok(reporting, `${path}: reporting policy`)
  const scriptSources = reporting.split(';').find(part => part.trim().startsWith('script-src '))?.trim().split(/\s+/).slice(1)
  assert.deepEqual(scriptSources, ["'self'", 'https://static.cloudflareinsights.com/beacon.min.js', 'https://static.cloudflareinsights.com/beacon.min.js/'])
  if (status === 404 || ['/admin', '/trips', '/memories'].includes(path)) {
    assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow')
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
  }
  console.log(`${status} ${path}: metadata, headers OK`)
}
const head = await fetch(base + '/no-such-page-20261113', { method: 'HEAD' })
assert.equal(head.status, 404)
assert.equal(await head.text(), '')
for (const path of ['/.vite/manifest.json', '/.vite/', '/assets/.vite/manifest.json', '/assets/index.js.map']) {
  for (const method of ['GET', 'HEAD']) {
    const response = await fetch(base + path, { method })
    assert.equal(response.status, 404, `${method} ${path}`)
    assert.equal(response.headers.get('Cache-Control'), 'no-store', `${method} ${path}`)
    assert.equal(await response.text(), '', `${method} ${path}`)
  }
  console.log(`404 ${path}: private build metadata blocked for GET/HEAD`)
}
const listResponse = await fetch(api + '/api/posts?limit=1')
assert.equal(listResponse.status, 200, '/api/posts must be healthy for the article metadata check')
const list = await listResponse.json()
assert.ok(Array.isArray(list.posts), '/api/posts must return a posts array')
if (list.posts.length) {
  const post = list.posts[0]
  const response = await fetch(`${base}/blog/${encodeURIComponent(post.slug)}`)
  const html = await response.text()
  assert.equal(response.status, 200)
  assert.ok(html.includes('<meta property="og:type" content="article"'))
  console.log('Published article: 200 with crawler-visible article metadata')
} else if (process.env.PAGES_ALLOW_EMPTY_POSTS === '1') {
  console.log('No published article at this API (explicitly allowed); article metadata check skipped')
} else {
  assert.fail('No published article at this API; article metadata check would be silently skipped. Set PAGES_ALLOW_EMPTY_POSTS=1 only for a genuinely empty blog.')
}
