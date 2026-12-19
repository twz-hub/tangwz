import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as viewport from '../src/lib/blog-reading-viewport.ts'
import * as preferences from '../src/lib/blog-reading-preferences.ts'
import { bodyReadingRatio } from '../src/lib/blog-reading-memory.ts'

const source = name => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8')
const settingsSource = source('components/BlogReadingSettings.vue')
const modeSource = source('components/BlogReadingMode.vue')
const viewSource = source('views/BlogPostView.vue')

/** Deterministic Range geometry, not a browser or typography/visual acceptance. */
function geometry({ caret = true, scrollY = 1000, height = 800 } = {}) {
  const state = { phase: 0, rectReads: 0, detached: 0, visited: 0, scrollY, scrolls: [], focus: [], attrs: new Map(), selected: false, modal: false }
  const doc = { activeElement: null, documentElement: { clientWidth: 840 }, querySelector: () => state.modal ? {} : null }
  function element(tag, parent = null) {
    const attrs = new Map(), values = new Map(), listeners = new Map()
    const node = { tag, parentElement: parent, ownerDocument: doc, attrs, values, listeners, isConnected: true, hiddenCss: false,
      style: { getPropertyValue: k => values.get(k) ?? '', getPropertyPriority: () => '', setProperty(k, v) { values.set(k, v); if (k === '--blog-reading-size') state.phase = v === '1.5rem' ? 1 : 0 }, removeProperty: k => values.delete(k) },
      getAttribute: k => attrs.get(k) ?? null,
      setAttribute(k, v) { attrs.set(k, v); if (k === 'data-blog-reading-mode') state.phase = v === 'true' ? 1 : 0 },
      removeAttribute(k) { attrs.delete(k); if (k === 'data-blog-reading-mode') state.phase = 0 },
      addEventListener: (t, f) => listeners.set(t, f), removeEventListener: (t, f) => { if (listeners.get(t) === f) listeners.delete(t) },
      contains(other) { for (let p = other; p; p = p.parentElement) if (p === node) return true; return false },
      matches(selector) {
        return selector.split(',').some(s => {
          s = s.trim()
          if (s === '.post-page') return tag === 'root'
          if (s === 'details:not([open])') return tag === 'details' && !attrs.has('open')
          if (s.startsWith('[')) {
            if (s.startsWith('[contenteditable]')) return attrs.has('contenteditable') && attrs.get('contenteditable') !== 'false'
            const match = s.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/)
            return match && attrs.has(match[1]) && (match[2] === undefined || attrs.get(match[1]) === match[2])
          }
          return s[0] === '.' ? (attrs.get('class') ?? '').split(' ').includes(s.slice(1)) : s === tag
        })
      },
      closest(selector) { for (let n = node; n; n = n.parentElement) if (selector === '[inert]' ? n.attrs.has('inert') : n.matches(selector)) return n; return null },
      querySelector(selector) { return selector === 'summary' ? node.summary ?? null : null },
      focus(options) { state.focus.push({ node, options }); doc.activeElement = node },
    }
    return node
  }
  const root = element('root'), article = element('article', root), body = element('div', article), trigger = element('button', root)
  body.getBoundingClientRect = () => ({ top: 400 - state.scrollY, bottom: (state.phase ? 7400 : 4400) - state.scrollY, height: state.phase ? 7000 : 4000, left: 20, right: 820, width: 800 })
  const texts = []
  function text(data, layouts = [{ top: 1000, columns: 40 }, { top: 1580, columns: 20 }], parent = element('p', body)) {
    const node = { nodeType: 3, data, parentElement: parent, isConnected: true, layouts }
    texts.push(node)
    return node
  }
  root.ownerDocument = doc
  root.addEventListener = (type, listener) => root.listeners.set(type, listener)
  root.removeEventListener = (type, listener) => { if (root.listeners.get(type) === listener) root.listeners.delete(type) }
  const window = { innerHeight: height, innerWidth: 840, get scrollY() { return state.scrollY },
    scrollTo(value) { state.scrolls.push(value); state.scrollY = value.top },
    getComputedStyle: n => ({ display: n.hiddenCss ? 'none' : 'block', visibility: n.visibility ?? 'visible', contentVisibility: n.contentVisibility ?? 'visible', opacity: n.opacity ?? '1', writingMode: n.writingMode ?? 'horizontal-tb' }),
    location: { href: 'https://example.com/blog/essay' }, print() {},
  }
  doc.defaultView = window
  doc.createTreeWalker = supplied => {
    assert.equal(supplied, body)
    let i = 0
    return { nextNode() { state.visited++; return texts[i++] ?? null } }
  }
  doc.createRange = () => {
    let node, start = 0, end = 0
    return {
      setStart(n, offset) { node = n; start = offset }, setEnd(n, offset) { assert.equal(node, n); end = offset },
      selectNodeContents(n) { node = n; start = 0; end = n.data.length },
      getBoundingClientRect() {
        state.rectReads++
        if (node.throwRange) throw Error('no geometry')
        const layout = node.layouts[state.phase] ?? node.layouts[0]
        const lineHeight = layout.lineHeight ?? 20
        const top = layout.top + Math.floor(start / layout.columns) * lineHeight - state.scrollY
        const bottom = layout.top + (Math.floor(Math.max(start, end - 1) / layout.columns) + 1) * lineHeight - state.scrollY
        return { top, bottom, width: node.zeroBox ? 0 : 10, height: bottom - top }
      },
      detach() { state.detached++ },
    }
  }
  if (caret) doc.caretPositionFromPoint = () => ({ offsetNode: target, offset: 320 })
  const target = text('正在读的中文 mixed Latin 😀 passage. '.repeat(40))
  doc.activeElement = trigger
  return { state, doc, window, root, article, body, trigger, target, texts, element, text }
}

