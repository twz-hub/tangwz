import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import vm from 'node:vm'
import * as vue from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import {
  createQueueStore, decodeQueue, encodeQueue, queueKey, queueLimit,
} from '../src/lib/blog-reading-queue.ts'
import {
  BLOG_OFFLINE_STORAGE_KEY, indexBlogOfflineArticles, saveBlogOfflineArticle,
} from '../src/lib/blog-offline-storage.ts'
import {
  BLOG_READING_PREFERENCES_KEY,
  createBlogReadingPreferencesStore,
  parseBlogReadingPreferences,
} from '../src/lib/blog-reading-preferences.ts'
import {
  decodeReadingMemoryExport, encodeReadingMemoryExport, importReadingMemoryExport,
  readReadingMemoryExport, READING_MEMORY_EXPORT_FORMAT, READING_MEMORY_KEY, writeReadingMemory,
} from '../src/lib/blog-reading-memory.ts'
import * as searchFilters from '../src/lib/blog-search-filters.ts'
import * as queueTrends from '../src/lib/blog-queue-tag-trends.ts'
import * as batchHistory from '../src/lib/local-batch-history.ts'

const origin = 'https://www.tangwz.cn'
const now = Date.now()
function localStorage(initial = {}) {
  const values = new Map(Object.entries(initial))
  return {
    values,
    getItem(key) { return values.get(key) ?? null },
    setItem(key, value) { values.set(key, value) },
    removeItem(key) { values.delete(key) },
  }
}

test('reading queue rejects malformed imports, bounds the list, and detects cross-tab write conflicts', () => {
  const storage = localStorage()
  const store = createQueueStore(() => storage)
  assert.deepEqual(store.read(), { items: [], sessionOnly: false })
  const first = { slug: 'first-post', title: '第一篇' }
  const second = { slug: 'second-post', title: '第二篇' }
  assert.equal(store.write([first, second]).items.length, 2)
  assert.deepEqual(decodeQueue(encodeQueue([first, second])), [first, second])
  assert.equal(JSON.parse(storage.getItem(queueKey)).items.length, 2)
  storage.setItem(queueKey, encodeQueue([{ slug: 'elsewhere', title: '另一个标签页' }]))
  const conflict = store.write([first])
  assert.equal(conflict.conflict, true)
  assert.deepEqual(conflict.items.map(item => item.slug), ['elsewhere'])
  assert.throws(() => decodeQueue(JSON.stringify({ format: 'tangwz-reading-queue', version: 1, items: [{ slug: '../escape', title: 'bad' }] })))
  assert.throws(() => decodeQueue('x'.repeat(40_001)))
  assert.equal(queueLimit, 30)
  const denied = createQueueStore(() => ({ getItem() { throw Error('private') }, setItem() { throw Error('private') } }))
  denied.read()
  assert.equal(denied.write([first]).sessionOnly, true)
})

test('offline full-text projection includes only valid unexpired Markdown and strips image data', () => {
  const storage = localStorage()
  const article = (slug, content) => ({ slug, title: slug, author: 'Tangwz', created_at: now - 100,
    content_md: content })
  saveBlogOfflineArticle(storage, origin, article('valid', '# Quiet Harbor\\n\\nneedle word'), now)
  saveBlogOfflineArticle(storage, origin, article('image', '![private](data:image/png;base64,NOT_SEARCHABLE_SECRET)'), now + 1)
  saveBlogOfflineArticle(storage, origin, article('expired', 'expired needle'), now + 2)
  const envelope = JSON.parse(storage.getItem(BLOG_OFFLINE_STORAGE_KEY))
  const expired = envelope.entries.find(entry => entry.article.slug === 'expired')
  expired.savedAt = now - 30 * 86_400_000 - 1
  expired.expiresAt = expired.savedAt + 30 * 86_400_000
  storage.setItem(BLOG_OFFLINE_STORAGE_KEY, JSON.stringify(envelope))
  const index = indexBlogOfflineArticles(storage, origin, now + 2)
  assert.deepEqual(index.map(row => row.slug), ['image', 'valid'])
  assert.equal(index.find(row => row.slug === 'valid').text.includes('needle'), true)
  assert.equal(index.find(row => row.slug === 'image').text.includes('not_searchable_secret'), false)
  assert.equal(storage.getItem(BLOG_OFFLINE_STORAGE_KEY) !== null, true)
})

test('reading-position exports validate bounded metadata and merge without replacing newer progress', () => {
  const originalWindow = globalThis.window
  globalThis.window = { localStorage: localStorage() }
  try {
    const imported = [{ slug: 'imported-post', ratio: 0.4, updatedAt: now - 5_000 }]
    const raw = encodeReadingMemoryExport(imported)
    assert.deepEqual(decodeReadingMemoryExport(raw), imported)
    assert.throws(() => decodeReadingMemoryExport(JSON.stringify({ format: READING_MEMORY_EXPORT_FORMAT, version: 1, entries: [{ slug: '.', ratio: 0.2, updatedAt: now }] })))
    assert.throws(() => decodeReadingMemoryExport('x'.repeat(40_001)))
    assert.equal(importReadingMemoryExport(raw).recordCount, 1)
    assert.equal(writeReadingMemory('imported-post', 0.8), false)
    const newer = readReadingMemoryExport().entries[0]
    assert.ok(newer.updatedAt > imported[0].updatedAt)
    const second = encodeReadingMemoryExport([
      imported[0], { slug: 'another-post', ratio: 0.7, updatedAt: now - 2_000 },
    ])
    const result = importReadingMemoryExport(second)
    assert.equal(result.imported, 2)
    assert.equal(result.recordCount, 2)
    const snapshot = readReadingMemoryExport().entries
    assert.equal(snapshot.find(item => item.slug === 'imported-post').ratio, 0.8)
    assert.equal(snapshot.find(item => item.slug === 'another-post').ratio, 0.7)
    assert.deepEqual(Object.keys(JSON.parse(encodeReadingMemoryExport(snapshot))), ['format', 'version', 'entries'])
  } finally {
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
  }
})

test('reading-position import merges the latest cross-tab value before writing', async () => {
  const originalWindow = globalThis.window
  const key = READING_MEMORY_KEY
  const original = [['known-post', { ratio: 0.1, updatedAt: now - 5_000 }]]
  const storage = localStorage({ [key]: JSON.stringify(original) })
  globalThis.window = { localStorage: storage }
  try {
    const isolated = await import('../src/lib/blog-reading-memory.ts?block72-cas')
    isolated.readReadingMemoryExport()
    const newer = [['known-post', { ratio: 0.85, updatedAt: now - 1_000 }]]
    storage.setItem(key, JSON.stringify(newer)) // Simulate a different tab advancing progress.
    const incoming = encodeReadingMemoryExport([{ slug: 'known-post', ratio: 0.4, updatedAt: now - 2_000 }])
    const merged = isolated.importReadingMemoryExport(incoming)
    assert.equal(merged.applied, true)
    assert.equal(isolated.readReadingMemoryExport().entries[0].ratio, 0.85)
    assert.equal(JSON.parse(storage.getItem(key))[0][1].ratio, 0.85)
  } finally {
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
  }
})

test('explicit reading-position refresh follows cross-tab updates and removals without losing data on errors', async () => {
  const originalWindow = globalThis.window
  const key = READING_MEMORY_KEY
  const storage = localStorage({ [key]: JSON.stringify([['known-post', { ratio: 0.2, updatedAt: now - 3000 }]]) })
  globalThis.window = { localStorage: storage }
  try {
    const isolated = await import('../src/lib/blog-reading-memory.ts?block72-refresh')
    assert.equal(isolated.readReadingMemoryExport().entries[0].ratio, 0.2)
    storage.setItem(key, JSON.stringify([['known-post', { ratio: 0.75, updatedAt: now - 1000 }]]))
    assert.equal(isolated.refreshReadingMemoryExport().entries[0].ratio, 0.75)
    assert.equal(isolated.readReadingMemory('known-post').record.ratio, 0.75)
    storage.setItem(key, '{invalid')
    assert.equal(isolated.refreshReadingMemoryExport().entries[0].ratio, 0.75)
    storage.removeItem(key)
    assert.deepEqual(isolated.refreshReadingMemoryExport().entries, [])
  } finally {
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
  }
})

test('storage-denied reading-position import reports unapplied and preserves current in-memory data', async () => {
  const originalWindow = globalThis.window
  const key = READING_MEMORY_KEY
  const existing = [['known-post', { ratio: 0.3, updatedAt: now - 1_000 }]]
  let stored = JSON.stringify(existing)
  globalThis.window = { localStorage: {
    getItem: () => stored,
    setItem: () => { throw new Error('quota') },
  } }
  try {
    const isolated = await import('../src/lib/blog-reading-memory.ts?block72-denied')
    const before = isolated.readReadingMemoryExport().entries
    const result = isolated.importReadingMemoryExport(encodeReadingMemoryExport([
      { slug: 'other-post', ratio: 0.8, updatedAt: now },
    ]))
    assert.deepEqual(result, { imported: 0, recordCount: 1, sessionOnly: false, applied: false })
    assert.deepEqual(isolated.readReadingMemoryExport().entries, before)
    assert.equal(stored, JSON.stringify(existing), 'failed persistence must not partially apply the import')
  } finally {
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
  }
})

test('existing reading preference persistence stays allowlisted and independent', () => {
  const storage = localStorage()
  const preferences = createBlogReadingPreferencesStore(() => storage)
  assert.deepEqual(preferences.read().preferences, parseBlogReadingPreferences(null))
  const result = preferences.write({ fontSize: 'large', lineHeight: 'relaxed', theme: 'warm' })
  assert.equal(result.sessionOnly, false)
  assert.deepEqual(JSON.parse(storage.getItem(BLOG_READING_PREFERENCES_KEY)), { fontSize: 'large', lineHeight: 'relaxed', theme: 'warm' })
  assert.deepEqual([...storage.values.keys()], [BLOG_READING_PREFERENCES_KEY])
  assert.equal(READING_MEMORY_KEY, 'tangwz:blog-reading-progress')
})

