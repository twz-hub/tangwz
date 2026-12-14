import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  BLOG_OFFLINE_STORAGE_KEY, listBlogOfflineArticles, removeBlogOfflineArticle, saveBlogOfflineArticle,
} from '../src/lib/blog-offline-storage.ts'

const origin = 'https://www.tangwz.cn'
const now = 1_700_000_000_000
const article = {
  slug: 'catalog-entry', title: '离线目录示例', author: '作者甲', created_at: now - 86_400_000,
  content_md: '# 不应出现在目录摘要里的正文',
}
function storage() {
  const values = new Map()
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
    get value() { return values.get(BLOG_OFFLINE_STORAGE_KEY) },
  }
}

test('offline inventory adds author and publication date as metadata only', () => {
  const local = storage()
  saveBlogOfflineArticle(local, origin, article, now)
  const before = local.value
  const inventory = listBlogOfflineArticles(local, origin, now + 1)
  const { revision } = JSON.parse(before).entries[0]
  assert.ok(Number.isSafeInteger(revision))
  assert.deepEqual(inventory.entries[0], {
    slug: article.slug, title: article.title, author: article.author, createdAt: article.created_at,
    savedAt: now, expiresAt: now + 30 * 86_400_000, expired: false, revision,
  })
  assert.equal(inventory.estimatedBytes, before.length * 2)
  assert.equal(local.value, before, 'listing metadata does not rewrite the bounded local envelope')
  assert.equal(Object.hasOwn(inventory.entries[0], 'content_md'), false)
  assert.equal(JSON.stringify(inventory.entries).includes(article.content_md), false)
})

test('legacy snapshots without a revision can still be listed and removed without migration', () => {
  const local = storage()
  saveBlogOfflineArticle(local, origin, article, now)
  const data = JSON.parse(local.value)
  delete data.entries[0].revision
  const legacy = JSON.stringify(data)
  local.setItem(BLOG_OFFLINE_STORAGE_KEY, legacy)
  const [entry] = listBlogOfflineArticles(local, origin, now).entries
  assert.equal(entry.title, article.title)
  assert.equal(local.value, legacy)
  assert.equal(removeBlogOfflineArticle(local, origin, entry, now).status, 'removed')
  assert.deepEqual(listBlogOfflineArticles(local, origin, now).entries, [])
})

test('deferred library presents snapshot author and publication date distinctly from save and expiry dates', () => {
  const source = readFileSync(new URL('../src/components/BlogOfflineLibrary.vue', import.meta.url), 'utf8')
  assert.match(source, /作者：\{\{ entry\.author \|\| '未署名' \}\}/)
  assert.match(source, /entry\.createdAt\)\.toISOString\(\)/)
  assert.match(source, /entry\.savedAt\)\.toISOString\(\)/)
  assert.match(source, /entry\.expiresAt\)\.toISOString\(\)/)
})