function compiledComponent(text, h, emit = () => {}) {
  const descriptor = parse(text).descriptor
  const code = ts.transpileModule(compileScript(descriptor, { id: 'block95-continuity' }).content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const module = { exports: {} }, unmount = []
  const values = new Map()
  const store = preferences.createBlogReadingPreferencesStore(() => ({ getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v) }))
  const imports = {
    vue: { ...vue, useId: () => 'test-settings', onBeforeUnmount: fn => unmount.push(fn), nextTick: fn => Promise.resolve().then(fn) },
    '@/lib/blog-reading-viewport': viewport,
    '@/lib/blog-reading-preferences': { ...preferences, blogReadingPreferencesStore: store },
    '@/styles/blog-print.css': {},
  }
  vm.runInNewContext(code, { window: h.window, URL, AbortController, module, exports: module.exports,
    require(id) { assert.ok(Object.hasOwn(imports, id), `unexpected import ${id}`); return imports[id] },
  })
  const props = vue.shallowReactive({ root: h.root, body: h.body, articleKey: 'essay', positionLocked: false })
  const scope = vue.effectScope()
  const state = scope.run(() => module.exports.default.setup(props, { expose() {}, emit }))
  if (state.toggleButton) state.toggleButton.value = h.trigger
  return { state, props, values, stop() { unmount.forEach(fn => fn()); scope.stop() } }
}

async function settleMode() { await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }
function samePassage(h, anchor, destination) {
  assert.equal(destination.method, 'passage')
  h.window.scrollTo({ top: destination.top, behavior: 'instant' })
  const range = h.doc.createRange()
  range.setStart(anchor.passage.node, anchor.passage.offset)
  range.setEnd(anchor.passage.node, anchor.passage.offset + 1)
  assert.equal(range.getBoundingClientRect().top, anchor.passage.viewportTop)
}

test('uneven reflow preserves an actual visible passage rather than the full-body percentage', () => {
  const h = geometry()
  const ratio = bodyReadingRatio(h.body, h.window.innerHeight)
  const anchor = viewport.captureBlogReadingPassage(h.body, h.window.innerHeight)
  assert.equal(anchor.passage.node, h.target)
  assert.equal(anchor.passage.offset, 320)
  assert.ok(Object.isFrozen(anchor.passage))
  h.state.phase = 1
  samePassage(h, anchor, viewport.resolveBlogReadingPassage(anchor, h.window.innerHeight, h.window.scrollY))
  assert.notEqual(bodyReadingRatio(h.body, h.window.innerHeight), ratio, 'unequal paragraph reflow must not force the old ratio')
  assert.equal(h.state.selected, false)
  assert.equal(h.doc.activeElement, h.trigger)
  assert.ok(h.state.detached >= 2)
})

test('bounded Range fallback works without either browser caret API, including long Unicode paragraphs', () => {
  const h = geometry({ caret: false })
  const anchor = viewport.captureBlogReadingPassage(h.body, h.window.innerHeight)
  assert.equal(anchor.passage.node, h.target)
  assert.ok(anchor.passage.offset > 0)
  assert.ok(h.state.rectReads < 40)
  h.state.phase = 1
  samePassage(h, anchor, viewport.resolveBlogReadingPassage(anchor, h.window.innerHeight, h.window.scrollY))
})

