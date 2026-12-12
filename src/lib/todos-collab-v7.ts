import type {
  TodoAssignee,
  TodoCollabCheckin,
  TodoCollabMap,
  TodoCollabMeta,
  TodoSubtask,
} from './todosCollab.ts'
import { isTodoAssignee } from './todosCollab.ts'
import type { CollabTodoInput } from './todos-collab-v6.ts'

function resolveAssignee(
  todo: CollabTodoInput,
  meta?: TodoCollabMeta,
  assignees?: Record<string, TodoAssignee>,
): TodoAssignee {
  if (meta?.assignee && isTodoAssignee(meta.assignee)) return meta.assignee
  const fallback = assignees?.[String(todo.id)]
  if (fallback && isTodoAssignee(fallback)) return fallback
  return todo.author === 'lixq' ? 'lixq' : 'tangwz'
}

function resolvePoints(meta?: TodoCollabMeta): number {
  if (typeof meta?.effortPoints === 'number' && Number.isFinite(meta.effortPoints)) {
    return Math.max(1, Math.min(13, Math.round(meta.effortPoints)))
  }
  return 1
}

// ---------------------------------------------------------------------------
// 1. Shared Milestone & Sprint Progress
// ---------------------------------------------------------------------------

export type MilestoneHealth = 'completed' | 'on-track' | 'at-risk' | 'stalled'

export interface CollabMilestoneBucket {
  key: string
  label: string
  totalCount: number
  completedCount: number
  blockedCount: number
  totalPoints: number
  completedPoints: number
  completionRate: number
  health: MilestoneHealth
}

export interface CollabMilestoneProgressReport {
  overallCompletionRate: number
  overallPointsRate: number
  totalTodos: number
  completedTodos: number
  buckets: CollabMilestoneBucket[]
}

export function computeCollabMilestoneProgress(
  todos: ReadonlyArray<CollabTodoInput>,
  options: {
    collabMap?: TodoCollabMap
    todayStr?: string
  } = {},
): CollabMilestoneProgressReport {
  const todayStr = options.todayStr ?? new Date().toISOString().slice(0, 10)
  const bucketMap = new Map<
    string,
    {
      label: string
      totalCount: number
      completedCount: number
      blockedCount: number
      totalPoints: number
      completedPoints: number
      overdueCount: number
    }
  >()

  let totalTodos = 0
  let completedTodos = 0
  let totalPointsAll = 0
  let completedPointsAll = 0

  for (const todo of todos) {
    const meta = options.collabMap?.[String(todo.id)]
    const points = resolvePoints(meta)
    totalTodos += 1
    totalPointsAll += points
    if (todo.done) {
      completedTodos += 1
      completedPointsAll += points
    }

    const key = meta?.targetDate ? meta.targetDate.slice(0, 7) : 'unscheduled'
    const label = meta?.targetDate ? `${meta.targetDate.slice(0, 7)} 计划` : '未排期事项'

    const bucket = bucketMap.get(key) ?? {
      label,
      totalCount: 0,
      completedCount: 0,
      blockedCount: 0,
      totalPoints: 0,
      completedPoints: 0,
      overdueCount: 0,
    }

    bucket.totalCount += 1
    bucket.totalPoints += points
    if (todo.done) {
      bucket.completedCount += 1
      bucket.completedPoints += points
    } else {
      if (meta?.blocker === 'blocked' || meta?.blocker === 'waiting-external') {
        bucket.blockedCount += 1
      }
      if (meta?.targetDate && meta.targetDate < todayStr) {
        bucket.overdueCount += 1
      }
    }

    bucketMap.set(key, bucket)
  }

  const buckets: CollabMilestoneBucket[] = Array.from(bucketMap.entries())
    .sort(([a], [b]) => {
      if (a === 'unscheduled') return 1
      if (b === 'unscheduled') return -1
      return a.localeCompare(b)
    })
    .map(([key, b]) => {
      const completionRate = b.totalPoints > 0 ? Math.round((b.completedPoints / b.totalPoints) * 100) : 100
      let health: MilestoneHealth = 'on-track'
      if (b.completedCount === b.totalCount && b.totalCount > 0) {
        health = 'completed'
      } else if (b.overdueCount > 0 || b.blockedCount > b.totalCount / 2) {
        health = 'stalled'
      } else if (b.blockedCount > 0) {
        health = 'at-risk'
      }

      return {
        key,
        label: b.label,
        totalCount: b.totalCount,
        completedCount: b.completedCount,
        blockedCount: b.blockedCount,
        totalPoints: b.totalPoints,
        completedPoints: b.completedPoints,
        completionRate,
        health,
      }
    })

  return {
    overallCompletionRate: totalTodos > 0 ? Math.round((completedTodos / totalTodos) * 100) : 100,
    overallPointsRate: totalPointsAll > 0 ? Math.round((completedPointsAll / totalPointsAll) * 100) : 100,
    totalTodos,
    completedTodos,
    buckets,
  }
}

