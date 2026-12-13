import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildHubSearchKeyboardHints,
  buildHubSearchRelatedQueries,
  buildHubSearchResultHighlights,
  buildHubSearchV18,
} from '../src/lib/hubSearch.ts'

const SAMPLE_ENTRIES = [
  {
    id: 'route:trips',
    title: '旅行足迹',
    subtitle: '两人去过的城市与预算记录',
    to: '/trips',
    kind: 'route',
    keywords: ['travel', 'trip', 'budget'],
    category: 'life',
  },
  {
    id: 'route:love',
    title: '情侣空间',
    subtitle: '纪念日、动态与心愿清单',
    to: '/love',
    kind: 'route',
    keywords: ['couple', 'anniversary'],
    category: 'core',
  },
  {
    id: 'action:toggle-minimal',
    title: '切换极简模式',
    subtitle: '隐藏次要卡片专注阅读',
    to: '/tangwz',
    kind: 'action',
    action: 'toggle-minimal',
    category: 'action',
  },
  {
    id: 'post:kyoto-autumn',
    title: '京都秋日漫步',
    subtitle: '清水寺与鸭川记录',
    to: '/blog/kyoto-autumn',
    kind: 'post',
    tags: ['旅行', '摄影'],
    author: 'tangwz',
    updatedAt: 1760000000000,
    category: 'content',
  },
  {
    id: 'post:osaka-food',
    title: '大阪美食清单',
    subtitle: '道顿堀与黑门市场',
    to: '/blog/osaka-food',
    kind: 'post',
    tags: ['旅行', '美食'],
    author: 'lixq',
    updatedAt: 1760100000000,
    category: 'content',
  },
]

test('buildHubSearchResultHighlights detects title, subtitle, and tag matches', () => {
  const highlights = buildHubSearchResultHighlights(
    [SAMPLE_ENTRIES[3], SAMPLE_ENTRIES[4]],
    '#旅行 京都',
  )
  assert.equal(highlights.length, 2)

  const kyoto = highlights[0]
  assert.equal(kyoto?.id, 'post:kyoto-autumn')
  assert.equal(kyoto?.titleHasMatch, true)
  assert.equal(kyoto?.subtitleHasMatch, false)
  assert.deepEqual(kyoto?.matchedTerms, ['京都'])
  assert.deepEqual(kyoto?.tagMatches, ['旅行'])

  const osaka = highlights[1]
  assert.equal(osaka?.titleHasMatch, false)
  assert.deepEqual(osaka?.tagMatches, ['旅行'])
})

test('buildHubSearchRelatedQueries suggests non-duplicate tags, scopes, and categories within limit', () => {
  const v18 = buildHubSearchV18(SAMPLE_ENTRIES, '旅行', { relatedLimit: 3 })
  assert.ok(v18.relatedQueries.length <= 3)
  assert.ok(v18.relatedQueries.length > 0)
  assert.ok(v18.relatedQueries.every((q) => q.query !== '旅行'))

  const zero = buildHubSearchRelatedQueries(SAMPLE_ENTRIES, '旅行', v18, 0)
  assert.deepEqual(zero, [])
})

test('buildHubSearchKeyboardHints adapts to results and active breadcrumbs', () => {
  const emptyHints = buildHubSearchKeyboardHints({
    results: [],
    breadcrumbs: [{ key: 'root', label: '全站', value: '', clearQuery: '' }],
  })
  assert.deepEqual(emptyHints, [{ key: 'Esc', label: '关闭' }])

  const activeHints = buildHubSearchKeyboardHints({
    results: [SAMPLE_ENTRIES[0]],
    breadcrumbs: [
      { key: 'root', label: '全站', value: '', clearQuery: '' },
      { key: 'scope', label: '范围:页面', value: 'route', clearQuery: '' },
    ],
  })
  assert.deepEqual(
    activeHints.map((h) => h.key),
    ['↑↓', 'Enter', 'Backspace', 'Esc'],
  )
  assert.equal(activeHints[3]?.label, '清空')
})

test('buildHubSearchV18 preserves v17 fields and populates highlights, relatedQueries, and keyboardHints', () => {
  const res = buildHubSearchV18(SAMPLE_ENTRIES, 'post: 京都')
  assert.equal(res.results.length, 1)
  assert.equal(res.quickStats.matchedEntries, 1)
  assert.equal(res.highlights.length, 1)
  assert.equal(res.highlights[0]?.titleHasMatch, true)
  assert.ok(res.keyboardHints.some((h) => h.key === 'Backspace'))
})
