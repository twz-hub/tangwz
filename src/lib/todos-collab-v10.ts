import type {
  TodoAssignee,
  TodoCollabMap,
  TodoCollabMeta,
} from './todosCollab.ts'
import { isTodoAssignee } from './todosCollab.ts'
import type { CollabTodoInput } from './todos-collab-v6.ts'

// ---------------------------------------------------------------------------
// 1. Collaborative Activity Digest
// ---------------------------------------------------------------------------

export type CollabActivityKind = 'checkin' | 'handoff' | 'completed'

export interface CollabActivityHighlight {
  todoId: number
  content: string
  actor: 'tangwz' | 'lixq'
  kind: CollabActivityKind
  detail: string
  timestamp: number
}

export interface CollabActivityDigest {
  totalEvents: number
  eventsByActor: Record<'tangwz' | 'lixq', number>
  highlights: CollabActivityHighlight[]
  summaryText: string
}

export function buildCollabActivityDigest(
  todos: ReadonlyArray<CollabTodoInput>,
  options: {
    collabMap?: TodoCollabMap
    sinceTs?: number
    untilTs?: number
    limit?: number
  } = {},
): CollabActivityDigest {
  const sinceTs = options.sinceTs ?? 0
  const untilTs = options.untilTs ?? Number.MAX_SAFE_INTEGER
  const limit = Math.max(1, options.limit ?? 10)

  const events: CollabActivityHighlight[] = []
  const eventsByActor: Record<'tangwz' | 'lixq', number> = {
    tangwz: 0,
    lixq: 0,
  }

  for (const todo of todos) {
    const meta = options.collabMap?.[String(todo.id)]
    const fallbackActor: 'tangwz' | 'lixq' =
      meta?.assignee === 'lixq' || todo.author === 'lixq' ? 'lixq' : 'tangwz'

    for (const checkin of meta?.checkins ?? []) {
      if (checkin.createdAt < sinceTs || checkin.createdAt > untilTs) continue
      const actor: 'tangwz' | 'lixq' = checkin.author === 'lixq' ? 'lixq' : 'tangwz'
      events.push({
        todoId: todo.id,
        content: todo.content,
        actor,
        kind: 'checkin',
        detail: checkin.message,
        timestamp: checkin.createdAt,
      })
      eventsByActor[actor] += 1
    }

    const updatedAt = meta?.updatedAt ?? 0
    if (updatedAt >= sinceTs && updatedAt <= untilTs) {
      if (meta?.handoff && meta.handoff !== 'none') {
        events.push({
          todoId: todo.id,
          content: todo.content,
          actor: fallbackActor,
          kind: 'handoff',
          detail: meta.handoff,
          timestamp: updatedAt,
        })
        eventsByActor[fallbackActor] += 1
      }
      if (todo.done) {
        events.push({
          todoId: todo.id,
          content: todo.content,
          actor: fallbackActor,
          kind: 'completed',
          detail: '已完成',
          timestamp: updatedAt,
        })
        eventsByActor[fallbackActor] += 1
      }
    }
  }

  events.sort((a, b) => b.timestamp - a.timestamp || a.todoId - b.todoId)
  const highlights = events.slice(0, limit)
  const totalEvents = events.length

  const summaryText =
    totalEvents === 0
      ? '暂无新的协作动态'
      : `共 ${totalEvents} 条协作动态：Tangwz ${eventsByActor.tangwz} 条，Lixq ${eventsByActor.lixq} 条`

  return {
    totalEvents,
    eventsByActor,
    highlights,
    summaryText,
  }
}

// ---------------------------------------------------------------------------
// 2. Conflict-Free Batch Assignment & Handoff
// ---------------------------------------------------------------------------

export interface BatchAssignHandoffUpdate {
  todoId: number | string
  assignee?: TodoAssignee
  handoff?: TodoCollabMeta['handoff']
  updatedAt?: number
}

export interface BatchAssignHandoffResult {
  nextMap: TodoCollabMap
  appliedIds: string[]
  skippedIds: string[]
}

