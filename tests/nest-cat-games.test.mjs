import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as games from '../src/nest/cat-games.ts'

function pairs(round) {
  return games.MEMORY_PAIRS.map(pair => round.cards.flatMap((card, index) => card.pair === pair.id ? [index] : []))
}
function won(seed = 1) {
  let round = games.createMemoryRound(seed)
  for (const pair of pairs(round)) for (const index of pair) round = games.flipMemoryCard(round, index)
  return round
}

test('seeded shuffle is deterministic, bounded to four exact pairs and immutable for every uint32 edge', () => {
  const arrangements = new Set()
  for (const seed of [0, 1, 2, 42, 123, 0x7fffffff, 0xffffffff]) {
    const round = games.createMemoryRound(seed)
    assert.deepEqual(round, games.createMemoryRound(seed))
    assert.equal(round.cards.length, 8)
    assert.equal(new Set(round.cards.map(card => card.id)).size, 8)
    for (const pair of pairs(round)) assert.equal(pair.length, 2)
    assert.deepEqual(round.revealed, [])
    assert.deepEqual(round.matched, [])
    assert.equal(round.moves, 0)
    assert.equal(round.phase, 'playing')
    assert.ok(Object.isFrozen(round) && Object.isFrozen(round.cards) && Object.isFrozen(round.cards[0]))
    assert.throws(() => round.revealed.push(0), TypeError)
    arrangements.add(round.cards.map(card => card.id).join(','))
  }
  assert.ok(arrangements.size > 4)
  for (const seed of [-1, 0x100000000, .5, NaN, Infinity, '1', null, undefined]) assert.throws(() => games.createMemoryRound(seed), RangeError)
})

test('flips ignore invalid/repeated/matched indices, count attempts not cards and never mutate old snapshots', () => {
  const empty = games.createMemoryRound(1)
  for (const index of [-1, 8, 100000, .5, NaN, Infinity, '0', null]) assert.equal(games.flipMemoryCard(empty, index), empty)
  const [first, second] = pairs(empty)[0]
  const one = games.flipMemoryCard(empty, first)
  assert.equal(one.moves, 0)
  assert.deepEqual(one.revealed, [first])
  assert.equal(games.flipMemoryCard(one, first), one)
  assert.deepEqual(empty.revealed, [])
  const match = games.flipMemoryCard(one, second)
  assert.equal(match.moves, 1)
  assert.deepEqual(match.matched, [first, second])
  assert.deepEqual(match.revealed, [])
  assert.equal(games.flipMemoryCard(match, first), match)
  assert.equal(games.concealMemoryMismatch(match), match)
  assert.deepEqual(one.matched, [])
})

test('mismatch remains visible without timers until explicitly concealed; final exact match wins once', () => {
  let round = games.createMemoryRound(1)
  const groups = pairs(round)
  round = games.flipMemoryCard(games.flipMemoryCard(round, groups[0][0]), groups[1][0])
  assert.equal(round.phase, 'mismatch')
  assert.equal(round.moves, 1)
  assert.equal(round.revealed.length, 2)
  for (let index = 0; index < 8; index++) assert.equal(games.flipMemoryCard(round, index), round)
  const next = games.concealMemoryMismatch(round)
  assert.equal(next.phase, 'playing')
  assert.deepEqual(next.revealed, [])
  assert.equal(next.moves, 1)
  assert.equal(round.revealed.length, 2)
  const victory = won()
  assert.equal(victory.phase, 'won')
  assert.equal(victory.moves, 4)
  assert.equal(victory.matched.length, 8)
  for (let index = 0; index < 8; index++) assert.equal(games.flipMemoryCard(victory, index), victory)
  assert.equal(games.concealMemoryMismatch(victory), victory)
})

