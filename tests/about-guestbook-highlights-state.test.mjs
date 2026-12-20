import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as highlightModel from '../src/lib/aboutGuestbookHighlights.ts'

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

// Render the actual compiled Vue template against the canonical selector. This
// in-memory renderer locks DOM/VNode state, not browser or screen-reader output.
const templateCode = ts.transpileModule(compileScript(descriptor, {
  id: 'about-guestbook-highlights-filters', inlineTemplate: true,
}).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const filterMessages = [
  { id: 1, nickname: '技术访客', content: 'Vue 技术交流', created_at: 4_000 },
  { id: 2, nickname: '祝福访客', content: '祝福你们幸福', created_at: 3_000 },
  { id: 3, nickname: '设计访客', content: '设计配色很精致', created_at: 2_000 },
  { id: 4, nickname: '日常访客', content: '路过留声', created_at: 1_000 },
]
const filterPreferences = new Map([
  ['tangwz:guestbook-pins', '[3]'],
  ['tangwz:guestbook-reactions', JSON.stringify({ 1: { heart: { count: 3 } } })],
])

async function mountHighlights(t, { instances = 1, fetch = async () => filterMessages } = {}) {
  let fetchCalls = 0
  const writes = [], navigation = []
  const module = { exports: {} }
  vm.runInNewContext(templateCode, {
    module, exports: module.exports,
    require(id) {
      if (id === 'vue') return { ...vue, vModelText: {}, vModelSelect: {} }
      if (id === 'vue-router') return { useRouter: () => ({ push: path => navigation.push(path) }) }
      if (id === '@/lib/api') return { fetchGuestbook: () => { fetchCalls++; return fetch() } }
      if (id === '@/lib/aboutGuestbookHighlights') return highlightModel
      if (id === '@/utils') return { safeStorage: {
        get: key => filterPreferences.get(key) ?? null,
        set: (...args) => { writes.push(args); return true },
      } }
      if (id === '@/composables/useCopyActionFeedback') return {
        useCopyActionFeedback: () => ({ state: vue.ref('idle'), message: vue.ref(''), manualText: vue.ref(''), copyText() {}, reset() {} }),
      }
      if (id.endsWith('.vue')) return { render: () => null }
      assert.fail(`Unexpected highlight dependency ${id}`)
    },
  })
  class Node {
    constructor(type, text = '') { this.type = type; this.text = text; this.parent = null; this.children = []; this.props = {} }
  }
  const remove = node => {
    if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
    node.parent = null
  }
  const renderer = vue.createRenderer({
    createElement: type => new Node(type),
    createText: text => new Node('#text', text),
    createComment: text => new Node('#comment', text),
    setText(node, text) { node.text = text },
    setElementText(node, text) { node.text = text; node.children = [] },
    parentNode: node => node.parent,
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    insert(node, parent, anchor = null) {
      remove(node)
      node.parent = parent
      parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, node)
    },
    remove,
    patchProp(node, key, _old, value) {
      if (value === null || value === undefined) delete node.props[key]
      else node.props[key] = value
    },
  })
  const app = renderer.createApp({ render: () => Array.from({ length: instances }, () => vue.h(module.exports.default)) })
  const root = new Node('root')
  app.mount(root)
  t.after(() => app.unmount())
  const all = (type, node = root) => [...(node.type === type ? [node] : []), ...node.children.flatMap(child => all(type, child))]
  const text = node => node.text + node.children.filter(child => child.type !== '#comment').map(text).join('')
  const settle = async () => { await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }
  await settle()
  const group = (name, instance = 0) => all('div').filter(node => node.props['aria-label'] === name)[instance]
  const buttons = name => all('button', group(name))
  const button = (name, label) => buttons(name).find(node => text(node).trim() === label)
  const selected = name => buttons(name).filter(node => node.props['aria-pressed'] === true).map(node => text(node).trim())
  const cards = () => all('article').map(text)
  const click = async node => { node.props.onClick(); await vue.nextTick() }
  return { all, text, group, buttons, button, selected, cards, click, settle, writes, navigation, fetchCalls: () => fetchCalls }
}

const categoryGroup = '留言精选筛选'
const themeGroup = '留言主题筛选'

function assertNativeFilterGroup(h, name, labels, selected) {
  const group = h.group(name)
  assert.ok(group, name)
  assert.equal(group.props.role, 'group')
  const buttons = h.buttons(name)
  assert.deepEqual(buttons.map(node => h.text(node).trim()), labels)
  assert.deepEqual(h.selected(name), [selected])
  for (const node of buttons) {
    const active = h.text(node).trim() === selected
    assert.equal(node.props.type, 'button')
    assert.equal(node.props['aria-pressed'], active)
    assert.equal(String(node.props.class).split(/\s+/).includes('on'), active)
    for (const attr of ['role', 'aria-selected', 'tabindex', 'aria-controls', 'onKeydown', 'onKeyup']) {
      assert.equal(node.props[attr], undefined, `${name}: keep ${attr} native`)
    }
  }
}

