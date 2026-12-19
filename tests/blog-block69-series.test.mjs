import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as collections from '../src/lib/blog-collections.ts'

const memoryKey = 'tangwz:blog-reading-progress'
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const post = (slug, tags, created_at = 1000, author = 'tangwz') => ({ slug, title: slug, tags, created_at, author })
const plain = value => JSON.parse(JSON.stringify(value))
function evaluate(text, imports, globals = {}) {
  const module = { exports: {} }
  const code = ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  vm.runInNewContext(code, { ...globals, module, exports: module.exports, require(id) {
    assert.ok(Object.hasOwn(imports, id), `Unexpected import ${id}`)
    return imports[id]
  } })
  return module.exports
}

test('Block69 collection browser filters kinds and literal normalized names before bounded local paging', () => {
  const groups = collections.extractBlogCollections(Array.from({ length: 20 }, (_, i) => post(`p${i}`, `${i % 2 ? '系列' : '专栏'}:Group ${i}`)))
  assert.equal(collections.browseBlogCollections(groups, { kind: 'series', query: 'ＧＲＯＵＰ', order: 'loaded' }).length, 10)
  assert.deepEqual(collections.browseBlogCollections(groups, { kind: 'column', query: 'group 18', order: 'loaded' }).map(g => g.name), ['Group 18'])
  assert.deepEqual(collections.browseBlogCollections(groups, { kind: 'all', query: 'x'.repeat(81), order: 'loaded' }), [])
  const tied = [{ ...groups[0], count: 2 }, { ...groups[1], count: 3 }, { ...groups[2], count: 3 }]
  assert.deepEqual(collections.browseBlogCollections(tied, { kind: 'all', query: '', order: 'count' }).map(g => g.count), [3, 3, 2])
  assert.deepEqual(collections.browseBlogCollections(tied, { kind: 'all', query: '', order: 'count' }).map(g => g.key), [tied[1].key, tied[2].key, tied[0].key])
  assert.equal(groups[0].name, 'Group 0', 'browsing never mutates the source catalog')
})

test('Block69 loaded recommendations prefer canonical shared collections then shared topic count with deterministic date/slug ties', () => {
  const current = post('current', '系列:Road,JS,Vue', 5000)
  const rows = [post('z', 'JS', 4900), post('b', 'JS,Vue', 3000), post('a', 'JS,Vue', 3000), post('series', '系列：Road', 1000), post('column', '专栏:Elsewhere', 5000), post('unrelated', 'Other')]
  const ranked = collections.rankLoadedBlogRecommendations(current, rows)
  assert.deepEqual(ranked.map(item => item.post.slug), ['series', 'a', 'b'])
  assert.match(ranked[0].reason, /同系列.*Road/)
  assert.match(ranked[1].reason, /2 个共同主题/)
  assert.deepEqual(collections.rankLoadedBlogRecommendations(current, [...rows].reverse()).map(item => item.post.slug), ['series', 'a', 'b'])
})

test('Block69 recommendation scoring is bounded to twelve supplied rows, three results and deduplicated tags/slugs', () => {
  const current = post('current', 'JS')
  const rows = [current, post('a', 'JS,JS,JS'), post('a', 'JS'), post('b', 'JS'), post('bad', 'JS,' + 'x'.repeat(1001)), post('..', 'JS'), ...Array.from({ length: 6 }, (_, i) => post(`none${i}`, 'other')), post('outside', 'JS')]
  assert.deepEqual(collections.rankLoadedBlogRecommendations(current, rows).map(item => item.post.slug), ['a', 'b'])
  assert.equal(collections.rankLoadedBlogRecommendations(current, Array.from({ length: 12 }, (_, i) => post(`p${i}`, 'JS'))).length, 3)
  assert.deepEqual(collections.rankLoadedBlogRecommendations(post('current', ''), rows), [])
})

test('Block69 series progress distinguishes absent records, zero and end positions without claiming completion', () => {
  const helper = evaluate(read('src/lib/blog-series-progress.ts'), {})
  const rows = [{ slug: 'current', title: 'Current', isCurrent: true }, { slug: 'zero', title: 'Zero' }, { slug: 'end', title: 'End' }, { slug: 'none', title: 'None' }]
  const records = { current: { ratio: .45, updatedAt: 30 }, zero: { ratio: 0, updatedAt: 20 }, end: { ratio: 1, updatedAt: 10 } }
  const result = helper.deriveBlogSeriesProgress(rows, slug => ({ record: records[slug] ?? null, sessionOnly: false }))
  assert.equal(result.recorded, 3)
  assert.equal(result.total, 4)
  assert.deepEqual(plain(result.items.map(item => [item.slug, item.percent])), [['current', 45], ['zero', 0], ['end', 100], ['none', null]])
  assert.equal(result.resume.slug, 'zero', 'resume chooses latest non-current saved position below the end')
  assert.equal(result.explore.slug, 'none', 'missing memory is described as no record, not unread')
  assert.deepEqual(plain(rows), [{ slug: 'current', title: 'Current', isCurrent: true }, { slug: 'zero', title: 'Zero' }, { slug: 'end', title: 'End' }, { slug: 'none', title: 'None' }])
})

