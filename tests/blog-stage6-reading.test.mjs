import { paragraphAnchorId } from '../src/lib/blog-paragraph-anchor.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import MarkdownIt from 'markdown-it/browser'
import ts from 'typescript'
import * as vue from 'vue'
import { applyMarkdownImageDimensions } from '../src/lib/markdown-image-size.ts'

const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const article = source('src/views/BlogPostView.vue')
const helper = source('src/lib/blog-reading-memory.ts')
const transpile = text => ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
const articleDescriptor = parse(article).descriptor
const articleScript = compileScript(articleDescriptor, { id: 'stage6' })
const compiled = transpile(articleScript.content)
const asideMarkup = articleDescriptor.template.content.match(/<aside class="reading-memory"[\s\S]*?<\/aside>/)?.[0]
assert.ok(asideMarkup, 'reading-memory aside source must be present')
const asideTemplate = compileTemplate({ source: asideMarkup, filename: 'BlogPostView.vue', id: 'stage6-reading-memory', compilerOptions: { bindingMetadata: articleScript.bindings } })
assert.deepEqual(asideTemplate.errors, [])
const asideCompiled = transpile(asideTemplate.code)
const asideRender = (() => {
  const module = { exports: {} }
  vm.runInNewContext(asideCompiled, { module, exports: module.exports, Date, require(id) { assert.equal(id, 'vue'); return vue } })
  return module.exports.render
})()
const key = 'tangwz:blog-reading-progress'
const noop = () => {}
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
const summary = (slug, tags = '系列:手记') => ({ slug, title: slug, tags, summary: '', created_at: 1000 })
const result = (slug, tags = '系列:手记,Vue') => ({ post: { ...summary(slug, tags), content_md: '## 标题\n\n正文', updated_at: 1000 }, previous: summary('exact-newer'), next: summary('exact-older') })
async function settle() { await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }

function harness({ raw = null, blockedRead = false, blockedWrite = false, fetchPost = async slug => result(slug), fetchPosts = async () => ({ posts: [], hasMore: false }) } = {}) {
  const store = new Map(raw === null ? [] : [[key, raw]])
  const writes = [], reads = []
  let failedReads = 0, failedAccesses = 0
  const storage = {
    getItem(name) {
      reads.push(name)
      if (failedReads > 0) { failedReads--; throw new Error('transient read') }
      if (blockedRead) throw new Error('blocked')
      return store.get(name) ?? null
    },
    setItem(name, value) { if (blockedWrite) throw new Error('quota'); writes.push(value); store.set(name, value) },
  }
  const timers = new Map(), frames = new Map(), listeners = new Map(), mounted = [], unmounted = [], scrolls = []
  let sequence = 0
  const route = vue.reactive({ params: { slug: '' }, hash: '', query: {}, path: '/blog/' })
  let modalOpen = false
  const document = { fonts: { ready: Promise.resolve() }, body: {}, hidden: false, querySelector: () => modalOpen ? {} : null, getElementById: () => null }
  document.activeElement = document.body
  const window = {
    innerHeight: 800, scrollY: 0,
    get localStorage() {
      if (failedAccesses > 0) { failedAccesses--; throw new Error('transient storage getter') }
      return storage
    },
    setTimeout(fn) { const id = ++sequence; timers.set(id, fn); return id }, clearTimeout(id) { timers.delete(id) },
    requestAnimationFrame(fn) { const id = ++sequence; frames.set(id, fn); return id }, cancelAnimationFrame(id) { frames.delete(id) },
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn) },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); if (!listeners.get(type)?.size) listeners.delete(type) },
    scrollTo(options) { scrolls.push(options); window.scrollY = options.top }, matchMedia: () => ({ matches: true }),
  }
  window.storage = window.localStorage
  class KeyboardEvent { constructor(key, fields = {}) { Object.assign(this, { key }, fields) } }
  const globals = { window, document, AbortController, Date, KeyboardEvent }
  function evaluate(code, imports = {}) {
    const module = { exports: {} }
    vm.runInNewContext(code, { ...globals, module, exports: module.exports, require(id) {
      assert.ok(Object.hasOwn(imports, id), `Unexpected dependency ${id}`); return imports[id]
    } })
    return module.exports
  }
  const helpers = evaluate(transpile(helper))
  const component = evaluate(compiled, {
    vue: { ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) },
    'vue-router': { useRoute: () => route, useRouter: () => ({ replace: noop }) },
    'markdown-it/browser': MarkdownIt,
    '@/components/BlogReadingMode.vue': {},
    '@/lib/api': { fetchPost, fetchPosts, ApiError: class extends Error {} },
    '@/lib/markdown-image-size': { applyMarkdownImageDimensions },
    '@/lib/blog-recommendations': { rankLoadedBlogRecommendations: (current, posts) => posts.filter(item => item.slug !== current.slug && item.tags.split(',').some(tag => current.tags.split(',').map(value => value.trim()).includes(tag.trim()))).slice(0, 3).map(post => ({ post, reason: 'test' })) },
    '@/lib/blog-paragraph-anchor': { paragraphAnchorId }, '@/lib/blog-reading-memory': helpers,
    '@/lib/site-metadata': { articleMetadata: noop, errorMetadata: noop }, '@/lib/seo': { applyMetadata: noop },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs: vue.ref(new Set()), sessionOnly: vue.ref(false), toggleBookmark: noop }) },
    ...Object.fromEntries(['BlogReadingSettings', 'BlogArticleSearch', 'BlogPostTags', 'BlogBookmarkButton', 'BackTop', 'BlogPostInteractions', 'PageNav', 'Lightbox'].map(name => [`@/components/${name}.vue`, {}])),
  }).default
  const scope = vue.effectScope()
  const state = scope.run(() => component.setup({}, { expose: noop }))
  let rect = { top: 100, height: 2800, bottom: 2900 }
  const images = []
  const body = { getBoundingClientRect: () => rect, querySelectorAll: query => query === 'img' ? images : [], contains: () => false, isConnected: true }
  const renderer = vue.createRenderer({
    createElement: type => ({ type, props: {}, children: [], parent: null }),
    createText: text => ({ type: '#text', text, children: [], parent: null }),
    createComment: text => ({ type: '#comment', text, children: [], parent: null }),
    setText(node, text) { node.text = text },
    setElementText(node, text) { node.text = text; node.children = [] },
    parentNode: node => node.parent,
    nextSibling: node => { const siblings = node.parent?.children ?? []; return siblings[siblings.indexOf(node) + 1] ?? null },
    insert(node, parent, anchor = null) { if (node.parent) { const old = node.parent.children; old.splice(old.indexOf(node), 1) }; node.parent = parent; const index = anchor ? parent.children.indexOf(anchor) : -1; parent.children.splice(index < 0 ? parent.children.length : index, 0, node) },
    remove(node) { if (!node.parent) return; const siblings = node.parent.children; siblings.splice(siblings.indexOf(node), 1); node.parent = null },
    patchProp(node, name, _old, value) { node.props[name] = value },
  })
  const asideRoot = vue.markRaw({ type: 'root', children: [], parent: null })
  const asideApp = renderer.createApp({ setup: () => state, render: asideRender })
  asideApp.mount(asideRoot)
  const walk = (node, type) => [...(node.type === type ? [node] : []), ...(node.children ?? []).flatMap(child => walk(child, type))]
  const asideView = () => {
    const collect = node => node.type === '#comment' ? '' : `${node.text ?? ''}${(node.children ?? []).map(collect).join('')}`
    return { texts: collect(asideRoot), buttons: walk(asideRoot, 'button').map(button => ({ ...button, text: collect(button) })) }
  }
  let stopped = false
  return {
    state, route, helpers, store, storage, timers, frames, listeners, scrolls, writes, reads, images, window, document, KeyboardEvent, asideView,
    setBlockedRead(value) { blockedRead = value }, failNextReads(count = 1) { failedReads = count },
    failNextStorageAccess(count = 1) { failedAccesses = count }, setModal(value) { modalOpen = value },
    async navigate(slug) { route.params.slug = slug; route.path = `/blog/${slug}`; await settle(); state.markdownRef.value = body; await settle() },
    setRect(value) { rect = value },
    mount() { mounted.forEach(fn => fn()) },
    emit(type, event = {}) { for (const fn of listeners.get(type) ?? []) fn(event) },
    tickTimers() { const callbacks = [...timers.values()]; timers.clear(); callbacks.forEach(fn => fn()) },
    tickFrames() { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(fn => fn()) },
    stop() { if (stopped) return; stopped = true; unmounted.forEach(fn => fn()); asideApp.unmount(); scope.stop() },
  }
}
const memory = (slug = 'essay', ratio = .6) => JSON.stringify([[slug, { ratio, updatedAt: 1000 }]])
const checkpoint = (slug = 'essay', ratio = .6, updatedAt = 1000) => ({ raw: memory(slug, ratio), record: { ratio, updatedAt } })
const helpers = (() => {
  const module = { exports: {} }
  vm.runInNewContext(transpile(helper), { window: { localStorage: { getItem: () => null, setItem: noop } }, Date, module, exports: module.exports })
  return module.exports
})()

