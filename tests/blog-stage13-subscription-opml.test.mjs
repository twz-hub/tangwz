import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const source = readFileSync(new URL('../src/components/BlogSubscriptionPanel.vue', import.meta.url), 'utf8')
const script = ts.transpileModule(compileScript(parse(source).descriptor, {
  id: 'stage13-subscription-opml', inlineTemplate: true,
}).content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const helperSource = readFileSync(new URL('../src/lib/blog-subscription.ts', import.meta.url), 'utf8')
const helperModule = { exports: {} }
vm.runInNewContext(ts.transpileModule(helperSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { module: helperModule, exports: helperModule.exports, URL })

let clipboardBusy = false
function mount(t, { clipboard = () => Promise.resolve() } = {}) {
  const calls = { writes: [], urls: [], requests: 0 }
  const helper = {
    ...helperModule.exports,
    acquireBlogSubscriptionClipboard() { if (clipboardBusy) return false; clipboardBusy = true; return true },
    releaseBlogSubscriptionClipboard() { clipboardBusy = false },
  }
  const location = { href: 'https://preview.example:8443/blog?private=1#part' }
  const browser = { location, localStorage: { getItem: () => null }, clipboard: { writeText(text) { calls.writes.push(text); return clipboard(text) } } }
  const URLMock = class extends URL {
    static createObjectURL() { calls.urls.push(true); return 'blob:unused' }
    static revokeObjectURL() {}
  }
  const module = { exports: {} }
  vm.runInNewContext(script, {
    module, exports: module.exports, URL: URLMock, Blob, navigator: { clipboard: browser.clipboard }, window: browser,
    document: { createElement() { throw new Error('download must not run') }, body: { appendChild() {} } },
    setTimeout, clearTimeout,
    require(id) { if (id === 'vue') return vue; if (id === '@/lib/blog-subscription') return helper; throw new Error(`Unexpected import: ${id}`) },
  })
  class Node {
    constructor(type) { this.type = type; this.parent = null; this.children = []; this.props = {}; this.text = ''; this.value = '' }
    focus() {}
    select() {}
  }
  const renderer = vue.createRenderer({
    createElement: type => new Node(type), createText: text => Object.assign(new Node('#text'), { text }), createComment: text => Object.assign(new Node('#comment'), { text }),
    setText(node, text) { node.text = text }, setElementText(node, text) { node.children = []; node.text = text },
    parentNode: node => node.parent, nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    insert(node, parent, anchor = null) { if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = parent; parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, node) },
    remove(node) { if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = null },
    patchProp(node, key, _old, value) { if (key === 'value') node.value = value ?? ''; if (value == null) delete node.props[key]; else node.props[key] = value },
  })
  const root = new Node('root')
  const app = renderer.createApp({ render: () => vue.h(module.exports.default, { open: true, onClose() {} }) })
  app.mount(root)
  t.after(() => app.unmount())
  const all = (type, node = root) => [...(node.type === type ? [node] : []), ...node.children.flatMap(child => all(type, child))]
  const text = node => (node.text || '') + node.children.filter(child => child.type !== '#text' && child.type !== '#comment').map(text).join('')
  const button = label => all('button').find(node => text(node) === label)
  const fire = async node => { assert.ok(node, 'expected action is rendered'); node.props.onClick({ target: node, currentTarget: node }); await vue.nextTick(); await Promise.resolve(); await vue.nextTick() }
  return { calls, all, text, button, fire }
}

test('copies the selected, same-origin OPML only after explicit preview and reports a non-subscription outcome', async t => {
  clipboardBusy = false
  const h = mount(t)
  assert.equal(h.calls.writes.length, 0)
  assert.equal(h.button('复制 OPML 文本'), undefined)
  await h.fire(h.button('查看 / 手动保存 OPML 文本'))
  const preview = h.all('textarea')[0]
  assert.match(preview.value, /xmlUrl="https:\/\/preview\.example:8443\/feed\.xml"/)
  assert.doesNotMatch(preview.value, /private|#part|www\.tangwz\.cn/)
  await h.fire(h.button('复制 OPML 文本'))
  assert.deepEqual(h.calls.writes, [preview.value])
  assert.match(h.all('p').filter(node => node.props.role === 'status').map(h.text).join('\n'), /OPML 文本已复制.*自行保存并导入阅读器.*不代表订阅已添加/)
  assert.equal(h.calls.urls.length, 0)
})

test('a late OPML copy failure guides users back to the collapsed preview and allows an explicit retry', async t => {
  clipboardBusy = false
  const pending = Promise.withResolvers()
  const h = mount(t, { clipboard: () => h.calls.writes.length === 1 ? pending.promise : Promise.resolve() })
  const status = () => h.all('p').filter(node => node.props.role === 'status').map(h.text).join('\n')
  await h.fire(h.button('查看 / 手动保存 OPML 文本'))
  const xml = h.all('textarea')[0].value
  await h.fire(h.button('复制 OPML 文本'))
  await h.fire(h.button('收起 OPML 文本'))
  pending.reject(new Error('denied'))
  await pending.promise.catch(() => {})
  await vue.nextTick()
  assert.equal(h.all('textarea').length, 0)
  assert.match(status(), /自动复制 OPML 未成功.*展开.*手动复制.*重试/)
  assert.equal(h.button('重试复制 OPML 文本'), undefined)

  await h.fire(h.button('查看 / 手动保存 OPML 文本'))
  assert.match(status(), /自动复制 OPML 未成功.*点选.*手动复制/)
  assert.deepEqual(h.calls.writes, [xml], 'reopening never writes to the clipboard')
  await h.fire(h.button('重试复制 OPML 文本'))
  assert.deepEqual(h.calls.writes, [xml, xml])
  assert.match(status(), /OPML 文本已复制/)
  assert.doesNotMatch(status(), /自动复制 OPML 未成功/)
  assert.equal(h.calls.urls.length, 0)
})

test('a successful address copy does not hide recovery for a failed OPML copy', async t => {
  clipboardBusy = false
  let rejectOpml = true
  const h = mount(t, { clipboard: () => rejectOpml ? Promise.reject(new Error('denied')) : Promise.resolve() })
  await h.fire(h.button('查看 / 手动保存 OPML 文本'))
  await h.fire(h.button('复制 OPML 文本'))
  assert.ok(h.button('重试复制 OPML 文本'))
  rejectOpml = false
  await h.fire(h.button('复制订阅地址'))
  const status = h.all('p').filter(node => node.props.role === 'status').map(h.text).join('\\n')
  assert.match(status, /地址已复制/)
  assert.match(status, /OPML 未成功.*点选.*手动复制/)
  assert.ok(h.button('重试复制 OPML 文本'))
})

test('clipboard failure leaves the labelled manual fallback and retry available without stealing focus', async t => {
  clipboardBusy = false
  const h = mount(t, { clipboard: () => Promise.reject(new Error('denied')) })
  await h.fire(h.button('查看 / 手动保存 OPML 文本'))
  const preview = h.all('textarea')[0]
  const label = h.all('label').find(node => node.props.for === preview.props.id)
  assert.ok(label)
  await h.fire(h.button('复制 OPML 文本'))
  assert.equal(h.all('textarea')[0].value, preview.value)
  assert.ok(h.button('重试复制 OPML 文本'))
  assert.match(h.all('p').filter(node => node.props.role === 'status').map(h.text).join('\n'), /自动复制 OPML 未成功.*手动复制/)
  assert.equal(h.calls.urls.length, 0)
})
