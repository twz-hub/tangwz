import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { articleSearchQuery, markArticleSearch, ARTICLE_SEARCH_TEXT_LIMIT, ARTICLE_SEARCH_HIT_LIMIT } from '../src/lib/blog-article-search.ts'

function fixture(strings, skipped = []) {
  class Node {
    constructor(text = '', tag = '') { this.data = text; this.tag = tag; this.childNodes = []; this.parentNode = null; this.className = ''; this.tabIndex = 0 }
    get length() { return this.data.length }
    get textContent() { return this.data + this.childNodes.map(n => n.textContent).join('') }
    set textContent(value) { this.data = ''; this.childNodes = []; this.append(new Node(value)) }
    get parentElement() { return this.parentNode }
    closest() { return this.skip ? this : null }
    append(...nodes) { for (const node of nodes) { if (node.tag === 'fragment') this.append(...node.childNodes); else { this.childNodes.push(node); node.parentNode = this } } }
    replaceWith(...nodes) {
      const parent = this.parentNode, index = parent.childNodes.indexOf(this)
      const replacement = nodes.flatMap(n => n.tag === 'fragment' ? n.childNodes : [n])
      parent.childNodes.splice(index, 1, ...replacement)
      replacement.forEach(n => { n.parentNode = parent })
      this.parentNode = null
    }
    normalize() { /* No text identity assumptions: clear must restore exact text. */ }
  }
  const body = new Node('', 'body')
  strings.forEach((text, i) => {
    const p = new Node('', 'p'); p.skip = skipped.includes(i); p.append(new Node(text)); body.append(p)
  })
  const texts = body.childNodes.flatMap(p => p.childNodes)
  body.ownerDocument = {
    createTreeWalker() { let i = -1; return { currentNode: null, nextNode() { this.currentNode = texts[++i]; return Boolean(this.currentNode) } } },
    createDocumentFragment: () => new Node('', 'fragment'),
    createElement: tag => new Node('', tag),
    createTextNode: text => new Node(text),
  }
  return body
}

test('article query accepts only a bounded single literal string', () => {
  for (const input of [undefined, ['hello'], {}, 'x'.repeat(81), '\ud800']) assert.equal(articleSearchQuery(input), '')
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
test('article search component only moves on explicit request, cleans up and guards locked positioning', () => {
  const source = readFileSync(new URL('../src/components/BlogArticleSearch.vue', import.meta.url), 'utf8')
  assert.match(source, /if \(props\.disabled \|\| !result\?\.marks\.length\) return/)
  assert.match(source, /onBeforeUnmount\(clear\)/)
  assert.match(source, /event\.isComposing/)
  assert.match(source, /event\.shiftKey \? -1 : 1/)
  assert.equal((source.match(/scrollIntoView/g) ?? []).length, 1)
  assert.match(source, /@click="move\(1\)"/)
})