test('Block69 progress handles invalid readers and records, deduplicates, bounds reads and reports session-only fallback', () => {
  const helper = evaluate(read('src/lib/blog-series-progress.ts'), {})
  let calls = 0
  const rows = [{ slug: 'same' }, { slug: 'same' }, ...Array.from({ length: 20 }, (_, i) => ({ slug: `p${i}` }))]
  const result = helper.deriveBlogSeriesProgress(rows, slug => {
    calls++
    if (slug === 'same') return { record: { ratio: NaN, updatedAt: 1 }, sessionOnly: true }
    if (slug === 'p0') throw new Error('unavailable')
    return { record: { ratio: 2, updatedAt: 1 }, sessionOnly: false }
  })
  assert.ok(calls <= 13)
  assert.ok(result.total <= 13)
  assert.equal(result.recorded, 0)
  assert.equal(result.sessionOnly, true)
  assert.equal(result.unavailable, true)
  assert.equal(result.items.find(item => item.slug === 'p0').unavailable, true)
  assert.notEqual(result.explore?.slug, 'p0', 'an unavailable record must not be suggested as absent')
})

function mountProgress(t, initial = {}) {
  const calls = [], mounted = [], unmounted = [], listeners = new Map()
  const memory = new Map([['a', { ratio: .4, updatedAt: 2000 }], ['b', { ratio: 0, updatedAt: 1000 }]])
  const window = { localStorage: {}, addEventListener(type, fn) { listeners.set(type, fn) }, removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type) } }
  const helper = evaluate(read('src/lib/blog-series-progress.ts'), {})
  const descriptor = parse(read('src/components/BlogSeriesProgress.vue')).descriptor
  const component = evaluate(compileScript(descriptor, { id: 'block69-progress', inlineTemplate: true }).content, {
    vue: { ...vue, onMounted: fn => mounted.push(fn), onBeforeUnmount: fn => unmounted.push(fn) },
    'vue-router': { RouterLink: { props: ['to'], setup(props, { slots }) { return () => vue.h('a', { to: props.to }, slots.default?.()) } } },
    '@/lib/blog-series-progress': helper,
    '@/lib/blog-reading-memory': { READING_MEMORY_KEY: memoryKey, readReadingMemory(slug) { calls.push(slug); return { record: memory.get(slug) ?? null, sessionOnly: false } } },
  }, { window }).default
  const props = vue.reactive({ posts: [{ slug: 'a', title: 'A', isCurrent: true }, { slug: 'b', title: 'B' }], ...initial })
  class Node { constructor(type) { this.type = type; this.children = []; this.props = {}; this.parent = null } }
  const remove = node => { if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = null }
  const renderer = vue.createRenderer({ createElement: type => new Node(type), createText: text => Object.assign(new Node('#text'), { text }), createComment: () => new Node('#comment'),
    setText: (node, text) => { node.text = text }, setElementText: (node, text) => { node.children = []; node.text = text },
    parentNode: node => node.parent, nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    insert(node, parent, anchor = null) { remove(node); node.parent = parent; parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, node) }, remove,
    patchProp(node, key, _old, value) { node.props[key] = value },
  })
  const app = renderer.createApp({ render: () => vue.h(component, props) })
  const root = new Node('root')
  app.mount(root); mounted.forEach(fn => fn())
  let disposed = false
  const unmount = () => {
    if (disposed) return
    disposed = true
    unmounted.forEach(fn => fn()); app.unmount()
  }
  t.after(unmount)
  const all = (type, node = root) => [...(node.type === type ? [node] : []), ...node.children.flatMap(child => all(type, child))]
  const text = node => String(node.text ?? '') + node.children.filter(child => child.type !== '#comment').map(text).join('')
  return { props, calls, memory, listeners, all, text, root, window, unmount }
}

test('Block70 series position filter selects saved, absent and unavailable categories without re-reading', async t => {
  const h = mountProgress(t)
  const select = h.all('select')[0]
  assert.equal(select.props.value, 'all')
  select.props.onChange({ target: { value: 'saved' } }); await vue.nextTick()
  assert.match(h.text(h.root), /当前显示 2 \/ 2 项/)
  assert.doesNotMatch(h.text(h.root), /无本机位置记录/)
  assert.deepEqual([...new Set(h.all('a').filter(link => link.props.to).map(link => link.props.to.params.slug))].sort(), ['a', 'b'], 'each visible directory title remains a real navigation target')
  const rowLink = h.all('a').find(link => link.props.to?.params.slug === 'b')
  assert.ok(rowLink, 'saved position can be opened directly from its filtered row')
  select.props.onChange({ target: { value: 'absent' } }); await vue.nextTick()
  assert.equal(h.text(h.root).includes('无本机位置记录'), false)
  assert.match(h.text(h.root), /当前显示 0 \/ 2 项/)
  assert.deepEqual(h.calls, ['a', 'b'], 'filtering is local and does not reread storage')
})

