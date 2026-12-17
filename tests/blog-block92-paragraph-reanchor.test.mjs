import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { compileScript, parse } from '@vue/compiler-sfc'
import * as vue from 'vue'

const source = readFileSync(new URL('../src/lib/blog-paragraph-notes.ts', import.meta.url), 'utf8')
const componentSource = readFileSync(new URL('../src/components/BlogParagraphNotes.vue', import.meta.url), 'utf8')
const articleSource = readFileSync(new URL('../src/views/BlogPostView.vue', import.meta.url), 'utf8')
const transpiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const key = 'tangwz:blog-paragraph-notes'
const quote = 'moved excerpt'
function loadHelper(initial = new Map(), { readThrows = false, writeThrows = false } = {}) {
  const storage = new Map(initial)
  const module = { exports: {} }
  vm.runInNewContext(transpiled, {
    module, exports: module.exports, Date, TextEncoder, TextDecoder, JSON, Map, Set, WeakMap, Object, Array, String, Number, RegExp, Math,
    window: { localStorage: {
      getItem(name) { if (readThrows) throw new Error('blocked'); return storage.get(name) ?? null },
      setItem(name, value) { if (writeThrows) throw new Error('quota'); storage.set(name, value) },
    } },
    require(id) { throw new Error(`Unexpected import ${id}`) },
  })
  return { api: module.exports, storage, setReadThrows(value) { readThrows = value }, setWriteThrows(value) { writeThrows = value } }
}
function element(tag, { id = '', dataParagraph = false, className = '', attrs = {}, style = {}, children = [] } = {}) {
  const node = { nodeType: 1, tagName: tag.toUpperCase(), id, className, attrs, style, childNodes: [], parentElement: null, ownerDocument: null }
  Object.defineProperty(node, 'children', { get() { return this.childNodes.filter(child => child.nodeType === 1) } })
  node.childNodes = children
  for (const child of children) child.parentElement = node
  Object.defineProperty(node, 'textContent', { get() { return this.childNodes.map(child => child.textContent).join('') } })
  node.matches = selector => matches(node, selector)
  node.closest = selector => { for (let current = node; current; current = current.parentElement) if (current.matches(selector)) return current; return null }
  node.querySelectorAll = selector => descendants(node).filter(child => child.nodeType === 1 && matches(child, selector))
  node.contains = target => target === node || descendants(node).includes(target)
  node.hasAttribute = name => Object.hasOwn(node.attrs, name) || (name === 'data-paragraph' && dataParagraph)
  return node
}
function text(value) {
  return { nodeType: 3, textContent: value, parentElement: null, ownerDocument: null }
}
function descendants(root) {
  const found = []
  const visit = node => { for (const child of node.childNodes ?? []) { found.push(child); if (child.nodeType === 1) visit(child) } }
  visit(root)
  return found
}
const excludedTags = new Set(['PRE', 'CODE', 'IMG', 'BUTTON', 'INPUT', 'TEXTAREA', 'SELECT', 'SCRIPT', 'STYLE', 'SVG'])
function matches(node, selector) {
  if (selector === '.markdown') return node.className.split(/\s+/).includes('markdown')
  const list = selector.split(',').map(item => item.trim())
  return list.some(item => {
    if (item === '*') return true
    if (item === 'p[data-paragraph][id]') return node.tagName === 'P' && Boolean(node.id) && node.hasAttribute('data-paragraph')
    if (excludedTags.has(node.tagName) && item.toUpperCase() === node.tagName) return true
    if (item.startsWith('.')) return node.className.split(/\s+/).includes(item.slice(1))
    if (item === '[contenteditable]') return Object.hasOwn(node.attrs, 'contenteditable')
    if (item === '[hidden]') return Object.hasOwn(node.attrs, 'hidden')
    if (item === '[aria-hidden]') return Object.hasOwn(node.attrs, 'aria-hidden')
    if (item === '[inert]') return Object.hasOwn(node.attrs, 'inert')
    if (item === 'figcaption') return node.tagName === 'FIGCAPTION'
    return false
  })
}
function dom(paragraphSpecs) {
  const body = element('article', { className: 'markdown', children: paragraphSpecs.map(spec => {
    const make = value => typeof value === 'string' ? text(value) : element(value.tag ?? 'span', { className: value.className ?? '', attrs: value.attrs ?? {}, style: value.style ?? {}, children: (value.children ?? []).map(make) })
    return element('p', { id: spec.id, dataParagraph: true, attrs: spec.attrs ?? {}, style: spec.style ?? {}, children: spec.children.map(make) })
  }) })
  const document = {
    defaultView: { getComputedStyle(node) { return { display: 'block', visibility: 'visible', contentVisibility: 'visible', ...node.style } } },
    createTreeWalker(root, whatToShow = 4) {
      const nodes = descendants(root).filter(node => whatToShow === 1 ? node.nodeType === 1 : node.nodeType === 3)
      let index = 0
      return { nextNode() { return nodes[index++] ?? null } }
    },
    createRange() {
      return {
        setStart(node, offset) { this.start = { node, offset } },
        setEnd(node, offset) { this.end = { node, offset } },
        toString() {
          const paragraphOf = node => { for (let current = node; current; current = current.parentElement) if (current.matches?.('p[data-paragraph][id]')) return current; return null }
          const nodes = descendants(body).filter(node => node.nodeType === 3)
          const texts = nodes.filter(item => paragraphOf(item) === paragraphOf(this.start?.node))
          let offset = 0, from = -1, to = -1
          for (const item of texts) {
            const end = offset + item.textContent.length
            if (item === this.start?.node) from = offset + this.start.offset
            if (item === this.end?.node) to = offset + this.end.offset
            offset = end
          }
          return from >= 0 && to >= from ? texts.map(item => item.textContent).join('').slice(from, to) : ''
        },
        intersectsNode(target) {
          const paragraphOf = node => { for (let current = node; current; current = current.parentElement) if (current.matches?.('p[data-paragraph][id]')) return current; return null }
          const paragraph = paragraphOf(target)
          if (!paragraph || !this.start || !this.end) return false
          const texts = descendants(paragraph).filter(node => node.nodeType === 3)
          let offset = 0, start = -1, end = -1
          for (const item of texts) {
            const next = offset + item.textContent.length
            if (item === this.start.node) start = offset + this.start.offset
            if (item === this.end.node) end = offset + this.end.offset
            offset = next
          }
          const targetTexts = target.nodeType === 3 ? [target] : descendants(target).filter(node => node.nodeType === 3)
          const first = texts.indexOf(targetTexts[0]), last = texts.indexOf(targetTexts.at(-1))
          if (start < 0 || end < 0) return false
          if (first < 0 || last < 0) {
            let position = 0
            for (const item of descendants(paragraph)) {
              if (item === target) return start < position && end > position
              if (item.nodeType === 3) position += item.textContent.length
            }
            return false
          }
          let targetStart = 0, targetEnd = 0
          for (let i = 0; i < first; i++) targetStart += texts[i].textContent.length
          targetEnd = targetStart
          for (let i = first; i <= last; i++) targetEnd += texts[i].textContent.length
          return start < targetEnd && end > targetStart
        },
      }
    },
  }
  for (const node of [body, ...descendants(body)]) node.ownerDocument = document
  body.isConnected = true
  return { body, paragraphs: body.childNodes }
}
function storeNote(api, { paragraph = 'p-old', start = 0, text: savedQuote = quote, note = 'private thought' } = {}) {
  const ok = api.saveParagraphNote('essay', { paragraph, start, quote: savedQuote }, note)
  assert.equal(ok, true)
  return api.readParagraphNotes('essay').notes.at(-1)
}
function candidates(api, body, note) { return api.findParagraphNoteRepairCandidates(body, 'essay', note.id) }