test('loaded highlights expose named native filter groups with one truthful pressed choice each', async t => {
  const h = await mountHighlights(t)
  assertNativeFilterGroup(h, categoryGroup, ['全部精选', '站长置顶', '高赞互动', '暖心寄语'], '全部精选')
  assertNativeFilterGroup(h, themeGroup, ['全部主题', '真挚祝福', '技术交流', '设计夸夸', '日常打卡'], '全部主题')
  for (const type of ['div', 'button', 'section']) {
    assert.ok(h.all(type).every(node => !['tablist', 'tab', 'tabpanel'].includes(node.props.role)))
  }
  assert.equal(h.cards().length, 4)
  assert.equal(h.fetchCalls(), 1)
})

test('category buttons update pressed and visual selection with the canonical filtered cards', async t => {
  const h = await mountHighlights(t)
  const originalButtons = h.buttons(categoryGroup)
  for (const [label, expectedNames] of [
    ['站长置顶', ['设计访客']],
    ['高赞互动', ['技术访客']],
    ['暖心寄语', ['祝福访客']],
    ['全部精选', ['设计访客', '技术访客', '祝福访客', '日常访客']],
  ]) {
    const target = h.button(categoryGroup, label)
    await h.click(target)
    assertNativeFilterGroup(h, categoryGroup, ['全部精选', '站长置顶', '高赞互动', '暖心寄语'], label)
    assert.deepEqual(h.cards().map(card => expectedNames.find(name => card.includes(name))), expectedNames)
    assert.deepEqual(h.selected(themeGroup), ['全部主题'])
    assert.equal(h.button(categoryGroup, label), target, 'selection does not replace the activated button')
    await h.click(target)
    assert.deepEqual(h.selected(categoryGroup), [label], 'activating the current choice cannot unset every filter')
  }
  assert.deepEqual(h.buttons(categoryGroup), originalButtons)
  assert.equal(h.fetchCalls(), 1)
  assert.deepEqual(h.writes, [])
  assert.deepEqual(h.navigation, [])
})

test('theme buttons retain independent pressed choices through intersections, empty results and recovery', async t => {
  const h = await mountHighlights(t)
  for (const [label, name] of [
    ['真挚祝福', '祝福访客'], ['技术交流', '技术访客'], ['设计夸夸', '设计访客'], ['日常打卡', '日常访客'],
  ]) {
    await h.click(h.button(themeGroup, label))
    assertNativeFilterGroup(h, themeGroup, ['全部主题', '真挚祝福', '技术交流', '设计夸夸', '日常打卡'], label)
    assert.equal(h.cards().length, 1)
    assert.ok(h.cards()[0].includes(name))
    assert.deepEqual(h.selected(categoryGroup), ['全部精选'])
  }
  await h.click(h.button(categoryGroup, '站长置顶'))
  assert.equal(h.cards().length, 0)
  assert.deepEqual(h.selected(categoryGroup), ['站长置顶'])
  assert.deepEqual(h.selected(themeGroup), ['日常打卡'])
  assert.ok(h.all('div').some(node => h.text(node).includes('暂无符合当前筛选的精选留言')))
  await h.click(h.button(themeGroup, '全部主题'))
  assert.equal(h.cards().length, 1)
  assert.ok(h.cards()[0].includes('设计访客'))
  assert.equal(h.fetchCalls(), 1)
  assert.deepEqual(h.writes, [])
  assert.deepEqual(h.navigation, [])
})

test('filter controls stay absent before load and failed reads, and multiple highlight panels select independently', async t => {
  const failed = await mountHighlights(t, { fetch: async () => { throw new Error('synthetic offline') } })
  assert.equal(failed.group(categoryGroup), undefined)
  assert.equal(failed.group(themeGroup), undefined)
  const pending = deferred()
  const waiting = await mountHighlights(t, { fetch: () => pending.promise })
  assert.equal(waiting.group(categoryGroup), undefined)
  assert.equal(waiting.group(themeGroup), undefined)
  pending.resolve(filterMessages)
  await waiting.settle()
  assert.deepEqual(waiting.selected(categoryGroup), ['全部精选'])
  const h = await mountHighlights(t, { instances: 2 })
  await h.click(h.button(categoryGroup, '高赞互动'))
  assert.deepEqual(h.selected(categoryGroup), ['高赞互动'])
  const secondButtons = h.all('button', h.group(categoryGroup, 1))
  assert.deepEqual(secondButtons.filter(node => node.props['aria-pressed'] === true).map(node => h.text(node).trim()), ['全部精选'])
  assert.equal(h.fetchCalls(), 2)
})
