import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as visitor from '../src/nest/visitor-reaction.ts'
import * as wall from '../src/nest/visitor-wall.ts'

const filename = new URL('../src/components/NestVisitorWall.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor } = parse(source)
const script = compileScript(descriptor, { id: 'visitor-wall-test' })
const template = compileTemplate({ source: descriptor.template.content, filename: filename.pathname, id: 'visitor-wall-test', compilerOptions: { bindingMetadata: script.bindings } })
const compiled = ts.transpileModule(`${script.content}\n${template.code}`, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
function FakeHTMLElement() {}
const click = { type: 'click', isTrusted: true }
const cards = wall.VISITOR_WALL_TEMPLATES

function component({ available = true, result = 'accepted', silentFailure = false, date = new Date(2026, 3, 15), storageAccess = [] } = {}) {
  const module = { exports: {} }
  const calls = [], events = [], listeners = new Map()
  let mount, unmount
  const app = { inert: false }
  const opener = Object.assign(new FakeHTMLElement(), { isConnected: true, focus() { this.focused = true } })
  const doc = {
    body: { style: { overflow: 'scroll' } }, hidden: false, activeElement: opener,
    getElementById: () => app,
    addEventListener(name, fn) { listeners.set(name, fn) },
    removeEventListener(name, fn) { if (listeners.get(name) === fn) listeners.delete(name) },
  }
  const imports = {
    vue: { ...vue, useId: () => 'wall-test', onMounted: callback => { mount = callback }, onBeforeUnmount: callback => { unmount = callback } },
    '@/nest/visitor-reaction': visitor,
    '@/nest/visitor-wall': wall,
  }
  vm.runInNewContext(compiled, { module, exports: module.exports, document: doc, HTMLElement: FakeHTMLElement,
    Date: class extends Date { constructor() { super(date.getTime()) } },
    get localStorage() { storageAccess.push('local'); throw Error('disabled') },
    get sessionStorage() { storageAccess.push('session'); throw Error('disabled') },
    require(id) { assert.ok(id in imports, `Unexpected visitor dependency: ${id}`); return imports[id] },
  })
  const props = { available, react: (...args) => { calls.push(args); return result } }
  const state = module.exports.default.setup(props, { expose() {}, emit: (...args) => events.push(args) })
  const cache = []
  function render() {
    const root = module.exports.render({}, cache, props, vue.proxyRefs(state))
    const buttons = new Map()
    function collect(node) {
      if (typeof node === 'string') return node
      if (!node || node.type === vue.Comment) return ''
      const text = Array.isArray(node.children) ? node.children.map(collect).join('') : node.children ?? ''
      if (node.type === 'button') buttons.set(text.trim(), node.props)
      return text
    }
    return { text: collect(root), buttons }
  }
  state.panel.value = { open: false, showModal() { this.open = !silentFailure }, close() { this.open = false } }
  mount()
  function choose(card, greet = false) {
    state.select(click, card)
    return state.postClick(state.selected.value, greet)
  }
  return { state, calls, events, unmount, app, doc, opener, choose, listeners, render }
}

test('only frozen allowlisted template IDs resolve; untrusted text and lookalikes never reach the scene', () => {
  assert.equal(cards.length, 6)
  assert.equal(new Set(cards.map(card => card.id)).size, 6)
  assert.ok(Object.isFrozen(cards))
  for (const card of cards) {
    assert.ok(Object.isFrozen(card))
    assert.ok(visitor.visitorMoods.some(mood => mood.value === card.mood))
    assert.deepEqual(wall.createVisitorWallEntry(card.id), { template: card, reaction: null })
  }
  const calls = []
  for (const value of ['<img>', '🌙', ' sun ', 'constructor', null, { ...cards[0] }, ['sun'], 1]) {
    assert.equal(wall.createVisitorWallEntry(value, mood => calls.push(mood)), null)
  }
  assert.deepEqual(calls, [])
  assert.equal(wall.createVisitorWallEntry('sun', () => { throw Error('scene lost') }).reaction, 'unavailable')
  assert.equal(wall.createVisitorWallEntry('sun', () => 'other').reaction, 'unavailable')
})

test('daily picks use the local calendar, including leap days and the four fixed holidays', () => {
  for (const [month, day, expected] of [[1, 1, '元旦'], [2, 14, '情人节'], [6, 1, '儿童节'], [12, 25, '圣诞节']]) {
    const early = wall.visitorWallFeature(new Date(2026, month - 1, day, 0, 1))
    const late = wall.visitorWallFeature(new Date(2026, month - 1, day, 23, 59))
    assert.equal(early.holiday, true)
    assert.equal(early.card.label, expected)
    assert.deepEqual(early, late)
    assert.equal(wall.visitorWallFeature(new Date(2026, month - 1, day + 1)).holiday, false)
  }
  // Deliberately differ from UTC even when the test runner's timezone is UTC.
  const local = new Date('2026-12-24T17:00:00Z')
  local.getDate = () => 25
  assert.equal(wall.visitorWallFeature(local).card.label, '圣诞节')
  for (const date of [new Date(2024, 1, 29), new Date(1968, 11, 30), new Date(2026, 3, 15)]) {
    const regular = wall.visitorWallFeature(date)
    assert.equal(regular.holiday, false)
    date.setHours(23, 59, 59)
    assert.deepEqual(wall.visitorWallFeature(date), regular)
    date.setDate(date.getDate() + 1)
    assert.equal(wall.visitorWallFeature(date).card, wall.nextVisitorWallFeature(regular).card)
  }
  assert.equal(wall.visitorWallFeature(new Date(NaN)).holiday, false)
})

test('both decks cycle through frozen canonical entries and reject lookalikes in either position', () => {
  const first = wall.visitorWallFeature(new Date(2026, 3, 15))
  const ids = new Set(cards.map(card => card.id))
  for (const start of [first, wall.nextVisitorWallFeature(first, true)]) {
    let pick = start
    for (let n = 0; n < 4; n++) {
      const { card } = pick
      assert.ok(Object.isFrozen(pick) && Object.isFrozen(card))
      assert.ok(!ids.has(card.id))
      ids.add(card.id)
      assert.ok(visitor.visitorMoods.some(mood => mood.value === card.mood))
      assert.deepEqual(wall.createVisitorWallEntry(card.id), { template: card, reaction: null })
      assert.equal(wall.createVisitorWallEntry({ ...card, text: 'forged' }), null)
      assert.equal(wall.nextVisitorWallFeature({ ...pick, card: { ...card } }), null)
      assert.equal(wall.nextVisitorWallFeature({ ...pick, other: { ...pick.other } }, true), null)
      assert.equal(wall.nextVisitorWallFeature({ ...pick, holiday: !pick.holiday }), null)
      pick = wall.nextVisitorWallFeature(pick)
    }
    assert.deepEqual(pick, start)
    assert.notEqual(pick, start)
  }
  assert.equal(ids.size, 14)
  assert.equal(wall.nextVisitorWallFeature(null), null)
  assert.equal(wall.nextVisitorWallFeature(first, 'switch'), null)
})

test('only the eight immutable featured cards can be favorited, with bounded independent snapshots', () => {
  const featured = []
  let pick = wall.visitorWallFeature(new Date(2026, 3, 15))
  for (let deck = 0; deck < 2; deck++) {
    for (let i = 0; i < 4; i++) {
      featured.push(pick.card)
      pick = wall.nextVisitorWallFeature(pick)
    }
    pick = wall.nextVisitorWallFeature(pick, true)
  }
  const first = featured[0]
  for (const invalid of [null, 0, true, first.id, first.text, '__proto__', [first.id], ...cards, { ...first }, { ...first, text: 'fake' }]) {
    assert.equal(wall.isVisitorWallFeaturedCard(invalid), false)
    assert.equal(wall.toggleVisitorWallFavorite([], invalid), null)
    assert.equal(wall.toggleVisitorWallFavorite([invalid], first), null)
  }
  for (const invalid of [null, first, {}, [first, first], [...featured, first], Array(8)]) {
    assert.equal(wall.toggleVisitorWallFavorite(invalid, first), null)
  }
  let saved = []
  for (const [index, card] of featured.entries()) {
    const prior = saved
    saved = wall.toggleVisitorWallFavorite(prior, card)
    assert.deepEqual(prior, featured.slice(0, index))
    assert.deepEqual(saved, featured.slice(0, index + 1))
    assert.ok(Object.isFrozen(saved) && Object.isFrozen(saved[index]))
    assert.equal(saved[index], card)
  }
  assert.throws(() => { saved[0].text = 'tampered' }, TypeError)
  assert.throws(() => saved.pop(), TypeError)
  assert.deepEqual(wall.toggleVisitorWallFavorite(saved, first), featured.slice(1))
  assert.equal(saved.length, 8)
})

test('local posting works without the scene and never implicitly greets or auto-retries', () => {
  const { state, choose, calls } = component({ available: false })
  choose(cards[2], true)(click)
  assert.equal(state.notes.value.length, 0)
  state.postClick(state.selected.value)(click)
  assert.equal(state.notes.value[0].template, cards[2])
  assert.equal(state.notes.value[0].reaction, null)
  assert.equal(state.selected.value, undefined)
  assert.deepEqual(calls, [])
})

test('explicit greeting forwards just the authored mood once, preserving the note on cooldown and failure', () => {
  for (const result of ['accepted', 'cooldown', 'unavailable']) {
    const { state, calls, choose } = component({ result })
    const post = choose(cards[2], true)
    assert.equal(state.greeting.value, visitor.visitorMoods.find(m => m.value === cards[2].mood).label)
    assert.deepEqual(calls, [])
    post(click); post(click)
    assert.deepEqual(calls, [['curious']])
    assert.equal(state.notes.value.length, 1)
    assert.equal(state.notes.value[0].reaction, result)
    assert.match(state.status.value, result === 'accepted' ? /已触发/ : result === 'cooldown' ? /没有触发/ : /暂时无法/)
  }
})

test('selection, posting and removal reject synthetic events, stale previews and hidden pages', () => {
  const { state, calls, choose, doc } = component()
  const fake = { ...click, isTrusted: false }
  state.select(fake, cards[0]); state.select(click, { ...cards[0], text: 'forged' })
  assert.equal(state.selected.value, undefined)
  const previous = choose(cards[1], true)
  const post = choose(cards[1], true)
  previous(click); post(fake); post({ ...click, type: 'keydown' })
  doc.hidden = true; post(click); doc.hidden = false
  assert.deepEqual(calls, [])
  assert.equal(state.notes.value.length, 0)
  post(click)
  state.remove(fake, state.notes.value[0].id)
  assert.equal(state.notes.value.length, 1)
  assert.deepEqual(calls, [[cards[1].mood]])
})

test('capacity is six even for greetings; remove by ID and reset invalidate the right notes', () => {
  const { state, choose, calls } = component()
  for (const card of cards) choose(card)(click)
  assert.equal(state.full.value, true)
  assert.deepEqual(Array.from(state.notes.value, note => note.template.id), cards.map(card => card.id).reverse())
  choose(cards[0], true)(click)
  assert.deepEqual(calls, [])
  assert.equal(state.notes.value.length, 6)
  const old = state.notes.value[1].id
  state.remove(click, old)
  assert.equal(state.full.value, false)
  choose(cards[0])(click); state.remove(click, old)
  assert.equal(state.notes.value.length, 6)
  const stale = choose(cards[2], true)
  state.reset(); stale(click)
  assert.deepEqual(calls, [])
  assert.equal(state.notes.value.length, 0)
  assert.equal(state.selected.value, undefined)
})

test('rendered picks start at a title, switch and cycle manually, and retire captured buttons even on return', () => {
  const { state, calls, doc, render } = component()
  const first = state.feature.value
  const initial = render()
  const preview = initial.buttons.get(`预览「${first.card.label}」`).onClick
  const next = initial.buttons.get('换一张').onClick
  const switchGroup = initial.buttons.get('看节日纸条').onClick
  assert.match(initial.text, /日常纸条精选/)
  assert.ok(!initial.text.includes(first.card.text))
  assert.ok(!initial.buttons.has('只贴纸条'))
  for (const action of [preview, next, switchGroup]) {
    action({ ...click, isTrusted: false })
    action({ ...click, type: 'keydown' })
    doc.hidden = true
    action(click)
    doc.hidden = false
  }
  state.featureClick({ ...first, card: { ...first.card, text: 'forged' } }, 'preview')(click)
  state.select(click, first.card)
  assert.equal(state.selected.value, undefined)
  assert.equal(state.feature.value, first)
  preview(click)
  assert.ok(render().text.includes(first.card.text))
  const stalePost = render().buttons.get('只贴纸条').onClick
  const staleGreet = render().buttons.get(`贴上并招呼麦麦 · ${state.greeting.value}`).onClick
  next(click)
  assert.equal(state.selected.value, undefined)
  assert.notEqual(state.feature.value.card, first.card)
  for (let i = 0; i < 3; i++) render().buttons.get('换一张').onClick(click)
  assert.equal(state.feature.value.card, first.card)
  preview(click); switchGroup(click); next(click)
  assert.equal(state.selected.value, undefined)
  assert.equal(state.feature.value.card, first.card)
  render().buttons.get(`预览「${first.card.label}」`).onClick(click)
  stalePost(click); staleGreet(click)
  assert.equal(state.selected.value.card, first.card)
  const beforeSwitch = render().buttons.get('只贴纸条').onClick
  render().buttons.get('看节日纸条').onClick(click)
  assert.equal(state.selected.value, undefined)
  assert.match(render().text, /节日纸条精选/)
  render().buttons.get('换一张').onClick(click)
  const holiday = state.feature.value.card
  render().buttons.get('看日常纸条').onClick(click)
  assert.equal(state.feature.value.card, first.card)
  render().buttons.get('看节日纸条').onClick(click)
  assert.equal(state.feature.value.card, holiday)
  render().buttons.get(`预览「${holiday.label}」`).onClick(click)
  beforeSwitch(click)
  assert.equal(state.notes.value.length, 0)
  render().buttons.get('只贴纸条').onClick(click)
  render().buttons.get('看日常纸条').onClick(click)
  assert.equal(state.notes.value[0].template, holiday)
  assert.deepEqual(calls, [])
})

test('daily and holiday favorites preview on demand, independently of six notes, storage and greetings', () => {
  const storageAccess = []
  const { state, calls, render, choose } = component({ storageAccess })
  const press = label => render().buttons.get(label).onClick(click)
  const first = state.feature.value.card
  assert.ok(!render().buttons.has(`收藏「${first.label}」`))
  for (const card of cards) {
    const post = choose(card)
    assert.ok(!render().buttons.has(`收藏「${card.label}」`))
    state.favoriteClick(state.selected.value)(click)
    post(click)
  }
  assert.equal(state.full.value, true)
  assert.equal(state.favorites.value.length, 0)
  press(`预览「${first.label}」`)
  assert.equal(render().buttons.get(`收藏「${first.label}」`)['aria-pressed'], false)
  press(`收藏「${first.label}」`)
  assert.equal(render().buttons.get(`取消收藏「${first.label}」`)['aria-pressed'], true)
  press('看节日纸条')
  const holiday = state.feature.value.card
  press(`预览「${holiday.label}」`)
  press(`收藏「${holiday.label}」`)
  assert.deepEqual([...state.favorites.value], [first, holiday])
  assert.equal(state.notes.value.length, 6)
  press(`预览收藏「${first.label}」`)
  assert.equal(state.feature.value.card, holiday, 'opening a favorite does not change either deck position')
  assert.equal(state.selected.value.card, first)
  assert.ok(render().text.includes(first.text))
  assert.equal(render().buttons.get('只贴纸条').disabled, true)
  press(`贴上并招呼麦麦 · ${state.greeting.value}`)
  assert.deepEqual(calls, [])
  assert.equal(state.notes.value.length, 6)
  press('清空纸条')
  assert.equal(state.notes.value.length, 0)
  assert.equal(state.selected.value, undefined)
  assert.match(render().text, /本次收藏 · 2 张/)
  press(`预览收藏「${holiday.label}」`)
  assert.deepEqual(calls, [])
  assert.equal(state.notes.value.length, 0)
  press('只贴纸条')
  assert.equal(state.notes.value[0].template, holiday)
  assert.equal(state.notes.value[0].reaction, null)
  press(`预览收藏「${first.label}」`)
  press(`取消收藏「${first.label}」`)
  assert.deepEqual([...state.favorites.value], [holiday])
  assert.equal(state.notes.value.length, 1)
  assert.deepEqual(calls, [])
  const greet = render().buttons.get(`贴上并招呼麦麦 · ${state.greeting.value}`).onClick
  greet(click); greet(click)
  assert.deepEqual(calls, [[first.mood]])
  assert.equal(state.notes.value[0].template, first)
  assert.deepEqual(storageAccess, [])
})

test('favorite controls reject forged cards, stale previews, repeat callbacks, synthetic clicks and hidden input', () => {
  const { state, doc, render, calls } = component({ available: false })
  const first = state.feature.value.card
  const button = label => render().buttons.get(label).onClick
  const preview = () => button(`预览「${first.label}」`)(click)
  function blocked(action) {
    for (const event of [null, { ...click, type: 'keydown' }, { ...click, isTrusted: false }, { ...click, isTrusted: 'true' }]) action(event)
    doc.hidden = true; action(click); doc.hidden = false
  }
  preview()
  const old = state.selected.value
  assert.ok(Object.isFrozen(old))
  assert.throws(() => { old.card = cards[0] }, TypeError)
  const save = button(`收藏「${first.label}」`)
  blocked(save)
  state.favoriteClick({ card: first })(click)
  state.favoriteClick({ card: { ...first, text: 'forged' } })(click)
  preview(); save(click)
  assert.equal(state.favorites.value.length, 0)
  const stalePost = button('只贴纸条')
  const freshSave = button(`收藏「${first.label}」`)
  freshSave(click); freshSave(click); stalePost(click)
  assert.deepEqual([...state.favorites.value], [first])
  const favorite = () => button(`预览收藏「${first.label}」`)
  const oldFavorite = favorite()
  const remove = button(`取消收藏「${first.label}」`)
  button('换一张')(click)
  oldFavorite(click); remove(click); blocked(favorite())
  for (const bad of [first.id, { ...first }, cards[1], state.feature.value.card]) state.favoritePreviewClick(bad)(click)
  assert.equal(state.selected.value, undefined)
  assert.deepEqual([...state.favorites.value], [first])
  const reopen = favorite()
  reopen(click)
  const current = state.selected.value
  assert.equal(current.card, first)
  reopen(click)
  assert.equal(state.selected.value, current)
  const retired = favorite()
  button(`取消收藏「${first.label}」`)(click)
  assert.ok(!render().buttons.has(`预览收藏「${first.label}」`))
  button(`收藏「${first.label}」`)(click)
  state.reset(); retired(click)
  assert.equal(state.selected.value, undefined)
  favorite()(click)
  const greet = render().buttons.get(`贴上并招呼麦麦 · ${state.greeting.value}`)
  assert.equal(greet.disabled, true)
  greet.onClick(click)
  assert.deepEqual(calls, [])
  assert.equal(state.notes.value.length, 0)
})

test('holiday greeting stays explicit, forwards one mood on cooldown and shares the six spaces', () => {
  const { state, calls, render, choose } = component({ date: new Date(2026, 11, 25), result: 'cooldown' })
  const preview = render().buttons.get('预览「圣诞节」').onClick
  assert.equal(state.selected.value, undefined)
  preview(click)
  const label = `贴上并招呼麦麦 · ${state.greeting.value}`
  const greet = render().buttons.get(label).onClick
  greet({ ...click, isTrusted: false })
  assert.deepEqual(calls, [])
  greet(click); greet(click)
  assert.deepEqual(calls, [['curious']])
  assert.equal(state.notes.value.length, 1)
  assert.match(render().text, /没有触发新的反应/)
  for (const card of cards.slice(0, 5)) choose(card)(click)
  preview(click)
  assert.equal(render().buttons.get('只贴纸条').disabled, true)
  assert.equal(render().buttons.get(label).disabled, true)
  render().buttons.get(label).onClick(click)
  assert.equal(state.notes.value.length, 6)
  assert.deepEqual(calls, [['curious']])
  const stale = render().buttons.get(label).onClick
  render().buttons.get('清空纸条').onClick(click)
  stale(click)
  assert.equal(state.notes.value.length, 0)
  assert.deepEqual(calls, [['curious']])
})

test('a holiday pick can be posted privately when greetings are unavailable and never carries over to a new dialog', () => {
  const { render, calls, state, unmount } = component({ available: false })
  render().buttons.get('看节日纸条').onClick(click)
  render().buttons.get('换一张').onClick(click)
  render().buttons.get('预览「情人节」').onClick(click)
  const actions = render().buttons
  const greet = actions.get(`贴上并招呼麦麦 · ${state.greeting.value}`)
  assert.equal(greet.disabled, true)
  greet.onClick(click)
  assert.equal(state.notes.value.length, 0)
  actions.get('只贴纸条').onClick(click)
  assert.equal(state.notes.value[0].template.label, '情人节')
  assert.equal(state.notes.value[0].reaction, null)
  assert.deepEqual(calls, [])
  unmount()
  const fresh = component()
  assert.equal(fresh.state.feature.value.holiday, false)
  assert.equal(fresh.state.notes.value.length, 0)
  assert.equal(fresh.state.selected.value, undefined)
  assert.ok(!fresh.render().text.includes('情人节'))
})

test('Escape stays inside the dialog and closes it without any composition or implicit action', () => {
  const { state, events, calls, choose } = component()
  choose(cards[2], true)
  const escape = { key: 'Escape', stopPropagation() { this.stopped = true }, preventDefault() { this.prevented = true } }
  state.keydown(escape); state.cancel(escape)
  assert.ok(escape.stopped && escape.prevented)
  assert.deepEqual(calls, [])
  assert.deepEqual(events, [['close']])
  assert.doesNotMatch(source, /compositionstart|compositionend|contenteditable|textarea|<input/i)
})

test('close, hiding and unmount clear notes and selection, restore scroll and focus, and retire detached actions', () => {
  for (const reason of ['close', 'hide', 'unmount']) {
    const { state, app, doc, opener, choose, unmount, listeners, calls, events, render } = component()
    assert.equal(app.inert, true)
    assert.equal(doc.body.style.overflow, 'hidden')
    choose(cards[0])(click)
    const stale = choose(cards[2], true)
    render().buttons.get('看节日纸条').onClick(click)
    const actions = render().buttons
    const preview = actions.get('预览「元旦」').onClick
    preview(click)
    render().buttons.get('收藏「元旦」').onClick(click)
    const favorite = render().buttons.get('预览收藏「元旦」').onClick
    const toggle = render().buttons.get('取消收藏「元旦」').onClick
    assert.equal(state.favorites.value.length, 1)
    const greet = render().buttons.get(`贴上并招呼麦麦 · ${state.greeting.value}`).onClick
    if (reason === 'hide') { doc.hidden = true; listeners.get('visibilitychange')(); doc.hidden = false }
    else if (reason === 'unmount') unmount()
    else state.close()
    stale(click); preview(click); greet(click); favorite(click); toggle(click)
    assert.equal(state.favorites.value.length, 0)
    assert.equal(component().state.favorites.value.length, 0)
    actions.get('换一张').onClick(click); actions.get('看日常纸条').onClick(click)
    state.close()
    assert.equal(state.feature.value, undefined)
    assert.equal(listeners.size, 0)
    assert.equal(doc.body.style.overflow, 'scroll')
    assert.equal(app.inert, false)
    assert.equal(opener.focused, true)
    assert.equal(state.notes.value.length, 0)
    assert.equal(state.selected.value, undefined)
    assert.equal(state.status.value, '')
    assert.deepEqual(calls, [])
    assert.deepEqual(events, reason === 'unmount' ? [] : [['close']])
  }
  const failed = component({ silentFailure: true })
  assert.equal(failed.app.inert, false)
  assert.equal(failed.listeners.size, 0)
  assert.deepEqual(failed.events, [['close']])
})

test('wall compiles with fixed stationery, no text entry, persistence or network APIs', () => {
  assert.deepEqual(template.errors, [])
  assert.match(descriptor.template.content, /本次访问的本机留言墙/)
  assert.match(descriptor.template.content, /不会上传、发送给站主或共享给其他访客/)
  assert.match(descriptor.template.content, /\{\{ note\.template\.text \}\}/)
  assert.match(descriptor.template.content, /只贴纸条/)
  assert.match(descriptor.template.content, /贴上并招呼麦麦/)
  assert.doesNotMatch(source + readFileSync(new URL('../src/nest/visitor-wall.ts', import.meta.url), 'utf8'), /<input|textarea|contenteditable|v-html|v-model|localStorage|sessionStorage|fetch\(|sendBeacon|setInterval|setTimeout/i)
  assert.match(descriptor.styles[0].content, /max-height: calc\(100dvh - 24px\)/)
})
