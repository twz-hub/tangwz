import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import { renderToString } from '@vue/server-renderer'
import MarkdownIt from 'markdown-it/browser'
import ts from 'typescript'
import * as vue from 'vue'
import { paragraphAnchorId } from '../src/lib/blog-paragraph-anchor.ts'
import { applyMarkdownImageDimensions } from '../src/lib/markdown-image-size.ts'

const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const helperSource = source('src/lib/blog-paragraph-notes.ts')
const panelSource = source('src/components/BlogParagraphNotes.vue')
const articleSource = source('src/views/BlogPostView.vue')
const transpile = text => ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
const compile = (text, inlineTemplate = false) => transpile(compileScript(parse(text).descriptor, { id: 'stage7', inlineTemplate }).content)
const noop = () => {}
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
async function settle() { await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }
const storageKey = 'tangwz:blog-paragraph-notes'
const quote = { paragraph: 'p-sample', quote: '<选中的文字>', start: 0 }

function evaluate(code, globals, imports = {}) {
  const module = { exports: {} }
  vm.runInNewContext(code, { ...globals, module, exports: module.exports, require(id) {
    if (id === '@/lib/blog-recommendations') return { rankLoadedBlogRecommendations: () => [] }
    assert.ok(Object.hasOwn(imports, id), `Unexpected dependency ${id}`)
    return imports[id]
  } })
  return module.exports
}
function storageHarness({ raw, readThrows = false, writeThrows = false, clipboard = async () => {}, exec = false } = {}) {
  const store = new Map(raw === undefined ? [] : [[storageKey, raw]])
  const network = []
  const listeners = new Map(), removed = [], highlightRegistry = new Map()
  let selection = null
  const document = {
    activeElement: null, hidden: false,
    addEventListener(type, fn) { listeners.set(type, fn) },
    removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type) },
    getSelection: () => selection,
    createElement: tag => ({ tagName: tag.toUpperCase(), style: {}, select: noop, click: noop, remove() { removed.push(this) } }),
    body: { appendChild: noop }, execCommand: () => exec,
  }
  const windowListeners = new Map(), objectUrls = []
  const globals = { AbortController, TextEncoder, TextDecoder, Blob, URL: { createObjectURL: () => 'blob:fixture', revokeObjectURL: value => objectUrls.push(value) }, window: {
    addEventListener(type, fn) { windowListeners.set(type, fn) },
    removeEventListener(type, fn) { if (windowListeners.get(type) === fn) windowListeners.delete(type) },
    localStorage: {
      getItem(key) { if (readThrows) throw new Error('blocked'); return store.get(key) ?? null },
      setItem(key, value) { if (writeThrows) throw new Error('quota'); store.set(key, value) },
    },
  }, document, navigator: { clipboard: { writeText: clipboard } }, fetch: (...args) => { network.push(args); throw new Error('Unexpected network') },

    CSS: { highlights: highlightRegistry }, Highlight: class { constructor(...ranges) { this.ranges = ranges } },
  }
  const helpers = evaluate(transpile(helperSource), globals)
  return { globals, helpers, store, network, listeners, windowListeners, objectUrls, removed, highlightRegistry,
    setSelection(value) { selection = value }, setReadThrows(value) { readThrows = value }, setWriteThrows(value) { writeThrows = value } }
}

/** Tiny DOM fixture exercises real selection/range validation without browser automation. */
function prose(text = quote.quote, id = quote.paragraph) {
  const events = new Map(), classes = new Set(), children = []
  const paragraph = {
    id, nodeType: 1, textContent: text,
    classList: { add: value => classes.add(value), remove: value => classes.delete(value) },
    closest(query) { return query === 'p[data-paragraph][id]' ? this : null },
    querySelectorAll: () => children,
    focus: noop, scrollIntoView: noop,
  }
  const node = { nodeType: 3, textContent: text, parentElement: paragraph }
  const body = {
    isConnected: true, ownerDocument: null,
    contains: target => target === paragraph || target === node,
    querySelectorAll: () => [paragraph],
    addEventListener(type, fn) { events.set(type, fn) },
    removeEventListener(type, fn) { if (events.get(type) === fn) events.delete(type) },
  }
  const document = {
    createTreeWalker: () => { let seen = false; return { nextNode() { if (seen) return null; seen = true; return node } } },
    createRange: () => ({ setStart(node, offset) { this.start = { node, offset } }, setEnd(node, offset) { this.end = { node, offset } } }),
  }
  paragraph.ownerDocument = document
  function selection(start = 0, end = text.length, fields = {}) {
    const range = {
      startContainer: node, endContainer: node, startOffset: start, endOffset: end,
      toString: () => text.slice(start, end), intersectsNode: () => false,
      cloneRange: () => ({ selectNodeContents: noop, setEnd: noop, toString: () => text.slice(0, start) }),
      ...fields,
    }
    return { isCollapsed: start === end, rangeCount: 1, getRangeAt: () => range }
  }
  return { body, paragraph, node, children, events, classes, selection }
}

function panelHarness(options = {}) {
  const h = storageHarness(options), p = prose()
  const mounted = [], unmounted = []
  const globals = { ...h.globals, Element: class {} }
  p.body.ownerDocument = h.globals.document
  const component = evaluate(compile(panelSource), globals, {
    vue: { ...vue, useId: () => 'fixture', onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) },
    '@/lib/blog-paragraph-notes': h.helpers,
  }).default
  const props = vue.shallowReactive({ slug: 'essay', body: p.body, path: '/blog/essay?q=term#old' })
  const scope = vue.effectScope()
  const state = scope.run(() => component.setup(props, { expose: noop }))
  let stopped = false
  return { ...h, ...p, props, state, mount: () => mounted.forEach(fn => fn()),
    stop() { if (stopped) return; stopped = true; unmounted.forEach(fn => fn()); scope.stop() },
  }
}

test('paragraph hash IDs are deterministic and resolve duplicate text, heading conflicts and actual hash collisions', () => {
  const used = new Set(), first = paragraphAnchorId('same', used)
  assert.equal(paragraphAnchorId('same', new Set()), first)
  assert.equal(paragraphAnchorId('same', used), `${first}-2`)
  assert.equal(paragraphAnchorId('same', new Set([first, `${first}-2`])), `${first}-3`)
  const seen = new Map()
  let collision
  for (let n = 0; n < 250_000; n++) {
    const text = `paragraph ${n.toString(36)} ${Math.imul(n, 2654435761) >>> 0}`
    const id = paragraphAnchorId(text, new Set())
    if (seen.has(id)) { collision = [seen.get(id), text, id]; break }
    seen.set(id, text)
  }
  assert.ok(collision, 'fixture search must find an actual 32-bit collision')
  const ids = new Set()
  assert.equal(paragraphAnchorId(collision[0], ids), collision[2])
  assert.equal(paragraphAnchorId(collision[1], ids), `${collision[2]}-2`)
})

