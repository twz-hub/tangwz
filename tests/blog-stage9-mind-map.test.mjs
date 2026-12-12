import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileStyle, parse } from '@vue/compiler-sfc'
import { renderToString } from '@vue/server-renderer'
import ts from 'typescript'
import * as vue from 'vue'
import { buildBlogMindMap, MIND_MAP_MAX_HEADINGS } from '../src/lib/blog-mind-map.ts'

const source = readFileSync(new URL('../src/components/BlogMindMap.vue', import.meta.url), 'utf8')
const helperSource = readFileSync(new URL('../src/lib/blog-mind-map.ts', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor
function compile() {
  const module = { exports: {} }
  const code = ts.transpileModule(compileScript(descriptor, { id: 'mind-map-test', inlineTemplate: true }).content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText
  vm.runInNewContext(code, { module, exports: module.exports, require(id) {
    if (id === 'vue') return vue
    if (id === '@/lib/blog-mind-map') return { buildBlogMindMap }
    throw new Error(`Unexpected dependency: ${id}`)
  } })
  return module.exports.default
}
function attach(parent, children) {
  parent.firstChild = children[0] ?? null
  children.forEach((child, index) => {
    child.parentNode = parent
    child.nextSibling = children[index + 1] ?? null
  })
  return parent
}
function element(tagName, id = '', textContent = '', children = [], excluded = false) {
  return attach({ nodeType: 1, tagName, id, textContent, matches: () => excluded, parentNode: null, nextSibling: null }, children)
}
function article(children = []) { return attach({ nodeType: 1, tagName: 'ARTICLE', isConnected: true }, children) }
function flat(outline) {
  const walk = nodes => nodes.flatMap(node => [node, ...walk(node.children)])
  return walk(outline.roots)
}
async function settle() { await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }

// Actual Vue render/event/lifecycle execution with a minimal in-memory host.
function mount(body, content = '# ignored Markdown') {
  const host = (type, text = '') => ({ type, text, props: {}, children: [], parent: null })
  const detach = node => { if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = null }
  const renderer = vue.createRenderer({
    createElement: type => host(type), createText: text => host('#text', text), createComment: text => host('#comment', text),
    insert(node, parent, anchor = null) {
      detach(node)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      if (index < 0) parent.children.push(node); else parent.children.splice(index, 0, node)
      node.parent = parent
    },
    remove: detach, setText: (node, text) => { node.text = text },
    setElementText(node, text) { node.text = text; node.children = [] },
    parentNode: node => node.parent,
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    patchProp: (node, key, _previous, value) => { node.props[key] = value },
  })
  const props = vue.shallowReactive({ slug: 'essay', body, content })
  const emitted = []
  const container = host('root')
  const component = compile()
  const app = renderer.createApp({ setup: () => () => vue.h(component, { ...props, onNavigate: id => emitted.push(id) }) })
  app.mount(container)
  const nodes = () => {
    const walk = node => [node, ...node.children.flatMap(walk)]
    return walk(container)
  }
  return { props, componentProps: app._instance.subTree.component.props, emitted, container, nodes, buttons: () => nodes().filter(node => node.type === 'button'), stop: () => app.unmount() }
}

test('builds a real DOM heading hierarchy in order, keeping IDs/text rather than parsing Markdown', () => {
  const body = article([
    element('H2', 'intro', '  开始\n 😀 '), element('H4', 'deep', '跳级'), element('H3', 'third', '三级'),
    element('H1', 'root', '新章'), element('DIV', '', '', [element('H2', 'nested', '嵌套容器')]),
    element('H5', 'ignored', '五级'), element('P', 'paragraph', '# 并非标题'),
  ])
  const outline = buildBlogMindMap(body)
  assert.equal(outline.count, 5)
  assert.deepEqual(outline.roots.map(node => node.id), ['intro', 'root'])
  assert.deepEqual(outline.roots[0].children.map(node => node.id), ['deep', 'third'])
  assert.equal(outline.roots[1].children[0].id, 'nested')
  assert.equal(outline.roots[0].title, '开始 😀')
  assert.deepEqual(flat(outline).map(node => node.level), [2, 4, 3, 1, 2])
  assert.equal(outline.truncated, false)
})

test('skips blank/unlinked headings, duplicate IDs and excluded subtrees without rewriting original DOM', () => {
  const id = '中文 " ] # . : % ?'
  const original = element('H2', id, '<img onerror=alert(1)> & text')
  const body = article([original, element('H3', id, 'duplicate'), element('H2', '', 'missing'), element('H2', 'blank', '  '),
    element('DIV', '', '', [element('H2', 'secret', 'hidden')], true), element('H4', 'last', 'visible')])
  const snapshot = [original.id, original.textContent, original.firstChild]
  const result = buildBlogMindMap(body)
  assert.deepEqual(flat(result).map(node => node.id), [id, 'last'])
  assert.equal(result.roots[0].children[0].title, 'visible')
  assert.deepEqual([original.id, original.textContent, original.firstChild], snapshot)
  assert.equal(result.truncated, false)
})

test('caps at 80 headings and distinguishes an exact fit from truncation', () => {
  const headings = Array.from({ length: 81 }, (_, index) => element('H2', `h-${index}`, `Heading ${index}`))
  const exact = buildBlogMindMap(article(headings.slice(0, 80)))
  assert.equal(MIND_MAP_MAX_HEADINGS, 80)
  assert.equal(exact.count, 80)
  assert.equal(exact.truncated, false)
  const over = buildBlogMindMap(article(headings))
  assert.equal(over.count, 80)
  assert.equal(over.truncated, true)
  assert.equal(flat(over).at(-1).id, 'h-79')
})

test('heading labels are Unicode-safe and bounded with honest disclosure, leaving the original intact', async () => {
  const original = '😀'.repeat(10_000)
  const heading = element('H2', 'long', original)
  const body = article([heading])
  const result = buildBlogMindMap(body)
  assert.equal(result.titlesTruncated, true)
  assert.equal(result.truncated, false)
  assert.equal(Array.from(result.roots[0].title).length, 240)
  assert.equal(result.roots[0].title, `${'😀'.repeat(239)}…`)
  assert.equal(heading.textContent, original)
  const exact = buildBlogMindMap(article([element('H1', 'exact', '😀'.repeat(240))]))
  assert.equal(exact.titlesTruncated, false)
  const html = await renderToString(vue.createSSRApp(compile(), { slug: 'essay', body, content: '' }))
  assert.match(html, /过长标题已缩略至 240 个字符以内/)
  assert.doesNotMatch(html, /😀{241}/u)
})

test('node traversal is bounded even without headings and never escapes into body siblings', () => {
  let visits = 0
  const nodes = Array.from({ length: 20_001 }, () => ({ nodeType: 3 }))
  for (const node of nodes) Object.defineProperty(node, 'nodeType', { get() { visits++; return 3 } })
  const body = article(nodes)
  body.nextSibling = element('H2', 'outside', 'Outside')
  const result = buildBlogMindMap(body)
  assert.equal(result.truncated, true)
  assert.equal(result.count, 0)
  assert.ok(visits <= 40_000)
  assert.equal(buildBlogMindMap(article([])).truncated, false)
  assert.deepEqual(buildBlogMindMap(null), { roots: [], count: 0, truncated: false, titlesTruncated: false })
  assert.equal(buildBlogMindMap({ ...body, isConnected: false }).count, 0)
  const short = article([element('DIV', '', '', [element('H2', 'inside', 'Inside')])])
  short.nextSibling = element('H1', 'outside', 'Outside')
  assert.deepEqual(flat(buildBlogMindMap(short)).map(node => node.id), ['inside'])
})

test('compiled SFC renders semantic nested lists and escaped labels without copied IDs or fake headings', async () => {
  const body = article([element('H1', 'root-id', '<script>alert(1)</script>'), element('H4', 'leaf-id', '正文标题 😀')])
  const html = await renderToString(vue.createSSRApp(compile(), { slug: 'essay', body, content: '# DO NOT PARSE ME' }))
  assert.match(html, /aria-label="文章思维导图"/)
  assert.match(html, /aria-label="文章标题层级"/)
  assert.match(html, /<ul[^>]*>.*<li[^>]*>.*<button.*<ul/s)
  assert.equal((html.match(/<button /g) ?? []).length, 2)
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.doesNotMatch(html, /<script|id="root-id"|id="leaf-id"|role="tree"|DO NOT PARSE ME/)
})

test('actual rendered native button emits exact existing ID only; no DOM selector/navigation ownership', () => {
  const id = '中文 " ] # . : % ?'
  const h = mount(article([element('H2', id, '原文标题')]))
  try {
    assert.equal(h.buttons().length, 1)
    assert.equal(h.buttons()[0].props.type, 'button')
    h.buttons()[0].props.onClick()
    assert.deepEqual(h.emitted, [id])
    h.props.body.isConnected = false
    h.buttons()[0].props.onClick()
    assert.deepEqual(h.emitted, [id], 'disconnected original body cannot navigate')
  } finally { h.stop() }
})

test('content, slug and body changes clear stale links synchronously and rebuild after the DOM patch', async () => {
  const h = mount(article([element('H2', 'old', '旧文')]))
  try {
    const staleClick = h.buttons()[0].props.onClick
    h.props.content = 'changed'
    h.componentProps.content = 'changed' // apply the actual child prop patch before testing its sync watcher
    staleClick()
    assert.deepEqual(h.emitted, [], 'old map becomes inert before a DOM update')
    attach(h.props.body, [element('H3', 'new', '新文')])
    await settle()
    assert.equal(h.buttons()[0].text, '新文')
    h.buttons()[0].props.onClick()
    assert.deepEqual(h.emitted, ['new'])
    h.props.slug = 'replacement'
    h.props.body = article([element('H1', 'replacement', '另一篇')])
    await settle()
    assert.equal(h.buttons()[0].text, '另一篇')
    assert.equal(h.buttons().length, 1)
    h.props.body = null
    await settle()
    assert.equal(h.buttons().length, 0)
  } finally { h.stop() }
})

test('unmount invalidates queued rebuilds and stale native click callbacks', async () => {
  const h = mount(article([element('H2', 'original', '原文')]))
  const click = h.buttons()[0].props.onClick
  h.props.content = 'pending rebuild'
  h.stop()
  await settle()
  click()
  assert.deepEqual(h.emitted, [])
  assert.equal(h.container.children.length, 0)
})

test('empty, error and truncated states are honest in actual SFC output', async () => {
  const render = body => renderToString(vue.createSSRApp(compile(), { slug: 'essay', body, content: '' }))
  assert.match(await render(null), /没有可导航的一至四级标题/)
  const broken = { isConnected: true, get firstChild() { throw new Error('DOM failure') } }
  assert.match(await render(broken), /role="status"[^>]*>暂时无法读取标题/)
  const many = article(Array.from({ length: 81 }, (_, i) => element('H2', `id-${i}`, `Title ${i}`)))
  const html = await render(many)
  assert.match(html, /导图已截断/)
  assert.match(html, /80 个有效标题/)
  assert.match(html, /20,000 个节点/)
  assert.equal((html.match(/<button /g) ?? []).length, 80)
})

test('compiled styles retain neutral connectors, 44px controls, mobile wrapping, keyboard focus and print hiding', () => {
  const { code, errors } = compileStyle({ source: descriptor.styles[0].content, id: 'data-v-mind-map', scoped: true })
  assert.deepEqual(errors, [])
  assert.match(code, /border-inline-start: 1px solid var\(--blog-line\)/)
  assert.match(code, /min-height: 44px/)
  assert.match(code, /min-width: 44px/)
  assert.match(code, /overflow-wrap: anywhere/)
  assert.match(code, /white-space: normal/)
  assert.match(code, /max-width: 100%/)
  assert.match(code, /button:focus-visible/)
  assert.match(code, /@media \(max-width: 480px\)/)
  assert.match(code, /@media print.*display: none !important/s)
  assert.doesNotMatch(`${source}\n${helperSource}`, /querySelector|innerHTML|markdown-it|localStorage|sessionStorage|fetch\(|vue-router|location\.|setTimeout|MutationObserver/)
})
