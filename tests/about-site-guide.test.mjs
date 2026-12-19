import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as guide from '../src/lib/aboutSiteGuide.ts'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const componentSource = read('src/components/about/AboutSiteGuide.vue')
const panelSource = read('src/composables/useAboutSiteGuidePanel.ts')
const viewSource = read('src/views/AboutView.vue')
const componentDescriptor = parse(componentSource).descriptor
const compile = source => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const componentCode = compile(compileScript(componentDescriptor, { id: 'about-guide', inlineTemplate: true }).content)
const panelCode = compile(panelSource)
const turn = () => new Promise(resolve => setImmediate(resolve))
const ids = options => guide.filterAboutSiteGuide(options).map(item => item.id)
const click = changes => ({ button: 0, defaultPrevented: false, preventDefault() { this.defaultPrevented = true }, ...changes })

function deferred() {
  let resolve, reject
  const promise = new Promise((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}

function panelFixture(t, load, hidden = false) {
  const mounted = []
  const unmounted = []
  const listeners = new Map()
  const document = {
    hidden, activeElement: null,
    addEventListener(name, callback) { listeners.set(name, callback) },
    removeEventListener(name, callback) { if (listeners.get(name) === callback) listeners.delete(name) },
  }
  const module = { exports: {} }
  vm.runInNewContext(panelCode, {
    module, exports: module.exports, document,
    require(id) {
      assert.equal(id, 'vue')
      return { ...vue, onMounted: callback => mounted.push(callback), onBeforeUnmount: callback => unmounted.push(callback) }
    },
  })
  const state = module.exports.useAboutSiteGuidePanel(load)
  const events = []
  const trigger = { isConnected: true, focus(options) { events.push(['trigger', options]); document.activeElement = this } }
  const child = {}
  const region = {
    contains: node => node === child || node === region,
    focus(options) { events.push(['region', options]); document.activeElement = this },
  }
  state.trigger.value = trigger
  state.region.value = region
  mounted.forEach(callback => callback())
  let disposed = false
  function unmount() {
    if (disposed) return
    disposed = true
    unmounted.forEach(callback => callback())
  }
  t.after(unmount)
  return { state, document, events, trigger, child, listeners, unmount }
}

function mountGuide(t, instances = 1) {
  const module = { exports: {} }
  const emitted = []
  vm.runInNewContext(componentCode, {
    module, exports: module.exports, queueMicrotask,
    require(id) {
      if (id === 'vue') return { ...vue, vModelText: {}, vModelSelect: {} }
      if (id === '@/lib/aboutSiteGuide') return guide
      assert.fail(`Unexpected guide import ${id}`)
    },
  })
  class Node {
    constructor(type) { this.type = type; this.children = []; this.parent = null; this.props = {}; this.value = ''; this.focused = 0 }
    focus() { this.focused++ }
  }
  const remove = node => {
    if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
    node.parent = null
  }
  const renderer = vue.createRenderer({
    createElement: type => new Node(type),
    createText: text => Object.assign(new Node('#text'), { text }),
    createComment: text => Object.assign(new Node('#comment'), { text }),
    setText(node, text) { node.text = text },
    setElementText(node, text) { node.children = []; node.text = text },
    parentNode: node => node.parent,
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    insert(node, parent, anchor = null) {
      remove(node)
      node.parent = parent
      parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, node)
    },
    remove,
    patchProp(node, key, _old, value) {
      if (key === 'value') node.value = value
      if (value === undefined || value === null) delete node.props[key]
      else node.props[key] = value
    },
  })
  const app = renderer.createApp({ render: () => Array.from({ length: instances }, () => vue.h(module.exports.default, { onNavigate: () => emitted.push('navigate') })) })
  app.component('RouterLink', {
    props: ['to'],
    setup(props, { slots }) { return () => vue.h('a', { to: props.to }, slots.default?.()) },
  })
  const root = new Node('root')
  app.mount(root)
  t.after(() => app.unmount())
  const all = (type, node = root) => [...(node.type === type ? [node] : []), ...node.children.flatMap(child => all(type, child))]
  const text = node => String(node.text ?? '') + node.children.filter(child => child.type !== '#comment').map(text).join('')
  const status = () => all('p').find(node => node.props.role === 'status')
  const change = async (node, value) => { node.props['onUpdate:modelValue'](value); await vue.nextTick() }
  return { all, text, status, change, emitted }
}

test('fixed guide contains registered visitor destinations only, in stable unique order', () => {
  const entries = guide.ABOUT_SITE_GUIDE_ENTRIES
  assert.deepEqual(entries.map(entry => entry.route), ['/', '/tangwz', '/lixq', '/blog', '/guestbook', '/about', '/nest', '/love', '/trips', '/memories', '/todos'])
  assert.equal(new Set(entries.map(entry => entry.id)).size, entries.length)
  const router = read('src/router/index.ts')
  for (const entry of entries) {
    assert.ok(router.includes(`path: '${entry.route}'`), entry.route)
    assert.doesNotMatch(entry.route, /admin|api|^https?:|^\/\//)
  }
  assert.deepEqual(ids(), entries.map(entry => entry.id))
})

test('access categories describe protected data without pretending the route itself is private', () => {
  assert.deepEqual(ids({ access: 'passphrase' }), ['trips', 'memories', 'todos'])
  assert.deepEqual(ids({ access: 'mixed' }), ['nest', 'love'])
  assert.deepEqual(ids({ access: 'open' }), ['portal', 'tangwz', 'lixq', 'blog', 'guestbook', 'about'])
  const byId = Object.fromEntries(guide.ABOUT_SITE_GUIDE_ENTRIES.map(entry => [entry.id, entry]))
  assert.match(byId.blog.accessNote, /已发布文章.*草稿不属于公开/)
  assert.match(byId.guestbook.accessNote, /留言对访客公开/)
  assert.match(byId.nest.accessNote, /内置故事公开.*私密手账.*情侣口令/)
  assert.match(byId.love.summary, /公开动态.*纪念日.*心愿/)
  assert.match(byId.memories.accessNote, /工作台需情侣口令.*公开动态也可/)
  for (const entry of guide.ABOUT_SITE_GUIDE_ENTRIES) assert.ok(guide.describeAboutSiteGuideAccess(entry.access))
})

test('normalization is NFKC, case-insensitive, whitespace-safe, and bounded by Unicode code points', () => {
  assert.equal(guide.normalizeAboutSiteGuideQuery('  ＢＬＯＧ　 随笔\t\n'), 'blog 随笔')
  assert.equal(guide.normalizeAboutSiteGuideQuery('猫‮⁦؜‎\u0000咪'), '猫 咪')
  assert.equal(guide.normalizeAboutSiteGuideQuery('😀'.repeat(90)), '😀'.repeat(80))
  for (const value of [null, undefined, {}, 5, false]) assert.equal(guide.normalizeAboutSiteGuideQuery(value), '')
})

test('search matches every term across titles, access notes, routes, and trailing tags', () => {
  assert.deepEqual(ids({ query: 'ＢＬＯＧ 技术' }), ['blog'])
  assert.deepEqual(ids({ query: '/memories 照片' }), ['memories'])
  assert.deepEqual(ids({ query: '口令 内置故事' }), ['nest'])
  assert.deepEqual(ids({ query: '门户' }), ['portal'])
  assert.deepEqual(ids({ query: '不存在的入口' }), [])
  assert.deepEqual(ids({ query: '旅行', intent: 'browse' }), [])
  assert.deepEqual(ids({ query: '旅行', intent: 'together', access: 'passphrase' }), ['trips'])
})

test('invalid filter values fail closed and filtered arrays cannot reorder the fixed catalog', () => {
  for (const intent of ['administrator', '', {}, 4]) assert.deepEqual(ids({ intent }), [])
  for (const access of ['public', '', {}, false]) assert.deepEqual(ids({ access }), [])
  const entries = guide.filterAboutSiteGuide()
  entries.reverse().pop()
  assert.equal(ids()[0], 'portal')
  assert.equal(ids().length, 11)
})

test('guide is idle until explicitly opened and loaded code is reused after closing', async t => {
  let calls = 0
  const loaded = { name: 'Guide' }
  const { state } = panelFixture(t, async () => { calls++; return loaded })
  assert.equal(calls, 0)
  assert.equal(state.stage.value, 'idle')
  await state.retry()
  assert.equal(calls, 0)
  state.setOpen(true)
  state.setOpen(true)
  await turn()
  assert.equal(calls, 1)
  assert.equal(state.stage.value, 'ready')
  assert.equal(state.component.value, loaded)
  state.setOpen(false)
  state.setOpen(true)
  await turn()
  assert.equal(calls, 1)
  assert.equal(state.stage.value, 'ready')
})

test('failed import has explicit retry, retains stable region focus, and ignores duplicate retries', async t => {
  let calls = 0
  const request = deferred()
  const h = panelFixture(t, () => {
    calls++
    if (calls === 1) throw new Error('chunk failed')
    return request.promise
  })
  h.state.setOpen(true)
  await turn()
  assert.equal(h.state.stage.value, 'error')
  assert.equal(calls, 1)
  h.document.activeElement = h.child
  const retry = h.state.retry()
  await h.state.retry()
  assert.equal(calls, 2)
  assert.equal(h.events[0][0], 'region')
  assert.equal(h.events[0][1].preventScroll, true)
  request.resolve({ name: 'RecoveredGuide' })
  await retry
  assert.equal(h.state.stage.value, 'ready')
})

test('closing and reopening invalidate both late success and late rejection', async t => {
  const first = deferred()
  const second = deferred()
  let calls = 0
  const h = panelFixture(t, () => (++calls === 1 ? first.promise : second.promise))
  h.state.setOpen(true)
  h.state.setOpen(false)
  assert.equal(h.state.stage.value, 'idle')
  h.state.setOpen(true)
  first.resolve({ name: 'StaleGuide' })
  await turn()
  assert.equal(h.state.component.value, undefined)
  assert.equal(h.state.stage.value, 'loading')
  h.state.setOpen(false)
  second.reject(new Error('late chunk error'))
  await turn()
  assert.equal(h.state.stage.value, 'idle')
})

test('Escape closes the panel and restores the disclosure focus, but composing and handled keys stay native', async t => {
  const h = panelFixture(t, async () => ({ name: 'Guide' }))
  h.state.setOpen(true)
  await turn()
  let prevented = 0
  const event = { key: 'Escape', preventDefault() { prevented++ }, stopPropagation() {} }
  for (const patch of [{ isComposing: true }, { keyCode: 229 }, { defaultPrevented: true }, { key: 'Enter' }]) {
    h.state.onKeydown({ ...event, ...patch })
    assert.equal(h.state.open.value, true)
  }
  h.state.onKeydown(event)
  assert.equal(h.state.open.value, false)
  assert.equal(prevented, 1)
  assert.equal(h.events[0][0], 'trigger')
})

test('hiding suppresses pending mount, restoring visibility does not reopen, and unmount removes listeners', async t => {
  const request = deferred()
  const h = panelFixture(t, () => request.promise)
  h.state.setOpen(true)
  h.document.hidden = true
  h.listeners.get('visibilitychange')()
  request.resolve({ name: 'StaleGuide' })
  await turn()
  assert.equal(h.state.open.value, false)
  assert.equal(h.state.component.value, undefined)
  h.state.setOpen(true)
  assert.equal(h.state.open.value, false)
  h.document.hidden = false
  h.listeners.get('visibilitychange')()
  assert.equal(h.state.open.value, false)
  h.unmount()
  assert.equal(h.listeners.size, 0)
  h.state.setOpen(true)
  await h.state.retry()
  assert.equal(h.state.stage.value, 'idle')
})

test('unmount during a fresh import cannot retain component or error state', async t => {
  for (const rejected of [true, false]) {
    const request = deferred()
    const h = panelFixture(t, () => request.promise)
    h.state.setOpen(true)
    h.unmount()
    if (rejected) request.reject(new Error('after unmount'))
    else request.resolve({ name: 'StaleGuide' })
    await turn()
    assert.equal(h.state.component.value, undefined)
    assert.equal(h.state.stage.value, 'idle')
    assert.equal(h.state.open.value, false)
  }
})

test('mounted guide renders one accessible link per destination and truthful per-link access descriptions', t => {
  const h = mountGuide(t)
  assert.equal(h.all('a').length, 11)
  assert.match(h.text(h.status()), /共 11 个站点入口/)
  assert.equal(h.all('ul')[0].props.role, 'list')
  assert.ok(h.all('div').some(node => node.props.class === 'form-row'), 'filter controls reuse the shared form row')
  for (const link of h.all('a')) {
    const description = h.all('p').find(node => node.props.id === link.props['aria-describedby'])
    assert.ok(description, `description for ${link.props.to}`)
    assert.ok(h.text(description))
  }
  assert.doesNotMatch(h.text(h.all('section')[0]), /管理入口|管理员|删除留言|令牌/)
})

test('mounted controls filter, announce accurate counts and recover from no matches without losing focus', async t => {
  const h = mountGuide(t)
  const search = h.all('input')[0]
  await h.change(search, ' ＢＬＯＧ 技术 ')
  assert.deepEqual(h.all('a').map(node => node.props.to), ['/blog'])
  assert.match(h.text(h.status()), /找到 1 个站点入口/)
  await h.change(h.all('select')[1], 'passphrase')
  assert.equal(h.all('a').length, 0)
  assert.match(h.text(h.status()), /找到 0 个站点入口/)
  assert.ok(h.all('button').some(node => /显示全部/.test(h.text(node))))
  h.all('button').find(node => /显示全部/.test(h.text(node))).props.onClick()
  await vue.nextTick()
  assert.equal(h.all('a').length, 11)
  assert.equal(search.focused, 1)
  assert.match(h.text(h.status()), /共 11/)
  assert.equal(h.all('button')[0].props.disabled, true)
})

test('purpose and access native selects intersect, and search retains composition without rewriting input', async t => {
  const h = mountGuide(t)
  await h.change(h.all('select')[0], 'together')
  await h.change(h.all('select')[1], 'mixed')
  assert.deepEqual(h.all('a').map(node => node.props.to), ['/love'])
  assert.equal(h.all('input')[0].props.onInput, undefined, 'normalization stays in computed search rather than mutating IME input')
  assert.equal(h.all('input')[0].props.maxlength, '80')
})

test('two mounted guide instances have unique labels, heading and result description targets', t => {
  const h = mountGuide(t, 2)
  const nodes = ['section', 'h3', 'input', 'select', 'p'].flatMap(type => h.all(type))
  const targetIds = nodes.map(node => node.props.id).filter(Boolean)
  assert.equal(new Set(targetIds).size, targetIds.length)
  for (const label of h.all('label')) assert.ok(targetIds.includes(label.props.for))
  for (const link of h.all('a')) assert.ok(targetIds.includes(link.props['aria-describedby']))
})

test('modified or already handled navigation does not close the current guide', async t => {
  const h = mountGuide(t)
  const link = h.all('a')[0]
  const modified = click({ ctrlKey: true })
  link.props.onClickCapture(modified)
  modified.defaultPrevented = true
  link.props.onClickCapture(click({ metaKey: true }))
  link.props.onClickCapture(click({ shiftKey: true }))
  link.props.onClickCapture(click({ altKey: true }))
  link.props.onClickCapture(click({ button: 1 }))
  link.props.onClickCapture(click({ defaultPrevented: true }))
  assert.equal(h.emitted.length, 0)
  link.props.onClickCapture(click())
  await turn()
  assert.deepEqual(h.emitted, ['navigate'])
})

test('About disclosure alone imports the guide and unmounts content on close without changing Hub or routes', () => {
  assert.match(viewSource, /useAboutSiteGuidePanel\(\(\) => import\('@\/components\/about\/AboutSiteGuide\.vue'\)/)
  assert.doesNotMatch(viewSource, /import .+ from ['"].*aboutSiteGuide|<AboutSiteGuide\b/)
  assert.match(viewSource, /<details[^>]*:open="aboutGuidePanel\.open\.value"[^>]*@toggle="setAboutGuideOpen"/)
  assert.match(viewSource, /v-if="aboutGuidePanel\.open\.value"[^>]*ref="guideRegion"/)
  assert.match(viewSource, /@navigate="closeAboutGuide"/)
  assert.match(viewSource, /@keydown="aboutGuidePanel\.onKeydown"/)
  assert.match(viewSource, /ref="guideTrigger"/)
  for (const source of [componentSource, panelSource, read('src/lib/aboutSiteGuide.ts')]) {
    assert.doesNotMatch(source, /fetch\s*\(|localStorage|sessionStorage|setInterval|setTimeout|\/admin|\/api\//)
  }
})

test('guide focus, touch targets, forced colors, and static reduced-motion behavior remain available', () => {
  const css = componentDescriptor.styles.map(style => style.content).join('\n')
  assert.match(css, /\.guide-result-title\s*\{[^}]*min-height: 44px/)
  assert.match(css, /:focus-visible[^}]*outline: 2px/)
  assert.match(css, /forced-colors: active[^]*outline-color: Highlight/)
  assert.match(css, /max-width: 420px/)
  assert.doesNotMatch(css, /animation:|scroll-behavior:\s*smooth|transform:/)
  assert.match(viewSource, /prefers-reduced-motion:reduce[^]*\.site-guide-chevron\{transition:none\}/)
})
