import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lixqConfig, tangwzConfig } from '../src/config.ts'
import {
  articleMetadata,
  canonicalUrl,
  errorMetadata,
  metadataFields,
  pageMetadata,
  SITE_ORIGIN,
} from '../src/lib/site-metadata.ts'

const publicPages = ['/', '/tangwz', '/lixq', '/blog', '/love', '/nest', '/guestbook', '/about']

test('existing public page descriptions are route-specific and grounded in page content', () => {
  const descriptions = ['/', '/blog', '/love', '/nest', '/guestbook', '/about']
    .map((path) => pageMetadata(path).description)
  assert.ok(descriptions.every((description) => description.length > 0))
  assert.equal(new Set(descriptions).size, descriptions.length)

  assert.match(pageMetadata('/').description, /个人主页.*情侣空间.*博客/)
  assert.match(pageMetadata('/blog').description, /文章、笔记与生活记录/)
  assert.match(pageMetadata('/love').description, /日常动态、纪念日与共同心愿/)
  assert.match(pageMetadata('/nest').description, /庭院与房间.*书架故事/)
  assert.match(pageMetadata('/guestbook').description, /浏览留言并留下/)
  assert.match(pageMetadata('/about').description, /小站.*主页.*技术/)
  assert.equal(pageMetadata('/tangwz').description, tangwzConfig.quote)
  assert.equal(pageMetadata('/lixq').description, lixqConfig.quote)
})

test('Open Graph metadata matches the declared Chinese locale and square site image', () => {
  for (const path of publicPages) {
    const fields = metadataFields(pageMetadata(path))
    assert.equal(fields['og:locale'], 'zh_CN')
    assert.equal(fields['og:image'], `${SITE_ORIGIN}/avatar.jpg`)
    assert.equal(fields['og:image:width'], '1080')
    assert.equal(fields['og:image:height'], '1080')
    assert.equal(fields['og:image:alt'], 'Tangwz 的头像')
  }
})

test('article metadata preserves supplementary Unicode while normalizing keyword whitespace and malformed surrogates', () => {
  const article = articleMetadata('/blog/unicode', {
    title: '猫咪 🐈‍⬛ 故事',
    summary: '音乐符号 🎼 与表情 🙂',
    tags: ['旅行 🧳', '旅行\u3000🧳', `孤立高位 \ud800 标签`, `孤立低位 \udc00 标签`],
    status: 'published',
  })
  assert.equal(article.articleTitle, '猫咪 🐈‍⬛ 故事')
  assert.equal(article.description, '音乐符号 🎼 与表情 🙂')
  assert.deepEqual(article.keywords, ['旅行 🧳', '孤立高位 标签', '孤立低位 标签'])
  assert.doesNotMatch(`${article.articleTitle}${article.description}${article.keywords.join('')}`, /[\ud800-\udfff]/u)
})

test('zero-width space cannot stand in for a public title or consume the sharing text limit', () => {
  const empty = articleMetadata('/blog/blank', { title: '​ ​' })
  assert.equal(empty.status, 503)
  assert.equal(empty.noindex, true)
  const meta = articleMetadata('/blog/visible', {
    title: '​'.repeat(200) + '猫 🐈‍⬛', summary: 'first​second', tags: ['first second', 'first​second', '​'],
  })
  assert.equal(meta.articleTitle, '猫 🐈‍⬛')
  assert.equal(meta.description, 'first second')
  assert.deepEqual(meta.keywords, ['first second'])
})

test('keyword whitespace normalization precedes the text cap so equivalent labels retain the same suffix', () => {
  const keyword = 'prefix' + '　'.repeat(75) + 'tail 🐈'
  const meta = articleMetadata('/blog/keywords', { title: 'Keywords', tags: [keyword, 'prefix tail 🐈'] })
  assert.deepEqual(meta.keywords, ['prefix tail 🐈'])
})

