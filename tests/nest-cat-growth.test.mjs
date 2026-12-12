import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import { renderToString } from '@vue/server-renderer'
import ts from 'typescript'
import * as vue from 'vue'
import * as growth from '../src/nest/cat-growth.ts'
import * as room from '../src/nest/room-growth.ts'
import { CAT_NOTES_KEY, noteCatAction, parseCatNotes } from '../src/content/nest-station.ts'
import { sampleCatRoutine } from '../src/nest/cat-routine.ts'
import { createMemoryRound, flipMemoryCard } from '../src/nest/cat-games.ts'

const fresh = () => ({ version: 1, care: [], memoryWon: false })
const unlocked = state => growth.catGrowthMilestones(state).filter(item => item.unlocked).map(item => item.id)
const completed = (kind, revision) => ({ kind, revision })

function fullVisit() {
  const visit = growth.createCatGrowthVisit()
  const accept = visit.beginScene()
  growth.CAT_GROWTH_CARE.forEach((kind, index) => accept(completed(kind, index + 1)))
  visit.recordMemoryWin('memory')
  return visit
}

test('visit begins empty, immutable and independent with no restore argument', () => {
  const first = growth.createCatGrowthVisit({ version: 1, care: ['cat', 'feed', 'wand'], memoryWon: true })
  const second = growth.createCatGrowthVisit()
  assert.deepEqual(first.getState(), fresh())
  assert.notEqual(first.getState(), second.getState())
  first.beginScene()(completed('cat', 1))
  assert.deepEqual(second.getState(), fresh())
  assert.deepEqual(unlocked(first.getState()), ['hello'])
  assert.ok(Object.isFrozen(first))
  assert.ok(Object.isFrozen(first.getState()))
  assert.ok(Object.isFrozen(first.getState().care))
  assert.throws(() => first.getState().care.push('feed'), TypeError)
  assert.throws(() => { first.getState().memoryWon = true }, TypeError)
})

test('only the four real care interaction kinds are retained, canonically and immutably', () => {
  const visit = growth.createCatGrowthVisit(), accept = visit.beginScene()
  let revision = 0
  for (const kind of ['feed', 'yarn', 'cat', 'wand']) {
    const before = visit.getState(), snapshot = structuredClone(before)
    assert.equal(accept(completed(kind, ++revision)), true)
    assert.deepEqual(before, snapshot)
    assert.notEqual(visit.getState(), before)
  }
  assert.deepEqual(visit.getState().care, ['cat', 'feed', 'wand', 'yarn'])
  assert.deepEqual(unlocked(visit.getState()), ['hello', 'playmate', 'companion'])
})

