import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileStyle, compileTemplate, parse } from '@vue/compiler-sfc'
import { renderToString } from '@vue/server-renderer'
import ts from 'typescript'
import * as vue from 'vue'
import * as growth from '../src/nest/cat-growth.ts'
import * as room from '../src/nest/room-growth.ts'
import { CAT_NOTES_KEY, noteCatAction, parseCatNotes } from '../src/content/nest-station.ts'
import { sampleCatRoutine } from '../src/nest/cat-routine.ts'
import { createMemoryRound, flipMemoryCard } from '../src/nest/cat-games.ts'

test('keepsake exports only canonical completed stages without mutating visit progress', () => {
  for (const state of [null, { version: 2, care: ['cat'], memoryWon: false }, { version: 1, care: ['feed', 'yarn'], memoryWon: false }]) {
    assert.deepEqual(growth.catGrowthKeepsakes(state), [])
  }
  const state = Object.freeze({ version: 1, care: Object.freeze(['cat', 'feed', 'yarn']), memoryWon: false })
  const slips = growth.catGrowthKeepsakes(state)
  assert.deepEqual(slips.map(item => item.id), ['hello', 'playmate', 'companion'])
  assert.ok(slips.every(item => item.text.includes(item.title) && !/revision|token|data:|https:/.test(item.text)))
  slips.pop()
  assert.equal(growth.catGrowthKeepsakes(state).length, 3)
})

const fresh = () => ({ version: 1, care: [], memoryWon: false })
const unlocked = state => growth.catGrowthMilestones(state).filter(item => item.unlocked).map(item => item.id)
const completed = (kind, revision) => ({ kind, revision })

test('intimacy levels derive strictly from fully satisfied canonical stages and fail closed', () => {
  const cases = [
    [fresh(), 0, '慢慢认识', null],
    [{ ...fresh(), care: ['feed', 'yarn'] }, 0, '慢慢认识', null],
    [{ ...fresh(), care: ['cat'] }, 1, '初次靠近', null],
    [{ ...fresh(), care: ['cat', 'feed'] }, 1, '初次靠近', null],
    [{ ...fresh(), care: ['cat', 'wand'] }, 2, '一起玩过', null],
    [{ ...fresh(), care: ['cat', 'feed', 'yarn'] }, 3, '安心相伴', 'paper-bow'],
    [{ ...fresh(), care: ['cat', 'feed'], memoryWon: true }, 3, '安心相伴', 'paper-bow'],
    [null, 0, '慢慢认识', null],
    [{ ...fresh(), version: 2, care: ['cat', 'feed', 'wand'] }, 0, '慢慢认识', null],
    [{ ...fresh(), care: ['cat', 'cat', 'feed', 'wand'] }, 0, '慢慢认识', null],
    [{ ...fresh(), care: ['cat', 'visitor'], memoryWon: true }, 0, '慢慢认识', null],
    [{ ...fresh(), care: ['cat', 'feed', 'wand'], memoryWon: 1 }, 0, '慢慢认识', null],
  ]
  for (const [state, level, title, cosmetic] of cases) {
    const before = JSON.stringify(state)
    const result = growth.catGrowthIntimacy(state)
    assert.deepEqual(result, { level, title, cosmetic })
    assert.ok(Object.isFrozen(result))
    assert.equal(JSON.stringify(state), before)
  }
})

test('paper bow is an optional page-panel effect requiring an active trusted action and resets with unlock change', () => {
  const visit = growth.createCatGrowthVisit()
  const panel = component(vue.reactive({ state: visit.getState(), active: true }))
  const click = { isTrusted: true }
  assert.deepEqual(panel.intimacy.value, { level: 0, title: '慢慢认识', cosmetic: null })
  panel.toggleBow(click)
  assert.equal(panel.bowVisible.value, false, 'locked action cannot grant the bow')
  const accept = visit.beginScene()
  accept(completed('feed', 1)); accept(completed('wand', 2)); accept(completed('cat', 3))
  panel.props.state = visit.getState()
  assert.deepEqual(panel.intimacy.value, { level: 3, title: '安心相伴', cosmetic: 'paper-bow' })
  panel.toggleBow({ isTrusted: false })
  assert.equal(panel.bowVisible.value, false, 'synthetic action cannot apply the cosmetic')
  panel.toggleBow(click)
  assert.equal(panel.bowVisible.value, true)
  panel.toggleBow(click)
  assert.equal(panel.bowVisible.value, false, 'trusted action can remove it')
  panel.toggleBow(click)
  assert.equal(panel.bowVisible.value, true)
  panel.props.state = fresh()
  assert.equal(panel.bowVisible.value, false, 'losing the canonical unlock resets local selection')
  panel.toggleBow(click)
  assert.equal(panel.bowVisible.value, false)
  const paused = component({ state: visit.getState(), active: false })
  paused.toggleBow(click)
  assert.equal(paused.bowVisible.value, false, 'inactive panel cannot equip an accessory')
  visit.dispose()
})

test('greet action emits only a trusted level-two request while active, visible and outside IME composition', () => {
  const panel = component(vue.reactive({ state: fresh(), active: true }))
  const request = { isTrusted: true }
  panel.requestGreet(request)
  assert.deepEqual(panel.events, [], 'locked action does nothing')
  const accept = growth.createCatGrowthVisit().beginScene()
  accept(completed('cat', 1)); accept(completed('yarn', 2))
  panel.props.state = { version: 1, care: ['cat', 'yarn'], memoryWon: false }
  assert.equal(panel.intimacy.value.level, 2)
  panel.requestGreet({ isTrusted: false })
  assert.deepEqual(panel.events, [], 'synthetic click does not emit')
  panel.requestGreet(request)
  assert.deepEqual(panel.events, [['greet']], 'trusted click emits a request only')
  assert.equal(panel.props.state.care.length, 2, 'request never records experience')
  panel.events.length = 0
  panel.props.active = false
  panel.requestGreet(request)
  panel.props.active = true
  panel.document.hidden = true
  panel.requestGreet(request)
  panel.document.hidden = false
  panel.startComposition()
  panel.requestGreet(request)
  assert.deepEqual(panel.events, [], 'inactive, hidden and composing states are blocked')
  panel.endComposition()
  panel.requestGreet(request)
  assert.deepEqual(panel.events, [['greet']], 'request works after guards clear')
})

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

test('milestone remaining summaries partition canonical conditions for all 32 visit combinations', () => {
  const requirements = [['pet'], ['pet', 'play'], ['pet', 'play', 'feed']]
  for (let mask = 0; mask < 16; mask++) {
    for (const memoryWon of [false, true]) {
      const care = Object.freeze(growth.CAT_GROWTH_CARE.filter((_, index) => mask & (1 << index)))
      const state = Object.freeze({ version: 1, care, memoryWon })
      const before = JSON.stringify(state)
      const done = { pet: care.includes('cat'), play: care.includes('wand') || care.includes('yarn') || memoryWon,
        feed: care.includes('feed') }
      const stages = growth.catGrowthMilestones(state)
      stages.forEach((stage, index) => {
        const expectedSatisfied = requirements[index].filter(id => done[id])
        const expectedMissing = requirements[index].filter(id => !done[id])
        assert.deepEqual(stage.satisfiedConditions.map(item => item.id), expectedSatisfied)
        assert.deepEqual(stage.missingConditions.map(item => item.id), expectedMissing)
        assert.equal(stage.unlocked, expectedMissing.length === 0)
        assert.equal(stage.satisfiedConditions.length + stage.missingConditions.length, stage.conditions.length)
        for (const items of [stage.satisfiedConditions, stage.missingConditions]) {
          assert.ok(Object.isFrozen(items))
          assert.equal(new Set(items.map(item => item.id)).size, items.length)
          for (const item of items) {
            assert.equal(item, stage.conditions.find(condition => condition.id === item.id), 'reuse canonical condition objects')
            assert.ok(Object.isFrozen(item))
          }
          assert.throws(() => items.push(stage.conditions[0]), TypeError)
        }
      })
      assert.equal(JSON.stringify(state), before, 'deriving every stage remains read-only')
      const guide = growth.catGrowthNextStageGuide(state)
      if (guide.stage) assert.equal(guide.missingConditions, guide.stage.missingConditions)
    }
  }
})

test('malformed snapshots never grant satisfied conditions or empty milestone remainders', () => {
  const expected = growth.catGrowthMilestones(fresh())
  for (const state of [null, undefined, false, [], {}, { ...fresh(), version: 2 },
    { ...fresh(), care: null }, { ...fresh(), care: 'cat' },
    { ...fresh(), care: ['cat', 'feed', 'visitor'], memoryWon: true },
    { ...fresh(), care: ['cat', 'cat'], memoryWon: true },
    { ...fresh(), care: Array(5).fill('cat'), memoryWon: true },
    { ...fresh(), care: ['cat', , 'feed'], memoryWon: true },
    { ...fresh(), care: ['cat', 'feed', 'wand'], memoryWon: 1 }]) {
    assert.deepEqual(growth.catGrowthMilestones(state), expected)
    for (const stage of growth.catGrowthMilestones(state)) {
      assert.deepEqual(stage.satisfiedConditions, [])
      assert.deepEqual(stage.missingConditions, stage.conditions)
      assert.equal(stage.unlocked, false)
    }
  }
})

test('remaining summaries dedupe real repeated care and treat all play alternatives as one condition', () => {
  const visit = growth.createCatGrowthVisit(), accept = visit.beginScene()
  accept(completed('feed', 1))
  for (const [index, kind] of ['wand', 'wand', 'yarn', 'yarn'].entries()) accept(completed(kind, index + 2))
  visit.recordMemoryWin('memory')
  visit.recordMemoryWin('memory')
  const before = visit.getState()
  const stages = growth.catGrowthMilestones(before)
  assert.deepEqual(stages.map(stage => stage.satisfiedConditions.map(item => item.id)), [[], ['play'], ['play', 'feed']])
  assert.deepEqual(stages.map(stage => stage.missingConditions.map(item => item.id)), [['pet'], ['pet'], ['pet']])
  assert.equal(stages[1].satisfiedConditions[0], stages[2].satisfiedConditions[0])
  assert.equal(visit.getState(), before)
  for (const [care, memoryWon] of [[['cat', 'feed', 'wand'], false], [['cat', 'feed', 'yarn'], false], [['cat', 'feed'], true]]) {
    const complete = growth.catGrowthMilestones({ version: 1, care, memoryWon })
    assert.ok(complete.every(stage => stage.unlocked && stage.missingConditions.length === 0))
    assert.equal(complete[2].satisfiedConditions.length, 3, 'no compulsory game or all-toys checklist')
  }
})

test('next-stage guide starts with only the first locked stage and its missing unique conditions', () => {
  const state = Object.freeze({ version: 1, care: Object.freeze([]), memoryWon: false })
  const guide = growth.catGrowthNextStageGuide(state)
  assert.equal(guide.stage.id, 'hello')
  assert.deepEqual(guide.missingConditions.map(item => item.id), ['pet'])
  assert.equal(guide.missingConditions[0], guide.stage.conditions[0], 'reuse existing condition guidance')
  assert.match(guide.missingConditions[0].guidance, /摸摸麦麦一次/)
  assert.ok(Object.isFrozen(guide) && Object.isFrozen(guide.missingConditions))
  assert.throws(() => guide.missingConditions.push('play'), TypeError)
  assert.deepEqual(state, fresh(), 'guide never mutates a visit snapshot')
})

