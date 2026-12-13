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

// ---------------------------------------------------------------------------
// 1. Collaborative Delegation & Handoff Execution
// ---------------------------------------------------------------------------

export type DelegationDirection = 'incoming' | 'outgoing'
export type DelegationAction = 'accept' | 'request-changes' | 'complete-handoff'

export interface DelegationQueueItem {
  todoId: number
  content: string
  assignee: TodoAssignee
  handoff: NonNullable<TodoCollabMeta['handoff']>
  direction: DelegationDirection
  effortPoints: number
  targetDate?: string
  isOverdue: boolean
}

export interface DelegationQueueReport {
  viewer: 'tangwz' | 'lixq'
  incomingCount: number
  outgoingCount: number
  items: DelegationQueueItem[]
}

export function buildDelegationQueue(
  todos: ReadonlyArray<CollabTodoInput>,
  viewer: 'tangwz' | 'lixq',
  options: {
    collabMap?: TodoCollabMap
    assignees?: Record<string, TodoAssignee>
    todayStr?: string
  } = {},
): DelegationQueueReport {
  const todayStr = options.todayStr ?? new Date().toISOString().slice(0, 10)
  const items: DelegationQueueItem[] = []

  for (const todo of todos) {
    if (todo.done) continue
    const meta = options.collabMap?.[String(todo.id)]
    const handoff = meta?.handoff ?? 'none'
    if (handoff === 'none') continue

    const assignee = resolveAssignee(todo, meta, options.assignees)
    const direction: DelegationDirection = assignee === viewer ? 'outgoing' : 'incoming'
    const effortPoints = resolvePoints(meta)
    const targetDate = meta?.targetDate
    const isOverdue = Boolean(targetDate && targetDate < todayStr)

    items.push({
      todoId: todo.id,
      content: todo.content,
      assignee,
      handoff,
      direction,
      effortPoints,
      targetDate,
      isOverdue,
    })
  }

  items.sort((a, b) => {
    if (a.direction !== b.direction) return a.direction === 'incoming' ? -1 : 1
    if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1
    return b.effortPoints - a.effortPoints
  })

  const incomingCount = items.filter((i) => i.direction === 'incoming').length
  const outgoingCount = items.length - incomingCount

  return {
    viewer,
    incomingCount,
    outgoingCount,
    items,
  }
}

export function applyDelegationAction(
  meta: TodoCollabMeta | undefined,
  action: DelegationAction,
  actor: 'tangwz' | 'lixq',
  options: {
    note?: string
    nowTs?: number
  } = {},
): TodoCollabMeta {
  const nowTs = options.nowTs ?? Date.now()
  const base: TodoCollabMeta = { ...(meta ?? {}) }
  const existingCheckins = [...(base.checkins ?? [])]

  let message = ''
  if (action === 'accept') {
    base.assignee = actor
    base.handoff = 'none'
    if (base.blocker === 'waiting-external') {
      base.blocker = 'clear'
    }
    message = options.note?.trim() || '已接手处理'
  } else if (action === 'request-changes') {
    base.handoff = 'waiting-partner'
    message = options.note?.trim() || '需要补充修改后再次交接'
  } else {
    base.handoff = 'none'
    base.blocker = 'clear'
    message = options.note?.trim() || '交接已完成'
  }

  const checkin: TodoCollabCheckin = {
    id: `handoff-${nowTs}-${actor}`,
    author: actor,
    message,
    createdAt: nowTs,
  }

  base.checkins = [...existingCheckins, checkin].slice(-20)
  base.updatedAt = nowTs
  return base
}

// ---------------------------------------------------------------------------
// 2. Workload Balance & Rebalance Suggestions
// ---------------------------------------------------------------------------

export interface PartnerWorkload {
  partner: 'tangwz' | 'lixq'
  pendingCount: number
  pendingPoints: number
  blockedCount: number
}

export interface RebalanceSuggestion {
  todoId: number
  content: string
  from: 'tangwz' | 'lixq'
  to: 'tangwz' | 'lixq'
  effortPoints: number
}

