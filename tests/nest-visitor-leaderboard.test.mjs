import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import { renderToString } from '@vue/server-renderer'
import ts from 'typescript'
import * as vue from 'vue'
import * as leaderboard from '../src/nest/visitor-leaderboard.ts'
import { MEMORY_PAIRS, createMemoryRound, flipMemoryCard } from '../src/nest/cat-games.ts'

const {
  VISITOR_LEADERBOARD_LIMIT: LIMIT, VISITOR_LEADERBOARD_MAX_MOVES: MAX,
  createVisitorLeaderboardState: empty, isVisitorLeaderboardScore: validScore,
  isVisitorLeaderboardState: validState, recordVisitorLeaderboardScore: record,
  visitorLeaderboardScores: scores, clearVisitorLeaderboard: clear,
} = leaderboard
const memory = moves => ({ challenge: 'memory', moves })
const entry = (round, moves) => ({ challenge: 'memory', moves, round })
const filled = () => [8, 5, 4, 6, 8].map(memory).reduce(record, empty())

test('fresh anonymous visit has isolated frozen state, no restored data or identifiers', () => {
  assert.equal(LIMIT, 5)
  assert.equal(MAX, 10000)
  assert.deepEqual(empty(), { entries: [], nextRound: 1 })
  assert.notEqual(empty().entries, empty().entries)
  assert.ok(Object.isFrozen(empty()) && Object.isFrozen(empty().entries))
  assert.equal(validState(empty()), true)
})

test('only memory win attempt counts are accepted as exact bounded integer numbers', () => {
  for (const moves of [4, 5, MAX]) assert.equal(validScore(memory(moves)), true)
  for (const moves of [NaN, Infinity, -Infinity, -1, -0, 0, 3, .5, 4.5, MAX + 1, Number.MAX_SAFE_INTEGER, '4', true, null, undefined, 4n, new Number(4)]) {
    assert.equal(validScore(memory(moves)), false, String(moves))
  }
  for (const value of [null, undefined, 1, [], {}, 'memory', { moves: 4 }, { challenge: 'memory' },
    { challenge: 'room-tour', moves: 4 }, { challenge: '__proto__', moves: 4 }, { challenge: 'constructor', moves: 4 }]) assert.equal(validScore(value), false)
})

test('arbitrary name/text/date/identity, accessors and extra fields are rejected without coercion', () => {
  const state = empty()
  for (const field of ['name', 'text', 'date', 'author', 'round', 'revision', 'token', 'photo', 'completed', '__proto__']) {
    const input = Object.defineProperty(memory(4), field, { value: 'private', enumerable: true })
    assert.equal(validScore(input), false)
    assert.equal(record(state, input), state)
  }
  const symbol = { ...memory(4), [Symbol('hidden')]: 'private' }
  const hidden = Object.defineProperty(memory(4), 'hidden', { value: 'private' })
  const accessor = Object.defineProperty({ challenge: 'memory' }, 'moves', { get() { assert.fail('must not invoke accessor') } })
  const coercion = { challenge: 'memory', moves: { valueOf() { assert.fail('must not coerce') } } }
  for (const value of [symbol, hidden, accessor, coercion, Object.create(memory(4))]) assert.equal(validScore(value), false)
  assert.equal(validScore(JSON.parse('{"challenge":"memory","moves":4,"__proto__":{"name":"private"}}')), false)
})

test('state validation rejects malformed, sparse, unordered and oversized entries', () => {
  for (const state of [null, undefined, [], {}, { entries: null, nextRound: 1 }, { entries: {}, nextRound: 1 },
    { entries: [entry(1, 3)], nextRound: 2 }, { entries: Array(5), nextRound: 6 },
    { entries: Array(6).fill(entry(1, 4)), nextRound: 7 }, { ...empty(), name: 'private' }, Object.create(empty()),
    Object.defineProperty({ nextRound: 1 }, 'entries', { get() { assert.fail('no getter') } }),
    { entries: [entry(2, 4), entry(1, 4)], nextRound: 3 }, { entries: [entry(1, 4), entry(1, 4)], nextRound: 2 },
    { entries: [entry(2, 4)], nextRound: 2 }, { entries: [entry(0, 4)], nextRound: 1 },
    ...[0, -1, NaN, Infinity, .5, '1', Number.MAX_SAFE_INTEGER + 1].map(nextRound => ({ entries: [], nextRound }))]) {
    assert.equal(validState(state), false)
    assert.deepEqual(scores(state), [])
  }
  const getterEntries = []
  Object.defineProperty(getterEntries, '0', { get() { assert.fail('no element getter') } })
  assert.equal(validState({ entries: getterEntries, nextRound: 2 }), false)
  assert.equal(validState({ entries: [entry(1, 4), entry(2, 6)], nextRound: 3 }), true)
})

