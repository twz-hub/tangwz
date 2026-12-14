import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { applyMetadata } from '../src/lib/seo.ts'
import {
  articleMetadata,
  canonicalUrl,
  errorMetadata,
  metadataFields,
  pageMetadata,
  SITE_ORIGIN,
} from '../src/lib/site-metadata.ts'

class FakeElement {
  constructor(tagName) {
    this.tagName = tagName
    this.attributes = new Map()
    this.content = ''
    this.textContent = ''
    this.href = ''
    this.rel = ''
    this.id = ''
    this.type = ''
    this.removed = false
  }

  setAttribute(name, value) { this.attributes.set(name, value) }
  getAttribute(name) { return this.attributes.get(name) ?? null }
  remove() {
    this.removed = true
    this.parent?.children.splice(this.parent.children.indexOf(this), 1)
  }
}

class FakeHead {
  constructor() { this.children = [] }

  append(element) {
    element.parent = this
    this.children.push(element)
  }

  querySelectorAll(selector) {
    assert.equal(selector, 'script#site-structured-data')
    return this.children.filter(item => item.tagName === 'script' && item.id === 'site-structured-data')
  }

  querySelector(selector) {
    const meta = /^meta\[(name|property)="([^"]+)"\]$/.exec(selector)
    if (meta) return this.children.find((element) =>
      element.tagName === 'meta' && element.getAttribute(meta[1]) === meta[2]) ?? null
    if (selector === 'link[rel="canonical"]') {
      return this.children.find((element) => element.tagName === 'link' && element.rel === 'canonical') ?? null
    }
    if (selector === 'script#site-structured-data[type="application/ld+json"]') {
      return this.children.find((element) => element.tagName === 'script'
        && element.id === 'site-structured-data' && element.type === 'application/ld+json') ?? null
    }
    throw new Error(`Unexpected selector: ${selector}`)
  }
}

function useFakeDocument(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const head = new FakeHead()
  globalThis.document = {
    head,
    title: '',
    createElement(tagName) { return new FakeElement(tagName) },
  }
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous)
    else delete globalThis.document
  })
  return head
}

function metaContent(head, attribute, name) {
  return head.querySelector(`meta[${attribute}="${name}"]`)?.content
}

function jsonLd(head) {
  const script = head.querySelector('script#site-structured-data[type="application/ld+json"]')
  return script ? JSON.parse(script.textContent) : null
}

test('social fields provide safe canonical URLs, accessible image details and card/site names', () => {
  const article = articleMetadata('/blog/a-post?ref=share#part', {
    title: 'A post', summary: 'A summary', author: 'Tangwz',
    created_at: Date.UTC(2026, 11, 12), updated_at: Date.UTC(2026, 11, 13),
  })
  const fields = metadataFields(article)
  assert.equal(fields['og:url'], `${SITE_ORIGIN}/blog/a-post`)
  assert.equal(fields['og:type'], 'article')
  assert.equal(fields['og:site_name'], 'Tangwz & Lixq')
  assert.equal(fields['og:image:alt'], 'Tangwz 的头像')
  assert.equal(fields['twitter:card'], 'summary')
  assert.equal(fields['twitter:image:alt'], 'Tangwz 的头像')
  assert.equal(fields.author, 'Tangwz')
  assert.equal(fields['article:published_time'], '2026-12-12T00:00:00.000Z')
  assert.equal(fields['article:modified_time'], '2026-12-13T00:00:00.000Z')

  assert.equal(canonicalUrl('/blog/雪'), `${SITE_ORIGIN}/blog/%E9%9B%AA`)
  for (const unsafe of ['https://attacker.example/path', '//attacker.example/path', '/\\attacker.example/path', '/blog/x\nheader']) {
    assert.equal(canonicalUrl(unsafe), `${SITE_ORIGIN}/`)
  }
})

test('article error pages stop advertising an article in sharing previews', t => {
  const head = useFakeDocument(t)
  const published = articleMetadata('/blog/live', { title: '公开文章', author: 'Lixq', created_at: 1 })
  for (const error of [errorMetadata('/blog/unavailable', 503), articleMetadata('/blog/draft', { status: 'draft' })]) {
    applyMetadata(published)
    assert.equal(metaContent(head, 'property', 'og:type'), 'article')
    applyMetadata(error)
    assert.equal(metaContent(head, 'property', 'og:type'), 'website')
    assert.equal(metaContent(head, 'property', 'article:published_time'), undefined)
    assert.equal(metaContent(head, 'name', 'robots'), 'noindex, nofollow')
    assert.equal(head.querySelector('link[rel="canonical"]').href, SITE_ORIGIN + error.path)
  }
})

