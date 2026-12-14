import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import { renderToString } from '@vue/server-renderer'
import ts from 'typescript'
import * as vue from 'vue'
import * as compare from '../src/lib/blog-compare.ts'

const source = readFileSync(new URL('../src/components/BlogCompareReading.vue', import.meta.url), 'utf8')
function compile(inlineTemplate) {
  return ts.transpileModule(compileScript(parse(source).descriptor, { id: 'compare-test', inlineTemplate }).content,
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
}
function evaluate(inlineTemplate, hooks = vue) {
  const module = { exports: {} }
  vm.runInNewContext(compile(inlineTemplate), { module, exports: module.exports, require(id) {
    if (id === 'vue') return hooks
    if (id === '@/lib/blog-compare') return compare
    throw new Error(`Unexpected dependency: ${id}`)
  } })
  return module.exports.default
}
const text = value => ({ nodeType: 3, textContent: value, nextSibling: null, parentNode: null })
function element(tagName, children = [], { hidden = false, style = {} } = {}) {
  const root = { nodeType: 1, tagName, isConnected: true, parentNode: null, parentElement: null, nextSibling: null,
    ownerDocument: { defaultView: { getComputedStyle: node => node.style } }, style,
    hasAttribute: () => false,
    matches(selector) { return hidden || selector.split(',').includes(tagName.toLowerCase()) } }
  root.firstChild = children[0] ?? null
  children.forEach((child, index) => { child.parentNode = root; child.parentElement = root; child.nextSibling = children[index + 1] ?? null })
  return root
}
const article = () => element('ARTICLE', [element('H2', [text('小标题')]), element('P', [text('第一段😀'), element('A', [text('链接文字')])]), element('P', [text('第二段')])])

test('DOM prose extraction keeps paragraphs and inline links, omits markup, code, captions, controls and hidden subtrees', () => {
  const root = element('ARTICLE', [
    element('H2', [text('标题')]), element('P', [text('正文'), element('A', [text('链接')])]),
    ...['PRE', 'CODE', 'FIGURE', 'FIGCAPTION', 'SCRIPT', 'STYLE', 'SVG', 'BUTTON', 'TEXTAREA'].map(tag => element(tag, [text('excluded')])),
    element('DIV', [text('hidden')], { hidden: true }),
    element('DIV', [text('css-hidden')], { style: { display: 'none' } }),
    element('P', [text('invisible')], { style: { visibility: 'hidden' } }),
    element('DIV', [text('render-skipped')], { style: { contentVisibility: 'hidden' } }),
    element('DETAILS', [element('P', [text('closed details body')])]),
    element('DIV', [element('P', [text('nested')]), text('after nested')]),
    element('P', [text('<script>literal text</script>')]),
  ])
  assert.deepEqual(compare.extractCompareProse(root), { paragraphs: ['标题', '正文链接', 'nested', 'after nested', '<script>literal text</script>'], truncated: false })
  root.isConnected = false
  assert.deepEqual(compare.extractCompareProse(root).paragraphs, [])
  root.isConnected = true
  element('DIV', [root], { hidden: true })
  assert.deepEqual(compare.extractCompareProse(root).paragraphs, [], 'hidden ancestors suppress extraction too')
})

test('plain pasted text stays literal and ordinal rows include missing-side placeholders without claiming matching', () => {
  const current = compare.extractCompareProse(article())
  const pasted = compare.parseCompareText('第一行\r\n\r\n <img src=x onerror=alert(1)> \n第三行\n第四行')
  assert.deepEqual(pasted.paragraphs, ['第一行', '<img src=x onerror=alert(1)>', '第三行', '第四行'])
  const rows = compare.alignCompareParagraphs(current, pasted)
  assert.equal(rows.length, 4)
  assert.deepEqual(rows[0], { current: '小标题', pasted: '第一行' })
  assert.deepEqual(rows[3], { current: '', pasted: '第四行' })
  assert.deepEqual(compare.parseCompareText(' \r\n\t ').paragraphs, [])
})

test('input, output, paragraph, node and whitespace scan budgets are bounded with Unicode-safe boundaries', () => {
  assert.equal(compare.boundCompareInput('a'.repeat(11_999) + '😀').length, 11_999)
  const huge = compare.extractCompareProse(element('ARTICLE', [element('P', [text('😀'.repeat(7_000))])]))
  assert.equal(huge.truncated, true)
  assert.equal(huge.paragraphs.join('').length, 12_000)
  assert.equal(huge.paragraphs[0].endsWith('😀'), true)
  assert.equal(compare.parseCompareText('a'.repeat(12_000)).truncated, false)
  assert.equal(compare.parseCompareText('a'.repeat(12_001)).truncated, true)
  const many = compare.parseCompareText('段\n'.repeat(100))
  assert.equal(many.paragraphs.length, 80)
  assert.equal(many.truncated, true)
  const nodes = compare.extractCompareProse(element('ARTICLE', Array.from({ length: 10_010 }, () => text(''))))
  assert.equal(nodes.truncated, true)
  const spaces = compare.extractCompareProse(element('ARTICLE', [text(' '.repeat(60_000)), text('must not reach')]))
  assert.equal(spaces.truncated, true)
  assert.deepEqual(spaces.paragraphs, [])
  // Iterative traversal also survives a deeply nested article without stack recursion.
  let deep = text('deep')
  for (let i = 0; i < 5_000; i++) deep = element('SPAN', [deep])
  assert.deepEqual(compare.extractCompareProse(element('ARTICLE', [deep])).paragraphs, ['deep'])
})

function harness() {
  const unmounted = []
  const component = evaluate(false, { ...vue, useId: () => 'compare-test', onBeforeUnmount: fn => unmounted.push(fn) })
  const props = vue.shallowReactive({ slug: 'essay', title: '文章', body: article(), content: 'markdown-v1' })
  const scope = vue.effectScope()
  const state = scope.run(() => component.setup(props, { expose() {} }))
  let stopped = false
  return { state, props, stop() { if (stopped) return; stopped = true; unmounted.forEach(fn => fn()); scope.stop() } }
}
const input = value => ({ target: { value } })

test('compiled SFC stays idle until explicit generation, invalidates edited previews, clears and resets synchronously for all identity props', () => {
  const h = harness()
  try {
    assert.equal(h.state.rows.value.length, 0)
    h.state.compare()
    assert.match(h.state.notice.value, /请先粘贴/)
    h.state.onInput(input('另一段\n第二段'))
    h.state.compare()
    assert.equal(h.state.rows.value.length, 3)
    assert.equal(h.state.rows.value[0].pasted, '另一段')
    h.state.onInput(input('编辑后'))
    assert.equal(h.state.rows.value.length, 0)
    let focused = 0
    h.state.textarea.value = { value: '编辑后', focus: () => focused++ }
    h.state.clear()
    assert.equal(h.state.draft.value, '')
    assert.equal(h.state.textarea.value.value, '')
    assert.equal(focused, 1)
    for (const [key, value] of [['slug', 'next'], ['body', article()], ['content', 'markdown-v2'], ['title', '新标题']]) {
      h.state.onInput(input('待清空'))
      h.state.compare()
      assert.ok(h.state.rows.value.length)
      h.props[key] = value
      assert.equal(h.state.draft.value, '', key)
      assert.equal(h.state.rows.value.length, 0, key)
      assert.equal(h.state.notice.value, '', key)
    }
  } finally { h.stop() }
})

test('compiled SFC bounds programmatic paste, preserves committed IME and native multiline keys, discards stale composition after reset', () => {
  const h = harness()
  try {
    const huge = input('a'.repeat(11_999) + '😀')
    h.state.onInput(huge)
    assert.equal(huge.target.value.length, 11_999)
    assert.equal(h.state.draft.value.length, 11_999)
    assert.match(h.state.notice.value, /截取/)
    h.state.clear()
    h.state.onCompositionStart()
    h.state.onInput({ ...input('拼音'), isComposing: true })
    h.state.compare()
    assert.equal(h.state.draft.value, '')
    assert.equal(h.state.rows.value.length, 0)
    h.state.onCompositionEnd(input('中文\n第二行'))
    assert.equal(h.state.draft.value, '中文\n第二行')
    h.state.compare()
    assert.ok(h.state.rows.value.length)
    let prevented = 0, stopped = 0
    const event = (key, isComposing, button, keyCode = 0) => ({ key, isComposing, keyCode, target: { closest: () => button }, preventDefault() { prevented++ }, stopPropagation() { stopped++ } })
    h.state.onKeydown(event('Enter', false, null))
    h.state.onKeydown(event('Enter', true, null))
    assert.equal(prevented, 0, 'textarea Enter remains a newline, even during composition')
    h.state.onKeydown(event('Enter', true, {}))
    h.state.onKeydown(event(' ', false, {}, 229))
    assert.equal(prevented, 2)
    assert.equal(stopped, 2)
    h.state.onCompositionStart()
    h.props.content = 'replacement'
    h.state.onCompositionEnd(input('旧身份文字'))
    assert.equal(h.state.draft.value, '')
  } finally { h.stop() }
})

test('compiled SFC reports missing/hidden/broken prose, truthful truncation and rejects stale handlers after unmount', () => {
  const h = harness()
  try {
    h.props.body = null
    h.state.onInput(input('对照'))
    h.state.compare()
    assert.match(h.state.notice.value, /尚未就绪/)
    h.props.body = element('ARTICLE', [element('CODE', [text('secret')])])
    h.state.onInput(input('对照'))
    h.state.compare()
    assert.match(h.state.notice.value, /没有可提取/)
    const broken = article()
    Object.defineProperty(broken, 'firstChild', { get() { throw new Error('DOM failure') } })
    h.props.body = broken
    h.state.onInput(input('对照'))
    h.state.compare()
    assert.match(h.state.notice.value, /无法提取/)
    h.props.body = element('ARTICLE', [text('x'.repeat(13_000))])
    h.state.onInput(input('对照'))
    h.state.compare()
    assert.match(h.state.notice.value, /仅显示前部/)
    h.stop()
    assert.equal(h.state.draft.value, '')
    assert.equal(h.state.rows.value.length, 0)
    h.state.onInput(input('stale'))
    h.state.compare()
    h.state.clear()
    h.state.onCompositionEnd(input('stale'))
    assert.equal(h.state.draft.value, '')
    assert.equal(h.state.notice.value, '')
  } finally { h.stop() }
})

// Mount the actual compiled template with Vue's renderer, dispatching its native
// textarea/button handlers rather than testing an imitation of component logic.
function mountedPanel() {
  const make = (type, text = '') => ({ type, text, props: {}, children: [], parent: null, value: '', focus() {} })
  const renderer = vue.createRenderer({
    createElement: type => make(type), createText: value => make('#text', value), createComment: value => make('#comment', value),
    setText: (node, value) => { node.text = value }, setElementText: (node, value) => { node.text = value; node.children = [] },
    parentNode: node => node.parent, nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    patchProp(node, key, _old, value) { node.props[key] = value; if (key === 'value') node.value = value },
    insert(node, parent, anchor = null) {
      if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, node); node.parent = parent
    },
    remove(node) { node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = null },
  })
  const root = make('root')
  const props = vue.shallowReactive({ slug: 'essay', title: '<b>Title</b>', body: article(), content: 'v1' })
  const component = evaluate(true)
  const app = renderer.createApp({ render: () => vue.h(component, props) })
  app.mount(root)
  const all = node => [node, ...node.children.flatMap(all)]
  return { props, root, nodes: type => all(root).filter(node => node.type === type), stop: () => app.unmount() }
}

