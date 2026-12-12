export type TodoPriority = 'normal' | 'medium' | 'high'
export type TodoRepeatRule = 'none' | 'daily' | 'weekly' | 'monthly'

export interface TodoReminderConfig {
  dueAt?: string
  priority?: TodoPriority
  notified?: boolean
  repeat?: TodoRepeatRule
  snoozedUntil?: string
  note?: string
}

export type TodoReminderMap = Record<string, TodoReminderConfig>

export type ReminderBucket = 'overdue' | 'today' | 'upcoming' | 'snoozed' | 'unscheduled'

export interface EnrichedTodoReminderItem {
  id: number
  content: string
  author: string
  done: boolean
  dueAt: string | null
  dueMs: number | null
  priority: TodoPriority
  repeat: TodoRepeatRule
  bucket: ReminderBucket
  remainingLabel: string
  urgencyScore: number
}

export interface ReminderSummary {
  overdueCount: number
  todayCount: number
  upcomingCount: number
  snoozedCount: number
  highPriorityPending: number
  totalScheduled: number
}

export function formatLocalDateTimeInput(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  return `${y}-${m}-${d}T${hh}:${mm}`
}

function parseDueMs(raw?: string): number | null {
  if (!raw || typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  const ms = new Date(trimmed).getTime()
  return Number.isNaN(ms) ? null : ms
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function localDayDiff(fromMs: number, toMs: number): number {
  const a = new Date(fromMs)
  const b = new Date(toMs)
  const startA = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime()
  const startB = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime()
  return Math.round((startB - startA) / 86_400_000)
}

export function computeReminderBucket(
  todo: { id: number; done: boolean },
  rem: TodoReminderConfig | undefined,
  nowMs: number,
): ReminderBucket {
  if (todo.done || !rem) return 'unscheduled'
  const snoozedMs = parseDueMs(rem.snoozedUntil)
  if (snoozedMs !== null && snoozedMs > nowMs) {
    return 'snoozed'
  }
  const dueMs = parseDueMs(rem.dueAt)
  if (dueMs === null) return 'unscheduled'
  if (dueMs < nowMs) return 'overdue'
  if (isSameLocalDay(new Date(dueMs), new Date(nowMs))) return 'today'
  return 'upcoming'
}

export function formatRemainingTime(dueMs: number, nowMs: number): string {
  if (!Number.isFinite(dueMs)) return '未设时间'
  const diffMs = dueMs - nowMs
  const absMinutes = Math.max(1, Math.round(Math.abs(diffMs) / 60_000))

  if (diffMs < 0) {
    if (absMinutes < 60) return `逾期 ${absMinutes} 分钟`
    const absHours = Math.round(absMinutes / 60)
    if (absHours < 24) return `逾期 ${absHours} 小时`
    const absDays = Math.max(1, Math.round(absHours / 24))
    return `逾期 ${absDays} 天`
  }

  if (absMinutes < 60) {
    return `${absMinutes} 分钟后`
  }

  const dueDate = new Date(dueMs)
  const nowDate = new Date(nowMs)
  const hh = String(dueDate.getHours()).padStart(2, '0')
  const mm = String(dueDate.getMinutes()).padStart(2, '0')

  if (isSameLocalDay(dueDate, nowDate)) {
    const hours = Math.round(absMinutes / 60)
    return hours <= 6 ? `${hours} 小时后` : `今日 ${hh}:${mm}`
  }

  const dayDiff = localDayDiff(nowMs, dueMs)
  if (dayDiff === 1) {
    return `明天 ${hh}:${mm}`
  }
  if (dayDiff > 1 && dayDiff <= 7) {
    return `${dayDiff} 天后`
  }

  const month = String(dueDate.getMonth() + 1).padStart(2, '0')
  const day = String(dueDate.getDate()).padStart(2, '0')
  return `${month}/${day} ${hh}:${mm}`
}

function normalizePriority(p?: string): TodoPriority {
  if (p === 'high' || p === 'medium') return p
  return 'normal'
}

function normalizeRepeat(r?: string): TodoRepeatRule {
  if (r === 'daily' || r === 'weekly' || r === 'monthly') return r
  return 'none'
}

function computeUrgencyScore(
  bucket: ReminderBucket,
  priority: TodoPriority,
  dueMs: number | null,
  nowMs: number,
): number {
  const bucketBase: Record<ReminderBucket, number> = {
    overdue: 400,
    today: 300,
    upcoming: 200,
    snoozed: 150,
    unscheduled: 50,
  }
  const priorityBonus: Record<TodoPriority, number> = {
    high: 60,
    medium: 30,
    normal: 0,
  }
  let timeBonus = 0
  if (dueMs !== null) {
    const hoursUntil = (dueMs - nowMs) / 3_600_000
    timeBonus = Math.max(-40, Math.min(40, Math.round(24 - hoursUntil)))
  }
  return bucketBase[bucket] + priorityBonus[priority] + timeBonus
}

export function buildReminderCenterModel(
  todos: Array<{ id: number; content: string; author: string; done: boolean }>,
  reminders: TodoReminderMap,
  nowMs: number,
  filter?: { bucket?: 'all' | ReminderBucket; priority?: 'all' | TodoPriority },
): { items: EnrichedTodoReminderItem[]; summary: ReminderSummary } {
  const summary: ReminderSummary = {
    overdueCount: 0,
    todayCount: 0,
    upcomingCount: 0,
    snoozedCount: 0,
    highPriorityPending: 0,
    totalScheduled: 0,
  }

  const allItems: EnrichedTodoReminderItem[] = []

  for (const todo of todos) {
    if (todo.done) continue
    const rem = reminders[String(todo.id)]
    const priority = normalizePriority(rem?.priority)
    const repeat = normalizeRepeat(rem?.repeat)
    const effectiveRawDue = rem?.snoozedUntil && parseDueMs(rem.snoozedUntil) !== null && parseDueMs(rem.snoozedUntil)! > nowMs
      ? rem.snoozedUntil
      : rem?.dueAt
    const dueMs = parseDueMs(effectiveRawDue)
    const dueAt = dueMs !== null && effectiveRawDue ? effectiveRawDue.trim() : null
    const bucket = computeReminderBucket(todo, rem, nowMs)

    if (priority === 'high') summary.highPriorityPending += 1
    if (bucket === 'overdue') {
      summary.overdueCount += 1
      summary.totalScheduled += 1
    } else if (bucket === 'today') {
      summary.todayCount += 1
      summary.totalScheduled += 1
    } else if (bucket === 'upcoming') {
      summary.upcomingCount += 1
      summary.totalScheduled += 1
    } else if (bucket === 'snoozed') {
      summary.snoozedCount += 1
      summary.totalScheduled += 1
    }

    const remainingLabel = dueMs !== null ? formatRemainingTime(dueMs, nowMs) : '未设时间'
    const urgencyScore = computeUrgencyScore(bucket, priority, dueMs, nowMs)

    allItems.push({
      id: todo.id,
      content: todo.content,
      author: todo.author,
      done: todo.done,
      dueAt,
      dueMs,
      priority,
      repeat,
      bucket,
      remainingLabel,
      urgencyScore,
    })
  }

  const bucketFilter = filter?.bucket ?? 'all'
  const priorityFilter = filter?.priority ?? 'all'

  const filtered = allItems.filter((item) => {
    if (priorityFilter !== 'all' && item.priority !== priorityFilter) return false
    if (bucketFilter === 'all') {
      return item.bucket !== 'unscheduled' || item.priority !== 'normal' || item.repeat !== 'none'
    }
    return item.bucket === bucketFilter
  })

  filtered.sort((a, b) => {
    if (b.urgencyScore !== a.urgencyScore) return b.urgencyScore - a.urgencyScore
    if (a.dueMs !== null && b.dueMs !== null && a.dueMs !== b.dueMs) return a.dueMs - b.dueMs
    return a.id - b.id
  })

  return { items: filtered, summary }
}

export function computeSnoozedDueAt(
  nowMs: number,
  preset: '1h' | '3h' | 'tomorrow9' | 'nextMon9',
): string {
  const base = new Date(nowMs)
  if (preset === '1h') {
    return formatLocalDateTimeInput(new Date(nowMs + 60 * 60 * 1000))
  }
  if (preset === '3h') {
    return formatLocalDateTimeInput(new Date(nowMs + 3 * 60 * 60 * 1000))
  }
  if (preset === 'tomorrow9') {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1, 9, 0, 0, 0)
    return formatLocalDateTimeInput(d)
  }
  const day = base.getDay()
  const daysUntilNextMon = day === 0 ? 1 : 8 - day
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + daysUntilNextMon, 9, 0, 0, 0)
  return formatLocalDateTimeInput(d)
}

export function computeNextRepeatDueAt(
  currentDueAt: string,
  repeat: TodoRepeatRule,
): string | null {
  if (repeat === 'none') return null
  const ms = parseDueMs(currentDueAt)
  const base = ms !== null ? new Date(ms) : new Date()
  if (repeat === 'daily') {
    const next = new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate() + 1,
      base.getHours(),
      base.getMinutes(),
      0,
      0,
    )
    return formatLocalDateTimeInput(next)
  }
  if (repeat === 'weekly') {
    const next = new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate() + 7,
      base.getHours(),
      base.getMinutes(),
      0,
      0,
    )
    return formatLocalDateTimeInput(next)
  }
  const targetYear = base.getFullYear()
  const targetMonth = base.getMonth() + 1
  const origDay = base.getDate()
  const maxDayInNextMonth = new Date(targetYear, targetMonth + 1, 0).getDate()
  const clampedDay = Math.min(origDay, maxDayInNextMonth)
  const next = new Date(
    targetYear,
    targetMonth,
    clampedDay,
    base.getHours(),
    base.getMinutes(),
    0,
    0,
  )
  return formatLocalDateTimeInput(next)
}