// ---------------------------------------------------------------------------
// 2. Conflict-Free Batch Status Sync (LWW + Union Merge)
// ---------------------------------------------------------------------------

export interface CollabBatchSyncResult {
  mergedMap: TodoCollabMap
  addedIds: string[]
  updatedIds: string[]
  conflictsResolved: number
}

function mergeSubtasks(local?: TodoSubtask[], remote?: TodoSubtask[]): TodoSubtask[] | undefined {
  if (!local?.length && !remote?.length) return undefined
  const byId = new Map<string, TodoSubtask>()
  for (const item of local ?? []) {
    byId.set(item.id, { ...item })
  }
  for (const item of remote ?? []) {
    const existing = byId.get(item.id)
    if (!existing) {
      byId.set(item.id, { ...item })
    } else {
      byId.set(item.id, {
        ...existing,
        title: item.title || existing.title,
        assignee: item.assignee ?? existing.assignee,
        done: existing.done || item.done,
      })
    }
  }
  const merged = Array.from(byId.values())
  return merged.length > 0 ? merged : undefined
}

function mergeCheckins(local?: TodoCollabCheckin[], remote?: TodoCollabCheckin[]): TodoCollabCheckin[] | undefined {
  if (!local?.length && !remote?.length) return undefined
  const byId = new Map<string, TodoCollabCheckin>()
  for (const chk of local ?? []) {
    byId.set(chk.id, { ...chk })
  }
  for (const chk of remote ?? []) {
    if (!byId.has(chk.id)) {
      byId.set(chk.id, { ...chk })
    }
  }
  const merged = Array.from(byId.values()).sort((a, b) => a.createdAt - b.createdAt)
  return merged.length > 0 ? merged.slice(-20) : undefined
}

export function mergeCollabBatchSync(
  localMap: TodoCollabMap,
  remoteMap: TodoCollabMap,
): CollabBatchSyncResult {
  const mergedMap: TodoCollabMap = {}
  const addedIds: string[] = []
  const updatedIds: string[] = []
  let conflictsResolved = 0

  const allKeys = new Set([...Object.keys(localMap), ...Object.keys(remoteMap)])

  for (const key of allKeys) {
    const local = localMap[key]
    const remote = remoteMap[key]

    if (!local && remote) {
      mergedMap[key] = { ...remote }
      addedIds.push(key)
      continue
    }
    if (local && !remote) {
      mergedMap[key] = { ...local }
      continue
    }
    if (!local || !remote) continue

    const localTs = local.updatedAt ?? 0
    const remoteTs = remote.updatedAt ?? 0
    const remoteWins = remoteTs > localTs

    if (localTs !== remoteTs) {
      conflictsResolved += 1
    }
    if (remoteWins) {
      updatedIds.push(key)
    }

    const winner = remoteWins ? remote : local
    const loser = remoteWins ? local : remote

    const merged: TodoCollabMeta = {
      ...loser,
      ...winner,
      updatedAt: Math.max(localTs, remoteTs) || undefined,
    }

    const subtasks = mergeSubtasks(local.subtasks, remote.subtasks)
    if (subtasks) merged.subtasks = subtasks
    else delete merged.subtasks

    const checkins = mergeCheckins(local.checkins, remote.checkins)
    if (checkins) merged.checkins = checkins
    else delete merged.checkins

    mergedMap[key] = merged
  }

  return {
    mergedMap,
    addedIds,
    updatedIds,
    conflictsResolved,
  }
}

// ---------------------------------------------------------------------------
// 3. Partner Handoff & Co-Working Readiness
// ---------------------------------------------------------------------------