test('recording is immutable, allocates anonymous ordinals and keeps only five most recent wins', () => {
  const initial = empty(), input = memory(7), one = record(initial, input)
  input.moves = 999
  assert.deepEqual(initial, empty())
  assert.deepEqual(one, { entries: [entry(1, 7)], nextRound: 2 })
  assert.ok(Object.isFrozen(one) && Object.isFrozen(one.entries) && Object.isFrozen(one.entries[0]))
  assert.throws(() => one.entries.push(entry(2, 4)), TypeError)
  assert.throws(() => { one.entries[0].moves = 4 }, TypeError)
  let state = one
  for (const moves of [4, 6, 5, 9, 8]) state = record(state, memory(moves))
  assert.deepEqual(state, { entries: [entry(2, 4), entry(3, 6), entry(4, 5), entry(5, 9), entry(6, 8)], nextRound: 7 })
  for (let index = 0; index < 1000; index++) {
    state = record(state, memory(8))
    assert.equal(state.entries.length, LIMIT)
  }
  assert.equal(state.nextRound, 1007)
  assert.deepEqual(Object.keys(state), ['entries', 'nextRound'])
  assert.ok(state.entries.every(value => Object.keys(value).join(',') === 'challenge,moves,round'))
})

test('invalid/open/start/non-win inputs never evict or allocate; safe ordinal exhaustion is a no-op', () => {
  const state = filled()
  for (const input of [memory(0), memory(MAX + 1), { type: 'game-started', game: 'memory' },
    { type: 'game-won', game: 'memory' }, { type: 'menu-opened' }, memory('4'), null]) assert.equal(record(state, input), state)
  const exhausted = { entries: [entry(Number.MAX_SAFE_INTEGER - 1, 4)], nextRound: Number.MAX_SAFE_INTEGER }
  assert.equal(validState(exhausted), true)
  assert.equal(record(exhausted, memory(4)), exhausted)
  assert.deepEqual(state, filled())
})

test('fewer moves rank first; ties use earlier anonymous round and sort never mutates recording order', () => {
  const state = filled()
  assert.deepEqual(scores(state), [entry(3, 4), entry(2, 5), entry(4, 6), entry(1, 8), entry(5, 8)])
  assert.deepEqual(state, filled())
  const result = scores(state)
  assert.ok(Object.isFrozen(result) && Object.isFrozen(result[0]))
  const tied = Array(5).fill(memory(5)).reduce(record, empty())
  assert.deepEqual(scores(tied).map(value => value.round), [1, 2, 3, 4, 5])
  assert.deepEqual(scores(record(tied, memory(5))).map(value => value.round), [2, 3, 4, 5, 6])
})

test('actual four-pair memory win produces the recorded moves without storing the round or cards', () => {
  let round = createMemoryRound(42)
  for (const pair of MEMORY_PAIRS) {
    const indices = round.cards.flatMap((card, index) => card.pair === pair.id ? [index] : [])
    for (const index of indices) round = flipMemoryCard(round, index)
  }
  assert.equal(round.phase, 'won')
  assert.equal(round.moves, 4)
  const state = record(empty(), { challenge: 'memory', moves: round.moves })
  assert.deepEqual(scores(state), [entry(1, 4)])
  assert.doesNotMatch(JSON.stringify(state), /cards|pair|matched|revealed|seed|phase/)
})

