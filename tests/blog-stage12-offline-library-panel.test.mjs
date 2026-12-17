import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { compileScript, parse } from '@vue/compiler-sfc'
import { renderToString } from '@vue/server-renderer'
import ts from 'typescript'
import vm from 'node:vm'
import * as vue from 'vue'
import * as offline from '../src/lib/blog-offline-storage.ts'

const source = readFileSync(new URL('../src/components/BlogOfflineLibrary.vue', import.meta.url), 'utf8')
const parent = readFileSync(new URL('../src/components/BlogOfflinePackage.vue', import.meta.url), 'utf8')
const compiled = compileScript(parse(source).descriptor, { id: 'offline-library-test', inlineTemplate: true }).content
const code = ts.transpileModule(compiled, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

test('library is loaded only after explicit user activation and storage is not touched during import or SSR', async () => {
  assert.match(parent, /import\('@\/components\/BlogOfflineLibrary\.vue'\)/)
  assert.match(parent, /@click="openLibrary"/)
  assert.doesNotMatch(parent, /localStorage|sessionStorage|serviceWorker/)
  const module = { exports: {} }
  const forbidden = name => { throw new Error(`Unexpected side effect: ${name}`) }
  const globals = { module, exports: module.exports, require(id) {
    if (id === 'vue') return vue
    if (id === '@/lib/blog-offline-storage') return {
      BLOG_OFFLINE_STORAGE_COUNT: 10, BLOG_OFFLINE_STORAGE_LIMIT: 4_000_000, BLOG_OFFLINE_STORAGE_TTL: 30 * 86_400_000,
      BLOG_OFFLINE_EXPIRY_DAYS: offline.BLOG_OFFLINE_EXPIRY_DAYS,
      BLOG_OFFLINE_UNDO_TTL: offline.BLOG_OFFLINE_UNDO_TTL,
      planBlogOfflineRemoval() { throw new Error('SSR storage access') }, applyBlogOfflineRemoval() { throw new Error('SSR storage access') },
      cleanupExpiredBlogOfflineArticles() { throw new Error('SSR storage access') },
      forgetBlogOfflineCleanup() {}, undoBlogOfflineCleanup() { throw new Error('SSR storage access') },
      clearBlogOfflineArticles() { throw new Error('SSR storage access') }, listBlogOfflineArticles() { throw new Error('SSR storage access') },
      removeBlogOfflineArticle() { throw new Error('SSR storage access') }, retrieveBlogOfflineArticleWithInventory() { throw new Error('SSR storage access') },
      saveBlogOfflineArticle() { throw new Error('SSR storage access') },
    }
    throw new Error(`Unexpected eager import: ${id}`)
  } }
  for (const name of ['window', 'document', 'localStorage', 'sessionStorage', 'navigator', 'indexedDB']) {
    Object.defineProperty(globals, name, { get: () => forbidden(name) })
  }
  vm.runInNewContext(code, globals)
  const component = module.exports.default
  const html = await renderToString(vue.createSSRApp({ render: () => vue.h(component, {
    slug: 'sample', title: '示例文章', content: '# 正文', author: 'author', createdAt: 1_700_000_000_000,
  }) }))
  assert.match(html, /本机离线阅读库/)
  assert.match(html, /估算容量上限/)
  assert.match(html, /过期条目仍列出/)
  assert.doesNotMatch(html, /<iframe/)
})

function mountLibrary(initial = undefined, allowDownload = false, options = {}) {
  const origin = 'https://www.tangwz.cn', now = 1_700_000_000_000
  const values = options.values ?? new Map(initial === undefined ? [] : [[offline.BLOG_OFFLINE_STORAGE_KEY, initial]])
  const calls = [], storageCalls = [], listeners = new Map(), timers = new Map()
  let failWrite = false, clock = options.clock ?? now, stopped = false, timerId = 0
  const storage = {
    getItem(key) { storageCalls.push('getItem'); return values.get(key) ?? null },
    setItem(key, value) { storageCalls.push('setItem'); if (failWrite) throw new Error('private failure'); values.set(key, value) },
    removeItem(key) { storageCalls.push('removeItem'); return values.delete(key) },
  }
  const helpers = { ...offline }
  for (const name of ['cleanupExpiredBlogOfflineArticles', 'listBlogOfflineArticles', 'removeBlogOfflineArticle', 'retrieveBlogOfflineArticleWithInventory', 'saveBlogOfflineArticle', 'inspectBlogOfflineSave', 'planBlogOfflineRemoval', 'applyBlogOfflineRemoval', 'undoBlogOfflineCleanup']) {
    helpers[name] = (...args) => { calls.push(name); return offline[name](...args, clock) }
  }
  helpers.previewBlogOfflineCleanupRule = (...args) => { calls.push('previewBlogOfflineCleanupRule'); return offline.previewBlogOfflineCleanupRule(...args, clock) }
  helpers.confirmBlogOfflineCleanupRulePreview = (...args) => { calls.push('confirmBlogOfflineCleanupRulePreview'); return offline.confirmBlogOfflineCleanupRulePreview(...args, clock) }
  helpers.forgetBlogOfflineCleanup = (...args) => { calls.push('forgetBlogOfflineCleanup'); return offline.forgetBlogOfflineCleanup(...args) }
  const downloads = [], revoked = [], blobs = []
  const document = { activeElement: null, hidden: options.hidden ?? false,
    addEventListener: (type, fn) => listeners.set(type, fn), removeEventListener: type => listeners.delete(type),
    body: { appendChild() {} }, createElement(type) {
    if (!allowDownload) throw new Error('cleanup must not download')
    assert.equal(type, 'a')
    return { click() { downloads.push({ href: this.href, name: this.download, blob: blobs.at(-1) }) }, remove() {} }
  } }
  const module = { exports: {} }
  vm.runInNewContext(code, { module, exports: module.exports,
    require: name => { if (name === 'vue') return vue; if (name === '@/lib/blog-offline-storage') return helpers; throw new Error(name) },
    window: { localStorage: storage, location: { origin },
      addEventListener: (type, fn) => listeners.set(type, fn), removeEventListener: type => listeners.delete(type) },
    URL: allowDownload ? { createObjectURL(blob) { blobs.push(blob); return `blob:${blobs.length}` }, revokeObjectURL(url) { revoked.push(url) } }
      : { revokeObjectURL() { throw new Error('no download URL should exist') } },
    document, Blob, crypto, Date: class extends Date { static now() { return clock } },
    setTimeout(fn, ms) {
      if (!allowDownload && !options.timers) throw new Error('cleanup must not schedule work')
      timers.set(++timerId, { fn, ms })
      return timerId
    }, clearTimeout(id) { timers.delete(id) },
  })
  let article = { slug: 'current', title: '当前文章', content: '# 当前', author: 'author', createdAt: now }
  const make = (type, text = '') => vue.markRaw({ type, text, props: {}, children: [], parent: null, focused: 0,
    focus() { this.focused++; document.activeElement = this },
    contains(node) { for (let item = node; item; item = item.parent) if (item === this) return true; return false },
  })
  const renderer = vue.createRenderer({
    createElement: type => make(type), createText: text => make('#text', text), createComment: text => make('#comment', text),
    setText(node, text) { node.text = text }, setElementText(node, text) { node.text = text; node.children = [] },
    parentNode: node => node.parent, nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    createElementNS(_namespace, type) { return make(type) },
    patchProp(node, key, _old, value) { node.props[key] = value },
    insert(node, parent, anchor = null) {
      if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, node); node.parent = parent
    },
    remove(node) { node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = null },
  })
  const root = make('root')
  const app = renderer.createApp({ render: () => vue.h(module.exports.default, article) })
  app.mount(root)
  const all = node => [node, ...node.children.flatMap(all)]
  const text = node => node.type === '#comment' ? '' : node.type === '#text' ? node.text : node.text + node.children.map(text).join('')
  const button = label => all(root).find(node => node.type === 'button' && text(node).trim() === label)
  const details = summary => all(root).find(node => node.type === 'summary' && text(node).startsWith(summary))?.parent
  const setInput = (label, value) => {
    const node = all(root).find(node => node.type === 'input' && node.props.placeholder === '例如：周末检查')
    assert.ok(node, `Missing ${label} input`)
    node.props.onInput?.({ target: { value } })
  }
  return { origin, now, storage, calls, storageCalls, listeners, downloads, revoked, text: () => text(root), button, details, setInput,
    values, timers,
    async changeArticle(slug) { article = { ...article, slug }; app._instance.update(); await vue.nextTick() },
    openDetails(summary) { const node = details(summary); assert.ok(node, `Missing details: ${summary}`); node.open = true; node.props.onToggle({ currentTarget: node }) },
    async closeDetails(summary) { const node = details(summary); assert.ok(node, `Missing details: ${summary}`); node.open = false; node.props.onToggle({ currentTarget: node }); await vue.nextTick() },
    async tick(time) {
      clock = time
      const poll = [...timers].find(([, timer]) => timer.ms === 60_000)
      assert.ok(poll, 'the schedule poll timer is active')
      const [id, { fn }] = poll
      timers.delete(id)
      fn()
      await vue.nextTick()
    },
    async visibility(hidden) {
      document.hidden = hidden
      listeners.get('visibilitychange')()
      await vue.nextTick()
    },
    async loadFile(data, options = {}) {
      const raw = typeof data === 'string' ? data : JSON.stringify(data)
      const target = { value: 'chosen', files: [{ name: 'snapshots.json', size: Buffer.byteLength(raw), text: async () => raw, ...options }] }
      await all(root).find(node => node.type === 'input' && node.props.type === 'file').props.onChange({ target })
      await vue.nextTick()
      assert.equal(target.value, '', 'same file can be chosen again')
    },
    click(label) { const node = button(label); assert.ok(node, `Missing button: ${label}`); return node.props.onClick({ currentTarget: node }) },
    nodes: type => all(root).filter(node => node.type === type),
    set clock(value) { clock = value }, set failWrite(value) { failWrite = value },
    stop() { if (!stopped) { app.unmount(); stopped = true } },
  }
}
const fixtureArticle = (slug, now) => ({ slug, title: `副本 ${slug}`, content_md: `# 正文 ${slug}`, author: 'Tangwz', created_at: now })

test('a copy expiring after refresh updates its status without writing or opening stale HTML', async () => {
  const h = mountLibrary()
  try {
    h.click('保存当前文章到本机'); await vue.nextTick()
    assert.equal(h.button('阅读副本').props.disabled, false)
    h.clock = h.now + offline.BLOG_OFFLINE_STORAGE_TTL
    h.storageCalls.length = 0
    await h.click('阅读副本'); await vue.nextTick()
    assert.match(h.text(), /该副本已过期/)
    assert.match(h.text(), /当前文章已有本机副本（已过期）/)
    assert.equal(h.button('阅读副本').props.disabled, true)
    assert.equal(h.button('下载副本 HTML').props.disabled, true)
    assert.equal(h.nodes('iframe').length, 0)
    assert.deepEqual(h.storageCalls, ['getItem'])
    await h.click('清理过期副本')
    assert.deepEqual(h.storageCalls, ['getItem', 'getItem'])
    await h.click('确认清理过期副本')
    assert.match(h.text(), /已清理 1 篇/)
  } finally { h.stop() }
})

test('a stale download action refreshes a missing copy instead of leaving actionable phantom entries', async () => {
  const h = mountLibrary()
  try {
    h.click('保存当前文章到本机'); await vue.nextTick()
    offline.clearBlogOfflineArticles(h.storage)
    h.storageCalls.length = 0
    h.click('下载副本 HTML'); await vue.nextTick()
    assert.match(h.text(), /该副本已被移除/)
    assert.match(h.text(), /本机阅读库为空/)
    assert.match(h.text(), /有效期内 0 篇 · 已过期 0 篇/)
    assert.equal(h.button('阅读副本'), undefined)
    assert.deepEqual(h.storageCalls, ['getItem'])
  } finally { h.stop() }
})

test('reader labels and HTML use the same freshly read snapshot after an external update', async () => {
  const h = mountLibrary()
  try {
    offline.saveBlogOfflineArticle(h.storage, h.origin, fixtureArticle('saved', h.now), h.now)
    h.click('刷新本机列表'); await vue.nextTick()
    assert.match(h.text(), /副本 saved/)
    const title = '新版 <标题> & 正文'
    offline.saveBlogOfflineArticle(h.storage, h.origin, {
      ...fixtureArticle('saved', h.now), title, content_md: '更新后的正文',
    }, h.now)
    const reads = h.storageCalls.filter(call => call === 'getItem').length
    await h.click('阅读副本'); await vue.nextTick()
    const frame = h.nodes('iframe')[0]
    assert.equal(frame.props.title, `本机文章副本：${title}`)
    assert.ok(h.nodes('section').some(node => node.props['aria-label'] === `正在阅读本机副本：${title}`))
    assert.match(frame.props.srcdoc, /新版 &lt;标题&gt; &amp; 正文/)
    assert.match(frame.props.srcdoc, /更新后的正文/)
    assert.equal(h.storageCalls.filter(call => call === 'getItem').length - reads, 1,
      'the accessible title and HTML must share one validated storage read')
    assert.equal(frame.props.sandbox, '')

    const trigger = h.button('阅读副本')
    trigger.connected = true
    trigger.isConnected = true
    await h.click('关闭副本阅读'); await vue.nextTick()
    assert.equal(trigger.focused, 1, 'the same mounted trigger receives focus when the reader closes explicitly')
    offline.removeBlogOfflineArticle(h.storage, h.origin, 'saved', h.now)
    offline.saveBlogOfflineArticle(h.storage, h.origin, { ...fixtureArticle('saved', h.now), title: '外部更新' }, h.now)
    h.storageCalls.length = 0
    const focusListener = h.listeners.get('focus')
    focusListener()
    await vue.nextTick()
    assert.equal(h.nodes('iframe').length, 0, 'a refresh while the reader is closed must not reopen it')
    assert.equal(trigger.focused, 1)
    await h.click('阅读副本'); await vue.nextTick()
    assert.equal(h.nodes('iframe').length, 1)
    assert.equal(h.nodes('iframe')[0].props.title, '本机文章副本：外部更新')
    await h.click('关闭副本阅读'); await vue.nextTick()
    assert.equal(trigger.focused, 2, 'the refreshed reader must still return focus to its connected opener')
  } finally { h.stop() }
})

