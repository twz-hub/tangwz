import assert from 'node:assert/strict'
import test from 'node:test'
import { BLOG_OFFLINE_STORAGE_KEY, indexBlogOfflineArticles, saveBlogOfflineArticle } from '../src/lib/blog-offline-storage.ts'

const origin = 'https://www.tangwz.cn'

function localStorage() {
  const values = new Map()
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  }
}

test('offline full-text projection keeps only valid unexpired Markdown and strips image data', () => {
  const now = Date.now()
  const storage = localStorage()
  const article = (slug, content) => ({ slug, title: slug, author: 'Tangwz', created_at: now - 100, content_md: content })
  saveBlogOfflineArticle(storage, origin, article('valid', '# Quiet Harbor\n\nneedle word'), now)
  saveBlogOfflineArticle(storage, origin, article('image', '![private](data:image/png;base64,NOT_SEARCHABLE_SECRET)'), now + 1)
  saveBlogOfflineArticle(storage, origin, article('expired', 'expired needle'), now + 2)
  const envelope = JSON.parse(storage.getItem(BLOG_OFFLINE_STORAGE_KEY))
  const expired = envelope.entries.find(entry => entry.article.slug === 'expired')
  expired.savedAt = now - 30 * 86_400_000 - 1
  expired.expiresAt = expired.savedAt + 30 * 86_400_000
  storage.setItem(BLOG_OFFLINE_STORAGE_KEY, JSON.stringify(envelope))

  const index = indexBlogOfflineArticles(storage, origin, now + 2)
  assert.deepEqual(index.map(row => row.slug), ['image', 'valid'])
  assert.equal(index.find(row => row.slug === 'valid').text.includes('needle'), true)
  assert.equal(index.find(row => row.slug === 'image').text.includes('not_searchable_secret'), false)
  assert.equal(storage.getItem(BLOG_OFFLINE_STORAGE_KEY) !== null, true)
})