// Real helper runs separately in each VM, so memory and storage failures never leak across cases.
test('reading memory validates records, bounds count/serialized characters, copies values and isolates special slugs', () => {
  const h = harness({ raw: JSON.stringify([
    ['essay', { ratio: .6, updatedAt: 1000 }], ['bad', { ratio: 2, updatedAt: 1 }],
    ['future', { ratio: .4, updatedAt: 9e20 }], ['bad\u0000', { ratio: .4, updatedAt: 1 }],
    ['string', { ratio: '.5', updatedAt: 1 }], ['negative', { ratio: .5, updatedAt: -1 }],
  ]) })
  try {
    const record = h.helpers.readReadingMemory('essay').record
    assert.equal(record.ratio, .6); record.ratio = .1
    assert.equal(h.helpers.readReadingMemory('essay').record.ratio, .6)
    for (const slug of ['bad', 'future', 'bad\u0000', 'string', 'negative']) assert.equal(h.helpers.readReadingMemory(slug).record, null)
    for (let n = 0; n < 100; n++) h.helpers.writeReadingMemory(`${n}-${'"'.repeat(190)}`, .5)
    const saved = h.store.get(key)
    assert.ok(saved.length <= 20_000); assert.ok(JSON.parse(saved).length <= 60)
    for (const slug of ['__proto__', 'constructor']) { h.helpers.writeReadingMemory(slug, .3); assert.equal(h.helpers.readReadingMemory(slug).record.ratio, .3) }
    const before = h.store.get(key)
    for (const value of [NaN, Infinity, -1, 2]) h.helpers.writeReadingMemory('bad', value)
    assert.equal(h.store.get(key), before)
  } finally { h.stop() }
})

test('same-timestamp updates survive character-cap pruning in persistent and session-only stores', async () => {
  const { createReadingMemoryStore, MAX_READING_CHARACTERS } = await import('../src/lib/blog-reading-memory.ts')
  const equalTimestamp = { ratio: .5, updatedAt: 1000 }
  const longSlug = count => '"'.repeat(count)
  const entries = [
    ['target', equalTimestamp],
    ...Array.from({ length: 58 }, (_, index) => [`article-${String(index).padStart(2, '0')}-${longSlug(145)}`, equalTimestamp]),
    [`padding-${longSlug(176)}`, equalTimestamp],
  ]
  const original = JSON.stringify(entries)
  const updatedRecord = { ratio: .12345678901234567, updatedAt: 1000 }
  assert.equal(original.length, 19_985, 'fixture starts just below the serialized character limit')
  assert.equal(entries.length, 60)
  assert.ok(JSON.stringify(entries.map(([slug, record]) => [slug, slug === 'target' ? updatedRecord : record])).length > MAX_READING_CHARACTERS,
    'updating the existing ratio alone forces character-cap pruning')

  for (const mode of ['persistent', 'read-denied', 'quota']) {
    let raw = original
    let denyRead = false
    const writes = []
    const storage = {
      getItem() { if (denyRead) throw new Error('blocked'); return raw },
      setItem(_key, value) { if (mode === 'quota') throw new Error('quota'); raw = value; writes.push(value) },
    }
    const store = createReadingMemoryStore(() => storage, () => 5000)
    assert.equal(store.read('target').record.ratio, .5, `${mode}: load the valid bounded snapshot first`)
    denyRead = mode === 'read-denied'

    const sessionOnly = store.write('target', updatedRecord.ratio, { observedAt: updatedRecord.updatedAt })

    assert.equal(sessionOnly, mode !== 'persistent', mode)
    assert.equal(writes.length, mode === 'persistent' ? 1 : 0, mode)
    const exported = store.exported()
    const saved = exported.entries.map(({ slug, ratio, updatedAt }) => [slug, { ratio, updatedAt }])
    assert.ok(JSON.stringify(saved).length <= MAX_READING_CHARACTERS, mode)
    assert.equal(saved.length, 59, `${mode}: the oldest other entry is pruned to meet the character cap`)
    assert.equal(saved.at(-1)[0], 'target', `${mode}: the refreshed record is newest when timestamps tie`)
    assert.deepEqual(saved.at(-1)[1], updatedRecord, mode)
    assert.equal(store.read('target').record.ratio, updatedRecord.ratio, mode)
    assert.equal(saved.some(([slug]) => slug === `article-00-${longSlug(145)}`), false, mode)
    if (mode === 'persistent') {
      assert.deepEqual(JSON.parse(raw), saved)
      const reloaded = createReadingMemoryStore(() => storage, () => 5000)
      assert.deepEqual(reloaded.read('target').record, updatedRecord, 'a fresh store reads the saved update')
    } else {
      assert.equal(raw, original, `${mode}: fallback does not replace the persisted snapshot`)
    }
  }
})

test('refreshing an equal-timestamp record also protects it at the record-count cap', async () => {
  const { createReadingMemoryStore, MAX_READING_RECORDS } = await import('../src/lib/blog-reading-memory.ts')
  let raw = JSON.stringify(Array.from({ length: MAX_READING_RECORDS }, (_, index) => [
    `article-${index}`, { ratio: .5, updatedAt: 1000 },
  ]))
  const store = createReadingMemoryStore(() => ({
    getItem: () => raw,
    setItem(_key, value) { raw = value },
  }), () => 5000)

  store.write('article-0', .75, { observedAt: 1000 })
  store.write('new-article', .25, { observedAt: 1000 })

  const saved = JSON.parse(raw)
  assert.equal(saved.length, MAX_READING_RECORDS)
  assert.deepEqual(saved.slice(-2).map(([slug]) => slug), ['article-0', 'new-article'])
  assert.equal(store.read('article-0').record.ratio, .75)
  assert.equal(store.read('article-1').record, null, 'count bounding evicts the oldest other article')
})

test('corrupt, oversized and throwing storage retains bounded session reading positions', () => {
  for (const options of [{ raw: '{' }, { raw: '{}' }, { raw: 'x'.repeat(20001) }, { blockedRead: true }, { blockedWrite: true }]) {
    const h = harness(options)
    try {
      assert.equal(h.helpers.writeReadingMemory('essay', .75), true)
      assert.equal(h.helpers.readReadingMemory('essay').record.ratio, .75)
      assert.equal(h.helpers.readReadingMemory('essay').sessionOnly, true)
    } finally { h.stop() }
  }
})

