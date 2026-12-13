import test from 'node:test'
import assert from 'node:assert/strict'
import {
  expandYearbookQueryTermsV14,
  searchYearbookEntriesV14,
  suggestYearbookQueriesV14,
  recordYearbookSearchHistoryV14,
  createSavedYearbookSearchV14,
  runSavedYearbookSearchV14,
} from '../src/lib/yearbook-search-v14.ts'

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

test('yearbook-search-v14: expandYearbookQueryTermsV14 expands aliases without duplicates', () => {
  const expanded = expandYearbookQueryTermsV14(['杭城', '咖啡'], {
    杭城: ['杭州', '西湖'],
    咖啡: ['手冲', '咖啡'],
  })
  assert.deepEqual(expanded, ['杭城', '杭州', '西湖', '咖啡', '手冲'])
})

test('yearbook-search-v14: searchYearbookEntriesV14 supports aliases and fuzzy fallback', () => {
  const aliasRes = searchYearbookEntriesV14(entries, '杭城', {
    aliases: { 杭城: ['杭州'] },
  })
  assert.equal(aliasRes.total, 2)
  assert.equal(aliasRes.usedFuzzyFallback, false)

  const fuzzyRes = searchYearbookEntriesV14(entries, 'tangw', { fuzzy: true })
  assert.equal(fuzzyRes.total, 2)
  assert.equal(fuzzyRes.usedFuzzyFallback, true)
  assert.equal(fuzzyRes.didYouMean, 'tangwz')
})

test('yearbook-search-v14: searchYearbookEntriesV14 applies fieldWeights to re-rank matches', () => {
  const res = searchYearbookEntriesV14(entries, '咖啡', {
    fieldWeights: { title: 50, content: 1 },
  })
  assert.equal(res.total, 1)
  assert.equal(res.results[0].item.id, 2)
})

test('yearbook-search-v14: searchYearbookEntriesV14 applies facetFilters including hasPhotos', () => {
  const withPhotos = searchYearbookEntriesV14(entries, '杭州', {
    facetFilters: { hasPhotos: true },
  })
  assert.equal(withPhotos.total, 1)
  assert.equal(withPhotos.results[0].item.id, 1)

  const byAuthor = searchYearbookEntriesV14(entries, '杭州', {
    facetFilters: { authors: ['lixq'] },
  })
  assert.equal(byAuthor.total, 1)
  assert.equal(byAuthor.results[0].item.id, 2)
})

test('yearbook-search-v14: searchYearbookEntriesV14 provides didYouMean when no results match', () => {
  const res = searchYearbookEntriesV14(entries, 'tangw', { fuzzy: false })
  assert.equal(res.total, 0)
  assert.equal(res.didYouMean, 'tangwz')
})

test('yearbook-search-v14: suggestYearbookQueriesV14 ranks history, titles, and facet prefixes', () => {
  const suggestions = suggestYearbookQueriesV14(entries, '西', ['西湖'], 5)
  assert.ok(suggestions.length >= 2)
  assert.equal(suggestions[0].value, '西湖')
  assert.equal(suggestions[0].kind, 'history')
  assert.ok(suggestions.some((s) => s.value === '西湖春游' && s.kind === 'title'))
})

test('yearbook-search-v14: recordYearbookSearchHistoryV14 deduplicates and increments hitCount', () => {
  let history = recordYearbookSearchHistoryV14([], '杭州', 2, 5)
  history = recordYearbookSearchHistoryV14(history, '咖啡', 1, 5)
  history = recordYearbookSearchHistoryV14(history, ' 杭州 ', 2, 5)

  assert.equal(history.length, 2)
  assert.equal(history[0].query, '杭州')
  assert.equal(history[0].hitCount, 2)
  assert.equal(history[1].query, '咖啡')
})

test('yearbook-search-v14: createSavedYearbookSearchV14 and runSavedYearbookSearchV14', () => {
  const saved = createSavedYearbookSearchV14(
    'hangzhou-photos',
    '杭州有图',
    '杭州',
    {
      facetFilters: { hasPhotos: true },
    },
    true,
  )
  assert.equal(saved.id, 'hangzhou-photos')
  assert.equal(saved.pinned, true)

  const res = runSavedYearbookSearchV14(entries, saved)
  assert.equal(res.total, 1)
  assert.equal(res.results[0].item.id, 1)
})
