import type { TodoCollabMeta, TodoCollabMap } from './todosCollab.ts'
import type { CollabTodoInput } from './todos-collab-v6.ts'
import type { CollabActorV14 } from './todos-collab-v14.ts'
import {
  buildTodosCollabV16Report,
  computeActorCompletionComparisonV16,
  type ActorCompletionComparisonV16,
  type TodosCollabV16Report,
} from './todos-collab-v16.ts'

export interface HandoffRecordV17 {
  todoId: number
  fromActor: CollabActorV14
  toActor: CollabActorV14
  at: string
  reason?: string
}

export interface HandoffChainSummaryV17 {
  totalHandoffs: number
  sentByActor: Record<CollabActorV14, number>
  receivedByActor: Record<CollabActorV14, number>
  pingPongTodoIds: number[]
  latestHandoffByTodo: Record<number, HandoffRecordV17>
}

export type WorkloadBalanceStatusV17 =
  | 'balanced'
  | 'slight_imbalance'
  | 'imbalanced'

export interface WorkloadBalanceV17 {
  openCounts: Record<CollabActorV14, number>
  openShare: Record<CollabActorV14, number>
  fairnessScore: number
  status: WorkloadBalanceStatusV17
  overloadedActor: CollabActorV14 | null
}

export interface CollabRitualV17 {
  id: string
  title: string
  cadenceDays: number
  lastCompletedAt?: string
  owner?: CollabActorV14
}

export interface RitualStatusV17 {
  id: string
  title: string
  owner: CollabActorV14 | null
  due: boolean
  overdueDays: number
  nextDueAt: string
}

export interface CollabEntryWithHandoffsV17 extends Omit<TodoCollabMeta, 'checkins' | 'updatedAt'> {
  assignee?: CollabActorV14
  checkins?: Array<{ author?: CollabActorV14; actor?: CollabActorV14; at: string }>
  updatedAt?: string
  handoffs?: HandoffRecordV17[]
}

export interface TodosCollabV17Options {
  handoffs?: ReadonlyArray<HandoffRecordV17>
  rituals?: ReadonlyArray<CollabRitualV17>
  nowIso?: string
}

export interface TodosCollabV17Report {
  v16: TodosCollabV16Report
  handoffChain: HandoffChainSummaryV17
  workloadBalance: WorkloadBalanceV17
  ritualStatuses: RitualStatusV17[]
}

const MS_PER_DAY = 24 * 60 * 60 * 1000

export function buildHandoffChainSummaryV17(
  handoffs: ReadonlyArray<HandoffRecordV17> = [],
): HandoffChainSummaryV17 {
  const sentByActor: Record<CollabActorV14, number> = { tangwz: 0, lixq: 0 }
  const receivedByActor: Record<CollabActorV14, number> = { tangwz: 0, lixq: 0 }
  const countByTodo = new Map<number, number>()
  const latestHandoffByTodo: Record<number, HandoffRecordV17> = {}

  const sorted = [...handoffs].sort((a, b) => a.at.localeCompare(b.at))

  for (const record of sorted) {
    if (record.fromActor === record.toActor) continue
    sentByActor[record.fromActor] += 1
    receivedByActor[record.toActor] += 1
    countByTodo.set(record.todoId, (countByTodo.get(record.todoId) ?? 0) + 1)
    latestHandoffByTodo[record.todoId] = record
  }

  const pingPongTodoIds: number[] = []
  for (const [todoId, count] of countByTodo.entries()) {
    if (count >= 2) {
      pingPongTodoIds.push(todoId)
    }
  }
  pingPongTodoIds.sort((a, b) => a - b)

  return {
    totalHandoffs: sentByActor.tangwz + sentByActor.lixq,
    sentByActor,
    receivedByActor,
    pingPongTodoIds,
    latestHandoffByTodo,
  }
}

export function computeWorkloadBalanceV17(
  todos: ReadonlyArray<CollabTodoInput>,
  collabMap: TodoCollabMap = {},
  comparison?: ActorCompletionComparisonV16,
): WorkloadBalanceV17 {
  const comp = comparison ?? computeActorCompletionComparisonV16(todos, collabMap)
  const tangwzOpen = comp.actors.tangwz.openCount
  const lixqOpen = comp.actors.lixq.openCount
  const totalOpen = tangwzOpen + lixqOpen

  const openShare: Record<CollabActorV14, number> =
    totalOpen > 0
      ? {
          tangwz: Number((tangwzOpen / totalOpen).toFixed(2)),
          lixq: Number((lixqOpen / totalOpen).toFixed(2)),
        }
      : { tangwz: 0.5, lixq: 0.5 }

  const openGapRatio =
    totalOpen > 0 ? Math.abs(tangwzOpen - lixqOpen) / totalOpen : 0
  const penalty = openGapRatio * 70 + comp.rateGap * 30
  const fairnessScore = Math.max(0, Math.round(100 - penalty))

  let status: WorkloadBalanceStatusV17 = 'balanced'
  if (fairnessScore < 60) {
    status = 'imbalanced'
  } else if (fairnessScore < 85) {
    status = 'slight_imbalance'
  }

  let overloadedActor: CollabActorV14 | null = null
  if (tangwzOpen > lixqOpen) {
    overloadedActor = 'tangwz'
  } else if (lixqOpen > tangwzOpen) {
    overloadedActor = 'lixq'
  }

  return {
    openCounts: { tangwz: tangwzOpen, lixq: lixqOpen },
    openShare,
    fairnessScore,
    status,
    overloadedActor,
  }
}