test('queued cancellation cannot restore toggle focus after a newer clear confirmation opens', async () => {
  const h = mountLibrary()
  try {
    h.click('清空本机阅读库'); await vue.nextTick()
    const toggle = h.button('清空本机阅读库')
    h.storageCalls.length = 0
    const pending = h.click('取消清空')
    h.click('清空本机阅读库')
    await pending; await vue.nextTick()
    assert.ok(h.button('确认清空全部副本'))
    assert.equal(toggle.focused, 0, 'the superseded cancellation must not focus outside the new confirmation')
    assert.deepEqual(h.storageCalls, [])
    await h.click('取消清空')
    assert.equal(toggle.focused, 1, 'the active cancellation still restores focus')
  } finally { h.stop() }
})

test('queued clear cancellation cannot steal focus from a newer reader opening', async () => {
  const h = mountLibrary()
  try {
    h.click('保存当前文章到本机'); await vue.nextTick()
    h.click('清空本机阅读库'); await vue.nextTick()
    const clearToggle = h.button('清空本机阅读库')
    const pendingCancel = h.click('取消清空')
    const pendingOpen = h.click('阅读副本')
    await Promise.all([pendingCancel, pendingOpen]); await vue.nextTick()
    assert.equal(h.nodes('iframe').length, 1)
    assert.equal(clearToggle.focused, 0)
    assert.equal(h.button('关闭副本阅读').focused, 1)
    assert.equal(h.button('确认清空全部副本'), undefined)
  } finally { h.stop() }
})

test('queued reader focus cannot escape a newer clear confirmation', async () => {
  for (const action of ['open', 'close', 'storage']) {
    const h = mountLibrary()
    try {
      h.click('保存当前文章到本机'); await vue.nextTick()
      if (action !== 'open') await h.click('阅读副本')
      const trigger = h.button('阅读副本')
      trigger.isConnected = true
      const refresh = h.button('刷新本机列表')
      const close = h.button('关闭副本阅读')
      const baseline = close?.focused ?? 0
      const pending = action === 'open' ? h.click('阅读副本') : action === 'close' ? h.click('关闭副本阅读')
        : h.listeners.get('storage')({ storageArea: h.storage, key: offline.BLOG_OFFLINE_STORAGE_KEY })
      h.click('清空本机阅读库')
      await pending; await vue.nextTick()
      assert.ok(h.button('确认清空全部副本'), action)
      assert.equal(trigger.focused, 0, `${action} must not focus outside confirmation`)
      assert.equal(refresh.focused, 0, action)
      assert.equal(h.button('关闭副本阅读')?.focused ?? baseline, baseline, action)
    } finally { h.stop() }
  }
})

test('queued inventory mutations cannot move focus outside a newer clear confirmation', async () => {
  for (const action of ['清理过期副本', '移除副本', '确认清空全部副本']) {
    const h = mountLibrary()
    try {
      h.click('保存当前文章到本机'); await vue.nextTick()
      if (action === '确认清空全部副本') { h.click('清空本机阅读库'); await vue.nextTick() }
      const refresh = h.button('刷新本机列表')
      const pending = h.click(action)
      h.click('清空本机阅读库')
      await pending; await vue.nextTick()
      assert.ok(h.button('确认清空全部副本'), action)
      assert.equal(refresh.focused, 0, `${action} must respect the newer confirmation`)
      await h.click('取消清空')
      await h.click('清理过期副本')
      assert.equal(refresh.focused, 1, 'an unsuperseded mutation still restores focus')
    } finally { h.stop() }
  }
})

test('queued inventory mutations cannot steal focus from a newly opened reader', async () => {
  for (const action of ['清理过期副本', '移除副本', '确认清空全部副本']) {
    const h = mountLibrary()
    try {
      h.click('保存当前文章到本机'); await vue.nextTick()
      if (action === '确认清空全部副本') { h.click('清空本机阅读库'); await vue.nextTick() }
      const refresh = h.button('刷新本机列表')
      const pending = h.click(action)
      // A newer reading intent can arrive before the queued DOM/focus work.
      offline.saveBlogOfflineArticle(h.storage, h.origin, fixtureArticle('current', h.now), h.now)
      const reopening = h.click('阅读副本')
      await Promise.all([pending, reopening]); await vue.nextTick()
      assert.equal(h.nodes('iframe').length, 1, action)
      assert.equal(refresh.focused, 0, `${action} must not move focus outside the new reader`)
      assert.equal(h.button('关闭副本阅读').focused, 1, action)
    } finally { h.stop() }
  }
})

test('a queued close cannot discard a newly opened reader focus-return trigger', async () => {
  const h = mountLibrary()
  try {
    h.click('保存当前文章到本机'); await vue.nextTick()
    await h.click('阅读副本')
    const trigger = h.button('阅读副本')
    trigger.isConnected = true
    const pendingClose = h.click('关闭副本阅读')
    const pendingOpen = h.click('阅读副本')
    await Promise.all([pendingClose, pendingOpen]); await vue.nextTick()
    assert.equal(h.nodes('iframe').length, 1)
    assert.equal(trigger.focused, 0, 'old close must not move focus outside the new reader')
    await h.click('关闭副本阅读')
    assert.equal(trigger.focused, 1, 'new reader retains its own return trigger')
  } finally { h.stop() }
})

test('an external storage close cannot steal focus or clear the trigger of a newly opened reader', async () => {
  const h = mountLibrary()
  try {
    h.click('保存当前文章到本机'); await vue.nextTick()
    await h.click('阅读副本')
    const trigger = h.button('阅读副本')
    trigger.isConnected = true
    const pending = h.listeners.get('storage')({ storageArea: h.storage, key: offline.BLOG_OFFLINE_STORAGE_KEY })
    const reopening = h.click('阅读副本')
    await Promise.all([pending, reopening]); await vue.nextTick()
    assert.equal(h.nodes('iframe').length, 1)
    assert.equal(trigger.focused, 0)
    await h.click('关闭副本阅读')
    assert.equal(trigger.focused, 1)
  } finally { h.stop() }
})

test('inventory refresh rescues focus only when it removes a focused clear-confirmation control', async () => {
  for (const inside of [true, false]) {
    const h = mountLibrary()
    try {
      h.click('清空本机阅读库'); await vue.nextTick()
      const refresh = h.button('刷新本机列表')
      const toggle = h.button('清空本机阅读库')
      const focused = inside ? h.button('确认清空全部副本') : toggle
      focused.focus()
      await h.listeners.get('focus')(); await vue.nextTick()
      assert.equal(h.button('确认清空全部副本'), undefined)
      assert.equal(refresh.focused, inside ? 1 : 0, 'removed confirmation focus needs a stable fallback; outside focus must not be stolen')
      assert.equal(h.storageCalls.includes('removeItem'), false)
    } finally { h.stop() }
  }
})

test('returning to the tab closes an expired reader without discarding its stored snapshot', async () => {
  const h = mountLibrary()
  try {
    h.click('保存当前文章到本机'); await vue.nextTick()
    await h.click('阅读副本')
    const stored = h.storage.getItem(offline.BLOG_OFFLINE_STORAGE_KEY)
    h.clock = h.now + offline.BLOG_OFFLINE_STORAGE_TTL
    h.storageCalls.length = 0
    await h.listeners.get('focus')(); await vue.nextTick()
    assert.equal(h.nodes('iframe').length, 0, 'a successful refresh must not leave the now-expired snapshot open')
    assert.equal(h.button('阅读副本').props.disabled, true)
    assert.equal(h.button('刷新本机列表').focused, 1, 'focus inside the removed reader returns to the stable list control')
    assert.deepEqual(h.storageCalls, ['getItem'])
    assert.equal(h.storage.getItem(offline.BLOG_OFFLINE_STORAGE_KEY), stored, 'refresh never deletes expired data')
  } finally { h.stop() }
})

test('external storage changes do not steal focus after the user has left the reader', async () => {
  const h = mountLibrary()
  try {
    h.click('保存当前文章到本机'); await vue.nextTick()
    await h.click('阅读副本')
    const toggle = h.button('清空本机阅读库')
    toggle.focus()
    await h.listeners.get('storage')({ storageArea: h.storage, key: offline.BLOG_OFFLINE_STORAGE_KEY })
    await vue.nextTick()
    assert.equal(h.nodes('iframe').length, 0, 'external changes still discard stale content')
    assert.equal(h.button('刷新本机列表').focused, 0, 'an unrelated focused control must retain focus')
    assert.equal(toggle.focused, 1)
  } finally { h.stop() }
})

test('external storage updates close the reader and restore focus to its still-connected opener', async () => {
  const h = mountLibrary()
  try {
    h.click('保存当前文章到本机'); await vue.nextTick()
    await h.click('阅读副本'); await vue.nextTick()
    assert.equal(h.nodes('iframe').length, 1)
    await h.listeners.get('storage')({ storageArea: h.storage, key: offline.BLOG_OFFLINE_STORAGE_KEY })
    await vue.nextTick()
    assert.equal(h.nodes('iframe').length, 0)
    assert.equal(h.button('刷新本机列表').focused, 1, 'the removed trigger falls back to the stable refresh control')
  } finally { h.stop() }
})

test('removing from a stale list preserves a renewed copy and lets the reader review it first', async () => {
  const h = mountLibrary()
  try {
    h.click('保存当前文章到本机'); await vue.nextTick()
    h.clock = h.now + 1
    offline.saveBlogOfflineArticle(h.storage, h.origin, fixtureArticle('current', h.now), h.now + 1)
    h.storageCalls.length = 0
    await h.click('移除副本')
    assert.deepEqual(h.storageCalls, ['getItem'])
    assert.match(h.text(), /副本已更新/)
    assert.match(h.text(), /副本 current/)
    assert.ok(h.button('移除副本'))
    h.storageCalls.length = 0
    await h.click('移除副本')
    assert.deepEqual(h.storageCalls, ['getItem', 'setItem'])
    assert.match(h.text(), /已移除本机副本/)
    assert.equal(h.button('移除副本'), undefined)
  } finally { h.stop() }
})

test('a same-millisecond replacement with only a body change survives stale removal', async () => {
  const h = mountLibrary()
  try {
    h.click('保存当前文章到本机'); await vue.nextTick()
    offline.saveBlogOfflineArticle(h.storage, h.origin, {
      slug: 'current', title: '当前文章', author: 'author', created_at: h.now, content_md: '# 新正文',
    }, h.now)
    h.storageCalls.length = 0
    await h.click('移除副本')
    assert.deepEqual(h.storageCalls, ['getItem'])
    assert.match(h.text(), /副本已更新/)
    assert.match(offline.retrieveBlogOfflineArticle(h.storage, h.origin, 'current', h.now).html, /新正文/)
  } finally { h.stop() }
})

test('a copy removed in another tab stays absent without recreating the library key', async () => {
  const h = mountLibrary()
  try {
    h.click('保存当前文章到本机'); await vue.nextTick()
    offline.clearBlogOfflineArticles(h.storage)
    h.storageCalls.length = 0
    await h.click('移除副本')
    assert.deepEqual(h.storageCalls, ['getItem'])
    assert.match(h.text(), /已不存在/)
    assert.match(h.text(), /本机阅读库为空/)
  } finally { h.stop() }
})

test('explicit cleanup re-reads storage, removes expired copies only, updates inventory and restores focus', async () => {
  const h = mountLibrary()
  try {
    await vue.nextTick()
    assert.deepEqual(h.calls, ['listBlogOfflineArticles'], 'opening the library never writes or cleans up')
    offline.saveBlogOfflineArticle(h.storage, h.origin, fixtureArticle('expired', h.now), h.now)
    offline.saveBlogOfflineArticle(h.storage, h.origin, fixtureArticle('live', h.now), h.now + 1)
    h.clock = h.now + offline.BLOG_OFFLINE_STORAGE_TTL
    h.click('刷新本机列表'); await vue.nextTick()
    assert.match(h.text(), /已存 2 \/ 10 篇/)
    assert.match(h.text(), /已过期/)
    await h.click('阅读副本'); await vue.nextTick() // The first (newest) entry is still live.
    assert.equal(h.nodes('iframe').length, 1)
    assert.equal(h.nodes('iframe')[0].props.sandbox, '')
    await h.click('清理过期副本'); await vue.nextTick()
    assert.equal(h.nodes('iframe').length, 1, 'the preview leaves the reader intact')
    assert.match(h.text(), /已存 2 \/ 10 篇/)
    await h.click('确认清理过期副本')
    assert.match(h.text(), /已清理 1 篇过期副本/)
    assert.match(h.text(), /已存 1 \/ 10 篇/)
    assert.match(h.text(), /本面板清理报告.*副本 expired/)
    assert.equal(h.nodes('iframe').length, 0)
    assert.equal(h.button('刷新本机列表').focused, 1)
    assert.equal(h.calls.filter(name => name === 'saveBlogOfflineArticle').length, 0)
    assert.deepEqual(offline.listBlogOfflineArticles(h.storage, h.origin, h.now + offline.BLOG_OFFLINE_STORAGE_TTL).entries.map(entry => entry.slug), ['live'])
  } finally { h.stop() }
  assert.equal(h.listeners.size, 0)
})

test('cleanup uses renewed copies from storage and reports a truthful no-op without writing or extending expiry', async () => {
  const h = mountLibrary()
  try {
    offline.saveBlogOfflineArticle(h.storage, h.origin, fixtureArticle('renewed', h.now), h.now)
    h.clock = h.now + offline.BLOG_OFFLINE_STORAGE_TTL
    h.click('刷新本机列表'); await vue.nextTick()
    assert.match(h.text(), /已过期/)
    offline.saveBlogOfflineArticle(h.storage, h.origin, fixtureArticle('renewed', h.now), h.now + offline.BLOG_OFFLINE_STORAGE_TTL)
    const renewed = h.storage.getItem(offline.BLOG_OFFLINE_STORAGE_KEY)
    h.failWrite = true
    await h.click('清理过期副本'); await vue.nextTick()
    assert.match(h.text(), /没有需要清理的过期副本/)
    assert.equal(h.storage.getItem(offline.BLOG_OFFLINE_STORAGE_KEY), renewed)
    assert.equal(h.button('阅读副本').props.disabled, false)
  } finally { h.stop() }
})

