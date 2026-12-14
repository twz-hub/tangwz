import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileStyle, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const source = readFileSync(new URL('../src/components/BlogSubscriptionPanel.vue', import.meta.url), 'utf8')
const code = ts.transpileModule(compileScript(parse(source).descriptor, {
  id: 'stage11-subscription', inlineTemplate: true,
}).content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

const helperModule = { exports: {} }
vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/lib/blog-subscription.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { module: helperModule, exports: helperModule.exports, URL })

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
      if (options.realHelper) return helperModule.exports.createBlogSubscription(pageUrl, format)
      if (options.invalidOrigin || !pageUrl) return null
      const origin = new URL(pageUrl).origin
      return { format, title: '博客订阅', url: origin + (format === 'atom' ? '/atom.xml' : '/feed.xml'), type: format === 'atom' ? 'application/atom+xml' : 'application/rss+xml', htmlUrl: origin + '/blog', scope: 'recent40-summary' }
    },
    createBlogSubscriptionHandoff: helperModule.exports.createBlogSubscriptionHandoff,
    createBlogSubscriptionOpml(pageUrl, format) {
      calls.opml.push({ pageUrl, format })
      if (options.realHelper) return helperModule.exports.createBlogSubscriptionOpml(pageUrl, format)
      if (options.opmlThrows) throw new Error('OPML unavailable')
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
    get activeElement() { return focused },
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
    contains(node) { return node === this || this.children.some(child => child.contains(node)) }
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

test('reader selection previews a private-safe handoff and follows format changes without starting external work', async t => {
  const h = mount(t, { open: true, realHelper: true, href: 'https://preview.example:8443/blog?token=secret#private' })
  const external = () => h.all('a').filter(node => node.props.target === '_blank')
  assert.equal(external().length, 0, 'opening the panel does not choose an external service')
  await h.fire(h.button('选择 Feedly'))
  assert.equal(h.button('选择 Feedly').props['aria-pressed'], true)
  let [link] = external()
  assert.equal(link.props.rel, 'noopener noreferrer')
  assert.equal(link.props.referrerpolicy, 'no-referrer')
  assert.equal(decodeURIComponent(new URL(link.props.href).pathname), '/i/subscription/feed/https://preview.example:8443/feed.xml')
  const summary = h.all('p').find(node => node.props.id === link.props['aria-describedby'])
  assert.match(h.text(summary), /RSS → Feedly.*feedly\.com.*https:\/\/preview\.example:8443\/feed\.xml/)
  assert.doesNotMatch(link.props.href, /token|secret|private/)
  assert.match(h.text(h.all('fieldset')[0]), /只有点击“前往”才会向第三方.*公开订阅地址/)
  assert.match(h.text(link), /新标签页/)
  await h.choose('atom')
  ;[link] = external()
  assert.equal(decodeURIComponent(new URL(link.props.href).pathname), '/i/subscription/feed/https://preview.example:8443/atom.xml')
  assert.match(h.text(h.all('p').find(node => node.props.id === link.props['aria-describedby'])), /Atom → Feedly/)
  await h.fire(h.button('选择 Inoreader'))
  ;[link] = external()
  assert.equal(new URL(link.props.href).searchParams.get('add_feed'), 'https://preview.example:8443/atom.xml')
  assert.equal(h.button('选择 Feedly').props['aria-pressed'], false)
  assert.equal(h.button('选择 Inoreader').props['aria-pressed'], true)
  assert.equal(h.calls.copies.length + h.calls.downloads.length + h.calls.save.length + h.calls.opml.length, 0)
  await h.fire(h.button('取消阅读器选择'))
  assert.equal(external().length, 0)
  await h.fire(h.button('选择 Feedly'))
  await h.open(false)
  assert.equal(external().length, 0)
  await h.open()
  assert.equal(external().length, 0, 'reader choice is session-only; reopen never replays a handoff')
  assert.equal(h.button('取消阅读器选择'), undefined)
})

test('copies the selected reader handoff for cross-device use without navigating or confirming subscription', async t => {
  panelClipboardBusy = false
  const h = mount(t, { open: true, realHelper: true, href: 'https://preview.example:8443/blog?token=secret#private' })
  await h.fire(h.button('选择 Feedly'))
  let field = h.all('input').find(input => input.props.id.endsWith('-handoff-address'))
  assert.ok(field)
  assert.equal(field.props.readonly, '')
  assert.equal(field.value, h.all('a').find(link => link.props.target === '_blank').props.href)
  assert.doesNotMatch(field.value, /token|secret|private/)
  await h.fire(h.button('复制阅读器链接'))
  assert.deepEqual(h.calls.copies, [field.value])
  assert.match(h.status(), /阅读器链接已复制.*只有打开链接.*无法确认是否订阅成功/)
  assert.equal(h.calls.downloads.length + h.calls.urls.length + h.calls.save.length, 0)

  await h.fire(h.button('选择 Inoreader'))
  field = h.all('input').find(input => input.props.id.endsWith('-handoff-address'))
  assert.equal(field.value, h.all('a').find(link => link.props.target === '_blank').props.href)
  await h.choose('atom')
  field = h.all('input').find(input => input.props.id.endsWith('-handoff-address'))
  assert.equal(new URL(field.value).searchParams.get('add_feed'), 'https://preview.example:8443/atom.xml')
  assert.deepEqual(h.calls.copies, ['https://feedly.com/i/subscription/feed%2Fhttps%3A%2F%2Fpreview.example%3A8443%2Ffeed.xml'])
  assert.equal(h.calls.downloads.length, 0, 'copying the handoff never opens the reader')
})

test('handoff copy failure leaves a selectable manual URL and late completion cannot revive a closed session', async t => {
  panelClipboardBusy = false
  const denied = mount(t, { open: true, realHelper: true, clipboard: { promise: Promise.reject(new Error('denied')) } })
  await denied.fire(denied.button('选择 Feedly'))
  await denied.fire(denied.button('复制阅读器链接'))
  assert.match(denied.status(), /自动复制阅读器链接未成功.*只读链接手动复制/)
  const [manual] = denied.all('input').filter(input => input.props.id.endsWith('-handoff-address'))
  await denied.fire(manual, 'onFocus')
  assert.equal(denied.focused, manual)
  assert.equal(denied.selections, 1)
  assert.equal(denied.calls.copies.length, 1, 'manual selection does not retry clipboard access')
  assert.equal(denied.calls.downloads.length, 0)

  panelClipboardBusy = false
  const pending = deferred()
  const late = mount(t, { open: true, realHelper: true, clipboard: pending })
  await late.fire(late.button('选择 Inoreader'))
  late.invoke(late.button('复制阅读器链接'))
  await vue.nextTick()
  assert.equal(late.button('选择 Feedly').props.disabled, true, 'reader selection cannot change while its URL is being copied')
  assert.equal(late.all('select')[0].props.disabled, true, 'format cannot change while the shared clipboard write is pending')
  await late.open(false)
  await late.open()
  await late.fire(late.button('选择 Feedly'))
  const before = late.status()
  pending.resolve()
  await late.settle()
  assert.equal(late.status(), before, 'a previous session cannot announce a late clipboard result')
  const currentHandoff = late.all('input').find(input => input.props.id.endsWith('-handoff-address'))
  assert.ok(currentHandoff, 'the newly selected handoff remains available')
  assert.equal(currentHandoff.value, late.all('a').find(link => link.props.target === '_blank').props.href)
  assert.doesNotMatch(late.status(), /阅读器链接已复制/)
  assert.equal(late.calls.downloads.length, 0)
})

test('reader actions are unavailable without a safe page origin', async t => {
  for (const href of ['file:///blog', 'https://user:pass@example.test/blog']) {
    const h = mount(t, { open: true, realHelper: true, href })
    assert.equal(h.button('选择 Feedly'), undefined)
    assert.equal(h.all('a').filter(node => node.props.target === '_blank').length, 0)
  }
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

test('format selector describes its current preference state through the existing live notice', async t => {
  for (const options of [
    { open: true },
    { open: true, preference: { ok: true, format: 'atom', stored: true } },
    { open: true, storageThrows: true },
  ]) {
    const h = mount(t, options)
    const [select] = h.all('select')
    const descriptionId = select.props['aria-describedby']
    assert.ok(descriptionId, 'format selector references its preference notice')
    const description = () => h.all('p').find(node => node.props.id === descriptionId)
    const initialNotice = description()
    assert.ok(initialNotice, 'description resolves to a rendered paragraph')
    assert.equal(initialNotice.props.role, 'status')
    assert.equal(initialNotice.props['aria-live'], 'polite')
    assert.match(h.text(initialNotice), options.storageThrows ? /本机存储不可用/ : options.preference ? /已读取本机保存的 Atom 选择/ : /当前使用默认 RSS/)
    assert.ok(h.all('label').some(label => label.props.for === select.props.id), 'native selector label is preserved')
    assert.equal(h.focused, null)

    await h.choose('rss')
    assert.equal(select.props['aria-describedby'], descriptionId)
    assert.equal(description(), initialNotice, 'format changes update the existing description in place')
    assert.match(h.text(description()), /当前选择为 RSS，只用于本次打开/)
    assert.equal(h.calls.save.length + h.calls.copies.length + h.calls.urls.length + h.calls.downloads.length, 0)

    await h.fire(h.button('在本浏览器记住选择'))
    assert.equal(select.props['aria-describedby'], descriptionId)
    assert.match(h.text(description()), options.storageThrows ? /无法保存本机选择/ : /已在本浏览器保存 RSS 格式选择/)
    assert.equal(h.focused, null)
    assert.equal(h.calls.copies.length + h.calls.urls.length + h.calls.downloads.length, 0)
  }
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

for (const opmlFails of [false, true]) {
  test(`address-copy recovery survives a pending OPML copy and its ${opmlFails ? 'failure' : 'success'}`, async t => {
    panelClipboardBusy = false
    const options = { open: true, clipboard: { promise: Promise.reject(new Error('address denied')) } }
    const h = mount(t, options)
    await h.fire(h.button('复制订阅地址'))
    assert.match(h.status(), /自动复制未成功.*只读地址.*手动复制/)
    await h.fire(h.button('查看 / 手动保存 OPML 文本'))
    const pending = deferred()
    options.clipboard = pending
    try {
      const copying = h.invoke(h.button('复制 OPML 文本'))
      await vue.nextTick()
      assert.match(h.status(), /正在复制 OPML/)
      assert.match(h.status(), /自动复制未成功.*只读地址.*手动复制/, 'OPML progress must not hide address recovery')
      assert.equal(h.button('重试复制地址').props.disabled, true)
      opmlFails ? pending.reject(new Error('OPML denied')) : pending.resolve()
      await copying
      await h.settle()
      assert.match(h.status(), opmlFails ? /自动复制 OPML 未成功/ : /OPML 文本已复制.*不代表订阅已添加/)
      assert.match(h.status(), /自动复制未成功.*只读地址.*手动复制/, 'an unrelated clipboard outcome must not resolve address failure')
      assert.equal(h.button('重试复制地址').props.disabled, false)
      assert.equal(h.all('input')[0].value, 'https://preview.example/feed.xml')
      assert.equal(h.focused, null)
      assert.equal(h.calls.copies.length, 2)
      assert.equal(h.calls.save.length + h.calls.urls.length + h.calls.downloads.length, 0)

      delete options.clipboard
      await h.fire(h.button('重试复制地址'))
      assert.match(h.status(), /地址已复制.*无法确认是否订阅成功/)
      assert.doesNotMatch(h.status(), /自动复制未成功/)
      assert.equal(h.button('重试复制地址'), undefined)
      if (opmlFails) {
        assert.match(h.status(), /自动复制 OPML 未成功/)
        assert.ok(h.button('重试复制 OPML 文本'), 'address retry leaves OPML recovery intact')
      }
    } finally {
      pending.resolve()
      await h.settle()
    }
  })
}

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

test('manual copy guidance points to the visible address and still works with OPML collapsed', async t => {
  panelClipboardBusy = false
  const pending = deferred()
  const options = { open: true, clipboard: pending }
  const h = mount(t, options)
  try {
    h.invoke(h.button('复制订阅地址'))
    await h.open(false); await h.open()
    await h.fire(h.button('复制订阅地址'))
    assert.match(h.status(), /上一次复制仍在处理中.*手动复制上方地址/)
    await h.fire(h.button('查看 / 手动保存 OPML 文本'))
    await h.fire(h.button('复制 OPML 文本'))
    await h.fire(h.button('收起 OPML 文本'))
    assert.equal(h.all('textarea').length, 0)
    assert.match(h.status(), /上一次复制仍在处理中.*展开.*OPML.*手动复制/)
    assert.equal(h.calls.copies.length, 1, 'manual guidance never starts a competing write')
  } finally {
    pending.resolve()
    await h.settle()
  }
  options.clipboard = { promise: Promise.reject(new Error('denied')) }
  await h.fire(h.button('复制订阅地址'))
  assert.match(h.status(), /自动复制未成功.*上方只读地址.*手动复制/)
  assert.equal(h.focused, null)
})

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

for (const exportFails of [false, true]) {
  test(`OPML export ${exportFails ? 'failure' : 'request'} stays visible alongside a pending and completed copy`, async t => {
    const pending = deferred()
    const options = { open: true, clipboard: pending, blobThrows: exportFails }
    const h = mount(t, options)
    try {
      h.invoke(h.button('复制订阅地址'))
      await vue.nextTick()
      await h.fire(h.button('导出所选订阅 OPML'))
      const outcome = exportFails ? /无法导出 OPML/ : /已请求浏览器下载 OPML 文件/
      assert.match(h.status(), outcome)
      assert.match(h.status(), /正在复制地址/)
      pending.resolve()
      await h.settle()
      assert.match(h.status(), /地址已复制/)
      assert.match(h.status(), outcome, 'clipboard completion must not erase export feedback')
      if (exportFails) {
        options.blobThrows = false
        await h.fire(h.button('重试导出 OPML'))
        assert.doesNotMatch(h.status(), /无法导出 OPML/)
        assert.match(h.status(), /已请求浏览器下载 OPML 文件/)
        assert.match(h.status(), /地址已复制/)
      }
      assert.equal(h.calls.downloads.length, 1)
      assert.equal(h.calls.copies.length, 1)
      await h.choose('atom')
      assert.doesNotMatch(h.status(), /地址已复制|已请求浏览器下载/)
    } finally {
      pending.resolve()
      await h.settle()
    }
  })
}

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

test('the OPML disclosure only references a preview while it is mounted', async t => {
  const h = mount(t, { open: true })
  const toggle = h.button('查看 / 手动保存 OPML 文本')
  assert.equal(toggle.props['aria-controls'], undefined, 'collapsed preview has no target')
  assert.equal(h.calls.opml.length, 0)
  await h.fire(toggle)
  const target = toggle.props['aria-controls']
  assert.ok(target)
  assert.equal(h.all('textarea')[0].parent.props.id, target)
  await h.fire(toggle)
  assert.equal(toggle.props['aria-controls'], undefined, 'collapse removes the reference')
  assert.equal(h.all('div').some(node => node.props.id === target), false)
  assert.equal(h.calls.opml.length, 1)
})

test('collapsing OPML restores focus only from controls that the collapse removes', async t => {
  panelClipboardBusy = false
  for (const format of ['rss', 'atom']) {
    for (const owner of ['text', 'copy', 'retry']) {
      const options = { open: true }
      const h = mount(t, options)
      if (format === 'atom') await h.choose(format)
      await h.fire(h.button('查看 / 手动保存 OPML 文本'))
      if (owner === 'retry') {
        options.clipboard = { promise: Promise.reject(new Error('denied')) }
        await h.fire(h.button('复制 OPML 文本'))
      }
      const target = owner === 'text' ? h.all('textarea')[0]
        : h.button(owner === 'copy' ? '复制 OPML 文本' : '重试复制 OPML 文本')
      target.focus()
      const toggle = h.button('收起 OPML 文本')
      const before = { copies: h.calls.copies.length, opml: h.calls.opml.length, selections: h.selections }
      h.invoke(toggle)
      assert.equal(h.focused, toggle, `${format}/${owner}: focus moves before removal`)
      await h.settle()
      assert.equal(h.all('textarea').length, 0)
      assert.equal(h.all('button').includes(target), false)
      assert.equal(h.all('button').includes(toggle), true)
      assert.equal(toggle.props['aria-expanded'], false)
      assert.equal(toggle.props['aria-controls'], undefined)
      assert.equal(h.button('重试复制 OPML 文本'), undefined)
      assert.equal(h.calls.copies.length, before.copies, 'collapse does not copy or retry')
      assert.equal(h.calls.opml.length, before.opml, 'collapse does not generate OPML')
      assert.equal(h.selections, before.selections, 'focus restoration does not select manual text')
      assert.equal(h.calls.save.length + h.calls.urls.length + h.calls.downloads.length, 0)
      await h.fire(toggle)
      assert.equal(h.focused, toggle, 'expanding remains focus-neutral')
      assert.equal(h.all('textarea').length, 1)
      if (owner === 'retry') assert.ok(h.button('重试复制 OPML 文本'), 'collapse preserves recovery state')
    }
  }
})

test('OPML collapse does not move focus from controls that remain mounted', async t => {
  const h = mount(t, { open: true })
  await h.fire(h.button('查看 / 手动保存 OPML 文本'))
  const toggle = h.button('收起 OPML 文本')
  const [address] = h.all('input')
  await h.fire(address, 'onFocus')
  await h.fire(toggle)
  assert.equal(h.focused, address, 'pointer collapse preserves manual address selection')
  assert.equal(h.selections, 1)
  await h.fire(toggle)
  toggle.focus()
  await h.fire(toggle)
  assert.equal(h.focused, toggle, 'keyboard activation retains disclosure focus')
  assert.equal(h.calls.copies.length + h.calls.save.length + h.calls.urls.length + h.calls.downloads.length, 0)
})

for (const failed of [false, true]) {
  test(`OPML collapse rescues preview focus during a pending copy and its late ${failed ? 'failure' : 'success'} stays focus-neutral`, async t => {
    panelClipboardBusy = false
    const pending = deferred()
    const h = mount(t, { open: true, clipboard: pending })
    try {
      await h.fire(h.button('查看 / 手动保存 OPML 文本'))
      h.invoke(h.button('复制 OPML 文本'))
      await vue.nextTick()
      await h.fire(h.all('textarea')[0], 'onFocus')
      const toggle = h.button('收起 OPML 文本')
      await h.fire(toggle)
      assert.equal(h.focused, toggle)
      const [address] = h.all('input')
      await h.fire(address, 'onFocus')
      failed ? pending.reject(new Error('denied')) : pending.resolve()
      await h.settle()
      assert.equal(h.focused, address, 'completion never steals the user’s newer focus')
      assert.equal(h.all('textarea').length, 0)
      assert.equal(h.calls.copies.length, 1)
      assert.match(h.status(), failed ? /自动复制 OPML 未成功.*展开/ : /OPML 文本已复制/)
      assert.equal(h.calls.save.length + h.calls.urls.length + h.calls.downloads.length, 0)
    } finally {
      pending.resolve()
      await h.settle()
    }
  })
}

test('OPML text is generated only on explicit expansion, with labelled read-only manual selection', async t => {
  const h = mount(t, { open: true, realHelper: true })
  const toggle = h.button('查看 / 手动保存 OPML 文本')
  assert.equal(toggle.props['aria-expanded'], false)
  assert.equal(h.all('textarea').length, 0)
  assert.equal(h.calls.opml.length, 0)
  await h.fire(toggle)
  assert.equal(toggle.props['aria-expanded'], true)
  const [field] = h.all('textarea')
  assert.equal(field.props.readonly, '')
  assert.ok(h.all('label').some(label => label.props.for === field.props.id && /RSS OPML/.test(h.text(label))))
  assert.ok(h.all('div').some(node => node.props.id === toggle.props['aria-controls']))
  assert.ok(h.all('p').some(node => node.props.id === field.props['aria-describedby'] && /UTF-8.*\.opml/.test(h.text(node))))
  assert.equal(field.value, helperModule.exports.createBlogSubscriptionOpml('https://preview.example/blog?q=ignored#ignored', 'rss'))
  assert.equal(h.focused, null, 'expansion never steals focus')
  await h.fire(field)
  assert.equal(h.focused, field)
  assert.equal(h.selections, 1)
  assert.doesNotMatch(h.status(), /已复制|已添加/)
  assert.equal(h.calls.copies.length + h.calls.urls.length + h.calls.save.length + h.calls.downloads.length, 0)
  await h.fire(h.button('收起 OPML 文本'))
  assert.equal(h.all('textarea').length, 0)
  assert.equal(toggle.props['aria-expanded'], false)
})

test('OPML preview tracks the selected format without saving or exporting, and matches the downloaded bytes', async t => {
  const h = mount(t, { open: true, realHelper: true })
  await h.fire(h.button('查看 / 手动保存 OPML 文本'))
  await h.choose('atom')
  const [field] = h.all('textarea')
  assert.match(field.value, /xmlUrl="https:\/\/preview.example\/atom.xml"/)
  assert.doesNotMatch(field.value, /feed.xml|q=ignored|#ignored/)
  assert.ok(h.all('label').some(label => label.props.for === field.props.id && /Atom OPML/.test(h.text(label))))
  assert.deepEqual(h.calls.save, [])
  assert.equal(h.calls.urls.length, 0)
  await h.fire(h.button('导出所选订阅 OPML'))
  assert.equal(await h.calls.urls[0].blob.text(), field.value)
  assert.equal(h.calls.downloads[0].download, 'blog-subscription-atom.opml')
})

test('blocked downloads leave a working manual OPML fallback without clipboard, focus or download side effects', async t => {
  const h = mount(t, { open: true, blobThrows: true, realHelper: true })
  await h.fire(h.button('导出所选订阅 OPML'))
  assert.match(h.status(), /无法导出 OPML.*手动保存后导入/)
  await h.fire(h.button('查看 / 手动保存 OPML 文本'))
  assert.match(h.all('textarea')[0].value, /^<\?xml/)
  assert.equal(h.focused, null)
  assert.equal(h.calls.copies.length + h.calls.downloads.length + h.calls.urls.length, 0)
  assert.match(h.text(h.all('section')[0]), /复制或保存文本不代表订阅已添加/)
})

test('failed OPML export guidance follows preview availability without retrying the download', async t => {
  const options = { open: true, blobThrows: true }
  const h = mount(t, options)
  await h.fire(h.button('导出所选订阅 OPML'))
  assert.match(h.status(), /无法导出 OPML.*展开 OPML 文本/)
  assert.equal(h.calls.opml.length, 1, 'a collapsed preview stays lazy')

  options.opmlFails = true
  await h.fire(h.button('查看 / 手动保存 OPML 文本'))
  assert.equal(h.all('textarea').length, 0)
  assert.match(h.status(), /无法导出 OPML.*手动复制地址.*文本暂时无法生成/)
  assert.doesNotMatch(h.status(), /手动保存后导入/)
  assert.ok(h.button('重试导出 OPML'))

  await h.fire(h.button('收起 OPML 文本'))
  options.opmlFails = false
  await h.fire(h.button('查看 / 手动保存 OPML 文本'))
  assert.match(h.all('textarea')[0].value, /feed\.xml/)
  assert.match(h.status(), /无法导出 OPML.*上方.*OPML 文本.*手动保存后导入/)
  assert.doesNotMatch(h.status(), /展开 OPML 文本|暂时无法生成/)
  assert.equal(h.calls.opml.length, 3, 'only the export and two explicit expansions generate OPML')
  assert.equal(h.calls.copies.length + h.calls.save.length + h.calls.urls.length + h.calls.downloads.length, 0)
  assert.equal(h.focused, null)

  options.blobThrows = false
  await h.fire(h.button('重试导出 OPML'))
  assert.equal(h.calls.downloads.length, 1)
  assert.match(h.status(), /已请求浏览器下载/)
  assert.doesNotMatch(h.status(), /无法导出 OPML/)
})

test('OPML generation failures retain the address and can be retried by collapsing and reopening', async t => {
  for (const failure of [{ opmlFails: true }, { opmlThrows: true }]) {
    const options = { open: true, ...failure }
    const h = mount(t, options)
    await h.fire(h.button('查看 / 手动保存 OPML 文本'))
    assert.equal(h.all('textarea').length, 0)
    assert.match(h.text(h.all('section')[0]), /OPML 文本暂时无法生成/)
    assert.equal(h.all('input')[0].value, 'https://preview.example/feed.xml')
    await h.fire(h.button('收起 OPML 文本'))
    options.opmlFails = options.opmlThrows = false
    await h.fire(h.button('查看 / 手动保存 OPML 文本'))
    assert.match(h.all('textarea')[0].value, /feed.xml/)
    assert.equal(h.focused, null)
  }
})

test('closing clears the OPML preview; stale preview fields cannot steal focus after hide or reopen', async t => {
  const h = mount(t, { open: true })
  await h.fire(h.button('查看 / 手动保存 OPML 文本'))
  const staleField = h.all('textarea')[0]
  await h.fire(h.button('收起 OPML 文本'))
  h.invoke(staleField)
  assert.equal(h.focused, null)
  await h.open(false); await h.open()
  assert.equal(h.all('textarea').length, 0)
  assert.equal(h.button('查看 / 手动保存 OPML 文本').props['aria-expanded'], false)
  await h.fire(h.button('查看 / 手动保存 OPML 文本'))
  h.invoke(staleField)
  assert.equal(h.focused, null)
  await h.fire(h.all('textarea')[0])
  assert.equal(h.selections, 1)
  const currentField = h.all('textarea')[0]
  h.unmount()
  h.invoke(currentField)
  assert.equal(h.selections, 1)
})

test('real OPML preview retains the actual HTTP(S) origin and never embeds route, query, fragment or another host', async t => {
  for (const href of ['https://preview.pages.dev:8443/blog?token=secret#private', 'http://127.0.0.1:5173/blog?q=secret', 'http://[::1]:5173/blog']) {
    const h = mount(t, { open: true, href, realHelper: true })
    await h.choose('atom')
    await h.fire(h.button('查看 / 手动保存 OPML 文本'))
    const xml = h.all('textarea')[0].value
    assert.ok(xml.includes(`xmlUrl="${new URL(href).origin}/atom.xml"`))
    assert.doesNotMatch(xml, /secret|private|pages\.dev:8443\/blog\?|https:\/\/www\.tangwz\.cn/)
    assert.equal(h.calls.copies.length + h.calls.downloads.length + h.calls.save.length, 0)
  }
  for (const href of ['file:///blog/index.html', 'about:blank', 'https://user:secret@preview.example/blog']) {
    const h = mount(t, { open: true, href, realHelper: true })
    assert.equal(h.button('查看 / 手动保存 OPML 文本'), undefined)
    assert.equal(h.all('textarea').length, 0)
    assert.equal(h.calls.opml.length, 0)
  }
})

for (const format of ['rss', 'atom']) {
  test(`keyboard focus selects the ${format} address and OPML without copying, saving or downloading`, async t => {
    const h = mount(t, { open: true, realHelper: true })
    if (format === 'atom') await h.choose(format)
    assert.equal(h.selections, 0, 'opening and changing format do not select or move focus')
    assert.equal(h.focused, null)
    const [address] = h.all('input')
    const before = h.status()
    await h.fire(address, 'onFocus')
    assert.equal(h.focused, address)
    assert.equal(h.selections, 1)
    assert.equal(address.value, `https://preview.example/${format === 'rss' ? 'feed' : 'atom'}.xml`)
    assert.equal(address.props.readonly, '')
    assert.ok(h.all('label').some(label => label.props.for === address.props.id && /聚焦或点击全选/.test(h.text(label))))
    await h.fire(h.button('查看 / 手动保存 OPML 文本'))
    assert.equal(h.focused, address, 'expanding preview does not move focus')
    assert.equal(h.selections, 1)
    const [opml] = h.all('textarea')
    await h.fire(opml, 'onFocus')
    assert.equal(h.focused, opml)
    assert.equal(h.selections, 2)
    assert.equal(opml.value, helperModule.exports.createBlogSubscriptionOpml('https://preview.example/blog', format))
    assert.equal(opml.props.readonly, '')
    assert.ok(h.all('label').some(label => label.props.for === opml.props.id && /聚焦或点击全选/.test(h.text(label))))
    await h.fire(opml)
    assert.equal(h.selections, 3, 'pointer reselection remains available after keyboard focus')
    assert.equal(h.status(), before, 'selecting text never claims a copy or subscription')
    assert.equal(h.calls.copies.length + h.calls.save.length + h.calls.urls.length + h.calls.downloads.length, 0)
  })
}

test('keyboard manual selection after clipboard failure leaves both explicit retries working', async t => {
  panelClipboardBusy = false
  const options = { open: true, clipboard: { promise: Promise.reject(new Error('denied')) } }
  const h = mount(t, options)
  await h.fire(h.button('复制订阅地址'))
  const failure = h.status()
  await h.fire(h.all('input')[0], 'onFocus')
  assert.equal(h.status(), failure)
  assert.equal(h.calls.copies.length, 1, 'focus does not retry a failed clipboard write')
  delete options.clipboard
  await h.fire(h.button('重试复制地址'))
  assert.equal(h.calls.copies.length, 2)
  assert.match(h.status(), /地址已复制.*无法确认是否订阅成功/)

  await h.fire(h.button('查看 / 手动保存 OPML 文本'))
  options.clipboard = { promise: Promise.reject(new Error('denied')) }
  await h.fire(h.button('复制 OPML 文本'))
  const opmlFailure = h.status()
  await h.fire(h.all('textarea')[0], 'onFocus')
  assert.equal(h.status(), opmlFailure)
  assert.equal(h.calls.copies.length, 3)
  delete options.clipboard
  await h.fire(h.button('重试复制 OPML 文本'))
  assert.equal(h.calls.copies.length, 4)
  assert.equal(h.calls.copies[3], h.all('textarea')[0].value)
  assert.match(h.status(), /OPML 文本已复制.*不代表订阅已添加/)
  assert.equal(h.calls.save.length + h.calls.urls.length + h.calls.downloads.length, 0)
})

test('stale focus events cannot select address or OPML fields after collapse, reopen or unmount', async t => {
  const h = mount(t, { open: true })
  const address = h.all('input')[0]
  await h.fire(h.button('查看 / 手动保存 OPML 文本'))
  const opml = h.all('textarea')[0]
  await h.fire(h.button('收起 OPML 文本'))
  h.invoke(opml, 'onFocus')
  assert.equal(h.selections, 0)
  await h.open(false)
  h.invoke(address, 'onFocus')
  await h.open()
  await h.fire(h.button('查看 / 手动保存 OPML 文本'))
  h.invoke(address, 'onFocus')
  h.invoke(opml, 'onFocus')
  assert.equal(h.focused, null)
  assert.equal(h.selections, 0)
  const currentFields = [h.all('input')[0], h.all('textarea')[0]]
  h.unmount()
  for (const field of currentFields) h.invoke(field, 'onFocus')
  assert.equal(h.selections, 0)
  assert.equal(h.calls.copies.length + h.calls.save.length + h.calls.urls.length, 0)
})

for (const failed of [false, true]) {
  test(`OPML copy controls wait for a pending address copy and recover after ${failed ? 'failure' : 'success'}`, async t => {
    panelClipboardBusy = false
    const options = { open: true, realHelper: true }
    const h = mount(t, options)
    if (failed) await h.choose('atom')
    await h.fire(h.button('查看 / 手动保存 OPML 文本'))
    options.clipboard = { promise: Promise.reject(new Error('denied')) }
    await h.fire(h.button('复制 OPML 文本'))
    assert.ok(h.button('重试复制 OPML 文本'))
    const pending = deferred()
    options.clipboard = pending
    try {
      h.invoke(h.button('复制订阅地址'))
      await vue.nextTick()
      assert.equal(h.button('复制 OPML 文本').props.disabled, true)
      assert.equal(h.button('重试复制 OPML 文本').props.disabled, true)
      assert.equal(h.all('select')[0].props.disabled, true)
      const before = h.status()
      await h.fire(h.all('textarea')[0], 'onFocus')
      await h.fire(h.all('textarea')[0])
      assert.equal(h.selections, 2, 'manual keyboard and pointer selection remain available')
      assert.equal(h.status(), before)
      assert.equal(h.calls.copies.length, 2, 'selecting text does not start a competing clipboard write')
      failed ? pending.reject(new Error('denied')) : pending.resolve()
      await h.settle()
      assert.equal(h.button('复制 OPML 文本').props.disabled, false)
      assert.equal(h.button('重试复制 OPML 文本').props.disabled, false)
      assert.match(h.status(), failed ? /自动复制未成功.*手动复制/ : /地址已复制.*无法确认是否订阅成功/)
      delete options.clipboard
      await h.fire(h.button('重试复制 OPML 文本'))
      assert.equal(h.calls.copies.length, 3)
      assert.equal(h.calls.copies[2], h.all('textarea')[0].value)
      assert.match(h.status(), /OPML 文本已复制.*不代表订阅已添加/)
      assert.equal(h.calls.save.length + h.calls.urls.length + h.calls.downloads.length, 0)
    } finally {
      pending.resolve()
      await h.settle()
    }
  })
}

test('Escape closes the subscription session while other keys leave its pending copy intact', async t => {
  panelClipboardBusy = false
  const pending = deferred()
  const h = mount(t, { open: true, clipboard: pending })
  try {
    await h.fire(h.button('查看 / 手动保存 OPML 文本'))
    h.invoke(h.button('复制 OPML 文本'))
    await vue.nextTick()
    const [panel] = h.all('section')
    assert.equal(typeof panel.props.onKeydown, 'function', 'panel supports keyboard dismissal')
    let prevented = 0, stopped = 0
    const event = key => ({ key, preventDefault() { prevented++ }, stopPropagation() { stopped++ } })
    panel.props.onKeydown(event('Enter'))
    await vue.nextTick()
    assert.equal(h.calls.close, 0)
    assert.equal(h.all('textarea').length, 1)
    assert.equal(prevented + stopped, 0)
    panel.props.onKeydown(event('Escape'))
    await vue.nextTick()
    assert.equal(h.calls.close, 1)
    assert.equal(h.all('section').length, 0)
    assert.equal(prevented, 1)
    assert.equal(stopped, 1, 'Escape does not dismiss an enclosing control as well')
    pending.resolve()
    await h.settle()
    assert.equal(h.status(), '', 'late clipboard completion cannot revive the closed session')
    assert.equal(h.focused, null, 'focus restoration remains owned by the existing parent close handler')
    assert.equal(h.calls.save.length + h.calls.urls.length + h.calls.downloads.length, 0)
    await h.open(false); await h.open()
    assert.equal(h.all('textarea').length, 0)
    assert.equal(h.all('select')[0].props.disabled, false)
  } finally {
    pending.resolve()
    await h.settle()
  }
})

test('Escape used to cancel IME composition does not dismiss the subscription panel', async t => {
  for (const composition of [{ isComposing: true }, { isComposing: false, keyCode: 229 }]) {
    const h = mount(t, { open: true })
    await h.choose('atom')
    await h.fire(h.button('查看 / 手动保存 OPML 文本'))
    const [panel] = h.all('section')
    const [field] = h.all('textarea')
    await h.fire(field, 'onFocus')
    let prevented = 0, stopped = 0
    const event = {
      key: 'Escape', ...composition,
      preventDefault() { prevented++ }, stopPropagation() { stopped++ },
    }
    panel.props.onKeydown(event)
    await vue.nextTick()
    assert.equal(h.calls.close, 0, 'IME cancellation must not close the session')
    assert.equal(h.all('section')[0], panel)
    assert.equal(h.all('textarea')[0], field, 'expanded manual fallback remains available')
    assert.equal(h.all('select')[0].value, 'atom')
    assert.equal(h.focused, field)
    assert.equal(prevented + stopped, 0, 'composition Escape retains its native behavior')
    assert.equal(h.calls.save.length + h.calls.copies.length + h.calls.urls.length + h.calls.downloads.length, 0)

    panel.props.onKeydown({ ...event, isComposing: false, keyCode: 27 })
    await vue.nextTick()
    assert.equal(h.calls.close, 1, 'ordinary Escape still dismisses the panel')
    assert.equal(h.all('section').length, 0)
    assert.equal(prevented, 1)
    assert.equal(stopped, 1)
  }
})

test('manual fallback fields describe their own copy failure and clear that relationship after recovery', async t => {
  panelClipboardBusy = false
  const options = { open: true }
  const h = mount(t, options)
  const descriptions = field => (field.props['aria-describedby'] ?? '').split(/\s+/).filter(Boolean).map(id => {
    const paragraph = h.all('p').find(node => node.props.id === id)
    assert.ok(paragraph, `description ${id} must resolve to a rendered paragraph`)
    return h.text(paragraph)
  }).join('\n')
  const [address] = h.all('input')
  assert.equal(descriptions(address), '', 'no recovery instruction before a failure')
  assert.equal(h.calls.opml.length, 0, 'address fallback keeps OPML lazy')
  options.clipboard = { promise: Promise.reject(new Error('address denied')) }
  await h.fire(h.button('复制订阅地址'))
  await h.fire(address, 'onFocus')
  assert.match(descriptions(address), /自动复制未成功.*只读地址.*手动复制/)
  assert.equal(h.focused, address)

  await h.fire(h.button('查看 / 手动保存 OPML 文本'))
  const [opml] = h.all('textarea')
  assert.match(descriptions(opml), /UTF-8.*\.opml/)
  assert.doesNotMatch(descriptions(opml), /未成功/, 'an address failure is not an OPML failure')
  options.clipboard = { promise: Promise.reject(new Error('OPML denied')) }
  await h.fire(h.button('复制 OPML 文本'))
  await h.fire(opml, 'onFocus')
  assert.match(descriptions(opml), /UTF-8.*\.opml/)
  assert.match(descriptions(opml), /自动复制 OPML 未成功.*只读文本.*手动复制/)
  assert.doesNotMatch(descriptions(opml), /只读地址/)
  assert.match(descriptions(address), /自动复制未成功.*只读地址/)
  assert.equal(h.calls.copies.length, 2, 'focus does not start a clipboard retry')

  delete options.clipboard
  await h.fire(h.button('重试复制地址'))
  assert.equal(descriptions(address), '', 'address recovery removes its obsolete description')
  assert.match(descriptions(opml), /自动复制 OPML 未成功/, 'unrelated success preserves OPML guidance')
  await h.fire(h.button('收起 OPML 文本'))
  await h.fire(h.button('查看 / 手动保存 OPML 文本'))
  const [reopened] = h.all('textarea')
  assert.match(descriptions(reopened), /自动复制 OPML 未成功.*只读文本/)
  assert.doesNotMatch(descriptions(reopened), /请展开/)
  await h.fire(h.button('重试复制 OPML 文本'))
  assert.match(descriptions(reopened), /UTF-8.*\.opml/)
  assert.doesNotMatch(descriptions(reopened), /未成功/, 'successful OPML retry keeps only the save instructions')

  options.clipboard = { promise: Promise.reject(new Error('address denied again')) }
  await h.fire(h.button('复制订阅地址'))
  assert.match(descriptions(address), /自动复制未成功/)
  await h.choose('atom')
  assert.equal(descriptions(address), '', 'changing format clears feedback about the previous address')
  assert.doesNotMatch(descriptions(reopened), /未成功/)
  assert.match(reopened.value, /atom\.xml/)
  assert.equal(h.calls.copies.length, 5)
  assert.equal(h.calls.save.length + h.calls.urls.length + h.calls.downloads.length, 0)
})

for (const format of ['rss', 'atom']) {
  test(`manual ${format} fallbacks describe export recovery alongside independent clipboard failures`, async t => {
    panelClipboardBusy = false
    const options = { open: true, blobThrows: true }
    const h = mount(t, options)
    if (format === 'atom') await h.choose(format)
    const descriptions = field => (field.props['aria-describedby'] ?? '').split(/\s+/).filter(Boolean).map(id => {
      const paragraph = h.all('p').find(node => node.props.id === id)
      assert.ok(paragraph, `description ${id} resolves to a mounted paragraph`)
      return h.text(paragraph)
    }).join('\n')
    const [address] = h.all('input')
    await h.fire(h.button('导出所选订阅 OPML'))
    assert.match(descriptions(address), /无法导出 OPML.*手动复制地址.*展开 OPML 文本/)
    assert.equal(h.calls.opml.length, 1, 'describing the address does not expand or generate a preview')
    await h.fire(h.button('查看 / 手动保存 OPML 文本'))
    const [opml] = h.all('textarea')
    assert.match(descriptions(opml), /UTF-8.*\.opml/)
    assert.match(descriptions(opml), /无法导出 OPML.*只读 OPML 文本.*手动保存后导入/)
    assert.match(descriptions(address), /无法导出 OPML/)
    options.clipboard = { promise: Promise.reject(new Error('denied')) }
    await h.fire(h.button('复制订阅地址'))
    await h.fire(h.button('复制 OPML 文本'))
    assert.match(descriptions(address), /自动复制未成功.*只读地址/)
    assert.match(descriptions(address), /无法导出 OPML/)
    assert.match(descriptions(opml), /自动复制 OPML 未成功/)
    assert.match(descriptions(opml), /无法导出 OPML/)

    options.blobThrows = false
    await h.fire(h.button('重试导出 OPML'))
    assert.doesNotMatch(descriptions(address), /无法导出 OPML/)
    assert.doesNotMatch(descriptions(opml), /无法导出 OPML/)
    assert.match(descriptions(address), /自动复制未成功/, 'export success preserves independent address recovery')
    assert.match(descriptions(opml), /自动复制 OPML 未成功/, 'export success preserves independent OPML recovery')
    assert.match(descriptions(opml), /UTF-8.*\.opml/)
    assert.equal(h.focused, null, 'descriptions never move focus')
    assert.equal(h.calls.save.length, 0)
    assert.equal(h.calls.copies.length, 2)
    assert.equal(h.calls.downloads.length, 1)
  })
}

test('keyboard retries preserve focus on a mounted manual fallback when the retry control disappears', async t => {
  panelClipboardBusy = false
  for (const operation of ['address', 'opml', 'export']) {
    const options = { open: true, blobThrows: true }
    if (operation !== 'export') options.clipboard = { promise: Promise.reject(new Error('denied')) }
    const h = mount(t, options)
    if (operation === 'opml') await h.fire(h.button('查看 / 手动保存 OPML 文本'))
    const action = operation === 'address' ? '复制订阅地址' : operation === 'opml' ? '复制 OPML 文本' : '导出所选订阅 OPML'
    const retryLabel = operation === 'address' ? '重试复制地址' : operation === 'opml' ? '重试复制 OPML 文本' : '重试导出 OPML'
    await h.fire(h.button(action))
    const retry = h.button(retryLabel)
    retry.focus()
    delete options.clipboard
    options.blobThrows = false
    await h.invoke(retry)
    await h.settle()
    assert.equal(h.all('button').includes(retry), false, 'successful retry removes its conditional control')
    const fallback = operation === 'opml' ? h.all('textarea')[0] : h.all('input')[0]
    assert.equal(h.focused, fallback, `${operation} retry must not leave focus on a removed button`)
    assert.ok(fallback.parent, 'focused fallback remains mounted')
    assert.equal(h.calls.save.length, 0)
  }
})

for (const operation of ['address', 'opml', 'export']) {
  test(`primary ${operation} action rescues a focused retry removed by pointer activation without moving other focus`, async t => {
    panelClipboardBusy = false
    const options = { open: true, blobThrows: operation === 'export' }
    if (operation !== 'export') options.clipboard = { promise: Promise.reject(new Error('denied')) }
    const h = mount(t, options)
    if (operation === 'opml') await h.fire(h.button('查看 / 手动保存 OPML 文本'))
    const action = operation === 'address' ? '复制订阅地址' : operation === 'opml' ? '复制 OPML 文本' : '导出所选订阅 OPML'
    const retryLabel = operation === 'address' ? '重试复制地址' : operation === 'opml' ? '重试复制 OPML 文本' : '重试导出 OPML'
    await h.fire(h.button(action))
    const retry = h.button(retryLabel)
    retry.focus()
    delete options.clipboard
    options.blobThrows = false
    const fallback = operation === 'opml' ? h.all('textarea')[0] : h.all('input')[0]
    // Safari-style pointer activation does not move focus onto the primary button.
    const completion = h.invoke(h.button(action))
    assert.ok(h.focused === fallback, 'rescue focus before clearing the failure removes its owner')
    await completion
    await h.settle()
    assert.equal(h.all('button').includes(retry), false)
    assert.equal(h.focused, fallback)
    assert.ok(fallback.parent, 'focus stays on a mounted manual fallback')
    assert.equal(h.calls.save.length, 0)
    assert.equal(h.calls.copies.length, operation === 'export' ? 0 : 2)
    assert.equal(h.calls.downloads.length, operation === 'export' ? 1 : 0)

    // A primary pointer action must remain neutral when another field owns focus.
    if (operation !== 'opml') await h.fire(h.button('查看 / 手动保存 OPML 文本'))
    const otherField = operation === 'opml' ? h.all('input')[0] : h.all('textarea')[0]
    otherField.focus()
    await h.fire(h.button(action))
    assert.equal(h.focused, otherField)
  })
}

for (const operation of ['address', 'opml', 'export']) {
  test(`format changes rescue a focused ${operation} retry before removing it`, async t => {
    panelClipboardBusy = false
    for (const format of ['rss', 'atom']) {
      const options = { open: true, blobThrows: operation === 'export' }
      if (operation !== 'export') options.clipboard = { promise: Promise.reject(new Error('denied')) }
      const h = mount(t, options)
      if (format === 'atom') await h.choose(format)
      if (operation === 'opml') await h.fire(h.button('查看 / 手动保存 OPML 文本'))
      const action = operation === 'address' ? '复制订阅地址' : operation === 'opml' ? '复制 OPML 文本' : '导出所选订阅 OPML'
      const retryLabel = operation === 'address' ? '重试复制地址' : operation === 'opml' ? '重试复制 OPML 文本' : '重试导出 OPML'
      await h.fire(h.button(action))
      const retry = h.button(retryLabel)
      retry.focus()
      const [select] = h.all('select')
      const nextFormat = format === 'rss' ? 'atom' : 'rss'
      select.value = nextFormat
      const before = { copies: h.calls.copies.length, opml: h.calls.opml.length }
      // Pointer changes need not focus the native select (for example on Safari).
      h.invoke(select, 'onChange')
      assert.ok(h.focused === select, 'rescue focus synchronously before clearing the retry owner')
      await h.settle()
      assert.equal(h.all('button').includes(retry), false)
      assert.equal(h.button(retryLabel), undefined)
      assert.equal(h.focused, select)
      assert.ok(select.parent, 'format control remains mounted')
      assert.equal(h.all('input')[0].value, `https://preview.example/${nextFormat === 'rss' ? 'feed' : 'atom'}.xml`)
      assert.doesNotMatch(h.status(), /未成功|无法导出 OPML/)
      assert.equal(h.calls.copies.length, before.copies, 'format changes never retry clipboard writes')
      assert.equal(h.calls.opml.length, before.opml + (operation === 'opml' ? 1 : 0), 'only an already expanded preview regenerates')
      assert.equal(h.calls.save.length + h.calls.urls.length + h.calls.downloads.length, 0)

      // Clearing a retry must not steal focus when a persistent field owns it.
      await h.fire(h.button(action))
      assert.ok(h.button(retryLabel))
      const [address] = h.all('input')
      address.focus()
      await h.choose(format)
      assert.equal(h.button(retryLabel), undefined)
      assert.equal(h.focused, address)
      assert.equal(h.all('select')[0].value, format)
    }
  })
}

test('retry focus moves before a pending clipboard write and late completion does not steal it back', async t => {
  panelClipboardBusy = false
  const options = { open: true, clipboard: { promise: Promise.reject(new Error('denied')) } }
  const h = mount(t, options)
  await h.fire(h.button('复制订阅地址'))
  await h.fire(h.button('查看 / 手动保存 OPML 文本'))
  const retry = h.button('重试复制地址')
  retry.focus()
  const pending = deferred()
  options.clipboard = pending
  try {
    h.invoke(retry)
    assert.equal(h.focused, h.all('input')[0], 'focus moves synchronously before v-if removal')
    await h.settle()
    assert.equal(h.all('button').includes(retry), false)
    const [preview] = h.all('textarea')
    await h.fire(preview, 'onFocus')
    pending.resolve()
    await h.settle()
    assert.equal(h.focused, preview, 'clipboard completion respects the user’s newer focus')
  } finally {
    pending.resolve()
    await h.settle()
  }
})

test('pointer retries do not move focus away from a manual fallback', async t => {
  panelClipboardBusy = false
  const options = { open: true, clipboard: { promise: Promise.reject(new Error('denied')) } }
  const h = mount(t, options)
  await h.fire(h.button('复制订阅地址'))
  await h.fire(h.button('查看 / 手动保存 OPML 文本'))
  const [preview] = h.all('textarea')
  await h.fire(preview, 'onFocus')
  delete options.clipboard
  await h.fire(h.button('重试复制地址'))
  assert.equal(h.focused, preview, 'a retry that does not own focus must not move it')
  assert.match(h.status(), /地址已复制/)
})

test('subscription remains behind the existing dynamic boundary with no new network or cold-path imports', () => {
  const feeds = readFileSync(new URL('../src/components/BlogFeedLinks.vue', import.meta.url), 'utf8')
  assert.match(feeds, /await import\('@\/components\/BlogSubscriptionPanel\.vue'\)/)
  assert.doesNotMatch(feeds, /import\s+[^\n]+from\s+['"][^'"]*(?:BlogSubscriptionPanel|blog-subscription)/)
  assert.doesNotMatch(source, /\b(?:fetch|XMLHttpRequest|WebSocket|sendBeacon)\s*\(|https?:\/\//)
  const descriptor = parse(source).descriptor
  assert.deepEqual(compileTemplate({ source: descriptor.template.content, filename: 'BlogSubscriptionPanel.vue', id: 'subscription-preview' }).errors, [])
  assert.deepEqual(compileStyle({ source: descriptor.styles[0].content, filename: 'BlogSubscriptionPanel.vue', id: 'subscription-preview', scoped: true }).errors, [])
})

test('subscription styles are scoped, use blog tokens, preserve 44px controls and hide panel in print', () => {
  const style = parse(source).descriptor.styles[0]
  assert.equal(style.scoped, true)
  assert.match(style.content, /--blog-ink/)
  assert.match(style.content, /min-height: 44px/)
  assert.match(style.content, /:focus-visible[^}]*outline:/)
  assert.match(style.content, /@media print\s*\{\s*\.blog-subscription-panel\s*\{\s*display: none !important/)
})
