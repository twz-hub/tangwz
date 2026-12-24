import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as preferences from '../src/lib/blog-reading-preferences.ts'
import * as viewport from '../src/lib/blog-reading-viewport.ts'
import { bodyReadingRatio, bodyReadingTop, READING_MEMORY_KEY } from '../src/lib/blog-reading-memory.ts'

const source = readFileSync(new URL('../src/components/BlogReadingSettings.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor
const compiled = ts.transpileModule(compileScript(descriptor, { id: 'block68-reading-settings', inlineTemplate: true }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const defaults = { fontSize: 'standard', lineHeight: 'comfortable', theme: 'original' }
function storage(initial = {}) {
  const data = new Map(Object.entries(initial))
  return { data, getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }
}
class Style {
  values = new Map()
  getPropertyValue(key) { return this.values.get(key)?.value ?? '' }
  getPropertyPriority(key) { return this.values.get(key)?.priority ?? '' }
  setProperty(key, value, priority = '') { this.values.set(key, { value, priority }) }
  removeProperty(key) { this.values.delete(key) }
}
function harness(t, options = {}) {
  const saved = options.storage ?? storage()
  const store = options.store ?? preferences.createBlogReadingPreferencesStore(() => saved)
  const style = new Style()
  const events = [], scrolls = []
  const window = { innerHeight: 800, scrollY: options.scrollY ?? 1200, scrollTo(value) { scrolls.push(value); this.scrollY = value.top } }
  const article = { style, contains: node => node === body }
  const body = { isConnected: true, closest: () => article, getBoundingClientRect() {
    const factor = style.getPropertyValue('--blog-reading-size') === '1.5rem' ? 1.8 : style.getPropertyValue('--blog-reading-size') === '1.25rem' ? 1.4 : 1
    const height = 4000 * factor * (Number(style.getPropertyValue('--blog-reading-leading')) || 1.85) / 1.85
    const top = 400 - window.scrollY
    return { top, bottom: top + height, height }
  } }
  const page = { matches: selector => selector === '.post-page', contains: node => node === article || node === body, closest: () => null }
  const props = vue.shallowReactive({ root: page, body, articleKey: 'hello', positionLocked: false, ...options.props })
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, window,
    require(id) {
      if (id === 'vue') return vue
      if (id === '@/lib/blog-reading-viewport') return viewport
      assert.equal(id, '@/lib/blog-reading-preferences')
      return { ...preferences, blogReadingPreferencesStore: store }
    },
  })
  class Node {
    constructor(type) { this.type = type; this.children = []; this.parent = null; this.props = {}; this.isConnected = true; this.ownerDocument = { querySelector: () => null } }
    focus(options) { this.focused = options }
  }
  const remove = node => { if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = null; node.isConnected = false }
  const renderer = vue.createRenderer({
    createElement: type => new Node(type), createText: text => Object.assign(new Node('#text'), { text }), createComment: text => Object.assign(new Node('#comment'), { text }),
    setText: (node, text) => { node.text = text }, setElementText: (node, text) => { node.children = []; node.text = text },
    parentNode: node => node.parent, nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    insert(node, parent, anchor = null) { remove(node); node.isConnected = true; node.parent = parent; parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, node) },
    remove, patchProp(node, key, _old, value) { node.props[key] = value },
  })
  const root = new Node('root')
  const app = renderer.createApp({ render: () => Array.from({ length: options.instances ?? 1 }, (_, key) => vue.h(module.exports.default, {
    ...props, key,
    'onLayout-start': (...args) => events.push({ type: 'start', owner: args[0], ratio: bodyReadingRatio(body, window.innerHeight) }),
    'onLayout-end': (...args) => events.push({ type: 'end', owner: args[0], ...args[1], ratio: bodyReadingRatio(body, window.innerHeight) }),
  })) })
  app.mount(root)
  let unmounted = false
  const unmount = () => { if (!unmounted) { unmounted = true; app.unmount() } }
  t.after(unmount)
  const all = (type, node = root) => [...(node.type === type ? [node] : []), ...node.children.flatMap(child => all(type, child))]
  const text = node => String(node.text ?? '') + node.children.filter(child => child.type !== '#comment').map(text).join('')
  const toggle = async () => { all('button')[0].props.onClick(); await vue.nextTick() }
  const choose = async (key, value) => { all('button').find(node => node.props['data-blog-reading-setting'] === `${key}:${value}`).props.onClick(); await vue.nextTick() }
  return { props, root, all, text, toggle, choose, window, style, body, article, events, scrolls, saved, store, unmount }
}

test('preferences accept only bounded preset values and discard corrupt or oversized stored data', () => {
  for (const raw of [null, '', '{', '[]', 'null', '1', 'x'.repeat(1025)]) assert.deepEqual(preferences.parseBlogReadingPreferences(raw), defaults)
  assert.deepEqual(preferences.parseBlogReadingPreferences(JSON.stringify({ fontSize: 'large', lineHeight: 'relaxed', theme: 'warm', html: '<script>' })), { fontSize: 'large', lineHeight: 'relaxed', theme: 'warm' })
  for (const invalid of ['__proto__', 'constructor', 'url(https://evil)', '999px', null, 42]) {
    assert.deepEqual(preferences.parseBlogReadingPreferences(JSON.stringify({ fontSize: invalid, lineHeight: invalid, theme: invalid })), defaults)
  }
})

test('existing reading preference persistence stays allowlisted and independent', () => {
  const saved = storage()
  const store = preferences.createBlogReadingPreferencesStore(() => saved)
  assert.deepEqual(store.read().preferences, preferences.parseBlogReadingPreferences(null))
  const result = store.write({ fontSize: 'large', lineHeight: 'relaxed', theme: 'warm' })
  assert.equal(result.sessionOnly, false)
  assert.deepEqual(JSON.parse(saved.getItem(preferences.BLOG_READING_PREFERENCES_KEY)), { fontSize: 'large', lineHeight: 'relaxed', theme: 'warm' })
  assert.deepEqual([...saved.data.keys()], [preferences.BLOG_READING_PREFERENCES_KEY])
  assert.equal(READING_MEMORY_KEY, 'tangwz:blog-reading-progress')
})

test('stored preferences hydrate synchronously on the real article, without scrolling or recording progress', t => {
  const saved = storage({ [preferences.BLOG_READING_PREFERENCES_KEY]: JSON.stringify({ fontSize: 'larger', lineHeight: 'relaxed', theme: 'warm' }) })
  const h = harness(t, { storage: saved })
  assert.equal(h.style.getPropertyValue('--blog-reading-size'), '1.5rem')
  assert.equal(h.style.getPropertyValue('--blog-reading-leading'), '2.15')
  assert.equal(h.style.getPropertyValue('background-color'), '#29231e')
  assert.deepEqual(h.events, [])
  assert.deepEqual(h.scrolls, [], 'refresh positioning remains with the parent/router/bookmark system')
  assert.equal(h.all('section').length, 0, 'preference hydration does not require opening the panel')
})

test('accessible native buttons have labelled groups, unique descriptions, pressed states and close action', async t => {
  const h = harness(t)
  const pair = harness(t, { instances: 2 })
  pair.all('button').forEach(node => node.props.onClick())
  await vue.nextTick()
  assert.notEqual(pair.all('section')[0].props.id, pair.all('section')[1].props.id)
  await h.toggle()
  const section = h.all('section')[0]
  assert.equal(h.all('button')[0].props['aria-expanded'], true)
  assert.equal(h.all('button')[0].props['aria-controls'], section.props.id)
  assert.equal(section.props['aria-label'], '文章阅读设置')
  assert.ok(h.all('p').some(node => node.props.id === section.props['aria-describedby']))
  assert.deepEqual(h.all('legend').map(h.text), ['正文字号', '正文行距', '文章配色'])
  assert.equal(h.all('button').filter(node => node.props['aria-pressed'] === true).length, 3)
  assert.ok(h.all('button').every(node => node.props.type === 'button'))
  await h.choose('fontSize', 'large')
  assert.equal(h.all('button').find(node => node.props['data-blog-reading-setting'] === 'fontSize:large').props['aria-pressed'], true)
  h.all('button').find(node => h.text(node) === '完成').props.onClick()
  await vue.nextTick()
  assert.equal(h.all('section').length, 0)
  assert.equal(h.all('button')[0].props['aria-expanded'], false)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(h.all('button')[0].focused.preventScroll, true)
})

test('font and line-height reflows preserve the existing body ratio and bracket parent progress tracking', async t => {
  const h = harness(t)
  const before = bodyReadingRatio(h.body, h.window.innerHeight)
  await h.toggle()
  await h.choose('fontSize', 'larger')
  await h.choose('lineHeight', 'relaxed')
  assert.equal(h.scrolls.length, 2)
  assert.ok(h.scrolls.every(scroll => scroll.behavior === 'instant'))
  assert.ok(Math.abs(bodyReadingRatio(h.body, h.window.innerHeight) - before) < 1e-12)
  assert.deepEqual(h.events.map(event => event.type), ['start', 'end', 'start', 'end'])
  assert.ok(h.events.filter(event => event.type === 'end').every(event => event.preserved && Math.abs(event.ratio - before) < 1e-12))
  assert.equal(h.saved.data.size, 1, 'settings never create a second progress/bookmark storage format')
})

test('changing settings above or below the body never pulls a reader away from title or article navigation', async t => {
  for (const scrollY of [0, 5000]) {
    const h = harness(t, { scrollY })
    await h.toggle(); await h.choose('fontSize', 'larger')
    assert.deepEqual(h.scrolls, [])
    assert.equal(h.events[1].preserved, false)
  }
})

test('refresh uses the same persisted preferences before the original progress ratio is restored', async t => {
  const h = harness(t)
  const ratio = bodyReadingRatio(h.body, h.window.innerHeight)
  await h.toggle(); await h.choose('fontSize', 'large'); await h.choose('lineHeight', 'relaxed'); await h.choose('theme', 'night')
  // A fresh store simulates a reload, not reuse of the in-memory preference cache.
  const refreshed = harness(t, { storage: h.saved, scrollY: 0 })
  assert.equal(refreshed.style.getPropertyValue('--blog-reading-size'), '1.25rem')
  assert.equal(refreshed.style.getPropertyValue('--blog-reading-leading'), '2.15')
  const top = bodyReadingTop(refreshed.body, ratio, refreshed.window.innerHeight, refreshed.window.scrollY)
  refreshed.window.scrollTo({ top, behavior: 'instant' })
  assert.ok(Math.abs(bodyReadingRatio(refreshed.body, refreshed.window.innerHeight) - ratio) < 1e-12)
  assert.equal(refreshed.style.getPropertyValue('background-color'), '#101827')
  assert.deepEqual(refreshed.events, [], 'initial preferences do not race or rewrite restoration records')
})

test('storage denial keeps session preferences and accurately warns that refresh can lose them', async t => {
  const denied = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('quota') } }
  const h = harness(t, { storage: denied })
  await h.toggle(); await h.choose('fontSize', 'large')
  assert.equal(h.style.getPropertyValue('--blog-reading-size'), '1.25rem')
  assert.match(h.text(h.root), /仅在本次会话保留，刷新可能丢失/)
  const nextArticle = harness(t, { store: h.store })
  assert.equal(nextArticle.style.getPropertyValue('--blog-reading-size'), '1.25rem')
  const refreshed = harness(t, { storage: denied })
  assert.equal(refreshed.style.getPropertyValue('--blog-reading-size'), 'clamp(1rem, 0.95rem + 0.25vw, 1.125rem)')
})

