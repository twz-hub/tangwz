export type TodoAssignee = 'tangwz' | 'lixq' | 'shared'
export type CollabHandoffState = 'none' | 'needs-review' | 'waiting-partner' | 'co-working'
export type TodoBlockerState = 'clear' | 'blocked' | 'waiting-external'

export interface TodoSubtask {
  id: string
  title: string
  assignee: TodoAssignee
  done: boolean
}

export interface TodoCollabCheckin {
  id: string
  author: TodoAssignee
  message: string
  createdAt: number
}

export interface TodoCollabMeta {
  assignee?: TodoAssignee
  handoff?: CollabHandoffState
  note?: string
  subtasks?: TodoSubtask[]
  effortPoints?: number
  blocker?: TodoBlockerState
  blockerReason?: string
  targetDate?: string
  checkins?: TodoCollabCheckin[]
  updatedAt?: number
}

export type TodoCollabMap = Record<string, TodoCollabMeta>

export const COLLAB_STORAGE_KEY = 'tangwz:todo-collab-v2'

export const HANDOFF_LABELS: Record<CollabHandoffState, string> = {
  none: '常规执行',
  'needs-review': '需对方确认',
  'waiting-partner': '等对方接力',
  'co-working': '双人共创',
}

export const BLOCKER_LABELS: Record<TodoBlockerState, string> = {
  clear: '顺畅',
  blocked: '受阻',
  'waiting-external': '等外部',
}

export function isTodoAssignee(val: unknown): val is TodoAssignee {
  return val === 'tangwz' || val === 'lixq' || val === 'shared'
}

export function isCollabHandoffState(val: unknown): val is CollabHandoffState {
  return val === 'none' || val === 'needs-review' || val === 'waiting-partner' || val === 'co-working'
}

export function isTodoBlockerState(val: unknown): val is TodoBlockerState {
  return val === 'clear' || val === 'blocked' || val === 'waiting-external'
}

export function sanitizeTodoCollabMap(raw: unknown): TodoCollabMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const result: TodoCollabMap = {}
  for (const [key, item] of Object.entries(raw)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const rec = item as Record<string, unknown>
    const meta: TodoCollabMeta = {}

    if (isTodoAssignee(rec.assignee)) {
      meta.assignee = rec.assignee
    }
    if (isCollabHandoffState(rec.handoff)) {
      meta.handoff = rec.handoff
    }
    if (typeof rec.note === 'string') {
      const trimmedNote = rec.note.trim().slice(0, 160)
      if (trimmedNote) meta.note = trimmedNote
    }
    if (Array.isArray(rec.subtasks)) {
      const subtasks: TodoSubtask[] = []
      const seenIds = new Set<string>()
      for (const sub of rec.subtasks) {
        if (!sub || typeof sub !== 'object' || Array.isArray(sub)) continue
        const s = sub as Record<string, unknown>
        const id = typeof s.id === 'string' ? s.id.trim() : ''
        const title = typeof s.title === 'string' ? s.title.trim().slice(0, 60) : ''
        if (!id || !title || seenIds.has(id)) continue
        seenIds.add(id)
        subtasks.push({
          id,
          title,
          assignee: isTodoAssignee(s.assignee) ? s.assignee : 'shared',
          done: Boolean(s.done),
        })
      }
      if (subtasks.length > 0) meta.subtasks = subtasks
    }
    if (typeof rec.effortPoints === 'number' && Number.isFinite(rec.effortPoints)) {
      meta.effortPoints = Math.max(1, Math.min(13, Math.round(rec.effortPoints)))
    }
    if (isTodoBlockerState(rec.blocker)) {
      meta.blocker = rec.blocker
    }
    if (typeof rec.blockerReason === 'string') {
      const trimmedReason = rec.blockerReason.trim().slice(0, 100)
      if (trimmedReason) meta.blockerReason = trimmedReason
    }
    if (typeof rec.targetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rec.targetDate.trim())) {
      meta.targetDate = rec.targetDate.trim()
    }
    if (Array.isArray(rec.checkins)) {
      const checkins: TodoCollabCheckin[] = []
      const seenCheckinIds = new Set<string>()
      for (const chk of rec.checkins) {
        if (!chk || typeof chk !== 'object' || Array.isArray(chk)) continue
        const c = chk as Record<string, unknown>
        const id = typeof c.id === 'string' ? c.id.trim() : ''
        const message = typeof c.message === 'string' ? c.message.trim().slice(0, 140) : ''
        if (!id || !message || seenCheckinIds.has(id)) continue
        seenCheckinIds.add(id)
        const createdAt =
          typeof c.createdAt === 'number' && Number.isFinite(c.createdAt) && c.createdAt > 0
            ? Math.trunc(c.createdAt)
            : 1
        checkins.push({
          id,
          author: isTodoAssignee(c.author) ? c.author : 'shared',
          message,
          createdAt,
        })
        if (checkins.length >= 20) break
      }
      if (checkins.length > 0) meta.checkins = checkins
    }
    if (typeof rec.updatedAt === 'number' && Number.isFinite(rec.updatedAt) && rec.updatedAt > 0) {
      meta.updatedAt = Math.trunc(rec.updatedAt)
    }

    if (Object.keys(meta).length > 0) {
      result[key] = meta
    }
  }
  return result
}

export function getEffectiveAssignee(
  todo: { id: number; author: string },
  assignees?: Record<string, TodoAssignee>,
  collabMap?: TodoCollabMap,
): TodoAssignee {
  const key = String(todo.id)
  const fromCollab = collabMap?.[key]?.assignee
  if (isTodoAssignee(fromCollab)) return fromCollab
  const fromAssignees = assignees?.[key]
  if (isTodoAssignee(fromAssignees)) return fromAssignees
  return todo.author === 'lixq' ? 'lixq' : 'tangwz'
}

export function upsertTodoSubtask(
  meta: TodoCollabMeta | undefined,
  subtask: { id?: string; title: string; assignee?: TodoAssignee },
  nowMs = Date.now(),
): TodoCollabMeta {
  const base: TodoCollabMeta = meta ? { ...meta } : {}
  const title = subtask.title.trim().slice(0, 60)
  if (!title) return base

  const currentList = Array.isArray(base.subtasks) ? [...base.subtasks] : []
  const assignee: TodoAssignee = isTodoAssignee(subtask.assignee) ? subtask.assignee : 'shared'
  const targetId = subtask.id?.trim()

  if (targetId) {
    const idx = currentList.findIndex((item) => item.id === targetId)
    if (idx >= 0) {
      const existing = currentList[idx]!
      currentList[idx] = {
        ...existing,
        title,
        assignee: subtask.assignee ? assignee : existing.assignee,
      }
      return {
        ...base,
        subtasks: currentList,
        updatedAt: nowMs,
      }
    }
  }

  const newId = targetId || `sub-${nowMs}-${currentList.length + 1}`
  currentList.push({
    id: newId,
    title,
    assignee,
    done: false,
  })

  return {
    ...base,
    subtasks: currentList,
    updatedAt: nowMs,
  }
}

export function toggleTodoSubtask(
  meta: TodoCollabMeta | undefined,
  subtaskId: string,
  nowMs = Date.now(),
): TodoCollabMeta {
  if (!meta || !Array.isArray(meta.subtasks)) return meta ? { ...meta } : {}
  let changed = false
  const nextSubtasks = meta.subtasks.map((sub) => {
    if (sub.id !== subtaskId) return sub
    changed = true
    return { ...sub, done: !sub.done }
  })
  if (!changed) return { ...meta }
  return {
    ...meta,
    subtasks: nextSubtasks,
    updatedAt: nowMs,
  }
}

export function removeTodoSubtask(
  meta: TodoCollabMeta | undefined,
  subtaskId: string,
  nowMs = Date.now(),
): TodoCollabMeta {
  if (!meta || !Array.isArray(meta.subtasks)) return meta ? { ...meta } : {}
  const nextSubtasks = meta.subtasks.filter((sub) => sub.id !== subtaskId)
  if (nextSubtasks.length === meta.subtasks.length) return { ...meta }
  return {
    ...meta,
    subtasks: nextSubtasks,
    updatedAt: nowMs,
  }
}

export function appendTodoCollabCheckin(
  meta: TodoCollabMeta | undefined,
  input: { id?: string; author: TodoAssignee; message: string },
  nowMs = Date.now(),
  maxLogs = 15,
): TodoCollabMeta {
  const base: TodoCollabMeta = meta ? { ...meta } : {}
  const message = input.message.trim().slice(0, 140)
  if (!message) return base
  const author: TodoAssignee = isTodoAssignee(input.author) ? input.author : 'shared'
  const current = Array.isArray(base.checkins) ? [...base.checkins] : []
  const newItem: TodoCollabCheckin = {
    id: input.id?.trim() || `chk-${nowMs}-${current.length + 1}`,
    author,
    message,
    createdAt: nowMs,
  }
  const limit = Math.max(1, Math.min(20, Math.trunc(maxLogs)))
  const nextCheckins = [...current, newItem].slice(-limit)
  return {
    ...base,
    checkins: nextCheckins,
    updatedAt: nowMs,
  }
}

export function setTodoCollabBlocker(
  meta: TodoCollabMeta | undefined,
  blocker: TodoBlockerState,
  reason = '',
  nowMs = Date.now(),
): TodoCollabMeta {
  const base: TodoCollabMeta = meta ? { ...meta } : {}
  const safeBlocker: TodoBlockerState = isTodoBlockerState(blocker) ? blocker : 'clear'
  const trimmedReason = reason.trim().slice(0, 100)
  const next: TodoCollabMeta = {
    ...base,
    blocker: safeBlocker,
    updatedAt: nowMs,
  }
  if (safeBlocker === 'clear' || !trimmedReason) {
    delete next.blockerReason
  } else {
    next.blockerReason = trimmedReason
  }
  return next
}

export function setTodoEffortPoints(
  meta: TodoCollabMeta | undefined,
  points: number | undefined,
  nowMs = Date.now(),
): TodoCollabMeta {
  const base: TodoCollabMeta = meta ? { ...meta } : {}
  if (points === undefined || !Number.isFinite(points)) {
    const next = { ...base, updatedAt: nowMs }
    delete next.effortPoints
    return next
  }
  const clamped = Math.max(1, Math.min(13, Math.round(points)))
  return {
    ...base,
    effortPoints: clamped,
    updatedAt: nowMs,
  }
}

export function batchAssignTodos(
  assignees: Record<string, TodoAssignee>,
  todoIds: readonly number[],
  target: TodoAssignee,
): Record<string, TodoAssignee> {
  if (!isTodoAssignee(target)) return { ...assignees }
  const next: Record<string, TodoAssignee> = { ...assignees }
  for (const id of todoIds) {
    if (typeof id === 'number' && Number.isFinite(id)) {
      next[String(id)] = target
    }
  }
  return next
}

export interface TodosCollabLaneItem {
  id: number
  content: string
  done: boolean
  author: string
  handoff: CollabHandoffState
  note: string
  subtaskDone: number
  subtaskTotal: number
  effortPoints: number
  blocker: TodoBlockerState
  blockerReason: string
  checkinCount: number
}

export interface TodosCollabBoardSummary {
  lanes: Record<TodoAssignee, TodosCollabLaneItem[]>
  synergyScore: number
  workloadBalance: {
    tangwzPending: number
    lixqPending: number
    sharedPending: number
    suggestion: string
  }
  handoffCounts: Record<CollabHandoffState, number>
}

