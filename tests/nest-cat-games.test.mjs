import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileStyle, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as games from '../src/nest/cat-games.ts'
import * as records from '../src/nest/game-record.ts'

function pairs(round) {
  return [...new Set(round.cards.map(card => card.pair))].map(pair => round.cards.flatMap((card, index) => card.pair === pair ? [index] : []))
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

test('six-pair challenge is a separate frozen round with a bounded attempt score and capped streak reward', () => {
  const round = games.createMemoryChallengeRound(23)
  assert.equal(round.cards.length, 12)
  assert.equal(round.maxMoves, games.MEMORY_CHALLENGE_MAX_MOVES)
  assert.equal(round.phase, 'playing')
  assert.ok(Object.isFrozen(round) && Object.isFrozen(round.cards))
  for (const pair of pairs(round)) assert.equal(pair.length, 2)
  let wonRound = round
  for (const pair of pairs(round)) for (const index of pair) wonRound = games.flipMemoryChallengeCard(wonRound, index)
  assert.equal(wonRound.phase, 'won')
  assert.equal(wonRound.moves, 6)
  assert.equal(wonRound.bestStreak, 6)
  assert.equal(games.flipMemoryChallengeCard(wonRound, 0), wonRound)
  let exhausted = games.createMemoryChallengeRound(23)
  const groups = pairs(exhausted)
  for (let move = 0; move < games.MEMORY_CHALLENGE_MAX_MOVES; move++) {
    const firstPair = groups[move % groups.length]
    const secondPair = groups[(move + 1) % groups.length]
    exhausted = games.flipMemoryChallengeCard(exhausted, firstPair[0])
    exhausted = games.flipMemoryChallengeCard(exhausted, secondPair[0])
    if (move + 1 < games.MEMORY_CHALLENGE_MAX_MOVES) exhausted = games.concealMemoryChallengeMismatch(exhausted)
  }
  assert.equal(exhausted.phase, 'exhausted')
  assert.equal(exhausted.moves, games.MEMORY_CHALLENGE_MAX_MOVES)
  assert.equal(games.flipMemoryChallengeCard(exhausted, 0), exhausted)
})

function dailyMaskPress(mask, index) {
  for (const cell of [index, index - 3, index + 3, ...(index % 3 ? [index - 1] : []), ...(index % 3 < 2 ? [index + 1] : [])]) if (cell >= 0 && cell < 9) mask ^= 1 << cell
  return mask
}
test('daily lights uses browser-local date seed, guarantees a short solution and expires exactly at local midnight', () => {
  const morning = new Date(2026, 11, 14, 0, 1)
  const sameDay = new Date(2026, 11, 14, 23, 59)
  const nextDay = new Date(2026, 11, 15, 0, 0)
  const round = games.createDailyLightsRound(morning)
  assert.equal(round.day, '2026-12-14')
  assert.deepEqual(round, games.createDailyLightsRound(sameDay))
  assert.notDeepEqual(round, games.createDailyLightsRound(nextDay))
  assert.ok(Object.isFrozen(round))
  assert.throws(() => games.dailyGameDay(new Date(NaN)), RangeError)
  assert.equal(games.dailyGameDay(new Date('2026-12-14T23:30:00-08:00')), '2026-12-15', 'the browser-local calendar day, not the ISO timestamp day, defines the boundary')
  for (const index of [-1, 9, 1.5, NaN, '1']) assert.equal(games.pressDailyLight(round, index, morning), round)
  let won = round
  const presses = []
  for (let mask = 0; mask < 512; mask++) {
    let board = 0
    for (let cell = 0; cell < 9; cell++) if (mask & (1 << cell)) board = dailyMaskPress(board, cell)
    if (board === round.lights) { for (let cell = 0; cell < 9; cell++) if (mask & (1 << cell)) presses.push(cell); break }
  }
  assert.ok(presses.length > 0 && presses.length <= 9, 'seed scrambling is solvable in at most nine moves')
  for (const index of presses) won = games.pressDailyLight(won, index, sameDay)
  assert.equal(won.phase, 'won')
  assert.equal(won.lights, 0)
  assert.equal(won.moves, presses.length)
  assert.equal(games.pressDailyLight(won, 0, sameDay), won)
  const expired = games.pressDailyLight(round, 0, nextDay)
  assert.equal(expired.phase, 'expired')
  assert.equal(expired.moves, 0)
  assert.equal(games.pressDailyLight(expired, 0, nextDay), expired)
  let exhausted = { ...round, lights: 511, moves: games.DAILY_LIGHTS_MAX_MOVES - 1 }
  exhausted = games.pressDailyLight(exhausted, 4, morning)
  assert.equal(exhausted.phase, 'exhausted')
  assert.equal(exhausted.moves, games.DAILY_LIGHTS_MAX_MOVES)
  assert.equal(games.pressDailyLight(exhausted, 4, morning), exhausted)
})

test('daily Vue game keeps same-date best in the panel only, resets on date boundary, and never emits canonical completion', async () => {
  const c = component({ today: '2026-12-14T12:00:00' })
  await c.selectGame('daily-lights')
  assert.match(c.text(), /开始每日熄灯/)
  assert.equal(c.dailyCells().length, 0)
  await c.start()
  const cells = () => c.dailyCells()
  assert.equal(cells().length, 9)
  assert.match(c.text(), /今日本机匿名榜：\s*暂无胜局/)
  const day = new Date(2026, 11, 14, 12)
  const initial = games.createDailyLightsRound(day)
  assert.equal(cells().filter(cell => cell.props['aria-pressed'] === true).length, initial.lights.toString(2).split('1').length - 1)
  const winningMoves = []
  for (let mask = 0; mask < 512; mask++) {
    let board = 0
    for (let index = 0; index < 9; index++) if (mask & (1 << index)) board = dailyMaskPress(board, index)
    if (board === initial.lights) { for (let index = 0; index < 9; index++) if (mask & (1 << index)) winningMoves.push(index); break }
  }
  for (const index of winningMoves) await c.click(cells()[index])
  assert.match(c.text(), /今日熄灯完成/)
  assert.equal(c.best('daily-lights'), `最佳 ${winningMoves.length} 步`)
  assert.match(c.text(), new RegExp(`本页最佳 ${winningMoves.length} 步`))
  assert.deepEqual(c.events, [], 'daily challenge is isolated from canonical completion events')
  for (let run = 1; run < 7; run++) {
    await c.start()
    for (const index of winningMoves) await c.click(cells()[index])
  }
  assert.deepEqual(c.writes, [[games.puzzleBestKey('daily-lights'), String(winningMoves.length)]])
  assert.equal((c.text().match(/\d+\. \d+ 步/g) ?? []).length, 5, 'only five local scores are kept')
  await c.start()
  assert.equal(cells().filter(cell => cell.props['aria-pressed'] === true).length, initial.lights.toString(2).split('1').length - 1, 'restart repeats the daily seed')
  assert.match(c.text(), new RegExp(`今日本机匿名榜：\\s*1\\. ${winningMoves.length} 步`))
  assert.equal(c.find(node => node.props['data-daily-reset'] !== undefined).props.disabled, false)
  await c.click(c.find(node => node.props['data-daily-reset'] !== undefined))
  assert.ok(c.find(node => node.props['data-daily-reset-confirm'] !== undefined), 'clearing requires a second explicit action')
  await c.click(c.find(node => node.props['data-daily-reset-cancel'] !== undefined))
  assert.match(c.text(), new RegExp(`今日本机匿名榜：\\s*1\\. ${winningMoves.length} 步`))
  await c.click(c.find(node => node.props['data-daily-reset'] !== undefined))
  await c.click(c.find(node => node.props['data-daily-reset-confirm'] !== undefined))
  assert.match(c.text(), /今日本机匿名榜：\s*暂无胜局/)
  assert.match(rowText(c, 'daily-lights'), new RegExp(`本机 ${winningMoves.length} 步.*已获得`), 'clearing the daily board leaves the cross-date best intact')
  c.document.hidden = true
  c.listeners.get('visibilitychange')()
  c.document.hidden = false
  await vue.nextTick()
  await vue.nextTick()
  assert.equal(c.dailyCells().length, 0)
  assert.deepEqual(c.events, [['close']])
  c.unmount()
})

test('daily local best and puzzle clear on close or unmount, and stale board callbacks cannot score', async t => {
  for (const mode of ['close', 'unmount']) await t.test(mode, async () => {
    const c = component()
    await c.selectGame('daily-lights'); await c.start()
    const stale = c.dailyCells()[0].props.onClick
    if (mode === 'close') c.dialog().close()
    else c.unmount()
    stale({}); await vue.nextTick()
    assert.equal(c.dailyCells().length, 0)
    if (mode === 'close') assert.match(c.text(), /今日本机匿名榜：\s*暂无胜局/)
    else assert.equal(c.text().includes('本页今日最佳'), false)
    assert.deepEqual(c.events, mode === 'close' ? [['close']] : [])
    c.unmount()
  })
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
const { descriptor, errors: parseErrors } = parse(source)
assert.deepEqual(parseErrors, [])
const templateResult = compileTemplate({ source: descriptor.template.content, filename: 'NestCatGames.vue', id: 'wall-stats-template' })
assert.deepEqual(templateResult.errors, [])
const script = compileScript(descriptor, { id: 'cat-games-test', inlineTemplate: true })
const compiled = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

// Mount the actual compiled SFC with real Vue reactivity/lifecycles and native-dialog stand-ins.
// The host uses a controllable in-memory safeStorage stand-in.
function component(settings = {}) {
  const calls = [], events = [], listeners = new Map(), downloads = []
  class HTMLElement {
    isConnected = true
    focus(options) { calls.push(['focus', options]) }
  }
  const opener = new HTMLElement()
  class TestDate extends Date {
    constructor(...args) { super(...(args.length ? args : [settings.today ?? '2026-12-14T12:00:00'])) }
  }
  const localValues = settings.localValues ?? new Map()
  const reads = [], writes = []
  const safeStorage = {
    get(key) { reads.push(key); return settings.readFails ? null : localValues.get(key) ?? null },
    set(key, value) {
      writes.push([key, value])
      if (settings.storageFails) return false
      localValues.set(key, value)
      return true
    },
  }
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
  const revokedUrls = []
  const URL = { createObjectURL(blob) { downloads.push(blob); return `blob:achievement-${downloads.length}` }, revokeObjectURL(url) { revokedUrls.push(url) } }
  const Blob = class TestBlob { constructor(parts, options) { this.parts = parts; this.type = options?.type } }
  const module = { exports: {} }
  document.createElement = type => {
    assert.equal(type, 'a')
    return { href: '', download: '', click() { downloads.push({ href: this.href, download: this.download }) } }
  }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, document, HTMLElement, Date: TestDate, URL, Blob,
    require(id) {
      if (id === 'vue') return { ...vue, useId: () => settings.uid ?? 'cat-games-test' }
      if (id === '@/utils') return { safeStorage }
      if (id === '@/nest/cat-games') return games
      if (id === '@/nest/game-record') return records
      throw new Error(`Unexpected game dependency: ${id}`)
    },
  })
  const Component = module.exports.default
  let available = settings.available ?? true
  let currentGame = settings.currentGame !== false
  function render(value = available) {
    available = value
    renderer.render(vue.h(Component, { available, isCurrentGame: () => currentGame, ...settings.props, onResetRecord: () => events.push(['resetRecord']), onClose: () => events.push(['close']), onCompleted: (game, moves) => events.push(['completed', game, moves]) }), root)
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
  const dailyCells = () => all().filter(value => value.props['data-daily-cell'] !== undefined)
  const sequenceSteps = () => all().filter(value => value.props['data-sequence-step'] !== undefined)
  const challengeCards = () => all().filter(value => value.props['data-challenge-card'] !== undefined)
  const yarnBaskets = () => all().filter(value => value.props['data-yarn-basket'] !== undefined)
  async function click(value) {
    assert.ok(value)
    value.props.onClick?.({ type: 'click', isTrusted: true })
    // Model native summary defaults, including mutually exclusive named disclosures.
    if (value.type === 'summary' && value.parent.type === 'details') {
      const details = value.parent
      details.open = !details.open
      if (details.open && details.props.name && all().includes(details)) {
        for (const other of all()) {
          if (other !== details && other.type === 'details' && other.props.name === details.props.name) other.open = false
        }
      }
    }
    await vue.nextTick()
  }
  const start = () => click(find(value => value.props['data-game-start'] !== undefined))
  const selectGame = game => click(find(value => value.props['data-game-select'] === game))
  const flip = index => click(cards()[index])
  const text = () => all().map(value => value.text).join(' ')
  const best = game => find(node => node.props['data-game-best'] === game)?.text
  return { localValues, reads, writes, downloads, revokedUrls, best, document, opener, calls, events, listeners, render, dialog, cards, sequenceSteps, challengeCards, dailyCells, yarnBaskets, click, start, selectGame, flip, text, find,
    setCurrentGame(value) { currentGame = value },
    unmount() { renderer.render(null, root) } }
}
function key(key, extra = {}) {
  return { key, isComposing: false, keyCode: 0, stopped: false, prevented: false,
    stopPropagation() { this.stopped = true }, preventDefault() { this.prevented = true }, ...extra }
}
async function win(c, seed = 1) {
  for (const pair of pairs(games.createMemoryRound(seed))) for (const index of pair) await c.flip(index)
}

test('per-game score keys and parsers reject malformed, unsafe and out-of-range local values', () => {
  const limits = {
    'memory-challenge': [6, games.MEMORY_CHALLENGE_MAX_MOVES],
    sequence: [3, games.SEQUENCE_LEVELS.length * games.SEQUENCE_MAX_ATTEMPTS],
    'daily-lights': [1, games.DAILY_LIGHTS_MAX_MOVES], sliding: [1, games.SLIDING_MAX_MOVES],
    maze: [3, games.MAZE_MAX_MOVES], 'yarn-sort': [20, games.YARN_SORT_LEVELS.length * games.YARN_SORT_MAX_MOVES],
  }
  assert.deepEqual([...games.PUZZLE_GAMES].sort(), Object.keys(limits).sort())
  for (const [game, [min, max]] of Object.entries(limits)) {
    assert.equal(games.puzzleBestKey(game), `tangwz:nest-puzzle-best:v1:${game}`)
    for (const score of [min, max]) {
      assert.equal(games.isPuzzleScore(game, score), true)
      assert.equal(games.parsePuzzleBest(game, String(score)), score)
    }
    for (const score of [min - 1, max + 1, 1.5, NaN, Infinity, '3', null]) assert.equal(games.isPuzzleScore(game, score), false)
    for (const raw of ['', ' ', '+3', '03', '3.0', '1e1', 'NaN', 'Infinity', '-1', '9999', '1'.repeat(80)]) assert.equal(games.parsePuzzleBest(game, raw), null)
  }
  assert.equal(games.isPuzzleScore('__proto__', 1), false)
  assert.equal(games.parsePuzzleBest('__proto__', '1'), null)
})

const wall = c => c.find(node => node.props['data-game-achievement-wall'] !== undefined)
const wallSummary = c => wall(c).children.find(node => node.type === 'summary')
const wallStats = (c, scope = 'all') => c.find(node => node.props['data-game-wall-stats'] === scope)?.text
const wallStatsTable = (c, scope = 'all') => c.find(node => node.props['data-game-wall-stats-table'] === scope)
const descendants = node => [node, ...node.children.flatMap(descendants)]
const badgeHint = c => { const node = c.find(value => value.props['data-game-badge-progress'] !== undefined); return node ? nodeText(node) : undefined }
const wallRow = (c, game) => c.find(node => node.props['data-game-achievement'] === game)
const rowText = (c, game) => nodeText(wallRow(c, game))
const achievement = (c, game) => c.find(node => node.props['data-game-achievement-detail'] === game)
const achievementSummary = (c, game) => achievement(c, game).children.find(node => node.type === 'summary')
const achievementTrend = c => c.find(node => node.props['data-game-achievement-trend'] !== undefined)
const retainedAchievementValues = c => descendants(c.find(node => node.props['data-game-retained-table'] !== undefined))
  .filter(node => node.props['data-game-retained-row'] !== undefined)
  .map(node => [node.props['data-game-retained-row'], ...node.children.filter(child => child.type === 'td').map(nodeText)])

// Expectations are independent of the generated wall. Scores use the existing units.
const wallGames = [
  ['memory', '记忆翻牌', '记忆搭档', '一局找齐四对卡片', 5, '次尝试'],
  ['memory-challenge', '六对挑战', '六对巧手', '24 次尝试内找齐六对', 8, '次尝试'],
  ['sequence', '日常排序', '日常编排师', '从第一关连续排对三关，中途不重开', 7, '次尝试'],
  ['daily-lights', '每日熄灯', '晚安小屋', '27 步内熄灭所有灯', 4, '步'],
  ['sliding', '数字滑块', '拼图巧匠', '120 步内排好 1–8，空格在末尾', 30, '步'],
  ['maze', '毛线球迷宫', '寻宝向导', '24 步内找齐三个毛线球', 14, '步'],
  ['yarn-sort', '毛线归筐', '收纳能手', '从第一关连续完成三关归筐，中途不重开', 38, '步'],
]

test('achievement management changes only stable display order, composes with filters, and rejects stale or inactive actions', async t => {
  const ownerRecord = records.recordGameWin(records.createGameRecord(), 'memory', 6)
  const localValues = new Map([
    [games.puzzleBestKey('memory-challenge'), '6'],
    [games.puzzleBestKey('sequence'), '6'], [games.puzzleBestKey('maze'), '12'],
  ])
  const c = component({ props: { record: ownerRecord, memoryWon: true }, localValues })
  t.after(() => c.unmount())
  await c.start()
  const [first, second] = pairs(games.createMemoryRound(1))[0]
  await c.flip(first)
  const round = c.cards()[first]
  const hint = badgeHint(c), writes = [...c.writes], events = [...c.events], reads = [...c.reads]
  await c.click(wallSummary(c))
  const management = value => c.find(node => node.props['data-game-achievement-management'] === value)
  const labels = () => c.find(node => node.props['data-game-achievement-management'] === 'catalog')
    .parent.children.filter(node => node.type === 'button').map(node => [node.props['data-game-achievement-management'], node.props['aria-pressed']])
  assert.deepEqual(labels(), [['catalog', true], ['pending-first', false], ['earned-first', false]])
  assert.deepEqual(visibleGames(c), wallGames.map(([id]) => id))
  const captured = management('pending-first').props.onClick
  for (const event of [null, {}, { type: 'keydown', isTrusted: true }, { type: 'click', isTrusted: false },
    { type: 'click', isTrusted: true, isComposing: true }, { type: 'click', isTrusted: true, keyCode: 229 }]) captured(event)
  c.setCurrentGame(false); captured(filterClick); c.setCurrentGame(true)
  c.dialog().props.onCompositionstart(key('Process')); captured(filterClick); c.dialog().props.onCompositionend(key('Process')); captured(filterClick)
  await vue.nextTick()
  assert.deepEqual(labels()[0], ['catalog', true], 'invalid and inactive callbacks do not reorder')
  const order = value => {
    management(value).props.onClick(filterClick)
    return vue.nextTick().then(() => visibleGames(c))
  }
  assert.deepEqual(await order('pending-first'), ['daily-lights', 'sliding', 'yarn-sort', 'memory', 'memory-challenge', 'sequence', 'maze'])
  assert.deepEqual(await order('earned-first'), ['memory', 'memory-challenge', 'sequence', 'maze', 'daily-lights', 'sliding', 'yarn-sort'])
  const stale = management('pending-first').props.onClick
  await c.click(filterButton(c, '待获得'))
  stale(filterClick); await vue.nextTick()
  assert.deepEqual(labels()[2], ['earned-first', true], 'filter updates retire prior management callbacks')
  assert.deepEqual(visibleGames(c), ['daily-lights', 'sliding', 'yarn-sort'])
  await c.click(wallGameButton(c, 'daily-lights'))
  assert.deepEqual(visibleGames(c), ['daily-lights'])
  assert.equal(c.find(node => node.props['data-game-wall-empty'] !== undefined), undefined)
  await c.click(wallGameButton(c, 'sequence'))
  assert.deepEqual(visibleGames(c), [], 'presentation ordering composes with an empty game filter')
  await c.click(c.find(node => node.props['data-game-wall-reset'] !== undefined))
  assert.deepEqual(visibleGames(c), ['memory', 'memory-challenge', 'sequence', 'maze', 'daily-lights', 'sliding', 'yarn-sort'])
  const preHide = management('pending-first').props.onClick
  c.document.hidden = true; c.listeners.get('visibilitychange')(); c.document.hidden = false
  preHide(filterClick); await vue.nextTick()
  assert.equal(c.dialog().open, false)
  assert.deepEqual(c.events, [['close']])
  assert.deepEqual(c.writes, writes)
  assert.deepEqual(c.events.slice(1), [])
  assert.deepEqual(c.reads, reads)
  assert.match(badgeHint(c), /下一枚徽章「六对巧手」/, 'closing clears the current game and recalculates existing next-badge guidance')
  assert.notEqual(round, undefined)
  assert.deepEqual(c.cards(), [], 'hide closes and clears the live round rather than altering its score')
  c.unmount()
  assert.ok(events.length === 0)
})

test('badge progress counts real board objectives without turning attempts into completion', () => {
  const memory = games.createMemoryRound(1)
  assert.equal(games.gameBadgeProgress(memory, 0, null), '本局配对 0 / 4，还差 4 对')
  const partial = games.flipMemoryCard(memory, memory.cards.findIndex(card => card.pair === memory.cards[0].pair))
  assert.equal(games.gameBadgeProgress(partial, 0, null), '本局配对 0 / 4，还差 4 对')
  const maze = games.createMazeRound(1)
  assert.equal(games.gameBadgeProgress({ ...maze, collected: [maze.treats[0]] }, 0, null), '已找到 1 个毛线球，还差 2 个')
  const sliding = games.createSlidingRound(1)
  assert.match(games.gameBadgeProgress(sliding, 0, null), /^当前有 \d+ 个格子未归位$/)
  const daily = games.createDailyLightsRound(new Date(2026, 11, 14))
  assert.equal(games.litCellCount(daily), 3)
  assert.equal(games.gameBadgeProgress(daily, 0, '2026-12-14'), '本局还有 3 格灯亮着')
  assert.equal(games.gameBadgeProgress(daily, 0, '2026-12-15'), '题目已过期，请重新开始')
  const sequence = games.createSequenceRound(0)
  assert.equal(games.gameBadgeProgress(sequence, 0, null), '连续过关 0 / 3，还差 3 关')
  assert.equal(games.gameBadgeProgress({ ...sequence, phase: 'exhausted' }, 0, null), '本关已结束，请重新开始本关')
  const yarn = games.createYarnSortRound(0)
  assert.equal(games.gameBadgeProgress(yarn, 0, null), '连续过关 0 / 3，还差 3 关')
})

test('badge progress distinguishes earned, unearned and complete states without mutating rounds', () => {
  const round = games.createMemoryRound(2)
  const before = structuredClone(round)
  assert.equal(games.gameBadgeProgress({ ...round, phase: 'won' }, 0, null), '本局已完成，徽章尚未记录')
  assert.equal(games.gameBadgeProgress(round, 3, null), '本局配对 0 / 4，还差 4 对')
  assert.equal(games.gameBadgeProgress({ ...games.createSequenceRound(2), phase: 'won' }, 2, null), '本局已完成，徽章尚未记录')
  assert.equal(games.gameBadgeProgress({ ...games.createYarnSortRound(2), phase: 'won' }, 2, null), '本局已完成，徽章尚未记录')
  assert.deepEqual(round, before)
})

test('wall derives frozen rows from validated records and independent badge flags, with no storage or round dependency', () => {
  const owner = { record: { version: 1, memoryBestMoves: 5, extra: 1 }, memoryWon: 'true', recordStorageAvailable: true }
  const scores = Object.freeze({ 'memory-challenge': 5, sequence: '3', 'daily-lights': 28, sliding: NaN, maze: 3.5, 'yarn-sort': 19, other: 42 })
  const temp = new Set(['sequence', 'maze'])
  const empty = games.deriveGameAchievementWall(owner, scores, temp)
  assert.ok(Object.isFrozen(empty) && Object.isFrozen(empty.rows) && empty.rows.every(Object.isFrozen))
  assert.deepEqual(empty.rows.map(row => row.id), wallGames.map(([id]) => id))
  assert.equal(empty.bestCount, 0)
  assert.equal(empty.earnedCount, 0)
  assert.ok(empty.rows.every(row => !row.earned && row.best === null && row.scope === null))
  owner.memoryWon = true
  const mixed = games.deriveGameAchievementWall(owner, { ...scores, sequence: 4, 'yarn-sort': 20 }, temp)
  assert.equal(mixed.earnedCount, 3)
  assert.ok(Object.isFrozen(mixed.earnedRows))
  assert.deepEqual(mixed.earnedRows.map(row => row.id), ['memory', 'sequence', 'yarn-sort'])
  assert.ok(mixed.earnedRows.every(row => mixed.rows.includes(row)), 'the card reuses the canonical rows')
  assert.equal(mixed.bestCount, 2)
  assert.equal(mixed.memory.best, null)
  assert.equal(mixed.memory.earned, true, 'clearing a score cannot erase the independent badge')
  assert.equal(mixed.rows.find(row => row.id === 'sequence').scope, '本弹窗')
  assert.equal(mixed.rows.find(row => row.id === 'yarn-sort').scope, '本机')
  assert.deepEqual([...temp], ['sequence', 'maze'])
  assert.equal(empty.memory.earned, false, 'older snapshots remain unchanged')
})

test('achievement conditions are fixed immutable copies and ignore forged IDs, scores and labels', () => {
  for (const game of [['maze'], { toString() { throw Error('unexpected coercion') } }, new String('sequence'), 'memory', 'constructor']) {
    assert.equal(games.isPuzzleScore(game, 6), false)
    assert.equal(games.parsePuzzleBest(game, '6'), null)
  }
  const scores = Object.assign(Object.create({ maze: 10 }), {
    memory: 4, unknown: 9, rule: 'forged', 'memory-challenge': { value: 6, earned: true }, sequence: 7,
  })
  Object.defineProperty(scores, 'daily-lights', { get() { throw Error('score getter') } })
  const owner = { record: { version: 1, memoryBestMoves: 4 }, memoryWon: 1, recordStorageAvailable: 'yes', goal: 'forged' }
  const temporary = new Set(['sequence'])
  const view = games.deriveGameAchievementWall(owner, scores, temporary)
  scores.sequence = 20
  temporary.clear()
  owner.record.memoryBestMoves = 12
  assert.equal(view.rows.length, 7)
  assert.equal(view.memory.earned, false)
  assert.equal(view.memory.best, 4)
  assert.equal(view.memory.scope, '本页（保存未确认）')
  assert.deepEqual(view.rows.filter(row => row.earned).map(row => [row.id, row.best, row.scope]), [['sequence', 7, '本弹窗']])
  for (const [index, row] of view.rows.entries()) {
    assert.equal(row.goal, wallGames[index][3])
    assert.ok(row.rule && !row.rule.includes('forged'))
    assert.throws(() => { row.rule = 'forged' }, TypeError)
    assert.throws(() => { row.goal = 'forged' }, TypeError)
  }
})

test('empty wall places seven named goals in one labelled read-only list and rejects corrupt or unrelated history', () => {
  const props = { record: { version: 2, memoryBestMoves: 4 }, challengeBestMoves: 6 }
  const localValues = new Map(games.PUZZLE_GAMES.map(game => [games.puzzleBestKey(game), '03']))
  const c = component({ props, localValues })
  const details = wall(c), summary = wallSummary(c)
  assert.equal(details.type, 'details')
  assert.equal(details.props.open, undefined)
  assert.match(summary.text, /游戏成就墙 · 有纪录 0 \/ 7 · 已获徽章 0 \/ 7/)
  assert.equal(wallStats(c), '成就统计 · 全部 7 款 · 已获徽章 0，待获 7 · 有纪录 0（本机保存 0，临时保留 0），无纪录 7')
  assert.equal(wallStats(c, 'filtered'), undefined)
  const table = wallStatsTable(c)
  assert.ok(table)
  assert.equal(table.children.find(node => node.type === 'caption').text, '全部七款游戏统计')
  assert.equal(descendants(table).filter(node => node.type === 'tr').length, 5)
  for (const scope of ['local', 'temporary', 'none', 'total']) {
    const row = c.find(node => node.props['data-game-wall-stats-row'] === scope)
    assert.ok(row)
    const expected = scope === 'none' ? ['7', '0', '7', '0', '7', '0%']
      : scope === 'total' ? ['7', '0', '7', '0', '7', '0%'] : ['0', '0', '0', '0', '0', '0%']
    assert.deepEqual(Array.from(row.children.slice(1), node => node.children[0]?.text ?? node.text), expected)
  }
  const region = c.find(node => node.props['data-game-wall-stats-scroll'] === 'all')
  assert.equal(region.props.tabindex, '0')
  assert.equal(region.props['aria-labelledby'], 'cat-games-test-wall-stats-all-caption')
  assert.equal(region.props['aria-describedby'], 'cat-games-test-wall-stats-note')
  assert.equal(table.props['aria-describedby'], 'cat-games-test-wall-stats-note')
  assert.match(c.find(node => node.props['data-game-wall-stats-note'] !== undefined).text, /0 款按 0% 计.*不汇总不同游戏的成绩单位/)
  const statsButtons = descendants(table).filter(node => node.type === 'button')
  assert.deepEqual(statsButtons, [], 'tables are read-only and do not alter the game')
  assert.match(source, /:aria-labelledby="`\$\{id\}-wall-stats-\$\{stats.key\}-caption`"/)
  const list = details.children.find(node => node.type === 'ul')
  assert.equal(list.props['aria-labelledby'], summary.props.id)
  const description = details.children.find(node => node.props.id === list.props['aria-describedby'])
  assert.match(description.text, /记忆搭档沿用访客徽章，与四对最佳分别记录/)
  assert.match(description.text, /不另存，也不计入访客成就/)
  assert.deepEqual(list.children.filter(node => node.type === 'li').map(node => node.props['data-game-achievement']), wallGames.map(([id]) => id))
  for (const [id, name, badge, goal] of wallGames) {
    const row = wallRow(c, id)
    assert.equal(row.parent, list)
    for (const text of [name, badge, '尚未获得', goal, '暂无纪录']) assert.ok(nodeText(row).includes(text), `${id}: ${text}`)
    const icon = row.children.find(node => node.type === 'svg')
    assert.equal(icon.props['aria-hidden'], 'true')
    assert.equal(icon.children.some(child => child.type === 'path'), false)
  }
  function checkReadOnly(node) {
    if (node.props['data-game-achievement-trend-tools'] !== undefined) return
    if (node.props['data-game-achievement-management'] !== undefined
      || node.props['data-game-trend-range'] !== undefined
      || node.props['data-game-trend-reset'] !== undefined
      || node.props['data-game-trend-metric'] !== undefined
      || node.props['data-game-trend-relation'] !== undefined
      || node.props['data-game-achievement-export-preview'] !== undefined
      || node.props['data-game-achievement-export-cancel'] !== undefined
      || node.props['data-game-achievement-export-confirm'] !== undefined
      || node.props['data-game-statistics-export-preview'] !== undefined
      || node.props['data-game-statistics-export-cancel'] !== undefined
      || node.props['data-game-statistics-export-confirm'] !== undefined
      || node.props['data-game-trend-clear-history'] !== undefined
      || node.props['data-game-statistics-management'] !== undefined
      || node.props['data-game-statistics-management-key'] !== undefined
      || node.props['data-game-achievement-trend-baseline'] !== undefined) return
    assert.ok(!['button', 'input', 'a'].includes(node.type))
    assert.ok(!Object.keys(node.props).some(prop => /^on[A-Z]/.test(prop)))
    node.children.forEach(checkReadOnly)
  }
  // The management-order controls are presentation-only; filter groups remain the other actionable controls.
  assert.equal(details.children.filter(node => node.props.class === 'wall-filter').length, 8)
  assert.equal(details.children.some(node => node.props['data-game-wall-empty'] !== undefined), false)
  for (const child of details.children) {
    if (child.props.class !== 'wall-filter' && child.props['data-game-wall-reset'] === undefined
      && !child.children.some(node => node.props['data-game-statistics-export-preview'] !== undefined
        || node.props['data-game-statistics-export-cancel'] !== undefined
        || node.props['data-game-statistics-export-confirm'] !== undefined
        || node.props['data-game-statistics-management'] !== undefined)) checkReadOnly(child)
  }
  const management = descendants(details).find(node => node.props['data-game-achievement-management'] !== undefined)
  assert.equal(management.props.role, 'group')
  assert.deepEqual(management.children.filter(node => node.type === 'button').map(node => node.text), ['图鉴顺序', '待获得优先', '已获得优先'])
  assert.ok(management.children.filter(node => node.type === 'button').every(node => typeof node.props.onClick === 'function'))
  assert.deepEqual(c.events, [])
  assert.deepEqual(c.writes, [])
  c.unmount()
})

const filterButton = (c, label) => c.find(node => node.type === 'button' && node.text === label)
const visibleGames = c => wall(c).children.find(node => node.type === 'ul')?.children
  .filter(node => node.type === 'li').map(node => node.props['data-game-achievement']) ?? []

test('wall intersects badge and best filters without changing the active board, confirmation, picker or share card', async t => {
  const props = { record: records.recordGameWin(records.createGameRecord(), 'memory', 6), memoryWon: false }
  const c = component({ props, localValues: new Map([[games.puzzleBestKey('sequence'), '6']]) })
  t.after(() => c.unmount())
  await c.start()
  const [first, second] = pairs(games.createMemoryRound(1))[0]
  await c.flip(first)
  await c.click(gameControl(c, 'reset'))
  const confirm = gameControl(c, 'confirm'), card = c.cards()[first], match = c.cards()[second].props.onClick
  const reads = [...c.reads], hint = badgeHint(c)
  await c.click(wallSummary(c))
  const groups = wall(c).children.filter(node => node.props.role === 'group' && node.props['data-game-statistics-management'] === undefined)
  assert.deepEqual(groups.map(node => node.props['aria-label']), ['按徽章筛选', '按最佳纪录筛选', '按成绩保存范围筛选', '按成就状态筛选', '按游戏筛选成就'])
  const labels = [['全部徽章', '已获得', '待获得'], ['全部纪录', '有纪录', '无纪录']]
  for (const [i, group] of groups.slice(0, 2).entries()) {
    const buttons = group.children.filter(node => node.type === 'button')
    assert.deepEqual(buttons.map(node => node.text), labels[i])
    assert.ok(buttons.every(node => node.props.type === 'button' && !node.props.disabled))
    assert.deepEqual(buttons.map(node => node.props['aria-pressed']), [true, false, false])
  }
  const scopeButtons = groups[2].children.filter(node => node.type === 'button')
  assert.deepEqual(scopeButtons.map(node => node.text), ['全部范围', '本机保存', '临时保留', '无纪录'])
  assert.deepEqual(scopeButtons.map(node => node.props['aria-pressed']), [true, false, false, false])
  const stateButtons = groups[3].children.filter(node => node.type === 'button')
  assert.deepEqual(stateButtons.map(node => node.text), ['全部状态 7', '已获得状态 1', '待获得状态 6'])
  assert.deepEqual(stateButtons.map(node => node.props['aria-pressed']), [true, false, false])
  const count = () => c.find(node => node.props['data-game-wall-count'] !== undefined)
  assert.equal(count().props.role, 'status')
  assert.equal(count().props['aria-atomic'], 'true')
  const ids = wallGames.map(([id]) => id)
  const reset = () => c.find(node => node.props['data-game-wall-reset'] !== undefined)
  for (const [badge, badgeLabel] of labels[0].entries()) {
    await c.click(filterButton(c, badgeLabel))
    for (const [best, bestLabel] of labels[1].entries()) {
      await c.click(filterButton(c, bestLabel))
      const expected = ids.filter(id => (!badge || (id === 'sequence') === (badge === 1))
        && (!best || ['memory', 'sequence'].includes(id) === (best === 1)))
      assert.deepEqual(visibleGames(c), expected)
      const selected = groups.flatMap(group => group.children.filter(node => node.props['aria-pressed']).map(node => node.text))
      assert.deepEqual(selected, [badgeLabel, bestLabel, '全部范围', '全部状态 ' + expected.length, `全部游戏 ${expected.length}`])
      assert.ok(nodeText(count()).includes(expected.length ? `${expected.length} / 7 款游戏` : '没有符合条件'))
      assert.equal(!!reset(), badge !== 0 || best !== 0, 'reset appears only while a filter is active')
      assert.equal(badgeHint(c), hint)
      assert.equal(gameControl(c, 'confirm'), confirm)
      assert.equal(c.cards()[first], card)
      assert.equal(card.props['aria-pressed'], true)
      assert.ok(ids.every(id => c.best(id)), 'the picker stays complete')
      checkShare(c, 2, ['日常编排师'])
    }
  }
  match({}); await vue.nextTick()
  assert.match(c.text(), /已配对 1 \/ 4，尝试 1 次/)
  assert.deepEqual(c.events, [])
  assert.deepEqual(c.writes, [])
  assert.deepEqual(c.reads, reads)
})

test('wall scope filtering composes with badge and record state and resets without changing a live game', async t => {
  const props = {
    record: records.recordGameWin(records.createGameRecord(), 'memory', 7),
    memoryWon: true, recordStorageAvailable: false,
  }
  const localValues = new Map([
    [games.puzzleBestKey('memory-challenge'), '8'],
    [games.puzzleBestKey('sequence'), '6'],
  ])
  const c = component({ props, localValues, storageFails: true })
  t.after(() => c.unmount())
  await c.selectGame('memory-challenge'); await c.start(); await winChallenge(c, 1)
  await c.selectGame('memory'); await c.start(); await c.flip(pairs(games.createMemoryRound(1))[0][0])
  await c.click(wallSummary(c))
  const groups = wall(c).children.filter(node => node.props.role === 'group')
  const scopeGroup = groups[2]
  const stateGroup = groups[3]
  const scopeButton = value => scopeGroup.children.find(node => node.type === 'button' && node.props['data-game-wall-scope'] === value)
  const stateButton = value => stateGroup.children.find(node => node.type === 'button' && node.props['data-game-wall-state'] === value)
  const reset = () => c.find(node => node.props['data-game-wall-reset'] !== undefined)
  const count = () => c.find(node => node.props['data-game-wall-count'] !== undefined)
  assert.deepEqual(scopeGroup.children.filter(node => node.type === 'button').map(node => node.text), ['全部范围', '本机保存', '临时保留', '无纪录'])
  assert.deepEqual(stateGroup.children.filter(node => node.type === 'button').map(node => node.text), ['全部状态 7', '已获得状态 3', '待获得状态 4'])
  assert.deepEqual(visibleGames(c), wallGames.map(([id]) => id))
  const localWrites = [...c.writes], events = [...c.events], reads = [...c.reads]
  const savedFilter = scopeButton('local')
  c.dialog().props.onCompositionstart(key('Process'))
  await c.click(savedFilter)
  c.dialog().props.onCompositionend(key('Process'))
  c.setCurrentGame(false)
  await c.click(savedFilter)
  c.setCurrentGame(true)
  assert.deepEqual(visibleGames(c), wallGames.map(([id]) => id), 'IME and inactive scene cannot change filters')
  await c.click(scopeButton('local'))
  assert.deepEqual(visibleGames(c), ['sequence'])
  assert.match(nodeText(count()), /范围：本机保存/)
  await c.click(stateButton('pending'))
  assert.deepEqual(visibleGames(c), [], 'pending status composes with the saved-scope filter')
  assert.match(nodeText(count()), /范围：本机保存.*状态：待获得/)
  await c.click(stateButton('all'))
  await c.click(filterButton(c, '已获得'))
  assert.deepEqual(visibleGames(c), ['sequence'])
  assert.match(nodeText(count()), /徽章：已获得.*范围：本机保存/)
  await c.click(scopeButton('temporary'))
  assert.deepEqual(visibleGames(c), ['memory', 'memory-challenge'])
  assert.match(nodeText(count()), /范围：临时保留/)
  await c.click(scopeButton('none'))
  assert.deepEqual(visibleGames(c), [])
  assert.match(nodeText(count()), /没有符合条件.*徽章：已获得.*范围：无纪录/)
  assert.ok(wall(c).children.some(node => node.props['data-game-wall-empty'] !== undefined))
  assert.match(nodeText(c.find(node => node.props['data-game-wall-empty'] !== undefined)), /调整筛选.*重置/)
  assert.ok(reset())
  const staleReset = reset().props.onClick
  const boardCard = c.cards()[pairs(games.createMemoryRound(1))[0][0]]
  assert.equal(boardCard.props['aria-pressed'], true)
  assert.equal(c.find(node => node.props['data-game-select'] === 'memory').props['aria-pressed'], true)
  await c.click(reset())
  assert.deepEqual(visibleGames(c), wallGames.map(([id]) => id))
  assert.deepEqual(scopeGroup.children.filter(node => node.props['aria-pressed']).map(node => node.text), ['全部范围'])
  assert.deepEqual(stateGroup.children.filter(node => node.props['aria-pressed']).map(node => node.text), ['全部状态 7'])
  assert.match(nodeText(count()), /筛选结果 · 7 \/ 7 款游戏/)
  assert.equal(reset(), undefined)
  assert.equal(c.cards()[pairs(games.createMemoryRound(1))[0][0]], boardCard)
  assert.equal(boardCard.props['aria-pressed'], true)
  assert.equal(c.find(node => node.props['data-game-select'] === 'memory').props['aria-pressed'], true)
  assert.deepEqual([c.writes, c.events, c.reads], [localWrites, events, reads], 'viewing, filtering and reset are read-only')
  c.document.hidden = true; c.listeners.get('visibilitychange')(); c.document.hidden = false
  staleReset({}); await vue.nextTick()
  assert.deepEqual(c.events, [...events, ['close']])
})

const wallGameButton = (c, game) => c.find(node => node.props['data-game-wall-game'] === game)
const filterClick = { type: 'click', isTrusted: true }
const gameShareFilter = (c, key, value) => c.find(node => node.props[`data-game-share-${key}`] === value)

test('game-ID achievement filters compose with every badge, best and scope choice without selecting or starting a game', async t => {
  const props = { record: records.recordGameWin(records.createGameRecord(), 'memory', 7), memoryWon: false, recordStorageAvailable: false }
  const c = component({ props, storageFails: true, localValues: new Map([
    [games.puzzleBestKey('memory-challenge'), '8'], [games.puzzleBestKey('sequence'), '6'],
  ]) })
  t.after(() => c.unmount())
  await c.selectGame('memory-challenge'); await c.start(); await winChallenge(c, 1)
  await c.selectGame('memory'); await c.start()
  const [first, second] = pairs(games.createMemoryRound(1))[0]
  await c.flip(first); await c.click(gameControl(c, 'reset')); await c.click(wallSummary(c))
  const card = c.cards()[first], match = c.cards()[second].props.onClick, confirmation = gameControl(c, 'confirm')
  const baseline = [wallStats(c), nodeText(shareCard(c)), badgeHint(c), achievementTrend(c).text]
  const reads = [...c.reads], writes = [...c.writes], events = [...c.events]
  const choices = [['all', '全部游戏'], ...wallGames.map(([id, name]) => [id, name])]
  const group = c.find(node => node.props['aria-label'] === '按游戏筛选成就')
  assert.equal(group.props.role, 'group')
  assert.deepEqual(group.children.filter(node => node.type === 'button').map(node => node.props['data-game-wall-game']), choices.map(([id]) => id))
  const rowState = {
    memory: [false, true, 'temporary'], 'memory-challenge': [true, true, 'temporary'], sequence: [true, true, 'local'],
    'daily-lights': [false, false, 'none'], sliding: [false, false, 'none'], maze: [false, false, 'none'], 'yarn-sort': [false, false, 'none'],
  }
  for (const [badge, badgeLabel] of [[null, '全部徽章'], [true, '已获得'], [false, '待获得']]) {
    await c.click(filterButton(c, badgeLabel))
    for (const [best, bestLabel] of [[null, '全部纪录'], [true, '有纪录'], [false, '无纪录']]) {
      await c.click(filterButton(c, bestLabel))
      for (const [scope, scopeLabel] of [['all', '全部范围'], ['local', '本机保存'], ['temporary', '临时保留'], ['none', '无纪录']]) {
        await c.click(c.find(node => node.props['data-game-wall-scope'] === scope))
        const matching = wallGames.map(([id]) => id).filter(id => {
          const [earned, recorded, saved] = rowState[id]
          return (badge === null || badge === earned) && (best === null || best === recorded) && (scope === 'all' || scope === saved)
        })
        for (const [game, label] of choices) {
          const button = wallGameButton(c, game), count = game === 'all' ? matching.length : Number(matching.includes(game))
          assert.equal(nodeText(button), `${label} ${count}`)
          assert.equal(button.props.type, 'button'); assert.equal(button.props.disabled, false)
          await c.click(button)
          const expected = game === 'all' ? matching : matching.filter(id => id === game)
          assert.deepEqual(visibleGames(c), expected, `${badgeLabel}/${bestLabel}/${scopeLabel}/${label}`)
          assert.equal(button.props['aria-pressed'], true)
          const feedback = nodeText(c.find(node => node.props['data-game-wall-count'] !== undefined))
          assert.ok(feedback.includes(expected.length ? `${expected.length} / 7 款游戏` : '没有符合条件的游戏'))
          if (game !== 'all') assert.ok(feedback.includes(`游戏：${label}`))
          assert.equal(!!c.find(node => node.props['data-game-wall-reset'] !== undefined), badge !== null || best !== null || scope !== 'all' || game !== 'all')
          assert.deepEqual([wallStats(c), nodeText(shareCard(c)), badgeHint(c), achievementTrend(c).text], baseline)
          assert.equal(c.cards()[first], card); assert.equal(card.props['aria-pressed'], true)
          assert.equal(gameControl(c, 'confirm'), confirmation)
          assert.equal(c.find(node => node.props['data-game-select'] === 'memory').props['aria-pressed'], true)
          assert.ok(wallGames.every(([id]) => c.best(id)))
        }
      }
    }
  }
  await c.click(c.find(node => node.props['data-game-wall-reset'] !== undefined))
  assert.deepEqual(visibleGames(c), wallGames.map(([id]) => id))
  assert.equal(wallGameButton(c, 'all').props['aria-pressed'], true)
  assert.equal(wallStats(c, 'filtered'), undefined)
  assert.equal(c.find(node => node.props['data-game-wall-reset'] !== undefined), undefined)
  assert.deepEqual([c.reads, c.writes, c.events], [reads, writes, events], 'all combined filters and reset are read-only')
  match({}); await vue.nextTick()
  assert.match(c.text(), /两张不同.*尝试 1 次/, 'the captured live-game move remains valid after filtering')
})

test('achievement game filter and reset retire callbacks on changes, IME and round replacement and require a usable current dialog', async t => {
  const c = component()
  t.after(() => c.unmount())
  await vue.nextTick()
  await c.click(wallGameButton(c, 'maze'))
  assert.deepEqual(visibleGames(c), ['maze'])
  assert.equal(c.cards().length, 0, 'inspection never starts the default game or the inspected game')
  const button = () => wallGameButton(c, 'sequence')
  const feedback = () => nodeText(c.find(node => node.props['data-game-wall-count'] !== undefined))
  const before = feedback()
  let handler = button().props.onClick
  for (const event of [null, {}, { ...filterClick, type: 'keydown' }, { ...filterClick, isTrusted: false },
    { ...filterClick, isTrusted: 1 }, { ...filterClick, isComposing: true }, { ...filterClick, keyCode: 229 }]) handler(event)
  c.document.hidden = true; handler(filterClick); c.document.hidden = false
  c.dialog().open = false; handler(filterClick); c.dialog().open = true
  c.setCurrentGame(false); handler(filterClick); c.setCurrentGame(true)
  await vue.nextTick()
  assert.equal(feedback(), before)
  const staleReset = c.find(node => node.props['data-game-wall-reset'] !== undefined).props.onClick
  c.dialog().props.onCompositionstart(key('Process')); handler(filterClick); staleReset(filterClick)
  await vue.nextTick()
  assert.equal(button().props.disabled, true)
  c.dialog().props.onCompositionend(key('Process')); handler(filterClick); staleReset(filterClick)
  await vue.nextTick()
  assert.equal(feedback(), before, 'ending IME does not revive captured actions')
  await c.click(button())
  assert.deepEqual(visibleGames(c), ['sequence'])
  handler = wallGameButton(c, 'sliding').props.onClick
  const oldReset = c.find(node => node.props['data-game-wall-reset'] !== undefined).props.onClick
  await c.click(c.find(node => node.props['data-game-wall-state'] === 'pending'))
  handler(filterClick); oldReset(filterClick); await vue.nextTick()
  assert.deepEqual(visibleGames(c), ['sequence'], 'a newer status filter retires old game/reset callbacks')
  handler = wallGameButton(c, 'sliding').props.onClick
  await c.start()
  handler(filterClick); await vue.nextTick()
  assert.deepEqual(visibleGames(c), ['sequence'], 'restarting the current game retires captured filter callbacks')
  handler = wallGameButton(c, 'sliding').props.onClick
  await c.selectGame('maze')
  handler(filterClick); await vue.nextTick()
  assert.deepEqual(visibleGames(c), ['sequence'], 'selecting a different game does not change the inspected game')
  await c.click(wallGameButton(c, 'sliding'))
  assert.deepEqual(visibleGames(c), ['sliding'])
  assert.equal(c.find(node => node.props['data-game-select'] === 'maze').props['aria-pressed'], true)
  await c.click(c.find(node => node.props['data-game-wall-reset'] !== undefined))
  assert.deepEqual(visibleGames(c), wallGames.map(([id]) => id))
  assert.deepEqual([c.events, c.writes], [[], []])
})

test('achievement game filters clear on hide, native close, invalidation and unmount and detached callbacks cannot affect a new dialog', async t => {
  for (const reason of ['hide', 'close', 'unavailable', 'unmount']) await t.test(reason, async () => {
    const c = component()
    await vue.nextTick()
    await c.click(wallGameButton(c, 'yarn-sort'))
    const change = wallGameButton(c, 'sequence').props.onClick
    const reset = c.find(node => node.props['data-game-wall-reset'] !== undefined).props.onClick
    if (reason === 'hide') { c.document.hidden = true; c.listeners.get('visibilitychange')(); c.document.hidden = false }
    else if (reason === 'unavailable') c.render(false)
    else if (reason === 'unmount') c.unmount()
    else c.dialog().close()
    await vue.nextTick()
    change(filterClick); reset(filterClick); await vue.nextTick()
    if (reason !== 'unmount') {
      assert.equal(wallGameButton(c, 'all').props['aria-pressed'], true)
      assert.deepEqual(visibleGames(c), wallGames.map(([id]) => id))
      assert.equal(c.find(node => node.props['data-game-wall-reset'] !== undefined), undefined)
    }
    const fresh = component()
    await vue.nextTick()
    await fresh.click(wallGameButton(fresh, 'maze'))
    change(filterClick); reset(filterClick); await vue.nextTick()
    assert.deepEqual(visibleGames(fresh), ['maze'])
    assert.deepEqual(c.events, reason === 'unmount' ? [] : [['close']])
    assert.deepEqual(c.writes, []); assert.deepEqual(fresh.writes, [])
    fresh.unmount(); c.unmount()
  })
})

test('achievement filter chips remove only their own active condition and never affect the selected game or scores', async t => {
  const props = { record: records.recordGameWin(records.createGameRecord(), 'memory', 7), memoryWon: false }
  const localValues = new Map([[games.puzzleBestKey('sequence'), '6'], [games.puzzleBestKey('maze'), '12']])
  const c = component({ props, localValues, recordStorageAvailable: false })
  t.after(() => c.unmount())
  await c.selectGame('memory'); await c.start()
  const [first] = pairs(games.createMemoryRound(1))[0]
  await c.flip(first)
  await c.click(wallSummary(c))
  const captured = { card: c.cards()[first], hint: badgeHint(c), writes: [...c.writes], events: [...c.events], reads: [...c.reads] }
  const apply = async (button, trusted = true) => { button.props.onClick({ type: 'click', isTrusted: trusted }); await vue.nextTick() }
  const clear = key => descendants(wall(c)).find(node => node.props['data-game-wall-clear-filter'] === key)
  const buttons = () => descendants(wall(c)).filter(node => node.props['data-game-wall-clear-filter'] !== undefined)
  const setBadge = async () => c.click(filterButton(c, '已获得'))
  const setBest = async () => c.click(filterButton(c, '有纪录'))
  const setScope = async () => c.click(c.find(node => node.props['data-game-wall-scope'] === 'local'))
  const setState = async () => c.click(c.find(node => node.props['data-game-wall-state'] === 'pending'))
  const setGame = async () => c.click(wallGameButton(c, 'sequence'))
  for (const [key, select, expectedKeys] of [
    ['badge', setBadge, ['badge']],
    ['best', setBest, ['best']],
    ['scope', setScope, ['scope']],
    ['state', setState, ['state']],
    ['game', setGame, ['game']],
  ]) {
    await select()
    const filtered = visibleGames(c)
    assert.ok(filtered.length < 7)
    assert.deepEqual(buttons().map(node => node.props['data-game-wall-clear-filter']), expectedKeys)
    const node = clear(key)
    assert.ok(node)
    assert.match(node.props['aria-label'], /移除.*筛选/)
    await apply(node, false)
    assert.deepEqual(visibleGames(c), filtered, 'untrusted control activation is ignored')
    await apply(node)
    assert.deepEqual(visibleGames(c), wallGames.map(([id]) => id), 'removing the sole condition restores the remaining all view')
    assert.equal(buttons().length, 0)
    assert.equal(c.find(item => item.props['data-game-wall-stats'] === 'filtered'), undefined)
  }
  await setBadge(); await setBest()
  await c.click(c.find(node => node.props['data-game-wall-scope'] === 'temporary'))
  await c.click(wallGameButton(c, 'maze'))
  assert.deepEqual(visibleGames(c), [], 'badge, record, scope and game dimensions can combine to an empty result')
  await apply(clear('scope'))
  assert.deepEqual(visibleGames(c), ['maze'], 'clearing scope preserves badge and game filters')
  assert.deepEqual(buttons().map(node => node.props['data-game-wall-clear-filter']), ['badge', 'best', 'game'])
  const stale = clear('badge').props.onClick
  c.dialog().props.onCompositionstart(key('Process'))
  stale({ type: 'click', isTrusted: true }); await vue.nextTick()
  c.dialog().props.onCompositionend(key('Process'))
  stale({ type: 'click', isTrusted: true }); await vue.nextTick()
  assert.deepEqual(visibleGames(c), ['maze'], 'IME invalidates detached clear controls')
  const staleGameClear = clear('game').props.onClick
  c.setCurrentGame(false)
  const inactiveClear = clear('game')
  await apply(inactiveClear)
  staleGameClear({ type: 'click', isTrusted: true }); await vue.nextTick()
  assert.deepEqual(visibleGames(c), ['maze'], 'an inactive scene rejects clears')
  c.setCurrentGame(true)
  await vue.nextTick()
  assert.equal(c.cards()[first], captured.card)
  assert.equal(c.cards()[first].props['aria-pressed'], true)
  assert.equal(c.find(node => node.props['data-game-select'] === 'memory').props['aria-pressed'], true)
  assert.equal(gameControl(c, 'confirm'), undefined)
  assert.deepEqual(c.writes, captured.writes)
  assert.deepEqual(c.events, captured.events)
  assert.deepEqual(c.reads, captured.reads)
  c.unmount()
})

test('achievement status filter composes with other dimensions and never changes canonical wall, game, scores or share stats', async t => {
  const props = { record: records.recordGameWin(records.createGameRecord(), 'memory', 6), memoryWon: true }
  const localValues = new Map([[games.puzzleBestKey('memory-challenge'), '8'], [games.puzzleBestKey('sequence'), '6']])
  const c = component({ props, localValues, recordStorageAvailable: false })
  t.after(() => c.unmount())
  await c.selectGame('memory'); await c.start()
  const [first] = pairs(games.createMemoryRound(1))[0]
  await c.flip(first)
  await c.click(wallSummary(c))
  const groups = wall(c).children.filter(node => node.props.role === 'group')
  const stateGroup = groups.find(node => node.props['aria-label'] === '按成就状态筛选')
  const stateButton = value => stateGroup.children.find(node => node.type === 'button' && node.props['data-game-wall-state'] === value)
  const statusCounts = () => stateGroup.children.filter(node => node.type === 'button').map(node => node.text)
  assert.deepEqual(statusCounts(), ['全部状态 7', '已获得状态 3', '待获得状态 4'])
  const allRows = wallGames.map(([id]) => id)
  const baseline = { stats: wallStats(c), share: nodeText(shareCard(c)), hint: badgeHint(c), trend: achievementTrend(c).text,
    rows: allRows.map(id => rowText(c, id)), reads: [...c.reads], writes: [...c.writes], events: [...c.events],
    board: c.cards()[first], picker: c.find(node => node.props['data-game-select'] === 'memory') }
  const pending = stateButton('pending')
  const stalePending = pending.props.onClick
  await c.click(pending)
  assert.deepEqual(visibleGames(c), ['daily-lights', 'sliding', 'maze', 'yarn-sort'])
  assert.deepEqual(stateButton('pending').props['aria-pressed'], true)
  assert.match(nodeText(c.find(node => node.props['data-game-wall-count'] !== undefined)), /状态：待获得/)
  assert.deepEqual(activeWallFilterValues(c), ['state'])
  assert.equal(wallStats(c), baseline.stats)
  assert.equal(nodeText(shareCard(c)), baseline.share)
  assert.equal(badgeHint(c), baseline.hint)
  assert.equal(achievementTrend(c).text, baseline.trend)
  assert.equal(wallRow(c, 'memory'), undefined, 'filtering only mounts matching rows; canonical counts and exports remain independent')
  assert.equal(c.cards()[first], baseline.board)
  assert.equal(c.find(node => node.props['data-game-select'] === 'memory'), baseline.picker)
  await c.click(stateButton('earned'))
  stalePending(filterClick); await vue.nextTick()
  assert.deepEqual(visibleGames(c), ['memory', 'memory-challenge', 'sequence'])
  assert.deepEqual(activeWallFilterValues(c), ['state'])
  assert.deepEqual(statusCounts(), ['全部状态 7', '已获得状态 3', '待获得状态 4'], 'state counts describe the other filters, not the selected state itself')
  await c.click(wallGameButton(c, 'sequence'))
  assert.deepEqual(visibleGames(c), ['sequence'])
  assert.deepEqual(statusCounts(), ['全部状态 1', '已获得状态 1', '待获得状态 0'], 'state counts also intersect with the game filter')
  await c.click(wallGameButton(c, 'all'))
  await c.click(c.find(node => node.props['data-game-wall-clear-filter'] === 'state'))
  assert.deepEqual(visibleGames(c), allRows)
  assert.equal(c.find(node => node.props['data-game-wall-clear-filter'] !== undefined), undefined)
  await c.click(stateButton('pending'))
  await c.click(c.find(node => node.props['data-game-wall-reset'] !== undefined))
  assert.deepEqual(visibleGames(c), allRows)
  assert.deepEqual(allRows.map(id => rowText(c, id)), baseline.rows, 'reset restores every unchanged canonical achievement row')
  assert.deepEqual(stateButton('all').props['aria-pressed'], true)
  assert.deepEqual(c.writes, baseline.writes)
  assert.deepEqual(c.events, baseline.events)
  assert.deepEqual(c.reads, baseline.reads)
  c.unmount()
})

function activeWallFilterValues(c) {
  return descendants(wall(c)).find(node => node.props['data-game-wall-active-filters'] !== undefined)?.children
    .filter(node => node.type === 'button').map(node => node.props['data-game-wall-clear-filter']) ?? []
}

test('status-only filter clears on hide, close, unavailable and unmount; detached controls cannot repopulate it', async t => {
  for (const reason of ['hide', 'close', 'unavailable', 'unmount']) await t.test(reason, async () => {
    const c = component()
    await vue.nextTick()
    await c.click(c.find(node => node.props['data-game-wall-state'] === 'pending'))
    const stale = c.find(node => node.props['data-game-wall-state'] === 'earned').props.onClick
    if (reason === 'hide') { c.document.hidden = true; c.listeners.get('visibilitychange')(); c.document.hidden = false }
    else if (reason === 'close') c.dialog().close()
    else if (reason === 'unavailable') c.render(false)
    else c.unmount()
    stale(filterClick); await vue.nextTick()
    if (reason !== 'unmount') {
      assert.deepEqual(visibleGames(c), wallGames.map(([id]) => id))
      assert.equal(c.find(node => node.props['data-game-wall-state'] === 'all').props['aria-pressed'], true)
      assert.equal(c.find(node => node.props['data-game-wall-reset'] !== undefined), undefined)
    }
    assert.deepEqual(c.writes, [])
    assert.deepEqual(c.events, reason === 'unmount' ? [] : [['close']])
    c.unmount()
  })
})

test('all and filtered statistic tables use correct denominators, all scopes and unique accessible IDs without changing gameplay', async t => {
  const props = { record: records.recordGameWin(records.createGameRecord(), 'memory', 4), memoryWon: false }
  const localValues = new Map([[games.puzzleBestKey('sequence'), '6'], [games.puzzleBestKey('maze'), '12']])
  const c = component({ props, localValues, uid: 'stats-a' })
  t.after(() => c.unmount())
  await c.click(wallSummary(c))
  const baseline = [[...c.writes], [...c.events], [...c.reads], c.cards(), c.find(node => node.props['data-game-start'] !== undefined)]
  const tableRows = scope => descendants(wallStatsTable(c, scope)).filter(node => node.props['data-game-wall-stats-row'] !== undefined)
  const rowValues = row => Array.from(row.children.slice(1), node => node.children[0]?.text ?? node.text)
  const allRows = tableRows('all')
  assert.deepEqual(allRows.map(row => row.children[0].text), ['本机保存', '临时保留', '无纪录', '合计'])
  assert.deepEqual(allRows.map(rowValues), [
    ['2', '2', '0', '2', '0', '100%'],
    ['1', '0', '1', '1', '0', '0%'],
    ['4', '0', '4', '0', '4', '0%'],
    ['7', '2', '5', '3', '4', '29%'],
  ])
  assert.match(c.find(node => node.props['data-game-wall-stats-note'] !== undefined).text, /记忆搭档可以在“无纪录”中已获/)
  await c.click(filterButton(c, '待获得'))
  const filteredRows = tableRows('filtered')
  assert.deepEqual(filteredRows.map(rowValues), [
    ['0', '0', '0', '0', '0', '0%'], ['1', '0', '1', '1', '0', '0%'],
    ['4', '0', '4', '0', '4', '0%'], ['5', '0', '5', '1', '4', '0%'],
  ])
  await c.click(c.find(node => node.props['data-game-wall-scope'] === 'none'))
  assert.deepEqual(tableRows('filtered').map(rowValues), [
    ['0', '0', '0', '0', '0', '0%'], ['0', '0', '0', '0', '0', '0%'],
    ['4', '0', '4', '0', '4', '0%'], ['4', '0', '4', '0', '4', '0%'],
  ])
  await c.click(c.find(node => node.props['data-game-wall-game'] === 'sliding'))
  assert.deepEqual(tableRows('filtered').map(rowValues), [
    ['0', '0', '0', '0', '0', '0%'], ['0', '0', '0', '0', '0', '0%'],
    ['1', '0', '1', '0', '1', '0%'], ['1', '0', '1', '0', '1', '0%'],
  ])
  await c.click(c.find(node => node.props['data-game-wall-reset'] !== undefined))
  assert.equal(wallStatsTable(c, 'filtered'), undefined)
  assert.deepEqual([c.writes, c.events, c.reads, c.cards(), c.find(node => node.props['data-game-start'] !== undefined)], baseline)
  assert.deepEqual(compileTemplate({ source: descriptor.template.content, filename: 'NestCatGames.vue', id: 'stats-template-check' }).errors, [])
  c.unmount()
})

test('statistics management composes section, zero-range and ordering controls without widening an empty filter', async t => {
  const c = component({ props: { record: records.recordGameWin(records.createGameRecord(), 'memory', 5), memoryWon: true, recordStorageAvailable: true },
    localValues: new Map([[games.puzzleBestKey('sequence'), '6'], [games.puzzleBestKey('maze'), '12']]) })
  t.after(() => c.unmount())
  await c.click(wallSummary(c))
  const control = (key, value) => c.find(node => node.props['data-game-statistics-management-key'] === key && node.props['data-game-statistics-management'] === value)
  const scopes = section => descendants(wallStatsTable(c, section)).filter(node => node.props['data-game-wall-stats-row'] !== undefined).map(node => node.props['data-game-wall-stats-row'])
  assert.deepEqual(scopes('all'), ['local', 'temporary', 'none', 'total'])
  control('empty', 'hide').props.onClick({ type: 'click', isTrusted: true }); await vue.nextTick()
  assert.deepEqual(scopes('all'), ['local', 'none', 'total'], 'zero-game scope rows can be hidden while the total remains')
  control('order', 'games').props.onClick({ type: 'click', isTrusted: true }); await vue.nextTick()
  assert.deepEqual(scopes('all'), ['none', 'local', 'total'], 'scope ordering compares counts without comparing game scores')
  await c.click(c.find(node => node.props['data-game-wall-state'] === 'pending'))
  await c.click(c.find(node => node.props['data-game-wall-scope'] === 'none'))
  await c.click(c.find(node => node.props['data-game-wall-game'] === 'maze'))
  control('section', 'filtered').props.onClick({ type: 'click', isTrusted: true }); await vue.nextTick()
  assert.equal(wallStatsTable(c, 'all'), undefined)
  assert.deepEqual(scopes('filtered'), ['total'], 'a zero-result filtered table keeps its honest zero total even with empty scopes hidden')
  assert.match(nodeText(wallStatsTable(c, 'filtered')), /合计/)
  control('empty', 'show').props.onClick({ type: 'click', isTrusted: true }); await vue.nextTick()
  assert.deepEqual(scopes('filtered'), ['local', 'temporary', 'none', 'total'])
  assert.ok(descendants(wallStatsTable(c, 'filtered')).filter(node => node.type === 'td').every(node => ['0', '0%'].includes(node.text)))
  assert.match(wallSummary(c).text, /已获徽章 3 \/ 7/, 'statistics management never clears canonical badges')
  assert.deepEqual([c.writes, c.events], [[], []])
})

test('statistics management exports exactly the displayed aggregate projection and rejects stale or blocked controls', async t => {
  const props = { record: records.recordGameWin(records.createGameRecord(), 'memory', 5), memoryWon: true, recordStorageAvailable: true }
  const c = component({ props, localValues: new Map([[games.puzzleBestKey('sequence'), '6']]) })
  t.after(() => c.unmount())
  await c.start(); await c.flip(0)
  const board = c.cards(), baseline = [wallStats(c), badgeHint(c), nodeText(shareCard(c)), [...c.reads]]
  const control = (key, value) => c.find(node => node.props['data-game-statistics-management-key'] === key && node.props['data-game-statistics-management'] === value)
  const current = control('empty', 'hide').props.onClick
  for (const event of [null, {}, { type: 'change', isTrusted: true }, { type: 'click', isTrusted: false },
    { type: 'click', isTrusted: true, defaultPrevented: true }, { type: 'click', isTrusted: true, isComposing: true },
    { type: 'click', isTrusted: true, keyCode: 229 }]) current(event)
  c.setCurrentGame(false); current(filterClick); c.setCurrentGame(true)
  c.dialog().props.onCompositionstart(key('Process')); current(filterClick); c.dialog().props.onCompositionend(key('Process')); current(filterClick)
  await vue.nextTick()
  assert.equal(control('empty', 'show').props['aria-pressed'], true)
  await c.click(control('empty', 'hide')); await c.click(control('order', 'games'))
  const preview = () => c.find(node => node.props['data-game-statistics-export-preview'] !== undefined)
  await c.click(preview())
  const confirm = c.find(node => node.props['data-game-statistics-export-confirm'] !== undefined).props.onClick
  await c.click(control('section', 'filtered'))
  assert.equal(c.find(node => node.props['data-game-statistics-export-proposal'] !== undefined), undefined)
  confirm(filterClick); await vue.nextTick()
  assert.equal(c.downloads.length, 0)
  await c.click(preview())
  await c.click(c.find(node => node.props['data-game-statistics-export-confirm'] !== undefined))
  const payload = JSON.parse(c.downloads.at(-2).parts.join(''))
  const tableRows = descendants(wallStatsTable(c, 'filtered')).filter(node => node.props['data-game-wall-stats-row'] !== undefined)
  assert.deepEqual(payload.rows.map(row => row.scope), tableRows.map(row => row.props['data-game-wall-stats-row']))
  assert.deepEqual(payload.rows.map(row => row.games), tableRows.map(row => Number(row.children[1].text)))
  assert.ok(payload.rows.every(row => row.section === 'filtered'))
  assert.deepEqual(payload.rows.map(row => row.scope), ['none', 'local', 'total'])
  const url = c.downloads.at(-1).href
  await c.click(control('empty', 'show'))
  assert.deepEqual(c.revokedUrls, [url], 'changing the aggregate projection releases the old download URL')
  assert.deepEqual([wallStats(c), badgeHint(c), nodeText(shareCard(c)), c.reads], baseline)
  assert.deepEqual(c.cards(), board)
  assert.deepEqual([c.writes, c.events], [[], []])
  c.document.hidden = true; c.listeners.get('visibilitychange')(); c.document.hidden = false
  await vue.nextTick()
  current(filterClick); await vue.nextTick()
  assert.equal(control('empty', 'show').props['aria-pressed'], true)
  assert.equal(control('section', 'both').props['aria-pressed'], true)
  assert.equal(control('order', 'scope').props['aria-pressed'], true)
})

test('statistics regions and table captions have unique per-instance names and remain read-only', async () => {
  const left = component({ uid: 'stats-left' }), right = component({ uid: 'stats-right' })
  for (const [c, uid] of [[left, 'stats-left'], [right, 'stats-right']]) {
    await c.click(wallSummary(c))
    const table = wallStatsTable(c)
    const caption = table.children.find(node => node.type === 'caption')
    const region = c.find(node => node.props['data-game-wall-stats-scroll'] === 'all')
    assert.equal(caption.props.id, `${uid}-wall-stats-all-caption`)
    assert.equal(region.props['aria-labelledby'], caption.props.id)
    assert.equal(table.props['aria-describedby'], `${uid}-wall-stats-note`)
    assert.equal(region.props.tabindex, '0')
    assert.ok(descendants(table).every(node => !['button', 'input', 'a'].includes(node.type)))
    assert.match(source, /overflow-x: auto/)
    assert.match(source, /wall-stats-scroll:focus-visible/)
  }
  left.unmount(); right.unmount()
})

test('wall statistics keep all games separate from combined filters as scores and badges change', async t => {
  const props = { record: records.recordGameWin(records.createGameRecord(), 'memory', 7), memoryWon: false }
  const c = component({ props, storageFails: true, localValues: new Map([[games.puzzleBestKey('sequence'), '6']]) })
  t.after(() => c.unmount())
  await c.selectGame('memory-challenge'); await c.start(); await winChallenge(c, 1)
  await c.click(wallSummary(c))
  const reads = [...c.reads], writes = [...c.writes], events = [...c.events]
  const filtered = () => wallStats(c, 'filtered')
  const all = '成就统计 · 全部 7 款 · 已获徽章 2，待获 5 · 有纪录 3（本机保存 1，临时保留 2），无纪录 4'
  assert.equal(wallStats(c), all)
  await c.click(filterButton(c, '临时保留'))
  assert.equal(filtered(), '当前筛选 2 款 · 已获徽章 1，待获 1 · 有纪录 2（本机保存 0，临时保留 2），无纪录 0')
  await c.click(filterButton(c, '有纪录'))
  await c.click(filterButton(c, '待获得'))
  assert.deepEqual(visibleGames(c), ['memory'])
  assert.equal(filtered(), '当前筛选 1 款 · 已获徽章 0，待获 1 · 有纪录 1（本机保存 0，临时保留 1），无纪录 0')
  const filteredTable = wallStatsTable(c, 'filtered')
  assert.ok(filteredTable)
  assert.equal(filteredTable.children.find(node => node.type === 'caption').text, '当前筛选结果统计')
  assert.equal(descendants(filteredTable).filter(node => node.type === 'tr').length, 5)
  assert.equal(wallStatsTable(c), wallStatsTable(c, 'all'))
  assert.equal(wallStats(c), all)
  checkShare(c, 3, ['六对巧手', '日常编排师'])
  props.memoryWon = true
  c.render(); await vue.nextTick()
  assert.deepEqual(visibleGames(c), [])
  assert.equal(filtered(), '当前筛选 0 款 · 已获徽章 0，待获 0 · 有纪录 0（本机保存 0，临时保留 0），无纪录 0')
  assert.match(wallStats(c), /全部 7 款 · 已获徽章 3，待获 4 · 有纪录 3/)
  props.record = records.clearGameRecord(props.record)
  c.render(); await vue.nextTick()
  await c.click(filterButton(c, '已获得'))
  await c.click(filterButton(c, '无纪录'))
  await c.click(c.find(node => node.props['data-game-wall-scope'] === 'none'))
  assert.deepEqual(visibleGames(c), ['memory'])
  assert.equal(filtered(), '当前筛选 1 款 · 已获徽章 1，待获 0 · 有纪录 0（本机保存 0，临时保留 0），无纪录 1')
  await c.click(c.find(node => node.props['data-game-wall-reset'] !== undefined))
  assert.equal(filtered(), undefined)
  assert.equal(wallStats(c), '成就统计 · 全部 7 款 · 已获徽章 3，待获 4 · 有纪录 2（本机保存 1，临时保留 1），无纪录 5')
  assert.deepEqual([c.reads, c.writes, c.events], [reads, writes, events])
})

test('wall selection tracks independent four-pair updates, rejects inactive controls and resets on hide', async t => {
  const props = { memoryWon: true }
  const c = component({ props })
  t.after(() => c.unmount())
  await vue.nextTick()
  await c.click(wallSummary(c))
  const earned = filterButton(c, '已获得')
  c.dialog().props.onCompositionstart(key('Process'))
  await c.click(earned)
  c.dialog().props.onCompositionend(key('Process'))
  c.setCurrentGame(false)
  await c.click(earned)
  c.setCurrentGame(true)
  assert.equal(visibleGames(c).length, 7)
  await c.click(earned)
  await c.click(filterButton(c, '无纪录'))
  assert.deepEqual(visibleGames(c), ['memory'])
  props.record = records.recordGameWin(records.createGameRecord(), 'memory', 5)
  c.render(); await vue.nextTick()
  assert.deepEqual(visibleGames(c), [])
  assert.match(nodeText(wall(c)), /没有符合条件/)
  await c.click(filterButton(c, '有纪录'))
  assert.deepEqual(visibleGames(c), ['memory'])
  assert.match(rowText(c, 'memory'), /本页（保存未确认）/)
  props.memoryWon = false
  c.render(); await vue.nextTick()
  assert.deepEqual(visibleGames(c), [])
  await c.click(filterButton(c, '待获得'))
  assert.deepEqual(visibleGames(c), ['memory'])
  c.document.hidden = true; c.listeners.get('visibilitychange')(); c.document.hidden = false
  await c.click(earned)
  assert.equal(visibleGames(c).length, 7)
  assert.deepEqual(c.events, [['close']])
  assert.deepEqual(c.writes, [])
})

test('achievement trend anchors to loaded wall totals and ignores filters while recording aggregate-only changes', async t => {
  const props = { record: records.recordGameWin(records.createGameRecord(), 'memory', 7), memoryWon: false }
  const c = component({ props, localValues: new Map([[games.puzzleBestKey('sequence'), '6']]) })
  t.after(() => c.unmount())
  await vue.nextTick()
  const trend = () => achievementTrend(c).text
  assert.match(trend(), /已获徽章 1 → 1（净变化 \+0）；有最佳纪录 2 → 2（净变化 \+0）/)
  assert.match(trend(), /仅当前弹窗聚合，不含时间戳或历史/)
  await c.click(wallSummary(c))
  await c.click(filterButton(c, '已获得'))
  await c.click(filterButton(c, '有纪录'))
  assert.match(trend(), /已获徽章 1 → 1（净变化 \+0）；有最佳纪录 2 → 2（净变化 \+0）/, 'view filters cannot add trend points')
  props.record = records.recordGameWin(props.record, 'memory', 5)
  props.memoryWon = true
  c.render(); await vue.nextTick()
  assert.match(trend(), /已获徽章 1 → 2（净变化 \+1）；有最佳纪录 2 → 2（净变化 \+0）/)
  props.record = records.recordGameWin(props.record, 'memory', 4)
  c.render(); await vue.nextTick()
  assert.match(trend(), /已获徽章 1 → 2（净变化 \+1）；有最佳纪录 2 → 2（净变化 \+0）/, 'same canonical aggregate does not duplicate a point')
  const snapshots = c.find(node => node.props['data-game-achievement-trend'] !== undefined)
  assert.ok(snapshots)
  c.document.hidden = true
  c.listeners.get('visibilitychange')()
  c.document.hidden = false
  await vue.nextTick()
  assert.equal(c.events.at(-1)[0], 'close')
  assert.match(trend(), /已获徽章 0 → 0（净变化 \+0）；有最佳纪录 0 → 0（净变化 \+0）/)
})

test('achievement trend management keeps only the newest sample as the new baseline and rejects stale or synthetic actions', async t => {
  const props = { record: records.createGameRecord(), memoryWon: false }
  const c = component({ props })
  t.after(() => c.unmount())
  await vue.nextTick()
  props.memoryWon = true; c.render(); await vue.nextTick()
  const clear = () => c.find(node => node.props['data-game-trend-clear-history'] !== undefined)
  assert.ok(clear())
  props.memoryWon = false; c.render(); await vue.nextTick()
  const stale = clear().props.onClick
  stale({ type: 'click', isTrusted: false })
  assert.equal(clear() !== undefined, true)
  assert.match(achievementTrend(c).text, /已获徽章 0 → 0/)
  const oldCurrent = achievementTrend(c).text
  stale({ type: 'click', isTrusted: true })
  await vue.nextTick()
  assert.equal(clear(), undefined, 'trusted clear keeps one latest sample and removes the control')
  assert.match(achievementTrend(c).text, /已获徽章 0 → 0（净变化 \+0）/)
  assert.match(c.find(node => node.props['data-game-trend-management-status'] !== undefined).text, /旧样本已清除/)
  assert.equal(c.find(node => node.props['data-game-retained-empty'] !== undefined).text.includes('尚不足两份'), true)
  assert.notEqual(achievementTrend(c).text, oldCurrent)
  assert.deepEqual(c.writes, []); assert.deepEqual(c.events, [])
  c.document.hidden = true; c.listeners.get('visibilitychange')(); c.document.hidden = false
  await vue.nextTick()
  assert.equal(c.find(node => node.props['data-game-trend-management-status'] !== undefined), undefined, 'closing clears trend management state')
})

test('achievement trend baseline selects only trusted retained aggregates and falls back when its sample rolls out', async t => {
  const props = { record: records.createGameRecord(), memoryWon: false }
  const c = component({ props })
  t.after(() => c.unmount())
  await vue.nextTick()
  const baseline = () => c.find(node => node.props['data-game-achievement-trend-baseline'] !== undefined)
  assert.equal(baseline(), undefined, 'one sample does not expose a meaningless selector')
  props.memoryWon = true; c.render(); await vue.nextTick()
  props.memoryWon = false; c.render(); await vue.nextTick()
  assert.equal(baseline().props.value, 0)
  const initialTrend = achievementTrend(c).text
  assert.match(initialTrend, /比较起点：打开时样本（默认）/)
  const select = baseline()
  const choose = (index, overrides = {}) => select.props.onChange({ type: 'change', isTrusted: true, target: { value: String(index) }, ...overrides })
  for (const event of [
    { type: 'input', isTrusted: true, target: { value: '1' } }, { type: 'change', isTrusted: false, target: { value: '1' } },
    { type: 'change', isTrusted: true, isComposing: true, target: { value: '1' } }, { type: 'change', isTrusted: true, keyCode: 229, target: { value: '1' } },
    { type: 'change', isTrusted: true, target: { value: '1;alert(1)' } },
    { type: 'change', isTrusted: true, target: { value: '999' } },
  ]) select.props.onChange(event)
  assert.equal(baseline().props.value, 0)
  choose(1); await vue.nextTick()
  assert.equal(baseline().props.value, 1)
  assert.match(achievementTrend(c).text, /已获徽章 1 → 0（净变化 -1）/)
  assert.match(achievementTrend(c).text, /比较起点：留存样本 2/)
  assert.match(achievementTrend(c).props['aria-atomic'], /true/)
  assert.deepEqual(retainedAchievementValues(c)[0], ['earnedCount', '0', '1', '1', '0', '-1'], 'the retained range follows the selected start through the latest live endpoint')
  const stale = baseline().props.onChange
  props.memoryWon = true; c.render(); await vue.nextTick()
  assert.equal(baseline().props.value, 1, 'a selected retained snapshot remains selected as new aggregates arrive')
  stale({ type: 'change', isTrusted: true, target: { value: '0' } })
  await vue.nextTick()
  assert.equal(baseline().props.value, 1, 'a handler bound to an older sample array cannot select against new options')
  c.dialog().props.onCompositionstart(key('Process'))
  const staleComposition = baseline().props.onChange
  staleComposition({ type: 'change', isTrusted: true, target: { value: '0' } })
  c.dialog().props.onCompositionend(key('Process'))
  staleComposition({ type: 'change', isTrusted: true, target: { value: '0' } })
  await vue.nextTick()
  assert.equal(baseline().props.value, 1)
  for (let i = 0; i < 23; i++) { props.memoryWon = !props.memoryWon; c.render(); await vue.nextTick() }
  assert.equal(achievementTrend(c).text.includes('留存样本 2'), false)
  assert.equal(baseline().props.value, 0, 'the selected sample falls back to the opening aggregate when evicted')
  assert.equal(achievementTrend(c).text.includes('打开时样本'), true)
  assert.equal(achievementTrend(c).text, initialTrend, 'the selected baseline falls back to the opening sample after eviction')
  assert.deepEqual(c.writes, []); assert.deepEqual(c.events, [])
  c.document.hidden = true; c.listeners.get('visibilitychange')(); c.document.hidden = false
  await vue.nextTick()
  assert.equal(baseline(), undefined, 'lifecycle cleanup removes the selected baseline and options')
})

test('retained achievement table compares aggregate counts separately and ignores filters, numeric scores and board play', async t => {
  const props = { record: records.recordGameWin(records.createGameRecord(), 'memory', 7), memoryWon: false, recordStorageAvailable: true }
  const c = component({ props, localValues: new Map([[games.puzzleBestKey('sequence'), '6']]) })
  t.after(() => c.unmount())
  await vue.nextTick()
  const initial = [['earnedCount', '1', '1', '1', '1', '0'], ['bestCount', '2', '2', '2', '2', '0']]
  assert.deepEqual(retainedAchievementValues(c), initial)
  assert.ok(c.find(node => node.props['data-game-retained-empty'] !== undefined))
  await c.start(); await c.flip(0)
  const board = c.cards(), record = props.record
  await c.click(wallSummary(c))
  const disclosure = c.find(node => node.props['data-game-retained-trend'] !== undefined)
  await c.click(disclosure.children.find(node => node.type === 'summary'))
  assert.equal(disclosure.open, true)
  await c.click(filterButton(c, '无纪录'))
  await c.click(c.find(node => node.props['data-game-wall-game'] === 'memory'))
  assert.deepEqual(visibleGames(c), [])
  assert.deepEqual(retainedAchievementValues(c), initial, 'an empty filtered view does not hide the full-set samples')
  props.memoryWon = true
  c.render(); await vue.nextTick()
  assert.deepEqual(retainedAchievementValues(c), [
    ['earnedCount', '1', '2', '1', '2', '+1'], ['bestCount', '2', '2', '2', '2', '0'],
  ])
  assert.equal(c.find(node => node.props['data-game-retained-empty'] !== undefined), undefined)
  props.record = records.recordGameWin(props.record, 'memory', 5)
  c.render(); await vue.nextTick()
  assert.deepEqual(retainedAchievementValues(c)[1], ['bestCount', '2', '2', '2', '2', '0'], 'a better score is not another record-bearing game')
  props.record = records.clearGameRecord(props.record)
  c.render(); await vue.nextTick()
  assert.deepEqual(retainedAchievementValues(c), [
    ['earnedCount', '1', '2', '2', '2', '0'], ['bestCount', '1', '2', '2', '1', '-1'],
  ])
  assert.equal(props.memoryWon, true, 'clearing a best never clears the badge')
  await c.click(c.find(node => node.props['data-game-wall-reset'] !== undefined))
  assert.deepEqual(c.cards(), board)
  assert.equal(record.memoryBestMoves, 7, 'source snapshots remain unchanged')
  assert.deepEqual(c.writes, []); assert.deepEqual(c.events, [])
})

test('retained achievement table names its count units and sample limits with unique accessible native semantics', async () => {
  const left = component({ uid: 'retained-left' }), right = component({ uid: 'retained-right' })
  try {
    for (const [c, uid] of [[left, 'retained-left'], [right, 'retained-right']]) {
      await vue.nextTick()
      const table = c.find(node => node.props['data-game-retained-table'] !== undefined)
      const tools = c.find(node => node.props['data-game-achievement-trend-tools'] !== undefined)
      const trendTitle = c.find(node => node.props.id === `${uid}-achievement-trend-title`)
      const trendNote = c.find(node => node.props.id === `${uid}-achievement-trend-note`)
      assert.equal(tools.props['aria-labelledby'], trendTitle.props.id)
      assert.equal(tools.props['aria-describedby'], trendNote.props.id)
      assert.equal(tools.props.role, undefined)
      const trendStatus = c.find(node => node.props['data-game-achievement-trend'] !== undefined)
      assert.equal(trendStatus.props.role, 'status')
      assert.equal(trendStatus.props['aria-atomic'], 'true')
      for (const text of ['真实汇总样本', '没有按时间记录', '不代表发生次数', '占比分母', '不能代表时间或访客比例']) assert.ok(trendNote.text.includes(text), text)
      const caption = table.children.find(node => node.type === 'caption')
      assert.equal(caption.props.id, `${uid}-retained-trend-caption`)
      assert.equal(table.parent.props['aria-labelledby'], caption.props.id)
      assert.equal(table.parent.props.tabindex, '0')
      assert.equal(table.props['aria-describedby'], `${uid}-retained-trend-note`)
      assert.ok(descendants(table).filter(node => node.type === 'th').every(node => ['row', 'col'].includes(node.props.scope)))
      assert.ok(descendants(table).every(node => !['input', 'button', 'a', 'svg', 'canvas'].includes(node.type)))
      assert.match(nodeText(table), /已获徽章（枚）/); assert.match(nodeText(table), /有最佳纪录（款）/)
      const note = c.find(node => node.props.id === `${uid}-retained-trend-note`).text
      for (const text of ['当前区间', '不随筛选变化', '全部留存和预设窗口', '不是全程极值或完整历史', '不混合各游戏分数或单位']) assert.ok(note.includes(text), text)
      assert.deepEqual(retainedAchievementValues(c), [
        ['earnedCount', '0', '0', '0', '0', '0'], ['bestCount', '0', '0', '0', '0', '0'],
      ])
      assert.deepEqual(c.writes, []); assert.deepEqual(c.events, [])
    }
  } finally { left.unmount(); right.unmount() }
})

test('retained achievement comparisons retire on native close, hidden, unavailable, unmount and rejected mount', async t => {
  for (const reason of ['close', 'hide', 'unavailable', 'unmount', 'failOpen']) await t.test(reason, async () => {
    const props = { memoryWon: true }
    const c = component({ props, failOpen: reason === 'failOpen' })
    try {
      await vue.nextTick()
      if (reason === 'close') c.dialog().close()
      else if (reason === 'hide') { c.document.hidden = true; c.listeners.get('visibilitychange')(); c.document.hidden = false }
      else if (reason === 'unavailable') c.render(false)
      else if (reason === 'unmount') c.unmount()
      props.memoryWon = false
      if (reason !== 'unmount') c.render(false)
      await vue.nextTick()
      if (reason !== 'unmount') assert.deepEqual(retainedAchievementValues(c), [
        ['earnedCount', '0', '0', '0', '0', '0'], ['bestCount', '0', '0', '0', '0', '0'],
      ])
      assert.deepEqual(c.writes, [])
      const fresh = component()
      await vue.nextTick()
      assert.deepEqual(retainedAchievementValues(fresh)[0], ['earnedCount', '0', '0', '0', '0', '0'])
      fresh.unmount()
    } finally { c.unmount() }
  })
})

test('achievement trend ranges and distribution report only the retained real aggregate samples', async t => {
  const props = { record: records.createGameRecord(), memoryWon: false }
  const c = component({ props })
  t.after(() => c.unmount())
  await vue.nextTick()
  const sampleRows = () => descendants(c.find(node => node.props['data-game-trend-samples'] !== undefined))
    .filter(node => node.props['data-game-trend-sample'] !== undefined)
  const distributionRows = () => descendants(c.find(node => node.props['data-game-trend-distribution'] !== undefined))
    .filter(node => node.type === 'tr' && node.props['data-game-trend-distribution'] !== undefined)
  const values = () => retainedAchievementValues(c)
  const update = async change => { change(); c.render(); await vue.nextTick() }
  const range = value => c.find(node => node.props['data-game-trend-range'] === value)
  await update(() => { props.memoryWon = true })
  await update(() => { props.memoryWon = false })
  await update(() => { props.memoryWon = true })
  await update(() => { props.memoryWon = false })
  await update(() => { props.memoryWon = true })
  await update(() => { props.memoryWon = false })
  await update(() => { props.memoryWon = true })
  assert.equal(sampleRows().length, 8, 'the rendered per-sample view is backed by eight actual wall aggregates')
  assert.deepEqual(values(), [
    ['earnedCount', '0', '1', '0', '1', '+1'], ['bestCount', '0', '0', '0', '0', '0'],
  ])
  assert.match(c.find(node => node.props['data-game-trend-metric-summary'] !== undefined).text,
    /相邻区间数量上升 4、下降 3、相同 0/)
  assert.match(c.find(node => node.props['data-game-trend-metric-summary'] !== undefined).text,
    /方向反转 6 次，出现 2 种数量值/)
  assert.match(c.find(node => node.props['data-game-trend-metric-summary'] !== undefined).text,
    /最长数量持平 0 个相邻区间／0 份样本（无 至 无）/)
  assert.match(c.find(node => node.props['data-game-trend-metric-summary'] !== undefined).text,
    /区间低值样本 打开时样本、留存样本 3、留存样本 5、留存样本 7，高值样本 留存样本 2、留存样本 4、留存样本 6、留存样本 8/)
  assert.deepEqual(distributionRows().map(row => [row.props['data-game-trend-distribution'], ...row.children.filter(child => child.type === 'td').map(nodeText)]), [
    [0, '4', '50%', '打开时样本', '留存样本 7'], [1, '4', '50%', '留存样本 2', '留存样本 8'],
  ], 'the distribution exposes observations and their retained first/last sample labels, not a fabricated timeline')
  assert.equal(c.find(node => node.props['data-game-trend-range'] === 'all').props['aria-pressed'], true)
  await c.click(range('recent-five'))
  assert.deepEqual(sampleRows().map(row => row.props['data-game-trend-sample']), [3, 4, 5, 6, 7])
  assert.deepEqual(values(), [
    ['earnedCount', '0', '1', '0', '1', '+1'], ['bestCount', '0', '0', '0', '0', '0'],
  ], 'the range summary and adjacent comparison are restricted to the latest five retained samples')
  assert.equal(c.find(node => node.props['data-game-trend-range'] === 'recent-five').props['aria-pressed'], true)
  await c.click(range('latest-pair'))
  assert.deepEqual(sampleRows().map(row => row.props['data-game-trend-sample']), [6, 7])
  assert.match(achievementTrend(c).text, /比较起点：留存样本 7（随最新留存移动）；比较终点：最新一份/)
  await c.click(range('all'))
  assert.deepEqual(sampleRows().map(row => row.props['data-game-trend-sample']), [0, 1, 2, 3, 4, 5, 6, 7])
  assert.deepEqual(c.writes, []); assert.deepEqual(c.events, [])
})

test('achievement trend supports bounded custom endpoints and relative-sample filters with trusted guarded controls', async t => {
  const props = { record: records.createGameRecord(), memoryWon: false }
  const c = component({ props })
  t.after(() => c.unmount())
  await vue.nextTick()
  const sampleRows = () => descendants(c.find(node => node.props['data-game-trend-samples'] !== undefined))
    .filter(node => node.props['data-game-trend-sample'] !== undefined)
  const update = async change => { change(); c.render(); await vue.nextTick() }
  const change = (key, value, overrides = {}) => c.find(node => node.props[key] !== undefined)
    .props.onChange({ type: 'change', isTrusted: true, target: { value: String(value) }, ...overrides })
  const button = value => value === 'reset'
    ? c.find(node => node.props['data-game-trend-reset'] !== undefined)
    : c.find(node => node.props['data-game-trend-range'] === value)
  await update(() => { props.memoryWon = true })
  await update(() => { props.memoryWon = false })
  await update(() => { props.memoryWon = true })
  await update(() => { props.memoryWon = false })
  await update(() => { props.memoryWon = true })
  await update(() => { props.memoryWon = false })
  await update(() => { props.memoryWon = true })
  const beforeInvalid = c.find(node => node.props['data-game-achievement-trend'] !== undefined).text
  const startControl = c.find(node => node.props['data-game-achievement-trend-baseline'] !== undefined)
  const endControl = c.find(node => node.props['data-game-achievement-trend-end'] !== undefined)
  assert.deepEqual(startControl.children.filter(node => node.type === 'option').map(node => node.props.value), [0, 1, 2, 3, 4, 5, 6, 7])
  assert.deepEqual(endControl.children.filter(node => node.type === 'option').map(node => node.props.value), ['latest', 0, 1, 2, 3, 4, 5, 6, 7])
  for (const event of [null, {}, { type: 'change', isTrusted: false, target: { value: '5' } },
    { type: 'change', isTrusted: true, isComposing: true, target: { value: '5' } },
    { type: 'change', isTrusted: true, keyCode: 229, target: { value: '5' } },
    { type: 'change', isTrusted: true, target: { value: '8' } },
    { type: 'change', isTrusted: true, target: { value: 'latest;alert(1)' } }]) endControl.props.onChange(event)
  assert.equal(c.find(node => node.props['data-game-achievement-trend'] !== undefined).text, beforeInvalid)
  change('data-game-achievement-trend-end', '5'); await vue.nextTick()
  change('data-game-achievement-trend-baseline', '3'); await vue.nextTick()
  assert.deepEqual(sampleRows().map(row => row.props['data-game-trend-sample']), [3, 4, 5])
  assert.deepEqual(retainedAchievementValues(c), [
    ['earnedCount', '0', '1', '0', '1', '+1'], ['bestCount', '0', '0', '0', '0', '0'],
  ])
  assert.match(c.find(node => node.props['data-game-achievement-trend'] !== undefined).text,
    /比较起点：留存样本 4；比较终点：留存样本 6（固定）/)
  assert.match(c.find(node => node.props['data-game-achievement-trend'] !== undefined).text, /已获徽章 1 → 1（净变化 \+0）/)
  const endAfterStart = c.find(node => node.props['data-game-achievement-trend-end'] !== undefined)
  assert.deepEqual(endAfterStart.children.filter(node => node.type === 'option').map(node => node.props.value), ['latest', 3, 4, 5, 6, 7],
    'end choices before the pinned start are omitted from the native control')
  change('data-game-trend-metric', 'bestCount'); await vue.nextTick()
  change('data-game-trend-relation', 'higher'); await vue.nextTick()
  assert.deepEqual(sampleRows().map(row => row.props['data-game-trend-sample']), [],
    'relative filters use the selected metric and the first sample in the selected interval')
  assert.match(c.find(node => node.props['data-game-trend-metric-summary'] !== undefined).text, /高于／等于／低于区间起点的样本 0 \/ 3 \/ 0/)
  const beforeBadFilter = sampleRows().map(row => row.props['data-game-trend-sample'])
  for (const invalid of ['greater', '__proto__', 'constructor', '']) change('data-game-trend-relation', invalid)
  assert.deepEqual(sampleRows().map(row => row.props['data-game-trend-sample']), beforeBadFilter)
  change('data-game-trend-relation', 'same'); await vue.nextTick()
  assert.deepEqual(sampleRows().map(row => row.props['data-game-trend-sample']), [3, 4, 5])
  const stale = c.find(node => node.props['data-game-trend-relation'] !== undefined).props.onChange
  await update(() => { props.memoryWon = false })
  stale({ type: 'change', isTrusted: true, target: { value: 'all' } })
  await vue.nextTick()
  assert.equal(c.find(node => node.props['data-game-trend-relation'] !== undefined).props.value, 'same',
    'old trend controls cannot reinterpret a changed live aggregate series')
  const reset = c.find(node => node.props['data-game-trend-reset'] !== undefined)
  reset.props.onClick({ type: 'click', isTrusted: false }); await vue.nextTick()
  assert.equal(c.find(node => node.props['data-game-trend-metric'] !== undefined).props.value, 'bestCount')
  c.setCurrentGame(false)
  const inactiveReset = c.find(node => node.props['data-game-trend-reset'] !== undefined).props.onClick
  inactiveReset({ type: 'click', isTrusted: true })
  c.setCurrentGame(true)
  await vue.nextTick()
  assert.equal(c.find(node => node.props['data-game-trend-relation'] !== undefined).props.value, 'same')
  await c.click(button('reset'))
  assert.equal(c.find(node => node.props['data-game-trend-metric'] !== undefined).props.value, 'earnedCount')
  assert.equal(c.find(node => node.props['data-game-trend-relation'] !== undefined).props.value, 'all')
  assert.equal(c.find(node => node.props['data-game-achievement-trend-end'] !== undefined).props.value, 'latest')
  assert.deepEqual(c.writes, []); assert.deepEqual(c.events, [])
})

test('fixed trend endpoints retire safely on sample eviction and lifecycle cleanup clears all analysis state', async t => {
  const props = { record: records.createGameRecord(), memoryWon: false }
  const c = component({ props })
  t.after(() => c.unmount())
  await vue.nextTick()
  props.memoryWon = true; c.render(); await vue.nextTick()
  const end = c.find(node => node.props['data-game-achievement-trend-end'] !== undefined)
  end.props.onChange({ type: 'change', isTrusted: true, target: { value: '1' } })
  await vue.nextTick()
  assert.match(c.find(node => node.props['data-game-achievement-trend'] !== undefined).text, /终点：留存样本 2（固定）/)
  for (let index = 0; index < 12; index++) {
    props.memoryWon = !props.memoryWon
    c.render(); await vue.nextTick()
  }
  assert.equal(c.find(node => node.props['data-game-trend-range-notice'] !== undefined).text,
    '固定终点已移出留存范围；终点已回到最新样本。')
  assert.equal(c.find(node => node.props['data-game-achievement-trend-end'] !== undefined).props.value, 'latest')
  assert.match(c.find(node => node.props['data-game-achievement-trend'] !== undefined).text, /终点：最新一份（随数量样本更新）/)
  await c.click(c.find(node => node.props['data-game-trend-range'] === 'recent-five'))
  const metric = c.find(node => node.props['data-game-trend-metric'] !== undefined)
  metric.props.onChange({ type: 'change', isTrusted: true, target: { value: 'bestCount' } })
  await vue.nextTick()
  c.document.hidden = true; c.listeners.get('visibilitychange')(); c.document.hidden = false
  await vue.nextTick()
  const inactiveRange = c.find(node => node.props['data-game-trend-range'] === 'recent-five')
  assert.equal(inactiveRange.props.disabled, true, 'closed dialog retains its inert, disabled controls')
  assert.equal(inactiveRange.props['aria-pressed'], false, 'the previous range choice is cleared')
  assert.equal(c.find(node => node.props['data-game-trend-range'] === 'all').props['aria-pressed'], true)
  assert.equal(c.find(node => node.props['data-game-trend-reset'] !== undefined).props.disabled, true)
  assert.equal(c.find(node => node.props['data-game-trend-metric'] !== undefined).props.value, 'earnedCount')
  assert.equal(c.find(node => node.props['data-game-trend-metric'] !== undefined).props.disabled, true)
  assert.equal(c.find(node => node.props['data-game-trend-relation'] !== undefined).props.value, 'all')
  assert.equal(c.find(node => node.props['data-game-trend-relation'] !== undefined).props.disabled, true)
  assert.equal(c.dialog().open, false)
  assert.equal(c.find(node => node.props['data-game-trend-range-notice'] !== undefined), undefined)
  assert.deepEqual(retainedAchievementValues(c), [
    ['earnedCount', '0', '0', '0', '0', '0'], ['bestCount', '0', '0', '0', '0', '0'],
  ], 'hidden-page cleanup discards range, endpoint, metric, relation and retained samples together')
  assert.deepEqual(c.writes, []); assert.deepEqual(c.events, [['close']])
})

test('trend analysis excludes evicted boundaries and clears pinned controls when retaining only the latest sample', async t => {
  const props = { record: records.createGameRecord(), memoryWon: false }
  const c = component({ props })
  t.after(() => c.unmount())
  await vue.nextTick()
  for (let index = 0; index < 20; index++) {
    props.memoryWon = !props.memoryWon
    c.render(); await vue.nextTick()
  }
  const summary = () => c.find(node => node.props['data-game-trend-metric-summary'] !== undefined).text
  assert.match(summary(), /观察 12 份样本，相邻区间数量上升 5、下降 5、相同 0/)
  assert.match(summary(), /观测形态：10 个相邻样本区间/)
  assert.match(summary(), /方向反转 9 次/)
  assert.match(c.find(node => node.props['data-game-trend-gap-note'] !== undefined).text, /1 处跨已淘汰样本/)
  const rows = descendants(c.find(node => node.props['data-game-trend-samples'] !== undefined))
    .filter(node => node.props['data-game-trend-sample'] !== undefined)
  assert.equal(rows.length, 12)
  assert.match(nodeText(rows[1]), /前序样本已淘汰/)
  const change = (attribute, value, extra = {}) => c.find(node => node.props[attribute] !== undefined)
    .props.onChange({ type: 'change', isTrusted: true, target: { value: String(value) }, ...extra })
  change('data-game-achievement-trend-end', '1'); await vue.nextTick()
  assert.ok(retainedAchievementValues(c).every(row => row.at(-1) === '未比较（中间已淘汰）'),
    'the endpoint table must not label a gap between retained snapshots as an adjacent change')
  change('data-game-achievement-trend-end', 'latest'); await vue.nextTick()
  change('data-game-trend-metric', 'bestCount'); await vue.nextTick()
  assert.match(summary(), /相邻区间数量上升 0、下降 0、相同 10/)
  assert.match(summary(), /最长数量持平 10 个相邻区间／11 份样本（留存样本 2 至 留存样本 12）/)
  await c.click(c.find(node => node.props['data-game-trend-range'] === 'recent-five'))
  assert.equal(c.find(node => node.props['data-game-trend-gap-note'] !== undefined), undefined)
  assert.match(summary(), /观察 5 份样本，相邻区间数量上升 0、下降 0、相同 4/)
  change('data-game-achievement-trend-end', '9'); await vue.nextTick()
  change('data-game-trend-relation', 'higher'); await vue.nextTick()
  assert.equal(descendants(c.find(node => node.props['data-game-trend-samples'] !== undefined))
    .filter(node => node.props['data-game-trend-sample'] !== undefined).length, 0)
  const clear = () => c.find(node => node.props['data-game-trend-clear-history'] !== undefined)
  clear().props.onClick({ type: 'click', isTrusted: true, defaultPrevented: true }); await vue.nextTick()
  assert.ok(clear(), 'prevented actions must not clear the retained samples')
  await c.click(clear())
  assert.equal(c.find(node => node.props['data-game-trend-metric'] !== undefined).props.value, 'earnedCount')
  assert.equal(c.find(node => node.props['data-game-trend-relation'] !== undefined).props.value, 'all')
  assert.equal(c.find(node => node.props['data-game-trend-range'] === 'all').props['aria-pressed'], true)
  assert.match(achievementTrend(c).text, /比较起点：清理后起点；比较终点：最新一份/)
  assert.match(summary(), /观察 1 份样本，相邻区间数量上升 0、下降 0、相同 0/)
  props.memoryWon = true; c.render(); await vue.nextTick()
  assert.match(achievementTrend(c).text, /清理后起点（默认）/)
  assert.match(summary(), /观察 2 份样本，相邻区间数量上升 1、下降 0、相同 0/)
  assert.equal(c.find(node => node.props['data-game-trend-gap-note'] !== undefined), undefined)
  assert.deepEqual(c.writes, []); assert.deepEqual(c.events, [])
})

test('achievement trend snapshots are immutable, bounded, deduplicated and never encode filters, scores or history', () => {
  const stateScript = compileScript(descriptor, { id: 'achievement-trend-state' })
  const code = ts.transpileModule(stateScript.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const module = { exports: {} }, mounts = [], cleanups = [], writes = [], listeners = new Map()
  const document = { hidden: false, activeElement: null, body: { style: { overflow: '' } },
    addEventListener: (name, callback) => listeners.set(name, callback), removeEventListener: name => listeners.delete(name) }
  vm.runInNewContext(code, { module, exports: module.exports, document, HTMLElement: class {}, require(id) {
    if (id === 'vue') return { ...vue, useId: () => 'trend-state', onMounted: fn => mounts.push(fn), onBeforeUnmount: fn => cleanups.push(fn) }
    if (id === '@/utils') return { safeStorage: { get: key => key === games.puzzleBestKey('sequence') ? '6' : null, set: (...args) => writes.push(args) } }
    if (id === '@/nest/cat-games') return games
    if (id === '@/nest/game-record') return records
    throw Error(id)
  } })
  const props = vue.reactive({ available: true, isCurrentGame: () => true, record: records.createGameRecord(), recordStorageAvailable: true, memoryWon: false, challengeBestMoves: null })
  const scope = vue.effectScope()
  const state = scope.run(() => module.exports.default.setup(props, { expose() {}, emit() {} }))
  state.panel.value = { open: false, showModal() { this.open = true }, close() { this.open = false } }
  mounts.forEach(fn => fn())
  try {
    const initial = state.achievementTrend.value
    assert.deepEqual(JSON.parse(JSON.stringify(initial)), [{ earnedCount: 1, bestCount: 1 }], 'baseline follows initial storage load')
    state.filterWall('badge', true); state.filterWall('best', false); state.filterWallScope('temporary')
    const choice = state.wallGameChoices.find(choice => choice.value === 'maze')
    const unchanged = state.wallFilter.value
    for (const invalid of [null, undefined, 'maze', 'constructor', '__proto__', { value: 'maze', label: '毛线球迷宫' }, { ...choice }, ['maze']]) {
      state.filterWallGame(invalid)
      assert.equal(state.wallFilter.value, unchanged, 'only canonical game choice identity is accepted')
    }
    state.filterWallGame(choice)
    assert.equal(state.wallFilter.value.game, 'maze')
    assert.equal(state.achievementTrend.value, initial)
    state.resetWallFilters()
    assert.equal(state.wallFilter.value.game, 'all')
    props.recordStorageAvailable = false
    state.puzzleBests.value = { sequence: 5 }
    assert.equal(state.achievementTrend.value, initial, 'view filters, scope and numeric score improvements do not add points')
    assert.deepEqual(JSON.parse(JSON.stringify(state.retainedAchievementTrend.value)).map(row => [row.key, row.min, row.max, row.previous, row.current, row.delta]), [
      ['earnedCount', 1, 1, 1, 1, 0], ['bestCount', 1, 1, 1, 1, 0],
    ], 'best-count baseline includes only the locally loaded sequence record')
    assert.deepEqual(JSON.parse(JSON.stringify(state.achievementTrendMetricSummary.value)), {
      metric: 'earnedCount', first: 1, current: 1, min: 1, max: 1,
      higherIntervals: 0, lowerIntervals: 0, unchangedIntervals: 0, observations: 1,
      higherFromStart: 0, equalToStart: 1, lowerFromStart: 0,
    })
    assert.deepEqual(JSON.parse(JSON.stringify(state.achievementTrendShape.value)), {
      largestObservedRise: 0, largestObservedDrop: 0, reversals: 0, distinctValues: 1,
      intervalCount: 0, omittedBoundaries: 0, netChange: 0, longestFlatIntervals: 0, longestFlatSamples: 0,
      longestFlatFrom: '', longestFlatTo: '', minLabels: ['打开时样本'], maxLabels: ['打开时样本'],
    })
    assert.deepEqual(JSON.parse(JSON.stringify(state.achievementTrendDistribution.value)), [
      { value: 1, observations: 1, firstIndex: 0, lastIndex: 0, percent: 100, firstLabel: '打开时样本', lastLabel: '打开时样本' },
    ], 'derived trend analytics are immutable functions of the one real opening sample')
    props.memoryWon = true
    props.record = records.recordGameWin(records.createGameRecord(), 'memory', 8)
    assert.deepEqual(JSON.parse(JSON.stringify(state.achievementTrend.value.at(-1))), { earnedCount: 2, bestCount: 2 })
    const changed = state.achievementTrend.value
    props.record = records.recordGameWin(props.record, 'memory', 6)
    assert.equal(state.achievementTrend.value, changed)
    props.record = records.clearGameRecord(props.record)
    assert.equal(state.achievementTrendSummary.value.bestDelta, 0)
    for (let i = 0; i < 30; i++) props.memoryWon = !props.memoryWon
    const snapshots = state.achievementTrend.value
    assert.equal(snapshots.length, 12)
    assert.equal(snapshots[0], initial[0], 'capacity retains the dialog baseline, not a moving baseline')
    assert.ok(Object.isFrozen(snapshots))
    snapshots.forEach((snapshot, index) => {
      assert.ok(Object.isFrozen(snapshot))
      assert.deepEqual(Object.keys(snapshot).sort(), ['bestCount', 'earnedCount'])
      assert.ok(Object.values(snapshot).every(value => Number.isInteger(value) && value >= 0 && value <= 7))
      if (index) assert.notDeepEqual(snapshot, snapshots[index - 1])
    })
    state.puzzleBests.value = Object.fromEntries(wallGames.slice(1).map(([id, , , , score]) => [id, score]))
    assert.equal(state.retainedAchievementTrend.value.find(row => row.key === 'bestCount').max, 6)
    state.puzzleBests.value = { sequence: 5 }
    for (let i = 0; i < 30; i++) props.memoryWon = !props.memoryWon
    const retained = state.retainedAchievementTrend.value
    assert.ok(Object.isFrozen(retained) && retained.every(Object.isFrozen))
    assert.deepEqual(JSON.parse(JSON.stringify(retained)).map(row => [row.key, row.min, row.max]), [
      ['earnedCount', 1, 2], ['bestCount', 1, 1],
    ], 'rolled-out extremes are not misrepresented as all-time ranges')
    const beforeStale = state.achievementTrend.value
    props.isCurrentGame = () => false
    props.memoryWon = !props.memoryWon
    assert.equal(state.achievementTrend.value, beforeStale, 'an obsolete parent scene cannot add samples')
    document.hidden = true
    listeners.get('visibilitychange')()
    document.hidden = false
    props.memoryWon = !props.memoryWon
    assert.equal(state.achievementTrend.value.length, 0, 'cleanup retires the trend and later canonical changes cannot revive it')
    assert.ok(state.retainedAchievementTrend.value.every(row => row.min === 0 && row.max === 0 && row.delta === 0))
    assert.deepEqual(writes, [])
  } finally { cleanups.forEach(fn => fn()); scope.stop() }
})

test('all seven scores use their own units and fixed badges, each backed by a distinct existing source', () => {
  const localValues = new Map(wallGames.slice(1).map(([id, , , , score]) => [games.puzzleBestKey(id), String(score)]))
  const props = { record: records.recordGameWin(records.createGameRecord(), 'memory', 5), memoryWon: true, recordStorageAvailable: true, challengeBestMoves: 6 }
  const c = component({ props, localValues })
  assert.match(wallSummary(c).text, /有纪录 7 \/ 7 · 已获徽章 7 \/ 7/)
  for (const [id, name, badge, goal, score, unit] of wallGames) {
    assert.equal(c.best(id), `最佳 ${score} ${unit}`)
    const text = rowText(c, id)
    for (const expected of [name, badge, '已获得', `本机 ${score} ${unit}`]) assert.ok(text.includes(expected), `${id}: ${expected}`)
    assert.ok(!nodeText(achievementSummary(c, id)).includes(goal), 'earned goals stay out of the compact summary')
    assert.ok(text.includes(goal), 'earned goals remain available in the details')
    assert.ok(wallRow(c, id).children.find(node => node.type === 'svg').children.some(child => child.type === 'path'))
  }
  assert.deepEqual(c.writes, [])
  assert.deepEqual(c.events, [])
  assert.equal(badgeHint(c), '已获得全部游戏徽章。')
  c.unmount()
})

const share = c => c.find(node => node.props['data-game-share'] !== undefined)
const shareCard = c => c.find(node => node.props['data-game-share-card'] !== undefined)
async function openShare(c) {
  await vue.nextTick()
  const details = share(c), summary = details.children.find(node => node.type === 'summary')
  assert.equal(details.type, 'details')
  assert.equal(details.parent, wall(c).parent)
  assert.ok(!details.open && details.props.open === undefined)
  assert.match(summary.text, /成就分享卡.*自行截图.*不会上传/)
  await c.click(summary)
  assert.equal(details.open, true)
  const card = shareCard(c)
  assert.equal(card.parent, details)
  assert.equal(card.type, 'article')
  const title = card.children.find(node => node.type === 'h3')
  assert.ok(title.props.id && card.props['aria-labelledby'] === title.props.id)
  assert.equal(card.children.find(node => node.type === 'svg').props['aria-hidden'], 'true')
  return summary
}
function checkShare(c, bestCount, badges) {
  const card = shareCard(c), text = nodeText(card)
  assert.ok(wallSummary(c).text.includes(`有纪录 ${bestCount} / 7 · 已获徽章 ${badges.length} / 7`))
  assert.ok(text.includes(`已获 ${badges.length} / 7 枚徽章，${bestCount} 款游戏有最佳纪录。`))
  const list = card.children.find(node => node.type === 'ul')
  if (badges.length) {
    assert.equal(list.props['aria-label'], '已获游戏徽章')
    const items = list.children.filter(node => node.type === 'li')
    assert.equal(items.length, badges.length)
    badges.forEach((badge, index) => assert.ok(nodeText(items[index]).includes(badge)))
  } else assert.equal(list, undefined)
  for (const [, , badge] of wallGames) assert.equal(text.includes(badge), badges.includes(badge))
  assert.equal(text.includes('徽章集齐'), badges.length === wallGames.length)
  assert.doesNotMatch(text, /次尝试|步数|本局|还差|下一枚|\d{4}-\d\d-\d\d|forged/)
}

test('share filters intersect by fixed game and record scope without changing global headlines or wall filters', async t => {
  const props = { record: records.recordGameWin(records.createGameRecord(), 'memory', 5), memoryWon: true, recordStorageAvailable: true }
  const localValues = new Map([[games.puzzleBestKey('sequence'), '3']])
  const c = component({ props, localValues })
  t.after(() => c.unmount())
  await openShare(c)
  const text = () => nodeText(shareCard(c))
  const visibleBadges = () => shareCard(c).children.find(node => node.type === 'ul')?.children.filter(node => node.type === 'li').map(nodeText) ?? []
  const headline = () => c.find(node => node.props['data-game-share-headline'] !== undefined).text
  const before = headline()
  assert.match(text(), /已获 2 \/ 7 枚徽章，2 款游戏有最佳纪录。/)
  assert.ok(visibleBadges().some(badge => badge.includes('记忆搭档')))
  const initialList = shareCard(c).children.find(node => node.type === 'ul')
  assert.ok(initialList.children.some(node => nodeText(node).includes('日常编排师')))
  const selectGameFilter = value => gameShareFilter(c, 'game', value)
  const selectScope = value => gameShareFilter(c, 'scope', value)
  selectGameFilter('sequence').props.onClick({ type: 'click', isTrusted: true })
  await vue.nextTick()
  assert.match(text(), /已获 2 \/ 7 枚徽章/)
  assert.ok(visibleBadges().every(badge => !badge.includes('记忆搭档')))
  assert.ok(visibleBadges().some(badge => badge.includes('日常编排师')))
  assert.equal(visibleBadges().length, 1)
  selectScope('local').props.onClick({ type: 'click', isTrusted: true })
  await vue.nextTick()
  assert.equal(visibleBadges().length, 1)
  const empty = selectScope('none')
  empty.props.onClick({ type: 'click', isTrusted: true })
  await vue.nextTick()
  assert.match(text(), /没有已获徽章显示/)
  assert.match(text(), /已获 2 \/ 7 枚徽章，2 款游戏有最佳纪录。/)
  assert.equal(headline(), before, 'share filtering never alters global summary counts')
  const stale = selectGameFilter('all').props.onClick
  props.memoryWon = false; c.render(); await vue.nextTick()
  stale({ type: 'click', isTrusted: true })
  assert.equal(gameShareFilter(c, 'game', 'sequence').props['aria-pressed'], true)
  assert.equal(wall(c).props.open, undefined, 'share-only filtering never opens or changes the achievement wall')
  assert.equal(gameShareFilter(c, 'game', 'all').props['aria-pressed'], false, 'stale share action cannot reset the selected share filter')
  assert.deepEqual([c.writes, c.events], [[], []])
})

test('share name search and independent clear controls intersect without changing global counts or gameplay', async t => {
  const c = component({ props: { record: records.recordGameWin(records.createGameRecord(), 'memory', 5), memoryWon: true, recordStorageAvailable: true },
    localValues: new Map([[games.puzzleBestKey('sequence'), '6'], [games.puzzleBestKey('maze'), '12']]) })
  t.after(() => c.unmount())
  await openShare(c)
  const headline = c.find(node => node.props['data-game-share-headline'] !== undefined).text
  const badges = () => shareCard(c).children.find(node => node.type === 'ul')?.children.filter(node => node.type === 'li').map(nodeText) ?? []
  const input = c.find(node => node.props['data-game-share-name-filter'] !== undefined)
  assert.equal(input.props.maxlength, '40')
  const send = value => { input.props.onInput({ type: 'input', isTrusted: true, target: { value } }); return vue.nextTick() }
  await send('  日常   编排师  ')
  assert.equal(badges().length, 1)
  assert.match(badges()[0], /日常编排师/)
  assert.equal(c.find(node => node.props['data-game-share-headline'] !== undefined).text, headline)
  const badInput = input.props.onInput
  badInput({ type: 'input', isTrusted: false, target: { value: '' } }); await vue.nextTick()
  assert.equal(badges().length, 1, 'untrusted input cannot clear or replace a filter')
  const clearQuery = c.find(node => node.props['data-game-share-clear-filter'] === 'query')
  await c.click(clearQuery)
  assert.equal(badges().length, 3)
  await c.click(c.find(node => node.props['data-game-share-game'] === 'sequence'))
  assert.ok(badges()[0].includes('日常编排师'))
  assert.equal(badges().length, 1)
  await c.click(c.find(node => node.props['data-game-share-clear-filter'] === 'game'))
  assert.equal(badges().length, 3, 'clearing one selected dimension retains the other filter state')
  input.props.onInput({ type: 'input', isTrusted: true, target: { value: 'no matching badge' } }); await vue.nextTick()
  assert.equal(badges().length, 0)
  assert.match(nodeText(shareCard(c)), /当前条件没有已获徽章显示/)
  assert.match(c.find(node => node.props['data-game-share-filter-summary'] !== undefined).text, /名称“no matching badge”/)
  await c.click(c.find(node => node.props['data-game-share-reset'] !== undefined))
  assert.equal(badges().length, 3)
  assert.deepEqual([c.writes, c.events], [[], []])
})

test('share export is a bounded preview of the exact filtered badge rows and supports privacy-limited JSON/CSV', async t => {
  const props = { record: records.recordGameWin(records.createGameRecord(), 'memory', 9876), memoryWon: true, recordStorageAvailable: false }
  const c = component({ props, localValues: new Map([[games.puzzleBestKey('sequence'), '6'], [games.puzzleBestKey('maze'), '12']]) })
  t.after(() => c.unmount())
  await openShare(c)
  const preview = format => c.find(node => node.props['data-game-share-report-preview'] === format)
  const confirm = () => c.find(node => node.props['data-game-share-report-confirm'] !== undefined)
  const proposal = () => c.find(node => node.props['data-game-share-report-proposal'] !== undefined)
  await c.click(gameShareFilter(c, 'game', 'maze'))
  await c.click(preview('json'))
  assert.equal(proposal().props['data-game-share-report-proposal'], '')
  assert.deepEqual(descendants(proposal()).filter(node => node.props['data-game-share-report-row'] !== undefined)
    .map(node => node.props['data-game-share-report-row']), ['maze'])
  assert.match(nodeText(proposal()), /显示 1 枚／全部已获 3 枚/)
  const stale = confirm().props.onClick
  await c.click(gameShareFilter(c, 'game', 'sequence'))
  assert.equal(proposal(), undefined, 'filter edits clear the pending frozen report')
  stale({ type: 'click', isTrusted: true }); await vue.nextTick()
  assert.equal(c.downloads.length, 0, 'a confirmation bound to an old visible set cannot download')
  await c.click(preview('json'))
  await c.click(confirm())
  let payload = JSON.parse(c.downloads.at(-2).parts.join(''))
  assert.deepEqual(payload, {
    version: 1, kind: 'game-badge-share',
    rows: [{ id: 'sequence', badge: '日常编排师', recorded: true, scope: 'local' }],
    summary: { shownEarned: 1, totalEarned: 3, totalGames: 7 },
  })
  assert.equal(c.downloads.at(-1).download, 'maimai-badge-share-v1.json')
  assert.match(c.find(node => node.props['data-game-share-report-status'] !== undefined).text, /已发起.*不代表浏览器已经保存/)
  assert.doesNotMatch(JSON.stringify(payload), /9876|timestamp|date|query|name|text|identity/i)
  await c.click(preview('csv'))
  const csvProposal = nodeText(proposal())
  assert.match(csvProposal, /待导出 CSV/)
  await c.click(confirm())
  assert.equal(c.downloads.at(-1).download, 'maimai-badge-share-v1.csv')
  const csv = c.downloads.at(-2).parts.join('')
  assert.ok(csv.startsWith('﻿'))
  assert.match(csv, /"badge","sequence","日常编排师","true","local"/)
  assert.match(csv, /"summary","","","","","1","3","7"/)
  assert.doesNotMatch(csv, /9876|sequence.*\b6\b|筛选条件|日常编排师.*forged/)
  const input = c.find(node => node.props['data-game-share-name-filter'] !== undefined)
  input.props.onInput({ type: 'input', isTrusted: true, target: { value: '不会匹配任何徽章' } }); await vue.nextTick()
  assert.equal(c.find(node => node.props['data-game-share-filter-summary'] !== undefined).props['aria-atomic'], 'true')
  assert.equal(c.find(node => node.props['data-game-share-card'] !== undefined).children.find(node => node.type === 'ul'), undefined)
  const beforePreview = c.downloads.length
  await c.click(preview('json'))
  assert.equal(c.downloads.length, beforePreview, 'preview does not create or download a file')
  assert.ok(proposal().children.some(node => node.props['data-game-share-report-empty'] !== undefined))
  const beforeConfirm = c.downloads.length
  await c.click(confirm())
  assert.equal(c.downloads.length, beforeConfirm + 2)
  payload = JSON.parse(c.downloads.at(-2).parts.join(''))
  assert.deepEqual(payload.rows, [], 'empty filtering exports no fallback badge rows')
  assert.deepEqual(payload.summary, { shownEarned: 0, totalEarned: 3, totalGames: 7 })
  assert.doesNotMatch(c.downloads.at(-2).parts.join(''), /不会匹配任何徽章|9876/)
  assert.deepEqual(c.writes, []); assert.deepEqual(c.events, [])
})

test('share report export actions reject blocked, synthetic, stale, IME and lifecycle callbacks and release object URLs', async t => {
  const props = { record: records.recordGameWin(records.createGameRecord(), 'memory', 7), memoryWon: true }
  const c = component({ props })
  t.after(() => c.unmount())
  await openShare(c)
  const preview = () => c.find(node => node.props['data-game-share-report-preview'] === 'json')
  const proposal = () => c.find(node => node.props['data-game-share-report-proposal'] !== undefined)
  for (const event of [null, {}, { type: 'click', isTrusted: false }, { type: 'click', isTrusted: true, defaultPrevented: true },
    { type: 'click', isTrusted: true, isComposing: true }, { type: 'click', isTrusted: true, keyCode: 229 }]) preview().props.onClick(event)
  assert.equal(proposal(), undefined)
  await c.click(preview())
  const stale = c.find(node => node.props['data-game-share-report-confirm'] !== undefined).props.onClick
  c.dialog().props.onCompositionstart(key('Process')); await vue.nextTick()
  assert.equal(proposal(), undefined, 'IME composition invalidates an older export proposal')
  stale({ type: 'click', isTrusted: true }); await vue.nextTick()
  assert.equal(c.downloads.length, 0)
  c.dialog().props.onCompositionend(key('Process'))
  await vue.nextTick()
  await c.click(preview())
  const current = c.find(node => node.props['data-game-share-report-confirm'] !== undefined).props.onClick
  c.setCurrentGame(false); current({ type: 'click', isTrusted: true }); c.setCurrentGame(true)
  assert.equal(c.downloads.length, 0)
  await c.click(c.find(node => node.props['data-game-share-report-confirm'] !== undefined))
  const url = c.downloads.at(-1).href
  props.memoryWon = false; c.render(); await vue.nextTick()
  assert.ok(c.revokedUrls.includes(url), 'canonical changes revoke an already created report URL')
  await c.click(preview())
  const old = c.find(node => node.props['data-game-share-report-confirm'] !== undefined).props.onClick
  c.document.hidden = true; c.listeners.get('visibilitychange')(); c.document.hidden = false
  old({ type: 'click', isTrusted: true }); await vue.nextTick()
  assert.equal(c.find(node => node.props['data-game-share-report-proposal'] !== undefined), undefined)
  assert.deepEqual(c.events, [['close']])
  assert.deepEqual(c.writes, [])
})

test('share name filtering guards input, preserves sibling conditions and clears on dialog invalidation', async t => {
  const props = { record: records.recordGameWin(records.createGameRecord(), 'memory', 9876), memoryWon: true }
  const c = component({ props, localValues: new Map([[games.puzzleBestKey('sequence'), '3']]) })
  t.after(() => c.unmount())
  await openShare(c)
  const input = () => c.find(node => node.props['data-game-share-name-filter'] !== undefined)
  const enter = async value => { input().props.onInput({ type: 'input', isTrusted: true, target: { value } }); await vue.nextTick() }
  const current = input().props.onInput
  for (const event of [null, {}, { type: 'input', isTrusted: false, target: { value: 'a' } },
    { type: 'input', isTrusted: true, defaultPrevented: true, target: { value: 'a' } },
    { type: 'input', isTrusted: true, isComposing: true, target: { value: 'a' } },
    { type: 'input', isTrusted: true, keyCode: 229, target: { value: 'a' } },
    { type: 'change', isTrusted: true, target: { value: 'a' } },
    { type: 'input', isTrusted: true, target: { value: 'x'.repeat(41) } },
    { type: 'input', isTrusted: true, target: { value: 123 } }]) current(event)
  assert.equal(input().props.value, '')
  c.dialog().props.onCompositionstart(key('Process')); await vue.nextTick()
  assert.notEqual(input().props.disabled, true, 'an IME search field must stay enabled during composition')
  c.dialog().props.onCompositionend(key('Process')); await vue.nextTick()
  input().props.onCompositionend({ type: 'compositionend', isTrusted: false, target: { value: 'untrusted' } }); await vue.nextTick()
  assert.equal(input().props.value, '', 'synthetic IME completion cannot set the share filter')
  input().props.onCompositionend({ type: 'compositionend', isTrusted: true, target: { value: '日常' } }); await vue.nextTick()
  assert.equal(input().props.value, '日常', 'a trusted IME commit applies its final authored name query')
  current({ type: 'input', isTrusted: true, target: { value: 'stale' } }); await vue.nextTick()
  assert.equal(input().props.value, '日常', 'pre-composition input callbacks cannot resume')
  await enter('9876')
  assert.doesNotMatch(nodeText(shareCard(c)), /四对记忆|记忆搭档|9876/, 'names are searched without reading a record score')
  await enter('记忆')
  await c.click(gameShareFilter(c, 'game', 'memory')); await c.click(gameShareFilter(c, 'scope', 'temporary'))
  const clear = key => c.find(node => node.props['data-game-share-clear-filter'] === key)
  await c.click(clear('game'))
  assert.equal(gameShareFilter(c, 'scope', 'temporary').props['aria-pressed'], true)
  assert.equal(input().props.value, '记忆')
  await c.click(clear('query'))
  assert.equal(gameShareFilter(c, 'scope', 'temporary').props['aria-pressed'], true)
  await c.click(clear('scope'))
  assert.equal(c.find(node => node.props['data-game-share-active-filters'] !== undefined), undefined)
  await enter('日常')
  const stale = input().props.onInput
  props.memoryWon = false; c.render(); await vue.nextTick()
  stale({ type: 'input', isTrusted: true, target: { value: '记忆' } }); await vue.nextTick()
  assert.equal(input().props.value, '日常', 'a new canonical snapshot retires old input callbacks')
  c.dialog().close(); await vue.nextTick()
  stale({ type: 'input', isTrusted: true, target: { value: 'old' } }); await vue.nextTick()
  assert.equal(shareCard(c), undefined)
  assert.deepEqual([c.writes, c.events], [[], [['close']]])
})

test('share filters hide unrelated four-pair explanations and keep them only in the matching scope', async t => {
  const props = { record: records.recordGameWin(records.createGameRecord(), 'memory', 9876), recordStorageAvailable: false }
  const localValues = new Map([[games.puzzleBestKey('sequence'), '3']])
  const c = component({ props, localValues })
  t.after(() => c.unmount())
  await openShare(c)
  const text = () => nodeText(shareCard(c))
  const choose = async (key, value) => {
    gameShareFilter(c, key, value).props.onClick({ type: 'click', isTrusted: true })
    await vue.nextTick()
  }

  assert.match(text(), /四对记忆已有最佳纪录，尚未获得徽章。/)
  assert.match(text(), /四对最佳成绩暂留本页/)
  await choose('game', 'sequence')
  assert.doesNotMatch(text(), /四对记忆|四对最佳成绩/)
  await choose('game', 'memory')
  assert.match(text(), /四对记忆已有最佳纪录，尚未获得徽章。/)
  assert.match(text(), /四对最佳成绩暂留本页/)
  await choose('scope', 'local')
  assert.doesNotMatch(text(), /四对记忆|四对最佳成绩/)
  await choose('scope', 'temporary')
  assert.match(text(), /四对记忆已有最佳纪录，尚未获得徽章。/)
  assert.match(text(), /四对最佳成绩暂留本页/)
  await choose('game', 'sequence')
  assert.doesNotMatch(text(), /四对记忆|四对最佳成绩/)
  assert.deepEqual([c.writes, c.events], [[], []])
})

test('local share card follows independent memory records and badges without copying unrelated input', async () => {
  const props = { record: { version: 1, memoryBestMoves: 4, name: 'forged' }, challengeBestMoves: 6 }
  const c = component({ props, localValues: new Map([[games.puzzleBestKey('sequence'), 'forged']]) })
  await openShare(c)
  checkShare(c, 0, [])
  assert.match(nodeText(shareCard(c)), /第一枚徽章/)
  props.record = records.recordGameWin(records.createGameRecord(), 'memory', 9876)
  c.render(); await vue.nextTick()
  checkShare(c, 1, [])
  assert.match(nodeText(shareCard(c)), /已有最佳纪录，尚未获得徽章.*暂留本页/)
  assert.doesNotMatch(nodeText(shareCard(c)), /9876|第一枚徽章/)
  props.memoryWon = true
  props.recordStorageAvailable = true
  c.render(); await vue.nextTick()
  checkShare(c, 1, ['记忆搭档'])
  assert.doesNotMatch(nodeText(shareCard(c)), /暂留本页|尚未获得徽章/)
  props.record = records.clearGameRecord(props.record)
  c.render(); await vue.nextTick()
  checkShare(c, 0, ['记忆搭档'])
  assert.match(nodeText(shareCard(c)), /已获徽章，暂无最佳纪录/)
  assert.ok(share(c).open)
  assert.deepEqual([c.writes, c.events], [[], []])
  c.unmount()
})

test('all seven earned names fit the read-only share list even when four-pair best is missing', async () => {
  const localValues = new Map(wallGames.slice(1).reverse().map(([id, , , , score]) => [games.puzzleBestKey(id), String(score)]))
  const props = { memoryWon: true, recordStorageAvailable: true }
  const c = component({ props, localValues })
  await openShare(c)
  const names = wallGames.map(([, , badge]) => badge)
  checkShare(c, 6, names)
  props.record = records.recordGameWin(records.createGameRecord(), 'memory', 5)
  c.render(); await vue.nextTick()
  checkShare(c, 7, names)
  function checkReadOnly(node) {
    assert.ok(!['a', 'button', 'input', 'form', 'canvas', 'img'].includes(node.type))
    assert.ok(!Object.keys(node.props).some(prop => /^on[A-Z]/.test(prop)))
    node.children.forEach(checkReadOnly)
  }
  checkReadOnly(shareCard(c))
  assert.deepEqual([c.writes, c.events], [[], []])
  c.unmount()
})

test('opening and folding the share card leaves the active game, wall disclosure and reset confirmation intact', async () => {
  const c = component({ props: { record: records.recordGameWin(records.createGameRecord(), 'memory', 6) } })
  await c.start()
  const [first, second] = pairs(games.createMemoryRound(1))[0]
  await c.flip(first)
  await c.click(gameControl(c, 'reset'))
  await c.click(wallSummary(c)); await c.click(achievementSummary(c, 'sequence'))
  const confirm = gameControl(c, 'confirm'), match = c.cards()[second].props.onClick
  const reads = [...c.reads], hint = badgeHint(c)
  const summary = await openShare(c)
  checkShare(c, 1, [])
  await c.click(summary)
  assert.equal(share(c).open, false)
  assert.ok(wall(c).open && achievement(c, 'sequence').open)
  assert.equal(gameControl(c, 'confirm'), confirm)
  assert.equal(badgeHint(c), hint)
  assert.deepEqual([c.reads, c.writes, c.events], [reads, [], []])
  match({}); await vue.nextTick()
  assert.match(badgeHint(c), /本局配对 1 \/ 4/)
  c.unmount()
})

test('share card marks dialog-only results, tracks successful saves and retires on dialog invalidation', async () => {
  const settings = { storageFails: true, localValues: new Map([[games.puzzleBestKey('sequence'), '7']]) }
  const c = component(settings)
  const stale = await openShare(c)
  await c.selectGame('memory-challenge'); await c.start(); await winChallenge(c, 1)
  checkShare(c, 2, ['六对巧手', '日常编排师'])
  const text = nodeText(shareCard(c))
  assert.match(text, /六对巧手\s*成绩仅限本弹窗.*日常编排师/)
  assert.equal(text.match(/成绩仅限本弹窗/g)?.length, 1)
  await c.selectGame('daily-lights'); await c.start()
  assert.equal(nodeText(shareCard(c)), text, 'the current board and day are private')
  c.document.hidden = true; c.listeners.get('visibilitychange')(); c.document.hidden = false
  await c.click(stale)
  assert.equal(share(c), undefined)
  assert.equal(shareCard(c), undefined)
  assert.deepEqual(c.events, [['completed', 'memory-challenge', 6], ['close']])
  c.unmount()
  const reopened = component(settings)
  await openShare(reopened)
  checkShare(reopened, 1, ['日常编排师'])
  await reopened.selectGame('memory-challenge'); await reopened.start(); await winChallenge(reopened, 1)
  assert.match(nodeText(shareCard(reopened)), /成绩仅限本弹窗/)
  settings.storageFails = false
  await reopened.start(); await winChallenge(reopened, 2)
  checkShare(reopened, 2, ['六对巧手', '日常编排师'])
  assert.doesNotMatch(nodeText(shareCard(reopened)), /成绩仅限本弹窗/)
  reopened.render(false); await vue.nextTick()
  assert.equal(shareCard(reopened), undefined)
  reopened.unmount()
})

test('next badge follows earned rows and exposes only the active board progress', async () => {
  const props = { record: records.recordGameWin(records.createGameRecord(), 'memory', 4), memoryWon: true }
  const c = component({ props, localValues: new Map([[games.puzzleBestKey('memory-challenge'), '6']]) })
  assert.match(badgeHint(c), /下一枚徽章「日常编排师」 · 日常排序 · 尚未开始本局；目标是从第一关连续排对三关/)
  await c.selectGame('sequence')
  await c.start()
  assert.match(badgeHint(c), /连续过关 0 \/ 3，还差 3 关/)
  await order(c, games.SEQUENCE_LEVELS[0].target)
  await c.click(control(c, 'submit'))
  assert.match(badgeHint(c), /连续过关 1 \/ 3，还差 2 关/)
  await c.click(control(c, 'next'))
  const stale = c.find(value => value.props['data-game-start'] !== undefined).props.onClick
  await c.start()
  stale({})
  await vue.nextTick()
  assert.match(badgeHint(c), /本次不能连闯三关，请切换游戏后从第一关重试/)
  c.unmount()
})

test('reading progress and reset or stale callbacks never mutate achievement state', async () => {
  const c = component()
  await c.start()
  const group = pairs(games.createMemoryRound(1))[0]
  await c.flip(group[0])
  const before = { hint: badgeHint(c), reads: [...c.reads], writes: [...c.writes], events: [...c.events], card: c.cards()[group[0]] }
  await c.click(wallSummary(c))
  await c.click(achievementSummary(c, 'memory'))
  assert.equal(badgeHint(c), before.hint)
  assert.deepEqual(c.reads, before.reads)
  assert.deepEqual(c.writes, before.writes)
  assert.deepEqual(c.events, before.events)
  assert.equal(c.cards()[group[0]], before.card)
  const stale = c.cards()[group[1]].props.onClick
  await c.start()
  stale({})
  await vue.nextTick()
  assert.match(badgeHint(c), /本局配对 0 \/ 4，还差 4 对/)
  assert.equal(c.cards().filter(card => card.props['aria-pressed']).length, 0)
  c.unmount()
})

test('memory best and canonical badge refresh separately in the mixed wall, including owner reset and uncertain saves', async () => {
  const localValues = new Map([[games.puzzleBestKey('sequence'), '5']])
  const props = { record: records.recordGameWin(records.createGameRecord(), 'memory', 8), memoryWon: false }
  const c = component({ props, localValues })
  assert.match(wallSummary(c).text, /有纪录 2 \/ 7 · 已获徽章 1 \/ 7/)
  assert.match(rowText(c, 'memory'), /本页（保存未确认） 8 次尝试.*尚未获得/)
  assert.match(rowText(c, 'sequence'), /本机 5 次尝试.*已获得/)
  await c.start(); await win(c)
  assert.match(rowText(c, 'memory'), /8 次尝试.*尚未获得/, 'a won child board waits for both owner props')
  assert.match(wallStats(c), /已获徽章 1，待获 6 · 有纪录 2（本机保存 1，临时保留 1）/, 'a completed round and the next badge hint do not count as owner confirmation')
  props.record = records.recordGameWin(props.record, 'memory', 4)
  props.recordStorageAvailable = true
  props.memoryWon = true
  c.render(); await vue.nextTick()
  assert.match(rowText(c, 'memory'), /本机 4 次尝试.*已获得/)
  assert.match(wallSummary(c).text, /有纪录 2 \/ 7 · 已获徽章 2 \/ 7/)
  await c.click(gameControl(c, 'reset')); await c.click(gameControl(c, 'confirm'))
  assert.match(rowText(c, 'memory'), /本机 4 次尝试/, 'reset request alone cannot erase a score')
  props.record = records.clearGameRecord(props.record)
  c.render(); await vue.nextTick()
  assert.match(rowText(c, 'memory'), /暂无纪录.*已获得/)
  assert.match(wallSummary(c).text, /有纪录 1 \/ 7 · 已获徽章 2 \/ 7/)
  props.memoryWon = false
  c.render(); await vue.nextTick()
  assert.match(rowText(c, 'memory'), /暂无纪录.*尚未获得/)
  assert.match(wallSummary(c).text, /有纪录 1 \/ 7 · 已获徽章 1 \/ 7/)
  assert.match(rowText(c, 'sequence'), /本机 5 次尝试.*已获得/)
  assert.deepEqual(c.events, [['completed', 'memory', 4], ['resetRecord']])
  assert.deepEqual(c.writes, [])
  c.unmount()
})

test('viewing the native wall leaves the same unfinished board, generation, selection and storage intact', async () => {
  const c = component()
  await c.start()
  const [first, second] = pairs(games.createMemoryRound(1))[0]
  await c.flip(first)
  const card = c.cards()[first], match = c.cards()[second].props.onClick
  const summary = wallSummary(c)
  await c.click(summary)
  assert.equal(wall(c).open, true)
  assert.equal(c.cards()[first], card)
  assert.equal(card.props['aria-pressed'], true)
  assert.equal(c.find(node => node.props['data-game-select'] === 'memory').props['aria-pressed'], true)
  assert.match(c.text(), /已配对 0 \/ 4，尝试 0 次/)
  await c.click(summary)
  assert.equal(wall(c).open, false)
  match({}); await vue.nextTick()
  assert.match(c.text(), /已配对 1 \/ 4，尝试 1 次/)
  assert.deepEqual(c.events, [])
  assert.deepEqual(c.writes, [])
  c.unmount()
})

test('one native achievement disclosure at a time, without board, selection, reset, event or storage effects', async () => {
  const props = { record: records.recordGameWin(records.createGameRecord(), 'memory', 6), memoryWon: false }
  const c = component({ props, readFails: true, storageFails: true })
  await c.start()
  const [first, second] = pairs(games.createMemoryRound(1))[0]
  await c.flip(first)
  await c.click(gameControl(c, 'reset'))
  const confirm = gameControl(c, 'confirm')
  const match = c.cards()[second].props.onClick
  const reads = [...c.reads]
  await c.click(wallSummary(c))
  const rules = ['不限次数', '连对次数不影响徽章', '每关最多提交 20 次', '跨日期比较', '每移动一个相邻数字算一步', '撞墙不计步', '每关最多 40 步']
  for (const [index, [id, name, badge, goal]] of wallGames.entries()) {
    const details = achievement(c, id), summary = achievementSummary(c, id)
    assert.equal(details.type, 'details')
    assert.equal(details.parent, wallRow(c, id))
    assert.equal(details.props.name, `${wallSummary(c).props.id.slice(0, -'-wall'.length)}-achievement`)
    assert.equal(details.props.open, undefined)
    assert.ok(!details.open)
    for (const label of [name, badge, goal]) assert.ok(nodeText(summary).includes(label))
    assert.ok(!nodeText(summary).includes(rules[index]))
    await c.click(summary)
    assert.deepEqual(wallGames.filter(([game]) => achievement(c, game).open).map(([game]) => game), [id])
    assert.ok(nodeText(details).includes(rules[index]))
    assert.equal(c.cards()[first].props['aria-pressed'], true)
    assert.equal(gameControl(c, 'confirm'), confirm)
    assert.equal(c.find(node => node.props['data-game-select'] === 'memory').props['aria-pressed'], true)
  }
  await c.click(achievementSummary(c, 'yarn-sort'))
  assert.ok(wallGames.every(([game]) => !achievement(c, game).open))
  match({}); await vue.nextTick()
  assert.match(c.text(), /已配对 1 \/ 4，尝试 1 次/)
  assert.deepEqual(c.events, [])
  assert.deepEqual(c.writes, [])
  assert.deepEqual(c.reads, reads)
  c.unmount()
})

test('expanded memory conditions track only the independent owner badge and record; close retires disclosures', async () => {
  const props = { record: records.recordGameWin(records.createGameRecord(), 'memory', 6), memoryWon: false }
  const c = component({ props })
  await vue.nextTick()
  await c.click(wallSummary(c))
  const stale = achievementSummary(c, 'memory')
  await c.click(stale)
  assert.match(rowText(c, 'memory'), /本页（保存未确认） 6 次尝试.*访客徽章尚未记录四对胜局/)
  props.record = records.clearGameRecord(props.record)
  props.memoryWon = true
  c.render(); await vue.nextTick()
  assert.equal(achievement(c, 'memory').open, true)
  assert.match(rowText(c, 'memory'), /暂无纪录.*已获得.*一局找齐四对卡片.*访客徽章已记录四对胜局/)
  assert.deepEqual(c.events, [])
  c.document.hidden = true; c.listeners.get('visibilitychange')(); c.document.hidden = false
  await vue.nextTick()
  assert.notEqual(achievementSummary(c, 'memory'), stale)
  assert.ok(!wall(c).open && !achievement(c, 'memory').open)
  await c.click(stale)
  assert.ok(!achievement(c, 'memory').open)
  assert.deepEqual(c.events, [['close']])
  assert.deepEqual(c.writes, [])
  c.unmount()
})

test('temporary badge follows a failed write only for this dialog, survives a game switch and retires on hide', async () => {
  const settings = { storageFails: true, localValues: new Map() }
  const c = component(settings)
  await c.selectGame('memory-challenge'); await c.start()
  await winChallenge(c, 1)
  assert.match(wallSummary(c).text, /有纪录 1 \/ 7 · 已获徽章 1 \/ 7（含本弹窗成绩）/)
  await c.click(wallSummary(c)); await c.click(achievementSummary(c, 'memory-challenge'))
  assert.match(rowText(c, 'memory-challenge'), /本弹窗 6 次尝试.*已获得.*依据本弹窗最佳成绩/)
  assert.match(rowText(c, 'memory'), /暂无纪录.*尚未获得/)
  const stale = c.challengeCards()[0].props.onClick
  await c.selectGame('daily-lights')
  assert.match(rowText(c, 'memory-challenge'), /本弹窗 6 次尝试.*已获得/)
  c.document.hidden = true; c.listeners.get('visibilitychange')(); c.document.hidden = false
  stale({}); await vue.nextTick()
  assert.match(rowText(c, 'memory-challenge'), /暂无纪录.*尚未获得/)
  assert.doesNotMatch(wallSummary(c).text, /含本弹窗/)
  assert.deepEqual(c.writes, [[games.puzzleBestKey('memory-challenge'), '6']])
  assert.deepEqual(c.events, [['completed', 'memory-challenge', 6], ['close']])
  c.unmount()
  const reopened = component(settings)
  assert.match(wallSummary(reopened).text, /有纪录 0 \/ 7 · 已获徽章 0 \/ 7/)
  assert.deepEqual(reopened.writes, [])
  reopened.unmount()
})

test('a later confirmed save updates the same badge scope even when the temporary score itself is unchanged', async () => {
  const key = games.puzzleBestKey('memory-challenge')
  const settings = { storageFails: true, localValues: new Map([[key, '9']]) }
  const c = component(settings)
  assert.match(rowText(c, 'memory-challenge'), /本机 9 次尝试.*已获得/)
  await c.selectGame('memory-challenge'); await c.start(); await winChallenge(c, 1)
  assert.match(rowText(c, 'memory-challenge'), /本弹窗 6 次尝试.*已获得/)
  assert.equal(settings.localValues.get(key), '9')
  await c.click(wallSummary(c)); await c.click(filterButton(c, '本机保存'))
  assert.match(wallStats(c), /有纪录 1（本机保存 0，临时保留 1）/)
  assert.match(wallStats(c, 'filtered'), /当前筛选 0 款/)
  settings.storageFails = false
  await c.start(); await winChallenge(c, 2)
  assert.equal(settings.localValues.get(key), '6')
  assert.match(wallStats(c), /有纪录 1（本机保存 1，临时保留 0）/)
  assert.equal(wallStats(c, 'filtered'), '当前筛选 1 款 · 已获徽章 1，待获 0 · 有纪录 1（本机保存 1，临时保留 0），无纪录 0')
  assert.match(rowText(c, 'memory-challenge'), /本机 6 次尝试.*已获得/)
  assert.doesNotMatch(wallSummary(c).text, /含本弹窗/)
  assert.match(wallSummary(c).text, /有纪录 1 \/ 7 · 已获徽章 1 \/ 7/)
  assert.deepEqual(c.writes, [[key, '6'], [key, '6']])
  assert.deepEqual(c.events, [['completed', 'memory-challenge', 6], ['completed', 'memory-challenge', 6]])
  c.unmount()
})

test('score library ignores malformed values, preserves another tab improvement and labels failed storage locally', async () => {
  const corrupt = new Map([[games.puzzleBestKey('sequence'), '03'], [games.puzzleBestKey('maze'), '9999']])
  const invalid = component({ localValues: corrupt })
  assert.equal(invalid.best('sequence'), '暂无纪录')
  assert.equal(invalid.best('maze'), '暂无纪录')
  invalid.unmount()

  const shared = new Map([[games.puzzleBestKey('memory-challenge'), '8']])
  const betterFromAnotherTab = component({ localValues: shared })
  await betterFromAnotherTab.selectGame('memory-challenge'); await betterFromAnotherTab.start()
  shared.set(games.puzzleBestKey('memory-challenge'), '6') // Another tab wins after this panel read 8.
  await winChallenge(betterFromAnotherTab, 1)
  assert.equal(betterFromAnotherTab.best('memory-challenge'), '最佳 6 次尝试')
  assert.deepEqual(betterFromAnotherTab.writes, [], 'a concurrent better score is not overwritten')
  betterFromAnotherTab.unmount()

  const failed = component({ storageFails: true })
  await failed.selectGame('memory-challenge'); await failed.start()
  await winChallenge(failed, 1)
  assert.deepEqual(failed.events, [['completed', 'memory-challenge', 6]])
  assert.deepEqual(failed.writes, [[games.puzzleBestKey('memory-challenge'), '6']])
  assert.equal(failed.best('memory-challenge'), '本弹窗 6 次尝试', 'component keeps the newly earned score only for this panel when persistence fails')
  assert.equal(failed.find(node => node.props['data-game-best'] === 'memory-challenge').props['data-game-best'], 'memory-challenge')
  assert.match(failed.text(), /本弹窗 6 次尝试/)
  assert.match(failed.text(), /保存失败/)
  failed.unmount()
})

async function winChallenge(c, seed) {
  let round = games.createMemoryChallengeRound(seed)
  for (const pair of pairs(round)) for (const index of pair) {
    const card = c.challengeCards()[index]
    await c.click(card)
    round = games.flipMemoryChallengeCard(round, index)
  }
}

test('score writes require the parent-confirmed current scene/session, not just a visible board', async () => {
  const c = component({ currentGame: false })
  await c.selectGame('memory-challenge')
  await c.start()
  await winChallenge(c, 1)
  assert.deepEqual(c.writes, [])
  assert.equal(c.best('memory-challenge'), '暂无纪录')
  assert.match(rowText(c, 'memory-challenge'), /暂无纪录.*尚未获得/)
  assert.match(wallSummary(c).text, /有纪录 0 \/ 7 · 已获徽章 0 \/ 7/)
  c.setCurrentGame(true)
  await c.start()
  await winChallenge(c, 2)
  assert.deepEqual(c.writes, [[games.puzzleBestKey('memory-challenge'), '6']])
  assert.match(rowText(c, 'memory-challenge'), /本机 6 次尝试.*已获得/)
  assert.deepEqual(c.events, [['completed', 'memory-challenge', 6]], 'current parent session alone receives canonical completion')
  c.setCurrentGame(false)
  await c.selectGame('memory'); await c.start(); await win(c, 3)
  assert.deepEqual(c.events, [['completed', 'memory-challenge', 6]], 'four-pair canonical completion also rejects an invalid parent session')
  c.unmount()
})

test('Vue six-pair mode completes within capped attempts, awards round-only streak decor and rejects stale callbacks', async () => {
  const c = component()
  await c.selectGame('memory-challenge')
  assert.equal(c.cards().length, 0)
  await c.start()
  assert.equal(c.challengeCards().length, 12)
  const initial = games.createMemoryChallengeRound(1)
  const groups = pairs(initial)
  for (const pair of groups.slice(0, 2)) for (const index of pair) await c.click(c.challengeCards()[index])
  assert.equal(c.find(node => node.props['data-challenge-reward'] !== undefined).props['data-challenge-reward'], 2)
  assert.deepEqual(c.events, [], 'matching a partial board does not emit completion')
  for (const pair of groups.slice(2)) for (const index of pair) await c.click(c.challengeCards()[index])
  assert.match(c.text(), /六对全部找到/)
  assert.deepEqual(c.writes, [[games.puzzleBestKey('memory-challenge'), '6']])
  assert.deepEqual(c.events, [['completed', 'memory-challenge', 6]])
  const stale = c.challengeCards()[0].props.onClick
  await c.start()
  stale({}); await vue.nextTick()
  assert.match(c.text(), /已配对 0 \/ 6/)
  assert.equal(c.challengeCards().length, 12)
  assert.equal(c.challengeCards()[0].props['aria-pressed'], false)
  assert.deepEqual(c.events, [['completed', 'memory-challenge', 6]])
  await c.selectGame('memory')
  assert.equal(c.challengeCards().length, 0)
  await c.start(); await win(c, 3)
  assert.deepEqual(c.events, [['completed', 'memory-challenge', 6], ['completed', 'memory', 4]])
  c.unmount()
})

test('sequence routine is immutable, explicitly submitted, and bounded to twenty attempts', () => {
  let round = games.createSequenceRound()
  assert.deepEqual(round, { level: 0, order: [], attempts: 0, phase: 'playing' })
  const first = games.chooseSequenceStep(round, 'wake')
  assert.deepEqual(round.order, [])
  assert.deepEqual(first.order, ['wake'])
  assert.equal(games.chooseSequenceStep(first, 'wake'), first)
  let wrong = games.chooseSequenceStep(first, 'wash')
  wrong = games.chooseSequenceStep(wrong, 'stretch')
  wrong = games.chooseSequenceStep(wrong, 'rest')
  const failed = games.checkSequenceOrder(wrong)
  assert.equal(failed.phase, 'incorrect')
  assert.equal(failed.attempts, 1)
  assert.deepEqual(failed.order, ['wake', 'wash', 'stretch', 'rest'])
  assert.equal(games.checkSequenceOrder(failed), failed)
  let retry = games.retrySequenceRound(failed)
  assert.deepEqual(retry.order, [])
  assert.equal(retry.attempts, 1)
  for (const step of ['wake', 'stretch', 'wash', 'rest']) retry = games.chooseSequenceStep(retry, step)
  const victory = games.checkSequenceOrder(retry)
  assert.equal(victory.phase, 'won')
  assert.equal(victory.attempts, 2)
  assert.equal(games.checkSequenceOrder(victory), victory)
  let exhausted = games.createSequenceRound()
  for (let attempt = 0; attempt < games.SEQUENCE_MAX_ATTEMPTS; attempt++) {
    for (const step of ['wake', 'wash', 'stretch', 'rest']) exhausted = games.chooseSequenceStep(exhausted, step)
    exhausted = games.checkSequenceOrder(exhausted)
    if (attempt + 1 < games.SEQUENCE_MAX_ATTEMPTS) exhausted = games.retrySequenceRound(exhausted)
  }
  assert.equal(exhausted.phase, 'exhausted')
  assert.equal(exhausted.attempts, games.SEQUENCE_MAX_ATTEMPTS)
  assert.equal(games.chooseSequenceStep(exhausted, 'wake'), exhausted)
  assert.ok(Object.isFrozen(victory) && Object.isFrozen(victory.order))
})

test('actual Vue mount keeps sequence separate, emits one bounded completion and rejects stale controls', async () => {
  const c = component()
  await c.selectGame('sequence')
  assert.equal(c.cards().length, 0)
  assert.match(c.text(), /开始排序/)
  await c.start()
  assert.equal(c.sequenceSteps().length, 4)
  assert.notDeepEqual(c.sequenceSteps().map(value => value.props['data-sequence-step']), games.SEQUENCE_STEPS.map(step => step.id), 'button order must not reveal the solution')
  assert.equal(c.events.length, 0)
  const step = id => c.sequenceSteps().find(value => value.props['data-sequence-step'] === id)
  const oldStep = step('wake').props.onClick
  await c.click(step('wake'))
  assert.match(c.text(), /已排好 1 \/ 4/)
  await c.click(step('stretch')); await c.click(step('wash')); await c.click(step('rest'))
  const staleSubmit = c.find(value => value.props['data-sequence-submit'] !== undefined).props.onClick
  await c.click(c.find(value => value.props['data-sequence-submit'] !== undefined))
  assert.deepEqual(c.events, [['completed', 'sequence', 1]])
  await c.start()
  oldStep({})
  staleSubmit({})
  await vue.nextTick()
  assert.match(c.text(), /已排好 0 \/ 4/)
  assert.deepEqual(c.events, [['completed', 'sequence', 1]])
  for (const id of ['wake', 'stretch', 'wash', 'rest']) await c.click(step(id))
  await c.click(c.find(value => value.props['data-sequence-submit'] !== undefined))
  assert.deepEqual(c.events, [['completed', 'sequence', 1], ['completed', 'sequence', 1]])
  assert.equal(c.events.some(event => event[1] === 'memory'), false)
  c.unmount()
})

function control(c, name) { return c.find(value => value.props[`data-sequence-${name}`] !== undefined) }
function keepsake(c) { return c.find(value => value.props['data-sequence-keepsake'] !== undefined) }
function nodeText(node) { return [node.text, ...node.children.map(nodeText)].join(' ') }
async function order(c, steps) {
  for (const id of steps) await c.click(c.sequenceSteps().find(value => value.props['data-sequence-step'] === id))
}
async function solve(c, level = 0) {
  await order(c, games.SEQUENCE_LEVELS[level].target)
  await c.click(control(c, 'submit'))
}

function permutations(items) {
  return items.length ? items.flatMap((item, index) => permutations(items.filter((_, i) => i !== index)).map(rest => [item, ...rest])) : [[]]
}

test('each authored level accepts exactly one distinct four-step permutation and explicit next never skips or wraps', () => {
  const targets = new Set()
  assert.equal(games.SEQUENCE_LEVELS.length, 3)
  assert.ok(Object.isFrozen(games.SEQUENCE_LEVELS))
  for (const [level, challenge] of games.SEQUENCE_LEVELS.entries()) {
    assert.ok(challenge.name && challenge.hint)
    assert.ok(Object.isFrozen(challenge) && Object.isFrozen(challenge.target))
    targets.add(challenge.target.join(','))
    for (const steps of permutations(games.SEQUENCE_STEPS.map(step => step.id))) {
      let round = games.createSequenceRound(level)
      assert.equal(games.nextSequenceLevel(round), round)
      assert.equal(games.checkSequenceOrder(round), round)
      for (const step of steps) round = games.chooseSequenceStep(round, step)
      assert.equal(round.phase, 'playing', 'filling the row cannot auto-submit')
      const checked = games.checkSequenceOrder(round)
      assert.equal(checked.phase, steps.join(',') === challenge.target.join(',') ? 'won' : 'incorrect')
      assert.equal(checked.attempts, 1)
      assert.equal(checked.level, level)
      if (checked.phase === 'won' && level < 2) {
        const next = games.nextSequenceLevel(checked)
        assert.equal(next.level, level + 1)
        assert.equal(next.phase, 'playing')
        assert.deepEqual(next.order, [])
        assert.equal(next.attempts, 0)
        assert.equal(games.nextSequenceLevel(next), next)
      } else assert.equal(games.nextSequenceLevel(checked), checked)
    }
  }
  assert.equal(targets.size, 3)
  assert.deepEqual(games.SEQUENCE_LEVELS[0].target, games.SEQUENCE_STEPS.map(step => step.id))
  for (const level of [-1, 3, .5, NaN, Infinity, '0', null]) assert.throws(() => games.createSequenceRound(level), RangeError)
})

test('keepsakes are distinct frozen paper rewards derived only from a correctly submitted level', () => {
  assert.equal(games.sequenceKeepsake(null), null)
  assert.equal(games.SEQUENCE_KEEPSAKES.length, 3)
  assert.ok(Object.isFrozen(games.SEQUENCE_KEEPSAKES))
  for (const field of ['id', 'name', 'path', 'note']) {
    assert.equal(new Set(games.SEQUENCE_KEEPSAKES.map(item => item[field])).size, 3)
  }
  for (const [level, challenge] of games.SEQUENCE_LEVELS.entries()) {
    const empty = games.createSequenceRound(level)
    assert.equal(games.sequenceKeepsake(empty), null)
    for (const steps of permutations(games.SEQUENCE_STEPS.map(step => step.id))) {
      let round = empty
      for (const step of steps) {
        round = games.chooseSequenceStep(round, step)
        assert.equal(games.sequenceKeepsake(round), null, 'even the full correct order is not a reward')
      }
      const checked = games.checkSequenceOrder(round)
      const reward = games.sequenceKeepsake(checked)
      if (steps.join(',') === challenge.target.join(',')) {
        assert.equal(reward, games.SEQUENCE_KEEPSAKES[level])
        assert.ok(Object.isFrozen(reward))
        assert.throws(() => { reward.name = 'changed' }, TypeError)
        assert.equal(games.sequenceKeepsake(games.checkSequenceOrder(checked)), reward)
        if (level < 2) assert.equal(games.sequenceKeepsake(games.nextSequenceLevel(checked)), null)
      } else {
        assert.equal(reward, null)
        assert.equal(games.sequenceKeepsake(games.retrySequenceRound(checked)), null)
      }
      assert.equal(games.sequenceKeepsake(round), null, 'old snapshots stay unawarded')
    }
    let lastAttempt = { ...empty, attempts: games.SEQUENCE_MAX_ATTEMPTS - 1 }
    for (const step of [...challenge.target].reverse()) lastAttempt = games.chooseSequenceStep(lastAttempt, step)
    lastAttempt = games.checkSequenceOrder(lastAttempt)
    assert.equal(lastAttempt.phase, 'exhausted')
    assert.equal(games.sequenceKeepsake(lastAttempt), null)
    assert.equal(games.sequenceKeepsake(games.createSequenceRound(level)), null)
  }
})

test('actual Vue earns a different paper keepsake per submit and only explicitly unfolds its local scene', async () => {
  const c = component()
  await c.selectGame('sequence'); await c.start()
  for (let level = 0; level < 3; level++) {
    assert.equal(keepsake(c), undefined)
    assert.equal(control(c, 'keepsake-toggle'), undefined)
    await order(c, games.SEQUENCE_LEVELS[level].target)
    assert.equal(keepsake(c), undefined, 'full answer cannot award without submit')
    const submit = control(c, 'submit').props.onClick
    await c.click(control(c, 'submit'))
    const reward = keepsake(c)
    const authored = games.SEQUENCE_KEEPSAKES[level]
    assert.equal(reward.props['data-sequence-keepsake'], authored.id)
    assert.match(nodeText(reward), new RegExp(authored.name))
    assert.match(nodeText(reward), /仅本轮展示，不是物品解锁或成就进度/)
    const title = c.find(node => node.props.id === reward.props['aria-labelledby'])
    assert.equal(title.text, authored.name)
    const boundary = c.find(node => node.props.id === reward.props['aria-describedby'])
    assert.ok(reward.children.some(child => child.children.includes(boundary)))
    const art = reward.children.find(node => node.type === 'svg')
    assert.equal(art.props['aria-hidden'], 'true')
    assert.equal(art.children[0].props.d, authored.path)
    const toggle = control(c, 'keepsake-toggle')
    const note = control(c, 'keepsake-note')
    assert.equal(toggle.props['aria-expanded'], false)
    assert.equal(toggle.props['aria-controls'], note.props.id)
    assert.equal(note.props.hidden, true)
    assert.equal(note.text, authored.note)
    await c.click(toggle)
    assert.equal(control(c, 'keepsake-toggle').props['aria-expanded'], true)
    assert.equal(control(c, 'keepsake-note').props.hidden, false)
    submit({}); submit({})
    await vue.nextTick()
    assert.equal(control(c, 'keepsake-note').props.hidden, false, 'duplicate submit never re-awards or folds the note')
    await c.click(control(c, 'keepsake-toggle'))
    assert.equal(control(c, 'keepsake-note').props.hidden, true)
    assert.equal(c.events.length, level + 1, 'viewing paper never emits a completion')
    assert.deepEqual(c.events.at(-1), ['completed', 'sequence', 1])
    if (level < 2) {
      const staleToggle = control(c, 'keepsake-toggle').props.onClick
      await c.click(control(c, 'next'))
      staleToggle({}); submit({})
      await vue.nextTick()
      assert.equal(keepsake(c), undefined)
    }
  }
  assert.equal(control(c, 'next'), undefined)
  assert.match(c.text(), /本次三关已完成/)
  assert.equal(c.events.length, 3)
  c.unmount()
})

test('actual Vue wrong answers and retry earn nothing, then a later correct submit earns exactly once', async () => {
  const c = component()
  await c.selectGame('sequence'); await c.start()
  await order(c, games.SEQUENCE_LEVELS[1].target)
  await c.click(control(c, 'submit'))
  assert.equal(keepsake(c), undefined)
  assert.deepEqual(c.events, [])
  const staleSubmit = control(c, 'submit').props.onClick
  await c.click(control(c, 'retry'))
  await order(c, games.SEQUENCE_LEVELS[0].target)
  staleSubmit({})
  await vue.nextTick()
  assert.equal(keepsake(c), undefined)
  await c.click(control(c, 'submit'))
  assert.equal(keepsake(c).props['data-sequence-keepsake'], 'morning')
  assert.deepEqual(c.events, [['completed', 'sequence', 2]])
  c.unmount()
})

test('actual Vue earned paper and unfolded note clear on every invalidation; old controls cannot reopen later rewards', async t => {
  for (const mode of ['restart', 'next', 'hide', 'unavailable', 'close', 'unmount', 'game']) {
    await t.test(mode, async () => {
      const c = component()
      await c.selectGame('sequence'); await c.start(); await solve(c)
      const staleToggle = control(c, 'keepsake-toggle').props.onClick
      const staleSubmit = control(c, 'submit').props.onClick
      await c.click(control(c, 'keepsake-toggle'))
      assert.equal(control(c, 'keepsake-note').props.hidden, false)
      if (mode === 'restart') await c.start()
      if (mode === 'next') await c.click(control(c, 'next'))
      if (mode === 'hide') { c.document.hidden = true; c.listeners.get('visibilitychange')(); c.document.hidden = false }
      if (mode === 'unavailable') { c.render(false); c.render(true) }
      if (mode === 'close') c.dialog().close()
      if (mode === 'unmount') c.unmount()
      if (mode === 'game') await c.selectGame('memory')
      staleToggle({}); staleSubmit({})
      await vue.nextTick()
      assert.equal(keepsake(c), undefined)
      assert.equal(control(c, 'keepsake-note'), undefined)
      assert.equal(c.events.filter(event => event[0] === 'completed').length, 1)
      if (['restart', 'next', 'game'].includes(mode)) {
        if (mode === 'game') { await c.selectGame('sequence'); await c.start() }
        await solve(c, mode === 'next' ? 1 : 0)
        staleToggle({}); staleSubmit({})
        await vue.nextTick()
        assert.equal(control(c, 'keepsake-note').props.hidden, true)
        assert.equal(c.events.filter(event => event[0] === 'completed').length, 2)
      }
      c.unmount()
    })
  }
})

test('actual Vue keepsake unfolding respects IME and hidden-document guards without extra completion', async () => {
  const c = component()
  await c.selectGame('sequence'); await c.start(); await solve(c)
  const toggle = control(c, 'keepsake-toggle').props.onClick
  c.dialog().props.onCompositionstart(key('compositionstart'))
  toggle({}); await vue.nextTick()
  assert.equal(control(c, 'keepsake-note').props.hidden, true)
  assert.equal(control(c, 'keepsake-toggle').props.disabled, true)
  c.dialog().props.onCompositionend(key('compositionend'))
  c.document.hidden = true
  toggle({}); await vue.nextTick()
  assert.equal(control(c, 'keepsake-note').props.hidden, true)
  c.listeners.get('visibilitychange')()
  toggle({}); await vue.nextTick()
  assert.equal(keepsake(c), undefined)
  assert.deepEqual(c.events, [['completed', 'sequence', 1], ['close']])
  c.unmount()
})

test('actual Vue plays all three levels with visible hints, explicit next and submit, and no final auto-replay', async () => {
  const c = component()
  await c.selectGame('sequence')
  assert.equal(control(c, 'next'), undefined)
  await c.start()
  for (let level = 0; level < 3; level++) {
    const hint = c.find(value => value.props['data-sequence-level'] !== undefined)
    assert.equal(hint.props.id, c.find(value => value.props.class === 'sequence-board').props['aria-describedby'].split(' ')[1])
    assert.match(c.text(), new RegExp(`第 ${level + 1} / 3 关`))
    assert.ok(c.text().includes(games.SEQUENCE_LEVELS[level].hint))
    assert.match(c.text(), /已排好 0 \/ 4/)
    assert.equal(control(c, 'next'), undefined)
    await order(c, games.SEQUENCE_LEVELS[level].target)
    assert.equal(c.events.length, level, 'four choices alone never complete a level')
    await c.click(control(c, 'submit'))
    assert.deepEqual(c.writes, level < 2 ? [] : [[games.puzzleBestKey('sequence'), '3']])
    assert.deepEqual(c.events, Array.from({ length: level + 1 }, () => ['completed', 'sequence', 1]))
    assert.match(c.text(), /顺序正确/)
    assert.match(c.text(), /已排好 4 \/ 4/)
    await vue.nextTick()
    assert.match(c.text(), new RegExp(`第 ${level + 1} / 3 关`), 'win must wait at the current level')
    await c.click(control(c, 'submit'))
    assert.equal(c.events.length, level + 1)
    if (level < 2) {
      const staleNext = control(c, 'next').props.onClick
      const staleStart = c.find(value => value.props['data-game-start'] !== undefined).props.onClick
      const staleStep = c.sequenceSteps()[0].props.onClick
      const staleSubmit = control(c, 'submit').props.onClick
      await c.click(control(c, 'next'))
      for (const callback of [staleNext, staleStart, staleStep, staleSubmit]) callback({})
      await vue.nextTick()
      assert.match(c.text(), /已排好 0 \/ 4/, 'every detached callback must be rejected after next level')
    }
  }
  assert.match(c.text(), /本次三关已完成/)
  assert.equal(control(c, 'next'), undefined)
  await c.start()
  assert.match(c.text(), /第 3 \/ 3 关/)
  assert.match(c.text(), /已排好 0 \/ 4/)
  assert.equal(c.events.length, 3)
  assert.equal(c.best('sequence'), '最佳 3 次尝试', 'all three levels contribute only after the explicit full series')
  assert.deepEqual(c.writes, [[games.puzzleBestKey('sequence'), '3']])

  await solve(c, 2)
  assert.deepEqual(c.writes, [[games.puzzleBestKey('sequence'), '3']], 'replaying only the last level cannot change the full-series record')

  await c.selectGame('memory')
  assert.equal(c.sequenceSteps().length, 0)
  await c.start()
  assert.equal(c.cards().length, 8)
  await win(c)
  assert.deepEqual(c.events.at(-1), ['completed', 'memory', 4])
  await c.selectGame('sequence')
  assert.equal(c.sequenceSteps().length, 0)
  await c.start()
  assert.match(c.text(), /第 1 \/ 3 关/)
  c.unmount()
})

test('sequence restart invalidates the series score without blocking manual advancement or saving a partial result', async () => {
  for (const restartLevel of [1, 2]) {
    const c = component()
    await c.selectGame('sequence'); await c.start()
    for (let level = 0; level < games.SEQUENCE_LEVELS.length; level++) {
      if (level === restartLevel) await c.start()
      assert.match(c.text(), new RegExp(`第 ${level + 1} / 3 关`))
      await solve(c, level)
      if (level < 2) await c.click(control(c, 'next'))
    }
    assert.match(c.text(), /本次三关已完成/)
    assert.equal(c.best('sequence'), '暂无纪录')
    assert.match(rowText(c, 'sequence'), /暂无纪录.*尚未获得/)
    assert.deepEqual(c.writes, [], 'every earlier contribution was retired at restart')
    assert.deepEqual(c.events, Array.from({ length: 3 }, () => ['completed', 'sequence', 1]))
    await c.selectGame('memory'); await c.selectGame('sequence'); await c.start()
    for (let level = 0; level < games.SEQUENCE_LEVELS.length; level++) {
      await solve(c, level)
      if (level < 2) await c.click(control(c, 'next'))
    }
    assert.equal(c.best('sequence'), '最佳 3 次尝试')
    assert.match(rowText(c, 'sequence'), /本机 3 次尝试.*已获得/)
    assert.deepEqual(c.writes, [[games.puzzleBestKey('sequence'), '3']])
    c.unmount()
  }
})

test('actual Vue later-level retry and exhaustion preserve level, attempts and manual controls', async () => {
  const c = component()
  await c.selectGame('sequence'); await c.start(); await solve(c)
  await c.click(control(c, 'next'))
  await c.click(c.sequenceSteps()[0])
  await c.click(control(c, 'undo'))
  assert.match(c.text(), /已排好 0 \/ 4/)
  let staleStep, staleSubmit
  for (let attempt = 1; attempt <= games.SEQUENCE_MAX_ATTEMPTS; attempt++) {
    await order(c, games.SEQUENCE_LEVELS[0].target)
    if (attempt === 1) {
      staleStep = c.sequenceSteps()[0].props.onClick
      staleSubmit = control(c, 'submit').props.onClick
    }
    await c.click(control(c, 'submit'))
    assert.match(c.text(), /第 2 \/ 3 关/)
    assert.match(c.text(), new RegExp(`尝试 ${attempt} 次`))
    assert.equal(control(c, 'next'), undefined)
    assert.equal(keepsake(c), undefined, 'wrong answers and exhaustion cannot earn paper')
    assert.deepEqual(c.events, [['completed', 'sequence', 1]])
    if (attempt < games.SEQUENCE_MAX_ATTEMPTS) {
      const staleRetry = control(c, 'retry').props.onClick
      await c.click(control(c, 'retry'))
      await c.click(c.sequenceSteps()[0])
      staleStep({}); staleSubmit({}); staleRetry({})
      await vue.nextTick()
      assert.match(c.text(), /已排好 1 \/ 4/)
      await c.click(control(c, 'undo'))
    }
  }
  assert.match(c.text(), /本轮已达到最多/)
  assert.equal(control(c, 'retry'), undefined)
  await c.click(control(c, 'submit'))
  assert.equal(c.events.length, 1)
  await c.start()
  assert.match(c.text(), /第 2 \/ 3 关/)
  assert.match(c.text(), /尝试 0 次/)
  await solve(c, 1)
  assert.deepEqual(c.events, [['completed', 'sequence', 1], ['completed', 'sequence', 1]])
  c.unmount()
})

test('actual Vue next-level action respects IME and current visibility before any close notification', async () => {
  const c = component()
  await c.selectGame('sequence'); await c.start(); await solve(c)
  const next = control(c, 'next').props.onClick
  c.dialog().props.onCompositionstart(key('compositionstart'))
  next({})
  await vue.nextTick()
  assert.match(c.text(), /第 1 \/ 3 关/)
  assert.equal(control(c, 'next').props.disabled, true)
  c.dialog().props.onCompositionend(key('compositionend'))
  c.document.hidden = true
  next({})
  await vue.nextTick()
  assert.match(c.text(), /第 1 \/ 3 关/)
  assert.deepEqual(c.events, [['completed', 'sequence', 1]])
  c.listeners.get('visibilitychange')()
  c.unmount()
})

test('actual Vue progression clears on hide, unavailable, close, unmount and game change; detached next cannot restore it', async t => {
  for (const mode of ['hide', 'unavailable', 'close', 'unmount', 'game']) {
    await t.test(mode, async () => {
      const c = component()
      await c.selectGame('sequence'); await c.start(); await solve(c)
      await c.click(control(c, 'next')); await solve(c, 1)
      const next = control(c, 'next').props.onClick
      const start = c.find(value => value.props['data-game-start'] !== undefined).props.onClick
      const submit = control(c, 'submit').props.onClick
      if (mode === 'hide') { c.document.hidden = true; c.listeners.get('visibilitychange')(); c.document.hidden = false }
      if (mode === 'unavailable') { c.render(false); c.render(true) }
      if (mode === 'close') c.dialog().close()
      if (mode === 'unmount') c.unmount()
      if (mode === 'game') await c.selectGame('memory')
      next({}); start({}); submit({})
      await vue.nextTick()
      assert.equal(c.sequenceSteps().length, 0)
      assert.equal(c.cards().length, 0)
      assert.equal(c.events.filter(event => event[0] === 'completed').length, 2)
      if (mode === 'game') {
        await c.selectGame('sequence'); await c.start()
        assert.match(c.text(), /第 1 \/ 3 关/)
      }
      c.unmount()
      const fresh = component()
      await fresh.selectGame('sequence')
      assert.equal(fresh.sequenceSteps().length, 0)
      await fresh.start()
      assert.match(fresh.text(), /第 1 \/ 3 关/)
      assert.deepEqual(fresh.events, [])
      fresh.unmount()
    })
  }
})

test('actual Vue sequence close and hidden lifecycle clear the round without completion', async () => {
  const c = component()
  await c.selectGame('sequence'); await c.start(); await c.click(c.sequenceSteps()[0])
  const staleStep = c.sequenceSteps()[1].props.onClick
  c.document.hidden = true
  c.listeners.get('visibilitychange')()
  staleStep({})
  await vue.nextTick()
  assert.equal(c.sequenceSteps().length, 0)
  assert.deepEqual(c.events, [['close']])
  c.unmount()
})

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

test('correct pairs alone grow immutable round-local streaks; mismatch resets current but retains peak', () => {
  let round = games.createMemoryRound(19)
  const groups = pairs(round)
  assert.equal(round.streak, 0)
  assert.equal(round.bestStreak, 0)
  for (const [index, pair] of groups.slice(0, 2).entries()) {
    const before = round
    round = games.flipMemoryCard(round, pair[0])
    assert.equal(round.streak, index)
    assert.equal(games.flipMemoryCard(round, pair[0]), round)
    round = games.flipMemoryCard(round, pair[1])
    assert.equal(round.streak, index + 1)
    assert.equal(round.bestStreak, index + 1)
    assert.equal(before.streak, index)
  }
  round = games.flipMemoryCard(games.flipMemoryCard(round, groups[2][0]), groups[3][0])
  assert.equal(round.streak, 0)
  assert.equal(round.bestStreak, 2)
  round = games.concealMemoryMismatch(round)
  assert.equal(round.streak, 0)
  for (const pair of groups.slice(2)) for (const index of pair) round = games.flipMemoryCard(round, index)
  assert.equal(round.phase, 'won')
  assert.equal(round.bestStreak, 2)
  assert.equal(won().streak, 4)
  assert.equal(won().bestStreak, 4)
})

const gameControl = (c, name) => c.find(node => node.props[`data-game-record-${name}`] !== undefined)
test('round-local progressive paper rewards do not award a badge before a real win', async () => {
  const c = component()
  await c.start()
  const groups = pairs(games.createMemoryRound(1))
  const reward = () => c.find(node => node.props['data-memory-reward'] !== undefined)
  for (let index = 0; index < 4; index++) {
    for (const card of groups[index]) await c.flip(card)
    if (!index) assert.equal(reward(), undefined)
    else {
      assert.equal(reward().props['data-memory-reward'], index + 1)
      const svg = reward().children.find(node => node.type === 'svg')
      assert.equal(svg.children.filter(node => node.type === 'path').length, index)
    }
    if (index < 3) assert.deepEqual(c.events, [])
  }
  assert.deepEqual(c.events, [['completed', 'memory', 4]])
  assert.match(c.text(), /尚未获得，完整赢一局才记录/, 'the child cannot replace authoritative parent badge state')
  await c.start()
  assert.equal(reward(), undefined)
  assert.match(c.text(), /连续配对 0 对/)
  c.unmount()
})

test('best and badge are independent read-only owner props, reset requires fresh explicit confirmation', async () => {
  const props = { record: records.recordGameWin(records.createGameRecord(), 'memory', 6), memoryWon: false, recordStorageAvailable: true }
  const c = component({ props })
  assert.match(c.text(), /6 次尝试/)
  assert.match(c.text(), /尚未获得/)
  assert.equal(c.find(node => node.props['data-game-record-fallback'] !== undefined), undefined)
  await c.click(gameControl(c, 'reset'))
  const stale = gameControl(c, 'confirm').props.onClick
  await c.click(gameControl(c, 'cancel'))
  await c.click(gameControl(c, 'reset'))
  stale({}); await vue.nextTick()
  assert.deepEqual(c.events, [])
  const confirm = gameControl(c, 'confirm').props.onClick
  await c.click(gameControl(c, 'confirm'))
  confirm({}); await vue.nextTick()
  assert.deepEqual(c.events, [['resetRecord']])
  assert.equal(props.record.memoryBestMoves, 6)
  props.record = records.createGameRecord(); props.memoryWon = true; props.recordStorageAvailable = false
  c.render(); await vue.nextTick()
  assert.match(c.text(), /暂无完整胜局/)
  assert.match(c.text(), /本机已获得/)
  assert.match(c.text(), /尚未确认可保存.*保存失败时刷新可能丢失/)
  assert.equal(gameControl(c, 'reset').props.disabled, true)
  c.unmount()
})

test('record reset confirmation expires across round, game, owner, close and visibility changes', async t => {
  for (const mode of ['restart', 'game', 'owner', 'close', 'hidden', 'unavailable', 'unmount']) await t.test(mode, async () => {
    const props = { record: records.recordGameWin(records.createGameRecord(), 'memory', 8) }
    const c = component({ props })
    await c.click(gameControl(c, 'reset'))
    const stale = gameControl(c, 'confirm').props.onClick
    if (mode === 'restart') await c.start()
    if (mode === 'game') { await c.selectGame('sequence'); await c.selectGame('memory') }
    if (mode === 'owner') { props.record = records.recordGameWin(props.record, 'memory', 6); c.render() }
    if (mode === 'close') c.dialog().close()
    if (mode === 'hidden') { c.document.hidden = true; c.listeners.get('visibilitychange')(); c.document.hidden = false }
    if (mode === 'unavailable') { c.render(false); c.render(true) }
    if (mode === 'unmount') c.unmount()
    await vue.nextTick()
    if (['restart', 'game', 'owner'].includes(mode)) await c.click(gameControl(c, 'reset'))
    stale({}); await vue.nextTick()
    assert.equal(c.events.some(event => event[0] === 'resetRecord'), false)
    c.unmount()
  })
})

test('record confirmation cannot emit during IME or hidden state', async () => {
  const c = component({ props: { record: records.recordGameWin(records.createGameRecord(), 'memory', 7) } })
  await c.click(gameControl(c, 'reset'))
  const confirm = gameControl(c, 'confirm').props.onClick
  c.dialog().props.onCompositionstart(key('compositionstart'))
  confirm({}); await vue.nextTick()
  assert.deepEqual(c.events, [])
  c.dialog().props.onCompositionend(key('compositionend'))
  c.document.hidden = true
  confirm({}); await vue.nextTick()
  assert.deepEqual(c.events, [])
  c.document.hidden = false
  confirm({}); await vue.nextTick()
  assert.deepEqual(c.events, [['resetRecord']])
  c.unmount()
})

test('achievement export previews canonical aggregate rows and confirms a bounded JSON download', async t => {
  const ownerRecord = records.recordGameWin(records.createGameRecord(), 'memory', 6)
  const c = component({ props: { record: ownerRecord, memoryWon: true }, localValues: new Map([[games.puzzleBestKey('maze'), '12']]) })
  t.after(() => c.unmount())
  await c.click(wallSummary(c))
  const preview = c.find(node => node.props['data-game-achievement-export-preview'] !== undefined)
  preview.props.onClick({ type: 'click', isTrusted: true })
  await vue.nextTick()
  const proposal = c.find(node => node.props['data-game-achievement-export-proposal'] !== undefined)
  assert.ok(proposal)
  assert.match(c.text(), /7 款游戏/)
  assert.match(nodeText(c.find(node => node.props['data-game-achievement-export-row'] === 'memory')), /记忆搭档/)
  const confirm = c.find(node => node.props['data-game-achievement-export-confirm'] !== undefined)
  const stale = confirm.props.onClick
  confirm.props.onClick({ type: 'click', isTrusted: true })
  await vue.nextTick()
  assert.equal(c.downloads.at(-1).download, 'maimai-achievements-v1.json')
  const payload = JSON.parse(c.downloads.at(-2).parts.join(''))
  assert.deepEqual(Object.keys(payload).sort(), ['kind', 'rows', 'summary', 'version'])
  assert.equal(payload.version, 1)
  assert.equal(payload.rows.length, 7)
  assert.equal(payload.summary.earned, 2)
  assert.equal(payload.rows.find(row => row.id === 'maze').best, 12)
  assert.deepEqual(Object.keys(payload.rows[0]).sort(), ['best', 'earned', 'id', 'scope'])
  assert.doesNotMatch(JSON.stringify(payload), /moves|date|identity|round|notes/i)
  stale({ type: 'click', isTrusted: true })
  assert.equal(c.downloads.filter(entry => entry.download === 'maimai-achievements-v1.json').length, 1)

  const secondPreview = c.find(node => node.props['data-game-achievement-export-preview'] !== undefined)
  secondPreview.props.onClick({ type: 'click', isTrusted: true })
  await vue.nextTick()
  const secondConfirm = c.find(node => node.props['data-game-achievement-export-confirm'] !== undefined)
  const oldConfirm = secondConfirm.props.onClick
  c.setCurrentGame(false)
  oldConfirm({ type: 'click', isTrusted: true })
  assert.equal(c.downloads.filter(entry => entry.download === 'maimai-achievements-v1.json').length, 1)
})

test('achievement export can preview and confirm only the current visible subset without leaking score or filter input', async t => {
  const c = component({ props: { record: records.recordGameWin(records.createGameRecord(), 'memory', 5), memoryWon: true, recordStorageAvailable: true },
    localValues: new Map([[games.puzzleBestKey('sequence'), '6'], [games.puzzleBestKey('maze'), '12']]) })
  t.after(() => c.unmount())
  await c.click(wallSummary(c))
  await c.click(c.find(node => node.props['data-game-wall-state'] === 'earned'))
  await c.click(c.find(node => node.props['data-game-wall-game'] === 'maze'))
  const preview = c.find(node => node.props['data-game-achievement-export-preview'] === 'visible')
  preview.props.onClick({ type: 'click', isTrusted: true }); await vue.nextTick()
  const proposal = c.find(node => node.props['data-game-achievement-export-proposal'] !== undefined)
  assert.equal(proposal.props['data-game-achievement-export-selection'], 'visible')
  assert.deepEqual(descendants(proposal).filter(node => node.props['data-game-achievement-export-row'] !== undefined).map(node => node.props['data-game-achievement-export-row']), ['maze'])
  const confirm = c.find(node => node.props['data-game-achievement-export-confirm'] !== undefined)
  const stale = confirm.props.onClick
  await c.click(c.find(node => node.props['data-game-wall-game'] === 'sequence'))
  assert.equal(c.find(node => node.props['data-game-achievement-export-proposal'] !== undefined), undefined)
  stale({ type: 'click', isTrusted: true }); await vue.nextTick()
  assert.equal(c.downloads.length, 0, 'a changed visible set invalidates the explicit-confirm callback')
  await c.click(c.find(node => node.props['data-game-wall-game'] === 'maze'))
  c.find(node => node.props['data-game-achievement-export-preview'] === 'visible').props.onClick({ type: 'click', isTrusted: true }); await vue.nextTick()
  c.find(node => node.props['data-game-achievement-export-confirm'] !== undefined).props.onClick({ type: 'click', isTrusted: true }); await vue.nextTick()
  const payload = JSON.parse(c.downloads.at(-2).parts.join(''))
  assert.equal(c.downloads.at(-1).download, 'maimai-achievements-v2-visible.json')
  assert.equal(payload.version, 2)
  assert.equal(payload.selection, 'visible')
  assert.deepEqual(payload.rows.map(row => row.id), ['maze'])
  assert.equal(payload.rows[0].best, 12)
  assert.match(payload.rows[0].rule, /同一个球只收集一次/)
  assert.equal(payload.summary.pending, 0)
  assert.doesNotMatch(JSON.stringify(payload), /memory-challenge|forged|moves|timestamp|identity|round|notes/i)
  assert.deepEqual(c.writes, [])
  assert.deepEqual(c.events, [])
})

test('visible achievement export retains honest empty results and independent four-pair badge and best states', async t => {
  const props = { memoryWon: true, record: records.createGameRecord(), recordStorageAvailable: true }
  const c = component({ props })
  t.after(() => c.unmount())
  const preview = () => c.find(node => node.props['data-game-achievement-export-preview'] === 'visible')
  const confirm = () => c.find(node => node.props['data-game-achievement-export-confirm'] !== undefined)
  await c.click(wallSummary(c))
  await c.click(c.find(node => node.props['data-game-wall-state'] === 'pending'))
  await c.click(wallGameButton(c, 'memory'))
  await c.click(preview())
  assert.match(nodeText(c.find(node => node.props['data-game-achievement-export-proposal'] !== undefined)), /0 款游戏/)
  await c.click(confirm())
  let payload = JSON.parse(c.downloads.at(-2).parts.join(''))
  assert.deepEqual(payload.rows, [])
  assert.deepEqual(payload.summary, { games: 0, earned: 0, pending: 0, recorded: 0 })
  await c.click(c.find(node => node.props['data-game-wall-state'] === 'earned'))
  await c.click(preview()); await c.click(confirm())
  payload = JSON.parse(c.downloads.at(-2).parts.join(''))
  assert.equal(payload.rows[0].id, 'memory')
  assert.equal(payload.rows[0].earned, true)
  assert.equal(payload.rows[0].best, null)
  assert.equal(payload.rows[0].scope, null)
  assert.deepEqual(payload.summary, { games: 1, earned: 1, pending: 0, recorded: 0 })
  const url = c.downloads.at(-1).href
  props.record = records.recordGameWin(props.record, 'memory', 7)
  props.memoryWon = false; props.recordStorageAvailable = false; c.render(); await vue.nextTick()
  assert.ok(c.revokedUrls.includes(url), 'a new canonical wall releases the exported snapshot URL')
  await c.click(c.find(node => node.props['data-game-wall-state'] === 'pending'))
  await c.click(preview()); await c.click(confirm())
  payload = JSON.parse(c.downloads.at(-2).parts.join(''))
  assert.equal(payload.rows[0].earned, false)
  assert.equal(payload.rows[0].best, 7)
  assert.equal(payload.rows[0].scope, '本页（保存未确认）')
  assert.deepEqual(payload.summary, { games: 1, earned: 0, pending: 1, recorded: 1 })
  assert.ok(JSON.stringify(payload).length < 5000)
})

test('achievement export confirmation is snapshot-bound, blocked during composition and releases URLs on close', async t => {
  const c = component({ localValues: new Map([[games.puzzleBestKey('sequence'), '3']]) })
  t.after(() => c.unmount())
  const preview = () => c.find(node => node.props['data-game-achievement-export-preview'] === 'visible')
  const confirm = () => c.find(node => node.props['data-game-achievement-export-confirm'] !== undefined)
  const proposal = () => c.find(node => node.props['data-game-achievement-export-proposal'] !== undefined)
  await c.click(preview())
  const stale = confirm().props.onClick
  await c.click(c.find(node => node.props['data-game-achievement-export-cancel'] !== undefined))
  await c.click(preview())
  stale(filterClick); await vue.nextTick()
  assert.equal(c.downloads.length, 0, 'a cancelled confirmation cannot download the replacement preview')
  const current = confirm().props.onClick
  for (const event of [null, {}, { type: 'click', isTrusted: false }, { type: 'input', isTrusted: true },
    { type: 'click', isTrusted: true, defaultPrevented: true }, { type: 'click', isTrusted: true, isComposing: true },
    { type: 'click', isTrusted: true, keyCode: 229 }]) current(event)
  c.setCurrentGame(false); current(filterClick); c.setCurrentGame(true)
  assert.equal(c.downloads.length, 0)
  c.dialog().props.onCompositionstart(key('Process')); await vue.nextTick()
  assert.equal(proposal(), undefined, 'IME start retires a previously prepared download')
  c.dialog().props.onCompositionend(key('Process')); await vue.nextTick()
  await c.click(preview())
  current(filterClick); await vue.nextTick()
  assert.equal(c.downloads.length, 0)
  await c.click(confirm())
  const url = c.downloads.at(-1).href
  assert.match(c.find(node => node.props['data-game-achievement-export-status'] !== undefined).text, /已发起/)
  c.dialog().close(); await vue.nextTick()
  assert.deepEqual(c.revokedUrls, [url])
  assert.equal(proposal(), undefined)
  assert.deepEqual(c.writes, [])
})

test('aggregate statistics export previews only count tables and becomes stale when its projection changes', async t => {
  const props = { record: records.createGameRecord(), memoryWon: false }
  const c = component({ props })
  t.after(() => c.unmount())
  await c.click(wallSummary(c))
  const preview = () => c.find(node => node.props['data-game-statistics-export-preview'] !== undefined)
  preview().props.onClick({ type: 'click', isTrusted: true })
  await vue.nextTick()
  assert.match(c.text(), /聚合统计 JSON 预览/)
  assert.ok(c.find(node => node.props['data-game-statistics-export-proposal'] !== undefined))
  const stale = c.find(node => node.props['data-game-statistics-export-confirm'] !== undefined).props.onClick
  props.memoryWon = true; c.render(); await vue.nextTick()
  assert.equal(c.find(node => node.props['data-game-statistics-export-proposal'] !== undefined), undefined, 'aggregate source changes discard the preview')
  stale({ type: 'click', isTrusted: true })
  assert.equal(c.downloads.length, 0)
  await c.click(filterButton(c, '已获得'))
  preview().props.onClick({ type: 'click', isTrusted: true })
  await vue.nextTick()
  const confirm = c.find(node => node.props['data-game-statistics-export-confirm'] !== undefined)
  confirm.props.onClick({ type: 'click', isTrusted: true })
  await vue.nextTick()
  assert.equal(c.downloads.at(-1).download, 'maimai-game-statistics-v1.json')
  const payload = JSON.parse(c.downloads.at(-2).parts.join(''))
  assert.deepEqual(Object.keys(payload).sort(), ['kind', 'rows', 'version'])
  assert.equal(payload.kind, 'game-statistics')
  assert.ok(payload.rows.every(row => Object.keys(row).sort().join(',') === 'earned,earnedPercent,games,label,noRecord,pending,recorded,scope,section'))
  assert.ok(payload.rows.every(row => !['score', 'best', 'id', 'identity', 'time'].some(key => key in row)))
  assert.match(JSON.stringify(payload), /filtered/)
  assert.doesNotMatch(JSON.stringify(payload), /memory-challenge|\b(?:moves|score|date|identity|round|notes)\b/i)
  assert.ok(c.downloads.length >= 2)
  assert.ok(c.downloads.some(entry => entry.href?.startsWith('blob:achievement-')))
  const second = () => c.find(node => node.props['data-game-statistics-export-preview'] !== undefined)
  second().props.onClick({ type: 'click', isTrusted: true })
  await vue.nextTick()
  const secondConfirm = c.find(node => node.props['data-game-statistics-export-confirm'] !== undefined).props.onClick
  c.document.hidden = true; c.listeners.get('visibilitychange')(); c.document.hidden = false
  secondConfirm({ type: 'click', isTrusted: true })
  assert.equal(c.downloads.filter(entry => entry.download === 'maimai-game-statistics-v1.json').length, 1)
})

test('template compiles with named native controls, live feedback, reduced motion and no external side effects', () => {
  const result = compileTemplate({ source: descriptor.template.content, filename: filename.pathname, id: 'cat-games-test', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(result.errors, [])
  assert.match(source, /@close="close"/)
  assert.match(source, /@keyup.stop/)
  assert.match(source, /aria-live="polite"/)
  assert.match(source, /prefers-reduced-motion: reduce/)
  const style = compileStyle({ source: descriptor.styles[0].content, filename: filename.pathname, id: 'cat-games-test', scoped: true })
  assert.deepEqual(style.errors, [])
  assert.match(descriptor.styles[0].content, /\.keepsake \{[^}]*border-left: 4px double #fff;/)
  assert.doesNotMatch(style.code, /@keyframes/)
  assert.match(style.code, /@media \(prefers-reduced-motion: reduce\)/)
  assert.match(style.code, /\.card\[data-v-cat-games-test\].*:hover/)
  assert.match(style.code, /@media \(max-width: 380px\)/)
  assert.match(style.code, /\.keepsake\[data-v-cat-games-test\] \{ flex-direction: column;/)
  assert.match(source, /<Teleport to="body">/)
  assert.match(source, /完整胜局会在本机徽章中记录是否完成，并在本页临时排行榜留下匿名尝试次数/)
  assert.match(source, /刷新或离页清空排行，不保存牌局/)
  assert.match(source, /关闭、切到后台或离开即清空本轮牌局/)
  const helper = readFileSync(new URL('../src/nest/cat-games.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(source + helper, /localStorage|sessionStorage|fetch\(|sendBeacon|https?:\/\/|setTimeout|setInterval|requestAnimationFrame|Math\.random|AudioContext|Date\.now/)
  assert.doesNotMatch(helper, /navigator\s*\??\.\s*(?:canShare|share|clipboard)|\bdownload\b|createObjectURL|toDataURL|toBlob/)
})

// Independent breadth-first search over the authored baskets (bottom to top).
function solveYarnSort(baskets) {
  const queue = [[baskets, []]], seen = new Set([JSON.stringify(baskets)])
  for (const [board, path] of queue) {
    if (board.every(stack => !stack.length || (stack.length === 3 && new Set(stack).size === 1))) return path
    if (path.length >= games.YARN_SORT_MAX_MOVES) continue
    for (const [from, source] of board.entries()) for (const [to, target] of board.entries()) {
      if (from === to || !source.length || target.length === 3 || (target.length && source.at(-1) !== target.at(-1))) continue
      const next = board.map(stack => [...stack])
      next[to].push(next[from].pop())
      const key = JSON.stringify(next)
      if (!seen.has(key)) { seen.add(key); queue.push([next, [...path, [from, to]]]) }
    }
  }
  assert.fail(`Unsolvable yarn baskets: ${JSON.stringify(baskets)}`)
}

test('yarn sorting rejects impossible moves without consuming turns and seals at its move limit', () => {
  const round = games.createYarnSortRound(2)
  for (const [from, to] of [[-1, 0], [0, 4], [0.5, 1], [0, 0], [3, 0]]) assert.equal(games.moveYarnBall(round, from, to), round)
  const mismatch = games.moveYarnBall({ ...round, baskets: [['cat'], ['fish'], [], []] }, 0, 1)
  assert.equal(mismatch.phase, 'playing')
  assert.equal(mismatch.moves, 0)
  const full = games.moveYarnBall({ ...round, baskets: [['cat'], ['yarn', 'yarn', 'yarn'], [], []] }, 0, 1)
  assert.equal(full.moves, 0)
  const almost = { ...round, baskets: [['cat', 'cat'], ['yarn', 'yarn', 'yarn'], [], []], moves: games.YARN_SORT_MAX_MOVES - 1 }
  const exhausted = games.moveYarnBall(almost, 0, 2)
  assert.equal(exhausted.phase, 'exhausted')
  assert.equal(exhausted.moves, games.YARN_SORT_MAX_MOVES)
  assert.equal(games.moveYarnBall(exhausted, 0, 3), exhausted)
})

test('yarn sorting has three deterministic, frozen, solvable levels with explicit advancement and no wrap', () => {
  assert.equal(games.YARN_SORT_LEVELS.length, 3)
  assert.ok(Object.isFrozen(games.YARN_SORT_LEVELS))
  for (const invalid of [-1, 3, 0.5, '1', null, NaN, Infinity]) assert.throws(() => games.createYarnSortRound(invalid), RangeError)
  let round = games.createYarnSortRound()
  for (const [level, puzzle] of games.YARN_SORT_LEVELS.entries()) {
    assert.deepEqual(round, games.createYarnSortRound(level))
    assert.equal(round.moves, 0)
    assert.equal(round.phase, 'playing')
    assert.equal(round.baskets.length, 4)
    assert.ok(Object.isFrozen(puzzle) && Object.isFrozen(puzzle.baskets) && puzzle.baskets.every(Object.isFrozen))
    assert.equal(games.nextYarnSortLevel(round), round)
    const inventory = round.baskets.flat().sort()
    const path = solveYarnSort(round.baskets)
    assert.ok(path.length > 0 && path.length <= games.YARN_SORT_MAX_MOVES)
    for (const [index, [from, to]] of path.entries()) {
      assert.equal(round.phase, 'playing')
      const before = round
      round = games.moveYarnBall(round, from, to)
      assert.equal(round.moves, index + 1)
      assert.ok(Object.isFrozen(round) && Object.isFrozen(round.baskets) && round.baskets.every(Object.isFrozen))
      assert.deepEqual(round.baskets.flat().sort(), inventory)
      assert.deepEqual(round.baskets[from], before.baskets[from].slice(0, -1))
      assert.deepEqual(round.baskets[to], [...before.baskets[to], before.baskets[from].at(-1)])
    }
    assert.equal(round.phase, 'won')
    assert.equal(games.moveYarnBall(round, 0, 3), round)
    const next = games.nextYarnSortLevel(round)
    if (level === 2) assert.equal(next, round)
    round = next
  }
})

function solveSliding(tiles) {
  const key = tiles.join(''), goal = '123456780'
  const queue = [[tiles, []]], seen = new Set([key])
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const [board, path] = queue[cursor]
    if (board.join('') === goal) return path
    const blank = board.indexOf(0)
    for (let i = 0; i < 9; i++) {
      if (Math.abs(i%3-blank%3)+Math.abs(Math.floor(i/3)-Math.floor(blank/3)) !== 1) continue
      const next = [...board]; next[blank]=next[i]; next[i]=0
      const key = next.join('')
      if (!seen.has(key)) { seen.add(key); queue.push([next, [...path,i]]) }
    }
  }
  assert.fail('unsolvable board')
}
test('sliding puzzle is deterministic, solvable, immutable and bounded without row wrapping', () => {
  for (const seed of [0,1,42]) {
    let round = games.createSlidingRound(seed)
    assert.deepEqual(round, games.createSlidingRound(seed))
    assert.equal(round.phase, 'playing')
    assert.ok(Object.isFrozen(round.tiles))
    for (const invalid of [-1,9,NaN,1.5]) assert.equal(games.moveSlidingTile(round, invalid), round)
    for (const index of solveSliding(round.tiles)) round=games.moveSlidingTile(round,index)
    assert.equal(round.phase,'won')
    assert.equal(games.moveSlidingTile(round,7),round)
  }
  const edge={ tiles:[1,2,0,3,4,5,6,7,8], moves:0, phase:'playing' }
  assert.equal(games.moveSlidingTile(edge,3),edge)
  assert.equal(games.moveSlidingTile({...edge,moves:119},1).phase,'exhausted')
})
test('maze targets are stable distinct cells outside walls and the move cap seals the round', () => {
  for (const seed of [0, 1, 42]) {
    const round = games.createMazeRound(seed)
    assert.deepEqual(round, games.createMazeRound(seed))
    assert.equal(round.position, games.MAZE_START)
    assert.equal(round.treats.length, 3)
    assert.equal(new Set(round.treats).size, 3)
    assert.ok(round.treats.every(cell => cell >= 0 && cell < 25 && ![2, 7, 12, 17, 20].includes(cell)))
    assert.ok(Object.isFrozen(round) && Object.isFrozen(round.treats))
    assert.notEqual(games.moveMazeCat(round, 'up'), round, 'entrance has a valid route north')
    let wall = { ...round, position: 1 }
    assert.equal(games.moveMazeCat(wall, 'right'), wall, 'walls are impassable')
    let edge = { ...round, position: 4 }
    assert.equal(games.moveMazeCat(edge, 'right'), edge, 'the right edge does not wrap into the next row')
  }
  assert.throws(() => games.createMazeRound(-1), RangeError)
  const grid = games.createMazeRound(1)
  let round = { ...grid, position: 0 }
  const trapped = games.moveMazeCat(round, 'up')
  assert.equal(trapped, round)
  round = { ...round, moves: games.MAZE_MAX_MOVES - 1 }
  const edge = games.moveMazeCat(round, 'right')
  assert.equal(edge.phase, 'exhausted')
  assert.equal(edge.moves, games.MAZE_MAX_MOVES)
  const sealed = games.moveMazeCat(edge, 'down')
  assert.equal(sealed, edge)
  const repeat = games.moveMazeCat({ ...grid, position: grid.treats[0], collected: [grid.treats[0]], moves: 1, phase: 'playing' }, 'left')
  assert.equal(repeat.collected.length, 1, 'crossing an already collected treat does not duplicate it')
})

test('actual Vue yarn sorting requires two basket selections, keeps wins local and rejects stale controls', async () => {
  const c = component()
  await c.selectGame('yarn-sort')
  assert.match(c.text(), /开始归筐/)
  await c.start()
  assert.equal(c.yarnBaskets().length, 4)
  const original = games.createYarnSortRound(0)
  const path = solveYarnSort(original.baskets)
  const stale = c.yarnBaskets()[0].props.onClick
  assert.equal(c.yarnBaskets()[0].props['aria-pressed'], false)
  await c.click(c.yarnBaskets()[0])
  assert.equal(c.yarnBaskets()[0].props['aria-pressed'], true)
  await c.click(c.yarnBaskets()[0])
  assert.equal(c.yarnBaskets()[0].props['aria-pressed'], false, 'same basket cancels source selection')
  let current = original
  for (const [from, to] of path) {
    current = games.moveYarnBall(current, from, to)
    await c.click(c.yarnBaskets()[from]); await c.click(c.yarnBaskets()[to])
  }
  assert.match(c.text(), /归筐成功/)
  assert.deepEqual(c.events, [], 'sorting never emits canonical completion')
  assert.equal(c.find(node => node.props['data-yarn-next'] !== undefined) !== undefined, true)
  await c.click(c.find(node => node.props['data-yarn-next'] !== undefined))
  stale({}); await vue.nextTick()
  assert.match(c.text(), /第 2 \/ 3 关/)
  assert.equal(c.yarnBaskets()[0].props['aria-pressed'], false)
  c.document.hidden = true; c.listeners.get('visibilitychange')(); await vue.nextTick()
  assert.equal(c.yarnBaskets().length, 0)
  assert.deepEqual(c.events, [['close']])
  c.unmount()
})

test('yarn series records the independently solved three-level total, never a restarted partial series', async () => {
  for (const restartLevel of [null, 1, 2]) {
    const c = component()
    await c.selectGame('yarn-sort'); await c.start()
    let total = 0
    for (let level = 0; level < games.YARN_SORT_LEVELS.length; level++) {
      if (level === restartLevel) await c.start()
      assert.match(c.text(), new RegExp(`第 ${level + 1} / 3 关`))
      const path = solveYarnSort(games.createYarnSortRound(level).baskets)
      assert.equal(path.length, [3, 8, 9][level], 'the independent solver supplies the minimum, not a guessed score')
      total += path.length
      for (const [from, to] of path) {
        await c.click(c.yarnBaskets()[from]); await c.click(c.yarnBaskets()[to])
      }
      if (level < 2) {
        assert.deepEqual(c.writes, [], 'a won single level never persists a series score')
        const next = c.find(node => node.props['data-yarn-next'] !== undefined)
        const stale = next.props.onClick
        await c.click(next); stale({}); await vue.nextTick()
      }
    }
    assert.match(c.text(), /三关归筐完成/)
    assert.equal(total, 20)
    assert.deepEqual(c.writes, restartLevel === null ? [[games.puzzleBestKey('yarn-sort'), '20']] : [])
    assert.equal(c.best('yarn-sort'), restartLevel === null ? '最佳 20 步' : '暂无纪录')
    assert.match(rowText(c, 'yarn-sort'), restartLevel === null ? /本机 20 步.*已获得/ : /暂无纪录.*尚未获得/)
    assert.deepEqual(c.events, [], 'even a complete series does not generate canonical progress')
    c.unmount()
  }
})

test('actual maze UI collects visit-local treats, rejects stale moves and avoids canonical progress', async () => {
  const c = component()
  await c.selectGame('maze'); await c.start()
  assert.equal(c.find(node => node.props['data-maze-cell'] !== undefined).parent.children.filter(node => node.props['data-maze-cell'] !== undefined).length, 25)
  const original = games.createMazeRound(1)
  const path = []
  function findPath(position, target, seen = new Set([position])) {
    if (position === target) return []
    for (const [direction, delta] of [['left', -1], ['right', 1], ['up', -5], ['down', 5]]) {
      const next = position + delta
      if (next < 0 || next >= 25 || ([2, 7, 12, 17].includes(next)) || (Math.abs(delta) === 1 && Math.floor(next / 5) !== Math.floor(position / 5)) || seen.has(next)) continue
      const result = findPath(next, target, new Set([...seen, next]))
      if (result) return [direction, ...result]
    }
    return null
  }
  let pos = original.position
  for (const target of original.treats) { const route = findPath(pos, target); assert.ok(route); path.push(...route); pos = target }
  let stale = c.find(node => node.props['data-maze-move'] === 'left').props.onClick
  let current = original
  for (const direction of path) {
    current = games.moveMazeCat(current, direction)
    const button = c.find(node => node.props['data-maze-move'] === direction)
    stale = button.props.onClick
    await c.click(button)
  }
  assert.match(c.text(), /找齐毛线球了/)
  assert.deepEqual(c.writes, [[games.puzzleBestKey('maze'), String(current.moves)]])
  assert.match(rowText(c, 'maze'), new RegExp(`本机 ${current.moves} 步.*已获得`))
  assert.equal(c.events.filter(event => event[0] === 'completed').length, 0)
  await c.start(); stale(); await vue.nextTick()
  assert.match(c.text(), /已收集 0 \/ 3 个毛线球/)
  c.document.hidden = true; c.listeners.get('visibilitychange')(); await vue.nextTick()
  assert.equal(c.find(node => node.props['data-maze-cell'] !== undefined), undefined)
  assert.deepEqual(c.events, [['close']])
  c.unmount()
})

test('actual sliding UI grows local paper garden only after win and rejects stale callbacks', async () => {
  const c=component(); await c.selectGame('sliding'); await c.start()
  const board=()=>c.find(n=>n.props['data-sliding-cell']===0)?.parent.children.filter(n=>n.type==='button')
  const cells=()=>Array.from({length:9},(_,i)=>c.find(n=>n.props['data-sliding-cell']===i))
  const tiles=cells().map(n=>Number(n.text)||0)
  const stale=cells()[0].props.onClick
  const solution = solveSliding(tiles)
  for (const index of solution) await c.click(cells()[index])
  assert.match(c.text(),/拼图完成/)
  assert.deepEqual(c.writes, [[games.puzzleBestKey('sliding'), String(solution.length)]])
  assert.match(rowText(c, 'sliding'), new RegExp(`本机 ${solution.length} 步.*已获得`))
  assert.match(c.text(),/游戏纸景 1 \/ 3/)
  assert.equal(c.events.filter(e=>e[0]==='completed').length,0)
  await c.start(); stale(); await vue.nextTick()
  assert.match(c.text(),/已移动 0 \/ 120/)
  c.document.hidden=true; c.listeners.get('visibilitychange')(); await vue.nextTick()
  assert.equal(c.events.filter(e=>e[0]==='completed').length,0)
  c.unmount()
})