test('failed cleanup preserves displayed and stored copies, reports bounded feedback and can retry; corrupt libraries cannot clean up', async () => {
  const h = mountLibrary()
  try {
    offline.saveBlogOfflineArticle(h.storage, h.origin, fixtureArticle('expired', h.now), h.now)
    h.clock = h.now + offline.BLOG_OFFLINE_STORAGE_TTL
    h.click('刷新本机列表'); await vue.nextTick()
    const before = h.storage.getItem(offline.BLOG_OFFLINE_STORAGE_KEY)
    h.failWrite = true
    await h.click('清理过期副本'); await vue.nextTick()
    await h.click('确认清理过期副本')
    assert.equal(h.storage.getItem(offline.BLOG_OFFLINE_STORAGE_KEY), before)
    assert.match(h.text(), /已存 1 \/ 10 篇/)
    assert.match(h.text(), /操作未完成/)
    assert.doesNotMatch(h.text(), /已清理|private failure/)
    assert.ok(h.button('确认清理过期副本'))
    h.failWrite = false
    await h.click('清理过期副本'); await vue.nextTick()
    await h.click('确认清理过期副本')
    assert.match(h.text(), /本机阅读库为空/)
    assert.match(h.text(), /已清理 1 篇/)
  } finally { h.stop() }
  const corrupt = mountLibrary('{')
  try {
    await vue.nextTick()
    assert.equal(corrupt.button('清理过期副本').props.disabled, true)
    assert.match(corrupt.text(), /格式损坏/)
    assert.equal(corrupt.storage.getItem(offline.BLOG_OFFLINE_STORAGE_KEY), '{')
  } finally { corrupt.stop() }
})

test('validity counts use the last refreshed inventory, including the exact expiry boundary, without writing', async () => {
  const h = mountLibrary()
  try {
    await vue.nextTick()
    assert.match(h.text(), /有效期内 0 篇 · 已过期 0 篇（以刷新列表时为准）/)
    offline.saveBlogOfflineArticle(h.storage, h.origin, fixtureArticle('expired', h.now), h.now)
    offline.saveBlogOfflineArticle(h.storage, h.origin, fixtureArticle('live', h.now), h.now + 1)
    const before = h.storage.getItem(offline.BLOG_OFFLINE_STORAGE_KEY)
    h.clock = h.now + offline.BLOG_OFFLINE_STORAGE_TTL - 1
    h.click('刷新本机列表'); await vue.nextTick()
    assert.match(h.text(), /有效期内 2 篇 · 已过期 0 篇（以刷新列表时为准）/)
    h.clock = h.now + offline.BLOG_OFFLINE_STORAGE_TTL
    await vue.nextTick()
    assert.match(h.text(), /有效期内 2 篇 · 已过期 0 篇/, 'counts do not imply a live expiry timer')
    h.click('刷新本机列表'); await vue.nextTick()
    assert.match(h.text(), /有效期内 1 篇 · 已过期 1 篇（以刷新列表时为准）/)
    assert.equal(h.button('清理过期副本').props.disabled, false)
    h.clock = h.now + offline.BLOG_OFFLINE_STORAGE_TTL + 1
    h.click('刷新本机列表'); await vue.nextTick()
    assert.match(h.text(), /有效期内 0 篇 · 已过期 2 篇/)
    assert.equal(h.storage.getItem(offline.BLOG_OFFLINE_STORAGE_KEY), before)
    assert.ok(h.calls.every(name => name === 'listBlogOfflineArticles'))
  } finally { h.stop() }
})

test('validity counts follow explicit save, cleanup, removal and clear without disabling stale cleanup', async () => {
  const h = mountLibrary()
  try {
    await vue.nextTick()
    assert.equal(h.button('清理过期副本').props.disabled, false, 'even an empty displayed list must allow a fresh cleanup read')
    offline.saveBlogOfflineArticle(h.storage, h.origin, fixtureArticle('expired', h.now), h.now)
    h.clock = h.now + offline.BLOG_OFFLINE_STORAGE_TTL
    await h.click('清理过期副本'); await vue.nextTick()
    await h.click('确认清理过期副本')
    assert.match(h.text(), /已清理 1 篇过期副本/)
    assert.match(h.text(), /有效期内 0 篇 · 已过期 0 篇/)
    h.click('保存当前文章到本机'); await vue.nextTick()
    assert.match(h.text(), /有效期内 1 篇 · 已过期 0 篇/)
    h.click('更新本机文章副本'); await vue.nextTick()
    assert.match(h.text(), /已存 1 \/ 10 篇/)
    assert.match(h.text(), /有效期内 1 篇 · 已过期 0 篇/)
    await h.click('移除副本'); await vue.nextTick()
    assert.match(h.text(), /有效期内 0 篇 · 已过期 0 篇/)
    h.click('保存当前文章到本机'); await vue.nextTick()
    h.click('清空本机阅读库'); await vue.nextTick()
    await h.click('确认清空全部副本'); await vue.nextTick()
    assert.match(h.text(), /有效期内 0 篇 · 已过期 0 篇/)
    assert.equal(h.storage.getItem(offline.BLOG_OFFLINE_STORAGE_KEY), null)
  } finally { h.stop() }
})

test('validity summary disappears on invalid storage rather than presenting zero or stale counts', async () => {
  const h = mountLibrary()
  try {
    h.click('保存当前文章到本机'); await vue.nextTick()
    assert.match(h.text(), /有效期内 1 篇 · 已过期 0 篇/)
    h.storage.setItem(offline.BLOG_OFFLINE_STORAGE_KEY, '{')
    h.click('刷新本机列表'); await vue.nextTick()
    assert.match(h.text(), /格式损坏/)
    assert.doesNotMatch(h.text(), /有效期内 \d+ 篇 · 已过期 \d+ 篇/)
    assert.equal(h.button('清理过期副本').props.disabled, true)
    assert.equal(h.storage.getItem(offline.BLOG_OFFLINE_STORAGE_KEY), '{')
  } finally { h.stop() }
})

test('refresh and local inventory actions invalidate pending clear before an old click can delete copies', async () => {
  const h = mountLibrary()
  try {
    await vue.nextTick()
    for (const action of ['保存当前文章到本机', '刷新本机列表', 'focus', '更新本机文章副本', '清理过期副本', '移除副本']) {
      h.click('清空本机阅读库'); await vue.nextTick()
      const staleClick = h.button('确认清空全部副本').props.onClick
      if (action === 'focus') h.listeners.get('focus')()
      else await h.click(action)
      await vue.nextTick()
      assert.equal(h.button('清空本机阅读库').props['aria-expanded'], false, action)
      h.storageCalls.length = 0
      await staleClick()
      assert.deepEqual(h.storageCalls, [], action)
      assert.equal(h.nodes('li').length, action === '移除副本' ? 0 : 1, action)
    }
  } finally { h.stop() }
})

test('opening a fresh copy or rejecting an expired download invalidates pending destructive confirmation', async () => {
  const h = mountLibrary()
  try {
    h.click('保存当前文章到本机'); await vue.nextTick()
    for (const action of ['阅读副本', '下载副本 HTML']) {
      h.click('清空本机阅读库'); await vue.nextTick()
      const staleClick = h.button('确认清空全部副本').props.onClick
      if (action === '下载副本 HTML') h.clock = h.now + offline.BLOG_OFFLINE_STORAGE_TTL
      await h.click(action); await vue.nextTick()
      assert.equal(h.button('清空本机阅读库').props['aria-expanded'], false, action)
      assert.equal(h.button('确认清空全部副本'), undefined, action)
      h.storageCalls.length = 0
      await staleClick()
      assert.deepEqual(h.storageCalls, [], 'an invalidated clear handler must not access storage')
      assert.ok(h.storage.getItem(offline.BLOG_OFFLINE_STORAGE_KEY), 'the copy remains stored')
    }
  } finally { h.stop() }
})

test('external storage changes dismiss stale clear confirmation before refreshing the library', async () => {
  const h = mountLibrary()
  try {
    h.click('保存当前文章到本机'); await vue.nextTick()
    h.click('清空本机阅读库'); await vue.nextTick()
    assert.ok(h.button('确认清空全部副本'))
    const storageListener = h.listeners.get('storage')
    assert.equal(typeof storageListener, 'function')
    storageListener({ storageArea: h.storage, key: offline.BLOG_OFFLINE_STORAGE_KEY })
    await vue.nextTick()
    assert.equal(h.button('确认清空全部副本'), undefined)
    assert.equal(h.button('清空本机阅读库').props['aria-expanded'], false)
    assert.match(h.text(), /已存 1 \/ 10 篇/)
  } finally { h.stop() }
})

test('clear disclosure references its confirmation only while that group is mounted', async () => {
  const h = mountLibrary()
  try {
    const toggle = h.button('清空本机阅读库')
    const assertCollapsed = () => {
      assert.equal(toggle.props['aria-expanded'], false)
      assert.equal(toggle.props['aria-controls'], undefined)
      assert.equal(h.nodes('div').some(node => node.props.role === 'group' && node.props['aria-label'] === '确认清空本机阅读库'), false)
    }
    assertCollapsed()
    h.click('清空本机阅读库'); await vue.nextTick()
    assert.equal(toggle.props['aria-expanded'], true)
    assert.equal(toggle.props['aria-controls'], h.nodes('div').find(node => node.props.role === 'group').props.id)
    await h.click('取消清空'); await vue.nextTick()
    assertCollapsed()
    h.click('清空本机阅读库'); await vue.nextTick()
    h.click('刷新本机列表'); await vue.nextTick()
    assertCollapsed()
    assert.equal(h.storageCalls.includes('removeItem'), false)
  } finally { h.stop() }
})

test('cancelling clear restores focus to its toggle without reading, writing or changing the snapshot', async () => {
  const h = mountLibrary()
  try {
    h.click('保存当前文章到本机'); await vue.nextTick()
    const before = h.storage.getItem(offline.BLOG_OFFLINE_STORAGE_KEY)
    const toggle = h.button('清空本机阅读库')
    h.storageCalls.length = 0
    h.click('清空本机阅读库'); await vue.nextTick()
    assert.equal(toggle.props['aria-expanded'], true)
    const group = h.nodes('div').find(node => node.props.role === 'group')
    assert.equal(group.props.id, toggle.props['aria-controls'])
    const cancel = h.button('取消清空')
    cancel.focus()
    await h.click('取消清空'); await vue.nextTick()
    assert.equal(h.button('取消清空'), undefined)
    assert.equal(toggle.props['aria-expanded'], false)
    assert.equal(toggle.focused, 1, 'focus returns to the persistent disclosure control')
    assert.equal(h.button('刷新本机列表').focused, 0)
    assert.deepEqual(h.storageCalls, [], 'opening and cancelling confirmation never accesses storage')
    assert.equal(h.storage.getItem(offline.BLOG_OFFLINE_STORAGE_KEY), before)
    assert.match(h.text(), /有效期内 1 篇 · 已过期 0 篇/)
    h.click('清空本机阅读库'); await vue.nextTick()
    assert.ok(h.button('确认清空全部副本'), 'confirmation can be reopened after cancellation')
  } finally { h.stop() }
})

test('Escape within clear confirmation cancels without storage access and restores focus without closing the reader', async () => {
  const h = mountLibrary()
  try {
    h.click('保存当前文章到本机'); await vue.nextTick()
    await h.click('阅读副本'); await vue.nextTick()
    h.click('清空本机阅读库'); await vue.nextTick()
    const toggle = h.button('清空本机阅读库')
    const group = h.nodes('div').find(node => node.props.role === 'group')
    const before = h.storage.getItem(offline.BLOG_OFFLINE_STORAGE_KEY)
    h.storageCalls.length = 0
    h.button('取消清空').focus()
    assert.equal(typeof group.props.onKeydown, 'function', 'confirmation must handle keyboard dismissal')
    let prevented = 0, stopped = 0
    const event = key => ({ key, preventDefault() { prevented++ }, stopPropagation() { stopped++ } })
    group.props.onKeydown(event('Enter')); await vue.nextTick()
    assert.ok(h.button('确认清空全部副本'), 'other keys do not dismiss confirmation')
    assert.equal(prevented, 0)
    assert.equal(stopped, 0)
    await group.props.onKeydown(event('Escape')); await vue.nextTick()
    assert.equal(h.button('确认清空全部副本'), undefined)
    assert.equal(toggle.props['aria-expanded'], false)
    assert.equal(toggle.focused, 1)
    assert.equal(prevented, 1)
    assert.equal(stopped, 1, 'Escape is consumed instead of dismissing an enclosing panel')
    assert.equal(h.nodes('iframe').length, 1, 'cancelling a destructive action leaves reading intact')
    assert.deepEqual(h.storageCalls, [])
    assert.equal(h.storage.getItem(offline.BLOG_OFFLINE_STORAGE_KEY), before)
    h.click('清空本机阅读库'); await vue.nextTick()
    assert.ok(h.button('确认清空全部副本'), 'keyboard cancellation allows reopening')
  } finally { h.stop() }
})

test('IME Escape leaves offline confirmation and reader intact without consuming the event', async () => {
  const h = mountLibrary()
  try {
    h.click('保存当前文章到本机'); await vue.nextTick()
    await h.click('阅读副本'); await vue.nextTick()
    h.click('清空本机阅读库'); await vue.nextTick()
    const group = h.nodes('div').find(node => node.props.role === 'group')
    const reader = h.nodes('section').find(node => node.props.class === 'library-reader')
    h.storageCalls.length = 0
    let consumed = 0
    for (const target of [group, reader]) {
      for (const state of [{ isComposing: true }, { keyCode: 229 }]) {
        target.props.onKeydown({ key: 'Escape', ...state, preventDefault() { consumed++ }, stopPropagation() { consumed++ } })
        await vue.nextTick()
        assert.ok(h.button('确认清空全部副本'))
        assert.equal(h.nodes('iframe').length, 1)
        assert.equal(consumed, 0)
      }
    }
    reader.props.onKeydown({ key: 'Enter', preventDefault() { consumed++ }, stopPropagation() { consumed++ } })
    await vue.nextTick()
    assert.equal(h.nodes('iframe').length, 1)
    assert.equal(consumed, 0)
    await reader.props.onKeydown({ key: 'Escape', preventDefault() { consumed++ }, stopPropagation() { consumed++ } })
    await vue.nextTick()
    assert.equal(h.nodes('iframe').length, 0)
    assert.ok(h.button('确认清空全部副本'))
    assert.equal(consumed, 2)
    assert.deepEqual(h.storageCalls, [])
  } finally { h.stop() }
})

