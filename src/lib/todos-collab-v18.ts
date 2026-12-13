import type { TodoCollabMap } from './todosCollab.ts'
import type { CollabTodoInput } from './todos-collab-v6.ts'
import type { CollabActorV14 } from './todos-collab-v14.ts'
import {
  buildTodosCollabV17Report,
  computeWorkloadBalanceV17,
  type TodosCollabV17Options,
  type TodosCollabV17Report,
  type WorkloadBalanceV17,
} from './todos-collab-v17.ts'

export interface WorkloadRebalancePlanV18 {
  needed: boolean
  fromActor: CollabActorV14 | null
  toActor: CollabActorV14 | null
  suggestedTodoIds: number[]
  projectedOpenCounts: Record<CollabActorV14, number>
  projectedFairnessScore: number
}

export type MomentumLevelV18 = 'high' | 'steady' | 'low' | 'idle'

export interface CollabMomentumV18 {
  windowDays: number
  checkinsInWindow: Record<CollabActorV14, number>
  totalCheckinsInWindow: number
  activeDaysInWindow: number
  consecutiveActiveDays: number
  level: MomentumLevelV18
}

export type CollabNudgeKindV18 =
  | 'rebalance'
  | 'ritual_due'
  | 'ping_pong'
  | 'momentum_low'

export type CollabNudgePriorityV18 = 'high' | 'medium' | 'low'

export interface CollabNudgeV18 {
  kind: CollabNudgeKindV18
  priority: CollabNudgePriorityV18
  message: string
  targetActor?: CollabActorV14
  todoIds?: number[]
  ritualId?: string
}

export type CollabHealthGradeV18 =
  | 'excellent'
  | 'good'
  | 'needs_attention'
  | 'at_risk'

export interface CollabHealthV18 {
  score: number
  grade: CollabHealthGradeV18
  nudges: CollabNudgeV18[]
}

export interface TodosCollabV18Options extends TodosCollabV17Options {
  momentumWindowDays?: number
  pingPongTodoIds?: ReadonlyArray<number>
}

export interface TodosCollabV18Report {
  v17: TodosCollabV17Report
  rebalancePlan: WorkloadRebalancePlanV18
  momentum: CollabMomentumV18
  health: CollabHealthV18
}

const MS_PER_DAY = 24 * 60 * 60 * 1000

function computeFairnessScore(tangwzOpen: number, lixqOpen: number): number {
  const total = tangwzOpen + lixqOpen
  if (total === 0) return 100
  const diff = Math.abs(tangwzOpen - lixqOpen)
  return Math.max(0, Math.round((1 - diff / total) * 100))
}

function getOtherActor(actor: CollabActorV14): CollabActorV14 {
  return actor === 'tangwz' ? 'lixq' : 'tangwz'
}

export function planWorkloadRebalanceV18(
  todos: ReadonlyArray<CollabTodoInput>,
  collabMap: TodoCollabMap = {},
  balance?: WorkloadBalanceV17,
  pingPongTodoIds: ReadonlyArray<number> = [],
): WorkloadRebalancePlanV18 {
  const currentBalance = balance ?? computeWorkloadBalanceV17(todos, collabMap)
  const { openCounts, overloadedActor, fairnessScore } = currentBalance

  if (!overloadedActor || currentBalance.status === 'balanced') {
    return {
      needed: false,
      fromActor: null,
      toActor: null,
      suggestedTodoIds: [],
      projectedOpenCounts: { ...openCounts },
      projectedFairnessScore: fairnessScore,
    }
  }

  const fromActor = overloadedActor
  const toActor = getOtherActor(fromActor)
  const diff = openCounts[fromActor] - openCounts[toActor]
  const moveCount = Math.floor(diff / 2)

  if (moveCount <= 0) {
    return {
      needed: false,
      fromActor: null,
      toActor: null,
      suggestedTodoIds: [],
      projectedOpenCounts: { ...openCounts },
      projectedFairnessScore: fairnessScore,
    }
  }

  const pingPongSet = new Set(pingPongTodoIds)
  const candidates = todos
    .filter((todo) => {
      if (Boolean(todo.done)) return false
      const entry = collabMap[todo.id] as { assignee?: CollabActorV14 } | undefined
      const owner = entry?.assignee ?? todo.author
      return owner === fromActor
    })
    .sort((a, b) => {
      const aPingPong = pingPongSet.has(a.id) ? 1 : 0
      const bPingPong = pingPongSet.has(b.id) ? 1 : 0
      if (aPingPong !== bPingPong) return aPingPong - bPingPong
      return a.id - b.id
    })

  const suggestedTodoIds = candidates.slice(0, moveCount).map((t) => t.id)
  const actualMoved = suggestedTodoIds.length
  const projectedOpenCounts: Record<CollabActorV14, number> = {
    tangwz: openCounts.tangwz,
    lixq: openCounts.lixq,
  }
  projectedOpenCounts[fromActor] -= actualMoved
  projectedOpenCounts[toActor] += actualMoved

  return {
    needed: actualMoved > 0,
    fromActor: actualMoved > 0 ? fromActor : null,
    toActor: actualMoved > 0 ? toActor : null,
    suggestedTodoIds,
    projectedOpenCounts,
    projectedFairnessScore: computeFairnessScore(
      projectedOpenCounts.tangwz,
      projectedOpenCounts.lixq,
    ),
  }
}

