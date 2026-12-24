import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, compileStyle, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as timelineData from '../src/lib/aboutTimeline.ts'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const source = read('src/views/AboutView.vue')
const { descriptor, errors } = parse(source)
const compiled = ts.transpileModule(
  compileScript(descriptor, { id: 'about-layout', inlineTemplate: true }).content
    .replaceAll('import.meta.env.VITE_API_BASE', JSON.stringify('https://api.example.test')),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText
const fixedNow = '2026-12-22T10:11:00.000Z'
const visitKey = 'tangwz:about-visits'
const sessionKey = 'tangwz:about-session-visits'
const firstVisit = '2026-11-01T01:02:00.000Z'
const configs = {
  tangwzConfig: { name: 'Tangwz Test', quote: 'Tangwz 的签名', avatar: 'config-tangwz.jpg' },
  lixqConfig: { name: 'Lixq Test', quote: 'Lixq 的签名', avatar: 'config-lixq.jpg' },
}

function storage(initial = {}, unavailable = false) {
  const values = new Map(Object.entries(initial))
  return {
    values,
    getItem(key) {
      if (unavailable) throw new Error('Storage unavailable')
      return values.get(key) ?? null
    },
    setItem(key, value) {
      if (unavailable) throw new Error('Storage unavailable')
      values.set(key, value)
    },
  }
}

class VisitDate extends Date {
  constructor(...args) {
    super(...(args.length ? args : [fixedNow]))
  }
}

class RenderNode {
  constructor(type, text = '') {
    this.type = type
    this.text = text
    this.children = []
    this.parent = null
    this.props = {}
  }
}

const remove = node => {
  if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
  node.parent = null
}
const renderer = vue.createRenderer({
  createElement: type => new RenderNode(type),
  createText: text => new RenderNode('#text', text),
  createComment: text => new RenderNode('#comment', text),
  setText: (node, text) => { node.text = text },
  setElementText: (node, text) => { node.children = []; node.text = text },
  parentNode: node => node.parent,
  nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
  insert(node, parent, anchor = null) {
    remove(node)
    node.parent = parent
    parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, node)
  },
  remove,
  patchProp: (node, key, previous, value) => { node.props[key] = value },
})

function mountAbout(context, options = {}) {
  const local = options.local ?? storage()
  const session = options.session ?? storage()
  const settings = vue.ref(options.settings ?? null)
  const couple = vue.ref(options.couple ?? null)
  const requests = []
  const asyncPanels = []
  const timeline = {
    setup: () => () => vue.h('section', { class: 'card glass liquid-glass', 'aria-label': '站点时间线' }, [vue.h('h2', '站点时间线')]),
  }
  const imports = {
    vue: { ...vue, defineAsyncComponent(loader) { asyncPanels.push(loader); return timeline } },
    '@/components/PageNav.vue': { default: {
      props: ['backTo', 'backLabel'],
      setup: props => () => vue.h('nav', [vue.h('a', { href: props.backTo }, props.backLabel)]),
    } },
    '@/components/PageFooter.vue': { default: { setup: () => () => vue.h('footer', '页脚') } },
    '@/config': { ...configs, ...options.configs },
    '@/composables/useSiteSettings': { useSiteSettings: () => settings },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => couple },
  }
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    Date: VisitDate,
    localStorage: local,
    sessionStorage: session,
    AbortSignal,
    fetch(url, request) {
      requests.push({ url, request })
      return Promise.resolve({ ok: false })
    },
    require(id) {
      assert.ok(Object.hasOwn(imports, id), `Unexpected About import: ${id}`)
      return imports[id]
    },
  })
  const app = renderer.createApp(module.exports.default)
  app.component('RouterLink', {
    props: ['to'],
    setup: (props, { slots }) => () => vue.h('a', { href: props.to }, slots.default?.()),
  })
  const root = new RenderNode('root')
  app.mount(root)
  context.after(() => app.unmount())
  const all = (type, node = root) => [...(node.type === type ? [node] : []), ...node.children.flatMap(child => all(type, child))]
  const text = node => String(node.text ?? '') + node.children.filter(child => child.type !== '#comment').map(text).join('')
  const hasClass = (node, name) => String(node.props.class ?? '').split(/\s+/).includes(name)
  const byClass = name => allElements(root).filter(node => hasClass(node, name))
  const visitValues = () => byClass('visit-val').map(text)
  return { root, all, text, hasClass, byClass, visitValues, settings, couple, requests, asyncPanels, local, session }
}