test('tab-scoped reading stores rebase sequential writes and reject stale same-article observations', async () => {
  const originalWindow = globalThis.window
  const values = new Map()
  const storage = {
    getItem(name) { return values.get(name) ?? null },
    setItem(name, value) { values.set(name, String(value)) },
    removeItem(name) { values.delete(name) },
  }
  globalThis.window = { localStorage: storage }
  try {
    const tabA = await import('../src/lib/blog-reading-memory.ts?block97-tab-a')
    const tabB = await import('../src/lib/blog-reading-memory.ts?block97-tab-b')
    const observedA = tabA.readReadingMemory('essay')
    const observedB = tabB.readReadingMemory('essay')
    assert.equal(observedA.checkpoint.raw, null)
    assert.equal(observedB.checkpoint.raw, null)
    assert.equal(tabA.writeReadingMemory('essay', .8, { observedAt: Date.now(), checkpoint: observedA.checkpoint }), false)
    const firstRaw = storage.getItem(key)
    assert.equal(JSON.parse(firstRaw)[0][1].ratio, .8)

    const stale = tabB.writeReadingMemory('essay', .2, { observedAt: JSON.parse(firstRaw)[0][1].updatedAt - 1, checkpoint: observedB.checkpoint })
    assert.equal(stale, false)
    assert.equal(storage.getItem(key), firstRaw, 'stale buffered progress must not replace the newer same-article value')
    assert.equal(tabB.readReadingMemory('essay').record.ratio, .8, 'a rejected write adopts the current shared snapshot')

    const freshB = tabB.readReadingMemory('essay')
    assert.equal(tabB.writeReadingMemory('essay', .35, { observedAt: Date.now() + 1, checkpoint: freshB.checkpoint }), false)
    assert.equal(tabA.readReadingMemory('essay').record.ratio, .35)
    const backwards = tabA.readReadingMemory('essay')
    const backwardObserved = Date.now() + 10
    assert.equal(tabA.writeReadingMemory('essay', .15, { observedAt: backwardObserved, checkpoint: backwards.checkpoint }), false,
      'a later read can legitimately move backwards in the text')
    assert.equal(tabB.readReadingMemory('essay').record.ratio, .15)
  } finally {
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
  }
})

test('stale checkpoints preserve unrelated articles, but explicit clears cannot be undone by delayed flushes', async () => {
  const originalWindow = globalThis.window
  const values = new Map()
  const storage = { getItem: name => values.get(name) ?? null, setItem: (name, value) => values.set(name, String(value)), removeItem: name => values.delete(name) }
  globalThis.window = { localStorage: storage }
  try {
    const firstTab = await import('../src/lib/blog-reading-memory.ts?block97-other-a')
    const secondTab = await import('../src/lib/blog-reading-memory.ts?block97-other-b')
    const pending = firstTab.readReadingMemory('essay')
    const other = secondTab.readReadingMemory('another')
    secondTab.writeReadingMemory('another', .6, { observedAt: Date.now(), checkpoint: other.checkpoint })
    firstTab.writeReadingMemory('essay', .25, { observedAt: Date.now(), checkpoint: pending.checkpoint })
    const afterBoth = JSON.parse(storage.getItem(key))
    assert.deepEqual(afterBoth.map(([slug]) => slug).sort(), ['another', 'essay'])

    const beforeClear = firstTab.readReadingMemory('essay')
    storage.removeItem(key) // A different tab deliberately cleared the complete history.
    firstTab.writeReadingMemory('essay', .9, { observedAt: Date.now(), checkpoint: beforeClear.checkpoint })
    assert.equal(storage.getItem(key), null, 'a buffered pagehide write cannot resurrect a cleared history')
    assert.equal(firstTab.readReadingMemory('essay').record, null)
  } finally {
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
  }
})

test('legacy writes rebase from current storage instead of replacing the full stale module snapshot', async () => {
  const originalWindow = globalThis.window
  const values = new Map()
  const storage = { getItem: name => values.get(name) ?? null, setItem: (name, value) => values.set(name, String(value)) }
  globalThis.window = { localStorage: storage }
  try {
    const tabA = await import('../src/lib/blog-reading-memory.ts?block97-legacy-a')
    const tabB = await import('../src/lib/blog-reading-memory.ts?block97-legacy-b')
    tabA.readReadingMemory('essay')
    tabB.readReadingMemory('other')
    tabA.writeReadingMemory('essay', .4)
    tabB.writeReadingMemory('other', .7)
    assert.deepEqual(JSON.parse(storage.getItem(key)).map(([slug]) => slug).sort(), ['essay', 'other'])
  } finally {
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
  }
})

test('storage read failure degrades to bounded session-only writes and never overwrites recovered storage', async () => {
  const originalWindow = globalThis.window
  let stored = null
  let deny = true
  const storage = {
    getItem() { if (deny) throw new Error('private mode'); return stored },
    setItem(_name, value) { if (deny) throw new Error('private mode'); stored = String(value) },
  }
  globalThis.window = { localStorage: storage }
  try {
    const tab = await import('../src/lib/blog-reading-memory.ts?block97-denied')
    assert.equal(tab.writeReadingMemory('essay', .4), true)
    assert.equal(tab.readReadingMemory('essay').record.ratio, .4)
    deny = false
    assert.equal(tab.writeReadingMemory('other', .6), true, 'storage recovery does not silently migrate a session-only Map')
    assert.equal(stored, null)
    assert.equal(tab.readReadingMemory('essay').record.ratio, .4)
    assert.equal(tab.readReadingMemory('other').record.ratio, .6)
  } finally {
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
  }
})

test('explicit imports use current storage without resurrecting a removed tab snapshot, including equal timestamps', async () => {
  const { createReadingMemoryStore, encodeReadingMemoryExport } = await import('../src/lib/blog-reading-memory.ts')
  let raw = memory('removed', .7)
  let writes = 0
  const storage = {
    getItem: () => raw,
    setItem(_key, value) { raw = value; writes++ },
  }
  const store = createReadingMemoryStore(() => storage, () => 5000)
  assert.equal(store.read('removed').record.ratio, .7)
  raw = memory('current', .5)
  const bundle = encodeReadingMemoryExport([
    { slug: 'current', ratio: .9, updatedAt: 1000 },
    { slug: 'imported', ratio: .3, updatedAt: 2000 },
  ])
  assert.equal(store.importExport(bundle).applied, true)
  assert.deepEqual(JSON.parse(raw).map(([slug]) => slug), ['current', 'imported'])
  assert.equal(store.read('current').record.ratio, .5, 'equal import timestamp cannot replace the current stored position')
  assert.equal(store.read('removed').record, null)
  assert.equal(writes, 1)
  const exported = store.exported()
  exported.entries[0].ratio = .1
  assert.equal(store.read('current').record.ratio, .5, 'export callers cannot mutate the store')
})