export interface WorkloadBalanceReport {
  tangwz: PartnerWorkload
  lixq: PartnerWorkload
  sharedPendingCount: number
  sharedPendingPoints: number
  imbalancePoints: number
  status: 'balanced' | 'skewed-tangwz' | 'skewed-lixq'
  suggestions: RebalanceSuggestion[]
}

export function computeWorkloadBalance(
  todos: ReadonlyArray<CollabTodoInput>,
  options: {
    collabMap?: TodoCollabMap
    assignees?: Record<string, TodoAssignee>
    skewThresholdPoints?: number
  } = {},
): WorkloadBalanceReport {
  const threshold = options.skewThresholdPoints ?? 4
  const tangwz: PartnerWorkload = { partner: 'tangwz', pendingCount: 0, pendingPoints: 0, blockedCount: 0 }
  const lixq: PartnerWorkload = { partner: 'lixq', pendingCount: 0, pendingPoints: 0, blockedCount: 0 }
  let sharedPendingCount = 0
  let sharedPendingPoints = 0

  const movableCandidates: Array<{
    todoId: number
    content: string
    owner: 'tangwz' | 'lixq'
    points: number
  }> = []

  for (const todo of todos) {
    if (todo.done) continue
    const meta = options.collabMap?.[String(todo.id)]
    const assignee = resolveAssignee(todo, meta, options.assignees)
    const points = resolvePoints(meta)
    const isBlocked = meta?.blocker === 'blocked' || meta?.blocker === 'waiting-external'

    if (assignee === 'shared') {
      sharedPendingCount += 1
      sharedPendingPoints += points
      continue
    }

    const bucket = assignee === 'tangwz' ? tangwz : lixq
    bucket.pendingCount += 1
    bucket.pendingPoints += points
    if (isBlocked) bucket.blockedCount += 1

    if (!isBlocked && (meta?.handoff ?? 'none') === 'none') {
      movableCandidates.push({
        todoId: todo.id,
        content: todo.content,
        owner: assignee,
        points,
      })
    }
  }

  const diff = tangwz.pendingPoints - lixq.pendingPoints
  const imbalancePoints = Math.abs(diff)
  let status: WorkloadBalanceReport['status'] = 'balanced'
  if (diff >= threshold) status = 'skewed-tangwz'
  else if (diff <= -threshold) status = 'skewed-lixq'

  const suggestions: RebalanceSuggestion[] = []
  if (status !== 'balanced') {
    const heavier: 'tangwz' | 'lixq' = status === 'skewed-tangwz' ? 'tangwz' : 'lixq'
    const lighter: 'tangwz' | 'lixq' = heavier === 'tangwz' ? 'lixq' : 'tangwz'

    let remainingGap = imbalancePoints
    const candidates = movableCandidates
      .filter((c) => c.owner === heavier)
      .sort((a, b) => a.points - b.points)

    for (const c of candidates) {
      if (remainingGap < threshold) break
      suggestions.push({
        todoId: c.todoId,
        content: c.content,
        from: heavier,
        to: lighter,
        effortPoints: c.points,
      })
      remainingGap -= c.points * 2
    }
  }

  return {
    tangwz,
    lixq,
    sharedPendingCount,
    sharedPendingPoints,
    imbalancePoints,
    status,
    suggestions,
  }
}

// ---------------------------------------------------------------------------
// 3. Activity Digest & Timeline
// ---------------------------------------------------------------------------

export interface ActivityDigestEntry {
  todoId: number
  todoContent: string
  checkinId: string
  author: TodoAssignee
  message: string
  createdAt: number
}

export interface CollabActivityDigest {
  totalCheckins: number
  tangwzCheckins: number
  lixqCheckins: number
  activeTodoCount: number
  entries: ActivityDigestEntry[]
}

