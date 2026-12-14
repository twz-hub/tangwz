import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  VISITOR_ACHIEVEMENT_OBJECTS,
  applyVisitorAchievementEvent,
  createVisitorAchievementState,
  visitorAchievementBadges,
} from '../src/nest/visitor-achievements.ts'
import { visitorAchievementCategorySummary, visitorAchievementGoals, visitorAchievementSnapshots } from '../src/nest/visitor-achievement-guide.ts'

const interaction = object => ({ type: 'interaction', object })
const win = { type: 'game-won', game: 'memory' }
const photo = { type: 'photo-captured' }
const earn = (...events) => events.reduce(applyVisitorAchievementEvent, createVisitorAchievementState())

test('empty state returns fixed authored goals in badge catalog order without mutating input', () => {
  const state = createVisitorAchievementState()
  const before = structuredClone(state)
  const goals = visitorAchievementGoals(state)
  assert.deepEqual(goals.map(goal => goal.id), [
    'first-pet', 'room-explorer', 'memory-winner', 'first-photo', 'object-collector', 'visit-trifecta',
  ])
  assert.deepEqual(state, before)
  assert.match(goals[0].guidance, /实际完成一次摸麦麦/)
  assert.match(goals[1].guidance, /麦麦、茶杯、窗帘、壁炉、挂画、毛线球/)
  assert.match(goals[2].guidance, /完整赢得一局记忆配对/)
  assert.match(goals[3].guidance, /成功生成一张非空场景照片/)
  assert.match(goals[4].guidance, /查看物件图鉴不计入/)
  assert.match(goals[5].guidance, /不必在同一次探访完成/)
})

test('goal suggestions derive only from v1 allowlisted interaction, memory-win and photo flags', () => {
  const state = earn(interaction('cat'), interaction('tea'), interaction('curtain'), win)
  const goals = visitorAchievementGoals(state)
  assert.deepEqual(goals.map(goal => goal.id), ['room-explorer', 'first-photo', 'object-collector', 'visit-trifecta'])
  assert.match(goals.find(goal => goal.id === 'room-explorer').guidance, /还可|再与 1 种/)
  assert.match(goals.find(goal => goal.id === 'object-collector').guidance, /壁炉、挂画、毛线球/)
  assert.doesNotMatch(goals.find(goal => goal.id === 'visit-trifecta').guidance, /摸麦麦|赢得一局/)
  const complete = earn(...VISITOR_ACHIEVEMENT_OBJECTS.map(interaction), win, photo)
  assert.deepEqual(visitorAchievementGoals(complete), [])
})

test('checklists expose all eight v1 signals with truthful any-four and all-required rules', () => {
  const emptyGoals = visitorAchievementGoals(createVisitorAchievementState())
  const explorer = emptyGoals.find(goal => goal.id === 'room-explorer')
  assert.equal(explorer.requirement, '以下六种物件任选四种，不必全部完成。')
  assert.deepEqual(explorer.conditions.map(condition => condition.id), [...VISITOR_ACHIEVEMENT_OBJECTS])
  assert.ok(explorer.conditions.every(condition => !condition.completed))
  assert.deepEqual([...new Set(emptyGoals.flatMap(goal => goal.conditions.map(condition => condition.id)))].sort(),
    ['art', 'cat', 'curtain', 'fire', 'memory', 'photo', 'tea', 'yarn'])

  const partial = earn(interaction('cat'), interaction('tea'), win)
  const before = structuredClone(partial)
  const goals = visitorAchievementGoals(partial)
  const byId = Object.fromEntries(goals.map(goal => [goal.id, goal]))
  assert.deepEqual(byId['room-explorer'].conditions.map(condition => condition.completed), [true, true, false, false, false, false])
  assert.deepEqual(byId['object-collector'].conditions.map(condition => condition.completed), [true, true, false, false, false, false])
  assert.deepEqual(byId['visit-trifecta'].conditions.map(condition => [condition.id, condition.completed]), [
    ['cat', true], ['memory', true], ['photo', false],
  ])
  assert.deepEqual(byId['first-photo'].conditions.map(condition => [condition.id, condition.completed]), [['photo', false]])
  assert.equal(byId['room-explorer'].requirement, '以下六种物件任选四种，不必全部完成。')
  assert.ok(goals.filter(goal => goal.id !== 'room-explorer').every(goal => goal.requirement === '以下条件需全部完成。'))
  assert.deepEqual(partial, before)
})

