import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import { renderToString } from 'vue/server-renderer'
import { groupGuestbookReplies, getRepliesFor } from '../src/lib/guestbook-replies.ts'
import { selectVisibleGuestbookThreads } from '../src/lib/guestbook-filters.ts'
import * as moderation from '../src/lib/guestbook-moderation.ts'
import * as stickers from '../src/lib/guestbook-stickers.ts'

const source = readFileSync(new URL('../src/views/GuestbookView.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor
const script = compileScript(descriptor, { id: 'guestbook-view' })
const template = compileTemplate({
  source: descriptor.template.content, filename: 'GuestbookView.vue', id: 'guestbook-view',
  compilerOptions: { bindingMetadata: script.bindings },
})
assert.deepEqual(template.errors, [])
const compiled = ts.transpileModule(`${script.content}\n${template.code}`, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText

const flush = () => new Promise(resolve => setImmediate(resolve))
const deferred = () => Promise.withResolvers()

function loadView({ fetches = [], post = async () => {}, query = {}, storage = new Map() } = {}) {
  const mounted = []
  const unmounted = []
  const calls = { fetch: 0, posts: [] }
  const safeStorage = {
    get(key) { return storage.get(key) ?? null },
    set(key, value) { storage.set(key, String(value)) },
  }
  const api = {
    async fetchGuestbook() {
      calls.fetch += 1
      const next = fetches.shift()
      if (next instanceof Error) throw next
      return next ?? []
    },
    async postGuestbook(nickname, content, parentId) {
      calls.posts.push({ nickname, content, parentId })
      return post(nickname, content, parentId)
    },
  }
  const imports = {
    vue: {
      ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn),
      defineAsyncComponent: () => () => vue.h('span', 'GuestbookModerationPanel'),
    },
    'vue-router': { useRoute: () => ({ query }) },
    '@/components/BackTop.vue': () => null,
    '@/components/EmptyState.vue': () => null,
    '@/components/PageNav.vue': () => null,
    '@/components/PageFooter.vue': () => null,
    '@/components/guestbook/GuestbookThreadNode.vue': () => null,
    '@/lib/api': api,
    '@/lib/guestbook-replies': { getRepliesFor, groupGuestbookReplies },
    '@/lib/guestbook-filters': { selectVisibleGuestbookThreads },
    '@/lib/guestbook-moderation': moderation,
    '@/lib/guestbook-stickers': stickers,
    '@/utils': { safeStorage },
  }
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    Error,
    console,
    require(id) {
      assert.ok(Object.hasOwn(imports, id), `Unexpected dependency ${id}`)
      return imports[id]
    },
  })
  const scope = vue.effectScope()
  const state = scope.run(() => module.exports.default.setup({}, { expose() {} }))
  return {
    state,
    calls,
    storage,
    render() {
      const app = vue.createSSRApp({ setup: () => state, render: module.exports.render })
      app.config.globalProperties.$route = { query }
      return renderToString(app)
    },
    async mount() {
      mounted.forEach(fn => fn())
      await flush()
    },
    async unmount() {
      scope.stop()
      unmounted.forEach(fn => fn())
      await flush()
    },
  }
}

const message = (id, parent_id = null) => ({
  id,
  nickname: `访客${id}`,
  content: `内容${id}`,
  created_at: id,
  parent_id,
})

test('setup keeps the composer essentials, six stickers, anonymous validation, and parent reply payload', async () => {
  const first = message(1)
  const view = loadView({ fetches: [[first]] })
  await view.mount()
  const { state } = view
  assert.equal(state.GUESTBOOK_STICKERS.length, 6)
  assert.equal(state.messages.value.length, 1)

  await state.submit()
  assert.equal(state.composerError.value, '写点什么再发布吧')

  state.content.value = '你好'
  state.nickname.value = '昵称'
  state.replyTo(first)
  await state.submit()
  assert.deepEqual(view.calls.posts[0], { nickname: '昵称', content: '你好', parentId: 1 })
  assert.equal(state.content.value, '')
  assert.equal(state.replyTarget.value, null)
  await view.unmount()
})

test('composer validation describes only the invalid field and keeps transport failures separate', async () => {
  const view = loadView({ post: async () => { throw new Error('留言暂时无法发布') } })
  await view.mount()
  const { state } = view
  async function checkFields(invalid, error) {
    const html = await view.render()
    const message = html.match(/<textarea\b[^>]*id="guestbook-message"[^>]*>/)?.[0]
    const nickname = html.match(/<input\b[^>]*id="guestbook-nickname"[^>]*>/)?.[0]
    assert.ok(message && nickname)
    assert.match(html, /id="guestbook-count"/)
    assert.match(message, /aria-describedby="guestbook-count(?: guestbook-error)?"/)
    for (const [field, input] of [['content', message], ['nickname', nickname]]) {
      assert.equal(input.includes('aria-invalid="true"'), field === invalid, field)
      assert.equal(/aria-describedby="[^"]*\bguestbook-error\b/.test(input), field === invalid, field)
    }
    assert.equal(html.match(/id="guestbook-error"/g)?.length ?? 0, error ? 1 : 0)
    if (error) assert.equal(html.match(/<p\b(?=[^>]*id="guestbook-error")(?=[^>]*role="alert")[^>]*>([^<]+)<\/p>/)?.[1], error)
  }
  await checkFields()
  await state.submit()
  await checkFields('content', '写点什么再发布吧')
  state.nickname.value = '名'.repeat(21)
  await checkFields('content', '写点什么再发布吧')
  state.content.value = '留言'
  await checkFields()
  await state.submit()
  await checkFields('nickname', '昵称不能超过 20 字符')
  state.nickname.value = ''
  await checkFields()
  state.content.value = '字'.repeat(501)
  await state.submit()
  await checkFields('content', '留言不能超过 500 字符')
  state.content.value = '你好'
  await state.submit()
  await checkFields(undefined, '留言暂时无法发布')
  assert.equal(view.calls.posts.length, 1)
  await view.unmount()
})

