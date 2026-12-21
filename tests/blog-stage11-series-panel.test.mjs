import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as collections from '../src/lib/blog-collections-minimal.ts'

const helperCode = ts.transpileModule(readFileSync(new URL('../src/lib/blog-series-navigation.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const helperModule = { exports: {} }
vm.runInNewContext(helperCode, { module: helperModule, exports: helperModule.exports, require(id) {
  if (id === '@/lib/blog-collections-minimal') return collections
  if (id === './blog-recommendations.ts') return { rankLoadedBlogRecommendations: () => [] }
  assert.fail(`Unexpected import ${id}`)
} })
const seriesNavigation = helperModule.exports

const source = readFileSync(new URL('../src/components/BlogSeriesNavigation.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor
const compiled = compileScript(descriptor, { id: 'stage11-series-panel', inlineTemplate: true }).content
const code = ts.transpileModule(compiled, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

function harness(t, initial = {}) {
  const accesses = []
  const blocked = Object.fromEntries(['fetch', 'XMLHttpRequest', 'WebSocket', 'localStorage', 'sessionStorage'].map(key => [key, {
    get() { accesses.push(key); throw new Error(`Unexpected ${key} access`) },
  }]))
  const globals = Object.defineProperties({}, blocked)
  const module = { exports: {} }
  vm.runInNewContext(code, {
    ...globals, module, exports: module.exports,
    require(id) {
      if (id === 'vue') return vue
      if (id === 'vue-router') return { RouterLink: { props: ['to'], setup(props, { slots }) { return () => vue.h('a', { to: props.to }, slots.default?.()) } } }
      if (id === '@/lib/api') return {}
      if (id === '@/lib/blog-series-navigation') return seriesNavigation
      assert.fail(`Unexpected import: ${id}`)
    },
  })
  const component = module.exports.default
  const props = vue.reactive({ slug: 'current', title: 'Current article', tags: '系列:alpha, 系列:beta', createdAt: 3000, posts: [], loading: false, error: false, ...initial })
  class Node {
    constructor(type) { this.type = type; this.children = []; this.parent = null; this.props = {}; this.value = '' }
  }
  const remove = node => { if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = null }
  const renderer = vue.createRenderer({
    createElement: type => new Node(type), createText: text => Object.assign(new Node('#text'), { text }), createComment: text => Object.assign(new Node('#comment'), { text }),
    setText: (node, text) => { node.text = text }, setElementText: (node, text) => { node.children = []; node.text = text },
    parentNode: node => node.parent, nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    insert(node, parent, anchor = null) { remove(node); node.parent = parent; parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, node) },
    remove, patchProp(node, key, _old, value) { if (key === 'value') node.value = value ?? ''; if (value === null || value === undefined) delete node.props[key]; else node.props[key] = value },
  })
  const app = renderer.createApp({ render: () => vue.h(component, props) })
  const root = new Node('root')
  app.mount(root)
  t.after(() => { app.unmount(); assert.deepEqual(accesses, []) })
  const all = (type, node = root) => [...(node.type === type ? [node] : []), ...node.children.flatMap(child => all(type, child))]
  const text = node => String(node.text ?? '') + node.children.filter(child => child.type !== '#comment').map(text).join('')
  return { props, root, all, text, app }
}

test('mounted directory is immediately visible; each series shows bounded loaded links, exact collection URL and current marker', async t => {
  const h = harness(t, { posts: [
    { slug: 'earlier', title: 'Earlier', tags: '系列:alpha', created_at: 1000 },
    { slug: 'later', title: 'Later', tags: '系列:alpha, 系列:beta', created_at: 5000 },
    { slug: 'unrelated', title: 'Unrelated', tags: '随笔', created_at: 2000 },
  ] })
  const details = h.all('details')[0]
  assert.equal(details.props.open, '', 'the explicit article tool opens the directory')
  assert.match(h.text(h.all('summary')[0]), /系列目录.*已加载范围/)
  assert.doesNotMatch(h.text(h.all('summary')[0]), /明确展开/, 'the hint must not claim the native disclosure is always expanded')
  assert.equal(h.all('select').length, 1)
  assert.equal(h.all('option').length, 2)
  const links = h.all('a', h.all('ol')[0]).concat(h.all('a').filter(link => link.props.to?.query))
  assert.deepEqual(links.map(link => h.text(link)), ['Later', 'Earlier', '查看此系列标签下的文章'])
  const plain = value => JSON.parse(JSON.stringify(value))
  assert.deepEqual(plain(links[0].props.to), { name: 'blog-post', params: { slug: 'later' } })
  assert.deepEqual(plain(links[1].props.to), { name: 'blog-post', params: { slug: 'earlier' } })
  assert.deepEqual(plain(links[2].props.to), { path: '/blog', query: { collection: '系列:alpha' } })
  const current = h.all('span').find(node => node.props['aria-current'] === 'page')
  assert.match(h.text(current), /Current article.*正在阅读/)
  assert.equal(h.all('span').some(node => node.props.class === 'series-current-label' && node.props['aria-current'] === 'page'), false)
  assert.equal(h.all('li').length, 3)
  assert.match(h.text(h.all('p')[0]), /已加载文章.*日期顺序不代表编辑章节顺序/)
  const position = h.all('p').find(item => item.props.role === 'status')
  assert.match(h.text(position), /已加载目录第 2 \/ 3 项/)
  assert.match(h.text(position), /不代表章节顺序或完整系列进度/)
  assert.equal(h.all('a').some(link => h.text(link) === 'Unrelated'), false)
})

test('full-width series collection URL is accepted by the shared list filter parser', t => {
  const h = harness(t, { tags: '系列：Road', posts: [] })
  const link = h.all('a').find(item => item.props.to?.query)
  assert.equal(collections.parseBlogCollectionTag(link.props.to.query.collection).tag, '系列：Road')
})

test('selection switches among current series, and slug/tag changes reset to first available series', async t => {
  const h = harness(t, { posts: [
    { slug: 'other', title: 'Other series entry', tags: '系列:beta', created_at: 2000 },
  ] })
  const select = h.all('select')[0]
  select.value = '系列:beta'
  select.props.onChange({ target: select })
  await vue.nextTick()
  assert.equal(h.all('li').length, 2)
  assert.match(h.text(h.all('p').find(item => item.props.role === 'status')), /已加载目录第 1 \/ 2 项/)
  assert.equal(h.text(h.all('a').find(link => link.props.to?.query)), '查看此系列标签下的文章')
  h.props.slug = 'next'
  h.props.title = 'Next article'
  h.props.tags = '系列:gamma, 系列:beta'
  await vue.nextTick()
  assert.equal(h.all('select')[0].value, '系列:gamma')
  assert.equal(h.all('span').some(node => node.props['aria-current'] === 'page' && /Next article.*正在阅读/.test(h.text(node))), true)
})

test('tag-only metadata updates retain a selected series while membership still exists', async t => {
  const h = harness(t, { posts: [{ slug: 'beta', title: 'Beta', tags: '系列:beta', created_at: 2000 }] })
  const select = h.all('select')[0]
  select.value = '系列:beta'
  select.props.onChange({ target: select })
  await vue.nextTick()
  h.props.tags = '随笔,系列:alpha,系列:beta,新标签'
  await vue.nextTick()
  assert.equal(select.value, '系列:beta', 'unrelated tag edits must not discard deliberate series selection')
  assert.equal(h.all('li').length, 2)
  h.props.tags = '系列:alpha'
  await vue.nextTick()
  assert.equal(select.value, '系列:alpha', 'removed series still falls back to a live group')
})

test('the initially displayed series survives tag reordering without an explicit picker change', async t => {
  const h = harness(t)
  assert.equal(h.all('select')[0].value, '系列:alpha')
  h.props.tags = '系列:beta,系列:alpha'
  await vue.nextTick()
  assert.equal(h.all('select')[0].value, '系列:alpha', 'metadata ordering must not silently switch the directory being read')
  h.props.tags = '系列:beta'
  await vue.nextTick()
  assert.equal(h.all('select')[0].value, '系列:beta', 'a removed initial series falls back to an available group')
})

test('invalid series selection preserves the chosen loaded group and restores the native field', async t => {
  const h = harness(t, { posts: [{ slug: 'beta', title: 'Beta', tags: '系列:beta', created_at: 2000 }] })
  const select = h.all('select')[0]
  select.value = '系列:beta'
  select.props.onChange({ target: select })
  await vue.nextTick()
  assert.equal(select.value, '系列:beta')
  assert.equal(h.all('li').length, 2)
  for (const value of ['', '系列:missing', '<script>']) {
    select.value = value
    select.props.onChange({ target: select })
    await vue.nextTick()
    assert.equal(select.value, '系列:beta')
    assert.equal(h.all('li').length, 2)
    assert.equal(h.all('a').find(link => link.props.to?.query).props.to.query.collection, '系列:beta')
  }
})

test('empty, loading and failed-summary states are honest and do not invent complete counts', async t => {
  const h = harness(t, { tags: '随笔', loading: true, error: true })
  assert.match(h.text(h.all('section')[0]), /正在整理已加载的近期文章摘要/)
  assert.match(h.text(h.all('section')[0]), /加载失败/)
  assert.equal(h.all('a').length, 0)
  h.props.loading = false
  await vue.nextTick()
  assert.match(h.text(h.all('section')[0]), /没有可用的系列目录/)
})

test('adjacent navigation links follow the selected loaded directory, not chapter or date-direction claims', t => {
  const h = harness(t, { posts: [
    { slug: 'older', title: 'Older entry', tags: '系列:alpha', created_at: 1000 },
    { slug: 'newer', title: 'Newer entry', tags: '系列:alpha', created_at: 5000 },
    { slug: 'unrelated', title: 'Not in series', tags: '随笔', created_at: 4000 },
  ] })
  const nav = h.all('nav')[0]
  assert.equal(nav.props['aria-label'], '本系列已加载目录相邻文章')
  const links = h.all('a', nav)
  assert.deepEqual(links.map(link => link.props.to.params.slug), ['newer', 'older'])
  assert.match(h.text(links[0]), /已加载上一项.*Newer entry/)
  assert.match(h.text(links[1]), /已加载下一项.*Older entry/)
  assert.ok(links.every(link => link.props.class.includes('series-link')))
  assert.ok(links.every(link => link.props.tabindex === undefined && !link.props.onKeydown), 'native RouterLinks retain keyboard navigation without custom interception')
  assert.doesNotMatch(h.text(nav), /上一章|下一章|完整系列|更新一篇|更早一篇/)
})

test('adjacent boundaries and targets react to series selection and changed current article', async t => {
  const h = harness(t, { posts: [
    { slug: 'older', title: 'Older', tags: '系列:alpha', created_at: 1000 },
    { slug: 'newer', title: 'Newer', tags: '系列:beta', created_at: 5000 },
  ] })
  assert.match(h.text(h.all('nav')[0]), /已加载目录中没有上一项/)
  assert.deepEqual(h.all('a', h.all('nav')[0]).map(link => link.props.to.params.slug), ['older'])
  const select = h.all('select')[0]
  select.value = '系列:beta'
  select.props.onChange({ target: select })
  await vue.nextTick()
  assert.match(h.text(h.all('nav')[0]), /已加载目录中没有下一项/)
  assert.deepEqual(h.all('a', h.all('nav')[0]).map(link => link.props.to.params.slug), ['newer'])
  h.props.slug = 'older'
  h.props.createdAt = 1000
  await vue.nextTick()
  assert.equal(h.all('select')[0].value, '系列:alpha')
  assert.equal(h.all('a', h.all('nav')[0]).length, 0, 'duplicate current summary is not a self link')
  assert.match(h.text(h.all('nav')[0]), /已加载目录中没有上一项.*已加载目录中没有下一项/)
})

test('single loaded entry and later summaries expose only available adjacent targets, even after a partial failure', async t => {
  const h = harness(t, { loading: true })
  const initial = h.all('nav')[0]
  assert.equal(h.all('a', initial).length, 0)
  assert.match(h.text(initial), /已加载目录中没有上一项.*已加载目录中没有下一项/)
  h.props.posts = [
    { slug: 'tie-a', title: '', tags: '系列:alpha', created_at: 3000 },
    { slug: 'unknown-date', title: 'Date unknown', tags: '系列:alpha', created_at: null },
  ]
  h.props.loading = false
  h.props.error = true
  await vue.nextTick()
  const nav = h.all('nav')[0]
  assert.deepEqual(h.all('a', nav).map(link => link.props.to.params.slug), ['tie-a'], 'same-date slug tie follows the existing directory order')
  assert.match(h.text(nav), /已加载下一项.*tie-a/, 'empty titles still have an accessible route name')
  h.props.posts = [{ slug: 'unknown-date', title: 'Date unknown', tags: '系列:alpha', created_at: null }]
  await vue.nextTick()
  assert.deepEqual(h.all('a', h.all('nav')[0]).map(link => link.props.to.params.slug), ['unknown-date'])
  h.props.tags = '随笔'
  await vue.nextTick()
  assert.equal(h.all('nav').length, 0, 'removed membership cannot retain stale navigation')
})

test('panel keeps print hidden and native controls at touch-friendly minimum size', () => {
  assert.match(source, /@media print\s*\{[^}]*\.series-navigation\s*\{\s*display:\s*none/s)
  assert.match(source, /\.series-picker select[^}]*min-height:\s*44px/s)
  assert.match(source, /\.series-link, \.series-collection[^}]*min-height:\s*44px/s)
  assert.match(source, /\.series-step\s*\{[^}]*min-width:\s*44px/s)
  assert.match(source, /a:focus-visible\s*\{[^}]*outline:\s*2px/s)
})
