import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import { renderToString } from '@vue/server-renderer'
import ts from 'typescript'
import * as vue from 'vue'
import * as versions from '../src/lib/blog-version-compare.ts'

const source = readFileSync(new URL('../src/components/BlogVersionCompare.vue', import.meta.url), 'utf8')
function component() {
  const compiled = compileScript(parse(source).descriptor, { id: 'versions-test', inlineTemplate: true }).content
  const code = ts.transpileModule(compiled, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const module = { exports: {} }
  vm.runInNewContext(code, { module, exports: module.exports, require(id) {
    if (id === 'vue') return vue
    if (id === '@/lib/blog-version-compare') return versions
    throw new Error(`Unexpected dependency: ${id}`)
  } })
  return module.exports.default
}

const oldText = result => result.rows.filter(row => row.old).map(row => row.old.text)
const currentText = result => result.rows.filter(row => row.current).map(row => row.current.text)

test('exact Markdown line diff preserves source syntax, whitespace, blank lines and direction; it is not ordinal prose pairing', () => {
  const old = '# 题目\n\n前言\n```js\nold()\n```\n尾声\n'
  const current = '# 题目\n\n插入\n前言\n```js\nnew()\n```\n尾声\n'
  const result = versions.compareMarkdownVersions(old, current)
  assert.deepEqual(oldText(result), old.split('\n'))
  assert.deepEqual(currentText(result), current.split('\n'))
  assert.equal(result.added, 2)
  assert.equal(result.removed, 1)
  assert.deepEqual(result.rows.filter(row => !row.unchanged).map(row => row.old?.text ?? row.current.text), ['插入', 'old()', 'new()'])
  assert.ok(result.rows.some(row => row.unchanged && row.old.number === 3 && row.current.number === 4 && row.old.text === '前言'))
  const spaces = versions.compareMarkdownVersions(' x', 'x')
  assert.equal(spaces.added, 1)
  assert.equal(spaces.removed, 1)
})

test('empty articles, final newline, CRLF and literal hostile text have defined outcomes', () => {
  assert.deepEqual(versions.compareMarkdownVersions('', '').rows, [])
  assert.equal(versions.compareMarkdownVersions('', '新稿').added, 1)
  assert.equal(versions.compareMarkdownVersions('旧稿', '').removed, 1)
  assert.equal(versions.compareMarkdownVersions('a', 'a\n').added, 1)
  const literal = '<script>bad()</script>\n![photo](data:image/png;base64,AAAA)\n<b>literal</b>'
  const same = versions.compareMarkdownVersions(literal.replaceAll('\n', '\r\n'), literal)
  assert.equal(same.added + same.removed, 0)
  assert.deepEqual(currentText(same), literal.split('\n'))
})

test('raw scan and output budgets truncate Unicode safely before newline scanning, including CRLF boundaries', () => {
  const limit = versions.VERSION_MAX_UNITS
  assert.equal(versions.boundVersionInput('x'.repeat(limit - 1) + '😀'), 'x'.repeat(limit - 1))
  assert.equal(versions.boundVersionInput('x'.repeat(limit - 1) + '\r\nend'), 'x'.repeat(limit - 1))
  assert.equal(versions.compareMarkdownVersions('😀'.repeat(limit), '').oldTruncated, true)
  const exact = versions.compareMarkdownVersions('x'.repeat(limit), '')
  assert.equal(exact.oldTruncated, false)
  assert.equal(oldText(exact)[0].length, limit)
  const huge = versions.compareMarkdownVersions(('old😀\n').repeat(200_000), ('new😀\n').repeat(200_000))
  assert.equal(huge.oldTruncated, true)
  assert.equal(huge.currentTruncated, true)
  assert.equal(huge.rows.length, versions.VERSION_MAX_LINES * 2)
  assert.equal(oldText(huge).length, versions.VERSION_MAX_LINES)
  assert.equal(currentText(huge).length, versions.VERSION_MAX_LINES)
  assert.equal(versions.compareMarkdownVersions(Array(200).fill('a').join('\n'), '').oldTruncated, false)
  assert.equal(versions.compareMarkdownVersions(Array(201).fill('a').join('\n'), '').oldTruncated, true)
  assert.equal(versions.compareMarkdownVersions(' '.repeat(1_000_000), '').oldTruncated, true)
})

test('duplicate-heavy diffs reconstruct both inputs and achieve shortest line edits across small exhaustive cases', () => {
  const sequences = [[]]
  for (let n = 1; n <= 4; n++) {
    for (let bits = 0; bits < 2 ** n; bits++) sequences.push(Array.from({ length: n }, (_, i) => (bits >> i) & 1 ? '😀' : 'a'))
  }
  function commonLength(a, b) {
    // Independent brute-force subsequences on tiny fixtures, not a copy of LCS.
    let best = 0
    for (let mask = 0; mask < 2 ** a.length; mask++) {
      const sub = a.filter((_, i) => mask & (1 << i))
      let j = 0
      for (const line of b) if (line === sub[j]) j++
      if (j === sub.length) best = Math.max(best, j)
    }
    return best
  }
  for (const a of sequences) for (const b of sequences) {
    const result = versions.compareMarkdownVersions(a.join('\n'), b.join('\n'))
    assert.deepEqual(oldText(result), a)
    assert.deepEqual(currentText(result), b)
    assert.equal(result.added + result.removed, a.length + b.length - 2 * commonLength(a, b))
    assert.deepEqual(result.rows.filter(row => row.old).map(row => row.old.number), a.map((_, i) => i + 1))
    assert.deepEqual(result.rows.filter(row => row.current).map(row => row.current.number), b.map((_, i) => i + 1))
  }
})

test('split layout zips only individual change blocks and retains unmatched lines and context', () => {
  const unified = versions.compareMarkdownVersions('same\na\nb\nanchor\nc', 'same\nx\nanchor\ny\nz')
  const rows = versions.splitVersionRows(unified.rows)
  assert.equal(rows.length, 6)
  assert.deepEqual(rows.map(row => [row.old?.text ?? null, row.current?.text ?? null]), [
    ['same', 'same'], ['a', 'x'], ['b', null], ['anchor', 'anchor'], ['c', 'y'], [null, 'z'],
  ])
  assert.deepEqual(rows.filter(row => row.old).map(row => row.old), unified.rows.filter(row => row.old).map(row => row.old))
})

// Execute the actual compiled SFC template, including native field events and
// v-model radio directives. This lightweight renderer does not start a browser.
function mount(content = '# Title\ncontext\nnew()', slug = 'essay') {
  const make = (type, text = '') => vue.markRaw({ type, text, props: {}, children: [], parent: null, value: '', focused: 0, listeners: {},
    focus() { this.focused++ }, addEventListener(name, fn) { this.listeners[name] = fn },
    closest(selector) { return selector === 'button' && this.type === 'button' ? this : null },
  })
  const renderer = vue.createRenderer({
    createElement: type => make(type), createText: value => make('#text', value), createComment: value => make('#comment', value),
    setText(node, value) { node.text = value }, setElementText(node, value) { node.text = value; node.children = [] },
    parentNode: node => node.parent, nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    patchProp(node, key, _old, value) { node.props[key] = value; if (key === 'value') { node.value = value; node._value = value } },
    insert(node, parent, anchor = null) {
      if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, node); node.parent = parent
    },
    remove(node) { node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = null },
  })
  const props = vue.shallowReactive({ slug, content })
  const root = make('root')
  const Panel = component()
  const app = renderer.createApp({ render: () => vue.h(Panel, props) })
  app.mount(root)
  const all = node => [node, ...node.children.flatMap(all)]
  const nodes = type => all(root).filter(node => node.type === type)
  const texts = node => node.text + node.children.map(texts).join('')
  return { root, props, nodes, text: () => texts(root), stop: () => app.unmount(),
    async input(value) { const field = nodes('textarea')[0]; field.value = value; field.props.onInput({ target: field }); await vue.nextTick() },
    async generate() { nodes('button')[0].props.onClick(); await vue.nextTick() },
  }
}

