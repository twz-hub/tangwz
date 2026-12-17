import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const source = readFileSync(new URL('../src/components/about/AboutGuestbookHighlights.vue', import.meta.url), 'utf8')
const { descriptor } = parse(source)
const compiled = ts.transpileModule(compileScript(descriptor, { id: 'about-guestbook-highlights-state' }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const emptySummary = { totalMessages: 0, uniqueAuthors: 0, pinnedCount: 0, totalReactions: 0, items: [] }

function deferred() {
  let resolve, reject
  const promise = new Promise((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}

function fixture(fetch = async () => []) {
  const module = { exports: {} }
  const unmount = []
  const mocks = {
    vue: { ...vue, onMounted() {}, onBeforeUnmount: callback => unmount.push(callback) },
    'vue-router': { useRouter: () => ({ push() {} }) },
    '@/lib/api': { fetchGuestbook: fetch },
    '@/lib/aboutGuestbookHighlights': {
      buildGuestbookFriendRoll: () => [],
      formatFeaturedGuestbookMarkdown: () => '# visitor-selected guestbook highlights',
      pickSpotlightGuestbookItem: items => items[0] ?? null,
      selectFeaturedGuestbook: messages => ({ ...emptySummary, totalMessages: messages.length, items: messages }),
    },
    '@/utils': { safeStorage: { get: () => null } },
    '@/composables/useCopyActionFeedback': {
      useCopyActionFeedback: () => ({
        state: vue.ref('idle'), message: vue.ref(''), manualText: vue.ref(''),
        copyText: async () => 'copied', reset() {},
      }),
    },
  }
  vm.runInNewContext(compiled, {
    module, exports: module.exports,
    require(id) {
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(mocks, id), `Missing dependency ${id}`)
      return mocks[id]
    },
  })
  const state = module.exports.default.setup({}, { expose() {} })
  return { state, unmount }
}

const message = { id: 7, nickname: '访客', content: '一路顺风' }

test('About highlights distinguish a failed read from a successfully empty result and retry', async () => {
  let calls = 0
  const { state } = fixture(async () => {
    calls++
    if (calls === 1) throw new Error('temporary network failure')
    return [message]
  })

  await state.loadHighlights()
  assert.equal(state.loading.value, false)
  assert.equal(state.loaded.value, false)
  assert.equal(state.messages.value.length, 0)
  assert.match(state.loadError.value, /暂时无法加载/)

  await state.loadHighlights()
  assert.equal(calls, 2)
  assert.equal(state.loading.value, false)
  assert.equal(state.loaded.value, true)
  assert.equal(state.loadError.value, '')
  assert.deepEqual(state.messages.value, [message])
})

test('a successful empty response alone enables the genuine empty-result state', async () => {
  const { state } = fixture(async () => [])
  await state.loadHighlights()

  assert.equal(state.loaded.value, true)
  assert.equal(state.loadError.value, '')
  assert.equal(state.summary.value.items.length, 0)
  assert.match(descriptor.template.content, /v-else-if="loaded && !summary\.items\.length"/)
  assert.match(descriptor.template.content, /v-else-if="loadError"[^>]*role="alert"/)
  assert.match(descriptor.template.content, /@click="loadHighlights">重试/)
})

test('an in-flight guestbook response cannot populate an unmounted highlights panel', async () => {
  const pending = deferred()
  const { state, unmount } = fixture(() => pending.promise)
  const loading = state.loadHighlights()
  unmount.forEach(callback => callback())
  pending.resolve([message])
  await loading

  assert.equal(state.loaded.value, false)
  assert.equal(state.messages.value.length, 0)
})

test('About highlights use the shared accessible manual-copy fallback', () => {
  assert.match(source, /useCopyActionFeedback/)
  assert.match(source, /<CopyActionFeedback/)
  assert.match(source, /copyText\(markdown/)
  assert.match(source, /manual: '无法自动复制，请手动复制下方精选留言。'/)
})
