import test from 'node:test'
import assert from 'node:assert/strict'

import {
  resolveNaturalLanguageAction,
  buildGroupedNavResults,
  buildHubSearchV10,
  groupHubSearchResults,
} from '../src/lib/hubSearch.ts'

const SAMPLE_ENTRIES = [
  {
    id: 'route:nest',
    title: '我们的小窝',
    subtitle: '三维小窝 · /nest',
    to: '/nest',
    kind: 'route',
    category: 'life',
    keywords: ['nest', '小窝', '猫', '3d'],
  },
  {
    id: 'route:trips',
    title: '一起出发',
    subtitle: '旅行计划 · /trips',
    to: '/trips',
    kind: 'route',
    category: 'life',
    keywords: ['trips', 'travel', '旅行'],
  },
  {
    id: 'post:hangzhou',
    title: '杭州西湖秋日漫步',
    subtitle: '记录秋天的风景与旅行咖啡',
    to: '/blog/hangzhou',
    kind: 'post',
    category: 'content',
    tags: ['旅行', '杭州'],
  },
  {
    id: 'action:roll-food',
    title: '随机今天吃什么',
    subtitle: '快捷指令 · 展开小工具并抽签决定今日美食',
    to: '/',
    kind: 'action',
    category: 'action',
    action: 'roll-food',
    keywords: ['food', 'eat', '吃什么'],
  },
  {
    id: 'action:write-guestbook',
    title: '写新留言',
    subtitle: '快捷指令 · 前往留言板留下足迹 (/guestbook)',
    to: '/guestbook',
    kind: 'action',
    category: 'action',
    action: 'write-guestbook',
    keywords: ['guestbook', '留言'],
  },
]

test('resolveNaturalLanguageAction matches conversational phrases to target entries', () => {
  const nestMatch = resolveNaturalLanguageAction(SAMPLE_ENTRIES, '我想去小窝看猫')
  assert.ok(nestMatch)
  assert.equal(nestMatch.entry.id, 'route:nest')
  assert.equal(nestMatch.matchedPhrase, '去小窝')

  const foodMatch = resolveNaturalLanguageAction(SAMPLE_ENTRIES, '今天吃什么')
  assert.ok(foodMatch)
  assert.equal(foodMatch.entry.id, 'action:roll-food')

  const noMatch = resolveNaturalLanguageAction(SAMPLE_ENTRIES, 'x')
  assert.equal(noMatch, null)
})

test('buildGroupedNavResults builds sections with sequential flatIndex', () => {
  const groups = groupHubSearchResults(SAMPLE_ENTRIES)
  const nav = buildGroupedNavResults(groups)

  assert.equal(nav.totalCount, SAMPLE_ENTRIES.length)
  assert.equal(nav.sections.length, 3)
  assert.equal(nav.sections[0].kind, 'action')
  assert.equal(nav.sections[0].startIndex, 0)
  assert.equal(nav.sections[1].kind, 'route')
  assert.equal(nav.sections[1].startIndex, 2)
  assert.equal(nav.sections[2].kind, 'post')
  assert.equal(nav.sections[2].startIndex, 4)

  const indices = nav.flatItems.map((item) => item.flatIndex)
  assert.deepEqual(indices, [0, 1, 2, 3, 4])
})

test('buildHubSearchV10 integrates naturalAction and groupedNav while preserving v9 fields', () => {
  const res = buildHubSearchV10(SAMPLE_ENTRIES, '我想去小窝')
  assert.ok(res.naturalAction)
  assert.equal(res.naturalAction.entry.id, 'route:nest')
  assert.equal(res.isEmpty, false)
  assert.ok(res.results.some((r) => r.id === 'route:nest'))
  assert.equal(res.groupedNav.totalCount, res.results.length)
  assert.ok(res.groupedNav.sections.length >= 1)
})

test('buildHubSearchV10 preserves zero-result fallbacks when no match and no natural action', () => {
  const res = buildHubSearchV10(SAMPLE_ENTRIES, 'nonexistent_xyz_v10', {
    recentRoutes: ['/trips'],
    fallbackLimit: 2,
  })
  assert.equal(res.naturalAction, null)
  assert.equal(res.isEmpty, true)
  assert.equal(res.groupedNav.totalCount, 0)
  assert.equal(res.fallbacks.length, 2)
  assert.equal(res.fallbacks[0].id, 'route:trips')
})
