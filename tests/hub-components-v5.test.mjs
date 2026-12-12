import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildHubActionPrompts,
  buildHubComparisonDigest,
  buildHubDataSummary,
  computeHubMilestones,
  evaluateHubCardHealth,
} from '../src/lib/hubDataCards.ts'

test('Hub Components v5: evaluateHubCardHealth detects attention, idle, and healthy states', () => {
  const nowMs = Date.UTC(2026, 11, 13, 12, 0, 0)
  const report = buildHubDataSummary({
    nowMs,
    anniversary: '2023-05-20',
    blogSince: '2026-10-24',
    posts: [{ slug: 'p1', title: 'Hello', author: 'tangwz', created_at: nowMs - 3600_000 }],
    guestbook: [],
    wishes: [{ id: 1, done: false }, { id: 2, done: false }, { id: 3, done: true }],
    devices: [{ id: 'tangwz-pc', name: 'PC', online: false, author: 'tangwz' }],
    habitCompletedToday: 0,
    habitTotal: 3,
  })

  const health = evaluateHubCardHealth(report)
  assert.equal(health.attentionCount, 1)
  assert.equal(health.idleCount, 3)
  assert.equal(health.healthyCount, 2)
  assert.equal(health.statusLabel, '1 项需关注')
  assert.equal(health.items.find((i) => i.cardId === 'devices')?.status, 'attention')
  assert.equal(health.items.find((i) => i.cardId === 'guestbook')?.status, 'idle')
  assert.equal(health.items.find((i) => i.cardId === 'habits')?.status, 'idle')
  assert.equal(health.items.find((i) => i.cardId === 'couple')?.status, 'idle')
})

test('Hub Components v5: buildHubActionPrompts prioritizes upcoming milestones and offline devices', () => {
  const nowMs = Date.UTC(2026, 4, 16, 12, 0, 0)
  const report = buildHubDataSummary({
    nowMs,
    anniversary: '2023-05-20',
    posts: [],
    guestbook: [],
    wishes: [{ id: 1, done: false }],
    devices: [{ id: 'tangwz-pc', name: 'PC', online: false, author: 'tangwz' }],
  })
  const milestones = computeHubMilestones(report, { anniversary: '2023-05-20', nowMs })
  const prompts = buildHubActionPrompts(report, milestones, 3)

  assert.equal(prompts.length, 3)
  assert.equal(prompts[0].priority, 'high')
  assert.equal(prompts.some((p) => p.id === 'devices-offline'), true)
  assert.equal(prompts.some((p) => p.id === 'wishes-pending'), true)
})

test('Hub Components v5: buildHubComparisonDigest computes deltas and handles missing baseline', () => {
  const nowMs = Date.UTC(2026, 11, 13, 12, 0, 0)
  const prev = buildHubDataSummary({
    nowMs,
    posts: [{ slug: 'p1', title: 'A', author: 'tangwz', created_at: nowMs - 86_400_000 }],
    guestbook: [{ id: 1, nickname: 'A', content: 'hi', created_at: nowMs - 86_400_000 }],
    wishes: [{ id: 1, done: false }, { id: 2, done: false }],
    devices: [{ id: 'd1', name: 'PC', online: false, author: 'tangwz' }],
  })
  const curr = buildHubDataSummary({
    nowMs,
    posts: [
      { slug: 'p1', title: 'A', author: 'tangwz', created_at: nowMs - 86_400_000 },
      { slug: 'p2', title: 'B', author: 'lixq', created_at: nowMs - 1000 },
    ],
    guestbook: [
      { id: 1, nickname: 'A', content: 'hi', created_at: nowMs - 86_400_000 },
      { id: 2, nickname: 'B', content: 'yo', created_at: nowMs - 1000 },
    ],
    wishes: [{ id: 1, done: true }, { id: 2, done: false }],
    devices: [{ id: 'd1', name: 'PC', online: true, author: 'tangwz' }],
  })

  const initial = buildHubComparisonDigest(curr, null)
  assert.equal(initial.hasChanges, false)
  assert.equal(initial.summaryText, '首次记录快照')

  const diff = buildHubComparisonDigest(curr, prev)
  assert.equal(diff.hasChanges, true)
  assert.equal(diff.postsDelta, 1)
  assert.equal(diff.guestbookDelta, 1)
  assert.equal(diff.wishPctDelta, 50)
  assert.equal(diff.onlineDeviceDelta, 1)
  assert.match(diff.summaryText, /文章 \+1/)
  assert.match(diff.summaryText, /心愿 \+50%/)
})