test('cancelling clear does not focus a detached control when the panel unmounts before the next tick', async () => {
  const h = mountLibrary()
  try {
    h.click('清空本机阅读库'); await vue.nextTick()
    const toggle = h.button('清空本机阅读库')
    h.storageCalls.length = 0
    const pending = h.click('取消清空')
    h.stop()
    await pending; await vue.nextTick()
    assert.equal(toggle.focused, 0)
    assert.deepEqual(h.storageCalls, [])
    assert.equal(h.listeners.size, 0)
  } finally { h.stop() }
})

test('explicit local comparison checks loaded content and application capacity without writing or claiming server freshness', async () => {
  const h = mountLibrary()
  try {
    h.storageCalls.length = 0
    h.click('比较当前内容与保存容量'); await vue.nextTick()
    assert.deepEqual(h.storageCalls, ['getItem'])
    assert.match(h.text(), /尚无当前文章副本/)
    assert.match(h.text(), /预计 1 \/ 10 篇/)
    assert.match(h.text(), /不代表已核实线上最新版本/)
    h.click('保存当前文章到本机'); await vue.nextTick()
    assert.doesNotMatch(h.text(), /保存后预计/)
    h.click('比较当前内容与保存容量'); await vue.nextTick()
    assert.match(h.text(), /本机副本与当前页面内容一致/)
    offline.saveBlogOfflineArticle(h.storage, h.origin, { ...fixtureArticle('current', h.now), content_md: 'Different body' }, h.now)
    h.click('比较当前内容与保存容量'); await vue.nextTick()
    assert.match(h.text(), /本机副本与当前页面内容不同，可手动更新/)
    h.clock = h.now + offline.BLOG_OFFLINE_STORAGE_TTL - 86_400_000
    h.click('比较当前内容与保存容量'); await vue.nextTick()
    assert.match(h.text(), /三天内到期 1 篇/)
    h.listeners.get('focus')(); await vue.nextTick()
    assert.doesNotMatch(h.text(), /保存后预计/)
  } finally { h.stop() }
})

test('selected removal is preview-only until confirmation, preserves renewed copies and unselected entries', async () => {
  const h = mountLibrary()
  try {
    for (const slug of ['one', 'two', 'keep']) offline.saveBlogOfflineArticle(h.storage, h.origin, fixtureArticle(slug, h.now), h.now)
    h.click('刷新本机列表'); await vue.nextTick()
    const inputs = h.nodes('input')
    for (const label of ['副本 one', '副本 two']) {
      const input = inputs.find(node => node.props['aria-label'] === `选择清理副本：${label}`)
      input.props.onChange({ target: { checked: true } })
    }
    await vue.nextTick()
    const before = h.storage.getItem(offline.BLOG_OFFLINE_STORAGE_KEY)
    h.storageCalls.length = 0
    h.click('预览移除所选副本（2）'); await vue.nextTick()
    assert.deepEqual(h.storageCalls, ['getItem'])
    assert.equal(h.storage.getItem(offline.BLOG_OFFLINE_STORAGE_KEY), before)
    assert.match(h.text(), /仅移除以下 2 篇/)
    const stale = h.button('确认移除所选副本').props.onClick
    offline.saveBlogOfflineArticle(h.storage, h.origin, { ...fixtureArticle('two', h.now), content_md: '# renewed' }, h.now)
    h.storageCalls.length = 0
    h.click('确认移除所选副本'); await vue.nextTick()
    assert.deepEqual(h.storageCalls, ['getItem', 'getItem', 'setItem'])
    assert.match(h.text(), /已移除 1 篇；1 篇已变化或不存在/)
    assert.deepEqual(offline.listBlogOfflineArticles(h.storage, h.origin, h.now).entries.map(e => e.slug).sort(), ['keep', 'two'])
    h.storageCalls.length = 0
    stale(); await vue.nextTick()
    assert.deepEqual(h.storageCalls, [], 'consumed confirmation is bound to its original plan')
  } finally { h.stop() }
})

test('cancel, selection changes, refresh and unmount invalidate old selected-cleanup handlers without writes', async () => {
  for (const action of ['cancel', 'selection', 'refresh', 'unmount']) {
    const h = mountLibrary()
    try {
      h.click('保存当前文章到本机'); await vue.nextTick()
      const input = h.nodes('input').find(node => node.props['aria-label'] === '选择清理副本：当前文章')
      assert.ok(input)
      input.props.onChange({ target: { checked: true } }); await vue.nextTick()
      h.click('预览移除所选副本（1）'); await vue.nextTick()
      const stale = h.button('确认移除所选副本').props.onClick
      h.storageCalls.length = 0
      if (action === 'cancel') h.click('取消所选清理')
      if (action === 'selection') input.props.onChange({ target: { checked: false } })
      if (action === 'refresh') h.click('刷新本机列表')
      if (action === 'unmount') h.stop()
      await vue.nextTick()
      const baseline = [...h.storageCalls]
      stale(); await vue.nextTick()
      assert.deepEqual(h.storageCalls, baseline, action)
      assert.ok(!h.storageCalls.includes('setItem'), action)
    } finally { h.stop() }
  }
})

test('failed selected cleanup keeps preview and all copies for explicit retry', async () => {
  const h = mountLibrary()
  try {
    h.click('保存当前文章到本机'); await vue.nextTick()
    const input = h.nodes('input').find(node => node.props['aria-label'] === '选择清理副本：当前文章')
    assert.ok(input)
    input.props.onChange({ target: { checked: true } }); await vue.nextTick()
    h.click('预览移除所选副本（1）'); await vue.nextTick()
    const before = h.storage.getItem(offline.BLOG_OFFLINE_STORAGE_KEY)
    h.failWrite = true
    h.click('确认移除所选副本'); await vue.nextTick()
    assert.equal(h.storage.getItem(offline.BLOG_OFFLINE_STORAGE_KEY), before)
    assert.match(h.text(), /操作未完成/)
    assert.ok(h.button('确认移除所选副本'))
    h.failWrite = false
    h.click('确认移除所选副本'); await vue.nextTick()
    assert.match(h.text(), /已移除 1 篇/)
    assert.match(h.text(), /本机阅读库为空/)
  } finally { h.stop() }
})

test('Block70 validity filters bulk-select only visible copies while preserving off-filter cleanup selections', async () => {
  const h = mountLibrary()
  try {
    h.click('保存当前文章到本机'); await vue.nextTick()
    offline.saveBlogOfflineArticle(h.storage, h.origin, fixtureArticle('expired', h.now), h.now)
    offline.saveBlogOfflineArticle(h.storage, h.origin, fixtureArticle('live', h.now), h.now + 1)
    h.click('刷新本机列表'); await vue.nextTick()
    h.clock = h.now + offline.BLOG_OFFLINE_STORAGE_TTL
    h.click('刷新本机列表'); await vue.nextTick()
    h.click('过期副本')
    await vue.nextTick()
    assert.match(h.text(), /当前显示 2 \/ 3 篇/)
    h.click('选择当前显示副本'); await vue.nextTick()
    assert.match(h.text(), /预览移除所选副本（2）/)
    h.nodes('button').find(node => node.text === '有效副本').props.onClick(); await vue.nextTick()
    assert.match(h.text(), /当前显示 1 \/ 3 篇/)
    h.click('选择当前显示副本'); await vue.nextTick()
    assert.match(h.text(), /预览移除所选副本（3）/)
    h.nodes('button').find(node => node.text === '取消选择当前显示副本').props.onClick(); await vue.nextTick()
    assert.match(h.text(), /预览移除所选副本（2）/, 'bulk deselection removes only currently visible copies')
    h.click('清除全部清理选择'); await vue.nextTick()
    assert.match(h.text(), /预览移除所选副本（0）/)
    assert.equal(offline.listBlogOfflineArticles(h.storage, h.origin, h.now + offline.BLOG_OFFLINE_STORAGE_TTL).entries.length, 3)
  } finally { h.stop() }
})

const key = offline.BLOG_OFFLINE_STORAGE_KEY, ttl = offline.BLOG_OFFLINE_STORAGE_TTL
const transfer = (h, ...slugs) => ({
  format: 'tangwz-blog-offline-library', version: 1, origin: h.origin, exportedAt: h.now,
  entries: slugs.map(slug => ({ article: fixtureArticle(slug, h.now), savedAt: h.now, expiresAt: h.now + ttl })),
})

test('Block72 selected JSON export skips expired and hidden unselected copies, round trips and revokes its URL', async () => {
  const h = mountLibrary(undefined, true), target = mountLibrary()
  try {
    for (const slug of ['one', 'two', 'keep']) offline.saveBlogOfflineArticle(h.storage, h.origin, fixtureArticle(slug, h.now), h.now)
    const local = JSON.parse(h.storage.getItem(key))
    local.entries.find(entry => entry.article.slug === 'one').article.privateField = 'not for export'
    local.entries.push({ article: fixtureArticle('expired', h.now), savedAt: h.now - ttl, expiresAt: h.now })
    const before = JSON.stringify(local)
    h.storage.setItem(key, before)
    h.click('刷新本机列表'); await vue.nextTick()
    for (const slug of ['one', 'two', 'expired']) h.nodes('input').find(node => node.props['aria-label'] === `选择清理副本：副本 ${slug}`).props.onChange({ target: { checked: true } })
    await vue.nextTick()
    h.storageCalls.length = 0
    h.click('导出所选副本 JSON（3）'); await vue.nextTick()
    assert.deepEqual(h.storageCalls, ['getItem'])
    assert.equal(h.storage.getItem(key), before)
    assert.equal(h.downloads.length, 1)
    const [download] = h.downloads
    assert.match(download.name, /\.json$/)
    assert.match(download.blob.type, /^application\/json/)
    const raw = await download.blob.text(), bundle = JSON.parse(raw)
    assert.deepEqual(bundle.entries.map(item => item.article.slug).sort(), ['one', 'two'])
    assert.doesNotMatch(raw, /expired|keep|privateField|revision/)
    await target.loadFile(raw)
    target.click('预览新增合并（2）'); await vue.nextTick()
    assert.equal(target.storage.getItem(key), null)
    target.click('确认导入新增副本'); await vue.nextTick()
    assert.match(target.text(), /已合并 2 篇/)
    assert.match(offline.retrieveBlogOfflineArticle(target.storage, target.origin, 'one', target.now).html, /正文 one/)
    h.stop(); assert.deepEqual(h.revoked, [download.href])
  } finally { h.stop(); target.stop() }
})

test('Block72 UTF-8 file bytes can exceed the UTF-16 library budget without increasing stored capacity', async () => {
  const h = mountLibrary(undefined, true), target = mountLibrary()
  try {
    for (const slug of ['one', 'two', 'three']) {
      offline.saveBlogOfflineArticle(h.storage, h.origin, { ...fixtureArticle(slug, h.now), content_md: '文'.repeat(450000) }, h.now)
    }
    h.click('刷新本机列表'); await vue.nextTick()
    h.click('选择当前显示副本'); await vue.nextTick()
    h.click('导出所选副本 JSON（3）'); await vue.nextTick()
    const [{ blob }] = h.downloads
    assert.ok(blob.size > offline.BLOG_OFFLINE_STORAGE_LIMIT)
    await target.loadFile(await blob.text())
    target.click('预览新增合并（3）'); await vue.nextTick()
    target.click('确认导入新增副本'); await vue.nextTick()
    const inventory = offline.listBlogOfflineArticles(target.storage, target.origin, target.now)
    assert.equal(inventory.entries.length, 3)
    assert.ok(inventory.estimatedBytes <= offline.BLOG_OFFLINE_STORAGE_LIMIT)
  } finally { h.stop(); target.stop() }
})

test('Block72 previews only selected valid new snapshots; existing and expired local entries survive the single write', async () => {
  const h = mountLibrary()
  try {
    const data = transfer(h, 'one', 'two', 'duplicate', 'expired')
    Object.assign(data.entries[3], { savedAt: h.now - ttl, expiresAt: h.now })
    data.entries[0].article.html = '<iframe>untrusted display</iframe>'
    data.entries[0].article.content_md = '<script>alert(1)</script>'
    const prior = transfer(h, 'duplicate', 'local-old').entries
    prior[0].article.title = '保留本机版本'
    Object.assign(prior[1], { savedAt: h.now - ttl, expiresAt: h.now })
    h.storage.setItem(key, JSON.stringify({ version: 1, origin: h.origin, entries: prior }))
    h.storage.setItem('other', 'keep')
    h.storageCalls.length = 0
    await h.loadFile(data)
    assert.match(h.text(), /已选择 2 篇/)
    const input = slug => h.nodes('input').find(node => node.props['aria-label'] === `选择导入副本：副本 ${slug}`)
    assert.equal(input('duplicate').props.disabled, true)
    assert.equal(input('expired').props.disabled, true)
    input('two').props.onChange({ target: { checked: false } }); await vue.nextTick()
    h.click('预览新增合并（1）'); await vue.nextTick()
    assert.match(h.text(), /将新增 1 篇，文件中重复项跳过 1 篇，过期项跳过 1 篇/)
    assert.ok(h.storageCalls.every(call => call === 'getItem'))
    const stale = h.button('确认导入新增副本').props.onClick
    stale(); await vue.nextTick(); stale()
    assert.equal(h.storageCalls.filter(call => call === 'setItem').length, 1)
    const stored = JSON.parse(h.storage.getItem(key)).entries
    assert.deepEqual(stored.slice(0, 2), prior)
    assert.equal(stored.length, 3)
    assert.equal(stored[2].article.slug, 'one')
    assert.equal(stored[2].expiresAt, data.entries[0].expiresAt)
    assert.ok(Number.isSafeInteger(stored[2].revision))
    assert.equal(Object.hasOwn(stored[2].article, 'html'), false)
    assert.doesNotMatch(offline.retrieveBlogOfflineArticle(h.storage, h.origin, 'one', h.now).html, /<script>/)
    assert.equal(h.storage.getItem('other'), 'keep')
  } finally { h.stop() }
})

