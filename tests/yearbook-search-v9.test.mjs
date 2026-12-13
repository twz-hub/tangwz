import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeYearbookDateRangeFacets,
  createYearbookSavedSearchPreset,
  expandYearbookTagGroups,
  extractYearbookMultiFieldSnippets,
  filterYearbookByDateRange,
  findYearbookTagGroups,
  matchYearbookSavedPresets,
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
    content: '秋天到了，喝了一杯热奶茶',
    date: '2025-08-20',
    author: 'Tangwz',
    location: '家里',
    tags: ['日常'],
    photos: [],
    sourceLabel: '日记',
  },
]

test('expandYearbookTagGroups expands group names and member tags without duplicates', () => {
  const fromGroup = expandYearbookTagGroups(['美食'])
  assert.ok(fromGroup.includes('美食'))
  assert.ok(fromGroup.includes('奶茶'))
  assert.ok(fromGroup.includes('咖啡'))
  assert.equal(new Set(fromGroup).size, fromGroup.length)

  const fromMember = expandYearbookTagGroups(['春游', '春游'])
  assert.ok(fromMember.includes('海边'))
  assert.ok(fromMember.includes('旅行'))
  assert.equal(new Set(fromMember).size, fromMember.length)

  assert.deepEqual(expandYearbookTagGroups(['  ', '']), [])
})

test('findYearbookTagGroups resolves matching group names for tags and groups', () => {
  assert.deepEqual(findYearbookTagGroups('奶茶'), ['美食'])
  assert.deepEqual(findYearbookTagGroups('户外'), ['户外'])
  assert.deepEqual(findYearbookTagGroups('不存在的标签'), [])
  assert.deepEqual(findYearbookTagGroups('  '), [])
})

test('filterYearbookByDateRange filters inclusively with open or closed bounds', () => {
  assert.equal(filterYearbookByDateRange(sampleItems).length, 3)
  assert.deepEqual(
    filterYearbookByDateRange(sampleItems, '2026-01-01', '2026-08-01').map((i) => i.key),
    ['diary:1'],
  )
  assert.deepEqual(
    filterYearbookByDateRange(sampleItems, '2026-04-12').map((i) => i.key),
    ['diary:1', 'moment:2'],
  )
  assert.deepEqual(
    filterYearbookByDateRange(sampleItems, undefined, '2025-12-31').map((i) => i.key),
    ['diary:3'],
  )
})

test('computeYearbookDateRangeFacets computes year and month buckets with active toggle', () => {
  const facets = computeYearbookDateRangeFacets(sampleItems, 'year:2026')
  assert.equal(facets.years.length, 2)
  assert.equal(facets.years[0].key, '2026')
  assert.equal(facets.years[0].count, 2)
  assert.equal(facets.years[0].active, true)
  assert.equal(facets.years[0].nextQuery, '')
  assert.equal(facets.years[1].key, '2025')
  assert.equal(facets.years[1].active, false)
  assert.equal(facets.years[1].nextQuery, 'year:2026 year:2025')

  assert.equal(facets.months.length, 3)
  assert.equal(facets.months[0].key, '2026-08')
  assert.equal(facets.months[0].startDate, '2026-08-01')
  assert.equal(facets.months[0].endDate, '2026-08-31')
})

test('createYearbookSavedSearchPreset normalizes fields and matchYearbookSavedPresets ranks matches', () => {
  const p1 = createYearbookSavedSearchPreset('  夏季看海  ', '  season:summer   tag:海边 ', {
    pinned: true,
    usageCount: 5,
    lastUsedAt: '2026-08-15T00:00:00.000Z',
  })
  assert.equal(p1.label, '夏季看海')
  assert.equal(p1.query, 'season:summer tag:海边')
  assert.equal(p1.pinned, true)
  assert.equal(p1.usageCount, 5)

  const p2 = createYearbookSavedSearchPreset('日常奶茶', 'tag:日常 奶茶', { usageCount: 2 })
  const matches = matchYearbookSavedPresets([p2, p1], '海边')
  assert.equal(matches.length, 1)
  assert.equal(matches[0].preset.id, p1.id)
  assert.equal(matches[0].matchedIn, 'query')

  const allMatches = matchYearbookSavedPresets([p2, p1], '')
  assert.equal(allMatches.length, 2)
})

test('extractYearbookMultiFieldSnippets highlights across fields and reports matchedFields', () => {
  const highlights = extractYearbookMultiFieldSnippets(sampleItems[0], ['樱花', '北京'], 40)
  assert.equal(highlights.key, 'diary:1')
  assert.ok(highlights.matchedFields.includes('excerpt'))
  assert.ok(highlights.matchedFields.includes('content'))
  assert.ok(highlights.matchedFields.includes('location'))
  assert.ok(highlights.matchedFields.includes('tags'))
  assert.ok(highlights.matchedTags.includes('赏花'))
  assert.ok(highlights.locationSegments.some((s) => s.matched && s.text === '北京'))
})
