import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as game from '../src/nest/yarn-push.ts'

const date = value => new Date(`${value}T12:00:00`)
const plans = {
  porch: ['up', 'right', 'down', 'right', 'up'],
  window: ['right', 'up', 'left', 'up', 'right'],
  alcove: ['up', 'up', 'down', 'down', 'left', 'up', 'up'],
}
const solvedMoves = (round, path, today) => path.reduce((state, direction) => game.moveYarnPush(state, direction, today), round)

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
  assert.match(source, /role="table"/)
  assert.match(source, /role="row"/)
  assert.match(source, /role="cell"/)
  assert.match(source, /useId/)
  assert.match(source, /min-height: 44px/)
})
