import assert from 'node:assert/strict'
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

class Element {
  constructor(tagName) {
    this.tagName = tagName
    this.attributes = new Map()
    this.content = ''
    this.textContent = ''
    this.href = ''
    this.rel = ''
    this.id = ''
    this.type = ''
  }

  setAttribute(name, value) { this.attributes.set(name, value) }
  getAttribute(name) { return this.attributes.get(name) ?? null }
  remove() {
    if (!this.parent) return
    const index = this.parent.children.indexOf(this)
    if (index >= 0) this.parent.children.splice(index, 1)
  }
}

class Head {
  constructor() { this.children = [] }

  append(element) {
    element.parent = this
    this.children.push(element)
  }

  querySelector(selector) {
    const meta = /^meta\[(name|property)="([^"]+)"\]$/.exec(selector)
    if (meta) return this.children.find((item) => item.tagName === 'meta'
      && item.getAttribute(meta[1]) === meta[2]) ?? null
    if (selector === 'link[rel="canonical"]') {
      return this.children.find((item) => item.tagName === 'link' && item.rel === 'canonical') ?? null
    }
    const script = /^script#site-structured-data(?:\[type="application\/ld\+json"\])?$/.exec(selector)
    if (script) return this.children.find((item) => item.tagName === 'script'
      && item.id === 'site-structured-data'
      && (!selector.includes('[type=') || item.type === 'application/ld+json')) ?? null
    throw new Error(`Unexpected selector: ${selector}`)
  }

  querySelectorAll(selector) {
    if (selector !== 'script#site-structured-data') throw new Error(`Unexpected selector: ${selector}`)
    return this.children.filter((item) => item.tagName === 'script' && item.id === 'site-structured-data')
  }
}

function installDocument(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const head = new Head()
  globalThis.document = { title: '', head, createElement: (tag) => new Element(tag) }
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous)
    else delete globalThis.document
  })
  return head
}

function schema(head) {
  const script = head.querySelector('script#site-structured-data[type="application/ld+json"]')
  return script ? JSON.parse(script.textContent) : null
}

test('published article metadata adds bounded public tags and ignores query/hash canonical variations', () => {
  const meta = articleMetadata('/blog/hello?utm_source=private#chapter', {
    title: 'Hello world', summary: 'Public summary', tags: ' one, two,one, ,three ',
    author: 'Tangwz', status: 'published', created_at: Date.UTC(2026, 0, 2), updated_at: Date.UTC(2026, 0, 3),
  })
  assert.equal(meta.path, '/blog/hello')
  assert.equal(meta.articleTitle, 'Hello world')
  assert.equal(meta.title, 'Hello world · Blog')
  assert.deepEqual(meta.keywords, ['one', 'two', 'three'])
  assert.equal(canonicalUrl(meta.path), `${SITE_ORIGIN}/blog/hello`)
  assert.equal(metadataFields(meta).keywords, 'one, two, three')
  for (const unsafe of ['//attacker.example/x', '/\\attacker.example/x', 'https://attacker.example/x', '/a\nheader', null]) {
    assert.equal(canonicalUrl(unsafe), `${SITE_ORIGIN}/`)
  }
})

test('Article, Website, Person and BreadcrumbList use stable public identifiers and accurate fields', (t) => {
  const head = installDocument(t)
  const meta = articleMetadata('/blog/guide?campaign=private#section', {
    title: 'A useful guide', summary: 'Public abstract', tags: 'guide, SEO', author: 'Tangwz',
    status: 'published', created_at: Date.UTC(2025, 4, 6), updated_at: Date.UTC(2025, 4, 7),
    content_md: 'never include private or full article body text',
  })
  applyMetadata(meta)
  const result = schema(head)
  const canonical = `${SITE_ORIGIN}/blog/guide`
  assert.equal(result['@type'], 'BlogPosting')
  assert.equal(result['@id'], `${canonical}#article`)
  assert.equal(result.headline, 'A useful guide')
  assert.equal(result.name, 'A useful guide')
  assert.equal(result.url, canonical)
  assert.equal(result.description, 'Public abstract')
  assert.deepEqual(result.isPartOf, {
    '@type': 'WebSite', '@id': `${SITE_ORIGIN}/#website`, name: 'Tangwz & Lixq', url: `${SITE_ORIGIN}/`,
  })
  assert.deepEqual(result.author, {
    '@type': 'Person', '@id': `${SITE_ORIGIN}/#person-tangwz`, url: `${SITE_ORIGIN}/tangwz`, name: 'Tangwz',
  })
  assert.deepEqual(result.keywords, ['guide', 'SEO'])
  assert.equal(result.datePublished, '2025-05-06T00:00:00.000Z')
  assert.equal(result.dateModified, '2025-05-07T00:00:00.000Z')
  assert.equal(result.mainEntityOfPage['@id'], `${canonical}#webpage`)
  assert.deepEqual(result.breadcrumb.itemListElement.map(({ name, item }) => ({ name, item })), [
    { name: 'Home', item: `${SITE_ORIGIN}/` },
    { name: 'Blog', item: `${SITE_ORIGIN}/blog` },
    { name: 'A useful guide', item: canonical },
  ])
  assert.equal(JSON.stringify(result).includes('never include private'), false)
  assert.equal('image' in result, false, 'the generic site avatar is not an article-specific image')
})

