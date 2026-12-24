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
const compiled = compileScript(parse(source).descriptor, { id: 'stage13-series-directory', inlineTemplate: true }).content
const code = ts.transpileModule(compiled, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

function mount(t, initial = {}, instances = 1) {
  const module = { exports: {} }
  vm.runInNewContext(code, {
    module, exports: module.exports,
    require(id) {
      if (id === 'vue') return vue
      if (id === 'vue-router') return { RouterLink: { props: ['to'], setup(props, { slots }) { return () => vue.h('a', { to: props.to }, slots.default?.()) } } }
      if (id === '@/lib/api') return {}
      if (id === '@/lib/blog-series-navigation') return seriesNavigation
      assert.fail(`Unexpected import: ${id}`)
    },
  })
  const component = module.exports.default
  const props = vue.reactive({ slug: 'current', title: 'Current article title', tags: '系列:alpha', createdAt: 3000, posts: [], loading: false, error: false, ...initial })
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
  const app = renderer.createApp({ render: () => Array.from({ length: instances }, () => vue.h(component, props)) })
  const root = new Node('root')
  app.mount(root)
  t.after(() => app.unmount())
  const all = (type, node = root) => [...(node.type === type ? [node] : []), ...node.children.flatMap(child => all(type, child))]
  const text = node => String(node.text ?? '') + node.children.filter(child => child.type !== '#comment').map(text).join('')
  return { props, root, all, text }
}

test('loaded directory makes the current entry, dates, and bounded rank easy to scan', t => {
  const h = mount(t, { posts: [
    { slug: 'older', title: 'Older entry', tags: '系列:alpha', created_at: 1000 },
    { slug: 'newer', title: 'Newer entry', tags: '系列:alpha', created_at: 5000 },
  ] })
  const list = h.all('ol')[0]
  assert.equal(list.props['aria-label'], '本系列已加载文章目录')
  assert.deepEqual(h.all('li').map(item => h.text(item).match(/^\d+/)?.[0]), ['1', '2', '3'])
  const currentEntry = h.all('span').find(item => item.props.class === 'series-current')
  const currentLabel = h.all('span').find(item => item.props.class === 'series-current-label')
  assert.match(h.text(currentEntry), /Current article title.*正在阅读/)
  assert.equal(currentEntry.props['aria-current'], 'page', 'the current-page state labels the entry title and status together')
  assert.equal(currentLabel.props['aria-current'], undefined, 'the status hint does not carry current-page semantics by itself')
  assert.equal(h.all('time').length, 3)
  assert.match(h.text(h.all('p').find(item => item.props.role === 'status')), /已加载目录第 2 \/ 3 项/)
  assert.match(h.text(h.all('p').find(item => item.props.class === 'series-scope')), /不代表完整系列/)
})

test('Unix epoch publication dates remain visible and sort before unknown dates', t => {
  const h = mount(t, { createdAt: 0, posts: [
    { slug: 'newer', title: 'Newer', tags: '系列:alpha', created_at: 1000 },
    { slug: 'unknown', title: 'Unknown', tags: '系列:alpha', created_at: -1 },
  ] })
  assert.equal(h.all('time').length, 2)
  assert.ok(h.all('time').some(item => item.props.datetime === '1970-01-01T00:00:00.000Z'))
  assert.match(h.text(h.all('p').find(item => item.props.class === 'series-position')), /第 2 \/ 3 项/)
  assert.deepEqual(h.all('a', h.all('nav')[0]).map(link => link.props.to.params.slug), ['newer', 'unknown'])
})

test('empty current titles fall back to the slug without inventing a route', t => {
  const h = mount(t, { title: '', slug: 'current-slug', posts: [] })
  const current = h.all('span').find(item => item.props.class === 'series-current')
  assert.match(h.text(current), /current-slug.*正在阅读/)
  assert.equal(h.all('a').some(link => link.props.to?.params?.slug === 'current-slug'), false)
})

test('blank current and loaded series titles fall back to exact slugs in every directory position', t => {
  const h = mount(t, { title: ' \t　', slug: 'current-slug', posts: [
    { slug: 'blank-older', title: '\n　', tags: '系列:alpha', created_at: 1000 },
  ] })
  const current = h.all('span').find(item => item.props.class === 'series-current')
  assert.match(h.text(current), /current-slug.*正在阅读/)
  const older = h.all('a').filter(link => link.props.to?.params?.slug === 'blank-older')
  assert.equal(older.length, 2, 'adjacent link and list link keep exact destinations')
  for (const link of older) assert.match(h.text(link), /blank-older/)
})

test('series picker distinguishes otherwise identical names that use different colon spellings', t => {
  const h = mount(t, { tags: '系列:alpha, 系列：alpha', posts: [] })
  const options = h.all('option').map(h.text)
  assert.deepEqual(options, ['alpha（半角冒号） · 已加载 1 项', 'alpha（全角冒号） · 已加载 1 项'])
})

test('series picker counts only each exact loaded directory including the current article once', async t => {
  const h = mount(t, { tags: '系列:alpha,系列：alpha,系列:beta', posts: [
    { slug: 'current', title: 'Stale current', tags: '系列:alpha', created_at: 1000 },
    { slug: 'shared', title: 'Shared', tags: '系列:alpha,系列:beta', created_at: 5000 },
    { slug: 'shared', title: 'Duplicate', tags: '系列:alpha', created_at: 4000 },
    { slug: 'wide', title: 'Full-width series', tags: '系列：alpha', created_at: 2000 },
    { slug: 'beta-only', title: 'Beta only', tags: '系列:beta', created_at: 1000 },
    { slug: 'unrelated', title: 'Not in a series', tags: 'alpha', created_at: 6000 },
  ] })
  assert.deepEqual(h.all('option').map(item => [item.props.value, h.text(item)]), [
    ['系列:alpha', 'alpha（半角冒号） · 已加载 2 项'],
    ['系列：alpha', 'alpha（全角冒号） · 已加载 2 项'],
    ['系列:beta', 'beta · 已加载 3 项'],
  ])
  const select = h.all('select')[0]
  const label = h.all('label').find(item => item.props.for === select.props.id)
  assert.ok(label, 'the picker retains its native associated label')
  assert.equal(select.props.onKeydown, undefined)
  select.value = '系列:beta'
  select.props.onChange({ target: select })
  await vue.nextTick()
  assert.equal(h.all('li').length, 3)
  assert.deepEqual(JSON.parse(JSON.stringify(h.all('a').find(item => item.props.to?.query).props.to)), {
    path: '/blog', query: { collection: '系列:beta' },
  }, 'count text never becomes part of the exact collection route')
  assert.deepEqual(h.all('a', h.all('ol')[0]).map(item => item.props.to.params.slug), ['shared', 'beta-only'])
})

test('picker counts react to loaded summaries and partial failures without implying a complete total', async t => {
  const h = mount(t, { tags: '系列:alpha,系列:beta', loading: true })
  assert.deepEqual(h.all('option').map(h.text), ['alpha · 已加载 1 项', 'beta · 已加载 1 项'])
  const select = h.all('select')[0]
  select.value = '系列:beta'
  select.props.onChange({ target: select })
  await vue.nextTick()
  h.props.posts = [{ slug: 'beta', title: 'Beta entry', tags: '系列:beta', created_at: 1000 }]
  h.props.loading = false
  h.props.error = true
  await vue.nextTick()
  assert.deepEqual(h.all('option').map(h.text), ['alpha · 已加载 1 项', 'beta · 已加载 2 项'])
  assert.equal(h.all('select')[0].value, '系列:beta', 'late summaries do not reset selection')
  assert.equal(h.all('li').length, 2)
  assert.match(h.text(h.all('section')[0]), /加载失败.*不代表完整系列/)
  h.props.posts = []
  await vue.nextTick()
  assert.equal(h.text(h.all('option')[1]), 'beta · 已加载 1 项')
  assert.equal(h.all('a', h.all('ol')[0]).length, 0, 'removed summaries cannot leave stale targets')
  h.props.slug = 'next'
  h.props.tags = '系列:gamma'
  await vue.nextTick()
  assert.equal(h.all('select')[0].value, '系列:gamma')
  assert.deepEqual(h.all('option').map(h.text), ['gamma · 已加载 1 项'])
})

test('native picker describes its partial loaded directory and ordering across updates', async t => {
  const h = mount(t, { tags: '系列:alpha,系列：beta', loading: true })
  const select = h.all('select')[0]
  const scope = h.all('p').find(item => item.props.class === 'series-scope')
  assert.ok(scope.props.id, 'the existing explanation has an instance-specific target')
  assert.equal(select.props['aria-describedby'], scope.props.id)
  assert.match(h.text(scope), /仅含当前文章与已加载文章，不代表完整系列/)
  assert.match(h.text(scope), /日期顺序不代表编辑章节顺序/)
  assert.equal(select.props['aria-label'], undefined, 'the native associated label is not overridden')

  select.value = '系列：beta'
  select.props.onChange({ target: select })
  h.props.posts = [{ slug: 'beta', title: 'Beta entry', tags: '系列：beta', created_at: 1000 }]
  h.props.loading = false
  h.props.error = true
  await vue.nextTick()
  const updatedScope = h.all('p').find(item => item.props.id === select.props['aria-describedby'])
  assert.ok(updatedScope, 'switching series and partial failure retain a live description target')
  assert.match(h.text(updatedScope), /不会推断未加载文章或完整篇数/)
  assert.deepEqual(JSON.parse(JSON.stringify(h.all('a').find(item => item.props.to?.query).props.to)), {
    path: '/blog', query: { collection: '系列：beta' },
  })
  assert.deepEqual(h.all('a', h.all('ol')[0]).map(item => item.props.to.params.slug), ['beta'])

  h.props.tags = '普通标签'
  await vue.nextTick()
  assert.equal(h.all('select').length, 0)
  assert.equal(h.all('p').some(item => item.props.id === scope.props.id), false)
  h.props.tags = '系列:gamma'
  h.props.loading = true
  await vue.nextTick()
  const restoredSelect = h.all('select')[0]
  assert.ok(h.all('p').some(item => item.props.id === restoredSelect.props['aria-describedby']),
    'the description returns with the picker even while summaries are loading')
})

test('each series picker references only its own explanation when instances share a page', t => {
  const h = mount(t, {}, 2)
  const selects = h.all('select')
  const scopes = h.all('p').filter(item => item.props.class === 'series-scope')
  assert.equal(selects.length, 2)
  assert.ok(scopes.every(scope => scope.props.id))
  assert.equal(new Set(scopes.map(scope => scope.props.id)).size, 2)
  selects.forEach((select, index) => {
    assert.equal(select.props['aria-describedby'], scopes[index].props.id)
    assert.equal(h.all('label')[index].props.for, select.props.id)
  })
})

test('picker count observes the existing twelve-summary window rather than all supplied summaries', t => {
  const posts = Array.from({ length: 14 }, (_, index) => ({
    slug: `loaded-${index}`, title: `Loaded ${index}`, tags: '系列:alpha', created_at: 1000 + index,
  }))
  const h = mount(t, { posts })
  assert.equal(h.text(h.all('option')[0]), 'alpha · 已加载 13 项')
  assert.equal(h.all('li').length, 13, 'current plus the existing maximum of twelve summaries')
  assert.equal(h.all('a').some(item => item.props.to?.params?.slug === 'loaded-12'), false)
  assert.match(h.text(h.all('section')[0]), /不会推断未加载文章或完整篇数/)
  assert.doesNotMatch(h.text(h.all('option')[0]), /共|全部|完整|章节|进度/)
})

test('markerless directories retain explicit list semantics across selection and membership updates', async t => {
  const h = mount(t, { tags: '系列:alpha,系列：beta' }, 2)
  const assertLists = () => {
    assert.equal(h.all('ol').length, 2)
    assert.ok(h.all('ol').every(list => list.props.role === 'list'),
      'list-style: none must not remove directory list semantics in assistive technology')
  }
  assertLists()
  const select = h.all('select')[0]
  select.value = '系列：beta'
  select.props.onChange({ target: select })
  await vue.nextTick()
  assertLists()
  h.props.tags = '普通标签'
  await vue.nextTick()
  assert.equal(h.all('ol').length, 0)
  h.props.tags = '系列:gamma'
  await vue.nextTick()
  assertLists()
})

test('directory remains responsive and keeps native focus and link semantics', () => {
  assert.match(source, /@media \(max-width: 520px\)[^{]*\{[^}]*\.series-list li[^}]*grid-template-columns:\s*2ch minmax\(0, 1fr\)/s)
  assert.match(source, /\.series-link, \.series-collection[^}]*min-height:\s*44px/s)
  assert.match(source, /a:focus-visible\s*\{[^}]*outline:\s*2px/s)
  assert.match(source, /<RouterLink v-else :to="item\.to" class="series-link">/)
  assert.doesNotMatch(source, /fetch\s*\(|XMLHttpRequest|history\./)
})
