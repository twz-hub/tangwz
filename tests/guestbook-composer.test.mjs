import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

const helperSource = readFileSync(new URL('../src/lib/guestbook-composer.ts', import.meta.url), 'utf8')
const helperCode = ts.transpileModule(helperSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const helperModule = { exports: {} }
vm.runInNewContext(helperCode, { module: helperModule, exports: helperModule.exports })
const composer = helperModule.exports
const viewSource = readFileSync(new URL('../src/views/GuestbookView.vue', import.meta.url), 'utf8')
const componentSource = readFileSync(new URL('../src/components/guestbook/GuestbookComposer.vue', import.meta.url), 'utf8')
const apiSource = readFileSync(new URL('../src/lib/api.ts', import.meta.url), 'utf8')

const target = { id: 8, nickname: '访客', content: '很喜欢这里' }

test('composer validation trims ordinary input and keeps anonymous fallback explicit', () => {
  const prepared = composer.prepareGuestbookDraft('  小明  ', '  你好，路过看看  ')
  assert.equal(prepared.ok, true)
  assert.equal(prepared.draft.nickname, '小明')
  assert.equal(prepared.draft.content, '你好，路过看看')
  const anonymous = composer.prepareGuestbookDraft('   ', '  公开留言  ')
  assert.equal(anonymous.ok, true)
  assert.equal(anonymous.draft.nickname, '匿名')
  assert.equal(anonymous.draft.content, '公开留言')
  assert.equal(composer.prepareGuestbookDraft('', '   ').ok, false)
})

test('composer limits follow the Worker UTF-16 contract, including astral characters', () => {
  const twentyOne = 'a'.repeat(21)
  const fiveHundredOne = 'b'.repeat(501)
  assert.match(composer.prepareGuestbookDraft(twentyOne, 'ok').error, /20/)
  assert.match(composer.prepareGuestbookDraft('', fiveHundredOne).error, /500/)
  assert.equal(composer.prepareGuestbookDraft('', '😀'.repeat(250)).ok, true)
  assert.equal(composer.prepareGuestbookDraft('', '😀'.repeat(251)).ok, false)
})

test('mention insertion never truncates an existing draft and reports capacity', () => {
  const inserted = composer.insertGuestbookMention('原本已经写好的内容', '访客')
  assert.equal(inserted.text, '@访客 原本已经写好的内容')
  assert.equal(inserted.inserted, true)
  assert.equal(inserted.reason, 'inserted')
  const duplicate = composer.insertGuestbookMention('@访客 原本已经写好的内容', '访客')
  assert.equal(duplicate.text, '@访客 原本已经写好的内容')
  assert.equal(duplicate.inserted, false)
  assert.equal(duplicate.reason, 'already-present')
  const original = 'x'.repeat(500)
  const capacity = composer.insertGuestbookMention(original, '访客')
  assert.equal(capacity.text, original)
  assert.equal(capacity.inserted, false)
  assert.equal(capacity.reason, 'capacity')
})

test('a pending snapshot distinguishes edited text, nickname, target, and revision', () => {
  const snapshot = {
    rawNickname: 'A', rawContent: '第一版', nickname: 'A', content: '第一版',
    target: composer.cloneGuestbookReplyTarget(target), revision: 2,
  }
  assert.equal(composer.sameGuestbookDraft(snapshot, {
    nickname: 'A', content: '第一版', target: composer.cloneGuestbookReplyTarget(target), revision: 2,
  }), true)
  assert.equal(composer.sameGuestbookDraft(snapshot, {
    nickname: 'A', content: '第二版', target: composer.cloneGuestbookReplyTarget(target), revision: 3,
  }), false)
  assert.equal(composer.sameGuestbookDraft(snapshot, {
    nickname: 'A', content: '第一版', target: { ...target, id: 9 }, revision: 2,
  }), false)
})

test('submission failure classification distinguishes definite rejection from uncertain outcome', () => {
  assert.equal(composer.classifyGuestbookSubmitFailure({ status: 429 }).kind, 'rate-limit')
  assert.equal(composer.classifyGuestbookSubmitFailure({ status: 400, message: '内容无效' }).kind, 'rejected')
  assert.equal(composer.classifyGuestbookSubmitFailure(new Error('请求超时')).kind, 'uncertain')
  assert.equal(composer.classifyGuestbookSubmitFailure({ status: 503 }).kind, 'uncertain')
  assert.match(composer.classifyGuestbookSubmitFailure(new Error('请求超时')).message, /确认|草稿已保留/)
})

test('success copy states preserve a newer draft and do not claim a threaded server reply', () => {
  assert.match(composer.describeGuestbookPublishSuccess(target, true, true), /公开回应已发布.*新草稿已保留/)
  assert.match(composer.describeGuestbookPublishSuccess(null, false, false), /公开留言已提交.*列表暂未刷新/)
  assert.match(viewSource, /await postGuestbook\(snapshot\.nickname, snapshot\.content\)/)
  assert.doesNotMatch(viewSource, /submittedParentId/)
  assert.doesNotMatch(apiSource, /body\.parent_id/)
  assert.match(componentSource, /不会建立私密线程或发送通知/)
  assert.match(componentSource, /发布公开留言/)
  assert.doesNotMatch(componentSource, /GuestbookModerationPanel|adminDeleteGuestbook|管理令牌|删除留言/)
})
