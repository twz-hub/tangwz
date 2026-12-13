import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildHubComponentViewV14,
  pinAndSortHubActionsV13,
  resolveHubBreakpointV14,
  resolveHubColumnDensityV13,
  resolveHubVisibilityV14,
  summarizeHubReadinessV14,
} from '../src/lib/hub-components-v14.ts'

const baseReport = {
  cards: [],
  totalMetrics: 0,
  generatedAt: '2026-12-13T00:00:00Z',
}

test('hub-components-v14: preserves v13 pinning and column density behavior', () => {
  const view = buildHubComponentViewV14(baseReport, undefined, undefined, {
    pendingTodos: 2,
    unreadGuestbook: 1,
    pinnedActionIds: ['open-love', 'open-guestbook'],
    viewportWidth: 1440,
  })

  assert.equal(view.pinnedCount, 2)
  assert.deepEqual(
    view.orderedActions.map((a) => a.id),
    ['open-love', 'open-guestbook', 'open-todos'],
  )
  assert.deepEqual(view.layout, { density: 'spacious', columns: 3 })

  const pinnedResult = pinAndSortHubActionsV13(view.digest.snapshot.actions, ['non-existent'])
  assert.equal(pinnedResult.pinnedCount, 0)
  assert.deepEqual(resolveHubColumnDensityV13(3, 390), { density: 'compact', columns: 1 })
})

test('hub-components-v14: resolveHubBreakpointV14 handles breakpoints and invalid widths', () => {
  assert.equal(resolveHubBreakpointV14(390), 'mobile')
  assert.equal(resolveHubBreakpointV14(800), 'tablet')
  assert.equal(resolveHubBreakpointV14(1280), 'desktop')
  assert.equal(resolveHubBreakpointV14(-100), 'mobile')
  assert.equal(resolveHubBreakpointV14(Number.NaN), 'desktop')
})

test('hub-components-v14: resolveHubVisibilityV14 limits visible actions by breakpoint and override', () => {
  const view = buildHubComponentViewV14(baseReport, undefined, undefined, {
    pendingTodos: 1,
    unreadGuestbook: 1,
    viewportWidth: 390,
  })

  assert.equal(view.visibility.breakpoint, 'mobile')
  assert.equal(view.visibility.maxVisibleActions, 2)
  assert.equal(view.visibility.visibleActions.length, 2)
  assert.equal(view.visibility.hiddenActionCount, 1)
  assert.equal(view.visibility.showSecondaryDetails, false)

  const overridden = resolveHubVisibilityV14(view.orderedActions, 1280, 1)
  assert.equal(overridden.breakpoint, 'desktop')
  assert.equal(overridden.visibleActions.length, 1)
  assert.equal(overridden.hiddenActionCount, 2)
  assert.equal(overridden.showSecondaryDetails, true)
})

test('hub-components-v14: summarizeHubReadinessV14 reports degraded when high-priority actions exist', () => {
  const view = buildHubComponentViewV14(baseReport, undefined, undefined, {
    pendingTodos: 2,
    unreadGuestbook: 0,
    pinnedActionIds: ['open-todos'],
  })

  assert.equal(view.readiness.status, 'degraded')
  assert.equal(view.readiness.hasActions, true)
  assert.equal(view.readiness.hasPinnedActions, true)
  assert.equal(view.readiness.highPriorityCount, 1)
  assert.equal(view.readiness.needsAttention, true)
})

test('hub-components-v14: summarizeHubReadinessV14 reports ready and empty states', () => {
  const readyView = buildHubComponentViewV14(baseReport, undefined, undefined, {
    pendingTodos: 0,
    unreadGuestbook: 0,
  })
  assert.equal(readyView.readiness.status, 'ready')
  assert.equal(readyView.readiness.needsAttention, false)

  const emptySummary = summarizeHubReadinessV14({
    orderedActions: [],
    pinnedCount: 0,
    digest: readyView.digest,
  })
  assert.equal(emptySummary.status, 'empty')
  assert.equal(emptySummary.hasActions, false)
})