export function buildCollabActivityDigest(
  todos: ReadonlyArray<CollabTodoInput>,
  options: {
    collabMap?: TodoCollabMap
    sinceTs?: number
    limit?: number
  } = {},
): CollabActivityDigest {
  const sinceTs = options.sinceTs ?? 0
  const limit = options.limit ?? 30
  const entries: ActivityDigestEntry[] = []
  const activeTodoIds = new Set<number>()
  let tangwzCheckins = 0
  let lixqCheckins = 0

  for (const todo of todos) {
    const meta = options.collabMap?.[String(todo.id)]
    const checkins = meta?.checkins ?? []
    for (const chk of checkins) {
      if (chk.createdAt < sinceTs) continue
      activeTodoIds.add(todo.id)
      if (chk.author === 'tangwz') tangwzCheckins += 1
      else lixqCheckins += 1

      entries.push({
        todoId: todo.id,
        todoContent: todo.content,
        checkinId: chk.id,
        author: chk.author,
        message: chk.message,
        createdAt: chk.createdAt,
      })
    }
  }

  entries.sort((a, b) => b.createdAt - a.createdAt)

  return {
    totalCheckins: entries.length,
    tangwzCheckins,
    lixqCheckins,
    activeTodoCount: activeTodoIds.size,
    entries: entries.slice(0, Math.max(1, limit)),
  }
}

// ---------------------------------------------------------------------------
// 4. Blocker Escalation & SLA Monitor
// ---------------------------------------------------------------------------

export type EscalationSeverity = 'critical' | 'warning' | 'watch'

export interface BlockerEscalationItem {
  todoId: number
  content: string
  assignee: TodoAssignee
  severity: EscalationSeverity
  reason: string
  recommendedAction: string
}

export interface BlockerEscalationReport {
  criticalCount: number
  warningCount: number
  watchCount: number
  items: BlockerEscalationItem[]
}

export function evaluateBlockerEscalations(
  todos: ReadonlyArray<CollabTodoInput>,
  options: {
    collabMap?: TodoCollabMap
    assignees?: Record<string, TodoAssignee>
    todayStr?: string
  } = {},
): BlockerEscalationReport {
  const todayStr = options.todayStr ?? new Date().toISOString().slice(0, 10)
  const items: BlockerEscalationItem[] = []

  for (const todo of todos) {
    if (todo.done) continue
    const meta = options.collabMap?.[String(todo.id)]
    const assignee = resolveAssignee(todo, meta, options.assignees)
    const points = resolvePoints(meta)
    const isBlocked = meta?.blocker === 'blocked'
    const isWaitingExternal = meta?.blocker === 'waiting-external'
    const isOverdue = Boolean(meta?.targetDate && meta.targetDate < todayStr)

    if (!isBlocked && !isWaitingExternal && !isOverdue) continue

    let severity: EscalationSeverity = 'watch'
    let reason = ''
    let recommendedAction = ''

    if (isBlocked && isOverdue) {
      severity = 'critical'
      reason = `已逾期且处于受阻状态（目标 ${meta?.targetDate}）`
      recommendedAction = '立即同步卡点或拆分子任务降级处理'
    } else if (isBlocked && points >= 5) {
      severity = 'critical'
      reason = `高工作量任务（${points} 点）处于受阻状态`
      recommendedAction = '发起双人结对排查或重新分配'
    } else if (isOverdue || isBlocked) {
      severity = 'warning'
      reason = isOverdue ? `已超过目标日期（${meta?.targetDate}）` : '当前处于受阻状态'
      recommendedAction = '补充打卡说明并重新评估排期'
    } else {
      severity = 'watch'
      reason = '等待外部依赖反馈'
      recommendedAction = '跟进外部进度并记录最新状态'
    }

    items.push({
      todoId: todo.id,
      content: todo.content,
      assignee,
      severity,
      reason,
      recommendedAction,
    })
  }

  const order: Record<EscalationSeverity, number> = { critical: 0, warning: 1, watch: 2 }
  items.sort((a, b) => order[a.severity] - order[b.severity])

  return {
    criticalCount: items.filter((i) => i.severity === 'critical').length,
    warningCount: items.filter((i) => i.severity === 'warning').length,
    watchCount: items.filter((i) => i.severity === 'watch').length,
    items,
  }
}
