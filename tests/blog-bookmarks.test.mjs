import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRenderer } from 'vue'
import { useBlogBookmarks } from '../src/composables/useBlogBookmarks.ts'

const renderer = createRenderer({
  createElement: type => ({ type, children: [], parent: null }),
  createText: text => ({ text, parent: null }),
  createComment: text => ({ comment: text, parent: null }),
  setText() {}, setElementText() {},
  parentNode: node => node.parent,
  nextSibling: () => null,
  insert(node, parent) { node.parent = parent; parent.children.push(node) },
  remove(node) { if (node.parent) node.parent.children = node.parent.children.filter(child => child !== node); node.parent = null },
  patchProp() {},
})
const rootNode = () => ({ type: 'root', children: [], parent: null })
async function createView() {
  let state
  const root = rootNode()
  const app = renderer.createApp({ setup() { state = useBlogBookmarks(); return () => null } })
  app.mount(root)
  await Promise.resolve()
  app.unmount()
  return state
}

async function fixture(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const listeners = []
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    addEventListener(_type, handler) { listeners.push(handler) },
    removeEventListener(_type, handler) {
      const index = listeners.indexOf(handler)
      if (index >= 0) listeners.splice(index, 1)
    },
  } })
  const store = { stored: null, readDenied: false, writeDenied: false, writes: [] }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem() { if (store.readDenied) throw new Error('unavailable'); return store.stored },
    setItem(_key, value) {
      store.writes.push(value)
      if (store.writeDenied) throw new Error('unavailable')
      store.stored = value
    },
  } })
  const state = await createView()
  t.after(() => {
    // Flush this singleton's pending choices through its public API, then load a
    // confirmed absent key so no tab-local state leaks into the following test.
    store.readDenied = store.writeDenied = false
    store.stored = null
    state.refresh()
    store.stored = null
    state.refresh()
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow)
    else delete globalThis.window
    assert.equal(listeners.length, 0, 'each mounted bookmark view removes its storage listener')
  })
  assert.deepEqual([...state.savedSlugs.value], [])
  return { state, store }
}

test('damaged bookmarks recover and unavailable storage keeps toggles working between views', async t => {
  const { state: list, store } = await fixture(t)
  store.stored = '{invalid json'
  list.refresh()
  assert.deepEqual([...list.savedSlugs.value], [])
  assert.equal(list.readUnavailable.value, true, 'malformed JSON cannot confirm an empty library')
  list.toggleBookmark('first')
  assert.equal(store.stored, '{invalid json', 'pending choices never overwrite damaged storage')
  assert.equal(store.writes.length, 0)
  store.stored = '[]'
  list.refresh()
  assert.equal(list.readUnavailable.value, false)
  assert.deepEqual(JSON.parse(store.stored), ['first'], 'valid recovery persists the pending choice')

  store.writeDenied = true
  list.toggleBookmark('second')
  assert.equal(list.sessionOnly.value, true)
  assert.equal(list.readUnavailable.value, false, 'a quota error is not a read error')
  const reader = await createView()
  assert.deepEqual([...reader.savedSlugs.value], ['first', 'second'])
  reader.toggleBookmark('first')
  assert.deepEqual([...list.savedSlugs.value], ['second'])
  assert.deepEqual(JSON.parse(store.stored), ['first'])

  // Another tab adds one bookmark before this tab can persist its local choices.
  store.stored = JSON.stringify(['first', 'other-tab'])
  store.writeDenied = false
  reader.toggleBookmark('third')
  assert.deepEqual(JSON.parse(store.stored).sort(), ['other-tab', 'second', 'third'])
  assert.equal(list.sessionOnly.value, false)

  // A working setItem does not make an unreadable base safe to overwrite.
  store.readDenied = true
  const before = store.writes.length
  reader.removeBookmarks(['second', 'third'])
  assert.equal(store.writes.length, before)
  assert.deepEqual([...list.savedSlugs.value], ['other-tab'])
  store.stored = JSON.stringify(['other-tab', 'second', 'third', 'another-tab'])
  store.readDenied = false
  const returned = await createView()
  assert.deepEqual([...returned.savedSlugs.value].sort(), ['another-tab', 'other-tab'])
  assert.deepEqual(JSON.parse(store.stored).sort(), ['another-tab', 'other-tab'])
  assert.equal(returned.sessionOnly.value, false)
  assert.equal(returned.readUnavailable.value, false)
})

