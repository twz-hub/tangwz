import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileStyle, parse } from '@vue/compiler-sfc'
import { renderToString } from '@vue/server-renderer'
import ts from 'typescript'
import * as vue from 'vue'
import * as viewport from '../src/lib/blog-reading-viewport.ts'

const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const componentSource = source('src/components/BlogReadingMode.vue')
const printSource = source('src/styles/blog-print.css')
const descriptor = parse(componentSource).descriptor
const transpile = text => ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

function harness({ sourceUrl, printThrows = false } = {}) {
  const unmount = [], prints = [], focuses = []
  let modal = false
  const document = { activeElement: null, querySelector: () => modal ? {} : null }
  function element(parent = null) {
    const attributes = new Map(), listeners = new Map()
    const node = {
      parent, attributes, listeners, ownerDocument: document, isConnected: true, inert: false, guarded: false,
      matches: selector => selector === '.post-page',
      contains(target) { for (let current = target; current; current = current.parent) if (current === node) return true; return false },
      getAttribute: name => attributes.get(name) ?? null,
      setAttribute: (name, value) => attributes.set(name, value),
      removeAttribute: name => attributes.delete(name),
      addEventListener: (type, listener) => listeners.set(type, listener),
      removeEventListener(type, listener) { if (listeners.get(type) === listener) listeners.delete(type) },
      closest(selector) { return selector === '[inert]' ? (node.inert ? node : null) : (node.guarded ? node : null) },
      focus(options) { focuses.push({ node, options }); document.activeElement = node },
    }
    return node
  }
  const root = element(), body = element(root), trigger = element(root)
  body.getBoundingClientRect = () => ({ top: 100, bottom: 2100, height: 2000 })
  const props = vue.shallowReactive({ root, body, articleKey: 'essay', sourceUrl })
  const window = { location: { href: 'https://example.com/blog/essay?token=secret#heading' }, print() { prints.push('print'); if (printThrows) throw new Error('blocked') } }
  function component(inlineTemplate = false) {
    const module = { exports: {} }
    const code = compileScript(descriptor, { id: 'stage7-reading-mode', inlineTemplate }).content
    vm.runInNewContext(transpile(code), { module, exports: module.exports, window, URL, AbortController, require(id) {
      if (id === 'vue') return { ...vue, onBeforeUnmount: fn => unmount.push(fn), nextTick: fn => Promise.resolve().then(fn) }
      if (id === '@/styles/blog-print.css') return {}
      if (id === '@/lib/blog-reading-viewport') return viewport
      assert.fail(`Unexpected dependency ${id}`)
    } })
    return module.exports.default
  }
  const scope = vue.effectScope()
  const state = scope.run(() => component().setup(props, { expose() {}, emit() {} }))
  state.toggleButton.value = trigger
  document.activeElement = trigger
  let stopped = false
  return {
    root, body, trigger, props, state, prints, focuses, document, element, component,
    modal(value) { modal = value },
    escape(fields = {}) {
      const event = { key: 'Escape', target: body, prevented: false, preventDefault() { this.prevented = true }, ...fields }
      root.listeners.get('keydown')?.(event)
      return event
    },
    stop() { if (stopped) return; stopped = true; unmount.forEach(fn => fn()); scope.stop() },
  }
}

function useHarness(options, run) {
  const h = harness(options)
  try { return run(h) } finally { h.stop() }
}

test('compiled mode changes only the supplied article root, preserves actions, and restores focus on explicit exit', () => {
  useHarness({}, h => {
    assert.equal(h.state.active.value, false)
    assert.equal(h.root.attributes.size, 0)
    assert.equal(h.root.listeners.size, 0)
    h.state.toggleReadingMode()
    assert.equal(h.state.active.value, true)
    assert.equal(h.root.getAttribute('data-blog-reading-mode'), 'true')
    assert.equal(h.root.listeners.size, 1)
    assert.equal(h.body.attributes.size, 0)
    assert.equal(h.prints.length, 0)
    const articleLink = h.element(h.body)
    h.document.activeElement = articleLink
    h.state.toggleReadingMode()
    assert.equal(h.state.active.value, false)
    assert.equal(h.root.attributes.size, 0)
    assert.equal(h.root.listeners.size, 0)
    assert.equal(h.focuses.length, 1)
    assert.equal(h.focuses[0].node, h.trigger)
    assert.equal(h.focuses[0].options.preventScroll, true)
  })
})