const panelDescriptor = parse(componentSource).descriptor
const panelCode = ts.transpileModule(compileScript(panelDescriptor, { id: 'block92-panel', inlineTemplate: true }).content,
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
async function settle() { await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }
function panelHarness({ seed = true } = {}) {
  const h = loadHelper()
  const original = seed ? storeNote(h.api) : null
  const fixture = dom([
    { id: 'p-old', children: [{ tag: 'code', children: [quote] }] },
    { id: 'p-new', children: ['prefix ', quote] },
  ])
  const listeners = new Map(), windowListeners = new Map(), events = new Map()
  const mounted = [], unmounted = [], highlighted = new Set(), highlights = new Map()
  const document = fixture.body.ownerDocument
  const windowApi = { addEventListener(type, fn) { windowListeners.set(type, fn) }, removeEventListener(type) { windowListeners.delete(type) } }
  Object.assign(document, { hidden: false, defaultView: { getComputedStyle: node => ({ display: node.style.display ?? 'block', visibility: node.style.visibility ?? 'visible', contentVisibility: node.style.contentVisibility ?? 'visible' }) },
    getSelection: () => null, createElement: () => ({ style: {}, click() {}, remove() {} }), body: { appendChild() {} }, execCommand: () => false,
    addEventListener(type, fn) { listeners.set(type, fn) },
    removeEventListener(type) { listeners.delete(type) } })
  for (const paragraph of fixture.paragraphs) paragraph.classList = {
    add() { highlighted.add(paragraph.id) }, remove() { highlighted.delete(paragraph.id) },
  }
  fixture.body.addEventListener = (type, fn) => events.set(type, fn)
  fixture.body.removeEventListener = type => events.delete(type)
  const module = { exports: {} }
  vm.runInNewContext(panelCode, { module, exports: module.exports, document, window: windowApi, AbortController, Element: class {}, StorageEvent: class {},
    fetch: () => { throw new Error('Unexpected network') }, navigator: { clipboard: { writeText: async () => {} } }, URL: { createObjectURL: () => 'blob:fixture', revokeObjectURL() {} }, Blob, TextEncoder, TextDecoder,
    CSS: { highlights }, Highlight: class {},
    require(id) {
      if (id === 'vue') return { ...vue, withDirectives: node => node, useId: () => 'block92-fixture', onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) }
      if (id === '@/lib/blog-paragraph-notes') return h.api
      throw new Error(`Unexpected dependency ${id}`)
    },
  })
  const props = vue.shallowReactive({ slug: 'essay', body: fixture.body, path: '/blog/essay' })
  const scope = vue.effectScope()
  const render = scope.run(() => module.exports.default.setup(props, { expose() {} }))
  mounted.forEach(fn => fn())
  let stopped = false
  return { ...h, ...fixture, original, props, render: () => render({}, []), listeners, windowListeners, events, document, windowApi, highlighted,
    stop() { if (stopped) return; stopped = true; unmounted.forEach(fn => fn()); scope.stop() } }
}

