export type TodoPriority = 'normal' | 'medium' | 'high'
export type ReminderPriority = TodoPriority

export type TodoRepeatRule = 'none' | 'daily' | 'weekly' | 'monthly'
export type ReminderRepeat = TodoRepeatRule

export interface TodoReminderConfig {
  dueAt?: string
  priority?: TodoPriority
  notified?: boolean
  repeat?: TodoRepeatRule
  snoozedUntil?: string
  note?: string
  leadMinutes?: number
  snoozeCount?: number
  category?: string
}

export type TodoReminderMeta = TodoReminderConfig

export type TodoReminderMap = Record<string, TodoReminderConfig>

export type ReminderBucket = 'overdue' | 'today' | 'upcoming' | 'snoozed' | 'unscheduled'

export interface TodoItemInput {
  id: number
  content: string
  author: string
  done: boolean
  created_at?: number
}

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
  isDueSoon: boolean
  snoozeCount: number
  leadMinutes: number
  note?: string
  category?: string
}

export type ReminderCenterItem = EnrichedTodoReminderItem

export interface ReminderSummary {
  overdueCount: number
  todayCount: number
  upcomingCount: number
  snoozedCount: number
  highPriorityPending: number
  totalScheduled: number
  dueSoonCount: number
  recurringCount: number
  unscheduledCount: number
}

export type ReminderCenterSummary = ReminderSummary

export interface ReminderCenterModel {
  items: EnrichedTodoReminderItem[]
  summary: ReminderSummary
}

export const REMINDERS_STORAGE_KEY = 'tangwz:todo-reminders'
export const QUIET_HOURS_STORAGE_KEY = 'tangwz:todo-quiet-hours'

export function loadTodoReminders(rawInput?: string | null): Record<string, TodoReminderMeta> {
  try {
    const raw =
      rawInput !== undefined
        ? rawInput
        : typeof localStorage !== 'undefined'
          ? localStorage.getItem(REMINDERS_STORAGE_KEY)
          : null
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return parsed as Record<string, TodoReminderMeta>
  } catch {
    return {}
  }
}

export function saveTodoReminders(reminders: Record<string, TodoReminderMeta>): string {
  const serialized = JSON.stringify(reminders)
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(REMINDERS_STORAGE_KEY, serialized)
    }
  } catch {
    // 忽略受限存储环境
  }
  return serialized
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

export const formatRelativeDueLabel = formatRemainingTime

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
  filter?: {
    bucket?: 'all' | ReminderBucket
    priority?: 'all' | TodoPriority
    keyword?: string
    sortMode?: ReminderSortMode
  },
): ReminderCenterModel {
  const summary: ReminderSummary = {
    overdueCount: 0,
    todayCount: 0,
    upcomingCount: 0,
    snoozedCount: 0,
    highPriorityPending: 0,
    totalScheduled: 0,
    dueSoonCount: 0,
    recurringCount: 0,
    unscheduledCount: 0,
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
    const leadMinutes =
      typeof rem?.leadMinutes === 'number' && Number.isFinite(rem.leadMinutes) && rem.leadMinutes >= 0
        ? rem.leadMinutes
        : 0
    const snoozeCount =
      typeof rem?.snoozeCount === 'number' && Number.isFinite(rem.snoozeCount) && rem.snoozeCount > 0
        ? Math.floor(rem.snoozeCount)
        : 0
    const effectiveLeadWindow = (leadMinutes > 0 ? leadMinutes : 30) * 60_000
    const isDueSoon =
      !todo.done &&
      bucket !== 'overdue' &&
      dueMs !== null &&
      dueMs >= nowMs &&
      dueMs - nowMs <= effectiveLeadWindow

    if (priority === 'high') summary.highPriorityPending += 1
    if (repeat !== 'none') summary.recurringCount += 1
    if (isDueSoon) summary.dueSoonCount += 1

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
    } else {
      summary.unscheduledCount += 1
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
      isDueSoon,
      snoozeCount,
      leadMinutes,
      note: rem?.note,
      category: rem?.category,
    })
  }

  const bucketFilter = filter?.bucket ?? 'all'
  const priorityFilter = filter?.priority ?? 'all'
  const keyword = (filter?.keyword ?? '').trim().toLowerCase()

  const filtered = allItems.filter((item) => {
    if (priorityFilter !== 'all' && item.priority !== priorityFilter) return false
    if (keyword) {
      const haystack = `${item.content} ${item.note ?? ''} ${item.category ?? ''}`.toLowerCase()
      if (!haystack.includes(keyword)) return false
    }
    if (bucketFilter === 'all') {
      return item.bucket !== 'unscheduled' || item.priority !== 'normal' || item.repeat !== 'none'
    }
    return item.bucket === bucketFilter
  })

  const sorted = sortReminderCenterItems(filtered, filter?.sortMode ?? 'urgency')

  return { items: sorted, summary }
}