test('next-stage guide agrees with existing stages for every care subset and optional memory outcome', () => {
  for (let mask = 0; mask < 16; mask++) {
    for (const memoryWon of [false, true]) {
      const state = Object.freeze({ version: 1,
        care: Object.freeze(growth.CAT_GROWTH_CARE.filter((_, index) => mask & (1 << index))), memoryWon })
      const before = JSON.stringify(state)
      const guide = growth.catGrowthNextStageGuide(state)
      const expected = growth.catGrowthMilestones(state).find(stage => !stage.unlocked) ?? null
      assert.deepEqual(guide.stage, expected)
      assert.deepEqual(guide.missingConditions, expected?.conditions.filter(item => !item.completed) ?? [])
      assert.equal(new Set(guide.missingConditions.map(item => item.id)).size, guide.missingConditions.length)
      assert.ok(guide.missingConditions.every(item => !item.completed && Object.isFrozen(item)))
      assert.equal(JSON.stringify(state), before)
    }
  }
})

test('next-stage guide never requires all toys or a game and has an honest fully done state', () => {
  const guide = care => growth.catGrowthNextStageGuide({ version: 1, care, memoryWon: false })
  assert.equal(guide(['feed', 'yarn']).stage.id, 'hello', 'out-of-order experience does not skip the first locked stage')
  const play = guide(['cat', 'feed'])
  assert.equal(play.stage.id, 'playmate')
  assert.deepEqual(play.missingConditions.map(item => item.id), ['play'])
  assert.match(play.missingConditions[0].guidance, /任选一次：体验毛线球、逗猫棒，或完整赢一局翻牌/)
  for (const toy of ['wand', 'yarn']) {
    const feed = guide(['cat', toy])
    assert.equal(feed.stage.id, 'companion')
    assert.deepEqual(feed.missingConditions.map(item => item.id), ['feed'])
    assert.deepEqual(guide(['cat', 'feed', toy]), { stage: null, missingConditions: [] })
  }
  assert.deepEqual(growth.catGrowthNextStageGuide({ version: 1, care: ['cat', 'feed'], memoryWon: true }),
    { stage: null, missingConditions: [] }, 'a memory win is another sufficient play route')
})

test('next-stage guide fails closed for malformed snapshots without granting a done state', () => {
  const expected = growth.catGrowthNextStageGuide(fresh())
  for (const state of [null, undefined, false, [], {}, { ...fresh(), version: 2 },
    { ...fresh(), care: null }, { ...fresh(), care: 'cat' },
    { ...fresh(), care: ['cat', 'feed', 'visitor'], memoryWon: true },
    { ...fresh(), care: ['cat', 'cat'], memoryWon: true },
    { ...fresh(), care: Array(5).fill('cat') },
    { ...fresh(), care: ['cat', , 'feed'], memoryWon: true },
    { ...fresh(), care: ['cat', 'feed', 'wand'], memoryWon: 1 }]) {
    assert.deepEqual(growth.catGrowthNextStageGuide(state), expected)
  }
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
    assert.deepEqual(growth.catGrowthNextStageGuide(visit.getState()), { stage: null, missingConditions: [] })
    assert.deepEqual(growth.createCatGrowthVisit().getState(), fresh(), 'refresh/new visit always starts fresh')
  } finally {
    names.forEach((name, index) => {
      if (previous[index]) Object.defineProperty(globalThis, name, previous[index])
      else delete globalThis[name]
    })
  }
  assert.deepEqual(Object.keys(growth).sort(), ['CAT_GROWTH_CARE', 'catGrowthIntimacy', 'catGrowthKeepsakes', 'catGrowthMilestones', 'catGrowthNextStageGuide', 'catGrowthVisitSummary', 'createCatGrowthVisit'])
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
  const module = { exports: {} }, events = []
  const imports = { vue: { ...vue, useId: () => 'cat-growth-test', onMounted() {}, onBeforeUnmount() {} }, '@/nest/cat-growth': growth }
  const document = { hidden: false, addEventListener() {}, removeEventListener() {} }
  vm.runInNewContext(compiled, { module, exports: module.exports, document,
    require(id) { assert.ok(id in imports, id); return imports[id] },
  })
  return { ...module.exports.default.setup(props, { expose() {}, emit: (...args) => events.push(args) }), props, events, document }
}

const inlineScript = compileScript(descriptor, { id: 'cat-growth-render-test', inlineTemplate: true })
const inlineCompiled = ts.transpileModule(inlineScript.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  reportDiagnostics: true,
})
assert.deepEqual(inlineCompiled.diagnostics, [])
const inlineModule = { exports: {} }
const componentDocument = { hidden: false, addEventListener() {}, removeEventListener() {} }
vm.runInNewContext(inlineCompiled.outputText, {
  module: inlineModule,
  exports: inlineModule.exports,
  document: componentDocument,
  require(id) {
    if (id === 'vue') return { ...vue, onMounted() {}, onBeforeUnmount() {} }
    if (id === '@/nest/cat-growth') return growth
    assert.fail(`Unexpected cat growth component dependency ${id}`)
  },
})
const CompiledPanel = inlineModule.exports.default

test('compiled panel is read-only and reacts to parent snapshots without resetting progress', () => {
  const visit = growth.createCatGrowthVisit(), props = vue.reactive({ state: visit.getState(), active: true })
  const panel = component(props)
  assert.equal(panel.current.value, '慢慢认识')
  assert.equal(panel.nextStage.value.stage.id, 'hello')
  const accept = visit.beginScene()
  accept(completed('cat', 1))
  props.state = visit.getState()
  assert.equal(panel.current.value, '初次靠近')
  assert.equal(panel.nextStage.value.stage.id, 'playmate')
  assert.deepEqual(panel.nextStage.value.missingConditions.map(item => item.id), ['play'])
  accept(completed('feed', 2))
  accept(completed('yarn', 3))
  props.state = visit.getState()
  props.active = false
  assert.equal(panel.current.value, '安心相伴')
  assert.deepEqual(panel.nextStage.value, { stage: null, missingConditions: [] })
  assert.equal(component(props).current.value, '安心相伴', 'reopening panel preserves parent visit')
  assert.deepEqual(component(props).nextStage.value, panel.nextStage.value)
  assert.equal(visit.getState(), props.state)
  props.state = null
  assert.equal(panel.current.value, '慢慢认识')
  assert.equal(panel.nextStage.value.stage.id, 'hello')
})

test('compiled Vue template renders read-only condition guidance from visit snapshots', async () => {
  const visit = fullVisit()
  const completedSnapshot = visit.getState()
  const completeHtml = await renderToString(vue.createSSRApp(CompiledPanel, { state: completedSnapshot, active: true }))
  assert.match(completeHtml, /本次熟悉等级 3\/3 · 安心相伴/)
  assert.match(completeHtml, /面板纸领结/)
  assert.match(completeHtml, /仅装饰上方插画，不改变场景猫或获得永久装扮/)
  assert.match(completeHtml, /本次体验/)
  assert.equal((completeHtml.match(/data-cat-growth-summary=/g) ?? []).length, 3, 'the visit summary lists pet, play and feed once each')
  assert.match(completeHtml, /data-cat-growth-play="wand"[^>]*>逗猫棒 · 本次已发生/)
  assert.match(completeHtml, /data-cat-growth-play="yarn"[^>]*>毛线球 · 本次已发生/)
  assert.match(completeHtml, /data-cat-growth-play="memory"[^>]*>完整翻牌胜局 · 本次已发生/)
  assert.match(completeHtml, /<details class="play-details"><summary>玩耍方式与记录 · 本次已体验，无需补玩<\/summary>/)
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
  assert.match(previewHtml, /本次熟悉等级 0\/3 · 慢慢认识/)
  assert.match(previewHtml, /面板纸领结 · 3级解锁/)
  assert.doesNotMatch(previewHtml, /data-growth-bow=/)
  assert.equal((previewHtml.match(/data-cat-growth-summary=/g) ?? []).length, 3)
  for (const kind of ['wand', 'yarn', 'memory']) assert.match(previewHtml, new RegExp(`data-cat-growth-play="${kind}"[^>]*>.*本次未发生`))
  assert.match(previewHtml, /任选一次：体验毛线球、逗猫棒，或完整赢一局翻牌/)
  assert.match(previewHtml, /不要求赢游戏/)
  assert.match(previewHtml, /<details class="play-details"><summary>玩耍方式与记录 · 任选一种，不要求赢游戏<\/summary>/)
  assert.match(previewHtml, /本次陪伴：慢慢认识 · 场景暂不可互动，已有体验仍在；恢复后可以继续。/)
  assert.equal((previewHtml.match(/场景暂不可互动，已有体验仍在；恢复后可以继续。/g) ?? []).length, 1, 'paused guidance is announced only once')
  assert.doesNotMatch(previewHtml, /<input|<progress/)
  assert.equal(emptyVisit.getState(), emptyState, 'previewing and opening the compiled panel never record progress')
  assert.equal(visit.getState(), completedSnapshot)
})

test('visit summary heading shows the canonical unique-condition count without inventing play requirements', async () => {
  for (const [state, expected] of [
    [fresh(), '本次体验 · 已体验 0/3 项'],
    [{ ...fresh(), care: ['cat'] }, '本次体验 · 已体验 1/3 项'],
    [{ ...fresh(), care: ['cat', 'wand', 'yarn'], memoryWon: true }, '本次体验 · 已体验 2/3 项'],
    [{ ...fresh(), care: ['cat', 'feed'], memoryWon: true }, '本次体验 · 已体验 3/3 项'],
    [null, '本次体验 · 已体验 0/3 项'],
  ]) {
    const before = JSON.stringify(state)
    const html = await renderToString(vue.createSSRApp(CompiledPanel, { state, active: true }))
    assert.match(html, new RegExp(`<h4 id="[^"]+">${expected}</h4>`))
    const canonical = growth.catGrowthVisitSummary(state)
    assert.equal(canonical.conditions.filter(condition => condition.completed).length,
      Number(expected.match(/已体验 (\d)\/3/)?.[1]))
    assert.equal(JSON.stringify(state), before, 'count is a read-only projection of the canonical summary')
  }
})

test('play disclosure summary reflects the canonical optional play condition', async () => {
  for (const [state, expected] of [
    [fresh(), '任选一种，不要求赢游戏'],
    [{ ...fresh(), care: ['wand'] }, '本次已体验，无需补玩'],
    [{ ...fresh(), care: ['yarn'] }, '本次已体验，无需补玩'],
    [{ ...fresh(), memoryWon: true }, '本次已体验，无需补玩'],
  ]) {
    const before = JSON.stringify(state)
    const html = await renderToString(vue.createSSRApp(CompiledPanel, { state, active: true }))
    assert.match(html, new RegExp(`<summary>玩耍方式与记录 · ${expected}</summary>`))
    assert.match(html, /毛线球、逗猫棒、完整翻牌胜局任选一种，就算体验过玩耍；不要求赢游戏。/)
    assert.match(html, /仅本次页面访问保留/)
    assert.equal(JSON.stringify(state), before, 'read-only summary does not mutate canonical visit state')
  }
})