export function buildTodosCollabBoard(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: { assignees?: Record<string, TodoAssignee>; collabMap?: TodoCollabMap } = {},
): TodosCollabBoardSummary {
  const lanes: Record<TodoAssignee, TodosCollabLaneItem[]> = {
    tangwz: [],
    shared: [],
    lixq: [],
  }
  const handoffCounts: Record<CollabHandoffState, number> = {
    none: 0,
    'needs-review': 0,
    'waiting-partner': 0,
    'co-working': 0,
  }

  let totalDone = 0
  let sharedCount = 0
  let subtaskDoneTotal = 0
  let subtaskAllTotal = 0

  for (const todo of todos) {
    const key = String(todo.id)
    const meta = options.collabMap?.[key]
    const assignee = getEffectiveAssignee(todo, options.assignees, options.collabMap)
    const handoff: CollabHandoffState = meta?.handoff && isCollabHandoffState(meta.handoff) ? meta.handoff : 'none'
    const note = meta?.note?.trim() ?? ''
    const subtasks = Array.isArray(meta?.subtasks) ? meta.subtasks : []
    const subDone = subtasks.filter((s) => s.done).length
    const subTotal = subtasks.length
    const effortPoints =
      typeof meta?.effortPoints === 'number' && Number.isFinite(meta.effortPoints)
        ? Math.max(1, Math.min(13, Math.round(meta.effortPoints)))
        : 1
    const blocker: TodoBlockerState = meta?.blocker && isTodoBlockerState(meta.blocker) ? meta.blocker : 'clear'
    const blockerReason = meta?.blockerReason?.trim() ?? ''
    const checkinCount = Array.isArray(meta?.checkins) ? meta.checkins.length : 0

    if (todo.done) totalDone++
    if (assignee === 'shared' || handoff === 'co-working') sharedCount++
    subtaskDoneTotal += subDone
    subtaskAllTotal += subTotal
    handoffCounts[handoff]++

    lanes[assignee].push({
      id: todo.id,
      content: todo.content,
      done: todo.done,
      author: todo.author,
      handoff,
      note,
      subtaskDone: subDone,
      subtaskTotal: subTotal,
      effortPoints,
      blocker,
      blockerReason,
      checkinCount,
    })
  }

  const tangwzPending = lanes.tangwz.filter((t) => !t.done).length
  const lixqPending = lanes.lixq.filter((t) => !t.done).length
  const sharedPending = lanes.shared.filter((t) => !t.done).length

  const total = todos.length
  const completionRatio = total > 0 ? totalDone / total : 1
  const sharedRatio = total > 0 ? sharedCount / total : 0.5
  const subtaskRatio = subtaskAllTotal > 0 ? subtaskDoneTotal / subtaskAllTotal : completionRatio

  const soloPendingTotal = tangwzPending + lixqPending
  const imbalance = soloPendingTotal > 0 ? Math.abs(tangwzPending - lixqPending) / soloPendingTotal : 0
  const balanceRatio = 1 - imbalance

  const rawScore =
    completionRatio * 40 +
    Math.min(1, sharedRatio * 1.6) * 25 +
    subtaskRatio * 15 +
    balanceRatio * 20
  const synergyScore = total === 0 ? 100 : Math.max(0, Math.min(100, Math.round(rawScore)))

  const diff = tangwzPending - lixqPending
  let suggestion = '双方待办负载均衡，保持当前默契节奏'
  if (total === 0) {
    suggestion = '暂无待办事项，快来一起规划新心愿吧'
  } else if (diff >= 2) {
    suggestion = `Tangwz 待办偏多（多 ${diff} 项），建议转为共同协作或由 Lixq 接力分担`
  } else if (diff <= -2) {
    suggestion = `Lixq 待办偏多（多 ${Math.abs(diff)} 项），建议转为共同协作或由 Tangwz 接力分担`
  } else if (handoffCounts['waiting-partner'] > 0 || handoffCounts['needs-review'] > 0) {
    suggestion = `当前有 ${handoffCounts['waiting-partner'] + handoffCounts['needs-review']} 项处于交接/待确认状态，优先响应对方可提升默契度`
  }

  return {
    lanes,
    synergyScore,
    workloadBalance: {
      tangwzPending,
      lixqPending,
      sharedPending,
      suggestion,
    },
    handoffCounts,
  }
}

export interface RebalanceRecommendation {
  overloadedAssignee: 'tangwz' | 'lixq' | null
  underloadedAssignee: 'tangwz' | 'lixq' | null
  candidateTodoIds: number[]
  estimatedPointsShift: number
  summaryText: string
}

export function suggestWorkloadRebalance(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: { assignees?: Record<string, TodoAssignee>; collabMap?: TodoCollabMap } = {},
): RebalanceRecommendation {
  const pendingByPartner: Record<'tangwz' | 'lixq', Array<{ id: number; points: number }>> = {
    tangwz: [],
    lixq: [],
  }
  const pointsByPartner: Record<'tangwz' | 'lixq', number> = {
    tangwz: 0,
    lixq: 0,
  }

  for (const todo of todos) {
    if (todo.done) continue
    const assignee = getEffectiveAssignee(todo, options.assignees, options.collabMap)
    if (assignee !== 'tangwz' && assignee !== 'lixq') continue
    const rawPts = options.collabMap?.[String(todo.id)]?.effortPoints
    const pts = typeof rawPts === 'number' && Number.isFinite(rawPts) ? Math.max(1, Math.min(13, Math.round(rawPts))) : 1
    pendingByPartner[assignee].push({ id: todo.id, points: pts })
    pointsByPartner[assignee] += pts
  }

  const countDiff = pendingByPartner.tangwz.length - pendingByPartner.lixq.length
  const pointsDiff = pointsByPartner.tangwz - pointsByPartner.lixq

  let overloaded: 'tangwz' | 'lixq' | null = null
  let underloaded: 'tangwz' | 'lixq' | null = null
  if (countDiff >= 2 || pointsDiff >= 3) {
    overloaded = 'tangwz'
    underloaded = 'lixq'
  } else if (countDiff <= -2 || pointsDiff <= -3) {
    overloaded = 'lixq'
    underloaded = 'tangwz'
  }

  if (!overloaded || !underloaded) {
    return {
      overloadedAssignee: null,
      underloadedAssignee: null,
      candidateTodoIds: [],
      estimatedPointsShift: 0,
      summaryText: '当前双方待办与能量点分布均衡，无需重排',
    }
  }

  const pool = [...pendingByPartner[overloaded]].sort((a, b) => a.points - b.points || a.id - b.id)
  const targetPointShift = Math.max(1, Math.ceil(Math.abs(pointsDiff) / 2))
  const targetCountShift = Math.max(1, Math.floor(Math.abs(countDiff) / 2))
  const candidateTodoIds: number[] = []
  let shiftedPoints = 0

  for (const item of pool) {
    if (candidateTodoIds.length >= targetCountShift && shiftedPoints >= targetPointShift) break
    candidateTodoIds.push(item.id)
    shiftedPoints += item.points
  }

  const overLabel = overloaded === 'tangwz' ? 'Tangwz' : 'Lixq'
  const underLabel = underloaded === 'tangwz' ? 'Tangwz' : 'Lixq'

  return {
    overloadedAssignee: overloaded,
    underloadedAssignee: underloaded,
    candidateTodoIds,
    estimatedPointsShift: shiftedPoints,
    summaryText: `建议将 ${overLabel} 的 ${candidateTodoIds.length} 项待办（约 ${shiftedPoints} pt）转为共同协作或交由 ${underLabel} 分担`,
  }
}

export function applyWorkloadRebalance(
  assignees: Record<string, TodoAssignee>,
  collabMap: TodoCollabMap,
  recommendation: RebalanceRecommendation,
  target: TodoAssignee = 'shared',
  nowMs = Date.now(),
): { assignees: Record<string, TodoAssignee>; collabMap: TodoCollabMap } {
  if (!recommendation.candidateTodoIds.length) {
    return { assignees: { ...assignees }, collabMap: { ...collabMap } }
  }
  const effectiveTarget: TodoAssignee = isTodoAssignee(target)
    ? target
    : (recommendation.underloadedAssignee ?? 'shared')
  const nextAssignees = batchAssignTodos(assignees, recommendation.candidateTodoIds, effectiveTarget)
  const nextCollab: TodoCollabMap = { ...collabMap }
  for (const id of recommendation.candidateTodoIds) {
    const key = String(id)
    const prev = nextCollab[key]
    nextCollab[key] = {
      ...prev,
      assignee: effectiveTarget,
      handoff: effectiveTarget === 'shared' ? 'co-working' : (prev?.handoff ?? 'waiting-partner'),
      updatedAt: nowMs,
    }
  }
  return { assignees: nextAssignees, collabMap: nextCollab }
}

export interface CollabVelocityMetrics {
  totalEffortPoints: number
  completedEffortPoints: number
  effortCompletionPct: number
  blockedCount: number
  checkinCount: number
  tangwzPoints: number
  lixqPoints: number
  sharedPoints: number
}

export function computeCollabVelocityMetrics(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: { assignees?: Record<string, TodoAssignee>; collabMap?: TodoCollabMap } = {},
): CollabVelocityMetrics {
  let totalEffortPoints = 0
  let completedEffortPoints = 0
  let blockedCount = 0
  let checkinCount = 0
  let tangwzPoints = 0
  let lixqPoints = 0
  let sharedPoints = 0

  for (const todo of todos) {
    const meta = options.collabMap?.[String(todo.id)]
    const pts =
      typeof meta?.effortPoints === 'number' && Number.isFinite(meta.effortPoints)
        ? Math.max(1, Math.min(13, Math.round(meta.effortPoints)))
        : 1
    const assignee = getEffectiveAssignee(todo, options.assignees, options.collabMap)
    totalEffortPoints += pts
    if (todo.done) completedEffortPoints += pts
    if (!todo.done && (meta?.blocker === 'blocked' || meta?.blocker === 'waiting-external')) {
      blockedCount++
    }
    if (Array.isArray(meta?.checkins)) {
      checkinCount += meta.checkins.length
    }
    if (assignee === 'tangwz') tangwzPoints += pts
    else if (assignee === 'lixq') lixqPoints += pts
    else sharedPoints += pts
  }

  const effortCompletionPct =
    totalEffortPoints > 0 ? Math.round((completedEffortPoints / totalEffortPoints) * 100) : 0

  return {
    totalEffortPoints,
    completedEffortPoints,
    effortCompletionPct,
    blockedCount,
    checkinCount,
    tangwzPoints,
    lixqPoints,
    sharedPoints,
  }
}

export interface CollabPlaybookTemplate {
  id: string
  name: string
  handoff: CollabHandoffState
  effortPoints: number
  subtasks: Array<{ title: string; assignee: TodoAssignee }>
}

