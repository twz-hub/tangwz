import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as game from '../src/nest/yarn-push.ts'
import * as replay from '../src/nest/yarn-push-replay.ts'

const date = value => new Date(`${value}T12:00:00`)
const plans = {
  porch: ['up', 'right', 'down', 'right', 'up'],
  window: ['right', 'up', 'left', 'up', 'right'],
  alcove: ['up', 'up', 'down', 'down', 'left', 'up', 'up'],
}
const solvedMoves = (round, path, today) => path.reduce((state, direction) => game.moveYarnPush(state, direction, today), round)

test('replay projection validates the canonical move sequence and exposes immutable start and move frames', () => {
  const initial = game.createYarnPushRound('porch')
  const pushed = game.moveYarnPush(initial, 'up')
  const walked = game.moveYarnPush(pushed, 'right')
  const snapshot = replay.createYarnPushReplay(walked)
  assert.ok(snapshot)
  assert.deepEqual(snapshot.frames.map(frame => [frame.index, frame.direction, frame.kind, frame.pushes]), [
    [0, null, 'start', 0], [1, 'up', 'push', 1], [2, 'right', 'walk', 1],
  ])
  assert.deepEqual(snapshot.frames.map(frame => [...frame.crates]), [[14, 16], [8, 16], [8, 16]])
  assert.equal(snapshot.frames[2].placed, 1)
  assert.ok(Object.isFrozen(snapshot) && Object.isFrozen(snapshot.frames) && Object.isFrozen(snapshot.frames[2].crates))
  assert.equal(replay.yarnPushReplayStatus(snapshot, 2), '门廊归位复盘，第 2 步：向右走一步；共 2 步中的 2 步，累计推动 1 次，已归位 1 / 2 箱。回看不会改变当前局面。')
  assert.equal(replay.yarnPushReplayCellLabel(snapshot, 2, 8), '复盘第 2 步，第 2 行第 3 列：毛线已归位')
})

test('replay rejects fabricated, reordered, truncated, invalid and active-day-mismatched paths', () => {
  let won = solvedMoves(game.createYarnPushRound('porch'), plans.porch)
  assert.equal(won.phase, 'won')
  assert.ok(replay.createYarnPushReplay(won))
  const initial = game.createYarnPushRound('porch')
  const step = game.moveYarnPush(initial, 'down')
  const next = game.moveYarnPush(step, 'up')
  for (const candidate of [
    { ...next, history: next.history.slice(0, -1) },
    { ...next, history: [next.history[1], next.history[0]] },
    { ...next, moves: 1 },
    { ...next, pushes: 2 },
    { ...next, player: 9 },
    { ...next, history: [{ ...initial.history[0], crates: [14, 14] }, ...next.history.slice(1)] },
    { ...next, phase: 'won' },
    { ...next, day: 'not-a-date' },
    { ...next, boardId: 'unknown' },
  ]) assert.equal(replay.createYarnPushReplay(candidate), null)
  const wrongDay = ['2026-12-18', '2026-12-19', '2026-12-20'].find(value => game.dailyYarnPushBoard(date(value)).id !== won.boardId)
  assert.ok(wrongDay)
  assert.equal(replay.createYarnPushReplay({ ...won, day: wrongDay }), null)
  assert.equal(replay.createYarnPushReplay({ ...won, day: '2026-02-31' }), null)
  assert.equal(replay.yarnPushReplayFrame(null, 0), null)
  assert.equal(replay.yarnPushReplayStatus(null, 0), '没有可回看的本局步骤。')
})

test('manual replay navigation clamps at boundaries and rejects stale indices/actions', () => {
  const round = solvedMoves(game.createYarnPushRound('porch'), plans.porch)
  const snapshot = replay.createYarnPushReplay(round)
  assert.deepEqual({ ...replay.yarnPushReplayNavigation(snapshot, 0) }, {
    index: 0, count: 6, canPrevious: false, canNext: true, first: 0, previous: 0, next: 1, last: 5,
  })
  assert.equal(replay.moveYarnPushReplay(snapshot, 0, 'previous'), 0)
  assert.equal(replay.moveYarnPushReplay(snapshot, 0, 'next'), 1)
  assert.equal(replay.moveYarnPushReplay(snapshot, 2, 'first'), 0)
  assert.equal(replay.moveYarnPushReplay(snapshot, 2, 'last'), 5)
  assert.equal(replay.moveYarnPushReplay(snapshot, 5, 'next'), 5)
  assert.equal(replay.moveYarnPushReplay(snapshot, 2, 'invalid'), null)
  assert.equal(replay.yarnPushReplayNavigation(snapshot, 6), null)
  assert.equal(replay.yarnPushReplayNavigation(snapshot, -1), null)
  assert.equal(replay.yarnPushReplayFrame(snapshot, 1.5), null)
  assert.equal(replay.yarnPushReplayCellLabel(snapshot, 1, -1), '')
})

