import test from 'node:test'
import assert from 'node:assert/strict'

import {
  suggestHubQueryCorrection,
  buildHubSearchV7,
} from '../src/lib/hubSearch.ts'

const SAMPLE_ENTRIES = [
  {
    id: 'trips',
    title: '旅行足迹',
    subtitle: '/trips · 共同旅行记录与路线',
    to: '/trips',
    kind: 'route',
    category: 'life',
    keywords: ['trips', 'travel', '足迹'],
  },
  {
    id: 'memories',
    title: '年度回忆册',
    subtitle: '/memories · 珍藏照片与时间线',
    to: '/memories',
    kind: 'route',
    category: 'life',
    keywords: ['memories', 'album', '回忆'],
  },
  {
    id: 'post-1',
    title: '杭州西湖秋日漫步',
    subtitle: '记录秋天的风景与咖啡',
    to: '/blog/hangzhou',
    kind: 'post',
    category: 'content',
    tags: ['旅行', '杭州'],
  },
  {
    id: 'action:toggle-minimal',
    title: '切换极简模式',
    subtitle: '快捷指令 · 切换全站极简视图与完整布局',
    to: '/',
    kind: 'action',
    category: 'action',
    action: 'toggle-minimal',
    keywords: ['minimal', '极简'],
  },
]

test('suggestHubQueryCorrection suggests closest keyword on typo', () => {
  const s = suggestHubQueryCorrection(SAMPLE_ENTRIES, 'tripa')
  assert.ok(s)
  assert.equal(s.matchedToken, 'trips')
  assert.equal(s.suggestion, 'trips')
  assert.ok(s.score >= 35)
})

test('suggestHubQueryCorrection preserves filter prefixes in suggestion', () => {
  const s = suggestHubQueryCorrection(SAMPLE_ENTRIES, '-杭州 tripa')
  assert.ok(s)
  assert.equal(s.matchedToken, 'trips')
  assert.equal(s.suggestion, '-杭州 trips')
})

test('suggestHubQueryCorrection returns null for empty, short, or exact matches', () => {
  assert.equal(suggestHubQueryCorrection(SAMPLE_ENTRIES, ''), null)
  assert.equal(suggestHubQueryCorrection(SAMPLE_ENTRIES, 'a'), null)
  assert.equal(suggestHubQueryCorrection(SAMPLE_ENTRIES, 'trips'), null)
  assert.equal(suggestHubQueryCorrection(SAMPLE_ENTRIES, 'zzzzqqqq'), null)
})

test('buildHubSearchV7 returns kindCounts and no suggestion on exact match', () => {
  const res = buildHubSearchV7(SAMPLE_ENTRIES, '旅行')
  assert.equal(res.usedFuzzy, false)
  assert.equal(res.suggestion, null)
  assert.equal(res.kindCounts.all, res.results.length)
  assert.equal(res.kindCounts.route, 1)
  assert.equal(res.kindCounts.post, 1)
  assert.equal(res.kindCounts.action, 0)
})

test('buildHubSearchV7 provides suggestion when falling back to fuzzy match', () => {
  const res = buildHubSearchV7(SAMPLE_ENTRIES, 'minimall')
  assert.equal(res.usedFuzzy, true)
  assert.ok(res.results.length >= 1)
  assert.equal(res.kindCounts.action, 1)
  assert.ok(res.suggestion)
  assert.equal(res.suggestion.matchedToken, 'minimal')
})