test('WebKit caret Range and UTF-16 low-surrogate offsets resolve to a whole code point', () => {
  const h = geometry()
  h.target.data = 'x'.repeat(320) + '😀' + 'z'.repeat(200)
  delete h.doc.caretPositionFromPoint
  h.doc.caretRangeFromPoint = () => ({ startContainer: h.target, startOffset: 321 })
  const anchor = viewport.captureBlogReadingPassage(h.body, 800)
  assert.equal(anchor.passage.offset, 320)
  h.state.phase = 1
  samePassage(h, anchor, viewport.resolveBlogReadingPassage(anchor, 800, h.window.scrollY))
})

test('caret hits outside the body, hidden text and excluded code/captions never become passage anchors', () => {
  for (const kind of ['outside', 'code', 'caption', 'hidden', 'inert', 'aria', 'css', 'vertical', 'opacity', 'details']) {
    const h = geometry()
    if (kind === 'outside') h.target.parentElement = h.element('p')
    if (kind === 'code') h.target.parentElement = h.element('code', h.body)
    if (kind === 'caption') h.target.parentElement.attrs.set('class', 'image-caption')
    if (kind === 'hidden') h.target.parentElement.attrs.set('hidden', '')
    if (kind === 'inert') h.target.parentElement.attrs.set('inert', '')
    if (kind === 'aria') h.target.parentElement.attrs.set('aria-hidden', 'true')
    if (kind === 'css') h.target.parentElement.hiddenCss = true
    if (kind === 'vertical') h.target.parentElement.writingMode = 'vertical-rl'
    if (kind === 'opacity') h.target.parentElement.opacity = '0'
    if (kind === 'details') h.target.parentElement = h.element('details', h.body)
    const anchor = viewport.captureBlogReadingPassage(h.body, 800)
    assert.equal(anchor.passage, undefined, kind)
    h.state.phase = 1
    assert.equal(viewport.resolveBlogReadingPassage(anchor, 800, 1000).method, 'ratio', kind)
  }
})

test('short summary text inside closed details can anchor but its closed content cannot', () => {
  const h = geometry()
  const details = h.element('details', h.body), summary = h.element('summary', details)
  details.summary = summary
  const p = h.element('p', summary)
  h.target.parentElement = p
  assert.equal(viewport.captureBlogReadingPassage(h.body, 800).passage.node, h.target)
})

test('changed text, removed nodes, hidden targets and replaced body children fall back to the old ratio', () => {
  for (const mutation of ['length', 'same-length-context', 'removed', 'outside', 'hidden', 'range']) {
    const h = geometry()
    const anchor = viewport.captureBlogReadingPassage(h.body, 800)
    h.state.phase = 1
    if (mutation === 'length') h.target.data += 'changed'
    if (mutation === 'same-length-context') h.target.data = h.target.data.slice(0, 315) + 'XXXXX' + h.target.data.slice(320)
    if (mutation === 'removed') h.target.isConnected = false
    if (mutation === 'outside') h.target.parentElement = h.element('p')
    if (mutation === 'hidden') h.target.parentElement.hiddenCss = true
    if (mutation === 'range') h.target.throwRange = true
    const result = viewport.resolveBlogReadingPassage(anchor, 800, h.window.scrollY)
    assert.equal(result.method, 'ratio', mutation)
    assert.equal(result.top, 400 + 6200 * anchor.ratio)
  }
})

test('title/footer, detached bodies and invalid dimensions never create a destination', () => {
  for (const scrollY of [0, 5000]) assert.equal(viewport.captureBlogReadingPassage(geometry({ scrollY }).body, 800), null)
  const h = geometry(), anchor = viewport.captureBlogReadingPassage(h.body, 800)
  for (const value of [0, -1, NaN, Infinity]) {
    assert.equal(viewport.captureBlogReadingPassage(h.body, value), null)
    assert.equal(viewport.resolveBlogReadingPassage(anchor, value, 1000), null)
  }
  assert.equal(viewport.resolveBlogReadingPassage(anchor, 800, NaN), null)
  h.body.isConnected = false
  assert.equal(viewport.captureBlogReadingPassage(h.body, 800), null)
  assert.equal(viewport.resolveBlogReadingPassage(anchor, 800, 1000), null)
})

