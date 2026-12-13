import test from 'node:test'
import assert from 'node:assert/strict'
import { filterYearbookCandidates, matchesYearbookQuery } from '../src/lib/yearbook.ts'
import {
  buildYearbookFacetSummary,
  buildYearbookSearchTimeline,
  clusterYearbookResultsBySimilarity,
  completeYearbookQueryPrefix,
  computeYearbookCoverageMetrics,
  diversifyYearbookResults,
  filterYearbookByDateWindow,
  filterYearbookByMultiFacet,
  filterYearbookByStructuredQuery,
  groupSearchResultsByRelevanceTier,
  groupYearbookItemsByField,
  highlightYearbookSnippet,
  parseStructuredYearbookQuery,
  scoreYearbookRelevanceExplain,
  searchYearbookWeighted,
  suggestRelatedYearbookTags,
  suggestYearbookDidYouMean,
  suggestYearbookQueries,
} from '../src/lib/yearbook-search.ts'

const sampleItems = [
  {
    key: 'diary:1',
    title: '海边日落',
    excerpt: '一起去青岛看海',
    content: '傍晚的风很温柔，拍了很多照片',
    date: '2026-08-14',
    author: 'Tangwz',
    location: '青岛',
    tags: ['旅行', '海边'],
    sourceLabel: '日记',
  },
  {
    key: 'moment:2',
    title: '周末火锅',
    excerpt: '在家煮了番茄锅',
    content: 'Lixq 买了肥牛和虾滑',
    date: '2026-11-02',
    author: 'Lixq',
    location: '家里',
    tags: ['美食'],
    sourceLabel: '动态',
  },
]

test('matchesYearbookQuery matches title, content, location, tags, date, and author case-insensitively', () => {
  assert.equal(matchesYearbookQuery(sampleItems[0], ''), true)
  assert.equal(matchesYearbookQuery(sampleItems[0], '  日落 '), true)
  assert.equal(matchesYearbookQuery(sampleItems[0], '青岛'), true)
  assert.equal(matchesYearbookQuery(sampleItems[0], '旅行'), true)
  assert.equal(matchesYearbookQuery(sampleItems[0], '2026-08'), true)
  assert.equal(matchesYearbookQuery(sampleItems[0], 'tangwz'), true)
  assert.equal(matchesYearbookQuery(sampleItems[0], '火锅'), false)
})

test('filterYearbookCandidates returns all items on empty query and filters matching items', () => {
  assert.equal(filterYearbookCandidates(sampleItems, '   ').length, 2)
  const byTag = filterYearbookCandidates(sampleItems, '美食')
  assert.deepEqual(byTag.map((item) => item.key), ['moment:2'])
  const byNone = filterYearbookCandidates(sampleItems, '不存在的关键词')
  assert.equal(byNone.length, 0)
})

test('searchYearbookWeighted ranks title/tag matches higher and supports fuzzy subsequence fallback', () => {
  const weighted = searchYearbookWeighted(sampleItems, '海边')
  assert.equal(weighted.length, 1)
  assert.equal(weighted[0].item.key, 'diary:1')
  assert.ok(weighted[0].score > 0)
  assert.ok(weighted[0].matchedFields.includes('title'))
  assert.ok(weighted[0].matchedFields.includes('tags'))

  const fuzzy = searchYearbookWeighted(sampleItems, '海落', { fuzzy: true })
  assert.equal(fuzzy.length, 1)
  assert.equal(fuzzy[0].item.key, 'diary:1')

  const strict = searchYearbookWeighted(sampleItems, '海落', { fuzzy: false })
  assert.equal(strict.length, 0)
})

test('buildYearbookFacetSummary aggregates year, tag, source, and author counts', () => {
  const facets = buildYearbookFacetSummary(sampleItems)
  assert.deepEqual(facets.years, [{ value: '2026', count: 2 }])
  assert.equal(facets.tags.length, 3)
  assert.deepEqual(facets.sources, [
    { value: '动态', count: 1 },
    { value: '日记', count: 1 },
  ])
  assert.deepEqual(facets.authors, [
    { value: 'Lixq', count: 1 },
    { value: 'Tangwz', count: 1 },
  ])
})

