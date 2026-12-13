import test from 'node:test'
import assert from 'node:assert/strict'
import { buildHubDataSummary } from '../src/lib/hubDataCards.ts'
import { evaluateHubFreshness } from '../src/lib/hub-components-v6.ts'
import {
  buildHubCrossCardDigest,
  buildInteractiveQuickActionBadges,
  resolveAdaptiveHubDensity,
} from '../src/lib/hub-components-v7.ts'

test('Hub Components v7: resolveAdaptiveHubDensity adapts to viewport and respects explicit preference', () => {
  assert.equal(resolveAdaptiveHubDensity(390, 6, 'auto'), 'compact')
  assert.equal(resolveAdaptiveHubDensity(800, 4, 'auto'), 'cozy')
  assert.equal(resolveAdaptiveHubDensity(1280, 6, 'auto'), 'cozy')
  assert.equal(resolveAdaptiveHubDensity(1280, 4, 'auto'), 'comfortable')
  assert.equal(resolveAdaptiveHubDensity(390, 6, 'comfortable'), 'comfortable')
  assert.equal(resolveAdaptiveHubDensity(1440, 2, 'compact'), 'compact')
})

test('Hub Components v7: buildHubCrossCardDigest summarizes thriving and needs-attention states', () => {
  const nowMs = Date.UTC(2026, 11, 13, 12, 0, 0)

  const thrivingInput = {
    nowMs,
    posts: [{ slug: 'p1', title: 'Hello', author: 'tangwz', created_at: nowMs - 86_400_000 }],
    guestbook: [{ id: 1, nickname: 'A', content: 'hi', created_at: nowMs - 3600_000 }],
    wishes: [
      { id: 1, done: true },
      { id: 2, done: true },
    ],
    devices: [
      { id: 'd1', name: 'PC', online: true, author: 'tangwz' },
      { id: 'd2', name: 'Phone', online: true, author: 'lixq' },
    ],
  }
  const thrivingReport = buildHubDataSummary(thrivingInput)
  const thrivingFreshness = evaluateHubFreshness(thrivingInput, nowMs)
  const thrivingDigest = buildHubCrossCardDigest(thrivingReport, thrivingFreshness)

  assert.equal(thrivingDigest.status, 'thriving')
  assert.ok(thrivingDigest.healthScore >= 80)
  assert.equal(thrivingDigest.headline, '小站活力充沛')
  assert.equal(thrivingDigest.recommendedRoute, '/guestbook')
  assert.ok(thrivingDigest.highlights.some((h) => h.includes('设备在线 2/2')))

  const staleInput = {
    nowMs,
    posts: [{ slug: 'p1', title: 'Old', author: 'tangwz', created_at: nowMs - 40 * 86_400_000 }],
    guestbook: [{ id: 1, nickname: 'A', content: 'old', created_at: nowMs - 50 * 86_400_000 }],
    wishes: [{ id: 1, done: false }],
    devices: [{ id: 'd1', name: 'PC', online: false, author: 'tangwz' }],
  }
  const staleReport = buildHubDataSummary(staleInput)
  const staleFreshness = evaluateHubFreshness(staleInput, nowMs)
  const staleDigest = buildHubCrossCardDigest(staleReport, staleFreshness)

  assert.equal(staleDigest.status, 'needs-attention')
  assert.equal(staleDigest.headline, '有待关注事项')
  assert.equal(staleDigest.recommendedRoute, '/tangwz')
})

test('Hub Components v7: buildInteractiveQuickActionBadges builds sorted actionable badges', () => {
  const nowMs = Date.UTC(2026, 11, 13, 12, 0, 0)
  const report = buildHubDataSummary({
    nowMs,
    wishes: [
      { id: 1, done: false },
      { id: 2, done: false },
      { id: 3, done: false },
    ],
    devices: [
      { id: 'd1', name: 'PC', online: false, author: 'tangwz' },
      { id: 'd2', name: 'Phone', online: true, author: 'lixq' },
    ],
    guestbook: [
      { id: 1, nickname: 'A', content: 'hi', created_at: nowMs - 3600_000 },
      { id: 2, nickname: 'B', content: 'yo', created_at: nowMs - 7200_000 },
    ],
  })

  const badges = buildInteractiveQuickActionBadges(report)
  assert.equal(badges.length, 3)
  assert.equal(badges[0]?.cardId, 'couple')
  assert.equal(badges[0]?.count, 3)
  assert.equal(badges[0]?.to, '/love')
  assert.equal(badges[1]?.cardId, 'guestbook')
  assert.equal(badges[1]?.count, 2)
  assert.equal(badges[2]?.cardId, 'devices')
  assert.equal(badges[2]?.count, 1)
})