export type ReminderSortMode = 'urgency' | 'dueAsc' | 'priorityDesc'

export function sortReminderCenterItems(
  items: ReminderCenterItem[],
  mode: ReminderSortMode,
): ReminderCenterItem[] {
  const priorityRank: Record<TodoPriority, number> = {
    high: 3,
    medium: 2,
    normal: 1,
  }
  return [...items].sort((a, b) => {
    if (mode === 'dueAsc') {
      if (a.dueMs !== null && b.dueMs !== null && a.dueMs !== b.dueMs) return a.dueMs - b.dueMs
      if (a.dueMs !== null && b.dueMs === null) return -1
      if (a.dueMs === null && b.dueMs !== null) return 1
      if (b.urgencyScore !== a.urgencyScore) return b.urgencyScore - a.urgencyScore
      return a.id - b.id
    }
    if (mode === 'priorityDesc') {
      const pa = priorityRank[a.priority]
      const pb = priorityRank[b.priority]
      if (pb !== pa) return pb - pa
      if (a.dueMs !== null && b.dueMs !== null && a.dueMs !== b.dueMs) return a.dueMs - b.dueMs
      if (b.urgencyScore !== a.urgencyScore) return b.urgencyScore - a.urgencyScore
      return a.id - b.id
    }
    if (b.urgencyScore !== a.urgencyScore) return b.urgencyScore - a.urgencyScore
    if (a.dueMs !== null && b.dueMs !== null && a.dueMs !== b.dueMs) return a.dueMs - b.dueMs
    return a.id - b.id
  })
}

export function computeSnoozedDueAt(
  nowOrDue: number | string,
  preset: '1h' | '3h' | 'tomorrow9' | 'tomorrow9am' | 'nextMon9',
  fallbackNowMs?: number,
): string {
  const nowMs =
    typeof nowOrDue === 'number'
      ? nowOrDue
      : typeof fallbackNowMs === 'number'
        ? fallbackNowMs
        : parseDueMs(nowOrDue) ?? Date.now()
  const base = new Date(nowMs)
  if (preset === '1h') {
    return formatLocalDateTimeInput(new Date(nowMs + 60 * 60 * 1000))
  }
  if (preset === '3h') {
    return formatLocalDateTimeInput(new Date(nowMs + 3 * 60 * 60 * 1000))
  }
  if (preset === 'tomorrow9' || preset === 'tomorrow9am') {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1, 9, 0, 0, 0)
    return formatLocalDateTimeInput(d)
  }
  const day = base.getDay()
  const daysUntilNextMon = day === 0 ? 1 : 8 - day
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + daysUntilNextMon, 9, 0, 0, 0)
  return formatLocalDateTimeInput(d)
}

export interface SmartReminderPreset {
  id: string
  label: string
  computeDueAt: (nowMs?: number) => string
  priority: ReminderPriority
  repeat: ReminderRepeat
}

export const SMART_REMINDER_PRESETS: SmartReminderPreset[] = [
  {
    id: 'tonight_20',
    label: '今晚 20:00',
    priority: 'normal',
    repeat: 'none',
    computeDueAt: (nowMs = Date.now()) => {
      const base = new Date(nowMs)
      const target = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 20, 0, 0, 0)
      if (target.getTime() <= nowMs) {
        target.setDate(target.getDate() + 1)
      }
      return formatLocalDateTimeInput(target)
    },
  },
  {
    id: 'tomorrow_09',
    label: '明早 09:00',
    priority: 'medium',
    repeat: 'none',
    computeDueAt: (nowMs = Date.now()) => {
      const base = new Date(nowMs)
      const target = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1, 9, 0, 0, 0)
      return formatLocalDateTimeInput(target)
    },
  },
  {
    id: 'weekend_10',
    label: '本周六 10:00',
    priority: 'normal',
    repeat: 'none',
    computeDueAt: (nowMs = Date.now()) => {
      const base = new Date(nowMs)
      const day = base.getDay()
      const daysUntilSat = day === 6 ? (base.getHours() >= 10 ? 7 : 0) : (6 - day + 7) % 7
      const target = new Date(base.getFullYear(), base.getMonth(), base.getDate() + daysUntilSat, 10, 0, 0, 0)
      return formatLocalDateTimeInput(target)
    },
  },
  {
    id: 'next_week_09',
    label: '下周一 09:00',
    priority: 'medium',
    repeat: 'none',
    computeDueAt: (nowMs = Date.now()) => {
      const base = new Date(nowMs)
      const day = base.getDay()
      const daysUntilMon = day === 0 ? 1 : 8 - day
      const target = new Date(base.getFullYear(), base.getMonth(), base.getDate() + daysUntilMon, 9, 0, 0, 0)
      return formatLocalDateTimeInput(target)
    },
  },
]