export const COLLAB_PLAYBOOK_TEMPLATES: ReadonlyArray<CollabPlaybookTemplate> = [
  {
    id: 'weekend-trip',
    name: '周末出行筹备',
    handoff: 'co-working',
    effortPoints: 5,
    subtasks: [
      { title: '预订往返车票与住宿', assignee: 'tangwz' },
      { title: '整理打卡路线与美食清单', assignee: 'lixq' },
      { title: '核对随身证件与充电设备', assignee: 'shared' },
    ],
  },
  {
    id: 'anniversary-surprise',
    name: '纪念日惊喜企划',
    handoff: 'needs-review',
    effortPoints: 8,
    subtasks: [
      { title: '挑选纪念日礼物与手写贺卡', assignee: 'shared' },
      { title: '预订晚餐餐厅与窗边座位', assignee: 'tangwz' },
      { title: '布置拍照氛围道具与鲜花', assignee: 'lixq' },
    ],
  },
  {
    id: 'home-refresh',
    name: '家务采购大扫除',
    handoff: 'waiting-partner',
    effortPoints: 3,
    subtasks: [
      { title: '盘点日用品与生鲜采购清单', assignee: 'lixq' },
      { title: '客厅与书房收纳清洁', assignee: 'tangwz' },
      { title: '更换床品与绿植浇水护理', assignee: 'shared' },
    ],
  },
]

export function applyCollabPlaybookTemplate(
  meta: TodoCollabMeta | undefined,
  templateId: string,
  nowMs = Date.now(),
): TodoCollabMeta {
  const tpl = COLLAB_PLAYBOOK_TEMPLATES.find((item) => item.id === templateId)
  if (!tpl) return meta ? { ...meta } : {}

  let next: TodoCollabMeta = {
    ...(meta ?? {}),
    handoff: tpl.handoff,
    effortPoints: tpl.effortPoints,
    updatedAt: nowMs,
  }

  const existingTitles = new Set((next.subtasks ?? []).map((s) => s.title))
  tpl.subtasks.forEach((sub, idx) => {
    if (!existingTitles.has(sub.title)) {
      next = upsertTodoSubtask(
        next,
        { id: `tpl-${tpl.id}-${nowMs}-${idx + 1}`, title: sub.title, assignee: sub.assignee },
        nowMs,
      )
      existingTitles.add(sub.title)
    }
  })

  return next
}

export function exportCollabBoardJson(
  board: TodosCollabBoardSummary,
  velocity: CollabVelocityMetrics,
): string {
  return JSON.stringify(
    {
      version: 4,
      synergyScore: board.synergyScore,
      workloadBalance: board.workloadBalance,
      handoffCounts: board.handoffCounts,
      velocity,
      lanes: board.lanes,
    },
    null,
    2,
  )
}

export interface PartnerWorkloadItem {
  assignee: TodoAssignee
  pendingCount: number
  doneCount: number
  pendingPoints: number
  blockedCount: number
  handoffWaitingCount: number
}

export interface PartnerWorkloadSummary {
  partners: Record<TodoAssignee, PartnerWorkloadItem>
  totalPending: number
  totalPendingPoints: number
  balanceScore: number
}

export function computePartnerWorkloadSummary(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: { assignees?: Record<string, TodoAssignee>; collabMap?: TodoCollabMap } = {},
): PartnerWorkloadSummary {
  const partners: Record<TodoAssignee, PartnerWorkloadItem> = {
    tangwz: { assignee: 'tangwz', pendingCount: 0, doneCount: 0, pendingPoints: 0, blockedCount: 0, handoffWaitingCount: 0 },
    shared: { assignee: 'shared', pendingCount: 0, doneCount: 0, pendingPoints: 0, blockedCount: 0, handoffWaitingCount: 0 },
    lixq: { assignee: 'lixq', pendingCount: 0, doneCount: 0, pendingPoints: 0, blockedCount: 0, handoffWaitingCount: 0 },
  }

  for (const todo of todos) {
    const assignee = getEffectiveAssignee(todo, options.assignees, options.collabMap)
    const meta = options.collabMap?.[String(todo.id)]
    const pts =
      typeof meta?.effortPoints === 'number' && Number.isFinite(meta.effortPoints)
        ? Math.max(1, Math.min(13, Math.round(meta.effortPoints)))
        : 1
    const bucket = partners[assignee]
    if (todo.done) {
      bucket.doneCount++
      continue
    }
    bucket.pendingCount++
    bucket.pendingPoints += pts
    if (meta?.blocker === 'blocked' || meta?.blocker === 'waiting-external') {
      bucket.blockedCount++
    }
    if (meta?.handoff === 'needs-review' || meta?.handoff === 'waiting-partner') {
      bucket.handoffWaitingCount++
    }
  }

  const totalPending = partners.tangwz.pendingCount + partners.shared.pendingCount + partners.lixq.pendingCount
  const totalPendingPoints = partners.tangwz.pendingPoints + partners.shared.pendingPoints + partners.lixq.pendingPoints
  const soloPoints = partners.tangwz.pendingPoints + partners.lixq.pendingPoints
  const diff = Math.abs(partners.tangwz.pendingPoints - partners.lixq.pendingPoints)
  const balanceScore = soloPoints > 0 ? Math.max(0, Math.round((1 - diff / soloPoints) * 100)) : 100

  return {
    partners,
    totalPending,
    totalPendingPoints,
    balanceScore,
  }
}

export type CollabNudgePriority = 'high' | 'medium' | 'normal'

export interface CollabHandoffNudge {
  todoId: number
  content: string
  assignee: TodoAssignee
  reason: string
  priority: CollabNudgePriority
  handoff: CollabHandoffState
  blocker: TodoBlockerState
}

export function collectHandoffNudges(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: { assignees?: Record<string, TodoAssignee>; collabMap?: TodoCollabMap; staleDays?: number } = {},
  nowMs = Date.now(),
): CollabHandoffNudge[] {
  const staleMs = Math.max(1, options.staleDays ?? 3) * 24 * 60 * 60 * 1000
  const nudges: CollabHandoffNudge[] = []

  for (const todo of todos) {
    if (todo.done) continue
    const meta = options.collabMap?.[String(todo.id)]
    const assignee = getEffectiveAssignee(todo, options.assignees, options.collabMap)
    const handoff: CollabHandoffState = meta?.handoff && isCollabHandoffState(meta.handoff) ? meta.handoff : 'none'
    const blocker: TodoBlockerState = meta?.blocker && isTodoBlockerState(meta.blocker) ? meta.blocker : 'clear'

    if (blocker === 'blocked' || blocker === 'waiting-external') {
      nudges.push({
        todoId: todo.id,
        content: todo.content,
        assignee,
        reason: meta?.blockerReason?.trim() || `${BLOCKER_LABELS[blocker]}，需要协作疏通`,
        priority: 'high',
        handoff,
        blocker,
      })
      continue
    }

    if (handoff === 'needs-review' || handoff === 'waiting-partner') {
      nudges.push({
        todoId: todo.id,
        content: todo.content,
        assignee,
        reason: HANDOFF_LABELS[handoff],
        priority: 'medium',
        handoff,
        blocker,
      })
      continue
    }

    if (typeof meta?.updatedAt === 'number' && nowMs - meta.updatedAt >= staleMs) {
      nudges.push({
        todoId: todo.id,
        content: todo.content,
        assignee,
        reason: '超过 3 天未更新进展',
        priority: 'normal',
        handoff,
        blocker,
      })
    }
  }

  const rank: Record<CollabNudgePriority, number> = { high: 0, medium: 1, normal: 2 }
  return nudges.sort((a, b) => rank[a.priority] - rank[b.priority] || a.todoId - b.todoId)
}

export interface CollabActivityFeedItem {
  id: string
  todoId: number
  todoContent: string
  author: TodoAssignee
  message: string
  createdAt: number
  handoff: CollabHandoffState
  blocker: TodoBlockerState
}

export function buildCollabActivityFeed(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: { collabMap?: TodoCollabMap; limit?: number } = {},
): CollabActivityFeedItem[] {
  const feed: CollabActivityFeedItem[] = []
  const limit = Math.max(1, Math.min(100, Math.trunc(options.limit ?? 30)))

  for (const todo of todos) {
    const meta = options.collabMap?.[String(todo.id)]
    if (!meta?.checkins?.length) continue
    const handoff: CollabHandoffState = meta.handoff && isCollabHandoffState(meta.handoff) ? meta.handoff : 'none'
    const blocker: TodoBlockerState = meta.blocker && isTodoBlockerState(meta.blocker) ? meta.blocker : 'clear'
    for (const chk of meta.checkins) {
      feed.push({
        id: chk.id,
        todoId: todo.id,
        todoContent: todo.content,
        author: chk.author,
        message: chk.message,
        createdAt: chk.createdAt,
        handoff,
        blocker,
      })
    }
  }

  feed.sort((a, b) => b.createdAt - a.createdAt || b.todoId - a.todoId)
  return feed.slice(0, limit)
}