function allElements(node) {
  return [node, ...node.children.flatMap(allElements)]
}

async function settle() {
  await new Promise(resolve => setImmediate(resolve))
  await vue.nextTick()
}

const formatTime = iso => new Date(iso).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })

test('AboutView renders exactly four sections with profiles, architecture, and visits in the left column and timeline on the right', async context => {
  assert.deepEqual(errors, [])
  const page = mountAbout(context)
  await settle()
  assert.deepEqual(page.all('h2').map(page.text), ['我们', '技术架构与约定', '访客足迹', '站点时间线'])
  assert.equal(page.all('section').length, 4)
  const columns = page.byClass('about-columns')[0]
  const mainColumn = page.byClass('about-main-column')[0]
  const timelineColumn = page.byClass('about-timeline-column')[0]
  assert.ok(columns && mainColumn && timelineColumn)
  assert.deepEqual(columns.children.filter(node => !node.type.startsWith('#')), [mainColumn, timelineColumn])
  assert.deepEqual(page.all('h2', mainColumn).map(page.text), ['我们', '技术架构与约定', '访客足迹'])
  assert.equal(timelineColumn.type, 'section')
  assert.ok(page.all('section').every(node => ['card', 'glass', 'liquid-glass'].every(name => page.hasClass(node, name))))
  assert.equal(page.asyncPanels.length, 1)
  assert.deepEqual(page.all('h1').map(page.text), ['关于本站'])
  assert.match(page.text(page.root), /一个小小的、属于我们两个人的角落/)
  assert.ok(page.all('nav').some(node => page.all('a', node).some(link => link.props.href === '/' && page.text(link) === '返回主页')))
  assert.equal(page.all('footer').length, 1)
})

test('AboutView keeps both configured profile links and quotes with settings, couple, then configured avatar precedence', async context => {
  const page = mountAbout(context, {
    settings: { tangwz_avatar: 'settings-tangwz.jpg', lixq_avatar: 'settings-lixq.jpg' },
    couple: { avatar1: 'couple-tangwz.jpg', avatar2: 'couple-lixq.jpg' },
  })
  const cards = page.byClass('us-card')
  assert.equal(cards.length, 2)
  assert.deepEqual(cards.map(card => card.props.href), ['/tangwz', '/lixq'])
  assert.deepEqual(page.byClass('us-name').map(page.text), [configs.tangwzConfig.name, configs.lixqConfig.name])
  assert.deepEqual(page.byClass('us-quote').map(page.text), [configs.tangwzConfig.quote, configs.lixqConfig.quote])
  assert.deepEqual(page.all('img').map(image => image.props.src), ['settings-tangwz.jpg', 'settings-lixq.jpg'])
  assert.ok(page.all('img').every(image => image.props.alt === ''))
  page.settings.value = { tangwz_avatar: '', lixq_avatar: '' }
  await vue.nextTick()
  assert.deepEqual(page.all('img').map(image => image.props.src), ['couple-tangwz.jpg', 'couple-lixq.jpg'])
  page.couple.value = null
  await vue.nextTick()
  assert.deepEqual(page.all('img').map(image => image.props.src), ['config-tangwz.jpg', 'config-lixq.jpg'])
})

test('AboutView falls back to profile initials when no configured or shared avatar exists', context => {
  const page = mountAbout(context, { configs: {
    tangwzConfig: { ...configs.tangwzConfig, avatar: '' },
    lixqConfig: { ...configs.lixqConfig, avatar: '' },
  } })
  assert.equal(page.all('img').length, 0)
  assert.deepEqual(page.byClass('us-avatar').map(page.text), ['T', 'L'])
  assert.equal(page.byClass('us-card').length, 2)
})

test('AboutView keeps visit statistics local without calling an unimplemented stats endpoint', async context => {
  const local = storage({ [visitKey]: JSON.stringify({ totalVisits: 5, firstVisit, lastVisit: firstVisit }) })
  const session = storage({ [sessionKey]: '2' })
  const page = mountAbout(context, { local, session })
  await settle()
  assert.deepEqual(page.visitValues(), ['6 次', '3 次', formatTime(firstVisit), formatTime(fixedNow)])
  assert.deepEqual(JSON.parse(local.values.get(visitKey)), { totalVisits: 6, firstVisit, lastVisit: fixedNow })
  assert.equal(session.values.get(sessionKey), '3')
  assert.deepEqual(page.byClass('status-pill').map(page.text), ['本地记录'])
  assert.deepEqual(page.requests, [])
})

