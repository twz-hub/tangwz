import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileStyle, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const source = readFileSync(new URL('../src/components/BlogFeedLinks.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor
const compiled = ts.transpileModule(compileScript(descriptor, { id: 'stage7-feeds', inlineTemplate: true }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const settle = async () => { await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }

// Mount the real compiled SFC with Vue's renderer; the host records DOM operations,
// event handlers, focus and selection. No browser, network, clipboard or dependency added.
function mount({ href = 'https://preview.example/blog?q=private#anchor', write = async () => {}, navigator: suppliedNavigator, loadSubscription } = {}) {
  const writes = [], network = [], dom = []
  let focused = null
  class Node {
    constructor(type, text = '') { this.type = type; this.text = text; this.props = {}; this.children = []; this.parent = null; vue.markRaw(this) }
    focus(options) { focused = this; dom.push(['focus', this.type, options]) }
    contains(node) { for (let current = node; current; current = current.parent) if (current === this) return true; return false }
    querySelector(selector) { return selector === 'summary' ? this.children.find(child => child.type === 'summary') ?? null : null }
    select() { this.selectionStart = 0; this.selectionEnd = String(this.props.value ?? '').length; dom.push(['select', this.type]) }
  }
  class Input extends Node {}
  class Details extends Node { get open() { return Boolean(this.props.open) } }
  function remove(node) {
    const siblings = node.parent?.children
    if (siblings) siblings.splice(siblings.indexOf(node), 1)
    node.parent = null
  }
  const renderer = vue.createRenderer({
    createElement: type => type === 'input' ? new Input(type) : type === 'details' ? new Details(type) : new Node(type),
    createText: text => new Node('#text', text), createComment: text => new Node('#comment', text),
    setText: (node, text) => { node.text = text }, setElementText: (node, text) => { node.text = text; node.children = [] },
    parentNode: node => node.parent,
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    insert(node, parent, anchor = null) {
      if (node.parent) remove(node)
      node.parent = parent
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, node)
    },
    remove, patchProp: (node, key, _previous, next) => {
      node.props[key] = next
      if (key === 'readonly' || key === 'readOnly') node.props.readonly = next ?? true
    },
  })
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, URL, window: { location: { href } },
    document: { get activeElement() { return focused } },
    navigator: suppliedNavigator ?? { clipboard: { writeText(address) { writes.push(address); return write(address) } } },
    HTMLInputElement: Input, HTMLDetailsElement: Details,
    fetch(...args) { network.push(args); throw new Error('Unexpected network') },
    require(id) {
      if (id === '@/components/BlogSubscriptionPanel.vue' && loadSubscription) return loadSubscription.promise
      assert.equal(id, 'vue'); return vue
    },
  })
  const root = new Node('root')
  const app = renderer.createApp(module.exports.default)
  app.mount(root)
  function all(type, node = root) { return [...(node.type === type ? [node] : []), ...node.children.flatMap(child => all(type, child))] }
  function text(node = root) { return node.text + node.children.map(child => text(child)).join('') }
  return {
    root, all, text, writes, network, dom,
    status: () => text(all('p').find(node => node.props.role === 'status')),
    copy: index => all('button')[index].props.onClick(),
    focus: node => node.focus(), get focused() { return focused },
    unmount: () => app.unmount(),
  }
}

test('mounted feeds keep actual same-origin MIME anchors and explain formats, reader steps and the precise public scope', async () => {
  const h = mount()
  try {
    const links = h.all('a')
    assert.deepEqual(links.map(link => [link.props.href, link.props.type]), [
      ['https://preview.example/feed.xml', 'application/rss+xml'],
      ['https://preview.example/atom.xml', 'application/atom+xml'],
    ])
    const text = h.text()
    for (const phrase of ['最近 40 篇公开文章摘要', '不含全文或全部历史', 'RSS 就选 RSS', '也可选 Atom', '选一种即可', '添加订阅', '粘贴地址', 'XML', '不含草稿或私密内容', '无法确认阅读器是否添加成功']) assert.ok(text.includes(phrase), phrase)
    assert.equal(h.all('details').length, 2)
    assert.ok(h.all('details').every(node => !node.open))
    assert.deepEqual(h.all('summary').map(node => h.text(node)), ['订阅选项与 OPML 导出', '如何订阅 / 手动复制'])
    assert.equal(h.all('p').find(node => node.props.role === 'status').props['aria-live'], 'polite')
    const inputs = h.all('input'), labels = h.all('label')
    assert.equal(new Set(inputs.map(input => input.props.id)).size, 2)
    for (let i = 0; i < 2; i++) {
      assert.equal(labels[i].props.for, inputs[i].props.id)
      assert.equal(inputs[i].props.value, links[i].props.href)
    }
    assert.match(source, /type="text" :value="feed.address" readonly/)
    assert.deepEqual(h.writes, [])
    assert.deepEqual(h.network, [])
  } finally { h.unmount() }
})

test('page origin policy strips route, search, fragment and credentials and never hardcodes production or a reader service', async () => {
  for (const [href, origin] of [
    ['https://user:secret@www.tangwz.cn/blog?token=private#rss', 'https://www.tangwz.cn'],
    ['https://preview.pages.dev:8443/blog/essay?redirect=https://evil.test', 'https://preview.pages.dev:8443'],
    ['http://127.0.0.1:5173/blog', 'http://127.0.0.1:5173'],
    ['http://[::1]:5173/blog', 'http://[::1]:5173'],
  ]) {
    const h = mount({ href })
    try {
      await h.copy(0); await h.copy(1)
      assert.deepEqual(h.writes, [`${origin}/feed.xml`, `${origin}/atom.xml`])
      assert.deepEqual(h.all('a').map(link => link.props.href), h.writes)
      assert.deepEqual(h.network, [])
    } finally { h.unmount() }
  }
})

test('invalid or opaque/non-web origins disable copying without inventing a canonical URL', async () => {
  for (const href of ['file:///blog/index.html', 'data:text/html,blog', 'javascript:alert(1)', 'about:blank', 'not a URL', 'blob:https://site.example/id']) {
    const h = mount({ href })
    try {
      assert.ok(h.all('button').every(button => button.props.disabled))
      assert.ok(h.all('input').every(input => input.props.value === ''))
      assert.deepEqual(h.all('a').map(link => link.props.href), ['/feed.xml', '/atom.xml'])
      await h.copy(0)
      assert.deepEqual(h.writes, [])
      assert.match(h.text(), /没有可用的 HTTP\(S\) 地址/)
    } finally { h.unmount() }
  }
})

test('clipboard success is reported only after resolution and means only URL copied, not subscribed', async () => {
  const pending = deferred(), h = mount({ write: () => pending.promise })
  try {
    const request = h.copy(0)
    await settle()
    assert.match(h.status(), /正在复制 RSS/)
    assert.doesNotMatch(h.status(), /已复制|订阅成功/)
    assert.ok(h.all('button').every(button => button.props.disabled))
    pending.resolve(); await request; await settle()
    assert.match(h.status(), /RSS 地址已复制，请粘贴到阅读器中添加订阅/)
    assert.doesNotMatch(h.status(), /订阅成功|已订阅/)
    assert.ok(h.all('button').every(button => !button.props.disabled))
    assert.deepEqual(h.dom, [], 'no hidden textarea, focus or selection side effects')
  } finally { h.unmount() }
})

test('unavailable, throwing and rejected clipboards reveal manual fields without moving focus or selection', async () => {
  for (const options of [
    { navigator: {} }, { navigator: { clipboard: {} } },
    { navigator: { get clipboard() { throw new Error('blocked getter') } } },
    { write: () => { throw new Error('synchronous denial') } },
    { write: () => Promise.reject(new Error('permission denied')) },
  ]) {
    const h = mount(options)
    try {
      const input = h.all('input')[1]
      h.focus(input)
      input.selectionStart = 4; input.selectionEnd = 8
      const before = h.dom.length
      await h.copy(0); await settle()
      assert.equal(h.all('details')[1].props.open, true)
      assert.match(h.status(), /自动复制未成功.*手动复制/)
      assert.equal(h.focused, input)
      assert.equal(input.selectionStart, 4); assert.equal(input.selectionEnd, 8)
      assert.equal(h.dom.length, before, 'failure does not steal focus/select or attempt execCommand')
      assert.ok(h.all('button').every(button => !button.props.disabled))
      assert.deepEqual(h.network, [])
    } finally { h.unmount() }
  }
})

test('manual address selection is explicit, synchronous, read-only and independent of clipboard availability', async () => {
  const h = mount({ navigator: {} })
  try {
    const field = h.all('input')[1]
    field.props.onClick({ currentTarget: field })
    assert.equal(h.focused, field)
    assert.equal(field.selectionStart, 0)
    assert.equal(field.selectionEnd, field.props.value.length)
    assert.equal(field.props.value, 'https://preview.example/atom.xml')
    assert.deepEqual(h.writes, [])
    assert.equal(h.status(), '', 'selecting text does not claim it was copied')
    const operations = h.dom.length
    field.props.onClick({ currentTarget: {} })
    assert.equal(h.dom.length, operations)
  } finally { h.unmount() }
})

test('pending clipboard requests serialize fast RSS/Atom clicks and permit the next deliberate copy after settlement', async () => {
  const pending = deferred(), h = mount({ write: () => pending.promise })
  try {
    const first = h.copy(0)
    await h.copy(1); await h.copy(0)
    assert.deepEqual(h.writes, ['https://preview.example/feed.xml'])
    pending.resolve(); await first; await settle()
    await h.copy(1); await settle()
    assert.deepEqual(h.writes, ['https://preview.example/feed.xml', 'https://preview.example/atom.xml'])
    assert.match(h.status(), /Atom 地址已复制/)
  } finally { h.unmount() }
})

test('unmount suppresses late clipboard outcomes, fallback DOM work and stale handlers', async () => {
  for (const fail of [false, true]) {
    const pending = deferred(), h = mount({ write: () => pending.promise })
    const click = h.all('button')[0].props.onClick
    const input = h.all('input')[0]
    const select = input.props.onClick
    const request = click()
    await settle()
    h.unmount()
    if (fail) pending.reject(new Error('late rejection')); else pending.resolve()
    await request; await settle()
    select({ currentTarget: input }); await click()
    assert.deepEqual(h.writes, ['https://preview.example/feed.xml'])
    assert.deepEqual(h.dom, [])
    assert.equal(h.root.children.length, 0)
    assert.deepEqual(h.network, [])
  }
})

test('late permission rejection preserves focus and selection moved by the user while awaiting permission', async () => {
  const pending = deferred(), h = mount({ write: () => pending.promise })
  try {
    const request = h.copy(0)
    const other = h.all('input')[1]
    h.focus(other); other.selectionStart = 2; other.selectionEnd = 5
    pending.reject(new Error('denied'))
    await request; await settle()
    assert.equal(h.focused, other)
    assert.equal(other.selectionStart, 2); assert.equal(other.selectionEnd, 5)
    assert.equal(h.dom.length, 1)
  } finally { h.unmount() }
})

test('native details toggle stays in sync across opening, closing and later copy failures', async () => {
  const h = mount({ navigator: {} })
  try {
    const [subscription, help] = h.all('details')
    subscription.props.open = true; subscription.props.onToggle({ currentTarget: subscription }); await settle()
    assert.equal(subscription.props.open, true)
    subscription.props.open = false; subscription.props.onToggle({ currentTarget: subscription }); await settle()
    assert.equal(subscription.props.open, false)
    await h.copy(0); await settle()
    assert.equal(help.props.open, true)
    help.props.open = false; help.props.onToggle({ currentTarget: help }); await settle()
    await h.copy(1); await settle()
    assert.equal(help.props.open, true)
  } finally { h.unmount() }
})

test('delayed subscription load failure preserves newer manual-field focus and selection', async () => {
  for (const moveFocus of [false, true]) {
    const loading = deferred()
    const h = mount({ loadSubscription: loading })
    try {
      const [subscription] = h.all('details')
      const summary = h.all('summary')[0]
      h.focus(summary)
      subscription.props.open = true
      const request = subscription.props.onToggle({ currentTarget: subscription })
      await settle()
      const [field] = h.all('input')
      if (moveFocus) {
        h.focus(field)
        field.selectionStart = 3; field.selectionEnd = 8
      }
      loading.reject(new Error('chunk unavailable'))
      await request; await settle()
      const retry = h.all('button').find(node => h.text(node) === '重新加载订阅选项')
      assert.ok(retry, 'failure retains an explicit retry')
      assert.ok(h.focused === (moveFocus ? field : retry), 'only unchanged loading focus may move to retry')
      if (moveFocus) {
        assert.equal(field.selectionStart, 3)
        assert.equal(field.selectionEnd, 8)
      }
      assert.deepEqual(h.writes, [])
      assert.deepEqual(h.network, [])
    } finally { h.unmount() }
  }
})

test('SFC template/styles compile and list discovery remains one reusable component with mobile entry hints', () => {
  assert.deepEqual(compileTemplate({ source: descriptor.template.content, filename: 'BlogFeedLinks.vue', id: 'stage7-feeds' }).errors, [])
  assert.deepEqual(compileStyle({ source: descriptor.styles[0].content, filename: 'BlogFeedLinks.vue', id: 'stage7-feeds', scoped: true }).errors, [])
  assert.match(descriptor.styles[0].content, /:is\(summary, input\):focus-visible/)
  assert.match(descriptor.styles[0].content, /\.feed-manual input[^}]*min-height: 44px/)
  assert.match(descriptor.styles[0].content, /\.subscription-skeleton[^}]*display: grid/)
  assert.match(descriptor.styles[0].content, /prefers-reduced-motion: reduce[^}]*subscription-skeleton/)
  assert.match(source, /class="subscription-skeleton" role="status" aria-live="polite" aria-busy="true"/)
  assert.match(source, /重新加载订阅选项/)
  assert.match(source, /不会请求订阅源，也不会判断最后更新时间/)
  assert.doesNotMatch(source, /execCommand|createElement|setTimeout|fetch\(|userAgent|localStorage|https:\/\/www\.tangwz\.cn/)
  const list = readFileSync(new URL('../src/views/BlogListView.vue', import.meta.url), 'utf8')
  assert.match(list, /import\('\@\/components\/BlogFeedLinks\.vue'\)/)
  assert.equal((list.match(/<component :is="feedLinksComponent"/g) ?? []).length, 1)
  assert.match(list, /aria-description="展开标签、导航与 RSS\/Atom 订阅入口"/)
  assert.match(list, /aria-description="展开标签、导航与 RSS\/Atom 订阅入口"/)
})
