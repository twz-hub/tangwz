<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import { safeStorage } from '@/utils'
import { createCoupleAuthStorage } from '@/lib/couple-auth-storage'
import {
  filterTodoManagementQueue,
  replaceOwnedTodoMetadata,
  type TodoManagementDue,
  type TodoManagementOwner,
  type TodoManagementPriority,
  type TodoManagementStatus,
} from '@/lib/todo-management-queue'

import PageFooter from '@/components/PageFooter.vue'
import EmptyState from '@/components/EmptyState.vue'
import PageNav from '@/components/PageNav.vue'

const TodosGanttChart = defineAsyncComponent(() => import('@/components/todos/asyncPanels').then((m) => m.TodosGanttChart))
const TodosReminderCenter = defineAsyncComponent(() => import('@/components/todos/asyncPanels').then((m) => m.TodosReminderCenter))
const TodosCalendarView = defineAsyncComponent(() => import('@/components/todos/asyncPanels').then((m) => m.TodosCalendarView))
const TodosStatsPanel = defineAsyncComponent(() => import('@/components/todos/asyncPanels').then((m) => m.TodosStatsPanel))
const TodosCollabPanel = defineAsyncComponent(() => import('@/components/todos/asyncPanels').then((m) => m.TodosCollabPanel))
import { type TodoCollabMap } from '@/lib/todosCollab'
import {
  TODO_ACTIVITY_STORAGE_KEY,
  TODO_COMMENTS_STORAGE_KEY,
  addTodoComment,
  appendTodoActivity,
  deleteTodoComment,
  sanitizeTodoActivityLog,
  sanitizeTodoComments,
  type TodoActivityEntry,
  type TodoCollabActor,
  type TodoComment,
} from '@/lib/todosCollaboration'
import {
  QUADRANT_META,
  classifyTodoQuadrant,
  groupTodosByQuadrant,
  isTodoQuadrantKey,
  type TodoQuadrantKey,
} from '@/lib/todoQuadrants'
import {
  buildWeeklyReport,
  formatWeeklyReportMarkdown,
} from '@/lib/todosWeeklyReport'
import {
  coupleCheckAuth,
  coupleCreateTodo,
  coupleDeleteTodo,
  coupleToggleTodo,
  fetchCoupleTodos,
  type CoupleAuthor,
  type CoupleTodo,
} from '@/lib/api'

const authStorage = createCoupleAuthStorage(safeStorage)
const ORDER_KEY = 'tangwz:todos-order'
const REMINDERS_KEY = 'tangwz:todo-reminders'
const QUIET_HOURS_STORAGE_KEY = 'tangwz:todo-quiet-hours'
const QUADRANTS_KEY = 'tangwz:todo-quadrants'
const VIEW_MODE_KEY = 'tangwz:todos-view-mode'
const HABITS_KEY = 'tangwz:habit-checkins'
const RECURRENCE_KEY = 'tangwz:todo-recurrence'

const todoStorageRefreshers = new Map<string, () => void>()

function useTodoStorage<T>(key: string, load: (raw: string | null) => T, failureMessage: string) {
  const state = ref(load(safeStorage.get(key))) as Ref<T>
  let failedBase: string | null | undefined
  let hasUnsavedChanges = false
  function read(raw = safeStorage.get(key)): T {
    if (raw === failedBase) return state.value
    failedBase = undefined
    hasUnsavedChanges = false
    return load(raw)
  }
  function update(edit: (current: T) => T): boolean {
    const raw = safeStorage.get(key)
    const current = read(raw)
    const next = edit(current)
    state.value = next
    if (next === current) return !hasUnsavedChanges
    if (safeStorage.set(key, JSON.stringify(next))) {
      failedBase = undefined
      hasUnsavedChanges = false
      return true
    } else {
      failedBase = raw
      hasUnsavedChanges = true
      actionError.value = failureMessage
      return false
    }
  }
  todoStorageRefreshers.set(key, () => {
    failedBase = undefined
    hasUnsavedChanges = false
    state.value = load(safeStorage.get(key))
  })
  return { state, read, update }
}

function refreshTodoStorage(event: StorageEvent): void {
  if (event.storageArea !== window.localStorage) return
  if (event.key === null) {
    for (const refresh of todoStorageRefreshers.values()) refresh()
  } else {
    todoStorageRefreshers.get(event.key)?.()
  }
}

function patchTodoEntry<T>(map: Record<number, T>, id: number, value: T | undefined): Record<number, T> {
  if (map[id] === value) return map
  const next = { ...map }
  if (value === undefined) delete next[id]
  else next[id] = value
  return next
}

type TodoRecurrenceRule = 'none' | 'daily' | 'weekly' | 'monthly'

const RECURRENCE_LABELS: Record<TodoRecurrenceRule, string> = {
  none: '不重复',
  daily: '每天',
  weekly: '每周',
  monthly: '每月',
}

function isTodoRecurrenceRule(value: unknown): value is TodoRecurrenceRule {
  return value === 'none' || value === 'daily' || value === 'weekly' || value === 'monthly'
}

function loadTodoRecurrences(raw: string | null): Record<number, TodoRecurrenceRule> {
  try {
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const result: Record<number, TodoRecurrenceRule> = {}
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      const id = Number(k)
      if (Number.isFinite(id) && isTodoRecurrenceRule(v) && v !== 'none') {
        result[id] = v
      }
    }
    return result
  } catch {
    return {}
  }
}

function computeNextDueDate(
  baseDateStr: string | null | undefined,
  rule: TodoRecurrenceRule,
  now = new Date(),
): string {
  let base = new Date(now.getTime())
  base.setHours(0, 0, 0, 0)
  let time = ''
  if (baseDateStr) {
    const dayKey = /^\d{4}-\d{2}-\d{2}(?=$|[T\s])/.exec(baseDateStr)?.[0]
    const dateOnly = dayKey === baseDateStr
    const due = new Date(dateOnly ? `${baseDateStr}T00:00` : baseDateStr)
    const parsedDay = dayKey ? new Date(`${dayKey}T00:00Z`) : null
    const validDay = !dayKey || (
      parsedDay?.getUTCFullYear() === Number(dayKey.slice(0, 4))
      && parsedDay.getUTCMonth() === Number(dayKey.slice(5, 7)) - 1
      && parsedDay.getUTCDate() === Number(dayKey.slice(8))
    )
    if (validDay && Number.isFinite(due.getTime())) {
      base = due
      if (!dateOnly) time = `T${String(due.getHours()).padStart(2, '0')}:${String(due.getMinutes()).padStart(2, '0')}`
    }
  }
  if (rule === 'daily') {
    base.setDate(base.getDate() + 1)
  } else if (rule === 'weekly') {
    base.setDate(base.getDate() + 7)
  } else if (rule === 'monthly') {
    const monthEnd = new Date(base.getTime())
    monthEnd.setMonth(base.getMonth() + 2, 0)
    base.setMonth(base.getMonth() + 1, Math.min(base.getDate(), monthEnd.getDate()))
  }
  return formatLocalDateKey(base) + time
}

interface HabitItem {
  id: string
  name: string
  dates: string[]
}

const DEFAULT_HABITS: string[] = ['早睡', '喝水', '运动', '阅读']

function formatLocalDateKey(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, '0')
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function loadHabits(raw: string | null): HabitItem[] {
  try {
    if (raw === null) {
      return DEFAULT_HABITS.map((name, idx) => ({
        id: `starter-${idx + 1}`,
        name,
        dates: [],
      }))
    }
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item): item is HabitItem =>
        Boolean(item)
        && typeof item === 'object'
        && typeof item.id === 'string'
        && typeof item.name === 'string'
        && Array.isArray(item.dates),
      )
      .map((item) => ({
        id: item.id,
        name: item.name.trim().slice(0, 20),
        dates: Array.from(new Set(item.dates.filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))).sort(),
      }))
      .filter((item) => item.name.length > 0)
  } catch {
    return DEFAULT_HABITS.map((name, idx) => ({
      id: `starter-${idx + 1}`,
      name,
      dates: [],
    }))
  }
}

const habitStorage = useTodoStorage(HABITS_KEY, loadHabits, '习惯记录未能保存，仅在当前页面生效')
const habits = habitStorage.state
const newHabitName = ref('')
const recurrenceStorage = useTodoStorage(RECURRENCE_KEY, loadTodoRecurrences, '重复周期未能保存，仅在当前页面生效')
const todoRecurrences = recurrenceStorage.state
const newTodoRecurrence = ref<TodoRecurrenceRule>('none')
const recurrenceNotice = ref('')

function getTodoRecurrence(id: number): TodoRecurrenceRule {
  return todoRecurrences.value[id] ?? 'none'
}

function setTodoRecurrence(id: number, rule: TodoRecurrenceRule): void {
  const todo = todos.value.find((item) => item.id === id)
  if (!loggedIn.value || !todo || !isMine(todo)) return
  recurrenceStorage.update(current => patchTodoEntry(current, id, rule === 'none' ? undefined : rule))
}

const todayDateKey = computed(() => formatLocalDateKey(new Date(nowMs.value)))

const habitLast7Days = computed(() => {
  const base = new Date(nowMs.value)
  const days: Array<{ key: string; label: string; isToday: boolean }> = []
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() - offset)
    const key = formatLocalDateKey(d)
    days.push({
      key,
      label: `${d.getMonth() + 1}/${d.getDate()}`,
      isToday: offset === 0,
    })
  }
  return days
})

const habitDoneToday = computed(() =>
  habits.value.filter((h) => h.dates.includes(todayDateKey.value)).length,
)

function isHabitCheckedToday(habit: HabitItem): boolean {
  return habit.dates.includes(todayDateKey.value)
}

function getHabitStreak(habit: HabitItem): number {
  if (!habit.dates.length) return 0
  const dateSet = new Set(habit.dates)
  const base = new Date(nowMs.value)
  let cursor = new Date(base.getFullYear(), base.getMonth(), base.getDate())
  if (!dateSet.has(formatLocalDateKey(cursor))) {
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - 1)
    if (!dateSet.has(formatLocalDateKey(cursor))) return 0
  }
  let streak = 0
  while (dateSet.has(formatLocalDateKey(cursor))) {
    streak++
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - 1)
  }
  return streak
}

function toggleHabitToday(id: string): void {
  const today = todayDateKey.value
  const shouldCheck = !habits.value.find(habit => habit.id === id)?.dates.includes(today)
  habitStorage.update(current => current.map((habit) => {
    if (habit.id !== id) return habit
    if (habit.dates.includes(today) === shouldCheck) return habit
    const dates = shouldCheck
      ? [...habit.dates, today].sort()
      : habit.dates.filter((d) => d !== today)
    return { ...habit, dates }
  }))
}

