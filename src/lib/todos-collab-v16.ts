import type { TodoCollabMap } from './todosCollab.ts'
import type { CollabTodoInput } from './todos-collab-v6.ts'
import type { CollabActorV14 } from './todos-collab-v14.ts'
import {
  buildTodosCollabV15Report,
  type TodosCollabV15Report,
} from './todos-collab-v15.ts'

export interface ActorCompletionStatsV16 {
  actor: CollabActorV14
  assignedCount: number
  doneCount: number
  openCount: number
  completionRate: number
}

export interface ActorCompletionComparisonV16 {
  actors: Record<CollabActorV14, ActorCompletionStatsV16>
  unassignedTotal: number
  unassignedOpen: number
  rateGap: number
  leadingActor: CollabActorV14 | null
}

export interface UnassignedReminderV16 {
  todoId: number
  content: string
  suggestedActor: CollabActorV14
}

export interface PendingCheckinReminderV16 {
  todoId: number
  content: string
  assignee: CollabActorV14
}

export interface HandoverSuggestionV16 {
  todoId: number
  content: string
  fromActor: CollabActorV14
  toActor: CollabActorV14
}

export interface CollabReminderAggregateV16 {
  unassignedReminders: UnassignedReminderV16[]
  pendingCheckinReminders: PendingCheckinReminderV16[]
  handoverSuggestions: HandoverSuggestionV16[]
  totalReminders: number
  hasUrgent: boolean
}

export interface TodosCollabV16Report {
  v15: TodosCollabV15Report
  completionComparison: ActorCompletionComparisonV16
  reminders: CollabReminderAggregateV16
}

function buildActorCompletionStats(
  actor: CollabActorV14,
  todos: ReadonlyArray<CollabTodoInput>,
  collabMap: TodoCollabMap,
): ActorCompletionStatsV16 {
  let assignedCount = 0
  let doneCount = 0

  for (const todo of todos) {
    const entry = collabMap[todo.id]
    if (entry?.assignee === actor) {
      assignedCount += 1
      if (todo.done) {
        doneCount += 1
      }
    }
  }

  const openCount = assignedCount - doneCount
  const completionRate =
    assignedCount > 0 ? Number((doneCount / assignedCount).toFixed(2)) : 1

  return {
    actor,
    assignedCount,
    doneCount,
    openCount,
    completionRate,
  }
}

export function computeActorCompletionComparisonV16(
  todos: ReadonlyArray<CollabTodoInput>,
  collabMap: TodoCollabMap = {},
): ActorCompletionComparisonV16 {
  const tangwz = buildActorCompletionStats('tangwz', todos, collabMap)
  const lixq = buildActorCompletionStats('lixq', todos, collabMap)

  let unassignedTotal = 0
  let unassignedOpen = 0
  for (const todo of todos) {
    const assignee = collabMap[todo.id]?.assignee
    if (assignee !== 'tangwz' && assignee !== 'lixq') {
      unassignedTotal += 1
      if (!todo.done) {
        unassignedOpen += 1
      }
    }
  }

  const rateGap = Number(Math.abs(tangwz.completionRate - lixq.completionRate).toFixed(2))
  let leadingActor: CollabActorV14 | null = null
  if (tangwz.completionRate > lixq.completionRate) {
    leadingActor = 'tangwz'
  } else if (lixq.completionRate > tangwz.completionRate) {
    leadingActor = 'lixq'
  }

  return {
    actors: { tangwz, lixq },
    unassignedTotal,
    unassignedOpen,
    rateGap,
    leadingActor,
  }
}

export function buildCollabReminderAggregateV16(
  todos: ReadonlyArray<CollabTodoInput>,
  collabMap: TodoCollabMap,
  v15Report: TodosCollabV15Report,
): CollabReminderAggregateV16 {
  const lessLoaded = v15Report.v14.workload.lessLoadedActor
  const unassignedReminders: UnassignedReminderV16[] = []
  const pendingCheckinReminders: PendingCheckinReminderV16[] = []

  for (const todo of todos) {
    if (todo.done) continue
    const entry = collabMap[todo.id]
    const assignee = entry?.assignee
    if (assignee !== 'tangwz' && assignee !== 'lixq') {
      unassignedReminders.push({
        todoId: todo.id,
        content: todo.content,
        suggestedActor: lessLoaded,
      })
      continue
    }

    const checkins = entry?.checkins ?? []
    const hasAssigneeCheckin = checkins.some((c) => c.author === assignee)
    if (!hasAssigneeCheckin) {
      pendingCheckinReminders.push({
        todoId: todo.id,
        content: todo.content,
        assignee,
      })
    }
  }

  const handoverSuggestions: HandoverSuggestionV16[] = []
  const gap = v15Report.v14.workload.imbalanceGap
  if (gap >= 2) {
    const fromActor: CollabActorV14 = lessLoaded === 'tangwz' ? 'lixq' : 'tangwz'
    const maxHandovers = Math.floor(gap / 2)
    for (const todo of todos) {
      if (handoverSuggestions.length >= maxHandovers) break
      if (todo.done) continue
      if (collabMap[todo.id]?.assignee === fromActor) {
        handoverSuggestions.push({
          todoId: todo.id,
          content: todo.content,
          fromActor,
          toActor: lessLoaded,
        })
      }
    }
  }

  const totalReminders =
    unassignedReminders.length +
    pendingCheckinReminders.length +
    handoverSuggestions.length

  const hasUrgent =
    v15Report.health.grade === 'attention' ||
    v15Report.health.grade === 'critical' ||
    totalReminders >= 3

  return {
    unassignedReminders,
    pendingCheckinReminders,
    handoverSuggestions,
    totalReminders,
    hasUrgent,
  }
}

export function buildTodosCollabV16Report(
  todos: ReadonlyArray<CollabTodoInput>,
  collabMap: TodoCollabMap = {},
): TodosCollabV16Report {
  const v15 = buildTodosCollabV15Report(todos, collabMap)
  const completionComparison = computeActorCompletionComparisonV16(todos, collabMap)
  const reminders = buildCollabReminderAggregateV16(todos, collabMap, v15)

  return {
    v15,
    completionComparison,
    reminders,
  }
}