test('theme changes and reset remove owned overrides; unmount restores prior inline values and priorities', async t => {
  const style = new Style()
  style.setProperty('--blog-ink', 'inherited-ink', 'important')
  style.setProperty('background-color', '#abcdef')
  const article = { style }
  const release = preferences.applyBlogReadingPreferences(article, { ...defaults, theme: 'warm' })
  assert.equal(style.getPropertyValue('--blog-ink'), '#eee2d0')
  release()
  assert.equal(style.getPropertyValue('--blog-ink'), 'inherited-ink')
  assert.equal(style.getPropertyPriority('--blog-ink'), 'important')
  assert.equal(style.getPropertyValue('background-color'), '#abcdef')
  const h = harness(t)
  await h.toggle(); await h.choose('theme', 'warm'); await h.choose('theme', 'original')
  assert.equal(h.style.getPropertyValue('background-color'), '')
  await h.choose('fontSize', 'large')
  h.all('button').find(node => h.text(node) === '恢复默认设置').props.onClick()
  await vue.nextTick()
  assert.deepEqual(JSON.parse(h.saved.getItem(preferences.BLOG_READING_PREFERENCES_KEY)), defaults)
  h.unmount()
  assert.equal(h.style.values.size, 0)
})

test('cleanup does not overwrite newer unrelated inline changes', () => {
  const style = new Style()
  const release = preferences.applyBlogReadingPreferences({ style }, { ...defaults, theme: 'night' })
  style.setProperty('--blog-ink', 'new-owner')
  style.setProperty('--blog-reading-leading', '3', 'important')
  release()
  assert.equal(style.getPropertyValue('--blog-ink'), 'new-owner')
  assert.equal(style.getPropertyValue('--blog-reading-leading'), '3')
  assert.equal(style.getPropertyPriority('--blog-reading-leading'), 'important')
  assert.equal(style.getPropertyValue('background-color'), '')
})