test('missing, nonfinite, fractional, negative and unsafe revisions never count', () => {
  const visit = growth.createCatGrowthVisit(), accept = visit.beginScene()
  for (const value of [null, undefined, [], 'cat', 1, true, {}, { kind: 'cat' }]) assert.equal(accept(value), false)
  for (const revision of [undefined, null, '1', true, NaN, Infinity, -Infinity, -1, 0, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(accept(completed('cat', revision)), false, String(revision))
    assert.deepEqual(visit.getState(), fresh())
  }
  assert.equal(accept(completed('cat', 1)), true, 'invalid revisions did not poison stream')
})

test('same and older global scene revisions cannot grant a different care kind', () => {
  const visit = growth.createCatGrowthVisit(), accept = visit.beginScene()
  assert.equal(accept(completed('cat', 10)), true)
  const before = visit.getState()
  for (const revision of [1, 9, 10]) {
    assert.equal(accept(completed('feed', revision)), false)
    assert.equal(visit.getState(), before)
  }
  assert.equal(accept(completed('feed', 11)), true)
})

test('non-care scene interactions consume ordering without becoming care', () => {
  const visit = growth.createCatGrowthVisit(), accept = visit.beginScene()
  for (const [index, kind] of ['tea', 'curtain', 'visitor', 'photo', 'book', 'sleep', 'play', null, {}, '__proto__'].entries()) {
    assert.equal(accept(completed(kind, index + 1)), false)
  }
  assert.deepEqual(visit.getState(), fresh())
  assert.equal(accept(completed('cat', 10)), false)
  assert.equal(accept(completed('cat', 11)), true)
})

test('repeat valid interactions are deduped by kind even at different revisions', () => {
  const visit = growth.createCatGrowthVisit(), accept = visit.beginScene()
  assert.equal(accept(completed('cat', 1)), true)
  const before = visit.getState()
  for (let revision = 2; revision < 1000; revision++) assert.equal(accept(completed('cat', revision)), false)
  assert.equal(visit.getState(), before)
  assert.equal(accept(completed('feed', 998)), false, 'even duplicate kinds consume ordering')
  assert.equal(accept(completed('feed', 1000)), true)
})

test('scene rebinding resets revision cursor, preserves visit care, invalidates late old callbacks', () => {
  const visit = growth.createCatGrowthVisit(), old = visit.beginScene()
  old(completed('cat', 400))
  const current = visit.beginScene()
  assert.equal(old(completed('feed', 401)), false)
  assert.equal(current(completed('feed', 1)), true)
  assert.deepEqual(visit.getState().care, ['cat', 'feed'])
  assert.equal(current(completed('wand', 1)), false)
  assert.equal(current(completed('wand', 2)), true)
  assert.deepEqual(unlocked(visit.getState()), ['hello', 'playmate', 'companion'])
})

test('large safe revisions stay bounded and can recover only via a new scene stream', () => {
  const visit = growth.createCatGrowthVisit(), accept = visit.beginScene()
  assert.equal(accept(completed('cat', Number.MAX_SAFE_INTEGER)), true)
  assert.equal(accept(completed('feed', Number.MAX_SAFE_INTEGER)), false)
  assert.equal(accept(completed('feed', Number.MAX_SAFE_INTEGER + 1)), false)
  assert.equal(visit.beginScene()(completed('feed', 1)), true)
})

test('playmate requires pet plus real play, in any order, with either toy sufficient', () => {
  for (const toy of ['wand', 'yarn']) {
    for (const order of [[toy, 'cat'], ['cat', toy]]) {
      const visit = growth.createCatGrowthVisit(), accept = visit.beginScene()
      accept(completed(order[0], 1))
      assert.equal(unlocked(visit.getState()).includes('playmate'), false)
      accept(completed(order[1], 2))
      assert.deepEqual(unlocked(visit.getState()), ['hello', 'playmate'])
      accept(completed('feed', 3))
      assert.deepEqual(unlocked(visit.getState()), ['hello', 'playmate', 'companion'])
      assert.equal(visit.getState().memoryWon, false, 'game wins are optional')
    }
  }
})

test('feeding alone or pet plus feeding does not invent play or advance from routine poses', () => {
  const visit = growth.createCatGrowthVisit(), accept = visit.beginScene()
  assert.equal(accept(sampleCatRoutine(new Date(2026, 0, 1, 7, 5))), false)
  accept(completed('feed', 1))
  assert.deepEqual(unlocked(visit.getState()), [])
  accept(completed('cat', 2))
  assert.deepEqual(unlocked(visit.getState()), ['hello'])
  for (let hour = 0; hour < 24; hour++) {
    assert.equal(accept(sampleCatRoutine(new Date(2026, 0, 1, hour))), false)
  }
  assert.deepEqual(visit.getState(), { version: 1, care: ['cat', 'feed'], memoryWon: false })
})

test('actual game win can supply play; completion repeats and invalid games grant nothing', () => {
  const visit = growth.createCatGrowthVisit()
  for (const game of [null, undefined, true, {}, ['memory'], 'won', 'memory-start', 'photo']) assert.equal(visit.recordMemoryWin(game), false)
  let round = createMemoryRound(9)
  for (const pair of ['cat', 'yarn', 'fish', 'paw']) {
    const indices = round.cards.flatMap((card, index) => card.pair === pair ? [index] : [])
    for (const index of indices) round = flipMemoryCard(round, index)
  }
  assert.equal(round.phase, 'won')
  assert.equal(visit.recordMemoryWin('memory'), true, 'trusted completed callback')
  assert.deepEqual(unlocked(visit.getState()), [], 'win cannot replace meeting the cat')
  const accept = visit.beginScene()
  accept(completed('cat', 1))
  accept(completed('feed', 2))
  assert.deepEqual(unlocked(visit.getState()), ['hello', 'playmate', 'companion'])
  const before = visit.getState()
  for (let index = 0; index < 500; index++) assert.equal(visit.recordMemoryWin('memory'), false)
  assert.equal(visit.getState(), before)
})

test('visit summary counts each unique condition once and exposes every optional play route', () => {
  const visit = growth.createCatGrowthVisit(), accept = visit.beginScene()
  accept(completed('cat', 1))
  accept(completed('wand', 2))
  const state = visit.getState(), summary = growth.catGrowthVisitSummary(state)
  assert.deepEqual(summary.conditions.map(({ id, completed: done }) => [id, done]), [
    ['pet', true], ['play', true], ['feed', false],
  ])
  assert.deepEqual(summary.playAlternatives.map(({ id, occurred }) => [id, occurred]), [
    ['wand', true], ['yarn', false], ['memory', false],
  ])
  assert.equal(growth.catGrowthMilestones(state).flatMap(stage => stage.conditions).filter(item => item.id === 'play').length, 2)
  assert.equal(summary.conditions.filter(item => item.id === 'play').length, 1, 'summary avoids per-stage duplicate counting')
  assert.ok(Object.isFrozen(summary) && Object.isFrozen(summary.conditions) && Object.isFrozen(summary.playAlternatives))
  assert.ok(summary.conditions.every(Object.isFrozen) && summary.playAlternatives.every(Object.isFrozen))
  assert.equal(visit.getState(), state, 'deriving the summary is read-only')

  const memoryOnly = growth.catGrowthVisitSummary({ version: 1, care: [], memoryWon: true })
  assert.equal(memoryOnly.conditions.find(item => item.id === 'play').completed, true)
  assert.deepEqual(memoryOnly.playAlternatives.map(item => item.occurred), [false, false, true])
  const yarnOnly = growth.catGrowthVisitSummary({ version: 1, care: ['yarn'], memoryWon: false })
  assert.equal(yarnOnly.conditions.find(item => item.id === 'play').completed, true, 'either toy alone satisfies play')
  assert.deepEqual(yarnOnly.playAlternatives.map(item => item.occurred), [false, true, false])
})

test('visit summary fails closed on invalid snapshots and returns frozen empty experience', () => {
  for (const state of [null, undefined, [], {}, { ...fresh(), version: 2 },
    { ...fresh(), care: ['cat', 'visitor'], memoryWon: true }, { ...fresh(), care: ['cat', 'cat'], memoryWon: true },
    { ...fresh(), care: ['cat'], memoryWon: 1 }]) {
    const summary = growth.catGrowthVisitSummary(state)
    assert.deepEqual(summary.conditions.map(item => item.completed), [false, false, false])
    assert.deepEqual(summary.playAlternatives.map(item => item.occurred), [false, false, false])
  }
})

test('milestones fail closed on corrupt versions, care values, flags and overfull snapshots', () => {
  for (const state of [null, undefined, false, [], {}, { ...fresh(), version: 2 }, { ...fresh(), care: null },
    { ...fresh(), care: 'cat' }, { ...fresh(), care: ['cat', 'feed', 'visitor'], memoryWon: true },
    { ...fresh(), care: ['cat', 'cat'], memoryWon: true }, { ...fresh(), care: Array(5).fill('cat') },
    { ...fresh(), care: [...['cat', 'feed'], ,], memoryWon: true },
    { ...fresh(), care: ['cat'], memoryWon: 1 }]) {
    assert.deepEqual(unlocked(state), [])
  }
  const items = growth.catGrowthMilestones(fullVisit().getState())
  assert.equal(items.length, 3)
  assert.ok(Object.isFrozen(items) && items.every(Object.isFrozen))
})

test('each stage derives its fixed real conditions and remaining visit-local guidance', () => {
  const stages = growth.catGrowthMilestones(fresh())
  assert.deepEqual(stages.map(stage => [stage.id, stage.conditions.map(({ id, completed }) => [id, completed])]), [
    ['hello', [['pet', false]]],
    ['playmate', [['pet', false], ['play', false]]],
    ['companion', [['pet', false], ['play', false], ['feed', false]]],
  ])
  assert.ok(stages.every(stage => Object.isFrozen(stage) && Object.isFrozen(stage.conditions)
    && stage.conditions.every(Object.isFrozen)))
  assert.match(stages[1].conditions[1].guidance, /任选一次：体验毛线球、逗猫棒，或完整赢一局翻牌/)
  assert.match(stages[0].conditions[0].guidance, /摸摸麦麦一次/)
  assert.match(stages[2].conditions[2].guidance, /喂食麦麦一次/)

  const yarnWithoutPet = growth.catGrowthMilestones({ version: 1, care: ['yarn'], memoryWon: false })
  assert.equal(yarnWithoutPet[1].conditions[1].completed, true, 'toy is a genuine play condition')
  assert.equal(yarnWithoutPet[1].unlocked, false, 'play alone does not skip the pet prerequisite')
  const petOnly = growth.catGrowthMilestones({ version: 1, care: ['cat'], memoryWon: false })
  assert.equal(petOnly[0].unlocked, true)
  assert.equal(petOnly[1].conditions[0].completed, true)
  assert.equal(petOnly[1].conditions[1].completed, false)
  assert.match(petOnly[1].conditions[1].guidance, /任选一次/)

  const wonVisit = growth.catGrowthMilestones({ version: 1, care: ['cat', 'feed'], memoryWon: true })
  assert.deepEqual(wonVisit.map(stage => stage.unlocked), [true, true, true])
  assert.ok(wonVisit.flatMap(stage => stage.conditions).filter(item => item.completed)
    .every(item => item.guidance === '本次访问已体验。'))
})

test('no grinding, decay or history: stress snapshots stay finite and contain only whitelist facts', () => {
  const visit = fullVisit(), accept = visit.beginScene()
  for (let revision = 1; revision <= 10000; revision++) {
    accept({ kind: growth.CAT_GROWTH_CARE[revision % 4], revision, text: 'secret', at: Date.now(), token: 'private', photo: 'data:...' })
    visit.recordMemoryWin('memory')
  }
  assert.deepEqual(Object.keys(visit.getState()), ['version', 'care', 'memoryWon'])
  assert.deepEqual(visit.getState().care, growth.CAT_GROWTH_CARE)
  assert.ok(Buffer.byteLength(JSON.stringify(visit.getState())) < 100)
  assert.doesNotMatch(JSON.stringify(visit.getState()), /revision|text|secret|token|private|photo|"at"/)
})

test('dispose clears the visit and permanently rejects old/new callbacks and late wins', () => {
  const visit = fullVisit(), accept = visit.beginScene(), historical = visit.getState()
  visit.dispose()
  visit.dispose()
  assert.deepEqual(visit.getState(), fresh())
  assert.equal(historical.care.length, 4, 'previous immutable snapshots remain caller owned')
  assert.equal(accept(completed('cat', 99)), false)
  assert.equal(visit.beginScene()(completed('feed', 1)), false)
  assert.equal(visit.recordMemoryWin('memory'), false)
  assert.deepEqual(visit.getState(), fresh())
})

test('denied storage and networking do not affect progression and no persistence API is exported', () => {
  const names = ['localStorage', 'sessionStorage', 'fetch']
  const previous = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name))
  try {
    for (const name of names) Object.defineProperty(globalThis, name, { configurable: true, get() { throw Error('must never access') } })
    const visit = fullVisit()
    assert.equal(unlocked(visit.getState()).length, 3)
    assert.deepEqual(growth.createCatGrowthVisit().getState(), fresh(), 'refresh/new visit always starts fresh')
  } finally {
    names.forEach((name, index) => {
      if (previous[index]) Object.defineProperty(globalThis, name, previous[index])
      else delete globalThis[name]
    })
  }
  assert.deepEqual(Object.keys(growth).sort(), ['CAT_GROWTH_CARE', 'catGrowthMilestones', 'catGrowthVisitSummary', 'createCatGrowthVisit'])
})

