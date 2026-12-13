import assert from 'node:assert/strict'
import { test } from 'node:test'
import { articleMetadata, errorMetadata, metadataFields, pageMetadata } from '../src/lib/site-metadata.ts'

test('public pages and published articles allow large image previews', () => {
  for (const meta of [pageMetadata('/'), pageMetadata('/tangwz'), pageMetadata('/lixq')]) {
    assert.equal(metadataFields(meta).robots, 'index, follow, max-image-preview:large')
  }

  const article = articleMetadata('/blog/public-post', {
    title: 'A public post', summary: 'A public summary', status: 'published',
  })
  assert.equal(metadataFields(article).robots, 'index, follow, max-image-preview:large')
})

test('private, missing, and failed routes retain noindex directives', () => {
  for (const meta of [
    pageMetadata('/admin'),
    pageMetadata('/todos'),
    pageMetadata('/trips'),
    pageMetadata('/memories'),
    errorMetadata('/blog/missing', 404),
    errorMetadata('/blog/unavailable', 503),
    articleMetadata('/blog/draft', { title: 'Draft', status: 'draft' }),
  ]) {
    assert.equal(metadataFields(meta).robots, 'noindex, nofollow')
    assert.equal(meta.noindex, true)
  }
})

test('profile metadata remains route-specific while sharing the public preview directive', () => {
  const tangwz = pageMetadata('/tangwz')
  const lixq = pageMetadata('/lixq')
  assert.notEqual(tangwz.title, lixq.title)
  assert.equal(tangwz.path, '/tangwz')
  assert.equal(lixq.path, '/lixq')
  assert.equal(metadataFields(tangwz).robots, metadataFields(lixq).robots)
})
