import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildDefaultYearbookPresetsV10,
  extractYearbookContextualSnippetV10,
  rankYearbookSavedPresetsV10,
  recordYearbookPresetUsageV10,
  scoreYearbookItemV10,
  searchYearbookV10,
  upsertYearbookSavedPresetV10,
} from '../src/lib/yearbook-search-v10.ts'

const sampleItems = [
  {
    key: 'diary:1',
    title: '春游植物园',
    excerpt: '樱花开了',
    content: '天气很好，我们在植物园看到了很多樱花和郁金香，还拍了不少合影。',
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
    content: '傍晚的风很舒服，我们在沙滩散步，听着海浪声聊天。',
    date: '2026-08-14',
    author: 'Lixq',
    location: '青岛',
    tags: ['海边'],
    photos: ['c.jpg'],
    sourceLabel: '动态',
  },
  {
    key: 'diary:3',
    title: '立秋',
    excerpt: '第一杯奶茶',
    content: '秋天到了，喝了一杯热奶茶，暖呼呼的。',
    date: '2025-08-20',
    author: 'Tangwz',
    location: '家里',
    tags: ['日常'],
    photos: [],
    sourceLabel: '日记',
  },
]

test('saved search presets support upsert, usage tracking, and ranking', () => {
  const defaults = buildDefaultYearbookPresetsV10()
  assert.equal(defaults.length, 3)

  const added = upsertYearbookSavedPresetV10(defaults, {
    label: '  春季赏花  ',
    query: '  tag:赏花   year:2026 ',
    category: 'tag',
  })
  assert.equal(added.length, 4)
  assert.equal(added[3]?.query, 'tag:赏花 year:2026')

  const used = recordYearbookPresetUsageV10(added, added[3].id, '2026-04-13T10:00:00.000Z')
  assert.equal(used[3]?.usageCount, 1)

  const ranked = rankYearbookSavedPresetsV10(used)
  assert.equal(ranked[0]?.id, 'preset-photos')
  assert.equal(ranked[1]?.id, added[3]?.id)
})

test('scoreYearbookItemV10 combines exact, fuzzy, tag-group, and facet scores', () => {
  const exact = scoreYearbookItemV10(sampleItems[0], '樱花', { author: 'Tangwz', minPhotos: 2 })
  assert.ok(exact.exactScore > 0)
  assert.equal(exact.facetBoost, 5)

  const groupMatched = scoreYearbookItemV10(sampleItems[1], '户外')
  assert.ok(groupMatched.tagGroupScore > 0)

  const fuzzy = scoreYearbookItemV10(sampleItems[0], '植园')
  assert.ok(fuzzy.fuzzyScore > 0)
})

test('extractYearbookContextualSnippetV10 centers around matched terms with highlight segments', () => {
  const snippet = extractYearbookContextualSnippetV10(sampleItems[0], ['郁金香'], 20)
  assert.ok(snippet.text.includes('郁金香'))
  assert.ok(snippet.matchedTerms.includes('郁金香'))
  assert.ok(snippet.segments.some((s) => s.matched && s.text === '郁金香'))
  assert.equal(snippet.truncatedStart, true)
})

test('searchYearbookV10 filters by date/author/minPhotos and sorts by score', () => {
  const results = searchYearbookV10(sampleItems, '樱花', {
    fromDate: '2026-01-01',
    author: 'Tangwz',
    minPhotos: 1,
  })
  assert.equal(results.length, 1)
  assert.equal(results[0]?.item.key, 'diary:1')
  assert.ok(results[0]?.score > 0)
})
