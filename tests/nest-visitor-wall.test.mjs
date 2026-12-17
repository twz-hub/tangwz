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

function component({ available = true, result = 'accepted', silentFailure = false, date = new Date(2026, 3, 15), storageAccess = [], uid = 'wall-test' } = {}) {
  const module = { exports: {} }
  const calls = [], events = [], listeners = new Map()
  const blobs = [], downloads = [], revoked = []
  const URL = { createObjectURL(blob) { blobs.push(blob); return `blob:favorite-${blobs.length}` }, revokeObjectURL(url) { revoked.push(url) } }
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
    vue: { ...vue, useId: () => uid, onMounted: callback => { mount = callback }, onBeforeUnmount: callback => { unmount = callback } },
    '@/nest/visitor-reaction': visitor,
    '@/nest/visitor-wall': wall,
  }
  vm.runInNewContext(compiled, { module, exports: module.exports, document: doc, HTMLElement: FakeHTMLElement,
    Date: class extends Date { constructor() { super(date.getTime()) } },
    get localStorage() { storageAccess.push('local'); throw Error('disabled') },
    get sessionStorage() { storageAccess.push('session'); throw Error('disabled') },
    URL,
    Blob: class TestBlob { constructor(parts, options) { this.parts = parts; this.type = options?.type } },
    require(id) { assert.ok(id in imports, `Unexpected visitor dependency: ${id}`); return imports[id] },
  })
  let reactionResult = result
  const props = { available, react: (...args) => { calls.push(args); return reactionResult } }
  // Mirror the setup scope supplied by Vue to each component instance.
  const scope = vue.effectScope()
  const state = scope.run(() => module.exports.default.setup(props, { expose() {}, emit: (...args) => events.push(args) }))
  const cache = []
  function render() {
    const root = module.exports.render({}, cache, props, vue.proxyRefs(state))
    const buttons = new Map(), named = new Map(), inputs = [], selects = [], listItems = [], noteItems = [], tables = [], statistics = [], elements = []
    function collect(node) {
      if (typeof node === 'string') return node
      if (!node || node.type === vue.Comment) return ''
      const text = Array.isArray(node.children) ? node.children.map(collect).join('') : node.children ?? ''
      if (typeof node.type === 'string') elements.push({ node, props: node.props ?? {}, text: text.trim() })
      if (node.type === 'input') inputs.push(node.props)
      if (node.type === 'select') selects.push(node.props)
      if (node.type === 'li') listItems.push(text.trim())
      if (node.props?.['data-visitor-note'] !== undefined) noteItems.push({ id: node.props['data-visitor-note'], text: text.trim() })
      if (node.type === 'table') tables.push({ node, props: node.props, text: text.trim() })
      if (node.props?.['data-visitor-statistics'] !== undefined) statistics.push({ node, props: node.props, text: text.trim() })
      if (node.type === 'button') {
        buttons.set(text.trim(), node.props)
        if (node.props['aria-label']) named.set(node.props['aria-label'], node.props)
      }
      return text
    }
    return { text: collect(root), buttons, named, inputs, selects, listItems, noteItems, tables, statistics, elements }
  }
  doc.createElement = type => {
    assert.equal(type, 'a')
    return { href: '', download: '', click() { downloads.push({ href: this.href, download: this.download }) } }
  }
  state.panel.value = { open: false, showModal() { this.open = !silentFailure }, close() { this.open = false } }
  mount()
  function choose(card, greet = false) {
    state.select(click, card)
    return state.postClick(state.selected.value, greet)
  }
  return { state, props, setReactionResult(value) { reactionResult = value }, calls, events, unmount() { unmount(); scope.stop() }, app, doc, opener, choose, listeners, render, blobs, downloads, revoked, get mountedPanel() { return state.panel.value } }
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

test('favorite moves swap just two neighbors, stop at either end and return frozen snapshots', () => {
  const first = wall.visitorWallFeature(new Date(2026, 3, 15))
  const all = []
  for (let pick of [first, wall.nextVisitorWallFeature(first, true)]) {
    for (let i = 0; i < 4; i++) {
      all.push(pick.card)
      pick = wall.nextVisitorWallFeature(pick)
    }
  }
  const saved = Object.freeze([...all])
  for (const [index, card] of all.entries()) {
    for (const [action, offset] of [['up', -1], ['down', 1]]) {
      const next = wall.manageVisitorWallFavorite(saved, card, action)
      if (!all[index + offset]) {
        assert.equal(next, null)
        continue
      }
      const expected = [...all]
      expected.splice(index, 1)
      expected.splice(index + offset, 0, card)
      assert.ok(Object.isFrozen(next))
      expected.forEach((original, i) => assert.equal(next[i], original))
      assert.deepEqual(wall.manageVisitorWallFavorite(next, card, offset === 1 ? 'up' : 'down'), all)
    }
    const removed = wall.manageVisitorWallFavorite(saved, card, 'remove')
    assert.ok(Object.isFrozen(removed))
    assert.deepEqual(removed, all.filter(other => other !== card))
    assert.equal(wall.manageVisitorWallFavorite(removed, card, 'remove'), null)
    assert.deepEqual(wall.toggleVisitorWallFavorite(removed, card), [...removed, card])
    assert.deepEqual(saved, all)
  }
  const empty = wall.manageVisitorWallFavorite([first.card], first.card, 'remove')
  assert.deepEqual(empty, [])
  assert.ok(Object.isFrozen(empty))
})

test('list edits reject nonmembers, forged cards, malformed snapshots and unknown actions', () => {
  const { card, other } = wall.visitorWallFeature(new Date(2026, 3, 15))
  const saved = [card, other]
  const invalid = [null, false, 0, card.id, card.label, card.text, [card.id], ...cards, { ...card }, { ...other, text: 'forged' }]
  for (const action of ['up', 'down', 'remove']) {
    for (const value of invalid) {
      assert.equal(wall.manageVisitorWallFavorite(saved, value, action), null)
      assert.equal(wall.manageVisitorWallFavorite([value, card, other], card, action), null)
    }
    for (const list of [null, card, {}, [], [other], [card, other, card], [card, , other], Array(9)]) {
      assert.equal(wall.manageVisitorWallFavorite(list, card, action), null)
    }
  }
  for (const action of [null, undefined, false, 1, -1, 'down ', 'move', ['remove'], { toString: () => 'down' }]) {
    assert.equal(wall.manageVisitorWallFavorite(saved, card, action), null)
  }
  assert.deepEqual(saved, [card, other])
})

test('current visitor wall statistics count canonical note templates, capacity and explicit greeting outcomes', t => {
  const fixture = component({ result: 'accepted' })
  t.after(() => fixture.unmount())
  const { state, choose, render } = fixture
  const stats = () => render().statistics[0]
  assert.ok(stats())
  assert.match(stats().text, /已贴 0 \/ 6 张 · 还可贴 6 张/)
  assert.match(stats().text, /不代表访客人数、访问次数或站点流量/)
  assert.equal(stats().props['aria-labelledby'], 'wall-test-visitor-statistics-title')
  assert.equal(stats().node.children.find(node => node.type === 'h3').props.id, 'wall-test-visitor-statistics-title')
  choose(cards[0], true)(click)
  fixture.setReactionResult('cooldown')
  choose(cards[1], true)(click)
  fixture.setReactionResult('unavailable')
  choose(cards[2], true)(click)
  choose(cards[3], false)(click)
  const feature = state.feature.value
  state.featureClick(feature, 'preview')(click)
  state.postClick(state.selected.value, false)(click)
  choose(cards[4], false)(click)
  assert.equal(state.visitorStats.value.total, 6)
  assert.deepEqual(Array.from(state.visitorStats.value.templates, row => [row.id, row.count]).filter(([, count]) => count),
    [...cards.slice(0, 5).map(card => [card.id, 1]), [feature.card.id, 1]])
  const list = stats().node.children.find(node => node.type === 'ul')
  const textOf = node => typeof node === 'string' ? node : !node ? '' : Array.isArray(node.children)
    ? node.children.map(textOf).join(' ') : node.children ?? node.text ?? ''
  const listRows = node => node?.type === 'li' ? [node] : Array.isArray(node?.children) ? node.children.flatMap(listRows) : []
  assert.deepEqual(Array.from(listRows(list), textOf), [
    ...cards.map((card, index) => `${card.label} ${[0, 1, 2, 3, 4].includes(index) ? 1 : 0} 张`),
    `${feature.card.label} 1 张`,
  ])
  assert.deepEqual({ ...state.visitorStats.value.greetings }, { accepted: 1, cooldown: 1, unavailable: 1 })
  assert.match(stats().text, /已贴 6 \/ 6 张 · 还可贴 0 张/)
  assert.match(stats().text, /未触发招呼的纸条不计入此项/)
  assert.ok(state.notes.value.some(note => note.template === feature.card), 'daily or holiday picks share the six local slots and the featured aggregate')
  const removed = state.notes.value[0]
  state.remove(click, removed.id)
  assert.equal(state.visitorStats.value.total, 5)
  assert.equal(state.visitorStats.value.remaining, 1)
  state.reset()
  assert.equal(state.visitorStats.value.total, 0, 'reset immediately clears dialog-local statistics')
  assert.deepEqual({ ...state.visitorStats.value.greetings }, { accepted: 0, cooldown: 0, unavailable: 0 })
  fixture.unmount()
})