test('explicit clear resets anonymous numbering only in the supplied visit, preserving old snapshots', () => {
  const state = filled(), cleared = clear(state)
  assert.deepEqual(cleared, empty())
  assert.deepEqual(state, filled())
  assert.equal(clear(cleared), cleared)
  assert.deepEqual(record(cleared, memory(4)).entries, [entry(1, 4)])
  assert.deepEqual(empty(), { entries: [], nextRound: 1 })
})

const source = readFileSync(new URL('../src/components/NestVisitorLeaderboard.vue', import.meta.url), 'utf8')
const moduleSource = readFileSync(new URL('../src/nest/visitor-leaderboard.ts', import.meta.url), 'utf8')
const { descriptor, errors } = parse(source)
assert.deepEqual(errors, [])
const script = compileScript(descriptor, { id: 'visitor-leaderboard-test', inlineTemplate: true })
const compiled = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const module = { exports: {} }
vm.runInNewContext(compiled, {
  module, exports: module.exports,
  require(id) {
    if (id === 'vue') return vue
    if (id === '@/nest/visitor-leaderboard') return leaderboard
    assert.fail(`Unexpected dependency ${id}`)
  },
})
const Component = module.exports.default
function mount(initial = empty()) {
  const element = (type, text = '') => ({ type, text, props: {}, children: [], parent: null })
  const renderer = vue.createRenderer({
    createElement: element, createText: text => element('#text', text), createComment: text => element('#comment', text),
    setText(node, text) { node.text = text }, setElementText(node, text) { node.text = text; node.children = [] },
    patchProp(node, key, _previous, value) { node.props[key] = value }, parentNode: node => node.parent,
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    insert(node, parent, anchor = null) {
      if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, node)
      node.parent = parent
    },
    remove(node) { if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = null },
  })
  const state = vue.shallowRef(initial), events = [], root = element('root')
  const app = renderer.createApp({ render: () => vue.h(Component, { state: state.value, onClear: () => events.push('clear') }) })
  app.mount(root)
  const text = (node = root) => node.text + node.children.map(child => text(child)).join('')
  const findAll = (type, node = root) => [...(node.type === type ? [node] : []), ...node.children.flatMap(child => findAll(type, child))]
  const button = label => { const found = findAll('button').find(node => text(node) === label); assert.ok(found, label); return found }
  return { app, state, events, text, findAll, button, click(label) { button(label).props.onClick() } }
}
function key(key, extra = {}) {
  return { key, stopped: false, prevented: false, stopPropagation() { this.stopped = true }, preventDefault() { this.prevented = true }, ...extra }
}

test('compiled Vue shows truthful visit scope, empty state and native white SVG, never user input', async () => {
  const card = mount()
  try {
    assert.match(card.text(), /本机 · 本次访问排行榜/)
    assert.match(card.text(), /不是其他访客或站主的成绩/)
    assert.match(card.text(), /不上传、不共享、不跨设备同步/)
    assert.match(card.text(), /不写入浏览器存储/)
    assert.match(card.text(), /刷新或离开小窝后清空/)
    assert.match(card.text(), /本次还没有完整胜局成绩/)
    assert.equal(card.button('清空本次成绩…').props.disabled, true)
    assert.equal(card.findAll('input').length, 0)
    assert.equal(card.findAll('textarea').length, 0)
    assert.equal(card.findAll('svg')[0].props.fill, 'currentColor')
    assert.equal(card.findAll('svg')[0].props['aria-hidden'], 'true')
    card.state.value = filled()
    await vue.nextTick()
    assert.equal(card.findAll('li').length, 5)
    assert.deepEqual(card.findAll('li').map(node => card.text(node)), ['匿名第 3 局4 次尝试', '匿名第 2 局5 次尝试', '匿名第 4 局6 次尝试', '匿名第 1 局8 次尝试', '匿名第 5 局8 次尝试'])
    assert.ok(card.findAll('button').every(button => button.props.type === 'button'))
    assert.deepEqual(card.events, [])
  } finally { card.app.unmount() }
})