test('sharing omits modifications earlier than publication and clears a previous article’s date', t => {
  const head = useFakeDocument(t)
  const created_at = Date.UTC(2026, 11, 13)
  const post = { title: '日期检查', created_at, updated_at: created_at }
  applyMetadata(articleMetadata('/blog/same', post))
  assert.equal(metaContent(head, 'property', 'article:modified_time'), new Date(created_at).toISOString())
  const meta = articleMetadata('/blog/earlier', { ...post, updated_at: created_at - 1 })
  assert.equal(meta.dateModified, undefined)
  applyMetadata(meta)
  assert.equal(metaContent(head, 'property', 'article:modified_time'), undefined)
  assert.equal(jsonLd(head).dateModified, undefined)
  assert.equal(jsonLd(head).datePublished, new Date(created_at).toISOString())
  assert.equal(articleMetadata('/blog/unknown', { title: '已更新', updated_at: 0 }).dateModified, new Date(0).toISOString())
})

test('sharing compares fractional timestamps before ISO dates lose sub-millisecond precision', () => {
  const created_at = Date.UTC(2026, 11, 13) + 0.5
  const metadata = updated_at => articleMetadata('/blog/fraction', { title: '日期', created_at, updated_at })
  assert.equal(metadata(created_at).dateModified, new Date(created_at).toISOString())
  assert.equal(metadata(created_at - 0.25).dateModified, undefined)
})

test('article metadata collapses ASCII whitespace before applying public text limits', (t) => {
  const head = useFakeDocument(t)
  const meta = articleMetadata('/blog/wrapped-copy?ref=share#part', {
    title: '  A\r\n\t  wrapped title  ',
    summary: `  Opening${' \r\n\t'.repeat(100)}retained summary  `,
    author: 'Lixq', status: 'published',
  })
  assert.equal(meta.articleTitle, 'A wrapped title')
  assert.equal(meta.description, 'Opening retained summary')
  const unicodeTitle = '雪  与　光'
  assert.equal(articleMetadata('/blog/unicode', { title: unicodeTitle }).articleTitle, unicodeTitle)
  applyMetadata(meta)
  assert.equal(document.title, 'A wrapped title · Blog')
  assert.equal(metaContent(head, 'property', 'og:title'), meta.title)
  assert.equal(metaContent(head, 'property', 'og:description'), meta.description)
  assert.equal(metaContent(head, 'name', 'twitter:description'), meta.description)
  assert.equal(jsonLd(head).headline, meta.articleTitle)
  assert.equal(jsonLd(head).description, meta.description)
  assert.equal(jsonLd(head).author.name, 'Lixq')
  assert.equal(metaContent(head, 'name', 'robots'), 'index, follow, max-image-preview:large')
  assert.equal(head.querySelector('link[rel="canonical"]').href, `${SITE_ORIGIN}/blog/wrapped-copy`)
})

test('public sharing text removes invisible bidirectional overrides from every social field', (t) => {
  const head = useFakeDocument(t)
  const metadata = articleMetadata('/blog/direction', {
    title: 'PayPa\u202eexe',
    summary: 'trusted\u2066 hidden\u2069 summary',
    author: 'Ali\u202dce',
    tags: ['news\u2067hidden\u2069', 'news hidden'],
  })
  assert.equal(metadata.articleTitle, 'PayPa exe')
  assert.equal(metadata.description, 'trusted hidden summary')
  assert.equal(metadata.author, 'Ali ce')
  assert.deepEqual(metadata.keywords, ['news hidden'])
  applyMetadata(metadata)
  assert.equal(metaContent(head, 'property', 'og:title'), 'PayPa exe · Blog')
  assert.equal(metaContent(head, 'name', 'author'), 'Ali ce')
  assert.equal(jsonLd(head).headline, 'PayPa exe')
  assert.doesNotMatch(JSON.stringify(jsonLd(head)), /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u)
})

test('C1 controls cannot leak into public sharing text or merge words across NEL', t => {
  const head = useFakeDocument(t)
  const meta = articleMetadata('/blog/c1', { title: 'First\u0085Second', summary: 'One\u009bTwo', author: 'A\u0080B', tags: ['tag\u0085one', 'tag one'] })
  assert.equal(meta.articleTitle, 'First Second')
  assert.equal(meta.description, 'One Two')
  assert.equal(meta.author, 'A B')
  assert.deepEqual(meta.keywords, ['tag one'])
  applyMetadata(meta)
  assert.equal(jsonLd(head).headline, 'First Second')
  assert.doesNotMatch(JSON.stringify(jsonLd(head)), /[\u0080-\u009f]/u)
})