export function filterCollabActivityFeed(
  feed: ReadonlyArray<CollabActivityFeedItem>,
  filter: { author?: 'all' | TodoAssignee; query?: string } = {},
): CollabActivityFeedItem[] {
  const author = filter.author ?? 'all'
  const q = filter.query?.trim().toLowerCase() ?? ''
  return feed.filter((item) => {
    if (author !== 'all' && item.author !== author) return false
    if (q) {
      const hay = `${item.todoContent} ${item.message}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
}

export function mergeTodoCollabMaps(
  localMap: TodoCollabMap,
  remoteMap: TodoCollabMap,
): TodoCollabMap {
  const merged: TodoCollabMap = {}
  const allKeys = new Set([...Object.keys(localMap), ...Object.keys(remoteMap)])
  for (const key of allKeys) {
    const local = localMap[key]
    const remote = remoteMap[key]
    if (!local && remote) {
      merged[key] = { ...remote }
    } else if (local && !remote) {
      merged[key] = { ...local }
    } else if (local && remote) {
      const localTs = local.updatedAt ?? 0
      const remoteTs = remote.updatedAt ?? 0
      merged[key] = localTs >= remoteTs ? { ...remote, ...local } : { ...local, ...remote }
    }
  }
  return sanitizeTodoCollabMap(merged)
}

export function formatCollabSummaryMarkdown(
  summary: TodosCollabBoardSummary,
  authorName: (key: string) => string = (k) => (k === 'tangwz' ? 'Tangwz' : k === 'lixq' ? 'Lixq' : '共同'),
): string {
  const lines: string[] = [
    '# 双人协作看板简报',
    '',
    `- **协作默契度**：${summary.synergyScore} / 100`,
    `- **待办负载**：${authorName('tangwz')} ${summary.workloadBalance.tangwzPending} 项 · 共同协作 ${summary.workloadBalance.sharedPending} 项 · ${authorName('lixq')} ${summary.workloadBalance.lixqPending} 项`,
    `- **交接状态**：需确认 ${summary.handoffCounts['needs-review']} · 等接力 ${summary.handoffCounts['waiting-partner']} · 共创中 ${summary.handoffCounts['co-working']}`,
    `- **调度建议**：${summary.workloadBalance.suggestion}`,
    '',
  ]

  const laneConfigs: Array<{ key: TodoAssignee; title: string }> = [
    { key: 'tangwz', title: `${authorName('tangwz')} 负责` },
    { key: 'shared', title: '共同协作' },
    { key: 'lixq', title: `${authorName('lixq')} 负责` },
  ]

  for (const lane of laneConfigs) {
    const items = summary.lanes[lane.key]
    lines.push(`## ${lane.title} (${items.length})`)
    if (items.length === 0) {
      lines.push('- 暂无条目')
    } else {
      for (const item of items) {
        const box = item.done ? '[x]' : '[ ]'
        const handoffTag = item.handoff !== 'none' ? ` [${HANDOFF_LABELS[item.handoff]}]` : ''
        const subTag = item.subtaskTotal > 0 ? ` (子步骤 ${item.subtaskDone}/${item.subtaskTotal})` : ''
        const noteTag = item.note ? ` — ${item.note}` : ''
        lines.push(`- ${box} ${item.content}${handoffTag}${subTag}${noteTag}`)
      }
    }
    lines.push('')
  }

  return lines.join('\n').trim()
}

// ============================================================================
// Todos Collab v5: Sprint Planning, Retrospective & Escalation Detection
// ============================================================================

export interface CollabSprintItem {
  todoId: number
  content: string
  assignee: TodoAssignee
  effortPoints: number
  handoff: CollabHandoffState
  blocker: TodoBlockerState
  targetDate?: string
  priorityScore: number
}

export interface CollabSprintPlan {
  targetCapacityPoints: number
  selectedPoints: number
  totalPendingPoints: number
  utilizationRatio: number
  overloaded: boolean
  selectedItems: CollabSprintItem[]
  deferredItems: CollabSprintItem[]
  partnerSplit: {
    tangwzPoints: number
    lixqPoints: number
    sharedPoints: number
  }
}

export function buildCollabSprintPlan(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: {
    collabMap?: TodoCollabMap
    assignees?: Record<string, TodoAssignee>
    targetCapacityPoints?: number
    todayStr?: string
  } = {},
): CollabSprintPlan {
  const targetCapacityPoints = Math.max(1, Math.round(options.targetCapacityPoints ?? 21))
  const todayStr = options.todayStr ?? new Date().toISOString().slice(0, 10)
  const candidates: CollabSprintItem[] = []

  for (const todo of todos) {
    if (todo.done) continue
    const meta = options.collabMap?.[String(todo.id)]
    const assignee: TodoAssignee =
      meta?.assignee && isTodoAssignee(meta.assignee)
        ? meta.assignee
        : options.assignees?.[String(todo.id)] && isTodoAssignee(options.assignees[String(todo.id)])
          ? options.assignees[String(todo.id)]
          : todo.author === 'lixq'
            ? 'lixq'
            : 'tangwz'
    const effortPoints =
      typeof meta?.effortPoints === 'number' && Number.isFinite(meta.effortPoints)
        ? Math.max(1, Math.min(13, Math.round(meta.effortPoints)))
        : 2
    const handoff: CollabHandoffState =
      meta?.handoff && isCollabHandoffState(meta.handoff) ? meta.handoff : 'none'
    const blocker: TodoBlockerState =
      meta?.blocker && isTodoBlockerState(meta.blocker) ? meta.blocker : 'clear'

    let priorityScore = 10
    if (blocker === 'blocked') priorityScore += 40
    else if (blocker === 'waiting-external') priorityScore += 25
    if (handoff === 'needs-review') priorityScore += 30
    else if (handoff === 'waiting-partner') priorityScore += 22
    else if (handoff === 'co-working') priorityScore += 15
    if (meta?.targetDate) {
      if (meta.targetDate <= todayStr) priorityScore += 35
      else priorityScore += 10
    }

    candidates.push({
      todoId: todo.id,
      content: todo.content,
      assignee,
      effortPoints,
      handoff,
      blocker,
      targetDate: meta?.targetDate,
      priorityScore,
    })
  }

  candidates.sort((a, b) => b.priorityScore - a.priorityScore || a.todoId - b.todoId)

  const selectedItems: CollabSprintItem[] = []
  const deferredItems: CollabSprintItem[] = []
  let selectedPoints = 0
  let totalPendingPoints = 0
  const partnerSplit = { tangwzPoints: 0, lixqPoints: 0, sharedPoints: 0 }

  for (const item of candidates) {
    totalPendingPoints += item.effortPoints
    if (selectedItems.length === 0 || selectedPoints + item.effortPoints <= targetCapacityPoints) {
      selectedItems.push(item)
      selectedPoints += item.effortPoints
      if (item.assignee === 'tangwz') partnerSplit.tangwzPoints += item.effortPoints
      else if (item.assignee === 'lixq') partnerSplit.lixqPoints += item.effortPoints
      else partnerSplit.sharedPoints += item.effortPoints
    } else {
      deferredItems.push(item)
    }
  }

  const utilizationRatio = Math.round((selectedPoints / targetCapacityPoints) * 100) / 100

  return {
    targetCapacityPoints,
    selectedPoints,
    totalPendingPoints,
    utilizationRatio,
    overloaded: totalPendingPoints > targetCapacityPoints,
    selectedItems,
    deferredItems,
    partnerSplit,
  }
}

export interface CollabRetrospectiveSummary {
  totalTodos: number
  completedTodos: number
  pendingTodos: number
  completionRate: number
  completedPoints: number
  pendingPoints: number
  blockerRate: number
  handoffBottleneck: CollabHandoffState
  checkinCount: number
  mostActiveAuthor: TodoAssignee | null
  highlights: string[]
  actionItems: string[]
}

export function buildCollabRetrospective(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: {
    collabMap?: TodoCollabMap
  } = {},
): CollabRetrospectiveSummary {
  let completedTodos = 0
  let pendingTodos = 0
  let completedPoints = 0
  let pendingPoints = 0
  let blockedPendingCount = 0
  let checkinCount = 0
  const handoffCounts: Record<CollabHandoffState, number> = {
    none: 0,
    'needs-review': 0,
    'waiting-partner': 0,
    'co-working': 0,
  }
  const authorCheckins: Record<TodoAssignee, number> = {
    tangwz: 0,
    lixq: 0,
    shared: 0,
  }

  for (const todo of todos) {
    const meta = options.collabMap?.[String(todo.id)]
    const pts =
      typeof meta?.effortPoints === 'number' && Number.isFinite(meta.effortPoints)
        ? Math.max(1, Math.min(13, Math.round(meta.effortPoints)))
        : 2

    if (todo.done) {
      completedTodos += 1
      completedPoints += pts
    } else {
      pendingTodos += 1
      pendingPoints += pts
      const blocker: TodoBlockerState =
        meta?.blocker && isTodoBlockerState(meta.blocker) ? meta.blocker : 'clear'
      if (blocker === 'blocked' || blocker === 'waiting-external') {
        blockedPendingCount += 1
      }
      const handoff: CollabHandoffState =
        meta?.handoff && isCollabHandoffState(meta.handoff) ? meta.handoff : 'none'
      handoffCounts[handoff] += 1
    }

    if (meta?.checkins?.length) {
      checkinCount += meta.checkins.length
      for (const chk of meta.checkins) {
        if (isTodoAssignee(chk.author)) {
          authorCheckins[chk.author] += 1
        }
      }
    }
  }

  const totalTodos = completedTodos + pendingTodos
  const completionRate = totalTodos > 0 ? Math.round((completedTodos / totalTodos) * 100) : 0
  const blockerRate = pendingTodos > 0 ? Math.round((blockedPendingCount / pendingTodos) * 100) : 0

  let handoffBottleneck: CollabHandoffState = 'none'
  let maxHandoff = 0
  for (const state of ['needs-review', 'waiting-partner', 'co-working'] as const) {
    if (handoffCounts[state] > maxHandoff) {
      maxHandoff = handoffCounts[state]
      handoffBottleneck = state
    }
  }

  let mostActiveAuthor: TodoAssignee | null = null
  let maxCheckins = 0
  for (const author of ['tangwz', 'lixq', 'shared'] as const) {
    if (authorCheckins[author] > maxCheckins) {
      maxCheckins = authorCheckins[author]
      mostActiveAuthor = author
    }
  }

  const highlights: string[] = [
    `已完成 ${completedTodos}/${totalTodos} 项待办（完成率 ${completionRate}%），累计完成 ${completedPoints} 点工作量。`,
  ]
  if (checkinCount > 0) {
    highlights.push(`累计记录 ${checkinCount} 条协作签到，沟通保持同步。`)
  }

  const actionItems: string[] = []
  if (blockedPendingCount > 0) {
    actionItems.push(`当前有 ${blockedPendingCount} 项待办处于受阻/等外部状态，建议优先疏通。`)
  }
  if (handoffBottleneck !== 'none') {
    actionItems.push(`交接瓶颈集中在「${HANDOFF_LABELS[handoffBottleneck]}」（${maxHandoff} 项），可集中确认一次。`)
  }
  if (actionItems.length === 0) {
    actionItems.push('当前协作节奏顺畅，可按计划推进下一批目标。')
  }

  return {
    totalTodos,
    completedTodos,
    pendingTodos,
    completionRate,
    completedPoints,
    pendingPoints,
    blockerRate,
    handoffBottleneck,
    checkinCount,
    mostActiveAuthor,
    highlights,
    actionItems,
  }
}

export type CollabEscalationKind = 'overdue-target' | 'stale-handoff' | 'long-blocked'
export type CollabEscalationSeverity = 'critical' | 'warning'

export interface CollabEscalationItem {
  todoId: number
  content: string
  assignee: TodoAssignee
  kind: CollabEscalationKind
  severity: CollabEscalationSeverity
  reason: string
}

export function detectCollabEscalations(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: {
    collabMap?: TodoCollabMap
    assignees?: Record<string, TodoAssignee>
    nowMs?: number
    todayStr?: string
    handoffStaleHours?: number
    blockerStaleHours?: number
  } = {},
): CollabEscalationItem[] {
  const nowMs = options.nowMs ?? Date.now()
  const todayStr = options.todayStr ?? new Date(nowMs).toISOString().slice(0, 10)
  const handoffStaleMs = Math.max(1, options.handoffStaleHours ?? 48) * 3600 * 1000
  const blockerStaleMs = Math.max(1, options.blockerStaleHours ?? 24) * 3600 * 1000
  const escalations: CollabEscalationItem[] = []

  for (const todo of todos) {
    if (todo.done) continue
    const meta = options.collabMap?.[String(todo.id)]
    if (!meta) continue

    const assignee: TodoAssignee =
      meta.assignee && isTodoAssignee(meta.assignee)
        ? meta.assignee
        : options.assignees?.[String(todo.id)] && isTodoAssignee(options.assignees[String(todo.id)])
          ? options.assignees[String(todo.id)]
          : todo.author === 'lixq'
            ? 'lixq'
            : 'tangwz'

    if (meta.targetDate && meta.targetDate < todayStr) {
      escalations.push({
        todoId: todo.id,
        content: todo.content,
        assignee,
        kind: 'overdue-target',
        severity: 'critical',
        reason: `目标日期 ${meta.targetDate} 已逾期`,
      })
      continue
    }

    const blocker: TodoBlockerState =
      meta.blocker && isTodoBlockerState(meta.blocker) ? meta.blocker : 'clear'
    if (
      (blocker === 'blocked' || blocker === 'waiting-external') &&
      typeof meta.updatedAt === 'number' &&
      nowMs - meta.updatedAt >= blockerStaleMs
    ) {
      escalations.push({
        todoId: todo.id,
        content: todo.content,
        assignee,
        kind: 'long-blocked',
        severity: 'critical',
        reason: meta.blockerReason?.trim() || `${BLOCKER_LABELS[blocker]}超过 ${Math.round(blockerStaleMs / 3600000)} 小时`,
      })
      continue
    }

    const handoff: CollabHandoffState =
      meta.handoff && isCollabHandoffState(meta.handoff) ? meta.handoff : 'none'
    if (
      (handoff === 'needs-review' || handoff === 'waiting-partner') &&
      typeof meta.updatedAt === 'number' &&
      nowMs - meta.updatedAt >= handoffStaleMs
    ) {
      escalations.push({
        todoId: todo.id,
        content: todo.content,
        assignee,
        kind: 'stale-handoff',
        severity: 'warning',
        reason: `${HANDOFF_LABELS[handoff]}超过 ${Math.round(handoffStaleMs / 3600000)} 小时未处理`,
      })
    }
  }

  const sevRank: Record<CollabEscalationSeverity, number> = { critical: 0, warning: 1 }
  return escalations.sort((a, b) => sevRank[a.severity] - sevRank[b.severity] || a.todoId - b.todoId)
}

export interface PartnerCapacityDetail {
  pendingCount: number
  pendingPoints: number
  overCount: boolean
  overPoints: boolean
}

export interface AssigneeCapacityReport {
  balanced: boolean
  overCapacity: Array<'tangwz' | 'lixq'>
  details: Record<'tangwz' | 'lixq', PartnerCapacityDetail>
}

export function checkAssigneeCapacity(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: {
    assignees?: Record<string, TodoAssignee>
    collabMap?: TodoCollabMap
    maxPendingPerPartner?: number
    maxPointsPerPartner?: number
  } = {},
): AssigneeCapacityReport {
  const maxCount = Math.max(1, Math.floor(options.maxPendingPerPartner ?? 6))
  const maxPoints = Math.max(1, Math.floor(options.maxPointsPerPartner ?? 18))
  const summary = computePartnerWorkloadSummary(todos, options)

  const details: Record<'tangwz' | 'lixq', PartnerCapacityDetail> = {
    tangwz: {
      pendingCount: summary.partners.tangwz.pendingCount,
      pendingPoints: summary.partners.tangwz.pendingPoints,
      overCount: summary.partners.tangwz.pendingCount > maxCount,
      overPoints: summary.partners.tangwz.pendingPoints > maxPoints,
    },
    lixq: {
      pendingCount: summary.partners.lixq.pendingCount,
      pendingPoints: summary.partners.lixq.pendingPoints,
      overCount: summary.partners.lixq.pendingCount > maxCount,
      overPoints: summary.partners.lixq.pendingPoints > maxPoints,
    },
  }

  const overCapacity: Array<'tangwz' | 'lixq'> = []
  if (details.tangwz.overCount || details.tangwz.overPoints) overCapacity.push('tangwz')
  if (details.lixq.overCount || details.lixq.overPoints) overCapacity.push('lixq')

  return {
    balanced: overCapacity.length === 0,
    overCapacity,
    details,
  }
}

export function validateHandoffTransition(
  from: CollabHandoffState,
  to: CollabHandoffState,
): { valid: boolean; reason: string } {
  if (!isCollabHandoffState(from) || !isCollabHandoffState(to)) {
    return { valid: false, reason: '无效的交接状态' }
  }
  if (from === to) {
    return { valid: true, reason: '状态未变更' }
  }
  if (from === 'needs-review' && to === 'waiting-partner') {
    return { valid: false, reason: '待确认状态应先完成确认或转为双人共创，不能直接退回等待接力' }
  }
  return { valid: true, reason: `允许从 ${HANDOFF_LABELS[from]} 切换为 ${HANDOFF_LABELS[to]}` }
}

export function mergeStaleTodoCollabMeta(
  local: TodoCollabMeta | undefined,
  remote: TodoCollabMeta | undefined,
  nowMs = Date.now(),
): TodoCollabMeta {
  if (!local && !remote) return {}
  if (!local) return { ...remote }
  if (!remote) return { ...local }

  const localTs = typeof local.updatedAt === 'number' && Number.isFinite(local.updatedAt) ? local.updatedAt : 0
  const remoteTs = typeof remote.updatedAt === 'number' && Number.isFinite(remote.updatedAt) ? remote.updatedAt : 0
  const primary = remoteTs >= localTs ? remote : local
  const secondary = remoteTs >= localTs ? local : remote

  const subtaskMap = new Map<string, TodoSubtask>()
  for (const sub of [...(secondary.subtasks ?? []), ...(primary.subtasks ?? [])]) {
    const prev = subtaskMap.get(sub.id)
    subtaskMap.set(sub.id, prev ? { ...sub, done: prev.done || sub.done } : { ...sub })
  }

  const checkinMap = new Map<string, TodoCollabCheckin>()
  for (const chk of [...(secondary.checkins ?? []), ...(primary.checkins ?? [])]) {
    if (!checkinMap.has(chk.id)) {
      checkinMap.set(chk.id, { ...chk })
    }
  }
  const mergedCheckins = Array.from(checkinMap.values())
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(-20)

  const merged: TodoCollabMeta = {
    ...secondary,
    ...primary,
    updatedAt: Math.max(localTs, remoteTs, nowMs),
  }
  if (subtaskMap.size > 0) merged.subtasks = Array.from(subtaskMap.values())
  if (mergedCheckins.length > 0) merged.checkins = mergedCheckins
  return merged
}

export interface CollabActivityDigest {
  recentCheckinCount: number
  updatedTodoCount: number
  activeAuthors: TodoAssignee[]
  summaryText: string
}

export function buildCollabActivityDigest(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: {
    assignees?: Record<string, TodoAssignee>
    collabMap?: TodoCollabMap
    nowMs?: number
    windowMs?: number
  } = {},
): CollabActivityDigest {
  const nowMs = options.nowMs ?? Date.now()
  const windowMs = Math.max(1000, options.windowMs ?? 24 * 60 * 60 * 1000)
  const cutoff = nowMs - windowMs

  let recentCheckinCount = 0
  let updatedTodoCount = 0
  const authorSet = new Set<TodoAssignee>()

  for (const todo of todos) {
    const meta = options.collabMap?.[String(todo.id)]
    if (!meta) continue
    if (typeof meta.updatedAt === 'number' && meta.updatedAt >= cutoff && meta.updatedAt <= nowMs) {
      updatedTodoCount += 1
    }
    if (Array.isArray(meta.checkins)) {
      for (const chk of meta.checkins) {
        if (chk.createdAt >= cutoff && chk.createdAt <= nowMs) {
          recentCheckinCount += 1
          authorSet.add(chk.author)
        }
      }
    }
  }

  const activeAuthors = Array.from(authorSet)
  const summaryText =
    updatedTodoCount === 0 && recentCheckinCount === 0
      ? '近期暂无协作动态'
      : `近期更新 ${updatedTodoCount} 项待办，新增 ${recentCheckinCount} 条协作打卡`

  return {
    recentCheckinCount,
    updatedTodoCount,
    activeAuthors,
    summaryText,
  }
}

export interface PartnerWorkloadFairness {
  tangwzCount: number
  lixqCount: number
  sharedCount: number
  tangwzPoints: number
  lixqPoints: number
  sharedPoints: number
  pointsDelta: number
  countDelta: number
  heavierPartner: 'tangwz' | 'lixq' | 'even'
  fairnessIndex: number
}

export function computePartnerWorkloadFairness(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: {
    assignees?: Record<string, TodoAssignee>
    collabMap?: TodoCollabMap
  } = {},
): PartnerWorkloadFairness {
  let tangwzCount = 0
  let lixqCount = 0
  let sharedCount = 0
  let tangwzPoints = 0
  let lixqPoints = 0
  let sharedPoints = 0

  for (const todo of todos) {
    if (todo.done) continue
    const key = String(todo.id)
    const meta = options.collabMap?.[key]
    const assignee: TodoAssignee =
      meta?.assignee ??
      options.assignees?.[key] ??
      (isTodoAssignee(todo.author) ? todo.author : 'shared')
    const points =
      typeof meta?.effortPoints === 'number' && Number.isFinite(meta.effortPoints)
        ? Math.max(1, Math.min(13, Math.round(meta.effortPoints)))
        : 1

    if (assignee === 'tangwz') {
      tangwzCount += 1
      tangwzPoints += points
    } else if (assignee === 'lixq') {
      lixqCount += 1
      lixqPoints += points
    } else {
      sharedCount += 1
      sharedPoints += points
    }
  }

  const pointsDelta = Math.abs(tangwzPoints - lixqPoints)
  const countDelta = Math.abs(tangwzCount - lixqCount)
  const totalPartnerPoints = tangwzPoints + lixqPoints
  const fairnessIndex =
    totalPartnerPoints === 0
      ? 1
      : Number((1 - pointsDelta / totalPartnerPoints).toFixed(4))

  const heavierPartner: 'tangwz' | 'lixq' | 'even' =
    tangwzPoints > lixqPoints ? 'tangwz' : lixqPoints > tangwzPoints ? 'lixq' : 'even'

  return {
    tangwzCount,
    lixqCount,
    sharedCount,
    tangwzPoints,
    lixqPoints,
    sharedPoints,
    pointsDelta,
    countDelta,
    heavierPartner,
    fairnessIndex,
  }
}

export interface StalledHandoffItem {
  todoId: number
  content: string
  handoff: CollabHandoffState
  assignee: TodoAssignee
  lastActivityAt: number
  ageMs: number
}

export interface StalledHandoffReport {
  thresholdMs: number
  stalledCount: number
  items: StalledHandoffItem[]
}

export function detectStalledHandoffs(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: {
    assignees?: Record<string, TodoAssignee>
    collabMap?: TodoCollabMap
    nowMs?: number
    thresholdMs?: number
    includeCoWorking?: boolean
  } = {},
): StalledHandoffReport {
  const nowMs = options.nowMs ?? Date.now()
  const thresholdMs = Math.max(1000, options.thresholdMs ?? 48 * 60 * 60 * 1000)
  const items: StalledHandoffItem[] = []

  for (const todo of todos) {
    if (todo.done) continue
    const key = String(todo.id)
    const meta = options.collabMap?.[key]
    const handoff = meta?.handoff ?? 'none'
    const isTrackedHandoff =
      handoff === 'needs-review' ||
      handoff === 'waiting-partner' ||
      (Boolean(options.includeCoWorking) && handoff === 'co-working')
    if (!isTrackedHandoff) continue

    let lastActivityAt =
      typeof meta?.updatedAt === 'number' && Number.isFinite(meta.updatedAt) ? meta.updatedAt : 0
    if (Array.isArray(meta?.checkins)) {
      for (const chk of meta.checkins) {
        if (typeof chk.createdAt === 'number' && Number.isFinite(chk.createdAt)) {
          lastActivityAt = Math.max(lastActivityAt, chk.createdAt)
        }
      }
    }
    if (lastActivityAt <= 0 || lastActivityAt > nowMs) continue

    const ageMs = nowMs - lastActivityAt
    if (ageMs >= thresholdMs) {
      const assignee: TodoAssignee =
        meta?.assignee ??
        options.assignees?.[key] ??
        (isTodoAssignee(todo.author) ? todo.author : 'shared')
      items.push({
        todoId: todo.id,
        content: todo.content,
        handoff,
        assignee,
        lastActivityAt,
        ageMs,
      })
    }
  }

  items.sort((a, b) => b.ageMs - a.ageMs)

  return {
    thresholdMs,
    stalledCount: items.length,
    items,
  }
}

export interface SubtaskAndBlockerSummary {
  pendingTodoCount: number
  blockedCount: number
  waitingExternalCount: number
  blockedTodoIds: number[]
  totalSubtasks: number
  completedSubtasks: number
  completionRate: number
  pendingByAssignee: Record<TodoAssignee, number>
}

export function summarizeSubtasksAndBlockers(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: {
    collabMap?: TodoCollabMap
  } = {},
): SubtaskAndBlockerSummary {
  let pendingTodoCount = 0
  let blockedCount = 0
  let waitingExternalCount = 0
  const blockedTodoIds: number[] = []
  let totalSubtasks = 0
  let completedSubtasks = 0
  const pendingByAssignee: Record<TodoAssignee, number> = {
    tangwz: 0,
    lixq: 0,
    shared: 0,
  }

  for (const todo of todos) {
    const meta = options.collabMap?.[String(todo.id)]
    if (!todo.done) {
      pendingTodoCount += 1
      if (meta?.blocker === 'blocked') {
        blockedCount += 1
        blockedTodoIds.push(todo.id)
      } else if (meta?.blocker === 'waiting-external') {
        waitingExternalCount += 1
      }
    }

    if (Array.isArray(meta?.subtasks)) {
      for (const sub of meta.subtasks) {
        totalSubtasks += 1
        if (sub.done) {
          completedSubtasks += 1
        } else {
          pendingByAssignee[sub.assignee] += 1
        }
      }
    }
  }

  const completionRate =
    totalSubtasks === 0 ? 1 : Number((completedSubtasks / totalSubtasks).toFixed(4))

  return {
    pendingTodoCount,
    blockedCount,
    waitingExternalCount,
    blockedTodoIds,
    totalSubtasks,
    completedSubtasks,
    completionRate,
    pendingByAssignee,
  }
}

export type HandoffRiskLevel = 'low' | 'medium' | 'high'

export interface HandoffEscalationRiskItem {
  todoId: number
  content: string
  assignee: TodoAssignee
  handoff: CollabHandoffState
  blocker: TodoBlockerState
  ageHours: number
  breachedSla: boolean
  riskScore: number
  riskLevel: HandoffRiskLevel
}

export interface HandoffEscalationRiskReport {
  slaHours: number
  highRiskCount: number
  breachedCount: number
  items: HandoffEscalationRiskItem[]
}

export function scoreHandoffEscalationRisk(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: {
    assignees?: Record<string, TodoAssignee>
    collabMap?: TodoCollabMap
    nowMs?: number
    slaHours?: number
  } = {},
): HandoffEscalationRiskReport {
  const nowMs = options.nowMs ?? Date.now()
  const slaHours = Math.max(1, options.slaHours ?? 48)
  const items: HandoffEscalationRiskItem[] = []

  for (const todo of todos) {
    if (todo.done) continue
    const meta = options.collabMap?.[String(todo.id)]
    const handoff: CollabHandoffState =
      meta?.handoff && isCollabHandoffState(meta.handoff) ? meta.handoff : 'none'
    const blocker: TodoBlockerState =
      meta?.blocker && isTodoBlockerState(meta.blocker) ? meta.blocker : 'clear'

    if (handoff === 'none' && blocker === 'clear') continue

    const assignee = getEffectiveAssignee(todo, options.assignees, options.collabMap)
    let latestCheckinAt = 0
    if (Array.isArray(meta?.checkins)) {
      for (const chk of meta.checkins) {
        if (typeof chk.createdAt === 'number' && chk.createdAt > latestCheckinAt) {
          latestCheckinAt = chk.createdAt
        }
      }
    }
    const lastActivityAt = Math.max(meta?.updatedAt ?? 0, latestCheckinAt)
    const ageHours =
      lastActivityAt > 0 && nowMs > lastActivityAt
        ? Number(((nowMs - lastActivityAt) / (60 * 60 * 1000)).toFixed(2))
        : 0

    const breachedSla = ageHours >= slaHours
    let riskScore = 0
    if (blocker === 'blocked') riskScore += 45
    else if (blocker === 'waiting-external') riskScore += 30

    if (handoff === 'waiting-partner' || handoff === 'needs-review') riskScore += 25
    else if (handoff === 'co-working') riskScore += 10

    if (slaHours > 0) {
      riskScore += Math.min(35, Math.round((ageHours / slaHours) * 30))
    }
    riskScore = Math.min(100, Math.max(0, riskScore))

    const riskLevel: HandoffRiskLevel =
      riskScore >= 70 ? 'high' : riskScore >= 40 ? 'medium' : 'low'

    items.push({
      todoId: todo.id,
      content: todo.content,
      assignee,
      handoff,
      blocker,
      ageHours,
      breachedSla,
      riskScore,
      riskLevel,
    })
  }

  items.sort((a, b) => b.riskScore - a.riskScore || a.todoId - b.todoId)

  return {
    slaHours,
    highRiskCount: items.filter((item) => item.riskLevel === 'high').length,
    breachedCount: items.filter((item) => item.breachedSla).length,
    items,
  }
}

export type CollabCadenceLevel = 'quiet' | 'steady' | 'vibrant'

export interface CollabCadenceSummary {
  windowDays: number
  totalCheckins: number
  byAuthor: Record<TodoAssignee, number>
  activeDays: number
  bothPartnersActive: boolean
  cadenceLevel: CollabCadenceLevel
}

export function computeCollabCadenceSummary(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: {
    collabMap?: TodoCollabMap
    nowMs?: number
    windowDays?: number
  } = {},
): CollabCadenceSummary {
  const nowMs = options.nowMs ?? Date.now()
  const windowDays = Math.max(1, Math.floor(options.windowDays ?? 7))
  const cutoffMs = nowMs - windowDays * 24 * 60 * 60 * 1000

  const byAuthor: Record<TodoAssignee, number> = {
    tangwz: 0,
    lixq: 0,
    shared: 0,
  }
  const activeDayKeys = new Set<string>()
  let totalCheckins = 0

  for (const todo of todos) {
    const meta = options.collabMap?.[String(todo.id)]
    if (!Array.isArray(meta?.checkins)) continue
    for (const chk of meta.checkins) {
      if (typeof chk.createdAt !== 'number' || chk.createdAt < cutoffMs || chk.createdAt > nowMs) {
        continue
      }
      totalCheckins += 1
      byAuthor[chk.author] += 1
      const d = new Date(chk.createdAt)
      if (!Number.isNaN(d.getTime())) {
        activeDayKeys.add(d.toISOString().slice(0, 10))
      }
    }
  }

  const activeDays = activeDayKeys.size
  const bothPartnersActive = byAuthor.tangwz > 0 && byAuthor.lixq > 0
  const cadenceLevel: CollabCadenceLevel =
    totalCheckins >= 5 && bothPartnersActive
      ? 'vibrant'
      : totalCheckins >= 2 || activeDays >= 2
        ? 'steady'
        : 'quiet'

  return {
    windowDays,
    totalCheckins,
    byAuthor,
    activeDays,
    bothPartnersActive,
    cadenceLevel,
  }
}

export interface BatchReassignPlan {
  shouldReassign: boolean
  fromAssignee: 'tangwz' | 'lixq' | null
  toAssignee: 'tangwz' | 'lixq' | null
  todoIds: number[]
  shiftedPoints: number
  beforeDelta: number
  afterDelta: number
}

export function recommendBatchReassignPlan(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: {
    assignees?: Record<string, TodoAssignee>
    collabMap?: TodoCollabMap
    maxShiftCount?: number
  } = {},
): BatchReassignPlan {
  const maxShiftCount = Math.max(1, Math.floor(options.maxShiftCount ?? 3))
  const partnerItems: Record<'tangwz' | 'lixq', Array<{ id: number; points: number; blocked: boolean }>> = {
    tangwz: [],
    lixq: [],
  }
  const points: Record<'tangwz' | 'lixq', number> = {
    tangwz: 0,
    lixq: 0,
  }

  for (const todo of todos) {
    if (todo.done) continue
    const assignee = getEffectiveAssignee(todo, options.assignees, options.collabMap)
    if (assignee !== 'tangwz' && assignee !== 'lixq') continue
    const meta = options.collabMap?.[String(todo.id)]
    const pts =
      typeof meta?.effortPoints === 'number' && Number.isFinite(meta.effortPoints)
        ? Math.max(1, Math.min(13, Math.round(meta.effortPoints)))
        : 1
    const blocked = meta?.blocker === 'blocked' || meta?.blocker === 'waiting-external'
    partnerItems[assignee].push({ id: todo.id, points: pts, blocked })
    points[assignee] += pts
  }

  const beforeDelta = Math.abs(points.tangwz - points.lixq)
  if (beforeDelta < 2) {
    return {
      shouldReassign: false,
      fromAssignee: null,
      toAssignee: null,
      todoIds: [],
      shiftedPoints: 0,
      beforeDelta,
      afterDelta: beforeDelta,
    }
  }

  const fromAssignee: 'tangwz' | 'lixq' = points.tangwz > points.lixq ? 'tangwz' : 'lixq'
  const toAssignee: 'tangwz' | 'lixq' = fromAssignee === 'tangwz' ? 'lixq' : 'tangwz'

  const candidates = partnerItems[fromAssignee]
    .filter((item) => !item.blocked)
    .sort((a, b) => a.points - b.points || a.id - b.id)

  const targetShift = Math.ceil(beforeDelta / 2)
  const todoIds: number[] = []
  let shiftedPoints = 0

  for (const item of candidates) {
    if (todoIds.length >= maxShiftCount) break
    if (shiftedPoints + item.points > targetShift && todoIds.length > 0) continue
    todoIds.push(item.id)
    shiftedPoints += item.points
    if (shiftedPoints >= targetShift) break
  }

  const afterDelta = Math.abs(points[fromAssignee] - shiftedPoints - (points[toAssignee] + shiftedPoints))

  return {
    shouldReassign: todoIds.length > 0,
    fromAssignee: todoIds.length > 0 ? fromAssignee : null,
    toAssignee: todoIds.length > 0 ? toAssignee : null,
    todoIds,
    shiftedPoints,
    beforeDelta,
    afterDelta,
  }
}

export interface HandoffBottleneckBucket {
  state: Exclude<CollabHandoffState, 'none'>
  count: number
  effortPoints: number
  oldestAgeHours: number
  todoIds: number[]
}

export interface HandoffBottleneckReport {
  totalActiveHandoffs: number
  bottleneckState: Exclude<CollabHandoffState, 'none'> | null
  buckets: Record<Exclude<CollabHandoffState, 'none'>, HandoffBottleneckBucket>
  byPartner: Record<TodoAssignee, number>
  summaryText: string
}

export function buildHandoffBottleneckReport(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: {
    assignees?: Record<string, TodoAssignee>
    collabMap?: TodoCollabMap
    nowMs?: number
  } = {},
): HandoffBottleneckReport {
  const nowMs = typeof options.nowMs === 'number' && Number.isFinite(options.nowMs) ? options.nowMs : Date.now()
  const buckets: Record<Exclude<CollabHandoffState, 'none'>, HandoffBottleneckBucket> = {
    'needs-review': { state: 'needs-review', count: 0, effortPoints: 0, oldestAgeHours: 0, todoIds: [] },
    'waiting-partner': { state: 'waiting-partner', count: 0, effortPoints: 0, oldestAgeHours: 0, todoIds: [] },
    'co-working': { state: 'co-working', count: 0, effortPoints: 0, oldestAgeHours: 0, todoIds: [] },
  }
  const byPartner: Record<TodoAssignee, number> = {
    tangwz: 0,
    lixq: 0,
    shared: 0,
  }

  let totalActiveHandoffs = 0
  for (const todo of todos) {
    if (todo.done) continue
    const meta = options.collabMap?.[String(todo.id)]
    const handoff: CollabHandoffState = meta?.handoff && isCollabHandoffState(meta.handoff) ? meta.handoff : 'none'
    if (handoff === 'none') continue

    totalActiveHandoffs++
    const assignee = getEffectiveAssignee(todo, options.assignees, options.collabMap)
    byPartner[assignee]++

    const pts =
      typeof meta?.effortPoints === 'number' && Number.isFinite(meta.effortPoints)
        ? Math.max(1, Math.min(13, Math.round(meta.effortPoints)))
        : 1
    const updatedAt =
      typeof meta?.updatedAt === 'number' && Number.isFinite(meta.updatedAt) && meta.updatedAt > 0
        ? meta.updatedAt
        : nowMs
    const ageHours = Math.max(0, Math.round(((nowMs - updatedAt) / 3_600_000) * 10) / 10)

    const bucket = buckets[handoff]
    bucket.count++
    bucket.effortPoints += pts
    bucket.oldestAgeHours = Math.max(bucket.oldestAgeHours, ageHours)
    bucket.todoIds.push(todo.id)
  }

  const ranked = Object.values(buckets)
    .filter((b) => b.count > 0)
    .sort((a, b) => b.count - a.count || b.effortPoints - a.effortPoints || b.oldestAgeHours - a.oldestAgeHours)

  const bottleneckState = ranked[0]?.state ?? null
  const summaryText = bottleneckState
    ? `当前共 ${totalActiveHandoffs} 项交接中，主要卡点为「${HANDOFF_LABELS[bottleneckState]}」（${buckets[bottleneckState].count} 项）`
    : '当前无积压交接事项，协作流转顺畅'

  return {
    totalActiveHandoffs,
    bottleneckState,
    buckets,
    byPartner,
    summaryText,
  }
}

export interface PartnerLatencyStats {
  replyCount: number
  averageReplyHours: number | null
  medianReplyHours: number | null
}

export interface PartnerResponseLatencyReport {
  tangwz: PartnerLatencyStats
  lixq: PartnerLatencyStats
  overallAverageHours: number | null
  totalReplies: number
}

export function computePartnerResponseLatency(
  todos: ReadonlyArray<{ id: number }>,
  options: { collabMap?: TodoCollabMap } = {},
): PartnerResponseLatencyReport {
  const latencies: Record<'tangwz' | 'lixq', number[]> = {
    tangwz: [],
    lixq: [],
  }

  for (const todo of todos) {
    const checkins = options.collabMap?.[String(todo.id)]?.checkins
    if (!Array.isArray(checkins) || checkins.length < 2) continue

    const sorted = [...checkins]
      .filter((c) => c && (c.author === 'tangwz' || c.author === 'lixq') && Number.isFinite(c.createdAt) && c.createdAt > 0)
      .sort((a, b) => a.createdAt - b.createdAt)

    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1]!
      const curr = sorted[i]!
      if (prev.author !== curr.author && (curr.author === 'tangwz' || curr.author === 'lixq')) {
        const hours = Math.max(0, (curr.createdAt - prev.createdAt) / 3_600_000)
        latencies[curr.author].push(hours)
      }
    }
  }

  const summarize = (arr: number[]): PartnerLatencyStats => {
    if (arr.length === 0) {
      return { replyCount: 0, averageReplyHours: null, medianReplyHours: null }
    }
    const sorted = [...arr].sort((a, b) => a - b)
    const sum = sorted.reduce((acc, v) => acc + v, 0)
    const mid = Math.floor(sorted.length / 2)
    const medianRaw = sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
    return {
      replyCount: sorted.length,
      averageReplyHours: Math.round((sum / sorted.length) * 100) / 100,
      medianReplyHours: Math.round(medianRaw * 100) / 100,
    }
  }

  const tangwz = summarize(latencies.tangwz)
  const lixq = summarize(latencies.lixq)
  const all = [...latencies.tangwz, ...latencies.lixq]
  const overallAverageHours =
    all.length > 0 ? Math.round((all.reduce((acc, v) => acc + v, 0) / all.length) * 100) / 100 : null

  return {
    tangwz,
    lixq,
    overallAverageHours,
    totalReplies: all.length,
  }
}

