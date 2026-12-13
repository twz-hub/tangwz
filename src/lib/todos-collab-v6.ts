import type {
  CollabHandoffState,
  TodoAssignee,
  TodoBlockerState,
  TodoCollabMap,
  TodoCollabMeta,
} from './todosCollab.ts'
import {
  isCollabHandoffState,
  isTodoAssignee,
  isTodoBlockerState,
} from './todosCollab.ts'

export interface CollabTodoInput {
  id: number
  author: string
  content: string
  done: boolean
}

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
// 1. Collaborative Workload Balance & Fairness Score
// ---------------------------------------------------------------------------

export interface PartnerWorkloadStats {
  pendingCount: number
  completedCount: number
  pendingPoints: number
  completedPoints: number
}

export interface CollabRebalanceSuggestion {
  todoId: number
  content: string
  from: TodoAssignee
  to: TodoAssignee
  points: number
  reason: string
}

export interface CollabFairnessReport {
  fairnessScore: number
  heavierPartner: 'tangwz' | 'lixq' | 'balanced'
  tangwz: PartnerWorkloadStats
  lixq: PartnerWorkloadStats
  shared: PartnerWorkloadStats
  rebalanceSuggestions: CollabRebalanceSuggestion[]
}

export function computeCollabFairnessReport(
  todos: ReadonlyArray<CollabTodoInput>,
  options: {
    collabMap?: TodoCollabMap
    assignees?: Record<string, TodoAssignee>
  } = {},
): CollabFairnessReport {
  const tangwz: PartnerWorkloadStats = { pendingCount: 0, completedCount: 0, pendingPoints: 0, completedPoints: 0 }
  const lixq: PartnerWorkloadStats = { pendingCount: 0, completedCount: 0, pendingPoints: 0, completedPoints: 0 }
  const shared: PartnerWorkloadStats = { pendingCount: 0, completedCount: 0, pendingPoints: 0, completedPoints: 0 }

  const pendingByPartner: { tangwz: Array<{ todo: CollabTodoInput; points: number }>; lixq: Array<{ todo: CollabTodoInput; points: number }> } = {
    tangwz: [],
    lixq: [],
  }

  for (const todo of todos) {
    const meta = options.collabMap?.[String(todo.id)]
    const assignee = resolveAssignee(todo, meta, options.assignees)
    const points = resolvePoints(meta)
    const bucket = assignee === 'tangwz' ? tangwz : assignee === 'lixq' ? lixq : shared

    if (todo.done) {
      bucket.completedCount += 1
      bucket.completedPoints += points
    } else {
      bucket.pendingCount += 1
      bucket.pendingPoints += points
      if (assignee === 'tangwz' || assignee === 'lixq') {
        pendingByPartner[assignee].push({ todo, points })
      }
    }
  }

  const totalPartnerPending = tangwz.pendingPoints + lixq.pendingPoints
  const diff = Math.abs(tangwz.pendingPoints - lixq.pendingPoints)

  const fairnessScore =
    totalPartnerPending === 0 ? 100 : Math.max(0, Math.round((1 - diff / totalPartnerPending) * 100))

  let heavierPartner: 'tangwz' | 'lixq' | 'balanced' = 'balanced'
  if (totalPartnerPending > 0 && diff > 1 && diff / totalPartnerPending > 0.1) {
    heavierPartner = tangwz.pendingPoints > lixq.pendingPoints ? 'tangwz' : 'lixq'
  }

  const rebalanceSuggestions: CollabRebalanceSuggestion[] = []
  if (heavierPartner !== 'balanced') {
    const lighter: TodoAssignee = heavierPartner === 'tangwz' ? 'lixq' : 'tangwz'
    const candidates = [...pendingByPartner[heavierPartner]].sort(
      (a, b) => b.points - a.points || a.todo.id - b.todo.id,
    )
    for (const item of candidates.slice(0, 2)) {
      rebalanceSuggestions.push({
        todoId: item.todo.id,
        content: item.todo.content,
        from: heavierPartner,
        to: item.points >= 5 ? 'shared' : lighter,
        points: item.points,
        reason:
          item.points >= 5
            ? `工作量较高（${item.points} 点），建议改为双人共创分担`
            : `当前 ${heavierPartner} 待办负载较高，可由 ${lighter} 协助接手`,
      })
    }
  }

  return {
    fairnessScore,
    heavierPartner,
    tangwz,
    lixq,
    shared,
    rebalanceSuggestions,
  }
}

