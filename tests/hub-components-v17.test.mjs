import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildHubComponentViewV17,
  diffHubSnapshotsV17,
  evaluateHubWidgetHealthV17,
  orderHubQuickDockV17,
  resolveHubDensityPresetV17,
} from '../src/lib/hub-components-v17.ts'

const baseReport = {
  cards: [],
  totalMetrics: 0,
  generatedAt: '2026-12-13T00:00:00Z',
}

test('hub-components-v17: resolveHubDensityPresetV17 adapts density and spacing by viewport', () => {
  const mobile = resolveHubDensityPresetV17(390)
  assert.equal(mobile.breakpoint, 'mobile')
  assert.equal(mobile.density, 'compact')
  assert.equal(mobile.gapPx, 12)
  assert.equal(mobile.cardPaddingPx, 16)
  assert.equal(mobile.maxContentWidthPx, 480)

  const mobileDowngrade = resolveHubDensityPresetV17(390, 'spacious')
  assert.equal(mobileDowngrade.density, 'comfortable')
  assert.equal(mobileDowngrade.gapPx, 20)

  const tablet = resolveHubDensityPresetV17(800)
  assert.equal(tablet.breakpoint, 'tablet')
  assert.equal(tablet.density, 'comfortable')
  assert.equal(tablet.maxContentWidthPx, 840)

  const desktop = resolveHubDensityPresetV17(1280)
  assert.equal(desktop.breakpoint, 'desktop')
  assert.equal(desktop.density, 'spacious')
  assert.equal(desktop.gapPx, 28)
  assert.equal(desktop.cardPaddingPx, 30)
  assert.equal(desktop.maxContentWidthPx, 1120)
})

test('hub-components-v17: evaluateHubWidgetHealthV17 classifies healthy, stale, and error widgets', () => {
  const empty = evaluateHubWidgetHealthV17([])
  assert.equal(empty.total, 0)
  assert.equal(empty.overallTone, 'healthy')

  const warning = evaluateHubWidgetHealthV17(
    [
      { id: 'weather', label: '天气', staleSeconds: 60 },
      { id: 'devices', label: '设备', staleSeconds: 450 },
    ],
    300,
  )
  assert.equal(warning.healthyCount, 1)
  assert.equal(warning.staleCount, 1)
  assert.equal(warning.errorCount, 0)
  assert.equal(warning.overallTone, 'warning')
  assert.deepEqual(warning.badges, ['天气:正常', '设备:陈旧(450s)'])

  const critical = evaluateHubWidgetHealthV17([
    { id: 'api', label: '接口', errorCount: 2 },
    { id: 'sync', label: '同步', degraded: true },
  ])
  assert.equal(critical.errorCount, 2)
  assert.equal(critical.overallTone, 'critical')
  assert.deepEqual(critical.badges, ['接口:异常(2)', '同步:降级'])
})

test('hub-components-v17: orderHubQuickDockV17 sorts deterministically and splits overflow', () => {
  const result = orderHubQuickDockV17(
    [
      { id: 'about', label: '关于', priority: 10 },
      { id: 'disabled', label: '禁用', priority: 99, enabled: false },
      { id: 'love', label: '情侣空间', priority: 5, pinned: true },
      { id: 'blog', label: '博客', priority: 20 },
      { id: 'todos', label: '待办', priority: 20 },
    ],
    3,
  )

  assert.equal(result.totalEnabled, 4)
  assert.deepEqual(
    result.docked.map((a) => a.id),
    ['love', 'blog', 'todos'],
  )
  assert.deepEqual(
    result.overflow.map((a) => a.id),
    ['about'],
  )
})

test('hub-components-v17: diffHubSnapshotsV17 detects scalar and action changes', () => {
  const base = {
    columns: 2,
    density: 'comfortable',
    onlineCount: 1,
    pendingTotal: 2,
    visibleActionIds: ['blog', 'love'],
  }

  const same = diffHubSnapshotsV17(base, { ...base })
  assert.equal(same.changed, false)
  assert.deepEqual(same.changedFields, [])

  const next = {
    columns: 3,
    density: 'spacious',
    onlineCount: 2,
    pendingTotal: 2,
    visibleActionIds: ['blog', 'todos'],
  }
  const diff = diffHubSnapshotsV17(base, next)
  assert.equal(diff.changed, true)
  assert.deepEqual(diff.changedFields, ['columns', 'density', 'onlineCount', 'visibleActionIds'])
  assert.deepEqual(diff.addedActionIds, ['todos'])
  assert.deepEqual(diff.removedActionIds, ['love'])
})

test('hub-components-v17: buildHubComponentViewV17 integrates v16 view with v17 extensions', () => {
  const view = buildHubComponentViewV17(baseReport, undefined, { columns: 2 }, {
    viewportWidth: 1280,
    profiles: [
      { id: 'tangwz', online: true, pendingCount: 1 },
      { id: 'lixq', online: true, pendingCount: 0 },
    ],
    widgets: [{ id: 'weather', label: '天气', staleSeconds: 30 }],
    dockActions: [
      { id: 'blog', label: '博客', priority: 10 },
      { id: 'love', label: '情侣', pinned: true },
    ],
    previousSnapshot: {
      columns: 1,
      density: 'compact',
      onlineCount: 1,
      pendingTotal: 0,
      visibleActionIds: [],
    },
  })

  assert.equal(view.responsiveGrid.columns, 2)
  assert.equal(view.densityPreset.density, 'spacious')
  assert.equal(view.widgetHealth.overallTone, 'healthy')
  assert.equal(view.quickDock.docked[0].id, 'love')
  assert.equal(view.snapshot.columns, 2)
  assert.equal(view.snapshotDiff?.changed, true)
})