const filename = new URL('../src/components/NestCatGames.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor } = parse(source)
const script = compileScript(descriptor, { id: 'cat-games-test', inlineTemplate: true })
const compiled = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

// Mount the actual compiled SFC with real Vue reactivity/lifecycles and native-dialog stand-ins.
// No browser, fake timers, network, storage or scene runtime is involved.
function component(settings = {}) {
  const calls = [], events = [], listeners = new Map()
  class HTMLElement {
    isConnected = true
    focus(options) { calls.push(['focus', options]) }
  }
  const opener = new HTMLElement()
  const document = {
    activeElement: opener, hidden: settings.hidden ?? false,
    body: { style: { overflow: settings.overflow ?? 'auto' } },
    addEventListener(name, callback) { listeners.set(name, callback) },
    removeEventListener(name, callback) { if (listeners.get(name) === callback) listeners.delete(name) },
  }
  const node = (type, text = '') => {
    const value = { type, text, children: [], props: {}, parent: null }
    if (type === 'dialog') {
      value.open = false
      if (!settings.unsupported) value.showModal = () => {
        calls.push(['showModal'])
        if (settings.failOpen) throw new Error('dialog rejected')
        value.open = !settings.silentFailure
      }
      value.close = () => { calls.push(['closeNative']); value.open = false; value.props.onClose?.({}) }
    }
    return value
  }
  const body = node('body'), root = node('root')
  const renderer = vue.createRenderer({
    createElement: type => node(type), createText: text => node('#text', text), createComment: text => node('#comment', text),
    setText(value, text) { value.text = text },
    setElementText(value, text) { value.text = text; value.children = [] },
    parentNode: value => value.parent,
    nextSibling(value) { const siblings = value.parent?.children ?? []; return siblings[siblings.indexOf(value) + 1] ?? null },
    patchProp(value, key, previous, next) { value.props[key] = next },
    insert(value, parent, anchor = null) {
      if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1)
      value.parent = parent
      const index = anchor ? parent.children.indexOf(anchor) : -1
      if (index < 0) parent.children.push(value); else parent.children.splice(index, 0, value)
    },
    remove(value) { if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1); value.parent = null },
    querySelector(selector) { assert.equal(selector, 'body'); return body },
  })
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, document, HTMLElement,
    require(id) {
      if (id === 'vue') return vue
      if (id === '@/nest/cat-games') return games
      throw new Error(`Unexpected game dependency: ${id}`)
    },
  })
  const Component = module.exports.default
  let available = settings.available ?? true
  function render(value = available) {
    available = value
    renderer.render(vue.h(Component, { available, onClose: () => events.push(['close']), onCompleted: (game, moves) => events.push(['completed', game, moves]) }), root)
  }
  function all() {
    const result = []
    const walk = value => { result.push(value); value.children.forEach(walk) }
    walk(body)
    return result
  }
  render()
  const find = predicate => all().find(predicate)
  const dialog = () => find(value => value.type === 'dialog')
  const cards = () => all().filter(value => value.props['data-memory-card'] !== undefined)
  async function click(value) { assert.ok(value); value.props.onClick?.({}); await vue.nextTick() }
  const start = () => click(find(value => value.props['data-game-start'] !== undefined))
  const flip = index => click(cards()[index])
  const text = () => all().map(value => value.text).join(' ')
  return { document, opener, calls, events, listeners, render, dialog, cards, click, start, flip, text, find,
    unmount() { renderer.render(null, root) } }
}
function key(key, extra = {}) {
  return { key, isComposing: false, keyCode: 0, stopped: false, prevented: false,
    stopPropagation() { this.stopped = true }, preventDefault() { this.prevented = true }, ...extra }
}
async function win(c, seed = 1) {
  for (const pair of pairs(games.createMemoryRound(seed))) for (const index of pair) await c.flip(index)
}

test('actual Vue mount has no autoplay, explicit start conceals all labels and native buttons remain focusable', async () => {
  const c = component()
  assert.equal(c.dialog().open, true)
  assert.equal(c.document.body.style.overflow, 'hidden')
  assert.equal(c.cards().length, 0)
  assert.deepEqual(c.events, [])
  assert.match(c.text(), /准备好后点击/)
  await c.start()
  assert.equal(c.cards().length, 8)
  for (const [index, card] of c.cards().entries()) {
    assert.equal(card.type, 'button')
    assert.equal(card.props.type, 'button')
    assert.equal(card.props['aria-label'], `第 ${index + 1} 张，未翻开`)
    assert.equal(card.props['aria-pressed'], false)
    assert.equal(card.props.disabled, undefined)
  }
  assert.doesNotMatch(c.cards().map(card => card.text + card.children.map(child => child.text).join(' ')).join(' '), /毛线球|小鱼|爪印/)
  assert.deepEqual(c.events, [])
  c.unmount()
})

