export type TodoAssignee = 'tangwz' | 'lixq' | 'shared'
export type CollabHandoffState = 'none' | 'needs-review' | 'waiting-partner' | 'co-working'

export interface TodoSubtask {
  id: string
  title: string
  assignee: TodoAssignee
  done: boolean
}

export interface TodoCollabMeta {
  assignee?: TodoAssignee
  handoff?: CollabHandoffState
  note?: string
  subtasks?: TodoSubtask[]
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

export function isTodoAssignee(val: unknown): val is TodoAssignee {
  return val === 'tangwz' || val === 'lixq' || val === 'shared'
}

export function isCollabHandoffState(val: unknown): val is CollabHandoffState {
  return val === 'none' || val === 'needs-review' || val === 'waiting-partner' || val === 'co-working'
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

  const newId = targetId || `sub-${nowMs}-${ currentList.length + 1 }`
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
