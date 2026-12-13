import type { TodoCollabMap } from './todosCollab.ts'
import type { CollabTodoInput } from './todos-collab-v6.ts'
import {
  buildTodosCollabV14Report,
  type CollabActionItemV14,
  type CollabActorV14,
  type TodosCollabV14Report,
} from './todos-collab-v14.ts'

export type CollabHealthGradeV15 = 'excellent' | 'good' | 'attention' | 'critical'

export interface CollabHealthV15 {
  score: number
  grade: CollabHealthGradeV15
  completionRate: number
  balanceRatio: number
  summary: string
}

export interface ActorFocusV15 {
  actor: CollabActorV14
  actionCount: number
  highPriorityCount: number
  topAction: CollabActionItemV14 | null
}

export interface CollabFocusDigestV15 {
  totalActionCount: number
  recommendedNextActor: CollabActorV14 | null
  actors: Record<CollabActorV14, ActorFocusV15>
}

export interface TodosCollabV15Report {
  v14: TodosCollabV14Report
  health: CollabHealthV15
  focusDigest: CollabFocusDigestV15
}

export function computeCollabHealthV15(
  todos: ReadonlyArray<CollabTodoInput>,
  v14Report: TodosCollabV14Report,
): CollabHealthV15 {
  const total = todos.length
  const doneCount = todos.filter((t) => Boolean(t.done)).length
  const completionRate = total > 0 ? Number((doneCount / total).toFixed(2)) : 1

  const tangwzOpen = v14Report.workload.actors.tangwz.openCount
  const lixqOpen = v14Report.workload.actors.lixq.openCount
  const maxOpen = Math.max(tangwzOpen, lixqOpen)
  const minOpen = Math.min(tangwzOpen, lixqOpen)
  const balanceRatio = maxOpen > 0 ? Number((minOpen / maxOpen).toFixed(2)) : 1

  const totalNudges =
    v14Report.workload.actors.tangwz.pendingNudgeCount +
    v14Report.workload.actors.lixq.pendingNudgeCount
  const highPriorityActions = v14Report.actionPlan.items.filter(
    (item) => item.priority === 'high',
  ).length

  const rawScore =
    100 -
    v14Report.workload.imbalanceGap * 12 -
    v14Report.workload.unassignedOpenCount * 8 -
    totalNudges * 5 -
    highPriorityActions * 6

  const score = Math.max(0, Math.min(100, rawScore))

  let grade: CollabHealthGradeV15 = 'excellent'
  if (score < 40) grade = 'critical'
  else if (score < 65) grade = 'attention'
  else if (score < 85) grade = 'good'

  const summary =
    grade === 'excellent'
      ? '协作状态极佳，任务分配均衡'
      : grade === 'good'
        ? '协作状态良好，有少量待跟进事项'
        : grade === 'attention'
          ? '存在协作负载不均或待提醒事项，建议及时处理'
          : '协作积压较多，请优先处理高优先级交接与认领'

  return {
    score,
    grade,
    completionRate,
    balanceRatio,
    summary,
  }
}

function buildActorFocus(
  actor: CollabActorV14,
  items: ReadonlyArray<CollabActionItemV14>,
): ActorFocusV15 {
  const actorItems = items.filter((item) => item.recipient === actor)
  const highPriorityCount = actorItems.filter((item) => item.priority === 'high').length
  const topAction =
    actorItems.find((item) => item.priority === 'high') ?? actorItems[0] ?? null

  return {
    actor,
    actionCount: actorItems.length,
    highPriorityCount,
    topAction,
  }
}

export function buildCollabFocusDigestV15(
  v14Report: TodosCollabV14Report,
): CollabFocusDigestV15 {
  const items = v14Report.actionPlan.items
  const tangwzFocus = buildActorFocus('tangwz', items)
  const lixqFocus = buildActorFocus('lixq', items)

  let recommendedNextActor: CollabActorV14 | null = null
  if (items.length > 0) {
    if (items.some((item) => item.kind === 'assign')) {
      recommendedNextActor = v14Report.workload.lessLoadedActor
    } else if (tangwzFocus.highPriorityCount !== lixqFocus.highPriorityCount) {
      recommendedNextActor =
        tangwzFocus.highPriorityCount > lixqFocus.highPriorityCount ? 'tangwz' : 'lixq'
    } else {
      recommendedNextActor =
        tangwzFocus.actionCount >= lixqFocus.actionCount ? 'tangwz' : 'lixq'
    }
  }

  return {
    totalActionCount: items.length,
    recommendedNextActor,
    actors: {
      tangwz: tangwzFocus,
      lixq: lixqFocus,
    },
  }
}

export function buildTodosCollabV15Report(
  todos: ReadonlyArray<CollabTodoInput>,
  collabMap: TodoCollabMap = {},
): TodosCollabV15Report {
  const v14 = buildTodosCollabV14Report(todos, collabMap)
  const health = computeCollabHealthV15(todos, v14)
  const focusDigest = buildCollabFocusDigestV15(v14)

  return {
    v14,
    health,
    focusDigest,
  }
}
