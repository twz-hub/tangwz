import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildHubDataSummary,
} from '../src/lib/hubDataCards.ts'
import {
  applyHubCardDensityAndPinOrder,
  computeHubQuickActionBadges,
  evaluateHubFreshness,
  formatAccessibleCardSummary,
} from '../src/lib/hub-components-v6.ts'

test('Hub Components v6: applyHubCardDensityAndPinOrder handles pin-to-top, category filter, and density', () => {
  const report = buildHubDataSummary({
    nowMs: Date.UTC(2026, 11, 13, 12, 0, 0),
  })

  const res = applyHubCardDensityAndPinOrder(report.cards, {
    category: 'all',
    density: 'compact',
    pinnedIds: ['devices', 'days'],
    customOrder: ['posts', 'guestbook', 'couple', 'habits', 'days', 'devices'],
  })

  assert.equal(res.density, 'compact')
  assert.equal(res.gridClass, 'is-compact')
  assert.equal(res.pinnedCount, 2)
  assert.deepEqual(
    res.cards.map((c) => c.id),
    ['devices', 'days', 'posts', 'guestbook', 'couple', 'habits'],
  )

  const filtered = applyHubCardDensityAndPinOrder(report.cards, {
    category: 'love',
    density: 'cozy',
    pinnedIds: ['couple'],
  })
  assert.equal(filtered.gridClass, 'is-cozy')
  assert.deepEqual(
    filtered.cards.map((c) => c.id),
    ['couple', 'days'],
  )

  const empty = applyHubCardDensityAndPinOrder([], { pinnedIds: ['days'] })
  assert.equal(empty.cards.length, 0)
  assert.equal(empty.pinnedCount, 0)
})

test('Hub Components v6: evaluateHubFreshness classifies fresh, aging, stale, and empty states', () => {
  const nowMs = Date.UTC(2026, 11, 13, 12, 0, 0)

  const fresh = evaluateHubFreshness(
    {
      nowMs,
      posts: [{ slug: 'p1', title: 'New', author: 'tangwz', created_at: nowMs - 2 * 86_400_000 }],
      guestbook: [{ id: 1, nickname: 'A', content: 'hi', created_at: nowMs - 3600_000 }],
      devices: [{ id: 'pc', name: 'PC', online: true, author: 'tangwz' }],
    },
    nowMs,
  )
  assert.equal(fresh.status, 'fresh')
  assert.equal(fresh.staleCount, 0)
  assert.equal(fresh.label, '数据新鲜')

  const mixed = evaluateHubFreshness(
    {
      nowMs,
      posts: [{ slug: 'p1', title: 'Aging', author: 'tangwz', created_at: nowMs - 15 * 86_400_000 }],
      guestbook: [{ id: 1, nickname: 'A', content: 'old', created_at: nowMs - 45 * 86_400_000 }],
      devices: [{ id: 'pc', name: 'PC', online: false, author: 'tangwz' }],
    },
    nowMs,
  )
  assert.equal(mixed.posts, 'aging')
  assert.equal(mixed.guestbook, 'stale')
  assert.equal(mixed.devices, 'stale')
  assert.equal(mixed.status, 'stale')
  assert.equal(mixed.staleCount, 2)
  assert.equal(mixed.label, '2 项较陈旧')

  const empty = evaluateHubFreshness({}, nowMs)
  assert.equal(empty.posts, 'empty')
  assert.equal(empty.guestbook, 'empty')
  assert.equal(empty.devices, 'empty')
  assert.equal(empty.status, 'fresh')
})

test('Hub Components v6: computeHubQuickActionBadges and formatAccessibleCardSummary', () => {
  const nowMs = Date.UTC(2026, 11, 13, 12, 0, 0)
  const report = buildHubDataSummary({
    nowMs,
    wishes: [
      { id: 1, done: true },
      { id: 2, done: false },
      { id: 3, done: false },
    ],
    devices: [
      { id: 'd1', name: 'PC', online: false, author: 'tangwz' },
      { id: 'd2', name: 'Phone', online: true, author: 'lixq' },
    ],
    guestbook: [{ id: 1, nickname: 'A', content: 'hi', created_at: nowMs - 3600_000 }],
  })

  const badges = computeHubQuickActionBadges(report)
  assert.equal(badges.pendingWishes, 2)
  assert.equal(badges.offlineDevices, 1)
  assert.equal(badges.recentGuestbook7d, 1)
  assert.equal(badges.totalActionable, 3)
  assert.equal(badges.byCardId.couple, 2)
  assert.equal(badges.byCardId.devices, 1)
  assert.equal(badges.byCardId.guestbook, 1)

  const coupleCard = report.cards.find((c) => c.id === 'couple')
  assert.ok(coupleCard)
  const aria = formatAccessibleCardSummary(coupleCard, {
    isPinned: true,
    actionCount: badges.byCardId.couple,
    freshnessLabel: '数据新鲜',
  })
  assert.match(aria, /心愿达成：1\/3/)
  assert.match(aria, /已置顶/)
  assert.match(aria, /有 2 项待处理/)
  assert.match(aria, /数据新鲜/)

  const minimalAria = formatAccessibleCardSummary({
    label: '相伴时光',
    value: '100 天',
    subtext: '',
  })
  assert.equal(minimalAria, '相伴时光：100 天')
})
