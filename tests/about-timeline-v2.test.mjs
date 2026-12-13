import assert from 'node:assert/strict'
import test from 'node:test'

import {
  filterMilestones,
  getAdjacentMilestoneId,
  getTimelinePeriods,
  getTimelineStats,
} from '../src/lib/aboutTimeline.ts'

const sampleMilestones = [
  {
    id: 'origin',
    date: '2026-10',
    title: '小站启程',
    category: '里程碑',
    summary: '确立双人主页架构',
    highlights: ['双人门户'],
  },
  {
    id: 'edge-api',
    date: '2026-10',
    title: '边缘接口与 D1',
    category: '工程',
    summary: 'Worker + D1 投入使用',
    highlights: ['在线状态'],
  },
  {
    id: 'couple-space',
    date: '2026-11',
    title: '情侣空间',
    category: '功能',
    summary: '上线纪念日与心愿单',
    highlights: ['双人隔离'],
  },
  {
    id: 'hardening',
    date: '2026-12',
    title: '性能预算与回归',
    category: '工程',
    summary: '建立自动化回归套件',
    highlights: ['400+ 检查'],
  },
]

test('getTimelinePeriods returns sorted unique periods with 全部 first', () => {
  assert.deepEqual(getTimelinePeriods(sampleMilestones), ['全部', '2026-10', '2026-11', '2026-12'])
})

test('filterMilestones filters by category and period', () => {
  assert.equal(filterMilestones(sampleMilestones, { category: '全部', period: '全部' }).length, 4)
  assert.deepEqual(
    filterMilestones(sampleMilestones, { category: '工程', period: '全部' }).map((m) => m.id),
    ['edge-api', 'hardening'],
  )
  assert.deepEqual(
    filterMilestones(sampleMilestones, { category: '工程', period: '2026-10' }).map((m) => m.id),
    ['edge-api'],
  )
  assert.equal(filterMilestones(sampleMilestones, { category: '功能', period: '2026-10' }).length, 0)
})

test('getTimelineStats computes total, span, and category counts', () => {
  const stats = getTimelineStats(sampleMilestones)
  assert.equal(stats.total, 4)
  assert.equal(stats.span, '2026-10 ~ 2026-12')
  assert.deepEqual(stats.byCategory, { 里程碑: 1, 功能: 1, 工程: 2 })

  const emptyStats = getTimelineStats([])
  assert.equal(emptyStats.total, 0)
  assert.equal(emptyStats.span, '暂无')
})

test('getAdjacentMilestoneId navigates prev/next and respects boundaries', () => {
  assert.equal(getAdjacentMilestoneId(sampleMilestones, 'origin', 'prev'), null)
  assert.equal(getAdjacentMilestoneId(sampleMilestones, 'origin', 'next'), 'edge-api')
  assert.equal(getAdjacentMilestoneId(sampleMilestones, 'hardening', 'prev'), 'couple-space')
  assert.equal(getAdjacentMilestoneId(sampleMilestones, 'hardening', 'next'), null)
  assert.equal(getAdjacentMilestoneId(sampleMilestones, 'missing', 'next'), 'origin')
  assert.equal(getAdjacentMilestoneId([], 'origin', 'next'), null)
})
