import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as game from '../src/nest/yarn-push.ts'
import * as replay from '../src/nest/yarn-push-replay.ts'
import * as replayMemory from '../src/nest/yarn-push-replay-memory.ts'
import * as replayTrail from '../src/nest/yarn-push-replay-trail.ts'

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

test('replay memory is versioned, bounded, immutable and isolated by authored board and path', () => {
  const porch = replay.createYarnPushReplay(solvedMoves(game.createYarnPushRound('porch'), plans.porch))
  const windowReplay = replay.createYarnPushReplay(solvedMoves(game.createYarnPushRound('window'), plans.window))
  assert.ok(porch && windowReplay)
  const porchMemory = replayMemory.rememberYarnPushReplayPosition(replayMemory.emptyYarnPushReplayMemory(), porch, 3, 5)
  assert.ok(porchMemory)
  const both = replayMemory.rememberYarnPushReplayPosition(porchMemory, windowReplay, 2, 10)
  assert.ok(both)
  assert.ok(Object.isFrozen(both) && Object.isFrozen(both.boards) && Object.isFrozen(both.boards.porch))
  const raw = replayMemory.serializeYarnPushReplayMemory(both)
  assert.ok(raw.length < replayMemory.YARN_PUSH_REPLAY_MEMORY_MAX_BYTES)
  const parsed = replayMemory.parseYarnPushReplayMemory(raw)
  assert.equal(parsed.status, 'valid')
  assert.deepEqual(replayMemory.lookupYarnPushReplayBookmark(parsed.memory, porch), { status: 'restored', cursor: 3, stepSize: 5 })
  assert.deepEqual(replayMemory.lookupYarnPushReplayBookmark(parsed.memory, windowReplay), { status: 'restored', cursor: 2, stepSize: 10 })
  const changed = replay.createYarnPushReplay(solvedMoves(game.createYarnPushRound('porch'), ['down', 'up']))
  assert.ok(changed)
  assert.equal(replayMemory.lookupYarnPushReplayBookmark(parsed.memory, changed).status, 'path-mismatch')
  for (const rawInvalid of [
    '{"version":2,"boards":{}}', '{"version":1,"boards":{"unknown":{"fingerprint":"v1-00000000","cursor":0,"stepSize":1}}}',
    '{"version":1,"boards":{"porch":{"fingerprint":"wrong","cursor":0,"stepSize":1}}}',
    '{"version":1,"boards":{"porch":{"fingerprint":"v1-00000000","cursor":101,"stepSize":1}}}',
    'x'.repeat(replayMemory.YARN_PUSH_REPLAY_MEMORY_MAX_BYTES + 1), '{not-json}',
  ]) assert.equal(replayMemory.parseYarnPushReplayMemory(rawInvalid).status, 'invalid')
  assert.equal(replayMemory.parseYarnPushReplayMemory(null).status, 'missing')
  const oversizedUtf8 = JSON.stringify({ version: 1, boards: {}, note: '麦'.repeat(1400) })
  assert.ok(oversizedUtf8.length < replayMemory.YARN_PUSH_REPLAY_MEMORY_MAX_BYTES)
  assert.equal(replayMemory.parseYarnPushReplayMemory(oversizedUtf8).status, 'invalid', 'the parser enforces encoded bytes rather than UTF-16 code units')
  assert.equal(replayMemory.rememberYarnPushReplayPosition(both, porch, 999, 1), null)
  assert.equal(replayMemory.rememberYarnPushReplayPosition(both, porch, 1, 2), null)
})