test('highlightYearbookSnippet extracts focused snippet and marks matched segments', () => {
  const longText = '这是一段很长的回忆录开头，记录了我们在夏末出发的过程。傍晚的风很温柔，拍了很多照片，留下了难忘的记忆。'
  const res = highlightYearbookSnippet(longText, '温柔 照片', 36)
  assert.ok(res.snippet.includes('温柔'))
  assert.ok(res.segments.some((s) => s.matched && s.text === '温柔'))
  assert.ok(res.segments.some((s) => !s.matched))
})

test('suggestYearbookQueries deduplicates recent queries and appends top tags and locations', () => {
  const suggestions = suggestYearbookQueries(sampleItems, ['海边', '  '], 5)
  assert.equal(suggestions[0].query, '海边')
  assert.equal(suggestions[0].kind, 'recent')
  assert.equal(suggestions.filter((s) => s.query === '海边').length, 1)
  assert.ok(suggestions.some((s) => s.kind === 'tag' && s.query === '旅行'))
  assert.ok(suggestions.some((s) => s.kind === 'location' && s.query === '青岛'))
})

test('parseStructuredYearbookQuery extracts operators, negations, quoted phrases, and free terms', () => {
  const parsed = parseStructuredYearbookQuery(
    'tag:旅行 -tag:美食 year:2026 author:Tangwz source:"日记" location:青岛 "海边 日落" -火锅',
  )
  assert.deepEqual(parsed.tags, ['旅行'])
  assert.deepEqual(parsed.excludedTags, ['美食'])
  assert.deepEqual(parsed.years, ['2026'])
  assert.deepEqual(parsed.authors, ['Tangwz'])
  assert.deepEqual(parsed.sources, ['日记'])
  assert.deepEqual(parsed.locations, ['青岛'])
  assert.deepEqual(parsed.terms, ['海边 日落'])
  assert.deepEqual(parsed.excludedTerms, ['火锅'])
})

test('filterYearbookByStructuredQuery filters by operators, exclusions, and free-text terms', () => {
  assert.equal(filterYearbookByStructuredQuery(sampleItems, '   ').length, 2)
  assert.deepEqual(
    filterYearbookByStructuredQuery(sampleItems, 'tag:旅行 author:tangwz').map((i) => i.key),
    ['diary:1'],
  )
  assert.deepEqual(
    filterYearbookByStructuredQuery(sampleItems, 'year:2026 -source:日记').map((i) => i.key),
    ['moment:2'],
  )
  assert.deepEqual(
    filterYearbookByStructuredQuery(sampleItems, 'location:青岛 温柔').map((i) => i.key),
    ['diary:1'],
  )
  assert.equal(filterYearbookByStructuredQuery(sampleItems, 'year:2025').length, 0)
})

test('groupYearbookItemsByField groups and sorts by year, source, and author with fallbacks', () => {
  const extraItems = [
    ...sampleItems,
    {
      key: 'note:3',
      title: '旧日随笔',
      excerpt: '',
      content: '',
      date: '2024-05-01',
      author: 'Tangwz',
      location: '',
      tags: [],
      sourceLabel: '日记',
    },
    {
      key: 'note:4',
      title: '无元数据条目',
      excerpt: '',
      content: '',
      date: '',
      author: '',
      location: '',
      tags: [],
      sourceLabel: '',
    },
  ]

  const byYear = groupYearbookItemsByField(extraItems, 'year')
  assert.deepEqual(
    byYear.map((g) => [g.key, g.count]),
    [
      ['2026', 2],
      ['2024', 1],
      ['未知年份', 1],
    ],
  )

  const bySource = groupYearbookItemsByField(extraItems, 'source')
  assert.equal(bySource[0].key, '日记')
  assert.equal(bySource[0].count, 2)
  assert.ok(bySource.some((g) => g.key === '未分类' && g.count === 1))

  const byAuthor = groupYearbookItemsByField(extraItems, 'author')
  assert.equal(byAuthor[0].key, 'Tangwz')
  assert.equal(byAuthor[0].count, 2)
  assert.ok(byAuthor.some((g) => g.key === '未知作者' && g.count === 1))
})