test('actual annotation helper validates input, isolates slugs, copies values and explicitly deletes exact IDs', () => {
  const h = storageHarness(), api = h.helpers
  for (const selected of [{ ...quote, quote: '' }, { ...quote, quote: 'x'.repeat(601) }, { ...quote, quote: 'bad\u0000' }, { ...quote, start: -1 }, { ...quote, paragraph: 'app' }]) assert.equal(api.saveParagraphNote('essay', selected, ''), false)
  for (const note of ['x'.repeat(401), 'bad\u007f']) assert.equal(api.saveParagraphNote('essay', quote, note), false)
  assert.equal(api.saveParagraphNote('bad\u0000', quote, ''), false)
  for (const slug of ['essay', '__proto__', 'constructor']) {
    assert.equal(api.saveParagraphNote(slug, quote, `<script>${slug}</script>`), true)
    const result = api.readParagraphNotes(slug)
    assert.equal(result.notes.length, 1)
    result.notes[0].quote = 'mutated'
    assert.equal(api.readParagraphNotes(slug).notes[0].quote, quote.quote)
  }
  const id = api.readParagraphNotes('essay').notes[0].id
  assert.equal(api.deleteParagraphNote('other', id), false)
  assert.equal(api.deleteParagraphNote('essay', id), true)
  assert.equal(api.deleteParagraphNote('essay', id), false)
  assert.equal(api.readParagraphNotes('__proto__').notes.length, 1)
  assert.deepEqual(h.network, [])
})

test('annotation storage caps each article, total notes/articles and serialized size; newest survives reload', () => {
  const h = storageHarness(), api = h.helpers
  for (let n = 0; n < 20; n++) assert.equal(api.saveParagraphNote('essay', { ...quote, quote: 'x'.repeat(600) }, 'x'.repeat(400)), true)
  assert.equal(api.saveParagraphNote('essay', quote, ''), false)
  for (let n = 0; n < 70; n++) {
    for (let item = 0; item < 8; item++) assert.equal(api.saveParagraphNote(`post-${n}`, { ...quote, quote: '"'.repeat(600) }, '\\'.repeat(400)), true)
    const raw = h.store.get(storageKey), rows = JSON.parse(raw)
    assert.ok(raw.length <= 100_000)
    assert.ok(rows.length <= 40)
    assert.ok(rows.reduce((sum, [, notes]) => sum + notes.length, 0) <= 120)
  }
  const restored = storageHarness({ raw: h.store.get(storageKey) })
  assert.equal(restored.helpers.readParagraphNotes('post-69').notes.length, 8)
  assert.equal(restored.helpers.readParagraphNotes('essay').notes.length, 0)
})

test('corrupt, oversized, blocked and quota-failed storage preserve session notes and deletions', () => {
  for (const options of [{ raw: '{' }, { raw: '{}' }, { raw: 'x'.repeat(100001) }, { readThrows: true }, { writeThrows: true }]) {
    const h = storageHarness(options), api = h.helpers
    assert.equal(api.saveParagraphNote('essay', quote, ''), true)
    const saved = api.readParagraphNotes('essay')
    assert.equal(saved.sessionOnly, true)
    assert.equal(saved.notes.length, 1)
    assert.equal(api.deleteParagraphNote('essay', saved.notes[0].id), true)
    assert.equal(api.readParagraphNotes('essay').notes.length, 0)
  }
  const valid = { ...quote, id: 'ok', note: 'note', createdAt: 10 }
  const h = storageHarness({ raw: JSON.stringify([['essay', [valid, valid, { ...valid, id: 'future', createdAt: 9e20 }, { ...valid, id: 'bad', note: null }, { ...valid, id: 'offset', start: 9e20 }]]]) })
  assert.equal(h.helpers.readParagraphNotes('essay').notes.length, 1)
})

test('paragraph note storage resumes persistence after a temporary read or quota failure', () => {
  for (const mode of ['read', 'write']) {
    const h = storageHarness(mode === 'read' ? { readThrows: true } : { writeThrows: true }), api = h.helpers
    assert.equal(api.saveParagraphNote('essay', quote, '第一次记在会话里'), true)
    assert.equal(api.readParagraphNotes('essay').sessionOnly, true)
    if (mode === 'read') {
      const durable = { ...quote, paragraph: 'p-old', id: 'durable', note: '恢复后找到的原摘录', createdAt: 1 }
      h.store.set(storageKey, JSON.stringify([['essay', [durable]], ['other', [{ ...durable, id: 'other-note' }]]]))
      h.setReadThrows(false)
    } else h.setWriteThrows(false)
    assert.equal(api.saveParagraphNote('essay', { ...quote, paragraph: 'p-next' }, '恢复后应落盘'), true)
    assert.equal(api.readParagraphNotes('essay').sessionOnly, false)
    const stored = JSON.parse(h.store.get(storageKey))
    const expected = mode === 'read'
      ? ['恢复后找到的原摘录', '第一次记在会话里', '恢复后应落盘']
      : ['第一次记在会话里', '恢复后应落盘']
    assert.deepEqual(stored.find(([slug]) => slug === 'essay')[1].map(note => note.note), expected)
    if (mode === 'read') assert.equal(stored.find(([slug]) => slug === 'other')[1][0].note, '恢复后找到的原摘录')
  }
})

test('paragraph note quota failures remain session-only until a write succeeds', () => {
  const h = storageHarness({ writeThrows: true }), api = h.helpers
  api.saveParagraphNote('essay', quote, '首条')
  api.saveParagraphNote('essay', { ...quote, paragraph: 'p-next' }, '配额仍满')
  assert.equal(api.readParagraphNotes('essay').sessionOnly, true)
  assert.equal(h.store.has(storageKey), false)
  h.setWriteThrows(false)
  api.saveParagraphNote('essay', { ...quote, paragraph: 'p-last' }, '配额恢复')
  assert.equal(api.readParagraphNotes('essay').sessionOnly, false)
  assert.deepEqual(JSON.parse(h.store.get(storageKey)).find(([slug]) => slug === 'essay')[1].map(note => note.note), ['首条', '配额仍满', '配额恢复'])
})

test('paragraph note recovery reapplies local deletion without discarding newer stored articles', () => {
  const h = storageHarness(), api = h.helpers
  api.saveParagraphNote('essay', quote, '应删除的本机旧摘录')
  const old = api.readParagraphNotes('essay').notes[0]
  h.setReadThrows(true)
  assert.equal(api.deleteParagraphNote('essay', old.id), true)
  h.store.set(storageKey, JSON.stringify([
    ['essay', [old, { ...old, id: 'remote-note', note: '恢复期间的另一条摘录' }]],
    ['other', [{ ...old, id: 'other-note', note: '其他文章保留' }]],
  ]))
  h.setReadThrows(false)
  assert.equal(api.saveParagraphNote('essay', { ...quote, paragraph: 'p-next' }, '重新恢复后的摘录'), true)
  const stored = JSON.parse(h.store.get(storageKey))
  assert.deepEqual(stored.find(([slug]) => slug === 'essay')[1].map(note => note.note), ['恢复期间的另一条摘录', '重新恢复后的摘录'])
  assert.equal(stored.find(([slug]) => slug === 'other')[1][0].note, '其他文章保留')
})

