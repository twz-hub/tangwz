import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildHubSearchSnippets,
  buildHubSearchV15,
  detectHubQueryIntent,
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
    updatedAt: 1760000000000,
    category: 'content',
  },
]

test('detectHubQueryIntent classifies empty, macro, scoped, navigation, and content queries', () => {
  const empty = detectHubQueryIntent('', {
    isEmpty: true,
    instantAnswer: null,
    parsed: { scope: null, tagFilter: null, cleanQuery: '', tokens: [] },
    breakdown: { total: 0, byKind: { route: 0, post: 0, action: 0 }, byCategory: { core: 0, life: 0, content: 0, action: 0 }, dominantKind: null },
  })
  assert.equal(empty.kind, 'empty')
  assert.deepEqual(empty.activeFacets, [])
  assert.equal(empty.hasExclusions, false)

  const macro = detectHubQueryIntent('macro:night', {
    isEmpty: false,
    instantAnswer: null,
    parsed: { scope: null, tagFilter: null, cleanQuery: 'macro:night', tokens: ['macro:night'] },
    breakdown: { total: 1, byKind: { route: 1, post: 0, action: 0 }, byCategory: { core: 1, life: 0, content: 0, action: 0 }, dominantKind: 'route' },
  })
  assert.equal(macro.kind, 'macro')

  const scoped = detectHubQueryIntent('in:post #旅行 -京都', {
    isEmpty: false,
    instantAnswer: null,
    parsed: {
      scope: 'post',
      tagFilter: '旅行',
      excludedTerms: ['京都'],
      cleanQuery: '',
      tokens: [],
    },
    breakdown: { total: 0, byKind: { route: 0, post: 0, action: 0 }, byCategory: { core: 0, life: 0, content: 0, action: 0 }, dominantKind: null },
  })
  assert.equal(scoped.kind, 'scoped')
  assert.deepEqual(scoped.activeFacets, ['scope:post', 'tag:旅行', '-京都'])
  assert.equal(scoped.hasExclusions, true)

  const nav = detectHubQueryIntent('旅行', {
    isEmpty: false,
    instantAnswer: null,
    parsed: { scope: null, tagFilter: null, cleanQuery: '旅行', tokens: ['旅行'] },
    breakdown: { total: 2, byKind: { route: 2, post: 0, action: 0 }, byCategory: { core: 0, life: 2, content: 0, action: 0 }, dominantKind: 'route' },
  })
  assert.equal(nav.kind, 'navigation')

  const content = detectHubQueryIntent('清水寺', {
    isEmpty: false,
    instantAnswer: null,
    parsed: { scope: null, tagFilter: null, cleanQuery: '清水寺', tokens: ['清水寺'] },
    breakdown: { total: 1, byKind: { route: 0, post: 1, action: 0 }, byCategory: { core: 0, life: 0, content: 1, action: 0 }, dominantKind: 'post' },
  })
  assert.equal(content.kind, 'content')
})

test('buildHubSearchSnippets builds concise previews with fallbacks and truncation', () => {
  const snippets = buildHubSearchSnippets(
    [
      SAMPLE_ENTRIES[0],
      { id: 'post:tags-only', title: '仅标签', subtitle: '', to: '/blog/tags', kind: 'post', tags: ['随笔', '生活'] },
      { id: 'route:kw-only', title: '仅关键词', subtitle: '', to: '/kw', kind: 'route', keywords: ['alpha', 'beta'] },
      { id: 'route:path-only', title: '仅路径', subtitle: '', to: '/only-path', kind: 'route' },
      {
        id: 'post:long',
        title: '长摘要',
        subtitle: '这是一段非常非常长的副标题文本，用来测试超过最大长度限制时的截断省略号处理是否正常工作',
        to: '/blog/long',
        kind: 'post',
      },
    ],
    24,
  )

  assert.equal(snippets['route:trips'], '两人去过的城市与预算记录')
  assert.equal(snippets['post:tags-only'], '#随笔 #生活')
  assert.equal(snippets['route:kw-only'], 'alpha · beta')
  assert.equal(snippets['route:path-only'], '/only-path')
  assert.ok(snippets['post:long'].endsWith('…'))
  assert.ok(snippets['post:long'].length <= 24)
})

test('buildHubSearchV15 preserves v14 fields and adds intent and snippets', () => {
  const res = buildHubSearchV15(SAMPLE_ENTRIES, '旅行', {
    pinnedIds: ['trips'],
    usageCounts: { 'post:kyoto-autumn': 4 },
  })

  assert.equal(res.isEmpty, false)
  assert.equal(res.pinnedBoostCount, 1)
  assert.equal(res.frequentBoostCount, 1)
  assert.equal(res.results[0]?.id, 'route:trips')
  assert.equal(res.breakdown.total, res.results.length)
  assert.equal(res.intent.kind, 'navigation')
  assert.equal(res.snippets['route:trips'], '两人去过的城市与预算记录')
  assert.equal(res.snippets['post:kyoto-autumn'], '清水寺与鸭川记录')

  const macroRes = buildHubSearchV15(SAMPLE_ENTRIES, 'macro:night')
  assert.equal(macroRes.intent.kind, 'macro')
})
