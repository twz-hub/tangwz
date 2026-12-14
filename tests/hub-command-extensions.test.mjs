import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const hubSrc = readFileSync('src/components/HubCommandBar.vue', 'utf8')

test('HubCommandBar defines new quick actions for Travel, Yearbook, Couple, Todos, Guestbook, and Copy Hub Status', () => {
  assert.match(hubSrc, /cmd-nav-travel[\s\S]*?\/trips/)
  assert.match(hubSrc, /cmd-nav-yearbook[\s\S]*?\/memories/)
  assert.match(hubSrc, /cmd-nav-couple[\s\S]*?\/love/)
  assert.match(hubSrc, /cmd-nav-todos[\s\S]*?\/todos/)
  assert.match(hubSrc, /cmd-nav-guestbook[\s\S]*?\/tangwz#guestbook/)
  assert.match(hubSrc, /cmd-copy-hub-status[\s\S]*?copy-hub-status/)
})

test('HubCommandBar persists recent visited commands in localStorage', () => {
  assert.match(hubSrc, /RECENT_COMMANDS_STORAGE_KEY = 'tangwz:hub-recent-commands'/)
  assert.match(hubSrc, /function recordRecentCommand\(id: string/)
  assert.match(hubSrc, /safeStorage\.set\(RECENT_COMMANDS_STORAGE_KEY, JSON\.stringify\(next\)\)/)
  assert.match(hubSrc, /recordRecentCommand\(entry\.id, entry\.title\)/)
})

test('HubCommandBar persists favorite/pinned commands in localStorage with star/pin toggle', () => {
  assert.match(hubSrc, /PINNED_COMMANDS_STORAGE_KEY = 'tangwz:hub-pinned-commands'/)
  assert.match(hubSrc, /function toggleCommandPin\(id: string\)/)
  assert.match(hubSrc, /safeStorage\.set\(PINNED_COMMANDS_STORAGE_KEY, JSON\.stringify\(next\)\)/)
  assert.match(hubSrc, /isCommandPinned\(navItem\.entry\.id\)/)
  assert.match(hubSrc, /@click\.stop="toggleCommandPin\(navItem\.entry\.id\)"/)
})