export interface StandupFocusItem {
  todoId: number
  content: string
  assignee: TodoAssignee
  effortPoints: number
  handoff: CollabHandoffState
  blocker: TodoBlockerState
  targetDate: string | null
  overdue: boolean
}

export interface CollabDailyStandupPlan {
  todayIso: string
  focusItemsByPartner: Record<TodoAssignee, StandupFocusItem[]>
  unblockQueue: StandupFocusItem[]
  overdueCount: number
  standupHeadline: string
}

export function planCollabDailyStandup(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: {
    assignees?: Record<string, TodoAssignee>
    collabMap?: TodoCollabMap
    todayIso?: string
    maxPerPartner?: number
  } = {},
): CollabDailyStandupPlan {
  const todayIso =
    typeof options.todayIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(options.todayIso.trim())
      ? options.todayIso.trim()
      : '2026-12-13'
  const maxPerPartner = Math.max(1, Math.min(10, Math.floor(options.maxPerPartner ?? 3)))

  const focusItemsByPartner: Record<TodoAssignee, StandupFocusItem[]> = {
    tangwz: [],
    lixq: [],
    shared: [],
  }
  const unblockQueue: StandupFocusItem[] = []
  let overdueCount = 0

  for (const todo of todos) {
    if (todo.done) continue
    const meta = options.collabMap?.[String(todo.id)]
    const assignee = getEffectiveAssignee(todo, options.assignees, options.collabMap)
    const handoff: CollabHandoffState = meta?.handoff && isCollabHandoffState(meta.handoff) ? meta.handoff : 'none'
    const blocker: TodoBlockerState = meta?.blocker && isTodoBlockerState(meta.blocker) ? meta.blocker : 'clear'
    const effortPoints =
      typeof meta?.effortPoints === 'number' && Number.isFinite(meta.effortPoints)
        ? Math.max(1, Math.min(13, Math.round(meta.effortPoints)))
        : 1
    const targetDate =
      typeof meta?.targetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(meta.targetDate.trim())
        ? meta.targetDate.trim()
        : null
    const overdue = Boolean(targetDate && targetDate < todayIso)
    if (overdue) overdueCount++

    const item: StandupFocusItem = {
      todoId: todo.id,
      content: todo.content,
      assignee,
      effortPoints,
      handoff,
      blocker,
      targetDate,
      overdue,
    }

    if (blocker === 'blocked' || blocker === 'waiting-external') {
      unblockQueue.push(item)
    }
    focusItemsByPartner[assignee].push(item)
  }

  const priorityScore = (item: StandupFocusItem): number => {
    let score = item.effortPoints
    if (item.overdue) score += 50
    if (item.blocker !== 'clear') score += 30
    if (item.handoff === 'needs-review' || item.handoff === 'waiting-partner') score += 20
    return score
  }

  for (const key of ['tangwz', 'lixq', 'shared'] as const) {
    focusItemsByPartner[key] = focusItemsByPartner[key]
      .sort((a, b) => priorityScore(b) - priorityScore(a) || a.todoId - b.todoId)
      .slice(0, maxPerPartner)
  }

  unblockQueue.sort((a, b) => (a.blocker === 'blocked' ? -1 : 1) - (b.blocker === 'blocked' ? -1 : 1) || a.todoId - b.todoId)

  const totalPending = todos.filter((t) => !t.done).length
  const standupHeadline =
    totalPending === 0
      ? '今日待办已全部清空，可以轻松安排双人休闲时光'
      : `今日站会：共 ${totalPending} 项待办，${unblockQueue.length} 项待疏通，${overdueCount} 项已逾期`

  return {
    todayIso,
    focusItemsByPartner,
    unblockQueue,
    overdueCount,
    standupHeadline,
  }
}