test('earned snapshots and pending goals share the same read-only v1 conditions', () => {
  const partial = earn(interaction('cat'), interaction('tea'), interaction('curtain'), interaction('fire'), win)
  const before = structuredClone(partial)
  const snapshots = visitorAchievementSnapshots(partial)
  const goals = visitorAchievementGoals(partial)
  assert.deepEqual(snapshots.map(snapshot => snapshot.id), [
    'first-pet', 'room-explorer', 'memory-winner', 'first-photo', 'object-collector', 'visit-trifecta',
  ])
  const byId = Object.fromEntries(snapshots.map(snapshot => [snapshot.id, snapshot]))
  const goalsById = Object.fromEntries(goals.map(goal => [goal.id, goal]))
  assert.deepEqual(snapshots.filter(snapshot => snapshot.unlocked).map(snapshot => snapshot.id), [
    'first-pet', 'room-explorer', 'memory-winner',
  ])
  assert.equal(byId['room-explorer'].requirement, '以下六种物件任选四种，不必全部完成。')
  assert.deepEqual(byId['room-explorer'].conditions.map(condition => condition.completed), [true, true, true, true, false, false])
  for (const goal of goals) assert.deepEqual(goal.conditions, byId[goal.id].conditions)
  assert.deepEqual(partial, before)

  const complete = earn(...VISITOR_ACHIEVEMENT_OBJECTS.map(interaction), win, photo)
  assert.ok(visitorAchievementSnapshots(complete).every(snapshot => snapshot.unlocked && snapshot.conditions.every(condition => condition.completed)))
})

test('snapshots canonicalize malformed progress to the fixed v1 allowlist', () => {
  const malformed = { version: 1, interactions: ['cat', 'unknown'], memoryWon: 1, photoCaptured: true }
  const before = structuredClone(malformed)
  const snapshots = visitorAchievementSnapshots(malformed)
  assert.deepEqual(snapshots.find(snapshot => snapshot.id === 'first-pet').conditions.map(condition => condition.completed), [true])
  assert.deepEqual(snapshots.find(snapshot => snapshot.id === 'memory-winner').conditions.map(condition => condition.completed), [false])
  assert.deepEqual(snapshots.find(snapshot => snapshot.id === 'first-photo').conditions.map(condition => condition.completed), [true])
  assert.deepEqual(malformed, before)
  assert.doesNotMatch(JSON.stringify(snapshots), /date|identity|revision|storage|reward/i)
})

test('condition summaries agree with every existing v1 badge rule and shared checklist', () => {
  // Exhaust all 256 combinations of the eight existing allowlisted signals.
  for (let mask = 0; mask < 256; mask++) {
    const state = Object.freeze({
      version: 1,
      interactions: Object.freeze(VISITOR_ACHIEVEMENT_OBJECTS.filter((_object, index) => mask & (1 << index))),
      memoryWon: Boolean(mask & 64),
      photoCaptured: Boolean(mask & 128),
    })
    const snapshots = visitorAchievementSnapshots(state)
    const badges = visitorAchievementBadges(state)
    const goals = visitorAchievementGoals(state)
    for (const snapshot of snapshots) {
      const recorded = snapshot.conditions.filter(condition => condition.completed).length
      const required = snapshot.id === 'room-explorer' ? 4 : snapshot.conditions.length
      const remaining = Math.max(0, required - recorded)
      assert.equal(snapshot.unlocked, badges.find(badge => badge.id === snapshot.id).unlocked)
      assert.equal(remaining === 0, snapshot.unlocked)
      assert.equal(snapshot.conditionSummary, snapshot.id === 'room-explorer'
        ? `六种物件任选四种：已记录 ${recorded} 种，门槛 ${required} 种；还需 ${remaining} 种。`
        : `条件共 ${required} 项，已记录 ${recorded} 项；还需 ${remaining} 项。`)
      const goal = goals.find(goal => goal.id === snapshot.id)
      assert.equal(Boolean(goal), !snapshot.unlocked)
      const missing = snapshot.conditions.filter(condition => !condition.completed)
      assert.deepEqual(snapshot.remainingConditions, remaining === 0 ? [] : missing)
      assert.equal(snapshot.remainingSummary, remaining === 0
        ? '没有尚需完成的必需条件。'
        : snapshot.id === 'room-explorer'
          ? `还需任选 ${remaining} 种；以下为尚未记录的可选物件，六种物件任选四种，不必全部完成。`
          : `尚需完成以下全部 ${remaining} 项条件。`)
      // Remaining lists reuse the canonical condition objects, not a second set of rules.
      assert.ok(snapshot.remainingConditions.every(condition => snapshot.conditions.includes(condition)))
      if (goal) {
        assert.equal(goal.conditionSummary, snapshot.conditionSummary)
        assert.equal(goal.remainingSummary, snapshot.remainingSummary)
        assert.deepEqual(goal.remainingConditions, snapshot.remainingConditions)
      }
    }
  }
})

