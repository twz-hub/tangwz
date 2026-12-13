import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseYearbookQueryV11,
  groupYearbookResultsByPeriodV11,
  searchYearbookEntriesV11,
} from '../src/lib/yearbook-search-v11.ts'

const entries = [
  {
    id: 1,
    title: '西湖春游',
    content: '在西湖边散步看柳树',
    date: '2026-04-02',
    author: 'tangwz',
    location: '杭州',
    tags: ['旅行', '春天'],
    photos: ['1.jpg'],
  },
  {
    id: 2,
    title: '秋日咖啡',
    content: '在杭州喝手冲咖啡',
    date: '2026-10-15',
    author: 'lixq',
    location: '杭州',
    tags: ['日常'],
    photos: [],
  },
]

test('yearbook-search-v11: parseYearbookQueryV11 extracts phrases and facet tokens', () => {
  const parsed = parseYearbookQueryV11('"西湖边" tag:旅行 author:tangwz location:杭州 散步')
  assert.deepEqual(parsed.phrases, ['西湖边'])
  assert.deepEqual(parsed.terms, ['散步'])
  assert.equal(parsed.tagFilter, '旅行')
  assert.equal(parsed.authorFilter, 'tangwz')
  assert.equal(parsed.locationFilter, '杭州')
  assert.equal(parsed.effectiveQuery, '西湖边 散步')
})

test('yearbook-search-v11: searchYearbookEntriesV11 filters by tag, phrase, and groups by month', () => {
  const res = searchYearbookEntriesV11(entries, '"西湖边" tag:旅行')
  assert.equal(res.total, 1)
  assert.equal(res.results[0].item.id, 1)
  assert.equal(res.groups.length, 1)
  assert.equal(res.groups[0].period, '2026-04')
  assert.equal(res.groups[0].count, 1)
})

test('yearbook-search-v11: groupYearbookResultsByPeriodV11 sorts periods descending', () => {
  const res = searchYearbookEntriesV11(entries, '杭州')
  const groups = groupYearbookResultsByPeriodV11(res.results)
  assert.deepEqual(
    groups.map((g) => g.period),
    ['2026-10', '2026-04'],
  )
})