export interface HandoffReadinessItem {
  todoId: number
  content: string
  assignee: TodoAssignee
  handoff: NonNullable<TodoCollabMeta['handoff']>
  ready: boolean
  missingReasons: string[]
}

export interface HandoffReadinessReport {
  readinessScore: number
  readyCount: number
  needsContextCount: number
  items: HandoffReadinessItem[]
}

export function evaluateHandoffReadiness(
  todos: ReadonlyArray<CollabTodoInput>,
  options: {
    collabMap?: TodoCollabMap
    assignees?: Record<string, TodoAssignee>
  } = {},
): HandoffReadinessReport {
  const items: HandoffReadinessItem[] = []

  for (const todo of todos) {
    if (todo.done) continue
    const meta = options.collabMap?.[String(todo.id)]
    const handoff = meta?.handoff ?? 'none'
    if (handoff === 'none') continue

    const assignee = resolveAssignee(todo, meta, options.assignees)
    const missingReasons: string[] = []

    const hasNote = Boolean(meta?.note && meta.note.trim().length > 0)
    const hasCheckin = Boolean(meta?.checkins && meta.checkins.length > 0)
    if (!hasNote && !hasCheckin) {
      missingReasons.push('缺少交接说明或打卡记录')
    }

    if (meta?.blocker === 'blocked') {
      missingReasons.push('当前处于受阻状态')
    }

    items.push({
      todoId: todo.id,
      content: todo.content,
      assignee,
      handoff,
      ready: missingReasons.length === 0,
      missingReasons,
    })
  }

  const readyCount = items.filter((i) => i.ready).length
  const needsContextCount = items.length - readyCount
  const readinessScore = items.length > 0 ? Math.round((readyCount / items.length) * 100) : 100

  return {
    readinessScore,
    readyCount,
    needsContextCount,
    items,
  }
}

// ---------------------------------------------------------------------------
// 4. Weekly Collab Retrospective Summary
// ---------------------------------------------------------------------------

export interface CollabRetroSummary {
  completedCount: number
  pendingCount: number
  completedPoints: number
  pendingPoints: number
  topPartner: 'tangwz' | 'lixq' | 'balanced' | 'none'
  focusRecommendations: string[]
}

export function buildCollabRetroSummary(
  todos: ReadonlyArray<CollabTodoInput>,
  options: {
    collabMap?: TodoCollabMap
    assignees?: Record<string, TodoAssignee>
  } = {},
): CollabRetroSummary {
  let completedCount = 0
  let pendingCount = 0
  let completedPoints = 0
  let pendingPoints = 0
  let tangwzCompletedPoints = 0
  let lixqCompletedPoints = 0
  let blockedPendingCount = 0

  for (const todo of todos) {
    const meta = options.collabMap?.[String(todo.id)]
    const assignee = resolveAssignee(todo, meta, options.assignees)
    const points = resolvePoints(meta)

    if (todo.done) {
      completedCount += 1
      completedPoints += points
      if (assignee === 'tangwz') tangwzCompletedPoints += points
      else if (assignee === 'lixq') lixqCompletedPoints += points
    } else {
      pendingCount += 1
      pendingPoints += points
      if (meta?.blocker === 'blocked' || meta?.blocker === 'waiting-external') {
        blockedPendingCount += 1
      }
    }
  }

  let topPartner: CollabRetroSummary['topPartner'] = 'none'
  if (tangwzCompletedPoints > 0 || lixqCompletedPoints > 0) {
    if (tangwzCompletedPoints === lixqCompletedPoints) {
      topPartner = 'balanced'
    } else {
      topPartner = tangwzCompletedPoints > lixqCompletedPoints ? 'tangwz' : 'lixq'
    }
  }

  const focusRecommendations: string[] = []
  if (blockedPendingCount > 0) {
    focusRecommendations.push(`优先解除 ${blockedPendingCount} 项受阻或等外部的待办`)
  }
  if (pendingPoints > completedPoints && pendingCount > 0) {
    focusRecommendations.push('下周可适当拆分高点数任务，保持双人节奏均衡')
  }
  if (focusRecommendations.length === 0 && pendingCount === 0 && completedCount > 0) {
    focusRecommendations.push('本期协作事项已全部清空，可共同规划下一阶段目标')
  }

  return {
    completedCount,
    pendingCount,
    completedPoints,
    pendingPoints,
    topPartner,
    focusRecommendations,
  }
}