test('phase-one furnishing and cat notes retain their existing serialization and rules', () => {
  let state = room.createRoomGrowthState()
  state = room.recordRoomGrowthInteraction(state, 'cat')
  state = room.recordRoomGrowthInteraction(state, 'tea')
  const encoded = room.serializeRoomGrowth(state)
  const notes = noteCatAction([], 'feed', 1000)
  const noteEncoded = JSON.stringify(notes)
  const visit = fullVisit()
  visit.dispose()
  assert.equal(room.serializeRoomGrowth(state), encoded)
  assert.deepEqual(room.parseRoomGrowth(encoded), state)
  assert.deepEqual(state.selected, ['wall-sprig'])
  assert.deepEqual(parseCatNotes(noteEncoded, 2000), [{ kind: 'feed', at: 1000 }])
  assert.equal(CAT_NOTES_KEY, 'tangwz:nest-cat-notes:v1')
  assert.equal(room.ROOM_GROWTH_KEY, 'tangwz:nest-room-growth')
})

const filename = new URL('../src/components/NestCatGrowth.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor } = parse(source)
const script = compileScript(descriptor, { id: 'cat-growth-test' })
const compiled = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
function component(props) {
  const module = { exports: {} }
  const imports = { vue: { ...vue, useId: () => 'cat-growth-test' }, '@/nest/cat-growth': growth }
  vm.runInNewContext(compiled, { module, exports: module.exports,
    require(id) { assert.ok(id in imports, id); return imports[id] },
  })
  return module.exports.default.setup(props, { expose() {} })
}

const inlineScript = compileScript(descriptor, { id: 'cat-growth-render-test', inlineTemplate: true })
const inlineCompiled = ts.transpileModule(inlineScript.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  reportDiagnostics: true,
})
assert.deepEqual(inlineCompiled.diagnostics, [])
const inlineModule = { exports: {} }
vm.runInNewContext(inlineCompiled.outputText, {
  module: inlineModule,
  exports: inlineModule.exports,
  require(id) {
    if (id === 'vue') return vue
    if (id === '@/nest/cat-growth') return growth
    assert.fail(`Unexpected cat growth component dependency ${id}`)
  },
})
const CompiledPanel = inlineModule.exports.default

