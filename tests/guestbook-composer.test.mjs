import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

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
const componentCode = ts.transpileModule(compileScript(parse(componentSource).descriptor, { id: 'guestbook-composer' }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

function mountComposer(t) {
  const props = vue.shallowReactive({
    content: '', nickname: '', replyTarget: null, posting: false, error: '', success: '',
    submissionState: 'idle', messages: [], recentTokens: [],
  })
  const events = [], writes = []
  class Textarea { constructor(value) { this.value = value } }
  const imports = {
    vue,
    '@/lib/guestbook-composer': composer,
    '@/lib/guestbook-stickers': { GUESTBOOK_STICKERS_V2: [], recordRecentSticker: () => [] },
    '@/utils': { safeStorage: { get: () => null, set: (...args) => writes.push(args) } },
  }
  const componentModule = { exports: {} }
  vm.runInNewContext(componentCode, {
    module: componentModule, exports: componentModule.exports, HTMLTextAreaElement: Textarea,
    require(id) { assert.ok(Object.hasOwn(imports, id), `Unexpected import: ${id}`); return imports[id] },
  })
  const scope = vue.effectScope()
  const state = scope.run(() => componentModule.exports.default.setup(props, {
    expose() {}, emit: (...args) => events.push(args),
  }))
  t.after(() => scope.stop())
  assert.ok(vue.isRef(state.capacityAnnouncement), 'composer must expose a separate capacity-band status')
  const announcements = []
  scope.run(() => vue.watch(state.capacityAnnouncement, value => announcements.push(value)))
  return {
    state, props, events, writes, announcements, Textarea,
    async setContent(value) { props.content = value; await vue.nextTick() },
  }
}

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

test('ordinary typing keeps the exact visible remainder without emitting live character counts', async t => {
  const h = mountComposer(t)
  assert.equal(h.state.capacityAnnouncement.value, '')
  for (const content of ['一', '一句', '一句留言', '[', '[开心]', 'a'.repeat(449)]) {
    await h.setContent(content)
    assert.equal(h.state.remainingCharacters.value, 500 - content.length)
    assert.equal(h.state.capacityAnnouncement.value, '')
    assert.equal(h.state.isNearLimit.value, false)
  }
  assert.deepEqual(h.announcements, [])
  assert.deepEqual(h.events, [])
  assert.deepEqual(h.writes, [])
})

test('capacity feedback changes only at near-limit and full bands, including deletion and reset', async t => {
  const h = mountComposer(t)
  const near = '留言接近 500 字上限，剩余不超过 50 字。'
  const full = '留言已达 500 字上限，请删减后再继续输入。'
  for (const length of [450, 451, 499]) {
    await h.setContent('a'.repeat(length))
    assert.equal(h.state.capacityAnnouncement.value, near)
    assert.equal(h.state.remainingCharacters.value, 500 - length)
    assert.equal(h.state.isNearLimit.value, true)
  }
  assert.deepEqual(h.announcements, [near])
  await h.setContent('a'.repeat(500))
  assert.equal(h.state.capacityAnnouncement.value, full)
  await h.setContent('b'.repeat(500))
  assert.deepEqual(h.announcements, [near, full], 'same-length edits must not repeat the full warning')
  await h.setContent('a'.repeat(499))
  assert.equal(h.state.capacityAnnouncement.value, near)
  await h.setContent('a'.repeat(449))
  assert.equal(h.state.capacityAnnouncement.value, '')
  await h.setContent('a'.repeat(450))
  await h.setContent('')
  assert.deepEqual(h.announcements, [near, full, near, '', near, ''])
  assert.equal(h.state.remainingCharacters.value, 500)
  assert.deepEqual(h.events, [])
  assert.deepEqual(h.writes, [])
})

test('capacity feedback follows UTF-16 limits while input, IME keys and sticker rejection stay unchanged', async t => {
  const h = mountComposer(t)
  await h.setContent('😀'.repeat(225))
  assert.match(h.state.capacityAnnouncement.value, /接近 500/)
  assert.equal(h.state.remainingCharacters.value, 50)
  await h.setContent('😀'.repeat(250))
  assert.match(h.state.capacityAnnouncement.value, /已达 500/)
  assert.equal(h.state.remainingCharacters.value, 0)
  const raw = '😀'.repeat(251)
  h.state.onContentInput({ target: new h.Textarea(raw) })
  assert.deepEqual(h.events.pop(), ['update:content', raw], 'capacity feedback must not truncate input')
  await h.setContent(raw)
  assert.equal(h.state.remainingCharacters.value, 0)
  assert.match(h.state.capacityAnnouncement.value, /已达 500/)
  const imeKey = { key: 'Enter', isComposing: true }
  h.state.onKeydown(imeKey)
  assert.equal(h.events.pop()[1], imeKey, 'IME handling remains with the original parent guard')
  const before = h.props.content
  h.state.insertSticker('[开心]')
  assert.equal(h.props.content, before)
  assert.match(h.state.stickerNotice.value, /未插入.*原文未改动/)
  assert.deepEqual(h.events, [])
  assert.deepEqual(h.writes, [])
})

test('composer keeps visible counters outside live regions and preserves action and submission feedback', () => {
  const template = parse(componentSource).descriptor.template.content
  const toolbar = template.match(/<div class="gb-sticker-toolbar"[\s\S]*?<\/div>/)?.[0]
  assert.ok(toolbar)
  assert.doesNotMatch(toolbar, /aria-live|role="(?:status|alert)"/)
  assert.match(toolbar, /已插入 \{\{ content\.match/)
  assert.match(toolbar, /还可输入 \{\{ remainingCharacters \}\} 字/)
  assert.equal(template.match(/\{\{ capacityAnnouncement \}\}/g)?.length, 1)
  assert.match(template, /<span class="sr-only" role="status" aria-live="polite" aria-atomic="true">\{\{ capacityAnnouncement \}\}<\/span>/)
  assert.match(template, /aria-describedby="guestbook-count guestbook-public-note guestbook-draft-note"/)
  assert.match(template, /:maxlength="GUESTBOOK_CONTENT_LIMIT"/)
  assert.match(template, /v-if="stickerNotice"[^>]*role="status"/)
  assert.match(template, /v-if="error"[^>]*role="alert"/)
  assert.match(template, /v-if="success"[^>]*role="status"/)
})
