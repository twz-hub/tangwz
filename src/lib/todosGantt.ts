import type { CoupleTodo } from '@/lib/api'

export type TodoGanttPriority = 'normal' | 'medium' | 'high'
export type TodoGanttStatus = 'done' | 'overdue' | 'active' | 'upcoming'

export interface TodoGanttSchedule {
  startDate?: string
  endDate?: string
}

export interface TodoGanttDay {
  dateKey: string
  label: string
  weekday: string
  isToday: boolean
  isWeekend: boolean
}

export interface TodoGanttRow {
  todo: CoupleTodo
  startDate: string
  endDate: string
  startOffsetDays: number
  durationDays: number
  leftPct: number
  widthPct: number
  inWindow: boolean
  status: TodoGanttStatus
  assignee: string
  priority: TodoGanttPriority
}

export interface TodosGanttSummary {
  total: number
  scheduledCount: number
  overdueCount: number
  doneCount: number
  todayPct: number
}

export interface TodosGanttModel {
  days: TodoGanttDay[]
  rows: TodoGanttRow[]
  summary: TodosGanttSummary
  total: number
  scheduledCount: number
  overdueCount: number
  doneCount: number
  todayPct: number
  windowStartDate: string
  windowEndDate: string
  todayDate: string
}

export interface BuildTodosGanttOptions {
  windowDays?: 7 | 14 | 30
  offsetDays?: number
  nowMs?: number
  reminders?: Record<string, { dueAt?: string; priority?: TodoGanttPriority }>
  schedules?: Record<string, TodoGanttSchedule>
  getAssignee?: (todo: CoupleTodo) => string
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'] as const
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/

function createLocalDate(year: number, monthIndex: number, day: number): Date {
  const date = new Date(0)
  date.setFullYear(year, monthIndex, day)
  date.setHours(0, 0, 0, 0)
  return date
}

function utcDayIndex(date: Date): number {
  const utcDate = new Date(0)
  utcDate.setUTCFullYear(date.getFullYear(), date.getMonth(), date.getDate())
  return utcDate.getTime() / 86_400_000
}

export function formatLocalDateKey(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, '0')
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function parseLocalDateKey(dateKey: string): Date | null {
  if (!DATE_KEY_RE.test(dateKey)) return null
  const [yStr, mStr, dStr] = dateKey.split('-')
  const y = Number(yStr)
  const m = Number(mStr)
  const d = Number(dStr)
  const date = createLocalDate(y, m - 1, d)
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== y ||
    date.getMonth() !== m - 1 ||
    date.getDate() !== d
  ) {
    return null
  }
  return date
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const parsed = parseLocalDateKey(dateKey)
  if (!parsed) return dateKey
  const shifted = createLocalDate(parsed.getFullYear(), parsed.getMonth(), parsed.getDate() + deltaDays)
  const year = shifted.getFullYear()
  return year >= 0 && year <= 9999 ? formatLocalDateKey(shifted) : dateKey
}

export function diffDaysBetweenKeys(fromKey: string, toKey: string): number {
  const a = parseLocalDateKey(fromKey)
  const b = parseLocalDateKey(toKey)
  if (!a || !b) return 0
  return utcDayIndex(b) - utcDayIndex(a)
}

function creationDateKey(timestamp: number): string | null {
  if (!Number.isFinite(timestamp)) return null
  const date = new Date(timestamp > 0 && timestamp < 1e12 ? timestamp * 1000 : timestamp)
  return Number.isFinite(date.getTime()) ? formatLocalDateKey(date) : null
}

function extractDateKeyFromRaw(raw: string | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null
  const trimmed = raw.trim()
  const head = trimmed.slice(0, 10)
  if (DATE_KEY_RE.test(head)) return parseLocalDateKey(head) ? head : null
  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) return null
  return formatLocalDateKey(parsed)
}