test('article metadata truncation never leaves half of a supplementary Unicode character', (t) => {
  const head = useFakeDocument(t)
  const post = {
    title: `${'雪'.repeat(199)}🌙 end`,
    summary: `${'光'.repeat(299)}🌙 end`,
    author: `${'A'.repeat(119)}🌙 end`,
    tags: `${'星'.repeat(79)}🌙 end`,
    status: 'published',
  }
  const meta = articleMetadata('/blog/unicode-limits?ref=share#part', post)
  assert.equal(meta.articleTitle, '雪'.repeat(199))
  assert.equal(meta.description, '光'.repeat(299))
  assert.equal(meta.author, 'A'.repeat(119))
  assert.deepEqual(meta.keywords, ['星'.repeat(79)])
  applyMetadata(meta)
  assert.equal(document.title, `${meta.articleTitle} · Blog`)
  assert.equal(metaContent(head, 'property', 'og:title'), meta.title)
  assert.equal(metaContent(head, 'name', 'twitter:description'), meta.description)
  assert.equal(metaContent(head, 'name', 'keywords'), meta.keywords[0])
  assert.equal(jsonLd(head).headline, meta.articleTitle)
  assert.equal(jsonLd(head).author.name, meta.author)
  assert.equal(head.children.every((item) => item.content.isWellFormed()), true)
  assert.equal(head.querySelector('link[rel="canonical"]').href, `${SITE_ORIGIN}/blog/unicode-limits`)
  assert.equal(metaContent(head, 'name', 'robots'), 'index, follow, max-image-preview:large')

  const fitting = articleMetadata('/blog/unicode-fits', {
    title: `${'雪'.repeat(198)}🌙 end`, summary: `${'光'.repeat(298)}🌙 end`,
    author: `${'A'.repeat(118)}🌙 end`, tags: `${'星'.repeat(78)}🌙 end`,
  })
  assert.equal(fitting.articleTitle, `${'雪'.repeat(198)}🌙`)
  assert.equal(fitting.description, `${'光'.repeat(298)}🌙`)
  assert.equal(fitting.author, `${'A'.repeat(118)}🌙`)
  assert.deepEqual(fitting.keywords, [`${'星'.repeat(78)}🌙`])
})

test('article sharing omits lone surrogates anywhere without changing valid Unicode pairs', (t) => {
  const head = useFakeDocument(t)
  const meta = articleMetadata('/blog/unicode-clean', {
    title: '开\ud800篇🌙', summary: '星\udfff光', author: '\udc00Lixq', tags: ['光\ud800影', '光影', '🌙', '\udfff'],
  })
  assert.equal(meta.articleTitle, '开篇🌙')
  assert.equal(meta.description, '星光')
  assert.equal(meta.author, 'Lixq')
  assert.deepEqual(meta.keywords, ['光影', '🌙'])
  applyMetadata(meta)
  assert.equal(metaContent(head, 'property', 'og:title'), '开篇🌙 · Blog')
  assert.equal(metaContent(head, 'name', 'twitter:description'), '星光')
  assert.equal(jsonLd(head).headline, '开篇🌙')
  assert.deepEqual(jsonLd(head).keywords, meta.keywords)
  const invalid = articleMetadata('/blog/invalid', { title: ' \ud800 ' })
  assert.equal(invalid.noindex, true)
  assert.equal(invalid.status, 503)
})

test('discarded surrogate units do not consume the sharing text budget or split whitespace runs', (t) => {
  const head = useFakeDocument(t)
  const meta = articleMetadata('/blog/recovered', {
    title: '\ud800'.repeat(200) + '保留标题', summary: '前 \udc00\t后',
    author: '\udfff'.repeat(120) + 'Lixq', tags: ['\ud800'.repeat(80) + '🌙', '🌙'],
  })
  assert.equal(meta.status, 200)
  assert.equal(meta.articleTitle, '保留标题')
  assert.equal(meta.description, '前 后')
  assert.equal(meta.author, 'Lixq')
  assert.deepEqual(meta.keywords, ['🌙'])
  applyMetadata(meta)
  assert.equal(metaContent(head, 'property', 'og:title'), '保留标题 · Blog')
  assert.equal(metaContent(head, 'name', 'twitter:description'), '前 后')
  assert.equal(jsonLd(head).headline, meta.articleTitle)
  assert.deepEqual(jsonLd(head).keywords, meta.keywords)
})

