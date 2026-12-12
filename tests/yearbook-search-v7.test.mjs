import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildYearbookHighlightedSnippet,
  computeYearbookFacetCounts,
  suggestYearbookAutocomplete,
  toggleYearbookFilterToken,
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

test('suggestYearbookAutocomplete completes filter prefixes and plain text', () => {
  const opts = {
    tags: ['春游', '赏花', '海边'],
    authors: ['Tangwz', 'Lixq'],
    months: ['04', '08'],
  }

  const tagHints = suggestYearbookAutocomplete('source:diary tag:赏', opts)
  assert.equal(tagHints.length, 1)
  assert.equal(tagHints[0].token, 'tag:赏花')
  assert.equal(tagHints[0].nextQuery, 'source:diary tag:赏花')

  const hashHints = suggestYearbookAutocomplete('#海', opts)
  assert.equal(hashHints.length, 1)
  assert.equal(hashHints[0].token, 'tag:海边')
  assert.equal(hashHints[0].nextQuery, 'tag:海边')

  const authorHints = suggestYearbookAutocomplete('by:tang', opts)
  assert.equal(authorHints.length, 1)
  assert.equal(authorHints[0].token, 'author:Tangwz')

  const sourceHints = suggestYearbookAutocomplete('source:di', opts)
  assert.equal(sourceHints.length, 1)
  assert.equal(sourceHints[0].token, 'source:diary')

  const seasonHints = suggestYearbookAutocomplete('season:sum', opts)
  assert.equal(seasonHints.length, 1)
  assert.equal(seasonHints[0].token, 'season:summer')

  const monthHints = suggestYearbookAutocomplete('month:8', opts)
  assert.equal(monthHints.length, 1)
  assert.equal(monthHints[0].token, 'month:08')

  const hasHints = suggestYearbookAutocomplete('has:ph', opts)
  assert.equal(hasHints.length, 1)
  assert.equal(hasHints[0].token, 'has:photo')

  const trailingSpace = suggestYearbookAutocomplete('source:diary ', opts)
  assert.ok(trailingSpace.length > 0)
  assert.ok(trailingSpace.every((s) => s.nextQuery.startsWith('source:diary ')))
})

test('toggleYearbookFilterToken adds missing tokens and removes existing ones', () => {
  assert.equal(toggleYearbookFilterToken('', 'has:photo'), 'has:photo')
  assert.equal(toggleYearbookFilterToken('tag:春游', 'has:photo'), 'tag:春游 has:photo')
  assert.equal(toggleYearbookFilterToken('tag:春游 has:photo', 'HAS:PHOTO'), 'tag:春游')
  assert.equal(toggleYearbookFilterToken('tag:春游', '   '), 'tag:春游')
})

test('buildYearbookHighlightedSnippet returns contextual snippet and highlight segments', () => {
  const longText = '一二三四五六七八九十'.repeat(6) + '樱花盛开了' + '甲乙丙丁戊己庚辛'.repeat(6)
  const result = buildYearbookHighlightedSnippet(longText, ['樱花'], 24)
  assert.ok(result.snippet.includes('樱花'))
  assert.ok(result.segments.some((seg) => seg.matched && seg.text === '樱花'))

  const empty = buildYearbookHighlightedSnippet('   ', ['樱花'])
  assert.equal(empty.snippet, '')
  assert.deepEqual(empty.segments, [{ text: '', matched: false }])
})

test('computeYearbookFacetCounts aggregates sources, seasons, authors, tags, and withPhotos', () => {
  const counts = computeYearbookFacetCounts(sampleItems)
  assert.deepEqual(counts.sources, { 日记: 2, 动态: 1 })
  assert.deepEqual(counts.seasons, { spring: 1, summer: 2, autumn: 0, winter: 0 })
  assert.deepEqual(counts.authors, { Tangwz: 2, Lixq: 1 })
  assert.equal(counts.withPhotos, 2)
  assert.equal(counts.tags[0].tag, '赏花')
  assert.equal(counts.tags[0].count, 2)
})
