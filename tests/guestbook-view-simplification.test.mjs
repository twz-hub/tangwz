import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import { groupGuestbookReplies, getRepliesFor } from '../src/lib/guestbook-replies.ts'
import { selectVisibleGuestbookThreads } from '../src/lib/guestbook-filters.ts'
import * as moderation from '../src/lib/guestbook-moderation.ts'
import * as stickers from '../src/lib/guestbook-stickers.ts'

const source = readFileSync(new URL('../src/views/GuestbookView.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor
const compiled = ts.transpileModule(compileScript(descriptor, { id: 'guestbook-view' }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText

const flush = () => new Promise(resolve => setImmediate(resolve))
const deferred = () => Promise.withResolvers()

function loadView({ fetches = [], post = async () => {}, query = {} } = {}) {
  const mounted = []
  const unmounted = []
  const calls = { fetch: 0, posts: [] }
  const storage = new Map()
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
    vue: { ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) },
    'vue-router': { useRoute: () => ({ query }) },
    '@/components/BackTop.vue': {},
    '@/components/EmptyState.vue': {},
    '@/components/PageNav.vue': {},
    '@/components/PageFooter.vue': {},
    '@/components/guestbook/GuestbookThreadNode.vue': {},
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
  assert.equal(state.showModeration.value, false)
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

test('sticker insertion enforces the 500-character boundary without opening extra UI', () => {
  const view = loadView()
  const { state } = view
  state.content.value = 'a'.repeat(499)
  state.insertSticker('[抱抱]')
  assert.equal(state.content.value.length, 499)
  state.content.value = ''
  state.insertSticker('[抱抱]')
  assert.equal(state.content.value, '[抱抱] ')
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

test('moderation query is the only visitor-visible switch and old filter storage is irrelevant', () => {
  const normal = loadView({ query: { search: 'old', dateFrom: '2020-01-01', moderation: '0' } })
  const moderator = loadView({ query: { moderation: '1' } })
  assert.equal(normal.state.showModeration.value, false)
  assert.equal(moderator.state.showModeration.value, true)
  assert.equal(normal.state.visibleThreads.value.topLevel.length, 0)
})
