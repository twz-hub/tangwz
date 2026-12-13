import test from 'node:test'
import assert from 'node:assert/strict'
import { filterYearbookCandidates, matchesYearbookQuery } from '../src/lib/yearbook.ts'
import {
  buildYearbookFacetSummary,
  highlightYearbookSnippet,
  searchYearbookWeighted,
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