function compileComponent(path, id, imports, globals = {}) {
  const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
  const { descriptor, errors } = parse(source)
  assert.deepEqual(errors, [])
  const script = compileScript(descriptor, { id, inlineTemplate: true }).content
  const output = ts.transpileModule(script, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText
  const module = { exports: {} }
  vm.runInNewContext(output, { ...globals, module, exports: module.exports, require: name => {
    assert.ok(Object.hasOwn(imports, name), `Unexpected import: ${name}`)
    return imports[name]
  } })
  return module.exports.default
}

function testRenderer() {
  const make = (type, text = '') => vue.markRaw({ type, text, props: {}, children: [], parent: null,
    focus() {},
  })
  const insert = (node, parent, anchor = null) => {
    if (node.parent) {
      const oldIndex = node.parent.children.indexOf(node)
      if (oldIndex >= 0) node.parent.children.splice(oldIndex, 1)
    }
    node.parent = null
    const index = anchor ? parent.children.indexOf(anchor) : -1
    parent.children.splice(index < 0 ? parent.children.length : index, 0, node); node.parent = parent
  }
  const renderer = vue.createRenderer({
    createElement: type => make(type), createText: text => make('#text', text), createComment: text => make('#comment', text),
    setText(node, text) { node.text = text }, setElementText(node, text) {
      for (const child of node.children) child.parent = null
      node.text = text; node.children = []
    },
    parentNode: node => node.parent, nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    patchProp(node, key, _old, value) { node.props[key] = value },
    insert,
    insertStaticContent(content, parent, anchor) {
      const node = make('#static', content)
      insert(node, parent, anchor)
      return [node, node]
    },
    remove(node) {
      if (node.parent) {
        const index = node.parent.children.indexOf(node)
        if (index >= 0) node.parent.children.splice(index, 1)
      }
      node.parent = null
    },
  })
  return { renderer, make }
}
const textOf = node => node.type === '#comment' ? '' : node.text + node.children.map(textOf).join('')
const walk = node => [node, ...node.children.flatMap(walk)]

test('reading-position migration panel previews, confirms and exports bounded local data', async () => {
  const originalWindow = globalThis.window
  const memoryStore = localStorage()
  globalThis.window = { localStorage: memoryStore, addEventListener() {}, removeEventListener() {} }
  try {
    const memory = await import('../src/lib/blog-reading-memory.ts?block72-panel')
    memoryStore.setItem(READING_MEMORY_KEY, JSON.stringify([['older', { ratio: 0.2, updatedAt: now - 10_000 }]]))
    const Tools = compileComponent('src/components/BlogReadingMemoryTools.vue', 'block72-memory-panel', {
      vue, '@/lib/blog-reading-memory': memory,
    }, { window: globalThis.window })
    const { renderer, make } = testRenderer()
    const root = make('root')
    const app = renderer.createApp({ render: () => vue.h(Tools) })
    app.mount(root)
    try {
      const nodes = () => walk(root)
      const input = nodes().find(node => node.type === 'input' && node.props.type === 'file')
      const file = { size: 256, text: async () => memory.encodeReadingMemoryExport([
        { slug: 'newer', ratio: 0.63, updatedAt: now - 1000 },
      ]) }
      await input.props.onChange({ target: { value: 'chosen.json', files: [file] } })
      await vue.nextTick()
      assert.match(textOf(root), /预览 1 条/)
      const confirm = nodes().find(node => node.type === 'button' && textOf(node).includes('确认合并 1 条'))
      assert.ok(confirm)
      confirm.props.onClick()
      await vue.nextTick()
      assert.match(textOf(root), /已处理 1 条/)
      const download = nodes().find(node => node.type === 'a')
      const exported = JSON.parse(decodeURIComponent(download.props.href.split(',')[1]))
      assert.deepEqual(exported.entries.map(row => row.slug), ['older', 'newer'])
      assert.deepEqual(JSON.parse(memoryStore.getItem(READING_MEMORY_KEY)).map(([slug]) => slug), ['older', 'newer'])
    } finally { app.unmount() }
  } finally {
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
  }
})

test('reading queue adds and reorders articles, then refreshes imported local progress', async () => {
  const originalWindow = globalThis.window
  const storage = localStorage()
  const listeners = new Map()
  globalThis.window = { localStorage: storage, addEventListener: (name, listener) => listeners.set(name, listener),
    removeEventListener: name => listeners.delete(name), location: { origin } }
  try {
    const queue = await import('../src/lib/blog-reading-queue.ts')
    const queueStorage = localStorage()
    const queueStore = queue.createQueueStore(() => queueStorage)
    const positions = new Map()
    const readProgress = slug => ({ record: positions.get(slug) ?? null, sessionOnly: false })
    const articleA = { slug: 'first', title: 'First', author: 'tangwz', created_at: now - 2000, updated_at: now - 1000 }
    const articleB = { slug: 'second', title: 'Second', author: 'lixq', created_at: now - 1000, updated_at: now - 1000 }
    const toolStub = { emits: ['updated'], setup(_props, { emit }) {
      return () => vue.h('button', { onClick: () => emit('updated') }, 'mock progress imported')
    } }
    const queueVue = { ...vue, defineAsyncComponent: () => toolStub }
    let trendClock = now + 1_000
    const TrendDate = class extends Date { static now() { return trendClock++ } }
    const Component = compileComponent('src/components/BlogReadingQueue.vue', 'block72-queue', {
      vue: queueVue, '@/lib/api': {}, '@/lib/blog-reading-memory': { readReadingMemory: readProgress,
        refreshReadingMemoryExport() {}, READING_MEMORY_KEY },
      '@/lib/blog-reading-queue': { ...queue, queueStore },
      '@/lib/blog-queue-tag-trends': queueTrends,
    }, { window: globalThis.window, Set, Date: TrendDate, clearTimeout() {}, setTimeout() { return 1 } })
    const { renderer, make } = testRenderer()
    const root = make('root')
    const props = vue.reactive({ posts: [articleA, articleB], results: [articleA, articleB], saved: new Set(), statisticsMin: 0 })
    const app = renderer.createApp({ render: () => vue.h(Component, props) })
    app.component('RouterLink', { props: ['to'], setup(route, { slots }) {
      return () => vue.h('a', { href: route.to.name }, slots.default?.())
    } })
    app.mount(root)
    try {
      const nodes = () => walk(root)
      const articleLinks = () => nodes().filter(node => node.type === 'a' && node.props.href === 'blog-post').map(textOf)
      const addA = nodes().find(node => node.type === 'button' && textOf(node).includes('加入 · First'))
      const addB = nodes().find(node => node.type === 'button' && textOf(node).includes('加入 · Second'))
      addA.props.onClick(); await vue.nextTick()
      addB.props.onClick(); await vue.nextTick()
      const tagEditor = nodes().find(node => node.type === 'button' && node.props['aria-label'] === '编辑标签：First')
      tagEditor.props.onClick(); await vue.nextTick()
      const tagInput = nodes().find(node => node.type === 'input' && (node.props.maxlength === 240 || node.props.maxlength === '240'))
      tagInput.props.onInput({ target: { value: 'reading、feature' } })
      nodes().find(node => node.type === 'button' && textOf(node) === '保存标签').props.onClick()
      await vue.nextTick()
      assert.deepEqual(articleLinks(), ['First', 'Second'])
      nodes().find(node => node.type === 'button' && node.props['aria-label'] === '上移：Second').props.onClick()
      await vue.nextTick()
      assert.deepEqual(articleLinks(), ['Second', 'First'])
      assert.deepEqual(JSON.parse(queueStorage.getItem(queue.queueKey)).items.map(row => row.slug), ['second', 'first'])
      const statistics = nodes().find(node => node.type === 'details' && textOf(node).includes('阅读清单标签统计'))
      assert.ok(statistics)
      await vue.nextTick()
      const format = nodes().find(node => node.type === 'select' && node.props['aria-label'] === '个人标签统计导出格式')
      const statisticsMax = nodes().find(node => node.type === 'input' && node.props['aria-label'] === '统计标签最高篇数')
      assert.ok(statisticsMax)
      statisticsMax.props.onInput({ target: { value: '1' } }); await vue.nextTick()
      const rangedStats = JSON.parse(decodeURIComponent(nodes().find(node => node.type === 'a' && String(node.props.download ?? '').startsWith('tangwz-reading-queue-tags-')).props.href.split(',')[1]))
      assert.deepEqual(rangedStats.rows.map(row => row.tag), ['reading', 'feature'], 'max=1 retains both one-item labels')
      const staleStatisticsDownload = nodes().find(node => node.type === 'a' && String(node.props.download ?? '').startsWith('tangwz-reading-queue-tags-'))
      const staleStatisticsClick = staleStatisticsDownload.props.onClick
      const staleStatisticsHref = staleStatisticsDownload.props.href
      const staleStatisticsFilename = staleStatisticsDownload.props.download
      statisticsMax.props.onInput({ target: { value: '2' } }); await vue.nextTick()
      const currentStatisticsDownload = nodes().find(node => node.type === 'a' && String(node.props.download ?? '').startsWith('tangwz-reading-queue-tags-'))
      const currentStatisticsPayload = JSON.parse(decodeURIComponent(currentStatisticsDownload.props.href.split(',')[1]))
      const staleStatisticsPayload = JSON.parse(decodeURIComponent(staleStatisticsHref.split(',')[1]))
      assert.deepEqual({ ...currentStatisticsPayload, generatedAt: '' }, { ...staleStatisticsPayload, generatedAt: '' },
        'the aggregate projection is unchanged apart from its per-generation timestamp')
      staleStatisticsClick({ defaultPrevented: false, currentTarget: { getAttribute: key => key === 'href' ? staleStatisticsHref : staleStatisticsFilename } })
      await vue.nextTick()
      assert.equal(nodes().some(node => node.type === 'ol' && node.props['aria-label'] === '阅读清单导出发起记录'), false,
        'changing captured filters invalidates the old handler even when the aggregate projection is unchanged')
      statisticsMax.props.onInput({ target: { value: '0' } }); await vue.nextTick()
      const noRows = JSON.parse(decodeURIComponent(nodes().find(node => node.type === 'a' && String(node.props.download ?? '').startsWith('tangwz-reading-queue-tags-')).props.href.split(',')[1]))
      assert.deepEqual(noRows.rows, [], 'max=0 excludes all positive-count labels')
      const minimumStatistics = nodes().find(node => node.type === 'input' && node.props['aria-label'] === '统计标签最低篇数')
      minimumStatistics.props.onInput({ target: { value: '2' } }); await vue.nextTick()
      const emptyRange = JSON.parse(decodeURIComponent(nodes().find(node => node.type === 'a' && String(node.props.download ?? '').startsWith('tangwz-reading-queue-tags-')).props.href.split(',')[1]))
      assert.equal(emptyRange.rows.length, 0, 'reversed bounds stay empty instead of broadening')
      minimumStatistics.props.onInput({ target: { value: '0' } }); await vue.nextTick()
      statisticsMax.props.onInput({ target: { value: '30' } }); await vue.nextTick()
      const download = () => nodes().find(node => node.type === 'a' && String(node.props.download ?? '').startsWith('tangwz-reading-queue-tags-'))
      assert.equal(download().props.download, 'tangwz-reading-queue-tags-queue.json')
      const allStats = JSON.parse(decodeURIComponent(download().props.href.split(',')[1]))
      assert.equal(allStats.total, 2)
      assert.deepEqual(allStats.rows.map(row => row.tag), ['reading', 'feature'])
      assert.equal(JSON.stringify(allStats).includes('private-slug'), false)
      assert.equal(JSON.stringify(allStats).includes('Private title'), false)
      assert.equal(nodes().some(node => node.type === 'ol' && node.props['aria-label'] === '阅读清单导出发起记录'), false)
      download().props.onClick({ defaultPrevented: true, currentTarget: { getAttribute: key => key === 'href' ? download().props.href : download().props.download } })
      await vue.nextTick()
      assert.equal(nodes().some(node => node.type === 'ol' && node.props['aria-label'] === '阅读清单导出发起记录'), false,
        'default-prevented links do not add an export history record')
      download().props.onClick({ defaultPrevented: false, currentTarget: { getAttribute: key => key === 'href' ? download().props.href : download().props.download } })
      await vue.nextTick()
      const statsExportHistory = () => nodes().find(node => node.type === 'ol' && node.props['aria-label'] === '阅读清单导出发起记录')
      assert.ok(statsExportHistory())
      assert.doesNotMatch(textOf(statsExportHistory()), /private-slug|tangwz-reading-queue-tags-queue\.json/u)
      const trends = nodes().find(node => node.type === 'details' && textOf(node).includes('标签统计趋势'))
      assert.ok(trends)
      nodes().find(node => node.type === 'button' && textOf(node).includes('记录当前全清单快照')).props.onClick()
      await vue.nextTick()
      assert.match(textOf(trends), /手动快照 1 \/ 6/u)
      assert.match(textOf(trends), /至少手动记录两次/u)
      const seriesDownload = () => nodes().find(node => node.type === 'a' && String(node.props.download ?? '').startsWith('tangwz-reading-queue-tag-series-'))
      const snapshotFilterTag = nodes().find(node => node.type === 'select' && node.props['aria-label'] === '手动快照标签筛选')
      assert.ok(snapshotFilterTag)
      snapshotFilterTag.props.onChange({ target: { value: 'reading' } }); await vue.nextTick()
      assert.match(textOf(trends), /当前显示 1 \/ 1 条/u)
      snapshotFilterTag.props.onChange({ target: { value: 'missing' } }); await vue.nextTick()
      assert.match(textOf(trends), /当前显示 0 \/ 1 条/u)
      assert.match(textOf(trends), /不会自动显示全部快照/u)
      snapshotFilterTag.props.onChange({ target: { value: '' } }); await vue.nextTick()
      const seriesScope = nodes().find(node => node.type === 'select' && node.props['aria-label'] === '快照序列导出范围')
      seriesScope.props.onChange({ target: { value: 'tag' } }); await vue.nextTick()
      assert.equal(seriesDownload() === undefined, true, 'an unselected single-tag scope must not download all labels')
      const firstTagPicker = nodes().find(node => node.type === 'select' && node.props['aria-label'] === '标签轨迹')
      firstTagPicker.props.onChange({ target: { value: 'reading' } }); await vue.nextTick()
      const firstSeries = JSON.parse(decodeURIComponent(seriesDownload().props.href.split(',')[1]))
      const staleSeriesClick = seriesDownload().props.onClick
      const oldHref = seriesDownload().props.href
      const oldDownload = seriesDownload().props.download
      const fakeAnchor = { getAttribute: key => key === 'href' ? oldHref : oldDownload }
      seriesScope.props.onChange({ target: { value: 'all' } }); await vue.nextTick()
      staleSeriesClick({ defaultPrevented: false, currentTarget: fakeAnchor }); await vue.nextTick()
      assert.doesNotMatch(textOf(statsExportHistory()), /快照序列/u, 'stale link activation cannot claim the current scope')
      seriesScope.props.onChange({ target: { value: 'tag' } }); await vue.nextTick()
      firstTagPicker.props.onChange({ target: { value: 'reading' } }); await vue.nextTick()
      assert.equal(firstSeries.scope, 'tag')
      assert.equal(firstSeries.snapshots.length, 1, 'one-point tag export does not require a two-point comparison')
      assert.deepEqual(firstSeries.snapshots[0].rows, [['reading', 1]])
      firstTagPicker.props.onChange({ target: { value: '' } }); await vue.nextTick()
      seriesScope.props.onChange({ target: { value: 'all' } }); await vue.nextTick()
      nodes().find(node => node.type === 'button' && textOf(node).includes('记录当前全清单快照')).props.onClick()
      await vue.nextTick()
      assert.match(textOf(trends), /手动快照 2 \/ 6/u)
      assert.match(textOf(trends), /起点 → 终点/u)
      const secondTagEditor = nodes().find(node => node.type === 'button' && node.props['aria-label'] === '编辑标签：Second')
      secondTagEditor.props.onClick(); await vue.nextTick()
      const secondTagInput = nodes().find(node => node.type === 'input' && String(node.props.maxlength) === '240')
      secondTagInput.props.onInput({ target: { value: 'new' } })
      nodes().find(node => node.type === 'button' && textOf(node) === '保存标签').props.onClick()
      await vue.nextTick()
      nodes().find(node => node.type === 'button' && textOf(node).includes('记录当前全清单快照')).props.onClick()
      await vue.nextTick()
      assert.match(textOf(trends), /手动快照 3 \/ 6/u)
      const seriesPicker = nodes().find(node => node.type === 'select' && node.props['aria-label'] === '标签轨迹')
      seriesPicker.props.onChange({ target: { value: 'new' } }); await vue.nextTick()
      assert.match(textOf(trends), /个人标签「new」篇数轨迹/u)
      const trendQuery = nodes().find(node => node.type === 'input' && node.props['aria-label'] === '查找趋势标签')
      const trendState = nodes().find(node => node.type === 'select' && node.props['aria-label'] === '趋势结果类别')
      const trendMinimum = nodes().find(node => node.type === 'input' && node.props['aria-label'] === '趋势最小绝对变化')
      trendQuery.props.onInput({ target: { value: 'n' } }); await vue.nextTick()
      trendState.props.onChange({ target: { value: '新增标签' } }); await vue.nextTick()
      trendMinimum.props.onInput({ target: { value: '1' } }); await vue.nextTick()
      assert.match(textOf(trends), /当前筛选显示 1 行：新增 1，消失 0，增加 0，减少 0，未变化 0/u)
      assert.match(textOf(trends), /完整端点比较：新增 1/u)
      const comparisonDownload = () => nodes().find(node => node.type === 'a' && String(node.props.download ?? '').startsWith('tangwz-reading-queue-tag-trend-'))
      const filteredTrend = JSON.parse(decodeURIComponent(comparisonDownload().props.href.split(',')[1]))
      assert.deepEqual(filteredTrend.rows.map(row => row[0]), ['new'], 'the comparison download uses all three detailed row filters')
      const capturedTrendClick = comparisonDownload().props.onClick
      const capturedTrendHref = comparisonDownload().props.href
      const capturedTrendFilename = comparisonDownload().props.download
      const historyBeforeStaleTrend = textOf(statsExportHistory())
      trendQuery.props.onInput({ target: { value: 'missing' } }); await vue.nextTick()
      capturedTrendClick({ defaultPrevented: false, currentTarget: { getAttribute: key => key === 'href' ? capturedTrendHref : capturedTrendFilename } })
      await vue.nextTick()
      assert.equal(textOf(statsExportHistory()), historyBeforeStaleTrend, 'a stale link with a different trend projection cannot record an export')
      trendQuery.props.onInput({ target: { value: 'new' } }); await vue.nextTick()
      comparisonDownload().props.onClick({ defaultPrevented: false,
        currentTarget: { getAttribute: key => key === 'href' ? comparisonDownload().props.href : comparisonDownload().props.download } })
      await vue.nextTick()
      assert.match(textOf(statsExportHistory()), /趋势比较/u)
      assert.match(textOf(trends), /保留 2 次，当前显示 2 次/u)
      const exportKindFilter = nodes().find(node => node.type === 'select' && node.props['aria-label'] === '导出记录类型')
      exportKindFilter.props.onChange({ target: { value: 'series' } }); await vue.nextTick()
      assert.match(textOf(trends), /当前显示 0 次/u)
      assert.match(textOf(trends), /没有匹配的记录；不会回退显示全部记录/u)
      const historyPanel = () => nodes().find(node => node.type === 'details' && textOf(node).includes('导出发起记录'))
      const historyBeforeMetaExport = textOf(historyPanel())
      const historyExport = nodes().find(node => node.type === 'a' && node.props.download === 'tangwz-reading-queue-export-requests.json')
      assert.ok(historyExport)
      const metaExport = JSON.parse(decodeURIComponent(historyExport.props.href.split(',')[1]))
      assert.equal(metaExport.retained, 2)
      assert.equal(metaExport.summary.requests, 0)
      assert.equal(JSON.stringify(metaExport).includes('private-slug'), false)
      historyExport.props.onClick({ defaultPrevented: false, currentTarget: { getAttribute: key => key === 'href' ? historyExport.props.href : historyExport.props.download } })
      await vue.nextTick()
      assert.equal(textOf(historyPanel()), historyBeforeMetaExport, 'exporting the history is not recursively logged')
      nodes().find(node => node.type === 'button' && textOf(node).includes('重置导出记录筛选')).props.onClick(); await vue.nextTick()
      trendQuery.props.onInput({ target: { value: '' } }); await vue.nextTick()
      nodes().find(node => node.type === 'button' && textOf(node).includes('重置趋势行筛选')).props.onClick(); await vue.nextTick()
      let seriesPayload = JSON.parse(decodeURIComponent(seriesDownload().props.href.split(',')[1]))
      assert.equal(seriesPayload.scope, 'all')
      assert.equal(seriesPayload.snapshots.length, 3)
      assert.equal(JSON.stringify(seriesPayload).includes('private-slug'), false)
      assert.equal(JSON.stringify(seriesPayload).includes('Secret one'), false)
      seriesScope.props.onChange({ target: { value: 'tag' } }); await vue.nextTick()
      seriesPayload = JSON.parse(decodeURIComponent(seriesDownload().props.href.split(',')[1]))
      assert.equal(seriesPayload.scope, 'tag')
      assert.equal(seriesPayload.tag, 'new')
      assert.equal(seriesPayload.snapshots.length, 3)
      assert.equal(JSON.stringify(seriesPayload).includes('private-slug'), false)
      assert.equal(JSON.stringify(seriesPayload).includes('Secret one'), false)
      assert.ok(nodes().find(node => node.type === 'select' && node.props['aria-label'] === '标签轨迹'),
        'tag selection remains available above the series export even before a two-point comparison is possible')
      const comparisonChoices = () => nodes().filter(node => node.type === 'input' && node.props.type === 'checkbox' &&
        String(node.props['aria-label'] ?? '').startsWith('选择比较端点：'))
      const originalTrendStart = nodes().find(node => node.type === 'select' && node.props['aria-label'] === '趋势起点').props.value
      assert.equal(comparisonChoices().length, 3)
      comparisonChoices()[2].props.onChange({ target: { checked: true } }); await vue.nextTick()
      comparisonChoices()[0].props.onChange({ target: { checked: true } }); await vue.nextTick()
      nodes().find(node => node.type === 'button' && textOf(node).includes('预览设置比较端点')).props.onClick(); await vue.nextTick()
      assert.match(textOf(trends), /第 1 次设为起点、第 3 次设为终点/u, 'selection order cannot reverse chronological endpoints')
      const staleComparison = nodes().find(node => node.type === 'button' && textOf(node) === '确认比较端点').props.onClick
      nodes().find(node => node.type === 'button' && textOf(node) === '取消比较预览').props.onClick(); await vue.nextTick()
      await staleComparison(); await vue.nextTick()
      assert.equal(nodes().find(node => node.type === 'select' && node.props['aria-label'] === '趋势起点').props.value, originalTrendStart,
        'cancelled/old endpoint callbacks cannot change the current comparison')
      comparisonChoices()[2].props.onChange({ target: { checked: false } }); await vue.nextTick()
      comparisonChoices()[1].props.onChange({ target: { checked: true } }); await vue.nextTick()
      nodes().find(node => node.type === 'button' && textOf(node).includes('预览设置比较端点')).props.onClick(); await vue.nextTick()
      assert.match(textOf(trends), /第 1 次设为起点、第 2 次设为终点/u)
      await staleComparison(); await vue.nextTick()
      assert.equal(nodes().find(node => node.type === 'select' && node.props['aria-label'] === '趋势起点').props.value, originalTrendStart,
        'an old confirmation cannot adopt a newer preview')
      assert.ok(nodes().find(node => node.type === 'button' && textOf(node) === '确认比较端点'), 'the newer preview stays unconfirmed')
      nodes().find(node => node.type === 'button' && textOf(node) === '取消比较预览').props.onClick(); await vue.nextTick()
      comparisonChoices()[1].props.onChange({ target: { checked: false } }); await vue.nextTick()
      comparisonChoices()[2].props.onChange({ target: { checked: true } }); await vue.nextTick()
      nodes().find(node => node.type === 'button' && textOf(node).includes('预览设置比较端点')).props.onClick(); await vue.nextTick()
      nodes().find(node => node.type === 'button' && textOf(node) === '确认比较端点').props.onClick(); await vue.nextTick()
      assert.equal(nodes().find(node => node.type === 'select' && node.props['aria-label'] === '趋势起点').props.value,
        Date.parse(new Date(seriesPayload.snapshots[0].at).toISOString()))
      assert.equal(nodes().find(node => node.type === 'select' && node.props['aria-label'] === '趋势终点').props.value,
        Date.parse(new Date(seriesPayload.snapshots[2].at).toISOString()))
      const endpointSelections = nodes().filter(node => node.type === 'input' && node.props.type === 'checkbox' &&
        String(node.props['aria-label'] ?? '').startsWith('选择比较端点：'))
      assert.equal(endpointSelections.length, 3, 'endpoint confirmation leaves all manual snapshots intact')
      const trajectory = nodes().find(node => node.type === 'table' && textOf(node).includes('篇数轨迹'))
      assert.ok(trajectory)
      assert.match(textOf(trajectory), /第 1 次.*0.*起点/u)
      assert.match(textOf(trajectory), /第 2 次.*0.*0/u)
      assert.match(textOf(trajectory), /第 3 次.*1.*\+1/u)
      assert.equal(textOf(trajectory).includes('private-slug'), false)
      seriesPayload = JSON.parse(decodeURIComponent(seriesDownload().props.href.split(',')[1]))
      assert.equal(seriesPayload.scope, 'tag')
      assert.equal(seriesPayload.tag, 'new')
      assert.deepEqual(seriesPayload.snapshots.map(row => row.rows), [[['new', 0]], [['new', 0]], [['new', 1]]])
      format.props.onChange({ target: { value: 'csv' } }); await vue.nextTick()
      assert.match(decodeURIComponent(seriesDownload().props.href.split(',')[1]), /new/u)
      format.props.onChange({ target: { value: 'json' } }); await vue.nextTick()
      seriesScope.props.onChange({ target: { value: 'all' } }); await vue.nextTick()
      const snapshotInputs = () => nodes().filter(node => {
        if (node.type !== 'input' || node.props.type !== 'checkbox') return false
        for (let parent = node.parent; parent; parent = parent.parent) {
          if (parent.type === 'ol' && parent.props['aria-label'] === '本面板标签汇总快照') return true
        }
        return false
      })
      assert.equal(snapshotInputs().length, 3)
      const snapshotAtoms = snapshotInputs()
      snapshotAtoms[0].props.onChange({ target: { checked: true } }); await vue.nextTick()
      nodes().find(node => node.type === 'button' && textOf(node).includes('预览移除所选快照')).props.onClick(); await vue.nextTick()
      const sameTickStaleRemoval = nodes().find(node => node.type === 'button' && textOf(node).includes('确认移除所选快照')).props.onClick
      const minimumSnapshotTotal = nodes().find(node => node.type === 'input' && node.props['aria-label'] === '手动快照最低总篇数')
      minimumSnapshotTotal.props.onInput({ target: { value: '30' } })
      await sameTickStaleRemoval(); await vue.nextTick()
      assert.match(textOf(trends), /手动快照 3 \/ 6/u, 'a same-tick filter change invalidates captured removal confirmation')
      assert.match(textOf(trends), /当前显示 0 \/ 3 条/u, 'empty filter does not fall back to canonical history')
      minimumSnapshotTotal.props.onInput({ target: { value: '0' } }); await vue.nextTick()
      const changedSeries = nodes().find(node => node.type === 'button' && textOf(node).includes('仅显示变化标签'))
      changedSeries.props.onClick(); await vue.nextTick()
      snapshotAtoms[0].props.onChange({ target: { checked: true } }); await vue.nextTick()
      snapshotAtoms[2].props.onChange({ target: { checked: true } }); await vue.nextTick()
      nodes().find(node => node.type === 'button' && textOf(node).includes('预览移除所选快照')).props.onClick(); await vue.nextTick()
      assert.match(textOf(trends), /移除 2 个，保留 1 个/u)
      const changedFilter = nodes().find(node => node.type === 'button' && textOf(node).includes('仅显示变化标签'))
      changedFilter.props.onClick(); await vue.nextTick()
      assert.equal(nodes().find(node => node.type === 'button' && textOf(node).includes('确认移除所选快照')), undefined,
        'changing trend selection invalidates an outstanding removal preview')
      const changedFilterAgain = nodes().find(node => node.type === 'button' && textOf(node).includes('仅显示变化标签'))
      changedFilterAgain.props.onClick(); await vue.nextTick()
      nodes().find(node => node.type === 'button' && textOf(node).includes('预览移除所选快照')).props.onClick(); await vue.nextTick()
      const cancelRemoval = nodes().find(node => node.type === 'button' && textOf(node).includes('取消移除预览'))
      const staleRemoval = nodes().find(node => node.type === 'button' && textOf(node).includes('确认移除所选快照')).props.onClick
      cancelRemoval.props.onClick(); await vue.nextTick()
      await staleRemoval(); await vue.nextTick()
      assert.match(textOf(trends), /手动快照 3 \/ 6/u, 'cancelled callbacks cannot remove snapshots')
      const clearAll = nodes().find(node => node.type === 'button' && textOf(node).includes('预览移除全部快照'))
      clearAll.props.onClick(); await vue.nextTick()
      assert.match(textOf(trends), /移除 3 个，保留 0 个/u)
      nodes().find(node => node.type === 'button' && textOf(node).includes('取消移除预览')).props.onClick(); await vue.nextTick()
      assert.match(textOf(trends), /手动快照 3 \/ 6/u)
      snapshotAtoms[0].props.onChange({ target: { checked: true } }); await vue.nextTick()
      nodes().find(node => node.type === 'button' && textOf(node).includes('预览移除所选快照')).props.onClick(); await vue.nextTick()
      assert.match(textOf(trends), /将从当前面板的 3 个快照中移除 3 个，保留 0 个/u)
      nodes().find(node => node.type === 'button' && textOf(node).includes('确认移除所选快照')).props.onClick(); await vue.nextTick()
      assert.match(textOf(trends), /手动快照 0 \/ 6/u)
      assert.equal(snapshotInputs().length, 0)
      const endpointSelects = nodes().filter(node => node.type === 'select' && ['起点', '终点'].includes(node.props['aria-label']))
      assert.equal(endpointSelects.length, 0, 'removing the selected endpoints removes comparison controls')
      assert.equal(seriesDownload(), undefined, 'no snapshot sequence export is offered after all snapshots are removed')
      format.props.onChange({ target: { value: 'csv' } }); await vue.nextTick()
      assert.equal(download().props.download, 'tangwz-reading-queue-tags-queue.csv')
      assert.match(decodeURIComponent(download().props.href.split(',')[1]), /reading/u)
      nodes().find(node => node.type === 'button' && textOf(node) === '仅列筛选命中标签').props.onClick()
      await vue.nextTick()
      assert.equal(download().props.download, 'tangwz-reading-queue-tags-filtered.csv')
      const disclosure = nodes().find(node => node.type === 'details' && textOf(node).includes('导出 / 导入本机阅读位置'))
      disclosure.props.onToggle({ currentTarget: { open: true } })
      await vue.nextTick()
      const panel = nodes().find(node => node.type === 'button' && textOf(node) === 'mock progress imported')
      assert.ok(panel)
      positions.set('second', { ratio: 0.63, updatedAt: now })
      panel.props.onClick()
      await vue.nextTick()
      assert.match(textOf(root), /上次约 63%/)
      positions.set('second', { ratio: 0.84, updatedAt: now + 1 })
      listeners.get('storage')({ key: READING_MEMORY_KEY })
      await vue.nextTick()
      assert.match(textOf(root), /上次约 84%/)
      positions.delete('second')
      listeners.get('storage')({ key: READING_MEMORY_KEY })
      await vue.nextTick()
      assert.match(textOf(root), /暂无位置/)
    } finally { app.unmount() }
    assert.equal(listeners.size, 0)
  } finally {
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
  }
})

test('Block73 loaded-title popularity counts unique articles, folds case, and limits both sample and output', () => {
  const words = searchFilters.popularTitleWords
  const sample = [
    { slug: 'a', title: 'Winter winter WINTER Walk the 2026' },
    { slug: 'a', title: 'Duplicate vote' },
    { slug: 'b', title: 'ｗｉｎｔｅｒ walk the 2026 duplicate' },
    { slug: 'c', title: 'Winter' },
  ]
  assert.deepEqual(words(sample), [{ word: 'Winter', count: 3 }, { word: 'Walk', count: 2 }])
  const posts = Array.from({ length: 200 }, (_, i) => ({ slug: `${i}`, title: `unique${i}` }))
  posts.push({ slug: 'outside', title: 'unique0' })
  assert.deepEqual(words(posts), [])
  const title = 'one two three four five six seven eight nine ten'
  assert.equal(words([{ slug: '1', title }, { slug: '2', title }]).length, 8)
  assert.deepEqual(words([{ slug: 'a', title: '旅行 旅行' }, { slug: 'b', title: '旅行' }]), [{ word: '旅行', count: 2 }])
})

test('Block74 preset share URLs include allowlisted filters only and reject unsafe or oversized inputs', () => {
  const filters = { q: '中文 %20 🐈', tag: '系列:冬季', collection: '专栏:随笔', saved: true,
    match: 'advanced', in: 'title', sort: 'relevance', where: [{ value: '雪景', field: 'tags', excluded: true }] }
  const url = new URL(searchFilters.blogSearchPresetShareUrl(filters, 'https://www.tangwz.cn'))
  assert.equal(url.origin, 'https://www.tangwz.cn')
  assert.equal(url.pathname, '/blog')
  assert.deepEqual([...url.searchParams.keys()], ['q', 'tag', 'saved', 'collection', 'match', 'in', 'sort', 'where'])
  assert.equal(url.searchParams.get('q'), filters.q)
  assert.equal(url.searchParams.get('where'), JSON.stringify(filters.where))
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/blog', component: {} }] })
  const q = '中文 %20 + # & = ?'
  const where = [{ ...filters.where[0], value: q }]
  const special = new URL(searchFilters.blogSearchPresetShareUrl({ ...filters, q, where }, origin))
  const resolved = router.resolve(special.pathname + special.search)
  assert.equal(resolved.query.q, q)
  assert.equal(resolved.query.saved, '1')
  assert.deepEqual(JSON.parse(resolved.query.where), where)
  assert.equal(resolved.hash, '')
  assert.equal(url.searchParams.has('name'), false)
  assert.equal(new URL(searchFilters.blogSearchPresetShareUrl(filters, 'http://localhost:5173')).origin, 'http://localhost:5173')
  for (const origin of ['javascript:alert(1)', 'https://www.tangwz.cn/evil', 'https://user@www.tangwz.cn', 'https://www.tangwz.cn?secret=1']) {
    assert.equal(searchFilters.blogSearchPresetShareUrl(filters, origin), '')
  }
  assert.equal(searchFilters.blogSearchPresetShareUrl({ ...filters, where: Array.from({ length: 9 }, () => filters.where[0]) }, 'https://www.tangwz.cn'), '')
  assert.equal(searchFilters.blogSearchPresetShareUrl({ ...filters, q: '\ud800' }, 'https://www.tangwz.cn'), '')
  for (const invalid of [{ match: ['phrase'] }, { in: ['title'] }, { sort: ['loaded'] },
    { where: [{ ...filters.where[0], field: ['title'] }] }, { where: Array(1) }]) {
    assert.equal(searchFilters.blogSearchPresetShareUrl({ ...filters, ...invalid }, 'https://example.test'), '')
  }
  assert.equal(searchFilters.blogSearchPresetShareUrl({ ...filters, q: 'x'.repeat(80) }, 'https://www.tangwz.cn').length > 0, true)
  assert.equal(searchFilters.blogSearchPresetShareUrl({ ...filters, q: '雪'.repeat(80), where: Array.from({ length: 8 }, () => ({ value: '雪'.repeat(80), field: 'tags', excluded: true })) }, 'https://www.tangwz.cn'), '')
  const extra = new URL(searchFilters.blogSearchPresetShareUrl({ ...filters, name: 'private name', secret: 'private',
    where: [{ ...filters.where[0], content: 'must not travel' }] }, 'https://example.test'))
  assert.deepEqual(JSON.parse(extra.searchParams.get('where')), filters.where)
  assert.equal(extra.href.includes('private'), false)
})

test('saved search presets enforce one valid default and keep malformed duplicate defaults out', () => {
  const filters = { q: '', tag: '', collection: '', saved: false, match: 'phrase', in: 'all', sort: 'loaded', where: [] }
  const decode = raw => { try { const value = JSON.parse(raw); return Array.isArray(value) && value.length <= 8 ? value : [] } catch { return [] } }
  const valid = name => ({ ...filters, name })
  assert.deepEqual(searchFilters.readPresets(JSON.stringify([valid('one'), { ...valid('two'), default: true }]), decode)
    .map(row => [row.name, row.default]), [['one', undefined], ['two', true]])
  assert.deepEqual(searchFilters.readPresets(JSON.stringify([{ ...valid('one'), default: true }, { ...valid('two'), default: true }]), decode), [])
  assert.deepEqual(searchFilters.readPresets(JSON.stringify([{ ...valid('one'), default: 'yes' }]), decode), [])
})

test('lazy search options add bounded clauses and persist a saved compound preset', async t => {
  const originalWindow = globalThis.window
  const values = new Map()
  const writes = []
  const storageListeners = new Map()
  const clipboard = []
  const delayed = Promise.withResolvers()
  let summaryDelay
  const writeText = async value => {
    clipboard.push(value)
    if (value.startsWith('{"format":"tangwz-batch-count-summary"') && summaryDelay) return summaryDelay.promise
    if (clipboard.length === 2) return delayed.promise
    if (clipboard.length > 2 && !value.startsWith('{"format":"tangwz-batch-count-summary"')) throw new Error('copy unavailable')
  }
  globalThis.window = {
    location: { origin: 'https://example.test' },
    addEventListener: (type, listener) => storageListeners.set(type, listener),
    removeEventListener: (type, listener) => { if (storageListeners.get(type) === listener) storageListeners.delete(type) },
    localStorage: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => { writes.push([key, value]); values.set(key, value) },
      removeItem: key => values.delete(key),
    },
  }
  try {
    const source = readFileSync(new URL('../src/components/BlogSearchOptions.vue', import.meta.url), 'utf8')
    const { descriptor, errors } = parse(source)
    assert.deepEqual(errors, [])
    const compiled = compileScript(descriptor, { id: 'block72-search-options', inlineTemplate: true }).content
    const output = ts.transpileModule(compiled, { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    } }).outputText
    const module = { exports: {} }
    const quietVue = { ...vue, withDirectives(vnode, bindings) {
      for (const [directive] of bindings) {
        if (directive === vue.vModelText) {
          vnode.props.onInput = event => vnode.props['onUpdate:modelValue']?.(event.target.value)
        } else if (directive === vue.vModelCheckbox) {
          vnode.props.onChange = event => vnode.props['onUpdate:modelValue']?.(event.target.checked)
        } else if (directive === vue.vModelSelect) {
          vnode.props.onChange = event => vnode.props['onUpdate:modelValue']?.(event.target.value)
        }
      }
      return vnode
    } }
    vm.runInNewContext(output, { module, exports: module.exports, window: globalThis.window,
      navigator: { clipboard: { writeText } },
      require: name => name === 'vue' ? quietVue : name === '@/lib/blog-search-filters' ? searchFilters
        : name === '@/lib/local-batch-history' ? batchHistory : assert.fail(`Unexpected import: ${name}`) })
    const component = module.exports.default
    const { renderer, make } = testRenderer()
    const root = make('root')
    const applied = []
    const removed = []
    let undos = 0
    const filters = vue.reactive({ q: 'rain', tag: '', collection: '', saved: false, match: 'phrase', in: 'all', sort: 'loaded', where: [] })
    const app = renderer.createApp({ render: () => vue.h(component, {
      filters, tags: [{ name: '秋叶', count: 3 }],
      posts: [{ slug: 'a', title: 'Winter Walk Cat' }, { slug: 'b', title: 'winter WALK cat' }, { slug: 'c', title: 'Winter day' }],
      history: ['Alpha', 'Beta', 'Gamma'], canUndo: true,
      decode: raw => { try { const value = JSON.parse(raw); return Array.isArray(value) && value.length <= 8 ? value : [] } catch { return [] } },
      onApply: (next, preset) => { applied.push({ next, preset }); Object.assign(filters, next) },
      onRemove: rows => removed.push([...rows]), onUndo: () => { undos++ },
    }) })
    app.mount(root)
    try {
      const nodes = () => walk(root)
      const tag = nodes().find(node => node.type === 'button' && textOf(node).includes('包含 秋叶'))
      tag.props.onClick()
      assert.equal(applied.at(-1).next.where[0].value, '秋叶')
      const name = nodes().find(node => node.type === 'input' && node.props.placeholder === '给筛选组合起名')
      name.props.onInput({ target: { value: 'Autumn set' } })
      await vue.nextTick()
      const save = nodes().find(node => node.type === 'button' && textOf(node).includes('保存当前筛选'))
      save.props.onClick()
      await vue.nextTick()
      assert.equal(JSON.parse(values.get(searchFilters.presetKey))[0].name, 'Autumn set')
      const button = label => nodes().find(node => node.type === 'button' && textOf(node).trim() === label)
      const click = async node => { assert.ok(node); await node.props.onClick(); await vue.nextTick() }
      const labelled = label => nodes().find(node => node.props['aria-label'] === label)
      await t.test('Block73 history selection survives filtering and emits only selected terms', async () => {
        const input = nodes().find(node => node.props.placeholder === '在最近搜索中查找')
        const choose = term => labelled(`选择记录：${term}`).props.onChange()
        choose('Alpha')
        input.props.onInput({ target: { value: 'ＢＥＴ' } }); await vue.nextTick()
        assert.equal(labelled('选择记录：Alpha'), undefined)
        choose('Beta'); await vue.nextTick()
        assert.match(textOf(root), /将删除 Alpha、Beta/)
        await click(button('删除所选 2 条'))
        assert.deepEqual(removed, [['Alpha', 'Beta']])
        assert.equal(button('删除所选 0 条').props.disabled, true)
        await click(button('撤销上次删除'))
        assert.equal(undos, 1)
      })
      await click(button('Autumn set'))
      assert.equal(applied.at(-1).preset, true)
      assert.equal(applied.at(-1).next.where[0].value, '秋叶')
      const stored = () => JSON.parse(values.get(searchFilters.presetKey))[0]
      await t.test('Block73 a popular title term preserves clauses and history and never overwrites the preset', async () => {
        await click(button('Winter · 3 篇'))
        assert.equal(filters.q, 'Winter')
        assert.equal(filters.in, 'title')
        assert.equal(filters.match, 'phrase')
        assert.equal(filters.where[0].value, '秋叶')
        assert.equal(stored().q, 'rain')
        assert.equal(removed.length, 1)
        assert.deepEqual([...values.keys()], [searchFilters.presetKey])
      })
      await t.test('Block74 preset sharing contains only allowlisted filters and copies a usable route', async () => {
        await click(labelled('分享方案：Autumn set'))
        const input = () => nodes().find(node => Object.hasOwn(node.props, 'readonly'))
        assert.ok(input())
        const url = new URL(input().props.value)
        assert.equal(url.origin, 'https://example.test')
        assert.equal(url.pathname, '/blog')
        assert.equal(url.searchParams.get('q'), 'rain')
        assert.deepEqual(JSON.parse(url.searchParams.get('where')), [{ value: '秋叶', field: 'tags', excluded: false }])
        assert.equal(url.searchParams.has('name'), false)
        assert.deepEqual(clipboard, [])
        await click(button('复制链接'))
        assert.deepEqual(clipboard, [url.href])
        assert.match(textOf(root), /已复制筛选链接/)
      })
      await t.test('Block74 pending copies are scoped to one disclosure and denied clipboard access permits manual copy', async () => {
        const send = button('复制链接').props.onClick
        const pending = send()
        send()
        await vue.nextTick()
        assert.equal(clipboard.length, 2, 'overlapping clicks issue only one additional copy')
        assert.equal(button('正在复制…').props.disabled, true)
        await click(labelled('分享方案：Autumn set'))
        await click(labelled('分享方案：Autumn set'))
        await click(button('复制链接'))
        assert.match(textOf(root), /请从只读地址栏手动复制/)
        assert.equal(nodes().find(n => Object.hasOwn(n.props, 'readonly')).props.value, clipboard[0])
        delayed.resolve()
        await pending
        await vue.nextTick()
        assert.match(textOf(root), /请从只读地址栏手动复制/)
        assert.doesNotMatch(textOf(root), /已复制筛选链接/)
      })
      await t.test('Block74 changed filters revoke an old share URL and clipboard receipt, including nested clauses', async () => {
        filters.where[0].value = 'changed condition'
        await vue.nextTick()
        assert.equal(button('复制链接'), undefined)
        assert.doesNotMatch(textOf(root), /已复制筛选链接/)
        await click(labelled('分享方案：Autumn set'))
        const sharedInput = nodes().find(node => Object.hasOwn(node.props, 'readonly'))
        assert.equal(JSON.parse(new URL(sharedInput.props.value).searchParams.get('where'))[0].value, '秋叶',
          'sharing still reads the stored preset, not current unsaved edits')
        filters.where[0].value = '秋叶'
        await vue.nextTick()
        assert.equal(button('复制链接'), undefined)
      })
      await t.test('Block73 editing only renames unless the replacement preview is explicitly selected', async () => {
        const original = stored()
        await click(labelled('编辑方案：Autumn set'))
        const editor = () => walk(labelled('已保存方案')).filter(n => n.type === 'input' && !Object.hasOwn(n.props, 'readonly'))
        editor()[0].props.onInput({ target: { value: 'Renamed' } })
        await click(button('确认更新方案'))
        assert.deepEqual(stored(), { ...original, name: 'Renamed' })
        await click(labelled('编辑方案：Renamed'))
        editor()[1].props.onChange({ target: { checked: true } }); await vue.nextTick()
        assert.match(textOf(root), /即将保存的条件.*关键词「Winter」.*包含标签「秋叶」/)
        assert.equal(stored().q, 'rain')
        await click(labelled('分享方案：Renamed'))
        assert.equal(new URL(nodes().find(node => Object.hasOwn(node.props, 'readonly')).props.value).searchParams.get('q'), 'rain')
        await click(button('确认更新方案'))
        assert.equal(button('复制链接'), undefined, 'updating a preset revokes its old filter URL')
        await click(labelled('分享方案：Renamed'))
        assert.equal(new URL(nodes().find(node => Object.hasOwn(node.props, 'readonly')).props.value).searchParams.get('q'), 'Winter')
        assert.equal(stored().q, 'Winter')
        assert.equal(stored().in, 'title')
        assert.equal(stored().name, 'Renamed')
      })
      await t.test('Block75 default is explicit, non-applying, unique and survives rename', async () => {
        const before = applied.length
        await click(labelled('设为默认方案：Renamed'))
        assert.equal(stored().default, true)
        assert.equal(applied.length, before, 'default selection does not apply filters')
        assert.match(textOf(root), /默认方案：Renamed/)
        await click(labelled('编辑方案：Renamed'))
        const editor = () => walk(labelled('已保存方案')).filter(n => n.type === 'input' && !Object.hasOwn(n.props, 'readonly'))
        editor()[0].props.onInput({ target: { value: 'Default view' } })
        await click(button('确认更新方案'))
        assert.equal(stored().name, 'Default view')
        assert.equal(stored().default, true)
        assert.ok(button('应用默认方案'), 'renaming keeps an explicit default action available')
        assert.equal(applied.length, before, 'renaming never applies automatically')
        await click(button('应用默认方案'))
        assert.equal(applied.length, before + 1)
        assert.equal(applied.at(-1).next.q, 'Winter')
        assert.equal(applied.at(-1).next.default, undefined)
      })
      await t.test('Block75 deletion previews exact local data and explicit undo restores default without applying', async () => {
        const beforeApplied = applied.length
        await click(labelled('删除方案：Default view'))
        assert.match(textOf(root), /即将删除「Default view」，同时取消默认标记/)
        assert.equal(stored().name, 'Default view', 'preview performs no write')
        await click(button('确认删除方案'))
        assert.deepEqual(JSON.parse(values.get(searchFilters.presetKey)), [])
        assert.equal(applied.length, beforeApplied)
        await click(button('撤销删除方案'))
        assert.equal(stored().name, 'Default view')
        assert.equal(stored().default, true)
        assert.equal(applied.length, beforeApplied)
      })
      await t.test('Block75 stale deletion preview is invalidated by storage conflict', async () => {
        await click(labelled('删除方案：Default view'))
        const other = JSON.stringify([{ ...stored(), name: 'Other tab', default: true }])
        values.set(searchFilters.presetKey, other)
        await click(button('确认删除方案'))
        assert.equal(values.get(searchFilters.presetKey), other)
        assert.ok(button('Other tab'))
        assert.equal(button('确认删除方案'), undefined)
      })
      await t.test('Block73 a competing storage revision invalidates the preset editor without a write', async () => {
        await click(labelled('编辑方案：Other tab'))
        const other = JSON.stringify([{ ...stored(), name: 'Newer tab', q: 'a newer search' }])
        assert.notEqual(values.get(searchFilters.presetKey), other, 'the competing revision must differ from the editor baseline')
        values.set(searchFilters.presetKey, other)
        await click(button('确认更新方案'))
        assert.equal(values.get(searchFilters.presetKey), other)
        assert.ok(button('Newer tab'))
        assert.equal(button('确认更新方案'), undefined)
        assert.match(textOf(root), /其他页面已更新方案，请核对后重试/)
      })
      await t.test('Block77 explicit preset conflict choices remain preview-only until confirmed', async () => {
        const disclosure = nodes().find(node => node.type === 'details' && textOf(node).includes('分享与导入搜索方案'))
        assert.ok(disclosure)
        disclosure.props.onToggle({ currentTarget: { open: true } })
        await vue.nextTick()
        const link = (q) => searchFilters.blogSearchPresetShareUrl({ q, tag: '', collection: '', saved: false,
          match: 'phrase', in: 'all', sort: 'loaded', where: [] }, 'https://example.test')
        const paste = value => {
          const input = nodes().find(node => node.type === 'input' && node.props.type === 'url')
          input.props.onInput({ target: { value } })
        }
        const toggle = () => disclosure.props.onToggle({ currentTarget: { open: true } })
        paste(link('replacement filters'))
        await click(button('预览链接方案'))
        const nameInput = () => labelled('导入方案名称 1')
        nameInput().props.onInput({ target: { value: 'Newer tab' } }); await vue.nextTick()
        const comparison = nodes().find(node => node.type === 'details' && textOf(node).includes('逐项条件对照'))
        assert.ok(comparison)
        assert.match(textOf(comparison), /本机：关键词「a newer search」 → 导入：关键词「replacement filters」/u)
        assert.match(textOf(comparison), /搜索字段|排序|文章范围/u, 'preview enumerates unchanged as well as changed fields')
        const resolution = () => labelled('导入冲突处理：第 1 项')
        assert.equal(resolution().props.value, 'copy')
        resolution().props.onChange({ target: { value: 'skip' } }); await vue.nextTick()
        assert.equal(button('确认导入方案').props.disabled, true)
        resolution().props.onChange({ target: { value: 'replace' } }); await vue.nextTick()
        assert.equal(button('确认导入方案').props.disabled, false)
        assert.match(textOf(root), /拟议保存顺序与默认（1 \/ 5）/u)
        assert.equal(JSON.parse(values.get(searchFilters.presetKey))[0].q, 'a newer search', 'preview does not persist')
        const beforeApply = applied.length
        await click(button('确认导入方案'))
        assert.equal(applied.length, beforeApply, 'import never applies search filters')
        assert.deepEqual(JSON.parse(values.get(searchFilters.presetKey)).map(row => [row.name, row.q, row.default]),
          [['Newer tab', 'replacement filters', true]])

        paste(link('copied filters'))
        await click(button('预览链接方案'))
        nameInput().props.onInput({ target: { value: 'Copied search' } }); await vue.nextTick()
        assert.equal(resolution().props.value, 'copy')
        assert.match(textOf(root), /本机：无本机目标 → 导入：关键词「copied filters」/u)
        assert.equal(button('确认导入方案').props.disabled, false)
        await click(button('确认导入方案'))
        assert.deepEqual(JSON.parse(values.get(searchFilters.presetKey)).map(row => row.name), ['Newer tab', 'Copied search'])
        assert.equal(applied.length, beforeApply)
      })
      const previewBatch = async rows => {
        const raw = searchFilters.encodePresetFile(rows.map(({ q }) => ({ q, tag: '', collection: '', saved: false,
          match: 'phrase', in: 'all', sort: 'loaded', where: [] })), 'https://example.test')
        assert.ok(raw)
        const input = nodes().find(node => node.type === 'input' && node.props.type === 'file')
        await input.props.onChange({ target: { files: [{ size: Buffer.byteLength(raw), text: async () => raw }], value: 'selected.json' } })
        await vue.nextTick()
        for (const [index, row] of rows.entries()) {
          labelled(`导入方案名称 ${index + 1}`).props.onInput({ target: { value: row.name } })
          await vue.nextTick()
        }
      }
      await t.test('Block80 preset history previews and cancels a complete action suffix without storage or search writes', async () => {
        const before = values.get(searchFilters.presetKey)
        const beforeWrites = writes.length
        const beforeApplied = applied.length
        await previewBatch([{ name: 'Newer tab', q: 'history replace' }, { name: 'New copy', q: 'history copy' }])
        await click(button('选择全部导入项'))
        await click(button('所选冲突替换'))
        await click(button('所选全部跳过'))
        await click(button('选择全部导入项'))
        const history = nodes().find(node => node.type === 'details' && textOf(node).includes('本次批量决定历史'))
        assert.ok(history)
        history.props.onToggle({ currentTarget: { open: true } }); await vue.nextTick()
        const rollback = () => nodes().find(node => node.type === 'button' && textOf(node).includes('预览回退此批及后续批次'))
        assert.ok(rollback())
        await click(rollback())
        assert.match(textOf(root), /回退会恢复 3 个后续动作/u)
        assert.match(textOf(root), /回退后的整份计划/u)
        const stale = button('确认回退草案').props.onClick
        await click(button('取消回退预览'))
        await stale(); await vue.nextTick()
        assert.equal(writes.length, beforeWrites)
        assert.equal(values.get(searchFilters.presetKey), before)
        await click(rollback())
        await click(button('确认回退草案'))
        assert.match(textOf(root), /已选 2 \/ 2 项/u)
        assert.equal(labelled('导入冲突处理：第 1 项').props.value, 'copy')
        assert.equal(labelled('导入冲突处理：第 2 项').props.value, 'copy')
        assert.equal(writes.length, beforeWrites)
        assert.equal(applied.length, beforeApplied, 'draft rollback never applies a search')
        assert.equal(values.get(searchFilters.presetKey), before)
        await click(button('所选全部跳过'))
        assert.equal(labelled('导入冲突处理：第 1 项').props.value, 'skip')
        assert.equal(labelled('导入冲突处理：第 2 项').props.value, 'skip')
        history.props.onToggle({ currentTarget: { open: true } }); await vue.nextTick()
        const batchQuery = nodes().find(node => node.type === 'input' && node.props['aria-label'] === '查找批量历史摘要')
        assert.ok(batchQuery)
        batchQuery.props.onInput({ target: { value: '阻止 0 项' } }); await vue.nextTick()
        assert.match(textOf(root), /匹配 3 \/ 4 次/u)
        const historyList = nodes().find(node => node.type === 'ol' && node.props['aria-label'] === '当前导入会话的批量决定历史')
        assert.ok(historyList)
        assert.doesNotMatch(textOf(historyList), /history replace|history copy/u, 'filtered history rows never echo preset filter payloads')
        const batchAction = nodes().find(node => node.type === 'select' && node.props['aria-label'] === '历史批量动作')
        batchAction.props.onChange({ target: { value: 'replace' } }); await vue.nextTick()
        assert.match(textOf(root), /匹配 0 \/ 4 次/u)
        batchAction.props.onChange({ target: { value: 'all' } }); await vue.nextTick()
        await click(nodes().find(node => node.type === 'button' && textOf(node).includes('重置历史筛选')))
        assert.match(textOf(root), /匹配 4 \/ 4 次/u)
        const writesBeforeHistoryPreset = writes.length
        const historyPresetName = labelled('历史筛选预设名称')
        historyPresetName.props.onInput({ target: { value: '未阻止项' } }); await vue.nextTick()
        await click(button('保存当前历史筛选'))
        assert.match(textOf(root), /历史筛选预设 · 1 \/ 3/u)
        batchQuery.props.onInput({ target: { value: 'Winter' } }); await vue.nextTick()
        await click(button('应用筛选「未阻止项」'))
        assert.equal(labelled('查找批量历史摘要').props.value, '', 'applying a saved history filter restores its copied empty query')
        assert.equal(writes.length, writesBeforeHistoryPreset, 'history-filter presets never write saved searches')
        await click(button('移除筛选「未阻止项」'))
        assert.doesNotMatch(textOf(root), /历史筛选预设 · 1 \/ 3/u)
        const writesBeforeTransfer = writes.length
        batchQuery.props.onInput({ target: { value: '阻止 0 项' } }); await vue.nextTick()
        const transferName = labelled('历史筛选预设名称')
        transferName.props.onInput({ target: { value: '可分享筛选' } }); await vue.nextTick()
        await click(button('保存当前历史筛选'))
        assert.ok(button('分享筛选「可分享筛选」'), textOf(root))
        await click(button('分享筛选「可分享筛选」'))
        const sharedFilter = nodes().find(node => node.type === 'textarea' && node.props['aria-label'] === '历史筛选分享数据')
        assert.ok(sharedFilter)
        const sharedRaw = sharedFilter.props.value
        assert.deepEqual(Object.keys(JSON.parse(sharedRaw)).sort(), ['filter', 'format', 'version'])
        assert.equal(sharedRaw.includes('history replace'), false)
        const incomingRaw = JSON.stringify({ ...JSON.parse(sharedRaw), filter: { ...JSON.parse(sharedRaw).filter, query: 'incoming replacement' } })
        const incoming = nodes().find(node => node.type === 'textarea' && node.props['aria-label'] === '历史筛选分享数据输入')
        assert.ok(incoming)
        incoming.props['onUpdate:modelValue']?.(incomingRaw)
        incoming.props.onInput?.({ target: { value: incomingRaw } }); await vue.nextTick()
        await click(button('预览分享筛选'))
        const receiveTarget = () => nodes().find(node => node.type === 'select' && node.props['aria-label'] === '历史筛选接收方式')
        assert.ok(receiveTarget)
        receiveTarget().props.onChange({ target: { value: 0 } }); await vue.nextTick()
        await click(button('预览分享筛选'))
        assert.equal(receiveTarget().props.value, 0, 'explicit target selection remains in replacement mode after preview')
        for (const name of ['第二筛选', '第三筛选']) {
          transferName.props.onInput({ target: { value: name } }); await vue.nextTick()
          await click(button('保存当前历史筛选'))
        }
        assert.match(textOf(root), /历史筛选预设 · 3 \/ 3/u, 'existing presets can be filled to capacity')
        const targetOption = (index) => receiveTarget().children.find(option => Number(option.props.value) === index)
        assert.equal(textOf(targetOption(0)), '替换「可分享筛选」')
        receiveTarget().props.onChange({ target: { value: 0 } }); await vue.nextTick()
        await click(button('预览分享筛选'))
        assert.match(textOf(root), /分享 v[12] 八项/u)
        assert.match(textOf(root), /本地目标「可分享筛选」当前/u)
        assert.match(textOf(root), /本地目标「可分享筛选」当前：关键词「阻止 0 项」；动作 all/u, 'replacement preview shows the current target fields')
        assert.match(textOf(root), /分享 v2 八项：关键词「incoming replacement」；动作 all/u, 'incoming fields remain separate from the target preview')
        await click(button('确认替换「可分享筛选」'))
        assert.match(textOf(root), /历史筛选预设 · 3 \/ 3/u, 'replacement works at capacity without adding or evicting a preset')
        assert.ok(button('应用筛选「可分享筛选」'), 'replacement preserves its exact local name and position')
        incoming.props.onInput({ target: { value: incomingRaw } }); await vue.nextTick()
        receiveTarget().props.onChange({ target: { value: 1 } }); await vue.nextTick()
        await click(button('预览分享筛选'))
        const staleReplace = button('确认替换「第二筛选」')?.props.onClick
        assert.ok(staleReplace)
        await click(button('移除筛选「第二筛选」'))
        await staleReplace(); await vue.nextTick()
        assert.equal(button('应用筛选「第二筛选」'), undefined, 'a removed preview target cannot be recreated by its stale callback')
        assert.equal(writes.length, writesBeforeTransfer, 'sharing replacement never writes search presets')
        const historyExport = () => nodes().find(node => node.type === 'a' && String(node.props.download ?? '').startsWith('tangwz-blog-batch-decisions.'))
        const preflight = () => nodes().find(node => node.type === 'span' && textOf(node).includes('导出预览：'))
        assert.ok(historyExport(), textOf(root))
        assert.ok(preflight())
        const planLink = historyExport()
        const plannedRaw = decodeURIComponent(planLink.props.href.split(',')[1])
        const planned = JSON.parse(plannedRaw)
        assert.match(textOf(preflight()), new RegExp(`显示 ${planned.displayed} / 保留 ${planned.retained} 次 .*${plannedRaw.length} 字符（上限 12000）`, 'u'))
        const oldExport = historyExport().props.onClick
        const oldExportHref = historyExport().props.href
        const oldExportName = historyExport().props.download
        batchQuery.props.onInput({ target: { value: '替换' } }); await vue.nextTick()
        oldExport({ defaultPrevented: false, preventDefault() {}, currentTarget: { getAttribute: key => key === 'href' ? oldExportHref : oldExportName, } }); await vue.nextTick()
        assert.doesNotMatch(textOf(root), /已发起 JSON 历史摘要下载/u)
        const currentExport = historyExport()
        currentExport.props.onClick({ defaultPrevented: false, preventDefault() {}, currentTarget: { getAttribute: key => key === 'href' ? currentExport.props.href : currentExport.props.download, } }); await vue.nextTick()
        assert.match(textOf(root), /已发起 JSON 历史摘要下载/u)
        await click(button('生成计数分享预览'))
        const summaryArea = () => nodes().find(node => node.type === 'textarea' && node.props['aria-label'] === '当前批量历史计数分享 JSON')
        const countSummary = JSON.parse(summaryArea().props.value)
        assert.equal(countSummary.format, 'tangwz-batch-count-summary')
        assert.equal(countSummary.scope, 'displayed')
        assert.equal(JSON.stringify(countSummary).includes('替换'), false, 'summary omits query text, row details and preset names')
        const staleSummaryCopy = button('复制计数摘要').props.onClick
        batchQuery.props.onInput({ target: { value: 'changed after preview' } }); await vue.nextTick()
        assert.equal(summaryArea(), undefined, 'history/filter changes clear the old summary preview')
        await staleSummaryCopy(); await vue.nextTick()
        assert.doesNotMatch(textOf(root), /已确认复制当前计数摘要/u)
        batchQuery.props.onInput({ target: { value: '' } }); await vue.nextTick()
        await click(button('生成计数分享预览'))
        const currentSummary = summaryArea().props.value
        await button('复制计数摘要').props.onClick(); await vue.nextTick()
        assert.ok(clipboard.includes(currentSummary), 'clipboard success is reported only after the browser promise resolves')
        assert.match(textOf(root), /浏览器已确认复制当前计数摘要/u)
        assert.match(textOf(root), /已确认复制当前计数摘要/u)
        await click(button('生成计数分享预览'))
        const stalePendingSummary = button('复制计数摘要').props.onClick
        const oldSummaryDelay = summaryDelay = Promise.withResolvers()
        const pendingSummary = stalePendingSummary()
        await vue.nextTick()
        assert.ok(button('正在复制…').props.disabled)
        batchQuery.props.onInput({ target: { value: 'zero-match' } }); await vue.nextTick()
        await click(button('生成计数分享预览'))
        const newSummary = summaryArea().props.value
        assert.equal(button('复制计数摘要').props.disabled, false, 'filter invalidation releases the old copying flag')
        const beforeStaleCopy = clipboard.length
        await stalePendingSummary(); await vue.nextTick()
        assert.equal(clipboard.length, beforeStaleCopy, 'an old callback cannot send the new summary')
        const newSummaryDelay = summaryDelay = Promise.withResolvers()
        const newPendingSummary = button('复制计数摘要').props.onClick()
        await vue.nextTick()
        assert.ok(button('正在复制…').props.disabled)
        oldSummaryDelay.resolve()
        await pendingSummary; await vue.nextTick()
        assert.ok(button('正在复制…').props.disabled, 'the old finally block cannot clear the newer copy state')
        newSummaryDelay.resolve()
        await newPendingSummary; await vue.nextTick()
        summaryDelay = undefined
        assert.equal(summaryArea().props.value, newSummary)
        assert.match(textOf(root), /浏览器已确认复制当前计数摘要/u, 'only the new copy may claim success')
        assert.equal(clipboard.at(-1), newSummary)
        await click(button('清除分享显示'))
        assert.equal(summaryArea(), undefined)
        await click(button('重置历史筛选'))
        await click(rollback())
        const staleExternal = button('确认回退草案').props.onClick
        const externalRevision = JSON.stringify(JSON.parse(before).map((row, index) => index === 0 ? { ...row, q: 'other-tab revision' } : row))
        values.set(searchFilters.presetKey, externalRevision)
        await staleExternal(); await vue.nextTick()
        assert.equal(values.get(searchFilters.presetKey), externalRevision, 'rollback rechecks the exact local-storage baseline')
        assert.equal(writes.length, beforeWrites, 'a stale baseline cannot write presets')
        assert.equal(applied.length, beforeApplied)
        assert.equal(labelled('导入方案名称 1').props.value, 'Newer tab', 'history invalidation preserves the import draft')
        assert.equal(labelled('导入冲突处理：第 1 项').props.value, 'skip')
        assert.equal(labelled('导入冲突处理：第 2 项').props.value, 'skip')
        assert.equal(button('确认回退草案'), undefined)
        values.set(searchFilters.presetKey, before)
        storageListeners.get('storage')({ key: searchFilters.presetKey })
        await vue.nextTick()
      })
      await t.test('Block79 selected preset conflicts require a preview and persist the whole guarded plan exactly once', async () => {
        const beforeWrites = writes.length
        const beforeApplied = applied.length
        await previewBatch([{ name: 'Newer tab', q: 'batch replacement' }, { name: 'Batch copy', q: 'batch new filters' }])
        await click(button('所选冲突替换'))
        assert.match(textOf(root), /1 项没有唯一冲突目标，保留原选择/)
        assert.equal(labelled('导入冲突处理：第 1 项').props.value, 'replace')
        assert.equal(labelled('导入冲突处理：第 2 项').props.value, 'copy')
        await click(button('预览所选冲突的批量确认'))
        assert.equal(writes.length, beforeWrites, 'batch preview performs no persistence')
        await click(button('取消批量确认'))
        assert.equal(writes.length, beforeWrites, 'cancelling keeps the existing presets untouched')
        await click(button('预览所选冲突的批量确认'))
        const confirm = button('确认批量导入方案').props.onClick
        await confirm(); await vue.nextTick()
        await confirm(); await vue.nextTick()
        assert.equal(writes.length, beforeWrites + 1, 'repeated captured callback cannot write twice')
        assert.deepEqual(JSON.parse(values.get(searchFilters.presetKey)).map(row => [row.name, row.q, !!row.default]), [
          ['Newer tab', 'batch replacement', true], ['Copied search', 'copied filters', false], ['Batch copy', 'batch new filters', false],
        ])
        assert.equal(applied.length, beforeApplied, 'batch import never applies filters')
      })
      await t.test('Block79 old batch confirmations cannot adopt renamed, reselected or replacement-file drafts', async () => {
        const before = values.get(searchFilters.presetKey)
        const beforeWrites = writes.length
        await previewBatch([{ name: 'Fourth view', q: 'fourth' }, { name: 'Fifth view', q: 'fifth' }])
        await click(button('预览所选冲突的批量确认'))
        const stale = button('确认批量导入方案').props.onClick
        labelled('导入方案名称 2').props.onInput({ target: { value: 'Renamed fifth' } }); await vue.nextTick()
        await click(button('预览所选冲突的批量确认'))
        await stale(); await vue.nextTick()
        assert.equal(values.get(searchFilters.presetKey), before)
        assert.ok(button('确认批量导入方案'), 'old confirmation must not consume a newer preview')
        const current = button('确认批量导入方案').props.onClick
        labelled('导入第 2 个方案').props.onChange({ target: { checked: false } }); await vue.nextTick()
        const beforeStaleCall = writes.length
        await current(); await vue.nextTick()
        assert.equal(writes.length, beforeStaleCall, 'changing the selection invalidates the captured confirmation')
        assert.equal(button('确认批量导入方案'), undefined)
        assert.equal(button('预览所选冲突的批量确认').props.disabled, false)
        await click(button('清空批量选择'))
        assert.equal(button('预览所选冲突的批量确认').props.disabled, true)
        await click(button('选择全部导入项'))
        await click(button('预览所选冲突的批量确认'))
        const previousFile = button('确认批量导入方案').props.onClick
        await previewBatch([{ name: 'Replacement file', q: 'replacement file' }])
        await click(button('预览所选冲突的批量确认'))
        await previousFile(); await vue.nextTick()
        assert.equal(values.get(searchFilters.presetKey), before)
        const beforeClose = button('确认批量导入方案').props.onClick
        await click(button('取消方案导入'))
        await beforeClose(); await vue.nextTick()
        assert.equal(writes.length, beforeWrites)
        assert.equal(values.get(searchFilters.presetKey), before)
      })
      await t.test('Block79 batch confirmation respects storage CAS both with and without a storage event', async () => {
        const beforeWrites = writes.length
        const beforeApplied = applied.length
        for (const notify of [false, true]) {
          await previewBatch([{ name: `Candidate ${notify}`, q: 'candidate' }])
          await click(button('预览所选冲突的批量确认'))
          const stale = button('确认批量导入方案').props.onClick
          const newer = JSON.stringify(JSON.parse(values.get(searchFilters.presetKey)).map((row, index) =>
            index === 0 ? { ...row, q: `other-tab-${notify}` } : row))
          values.set(searchFilters.presetKey, newer)
          if (notify) { storageListeners.get('storage')({ key: searchFilters.presetKey }); await vue.nextTick() }
          await stale(); await vue.nextTick()
          assert.equal(values.get(searchFilters.presetKey), newer, 'no stale batch can replace another tab revision')
          assert.equal(button('确认批量导入方案'), undefined)
        }
        assert.equal(writes.length, beforeWrites)
        assert.equal(applied.length, beforeApplied)
      })
      await t.test('Block79 batch skip and five-preset capacity blockers cannot partially write a selection', async () => {
        const beforeWrites = writes.length
        const before = values.get(searchFilters.presetKey)
        await previewBatch([{ name: 'Fourth', q: 'fourth' }, { name: 'Fifth', q: 'fifth' }, { name: 'Sixth', q: 'sixth' }])
        assert.match(textOf(root), /超出 1 个/)
        assert.equal(button('预览所选冲突的批量确认').props.disabled, true)
        await click(button('预览所选冲突的批量确认'))
        assert.equal(button('确认批量导入方案'), undefined)
        await click(button('所选全部跳过'))
        assert.match(textOf(root), /已选 0 \/ 3 项/)
        assert.equal(button('所选全部另存').props.disabled, true)
        assert.equal(button('预览所选冲突的批量确认').props.disabled, true)
        assert.equal(writes.length, beforeWrites)
        assert.equal(values.get(searchFilters.presetKey), before)
      })
    } finally { app.unmount() }
  } finally {
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
  }
})

test('reading-data migration is an explicitly opened dynamic panel', async () => {
  const source = readFileSync(new URL('../src/components/BlogReadingMemoryTools.vue', import.meta.url), 'utf8')
  const parent = readFileSync(new URL('../src/components/BlogReadingQueue.vue', import.meta.url), 'utf8')
  const { descriptor, errors } = parse(source)
  assert.deepEqual(errors, [])
  compileScript(descriptor, { id: 'block72-reading-memory' })
  assert.match(parent, /defineAsyncComponent\(\(\) => import\('\@\/components\/BlogReadingMemoryTools\.vue'\)\)/)
  assert.match(parent, /<ReadingMemoryTools v-if="progressToolsOpen" @updated="refreshProgress" \/>/)
  assert.match(source, /确认合并/)
  assert.match(source, /文件为明文/)
  assert.match(source, /download="tangwz-reading-progress\.json"/)
})