test('real compiled template native events generate semantic aligned rows, render hostile input as text, and clear on replacement', async () => {
  const h = mountedPanel()
  try {
    const textarea = h.nodes('textarea')[0]
    assert.equal(textarea.props.maxlength, 12_000)
    assert.equal(h.nodes('table').length, 0)
    textarea.value = '<img onerror=bad()>\n第二行'
    textarea.props.onInput({ target: textarea })
    await vue.nextTick()
    const generate = h.nodes('button')[0]
    assert.equal(generate.props.disabled, false)
    generate.props.onClick()
    await vue.nextTick()
    assert.equal(h.nodes('table').length, 1)
    assert.equal(h.nodes('th').length, 2)
    assert.equal(h.nodes('td').length, 6)
    assert.equal(h.nodes('img').length, 0)
    assert.ok(h.nodes('p').some(node => node.text === '<img onerror=bad()>'))
    assert.ok(h.nodes('p').some(node => node.text === '（本侧无此段落）'))
    h.props.content = 'v2'
    await vue.nextTick()
    assert.equal(h.nodes('textarea')[0].value, '')
    assert.equal(h.nodes('table').length, 0)
  } finally { h.stop() }
})

test('compiled SSR labels use unique IDs, controls remain native, and responsive/print rules are explicit', async () => {
  const component = evaluate(true)
  const props = { slug: 'essay', title: 'title', body: null, content: '' }
  const html = await renderToString(vue.createSSRApp({ render: () => vue.h('div', [vue.h(component, props), vue.h(component, props)]) }))
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1])
  assert.equal(new Set(ids).size, ids.length)
  for (const [, id] of html.matchAll(/\bfor="([^"]+)"/g)) assert.ok(ids.includes(id))
  assert.match(html, /role="status" aria-live="polite"/)
  assert.match(html, /不是翻译/)
  assert.match(html, /不会获取第二篇文章/)
  assert.match(html, /<button type="button"/)
  assert.match(source, /min-height:\s*44px/)
  assert.match(source, /@media \(max-width: 640px\)/)
  assert.match(source, /grid-template-columns: minmax\(0, 1fr\)/)
  assert.match(source, /@media print\s*\{\s*\.compare-reading\s*\{\s*display: none/)
  assert.doesNotMatch(source, /v-html|localStorage|sessionStorage|fetch\(|cloneNode|addEventListener|setTimeout|setInterval/)
})
