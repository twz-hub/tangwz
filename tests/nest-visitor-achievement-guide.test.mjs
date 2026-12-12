import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  VISITOR_ACHIEVEMENT_OBJECTS,
  applyVisitorAchievementEvent,
  createVisitorAchievementState,
} from '../src/nest/visitor-achievements.ts'
import { visitorAchievementGoals } from '../src/nest/visitor-achievement-guide.ts'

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

test('guidance has no personalized, temporal, reward, persistence or external data fields', () => {
  const goals = visitorAchievementGoals(createVisitorAchievementState())
  assert.ok(goals.every(goal => Object.keys(goal).sort().join(',') === 'category,guidance,id,title'))
  const text = JSON.stringify(goals)
  assert.doesNotMatch(text, /localStorage|sessionStorage|fetch|revision|identity|姓名|照片内容|日期|时间|奖励/)
  assert.match(text, /顺序游戏不计入/)
  assert.match(text, /仅打开相机不计入/)
})