test('versioned annotation export is bounded, portable plaintext and excludes unselected article identities', () => {
  const h = storageHarness(), api = h.helpers
  assert.equal(api.prepareParagraphNotesExport(), null)
  api.saveParagraphNote('essay', quote, 'private note')
  api.saveParagraphNote('other', { ...quote, paragraph: 'p-other', quote: 'another' }, '')
  const one = api.prepareParagraphNotesExport('essay', 1_700_000_000_000)
  assert.ok(one)
  assert.equal(one.bytes, new TextEncoder().encode(one.text).length)
  assert.equal(one.articles, 1)
  assert.equal(one.notes, 1)
  assert.match(one.filename, /^paragraph-notes-article-\d{4}-\d{2}-\d{2}\.json$/)
  const payload = JSON.parse(one.text)
  assert.equal(payload.format, 'tangwz-paragraph-notes')
  assert.equal(payload.version, 1)
  assert.deepEqual(Object.keys(payload).sort(), ['articles', 'exportedAt', 'format', 'version'])
  assert.deepEqual(Object.keys(payload.articles[0]).sort(), ['notes', 'slug'])
  assert.deepEqual(Object.keys(payload.articles[0].notes[0]).sort(), ['createdAt', 'id', 'note', 'paragraph', 'quote', 'start'])
  assert.deepEqual(payload.articles.map(article => article.slug), ['essay'])
  assert.equal(JSON.stringify(payload).includes('other'), false)
  assert.deepEqual(JSON.parse(api.prepareParagraphNotesExport(null, 1_700_000_000_000).text).articles.map(article => article.slug), ['essay', 'other'])
  assert.equal(api.prepareParagraphNotesExport('essay', Number.MAX_SAFE_INTEGER), null)
  assert.equal(api.prepareParagraphNotesExport('essay', Date.now() + 120_000), null)
  assert.equal(h.network.length, 0)
})

test('import codec rejects oversized, malformed, duplicate, future and unknown-field backups atomically', () => {
  const h = storageHarness(), api = h.helpers
  api.saveParagraphNote('existing', quote, 'keep')
  const base = { format: 'tangwz-paragraph-notes', version: 1, exportedAt: Date.now(), articles: [{ slug: 'new', notes: [{ id: 'portable', paragraph: 'p-sample', quote: 'safe', start: 0, note: 'safe note', createdAt: Date.now() }] }] }
  const invalidQuote = { ...base.articles[0].notes[0], quote: 'bad\u0000quote' }
  const invalid = [
    'x'.repeat(api.NOTES_TRANSFER_BYTES + 1), JSON.stringify({ ...base, articles: [{ slug: 'new', notes: [{ ...base.articles[0].notes[0], note: '注'.repeat(150_000) }] }] }), '{', JSON.stringify({ ...base, version: 2 }),
    JSON.stringify({ ...base, extra: true }), JSON.stringify({ ...base, articles: [{ ...base.articles[0], notes: [{ ...base.articles[0].notes[0], extra: true }] }] }),
    JSON.stringify({ ...base, articles: [base.articles[0], base.articles[0]] }),
    JSON.stringify({ ...base, articles: [{ slug: 'bad\u0000slug', notes: base.articles[0].notes }] }),
    JSON.stringify({ ...base, articles: [{ slug: 'new', notes: [base.articles[0].notes[0], base.articles[0].notes[0]] }] }),
    JSON.stringify({ ...base, articles: [{ slug: 'new', notes: [{ ...base.articles[0].notes[0], createdAt: Date.now() + 120_000 }] }] }),
    JSON.stringify({ ...base, articles: [{ slug: 'new', notes: [invalidQuote] }] }),
  ]
  for (let index = 0; index < invalid.length; index++) {
    const text = invalid[index]
    const result = api.previewParagraphNotesImport(text)
    assert.equal(result.ok, false, `fixture ${index}: ${text.slice(0, 70)}`)
    assert.equal(api.readParagraphNotes('existing').notes[0].note, 'keep')
    assert.equal(api.readParagraphNotes('new').notes.length, 0)
  }
})

test('import preview classifies duplicates and conflicts, skips capacity, and confirmation adds only new records', () => {
  const local = [
    { id: 'existing', ...quote, note: 'same', createdAt: Date.now() - 100 },
    { id: 'local-conflict', paragraph: 'p-sample', start: 4, quote: 'local conflict', note: 'local', createdAt: Date.now() - 90 },
  ]
  const h = storageHarness({ raw: JSON.stringify([['essay', local]]) }), api = h.helpers
  const items = [
    { id: 'existing', ...quote, note: 'same', createdAt: local[0].createdAt },
    { id: 'different-id', ...quote, note: 'same', createdAt: Date.now() - 80 },
    { id: 'local-conflict', paragraph: 'p-sample', start: 4, quote: 'remote conflict', note: 'remote', createdAt: 3 },
    { id: 'new-note', paragraph: 'p-next', quote: 'new note', start: 0, note: '', createdAt: 4 },
  ]
  const result = api.previewParagraphNotesImport(JSON.stringify({ format: 'tangwz-paragraph-notes', version: 1, exportedAt: Date.now(), articles: [{ slug: 'essay', notes: items }] }))
  assert.equal(result.ok, true)
  const preview = result.preview
  assert.deepEqual([preview.added, preview.duplicates, preview.conflicts, preview.capacity, preview.excluded], [1, 2, 1, 0, 0])
  assert.deepEqual([...preview.rows].map(row => row.disposition), ['duplicate', 'duplicate', 'conflict', 'add'])
  assert.equal(api.readParagraphNotes('essay').notes.length, 2, 'preview is non-mutating')
  const committed = api.commitParagraphNotesImport(preview)
  assert.deepEqual({ ...committed }, { ok: true, added: 1, sessionOnly: false })
  const notes = api.readParagraphNotes('essay').notes
  assert.equal(notes.length, 3)
  assert.ok(notes.some(note => note.id === 'new-note'))
  assert.ok(notes.some(note => note.quote === 'local conflict'), 'conflicting local version remains intact')
  const restored = storageHarness({ raw: h.store.get(storageKey) })
  assert.ok(restored.helpers.readParagraphNotes('essay').notes.some(note => note.id === 'new-note'), 'confirmed import persists across page sessions')
  assert.equal(api.commitParagraphNotesImport(preview).ok, false, 'preview can be committed once only')
  assert.deepEqual(h.network, [])
})

