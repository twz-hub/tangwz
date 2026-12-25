import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import vm from 'node:vm'
import { baseParse } from '@vue/compiler-dom'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as vueRouter from 'vue-router'

const root = resolve(import.meta.dirname, '..')
const readView = (name) => readFileSync(resolve(root, 'src/views', name), 'utf8')
const transpile = (source) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

function siteRouter() {
  const module = { exports: {} }
  const imports = {
    vue,
    'vue-router': { ...vueRouter, createWebHistory: vueRouter.createMemoryHistory },
    '@/composables/useProfileHome': { trackProfileHome() {} },
    '@/lib/site-metadata': { pageMetadata() {} },
    '@/lib/seo': { applyMetadata() {} },
  }
  vm.runInNewContext(transpile(readFileSync(resolve(root, 'src/router/index.ts'), 'utf8')), {
    module, exports: module.exports,
    require(name) {
      assert.ok(Object.hasOwn(imports, name), `Unexpected router dependency: ${name}`)
      return imports[name]
    },
  })
  return module.exports.router
}

function directLinks(view, className, context) {
  const tree = baseParse(parse(readView(view)).descriptor.template.content)
  const links = []
  function walk(node) {
    const classes = node.props?.find(prop => prop.type === 6 && prop.name === 'class')?.value?.content.split(' ') ?? []
    if (node.tag === 'RouterLink' && classes.includes(className)) {
      const target = node.props.find(prop => prop.type === 7 && prop.name === 'bind' && prop.arg?.content === 'to')
      assert.ok(target?.exp?.content, `${view} direct link has a route target`)
      links.push(vm.runInNewContext(`(${target.exp.content})`, context))
    }
    for (const child of node.children ?? []) walk(child)
  }
  walk(tree)
  assert.equal(links.length, 2, `${view} retains both existing direct links`)
  return links
}

function linkageState(view, query, matcher) {
  const source = parse(readView(view)).descriptor.scriptSetup.content
  const syntax = ts.createSourceFile(view, source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS)
  const names = ['linkagePlace', 'linkageDate', 'linkageHighlight', 'linkageDismissed', 'hasLinkageQuery', 'linkageSummary']
  const statements = syntax.statements.filter(statement => (
    ts.isVariableStatement(statement) && statement.declarationList.declarations.some(declaration => names.includes(declaration.name.getText(syntax)))
  ) || (ts.isFunctionDeclaration(statement) && statement.name?.text === matcher))
  assert.equal(statements.length, names.length + 1)
  const script = `${statements.map(statement => statement.getText(syntax)).join('\n')}\n({ linkageSummary, hasLinkageQuery, linkageDismissed, matches: ${matcher} })`
  return vm.runInNewContext(transpile(script), { computed: vue.computed, ref: vue.ref, route: { query } })
}

const selectedPlace = { city: '杭州 & 苏州', name: '湖边散步', visited_on: '2026-10-12' }
const entry = { title: selectedPlace.city, date: selectedPlace.visited_on }

test('TravelView supports cross-page linkage query parsing, banner, highlight, and direct links', () => {
  const src = readView('TravelView.vue')
  assert.match(src, /route\.query\.place/)
  assert.match(src, /route\.query\.date/)
  assert.match(src, /route\.query\.highlight/)
  assert.match(src, /跨页联动高亮/)
  assert.match(src, /aria-label="关闭跨页联动高亮提示"/)
  assert.match(src, /is-linkage-highlight/)
  assert.match(src, /isPlaceLinkageMatch/)
  assert.match(src, /查看同地\/同日年鉴/)
  assert.match(src, /查看同地留言/)
  const router = siteRouter()
  const targets = directLinks('TravelView.vue', 'travel-cross-link', { selectedPlace })
  assert.deepEqual(targets.map(target => router.resolve(target).name), ['memories', 'guestbook'])
  for (const target of targets) {
    const resolved = router.resolve(router.resolve(target).href)
    assert.deepEqual(resolved.query, { place: selectedPlace.city, date: selectedPlace.visited_on })
  }
})

test('YearbookView supports cross-page linkage query parsing, banner, highlight, and direct links', () => {
  const src = readView('YearbookView.vue')
  assert.match(src, /useRoute/)
  assert.match(src, /route\.query\.place/)
  assert.match(src, /route\.query\.date/)
  assert.match(src, /route\.query\.highlight/)
  assert.match(src, /跨页联动高亮/)
  assert.match(src, /aria-label="关闭跨页联动高亮提示"/)
  assert.match(src, /is-linkage-highlight/)
  assert.match(src, /isYearbookLinkageMatch/)
  assert.match(src, /查看同地足迹/)
  assert.match(src, /查看同日留言/)
  const router = siteRouter()
  const targets = directLinks('YearbookView.vue', 'yb-cross-link', { entry })
  assert.deepEqual(targets.map(target => router.resolve(target).name), ['trips', 'guestbook'])
  assert.deepEqual(router.resolve(router.resolve(targets[0]).href).query, { view: 'places', place: entry.title, date: entry.date })
  assert.deepEqual(router.resolve(router.resolve(targets[1]).href).query, { date: entry.date, highlight: entry.title })
})

test('Travel to Memories links feed the existing place and date highlight consumers', () => {
  const router = siteRouter()
  const target = directLinks('TravelView.vue', 'travel-cross-link', { selectedPlace })[0]
  const query = router.resolve(router.resolve(target).href).query
  const state = linkageState('YearbookView.vue', query, 'isYearbookLinkageMatch')
  assert.equal(state.hasLinkageQuery.value, true)
  assert.equal(state.linkageSummary.value, `地点「${selectedPlace.city}」 · 日期「${selectedPlace.visited_on}」`)
  assert.equal(state.matches({ title: selectedPlace.city, date: '2026-01-01' }), true)
  assert.equal(state.matches({ title: '另一篇回忆', date: selectedPlace.visited_on }), true)
  assert.equal(state.matches({ title: '另一篇回忆', date: '2026-01-01' }), false)
  state.linkageDismissed.value = true
  assert.equal(state.matches(entry), false)
})

test('Memories to Trips links retain the places tab and existing place and date highlight consumers', () => {
  const router = siteRouter()
  const target = directLinks('YearbookView.vue', 'yb-cross-link', { entry })[0]
  const query = router.resolve(router.resolve(target).href).query
  assert.equal(query.view, 'places')
  const state = linkageState('TravelView.vue', query, 'isPlaceLinkageMatch')
  assert.equal(state.hasLinkageQuery.value, true)
  assert.equal(state.matches({ city: entry.title, visited_on: '2026-01-01' }), true)
  assert.equal(state.matches({ city: '另一座城市', visited_on: entry.date }), true)
  assert.equal(state.matches({ city: '另一座城市', visited_on: '2026-01-01' }), false)
  state.linkageDismissed.value = true
  assert.equal(state.matches(selectedPlace), false)
})