test('repair actions are confined to the explicit panel and keep status outside its conditional subtree', () => {
  assert.match(articleSource, /import\(['"]@\/components\/BlogParagraphNotes\.vue['"]\)/)
  assert.match(componentSource, /const result = findParagraphNoteRepairCandidates\(props\.body, props\.slug, note\.id\)/)
  assert.match(componentSource, /role="status" aria-live="polite">\{\{ repairNotice \}\}<\/p>/)
  assert.match(componentSource, /v-if="repairNoteId === note\.id" type="button" @click="cancelRepair"/)
  const panelStart = componentSource.indexOf('<section v-if="repairNoteId || repairCandidates.length || repairPreview"')
  const panelEnd = componentSource.indexOf('</section>', panelStart)
  const liveRegion = componentSource.indexOf('role="status" aria-live="polite">{{ repairNotice }}')
  assert.ok(panelStart >= 0 && panelEnd > panelStart && liveRegion > panelEnd, 'repair status remains mounted when the panel closes')
})

function vnodeText(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(vnodeText).join('')
  return node && typeof node === 'object' && node.type !== vue.Comment ? vnodeText(node.children) : ''
}
function panelNodes(root) {
  if (Array.isArray(root)) return root.flatMap(panelNodes)
  if (!root || typeof root !== 'object') return []
  return [root, ...panelNodes(root.children)]
}
function panelButton(h, label) { return panelNodes(h.render()).find(node => node.type === 'button' && vnodeText(node) === label) }
function clickPanel(h, label, event = { isTrusted: true }) {
  const button = panelButton(h, label)
  assert.ok(button, `Rendered panel must offer ${label}`)
  assert.notEqual(button.props?.disabled, true, `${label} must be available`)
  button.props.onClick(event)
}

test('compiled panel offers unsafe-anchor repair and commits only through a separate trusted confirmation', async () => {
  const h = panelHarness(), before = h.storage.get(key)
  try {
    await settle()
    assert.ok(panelButton(h, '查找原文位置'), 'code text at the old ID must not hide the repair entry')
    assert.equal(panelButton(h, '定位摘录'), undefined)
    assert.equal(h.highlighted.size, 0)
    clickPanel(h, '查找原文位置')
    await settle()
    assert.match(vnodeText(h.render()), /1 个完全相同的原文候选/)
    assert.equal(panelButton(h, '确认修复定位'), undefined, 'search must not auto-select')
    assert.equal(h.storage.get(key), before)
    clickPanel(h, '预览此处定位')
    await settle()
    assert.match(vnodeText(h.render()), /只读确认预览/)
    assert.equal(h.storage.get(key), before)
    clickPanel(h, '确认修复定位', { isTrusted: false })
    assert.equal(h.storage.get(key), before, 'script-dispatched confirmation does not write')
    clickPanel(h, '确认修复定位')
    await settle()
    assert.deepEqual({ ...h.api.readParagraphNotes('essay').notes[0] }, { ...h.original, paragraph: 'p-new', start: 7 })
    assert.ok(panelButton(h, '定位摘录'))
    assert.equal(panelButton(h, '查找原文位置'), undefined)
    assert.equal(h.highlighted.has('p-new'), true)
    assert.match(vnodeText(h.render()), /已修复定位到段落 p-new/)
  } finally { h.stop() }
  assert.equal(h.listeners.size, 0)
  assert.equal(h.windowListeners.size, 0)
  assert.equal(h.events.size, 0)
  assert.equal(h.highlighted.size, 0)
})

test('compiled panel cancellation, hidden/page lifecycle, storage and article changes invalidate pending repairs', async () => {
  const actions = [
    h => clickPanel(h, '取消修复'),
    h => { h.document.hidden = true; h.listeners.get('visibilitychange')(); h.document.hidden = false },
    h => h.windowListeners.get('pagehide')(),
    h => h.windowListeners.get('pageshow')(),
    h => h.windowListeners.get('storage')({ key }),
    h => { h.props.slug = 'different-article' },
    h => { h.props.body = undefined },
    h => h.stop(),
  ]
  for (const action of actions) {
    const h = panelHarness(), before = h.storage.get(key)
    try {
      await settle()
      clickPanel(h, '查找原文位置')
      clickPanel(h, '预览此处定位')
      const oldConfirm = panelButton(h, '确认修复定位').props.onClick
      action(h)
      await settle()
      oldConfirm({ isTrusted: true })
      assert.equal(h.storage.get(key), before)
      assert.equal(panelButton(h, '确认修复定位'), undefined)
    } finally { h.stop() }
  }
})

test('compiled panel reports stale DOM instead of overwriting and removes old candidates on cancellation', async () => {
  const h = panelHarness(), before = h.storage.get(key)
  try {
    await settle()
    clickPanel(h, '查找原文位置')
    const oldCandidate = panelButton(h, '预览此处定位').props.onClick
    clickPanel(h, '取消定位修复')
    oldCandidate({ isTrusted: true })
    assert.equal(panelButton(h, '确认修复定位'), undefined)
    assert.match(vnodeText(h.render()), /已取消原文定位修复/)
    clickPanel(h, '查找原文位置')
    clickPanel(h, '预览此处定位')
    h.paragraphs[1].childNodes[1].textContent = 'rewritten after preview'
    clickPanel(h, '确认修复定位')
    await settle()
    assert.equal(h.storage.get(key), before)
    assert.match(vnodeText(h.render()), /正文已变化，旧预览作废且未覆盖/)
    assert.equal(panelButton(h, '确认修复定位'), undefined)
  } finally { h.stop() }
})

test('repairs a moved exact excerpt across nested inline text only after preview and preserves note fields', () => {
  const { api, storage } = loadHelper()
  const original = storeNote(api)
  const { body } = dom([{ id: 'p-new', children: ['prefix ', { children: ['moved ', { tag: 'em', children: ['excerpt'] }] }, ' suffix'] }])
  const found = candidates(api, body, original)
  assert.equal(found.ok, true)
  assert.equal(found.candidates.length, 1)
  assert.equal(found.candidates[0].paragraph, 'p-new')
  assert.equal(found.candidates[0].start, 7)
  assert.match(found.candidates[0].context, /prefix.*「moved excerpt」.*suffix/)
  assert.equal(api.readParagraphNotes('essay').notes[0].paragraph, 'p-old', 'search is read-only')
  const prepared = api.previewParagraphNoteRepair(found.candidates[0], body)
  assert.equal(prepared.ok, true)
  assert.ok(Object.isFrozen(prepared.preview))
  assert.deepEqual({ ...api.readParagraphNotes('essay').notes[0] }, { ...original }, 'selection creates no write')
  const result = api.commitParagraphNoteRepair(prepared.preview, body)
  assert.deepEqual({ ...result }, { ok: true, sessionOnly: false })
  const repaired = api.readParagraphNotes('essay').notes[0]
  assert.deepEqual({ ...repaired }, { ...original, paragraph: 'p-new', start: 7 })
  assert.equal(api.commitParagraphNoteRepair(prepared.preview, body).ok, false, 'confirmation plan is one-use')
  assert.equal(JSON.parse(storage.get(key))[0][1][0].note, original.note)
  assert.equal(JSON.parse(storage.get(key))[0][1][0].createdAt, original.createdAt)
  assert.equal(JSON.parse(storage.get(key))[0][1][0].id, original.id)
  assert.equal(JSON.parse(storage.get(key))[0][1][0].quote, original.quote)
})

test('duplicate and overlapping exact matches stay explicit candidates and never select the first automatically', () => {
  const { api } = loadHelper()
  const note = storeNote(api, { text: 'aba' })
  const { body } = dom([{ id: 'p-first', children: ['aba then aba'] }, { id: 'p-overlap', children: ['ababa'] }])
  const result = candidates(api, body, note)
  assert.equal(result.ok, true)
  assert.deepEqual(Array.from(result.candidates, item => [item.paragraph, item.start]), [['p-first', 0], ['p-first', 9], ['p-overlap', 0], ['p-overlap', 2]])
  assert.equal(api.readParagraphNotes('essay').notes[0].paragraph, 'p-old')
  const preview = api.previewParagraphNoteRepair(result.candidates[2], body)
  assert.equal(preview.ok, true)
  assert.equal(preview.preview.paragraph, 'p-overlap', 'the chosen duplicate is the only candidate previewed')
  api.cancelParagraphNoteRepairPreview(preview.preview)
  assert.equal(api.commitParagraphNoteRepair(preview.preview, body).ok, false)
  assert.equal(api.readParagraphNotes('essay').notes[0].paragraph, 'p-old')
})

test('forbidden code, image captions, hidden content and controls cannot produce repair candidates', () => {
  const { api } = loadHelper()
  const note = storeNote(api, { text: 'secret phrase' })
  const { body } = dom([
    { id: 'p-code', children: [{ tag: 'code', children: ['secret phrase'] }] },
    { id: 'p-caption', children: [{ className: 'image-caption', children: ['secret phrase'] }] },
    { id: 'p-control', children: [{ tag: 'button', children: ['secret phrase'] }] },
    { id: 'p-hidden', children: [{ attrs: { hidden: '' }, children: ['secret phrase'] }] },
    { id: 'p-real', children: ['safe prose'] },
  ])
  const result = candidates(api, body, note)
  assert.equal(result.ok, true)
  assert.equal(result.candidates.length, 0)
  assert.equal(api.readParagraphNotes('essay').notes[0].paragraph, 'p-old')
})

test('scan length, paragraph count, candidate count and overlapping work are bounded and reported', () => {
  const { api } = loadHelper()
  const note = storeNote(api, { text: 'needle' })
  const huge = dom([{ id: 'p-huge', children: ['x'.repeat(api.PARAGRAPH_REPAIR_MAX_SCAN_CHARS), 'needle'] }])
  const clipped = candidates(api, huge.body, note)
  assert.equal(clipped.ok, true)
  assert.equal(clipped.scannedCharacters, api.PARAGRAPH_REPAIR_MAX_SCAN_CHARS)
  assert.equal(clipped.truncated, true)
  assert.equal(clipped.candidates.length, 0)
  const many = dom([{ id: 'p-many', children: ['a'.repeat(800) ] }])
  const repeatedNote = storeNote(api, { text: 'aa' })
  const repeated = candidates(api, many.body, repeatedNote)
  assert.equal(repeated.ok, true)
  assert.equal(repeated.candidates.length, api.PARAGRAPH_REPAIR_MAX_CANDIDATES)
  assert.equal(repeated.truncated, true)
  assert.ok(repeated.candidates.every(item => item.start < 800))
  const tooManyParagraphs = dom(Array.from({ length: api.PARAGRAPH_REPAIR_MAX_PARAGRAPHS + 1 }, (_, index) => ({ id: `p-${index}`, children: ['none'] })))
  const limited = candidates(api, tooManyParagraphs.body, note)
  assert.equal(limited.ok, false)
  assert.equal(limited.reason, 'capacity')
})

test('no match, cancellation, forged candidate and stale article DOM do not change saved data', () => {
  const { api, storage } = loadHelper()
  const note = storeNote(api)
  const { body } = dom([{ id: 'p-new', children: ['different words'] }])
  const result = candidates(api, body, note)
  assert.equal(result.candidates.length, 0)
  assert.equal(api.readParagraphNotes('essay').notes[0].paragraph, 'p-old')
  assert.equal(api.PARAGRAPH_REPAIR_MAX_SCAN_CHARS, 300_000)
  const later = dom([{ id: 'p-new', children: ['prefix moved excerpt'] }])
  const next = candidates(api, later.body, note)
  const forged = api.previewParagraphNoteRepair({ ...next.candidates[0] }, later.body)
  assert.deepEqual({ ...forged }, { ok: false, reason: 'unavailable' })
  const actual = api.previewParagraphNoteRepair(next.candidates[0], later.body)
  assert.equal(actual.ok, true)
  later.paragraphs[0].childNodes[0].textContent = 'changed after preview'
  assert.deepEqual({ ...api.commitParagraphNoteRepair(actual.preview, later.body) }, { ok: false, reason: 'stale' })
  assert.equal(api.readParagraphNotes('essay').notes[0].paragraph, 'p-old')
  assert.deepEqual(JSON.parse(storage.get(key)), [['essay', [{ ...note }]]])
})

test('changed local storage bytes or same note content expire a pending plan without overwriting either writer', () => {
  const { api, storage } = loadHelper()
  const original = storeNote(api)
  const { body } = dom([{ id: 'p-new', children: ['moved excerpt'] }])
  const first = candidates(api, body, original)
  const firstPreview = api.previewParagraphNoteRepair(first.candidates[0], body)
  assert.equal(firstPreview.ok, true)
  storage.set(key, JSON.stringify([['elsewhere', [{ ...original, id: 'other-note', paragraph: 'p-external' }]]]))
  assert.deepEqual({ ...api.commitParagraphNoteRepair(firstPreview.preview, body) }, { ok: false, reason: 'stale' })
  assert.equal(api.readParagraphNotes('elsewhere').notes[0].id, 'other-note')
  assert.equal(api.readParagraphNotes('essay').notes.length, 0)

  const secondNote = storeNote(api, { text: 'second note excerpt' })
  const secondBody = dom([{ id: 'p-new', children: ['prefix second note excerpt'] }])
  const second = candidates(api, secondBody.body, secondNote)
  const secondPreview = api.previewParagraphNoteRepair(second.candidates[0], secondBody.body)
  assert.equal(secondPreview.ok, true)
  assert.equal(api.saveParagraphNote('essay', { paragraph: 'p-another', quote, start: 0 }, 'concurrent local edit'), true)
  assert.deepEqual({ ...api.commitParagraphNoteRepair(secondPreview.preview, secondBody.body) }, { ok: false, reason: 'stale' })
  assert.equal(api.readParagraphNotes('essay').notes.find(item => item.id === secondNote.id).paragraph, 'p-old')
})

test('candidate and confirmation plans are one-use, article-bound and cancellation leaves annotations untouched', () => {
  const { api } = loadHelper()
  const note = storeNote(api)
  const one = dom([{ id: 'p-new', children: ['moved excerpt'] }])
  const found = candidates(api, one.body, note)
  const copied = api.previewParagraphNoteRepair({ ...found.candidates[0] }, one.body)
  assert.equal(copied.ok, false)
  const selected = api.previewParagraphNoteRepair(found.candidates[0], one.body)
  assert.equal(selected.ok, true)
  const otherBody = dom([{ id: 'p-new', children: ['moved excerpt'] }])
  assert.deepEqual({ ...api.commitParagraphNoteRepair(selected.preview, otherBody.body) }, { ok: false, reason: 'stale' })
  assert.equal(api.readParagraphNotes('essay').notes[0].paragraph, 'p-old')

  const last = candidates(api, one.body, note)
  const plan = api.previewParagraphNoteRepair(last.candidates[0], one.body)
  assert.equal(plan.ok, true)
  api.cancelParagraphNoteRepairPreview(plan.preview)
  assert.equal(api.commitParagraphNoteRepair(plan.preview, one.body).ok, false)
  assert.equal(api.readParagraphNotes('essay').notes[0].paragraph, 'p-old')
})

test('CSS visibility and closed disclosures exclude both matches and context while preserving UTF-16 offsets', () => {
  const { api } = loadHelper()
  const note = storeNote(api)
  const cases = [
    { style: { display: 'none' } },
    { style: { visibility: 'hidden' } },
    { style: { visibility: 'collapse' } },
    { style: { contentVisibility: 'hidden' } },
    { attrs: { 'aria-hidden': 'true' } },
    { attrs: { inert: '' } },
    { attrs: { contenteditable: 'true' } },
    { tag: 'details', children: [{ tag: 'summary', children: ['read more'] }, quote] },
  ]
  for (const hidden of cases) {
    const fixture = dom([{ id: 'p-new', children: [{ ...hidden, children: hidden.children ?? [quote] }, ' visible'] }])
    const found = candidates(api, fixture.body, note)
    assert.equal(found.ok, true)
    assert.equal(found.candidates.length, 0, JSON.stringify(hidden))
  }
  const prefix = '😀 ', secret = 'hidden-neighbour'
  const visible = dom([{ id: 'p-new', children: [prefix, { style: { display: 'none' }, children: [secret] }, quote, ' end'] }])
  const found = candidates(api, visible.body, note)
  assert.equal(found.ok, true)
  assert.equal(found.candidates.length, 1)
  assert.equal(found.candidates[0].start, prefix.length + secret.length)
  assert.doesNotMatch(found.candidates[0].context, /hidden-neighbour/)
  const preview = api.previewParagraphNoteRepair(found.candidates[0], visible.body)
  assert.equal(preview.ok, true)
  assert.equal(api.commitParagraphNoteRepair(preview.preview, visible.body).ok, true)
})

test('closed disclosures are conservatively excluded and visibility changes expire a plan', () => {
  const { api } = loadHelper()
  const note = storeNote(api)
  const fixture = dom([{ id: 'p-new', children: [{ tag: 'details', children: [
    { tag: 'summary', children: [quote] }, { tag: 'summary', children: [quote] }, quote,
  ] }] }])
  const found = candidates(api, fixture.body, note)
  assert.equal(found.ok, true)
  assert.equal(found.candidates.length, 0)
  fixture.paragraphs[0].childNodes[0].attrs.open = ''
  const next = candidates(api, fixture.body, note)
  assert.equal(next.candidates.length, 3, 'open disclosure text and its summaries are visible prose')
  const nextPreview = api.previewParagraphNoteRepair(next.candidates[2], fixture.body)
  assert.equal(nextPreview.ok, true)
  delete fixture.paragraphs[0].childNodes[0].attrs.open
  assert.equal(api.commitParagraphNoteRepair(nextPreview.preview, fixture.body).ok, false)
  fixture.paragraphs[0].childNodes[0].attrs.open = ''
  const visible = candidates(api, fixture.body, note)
  const visiblePreview = api.previewParagraphNoteRepair(visible.candidates[0], fixture.body)
  assert.equal(visiblePreview.ok, true)
  fixture.paragraphs[0].style.visibility = 'hidden'
  assert.equal(api.commitParagraphNoteRepair(visiblePreview.preview, fixture.body).ok, false)
})

test('hidden paragraph text, structure and visibility changes remain part of the read-only snapshot', () => {
  const h = loadHelper(), note = storeNote(h.api)
  const fixture = dom([
    { id: 'p-new', children: [quote] },
    { id: 'p-hidden', style: { display: 'none' }, children: ['not a search candidate'] },
  ])
  const found = candidates(h.api, fixture.body, note)
  assert.equal(found.candidates.length, 1)
  const preview = h.api.previewParagraphNoteRepair(found.candidates[0], fixture.body)
  assert.equal(preview.ok, true)
  const before = h.storage.get(key)
  fixture.paragraphs[1].childNodes[0].textContent = 'hidden paragraph changed'
  assert.deepEqual({ ...h.api.commitParagraphNoteRepair(preview.preview, fixture.body) }, { ok: false, reason: 'stale' })
  assert.equal(h.storage.get(key), before)
})

test('bounded context keeps the suffix in reading order and never cuts a surrogate pair', () => {
  const { api } = loadHelper(), note = storeNote(api)
  const fixture = dom([{ id: 'p-new', children: ['😀'.repeat(60), quote, '🪶'.repeat(60)] }])
  const found = candidates(api, fixture.body, note)
  assert.equal(found.candidates.length, 1)
  assert.equal(found.candidates[0].context, `…${'😀'.repeat(26)}「${quote}」${'🪶'.repeat(26)}…`)
  assert.ok(found.candidates[0].context.length <= api.PARAGRAPH_REPAIR_CONTEXT_CHARS * 2 + quote.length + 4)
})

test('an unsafe old anchor is not located and can be manually repaired to a safe prose occurrence', () => {
  const { api } = loadHelper()
  const original = storeNote(api)
  const fixture = dom([
    { id: 'p-old', children: [{ tag: 'code', children: [quote] }] },
    { id: 'p-new', children: ['new prose ', quote] },
  ])
  assert.equal(api.paragraphForNote(fixture.body, original), null)
  const found = candidates(api, fixture.body, original)
  assert.equal(found.ok, true)
  assert.deepEqual(Array.from(found.candidates, item => item.paragraph), ['p-new'])
  const preview = api.previewParagraphNoteRepair(found.candidates[0], fixture.body)
  assert.equal(preview.ok, true)
  assert.equal(api.commitParagraphNoteRepair(preview.preview, fixture.body).ok, true)
  const repaired = api.readParagraphNotes('essay').notes[0]
  assert.equal(repaired.start, 'new prose '.length)
  assert.equal(api.paragraphForNote(fixture.body, repaired), fixture.paragraphs[1])
})

test('excluded descendants do not mask visible inline siblings or later prose paragraphs', () => {
  const exclusions = [
    { tag: 'code' },
    { className: 'image-caption' },
    { style: { display: 'none' } },
    { style: { visibility: 'hidden' } },
    { attrs: { 'aria-hidden': 'true' } },
    { tag: 'details' },
  ]
  for (const excluded of exclusions) {
    const { api, storage } = loadHelper(), original = storeNote(api)
    const hiddenText = `excluded ${quote} `, prefix = '😀 visible '
    const fixture = dom([
      { id: 'p-first', children: [{ children: [
        { ...excluded, children: [{ tag: 'em', children: [hiddenText] }] },
        prefix, { tag: 'strong', children: [quote] }, ' visible suffix',
      ] }] },
      { id: 'p-later', children: ['later ', { tag: 'em', children: [quote] }] },
    ])
    const before = storage.get(key)
    const found = candidates(api, fixture.body, original)
    assert.equal(found.ok, true, JSON.stringify(excluded))
    assert.deepEqual(Array.from(found.candidates, item => [item.paragraph, item.start]), [
      ['p-first', hiddenText.length + prefix.length], ['p-later', 'later '.length],
    ], JSON.stringify(excluded))
    assert.match(found.candidates[0].context, /😀 visible 「moved excerpt」 visible suffix/)
    assert.doesNotMatch(found.candidates[0].context, /excluded/)
    assert.equal(storage.get(key), before, 'mixed prose scan must stay read-only')
    const preview = api.previewParagraphNoteRepair(found.candidates[0], fixture.body)
    assert.equal(preview.ok, true)
    assert.equal(api.commitParagraphNoteRepair(preview.preview, fixture.body).ok, true)
    assert.deepEqual({ ...api.readParagraphNotes('essay').notes[0] }, {
      ...original, paragraph: 'p-first', start: hiddenText.length + prefix.length,
    })
  }
})

test('a depth-limited visibility check cannot cache visible ancestors as excluded', () => {
  const { api, storage } = loadHelper(), original = storeNote(api)
  const fixture = dom([
    { id: 'p-first', children: [quote, ' sibling ', quote] },
    { id: 'p-later', children: ['later ', quote] },
  ])
  // The first text needs more than 256 ancestor checks; only that unverified path must fail closed.
  const paragraph = fixture.paragraphs[0]
  let nested = paragraph.childNodes[0]
  for (let depth = 0; depth < 256; depth++) nested = element('span', { children: [nested] })
  nested.parentElement = paragraph
  paragraph.childNodes[0] = nested
  for (const node of [nested, ...descendants(nested)]) node.ownerDocument = fixture.body.ownerDocument
  const before = storage.get(key)
  const found = candidates(api, fixture.body, original)
  assert.equal(found.ok, true)
  assert.deepEqual(Array.from(found.candidates, item => [item.paragraph, item.start]), [
    ['p-first', quote.length + ' sibling '.length], ['p-later', 'later '.length],
  ])
  assert.equal(storage.get(key), before)
  const preview = api.previewParagraphNoteRepair(found.candidates[0], fixture.body)
  assert.equal(preview.ok, true)
  assert.equal(api.commitParagraphNoteRepair(preview.preview, fixture.body).ok, true)
})

test('ranges crossing empty image or control nodes and duplicate paragraph IDs fail closed', () => {
  for (const tag of ['img', 'button', 'input']) {
    const { api } = loadHelper(), note = storeNote(api, { text: 'leftright' })
    const fixture = dom([{ id: 'p-new', children: ['left', { tag, children: [] }, 'right'] }])
    const found = candidates(api, fixture.body, note)
    assert.equal(found.ok, true)
    assert.equal(found.candidates.length, 0)
  }
  const { api } = loadHelper(), note = storeNote(api)
  const duplicate = dom([{ id: 'p-new', children: [quote] }, { id: 'p-new', children: [quote] }])
  assert.deepEqual({ ...candidates(api, duplicate.body, note) }, { ok: false, reason: 'capacity' })
  const located = { ...note, paragraph: 'p-new' }
  assert.equal(api.paragraphForNote(duplicate.body, located), null)
})

test('blocked storage keeps a repair in memory, read failures expire plans, and write failures never prune', () => {
  for (const writeOnly of [false, true]) {
    const h = loadHelper(new Map(), writeOnly ? { writeThrows: true } : { readThrows: true })
    const note = storeNote(h.api)
    const fixture = dom([{ id: 'p-new', children: [quote] }])
    const found = candidates(h.api, fixture.body, note)
    const preview = h.api.previewParagraphNoteRepair(found.candidates[0], fixture.body)
    assert.equal(preview.ok, true)
    assert.deepEqual({ ...h.api.commitParagraphNoteRepair(preview.preview, fixture.body) }, { ok: true, sessionOnly: true })
    assert.equal(h.api.readParagraphNotes('essay').notes[0].paragraph, 'p-new')
  }
  const h = loadHelper(), note = storeNote(h.api)
  const fixture = dom([{ id: 'p-new', children: [quote] }])
  const found = candidates(h.api, fixture.body, note)
  const preview = h.api.previewParagraphNoteRepair(found.candidates[0], fixture.body)
  const before = h.storage.get(key)
  h.setReadThrows(true)
  assert.deepEqual({ ...h.api.commitParagraphNoteRepair(preview.preview, fixture.body) }, { ok: false, reason: 'unavailable' })
  assert.equal(h.storage.get(key), before)

  const writable = loadHelper(), nextNote = storeNote(writable.api)
  writable.api.saveParagraphNote('other-article', { paragraph: 'p-keep', quote: 'keep', start: 0 }, 'do not prune')
  const next = candidates(writable.api, fixture.body, nextNote)
  const prepared = writable.api.previewParagraphNoteRepair(next.candidates[0], fixture.body)
  assert.equal(prepared.ok, true)
  const originalRaw = writable.storage.get(key)
  writable.setWriteThrows(true)
  assert.deepEqual({ ...writable.api.commitParagraphNoteRepair(prepared.preview, fixture.body) }, { ok: true, sessionOnly: true })
  assert.equal(writable.storage.get(key), originalRaw)
  assert.equal(writable.api.readParagraphNotes('essay').notes[0].paragraph, 'p-new')
  assert.equal(writable.api.readParagraphNotes('other-article').notes[0].note, 'do not prune')
})

test('repair refuses storage growth at the cap without dropping any saved annotation', () => {
  const { api, storage } = loadHelper()
  const records = Array.from({ length: 120 }, (_, index) => ({
    id: `note-${index}`, paragraph: 'p-a', quote: 'q'.repeat(600), start: 0,
    note: 'n'.repeat(100), createdAt: 1,
  }))
  const rows = Array.from({ length: 6 }, (_, index) => [`article-${index}`, records.slice(index * 20, (index + 1) * 20)])
  rows[0][0] = 'essay'
  let raw = JSON.stringify(rows), needed = api.NOTES_STORAGE_LIMIT - raw.length
  assert.ok(needed > 0)
  for (const row of rows) for (const item of row[1]) {
    const extra = Math.min(300, needed)
    item.note += 'x'.repeat(extra)
    needed -= extra
  }
  raw = JSON.stringify(rows)
  assert.equal(raw.length, api.NOTES_STORAGE_LIMIT)
  storage.set(key, raw)
  const note = api.readParagraphNotes('essay').notes[0]
  const fixture = dom([{ id: `p-${'z'.repeat(70)}`, children: [note.quote] }])
  const found = candidates(api, fixture.body, note)
  const preview = api.previewParagraphNoteRepair(found.candidates[0], fixture.body)
  assert.equal(preview.ok, true)
  const before = storage.get(key)
  assert.deepEqual({ ...api.commitParagraphNoteRepair(preview.preview, fixture.body) }, { ok: false, reason: 'capacity' })
  assert.equal(storage.get(key), before)
  assert.equal(api.readParagraphNotes('article-5').notes.length, 20)
})
