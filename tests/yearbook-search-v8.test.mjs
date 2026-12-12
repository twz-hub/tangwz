import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyYearbookPreset,
  buildYearbookFacetDrilldown,
  buildYearbookResultPreview,
  buildYearbookSmartPresets,
  expandYearbookQueryTerms,
  isFuzzyYearbookMatch,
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
    content: '傍晚的风很舒服，我们在沙滩散步',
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

test('expandYearbookQueryTerms expands domain synonyms without duplicates', () => {
  const expanded = expandYearbookQueryTerms(['樱花', '樱花'])
  assert.ok(expanded.includes('樱花'))
  assert.ok(expanded.includes('赏花'))
  assert.ok(expanded.includes('郁金香'))
  assert.equal(new Set(expanded).size, expanded.length)

  const empty = expandYearbookQueryTerms(['  ', ''])
  assert.deepEqual(empty, [])
})

test('isFuzzyYearbookMatch supports exact, typo-tolerant, and boundary cases', () => {
  assert.equal(isFuzzyYearbookMatch('Tangwz went to Qingdao', 'qingdao'), true)
  assert.equal(isFuzzyYearbookMatch('Tangwz went to Qingdao', 'qingdoa', 2), true)
  assert.equal(isFuzzyYearbookMatch('Tangwz went to Qingdao', 'beijing', 1), false)
  assert.equal(isFuzzyYearbookMatch('', 'abc'), false)
  assert.equal(isFuzzyYearbookMatch('ab', 'ac', 1), false)
})

test('buildYearbookFacetDrilldown computes active state and toggleable nextQuery', () => {
  const drilldown = buildYearbookFacetDrilldown(sampleItems, 'season:summer has:photo')
  const summer = drilldown.seasons.find((s) => s.value === 'summer')
  const spring = drilldown.seasons.find((s) => s.value === 'spring')

  assert.equal(summer?.active, true)
  assert.equal(summer?.nextQuery, 'has:photo')
  assert.equal(spring?.active, false)
  assert.equal(spring?.nextQuery, 'season:summer has:photo season:spring')
  assert.equal(drilldown.withPhotos.active, true)
  assert.equal(drilldown.withPhotos.nextQuery, 'season:summer')
})

test('applyYearbookPreset supports replace and merge modes without duplicate tokens', () => {
  assert.equal(applyYearbookPreset('tag:春游', 'has:photo', 'replace'), 'has:photo')
  assert.equal(
    applyYearbookPreset('tag:春游', 'tag:春游 has:photo', 'merge'),
    'tag:春游 has:photo',
  )
  assert.equal(applyYearbookPreset('', 'season:summer', 'merge'), 'season:summer')
})

test('buildYearbookSmartPresets generates corpus-driven presets alongside defaults', () => {
  const presets = buildYearbookSmartPresets(sampleItems, 5)
  assert.ok(presets.length > 0 && presets.length <= 5)
  assert.equal(presets[0].query, 'tag:赏花')
  assert.equal(presets[0].pinned, true)
  assert.ok(presets.some((p) => p.query === 'season:summer'))
})

test('buildYearbookResultPreview highlights title, snippet, and matched tags using synonyms', () => {
  const preview = buildYearbookResultPreview(sampleItems[0], ['樱花'], 30)
  assert.equal(preview.key, 'diary:1')
  assert.ok(preview.snippet.segments.some((seg) => seg.matched && seg.text === '樱花'))
  assert.ok(preview.matchedTags.includes('赏花'))
})