test('manual fast replay movement clamps without creating a second gameplay pose', () => {
  const initial = game.createYarnPushRound('porch')
  const round = solvedMoves(initial, plans.porch.slice(0, 4))
  const snapshot = replay.createYarnPushReplay(round)
  assert.ok(snapshot)
  assert.equal(replay.moveYarnPushReplayBy(snapshot, 1, 5), 4)
  assert.equal(replay.moveYarnPushReplayBy(snapshot, 4, -10), 0)
  assert.equal(replay.moveYarnPushReplayBy(snapshot, 2, 0), 2)
  assert.equal(replay.moveYarnPushReplayBy(snapshot, 2, 1.5), null)
  assert.equal(initial.moves, 0)
  assert.equal(round.moves, 4)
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
function component(today = '2026-12-17', storage = { get: () => null, set: () => true }) {
  const mounted = [], unmounted = [], listeners = new Map(), timers = new Map(), events = [], props = vue.reactive({ available: true, ready: true, isCurrent: () => true })
  let clock = date(today), uid = 0, timerId = 0
  class TestDate extends Date { constructor(...args) { super(...(args.length ? args : [clock.getTime()])) } }
  const document = { hidden: false, addEventListener: (name, callback) => listeners.set(name, callback), removeEventListener: name => listeners.delete(name) }
  const module = { exports: {} }, scope = vue.effectScope()
  vm.runInNewContext(js, { module, exports: module.exports, document, window: { localStorage: { getItem: key => storage.get(key) } }, Date: TestDate,
    setTimeout(callback, delay) { const id = ++timerId; timers.set(id, { callback, delay }); return id },
    clearTimeout(id) { timers.delete(id) },
    require(id) {
      if (id === 'vue') return { ...vue, useId: () => `test-${uid++}`, onMounted: fn => mounted.push(fn), onBeforeUnmount: fn => unmounted.push(fn) }
      if (id === '@/nest/yarn-push') return game
      if (id === '@/nest/yarn-push-replay') return replay
      if (id === '@/nest/yarn-push-replay-memory') return replayMemory
      if (id === '@/nest/yarn-push-replay-trail') return replayTrail
      if (id === '@/utils') return { safeStorage: storage }
      throw new Error(`Unexpected yarn-push dependency ${id}`)
    },

  })
  const setup = scope.run(() => module.exports.default.setup(props, { expose() {}, emit: (...args) => events.push(args) }))
  mounted.forEach(fn => fn())
  return { setup, props, events, document, listeners, timers, setDay: day => { clock = date(day) },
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
  vm.runInNewContext(inlineJs, { module, exports: module.exports, document, window: { localStorage: { getItem: () => null } }, Date: TestDate,
    setTimeout(callback) { const id = ++timerId; timers.set(id, callback); return id }, clearTimeout(id) { timers.delete(id) },
    require(id) {
      if (id === 'vue') return vue
      if (id === '@/nest/yarn-push') return game
      if (id === '@/nest/yarn-push-replay') return replay
      if (id === '@/nest/yarn-push-replay-memory') return replayMemory
      if (id === '@/nest/yarn-push-replay-trail') return replayTrail
      if (id === '@/utils') return { safeStorage: { get: () => null, set: () => true } }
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

test('replay remembers only a matching cursor and step size, while canonical play remains untouched', () => {
  let raw = null
  const storage = {
    get: () => raw,
    set: (_key, value) => { raw = value; return true },
    getItem: () => raw,
  }
  const c = component('2026-12-17', storage), s = c.setup
  s.start(click())
  const direction = plans[s.round.value.boardId][0]
  s.moveClick(direction, click())
  const before = s.round.value
  s.openReplay(click())
  assert.equal(s.replayIndex.value, 0)
  s.navigateReplayBy(1)
  const stored = JSON.parse(raw)
  assert.equal(stored.version, 1)
  assert.equal(stored.boards[s.replay.value.boardId].cursor, 1)
  s.replayStepChange()({ type: 'change', isTrusted: true, defaultPrevented: false, target: { value: '5' } })
  assert.equal(s.replayStepSize.value, 5)
  s.closeReplay()
  const laterDate = ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'].find(value => game.dailyYarnPushBoard(date(value)).id === before.boardId)
  assert.ok(laterDate)
  assert.equal(s.round.value, before)
  assert.equal(s.scores.value.length, 0)
  c.unmount()
  const later = component(laterDate, storage), restored = later.setup
  assert.equal(restored.selectedBoard.value, before.boardId, 'a later date selects the same authored fixed board')
  assert.equal(restored.round.value, null, 'the bookmark cannot restore a game board')
  restored.start(click())
  restored.moveClick(direction, click())
  const freshRound = restored.round.value
  assert.notEqual(freshRound, before)
  assert.notEqual(freshRound.day, before.day)
  restored.openReplay(click())
  assert.equal(restored.replayIndex.value, 1)
  assert.match(restored.replayNotice.value, /已恢复/)
  assert.equal(restored.replayStepSize.value, 5)
  assert.equal(restored.round.value, freshRound)
  assert.equal(restored.scores.value.length, 0)
  restored.navigateReplayBy(10)
  assert.equal(restored.replayIndex.value, 1)
  later.unmount()
})

test('corrupt or denied replay memory degrades in the replay status and never blocks play', () => {
  let raw = '{"version":99,"boards":{}}'
  const storage = { get: () => raw, getItem: () => raw, set: () => false }
  const c = component('2026-12-17', storage), s = c.setup
  s.start(click())
  s.moveClick(plans[s.round.value.boardId][0], click())
  const before = s.round.value
  s.openReplay(click())
  assert.equal(s.replayIndex.value, 0)
  assert.match(s.replayNotice.value, /内容无效/)
  assert.match(s.replayNotice.value, /本机回看记忆/)
  raw = JSON.stringify({ version: 1, boards: {} })
  s.navigateReplay('next')
  assert.equal(s.replayIndex.value, 1)
  assert.match(s.replayNotice.value, /无法写入/)
  s.closeReplay()
  s.moveClick('down', click())
  assert.notEqual(s.round.value, before)
  c.unmount()
})

test('denied local replay reads remain usable and never overwrite unrelated saved state', () => {
  let writes = 0
  const c = component('2026-12-17', {
    get() { throw new Error('storage is denied') },
    set() { writes++; return false },
  }), s = c.setup
  s.start(click())
  s.moveClick(plans[s.round.value.boardId][0], click())
  const before = s.round.value
  s.openReplay(click())
  assert.match(s.replayNotice.value, /无法读取/)
  s.navigateReplay('next')
  assert.equal(s.replayIndex.value, 1)
  assert.match(s.replayNotice.value, /无法读取/)
  assert.equal(writes, 0)
  assert.equal(s.round.value, before)
  c.unmount()
})

test('PageUp and PageDown use the selected manual stride without intercepting nested controls', () => {
  const c = component(), s = c.setup
  s.start(click())
  for (const direction of plans[s.round.value.boardId]) s.moveClick(direction, click())
  const before = s.round.value
  s.openReplay(click())
  s.replayStepChange()({ type: 'change', isTrusted: true, defaultPrevented: false, target: { value: '5' } })
  const surface = {}
  const key = (name, target = surface) => ({ type: 'keydown', key: name, target, currentTarget: surface,
    isTrusted: true, defaultPrevented: false, preventDefault() { this.defaultPrevented = true }, stopPropagation() {} })
  const down = key('PageDown')
  s.replayKeys()(down)
  assert.equal(s.replayIndex.value, Math.min(5, before.moves))
  assert.equal(down.defaultPrevented, true)
  const nested = key('PageUp', {})
  s.replayKeys()(nested)
  assert.equal(nested.defaultPrevented, false, 'native select/button key handling remains available')
  s.replayKeys()(key('PageUp'))
  assert.equal(s.replayIndex.value, 0)
  assert.equal(s.round.value, before)
  c.unmount()
})

test('step directory clicks are trusted, epoch-scoped, local-only, and clear temporary comparison on collapse', () => {
  const c = component(), s = c.setup
  s.start(click())
  for (const direction of plans[s.round.value.boardId]) s.moveClick(direction, click())
  const live = s.round.value, scores = s.scores.value
  s.openReplay(click())
  assert.ok(s.replay.value, 'valid played path opens replay')
  assert.ok(s.replayTrail.value, 'validated replay produces a trail')
  assert.equal(s.enabled.value, true)
  const summary = { focused: 0, focus() { this.focused++ } }
  const surface = vue.markRaw({ open: true,
    contains: target => target === c.document.activeElement, querySelector: () => summary })
  s.trailSurface.value = surface
  s.trailDisclosure({ currentTarget: surface })
  assert.equal(s.trailOpen.value, true)
  const oldFilter = s.trailAction(() => s.filterTrail('push'))
  oldFilter(click({ isTrusted: false }))
  assert.equal(s.trailFilter.value, 'all')
  const acceptedFilter = s.trailAction(() => s.filterTrail('push'))
  acceptedFilter(click())
  assert.equal(s.trailFilter.value, 'push')
  assert.deepEqual(s.visibleTrail.value.entries.map(entry => entry.index), [1, 5])
  const filteredStale = s.trailAction(() => s.filterTrail('placed'))
  const allFilter = s.trailAction(() => s.filterTrail('all'))
  allFilter(click())
  filteredStale(click())
  assert.equal(s.trailFilter.value, 'all', 'changing filter invalidates previously rendered controls')
  s.trailAction(() => s.visitTrail(999))(click())
  assert.equal(s.replayIndex.value, 0, 'nonmember step cannot be selected')
  const goToThree = s.trailAction(() => s.visitTrail(3))
  goToThree(click())
  assert.equal(s.replayIndex.value, 3)
  assert.equal(s.round.value, live)
  assert.equal(s.scores.value, scores)
  assert.deepEqual(c.events, [], 'browsing never emits the explicit keepsake request')
  s.trailAction(s.pinTrail)(click())
  assert.equal(s.trailAnchor.value, 3)
  assert.ok(s.trailComparison.value)
  const staleJump = s.trailAction(() => s.visitTrail(4))
  s.replayAction(() => s.navigateReplay('first'))(click())
  staleJump(click())
  assert.equal(s.replayIndex.value, 0, 'cursor change invalidates old directory handlers')
  c.document.activeElement = {}
  surface.open = false
  s.trailDisclosure({ currentTarget: surface })
  assert.equal(s.trailOpen.value, false)
  assert.equal(s.trailAnchor.value, null)
  assert.equal(s.trailFilter.value, 'all')
  assert.equal(s.trailPage.value, 0)
  assert.equal(summary.focused, 1, 'collapsing a focused directory restores focus to its summary')
  c.unmount()
})

test('directory paging never moves playback, hidden-page targets expire, and only explicit jumps write the existing bookmark', () => {
  const saved = new Map(), writes = []
  const c = component('2026-12-17', { get: key => saved.get(key) ?? null,
    set(key, value) { saved.set(key, value); writes.push([key, value]); return true } }), s = c.setup
  s.start(click())
  assert.equal(s.round.value.boardId, 'porch')
  for (let i = 0; i < 100; i++) s.moveClick(i % 2 ? 'up' : 'down', click())
  const live = s.round.value
  s.openReplay(click())
  const surface = vue.markRaw({ open: true, contains() { return false } })
  s.trailSurface.value = surface
  s.trailDisclosure({ currentTarget: surface })
  const oldPageJump = s.trailAction(() => s.visitTrail(1))
  s.trailAction(() => s.pageTrail(1))(click())
  assert.equal(s.trailPage.value, 1)
  assert.equal(s.replayIndex.value, 0)
  assert.deepEqual(s.visibleTrail.value.entries.map(entry => entry.index), [6, 7, 8, 9, 10, 11])
  oldPageJump(click())
  assert.equal(s.replayIndex.value, 0)
  s.trailAction(s.pinTrail)(click())
  assert.equal(writes.length, 0, 'opening, filtering, paging and clipping have no persistence side effects')
  s.trailAction(() => s.visitTrail(6))(click())
  assert.equal(s.replayIndex.value, 6)
  assert.equal(writes.length, 1)
  assert.equal(writes[0][0], replayMemory.YARN_PUSH_REPLAY_MEMORY_KEY)
  const memory = JSON.parse(writes[0][1])
  assert.deepEqual(Object.keys(memory.boards.porch).sort(), ['cursor', 'fingerprint', 'stepSize'])
  assert.equal(memory.boards.porch.cursor, 6)
  s.trailAction(() => s.visitTrailNeighbour('previous'))(click())
  assert.equal(s.replayIndex.value, 5)
  assert.equal(s.trailPage.value, 0, 'an explicit neighbour jump finds its filtered page')
  s.trailAction(() => s.filterTrail('push'))(click())
  assert.equal(s.visibleTrail.value.count, 0)
  s.trailAction(() => s.visitTrailNeighbour('next'))(click())
  assert.equal(s.replayIndex.value, 5, 'no invented pushes appear in a walk-only path')
  assert.equal(s.round.value, live)
  assert.equal(s.scores.value.length, 0)
  assert.equal(c.events.length, 0)
  const oldJump = s.trailAction(() => s.filterTrail('all'))
  c.props.isCurrent = () => false
  oldJump(click())
  assert.equal(s.replay.value, null)
  assert.equal(s.trailAnchor.value, null)
  c.unmount()
})

test('only an explicit trusted final-frame confirmation emits the isolated replay keepsake', () => {
  const c = component(), s = c.setup
  s.start(click())
  for (const direction of plans[s.round.value.boardId]) s.moveClick(direction, click())
  const before = s.round.value, scoreBefore = s.scores.value
  s.openReplay(click())
  s.navigateReplay('last')
  assert.equal(s.replayFinished.value, true)
  const untrusted = s.replayKeepsakeAction()
  untrusted(click({ isTrusted: false }))
  assert.deepEqual(c.events, [])
  const confirm = s.replayKeepsakeAction()
  confirm(click())
  assert.equal(c.events[0][0], 'replay-keepsake')
  assert.equal(c.events[0][1], before.boardId)
  assert.equal(typeof c.events[0][2], 'function')
  c.events[0][2]('full')
  assert.match(s.replayNotice.value, /已满/)
  assert.equal(s.replayKeepsakeSent.value, true, 'a final-frame attempt is single-use even when the existing album is full')
  assert.equal(s.round.value, before)
  assert.equal(s.scores.value, scoreBefore)
  assert.equal(s.replayKeepsakeSent.value, true)
  s.replayKeepsakeAction()(click())
  assert.equal(c.events.length, 1, 'the same replay confirmation cannot be sent twice')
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
    s.trailSurface.value = vue.markRaw({ open: true, contains() { return false } })
    s.trailDisclosure({ currentTarget: s.trailSurface.value })
    s.trailAction(s.pinTrail)(click())
    assert.equal(s.trailOpen.value, true)
    assert.equal(s.trailAnchor.value, 0)
    const oldTrailAction = s.trailAction(() => s.visitTrail(1))
    const oldAction = s.replayAction(() => s.navigateReplay('last'))
    if (reason === 'move') s.round.value = game.moveYarnPush(s.round.value, plans[s.round.value.boardId][2])
    if (reason === 'undo') s.round.value = game.undoYarnPush(s.round.value)
    if (reason === 'day') { c.setDay('2026-12-18'); c.fireMidnight() }
    if (reason === 'hidden') { c.document.hidden = true; c.listeners.get('visibilitychange')() }
    if (reason === 'ready' || reason === 'available') c.props[reason] = false
    if (reason === 'composition') s.compositionStart()
    if (reason === 'unmount') c.unmount()
    assert.equal(s.replay.value, null, reason)
    assert.equal(s.trailAnchor.value, null, reason)
    assert.equal(s.trailOpen.value, false, reason)
    assert.equal(s.trailPage.value, 0, reason)
    oldTrailAction(click())
    assert.equal(s.trailAnchor.value, null)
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
  const selectedBoard = game.dailyYarnPushBoard(date('2026-12-17')).id
  for (const direction of plans[selectedBoard]) {
    const move = ui.all().find(item => item.props['data-yarn-push-lazy-move'] === direction)
    move.props.onClick(click())
    await vue.nextTick()
  }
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
  const trailDisclosure = ui.find('data-yarn-push-trail')
  assert.ok(trailDisclosure)
  assert.equal(trailDisclosure.props.open, undefined, 'the step directory stays collapsed until requested')
  assert.equal(ui.find('data-yarn-push-trail-list'), undefined)
  trailDisclosure.open = true
  trailDisclosure.props.onToggle({ currentTarget: trailDisclosure })
  await vue.nextTick()
  const trailSummary = ui.find('data-yarn-push-trail-summary')
  assert.match(ui.text(trailSummary), /全部位置/)
  assert.equal(trailDisclosure.props['aria-describedby'], trailSummary.props.id)
  assert.equal(trailDisclosure.props.onToggle != null, true)
  const filters = ui.all().filter(item => Object.hasOwn(item.props, 'data-yarn-push-trail-filter'))
  assert.equal(filters.length, 3)
  assert.equal(filters[0].props['aria-pressed'], true)
  filters[1].props.onClick(click())
  await vue.nextTick()
  assert.match(ui.text(ui.find('data-yarn-push-trail-summary')), /推动毛线箱/)
  const pushSteps = ui.all().filter(item => Object.hasOwn(item.props, 'data-yarn-push-trail-step'))
  assert.deepEqual(pushSteps.map(item => Number(item.props['data-yarn-push-trail-step'])), [1, 5])
  assert.equal(Number(pushSteps[0].props['data-yarn-push-trail-step']), 1, 'the first crate placement is also a push')
  pushSteps[0].props.onClick(click())
  await vue.nextTick()
  assert.equal(ui.find('data-yarn-push-replay').props['aria-label'], '本局步骤复盘（只读）')
  assert.equal(ui.all().find(item => Number(item.props['data-yarn-push-trail-step']) === 1).props['aria-current'], 'step')
  assert.equal(ui.find('data-yarn-push-trail-pin').props.disabled, false)
  ui.find('data-yarn-push-trail-pin').props.onClick(click())
  await vue.nextTick()
  assert.ok(ui.find('data-yarn-push-trail-comparison'))
  ui.find('data-yarn-push-trail-pin').props.onClick(click())
  await vue.nextTick()
  trailDisclosure.props.onToggle({ currentTarget: trailDisclosure })
  await vue.nextTick()
  const step5 = ui.all().find(item => Number(item.props['data-yarn-push-trail-step']) === 5)
  step5.props.onClick(click())
  await vue.nextTick()
  assert.match(ui.text(ui.find('data-yarn-push-trail-comparison')), /第 1 步与当前第 5 步/)
  trailDisclosure.open = false
  trailDisclosure.props.onToggle({ currentTarget: trailDisclosure })
  await vue.nextTick()
  assert.equal(ui.find('data-yarn-push-trail-list'), undefined, 'collapsing clears all directory details')
  assert.equal(ui.find('data-yarn-push-trail-comparison'), undefined, 'the temporary comparison is cleared')
  trailDisclosure.open = true
  trailDisclosure.props.onToggle({ currentTarget: trailDisclosure })
  await vue.nextTick()
  assert.match(ui.text(ui.find('data-yarn-push-trail-summary')), /全部位置/)
  assert.equal(ui.all().find(item => Number(item.props['data-yarn-push-trail-step']) === 5).props['aria-current'], 'step')
  assert.equal(ui.find('data-yarn-push-trail-unpin'), undefined)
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
  assert.doesNotMatch(source, /sessionStorage|fetch\(|setInterval|requestAnimationFrame/)
  assert.match(source, /localStorage\.getItem\(YARN_PUSH_REPLAY_MEMORY_KEY\)/)
  assert.match(source, /defineEmits<[\s\S]*replay-keepsake/)
  assert.match(source, /setTimeout\(\(\) => \{ midnightTimer = null; refresh\(\) \}/)
  assert.match(source, /clearTimeout\(midnightTimer\)/)
  assert.match(source, /data-yarn-push-keyboard :onKeydown="boardKeys\(\)"/)
  assert.match(source, /data-yarn-push-replay-open/)
  assert.match(source, /data-yarn-push-replay-move/)
  assert.match(source, /data-yarn-push-replay-close/)
  assert.match(source, /data-yarn-push-trail/)
  assert.match(source, /data-yarn-push-trail-filter/)
  assert.match(source, /data-yarn-push-trail-step/)
  assert.match(source, /data-yarn-push-trail-comparison/)
  assert.match(source, /createYarnPushReplay\(round\.value\)/)
  assert.match(source, /yarnPushReplayStatus/)
  assert.doesNotMatch(source, /setInterval|requestAnimationFrame/)
  assert.match(source, /role="table"/)
  assert.match(source, /role="row"/)
  assert.match(source, /role="cell"/)
  assert.match(source, /useId/)
  assert.match(source, /min-height: 44px/)
})