export function evaluateCollabRitualsV17(
  rituals: ReadonlyArray<CollabRitualV17> = [],
  nowIso = new Date().toISOString(),
): RitualStatusV17[] {
  const nowMs = Date.parse(nowIso)

  return rituals.map((ritual) => {
    const cadenceDays = Math.max(1, Math.floor(ritual.cadenceDays))
    if (!ritual.lastCompletedAt) {
      return {
        id: ritual.id,
        title: ritual.title,
        owner: ritual.owner ?? null,
        due: true,
        overdueDays: cadenceDays,
        nextDueAt: nowIso,
      }
    }

    const lastMs = Date.parse(ritual.lastCompletedAt)
    const nextDueMs = lastMs + cadenceDays * MS_PER_DAY
    const diffMs = nowMs - nextDueMs
    const due = diffMs >= 0
    const overdueDays = due ? Math.floor(diffMs / MS_PER_DAY) : 0

    return {
      id: ritual.id,
      title: ritual.title,
      owner: ritual.owner ?? null,
      due,
      overdueDays,
      nextDueAt: new Date(nextDueMs).toISOString(),
    }
  })
}

export function mergeCollabEntriesV17(
  local: CollabEntryWithHandoffsV17 | undefined,
  remote: CollabEntryWithHandoffsV17 | undefined,
): CollabEntryWithHandoffsV17 {
  if (!local && !remote) return { checkins: [], handoffs: [] }
  if (!local) return { ...remote, checkins: [...(remote?.checkins ?? [])], handoffs: [...(remote?.handoffs ?? [])] }
  if (!remote) return { ...local, checkins: [...(local?.checkins ?? [])], handoffs: [...(local?.handoffs ?? [])] }

  const localUpdated = local.updatedAt ?? ''
  const remoteUpdated = remote.updatedAt ?? ''
  const preferRemote = remoteUpdated > localUpdated

  const assignee = preferRemote
    ? (remote.assignee ?? local.assignee)
    : (local.assignee ?? remote.assignee)

  const checkinMap = new Map<string, { author?: CollabActorV14; actor?: CollabActorV14; at: string }>()
  for (const c of [...(local.checkins ?? []), ...(remote.checkins ?? [])]) {
    const who = (c as { author?: CollabActorV14; actor?: CollabActorV14 }).author ??
      (c as { actor?: CollabActorV14 }).actor ??
      'unknown'
    const key = `${who}|${c.at}`
    if (!checkinMap.has(key)) {
      checkinMap.set(key, c as { author?: CollabActorV14; actor?: CollabActorV14; at: string })
    }
  }
  const checkins = [...checkinMap.values()].sort((a, b) => a.at.localeCompare(b.at))

  const handoffMap = new Map<string, HandoffRecordV17>()
  for (const h of [...(local.handoffs ?? []), ...(remote.handoffs ?? [])]) {
    const key = `${h.todoId}|${h.fromActor}|${h.toActor}|${h.at}`
    if (!handoffMap.has(key)) {
      handoffMap.set(key, h)
    }
  }
  const handoffs = [...handoffMap.values()].sort((a, b) => a.at.localeCompare(b.at))

  const updatedAt = preferRemote ? remote.updatedAt : local.updatedAt

  return {
    ...local,
    ...remote,
    assignee,
    checkins,
    handoffs,
    ...(updatedAt ? { updatedAt } : {}),
  }
}

export function buildTodosCollabV17Report(
  todos: ReadonlyArray<CollabTodoInput>,
  collabMap: TodoCollabMap = {},
  options: TodosCollabV17Options = {},
): TodosCollabV17Report {
  const v16 = buildTodosCollabV16Report(todos, collabMap)
  const handoffChain = buildHandoffChainSummaryV17(options.handoffs)
  const workloadBalance = computeWorkloadBalanceV17(
    todos,
    collabMap,
    v16.completionComparison,
  )
  const ritualStatuses = evaluateCollabRitualsV17(
    options.rituals,
    options.nowIso,
  )

  return {
    v16,
    handoffChain,
    workloadBalance,
    ritualStatuses,
  }
}