test('unavailable session storage does not erase a valid local visit history from the page', async context => {
  const local = storage({ [visitKey]: JSON.stringify({ totalVisits: 5, firstVisit }) })
  const page = mountAbout(context, { local, session: storage({}, true) })
  await settle()
  assert.deepEqual(page.visitValues(), ['6 次', '1 次', formatTime(firstVisit), formatTime(fixedNow)])
  assert.equal(JSON.parse(local.values.get(visitKey)).totalVisits, 6)
})

test('invalid local counters cannot produce concatenated, fractional or negative visit counts', async context => {
  const local = storage({ [visitKey]: JSON.stringify({ totalVisits: '5', firstVisit }) })
  const page = mountAbout(context, { local, session: storage({ [sessionKey]: '-7' }) })
  await settle()
  assert.deepEqual(page.visitValues().slice(0, 2), ['1 次', '1 次'])
  const next = mountAbout(context, { local: storage({ [visitKey]: '{' }), session: storage({ [sessionKey]: '4' }) })
  await settle()
  assert.deepEqual(next.visitValues().slice(0, 2), ['1 次', '5 次'])
})

test('AboutView still renders visitor footprints with corrupt or unavailable local storage', async context => {
  for (const local of [storage({ [visitKey]: '{' }), storage({}, true)]) {
    const page = mountAbout(context, { local })
    await settle()
    assert.deepEqual(page.visitValues(), ['1 次', '1 次', formatTime(fixedNow), formatTime(fixedNow)])
    assert.deepEqual(page.byClass('status-pill').map(page.text), ['本地记录'])
    assert.equal(page.all('section').length, 4)
  }
})

const style = compileStyle({ source: descriptor.styles.map(block => block.content).join('\n'), filename: 'AboutView.vue', id: 'about-layout' })

function declarations(selector, media = null) {
  const values = {}
  let matches = 0
  style.rawResult.root.walkRules(rule => {
    if (!rule.selector.split(',').map(value => value.trim()).includes(selector)) return
    const parent = rule.parent
    if (media ? parent.type !== 'atrule' || parent.name !== 'media' || !media.test(parent.params) : parent.type !== 'root') return
    matches++
    rule.walkDecls(declaration => { values[declaration.prop] = declaration.value })
  })
  assert.ok(matches > 0, `Missing ${selector} in ${media ?? 'base styles'}`)
  return values
}

test('AboutView scoped CSS keeps two desktop columns and a single column for the page, profiles, and visits on mobile', () => {
  assert.deepEqual(style.errors, [])
  assert.ok(descriptor.styles.every(block => block.scoped))
  assert.equal(declarations('.about-columns').display, 'grid')
  const track = String.raw`minmax\(0,\s*(?:\d+(?:\.\d+)?|\.\d+)fr\)`
  assert.match(declarations('.about-columns')['grid-template-columns'], new RegExp(String.raw`^(?:repeat\(2,\s*${track}\)|${track}\s+${track})$`))
  const mobile = /max-width:\s*840px/
  for (const selector of ['.about-columns', '.us-grid', '.visit-grid']) {
    assert.match(declarations(selector, mobile)['grid-template-columns'], /^(?:1fr|minmax\(0,\s*1fr\))$/)
  }
})