test('replay projections cover each authored board and reveal only fixed one-step diffs', () => {
  for (const board of game.YARN_PUSH_BOARDS) {
    const won = solvedMoves(game.createYarnPushRound(board.id), plans[board.id])
    const snapshot = replay.createYarnPushReplay(won)
    assert.ok(snapshot, board.id)
    assert.equal(snapshot.frames.length, won.moves + 1)
    assert.equal(snapshot.frames[0].index, 0)
    assert.equal(snapshot.frames[0].kind, 'start')
    assert.equal(snapshot.frames.at(-1).kind, 'push')
    assert.equal(snapshot.frames.at(-1).placed, board.targets.length)
    assert.equal(snapshot.frames.at(-1).pushes, won.pushes)
    assert.equal(snapshot.frames.at(-1).newlyPlaced.length, 1)
    assert.ok(snapshot.frames.slice(1).every(frame => frame.directionLabel && ['walk', 'push'].includes(frame.kind)))
    assert.ok(snapshot.frames.slice(1).every(frame => frame.playerFrom !== null))
  }
})

test('daily selection is a stable local civil-date choice among three closed authored boards', () => {
  assert.equal(game.YARN_PUSH_BOARDS.length, 3)
  for (const board of game.YARN_PUSH_BOARDS) {
    assert.equal(board.width, 6)
    assert.equal(board.height, 6)
    assert.ok(Object.isFrozen(board) && Object.isFrozen(board.walls))
    assert.equal(board.crates.length, board.targets.length)
    for (let index = 0; index < 36; index++) {
      if (index < 6 || index >= 30 || index % 6 === 0 || index % 6 === 5) assert.ok(board.walls.includes(index))
    }
    assert.ok(game.createYarnPushRound(board.id))
  }
  const today = date('2026-12-17'), selected = game.dailyYarnPushBoard(today)
  assert.equal(game.dailyYarnPushBoard(today), game.dailyYarnPushBoard(new Date(2026, 11, 17, 23, 59)))
  assert.equal(game.yarnPushDay(today), '2026-12-17')
  const other = game.YARN_PUSH_BOARDS.find(board => board.id !== selected.id)
  assert.equal(game.createYarnPushRound(other.id, today), null)
  assert.equal(game.createYarnPushRound(selected.id, today).day, '2026-12-17')
  assert.equal(game.createYarnPushRound('unknown'), null)
  assert.equal(game.dailyYarnPushBoard(new Date(NaN)), null)
  assert.equal(game.createYarnPushRound(selected.id, new Date(NaN)), null)
})

test('walls, blocked pushes and invalid directions preserve the exact immutable snapshot', () => {
  const round = game.createYarnPushRound('porch')
  const atWall = game.moveYarnPush(round, 'left')
  assert.equal(game.moveYarnPush(atWall, 'left'), atWall)
  const pushed = game.moveYarnPush(round, 'up')
  assert.equal(game.moveYarnPush(pushed, 'up'), pushed)
  assert.equal(game.moveYarnPush(round, 'invalid'), round)
  assert.equal(Object.isFrozen(round), true)
  assert.equal(Object.isFrozen(pushed.history[0]), true)
  assert.equal(Object.isFrozen(pushed.crates), true)
  assert.equal(round.moves, 0)
})

test('one push is atomic and a legal walk changes no crate or push count', () => {
  const initial = game.createYarnPushRound('porch')
  const walked = game.moveYarnPush(initial, 'down')
  assert.equal(walked.player, initial.player + 6)
  assert.equal(walked.moves, 1)
  assert.equal(walked.pushes, 0)
  assert.equal(walked.crates, initial.crates)
  const pushed = game.moveYarnPush(initial, 'up')
  assert.equal(pushed.pushes, 1)
  assert.equal(pushed.moves, 1)
  assert.equal(pushed.player, initial.player - 6)
  assert.deepEqual(pushed.crates, [8, 16])
  assert.deepEqual(initial.crates, [14, 16])
})

