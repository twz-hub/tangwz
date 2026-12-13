import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildYearbookContextualSnippet,
  rankYearbookSavedSearches,
  summarizeYearbookSearchAnalytics,
  validateYearbookSearchQuery,
} from '../src/lib/yearbook-search.ts'

const sampleItems = [
  {
    key: 'diary:1',
    title: '春游植物园',
    excerpt: '樱花开了',
    content: '天气很好，我们在植物园看到了很多樱花和郁金香',
    date: '2026-04-12',
    author: 'Tangwz',
    location: '北京',
    tags: ['春游', '赏花'],
    photos: ['a.jpg', 'b.jpg'],
    sourceLabel: '日记',
  },
  {
    key: 'moment:2',
    title: '海边日落',
    excerpt: '青岛看海',
    content: '傍晚的风很舒服',
    date: '2026-08-14',
    author: 'Lixq',
    location: '青岛',
    tags: ['海边', '赏花'],
    photos: ['c.jpg'],
    sourceLabel: '动态',
  },
  {
    key: 'diary:3',
    title: '立秋',
    excerpt: '第一杯奶茶',
    content: '秋天到了',
    date: '2026-08-20',
    author: 'Tangwz',
    location: '家里',
    tags: ['日常'],
    photos: [],
    sourceLabel: '日记',
  },
]

test('validateYearbookSearchQuery handles empty, valid, and invalid queries', () => {
  assert.deepEqual(validateYearbookSearchQuery('   '), { valid: true, issues: [] })
  assert.deepEqual(validateYearbookSearchQuery('source:diary season:summer tag:海边'), {
    valid: true,
    issues: [],
  })

  const unclosed = validateYearbookSearchQuery('tag:"海边')
  assert.equal(unclosed.valid, false)
  assert.ok(unclosed.issues.some((i) => i.code === 'unclosed-quote'))

  const emptyFilter = validateYearbookSearchQuery('tag: author:Tangwz')
  assert.equal(emptyFilter.valid, false)
  assert.ok(emptyFilter.issues.some((i) => i.code === 'empty-filter' && i.token === 'tag:'))

  const badMonth = validateYearbookSearchQuery('month:13')
  assert.equal(badMonth.valid, false)
  assert.ok(badMonth.issues.some((i) => i.code === 'invalid-month'))

  const badSeason = validateYearbookSearchQuery('season:monsoon')
  assert.equal(badSeason.valid, false)
  assert.ok(badSeason.issues.some((i) => i.code === 'invalid-season'))

  const badSource = validateYearbookSearchQuery('source:unknown')
  assert.equal(badSource.valid, false)
  assert.ok(badSource.issues.some((i) => i.code === 'invalid-source'))

  const invertedDates = validateYearbookSearchQuery('from:2026-09-01 to:2026-04-01')
  assert.equal(invertedDates.valid, false)
  assert.ok(invertedDates.issues.some((i) => i.code === 'inverted-date-range'))
})

test('buildYearbookContextualSnippet extracts centered window around earliest keyword', () => {
  assert.equal(buildYearbookContextualSnippet('   ', ['樱花']), '')
  assert.equal(buildYearbookContextualSnippet('短文本', ['短']), '短文本')

  const longText = '一二三四五六七八九十'.repeat(8) + '目标关键词在这里' + '甲乙丙丁戊己庚辛'.repeat(8)
  const snippet = buildYearbookContextualSnippet(longText, ['目标关键词'], 24)
  assert.ok(snippet.includes('目标关键词'))
  assert.ok(snippet.startsWith('…'))
  assert.ok(snippet.endsWith('…'))

  const fallback = buildYearbookContextualSnippet(longText, ['不存在的词'], 20)
  assert.ok(fallback.endsWith('…'))
  assert.equal(fallback.length, 21)
})

test('summarizeYearbookSearchAnalytics computes counts, topTags, sourceBreakdown, and dateRange', () => {
  const empty = summarizeYearbookSearchAnalytics([])
  assert.equal(empty.totalCount, 0)
  assert.equal(empty.dateRange, null)
  assert.deepEqual(empty.topTags, [])

  const stats = summarizeYearbookSearchAnalytics(sampleItems)
  assert.equal(stats.totalCount, 3)
  assert.equal(stats.totalPhotos, 3)
  assert.equal(stats.withPhotosCount, 2)
  assert.deepEqual(stats.sourceBreakdown, { 日记: 2, 动态: 1 })
  assert.deepEqual(stats.dateRange, { earliest: '2026-04-12', latest: '2026-08-20' })
  assert.equal(stats.topTags[0].tag, '赏花')
  assert.equal(stats.topTags[0].count, 2)
})

test('rankYearbookSavedSearches prioritizes pinned presets then recent history', () => {
  const presets = [
    { id: '1', label: 'A', query: 'tag:日常', pinned: false },
    { id: '2', label: 'B', query: 'tag:海边', pinned: false },
    { id: '3', label: 'C', query: 'tag:春游', pinned: true },
  ]
  const ranked = rankYearbookSavedSearches(presets, ['tag:海边', 'other'])
  assert.deepEqual(
    ranked.map((p) => p.id),
    ['3', '2', '1'],
  )
})
