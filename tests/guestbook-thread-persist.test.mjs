import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const EXPANDED_THREADS_KEY = 'tangwz:guestbook-expanded-threads'

function createMemoryStorage() {
  const store = new Map()
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null
    },
    setItem(key, value) {
      store.set(key, String(value))
    },
    removeItem(key) {
      store.delete(key)
    },
  }
}

function loadExpandedThreadIds(storage) {
  try {
    const raw = storage.getItem(EXPANDED_THREADS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'number') : []
  } catch {
    return []
  }
}

function saveExpandedThreadIds(storage, ids) {
  storage.setItem(EXPANDED_THREADS_KEY, JSON.stringify(Array.from(ids)))
}

function toggleThreadExpanded(storage, currentSet, threadId) {
  const next = new Set(currentSet)
  if (next.has(threadId)) next.delete(threadId)
  else next.add(threadId)
  saveExpandedThreadIds(storage, next)
  return next
}

function toggleAllThreadsExpanded(storage, currentSet, threadedRootIds) {
  const allExpanded = threadedRootIds.length > 0 && threadedRootIds.every((id) => currentSet.has(id))
  const next = new Set(currentSet)
  if (allExpanded) {
    for (const id of threadedRootIds) next.delete(id)
  } else {
    for (const id of threadedRootIds) next.add(id)
  }
  saveExpandedThreadIds(storage, next)
  return next
}

test('GuestbookView and GuestbookThreadNode wire thread expand persistence', () => {
  const viewSrc = readFileSync('src/views/GuestbookView.vue', 'utf8')
  const nodeSrc = readFileSync('src/components/guestbook/GuestbookThreadNode.vue', 'utf8')
  assert.match(viewSrc, /tangwz:guestbook-expanded-threads/)
  const optionsSrc = readFileSync('src/components/guestbook/GuestbookReaderOptions.vue', 'utf8')
  assert.match(viewSrc, /:all-expanded="allThreadsExpanded"/)
  assert.match(viewSrc, /@toggle-expand="toggleAllThreadsExpanded"/)
  assert.match(optionsSrc, /一键展开全部回复/)
  assert.match(optionsSrc, /一键折叠全部回复/)
  assert.match(nodeSrc, /'toggle-expand': \[expanded: boolean\]/)
  assert.match(viewSrc, /@toggle-expand="toggleThreadExpanded\(message\.id, \$event\)"/)
  assert.match(nodeSrc, /收起楼中楼/)
  assert.match(nodeSrc, /展开楼中楼/)
  assert.match(nodeSrc, /if \(!isThreadExpanded\.value\) emit\('toggle-expand', true\)/)
  assert.doesNotMatch(nodeSrc, /lastReadAt\.value, props\.expanded\]/)
})

test('individual thread expand/collapse persists immediately', () => {
  const storage = createMemoryStorage()
  let set = new Set(loadExpandedThreadIds(storage))
  assert.equal(set.size, 0)

  set = toggleThreadExpanded(storage, set, 101)
  assert.deepEqual(loadExpandedThreadIds(storage), [101])

  set = toggleThreadExpanded(storage, set, 202)
  assert.deepEqual(loadExpandedThreadIds(storage), [101, 202])

  set = toggleThreadExpanded(storage, set, 101)
  assert.deepEqual(loadExpandedThreadIds(storage), [202])
})

test('bulk expand/collapse toggles all threaded roots and persists', () => {
  const storage = createMemoryStorage()
  const roots = [10, 20, 30]
  let set = new Set([10])

  set = toggleAllThreadsExpanded(storage, set, roots)
  assert.deepEqual(loadExpandedThreadIds(storage), [10, 20, 30])

  set = toggleAllThreadsExpanded(storage, set, roots)
  assert.deepEqual(loadExpandedThreadIds(storage), [])
})
