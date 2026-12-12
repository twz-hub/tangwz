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
const compiled = compileScript(parse(source).descriptor, { id: 'stage13-series-directory', inlineTemplate: true }).content
const code = ts.transpileModule(compiled, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

function mount(t, initial = {}) {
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
  const app = renderer.createApp({ render: () => vue.h(component, props) })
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
  const current = h.all('span').find(item => item.props['aria-current'] === 'page')
  assert.match(h.text(currentEntry), /Current article title.*正在阅读/)
  assert.equal(h.text(current), '正在阅读')
  assert.equal(h.all('time').length, 3)
  assert.match(h.text(h.all('p').find(item => item.props.role === 'status')), /已加载目录第 2 \/ 3 项/)
  assert.match(h.text(h.all('p').find(item => item.props.class === 'series-scope')), /不代表完整系列/)
})

test('empty current titles fall back to the slug without inventing a route', t => {
  const h = mount(t, { title: '', slug: 'current-slug', posts: [] })
  const current = h.all('span').find(item => item.props.class === 'series-current')
  assert.match(h.text(current), /current-slug.*正在阅读/)
  assert.equal(h.all('a').some(link => link.props.to?.params?.slug === 'current-slug'), false)
})

test('directory remains responsive and keeps native focus and link semantics', () => {
  assert.match(source, /@media \(max-width: 520px\)[^{]*\{[^}]*\.series-list li[^}]*grid-template-columns:\s*2ch minmax\(0, 1fr\)/s)
  assert.match(source, /\.series-link, \.series-collection[^}]*min-height:\s*44px/s)
  assert.match(source, /a:focus-visible\s*\{[^}]*outline:\s*2px/s)
  assert.match(source, /<RouterLink v-else :to="item\.to" class="series-link">/)
  assert.doesNotMatch(source, /fetch\s*\(|XMLHttpRequest|history\./)
})