test('unsupported/throwing DOM geometry retains the pre-existing body ratio fallback', () => {
  for (const failure of ['missing', 'create', 'caret', 'zero']) {
    const h = geometry()
    if (failure === 'missing') delete h.doc.createRange
    if (failure === 'create') h.doc.createRange = () => { throw Error('unsupported') }
    if (failure === 'caret') { h.doc.caretPositionFromPoint = () => { throw Error('unsupported') }; h.doc.createTreeWalker = () => { throw Error('unsupported') } }
    if (failure === 'zero') h.target.zeroBox = true
    const anchor = viewport.captureBlogReadingPassage(h.body, 800)
    assert.equal(anchor.passage, undefined, failure)
    h.state.phase = 1
    assert.equal(viewport.resolveBlogReadingPassage(anchor, 800, 1000).method, 'ratio', failure)
  }
})

test('node/character/ancestor limits fail conservatively and never create an unbounded index', () => {
  const h = geometry({ caret: false })
  h.texts.length = 0
  for (let i = 0; i < viewport.READING_PASSAGE_LIMITS.nodes + 10; i++) h.text(' ', [{ top: 0, columns: 40 }])
  const anchor = viewport.captureBlogReadingPassage(h.body, 800)
  assert.equal(anchor.passage, undefined)
  assert.equal(h.state.visited, viewport.READING_PASSAGE_LIMITS.nodes)
  const chars = geometry({ caret: false })
  chars.target.data = 'x'.repeat(viewport.READING_PASSAGE_LIMITS.characters + 1)
  assert.equal(viewport.captureBlogReadingPassage(chars.body, 800).passage, undefined)
  assert.equal(chars.state.rectReads, 0)
  const deep = geometry()
  let p = deep.body
  for (let i = 0; i < viewport.READING_PASSAGE_LIMITS.ancestors + 1; i++) p = deep.element('p', p)
  deep.target.parentElement = p
  assert.equal(viewport.captureBlogReadingPassage(deep.body, 800).passage, undefined)
})

test('compiled settings preserve passage geometry and bracket progress without storing text or new fields', () => {
  const h = geometry()
  const events = []
  const c = compiledComponent(settingsSource, h, (event, ...values) => events.push({ event, owner: values[0], value: values[1], scrollY: h.window.scrollY }))
  try {
    const anchor = viewport.captureBlogReadingPassage(h.body, 800)
    c.state.choose('fontSize', 'larger')
    assert.deepEqual(events.map(e => e.event), ['layout-start', 'layout-end'])
    assert.equal(events[0].owner, events[1].owner)
    assert.equal(events[1].value.preserved, true)
    samePassage(h, anchor, viewport.resolveBlogReadingPassage(anchor, 800, h.window.scrollY))
    assert.equal(h.state.scrolls.length, 2)
    assert.deepEqual([...c.values.keys()], [preferences.BLOG_READING_PREFERENCES_KEY])
    assert.deepEqual(JSON.parse(c.values.get(preferences.BLOG_READING_PREFERENCES_KEY)), { fontSize: 'larger', lineHeight: 'comfortable', theme: 'original' })
    assert.equal([...c.values.values()].some(v => v.includes('passage')), false)
    const before = events.length
    c.state.choose('fontSize', 'larger')
    assert.equal(events.length, before)
  } finally { c.stop() }
})

test('mode entry, explicit exit and Escape use the same passage protocol, not a timer or scroll follower', async () => {
  const h = geometry(), events = []
  const c = compiledComponent(modeSource, h, (event, ...values) => events.push({ event, owner: values[0], value: values[1] }))
  try {
    const anchor = viewport.captureBlogReadingPassage(h.body, 800)
    c.state.toggleReadingMode()
    assert.equal(c.state.active.value, true)
    assert.equal(h.state.scrolls.length, 0, 'restore waits for Vue to patch the reading hint')
    await settleMode()
    assert.equal(h.state.scrolls.length, 1)
    samePassage(h, anchor, viewport.resolveBlogReadingPassage(anchor, 800, h.window.scrollY))
    c.state.toggleReadingMode()
    assert.equal(c.state.active.value, false)
    await settleMode()
    assert.equal(h.state.scrollY, 1000)
    c.state.toggleReadingMode()
    let prevented = false
    c.state.onKeydown({ key: 'Escape', target: h.body, preventDefault() { prevented = true } })
    assert.equal(prevented, true)
    assert.equal(c.state.active.value, false)
    await settleMode()
    assert.equal(h.state.scrolls.length, 4, 'entry, exit and Escape each restore the passage; capture itself never scrolls')
    assert.equal(events.length, 8)
    assert.deepEqual(events.filter(e => e.event === 'layout-end').map(e => e.value.preserved), [true, true, false, true])
    for (let i = 0; i < events.length; i += 2) assert.equal(events[i].owner, events[i + 1].owner)
  } finally { c.stop() }
})

