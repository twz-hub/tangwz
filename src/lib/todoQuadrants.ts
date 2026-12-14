export type TodoQuadrantKey = 'q1' | 'q2' | 'q3' | 'q4'

export type TodoPriority = 'normal' | 'medium' | 'high'

export interface TodoQuadrantReminder {
  dueAt?: string
  priority?: TodoPriority
}

export interface TodoQuadrantMeta {
  key: TodoQuadrantKey
  label: string
  hint: string
}

export const QUADRANT_META: readonly TodoQuadrantMeta[] = [
  { key: 'q1', label: '重要且紧急', hint: '优先处理' },
  { key: 'q2', label: '重要不紧急', hint: '计划推进' },
  { key: 'q3', label: '紧急不重要', hint: '快速处理' },
  { key: 'q4', label: '不重要不紧急', hint: '有空再做' },
] as const

export function isTodoQuadrantKey(value: unknown): value is TodoQuadrantKey {
  return value === 'q1' || value === 'q2' || value === 'q3' || value === 'q4'
}

export interface ClassifyTodoOptions {
  quadrantMap?: Record<string, TodoQuadrantKey>
  reminders?: Record<string, TodoQuadrantReminder>
  nowMs?: number
}

const URGENT_WINDOW_MS = 48 * 60 * 60 * 1000

export function classifyTodoQuadrant(
  todo: { id: number | string; content: string },
  options: ClassifyTodoOptions = {},
): TodoQuadrantKey {
  const key = String(todo.id)
  const explicit = options.quadrantMap?.[key]
  if (isTodoQuadrantKey(explicit)) {
    return explicit
  }

  const reminder = options.reminders?.[key]
  const priority = reminder?.priority ?? 'normal'
  const text = todo.content

  let isUrgent = priority === 'high' || /(?<!不)紧急/.test(text)
  let isImportant = priority === 'medium' || priority === 'high' || /(?<!不)重要/.test(text)

  if (!isUrgent && reminder?.dueAt) {
    const dueMs = new Date(reminder.dueAt).getTime()
    const nowMs = options.nowMs ?? Date.now()
    if (!Number.isNaN(dueMs) && dueMs - nowMs <= URGENT_WINDOW_MS) {
      isUrgent = true
    }
  }

  if (isImportant && isUrgent) return 'q1'
  if (isImportant && !isUrgent) return 'q2'
  if (!isImportant && isUrgent) return 'q3'
  return 'q4'
}

export function groupTodosByQuadrant<T extends { id: number | string; content: string }>(
  todos: readonly T[],
  options: ClassifyTodoOptions = {},
): Record<TodoQuadrantKey, T[]> {
  const grouped: Record<TodoQuadrantKey, T[]> = {
    q1: [],
    q2: [],
    q3: [],
    q4: [],
  }
  for (const todo of todos) {
    const q = classifyTodoQuadrant(todo, options)
    grouped[q].push(todo)
  }
  return grouped
}
