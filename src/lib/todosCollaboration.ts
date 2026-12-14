export type TodoCollabActor = 'tangwz' | 'lixq' | 'shared'

export interface TodoComment {
  id: string
  todoId: number
  author: TodoCollabActor
  text: string
  createdAt: number
}

export type TodoActivityType = 'assignee' | 'status' | 'comment-add' | 'comment-delete'

export interface TodoActivityEntry {
  id: string
  todoId: number
  todoContent: string
  type: TodoActivityType
  actor: TodoCollabActor
  detail: string
  createdAt: number
}

export const TODO_COMMENTS_STORAGE_KEY = 'tangwz:todo-comments'
export const TODO_ACTIVITY_STORAGE_KEY = 'tangwz:todo-activity-log'
const MAX_ACTIVITY_ENTRIES = 100

export function sanitizeTodoComments(raw: unknown): Record<string, TodoComment[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const result: Record<string, TodoComment[]> = {}
  for (const [key, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue
    const valid = list.filter((item): item is TodoComment => {
      if (!item || typeof item !== 'object') return false
      const c = item as Partial<TodoComment>
      return (
        typeof c.id === 'string' &&
        c.id.length > 0 &&
        typeof c.todoId === 'number' &&
        (c.author === 'tangwz' || c.author === 'lixq' || c.author === 'shared') &&
        typeof c.text === 'string' &&
        c.text.trim().length > 0 &&
        typeof c.createdAt === 'number'
      )
    })
    if (valid.length > 0) {
      result[key] = valid
    }
  }
  return result
}

export function addTodoComment(
  map: Record<string, TodoComment[]>,
  todoId: number,
  author: TodoCollabActor,
  text: string,
  now = Date.now(),
): { next: Record<string, TodoComment[]>; comment: TodoComment | null } {
  const trimmed = text.trim()
  if (!trimmed) return { next: map, comment: null }
  const comment: TodoComment = {
    id: `c-${now}-${Math.random().toString(36).slice(2, 7)}`,
    todoId,
    author,
    text: trimmed,
    createdAt: now,
  }
  const key = String(todoId)
  const existing = map[key] ?? []
  return {
    next: {
      ...map,
      [key]: [...existing, comment],
    },
    comment,
  }
}

export function deleteTodoComment(
  map: Record<string, TodoComment[]>,
  todoId: number,
  commentId: string,
): Record<string, TodoComment[]> {
  const key = String(todoId)
  const existing = map[key]
  if (!existing || existing.length === 0) return map
  const filtered = existing.filter((c) => c.id !== commentId)
  if (filtered.length === existing.length) return map
  const next = { ...map }
  if (filtered.length === 0) {
    delete next[key]
  } else {
    next[key] = filtered
  }
  return next
}

export function sanitizeTodoActivityLog(raw: unknown): TodoActivityEntry[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((item): item is TodoActivityEntry => {
      if (!item || typeof item !== 'object') return false
      const e = item as Partial<TodoActivityEntry>
      return (
        typeof e.id === 'string' &&
        e.id.length > 0 &&
        typeof e.todoId === 'number' &&
        typeof e.todoContent === 'string' &&
        (e.type === 'assignee' || e.type === 'status' || e.type === 'comment-add' || e.type === 'comment-delete') &&
        (e.actor === 'tangwz' || e.actor === 'lixq' || e.actor === 'shared') &&
        typeof e.detail === 'string' &&
        typeof e.createdAt === 'number'
      )
    })
    .slice(0, MAX_ACTIVITY_ENTRIES)
}

export function appendTodoActivity(
  log: TodoActivityEntry[],
  entry: Omit<TodoActivityEntry, 'id' | 'createdAt'>,
  now = Date.now(),
): TodoActivityEntry[] {
  const nextEntry: TodoActivityEntry = {
    ...entry,
    id: `act-${now}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: now,
  }
  return [nextEntry, ...log].slice(0, MAX_ACTIVITY_ENTRIES)
}
