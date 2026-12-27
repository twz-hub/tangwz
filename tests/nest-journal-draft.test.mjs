import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as authStorage from '../src/lib/couple-auth-storage.ts'
import * as journalIndex from '../src/lib/nest-journal-index.ts'

const require = createRequire(import.meta.url)
const { descriptor } = parse(readFileSync(new URL('../src/components/NestJournal.vue', import.meta.url), 'utf8'))
const compiled = ts.transpileModule(compileScript(descriptor, { id: 'journal-draft-test' }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

const entry = { id: 1, book: 'diary', title: 'Test page', entry_date: '2026-12-27', mood: '', content: 'Cloud text', photos: [], version: 1 }
const entryKey = 'tangwz:nest-journal-draft:tangwz:diary:1'
const newKey = 'tangwz:nest-journal-draft:tangwz:diary:new'
const draft = (content, version = 1) => JSON.stringify({
  input: { book: entry.book, title: entry.title, entry_date: entry.entry_date, mood: '', content, photos: [] }, version,
})

class HttpError extends Error {
  constructor(status) { super('Test request failed'); this.status = status }
}

function fixture(api = {}, storage = new Map(), { full = false } = {}) {
  const module = { exports: {} }
  const mocks = {
    vue: { ...vue, onMounted() {}, onBeforeUnmount() {}, onUnmounted() {} },
    'vue-router': { onBeforeRouteLeave() {} },
    '@/composables/useNestReadingPreferences': { useNestReadingPreferences: () => vue.ref({}) },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null) },
    '@/nest/bookshelf-catalog': {},
    '@/lib/api': { coupleCheckAuth: async () => 'tangwz' },
    '@/lib/nest-journal': {
      listJournalEntries: async () => ({ entries: [entry], hasMore: false }),
      getJournalEntry: async () => entry,
      ...api,
    },
    '@/lib/nest-journal-index': journalIndex,
    '@/lib/couple-auth-storage': authStorage,
    '@/utils': {
      HttpError,
      safeStorage: {
        get: key => storage.get(key) ?? null,
        set: (key, value) => !full && (storage.set(key, value), true),
        remove: key => storage.delete(key),
      },
    },
  }
  vm.runInNewContext(compiled, {
    module, exports: module.exports,
    require: name => name in mocks ? mocks[name] : name.endsWith('.vue') ? {} : require(name),
    window: { innerHeight: 800 }, setTimeout() {}, clearTimeout() {}, AbortController,
  })
  return module.exports.default.setup({}, { expose() {}, emit() {} })
}

test('one journal tab can autosave, restore, edit and save without a spurious draft conflict', async () => {
  const storage = new Map()
  const journal = fixture({
    updateJournalEntry: async (_credential, _id, input, version) => ({ ...entry, ...input, version: version + 1 }),
  }, storage)
  await journal.login('test-token-journal')
  await journal.openEntry(entry)
  journal.edit()
  for (const content of ['First change', 'Second change']) {
    journal.form.value.content = content
    assert.equal(journal.persistDraft(), true)
    assert.equal(JSON.parse(storage.get(entryKey)).input.content, content)
  }
  journal.showContents()
  await journal.openEntry(entry)
  journal.restoreDraft()
  assert.equal(journal.form.value.content, 'Second change')
  journal.form.value.content = 'Final change'
  assert.equal(journal.persistDraft(), true)
  assert.equal(journal.storageWarning.value, '')
  await journal.save()
  assert.equal(journal.selected.value.content, 'Final change')
  assert.equal(journal.storageWarning.value, '')
  assert.equal(storage.has(entryKey), false)
})

test('reverting a saved local edit does not resurrect it on the next new page', async () => {
  const storage = new Map()
  const journal = fixture({}, storage)
  await journal.login('test-token-journal')
  journal.newPage()
  journal.form.value.content = 'Temporary text'
  assert.equal(journal.persistDraft(), true)
  assert.equal(JSON.parse(storage.get(newKey)).input.content, 'Temporary text')
  journal.form.value.content = ''
  journal.showContents()
  journal.newPage()
  assert.equal(journal.form.value.content, '')
  assert.equal(storage.has(newKey), false)
  assert.equal(journal.storageWarning.value, '')
})

test('a stale journal tab cannot auto-save over another tab’s draft', async () => {
  const storage = new Map()
  const first = fixture({}, storage)
  const second = fixture({}, storage)
  await first.login('test-token-journal')
  await second.login('test-token-journal')
  for (const journal of [first, second]) {
    await journal.openEntry(entry)
    journal.edit()
  }
  first.form.value.content = 'First editor in memory'
  second.form.value.content = 'Second editor on disk'
  assert.equal(second.persistDraft(), true)
  assert.equal(first.persistDraft(), false)
  assert.equal(JSON.parse(storage.get(entryKey)).input.content, 'Second editor on disk')
  assert.equal(first.form.value.content, 'First editor in memory')
  assert.match(first.storageWarning.value, /其他标签页/)
})

