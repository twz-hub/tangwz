import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as articleSearch from '../src/lib/blog-article-search.ts'

const { articleSearchQuery, markArticleSearch, ARTICLE_SEARCH_TEXT_LIMIT, ARTICLE_SEARCH_HIT_LIMIT } = articleSearch

/** A deterministic DOM model; no real-browser layout or accessibility claim. */
function fixture(strings = [], skipped = []) {
  const events = [], doc = { activeElement: null, visited: 0 }
  class Node {
    constructor(data = '', tag = '') {
      this.data = data; this.tag = tag; this.nodeType = tag ? tag === 'fragment' ? 11 : 1 : 3
      this.tagName = tag.toUpperCase(); this.childNodes = []; this.parentNode = null
      this.attrs = new Map(); this.tabIndex = 0; this.ownerDocument = doc; this.listeners = new Map()
    }
    get length() { return this.data.length }
    get firstChild() { return this.childNodes[0] ?? null }
    get nextSibling() { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null }
    get parentElement() { return this.parentNode?.nodeType === 1 ? this.parentNode : null }
    get isConnected() { return (doc.root ?? body).contains(this) }
    addEventListener(type, listener) {
      const listeners = this.listeners.get(type) ?? new Set()
      listeners.add(listener); this.listeners.set(type, listeners)
    }
    removeEventListener(type, listener) { this.listeners.get(type)?.delete(listener) }
    dispatch(type, patch = {}) {
      const event = { type, target: this, defaultPrevented: false, prevents: 0,
        preventDefault() { this.defaultPrevented = true; this.prevents++ }, ...patch }
      // Preserve the event's original bubbling path when focus moves during dispatch.
      const path = []
      for (let n = this; n; n = n.parentNode) path.push(n)
      for (const current of path) {
        event.currentTarget = current
        for (const listener of [...(current.listeners.get(type) ?? [])]) listener(event)
      }
      return event
    }
    get textContent() { return this.nodeType === 3 ? this.data : this.childNodes.map(n => n.textContent).join('') }
    set textContent(value) { for (const child of this.childNodes) child.parentNode = null; this.childNodes = []; if (value) this.append(new Node(value)) }
    get className() { return this.attrs.get('class') ?? '' }
    set className(value) { this.attrs.set('class', value) }
    getAttribute(key) { return this.attrs.get(key) ?? null }
    setAttribute(key, value) { this.attrs.set(key, String(value)) }
    removeAttribute(key) { this.attrs.delete(key) }
    hasAttribute(key) { return this.attrs.has(key) }
    matches(selector) {
      return selector.split(',').some(part => {
        const s = part.trim()
        if (s === '[contenteditable]:not([contenteditable="false"])') return this.hasAttribute('contenteditable') && this.getAttribute('contenteditable') !== 'false'
        if (s === 'details:not([open])') return this.tag === 'details' && !this.hasAttribute('open')
        const match = s.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/)
        if (match) return this.hasAttribute(match[1]) && (match[2] === undefined || this.getAttribute(match[1]) === match[2])
        return s === this.tag
      })
    }
    closest(selector) { for (let n = this; n; n = n.parentElement) if (n.matches(selector)) return n; return null }
    contains(target) { for (let n = target; n; n = n.parentNode) if (n === this) return true; return false }
    append(...nodes) {
      for (const node of nodes) {
        if (node.nodeType === 11) { this.append(...[...node.childNodes]); continue }
        if (node.parentNode) node.parentNode.childNodes.splice(node.parentNode.childNodes.indexOf(node), 1)
        this.childNodes.push(node); node.parentNode = this
      }
    }
    replaceWith(...nodes) {
      if (!this.parentNode) return
      const parent = this.parentNode, index = parent.childNodes.indexOf(this)
      const replacements = nodes.flatMap(n => n.nodeType === 11 ? [...n.childNodes] : [n])
      if (this.contains(doc.activeElement)) doc.activeElement = doc.root ?? null
      for (const n of replacements) if (n.parentNode) n.parentNode.childNodes.splice(n.parentNode.childNodes.indexOf(n), 1)
      parent.childNodes.splice(index, 1, ...replacements)
      for (const n of replacements) n.parentNode = parent
      this.parentNode = null
    }
    normalize() {
      for (let i = 0; i + 1 < this.childNodes.length;) {
        const a = this.childNodes[i], b = this.childNodes[i + 1]
        if (a.nodeType === 3 && b.nodeType === 3) { a.data += b.data; b.parentNode = null; this.childNodes.splice(i + 1, 1) }
        else i++
      }
    }
    scrollIntoView(options) { events.push({ action: 'scroll', node: this, options }) }
    focus(options) { doc.activeElement = this; events.push({ action: 'focus', node: this, options }) }
  }
  const body = new Node('', 'div')
  function text(value) { return new Node(value) }
  function element(tag, ...children) { const node = new Node('', tag); node.append(...children.map(n => typeof n === 'string' ? text(n) : n)); return node }
  strings.forEach((value, index) => { const p = element('p', value); if (skipped.includes(index)) p.setAttribute('aria-hidden', 'true'); body.append(p) })
  function descendants(node = body) { return node.childNodes.flatMap(n => [n, ...descendants(n)]) }
  Object.assign(doc, {
    defaultView: { getComputedStyle: node => ({ display: node.display ?? 'inline', visibility: node.visibility ?? 'visible', contentVisibility: node.contentVisibility ?? 'visible' }) },
    createTreeWalker(root, flags = 4) {
      const nodes = descendants(root).filter(n => flags === 4 ? n.nodeType === 3 : n.nodeType === 3 || n.nodeType === 1)
      let index = 0
      return { currentNode: null, nextNode() { doc.visited++; this.currentNode = nodes[index++] ?? null; return this.currentNode } }
    },
    createDocumentFragment: () => new Node('', 'fragment'),
    createElement: tag => element(tag), createTextNode: text,
  })
  body.fixture = { body, doc, events, element, text, descendants, marks: () => descendants().filter(n => n.tag === 'mark' && n.className === 'article-search-hit') }
  doc.root = body
  return body
}