test('validated duplicate records cannot crowd out distinct articles, and read-only storage errors can recover', async () => {
  const { createReadingMemoryStore } = await import('../src/lib/blog-reading-memory.ts')
  let raw = JSON.stringify([
    ['unique', { ratio: .2, updatedAt: 0 }],
    ...Array.from({ length: 80 }, (_, n) => ['duplicate', { ratio: n / 100, updatedAt: n + 1 }]),
  ])
  let deny = false
  const store = createReadingMemoryStore(() => ({
    getItem() { if (deny) throw new Error('transient'); return raw },
    setItem(_key, value) { raw = value },
  }), () => 5000)
  assert.equal(store.exported().entries.length, 2)
  assert.equal(store.read('duplicate').record.ratio, .79)
  assert.equal(store.read('unique').record.ratio, .2)
  deny = true
  assert.equal(store.read('unique').record.ratio, .2, 'a failed read keeps the last known usable snapshot')
  deny = false
  raw = memory('recovered', .6)
  assert.equal(store.read('unique').record, null)
  assert.equal(store.read('recovered').record.ratio, .6)
  assert.equal(store.read('recovered').sessionOnly, false)
})

test('multiline setext headings retain visible word boundaries in the outline and anchor', async () => {
  const h = harness({ fetchPost: async slug => ({ ...result(slug), post: {
    ...result(slug).post, content_md: 'First line\nSecond **line**\n-------------------\n\nBody',
  } }) })
  try {
    await h.navigate('multiline')
    const heading = h.state.renderedArticle.value.headings[0]
    assert.equal(heading.title, 'First line Second line')
    assert.equal(heading.id, 'first-line-second-line')
    assert.match(h.state.renderedArticle.value.html, /<h2 id="first-line-second-line"/)
  } finally { h.stop() }
})

