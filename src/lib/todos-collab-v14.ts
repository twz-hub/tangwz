import type { TodoCollabMap } from './todosCollab.ts'
import type { CollabTodoInput } from './todos-collab-v6.ts'
import {
  buildTodosCollabV13Report,
  type TodosCollabV13Report,
} from './todos-collab-v13.ts'

export type CollabActorV14 = 'tangwz' | 'lixq'

export interface ActorWorkloadV14 {
  actor: CollabActorV14
  openCount: number
  doneCount: number
  checkinCount: number
  pendingNudgeCount: number
  incomingHandoffCount: number
  outgoingHandoffCount: number
}

export interface WorkloadSummaryV14 {
  actors: Record<CollabActorV14, ActorWorkloadV14>
  unassignedOpenCount: number
  imbalanceGap: number
  lessLoadedActor: CollabActorV14
}

export type ActionItemKindV14 = 'handoff' | 'checkin-nudge' | 'assign'
export type ActionItemPriorityV14 = 'high' | 'normal'

export interface CollabActionItemV14 {
  todoId: number
  kind: ActionItemKindV14
  priority: ActionItemPriorityV14
  recipient: CollabActorV14
  message: string
}

export interface CollabActionPlanV14 {
  headline: string
  items: CollabActionItemV14[]
}

export interface TodosCollabV14Report {
  v13: TodosCollabV13Report
  workload: WorkloadSummaryV14
  actionPlan: CollabActionPlanV14
}

function createEmptyActorWorkload(actor: CollabActorV14): ActorWorkloadV14 {
  return {
    actor,
    openCount: 0,
    doneCount: 0,
    checkinCount: 0,
    pendingNudgeCount: 0,
    incomingHandoffCount: 0,
    outgoingHandoffCount: 0,
  }
}

export function computeActorWorkloadSummaryV14(
  todos: ReadonlyArray<CollabTodoInput>,
  collabMap: TodoCollabMap = {},
  v13Report?: TodosCollabV13Report,
): WorkloadSummaryV14 {
  const report = v13Report ?? buildTodosCollabV13Report(todos, collabMap)
  const actors: Record<CollabActorV14, ActorWorkloadV14> = {
    tangwz: createEmptyActorWorkload('tangwz'),
    lixq: createEmptyActorWorkload('lixq'),
  }
  let unassignedOpenCount = 0

  for (const todo of todos) {
    const meta = collabMap[todo.id]
    const assignee = meta?.assignee
    if (assignee === 'tangwz' || assignee === 'lixq') {
      if (todo.done) {
        actors[assignee].doneCount += 1
      } else {
        actors[assignee].openCount += 1
      }
    } else if (!todo.done) {
      unassignedOpenCount += 1
    }

    for (const checkin of meta?.checkins ?? []) {
      const c = checkin as unknown as { actor?: string; author?: string }
      const actor = c.actor ?? c.author
      if (actor === 'tangwz' || actor === 'lixq') {
        actors[actor].checkinCount += 1
      }
    }
  }

  for (const notification of report.notifications) {
    if (notification.kind === 'checkin-nudge') {
      actors[notification.recipient].pendingNudgeCount += 1
    } else if (notification.kind === 'handoff') {
      actors[notification.recipient].incomingHandoffCount += 1
    }
  }

  for (const suggestion of report.v12.rebalance.suggestions) {
    if (suggestion.fromActor === 'tangwz' || suggestion.fromActor === 'lixq') {
      actors[suggestion.fromActor].outgoingHandoffCount += 1
    }
  }

  const imbalanceGap = Math.abs(
    actors.tangwz.openCount - actors.lixq.openCount,
  )
  const lessLoadedActor: CollabActorV14 =
    actors.tangwz.openCount <= actors.lixq.openCount ? 'tangwz' : 'lixq'

  return {
    actors,
    unassignedOpenCount,
    imbalanceGap,
    lessLoadedActor,
  }
}

export function buildCollabActionPlanV14(
  todos: ReadonlyArray<CollabTodoInput>,
  collabMap: TodoCollabMap = {},
  v13Report?: TodosCollabV13Report,
  workloadSummary?: WorkloadSummaryV14,
): CollabActionPlanV14 {
  const report = v13Report ?? buildTodosCollabV13Report(todos, collabMap)
  const workload =
    workloadSummary ?? computeActorWorkloadSummaryV14(todos, collabMap, report)

  const items: CollabActionItemV14[] = []
  const coveredTodoIds = new Set<number>()

  for (const notification of report.notifications) {
    coveredTodoIds.add(notification.todoId)
    items.push({
      todoId: notification.todoId,
      kind: notification.kind,
      priority: notification.priority,
      recipient: notification.recipient,
      message: notification.message,
    })
  }

  for (const todo of todos) {
    if (todo.done || coveredTodoIds.has(todo.id)) continue
    const assignee = collabMap[todo.id]?.assignee
    if (assignee !== 'tangwz' && assignee !== 'lixq') {
      items.push({
        todoId: todo.id,
        kind: 'assign',
        priority: 'normal',
        recipient: workload.lessLoadedActor,
        message: `待办「${todo.content}」尚未认领，建议由当前负载较低的 ${workload.lessLoadedActor} 接手`,
      })
    }
  }

  let headline = '当前双方协作负载均衡，暂无待处理交接或认领事项'
  if (report.v12.rebalance.needsRebalance) {
    headline = `检测到负载差值 ${workload.imbalanceGap}，建议优先处理 ${report.v12.rebalance.suggestions.length} 项交接`
  } else if (workload.unassignedOpenCount > 0) {
    headline = `有 ${workload.unassignedOpenCount} 项未认领待办，建议分配给 ${workload.lessLoadedActor}`
  } else if (items.length > 0) {
    headline = `有 ${items.length} 项协作跟进提醒待处理`
  }

  return {
    headline,
    items,
  }
}

export function buildTodosCollabV14Report(
  todos: ReadonlyArray<CollabTodoInput>,
  collabMap: TodoCollabMap = {},
): TodosCollabV14Report {
  const v13 = buildTodosCollabV13Report(todos, collabMap)
  const workload = computeActorWorkloadSummaryV14(todos, collabMap, v13)
  const actionPlan = buildCollabActionPlanV14(todos, collabMap, v13, workload)

  return {
    v13,
    workload,
    actionPlan,
  }
}