test('each fixed board has a legal tokenized solving path and wins only at its final move', () => {
  for (const board of game.YARN_PUSH_BOARDS) {
    let round = game.createYarnPushRound(board.id)
    const original = round
    for (const [index, direction] of plans[board.id].entries()) {
      const next = game.moveYarnPush(round, direction)
      assert.notEqual(next, round, `${board.id} step ${index}`)
      assert.equal(next.phase, index === plans[board.id].length - 1 ? 'won' : 'playing')
      round = next
    }
    assert.equal(round.moves, plans[board.id].length)
    assert.ok(round.crates.every(cell => board.targets.includes(cell)))
    assert.equal(original.phase, 'playing')
    assert.equal(game.moveYarnPush(round, 'down'), round)
  }
})

test('undo restores counters and pose; wins and expired rounds cannot be revived', () => {
  const initial = game.createYarnPushRound('porch')
  const pushed = game.moveYarnPush(initial, 'up')
  const restored = game.undoYarnPush(pushed)
  assert.equal(restored.player, initial.player)
  assert.deepEqual(restored.crates, initial.crates)
  assert.equal(restored.moves, 0)
  assert.equal(restored.pushes, 0)
  assert.equal(restored.history.length, 0)
  assert.equal(game.undoYarnPush(initial), initial)
  const won = solvedMoves(initial, plans.porch)
  assert.equal(won.phase, 'won')
  assert.equal(game.undoYarnPush(won), won)
})

test('move limit is bounded and exhausting on a walk may be undone without a victory', () => {
  let round = game.createYarnPushRound('porch')
  for (let index = 0; index < game.YARN_PUSH_MAX_MOVES; index++) round = game.moveYarnPush(round, index % 2 ? 'up' : 'down')
  assert.equal(round.phase, 'exhausted')
  assert.equal(round.moves, game.YARN_PUSH_MAX_MOVES)
  assert.equal(round.history.length, game.YARN_PUSH_MAX_MOVES)
  assert.equal(game.moveYarnPush(round, 'right'), round)
  const undo = game.undoYarnPush(round)
  assert.equal(undo.phase, 'playing')
  assert.equal(undo.moves, 99)
  const almost = solvedMoves(game.createYarnPushRound('porch'), plans.porch.slice(0, -1))
  assert.equal(game.moveYarnPush({ ...almost, moves: 99 }, 'up').phase, 'won', 'final legal move may win at the cap')
})

test('date rollover expires the old board without swapping it or reviving on clock rollback', () => {
  const today = date('2026-12-17'), selected = game.dailyYarnPushBoard(today)
  const round = game.createYarnPushRound(selected.id, today)
  assert.equal(game.refreshYarnPushRound(round), round, 'omitting time must not infer that the day changed')
  const next = game.refreshYarnPushRound(round, date('2026-12-18'))
  assert.equal(next.phase, 'expired')
  assert.equal(next.boardId, round.boardId)
  assert.equal(next.history.length, 0)
  assert.equal(game.refreshYarnPushRound(next, today), next)
  assert.equal(game.moveYarnPush(next, 'down', today), next)
  assert.equal(game.undoYarnPush(next, today), next)
})

test('five recent anonymous scores compare only one fixed board and reject malformed wins', () => {
  const initial = game.createYarnPushRound('porch'), won = solvedMoves(initial, plans.porch)
  let scores = Object.freeze([])
  for (let index = 0; index < 8; index++) scores = game.recordYarnPushScore(scores, { ...won, moves: won.moves + index })
  assert.equal(scores.length, game.YARN_PUSH_SCORE_LIMIT)
  assert.deepEqual(game.rankYarnPushScores(scores, 'porch').map(row => row.moves), [8, 9, 10, 11, 12])
  assert.equal(game.rankYarnPushScores(scores, 'window').length, 0)
  assert.equal(game.recordYarnPushScore(scores, initial), scores)
  for (const invalid of [{ ...won, moves: NaN }, { ...won, pushes: .5 }, { ...won, crates: [8, 8] }, { ...won, moves: 101 }]) {
    assert.equal(game.recordYarnPushScore(scores, invalid), scores)
  }
  assert.deepEqual(Object.keys(scores[0]).sort(), ['boardId', 'moves', 'pushes'])
  assert.equal(Object.isFrozen(scores), true)
})

