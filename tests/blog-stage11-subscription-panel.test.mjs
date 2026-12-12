import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const source = readFileSync(new URL('../src/components/BlogSubscriptionPanel.vue', import.meta.url), 'utf8')
const code = ts.transpileModule(compileScript(parse(source).descriptor, {
  id: 'stage11-subscription', inlineTemplate: true,
}).content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

let panelClipboardBusy = false
const deferred = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

// Compile and mount the actual SFC, using Vue's renderer/reactivity and helper mocks.
// Browser capabilities are recorded; no real network, clipboard, storage or download runs.
function mount(t, options = {}) {
  const calls = { location: 0, storage: 0, load: [], save: [], feeds: [], opml: [], copies: [], urls: [], revoked: [], downloads: [], removed: 0, close: 0 }
  const timers = new Map()
  let timerId = 0, focused = null, selections = 0, unmounted = false
  const storage = { getItem() { throw new Error('helper mock owns storage access') } }
  const helper = {
    acquireBlogSubscriptionClipboard() { if (panelClipboardBusy) return false; panelClipboardBusy = true; return true },
    releaseBlogSubscriptionClipboard() { panelClipboardBusy = false },
    createBlogSubscription(pageUrl, format) {
      calls.feeds.push({ pageUrl, format })
      if (options.invalidOrigin || !pageUrl) return null
      const origin = new URL(pageUrl).origin
      return { format, title: '博客订阅', url: origin + (format === 'atom' ? '/atom.xml' : '/feed.xml'), type: format === 'atom' ? 'application/atom+xml' : 'application/rss+xml', htmlUrl: origin + '/blog', scope: 'recent40-summary' }
    },
    createBlogSubscriptionOpml(pageUrl, format) {
      calls.opml.push({ pageUrl, format })
      if (options.opmlFails) return null
      return `<opml><outline xmlUrl="${new URL(pageUrl).origin}/${format === 'atom' ? 'atom' : 'feed'}.xml"/></opml>`
    },
    loadBlogSubscriptionPreference(value) {
      assert.equal(value, storage)
      calls.load.push(value)
      return options.preference ?? { ok: true, format: 'rss', stored: false }
    },
    saveBlogSubscriptionPreference(format, value) {
      assert.equal(value, storage)
      calls.save.push(format)
      return options.saveResult ?? { ok: true, format }
    },
  }
  const browser = {
    get location() { calls.location++; return { href: options.href ?? 'https://preview.example/blog?q=ignored#ignored' } },
    get localStorage() { calls.storage++; if (options.storageThrows) throw new Error('denied'); return storage },
  }
  const blocked = Object.fromEntries(['fetch', 'XMLHttpRequest', 'WebSocket', 'indexedDB', 'sessionStorage'].map(key => [key, { get() { throw new Error(`Unexpected ${key}`) } }]))
  Object.defineProperties(browser, blocked)
  class DownloadURL extends URL {
    static createObjectURL(blob) {
      if (options.blobThrows) throw new Error('unavailable')
      const url = `blob:subscription-${calls.urls.length}`
      calls.urls.push({ url, blob })
      return url
    }
    static revokeObjectURL(url) { calls.revoked.push(url) }
  }
  const document = {
    createElement(type) {
      assert.equal(type, 'a')
      return { click() { if (options.clickThrows) throw new Error('download denied'); calls.downloads.push({ href: this.href, download: this.download, hidden: this.hidden }); options.onDownload?.() }, remove() { calls.removed++ } }
    },
    body: { appendChild() {} },
  }
  const context = Object.defineProperties({
    window: browser, document, URL: DownloadURL, Blob,
    navigator: { clipboard: { writeText(value) { calls.copies.push(value); return options.clipboard?.promise ?? Promise.resolve() } } },
    setTimeout(callback) { const id = ++timerId; timers.set(id, callback); return id },
    clearTimeout(id) { timers.delete(id) },
  }, blocked)
  const module = { exports: {} }
  vm.runInNewContext(code, { ...context, module, exports: module.exports, require(id) {
    assert.ok(id === 'vue' || id === '@/lib/blog-subscription', `unexpected import ${id}`)
    return id === 'vue' ? vue : helper
  } })
  // Loading the compiled module itself must be free of all browser/helper effects.
  assert.equal(calls.location + calls.storage + calls.load.length + calls.feeds.length, 0)

  class Node {
    constructor(type, text = '') { this.type = type; this.text = text; this.parent = null; this.children = []; this.props = {}; this.value = '' }
    focus() { focused = this }
    select() { selections++ }
  }
  function remove(node) {
    const siblings = node.parent?.children
    if (siblings) siblings.splice(siblings.indexOf(node), 1)
    node.parent = null
  }
  const renderer = vue.createRenderer({
    createElement: type => new Node(type), createText: text => new Node('#text', text), createComment: text => new Node('#comment', text),
    setText: (node, text) => { node.text = text },
    setElementText: (node, text) => { node.children = []; node.text = text },
    parentNode: node => node.parent,
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    insert(node, parent, anchor = null) {
      if (node.parent) remove(node)
      node.parent = parent
      parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, node)
    }, remove,
    patchProp(node, key, _old, value) {
      if (key === 'value') node.value = value ?? ''
      if (value == null) delete node.props[key]
      else node.props[key] = value
    },
  })
  const props = vue.reactive({ open: options.open ?? false })
  const root = new Node('root')
  const app = renderer.createApp({ render: () => vue.h(module.exports.default, { open: props.open, onClose() { calls.close++ } }) })
  app.mount(root)
  function unmount() { if (!unmounted) { unmounted = true; app.unmount() } }
  t.after(unmount)
  const all = (type, node = root) => [...(node.type === type ? [node] : []), ...node.children.flatMap(child => all(type, child))]
  const text = node => node ? node.text + node.children.filter(child => child.type !== '#comment').map(text).join('') : ''
  const button = label => all('button').find(node => text(node) === label)
  function invoke(node, event = 'onClick') { assert.ok(node, 'target exists'); return node.props[event]({ target: node, currentTarget: node }) }
  return {
    calls, timers, props, all, text, button, invoke, unmount,
    async fire(node, event = 'onClick') { const result = invoke(node, event); await vue.nextTick(); return result },
    async open(value = true) { props.open = value; await vue.nextTick() },
    async choose(value) { const field = all('select')[0]; field.value = value; await this.fire(field, 'onChange') },
    get focused() { return focused }, get selections() { return selections },
    status: () => all('p').filter(node => node.props.role === 'status').map(text).join('\n'),
    async settle() { await Promise.resolve(); await vue.nextTick() },
    flushTimers() { for (const [id, callback] of [...timers]) { timers.delete(id); callback() } },
  }
}

