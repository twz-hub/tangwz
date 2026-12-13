import type {
  TodoAssignee,
  TodoCollabCheckin,
  TodoCollabMap,
  TodoCollabMeta,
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

function addDays(dateStr: string, days: number): string {
  const base = new Date(`${dateStr}T00:00:00Z`)
  if (Number.isNaN(base.getTime())) return dateStr
  base.setUTCDate(base.getUTCDate() + days)
  return base.toISOString().slice(0, 10)
}

// ---------------------------------------------------------------------------
// 1. Conflict-Safe Batch Collab Merge
// ---------------------------------------------------------------------------

export interface CollabMergeConflict {
  todoId: string
  winner: 'local' | 'remote'
  reason: 'newer-timestamp' | 'tie-breaker'
  localUpdatedAt: number
  remoteUpdatedAt: number
}

export interface CollabMergeResult {
  merged: TodoCollabMap
  conflicts: CollabMergeConflict[]
  mergedCount: number
}

function mergeCheckins(
  localCheckins: ReadonlyArray<TodoCollabCheckin> | undefined,
  remoteCheckins: ReadonlyArray<TodoCollabCheckin> | undefined,
): TodoCollabCheckin[] | undefined {
  const byId = new Map<string, TodoCollabCheckin>()
  for (const item of localCheckins ?? []) {
    byId.set(item.id, item)
  }
  for (const item of remoteCheckins ?? []) {
    const existing = byId.get(item.id)
    if (!existing || item.createdAt >= existing.createdAt) {
      byId.set(item.id, item)
    }
  }
  if (byId.size === 0) return undefined
  return [...byId.values()]
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(-20)
}

export function mergeCollabMaps(
  local: TodoCollabMap,
  remote: TodoCollabMap,
  options: {
    prefer?: 'local' | 'remote'
  } = {},
): CollabMergeResult {
  const prefer = options.prefer ?? 'remote'
  const allIds = new Set([...Object.keys(local), ...Object.keys(remote)])
  const merged: TodoCollabMap = {}
  const conflicts: CollabMergeConflict[] = []

  for (const todoId of allIds) {
    const l = local[todoId]
    const r = remote[todoId]

    if (l && !r) {
      merged[todoId] = { ...l, ...(l.checkins ? { checkins: [...l.checkins] } : {}) }
      continue
    }
    if (!l && r) {
      merged[todoId] = { ...r, ...(r.checkins ? { checkins: [...r.checkins] } : {}) }
      continue
    }
    if (!l || !r) continue

    const lTs = l.updatedAt ?? 0
    const rTs = r.updatedAt ?? 0

    let winner: 'local' | 'remote'
    let reason: CollabMergeConflict['reason']
    if (lTs !== rTs) {
      winner = lTs > rTs ? 'local' : 'remote'
      reason = 'newer-timestamp'
    } else {
      winner = prefer
      reason = 'tie-breaker'
    }

    const primary = winner === 'local' ? l : r
    const secondary = winner === 'local' ? r : l
    const combinedCheckins = mergeCheckins(l.checkins, r.checkins)

    merged[todoId] = {
      ...secondary,
      ...primary,
      ...(combinedCheckins ? { checkins: combinedCheckins } : {}),
      updatedAt: Math.max(lTs, rTs) || undefined,
    }

    conflicts.push({
      todoId,
      winner,
      reason,
      localUpdatedAt: lTs,
      remoteUpdatedAt: rTs,
    })
  }

  return {
    merged,
    conflicts,
    mergedCount: Object.keys(merged).length,
  }
}

// ---------------------------------------------------------------------------
// 2. Weekly Focus Plan & Capacity Allocation
// ---------------------------------------------------------------------------

export type FocusBucket = 'overdue' | 'due-soon' | 'handoff-pending' | 'backlog-fit'

export interface WeeklyFocusItem {
  todoId: number
  content: string
  assignee: TodoAssignee
  effortPoints: number
  bucket: FocusBucket
  targetDate?: string
}

export interface WeeklyFocusPlan {
  windowStart: string
  windowEnd: string
  planned: WeeklyFocusItem[]
  deferred: WeeklyFocusItem[]
  pointsByAssignee: Record<TodoAssignee, number>
}

export function buildWeeklyFocusPlan(
  todos: ReadonlyArray<CollabTodoInput>,
  options: {
    collabMap?: TodoCollabMap
    assignees?: Record<string, TodoAssignee>
    todayStr?: string
    windowDays?: number
    maxPointsPerPartner?: number
  } = {},
): WeeklyFocusPlan {
  const windowStart = options.todayStr ?? new Date().toISOString().slice(0, 10)
  const windowDays = Math.max(1, options.windowDays ?? 7)
  const windowEnd = addDays(windowStart, windowDays)
  const maxPoints = Math.max(1, options.maxPointsPerPartner ?? 13)

  const candidates: WeeklyFocusItem[] = []

  for (const todo of todos) {
    if (todo.done) continue
    const meta = options.collabMap?.[String(todo.id)]
    const assignee = resolveAssignee(todo, meta, options.assignees)
    const effortPoints = resolvePoints(meta)
    const targetDate = meta?.targetDate
    const hasHandoff = (meta?.handoff ?? 'none') !== 'none'

    let bucket: FocusBucket = 'backlog-fit'
    if (targetDate && targetDate < windowStart) {
      bucket = 'overdue'
    } else if (targetDate && targetDate <= windowEnd) {
      bucket = 'due-soon'
    } else if (hasHandoff) {
      bucket = 'handoff-pending'
    }

    candidates.push({
      todoId: todo.id,
      content: todo.content,
      assignee,
      effortPoints,
      bucket,
      targetDate,
    })
  }

  const bucketOrder: Record<FocusBucket, number> = {
    overdue: 0,
    'due-soon': 1,
    'handoff-pending': 2,
    'backlog-fit': 3,
  }

  candidates.sort((a, b) => {
    if (bucketOrder[a.bucket] !== bucketOrder[b.bucket]) {
      return bucketOrder[a.bucket] - bucketOrder[b.bucket]
    }
    return a.effortPoints - b.effortPoints
  })

  const pointsByAssignee: Record<TodoAssignee, number> = {
    tangwz: 0,
    lixq: 0,
    shared: 0,
  }
  const planned: WeeklyFocusItem[] = []
  const deferred: WeeklyFocusItem[] = []

  for (const item of candidates) {
    if (pointsByAssignee[item.assignee] + item.effortPoints <= maxPoints) {
      planned.push(item)
      pointsByAssignee[item.assignee] += item.effortPoints
    } else {
      deferred.push(item)
    }
  }

  return {
    windowStart,
    windowEnd,
    planned,
    deferred,
    pointsByAssignee,
  }
}

// ---------------------------------------------------------------------------
// 3. Couple Collaboration Health Score
// ---------------------------------------------------------------------------

export type CollabHealthGrade = 'excellent' | 'good' | 'attention' | 'critical'

export interface CollabHealthReport {
  score: number
  grade: CollabHealthGrade
  metrics: {
    totalTodos: number
    completedTodos: number
    overdueCount: number
    blockedCount: number
    pendingHandoffCount: number
    recentCheckinCount: number
  }
  recommendations: string[]
}

export function evaluateCollabHealth(
  todos: ReadonlyArray<CollabTodoInput>,
  options: {
    collabMap?: TodoCollabMap
    todayStr?: string
    nowTs?: number
    recentWindowMs?: number
  } = {},
): CollabHealthReport {
  const todayStr = options.todayStr ?? new Date().toISOString().slice(0, 10)
  const nowTs = options.nowTs ?? Date.now()
  const recentWindowMs = options.recentWindowMs ?? 7 * 24 * 60 * 60 * 1000
  const cutoffTs = nowTs - recentWindowMs

  let completedTodos = 0
  let overdueCount = 0
  let blockedCount = 0
  let pendingHandoffCount = 0
  let recentCheckinCount = 0

  for (const todo of todos) {
    const meta = options.collabMap?.[String(todo.id)]
    if (todo.done) {
      completedTodos += 1
    } else {
      if (meta?.targetDate && meta.targetDate < todayStr) overdueCount += 1
      if (meta?.blocker === 'blocked' || meta?.blocker === 'waiting-external') blockedCount += 1
      if ((meta?.handoff ?? 'none') !== 'none') pendingHandoffCount += 1
    }

    for (const chk of meta?.checkins ?? []) {
      if (chk.createdAt >= cutoffTs) recentCheckinCount += 1
    }
  }

  let score = 85
  score -= overdueCount * 12
  score -= blockedCount * 10
  score -= pendingHandoffCount * 5
  score += Math.min(10, recentCheckinCount * 2)
  if (todos.length > 0 && completedTodos / todos.length >= 0.5) {
    score += 5
  }
  score = Math.max(0, Math.min(100, Math.round(score)))

  let grade: CollabHealthGrade = 'excellent'
  if (score < 50) grade = 'critical'
  else if (score < 70) grade = 'attention'
  else if (score < 85) grade = 'good'

  const recommendations: string[] = []
  if (overdueCount > 0) recommendations.push(`优先清理 ${overdueCount} 项已逾期任务`)
  if (blockedCount > 0) recommendations.push(`同步处理 ${blockedCount} 项受阻或等待外部反馈任务`)
  if (pendingHandoffCount > 0) recommendations.push(`跟进 ${pendingHandoffCount} 项待交接或待确认事项`)
  if (recentCheckinCount === 0 && todos.length > 0) {
    recommendations.push('近期暂无协作打卡，建议补充进度同步')
  }

  return {
    score,
    grade,
    metrics: {
      totalTodos: todos.length,
      completedTodos,
      overdueCount,
      blockedCount,
      pendingHandoffCount,
      recentCheckinCount,
    },
    recommendations,
  }
}

// ---------------------------------------------------------------------------
// 4. Partner Momentum & Streak Summary
// ---------------------------------------------------------------------------

export interface PartnerMomentum {
  partner: 'tangwz' | 'lixq'
  completedCount: number
  completedPoints: number
  checkinCount: number
}

export interface PartnerMomentumReport {
  tangwz: PartnerMomentum
  lixq: PartnerMomentum
  sharedCompletedCount: number
  totalCompleted: number
  totalPointsCompleted: number
  leadingPartner: 'tangwz' | 'lixq' | 'tied'
}

export function computePartnerMomentum(
  todos: ReadonlyArray<CollabTodoInput>,
  options: {
    collabMap?: TodoCollabMap
    assignees?: Record<string, TodoAssignee>
  } = {},
): PartnerMomentumReport {
  const tangwz: PartnerMomentum = { partner: 'tangwz', completedCount: 0, completedPoints: 0, checkinCount: 0 }
  const lixq: PartnerMomentum = { partner: 'lixq', completedCount: 0, completedPoints: 0, checkinCount: 0 }
  let sharedCompletedCount = 0
  let totalCompleted = 0
  let totalPointsCompleted = 0

  for (const todo of todos) {
    const meta = options.collabMap?.[String(todo.id)]
    for (const chk of meta?.checkins ?? []) {
      if (chk.author === 'tangwz') tangwz.checkinCount += 1
      else if (chk.author === 'lixq') lixq.checkinCount += 1
    }

    if (!todo.done) continue

    const assignee = resolveAssignee(todo, meta, options.assignees)
    const points = resolvePoints(meta)
    totalCompleted += 1
    totalPointsCompleted += points

    if (assignee === 'shared') {
      sharedCompletedCount += 1
    } else if (assignee === 'tangwz') {
      tangwz.completedCount += 1
      tangwz.completedPoints += points
    } else {
      lixq.completedCount += 1
      lixq.completedPoints += points
    }
  }

  let leadingPartner: PartnerMomentumReport['leadingPartner'] = 'tied'
  if (tangwz.completedPoints > lixq.completedPoints) leadingPartner = 'tangwz'
  else if (lixq.completedPoints > tangwz.completedPoints) leadingPartner = 'lixq'

  return {
    tangwz,
    lixq,
    sharedCompletedCount,
    totalCompleted,
    totalPointsCompleted,
    leadingPartner,
  }
}
