import type { TodoCollabMap } from './todosCollab.ts'
import type { CollabTodoInput } from './todos-collab-v6.ts'
import {
  buildTodosCollabV11Report,
  type TodosCollabV11Report,
} from './todos-collab-v11.ts'

export type CollabMomentumStatusV12 = 'thriving' | 'steady' | 'needs-attention'

export interface CollabMomentumV12 {
  totalTodos: number
  completedTodos: number
  totalCheckins: number
  todosWithCheckins: number
  checkinCoverage: number
  momentumScore: number
  status: CollabMomentumStatusV12
}

export interface RebalanceSuggestionV12 {
  todoId: number
  content: string
  fromActor: 'tangwz' | 'lixq'
  toActor: 'tangwz' | 'lixq'
  reason: string
}

export interface CollabRebalancePlanV12 {
  needsRebalance: boolean
  busierActor: 'tangwz' | 'lixq' | 'balanced'
  pendingGap: number
  suggestions: RebalanceSuggestionV12[]
}

export interface TodosCollabV12Report {
  v11: TodosCollabV11Report
  momentum: CollabMomentumV12
  rebalance: CollabRebalancePlanV12
}

export function computeCollabMomentumV12(
  todos: ReadonlyArray<CollabTodoInput>,
  collabMap: TodoCollabMap = {},
): CollabMomentumV12 {
  const totalTodos = todos.length
  let completedTodos = 0
  let totalCheckins = 0
  let todosWithCheckins = 0

  for (const todo of todos) {
    if (todo.done) completedTodos += 1
    const checkins = collabMap[todo.id]?.checkins ?? []
    if (checkins.length > 0) {
      todosWithCheckins += 1
      totalCheckins += checkins.length
    }
  }

  const completionRate =
    totalTodos > 0 ? Math.round((completedTodos / totalTodos) * 100) : 0
  const checkinCoverage =
    totalTodos > 0 ? Math.round((todosWithCheckins / totalTodos) * 100) : 0

  const momentumScore =
    totalTodos === 0
      ? 100
      : Math.round(completionRate * 0.7 + checkinCoverage * 0.3)

  let status: CollabMomentumStatusV12 = 'needs-attention'
  if (momentumScore >= 70) status = 'thriving'
  else if (momentumScore >= 40) status = 'steady'

  return {
    totalTodos,
    completedTodos,
    totalCheckins,
    todosWithCheckins,
    checkinCoverage,
    momentumScore,
    status,
  }
}

export function suggestRebalanceV12(
  todos: ReadonlyArray<CollabTodoInput>,
  collabMap: TodoCollabMap = {},
  v11Report?: TodosCollabV11Report,
): CollabRebalancePlanV12 {
  const report = v11Report ?? buildTodosCollabV11Report(todos, collabMap)
  const { tangwz, lixq } = report.balance.actors
  const pendingGap = Math.abs(tangwz.pending - lixq.pending)

  if (report.balance.busierActor === 'balanced' || pendingGap < 2) {
    return {
      needsRebalance: false,
      busierActor: report.balance.busierActor,
      pendingGap,
      suggestions: [],
    }
  }

  const fromActor: 'tangwz' | 'lixq' = report.balance.busierActor
  const toActor: 'tangwz' | 'lixq' = fromActor === 'tangwz' ? 'lixq' : 'tangwz'
  const moveCount = Math.floor(pendingGap / 2)

  const candidates = todos.filter((todo) => {
    if (todo.done) return false
    return collabMap[todo.id]?.assignee === fromActor
  })

  const suggestions: RebalanceSuggestionV12[] = candidates
    .slice(0, moveCount)
    .map((todo) => ({
      todoId: todo.id,
      content: todo.content,
      fromActor,
      toActor,
      reason: `Balance pending workload (${fromActor} has ${pendingGap} more pending)`,
    }))

  return {
    needsRebalance: suggestions.length > 0,
    busierActor: fromActor,
    pendingGap,
    suggestions,
  }
}

export function buildTodosCollabV12Report(
  todos: ReadonlyArray<CollabTodoInput>,
  collabMap: TodoCollabMap = {},
): TodosCollabV12Report {
  const v11 = buildTodosCollabV11Report(todos, collabMap)
  const momentum = computeCollabMomentumV12(todos, collabMap)
  const rebalance = suggestRebalanceV12(todos, collabMap, v11)

  return {
    v11,
    momentum,
    rebalance,
  }
}