test('compiled article reuses just one recent12 request for explicit series and preserves exact neighbors', async () => {
  const calls = []
  const candidates = [summary('essay'), summary('first'), summary('first'), summary('substring', '系列:手记续'), summary('ordinary', '手记'), summary('second'), ...Array.from({ length: 6 }, (_, i) => summary(`filler-${i}`, 'Other')), summary('outside')]
  const h = harness({ fetchPosts: async (...args) => { calls.push(args); return { posts: candidates, hasMore: true } } })
  try {
    await h.navigate('essay')
    assert.equal(calls.length, 1); assert.deepEqual(calls[0].slice(0, 2), [12, 0])
    assert.deepEqual(Array.from(h.state.seriesPosts.value, item => item.slug), candidates.slice(0, 12).map(item => item.slug))
    assert.equal(h.state.prevPost.value.slug, 'exact-newer'); assert.equal(h.state.nextPostNav.value.slug, 'exact-older')
    assert.match(source('src/components/BlogSeriesNavigation.vue'), /日期顺序不代表编辑章节顺序/)
    assert.doesNotMatch(article, /第\s*\{\{.*series/)
  } finally { h.stop() }
})

test('series-tagged articles retain existing ordinary same-topic recommendations', async () => {
  const h = harness({ fetchPosts: async () => ({ posts: [summary('topic', '系列:Other,Vue'), summary('series', '系列:手记')], hasMore: true }) })
  try {
    await h.navigate('essay')
    assert.deepEqual(Array.from(h.state.relatedPosts.value, item => item.slug), ['topic', 'series'])
    const template = parse(article).descriptor.template.content
    assert.match(template, /<section v-if="post && !loading" class="related-reading"/)
  } finally { h.stop() }
})

test('late series lookup is aborted and cannot leak into replacement or unmounted articles', async () => {
  const pending = deferred(), calls = []
  const h = harness({ fetchPosts: (_limit, _offset, signal) => { calls.push(signal); return calls.length === 1 ? pending.promise : Promise.resolve({ posts: [summary('current')], hasMore: true }) } })
  try {
    await h.navigate('old'); await h.navigate('new')
    assert.equal(calls[0].aborted, true)
    pending.resolve({ posts: [summary('stale')], hasMore: true }); await settle()
    assert.deepEqual(Array.from(h.state.seriesPosts.value, item => item.slug), ['current'])
    h.stop(); assert.equal(calls[1].aborted, true)
  } finally { h.stop() }
})

test('reading memory reports storage provenance without changing its persisted or exported shape', async () => {
  const { createReadingMemoryStore } = await import('../src/lib/blog-reading-memory.ts')
  let raw = memory('essay', .4)
  let denied = false
  let allowWrite = false
  const store = createReadingMemoryStore(() => ({
    getItem() { if (denied) throw new Error('blocked read'); return raw },
    setItem(_key, value) { if (!allowWrite) throw new Error('quota'); raw = value },
  }), () => 5000)
  const initial = store.read('essay')
  assert.equal(initial.source, 'storage')
  assert.deepEqual(Object.keys(JSON.parse(raw)[0][1]).sort(), ['ratio', 'updatedAt'])
  assert.deepEqual(Object.keys(store.exported().entries[0]).sort(), ['ratio', 'slug', 'updatedAt'])

  denied = true
  assert.equal(store.read('essay').source, 'unavailable', 'an old persisted record is not claimed as a current session fallback')
  assert.equal(store.write('session-only', .7, { observedAt: 2000 }), true, 'quota fallback keeps the new local sample usable')
  assert.equal(store.read('session-only').source, 'session')
  assert.equal(store.read('essay').source, 'unavailable', 'another article fallback must not bless the stale cached snapshot')
  const exported = store.exported()
  assert.ok(exported.entries.some(item => item.slug === 'essay'), 'the older entry remains available for explicit export, not silently deleted')
  const decision = store.read('essay')
  assert.equal(helpers.decideReadingRestoreRecord({ record: initial.record, source: 'session' }, decision).kind, 'unavailable')
  assert.equal(raw, memory('essay', .4), 'session-only writes never replace unreadable storage')
  store.write('essay', .55, { observedAt: 3000 })
  assert.equal(store.read('essay').source, 'session', 'a fresh local sample verifies only its own article')
})

test('explicit resume replaces pre-click throttled scroll work across image and font waits', async () => {
  const h = harness({ raw: memory('essay', .4) }), image = deferred(), font = deferred()
  try {
    h.mount(); await h.navigate('essay'); h.tickFrames()
    h.emit('wheel')
    h.setRect({ top: -1000, height: 2800, bottom: 1800 }); h.emit('scroll')
    assert.equal(h.timers.size, 1)
    h.images.push({ getBoundingClientRect: () => ({ top: 100 }), decode: () => image.promise })
    h.document.fonts.ready = font.promise
    const staleTimer = [...h.timers.values()][0]
    const pending = h.state.continueReading()
    assert.equal(h.scrolls.length, 0)
    staleTimer() // already dequeued callbacks must be harmless too
    assert.equal(h.writes.length, 0)
    h.tickTimers() // force the layout deadline as if image/font loading stalled
    image.resolve(); font.resolve(); await settle()
    h.tickFrames(); h.tickFrames(); await pending
    assert.equal(h.writes.length, 0, 'pre-click scrolling cannot replace the explicitly selected saved target')
    assert.equal(JSON.parse(h.store.get(key))[0][1].ratio, .4)
    assert.equal(h.scrolls.length, 1, 'the pending same-tab sample must not invalidate a valid explicit resume')
    assert.match(h.state.readingNotice.value, /版面定位到约 40%/)
    assert.equal(h.timers.size, 0)
  } finally { h.stop() }
})

test('a delayed clear event rebases to the currently recreated key instead of dropping a newer sample', async () => {
  const h = harness({ raw: memory('essay', .4) })
  try {
    h.mount(); await h.navigate('essay'); h.tickFrames()
    h.emit('wheel')
    h.setRect({ top: -1000, height: 2800, bottom: 1800 }); h.emit('scroll')
    assert.equal(h.timers.size, 1)
    // Another tab cleared the key, then recreated it before this delayed event ran.
    h.store.set(key, memory('essay', .3))
    h.emit('storage', { key, storageArea: h.storage, newValue: null })
    assert.equal(h.timers.size, 1, 'the clear event payload cannot cancel the pending local scroll')
    h.tickTimers()
    assert.equal(JSON.parse(h.store.get(key))[0][1].ratio, .5, 'rebased pending scroll preserves the current key while saving this tab')
    assert.deepEqual(JSON.parse(h.store.get(key)).map(([slug]) => slug), ['essay'])
  } finally { h.stop() }
})

test('clear then recreation without the pending unseen slug cannot resurrect pre-clear work', async () => {
  for (const eventKey of [key, null]) {
    const h = harness({ raw: memory('unrelated', .2) })
    try {
      h.mount(); await h.navigate('essay'); h.tickFrames()
      h.emit('wheel')
      h.setRect({ top: -1000, height: 2800, bottom: 1800 }); h.emit('scroll')
      const staleTimer = [...h.timers.values()][0]
      h.store.delete(key)
      const recreated = memory('new-article', .3)
      h.store.set(key, recreated)
      h.emit('storage', { key: eventKey, storageArea: h.storage, newValue: null })
      assert.equal(h.timers.size, 0, 'the observed clear invalidates a sample absent from recreated storage')
      staleTimer(); h.emit('pagehide'); h.tickTimers()
      assert.equal(h.store.get(key), recreated)
      assert.equal(h.writes.length, 0)
    } finally { h.stop() }
  }
})

test('a delayed clear keeps new unseen-article samples captured against already recreated bytes', async () => {
  const h = harness({ raw: memory('new-article', .3) })
  try {
    h.mount(); await h.navigate('essay'); h.tickFrames()
    h.emit('wheel')
    h.setRect({ top: -1000, height: 2800, bottom: 1800 }); h.emit('scroll')
    h.emit('storage', { key, storageArea: h.storage, newValue: null })
    assert.equal(h.timers.size, 1, 'current checkpoint bytes prove this is not a pre-recreation sample')
    h.tickTimers()
    assert.deepEqual(JSON.parse(h.store.get(key)).map(([slug]) => slug), ['new-article', 'essay'])
    assert.equal(h.helpers.readReadingMemory('essay').record.ratio, .5)
  } finally { h.stop() }
})

test('a current absent key still cancels a pre-clear sample, while an unreadable key stays session-only', async () => {
  const cleared = harness({ raw: memory('essay', .4) })
  try {
    cleared.mount(); await cleared.navigate('essay'); cleared.tickFrames()
    cleared.emit('wheel'); cleared.emit('scroll')
    cleared.store.delete(key)
    cleared.emit('storage', { key, storageArea: cleared.storage, newValue: null })
    assert.equal(cleared.timers.size, 0)
    assert.equal(cleared.state.rememberedReading.value, null)
    cleared.tickTimers()
    assert.equal(cleared.store.has(key), false)
    assert.equal(cleared.writes.length, 0)
  } finally { cleared.stop() }

  const unavailable = harness({ raw: memory('essay', .4), blockedWrite: true })
  try {
    unavailable.mount(); await unavailable.navigate('essay'); unavailable.tickFrames()
    unavailable.emit('wheel'); unavailable.setRect({ top: -1000, height: 2800, bottom: 1800 }); unavailable.emit('scroll'); unavailable.setBlockedRead(true)
    unavailable.emit('storage', { key, storageArea: unavailable.storage, newValue: null })
    assert.equal(unavailable.timers.size, 0, 'an unreadable key cancels rather than falsely persists an unverified delayed sample')
    unavailable.setBlockedRead(false)
    unavailable.tickTimers()
    assert.equal(unavailable.helpers.readReadingMemory('essay').record.ratio, .5)
    assert.equal(unavailable.helpers.readReadingMemory('essay').source, 'session')
    assert.equal(unavailable.state.readingSessionOnly.value, true)
    assert.equal(unavailable.store.get(key), memory('essay', .4), 'unreadable storage is never overwritten with the fallback sample')
  } finally { unavailable.stop() }
})

test('a one-time read failure during clear reconciliation never retries a persistent write', async () => {
  for (const eventKey of [key, null]) {
    const h = harness({ raw: memory('old-article', .2) })
    try {
      h.mount(); await h.navigate('essay'); h.tickFrames()
      h.emit('wheel'); h.setRect({ top: -1000, height: 2800, bottom: 1800 }); h.emit('scroll')
      const staleTimer = [...h.timers.values()][0]
      const recreated = memory('new-article', .3)
      h.store.delete(key); h.store.set(key, recreated)
      const readCount = h.reads.length
      h.failNextReads()
      h.emit('storage', { key: eventKey, storageArea: h.storage, newValue: null })
      assert.equal(h.reads.length, readCount + 1, 'the failed current read is not retried by session retention')
      assert.equal(h.timers.size, 0)
      assert.equal(h.helpers.readReadingMemory('essay').source, 'session')
      assert.equal(h.helpers.readReadingMemory('essay').record.ratio, .5)
      assert.equal(h.helpers.readReadingMemory('old-article').source, 'unavailable', 'unrelated cached records remain unverified')
      staleTimer(); h.emit('pagehide'); h.tickTimers()
      assert.equal(h.writes.length, 0)
      assert.equal(h.store.get(key), recreated, 'pre-clear work cannot be persisted after the one-time failure recovers')
      h.emit('pageshow'); h.emit('wheel'); h.emit('scroll'); h.tickTimers()
      assert.equal(h.writes.length, 0, 'later samples remain session-only instead of replaying recovered storage')
      assert.equal(h.store.get(key), recreated)
    } finally { h.stop() }
  }
})

test('a failing localStorage getter also cancels the pre-event persistent throttle', async () => {
  const h = harness({ raw: memory('old-article', .2) })
  try {
    h.mount(); await h.navigate('essay'); h.tickFrames()
    h.emit('wheel'); h.setRect({ top: -1000, height: 2800, bottom: 1800 }); h.emit('scroll')
    const staleTimer = [...h.timers.values()][0]
    const recreated = memory('new-article', .3)
    h.store.set(key, recreated)
    const readCount = h.reads.length
    h.failNextStorageAccess()
    h.emit('storage', { key: null, storageArea: h.storage, newValue: null })
    assert.equal(h.reads.length, readCount, 'fallback cannot retry either the getter or getItem')
    assert.equal(h.timers.size, 0)
    staleTimer(); h.emit('pagehide'); h.tickTimers()
    assert.equal(h.writes.length, 0)
    assert.equal(h.store.get(key), recreated)
    assert.equal(h.helpers.readReadingMemory('essay').source, 'session')
    assert.equal(h.helpers.readReadingMemory('essay').record.ratio, .5)
    assert.equal(h.helpers.readReadingMemory('old-article').source, 'unavailable')
  } finally { h.stop() }
})

test('explicit session retention never opens storage and remains validated, ordered and bounded', async () => {
  const { createReadingMemoryStore, MAX_READING_RECORDS, MAX_READING_CHARACTERS } = await import('../src/lib/blog-reading-memory.ts')
  let accessCount = 0
  const store = createReadingMemoryStore(() => { accessCount++; throw new Error('must not open storage') }, () => 5000)
  assert.equal(store.retainSessionOnly('', .5), false, 'invalid input does not change provenance')
  assert.equal(store.retainSessionOnly('essay', 2), false)
  assert.equal(store.retainSessionOnly('essay', .5, { observedAt: 9e20 }), false)
  for (let index = 0; index < 80; index++) {
    assert.equal(store.retainSessionOnly(`article-${index}-${'x'.repeat(180)}`, .5, { observedAt: 1000 }), true)
  }
  store.retainSessionOnly('essay', .7, { observedAt: 2000 })
  store.retainSessionOnly('essay', .1, { observedAt: 1000 })
  const exported = store.exported()
  assert.equal(accessCount, 0, 'neither retention nor later reads retry a recovered storage getter')
  assert.equal(store.read('essay').source, 'session')
  assert.equal(store.read('essay').record.ratio, .7, 'late local work cannot replace a newer sample')
  assert.ok(exported.entries.length <= MAX_READING_RECORDS)
  assert.ok(JSON.stringify(exported.entries.map(({ slug, ...record }) => [slug, record])).length <= MAX_READING_CHARACTERS)
  assert.equal(exported.entries.at(-1).slug, 'essay')
  assert.deepEqual(Object.keys(exported.entries.at(-1)).sort(), ['ratio', 'slug', 'updatedAt'])
})

test('explicit continuation stays available for a legitimate session-only position', async () => {
  const h = harness({ blockedRead: true, blockedWrite: true })
  try {
    h.mount(); await h.navigate('essay'); h.tickFrames()
    h.emit('wheel'); h.setRect({ top: -1000, height: 2800, bottom: 1800 }); h.emit('scroll'); h.emit('pagehide')
    const position = h.helpers.readReadingMemory('essay')
    assert.equal(position.source, 'session'); assert.equal(position.record.ratio, .5)
    h.window.scrollY = 100
    h.setRect({ top: 100, height: 2800, bottom: 2900 })
    const pending = h.state.continueReading()
    await settle(); h.tickFrames(); h.tickFrames(); await pending
    assert.equal(h.scrolls.length, 1, 'session-only reading remains eligible for explicit resume')
    assert.equal(h.scrolls[0].top, 1200)
    assert.match(h.state.readingNotice.value, /版面定位到约 50%/)
    assert.equal(h.state.readingSessionOnly.value, true)
  } finally { h.stop() }
})

test('explicit continuation distinguishes a confirmed removal from unreadable storage', async () => {
  const h = harness({ raw: memory('essay', .4) })
  try {
    h.mount(); await h.navigate('essay'); h.tickFrames()
    h.store.delete(key)
    await h.state.continueReading()
    assert.equal(h.scrolls.length, 0)
    assert.equal(h.state.rememberedReading.value, null)
    assert.match(h.state.readingNotice.value, /已清除/)
  } finally { h.stop() }
})

test('restore ownership rejects hash, hidden/modal, body, slug and navigation changes after layout settles', async () => {
  for (const mutation of ['hash', 'hidden', 'modal', 'body', 'slug', 'query']) {
    const h = harness({ raw: memory('essay', .4) }), decode = deferred()
    try {
      h.mount(); await h.navigate('essay'); h.tickFrames()
      h.images.push({ getBoundingClientRect: () => ({ top: 100 }), decode: () => decode.promise })
      const pending = h.state.continueReading()
      if (mutation === 'hash') h.route.hash = '#heading'
      if (mutation === 'hidden') h.document.hidden = true
      if (mutation === 'modal') h.setModal(true)
      if (mutation === 'body') h.state.markdownRef.value = undefined
      if (mutation === 'slug') await h.navigate('replacement')
      if (mutation === 'query') h.route.query = { find: 'word' }
      decode.resolve(); await settle(); h.tickFrames(); h.tickFrames(); await pending
      assert.equal(h.scrolls.length, 0, mutation)
      assert.equal(h.state.restoringReading.value, false)
      assert.equal(h.timers.size, 0, 'layout deadlines are cleaned even without a visibility event')
    } finally { h.stop() }
  }
})

test('an unreadable storage event hides cached resume data and a later healthy event restores it', async () => {
  const h = harness({ raw: memory('essay', .4) })
  try {
    h.mount(); await h.navigate('essay'); h.tickFrames()
    h.setBlockedRead(true)
    h.emit('storage', { key, storageArea: h.window.localStorage, newValue: null })
    await settle()
    assert.equal(h.state.readingPositionUnavailable.value, true)
    assert.equal(h.state.rememberedReading.value.ratio, .4, 'cached data remains available to export but not the rendered resume offer')
    assert.doesNotMatch(h.asideView().texts, /正文约 40%/)
    assert.match(h.asideView().texts, /暂时无法读取当前浏览器中的阅读位置/)
    assert.doesNotMatch(h.asideView().texts, /开始滚动阅读后记录/)
    assert.equal(h.asideView().buttons.length, 1)
    assert.equal(h.asideView().buttons[0].text, '重试读取本机位置')
    await h.state.continueReading()
    assert.match(h.state.readingNotice.value, /暂时无法读取本机阅读位置/)
    h.setBlockedRead(false)
    h.emit('storage', { key, storageArea: h.window.localStorage, newValue: memory('essay', .8) })
    await settle()
    assert.equal(h.state.readingPositionUnavailable.value, false)
    assert.equal(h.state.rememberedReading.value.ratio, .4)
    assert.equal(h.state.readingNotice.value, '', 'healthy storage recovery clears the stale read-error notice')
    assert.equal(h.asideView().buttons.length, 1)
    assert.equal(h.asideView().buttons[0].text, '继续上次阅读')
    assert.equal(h.scrolls.length, 0, 'recovery refreshes only the offer')
  } finally { h.stop() }
})

test('storage events refresh the resume offer, ignore irrelevant keys, and never move the reader automatically', async () => {
  const h = harness({ raw: memory('essay', .4) })
  try {
    h.mount(); await h.navigate('essay'); h.tickFrames()
    assert.equal(h.state.rememberedReading.value.ratio, .4)
    h.store.set(key, JSON.stringify([['essay', { ratio: .55, updatedAt: Date.now() }]]))
    h.emit('storage', { key: 'unrelated', storageArea: h.window.localStorage, newValue: null })
    assert.equal(h.state.rememberedReading.value.ratio, .4, 'unrelated storage keys must be ignored')
    const pendingImage = deferred()
    h.images.push({ getBoundingClientRect: () => ({ top: 100 }), loading: 'lazy', decode: () => pendingImage.promise })
    const restore = h.state.continueReading()
    assert.equal(h.scrolls.length, 0)
    const newer = JSON.stringify([['essay', { ratio: .8, updatedAt: Date.now() + 10 }]])
    h.store.set(key, newer)
    h.emit('storage', { key, storageArea: h.window.localStorage, newValue: 'intentionally stale event payload' })
    assert.equal(h.state.rememberedReading.value.ratio, .8)
    assert.equal(h.state.restoringReading.value, false)
    pendingImage.resolve(); await settle(); h.tickFrames(); await restore
    assert.equal(h.scrolls.length, 0, 'cross-tab synchronization is never an automatic restore')
    assert.equal(h.writes.length, 0)
  } finally { h.stop() }
})

test('resume revalidates changed or removed targets even before queued storage events arrive', async () => {
  for (const replacement of [null, memory('essay', .2)]) {
    const h = harness({ raw: memory('essay', .4) }), decode = deferred()
    try {
      h.mount(); await h.navigate('essay'); h.tickFrames()
      h.images.push({ getBoundingClientRect: () => ({ top: 100 }), decode: () => decode.promise })
      const pending = h.state.continueReading()
      h.store.set(key, replacement)
      decode.resolve(); await settle(); h.tickFrames(); h.tickFrames(); await pending
      assert.equal(h.scrolls.length, 0, 'layout completion must not use the stale click target')
      assert.equal(h.state.rememberedReading.value?.ratio ?? null, replacement === null ? null : .2)
      assert.match(h.state.readingNotice.value, replacement === null ? /已清除/ : /位置已变化/)
      assert.equal(h.state.restoringReading.value, false)
      assert.equal(h.writes.length, 0)
    } finally { h.stop() }
  }
})

test('visibility and bfcache returns refresh quietly and require new input before saving restored scroll', async () => {
  const h = harness({ raw: memory('essay', .4) })
  try {
    h.mount(); await h.navigate('essay'); h.tickFrames()
    h.emit('wheel'); h.emit('scroll')
    h.document.hidden = true; h.emit('visibilitychange')
    const writes = h.writes.length
    h.store.set(key, memory('essay', .75))
    h.document.hidden = false; h.emit('visibilitychange')
    assert.equal(h.state.rememberedReading.value.ratio, .75)
    h.emit('scroll'); h.tickTimers()
    assert.equal(h.writes.length, writes)
    h.emit('wheel'); h.emit('scroll'); h.tickTimers()
    assert.equal(h.writes.length, writes + 1)
    h.store.set(key, memory('essay', .6)); h.emit('pageshow', { persisted: true })
    assert.equal(h.state.rememberedReading.value.ratio, .6)
    h.emit('scroll'); h.tickTimers()
    assert.equal(h.writes.length, writes + 1)
    assert.equal(h.scrolls.length, 0)
  } finally { h.stop() }
})

test('a storage clear drops every pending flush so it cannot resurrect any article history', async () => {
  const h = harness()
  try {
    h.mount(); await h.navigate('essay'); h.tickFrames()
    h.emit('wheel'); h.emit('scroll')
    assert.equal(h.timers.size, 1)
    h.store.set(key, null)
    h.emit('storage', { key, storageArea: h.storage, newValue: null })
    assert.equal(h.timers.size, 0)
    h.emit('pagehide')
    h.tickTimers()
    assert.equal(h.store.get(key), null)
    assert.equal(h.writes.length, 0)
  } finally { h.stop() }
})

test('pagehide delayed samples rebase unrelated changes and do not overwrite a newer same-article read', async () => {
  const h = harness()
  try {
    h.mount(); await h.navigate('essay'); h.tickFrames()
    h.emit('wheel')
    h.setRect({ top: -560, height: 2800, bottom: 2240 }); h.emit('scroll')
    const sampledAt = Date.now()
    h.store.set(key, JSON.stringify([
      ['another-article', { ratio: .3, updatedAt: sampledAt + 10 }],
      ['essay', { ratio: .75, updatedAt: sampledAt + 10 }],
    ]))
    h.emit('pagehide')
    const saved = JSON.parse(h.store.get(key))
    assert.deepEqual(saved.map(([slug]) => slug).sort(), ['another-article', 'essay'])
    assert.equal(saved.find(([slug]) => slug === 'essay')[1].ratio, .75)
    assert.equal(h.helpers.readReadingMemory('another-article').record.ratio, .3)
  } finally { h.stop() }
})

test('saved position never scrolls automatically, router/hash/layout scrolls never erase it, and leave/error preserves it', async () => {
  const h = harness({ raw: memory(), fetchPost: async slug => { if (slug === 'failed') throw new Error('503'); return result(slug) } })
  try {
    h.mount(); await h.navigate('essay')
    assert.equal(h.state.rememberedReading.value.ratio, .6)
    h.emit('scroll'); h.tickFrames(); h.tickTimers()
    assert.equal(h.scrolls.length, 0); assert.equal(h.writes.length, 0)
    h.route.hash = '#title'; await settle(); await h.state.continueReading()
    assert.equal(h.scrolls.length, 0); assert.equal(h.timers.size, 0)
    await h.navigate('failed'); h.stop()
    assert.equal(h.helpers.readReadingMemory('essay').record.ratio, .6)
    assert.equal(h.writes.length, 0)
    assert.equal(h.listeners.size, 0); assert.equal(h.frames.size, 0)
  } finally { h.stop() }
})

test('explicit continue waits for image decode and fonts, remeasures body after layout and does not use page height', async () => {
  const h = harness({ raw: memory() }), image = deferred(), font = deferred()
  try {
    h.mount(); await h.navigate('essay'); h.tickFrames()
    h.images.push({ getBoundingClientRect: () => ({ top: 200 }), loading: 'lazy', decode: () => image.promise })
    h.images.push({ getBoundingClientRect: () => ({ top: 10000 }), loading: 'lazy', decode: () => { assert.fail('image below target must stay lazy') } })
    h.document.fonts.ready = font.promise
    const pending = h.state.continueReading()
    assert.equal(h.images[0].loading, 'eager'); assert.equal(h.scrolls.length, 0)
    image.resolve(); await settle(); h.tickFrames(); assert.equal(h.scrolls.length, 0)
    font.resolve(); await settle()
    h.window.scrollY = 500
    h.setRect({ top: 150, height: 3800, bottom: 3950 })
    h.tickFrames(); h.tickFrames(); await pending
    assert.equal(h.scrolls[0].top, 500 + 150 + 3000 * .6)
    assert.equal(h.scrolls[0].behavior, 'instant')
    assert.equal(h.state.restoringReading.value, false); assert.equal(h.timers.size, 0)
    assert.match(h.state.readingNotice.value, /版面定位到约 60%/)
  } finally { h.stop() }
})

test('restore cancels on hash, slug, user input, body replacement and unmount, disposing frames/deadlines', async () => {
  for (const action of ['hash', 'slug', 'input', 'scroll', 'hidden', 'body', 'unmount']) {
    const h = harness({ raw: memory() }), decode = deferred()
    try {
      h.mount(); await h.navigate('essay'); h.tickFrames()
      h.images.push({ getBoundingClientRect: () => ({ top: 200 }), decode: () => decode.promise })
      const pending = h.state.continueReading()
      if (action === 'hash') { h.route.hash = '#heading'; await settle() }
      if (action === 'slug') await h.navigate('another')
      if (action === 'input') h.emit('wheel')
      if (action === 'scroll') h.emit('scroll')
      if (action === 'hidden') { h.document.hidden = true; h.emit('visibilitychange') }
      if (action === 'body') { h.state.markdownRef.value = undefined; await settle() }
      if (action === 'unmount') h.stop()
      assert.equal(h.timers.size, 0)
      decode.resolve(); await settle(); h.tickFrames(); h.tickFrames(); await pending
      assert.equal(h.scrolls.length, 0, action)
      assert.equal(h.state.restoringReading.value, false)
      assert.equal(h.writes.length, 0)
    } finally { h.stop() }
  }
})

test('layout deadline permits explicit restore with stalled images, and abort during frames cancels every task', async () => {
  const h = harness({ raw: memory() })
  try {
    h.mount(); await h.navigate('essay'); h.tickFrames()
    h.images.push({ getBoundingClientRect: () => ({ top: 200 }), decode: () => new Promise(noop) })
    const pending = h.state.continueReading()
    h.tickTimers(); h.tickFrames(); h.tickFrames(); await pending
    assert.equal(h.scrolls.length, 1)
    h.images.length = 0
    const cancelled = h.state.continueReading(); await settle()
    assert.equal(h.frames.size > 0, true)
    h.stop(); await cancelled
    assert.equal(h.frames.size, 0); assert.equal(h.timers.size, 0); assert.equal(h.listeners.size, 0)
    assert.equal(h.scrolls.length, 1)
  } finally { h.stop() }
})

test('reading offer distinguishes unavailable from empty and exposes retry through the native button', async () => {
  const unavailable = harness()
  try {
    unavailable.helpers.readReadingMemory('another-article')
    unavailable.setBlockedRead(true)
    await unavailable.navigate('essay')
    assert.equal(unavailable.state.readingPositionUnavailable.value, true)
    assert.equal(unavailable.state.rememberedReading.value, null)
    assert.match(unavailable.asideView().texts, /暂时无法读取当前浏览器中的阅读位置/)
    assert.doesNotMatch(unavailable.asideView().texts, /开始滚动阅读后记录/)
    assert.equal(unavailable.asideView().buttons.length, 1, 'unavailable state has only its retry action')
    const retry = unavailable.asideView().buttons.find(button => button.text === '重试读取本机位置')
    assert.ok(retry, 'the unavailable state offers a rendered retry control')
    assert.equal(retry.props.type, 'button')
    assert.equal(retry.props.class, 'continue-reading')
    assert.match(article, /\.continue-reading:focus-visible\s*\{[^}]*outline:\s*2px solid/s, 'the native retry button keeps a visible keyboard focus indicator')
    assert.equal(typeof retry.props.onClick, 'function')
    assert.equal(unavailable.writes.length, 0)
    unavailable.setBlockedRead(false)
    retry.props.onClick()
    await settle()
    assert.equal(unavailable.state.readingPositionUnavailable.value, false)
    assert.match(unavailable.asideView().texts, /开始滚动阅读后记录/)
    assert.equal(unavailable.asideView().buttons.length, 0, 'confirmed empty storage does not offer resume')
    assert.equal(unavailable.writes.length, 0, 'retry reads only')
  } finally { unavailable.stop() }

  const cached = harness({ raw: memory('essay', .4) })
  try {
    assert.equal(cached.helpers.readReadingMemory('essay').source, 'storage', 'prime a previously usable snapshot')
    cached.setBlockedRead(true)
    await cached.navigate('essay')
    assert.equal(cached.state.readingPositionUnavailable.value, true)
    assert.equal(cached.state.rememberedReading.value.ratio, .4, 'last-known record remains available for exports but is hidden from the resume offer while unavailable')
    const retry = cached.asideView().buttons.find(button => button.text === '重试读取本机位置')
    assert.ok(retry)
    cached.setBlockedRead(false)
    retry.props.onClick()
    await settle()
    assert.equal(cached.state.readingPositionUnavailable.value, false)
    assert.match(cached.asideView().texts, /正文约 40%/)
    const resume = cached.asideView().buttons.find(button => button.text === '继续上次阅读')
    assert.ok(resume, 'successful retry reveals the existing explicit resume action')
    assert.equal(resume.props.type, 'button')
    assert.equal(typeof resume.props.onClick, 'function')
    assert.equal(cached.writes.length, 0)
  } finally { cached.stop() }
})

test('the first saved sample updates the existing resume offer for persistent and session-only positions', async () => {
  for (const blockedWrite of [false, true]) {
    const h = harness({ blockedWrite })
    try {
      h.mount(); await h.navigate('essay'); h.tickFrames()
      assert.match(h.asideView().texts, /开始滚动阅读后记录/)
      assert.equal(h.asideView().buttons.length, 0)
      h.emit('wheel')
      h.setRect({ top: -1000, height: 2800, bottom: 1800 }); h.emit('scroll')
      h.tickTimers(); await settle()
      assert.equal(h.state.rememberedReading.value.ratio, .5)
      assert.equal(h.state.readingSessionOnly.value, blockedWrite)
      assert.match(h.asideView().texts, /正文约 50%/)
      if (blockedWrite) assert.match(h.asideView().texts, /仅在本次会话保留/)
      else assert.doesNotMatch(h.asideView().texts, /仅在本次会话保留/)
      assert.equal(h.asideView().buttons.length, 1)
      const resume = h.asideView().buttons.find(button => button.text === '继续上次阅读')
      assert.ok(resume, 'the current saved offer exposes the existing native continuation button')
      assert.equal(resume.props.type, 'button')
      assert.equal(typeof resume.props.onClick, 'function')
      assert.equal(h.scrolls.length, 0, 'saving does not implicitly continue reading')
      h.route.hash = '#heading'; await settle()
      assert.equal(h.asideView().buttons[0].props.disabled, true, 'an explicit anchor still takes priority')
      h.route.hash = ''; await settle()
      const pending = h.asideView().buttons[0].props.onClick()
      await settle(); h.tickFrames(); h.tickFrames(); await pending
      assert.equal(h.scrolls.length, 1)
      assert.equal(h.writes.length, blockedWrite ? 0 : 1, 'explicit resume does not add a persistent write')
    } finally { h.stop() }
  }
})

test('a saved-sample refresh adopts a newer position or removal instead of displaying the attempted sample', async () => {
  for (const newer of [null, JSON.stringify([['essay', { ratio: .8, updatedAt: Date.now() + 1000 }]])]) {
    const h = harness({ raw: memory('essay', .4) })
    try {
      h.mount(); await h.navigate('essay'); h.tickFrames()
      h.emit('wheel')
      h.setRect({ top: -1000, height: 2800, bottom: 1800 }); h.emit('scroll')
      if (newer === null) h.store.delete(key)
      else h.store.set(key, newer)
      h.tickTimers(); await settle()
      assert.equal(h.writes.length, 0, 'a stale sample cannot undo the competing change')
      assert.equal(h.scrolls.length, 0)
      if (newer === null) {
        assert.equal(h.state.rememberedReading.value, null)
        assert.equal(h.asideView().buttons.length, 0)
        assert.match(h.asideView().texts, /开始滚动阅读后记录/)
      } else {
        assert.equal(h.state.rememberedReading.value.ratio, .8)
        assert.match(h.asideView().texts, /正文约 80%/)
        assert.equal(h.asideView().buttons.length, 1)
      }
      assert.doesNotMatch(h.asideView().texts, /正文约 50%/)
    } finally { h.stop() }
  }
})

test('user-driven scroll writes are throttled, body-relative, flushed by pagehide/slug/disposal and storage failure stays usable', async () => {
  const h = harness({ blockedWrite: true })
  try {
    h.mount(); await h.navigate('essay'); h.tickFrames()
    h.emit('keydown', new h.KeyboardEvent('ArrowDown', { isComposing: true }))
    h.emit('scroll'); assert.equal(h.timers.size, 0)
    h.emit('wheel')
    h.setRect({ top: -400, height: 2800, bottom: 2400 })
    for (let i = 0; i < 20; i++) h.emit('scroll')
    assert.equal(h.timers.size, 1)
    h.setRect({ top: -800, height: 2800, bottom: 2000 }); h.emit('scroll')
    h.tickTimers()
    assert.equal(h.helpers.readReadingMemory('essay').record.ratio, .4)
    assert.equal(h.state.readingSessionOnly.value, true)
    h.setRect({ top: -1000, height: 2800, bottom: 1800 }); h.emit('scroll'); h.emit('pagehide')
    assert.equal(h.helpers.readReadingMemory('essay').record.ratio, .5)
    h.emit('pageshow', { persisted: true })
    h.emit('scroll'); assert.equal(h.timers.size, 0, 'bfcache restoration itself is not a reading observation')
    h.emit('wheel')
    h.setRect({ top: -1200, height: 2800, bottom: 1600 }); h.emit('scroll'); await h.navigate('next')
    assert.equal(h.helpers.readReadingMemory('essay').record.ratio, .6, 'leaving the article flushes its latest delayed sample')
    h.emit('scroll'); assert.equal(h.timers.size, 0, 'new slug is not tracked until new user input')
    h.emit('touchstart'); h.setRect({ top: -600, height: 2800, bottom: 2200 }); h.emit('scroll'); h.stop()
    assert.equal(h.helpers.readReadingMemory('next').record.ratio, .3)
    assert.equal(h.timers.size, 0); assert.equal(h.frames.size, 0); assert.equal(h.listeners.size, 0)
  } finally { h.stop() }
})
