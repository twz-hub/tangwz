import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import { renderToString } from '@vue/server-renderer'
import ts from 'typescript'
import * as vue from 'vue'

const source = readFileSync(new URL('../src/components/BlogOfflinePackage.vue', import.meta.url), 'utf8')
const compiled = compileScript(parse(source).descriptor, { id: 'offline-panel-test', inlineTemplate: true }).content
const code = ts.transpileModule(compiled, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const article = { slug: 'current-essay', title: '当前文章', content: '# 原文\n\nActual **Markdown**', author: 'tangwz', createdAt: 1_700_000_000_000 }
const output = { html: '<!doctype html><html><body>actual packaged content</body></html>', filename: 'current-essay.html', omittedImages: 2 }

function environment(generate = () => output, loadModule = () => Promise.resolve()) {
  const calls = [], blobs = [], revoked = [], clicks = [], links = [], timers = new Map()
  let serial = 0, focus = 0, importCount = 0
  const body = { children: [], appendChild(link) { this.children.push(link); link.parent = this } }
  const context = {
    Blob,
    window: { location: { origin: 'https://www.tangwz.cn' } },
    URL: {
      createObjectURL(blob) { blobs.push(blob); return `blob:offline-${blobs.length}` },
      revokeObjectURL(url) { revoked.push(url) },
    },
    document: {
      body,
      createElement(tag) {
        assert.equal(tag, 'a')
        const link = { href: '', download: '', hidden: false, parent: null,
          click() { assert.ok(body.children.includes(this)); clicks.push({ href: this.href, download: this.download, hidden: this.hidden }) },
          remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null },
          focus() { focus++ },
        }
        links.push(link)
        return link
      },
    },
    setTimeout(fn, delay) { const id = ++serial; timers.set(id, { fn, delay }); return id },
    clearTimeout(id) { timers.delete(id) },
  }
  const module = { exports: {} }
  const startImport = modulePath => {
    assert.equal(modulePath, '@/lib/blog-offline-package')
    const index = importCount++
    return loadModule(index).then(() => ({ createBlogOfflinePackage(input, origin) { calls.push({ input: { ...input }, origin }); return generate(input, origin, index) } }))
  }
  const transformed = code.replaceAll("Promise.resolve().then(() => require('@/lib/blog-offline-package'))", "__startImport('@/lib/blog-offline-package')")
  context.setTimeout = (fn, delay) => {
    if (delay === 0) return setImmediate(fn)
    const id = ++serial
    timers.set(id, { fn, delay })
    return id
  }
  vm.runInNewContext(transformed, { ...context, module, exports: module.exports, __startImport: startImport, require(id) {
    if (id === 'vue') return vue
    throw new Error(`Unexpected eager dependency: ${id}`)
  } })
  return { Panel: module.exports.default, calls, blobs, revoked, clicks, links, timers, context, body, get focus() { return focus },
    expire() { const pending = [...timers.values()]; timers.clear(); for (const timer of pending) timer.fn() },
  }
}

function mount(env = environment(), initial = article) {
  const make = (type, text = '') => vue.markRaw({ type, text, props: {}, children: [], parent: null, focused: 0, focus() { this.focused++ } })
  const renderer = vue.createRenderer({
    createElement: type => make(type), createText: text => make('#text', text), createComment: text => make('#comment', text),
    setText(node, value) { node.text = value }, setElementText(node, value) { node.text = value; node.children = [] },
    parentNode: node => node.parent, nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    patchProp(node, key, _old, value) { node.props[key] = value },
    insert(node, parent, anchor = null) {
      if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, node); node.parent = parent
    },
    remove(node) { node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = null },
  })
  const props = vue.shallowReactive({ ...initial })
  const root = make('root')
  let closes = 0, stopped = false
  const app = renderer.createApp({ render: () => vue.h(env.Panel, { ...props, onClose: () => closes++ }) })
  app.mount(root)
  const all = node => [node, ...node.children.flatMap(all)]
  const text = node => node.type === '#comment' ? '' : node.text + node.children.map(text).join('')
  return { ...env, env, props, root, nodes: type => all(root).filter(node => node.type === type), text: () => text(root),
    click(label) { const button = all(root).find(node => node.type === 'button' && text(node) === label); assert.ok(button, `Missing button: ${label}`); return button.props.onClick() },
    get closes() { return closes },
    stop() { if (!stopped) { app.unmount(); stopped = true } },
  }
}

async function generate(h) { await h.click('生成 HTML'); await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }
async function download(h) { h.click('下载 HTML'); await vue.nextTick() }
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }

