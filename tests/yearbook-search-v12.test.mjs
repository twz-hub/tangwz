import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseYearbookQueryV12,
  computeYearbookFacetsV12,
  highlightYearbookSnippetV12,
  searchYearbookEntriesV12,
} from '../src/lib/yearbook-search-v12.ts'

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

test('yearbook-search-v12: parseYearbookQueryV12 extracts inclusion and exclusion tokens', () => {
  const parsed = parseYearbookQueryV12(
    '"西湖边" tag:旅行 -tag:日常 -author:lixq -location:厦门 -咖啡 散步',
  )
  assert.deepEqual(parsed.phrases, ['西湖边'])
  assert.deepEqual(parsed.terms, ['散步'])
  assert.equal(parsed.tagFilter, '旅行')
  assert.deepEqual(parsed.excludedTags, ['日常'])
  assert.deepEqual(parsed.excludedAuthors, ['lixq'])
  assert.deepEqual(parsed.excludedLocations, ['厦门'])
  assert.deepEqual(parsed.excludedTerms, ['咖啡'])
})

test('yearbook-search-v12: searchYearbookEntriesV12 applies exclusions and computes facets', () => {
  const res = searchYearbookEntriesV12(entries, '杭州 -author:lixq')
  assert.equal(res.total, 1)
  assert.equal(res.results[0].item.id, 1)
  assert.deepEqual(res.facets.authors, [{ value: 'tangwz', count: 1 }])
  assert.deepEqual(res.facets.locations, [{ value: '杭州', count: 1 }])
  assert.deepEqual(res.facets.periods, [{ value: '2026-04', count: 1 }])
})

test('yearbook-search-v12: highlightYearbookSnippetV12 highlights matched terms', () => {
  const snippet = highlightYearbookSnippetV12('在西湖边散步看柳树，微风很舒服', ['西湖边', '散步'])
  assert.equal(snippet, '在[[西湖边]][[散步]]看柳树，微风很舒服')
})

test('yearbook-search-v12: computeYearbookFacetsV12 aggregates multi-entry counts', () => {
  const res = searchYearbookEntriesV12(entries, 'tag:旅行')
  const facets = computeYearbookFacetsV12(res.results)
  assert.equal(res.total, 2)
  assert.deepEqual(facets.authors, [{ value: 'tangwz', count: 2 }])
  assert.deepEqual(facets.tags[0], { value: '旅行', count: 2 })
})
