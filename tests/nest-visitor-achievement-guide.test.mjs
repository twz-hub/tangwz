import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  VISITOR_ACHIEVEMENT_OBJECTS,
  applyVisitorAchievementEvent,
  createVisitorAchievementState,
} from '../src/nest/visitor-achievements.ts'
import { visitorAchievementGoals, visitorAchievementSnapshots } from '../src/nest/visitor-achievement-guide.ts'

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

test('guidance has no personalized, temporal, reward, persistence or external data fields', () => {
  const goals = visitorAchievementGoals(createVisitorAchievementState())
  assert.ok(goals.every(goal => Object.keys(goal).sort().join(',') === 'category,conditions,guidance,id,requirement,title'))
  const text = JSON.stringify(goals)
  assert.doesNotMatch(text, /localStorage|sessionStorage|fetch|revision|identity|姓名|照片内容|日期|时间|奖励/)
  assert.match(text, /顺序游戏不计入/)
  assert.match(text, /仅打开相机不计入/)
})