test('mode lock, IME, modal, replacement and disposal never schedule a stale scroll', async () => {
  const h = geometry(), events = []
  const c = compiledComponent(modeSource, h, (event, ...values) => events.push([event, ...values]))
  try {
    c.props.positionLocked = true
    c.state.toggleReadingMode()
    assert.equal(c.state.active.value, false)
    assert.equal(events.length, 0)
    c.props.positionLocked = false
    c.state.toggleReadingMode()
    await settleMode()
    for (const fields of [{ isComposing: true }, { keyCode: 229 }, { ctrlKey: true }, { defaultPrevented: true }]) {
      c.state.onKeydown({ key: 'Escape', target: h.body, preventDefault() { assert.fail('must yield') }, ...fields })
      assert.equal(c.state.active.value, true)
    }
    const scrolls = h.state.scrolls.length, count = events.length
    c.props.articleKey = 'next'
    assert.equal(c.state.active.value, false)
    assert.equal(h.state.scrolls.length, scrolls)
    assert.equal(events.length, count)
    assert.equal(h.root.listeners.size, 0)
    await settleMode()
    assert.equal(h.state.scrolls.length, scrolls)
    h.state.modal = true
    c.state.toggleReadingMode()
    assert.equal(c.state.active.value, false)
    assert.equal(events.length, count)
  } finally { c.stop() }
  await settleMode()
  assert.equal(h.root.listeners.size, 0)
})

test('same-article hash/query navigation cancels pending restoration without exiting reading mode', async () => {
  for (const navigation of ['/blog/essay#next', '/blog/essay?find=word']) {
    const h = geometry(), events = []
    const c = compiledComponent(modeSource, h, (event, ...values) => events.push({ event, owner: values[0], value: values[1] }))
    try {
      c.state.toggleReadingMode()
      c.props.navigationKey = navigation
      assert.equal(c.state.active.value, true, 'following an outline link must not change the article width')
      assert.equal(h.root.getAttribute('data-blog-reading-mode'), 'true')
      await settleMode()
      assert.equal(h.state.scrolls.length, 0, 'router/hash positioning wins over the cancelled reflow')
      assert.deepEqual(events.map(event => event.event), ['layout-start', 'layout-end'])
      assert.equal(events[0].owner, events[1].owner)
      assert.equal(events[1].value.preserved, false)
      c.state.toggleReadingMode()
      await settleMode()
      assert.equal(c.state.active.value, false)
      assert.equal(h.state.scrolls.length, 1, 'a later explicit exit still works after cancellation')
    } finally { c.stop() }
  }
})

test('a modal opened during the Vue patch keeps ownership of its viewport', async () => {
  const h = geometry(), events = []
  const c = compiledComponent(modeSource, h, (event, ...values) => events.push({ event, owner: values[0], value: values[1] }))
  try {
    c.state.toggleReadingMode()
    h.state.modal = true
    await settleMode()
    assert.equal(h.state.scrolls.length, 0)
    assert.equal(events.length, 2)
    assert.equal(events[0].owner, events[1].owner)
    assert.equal(events[1].value.preserved, false)
  } finally { c.stop() }
})

test('article replacement, unmount and superseding toggles balance each start exactly once', async () => {
  for (const interruption of ['replacement', 'unmount', 'superseded']) {
    const h = geometry(), events = []
    const c = compiledComponent(modeSource, h, (event, ...values) => events.push({ event, owner: values[0], value: values[1] }))
    c.state.toggleReadingMode()
    if (interruption === 'replacement') c.props.articleKey = 'next'
    else if (interruption === 'unmount') c.stop()
    else c.state.toggleReadingMode()
    await settleMode()
    const starts = events.filter(event => event.event === 'layout-start')
    const ends = events.filter(event => event.event === 'layout-end')
    assert.equal(starts.length, ends.length, interruption)
    assert.equal(new Set(ends.map(event => event.owner)).size, ends.length, interruption)
    assert.equal(h.root.listeners.size, c.state.active.value ? 1 : 0, interruption)
    c.stop()
  }
})