test('article metadata trims whitespace exposed by truncation in every public text field', (t) => {
  const head = useFakeDocument(t)
  const meta = articleMetadata('/blog/trimmed-limits?ref=share#part', {
    title: `${'雪'.repeat(199)} end`,
    summary: `${'光'.repeat(299)}\tend`,
    author: `${'A'.repeat(119)} end`,
    tags: `${'星'.repeat(79)} end`,
    status: 'published',
  })
  assert.equal(meta.articleTitle, '雪'.repeat(199))
  assert.equal(meta.description, '光'.repeat(299))
  assert.equal(meta.author, 'A'.repeat(119))
  assert.deepEqual(meta.keywords, ['星'.repeat(79)])
  applyMetadata(meta)
  assert.equal(document.title, `${meta.articleTitle} · Blog`)
  assert.equal(metaContent(head, 'property', 'og:title'), meta.title)
  assert.equal(metaContent(head, 'property', 'og:description'), meta.description)
  assert.equal(metaContent(head, 'name', 'twitter:description'), meta.description)
  assert.equal(metaContent(head, 'name', 'author'), meta.author)
  assert.equal(metaContent(head, 'name', 'keywords'), meta.keywords[0])
  assert.equal(jsonLd(head).headline, meta.articleTitle)
  assert.equal(jsonLd(head).description, meta.description)
  assert.equal(jsonLd(head).author.name, meta.author)
  assert.deepEqual(jsonLd(head).keywords, meta.keywords)
  assert.equal(head.querySelector('link[rel="canonical"]').href, `${SITE_ORIGIN}/blog/trimmed-limits`)
  assert.equal(metaContent(head, 'name', 'robots'), 'index, follow, max-image-preview:large')

  const removedSurrogate = articleMetadata('/blog/trimmed-surrogate', { title: `${'雪'.repeat(198)} 🌙` })
  assert.equal(removedSurrogate.articleTitle, '雪'.repeat(198))
})

test('Open Graph uses the shared site identity without replacing page titles or article authors', (t) => {
  const head = useFakeDocument(t)
  const pages = ['/', '/tangwz', '/lixq', '/blog', '/love', '/nest', '/guestbook', '/about']
    .map((path) => pageMetadata(path))
  const articles = ['Tangwz', 'Lixq'].map((author) => articleMetadata('/blog/shared-site?ref=share#part', {
    title: `${author}'s post`, summary: 'Public summary', author, status: 'published',
  }))

  for (const meta of [...pages, ...articles]) {
    applyMetadata(meta)
    const fields = metadataFields(meta)
    assert.equal(fields['og:site_name'], pageMetadata('/').title)
    assert.equal(metaContent(head, 'property', 'og:site_name'), jsonLd(head).isPartOf.name)
    assert.equal(fields['og:title'], meta.title)
    assert.equal(fields['twitter:title'], meta.title)
    assert.equal(fields['og:url'], canonicalUrl(meta.path))
    assert.equal(fields.robots, 'index, follow, max-image-preview:large')
    if (meta.type === 'article') {
      assert.equal(fields.author, meta.author)
      assert.equal(jsonLd(head).author.name, meta.author)
    }
  }
})

test('shared image alt describes Tangwz’s asset, not the current page owner or article author', (t) => {
  const head = useFakeDocument(t)
  const pages = ['/', '/tangwz', '/lixq', '/blog', '/love', '/nest', '/guestbook', '/about']
    .map((path) => pageMetadata(path))
  const article = articleMetadata('/blog/lixq-post', {
    title: 'Lixq’s post', summary: 'Public summary', author: 'Lixq', status: 'published',
  })

  for (const meta of [...pages, article]) {
    applyMetadata(meta)
    for (const [attribute, prefix] of [['property', 'og'], ['name', 'twitter']]) {
      assert.equal(metaContent(head, attribute, `${prefix}:image`), `${SITE_ORIGIN}/avatar.jpg`)
      assert.equal(metaContent(head, attribute, `${prefix}:image:alt`), 'Tangwz 的头像')
      assert.equal(metaContent(head, attribute, `${prefix}:title`), meta.title)
    }
    assert.equal(metaContent(head, 'property', 'og:site_name'), 'Tangwz & Lixq')
    assert.equal(jsonLd(head).isPartOf.name, 'Tangwz & Lixq')
  }
  assert.equal(metaContent(head, 'name', 'author'), 'Lixq')
  assert.equal(jsonLd(head).author.name, 'Lixq')
})