test('closed mounting is inert; explicit opening reads choice and exposes honest scoped native controls', async t => {
  const h = mount(t)
  assert.equal(h.all('section').length, 0)
  assert.equal(h.calls.location + h.calls.storage + h.calls.feeds.length, 0)
  await h.open()
  assert.equal(h.calls.location, 1)
  assert.equal(h.calls.load.length, 1)
  assert.equal(h.calls.save.length + h.calls.downloads.length + h.calls.copies.length + h.calls.opml.length, 0)
  const [section] = h.all('section')
  assert.equal(section.props['aria-labelledby'], h.all('h2')[0].props.id)
  assert.match(h.text(section), /最近 40 篇已发布.*摘要，不含全文、全部历史、草稿或私密内容/)
  assert.match(h.text(section), /不收集邮箱、不发送邮件，也无法确认阅读器是否添加成功/)
  assert.equal(h.all('input').length, 1)
  const [field] = h.all('input')
  assert.equal(field.props.readonly, '')
  assert.equal(field.value, 'https://preview.example/feed.xml')
  assert.ok(h.all('label').some(label => label.props.for === field.props.id))
  assert.equal(h.all('a')[0].props.href, field.value)
  assert.equal(h.all('a')[0].props.type, 'application/rss+xml')
  assert.ok(h.all('button').every(button => button.props.type === 'button'))
  assert.equal(h.focused, null)
  await h.fire(field)
  assert.equal(h.focused, field)
  assert.equal(h.selections, 1)
})

test('choice is loaded only on opens, saved only on explicit click, and helper failures stay usable', async t => {
  const h = mount(t, { open: true, preference: { ok: true, format: 'atom', stored: true }, saveResult: { ok: false, reason: 'unavailable' } })
  assert.equal(h.all('input')[0].value, 'https://preview.example/atom.xml')
  assert.match(h.status(), /已读取本机保存的 Atom 选择.*只影响本次打开/)
  await h.choose('rss')
  assert.deepEqual(h.calls.save, [])
  assert.equal(h.all('input')[0].value, 'https://preview.example/feed.xml')
  assert.match(h.status(), /当前选择为 RSS，只用于本次打开.*才会保存/)
  await h.fire(h.button('在本浏览器记住选择'))
  assert.deepEqual(h.calls.save, ['rss'])
  assert.match(h.status(), /无法保存本机选择.*仍可/)
  await h.choose('javascript:bad')
  assert.equal(h.all('input')[0].value, 'https://preview.example/feed.xml')
  await h.open(false); await h.open()
  assert.equal(h.calls.load.length, 2)
  assert.equal(h.all('input')[0].value, 'https://preview.example/atom.xml')
  const denied = mount(t, { open: true, storageThrows: true })
  assert.match(denied.status(), /本机存储不可用/)
  await denied.fire(denied.button('在本浏览器记住选择'))
  assert.match(denied.status(), /无法保存/)
  assert.equal(denied.all('input')[0].value, 'https://preview.example/feed.xml')
  const malformed = mount(t, { open: true, preference: { ok: false, reason: 'invalid' } })
  assert.match(malformed.status(), /本机选择无法读取/)
  assert.equal(malformed.all('select')[0].value, 'rss')
})

