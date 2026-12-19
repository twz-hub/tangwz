import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const source = readFileSync(new URL('../src/views/GuestbookView.vue', import.meta.url), 'utf8')
const componentSource = readFileSync(new URL('../src/components/guestbook/GuestbookComposer.vue', import.meta.url), 'utf8')
function compile(source) {
  return ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText
}
const code = compile(compileScript(parse(source).descriptor, { id: 'guestbook-draft-navigation' }).content)
const helperModule = { exports: {} }
vm.runInNewContext(compile(readFileSync(new URL('../src/lib/guestbook-composer.ts', import.meta.url), 'utf8')), {
  module: helperModule, exports: helperModule.exports, Error,
})
const deferred = () => {
  let resolve, reject
  const promise = new Promise((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}
const navigationStub = () => ({
  message: vue.ref(''), position: vue.ref(0), total: vue.ref(0), pending: vue.ref(false),
  step: async () => false, goTo: async () => false, cancel() {},
})

function mount({ post = async () => {}, fetch = async () => [], confirm = () => true } = {}) {
  const scope = vue.effectScope()
  const mounted = [], unmounted = [], leaveGuards = [], listeners = new Map(), confirms = [], storageWrites = []
  const window = {
    confirm(message) { confirms.push(message); return confirm(message) },
    addEventListener(name, callback) {
      assert.equal(name, 'beforeunload')
      const set = listeners.get(name) ?? new Set()
      set.add(callback)
      listeners.set(name, set)
    },
    removeEventListener(name, callback) {
      if (name !== 'beforeunload') return
      listeners.get(name)?.delete(callback)
      if (!listeners.get(name)?.size) listeners.delete(name)
    },
    matchMedia: () => ({ matches: false }),
  }
  const imports = {
    vue: { ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) },
    'vue-router': {
      useRoute: () => ({ path: '/guestbook', query: {}, hash: '' }),
      onBeforeRouteLeave: fn => leaveGuards.push(fn),
    },
    '@/components/BackTop.vue': {}, '@/components/EmptyState.vue': {}, '@/components/PageNav.vue': {}, '@/components/PageFooter.vue': {},
    '@/composables/usePausableInterval': { usePausableInterval() {} },
    '@/composables/useGuestbookReaderNavigation': { useGuestbookReaderNavigation: navigationStub },
    '@/composables/useGuestbookReaderPanel': { useGuestbookReaderPanel: () => ({
      open: vue.ref(false), stage: vue.ref('idle'), component: vue.shallowRef(), trigger: vue.ref(null), region: vue.ref(null),
      toggle() {}, close: async () => {}, retry: async () => {}, onKeydown() {},
    }) },
    '@/lib/api': {
      fetchGuestbook: (...args) => fetch(...args),
      postGuestbook: (...args) => post(...args),
    },
    '@/lib/guestbook-hot': { countMessageReactions: () => 0, scoreGuestbookMessage: () => 0, rankHotGuestbookMessages: messages => messages },
    '@/lib/guestbook-replies': {
      applyGuestbookFilters: messages => messages, countUnreadGuestbookReplies: () => 0, filterFeaturedMessages: messages => messages,
      getRepliesFor: () => [], groupGuestbookReplies: messages => ({ topLevel: messages, repliesByParent: new Map() }),
      markAllGuestbookRepliesRead: () => [], toggleFeaturedMessage: ids => ids,
    },
    '@/lib/guestbook-filters': {
      filterGuestbookThreads: messages => messages,
      resolveGuestbookLocalDateRange: () => ({ valid: true, error: '', fromInclusive: null, toExclusive: null }),
      selectVisibleGuestbookThreads: grouped => ({ topLevel: grouped.topLevel, repliesByParent: grouped.repliesByParent, messages: grouped.topLevel }),
    },
    '@/lib/guestbook-moderation': {
      MODERATION_HIDE_WALL_STORAGE_KEY: 'hide', MODERATION_STATE_STORAGE_KEY: 'moderation',
      filterModeratedMessages: messages => messages,
    },
    '@/lib/guestbook-stickers': { REACTION_PALETTE_V2: ['❤️'], parseGuestbookStickers: () => [] },
    '@/lib/guestbook-composer': helperModule.exports,
    '@/utils': { safeStorage: { get: () => null, set: (...args) => storageWrites.push(args) } },
  }
  const document = Object.assign(new EventTarget(), { hidden: false, querySelector: () => null })
  const module = { exports: {} }
  vm.runInNewContext(code, {
    module, exports: module.exports, window, document, Date, AbortController,
    require(id) { assert.ok(Object.hasOwn(imports, id), `Unexpected import: ${id}`); return imports[id] },
  })
  const state = scope.run(() => module.exports.default.setup({}, { expose() {} }))
  mounted.forEach(fn => fn())
  const routeLeave = () => leaveGuards[0]?.()
  function unload() {
    const event = { prevented: false, returnValue: undefined, preventDefault() { this.prevented = true } }
    for (const listener of listeners.get('beforeunload') ?? []) listener(event)
    return event
  }
  let disposed = false
  return {
    state, window, document, leaveGuards, confirms, listeners, storageWrites, routeLeave, unload,
    unmount() {
      if (disposed) return
      disposed = true
      scope.stop()
      unmounted.forEach(fn => fn())
    },
  }
}

test('empty, whitespace-only and nickname-only forms do not guard', t => {
  const h = mount()
  t.after(() => h.unmount())
  assert.equal(h.leaveGuards.length, 1)
  assert.equal(h.state.needsLeaveWarning.value, false)
  assert.equal(h.routeLeave(), true)
  assert.equal(h.confirms.length, 0)
  h.state.updateNickname('only a nickname')
  h.state.updateContent('   \n ')
  assert.equal(h.state.needsLeaveWarning.value, false)
  assert.equal(h.listeners.has('beforeunload'), false)
  assert.equal(h.unload().prevented, false)
  assert.deepEqual(h.storageWrites, [])
})

test('a nonblank draft activates beforeunload; cancellation retains it and clearing or unmount removes the listener', t => {
  const h = mount({ confirm: () => false })
  t.after(() => h.unmount())
  h.state.updateContent('  Keep this exact draft  ')
  assert.equal(h.listeners.get('beforeunload')?.size, 1)
  const event = h.unload()
  assert.equal(event.prevented, true)
  assert.equal(event.returnValue, '')
  assert.equal(h.routeLeave(), false)
  assert.match(h.confirms.at(-1), /还有未发布的留言/)
  assert.equal(h.state.content.value, '  Keep this exact draft  ')
  assert.equal(h.listeners.get('beforeunload')?.size, 1)
  h.state.updateContent('more text, same listener')
  assert.equal(h.listeners.get('beforeunload')?.size, 1)
  h.state.updateContent('')
  assert.equal(h.listeners.has('beforeunload'), false)
  h.state.updateContent('another draft')
  h.unmount()
  assert.equal(h.listeners.has('beforeunload'), false)
  assert.equal(h.routeLeave(), true)
  assert.equal(h.unload().prevented, false)
  assert.deepEqual(h.storageWrites, [])
})

test('cancelled or subsequently vetoed navigation preserves nickname, text, reply context and revision', t => {
  let allow = false
  const h = mount({ confirm: () => allow })
  t.after(() => h.unmount())
  const target = { id: 12, nickname: '访客', content: 'A public message' }
  h.state.updateNickname('  Original name  ')
  h.state.replyTo(target)
  h.state.updateContent('@访客 Keep the reply')
  const before = h.state.currentDraft()
  assert.equal(h.routeLeave(), false)
  assert.deepEqual(h.state.currentDraft(), before)
  allow = true
  assert.equal(h.routeLeave(), true)
  // Another router guard may still veto; this guard cannot discard anything early.
  assert.deepEqual(h.state.currentDraft(), before)
  allow = false
  assert.equal(h.routeLeave(), false)
  assert.equal(h.confirms.length, 3)
  assert.equal(h.state.nickname.value, '  Original name  ')
  assert.equal(h.state.content.value, '@访客 Keep the reply')
  assert.equal(h.state.replyTarget.value.id, target.id)
  assert.equal(h.listeners.get('beforeunload')?.size, 1)
  assert.deepEqual(h.storageWrites, [])
})

test('reply context is retained after cancelled leave, while an empty editor does not prompt on leave', t => {
  const h = mount({ confirm: () => false })
  t.after(() => h.unmount())
  h.state.replyTo({ id: 9, nickname: 'A', content: 'Public' })
  h.state.updateContent('')
  assert.equal(h.state.needsLeaveWarning.value, false)
  assert.equal(h.routeLeave(), true)
  assert.equal(h.confirms.length, 0)
  assert.equal(h.unload().prevented, false)
  assert.equal(h.state.replyTarget.value.id, 9)
  h.state.cancelReply()
  assert.equal(h.state.replyTarget.value, null)
  assert.equal(h.state.needsLeaveWarning.value, false)
  assert.equal(h.listeners.has('beforeunload'), false)
})

test('a pending POST warns after text is cleared; cancelling leave cannot cancel or duplicate the POST', async t => {
  const post = deferred()
  let posts = 0
  const h = mount({ post: () => { posts++; return post.promise }, confirm: () => false })
  t.after(() => h.unmount())
  h.state.updateContent('Send exactly once')
  const submitting = h.state.submit()
  assert.equal(posts, 1)
  assert.equal(h.state.submissionState.value, 'posting')
  h.state.updateContent('')
  assert.equal(h.state.needsLeaveWarning.value, true)
  assert.equal(h.routeLeave(), false)
  assert.match(h.confirms.at(-1), /离开不会撤销请求.*仍可能发布成功/)
  assert.equal(h.unload().prevented, true)
  await h.state.submit()
  assert.equal(posts, 1)
  post.resolve()
  await submitting
  assert.equal(h.state.submissionState.value, 'confirmed')
  assert.equal(h.state.needsLeaveWarning.value, false)
  assert.equal(h.listeners.has('beforeunload'), false)
  assert.equal(posts, 1)
})

test('confirmed POST with only a list refresh pending does not warn; a new draft during that refresh does', async t => {
  const refresh = deferred(), refreshing = deferred()
  let fetches = 0
  const h = mount({ post: async () => {}, fetch: () => {
    if (++fetches === 1) return Promise.resolve([])
    refreshing.resolve()
    return refresh.promise
  } })
  t.after(() => h.unmount())
  h.state.updateContent('Publish this')
  const submitting = h.state.submit()
  await refreshing.promise
  assert.equal(h.state.submissionState.value, 'confirmed')
  assert.equal(h.state.posting.value, true)
  assert.equal(h.state.publishPending.value, false)
  assert.equal(h.state.content.value, '')
  assert.equal(h.routeLeave(), true)
  assert.equal(h.confirms.length, 0)
  assert.equal(h.listeners.has('beforeunload'), false)
  h.state.updateContent('Next draft')
  assert.equal(h.routeLeave(), true)
  assert.match(h.confirms.at(-1), /未发布/)
  assert.doesNotMatch(h.confirms.at(-1), /请求仍在等待/)
  refresh.resolve([])
  await submitting
  assert.equal(h.state.posting.value, false)
  assert.equal(h.state.content.value, 'Next draft')
  assert.equal(h.state.needsLeaveWarning.value, true)
})

test('a newer draft and reply target created during the POST survive success and remain guarded', async t => {
  const post = deferred()
  const h = mount({ post: () => post.promise, confirm: () => false })
  t.after(() => h.unmount())
  h.state.updateContent('First draft')
  const submitting = h.state.submit()
  h.state.replyTo({ id: 19, nickname: 'New target', content: 'Another public message' })
  h.state.updateNickname('New name')
  h.state.updateContent('A newer, unpublished reply')
  const before = h.state.currentDraft()
  post.resolve()
  await submitting
  assert.deepEqual(h.state.currentDraft(), before)
  assert.equal(h.state.publishPending.value, false)
  assert.equal(h.routeLeave(), false)
  assert.match(h.confirms.at(-1), /未发布/)
  assert.doesNotMatch(h.confirms.at(-1), /等待结果/)
  assert.equal(h.unload().prevented, true)
})

test('an uncertain POST remains guarded after editing, clearing, validation failure and a different successful POST', async t => {
  let posts = 0
  const h = mount({ post: async () => { if (++posts === 1) throw new Error('Network timeout') }, confirm: () => false })
  t.after(() => h.unmount())
  h.state.updateContent('Uncertain publication')
  await h.state.submit()
  assert.equal(h.state.submissionState.value, 'uncertain')
  assert.equal(h.state.publishUncertain.value, true)
  assert.equal(h.state.content.value, 'Uncertain publication')
  assert.equal(h.routeLeave(), false)
  assert.match(h.confirms.at(-1), /无法确认.*不会自动重发/)
  h.state.updateNickname('Changed name')
  h.state.updateContent('')
  assert.equal(h.state.submissionState.value, 'idle')
  assert.equal(h.state.needsLeaveWarning.value, true)
  assert.equal(h.unload().prevented, true)
  await h.state.submit()
  assert.equal(h.state.submissionState.value, 'rejected')
  assert.equal(posts, 1)
  assert.equal(h.routeLeave(), false)
  assert.match(h.confirms.at(-1), /无法确认/)
  h.state.updateContent('A different message')
  await h.state.submit()
  assert.equal(posts, 2)
  assert.equal(h.state.submissionState.value, 'confirmed')
  assert.equal(h.state.content.value, '')
  assert.equal(h.routeLeave(), false)
  assert.match(h.confirms.at(-1), /无法确认/)
  assert.equal(h.unload().prevented, true)
})

test('a definite 429 rejection protects the remaining draft but stops warning when it is deliberately cleared', async t => {
  const h = mount({ post: async () => { throw { status: 429 } }, confirm: () => false })
  t.after(() => h.unmount())
  h.state.updateContent('Keep after rate limit')
  await h.state.submit()
  assert.equal(h.state.submissionState.value, 'rejected')
  assert.equal(h.state.publishUncertain.value, false)
  assert.equal(h.routeLeave(), false)
  assert.equal(h.state.content.value, 'Keep after rate limit')
  h.state.updateContent('')
  assert.equal(h.routeLeave(), true)
  assert.equal(h.listeners.has('beforeunload'), false)
})

test('unmount during a POST removes warnings and ignores the late result without refreshing or resubmitting', async () => {
  const post = deferred()
  let posts = 0, fetches = 0
  const h = mount({ post: () => { posts++; return post.promise }, fetch: async () => { fetches++; return [] } })
  h.state.updateContent('May still publish after leaving')
  const submitting = h.state.submit()
  assert.equal(h.routeLeave(), true)
  assert.equal(h.state.content.value, 'May still publish after leaving')
  h.unmount()
  assert.equal(h.listeners.has('beforeunload'), false)
  post.resolve()
  await submitting
  assert.equal(posts, 1)
  assert.equal(fetches, 1)
  assert.deepEqual(h.storageWrites, [])
  assert.equal(h.unload().prevented, false)
})

test('visible copy identifies page-only retention and list refresh, without promising persistence or cancelling a POST', () => {
  assert.match(componentSource, /草稿仅保留在当前页面.*刷新或离开后不会自动恢复.*离页提醒不等于自动保存/)
  assert.match(componentSource, /aria-describedby="guestbook-count guestbook-public-note guestbook-draft-note"/)
  assert.match(componentSource, /submissionState === 'confirmed' \? '刷新留言中…' : '发布中…'/)
  assert.match(source, /onBeforeRouteLeave\(\(\) => \{/)
  assert.match(source, /onBeforeRouteLeave[\s\S]*?return window\.confirm/)
  assert.match(source, /submissionState\.value === 'posting'/)
  assert.match(source, /window\.removeEventListener\('beforeunload', beforeDraftUnload\)/)
  assert.doesNotMatch(source, /localStorage|sessionStorage|confirm\(.*postGuestbook/)
})