test('rendered next-stage details show only missing conditions or an honest done message', async () => {
  for (const [state, stage, missing] of [
    [fresh(), '初次靠近', ['pet']],
    [{ ...fresh(), care: ['cat', 'feed'] }, '一起玩过', ['play']],
    [{ ...fresh(), care: ['cat', 'yarn'] }, '安心相伴', ['feed']],
    [{ ...fresh(), care: ['cat', 'feed', 'wand'] }, null, []],
    [null, '初次靠近', ['pet']],
  ]) {
    const html = await renderToString(vue.createSSRApp(CompiledPanel, { state, active: false }))
    const guide = html.match(/<details class="play-details" data-cat-growth-next>[\s\S]*?<\/details>/)?.[0]
    assert.ok(guide)
    assert.deepEqual([...guide.matchAll(/data-cat-growth-missing="([^"]+)"/g)].map(match => match[1]), missing)
    if (stage) {
      const canonical = growth.catGrowthNextStageGuide(state).stage
      assert.match(guide, new RegExp(`<summary>下一阶段：${stage} · 已满足 ${canonical.satisfiedConditions.length}/${canonical.conditions.length} 项条件 · 还可体验：${canonical.missingConditions.map(item => item.label).join('、')}（恢复场景后可继续）</summary>`))
      assert.match(guide, /这里只提供指引，不会记录完成/)
    } else {
      assert.match(guide, /<summary>本次阶段已全部体验<\/summary>/)
      assert.match(guide, /没有待补条件.*无需重复互动或补玩游戏/)
      assert.doesNotMatch(guide, /下一阶段|还可体验/)
    }
    if (missing.includes('play')) assert.match(guide, /玩耍任选一种，不要求赢游戏/)
    assert.doesNotMatch(guide, /<button|<input|<progress|\son\w+=/)
  }
})

test('rendered milestone details retain satisfied and missing unique conditions, including inactive and done states', async () => {
  for (const [state, expected] of [
    [fresh(), [[0, '暂无', 1, '摸摸麦麦'], [0, '暂无', 2, '摸摸麦麦、一起玩'], [0, '暂无', 3, '摸摸麦麦、一起玩、喂食']]],
    [{ ...fresh(), care: ['feed', 'yarn'] }, [[0, '暂无', 1, '摸摸麦麦'], [1, '一起玩', 1, '摸摸麦麦'], [2, '一起玩、喂食', 1, '摸摸麦麦']]],
    [{ ...fresh(), care: ['cat', 'feed'] }, [[1, '摸摸麦麦', 0], [1, '摸摸麦麦', 1, '一起玩'], [2, '摸摸麦麦、喂食', 1, '一起玩']]],
    [{ ...fresh(), care: ['cat', 'feed', 'wand'] }, [[1, '摸摸麦麦', 0], [2, '摸摸麦麦、一起玩', 0], [3, '摸摸麦麦、一起玩、喂食', 0]]],
    [null, [[0, '暂无', 1, '摸摸麦麦'], [0, '暂无', 2, '摸摸麦麦、一起玩'], [0, '暂无', 3, '摸摸麦麦、一起玩、喂食']]],
  ]) {
    for (const active of [true, false]) {
      const before = JSON.stringify(state)
      const html = await renderToString(vue.createSSRApp(CompiledPanel, { state, active }))
      const summaries = [...html.matchAll(/<p id="([^"]+)" data-cat-growth-remaining="([^"]+)">([\s\S]*?)<\/p>/g)]
      assert.deepEqual(summaries.map(match => match[2]), ['hello', 'playmate', 'companion'])
      summaries.forEach((match, index) => {
        const text = match[3].replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()
        const [satisfied, labels, missing, remaining] = expected[index]
        assert.match(text, new RegExp(`已满足 ${satisfied} 项：${labels}；`))
        if (missing) {
          assert.match(text, new RegExp(`${active ? '还可体验' : '恢复场景后还可体验'} ${missing} 项：${remaining}。`))
          assert.doesNotMatch(text, /没有待补条件/)
        } else {
          assert.match(text, /没有待补条件，无需重复体验/)
          assert.doesNotMatch(text, /还可体验/)
        }
      })
      const list = html.match(/<ol\b[^>]*>[\s\S]*?<\/ol>/)?.[0]
      assert.equal((list?.match(/data-cat-growth-remaining=/g) ?? []).length, 3, 'summaries stay in the original milestone list')
      for (const match of summaries) {
        assert.match(list, new RegExp(`<ul[^>]*aria-describedby="${match[1]}"`), 'stage list references its own live remaining summary')
        assert.equal((html.match(new RegExp(`id="${match[1]}"`, 'g')) ?? []).length, 1)
      }
      assert.doesNotMatch(list, /<button|<input|<progress|\son\w+=/)
      assert.equal(JSON.stringify(state), before)
    }
  }
})

function createGrowthRenderer() {
  const node = (type, text = '') => ({ type, text, children: [], props: {}, parent: null })
  const renderer = vue.createRenderer({
    createElement: type => node(type), createText: text => node('#text', text), createComment: text => node('#comment', text),
    setText: (target, text) => { target.text = text },
    setElementText: (target, text) => { target.text = text; target.children = [] },
    patchProp: (target, key, _old, value) => { target.props[key] = value },
    parentNode: target => target.parent,
    nextSibling: target => target.parent?.children[target.parent.children.indexOf(target) + 1] ?? null,
    insert(target, parent, anchor = null) {
      if (target.parent) target.parent.children.splice(target.parent.children.indexOf(target), 1)
      const index = anchor ? parent.children.indexOf(anchor) : parent.children.length
      parent.children.splice(index, 0, target)
      target.parent = parent
    },
    remove(target) { target.parent.children.splice(target.parent.children.indexOf(target), 1); target.parent = null },
  })
  return { node, renderer }
}

test('mounted milestone summaries and guide react to parent snapshots without recording care', async () => {
  const { node, renderer } = createGrowthRenderer()
  const visit = growth.createCatGrowthVisit(), accept = visit.beginScene()
  const props = vue.reactive({ state: visit.getState(), active: true })
  const root = node('root'), app = renderer.createApp({ render: () => vue.h(CompiledPanel, props) })
  const all = target => [target, ...target.children.flatMap(all)]
  const text = target => target.text + target.children.map(text).join('')
  const guide = () => all(root).find(target => 'data-cat-growth-next' in target.props)
  const remaining = id => all(root).find(target => target.props['data-cat-growth-remaining'] === id)
  const assertReadOnly = () => {
    assert.equal(all(root).some(target => Object.keys(target.props).some(key => /^on[A-Z]/.test(key) && !(key === 'onClick' && (target.props['data-growth-bow-toggle'] !== undefined || target.props['data-growth-greet'] !== undefined) || (key === 'onCompositionstart' || key === 'onCompositionend') && target.props['data-growth-greet'] !== undefined))), false)
    assert.equal(all(root).some(target => ['input', 'progress'].includes(target.type)), false)
  }
  app.mount(root)
  assert.match(text(guide()), /下一阶段：初次靠近/)
  assert.match(text(remaining('companion')), /已满足 0 项：暂无；\s*还可体验 3 项：摸摸麦麦、一起玩、喂食/)
  assertReadOnly()
  const snapshot = visit.getState()
  guide().props.open = true
  await vue.nextTick()
  assert.equal(visit.getState(), snapshot)
  assert.equal(all(guide()).some(target => Object.keys(target.props).some(key => /^on[A-Z]/.test(key) && !(key === 'onClick' && (target.props['data-growth-bow-toggle'] !== undefined || target.props['data-growth-greet'] !== undefined) || (key === 'onCompositionstart' || key === 'onCompositionend') && target.props['data-growth-greet'] !== undefined))), false)

  accept(completed('cat', 1))
  props.state = visit.getState()
  await vue.nextTick()
  assert.match(text(guide()), /下一阶段：一起玩过/)
  assert.match(text(remaining('hello')), /已满足 1 项：摸摸麦麦；\s*没有待补条件/)
  assert.match(text(remaining('playmate')), /已满足 1 项：摸摸麦麦；\s*还可体验 1 项：一起玩/)
  assert.match(text(remaining('companion')), /还可体验 2 项：一起玩、喂食/)
  assert.deepEqual(all(guide()).flatMap(target => target.props['data-cat-growth-missing'] ?? []), ['play'])
  accept(completed('wand', 2))
  props.state = visit.getState()
  props.active = false
  await vue.nextTick()
  assert.match(text(guide()), /下一阶段：安心相伴/)
  assert.match(text(remaining('playmate')), /已满足 2 项：摸摸麦麦、一起玩；\s*没有待补条件/)
  assert.match(text(remaining('companion')), /已满足 2 项：摸摸麦麦、一起玩；\s*恢复场景后还可体验 1 项：喂食/)
  assert.deepEqual(all(guide()).flatMap(target => target.props['data-cat-growth-missing'] ?? []), ['feed'])
  const inactive = visit.getState()
  guide().props.open = false
  await vue.nextTick()
  assert.equal(visit.getState(), inactive, 'closing details while inactive grants no completion')
  assertReadOnly()
  props.active = true
  await vue.nextTick()
  assert.match(text(remaining('companion')), /还可体验 1 项：喂食/)
  assert.doesNotMatch(text(remaining('companion')), /恢复场景后/)
  assert.equal(visit.getState(), inactive, 'resuming only changes guidance')
  accept(completed('feed', 3))
  props.state = visit.getState()
  await vue.nextTick()
  assert.match(text(guide()), /本次阶段已全部体验.*没有待补条件/)
  assert.equal(visit.getState().memoryWon, false)
  assert.deepEqual(all(guide()).flatMap(target => target.props['data-cat-growth-missing'] ?? []), [])
  const done = visit.getState()
  for (const id of ['hello', 'playmate', 'companion']) {
    assert.match(text(remaining(id)), /没有待补条件，无需重复体验/)
    assert.doesNotMatch(text(remaining(id)), /还可体验/)
  }
  props.active = false
  await vue.nextTick()
  assert.match(text(remaining('companion')), /已满足 3 项：摸摸麦麦、一起玩、喂食；\s*没有待补条件/)
  assert.equal(visit.getState(), done)
  props.state = null
  await vue.nextTick()
  assert.match(text(remaining('companion')), /已满足 0 项：暂无；\s*恢复场景后还可体验 3 项/)
  assertReadOnly()
  app.unmount()
  assert.equal(visit.getState(), done, 'view teardown does not dispose the parent controller')
})

test('growth stair meters render exact canonical condition segments for all snapshots without simulating a time history', async () => {
  const { node, renderer } = createGrowthRenderer()
  const props = vue.reactive({ state: fresh(), active: true })
  const root = node('root'), app = renderer.createApp({ render: () => vue.h(CompiledPanel, props) })
  const all = target => [target, ...target.children.flatMap(all)]
  app.mount(root)
  try {
    for (let mask = 0; mask < 32; mask++) {
      const state = Object.freeze({ version: 1,
        care: Object.freeze(growth.CAT_GROWTH_CARE.filter((_, index) => mask & (1 << index))), memoryWon: !!(mask & 16) })
      props.state = state
      for (const active of [true, false]) {
        props.active = active
        await vue.nextTick()
        const meters = all(root).filter(target => target.props['data-growth-meter'])
        const stages = growth.catGrowthMilestones(state)
        assert.deepEqual(meters.map(target => target.props['data-growth-meter']), stages.map(stage => stage.id))
        meters.forEach((meter, index) => {
          const stage = stages[index]
          assert.equal(meter.props.role, 'meter')
          assert.equal(meter.props['aria-valuenow'], stage.satisfiedConditions.length)
          assert.equal(meter.props['aria-valuemax'], stage.conditions.length)
          const steps = all(meter).filter(target => target.props['data-meter-condition'])
          assert.deepEqual(steps.map(step => [step.props['data-meter-condition'], step.props['data-met']]),
            stage.conditions.map(condition => [condition.id, condition.completed]))
          steps.forEach((step, i) => {
            assert.equal(step.props.title, `${stage.conditions[i].label}：${stage.conditions[i].completed ? '本次已体验' : '本次尚未体验'}`)
            assert.equal(all(step).find(target => target.type === 'path').props.d,
              stage.conditions[i].completed ? 'm3 8 3 3 7-7' : 'M4 8h8')
          })
        })
        assert.equal(all(root).some(target => Object.keys(target.props).some(key => /^on[A-Z]/.test(key) && !(key === 'onClick' && (target.props['data-growth-bow-toggle'] !== undefined || target.props['data-growth-greet'] !== undefined) || (key === 'onCompositionstart' || key === 'onCompositionend') && target.props['data-growth-greet'] !== undefined))), false)
        assert.equal(props.state, state)
      }
    }
    props.state = null
    await vue.nextTick()
    assert.ok(all(root).filter(target => target.props['data-growth-meter']).every(meter => meter.props['aria-valuenow'] === 0))
  } finally { app.unmount() }
  assert.match(source, /不是时间曲线或真实亲密度测量/)
  assert.match(descriptor.styles[0].content, /stage-meter-step\.is-met/)
  assert.match(descriptor.styles[0].content, /border: 1px dashed/)
  assert.doesNotMatch(source, /Date\(|Date\.now|setTimeout|setInterval|localStorage|sessionStorage|fetch\(/)
})

test('next-stage counts partition unique requirements across all 32 snapshots, not play alternatives', () => {
  let checked = 0
  for (let mask = 0; mask < 32; mask++) {
    const state = Object.freeze({ version: 1,
      care: Object.freeze(growth.CAT_GROWTH_CARE.filter((_, index) => mask & (1 << index))), memoryWon: !!(mask & 16) })
    const before = JSON.stringify(state)
    const pet = !!(mask & 1), feed = !!(mask & 2), play = !!(mask & 28)
    const guide = growth.catGrowthNextStageGuide(state)
    const expectedIds = !pet ? ['pet'] : !play ? ['pet', 'play'] : !feed ? ['pet', 'play', 'feed'] : []
    const done = { pet, feed, play }
    if (guide.stage) {
      const { conditions, satisfiedConditions, missingConditions } = guide.stage
      assert.deepEqual(conditions.map(item => item.id), expectedIds)
      assert.deepEqual(satisfiedConditions.map(item => item.id), expectedIds.filter(id => done[id]))
      assert.deepEqual(missingConditions.map(item => item.id), expectedIds.filter(id => !done[id]))
      assert.equal(satisfiedConditions.length + missingConditions.length, conditions.length)
      assert.equal(guide.missingConditions, missingConditions, 'reuse the existing guide partition')
      assert.equal(new Set([...satisfiedConditions, ...missingConditions].map(item => item.id)).size, conditions.length)
      for (const item of [...satisfiedConditions, ...missingConditions]) assert.ok(conditions.includes(item))
    } else {
      assert.ok(pet && feed && play)
      assert.deepEqual(guide.missingConditions, [])
    }
    assert.equal(JSON.stringify(state), before)
    checked++
  }
  assert.equal(checked, 32)
})

test('next-stage guide has no ordering requirement for all three sufficient play routes', () => {
  const permutations = items => items.length ? items.flatMap((item, index) =>
    permutations(items.filter((_, other) => other !== index)).map(rest => [item, ...rest])) : [[]]
  let checked = 0
  for (const play of ['wand', 'yarn', 'memory']) {
    for (const order of permutations(['cat', 'feed', play])) {
      const visit = growth.createCatGrowthVisit(), accept = visit.beginScene()
      order.forEach((kind, index) => kind === 'memory' ? visit.recordMemoryWin(kind) : accept(completed(kind, index + 1)))
      const state = visit.getState(), guide = growth.catGrowthNextStageGuide(state)
      assert.equal(guide.stage, null)
      assert.deepEqual(guide.missingConditions, [])
      assert.equal(growth.catGrowthMilestones(state)[2].satisfiedConditions.length, 3)
      assert.equal(state.memoryWon, play === 'memory', 'toys never require a game')
      assert.equal(state.care.includes('wand'), play === 'wand')
      assert.equal(state.care.includes('yarn'), play === 'yarn')
      assert.equal(visit.getState(), state)
      checked++
    }
  }
  assert.equal(checked, 18)
  assert.doesNotMatch(growth.catGrowthMilestones(fresh())[1].description, /摸摸麦麦后/)
  assert.match(growth.catGrowthMilestones(fresh())[1].description, /任选.*一种.*顺序不限/)
})

test('mounted next-stage counts react across 32 combinations, malformed snapshots, inactivity and done empty state', async () => {
  const invalid = [null, undefined, false, 1, 'cat', [], {}, { ...fresh(), version: 2 },
    { ...fresh(), care: null }, { ...fresh(), care: 'cat' },
    { ...fresh(), care: ['cat', 'feed', 'visitor'], memoryWon: true },
    { ...fresh(), care: ['cat', 'cat'], memoryWon: true },
    { ...fresh(), care: Array(5).fill('cat'), memoryWon: true },
    { ...fresh(), care: ['cat', , 'feed'], memoryWon: true },
    { ...fresh(), care: ['cat', 'feed', 'wand'], memoryWon: 1 }]
  const { node, renderer } = createGrowthRenderer()
  const props = vue.reactive({ state: fresh(), active: true })
  const root = node('root'), app = renderer.createApp({ render: () => vue.h(CompiledPanel, props) })
  const all = target => [target, ...target.children.flatMap(all)]
  const text = target => target.text + target.children.map(text).join('')
  const labels = { pet: '摸摸麦麦', play: '一起玩', feed: '喂食' }
  const snapshots = Array.from({ length: 32 }, (_, mask) => Object.freeze({ version: 1,
    care: Object.freeze(growth.CAT_GROWTH_CARE.filter((_, index) => mask & (1 << index))), memoryWon: !!(mask & 16) }))
  app.mount(root)
  try {
    // Return from all-done to invalid/empty snapshots in the same mounted instance.
    for (const [index, state] of [...snapshots, ...invalid].entries()) {
      const before = JSON.stringify(state)
      const pet = index < 32 && !!(index & 1), feed = index < 32 && !!(index & 2), play = index < 32 && !!(index & 28)
      const expected = !pet ? ['pet'] : !play ? ['pet', 'play'] : !feed ? ['pet', 'play', 'feed'] : []
      const done = { pet, feed, play }
      const satisfied = expected.filter(id => done[id]), missing = expected.filter(id => !done[id])
      props.state = state
      for (const active of [true, false]) {
        props.active = active
        await vue.nextTick()
        const guides = all(root).filter(target => 'data-cat-growth-next' in target.props)
        assert.equal(guides.length, 1, 'extend the existing guide, never duplicate the panel')
        const guide = guides[0], content = text(guide).replace(/\s+/g, ' ')
        const lists = all(guide).filter(target => target.type === 'ul')
        assert.equal(lists.length, missing.length ? 1 : 0)
        assert.deepEqual(all(guide).flatMap(target => target.props['data-cat-growth-missing'] ?? []), missing)
        if (expected.length) {
          const stageTitle = ['初次靠近', '一起玩过', '安心相伴'][expected.length - 1]
          assert.equal(lists[0].props['aria-label'], `「${stageTitle}」待补体验条件`)
          assert.match(content, new RegExp(`已满足 ${satisfied.length} 项：${satisfied.map(id => labels[id]).join('、') || '暂无'}；还余 ${missing.length} 项。`))
          assert.match(content, /按去重后的体验条件计算/)
          assert.match(content, /玩耍任选一种，不要求赢游戏；三选一只计一项，不逐项必做，体验顺序不限/)
          assert.match(content, /这里只提供指引，不会记录完成，也无需重复已满足的条件/)
          assert.doesNotMatch(content, /本次阶段已全部体验/)
        } else {
          assert.match(content, /本次阶段已全部体验.*三个阶段已全部体验，没有待补条件.*无需重复互动或补玩游戏/)
          assert.doesNotMatch(content, /下一阶段|已满足|还余|还可体验/)
        }
        assert.equal(all(root).some(target => ['input', 'progress'].includes(target.type)), false)
        assert.equal(all(root).some(target => Object.keys(target.props).some(key => /^on[A-Z]/.test(key) && !(key === 'onClick' && (target.props['data-growth-bow-toggle'] !== undefined || target.props['data-growth-greet'] !== undefined) || (key === 'onCompositionstart' || key === 'onCompositionend') && target.props['data-growth-greet'] !== undefined))), false)
        assert.equal(JSON.stringify(state), before, 'rendering, pausing and resuming are read-only')
      }
    }
  } finally {
    app.unmount()
  }
  assert.equal(snapshots.length, 32)
  assert.equal(invalid.length, 15)
})

test('all-stage comparison shares canonical conditions at every prefix of each optional play order', () => {
  const permutations = items => items.length ? items.flatMap((item, index) =>
    permutations(items.filter((_, other) => other !== index)).map(rest => [item, ...rest])) : [[]]
  const requirements = [['pet'], ['pet', 'play'], ['pet', 'play', 'feed']]
  let checked = 0
  for (const play of ['wand', 'yarn', 'memory']) {
    for (const order of permutations(['cat', 'feed', play])) {
      const visit = growth.createCatGrowthVisit(), accept = visit.beginScene()
      const done = { pet: false, play: false, feed: false }
      for (let prefix = 0; prefix <= order.length; prefix++) {
        if (prefix) {
          const kind = order[prefix - 1]
          if (kind === 'memory') visit.recordMemoryWin(kind)
          else accept(completed(kind, prefix))
          done[kind === 'cat' ? 'pet' : kind === 'feed' ? 'feed' : 'play'] = true
        }
        const snapshot = visit.getState(), before = JSON.stringify(snapshot)
        const stages = growth.catGrowthMilestones(snapshot)
        const canonical = new Map(stages[2].conditions.map(condition => [condition.id, condition]))
        stages.forEach((stage, index) => {
          assert.deepEqual(stage.conditions.map(condition => condition.id), requirements[index])
          assert.deepEqual(stage.satisfiedConditions.map(condition => condition.id), requirements[index].filter(id => done[id]))
          assert.deepEqual(stage.missingConditions.map(condition => condition.id), requirements[index].filter(id => !done[id]))
          assert.equal(stage.unlocked, requirements[index].every(id => done[id]))
          for (const condition of stage.conditions) {
            assert.equal(condition, canonical.get(condition.id), 'all stages share one canonical condition, not separate progress')
            assert.ok(Object.isFrozen(condition))
          }
        })
        assert.equal(visit.getState(), snapshot)
        assert.equal(JSON.stringify(snapshot), before)
        checked++
      }
    }
  }
  assert.equal(checked, 72, 'out-of-order partial experience is compared too, not only final completion')
})

test('mounted all-stage comparisons stay compact and reactive, fail closed and never emit or mutate when browsed', async () => {
  const { node, renderer } = createGrowthRenderer()
  const props = vue.reactive({ state: fresh(), active: true })
  const root = node('root'), app = renderer.createApp({ render: () => vue.h(CompiledPanel, props) })
  const all = target => [target, ...target.children.flatMap(all)]
  const text = target => target.text + target.children.map(text).join('')
  const requirements = [['pet'], ['pet', 'play'], ['pet', 'play', 'feed']]
  const ids = ['hello', 'playmate', 'companion']
  const labels = { pet: '摸摸麦麦', play: '一起玩', feed: '喂食' }
  const snapshots = Array.from({ length: 32 }, (_, mask) => Object.freeze({ version: 1,
    care: Object.freeze(growth.CAT_GROWTH_CARE.filter((_, index) => mask & (1 << index))), memoryWon: !!(mask & 16) }))
  const invalid = [null, { ...fresh(), version: 2 }, { ...fresh(), care: ['cat', 'cat'], memoryWon: true },
    { ...fresh(), care: ['cat', 'feed', 'visitor'], memoryWon: true },
    { ...fresh(), care: ['cat', , 'feed'], memoryWon: true },
    { ...fresh(), care: ['cat', 'feed', 'wand'], memoryWon: 1 }]
  app.mount(root)
  try {
    for (const [index, state] of [...snapshots, ...invalid].entries()) {
      const before = JSON.stringify(state)
      const done = { pet: index < 32 && !!(index & 1), play: index < 32 && !!(index & 28), feed: index < 32 && !!(index & 2) }
      props.state = state
      for (const active of [true, false]) {
        props.active = active
        await vue.nextTick()
        const comparisons = all(root).filter(target => 'data-cat-growth-comparison' in target.props)
        assert.deepEqual(comparisons.map(target => target.props['data-cat-growth-comparison']), ids)
        for (const [stageIndex, comparison] of comparisons.entries()) {
          assert.equal(comparison.type, 'details', 'use native disclosure, no additional controls or selection state')
          const stageCard = comparison.parent
          const expectedStatus = requirements[stageIndex].every(id => done[id]) ? 'done'
            : stageIndex === requirements.findIndex(ids => !ids.every(id => done[id])) ? 'next' : 'later'
          assert.equal(stageCard.props['data-stage-status'], expectedStatus)
          assert.ok(stageCard.props.class.split(' ').includes(`stage-card--${expectedStatus}`))
          const visualState = all(comparison).find(target => 'data-stage-state' in target.props)
          assert.equal(visualState.props['data-stage-state'], expectedStatus)
          assert.equal(text(visualState), { done: '已体验', next: '下一阶段', later: '后续阶段' }[expectedStatus])
          const artwork = all(comparison).filter(target => target.props['data-stage-art'])
          assert.equal(artwork.length, 1)
          assert.equal(artwork[0].props['aria-hidden'], 'true')
          assert.equal(artwork[0].props.focusable, 'false')
          assert.equal(artwork[0].props.stroke, 'currentColor')
          assert.equal(artwork[0].props.fill, 'none')
          assert.ok(artwork[0].children.find(target => target.type === 'path').props.d.length > 50)
          const satisfied = requirements[stageIndex].filter(id => done[id]).length
          const stageSummary = comparison.children.find(target => target.type === 'summary')
          const stageTitle = ['初次靠近', '一起玩过', '安心相伴'][stageIndex]
          assert.equal(text(stageSummary),
            `${stageTitle} · ${satisfied === requirements[stageIndex].length ? '已体验' : stageIndex === requirements.findIndex(ids => !ids.every(id => done[id])) ? '下一阶段' : '后续阶段'} · 已满足 ${satisfied}/${requirements[stageIndex].length} 项条件 · 逐项对照（体验顺序不限）`)
          assert.ok(stageSummary.props.id)
          assert.equal(comparison.props['aria-labelledby'], stageSummary.props.id)
          assert.equal(all(root).filter(target => target.props.id === stageSummary.props.id).length, 1)
          assert.ok(stageSummary.props.id.endsWith(`-${ids[stageIndex]}-title`))
          const remaining = all(comparison).filter(target => target.props['data-cat-growth-remaining'] === ids[stageIndex])
          assert.equal(remaining.length, 1, 'verbose remaining guidance stays inside its own disclosure')
          const missing = requirements[stageIndex].filter(id => !done[id])
          if (missing.length) {
            assert.match(text(remaining[0]), new RegExp(`${active ? '还可体验' : '恢复场景后还可体验'} ${missing.length} 项：${missing.map(id => labels[id]).join('、')}`))
          } else assert.match(text(remaining[0]), /没有待补条件，无需重复体验/)
          const conditions = all(comparison).filter(target => 'data-cat-growth-condition' in target.props)
          assert.deepEqual(conditions.map(target => target.props['data-cat-growth-condition']), requirements[stageIndex])
          const remainingId = remaining[0].props.id
          assert.ok(remainingId)
          assert.equal(all(root).filter(target => target.props.id === remainingId).length, 1)
          assert.equal(conditions[0].parent.props['aria-describedby'], remainingId,
            'each stage condition list references its own current satisfied/remaining summary')
          assert.equal(remainingId, `${all(root).find(target => target.type === 'section' && target.props['data-cat-growth'] !== undefined).children.find(target => target.type === 'h3').props.id}-${ids[stageIndex]}-remaining`)
          for (const condition of conditions) {
            const id = condition.props['data-cat-growth-condition']
            assert.ok(text(condition).includes(`${labels[id]} · ${done[id] ? '已完成' : '还可体验'}`))
            if (id === 'play' && !done.play) assert.match(text(condition), /任选一次：体验毛线球、逗猫棒，或完整赢一局翻牌/)
          }
          // Native open/close only changes disclosure visibility, never view state or care.
          for (const open of [true, false]) {
            comparison.props.open = open
            await vue.nextTick()
            assert.equal(vue.toRaw(props.state), state)
            assert.equal(JSON.stringify(state), before)
            assert.ok(!app._instance.subTree.component.emitted, 'browsing has no component events')
          }
        }
        assert.equal(all(root).some(target => Object.keys(target.props).some(key => /^on[A-Z]/.test(key) && !(key === 'onClick' && (target.props['data-growth-bow-toggle'] !== undefined || target.props['data-growth-greet'] !== undefined) || (key === 'onCompositionstart' || key === 'onCompositionend') && target.props['data-growth-greet'] !== undefined))), false)
        assert.equal(all(root).some(target => ['input', 'progress'].includes(target.type)), false)
        assert.match(text(root), /毛线球、逗猫棒、完整翻牌胜局任选一种.*不要求赢游戏/)
      }
    }
  } finally {
    app.unmount()
  }
  assert.equal(snapshots.length, 32)
  assert.equal(invalid.length, 6)
})

test('all-stage comparison disclosures are closed initially and browsing preserves live scene ordering', async () => {
  const visit = growth.createCatGrowthVisit(), stale = visit.beginScene()
  stale(completed('feed', 8))
  const accept = visit.beginScene(), snapshot = visit.getState()
  const { node, renderer } = createGrowthRenderer()
  const root = node('root'), app = renderer.createApp(CompiledPanel, { state: snapshot })
  const all = target => [target, ...target.children.flatMap(all)]
  app.mount(root)
  try {
    const comparisons = all(root).filter(target => 'data-cat-growth-comparison' in target.props)
    assert.equal(comparisons.length, 3)
    for (const [index, comparison] of comparisons.entries()) {
      assert.equal(comparison.props.open, undefined, 'keep detailed explanations out of the compact default list')
      const stage = growth.catGrowthMilestones(snapshot)[index]
      const summary = comparison.children.find(target => target.type === 'summary')
      const text = target => target.text + target.children.map(text).join('')
      assert.equal(text(summary), `${stage.title} · ${index === 0 ? '下一阶段' : '后续阶段'} · 已满足 ${stage.satisfiedConditions.length}/${stage.conditions.length} 项条件 · 逐项对照（体验顺序不限）`)
      assert.deepEqual(comparison.parent.children.filter(target => !target.type.startsWith('#')).map(target => target.type),
        ['details'], 'the visual stage card keeps its artwork, title and status inside the native disclosure trigger')
      const card = comparison.parent
      assert.equal(card.props['data-stage-status'], index === 0 ? 'next' : 'later')
      assert.equal(summary.children.filter(target => target.type === 'svg' && target.props['aria-hidden'] === 'true').length, 1)
      const stageState = all(summary).find(target => target.props['data-stage-state'] !== undefined)
      assert.equal(stageState.props['data-stage-state'], index === 0 ? 'next' : 'later')
      assert.equal(comparison.children.some(target => target.props.class === 'milestone-description'), true)
      assert.equal(comparison.children.some(target => target.props['data-cat-growth-remaining'] === stage.id), true)
      comparison.props.open = true
      await vue.nextTick()
      comparison.props.open = false
      await vue.nextTick()
    }
    assert.equal(visit.getState(), snapshot)
    assert.equal(stale(completed('cat', 9)), false, 'browsing cannot reactivate an old scene')
    assert.equal(accept(completed('cat', 1)), true)
    assert.equal(accept(completed('wand', 1)), false, 'same revision still cannot grant another condition')
    assert.equal(accept(completed('yarn', 2)), true)
    assert.deepEqual(unlocked(visit.getState()), ['hello', 'playmate', 'companion'])
    assert.equal(visit.getState().memoryWon, false, 'no compulsory game')
  } finally {
    app.unmount()
  }
})

test('mounted compact stage counts reset with the parent visit and browsing never accesses storage or network', async () => {
  const names = ['localStorage', 'sessionStorage', 'fetch']
  const previous = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name))
  const accesses = []
  const visit = growth.createCatGrowthVisit(), accept = visit.beginScene()
  const props = vue.shallowReactive({ state: visit.getState(), active: true })
  const { node, renderer } = createGrowthRenderer()
  const root = node('root'), app = renderer.createApp({ render: () => vue.h(CompiledPanel, props) })
  const all = target => [target, ...target.children.flatMap(all)]
  const text = target => target.text + target.children.map(text).join('')
  const comparisons = () => all(root).filter(target => 'data-cat-growth-comparison' in target.props)
  const assertCounts = expected => {
    assert.deepEqual(comparisons().map(target => text(target.children.find(child => child.type === 'summary'))),
      expected.map((count, index) => {
        const { id, title, unlocked } = growth.catGrowthMilestones(props.state)[index]
        const label = unlocked ? '已体验' : id === growth.catGrowthNextStageGuide(props.state).stage?.id ? '下一阶段' : '后续阶段'
        return `${title} · ${label} · 已满足 ${count}/${index + 1} 项条件 · 逐项对照（体验顺序不限）`
      }))
    assert.equal(all(root).some(target => Object.keys(target.props).some(key => /^on[A-Z]/.test(key) && !(key === 'onClick' && (target.props['data-growth-bow-toggle'] !== undefined || target.props['data-growth-greet'] !== undefined) || (key === 'onCompositionstart' || key === 'onCompositionend') && target.props['data-growth-greet'] !== undefined))), false)
    assert.ok(!app._instance.subTree.component.emitted)
  }
  try {
    for (const name of names) Object.defineProperty(globalThis, name, { configurable: true, get() {
      accesses.push(name)
      throw Error(`read-only panel must not access ${name}`)
    } })
    app.mount(root)
    assertCounts([0, 0, 0])
    assert.ok(comparisons().every(target => target.props.open === undefined))
    // Multiple real play alternatives still contribute just one unique condition.
    accept(completed('yarn', 1))
    accept(completed('wand', 2))
    visit.recordMemoryWin('memory')
    props.state = visit.getState()
    await vue.nextTick()
    assertCounts([0, 1, 1])
    accept(completed('feed', 3))
    props.state = visit.getState()
    props.active = false
    await vue.nextTick()
    assertCounts([0, 1, 2])
    const paused = visit.getState()
    for (const comparison of comparisons()) {
      assert.match(text(comparison), /恢复场景后还可体验 1 项：摸摸麦麦/)
      comparison.props.open = true
      await vue.nextTick()
      comparison.props.open = false
      await vue.nextTick()
    }
    assert.equal(visit.getState(), paused, 'disclosure browsing does not change inactive visit progress')
    props.active = true
    await vue.nextTick()
    assertCounts([0, 1, 2])
    assert.doesNotMatch(text(root), /恢复场景后还可体验/)
    accept(completed('cat', 4))
    props.state = visit.getState()
    await vue.nextTick()
    assertCounts([1, 2, 3])
    assert.ok(comparisons().every(target => /没有待补条件，无需重复体验/.test(text(target))))
    assert.match(text(root), /本次阶段已全部体验/)
    assert.equal(all(root).filter(target => 'data-cat-growth-summary' in target.props).length, 3, 'visit summary is preserved')
    visit.dispose()
    props.state = visit.getState()
    props.active = false
    await vue.nextTick()
    assertCounts([0, 0, 0])
    assert.match(text(root), /下一阶段：初次靠近/)
    assert.equal(accept(completed('cat', 5)), false, 'view reset cannot revive a disposed scene stream')
    assert.deepEqual(visit.getState(), fresh())
    app.unmount()
    assert.deepEqual(accesses, [])
    assert.deepEqual(visit.getState(), fresh())
  } finally {
    if (app._instance) app.unmount()
    names.forEach((name, index) => {
      if (previous[index]) Object.defineProperty(globalThis, name, previous[index])
      else delete globalThis[name]
    })
  }
})

test('mounted next-stage summary keeps the title and canonical remaining count across snapshots without browse events', async () => {
  const { node, renderer } = createGrowthRenderer()
  const props = vue.shallowReactive({ state: fresh(), active: true })
  const root = node('root'), app = renderer.createApp({ render: () => vue.h(CompiledPanel, props) })
  const all = target => [target, ...target.children.flatMap(all)]
  const text = target => target.text + target.children.map(text).join('')
  const snapshots = Array.from({ length: 32 }, (_, mask) => Object.freeze({ version: 1,
    care: Object.freeze(growth.CAT_GROWTH_CARE.filter((_, index) => mask & (1 << index))), memoryWon: !!(mask & 16) }))
  app.mount(root)
  try {
    for (const state of [...snapshots, null]) {
      const before = JSON.stringify(state), expected = growth.catGrowthNextStageGuide(state)
      props.state = state
      for (const active of [true, false, true]) {
        props.active = active
        await vue.nextTick()
        const guides = all(root).filter(target => 'data-cat-growth-next' in target.props)
        assert.equal(guides.length, 1)
        const guide = guides[0], summary = guide.children.find(target => target.type === 'summary')
        assert.equal(guide.type, 'details')
        assert.equal(text(summary), expected.stage
          ? `下一阶段：${expected.stage.title} · 已满足 ${expected.stage.satisfiedConditions.length}/${expected.stage.conditions.length} 项条件 · 还可体验：${expected.missingConditions.map(item => item.label).join('、')}${active ? '' : '（恢复场景后可继续）'}`
          : '本次阶段已全部体验')
        if (!expected.stage) {
          assert.match(text(guide), /没有待补条件.*无需重复互动或补玩游戏/)
          assert.doesNotMatch(text(summary), /还余|恢复场景|下一阶段/)
        } else {
          assert.match(text(guide), /玩耍任选一种，不要求赢游戏.*体验顺序不限/)
          assert.deepEqual(all(guide).flatMap(target => target.props['data-cat-growth-missing'] ?? []),
            expected.missingConditions.map(condition => condition.id))
        }
        for (const open of [true, false]) {
          guide.props.open = open
          await vue.nextTick()
          assert.equal(props.state, state)
          assert.equal(JSON.stringify(state), before)
          assert.ok(!app._instance.subTree.component.emitted, 'native disclosure must not emit progress or requests')
          assert.equal(all(root).some(target => Object.keys(target.props).some(key => /^on[A-Z]/.test(key) && !(key === 'onClick' && (target.props['data-growth-bow-toggle'] !== undefined || target.props['data-growth-greet'] !== undefined) || (key === 'onCompositionstart' || key === 'onCompositionend') && target.props['data-growth-greet'] !== undefined))), false)
        }
      }
    }
  } finally {
    app.unmount()
  }
  assert.equal(snapshots.length, 32)
})

test('mounted next-stage summary restores inactive guidance and resets only with the parent visit', async () => {
  const visit = growth.createCatGrowthVisit(), stale = visit.beginScene()
  stale(completed('cat', 8))
  const accept = visit.beginScene()
  const props = vue.shallowReactive({ state: visit.getState(), active: true })
  const { node, renderer } = createGrowthRenderer()
  const root = node('root'), app = renderer.createApp({ render: () => vue.h(CompiledPanel, props) })
  const all = target => [target, ...target.children.flatMap(all)]
  const text = target => target.text + target.children.map(text).join('')
  const guide = () => all(root).find(target => 'data-cat-growth-next' in target.props)
  const assertSummary = expected => {
    assert.equal(text(guide().children.find(target => target.type === 'summary')), expected)
    assert.ok(!app._instance.subTree.component.emitted)
    assert.equal(all(root).some(target => Object.keys(target.props).some(key => /^on[A-Z]/.test(key) && !(key === 'onClick' && (target.props['data-growth-bow-toggle'] !== undefined || target.props['data-growth-greet'] !== undefined) || (key === 'onCompositionstart' || key === 'onCompositionend') && target.props['data-growth-greet'] !== undefined))), false)
  }
  app.mount(root)
  try {
    assert.equal(guide().props.open, undefined, 'summary starts compact, with no new disclosure state')
    assertSummary('下一阶段：一起玩过 · 已满足 1/2 项条件 · 还可体验：一起玩')
    const paused = visit.getState()
    props.active = false
    await vue.nextTick()
    assertSummary('下一阶段：一起玩过 · 已满足 1/2 项条件 · 还可体验：一起玩（恢复场景后可继续）')
    for (const open of [true, false]) {
      guide().props.open = open
      await vue.nextTick()
      assert.equal(visit.getState(), paused)
      assertSummary('下一阶段：一起玩过 · 已满足 1/2 项条件 · 还可体验：一起玩（恢复场景后可继续）')
    }
    props.active = true
    await vue.nextTick()
    assertSummary('下一阶段：一起玩过 · 已满足 1/2 项条件 · 还可体验：一起玩')
    assert.equal(visit.getState(), paused, 'resuming is guidance only, not care')
    assert.equal(stale(completed('feed', 9)), false, 'browsing cannot restore an obsolete scene')
    accept(completed('yarn', 1))
    props.state = visit.getState()
    await vue.nextTick()
    assertSummary('下一阶段：安心相伴 · 已满足 2/3 项条件 · 还可体验：喂食')
    assert.equal(visit.getState().memoryWon, false, 'a toy remains sufficient play without a game')
    accept(completed('feed', 2))
    props.state = visit.getState()
    await vue.nextTick()
    assertSummary('本次阶段已全部体验')
    const done = visit.getState()
    props.active = false
    await vue.nextTick()
    assertSummary('本次阶段已全部体验')
    assert.match(text(guide()), /没有待补条件.*无需重复互动或补玩游戏/)
    assert.equal(visit.getState(), done)
    visit.dispose()
    props.state = visit.getState()
    await vue.nextTick()
    assertSummary('下一阶段：初次靠近 · 已满足 0/1 项条件 · 还可体验：摸摸麦麦（恢复场景后可继续）')
    assert.deepEqual(visit.getState(), fresh())
    assert.equal(accept(completed('cat', 3)), false, 'reset cannot revive the disposed visit')
    const nextVisit = growth.createCatGrowthVisit(), nextSnapshot = nextVisit.getState()
    props.state = nextSnapshot
    props.active = true
    await vue.nextTick()
    assertSummary('下一阶段：初次靠近 · 已满足 0/1 项条件 · 还可体验：摸摸麦麦')
    assert.equal(nextVisit.getState(), nextSnapshot, 'a new parent visit is not advanced by the view')
  } finally {
    app.unmount()
  }
  assert.deepEqual(visit.getState(), fresh())
})

test('mounted next-stage satisfied counts cover canonical stages, invalid state, recovery and optional play without side effects', async () => {
  const { node, renderer } = createGrowthRenderer()
  const props = vue.shallowReactive({ state: fresh(), active: true })
  const root = node('root'), app = renderer.createApp({ render: () => vue.h(CompiledPanel, props) })
  const all = target => [target, ...target.children.flatMap(all)]
  const text = target => target.text + target.children.map(text).join('')
  const guide = () => all(root).find(target => 'data-cat-growth-next' in target.props)
  const summary = () => text(guide().children.find(target => target.type === 'summary'))
  const cases = [
    [fresh(), '下一阶段：初次靠近 · 已满足 0/1 项条件 · 还可体验：摸摸麦麦'],
    [{ ...fresh(), care: ['cat'] }, '下一阶段：一起玩过 · 已满足 1/2 项条件 · 还可体验：一起玩'],
    [{ ...fresh(), care: ['cat', 'yarn'] }, '下一阶段：安心相伴 · 已满足 2/3 项条件 · 还可体验：喂食'],
    [{ ...fresh(), care: ['cat', 'feed', 'wand'] }, '本次阶段已全部体验'],
    [null, '下一阶段：初次靠近 · 已满足 0/1 项条件 · 还可体验：摸摸麦麦'],
  ]
  app.mount(root)
  try {
    for (const [state, expected] of cases) {
      const before = JSON.stringify(state)
      props.state = state
      props.active = true
      await vue.nextTick()
      assert.equal(summary(), expected)
      if (state === cases[0][0]) assert.equal(guide().props.open, undefined, 'next-stage disclosure stays closed by default')
      guide().props.open = true
      await vue.nextTick()
      guide().props.open = false
      await vue.nextTick()
      assert.equal(props.state, state)
      assert.equal(JSON.stringify(state), before)
      assert.ok(!app._instance.subTree.component.emitted, 'browsing the native disclosure emits nothing')
      assert.equal(all(root).some(target => Object.keys(target.props).some(key => /^on[A-Z]/.test(key) && !(key === 'onClick' && (target.props['data-growth-bow-toggle'] !== undefined || target.props['data-growth-greet'] !== undefined) || (key === 'onCompositionstart' || key === 'onCompositionend') && target.props['data-growth-greet'] !== undefined))), false)
    }

    const optionalPlay = Object.freeze({ version: 1, care: Object.freeze(['cat', 'wand', 'yarn']), memoryWon: true })
    props.state = optionalPlay
    await vue.nextTick()
    assert.equal(summary(), '下一阶段：安心相伴 · 已满足 2/3 项条件 · 还可体验：喂食', 'all play alternatives still satisfy one canonical play condition')
    const optionalGuide = growth.catGrowthNextStageGuide(optionalPlay)
    assert.deepEqual(optionalGuide.stage.satisfiedConditions.map(item => item.id), ['pet', 'play'])
    assert.equal(optionalGuide.stage.conditions.length, 3)

    const paused = JSON.stringify(optionalPlay)
    props.active = false
    await vue.nextTick()
    assert.equal(summary(), '下一阶段：安心相伴 · 已满足 2/3 项条件 · 还可体验：喂食（恢复场景后可继续）')
    guide().props.open = true
    await vue.nextTick()
    assert.equal(JSON.stringify(optionalPlay), paused)
    props.active = true
    await vue.nextTick()
    assert.equal(summary(), '下一阶段：安心相伴 · 已满足 2/3 项条件 · 还可体验：喂食')
    assert.equal(JSON.stringify(optionalPlay), paused, 'inactive/recovery guidance never changes progress')
  } finally {
    app.unmount()
  }
})

test('stage overview counts only canonical unlocked milestones and fails closed on invalid snapshots', async () => {
  const cases = [
    [fresh(), 0],
    [{ ...fresh(), care: ['cat'] }, 1],
    [{ ...fresh(), care: ['cat', 'feed', 'yarn'] }, 3],
    [null, 0],
    [{ ...fresh(), version: 2, care: ['cat'] }, 0],
    [{ ...fresh(), care: ['cat', 'cat'] }, 0],
    [{ ...fresh(), care: ['cat', 'visitor'] }, 0],
    [{ ...fresh(), care: ['cat'], memoryWon: 1 }, 0],
    [{ ...fresh(), care: ['cat', , 'feed'] }, 0],
  ]
  for (const [state, expected] of cases) {
    const before = JSON.stringify(state)
    const milestones = growth.catGrowthMilestones(state)
    assert.equal(milestones.filter(item => item.unlocked).length, expected)
    const html = await renderToString(vue.createSSRApp(CompiledPanel, { state, active: true }))
    const overview = html.match(/<p[^>]* data-cat-growth-stage-overview>(.*?)<\/p>/)?.[1]
    assert.equal(overview, `本次阶段概览：已体验 ${expected}/${milestones.length} 个阶段；这里只汇总本次访问状态，不新增进度，也不要求按顺序体验。`)
    assert.equal(milestones.length, 3)
    assert.equal(JSON.stringify(state), before, 'overview is a read-only projection of the canonical milestones')
  }
})

test('live companionship status reflects out-of-order care without counting play routes as separate experiences', async () => {
  const visit = growth.createCatGrowthVisit()
  const accept = visit.beginScene()
  const { node, renderer } = createGrowthRenderer()
  const root = node('root')
  const render = (state, active = true) => {
    renderer.render(vue.h(CompiledPanel, { state, active }), root)
    const status = root.children[0].children.find(child => child.props.role === 'status')
    assert.equal(status.props['aria-live'], 'polite')
    assert.equal(status.props['aria-atomic'], 'true')
    return status.text
  }
  try {
    const initial = '本次陪伴：慢慢认识'
    assert.equal(render(visit.getState()), initial)
    accept(completed('feed', 1))
    assert.equal(render(visit.getState()), `${initial} · 已体验喂食`)
    accept(completed('yarn', 2))
    const partial = `${initial} · 已体验一起玩、喂食`
    assert.equal(render(visit.getState()), partial)
    accept(completed('wand', 3))
    visit.recordMemoryWin('memory')
    const paused = ' · 场景暂不可互动，已有体验仍在；恢复后可以继续。'
    assert.equal(render(visit.getState(), false), partial + paused)
    assert.equal((render(visit.getState(), false).match(/场景暂不可互动，已有体验仍在；恢复后可以继续。/g) ?? []).length, 1)
    assert.equal(render(visit.getState()), partial)
    assert.deepEqual(unlocked(visit.getState()), [])
    accept(completed('cat', 4))
    const full = visit.getState()
    const completeStatus = '本次陪伴：安心相伴 · 已体验摸摸麦麦、一起玩、喂食'
    assert.equal(render(full), completeStatus)
    assert.equal(render(full, false), completeStatus + paused)
    assert.equal(render(full), completeStatus)
    assert.equal(render({ ...full, care: ['cat', 'cat'] }), initial)
    assert.equal(visit.getState(), full)
    visit.dispose()
    assert.equal(render(visit.getState()), initial)
  } finally {
    renderer.render(null, root)
  }
})

test('mounted stage overview follows parent snapshots and active guidance without emitting or recording progress', async () => {
  const { node, renderer } = createGrowthRenderer()
  const props = vue.shallowReactive({ state: fresh(), active: true })
  const root = node('root'), app = renderer.createApp({ render: () => vue.h(CompiledPanel, props) })
  const all = target => [target, ...target.children.flatMap(all)]
  const text = target => target.text + target.children.map(text).join('')
  const overview = () => all(root).find(target => 'data-cat-growth-stage-overview' in target.props)
  const remaining = id => all(root).find(target => target.props['data-cat-growth-remaining'] === id)
  const assertReadOnly = () => {
    assert.equal(all(root).some(target => Object.keys(target.props).some(key => /^on[A-Z]/.test(key) && !(key === 'onClick' && (target.props['data-growth-bow-toggle'] !== undefined || target.props['data-growth-greet'] !== undefined) || (key === 'onCompositionstart' || key === 'onCompositionend') && target.props['data-growth-greet'] !== undefined))), false)
    assert.equal(all(root).some(target => ['input', 'progress'].includes(target.type)), false)
    assert.ok(!app._instance.subTree.component.emitted)
  }
  const assertOverview = count => {
    const heading = all(root).find(target => target.type === 'h4')
    const experiences = all(root).find(target => target.type === 'ul' && target.props['aria-labelledby'] === heading.props.id)
    assert.ok(heading.props.id)
    assert.ok(experiences, 'unique-condition experience list is named by its current heading and count')
    assert.equal(all(root).filter(target => target.props.id === heading.props.id).length, 1)
    assert.equal(text(heading), `本次体验 · 已体验 ${growth.catGrowthVisitSummary(props.state).conditions.filter(item => item.completed).length}/3 项`)
    assert.equal(all(experiences).filter(target => 'data-cat-growth-summary' in target.props).length, 3)
    assert.equal(text(overview()), `本次阶段概览：已体验 ${count}/3 个阶段；这里只汇总本次访问状态，不新增进度，也不要求按顺序体验。`)
    const list = all(root).find(target => target.type === 'ol')
    assert.equal(list.props['aria-label'], '本次陪伴阶段')
    assert.ok(overview().props.id)
    assert.equal(list.props['aria-describedby'], overview().props.id)
    assert.equal(all(root).filter(target => target.props.id === list.props['aria-describedby']).length, 1)
  }
  app.mount(root)
  try {
    assertOverview(0)
    assert.equal(all(root).filter(target => 'data-cat-growth-milestone' in target.props).length, 3)
    assertReadOnly()

    const partial = { ...fresh(), care: ['cat'] }
    props.state = partial
    await vue.nextTick()
    assertOverview(1)
    assert.match(text(all(root).find(target => target.type === 'h4')), /本次体验 · 已体验 1\/3 项/, 'existing unique-condition count stays unchanged')
    assert.match(text(remaining('playmate')), /还可体验 1 项：一起玩/)
    const partialSnapshot = JSON.stringify(partial)
    props.active = false
    await vue.nextTick()
    assertOverview(1)
    assert.match(text(remaining('playmate')), /恢复场景后还可体验 1 项：一起玩/)
    assert.equal(JSON.stringify(partial), partialSnapshot, 'inactive recovery guidance does not change the snapshot')
    assertReadOnly()
    const comparison = all(root).find(target => target.props['data-cat-growth-comparison'] === 'playmate')
    comparison.props.open = true
    await vue.nextTick()
    comparison.props.open = false
    await vue.nextTick()
    assertOverview(1)
    assert.equal(JSON.stringify(partial), partialSnapshot, 'browsing the existing disclosure is read-only')
    assertReadOnly()

    props.state = null
    props.active = true
    await vue.nextTick()
    assertOverview(0)
    const complete = { ...fresh(), care: ['cat', 'feed', 'yarn'] }
    props.state = complete
    await vue.nextTick()
    assertOverview(3)
    assert.match(text(all(root).find(target => target.props['data-cat-growth-next'] !== undefined)), /本次阶段已全部体验/)
    const completeSnapshot = JSON.stringify(complete)
    props.active = false
    await vue.nextTick()
    assertOverview(3)
    assert.equal(JSON.stringify(complete), completeSnapshot)
    assertReadOnly()
  } finally {
    app.unmount()
  }
})

test('each stage keeps its distinct monochrome artwork through completion, reset and reopening', async () => {
  const { node, renderer } = createGrowthRenderer()
  const props = vue.shallowReactive({ state: fresh(), active: true })
  const root = node('root'), app = renderer.createApp({ render: () => vue.h(CompiledPanel, props) })
  const all = target => [target, ...target.children.flatMap(all)]
  const artPaths = () => all(root).filter(target => 'data-cat-growth-milestone' in target.props).map(card => {
    const summary = all(card).find(target => target.type === 'summary')
    assert.equal(all(summary).filter(target => 'data-stage-state' in target.props).length, 1)
    assert.equal(all(summary).filter(target => target.props.class === 'stage-name').length, 1)
    return all(summary).find(target => target.type === 'path').props.d
  })
  app.mount(root)
  try {
    const original = artPaths()
    assert.equal(original.length, 3)
    assert.equal(new Set(original).size, 3, 'each stage has its own illustration, not three copies of a generic badge')
    for (const [state, expected] of [
      [{ ...fresh(), care: ['feed', 'wand', 'yarn'], memoryWon: true }, ['next', 'later', 'later']],
      [{ ...fresh(), care: ['cat', 'feed', 'yarn'] }, ['done', 'done', 'done']],
      [null, ['next', 'later', 'later']],
    ]) {
      props.state = state
      for (const active of [false, true]) {
        props.active = active
        await vue.nextTick()
        assert.deepEqual(artPaths(), original)
        assert.deepEqual(all(root).filter(target => 'data-stage-status' in target.props).map(target => target.props['data-stage-status']), expected)
        assert.equal(all(root).filter(target => target.type === 'details').every(target => target.props.open === undefined), true)
      }
    }
    const html = await renderToString(vue.createSSRApp(CompiledPanel, { state: props.state }))
    const paths = [...html.matchAll(/<path class="stage-subject" d="([^"]+)"/g)].map(match => match[1])
    assert.deepEqual(paths, original, 'reopening uses the same fixed art without loading resources')
    assert.doesNotMatch(html, /<img|<canvas|<progress|<meter|<animate|<image/)
  } finally { app.unmount() }
})

test('all three illustrated settings remain decorative, fixed and reactive only to canonical stage status', async () => {
  const { node, renderer } = createGrowthRenderer()
  const props = vue.shallowReactive({ state: fresh(), active: true })
  const root = node('root'), app = renderer.createApp({ render: () => vue.h(CompiledPanel, props) })
  const all = target => [target, ...target.children.flatMap(all)]
  const settings = new Map()
  app.mount(root)
  try {
    const snapshots = Array.from({ length: 32 }, (_, mask) => Object.freeze({ version: 1,
      care: Object.freeze(growth.CAT_GROWTH_CARE.filter((_, index) => mask & (1 << index))), memoryWon: !!(mask & 16) }))
    for (const state of [...snapshots, null, { ...fresh(), care: ['cat', 'cat'], memoryWon: true }]) {
      const before = JSON.stringify(state)
      props.state = state
      for (const active of [true, false]) {
        props.active = active
        await vue.nextTick()
        const canonical = growth.catGrowthMilestones(state)
        const next = growth.catGrowthNextStageGuide(state).stage?.id
        const cards = all(root).filter(target => 'data-cat-growth-milestone' in target.props)
        assert.equal(cards.length, 3)
        for (const [index, card] of cards.entries()) {
          const stage = canonical[index]
          assert.equal(card.props['data-stage-status'], stage.unlocked ? 'done' : stage.id === next ? 'next' : 'later')
          const disclosure = card.children.find(target => target.type === 'details')
          const summary = disclosure.children.find(target => target.type === 'summary')
          const artwork = summary.children.find(target => target.type === 'svg')
          assert.equal(artwork.props['data-stage-art'], stage.id)
          assert.equal(artwork.props.viewBox, '0 0 64 64')
          assert.equal(artwork.props.width, '64')
          assert.equal(artwork.props.height, '64')
          assert.equal(artwork.props['aria-hidden'], 'true')
          assert.equal(artwork.props.focusable, 'false')
          assert.equal(artwork.props.stroke, 'currentColor')
          assert.equal(artwork.props.fill, 'none')
          assert.equal(artwork.children.length, 2, 'one fixed subject and one stage-specific setting, no scene resources')
          const [subject, setting] = artwork.children
          assert.equal(subject.props.class, 'stage-subject')
          assert.equal(subject.props.transform, 'translate(20 20)', 'original 24-unit artwork stays centered in the 64-unit setting')
          assert.equal(setting.props.class, 'stage-setting')
          assert.ok(setting.props.d.length > 100)
          if (!settings.has(stage.id)) settings.set(stage.id, setting.props.d)
          assert.equal(setting.props.d, settings.get(stage.id), 'the setting never becomes a condition/progress visualization')
          for (const path of artwork.children) {
            assert.equal(path.type, 'path')
            assert.equal(path.props.fill, undefined)
            assert.equal(path.props.stroke, undefined, 'both layers inherit the same monochrome paint')
          }
          disclosure.props.open = !disclosure.props.open
        }
        assert.equal(JSON.stringify(state), before)
        assert.equal(all(root).some(target => Object.keys(target.props).some(key => /^on[A-Z]/.test(key) && !(key === 'onClick' && (target.props['data-growth-bow-toggle'] !== undefined || target.props['data-growth-greet'] !== undefined) || (key === 'onCompositionstart' || key === 'onCompositionend') && target.props['data-growth-greet'] !== undefined))), false)
        assert.ok(!app._instance.subTree.component.emitted)
      }
    }
    assert.equal(new Set(settings.values()).size, 3, 'doorway, yarn trail and resting nook are genuinely different settings')
  } finally { app.unmount() }
})

test('layered stage styling preserves depth, distinct silhouettes and a shrinkable narrow-screen disclosure', () => {
  const style = descriptor.styles[0]
  const result = compileStyle({ source: style.content, filename: filename.pathname, id: 'growth-depth', scoped: false })
  assert.deepEqual(result.errors, [])
  const root = result.rawResult.root
  const rule = (selector, media = null) => {
    const matches = []
    root.walkRules(selector, target => {
      const parentMedia = target.parent.type === 'atrule' ? target.parent.params : null
      if (parentMedia === media) matches.push(target)
    })
    assert.equal(matches.length, 1, `${selector} in ${media ?? 'base styles'}`)
    return Object.fromEntries(matches[0].nodes.filter(target => target.type === 'decl').map(target => [target.prop, target.value]))
  }
  assert.match(rule('.stage-card').background, /linear-gradient/)
  assert.match(rule('.stage-card')['box-shadow'], /inset.*0 4px 12px/)
  assert.equal(rule('.stage-card::before')['pointer-events'], 'none', 'inset rim cannot block native summary interaction')
  assert.equal(rule('.stage-card::before').position, 'absolute')
  assert.equal(rule('.stage-card--later')['border-style'], 'dashed')
  assert.match(rule('.stage-card--done').background, /linear-gradient/)
  assert.match(rule('.stage-card--next').background, /radial-gradient/)
  const silhouettes = ['hello', 'playmate', 'companion'].map(id => rule(`.stage-art[data-stage-art="${id}"]`)['border-radius'])
  assert.equal(new Set(silhouettes).size, 3)
  assert.equal(rule('.stage-setting')['stroke-width'], '1')
  assert.equal(rule('.stage-subject')['stroke-width'], '1.7')
  assert.equal(rule('.stage-details summary::after').rotate, '45deg')
  assert.equal(rule('.stage-details[open] summary::after').rotate, '225deg', 'visible chevron follows native open state without script')
  assert.equal(rule('.stage-details summary::after')['pointer-events'], 'none')
  assert.equal(rule('.stage-content')['min-width'], '0')
  assert.equal(rule('.stage-content').flex, '1')
  assert.equal(rule('.stage-art')['flex'], '0 0 64px')
  const narrowArt = rule('.stage-art', '(max-width: 390px)')
  assert.deepEqual([narrowArt['flex-basis'], narrowArt.width, narrowArt.height], ['48px', '48px', '48px'])
  assert.equal(rule('.stage-details summary', '(max-width: 390px)').gap, '8px')
  assert.equal(rule('.stage-details summary')['min-height'], '44px')
  assert.equal(rule('.stage-card--next .stage-art', '(prefers-reduced-motion: reduce)').filter, 'none')
  assert.equal(rule('.stage-setting', '(forced-colors: active)').opacity, '1')
  assert.equal(rule('.stage-state', '(forced-colors: active)')['border-color'], 'currentColor')
  assert.doesNotMatch(style.content, /url\(|animation\s*:|transition\s*:|@keyframes/, 'depth uses no downloaded asset, timer or motion')
  assert.match(descriptor.scriptSetup.content, /watch\(\(\) => intimacy\.value\.cosmetic/)
  assert.match(descriptor.scriptSetup.content, /event\.isTrusted && props\.active && intimacy\.value\.cosmetic/)
  assert.match(descriptor.scriptSetup.content, /document\.hidden/)
  assert.match(descriptor.scriptSetup.content, /composing\.value/)
  assert.doesNotMatch(descriptor.scriptSetup.content, /setTimeout|requestAnimationFrame/, 'the panel adds no timer or animation loop')
  assert.match(descriptor.template.content, /data-growth-greet[\s\S]*@click="requestGreet"/)
})

test('visit feedback card follows canonical milestones without inventing progress or required actions', async () => {
  const { node, renderer } = createGrowthRenderer()
  const props = vue.shallowReactive({ state: fresh(), active: true })
  const root = node('root'), app = renderer.createApp({ render: () => vue.h(CompiledPanel, props) })
  const all = target => [target, ...target.children.flatMap(all)]
  const text = target => target.text + target.children.map(text).join('')
  const feedback = () => all(root).find(target => 'data-growth-feedback' in target.props)
  app.mount(root)
  try {
    const visit = growth.createCatGrowthVisit(), accept = visit.beginScene()
    const cases = [
      [fresh(), 'hello', '刚刚认识', '从轻轻摸摸开始就好', '01', ['next', 'later', 'later']],
      [{ ...fresh(), care: ['cat'] }, 'playmate', '麦麦记住了这次靠近', '任选一种方式一起玩', '02', ['done', 'next', 'later']],
      [{ ...fresh(), care: ['cat', 'wand'] }, 'companion', '你们已经一起玩过', '不必再赢游戏', '03', ['done', 'done', 'next']],
      [{ ...fresh(), care: ['cat', 'yarn', 'feed'], memoryWon: true }, 'complete', '这一程已经安心相伴', '不必继续收集或重复互动', '✓', ['done', 'done', 'done']],
      [null, 'hello', '刚刚认识', '从轻轻摸摸开始就好', '01', ['next', 'later', 'later']],
    ]
    for (const [state, id, title, message, marker, statuses] of cases) {
      props.state = state
      await vue.nextTick()
      const card = feedback()
      assert.equal(card.props['data-growth-feedback'], id)
      assert.equal(card.props['aria-label'], title)
      assert.match(text(card), new RegExp(title))
      assert.match(text(card), new RegExp(message))
      assert.match(text(card), new RegExp(marker === '✓' ? '✓' : marker))
      assert.deepEqual(all(root).filter(target => 'data-stage-status' in target.props).map(target => target.props['data-stage-status']), statuses)
      assert.equal(all(card).filter(target => target.type === 'svg').length, 1)
      assert.equal(all(card).filter(target => ['button', 'input', 'progress', 'meter'].includes(target.type)).length, 0)
      assert.equal(all(card).some(target => Object.keys(target.props).some(key => /^on[A-Z]/.test(key) && !(key === 'onClick' && (target.props['data-growth-bow-toggle'] !== undefined || target.props['data-growth-greet'] !== undefined) || (key === 'onCompositionstart' || key === 'onCompositionend') && target.props['data-growth-greet'] !== undefined))), false)
    }
    for (let mask = 0; mask < 32; mask++) {
      const state = Object.freeze({ version: 1, care: Object.freeze(growth.CAT_GROWTH_CARE.filter((_, index) => mask & (1 << index))), memoryWon: !!(mask & 16) })
      const before = JSON.stringify(state)
      props.state = state
      await vue.nextTick()
      const stage = growth.catGrowthNextStageGuide(state).stage
      assert.equal(feedback().props['data-growth-feedback'], stage?.id ?? 'complete', 'feedback follows canonical missing stage, including out-of-order care and optional play')
      assert.equal(JSON.stringify(state), before)
    }
    assert.equal(accept(completed('cat', 1)), true)
    props.state = visit.getState()
    await vue.nextTick()
    assert.equal(feedback().props['data-growth-feedback'], 'playmate')
    assert.equal(visit.getState().care.length, 1, 'rendering feedback cannot record extra conditions')
    props.active = false
    await vue.nextTick()
    assert.match(text(all(root).find(target => target.props.role === 'status')), /恢复后可以继续/)
    assert.equal(feedback().props['data-growth-feedback'], 'playmate', 'pause status does not fabricate or erase growth feedback')
    const html = await renderToString(vue.createSSRApp(CompiledPanel, { state: props.state }))
    assert.match(html, /data-growth-feedback="playmate"/)
    assert.doesNotMatch(html, /<img|<canvas|<progress|<meter|<animate|<image/)
  } finally { app.unmount() }
})

test('illustrated experience stamps follow all canonical conditions including out-of-order care and resets', async () => {
  const { node, renderer } = createGrowthRenderer()
  const props = vue.shallowReactive({ state: fresh(), active: true })
  const root = node('root'), app = renderer.createApp({ render: () => vue.h(CompiledPanel, props) })
  const all = target => [target, ...target.children.flatMap(all)]
  const text = target => target.text + target.children.map(text).join('')
  const art = new Map()
  app.mount(root)
  try {
    const states = Array.from({ length: 32 }, (_, mask) => Object.freeze({ version: 1,
      care: Object.freeze(growth.CAT_GROWTH_CARE.filter((_, index) => mask & (1 << index))), memoryWon: !!(mask & 16) }))
    for (const state of [...states, null, { ...fresh(), care: ['cat', 'cat'] }, fresh()]) {
      const before = JSON.stringify(state)
      props.state = state
      for (const active of [true, false]) {
        props.active = active
        await vue.nextTick()
        const stamps = all(root).filter(target => 'data-experience-stamp' in target.props)
        const conditions = growth.catGrowthVisitSummary(state).conditions
        assert.equal(stamps.length, 3)
        stamps.forEach((stamp, index) => {
          const condition = conditions[index]
          assert.equal(stamp.props['data-experience-stamp'], condition.id)
          assert.equal(stamp.props['data-experienced'], condition.completed)
          assert.equal(stamp.props.class.includes('is-experienced'), condition.completed)
          assert.equal(text(stamp), `${condition.label}${condition.completed ? '本次已体验' : '还可体验'}`)
          const svg = stamp.children.find(target => target.type === 'svg')
          assert.equal(svg.props['aria-hidden'], 'true')
          assert.equal(svg.props.stroke, 'currentColor')
          const path = svg.children[0].props.d
          if (art.has(condition.id)) assert.equal(path, art.get(condition.id))
          else art.set(condition.id, path)
          assert.equal(all(stamp).some(target => Object.keys(target.props).some(key => /^on[A-Z]/.test(key) && !(key === 'onClick' && (target.props['data-growth-bow-toggle'] !== undefined || target.props['data-growth-greet'] !== undefined) || (key === 'onCompositionstart' || key === 'onCompositionend') && target.props['data-growth-greet'] !== undefined))), false)
        })
        assert.equal(JSON.stringify(state), before)
        assert.ok(!app._instance.subTree.component.emitted)
      }
    }
    assert.equal(new Set(art.values()).size, 3)
  } finally { app.unmount() }
})

test('stage styles compile with a shrinkable single column, keyboard focus and no motion in reduced mode', () => {
  const style = descriptor.styles[0]
  assert.equal(style.scoped, true)
  const result = compileStyle({ source: style.content, filename: filename.pathname, id: 'cat-growth-style-test', scoped: true })
  assert.deepEqual(result.errors, [])
  assert.match(style.content, /\.stage-rail\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\)/)
  assert.match(style.content, /\.stage-content\s*\{[^}]*min-width: 0/)
  assert.match(style.content, /\.stage-details summary\s*\{[^}]*min-height: 44px/)
  assert.match(style.content, /\.stage-details summary:focus-visible\s*\{[^}]*outline: 2px solid #fff/)
  assert.match(style.content, /@media \(max-width: 390px\)/)
  assert.match(style.content, /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.stage-card--next .stage-art\s*\{\s*filter: none/)
  assert.doesNotMatch(style.content, /animation\s*:|transition\s*:|@keyframes|transform\s*:/, 'stage changes introduce no looping or layout motion')
})

test('template compiles with semantic milestones, polite status and honest visit-only copy', () => {
  const result = compileTemplate({ source: descriptor.template.content, filename: filename.pathname, id: 'cat-growth-test', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(result.errors, [])
  assert.match(source, /:aria-labelledby="headingId"/)
  assert.match(source, /role="status" aria-live="polite" aria-atomic="true"/)
  assert.match(source, /<ol class="stage-rail" aria-label="本次陪伴阶段" :aria-describedby="`\$\{headingId\}-stages`">/)
  assert.match(source, /data-stage-status="row.status"/)
  assert.match(source, /stageArt\[row.item.id\]/)
  assert.match(source, /@media \(prefers-reduced-motion: reduce\)/)
  assert.match(source, /@media \(max-width: 390px\)/)
  assert.doesNotMatch(source, /<canvas|<img|data:image|<progress/)
  assert.match(source, /不写入浏览器存储、不上传、不同步/)
  assert.match(source, /刷新或离页后重置/)
  assert.match(source, /defineEmits<\{ greet: \[\] \}>/)
  assert.doesNotMatch(source, /localStorage|sessionStorage|fetch\(|telemetry|v-html|setInterval|setTimeout|<progress/)
})