test('Block72 invalid origin, version, schema, count, timestamps, duplicates, UTF-8 and HTML expansion are rejected before writes', async () => {
  const h = mountLibrary()
  try {
    const valid = transfer(h, 'one'), record = valid.entries[0]
    const withRecord = changes => ({ ...valid, entries: [{ ...record, ...changes }] })
    const withArticle = changes => withRecord({ article: { ...record.article, ...changes } })
    for (const data of ['{', { ...valid, origin: 'https://other.example' }, { ...valid, version: 2 }, { ...valid, format: 'other' },
      { ...valid, entries: [] }, transfer(h, 'dup', 'dup'), transfer(h, ...Array.from({ length: 11 }, (_, i) => `copy-${i}`)),
      { ...valid, exportedAt: h.now + 1 }, { ...valid, exportedAt: h.now - 1 }, withRecord({ expiresAt: h.now + ttl + 1 }),
      withArticle({ slug: 'invalid/slug' }), withArticle({ title: '' }), withArticle({ content_md: '汉'.repeat(500001) }),
      withArticle({ content_md: '&'.repeat(920000) })]) {
      await h.loadFile(data)
      assert.match(h.text(), /校验失败/)
      assert.equal(h.button('确认导入新增副本'), undefined)
    }
    let reads = 0
    await h.loadFile(valid, { size: 9_000_000, text: async () => { reads++; return '{}' } })
    assert.equal(reads, 0)
    assert.equal(h.storage.getItem(key), null)
    assert.ok(h.storageCalls.every(call => call === 'getItem'))
  } finally { h.stop() }
})

test('Block72 count and byte limits block even a stale forced confirmation; smaller selection can be re-previewed', async () => {
  for (const mode of ['bytes', 'count']) {
    const h = mountLibrary()
    try {
      const data = transfer(h, 'one', 'two')
      if (mode === 'bytes') {
        offline.saveBlogOfflineArticle(h.storage, h.origin, { ...fixtureArticle('big', h.now), content_md: 'x'.repeat(1100000) }, h.now)
        data.entries[1].article.content_md = 'x'.repeat(1000000)
      } else for (let i = 0; i < 9; i++) offline.saveBlogOfflineArticle(h.storage, h.origin, fixtureArticle(`old-${i}`, h.now), h.now)
      const before = h.storage.getItem(key)
      await h.loadFile(data)
      h.click('预览新增合并（2）'); await vue.nextTick()
      assert.equal(h.button('确认导入新增副本').props.disabled, true)
      h.click('确认导入新增副本'); await vue.nextTick()
      assert.equal(h.storage.getItem(key), before)
      h.nodes('input').find(node => node.props['aria-label'] === '选择导入副本：副本 two').props.onChange({ target: { checked: false } })
      await vue.nextTick(); h.click('预览新增合并（1）'); await vue.nextTick()
      assert.equal(h.button('确认导入新增副本').props.disabled, false)
    } finally { h.stop() }
  }
})

test('Block72 import confirmations are bound to one file, selection, inventory, expiry and mounted instance', async () => {
  for (const action of ['cancel', 'select', 'replace', 'focus', 'clear', 'external', 'expire', 'stop']) {
    const h = mountLibrary()
    try {
      await h.loadFile(transfer(h, 'one'))
      h.click('预览新增合并（1）'); await vue.nextTick()
      const stale = h.button('确认导入新增副本').props.onClick
      if (action === 'cancel') h.click('取消导入预览')
      if (action === 'select') h.click('清除导入选择')
      if (action === 'replace') await h.loadFile(transfer(h, 'two'))
      if (action === 'focus') h.listeners.get('focus')()
      if (action === 'clear') h.click('清空本机阅读库')
      if (action === 'external') offline.saveBlogOfflineArticle(h.storage, h.origin, fixtureArticle('other', h.now), h.now)
      if (action === 'expire') h.clock = h.now + ttl
      if (action === 'stop') h.stop()
      const before = h.storage.getItem(key); h.storageCalls.length = 0
      stale(); await vue.nextTick()
      assert.ok(h.storageCalls.every(call => call === 'getItem'), action)
      assert.equal(h.storage.getItem(key), before, action)
      if (action === 'external' || action === 'expire') assert.match(h.text(), /已变化，未导入/)
    } finally { h.stop() }
  }
})

test('Block72 a rejected write leaves original bytes and preview for retry; cancelled or late reads cannot repopulate', async () => {
  const h = mountLibrary()
  try {
    h.click('保存当前文章到本机'); await vue.nextTick()
    const before = h.storage.getItem(key)
    await h.loadFile(transfer(h, 'one'))
    h.click('预览新增合并（1）'); await vue.nextTick()
    h.failWrite = true; h.click('确认导入新增副本'); await vue.nextTick()
    assert.equal(h.storage.getItem(key), before)
    assert.match(h.text(), /操作未完成/)
    h.failWrite = false; h.click('确认导入新增副本'); await vue.nextTick()
    assert.match(h.text(), /已合并 1 篇/)
    for (const action of ['cancel', 'stop']) {
      const { promise, resolve } = Promise.withResolvers()
      const pending = h.loadFile(transfer(h, 'late'), { text: () => promise })
      await vue.nextTick()
      if (action === 'cancel') h.click('取消当前导入')
      else h.stop()
      h.storageCalls.length = 0
      resolve(JSON.stringify(transfer(h, 'late'))); await pending
      assert.deepEqual(h.storageCalls, [])
      assert.doesNotMatch(h.text(), /副本 late/)
    }
  } finally { h.stop() }
})

test('Block73 storage plans account for legacy JSON whitespace, preserve missing keys and fail closed for malformed policies', () => {
  const h = mountLibrary()
  try {
    const raw = JSON.stringify({ version: 1, origin: h.origin, entries: [snapshotAt(h, 'old', h.now)] }, null, 2)
    const plan = policy => offline.planBlogOfflineRemoval(h.storage, h.origin, policy, h.now)
    const apply = preview => offline.applyBlogOfflineRemoval(h.storage, h.origin, preview, h.now)
    const policy = { minExpiredDays: 0, slugs: null }
    h.storageCalls.length = 0
    const absent = plan(policy)
    assert.equal(absent.projectedBytes, 0)
    assert.equal(apply(absent).removedCount, 0)
    assert.deepEqual(h.storageCalls, ['getItem', 'getItem'])
    h.storage.setItem(key, raw)
    h.storageCalls.length = 0
    const empty = plan({ ...policy, slugs: [] })
    assert.equal(empty.projectedBytes, raw.length * 2)
    assert.equal(empty.estimatedFreedBytes, 0)
    assert.equal(apply(empty).removedCount, 0)
    assert.deepEqual(h.storageCalls, ['getItem', 'getItem'])
    const preview = plan(policy)
    h.storageCalls.length = 0
    for (const malformed of [
      { minExpiredDays: -1, slugs: null }, { minExpiredDays: 3.5, slugs: null }, { minExpiredDays: '7', slugs: null },
      { minExpiredDays: 0 }, { minExpiredDays: 0, slugs: 'old' }, { minExpiredDays: 0, slugs: Array(11).fill('old') },
    ]) {
      assert.throws(() => plan(malformed), { code: 'invalid' })
      assert.throws(() => apply({ ...preview, policy: malformed }), { code: 'invalid' })
    }
    assert.deepEqual(h.storageCalls, [])
    assert.equal(h.storage.getItem(key), raw)
    const result = apply(preview)
    assert.equal(result.removedCount, 1)
    const stored = h.storage.getItem(key)
    assert.equal(stored.length * 2, preview.projectedBytes)
    assert.equal((raw.length - stored.length) * 2, preview.estimatedFreedBytes)
    assert.ok(preview.projectedBytes > 0, 'last deletion leaves an empty v1 envelope')
    assert.deepEqual(JSON.parse(stored).entries, [])
  } finally { h.stop() }
})

test('Block73 per-copy UTF-16 sizes exclude the envelope and stay accurate across selections, refreshes and actual deletion', async () => {
  const h = mountLibrary()
  try {
    const expired = snapshotAt(h, 'expired', h.now - 7 * day)
    const current = snapshotAt(h, 'current', h.now + day - 1)
    current.article.content_md = '中文\n"quoted" \\ 𝄞'.repeat(100)
    const raw = putSnapshots(h, [expired, current])
    h.storageCalls.length = 0
    await h.click('刷新本机列表')
    const first = JSON.stringify(expired).length * 2, second = JSON.stringify(current).length * 2
    assert.ok(h.text().includes(`全库估算 ${byteLabel(raw.length * 2)}`))
    assert.ok(h.text().includes(`副本 current · UTF-16 估算 ${byteLabel(second)}`))
    assert.ok(h.text().includes(`副本 expired · UTF-16 估算 ${byteLabel(first)}`))
    assert.match(h.text(), /已过期 7 整天/)
    assert.match(h.text(), /剩余不足 1 天/)
    await h.click('过期副本')
    await h.click('选择当前显示副本')
    await h.click('有效副本')
    assert.ok(h.text().includes(`跨筛选已选 1 篇，UTF-16 估算 ${byteLabel(first)}`))
    await h.click('选择当前显示副本')
    assert.ok(h.text().includes(`跨筛选已选 2 篇，UTF-16 估算 ${byteLabel(first + second)}`))
    await h.click('取消选择当前显示副本')
    assert.deepEqual(h.storageCalls, ['getItem'], 'browsing and selection must use the one read')
    await h.click('预览移除所选副本（1）')
    const projected = JSON.stringify({ version: 1, origin: h.origin, entries: [current] }).length * 2
    assert.ok(h.text().includes(`预计释放 ${byteLabel(first + 2)}，清理后全库 ${byteLabel(projected)}`))
    assert.equal(h.storage.getItem(key), raw)
    await h.click('确认移除所选副本')
    assert.equal(h.storage.getItem(key).length * 2, projected)
    assert.ok(h.text().includes(`全库估算 ${byteLabel(projected)}`))
    await h.click('选择当前显示副本')
    await h.click('移除副本')
    assert.match(h.text(), /跨筛选已选 0 篇，UTF-16 估算 0 B/)
  } finally { h.stop() }
})

test('Block73 expiry preview uses the selected scope across filters and only confirms unchanged matches at the exact boundary', async () => {
  const h = mountLibrary()
  try {
    const cutoff = h.now - 3 * day
    const entries = ['boundary', 'renewed', 'legacy', 'new-revision', 'too-young', 'outside', 'live']
      .map(slug => snapshotAt(h, slug, slug === 'live' ? h.now + 1 : slug === 'too-young' ? cutoff + 1 : cutoff))
    entries[3].revision = 7
    const raw = putSnapshots(h, entries)
    await h.click('刷新本机列表')
    await h.click('选择当前显示副本')
    h.nodes('input').find(node => node.props['aria-label'] === '选择清理副本：副本 outside').props.onChange({ target: { checked: false } })
    await h.click('有效副本')
    h.storageCalls.length = 0
    await h.click('过期满 3 天')
    assert.equal(h.button('过期满 3 天').props['aria-pressed'], true)
    await h.click('清理过期副本')
    assert.deepEqual(h.storageCalls, ['getItem'])
    assert.equal(h.storage.getItem(key), raw)
    assert.match(h.text(), /所选副本 · 过期满 3 天/)
    assert.match(h.text(), /仅移除以下 4 篇/)
    assert.match(h.text(), /《副本 boundary》/)
    assert.doesNotMatch(h.text(), /《副本 (?:live|outside|too-young)》/)
    assert.equal(h.button('确认移除所选副本'), undefined)
    const confirm = h.button('确认清理过期副本').props.onClick
    entries[1] = snapshotAt(h, 'renewed', h.now + ttl)
    entries[2].article.content_md = 'same timestamp, different body'
    entries[3].revision++
    entries.push(snapshotAt(h, 'new-expired', cutoff))
    putSnapshots(h, entries)
    h.clock = h.now + 1
    h.storageCalls.length = 0
    await confirm(); await confirm()
    assert.deepEqual(h.storageCalls, ['getItem', 'getItem', 'setItem'], 'one guarded write after snapshot recheck')
    assert.deepEqual(JSON.parse(h.storage.getItem(key)).entries, entries.slice(1))
    assert.match(h.text(), /已清理 1 篇过期副本。跳过 3 篇/)
    assert.equal(h.button('刷新本机列表').focused, 1)
  } finally { h.stop() }
})

test('Block73 no-selection policy reads the whole library and rechecks the threshold after a clock rollback', async () => {
  const h = mountLibrary()
  try {
    const raw = putSnapshots(h, [snapshotAt(h, 'old', h.now - 7 * day), snapshotAt(h, 'today', h.now)])
    await h.click('过期满 7 天')
    h.storageCalls.length = 0
    await h.click('清理过期副本')
    assert.match(h.text(), /全库 · 过期满 7 天/)
    assert.match(h.text(), /仅移除以下 1 篇/)
    h.clock = h.now - 1
    await h.click('确认清理过期副本')
    assert.deepEqual(h.storageCalls, ['getItem', 'getItem'])
    assert.match(h.text(), /未清理任何副本。跳过 1 篇/)
    await h.click('清理过期副本')
    assert.match(h.text(), /没有需要清理的过期副本（过期满 7 天）/)
    assert.equal(h.button('确认清理过期副本'), undefined)
    assert.equal(h.storage.getItem(key), raw)
  } finally { h.stop() }
})

test('Block73 changing the policy, selection, preview or panel state invalidates the previous expiry handler', async () => {
  for (const action of ['cancel', 'policy', 'select', 'replace', 'clear', 'focus', 'storage', 'unmount']) {
    const h = mountLibrary()
    try {
      const raw = putSnapshots(h, [snapshotAt(h, 'old', h.now - 7 * day)])
      await h.click('清理过期副本')
      const stale = h.button('确认清理过期副本').props.onClick
      const button = h.button('清理过期副本')
      const preview = h.nodes('section').find(node => node.props['aria-label'] === '过期副本清理预览')
      assert.equal(preview.props.id, button.props['aria-controls'])
      assert.equal(preview.focused, 1)
      h.storageCalls.length = 0
      if (action === 'cancel') {
        let consumed = 0
        const event = { key: 'Escape', preventDefault() { consumed++ }, stopPropagation() { consumed++ } }
        await preview.props.onKeydown({ ...event, isComposing: true })
        assert.equal(consumed, 0)
        assert.ok(h.button('确认清理过期副本'))
        await preview.props.onKeydown(event)
        assert.equal(consumed, 2)
        assert.equal(button.focused, 1)
      }
      if (action === 'policy') await h.click('过期满 3 天')
      if (action === 'select') await h.click('选择当前显示副本')
      if (action === 'replace') await h.click('清理过期副本')
      if (action === 'clear') await h.click('清空本机阅读库')
      if (action === 'focus') await h.listeners.get('focus')()
      if (action === 'storage') await h.listeners.get('storage')({ storageArea: h.storage, key })
      if (action === 'unmount') h.stop()
      await vue.nextTick()
      if (action === 'storage' || action === 'focus') assert.equal(h.button('刷新本机列表').focused, 1, action)
      if (action !== 'replace' && action !== 'unmount') assert.equal(button.props['aria-controls'], undefined)
      const baseline = [...h.storageCalls]
      assert.ok(baseline.every(call => call === 'getItem'), action)
      await stale()
      assert.deepEqual(h.storageCalls, baseline, action)
      assert.equal(h.storage.getItem(key), raw)
    } finally { h.stop() }
  }
})

