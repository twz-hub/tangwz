import test from 'node:test'
import assert from 'node:assert/strict'

import { buildRouteEntries, postsToSearchEntries, rankHubSearch } from '../src/lib/hubSearch.ts'

test('buildRouteEntries includes profiles and all hub routes', () => {
  const entries = buildRouteEntries('Tangwz', 'Lixq')
  const routes = new Set(entries.map((entry) => entry.to))
  for (const expected of ['/tangwz', '/lixq', '/blog', '/love', '/trips', '/memories', '/todos', '/guestbook', '/about', '/nest']) {
    assert.equal(routes.has(expected), true, `missing route ${expected}`)
  }
  assert.equal(entries.every((entry) => entry.kind === 'route'), true)
})

test('postsToSearchEntries maps blog posts with tags and encoded slugs', () => {
  const entries = postsToSearchEntries([
    {
      slug: 'hello world',
      title: 'Hello World',
      summary: 'First post summary',
      tags: 'vue, cloudflare, notes',
      author: 'tangwz',
      created_at: 1,
      updated_at: 2,
    },
  ])
  assert.equal(entries.length, 1)
  assert.equal(entries[0].to, '/blog/hello%20world')
  assert.equal(entries[0].kind, 'post')
  assert.deepEqual(entries[0].tags, ['vue', 'cloudflare', 'notes'])
  assert.equal(entries[0].subtitle, 'vue · cloudflare — First post summary')
})

test('rankHubSearch returns empty for blank query and ranks exact/prefix matches first', () => {
  const entries = [
    ...buildRouteEntries('Tangwz', 'Lixq'),
    ...postsToSearchEntries([
      {
        slug: 'nest-notes',
        title: '小窝装修记录',
        summary: '记录三维小窝的灯光调整',
        tags: 'nest, 3d',
        author: 'tangwz',
        created_at: 1,
        updated_at: 1,
      },
    ]),
  ]

  assert.deepEqual(rankHubSearch(entries, '   '), [])

  const blogResults = rankHubSearch(entries, 'blog')
  assert.equal(blogResults[0].to, '/blog')

  const nestResults = rankHubSearch(entries, '小窝')
  assert.equal(nestResults.length, 2)
  assert.equal(nestResults[0].to, '/blog/nest-notes')
  assert.equal(nestResults[1].to, '/nest')
})

test('rankHubSearch respects limit and case-insensitive tag matching', () => {
  const posts = postsToSearchEntries(
    Array.from({ length: 15 }, (_, index) => ({
      slug: `post-${index}`,
      title: `Article ${index}`,
      summary: 'notes',
      tags: 'TypeScript',
      author: 'tangwz',
      created_at: index,
      updated_at: index,
    })),
  )

  const results = rankHubSearch(posts, 'typescript', 5)
  assert.equal(results.length, 5)
})