test('compiled SFC does no eager generation or downloads; explicit create forwards actual article and requires another download click', async () => {
  const h = mount()
  try {
    assert.equal(h.calls.length + h.blobs.length + h.clicks.length + h.timers.size, 0)
    assert.equal(h.nodes('button').find(node => node.text === '下载 HTML').props.disabled, true)
    await generate(h)
    assert.deepEqual(h.calls, [{ input: { slug: article.slug, title: article.title, content_md: article.content, author: article.author, created_at: article.createdAt }, origin: 'https://www.tangwz.cn' }])
    assert.equal(h.clicks.length + h.blobs.length, 0)
    assert.match(h.text(), /尚未下载/)
    assert.match(h.text(), /已省略 2 张图片/)
    assert.equal(h.nodes('button').find(node => node.text === '下载 HTML').props.disabled, false)
    await download(h)
    assert.equal(h.blobs.length, 1)
    assert.equal(h.blobs[0].type, 'text/html;charset=utf-8')
    assert.equal(await h.blobs[0].text(), output.html)
    assert.deepEqual(h.clicks, [{ href: 'blob:offline-1', download: output.filename, hidden: true }])
    assert.equal(h.body.children.length, 0)
    assert.match(h.text(), /是否保存成功请查看浏览器下载列表/)
    assert.equal(h.env.focus + h.nodes('button').reduce((sum, node) => sum + node.focused, 0), 0)
  } finally { h.stop() }
})

test('compiled panel and real helper download the current Markdown as one self-contained document', async () => {
  const { createBlogOfflinePackage } = await import('../src/lib/blog-offline-package.ts')
  const current = { ...article, content: '# Current heading\n\nCURRENT **actual source**\n\n![remote](https://images.example/photo.png)' }
  const h = mount(environment(createBlogOfflinePackage), current)
  try {
    await generate(h)
    assert.equal(h.clicks.length, 0)
    await download(h)
    const html = await h.blobs[0].text()
    assert.match(html, /CURRENT <strong>actual source<\/strong>/)
    assert.match(html, /Current heading/)
    assert.match(html, /Content-Security-Policy/)
    assert.doesNotMatch(html, /<img\b|<script\b|<link\b|https:\/\/images\.example/)
    assert.match(h.text(), /已省略 1 张图片/)
  } finally { h.stop() }
})

test('download URL survives the click, repeated downloads renew its delay, expiry revokes and later download recreates it', async () => {
  const h = mount()
  try {
    await generate(h); await download(h)
    assert.deepEqual(h.revoked, [])
    assert.equal(h.timers.size, 1)
    assert.ok([...h.timers.values()][0].delay >= 60_000)
    const firstTimer = [...h.timers.keys()][0]
    await download(h)
    assert.equal(h.blobs.length, 1)
    assert.equal(h.timers.size, 1)
    assert.ok(!h.timers.has(firstTimer))
    h.expire()
    assert.deepEqual(h.revoked, ['blob:offline-1'])
    await download(h)
    assert.equal(h.blobs.length, 2)
    assert.equal(h.clicks.at(-1).href, 'blob:offline-2')
  } finally { h.stop() }
  assert.deepEqual(h.revoked, ['blob:offline-1', 'blob:offline-2'])
  assert.equal(h.timers.size, 0)
})

test('every article prop change removes generated content and revokes pending download without regenerating', async () => {
  for (const [key, value] of Object.entries({ slug: 'other', title: '另一个标题', content: 'Changed actual Markdown', author: 'lixq', createdAt: article.createdAt + 1000 })) {
    const h = mount()
    try {
      await generate(h); await download(h)
      h.props[key] = value
      await vue.nextTick()
      assert.deepEqual(h.revoked, ['blob:offline-1'], key)
      assert.equal(h.timers.size, 0)
      assert.equal(h.calls.length, 1)
      assert.ok(!h.text().includes('已准备：'))
      assert.equal(h.nodes('button').find(node => node.text === '下载 HTML').props.disabled, true)
      await generate(h)
      const mapped = { content: 'content_md', createdAt: 'created_at' }[key] || key
      assert.equal(h.calls.at(-1).input[mapped], value)
    } finally { h.stop() }
  }
})

test('re-generation invalidates the old download immediately and close revokes resources without moving focus', async () => {
  const pending = deferred()
  let count = 0
  const h = mount(environment(() => ++count === 1 ? output : pending.promise))
  try {
    await generate(h); await download(h)
    const task = h.click('重新生成 HTML')
    await vue.nextTick()
    assert.deepEqual(h.revoked, ['blob:offline-1'])
    assert.equal(h.timers.size, 0)
    assert.equal(h.nodes('button').find(node => node.text === '下载 HTML').props.disabled, true)
    assert.equal(h.nodes('section')[0].props['aria-busy'], true)
    h.click('关闭下载面板')
    await vue.nextTick()
    assert.equal(h.closes, 1)
    assert.equal(h.nodes('section').length, 0)
    pending.resolve(output)
    await task; await vue.nextTick()
    assert.equal(h.nodes('section').length, 0)
    assert.equal(h.env.focus, 0)
  } finally { h.stop() }
})