test('route updates replace article sharing metadata and remove stale schema on private or error pages', (t) => {
  const head = useFakeDocument(t)
  const article = articleMetadata('/blog/public-post', {
    title: 'Public article', summary: 'Public summary', author: 'Lixq',
    created_at: Date.UTC(2025, 0, 2), updated_at: Date.UTC(2025, 0, 3),
  })
  applyMetadata(article)
  assert.equal(document.title, 'Public article · Blog')
  assert.equal(head.querySelector('link[rel="canonical"]').href, `${SITE_ORIGIN}/blog/public-post`)
  assert.equal(metaContent(head, 'property', 'og:site_name'), 'Tangwz & Lixq')
  assert.equal(jsonLd(head).author.name, 'Lixq')

  applyMetadata(pageMetadata('/admin/love'))
  assert.equal(metaContent(head, 'name', 'robots'), 'noindex, nofollow')
  assert.equal(jsonLd(head), null)
  assert.equal(metaContent(head, 'name', 'author'), undefined)
  assert.equal(metaContent(head, 'property', 'article:published_time'), undefined)

  applyMetadata(errorMetadata('/blog/missing', 404))
  assert.equal(document.title, '404')
  assert.equal(metaContent(head, 'name', 'robots'), 'noindex, nofollow')
  assert.equal(jsonLd(head), null)

  applyMetadata(pageMetadata('/'))
  assert.equal(head.querySelector('link[rel="canonical"]').href, `${SITE_ORIGIN}/`)
  assert.equal(jsonLd(head)['@type'], 'WebPage')
  assert.equal(jsonLd(head).url, `${SITE_ORIGIN}/`)
})

test('article JSON-LD is escaped, minimal and carries only present publication fields', (t) => {
  const head = useFakeDocument(t)
  const article = articleMetadata('/blog/safe-slug', {
    title: '</script><img src=x>&', summary: 'Summary </script> &', author: ' A < B ',
    created_at: Date.UTC(2026, 0, 1), updated_at: Number.NaN,
    content_md: 'private full text must never be structured data',
  })
  applyMetadata(article)
  const script = head.querySelector('script#site-structured-data[type="application/ld+json"]')
  assert.ok(script)
  assert.ok(!script.textContent.includes('</script>'))
  const schema = JSON.parse(script.textContent)
  assert.equal(schema['@type'], 'BlogPosting')
  assert.equal(schema.author.name, 'A < B')
  assert.equal(schema.datePublished, '2026-01-01T00:00:00.000Z')
  assert.equal('dateModified' in schema, false)
  assert.equal('articleBody' in schema, false)
  assert.equal(JSON.stringify(schema).includes('private full text'), false)

  const incomplete = articleMetadata('/blog/no-extra-fields', { title: 'Title', summary: 'Summary' })
  const fields = metadataFields(incomplete)
  assert.equal('author' in fields, false)
  assert.equal('article:published_time' in fields, false)
  assert.equal('article:modified_time' in fields, false)
})

test('sitemap cooperation keeps only the existing public pages and published articles indexable', () => {
  const worker = readFileSync(new URL('../worker/src/index.ts', import.meta.url), 'utf8')
  const staticPathMatch = /const staticPaths = \[([\s\S]*?)\]/.exec(worker)
  assert.ok(staticPathMatch, 'Worker sitemap static routes remain available')
  const staticPaths = [...staticPathMatch[1].matchAll(/'([^']*)'/g)].map((match) => match[1])
  assert.deepEqual(staticPaths, ['', '/tangwz', '/lixq', '/love', '/nest', '/blog', '/guestbook', '/about'])
  assert.match(worker, /WHERE status = 'published' ORDER BY updated_at DESC LIMIT 500/)
  for (const path of ['/admin', '/admin/love', '/todos', '/trips', '/memories']) {
    assert.equal(staticPaths.includes(path), false)
    assert.equal(pageMetadata(path).noindex, true)
  }
})

test('unverified article routes and noindex or non-success responses get no structured data', (t) => {
  const head = useFakeDocument(t)
  applyMetadata(pageMetadata('/blog/not-yet-loaded'))
  assert.equal(jsonLd(head), null)
  applyMetadata({ ...articleMetadata('/blog/article', { title: 'Title', summary: 'Summary' }), status: 503 })
  assert.equal(jsonLd(head), null)
  applyMetadata({ ...articleMetadata('/blog/article', { title: 'Title', summary: 'Summary' }), noindex: true })
  assert.equal(jsonLd(head), null)
})