test('compiled panel is read-only and reacts to parent snapshots without resetting progress', () => {
  const visit = growth.createCatGrowthVisit(), props = vue.reactive({ state: visit.getState(), active: true })
  const panel = component(props)
  assert.equal(panel.current.value, '慢慢认识')
  const accept = visit.beginScene()
  accept(completed('cat', 1))
  props.state = visit.getState()
  assert.equal(panel.current.value, '初次靠近')
  accept(completed('feed', 2))
  accept(completed('yarn', 3))
  props.state = visit.getState()
  props.active = false
  assert.equal(panel.current.value, '安心相伴')
  assert.equal(component(props).current.value, '安心相伴', 'reopening panel preserves parent visit')
  assert.equal(visit.getState(), props.state)
  props.state = null
  assert.equal(panel.current.value, '慢慢认识')
})

test('compiled Vue template renders read-only condition guidance from visit snapshots', async () => {
  const visit = fullVisit()
  const completedSnapshot = visit.getState()
  const completeHtml = await renderToString(vue.createSSRApp(CompiledPanel, { state: completedSnapshot, active: true }))
  assert.match(completeHtml, /本次体验/)
  assert.equal((completeHtml.match(/data-cat-growth-summary=/g) ?? []).length, 3, 'the visit summary lists pet, play and feed once each')
  assert.match(completeHtml, /data-cat-growth-play="wand"[^>]*>逗猫棒 · 本次已发生/)
  assert.match(completeHtml, /data-cat-growth-play="yarn"[^>]*>毛线球 · 本次已发生/)
  assert.match(completeHtml, /data-cat-growth-play="memory"[^>]*>完整翻牌胜局 · 本次已发生/)
  assert.match(completeHtml, /<details class="play-details"><summary>玩耍方式与记录<\/summary>/)
  assert.match(completeHtml, /毛线球、逗猫棒、完整翻牌胜局任选一种，就算体验过玩耍；不要求赢游戏。/)
  assert.match(completeHtml, /安心相伴体验条件/)
  assert.match(completeHtml, /摸摸麦麦 · 已完成/)
  assert.match(completeHtml, /一起玩 · 已完成/)
  assert.match(completeHtml, /喂食 · 已完成/)
  assert.doesNotMatch(completeHtml, /还可体验/)
  assert.equal(visit.getState(), completedSnapshot, 'rendering the panel never changes visit state')

  const emptyVisit = growth.createCatGrowthVisit()
  const emptyState = emptyVisit.getState()
  const previewHtml = await renderToString(vue.createSSRApp(CompiledPanel, { state: emptyState, active: false }))
  assert.match(previewHtml, /摸摸麦麦 · 还可体验/)
  assert.equal((previewHtml.match(/data-cat-growth-summary=/g) ?? []).length, 3)
  for (const kind of ['wand', 'yarn', 'memory']) assert.match(previewHtml, new RegExp(`data-cat-growth-play="${kind}"[^>]*>.*本次未发生`))
  assert.match(previewHtml, /任选一次：体验毛线球、逗猫棒，或完整赢一局翻牌/)
  assert.match(previewHtml, /不要求赢游戏/)
  assert.match(previewHtml, /<details class="play-details"><summary>玩耍方式与记录<\/summary>/)
  assert.match(previewHtml, /场景暂不可互动，已有体验仍在；恢复后可以继续。/)
  assert.doesNotMatch(previewHtml, /<button|<input|<progress/)
  assert.equal(emptyVisit.getState(), emptyState, 'previewing and opening the compiled panel never record progress')
  assert.equal(visit.getState(), completedSnapshot)
})

test('template compiles with semantic milestones, polite status and honest visit-only copy', () => {
  const result = compileTemplate({ source: descriptor.template.content, filename: filename.pathname, id: 'cat-growth-test', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(result.errors, [])
  assert.match(source, /:aria-labelledby="headingId"/)
  assert.match(source, /role="status" aria-live="polite" aria-atomic="true"/)
  assert.match(source, /<ol>/)
  assert.match(source, /不写入浏览器存储、不上传、不同步/)
  assert.match(source, /刷新或离页后重置/)
  assert.doesNotMatch(source, /defineEmits|localStorage|sessionStorage|fetch\(|telemetry|v-html|setInterval|setTimeout|<button|<progress/)
})
