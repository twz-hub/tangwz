import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildHubComponentViewV13,
  pinAndSortHubActionsV13,
  resolveHubColumnDensityV13,
} from '../src/lib/hub-components-v13.ts'

const baseReport = {
  cards: [],
  totalMetrics: 0,
  generatedAt: '2026-12-13T00:00:00Z',
}

test('hub-components-v13: pinAndSortHubActionsV13 pins specified actions in order and sorts remaining by priority', () => {
  const view = buildHubComponentViewV13(baseReport, undefined, undefined, {
    pendingTodos: 2,
    unreadGuestbook: 1,
    pinnedActionIds: ['open-love', 'open-guestbook'],
  })

  assert.equal(view.pinnedCount, 2)
  assert.deepEqual(
    view.orderedActions.map((a) => a.id),
    ['open-love', 'open-guestbook', 'open-todos'],
  )
})

test('hub-components-v13: pinAndSortHubActionsV13 ignores unknown pinned IDs and preserves priority order', () => {
  const view = buildHubComponentViewV13(baseReport, undefined, undefined, {
    pendingTodos: 1,
    unreadGuestbook: 1,
  })
  const result = pinAndSortHubActionsV13(view.digest.snapshot.actions, ['non-existent'])
  assert.equal(result.pinnedCount, 0)
  assert.equal(result.orderedActions[0].id, 'open-todos')
})

test('hub-components-v13: resolveHubColumnDensityV13 adapts to viewport width and action count', () => {
  assert.deepEqual(resolveHubColumnDensityV13(3, 390), { density: 'compact', columns: 1 })
  assert.deepEqual(resolveHubColumnDensityV13(3, 800), { density: 'balanced', columns: 2 })
  assert.deepEqual(resolveHubColumnDensityV13(2, 1280), { density: 'balanced', columns: 2 })
  assert.deepEqual(resolveHubColumnDensityV13(3, 1280), { density: 'spacious', columns: 3 })
})

test('hub-components-v13: buildHubComponentViewV13 integrates digest, orderedActions, and layout', () => {
  const view = buildHubComponentViewV13(baseReport, undefined, undefined, {
    pendingTodos: 1,
    unreadGuestbook: 2,
    pinnedActionIds: ['open-guestbook'],
    viewportWidth: 1440,
  })

  assert.equal(view.digest.statusLabel, '有待办')
  assert.equal(view.pinnedCount, 1)
  assert.equal(view.orderedActions[0].id, 'open-guestbook')
  assert.deepEqual(view.layout, { density: 'spacious', columns: 3 })
})
