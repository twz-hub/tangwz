import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildHubSearchEmptyRecovery,
  buildHubSearchV11,
  classifyHubSearchIntent,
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
    category: 'life',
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

test('classifyHubSearchIntent distinguishes browse, command, filter, question, and navigation', () => {
  assert.equal(classifyHubSearchIntent('').kind, 'browse')
  assert.equal(classifyHubSearchIntent('/love').kind, 'command')
  assert.equal(classifyHubSearchIntent('macro:trip').kind, 'command')
  assert.equal(classifyHubSearchIntent('in:post 旅行').kind, 'filter')
  assert.equal(classifyHubSearchIntent('今天吃什么？').kind, 'question')
  assert.equal(classifyHubSearchIntent('京都').kind, 'navigation')
})

test('buildHubSearchEmptyRecovery prioritizes recent routes and provides fallback queries', () => {
  const recovery = buildHubSearchEmptyRecovery(SAMPLE_ENTRIES, '不存在的关键词', ['/love'])
  assert.ok(recovery.reason.includes('不存在的关键词'))
  assert.equal(recovery.suggestedEntries[0]?.to, '/love')
  assert.ok(recovery.suggestedQueries.includes('in:post'))
})

test('buildHubSearchV11 attaches intent and emptyRecovery only when results are empty', () => {
  const nonEmpty = buildHubSearchV11(SAMPLE_ENTRIES, '京都')
  assert.equal(nonEmpty.isEmpty, false)
  assert.equal(nonEmpty.queryIntent.kind, 'navigation')
  assert.equal(nonEmpty.emptyRecovery, null)

  const empty = buildHubSearchV11(SAMPLE_ENTRIES, '完全匹配不到的词', {
    recentRoutes: ['/trips'],
  })
  assert.equal(empty.isEmpty, true)
  assert.equal(empty.queryIntent.kind, 'navigation')
  assert.ok(empty.emptyRecovery)
  assert.equal(empty.emptyRecovery.suggestedEntries[0]?.to, '/trips')
})
