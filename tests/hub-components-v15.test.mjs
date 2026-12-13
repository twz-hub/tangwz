import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildHubComponentViewV15,
  buildHubDiagnosticV15,
  groupHubActionsV15,
  pinAndSortHubActionsV13,
  resolveHubBreakpointV14,
} from '../src/lib/hub-components-v15.ts'

const baseReport = {
  cards: [],
  totalMetrics: 0,
  generatedAt: '2026-12-13T00:00:00Z',
}

test('hub-components-v15: groupHubActionsV15 splits pinnedVisible, unpinnedVisible, and hiddenActions', () => {
  const view = buildHubComponentViewV15(baseReport, undefined, undefined, {
    pendingTodos: 1,
    unreadGuestbook: 1,
    pinnedActionIds: ['open-love'],
    viewportWidth: 390,
  })

  assert.equal(view.grouping.pinnedVisible.length, 1)
  assert.equal(view.grouping.pinnedVisible[0].id, 'open-love')
  assert.equal(view.grouping.unpinnedVisible.length, 1)
  assert.equal(view.grouping.hiddenActions.length, 1)
  assert.equal(view.grouping.hasOverflow, true)
  assert.equal(view.grouping.overflowLabel, '还有 1 项')
})

test('hub-components-v15: buildHubDiagnosticV15 reports warning tone when degraded and neutral when ready', () => {
  const degradedView = buildHubComponentViewV15(baseReport, undefined, undefined, {
    pendingTodos: 2,
    unreadGuestbook: 0,
    viewportWidth: 1280,
  })

  assert.equal(degradedView.diagnostic.status, 'degraded')
  assert.equal(degradedView.diagnostic.bannerTone, 'warning')
  assert.equal(degradedView.diagnostic.visibleRatio, 1)
  assert.match(degradedView.diagnostic.bannerMessage, /高优先级/)

  const readyView = buildHubComponentViewV15(baseReport, undefined, undefined, {
    pendingTodos: 0,
    unreadGuestbook: 0,
    viewportWidth: 800,
  })

  assert.equal(readyView.diagnostic.status, 'ready')
  assert.equal(readyView.diagnostic.bannerTone, 'neutral')
  assert.equal(readyView.diagnostic.breakpoint, 'tablet')
})

test('hub-components-v15: handles empty actions and preserves re-exported v13/v14 helpers', () => {
  const emptyGrouping = groupHubActionsV15([], [], 2)
  assert.equal(emptyGrouping.pinnedVisible.length, 0)
  assert.equal(emptyGrouping.unpinnedVisible.length, 0)
  assert.equal(emptyGrouping.hasOverflow, false)
  assert.equal(emptyGrouping.overflowLabel, '')

  const readyView = buildHubComponentViewV15(baseReport, undefined, undefined, {
    pendingTodos: 0,
    unreadGuestbook: 0,
  })
  const emptyDiagnostic = buildHubDiagnosticV15({
    orderedActions: [],
    visibility: { ...readyView.visibility, visibleActions: [] },
    readiness: {
      status: 'empty',
      hasActions: false,
      hasPinnedActions: false,
      highPriorityCount: 0,
      needsAttention: false,
      reason: '暂无可用快捷操作',
    },
    layout: readyView.layout,
  })
  assert.equal(emptyDiagnostic.bannerTone, 'muted')
  assert.equal(emptyDiagnostic.visibleRatio, 1)
  assert.equal(resolveHubBreakpointV14(390), 'mobile')
  assert.equal(pinAndSortHubActionsV13(readyView.orderedActions, []).pinnedCount, 0)
})