export interface TodoDateConflict {
  targetDate: string
  assignee: TodoAssignee
  todoIds: number[]
  totalPoints: number
  reason: string
}

export interface TodoDateConflictReport {
  conflicts: TodoDateConflict[]
  totalConflictDays: number
  affectedTodoIds: number[]
}

export function detectTodoTargetDateConflicts(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: {
    assignees?: Record<string, TodoAssignee>
    collabMap?: TodoCollabMap
    maxItemsPerDay?: number
    maxPointsPerDay?: number
  } = {},
): TodoDateConflictReport {
  const maxItems = Math.max(1, Math.floor(options.maxItemsPerDay ?? 2))
  const maxPoints = Math.max(1, Math.floor(options.maxPointsPerDay ?? 8))
  const buckets = new Map<string, { targetDate: string; assignee: TodoAssignee; todoIds: number[]; totalPoints: number }>()

  for (const todo of todos) {
    if (todo.done) continue
    const meta = options.collabMap?.[String(todo.id)]
    const targetDate = typeof meta?.targetDate === 'string' ? meta.targetDate.trim() : ''
    if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) continue

    const assignee = getEffectiveAssignee(todo, options.assignees, options.collabMap)
    const pts =
      typeof meta?.effortPoints === 'number' && Number.isFinite(meta.effortPoints)
        ? Math.max(1, Math.min(13, Math.round(meta.effortPoints)))
        : 1
    const key = `${targetDate}::${assignee}`
    const existing = buckets.get(key)
    if (existing) {
      existing.todoIds.push(todo.id)
      existing.totalPoints += pts
    } else {
      buckets.set(key, {
        targetDate,
        assignee,
        todoIds: [todo.id],
        totalPoints: pts,
      })
    }
  }

  const conflicts: TodoDateConflict[] = []
  const affectedSet = new Set<number>()
  const conflictDays = new Set<string>()

  for (const bucket of buckets.values()) {
    const overItems = bucket.todoIds.length > maxItems
    const overPoints = bucket.totalPoints > maxPoints
    if (!overItems && !overPoints) continue

    const reasons: string[] = []
    if (overItems) reasons.push(`同日待办 ${bucket.todoIds.length} 项（上限 ${maxItems}）`)
    if (overPoints) reasons.push(`同日能量点 ${bucket.totalPoints} pt（上限 ${maxPoints}）`)

    conflicts.push({
      targetDate: bucket.targetDate,
      assignee: bucket.assignee,
      todoIds: [...bucket.todoIds].sort((a, b) => a - b),
      totalPoints: bucket.totalPoints,
      reason: reasons.join('，'),
    })
    conflictDays.add(bucket.targetDate)
    for (const id of bucket.todoIds) affectedSet.add(id)
  }

  conflicts.sort((a, b) => a.targetDate.localeCompare(b.targetDate) || a.assignee.localeCompare(b.assignee))

  return {
    conflicts,
    totalConflictDays: conflictDays.size,
    affectedTodoIds: [...affectedSet].sort((a, b) => a - b),
  }
}

