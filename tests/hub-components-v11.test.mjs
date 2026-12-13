import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildHubQuickActionsV11,
  buildHubComponentSnapshotV11,
} from '../src/lib/hub-components-v11.ts'

test('hub-components-v11: buildHubQuickActionsV11 prioritizes refresh when degraded', () => {
  const actions = buildHubQuickActionsV11('degraded', { pendingTodos: 2, unreadGuestbook: 1 })
  assert.equal(actions[0].id, 'refresh-status')
  assert.equal(actions[0].priority, 'high')
  assert.equal(actions[1].id, 'open-todos')
  assert.equal(actions[2].id, 'open-guestbook')
})

test('hub-components-v11: buildHubComponentSnapshotV11 returns health and alert flag', () => {
  const report = {
    cards: [],
    totalMetrics: 0,
    generatedAt: '2026-12-13T00:00:00Z',
  }
  const snapshot = buildHubComponentSnapshotV11(report, undefined, undefined, { pendingTodos: 1 })
  assert.equal(snapshot.health.tier, 'optimal')
  assert.equal(snapshot.hasAlerts, true)
  assert.ok(snapshot.actions.some((a) => a.id === 'open-todos'))
})