export function buildTodosGanttModel(
  todos: readonly CoupleTodo[],
  options: BuildTodosGanttOptions = {},
): TodosGanttModel {
  const windowDays = options.windowDays === 7 || options.windowDays === 30 ? options.windowDays : 14
  const offsetDays = typeof options.offsetDays === 'number' && Number.isFinite(options.offsetDays)
    ? Math.trunc(options.offsetDays)
    : -2
  const nowMs = typeof options.nowMs === 'number' && Number.isFinite(options.nowMs)
    ? options.nowMs
    : Date.now()
  const reminders = options.reminders ?? {}
  const schedules = options.schedules ?? {}
  const getAssignee = options.getAssignee ?? ((todo: CoupleTodo) => todo.author || 'tangwz')

  const nowDate = new Date(nowMs)
  const todayBase = createLocalDate(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate())
  const todayDate = formatLocalDateKey(todayBase)

  const windowStartObj = createLocalDate(
    todayBase.getFullYear(),
    todayBase.getMonth(),
    todayBase.getDate() + offsetDays,
  )
  const windowStartDate = formatLocalDateKey(windowStartObj)
  const days: TodoGanttDay[] = []

  for (let i = 0; i < windowDays; i++) {
    const d = createLocalDate(windowStartObj.getFullYear(), windowStartObj.getMonth(), windowStartObj.getDate() + i)
    const dateKey = formatLocalDateKey(d)
    const dayOfWeek = d.getDay()
    days.push({
      dateKey,
      label: `${d.getMonth() + 1}/${d.getDate()}`,
      weekday: WEEKDAYS[dayOfWeek] ?? '',
      isToday: dateKey === todayDate,
      isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
    })
  }

  const windowEndDate = days[days.length - 1]?.dateKey ?? windowStartDate
  const todayOffsetInWindow = diffDaysBetweenKeys(windowStartDate, todayDate)
  const todayPct = todayOffsetInWindow >= 0 && todayOffsetInWindow < windowDays
    ? Number((((todayOffsetInWindow + 0.5) / windowDays) * 100).toFixed(2))
    : -1

  const minWidthPct = Number((100 / windowDays).toFixed(2))
  const rows: TodoGanttRow[] = []
  let scheduledCount = 0
  let overdueCount = 0
  let doneCount = 0

  for (const todo of todos) {
    const key = String(todo.id)
    const schedule = schedules[key]
    const reminder = reminders[key]
    const priority: TodoGanttPriority =
      reminder?.priority === 'high' || reminder?.priority === 'medium'
        ? reminder.priority
        : 'normal'

    const scheduledStart = extractDateKeyFromRaw(schedule?.startDate)
    const rawStart = scheduledStart ?? creationDateKey(todo.created_at) ?? todayDate
    const rawDue = extractDateKeyFromRaw(schedule?.endDate) ?? extractDateKeyFromRaw(reminder?.dueAt)
    const rawEnd = rawDue ?? addDaysToDateKey(rawStart, 2)

    let startDate = rawStart
    let endDate = rawEnd
    if (diffDaysBetweenKeys(startDate, endDate) < 0) {
      const tmp = startDate
      startDate = endDate
      endDate = tmp
    }

    if (scheduledStart || rawDue) {
      scheduledCount += 1
    }

    const startOffsetDays = diffDaysBetweenKeys(windowStartDate, startDate)
    const durationDays = Math.max(1, diffDaysBetweenKeys(startDate, endDate) + 1)
    const endOffsetExclusive = startOffsetDays + durationDays

    const inWindow = endOffsetExclusive > 0 && startOffsetDays < windowDays
    let leftPct = 0
    let widthPct = minWidthPct

    if (inWindow) {
      const clampedStart = Math.max(0, Math.min(windowDays - 1, startOffsetDays))
      const clampedEnd = Math.max(clampedStart + 1, Math.min(windowDays, endOffsetExclusive))
      leftPct = Number(((clampedStart / windowDays) * 100).toFixed(2))
      const rawWidth = ((clampedEnd - clampedStart) / windowDays) * 100
      widthPct = Number(Math.min(100 - leftPct, Math.max(minWidthPct, rawWidth)).toFixed(2))
    } else if (endOffsetExclusive <= 0) {
      leftPct = 0
      widthPct = minWidthPct
    } else {
      leftPct = Number((100 - minWidthPct).toFixed(2))
      widthPct = minWidthPct
    }

    let status: TodoGanttStatus
    if (todo.done) {
      status = 'done'
      doneCount += 1
    } else if (diffDaysBetweenKeys(endDate, todayDate) > 0) {
      status = 'overdue'
      overdueCount += 1
    } else if (diffDaysBetweenKeys(startDate, todayDate) < 0) {
      status = 'upcoming'
    } else {
      status = 'active'
    }

    rows.push({
      todo,
      startDate,
      endDate,
      startOffsetDays,
      durationDays,
      leftPct,
      widthPct,
      inWindow,
      status,
      assignee: getAssignee(todo),
      priority,
    })
  }

  const summary: TodosGanttSummary = {
    total: todos.length,
    scheduledCount,
    overdueCount,
    doneCount,
    todayPct,
  }

  return {
    days,
    rows,
    summary,
    ...summary,
    windowStartDate,
    windowEndDate,
    todayDate,
  }
}