test('Block73 visible JSON export freezes the view while whole-library export includes new articles, both re-read current contents', async () => {
  const h = mountLibrary(undefined, true)
  try {
    const current = snapshotAt(h, 'current', h.now + day)
    const expired = snapshotAt(h, 'old', h.now)
    putSnapshots(h, [current, snapshotAt(h, 'missing', h.now + day), snapshotAt(h, 'soon', h.now + 1), expired])
    await h.click('刷新本机列表')
    await h.click('过期副本')
    await h.click('选择当前显示副本')
    await h.click('有效副本')
    Object.assign(current.article, { content_md: 'latest local text', privateField: 'not exported' })
    current.revision = 12
    h.clock = h.now + 1
    const raw = putSnapshots(h, [current, snapshotAt(h, 'soon', h.now + 1), expired, snapshotAt(h, 'new', h.now + day)])
    h.storageCalls.length = 0
    await h.click('导出当前显示副本 JSON（3）')
    assert.deepEqual(h.storageCalls, ['getItem'])
    assert.match(h.text(), /已请求下载 1 篇快照的 JSON 文件，跳过 2 篇（过期 1 篇，已不存在 1 篇）/)
    const first = JSON.parse(await h.downloads[0].blob.text())
    assert.equal(first.version, 1)
    assert.equal(first.format, 'tangwz-blog-offline-library')
    assert.equal(first.origin, h.origin)
    assert.equal(first.exportedAt, h.now + 1)
    assert.deepEqual(first.entries.map(row => row.article.slug), ['current'])
    assert.equal(first.entries[0].article.content_md, 'latest local text')
    assert.equal(first.entries[0].expiresAt, current.expiresAt)
    assert.doesNotMatch(JSON.stringify(first), /privateField|revision/)
    assert.ok(h.button('导出所选副本 JSON（1）'), 'hidden selections are independent of the export scope')
    await h.click('过期副本')
    await h.click('导出全库有效副本 JSON')
    assert.deepEqual(h.storageCalls, ['getItem', 'getItem'])
    assert.deepEqual(h.revoked, [h.downloads[0].href])
    const all = JSON.parse(await h.downloads[1].blob.text())
    assert.deepEqual(all.entries.map(row => row.article.slug), ['current', 'new'])
    assert.match(h.text(), /已请求下载 2 篇快照的 JSON 文件，跳过 2 篇（过期 2 篇，已不存在 0 篇）/)
    await h.click('导出当前显示副本 JSON（2）')
    assert.match(h.text(), /可导出 0 篇，跳过 2 篇（过期 2 篇，已不存在 0 篇）。未生成文件/)
    assert.equal(h.downloads.length, 2)
    assert.equal(h.storage.getItem(key), raw)
    h.stop()
    assert.deepEqual(h.revoked, h.downloads.map(download => download.href))
  } finally { h.stop() }
})

test('Block73 selected export accounts for missing copies and clears stale selections without writing a library or an empty file', async () => {
  const h = mountLibrary(undefined, true)
  try {
    await h.click('保存当前文章到本机')
    await h.click('选择当前显示副本')
    offline.clearBlogOfflineArticles(h.storage)
    h.storageCalls.length = 0
    await h.click('导出所选副本 JSON（1）')
    assert.deepEqual(h.storageCalls, ['getItem'])
    assert.match(h.text(), /可导出 0 篇，跳过 1 篇（过期 0 篇，已不存在 1 篇）/)
    assert.ok(h.button('导出所选副本 JSON（0）').props.disabled)
    assert.ok(h.button('导出当前显示副本 JSON（0）').props.disabled)
    assert.equal(h.downloads.length, 0)
    h.storage.setItem(key, '{')
    h.storageCalls.length = 0
    await h.click('导出全库有效副本 JSON')
    assert.match(h.text(), /格式损坏/)
    assert.equal(h.downloads.length, 0)
    assert.deepEqual(h.storageCalls, ['getItem'])
  } finally { h.stop() }
})

const scheduleKey = offline.BLOG_OFFLINE_CLEANUP_KEY
const day = 86_400_000
function snapshotAt(h, slug, expiresAt) {
  return { article: fixtureArticle(slug, h.now), savedAt: expiresAt - ttl, expiresAt }
}
function putSnapshots(h, entries) {
  const raw = JSON.stringify({ version: 1, origin: h.origin, entries })
  h.storage.setItem(key, raw)
  return raw
}
const byteLabel = bytes => `${bytes.toLocaleString('zh-CN')} B`

test('Block75 manual cleanup receipt restores only missing snapshots within ten minutes', () => {
  const origin = 'https://www.tangwz.cn', now = 1_700_000_000_000
  const values = new Map()
  const storage = { getItem: name => values.get(name) ?? null, setItem: (name, value) => values.set(name, value), removeItem: name => values.delete(name) }
  const original = [snapshotAt({ now }, 'expired', now), snapshotAt({ now }, 'current', now + day)]
  values.set(key, JSON.stringify({ version: 1, origin, entries: original }))
  const plan = offline.planBlogOfflineRemoval(storage, origin, ['expired'], now)
  const result = offline.applyBlogOfflineRemoval(storage, origin, plan, now)
  assert.equal(result.removedCount, 1)
  assert.deepEqual(result.receipt.removed, [{ slug: 'expired', title: '副本 expired' }])
  assert.equal(JSON.stringify(values).includes('content_md'), false, 'receipt is never persisted')
  offline.saveBlogOfflineArticle(storage, origin, fixtureArticle('expired', now + 1), now + 1)
  const before = values.get(key)
  const undone = offline.undoBlogOfflineCleanup(storage, origin, result.receipt, now + 2)
  assert.equal(undone.restoredCount, 0, 'a newer same-slug article is never overwritten')
  assert.equal(undone.skippedCount, 1)
  assert.equal(values.get(key), before)

  const second = offline.applyBlogOfflineRemoval(storage, origin,
    offline.planBlogOfflineRemoval(storage, origin, ['current'], now + 3), now + 3)
  assert.equal(second.removedCount, 1)
  const restored = offline.undoBlogOfflineCleanup(storage, origin, second.receipt, now + 4)
  assert.equal(restored.restoredCount, 1)
  assert.equal(restored.entries.find(entry => entry.slug === 'current').expiresAt, now + day,
    'undo restores the original expiry rather than extending it')
  const thirdEntry = snapshotAt({ now: now + 5 }, 'old-again', now + 5)
  const currentRows = JSON.parse(values.get(key)).entries
  values.set(key, JSON.stringify({ version: 1, origin, entries: [...currentRows, thirdEntry] }))
  const third = offline.applyBlogOfflineRemoval(storage, origin,
    offline.planBlogOfflineRemoval(storage, origin, ['old-again'], now + 5), now + 5)
  assert.throws(() => offline.undoBlogOfflineCleanup(storage, origin, third.receipt, now + offline.BLOG_OFFLINE_UNDO_TTL + 6), { code: 'expired' })
})

test('Block75 stale missing and updated UI removals keep the cleanup undo ticket', async () => {
  const h = mountLibrary(undefined, false, { timers: true })
  try {
    const expired = { article: fixtureArticle('expired', h.now), savedAt: h.now - ttl, expiresAt: h.now }
    const live = { article: fixtureArticle('live', h.now), savedAt: h.now, expiresAt: h.now + ttl }
    putSnapshots(h, [expired, live])
    await h.click('刷新本机列表')
    const expiredButton = h.nodes('button').find(node => node.props['aria-label'] === '移除本机副本：副本 expired')
    const liveButton = h.nodes('button').find(node => node.props['aria-label'] === '移除本机副本：副本 live')
    assert.ok(expiredButton)
    assert.ok(liveButton)
    // Capture the rendered callbacks, not a helper-only operation or a patched node's latest handler.
    const removeExpired = expiredButton.props.onClick, removeLive = liveButton.props.onClick
    await h.click('清理过期副本')
    await h.click('确认清理过期副本')
    const undo = `撤销此批清理（至 ${new Date(h.now + offline.BLOG_OFFLINE_UNDO_TTL).toLocaleString()}）`
    assert.ok(h.button(undo))
    h.clock = h.now + 1
    offline.saveBlogOfflineArticle(h.storage, h.origin, {
      ...fixtureArticle('live', h.now), title: '新版 live', content_md: '新正文不能被陈旧操作覆盖',
    }, h.now + 1)
    const replacementRaw = h.values.get(key)
    h.storageCalls.length = 0
    h.calls.length = 0
    await removeExpired({ currentTarget: expiredButton })
    await vue.nextTick()
    assert.match(h.text(), /该副本已不存在/)
    assert.ok(h.button(undo), 'the actual missing-copy UI handler must preserve its undo ticket')
    await removeLive({ currentTarget: liveButton })
    await vue.nextTick()
    assert.match(h.text(), /该副本已更新，已保留新版/)
    assert.match(h.text(), /本面板清理报告/)
    assert.ok(h.button(undo), 'the actual updated-copy UI handler must preserve its undo ticket')
    assert.deepEqual(h.calls, ['removeBlogOfflineArticle', 'removeBlogOfflineArticle'])
    assert.deepEqual(h.storageCalls, ['getItem', 'getItem'], 'neither stale UI action writes storage')
    assert.equal(h.values.get(key), replacementRaw)
    await h.click(undo)
    const restored = JSON.parse(h.values.get(key)).entries
    assert.equal(restored.find(entry => entry.article.slug === 'expired').expiresAt, expired.expiresAt)
    assert.equal(restored.find(entry => entry.article.slug === 'live').article.title, '新版 live')
  } finally { h.stop() }
})

test('Block75 cleanup report survives list refresh, is undone in the panel and expires with its ticket', async () => {
  const h = mountLibrary(undefined, false, { timers: true })
  try {
    const expired = { article: fixtureArticle('expired', h.now), savedAt: h.now - ttl, expiresAt: h.now }
    putSnapshots(h, [expired])
    await h.click('刷新本机列表')
    await h.click('清理过期副本')
    await h.click('确认清理过期副本')
    assert.match(h.text(), /已清理 1 篇过期副本/)
    assert.match(h.text(), /本面板清理报告/)
    const undo = `撤销此批清理（至 ${new Date(h.now + offline.BLOG_OFFLINE_UNDO_TTL).toLocaleString()}）`
    assert.ok(h.button(undo))
    await h.click('刷新本机列表')
    assert.match(h.text(), /本面板清理报告/, 'ordinary refresh must not revoke the panel-owned ticket')
    await h.click(undo)
    assert.equal(JSON.parse(h.values.get(key)).entries[0].article.slug, 'expired')
    assert.match(h.text(), /已撤销清理并恢复 1 篇/)
    assert.doesNotMatch(h.text(), /本面板清理报告/)
  } finally { h.stop() }

  const expiredPanel = mountLibrary(undefined, false, { timers: true })
  try {
    const expired = { article: fixtureArticle('expired', expiredPanel.now), savedAt: expiredPanel.now - ttl, expiresAt: expiredPanel.now }
    putSnapshots(expiredPanel, [expired])
    await expiredPanel.click('刷新本机列表')
    await expiredPanel.click('清理过期副本')
    await expiredPanel.click('确认清理过期副本')
    expiredPanel.clock = expiredPanel.now + offline.BLOG_OFFLINE_UNDO_TTL + 1
    const expiredUndo = `撤销此批清理（至 ${new Date(expiredPanel.now + offline.BLOG_OFFLINE_UNDO_TTL).toLocaleString()}）`
    await expiredPanel.click(expiredUndo)
    assert.match(expiredPanel.text(), /撤销期限已过/)
    assert.equal(JSON.parse(expiredPanel.values.get(key)).entries.length, 0)
  } finally { expiredPanel.stop() }
})

test('Block90 cleanup presets preview an exact library snapshot, require explicit draft apply and clear on article change', async () => {
  const h = mountLibrary()
  try {
    const key = offline.BLOG_OFFLINE_STORAGE_KEY
    const now = h.now
    offline.saveBlogOfflineArticle(h.storage, h.origin, fixtureArticle('expired', now - offline.BLOG_OFFLINE_STORAGE_TTL), now - offline.BLOG_OFFLINE_STORAGE_TTL)
    await h.click('刷新本机列表')
    h.openDetails('本机清理规则预设')
    assert.equal(h.nodes('input').find(node => node.props.placeholder === '例如：周末检查').props.maxlength,
      offline.BLOG_OFFLINE_CLEANUP_PRESET_NAME_LIMIT * 2, 'HTML UTF-16 limit must allow the configured count of supplementary code points')
    h.setInput('预设名称', '周末整理')
    await h.click('保存当前规则预设')
    assert.match(h.text(), /周末整理 · 过期满 7 天 · 每 1 天/u)
    await h.click('预览此规则')
    assert.match(h.text(), /符合条件/u)
    assert.equal(h.values.get('tangwz:blog-offline-cleanup:v1'), undefined, 'preview never writes a schedule')
    assert.equal(JSON.parse(h.values.get(key)).entries.length, 1, 'preview never deletes library entries')
    h.clock = now + 1
    await h.click('确认填入计划编辑条件')
    assert.match(h.text(), /已填入编辑条件/u, 'time advancing without snapshot changes does not stale preview')
    assert.equal(h.values.get('tangwz:blog-offline-cleanup:v1'), undefined, 'apply changes only the editor draft')
    assert.equal(JSON.parse(h.values.get(key)).entries.length, 1)
    await h.click('预览此规则')
    h.storage.setItem(key, `${h.storage.getItem(key)} `)
    await h.click('确认填入计划编辑条件')
    assert.match(h.text(), /预览期间阅读库或时间已变化/u, 'byte changes invalidate the exact snapshot')
    assert.equal(h.values.get('tangwz:blog-offline-cleanup:v1'), undefined)
    await h.click('预览此规则')
    h.storage.setItem(key, `${h.storage.getItem(key)} `)
    await h.listeners.get('storage')({ storageArea: h.storage, key })
    assert.doesNotMatch(h.text(), /只读预览/u, 'cross-tab library changes clear the stale preview immediately')
    assert.match(h.text(), /本机阅读库已变化/u)
    await h.click('预览此规则')
    await h.closeDetails('本机清理规则预设')
    assert.doesNotMatch(h.text(), /周末整理/u, 'collapsing the preset panel clears session state')
    h.openDetails('本机清理规则预设')
    h.setInput('预设名称', '再次规则')
    await h.click('保存当前规则预设')
    await h.click('预览此规则')
    await h.changeArticle('another')
    assert.doesNotMatch(h.text(), /再次规则/u, 'article changes clear panel-memory presets')
    assert.doesNotMatch(h.text(), /只读预览/u, 'article changes clear pending preview')
    assert.equal(h.values.get('tangwz:blog-offline-cleanup:v1'), undefined)
  } finally { h.stop() }
})

