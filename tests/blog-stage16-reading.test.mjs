import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const viewSource = readFileSync(new URL('../src/views/BlogPostView.vue', import.meta.url), 'utf8')
const componentSource = readFileSync(new URL('../src/components/BlogStage16SectionNavigation.vue', import.meta.url), 'utf8')
const component = parse(componentSource)

function createNavigator(headings, activeHeadingId = '') {
  const script = compileScript(component.descriptor, { id: 'stage16-section-navigation' })
  const output = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
  const module = { exports: {} }
  // This setup-only harness has no mounted instance; real useId behavior is covered in stage18.
  vm.runInNewContext(output, { module, exports: module.exports, require(id) { assert.equal(id, 'vue'); return { ...vue, useId: () => 'stage16-section-help' } } })
  const emitted = []
  const props = vue.reactive({ headings, activeHeadingId })
  const setup = module.exports.default.setup(props, { emit: (...args) => emitted.push(args), expose() {} })
  return { props, setup, emitted }
}

test('heading navigation follows the current title and has bounded previous/next targets', () => {
  const headings = [
    { id: 'start', title: '开篇', level: 2 },
    { id: 'details', title: '细节', level: 3 },
    { id: 'end', title: '收尾', level: 2 },
  ]
  const { props, setup } = createNavigator(headings)
  assert.equal(setup.position.value, '尚未定位到标题')
  assert.equal(setup.previousHeading.value, null)
  assert.equal(setup.nextHeading.value?.id, 'start')

  props.activeHeadingId = 'details'
  assert.equal(setup.position.value, '标题 2 / 3')
  assert.equal(setup.previousHeading.value?.id, 'start')
  assert.equal(setup.nextHeading.value?.id, 'end')

  props.activeHeadingId = 'end'
  assert.equal(setup.previousHeading.value?.id, 'details')
  assert.equal(setup.nextHeading.value, null, 'the final heading must not wrap to the start')
  const empty = createNavigator([]).setup
  assert.equal(empty.nextHeading.value, null)
  assert.equal(empty.previousHeading.value, null)
  assert.equal(empty.position.value, '本文没有可导航的二级或三级标题。')
})

test('empty anchors never enable Go or displace valid adjacent headings', () => {
  const { props, setup, emitted } = createNavigator([
    { id: '', title: '无锚点', level: 2 },
    { id: 'details', title: '细节', level: 3 },
    { id: '  ', title: '空白锚点', level: 2 },
  ])
  assert.equal(setup.selectedHeading.value, undefined)
  assert.equal(setup.position.value, '尚未定位到标题')
  assert.equal(setup.nextHeading.value?.id, 'details')
  setup.goToSelectedHeading()
  setup.selectedHeadingId.value = 'details'
  props.headings[1].id = ''
  assert.equal(setup.selectedHeadingId.value, '')
  assert.equal(setup.nextHeading.value, null)
  setup.goToSelectedHeading()
  assert.deepEqual(emitted, [])
  props.headings[1].id = 'details'
  assert.equal(setup.selectedHeading.value, undefined)
  setup.selectedHeadingId.value = 'details'
  setup.goToSelectedHeading()
  assert.deepEqual(emitted, [['navigate', 'details']])
})

test('anchor uniqueness filtering scales linearly and excludes every ambiguous destination', () => {
  let reads = 0
  const headings = Array.from({ length: 300 }, (_, i) => ({
    get id() { reads++; return `part-${i}` }, title: `章节 ${i}`, level: 2,
  }))
  headings.push({ id: 'part-1', title: '歧义标题', level: 2 })
  const { setup } = createNavigator(headings)
  assert.equal(setup.targets.value.length, 299)
  assert.equal(setup.targets.value.some(item => item.id === 'part-1'), false)
  assert.ok(reads < headings.length * 12, `expected bounded linear reads, got ${reads}`)
  assert.equal(setup.nextHeading.value.id, 'part-0')
})

test('stale adjacent callbacks cannot navigate a target that is no longer adjacent to the reading position', () => {
  const { props, setup, emitted } = createNavigator([
    { id: 'first', title: 'First', level: 2 },
    { id: 'second', title: 'Second', level: 2 },
    { id: 'third', title: 'Third', level: 2 },
  ], 'first')
  const stale = setup.nextHeading.value
  props.activeHeadingId = 'second'
  setup.goToAdjacentHeading(stale)
  assert.deepEqual(emitted, [], 'the old next action must not navigate to the now-active heading')
  setup.goToAdjacentHeading(setup.nextHeading.value)
  assert.deepEqual(emitted, [['navigate', 'third']])
})

test('stale adjacent-heading callbacks cannot navigate removed or replaced targets', () => {
  const { props, setup, emitted } = createNavigator([{ id: 'first', title: 'First', level: 2 }, { id: 'last', title: 'Last', level: 2 }])
  const stale = setup.nextHeading.value
  props.headings.splice(0, 1, { id: 'first', title: 'Replacement', level: 2 })
  setup.goToAdjacentHeading(stale)
  assert.deepEqual(emitted, [])
  setup.goToAdjacentHeading(setup.nextHeading.value)
  assert.deepEqual(emitted, [['navigate', 'first']])
  const removed = setup.nextHeading.value
  props.headings.splice(0, 1)
  setup.goToAdjacentHeading(removed)
  assert.equal(emitted.length, 1)
})

test('heading navigator is lazy, accessible, and delegates hash navigation to the article', () => {
  assert.match(viewSource, /await import\('\@\/lib\/blog-editing-tools'\)\)\[tool\]/)
  assert.match(readFileSync(new URL('../src/lib/blog-editing-tools.ts', import.meta.url), 'utf8'), /export \{ default as sectionNav \} from '\@\/components\/BlogStage16SectionNavigation\.vue'/)
  assert.match(viewSource, /articleTool === 'sectionNav'.*articleTools\.sectionNav/s)
  assert.match(viewSource, /:headings="renderedArticle\.headings" :active-heading-id="activeHeadingId" @navigate="navigateMindMap"/)
  assert.doesNotMatch(viewSource, /^import .*BlogStage16SectionNavigation/m)

  const template = compileTemplate({
    source: component.descriptor.template.content,
    filename: 'BlogStage16SectionNavigation.vue',
    id: 'stage16-section-navigation',
    compilerOptions: { bindingMetadata: compileScript(component.descriptor, { id: 'stage16-section-navigation' }).bindings },
  })
  assert.deepEqual(template.errors, [])
  assert.match(componentSource, /<nav[^>]+aria-label="文章标题导航"/)
  assert.match(componentSource, /:disabled="!previousHeading"/)
  assert.match(componentSource, /:disabled="!nextHeading"/)
  assert.match(componentSource, /:aria-label="nextHeading \? `前往下一个标题：\$\{headingLabel\(nextHeading\)\}` : '没有下一个标题'"/)
})
