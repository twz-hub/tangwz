import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as collections from '../src/lib/blog-collections.ts'

const helperCode = ts.transpileModule(readFileSync(new URL('../src/lib/blog-series-navigation.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const helperModule = { exports: {} }
vm.runInNewContext(helperCode, { module: helperModule, exports: helperModule.exports, require(id) {
  assert.equal(id, '@/lib/blog-collections')
  return collections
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
  assert.equal(h.all('select').length, 1)
  assert.equal(h.all('option').length, 2)
  const links = h.all('a')
  assert.deepEqual(links.map(link => h.text(link)), ['Later', 'Earlier', '查看此系列标签下的文章'])
  const plain = value => JSON.parse(JSON.stringify(value))
  assert.deepEqual(plain(links[0].props.to), { name: 'blog-post', params: { slug: 'later' } })
  assert.deepEqual(plain(links[1].props.to), { name: 'blog-post', params: { slug: 'earlier' } })
  assert.deepEqual(plain(links[2].props.to), { path: '/blog', query: { collection: '系列:alpha' } })
  const current = h.all('span').find(node => node.props['aria-current'] === 'page')
  assert.equal(h.text(current), '正在阅读')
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
  assert.equal(h.all('span').some(node => node.props['aria-current'] === 'page' && h.text(node) === '正在阅读'), true)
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

test('panel keeps print hidden and native controls at touch-friendly minimum size', () => {
  assert.match(source, /@media print\s*\{[^}]*\.series-navigation\s*\{\s*display:\s*none/s)
  assert.match(source, /\.series-picker select[^}]*min-height:\s*44px/s)
  assert.match(source, /\.series-link, \.series-collection[^}]*min-height:\s*44px/s)
})