test('article-only import scope excludes other slugs; no eviction when article or global caps are reached', () => {
  const h = storageHarness(), api = h.helpers
  const at = Date.now()
  const record = (id, paragraph = 'p-sample') => ({ id, paragraph, quote: 'portable', start: 0, note: '', createdAt: at })
  const articles = [{ slug: 'essay', notes: [record('one')] }, { slug: 'elsewhere', notes: [record('two')] }]
  const text = JSON.stringify({ format: 'tangwz-paragraph-notes', version: 1, exportedAt: at, articles })
  const scoped = api.previewParagraphNotesImport(text, 'essay')
  assert.equal(scoped.ok, true)
  assert.equal(scoped.preview.added, 1)
  assert.equal(scoped.preview.excluded, 1)
  assert.equal(api.commitParagraphNotesImport(scoped.preview).ok, true)
  assert.equal(api.readParagraphNotes('elsewhere').notes.length, 0)
  for (let i = 0; i < api.NOTES_PER_ARTICLE; i++) assert.equal(api.saveParagraphNote('full', { ...quote, paragraph: `p-fill-${i}`, quote: `fill${i}` }, ''), true)
  const full = api.previewParagraphNotesImport(JSON.stringify({ format: 'tangwz-paragraph-notes', version: 1, exportedAt: at,
    articles: [{ slug: 'full', notes: [record('over-limit', 'p-new')] }] }), 'full')
  assert.equal(full.ok, true)
  assert.equal(full.preview.capacity, 1)
  assert.equal(full.preview.added, 0)
  assert.equal(full.preview.rows[0].disposition, 'capacity')
  assert.equal(api.commitParagraphNotesImport(full.preview).ok, false)
  assert.equal(api.readParagraphNotes('full').notes.length, api.NOTES_PER_ARTICLE)
})

test('import accepts exactly forty articles and 120 notes but rejects article and total count overflow', () => {
  const h = storageHarness(), api = h.helpers, at = Date.now()
  const articles = Array.from({ length: 40 }, (_, article) => ({
    slug: `portable-${article}`,
    notes: Array.from({ length: 3 }, (_, index) => ({
      id: `note-${article}-${index}`, paragraph: `p-${article}-${index}`, quote: `quote ${article} ${index}`,
      start: 0, note: '', createdAt: at,
    })),
  }))
  const payload = { format: 'tangwz-paragraph-notes', version: 1, exportedAt: at, articles }
  const text = JSON.stringify(payload)
  assert.ok(new TextEncoder().encode(text).length < api.NOTES_TRANSFER_BYTES)
  const accepted = api.previewParagraphNotesImport(text)
  assert.equal(accepted.ok, true)
  assert.deepEqual([accepted.preview.added, accepted.preview.resultingArticles, accepted.preview.resultingNotes], [120, 40, 120])
  assert.equal(api.commitParagraphNotesImport(accepted.preview).ok, true)
  const tooManyArticles = api.previewParagraphNotesImport(JSON.stringify({ ...payload, articles: [...articles, { slug: 'forty-one', notes: [articles[0].notes[0]] }] }))
  assert.equal(tooManyArticles.ok, false)
  const tooManyNotes = articles.map(article => ({ ...article, notes: [...article.notes, { ...article.notes[0], id: `extra-${article.slug}` }] }))
  const overflow = api.previewParagraphNotesImport(JSON.stringify({ ...payload, articles: tooManyNotes }))
  assert.equal(overflow.ok, false)
  assert.equal(api.readParagraphNotes('portable-39').notes.length, 3, 'invalid imports do not truncate previously accepted data')
})

test('import rejects future or invalid timestamp metadata without mutating current local notes', () => {
  const h = storageHarness(), api = h.helpers, at = Date.now()
  api.saveParagraphNote('keep', quote, 'keep me')
  const record = { id: 'expired', paragraph: 'p-note', quote: 'archived', start: 0, note: '', createdAt: at - 86_400_000 }
  for (const exportedAt of [at + 120_000, Number.MAX_SAFE_INTEGER, -1, 1.5, 'now']) {
    const result = api.previewParagraphNotesImport(JSON.stringify({ format: 'tangwz-paragraph-notes', version: 1, exportedAt, articles: [{ slug: 'old', notes: [record] }] }))
    assert.equal(result.ok, false)
    assert.equal(api.readParagraphNotes('keep').notes[0].note, 'keep me')
  }
})

test('import rejects twenty-one annotations for one article and overlong serialized storage payloads', () => {
  const h = storageHarness(), api = h.helpers, at = Date.now()
  const note = (id, quoteText = 'short', noteText = '') => ({ id, paragraph: 'p-item', quote: quoteText, start: 0, note: noteText, createdAt: at })
  const article = (slug, notes) => ({ slug, notes })
  const envelope = articles => JSON.stringify({ format: 'tangwz-paragraph-notes', version: 1, exportedAt: at, articles })
  const tooMany = api.previewParagraphNotesImport(envelope([article('essay', Array.from({ length: 21 }, (_, index) => note(`note-${index}`)))]))
  assert.equal(tooMany.ok, false)
  const tooLarge = Array.from({ length: 6 }, (_, articleIndex) => article(`long-${articleIndex}`,
    Array.from({ length: 20 }, (_, noteIndex) => note(`long-${articleIndex}-${noteIndex}`, 'q'.repeat(600), 'n'.repeat(400)))))
  const largeText = envelope(tooLarge)
  assert.ok(new TextEncoder().encode(largeText).length < api.NOTES_TRANSFER_BYTES)
  const oversizedStorage = api.previewParagraphNotesImport(largeText)
  assert.equal(oversizedStorage.ok, false, 'valid per-note fields may not expand beyond local storage caps')
  assert.equal(api.readParagraphNotes('long-0').notes.length, 0)
})

test('import plan expires on local edits and storage changes, while quota failure degrades to session only', () => {
  const h = storageHarness(), api = h.helpers
  const backup = noteId => JSON.stringify({ format: 'tangwz-paragraph-notes', version: 1, exportedAt: Date.now(),
    articles: [{ slug: 'essay', notes: [{ id: noteId, ...quote, note: '', createdAt: Date.now() }] }] })
  let pending = api.previewParagraphNotesImport(backup('first'))
  assert.equal(pending.ok, true)
  api.saveParagraphNote('essay', quote, 'newer local write')
  assert.deepEqual({ ...api.commitParagraphNotesImport(pending.preview) }, { ok: false, reason: 'stale' })
  assert.equal(api.readParagraphNotes('essay').notes.length, 1)
  pending = api.previewParagraphNotesImport(backup('second'))
  assert.equal(pending.ok, true)
  h.store.set(storageKey, JSON.stringify([['external', [{ id: 'external', ...quote, note: '', createdAt: Date.now() }]]]))
  assert.deepEqual({ ...api.commitParagraphNotesImport(pending.preview) }, { ok: false, reason: 'stale' })
  assert.equal(api.readParagraphNotes('external').notes.length, 1)
  const limited = storageHarness(), limitedApi = limited.helpers
  const session = limitedApi.previewParagraphNotesImport(backup('session'))
  assert.equal(session.ok, true)
  assert.equal(session.preview.sessionOnly, false)
  limited.setReadThrows(true)
  const unavailable = limitedApi.commitParagraphNotesImport(session.preview)
  assert.deepEqual({ ...unavailable }, { ok: false, reason: 'unavailable' })
  assert.equal(limitedApi.readParagraphNotes('essay').notes.length, 0, 'unreadable persisted notes are never overwritten')
  assert.equal(limitedApi.readParagraphNotes('essay').sessionOnly, true)
  const limitedWrite = storageHarness(), limitedWriteApi = limitedWrite.helpers
  const sessionOnlyPreview = limitedWriteApi.previewParagraphNotesImport(backup('session-only'))
  assert.equal(sessionOnlyPreview.ok, true)
  limitedWrite.setWriteThrows(true)
  const saved = limitedWriteApi.commitParagraphNotesImport(sessionOnlyPreview.preview)
  assert.deepEqual({ ...saved }, { ok: true, added: 1, sessionOnly: true })
  assert.equal(limitedWriteApi.readParagraphNotes('essay').notes.length, 1)
  assert.equal(limitedWriteApi.readParagraphNotes('essay').sessionOnly, true)
})