test('explorer summary keeps all six recorded kinds while remaining stops at the four-kind threshold', () => {
  for (const count of [3, 4, 5, 6]) {
    const state = earn(...VISITOR_ACHIEVEMENT_OBJECTS.slice(0, count).map(interaction))
    const explorer = visitorAchievementSnapshots(state).find(snapshot => snapshot.id === 'room-explorer')
    assert.equal(explorer.conditionSummary, `六种物件任选四种：已记录 ${count} 种，门槛 4 种；还需 ${Math.max(0, 4 - count)} 种。`)
    assert.equal(explorer.unlocked, count >= 4)
    assert.equal(explorer.conditions.filter(condition => !condition.completed).length, 6 - count)
    if (count >= 4) {
      assert.equal(explorer.remainingSummary, '没有尚需完成的必需条件。')
      assert.deepEqual(explorer.remainingConditions, [])
    } else {
      assert.match(explorer.remainingSummary, /还需任选 1 种.*六种物件任选四种，不必全部完成/)
      assert.deepEqual(explorer.remainingConditions.map(condition => condition.id), [...VISITOR_ACHIEVEMENT_OBJECTS.slice(3)])
    }
  }
})

test('summaries safely canonicalize duplicates, foreign signals, invalid versions and missing arrays', () => {
  const malformed = { version: 1, interactions: ['cat', 'cat', 'tea', 'unknown', 'memory', 'photo'], memoryWon: 1, photoCaptured: 'true' }
  const before = structuredClone(malformed)
  const snapshots = visitorAchievementSnapshots(malformed)
  assert.equal(snapshots.find(snapshot => snapshot.id === 'room-explorer').conditionSummary,
    '六种物件任选四种：已记录 2 种，门槛 4 种；还需 2 种。')
  assert.equal(snapshots.find(snapshot => snapshot.id === 'visit-trifecta').conditionSummary,
    '条件共 3 项，已记录 1 项；还需 2 项。')
  const explorer = snapshots.find(snapshot => snapshot.id === 'room-explorer')
  assert.deepEqual(explorer.remainingConditions.map(condition => condition.id), ['curtain', 'fire', 'art', 'yarn'])
  assert.match(explorer.remainingSummary, /还需任选 2 种/)
  const trifecta = snapshots.find(snapshot => snapshot.id === 'visit-trifecta')
  assert.deepEqual(trifecta.remainingConditions.map(condition => condition.id), ['memory', 'photo'])
  assert.match(trifecta.remainingSummary, /全部 2 项条件/)
  assert.deepEqual(malformed, before)
  for (const state of [null, undefined, {}, { ...malformed, version: 2 }, { ...malformed, interactions: null }, { ...malformed, interactions: 'cat' }]) {
    assert.deepEqual(visitorAchievementSnapshots(state), visitorAchievementSnapshots(createVisitorAchievementState()))
    assert.deepEqual(visitorAchievementGoals(state), visitorAchievementGoals(createVisitorAchievementState()))
  }
})

test('category goals preserve canonical catalog order and the first still-locked suggestion for all 256 states', () => {
  assert.deepEqual([...new Set(visitorAchievementBadges(createVisitorAchievementState()).map(badge => badge.category))], ['objects', 'activities'])
  for (let mask = 0; mask < 256; mask++) {
    const state = Object.freeze({
      version: 1,
      interactions: Object.freeze(VISITOR_ACHIEVEMENT_OBJECTS.filter((_object, index) => mask & (1 << index))),
      memoryWon: Boolean(mask & 64),
      photoCaptured: Boolean(mask & 128),
    })
    const snapshots = visitorAchievementSnapshots(state)
    const goals = visitorAchievementGoals(state)
    for (const category of ['all', 'objects', 'activities']) {
      const filtered = visitorAchievementGoals(state, category)
      const expected = snapshots.filter(snapshot => !snapshot.unlocked && (category === 'all' || snapshot.category === category))
      assert.deepEqual(filtered, goals.filter(goal => category === 'all' || goal.category === category))
      assert.deepEqual(filtered.map(goal => goal.id), expected.map(snapshot => snapshot.id))
      assert.equal(filtered[0]?.id, expected[0]?.id)
      for (const { guidance: _guidance, ...goal } of filtered) {
        const { unlocked: _unlocked, ...snapshot } = expected.find(snapshot => snapshot.id === goal.id)
        assert.deepEqual(goal, snapshot)
      }
    }
  }
})

