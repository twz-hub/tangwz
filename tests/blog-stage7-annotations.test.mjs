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
    activeElement: null,
    addEventListener(type, fn) { listeners.set(type, fn) },
    removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type) },
    getSelection: () => selection,
    createElement: () => ({ style: {}, select: noop, remove() { removed.push(this) } }),
    body: { appendChild: noop }, execCommand: () => exec,
  }
  const globals = { AbortController, window: { localStorage: {
    getItem(key) { if (readThrows) throw new Error('blocked'); return store.get(key) ?? null },
    setItem(key, value) { if (writeThrows) throw new Error('quota'); store.set(key, value) },
  } }, document, navigator: { clipboard: { writeText: clipboard } }, fetch: (...args) => { network.push(args); throw new Error('Unexpected network') },
    CSS: { highlights: highlightRegistry }, Highlight: class { constructor(...ranges) { this.ranges = ranges } },
  }
  const helpers = evaluate(transpile(helperSource), globals)
  return { globals, helpers, store, network, listeners, removed, highlightRegistry, setSelection(value) { selection = value } }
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
    h.mount(); assert.equal(h.listeners.size, 1); assert.equal(h.events.size, 1)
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
  assert.equal(h.listeners.size, 0); assert.equal(h.events.size, 0); assert.equal(h.highlightRegistry.size, 0)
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
