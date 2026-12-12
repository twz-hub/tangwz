import test from 'node:test'
import assert from 'node:assert/strict'

import {
  detectHubSearchIntent,
  groupHubSearchResults,
  buildHubSearchV8,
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

test('detectHubSearchIntent identifies command, route, tag, author, category, and general intents', () => {
  assert.deepEqual(detectHubSearchIntent('>极简'), { intent: 'command', label: '指令模式' })
  assert.deepEqual(detectHubSearchIntent('macro:night'), { intent: 'command', label: '指令模式' })
  assert.deepEqual(detectHubSearchIntent('/trips'), { intent: 'route', label: '路由直达' })
  assert.deepEqual(detectHubSearchIntent('#旅行 杭州'), { intent: 'tag', label: '标签 #旅行' })
  assert.deepEqual(detectHubSearchIntent('@tangwz'), { intent: 'author', label: '作者 @tangwz' })
  assert.deepEqual(detectHubSearchIntent('cat:life'), { intent: 'category', label: '分类 life' })
  assert.deepEqual(detectHubSearchIntent('西湖'), { intent: 'general', label: '全站检索' })
})

test('groupHubSearchResults groups entries by kind in action -> route -> post order and omits empty groups', () => {
  const groups = groupHubSearchResults(SAMPLE_ENTRIES)
  assert.equal(groups.length, 3)
  assert.equal(groups[0].kind, 'action')
  assert.equal(groups[0].label, '快捷指令')
  assert.equal(groups[0].items.length, 1)
  assert.equal(groups[1].kind, 'route')
  assert.equal(groups[1].label, '站内页面')
  assert.equal(groups[1].items.length, 2)
  assert.equal(groups[2].kind, 'post')
  assert.equal(groups[2].label, '博客文章')
  assert.equal(groups[2].items.length, 1)

  const routesOnly = groupHubSearchResults(SAMPLE_ENTRIES.filter((e) => e.kind === 'route'))
  assert.equal(routesOnly.length, 1)
  assert.equal(routesOnly[0].kind, 'route')
})

test('buildHubSearchV8 returns groups, intent, and hasExactMatch=true on exact match', () => {
  const res = buildHubSearchV8(SAMPLE_ENTRIES, '旅行')
  assert.equal(res.hasExactMatch, true)
  assert.equal(res.usedFuzzy, false)
  assert.equal(res.intent.intent, 'general')
  assert.equal(res.groups.length, 2)
  assert.equal(res.groups[0].kind, 'route')
  assert.equal(res.groups[1].kind, 'post')
})

test('buildHubSearchV8 sets hasExactMatch=false on fuzzy fallback and preserves suggestion', () => {
  const res = buildHubSearchV8(SAMPLE_ENTRIES, 'minimall')
  assert.equal(res.hasExactMatch, false)
  assert.equal(res.usedFuzzy, true)
  assert.ok(res.suggestion)
  assert.equal(res.suggestion.matchedToken, 'minimal')
  assert.equal(res.groups.length, 1)
  assert.equal(res.groups[0].kind, 'action')
})