test('pending restoration locks controls and stale body replacement cleans up rather than scrolling', async t => {
  const h = harness(t)
  await h.toggle()
  h.props.positionLocked = true
  await vue.nextTick()
  assert.ok(h.all('fieldset').every(node => node.props.disabled === true))
  await h.choose('fontSize', 'large')
  assert.deepEqual(h.events, [])
  assert.deepEqual(h.scrolls, [])
  assert.match(h.text(h.root), /正在定位阅读位置/)
  h.props.body = null
  await vue.nextTick()
  assert.equal(h.all('section').length, 0)
  assert.equal(h.style.values.size, 0)
  assert.equal(h.all('button')[0].props.disabled, true)
})

test('Escape closes only this panel, respects IME/modifiers, and restores focus without scroll', async t => {
  const h = harness(t)
  await h.toggle()
  const keydown = h.all('div')[0].props.onKeydown
  for (const properties of [{ isComposing: true }, { keyCode: 229 }, { ctrlKey: true }, { defaultPrevented: true }]) {
    keydown({ key: 'Escape', preventDefault() { assert.fail('must not consume') }, stopPropagation() { assert.fail('must not consume') }, ...properties })
    assert.equal(h.all('section').length, 1)
  }
  const calls = []
  keydown({ key: 'Escape', preventDefault() { calls.push('prevent') }, stopPropagation() { calls.push('stop') } })
  await vue.nextTick()
  assert.deepEqual(calls, ['prevent', 'stop'])
  assert.equal(h.all('section').length, 0)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(h.all('button')[0].focused.preventScroll, true)
  assert.deepEqual(h.scrolls, [])
})

test('same-value selection is inert; article identity changes retain preferences but close old panel', async t => {
  const h = harness(t)
  await h.toggle(); await h.choose('fontSize', 'standard')
  assert.deepEqual(h.events, [])
  await h.choose('fontSize', 'large')
  h.props.articleKey = 'next'
  await vue.nextTick()
  assert.equal(h.all('section').length, 0)
  assert.equal(h.style.getPropertyValue('--blog-reading-size'), '1.25rem')
})

test('panel remains dependency-light and scoped, with accessible narrow-screen controls and no global ownership', () => {
  assert.equal(descriptor.styles[0].scoped, true)
  assert.doesNotMatch(source, /markdown-it|fetch\(|documentElement|document\.body|addEventListener|setTimeout|requestAnimationFrame|localStorage\.clear|scrollIntoView/)
  assert.match(source, /min-height: 44px/)
  assert.match(source, /button:focus-visible/)
  assert.match(source, /flex-wrap: wrap/)
  assert.match(source, /max-height: min\(560px, 70dvh\)/)
  assert.match(source, /@media print/)
  assert.match(source, /flush: 'sync'/)
})