// ---------------------------------------------------------------------------
// 2. Handoff & Nudge Queue
// ---------------------------------------------------------------------------

export type CollabNudgePriority = 'high' | 'medium'
export type CollabNudgeKind = 'overdue' | 'blocked' | 'handoff-waiting'

export interface CollabNudgeItem {
  todoId: number
  content: string
  assignee: TodoAssignee
  nudgeTarget: TodoAssignee
  kind: CollabNudgeKind
  priority: CollabNudgePriority
  reason: string
}

export interface CollabNudgeQueue {
  items: CollabNudgeItem[]
  highPriorityCount: number
  totalCount: number
}

export function buildCollabNudgeQueue(
  todos: ReadonlyArray<CollabTodoInput>,
  options: {
    collabMap?: TodoCollabMap
    assignees?: Record<string, TodoAssignee>
    todayStr?: string
  } = {},
): CollabNudgeQueue {
  const todayStr = options.todayStr ?? new Date().toISOString().slice(0, 10)
  const items: CollabNudgeItem[] = []

  for (const todo of todos) {
    if (todo.done) continue
    const meta = options.collabMap?.[String(todo.id)]
    if (!meta) continue

    const assignee = resolveAssignee(todo, meta, options.assignees)
    const blocker: TodoBlockerState =
      meta.blocker && isTodoBlockerState(meta.blocker) ? meta.blocker : 'clear'
    const handoff: CollabHandoffState =
      meta.handoff && isCollabHandoffState(meta.handoff) ? meta.handoff : 'none'

    if (meta.targetDate && meta.targetDate < todayStr) {
      items.push({
        todoId: todo.id,
        content: todo.content,
        assignee,
        nudgeTarget: assignee,
        kind: 'overdue',
        priority: 'high',
        reason: `目标日期 ${meta.targetDate} 已逾期`,
      })
      continue
    }

    if (blocker === 'blocked' || blocker === 'waiting-external') {
      items.push({
        todoId: todo.id,
        content: todo.content,
        assignee,
        nudgeTarget: assignee,
        kind: 'blocked',
        priority: 'high',
        reason: meta.blockerReason?.trim() || (blocker === 'blocked' ? '任务受阻，需要协同排查' : '等待外部条件推进'),
      })
      continue
    }

    if (handoff === 'needs-review' || handoff === 'waiting-partner') {
      const nudgeTarget: TodoAssignee =
        assignee === 'tangwz' ? 'lixq' : assignee === 'lixq' ? 'tangwz' : 'shared'
      items.push({
        todoId: todo.id,
        content: todo.content,
        assignee,
        nudgeTarget,
        kind: 'handoff-waiting',
        priority: 'medium',
        reason: handoff === 'needs-review' ? '等待对方确认' : '等待对方接力',
      })
    }
  }

  const priorityRank: Record<CollabNudgePriority, number> = { high: 0, medium: 1 }
  items.sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority] || a.todoId - b.todoId)

  return {
    items,
    highPriorityCount: items.filter((item) => item.priority === 'high').length,
    totalCount: items.length,
  }
}

// ---------------------------------------------------------------------------
// 3. Recurring / Shared Template Suggestions
// ---------------------------------------------------------------------------

export interface CollabTemplateSuggestion {
  id: string
  title: string
  assignee: TodoAssignee
  effortPoints: number
  handoff: CollabHandoffState
  reason: string
}

const DEFAULT_TEMPLATES: ReadonlyArray<CollabTemplateSuggestion> = [
  {
    id: 'tpl-weekly-sync',
    title: '周末双人复盘与下周计划',
    assignee: 'shared',
    effortPoints: 2,
    handoff: 'co-working',
    reason: '保持双人节奏同步',
  },
  {
    id: 'tpl-grocery-run',
    title: '生活用品与零食补货清单',
    assignee: 'shared',
    effortPoints: 2,
    handoff: 'co-working',
    reason: '日常高频共同事项',
  },
  {
    id: 'tpl-date-plan',
    title: '本月约会或短途出行安排',
    assignee: 'shared',
    effortPoints: 3,
    handoff: 'needs-review',
    reason: '预留共同相处时间',
  },
  {
    id: 'tpl-bill-check',
    title: '月度账单与共同开支核对',
    assignee: 'shared',
    effortPoints: 2,
    handoff: 'waiting-partner',
    reason: '定期财务对齐',
  },
]

