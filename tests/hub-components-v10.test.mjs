import test from 'node:test'
import assert from 'node:assert/strict'
import { buildHubDataSummary } from '../src/lib/hubDataCards.ts'
import { evaluateHubFreshness } from '../src/lib/hub-components-v6.ts'
import {
  buildHubComponentManifest,
  computeHubHealthScore,
  formatHubManifestSummary,
  pinHubCards,
} from '../src/lib/hub-components-v10.ts'

const nowMs = Date.UTC(2026, 11, 13, 12, 0, 0)

test('Hub Components v10: computeHubHealthScore reflects warn, muted, and stale counts', () => {
  const healthyInput = {
    nowMs,
    posts: [{ slug: 'p1', title: 'Hello', author: 'tangwz', created_at: nowMs - 86_400_000 }],
    guestbook: [{ id: 1, nickname: 'A', content: 'hi', created_at: nowMs - 86_400_000 }],
    wishes: [{ id: 1, done: true }],
    devices: [{ id: 'd1', name: 'PC', online: true, author: 'tangwz' }],
  }
  const healthyReport = buildHubDataSummary(healthyInput)
  const healthyFreshness = evaluateHubFreshness(healthyInput, nowMs)
  const healthyScore = computeHubHealthScore(healthyReport, healthyFreshness)

  assert.equal(healthyScore.score, 100)
  assert.equal(healthyScore.tier, 'optimal')

  const staleInput = {
    nowMs,
    posts: [{ slug: 'p1', title: 'Old', author: 'tangwz', created_at: nowMs - 40 * 86_400_000 }],
    guestbook: [{ id: 1, nickname: 'A', content: 'old', created_at: nowMs - 50 * 86_400_000 }],
    wishes: [{ id: 1, done: false }],
    devices: [{ id: 'd1', name: 'PC', online: false, author: 'tangwz' }],
  }
  const staleReport = buildHubDataSummary(staleInput)
  const staleFreshness = evaluateHubFreshness(staleInput, nowMs)
  const staleScore = computeHubHealthScore(staleReport, staleFreshness)

  assert.ok(staleScore.score < 85)
  assert.notEqual(staleScore.tier, 'optimal')
})

test('Hub Components v10: pinHubCards moves pinned cards to front without duplicates', () => {
  const report = buildHubDataSummary({
    nowMs,
    posts: [{ slug: 'p1', title: 'Hello', author: 'tangwz', created_at: nowMs - 86_400_000 }],
    guestbook: [{ id: 1, nickname: 'A', content: 'hi', created_at: nowMs - 86_400_000 }],
    wishes: [{ id: 1, done: false }],
    devices: [{ id: 'd1', name: 'PC', online: true, author: 'tangwz' }],
  })

  const originalIds = report.cards.map((c) => c.id)
  const lastId = originalIds[originalIds.length - 1]
  const pinned = pinHubCards(report.cards, [lastId, lastId])

  assert.equal(pinned.length, report.cards.length)
  assert.equal(pinned[0]?.id, lastId)
})

test('Hub Components v10: buildHubComponentManifest and formatHubManifestSummary integrate layout, slots, badges, and health', () => {
  const input = {
    nowMs,
    posts: [{ slug: 'p1', title: 'Hello', author: 'tangwz', created_at: nowMs - 86_400_000 }],
    guestbook: [{ id: 1, nickname: 'A', content: 'hi', created_at: nowMs - 86_400_000 }],
    wishes: [{ id: 1, done: false }],
    devices: [{ id: 'd1', name: 'PC', online: true, author: 'tangwz' }],
  }
  const report = buildHubDataSummary(input)
  const freshness = evaluateHubFreshness(input, nowMs)
  const manifest = buildHubComponentManifest(report, {
    viewportWidth: 1280,
    layoutPreference: 'auto',
    freshness,
  })

  assert.equal(manifest.slots.length, manifest.cards.length)
  assert.ok(manifest.badges.length >= 1)
  const summary = formatHubManifestSummary(manifest)
  assert.match(summary, /Hub Layout:/)
  assert.match(summary, /Health:/)
})
