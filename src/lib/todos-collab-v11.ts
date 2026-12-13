import type { TodoCollabMap } from './todosCollab.ts'
import type { CollabTodoInput } from './todos-collab-v6.ts'
import {
  buildCollabActivityDigest,
  type CollabActivityDigest,
} from './todos-collab-v10.ts'

export interface ActorWorkloadV11 {
  actor: 'tangwz' | 'lixq' | 'shared'
  total: number
  completed: number
  pending: number
  completionRate: number
}

export interface CollabBalanceReportV11 {
  actors: Record<'tangwz' | 'lixq' | 'shared', ActorWorkloadV11>
  balanceScore: number
  busierActor: 'tangwz' | 'lixq' | 'balanced'
}

export interface TodosCollabV11Report {
  digest: CollabActivityDigest
  balance: CollabBalanceReportV11
  pendingTangwz: CollabTodoInput[]
  pendingLixq: CollabTodoInput[]
}

export function computeCollabBalanceV11(
  todos: ReadonlyArray<CollabTodoInput>,
  collabMap: TodoCollabMap = {},
): CollabBalanceReportV11 {
  const counts: Record<'tangwz' | 'lixq' | 'shared', { total: number; completed: number }> = {
    tangwz: { total: 0, completed: 0 },
    lixq: { total: 0, completed: 0 },
    shared: { total: 0, completed: 0 },
  }

  for (const todo of todos) {
    const meta = collabMap[todo.id]
    const assignee = meta?.assignee ?? 'shared'
    const bucket = counts[assignee] ?? counts.shared
    bucket.total += 1
    if (todo.done) bucket.completed += 1
  }

  const buildActor = (actor: 'tangwz' | 'lixq' | 'shared'): ActorWorkloadV11 => {
    const { total, completed } = counts[actor]
    const pending = Math.max(0, total - completed)
    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0
    return { actor, total, completed, pending, completionRate }
  }

  const tangwz = buildActor('tangwz')
  const lixq = buildActor('lixq')
  const shared = buildActor('shared')

  const maxPending = Math.max(tangwz.pending, lixq.pending)
  const minPending = Math.min(tangwz.pending, lixq.pending)
  const balanceScore =
    maxPending === 0 ? 100 : Math.round((minPending / maxPending) * 100)

  let busierActor: 'tangwz' | 'lixq' | 'balanced' = 'balanced'
  if (tangwz.pending > lixq.pending) busierActor = 'tangwz'
  else if (lixq.pending > tangwz.pending) busierActor = 'lixq'

  return {
    actors: { tangwz, lixq, shared },
    balanceScore,
    busierActor,
  }
}

export function getPendingHandoffsV11(
  todos: ReadonlyArray<CollabTodoInput>,
  collabMap: TodoCollabMap = {},
  actor: 'tangwz' | 'lixq',
): CollabTodoInput[] {
  return todos.filter((todo) => {
    if (todo.done) return false
    const meta = collabMap[todo.id]
    return meta?.assignee === actor || meta?.assignee === 'shared'
  })
}

export function buildTodosCollabV11Report(
  todos: ReadonlyArray<CollabTodoInput>,
  collabMap: TodoCollabMap = {},
): TodosCollabV11Report {
  return {
    digest: buildCollabActivityDigest(todos, { collabMap }),
    balance: computeCollabBalanceV11(todos, collabMap),
    pendingTangwz: getPendingHandoffsV11(todos, collabMap, 'tangwz'),
    pendingLixq: getPendingHandoffsV11(todos, collabMap, 'lixq'),
  }
}