test('import previews are opaque, immutable, bounded and individually cancellable without writes', () => {
  const h = storageHarness(), api = h.helpers
  const text = JSON.stringify({ format: 'tangwz-paragraph-notes', version: 1, exportedAt: Date.now(),
    articles: [{ slug: '__proto__', notes: [{ id: 'id', ...quote, note: '', createdAt: Date.now() }] }] })
  const first = api.previewParagraphNotesImport(text).preview
  assert.ok(Object.isFrozen(first))
  assert.ok(Object.isFrozen(first.rows))
  assert.ok(Object.isFrozen(first.rows[0].note))
  assert.equal(api.commitParagraphNotesImport({ ...first }).ok, false, 'a visible copy is not the original plan')
  const previews = Array.from({ length: 8 }, () => api.previewParagraphNotesImport(text).preview)
  assert.equal(api.commitParagraphNotesImport(first).ok, false, 'the ninth pending plan expires the oldest')
  api.cancelParagraphNotesImport(previews[0])
  assert.equal(api.commitParagraphNotesImport(previews[0]).ok, false)
  assert.equal(h.store.has(storageKey), false, 'creating or cancelling plans never persists')
  assert.equal(api.commitParagraphNotesImport(previews.at(-1)).ok, true)
  assert.equal(api.readParagraphNotes('__proto__').notes.length, 1, 'Map-backed article identifiers remain data')
  assert.deepEqual(h.network, [])
})

