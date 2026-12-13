import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildYearbookSearchAnalyticsV15,
  expandYearbookQueryTermsV15,
  searchYearbookEntriesV15,
} from '../src/lib/yearbook-search-v15.ts'

const entries = [
  {
    id: 1,
    title: '西湖春游',
    content: '在西湖边散步看柳树，微风很舒服',
    date: '2026-04-02',
    author: 'tangwz',
    location: '杭州',
    tags: ['旅行', '春天'],
    photos: ['1.jpg'],
  },
  {
    id: 2,
    title: '秋日咖啡',
    content: '在杭州喝手冲咖啡，聊了很多',
    date: '2026-10-15',
    author: 'lixq',
    location: '杭州',
    tags: ['日常', '咖啡'],
    photos: [],
  },
  {
    id: 3,
    title: '海边日落',
    content: '在厦门海边看日落和晚霞',
    date: '2026-10-20',
    author: 'tangwz',
    location: '厦门',
    tags: ['旅行'],
    photos: ['2.jpg'],
  },
]

test('yearbook-search-v15: expandYearbookQueryTermsV15 preserves alias expansion', () => {
  const expanded = expandYearbookQueryTermsV15(['杭城'], { 杭城: ['杭州', '西湖'] })
  assert.deepEqual(expanded, ['杭城', '杭州', '西湖'])
})

test('yearbook-search-v15: supports excludeTerms and dateRange filtering', () => {
  const excluded = searchYearbookEntriesV15(entries, '杭州', {
    excludeTerms: ['咖啡'],
  })
  assert.equal(excluded.total, 1)
  assert.equal(excluded.excludedCount, 1)
  assert.equal(excluded.results[0].item.id, 1)

  const ranged = searchYearbookEntriesV15(entries, '旅行', {
    dateRange: { from: '2026-05-01', to: '2026-12-31' },
  })
  assert.equal(ranged.total, 1)
  assert.equal(ranged.excludedCount, 1)
  assert.equal(ranged.results[0].item.id, 3)
})

test('yearbook-search-v15: recencyBoost prioritizes newer entries', () => {
  const res = searchYearbookEntriesV15(entries, '旅行', {
    recencyBoost: 5,
  })
  assert.equal(res.total, 2)
  // Entry 3 (2026-10-20) is newer than Entry 1 (2026-04-02)
  assert.equal(res.results[0].item.id, 3)
})

test('yearbook-search-v15: buildYearbookSearchAnalyticsV15 summarizes search history', () => {
  const analytics = buildYearbookSearchAnalyticsV15([
    { query: '杭州', resultCount: 2, hitCount: 5, lastSearchedAt: '2026-10-21T10:00:00Z' },
    { query: '雪山', resultCount: 0, hitCount: 1, lastSearchedAt: '2026-10-22T10:00:00Z' },
    { query: '旅行', resultCount: 2, hitCount: 3, lastSearchedAt: '2026-10-23T10:00:00Z' },
  ])

  assert.equal(analytics.totalSearches, 9)
  assert.equal(analytics.uniqueQueries, 3)
  assert.equal(analytics.averageResultCount, 1.33)
  assert.deepEqual(analytics.zeroResultQueries, ['雪山'])
  assert.equal(analytics.topQueries[0].query, '杭州')

  const empty = buildYearbookSearchAnalyticsV15([])
  assert.equal(empty.totalSearches, 0)
  assert.deepEqual(empty.topQueries, [])
})
