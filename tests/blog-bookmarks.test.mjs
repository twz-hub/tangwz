import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { useBlogBookmarks } from '../src/composables/useBlogBookmarks.ts'

async function createView() {
  let state
  await renderToString(createSSRApp({ setup() { state = useBlogBookmarks(); return () => null } }))
  return state
}

test('damaged bookmarks recover and unavailable storage keeps toggles working between views', async t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
  let stored = '{invalid json'
  let readDenied = false, writeDenied = false, writes = 0
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem() { if (readDenied) throw new Error('unavailable'); return stored },
    setItem(_key, value) { writes++; if (writeDenied) throw new Error('unavailable'); stored = value },
  } })

  const list = await createView()
  assert.deepEqual([...list.savedSlugs.value], [])
  list.toggleBookmark('first')
  assert.deepEqual(JSON.parse(stored), ['first'])
  writeDenied = true
  list.toggleBookmark('second')
  assert.equal(list.sessionOnly.value, true)
  const reader = await createView()
  assert.deepEqual([...reader.savedSlugs.value], ['first', 'second'])
  reader.toggleBookmark('first')
  assert.deepEqual([...list.savedSlugs.value], ['second'])
  assert.deepEqual(JSON.parse(stored), ['first'])

  // Another tab adds one bookmark before this tab has a chance to persist its local changes.
  stored = JSON.stringify(['first', 'other-tab'])
  writeDenied = false
  reader.toggleBookmark('third')
  assert.deepEqual(JSON.parse(stored).sort(), ['other-tab', 'second', 'third'])
  assert.equal(list.sessionOnly.value, false)

  // A working setItem does not make an unreadable base safe to overwrite.
  readDenied = true
  const before = writes
  reader.removeBookmarks(['second', 'third'])
  assert.equal(writes, before)
  assert.deepEqual([...list.savedSlugs.value], ['other-tab'])
  stored = JSON.stringify(['other-tab', 'second', 'third', 'another-tab'])
  readDenied = false
  const returned = await createView()
  assert.deepEqual([...returned.savedSlugs.value].sort(), ['another-tab', 'other-tab'])
  assert.deepEqual(JSON.parse(stored).sort(), ['another-tab', 'other-tab'])
  assert.equal(returned.sessionOnly.value, false)
})

test('storage recovery preserves other tabs additions and removals while applying local choices', async t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
  let stored = JSON.stringify(['kept', 'removed-remotely'])
  let writeDenied = true
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem() { return stored },
    setItem(_key, value) { if (writeDenied) throw new Error('unavailable'); stored = value },
  } })

  const state = await createView()
  state.toggleBookmark('local-add')
  stored = JSON.stringify(['kept', 'remote-add'])
  state.toggleBookmark('local-other')
  assert.deepEqual([...state.savedSlugs.value].sort(), ['kept', 'local-add', 'local-other', 'remote-add'])
  assert.equal(state.sessionOnly.value, true)

  stored = JSON.stringify(['kept', 'remote-add', 'remote-late'])
  writeDenied = false
  state.removeBookmarks(['kept'])
  assert.deepEqual(JSON.parse(stored).sort(), ['local-add', 'local-other', 'remote-add', 'remote-late'])
  assert.deepEqual([...state.savedSlugs.value].sort(), JSON.parse(stored).sort())
  assert.equal(state.sessionOnly.value, false)
})
