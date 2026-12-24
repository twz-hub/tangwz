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

function fixture(fetchGuestbook = async () => []) {
  const module = { exports: {} }
  const deleted = []
  const first = Promise.withResolvers()
  let mount = () => {}, unmount = () => {}
  const storage = new Map([['tangwz:admin-token', 'old-token']])
  const remove = async (token, id) => {
    deleted.push([token, id])
    await first.promise
  }
  const imports = {
    vue: { ...vue, onMounted: callback => { mount = callback }, onBeforeUnmount: callback => { unmount = callback } },
    '@/lib/api': { adminDeleteGuestbook: remove, fetchGuestbook },
    '@/lib/guestbook-moderation': moderation,
    '@/utils': { safeStorage: { get: key => storage.get(key), set: (key, value) => storage.set(key, value) } },
  }
  vm.runInNewContext(script, { module, exports: module.exports, require: id => imports[id] })
  const props = { messages: [], moderationMap: {}, deleteMessage: id => remove('active-session', id) }
  const state = module.exports.default.setup(props, { emit() {}, expose() {} })
  return { state, first, deleted, storage, mount, unmount }
}

test('leaving moderation during a batch stops the remaining deletes and never reuses the old token', async () => {
  const { state, first, deleted, unmount } = fixture()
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