test('format preference distinguishes the current session from the saved browser choice', async t => {
  const h = mount(t, { open: true })
  assert.match(h.status(), /当前使用默认 RSS.*只影响本次打开.*不会自动保存/)
  await h.choose('atom')
  assert.match(h.status(), /当前选择为 Atom，只用于本次打开.*才会保存/)
  await h.fire(h.button('在本浏览器记住选择'))
  assert.match(h.status(), /已在本浏览器保存 Atom 格式选择/)
  await h.choose('rss')
  assert.match(h.status(), /当前选择为 RSS，只用于本次打开.*才会保存/)
})

test('copy is serialized, manual fallback does not steal focus, and success describes only clipboard', async t => {
  panelClipboardBusy = false
  const write = deferred()
  const h = mount(t, { open: true, clipboard: write })
  const button = h.button('复制订阅地址')
  h.invoke(button); h.invoke(button)
  await vue.nextTick()
  assert.deepEqual(h.calls.copies, ['https://preview.example/feed.xml'])
  assert.equal(h.all('select')[0].props.disabled, true)
  write.reject(new Error('clipboard denied'))
  await h.settle()
  assert.match(h.status(), /自动复制未成功.*手动复制/)
  assert.ok(h.button('重试复制地址'), 'a failed clipboard action can be explicitly retried')
  assert.equal(h.focused, null)
  assert.equal(h.all('input')[0].props.readonly, '')
  const success = mount(t, { open: true })
  await success.fire(success.button('复制订阅地址'))
  assert.match(success.status(), /地址已复制.*无法确认是否订阅成功/)
  assert.equal(success.calls.downloads.length, 0)
})

for (const reject of [false, true]) {
  test(`late clipboard ${reject ? 'failure' : 'success'} cannot update or focus a reopened panel`, async t => {
    panelClipboardBusy = false
    const write = deferred()
    const h = mount(t, { open: true, clipboard: write })
    h.invoke(h.button('复制订阅地址'))
    await h.open(false); await h.open()
    await h.choose('atom')
    await h.fire(h.button('复制订阅地址'))
    assert.match(h.status(), /上一次复制仍在处理中/)
    assert.equal(h.calls.copies.length, 1)
    const before = h.status()
    reject ? write.reject(new Error('late')) : write.resolve()
    await h.settle()
    assert.equal(h.status(), before)
    assert.equal(h.focused, null)
    assert.equal(h.all('input')[0].value, 'https://preview.example/atom.xml')
  })
}

test('clipboard writes stay serialized across actual panel unmount and remount', async t => {
  panelClipboardBusy = false
  const oldWrite = deferred()
  const oldPanel = mount(t, { open: true, clipboard: oldWrite })
  const newWrite = deferred()
  const newPanel = mount(t, { open: true, clipboard: newWrite })
  try {
    oldPanel.invoke(oldPanel.button('复制订阅地址'))
    await oldPanel.open(false)
    oldPanel.unmount()

    await newPanel.choose('atom')
    newPanel.invoke(newPanel.button('复制订阅地址'))
    await newPanel.settle()
    assert.equal(newPanel.calls.copies.length, 0, 'new panel cannot start a competing write')
    assert.match(newPanel.status(), /上一次复制仍在处理中/)

    oldWrite.resolve()
    await oldPanel.settle()
    newPanel.invoke(newPanel.button('复制订阅地址'))
    assert.deepEqual(newPanel.calls.copies, ['https://preview.example/atom.xml'])
    newWrite.resolve()
    await newPanel.settle()
    await newPanel.settle()
    assert.match(newPanel.status(), /地址已复制/)
  } finally {
    oldWrite.resolve()
    newWrite.resolve()
    await oldPanel.settle()
    await newPanel.settle()
    oldPanel.unmount()
    newPanel.unmount()
  }
})