test('compiled component is idle until explicit action, uses actual Markdown, escapes source, and supports both layouts', async () => {
  const hostile = '<img src=x onerror=bad()>'
  const h = mount(`# Heading\ncontext\n${hostile}`)
  try {
    assert.equal(h.nodes('ol').length, 0)
    assert.equal(h.nodes('button')[0].props.disabled, true)
    await h.input('# Heading\ncontext\n<script>old()</script>')
    assert.equal(h.nodes('ol').length, 0)
    await h.generate()
    assert.equal(h.nodes('ol').length, 1)
    assert.equal(h.nodes('code').length, 4)
    assert.ok(h.text().includes('# Heading'))
    assert.ok(h.text().includes(hostile))
    assert.ok(h.text().includes('<script>old()</script>'))
    assert.ok(h.text().includes('− 删除') && h.text().includes('+ 新增') && h.text().includes('未变'))
    assert.equal(h.nodes('img').length + h.nodes('script').length, 0)
    const split = h.nodes('input').find(node => node.value === 'split')
    split.listeners.change()
    await vue.nextTick()
    assert.equal(split.checked, true)
    assert.equal(h.nodes('li').length, 3)
    assert.equal(h.nodes('code').length, 6)
    await h.input('edited')
    assert.equal(h.nodes('ol').length, 0, 'editing invalidates the result')
  } finally { h.stop() }
})