test('API author identity keys resolve to the matching public person', (t) => {
  const head = installDocument(t)
  for (const [key, name] of [['tangwz', 'Tangwz'], ['lixq', 'Lixq']]) {
    applyMetadata(articleMetadata('/blog/api-author', { title: 'Public article', author: key }))
    assert.deepEqual(schema(head).author, {
      '@type': 'Person', '@id': `${SITE_ORIGIN}/#person-${key}`, url: `${SITE_ORIGIN}/${key}`, name,
    })
  }
  applyMetadata(articleMetadata('/blog/guest-author', { title: 'Public article', author: 'Guest' }))
  assert.deepEqual(schema(head).author, { '@type': 'Person', name: 'Guest' })
})

test('website pages expose only route-backed person and breadcrumb data', (t) => {
  const head = installDocument(t)
  applyMetadata(pageMetadata('/'))
  const home = schema(head)
  assert.equal(home['@type'], 'WebPage')
  assert.equal(home.isPartOf['@type'], 'WebSite')
  assert.deepEqual(home.about.map(({ name, url }) => ({ name, url })), [
    { name: 'Tangwz', url: `${SITE_ORIGIN}/tangwz` },
    { name: 'Lixq', url: `${SITE_ORIGIN}/lixq` },
  ])
  assert.equal('breadcrumb' in home, false)

  applyMetadata(pageMetadata('/lixq'))
  const profile = schema(head)
  assert.equal(profile.mainEntity['@type'], 'Person')
  assert.equal(profile.mainEntity['@id'], `${SITE_ORIGIN}/#person-lixq`)
  assert.deepEqual(profile.breadcrumb.itemListElement.map(({ name }) => name), ['Home', 'Lixq の主页'])
})

test('serialization escapes script-breaking and JavaScript line separator characters', (t) => {
  const head = installDocument(t)
  const separators = String.fromCharCode(0x2028, 0x2029)
  const title = `</script><img src=x>&${separators} end`
  applyMetadata(articleMetadata('/blog/escape', {
    title, summary: `safe </script> &${separators} end`, author: 'Lixq', status: 'published',
  }))
  const script = head.querySelector('script#site-structured-data[type="application/ld+json"]')
  assert.ok(script)
  assert.equal(script.textContent.includes('</script>'), false)
  assert.equal(script.textContent.includes('<img'), false)
  const escaped = (code) => String.fromCharCode(92) + 'u' + code
  assert.ok(script.textContent.includes(`${escaped('003c')}/script${escaped('003e')}`))
  assert.ok(script.textContent.includes(escaped('0026')))
  assert.ok(script.textContent.includes(escaped('2028')))
  assert.ok(script.textContent.includes(escaped('2029')))
  assert.equal(JSON.parse(script.textContent).headline, title)
})

test('updates replace duplicate structured data and clear stale article fields and schema', (t) => {
  const head = installDocument(t)
  applyMetadata(articleMetadata('/blog/first', {
    title: 'First', summary: 'Summary', author: 'Lixq', tags: 'old', status: 'published',
  }))
  const duplicate = new Element('script')
  duplicate.id = 'site-structured-data'
  duplicate.type = 'text/javascript'
  duplicate.textContent = 'stale'
  head.append(duplicate)

  applyMetadata(pageMetadata('/blog'))
  assert.equal(head.querySelectorAll('script#site-structured-data').length, 1)
  assert.equal(schema(head)['@type'], 'WebPage')
  assert.equal(head.querySelector('meta[name="author"]'), null)
  assert.equal(head.querySelector('meta[name="keywords"]'), null)
  assert.equal(head.querySelector('meta[property="article:published_time"]'), null)

  applyMetadata(errorMetadata('/blog/missing', 404))
  assert.equal(schema(head), null)
  assert.equal(head.querySelectorAll('script#site-structured-data').length, 0)
})

test('draft, missing, failed and noindex articles never leak article metadata or structured data', (t) => {
  const head = installDocument(t)
  const privateDraft = articleMetadata('/blog/private-draft', {
    title: 'Hidden draft title', summary: 'Hidden draft summary', tags: 'private-tag', author: 'Lixq',
    status: 'draft', content_md: 'hidden full body',
  })
  assert.equal(privateDraft.status, 404)
  assert.equal(privateDraft.noindex, true)
  assert.equal('articleTitle' in privateDraft, false)
  applyMetadata(privateDraft)
  assert.equal(schema(head), null)
  assert.equal(document.title, '404')
  assert.equal(head.querySelector('meta[name="author"]'), null)
  assert.equal(head.querySelector('meta[name="keywords"]'), null)
  assert.equal(head.children.some((item) => item.content?.includes('Hidden draft') || item.textContent?.includes('Hidden draft')), false)

  applyMetadata(errorMetadata('/blog/failure', 503))
  assert.equal(schema(head), null)
  const missingTitle = articleMetadata('/blog/unverified', { summary: 'Must not be indexed as a verified post.' })
  assert.equal(missingTitle.status, 503)
  assert.equal(missingTitle.noindex, true)
  applyMetadata(missingTitle)
  assert.equal(schema(head), null)
  assert.equal(head.querySelector('meta[name="author"]'), null)
  applyMetadata({ ...articleMetadata('/blog/unloaded', { title: 'Title', summary: 'Summary' }), status: 503 })
  assert.equal(schema(head), null)
  applyMetadata({ ...articleMetadata('/blog/private', { title: 'Private', summary: 'Private' }), noindex: true })
  assert.equal(schema(head), null)
})