test('saved-only recovery distinguishes an empty snapshot from unreadable storage and preserves pending choices', async t => {
  const { state, store } = await fixture(t)
  store.readDenied = true
  state.refresh()
  assert.equal(state.readUnavailable.value, true, 'a denied read is not a confirmed empty list')
  assert.deepEqual([...state.savedSlugs.value], [])
  state.toggleBookmark('first')
  assert.equal(state.readUnavailable.value, true)
  assert.equal(state.sessionOnly.value, true)
  assert.equal(store.writes.length, 0)

  store.readDenied = false
  store.stored = JSON.stringify(['remote-tab'])
  state.refresh()
  assert.equal(state.readUnavailable.value, false)
  assert.equal(state.sessionOnly.value, false)
  assert.deepEqual([...state.savedSlugs.value].sort(), ['first', 'remote-tab'])
  assert.deepEqual(JSON.parse(store.stored).sort(), ['first', 'remote-tab'])

  store.stored = '{malformed'
  state.refresh()
  assert.equal(state.readUnavailable.value, true)
  assert.deepEqual([...state.savedSlugs.value].sort(), ['first', 'remote-tab'], 'retain known page state without claiming it is current')
  assert.equal(store.writes.length, 1)
  for (const empty of ['[]', null]) {
    store.stored = empty
    state.refresh()
    assert.equal(state.readUnavailable.value, false)
    assert.equal(state.sessionOnly.value, false)
    assert.deepEqual([...state.savedSlugs.value], [], 'both absent and explicit empty snapshots are confirmed empty')
    assert.equal(store.writes.length, 1, 'a read-only recovery with no pending choices never writes')
  }
})

test('wrong-shaped and partly malformed snapshots cannot silently discard bookmarks or pending removals', async t => {
  const { state, store } = await fixture(t)
  for (const raw of ['{broken', 'null', '{}', 'true', '4', '"first"', '["first",null]', '["first",4]', '["first",""]']) {
    store.stored = '["first","kept"]'
    state.refresh()
    store.stored = raw
    const before = store.writes.length
    state.refresh()
    assert.equal(state.readUnavailable.value, true, raw)
    assert.deepEqual([...state.savedSlugs.value], ['first', 'kept'])
    state.removeBookmarks(['first'])
    state.toggleBookmark('local')
    assert.deepEqual([...state.savedSlugs.value], ['kept', 'local'])
    assert.equal(store.stored, raw)
    assert.equal(store.writes.length, before)
    store.stored = '["first","remote"]'
    state.refresh()
    assert.deepEqual([...state.savedSlugs.value], ['remote', 'local'])
    assert.deepEqual(JSON.parse(store.stored), ['remote', 'local'])
    assert.equal(state.readUnavailable.value, false)
    assert.equal(state.sessionOnly.value, false)
  }
})

test('storage recovery preserves other tabs additions and removals while applying local choices', async t => {
  const { state, store } = await fixture(t)
  store.stored = JSON.stringify(['kept', 'removed-remotely'])
  state.refresh()
  store.writeDenied = true
  state.toggleBookmark('local-add')
  store.stored = JSON.stringify(['kept', 'remote-add'])
  state.toggleBookmark('local-other')
  assert.deepEqual([...state.savedSlugs.value].sort(), ['kept', 'local-add', 'local-other', 'remote-add'])
  assert.equal(state.sessionOnly.value, true)

  store.stored = JSON.stringify(['kept', 'remote-add', 'remote-late'])
  store.writeDenied = false
  state.removeBookmarks(['kept'])
  assert.deepEqual(JSON.parse(store.stored).sort(), ['local-add', 'local-other', 'remote-add', 'remote-late'])
  assert.deepEqual([...state.savedSlugs.value].sort(), JSON.parse(store.stored).sort())
  assert.equal(state.sessionOnly.value, false)
})
