import test from 'node:test'
import assert from 'node:assert/strict'
import { filterYearbookCandidates, matchesYearbookQuery } from '../src/lib/yearbook.ts'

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