test('word-joiner-only metadata cannot produce an invisible title or keyword', () => {
  const empty = articleMetadata('/blog/blank-joiner', { title: '⁠⁠' })
  assert.equal(empty.noindex, true)
  assert.equal(empty.status, 503)
  const meta = articleMetadata('/blog/joiner', { title: 'Visible⁠title', summary: 'First⁠Second', tags: ['⁠', 'First Second', 'First⁠Second'] })
  assert.equal(meta.articleTitle, 'Visible title')
  assert.equal(meta.description, 'First Second')
  assert.deepEqual(meta.keywords, ['First Second'])
})

test('canonical URLs reject malformed Unicode instead of advertising replacement-character article paths', () => {
  for (const path of ['/blog/\ud800', '/blog/bad\udfff#section']) {
    assert.equal(canonicalUrl(path), `${SITE_ORIGIN}/`)
  }
  assert.equal(canonicalUrl('/blog/猫🐈'), `${SITE_ORIGIN}/blog/%E7%8C%AB%F0%9F%90%88`)
})

test('canonical URLs preserve trailing article-path spaces instead of naming a different slug', () => {
  assert.equal(canonicalUrl('/blog/chapter '), `${SITE_ORIGIN}/blog/chapter%20`)
  assert.equal(canonicalUrl('/blog/chapter  '), `${SITE_ORIGIN}/blog/chapter%20%20`)
  assert.equal(canonicalUrl('/blog/chapter ?ref=share#part'), `${SITE_ORIGIN}/blog/chapter%20`)
})

test('encoded dot-segment articles fail closed without a mismatched origin or metadata fetch', async () => {
  const { resolveMetadata } = await import('../src/lib/resolve-metadata.ts')
  for (const slug of ['%2e', '%2E%2E', '.', '..']) {
    const calls = []
    const meta = await resolveMetadata(`/blog/${slug}`, 'https://api.test', async url => {
      calls.push(url)
      return Response.json({ post: { status: 'published', title: 'Dot segment', summary: 'Summary' } })
    })
    assert.deepEqual(calls, [], slug)
    assert.equal(meta.status, 404, slug)
    assert.equal(metadataFields(meta).robots, 'noindex, nofollow', slug)
  }
})

test('double-encoded dot segments stay data after one metadata decode', async () => {
  const { resolveMetadata } = await import('../src/lib/resolve-metadata.ts')
  const calls = []
  const meta = await resolveMetadata('/blog/%252e%252e', 'https://api.test', async url => {
    calls.push(url)
    return Response.json({ error: 'not found' }, { status: 404 })
  })
  assert.deepEqual(calls, ['https://api.test/api/posts/%252e%252e'])
  assert.equal(meta.status, 404)
  assert.equal(meta.noindex, true)
})

test('unencodable article paths return noindex 404 without throwing or fetching', async () => {
  const { resolveMetadata } = await import('../src/lib/resolve-metadata.ts')
  for (const slug of ['bad\ud800', '\udfff', '%ED%A0%80']) {
    let requests = 0
    const meta = await resolveMetadata(`/blog/${slug}`, 'https://api.test', async () => { requests++; throw new Error('must not fetch') })
    assert.equal(requests, 0)
    assert.equal(meta.status, 404)
    assert.equal(meta.noindex, true)
  }
})

test('article paths with URL-normalized controls fail closed before fetching mismatched metadata', async () => {
  const { resolveMetadata } = await import('../src/lib/resolve-metadata.ts')
  for (const slug of ['line\nbreak', 'tab\tname', 'carriage\rreturn', '%00', '%0A', '%7f']) {
    const calls = []
    const meta = await resolveMetadata(`/blog/${slug}`, 'https://api.test', async url => {
      calls.push(url)
      return Response.json({ post: { status: 'published', title: 'Control path', summary: 'Summary' } })
    })
    assert.deepEqual(calls, [], slug)
    assert.equal(meta.status, 404, slug)
    assert.equal(meta.noindex, true, slug)
  }
})