function toUtcDateKey(isoOrDate: string): string | null {
  const ms = Date.parse(isoOrDate)
  if (!Number.isFinite(ms)) return null
  return new Date(ms).toISOString().slice(0, 10)
}

export function computeCollabMomentumV18(
  collabMap: TodoCollabMap = {},
  nowIso: string = new Date().toISOString(),
  windowDays: number = 7,
): CollabMomentumV18 {
  const safeWindowDays = Math.max(1, Math.floor(windowDays))
  const nowMs = Date.parse(nowIso)
  const endMs = Number.isFinite(nowMs) ? nowMs : Date.now()
  const startMs = endMs - (safeWindowDays - 1) * MS_PER_DAY
  const startDayKey = new Date(startMs).toISOString().slice(0, 10)
  const endDayKey = new Date(endMs).toISOString().slice(0, 10)

  const checkinsInWindow: Record<CollabActorV14, number> = { tangwz: 0, lixq: 0 }
  const activeDayKeysInWindow = new Set<string>()
  const allActiveDayKeys = new Set<string>()

  for (const entry of Object.values(collabMap)) {
    const checkins = entry?.checkins ?? []
    for (const rawCheckin of checkins) {
      const checkin = rawCheckin as { at?: string; author?: CollabActorV14; actor?: CollabActorV14 }
      if (!checkin.at) continue
      const dayKey = toUtcDateKey(checkin.at)
      if (!dayKey) continue
      allActiveDayKeys.add(dayKey)

      if (dayKey >= startDayKey && dayKey <= endDayKey) {
        activeDayKeysInWindow.add(dayKey)
        const actor = checkin.author ?? checkin.actor
        if (actor === 'tangwz' || actor === 'lixq') {
          checkinsInWindow[actor] += 1
        }
      }
    }
  }

  let consecutiveActiveDays = 0
  let cursorMs = Date.parse(`${endDayKey}T00:00:00Z`)
  if (!allActiveDayKeys.has(endDayKey)) {
    cursorMs -= MS_PER_DAY
  }
  while (Number.isFinite(cursorMs)) {
    const key = new Date(cursorMs).toISOString().slice(0, 10)
    if (!allActiveDayKeys.has(key)) break
    consecutiveActiveDays += 1
    cursorMs -= MS_PER_DAY
  }

  const totalCheckinsInWindow = checkinsInWindow.tangwz + checkinsInWindow.lixq
  const activeDaysInWindow = activeDayKeysInWindow.size

  let level: MomentumLevelV18 = 'idle'
  if (activeDaysInWindow >= Math.ceil(safeWindowDays * 0.7) && totalCheckinsInWindow >= safeWindowDays) {
    level = 'high'
  } else if (activeDaysInWindow >= Math.ceil(safeWindowDays * 0.35) || totalCheckinsInWindow >= 3) {
    level = 'steady'
  } else if (totalCheckinsInWindow > 0) {
    level = 'low'
  }

  return {
    windowDays: safeWindowDays,
    checkinsInWindow,
    totalCheckinsInWindow,
    activeDaysInWindow,
    consecutiveActiveDays,
    level,
  }
}

