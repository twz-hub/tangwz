import test from 'node:test'
import assert from 'node:assert/strict'
import { buildHubDataSummary } from '../src/lib/hubDataCards.ts'
import { evaluateHubFreshness } from '../src/lib/hub-components-v6.ts'
import {
  allocateHubGridSlots,
  groupHubCardsByTheme,
  resolveHubLayoutPreset,
  synthesizeHubStatusBadges,
} from '../src/lib/hub-components-v9.ts'

test('Hub Components v9: resolveHubLayoutPreset adapts to viewport and respects explicit preference', () => {
  assert.equal(resolveHubLayoutPreset(390, 4, 'auto').preset, 'single-column')
  assert.equal(resolveHubLayoutPreset(1280, 1, 'auto').preset, 'single-column')
  assert.equal(resolveHubLayoutPreset(900, 4, 'auto').preset, 'balanced-two-column')
  assert.equal(resolveHubLayoutPreset(1280, 3, 'auto').preset, 'balanced-two-column')
  assert.equal(resolveHubLayoutPreset(1280, 4, 'auto').preset, 'wide-showcase')
  assert.equal(resolveHubLayoutPreset(390, 4, 'wide-showcase').columns, 3)
  assert.equal(resolveHubLayoutPreset(1440, 4, 'single-column').columns, 1)
})

test('Hub Components v9: allocateHubGridSlots balances cards across columns deterministically', () => {
  const report = buildHubDataSummary({
    nowMs: Date.UTC(2026, 11, 13, 12, 0, 0),
    posts: [{ slug: 'p1', title: 'Hello', author: 'tangwz', created_at: Date.UTC(2026, 11, 12, 12, 0, 0) }],
    guestbook: [{ id: 1, nickname: 'A', content: 'hi', created_at: Date.UTC(2026, 11, 12, 12, 0, 0) }],
    wishes: [{ id: 1, done: false }],
    devices: [{ id: 'd1', name: 'PC', online: true, author: 'tangwz' }],
  })

  const twoColSlots = allocateHubGridSlots(report.cards, 2)
  assert.equal(twoColSlots.length, report.cards.length)
  assert.deepEqual(
    twoColSlots.map((s) => [s.columnIndex, s.rowIndex]),
    report.cards.map((_, i) => [i % 2, Math.floor(i / 2)]),
  )

  const singleColSlots = allocateHubGridSlots(report.cards, 0)
  assert.ok(singleColSlots.every((s) => s.columnIndex === 0))
})

test('Hub Components v9: synthesizeHubStatusBadges combines action, freshness, and healthy states', () => {
  const nowMs = Date.UTC(2026, 11, 13, 12, 0, 0)

  const healthyInput = {
    nowMs,
    posts: [{ slug: 'p1', title: 'Hello', author: 'tangwz', created_at: nowMs - 86_400_000 }],
    guestbook: [],
    wishes: [{ id: 1, done: true }],
    devices: [{ id: 'd1', name: 'PC', online: true, author: 'tangwz' }],
  }
  const healthyReport = buildHubDataSummary(healthyInput)
  const healthyFreshness = evaluateHubFreshness(healthyInput, nowMs)
  const healthyBadges = synthesizeHubStatusBadges(healthyReport, healthyFreshness)

  assert.equal(healthyBadges.length, 1)
  assert.equal(healthyBadges[0]?.kind, 'healthy')
  assert.equal(healthyBadges[0]?.label, '全站状态良好')

  const staleInput = {
    nowMs,
    posts: [{ slug: 'p1', title: 'Old', author: 'tangwz', created_at: nowMs - 40 * 86_400_000 }],
    guestbook: [{ id: 1, nickname: 'A', content: 'old', created_at: nowMs - 50 * 86_400_000 }],
    wishes: [{ id: 1, done: false }],
    devices: [{ id: 'd1', name: 'PC', online: false, author: 'tangwz' }],
  }
  const staleReport = buildHubDataSummary(staleInput)
  const staleFreshness = evaluateHubFreshness(staleInput, nowMs)
  const staleBadges = synthesizeHubStatusBadges(staleReport, staleFreshness)

  assert.ok(staleBadges.some((b) => b.kind === 'action'))
  assert.ok(staleBadges.some((b) => b.kind === 'freshness' && b.count === staleFreshness.staleCount))
})

test('Hub Components v9: groupHubCardsByTheme groups cards and adapts order/titles to day/night theme', () => {
  const report = buildHubDataSummary({
    nowMs: Date.UTC(2026, 11, 13, 12, 0, 0),
    posts: [{ slug: 'p1', title: 'Hello', author: 'tangwz', created_at: Date.UTC(2026, 11, 12, 12, 0, 0) }],
    guestbook: [{ id: 1, nickname: 'A', content: 'hi', created_at: Date.UTC(2026, 11, 12, 12, 0, 0) }],
    wishes: [{ id: 1, done: false }],
    devices: [{ id: 'd1', name: 'PC', online: true, author: 'tangwz' }],
  })

  const dayGroups = groupHubCardsByTheme(report.cards, 'day')
  assert.equal(dayGroups[0]?.groupId, 'live-pulse')
  assert.equal(dayGroups[0]?.title, '实时动态')
  assert.equal(dayGroups[1]?.groupId, 'story-archive')

  const nightGroups = groupHubCardsByTheme(report.cards, 'night')
  assert.equal(nightGroups[0]?.groupId, 'story-archive')
  assert.equal(nightGroups[0]?.title, '星夜归档')
  assert.equal(nightGroups[1]?.groupId, 'live-pulse')
})