test('metadata resolution ignores query and fragment before fetching the canonical article slug', async () => {
  const { resolveMetadata } = await import('../src/lib/resolve-metadata.ts')
  for (const path of ['/blog/%E9%9B%AA?ref=feed#part', '/blog/%E9%9B%AA/#part', '/blog/%E9%9B%AA/']) {
    const calls = []
    const meta = await resolveMetadata(path, 'https://api.test', async (url) => {
      calls.push(url)
      return Response.json({ post: { status: 'published', title: '雪', summary: 'Summary' } })
    })
    assert.deepEqual(calls, ['https://api.test/api/posts/%E9%9B%AA'])
    assert.equal(meta.publishedArticle, true)
    assert.equal(meta.path, '/blog/%E9%9B%AA')
    assert.equal(metadataFields(meta)['og:url'], `${SITE_ORIGIN}/blog/%E9%9B%AA`)
  }
})

test('metadata matches case-insensitive route paths without folding article slugs or extra slashes', async () => {
  const { resolveMetadata } = await import('../src/lib/resolve-metadata.ts')
  assert.equal(pageMetadata('/BLOG').status, 200)
  assert.equal(pageMetadata('/BLOG').path, '/blog')
  assert.equal(pageMetadata('/lOvE/').status, 200)
  assert.equal(pageMetadata('/lOvE/').path, '/love')
  assert.equal(pageMetadata('/blog//').status, 404)
  assert.equal(pageMetadata('/blog///').status, 404)

  const calls = []
  const meta = await resolveMetadata('/BlOg/CaseSensitive', 'https://api.test', async (url) => {
    calls.push(url)
    return Response.json({ post: { status: 'published', title: 'Case-sensitive slug', summary: 'Summary' } })
  })
  assert.deepEqual(calls, ['https://api.test/api/posts/CaseSensitive'])
  assert.equal(meta.status, 200)
  assert.equal(meta.path, '/blog/CaseSensitive')
})

test('initial article sharing retains validated author dates and keywords from the public response', async () => {
  const { resolveMetadata } = await import('../src/lib/resolve-metadata.ts')
  const post = { status: 'published', title: 'Public article', summary: 'Summary', author: 'lixq',
    tags: '旅行,旅行,生活', created_at: 1000, updated_at: 2000, content_md: 'not metadata' }
  const meta = await resolveMetadata('/blog/initial', 'https://api.test', async () => Response.json({ post }))
  assert.equal(meta.author, 'lixq')
  assert.equal(meta.datePublished, new Date(1000).toISOString())
  assert.equal(meta.dateModified, new Date(2000).toISOString())
  assert.deepEqual(meta.keywords, ['旅行', '生活'])
  assert.equal(Object.hasOwn(meta, 'content_md'), false)
  const invalid = await resolveMetadata('/blog/invalid-fields', 'https://api.test', async () => Response.json({
    post: { ...post, author: {}, tags: null, created_at: 'bad', updated_at: -Infinity },
  }))
  assert.equal(invalid.status, 200)
  assert.equal(invalid.author, undefined)
  assert.equal(invalid.datePublished, undefined)
  assert.equal(invalid.dateModified, undefined)
  assert.equal(invalid.keywords, undefined)
})

test('SEO copy improvements preserve private and error route indexing and canonical behavior', () => {
  for (const path of ['/admin', '/admin/love', '/todos', '/trips', '/memories', '/unknown']) {
    const meta = pageMetadata(path)
    assert.equal(meta.noindex, true)
    assert.equal(metadataFields(meta).robots, 'noindex, nofollow')
    assert.equal(metadataFields(meta)['og:url'], canonicalUrl(path))
  }

  for (const meta of [errorMetadata('/blog/missing?from=feed', 404), errorMetadata('/blog/failed', 503)]) {
    assert.equal(meta.noindex, true)
    assert.equal(metadataFields(meta).robots, 'noindex, nofollow')
    assert.equal(metadataFields(meta)['og:url'], `${SITE_ORIGIN}${meta.path}`)
  }

  const article = articleMetadata('/blog/public?source=feed#section', {
    title: 'A published post', summary: 'A public summary', status: 'published',
  })
  assert.equal(article.path, '/blog/public')
  assert.equal(metadataFields(article)['og:url'], `${SITE_ORIGIN}/blog/public`)
})