export function evaluateCollabHealthV18(
  v17: TodosCollabV17Report,
  rebalancePlan: WorkloadRebalancePlanV18,
  momentum: CollabMomentumV18,
): CollabHealthV18 {
  const nudges: CollabNudgeV18[] = []

  if (rebalancePlan.needed && rebalancePlan.fromActor && rebalancePlan.toActor) {
    nudges.push({
      kind: 'rebalance',
      priority: v17.workloadBalance.status === 'imbalanced' ? 'high' : 'medium',
      message: `建议将 ${rebalancePlan.suggestedTodoIds.length} 项待办从 ${rebalancePlan.fromActor} 调整给 ${rebalancePlan.toActor}`,
      targetActor: rebalancePlan.fromActor,
      todoIds: rebalancePlan.suggestedTodoIds,
    })
  }

  for (const ritual of v17.ritualStatuses) {
    if (ritual.due) {
      nudges.push({
        kind: 'ritual_due',
        priority: ritual.overdueDays >= 3 ? 'high' : 'medium',
        message: `协作仪式「${ritual.title}」已到期${ritual.overdueDays > 0 ? `（逾期 ${ritual.overdueDays} 天）` : ''}`,
        targetActor: ritual.owner ?? undefined,
        ritualId: ritual.id,
      })
    }
  }

  if (v17.handoffChain.pingPongTodoIds.length > 0) {
    nudges.push({
      kind: 'ping_pong',
      priority: 'medium',
      message: `发现 ${v17.handoffChain.pingPongTodoIds.length} 项任务反复转交，建议直接对齐确认`,
      todoIds: v17.handoffChain.pingPongTodoIds,
    })
  }

  if (momentum.level === 'low' || momentum.level === 'idle') {
    nudges.push({
      kind: 'momentum_low',
      priority: momentum.level === 'idle' ? 'medium' : 'low',
      message: `近 ${momentum.windowDays} 天协作打卡较少（${momentum.totalCheckinsInWindow} 次），保持节奏`,
    })
  }

  const dueRitualsCount = v17.ritualStatuses.filter((r) => r.due).length
  const ritualScore =
    v17.ritualStatuses.length === 0
      ? 100
      : Math.max(0, Math.round(((v17.ritualStatuses.length - dueRitualsCount) / v17.ritualStatuses.length) * 100))

  const momentumScoreMap: Record<MomentumLevelV18, number> = {
    high: 100,
    steady: 80,
    low: 50,
    idle: 25,
  }
  const momentumScore = momentumScoreMap[momentum.level]
  const pingPongPenalty = Math.min(20, v17.handoffChain.pingPongTodoIds.length * 8)

  const rawScore =
    v17.workloadBalance.fairnessScore * 0.4 +
    ritualScore * 0.3 +
    momentumScore * 0.3 -
    pingPongPenalty
  const score = Math.max(0, Math.min(100, Math.round(rawScore)))

  let grade: CollabHealthGradeV18 = 'at_risk'
  if (score >= 85) grade = 'excellent'
  else if (score >= 70) grade = 'good'
  else if (score >= 50) grade = 'needs_attention'

  return {
    score,
    grade,
    nudges,
  }
}

export function buildTodosCollabV18Report(
  todos: ReadonlyArray<CollabTodoInput>,
  collabMap: TodoCollabMap = {},
  options: TodosCollabV18Options = {},
): TodosCollabV18Report {
  const v17 = buildTodosCollabV17Report(todos, collabMap, options)
  const pingPongIds = options.pingPongTodoIds ?? v17.handoffChain.pingPongTodoIds
  const rebalancePlan = planWorkloadRebalanceV18(
    todos,
    collabMap,
    v17.workloadBalance,
    pingPongIds,
  )
  const momentum = computeCollabMomentumV18(
    collabMap,
    options.nowIso,
    options.momentumWindowDays ?? 7,
  )
  const health = evaluateCollabHealthV18(v17, rebalancePlan, momentum)

  return {
    v17,
    rebalancePlan,
    momentum,
    health,
  }
}