test('localized cells and immediate-move guides expose bounded fixed text and honest corner warnings', () => {
  const round = game.createYarnPushRound('porch')
  assert.match(game.yarnPushCellLabel(round, round.player), /麦麦/)
  assert.match(game.yarnPushCellLabel(round, 0), /墙/)
  assert.equal(game.yarnPushCellLabel(round, -1), '')
  assert.equal(game.yarnPushCellLabel(round, 999), '')
  assert.equal(game.getYarnPushMoveGuide(round, 'up').kind, 'push')
  assert.equal(game.getYarnPushMoveGuide(round, 'down').kind, 'walk')
  const wall = game.moveYarnPush(round, 'up')
  assert.match(game.getYarnPushMoveGuide(wall, 'up').label, /后面是墙/)
  const corner = { ...round, player: 9, crates: [8, 14] }
  assert.equal(game.getYarnPushMoveGuide(corner, 'left').corner, true)
  assert.equal(game.getYarnPushMoveGuide(corner, 'left').kind, 'push', 'warning does not secretly disable legal movement')
  assert.match(game.yarnPushRoundSummary(round), /已归位 0 \/ 2 箱/)
})

const filename = new URL('../src/components/NestYarnPush.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const sfc = parse(source).descriptor
const script = compileScript(sfc, { id: 'yarn-push-test' })
const template = compileTemplate({ source: sfc.template.content, filename: filename.pathname, id: 'yarn-push-test', compilerOptions: { bindingMetadata: script.bindings } })
assert.deepEqual(template.errors, [])
const js = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
function component(today = '2026-12-17') {
  const mounted = [], unmounted = [], listeners = new Map(), timers = new Map(), props = vue.reactive({ available: true, ready: true, isCurrent: () => true })
  let clock = date(today), uid = 0, timerId = 0
  class TestDate extends Date { constructor(...args) { super(...(args.length ? args : [clock.getTime()])) } }
  const document = { hidden: false, addEventListener: (name, callback) => listeners.set(name, callback), removeEventListener: name => listeners.delete(name) }
  const module = { exports: {} }, scope = vue.effectScope()
  vm.runInNewContext(js, { module, exports: module.exports, document, Date: TestDate,
    setTimeout(callback, delay) { const id = ++timerId; timers.set(id, { callback, delay }); return id },
    clearTimeout(id) { timers.delete(id) },
    require(id) {
      if (id === 'vue') return { ...vue, useId: () => `test-${uid++}`, onMounted: fn => mounted.push(fn), onBeforeUnmount: fn => unmounted.push(fn) }
      if (id === '@/nest/yarn-push') return game
      if (id === '@/nest/yarn-push-replay') return replay
      throw new Error(`Unexpected yarn-push dependency ${id}`)
    },

  })
  const setup = scope.run(() => module.exports.default.setup(props, { expose() {} }))
  mounted.forEach(fn => fn())
  return { setup, props, document, listeners, timers, setDay: day => { clock = date(day) },
    fireMidnight() { const [id, timer] = timers.entries().next().value; assert.ok(timer); timers.delete(id); timer.callback() },
    unmount() { unmounted.forEach(fn => fn()); scope.stop() } }
}
const click = (extra = {}) => ({ type: 'click', isTrusted: true, defaultPrevented: false, ...extra })

const inlineJs = ts.transpileModule(compileScript(sfc, { id: 'yarn-push-render-test', inlineTemplate: true }).content,
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
function renderedComponent() {
  const listeners = new Map(), timers = new Map()
  let timerId = 0, currentDate = date('2026-12-17')
  const document = { hidden: false, activeElement: null,
    addEventListener: (name, callback) => listeners.set(name, callback), removeEventListener: name => listeners.delete(name) }
  function all(node) { return [node, ...node.children.flatMap(all)] }
  function node(type, text = '') {
    return vue.markRaw({ type, text, children: [], props: {}, parent: null, style: {}, open: false,
      get isConnected() { return this.type === 'root' || !!this.parent?.isConnected },
      focus() { document.activeElement = this },
      contains(target) { return all(this).includes(target) },
      querySelector(selector) { return all(this).find(item => item.type === selector) ?? null } })
  }
  const root = node('root')
  const renderer = vue.createRenderer({
    createElement: type => node(type), createText: text => node('#text', text), createComment: text => node('#comment', text),
    setText(value, text) { value.text = text }, setElementText(value, text) { value.text = text; value.children = [] },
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
  })
  class TestDate extends Date { constructor(...args) { super(...(args.length ? args : [currentDate.getTime()])) } }
  const module = { exports: {} }
  vm.runInNewContext(inlineJs, { module, exports: module.exports, document, Date: TestDate,
    setTimeout(callback) { const id = ++timerId; timers.set(id, callback); return id }, clearTimeout(id) { timers.delete(id) },
    require(id) {
      if (id === 'vue') return vue
      if (id === '@/nest/yarn-push') return game
      if (id === '@/nest/yarn-push-replay') return replay
      throw new Error(`Unexpected rendered yarn-push dependency ${id}`)
    },
  })
  const app = renderer.createApp(module.exports.default, { available: true, ready: true, isCurrent: () => true })
  app.mount(root)
  return { app, document, root, timers, listeners, all: () => all(root),
    find: name => all(root).find(item => Object.hasOwn(item.props, name)),
    setDay: value => { currentDate = date(value) },
    text: value => all(value ?? root).map(item => item.text).join(' ') }
}

test('component opens an immutable, trusted-click replay without applying frames or changing scores', async () => {
  const c = component(), s = c.setup
  s.start(click())
  for (const direction of plans[s.round.value.boardId].slice(0, 2)) s.moveClick(direction, click())
  const before = s.round.value, scoreBefore = s.scores.value
  const focus = { isConnected: true, count: 0, focus() { this.count++ }, contains() { return false } }
  s.replaySurface.value = { contains() { return false }, focus() {} }
  s.recordsSurface.value = { open: true, contains() { return false } }
  s.replayOpener.value = focus
  s.openReplay(click({ isTrusted: false }))
  assert.equal(s.replay.value, null)
  s.openReplay(click())
  await vue.nextTick()
  assert.equal(s.replay.value.moves, before.moves)
  assert.equal(s.replayIndex.value, 0)
  assert.equal(focus.count, 0)
  assert.equal(s.replayCurrentFrame.value.kind, 'start')
  assert.equal(s.replayRows.value.length, 6)
  assert.equal(s.canUndo.value, false)
  const firstStep = s.replayAction(() => s.navigateReplay('next'))
  firstStep(click({ isTrusted: false }))
  assert.equal(s.replayIndex.value, 0)
  firstStep(click())
  assert.equal(s.replayIndex.value, 1)
  firstStep(click())
  assert.equal(s.replayIndex.value, 1, 'handler captured the previous replay epoch and index')
  s.moveClick('down', click())
  s.undoClick(click())
  assert.equal(s.round.value, before)
  assert.equal(s.scores.value, scoreBefore)
  s.closeReplay()
  await vue.nextTick()
  assert.equal(s.replay.value, null)
  assert.equal(s.round.value, before)
  assert.equal(focus.count, 1)
  c.unmount()
})

test('replay keyboard is scoped, manual, trusted, non-repeating and returns focus with Escape', async () => {
  const c = component(), s = c.setup
  s.start(click()); s.moveClick(plans[s.round.value.boardId][0], click())
  const surface = { isConnected: true, focused: 0, target: {}, focus() { this.focused++ }, contains(value) { return value === this.target } }
  const opener = { isConnected: true, focused: 0, focus() { this.focused++ }, contains() { return false } }
  s.recordsSurface.value = { open: true, contains() { return false } }
  s.replaySurface.value = surface
  s.replayOpener.value = opener
  s.openReplay(click())
  await vue.nextTick()
  assert.equal(surface.focused, 1, 'the current replay surface receives focus when its ref is mounted')
  let prevented = 0, stopped = 0
  const key = (name, extra = {}) => ({ type: 'keydown', key: name, isTrusted: true, defaultPrevented: false, repeat: false,
    target: null, currentTarget: null,
    preventDefault() { prevented++ }, stopPropagation() { stopped++ }, ...extra })
  const oldHandler = s.replayKeys()
  s.replaySurface.value = { ...surface, focus() {}, contains(value) { return value === surface.target } }
  for (const event of [key('ArrowRight', { isTrusted: false }), key('ArrowRight', { repeat: true }),
    key('ArrowRight', { isComposing: true }), key('ArrowRight', { keyCode: 229 }), key('ArrowRight', { ctrlKey: true })]) {
    event.target = surface.target; event.currentTarget = surface; oldHandler(event)
    assert.equal(s.replayIndex.value, 0)
  }
  const childEvent = key('ArrowRight', { target: {}, currentTarget: surface })
  oldHandler(childEvent); assert.equal(s.replayIndex.value, 0)
  const next = key('ArrowRight', { target: surface, currentTarget: surface })
  oldHandler(next)
  assert.equal(s.replayIndex.value, 1)
  assert.equal(prevented, 1); assert.equal(stopped, 1)
  const stale = oldHandler
  const end = s.replayKeys()
  const home = key('Home', { target: surface, currentTarget: surface }); end(home)
  assert.equal(s.replayIndex.value, 0)
  const ignored = key('End', { target: surface, currentTarget: surface }); stale(ignored)
  assert.equal(s.replayIndex.value, 0)
  const escape = key('Escape', { target: surface.target, currentTarget: surface })
  const escapeHandler = s.replayKeys()
  assert.equal(s.replaySurface.value.contains(escape.target), true)
  escapeHandler(escape)
  assert.deepEqual({ prevented, stopped }, { prevented: 3, stopped: 3 })
  await vue.nextTick()
  assert.equal(s.replay.value, null)
  assert.equal(surface.focused, 1)
  assert.equal(opener.focused, 1, 'closing restores the distinct opener, not the removed replay surface')
  c.unmount()
})

test('replay is cleared on source replacement, local-day rollover, hidden page, unavailable state and unmount', () => {
  for (const reason of ['move', 'undo', 'day', 'hidden', 'ready', 'available', 'composition', 'unmount']) {
    const c = component(), s = c.setup
    s.start(click())
    for (const direction of plans[s.round.value.boardId].slice(0, 2)) s.moveClick(direction, click())
    s.openReplay(click())
    assert.ok(s.replay.value, reason)
    const oldAction = s.replayAction(() => s.navigateReplay('last'))
    if (reason === 'move') s.round.value = game.moveYarnPush(s.round.value, plans[s.round.value.boardId][2])
    if (reason === 'undo') s.round.value = game.undoYarnPush(s.round.value)
    if (reason === 'day') { c.setDay('2026-12-18'); c.fireMidnight() }
    if (reason === 'hidden') { c.document.hidden = true; c.listeners.get('visibilitychange')() }
    if (reason === 'ready' || reason === 'available') c.props[reason] = false
    if (reason === 'composition') s.compositionStart()
    if (reason === 'unmount') c.unmount()
    assert.equal(s.replay.value, null, reason)
    oldAction(click())
    assert.equal(s.replay.value, null, `old replay callback stays invalid after ${reason}`)
    if (reason === 'undo') {
      s.openReplay(click())
      assert.equal(s.replay.value.moves, 1, 'only the remaining undo path can be reopened')
      assert.equal(s.replay.value.frames.length, 2)
    }
    if (reason !== 'unmount') c.unmount()
    assert.equal(s.replay.value, null)
    assert.equal(c.timers.size, 0)
  }
})

test('compiled template keeps replay inside existing collapsed records and actually routes manual keyboard events', async () => {
  const ui = renderedComponent()
  await vue.nextTick()
  const records = ui.find('data-yarn-push-records')
  assert.ok(records)
  assert.equal(records.props.open, undefined, 'records remain collapsed by default')
  assert.equal(ui.find('data-yarn-push-replay-open'), undefined)
  records.open = true
  records.props.onToggle({ currentTarget: records })
  ui.find('data-yarn-push-lazy-start').props.onClick(click())
  await vue.nextTick()
  const direction = plans[game.dailyYarnPushBoard(date('2026-12-17')).id][0]
  const move = ui.all().find(item => item.props['data-yarn-push-lazy-move'] === direction)
  move.props.onClick(click())
  await vue.nextTick()
  const opener = ui.find('data-yarn-push-replay-open')
  assert.equal(opener.parent, records, 'there is no new top-level visitor button')
  const before = ui.text(ui.find('data-yarn-push-lazy-status'))
  opener.props.onClick(click())
  await vue.nextTick()
  const surface = ui.find('data-yarn-push-replay')
  assert.equal(ui.document.activeElement, surface)
  assert.equal(surface.props.tabindex, '0')
  assert.equal(ui.find('data-yarn-push-live').props.inert, true)
  assert.equal(ui.find('data-yarn-push-live').style.display, 'none', 'only one board is visible during replay')
  assert.match(ui.text(ui.find('data-yarn-push-replay-status')), /起点/)
  const key = (name, target = surface) => ({ type: 'keydown', key: name, isTrusted: true, defaultPrevented: false, target, currentTarget: surface,
    preventDefault() { this.defaultPrevented = true }, stopPropagation() {} })
  surface.props.onKeydown(key('ArrowRight'))
  await vue.nextTick()
  assert.match(ui.text(ui.find('data-yarn-push-replay-status')), /第 1 步/)
  assert.equal(ui.text(ui.find('data-yarn-push-lazy-status')), before)
  const controls = ui.find('data-yarn-push-replay-move')
  surface.props.onKeydown(key('Escape', controls))
  await vue.nextTick()
  assert.equal(ui.find('data-yarn-push-replay'), undefined)
  assert.equal(ui.document.activeElement, opener)
  assert.equal(ui.find('data-yarn-push-live').props.inert, false)
  opener.props.onClick(click())
  await vue.nextTick()
  records.open = false
  records.props.onToggle({ currentTarget: records })
  await vue.nextTick()
  assert.equal(ui.find('data-yarn-push-replay'), undefined)
  assert.equal(ui.document.activeElement, records.querySelector('summary'), 'collapse restores a visible focus target')
  records.open = true
  records.props.onToggle({ currentTarget: records })
  await vue.nextTick()
  assert.equal(ui.find('data-yarn-push-replay'), undefined, 'reopening records never replays old state')
  opener.props.onClick(click())
  await vue.nextTick()
  assert.ok(ui.find('data-yarn-push-replay'))
  ui.setDay('2026-12-18')
  const midnight = ui.timers.values().next().value
  assert.equal(typeof midnight, 'function')
  midnight()
  await vue.nextTick()
  assert.equal(ui.find('data-yarn-push-replay'), undefined, 'midnight clears the old-day replay')
  assert.equal(ui.document.activeElement, ui.find('data-yarn-push-records').querySelector('summary'),
    'expiry while replay controls were focused restores focus to the records summary')
  ui.app.unmount()
  assert.equal(ui.listeners.size, 0)
  assert.ok(ui.timers.size <= 1, 'unmount clears the single midnight timer')
})

test('lazy component enforces trusted start and moves, supports undo, and records only real wins', () => {
  const c = component(), s = c.setup
  s.start(click({ isTrusted: false }))
  assert.equal(s.round.value, null)
  s.start(click())
  const id = s.round.value.boardId, first = s.round.value
  s.moveClick(plans[id][0], click({ isTrusted: false }))
  assert.equal(s.round.value, first)
  s.moveClick(plans[id][0], click()); s.undoClick(click())
  assert.equal(s.round.value.moves, 0)
  for (const direction of plans[id]) s.moveClick(direction, click())
  assert.equal(s.round.value.phase, 'won')
  assert.equal(s.scores.value.length, 1)
  s.moveClick('down', click())
  assert.equal(s.scores.value.length, 1)
  assert.equal(s.canUndo.value, false)
  c.unmount()
  assert.equal(s.round.value, null)
  assert.equal(s.scores.value.length, 0)
  assert.equal(c.listeners.size, 0)
  assert.equal(c.timers.size, 0)
  s.start(click())
  assert.equal(s.round.value, null)
})

test('component follows local-day changes without a stale computed board or mixing expired geometry', () => {
  const c = component(), s = c.setup
  s.start(click())
  const prior = s.round.value.boardId
  c.setDay('2026-12-18'); c.fireMidnight()
  assert.equal(s.round.value.phase, 'expired')
  assert.equal(s.board.value.id, prior)
  assert.equal(s.scores.value.length, 0)
  s.start(click())
  assert.equal(s.round.value.day, '2026-12-18')
  assert.equal(s.board.value.id, game.dailyYarnPushBoard(date('2026-12-18')).id)
  assert.notEqual(s.board.value.id, prior)
  c.unmount()
})

test('discarding an in-progress board needs a separate confirmation invalidated by new moves', () => {
  const c = component(), s = c.setup
  s.start(click()); s.moveClick(plans[s.round.value.boardId][0], click())
  const prior = s.round.value
  s.start(click())
  assert.equal(s.round.value, prior)
  assert.equal(s.pendingRestart.value, prior)
  s.cancelRestart(click()); assert.equal(s.pendingRestart.value, null)
  s.start(click()); s.confirmRestart(click())
  assert.equal(s.round.value.moves, 0)
  s.moveClick(plans[s.round.value.boardId][0], click()); s.start(click())
  s.undoClick(click()); s.confirmRestart(click())
  assert.equal(s.round.value.moves, 0)
  c.unmount()
})

test('keyboard remains board-scoped and ignores held keys, modifiers, IME and untrusted events', () => {
  const c = component(), s = c.setup
  s.start(click())
  const first = s.round.value, direction = plans[first.boardId][0]
  const keys = { up: 'ArrowUp', right: 'ArrowRight', down: 'ArrowDown', left: 'ArrowLeft' }
  const key = extra => ({ key: keys[direction], isTrusted: true, defaultPrevented: false,
    preventDefault() { this.prevented = true }, stopPropagation() { this.stopped = true }, ...extra })
  for (const extra of [{ repeat: true }, { isTrusted: false }, { isComposing: true }, { keyCode: 229 }, { ctrlKey: true }]) {
    s.keyboard(key(extra)); assert.equal(s.round.value, first)
  }
  const accepted = key({}); s.keyboard(accepted)
  assert.equal(s.round.value.moves, 1)
  assert.equal(accepted.prevented, true)
  assert.equal(accepted.stopped, true)
  const escape = key({ key: 'Escape' }); s.keyboard(escape)
  assert.equal(escape.stopped, undefined, 'Escape must reach the native dialog close handler')
  s.keyboard(key({ key: 'z' })); assert.equal(s.round.value.moves, 0)
  s.compositionStart(); s.moveClick(direction, click()); assert.equal(s.round.value.moves, 0)
  s.compositionEnd(); c.unmount()
})

test('hidden, unavailable and unloaded game states clear volatile rounds and reject stale actions', () => {
  for (const reason of ['hidden', 'available', 'ready']) {
    const c = component(), s = c.setup
    s.start(click())
    if (reason === 'hidden') { c.document.hidden = true; c.listeners.get('visibilitychange')() }
    else c.props[reason] = false
    assert.equal(s.round.value, null)
    assert.equal(s.scores.value.length, 0)
    s.start(click()); assert.equal(s.round.value, null)
    c.unmount()
  }
})

test('temporarily unavailable lazy entry prepares a fresh board when its parent becomes usable again', () => {
  const c = component(), s = c.setup
  const selected = s.selectedBoard.value
  c.props.available = false
  assert.equal(s.round.value, null)
  assert.equal(s.selectedBoard.value, selected)
  c.props.available = true
  assert.ok(s.selectedBoard.value)
  s.start(click())
  assert.equal(s.round.value.phase, 'playing')
  c.unmount()
})

test('optional lazy entry does not join canonical score/completion or use storage, network or timers', () => {
  const parent = readFileSync(new URL('../src/components/NestCatGames.vue', import.meta.url), 'utf8')
  assert.match(parent, /loader:\s*\(\)\s*=>\s*import\('\@\/components\/NestYarnPush\.vue'\)/)
  assert.match(parent, /<NestYarnPush\s+v-if="yarnPushOpen"/)
  assert.match(parent, /data-yarn-push-entry @toggle="yarnPushDisclosure"/)
  assert.doesNotMatch(parent, /PUZZLE_GAMES[^\n]*yarn-push/)
  assert.doesNotMatch(source, /localStorage|sessionStorage|safeStorage|fetch\(|setInterval|defineEmits/)
  assert.match(source, /setTimeout\(\(\) => \{ midnightTimer = null; refresh\(\) \}/)
  assert.match(source, /clearTimeout\(midnightTimer\)/)
  assert.match(source, /data-yarn-push-keyboard :onKeydown="boardKeys\(\)"/)
  assert.match(source, /data-yarn-push-replay-open/)
  assert.match(source, /data-yarn-push-replay-move/)
  assert.match(source, /data-yarn-push-replay-close/)
  assert.match(source, /createYarnPushReplay\(round\.value\)/)
  assert.match(source, /yarnPushReplayStatus/)
  assert.doesNotMatch(source, /setInterval|requestAnimationFrame/)
  assert.match(source, /role="table"/)
  assert.match(source, /role="row"/)
  assert.match(source, /role="cell"/)
  assert.match(source, /useId/)
  assert.match(source, /min-height: 44px/)
})
