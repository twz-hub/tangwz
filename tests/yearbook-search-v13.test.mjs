import test from 'node:test'
import assert from 'node:assert/strict'
import {
  expandYearbookQueryTermsV13,
  searchYearbookEntriesV13,
  createSavedYearbookSearchV13,
  runSavedYearbookSearchV13,
} from '../src/lib/yearbook-search-v13.ts'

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

test('yearbook-search-v13: expandYearbookQueryTermsV13 expands aliases without duplicates', () => {
  const expanded = expandYearbookQueryTermsV13(['杭城', '咖啡'], {
    杭城: ['杭州', '西湖'],
    咖啡: ['手冲', '咖啡'],
  })
  assert.deepEqual(expanded, ['杭城', '杭州', '西湖', '咖啡', '手冲'])
})

test('yearbook-search-v13: searchYearbookEntriesV13 matches and highlights via aliases', () => {
  const res = searchYearbookEntriesV13(entries, '杭城', {
    aliases: { 杭城: ['杭州'] },
  })
  assert.equal(res.total, 2)
  assert.equal(res.usedFuzzyFallback, false)
  assert.deepEqual(res.expandedTerms, ['杭城', '杭州'])
  assert.ok(res.highlightedResults.some((h) => h.snippet.includes('[[杭州]]')))
})

test('yearbook-search-v13: searchYearbookEntriesV13 applies facetBoosts to re-rank results', () => {
  const res = searchYearbookEntriesV13(entries, '杭州', {
    facetBoosts: {
      authors: { lixq: 50 },
    },
  })
  assert.equal(res.total, 2)
  assert.equal(res.results[0].item.id, 2)
})

test('yearbook-search-v13: searchYearbookEntriesV13 uses fuzzy fallback when enabled', () => {
  const noFuzzy = searchYearbookEntriesV13(entries, 'tangw', { fuzzy: false })
  assert.equal(noFuzzy.total, 0)
  assert.equal(noFuzzy.usedFuzzyFallback, false)

  const withFuzzy = searchYearbookEntriesV13(entries, 'tangw', { fuzzy: true })
  assert.equal(withFuzzy.total, 2)
  assert.equal(withFuzzy.usedFuzzyFallback, true)
})

test('yearbook-search-v13: createSavedYearbookSearchV13 and runSavedYearbookSearchV13', () => {
  const saved = createSavedYearbookSearchV13(
    'hangzhou-trips',
    '杭州旅行',
    '杭州',
    {
      facetBoosts: { tags: { 春天: 20 } },
    },
    true,
  )
  assert.equal(saved.id, 'hangzhou-trips')
  assert.equal(saved.name, '杭州旅行')
  assert.equal(saved.pinned, true)
  assert.ok(saved.updatedAt.length > 0)

  const res = runSavedYearbookSearchV13(entries, saved)
  assert.equal(res.total, 2)
  assert.equal(res.results[0].item.id, 1)
})