test('real input bounds paste safely and reports clipping even after the comparison, with truthful partial-equality wording', async () => {
  const h = mount('a'.repeat(16_001))
  try {
    await h.input('a'.repeat(16_000) + '😀')
    assert.equal(h.nodes('textarea')[0].value.length, 16_000)
    assert.ok(h.text().includes('已截取'))
    await h.generate()
    assert.ok(h.text().includes('旧稿和当前稿超出限制'))
    assert.ok(h.text().includes('比较范围内未发现行差异'))
    await h.input('one\n'.repeat(201))
    await h.generate()
    assert.ok(h.text().includes('旧稿和当前稿超出限制'))
  } finally { h.stop() }
})

test('IME commits only at composition end, Enter stays native, clear resets and refocuses, and stale identity events are discarded', async () => {
  const h = mount('中文\n第二行')
  try {
    const field = h.nodes('textarea')[0]
    field.props.onCompositionstart({ target: field })
    field.value = '中文\n第二行'
    field.props.onInput({ target: field, isComposing: true })
    await h.generate()
    assert.equal(h.nodes('ol').length, 0)
    field.props.onCompositionend({ target: field })
    await vue.nextTick()
    await h.generate()
    assert.ok(h.text().includes('比较范围内未发现行差异'))
    let prevented = 0
    const event = (target, isComposing, keyCode = 0) => ({ target, isComposing, keyCode, key: 'Enter', preventDefault() { prevented++ }, stopPropagation() {} })
    h.nodes('section')[0].props.onKeydown(event(field, true))
    h.nodes('section')[0].props.onKeydown(event(field, false))
    assert.equal(prevented, 0)
    h.nodes('section')[0].props.onKeydown(event(h.nodes('button')[0], false, 229))
    assert.equal(prevented, 1)
    await h.nodes('button')[1].props.onClick()
    assert.equal(h.nodes('textarea')[0].value, '')
    assert.equal(h.nodes('textarea')[0].focused, 1)
    assert.equal(h.nodes('ol').length, 0)
    for (const [key, value] of [['slug', 'next'], ['content', 'replacement']]) {
      await h.input('draft')
      await h.generate()
      const stale = h.nodes('textarea')[0]
      stale.props.onCompositionstart({ target: stale })
      h.props[key] = value
      await vue.nextTick()
      assert.equal(h.nodes('textarea')[0].value, '')
      assert.equal(h.nodes('ol').length, 0)
      stale.value = 'stale composed text'
      stale.props.onCompositionend({ target: stale })
      stale.props.onInput({ target: stale })
      await vue.nextTick()
      assert.equal(h.nodes('textarea')[0].value, '')
      assert.ok(!h.text().includes('stale composed text'))
    }
    const stale = h.nodes('textarea')[0]
    h.stop()
    stale.props.onInput({ target: stale })
    stale.props.onCompositionend({ target: stale })
    assert.equal(h.root.children.length, 0)
  } finally { if (h.root.children.length) h.stop() }
})

test('SSR has unique labelled controls and honest scope; component is responsive, print-hidden and has no side-effect dependencies', async () => {
  const Panel = component()
  const html = await renderToString(vue.createSSRApp({ render: () => vue.h('div', [vue.h(Panel, { slug: 'a', content: '' }), vue.h(Panel, { slug: 'b', content: '' })]) }))
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1])
  assert.equal(new Set(ids).size, ids.length)
  for (const [, id] of html.matchAll(/\bfor="([^"]+)"/g)) assert.ok(ids.includes(id))
  for (const [, references] of html.matchAll(/aria-(?:labelledby|describedby)="([^"]+)"/g)) {
    for (const id of references.split(' ')) assert.ok(ids.includes(id))
  }
  assert.match(html, /不提供自动修订历史/)
  assert.match(html, /不推断语义或识别移动/)
  assert.match(html, /不联网、不保存/)
  assert.match(source, /@media \(max-width: 640px\)/)
  assert.match(source, /grid-template-columns: minmax\(0, 1fr\)/)
  assert.match(source, /@media print\s*\{\s*\.version-compare\s*\{\s*display: none/)
  assert.doesNotMatch(source, /v-html|localStorage|sessionStorage|fetch\(|addEventListener|setTimeout|setInterval|@\/lib\/api/)
})