test('filterYearbookByDateWindow supports year, year-month, and full date bounds', () => {
  assert.equal(filterYearbookByDateWindow(sampleItems, {}).length, 2)
  assert.deepEqual(
    filterYearbookByDateWindow(sampleItems, { start: '2026-08', end: '2026-09' }).map((i) => i.key),
    ['diary:1'],
  )
  assert.deepEqual(
    filterYearbookByDateWindow(sampleItems, { start: '2026-11-01' }).map((i) => i.key),
    ['moment:2'],
  )
  assert.equal(filterYearbookByDateWindow(sampleItems, { start: '2026-12', end: '2026-01' }).length, 0)
  assert.equal(
    filterYearbookByDateWindow([{ ...sampleItems[0], date: '' }], { start: '2026' }).length,
    0,
  )
})

test('suggestRelatedYearbookTags ranks co-occurring tags and excludes seed tags', () => {
  const extra = [
    ...sampleItems,
    {
      key: 'diary:3',
      title: '三亚看海',
      excerpt: '',
      content: '',
      date: '2026-09-01',
      author: 'Lixq',
      location: '三亚',
      tags: ['海边', '摄影'],
      sourceLabel: '日记',
    },
  ]

  const related = suggestRelatedYearbookTags(extra, ['海边'])
  assert.deepEqual(
    related.map((t) => [t.value, t.count]),
    [
      ['旅行', 1],
      ['摄影', 1],
    ],
  )
  assert.deepEqual(suggestRelatedYearbookTags(extra, ['  ']), [])
})

test('diversifyYearbookResults caps items per cluster while preserving order', () => {
  const many = [
    { ...sampleItems[0], key: 'd1', sourceLabel: '日记' },
    { ...sampleItems[0], key: 'd2', sourceLabel: '日记' },
    { ...sampleItems[0], key: 'd3', sourceLabel: '日记' },
    { ...sampleItems[1], key: 'm1', sourceLabel: '动态' },
  ]

  const diversified = diversifyYearbookResults(many, 'source', 2)
  assert.deepEqual(
    diversified.map((i) => i.key),
    ['d1', 'd2', 'm1'],
  )

  const limited = diversifyYearbookResults(many, 'source', 2, 2)
  assert.deepEqual(
    limited.map((i) => i.key),
    ['d1', 'd2'],
  )
})

test('buildYearbookSearchTimeline groups items by month or year and counts undated items', () => {
  const withUndated = [
    ...sampleItems,
    { ...sampleItems[0], key: 'undated:1', date: '' },
  ]
  const byMonth = buildYearbookSearchTimeline(withUndated, 'month')
  assert.equal(byMonth.totalItems, 3)
  assert.equal(byMonth.undatedCount, 1)
  assert.deepEqual(
    byMonth.buckets.map((b) => [b.period, b.count]),
    [
      ['2026-08', 1],
      ['2026-11', 1],
    ],
  )

  const byYear = buildYearbookSearchTimeline(withUndated, 'year')
  assert.equal(byYear.buckets.length, 1)
  assert.equal(byYear.buckets[0].period, '2026')
  assert.equal(byYear.buckets[0].count, 2)
})

test('scoreYearbookRelevanceExplain breaks down field contributions and unmatched tokens', () => {
  const explain = scoreYearbookRelevanceExplain(sampleItems[0], '海边 不存在')
  assert.ok(explain.totalScore > 0)
  assert.deepEqual(explain.matchedTokens, ['海边'])
  assert.deepEqual(explain.unmatchedTokens, ['不存在'])
  assert.equal(explain.fieldContributions[0].field, 'title')
  assert.equal(explain.fieldContributions[0].contribution, 5)

  const empty = scoreYearbookRelevanceExplain(sampleItems[0], '   ')
  assert.equal(empty.totalScore, 0)
  assert.deepEqual(empty.fieldContributions, [])
})

test('computeYearbookCoverageMetrics computes metadata completeness and average tags', () => {
  const metrics = computeYearbookCoverageMetrics(sampleItems)
  assert.equal(metrics.totalItems, 2)
  assert.equal(metrics.withDatePct, 100)
  assert.equal(metrics.withLocationPct, 100)
  assert.equal(metrics.withTagsPct, 100)
  assert.equal(metrics.averageTagsPerItem, 1.5)

  const empty = computeYearbookCoverageMetrics([])
  assert.equal(empty.totalItems, 0)
  assert.equal(empty.withDatePct, 0)
  assert.equal(empty.averageTagsPerItem, 0)
})