test('closest order uses required counts, retaining catalog ties across every v1 state and filter', () => {
  for (let mask = 0; mask < 256; mask++) {
    const state = Object.freeze({
      version: 1,
      interactions: Object.freeze(VISITOR_ACHIEVEMENT_OBJECTS.filter((_object, index) => mask & (1 << index))),
      memoryWon: Boolean(mask & 64),
      photoCaptured: Boolean(mask & 128),
    })
    const objects = state.interactions.length
    const remaining = {
      'first-pet': Number(!state.interactions.includes('cat')),
      'room-explorer': Math.max(0, 4 - objects),
      'memory-winner': Number(!state.memoryWon),
      'first-photo': Number(!state.photoCaptured),
      'object-collector': 6 - objects,
      'visit-trifecta': [state.interactions.includes('cat'), state.memoryWon, state.photoCaptured].filter(done => !done).length,
    }
    for (const category of ['all', 'objects', 'activities']) {
      const catalog = visitorAchievementGoals(state, category)
      const closest = visitorAchievementGoals(state, category, 'closest')
      assert.deepEqual(closest, catalog.toSorted((a, b) => remaining[a.id] - remaining[b.id]))
      assert.deepEqual(visitorAchievementGoals(state, category, 'catalog'), catalog)
    }
  }
})

test('filtered completion does not discard remaining goals from the other category', () => {
  const objectsComplete = earn(...VISITOR_ACHIEVEMENT_OBJECTS.map(interaction))
  assert.deepEqual(visitorAchievementGoals(objectsComplete, 'objects'), [])
  assert.equal(visitorAchievementGoals(objectsComplete, 'activities')[0].id, 'memory-winner')
  const activitiesComplete = earn(interaction('cat'), win, photo)
  assert.deepEqual(visitorAchievementGoals(activitiesComplete, 'activities'), [])
  assert.equal(visitorAchievementGoals(activitiesComplete, 'objects')[0].id, 'room-explorer')
  for (const count of [4, 5, 6]) {
    const state = earn(...VISITOR_ACHIEVEMENT_OBJECTS.slice(0, count).map(interaction), win, photo)
    assert.equal(visitorAchievementGoals(state, 'objects')[0]?.id, count < 6 ? 'object-collector' : undefined)
    assert.ok(!visitorAchievementGoals(state, 'objects').some(goal => goal.id === 'room-explorer'))
  }
})

test('category selection canonicalizes malformed and duplicated signals without mutating inputs', () => {
  const duplicate = Object.freeze({ version: 1, interactions: Object.freeze(['cat', 'cat', 'tea', 'unknown', 'memory']), memoryWon: 1, photoCaptured: 'true' })
  const canonical = earn(interaction('cat'), interaction('tea'))
  const before = JSON.stringify(duplicate)
  for (const category of ['all', 'objects', 'activities']) {
    assert.deepEqual(visitorAchievementGoals(duplicate, category), visitorAchievementGoals(canonical, category))
    for (const invalid of [null, undefined, {}, { ...duplicate, version: 2 }, { ...duplicate, interactions: null }, { ...duplicate, interactions: 'cat' }]) {
      assert.deepEqual(visitorAchievementGoals(invalid, category), visitorAchievementGoals(createVisitorAchievementState(), category))
    }
  }
  assert.equal(JSON.stringify(duplicate), before)
})