export function batchAssignAndHandoff(
  collabMap: TodoCollabMap,
  updates: ReadonlyArray<BatchAssignHandoffUpdate>,
  options: {
    nowTs?: number
  } = {},
): BatchAssignHandoffResult {
  const defaultTs = options.nowTs ?? Date.now()
  const nextMap: TodoCollabMap = {}
  for (const [id, meta] of Object.entries(collabMap)) {
    nextMap[id] = {
      ...meta,
      ...(meta.checkins ? { checkins: [...meta.checkins] } : {}),
    }
  }

  const appliedIds: string[] = []
  const skippedIds: string[] = []

  for (const update of updates) {
    const key = String(update.todoId)
    const existing = nextMap[key]
    const existingTs = existing?.updatedAt ?? 0
    const incomingTs = update.updatedAt ?? defaultTs

    if (existing && incomingTs < existingTs) {
      skippedIds.push(key)
      continue
    }

    const nextMeta: TodoCollabMeta = {
      ...(existing ?? {}),
      updatedAt: incomingTs,
    }
    if (update.assignee && isTodoAssignee(update.assignee)) {
      nextMeta.assignee = update.assignee
    }
    if (update.handoff) {
      nextMeta.handoff = update.handoff
    }

    nextMap[key] = nextMeta
    appliedIds.push(key)
  }

  return {
    nextMap,
    appliedIds,
    skippedIds,
  }
}

// ---------------------------------------------------------------------------
// 3. Shared Checklist Templates
// ---------------------------------------------------------------------------

export type ChecklistTemplateId = 'weekend-date' | 'trip-prep' | 'home-reset'

export interface ChecklistTemplateItem {
  content: string
  assignee: TodoAssignee
  effortPoints: number
}

export interface ChecklistTemplate {
  id: ChecklistTemplateId
  label: string
  description: string
  items: readonly ChecklistTemplateItem[]
}

const SHARED_TEMPLATES: readonly ChecklistTemplate[] = [
  {
    id: 'weekend-date',
    label: '周末约会清单',
    description: '轻松安排周末见面、餐厅与小惊喜',
    items: [
      { content: '预订周末餐厅', assignee: 'tangwz', effortPoints: 2 },
      { content: '挑选想看的电影或展览', assignee: 'lixq', effortPoints: 2 },
      { content: '准备合照或拍立得相纸', assignee: 'shared', effortPoints: 1 },
    ],
  },
  {
    id: 'trip-prep',
    label: '双人出行准备',
    description: '出发前证件、车票与行李核对',
    items: [
      { content: '核对身份证件与车票/机票', assignee: 'shared', effortPoints: 2 },
      { content: '整理充电器与移动电源', assignee: 'tangwz', effortPoints: 1 },
      { content: '打包常用药品与防晒用品', assignee: 'lixq', effortPoints: 2 },
    ],
  },
  {
    id: 'home-reset',
    label: '小屋大扫除',
    description: '分工整理桌面、洗衣与补货',
    items: [
      { content: '清理桌面与电子设备线材', assignee: 'tangwz', effortPoints: 3 },
      { content: '更换床单被罩并清洗', assignee: 'lixq', effortPoints: 3 },
      { content: '补充日用品与零食清单', assignee: 'shared', effortPoints: 2 },
    ],
  },
]

export function getSharedChecklistTemplates(): ChecklistTemplate[] {
  return SHARED_TEMPLATES.map((tpl) => ({
    ...tpl,
    items: tpl.items.map((item) => ({ ...item })),
  }))
}

export interface InstantiatedChecklistTodo {
  content: string
  author: 'tangwz' | 'lixq'
  assignee: TodoAssignee
  effortPoints: number
}

export function instantiateChecklistTemplate(
  templateId: ChecklistTemplateId,
  options: {
    existingContents?: ReadonlyArray<string>
    defaultAuthor?: 'tangwz' | 'lixq'
  } = {},
): InstantiatedChecklistTodo[] {
  const template = SHARED_TEMPLATES.find((t) => t.id === templateId)
  if (!template) return []

  const existingSet = new Set(
    (options.existingContents ?? []).map((c) => c.trim().toLowerCase()),
  )
  const defaultAuthor = options.defaultAuthor ?? 'tangwz'

  const created: InstantiatedChecklistTodo[] = []
  for (const item of template.items) {
    if (existingSet.has(item.content.trim().toLowerCase())) {
      continue
    }
    const author: 'tangwz' | 'lixq' =
      item.assignee === 'lixq'
        ? 'lixq'
        : item.assignee === 'tangwz'
          ? 'tangwz'
          : defaultAuthor
    created.push({
      content: item.content,
      author,
      assignee: item.assignee,
      effortPoints: item.effortPoints,
    })
  }
  return created
}