test('explicit OPML export uses same-site selected feed and releases its object URL on timer/close', async t => {
  panelClipboardBusy = false
  const h = mount(t, { open: true })
  await h.choose('atom')
  assert.equal(h.calls.urls.length, 0)
  await h.fire(h.button('导出所选订阅 OPML'))
  assert.deepEqual(h.calls.opml, [{ pageUrl: 'https://preview.example/blog?q=ignored#ignored', format: 'atom' }])
  assert.equal(h.calls.urls[0].blob.type, 'text/x-opml;charset=utf-8')
  assert.match(await h.calls.urls[0].blob.text(), /https:\/\/preview.example\/atom.xml/)
  assert.deepEqual(h.calls.downloads, [{ href: 'blob:subscription-0', download: 'blog-subscription-atom.opml', hidden: true }])
  assert.equal(h.calls.removed, 1)
  assert.match(h.status(), /已请求浏览器下载.*不代表订阅已添加/)
  assert.equal(h.timers.size, 1)
  h.flushTimers()
  assert.deepEqual(h.calls.revoked, ['blob:subscription-0'])
  await h.fire(h.button('导出所选订阅 OPML'))
  await h.fire(h.button('关闭订阅面板'))
  assert.equal(h.calls.close, 1)
  assert.equal(h.all('section').length, 0)
  assert.deepEqual(h.calls.revoked, ['blob:subscription-0', 'blob:subscription-1'])
  assert.equal(h.timers.size, 0)
  h.unmount()
  assert.equal(h.calls.revoked.length, 2)
})

test('close and unmount cancel queued downloads, late clipboard effects and stale field focus', async t => {
  panelClipboardBusy = false
  for (const action of ['close', 'prop', 'unmount']) {
    const write = deferred()
    const h = mount(t, { open: true, clipboard: write })
    const field = h.all('input')[0]
    h.invoke(h.button('复制订阅地址'))
    const exporting = h.invoke(h.button('导出所选订阅 OPML'))
    assert.equal(h.calls.urls.length, 1)
    if (action === 'close') h.invoke(h.button('关闭订阅面板'))
    else if (action === 'prop') h.props.open = false
    else h.unmount()
    await exporting
    h.invoke(field)
    write.reject(new Error('late clipboard'))
    await h.settle()
    assert.equal(h.calls.downloads.length, 0, action)
    assert.deepEqual(h.calls.revoked, ['blob:subscription-0'], action)
    assert.equal(h.timers.size, 0, action)
    assert.equal(h.focused, null, action)
    assert.equal(h.all('section').length, 0, action)
  }
})

test('a stale address field from an earlier opening cannot take focus after reopen', async t => {
  const h = mount(t, { open: true })
  const staleField = h.all('input')[0]
  await h.open(false); await h.open()
  h.invoke(staleField)
  assert.equal(h.focused, null)
  assert.equal(h.selections, 0)
  await h.fire(h.all('input')[0])
  assert.equal(h.focused, h.all('input')[0])
  assert.equal(h.selections, 1)
})

test('invalid address and download capability failures keep manual fallback and never claim subscriptions', async t => {
  const unavailable = mount(t, { open: true, invalidOrigin: true })
  assert.equal(unavailable.all('input').length, 0)
  assert.equal(unavailable.button('复制订阅地址').props.disabled, true)
  assert.equal(unavailable.button('导出所选订阅 OPML').props.disabled, true)
  assert.match(unavailable.text(unavailable.all('section')[0]), /没有可用的 HTTP\(S\) 地址/)
  for (const option of [{ opmlFails: true }, { blobThrows: true }, { clickThrows: true }]) {
    const h = mount(t, { open: true, ...option })
    await h.fire(h.button('导出所选订阅 OPML'))
    assert.match(h.status(), /无法导出 OPML，请重试或手动复制/)
    assert.ok(h.button('重试导出 OPML'), 'a failed export action can be explicitly retried')
    assert.equal(h.calls.downloads.length, 0)
    assert.equal(h.all('input')[0].value, 'https://preview.example/feed.xml')
    if (option.clickThrows) {
      assert.deepEqual(h.calls.revoked, ['blob:subscription-0'])
      assert.equal(h.calls.removed, 1)
      assert.equal(h.timers.size, 0)
    }
  }
})

test('subscription styles are scoped, use blog tokens, preserve 44px controls and hide panel in print', () => {
  const style = parse(source).descriptor.styles[0]
  assert.equal(style.scoped, true)
  assert.match(style.content, /--blog-ink/)
  assert.match(style.content, /min-height: 44px/)
  assert.match(style.content, /:focus-visible[^}]*outline:/)
  assert.match(style.content, /@media print\s*\{\s*\.blog-subscription-panel\s*\{\s*display: none !important/)
})
