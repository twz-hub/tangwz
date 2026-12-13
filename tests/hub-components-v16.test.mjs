import test from 'node:test'
import assert from 'node:assert/strict'
import {
  aggregateHubProfileBadgesV16,
  buildHubComponentViewV16,
  buildHubDiagnosticV15,
  computeHubResponsiveGridV16,
  groupHubActionsV15,
  pinAndSortHubActionsV13,
  resolveHubBreakpointV14,
  validateHubLayoutPresetV16,
} from '../src/lib/hub-components-v16.ts'

const baseReport = {
  cards: [],
  totalMetrics: 0,
  generatedAt: '2026-12-13T00:00:00Z',
}

test('hub-components-v16: validateHubLayoutPresetV16 normalizes invalid and out-of-range columns', () => {
  const valid = validateHubLayoutPresetV16({ columns: 3 })
  assert.equal(valid.valid, true)
  assert.equal(valid.warnings.length, 0)
  assert.equal(valid.normalizedColumns, 3)

  const tooSmall = validateHubLayoutPresetV16({ columns: 0 })
  assert.equal(tooSmall.valid, false)
  assert.equal(tooSmall.normalizedColumns, 1)
  assert.equal(tooSmall.warnings.length, 1)

  const tooLarge = validateHubLayoutPresetV16({ columns: 8 })
  assert.equal(tooLarge.valid, false)
  assert.equal(tooLarge.normalizedColumns, 4)

  const fractional = validateHubLayoutPresetV16({ columns: 2.7 })
  assert.equal(fractional.valid, false)
  assert.equal(fractional.normalizedColumns, 2)
})

test('hub-components-v16: aggregateHubProfileBadgesV16 summarizes dual-profile presence and badges', () => {
  const empty = aggregateHubProfileBadgesV16([])
  assert.equal(empty.totalProfiles, 0)
  assert.equal(empty.tone, 'offline')
  assert.equal(empty.summaryText, '暂无双人状态')

  const active = aggregateHubProfileBadgesV16([
    { id: 'tangwz', label: 'Tangwz', online: true, pendingCount: 2 },
    { id: 'lixq', label: 'Lixq', online: false, pendingCount: 1, badgeLabel: 'Lixq 新留言' },
  ])
  assert.equal(active.totalProfiles, 2)
  assert.equal(active.onlineCount, 1)
  assert.equal(active.totalPending, 3)
  assert.equal(active.tone, 'active')
  assert.deepEqual(active.badges, ['Tangwz:2', 'Lixq 新留言'])
  assert.equal(active.summaryText, '1/2 在线 · 3 项待处理')

  const quiet = aggregateHubProfileBadgesV16([
    { id: 'tangwz', online: true, pendingCount: 0 },
  ])
  assert.equal(quiet.tone, 'quiet')
})

test('hub-components-v16: computeHubResponsiveGridV16 adapts columns and rows across breakpoints', () => {
  const mobile = computeHubResponsiveGridV16(390, 5)
  assert.equal(mobile.breakpoint, 'mobile')
  assert.equal(mobile.columns, 1)
  assert.equal(mobile.rows, 5)
  assert.equal(mobile.isSingleColumn, true)

  const tablet = computeHubResponsiveGridV16(800, 5)
  assert.equal(tablet.breakpoint, 'tablet')
  assert.equal(tablet.columns, 2)
  assert.equal(tablet.rows, 3)
  assert.equal(tablet.isSingleColumn, false)

  const desktopZero = computeHubResponsiveGridV16(1280, 0, 3)
  assert.equal(desktopZero.breakpoint, 'desktop')
  assert.equal(desktopZero.columns, 3)
  assert.equal(desktopZero.rows, 0)
})

test('hub-components-v16: buildHubComponentViewV16 integrates v15 view with v16 extensions', () => {
  const view = buildHubComponentViewV16(baseReport, undefined, { columns: 2 }, {
    pendingTodos: 1,
    unreadGuestbook: 1,
    viewportWidth: 1280,
    profiles: [
      { id: 'tangwz', online: true, pendingCount: 1 },
      { id: 'lixq', online: true, pendingCount: 0 },
    ],
  })

  assert.equal(view.layoutValidation.valid, true)
  assert.equal(view.responsiveGrid.columns, 2)
  assert.equal(view.profileSummary.onlineCount, 2)
  assert.equal(view.profileSummary.tone, 'active')
  assert.equal(view.diagnostic.status, 'degraded')
  assert.equal(typeof groupHubActionsV15, 'function')
  assert.equal(typeof buildHubDiagnosticV15, 'function')
  assert.equal(resolveHubBreakpointV14(390), 'mobile')
  assert.equal(pinAndSortHubActionsV13(view.orderedActions, []).pinnedCount, 0)
})
