import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as moderation from '../src/lib/guestbook-moderation.ts'

const source = readFileSync(new URL('../src/components/guestbook/GuestbookModerationPanel.vue', import.meta.url), 'utf8')
const script = ts.transpileModule(compileScript(parse(source).descriptor, { id: 'moderation' }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

const messages = async () => [
  { id: 1, nickname: '甲', content: '第一条', created_at: 1 },
  { id: 2, nickname: '乙', content: '第二条', created_at: 2 },
]

function fixture(fetchGuestbook = messages, storage = new Map([['tangwz:admin-token', 'old-token']])) {
  const module = { exports: {} }
  const deleted = []
  const first = Promise.withResolvers()
  let mount = () => {}, unmount = () => {}
  const safeStorage = {
    get: key => storage.get(key) ?? null,
    set(key, value) { storage.set(key, value); return true },
  }
  const remove = async (token, id) => {
    deleted.push([token, id])
    await first.promise
  }
  const imports = {
    vue: { ...vue, onMounted: callback => { mount = callback }, onBeforeUnmount: callback => { unmount = callback } },
    '@/lib/api': { adminDeleteGuestbook: remove, fetchGuestbook },
    '@/lib/guestbook-moderation': moderation,
    '@/utils': { safeStorage },
  }
  vm.runInNewContext(script, { module, exports: module.exports, require: id => imports[id] })
  const props = { messages: [], moderationMap: {}, deleteMessage: id => remove('active-session', id) }
  const state = module.exports.default.setup(props, { emit() {}, expose() {} })
  return { state, first, deleted, storage, safeStorage, mount, unmount }
}

test('leaving moderation during a batch stops the remaining deletes and never reuses the old token', async () => {
  const { state, first, deleted, mount, unmount } = fixture()
  await mount()
  state.toggleSelect(1)
  state.toggleSelect(2)
  const pending = state.deleteBatchFromCloud()
  unmount()
  first.resolve()
  await pending
  assert.deepEqual(deleted, [['active-session', 1]])
  await state.deleteSingleFromCloud(3)
  assert.deepEqual(deleted, [['active-session', 1]])
})

test('moderation persists local labels, ignores late lists and removes only confirmed deletions', async () => {
  const stale = Promise.withResolvers()
  const fresh = [{ id: 2 }, { id: 3 }]
  let reads = 0
  const { state, first, deleted, storage, mount } = fixture(async () => ++reads === 1 ? stale.promise : fresh)
  mount()
  await state.loadMessages()
  stale.resolve([{ id: 1 }])
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(Array.from(state.messages.value, item => item.id), [2, 3])
  state.setSingleStatus(2, 'hidden')
  assert.deepEqual(JSON.parse(storage.get(moderation.MODERATION_STATE_STORAGE_KEY)), { 2: 'hidden' })
  const pending = state.deleteSingleFromCloud(2)
  assert.equal(state.messages.value.length, 2)
  first.resolve()
  await pending
  assert.deepEqual(deleted, [['active-session', 2]])
  assert.deepEqual(Array.from(state.messages.value, item => item.id), [3])
  assert.equal(storage.get('tangwz:admin-token'), 'old-token')
})

test('search and moderation filters discard hidden selections before batch actions', async () => {
  const { state, first, deleted, storage, mount } = fixture()
  await mount()
  first.resolve()
  state.toggleSelect(1)
  state.searchQuery.value = '乙'
  await state.deleteBatchFromCloud()
  assert.deepEqual(deleted, [])
  assert.equal(state.selectedIds.value.length, 0)

  state.searchQuery.value = ''
  state.setSingleStatus(1, 'pending')
  state.toggleSelectAllVisible()
  state.filterTab.value = 'approved'
  state.applyBatchStatus('hidden')
  assert.deepEqual(JSON.parse(storage.get(moderation.MODERATION_STATE_STORAGE_KEY)), { 1: 'pending', 2: 'hidden' })
  assert.match(state.statusMessage.value, /1 条/)

  state.filterTab.value = 'pending'
  state.toggleSelect(1)
  state.setSingleStatus(1, 'approved')
  state.filterTab.value = 'all'
  state.toggleSelect(2)
  await state.deleteBatchFromCloud()
  assert.deepEqual(deleted, [['active-session', 2]])
})

test('single and batch moderation merge only changed labels into the latest local state', async () => {
  const firstTab = fixture()
  const secondTab = fixture(messages, firstTab.storage)
  await Promise.all([firstTab.mount(), secondTab.mount()])
  const labels = () => JSON.parse(firstTab.storage.get(moderation.MODERATION_STATE_STORAGE_KEY))
  firstTab.state.setSingleStatus(1, 'hidden')
  secondTab.state.setSingleStatus(2, 'pending')
  assert.deepEqual(labels(), { 1: 'hidden', 2: 'pending' })
  firstTab.state.toggleSelect(1)
  firstTab.state.applyBatchStatus('approved')
  assert.deepEqual(labels(), { 1: 'approved', 2: 'pending' })
  assert.equal(firstTab.state.summary.value.pending, 1)
})

test('failed local moderation writes report errors and keep the current state and selection for retry', async () => {
  const { state, safeStorage, storage, mount } = fixture()
  await mount()
  state.setSingleStatus(1, 'pending')
  const save = safeStorage.set
  safeStorage.set = () => false
  state.setSingleStatus(1, 'hidden')
  assert.equal(state.summary.value.pending, 1)
  assert.equal(state.statusMessage.value, '')
  assert.match(state.errorMessage.value, /未保存/)
  state.toggleSelectAllVisible()
  state.applyBatchStatus('approved')
  assert.equal(state.allVisibleSelected.value, true)
  assert.equal(state.summary.value.pending, 1)
  assert.equal(state.statusMessage.value, '')
  assert.match(state.errorMessage.value, /未保存/)
  state.toggleHideFlagged()
  assert.equal(state.hideFlaggedOnWall.value, true)
  assert.match(state.errorMessage.value, /未保存/)
  safeStorage.set = save
  state.toggleHideFlagged()
  assert.equal(storage.get(moderation.MODERATION_HIDE_WALL_STORAGE_KEY), '0')
  assert.equal(state.errorMessage.value, '')
  state.applyBatchStatus('approved')
  assert.equal(state.selectedIds.value.length, 0)
  assert.equal(state.summary.value.approved, 2)
})