test('Block74 schedules are opt-in, bounded, origin-scoped and reject stale policy updates', () => {
  const values = new Map()
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) }
  const origin = 'https://www.tangwz.cn', now = 1_700_000_000_000
  assert.equal(offline.readBlogOfflineCleanup(storage, origin, now), null)
  assert.equal(values.size, 0)
  const first = offline.scheduleBlogOfflineCleanup(storage, origin, null, { minExpiredDays: 3, intervalDays: 1 }, now)
  assert.equal(first.dueAt, now + day)
  assert.equal(first.last, null)
  assert.equal(offline.scheduleBlogOfflineCleanup(storage, origin, null, { minExpiredDays: 7, intervalDays: 7 }, now), null,
    'stale enable cannot overwrite the schedule created after its read')
  assert.deepEqual(offline.readBlogOfflineCleanup(storage, origin, now), first)
  const second = offline.scheduleBlogOfflineCleanup(storage, origin, first, { minExpiredDays: 0, intervalDays: 1 }, now + 5)
  assert.equal(offline.scheduleBlogOfflineCleanup(storage, origin, first, { minExpiredDays: 7, intervalDays: 7 }, now + 10), null,
    'a second tab changing the policy invalidates this editor snapshot')
  assert.equal(offline.disableBlogOfflineCleanup(storage, origin, first, now + 10), false)
  assert.deepEqual(offline.readBlogOfflineCleanup(storage, origin, now + 10), second)
  assert.throws(() => offline.readBlogOfflineCleanup(storage, 'https://other.example', now), { code: 'corrupt' })
  storage.setItem(scheduleKey, '{')
  assert.throws(() => offline.readBlogOfflineCleanup(storage, origin, now), { code: 'corrupt' })
})

test('Block74 disable rereads the exact plan before removing a key changed during validation', () => {
  const origin = 'https://www.tangwz.cn', now = 1_700_000_000_000
  const values = new Map()
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) }
  const first = offline.scheduleBlogOfflineCleanup(storage, origin, null, { minExpiredDays: 3, intervalDays: 1 }, now)
  const competing = new Map([[scheduleKey, JSON.stringify(first)]])
  const newer = offline.scheduleBlogOfflineCleanup({
    getItem: key => competing.get(key) ?? null, setItem: (key, value) => competing.set(key, value), removeItem: key => competing.delete(key),
  }, origin, first, { minExpiredDays: 7, intervalDays: 7 }, now + 5)
  const newerRaw = competing.get(scheduleKey)
  values.set(scheduleKey, JSON.stringify(first))
  let reads = 0
  const racing = { getItem(key) {
    if (++reads === 3) values.set(key, newerRaw)
    return values.get(key) ?? null
  }, removeItem: key => values.delete(key), setItem: storage.setItem }
  assert.equal(offline.disableBlogOfflineCleanup(racing, origin, first, now + 10), false)
  assert.deepEqual(offline.readBlogOfflineCleanup(storage, origin, now + 10), newer)
})

test('Block74 scheduled cleanup reports article-write failure and does not claim an unsaved report', () => {
  const values = new Map(), origin = 'https://www.tangwz.cn', now = 1_700_000_000_000
  const storage = { getItem: key => values.get(key) ?? null, setItem(key, value) {
    if (key === keyOfArticle && failArticle) throw new Error('quota')
    if (key === scheduleKey && failReport && JSON.parse(values.get(key) ?? 'null')?.last?.outcome === 'unknown') throw new Error('report unavailable')
    values.set(key, value)
  }, removeItem: key => values.delete(key) }
  const keyOfArticle = offline.BLOG_OFFLINE_STORAGE_KEY
  let failArticle = false, failReport = false
  const expired = [snapshotAt({ now }, 'expired', now)]
  values.set(keyOfArticle, JSON.stringify({ version: 1, origin, entries: expired }))
  let schedule = offline.scheduleBlogOfflineCleanup(storage, origin, null, { minExpiredDays: 0, intervalDays: 1 }, now)
  failArticle = true
  let result = offline.runDueBlogOfflineCleanup(storage, origin, schedule.dueAt)
  assert.equal(result.schedule.last.outcome, 'failed')
  assert.equal(result.schedule.last.removedCount, 0)
  assert.equal(offline.readBlogOfflineCleanup(storage, origin, schedule.dueAt).last.outcome, 'failed')
  assert.equal(JSON.parse(values.get(keyOfArticle)).entries.length, 1)

  failArticle = false
  schedule = offline.scheduleBlogOfflineCleanup(storage, origin, result.schedule,
    { minExpiredDays: 0, intervalDays: 1 }, result.schedule.dueAt)
  failReport = true
  result = offline.runDueBlogOfflineCleanup(storage, origin, schedule.dueAt)
  assert.equal(result.reportSaved, false)
  assert.equal(result.schedule.last.outcome, 'ok', 'this panel knows the actual deletion result')
  assert.equal(JSON.parse(values.get(keyOfArticle)).entries.length, 0)
  assert.equal(offline.readBlogOfflineCleanup(storage, origin, schedule.dueAt).last.outcome, 'unknown',
    'a reopened panel must not infer success from an incomplete report write')
})

const scheduledPanel = options => mountLibrary(undefined, false, { timers: true, ...options })
const scheduled = h => JSON.parse(h.values.get(scheduleKey))
const disable = '关闭自动清理并清除计划和报告'

test('Block90 a pending rule preview postpones due automatic cleanup until the visitor cancels or applies it', async () => {
  const h = scheduledPanel()
  try {
    const raw = putSnapshots(h, [snapshotAt(h, 'expired', h.now - offline.BLOG_OFFLINE_STORAGE_TTL)])
    await h.click('刷新本机列表')
    await h.click('开启自动清理')
    h.openDetails('本机清理规则预设')
    h.setInput('预设名称', '到期前确认')
    await h.click('保存当前规则预设')
    await h.click('预览此规则')
    await h.tick(h.now + day)
    assert.equal(h.values.get(key), raw, 'a visible rule preview blocks a due destructive run')
    assert.equal(scheduled(h).last, null)
    assert.match(h.text(), /本次只提醒，未执行/u)
    await h.click('取消规则预览')
    await h.tick(h.now + day + 60_000)
    assert.equal(scheduled(h).last.removedCount, 1, 'the next poll runs only after the pending preview is cleared')
  } finally { h.stop() }
})

test('Block74 automatic cleanup requires explicit opt-in, waits a full cycle and respects exact whole-library thresholds', async () => {
  for (const days of [0, 3, 7]) {
    const h = scheduledPanel()
    try {
      const due = h.now + day, cutoff = due - days * day
      const kept = [snapshotAt(h, 'young', cutoff + 1), snapshotAt(h, 'live', due + day)]
      const raw = putSnapshots(h, [snapshotAt(h, 'boundary', cutoff), ...kept])
      await h.click('刷新本机列表')
      await h.click('有效副本')
      await h.click(days ? `自动清理 · 过期满 ${days} 天` : '自动清理 · 已过期（不限天数）')
      assert.match(h.text(), /自动清理已关闭/)
      assert.equal(h.timers.size, 0)
      assert.equal(h.values.has(scheduleKey), false)
      assert.equal(h.button('已过期（不限天数）').props['aria-pressed'], true, 'manual settings stay independent')
      await h.click('开启自动清理')
      assert.equal(scheduled(h).enabled, true)
      assert.equal(scheduled(h).dueAt, due)
      assert.equal(scheduled(h).minExpiredDays, days)
      assert.equal(scheduled(h).last, null)
      h.storageCalls.length = 0
      await h.tick(due - 1)
      assert.deepEqual(h.storageCalls, ['getItem'], 'only poll the small policy key before it is due')
      assert.equal(h.values.get(key), raw)
      await h.tick(due)
      assert.deepEqual(JSON.parse(h.values.get(key)).entries, kept)
      assert.deepEqual(scheduled(h).last, { at: due, minExpiredDays: days, outcome: 'ok', removedCount: 1, retainedCount: 0 })
      assert.equal(scheduled(h).dueAt, due + day)
      assert.doesNotMatch(h.values.get(scheduleKey), /boundary|young|live|正文/)
      assert.match(h.text(), /清理 1 篇，跳过 0 篇/)
      assert.match(h.text(), /已存 2 \/ 10 篇/)
      assert.equal(h.timers.size, 2, 'schedule polling and the independent undo expiry timer')
      assert.equal(h.downloads.length, 0)
    } finally { h.stop() }
  }
})

test('Block77 scheduled report history can be filtered and downloaded without exposing article metadata', async () => {
  const h = scheduledPanel()
  try {
    await h.click('开启自动清理')
    const plan = scheduled(h)
    const reports = [
      { at: h.now - day, minExpiredDays: 3, outcome: 'ok', removedCount: 2, retainedCount: 1 },
      { at: h.now - 8 * day, minExpiredDays: 7, outcome: 'failed', removedCount: 0, retainedCount: 0 },
    ]
    const stored = { ...plan, dueAt: h.now + 20 * day, last: reports[0], reports }
    h.values.set(scheduleKey, JSON.stringify(stored))
    await h.listeners.get('storage')({ storageArea: h.storage, key: scheduleKey })
    await vue.nextTick()
    await h.click('刷新本机列表')
    await vue.nextTick()
    const reportSummary = h.nodes('details').at(-1)
    assert.ok(reportSummary)
    const search = h.nodes('input').find(node => node.props.type === 'search' && node.props.placeholder === '日期、状态、门槛或数量')
    assert.ok(search)
    assert.match(h.text(), /匹配 2 \/ 2 条/)
    assert.match(h.text(), /成功 1 \/ 2 次（含失败／未知共 2 次的成功比例 50.0%）.*失败 1 次、结果未知 0 次/u)
    assert.match(h.text(), /零移除 0 次、实际移除 1 次/u)
    assert.match(h.text(), /确认数量：移除 2 篇、保留 1 篇；平均每次成功移除 2 篇/u)
    assert.match(h.text(), /单次最多移除 2 篇／保留 1 篇/u)
    assert.match(h.text(), /3 天（成功 1、失败 0、未知 0）；7 天（成功 0、失败 1、未知 0）/u)
    const reportLink = () => h.nodes('a').find(node => node.props.download?.startsWith('tangwz-blog-cleanup-reports-'))
    assert.equal(reportLink().props.download, 'tangwz-blog-cleanup-reports-all-all.json')
    const parsed = JSON.parse(decodeURIComponent(reportLink().props.href.split(',')[1]))
    assert.deepEqual(parsed.reports.map(row => row.outcome), ['ok', 'failed'])
    assert.equal(JSON.stringify(parsed).includes('current'), false)
    assert.equal(JSON.stringify(parsed).includes('slug'), false)
    const format = h.nodes('select').find(node => node.props['aria-label'] === '清理报告导出格式')
    assert.ok(format)
    format.props.onChange({ target: { value: 'csv' } }); await vue.nextTick()
    assert.equal(reportLink().props.download, 'tangwz-blog-cleanup-reports-all-all.csv')
    const csv = decodeURIComponent(reportLink().props.href.split(',')[1]).replace(/^﻿/u, '')
    assert.match(csv, /^执行时间,到期门槛（天）,结果,移除篇数,保留篇数/mu)
    assert.match(csv, /成功|失败/u)
    assert.equal(csv.includes('slug'), false)
    format.props.onChange({ target: { value: 'json' } }); await vue.nextTick()
    assert.equal(JSON.stringify(parsed).includes('slug'), false)
    search.props.onInput({ target: { value: '失败' } }); await vue.nextTick()
    assert.match(h.text(), /匹配 1 \/ 2 条/)
    assert.equal(reportLink().props.download, 'tangwz-blog-cleanup-reports-all-all.json')
    const filters = h.nodes('div').find(node => node.props['aria-label'] === '搜索和筛选清理报告')
    assert.ok(filters)
    const selects = () => h.nodes('select')
    const filterSelect = label => h.nodes('select').find(node => node.props['aria-label'] === label)
    assert.equal(selects().filter(node => node.props['aria-label'] !== '清理报告导出格式').length, 5)
    filterSelect('清理报告状态').props.onChange({ target: { value: 'ok' } }); await vue.nextTick()
    assert.match(h.text(), /匹配 0 \/ 2 条/)
    filterSelect('清理报告状态').props.onChange({ target: { value: 'failed' } }); await vue.nextTick()
    filterSelect('清理报告时间范围').props.onChange({ target: { value: '7d' } }); await vue.nextTick()
    assert.match(h.text(), /匹配 0 \/ 2 条/)
    filterSelect('清理报告时间范围').props.onChange({ target: { value: 'all' } }); await vue.nextTick()
    filterSelect('清理报告状态').props.onChange({ target: { value: 'all' } }); await vue.nextTick()
    search.props.onInput({ target: { value: '' } }); await vue.nextTick()
    assert.match(h.text(), /匹配 2 \/ 2 条/)
    search.props.onInput({ target: { value: '失败' } }); await vue.nextTick()
    assert.match(h.text(), /匹配 1 \/ 2 条/)
    filterSelect('清理报告状态').props.onChange({ target: { value: 'ok' } }); await vue.nextTick()
    assert.match(h.text(), /匹配 0 \/ 2 条/)
    filterSelect('清理报告状态').props.onChange({ target: { value: 'all' } }); await vue.nextTick()
    search.props.onInput({ target: { value: '' } }); await vue.nextTick()
    filterSelect('清理报告最少移除数').props.onChange({ target: { value: '3' } }); await vue.nextTick()
    assert.match(h.text(), /匹配 0 \/ 2 条/)
    filterSelect('清理报告最少移除数').props.onChange({ target: { value: '1' } }); await vue.nextTick()
    assert.match(h.text(), /匹配 1 \/ 2 条/)
    const removable = h.nodes('div').find(node => node.props['aria-label'] === '当前生效的清理报告筛选')
    assert.ok(removable)
    const clearMinimum = h.nodes('button').find(node => node.props['aria-label'] === '移除至少移除 1 篇')
    assert.ok(clearMinimum)
    clearMinimum.props.onClick(); await vue.nextTick()
    assert.match(h.text(), /匹配 2 \/ 2 条/)
    assert.equal(h.values.get(scheduleKey), JSON.stringify(stored), 'removing a report filter never writes the schedule')
    filterSelect('清理报告最少移除数').props.onChange({ target: { value: '1' } }); await vue.nextTick()
    assert.match(h.text(), /匹配 1 \/ 2 条/)
    filterSelect('清理报告最少移除数').props.onChange({ target: { value: 'all' } }); await vue.nextTick()
    filterSelect('清理报告最少保留数').props.onChange({ target: { value: '1' } }); await vue.nextTick()
    assert.match(h.text(), /匹配 1 \/ 2 条/)
    filterSelect('清理报告最少保留数').props.onChange({ target: { value: '3' } }); await vue.nextTick()
    assert.match(h.text(), /匹配 0 \/ 2 条/)
    assert.equal(reportLink(), undefined, 'empty filtered reports do not offer an empty export')
  } finally { h.stop() }
})