test('changing nested reply targets preserves the draft and submits only the chosen parent', async () => {
  const first = message(2, 1)
  const second = message(3, 2)
  const view = loadView({ fetches: [[message(1), first, second]] })
  await view.mount()
  const { state } = view
  const draft = '文'.repeat(498) + '🐾'
  state.content.value = draft
  state.replyTo(first)
  assert.equal(state.content.value, draft)
  assert.match(await view.render(), /@访客2/)
  state.replyTo(second)
  state.cancelReply()
  assert.equal(state.replyTarget.value, null)
  assert.equal(state.content.value, draft)

  state.replyTo(second)
  await state.submit()
  assert.deepEqual(view.calls.posts, [{ nickname: '', content: draft, parentId: 3 }])
  await view.unmount()
})

test('a pasted nickname or message is rejected intact, and holding the shortcut never submits a draft', async () => {
  const view = loadView()
  await view.mount()
  const { state } = view
  const nickname = '名'.repeat(18) + '🐾'
  const content = '文'.repeat(498) + '🐾'
  for (const [name, text, limit] of [['超' + nickname, content, 20], [nickname, '超' + content, 500]]) {
    state.nickname.value = name
    state.content.value = text
    await state.submit()
    assert.equal(state.nickname.value, name)
    assert.equal(state.content.value, text)
    assert.match(state.composerError.value, new RegExp(String(limit)))
  }
  assert.doesNotMatch(await view.render(), /<(?:input|textarea)\b[^>]*maxlength/)
  state.content.value = content
  for (const options of [{ repeat: true }, { isComposing: true }, { keyCode: 229 }]) {
    state.onComposerKeydown({ key: 'Enter', metaKey: true, preventDefault() {}, ...options })
  }
  assert.equal(view.calls.posts.length, 0)
  state.onComposerKeydown({ key: 'Enter', ctrlKey: true, preventDefault() {} })
  await flush()
  assert.deepEqual(view.calls.posts, [{ nickname, content, parentId: null }])
  await view.unmount()
})

test('sticker insertion enforces the 500-character boundary without opening extra UI', async () => {
  const view = loadView()
  const { state } = view
  const buttons = async () => (await view.render()).match(/<button\b[^>]*class="sticker-btn"[^>]*>/g) ?? []
  state.content.value = 'a'.repeat(499)
  state.insertSticker('[抱抱]')
  assert.equal(state.content.value.length, 499)
  const disabled = await buttons()
  assert.equal(disabled.length, 6)
  for (const button of disabled) assert.match(button, /\bdisabled\b/)

  const draft = 'a'.repeat(496)
  state.content.value = draft
  const enabled = await buttons()
  assert.equal(enabled.length, 6)
  for (const button of enabled) assert.doesNotMatch(button, /\bdisabled\b/)
  state.insertSticker('[抱抱]')
  assert.equal(state.content.value, `${draft}[抱抱]`)
  state.content.value = ''
  state.insertSticker('[抱抱]')
  assert.equal(state.content.value, '[抱抱] ')
  await view.unmount()
})

test('latest load wins and an unmounted view ignores late responses', async () => {
  const first = deferred()
  const second = deferred()
  const view = loadView({ fetches: [first.promise, second.promise] })
  const firstLoad = view.state.loadMessages()
  const secondLoad = view.state.loadMessages()
  second.resolve([message(2)])
  await secondLoad
  first.resolve([message(1)])
  await firstLoad
  assert.deepEqual(view.state.messages.value.map(item => item.id), [2])

  const late = deferred()
  const ignored = loadView({ fetches: [late.promise] })
  const loading = ignored.state.loadMessages()
  await ignored.unmount()
  late.resolve([message(3)])
  await loading
  assert.equal(Array.from(ignored.state.messages.value).length, 0)
})

test('visitor queries cannot mount moderation or bypass local message filtering', async () => {
  for (const [query, includePending] of [
    [{}, false],
    [{ search: 'old', dateFrom: '2020-01-01', moderation: '0' }, true],
    [{ moderation: '1' }, false],
  ]) {
    const storage = new Map([[moderation.MODERATION_STATE_STORAGE_KEY, JSON.stringify({ 2: 'hidden', 3: 'pending' })]])
    if (includePending) storage.set(moderation.MODERATION_HIDE_WALL_STORAGE_KEY, '0')
    const original = new Map(storage)
    const view = loadView({ query, storage, fetches: [[message(1), message(2), message(3)]] })
    assert.equal(view.state.visibleThreads.value.topLevel.length, 0)
    await view.mount()
    const html = await view.render()
    assert.match(html, /写留言/)
    assert.match(html, /最近留言/)
    assert.match(html, /内容1/)
    assert.doesNotMatch(html, /内容2/)
    assert.equal(html.includes('内容3'), includePending)
    assert.doesNotMatch(html, /GuestbookModerationPanel|guestbook-moderation-title|留言审核/)
    assert.equal((html.match(/<section\b/g) ?? []).length, 2)
    await view.unmount()
    assert.deepEqual(storage, original)
  }
  assert.doesNotMatch(descriptor.template.content, /GuestbookModerationPanel|showModeration/)
  assert.doesNotMatch(script.content, /GuestbookModerationPanel|showModeration|useRoute\b|updateModerationMap|updateHideFlagged|onModeratedDeleted/)
})