for (const action of ['save', 'remove']) {
  test(`journal ${action} acknowledgement cannot erase a newer draft written during the request`, async () => {
    const storage = new Map([[entryKey, draft('Old local draft')]])
    let acknowledge
    const response = new Promise(resolve => { acknowledge = resolve })
    const calls = []
    const journal = fixture({
      updateJournalEntry: async (_credential, id, input, version) => { calls.push([id, version, input.content]); return response },
      deleteJournalEntry: async (_credential, id, version) => { calls.push([id, version]); return response },
    }, storage)
    await journal.login('test-token-journal')
    await journal.openEntry(entry)
    if (action === 'save') journal.restoreDraft()
    const pending = journal[action]()
    assert.deepEqual(calls, [action === 'save' ? [1, 1, 'Old local draft'] : [1, 1]])
    const newer = draft('Newer draft from another tab')
    storage.set(entryKey, newer)
    acknowledge({ ...entry, version: 2, content: 'Old local draft' })
    await pending
    assert.equal(storage.get(entryKey), newer)
    assert.match(journal.notice.value, action === 'save' ? /已保存/ : /已移除/)
  })
}

test('restoring and discarding an old backup cannot erase active edits or an unseen draft', async () => {
  const storage = new Map([[entryKey, draft('Old local draft')]])
  const journal = fixture({}, storage)
  await journal.login('test-token-journal')
  await journal.openEntry(entry)
  journal.edit()
  journal.form.value.content = 'Active editor text'
  journal.restoreDraft()
  assert.equal(journal.form.value.content, 'Active editor text')
  assert.equal(journal.draftAvailable.value, true)
  const newer = draft('Newer draft from another tab')
  storage.set(entryKey, newer)
  journal.discardDraft()
  assert.equal(storage.get(entryKey), newer)
  assert.equal(journal.form.value.content, 'Active editor text')
})

test('saving the displayed page without restoring its backup does not discard the backup', async () => {
  const raw = draft('Local backup not shown in the editor')
  const storage = new Map([[entryKey, raw]])
  const journal = fixture({ updateJournalEntry: async () => ({ ...entry, version: 2 }) }, storage)
  await journal.login('test-token-journal')
  await journal.openEntry(entry)
  journal.edit()
  assert.equal(journal.form.value.content, 'Cloud text')
  await journal.save()
  assert.equal(storage.get(entryKey), raw)
  assert.equal(journal.draftAvailable.value, true)
})

test('a conflicted cloud write does not claim a local backup when storage is full', async () => {
  const journal = fixture({ updateJournalEntry: async () => { throw new HttpError(409) } }, new Map(), { full: true })
  await journal.login('test-token-journal')
  await journal.openEntry(entry)
  journal.edit()
  journal.form.value.content = 'Text with no local backup'
  await journal.save()
  assert.equal(journal.form.value.content, 'Text with no local backup')
  assert.match(journal.error.value, /未能暂存/)
  assert.doesNotMatch(journal.error.value, /已留在本机草稿/)
})

test('journal save reports a failed directory refresh separately from the acknowledged write', async () => {
  let reads = 0
  const journal = fixture({
    listJournalEntries: async () => {
      if (++reads === 1) return { entries: [entry], hasMore: false }
      throw new Error('Test directory failure')
    },
    updateJournalEntry: async (_credential, _id, input) => ({ ...entry, ...input, version: 2 }),
  })
  await journal.login('test-token-journal')
  await journal.openEntry(entry)
  journal.edit()
  journal.form.value.content = 'Acknowledged edit'
  await journal.save()
  assert.equal(reads, 2)
  assert.equal(journal.selected.value.version, 2)
  assert.equal(journal.selected.value.content, 'Acknowledged edit')
  assert.match(journal.notice.value, /已保存.*目录未能刷新/)
})

test('an unchanged backup is moved to the new slot after a cloud revision changes', async () => {
  const storage = new Map([[entryKey, draft('Old local draft')]])
  const journal = fixture({ getJournalEntry: async () => ({ ...entry, version: 2 }) }, storage)
  await journal.login('test-token-journal')
  await journal.openEntry(entry)
  journal.restoreDraft()
  assert.equal(journal.selected.value, null)
  assert.equal(journal.form.value.content, 'Old local draft')
  assert.equal(storage.has(entryKey), false)
  assert.equal(JSON.parse(storage.get(newKey)).input.content, 'Old local draft')
})