function inlineBody(...children) { const body = fixture(); const h = body.fixture; body.append(h.element('p', ...children.map(value => typeof value === 'function' ? value(h) : value))); return body }

const source = readFileSync(new URL('../src/components/BlogArticleSearch.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor
const compiledScript = ts.transpileModule(compileScript(descriptor, { id: 'article-search-regression' }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
function component(body, query = '杭州旅行指南') {
  const scope = vue.effectScope(), beforeUnmount = [], emitted = [], props = vue.reactive({ body: vue.markRaw(body), query, articleKey: 'article-one', disabled: false })
  const section = body.fixture.element('section'), previous = body.fixture.element('button'), next = body.fixture.element('button')
  const adjacent = body.fixture.element('section')
  section.append(previous, next)
  const root = body.fixture.element('article', section, adjacent, body)
  body.fixture.doc.root = root
  const module = { exports: {} }
  vm.runInNewContext(compiledScript, { module, exports: module.exports, require(id) {
    if (id === 'vue') return { ...vue, onBeforeUnmount: fn => beforeUnmount.push(fn) }
    if (id === '@/lib/blog-article-search') return articleSearch
    throw Error('Unexpected test import: ' + id)
  } })
  const state = scope.run(() => module.exports.default.setup(props, { expose() {}, emit: (...event) => emitted.push(event) }))
  section.addEventListener('keydown', event => state.keydown(event))
  previous.addEventListener('click', () => state.move(-1))
  next.addEventListener('click', () => state.move(1))
  return { state, section, previous, next, props, emitted, async settle() { await vue.nextTick() }, unmount() { beforeUnmount.forEach(fn => fn()); scope.stop() } }
}

function dispatchKey(target, patch = {}) {
  return target.dispatch('keydown', { key: 'F3', defaultPrevented: false, preventDefault() { this.defaultPrevented = true; this.prevents++ }, ...patch })
}

test('article query accepts only a bounded single literal string', () => {
  for (const input of [undefined, ['hello'], {}, 'x'.repeat(81), '\ud800', '\udc00']) assert.equal(articleSearchQuery(input), '')
  assert.equal(articleSearchQuery('  <x>😀  '), '<x>😀')
})
test('article marks literal text safely, preserves spelling, skips excluded nodes and restores exact text', () => {
  const body = fixture(['Ｆｏｏ foo <img onerror=x>', 'foo hidden', 'food'], [1])
  const original = body.textContent
  const result = markArticleSearch(body, 'foo')
  assert.deepEqual(result.marks.map(m => m.textContent), ['Ｆｏｏ', 'foo', 'foo'])
  assert.ok(result.marks.every(m => m.className === 'article-search-hit' && m.tabIndex === -1))
  assert.equal(body.textContent, original)
  assert.equal(result.limited, false)
  result.clear(); result.clear()
  assert.equal(result.marks.length, 0)
  assert.equal(body.textContent, original)
})
test('query markup remains literal text and never becomes an element or selector', () => {
  const body = fixture(['<img onerror=x>'])
  const result = markArticleSearch(body, '<img onerror=x>')
  assert.equal(result.marks.length, 1)
  assert.equal(result.marks[0].textContent, '<img onerror=x>')
})
test('bounded scanning reports truncation and limits generated DOM marks', () => {
  const body = fixture(Array.from({ length: 30 }, () => 'x '.repeat(30)))
  const result = markArticleSearch(body, 'x')
  assert.equal(result.marks.length, ARTICLE_SEARCH_HIT_LIMIT)
  assert.equal(result.limited, true)
  const large = markArticleSearch(fixture(['x'.repeat(ARTICLE_SEARCH_TEXT_LIMIT + 1)]), 'x')
  assert.equal(large.limited, true)
  assert.equal(large.marks.length, 0)
})
test('a visible phrase spanning strong, emphasis and links is one logical article hit', () => {
  const body = inlineBody('杭州', h => h.element('strong', '旅', h.element('em', '行')), h => h.element('a', '指南'))
  const { descendants } = body.fixture
  const strong = descendants().find(n => n.tag === 'strong'), link = descendants().find(n => n.tag === 'a')
  link.setAttribute('href', '/blog/travel'); link.onClick = () => assert.fail('Search must not activate links')
  const original = body.textContent
  const result = markArticleSearch(body, '杭州旅行指南')
  assert.equal(result.hits?.length, 1, 'inline formatting is not a search boundary')
  assert.deepEqual(result.hits[0].map(n => n.textContent), ['杭州', '旅', '行', '指南'])
  assert.equal(body.textContent, original)
  assert.ok(body.contains(strong) && body.contains(link))
  assert.equal(link.getAttribute('href'), '/blog/travel')
  result.clear(); result.clear()
  assert.equal(body.textContent, original)
  assert.equal(result.hits.length, 0)
  assert.equal(body.fixture.marks().length, 0)
  assert.ok(body.contains(strong) && body.contains(link))
})
test('single-node and cross-inline occurrences keep document order and count separately', () => {
  const body = inlineBody('旅行 ', h => h.element('strong', '旅'), '行 ', h => h.element('a', '旅行'))
  const result = markArticleSearch(body, '旅行')
  assert.equal(result.hits?.length, 3)
  assert.deepEqual(result.hits.map(hit => hit.map(n => n.textContent).join('')), ['旅行', '旅行', '旅行'])
  assert.deepEqual(result.hits.map(hit => hit.length), [1, 2, 1])
})
test('search never invents a phrase across blocks, cells, line breaks, images or excluded content', () => {
  for (const barrier of ['br', 'img', 'hr', 'script', 'style', 'svg', 'math', 'button', 'textarea', 'mark']) {
    const body = inlineBody('旅行', h => h.element(barrier, 'ignored'), '指南')
    assert.equal(markArticleSearch(body, '旅行指南').marks.length, 0, barrier)
  }
  const body = fixture(), h = body.fixture
  body.append(h.element('p', '旅行'), h.element('p', '指南'), h.element('table', h.element('tr', h.element('td', '旅行'), h.element('td', '指南'))), h.element('ul', h.element('li', '旅行'), h.element('li', '指南')))
  assert.equal(markArticleSearch(body, '旅行指南').marks.length, 0)
  for (const hidden of ['aria-hidden', 'hidden', 'inert']) {
    const b = inlineBody('旅行', f => { const n = f.element('span', 'ignored'); n.setAttribute(hidden, 'true'); return n }, '指南')
    assert.equal(markArticleSearch(b, '旅行指南').marks.length, 0, hidden)
  }
})
test('CSS-hidden content, closed disclosures, and editable regions break searchable runs', () => {
  for (const hiddenStyle of [{ display: 'none' }, { visibility: 'hidden' }, { visibility: 'collapse' }, { contentVisibility: 'hidden' }]) {
    const body = inlineBody('旅行', h => { const n = h.element('span', '不显示'); Object.assign(n, hiddenStyle); return n }, '指南')
    assert.equal(markArticleSearch(body, '旅行指南').marks.length, 0)
  }
  const body = fixture(), h = body.fixture
  body.append(h.element('details', h.element('summary', '旅行'), h.element('p', '指南')))
  assert.equal(markArticleSearch(body, '旅行指南').marks.length, 0)
  const editable = inlineBody('旅行', f => { const n = f.element('span', '编辑'); n.setAttribute('contenteditable', 'true'); return n }, '指南')
  assert.equal(markArticleSearch(editable, '旅行指南').marks.length, 0)
  const explicitlyStatic = inlineBody('旅行', f => { const n = f.element('span', '字'); n.setAttribute('contenteditable', 'false'); return n }, '指南')
  assert.equal(markArticleSearch(explicitlyStatic, '旅行字指南').hits.length, 1)
})
test('DOM traversal and cross-node fragment creation remain separately bounded', () => {
  const body = fixture(), h = body.fixture
  const p = h.element('p')
  for (let i = 0; i < 8200; i++) p.append(h.text('x'))
  body.append(p)
  const scanned = markArticleSearch(body, 'unlikely')
  assert.equal(scanned.marks.length, 0)
  assert.equal(scanned.limited, true)
  assert.ok(body.fixture.doc.visited <= articleSearch.ARTICLE_SEARCH_NODE_LIMIT + 1)
  const fragmented = fixture(), inline = fragmented.fixture.element('p')
  const query = 'x'.repeat(80)
  for (let i = 0; i < 881; i++) inline.append(fragmented.fixture.text('x'))
  fragmented.append(inline)
  const limited = markArticleSearch(fragmented, query)
  assert.equal(limited.marks.length, articleSearch.ARTICLE_SEARCH_FRAGMENT_LIMIT)
  assert.equal(limited.hits.length, 10)
  assert.equal(limited.limited, true)
})
test('scan exhaustion still searches every complete run collected before the limit', () => {
  for (const budget of ['characters', 'nodes']) {
    const body = fixture(['needle', 'needle']), h = body.fixture
    const tail = h.element('p')
    if (budget === 'characters') tail.append(h.text('z'.repeat(ARTICLE_SEARCH_TEXT_LIMIT)))
    else for (let i = 0; i < articleSearch.ARTICLE_SEARCH_NODE_LIMIT + 1; i++) tail.append(h.text('z'))
    body.append(tail)
    const original = body.textContent
    const result = markArticleSearch(body, 'needle')
    assert.equal(result.hits.length, 2, budget + ' exhaustion must not discard an already collected paragraph')
    assert.equal(result.marks.length, 2)
    assert.equal(result.limited, true)
    result.clear()
    assert.equal(body.textContent, original)
  }
})
test('later runs do not add results past the global logical-hit cap', () => {
  const body = fixture(), h = body.fixture
  for (let i = 0; i < 202; i++) body.append(h.element('p', 'x'))
  const result = markArticleSearch(body, 'x')
  assert.equal(result.hits.length, articleSearch.ARTICLE_SEARCH_HIT_LIMIT)
  assert.equal(result.marks.length, ARTICLE_SEARCH_HIT_LIMIT)
  assert.equal(result.limited, true)
})
test('matching in code preserves copy text and heading/link structure byte for byte', () => {
  const body = fixture(), h = body.fixture
  const heading = h.element('h2', '旅行', h.element('em', '指南'))
  heading.setAttribute('id', 'travel-guide')
  const code = h.element('pre', h.element('code', 'const trip = "旅行指南";'))
  const copied = code.textContent
  body.append(heading, code)
  const result = markArticleSearch(body, '旅行指南')
  assert.equal(result.hits.length, 2)
  assert.equal(code.textContent, copied)
  assert.equal(heading.getAttribute('id'), 'travel-guide')
  result.clear()
  assert.equal(code.textContent, copied)
  assert.equal(heading.getAttribute('id'), 'travel-guide')
})
test('Unicode normalization spans inline boundaries without splitting a matched grapheme', () => {
  for (const [left, right, query, expected] of [['Ｆｏ', 'ｏ', 'foo', 'Ｆｏｏ'], ['cafe', '́', 'café', 'café'], ['ㄱ', 'ㅏ', '가', 'ㄱㅏ'], ['😀', '指南', '😀指南', '😀指南']]) {
    const body = inlineBody(left, h => h.element('em', right))
    const result = markArticleSearch(body, query)
    assert.equal(result.hits?.length, 1, query)
    assert.equal(result.hits[0].map(n => n.textContent).join(''), expected)
    result.clear(); assert.equal(body.textContent, expected)
  }
})
test('compiled article search counts logical hits and highlights every fragment after explicit next/previous', t => {
  const body = inlineBody('杭州', h => h.element('strong', '旅行'), '指南 ', h => h.element('a', '杭州旅行指南'))
  const h = component(body); t.after(() => h.unmount())
  const dom = body.fixture, marks = dom.marks()
  assert.equal(marks.length, 4)
  assert.equal(dom.events.length, 0)
  h.next.dispatch('click')
  assert.equal(marks.filter(mark => mark.getAttribute('data-search-active') === 'true').length, 3)
  assert.equal(marks.filter(mark => mark.getAttribute('aria-current') === 'true').length, 1)
  assert.equal(dom.events.filter(event => event.action === 'scroll').length, 1)
  h.next.dispatch('click')
  assert.equal(marks.filter(mark => mark.getAttribute('data-search-active') === 'true').length, 1)
  assert.equal(dom.events.filter(event => event.action === 'scroll').length, 2)
  h.previous.dispatch('click')
  assert.equal(marks.filter(mark => mark.getAttribute('data-search-active') === 'true').length, 3)
  assert.deepEqual(dom.events.filter(event => event.action === 'scroll').map(event => event.node), [marks[0], marks[3], marks[0]])
})
test('compiled search handles real bubbling F3 and Shift+F3 after body marks receive focus', async t => {
  const body = inlineBody('needle then needle ', h => h.element('a', 'ordinary link'))
  const h = component(body, 'needle'); t.after(() => h.unmount())
  const marks = body.fixture.marks()
  assert.equal(marks.length, 2)
  const initial = dispatchKey(h.section)
  assert.equal(initial.defaultPrevented, true)
  assert.equal(initial.prevents, 1)
  assert.equal(body.fixture.doc.activeElement, marks[0], 'F3 from the search section selects first result')
  assert.equal(marks[0].getAttribute('aria-current'), 'true')
  const second = dispatchKey(marks[0])
  assert.equal(second.defaultPrevented, true, 'F3 from focused article text bubbles to the Markdown-body listener')
  assert.equal(second.prevents, 1)
  assert.equal(body.fixture.doc.activeElement, marks[1])
  assert.equal(marks[1].getAttribute('aria-current'), 'true')
  const previous = dispatchKey(marks[1], { shiftKey: true })
  assert.equal(previous.defaultPrevented, true)
  assert.equal(body.fixture.doc.activeElement, marks[0])
  assert.deepEqual(body.fixture.events.filter(event => event.action === 'scroll').map(event => event.node), [marks[0], marks[1], marks[0]])
  const unrelatedLink = body.fixture.descendants().find(node => node.tag === 'a')
  assert.ok(unrelatedLink)
  const unrelatedF3 = dispatchKey(unrelatedLink)
  assert.equal(unrelatedF3.defaultPrevented, false, 'ordinary Markdown links keep their native F3 behavior')
  assert.equal(body.fixture.doc.activeElement, marks[0])
  for (const patch of [{ isComposing: true }, { keyCode: 229 }, { ctrlKey: true }, { metaKey: true }, { altKey: true }, { defaultPrevented: true }]) {
    const ignored = dispatchKey(marks[0], { preventDefault: () => assert.fail('Ignored shortcut'), ...patch })
    assert.equal(ignored.prevents, 0)
  }
  h.props.disabled = true
  const locked = dispatchKey(marks[0])
  assert.equal(locked.defaultPrevented, true, 'recognized shortcut is consumed while position controls are locked')
  assert.equal(body.fixture.doc.activeElement, marks[0], 'locked search does not navigate')
  h.props.disabled = false
  const oldMark = body.fixture.element('mark', 'stale')
  body.append(oldMark)
  const staleF3 = dispatchKey(oldMark)
  assert.equal(staleF3.defaultPrevented, false, 'stale or foreign marks do not activate the search shortcut')
  assert.equal(body.listeners.get('keydown')?.size ?? 0, 1, 'the Markdown body receives a handler while a query is active')
  assert.equal(h.section.listeners.get('keydown')?.size ?? 0, 1, 'the existing summary-scoped listener remains available while focus stays in controls')
  h.props.query = 'missing'; await h.settle()
  assert.equal(body.fixture.marks().length, 0)
  const noHitF3 = dispatchKey(unrelatedLink)
  assert.equal(noHitF3.defaultPrevented, false, 'a zero-hit query does not suppress browser search in ordinary content')
  assert.equal(body.listeners.get('keydown')?.size ?? 0, 1)
  h.props.query = ''; await h.settle()
  assert.equal(body.fixture.marks().length, 0)
  assert.equal(body.listeners.get('keydown')?.size ?? 0, 0, 'clearing the query removes the Markdown-body handler')
  assert.equal(marks[0].isConnected, false, 'clearing the query detaches the focused result mark')
  h.props.query = 'missing'; await h.settle()
  assert.equal(body.listeners.get('keydown')?.size ?? 0, 1)
  const replacement = fixture(['missing'])
  h.props.body = vue.markRaw(replacement); h.props.articleKey = 'article-two'; await h.settle()
  assert.equal(body.listeners.get('keydown')?.size ?? 0, 0, 'replacing the body detaches its old handler')
  assert.equal(replacement.fixture.marks().length, 1)
  assert.equal(replacement.listeners.get('keydown')?.size ?? 0, 1, 'the replacement body receives the active handler')
  h.unmount(); assert.equal(replacement.fixture.marks().length, 0)
  assert.equal(replacement.listeners.get('keydown')?.size ?? 0, 0)
})
test('a settled article anchor allows explicit search navigation but still takes priority over resume', t => {
  // Render the real parent bindings: testing the child alone misses a permanent hash lock.
  const view = readFileSync(new URL('../src/views/BlogPostView.vue', import.meta.url), 'utf8')
  const template = parse(view).descriptor.template.content
  const search = template.match(/<BlogArticleSearch\b[^>]*\/>/)[0]
  const resume = template.match(/<button\b[^>]*@click="continueReading"[^>]*>.*?<\/button>/s)[0]
  const render = vue.compile(search + resume, { isCustomElement: tag => tag === 'BlogArticleSearch' })
  const route = { query: { find: 'needle' }, hash: '#section' }
  const body = fixture(['needle', 'needle'])
  const h = component(body, route.query.find); t.after(() => h.unmount())
  const [first, second] = body.fixture.marks()
  function update(locks = {}) {
    const [finder, continuation] = render({
      route, articleFind: route.query.find, markdownRef: body, post: { slug: h.props.articleKey },
      rememberedReading: {}, readingPositionUnavailable: false, queueProgressUpdate() {}, continueReading() {},
      preparingAnchor: false, restoringReading: false, ...locks,
    }, []).children
    assert.equal(finder.props.query, h.props.query)
    h.props.disabled = finder.props.disabled
    return { searchDisabled: finder.props.disabled, resumeDisabled: continuation.props.disabled }
  }

  assert.deepEqual(update({ preparingAnchor: true }), { searchDisabled: true, resumeDisabled: true })
  h.next.dispatch('click'); dispatchKey(h.section)
  assert.equal(body.fixture.doc.activeElement, null, 'anchor preparation blocks explicit search navigation')
  assert.deepEqual(update(), { searchDisabled: false, resumeDisabled: true }, 'settled hash enables search while preserving anchor priority for resume')
  assert.equal(body.fixture.events.length, 0, 'unlocking search never auto-scrolls')
  h.next.dispatch('click')
  assert.ok(body.fixture.doc.activeElement === first, 'settled hash allows explicit search-button navigation')
  dispatchKey(first)
  assert.equal(body.fixture.doc.activeElement, second)
  route.hash = '#another-section'
  assert.deepEqual(update(), { searchDisabled: false, resumeDisabled: true })
  dispatchKey(second, { shiftKey: true })
  assert.equal(body.fixture.doc.activeElement, first)
  assert.deepEqual(route, { query: { find: 'needle' }, hash: '#another-section' })

  assert.deepEqual(update({ restoringReading: true }), { searchDisabled: true, resumeDisabled: true })
  dispatchKey(first); h.previous.dispatch('click')
  assert.equal(body.fixture.doc.activeElement, first)
  assert.deepEqual(update(), { searchDisabled: false, resumeDisabled: true })
  h.previous.dispatch('click')
  assert.deepEqual(body.fixture.events.filter(e => e.action === 'scroll').map(e => e.node), [first, second, first, second])
})
test('article search keeps shortcut and click handlers only on their actual controls', () => {
  assert.match(source, /@keydown="keydown"/)
  assert.match(descriptor.template.content, /@click="move\(1\)"/)
  assert.match(descriptor.template.content, /正文命中获得焦点时可用 F3/)
  const compiledTemplate = compileTemplate({ source: descriptor.template.content, filename: 'BlogArticleSearch.vue', id: 'article-search-regression', compilerOptions: { bindingMetadata: compileScript(descriptor, { id: 'article-search-regression' }).bindings } })
  assert.deepEqual(compiledTemplate.errors, [])
  assert.match(source, /onBeforeUnmount\(\(\) => \{[\s\S]*keyboardBody\?\.removeEventListener\('keydown', bodyKeydown\)[\s\S]*clear\(\)/)
})