test('category summaries exhaust all 256 v1 states and three filters using only shared snapshots', () => {
  for (let mask = 0; mask < 256; mask++) {
    const state = {
      version: 1,
      interactions: VISITOR_ACHIEVEMENT_OBJECTS.filter((_object, index) => mask & (1 << index)),
      memoryWon: Boolean(mask & 64),
      photoCaptured: Boolean(mask & 128),
    }
    const snapshots = visitorAchievementSnapshots(state)
    const before = JSON.stringify(snapshots)
    for (const snapshot of snapshots) {
      snapshot.conditions.forEach(Object.freeze)
      Object.freeze(snapshot.conditions)
      Object.freeze(snapshot.remainingConditions)
      Object.freeze(snapshot)
    }
    Object.freeze(snapshots)
    for (const category of ['all', 'objects', 'activities']) {
      const summary = visitorAchievementCategorySummary(snapshots, category)
      const filtered = snapshots.filter(snapshot => category === 'all' || snapshot.category === category)
      assert.equal(summary.total, filtered.length)
      assert.equal(summary.earned, filtered.filter(snapshot => snapshot.unlocked).length)
      assert.equal(summary.pending, visitorAchievementGoals(state, category).length)
      assert.equal(summary.total, summary.earned + summary.pending)
      if (category === 'all') {
        assert.equal(summary.completionSummary, summary.pending ? '全部分类仍有待完成徽章。' : '本机徽章已全部获得。')
      } else {
        assert.match(summary.completionSummary, /分类完成不等于全部徽章完成/)
        assert.doesNotMatch(summary.completionSummary, /本机徽章已全部获得/)
      }
      const explorer = filtered.find(snapshot => snapshot.id === 'room-explorer')
      if (!explorer) {
        assert.equal(summary.explorationSummary, null)
      } else {
        const recorded = explorer.conditions.filter(condition => condition.completed).length
        assert.ok(summary.explorationSummary.startsWith(explorer.conditionSummary))
        assert.match(summary.explorationSummary, /六种物件任选四种/)
        assert.match(summary.explorationSummary, /“小窝六景”另按其全部条件判断/)
        if (recorded >= 4) {
          assert.ok(summary.explorationSummary.includes(`尚未记录的 ${6 - recorded} 种对“小窝探访者”均为可选，不必全部完成。`))
          assert.doesNotMatch(summary.explorationSummary, /还需任选/)
        } else {
          assert.ok(summary.explorationSummary.includes(explorer.remainingSummary))
        }
      }
    }
    assert.equal(JSON.stringify(snapshots), before)
  }
})

test('category summary handles canonical invalid inputs and category-only completion honestly', () => {
  for (const invalid of [null, undefined, {}, { version: 2, interactions: [] }, { version: 1, interactions: null }]) {
    for (const category of ['all', 'objects', 'activities']) {
      assert.deepEqual(visitorAchievementCategorySummary(visitorAchievementSnapshots(invalid), category),
        visitorAchievementCategorySummary(visitorAchievementSnapshots(createVisitorAchievementState()), category))
    }
  }
  for (const [state, category] of [
    [earn(...VISITOR_ACHIEVEMENT_OBJECTS.map(interaction)), 'objects'],
    [earn(interaction('cat'), win, photo), 'activities'],
  ]) {
    const snapshots = visitorAchievementSnapshots(state)
    const summary = visitorAchievementCategorySummary(snapshots, category)
    assert.deepEqual([summary.total, summary.earned, summary.pending], [3, 3, 0])
    assert.match(summary.completionSummary, /当前分类徽章已全部获得。分类完成不等于全部徽章完成/)
    assert.ok(visitorAchievementCategorySummary(snapshots).pending > 0)
  }
  const duplicated = { version: 1, interactions: ['cat', 'cat', 'tea', 'unknown'], memoryWon: 1, photoCaptured: 'true' }
  const before = structuredClone(duplicated)
  for (const category of ['all', 'objects', 'activities']) {
    assert.deepEqual(visitorAchievementCategorySummary(visitorAchievementSnapshots(duplicated), category),
      visitorAchievementCategorySummary(visitorAchievementSnapshots(earn(interaction('cat'), interaction('tea'))), category))
  }
  assert.deepEqual(duplicated, before)
})

test('guidance has no personalized, temporal, reward, persistence or external data fields', () => {
  const goals = visitorAchievementGoals(createVisitorAchievementState())
  assert.ok(goals.every(goal => Object.keys(goal).sort().join(',') === 'category,conditionSummary,conditions,guidance,id,remainingConditions,remainingSummary,requirement,title'))
  const text = JSON.stringify(goals)
  assert.doesNotMatch(text, /localStorage|sessionStorage|fetch|revision|identity|姓名|照片内容|日期|时间|奖励/)
  assert.match(text, /顺序游戏不计入/)
  assert.match(text, /仅打开相机不计入/)
})
