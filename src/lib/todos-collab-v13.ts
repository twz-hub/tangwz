import type { TodoCollabMap } from './todosCollab.ts'
import type { CollabTodoInput } from './todos-collab-v6.ts'
import {
  buildTodosCollabV12Report,
  type TodosCollabV12Report,
} from './todos-collab-v12.ts'

export type NotificationPriorityV13 = 'high' | 'normal'
export type NotificationKindV13 = 'handoff' | 'checkin-nudge'

export interface HandoffNotificationV13 {
  todoId: number
  kind: NotificationKindV13
  priority: NotificationPriorityV13
  recipient: 'tangwz' | 'lixq'
  message: string
}

export interface CollabStreakSummaryV13 {
  activeDays: number
  longestStreakDays: number
  currentStreakDays: number
  bothActorsActive: boolean
  summaryText: string
}

export interface TodosCollabV13Report {
  v12: TodosCollabV12Report
  notifications: HandoffNotificationV13[]
  streak: CollabStreakSummaryV13
}

function toDateKey(raw: string | undefined): string | null {
  if (!raw) return null
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim())
  return match ? match[1] : null
}

function diffDays(prevKey: string, nextKey: string): number {
  const prevMs = Date.parse(`${prevKey}T00:00:00Z`)
  const nextMs = Date.parse(`${nextKey}T00:00:00Z`)
  if (Number.isNaN(prevMs) || Number.isNaN(nextMs)) return 0
  return Math.round((nextMs - prevMs) / 86_400_000)
}

export function buildHandoffNotificationsV13(
  todos: ReadonlyArray<CollabTodoInput>,
  collabMap: TodoCollabMap = {},
  v12Report?: TodosCollabV12Report,
): HandoffNotificationV13[] {
  const report = v12Report ?? buildTodosCollabV12Report(todos, collabMap)
  const notifications: HandoffNotificationV13[] = []
  const handoffIds = new Set<number>()

  for (const suggestion of report.rebalance.suggestions) {
    handoffIds.add(suggestion.todoId)
    notifications.push({
      todoId: suggestion.todoId,
      kind: 'handoff',
      priority: 'high',
      recipient: suggestion.toActor,
      message: `建议由 ${suggestion.fromActor} 交接「${suggestion.content}」给 ${suggestion.toActor}（${suggestion.reason}）`,
    })
  }

  for (const todo of todos) {
    if (todo.done || handoffIds.has(todo.id)) continue
    const meta = collabMap[todo.id]
    const checkins = meta?.checkins ?? []
    const assignee = meta?.assignee
    if (
      checkins.length === 0 &&
      (assignee === 'tangwz' || assignee === 'lixq')
    ) {
      notifications.push({
        todoId: todo.id,
        kind: 'checkin-nudge',
        priority: 'normal',
        recipient: assignee,
        message: `待办「${todo.content}」尚无打卡记录，请 ${assignee} 跟进更新进度`,
      })
    }
  }

  return notifications
}

export function computeCollabStreakSummaryV13(
  todos: ReadonlyArray<CollabTodoInput>,
  collabMap: TodoCollabMap = {},
): CollabStreakSummaryV13 {
  const dateKeys = new Set<string>()
  const activeActors = new Set<'tangwz' | 'lixq'>()

  for (const todo of todos) {
    if (todo.done) {
      const createdKey = toDateKey((todo as { created_at?: string }).created_at)
      if (createdKey) dateKeys.add(createdKey)
      if (todo.author === 'tangwz' || todo.author === 'lixq') {
        activeActors.add(todo.author)
      }
    }
    const meta = collabMap[todo.id]
    for (const checkin of meta?.checkins ?? []) {
      const c = checkin as unknown as { at?: string; createdAt?: number | string; actor?: string; author?: string }
      const rawDate = c.at ?? (typeof c.createdAt === 'number' ? new Date(c.createdAt).toISOString() : c.createdAt)
      const checkinKey = toDateKey(rawDate)
      if (checkinKey) dateKeys.add(checkinKey)
      const actor = c.actor ?? c.author
      if (actor === 'tangwz' || actor === 'lixq') {
        activeActors.add(actor)
      }
    }
  }

  const sorted = Array.from(dateKeys).sort()
  if (sorted.length === 0) {
    return {
      activeDays: 0,
      longestStreakDays: 0,
      currentStreakDays: 0,
      bothActorsActive: false,
      summaryText: '暂无协作打卡或完成记录',
    }
  }

  let longest = 1
  let current = 1
  for (let i = 1; i < sorted.length; i += 1) {
    if (diffDays(sorted[i - 1], sorted[i]) === 1) {
      current += 1
      if (current > longest) longest = current
    } else {
      current = 1
    }
  }

  const bothActorsActive =
    activeActors.has('tangwz') && activeActors.has('lixq')
  const summaryText = bothActorsActive
    ? `双方已共同参与协作，累计活跃 ${sorted.length} 天，当前连续 ${current} 天`
    : `累计活跃 ${sorted.length} 天，当前连续 ${current} 天，等待另一半加入打卡`

  return {
    activeDays: sorted.length,
    longestStreakDays: longest,
    currentStreakDays: current,
    bothActorsActive,
    summaryText,
  }
}

export function buildTodosCollabV13Report(
  todos: ReadonlyArray<CollabTodoInput>,
  collabMap: TodoCollabMap = {},
): TodosCollabV13Report {
  const v12 = buildTodosCollabV12Report(todos, collabMap)
  const notifications = buildHandoffNotificationsV13(todos, collabMap, v12)
  const streak = computeCollabStreakSummaryV13(todos, collabMap)

  return {
    v12,
    notifications,
    streak,
  }
}