test('Escape exits with focus restore but IME, editable controls, modal ownership and consumed/modifier keys are guarded', () => {
  useHarness({}, h => {
    h.state.toggleReadingMode()
    for (const fields of [{ isComposing: true }, { keyCode: 229 }, { defaultPrevented: true }, { ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }, { key: 'Enter' }, { target: null }, { target: h.element() }]) {
      assert.equal(h.escape(fields).prevented, false)
      assert.equal(h.state.active.value, true)
    }
    h.body.guarded = true
    assert.equal(h.escape().prevented, false)
    h.body.guarded = false
    h.modal(true)
    assert.equal(h.escape().prevented, false)
    h.modal(false)
    h.root.inert = true
    assert.equal(h.escape().prevented, false)
    h.root.inert = false
    assert.equal(h.escape().prevented, true)
    assert.equal(h.state.active.value, false)
    assert.equal(h.focuses.length, 1)
    assert.equal(h.root.listeners.size, 0)
  })
  assert.match(componentSource, /input, textarea, select, \[contenteditable\]:not\(\[contenteditable="false"\]\), \[role="textbox"\], \[role="dialog"\], \[role="alertdialog"\]/)
})

test('root, body and article replacements synchronously end mode without focus theft or leaked attributes/listeners', () => {
  for (const replacement of ['root', 'body', 'articleKey']) {
    useHarness({}, h => {
      h.state.toggleReadingMode()
      const nextRoot = h.element()
      if (replacement === 'root') h.props.root = nextRoot
      if (replacement === 'body') h.props.body = h.element(h.root)
      if (replacement === 'articleKey') h.props.articleKey = 'next'
      assert.equal(h.state.active.value, false, replacement)
      assert.equal(h.root.attributes.size, 0, replacement)
      assert.equal(h.root.listeners.size, 0, replacement)
      assert.equal(nextRoot.attributes.size, 0)
      assert.equal(h.focuses.length, 0)
      assert.equal(h.prints.length, 0)
    })
  }
  useHarness({}, h => {
    h.root.setAttribute('data-blog-reading-mode', 'previous')
    h.state.toggleReadingMode()
    h.stop()
    assert.equal(h.root.getAttribute('data-blog-reading-mode'), 'previous')
    assert.equal(h.root.listeners.size, 0)
    assert.equal(h.focuses.length, 0)
  })
})

test('invalid roots/bodies, missing article and modal contexts cannot enter or print; no external focus is stolen', () => {
  for (const invalid of ['root', 'body', 'articleKey', 'outside', 'class', 'modal', 'inert']) {
    useHarness({}, h => {
      if (invalid === 'root') h.props.root = null
      if (invalid === 'body') h.props.body = null
      if (invalid === 'articleKey') h.props.articleKey = ''
      if (invalid === 'outside') h.props.body = h.element()
      if (invalid === 'class') h.root.matches = () => false
      if (invalid === 'modal') h.modal(true)
      if (invalid === 'inert') h.root.inert = true
      h.state.toggleReadingMode()
      h.state.printArticle()
      assert.equal(h.state.active.value, false, invalid)
      assert.equal(h.root.listeners.size, 0)
      assert.equal(h.prints.length, 0)
    })
  }
  for (const condition of ['external', 'removed-trigger', 'modal']) {
    useHarness({}, h => {
      h.state.toggleReadingMode()
      if (condition === 'external') h.document.activeElement = h.element()
      if (condition === 'removed-trigger') h.trigger.isConnected = false
      if (condition === 'modal') h.modal(true)
      h.state.toggleReadingMode()
      assert.equal(h.focuses.length, 0)
      assert.equal(h.root.listeners.size, 0)
      assert.equal(h.root.attributes.size, 0)
    })
  }
})

