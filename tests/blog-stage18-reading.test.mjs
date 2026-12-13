import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const componentSource = source('src/components/BlogStage16SectionNavigation.vue')
const descriptor = parse(componentSource).descriptor
const compiled = ts.transpileModule(compileScript(descriptor, { id: 'stage18-reading', inlineTemplate: true }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const headings = () => [
  { id: '开篇', title: '开篇', level: 2 },
  { id: '重复标题', title: '重复标题', level: 3 },
  { id: '重复标题-2', title: '重复标题', level: 2 },
  { id: 'end', title: '<script>不是 HTML</script>', level: 2 },
]

function harness(t, initial = {}, instances = 1) {
  const module = { exports: {} }
  const sandbox = { module, exports: module.exports, require(id) { assert.equal(id, 'vue'); return vue } }
  for (const key of ['window', 'document', 'fetch', 'XMLHttpRequest', 'localStorage', 'sessionStorage']) {
    Object.defineProperty(sandbox, key, { get() { assert.fail(`Unexpected ${key} access`) } })
  }
  vm.runInNewContext(compiled, sandbox)
  const emitted = []
  const props = vue.reactive({ headings: headings(), activeHeadingId: '', ...initial })
  class Node {
    constructor(type) { this.type = type; this.children = []; this.parent = null; this.props = {} }
  }
  const remove = node => { if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = null }
  const renderer = vue.createRenderer({
    createElement: type => new Node(type), createText: text => Object.assign(new Node('#text'), { text }), createComment: text => Object.assign(new Node('#comment'), { text }),
    setText: (node, text) => { node.text = text }, setElementText: (node, text) => { node.children = []; node.text = text },
    parentNode: node => node.parent, nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    insert(node, parent, anchor = null) { remove(node); node.parent = parent; parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, node) },
    remove, patchProp(node, key, _old, value) { node.props[key] = value },
  })
  const root = new Node('root')
  const app = renderer.createApp({ render: () => Array.from({ length: instances }, (_, key) => vue.h(module.exports.default, { ...props, key, onNavigate: id => emitted.push(id) })) })
  app.mount(root)
  t.after(() => app.unmount())
  const all = (type, node = root) => [...(node.type === type ? [node] : []), ...node.children.flatMap(child => all(type, child))]
  const text = node => String(node.text ?? '') + node.children.filter(child => child.type !== '#comment').map(text).join('')
  const go = () => all('button').find(node => text(node) === '前往所选标题')
  const select = async id => { all('select')[0].props.onChange({ target: { value: id } }); await vue.nextTick() }
  return { props, emitted, all, text, go, select, app, root }
}

test('native chooser is labelled and bounded to existing headings; changing selection alone never navigates', async t => {
  const h = harness(t)
  const label = h.all('label')[0]
  assert.match(h.text(label), /^选择要前往的标题/)
  assert.equal(h.all('select', label).length, 1, 'native select has an enclosing accessible label')
  assert.deepEqual(h.all('option').map(node => node.props.value), ['', '开篇', '重复标题', '重复标题-2', 'end'])
  assert.equal(h.all('option')[0].props.disabled, '')
  assert.match(h.text(h.all('option')[2]), /2 · 子标题：重复标题/)
  assert.match(h.text(h.all('option')[3]), /3 · 重复标题/)
  assert.equal(h.all('script').length, 0, 'heading titles remain text, never markup')
  assert.equal(h.go().props.disabled, true)
  assert.equal(h.go().props.type, 'button')
  await h.select('重复标题-2')
  assert.deepEqual(h.emitted, [], 'native keyboard/pointer selection must not change hash or focus')
  assert.equal(h.go().props.disabled, false)
  assert.equal(h.go().props['aria-label'], '前往所选标题：重复标题')
  h.go().props.onClick()
  assert.deepEqual(h.emitted, ['重复标题-2'], 'duplicate titles navigate by the exact existing ID')
})

test('only second and third level headings become navigation targets', async t => {
  const h = harness(t, { headings: [
    { id: 'main', title: 'Page title', level: 1 },
    { id: 'valid', title: 'Section', level: 2 },
    { id: 'deep', title: 'Deep heading', level: 4 },
  ] })
  assert.deepEqual(h.all('option').map(node => node.props.value), ['', 'valid'])
  assert.match(h.all('button')[1].props['aria-label'], /Section/)
  await h.select('deep')
  h.go().props.onClick()
  assert.deepEqual(h.emitted, [])
})

test('interior BOM separators are readable consistently without changing heading targets', async t => {
  const h = harness(t, { headings: [{ id: 'original﻿id', title: 'First﻿Second', level: 2 }] })
  assert.equal(h.all('button')[1].props['aria-label'], '前往下一个标题：First Second')
  assert.match(h.text(h.all('option')[1]), /First Second/)
  await h.select('original﻿id')
  assert.equal(h.go().props['aria-label'], '前往所选标题：First Second')
  h.go().props.onClick()
  assert.deepEqual(h.emitted, ['original﻿id'])
})

test('formatting-only heading text cannot hide navigation labels or reorder visible titles', async t => {
  const h = harness(t, { headings: [
    { id: 'fallback', title: '­\u009b', level: 2 },
    { id: 'readable', title: 'Read­able ‮🐈\ud800', level: 3 },
  ] })
  assert.equal(h.all('button')[1].props['aria-label'], '前往下一个标题：fallback')
  assert.equal(h.text(h.all('option')[2]), '2 · 子标题：Readable 🐈')
  await h.select('readable')
  assert.equal(h.go().props['aria-label'], '前往所选标题：Readable 🐈')
  h.go().props.onClick()
  assert.deepEqual(h.emitted, ['readable'])
  h.props.activeHeadingId = 'fallback'
  await vue.nextTick()
  assert.match(h.text(h.all('p')[0]), /标题 1 \/ 2 · fallback/)
})

test('untitled headings have a consistent fallback in options, position and navigation buttons', async t => {
  const h = harness(t, { headings: [
    { id: 'section', title: '', level: 2 },
    { id: 'section-2', title: '  ', level: 3 },
  ] })
  const labels = () => h.all('button').map(node => node.props['aria-label'])
  assert.equal(labels()[1], '前往下一个标题：section')
  assert.equal(h.text(h.all('option')[2]), '2 · 子标题：section-2')
  await h.select('section-2')
  assert.equal(labels()[2], '前往所选标题：section-2')
  h.go().props.onClick()
  assert.deepEqual(h.emitted, ['section-2'])
  h.props.activeHeadingId = 'section-2'
  await vue.nextTick()
  assert.equal(labels()[0], '上一个标题：section')
  assert.match(h.text(h.all('p')[0]), /标题 2 \/ 2 · section-2/)
})

test('native chooser describes its explicit-action behavior with instance-local instructions', async t => {
  const h = harness(t, {}, 2)
  const panels = h.all('nav')
  const descriptionIds = panels.map(panel => {
    const select = h.all('select', panel)[0]
    const descriptionId = select.props['aria-describedby']
    assert.equal(typeof descriptionId, 'string', 'the chooser must reference its usage instructions')
    assert.ok(descriptionId.length > 0)
    const help = h.all('p', panel).find(node => node.props.id === descriptionId)
    assert.ok(help, 'the description must resolve inside the same navigation panel')
    assert.match(h.text(help), /选择标题后，点击“前往所选标题”才会跳转/)
    return descriptionId
  })
  assert.equal(new Set(descriptionIds).size, 2, 'two mounted panels must not share instruction IDs')
  await h.select('end')
  h.props.activeHeadingId = '开篇'
  await vue.nextTick()
  assert.deepEqual(h.all('select').map(node => node.props['aria-describedby']), descriptionIds, 'instruction IDs stay stable across selection and position updates')
  assert.deepEqual(h.emitted, [])
  h.props.headings = []
  await vue.nextTick()
  assert.equal(h.all('select').length, 0, 'empty panels leave no described chooser behind')
})

test('native chooser marks only the exact current heading without disabling it or adding controls', t => {
  const h = harness(t, { activeHeadingId: '重复标题-2' })
  const options = h.all('option')
  assert.equal(h.text(options[2]), '2 · 子标题：重复标题')
  assert.equal(h.text(options[3]), '3 · 重复标题 · 正在阅读')
  assert.equal(options[3].props.disabled, undefined, 'the current heading remains a native selectable option')
  assert.equal(options.filter(node => h.text(node).includes('正在阅读')).length, 1)
  assert.equal(h.all('select')[0].props.value, '', 'current-position context does not preselect a destination')
  assert.equal(h.all('button').length, 3, 'reuse existing controls only')
  assert.deepEqual(h.emitted, [])
})

test('current-option marker follows reading position, not a pending choice, and disappears for unknown positions', async t => {
  const h = harness(t, { activeHeadingId: '开篇' })
  const currentOptions = () => h.all('option').filter(node => h.text(node).includes('正在阅读'))
  await h.select('end')
  assert.deepEqual(currentOptions().map(node => node.props.value), ['开篇'])
  assert.deepEqual(h.emitted, [], 'selection alone still cannot change hash, position or focus')
  h.props.activeHeadingId = 'end'
  await vue.nextTick()
  assert.deepEqual(currentOptions().map(node => node.props.value), ['end'])
  assert.equal(h.text(currentOptions()[0]), '4 · <script>不是 HTML</script> · 正在阅读')
  assert.equal(h.all('script').length, 0)
  assert.equal(h.all('select')[0].props.value, '', 'position changes still discard pending selections')
  assert.equal(h.go().props.disabled, true)
  for (const id of ['missing-heading', '']) {
    h.props.activeHeadingId = id
    await vue.nextTick()
    assert.equal(currentOptions().length, 0, 'unknown/pre-heading position must not invent a current option')
  }
  h.props.headings = []
  await vue.nextTick()
  assert.equal(h.all('select').length, 0)
  assert.deepEqual(h.emitted, [])
})

test('explicit Go preserves Unicode IDs verbatim and stale or empty choices cannot emit', async t => {
  const h = harness(t)
  h.go().props.onClick()
  await h.select('missing-heading')
  assert.equal(h.go().props.disabled, true)
  h.go().props.onClick()
  assert.deepEqual(h.emitted, [])
  await h.select('开篇')
  h.go().props.onClick()
  assert.deepEqual(h.emitted, ['开篇'], 'the parent, not this panel, handles hash encoding')
  await h.select('')
  h.go().props.onClick()
  assert.deepEqual(h.emitted, ['开篇'])
})

test('current-heading changes and replacement lists reset pending choices without automatic navigation', async t => {
  const h = harness(t)
  await h.select('end')
  h.props.activeHeadingId = '重复标题'
  await vue.nextTick()
  assert.equal(h.all('select')[0].props.value, '')
  assert.equal(h.go().props.disabled, true)
  assert.match(h.text(h.all('p')[0]), /标题 2 \/ 4/)
  await h.select('end')
  h.props.headings = headings()
  await vue.nextTick()
  assert.equal(h.all('select')[0].props.value, '', 'replacing an article list resets even coincident heading IDs')
  h.go().props.onClick()
  assert.deepEqual(h.emitted, [])
})

test('renaming the chosen heading invalidates the pending action even when its anchor survives', async t => {
  const h = harness(t)
  await h.select('重复标题-2')
  h.props.headings[2].title = '新章节'
  await vue.nextTick()
  assert.equal(h.all('select')[0].props.value, '')
  assert.equal(h.go().props.disabled, true)
  h.go().props.onClick()
  assert.deepEqual(h.emitted, [])
  await h.select('重复标题-2')
  assert.equal(h.go().props['aria-label'], '前往所选标题：新章节')
  h.go().props.onClick()
  assert.deepEqual(h.emitted, ['重复标题-2'])
})

test('changing the selected heading level invalidates the old destination description', async t => {
  const h = harness(t)
  await h.select('重复标题-2')
  h.props.headings[2].level = 3
  await vue.nextTick()
  assert.equal(h.all('select')[0].props.value, '')
  assert.equal(h.go().props.disabled, true)
  h.go().props.onClick()
  assert.deepEqual(h.emitted, [])
  await h.select('重复标题-2')
  assert.match(h.text(h.all('option')[3]), /子标题：重复标题/)
  h.go().props.onClick()
  assert.deepEqual(h.emitted, ['重复标题-2'])
})

test('replacing a chosen heading object invalidates intent even when its displayed identity is reused', async t => {
  const h = harness(t)
  await h.select('end')
  h.props.headings.splice(3, 1, { ...h.props.headings[3] })
  await vue.nextTick()
  assert.equal(h.all('select')[0].props.value, '')
  assert.equal(h.go().props.disabled, true)
  h.go().props.onClick()
  assert.deepEqual(h.emitted, [])
  await h.select('end')
  h.go().props.onClick()
  assert.deepEqual(h.emitted, ['end'])
})

test('unrelated in-place heading edits preserve a valid pending choice without navigating', async t => {
  const h = harness(t)
  await h.select('end')
  h.props.headings[0].title = '新的开篇'
  h.props.headings.splice(1, 1)
  await vue.nextTick()
  assert.equal(h.all('select')[0].props.value, 'end')
  assert.equal(h.go().props.disabled, false)
  assert.deepEqual(h.emitted, [])
})

test('an unknown chooser value is discarded and cannot become actionable when its ID later appears', async t => {
  const h = harness(t)
  await h.select('later-heading')
  assert.equal(h.all('select')[0].props.value, '', 'an unknown value must restore the native placeholder')
  assert.equal(h.go().props.disabled, true)
  h.props.headings.push({ id: 'later-heading', title: '稍后出现的标题', level: 2 })
  await vue.nextTick()
  assert.equal(h.all('select')[0].props.value, '', 'new headings must not resurrect an invalid pending choice')
  assert.equal(h.go().props.disabled, true)
  h.go().props.onClick()
  assert.deepEqual(h.emitted, [], 'only a fresh explicit choice may make the new destination actionable')
  await h.select('later-heading')
  assert.equal(h.go().props.disabled, false)
  h.go().props.onClick()
  assert.deepEqual(h.emitted, ['later-heading'])
})

test('removing a selected heading discards its choice even if restored; empty articles retain bounded adjacent controls', async t => {
  const h = harness(t)
  await h.select('end')
  const removed = h.props.headings.pop()
  await vue.nextTick()
  assert.equal(h.go().props.disabled, true)
  assert.equal(h.all('select')[0].props.value, '', 'removing the chosen destination restores the native placeholder')
  h.go().props.onClick()
  assert.deepEqual(h.emitted, [])
  h.props.headings.push(removed)
  await vue.nextTick()
  assert.equal(h.all('select')[0].props.value, '', 'a restored ID must not resurrect a discarded choice')
  assert.equal(h.go().props.disabled, true)
  h.go().props.onClick()
  assert.deepEqual(h.emitted, [], 'restoring a heading still requires a fresh explicit choice')
  await h.select(removed.id)
  assert.equal(h.go().props.disabled, false, 'the restored heading remains available for a fresh choice')
  assert.deepEqual(h.emitted, [])
  h.props.headings = []
  await vue.nextTick()
  assert.equal(h.all('select').length, 0)
  assert.equal(h.go(), undefined)
  assert.ok(h.all('button').every(node => node.props.disabled === true))
  assert.match(h.text(h.all('p')[0]), /本文没有可导航的二级或三级标题/)
})

test('chooser instructions disappear with the last heading and return with the picker', async t => {
  const h = harness(t, { headings: [] })
  const panel = h.all('nav')[0]
  assert.doesNotMatch(h.text(panel), /选择标题后|前往所选标题/)
  h.props.headings = headings()
  await vue.nextTick()
  const id = h.all('select')[0].props['aria-describedby']
  assert.ok(id)
  assert.match(h.text(h.all('p').find(node => node.props.id === id)), /选择标题后/)
  h.props.headings = []
  await vue.nextTick()
  assert.doesNotMatch(h.text(panel), /选择标题后|前往所选标题/)
  assert.deepEqual(h.emitted, [])
})

test('repeated explicit Go discards its choice without waiting for the active heading to update', async t => {
  const h = harness(t, { activeHeadingId: '开篇' })
  await h.select('end')
  h.go().props.onClick()
  await vue.nextTick()
  assert.deepEqual(h.emitted, ['end'])
  assert.equal(h.all('select')[0].props.value, '', 'completed intent returns the chooser to its placeholder')
  assert.equal(h.go().props.disabled, true)
  h.go().props.onClick()
  assert.deepEqual(h.emitted, ['end'], 'repeat activation cannot replay a completed intent')
  await h.select('end')
  h.go().props.onClick()
  assert.deepEqual(h.emitted, ['end', 'end'], 'a fresh explicit selection can retry the same target')
})

test('adjacent navigation cancels a pending Go before the active heading catches up', async t => {
  const h = harness(t, { activeHeadingId: '重复标题' })
  for (const [index, target] of ['开篇', '重复标题-2'].entries()) {
    await h.select('end')
    const pendingGo = h.go().props.onClick
    h.all('button')[index].props.onClick()
    pendingGo()
    await vue.nextTick()
    assert.equal(h.emitted.length, index + 1, 'the superseded choice cannot replay even in the same tick')
    assert.equal(h.emitted[index], target)
    assert.equal(h.all('select')[0].props.value, '')
    assert.equal(h.go().props.disabled, true)
  }
})

test('malformed formatting-only heading anchors cannot become fallback labels', async t => {
  const h = harness(t, { activeHeadingId: '‮', headings: [
    { id: '‮', title: '', level: 2 },
    { id: 'chapter-2', title: '​Readable', level: 3 },
  ] })
  assert.equal(h.all('button')[1].props['aria-label'], '前往下一个标题：Readable')
  assert.match(h.text(h.all('option')[1]), /未命名标题/)
  assert.match(h.text(h.all('option')[2]), /Readable/)
  await h.select('‮')
  assert.equal(h.go().props.disabled, false)
  assert.equal(h.go().props['aria-label'], '前往所选标题：未命名标题')
  h.go().props.onClick()
  assert.deepEqual(h.emitted, ['‮'], 'display cleanup must not rewrite the original valid heading target')
})

test('invisible heading labels fall back to their exact anchors without rewriting destinations', async t => {
  const h = harness(t, { headings: [
    { id: 'anchor-1', title: '​⁠', level: 2 },
    { id: 'anchor-2', title: 'First​Second', level: 3 },
  ] })
  assert.equal(h.all('button')[1].props['aria-label'], '前往下一个标题：anchor-1')
  assert.match(h.text(h.all('option')[2]), /First Second/)
  await h.select('anchor-1')
  assert.equal(h.go().props['aria-label'], '前往所选标题：anchor-1')
  h.go().props.onClick()
  assert.deepEqual(h.emitted, ['anchor-1'])
})

test('existing previous/next boundaries remain intact and chooser state is discarded on unmount', async t => {
  const h = harness(t, { activeHeadingId: '开篇' })
  assert.equal(h.all('button')[0].props.disabled, true)
  h.all('button')[1].props.onClick()
  assert.deepEqual(h.emitted, ['重复标题'])
  h.props.activeHeadingId = 'end'
  await vue.nextTick()
  assert.equal(h.all('button')[1].props.disabled, true)
  h.all('button')[0].props.onClick()
  assert.deepEqual(h.emitted, ['重复标题', '重复标题-2'])
  await h.select('开篇')
  h.app.unmount()
  h.props.activeHeadingId = '重复标题'
  await vue.nextTick()
  const reopened = harness(t, { activeHeadingId: '重复标题' })
  assert.equal(reopened.all('select')[0].props.value, '')
  assert.equal(reopened.go().props.disabled, true)
  assert.deepEqual(reopened.emitted, [])
})

test('improvement stays in the existing lazy family and delegates query/hash, focus and lifecycle handling unchanged', () => {
  const article = source('src/views/BlogPostView.vue')
  assert.match(source('src/lib/blog-editing-tools.ts'), /export \{ default as sectionNav \} from '@\/components\/BlogStage16SectionNavigation\.vue'/)
  assert.doesNotMatch(article, /^import .*BlogStage16SectionNavigation/m)
  assert.match(article, /await import\('@\/lib\/blog-editing-tools'\)\)\[tool\]/)
  assert.match(article, /:key="`\$\{post.slug\}:sectionNav`" :headings="renderedArticle.headings" :active-heading-id="activeHeadingId" @navigate="navigateMindMap"/)
  assert.match(article, /router.replace\(\{ query: route.query, hash: `#\$\{target.id\}` \}\)/)
  assert.match(article, /articleId !== loadId \|\| disposed \|\| !target.isConnected/)
  assert.match(article, /target.focus\(\{ preventScroll: true \}\)/)
  assert.doesNotMatch(componentSource, /fetch\(|localStorage|sessionStorage|scrollIntoView|requestAnimationFrame|@keydown|@keyup|animation:|transition:|behavior:\s*'smooth'/)
  assert.match(componentSource, /class="form-row section-picker"/)
  assert.match(componentSource, /class="field"/)
  assert.doesNotMatch(componentSource, /\.section-picker\s*\{[^}]*display:\s*flex/s)
  assert.match(componentSource, /\.section-picker select[^}]*min-height:\s*44px/s)
  assert.match(componentSource, /\.section-picker label[^}]*min-width:\s*0/s)
  assert.match(componentSource, /\.section-picker select:focus-visible[^}]*outline:\s*2px/s)
})
