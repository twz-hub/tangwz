import test from 'node:test'
import assert from 'node:assert/strict'
import {
  allocateHubGridSlotsV18,
  buildHubComponentViewV18,
  resolveHubSurfaceTokensV18,
  summarizeHubAlertsV18,
} from '../src/lib/hub-components-v18.ts'

const baseReport = {
  cards: [],
  totalMetrics: 0,
  generatedAt: '2026-12-13T00:00:00Z',
}

test('hub-components-v18: resolveHubSurfaceTokensV18 adapts blur, border, and sheen', () => {
  const compact = resolveHubSurfaceTokensV18('compact')
  assert.equal(compact.backdropBlurPx, 20)
  assert.equal(compact.borderOpacity, 0.08)
  assert.equal(compact.sheenEnabled, true)
  assert.equal(compact.elevationLevel, 1)

  const spacious = resolveHubSurfaceTokensV18('spacious')
  assert.equal(spacious.backdropBlurPx, 32)
  assert.equal(spacious.elevationLevel, 3)

  const reduced = resolveHubSurfaceTokensV18('comfortable', { reducedMotion: true })
  assert.equal(reduced.sheenEnabled, false)
  assert.equal(reduced.reducedMotion, true)

  const highContrast = resolveHubSurfaceTokensV18('comfortable', { highContrast: true })
  assert.equal(highContrast.backdropBlurPx, 20)
  assert.equal(highContrast.borderOpacity, 0.25)
  assert.equal(highContrast.sheenEnabled, false)
  assert.equal(highContrast.highContrast, true)
})

test('hub-components-v18: summarizeHubAlertsV18 filters acknowledged and sorts by severity', () => {
  const empty = summarizeHubAlertsV18([])
  assert.equal(empty.total, 0)
  assert.equal(empty.unacknowledgedCount, 0)
  assert.equal(empty.bannerTone, 'none')

  const digest = summarizeHubAlertsV18([
    { id: 'info-1', title: '系统更新', severity: 'info' },
    { id: 'ack-crit', title: '已确认', severity: 'critical', acknowledged: true },
    { id: 'warn-1', title: '缓存陈旧', severity: 'warning' },
    { id: 'crit-1', title: '接口异常', severity: 'critical' },
  ])

  assert.equal(digest.total, 4)
  assert.equal(digest.unacknowledgedCount, 3)
  assert.equal(digest.criticalCount, 1)
  assert.equal(digest.warningCount, 1)
  assert.equal(digest.infoCount, 1)
  assert.equal(digest.bannerTone, 'critical')
  assert.deepEqual(
    digest.activeAlerts.map((a) => a.id),
    ['crit-1', 'warn-1', 'info-1'],
  )
})

test('hub-components-v18: allocateHubGridSlotsV18 packs visible slots deterministically', () => {
  const empty = allocateHubGridSlotsV18([], 2)
  assert.equal(empty.totalRows, 0)
  assert.deepEqual(empty.placements, [])

  const allocation = allocateHubGridSlotsV18(
    [
      { id: 'hidden', visible: false, priority: 100 },
      { id: 'hero', span: 2, priority: 50 },
      { id: 'weather', span: 1, priority: 20 },
      { id: 'devices', span: 2, priority: 10 },
      { id: 'todos', span: 1, priority: 5 },
    ],
    2,
  )

  assert.equal(allocation.columns, 2)
  assert.equal(allocation.totalRows, 4)
  assert.deepEqual(allocation.placements, [
    { id: 'hero', row: 1, colStart: 1, colSpan: 2 },
    { id: 'weather', row: 2, colStart: 1, colSpan: 1 },
    { id: 'devices', row: 3, colStart: 1, colSpan: 2 },
    { id: 'todos', row: 4, colStart: 1, colSpan: 1 },
  ])
})

test('hub-components-v18: buildHubComponentViewV18 integrates v17 view with v18 extensions', () => {
  const view = buildHubComponentViewV18(baseReport, undefined, { columns: 2 }, {
    viewportWidth: 1280,
    reducedMotion: true,
    profiles: [
      { id: 'tangwz', online: true, pendingCount: 1 },
      { id: 'lixq', online: true, pendingCount: 0 },
    ],
    alerts: [{ id: 'a1', title: '同步延迟', severity: 'warning' }],
    gridSlots: [
      { id: 'hero', span: 2, priority: 10 },
      { id: 'devices', span: 1, priority: 5 },
    ],
  })

  assert.equal(view.responsiveGrid.columns, 2)
  assert.equal(view.densityPreset.density, 'spacious')
  assert.equal(view.surfaceTokens.sheenEnabled, false)
  assert.equal(view.surfaceTokens.elevationLevel, 3)
  assert.equal(view.alertDigest.bannerTone, 'warning')
  assert.equal(view.slotAllocation.totalRows, 2)
  assert.equal(view.slotAllocation.placements[0].id, 'hero')
})
