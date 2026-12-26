import type { CoupleTodo } from './api.ts'
import { parseReminderDueMs } from './todo-date.ts'

export type TodoManagementStatus = 'all' | 'pending' | 'done'
export type TodoManagementOwner = 'all' | 'mine' | 'others'
export type TodoManagementDue = 'all' | 'scheduled' | 'unscheduled' | 'overdue' | 'today'
export type TodoManagementPriority = 'all' | 'normal' | 'medium' | 'high'

/** Apply edits from a child's full map without replacing unrelated stored metadata. */
export function replaceOwnedTodoMetadata<T>(
  current: Record<string, T>,
  next: Record<string, T>,
  todos: readonly Pick<CoupleTodo, 'id' | 'author'>[],
  currentAuthor: string | null,
  previous = current,
): Record<string, T> {
  let result = current
  if (!currentAuthor) return current
  for (const todo of todos) {
    if (todo.author !== currentAuthor) continue
    const key = String(todo.id)
    const before = previous[key]
    const after = next[key]
    if (before === after || current[key] === after) continue
    if (!Object.hasOwn(next, key) || after === undefined) {
      if (!Object.hasOwn(current, key)) continue
      if (result === current) result = { ...current }
      delete result[key]
      continue
    }
    if (before && after && typeof before === 'object' && !Array.isArray(before)
      && typeof after === 'object' && !Array.isArray(after)) {
      const latest = current[key]
      const merged = latest && typeof latest === 'object' && !Array.isArray(latest)
        ? { ...(latest as Record<string, unknown>) }
        : {}
      const beforeRecord = before as Record<string, unknown>
      const afterRecord = after as Record<string, unknown>
      for (const field of new Set([...Object.keys(beforeRecord), ...Object.keys(afterRecord)])) {
        if (beforeRecord[field] === afterRecord[field]) continue
        if (Object.hasOwn(afterRecord, field) && afterRecord[field] !== undefined) merged[field] = afterRecord[field]
        else delete merged[field]
      }
      if (result === current) result = { ...current }
      result[key] = merged as T
      continue
    }
    if (result === current) result = { ...current }
    if (before === undefined && after && typeof after === 'object' && !Array.isArray(after)) {
      const latest = current[key]
      result[key] = {
        ...(latest && typeof latest === 'object' && !Array.isArray(latest) ? latest : {}),
        ...(after as Record<string, unknown>),
      } as T
    } else result[key] = after
  }
  return result
}

export interface TodoManagementQueueOptions {
  query?: string
  status?: TodoManagementStatus
  owner?: TodoManagementOwner
  priority?: TodoManagementPriority
  due?: TodoManagementDue
  currentAuthor?: string | null
  nowMs?: number
  reminders?: Record<string, { dueAt?: string; priority?: 'normal' | 'medium' | 'high' } | undefined>
  tags?: Record<string, readonly string[] | undefined>
  assignees?: Record<string, 'tangwz' | 'lixq' | 'shared' | undefined>
  comments?: Record<string, readonly { text: string }[] | undefined>
}

function todoDueState(todo: CoupleTodo, options: TodoManagementQueueOptions): 'overdue' | 'today' | 'scheduled' | null {
  const dueAt = options.reminders?.[String(todo.id)]?.dueAt
  if (!dueAt) return null
  const dueMs = parseReminderDueMs(dueAt)
  if (dueMs === null) return null
  if (todo.done) return 'scheduled'
  const nowMs = options.nowMs ?? Date.now()
  if (!Number.isFinite(nowMs)) return null
  if (dueMs < nowMs) return 'overdue'
  const dueDate = new Date(dueMs)
  const now = new Date(nowMs)
  return dueDate.getFullYear() === now.getFullYear()
    && dueDate.getMonth() === now.getMonth()
    && dueDate.getDate() === now.getDate()
    ? 'today'
    : 'scheduled'
}

/** A local management projection only. Server `author` is the sole edit-ownership source. */
export function filterTodoManagementQueue(
  todos: readonly CoupleTodo[],
  options: TodoManagementQueueOptions = {},
): CoupleTodo[] {
  const query = (options.query ?? '').trim().toLocaleLowerCase()
  const status = options.status ?? 'all'
  const owner = options.owner ?? 'all'
  const priority = options.priority ?? 'all'
  const due = options.due ?? 'all'
  const currentAuthor = options.currentAuthor ?? null
  const reminders = options.reminders ?? {}
  const tags = options.tags ?? {}
  const assignees = options.assignees ?? {}
  const comments = options.comments ?? {}

  return todos.filter((todo) => {
    if (status === 'pending' && todo.done) return false
    if (status === 'done' && !todo.done) return false

    // Assignment is a local display hint, never proof of authorship or edit permission.
    const mine = currentAuthor !== null && todo.author === currentAuthor
    if (owner === 'mine' && !mine) return false
    if (owner === 'others' && (currentAuthor === null || mine)) return false

    const storedPriority = reminders[String(todo.id)]?.priority ?? 'normal'
    if (priority !== 'all' && storedPriority !== priority) return false

    const dueState = todoDueState(todo, options)
    if (due === 'scheduled' && dueState === null) return false
    if (due === 'unscheduled' && dueState !== null) return false
    if ((due === 'overdue' || due === 'today') && dueState !== due) return false

    if (query) {
      const assignee = assignees[String(todo.id)] ?? todo.author
      const assigneeName = assignee === 'shared' ? '共同 shared' : assignee === 'lixq' ? 'lixq' : 'tangwz'
      const tagText = (tags[String(todo.id)] ?? []).join(' ')
      const commentText = (comments[String(todo.id)] ?? []).map((comment) => comment.text).join(' ')
      const searchable = `${todo.content} ${tagText} ${assigneeName} ${commentText}`.toLocaleLowerCase()
      if (!searchable.includes(query)) return false
    }
    return true
  })
}