export function computePresetDueAt(presetId: string, nowMs: number = Date.now()): string {
  const found = SMART_REMINDER_PRESETS.find((p) => p.id === presetId)
  if (found) return found.computeDueAt(nowMs)
  return computeSnoozedDueAt(nowMs, 'tomorrow9')
}

export function batchSnoozeOverdueReminders(
  reminders: Record<string, TodoReminderMeta>,
  overdueIds: number[],
  preset: '1h' | '3h' | 'tomorrow9am',
  nowMs: number = Date.now(),
): Record<string, TodoReminderMeta> {
  const next: Record<string, TodoReminderMeta> = { ...reminders }
  const nextDueAt = computeSnoozedDueAt(nowMs, preset)
  for (const id of overdueIds) {
    const key = String(id)
    const prev = next[key] ?? {}
    next[key] = {
      ...prev,
      dueAt: nextDueAt,
      snoozedUntil: undefined,
      notified: false,
      snoozeCount: (prev.snoozeCount ?? 0) + 1,
    }
  }
  return next
}

export interface QuietHoursConfig {
  enabled: boolean
  startHour: number
  endHour: number
}

export function isWithinQuietHours(nowMs: number, config: QuietHoursConfig): boolean {
  if (!config || !config.enabled) return false
  const hour = new Date(nowMs).getHours()
  const start = ((Math.floor(config.startHour) % 24) + 24) % 24
  const end = ((Math.floor(config.endHour) % 24) + 24) % 24
  if (start === end) return true
  if (start < end) {
    return hour >= start && hour < end
  }
  return hour >= start || hour < end
}

function formatIcsUtcTimestamp(ms: number): string {
  const d = new Date(ms)
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  const hh = String(d.getUTCHours()).padStart(2, '0')
  const mm = String(d.getUTCMinutes()).padStart(2, '0')
  const ss = String(d.getUTCSeconds()).padStart(2, '0')
  return `${y}${m}${day}T${hh}${mm}${ss}Z`
}

function escapeIcsText(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

export function buildRemindersIcsCalendar(
  items: ReminderCenterItem[],
  calendarName: string = '想做的事 · 智能提醒日程',
): string {
  const scheduled = items.filter((item) => !item.done && item.dueAt && item.dueMs !== null)
  const stamp = formatIcsUtcTimestamp(Date.now())
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Tangwz & Lixq//Todos Reminder Center v2//CN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
  ]

  for (const item of scheduled) {
    const startMs = item.dueMs!
    const endMs = startMs + 30 * 60_000
    const priorityMap: Record<TodoPriority, string> = {
      high: '紧急',
      medium: '重要',
      normal: '普通',
    }
    const descParts = [
      `优先级：${priorityMap[item.priority]}`,
      `发起人：${item.author === 'lixq' ? 'Lixq' : 'Tangwz'}`,
    ]
    if (item.category) descParts.push(`分类：${item.category}`)
    if (item.note) descParts.push(`备注：${item.note}`)

    lines.push('BEGIN:VEVENT')
    lines.push(`UID:tangwz-todo-${item.id}@tangwz.cn`)
    lines.push(`DTSTAMP:${stamp}`)
    lines.push(`DTSTART:${formatIcsUtcTimestamp(startMs)}`)
    lines.push(`DTEND:${formatIcsUtcTimestamp(endMs)}`)
    lines.push(`SUMMARY:${escapeIcsText(item.content)}`)
    lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`)

    if (item.repeat === 'daily') {
      lines.push('RRULE:FREQ=DAILY')
    } else if (item.repeat === 'weekly') {
      lines.push('RRULE:FREQ=WEEKLY')
    } else if (item.repeat === 'monthly') {
      lines.push('RRULE:FREQ=MONTHLY')
    }

    if (item.leadMinutes > 0) {
      lines.push('BEGIN:VALARM')
      lines.push(`TRIGGER:-PT${item.leadMinutes}M`)
      lines.push('ACTION:DISPLAY')
      lines.push(`DESCRIPTION:${escapeIcsText(item.content)}`)
      lines.push('END:VALARM')
    }

    lines.push('END:VEVENT')
  }

  lines.push('END:VCALENDAR')
  return lines.join('\r\n')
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