function addHabit(): void {
  const name = newHabitName.value.trim().slice(0, 20)
  if (!name) return
  habitStorage.update(current => [
    ...current,
    {
      id: `habit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      dates: [],
    },
  ])
  newHabitName.value = ''
}

function onHabitEnter(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return
  addHabit()
}

function removeHabit(id: string): void {
  habitStorage.update(current => current.filter((h) => h.id !== id))
}

import {
  type QuietHoursConfig,
  type TodoPriority,
  type TodoReminderConfig as TodoReminder,
} from '@/lib/todoReminders'
import { parseReminderDueMs } from '@/lib/todo-date'

function loadReminders(raw: string | null): Record<string, TodoReminder> {
  try {
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function loadOrder(): number[] {
  try {
    const raw = safeStorage.get(ORDER_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((n): n is number => typeof n === 'number') : []
  } catch {
    return []
  }
}

const customOrder = ref<number[]>(loadOrder())
const draggingId = ref<number | null>(null)
const dragOverId = ref<number | null>(null)

const token = ref('')
const author = ref<CoupleAuthor | null>(null)
const tokenInput = ref('')
const authError = ref('')
const loggedIn = ref(false)
const authenticating = ref(false)
let sessionId = 0

const todos = ref<CoupleTodo[]>([])
const content = ref('')
const composerError = ref('')
const adding = ref(false)
/** 正在翻转的待办 id：防连点翻转两次 */
const toggling = ref<Set<number>>(new Set())
const actionError = ref('')
const weeklyCopyError = ref('')
const actionFeedback = computed(() => [actionError.value, weeklyCopyError.value].filter(Boolean).join('；'))
const filterAuthor = ref<'all' | 'tangwz' | 'lixq' | 'shared'>('all')
const onlyOverdue = ref(false)
const managementQuery = ref('')
const managementStatus = ref<TodoManagementStatus>('all')
const managementOwner = ref<TodoManagementOwner>('all')
const managementPriority = ref<TodoManagementPriority>('all')
const managementDue = ref<TodoManagementDue>('all')
const ASSIGNEES_KEY = 'tangwz:todo-assignees'
type TodoAssignee = 'tangwz' | 'lixq' | 'shared'

function loadTodoAssignees(raw: string | null): Record<string, TodoAssignee> {
  try {
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: Record<string, TodoAssignee> = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (v === 'tangwz' || v === 'lixq' || v === 'shared') out[k] = v
    }
    return out
  } catch {
    return {}
  }
}

const assigneeStorage = useTodoStorage(ASSIGNEES_KEY, loadTodoAssignees, '负责人未能保存，仅在当前页面生效')
const todoAssignees = assigneeStorage.state
const COLLAB_KEY = 'tangwz:todo-collab-v2'
function loadTodoCollabMap(raw: string | null): TodoCollabMap {
  try {
    const p = JSON.parse(raw ?? '{}')
    return p && typeof p === 'object' && !Array.isArray(p) ? (p as TodoCollabMap) : {}
  } catch { return {} }
}
const collabStorage = useTodoStorage(COLLAB_KEY, loadTodoCollabMap, '协作信息未能保存，仅在当前页面生效')
const collabMap = collabStorage.state
function getTodoAssignee(todo: Pick<CoupleTodo, 'id' | 'author'>): TodoAssignee {
  return collabMap.value[String(todo.id)]?.assignee ?? todoAssignees.value[String(todo.id)] ?? todo.author
}

function updateAssignees(next: Record<string, TodoAssignee>): void {
  if (!loggedIn.value) return
  assigneeStorage.update(current => replaceOwnedTodoMetadata(current, next, todos.value, author.value, todoAssignees.value))
}

function updateCollabMap(next: TodoCollabMap): void {
  if (!loggedIn.value) return
  collabStorage.update(current => replaceOwnedTodoMetadata(current, next, todos.value, author.value, collabMap.value))
}

function assigneeLabel(assignee: TodoAssignee): string {
  if (assignee === 'shared') return '共同'
  return assignee === 'tangwz' ? 'Tangwz' : 'Lixq'
}

function cycleAssignee(todo: CoupleTodo): void {
  if (!loggedIn.value || !isMine(todo)) return
  const order: TodoAssignee[] = ['tangwz', 'lixq', 'shared']
  const key = String(todo.id)
  const current = collabStorage.read()[key]?.assignee ?? assigneeStorage.read()[todo.id] ?? todo.author
  const next = order[(order.indexOf(current) + 1) % order.length]!
  assigneeStorage.update(stored => patchTodoEntry(stored, todo.id, next))
  collabStorage.update(stored => {
    const meta = stored[key]
    if (!meta?.assignee || meta.assignee === next) return stored
    return { ...stored, [key]: { ...meta, assignee: next, updatedAt: Date.now() } }
  })
  recordTodoActivity(todo.id, todo.content, 'assignee', `负责人切换为 ${assigneeLabel(next)}`)
}

const commentStorage = useTodoStorage(TODO_COMMENTS_STORAGE_KEY, raw => {
  try {
    return raw ? sanitizeTodoComments(JSON.parse(raw)) : {}
  } catch {
    return {}
  }
}, '评论未能保存，仅在当前页面生效')
const todoComments = commentStorage.state

const activityStorage = useTodoStorage(TODO_ACTIVITY_STORAGE_KEY, raw => {
  try {
    return raw ? sanitizeTodoActivityLog(JSON.parse(raw)) : []
  } catch {
    return []
  }
}, '活动记录未能保存，仅在当前页面生效')
const todoActivityLog = activityStorage.state

const expandedCommentTodoId = ref<number | null>(null)
const commentDrafts = ref<Record<number, string>>({})
const commentAuthors = ref<Record<number, TodoCollabActor>>({})
const showActivityLogPanel = ref(false)

function getTodoComments(todoId: number): TodoComment[] {
  return todoComments.value[String(todoId)] ?? []
}

function recordTodoActivity(
  todoId: number,
  todoContent: string,
  type: TodoActivityEntry['type'],
  detail: string,
  actor?: TodoCollabActor,
): void {
  const activeActor: TodoCollabActor = actor ?? (author.value === 'lixq' ? 'lixq' : 'tangwz')
  activityStorage.update(current => appendTodoActivity(current, {
    todoId,
    todoContent,
    type,
    actor: activeActor,
    detail,
  }))
}

function toggleCommentDrawer(todoId: number): void {
  expandedCommentTodoId.value = expandedCommentTodoId.value === todoId ? null : todoId
}

function submitTodoComment(todo: CoupleTodo): void {
  if (!loggedIn.value || !isMine(todo)) return
  const text = (commentDrafts.value[todo.id] ?? '').trim()
  if (!text) return
  const actor: TodoCollabActor = commentAuthors.value[todo.id] ?? (author.value === 'lixq' ? 'lixq' : 'tangwz')
  commentStorage.update(current => addTodoComment(current, todo.id, actor, text).next)
  commentDrafts.value = { ...commentDrafts.value, [todo.id]: '' }
  recordTodoActivity(todo.id, todo.content, 'comment-add', `新增评论：${text}`, actor)
}

function removeTodoComment(todo: CoupleTodo, commentId: string): void {
  if (!loggedIn.value || !isMine(todo)) return
  let removed = false
  commentStorage.update(current => {
    const next = deleteTodoComment(current, todo.id, commentId)
    removed = next !== current
    return next
  })
  if (removed) recordTodoActivity(todo.id, todo.content, 'comment-delete', '删除了一条评论')
}

function clearTodoActivityLog(): void {
  if (!loggedIn.value) return
  activityStorage.update(() => [])
}

function formatCollabTime(ts: number): string {
  const d = new Date(ts)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${m}-${day} ${hh}:${mm}`
}
const savedViewMode = safeStorage.get(VIEW_MODE_KEY)
type TodosViewMode = 'list' | 'quadrant' | 'gantt' | 'reminders' | 'calendar' | 'stats' | 'collab'
const viewMode = ref<TodosViewMode>(
  savedViewMode === 'quadrant' || savedViewMode === 'gantt' || savedViewMode === 'reminders' || savedViewMode === 'calendar' || savedViewMode === 'stats' || savedViewMode === 'collab' ? savedViewMode : 'list',
)
function setViewMode(mode: TodosViewMode): void {
  viewMode.value = mode
  safeStorage.set(VIEW_MODE_KEY, mode)
}

const showWeeklyReport = ref(false)
const weeklyOffset = ref(0)
const weeklyCopied = ref(false)
let weeklyCopyTimer: ReturnType<typeof setTimeout> | null = null

const batchMode = ref(false)
const selectedTodoIds = ref<number[]>([])
const batchBusy = ref(false)
const visibleMinePendingIds = computed(() => visiblePending.value.filter((todo) => isMine(todo)).map((todo) => todo.id))
const selectedVisibleMineCount = computed(() => visibleMinePendingIds.value.filter((id) => selectedTodoIds.value.includes(id)).length)
const selectionSummary = computed(() => `${selectedTodoIds.value.length} 项已选；当前筛选可批量管理 ${visibleMinePendingIds.value.length} 项，已选中其中 ${selectedVisibleMineCount.value} 项`)
const canRunSelectedBatch = computed(() => loggedIn.value && !batchBusy.value && selectedTodoIds.value.some((id) => {
  const todo = todos.value.find((item) => item.id === id)
  return Boolean(todo && isMine(todo) && !todo.done && !toggling.value.has(id) && !removing.value.has(id))
}))
const selectableVisibleCount = computed(() => filteredTodos.value.filter((todo) => isMine(todo) && !todo.done).length)
const showRulePanel = ref(false)
const quickRecurrenceRule = ref<TodoRecurrenceRule>('weekly')
const quickAdvanceMinutes = ref<number>(15)
const defaultAdvanceMinutes = ref<number>(0)
const defaultRecurrence = ref<TodoRecurrenceRule>('none')

function toggleBatchMode(): void {
  if (!loggedIn.value || batchBusy.value) return
  batchMode.value = !batchMode.value
  if (!batchMode.value) selectedTodoIds.value = []
}

function toggleSelectTodo(id: number): void {
  if (!loggedIn.value || !batchMode.value || batchBusy.value) return
  const target = todos.value.find((item) => item.id === id)
  if (!target || !isMine(target)) return
  if (selectedTodoIds.value.includes(id)) {
    selectedTodoIds.value = selectedTodoIds.value.filter((item) => item !== id)
  } else {
    selectedTodoIds.value = [...selectedTodoIds.value, id]
  }
}

function selectAllVisibleTodos(): void {
  if (!loggedIn.value || !batchMode.value || batchBusy.value) return
  const mineIds = visibleMinePendingIds.value
  if (mineIds.length > 0 && mineIds.every((id) => selectedTodoIds.value.includes(id))) {
    selectedTodoIds.value = selectedTodoIds.value.filter((id) => !mineIds.includes(id))
  } else {
    const current = new Map(todos.value.map((todo) => [todo.id, todo]))
    const retained = selectedTodoIds.value.filter((id) => {
      const todo = current.get(id)
      return Boolean(todo && isMine(todo) && !mineIds.includes(id) && !todo.done)
    })
    selectedTodoIds.value = [...new Set([...retained, ...mineIds])]
  }
}

function clearSelectedTodos(): void {
  if (!loggedIn.value || batchBusy.value) return
  selectedTodoIds.value = []
}

function reconcileSelectedTodos(): void {
  const current = new Map(todos.value.map((todo) => [todo.id, todo]))
  selectedTodoIds.value = selectedTodoIds.value.filter((id) => {
    const todo = current.get(id)
    return Boolean(todo && isMine(todo) && !todo.done)
  })
}

function settleSelectedTodo(id: number, operation: 'complete' | 'delete', succeeded: boolean): void {
  if (!succeeded) return
  if (operation === 'complete' || operation === 'delete') {
    selectedTodoIds.value = selectedTodoIds.value.filter((selected) => selected !== id)
  }
}

async function batchCompleteTodos(): Promise<void> {
  if (!loggedIn.value || batchBusy.value || selectedTodoIds.value.length === 0) return
  batchBusy.value = true
  actionError.value = ''
  const currentSession = sessionId
  const targets = [...selectedTodoIds.value]
  const failures: string[] = []
  try {
    for (const id of targets) {
      if (currentSession !== sessionId || !loggedIn.value) return
      if (!selectedTodoIds.value.includes(id)) continue
      const todo = todos.value.find((item) => item.id === id && !item.done && isMine(item))
      if (!todo) { selectedTodoIds.value = selectedTodoIds.value.filter((selected) => selected !== id); continue }
      const succeeded = await toggle(id, true)
      if (currentSession !== sessionId || !loggedIn.value) return
      settleSelectedTodo(id, 'complete', succeeded)
      if (!succeeded) failures.push(actionError.value || '条目正在处理中')
    }
    if (failures.length) actionError.value = `${failures.length} 项完成失败，失败项保留选择：${failures[0]}`
  } finally {
    if (currentSession === sessionId) {
      batchBusy.value = false
      reconcileSelectedTodos()
    }
  }
}

async function batchDeleteTodos(): Promise<void> {
  if (!loggedIn.value || batchBusy.value || selectedTodoIds.value.length === 0) return
  const targets = [...selectedTodoIds.value].filter((id) => {
    const todo = todos.value.find((item) => item.id === id)
    return Boolean(todo && isMine(todo) && !todo.done)
  })
  if (targets.length === 0) { reconcileSelectedTodos(); return }
  if (!window.confirm(`确定删除选中的 ${targets.length} 项吗？此操作逐条执行，失败项会保留以便重试。`)) return
  batchBusy.value = true
  actionError.value = ''
  const currentSession = sessionId
  const failures: string[] = []
  try {
    for (const id of targets) {
      if (currentSession !== sessionId || !loggedIn.value) return
      if (!selectedTodoIds.value.includes(id)) continue
      const todo = todos.value.find((item) => item.id === id && isMine(item) && !item.done)
      if (!todo) { selectedTodoIds.value = selectedTodoIds.value.filter((selected) => selected !== id); continue }
      const deleted = await remove(id, false)
      if (currentSession !== sessionId || !loggedIn.value) return
      settleSelectedTodo(id, 'delete', deleted)
      if (!deleted) failures.push(actionError.value || '条目正在处理中')
    }
    if (failures.length) actionError.value = `${failures.length} 项删除失败，失败项保留选择：${failures[0]}`
  } finally {
    if (currentSession === sessionId) {
      batchBusy.value = false
      reconcileSelectedTodos()
    }
  }
}

function applyQuickRuleToSelected(): void {
  if (!loggedIn.value || !batchMode.value || batchBusy.value) return
  reconcileSelectedTodos()
  const ids = selectedTodoIds.value.filter((id) => {
    const todo = todos.value.find((item) => item.id === id)
    return Boolean(todo && isMine(todo) && !todo.done)
  })
  if (ids.length === 0) {
    recurrenceNotice.value = '请先选择自己尚未完成的待办'
    return
  }
  recurrenceNotice.value = ''
  const recurrenceSaved = recurrenceStorage.update(current => {
    const next = { ...current }
    for (const id of ids) {
      if (quickRecurrenceRule.value === 'none') delete next[id]
      else next[id] = quickRecurrenceRule.value
    }
    return next
  })
  const reminderSaved = reminderStorage.update(current => {
    const next = { ...current }
    for (const id of ids) {
      next[id] = { priority: 'normal', ...current[id], leadMinutes: quickAdvanceMinutes.value }
    }
    return next
  })
  if (recurrenceSaved && reminderSaved) {
    recurrenceNotice.value = `已为 ${ids.length} 项自己的待办应用规则：${RECURRENCE_LABELS[quickRecurrenceRule.value]}，提前 ${quickAdvanceMinutes.value} 分钟提醒`
  }
}

function applyQuickRuleAsDefault(): void {
  if (!loggedIn.value) return
  defaultRecurrence.value = quickRecurrenceRule.value
  newTodoRecurrence.value = quickRecurrenceRule.value
  defaultAdvanceMinutes.value = quickAdvanceMinutes.value
  recurrenceNotice.value = `已设为新建默认规则：${RECURRENCE_LABELS[quickRecurrenceRule.value]}，提前 ${quickAdvanceMinutes.value} 分钟提醒`
}

const weeklyReport = computed(() =>
  buildWeeklyReport(todos.value, {
    referenceDate: nowMs.value,
    weekOffset: weeklyOffset.value,
    getTags: getTodoTags,
  }),
)

const weeklyTitle = computed(() => {
  if (weeklyOffset.value === 0) return '本周周报'
  if (weeklyOffset.value === -1) return '上周周报'
  if (weeklyOffset.value === 1) return '下周周报'
  return '周报'
})

const weeklyReportKey = computed(() => {
  const report = weeklyReport.value
  return `${report.label}\u0000${formatWeeklyReportMarkdown(report, authorName)}`
})

let weeklyCopyRequestId = 0

function clearWeeklyCopyFeedback(): void {
  weeklyCopyRequestId++
  if (weeklyCopyTimer) clearTimeout(weeklyCopyTimer)
  weeklyCopyTimer = null
  weeklyCopied.value = false
  weeklyCopyError.value = ''
}

async function copyWeeklyMarkdown(): Promise<void> {
  if (!loggedIn.value) return
  const requestId = ++weeklyCopyRequestId
  const currentSession = sessionId
  const reportKey = weeklyReportKey.value
  const md = formatWeeklyReportMarkdown(weeklyReport.value, authorName)
  if (weeklyCopyTimer) clearTimeout(weeklyCopyTimer)
  weeklyCopyTimer = null
  weeklyCopied.value = false
  weeklyCopyError.value = ''
  try {
    await navigator.clipboard.writeText(md)
    if (currentSession !== sessionId || requestId !== weeklyCopyRequestId || !loggedIn.value || reportKey !== weeklyReportKey.value) return
    weeklyCopied.value = true
    weeklyCopyTimer = setTimeout(() => {
      if (requestId === weeklyCopyRequestId) {
        weeklyCopied.value = false
        weeklyCopyTimer = null
      }
    }, 2000)
  } catch {
    if (currentSession !== sessionId || requestId !== weeklyCopyRequestId || !loggedIn.value || reportKey !== weeklyReportKey.value) return
    weeklyCopied.value = false
    weeklyCopyError.value = '周报复制失败，请检查剪贴板权限'
  }
}

function loadQuadrantMap(raw: string | null): Record<string, TodoQuadrantKey> {
  try {
    const parsed = raw ? JSON.parse(raw) : {}
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: Record<string, TodoQuadrantKey> = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (isTodoQuadrantKey(v)) out[k] = v
    }
    return out
  } catch {
    return {}
  }
}

const quadrantStorage = useTodoStorage(QUADRANTS_KEY, loadQuadrantMap, '象限未能保存，仅在当前页面生效')
const quadrantMap = quadrantStorage.state
const quadrantDraggingId = ref<number | null>(null)
const quadrantDragOverKey = ref<TodoQuadrantKey | null>(null)

function getTodoQuadrant(todo: CoupleTodo): TodoQuadrantKey {
  return classifyTodoQuadrant(todo, {
    quadrantMap: quadrantMap.value,
    reminders: reminders.value,
    nowMs: nowMs.value,
  })
}

function setTodoQuadrant(id: number, quadrant: TodoQuadrantKey): void {
  const todo = todos.value.find((item) => item.id === id)
  if (!loggedIn.value || !todo || !isMine(todo)) return
  quadrantStorage.update(current => patchTodoEntry(current, id, quadrant))
}

function onQuadrantSelectChange(id: number, event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (isTodoQuadrantKey(value)) {
    setTodoQuadrant(id, value)
  }
}

function onQuadrantDragStart(id: number): void {
  quadrantDraggingId.value = id
}

function onQuadrantDragOver(key: TodoQuadrantKey): void {
  if (quadrantDraggingId.value !== null) {
    quadrantDragOverKey.value = key
  }
}

function onQuadrantDrop(key: TodoQuadrantKey): void {
  const id = quadrantDraggingId.value
  quadrantDraggingId.value = null
  quadrantDragOverKey.value = null
  if (id !== null) {
    setTodoQuadrant(id, key)
  }
}

function onQuadrantDragEnd(): void {
  quadrantDraggingId.value = null
  quadrantDragOverKey.value = null
}
let refreshId = 0
let listRevision = 0

const filterOptions = [
  { key: 'all', label: '全部' },
  { key: 'tangwz', label: 'Tangwz' },
  { key: 'lixq', label: 'Lixq' },
  { key: 'shared', label: '共同' },
] as const

const selectedTag = ref<string>('all')
const TAGS_KEY = 'tangwz:todo-tags'

function loadTodoTags(raw: string | null): Record<string, string[]> {
  try {
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const result: Record<string, string[]> = {}
    for (const [key, val] of Object.entries(parsed)) {
      if (Array.isArray(val)) {
        const cleaned = Array.from(
          new Set(
            val
              .filter((t): t is string => typeof t === 'string')
              .map((t) => t.trim().replace(/^#+/, '').slice(0, 16))
              .filter(Boolean),
          ),
        )
        if (cleaned.length) result[key] = cleaned
      }
    }
    return result
  } catch {
    return {}
  }
}

const tagStorage = useTodoStorage(TAGS_KEY, loadTodoTags, '标签未能保存，仅在当前页面生效')
const todoTags = tagStorage.state
const editingTagId = ref<number | null>(null)
const draftTag = ref('')

function getTodoTags(todo: Pick<CoupleTodo, 'id' | 'content'>): string[] {
  const inline = [...todo.content.matchAll(/#([^\s#]+)/g)]
    .map((m) => m[1]?.trim().slice(0, 16) ?? '')
    .filter(Boolean)
  const stored = todoTags.value[String(todo.id)] ?? []
  return [...new Set([...inline, ...stored])]
}

function getStoredTodoTags(todoId: number): string[] {
  return todoTags.value[String(todoId)] ?? []
}

function openTagEditor(todoId: number): void {
  const todo = todos.value.find((item) => item.id === todoId)
  if (!loggedIn.value || !todo || !isMine(todo)) return
  if (editingTagId.value === todoId) {
    editingTagId.value = null
    draftTag.value = ''
    return
  }
  editingTagId.value = todoId
  draftTag.value = ''
}

function addTodoTag(todoId: number): void {
  const todo = todos.value.find((item) => item.id === todoId)
  if (!loggedIn.value || !todo || !isMine(todo)) return
  const cleaned = draftTag.value.trim().replace(/^#+/, '').slice(0, 16)
  if (!cleaned) return
  tagStorage.update(current => {
    const tags = current[todoId] ?? []
    return tags.includes(cleaned) ? current : patchTodoEntry(current, todoId, [...tags, cleaned])
  })
  draftTag.value = ''
}

function removeTodoTag(todoId: number, tag: string): void {
  const todo = todos.value.find((item) => item.id === todoId)
  if (!loggedIn.value || !todo || !isMine(todo)) return
  tagStorage.update(current => {
    const tags = current[todoId]
    if (!tags?.includes(tag)) return current
    const next = tags.filter(item => item !== tag)
    return patchTodoEntry(current, todoId, next.length ? next : undefined)
  })
  if (selectedTag.value === tag && !allTodoTags.value.some((item) => item.tag === tag)) {
    selectedTag.value = 'all'
  }
}

const allTodoTags = computed(() => {
  const counts = new Map<string, number>()
  for (const todo of todos.value) {
    for (const tag of getTodoTags(todo)) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1)
    }
  }
  return [...counts.entries()].map(([tag, count]) => ({ tag, count }))
})

const untaggedTodoCount = computed(() => todos.value.filter((t) => getTodoTags(t).length === 0).length)

const done = computed(() => todos.value.filter((t) => t.done))
const filteredTodos = computed(() => {
  const managed = filterTodoManagementQueue(todos.value, {
    query: managementQuery.value,
    status: managementStatus.value,
    owner: managementOwner.value,
    priority: managementPriority.value,
    due: managementDue.value,
    currentAuthor: author.value,
    nowMs: nowMs.value,
    reminders: reminders.value,
    tags: Object.fromEntries(todos.value.map((todo) => [String(todo.id), getTodoTags(todo)])),
    assignees: Object.fromEntries(todos.value.map((todo) => [String(todo.id), getTodoAssignee(todo)])),
    comments: Object.fromEntries(todos.value.map((todo) => [String(todo.id), getTodoComments(todo.id)])),
  })
  const byAuthor = filterAuthor.value === 'all'
    ? managed
    : managed.filter((todo) => getTodoAssignee(todo) === filterAuthor.value)
  const byTag = selectedTag.value === 'all'
    ? byAuthor
    : selectedTag.value === '__untagged__'
      ? byAuthor.filter((todo) => getTodoTags(todo).length === 0)
      : byAuthor.filter((todo) => getTodoTags(todo).includes(selectedTag.value))
  return onlyOverdue.value ? byTag.filter((todo) => getDueBadge(todo)?.tone === 'overdue') : byTag
})
const visiblePending = computed(() => {
  const list = filteredTodos.value.filter((t) => !t.done)
  if (!customOrder.value.length) return list
  const rank = new Map(customOrder.value.map((id, idx) => [id, idx]))
  return [...list].sort((a, b) => {
    const ra = rank.get(a.id) ?? Number.MAX_SAFE_INTEGER
    const rb = rank.get(b.id) ?? Number.MAX_SAFE_INTEGER
    return ra - rb
  })
})

function onDragStart(id: number): void {
  draggingId.value = id
}
function onDragOver(id: number): void {
  if (draggingId.value !== null && draggingId.value !== id) dragOverId.value = id
}
function onDrop(targetId: number): void {
  const fromId = draggingId.value
  draggingId.value = null
  dragOverId.value = null
  if (fromId === null || fromId === targetId) return
  const ids = visiblePending.value.map((t) => t.id)
  const fromIdx = ids.indexOf(fromId)
  const toIdx = ids.indexOf(targetId)
  if (fromIdx === -1 || toIdx === -1) return
  ids.splice(fromIdx, 1)
  ids.splice(toIdx, 0, fromId)
  customOrder.value = ids
  safeStorage.set(ORDER_KEY, JSON.stringify(ids))
}
function onDragEnd(): void {
  draggingId.value = null
  dragOverId.value = null
}
const visibleDone = computed(() => filteredTodos.value.filter((t) => t.done))
const quadrantGroups = computed(() =>
  groupTodosByQuadrant(filteredTodos.value, {
    quadrantMap: quadrantMap.value,
    reminders: reminders.value,
    nowMs: nowMs.value,
  }),
)
const pendingCount = computed(() => todos.value.length - done.value.length)
const progressPct = computed(() => todos.value.length ? Math.round((done.value.length / todos.value.length) * 100) : 0)

const authorStats = computed(() => {
  const tangwzAll = todos.value.filter((t) => t.author === 'tangwz')
  const lixqAll = todos.value.filter((t) => t.author === 'lixq')
  return {
    tangwz: { total: tangwzAll.length, done: tangwzAll.filter((t) => t.done).length },
    lixq: { total: lixqAll.length, done: lixqAll.filter((t) => t.done).length },
  }
})

const reminderStorage = useTodoStorage(REMINDERS_KEY, loadReminders, '提醒设置未能保存，仅在当前页面生效')
const reminders = reminderStorage.state
const editingReminderId = ref<number | null>(null)
const draftDueAt = ref('')
const draftPriority = ref<TodoPriority>('normal')
const nowMs = ref(Date.now())
watch(weeklyReportKey, clearWeeklyCopyFeedback, { flush: 'sync' })
const notificationSupported = typeof window !== 'undefined' && 'Notification' in window
const notificationPermission = ref<NotificationPermission>(
  notificationSupported ? Notification.permission : 'denied',
)
let reminderTimer: number | undefined

function loadQuietHours(raw: string | null): QuietHoursConfig {
  const defaults = { enabled: false, startHour: 23, endHour: 8 }
  try {
    const parsed = JSON.parse(raw ?? 'null')
    if (!parsed || typeof parsed !== 'object') return defaults
    return {
      enabled: Boolean(parsed.enabled),
      startHour: typeof parsed.startHour === 'number' ? parsed.startHour : defaults.startHour,
      endHour: typeof parsed.endHour === 'number' ? parsed.endHour : defaults.endHour,
    }
  } catch {
    return defaults
  }
}

const quietHoursStorage = useTodoStorage(QUIET_HOURS_STORAGE_KEY, loadQuietHours, '免打扰设置未能保存，仅在当前页面生效')
const quietHours = quietHoursStorage.state

function toggleQuietHours(): void {
  if (!loggedIn.value) return
  const enabled = !quietHours.value.enabled
  quietHoursStorage.update(current => current.enabled === enabled ? current : { ...current, enabled })
}

function getReminder(id: number): TodoReminder | undefined {
  return reminders.value[String(id)]
}

function openReminderEditor(id: number): void {
  const todo = todos.value.find((item) => item.id === id)
  if (!loggedIn.value || !todo || !isMine(todo)) return
  if (editingReminderId.value === id) {
    editingReminderId.value = null
    return
  }
  const existing = getReminder(id)
  draftDueAt.value = existing?.dueAt ?? ''
  draftPriority.value = existing?.priority ?? 'normal'
  editingReminderId.value = id
}

function saveReminderFor(id: number): void {
  if (!canEditTodo(id)) return
  rescheduleReminder(id, draftDueAt.value.trim(), draftPriority.value)
  editingReminderId.value = null
}

function clearReminderFor(id: number): void {
  const todo = todos.value.find((item) => item.id === id)
  if (!loggedIn.value || !todo || !isMine(todo)) return
  reminderStorage.update(current => patchTodoEntry(current, id, undefined))
  editingReminderId.value = null
}

function updateReminderConfig(id: number, config: TodoReminder | null): void {
  const todo = todos.value.find((item) => item.id === id)
  if (!loggedIn.value || !todo || !isMine(todo)) return
  reminderStorage.update(current => patchTodoEntry(current, id, config ?? undefined))
  checkDueNotifications()
}

function rescheduleReminder(id: number, dueAt: string, priority: TodoPriority): void {
  if (!canEditTodo(id)) return
  reminderStorage.update(current => {
    const previous = current[id]
    const keep = dueAt || priority !== 'normal' || previous?.note || previous?.category || previous?.leadMinutes || previous?.repeat
    return patchTodoEntry(current, id, keep ? {
      ...previous,
      dueAt: dueAt || undefined,
      priority,
      snoozedUntil: undefined,
      notified: false,
    } : undefined)
  })
  checkDueNotifications()
}

const ownedTodoIds = computed(() => new Set(todos.value.filter(isMine).map(todo => todo.id)))

function canEditTodo(id: number): boolean {
  return loggedIn.value && ownedTodoIds.value.has(id)
}

function getDueBadge(todo: CoupleTodo): { label: string; tone: 'overdue' | 'today' | 'soon' | 'scheduled' } | null {
  if (todo.done) return null
  const rem = getReminder(todo.id)
  if (!rem?.dueAt) return null
  const dueMs = parseReminderDueMs(rem.dueAt)
  if (dueMs === null) return null
  const now = nowMs.value
  if (dueMs < now) return { label: '已逾期', tone: 'overdue' }
  const dueDate = new Date(dueMs)
  const today = new Date(now)
  const isSameDay =
    dueDate.getFullYear() === today.getFullYear() &&
    dueDate.getMonth() === today.getMonth() &&
    dueDate.getDate() === today.getDate()
  if (isSameDay) return { label: '今日到期', tone: 'today' }
  if (dueMs - now <= 48 * 60 * 60 * 1000) return { label: '即将到期', tone: 'soon' }
  const mm = String(dueDate.getMonth() + 1).padStart(2, '0')
  const dd = String(dueDate.getDate()).padStart(2, '0')
  return { label: `${mm}/${dd}`, tone: 'scheduled' }
}

const dueSummary = computed(() => {
  let overdue = 0
  let today = 0
  for (const todo of todos.value) {
    const badge = getDueBadge(todo)
    if (badge?.tone === 'overdue') overdue++
    else if (badge?.tone === 'today') today++
  }
  return { overdue, today }
})

async function requestNotificationPermission(): Promise<void> {
  if (!notificationSupported) return
  try {
    const result = await Notification.requestPermission()
    notificationPermission.value = result
    if (result === 'granted') checkDueNotifications()
  } catch {
    notificationPermission.value = Notification.permission
  }
}

async function checkDueNotifications(): Promise<void> {
  nowMs.value = Date.now()
  if (!notificationSupported || notificationPermission.value !== 'granted' || !loggedIn.value) return
  const currentSession = sessionId
  const tools = await import('@/lib/todoReminders').catch(() => null)
  if (currentSession !== sessionId) return
  if (!tools) {
    actionError.value = '提醒加载失败，稍后将自动重试'
    return
  }
  const currentQuietHours = quietHoursStorage.read()
  reminderStorage.update(current => {
    let next = current
    const model = tools.buildReminderCenterModel(todos.value, current, nowMs.value)
    for (const todo of model.items) {
      const rem = current[todo.id]
      if (!rem || !tools.shouldTriggerReminderNotification(todo, Boolean(rem.notified), nowMs.value, currentQuietHours).shouldNotify) continue
      try {
        new Notification('想做的事 · 到期提醒', { body: todo.content })
      } catch {
        actionError.value = '到期提醒发送失败，请检查浏览器通知设置'
        break
      }
      if (next === current) next = { ...current }
      next[todo.id] = { ...rem, notified: true }
    }
    return next
  })
}

const payerNames = computed(() => ({
  tangwz: 'Tangwz',
  lixq: 'Lixq',
}))

onMounted(async () => {
  window.addEventListener('storage', refreshTodoStorage)
  reminderTimer = window.setInterval(() => {
    checkDueNotifications()
  }, 30_000)
  const saved = authStorage.savedToken()
  if (saved) await login(saved)
})
onUnmounted(() => {
  window.removeEventListener('storage', refreshTodoStorage)
  clearWeeklyCopyFeedback()
  sessionId++
  refreshId++
  batchBusy.value = false
  batchMode.value = false
  selectedTodoIds.value = []
  if (reminderTimer !== undefined) window.clearInterval(reminderTimer)
  if (pomoTimer !== undefined) window.clearInterval(pomoTimer)
})

const pomoMode = ref<'focus' | 'break'>('focus')
const pomoSeconds = ref(25 * 60)
const pomoRunning = ref(false)
const pomoTargetId = ref<number | ''>('')
let pomoTimer: number | undefined

const pomoDisplay = computed(() => {
  const m = Math.floor(pomoSeconds.value / 60).toString().padStart(2, '0')
  const s = (pomoSeconds.value % 60).toString().padStart(2, '0')
  return `${m}:${s}`
})

function setPomoMode(mode: 'focus' | 'break'): void {
  pomoRunning.value = false
  if (pomoTimer !== undefined) {
    window.clearInterval(pomoTimer)
    pomoTimer = undefined
  }
  pomoMode.value = mode
  pomoSeconds.value = mode === 'focus' ? 25 * 60 : 5 * 60
}

function togglePomo(): void {
  if (pomoRunning.value) {
    pomoRunning.value = false
    if (pomoTimer !== undefined) {
      window.clearInterval(pomoTimer)
      pomoTimer = undefined
    }
    return
  }
  pomoRunning.value = true
  pomoTimer = window.setInterval(() => {
    if (pomoSeconds.value > 0) {
      pomoSeconds.value -= 1
    } else {
      setPomoMode(pomoMode.value === 'focus' ? 'break' : 'focus')
    }
  }, 1000)
}

async function login(preset?: string): Promise<void> {
  if (authenticating.value) return
  const candidate = (preset ?? tokenInput.value).trim()
  if (!candidate) {
    authError.value = '请输入口令'
    return
  }
  const attempt = authStorage.begin(candidate, preset !== undefined)
  authenticating.value = true
  const currentSession = ++sessionId
  authError.value = ''
  try {
    const who = await coupleCheckAuth(candidate)
    if (currentSession !== sessionId) return
    if (!who) {
      attempt.reject()
      token.value = ''
      author.value = null
      authError.value = '口令不对，再想想'
      return
    }
    if (attempt.stale()) {
      authError.value = '共享登录状态已变化，请重新输入情侣口令。'
      return
    }
    const nextTodos = await fetchCoupleTodos(candidate)
    if (currentSession !== sessionId) return
    if (attempt.stale()) {
      authError.value = '共享登录状态已变化，请重新输入情侣口令。'
      return
    }
    token.value = candidate
    author.value = who
    attempt.remember(who)
    todos.value = nextTodos
    loggedIn.value = true
    selectedTodoIds.value = []
    batchMode.value = false
    tokenInput.value = ''
    authError.value = ''
    checkDueNotifications()
  } catch {
    if (currentSession === sessionId) authError.value = '服务暂时不可用，稍后再试'
  } finally {
    if (currentSession === sessionId) authenticating.value = false
  }
}

function lock(): void {
  sessionId++
  refreshId++
  batchMode.value = false
  batchBusy.value = false
  selectedTodoIds.value = []
  managementQuery.value = ''
  managementStatus.value = 'all'
  managementOwner.value = 'all'
  managementPriority.value = 'all'
  managementDue.value = 'all'
  onlyOverdue.value = false
  filterAuthor.value = 'all'
  clearWeeklyCopyFeedback()
  showRulePanel.value = false
  authenticating.value = false
  adding.value = false
  toggling.value.clear()
  removing.value.clear()
  token.value = ''
  author.value = null
  authStorage.clear()
  loggedIn.value = false
  todos.value = []
  editingReminderId.value = null
  expandedCommentTodoId.value = null
  commentDrafts.value = {}
  commentAuthors.value = {}
  editingTagId.value = null
  draftTag.value = ''
  tokenInput.value = ''
  content.value = ''
  newTodoRecurrence.value = 'none'
  defaultRecurrence.value = 'none'
  defaultAdvanceMinutes.value = 0
  recurrenceNotice.value = ''
  composerError.value = ''
  selectedTag.value = 'all'
  actionError.value = ''
}

async function refreshTodos(currentSession: number): Promise<void> {
  const id = ++refreshId
  while (currentSession === sessionId && id === refreshId) {
    const revision = listRevision
    const result = await fetchCoupleTodos(token.value)
    if (currentSession !== sessionId || id !== refreshId) return
    if (revision !== listRevision) continue
    todos.value = result
    return
  }
}

async function add(): Promise<void> {
  await createTodo(content.value)
}

async function createTodo(rawContent: string, dateKey?: string): Promise<boolean> {
  if (!loggedIn.value || adding.value) return false
  const submitted = rawContent.trim()
  if (!submitted || submitted.length > 100) {
    composerError.value = submitted ? '待办不能超过 100 字符' : '先写下想做的事再添加'
    return false
  }
  const currentSession = sessionId
  const recurrence = dateKey ? defaultRecurrence.value : newTodoRecurrence.value
  const leadMinutes = defaultAdvanceMinutes.value
  const hasRule = dateKey || recurrence !== 'none' || leadMinutes > 0
  adding.value = true
  composerError.value = ''
  actionError.value = ''
  try {
    const createdId = await coupleCreateTodo(token.value, submitted)
    if (currentSession !== sessionId) return false
    if (!dateKey && content.value === rawContent) {
      content.value = ''
      if (newTodoRecurrence.value === recurrence) newTodoRecurrence.value = defaultRecurrence.value
    }
    try {
      await refreshTodos(currentSession)
    } catch {
      if (currentSession !== sessionId) return false
      actionError.value = '已添加，列表刷新失败，请重新解锁后查看' + (hasRule ? '并手动设置提醒或重复周期' : '')
      return true
    }
    if (currentSession !== sessionId) return false
    if (hasRule) {
      if (createdId === undefined || !canEditTodo(createdId)) {
        actionError.value = '已添加，但无法定位新事项，请手动设置提醒或重复周期'
      } else {
        if (recurrence !== 'none') setTodoRecurrence(createdId, recurrence)
        if (dateKey || leadMinutes) {
          updateReminderConfig(createdId, { dueAt: dateKey ? `${dateKey}T18:00` : undefined, leadMinutes, notified: false })
        }
      }
    }
    return true
  } catch (error) {
    if (currentSession === sessionId) composerError.value = error instanceof Error ? error.message : '添加失败'
    return false
  } finally {
    if (currentSession === sessionId) adding.value = false
  }
}

/** 中文输入法按 Enter 上屏候选词时 keydown 带 isComposing（旧引擎是 229 码），不能当成提交 */
function onComposerEnter(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229 || event.repeat) return
  add()
}

/** 只能管理自己的条目 */
function isMine(todo: CoupleTodo): boolean {
  return todo.author === author.value
}

async function toggle(id: number, preserveSelectionOnFailure = false): Promise<boolean> {
  if (!loggedIn.value || toggling.value.has(id) || removing.value.has(id)) return false
  const currentSession = sessionId
  const todo = todos.value.find((item) => item.id === id)
  if (!todo || !isMine(todo)) return false
  const rule = recurrenceStorage.read()[id] ?? 'none'
  const startingReminder = reminderStorage.read()[id]
  toggling.value.add(id)
  actionError.value = ''
  try {
    await coupleToggleTodo(token.value, id, todo.done)
    if (currentSession !== sessionId) return false
    ++listRevision
    todos.value = todos.value.map((item) => item.id === id ? { ...item, done: !todo.done } : item)
    if (!todo.done) selectedTodoIds.value = selectedTodoIds.value.filter((selected) => selected !== id)
    recordTodoActivity(id, todo.content, 'status', !todo.done ? '标记为已完成' : '恢复为待办')
    if (!todo.done && rule !== 'none' && recurrenceStorage.read()[id] === rule) {
      let nextDue = ''
      const saved = reminderStorage.update(current => {
        const existing = current[id]
        if (Boolean(existing) !== Boolean(startingReminder) || existing?.dueAt !== startingReminder?.dueAt || existing?.snoozedUntil !== startingReminder?.snoozedUntil) return current
        nextDue = computeNextDueDate(existing?.dueAt, rule, new Date(nowMs.value))
        return patchTodoEntry(current, id, {
          ...existing,
          dueAt: nextDue,
          priority: existing?.priority ?? 'medium',
          notified: false,
          snoozedUntil: undefined,
        })
      })
      if (saved && nextDue) recurrenceNotice.value = `已完成重复任务「${todo.content}」（${RECURRENCE_LABELS[rule]}），下次到期：${nextDue}`
      else recurrenceNotice.value = ''
    }
    return true
  } catch (error) {
    if (currentSession === sessionId) {
      actionError.value = error instanceof Error ? error.message : '更新失败，请稍后再试'
      if (preserveSelectionOnFailure && !selectedTodoIds.value.includes(id)) selectedTodoIds.value = [...selectedTodoIds.value, id]
    }
    return false
  } finally {
    if (currentSession === sessionId) toggling.value.delete(id)
  }
}

/** 删除中的条目：防连点导致第二条 DELETE 404 误报"删除失败" */
const removing = ref<Set<number>>(new Set())
const todoComposerInput = ref<HTMLInputElement | null>(null)

async function removeFromList(id: number, event: MouseEvent): Promise<boolean> {
  const trigger = event.currentTarget as HTMLButtonElement | null
  const ownerDocument = trigger?.ownerDocument
  if (!trigger || !ownerDocument || ownerDocument.activeElement !== trigger) return remove(id)
  const currentSession = sessionId
  const row = trigger.closest('li')
  const list = row?.parentElement
  const rows = list ? Array.from(list.children) : []
  const index = row ? rows.indexOf(row) : -1
  const neighbors = [...rows.slice(index + 1), ...rows.slice(0, index).reverse()]
  let focusMoved = false
  const trackFocus = (focusEvent: FocusEvent): void => {
    if (focusEvent.target !== trigger && focusEvent.target !== ownerDocument.body && focusEvent.target !== ownerDocument.documentElement) focusMoved = true
  }
  ownerDocument.addEventListener('focusin', trackFocus, true)
  try {
    const deleted = await remove(id)
    await nextTick()
    const active = ownerDocument.activeElement
    if (currentSession !== sessionId || viewMode.value !== 'list' || focusMoved || !ownerDocument.hasFocus()
      || (active !== trigger && active !== ownerDocument.body && active !== ownerDocument.documentElement)) return deleted
    if (!deleted) {
      if (active !== trigger && trigger.isConnected && !trigger.disabled) trigger.focus({ preventScroll: true })
      return false
    }
    for (const neighbor of neighbors) {
      if (!neighbor.isConnected) continue
      const control = neighbor.querySelector<HTMLElement>(
        'button.check:not(:disabled), button[aria-expanded]:not(:disabled), input.batch-checkbox:not(:disabled)',
      )
      if (control) {
        control.focus()
        return true
      }
    }
    todoComposerInput.value?.focus()
    return true
  } finally {
    ownerDocument.removeEventListener('focusin', trackFocus, true)
  }
}

async function remove(id: number, confirmDelete = true): Promise<boolean> {
  const todo = todos.value.find((item) => item.id === id)
  if (!loggedIn.value || !todo || !isMine(todo) || removing.value.has(id) || toggling.value.has(id)) return false
  if (confirmDelete && !window.confirm('删掉这一条？')) return false
  const currentSession = sessionId
  removing.value.add(id)
  actionError.value = ''
  try {
    await coupleDeleteTodo(token.value, id, todo.done)
    if (currentSession !== sessionId) return false
    ++listRevision
    todos.value = todos.value.filter((todo) => todo.id !== id)
    selectedTodoIds.value = selectedTodoIds.value.filter((selected) => selected !== id)
    tagStorage.update(current => patchTodoEntry(current, id, undefined))
    if (selectedTag.value !== 'all' && selectedTag.value !== '__untagged__' && !allTodoTags.value.some((item) => item.tag === selectedTag.value)) {
      selectedTag.value = 'all'
    }
    return true
  } catch (error) {
    if (currentSession === sessionId) actionError.value = error instanceof Error ? error.message : '删除失败，请稍后再试'
    return false
  } finally {
    if (currentSession === sessionId) removing.value.delete(id)
  }
}

function authorName(key: string): string {
  return key === 'lixq' ? payerNames.value.lixq : payerNames.value.tangwz
}
</script>

<template>
  <div class="todos-page">
    <main class="container">
      <PageNav back-to="/" back-label="返回主页" />

      <!-- 登录门 -->
      <form v-if="!loggedIn" class="login glass enter-blur" style="--d: 0.1s" @submit.prevent="login()">
        <h1 class="login-title">想做的事</h1>
        <p class="login-sub">两个人的愿望清单，输入口令解锁</p>
        <input
          v-model="tokenInput"
          class="field"
          type="password"
          autocomplete="current-password"
          aria-label="清单口令"
          :disabled="authenticating"
          placeholder="我们的口令"
        />
        <p v-if="authError" class="error" role="alert">{{ authError }}</p>
        <button class="btn primary" type="submit" :disabled="authenticating">
          {{ authenticating ? '解锁中…' : '解锁' }}
        </button>
      </form>

      <!-- 清单 -->
      <template v-else>
        <header class="page-header enter" style="--d: 0.1s">
          <div>
            <h1 class="page-title">想做的事</h1>
            <p class="page-sub">两个人一起，一件一件去实现</p>
          </div>
          <div class="header-actions">
            <span v-if="author" class="identity-badge" :data-author="author">
              当前：{{ authorName(author) }}
            </span>
            <button class="btn ghost" type="button" @click="lock">上锁</button>
          </div>
        </header>

        <!-- 进度总览 & 统计 & 作者筛选 -->
        <section class="summary glass enter" style="--d: 0.13s">
          <div class="progress-head">
            <span>愿望进度</span>
            <span class="progress-stats">已完成 {{ done.length }} / {{ todos.length }} 项 · 待办 {{ todos.length - done.length }} 项 · {{ progressPct }}%<template v-if="progressPct >= 80 && progressPct < 100"> · 即将完成</template><template v-else-if="progressPct === 100 && todos.length > 0"> · 全部达成</template><template v-else-if="todos.length === 0"> · 暂无愿望</template><template v-else> · 继续加油</template></span>
          </div>
          <div
            class="progress-track"
            role="progressbar"
            :aria-valuenow="progressPct"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-label="愿望完成率"
          >
            <div class="progress-fill" :style="{ width: `${progressPct}%` }"></div>
          </div>
          <div class="stats-grid">
            <div class="stat-chip glass-chip">
              <span class="stat-label">总计</span>
              <strong class="stat-val">{{ todos.length }}</strong>
            </div>
            <div class="stat-chip glass-chip">
              <span class="stat-label">待完成</span>
              <strong class="stat-val">{{ pendingCount }}</strong>
            </div>
            <div class="stat-chip glass-chip">
              <span class="stat-label">已完成</span>
              <strong class="stat-val">{{ done.length }}</strong>
            </div>
            <div class="stat-chip glass-chip">
              <span class="stat-label">完成率</span>
              <strong class="stat-val">{{ progressPct }}%</strong>
            </div>
          </div>
          <div class="pomo-bar glass-chip" aria-label="番茄钟">
            <div class="pomo-main">
              <span class="pomo-mode">{{ pomoMode === 'focus' ? '专注' : '休息' }}</span>
              <strong class="pomo-clock">{{ pomoDisplay }}</strong>
              <select v-if="pendingCount" v-model="pomoTargetId" class="pomo-target" aria-label="专注事项">
                <option value="">自由专注</option>
                <option v-for="item in todos.filter((t) => !t.done)" :key="item.id" :value="item.id">{{ item.content.slice(0, 24) }}</option>
              </select>
            </div>
            <div class="pomo-actions">
              <button type="button" class="pomo-btn" @click="togglePomo">{{ pomoRunning ? '暂停' : '开始' }}</button>
              <button type="button" class="pomo-btn" @click="setPomoMode(pomoMode)">重置</button>
              <button type="button" class="pomo-btn" @click="setPomoMode(pomoMode === 'focus' ? 'break' : 'focus')">
                切{{ pomoMode === 'focus' ? '休息' : '专注' }}
              </button>
            </div>
          </div>
          <div class="summary-meta">
            <div class="author-breakdown">
              <span class="breakdown-chip" data-author="tangwz">
                Tangwz {{ authorStats.tangwz.done }}/{{ authorStats.tangwz.total }}
              </span>
              <span class="breakdown-chip" data-author="lixq">
                Lixq {{ authorStats.lixq.done }}/{{ authorStats.lixq.total }}
              </span>
              <span v-if="dueSummary.overdue > 0" class="due-badge is-overdue">
                已逾期 {{ dueSummary.overdue }}
              </span>
              <span v-if="dueSummary.today > 0" class="due-badge is-today">
                今日到期 {{ dueSummary.today }}
              </span>
            </div>
            <button
              v-if="notificationSupported && notificationPermission === 'default'"
              class="notify-btn"
              type="button"
              @click="requestNotificationPermission"
            >
              开启到期通知
            </button>
            <span v-else-if="notificationSupported && notificationPermission === 'granted'" class="notify-state">
              通知已开启
            </span>
          </div>
          <div v-if="dueSummary.overdue > 0" class="overdue-banner" role="alert">
            <span class="overdue-banner-text">
              有 {{ dueSummary.overdue }} 项待办已逾期，建议优先处理
            </span>
            <button
              class="filter-pill"
              type="button"
              :aria-pressed="onlyOverdue"
              @click="onlyOverdue = !onlyOverdue"
            >
              {{ onlyOverdue ? '显示全部' : '仅看逾期' }}
            </button>
          </div>
          <div class="summary-controls">
            <div class="filter-pills" role="group" aria-label="按作者筛选">
              <button
                v-for="opt in filterOptions"
                :key="opt.key"
                class="filter-pill"
                type="button"
                :aria-pressed="filterAuthor === opt.key"
                @click="filterAuthor = opt.key"
              >
                {{ opt.label }}
              </button>
              <button
                class="filter-pill"
                type="button"
                :aria-pressed="onlyOverdue"
                @click="onlyOverdue = !onlyOverdue"
              >
                仅看逾期 ({{ dueSummary.overdue }})
              </button>
            </div>
            <div v-if="allTodoTags.length" class="filter-pills" role="group" aria-label="按标签筛选">
              <button
                class="filter-pill"
                type="button"
                :aria-pressed="selectedTag === 'all'"
                @click="selectedTag = 'all'"
              >
                全部标签 ({{ allTodoTags.length }})
              </button>
              <button
                v-for="item in allTodoTags"
                :key="item.tag"
                class="filter-pill"
                type="button"
                :aria-pressed="selectedTag === item.tag"
                @click="selectedTag = selectedTag === item.tag ? 'all' : item.tag"
              >
                #{{ item.tag }} ({{ item.count }})
              </button>
              <button
                v-if="untaggedTodoCount > 0"
                class="filter-pill"
                type="button"
                :aria-pressed="selectedTag === '__untagged__'"
                @click="selectedTag = selectedTag === '__untagged__' ? 'all' : '__untagged__'"
              >
                无标签 ({{ untaggedTodoCount }})
              </button>
              <button
                v-if="selectedTag !== 'all'"
                class="filter-pill"
                type="button"
                @click="selectedTag = 'all'"
              >
                × 清除标签
              </button>
            </div>
            <div class="filter-pills view-toggle" role="group" aria-label="视图切换">
              <button
                class="filter-pill"
                type="button"
                :aria-pressed="viewMode === 'list'"
                @click="setViewMode('list')"
              >
                列表视图
              </button>
              <button
                class="filter-pill"
                type="button"
                :aria-pressed="viewMode === 'quadrant'"
                @click="setViewMode('quadrant')"
              >
                四象限
              </button>
              <button
                class="filter-pill"
                type="button"
                :aria-pressed="viewMode === 'gantt'"
                @click="setViewMode('gantt')"
              >
                甘特图
              </button>
              <button
                class="filter-pill"
                type="button"
                :aria-pressed="viewMode === 'reminders'"
                @click="setViewMode('reminders')"
              >
                提醒中心
              </button>
              <button
                class="filter-pill"
                type="button"
                :aria-pressed="viewMode === 'calendar'"
                @click="setViewMode('calendar')"
              >
                日历视图
              </button>
              <button
                class="filter-pill"
                type="button"
                :aria-pressed="viewMode === 'stats'"
                @click="setViewMode('stats')"
              >
                统计面板
              </button>
              <button
                class="filter-pill"
                type="button"
                :aria-pressed="viewMode === 'collab'"
                @click="setViewMode('collab')"
              >
                协作看板
              </button>
              <button
                class="filter-pill"
                type="button"
                :aria-pressed="showWeeklyReport"
                @click="showWeeklyReport = !showWeeklyReport"
              >
                周报
              </button>
              <button
                class="filter-pill"
                type="button"
                :aria-pressed="showActivityLogPanel"
                @click="showActivityLogPanel = !showActivityLogPanel"
              >
                活动日志 ({{ todoActivityLog.length }})
              </button>
            </div>
          </div>
        </section>

        <!-- 活动日志面板 -->
        <section v-if="showActivityLogPanel" class="weekly-report glass enter" style="--d: 0.14s" aria-label="协作活动日志">
          <div class="weekly-head">
            <div class="weekly-title-group">
              <strong class="weekly-title">协作活动日志</strong>
              <span class="weekly-range">共 {{ todoActivityLog.length }} 条记录</span>
            </div>
            <div class="weekly-actions">
              <button
                class="filter-pill"
                type="button"
                :disabled="todoActivityLog.length === 0"
                @click="clearTodoActivityLog"
              >
                清空日志
              </button>
            </div>
          </div>
          <p v-if="todoActivityLog.length === 0" class="muted" style="margin: 8px 0 0">暂无协作活动记录</p>
          <ul v-else style="list-style: none; padding: 0; margin: 10px 0 0; display: grid; gap: 6px; max-height: 220px; overflow-y: auto">
            <li
              v-for="act in todoActivityLog"
              :key="act.id"
              style="display: flex; justify-content: space-between; gap: 8px; font-size: 0.84rem; padding: 6px 8px; border-radius: 8px; background: rgba(255, 255, 255, 0.04)"
            >
              <span>
                <strong>{{ assigneeLabel(act.actor) }}</strong>
                · {{ act.detail }}
                <span class="muted">（{{ act.todoContent }}）</span>
              </span>
              <span class="muted" style="white-space: nowrap">{{ formatCollabTime(act.createdAt) }}</span>
            </li>
          </ul>
        </section>

        <!-- 周报 -->
        <section v-if="showWeeklyReport" class="weekly-report glass enter" style="--d: 0.14s" aria-label="待办周报">
          <div class="weekly-head">
            <div class="weekly-title-group">
              <strong class="weekly-title">{{ weeklyTitle }}</strong>
              <span class="weekly-range">{{ weeklyReport.label }}</span>
            </div>
            <div class="weekly-actions">
              <button class="filter-pill" type="button" @click="weeklyOffset -= 1">上周</button>
              <button
                class="filter-pill"
                type="button"
                :disabled="weeklyOffset === 0"
                @click="weeklyOffset = 0"
              >
                本周
              </button>
              <button class="filter-pill" type="button" @click="weeklyOffset += 1">下周</button>
              <button class="filter-pill weekly-copy" type="button" @click="copyWeeklyMarkdown">
                {{ weeklyCopied ? '已复制' : '复制周报 Markdown' }}
              </button>
            </div>
          </div>
          <div class="weekly-stats">
            <div class="weekly-stat">
              <span class="weekly-stat-num">{{ weeklyReport.addedCount }}</span>
              <span class="weekly-stat-label">新增</span>
            </div>
            <div class="weekly-stat">
              <span class="weekly-stat-num">{{ weeklyReport.completedCount }}</span>
              <span class="weekly-stat-label">已完成</span>
            </div>
            <div class="weekly-stat">
              <span class="weekly-stat-num">{{ weeklyReport.completionRate }}%</span>
              <span class="weekly-stat-label">完成率</span>
            </div>
          </div>
          <div v-if="weeklyReport.byAuthor.length || weeklyReport.byTag.length" class="weekly-breakdowns">
            <div v-if="weeklyReport.byAuthor.length" class="weekly-chips">
              <span class="weekly-sub">成员</span>
              <span v-for="item in weeklyReport.byAuthor" :key="item.author" class="todo-tag">
                {{ authorName(item.author) }} {{ item.completed }}/{{ item.total }}
              </span>
            </div>
            <div v-if="weeklyReport.byTag.length" class="weekly-chips">
              <span class="weekly-sub">标签</span>
              <span v-for="item in weeklyReport.byTag" :key="item.tag" class="todo-tag">
                #{{ item.tag }} {{ item.completed }}/{{ item.total }}
              </span>
            </div>
          </div>
          <div class="weekly-highlights">
            <span class="weekly-sub">完成亮点</span>
            <ul v-if="weeklyReport.highlights.length" class="weekly-list">
              <li v-for="item in weeklyReport.highlights" :key="item.id">
                {{ item.content }} · {{ authorName(item.author) }}
              </li>
            </ul>
            <p v-else class="weekly-empty">本周暂无已完成事项</p>
          </div>
        </section>

        <!-- 添加 -->
        <section class="composer glass enter" style="--d: 0.16s">
          <div class="form-row">
            <input
              ref="todoComposerInput"
              v-model="content"
              class="field"
              aria-label="想做的事"
              placeholder="想去做什么？比如：一起去看一次极光"
              @keydown.enter="onComposerEnter"
            />
            <select
              v-model="newTodoRecurrence"
              class="field recurrence-select"
              aria-label="重复周期"
            >
              <option value="none">不重复</option>
              <option value="daily">每天</option>
              <option value="weekly">每周</option>
              <option value="monthly">每月</option>
            </select>
            <button class="btn primary" type="button" :disabled="adding" @click="add">加进去</button>
          </div>
        </section>
        <p v-if="recurrenceNotice" class="recurrence-notice" role="status">{{ recurrenceNotice }}</p>
        <p v-if="composerError" class="error enter" role="alert">{{ composerError }}</p>
        <p v-if="actionFeedback" class="error enter" role="alert">{{ actionFeedback }}</p>

        <template v-if="viewMode === 'list'">
          <!-- 批量操作与规则快捷栏 -->
          <div class="smart-toolbar glass enter" style="--d: 0.2s">
            <div class="smart-toolbar-actions">
              <button
                type="button"
                class="mini"
                :class="{ 'is-active': batchMode }"
                :aria-pressed="batchMode"
                :disabled="batchBusy"
                @click="toggleBatchMode"
              >
                {{ batchMode ? '退出批量' : '批量操作' }}
              </button>
              <button
                type="button"
                class="mini"
                :class="{ 'is-active': showRulePanel }"
                :aria-expanded="showRulePanel"
                @click="showRulePanel = !showRulePanel"
              >
                重复/提醒规则
              </button>
            </div>
            <div class="management-filters" role="group" aria-label="待办管理筛选">
              <label class="management-search">
                <span>查找事项</span>
                <input v-model="managementQuery" class="field" type="search" maxlength="100" placeholder="标题、标签、负责人或评论" />
              </label>
              <label><span>状态</span>
                <select v-model="managementStatus" class="field">
                  <option value="all">全部状态</option><option value="pending">待完成</option><option value="done">已完成</option>
                </select>
              </label>
              <label><span>所有权</span>
                <select v-model="managementOwner" class="field">
                  <option value="all">全部可见项</option><option value="mine">我创建的（可管理）</option><option value="others">对方创建的（只读）</option>
                </select>
              </label>
              <label><span>优先级</span>
                <select v-model="managementPriority" class="field">
                  <option value="all">全部优先级</option><option value="high">紧急</option><option value="medium">重要</option><option value="normal">普通 / 未设置</option>
                </select>
              </label>
              <label><span>日期安排</span>
                <select v-model="managementDue" class="field">
                  <option value="all">全部安排</option><option value="overdue">已逾期</option><option value="today">今日到期</option><option value="scheduled">已设置日期</option><option value="unscheduled">未设置日期</option>
                </select>
              </label>
              <span class="management-count" role="status">当前筛中 {{ filteredTodos.length }} 项 · 待完成 {{ visiblePending.length }} · 已完成 {{ visibleDone.length }} · 当前可选 {{ selectableVisibleCount }} 项</span>
              <button type="button" class="mini" @click="managementQuery = ''; managementStatus = 'all'; managementOwner = 'all'; managementPriority = 'all'; managementDue = 'all'; onlyOverdue = false; filterAuthor = 'all'; selectedTag = 'all'">重置筛选</button>
            </div>
            <div v-if="batchMode" class="batch-bar" role="region" aria-label="批量操作栏">
              <span class="batch-count">{{ selectionSummary }}（仅可批量处理服务端 author 与当前登录身份一致的未完成项；失败项保留）</span>
              <button type="button" class="mini" :disabled="batchBusy" @click="selectAllVisibleTodos">
                {{ visibleMinePendingIds.length > 0 && visibleMinePendingIds.every((id) => selectedTodoIds.includes(id)) ? '取消当前可见' : '全选当前可见' }}
              </button>
              <button type="button" class="mini" :disabled="selectedTodoIds.length === 0 || batchBusy" @click="clearSelectedTodos">
                清空选择
              </button>
              <button type="button" class="mini is-primary" :disabled="!canRunSelectedBatch" @click="batchCompleteTodos">
                批量完成 ({{ selectedTodoIds.length }})
              </button>
              <button type="button" class="mini is-danger" :disabled="!canRunSelectedBatch" @click="batchDeleteTodos">
                批量删除 ({{ selectedTodoIds.length }})
              </button>
            </div>
            <div v-if="showRulePanel" class="rule-quick-panel" role="region" aria-label="重复与提醒规则快捷配置">
              <label class="rule-field">
                <span>重复周期</span>
                <select v-model="quickRecurrenceRule" class="field" aria-label="快捷重复周期">
                  <option value="none">不重复</option>
                  <option value="daily">每天</option>
                  <option value="weekly">每周</option>
                  <option value="monthly">每月</option>
                </select>
              </label>
              <label class="rule-field">
                <span>提前提醒</span>
                <select v-model.number="quickAdvanceMinutes" class="field" aria-label="快捷提前提醒">
                  <option :value="0">不提前</option>
                  <option :value="15">提前 15 分钟</option>
                  <option :value="60">提前 1 小时</option>
                  <option :value="1440">提前 1 天</option>
                </select>
              </label>
              <button type="button" class="mini is-primary" @click="applyQuickRuleToSelected">应用到已选</button>
              <button type="button" class="mini" @click="applyQuickRuleAsDefault">设为新建默认</button>
            </div>
          </div>

          <!-- 待完成 -->
          <section class="group glass enter" style="--d: 0.22s">
          <h2 class="group-title">还没做的（{{ visiblePending.length }}）</h2>
          <EmptyState
            v-if="visiblePending.length === 0"
            :text="selectedTag !== 'all'
              ? `暂无 #${selectedTag} 标签的待完成项`
              : (filterAuthor === 'all' ? '都做完啦，再想点新花样' : `${authorName(filterAuthor)} 暂无待完成项`)"
          />
          <ul v-else class="todo-list">
            <li
              v-for="todo in visiblePending"
              :key="todo.id"
              class="todo-item-wrap"
            >
              <div
                class="todo-item"
                :class="{ 'is-dragging': draggingId === todo.id, 'is-drag-over': dragOverId === todo.id }"
                draggable="true"
                @dragstart="onDragStart(todo.id)"
                @dragover.prevent="onDragOver(todo.id)"
                @drop.prevent="onDrop(todo.id)"
                @dragend="onDragEnd"
              >
                <input
                  v-if="batchMode && isMine(todo)"
                  type="checkbox"
                  class="batch-checkbox"
                  :disabled="batchBusy"
                  :checked="selectedTodoIds.includes(todo.id)"
                  :aria-label="`选择待办：${todo.content}`"
                  @change="toggleSelectTodo(todo.id)"
                />
                <button
                  v-if="isMine(todo)"
                  class="check"
                  type="button"
                  :disabled="toggling.has(todo.id) || removing.has(todo.id)"
                  :aria-label="'标记完成：' + todo.content"
                  @click="toggle(todo.id)"
                >
                  <span class="check-dot"></span>
                </button>
                <span v-else class="check-slot" aria-hidden="true">
                  <span class="check-dot is-readonly"></span>
                </span>
                <span class="todo-content">{{ todo.content }}</span>
                <span v-if="getTodoTags(todo).length" class="todo-tags">
                  <span
                    v-for="tag in getTodoTags(todo)"
                    :key="tag"
                    class="todo-tag"
                    :class="{ 'is-active': selectedTag === tag }"
                  >
                    <button
                      type="button"
                      class="todo-tag-btn"
                      :aria-pressed="selectedTag === tag"
                      @click="selectedTag = selectedTag === tag ? 'all' : tag"
                    >
                      #{{ tag }}
                    </button>
                    <button
                      v-if="getStoredTodoTags(todo.id).includes(tag)"
                      type="button"
                      class="todo-tag-remove"
                      :disabled="!isMine(todo)"
                      :aria-label="`移除标签 #${tag}`"
                      @click="removeTodoTag(todo.id, tag)"
                    >
                      ×
                    </button>
                  </span>
                </span>
                <span
                  v-if="getReminder(todo.id)?.priority && getReminder(todo.id)?.priority !== 'normal'"
                  class="priority-badge"
                  :data-priority="getReminder(todo.id)?.priority"
                >
                  {{ getReminder(todo.id)?.priority === 'high' ? '紧急' : '重要' }}
                </span>
                <span
                  v-if="getDueBadge(todo)"
                  class="due-badge"
                  :class="`is-${getDueBadge(todo)!.tone}`"
                >
                  {{ getDueBadge(todo)!.label }}
                </span>
                <button
                  type="button"
                  class="todo-assignee-btn"
                  :disabled="!isMine(todo)"
                  :data-assignee="getTodoAssignee(todo)"
                  :title="isMine(todo) ? `负责人：${assigneeLabel(getTodoAssignee(todo))}（点击切换认领/指派）` : '仅待办作者可切换负责人'"
                  :aria-label="`切换负责人，当前 ${assigneeLabel(getTodoAssignee(todo))}`"
                  @click="cycleAssignee(todo)"
                >
                  {{ assigneeLabel(getTodoAssignee(todo)) }}
                </button>
                <button
                  class="mini"
                  type="button"
                  :disabled="!isMine(todo)"
                  :aria-expanded="editingTagId === todo.id"
                  :aria-label="`管理标签：${todo.content}`"
                  @click="openTagEditor(todo.id)"
                >
                  {{ editingTagId === todo.id ? '收起' : '标签' }}
                </button>
                <button
                  class="mini"
                  type="button"
                  :disabled="!isMine(todo)"
                  :aria-expanded="editingReminderId === todo.id"
                  :aria-label="`设置提醒与优先级：${todo.content}`"
                  @click="openReminderEditor(todo.id)"
                >
                  {{ editingReminderId === todo.id ? '收起' : '提醒' }}
                </button>
                <button
                  class="mini"
                  type="button"
                  :aria-expanded="expandedCommentTodoId === todo.id"
                  :aria-label="`协作评论：${todo.content}`"
                  @click="toggleCommentDrawer(todo.id)"
                >
                  评论 ({{ getTodoComments(todo.id).length }})
                </button>
                <span
                  v-if="getTodoRecurrence(todo.id) !== 'none'"
                  class="recurrence-badge"
                >
                  {{ RECURRENCE_LABELS[getTodoRecurrence(todo.id)] }}
                </span>
                <select
                  :value="getTodoRecurrence(todo.id)"
                  :disabled="!isMine(todo)"
                  class="mini recurrence-inline"
                  aria-label="修改重复周期"
                  @change="setTodoRecurrence(todo.id, ($event.target as HTMLSelectElement).value as TodoRecurrenceRule)"
                >
                  <option value="none">不重复</option>
                  <option value="daily">每天</option>
                  <option value="weekly">每周</option>
                  <option value="monthly">每月</option>
                </select>
                <button v-if="isMine(todo)" class="mini danger" type="button" :aria-label="`删除待办：${todo.content}`" :disabled="removing.has(todo.id) || toggling.has(todo.id)" @click="removeFromList(todo.id, $event)">
                  删除
                </button>
              </div>
              <form
                v-if="editingTagId === todo.id"
                class="tag-editor form-row"
                @submit.prevent="addTodoTag(todo.id)"
              >
                <input
                  v-model="draftTag"
                  class="field is-compact"
                  maxlength="16"
                  placeholder="输入标签，如：旅行"
                  :aria-label="`添加标签：${todo.content}`"
                />
                <button class="btn primary" type="submit">添加标签</button>
              </form>
              <form
                v-if="editingReminderId === todo.id"
                class="reminder-editor form-row"
                @submit.prevent="saveReminderFor(todo.id)"
              >
                <input
                  v-model="draftDueAt"
                  class="field is-compact"
                  type="datetime-local"
                  :aria-label="`提醒时间：${todo.content}`"
                />
                <select
                  v-model="draftPriority"
                  class="field is-compact"
                  :aria-label="`优先级：${todo.content}`"
                >
                  <option value="normal">普通</option>
                  <option value="medium">重要</option>
                  <option value="high">紧急</option>
                </select>
                <button class="btn primary" type="submit">保存</button>
                <button
                  v-if="getReminder(todo.id)"
                  class="btn ghost"
                  type="button"
                  @click="clearReminderFor(todo.id)"
                >
                  清除
                </button>
              </form>
              <div
                v-if="expandedCommentTodoId === todo.id"
                class="todo-comments-drawer"
                style="margin-top: 8px; padding-top: 8px; border-top: 1px dashed rgba(255, 255, 255, 0.14); display: grid; gap: 6px"
              >
                <ul
                  v-if="getTodoComments(todo.id).length > 0"
                  style="list-style: none; padding: 0; margin: 0; display: grid; gap: 4px"
                >
                  <li
                    v-for="c in getTodoComments(todo.id)"
                    :key="c.id"
                    style="display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 0.82rem; padding: 4px 8px; border-radius: 6px; background: rgba(255, 255, 255, 0.04)"
                  >
                    <span>
                      <strong>{{ assigneeLabel(c.author) }}</strong>：{{ c.text }}
                      <span class="muted" style="margin-left: 6px">{{ formatCollabTime(c.createdAt) }}</span>
                    </span>
                    <button
                      class="mini"
                      type="button"
                      :disabled="!isMine(todo)"
                      :aria-label="`删除评论：${c.text}`"
                      @click="removeTodoComment(todo, c.id)"
                    >
                      删除
                    </button>
                  </li>
                </ul>
                <p v-else class="muted" style="margin: 0; font-size: 0.82rem">暂无协作评论</p>
                <form class="form-row" @submit.prevent="submitTodoComment(todo)">
                  <select
                    :value="commentAuthors[todo.id] ?? (author === 'lixq' ? 'lixq' : 'tangwz')"
                    :disabled="!isMine(todo)"
                    class="field is-compact"
                    aria-label="评论作者"
                    @change="commentAuthors = { ...commentAuthors, [todo.id]: ($event.target as HTMLSelectElement).value as TodoCollabActor }"
                  >
                    <option value="tangwz">Tangwz</option>
                    <option value="lixq">Lixq</option>
                    <option value="shared">共同</option>
                  </select>
                  <input
                    :value="commentDrafts[todo.id] ?? ''"
                    :disabled="!isMine(todo)"
                    class="field is-compact"
                    type="text"
                    placeholder="添加协作评论..."
                    :aria-label="`添加评论：${todo.content}`"
                    @input="commentDrafts = { ...commentDrafts, [todo.id]: ($event.target as HTMLInputElement).value }"
                  />
                  <button class="btn primary" type="submit" :disabled="!isMine(todo)">发送</button>
                </form>
              </div>
            </li>
          </ul>
        </section>

        <!-- 已完成 -->
        <section v-if="visibleDone.length > 0" class="group glass done-group enter" style="--d: 0.28s">
          <h2 class="group-title">已经做了的（{{ visibleDone.length }}）</h2>
          <ul class="todo-list">
            <li v-for="todo in visibleDone" :key="todo.id" class="todo-item is-done">
              <button
                v-if="isMine(todo)"
                class="check checked"
                type="button"
                :disabled="toggling.has(todo.id) || removing.has(todo.id)"
                aria-label="恢复未完成"
                @click="toggle(todo.id)"
              >
                <span class="check-dot checked">✓</span>
              </button>
              <span v-else class="check-slot" aria-hidden="true">
                <span class="check-dot checked is-readonly">✓</span>
              </span>
              <span class="todo-content">{{ todo.content }}</span>
              <span class="todo-author" :data-author="todo.author">{{ authorName(todo.author) }}</span>
              <button v-if="isMine(todo)" class="mini danger" type="button" :aria-label="`删除待办：${todo.content}`" :disabled="removing.has(todo.id) || toggling.has(todo.id)" @click="removeFromList(todo.id, $event)">
                删除
              </button>
            </li>
            </ul>
          </section>
        </template>

        <!-- 甘特图视图 -->
        <TodosGanttChart
          v-else-if="viewMode === 'gantt'"
          class="enter"
          style="--d: 0.22s"
          :todos="filteredTodos"
          :reminders="reminders"
          :assignees="todoAssignees"
          :now-ms="nowMs"
          :can-edit-todo="canEditTodo"
          @toggle="toggle"
        />

        <!-- 提醒中心视图 -->
        <TodosReminderCenter
          v-else-if="viewMode === 'reminders'"
          class="enter"
          style="--d: 0.22s"
          :todos="filteredTodos"
          :reminders="reminders"
          :now-ms="nowMs"
          :notification-supported="notificationSupported"
          :notification-permission="notificationPermission"
          :quiet-hours="quietHours"
          @toggle-quiet-hours="toggleQuietHours"
          :author-name="authorName"
          :can-edit-todo="canEditTodo"
          @update-reminder="updateReminderConfig"
          @request-permission="requestNotificationPermission"
          @toggle-todo="toggle"
        />

        <!-- 日历视图 -->
        <TodosCalendarView
          v-else-if="viewMode === 'calendar'"
          class="enter"
          style="--d: 0.22s"
          :todos="filteredTodos"
          :reminders="reminders"
          :habits="habits"
          :now-ms="nowMs"
          :author-name="authorName"
          :can-edit-todo="canEditTodo"
          :quick-add="createTodo"
          :adding="adding"
          @toggle="toggle"
          @update-due="rescheduleReminder"
        />

        <!-- 统计面板视图 -->
        <TodosStatsPanel
          v-else-if="viewMode === 'stats'"
          :todos="filteredTodos"
          :reminders="reminders"
          :assignees="todoAssignees"
          :habits="habits"
          :get-tags="getTodoTags"
          :author-name="authorName"
          :now-ms="nowMs"
        />

        <!-- 双人协作看板视图 -->
        <TodosCollabPanel
          v-else-if="viewMode === 'collab'"
          :todos="filteredTodos"
          :assignees="todoAssignees"
          :collab-map="collabMap"
          :author-name="authorName"
          :can-edit-todo="canEditTodo"
          @update:assignees="updateAssignees"
          @update:collab-map="updateCollabMap"
          @toggle-todo="toggle"
        />

        <!-- 四象限视图 -->
        <section v-else class="quadrant-grid enter" style="--d: 0.22s" aria-label="四象限视图">
          <div
            v-for="quad in QUADRANT_META"
            :key="quad.key"
            class="quadrant-card glass"
            :class="[`is-${quad.key}`, { 'is-drag-over': quadrantDragOverKey === quad.key }]"
            @dragover.prevent="onQuadrantDragOver(quad.key)"
            @drop.prevent="onQuadrantDrop(quad.key)"
          >
            <div class="quadrant-head">
              <div>
                <h2 class="quadrant-title">{{ quad.label }}</h2>
                <p class="quadrant-hint">{{ quad.hint }}</p>
              </div>
              <span class="quadrant-count glass-chip">{{ quadrantGroups[quad.key].length }}</span>
            </div>
            <p v-if="quadrantGroups[quad.key].length === 0" class="quadrant-empty">暂无事项</p>
            <ul v-else class="quadrant-list">
              <li
                v-for="todo in quadrantGroups[quad.key]"
                :key="todo.id"
                class="quadrant-item"
                :class="{ 'is-done': todo.done, 'is-dragging': quadrantDraggingId === todo.id }"
                :draggable="isMine(todo)"
                :style="{ cursor: isMine(todo) ? undefined : 'auto' }"
                @dragstart="isMine(todo) && onQuadrantDragStart(todo.id)"
                @dragend="onQuadrantDragEnd"
              >
                <div class="quadrant-item-main">
                  <button
                    v-if="isMine(todo)"
                    class="check"
                    :class="{ checked: todo.done }"
                    type="button"
                    :disabled="toggling.has(todo.id) || removing.has(todo.id)"
                    :aria-label="(todo.done ? '恢复未完成：' : '标记完成：') + todo.content"
                    @click="toggle(todo.id)"
                  >
                    <span class="check-dot" :class="{ checked: todo.done }">{{ todo.done ? '✓' : '' }}</span>
                  </button>
                  <span v-else class="check-slot" aria-hidden="true">
                    <span class="check-dot is-readonly" :class="{ checked: todo.done }">{{ todo.done ? '✓' : '' }}</span>
                  </span>
                  <span class="todo-content">{{ todo.content }}</span>
                <span v-if="getTodoTags(todo).length" class="todo-tags">
                  <span
                    v-for="tag in getTodoTags(todo)"
                    :key="tag"
                    class="todo-tag"
                    :class="{ 'is-active': selectedTag === tag }"
                  >
                    <button
                      type="button"
                      class="todo-tag-btn"
                      :aria-pressed="selectedTag === tag"
                      @click="selectedTag = selectedTag === tag ? 'all' : tag"
                    >
                      #{{ tag }}
                    </button>
                    <button
                      v-if="getStoredTodoTags(todo.id).includes(tag)"
                      type="button"
                      class="todo-tag-remove"
                      :disabled="!isMine(todo)"
                      :aria-label="`移除标签 #${tag}`"
                      @click="removeTodoTag(todo.id, tag)"
                    >
                      ×
                    </button>
                  </span>
                </span>
                </div>
                <div class="quadrant-item-meta">
                  <span
                    v-if="getDueBadge(todo)"
                    class="due-badge"
                    :class="`is-${getDueBadge(todo)!.tone}`"
                  >
                    {{ getDueBadge(todo)!.label }}
                  </span>
                  <button
                  type="button"
                  class="todo-assignee-btn"
                  :disabled="!isMine(todo)"
                  :data-assignee="getTodoAssignee(todo)"
                  :title="isMine(todo) ? `负责人：${assigneeLabel(getTodoAssignee(todo))}（点击切换认领/指派）` : '仅待办作者可切换负责人'"
                  :aria-label="`切换负责人，当前 ${assigneeLabel(getTodoAssignee(todo))}`"
                  @click="cycleAssignee(todo)"
                >
                  {{ assigneeLabel(getTodoAssignee(todo)) }}
                </button>
                  <select
                    class="quadrant-select"
                    :disabled="!isMine(todo)"
                    :value="getTodoQuadrant(todo)"
                    :aria-label="`调整象限：${todo.content}`"
                    @change="onQuadrantSelectChange(todo.id, $event)"
                  >
                    <option v-for="opt in QUADRANT_META" :key="opt.key" :value="opt.key">
                      {{ opt.label }}
                    </option>
                  </select>
                </div>
              </li>
            </ul>
          </div>
        </section>

        <!-- 习惯打卡 -->
        <section class="group glass enter habit-panel" style="--d: 0.31s" aria-label="习惯打卡">
          <div class="group-head">
            <h2 class="group-title">习惯打卡</h2>
            <span class="habit-progress-badge glass-chip">{{ habitDoneToday }} / {{ habits.length }} 已打卡</span>
          </div>
          <div class="form-row habit-composer">
            <input
              v-model="newHabitName"
              class="field"
              maxlength="20"
              aria-label="新增每日习惯"
              placeholder="新增每日习惯，如：冥想、背单词"
              @keydown.enter="onHabitEnter"
            />
            <button class="btn primary" type="button" :disabled="!newHabitName.trim()" @click="addHabit">添加</button>
          </div>
          <EmptyState v-if="!habits.length" text="还没有习惯，添加一个开始每日打卡吧" />
          <ul v-else class="habit-list">
            <li
              v-for="habit in habits"
              :key="habit.id"
              class="habit-item"
              :class="{ 'is-checked': isHabitCheckedToday(habit) }"
            >
              <button
                class="check-btn"
                type="button"
                :aria-label="isHabitCheckedToday(habit) ? `取消今日打卡：${habit.name}` : `今日打卡：${habit.name}`"
                :aria-pressed="isHabitCheckedToday(habit)"
                @click="toggleHabitToday(habit.id)"
              >
                <span class="check-dot" :class="{ checked: isHabitCheckedToday(habit) }">
                  {{ isHabitCheckedToday(habit) ? '✓' : '' }}
                </span>
              </button>
              <div class="habit-main">
                <div class="habit-title-row">
                  <span class="habit-name">{{ habit.name }}</span>
                  <div class="habit-metrics">
                    <span class="habit-metric">连续 {{ getHabitStreak(habit) }} 天</span>
                    <span class="habit-metric">累计 {{ habit.dates.length }} 次</span>
                  </div>
                </div>
                <div class="habit-dots" :aria-label="`${habit.name} 最近7天打卡记录`">
                  <span
                    v-for="day in habitLast7Days"
                    :key="day.key"
                    class="habit-day-dot"
                    :class="{
                      'is-done': habit.dates.includes(day.key),
                      'is-today': day.isToday,
                    }"
                    :title="`${day.label} ${habit.dates.includes(day.key) ? '已打卡' : '未打卡'}`"
                  />
                </div>
              </div>
              <button
                class="mini danger"
                type="button"
                :aria-label="`删除习惯：${habit.name}`"
                @click="removeHabit(habit.id)"
              >
                删除
              </button>
            </li>
          </ul>
        </section>

        <PageFooter class="enter" style="--d: 0.34s" />
      </template>
    </main>
  </div>
</template>

<style scoped>
.smart-toolbar {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  padding: 0.75rem 1rem;
  border-radius: 12px;
  margin-bottom: 0.9rem;
}

.smart-toolbar-actions,
.batch-bar,
.rule-quick-panel {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.management-filters {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) repeat(3, minmax(112px, 1fr));
  align-items: end;
  gap: 0.65rem;
  padding-top: 0.7rem;
  border-top: 1px solid rgba(255,255,255,.1);
}

.management-filters label { display: grid; min-width: 0; gap: 0.35rem; font-size: 0.78rem; }
.management-filters .field { width: 100%; min-width: 0; }
.management-search { grid-column: span 2; }
.management-count { grid-column: span 2; font-size: 0.8rem; opacity: .9; }
.management-filters > button { justify-self: end; }
@media (max-width: 620px) {
  .management-filters { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .management-search { grid-column: 1 / -1; }
  .management-count { grid-column: 1 / -1; }
  .management-filters > button { justify-self: stretch; }
}

.batch-count {
  font-size: 0.85rem;
  opacity: 0.85;
  margin-right: 0.25rem;
}

.rule-field {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.85rem;
}

.batch-checkbox {
  width: 1rem;
  height: 1rem;
  accent-color: var(--accent, #e86f8c);
  cursor: pointer;
}
.todos-page{min-height:100dvh;position:relative;z-index:1;display:flex;flex-direction:column;padding:4vh 16px calc(12px + env(safe-area-inset-bottom,0px))}
.container,.login,.summary,.stat-chip,.todo-item-wrap,.group,.habit-main,.weekly-report,.weekly-breakdowns,.weekly-list,.todo-list,.habit-list,.quadrant-list,.stats-grid,.quadrant-grid,.weekly-stats,.weekly-stat{display:grid}
.container{width:min(680px,100%);margin:0 auto;flex:1;gap:18px;align-content:start}
.login{width:min(420px,100%);margin:8vh auto 0;padding:36px 32px;gap:14px;text-align:center}
.login-title{font-size:24px;color:var(--text-strong)}
.login-sub,.page-sub,.stat-label,.notify-state,.habit-metrics,.weekly-range,.weekly-sub,.weekly-empty,.weekly-stat-label{font-size:12.5px;color:rgba(255,255,255,.82)}
.todos-page :deep(button:focus-visible),.todos-page :deep(a:focus-visible),.todos-page :deep(input:focus-visible),.todos-page :deep(select:focus-visible),.todos-page :deep(textarea:focus-visible){outline:2px solid #a5b4fc;outline-offset:2px}
@media (max-width:640px){.todos-page :deep(button),.todos-page :deep(.filter-pill),.todos-page :deep(.notify-btn),.todos-page :deep(.pomo-btn),.todos-page :deep(.mini),.todos-page :deep(.btn){min-height:44px;min-width:44px}}
.login-sub{margin-bottom:6px}
.page-sub{margin-top:4px}
.page-header,.header-actions,.summary-meta,.author-breakdown,.todo-item,.habit-item,.habit-title-row,.habit-metrics,.habit-dots,.summary-controls,.quadrant-item-main,.quadrant-item-meta,.weekly-head,.weekly-actions,.weekly-chips,.weekly-title-group,.group-head,.pomo-bar,.pomo-main,.pomo-actions,.filter-pills,.todo-tags{display:flex;align-items:center}
.page-header,.summary-meta,.habit-title-row,.summary-controls,.weekly-head,.group-head,.pomo-bar{justify-content:space-between;flex-wrap:wrap;gap:8px}
.page-title{font-size:30px;font-weight:700;background:linear-gradient(120deg,#a5b4fc,#e879f9 60%,#f472b6);-webkit-background-clip:text;background-clip:text;color:transparent}
.header-actions,.pomo-main,.pomo-actions,.habit-metrics{gap:8px}
.identity-badge,.todo-author,.breakdown-chip,.priority-badge,.due-badge,.habit-progress-badge,.quadrant-count,.todo-tag,.todo-assignee-btn,.filter-pill,.notify-btn,.pomo-btn{border-radius:999px}
.identity-badge,.todo-author,.breakdown-chip,.priority-badge,.due-badge,.habit-progress-badge{font-weight:600}
.identity-badge,.todo-author,.priority-badge,.due-badge,.btn,.mini{flex-shrink:0}
.identity-badge,.todo-author,.breakdown-chip,.notify-btn{background:rgba(129,140,248,.15);color:#c7d2fe;border:1px solid rgba(129,140,248,.28);padding:2px 9px;font-size:12px}
.identity-badge[data-author='lixq'],.todo-author[data-author='lixq'],.breakdown-chip[data-author='lixq']{background:rgba(244,114,182,.15);color:#fbcfe8;border-color:rgba(244,114,182,.28)}
.summary,.weekly-report{padding:16px 20px;gap:10px}
.progress-head{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:6px 12px;font-size:13px;color:var(--text-strong);font-weight:600}
.progress-stats,.stat-val,.pomo-clock,.breakdown-chip{font-variant-numeric:tabular-nums}
.progress-stats{font-size:12.5px;font-weight:500;color:var(--text-normal)}
.progress-track{height:7px;border-radius:999px;background:rgba(255,255,255,.08);overflow:hidden}
.progress-fill{height:100%;border-radius:inherit;background:linear-gradient(90deg,#818cf8,#e879f9 60%,#f472b6);transition:width .45s var(--ease-soft)}
.stats-grid{grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.stat-chip,.weekly-stat{padding:9px 10px;border-radius:12px;gap:2px;text-align:center}
.stat-val,.weekly-stat-num{font-size:16px;font-weight:700;color:var(--text-strong)}
.pomo-bar{padding:8px 12px;border-radius:12px;font-size:12.5px}
.pomo-target,.quadrant-select{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);border-radius:8px;color:inherit;font-size:12px;padding:3px 8px}
.author-breakdown,.filter-pills,.weekly-actions,.weekly-chips,.todo-tags{flex-wrap:wrap;gap:6px}
.notify-btn,.pomo-btn{min-height:30px;padding:0 10px;cursor:pointer}
.pomo-btn,.todo-assignee-btn,.todo-tag{border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:var(--text-normal);font-size:12px;padding:2px 8px}
.priority-badge,.due-badge{padding:2px 8px;font-size:11.5px}
.priority-badge[data-priority='medium'],.due-badge.is-today{background:rgba(251,191,36,.16);color:#fde68a;border:1px solid rgba(251,191,36,.3)}
.priority-badge[data-priority='high'],.due-badge.is-overdue{background:rgba(244,63,94,.18);color:#fecdd3;border:1px solid rgba(244,63,94,.35)}
.due-badge.is-soon{background:rgba(56,189,248,.15);color:#bae6fd;border:1px solid rgba(56,189,248,.3)}
.due-badge.is-scheduled{background:rgba(255,255,255,.08);color:rgba(255,255,255,.8);border:1px solid rgba(255,255,255,.16)}
.todo-item-wrap{gap:6px}
.reminder-editor{padding:10px 12px;border-radius:var(--radius-chip);background:rgba(2,6,23,.28);border:1px solid rgba(255,255,255,.1)}
.reminder-editor .field.is-compact{min-width:0;flex:1 1 160px}
.filter-pill{min-height:34px;padding:0 12px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:var(--text-normal);font-size:12.5px;cursor:pointer}
.filter-pill[aria-pressed='true'],.todo-tag.is-active{background:rgba(244,114,182,.18);border-color:rgba(244,114,182,.5);color:#fff;font-weight:600}
.composer{padding:18px 20px}
.composer .form-row .field{min-width:0}
.field,.btn{min-height:44px;border-radius:12px;color:var(--text-strong)}
.field{padding:10px 14px;border:1px solid rgba(255,255,255,.12);background:rgba(2,6,23,.25)}
.field::placeholder{color:rgba(255,255,255,.56)}
.field:focus-visible{outline:2px solid var(--accent);border-color:var(--accent)}
.btn{padding:9px 18px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);cursor:pointer}
.btn.primary{background:linear-gradient(145deg,#818cf8,#6366f1 55%,#d946ef);border-color:rgba(255,255,255,.25);color:#fff;font-weight:600}
.btn.ghost{font-size:13px;padding:8px 14px}
.error{color:#fca5a5;font-size:13px}
.group{padding:20px 24px;gap:12px;align-content:start}
.group-title{font-size:13.5px;font-weight:600;color:rgba(255,255,255,.72)}
.todo-list,.habit-list,.quadrant-list{list-style:none;margin:0;padding:0;gap:8px}
.todo-item,.habit-item,.quadrant-item{gap:8px;padding:9px 12px;border-radius:var(--radius-chip);background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)}
.todo-item.is-done .todo-content,.quadrant-item.is-done .todo-content{color:rgba(255,255,255,.6);text-decoration:line-through}
.check,.check-slot,.check-btn,.check-dot{display:grid;place-items:center}
.check,.check-slot,.check-btn{width:44px;height:44px;margin:-6px 0 -6px -8px;flex-shrink:0;padding:0;border:0;background:none;cursor:pointer}
.check-dot{width:22px;height:22px;border-radius:50%;border:2px solid rgba(255,255,255,.34);color:#fff;font-size:12px}
.check-dot.checked{background:linear-gradient(145deg,#818cf8,#ec4899);border-color:transparent}
.check-dot.is-readonly{border-style:dashed;opacity:.5}
.todo-content,.habit-name{flex:1;min-width:0;font-size:14.5px;color:var(--text-strong);overflow-wrap:anywhere}
.mini{min-width:44px;min-height:44px;padding:0 8px;margin:-6px -6px -6px 0;border:0;background:none;font-size:12.5px;color:rgba(255,255,255,.68);cursor:pointer}
.mini:hover{color:var(--text-strong)}
.mini.danger:hover{color:#fca5a5}
.todo-item[draggable='true'],.quadrant-item{cursor:grab}
.todo-item.is-dragging{opacity:.45}
.todo-item.is-drag-over,.quadrant-card.is-drag-over{outline:1px dashed rgba(244,114,182,.6)}
.habit-progress-badge,.quadrant-count{padding:3px 9px;font-size:12px}
.habit-item.is-checked{background:rgba(99,102,241,.1);border-color:rgba(165,180,252,.24)}
.habit-main{flex:1;min-width:0;gap:6px}
.habit-dots{gap:5px}
.habit-day-dot{width:8px;height:8px;border-radius:999px;background:rgba(255,255,255,.14)}
.habit-day-dot.is-done{background:linear-gradient(135deg,#a5b4fc,#f472b6)}
.habit-day-dot.is-today{box-shadow:0 0 0 2px rgba(255,255,255,.28)}
.quadrant-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.quadrant-card{padding:16px;display:flex;flex-direction:column;gap:10px;min-height:180px}
.quadrant-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.quadrant-title{margin:0;font-size:15px}
.quadrant-hint,.quadrant-empty{margin:4px 0 0;font-size:12px;opacity:.65}
.quadrant-item{flex-direction:column;align-items:stretch}
.quadrant-item-main,.quadrant-item-meta{gap:8px;min-width:0}
.quadrant-item-meta{justify-content:flex-end;flex-wrap:wrap}
.todo-tag{display:inline-flex;align-items:center;gap:4px}
.todo-tag-btn,.todo-tag-remove{background:none;border:0;color:inherit;font:inherit;padding:0;cursor:pointer}
.tag-editor{padding:6px 0 4px 28px}
.weekly-stats{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.weekly-stat{background:rgba(255,255,255,.04)}
.weekly-list{margin:4px 0 0;padding-left:18px;font-size:13px;gap:4px}
.todo-assignee-btn{cursor:pointer}
.todo-assignee-btn[data-assignee='shared'],.weekly-copy{border-color:rgba(236,72,153,.42);background:rgba(236,72,153,.14)}
.overdue-banner{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;border-radius:12px;border:1px solid rgba(244,63,94,.42);background:rgba(244,63,94,.14);color:#fecdd3;font-size:13px;flex-wrap:wrap}
.overdue-banner-text{font-weight:500}
@media (max-width:640px){.login{padding:28px 20px}.summary,.composer,.group{padding-inline:16px}.stats-grid,.quadrant-grid{grid-template-columns:minmax(0,1fr)}.todo-item{flex-wrap:wrap}.todo-content{flex-basis:calc(100% - 44px)}.mini{margin-left:auto}}
</style>