test('actual Vue mismatch requires explicit continue; rapid duplicate flips do not add moves or rewards', async () => {
  const c = component()
  await c.start()
  const groups = pairs(games.createMemoryRound(1))
  await c.flip(groups[0][0])
  await c.flip(groups[0][0])
  assert.match(c.text(), /尝试 0 次/)
  await c.flip(groups[1][0])
  assert.match(c.text(), /这两张不同/)
  assert.match(c.text(), /尝试 1 次/)
  await c.flip(groups[2][0])
  assert.match(c.text(), /尝试 1 次/)
  assert.equal(c.cards().filter(card => card.props['aria-pressed']).length, 2)
  await c.click(c.find(value => value.props['data-game-continue'] !== undefined))
  assert.equal(c.cards().filter(card => card.props['aria-pressed']).length, 0)
  assert.deepEqual(c.events, [])
  await win(c)
  assert.match(c.text(), /全部配对成功/)
  assert.match(c.text(), /尝试 5 次/)
  assert.deepEqual(c.events, [['completed', 'memory', 5]])
  c.unmount()
})

test('actual Vue emits memory once only per won round, never for start/restart or already won flips', async () => {
  const c = component()
  await c.start()
  await win(c)
  assert.deepEqual(c.events, [['completed', 'memory', 4]])
  for (let index = 0; index < 8; index++) await c.flip(index)
  assert.deepEqual(c.events, [['completed', 'memory', 4]])
  await c.start()
  assert.equal(c.cards().filter(card => card.props['aria-pressed']).length, 0)
  assert.deepEqual(c.events, [['completed', 'memory', 4]])
  await win(c, 2)
  assert.deepEqual(c.events, [['completed', 'memory', 4], ['completed', 'memory', 4]])
  c.unmount()
})

test('restart discards a half-finished round and cannot complete from stale pending mismatch state', async () => {
  const c = component()
  await c.start()
  const groups = pairs(games.createMemoryRound(1))
  await c.flip(groups[0][0]); await c.flip(groups[1][0])
  const staleContinue = c.find(value => value.props['data-game-continue'] !== undefined).props.onClick
  await c.start()
  staleContinue({})
  await vue.nextTick()
  assert.match(c.text(), /尝试 0 次/)
  assert.equal(c.cards().filter(card => card.props['aria-pressed']).length, 0)
  assert.deepEqual(c.events, [])
  c.unmount()
})

test('keyboard isolation preserves native Tab/Enter/Space and IME Escape does not close or activate', async () => {
  const c = component()
  const dialog = c.dialog()
  for (const name of ['w', 'ArrowLeft', 'Tab', 'Enter', ' ']) {
    const event = key(name)
    dialog.props.onKeydown(event)
    assert.equal(event.stopped, true)
    assert.equal(event.prevented, false)
  }
  for (const extra of [{ isComposing: true }, { keyCode: 229 }]) {
    const event = key('Escape', extra)
    dialog.props.onKeydown(event)
    assert.equal(event.prevented, true)
    assert.deepEqual(c.events, [])
  }
  dialog.props.onCompositionstart(key('compositionstart'))
  await c.start()
  assert.equal(c.cards().length, 0)
  const cancel = key('cancel')
  dialog.props.onCancel(cancel)
  assert.equal(cancel.prevented, true)
  assert.deepEqual(c.events, [])
  dialog.props.onCompositionend(key('compositionend'))
  const escape = key('Escape')
  dialog.props.onKeydown(escape)
  assert.equal(escape.prevented, true)
  assert.deepEqual(c.events, [['close']])
  c.unmount()
})