test('Block69 mounted progress reads only explicitly opened directory slugs and refreshes without writes or requests', async t => {
  const h = mountProgress(t)
  assert.deepEqual(h.calls, ['a', 'b'])
  assert.match(h.text(h.root), /有本机位置记录 2 \/ 2/)
  assert.match(h.text(h.root), /位置 40%/)
  assert.match(h.text(h.root), /位置 0%/)
  assert.match(h.text(h.root), /不代表读完/)
  const resume = h.all('a').find(node => /继续/.test(h.text(node)))
  assert.deepEqual(plain(resume.props.to), { name: 'blog-post', params: { slug: 'b' } })
  h.memory.set('b', { ratio: .6, updatedAt: 4000 })
  h.all('button')[0].props.onClick(); await vue.nextTick()
  assert.match(h.text(h.root), /位置 60%/)
  h.props.posts = [{ slug: 'c', title: 'C' }]; await vue.nextTick()
  assert.match(h.text(h.root), /有本机位置记录 0 \/ 1/)
  assert.doesNotMatch(h.text(h.root), /位置 60%|继续.*B/)
  assert.deepEqual(h.calls, ['a', 'b', 'a', 'b', 'c'])
})

test('Block97 mounted series observes only its storage namespace and ignores stale event payloads', async t => {
  const h = mountProgress(t)
  const readsBeforeStorage = h.calls.length
  const listener = h.listeners.get('storage')
  assert.equal(typeof listener, 'function')
  assert.equal(h.listeners.size, 1, 'one listener is installed only while the directory is mounted')
  h.memory.set('b', { ratio: .8, updatedAt: 5000 })
  listener({ key: 'unrelated', storageArea: h.window.localStorage })
  listener({ key: memoryKey, storageArea: {} })
  assert.equal(h.calls.length, readsBeforeStorage, 'unrelated keys and storage areas do not reread progress')
  listener({ key: memoryKey, storageArea: h.window.localStorage, newValue: 'delayed or invalid payload' })
  await vue.nextTick()
  assert.equal(h.calls.length, readsBeforeStorage + 2)
  assert.match(h.text(h.root), /位置 80%/, 'the existing directory uses the current reader, not event.newValue')
  h.memory.clear()
  listener({ key: null, storageArea: h.window.localStorage, newValue: 'older data' })
  await vue.nextTick()
  assert.equal(h.calls.length, readsBeforeStorage + 4, 'a storage clear refreshes the bounded current directory once')
  assert.match(h.text(h.root), /有本机位置记录 0 \/ 2/)
  assert.doesNotMatch(h.text(h.root), /位置 80%|继续上次保留位置/)
  Object.defineProperty(h.window, 'localStorage', { get() { throw new Error('blocked') } })
  assert.doesNotThrow(() => listener({ key: memoryKey }))
  assert.equal(h.calls.length, readsBeforeStorage + 4, 'a blocked storage accessor does not break the directory')
  h.unmount()
  assert.equal(h.listeners.size, 0, 'the namespaced listener is removed when the optional directory closes')
})

test('Block69 series tool integrates progress and three loaded recommendations without changing article fetch scope', () => {
  const source = read('src/components/BlogSeriesNavigation.vue')
  assert.match(source, /<BlogSeriesProgress[^>]*:posts="selectedGroup\.posts"/)
  assert.match(source, /rankLoadedBlogRecommendations\(current\.value, props\.posts\)/)
  assert.match(source, /recommendation\.reason/)
  assert.doesNotMatch(source, /fetchPosts|fetch\s*\(|setInterval|localStorage\.set/)
  const article = read('src/views/BlogPostView.vue')
  assert.match(article, /await import\('@\/lib\/blog-recommendations'\)/)
  assert.match(article, /rankLoadedBlogRecommendations\(article, windowPosts\)/)
  assert.match(article, /relatedReasons\.get\(related\.slug\)/)
  assert.match(article, /同系列或专栏优先/)
})

test('Block69 collection sidebar exposes useful loaded-only browse controls and selected topic directory', () => {
  const source = read('src/views/BlogListView.vue')
  assert.match(source, /v-model="collectionSearch"/)
  assert.match(source, /v-model="collectionKind"/)
  assert.match(source, /v-model="collectionOrder"/)
  assert.match(source, /collectionVisibleLimit \+= COLLECTION_DISPLAY_LIMIT/)
  assert.match(source, /import\('@\/components\/BlogCollectionDirectory\.vue'\)/)
  assert.match(source, /<BlogCollectionDirectory v-if="selectedCollectionInfo" :key="selectedCollectionInfo.tag"\s+:collection="selectedCollectionInfo" :posts="posts"/)
  assert.doesNotMatch(source, /loadedBlogCollectionDirectory/)
  const directory = read('src/components/BlogCollectionDirectory.vue')
  assert.match(directory, /专题目录/)
  assert.match(directory, /loadedBlogCollectionDirectory\(props.posts, props.collection.tag\)/)
  assert.match(directory, /limit \+= 12/)
  assert.doesNotMatch(directory, /fetchPosts|fetch\s*\(|localStorage/)
})