test('Block74 hidden and detached panels stop polling, resuming and reopening catch up once and preserve the last report', async () => {
  const h = scheduledPanel()
  try {
    const raw = putSnapshots(h, [snapshotAt(h, 'expired', h.now)])
    await h.click('开启自动清理')
    const scheduledTimer = [...h.timers.values()].find(timer => timer.ms === 60_000)
    assert.ok(scheduledTimer)
    const { fn } = scheduledTimer
    await h.visibility(true)
    assert.equal(h.timers.size, 0)
    h.clock = h.now + 14 * day
    h.storageCalls.length = 0
    fn()
    assert.deepEqual(h.storageCalls, [])
    assert.equal(h.values.get(key), raw)
    await h.visibility(false)
    assert.equal(scheduled(h).dueAt, h.now + 15 * day)
    assert.equal(scheduled(h).last.removedCount, 1)
    const detachedTimer = [...h.timers.values()].find(timer => timer.ms === 60_000)
    assert.ok(detachedTimer)
    const { fn: detached } = detachedTimer
    const staleSave = h.button('保存计划更改').props.onClick
    h.stop()
    h.storageCalls.length = 0
    detached(); staleSave()
    assert.deepEqual(h.storageCalls, [])
    assert.equal(h.timers.size, 0)
    assert.equal(h.listeners.size, 0)
    const next = scheduledPanel({ values: h.values, clock: h.now + 14 * day })
    try {
      await vue.nextTick()
      assert.match(next.text(), /清理 1 篇，跳过 0 篇/)
      assert.ok(next.storageCalls.every(call => call === 'getItem'))
    } finally { next.stop() }
    const empty = h.values.get(key)
    const late = scheduledPanel({ values: h.values, clock: h.now + 40 * day })
    try {
      await vue.nextTick()
      assert.match(late.text(), /清理 0 篇，跳过 0 篇/)
      assert.equal(scheduled(late).dueAt, h.now + 41 * day)
      assert.equal(h.values.get(key), empty, 'empty library is untouched')
      assert.equal(late.storageCalls.filter(call => call === 'setItem').length, 2, 'one claim and one report')
    } finally { late.stop() }
  } finally { h.stop() }
})

test('Block74 changes take effect only when saved and disabling cancels queued work without deleting articles', async () => {
  const h = scheduledPanel()
  try {
    const raw = putSnapshots(h, [snapshotAt(h, 'expired', h.now - 7 * day)])
    await h.click('开启自动清理')
    const before = h.values.get(scheduleKey)
    await h.click('每 7 天')
    await h.click('自动清理 · 过期满 3 天')
    await h.tick(h.now + day)
    assert.equal(h.values.get(key), raw)
    assert.equal(h.values.get(scheduleKey), before)
    assert.match(h.text(), /暂缓执行/)
    await h.click('保存计划更改')
    assert.equal(scheduled(h).intervalDays, 7)
    assert.equal(scheduled(h).minExpiredDays, 3)
    assert.equal(scheduled(h).dueAt, h.now + 8 * day)
    const disablePoll = [...h.timers.values()].find(timer => timer.ms === 60_000)
    assert.ok(disablePoll)
    const { fn } = disablePoll
    await h.click(disable)
    for (const [id, timer] of h.timers) if (timer.ms !== 60_000) h.timers.delete(id)
    assert.equal(h.timers.size, 0)
    assert.equal(h.values.has(scheduleKey), false)
    h.clock = h.now + 9 * day
    h.storageCalls.length = 0
    fn()
    assert.deepEqual(h.storageCalls, [])
    assert.equal(h.values.get(key), raw)
    assert.match(h.text(), /自动清理已关闭/)
  } finally { h.stop() }
})

test('Block74 pending previews, active reading, selection and pending file reads postpone the due run without losing the action', async () => {
  for (const action of ['清理过期副本', '清空本机阅读库', '阅读副本', '选择当前显示副本', '比较当前内容与保存容量', 'file']) {
    const h = scheduledPanel()
    try {
      const raw = putSnapshots(h, [snapshotAt(h, 'old', h.now - 7 * day), snapshotAt(h, 'live', h.now + 10 * day)])
      await h.click('刷新本机列表')
      await h.click('开启自动清理')
      const { promise, resolve } = Promise.withResolvers()
      let read
      if (action === 'file') read = h.loadFile(transfer(h, 'new'), { text: () => promise })
      else await h.click(action)
      await vue.nextTick()
      await h.tick(h.now + day)
      assert.equal(h.values.get(key), raw, action)
      assert.equal(scheduled(h).last, null, action)
      assert.match(h.text(), /暂缓执行/)
      if (action === 'file') {
        resolve(JSON.stringify(transfer(h, 'new')))
        await read
        await h.click('预览新增合并（1）')
        await h.tick(h.now + day)
        assert.ok(h.button('确认导入新增副本'))
        assert.equal(h.values.get(key), raw)
        await h.click('取消当前导入')
      } else if (action === '清理过期副本') await h.click('取消过期清理')
      else if (action === '清空本机阅读库') await h.click('取消清空')
      else if (action === '阅读副本') await h.click('关闭副本阅读')
      else if (action === '选择当前显示副本') await h.click('清除全部清理选择')
      else await h.click('刷新本机列表')
      await h.tick(h.now + day + 60_000)
      assert.equal(scheduled(h).last.removedCount, 1, action)
    } finally { h.stop() }
  }
})

test('Block74 an unsaved cleanup report survives polling without blocking an edit, disabling or the next cycle', async () => {
  for (const action of ['edit', 'disable', 'next']) {
    const h = scheduledPanel()
    try {
      putSnapshots(h, [snapshotAt(h, 'old', h.now - 7 * day)])
      await h.click('开启自动清理')
      const write = h.storage.setItem
      h.storage.setItem = (key, value) => {
        if (key === scheduleKey && JSON.parse(value).last?.outcome === 'ok') throw new Error('report quota')
        write(key, value)
      }
      await h.tick(h.now + day)
      h.storage.setItem = write
      // list refresh must preserve the local undo ticket, so the one-shot expiry timer remains active.
      h.timers.delete([...h.timers.keys()].find(id => h.timers.get(id).ms !== 60_000))
      await h.tick(h.now + day + 60_000)
      await h.click('刷新本机列表')
      assert.match(h.text(), /报告未能保存，仅本面板可见/)
      assert.match(h.text(), /清理 1 篇，跳过 0 篇/)
      assert.equal(scheduled(h).last.outcome, 'unknown')
      const reopened = scheduledPanel({ values: h.values, clock: h.now + day + 60_000 })
      try {
        await vue.nextTick()
        assert.match(reopened.text(), /清理数量未知/)
        assert.doesNotMatch(reopened.text(), /清理 1 篇/)
      } finally { reopened.stop() }
      if (action === 'edit') {
        await h.click('每 7 天')
        await h.click('保存计划更改')
        assert.equal(scheduled(h).intervalDays, 7)
        assert.doesNotMatch(h.text(), /其他页面已更改计划/)
      } else if (action === 'disable') {
        await h.click(disable)
        assert.equal(h.values.has(scheduleKey), false)
        assert.equal(h.timers.size, 0)
        assert.doesNotMatch(h.text(), /上次执行|报告未能保存/)
      } else {
        for (const [id, timer] of h.timers) if (timer.ms !== 60_000) h.timers.delete(id)
        await h.tick(h.now + 2 * day)
        assert.match(h.text(), /清理 0 篇，跳过 0 篇/)
        assert.doesNotMatch(h.text(), /报告未能保存/)
      }
    } finally { h.stop() }
  }
})

test('Block74 stale disable and save keep the other tab’s policy and a reload discards a local draft', async () => {
  for (const action of [disable, '保存计划更改']) {
    const h = scheduledPanel()
    try {
      await h.click('开启自动清理')
      const first = scheduled(h)
      await h.click('每 7 天')
      await h.click('重新读取计划')
      assert.equal(h.button('每 1 天').props['aria-pressed'], true)
      assert.equal(h.button('保存计划更改').props.disabled, true)
      await h.click('每 7 天')
      const other = offline.scheduleBlogOfflineCleanup(h.storage, h.origin, first, { intervalDays: 1, minExpiredDays: 3 }, h.now + 5)
      await h.click(action)
      assert.deepEqual(scheduled(h), other)
      assert.match(h.text(), /其他页面已更改计划/)
      assert.equal(h.button('自动清理 · 过期满 3 天').props['aria-pressed'], true)
      h.values.delete(scheduleKey)
      await h.listeners.get('storage')({ storageArea: h.storage, key: scheduleKey })
      await vue.nextTick()
      assert.match(h.text(), /自动清理已关闭/)
      assert.equal(h.timers.size, 0)
    } finally { h.stop() }
  }
})

test('Block74 invalid or unreadable plans pause work and explicit recovery never clears a repaired schedule', async () => {
  const h = scheduledPanel({ values: new Map([[scheduleKey, '{bad']]) })
  try {
    await vue.nextTick()
    assert.match(h.text(), /格式或来源无效/)
    assert.equal(h.timers.size, 0)
    await h.click(disable)
    assert.equal(h.values.has(scheduleKey), false)
    await h.click('开启自动清理')
    const due = scheduled(h).dueAt
    const raw = putSnapshots(h, [snapshotAt(h, 'expired', h.now - 7 * day)])
    h.failWrite = true
    await h.tick(due)
    assert.equal(h.values.get(key), raw, 'failed claim leaves articles intact')
    assert.equal(h.timers.size, 0)
    assert.match(h.text(), /计划读写失败/)
    h.failWrite = false
    const newer = offline.scheduleBlogOfflineCleanup(h.storage, h.origin, scheduled(h), { minExpiredDays: 0, intervalDays: 7 }, due)
    await h.click(disable)
    assert.deepEqual(scheduled(h), newer)
    assert.equal(h.values.get(key), raw)
    const read = h.storage.getItem
    h.storage.getItem = () => { throw new Error('denied') }
    await h.click(disable)
    assert.deepEqual(scheduled(h), newer, 'read failure is not permission to clear the key')
    h.storage.getItem = read
    await h.click('重新读取计划')
    assert.equal(h.timers.size, 1)
    await h.click(disable)
    assert.equal(h.values.has(scheduleKey), false)
  } finally { h.stop() }
})

test('Block74 cleanup rechecks both keys before deleting and retains a replaced snapshot', () => {
  for (const change of ['replaced', 'newer-library', 'disabled']) {
    const h = scheduledPanel()
    try {
      const old = snapshotAt(h, 'old', h.now - day)
      const raw = putSnapshots(h, [old])
      const replacement = JSON.stringify({ version: 1, origin: h.origin, entries: [{ ...old, revision: 42 }] })
      const plan = offline.scheduleBlogOfflineCleanup(h.storage, h.origin, null, { minExpiredDays: 0, intervalDays: 1 }, h.now)
      const read = h.storage.getItem
      let reads = 0
      h.storage.getItem = name => {
        if (name === key) {
          reads++
          if (reads === 2 && change === 'replaced' || reads === 3 && change === 'newer-library') h.values.set(key, replacement)
          if (reads === 3 && change === 'disabled') h.values.delete(scheduleKey)
        }
        return read(name)
      }
      const result = offline.runDueBlogOfflineCleanup(h.storage, h.origin, plan.dueAt)
      assert.equal(h.values.get(key), change === 'disabled' ? raw : replacement)
      if (change === 'disabled') {
        assert.equal(result, null)
        assert.equal(h.values.has(scheduleKey), false)
      } else {
        assert.equal(result.schedule.last.removedCount, 0)
        assert.equal(result.schedule.last.outcome, change === 'replaced' ? 'ok' : 'failed')
        if (change === 'replaced') assert.equal(result.schedule.last.retainedCount, 1)
      }
    } finally { h.stop() }
  }
})

test('all library controls retain 44px targets, visible keyboard focus, labels and restoration hooks', () => {
  assert.match(source, /currentEntry = computed\(\(\) => entries\.value\.find\(entry => entry\.slug === props\.slug\)\)/)
  assert.match(source, /currentEntry \? '更新本机文章副本' : '保存当前文章到本机'/)
  assert.match(source, /更新会用当前页面内容替换旧快照，并从现在重新计算有效期/)
  assert.match(source, /已用当前文章内容更新本机快照，有效期已重新计算/)
  assert.match(source, /min-height:\s*44px/)
  assert.match(source, /min-width:\s*44px/)
  assert.match(source, /button:focus-visible[^}]*outline/)
  assert.match(source, /aria-label="`阅读本机副本：\$\{entry\.title\}`"/)
  assert.match(source, /aria-label="`移除本机副本：\$\{entry\.title\}`"/)
  assert.match(source, /closeReaderButton\.value\?\.focus\(\)/)
  assert.match(source, /refreshButton\.value\?\.focus\(\)/)
  assert.match(source, /iframe[^>]*sandbox=""/)
  assert.match(source, /referrerpolicy="no-referrer"/)
})