export interface BatchHandoffTransitionResult {
  collabMap: TodoCollabMap
  updatedIds: number[]
  skipped: Array<{ todoId: number; reason: string }>
}

export function batchTransitionTodoHandoff(
  collabMap: TodoCollabMap,
  todoIds: readonly number[],
  targetHandoff: CollabHandoffState,
  nowMs = Date.now(),
): BatchHandoffTransitionResult {
  if (!isCollabHandoffState(targetHandoff)) {
    return {
      collabMap: { ...collabMap },
      updatedIds: [],
      skipped: todoIds.map((todoId) => ({ todoId, reason: '无效的交接状态' })),
    }
  }

  const next: TodoCollabMap = { ...collabMap }
  const updatedIds: number[] = []
  const skipped: Array<{ todoId: number; reason: string }> = []
  const seen = new Set<number>()

  for (const todoId of todoIds) {
    if (typeof todoId !== 'number' || !Number.isFinite(todoId) || seen.has(todoId)) continue
    seen.add(todoId)
    const key = String(todoId)
    const prev = next[key]
    const currentHandoff: CollabHandoffState =
      prev?.handoff && isCollabHandoffState(prev.handoff) ? prev.handoff : 'none'

    if (currentHandoff === targetHandoff) {
      skipped.push({ todoId, reason: '已处于目标交接状态' })
      continue
    }

    const check = validateHandoffTransition(currentHandoff, targetHandoff)
    if (!check.valid) {
      skipped.push({ todoId, reason: check.reason || '不允许的状态流转' })
      continue
    }

    next[key] = {
      ...prev,
      handoff: targetHandoff,
      updatedAt: nowMs,
    }
    updatedIds.push(todoId)
  }

  return { collabMap: next, updatedIds, skipped }
}