export function suggestCollabTemplates(
  todos: ReadonlyArray<CollabTodoInput>,
  options: {
    maxSuggestions?: number
  } = {},
): CollabTemplateSuggestion[] {
  const maxSuggestions = Math.max(1, Math.min(8, options.maxSuggestions ?? 4))
  const pendingContents = new Set(
    todos.filter((t) => !t.done).map((t) => t.content.trim().toLowerCase()),
  )

  const suggestions: CollabTemplateSuggestion[] = []
  for (const tpl of DEFAULT_TEMPLATES) {
    if (pendingContents.has(tpl.title.trim().toLowerCase())) continue
    suggestions.push(tpl)
    if (suggestions.length >= maxSuggestions) break
  }

  return suggestions
}

// ---------------------------------------------------------------------------
// 4. Collab Activity Digest
// ---------------------------------------------------------------------------

export interface CollabActivityEvent {
  todoId: number
  content: string
  actor: TodoAssignee
  kind: 'checkin' | 'update'
  summary: string
  timestamp: number
}

export interface CollabActivityDigest {
  windowHours: number
  totalEvents: number
  checkinCount: number
  updatedTodoCount: number
  mostActivePartner: 'tangwz' | 'lixq' | 'balanced' | 'none'
  recentEvents: CollabActivityEvent[]
  summary: string
}

export function buildCollabActivityDigest(
  todos: ReadonlyArray<CollabTodoInput>,
  options: {
    collabMap?: TodoCollabMap
    assignees?: Record<string, TodoAssignee>
    nowMs?: number
    windowHours?: number
    maxEvents?: number
  } = {},
): CollabActivityDigest {
  const nowMs = options.nowMs ?? Date.now()
  const windowHours = Math.max(1, options.windowHours ?? 72)
  const maxEvents = Math.max(1, options.maxEvents ?? 10)
  const cutoffMs = nowMs - windowHours * 3600 * 1000

  const events: CollabActivityEvent[] = []
  let checkinCount = 0
  let updatedTodoCount = 0
  let tangwzActivity = 0
  let lixqActivity = 0

  for (const todo of todos) {
    const meta = options.collabMap?.[String(todo.id)]
    if (!meta) continue

    const assignee = resolveAssignee(todo, meta, options.assignees)

    if (Array.isArray(meta.checkins)) {
      for (const checkin of meta.checkins) {
        if (typeof checkin.createdAt === 'number' && checkin.createdAt >= cutoffMs && checkin.createdAt <= nowMs) {
          checkinCount += 1
          if (checkin.author === 'tangwz') tangwzActivity += 1
          else if (checkin.author === 'lixq') lixqActivity += 1
          events.push({
            todoId: todo.id,
            content: todo.content,
            actor: checkin.author,
            kind: 'checkin',
            summary: checkin.message,
            timestamp: checkin.createdAt,
          })
        }
      }
    }

    if (typeof meta.updatedAt === 'number' && meta.updatedAt >= cutoffMs && meta.updatedAt <= nowMs) {
      updatedTodoCount += 1
      if (assignee === 'tangwz') tangwzActivity += 1
      else if (assignee === 'lixq') lixqActivity += 1
      events.push({
        todoId: todo.id,
        content: todo.content,
        actor: assignee,
        kind: 'update',
        summary: `更新了协作状态`,
        timestamp: meta.updatedAt,
      })
    }
  }

  events.sort((a, b) => b.timestamp - a.timestamp || a.todoId - b.todoId)
  const recentEvents = events.slice(0, maxEvents)

  let mostActivePartner: 'tangwz' | 'lixq' | 'balanced' | 'none' = 'none'
  if (tangwzActivity > 0 || lixqActivity > 0) {
    if (tangwzActivity === lixqActivity) mostActivePartner = 'balanced'
    else mostActivePartner = tangwzActivity > lixqActivity ? 'tangwz' : 'lixq'
  }

  const summary =
    events.length === 0
      ? `最近 ${windowHours} 小时暂无协作动态`
      : `最近 ${windowHours} 小时共有 ${checkinCount} 条打卡、${updatedTodoCount} 项状态更新`

  return {
    windowHours,
    totalEvents: events.length,
    checkinCount,
    updatedTodoCount,
    mostActivePartner,
    recentEvents,
    summary,
  }
}
