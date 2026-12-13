import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildYearbookSearchAnalyticsV16,
  computeTagCooccurrenceV16,
  expandYearbookQueryTermsV16,
  mergeAndSortSearchHistoryV16,
  searchYearbookEntriesV16,
} from '../src/lib/yearbook-search-v16.ts'

const entries = [
  {
    id: 1,
    title: '西湖春游',
    content: '在西湖边散步看柳树，微风很舒服',
    date: '2026-04-02',
    author: 'tangwz',
    location: '杭州',
    tags: ['旅行', '春天', '杭州'],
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
    tags: ['旅行', '海边'],
    photos: ['2.jpg'],
  },
  {
    id: 4,
    title: '冬日雪景',
    content: '在杭州看雪，喝热茶',
    date: '2026-12-01',
    author: 'tangwz',
    location: '杭州',
    tags: ['旅行', '冬天'],
    photos: [],
  },
]

test('yearbook-search-v16: preserves v15 alias expansion and analytics', () => {
  const expanded = expandYearbookQueryTermsV16(['杭城'], { 杭城: ['杭州', '西湖'] })
  assert.deepEqual(expanded, ['杭城', '杭州', '西湖'])

  const analytics = buildYearbookSearchAnalyticsV16([])
  assert.equal(analytics.totalSearches, 0)
})

test('yearbook-search-v16: supports hasPhotosOnly, authorFilter, sortBy and pagination', () => {
  const photosOnly = searchYearbookEntriesV16(entries, '杭州', {
    hasPhotosOnly: true,
  })
  assert.equal(photosOnly.total, 1)
  assert.equal(photosOnly.results[0].item.id, 1)

  const byAuthor = searchYearbookEntriesV16(entries, '杭州', {
    authorFilter: 'LIXQ',
  })
  assert.equal(byAuthor.total, 1)
  assert.equal(byAuthor.results[0].item.id, 2)

  const dateAsc = searchYearbookEntriesV16(entries, '旅行', {
    sortBy: 'date-asc',
    limit: 2,
    offset: 1,
  })
  assert.equal(dateAsc.total, 3)
  assert.deepEqual(
    dateAsc.results.map((r) => r.item.id),
    [1, 3, 4],
  )
  assert.deepEqual(
    dateAsc.paginatedResults.map((r) => r.item.id),
    [3, 4],
  )
  assert.equal(dateAsc.pageInfo.hasMore, false)
  assert.equal(dateAsc.paginatedHighlightedResults.length, 2)
})

test('yearbook-search-v16: mergeAndSortSearchHistoryV16 deduplicates and sorts', () => {
  const merged = mergeAndSortSearchHistoryV16([
    { query: ' 杭州 ', resultCount: 2, hitCount: 2, lastSearchedAt: '2026-10-20T10:00:00Z' },
    { query: '杭州', resultCount: 3, hitCount: 4, lastSearchedAt: '2026-10-21T10:00:00Z' },
    { query: '旅行', resultCount: 3, hitCount: 5, lastSearchedAt: '2026-10-19T10:00:00Z' },
    { query: '   ', resultCount: 0, hitCount: 1, lastSearchedAt: '2026-10-22T10:00:00Z' },
  ])

  assert.equal(merged.length, 2)
  assert.equal(merged[0].query, '杭州')
  assert.equal(merged[0].hitCount, 6)
  assert.equal(merged[0].resultCount, 3)
  assert.equal(merged[1].query, '旅行')
})

test('yearbook-search-v16: computeTagCooccurrenceV16 counts related tags', () => {
  const related = computeTagCooccurrenceV16(entries, '旅行', 3)
  assert.equal(related.length, 3)
  assert.deepEqual(
    related.map((r) => r.tag),
    ['冬天', '春天', '杭州'],
  )
  assert.deepEqual(computeTagCooccurrenceV16(entries, '  '), [])
})
