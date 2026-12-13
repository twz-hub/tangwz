import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applySearchPresetV17,
  buildHighlightedSnippetV17,
  buildYearbookSearchAnalyticsV17,
  computeTagCooccurrenceV17,
  createSearchPresetV17,
  expandYearbookQueryTermsV17,
  expandYearbookQueryWithSynonymsV17,
  mergeAndSortSearchHistoryV17,
  mergeSearchPresetsV17,
  searchYearbookEntriesV17,
} from '../src/lib/yearbook-search-v17.ts'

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

test('yearbook-search-v17: preserves v16 helpers and analytics', () => {
  const expanded = expandYearbookQueryTermsV17(['杭城'], { 杭城: ['杭州', '西湖'] })
  assert.deepEqual(expanded, ['杭城', '杭州', '西湖'])

  const analytics = buildYearbookSearchAnalyticsV17([])
  assert.equal(analytics.totalSearches, 0)

  const related = computeTagCooccurrenceV17(entries, '旅行', 2)
  assert.equal(related.length, 2)

  const mergedHistory = mergeAndSortSearchHistoryV17([
    { query: '杭州', resultCount: 2, hitCount: 1, lastSearchedAt: '2026-10-20T10:00:00Z' },
  ])
  assert.equal(mergedHistory.length, 1)
})

test('yearbook-search-v17: supports faceted filter combinations and facet counts', () => {
  const res = searchYearbookEntriesV17(entries, '旅行', {
    tagsAll: ['旅行'],
    tagsAny: ['春天', '海边'],
    dateRange: { from: '2026-04-01', to: '2026-10-31' },
    minPhotos: 1,
  })

  assert.equal(res.total, 2)
  assert.deepEqual(
    res.results.map((r) => r.item.id),
    [3, 1],
  )
  assert.equal(res.facets.withPhotosCount, 2)
  assert.deepEqual(res.facets.authors, [{ value: 'tangwz', count: 2 }])
  assert.deepEqual(res.facets.locations, [
    { value: '厦门', count: 1 },
    { value: '杭州', count: 1 },
  ])
  assert.deepEqual(res.facets.years, [{ value: '2026', count: 2 }])

  const hangzhouOnly = searchYearbookEntriesV17(entries, '旅行', {
    locationFilter: '杭州',
    minPhotos: 2,
  })
  assert.equal(hangzhouOnly.total, 1)
  assert.equal(hangzhouOnly.results[0].item.id, 1)
})

test('yearbook-search-v17: expands synonyms and fuzzy matches', () => {
  const expanded = expandYearbookQueryWithSynonymsV17(
    ['杭城', 'coffee'],
    { 杭城: ['杭州'] },
    ['coffe', 'coffees', 'tea'],
    1,
  )
  assert.ok(expanded.includes('杭州'))
  assert.ok(expanded.includes('coffe'))
  assert.ok(expanded.includes('coffees'))
  assert.ok(!expanded.includes('tea'))

  const synonymSearch = searchYearbookEntriesV17(entries, '杭城', {
    synonyms: { 杭城: ['杭州'] },
    fuzzyMatch: true,
  })
  assert.equal(synonymSearch.total, 3)
  assert.ok(synonymSearch.expandedTerms.includes('杭州'))
})

test('yearbook-search-v17: builds highlighted snippets with ranges', () => {
  const longText =
    '这是一段很长的序言用于测试上下文截取功能，确保前面的文字会被省略号截断，然后在中间出现关键词西湖，后面还有更多描述性文字用于测试尾部截断效果。'
  const snippet = buildHighlightedSnippetV17(longText, ['西湖'], 30)
  assert.ok(snippet.text.startsWith('...'))
  assert.ok(snippet.text.endsWith('...'))
  assert.deepEqual(snippet.matchedTerms, ['西湖'])
  assert.equal(snippet.ranges.length, 1)
  const { start, end } = snippet.ranges[0]
  assert.equal(snippet.text.slice(start, end), '西湖')

  const emptySnippet = buildHighlightedSnippetV17('   ', ['西湖'])
  assert.equal(emptySnippet.text, '')
  assert.deepEqual(emptySnippet.ranges, [])

  const res = searchYearbookEntriesV17(entries, '咖啡')
  assert.ok(res.snippetsById['2'])
  assert.deepEqual(res.snippetsById['2'].matchedTerms, ['咖啡'])
})

test('yearbook-search-v17: creates, applies, and merges saved search presets', () => {
  const preset1 = createSearchPresetV17(
    '杭州有图旅行',
    '旅行',
    { locationFilter: '杭州', minPhotos: 1 },
    '2026-12-01T10:00:00Z',
  )
  const preset2 = createSearchPresetV17(
    ' 杭州有图旅行 ',
    '旅行',
    { locationFilter: '杭州', minPhotos: 2 },
    '2026-12-02T10:00:00Z',
  )
  const preset3 = createSearchPresetV17(
    '厦门记录',
    '日落',
    { locationFilter: '厦门' },
    '2026-12-01T12:00:00Z',
  )

  const merged = mergeSearchPresetsV17([preset1, preset2, preset3], 10)
  assert.equal(merged.length, 2)
  assert.equal(merged[0].name, '杭州有图旅行')
  assert.equal(merged[0].options.minPhotos, 2)

  const applied = applySearchPresetV17(entries, merged[0])
  assert.equal(applied.total, 1)
  assert.equal(applied.results[0].item.id, 1)
})