test('visitor-note filters intersect by fixed template and explicit greeting outcome without changing canonical statistics or capacity', t => {
  const fixture = component({ result: 'accepted' })
  t.after(() => fixture.unmount())
  const { state, choose, render } = fixture
  choose(cards[0], true)(click)
  fixture.setReactionResult('cooldown')
  choose(cards[0], true)(click)
  fixture.setReactionResult('unavailable')
  choose(cards[1], true)(click)
  choose(cards[2], false)(click)
  const select = (attr, value, event = {}) => render().selects.find(item => item[attr] !== undefined).onChange({ type: 'change', isTrusted: true, target: { value }, ...event })
  select('data-visitor-note-template', 'sun')
  select('data-visitor-note-reaction', 'accepted')
  assert.deepEqual(Array.from(state.visibleNotes.value, note => note.reaction), ['accepted'])
  assert.equal(state.notes.value.length, 4)
  assert.equal(state.full.value, false)
  assert.equal(state.visitorStats.value.total, 4)
  assert.equal(state.visitorStats.value.greetings.accepted, 1)
  const view = render()
  assert.match(view.text, /显示 1 \/ 4 张 · 晒太阳 · 已触发/)
  assert.equal(view.noteItems.length, 1)
  assert.ok(view.noteItems[0].text.includes('窗台最暖'))
  assert.ok(view.listItems.length > view.noteItems.length, 'statistics and filtered wall rows remain separately rendered')
  const stale = view.selects.find(item => item['data-visitor-note-template'] !== undefined).onChange
  choose(cards[3])(click)
  stale({ type: 'change', isTrusted: true, target: { value: 'moon' } })
  assert.equal(state.noteFilter.value.template.id, 'sun', 'note additions retire earlier filter callbacks')
  select('data-visitor-note-reaction', 'none')
  assert.equal(state.visibleNotes.value.length, 0)
  assert.match(render().text, /没有符合条件的纸条/)
  const untrusted = render().selects.find(item => item['data-visitor-note-template'] !== undefined).onChange
  untrusted({ type: 'change', isTrusted: false, target: { value: 'all' } })
  assert.equal(state.noteFilter.value.template.id, 'sun')
  const reset = render().buttons.get('重置纸条筛选').onClick
  reset(click)
  assert.equal(state.visibleNotes.value.length, 5)
  assert.equal(state.visitorStats.value.total, 5)
  assert.equal(state.full.value, false)
  choose(cards[4])(click)
  assert.equal(state.full.value, true, 'hidden notes continue to occupy canonical capacity')
  state.reset()
  assert.equal(state.visibleNotes.value.length, 0)
  assert.equal(state.noteFilter.value.reaction, 'all')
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

function savedWall(options) {
  const wall = component(options)
  const { render, state } = wall
  const press = name => render().buttons.get(name).onClick(click)
  function save() {
    const card = state.feature.value.card
    press(`预览「${card.label}」`)
    press(`收藏「${card.label}」`)
    return card
  }
  const first = save()
  press('换一张')
  const middle = save()
  press('看节日纸条')
  const last = save()
  const control = (action, card) => render().named.get(`${action}收藏「${card.label}」`)
  const assign = (card, label) => render().named.get(`将「${card.label}」移到「${label}」`)
  return { ...wall, press, control, assign, first, middle, last }
}

test('each saved card has named controls in display order, with native end stops and live position feedback', () => {
  const { state, render, control, calls, first, middle, last } = savedWall({ available: false })
  const pick = state.feature.value
  function order(expected) {
    const { buttons, named } = render()
    assert.deepEqual([...state.favorites.value], expected)
    assert.ok(Object.isFrozen(state.favorites.value))
    assert.deepEqual([...buttons.keys()].filter(label => label.startsWith('预览收藏')), expected.map(card => `预览收藏「${card.label}」`))
    for (const [index, card] of expected.entries()) {
      assert.equal(named.get(`上移收藏「${card.label}」`).disabled, index === 0)
      assert.equal(named.get(`下移收藏「${card.label}」`).disabled, index === expected.length - 1)
      assert.equal(named.get(`移除收藏「${card.label}」`).disabled, false)
    }
  }
  order([first, middle, last])
  const before = state.selected.value
  control('上移', first).onClick(click)
  control('下移', last).onClick(click)
  assert.equal(state.selected.value, before)
  const down = control('下移', first).onClick
  down(click); down(click)
  order([middle, first, last])
  assert.ok(render().text.includes(`「${first.label}」已移至第 2 位`))
  assert.equal(state.selected.value.card, last)
  assert.notEqual(state.selected.value, before)
  control('上移', last).onClick(click)
  order([middle, last, first])
  assert.equal(render().buttons.get(`预览收藏「${last.label}」`)['aria-pressed'], true)
  control('移除', first).onClick(click)
  order([middle, last])
  assert.equal(state.selected.value.card, last)
  control('移除', middle).onClick(click)
  order([last])
  control('移除', last).onClick(click)
  order([])
  assert.doesNotMatch(render().text, /本次收藏/)
  assert.equal(state.feature.value, pick)
  assert.equal(state.selected.value, undefined)
  assert.equal(state.notes.value.length, 0)
  assert.deepEqual(calls, [])
})

test('invalid input, IME and stale list controls cannot act after a preview change, move, remove or re-add', () => {
  const { state, render, control, press, doc, calls, first, middle, last } = savedWall()
  const saved = state.favorites.value
  const preview = state.selected.value
  const actions = ['上移', '下移', '移除'].map(label => control(label, middle).onClick)
  for (const act of actions) {
    for (const event of [null, { ...click, type: 'keyup' }, { ...click, isTrusted: false }, { ...click, isTrusted: 1 },
      { ...click, isComposing: true }, { ...click, keyCode: 229 }]) act(event)
    doc.hidden = true; act(click); doc.hidden = false
    state.panel.value.open = false; act(click); state.panel.value.open = true
  }
  for (const card of [first.id, { ...first }, { ...middle, text: 'forged' }, cards[0], wall.nextVisitorWallFeature(state.feature.value).card]) {
    state.manageFavoriteClick(card, 'remove')(click)
  }
  state.manageFavoriteClick(middle, 'other')(click)
  assert.equal(state.favorites.value, saved)
  assert.equal(state.selected.value, preview)
  press(`预览收藏「${last.label}」`)
  for (const act of actions) act(click)
  assert.equal(state.favorites.value, saved)
  function capture() {
    const { buttons } = render()
    return [control('移除', last).onClick, control('上移', last).onClick,
      buttons.get(`预览收藏「${middle.label}」`).onClick, buttons.get(`取消收藏「${last.label}」`).onClick,
      buttons.get('只贴纸条').onClick, buttons.get(`贴上并招呼麦麦 · ${state.greeting.value}`).onClick]
  }
  function replay(stale) {
    const snapshot = state.favorites.value, selected = state.selected.value, status = state.status.value
    for (const act of stale) act(click)
    assert.equal(state.favorites.value, snapshot)
    assert.equal(state.selected.value, selected)
    assert.equal(state.status.value, status)
    assert.equal(state.notes.value.length, 0)
    assert.deepEqual(calls, [])
  }
  const old = capture()
  control('下移', first).onClick(click)
  replay(old)
  const retiring = capture()
  control('移除', last).onClick(click)
  assert.equal(state.selected.value, undefined)
  assert.ok(!render().buttons.has('只贴纸条'))
  assert.ok(!render().buttons.has(`预览收藏「${last.label}」`))
  assert.ok(render().text.includes(`已从收藏中移除「${last.label}」`))
  replay(retiring)
  press(`预览「${last.label}」`)
  press(`收藏「${last.label}」`)
  assert.deepEqual([...state.favorites.value], [middle, first, last])
  replay(retiring)
  press('只贴纸条')
  const unselected = control('下移', middle).onClick
  control('上移', first).onClick(click)
  unselected(click)
  assert.deepEqual([...state.favorites.value], [first, middle, last])
  assert.equal(state.selected.value, undefined)
  assert.equal(state.notes.value[0].template, last)
  assert.deepEqual(calls, [])
})

test('sorting and removing a posted favorite leave a full wall and its reactions untouched', () => {
  const storageAccess = []
  const { state, choose, control, press, calls, last, first, middle } = savedWall({ storageAccess })
  press(`贴上并招呼麦麦 · ${state.greeting.value}`)
  for (const card of cards.slice(0, 5)) choose(card)(click)
  const notes = state.notes.value
  const posted = JSON.stringify(notes)
  press(`预览收藏「${last.label}」`)
  control('上移', last).onClick(click)
  control('移除', last).onClick(click)
  assert.equal(state.full.value, true)
  assert.equal(state.notes.value, notes)
  assert.equal(JSON.stringify(notes), posted)
  assert.equal(notes[5].template, last)
  assert.equal(notes[5].reaction, 'accepted')
  assert.equal(state.selected.value, undefined)
  assert.deepEqual(calls, [[last.mood]])
  press('清空纸条')
  assert.deepEqual([...state.favorites.value], [first, middle])
  assert.deepEqual(storageAccess, [])
})

test('keyboard focus follows moves, falls back to a nearby preview and returns to the deck when empty', async () => {
  const { doc, state, control, first, middle, last } = savedWall()
  const focused = []
  state.panel.value.querySelector = selector => ({ focus: () => focused.push(selector) })
  async function activate(label, card, button) {
    doc.activeElement = button
    control(label, card).onClick({ ...click, currentTarget: button })
    await vue.nextTick()
  }
  await activate('下移', first, { isConnected: true, focus: () => focused.push('same button') })
  await activate('下移', first, { isConnected: true, disabled: true })
  await activate('移除', first, { isConnected: false })
  await activate('移除', middle, { isConnected: false })
  await activate('移除', last, { isConnected: false })
  assert.deepEqual(focused, ['same button', `[data-favorite="${first.id}"]`, `[data-favorite="${last.id}"]`, `[data-favorite="${last.id}"]`, '.featured'])
})

test('dialog cleanup retires list actions and pending focus restoration on close, hide and unmount', async () => {
  for (const reason of ['close', 'hide', 'unmount']) {
    const { state, calls, opener, control, doc, listeners, unmount, middle } = savedWall()
    const focus = []
    state.panel.value.querySelector = selector => ({ focus: () => focus.push(selector) })
    const button = { isConnected: false }
    doc.activeElement = button
    control('移除', middle).onClick({ ...click, currentTarget: button })
    const actions = [...state.favorites.value].flatMap(card => ['上移', '下移', '移除'].map(label => control(label, card).onClick))
    if (reason === 'hide') { doc.hidden = true; listeners.get('visibilitychange')(); doc.hidden = false }
    else if (reason === 'unmount') unmount()
    else state.close()
    await vue.nextTick()
    for (const action of actions) action(click)
    assert.deepEqual(focus, [])
    assert.equal(opener.focused, true)
    assert.equal(state.favorites.value.length, 0)
    assert.equal(state.notes.value.length, 0)
    assert.equal(state.selected.value, undefined)
    assert.equal(state.status.value, '')
    assert.deepEqual(calls, [])
  }
})

function editGroup({ state, render, press }, label, focus = () => {}) {
  press(`重命名分组「${label}」`)
  const { inputs, buttons } = render()
  assert.equal(inputs.length, 1)
  const [input] = inputs
  assert.equal(input.value, label)
  assert.equal(input.maxlength, wall.VISITOR_WALL_FAVORITE_GROUP_NAME_LIMIT)
  state.renameInput.value = { value: label, focus }
  const currentTarget = state.renameInput.value
  return {
    type(value) { currentTarget.value = value; input.onInput({ type: 'input', currentTarget }) },
    start() { input.onCompositionstart({ type: 'compositionstart', currentTarget }) },
    end() { input.onCompositionend({ type: 'compositionend', currentTarget }) },
    save: buttons.get('保存名称').onClick,
    cancel: buttons.get('取消').onClick,
  }
}

test('one editor renames empty and populated groups without changing favorites, order or scene state', () => {
  const storageAccess = []
  const fixture = savedWall({ storageAccess })
  const { state, first, middle, last, render, assign, press, calls } = fixture
  assert.doesNotMatch(render().text, /重命名分组/)
  const group = wall.VISITOR_WALL_FAVORITE_GROUPS[1]
  press('陪伴 0')
  const empty = editGroup(fixture, '陪伴')
  empty.type('  一起  玩耍  ')
  empty.save(click)
  assert.match(render().text, /「一起 玩耍」还没有收藏/)
  assert.equal(state.favoriteFilter.value, group)
  press('全部 3')
  for (const card of [first, last]) assign(card, '一起 玩耍').onClick(click)
  press('一起 玩耍 2')
  const rows = state.favoriteRows.value, selected = state.selected.value
  const edit = editGroup(fixture, '一起 玩耍')
  edit.type('午后')
  edit.save(click)
  assert.equal(render().inputs.length, 0)
  assert.equal(render().buttons.get('午后 2')['aria-pressed'], true)
  assert.equal(assign(first, '午后')['aria-pressed'], true)
  assert.equal(state.favoriteRows.value, rows)
  assert.equal(state.selected.value, selected)
  assert.deepEqual([...state.favorites.value], [first, middle, last])
  assert.ok(state.visibleFavorites.value.every(row => row.group === group))
  assert.equal(group.label, '陪伴')
  press('未分组 1')
  const ungrouped = editGroup(fixture, '未分组')
  ungrouped.type('私藏')
  ungrouped.save(click)
  press('换一张')
  const card = state.feature.value.card
  press(`预览「${card.label}」`)
  press(`收藏「${card.label}」`)
  assert.match(state.status.value, /可在「私藏」中查看/)
  assert.equal(render().buttons.get('私藏 2')['aria-pressed'], true)
  assert.equal(state.notes.value.length, 0)
  assert.deepEqual(calls, [])
  assert.deepEqual(storageAccess, [])
})

test('invalid, duplicate and reserved names leave the draft editable and the original filter intact', () => {
  const fixture = savedWall()
  fixture.press('未分组 3')
  const edit = editGroup(fixture, '未分组')
  const limit = wall.VISITOR_WALL_FAVORITE_GROUP_NAME_LIMIT
  for (const name of ['  ', 'a\0b', '长'.repeat(limit + 1), ' 陪伴 ', '全部']) {
    edit.type(name)
    edit.save(click)
    const { inputs, buttons, text } = fixture.render()
    assert.equal(inputs[0].value, name)
    assert.equal(inputs[0]['aria-invalid'], true)
    assert.equal(inputs[0]['aria-describedby'], 'wall-test-group-error')
    assert.match(text, /请输入|已在使用/)
    assert.equal(buttons.get('未分组 3')['aria-pressed'], true)
  }
  edit.type('好'.repeat(limit))
  assert.equal(fixture.render().inputs[0]['aria-invalid'], false)
  edit.save(click)
  assert.ok(fixture.render().buttons.has(`${'好'.repeat(limit)} 3`))
})

test('editing needs trusted visible clicks, respects composition and restores focus after explicit save', async () => {
  const fixture = savedWall()
  const { state, doc, render, press, events, calls } = fixture
  press('未分组 3')
  function rejected(action) {
    for (const event of [null, { ...click, isTrusted: false }, { ...click, type: 'keydown' }, { ...click, isComposing: true }, { ...click, keyCode: 229 }]) action(event)
    doc.hidden = true; action(click); doc.hidden = false
    state.panel.value.open = false; action(click); state.panel.value.open = true
  }
  rejected(render().buttons.get('重命名分组「未分组」').onClick)
  assert.equal(render().inputs.length, 0)
  const focus = []
  const edit = editGroup(fixture, '未分组', () => focus.push('input'))
  await vue.nextTick()
  assert.deepEqual(focus, ['input'])
  edit.type('草稿')
  rejected(edit.save)
  rejected(edit.cancel)
  edit.start()
  edit.type('珍藏')
  edit.save(click); edit.cancel(click); press('陪伴 0'); press('只贴纸条')
  for (const key of ['Enter', 'Escape']) {
    const event = { key, stopPropagation() {}, preventDefault() { this.prevented = true } }
    state.keydown(event)
    assert.ok(event.prevented)
  }
  assert.equal(render().inputs[0].value, '草稿')
  assert.deepEqual(events, [])
  edit.end()
  assert.equal(render().inputs[0].value, '珍藏')
  state.renameButton.value = { focus: () => focus.push('button') }
  edit.save(click)
  await vue.nextTick()
  assert.deepEqual(focus, ['input', 'button'])
  assert.ok(render().buttons.has('珍藏 3'))
  assert.equal(state.notes.value.length, 0)
  assert.deepEqual(calls, [])
})

test('retired input, save and cancel handlers cannot affect a new edit of the same or another group', () => {
  const fixture = savedWall()
  const { press, first, render, assign } = fixture
  press('未分组 3')
  const old = editGroup(fixture, '未分组')
  old.type('丢弃')
  old.cancel(click)
  const reopened = editGroup(fixture, '未分组')
  reopened.type('新稿')
  old.type('旧稿'); old.save(click); old.cancel(click)
  assert.equal(render().inputs[0].value, '新稿')
  press('祝福 0')
  assert.equal(render().inputs.length, 0)
  const other = editGroup(fixture, '祝福')
  other.type('新祝福')
  reopened.save(click); reopened.cancel(click)
  assert.equal(render().inputs[0].value, '新祝福')
  press('未分组 3')
  editGroup(fixture, '未分组')
  press(`预览收藏「${first.label}」`)
  assert.equal(render().inputs.length, 0)
  editGroup(fixture, '未分组')
  assign(first, '陪伴').onClick(click)
  assert.equal(render().inputs.length, 0)
  assert.equal(render().buttons.get('未分组 2')['aria-pressed'], true)
})

test('close, background and unmount clear names, drafts and queued focus', async () => {
  for (const reason of ['close', 'hide', 'unmount']) {
    const fixture = savedWall()
    const { state, press, doc, listeners, unmount, calls } = fixture
    press('未分组 3')
    const edit = editGroup(fixture, '未分组')
    edit.type('私藏'); edit.save(click)
    const stale = editGroup(fixture, '私藏', () => assert.fail('late focus'))
    stale.type('草稿')
    if (reason === 'hide') { doc.hidden = true; listeners.get('visibilitychange')(); doc.hidden = false }
    else if (reason === 'unmount') unmount()
    else state.close()
    await vue.nextTick()
    stale.type('重放'); stale.save(click); stale.cancel(click)
    assert.equal(state.renameEdit.value, null)
    assert.deepEqual(state.favoriteGroupNames.value, wall.createVisitorWallFavoriteGroupNames())
    assert.equal(state.favoriteRows.value.length, 0)
    assert.equal(state.status.value, '')
    assert.deepEqual(calls, [])
  }
})

function assertGroupOrder({ state, render }, names) {
  const { buttons, named } = render()
  const filters = [...buttons].filter(([, button]) => button['data-filter'])
  assert.deepEqual(filters.map(([label]) => label.replace(/ \d+$/, '')), ['全部', ...names])
  assert.deepEqual(filters.map(([, button]) => button['data-filter']), ['all', ...state.favoriteGroups.value.map(group => group.id)])
  assert.deepEqual([...named.keys()].filter(name => name.startsWith('将「')),
    [...state.visibleFavorites.value].flatMap(({ card }) => names.map(name => `将「${card.label}」移到「${name}」`)))
}

test('moving the renamed default group keeps all first, card order, assignments and the default for new saves', () => {
  const storageAccess = []
  const fixture = savedWall({ storageAccess })
  const { state, first, middle, last, press, render, assign, control, calls } = fixture
  const [none, company, play, wishes] = wall.VISITOR_WALL_FAVORITE_GROUPS
  assertGroupOrder(fixture, ['未分组', '陪伴', '玩耍', '祝福'])
  assert.ok(!render().buttons.has('下移分组') && !render().buttons.has('上移分组'))
  control('上移', last).onClick(click)
  assign(first, '陪伴').onClick(click)
  press('未分组 2')
  const edit = editGroup(fixture, '未分组')
  edit.type('随手收'); edit.save(click)
  const rows = state.favoriteRows.value, preview = state.selected.value
  assert.equal(render().named.get('上移分组「随手收」').disabled, true)
  press('上移分组')
  assert.equal(state.selected.value, preview)
  assert.equal(state.favoriteGroups.value, wall.VISITOR_WALL_FAVORITE_GROUPS)
  for (let position = 2; position <= 4; position++) {
    assert.equal(render().named.get('下移分组「随手收」').disabled, false)
    press('下移分组')
    assert.equal(state.status.value, `分组「随手收」已移至第 ${position} 位。`)
    assert.equal(state.favoriteGroups.value[position - 1], none)
    assert.equal(render().buttons.get('随手收 2')['aria-pressed'], true)
  }
  const order = state.favoriteGroups.value
  assert.ok(Object.isFrozen(order))
  assert.deepEqual([...order], [company, play, wishes, none])
  assert.equal(render().named.get('下移分组「随手收」').disabled, true)
  press('下移分组')
  assert.equal(state.favoriteGroups.value, order)
  assert.equal(state.favoriteFilter.value, none)
  assert.equal(state.favoriteRows.value, rows)
  assert.equal(state.selected.value.card, last)
  assertGroupOrder(fixture, ['陪伴', '玩耍', '祝福', '随手收'])
  press('全部 3')
  assertGroupOrder(fixture, ['陪伴', '玩耍', '祝福', '随手收'])
  assert.equal(assign(first, '陪伴')['aria-pressed'], true)
  press('换一张')
  const card = state.feature.value.card
  press(`预览「${card.label}」`); press(`收藏「${card.label}」`)
  assert.equal(state.favoriteRows.value.at(-1).group, none)
  assert.equal(assign(card, '随手收')['aria-pressed'], true)
  assert.deepEqual([...state.favorites.value], [first, last, middle, card])
  assert.equal(state.notes.value.length, 0)
  assert.deepEqual(calls, [])
  assert.deepEqual(storageAccess, [])
})

test('an empty group can move and be renamed before receiving cards in its new position', () => {
  const fixture = savedWall()
  const { state, first, press, render, assign } = fixture
  press('祝福 0')
  press('上移分组')
  const edit = editGroup(fixture, '祝福')
  edit.type('许愿'); edit.save(click)
  press('上移分组')
  assert.match(render().text, /「许愿」还没有收藏/)
  assert.equal(state.favoriteFilter.value, wall.VISITOR_WALL_FAVORITE_GROUPS[3])
  assertGroupOrder(fixture, ['未分组', '许愿', '陪伴', '玩耍'])
  press('全部 3')
  assertGroupOrder(fixture, ['未分组', '许愿', '陪伴', '玩耍'])
  assign(first, '许愿').onClick(click)
  press('许愿 1')
  assert.equal(state.visibleFavorites.value[0].card, first)
  assert.equal(assign(first, '许愿')['aria-pressed'], true)
})

test('group moves require fresh visible trusted clicks and retire old row, posting, greeting and edit controls', () => {
  const fixture = savedWall()
  const { state, render, press, doc, calls, first, last, assign, control } = fixture
  press('未分组 3')
  const move = () => render().buttons.get('下移分组').onClick
  const stale = move()
  const original = state.favoriteGroups.value
  for (const event of [null, { ...click, type: 'keydown' }, { ...click, isTrusted: false }, { ...click, isTrusted: 1 },
    { ...click, isComposing: true }, { ...click, keyCode: 229 }]) stale(event)
  doc.hidden = true; stale(click); doc.hidden = false
  state.panel.value.open = false; stale(click); state.panel.value.open = true
  state.moveGroupClick('remove')(click)
  const edit = editGroup(fixture, '未分组')
  assert.ok(!render().buttons.has('下移分组'))
  edit.start(); stale(click); edit.end()
  state.moveGroupClick('down')(click)
  edit.cancel(click); stale(click)
  const previous = move()
  press('陪伴 0'); press('未分组 3'); previous(click)
  const beforePreview = move()
  press(`预览收藏「${last.label}」`); beforePreview(click)
  assert.equal(state.favoriteGroups.value, original)
  const { buttons } = render()
  const rows = state.favoriteRows.value, preview = state.selected.value, deck = state.feature.value
  const actions = [move(), buttons.get('重命名分组「未分组」').onClick, buttons.get('全部 3').onClick,
    assign(first, '陪伴').onClick, control('移除', last).onClick, buttons.get(`预览收藏「${first.label}」`).onClick,
    buttons.get(`取消收藏「${last.label}」`).onClick, buttons.get('只贴纸条').onClick,
    buttons.get(`贴上并招呼麦麦 · ${state.greeting.value}`).onClick]
  actions[0](click)
  const selected = state.selected.value
  assert.notEqual(selected, preview)
  for (const act of actions) act(click)
  assertGroupOrder(fixture, ['陪伴', '未分组', '玩耍', '祝福'])
  assert.equal(state.renameEdit.value, null)
  assert.equal(state.favoriteFilter.value, original[0])
  assert.equal(state.favoriteRows.value, rows)
  assert.equal(state.selected.value, selected)
  assert.equal(state.feature.value, deck)
  assert.equal(state.notes.value.length, 0)
  assert.deepEqual(calls, [])
})

test('group move focus stays on the control or active filter at an end, without overriding newer focus', async () => {
  const { doc, state, render, press } = savedWall()
  const focused = []
  state.panel.value.querySelector = selector => ({ focus: () => focused.push(selector) })
  function activate(action, disabled) {
    const button = { isConnected: true, disabled: false, focus: () => focused.push('same button') }
    doc.activeElement = button
    render().buttons.get(action).onClick({ ...click, currentTarget: button })
    button.disabled = disabled
    if (disabled) doc.activeElement = doc.body
  }
  press('未分组 3')
  activate('下移分组', false)
  await vue.nextTick()
  activate('上移分组', true)
  await vue.nextTick()
  press('陪伴 0')
  activate('上移分组', true)
  doc.activeElement = { isConnected: true }
  await vue.nextTick()
  assert.deepEqual(focused, ['same button', '[data-filter][aria-pressed="true"]'])
})

test('closing, hiding and unmounting reset group order and retire pending group focus and moves', async () => {
  for (const reason of ['close', 'hide', 'unmount']) {
    const { state, render, press, doc, listeners, unmount, opener } = savedWall()
    press('陪伴 0')
    state.panel.value.querySelector = () => assert.fail('late group focus')
    const button = { isConnected: false }
    doc.activeElement = button
    render().buttons.get('上移分组').onClick({ ...click, currentTarget: button })
    const stale = render().buttons.get('下移分组').onClick
    assert.equal(state.favoriteGroups.value[0].id, 'company')
    assertGroupOrder(savedWall(), ['未分组', '陪伴', '玩耍', '祝福'])
    if (reason === 'hide') { doc.hidden = true; listeners.get('visibilitychange')(); doc.hidden = false }
    else if (reason === 'unmount') unmount()
    else state.close()
    await vue.nextTick()
    stale(click)
    assert.equal(state.favoriteGroups.value, wall.VISITOR_WALL_FAVORITE_GROUPS)
    assert.equal(state.favoriteFilter.value, null)
    assert.equal(state.status.value, '')
    assert.equal(opener.focused, true)
  }
})

test('only the fixed group objects and saved originals can change immutable favorite rows', () => {
  const { state, first, last, render, assign } = savedWall()
  const groups = wall.VISITOR_WALL_FAVORITE_GROUPS
  assert.deepEqual(groups.map(group => group.label), ['未分组', '陪伴', '玩耍', '祝福'])
  assert.equal(new Set(groups.map(group => group.id)).size, groups.length)
  assert.ok(Object.isFrozen(groups))
  const initial = state.favoriteRows.value
  assert.ok(Object.isFrozen(initial) && initial.every(row => Object.isFrozen(row) && row.group === groups[0]))
  for (const group of groups) {
    assert.ok(Object.isFrozen(group) && wall.isVisitorWallFavoriteGroup(group))
    for (const invalid of [undefined, false, 1, 'all', '__proto__', group.id, group.label, [group], { ...group }, { ...group, label: 'custom' }]) {
      assert.equal(wall.isVisitorWallFavoriteGroup(invalid), false)
      state.groupFavoriteClick(first, invalid)(click)
      state.filterFavoritesClick(invalid)(click)
    }
  }
  state.groupFavoriteClick(first, null)(click)
  for (const card of [null, first.id, { ...first }, ...cards, wall.nextVisitorWallFeature(state.feature.value).card]) {
    state.groupFavoriteClick(card, groups[1])(click)
  }
  assign(first, '未分组').onClick(click)
  assert.equal(state.favoriteRows.value, initial)
  assert.equal(state.favoriteFilter.value, null)
  assert.equal(state.selected.value.card, last)
  for (const group of [...groups.slice(1), groups[0]]) {
    assign(first, group.label).onClick(click)
    const next = state.favoriteRows.value
    assert.ok(Object.isFrozen(next) && Object.isFrozen(next[0]))
    assert.equal(next[0].card, first)
    assert.equal(next[0].group, group)
    assert.equal(next[1], initial[1])
    assert.equal(initial[0].group, groups[0])
    assert.ok(render().text.includes(`更改分组 · ${group.label}`))
    for (const candidate of groups) assert.equal(assign(first, candidate.label)['aria-pressed'], candidate === group)
  }
})

test('group counts and previews follow global order, filtered controls cannot move or edit hidden neighbors', () => {
  const { state, first, middle, last, press, render, assign, control, calls } = savedWall()
  const visible = () => [...render().buttons.keys()].filter(name => name.startsWith('预览收藏'))
  assert.equal(render().buttons.get('全部 3')['aria-pressed'], true)
  assert.ok(render().buttons.has('未分组 3'))
  assign(first, '陪伴').onClick(click)
  assign(last, '陪伴').onClick(click)
  const down = control('下移', first).onClick
  const before = state.favoriteRows.value
  press('陪伴 2')
  assert.ok(Object.isFrozen(state.visibleFavorites.value))
  assert.equal(render().buttons.get('陪伴 2')['aria-pressed'], true)
  assert.deepEqual(visible(), [first, last].map(card => `预览收藏「${card.label}」`))
  assert.ok(!control('上移', last) && !control('下移', first) && !control('移除', middle))
  assert.ok(render().buttons.has('移除收藏'))
  down(click)
  state.manageFavoriteClick(first, 'down')(click)
  state.manageFavoriteClick(last, 'up')(click)
  state.manageFavoriteClick(middle, 'remove')(click)
  state.favoritePreviewClick(middle)(click)
  state.groupFavoriteClick(middle, state.favoriteFilter.value)(click)
  assert.equal(state.favoriteRows.value, before)
  assert.equal(state.selected.value.card, last)
  press(`预览收藏「${first.label}」`)
  assert.equal(state.selected.value.card, first)
  press('玩耍 0')
  assert.equal(state.selected.value, undefined)
  assert.deepEqual(visible(), [])
  assert.match(render().text, /「玩耍」还没有收藏/)
  press('全部 3')
  down(click)
  assert.equal(state.favoriteRows.value, before)
  control('上移', last).onClick(click)
  control('下移', first).onClick(click)
  press('陪伴 2')
  assert.deepEqual(visible(), [last, first].map(card => `预览收藏「${card.label}」`))
  assign(last, '未分组').onClick(click)
  assert.deepEqual(visible(), [`预览收藏「${first.label}」`])
  assert.ok(render().buttons.has('未分组 2'))
  press(`预览收藏「${first.label}」`)
  assign(first, '祝福').onClick(click)
  assert.match(render().text, /「陪伴」还没有收藏/)
  assert.equal(state.selected.value, undefined)
  press('全部 3')
  assert.deepEqual([...state.favorites.value], [last, first, middle])
  assert.equal(assign(first, '祝福')['aria-pressed'], true)
  assert.equal(state.notes.value.length, 0)
  assert.deepEqual(calls, [])
})

test('both removal paths forget the old assignment and a fresh save appends to ungrouped, even under a filter', () => {
  const { state, first, middle, last, assign, press, render, control, calls } = savedWall()
  for (const removeInList of [false, true]) {
    control('上移', last).onClick(click)
    assert.deepEqual([...state.favorites.value], [first, last, middle])
    assign(last, '祝福').onClick(click)
    press('祝福 1')
    const move = assign(last, '陪伴').onClick
    press(`预览收藏「${last.label}」`)
    if (removeInList) {
      control('移除', last).onClick(click)
      assert.equal(state.selected.value, undefined)
      press(`预览「${last.label}」`)
    } else press(`取消收藏「${last.label}」`)
    assert.match(render().text, /「祝福」还没有收藏/)
    assert.deepEqual([...state.favorites.value], [first, middle])
    press(`收藏「${last.label}」`)
    assert.equal(render().buttons.get('祝福 0')['aria-pressed'], true)
    assert.ok(!control('移除', last))
    press('未分组 3')
    move(click)
    assert.equal(assign(last, '未分组')['aria-pressed'], true)
    assert.deepEqual([...state.favorites.value], [first, middle, last])
    press('全部 3')
  }
  press('未分组 3')
  for (const card of [middle, last, first]) control('移除', card).onClick(click)
  assert.equal(state.favoriteFilter.value, null)
  assert.match(render().text, /还没有收藏/)
  assert.deepEqual(calls, [])
})

test('filter and assignment require fresh trusted clicks and retire all captured actions across group changes', () => {
  const { state, first, middle, last, assign, press, control, render, doc, calls } = savedWall()
  const rows = state.favoriteRows.value, preview = state.selected.value
  const group = assign(first, '陪伴').onClick
  const filter = render().buttons.get('陪伴 0').onClick
  for (const act of [group, filter]) {
    for (const event of [null, { ...click, type: 'keydown' }, { ...click, isTrusted: false }, { ...click, isTrusted: 1 },
      { ...click, isComposing: true }, { ...click, keyCode: 229 }]) act(event)
    doc.hidden = true; act(click); doc.hidden = false
    state.panel.value.open = false; act(click); state.panel.value.open = true
  }
  assert.equal(state.favoriteRows.value, rows)
  assert.equal(state.favoriteFilter.value, null)
  assert.equal(state.selected.value, preview)
  const capture = () => [assign(last, '祝福').onClick, control('移除', last).onClick, render().buttons.get('玩耍 0').onClick,
    render().buttons.get(`预览收藏「${middle.label}」`).onClick, render().buttons.get(`取消收藏「${last.label}」`).onClick,
    render().buttons.get('只贴纸条').onClick, render().buttons.get(`贴上并招呼麦麦 · ${state.greeting.value}`).onClick]
  function replay(actions) {
    const before = state.favoriteRows.value, selected = state.selected.value, current = state.favoriteFilter.value, status = state.status.value
    for (const act of actions) act(click)
    assert.equal(state.favoriteRows.value, before)
    assert.equal(state.selected.value, selected)
    assert.equal(state.favoriteFilter.value, current)
    assert.equal(state.status.value, status)
    assert.equal(state.notes.value.length, 0)
    assert.deepEqual(calls, [])
  }
  const stale = capture()
  group(click)
  assert.notEqual(state.selected.value, preview)
  replay([...stale, group, filter])
  const old = capture()
  press('未分组 2')
  replay(old)
  press('全部 3')
  replay(old)
  const beforePreview = capture()
  press(`预览收藏「${last.label}」`)
  replay(beforePreview)
})

test('all eight favorites can share one group while a full wall, deck and scene stay unchanged', () => {
  const storageAccess = []
  const { state, render, calls, choose } = component({ storageAccess })
  for (const card of cards) choose(card)(click)
  const notes = state.notes.value, posted = JSON.stringify(notes)
  const press = name => render().buttons.get(name).onClick(click)
  const saved = []
  for (let deck = 0; deck < 2; deck++) {
    for (let i = 0; i < 4; i++) {
      const card = state.feature.value.card
      saved.push(card)
      press(`预览「${card.label}」`)
      press(`收藏「${card.label}」`)
      press('换一张')
    }
    if (deck === 0) press('看节日纸条')
  }
  const deck = state.feature.value
  for (const card of saved) render().named.get(`将「${card.label}」移到「玩耍」`).onClick(click)
  press('玩耍 8')
  assert.deepEqual(Array.from(state.visibleFavorites.value, row => row.card), saved)
  assert.equal(state.full.value, true)
  assert.equal(state.feature.value, deck)
  assert.equal(state.notes.value, notes)
  assert.equal(JSON.stringify(notes), posted)
  assert.equal(state.selected.value, undefined)
  press('清空纸条')
  assert.equal(render().buttons.get('玩耍 8')['aria-pressed'], true)
  assert.deepEqual(calls, [])
  assert.deepEqual(storageAccess, [])
})

test('focus stays in the filtered rows, falls back to the active group and respects newer focus', async () => {
  const { doc, state, assign, press, first, middle, last, control } = savedWall()
  const focused = []
  state.panel.value.querySelector = selector => ({ focus: () => focused.push(selector) })
  function activate(action, isConnected = false) {
    const button = { isConnected, focus: () => focused.push('same button') }
    doc.activeElement = button
    action({ ...click, currentTarget: button })
  }
  activate(assign(middle, '玩耍').onClick, true)
  await vue.nextTick()
  press('未分组 2')
  activate(assign(first, '祝福').onClick)
  await vue.nextTick()
  activate(control('移除', last).onClick)
  await vue.nextTick()
  press('祝福 1')
  activate(assign(first, '未分组').onClick)
  doc.activeElement = { isConnected: true }
  await vue.nextTick()
  assert.deepEqual(focused, ['same button', `[data-favorite="${last.id}"]`, '[data-filter][aria-pressed="true"]'])
})

test('close, hide and unmount discard assignments, filters, delayed focus and callbacks', async () => {
  for (const reason of ['close', 'hide', 'unmount']) {
    const { doc, state, calls, assign, first, middle, press, render, listeners, unmount, opener } = savedWall()
    press('未分组 3')
    const button = { isConnected: false }
    doc.activeElement = button
    state.panel.value.querySelector = () => assert.fail('late focus')
    assign(first, '陪伴').onClick({ ...click, currentTarget: button })
    const actions = [assign(middle, '玩耍').onClick, render().buttons.get('陪伴 1').onClick]
    if (reason === 'hide') { doc.hidden = true; listeners.get('visibilitychange')(); doc.hidden = false }
    else if (reason === 'unmount') unmount()
    else state.close()
    await vue.nextTick()
    for (const act of actions) act(click)
    assert.equal(state.favoriteRows.value.length, 0)
    assert.equal(state.visibleFavorites.value.length, 0)
    assert.equal(state.favoriteFilter.value, null)
    assert.equal(state.selected.value, undefined)
    assert.equal(opener.focused, true)
    assert.deepEqual(calls, [])
    assert.ok(savedWall().render().buttons.has('未分组 3'))
  }
})

test('favorite distribution is global, follows group labels and order, and updates for every list edit', () => {
  const fixture = savedWall()
  const { state, first, middle, last, press, assign, control, render } = fixture
  const [none, company, play, wishes] = wall.VISITOR_WALL_FAVORITE_GROUPS
  const distribution = () => state.favoriteGroupDistribution.value
  function expectCounts(expectedOrder, expectedCounts, summary) {
    const current = distribution()
    assert.deepEqual(Array.from(current.groups, ({ group }) => groupLabel(group)), expectedOrder)
    assert.deepEqual(Array.from(current.groups, ({ count }) => count), expectedCounts)
    assert.deepEqual([current.grouped, current.ungrouped, current.populatedGroups, current.emptyGroups], summary)
    assert.equal(current.namedGroupCount, 3)
    assert.match(render().text, new RegExp(`已分组 ${current.grouped} 张 · 未分组 ${current.ungrouped} 张`))
    for (const { group, count } of current.groups) {
      const share = state.favorites.value.length ? Math.round(count / state.favorites.value.length * 100) : 0
      assert.ok(render().listItems.some(item => item.includes(`${groupLabel(group)}${count} 张 · ${share}%`)))
    }
  }
  function groupLabel(group) {
    return state.favoriteGroupNames.value[group.id]
  }

  expectCounts(['未分组', '陪伴', '玩耍', '祝福'], [3, 0, 0, 0], [0, 3, 0, 3])
  assign(first, '陪伴').onClick(click)
  assign(last, '祝福').onClick(click)
  expectCounts(['未分组', '陪伴', '玩耍', '祝福'], [1, 1, 0, 1], [2, 1, 2, 1])
  const beforeSort = distribution()
  control('上移', last).onClick(click)
  assert.deepEqual(state.favorites.value, [first, last, middle])
  assert.deepEqual(distribution().groups.map(({ count }) => count), beforeSort.groups.map(({ count }) => count))

  press('祝福 1')
  assert.equal(state.visibleFavorites.value.length, 1)
  expectCounts(['未分组', '陪伴', '玩耍', '祝福'], [1, 1, 0, 1], [2, 1, 2, 1])
  const rename = editGroup(fixture, '祝福')
  rename.type('心愿')
  rename.save(click)
  press('上移分组')
  expectCounts(['未分组', '陪伴', '心愿', '玩耍'], [1, 1, 1, 0], [2, 1, 2, 1])
  assert.equal(state.favoriteFilter.value, wishes)

  control('移除', last).onClick(click)
  expectCounts(['未分组', '陪伴', '心愿', '玩耍'], [1, 1, 0, 0], [1, 1, 1, 2])
  press(`预览「${last.label}」`)
  press(`收藏「${last.label}」`)
  expectCounts(['未分组', '陪伴', '心愿', '玩耍'], [2, 1, 0, 0], [1, 2, 1, 2])
  press(`取消收藏「${last.label}」`)
  expectCounts(['未分组', '陪伴', '心愿', '玩耍'], [1, 1, 0, 0], [1, 1, 1, 2])
  press(`收藏「${last.label}」`)
  expectCounts(['未分组', '陪伴', '心愿', '玩耍'], [2, 1, 0, 0], [1, 2, 1, 2])
  assert.equal(state.favoriteFilter.value, wishes, 'new saves remain ungrouped and the current filter stays selected')
  assert.equal(state.visibleFavorites.value.length, 0)
  assert.match(render().text, /不随当前筛选变化/)
  assert.equal(state.notes.value.length, 0)
})

test('distribution, group order and names return to an empty canonical state on close, hide and unmount', () => {
  for (const reason of ['close', 'hide', 'unmount']) {
    const fixture = savedWall()
    const { state, first, assign, press, doc, listeners, unmount } = fixture
    assign(first, '陪伴').onClick(click)
    press('陪伴 1')
    const rename = editGroup(fixture, '陪伴')
    rename.type('照看')
    rename.save(click)
    press('上移分组')
    if (reason === 'hide') { doc.hidden = true; listeners.get('visibilitychange')(); doc.hidden = false }
    else if (reason === 'unmount') unmount()
    else state.close()
    const current = state.favoriteGroupDistribution.value
    assert.deepEqual(current.groups.map(({ group }) => state.favoriteGroupNames.value[group.id]), ['未分组', '陪伴', '玩耍', '祝福'])
    assert.deepEqual(current.groups.map(({ count }) => count), [0, 0, 0, 0])
    assert.deepEqual([current.grouped, current.ungrouped, current.populatedGroups, current.emptyGroups], [0, 0, 0, 3])
    assert.equal(state.favorites.value.length, 0)
  }
})

test('group comparison renders every canonical group in display order with deterministic global shares and percentage-point deltas', () => {
  const fixture = component()
  const { state, render, doc, listeners } = fixture
  const press = label => render().buttons.get(label).onClick(click)
  const baseline = () => render().selects.find(props => props['data-favorite-trend-baseline'] !== undefined)
  const table = () => render().tables.find(({ props }) => props['data-favorite-group-comparison'] !== undefined)
  const textOf = node => typeof node === 'string' ? node : !node ? '' : Array.isArray(node.children)
    ? node.children.map(textOf).join('') : node.children ?? node.text ?? ''
  const rows = () => {
    const found = []
    const visit = node => { if (!node || typeof node === 'string') return; if (node.type === 'tr') found.push(node); else node.children?.forEach(visit) }
    visit(table().node.children.find(node => node?.type === 'tbody'))
    return found
  }
  const expectedRows = expected => assert.deepEqual(rows().map(row => [row.props['data-favorite-comparison-group'], ...row.children.slice(0, 5).map(textOf)]), expected)
  const canonical = wall.VISITOR_WALL_FAVORITE_GROUPS
  assert.ok(table())
  assert.match(table().text, /全部收藏的分组占比净比较/, 'the native table includes its accessible caption')
  assert.equal(table().node.props['aria-describedby'], 'wall-test-favorite-share-note')
  expectedRows([['none', '未分组', '0', '0', '0.0%', '0.0'], ['company', '陪伴', '0', '0', '0.0%', '0.0'],
    ['play', '玩耍', '0', '0', '0.0%', '0.0'], ['wishes', '祝福', '0', '0', '0.0%', '0.0']])
  assert.match(render().text, /比较起点全部 0 张、当前全部 0 张.*总数为 0 时该侧占比按 0% 计.*百分点差/)
  assert.equal(render().selects.some(props => props['data-favorite-trend-baseline'] !== undefined), false,
    'the baseline selector is omitted until at least two actual samples exist')
  assert.equal(render().text.includes('实时时间线'), false)

  const save = () => {
    const card = state.feature.value.card
    press(`预览「${card.label}」`); press(`收藏「${card.label}」`)
    return card
  }
  const first = save()
  expectedRows([['none', '未分组', '0', '1', '100.0%', '+100.0'], ['company', '陪伴', '0', '0', '0.0%', '0.0'],
    ['play', '玩耍', '0', '0', '0.0%', '0.0'], ['wishes', '祝福', '0', '0', '0.0%', '0.0']])
  assert.match(render().text, /比较起点全部 0 张、当前全部 1 张/)
  press('换一张')
  const second = save()
  render().named.get(`将「${second.label}」移到「陪伴」`).onClick(click)
  press('换一张')
  const third = save()
  render().named.get(`将「${third.label}」移到「玩耍」`).onClick(click)
  state.beginFavoriteTrend()
  // Opening counts: one ungrouped, one company, one play.
  const assign = (card, group) => render().named.get(`将「${card.label}」移到「${group}」`).onClick(click)
  assign(first, '陪伴')
  expectedRows([['none', '未分组', '1', '0', '0.0%', '-33.3'], ['company', '陪伴', '1', '2', '66.7%', '+33.3'],
    ['play', '玩耍', '1', '1', '33.3%', '0.0'], ['wishes', '祝福', '0', '0', '0.0%', '0.0']])
  assert.match(render().text, /比较起点全部 3 张、当前全部 3 张/)
  assert.match(render().text, /比较起点：打开时样本；当前为最新留存样本/)
  assert.equal(baseline().value, 0)
  assign(second, '玩耍')
  expectedRows([['none', '未分组', '1', '0', '0.0%', '-33.3'], ['company', '陪伴', '1', '1', '33.3%', '0.0'],
    ['play', '玩耍', '1', '2', '66.7%', '+33.3'], ['wishes', '祝福', '0', '0', '0.0%', '0.0']])
  assign(third, '未分组')
  expectedRows([['none', '未分组', '1', '1', '33.3%', '0.0'], ['company', '陪伴', '1', '1', '33.3%', '0.0'],
    ['play', '玩耍', '1', '1', '33.3%', '0.0'], ['wishes', '祝福', '0', '0', '0.0%', '0.0']])

  press('陪伴 1')
  const rename = editGroup({ ...fixture, press }, '陪伴'); rename.type('  一起  玩耍  '); rename.save(click)
  press('上移分组')
  expectedRows([['company', '一起 玩耍', '1', '1', '33.3%', '0.0'], ['none', '未分组', '1', '1', '33.3%', '0.0'],
    ['play', '玩耍', '1', '1', '33.3%', '0.0'], ['wishes', '祝福', '0', '0', '0.0%', '0.0']])
  assert.equal(table().node.props['aria-describedby'], 'wall-test-favorite-share-note')
  assert.equal(state.favoriteTrendSnapshots.value.length, 4, 'filter, rename and reorder do not append count snapshots')
  const remove = render().named.get(`移除收藏「${first.label}」`)
  remove.onClick(click)
  expectedRows([['company', '一起 玩耍', '1', '0', '0.0%', '-33.3'], ['none', '未分组', '1', '1', '50.0%', '+16.7'],
    ['play', '玩耍', '1', '1', '50.0%', '+16.7'], ['wishes', '祝福', '0', '0', '0.0%', '0.0']])
  press('换一张')
  const readded = state.feature.value.card
  press(`预览「${readded.label}」`); press(`收藏「${readded.label}」`)
  expectedRows([['company', '一起 玩耍', '1', '0', '0.0%', '-33.3'], ['none', '未分组', '1', '2', '66.7%', '+33.3'],
    ['play', '玩耍', '1', '1', '33.3%', '0.0'], ['wishes', '祝福', '0', '0', '0.0%', '0.0']])
  assert.equal(state.favoriteRows.value.find(row => row.card === readded).group, canonical[0], 're-add uses canonical ungrouped assignment')
  assert.equal(state.favoriteTrendSnapshots.value.at(-1).total, 3)
  assert.ok(Object.isFrozen(state.favoriteTrendSnapshots.value.at(-1)))
  assert.equal(state.notes.value.length, 0)

  for (const reason of ['hide', 'close', 'unmount']) {
    const current = reason === 'hide' ? component() : fixture
    if (reason === 'hide') {
      const card = current.state.feature.value.card
      current.render().buttons.get(`预览「${card.label}」`).onClick(click)
      current.render().buttons.get(`收藏「${card.label}」`).onClick(click)
    }
    if (reason === 'hide') { current.doc.hidden = true; current.listeners.get('visibilitychange')(); current.doc.hidden = false }
    else if (reason === 'close') current.state.close()
    else current.unmount()
    assert.deepEqual(JSON.parse(JSON.stringify(current.state.favoriteGroupTrend.value.total)), { from: 0, to: 0, delta: 0 }, `${reason} retires aggregate comparison`)
    assert.deepEqual(Array.from(current.state.favoriteTrendSnapshots.value), [])
    if (reason !== 'unmount') assert.equal(current.state.favoriteRows.value.length, 0)
  }
  fixture.unmount()
})

test('favorite trend compares actual canonical count changes, ignores presentation edits, and clears with its dialog', () => {
  const fixture = component()
  const { state, render } = fixture
  const press = label => render().buttons.get(label).onClick(click)
  const snapshotTrend = () => Array.from(state.favoriteGroupTrend.value.groups, ({ group, from, to, delta }) => [group.id, from, to, delta])
  const totalTrend = () => [state.favoriteGroupTrend.value.total.from, state.favoriteGroupTrend.value.total.to, state.favoriteGroupTrend.value.total.delta]
  assert.equal(state.favoriteGroupTrend.value.changed, false)
  assert.match(render().text, /各组与总计均无净变化，当前没有收藏/)
  assert.deepEqual(snapshotTrend(), [['none', 0, 0, 0], ['company', 0, 0, 0], ['play', 0, 0, 0], ['wishes', 0, 0, 0]])
  assert.deepEqual(totalTrend(), [0, 0, 0])

  const card = state.feature.value.card
  press(`预览「${card.label}」`)
  press(`收藏「${card.label}」`)
  assert.deepEqual(snapshotTrend(), [['none', 0, 1, 1], ['company', 0, 0, 0], ['play', 0, 0, 0], ['wishes', 0, 0, 0]])
  assert.deepEqual(totalTrend(), [0, 1, 1])
  render().named.get(`将「${card.label}」移到「陪伴」`).onClick(click)
  assert.deepEqual(snapshotTrend(), [['none', 0, 0, 0], ['company', 0, 1, 1], ['play', 0, 0, 0], ['wishes', 0, 0, 0]])
  assert.deepEqual(totalTrend(), [0, 1, 1])

  const beforePresentationEdits = snapshotTrend()
  press('陪伴 1')
  const rename = editGroup({ ...fixture, press }, '陪伴')
  rename.type('照看')
  rename.save(click)
  press('下移分组')
  assert.deepEqual(snapshotTrend(), beforePresentationEdits)
  assert.match(render().text, /固定分组身份统计，筛选、改名或调整顺序不计变化/)

  render().named.get(`移除收藏「${card.label}」`).onClick(click)
  assert.deepEqual(snapshotTrend(), [['none', 0, 0, 0], ['company', 0, 0, 0], ['play', 0, 0, 0], ['wishes', 0, 0, 0]])
  assert.deepEqual(totalTrend(), [0, 0, 0])
  assert.equal(state.favoriteGroupTrend.value.changed, false, 'a full add/move/remove cycle nets to zero')
  assert.deepEqual(Array.from(state.favoriteTrendSnapshots.value.at(-1).counts), [0, 0, 0, 0])
  assert.equal(state.favoriteTrendSnapshots.value.at(-1).total, 0)

  press('换一张')
  const second = state.feature.value.card
  press(`预览「${second.label}」`)
  press(`收藏「${second.label}」`)
  press('换一张')
  const third = state.feature.value.card
  press(`预览「${third.label}」`)
  press(`收藏「${third.label}」`)
  press('全部 2')
  const beforeCardSort = snapshotTrend()
  render().named.get(`上移收藏「${second.label}」`).onClick(click)
  assert.deepEqual(snapshotTrend(), beforeCardSort, 'reordering favorite cards is not a count change')
  render().named.get(`移除收藏「${second.label}」`).onClick(click)
  assert.deepEqual(snapshotTrend(), [['none', 0, 1, 1], ['company', 0, 0, 0], ['play', 0, 0, 0], ['wishes', 0, 0, 0]])
  assert.deepEqual(totalTrend(), [0, 1, 1], 'removal records the actual current count')
  render().named.get(`移除收藏「${third.label}」`).onClick(click)
  assert.deepEqual(totalTrend(), [0, 0, 0])

  for (let i = 0; i < 8; i++) {
    const pick = state.feature.value.card
    press(`预览「${pick.label}」`)
    press(`收藏「${pick.label}」`)
    press(`取消收藏「${pick.label}」`)
  }
  assert.equal(state.favoriteTrendSnapshots.value.length, 24, 'count-only snapshots stay bounded')
  assert.equal(state.favoriteTrendSnapshots.value[0].total, 0, 'the initial empty state is retained as the range start')
  assert.deepEqual(Array.from(state.favoriteTrendSnapshots.value[0].counts), [0, 0, 0, 0])
  assert.ok(state.favoriteTrendSnapshots.value.every(snapshot => Object.keys(snapshot).sort().join(',') === 'counts,total'
    && snapshot.counts.every(count => Number.isInteger(count)) && snapshot.counts.length === 4))

  const trendButton = () => render().buttons.get('清除旧样本，仅保留最新')
  assert.ok(trendButton(), 'history management is available only when more than one sample exists')
  const staleClear = trendButton().onClick
  const samplesBeforeTrim = state.favoriteTrendSnapshots.value
  render().selects.find(props => props['data-favorite-trend-baseline'] !== undefined)
    .onChange({ type: 'change', isTrusted: true, target: { value: '3' } })
  assert.equal(state.favoriteGroupTrend.value.baselineIndex, 3)
  trendButton().onClick(click)
  const retainedStart = state.favoriteTrendSnapshots.value[0]
  assert.equal(state.favoriteTrendSnapshots.value.length, 1)
  assert.equal(state.favoriteTrendSnapshots.value[0], samplesBeforeTrim.at(-1))
  assert.equal(state.selectedFavoriteTrendBaseline.value, undefined, 'clearing samples resets the selected baseline')
  assert.equal(state.favoriteGroupTrend.value.baselineIndex, 0)
  assert.equal(state.favoriteGroupTrend.value.baselineLabel, '清理后起点')
  assert.equal(trendButton(), undefined, 'the clear action disappears when only the retained current sample remains')
  assert.match(render().text, /已清除旧收藏数量样本，仅保留最新样本/)
  assert.match(render().text, /清理时的最新样本作为新起点/)
  assert.equal(state.favoriteTrendSnapshots.value[0], samplesBeforeTrim.at(-1))

  render().buttons.get('换一张').onClick(click)
  const afterTrim = saveFeatured(fixture)
  assert.equal(state.favoriteGroupTrend.value.total.delta, 1, 'subsequent samples compare against the retained latest sample')
  assert.equal(state.favoriteGroupTrend.value.baselineLabel, '清理后起点')
  staleClear(click)
  assert.equal(state.favoriteTrendSnapshots.value.length, 2, 'detached management actions cannot clear later samples')
  assert.equal(state.favoriteTrendSnapshots.value[0], retainedStart)
  render().named.get(`移除收藏「${afterTrim.label}」`).onClick(click)
  for (let i = 0; i < 12; i++) {
    render().buttons.get('换一张').onClick(click)
    const candidate = saveFeatured(fixture)
    render().named.get(`移除收藏「${candidate.label}」`).onClick(click)
  }
  assert.equal(state.favoriteTrendSnapshots.value.length, 24, 'managed ranges remain within the original 24-sample cap')
  assert.equal(state.favoriteTrendSnapshots.value[0], retainedStart, 'new samples retain the managed opening sample at the cap')
  assert.equal(state.favoriteTrendSnapshots.value.at(-1).total, 0)
  assert.equal(state.favoriteGroupTrend.value.baselineLabel, '清理后起点')

  for (const reason of ['close', 'hide', 'unmount']) {
    const current = reason === 'close' ? fixture : component()
    if (reason !== 'close') {
      const pick = current.state.feature.value.card
      current.render().buttons.get(`预览「${pick.label}」`).onClick(click)
      current.render().buttons.get(`收藏「${pick.label}」`).onClick(click)
      assert.equal(current.state.favoriteTrendSnapshots.value.length, 2)
    }
    if (reason === 'hide') { current.doc.hidden = true; current.listeners.get('visibilitychange')(); current.doc.hidden = false }
    else if (reason === 'unmount') current.unmount()
    else current.state.close()
    assert.deepEqual(Array.from(current.state.favoriteTrendSnapshots.value), [], `${reason} retires snapshots`)
    assert.deepEqual([current.state.favoriteGroupTrend.value.total.from, current.state.favoriteGroupTrend.value.total.to,
      current.state.favoriteGroupTrend.value.total.delta], [0, 0, 0])
  }
})

function retainedRows(fixture) {
  const value = fixture.state.favoriteRetainedTrend.value
  return Array.from(value.groups, row => [row.group.id, row.min, row.max, row.from, row.to, row.delta])
}
function retainedTotal(fixture) {
  const row = fixture.state.favoriteRetainedTrend.value.total
  return [row.min, row.max, row.from, row.to, row.delta]
}
function saveFeatured(fixture) {
  const card = fixture.state.feature.value.card
  fixture.render().buttons.get(`预览「${card.label}」`).onClick(click)
  fixture.render().buttons.get(`收藏「${card.label}」`).onClick(click)
  return card
}

test('group trend baseline uses only retained samples and recalculates fixed-group count and share deltas', () => {
  const fixture = component()
  const { state, render } = fixture
  const trend = () => state.favoriteGroupTrend.value
  const baseline = () => render().selects.find(props => props['data-favorite-trend-baseline'] !== undefined)
  const save = () => saveFeatured(fixture)
  const select = (index, event = { type: 'change', isTrusted: true, target: { value: String(index) } }) => {
    const current = baseline()
    current.onChange(event)
  }
  const first = save()
  assert.equal(trend().baselineIndex, 0)
  assert.deepEqual([trend().total.from, trend().total.to, trend().total.delta], [0, 1, 1])
  const firstSample = state.favoriteTrendSnapshots.value[0]
  render().buttons.get('换一张').onClick(click)
  const second = save()
  assert.equal(baseline().value, 0, 'default start stays on the retained opening sample')
  const secondSample = state.favoriteTrendSnapshots.value.at(-1)
  assert.equal(trend().total.delta, 2)
  select(1)
  assert.equal(state.favoriteGroupTrend.value.baselineIndex, 1)
  assert.deepEqual([trend().total.from, trend().total.to, trend().total.delta], [1, 2, 1])
  assert.deepEqual(trend().groups.map(row => [row.group.id, row.from, row.to, row.delta]), [
    ['none', 1, 2, 1], ['company', 0, 0, 0], ['play', 0, 0, 0], ['wishes', 0, 0, 0],
  ])
  assert.equal(trend().baselineLabel, '留存样本 2')
  assert.match(render().text, /比较起点全部 1 张、当前全部 2 张收藏/)
  const table = () => render().tables.find(({ props }) => props['data-favorite-group-comparison'] !== undefined)
  const textOf = node => typeof node === 'string' ? node : !node ? '' : Array.isArray(node.children) ? node.children.map(textOf).join('') : node.children ?? ''
  const body = () => table().node.children.find(node => node?.type === 'tbody')
  const row = id => {
    let result
    const walk = node => { if (!node || typeof node === 'string') return; if (node.type === 'tr' && node.props['data-favorite-comparison-group'] === id) result = node; else if (Array.isArray(node.children)) node.children.forEach(walk) }
    walk(body()); return result
  }
  assert.deepEqual(Array.from(row('none').children.slice(1), textOf), ['1', '2', '100.0%', '0.0'])
  assert.match(render().text, /比较起点：留存样本 2；当前为最新留存样本/)
  const selectedSamples = state.favoriteTrendSnapshots.value
  select(0, { type: 'change', isTrusted: false, target: { value: '0' } })
  select(0, { type: 'input', isTrusted: true, target: { value: '0' } })
  select(9)
  select('1;alert(1)')
  assert.equal(state.favoriteTrendSnapshots.value, selectedSamples)
  assert.equal(state.favoriteGroupTrend.value.baselineIndex, 1)
  const staleChange = baseline().onChange
  render().buttons.get('换一张').onClick(click)
  const third = save()
  assert.equal(state.favoriteTrendSnapshots.value.at(-1).total, 3)
  staleChange({ type: 'change', isTrusted: true, target: { value: '0' } })
  assert.equal(trend().baselineIndex, 1, 'old select events cannot target a later sample list')
  const expectedBefore = trend().total
  const beforeRows = state.favoriteRows.value
  const beforeGroups = state.favoriteGroups.value
  const current = baseline()
  current.onChange({ type: 'change', isTrusted: true, target: { value: '0' } })
  assert.deepEqual([trend().total.from, trend().total.to, trend().total.delta], [0, 3, 3])
  assert.equal(state.favoriteRows.value, beforeRows)
  assert.equal(state.favoriteGroups.value, beforeGroups)
  assert.ok(first && second && third && firstSample !== secondSample && expectedBefore.delta === 2)
  select(1)
  assert.equal(trend().baselineIndex, 1, 'select a real sample before forcing it out of the retained window')
  render().buttons.get(`取消收藏「${third.label}」`).onClick(click)
  for (let index = 0; index < 24; index++) {
    render().buttons.get(`收藏「${third.label}」`).onClick(click)
    render().buttons.get(`取消收藏「${third.label}」`).onClick(click)
  }
  assert.equal(state.favoriteTrendSnapshots.value.length, 24)
  assert.equal(state.favoriteTrendSnapshots.value[0].total, 0)
  assert.equal(state.favoriteGroupTrend.value.baselineIndex, 0)
  assert.equal(state.favoriteGroupTrend.value.baselineLabel, '打开时样本', 'an evicted selected sample falls back to the opening sample')
  assert.equal(state.favoriteGroupTrend.value.total.delta, 2)
  assert.equal(baseline().value, 0)
  fixture.unmount()
})

test('favorite trend direction filters project retained deltas only and leave totals, samples and exports canonical', () => {
  const fixture = component()
  const { state, render } = fixture
  const first = saveFeatured(fixture)
  render().buttons.get('换一张').onClick(click)
  const second = saveFeatured(fixture)
  const baseline = render().selects.find(props => props['data-favorite-trend-baseline'] !== undefined)
  baseline.onChange({ type: 'change', isTrusted: true, target: { value: '2' } })
  const company = wall.VISITOR_WALL_FAVORITE_GROUPS.find(group => group.id === 'company')
  render().named.get(`将「${first.label}」移到「祝福」`).onClick(click)
  render().named.get(`将「${second.label}」移到「陪伴」`).onClick(click)
  const originalSamples = state.favoriteTrendSnapshots.value
  const originalRows = state.favoriteRows.value
  assert.equal(state.favoriteGroupTrend.value.total.delta, 0)
  const filterBaseline = state.favoriteGroupTrend.value.baselineIndex
  const filterButtons = () => [...render().buttons.values()].filter(props => props['data-favorite-trend-filter'] !== undefined)
  const apply = filter => filterButtons().find(props => props['data-favorite-trend-filter'] === filter).onClick(click)
  const comparison = () => render().tables.find(({ props }) => props['data-favorite-group-comparison'] !== undefined).node
  const tableRows = () => {
    const rows = []
    const walk = node => {
      if (!node || typeof node === 'string') return
      if (node.type === 'tr' && node.props?.['data-favorite-comparison-group']) rows.push(node.props['data-favorite-comparison-group'])
      else if (Array.isArray(node.children)) node.children.forEach(walk)
    }
    walk(comparison())
    return rows
  }
  const totals = () => render().listItems.filter(text => text.startsWith('总计：'))
  const exportClick = render().buttons.get('预览数量比较 JSON').onClick
  exportClick(click)
  const exportPayload = JSON.parse(state.favoriteTrendExportPreview.value.payload ? JSON.stringify(state.favoriteTrendExportPreview.value.payload) : 'null')
  assert.ok(exportPayload)
  for (const [filter, expected, totalShown] of [
    ['up', ['company', 'wishes'], false], ['down', ['none'], false], ['same', ['play'], true],
  ]) {
    apply(filter)
    assert.deepEqual(state.favoriteTrendFilter.value, filter)
    assert.deepEqual(state.visibleFavoriteGroupTrend.value.map(row => row.group.id), expected)
    assert.deepEqual(tableRows(), expected)
    assert.equal(totals().length, totalShown ? 1 : 0)
    assert.equal(filterButtons().find(props => props['data-favorite-trend-filter'] === filter)['aria-pressed'], true)
    assert.equal(state.favoriteTrendSnapshots.value, originalSamples)
    assert.equal(state.favoriteRows.value, originalRows)
    assert.equal(state.favoriteGroupTrend.value.baselineIndex, filterBaseline)
    assert.deepEqual(JSON.parse(JSON.stringify(state.favoriteTrendExportPreview.value.payload)), exportPayload,
      'filtered presentation leaves the captured canonical export payload unchanged')
  }
  const all = () => apply('all')
  const stale = filterButtons().find(props => props['data-favorite-trend-filter'] === 'down').onClick
  all()
  const rejected = state.favoriteTrendFilter.value
  stale({ type: 'click', isTrusted: false })
  assert.equal(state.favoriteTrendFilter.value, rejected)
  const staleAfterMutation = filterButtons().find(props => props['data-favorite-trend-filter'] === 'same').onClick
  state.groupFavoriteClick(first, company)(click)
  const currentFilter = state.favoriteTrendFilter.value
  staleAfterMutation(click)
  assert.equal(state.favoriteTrendFilter.value, currentFilter, 'a previous trend revision cannot replace a later filter')
  fixture.doc.hidden = true
  fixture.listeners.get('visibilitychange')()
  fixture.doc.hidden = false
  assert.equal(state.favoriteTrendFilter.value, 'all', 'closing the private dialog resets its temporary filter')
  assert.deepEqual(Array.from(state.favoriteTrendSnapshots.value), [])
  fixture.unmount()
})

test('retained group comparison reads real bounded samples, separates local group changes from global net change, and is read-only', () => {
  const storageAccess = []
  const fixture = component({ storageAccess })
  const { state, render, calls, events } = fixture
  assert.equal(state.favoriteRetainedTrend.value.count, 1)
  assert.deepEqual(retainedTotal(fixture), [0, 0, 0, 0, 0])
  assert.deepEqual(retainedRows(fixture), [['none', 0, 0, 0, 0, 0], ['company', 0, 0, 0, 0, 0],
    ['play', 0, 0, 0, 0, 0], ['wishes', 0, 0, 0, 0, 0]])
  const first = saveFeatured(fixture)
  assert.deepEqual(retainedTotal(fixture), [0, 1, 0, 1, 1])
  assert.deepEqual(retainedRows(fixture)[0], ['none', 0, 1, 0, 1, 1])
  render().named.get(`将「${first.label}」移到「陪伴」`).onClick(click)
  assert.deepEqual(retainedTotal(fixture), [0, 1, 1, 1, 0], 'a group move is not a global add/remove')
  assert.deepEqual(retainedRows(fixture).slice(0, 2), [['none', 0, 1, 1, 0, -1], ['company', 0, 1, 0, 1, 1]])
  render().buttons.get('换一张').onClick(click)
  const second = saveFeatured(fixture)
  assert.deepEqual(retainedTotal(fixture), [0, 2, 1, 2, 1])
  render().named.get(`将「${second.label}」移到「玩耍」`).onClick(click)
  assert.deepEqual(retainedTotal(fixture), [0, 2, 2, 2, 0])
  assert.deepEqual(retainedRows(fixture)[2], ['play', 0, 1, 0, 1, 1])
  render().named.get(`移除收藏「${first.label}」`).onClick(click)
  assert.deepEqual(retainedTotal(fixture), [0, 2, 2, 1, -1])
  assert.deepEqual(retainedRows(fixture)[1], ['company', 0, 1, 1, 0, -1])
  const before = { rows: state.favoriteRows.value, samples: state.favoriteTrendSnapshots.value,
    selected: state.selected.value, feature: state.feature.value }
  for (let i = 0; i < 5; i++) { retainedRows(fixture); retainedTotal(fixture); render() }
  assert.equal(state.favoriteRows.value, before.rows)
  assert.equal(state.favoriteTrendSnapshots.value, before.samples)
  assert.equal(state.selected.value, before.selected)
  assert.equal(state.feature.value, before.feature)
  assert.deepEqual(storageAccess, [])
  assert.deepEqual(calls, [])
  assert.deepEqual(events, [])
  assert.equal(state.notes.value.length, 0)
  assert.equal(fixture.blobs.length, 0)
  fixture.unmount()
})

test('retained ranges keep canonical identity and ignore filters, labels, ordering, failed and stale actions', () => {
  const fixture = savedWall()
  const { state, first, middle, last, assign, control, render, press } = fixture
  assign(first, '陪伴').onClick(click)
  const before = retainedRows(fixture)
  const total = retainedTotal(fixture)
  const samples = state.favoriteTrendSnapshots.value
  const stale = assign(first, '玩耍').onClick
  control('上移', last).onClick(click)
  assert.equal(state.favoriteTrendSnapshots.value, samples)
  press('陪伴 1')
  const edit = editGroup(fixture, '陪伴')
  edit.start()
  assign(first, '玩耍').onClick({ ...click, isComposing: true })
  edit.end()
  edit.type('新陪伴')
  edit.save(click)
  stale(click)
  press('上移分组')
  assert.deepEqual(retainedRows(fixture).map(row => row[0]), ['company', 'none', 'play', 'wishes'])
  assert.deepEqual(retainedRows(fixture).toSorted((a, b) => a[0].localeCompare(b[0])), before.toSorted((a, b) => a[0].localeCompare(b[0])))
  assert.deepEqual(retainedTotal(fixture), total)
  assert.equal(state.favoriteTrendSnapshots.value, samples)
  assert.equal(state.favoriteRows.value.find(row => row.card === first).group.id, 'company')
  press('全部 3')
  assign(middle, '玩耍').onClick({ ...click, isTrusted: false })
  const old = assign(last, '祝福').onClick
  control('移除', last).onClick(click)
  const afterRemoval = state.favoriteTrendSnapshots.value
  old(click)
  assert.equal(state.favoriteTrendSnapshots.value, afterRemoval)
  assert.match(render().text, /新陪伴/)
  fixture.unmount()
})

test('retained extrema explicitly cover only the kept start plus recent samples when older extrema roll out', () => {
  const fixture = component()
  const { state, render } = fixture
  const first = saveFeatured(fixture)
  render().buttons.get('换一张').onClick(click)
  const second = saveFeatured(fixture)
  assert.equal(retainedTotal(fixture)[1], 2)
  render().named.get(`移除收藏「${first.label}」`).onClick(click)
  render().named.get(`移除收藏「${second.label}」`).onClick(click)
  for (let i = 0; i < 15; i++) {
    saveFeatured(fixture)
    render().buttons.get(`取消收藏「${second.label}」`).onClick(click)
  }
  assert.equal(state.favoriteTrendSnapshots.value.length, 24)
  assert.equal(state.favoriteTrendSnapshots.value[0].total, 0)
  assert.equal(state.favoriteRetainedTrend.value.count, 24)
  assert.deepEqual(retainedTotal(fixture), [0, 1, 1, 0, -1], 'rolled-out peak of two is not falsely called a whole-session maximum')
  assert.deepEqual(retainedRows(fixture)[0], ['none', 0, 1, 1, 0, -1])
  for (const sample of state.favoriteTrendSnapshots.value) {
    assert.deepEqual(Object.keys(sample).sort(), ['counts', 'total'])
    assert.equal(sample.counts.length, 4)
    assert.ok(Object.isFrozen(sample) && Object.isFrozen(sample.counts))
  }
  assert.match(render().text, /保留打开时与最近 23 份/)
  assert.match(render().text, /起点若移出留存范围则回到打开时样本/)
  assert.match(render().text, /旧样本移出或手动清理后可能变化，不是全程极值/)
  assert.match(render().text, /最近两份不是时间区间，不推断频率、次数或累计增减/)
  fixture.unmount()
})

function rangeControl(fixture, key) {
  return fixture.render().selects.find(props => props[`data-favorite-range-${key}`] !== undefined)
}
function selectRange(fixture, key, value) {
  rangeControl(fixture, key).onChange({ type: 'change', isTrusted: true, target: { value: String(value) } })
}
function rangeRows(state) {
  return Array.from(state.favoriteTrendRange.value.rows, row => [row.index, row.count, row.delta, row.gap])
}
function rangeSummary(state) {
  const row = state.favoriteTrendRange.value
  return [row.observations, row.first, row.latest, row.net, row.min, row.max,
    row.increases, row.decreases, row.unchanged, row.increaseTotal, row.decreaseTotal, row.skipped]
}

test('retained range exposes real total and per-group changes even when its endpoints net to zero', t => {
  const storageAccess = []
  const fixture = savedWall({ available: false, storageAccess })
  t.after(() => fixture.unmount())
  const { state, first, middle, assign, control, render, calls } = fixture
  assign(first, '陪伴').onClick(click)
  assign(middle, '玩耍').onClick(click)
  control('移除', first).onClick(click)
  assert.deepEqual(rangeRows(state), [[0, 0, undefined, false], [1, 1, 1, false], [2, 2, 1, false],
    [3, 3, 1, false], [4, 3, 0, false], [5, 3, 0, false], [6, 2, -1, false]])
  assert.deepEqual(rangeSummary(state), [7, 0, 2, 2, 0, 3, 3, 1, 2, 3, 1, 0])
  const samples = state.favoriteTrendSnapshots.value, rows = state.favoriteRows.value
  selectRange(fixture, 'start', 3)
  selectRange(fixture, 'end', 6)
  assert.deepEqual(rangeSummary(state), [4, 3, 2, -1, 2, 3, 0, 1, 2, 0, 1, 0])
  selectRange(fixture, 'group', 'company')
  assert.equal(state.favoriteTrendRangeSelection.value.group, wall.VISITOR_WALL_FAVORITE_GROUPS[1])
  assert.deepEqual(rangeRows(state), [[3, 0, undefined, false], [4, 1, 1, false], [5, 1, 0, false], [6, 0, -1, false]])
  assert.deepEqual(rangeSummary(state), [4, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0])
  assert.match(render().text, /陪伴 · 4 份实际样本.*端点净变化 0.*增加 1 次.*减少 1 次.*不变 1 次/)
  assert.equal(state.favoriteTrendSnapshots.value, samples)
  assert.equal(state.favoriteRows.value, rows)
  assert.equal(state.notes.value.length, 0)
  assert.deepEqual(calls, [])
  assert.deepEqual(storageAccess, [])
  assert.ok(Object.isFrozen(state.favoriteTrendRange.value) && Object.isFrozen(state.favoriteTrendRange.value.rows)
    && state.favoriteTrendRange.value.rows.every(Object.isFrozen))
})

test('retained range pins real endpoints, normalizes reverse selections, and reset restores the following latest range', t => {
  const fixture = component()
  t.after(() => fixture.unmount())
  const { state, render } = fixture
  assert.deepEqual(rangeSummary(state), [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
  saveFeatured(fixture)
  render().buttons.get('换一张').onClick(click)
  saveFeatured(fixture)
  selectRange(fixture, 'start', 1)
  selectRange(fixture, 'end', 0)
  assert.deepEqual([state.favoriteTrendRangeStartIndex.value, state.favoriteTrendRangeEndIndex.value], [0, 1])
  selectRange(fixture, 'start', 1)
  assert.deepEqual(rangeRows(state), [[1, 1, undefined, false]], 'a one-sample range has no invented prior difference')
  const selection = state.favoriteTrendRangeSelection.value
  render().buttons.get('换一张').onClick(click)
  saveFeatured(fixture)
  assert.equal(state.favoriteTrendRangeSelection.value, selection)
  assert.deepEqual(rangeRows(state), [[1, 1, undefined, false]], 'new real samples do not expand a selected range')
  render().buttons.get('重置范围').onClick(click)
  assert.equal(state.favoriteTrendRange.value.observations, 4)
  selectRange(fixture, 'group', 'none')
  render().buttons.get('换一张').onClick(click)
  saveFeatured(fixture)
  assert.equal(state.favoriteTrendRange.value.observations, 5, 'a dimension-only choice retains the default following range')
  assert.equal(state.favoriteTrendRange.value.latest, 4)
  assert.equal(state.selectedFavoriteTrendBaseline.value, undefined)
})

test('range controls reject untrusted, malformed, hidden, IME and stale actions without changing snapshots', t => {
  const fixture = savedWall()
  t.after(() => fixture.unmount())
  const { state, doc, render, press } = fixture
  const invalid = [null, { type: 'input', isTrusted: true, target: { value: '1' } },
    { type: 'change', isTrusted: false, target: { value: '1' } },
    { type: 'change', isTrusted: 1, target: { value: '1' } },
    { type: 'change', isTrusted: true, isComposing: true, target: { value: '1' } },
    { type: 'change', isTrusted: true, keyCode: 229, target: { value: '1' } },
    { type: 'change', isTrusted: true, defaultPrevented: true, target: { value: '1' } },
    { type: 'change', isTrusted: true, target: null },
    ...['-1', '1e0', '1.0', '24', '', 'NaN', {}, 1].map(value => ({ type: 'change', isTrusted: true, target: { value } }))]
  const original = state.favoriteTrendRangeSelection.value, samples = state.favoriteTrendSnapshots.value
  const start = rangeControl(fixture, 'start').onChange
  for (const event of invalid) start(event)
  const change = { type: 'change', isTrusted: true, target: { value: '1' } }
  doc.hidden = true; start(change); doc.hidden = false
  state.panel.value.open = false; start(change); state.panel.value.open = true
  state.favoriteTrendRangeChange('unknown', samples)(change)
  rangeControl(fixture, 'group').onChange({ ...change, target: { value: '__proto__' } })
  assert.equal(state.favoriteTrendRangeSelection.value, original)
  assert.equal(state.favoriteTrendSnapshots.value, samples)
  selectRange(fixture, 'end', 2)
  start(change)
  assert.equal(state.favoriteTrendRangeStartIndex.value, 0, 'a later range selection retires every previous control')
  press('未分组 3')
  const edit = editGroup(fixture, '未分组')
  const beforeIME = rangeControl(fixture, 'start').onChange
  const resetBeforeIME = render().buttons.get('重置范围').onClick
  edit.start(); beforeIME(change); resetBeforeIME(click); edit.end()
  beforeIME(change); resetBeforeIME(click)
  assert.equal(state.favoriteTrendRangeStartIndex.value, 0, 'composition also retires callbacks after it ends')
  edit.type('本次私藏'); edit.save(click)
  const beforeMove = rangeControl(fixture, 'start').onChange
  press('下移分组')
  beforeMove(change)
  assert.equal(state.favoriteTrendRangeStartIndex.value, 0)
  const beforeSample = rangeControl(fixture, 'start').onChange
  press('全部 3')
  fixture.control('移除', fixture.last).onClick(click)
  beforeSample(change)
  assert.equal(state.favoriteTrendRangeStartIndex.value, 0, 'changed real samples retire captured selectors')
  assert.deepEqual(fixture.calls, [])
})

test('bounded range marks the evicted opening gap, excludes it from adjacent statistics and resets after clear', t => {
  const fixture = component()
  t.after(() => fixture.unmount())
  const { state, render } = fixture
  const first = saveFeatured(fixture)
  selectRange(fixture, 'group', 'none')
  selectRange(fixture, 'start', 1)
  const old = rangeControl(fixture, 'end').onChange
  render().buttons.get(`取消收藏「${first.label}」`).onClick(click)
  for (let index = 0; index < 24; index++) {
    saveFeatured(fixture)
    render().buttons.get(`取消收藏「${first.label}」`).onClick(click)
  }
  assert.equal(state.favoriteTrendSnapshots.value.length, 24)
  assert.equal(state.favoriteTrendRangeAutoReset.value, true)
  assert.equal(state.favoriteTrendRangeSelection.value.group, wall.VISITOR_WALL_FAVORITE_GROUPS[0])
  const samples = state.favoriteTrendSnapshots.value
  assert.deepEqual(rangeRows(state), Array.from(samples, (sample, index) => [index, sample.total,
    index <= 1 ? undefined : sample.total - samples[index - 1].total, index === 1]))
  assert.deepEqual(rangeSummary(state), [24, 0, 0, 0, 0, 1, 11, 11, 0, 11, 11, 1])
  assert.match(render().text, /所选样本已移出留存范围/)
  assert.match(render().text, /前序样本已淘汰/)
  assert.match(render().text, /1 处跨已淘汰样本边界，未计作相邻变化/)
  old({ type: 'change', isTrusted: true, target: { value: '1' } })
  assert.equal(state.favoriteTrendRangeEndIndex.value, 23)
  selectRange(fixture, 'start', 1)
  assert.equal(state.favoriteTrendRange.value.skipped, 0, 'a range starting after the gap never compares outside itself')
  assert.equal(state.favoriteTrendRange.value.rows[0].delta, undefined)
  const detached = rangeControl(fixture, 'group').onChange
  render().buttons.get('清除旧样本，仅保留最新').onClick(click)
  assert.deepEqual(rangeSummary(state), [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
  assert.deepEqual(Object.keys(state.favoriteTrendRangeSelection.value), [])
  assert.equal(state.favoriteTrendRangeAutoReset.value, false)
  detached({ type: 'change', isTrusted: true, target: { value: 'company' } })
  assert.equal(state.favoriteTrendRangeSelection.value.group, undefined)
  saveFeatured(fixture)
  assert.deepEqual(rangeRows(state), [[0, 0, undefined, false], [1, 1, 1, false]], 'clear starts a continuous new range')
})

test('range labels follow canonical rename and order without altering a full wall, comparisons or private export schema', t => {
  const storageAccess = []
  const fixture = savedWall({ storageAccess })
  t.after(() => fixture.unmount())
  const { state, first, assign, press, render, calls } = fixture
  assign(first, '陪伴').onClick(click)
  selectRange(fixture, 'group', 'company')
  selectRange(fixture, 'start', 1)
  const summary = rangeSummary(state), samples = state.favoriteTrendSnapshots.value
  press('陪伴 1')
  const edit = editGroup(fixture, '陪伴')
  edit.type('私人别名'); edit.save(click)
  press('上移分组')
  assert.equal(state.favoriteTrendRange.value.scope, '私人别名')
  assert.deepEqual(rangeSummary(state), summary)
  assert.equal(state.favoriteTrendSnapshots.value, samples)
  const optionControl = rangeControl(fixture, 'group')
  assert.equal(optionControl.value, 'company', 'group order and rename never replace canonical IDs')
  for (const card of cards) fixture.choose(card)(click)
  const before = { notes: state.notes.value, favorites: state.favoriteRows.value, samples,
    selected: state.selected.value, feature: state.feature.value, baseline: state.selectedFavoriteTrendBaseline.value }
  press('预览数量比较 JSON')
  const preview = state.favoriteTrendExportPreview.value
  const json = JSON.stringify(preview.payload)
  selectRange(fixture, 'end', 2)
  selectRange(fixture, 'group', 'play')
  assert.equal(state.favoriteTrendExportPreview.value, preview)
  assert.equal(JSON.stringify(preview.payload), json)
  assert.deepEqual(Object.keys(preview.payload).sort(), ['baseline', 'current', 'delta', 'kind', 'version'])
  assert.ok(!json.includes('私人别名'))
  for (const card of [...cards, ...state.favorites.value]) assert.ok(!json.includes(card.id) && !json.includes(card.text))
  assert.equal(fixture.blobs.length, 0)
  render().buttons.get('确认下载比较 JSON').onClick({ ...click })
  assert.equal(fixture.blobs[0].parts.join(''), json)
  assert.equal(fixture.downloads.length, 1)
  assert.equal(state.full.value, true)
  assert.equal(state.notes.value, before.notes)
  assert.equal(state.favoriteRows.value, before.favorites)
  assert.equal(state.favoriteTrendSnapshots.value, before.samples)
  assert.equal(state.selected.value, before.selected)
  assert.equal(state.feature.value, before.feature)
  assert.equal(state.selectedFavoriteTrendBaseline.value, before.baseline)
  assert.deepEqual(calls, [])
  assert.deepEqual(storageAccess, [])
})

test('range table renders only selected observations with instance-safe headers, labels and keyboard scrolling', () => {
  for (const uid of ['wall-range-a', 'wall-range-b']) {
    const fixture = component({ uid })
    try {
      const { state, render } = fixture
      saveFeatured(fixture)
      render().buttons.get('换一张').onClick(click)
      saveFeatured(fixture)
      selectRange(fixture, 'start', 1)
      selectRange(fixture, 'end', 2)
      const view = render()
      const table = view.tables.find(({ props }) => props['data-favorite-retained-range-table'] !== undefined)
      assert.ok(table)
      assert.equal(table.props['aria-describedby'], `${uid}-retained-range-note`)
      assert.match(table.text, /总收藏 · 所选留存样本计数（张）/)
      const wrapper = view.elements.find(({ node, props }) => node.type === 'div' && props['aria-labelledby'] === `${uid}-retained-range-table-title`)
      assert.equal(wrapper.props.role, 'region')
      assert.equal(wrapper.props.tabindex, '0')
      const findId = id => view.elements.filter(({ props }) => props.id === id)
      assert.equal(findId(`${uid}-retained-range-table-title`).length, 1)
      assert.equal(findId(`${uid}-retained-range-note`).length, 1)
      for (const key of ['start', 'end', 'group']) {
        const input = rangeControl(fixture, key)
        assert.equal(input.id, `${uid}-retained-range-${key}`)
        assert.equal(findId(input.id).length, 1)
        assert.equal(view.elements.filter(({ node, props }) => node.type === 'label' && props.for === input.id).length, 1)
      }
      assert.ok(view.elements.filter(({ node }) => node.type === 'th').every(({ props }) => ['col', 'row'].includes(props.scope)))
      const textOf = node => typeof node === 'string' ? node : !node ? '' : Array.isArray(node.children) ? node.children.map(textOf).join('') : node.children ?? ''
      const tableRows = view.elements.filter(({ props }) => props['data-favorite-range-sample'] !== undefined)
      assert.deepEqual(tableRows.map(({ node, props }) => [props['data-favorite-range-sample'], ...Array.from(node.children, textOf)]), [
        [1, '留存样本 2', '1', '不可比较'], [2, '留存样本 3', '2', '+1'],
      ])
      assert.equal(state.favoriteTrendRange.value.rows.length, 2)
      assert.doesNotMatch(table.text, /\d{4}-\d{2}-\d{2}|NaN|Infinity|undefined/)
      assert.match(view.text, /不是日期或等间隔时间/)
      assert.match(view.text, /不推断新增或移除收藏的操作次数/)
      assert.match(view.text, /不导出分组自定义名称、纸条、身份、日期或样本时间/)
    } finally { fixture.unmount() }
  }
})

test('range reset requires a current trusted click and restores focus without overriding newer focus or lifecycle cleanup', async () => {
  for (const reason of ['restore', 'focus-moved', 'sample', 'close', 'hide', 'unmount']) {
    const fixture = savedWall()
    const { state, doc, render } = fixture
    try {
      selectRange(fixture, 'start', 1)
      const reset = render().buttons.get('重置范围').onClick
      const original = state.favoriteTrendRangeSelection.value
      for (const event of [null, { ...click, isTrusted: false }, { ...click, type: 'keydown' },
        { ...click, isComposing: true }, { ...click, keyCode: 229 }]) reset(event)
      assert.equal(state.favoriteTrendRangeSelection.value, original)
      const focused = []
      state.favoriteTrendRangeStartInput.value = { focus: () => focused.push('range-start') }
      const button = { isConnected: true }
      doc.activeElement = button
      reset({ ...click, currentTarget: button })
      doc.activeElement = doc.body
      if (reason === 'focus-moved') doc.activeElement = { isConnected: true }
      else if (reason === 'sample') fixture.control('移除', fixture.last).onClick(click)
      else if (reason === 'close') state.close()
      else if (reason === 'hide') { doc.hidden = true; fixture.listeners.get('visibilitychange')(); doc.hidden = false }
      else if (reason === 'unmount') fixture.unmount()
      await vue.nextTick()
      assert.deepEqual(focused, reason === 'restore' ? ['range-start'] : [], reason)
    } finally { fixture.unmount() }
  }
})

test('range state and detached controls clear on close, hide, unmount and failed mount', () => {
  for (const reason of ['close', 'hide', 'unmount', 'failed']) {
    const fixture = component({ silentFailure: reason === 'failed' })
    const { state, doc, render } = fixture
    let actions = []
    if (reason !== 'failed') {
      saveFeatured(fixture)
      selectRange(fixture, 'start', 1)
      selectRange(fixture, 'group', 'company')
      actions = [rangeControl(fixture, 'end').onChange, render().buttons.get('重置范围').onClick]
      if (reason === 'hide') { doc.hidden = true; fixture.listeners.get('visibilitychange')(); doc.hidden = false }
      else if (reason === 'unmount') fixture.unmount()
      else state.close()
      actions[0]({ type: 'change', isTrusted: true, target: { value: '0' } })
      actions[1](click)
    }
    assert.deepEqual(Object.keys(state.favoriteTrendRangeSelection.value), [], reason)
    assert.deepEqual(rangeSummary(state), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], reason)
    assert.deepEqual(rangeRows(state), [], reason)
    assert.equal(state.favoriteTrendSamplesOmitted.value, false, reason)
    assert.equal(state.favoriteTrendRangeAutoReset.value, false, reason)
    assert.equal(state.favoriteRows.value.length, 0)
    assert.deepEqual(fixture.calls, [])
    if (reason !== 'unmount') fixture.unmount()
  }
})

test('retained table uses scoped headers, per-instance labels, keyboard scroll and no chart or invented time axis', () => {
  for (const uid of ['wall-retained-a', 'wall-retained-b']) {
    const fixture = component({ uid })
    const { render } = fixture
    const table = render().tables.find(item => item.props['data-favorite-retained-comparison'] !== undefined)
    assert.ok(table)
    assert.equal(table.props['aria-describedby'], `${uid}-favorite-retained-note`)
    assert.match(table.text, /全部收藏的留存数量范围与最近两份比较（张）/)
    assert.match(table.text, /留存最低.*留存最高.*前一份.*最新一份.*最近净变化/)
    const text = node => typeof node === 'string' ? node : !node ? '' : Array.isArray(node.children) ? node.children.map(text).join('') : node.children ?? ''
    const body = table.node.children.find(node => node?.type === 'tbody')
    const rows = []
    const collect = node => { if (!node || typeof node === 'string') return; if (node.type === 'tr') rows.push(node); else if (Array.isArray(node.children)) node.children.forEach(collect) }
    collect(body)
    assert.equal(rows.length, 4)
    for (const row of rows) {
      assert.equal(row.children[0].props.scope, 'row')
      assert.deepEqual(Array.from(row.children.slice(1), text), ['0', '0', '0', '0', '0'])
    }
    assert.match(source, /class="favorite-comparison-scroll" role="region" :aria-labelledby="`\$\{id\}-favorite-retained-title`" tabindex="0"/)
    assert.match(source, /overflow-x: auto/)
    assert.match(source, /favorite-comparison-scroll:focus-visible/)
    assert.doesNotMatch(table.text, /\d{4}-\d{2}-\d{2}|NaN|Infinity/)
    fixture.unmount()
  }
})

test('retained sample comparisons clear to zero on close, hide, unmount and failed modal mount; old actions cannot refill', () => {
  for (const reason of ['close', 'hide', 'unmount', 'failed']) {
    const fixture = component({ silentFailure: reason === 'failed' })
    const { state, render, doc, listeners } = fixture
    let old
    if (reason !== 'failed') {
      saveFeatured(fixture)
      old = render().buttons.get('取消收藏「' + state.feature.value.card.label + '」').onClick
      if (reason === 'close') state.close()
      else if (reason === 'hide') { doc.hidden = true; listeners.get('visibilitychange')(); doc.hidden = false }
      else fixture.unmount()
      old(click)
    }
    assert.equal(state.favoriteRetainedTrend.value.count, 0, reason)
    assert.deepEqual(retainedTotal(fixture), [0, 0, 0, 0, 0], reason)
    assert.ok(retainedRows(fixture).every(row => row.slice(1).every(value => value === 0)), reason)
    assert.deepEqual(Array.from(state.favoriteTrendSnapshots.value), [], reason)
    if (reason !== 'unmount') fixture.unmount()
  }
  const reopened = component()
  assert.equal(reopened.state.favoriteRetainedTrend.value.count, 1)
  assert.deepEqual(retainedTotal(reopened), [0, 0, 0, 0, 0])
  reopened.unmount()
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
  assert.match(source, /重命名分组|rename-group/)
  assert.doesNotMatch(source, /contenteditable|textarea/i)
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
    assert.equal(state.visitorStats.value.total, 0)
    assert.equal(state.visitorStats.value.remaining, wall.VISITOR_WALL_CAPACITY)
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

test('favorite-group JSON export is deterministic, canonical, filter-independent and contains only bounded configuration', () => {
  const storageAccess = []
  const fixture = savedWall({ available: false, storageAccess })
  const { state, render, press, assign, first, middle, last, blobs, downloads, revoked } = fixture
  try {
    assign(first, '陪伴').onClick(click)
    press('陪伴 1')
    const edit = editGroup(fixture, '陪伴')
    edit.type('  旅行\n分组  ')
    edit.save(click)
    press('下移分组')
    const before = { rows: state.favoriteRows.value, groups: state.favoriteGroups.value, names: state.favoriteGroupNames.value,
      trend: state.favoriteTrendSnapshots.value, feature: state.feature.value, notes: state.notes.value, selected: state.selected.value }
    const exportButton = () => render().buttons.get('预览分组 JSON')
    const confirmButton = () => render().buttons.get('确认下载 JSON')
    assert.equal(blobs.length, 0)
    exportButton().onClick(click)
    assert.equal(blobs.length, 0, 'preview does not create a file or a URL')
    assert.match(state.favoriteExportStatus.value, /尚未下载/)
    assert.deepEqual(Array.from(state.favoriteExportSummary.value, row => [row.id, row.name, row.count]), [
      ['none', '未分组', 2], ['play', '玩耍', 0], ['company', '旅行 分组', 1], ['wishes', '祝福', 0],
    ])
    confirmButton().onClick(click)
    assert.equal(blobs[0].type, 'application/json;charset=utf-8')
    const json = blobs[0].parts.join(''), payload = JSON.parse(json)
    assert.deepEqual(Object.keys(payload).sort(), ['cards', 'groupNames', 'groupOrder', 'version'])
    assert.equal(payload.version, 1)
    assert.deepEqual(payload.groupOrder, ['none', 'play', 'company', 'wishes'])
    assert.deepEqual(payload.groupNames, [{ id: 'none', name: '未分组' }, { id: 'company', name: '旅行 分组' }, { id: 'play', name: '玩耍' }, { id: 'wishes', name: '祝福' }])
    const sortedCards = [first, middle, last].map(card => ({ id: card.id, groupId: card === first ? 'company' : 'none' })).sort((a, b) => a.id < b.id ? -1 : 1)
    assert.deepEqual(payload.cards, sortedCards)
    payload.cards.forEach(card => assert.deepEqual(Object.keys(card).sort(), ['groupId', 'id']))
    assert.doesNotMatch(json, /"(?:text|label|mood|reaction|date|identity|trend|count|percent|notes|scene|timestamp)"/i)
    for (const card of [first, middle, last, ...cards]) assert.ok(!json.includes(card.text) && !json.includes(card.label))
    assert.equal(downloads[0].download, 'maimai-favorite-groups-v1.json')
    for (const key of Object.keys(before)) assert.equal(state[({ rows: 'favoriteRows', groups: 'favoriteGroups', names: 'favoriteGroupNames', trend: 'favoriteTrendSnapshots', feature: 'feature', notes: 'notes', selected: 'selected' })[key]].value, before[key])
    exportButton().onClick(click)
    confirmButton().onClick(click)
    assert.equal(blobs[1].parts.join(''), json)
    assert.deepEqual(revoked, [downloads[0].href])
    press('全部 3')
    fixture.control('下移', first).onClick(click)
    exportButton().onClick(click)
    confirmButton().onClick(click)
    assert.equal(blobs[2].parts.join(''), json, 'favorite order and group filters are not exported')
    assert.equal(state.notes.value.length, 0)
    assert.deepEqual(fixture.calls, [])
    assert.deepEqual(storageAccess, [])
  } finally { fixture.unmount() }
})

test('favorite export preview is read-only, cancelable and invalidated when its source changes', () => {
  const fixture = savedWall()
  const { state, render, first, blobs, downloads, revoked } = fixture
  try {
    let focusCount = 0
    state.favoriteExportButton.value = { focus() { focusCount++ } }
    const before = { trend: state.favoriteTrendSnapshots.value, notes: state.notes.value, calls: [...fixture.calls] }
    const previewClick = () => render().buttons.get('预览分组 JSON').onClick
    previewClick()(click)
    assert.equal(blobs.length, 0); assert.equal(downloads.length, 0); assert.equal(revoked.length, 0)
    const staleConfirm = render().buttons.get('确认下载 JSON').onClick
    assert.equal(render().buttons.get('预览分组 JSON')['aria-expanded'], true)
    render().buttons.get('取消预览').onClick(click)
    assert.equal(state.favoriteExportPreview.value, undefined)
    assert.equal(focusCount, 1, 'cancel restores focus to the surviving preview control')
    assert.equal(blobs.length, 0)
    staleConfirm(click)
    assert.equal(downloads.length, 0, 'confirmation captured before cancel cannot download')
    previewClick()(click)
    const staleSource = render().buttons.get('确认下载 JSON').onClick
    fixture.control('下移', first).onClick(click)
    assert.equal(state.favoriteExportPreview.value, undefined, 'a favorite mutation dismisses the derived preview')
    staleSource(click)
    assert.equal(downloads.length, 0, 'stale previews cannot export changed assignments')
    previewClick()(click)
    const staleName = render().buttons.get('确认下载 JSON').onClick
    state.favoriteGroupNames.value = Object.freeze({ ...state.favoriteGroupNames.value, company: '新名字' })
    assert.equal(state.favoriteExportPreview.value, undefined, 'name changes retire the old export snapshot')
    staleName(click)
    assert.equal(downloads.length, 0)
    assert.equal(state.favoriteRows.value.length, 3)
    assert.equal(state.notes.value, before.notes)
    assert.equal(state.favoriteTrendSnapshots.value, before.trend)
    assert.deepEqual(fixture.calls, before.calls)
  } finally { fixture.unmount() }
})

test('favorite-group export rejects untrusted, stale and noncanonical objects and releases URLs on every close path', () => {
  for (const reason of ['close', 'hide', 'unmount']) {
    const c = savedWall()
    const { state, render, blobs, downloads, revoked, doc, listeners } = c
    const fresh = () => render().buttons.get('预览分组 JSON').onClick
    const invalidEvents = [null, { ...click, type: 'keydown' }, { ...click, isTrusted: false }, { ...click, isTrusted: 1 }, { ...click, isComposing: true }, { ...click, keyCode: 229 }]
    let handler = fresh()
    for (const event of invalidEvents) handler(event)
    doc.hidden = true; handler(click); doc.hidden = false
    state.panel.value.open = false; handler(click); state.panel.value.open = true
    assert.equal(blobs.length, 0)
    c.press('陪伴 0')
    handler(click)
    assert.equal(blobs.length, 0, 'a retired presentation handler cannot export a newer configuration')
    const rows = state.favoriteRows.value, groups = state.favoriteGroups.value, names = state.favoriteGroupNames.value
    for (const bad of [Object.freeze([{ ...rows[0], card: { ...rows[0].card } }]), Object.freeze([{ ...rows[0], group: { ...rows[0].group } }]), Object.freeze([rows[0], rows[0]])]) {
      state.favoriteRows.value = bad
      fresh()(click)
      assert.equal(blobs.length, 0)
    }
    state.favoriteRows.value = rows
    for (const bad of [Object.freeze([{ ...groups[0] }, ...groups.slice(1)]), Object.freeze([groups[0], groups[0], ...groups.slice(2)])]) {
      state.favoriteGroups.value = bad
      fresh()(click)
      assert.equal(blobs.length, 0)
    }
    state.favoriteGroups.value = groups
    state.favoriteGroupNames.value = { ...names, company: 'x'.repeat(21) }
    fresh()(click)
    assert.equal(blobs.length, 0, 'overlong names cannot leak into export')
    state.favoriteGroupNames.value = { ...names, company: '全部' }
    fresh()(click)
    assert.equal(blobs.length, 0, 'reserved or duplicate normalized names cannot leak into export')
    state.favoriteGroupNames.value = names
    fresh()(click)
    const preview = state.favoriteExportPreview.value
    assert.ok(Object.isFrozen(preview) && Object.isFrozen(preview.payload) && Object.isFrozen(preview.payload.cards)
      && preview.payload.cards.every(Object.isFrozen) && Object.isFrozen(preview.payload.groupOrder)
      && Object.isFrozen(preview.payload.groupNames) && preview.payload.groupNames.every(Object.isFrozen))
    const confirm = render().buttons.get('确认下载 JSON').onClick
    for (const event of invalidEvents) confirm(event)
    doc.hidden = true; confirm(click); doc.hidden = false
    state.panel.value.open = false; confirm(click); state.panel.value.open = true
    for (const bad of [null, { ...preview }, { ...preview, payload: { ...preview.payload, identity: 'never-export' } }]) state.favoriteExportClick(bad, 'download')(click)
    state.favoriteExportClick(preview, 'other')(click)
    assert.equal(blobs.length, 0)
    fresh()(click)
    confirm(click)
    assert.equal(blobs.length, 0, 'a replaced preview retires its confirmation callback')
    handler = render().buttons.get('确认下载 JSON').onClick
    handler(click)
    assert.equal(state.favoriteExportPreview.value, undefined, 'a successful download consumes its explicit preview')
    handler(click)
    assert.equal(downloads.length, 1, 'replaying one confirmation cannot start another download')
    const url = downloads.at(-1).href
    if (reason === 'hide') { doc.hidden = true; listeners.get('visibilitychange')(); doc.hidden = false }
    else if (reason === 'unmount') c.unmount()
    else state.close()
    assert.deepEqual(revoked, [url])
    handler(click)
    assert.equal(downloads.length, 1)
    assert.equal(state.favoriteExportStatus.value, '')
    if (reason !== 'unmount') c.unmount()
  }
  const empty = component()
  empty.render().buttons.get('预览分组 JSON').onClick(click)
  assert.deepEqual(Array.from(empty.state.favoriteExportSummary.value, row => row.count), [0, 0, 0, 0])
  empty.render().buttons.get('确认下载 JSON').onClick(click)
  assert.deepEqual(JSON.parse(empty.blobs[0].parts.join('')).cards, [])
  empty.unmount()
})

test('favorite-count comparison export previews baseline/current canonical aggregates and confirms a separate privacy-bounded JSON download', () => {
  const fixture = savedWall()
  const { state, render, last, assign, blobs, downloads, revoked } = fixture
  try {
    assign(last, '祝福').onClick(click)
    assert.deepEqual(state.favoriteTrendSnapshots.value.at(-1).counts, [2, 0, 0, 1])
    const exportPreview = () => render().buttons.get('预览数量比较 JSON')
    const confirm = () => render().buttons.get('确认下载比较 JSON')
    assert.equal(blobs.length, 0)
    exportPreview().onClick({ ...click })
    assert.equal(blobs.length, 0, 'preview must not allocate a file')
    assert.match(state.favoriteTrendExportStatus.value, /尚未下载/)
    assert.ok(state.favoriteTrendExportPreview.value)
    const payload = state.favoriteTrendExportPreview.value.payload
    assert.equal(payload.kind, 'favorite-count-comparison')
    assert.deepEqual(payload.baseline.counts.map(row => [row.groupId, row.count]), [['none', 0], ['company', 0], ['play', 0], ['wishes', 0]])
    assert.deepEqual(payload.current.counts.map(row => [row.groupId, row.count]), [['none', 2], ['company', 0], ['play', 0], ['wishes', 1]])
    assert.deepEqual(payload.delta.counts.map(row => [row.groupId, row.count, row.sharePercent, row.sharePointDelta]), [
      ['none', 2, '66.7', '+66.7'], ['company', 0, '0.0', '0.0'], ['play', 0, '0.0', '0.0'], ['wishes', 1, '33.3', '+33.3'],
    ])
    assert.deepEqual([payload.baseline.total, payload.current.total, payload.delta.total], [0, 3, 3])
    const json = JSON.stringify(payload)
    assert.doesNotMatch(json, /text|label|mood|identity|notes|date|time|timestamp|blob:|https?:/i)
    assert.deepEqual(Object.keys(payload).sort(), ['baseline', 'current', 'delta', 'kind', 'version'])
    assert.match(render().text, /比较起点：打开时样本 · 0 张；当前 3 张/)
    assert.deepEqual(fixture.calls, [])
    assert.equal(state.notes.value.length, 0)
    const stale = confirm().onClick
    confirm().onClick({ ...click })
    assert.equal(blobs[0].type, 'application/json;charset=utf-8')
    assert.equal(blobs[0].parts.join(''), json)
    assert.equal(downloads[0].download, 'maimai-favorite-count-comparison-v1.json')
    assert.equal(state.favoriteTrendExportPreview.value, undefined, 'confirmation consumes this one-use preview')
    assert.equal(state.favoriteComparisonHistory.value.length, 1)
    assert.deepEqual(state.favoriteComparisonHistory.value[0].delta.total, 3)
    stale(click)
    assert.equal(downloads.length, 1)
    assert.match(state.favoriteTrendExportStatus.value, /不含纸条内容/)

    // Choose the middle retained sample as baseline; presentation-only filters do not change the payload.
    const oldExportUrl = downloads[0].href
    state.selectedFavoriteTrendBaseline.value = state.favoriteTrendSnapshots.value[1]
    assert.equal(state.favoriteTrendExportPreview.value, undefined)
    assert.ok(revoked.includes(oldExportUrl), 'changing the baseline retires a prior export URL')
    exportPreview().onClick({ ...click })
    const secondPayload = state.favoriteTrendExportPreview.value.payload
    assert.equal(secondPayload.baseline.total, 1)
    assert.equal(secondPayload.current.total, 3)
    assert.equal(secondPayload.delta.total, 2)
    assert.equal(secondPayload.baseline.counts[0].count, 1)
    assert.equal(secondPayload.current.counts[0].count, 2)
    assert.equal(secondPayload.delta.counts[0].count, 1)
    assert.equal(secondPayload.delta.counts[0].sharePointDelta, '-33.3')
    state.favoriteFilter.value = state.favoriteGroups.value[1]
    assert.ok(state.favoriteTrendExportPreview.value, 'filtering the visible list does not change canonical totals or this preview')
    assert.equal(state.favoriteTrendExportPreview.value.payload.current.total, 3)
    const canceled = confirm().onClick
    render().buttons.get('取消预览').onClick({ ...click })
    canceled({ ...click })
    assert.equal(downloads.length, 1)
    assert.equal(state.favoriteTrendExportPreview.value, undefined)

    // Zero denominators remain finite and format as zero, never NaN/Infinity.
    state.favoriteRows.value = Object.freeze([])
    state.favoriteFilter.value = null
    state.recordFavoriteTrend()
    assert.equal(state.favoriteTrendSnapshots.value.at(-1).total, 0)
    exportPreview().onClick({ ...click })
    const zero = state.favoriteTrendExportPreview.value.payload
    assert.equal(zero.current.total, 0)
    assert.ok(zero.delta.counts.every(row => row.sharePercent === '0.0'))
    assert.deepEqual(zero.delta.counts.map(row => row.sharePointDelta), ['-100.0', '0.0', '0.0', '0.0'],
      'an empty current sample still subtracts the nonempty selected baseline shares')
    assert.doesNotMatch(JSON.stringify(zero), /NaN|Infinity/)
    state.selectedFavoriteTrendBaseline.value = state.favoriteTrendSnapshots.value[0]
    exportPreview().onClick({ ...click })
    const bothZero = state.favoriteTrendExportPreview.value.payload
    assert.equal(bothZero.baseline.total, 0)
    assert.equal(bothZero.current.total, 0)
    assert.ok(bothZero.delta.counts.every(row => row.sharePercent === '0.0' && row.sharePointDelta === '0.0'))
    assert.deepEqual(fixture.calls, [])
    assert.equal(state.notes.value.length, 0)
    assert.deepEqual(revoked, [downloads[0].href], 'a successful new preview/export path revokes an earlier object URL when replaced')
  } finally { fixture.unmount() }
})

test('favorite-count export confirmation is independent, trusted, freshness-guarded and revokes URLs on every lifecycle path', () => {
  for (const reason of ['sample', 'baseline', 'favorite', 'groups', 'hide', 'close', 'unmount']) {
    const fixture = savedWall()
    const { state, render, first, middle, blobs, downloads, revoked, doc, listeners } = fixture
    const previewButton = () => render().buttons.get('预览数量比较 JSON')
    const confirmButton = () => render().buttons.get('确认下载比较 JSON')
    const invalidEvents = [null, { ...click, type: 'keydown' }, { ...click, isTrusted: false }, { ...click, isTrusted: 1 },
      { ...click, isComposing: true }, { ...click, keyCode: 229 }]
    let handler = previewButton().onClick
    for (const event of invalidEvents) handler(event)
    doc.hidden = true; handler(click); doc.hidden = false
    state.panel.value.open = false; handler(click); state.panel.value.open = true
    assert.equal(blobs.length, 0)
    handler = previewButton().onClick
    handler({ ...click })
    const staleConfirm = confirmButton().onClick
    if (reason === 'sample' || reason === 'favorite') state.favoriteClick(state.selected.value)(click)
    else if (reason === 'baseline') state.selectedFavoriteTrendBaseline.value = state.favoriteTrendSnapshots.value[0]
    else if (reason === 'groups') state.favoriteGroups.value = Object.freeze([...state.favoriteGroups.value].reverse())
    else if (reason === 'hide') { doc.hidden = true; listeners.get('visibilitychange')(); doc.hidden = false }
    else if (reason === 'close') state.close()
    else fixture.unmount()
    staleConfirm(click)
    assert.equal(downloads.length, 0, `${reason} retires a pending preview before confirmation`)
    assert.equal(state.favoriteTrendExportPreview.value, undefined)
    if (reason !== 'unmount') fixture.unmount()
  }
  const fixture = savedWall()
  const { state, render, downloads, blobs, revoked } = fixture
  try {
    render().buttons.get('预览数量比较 JSON').onClick({ ...click })
    const confirmation = render().buttons.get('确认下载比较 JSON').onClick
    for (const event of [null, { ...click, type: 'keydown' }, { ...click, isTrusted: false }, { ...click, isComposing: true }]) confirmation(event)
    assert.equal(blobs.length, 0)
    confirmation({ ...click })
    assert.equal(downloads.length, 1)
    const url = downloads[0].href
    state.close()
    confirmation(click)
    assert.equal(downloads.length, 1)
    assert.ok(revoked.includes(url))
  } finally { fixture.unmount() }
})

// Unlike the setup-only fixtures above, this host keeps Vue's real render effect and lifecycle.
// Reading its tree never calls render(), so non-reactive action revisions cannot be masked.
function mountedVisitorWall() {
  const listeners = new Map(), app = { inert: false }, module = { exports: {} }
  const downloads = []
  let failUrlCreation = false
  const URL = {
    createObjectURL(blob) { if (failUrlCreation) throw Error('URL denied'); downloads.push(blob); return `blob:mounted-${downloads.length}` },
    revokeObjectURL() {},
  }
  const doc = {
    body: null, hidden: false, activeElement: null,
    getElementById: () => app,
    addEventListener(name, callback) { listeners.set(name, callback) },
    removeEventListener(name, callback) { if (listeners.get(name) === callback) listeners.delete(name) },
  }
  // Native DOM nodes are not reactive proxies; keep host identities raw as well.
  const node = (type, text = '') => vue.markRaw(Object.assign(new FakeHTMLElement(), {
    type, text, props: {}, children: [], parent: null, isConnected: true, value: '',
    focus() { doc.activeElement = this },
    querySelector(selector) {
      if (selector === '[data-visitor-note-template]') return find(value => value.props['data-visitor-note-template'] !== undefined)
      return null
    },
    ...(type === 'dialog' ? { open: false, showModal() { this.open = true }, close() { this.open = false } } : {}),
  }))
  doc.activeElement = node('opener')
  const body = node('body'), root = node('root')
  body.style = { overflow: 'scroll' }
  doc.body = body
  const renderer = vue.createRenderer({
    createElement: type => node(type), createText: text => node('#text', text), createComment: text => node('#comment', text),
    insertStaticContent(content, parent, anchor = null) {
      const value = node('#static', content)
      value.parent = parent
      const index = anchor ? parent.children.indexOf(anchor) : -1
      if (index < 0) parent.children.push(value); else parent.children.splice(index, 0, value)
      return [value, value]
    },
    setText(value, text) { value.text = text },
    setElementText(value, text) { value.text = text; value.children = [] },
    parentNode: value => value.parent,
    nextSibling(value) { const siblings = value.parent?.children ?? []; return siblings[siblings.indexOf(value) + 1] ?? null },
    patchProp(value, key, previous, next) { value.props[key] = next; if (key === 'value') value.value = next },
    insert(value, parent, anchor = null) {
      if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1)
      value.parent = parent
      const index = anchor ? parent.children.indexOf(anchor) : -1
      if (index < 0) parent.children.push(value); else parent.children.splice(index, 0, value)
    },
    remove(value) {
      if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1)
      value.parent = null; value.isConnected = false
      if (doc.activeElement === value) doc.activeElement = body
    },
    querySelector(selector) {
      if (selector === 'body') return body
      if (selector === '[data-visitor-note-template]') return find(value => value.props['data-visitor-note-template'] !== undefined)
      assert.fail(`Unexpected mounted dialog query: ${selector}`)
    },
  })
  doc.createElement = type => {
    assert.equal(type, 'a')
    return { href: '', download: '', click() { downloads.push({ href: this.href, download: this.download }) } }
  }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, document: doc, HTMLElement: FakeHTMLElement, URL,
    Blob: class TestBlob { constructor(parts, options) { this.parts = parts; this.type = options?.type } },
    Date: class extends Date { constructor() { super(2026, 3, 15) } },
    require(id) {
      if (id === 'vue') return { ...vue, useId: () => 'mounted-wall' }
      if (id === '@/nest/visitor-reaction') return visitor
      if (id === '@/nest/visitor-wall') return wall
      throw Error(`Unexpected mounted visitor dependency: ${id}`)
    },
  })
  const Component = module.exports.default
  Component.render = module.exports.render
  renderer.render(vue.h(Component, { available: true, react: () => 'accepted' }), root)
  function all() {
    const result = []
    const walk = value => { result.push(value); value.children.forEach(walk) }
    walk(body)
    return result
  }
  const text = value => value.text + value.children.map(text).join('')
  const find = predicate => all().find(predicate)
  async function press(button) {
    assert.ok(button)
    button.props.onClick({ ...click, currentTarget: button })
    await vue.nextTick()
  }
  return { doc, find, text, press, downloads, failNextUrlCreation() { failUrlCreation = true },
    button: label => find(value => value.type === 'button' && text(value).trim() === label),
    unmount() { renderer.render(null, root) },
  }
}

function visitorDataSelect(fixture, marker, value, options = {}) {
  const control = fixture.render().selects.find(item => item[marker] !== undefined)
  assert.ok(control, `rendered select ${marker}`)
  control.onChange({ type: 'change', isTrusted: true, defaultPrevented: false, target: { value }, ...options })
  return control
}

function visitorTableRows(table) {
  const found = []
  const text = node => typeof node === 'string' ? node : !node ? '' : Array.isArray(node.children)
    ? node.children.map(text).join('') : node.children ?? node.text ?? ''
  const visit = node => {
    if (!node || typeof node === 'string') return
    if (node.type === 'tr' && node.props?.['data-visitor-stats-row'] !== undefined) {
      found.push({ id: node.props['data-visitor-stats-row'], cells: Array.from(node.children.slice(0, 6), cell => text(cell)) })
      return
    }
    node.children?.forEach(visit)
  }
  visit(table?.node?.children?.find(node => node?.type === 'tbody'))
  return found
}

test('visitor aggregate table renders native independent filters, exact row totals and an explicit empty result', t => {
  const fixture = component()
  const other = component({ uid: 'wall-other' })
  t.after(() => { fixture.unmount(); other.unmount() })
  const { state, choose, render } = fixture
  const table = () => render().tables.find(({ props }) => props['data-visitor-stats-table'] !== undefined)
  const totalRow = () => table().node.children.find(node => node?.type === 'tfoot')?.children.find(node => node?.props?.['data-visitor-stats-total'] !== undefined)
  assert.ok(table(), 'visitor aggregate uses a native table with a caption and header scopes')
  assert.match(table().text, /当前筛选的固定纸条类型与招呼结果/)
  assert.equal(render().elements.find(item => item.props['data-visitor-stats-template'] !== undefined).props.id,
    'wall-test-stats-template')
  assert.notEqual(other.render().elements.find(item => item.props['data-visitor-stats-template'] !== undefined).props.id,
    'wall-test-stats-template', 'each dialog instance has independent control IDs')
  assert.match(render().text, /没有访客人数统计/)
  assert.ok(render().elements.some(item => item.props['data-visitor-stats-empty-state'] !== undefined))
  assert.equal(render().elements.some(item => item.props['data-visitor-stats-zero-state'] !== undefined), false)

  choose(cards[0], true)(click)
  fixture.setReactionResult('cooldown')
  choose(cards[0], true)(click)
  choose(cards[1], false)(click)
  visitorDataSelect(fixture, 'data-visitor-stats-reaction', 'accepted')
  visitorDataSelect(fixture, 'data-visitor-stats-minimum', '2')
  assert.equal(state.filteredVisitorStats.value.rows.length, 0, 'minimum applies to each type after scope selection')
  assert.equal(state.filteredVisitorStats.value.scopeCount, 1)
  assert.equal(state.filteredVisitorStats.value.totals.count, 0)
  assert.ok(render().elements.some(item => item.props['data-visitor-stats-empty-state'] !== undefined))
  assert.deepEqual(visitorTableRows(table()), [])
  assert.match(render().text, /行合计 0 张/)
  assert.match(render().text, /不会改用全部纸条/)

  visitorDataSelect(fixture, 'data-visitor-stats-minimum', '1')
  const rows = visitorTableRows(table())
  assert.deepEqual(rows, [{ id: 'sun', cells: ['晒太阳', '1', '0', '1', '0', '0'] }])
  assert.equal(totalRow().children[1].children, '1')
  assert.equal(state.visitorStats.value.total, 3, 'independent statistics filters never change the canonical wall')
  assert.equal(state.full.value, false)
  assert.equal(state.notes.value.length, 3)
  assert.match(render().text, /每种至少 1 张/)

  visitorDataSelect(fixture, 'data-visitor-stats-template', 'paws')
  visitorDataSelect(fixture, 'data-visitor-stats-minimum', '0')
  visitorDataSelect(fixture, 'data-visitor-stats-empty', 'all')
  assert.deepEqual(visitorTableRows(table()), [{ id: 'paws', cells: ['碰个爪', '0', '0', '0', '0', '0'] }],
    'show-empty returns a truthful zero row inside the selected type, not a visitor row')
  assert.equal(state.filteredVisitorStats.value.totals.count, 0)
  assert.ok(render().elements.some(item => item.props['data-visitor-stats-zero-state'] !== undefined))
  assert.doesNotMatch(render().text, /访客数.*1/)
  visitorDataSelect(fixture, 'data-visitor-stats-reaction', 'unavailable')
  assert.deepEqual(visitorTableRows(table()), [{ id: 'paws', cells: ['碰个爪', '0', '0', '0', '0', '0'] }])
  visitorDataSelect(fixture, 'data-visitor-stats-empty', 'posted')
  assert.deepEqual(visitorTableRows(table()), [], 'hiding zero rows keeps the filtered result genuinely empty')
  assert.equal(state.filteredVisitorStats.value.totals.unavailable, 0)
  const stale = render().selects.find(item => item['data-visitor-stats-template'] !== undefined).onChange
  render().buttons.get('重置统计筛选').onClick(click)
  stale({ type: 'change', isTrusted: true, target: { value: 'moon' } })
  assert.equal(state.visitorStatsFilter.value.template, null)
  assert.equal(state.visitorStatsFilter.value.reaction, 'all')
  assert.equal(state.visitorStatsFilter.value.minimumCount, 0)
  assert.equal(state.visitorStatsFilter.value.showEmpty, false)
})

test('posted-note selection is visible-only, frozen, separately confirmed and cannot invoke scene reactions', () => {
  const fixture = component()
  const { state, choose, render, calls } = fixture
  try {
    choose(cards[0], true)(click)
    choose(cards[1], false)(click)
    fixture.setReactionResult('cooldown')
    choose(cards[2], true)(click)
    const selectVisible = () => render().buttons.get('选择当前可见 3 张').onClick
    assert.ok(render().elements.some(item => item.props['data-visitor-note-management'] !== undefined))
    const selectButton = render().elements.find(item => item.props['data-visitor-note-select'] !== undefined)
    const visibleLabel = selectButton.text
    assert.ok(selectButton.props['aria-label'].startsWith(visibleLabel), 'accessible name begins with the full visible button label')
    assert.match(descriptor.styles[0].content, /\.notes button\[aria-pressed='true'\] \{ color: #fff; \}/)
    assert.match(descriptor.styles[0].content, /\.notes button:focus-visible \{ outline-color: #253a32; \}/)
    assert.match(render().text, /仅选择当前可见的已贴纸条/)
    const oldSelect = selectVisible()
    oldSelect({ ...click, isTrusted: false })
    oldSelect({ ...click, defaultPrevented: true })
    oldSelect({ ...click, isComposing: true })
    assert.equal(state.selectedPostedNotes.value.length, 0)

    selectVisible()(click)
    const selectedButton = render().elements.find(item => item.props['data-visitor-note-select'] !== undefined)
    assert.ok(selectedButton.props['aria-label'].startsWith(selectedButton.text), 'selected-state accessible name still begins with its visible label')
    assert.ok(Object.isFrozen(state.selectedPostedNotes.value))
    assert.deepEqual(Array.from(state.selectedPostedNotes.value, note => note.template.id), ['leaf', 'paws', 'sun'])
    const preview = render().buttons.get('预览取下所选').onClick
    const visible = state.visibleNotes.value
    const notesBefore = state.notes.value
    preview({ ...click })
    assert.equal(state.notes.value, notesBefore, 'proposal does not mutate the posted wall')
    assert.ok(Object.isFrozen(state.noteRemovalProposal.value))
    assert.ok(Object.isFrozen(state.noteRemovalProposal.value.items))
    assert.deepEqual(state.noteRemovalProposal.value.items, state.selectedPostedNotes.value)
    assert.equal(render().elements.find(item => item.props['data-visitor-notes-remove-confirm'] !== undefined).props.disabled, undefined)
    assert.match(render().text, /尚未执行/)
    assert.equal(render().buttons.has('确认取下所选 3 张'), true)
    assert.ok(state.visibleNotes.value.every(note => visible.includes(note)))

    const staleConfirm = render().buttons.get('确认取下所选 3 张').onClick
    const wrongConfirm = state.noteRemovalClick('confirm')
    wrongConfirm({ ...click, isTrusted: false })
    wrongConfirm({ ...click, defaultPrevented: true })
    wrongConfirm({ ...click, isComposing: true })
    wrongConfirm({ ...click, keyCode: 229 })
    assert.equal(state.notes.value.length, 3)
    const confirmEvent = { ...click }
    staleConfirm(confirmEvent)
    assert.equal(state.notes.value.length, 0)
    assert.equal(state.visitorStats.value.total, 0)
    assert.equal(state.full.value, false)
    assert.equal(state.selectedPostedNotes.value.length, 0)
    assert.equal(state.noteRemovalProposal.value, undefined)
    assert.match(state.noteManagementStatus.value, /已取下所选 3 张/)
    assert.match(state.noteManagementStatus.value, /未招呼麦麦/)
    assert.deepEqual(calls, [[cards[0].mood], [cards[2].mood]], 'removing notes never makes another scene request')

    const cancelPost = choose(cards[3], true)
    cancelPost(click)
    const posted = state.notes.value[0]
    const singleSelection = render().buttons.get('选择这张纸条').onClick
    singleSelection(click)
    render().buttons.get('预览取下所选').onClick({ ...click })
    render().buttons.get('取消取下预览').onClick({ ...click })
    assert.equal(state.notes.value[0], posted)
    assert.equal(state.noteRemovalProposal.value, undefined)
    assert.match(state.noteManagementStatus.value, /已取消取下预览/)
  } finally { fixture.unmount() }
})

test('mounted wall rebinds current note and statistics controls after an unchanged IME composition', async t => {
  const c = mountedVisitorWall()
  t.after(() => c.unmount())
  await vue.nextTick()
  await c.press(c.button(cards[0].label))
  await c.press(c.button('只贴纸条'))
  const featured = c.find(node => node.props.class === 'featured')
  await c.press(featured)
  await c.press(c.find(node => node.type === 'button' && /^收藏「/.test(c.text(node))))
  await c.press(c.button('陪伴 0'))
  await c.press(c.button('重命名分组「陪伴」'))
  const input = c.find(node => node.type === 'input')
  assert.equal(input.value, '陪伴')
  const selectVisible = c.find(node => node.props['data-visitor-notes-select-visible'] !== undefined)
  const statsReaction = c.find(node => node.props['data-visitor-stats-reaction'] !== undefined)
  const notesBeforeComposition = c.text(c.find(node => node.props['data-visitor-notes-selection-summary'] !== undefined))
  const staleSelect = selectVisible.props.onClick
  const staleFilter = statsReaction.props.onChange
  const staleExport = c.find(node => node.props['data-visitor-stats-preview-json'] !== undefined).props.onClick
  input.props.onCompositionstart({ type: 'compositionstart', currentTarget: input })
  await vue.nextTick()
  input.props.onCompositionend({ type: 'compositionend', currentTarget: input })
  await vue.nextTick()
  assert.equal(input.value, '陪伴', 'canceling composition leaves the draft and all source data unchanged')
  const reboundSelect = c.find(node => node.props['data-visitor-notes-select-visible'] !== undefined)
  const reboundFilter = c.find(node => node.props['data-visitor-stats-reaction'] !== undefined)
  const reboundExport = c.find(node => node.props['data-visitor-stats-preview-json'] !== undefined)
  assert.notEqual(reboundSelect.props.onClick, staleSelect, 'the real render effect refreshes factories without a manual render')
  assert.notEqual(reboundFilter.props.onChange, staleFilter)
  assert.notEqual(reboundExport.props.onClick, staleExport)
  assert.equal(c.text(c.find(node => node.props['data-visitor-notes-selection-summary'] !== undefined)), notesBeforeComposition)
  staleSelect({ ...click }); staleFilter({ type: 'change', isTrusted: true, target: { value: 'accepted' } }); staleExport({ ...click })
  await vue.nextTick()
  assert.match(c.text(c.find(node => node.props['data-visitor-notes-selection-summary'] !== undefined)), /已选 0/)
  assert.equal(reboundFilter.props.value, 'all')
  assert.equal(c.find(node => node.props['data-visitor-stats-export-proposal'] !== undefined), undefined)
  reboundFilter.props.onChange({ type: 'change', isTrusted: true, target: { value: 'none' } })
  await vue.nextTick()
  assert.equal(reboundFilter.props.value, 'none', 'freshly rebound native selectors still work')
  const selectedControl = c.find(node => node.props['data-visitor-note-select'] !== undefined)
  await c.press(selectedControl)
  assert.ok(selectedControl.props['aria-label'].startsWith(c.text(selectedControl)))
  assert.match(c.text(c.find(node => node.props['data-visitor-notes-selection-summary'] !== undefined)), /已选 1/)
  await c.press(c.find(node => node.props['data-visitor-stats-preview-json'] !== undefined))
  assert.ok(c.find(node => node.props['data-visitor-stats-export-proposal'] !== undefined), 'fresh export controls are not left stale')
  await c.press(c.find(node => node.props['data-visitor-stats-export-cancel'] !== undefined))
  await c.press(c.find(node => node.props['data-visitor-notes-remove-preview'] !== undefined))
  await c.press(c.find(node => node.props['data-visitor-notes-remove-confirm'] !== undefined))
  assert.match(c.text(c.find(node => node.props['data-visitor-notes-selection-summary'] !== undefined)), /全墙 0/)
})

test('note and aggregate filter changes, IME rename and stale selection callbacks retire destructive proposals', () => {
  const fixture = component()
  const { state, choose, render, doc } = fixture
  try {
    choose(cards[0])(click); choose(cards[1])(click)
    const selected = render().buttons.get('选择当前可见 2 张').onClick
    selected(click)
    render().buttons.get('预览取下所选').onClick({ ...click })
    const staleConfirm = render().buttons.get('确认取下所选 2 张').onClick
    visitorDataSelect(fixture, 'data-visitor-note-template', 'sun')
    assert.equal(state.noteRemovalProposal.value, undefined)
    assert.equal(state.selectedPostedNotes.value.length, 0)
    staleConfirm({ ...click })
    assert.equal(state.notes.value.length, 2, 'note-list filter changes cannot replay the frozen removal')

    visitorDataSelect(fixture, 'data-visitor-note-template', 'all')
    render().buttons.get('选择当前可见 2 张').onClick(click)
    render().buttons.get('预览取下所选').onClick({ ...click })
    const staleStats = render().buttons.get('确认取下所选 2 张').onClick
    visitorDataSelect(fixture, 'data-visitor-stats-reaction', 'accepted')
    assert.equal(state.noteRemovalProposal.value, undefined)
    staleStats({ ...click })
    assert.equal(state.notes.value.length, 2, 'statistics filter changes retire removal proposals too')

    visitorDataSelect(fixture, 'data-visitor-stats-reaction', 'all')
    render().buttons.get('选择当前可见 2 张').onClick(click)
    render().buttons.get('预览取下所选').onClick({ ...click })
    const staleRename = render().buttons.get('确认取下所选 2 张').onClick
    saveFeatured(fixture)
    render().buttons.get('陪伴 0').onClick(click)
    const rename = render().buttons.get('重命名分组「陪伴」').onClick
    rename(click)
    render().buttons.get('预览取下所选').onClick({ ...click })
    const staleIme = render().buttons.get('确认取下所选 2 张').onClick
    assert.ok(state.noteRemovalProposal.value, 'rename without composition still allows a new explicit proposal')
    const input = render().inputs[0]
    state.renameInput.value = { value: '陪伴', focus() {} }
    input.onCompositionstart({ type: 'compositionstart', currentTarget: state.renameInput.value })
    assert.equal(state.noteRemovalProposal.value, undefined, 'IME composition invalidates the outstanding destructive preview')
    input.onCompositionend({ type: 'compositionend', currentTarget: state.renameInput.value })
    staleRename({ ...click }); staleIme({ ...click })
    assert.equal(state.notes.value.length, 2)

    const validRemove = render().buttons.get('选择当前可见 2 张').onClick
    validRemove(click)
    render().buttons.get('预览取下所选').onClick({ ...click })
    const lifecycleConfirm = render().buttons.get('确认取下所选 2 张').onClick
    doc.hidden = true
    fixture.listeners.get('visibilitychange')()
    doc.hidden = false
    lifecycleConfirm({ ...click })
    assert.equal(state.notes.value.length, 0, 'hidden lifecycle already clears this dialog, never a subsequent one')
    assert.equal(state.noteRemovalProposal.value, undefined)
  } finally { fixture.unmount() }
})

test('JSON and CSV share exact visible aggregate projection, zero scopes never fall back, and object URLs are retired', () => {
  const fixture = component()
  const { state, choose, render, blobs, downloads, revoked } = fixture
  try {
    choose(cards[0], true)(click)
    fixture.setReactionResult('cooldown'); choose(cards[0], true)(click)
    fixture.setReactionResult('unavailable'); choose(cards[1], true)(click)
    choose(cards[2], false)(click)
    visitorDataSelect(fixture, 'data-visitor-stats-reaction', 'accepted')
    visitorDataSelect(fixture, 'data-visitor-stats-minimum', '1')
    const rowsFromTable = () => visitorTableRows(render().tables.find(({ props }) => props['data-visitor-stats-table'] !== undefined))
    assert.deepEqual(rowsFromTable(), [{ id: 'sun', cells: ['晒太阳', '1', '0', '1', '0', '0'] }])
    const previewJson = () => render().buttons.get('预览统计 JSON').onClick
    const previewCsv = () => render().buttons.get('预览统计 CSV').onClick
    previewJson()({ ...click })
    assert.equal(blobs.length, 0, 'preview only renders a bounded, read-only projection')
    const proposal = state.visitorStatsExportPreview.value
    assert.ok(proposal)
    assert.equal(proposal.payload.kind, 'posted-note-statistics')
    assert.deepEqual({ ...proposal.payload.scope }, { templateId: null, reaction: 'accepted', minimumCount: 1, showEmpty: false })
    assert.equal(proposal.payload.postedCount, 4)
    assert.equal(proposal.payload.scopeCount, 1)
    assert.deepEqual(Array.from(proposal.payload.rows, row => ({ ...row })), [{ templateId: 'sun', count: 1, none: 0, accepted: 1, cooldown: 0, unavailable: 0 }])
    assert.deepEqual({ ...proposal.payload.totals }, { count: 1, none: 0, accepted: 1, cooldown: 0, unavailable: 0 })
    const json = JSON.parse(proposal.contents)
    assert.deepEqual(json, JSON.parse(JSON.stringify(proposal.payload)))
    assert.deepEqual(Array.from(proposal.payload.rows, row => [row.templateId, row.count, row.none, row.accepted, row.cooldown, row.unavailable]),
      rowsFromTable().map(row => [row.id, ...row.cells.slice(1).map(Number)]), 'JSON rows exactly match the visible native table')
    assert.equal(proposal.payload.totals.count, proposal.payload.rows.reduce((sum, row) => sum + row.count, 0))
    assert.doesNotMatch(proposal.contents, /text|label|mood|name|identity|visitorId|session|timestamp|auth|password|https?:/i)
    assert.ok(proposal.contents.length < 8192)
    const staleJsonConfirm = render().buttons.get('确认下载统计 JSON').onClick
    staleJsonConfirm({ ...click })
    assert.equal(blobs[0].type, 'application/json;charset=utf-8')
    assert.equal(blobs[0].parts.join(''), proposal.contents)
    assert.equal(downloads[0].download, 'maimai-posted-note-statistics-v1.json')
    assert.equal(state.visitorStatsExportPreview.value, undefined)
    staleJsonConfirm({ ...click })
    assert.equal(downloads.length, 1, 'confirmation consumes its one-use preview')

    previewCsv()({ ...click })
    const csvProposal = state.visitorStatsExportPreview.value
    assert.equal(csvProposal.format, 'csv')
    const csvRows = csvProposal.contents.trimEnd().split('\r\n').map(line => line.split(','))
    assert.deepEqual(csvRows[0], ['row_type', 'template_id', 'scope_template_id', 'reaction', 'minimum_count', 'show_empty', 'posted_count', 'scope_count', 'count', 'none', 'accepted', 'cooldown', 'unavailable'])
    assert.deepEqual(csvRows[1], ['template', 'sun', 'all', 'accepted', '1', 'false', '4', '1', '1', '0', '1', '0', '0'])
    assert.deepEqual(csvRows[2], ['total', '', 'all', 'accepted', '1', 'false', '4', '1', '1', '0', '1', '0', '0'])
    assert.equal(csvRows.length, csvProposal.payload.rows.length + 2, 'CSV contains each projected row and one visible-row total')
    const staleCsvConfirm = render().buttons.get('确认下载统计 CSV').onClick
    staleCsvConfirm({ ...click })
    assert.equal(blobs[1].type, 'text/csv;charset=utf-8')
    assert.equal(blobs[1].parts.join(''), csvProposal.contents)
    assert.equal(downloads[1].download, 'maimai-posted-note-statistics-v1.csv')
    assert.ok(revoked.includes(downloads[0].href), 'a later file supersedes and revokes the prior object URL')

    visitorDataSelect(fixture, 'data-visitor-stats-template', 'moon')
    visitorDataSelect(fixture, 'data-visitor-stats-empty', 'posted')
    previewJson()({ ...click })
    const empty = state.visitorStatsExportPreview.value.payload
    assert.equal(empty.rows.length, 0)
    assert.deepEqual({ ...empty.totals }, { count: 0, none: 0, accepted: 0, cooldown: 0, unavailable: 0 })
    assert.equal(empty.scopeCount, 0)
    assert.doesNotMatch(JSON.stringify(empty), /sun|paws|text|label|name|session|time/i)
    const zeroConfirm = render().buttons.get('确认下载统计 JSON').onClick
    zeroConfirm({ ...click })
    assert.deepEqual(JSON.parse(blobs.at(-1).parts.join('')).rows, [], 'a zero-match scope exports no hidden/all rows')
    const zeroUrl = downloads.at(-1).href
    visitorDataSelect(fixture, 'data-visitor-stats-empty', 'all')
    assert.ok(revoked.includes(zeroUrl), 'filter changes release a previously downloaded URL')
    assert.equal(state.visitorStatsExportPreview.value, undefined)
    assert.equal(state.notes.value.length, 4)
  } finally { fixture.unmount() }
  assert.deepEqual(revoked, downloads.map(download => download.href), 'unmount releases every remaining download URL')
})

test('aggregate controls and export confirmation reject prevented, untrusted, composing, hidden and stale callbacks', t => {
  const fixture = component()
  t.after(() => fixture.unmount())
  const { state, choose, render, doc, blobs, downloads } = fixture
  choose(cards[0], true)(click)
  const invalid = [null, { ...click, type: 'keydown' }, { ...click, isTrusted: false }, { ...click, isTrusted: 1 },
    { ...click, defaultPrevented: true }, { ...click, isComposing: true }, { ...click, keyCode: 229 }]
  const exportControl = () => render().buttons.get('预览统计 JSON').onClick
  const previewEvent = { ...click }
  for (const event of invalid) exportControl()(event)
  doc.hidden = true; exportControl()(click); doc.hidden = false
  state.panel.value.open = false; exportControl()(click); state.panel.value.open = true
  assert.equal(state.visitorStatsExportPreview.value, undefined)
  assert.equal(blobs.length, 0)

  const aggregateSelect = render().selects.find(control => control['data-visitor-stats-reaction'] !== undefined).onChange
  for (const event of [{ isTrusted: false }, { isTrusted: 1 }, { defaultPrevented: true }, { isComposing: true }, { keyCode: 229 }]) {
    aggregateSelect({ type: 'change', isTrusted: true, target: { value: 'none' }, ...event })
  }
  assert.equal(state.visitorStatsFilter.value.reaction, 'all')
  visitorDataSelect(fixture, 'data-visitor-stats-reaction', 'bogus')
  visitorDataSelect(fixture, 'data-visitor-stats-template', 'constructor')
  for (const value of ['-1', '7', '1.0', '01', '', 'NaN']) visitorDataSelect(fixture, 'data-visitor-stats-minimum', value)
  visitorDataSelect(fixture, 'data-visitor-stats-empty', 'true')
  assert.equal(state.visitorStatsFilter.value.reaction, 'all')
  assert.equal(state.visitorStatsFilter.value.template, null)
  assert.equal(state.visitorStatsFilter.value.minimumCount, 0)
  assert.equal(state.visitorStatsFilter.value.showEmpty, false)

  exportControl()(previewEvent)
  const confirmation = render().buttons.get('确认下载统计 JSON').onClick
  confirmation(previewEvent)
  for (const event of invalid) confirmation(event)
  doc.hidden = true; confirmation({ ...click }); doc.hidden = false
  state.panel.value.open = false; confirmation({ ...click }); state.panel.value.open = true
  assert.equal(downloads.length, 0, 'confirmation needs a separate trusted visible click')
  render().buttons.get('取消统计预览').onClick({ ...click })
  confirmation({ ...click })
  assert.equal(downloads.length, 0)

  const stalePreview = exportControl()
  choose(cards[1])(click)
  stalePreview({ ...click })
  assert.equal(state.visitorStatsExportPreview.value, undefined, 'posting retires captured export entry points')
  exportControl()({ ...click })
  const filteredConfirm = render().buttons.get('确认下载统计 JSON').onClick
  visitorDataSelect(fixture, 'data-visitor-note-template', 'sun')
  filteredConfirm({ ...click })
  assert.equal(state.visitorStatsExportPreview.value, undefined, 'list-only filters also retire a pending download')
  assert.equal(downloads.length, 0)
  assert.equal(state.visitorStats.value.total, 2)
})

test('removal proposals reject same-event confirmation, replaced identities and selections outside the visible scope', t => {
  const fixture = component()
  t.after(() => fixture.unmount())
  const { state, choose, render, calls } = fixture
  choose(cards[0])(click); choose(cards[1])(click); choose(cards[2])(click)
  visitorDataSelect(fixture, 'data-visitor-note-template', 'sun')
  assert.equal(render().buttons.get('选择当前可见 1 张').disabled, false)
  state.selectPostedNote({ ...state.notes.value[0] })(click)
  assert.equal(state.selectedPostedNotes.value.length, 0, 'copied note objects cannot enter selection')
  state.selectPostedNote(state.notes.value[0])(click)
  assert.equal(state.selectedPostedNotes.value.length, 0, 'a canonical but hidden note cannot be selected')
  render().buttons.get('选择当前可见 1 张').onClick(click)
  assert.deepEqual(Array.from(state.selectedPostedNotes.value, note => note.template.id), ['sun'])
  const previewEvent = { ...click }
  render().buttons.get('预览取下所选').onClick(previewEvent)
  const confirmation = render().buttons.get('确认取下所选 1 张').onClick
  confirmation(previewEvent)
  assert.equal(state.notes.value.length, 3, 'one event cannot both preview and confirm')
  const original = state.notes.value
  state.notes.value = Object.freeze(original.map(note => Object.freeze({ ...note })))
  confirmation({ ...click })
  assert.equal(state.notes.value.length, 3, 'canonical note replacements retire prior object identities')
  assert.equal(state.noteRemovalProposal.value, undefined)
  assert.equal(state.selectedPostedNotes.value.length, 0)
  render().buttons.get('选择当前可见 1 张').onClick(click)
  const chosen = state.selectedPostedNotes.value[0]
  render().buttons.get('预览取下所选').onClick({ ...click })
  render().buttons.get('确认取下所选 1 张').onClick({ ...click })
  assert.equal(state.notes.value.length, 2)
  assert.equal(state.notes.value.includes(chosen), false)
  assert.equal(state.visibleNotes.value.length, 0)
  assert.equal(state.visitorStats.value.total, 2, 'removing one selected type never clears other hidden notes')
  assert.equal(state.noteFilter.value.template, cards[0])
  assert.deepEqual(calls, [])
})

test('visitor removal and export focus restoration follows surviving controls without stealing newer focus', async () => {
  for (const reason of ['restore', 'new-focus', 'close', 'hide', 'unmount']) {
    const fixture = component()
    const { state, choose, render, doc, listeners } = fixture
    try {
      choose(cards[0])(click)
      const focused = []
      state.noteSelectionButton.value = { isConnected: true, disabled: false, focus() { focused.push('notes') } }
      state.visitorStatsJsonButton.value = { isConnected: true, disabled: false, focus() { focused.push('json') } }
      render().buttons.get('选择当前可见 1 张').onClick(click)
      render().buttons.get('预览取下所选').onClick({ ...click })
      const removalCancel = render().buttons.get('取消取下预览').onClick
      const cancelButton = { isConnected: false }
      doc.activeElement = cancelButton
      removalCancel({ ...click, currentTarget: cancelButton })
      if (reason === 'new-focus') doc.activeElement = { isConnected: true }
      else if (reason === 'close') state.close()
      else if (reason === 'hide') { doc.hidden = true; listeners.get('visibilitychange')(); doc.hidden = false }
      else if (reason === 'unmount') fixture.unmount()
      await vue.nextTick()
      assert.deepEqual(focused, reason === 'restore' ? ['notes'] : [], `${reason} guards a queued note-management focus`)
      if (reason !== 'restore') continue
      render().buttons.get('预览统计 JSON').onClick({ ...click })
      const confirmButton = { isConnected: false }
      doc.activeElement = confirmButton
      render().buttons.get('确认下载统计 JSON').onClick({ ...click, currentTarget: confirmButton })
      await vue.nextTick()
      assert.deepEqual(focused, ['notes', 'json'])
      assert.match(descriptor.styles[0].content, /\.visitor-controls select \{[^}]*min-height: 44px/)
      assert.match(descriptor.styles[0].content, /button \{[^}]*min-height: 44px/)
    } finally { fixture.unmount() }
  }
})

test('clearing selection and export failure restore focus only to surviving controls', async () => {
  const clearFixture = component()
  try {
    const { state, choose, render, doc } = clearFixture
    choose(cards[0])(click)
    const focused = []
    state.noteSelectionButton.value = { isConnected: true, disabled: false, focus() { focused.push('select') } }
    render().buttons.get('选择当前可见 1 张').onClick(click)
    const clear = render().buttons.get('清除纸条选择').onClick
    const clearButton = { isConnected: false }
    doc.activeElement = clearButton
    clear({ ...click, currentTarget: clearButton })
    doc.activeElement = doc.body // Native focus falls back to body when the focused control becomes disabled.
    await vue.nextTick()
    assert.deepEqual(focused, ['select'], 'clearing selection moves focus off the newly disabled button')
    assert.equal(state.selectedPostedNotes.value.length, 0)
  } finally { clearFixture.unmount() }

  const failedFixture = mountedVisitorWall()
  try {
    await vue.nextTick()
    await failedFixture.press(failedFixture.button(cards[0].label))
    await failedFixture.press(failedFixture.button('只贴纸条'))
    failedFixture.failNextUrlCreation()
    const preview = failedFixture.find(node => node.props['data-visitor-stats-preview-json'] !== undefined)
    await failedFixture.press(preview)
    const confirm = failedFixture.find(node => node.props['data-visitor-stats-export-confirm'] !== undefined)
    failedFixture.doc.activeElement = confirm
    confirm.props.onClick({ ...click, currentTarget: confirm })
    await vue.nextTick()
    assert.match(failedFixture.text(failedFixture.find(node => node.props['data-visitor-stats-export-status'] !== undefined)), /未能导出/)
    assert.equal(failedFixture.doc.activeElement, failedFixture.find(node => node.props['data-visitor-stats-preview-json'] !== undefined),
      'allocation failure returns focus to the surviving JSON preview trigger')
  } finally { failedFixture.unmount() }
})

test('export previews and frozen removals are discarded on close, hidden page and unmount', () => {
  for (const reason of ['close', 'hide', 'unmount']) {
    const fixture = component()
    const { state, choose, render, doc, listeners, unmount, downloads, revoked } = fixture
    choose(cards[0])(click); choose(cards[1])(click)
    render().buttons.get('选择当前可见 2 张').onClick(click)
    render().buttons.get('预览取下所选').onClick({ ...click })
    const staleRemove = render().buttons.get('确认取下所选 2 张').onClick
    render().buttons.get('预览统计 JSON').onClick({ ...click })
    const staleExport = render().buttons.get('确认下载统计 JSON').onClick
    staleExport({ ...click })
    const downloadedUrl = downloads[0]?.href
    if (reason === 'hide') { doc.hidden = true; listeners.get('visibilitychange')(); doc.hidden = false }
    else if (reason === 'unmount') unmount()
    else state.close()
    staleRemove({ ...click }); staleExport({ ...click })
    assert.equal(state.notes.value.length, 0)
    assert.equal(state.noteRemovalProposal.value, undefined)
    assert.equal(state.visitorStatsExportPreview.value, undefined)
    assert.equal(state.selectedPostedNotes.value.length, 0)
    assert.equal(downloads.length, 1, `${reason} cannot replay or download another file`)
    assert.ok(revoked.includes(downloadedUrl), `${reason} releases the export object URL`)
    if (reason !== 'unmount') unmount()
  }
})

test('wall compiles with fixed stationery, bounded rename input, no persistence or network APIs', () => {
  assert.deepEqual(template.errors, [])
  assert.match(descriptor.template.content, /本次访问的本机留言墙/)
  assert.match(descriptor.template.content, /不会上传、发送给站主或共享给其他访客/)
  assert.match(descriptor.template.content, /\{\{ note\.template\.text \}\}/)
  assert.match(descriptor.template.content, /只贴纸条/)
  assert.match(descriptor.template.content, /贴上并招呼麦麦/)
  assert.match(source, /maxlength="VISITOR_WALL_FAVORITE_GROUP_NAME_LIMIT"/)
  assert.doesNotMatch(source + readFileSync(new URL('../src/nest/visitor-wall.ts', import.meta.url), 'utf8'), /textarea|contenteditable|v-html|localStorage|sessionStorage|fetch\(|sendBeacon|setInterval|setTimeout/i)
  assert.match(descriptor.styles[0].content, /max-height: calc\(100dvh - 24px\)/)
})