test('AboutView preserves transparent liquid glass, profile focus rings, touch targets, and reduced-motion overrides', () => {
  const glass = declarations('.liquid-glass')
  assert.equal(glass.background, 'transparent')
  assert.match(glass['backdrop-filter'], /blur\(/)
  assert.match(glass['-webkit-backdrop-filter'], /blur\(/)
  assert.equal(declarations('.us-card')['min-height'], '44px')
  assert.match(declarations('.us-card:focus-visible').outline, /2px solid var\(--accent\)/)
  assert.equal(declarations('.us-card:focus-visible')['outline-offset'], '2px')
  for (const selector of ['.us-card', '.us-card:hover', '.us-card:focus-visible']) {
    const reduced = declarations(selector, /prefers-reduced-motion:\s*reduce/)
    assert.equal(reduced.transform, 'none')
    assert.equal(reduced.transition, 'none')
  }
})

test('AboutView loads only the retained timeline and removes retired sections, state, styles, and dedicated modules', () => {
  assert.match(source, /defineAsyncComponent\(\s*\(\)\s*=>\s*import\(['"]@\/components\/about\/AboutTimelineSection\.vue['"]\)\s*\)/)
  assert.doesNotMatch(source, /快捷入口|站内漫游|零追踪|自建边缘小站|技能图谱|设计原则|能力档案与联系|个人档案与联系|留言精选墙|近期更新联动/)
  assert.doesNotMatch(source, /\b(?:quickEntries|recentUpdates|skillHighlights|contactCards|copiedContactKey|contactFeedback|copyContact|exportPrintableResume|principles|directory|runningDays|blogConfig|AboutSkillGraph|AboutGuestbookHighlights|asyncPanels)\b/)
  assert.doesNotMatch(source, /quick-entry-|recent-update-|principle-|\.dir-|resume-|skill-bar-|contact-|@media print/)
  for (const path of [
    'src/components/about/AboutSkillGraph.vue',
    'src/components/about/AboutGuestbookHighlights.vue',
    'src/components/about/asyncPanels.ts',
    'src/lib/aboutSkillGraph.ts',
    'src/lib/aboutGuestbookHighlights.ts',
  ]) assert.equal(existsSync(new URL(`../${path}`, import.meta.url)), false, `${path} is retired with its deleted About section`)
})

test('the actual retained timeline component keeps one labelled liquid-glass section root', () => {
  const timeline = parse(read('src/components/about/AboutTimelineSection.vue'))
  assert.deepEqual(timeline.errors, [])
  const roots = timeline.descriptor.template.ast.children.filter(node => node.type === 1)
  assert.equal(roots.length, 1)
  assert.equal(roots[0].tag, 'section')
  const attributes = Object.fromEntries(roots[0].props.filter(prop => prop.type === 6).map(prop => [prop.name, prop.value?.content]))
  assert.equal(attributes['aria-label'], '站点时间线')
  assert.ok(['card', 'glass', 'liquid-glass'].every(name => attributes.class.split(/\s+/).includes(name)))
  assert.match(timeline.descriptor.template.content, /<h2 class="card-title">站点时间线<\/h2>/)
})

test('timeline controls do not suppress the shared keyboard focus ring', () => {
  const timeline = parse(read('src/components/about/AboutTimelineSection.vue')).descriptor
  const css = compileStyle({ source: timeline.styles[0].content, id: 'timeline', filename: 'AboutTimelineSection.vue' })
  assert.match(read('src/style.css'), /^:focus-visible\s*\{[^}]*outline:\s*2px solid/m)
  css.rawResult.root.walkDecls('outline', declaration => {
    assert.doesNotMatch(declaration.value, /^(none|0)\b/, declaration.parent.selector)
  })
})

test('phase cards select the corresponding milestone by Enter and Space as well as click', async context => {
  const timeline = parse(read('src/components/about/AboutTimelineSection.vue')).descriptor
  const script = ts.transpileModule(compileScript(timeline, { id: 'timeline', inlineTemplate: true }).content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const module = { exports: {} }
  const imports = { vue: { ...vue, vModelText: {}, vModelSelect: {} }, '@/lib/aboutTimeline': timelineData }
  vm.runInNewContext(script, { module, exports: module.exports, require: name => imports[name] })
  const app = renderer.createApp(module.exports.default)
  app.directive('reveal', {})
  app.component('RouterLink', { setup: (_, { slots }) => () => vue.h('a', slots.default?.()) })
  const root = new RenderNode('root')
  app.mount(root)
  context.after(() => app.unmount())
  allElements(root).find(node => node.text === '阶段矩阵').props.onClick()
  await vue.nextTick()
  const cards = () => allElements(root).filter(node => node.props.class?.split(' ').includes('phase-card'))
  assert.ok(cards().length >= 2)
  for (const [index, key] of [[1, 'Enter'], [0, ' '], [1, null]]) {
    const { props } = cards()[index]
    assert.equal(props.role, 'button')
    assert.equal(props.tabindex, '0')
    assert.equal(props['aria-pressed'], false)
    if (key) {
      let prevented = false
      for (const handler of [props.onKeydown].flat()) handler({ key, preventDefault() { prevented = true } })
      assert.ok(prevented)
    } else props.onClick()
    await vue.nextTick()
    assert.equal(cards()[index].props['aria-pressed'], true)
    assert.equal(cards().filter(card => card.props['aria-pressed']).length, 1)
  }
})