test('parent ignores stale layout owners and cannot flush an intermediate reflow sample', () => {
  // Execute the actual parent handlers with deterministic timer/storage ports.
  const handlers = viewSource.slice(viewSource.indexOf('function onReadingSettingsLayoutStart('), viewSource.indexOf('function onReadingVisibility('))
  const sampling = viewSource.slice(viewSource.indexOf('function rememberReadingScroll('), viewSource.indexOf('function readingPositionBlocked('))
  const pendingCleanup = viewSource.slice(viewSource.indexOf('function clearPendingReading('), viewSource.indexOf('function flushReadingMemory('))
  const code = ts.transpileModule(`
    let settingsReflow = false, settingsReflowRevision = 0, settingsReflowOwner;
    let readingTimer, pendingReading, readingWriteRevision = 0, samples = 0, writes = 0, queued = 0;
    let readingTracking = true, disposed = false;
    const loading = { value: false }, restoringReading = { value: false }, lightbox = { value: null };
    const post = { value: { slug: 'essay' } }, markdownRef = { value: {} };
    const readReadingMemory = () => ({ checkpoint: { raw: null } });
    const timers = new Map(), callbacks = [], READING_WRITE_DELAY = 100;
    const window = { innerHeight: 800, clearTimeout: id => timers.delete(id),
      setTimeout(fn) { callbacks.push(fn); timers.set(callbacks.length, fn); return callbacks.length } };
    function cancelReadingRestore() {}
    function queueProgressUpdate() { queued++ }
    function bodyReadingRatio() { samples++; return .5 }
    function flushReadingMemory() { if (pendingReading) writes++; pendingReading = undefined; readingTimer = undefined }
    ${pendingCleanup}
    ${handlers}
    ${sampling}
    globalThis.handlers = { start: onReadingSettingsLayoutStart, end: onReadingSettingsLayoutEnd,
      sample: rememberReadingScroll, callbacks,
      state: () => ({ samples, writes, queued, locked: settingsReflow, timers: timers.size, pending: pendingReading }) };
  `, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  const context = vm.createContext({})
  vm.runInContext(code, context)
  const h = context.handlers, older = Symbol('older'), current = Symbol('current')
  h.sample()
  assert.equal(h.state().samples, 1)
  assert.equal(h.state().timers, 1)
  h.start(older)
  assert.equal(h.state().pending, undefined)
  h.callbacks[0]() // Even an already queued, cleared timer must not write.
  h.sample()
  assert.equal(h.state().samples, 1)
  assert.equal(h.state().writes, 0)
  h.start(current)
  h.end(older, { preserved: true })
  assert.equal(h.state().locked, true)
  assert.equal(h.state().samples, 1)
  h.end(current, { preserved: true })
  assert.equal(h.state().locked, false)
  assert.equal(h.state().samples, 2)
  assert.equal(h.state().queued, 1)
  h.end(older, { preserved: false })
  h.end(current, { preserved: true })
  assert.equal(h.state().samples, 2, 'duplicate/late completions cannot record again')
  h.callbacks[1]()
  assert.equal(h.state().writes, 1)
})

test('parent suppresses intermediate reflow samples and ordinary visitors gain no new panel, schema or homepage import', () => {
  assert.match(viewSource, /if \(!readingTracking \|\| settingsReflow \|\| disposed/)
  assert.match(viewSource, /<BlogReadingMode[^>]*:position-locked="restoringReading \|\| preparingAnchor"[^>]*@layout-start="onReadingSettingsLayoutStart"[^>]*@layout-end="onReadingSettingsLayoutEnd"/)
  assert.match(settingsSource, /优先保留正在读的文字位置/)
  const helper = source('lib/blog-reading-viewport.ts')
  assert.doesNotMatch(helper, /localStorage|sessionStorage|fetch\(|setTimeout|requestAnimationFrame|addEventListener|\.focus\(|getSelection|innerHTML|textContent/)
  assert.doesNotMatch(modeSource, /setTimeout|requestAnimationFrame|ResizeObserver/)
  assert.doesNotMatch(source('views/BlogListView.vue'), /blog-reading-viewport|BlogReadingSettings|BlogReadingMode/)
  assert.doesNotMatch(source('views/HomeView.vue'), /blog-reading-viewport|BlogReadingSettings|BlogReadingMode/)
  assert.equal((parse(modeSource).descriptor.template.content.match(/<button/g) ?? []).length, 2)
  assert.equal((parse(settingsSource).descriptor.template.content.match(/<section/g) ?? []).length, 1)
})