test('clear can cancel/confirm, emits once and never mutates caller state or accepts stale confirmation', async () => {
  const initial = filled(), card = mount(initial)
  try {
    card.click('清空本次成绩…'); await vue.nextTick()
    assert.deepEqual(card.events, [])
    assert.match(card.text(), /不能撤销，不影响本机徽章、照片或书架/)
    const stale = card.button('确定清空本次成绩').props.onClick
    card.click('取消清空'); await vue.nextTick()
    stale()
    assert.deepEqual(card.events, [])
    card.click('清空本次成绩…'); await vue.nextTick()
    card.click('确定清空本次成绩'); stale(); await vue.nextTick()
    assert.deepEqual(card.events, ['clear'])
    assert.equal(card.state.value, initial)
    assert.equal(initial.entries.length, 5)
    card.state.value = empty(); await vue.nextTick()
    assert.equal(card.button('清空本次成绩…').props.disabled, true)
  } finally { card.app.unmount() }
})

test('native Tab/Enter/Space/Escape remain unprevented; keyboard events cannot drive room movement', () => {
  const card = mount(filled())
  try {
    const panel = card.findAll('section')[0]
    for (const name of ['Tab', 'Enter', ' ', 'Escape', 'w', 'ArrowDown']) {
      const event = key(name)
      panel.props.onKeydown(event)
      assert.equal(event.stopped, true)
      assert.equal(event.prevented, false)
    }
    const event = key('w')
    panel.props.onKeyup(event)
    assert.equal(event.stopped, true)
    assert.equal(event.prevented, false)
    assert.deepEqual(card.events, [])
  } finally { card.app.unmount() }
})

test('IME Enter/Space/Escape are guarded; composition cannot request or confirm clearing', async () => {
  const card = mount(filled())
  try {
    const panel = card.findAll('section')[0]
    for (const extra of [{ isComposing: true }, { keyCode: 229 }]) {
      for (const name of ['Enter', ' ', 'Escape']) {
        const event = key(name, extra)
        panel.props.onKeydown(event)
        assert.equal(event.stopped, true)
        assert.equal(event.prevented, true)
      }
    }
    panel.props.onCompositionstart(key('compositionstart'))
    card.click('清空本次成绩…'); await vue.nextTick()
    assert.doesNotMatch(card.text(), /确定清空本次全部/)
    panel.props.onCompositionend(key('compositionend'))
    card.click('清空本次成绩…'); await vue.nextTick()
    panel.props.onCompositionstart(key('compositionstart'))
    card.click('确定清空本次成绩'); await vue.nextTick()
    assert.deepEqual(card.events, [])
    panel.props.onCompositionend(key('compositionend'))
    card.click('确定清空本次成绩'); await vue.nextTick()
    assert.deepEqual(card.events, ['clear'])
  } finally { card.app.unmount() }
})

test('invalid parent state renders no arbitrary text or scores and clear remains disabled', () => {
  const card = mount({ entries: [{ challenge: 'memory', moves: '<script>private</script>', name: 'private-name' }], nextRound: 2 })
  try {
    assert.equal(card.findAll('li').length, 0)
    assert.doesNotMatch(card.text(), /script|private/)
    assert.equal(card.button('清空本次成绩…').props.disabled, true)
  } finally { card.app.unmount() }
})

test('two instances have independent accessible labels, no external APIs and bounded native controls', async () => {
  const html = await renderToString(vue.createSSRApp({ render: () => vue.h('div', [
    vue.h(Component, { state: empty() }), vue.h(Component, { state: filled() }),
  ]) }))
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1])
  assert.equal(new Set(ids).size, ids.length)
  assert.equal(ids.length, 6)
  const labels = [...html.matchAll(/aria-(?:labelledby|describedby)="([^"]+)"/g)].map(match => match[1])
  assert.deepEqual(labels.sort(), ids.sort())
  for (const value of [source, moduleSource]) {
    assert.doesNotMatch(value, /localStorage|sessionStorage|indexedDB|fetch\(|sendBeacon|XMLHttpRequest|WebSocket|v-html|Date\(|setInterval|setTimeout/)
  }
  assert.match(descriptor.styles[0].content, /min-height: 44px/)
  assert.match(descriptor.styles[0].content, /button:focus-visible/)
  assert.match(descriptor.styles[0].content, /color: #fff/)
})