test('close and unmount revoke a ready download once and cancel its timer', async () => {
  for (const action of ['close', 'unmount']) {
    const h = mount()
    await generate(h); await download(h)
    if (action === 'close') { h.click('关闭下载面板'); await vue.nextTick(); assert.equal(h.closes, 1) }
    else h.stop()
    assert.deepEqual(h.revoked, ['blob:offline-1'])
    assert.equal(h.timers.size, 0)
    h.stop(); h.expire()
    assert.deepEqual(h.revoked, ['blob:offline-1'])
  }
})

test('stale async results and failures cannot repopulate another article or an unmounted panel; duplicate generation is suppressed', async () => {
  for (const outcome of ['resolve', 'reject']) for (const change of ['props', 'unmount']) {
    const pending = deferred()
    const h = mount(environment(() => pending.promise, () => pending.promise))
    const staleCreate = h.nodes('button').find(node => node.text === '生成 HTML').props.onClick
    const task = staleCreate()
    await vue.nextTick()
    staleCreate()
    assert.equal(h.calls.length, 0, 'the component module import remains deferred')
    if (change === 'props') { h.props.slug = 'next'; await vue.nextTick() }
    else h.stop()
    const rejection = pending.promise.catch(error => error)
    pending[outcome](outcome === 'resolve' ? output : new Error('stale error'))
    await task; await rejection; await vue.nextTick()
    assert.ok(!h.text().includes('已准备：'))
    assert.ok(!h.text().includes('HTML 生成失败'))
    assert.equal(h.blobs.length + h.clicks.length + h.timers.size, 0)
    h.stop()
    if (change === 'props') {
      assert.equal(h.calls.length, 0, 'stale work cannot generate a package for the replaced article')
      assert.equal(h.text().includes('HTML 已生成，尚未下载'), false)
    } else {
      await staleCreate()
      assert.equal(h.calls.length, 0, 'an unmounted panel does no work')
    }
  }
})

test('known generation errors have bounded useful feedback and unexpected thrown data never appears; retry remains available', async () => {
  const cases = [
    ['invalid_article', /信息不完整或格式无效/], ['invalid_source', /来源无法验证/],
    ['article_too_large', /大小限制/], ['output_too_large', /大小限制/], ['unexpected', /生成失败/],
  ]
  for (const [code, wording] of cases) {
    let fail = true
    const h = mount(environment(() => { if (fail) throw { code, message: 'secret'.repeat(100_000) }; return output }))
    try {
      await generate(h)
      assert.match(h.text(), wording)
      assert.ok(!h.text().includes('secret'))
      assert.ok(h.text().length < 1000)
      assert.equal(h.blobs.length + h.clicks.length, 0)
      assert.equal(h.nodes('button').find(node => node.text === '生成 HTML').props.disabled, false)
      fail = false
      await generate(h)
      assert.match(h.text(), /尚未下载/)
    } finally { h.stop() }
  }
})

test('download creation and native click errors revoke any URL, remove transient anchors and allow explicit retry', async () => {
  for (const stage of ['blob', 'click']) {
    const env = environment()
    const h = mount(env)
    try {
      await generate(h)
      const originalCreate = env.context.URL.createObjectURL
      const originalElement = env.context.document.createElement
      if (stage === 'blob') env.context.URL.createObjectURL = () => { throw new Error('private detail') }
      else env.context.document.createElement = tag => { const link = originalElement(tag); link.click = () => { throw new Error('private detail') }; return link }
      await download(h)
      assert.match(h.text(), /下载权限后重试/)
      assert.ok(!h.text().includes('private detail'))
      assert.equal(h.body.children.length + h.timers.size, 0)
      assert.deepEqual(h.revoked, stage === 'click' ? ['blob:offline-1'] : [])
      env.context.URL.createObjectURL = originalCreate
      env.context.document.createElement = originalElement
      await download(h)
      assert.equal(h.clicks.length, 1)
    } finally { h.stop() }
  }
})

test('SSR labels are unique, scope is truthful, controls are native 44px and panel is print-hidden without storage or eager IO', async () => {
  const env = environment(() => { throw new Error('SSR must not generate') })
  const html = await renderToString(vue.createSSRApp({ render: () => vue.h('div', [vue.h(env.Panel, article), vue.h(env.Panel, { ...article, slug: 'other' })]) }))
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1])
  assert.equal(new Set(ids).size, ids.length)
  for (const [, references] of html.matchAll(/aria-(?:labelledby|describedby)="([^"]+)"/g)) for (const id of references.split(' ')) assert.ok(ids.includes(id))
  assert.equal(env.calls.length + env.blobs.length + env.clicks.length, 0)
  assert.match(html, /不上传文章/)
  assert.match(html, /远程图片与内嵌图片/)
  assert.match(html, /不会自动保存到浏览器离线缓存/)
  assert.match(html, /不包含全站、其他文章或历史版本/)
  assert.match(source, /min-height: 44px/)
  assert.match(source, /var\(--blog-ink-strong\)/)
  assert.match(source, /@media print\s*\{\s*\.blog-offline-package\s*\{\s*display: none/)
  assert.doesNotMatch(source, /v-html|localStorage|sessionStorage|serviceWorker|fetch\(|\.focus\(/)
})