test('filterYearbookByMultiFacet filters by years, tags (any/all), authors, sources, and dateWindow', () => {
  const byAllTags = filterYearbookByMultiFacet(sampleItems, {
    years: ['2026'],
    tags: ['旅行', '海边'],
    tagMatchMode: 'all',
    authors: ['tangwz'],
  })
  assert.deepEqual(byAllTags.map((i) => i.key), ['diary:1'])

  const byAnyTag = filterYearbookByMultiFacet(sampleItems, {
    tags: ['美食', '不存在'],
    tagMatchMode: 'any',
    sources: ['动态'],
  })
  assert.deepEqual(byAnyTag.map((i) => i.key), ['moment:2'])

  const byWindow = filterYearbookByMultiFacet(sampleItems, {
    dateWindow: { start: '2026-10-01', end: '2026-12-31' },
  })
  assert.deepEqual(byWindow.map((i) => i.key), ['moment:2'])
})

test('groupSearchResultsByRelevanceTier groups weighted results into high, medium, and low tiers', () => {
  const weighted = [
    { item: sampleItems[0], score: 12, matchedFields: ['title', 'tags'] },
    { item: sampleItems[1], score: 5, matchedFields: ['tags'] },
    { item: sampleItems[1], score: 1.5, matchedFields: ['content'] },
  ]
  const grouped = groupSearchResultsByRelevanceTier(weighted)
  assert.equal(grouped.length, 3)
  assert.equal(grouped[0].tier, 'high')
  assert.equal(grouped[0].count, 1)
  assert.equal(grouped[1].tier, 'medium')
  assert.equal(grouped[1].count, 1)
  assert.equal(grouped[2].tier, 'low')
  assert.equal(grouped[2].count, 1)
})

test('suggestYearbookDidYouMean suggests closest corpus terms for typos', () => {
  const typo = suggestYearbookDidYouMean(sampleItems, 'Tangwx 海边')
  assert.equal(typo.suggestedQuery, 'Tangwz 海边')
  assert.equal(typo.replacements.length, 1)
  assert.equal(typo.replacements[0].original, 'Tangwx')
  assert.equal(typo.replacements[0].suggestion, 'Tangwz')
  assert.equal(typo.replacements[0].distance, 1)

  const exact = suggestYearbookDidYouMean(sampleItems, '青岛')
  assert.equal(exact.suggestedQuery, null)
  assert.deepEqual(exact.replacements, [])

  const empty = suggestYearbookDidYouMean(sampleItems, '   ')
  assert.equal(empty.suggestedQuery, null)
})

test('clusterYearbookResultsBySimilarity groups near-duplicate items and keeps distinct ones separate', () => {
  const duplicateLike = {
    key: 'moment:1b',
    title: '海边日落',
    excerpt: '青岛看海',
    content: '傍晚的风',
    date: '2026-08-14',
    author: 'Lixq',
    location: '青岛',
    tags: ['旅行', '海边'],
    sourceLabel: '动态',
  }
  const clusters = clusterYearbookResultsBySimilarity([sampleItems[0], duplicateLike, sampleItems[1]], {
    threshold: 0.6,
  })
  assert.equal(clusters.length, 2)
  assert.equal(clusters[0].primary.key, 'diary:1')
  assert.deepEqual(clusters[0].related.map((r) => r.key), ['moment:1b'])
  assert.equal(clusters[1].primary.key, 'moment:2')
  assert.deepEqual(clusters[1].related, [])
})

test('completeYearbookQueryPrefix completes plain and operator-prefixed queries from corpus', () => {
  const plain = completeYearbookQueryPrefix(sampleItems, '海')
  assert.ok(plain.some((c) => c.value === '海边' && c.kind === 'tag' && c.completedQuery === '海边'))
  assert.ok(plain.some((c) => c.value === '海边日落' && c.kind === 'title'))

  const byTagOp = completeYearbookQueryPrefix(sampleItems, '2026 tag:旅')
  assert.equal(byTagOp.length, 1)
  assert.equal(byTagOp[0].value, '旅行')
  assert.equal(byTagOp[0].kind, 'tag')
  assert.equal(byTagOp[0].completedQuery, '2026 tag:旅行')

  const empty = completeYearbookQueryPrefix(sampleItems, '   ')
  assert.deepEqual(empty, [])
})
