import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import {
  DEFAULT_HUB_WIDGET_CARDS,
  moveHubWidgetCard,
  sanitizeFavoriteEntries,
  sanitizeHubWidgetCards,
  sortEntriesWithFavorites,
  toggleFavoriteEntry,
  toggleHubWidgetCard,
} from '../src/lib/hubWidgetsConfig.ts'

test('hub widgets config: sanitize, toggle visibility, and reorder', () => {
  const initial = sanitizeHubWidgetCards(null)
  assert.equal(initial.length, DEFAULT_HUB_WIDGET_CARDS.length)
  assert.ok(initial.every((c) => c.visible))

  const toggled = toggleHubWidgetCard(initial, 'data-cards')
  assert.equal(toggled.find((c) => c.id === 'data-cards')?.visible, false)

  const movedUp = moveHubWidgetCard(toggled, 'quick-links', 'up')
  assert.equal(movedUp[1].id, 'quick-links')
  assert.equal(movedUp[2].id, 'data-cards')

  const movedDown = moveHubWidgetCard(movedUp, 'widgets-bar', 'down')
  assert.equal(movedDown[0].id, 'quick-links')
  assert.equal(movedDown[1].id, 'widgets-bar')

  const sanitized = sanitizeHubWidgetCards([
    { id: 'command-bar', visible: false },
    { id: 'unknown-id', visible: true },
  ])
  assert.equal(sanitized.length, DEFAULT_HUB_WIDGET_CARDS.length)
  assert.equal(sanitized[0].id, 'command-bar')
  assert.equal(sanitized[0].visible, false)
})

test('hub favorite entries: sanitize, toggle, and prioritize sorting', () => {
  const cleaned = sanitizeFavoriteEntries(['/blog', '', '/blog', '/nest', 123])
  assert.deepEqual(cleaned, ['/blog', '/nest'])

  const added = toggleFavoriteEntry(cleaned, '/about')
  assert.deepEqual(added, ['/about', '/blog', '/nest'])

  const removed = toggleFavoriteEntry(added, '/blog')
  assert.deepEqual(removed, ['/about', '/nest'])

  const entries = [
    { label: 'Blog', to: '/blog' },
    { label: '小窝', to: '/nest' },
    { label: '关于', to: '/about' },
  ]
  const sorted = sortEntriesWithFavorites(entries, removed)
  assert.deepEqual(
    sorted.map((e) => e.to),
    ['/nest', '/about', '/blog'],
  )
})

test('HubView and HubCommandBar wire widget customization and favorites', () => {
  const hubSrc = readFileSync(new URL('../src/views/HubView.vue', import.meta.url), 'utf8')
  assert.match(hubSrc, /HUB_WIDGET_CARDS_STORAGE_KEY/)
  assert.match(hubSrc, /HUB_FAVORITE_ENTRIES_STORAGE_KEY/)
  assert.match(hubSrc, /toggleWidgetCardVisibility/)
  assert.match(hubSrc, /moveWidgetCardOrder/)
  assert.match(hubSrc, /toggleQuickLinkFavorite/)

  const cmdSrc = readFileSync(new URL('../src/components/HubCommandBar.vue', import.meta.url), 'utf8')
  assert.match(cmdSrc, /PINNED_STORAGE_KEY/)
})
