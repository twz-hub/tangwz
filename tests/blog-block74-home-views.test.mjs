import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

const source = readFileSync(new URL('../src/lib/home-activity-wall.ts', import.meta.url), 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const module = { exports: {} }
vm.runInNewContext(code, { module, exports: module.exports, TextEncoder, TextDecoder, btoa, atob })
const { activityViewConflicts, decodeActivityViews, encodeActivityViews, planActivityViewImport } = module.exports
const view = (id, name, patch = {}) => ({ id, name, kind: 'all', author: 'all', order: 'newest', month: 'all', day: 'all', query: '', ...patch })

test('view transfer is profile-bound, allowlisted, bounded, and collision actions are explicit', () => {
  const local = [view('local-default', 'Winter', { query: 'keep', isDefault: true })]
  const incoming = [view('same-id', 'Winter', { kind: 'posts', query: 'new', isDefault: true, payload: 'discard' }), view('new', 'Fresh')]
  const raw = encodeActivityViews('tangwz', incoming)
  assert.equal(raw.includes('payload'), false)
  assert.equal(Object.hasOwn(JSON.parse(raw).views[0], 'isDefault'), true)
  assert.throws(() => decodeActivityViews(raw, 'lixq'))
  assert.throws(() => decodeActivityViews('x'.repeat(16_001), 'tangwz'))
  assert.throws(() => decodeActivityViews(JSON.stringify({ ...JSON.parse(raw), version: 2 }), 'tangwz'))
  assert.throws(() => decodeActivityViews(JSON.stringify({ ...JSON.parse(raw), views: [view('id\ud800', '\udc00name')] }), 'tangwz'),
    'each field must be well formed independently')
  const splitTarget = [view('local-default', 'Winter'), view('same-id', 'Summer')]
  assert.notEqual(planActivityViewImport(splitTarget, incoming, { 'same-id': 'replace' }).error, '',
    'an ID and name pointing at different local views do not identify a unique replacement')
  assert.equal(activityViewConflicts(local, incoming[0]).length, 1)

  const untouched = planActivityViewImport(local, incoming, {})
  assert.equal(untouched.added + untouched.replaced, 0)
  assert.equal(untouched.views.length, 1)
  const copied = planActivityViewImport(local, [incoming[0]], { 'same-id': 'copy' })
  assert.equal(copied.views.length, 2)
  assert.equal(copied.views[1].id, 'same-id')
  assert.equal(copied.views[1].name, 'Winter（导入 1）')
  assert.equal(copied.views[0].isDefault, true)
  const replaced = planActivityViewImport(local, [incoming[0]], { 'same-id': 'replace' })
  assert.equal(replaced.views[0].query, 'new')
  assert.equal(replaced.views[0].isDefault, true)
  assert.equal(replaced.views[0].id, 'local-default')
  assert.throws(() => decodeActivityViews(JSON.stringify({ ...JSON.parse(raw), profile: 'lixq' }), 'tangwz'))
})

test('multiple imported rows cannot replace one local target or retarget a newly copied view', () => {
  const current = [view('local', 'Winter', { query: 'original', isDefault: true })]
  const incoming = [view('local', 'Renamed', { query: 'first' }), view('other', 'Winter', { query: 'second' })]
  for (const rows of [incoming, [...incoming].reverse()]) {
    const plan = planActivityViewImport(current, rows, { local: 'replace', other: 'replace' })
    assert.notEqual(plan.error, '', 'both choices refer to the same original local target')
    assert.equal(current[0].query, 'original', 'preview must never mutate current views')
  }
  const duplicateName = [view('first', 'Winter'), view('second', 'Winter')]
  assert.notEqual(planActivityViewImport(current, duplicateName, { first: 'replace', second: 'replace' }).error, '')
  const copyThenReplace = [view('new', 'Fresh'), view('new-alias', 'Fresh')]
  assert.notEqual(planActivityViewImport(current, copyThenReplace, { new: 'copy', 'new-alias': 'replace' }).error, '',
    'replace is restricted to original local views shown in the preview')
  const copied = planActivityViewImport(current, duplicateName, { first: 'copy', second: 'copy' })
  assert.equal(copied.error, '')
  assert.equal(new Set(copied.views.map(row => row.name)).size, 3)
  const localPair = [current[0], view('second-local', 'Summer')]
  const copyAndReplaceName = planActivityViewImport(localPair,
    [view('local', 'Winter'), view('second-local', 'Winter（导入 1）')], { local: 'copy', 'second-local': 'replace' })
  assert.notEqual(copyAndReplaceName.error, '', 'a replacement cannot rename over an earlier imported copy')
})

test('encoded shared home filters stay separate from file transfer and profile scoped', () => {
  const controls = { kind: 'moments', author: 'lixq', order: 'oldest', month: 'all', day: 'all', query: 'literal %20 + 🐈' }
  const path = module.exports.activityViewPath('tangwz', controls)
  assert.ok(path.startsWith('/tangwz#'))
  const hash = path.slice('/tangwz'.length)
  assert.deepEqual(JSON.parse(JSON.stringify(module.exports.readSharedActivityView('tangwz', hash))), controls)
  assert.equal(module.exports.readSharedActivityView('lixq', hash), null)
})