test('printing is explicit, does not enable mode, reports browser failure and never stores preferences', () => {
  useHarness({}, h => {
    assert.equal(h.prints.length, 0)
    h.state.printArticle()
    assert.deepEqual(h.prints, ['print'])
    assert.equal(h.state.active.value, false)
    assert.equal(h.root.attributes.size, 0)
    h.state.toggleReadingMode()
    h.state.printArticle()
    assert.equal(h.prints.length, 2)
    assert.equal(h.state.active.value, true)
  })
  useHarness({ printThrows: true }, h => {
    assert.doesNotThrow(() => h.state.printArticle())
    assert.match(h.state.notice.value, /浏览器未能打开打印对话框/)
  })
  assert.doesNotMatch(componentSource, /localStorage|sessionStorage|document\.body|classList|overflow\s*=|fetch\(/)
  assert.equal((componentSource.match(/window\.print\(\)/g) ?? []).length, 1)
  assert.match(componentSource, /import '@\/styles\/blog-print.css'/)
})

test('compiled controls render native accessible buttons, honest current-view scope and a safe printable source', async () => {
  const h = harness()
  try {
    assert.equal(h.state.source.value, 'https://example.com/blog/essay')
    for (const url of ['javascript:alert(1)', 'file:///private', 'not a url']) {
      h.props.sourceUrl = url
      assert.equal(h.state.source.value, '')
    }
    h.props.sourceUrl = 'https://name:password@example.com/blog/%E6%96%87%E7%AB%A0?private=1#secret'
    assert.equal(h.state.source.value, 'https://example.com/blog/%E6%96%87%E7%AB%A0')
    const html = await renderToString(vue.createSSRApp(h.component(true), { articleKey: 'essay', sourceUrl: h.props.sourceUrl }))
    assert.match(html, /role="group" aria-label="阅读与打印"/)
    assert.equal((html.match(/<button[^>]+type="button"/g) ?? []).length, 2)
    assert.match(html, /aria-pressed="false"/)
    assert.match(html, /阅读模式减少干扰，不会保存偏好/)
    assert.match(html, /role="status" aria-live="polite"/)
    assert.match(html, /原文地址：https:\/\/example.com\/blog\/\%E6/)
    assert.doesNotMatch(html, /password|private=1|#secret/)
    assert.match(descriptor.styles[0].content, /min-height: 44px/)
    assert.match(descriptor.styles[0].content, /button:focus-visible/)
  } finally { h.stop() }
})

test('print CSS compiles, only affects the actual article route and retains title, metadata, body and source', () => {
  const result = compileStyle({ filename: 'blog-print.css', id: 'stage7-print', source: printSource })
  assert.deepEqual(result.errors, [])
  assert.match(printSource, /@media print/)
  assert.doesNotMatch(printSource, /@page|\.blog-post-page|visibility:\s*hidden/)
  // Walk parsed selector rules, not just a whole-file substring: no unqualified global output.
  const walk = node => {
    for (const child of node.nodes ?? []) {
      if (child.type === 'rule') {
        for (const selector of child.selector.split(/,(?![^()]*\))/)) {
          assert.match(selector.trim(), /^(?:\.post-page(?:[\s.[>:]|$)|body:has\(\.post-page\))/, selector)
        }
      }
      walk(child)
    }
  }
  walk(result.rawResult.root)
  const print = printSource.slice(printSource.indexOf('@media print'))
  assert.match(print, /body:has\(\.post-page\) \.backdrop/)
  assert.match(print, /\.post-page > \.container > :not\(\.post\)/)
  assert.match(print, /\.post-page \.post-title[^}]+font-size: 22pt/)
  assert.match(print, /\.post-page \.post-meta[^}]+font-size: 10pt/)
  assert.match(print, /\.post-page \.blog-print-source[^}]+display: block !important/)
  assert.match(print, /\.post-page[\s,]+\.post-page \*[^}]+color: #000 !important; background: transparent !important/)
  assert.match(print, /\.post-page \{[^}]+background: #fff !important/)
  const hiddenRules = [...print.matchAll(/([^{}]+)\{[^{}]*display: none !important;[^{}]*\}/g)].map(match => match[1])
  for (const selector of hiddenRules) assert.doesNotMatch(selector, /\.post-title|\.post-meta|\.markdown|blog-print-source/)
})

test('print overflow/pagination rules preserve code, wide tables, images and captions; reading mode never hides focus or nav/actions', () => {
  const print = printSource.slice(printSource.indexOf('@media print'))
  assert.match(print, /:is\(pre, code, \.code-lines\)[^}]+white-space: pre-wrap !important; overflow: visible !important; overflow-wrap: anywhere !important/)
  assert.match(print, /\.code-lines \{ display: block !important/)
  assert.match(print, /\.markdown table[^}]+display: table !important;[^}]+table-layout: fixed; overflow: visible !important/)
  assert.match(print, /:is\(th, td\)[^}]+min-width: 0 !important;[^}]+white-space: normal !important; overflow-wrap: anywhere !important/)
  assert.match(print, /\.markdown img[^}]+max-width: 100% !important; max-height: 220mm !important;[^}]+object-fit: contain; break-inside: avoid/)
  assert.match(print, /\.markdown thead \{ display: table-header-group/)
  assert.match(print, /orphans: 3; widows: 3/)
  assert.match(print, /\.image-caption[^}]+font-size: 9pt/)
  const screen = printSource.slice(0, printSource.indexOf('@media print'))
  assert.match(screen, /\.related-reading:not\(:focus-within\) \{ display: none/)
  assert.doesNotMatch(screen, /(?:\.page-nav|\.pn-nav|\.post-interactions|\.reading-mode-controls|\.post-outline)[^{]+\{[^}]*display: none/)
  assert.match(screen, /@media \(prefers-reduced-motion: reduce\)/)
  assert.doesNotMatch(screen, /position:\s*fixed|overflow:\s*hidden/)
})
