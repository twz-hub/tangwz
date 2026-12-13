import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applySearchPresetV18,
  buildDidYouMeanSuggestionsV18,
  buildHighlightedSnippetV18,
  buildYearbookSearchAnalyticsV18,
  computeTagCooccurrenceV18,
  createSearchPresetV18,
  deserializeSearchPresetsV18,
  expandYearbookQueryTermsV18,
  groupSearchResultsV18,
  mergeAndSortSearchHistoryV18,
  mergeSearchPresetsV18,
  searchYearbookEntriesV18,
  serializeSearchPresetsV18,
} from '../src/lib/yearbook-search-v18.ts'

const entries = [
  {
    id: 1,
    title: '西湖春游',
    content: '在西湖边散步看柳树，微风很舒服，拍了很多春天的照片',
    date: '2026-04-02',
    author: 'tangwz',
    location: '杭州',
    tags: ['旅行', '春天', '杭州'],
    photos: ['1.jpg', '1b.jpg'],
  },
  {
    id: 2,
    title: '秋日咖啡',
    content: '在杭州喝手冲咖啡，聊了很多关于工作与生活的话题',
    date: '2026-10-15',
    author: 'lixq',
    location: '杭州',
    tags: ['日常', '咖啡'],
    photos: [],
  },
  {
    id: 3,
    title: '海边日落',
    content: '在厦门海边看日落和晚霞，海风吹得很惬意',
    date: '2026-10-20',
    author: 'tangwz',
    location: '厦门',
    tags: ['旅行', '海边'],
    photos: ['2.jpg'],
  },
  {
    id: 4,
    title: '冬日雪景',
    content: '在杭州看雪，喝热茶，记录今年最后一场旅行',
    date: '2026-12-01',
    author: 'tangwz',
    location: '杭州',
    tags: ['旅行', '冬天'],
    photos: [],
  },
]

test('yearbook-search-v18: preserves v17 helpers and analytics', () => {
  const expanded = expandYearbookQueryTermsV18(['杭城'], { 杭城: ['杭州', '西湖'] })
  assert.deepEqual(expanded, ['杭城', '杭州', '西湖'])

  const analytics = buildYearbookSearchAnalyticsV18([])
  assert.equal(analytics.totalSearches, 0)

  const related = computeTagCooccurrenceV18(entries, '旅行', 2)
  assert.equal(related.length, 2)

  const mergedHistory = mergeAndSortSearchHistoryV18([
    { query: '杭州', resultCount: 2, hitCount: 1, lastSearchedAt: '2026-10-20T10:00:00Z' },
  ])
  assert.equal(mergedHistory.length, 1)

  const snippet = buildHighlightedSnippetV18(entries[0].content, ['西湖'], 30)
  assert.ok(snippet.matchedTerms.includes('西湖'))
  assert.ok(snippet.ranges.length > 0)
})

test('yearbook-search-v18: supports negation filters for tags, authors, and locations', () => {
  const res = searchYearbookEntriesV18(entries, '旅行', {
    excludeTags: ['冬天'],
    excludeLocations: ['厦门'],
  })

  assert.equal(res.total, 1)
  assert.equal(res.results[0].item.id, 1)
  assert.equal(res.excludedCount, 2)
  assert.deepEqual(res.facets.locations, [{ value: '杭州', count: 1 }])

  const noTangwz = searchYearbookEntriesV18(entries, '杭州', {
    excludeAuthors: ['tangwz'],
  })
  assert.equal(noTangwz.total, 1)
  assert.equal(noTangwz.results[0].item.id, 2)
})

test('yearbook-search-v18: applies recency and photo-richness boosts', () => {
  const res = searchYearbookEntriesV18(entries, '旅行', {
    boostRecentDays: 30,
    boostWithPhotos: 5,
    referenceDate: '2026-12-10',
  })

  assert.equal(res.appliedBoosts.recentDays, 30)
  assert.equal(res.appliedBoosts.withPhotos, 5)
  assert.equal(res.total, 3)
  assert.ok(res.results[0].score >= res.results[1].score)
})

test('yearbook-search-v18: provides did-you-mean suggestions on zero results', () => {
  const direct = buildDidYouMeanSuggestionsV18(entries, 'tangw', 3, 2)
  assert.ok(direct.includes('tangwz'))

  const res = searchYearbookEntriesV18(entries, 'tangw')
  assert.equal(res.total, 0)
  assert.ok(res.didYouMeanSuggestions.includes('tangwz'))

  const disabled = searchYearbookEntriesV18(entries, 'tangw', {
    suggestWhenZeroResults: false,
  })
  assert.deepEqual(disabled.didYouMeanSuggestions, [])
})

test('yearbook-search-v18: groups results by location, year, or author', () => {
  const byLocation = searchYearbookEntriesV18(entries, '旅行', {
    groupBy: 'location',
  })
  assert.equal(byLocation.groupedResults.length, 2)
  assert.equal(byLocation.groupedResults[0].key, '杭州')
  assert.equal(byLocation.groupedResults[0].count, 2)
  assert.equal(byLocation.groupedResults[1].key, '厦门')
  assert.equal(byLocation.groupedResults[1].count, 1)

  const byAuthor = groupSearchResultsV18(byLocation.results, 'author')
  assert.equal(byAuthor.length, 1)
  assert.equal(byAuthor[0].key, 'tangwz')
  assert.equal(byAuthor[0].count, 3)
})

test('yearbook-search-v18: creates, applies, merges, and serializes presets', () => {
  const preset = createSearchPresetV18(
    '杭州春游',
    '旅行',
    { excludeLocations: ['厦门'], groupBy: 'location' },
    '2026-12-13T00:00:00Z',
  )
  const applied = applySearchPresetV18(entries, preset)
  assert.equal(applied.total, 2)
  assert.equal(applied.groupedResults.length, 1)

  const merged = mergeSearchPresetsV18([preset])
  assert.equal(merged.length, 1)

  const raw = serializeSearchPresetsV18(merged)
  const restored = deserializeSearchPresetsV18(raw)
  assert.equal(restored.length, 1)
  assert.equal(restored[0].name, '杭州春游')

  assert.deepEqual(deserializeSearchPresetsV18('not-json'), [])
  assert.deepEqual(deserializeSearchPresetsV18('{"bad":true}'), [])
})