test('close/cancel/native close/hide/unavailable clean up immediately and stale callbacks cannot play or emit', async t => {
  for (const mode of ['button', 'cancel', 'native', 'hide', 'unavailable', 'unmount']) {
    await t.test(mode, async () => {
      const c = component()
      await c.start()
      const dialog = c.dialog()
      const staleStart = c.find(value => value.props['data-game-start'] !== undefined).props.onClick
      const staleFlips = c.cards().map(card => card.props.onClick)
      if (mode === 'button') await c.click(c.find(value => value.props['aria-label'] === '关闭游戏并清空本轮'))
      if (mode === 'cancel') dialog.props.onCancel(key('cancel'))
      if (mode === 'native') dialog.close()
      if (mode === 'hide') { c.document.hidden = true; c.listeners.get('visibilitychange')() }
      if (mode === 'unavailable') c.render(false)
      if (mode === 'unmount') c.unmount()
      await vue.nextTick()
      assert.equal(dialog.open, false)
      assert.equal(c.document.body.style.overflow, 'auto')
      assert.equal(c.listeners.size, 0)
      assert.equal(c.calls.filter(call => call[0] === 'focus').length, 1)
      assert.deepEqual(c.events, mode === 'unmount' ? [] : [['close']])
      staleStart({})
      for (const flip of staleFlips) flip({})
      dialog.props.onClose({})
      await vue.nextTick()
      assert.equal(c.cards().length, 0)
      assert.deepEqual(c.events, mode === 'unmount' ? [] : [['close']])
      c.unmount()
      assert.equal(c.calls.filter(call => call[0] === 'focus').length, 1)
    })
  }
})

test('safe dialog opening rejects unavailable/hidden/unsupported/thrown or silent failures with no scroll lock leak', async t => {
  for (const settings of [{ available: false }, { hidden: true }, { unsupported: true }, { failOpen: true }, { silentFailure: true }]) {
    await t.test(JSON.stringify(settings), async () => {
      const c = component(settings)
      assert.deepEqual(c.events, [['close']])
      assert.equal(c.document.body.style.overflow, 'auto')
      assert.equal(c.listeners.size, 0)
      await c.start()
      assert.equal(c.cards().length, 0)
      assert.deepEqual(c.events, [['close']])
      c.unmount()
    })
  }
})

test('hide before an input blocks playing and detached openers never receive focus; fresh mount waits for start', async () => {
  const c = component()
  c.document.hidden = true
  await c.start()
  assert.equal(c.cards().length, 0)
  c.opener.isConnected = false
  c.listeners.get('visibilitychange')()
  assert.equal(c.calls.filter(call => call[0] === 'focus').length, 0)
  c.unmount()
  const fresh = component()
  assert.equal(fresh.cards().length, 0)
  assert.deepEqual(fresh.events, [])
  fresh.unmount()
})

test('preexisting scroll lock is restored exactly and close never publishes unfinished round completion', async () => {
  const c = component({ overflow: 'clip' })
  await c.start()
  const groups = pairs(games.createMemoryRound(1))
  for (const pair of groups.slice(0, 3)) for (const index of pair) await c.flip(index)
  await c.flip(groups[3][0])
  assert.deepEqual(c.events, [])
  c.dialog().close()
  assert.equal(c.document.body.style.overflow, 'clip')
  assert.deepEqual(c.events, [['close']])
  c.unmount()
})

test('template compiles with named native controls, live feedback, reduced motion and no external side effects', () => {
  const result = compileTemplate({ source: descriptor.template.content, filename: filename.pathname, id: 'cat-games-test', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(result.errors, [])
  assert.match(source, /@close="close"/)
  assert.match(source, /@keyup.stop/)
  assert.match(source, /aria-live="polite"/)
  assert.match(source, /prefers-reduced-motion: reduce/)
  assert.match(source, /<Teleport to="body">/)
  assert.match(source, /完整胜局会在本机徽章中记录是否完成，并在本页临时排行榜留下匿名尝试次数/)
  assert.match(source, /刷新或离页清空排行，不保存牌局/)
  assert.match(source, /关闭、切到后台或离开即清空本轮牌局/)
  const helper = readFileSync(new URL('../src/nest/cat-games.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(source + helper, /localStorage|sessionStorage|fetch\(|sendBeacon|https?:\/\/|setTimeout|setInterval|requestAnimationFrame|Math\.random|AudioContext|Date\.now/)
})