test('capacity previews never evict existing articles, total notes or oversized merged storage', () => {
  const at = Date.now()
  const record = (id, fill = false) => ({ id, paragraph: `p-${id.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
    quote: fill ? `${id} ${'q'.repeat(590)}` : id, start: 0, note: fill ? `${id} ${'n'.repeat(390)}` : '', createdAt: at })
  const envelope = articles => JSON.stringify({ format: 'tangwz-paragraph-notes', version: 1, exportedAt: at, articles })
  const cases = [
    { rows: Array.from({ length: 40 }, (_, index) => [`article-${index}`, [record(`old-${index}`)]]), slug: 'extra', reason: /40 篇文章/,
      imports: [record('new-0'), record('new-1')] },
    { rows: Array.from({ length: 6 }, (_, index) => [`article-${index}`, Array.from({ length: 20 }, (_, item) => record(`old-${index}-${item}`))]), slug: 'extra', reason: /120 条/,
      imports: [record('new-0'), record('new-1')] },
    { rows: Array.from({ length: 5 }, (_, index) => [`article-${index}`, Array.from({ length: 16 }, (_, item) => record(`old-${index}-${item}`, true))]), slug: 'extra', reason: /100,000/,
      imports: Array.from({ length: 20 }, (_, index) => record(`new-${index}`, true)) },
  ]
  for (const fixture of cases) {
    const raw = JSON.stringify(fixture.rows)
    assert.ok(raw.length < 100_000)
    const h = storageHarness({ raw }), api = h.helpers
    const result = api.previewParagraphNotesImport(envelope([{ slug: fixture.slug, notes: fixture.imports ?? [record('new')] }]))
    assert.equal(result.ok, true)
    assert.ok(result.preview.capacity > 0)
    assert.match(result.preview.rows.find(row => row.disposition === 'capacity').reason, fixture.reason)
    assert.equal(h.store.get(storageKey), raw, 'preview does not save or prune')
    if (result.preview.added) assert.equal(api.commitParagraphNotesImport(result.preview).ok, true)
    else assert.equal(api.commitParagraphNotesImport(result.preview).ok, false)
    for (const [slug, notes] of fixture.rows) assert.equal(api.readParagraphNotes(slug).notes.length, notes.length, 'all old annotations are retained')
    assert.equal(api.readParagraphNotes(fixture.slug).notes.length, result.preview.added, 'only previewed additions are committed')
  }
})

test('session-only import preview remains usable when reads are blocked and scope filters empty safely', () => {
  const h = storageHarness({ readThrows: true }), api = h.helpers
  const text = JSON.stringify({ format: 'tangwz-paragraph-notes', version: 1, exportedAt: Date.now(),
    articles: [{ slug: 'other', notes: [{ id: 'id', ...quote, note: '', createdAt: Date.now() }] }] })
  const scoped = api.previewParagraphNotesImport(text, 'essay')
  assert.equal(scoped.ok, true)
  assert.equal(scoped.preview.added, 0)
  assert.equal(scoped.preview.excluded, 1)
  const unscoped = api.previewParagraphNotesImport(text)
  assert.equal(unscoped.ok, true)
  assert.equal(unscoped.preview.sessionOnly, true)
  assert.equal(api.commitParagraphNotesImport(unscoped.preview).ok, true)
  assert.equal(api.readParagraphNotes('other').notes.length, 1)
})

test('compiled transfer panel keeps export local, binds one-scope previews and resets private transfer state on close/navigation', async () => {
  const h = panelHarness({ writeThrows: true })
  try {
    h.mount()
    assert.equal(h.windowListeners.has('storage'), true)
    assert.equal(h.windowListeners.has('pagehide'), true)
    assert.equal(h.windowListeners.has('pageshow'), true)
    assert.equal(h.listeners.has('visibilitychange'), true)
    h.state.toggleTransfer()
    h.helpers.saveParagraphNote('essay', quote, 'private')
    h.helpers.saveParagraphNote('elsewhere', { ...quote, paragraph: 'p-other', quote: 'another' }, '')
    h.state.prepareExport()
    assert.equal(h.state.exportPreview.value.notes, 1)
    assert.equal(h.state.exportPreview.value.articles, 1)
    assert.equal(h.network.length, 0)
    h.state.downloadExport()
    assert.match(h.state.transferNotice.value, /发起 JSON 下载请求/)
    assert.equal(h.state.exportUrl, 'blob:fixture', 'test VM exposes setup bindings; template exposes no URL')
    assert.deepEqual(h.objectUrls, [])
    h.state.transferScope.value = 'all'
    h.state.prepareExport()
    assert.equal(h.state.exportPreview.value.articles, 2)
    assert.equal(h.state.exportPreview.value.notes, 2)
    const file = { size: h.state.exportPreview.value.bytes, async arrayBuffer() { return new TextEncoder().encode(h.state.exportPreview.value.text).buffer } }
    const input = { value: 'same.json', files: [file] }
    await h.state.readImportFile({ target: input })
    assert.equal(input.value, '')
    assert.ok(h.state.importText.value)
    h.state.transferScope.value = 'article'
    assert.equal(h.state.importPreview.value, null, 'changing scope clears the old confirmation')
    h.state.prepareImport()
    assert.equal(h.state.importPreview.value.added, 0, 'same article duplicates are not re-added')
    assert.equal(h.state.importPreview.value.excluded, 1)
    h.state.transferScope.value = 'all'
    h.state.prepareImport()
    assert.equal(h.state.importPreview.value.added, 0)
    h.state.importText.value = JSON.stringify({ format: 'tangwz-paragraph-notes', version: 1, exportedAt: Date.now(),
      articles: [{ slug: 'fresh', notes: [{ id: 'fresh', ...quote, paragraph: 'p-fresh', note: '', createdAt: Date.now() }] }] })
    h.state.prepareImport()
    assert.equal(h.state.importPreview.value.added, 1)
    h.state.confirmImport()
    assert.equal(h.state.importPreview.value, null)
    assert.equal(h.helpers.readParagraphNotes('fresh').notes.length, 1)
    assert.deepEqual(h.objectUrls, ['blob:fixture'], 'the active download URL is revoked after transfer data changes')
    assert.equal(h.removed.length, 1, 'temporary download anchor is removed')
    assert.deepEqual(h.network, [])
    h.state.transferOpen.value = true
    h.state.importText.value = 'discard me'
    h.props.slug = 'replacement'; await settle()
    assert.equal(h.state.transferOpen.value, false)
    assert.equal(h.state.importText.value, '')
    assert.equal(h.state.importPreview.value, null)
    assert.equal(h.state.exportPreview.value, null)
  } finally { h.stop() }
  assert.equal(h.windowListeners.size, 0)
})

test('compiled transfer panel invalidates imported-file reads after closing and storage changes', async () => {
  const reading = deferred(), h = panelHarness()
  try {
    h.mount(); h.state.toggleTransfer()
    const input = { value: 'slow.json', files: [{ size: 10, arrayBuffer: () => reading.promise }] }
    const pending = h.state.readImportFile({ target: input })
    assert.equal(h.state.importingFile.value, true)
    h.state.toggleTransfer()
    reading.resolve(new TextEncoder().encode('{}').buffer); await pending
    assert.equal(h.state.importText.value, '')
    assert.equal(h.state.importingFile.value, false)
    h.state.toggleTransfer()
    const oversized = { size: 400_001, async arrayBuffer() { throw new Error('must reject by File.size before reading') } }
    const overInput = { value: 'too-large.json', files: [oversized] }
    await h.state.readImportFile({ target: overInput })
    assert.equal(overInput.value, '')
    assert.match(h.state.transferNotice.value, /超过 400,000 字节/)
    const understated = { size: 1, async arrayBuffer() { return new Uint8Array(400_001).buffer } }
    await h.state.readImportFile({ target: { value: 'understated.json', files: [understated] } })
    assert.match(h.state.transferNotice.value, /读取失败或内容超限/)
    const invalidUtf8 = { size: 2, async arrayBuffer() { return new Uint8Array([0xc3, 0x28]).buffer } }
    await h.state.readImportFile({ target: { value: 'invalid.json', files: [invalidUtf8] } })
    assert.match(h.state.transferNotice.value, /读取失败或内容超限/)
    const invalidSize = { size: NaN, async arrayBuffer() { throw new Error('must reject invalid File.size') } }
    await h.state.readImportFile({ target: { value: 'invalid-size.json', files: [invalidSize] } })
    assert.match(h.state.transferNotice.value, /大小不可用/)
    h.state.importText.value = 'untrusted'
    h.state.prepareImport()
    assert.match(h.state.transferNotice.value, /不是有效的 JSON/)
    const failedFile = { size: 4, async arrayBuffer() { throw new Error('unreadable') } }
    await h.state.readImportFile({ target: { value: 'broken.json', files: [failedFile] } })
    assert.match(h.state.transferNotice.value, /读取失败或内容超限/)
    assert.equal(h.state.importingFile.value, false)
    h.store.set(storageKey, '[]')
    h.windowListeners.get('storage')({ key: storageKey })
    assert.equal(h.state.importPreview.value, null)
    assert.equal(h.state.importText.value, '')
    assert.match(h.state.transferNotice.value, /浏览器摘录库已变化/)
    h.state.prepareExport()
    assert.equal(h.state.exportPreview.value, null, 'empty storage has no export')
    assert.match(h.state.transferNotice.value, /没有可导出/)
  } finally { h.stop() }
})

test('file reads expire on scope/text/page lifecycle changes and unrelated storage events do not discard drafts', async () => {
  for (const change of ['scope', 'text', 'hidden', 'pagehide', 'slug', 'dispose']) {
    const h = panelHarness(), reading = deferred()
    try {
      h.mount(); h.state.toggleTransfer()
      const pending = h.state.readImportFile({ target: { value: 'slow.json', files: [{ size: 2, arrayBuffer: () => reading.promise }] } })
      assert.equal(h.state.importingFile.value, true)
      if (change === 'scope') h.state.transferScope.value = 'all'
      else if (change === 'text') h.state.importText.value = 'manually replaced'
      else if (change === 'hidden') { h.globals.document.hidden = true; h.listeners.get('visibilitychange')() }
      else if (change === 'pagehide') h.windowListeners.get('pagehide')()
      else if (change === 'slug') { h.props.slug = 'next'; await settle() }
      else h.stop()
      reading.resolve(new TextEncoder().encode('{}').buffer)
      await pending
      assert.equal(h.state.importingFile.value, false)
      assert.equal(h.state.importText.value, change === 'text' ? 'manually replaced' : '')
      assert.equal(h.state.importPreview.value, null)
    } finally { h.stop() }
  }
  const h = panelHarness()
  try {
    h.mount(); h.state.toggleTransfer(); h.state.importText.value = 'unsaved text'
    h.windowListeners.get('storage')({ key: 'tangwz:unrelated' })
    assert.equal(h.state.importText.value, 'unsaved text')
    h.helpers.saveParagraphNote('essay', quote, 'private')
    h.state.prepareExport(); h.state.downloadExport()
    h.globals.document.hidden = true; h.listeners.get('visibilitychange')()
    assert.equal(h.state.exportPreview.value, null)
    assert.equal(h.state.transferOpen.value, false)
    assert.deepEqual(h.objectUrls, ['blob:fixture'])
    assert.equal(h.state.importText.value, '')
    assert.equal(h.removed.length, 1)
    h.globals.document.hidden = false
    h.windowListeners.get('pageshow')()
    assert.equal(h.state.notes.value.length, 1, 'lifecycle clearing does not remove saved notes')
    assert.deepEqual(h.network, [])
  } finally { h.stop() }
})

test('selection is restricted to connected article prose, one paragraph and bounded safe text; stale quotes do not resolve', () => {
  const { helpers: api } = storageHarness(), p = prose('前缀 <quoted> 后缀')
  const selected = api.captureParagraphSelection(p.body, p.selection(3, 11))
  assert.deepEqual({ ...selected }, { paragraph: p.paragraph.id, quote: '<quoted>', start: 3 })
  assert.equal(api.paragraphForNote(p.body, selected), p.paragraph)
  const range = api.rangeForNote(p.body, selected)
  assert.equal(range.start.offset, 3); assert.equal(range.end.offset, 11)
  for (const invalid of [null, p.selection(0, 0), { ...p.selection(), rangeCount: 2 }, p.selection(0, 3, { endContainer: {} }), p.selection(0, 3, { startContainer: {} })]) assert.equal(api.captureParagraphSelection(p.body, invalid), null)
  const outsideParagraph = { nodeType: 1, closest: () => ({}) }
  assert.equal(api.captureParagraphSelection(p.body, p.selection(0, 3, { endContainer: outsideParagraph })), null)
  p.children.push({})
  assert.equal(api.captureParagraphSelection(p.body, p.selection(0, 3, { intersectsNode: () => true })), null)
  p.children.length = 0
  const originalClosest = p.paragraph.closest
  p.paragraph.closest = query => query === 'p[data-paragraph][id]' ? p.paragraph : {}
  assert.equal(api.captureParagraphSelection(p.body, p.selection()), null, 'inline code/caption/control endpoints rejected')
  p.paragraph.closest = originalClosest
  p.paragraph.textContent = 'edited'
  assert.equal(api.paragraphForNote(p.body, selected), null)
  p.body.isConnected = false
  assert.equal(api.captureParagraphSelection(p.body, p.selection()), null)
  const long = prose('x'.repeat(601))
  assert.equal(api.captureParagraphSelection(long.body, long.selection()), null)
})

test('relative paragraph links preserve query, replace old hash and reject invalid paths; clipboard failure has cleanup', async () => {
  const copied = [], h = storageHarness({ clipboard: async text => copied.push(text) })
  assert.equal(h.helpers.paragraphSharePath('/blog/a?q=hello%20world&tag=x#old', 'p-test-2'), '/blog/a?q=hello%20world&tag=x#p-test-2')
  for (const path of ['//evil.test', 'https://evil.test']) assert.equal(h.helpers.paragraphSharePath(path, 'p-test'), null)
  assert.equal(h.helpers.paragraphSharePath('/blog/a', 'app'), null)
  assert.equal(await h.helpers.copyParagraphPath('/blog/a?q=x#p-test'), true)
  assert.deepEqual(copied, ['/blog/a?q=x#p-test'])
  const failed = storageHarness({ clipboard: async () => { throw new Error('denied') } })
  assert.equal(await failed.helpers.copyParagraphPath('/blog/a#p-test'), false)
  assert.equal(failed.removed.length, 1)
  const fallback = storageHarness({ clipboard: async () => { throw new Error('denied') }, exec: true })
  assert.equal(await fallback.helpers.copyParagraphPath('/blog/a#p-test'), true)
  const stalled = deferred(), cancelled = storageHarness({ clipboard: () => stalled.promise }), controller = new AbortController()
  const pending = cancelled.helpers.copyParagraphPath('/blog/a#p-test', controller.signal)
  controller.abort(); stalled.reject(new Error('denied after navigation'))
  assert.equal(await pending, false)
  assert.equal(cancelled.removed.length, 0, 'cancelled copy never creates a fallback field')
})

test('compiled panel saves only explicit valid selection, rejects outside/stale selection, and scopes state to slug', async () => {
  const h = panelHarness({ writeThrows: true })
  try {
    h.mount(); assert.ok(h.listeners.has('selectionchange')); assert.ok(h.listeners.has('visibilitychange')); assert.equal(h.events.size, 1)
    h.state.save(); assert.match(h.state.notice.value, /请先/)
    h.setSelection(h.selection()); h.state.onSelection()
    h.state.draft.value = '<img src=x onerror=alert(1)>'
    assert.equal(h.state.notes.value.length, 0)
    h.state.save()
    assert.equal(h.state.notes.value.length, 1)
    assert.equal(h.state.sessionOnly.value, true)
    assert.equal(h.classes.has('has-local-quote'), true)
    h.setSelection({ isCollapsed: false, rangeCount: 1, getRangeAt: () => ({ startContainer: {}, endContainer: {} }) })
    h.state.onSelection(); assert.equal(h.state.selected.value, null)
    h.state.save(); assert.equal(h.state.notes.value.length, 1)
    h.setSelection(h.selection()); h.state.onSelection()
    h.paragraph.textContent = 'edited'; h.state.save()
    assert.equal(h.state.notes.value.length, 1)
    assert.match(h.state.notice.value, /原文变化/)
    h.props.slug = 'replacement'; await settle()
    assert.equal(h.state.notes.value.length, 0); assert.equal(h.state.draft.value, ''); assert.equal(h.state.selected.value, null)
    assert.equal(h.classes.size, 0)
    h.props.slug = 'essay'; await settle()
    assert.equal(h.state.notes.value.length, 1)
    await h.state.remove(h.state.notes.value[0].id)
    assert.equal(h.state.notes.value.length, 0)
    assert.deepEqual(h.network, [])
  } finally { h.stop() }
  assert.equal(h.listeners.size, 0); assert.equal(h.windowListeners.size, 0); assert.equal(h.events.size, 0); assert.equal(h.highlightRegistry.size, 0)
})

test('compiled panel ignores clipboard results after slug replacement/disposal and keeps manual failure fallback', async () => {
  for (const change of ['slug', 'dispose']) {
    const copy = deferred(), h = panelHarness({ clipboard: () => copy.promise })
    try {
      h.state.paragraph.value = quote.paragraph
      const pending = h.state.share()
      assert.equal(h.state.manualPath.value, '/blog/essay?q=term#p-sample')
      if (change === 'slug') { h.props.slug = 'next'; await settle() } else h.stop()
      copy.resolve(); await pending
      assert.doesNotMatch(h.state.notice.value, /已复制/)
      if (change === 'slug') assert.equal(h.state.manualPath.value, '')
    } finally { h.stop() }
  }
  const h = panelHarness({ clipboard: async () => { throw new Error('denied') } })
  try {
    h.state.paragraph.value = quote.paragraph; await h.state.share()
    assert.match(h.state.notice.value, /手动复制/)
    assert.equal(h.state.manualPath.value, '/blog/essay?q=term#p-sample')
  } finally { h.stop() }
})

test('compiled panel renders escaped quote/note text and explicit limits without network or HTML rewriting', async () => {
  const h = storageHarness({ writeThrows: true })
  h.helpers.saveParagraphNote('essay', quote, '<script>alert(1)</script>')
  const component = evaluate(compile(panelSource, true), h.globals, { vue, '@/lib/blog-paragraph-notes': h.helpers }).default
  const html = await renderToString(vue.createSSRApp(component, { slug: 'essay', path: '/blog/essay' }))
  assert.match(html, /&lt;选中的文字&gt;/)
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.doesNotMatch(html, /<script>|<选中的文字>/)
  assert.match(html, /明文仅存当前浏览器，不上传、不同步/)
  assert.match(html, /120 条／40 篇／100,000/)
  assert.match(html, /原文已变化，无法准确定位/)
  assert.match(html, /role="status" aria-live="polite"/)
  assert.match(panelSource, /逐条导入判定，可横向滚动/)
  assert.match(panelSource, /role="region" tabindex="0"[^>]*aria-label="逐条导入判定/)
  assert.match(html, /maxlength="400"/)
  assert.doesNotMatch(panelSource + helperSource, /v-html|innerHTML|surroundContents|@\/lib\/api|\bfetch\s*\(/)
  assert.match(articleSource, /::highlight\(blog-paragraph-quotes\)/)
})

function articleHarness({ loadPanel = async () => ({ default: { name: 'Panel' } }) } = {}) {
  const mounted = [], unmounted = [], frames = new Map()
  const route = vue.reactive({ params: { slug: '' }, path: '/blog/', fullPath: '/blog/', query: {}, hash: '' })
  const globals = { AbortController, window: { clearTimeout: noop, removeEventListener: noop, requestAnimationFrame: fn => { frames.set(1, fn); return 1 }, cancelAnimationFrame: id => frames.delete(id) } }
  const imports = {
    vue: { ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) },
    'vue-router': { useRoute: () => route, useRouter: () => ({ replace: noop }) },
    'markdown-it/browser': MarkdownIt,
    '@/components/BlogReadingMode.vue': {},
    '@/lib/api': { ApiError: class extends Error {}, fetchPost: async slug => ({ post: { slug, title: slug, tags: '', created_at: 1, content_md: '' }, previous: null, next: null }) },
    '@/lib/markdown-image-size': { applyMarkdownImageDimensions },
    '@/lib/blog-recommendations': { rankLoadedBlogRecommendations: () => [] },
    '@/lib/blog-paragraph-anchor': { paragraphAnchorId },
    '@/lib/blog-reading-memory': { readReadingMemory: () => ({ record: null, sessionOnly: false }), writeReadingMemory: () => false },
    '@/lib/site-metadata': { articleMetadata: noop, errorMetadata: noop }, '@/lib/seo': { applyMetadata: noop },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs: vue.ref(new Set()), sessionOnly: vue.ref(false), toggleBookmark: noop }) },
    ...Object.fromEntries(['BlogReadingSettings', 'BlogArticleSearch', 'BlogPostTags', 'BlogBookmarkButton', 'BackTop', 'BlogPostInteractions', 'PageNav', 'Lightbox'].map(name => [`@/components/${name}.vue`, {}])),
  }
  // The emitted Promise/require boundary is replaced with an injectable loader, not the loader function.
  const compiled = compile(articleSource).replace(/Promise\.resolve\(\)\.then\(\(\) => __importStar\(require\('@\/components\/BlogParagraphNotes\.vue'\)\)\)/, '__loadPanel()')
  assert.ok(compiled.includes('__loadPanel()'), 'must exercise actual dynamic loader boundary')
  const component = evaluate(compiled, { ...globals, __loadPanel: loadPanel }, imports).default
  const scope = vue.effectScope(), state = scope.run(() => component.setup({}, { expose: noop }))
  let stopped = false
  return { state, route, async navigate(slug) { route.params.slug = slug; route.path = `/blog/${slug}`; await settle() }, stop() { if (stopped) return; stopped = true; unmounted.forEach(fn => fn()); scope.stop() } }
}

test('compiled actual Markdown render adds unique paragraph IDs after unchanged headings and preserves escaped code/images/references', async () => {
  const h = articleHarness()
  try {
    await h.navigate('essay')
    const reserved = paragraphAnchorId('same', new Set())
    h.state.post.value.content_md = `## ${reserved}\n\nsame\n\nsame\n\n## Old heading\n\ntext [link][ref]\n\n> quoted prose\n\n\`\`\`js\nconst x = '<unsafe>'\n\`\`\`\n\n![caption](/image.webp)\n\n[ref]: https://example.com`
    const html = h.state.renderedArticle.value.html
    assert.match(html, new RegExp(`<h2 id="${reserved}" tabindex="-1">`))
    assert.match(html, new RegExp(`<p id="${reserved}-2" data-paragraph="" tabindex="-1">same</p>`))
    assert.match(html, new RegExp(`<p id="${reserved}-3" data-paragraph="" tabindex="-1">same</p>`))
    assert.match(html, /<h2 id="old-heading"/)
    assert.match(html, /<pre><code class="language-js">const x = '&lt;unsafe&gt;'/)
    assert.match(html, /<a href="https:\/\/example.com">link<\/a>/)
    assert.match(html, /<img src="\/image.webp"[^>]*loading="lazy"[^>]*role="button"/)
    assert.match(html, /class="image-caption"/)
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(match => match[1])
    assert.equal(new Set(ids).size, ids.length)
    assert.match(articleSource, /v-html="renderedArticle.html"/)
  } finally { h.stop() }
})

test('compiled article panel loader is explicit, retryable and ignores stale slug/disposed results', async () => {
  let calls = 0
  const h = articleHarness({ loadPanel: async () => { if (++calls === 1) throw new Error('chunk unavailable'); return { default: { name: 'Panel' } } } })
  try {
    await h.navigate('essay'); assert.equal(calls, 0)
    await h.state.openParagraphNotes(); assert.match(h.state.paragraphPanelError.value, /重试/)
    assert.equal(h.state.paragraphPanelLoading.value, false)
    await h.state.openParagraphNotes(); assert.equal(h.state.paragraphPanelOpen.value, true)
    await h.navigate('other'); assert.equal(h.state.paragraphPanelOpen.value, false)
    await h.state.openParagraphNotes(); assert.equal(calls, 2, 'loaded module reused after explicit action')
  } finally { h.stop() }
  for (const change of ['slug', 'dispose']) {
    const chunk = deferred(), pendingHarness = articleHarness({ loadPanel: () => chunk.promise })
    try {
      await pendingHarness.navigate('essay')
      const pending = pendingHarness.state.openParagraphNotes()
      if (change === 'slug') await pendingHarness.navigate('replacement'); else pendingHarness.stop()
      chunk.resolve({ default: { name: 'StalePanel' } }); await pending
      assert.equal(pendingHarness.state.paragraphPanelOpen.value, false)
      assert.equal(pendingHarness.state.paragraphPanel.value, undefined)
    } finally { pendingHarness.stop() }
  }
})