export interface StaleTodoNudge {
  todoId: number
  assignee: TodoAssignee
  idleDays: number
  urgency: 'high' | 'medium'
  reason: string
}

export function detectStaleTodoNudges(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: {
    assignees?: Record<string, TodoAssignee>
    collabMap?: TodoCollabMap
    nowMs?: number
    staleDays?: number
  } = {},
): StaleTodoNudge[] {
  const nowMs = options.nowMs ?? Date.now()
  const staleDays = Math.max(1, Math.floor(options.staleDays ?? 5))
  const dayMs = 24 * 60 * 60 * 1000
  const nudges: StaleTodoNudge[] = []

  for (const todo of todos) {
    if (todo.done) continue
    const meta = options.collabMap?.[String(todo.id)]
    const assignee = getEffectiveAssignee(todo, options.assignees, options.collabMap)
    const latestCheckin = Array.isArray(meta?.checkins)
      ? meta.checkins.reduce((max, c) => Math.max(max, c.createdAt), 0)
      : 0
    const lastTouched = Math.max(meta?.updatedAt ?? 0, latestCheckin)
    if (lastTouched <= 0) continue

    const idleDays = Math.floor((nowMs - lastTouched) / dayMs)
    if (idleDays < staleDays) continue

    const isBlocked = meta?.blocker === 'blocked' || meta?.blocker === 'waiting-external'
    const urgency: 'high' | 'medium' = isBlocked || idleDays >= staleDays * 2 ? 'high' : 'medium'
    nudges.push({
      todoId: todo.id,
      assignee,
      idleDays,
      urgency,
      reason: isBlocked
        ? `已停滞 ${idleDays} 天且存在阻塞，建议优先疏通`
        : `已 ${idleDays} 天未更新协作动态，可同步一次进度`,
    })
  }

  return nudges.sort((a, b) => {
    if (a.urgency !== b.urgency) return a.urgency === 'high' ? -1 : 1
    return b.idleDays - a.idleDays || a.todoId - b.todoId
  })
}

export interface PartnerThroughputStats {
  completedCount: number
  completedPoints: number
  activeHandoffCount: number
}

export interface HandoffThroughputSummary {
  windowDays: number
  totalCompleted: number
  totalCompletedPoints: number
  activeHandoffs: number
  byPartner: Record<TodoAssignee, PartnerThroughputStats>
  headline: string
}

export function computeHandoffThroughputSummary(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: {
    assignees?: Record<string, TodoAssignee>
    collabMap?: TodoCollabMap
    nowMs?: number
    windowDays?: number
  } = {},
): HandoffThroughputSummary {
  const nowMs = options.nowMs ?? Date.now()
  const windowDays = Math.max(1, Math.floor(options.windowDays ?? 7))
  const cutoffMs = nowMs - windowDays * 24 * 60 * 60 * 1000

  const byPartner: Record<TodoAssignee, PartnerThroughputStats> = {
    tangwz: { completedCount: 0, completedPoints: 0, activeHandoffCount: 0 },
    lixq: { completedCount: 0, completedPoints: 0, activeHandoffCount: 0 },
    shared: { completedCount: 0, completedPoints: 0, activeHandoffCount: 0 },
  }

  let totalCompleted = 0
  let totalCompletedPoints = 0
  let activeHandoffs = 0

  for (const todo of todos) {
    const meta = options.collabMap?.[String(todo.id)]
    const assignee = getEffectiveAssignee(todo, options.assignees, options.collabMap)
    const points = typeof meta?.effortPoints === 'number' && meta.effortPoints > 0 ? meta.effortPoints : 1

    if (todo.done) {
      const updatedAt = meta?.updatedAt ?? 0
      if (updatedAt === 0 || updatedAt >= cutoffMs) {
        totalCompleted += 1
        totalCompletedPoints += points
        byPartner[assignee].completedCount += 1
        byPartner[assignee].completedPoints += points
      }
      continue
    }

    const handoff = meta?.handoff
    if (handoff === 'needs-review' || handoff === 'waiting-partner') {
      activeHandoffs += 1
      byPartner[assignee].activeHandoffCount += 1
    }
  }

  const headline =
    totalCompleted === 0 && activeHandoffs === 0
      ? `近 ${windowDays} 天暂无完成或待交接事项`
      : `近 ${windowDays} 天完成 ${totalCompleted} 项（${totalCompletedPoints} pt），当前待交接 ${activeHandoffs} 项`

  return {
    windowDays,
    totalCompleted,
    totalCompletedPoints,
    activeHandoffs,
    byPartner,
    headline,
  }
}

export interface BlockerImpactItem {
  todoId: number
  assignee: TodoAssignee
  blocker: 'blocked' | 'waiting-external'
  impactScore: number
  effortPoints: number
  incompleteSubtasks: number
  overdueDays: number
  summary: string
}

export function rankBlockerImpacts(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: {
    assignees?: Record<string, TodoAssignee>
    collabMap?: TodoCollabMap
    todayIso?: string
  } = {},
): BlockerImpactItem[] {
  const todayIso = options.todayIso ?? new Date().toISOString().slice(0, 10)
  const todayMs = Date.parse(`${todayIso}T00:00:00Z`)
  const dayMs = 24 * 60 * 60 * 1000
  const items: BlockerImpactItem[] = []

  for (const todo of todos) {
    if (todo.done) continue
    const meta = options.collabMap?.[String(todo.id)]
    const blocker = meta?.blocker
    if (blocker !== 'blocked' && blocker !== 'waiting-external') continue

    const assignee = getEffectiveAssignee(todo, options.assignees, options.collabMap)
    const effortPoints = typeof meta?.effortPoints === 'number' && meta.effortPoints > 0 ? meta.effortPoints : 1
    const incompleteSubtasks = Array.isArray(meta?.subtasks)
      ? meta.subtasks.filter((s) => !s.done).length
      : 0

    let overdueDays = 0
    if (meta?.targetDate && Number.isFinite(todayMs)) {
      const targetMs = Date.parse(`${meta.targetDate}T00:00:00Z`)
      if (Number.isFinite(targetMs) && targetMs < todayMs) {
        overdueDays = Math.floor((todayMs - targetMs) / dayMs)
      }
    }

    const baseScore = blocker === 'blocked' ? 40 : 25
    const handoffBonus = meta?.handoff === 'needs-review' || meta?.handoff === 'waiting-partner' ? 15 : 0
    const impactScore =
      baseScore +
      effortPoints * 5 +
      incompleteSubtasks * 6 +
      Math.min(overdueDays, 14) * 8 +
      handoffBonus

    const parts: string[] = [blocker === 'blocked' ? '内部阻塞' : '等待外部']
    if (overdueDays > 0) parts.push(`已逾期 ${overdueDays} 天`)
    if (incompleteSubtasks > 0) parts.push(`${incompleteSubtasks} 个未完子项`)

    items.push({
      todoId: todo.id,
      assignee,
      blocker,
      impactScore,
      effortPoints,
      incompleteSubtasks,
      overdueDays,
      summary: parts.join('，'),
    })
  }

  return items.sort((a, b) => b.impactScore - a.impactScore || a.todoId - b.todoId)
}

export interface WeeklyCollabHealthDigest {
  windowDays: number
  healthScore: number
  status: 'healthy' | 'attention' | 'at-risk'
  openCount: number
  doneCount: number
  blockedCount: number
  staleCount: number
  recentCheckinCount: number
  highlights: string[]
  actionItems: string[]
}

export function buildWeeklyCollabHealthDigest(
  todos: ReadonlyArray<{ id: number; author: string; content: string; done: boolean }>,
  options: {
    assignees?: Record<string, TodoAssignee>
    collabMap?: TodoCollabMap
    nowMs?: number
    windowDays?: number
    staleDays?: number
  } = {},
): WeeklyCollabHealthDigest {
  const nowMs = options.nowMs ?? Date.now()
  const windowDays = Math.max(1, Math.floor(options.windowDays ?? 7))
  const cutoffMs = nowMs - windowDays * 24 * 60 * 60 * 1000

  let openCount = 0
  let doneCount = 0
  let blockedCount = 0
  let recentCheckinCount = 0

  for (const todo of todos) {
    if (todo.done) {
      doneCount += 1
    } else {
      openCount += 1
      const meta = options.collabMap?.[String(todo.id)]
      if (meta?.blocker === 'blocked' || meta?.blocker === 'waiting-external') {
        blockedCount += 1
      }
    }

    const checkins = options.collabMap?.[String(todo.id)]?.checkins
    if (Array.isArray(checkins)) {
      for (const c of checkins) {
        if (c.createdAt >= cutoffMs) recentCheckinCount += 1
      }
    }
  }

  const staleNudges = detectStaleTodoNudges(todos, {
    assignees: options.assignees,
    collabMap: options.collabMap,
    nowMs,
    staleDays: options.staleDays ?? 5,
  })
  const staleCount = staleNudges.length

  let score = 100
  score -= blockedCount * 15
  score -= staleCount * 10
  if (openCount > 0 && recentCheckinCount === 0) score -= 15
  const healthScore = Math.max(0, Math.min(100, score))

  const status: WeeklyCollabHealthDigest['status'] =
    healthScore >= 80 ? 'healthy' : healthScore >= 55 ? 'attention' : 'at-risk'

  const highlights: string[] = [
    `当前待办 ${openCount} 项，已完成 ${doneCount} 项`,
    `近 ${windowDays} 天协作动态 ${recentCheckinCount} 条`,
  ]
  const actionItems: string[] = []
  if (blockedCount > 0) actionItems.push(`优先疏通 ${blockedCount} 项阻塞待办`)
  if (staleCount > 0) actionItems.push(`跟进 ${staleCount} 项长期未更新待办`)
  if (openCount > 0 && recentCheckinCount === 0) actionItems.push('本周暂无协作同步，建议补充一次进度打卡')

  return {
    windowDays,
    healthScore,
    status,
    openCount,
    doneCount,
    blockedCount,
    staleCount,
    recentCheckinCount,
    highlights,
    actionItems,
  }
}



