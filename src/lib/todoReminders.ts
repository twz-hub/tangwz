export type TodoPriority = 'normal' | 'medium' | 'high'
export type ReminderPriority = TodoPriority

export type TodoRepeatRule = 'none' | 'daily' | 'weekly' | 'monthly' | 'workdays' | 'biweekly'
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
  streakCount?: number
  lastCompletedAt?: string
}

export type EscalationTier = 'none' | 'gentle' | 'warn' | 'critical'

export interface EscalatedOverdueItem {
  id: number
  content: string
  author: string
  overdueHours: number
  snoozeCount: number
  tier: EscalationTier
  tierLabel: string
  suggestedAction: string
}

export interface ScheduleConflictPair {
  itemAId: number
  itemBId: number
  titleA: string
  titleB: string
  gapMinutes: number
  dueAtA: string
  dueAtB: string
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
  streakCount: number
  escalationTier: EscalationTier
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
  if (r === 'daily' || r === 'weekly' || r === 'monthly' || r === 'workdays' || r === 'biweekly') return r
  return 'none'
}

export function resolveEscalationTier(
  dueMs: number | null,
  nowMs: number,
  snoozeCount = 0,
  done = false,
): EscalationTier {
  if (done || dueMs === null || dueMs >= nowMs) return 'none'
  const overdueHours = (nowMs - dueMs) / 3_600_000
  if (overdueHours >= 48 || snoozeCount >= 3) return 'critical'
  if (overdueHours >= 12 || snoozeCount >= 2) return 'warn'
  return 'gentle'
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
    const streakCount =
      typeof rem?.streakCount === 'number' && Number.isFinite(rem.streakCount) && rem.streakCount > 0
        ? Math.floor(rem.streakCount)
        : 0
    const escalationTier = resolveEscalationTier(dueMs, nowMs, snoozeCount, todo.done)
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
      streakCount,
      escalationTier,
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
    } else if (item.repeat === 'biweekly') {
      lines.push('RRULE:FREQ=WEEKLY;INTERVAL=2')
    } else if (item.repeat === 'workdays') {
      lines.push('RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR')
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
  if (repeat === 'biweekly') {
    const next = new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate() + 14,
      base.getHours(),
      base.getMinutes(),
      0,
      0,
    )
    return formatLocalDateTimeInput(next)
  }
  if (repeat === 'workdays') {
    const dow = base.getDay()
    const addDays = dow === 5 ? 3 : dow === 6 ? 2 : 1
    const next = new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate() + addDays,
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

export function detectReminderScheduleConflicts(
  items: readonly ReminderCenterItem[],
  windowMinutes = 30,
): ScheduleConflictPair[] {
  const scheduled = items
    .filter((it) => !it.done && it.dueMs !== null && it.dueAt)
    .sort((a, b) => a.dueMs! - b.dueMs!)

  const conflicts: ScheduleConflictPair[] = []
  const maxGapMs = Math.max(1, windowMinutes) * 60_000

  for (let i = 0; i < scheduled.length; i++) {
    const a = scheduled[i]!
    for (let j = i + 1; j < scheduled.length; j++) {
      const b = scheduled[j]!
      const diffMs = Math.abs(b.dueMs! - a.dueMs!)
      if (diffMs > maxGapMs) break
      conflicts.push({
        itemAId: a.id,
        itemBId: b.id,
        titleA: a.content,
        titleB: b.content,
        gapMinutes: Math.round(diffMs / 60_000),
        dueAtA: a.dueAt!,
        dueAtB: b.dueAt!,
      })
    }
  }
  return conflicts
}

export function evaluateOverdueEscalations(
  items: readonly ReminderCenterItem[],
  nowMs = Date.now(),
): EscalatedOverdueItem[] {
  const tierLabels: Record<EscalationTier, string> = {
    none: '正常',
    gentle: 'L1 轻度逾时',
    warn: 'L2 重点催办',
    critical: 'L3 红色预警',
  }
  const results: EscalatedOverdueItem[] = []
  for (const it of items) {
    if (it.done || it.dueMs === null || it.dueMs >= nowMs) continue
    const tier = resolveEscalationTier(it.dueMs, nowMs, it.snoozeCount, it.done)
    if (tier === 'none') continue
    const overdueHours = Math.max(1, Math.round((nowMs - it.dueMs) / 3_600_000))
    const suggestedAction =
      tier === 'critical'
        ? '已多次顺延或逾期超48h，建议立即拆解或双人协同处理'
        : tier === 'warn'
          ? '逾期超12h，建议今日优先排期完成'
          : '刚过提醒时间，可顺延 1h 或随手完成'
    results.push({
      id: it.id,
      content: it.content,
      author: it.author,
      overdueHours,
      snoozeCount: it.snoozeCount,
      tier,
      tierLabel: tierLabels[tier],
      suggestedAction,
    })
  }
  const rank: Record<EscalationTier, number> = { critical: 3, warn: 2, gentle: 1, none: 0 }
  return results.sort((a, b) => rank[b.tier] - rank[a.tier] || b.overdueHours - a.overdueHours)
}

export function advanceRecurringReminderWithStreak(
  rem: TodoReminderMeta | undefined,
  fallbackDueAt: string,
  nowMs = Date.now(),
): TodoReminderMeta {
  const repeat = normalizeRepeat(rem?.repeat)
  const baseDue = rem?.dueAt || fallbackDueAt
  const nextDue = computeNextRepeatDueAt(baseDue, repeat) ?? baseDue
  const nextStreak = (rem?.streakCount ?? 0) + 1
  return {
    ...rem,
    dueAt: nextDue,
    repeat,
    snoozedUntil: undefined,
    notified: false,
    streakCount: nextStreak,
    lastCompletedAt: formatLocalDateTimeInput(new Date(nowMs)),
  }
}

export function formatReminderBriefingMarkdown(
  model: ReminderCenterModel,
  nowMs = Date.now(),
): string {
  const conflicts = detectReminderScheduleConflicts(model.items, 30)
  const escalations = evaluateOverdueEscalations(model.items, nowMs)
  const lines: string[] = [
    '# 想做的事 · 智能提醒三期简报',
    '',
    `- **已排期总数**：${model.summary.totalScheduled} 项 | **今日到期**：${model.summary.todayCount} 项`,
    `- **逾期升级**：${escalations.length} 项 | **时段撞车冲突**：${conflicts.length} 处 | **周期循环**：${model.summary.recurringCount} 项`,
  ]
  if (escalations.length > 0) {
    lines.push('', '## 逾期升级预警')
    for (const esc of escalations.slice(0, 5)) {
      lines.push(`- **[${esc.tierLabel}]** ${esc.content}（逾期 ${esc.overdueHours}h · 顺延 ${esc.snoozeCount} 次）：${esc.suggestedAction}`)
    }
  }
  if (conflicts.length > 0) {
    lines.push('', '## 排期时段冲突提醒')
    for (const c of conflicts.slice(0, 5)) {
      lines.push(`- 「${c.titleA}」与「${c.titleB}」间隔仅 ${c.gapMinutes} 分钟`)
    }
  }
  return lines.join('\n')
}

export interface ReminderDailyDigest {
  overdueCount: number
  todayCount: number
  dueSoonCount: number
  highPriorityCount: number
  topActionItems: Array<{
    id: number
    content: string
    remainingLabel: string
    priority: TodoPriority
  }>
  digestText: string
}

export function buildReminderDailyDigest(
  model: ReminderCenterModel,
): ReminderDailyDigest {
  const { overdueCount, todayCount, dueSoonCount, highPriorityPending } = model.summary
  const topActionItems = model.items
    .filter((it) => !it.done && it.bucket !== 'unscheduled')
    .slice(0, 3)
    .map((it) => ({
      id: it.id,
      content: it.content,
      remainingLabel: it.remainingLabel,
      priority: it.priority,
    }))

  const parts: string[] = []
  if (overdueCount > 0) parts.push(`逾期 ${overdueCount} 项`)
  if (todayCount > 0) parts.push(`今日 ${todayCount} 项`)
  if (dueSoonCount > 0) parts.push(`临近预警 ${dueSoonCount} 项`)
  if (highPriorityPending > 0) parts.push(`紧急 ${highPriorityPending} 项`)

  const digestText =
    parts.length > 0 ? `今日简报：${parts.join(' · ')}` : '今日简报：暂无待处理排期提醒'

  return {
    overdueCount,
    todayCount,
    dueSoonCount,
    highPriorityCount: highPriorityPending,
    topActionItems,
    digestText,
  }
}

export function rescheduleOverdueWithSpacing(
  reminders: TodoReminderMap,
  overdueIds: readonly number[],
  nowMs = Date.now(),
  spacingMinutes = 30,
  quietHours?: QuietHoursConfig,
): TodoReminderMap {
  const next: TodoReminderMap = { ...reminders }
  const stepMs = Math.max(15, spacingMinutes) * 60_000

  const baseDate = new Date(nowMs)
  baseDate.setSeconds(0, 0)
  const mins = baseDate.getMinutes()
  const roundedMins = mins < 30 ? 30 : 60
  baseDate.setMinutes(roundedMins)

  let cursorMs = baseDate.getTime()
  if (quietHours?.enabled && isWithinQuietHours(cursorMs, quietHours)) {
    const endHour = quietHours.endHour ?? 8
    const morning = new Date(cursorMs)
    if (morning.getHours() >= endHour) {
      morning.setDate(morning.getDate() + 1)
    }
    morning.setHours(endHour, 0, 0, 0)
    cursorMs = morning.getTime()
  }

  for (const id of overdueIds) {
    const key = String(id)
    const existing = next[key]
    if (!existing) continue
    next[key] = {
      ...existing,
      dueAt: formatLocalDateTimeInput(new Date(cursorMs)),
      snoozedUntil: undefined,
      snoozeCount: (existing.snoozeCount ?? 0) + 1,
      notified: false,
    }
    cursorMs += stepMs
  }
  return next
}

export interface NotificationDispatchDecision {
  shouldNotify: boolean
  reason: 'due' | 'lead' | 'quiet_suppressed' | 'already_notified' | 'not_due'
}

export function shouldTriggerReminderNotification(
  item: Pick<EnrichedTodoReminderItem, 'done' | 'dueMs' | 'leadMinutes' | 'priority' | 'escalationTier'>,
  notified: boolean,
  nowMs: number,
  quietHours?: QuietHoursConfig,
  allowHighPriorityInQuietHours = true,
): NotificationDispatchDecision {
  if (item.done || item.dueMs === null) {
    return { shouldNotify: false, reason: 'not_due' }
  }
  if (notified) {
    return { shouldNotify: false, reason: 'already_notified' }
  }
  const leadMs = Math.max(0, item.leadMinutes) * 60_000
  const triggerAtMs = item.dueMs - leadMs
  if (nowMs < triggerAtMs) {
    return { shouldNotify: false, reason: 'not_due' }
  }

  const inQuiet = quietHours?.enabled ? isWithinQuietHours(nowMs, quietHours) : false
  const bypassQuiet =
    allowHighPriorityInQuietHours &&
    (item.priority === 'high' || item.escalationTier === 'critical')
  if (inQuiet && !bypassQuiet) {
    return { shouldNotify: false, reason: 'quiet_suppressed' }
  }

  return {
    shouldNotify: true,
    reason: nowMs >= item.dueMs ? 'due' : 'lead',
  }
}

export interface TodoReminderV5Digest {
  overdueCount: number
  todayCount: number
  dueSoonCount: number
  highPriorityCount: number
  quietActive: boolean
  deferredCount: number
  escalationCounts: {
    critical: number
    warn: number
    gentle: number
    total: number
  }
  topEscalated: EscalatedOverdueItem | null
  digestText: string
}

export function buildTodoReminderV5Digest(
  model: ReminderCenterModel,
  nowMs = Date.now(),
  quietHours?: QuietHoursConfig,
): TodoReminderV5Digest {
  const base = buildReminderDailyDigest(model)
  const escalations = evaluateOverdueEscalations(model.items, nowMs)
  const quietActive = quietHours?.enabled ? isWithinQuietHours(nowMs, quietHours) : false

  const escalationCounts = {
    critical: escalations.filter((e) => e.tier === 'critical').length,
    warn: escalations.filter((e) => e.tier === 'warn').length,
    gentle: escalations.filter((e) => e.tier === 'gentle').length,
    total: escalations.length,
  }

  let deferredCount = 0
  if (quietActive) {
    deferredCount = model.items.filter(
      (it) =>
        !it.done &&
        it.dueMs !== null &&
        it.dueMs <= nowMs &&
        it.priority !== 'high' &&
        it.escalationTier !== 'critical',
    ).length
  }

  const extraParts: string[] = []
  if (escalationCounts.critical > 0) extraParts.push(`L3升级 ${escalationCounts.critical}`)
  else if (escalationCounts.total > 0) extraParts.push(`逾期升级 ${escalationCounts.total}`)
  if (quietActive) {
    extraParts.push(deferredCount > 0 ? `免打扰延后 ${deferredCount} 项` : '免打扰生效中')
  }

  const digestText =
    extraParts.length > 0 ? `${base.digestText}（${extraParts.join(' · ')}）` : base.digestText

  return {
    overdueCount: base.overdueCount,
    todayCount: base.todayCount,
    dueSoonCount: base.dueSoonCount,
    highPriorityCount: base.highPriorityCount,
    quietActive,
    deferredCount,
    escalationCounts,
    topEscalated: escalations[0] ?? null,
    digestText,
  }
}

export interface ReminderEscalationEvaluation {
  tier: EscalationTier
  overdueHours: number
  shouldDeferInQuietHours: boolean
  actionLabel: string
}

export function evaluateReminderEscalation(
  item: Pick<EnrichedTodoReminderItem, 'done' | 'dueMs' | 'priority' | 'snoozeCount' | 'escalationTier'>,
  nowMs = Date.now(),
  quietHours?: QuietHoursConfig,
): ReminderEscalationEvaluation {
  if (item.done || item.dueMs === null || item.dueMs > nowMs) {
    return {
      tier: 'none',
      overdueHours: 0,
      shouldDeferInQuietHours: false,
      actionLabel: '按计划',
    }
  }

  const overdueHours = Math.max(0, Math.round(((nowMs - item.dueMs) / 3_600_000) * 10) / 10)
  const tier = item.escalationTier
  const inQuiet = quietHours?.enabled ? isWithinQuietHours(nowMs, quietHours) : false
  const shouldDeferInQuietHours = inQuiet && item.priority !== 'high' && tier !== 'critical'

  let actionLabel = '顺延/安排'
  if (tier === 'critical') actionLabel = '立即处理'
  else if (tier === 'warn') actionLabel = '今日优先'

  return {
    tier,
    overdueHours,
    shouldDeferInQuietHours,
    actionLabel,
  }
}

export function deferRemindersForFocusWindow(
  reminders: TodoReminderMap,
  ids: readonly number[],
  focusEndMs: number,
  spacingMinutes = 15,
): TodoReminderMap {
  const next: TodoReminderMap = { ...reminders }
  const stepMs = Math.max(5, spacingMinutes) * 60_000
  const baseDate = new Date(focusEndMs)
  baseDate.setSeconds(0, 0)
  let cursorMs = baseDate.getTime()

  for (const id of ids) {
    const key = String(id)
    const existing = next[key]
    if (!existing) continue
    next[key] = {
      ...existing,
      dueAt: formatLocalDateTimeInput(new Date(cursorMs)),
      snoozedUntil: undefined,
      snoozeCount: (existing.snoozeCount ?? 0) + 1,
      notified: false,
    }
    cursorMs += stepMs
  }
  return next
}

export type ReminderHealthGrade = 'excellent' | 'good' | 'attention' | 'critical'

export interface TodoReminderV6Health {
  score: number
  grade: ReminderHealthGrade
  gradeLabel: string
  conflictCount: number
  recurringStreakTotal: number
  categoryBreakdown: Array<{ category: string; count: number }>
  headline: string
}

export function buildTodoReminderV6Health(
  model: ReminderCenterModel,
  nowMs = Date.now(),
  conflictGapMinutes = 30,
): TodoReminderV6Health {
  const conflicts = detectReminderScheduleConflicts(model.items, conflictGapMinutes)
  const escalations = evaluateOverdueEscalations(model.items, nowMs)
  const criticalCount = escalations.filter((e) => e.tier === 'critical').length
  const warnCount = escalations.filter((e) => e.tier === 'warn').length
  const recurringStreakTotal = model.items.reduce((sum, it) => sum + Math.max(0, it.streakCount), 0)

  const catMap = new Map<string, number>()
  for (const it of model.items) {
    if (it.done) continue
    const cat = it.category?.trim()
    if (!cat) continue
    catMap.set(cat, (catMap.get(cat) ?? 0) + 1)
  }
  const categoryBreakdown = Array.from(catMap.entries())
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category))

  let score = 100
  score -= model.summary.overdueCount * 8
  score -= criticalCount * 12
  score -= warnCount * 5
  score -= conflicts.length * 6
  score += Math.min(10, recurringStreakTotal * 2)
  score = Math.max(0, Math.min(100, score))

  let grade: ReminderHealthGrade = 'excellent'
  let gradeLabel = '从容有序'
  if (score < 50) {
    grade = 'critical'
    gradeLabel = '积压预警'
  } else if (score < 75) {
    grade = 'attention'
    gradeLabel = '需要关注'
  } else if (score < 90) {
    grade = 'good'
    gradeLabel = '状态良好'
  }

  const parts: string[] = [`健康度 ${score} (${gradeLabel})`]
  if (conflicts.length > 0) parts.push(`时段冲突 ${conflicts.length} 处`)
  if (recurringStreakTotal > 0) parts.push(`连击 ${recurringStreakTotal} 次`)

  return {
    score,
    grade,
    gradeLabel,
    conflictCount: conflicts.length,
    recurringStreakTotal,
    categoryBreakdown,
    headline: parts.join(' · '),
  }
}

export interface FocusWindowPlan {
  focusStartMs: number
  focusEndMs: number
  durationMinutes: number
  selectedIds: number[]
  deferredIds: number[]
  summaryText: string
}

export function buildFocusWindowPlan(
  model: ReminderCenterModel,
  nowMs = Date.now(),
  durationMinutes = 60,
  maxFocusItems = 3,
): FocusWindowPlan {
  const clampedDuration = Math.max(15, Math.min(240, Math.round(durationMinutes)))
  const focusStartMs = nowMs
  const focusEndMs = nowMs + clampedDuration * 60_000
  const maxItems = Math.max(1, Math.min(10, Math.round(maxFocusItems)))

  const scheduledPending = model.items
    .filter((it) => !it.done && it.dueMs !== null)
    .sort((a, b) => b.urgencyScore - a.urgencyScore)

  const selectedIds = scheduledPending.slice(0, maxItems).map((it) => it.id)
  const deferredIds = scheduledPending.slice(maxItems).map((it) => it.id)

  const endDate = new Date(focusEndMs)
  const hh = String(endDate.getHours()).padStart(2, '0')
  const mm = String(endDate.getMinutes()).padStart(2, '0')
  const summaryText =
    selectedIds.length === 0
      ? '当前暂无可纳入专注窗口的排期提醒'
      : `专注 ${clampedDuration} 分钟：锁定 ${selectedIds.length} 项，顺延 ${deferredIds.length} 项至 ${hh}:${mm} 后`

  return {
    focusStartMs,
    focusEndMs,
    durationMinutes: clampedDuration,
    selectedIds,
    deferredIds,
    summaryText,
  }
}

export function resolveScheduleConflictsWithSpacing(
  reminders: TodoReminderMap,
  items: EnrichedTodoReminderItem[],
  nowMs = Date.now(),
  minGapMinutes = 30,
): TodoReminderMap {
  const conflicts = detectReminderScheduleConflicts(items, minGapMinutes)
  if (conflicts.length === 0) return { ...reminders }

  const next: TodoReminderMap = { ...reminders }
  const stepMs = Math.max(15, minGapMinutes) * 60_000
  const itemById = new Map(items.map((it) => [it.id, it]))

  for (const pair of conflicts) {
    const itemA = itemById.get(pair.itemAId)
    const itemB = itemById.get(pair.itemBId)
    if (!itemA || !itemB || itemA.dueMs === null || itemB.dueMs === null) continue

    const target = itemB.urgencyScore > itemA.urgencyScore ? itemA : itemB
    const anchorMs = Math.max(nowMs, itemA.dueMs, itemB.dueMs)
    const existing = next[String(target.id)]
    if (!existing) continue

    const shiftedMs = anchorMs + stepMs
    next[String(target.id)] = {
      ...existing,
      dueAt: formatLocalDateTimeInput(new Date(shiftedMs)),
      snoozedUntil: undefined,
      notified: false,
    }
  }

  return next
}

export type ReminderDigestGroupKey = 'immediate' | 'today_later' | 'upcoming_horizon'

export interface ReminderDigestGroup {
  key: ReminderDigestGroupKey
  label: string
  items: EnrichedTodoReminderItem[]
  count: number
  topPriority: TodoPriority
  summaryText: string
}

export interface TodoReminderV7Digest {
  groups: ReminderDigestGroup[]
  totalPendingScheduled: number
  headline: string
}

function pickTopPriority(items: EnrichedTodoReminderItem[]): TodoPriority {
  if (items.some((it) => it.priority === 'high')) return 'high'
  if (items.some((it) => it.priority === 'medium')) return 'medium'
  return 'normal'
}

export function buildTodoReminderV7DigestGroups(
  model: ReminderCenterModel,
): TodoReminderV7Digest {
  const scheduled = model.items.filter((it) => !it.done && it.dueMs !== null)

  const immediate: EnrichedTodoReminderItem[] = []
  const todayLater: EnrichedTodoReminderItem[] = []
  const upcomingHorizon: EnrichedTodoReminderItem[] = []

  for (const item of scheduled) {
    if (item.bucket === 'overdue' || item.isDueSoon || item.escalationTier === 'critical') {
      immediate.push(item)
    } else if (item.bucket === 'today') {
      todayLater.push(item)
    } else {
      upcomingHorizon.push(item)
    }
  }

  const defs: Array<{ key: ReminderDigestGroupKey; label: string; items: EnrichedTodoReminderItem[] }> = [
    { key: 'immediate', label: '立即处理', items: immediate },
    { key: 'today_later', label: '今日稍后', items: todayLater },
    { key: 'upcoming_horizon', label: '近期排期', items: upcomingHorizon },
  ]

  const groups: ReminderDigestGroup[] = defs.map((def) => {
    const sorted = [...def.items].sort((a, b) => b.urgencyScore - a.urgencyScore)
    const topPriority = pickTopPriority(sorted)
    const preview = sorted
      .slice(0, 2)
      .map((it) => it.content)
      .join('、')
    const summaryText =
      sorted.length === 0
        ? `${def.label}：暂无`
        : `${def.label} ${sorted.length} 项（${preview}${sorted.length > 2 ? ' 等' : ''}）`
    return {
      key: def.key,
      label: def.label,
      items: sorted,
      count: sorted.length,
      topPriority,
      summaryText,
    }
  })

  const nonEmptyParts = groups.filter((g) => g.count > 0).map((g) => `${g.label} ${g.count} 项`)
  const headline =
    nonEmptyParts.length > 0 ? nonEmptyParts.join(' · ') : '当前暂无待处理排期提醒'

  return {
    groups,
    totalPendingScheduled: scheduled.length,
    headline,
  }
}

export function formatV7DigestPlainText(digest: TodoReminderV7Digest): string {
  if (digest.totalPendingScheduled === 0) return '【待办分组摘要】当前暂无待处理排期提醒'
  const lines = [`【待办分组摘要】${digest.headline}`]
  for (const group of digest.groups) {
    if (group.count === 0) continue
    lines.push(`- ${group.summaryText}`)
  }
  return lines.join('\n')
}

export interface SnoozeLimitAlert {
  id: number
  content: string
  author: string
  snoozeCount: number
  limit: number
  exceededBy: number
  recommendation: string
}

export function evaluateSnoozeLimitAlerts(
  items: EnrichedTodoReminderItem[],
  maxSnoozeLimit = 3,
): SnoozeLimitAlert[] {
  const limit = Math.max(1, Math.round(maxSnoozeLimit))
  return items
    .filter((it) => !it.done && it.snoozeCount >= limit)
    .sort((a, b) => b.snoozeCount - a.snoozeCount || b.urgencyScore - a.urgencyScore)
    .map((it) => {
      const exceededBy = it.snoozeCount - limit
      const recommendation =
        exceededBy >= 2 ? '建议拆分为更小步骤或重新评估必要性' : '建议今日锁定专注时段完成'
      return {
        id: it.id,
        content: it.content,
        author: it.author,
        snoozeCount: it.snoozeCount,
        limit,
        exceededBy,
        recommendation,
      }
    })
}

export interface QuietHoursDeferResult {
  updatedReminders: TodoReminderMap
  deferredIds: number[]
  wakeUpAt: string | null
}

function computeQuietWakeUpMs(dueMs: number, quietHours: QuietHoursConfig): number {
  const d = new Date(dueMs)
  const wake = new Date(d)
  wake.setHours(quietHours.endHour, 0, 0, 0)
  if (wake.getTime() <= dueMs) {
    wake.setDate(wake.getDate() + 1)
  }
  return wake.getTime()
}

export function deferQuietHoursReminders(
  reminders: TodoReminderMap,
  items: EnrichedTodoReminderItem[],
  quietHours: QuietHoursConfig,
  spacingMinutes = 15,
  includeHighPriority = false,
): QuietHoursDeferResult {
  if (!quietHours.enabled) {
    return { updatedReminders: { ...reminders }, deferredIds: [], wakeUpAt: null }
  }

  const next: TodoReminderMap = { ...reminders }
  const stepMs = Math.max(5, Math.round(spacingMinutes)) * 60_000
  const deferredIds: number[] = []
  let firstWakeUpAt: string | null = null
  let cursorByWakeDay = 0

  const candidates = items
    .filter((it) => {
      if (it.done || it.dueMs === null) return false
      if (!isWithinQuietHours(it.dueMs, quietHours)) return false
      if (!includeHighPriority && (it.priority === 'high' || it.escalationTier === 'critical')) {
        return false
      }
      return true
    })
    .sort((a, b) => (a.dueMs ?? 0) - (b.dueMs ?? 0))

  for (const item of candidates) {
    if (item.dueMs === null) continue
    const key = String(item.id)
    const existing = next[key]
    if (!existing) continue

    const baseWakeMs = computeQuietWakeUpMs(item.dueMs, quietHours)
    const targetMs = Math.max(baseWakeMs, cursorByWakeDay)
    const formatted = formatLocalDateTimeInput(new Date(targetMs))
    if (!firstWakeUpAt) firstWakeUpAt = formatted

    next[key] = {
      ...existing,
      dueAt: formatted,
      snoozedUntil: undefined,
      notified: false,
    }
    deferredIds.push(item.id)
    cursorByWakeDay = targetMs + stepMs
  }

  return {
    updatedReminders: next,
    deferredIds,
    wakeUpAt: firstWakeUpAt,
  }
}

export interface NextActiveWindowStatus {
  isQuietNow: boolean
  nextActiveAt: string | null
  remainingQuietMinutes: number
  label: string
}

export function computeNextActiveWindowStatus(
  nowMs: number,
  quietHours: QuietHoursConfig,
): NextActiveWindowStatus {
  if (!quietHours.enabled || !isWithinQuietHours(nowMs, quietHours)) {
    return {
      isQuietNow: false,
      nextActiveAt: null,
      remainingQuietMinutes: 0,
      label: '当前可正常提醒',
    }
  }

  const wakeMs = computeQuietWakeUpMs(nowMs, quietHours)
  const remainingQuietMinutes = Math.max(1, Math.ceil((wakeMs - nowMs) / 60_000))
  const nextActiveAt = formatLocalDateTimeInput(new Date(wakeMs))
  const wakeDate = new Date(wakeMs)
  const hh = String(wakeDate.getHours()).padStart(2, '0')
  const mm = String(wakeDate.getMinutes()).padStart(2, '0')

  return {
    isQuietNow: true,
    nextActiveAt,
    remainingQuietMinutes,
    label: `免打扰中 · ${hh}:${mm} 恢复（约 ${remainingQuietMinutes} 分钟）`,
  }
}

export interface OwnerWorkloadSummary {
  author: string
  totalCount: number
  overdueCount: number
  highPriorityCount: number
  topUrgencyScore: number
  nextDueAt: string | null
  summaryText: string
}

export interface TodoReminderV8OwnerDigest {
  owners: OwnerWorkloadSummary[]
  totalPendingScheduled: number
  headline: string
}

export function buildTodoReminderV8OwnerDigest(
  model: ReminderCenterModel,
): TodoReminderV8OwnerDigest {
  const scheduled = model.items.filter((it) => !it.done && it.bucket !== 'unscheduled')
  if (scheduled.length === 0) {
    return {
      owners: [],
      totalPendingScheduled: 0,
      headline: '当前暂无待处理排期提醒',
    }
  }

  const byAuthor = new Map<string, EnrichedTodoReminderItem[]>()
  for (const item of scheduled) {
    const key = (item.author || 'unknown').trim() || 'unknown'
    const list = byAuthor.get(key)
    if (list) list.push(item)
    else byAuthor.set(key, [item])
  }

  const owners: OwnerWorkloadSummary[] = []
  for (const [author, list] of byAuthor.entries()) {
    const overdueCount = list.filter((it) => it.bucket === 'overdue').length
    const highPriorityCount = list.filter((it) => it.priority === 'high').length
    const topUrgencyScore = list.reduce((max, it) => Math.max(max, it.urgencyScore), 0)
    const earliest = [...list]
      .filter((it) => it.dueMs !== null)
      .sort((a, b) => (a.dueMs ?? 0) - (b.dueMs ?? 0))[0]
    const nextDueAt = earliest?.dueAt ?? null

    const parts = [`${author} ${list.length} 项`]
    if (overdueCount > 0) parts.push(`逾期 ${overdueCount}`)
    if (highPriorityCount > 0) parts.push(`紧急 ${highPriorityCount}`)

    owners.push({
      author,
      totalCount: list.length,
      overdueCount,
      highPriorityCount,
      topUrgencyScore,
      nextDueAt,
      summaryText: parts.join(' · '),
    })
  }

  owners.sort(
    (a, b) =>
      b.overdueCount - a.overdueCount ||
      b.topUrgencyScore - a.topUrgencyScore ||
      b.totalCount - a.totalCount,
  )

  return {
    owners,
    totalPendingScheduled: scheduled.length,
    headline: owners.map((o) => o.summaryText).join(' | '),
  }
}

export function formatV8OwnerDigestPlainText(digest: TodoReminderV8OwnerDigest): string {
  if (digest.totalPendingScheduled === 0) return '【按归属待办摘要】当前暂无待处理排期提醒'
  const lines = [`【按归属待办摘要】${digest.headline}`]
  for (const owner of digest.owners) {
    lines.push(`- ${owner.summaryText}${owner.nextDueAt ? `（最近：${owner.nextDueAt}）` : ''}`)
  }
  return lines.join('\n')
}

export type V9BatchWindowKey = 'immediate' | 'todayRest' | 'next48h' | 'later'

export interface TodoReminderV9BatchGroup {
  key: V9BatchWindowKey
  label: string
  recommendedWindowText: string
  count: number
  highPriorityCount: number
  items: EnrichedTodoReminderItem[]
}

export interface TodoReminderV9BatchPlan {
  batches: TodoReminderV9BatchGroup[]
  totalBatched: number
  headline: string
  nextActionSummary: string
}

export function buildTodoReminderV9BatchPlan(
  model: ReminderCenterModel,
  nowMs: number,
): TodoReminderV9BatchPlan {
  const scheduled = model.items.filter((it) => !it.done && it.bucket !== 'unscheduled' && it.dueMs !== null)
  if (scheduled.length === 0) {
    return {
      batches: [],
      totalBatched: 0,
      headline: '当前暂无可分批处理的排期提醒',
      nextActionSummary: '暂无待办批次',
    }
  }

  const twoHoursMs = nowMs + 2 * 60 * 60_000
  const endOfToday = new Date(nowMs)
  endOfToday.setHours(23, 59, 59, 999)
  const endOfTodayMs = endOfToday.getTime()
  const next48hMs = nowMs + 48 * 60 * 60_000

  const buckets: Record<V9BatchWindowKey, EnrichedTodoReminderItem[]> = {
    immediate: [],
    todayRest: [],
    next48h: [],
    later: [],
  }

  for (const item of scheduled) {
    const dueMs = item.dueMs ?? 0
    if (item.bucket === 'overdue' || dueMs <= twoHoursMs) {
      buckets.immediate.push(item)
    } else if (dueMs <= endOfTodayMs) {
      buckets.todayRest.push(item)
    } else if (dueMs <= next48hMs) {
      buckets.next48h.push(item)
    } else {
      buckets.later.push(item)
    }
  }

  const meta: Record<V9BatchWindowKey, { label: string; recommendedWindowText: string }> = {
    immediate: { label: '立即处理（逾期/2小时内）', recommendedWindowText: '立即处理' },
    todayRest: { label: '今日余下时段', recommendedWindowText: '今日集中处理' },
    next48h: { label: '未来 48 小时', recommendedWindowText: '明日规划' },
    later: { label: '更远排期', recommendedWindowText: '本周排期' },
  }

  const order: V9BatchWindowKey[] = ['immediate', 'todayRest', 'next48h', 'later']
  const batches: TodoReminderV9BatchGroup[] = []

  for (const key of order) {
    const list = buckets[key]
    if (list.length === 0) continue
    list.sort((a, b) => b.urgencyScore - a.urgencyScore || (a.dueMs ?? 0) - (b.dueMs ?? 0))
    batches.push({
      key,
      label: meta[key].label,
      recommendedWindowText: meta[key].recommendedWindowText,
      count: list.length,
      highPriorityCount: list.filter((it) => it.priority === 'high').length,
      items: list,
    })
  }

  const headline = batches.map((b) => `${b.recommendedWindowText} ${b.count} 项`).join(' · ')
  const first = batches[0]
  const nextActionSummary = first
    ? `优先「${first.recommendedWindowText}」${first.count} 项${first.highPriorityCount > 0 ? `（含 ${first.highPriorityCount} 项紧急）` : ''}`
    : '暂无待办批次'

  return {
    batches,
    totalBatched: scheduled.length,
    headline,
    nextActionSummary,
  }
}

export function formatV9BatchPlanPlainText(plan: TodoReminderV9BatchPlan): string {
  if (plan.totalBatched === 0) return '【分批提醒计划】当前暂无可分批处理的排期提醒'
  const lines = [`【分批提醒计划】${plan.headline}`]
  for (const batch of plan.batches) {
    lines.push(`- ${batch.label}：${batch.count} 项${batch.highPriorityCount > 0 ? `（紧急 ${batch.highPriorityCount}）` : ''}`)
  }
  return lines.join('\n')
}

export interface V9FocusWindowGateInput {
  active: boolean
  untilMs?: number
  allowHighPriority?: boolean
}

export interface V9NotificationGateOptions {
  quietHours: QuietHoursConfig
  allowHighPriorityInQuiet?: boolean
  focusWindow?: V9FocusWindowGateInput
}

export interface V9NotificationGateResult {
  shouldNotifyNow: boolean
  reason: 'active' | 'high-priority-bypass' | 'quiet-hours' | 'focus-window' | 'quiet-and-focus'
  holdUntilMs: number | null
  holdUntilAt: string | null
}

export function evaluateV9NotificationGate(
  nowMs: number,
  priority: TodoPriority,
  options: V9NotificationGateOptions,
): V9NotificationGateResult {
  const inQuiet = Boolean(options.quietHours.enabled && isWithinQuietHours(nowMs, options.quietHours))
  const inFocus = Boolean(
    options.focusWindow?.active &&
      typeof options.focusWindow.untilMs === 'number' &&
      options.focusWindow.untilMs > nowMs,
  )

  const quietBlocked = inQuiet && !(priority === 'high' && options.allowHighPriorityInQuiet)
  const focusBlocked = inFocus && !(priority === 'high' && options.focusWindow?.allowHighPriority)

  if (!quietBlocked && !focusBlocked) {
    const bypassed = (inQuiet || inFocus) && priority === 'high'
    return {
      shouldNotifyNow: true,
      reason: bypassed ? 'high-priority-bypass' : 'active',
      holdUntilMs: null,
      holdUntilAt: null,
    }
  }

  const quietWakeMs = quietBlocked ? computeQuietWakeUpMs(nowMs, options.quietHours) : 0
  const focusWakeMs = focusBlocked && options.focusWindow?.untilMs ? options.focusWindow.untilMs : 0
  const holdUntilMs = Math.max(quietWakeMs, focusWakeMs)

  return {
    shouldNotifyNow: false,
    reason: quietBlocked && focusBlocked ? 'quiet-and-focus' : quietBlocked ? 'quiet-hours' : 'focus-window',
    holdUntilMs,
    holdUntilAt: formatLocalDateTimeInput(new Date(holdUntilMs)),
  }
}

export type V11EscalationTier = 'critical' | 'warning' | 'watch' | 'normal'

export interface V11EscalationItem {
  item: EnrichedTodoReminderItem
  tier: V11EscalationTier
  reason: string
}

export interface TodoReminderV11EscalationReport {
  totalEvaluated: number
  counts: Record<V11EscalationTier, number>
  hasCritical: boolean
  items: V11EscalationItem[]
  topActionable: V11EscalationItem[]
  summaryText: string
}

export function classifyV11EscalationTier(
  item: EnrichedTodoReminderItem,
  nowMs: number = Date.now(),
): { tier: V11EscalationTier; reason: string } {
  if (item.dueMs == null) {
    return { tier: 'normal', reason: '未排期' }
  }
  const diffMs = item.dueMs - nowMs
  const oneHourMs = 60 * 60 * 1000
  const twoHoursMs = 2 * oneHourMs
  const twentyFourHoursMs = 24 * oneHourMs

  if (diffMs < 0) {
    const overdueMs = -diffMs
    if (overdueMs >= twentyFourHoursMs || item.priority === 'high') {
      return {
        tier: 'critical',
        reason: item.priority === 'high' ? '高优先级已逾期' : '逾期超过 24 小时',
      }
    }
    return { tier: 'warning', reason: '已逾期' }
  }

  if (diffMs <= oneHourMs && item.priority === 'high') {
    return { tier: 'critical', reason: '高优先级 1 小时内到期' }
  }
  if (diffMs <= twoHoursMs) {
    return { tier: 'warning', reason: '2 小时内到期' }
  }
  if (diffMs <= twentyFourHoursMs) {
    return { tier: 'watch', reason: '24 小时内到期' }
  }
  return { tier: 'normal', reason: '常规排期' }
}

export function buildTodoReminderV11EscalationReport(
  model: ReminderCenterModel,
  nowMs: number = Date.now(),
  topLimit: number = 3,
): TodoReminderV11EscalationReport {
  const scheduled = model.items.filter((it) => !it.done && it.bucket !== 'unscheduled' && it.dueMs !== null)
  const counts: Record<V11EscalationTier, number> = {
    critical: 0,
    warning: 0,
    watch: 0,
    normal: 0,
  }

  const tierWeight: Record<V11EscalationTier, number> = {
    critical: 4,
    warning: 3,
    watch: 2,
    normal: 1,
  }

  const items: V11EscalationItem[] = scheduled.map((item) => {
    const { tier, reason } = classifyV11EscalationTier(item, nowMs)
    counts[tier] += 1
    return { item, tier, reason }
  })

  items.sort(
    (a, b) =>
      tierWeight[b.tier] - tierWeight[a.tier] ||
      b.item.urgencyScore - a.item.urgencyScore ||
      (a.item.dueMs ?? 0) - (b.item.dueMs ?? 0),
  )

  const topActionable = items
    .filter((entry) => entry.tier === 'critical' || entry.tier === 'warning')
    .slice(0, Math.max(0, topLimit))

  const parts: string[] = []
  if (counts.critical > 0) parts.push(`严重预警 ${counts.critical} 项`)
  if (counts.warning > 0) parts.push(`临近警告 ${counts.warning} 项`)
  if (counts.watch > 0) parts.push(`近期关注 ${counts.watch} 项`)
  if (counts.normal > 0) parts.push(`常规 ${counts.normal} 项`)

  return {
    totalEvaluated: scheduled.length,
    counts,
    hasCritical: counts.critical > 0,
    items,
    topActionable,
    summaryText: parts.length > 0 ? parts.join(' · ') : '暂无已排期待办',
  }
}

export interface TodoReminderV11Digest {
  totalPending: number
  scheduledCount: number
  unscheduledCount: number
  byPriority: Record<TodoPriority, number>
  byAuthor: Record<string, number>
  nextDueItem: EnrichedTodoReminderItem | null
}

export function buildTodoReminderV11Digest(
  model: ReminderCenterModel,
  nowMs: number = Date.now(),
): TodoReminderV11Digest {
  const byPriority: Record<TodoPriority, number> = {
    high: 0,
    medium: 0,
    normal: 0,
  }
  const byAuthor: Record<string, number> = {}
  let scheduledCount = 0
  let unscheduledCount = 0
  let nextDueItem: EnrichedTodoReminderItem | null = null

  const allPending = model.items.filter((it) => !it.done)
  for (const item of allPending) {
    byPriority[item.priority] = (byPriority[item.priority] ?? 0) + 1
    const authorKey = item.author || 'unknown'
    byAuthor[authorKey] = (byAuthor[authorKey] ?? 0) + 1

    if (item.dueMs !== null) {
      scheduledCount += 1
      if (item.dueMs >= nowMs && (!nextDueItem || item.dueMs < (nextDueItem.dueMs ?? Infinity))) {
        nextDueItem = item
      }
    } else {
      unscheduledCount += 1
    }
  }

  return {
    totalPending: allPending.length,
    scheduledCount,
    unscheduledCount,
    byPriority,
    byAuthor,
    nextDueItem,
  }
}

export function formatV11DigestPlainText(
  digest: TodoReminderV11Digest,
  escalation: TodoReminderV11EscalationReport,
): string {
  if (digest.totalPending === 0) {
    return '【提醒摘要 v11】当前暂无待办事项'
  }
  const lines = [
    `【提醒摘要 v11】共 ${digest.totalPending} 项待办（已排期 ${digest.scheduledCount} / 未排期 ${digest.unscheduledCount}）`,
    `优先级分布：高 ${digest.byPriority.high} · 中 ${digest.byPriority.medium} · 普通 ${digest.byPriority.normal}`,
    `预警分级：${escalation.summaryText}`,
  ]
  if (digest.nextDueItem) {
    lines.push(`下一到期：${digest.nextDueItem.content}（${digest.nextDueItem.dueAt}）`)
  }
  return lines.join('\n')
}

// ============================================================================
// Todos 提醒十二期 (v12): 静默时段顺延、紧急度智能分组与重排建议
// ============================================================================

export interface QuietHoursDeferralResult {
  deferred: boolean
  resumeAtMs: number
  resumeAt: string
  deferredMinutes: number
}

export function computeQuietHoursDeferralWindow(
  nowMs: number,
  config: QuietHoursConfig,
): QuietHoursDeferralResult {
  if (!isWithinQuietHours(nowMs, config)) {
    return {
      deferred: false,
      resumeAtMs: nowMs,
      resumeAt: formatLocalDateTimeInput(new Date(nowMs)),
      deferredMinutes: 0,
    }
  }

  const now = new Date(nowMs)
  const start = ((Math.floor(config.startHour) % 24) + 24) % 24
  const end = ((Math.floor(config.endHour) % 24) + 24) % 24
  const currentHour = now.getHours()

  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), end, 0, 0, 0)
  if (start === end) {
    // 全天静默时，顺延至次日同一时刻
    target.setDate(target.getDate() + 1)
  } else if (start > end && currentHour >= start) {
    // 跨夜静默（如 22:00 - 08:00），当前在晚间，恢复时间为次日 end:00
    target.setDate(target.getDate() + 1)
  } else if (target.getTime() <= nowMs) {
    target.setDate(target.getDate() + 1)
  }

  const resumeAtMs = target.getTime()
  const deferredMinutes = Math.max(1, Math.round((resumeAtMs - nowMs) / 60_000))
  return {
    deferred: true,
    resumeAtMs,
    resumeAt: formatLocalDateTimeInput(target),
    deferredMinutes,
  }
}

export type V12UrgencyBand = 'immediate' | 'soon' | 'today' | 'later' | 'unscheduled'

export interface TodoReminderV12UrgencyGroups {
  totalPending: number
  hasImmediate: boolean
  counts: Record<V12UrgencyBand, number>
  groups: Record<V12UrgencyBand, EnrichedTodoReminderItem[]>
}

export function buildTodoReminderV12UrgencyGroups(
  model: ReminderCenterModel,
  nowMs: number = Date.now(),
): TodoReminderV12UrgencyGroups {
  const groups: Record<V12UrgencyBand, EnrichedTodoReminderItem[]> = {
    immediate: [],
    soon: [],
    today: [],
    later: [],
    unscheduled: [],
  }

  const oneHourMs = 60 * 60_000
  const sixHoursMs = 6 * 60 * 60_000
  const twentyFourHoursMs = 24 * 60 * 60_000

  for (const item of model.items) {
    if (item.done) continue
    if (item.dueMs === null) {
      groups.unscheduled.push(item)
      continue
    }
    const diffMs = item.dueMs - nowMs
    if (diffMs <= oneHourMs) {
      groups.immediate.push(item)
    } else if (diffMs <= sixHoursMs) {
      groups.soon.push(item)
    } else if (diffMs <= twentyFourHoursMs) {
      groups.today.push(item)
    } else {
      groups.later.push(item)
    }
  }

  const counts: Record<V12UrgencyBand, number> = {
    immediate: groups.immediate.length,
    soon: groups.soon.length,
    today: groups.today.length,
    later: groups.later.length,
    unscheduled: groups.unscheduled.length,
  }

  const totalPending =
    counts.immediate + counts.soon + counts.today + counts.later + counts.unscheduled

  return {
    totalPending,
    hasImmediate: counts.immediate > 0,
    counts,
    groups,
  }
}

export interface SmartRescheduleSuggestion {
  dueAt: string
  dueMs: number
  reason: string
  deferredByQuietHours: boolean
}

export function computeSmartRescheduleWindow(
  item: Pick<EnrichedTodoReminderItem, 'priority' | 'snoozeCount'>,
  nowMs: number = Date.now(),
  quietHours?: QuietHoursConfig,
): SmartRescheduleSuggestion {
  let candidateDueAt: string
  let reason: string

  if (item.priority === 'high') {
    candidateDueAt = computeSnoozedDueAt(nowMs, '1h')
    reason =
      item.snoozeCount >= 2
        ? '高优先级且已多次顺延，建议 1 小时后优先处理'
        : '高优先级事项，建议 1 小时后提醒'
  } else if (item.priority === 'medium') {
    candidateDueAt = computeSnoozedDueAt(nowMs, '3h')
    reason = '中优先级事项，建议 3 小时后提醒'
  } else {
    candidateDueAt = computeSnoozedDueAt(nowMs, 'tomorrow9')
    reason = '普通优先级事项，建议顺延至明早 09:00'
  }

  let candidateMs = parseDueMs(candidateDueAt) ?? nowMs + 60 * 60_000
  let deferredByQuietHours = false

  if (quietHours && quietHours.enabled) {
    const deferral = computeQuietHoursDeferralWindow(candidateMs, quietHours)
    if (deferral.deferred) {
      candidateMs = deferral.resumeAtMs
      candidateDueAt = deferral.resumeAt
      deferredByQuietHours = true
      reason = `${reason}（已避开静默时段）`
    }
  }

  return {
    dueAt: candidateDueAt,
    dueMs: candidateMs,
    reason,
    deferredByQuietHours,
  }
}

export function formatV12UrgencyDigestText(
  grouped: TodoReminderV12UrgencyGroups,
  deferral?: QuietHoursDeferralResult,
): string {
  if (grouped.totalPending === 0) {
    return '【提醒摘要 v12】当前暂无待办事项'
  }

  const lines = [
    `【提醒摘要 v12】共 ${grouped.totalPending} 项待办`,
    `紧急分组：立即处理 ${grouped.counts.immediate} · 6小时内 ${grouped.counts.soon} · 24小时内 ${grouped.counts.today} · 稍后 ${grouped.counts.later} · 未排期 ${grouped.counts.unscheduled}`,
  ]

  if (deferral?.deferred) {
    lines.push(`静默时段顺延：将在 ${deferral.resumeAt}（约 ${deferral.deferredMinutes} 分钟后）恢复提醒`)
  }

  return lines.join('\n')
}

// ============================================================================
// Todos 提醒十三期 (v13): 提醒节律与升级阶梯、批量重排计划与汇总播报
// ============================================================================

export type V13EscalationTier = 'none' | 'gentle' | 'firm' | 'urgent'

export interface TodoReminderV13EscalationItem {
  item: EnrichedTodoReminderItem
  tier: V13EscalationTier
  cadenceMinutes: number
  overdueMinutes: number
  reason: string
}

export function evaluateTodoReminderV13Escalation(
  item: EnrichedTodoReminderItem,
  nowMs: number = Date.now(),
): TodoReminderV13EscalationItem {
  if (item.done || item.dueMs === null) {
    return {
      item,
      tier: 'none',
      cadenceMinutes: 0,
      overdueMinutes: 0,
      reason: item.done ? '已完成，无需提醒' : '未设置截止时间',
    }
  }

  const diffMs = item.dueMs - nowMs
  if (diffMs < 0) {
    const overdueMinutes = Math.max(1, Math.round(-diffMs / 60_000))
    if (item.priority === 'high' || overdueMinutes >= 180 || item.snoozeCount >= 3) {
      return {
        item,
        tier: 'urgent',
        cadenceMinutes: 15,
        overdueMinutes,
        reason: `已逾期 ${overdueMinutes} 分钟且满足高优/长时/多次顺延条件，建议每 15 分钟强提醒`,
      }
    }
    if (item.priority === 'medium' || overdueMinutes >= 30 || item.snoozeCount >= 1) {
      return {
        item,
        tier: 'firm',
        cadenceMinutes: 60,
        overdueMinutes,
        reason: `已逾期 ${overdueMinutes} 分钟，建议每 60 分钟重点提醒`,
      }
    }
    return {
      item,
      tier: 'gentle',
      cadenceMinutes: 180,
      overdueMinutes,
      reason: `刚逾期 ${overdueMinutes} 分钟，建议每 180 分钟温和提醒`,
    }
  }

  if (diffMs <= 60 * 60_000) {
    if (item.priority === 'high') {
      return {
        item,
        tier: 'firm',
        cadenceMinutes: 30,
        overdueMinutes: 0,
        reason: '高优先级事项即将到期（1小时内），建议每 30 分钟重点提醒',
      }
    }
    return {
      item,
      tier: 'gentle',
      cadenceMinutes: 60,
      overdueMinutes: 0,
      reason: '事项即将到期（1小时内），建议每 60 分钟温和提醒',
    }
  }

  return {
    item,
    tier: 'none',
    cadenceMinutes: 0,
    overdueMinutes: 0,
    reason: '距离到期尚早，保持常规节律',
  }
}

export interface TodoReminderV13ReschedulePlanEntry {
  id: number
  content: string
  nextDueAt: string
  nextDueMs: number
  deferredByQuietHours: boolean
  tier: V13EscalationTier
}

export interface TodoReminderV13BatchPlan {
  totalEvaluated: number
  deferredCount: number
  escalatedCount: number
  byTier: Record<V13EscalationTier, number>
  reschedulePlans: TodoReminderV13ReschedulePlanEntry[]
}

export function buildTodoReminderV13BatchPlan(
  model: ReminderCenterModel,
  nowMs: number = Date.now(),
  quietHours?: QuietHoursConfig,
): TodoReminderV13BatchPlan {
  const byTier: Record<V13EscalationTier, number> = {
    none: 0,
    gentle: 0,
    firm: 0,
    urgent: 0,
  }
  const reschedulePlans: TodoReminderV13ReschedulePlanEntry[] = []
  let deferredCount = 0
  let escalatedCount = 0
  let totalEvaluated = 0

  for (const item of model.items) {
    if (item.done) continue
    totalEvaluated += 1

    const escalation = evaluateTodoReminderV13Escalation(item, nowMs)
    byTier[escalation.tier] += 1
    if (escalation.tier !== 'none') {
      escalatedCount += 1
    }

    const suggestion = computeSmartRescheduleWindow(item, nowMs, quietHours)
    if (suggestion.deferredByQuietHours) {
      deferredCount += 1
    }

    reschedulePlans.push({
      id: item.id,
      content: item.content,
      nextDueAt: suggestion.dueAt,
      nextDueMs: suggestion.dueMs,
      deferredByQuietHours: suggestion.deferredByQuietHours,
      tier: escalation.tier,
    })
  }

  return {
    totalEvaluated,
    deferredCount,
    escalatedCount,
    byTier,
    reschedulePlans,
  }
}

export function formatV13EscalationDigestText(plan: TodoReminderV13BatchPlan): string {
  if (plan.totalEvaluated === 0) {
    return '【提醒摘要 v13】当前暂无待办事项'
  }
  return [
    `【提醒摘要 v13】共评估 ${plan.totalEvaluated} 项待办（升级提醒 ${plan.escalatedCount} 项，静默顺延 ${plan.deferredCount} 项）`,
    `升级分布：紧急 ${plan.byTier.urgent} · 重点 ${plan.byTier.firm} · 轻度 ${plan.byTier.gentle} · 常规 ${plan.byTier.none}`,
  ].join('\n')
}

// ============================================================================
// Todos 提醒十四期 (v14): 双人协同负载平衡、智能专注时段推荐与摘要播报
// ============================================================================

export interface TodoReminderV14AuthorLoad {
  author: string
  pendingCount: number
  overdueCount: number
  highPriorityCount: number
  loadScore: number
}

export interface TodoReminderV14RebalanceCandidate {
  id: number
  content: string
  fromAuthor: string
  toAuthor: string
  priority: TodoPriority
  bucket: ReminderBucket
}

export interface TodoReminderV14WorkloadReport {
  totalPending: number
  authors: TodoReminderV14AuthorLoad[]
  imbalanceScore: number
  isBalanced: boolean
  rebalanceCandidates: TodoReminderV14RebalanceCandidate[]
}

export function evaluateTodoReminderV14WorkloadBalance(
  model: ReminderCenterModel,
  maxCandidates = 3,
): TodoReminderV14WorkloadReport {
  const pending = model.items.filter((it) => !it.done)
  if (pending.length === 0) {
    return {
      totalPending: 0,
      authors: [],
      imbalanceScore: 0,
      isBalanced: true,
      rebalanceCandidates: [],
    }
  }

  const priorityWeight: Record<TodoPriority, number> = {
    high: 3,
    medium: 2,
    normal: 1,
  }

  const byAuthor = new Map<string, TodoReminderV14AuthorLoad>()
  for (const item of pending) {
    const key = item.author || 'tangwz'
    const entry = byAuthor.get(key) ?? {
      author: key,
      pendingCount: 0,
      overdueCount: 0,
      highPriorityCount: 0,
      loadScore: 0,
    }
    entry.pendingCount += 1
    if (item.bucket === 'overdue') entry.overdueCount += 1
    if (item.priority === 'high') entry.highPriorityCount += 1
    entry.loadScore += priorityWeight[item.priority] + (item.bucket === 'overdue' ? 1 : 0)
    byAuthor.set(key, entry)
  }

  const authors = [...byAuthor.values()].sort((a, b) => b.loadScore - a.loadScore)
  if (authors.length <= 1) {
    return {
      totalPending: pending.length,
      authors,
      imbalanceScore: 0,
      isBalanced: true,
      rebalanceCandidates: [],
    }
  }

  const heaviest = authors[0]!
  const lightest = authors[authors.length - 1]!
  const imbalanceScore = heaviest.loadScore - lightest.loadScore
  const isBalanced = imbalanceScore <= 2

  const rebalanceCandidates: TodoReminderV14RebalanceCandidate[] = []
  if (!isBalanced && maxCandidates > 0) {
    const candidates = pending
      .filter((it) => (it.author || 'tangwz') === heaviest.author)
      .sort((a, b) => a.urgencyScore - b.urgencyScore || a.id - b.id)
      .slice(0, maxCandidates)

    for (const c of candidates) {
      rebalanceCandidates.push({
        id: c.id,
        content: c.content,
        fromAuthor: heaviest.author,
        toAuthor: lightest.author,
        priority: c.priority,
        bucket: c.bucket,
      })
    }
  }

  return {
    totalPending: pending.length,
    authors,
    imbalanceScore,
    isBalanced,
    rebalanceCandidates,
  }
}

export interface TodoReminderV14FocusItem {
  id: number
  content: string
  priority: TodoPriority
  bucket: ReminderBucket
  estimatedMinutes: number
}

export interface TodoReminderV14FocusSession {
  activeInQuietHours: boolean
  selectedItems: TodoReminderV14FocusItem[]
  estimatedMinutes: number
  focusWindowLabel: string
}

export function buildTodoReminderV14FocusSession(
  model: ReminderCenterModel,
  nowMs: number = Date.now(),
  options?: {
    maxItems?: number
    maxMinutes?: number
    quietHours?: QuietHoursConfig
  },
): TodoReminderV14FocusSession {
  if (options?.quietHours && isWithinQuietHours(nowMs, options.quietHours)) {
    return {
      activeInQuietHours: true,
      selectedItems: [],
      estimatedMinutes: 0,
      focusWindowLabel: '静默时段内，建议暂缓专注提醒',
    }
  }

  const maxItems = Math.max(1, options?.maxItems ?? 3)
  const maxMinutes = Math.max(5, options?.maxMinutes ?? 45)
  const estimateMap: Record<TodoPriority, number> = {
    high: 15,
    medium: 10,
    normal: 5,
  }

  const sorted = [...model.items]
    .filter((it) => !it.done)
    .sort((a, b) => b.urgencyScore - a.urgencyScore || a.id - b.id)

  const selectedItems: TodoReminderV14FocusItem[] = []
  let estimatedMinutes = 0

  for (const item of sorted) {
    if (selectedItems.length >= maxItems) break
    const est = estimateMap[item.priority]
    if (selectedItems.length > 0 && estimatedMinutes + est > maxMinutes) continue
    selectedItems.push({
      id: item.id,
      content: item.content,
      priority: item.priority,
      bucket: item.bucket,
      estimatedMinutes: est,
    })
    estimatedMinutes += est
  }

  const focusWindowLabel =
    selectedItems.length === 0
      ? '暂无待办，可自由安排时间'
      : `建议专注 ${estimatedMinutes} 分钟处理 ${selectedItems.length} 项高优待办`

  return {
    activeInQuietHours: false,
    selectedItems,
    estimatedMinutes,
    focusWindowLabel,
  }
}

export function formatV14WorkloadDigestText(
  report: TodoReminderV14WorkloadReport,
  focus?: TodoReminderV14FocusSession,
): string {
  if (report.totalPending === 0) {
    return '【提醒摘要 v14】当前暂无待办事项'
  }
  const balanceLabel = report.isBalanced
    ? '双人负载基本均衡'
    : `负载差 ${report.imbalanceScore}，建议协同分担 ${report.rebalanceCandidates.length} 项`
  const lines = [
    `【提醒摘要 v14】共 ${report.totalPending} 项待办（${balanceLabel}）`,
  ]
  if (focus) {
    lines.push(`专注建议：${focus.focusWindowLabel}`)
  }
  return lines.join('\n')
}

export type TodoReminderV15DeferralRisk = 'healthy' | 'watch' | 'fatigued'

export type TodoReminderV15HealthStatus = 'healthy' | 'attention' | 'critical'

export interface TodoReminderV15FatiguedItem {
  id: number
  content: string
  author: string
  snoozeCount: number
  bucket: ReminderBucket
  priority: TodoPriority
  escalationTier: EscalationTier
  risk: TodoReminderV15DeferralRisk
}

export interface TodoReminderV15SnoozeHealthReport {
  totalPending: number
  snoozedCount: number
  totalSnoozes: number
  fatiguedCount: number
  watchCount: number
  healthScore: number
  healthStatus: TodoReminderV15HealthStatus
  fatiguedItems: TodoReminderV15FatiguedItem[]
}

export function analyzeTodoReminderV15SnoozeHealth(
  model: ReminderCenterModel,
  options?: {
    fatigueThreshold?: number
    maxFatiguedItems?: number
  },
): TodoReminderV15SnoozeHealthReport {
  const fatigueThreshold = Math.max(2, options?.fatigueThreshold ?? 3)
  const maxFatiguedItems = Math.max(1, options?.maxFatiguedItems ?? 5)
  const pending = model.items.filter((it) => !it.done)

  if (pending.length === 0) {
    return {
      totalPending: 0,
      snoozedCount: 0,
      totalSnoozes: 0,
      fatiguedCount: 0,
      watchCount: 0,
      healthScore: 100,
      healthStatus: 'healthy',
      fatiguedItems: [],
    }
  }

  let snoozedCount = 0
  let totalSnoozes = 0
  let fatiguedCount = 0
  let watchCount = 0
  const fatiguedCandidates: Array<TodoReminderV15FatiguedItem & { urgencyScore: number }> = []

  for (const item of pending) {
    if (item.bucket === 'snoozed') snoozedCount += 1
    const count = Math.max(0, item.snoozeCount || 0)
    totalSnoozes += count

    let risk: TodoReminderV15DeferralRisk = 'healthy'
    if (count >= fatigueThreshold || (count >= 2 && item.bucket === 'overdue')) {
      risk = 'fatigued'
      fatiguedCount += 1
    } else if (count >= 1) {
      risk = 'watch'
      watchCount += 1
    }

    if (risk !== 'healthy') {
      fatiguedCandidates.push({
        id: item.id,
        content: item.content,
        author: item.author || 'tangwz',
        snoozeCount: count,
        bucket: item.bucket,
        priority: item.priority,
        escalationTier: item.escalationTier,
        risk,
        urgencyScore: item.urgencyScore,
      })
    }
  }

  const penalty = Math.min(
    100,
    fatiguedCount * 18 + watchCount * 6 + Math.max(0, totalSnoozes - fatiguedCount) * 2,
  )
  const healthScore = Math.max(0, 100 - penalty)
  const healthStatus: TodoReminderV15HealthStatus =
    healthScore >= 80 ? 'healthy' : healthScore >= 50 ? 'attention' : 'critical'

  const fatiguedItems = fatiguedCandidates
    .sort(
      (a, b) =>
        (a.risk === b.risk ? 0 : a.risk === 'fatigued' ? -1 : 1) ||
        b.snoozeCount - a.snoozeCount ||
        b.urgencyScore - a.urgencyScore ||
        a.id - b.id,
    )
    .slice(0, maxFatiguedItems)
    .map(({ urgencyScore: _u, ...rest }) => rest)

  return {
    totalPending: pending.length,
    snoozedCount,
    totalSnoozes,
    fatiguedCount,
    watchCount,
    healthScore,
    healthStatus,
    fatiguedItems,
  }
}

export type TodoReminderV15BatchGroupBy = 'bucket' | 'author' | 'category'

export interface TodoReminderV15DigestBatch {
  key: string
  label: string
  totalCount: number
  highPriorityCount: number
  hasMore: boolean
  items: EnrichedTodoReminderItem[]
}

const V15_BUCKET_LABELS: Record<ReminderBucket, string> = {
  overdue: '已逾期',
  today: '今日到期',
  upcoming: '即将到来',
  snoozed: '已延后',
  unscheduled: '未排期',
}

const V15_BUCKET_ORDER: ReminderBucket[] = [
  'overdue',
  'today',
  'upcoming',
  'snoozed',
  'unscheduled',
]

export function buildTodoReminderV15DigestBatches(
  model: ReminderCenterModel,
  options?: {
    groupBy?: TodoReminderV15BatchGroupBy
    maxItemsPerBatch?: number
    includeUnscheduled?: boolean
  },
): TodoReminderV15DigestBatch[] {
  const groupBy = options?.groupBy ?? 'bucket'
  const maxItemsPerBatch = Math.max(1, options?.maxItemsPerBatch ?? 5)
  const includeUnscheduled = options?.includeUnscheduled ?? true

  const pending = model.items.filter(
    (it) => !it.done && (includeUnscheduled || it.bucket !== 'unscheduled'),
  )
  if (pending.length === 0) return []

  const groups = new Map<string, EnrichedTodoReminderItem[]>()
  for (const item of pending) {
    let key: string
    if (groupBy === 'bucket') {
      key = item.bucket
    } else if (groupBy === 'author') {
      key = item.author?.trim() || 'tangwz'
    } else {
      key = item.category?.trim() || '未分类'
    }
    const list = groups.get(key)
    if (list) list.push(item)
    else groups.set(key, [item])
  }

  const keys = [...groups.keys()]
  if (groupBy === 'bucket') {
    keys.sort(
      (a, b) =>
        V15_BUCKET_ORDER.indexOf(a as ReminderBucket) -
        V15_BUCKET_ORDER.indexOf(b as ReminderBucket),
    )
  } else {
    keys.sort((a, b) => (groups.get(b)?.length ?? 0) - (groups.get(a)?.length ?? 0) || a.localeCompare(b))
  }

  return keys.map((key) => {
    const sorted = [...(groups.get(key) ?? [])].sort(
      (a, b) => b.urgencyScore - a.urgencyScore || a.id - b.id,
    )
    const label = groupBy === 'bucket' ? V15_BUCKET_LABELS[key as ReminderBucket] : key
    return {
      key,
      label,
      totalCount: sorted.length,
      highPriorityCount: sorted.filter((it) => it.priority === 'high').length,
      hasMore: sorted.length > maxItemsPerBatch,
      items: sorted.slice(0, maxItemsPerBatch),
    }
  })
}

export interface TodoReminderV15StreakAndEscalationSummary {
  activeStreakCount: number
  maxStreak: number
  totalStreakPoints: number
  criticalCount: number
  warnCount: number
  gentleCount: number
}

export function summarizeTodoReminderV15StreakAndEscalation(
  model: ReminderCenterModel,
): TodoReminderV15StreakAndEscalationSummary {
  const pending = model.items.filter((it) => !it.done)
  let activeStreakCount = 0
  let maxStreak = 0
  let totalStreakPoints = 0
  let criticalCount = 0
  let warnCount = 0
  let gentleCount = 0

  for (const item of pending) {
    const streak = Math.max(0, item.streakCount || 0)
    if (streak > 0) {
      activeStreakCount += 1
      totalStreakPoints += streak
      if (streak > maxStreak) maxStreak = streak
    }
    if (item.escalationTier === 'critical') criticalCount += 1
    else if (item.escalationTier === 'warn') warnCount += 1
    else if (item.escalationTier === 'gentle') gentleCount += 1
  }

  return {
    activeStreakCount,
    maxStreak,
    totalStreakPoints,
    criticalCount,
    warnCount,
    gentleCount,
  }
}

export function formatV15ReminderDigestText(
  snoozeHealth: TodoReminderV15SnoozeHealthReport,
  batches: TodoReminderV15DigestBatch[],
  streakSummary?: TodoReminderV15StreakAndEscalationSummary,
): string {
  if (snoozeHealth.totalPending === 0) {
    return '【提醒摘要 v15】当前暂无待办事项'
  }

  const statusLabel =
    snoozeHealth.healthStatus === 'healthy'
      ? '状态良好'
      : snoozeHealth.healthStatus === 'attention'
        ? '需关注延后'
        : '延后疲劳预警'

  const lines = [
    `【提醒摘要 v15】共 ${snoozeHealth.totalPending} 项待办，健康度 ${snoozeHealth.healthScore} 分（${statusLabel}）`,
  ]

  if (batches.length > 0) {
    const batchSummary = batches.map((b) => `${b.label} ${b.totalCount} 项`).join('、')
    lines.push(`分组概览：${batchSummary}`)
  }

  if (streakSummary && (streakSummary.criticalCount > 0 || streakSummary.maxStreak > 0)) {
    lines.push(
      `升级与连击：严重逾期 ${streakSummary.criticalCount} 项，最长连击 ${streakSummary.maxStreak} 次`,
    )
  }

  return lines.join('\n')
}

export interface TodoReminderV16QuietHoursOptions {
  startHour?: number
  endHour?: number
}

export interface TodoReminderV16QuietHoursStatus {
  inQuietHours: boolean
  currentHour: number
  startHour: number
  endHour: number
  nextActiveAtMs: number
  nextActiveLabel: string
}

function normalizeHourV16(hour: number | undefined, fallback: number): number {
  if (typeof hour !== 'number' || !Number.isFinite(hour)) return fallback
  const floored = Math.floor(hour)
  return ((floored % 24) + 24) % 24
}

function pad2V16(n: number): string {
  return String(n).padStart(2, '0')
}

function formatLocalIsoMinuteV16(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad2V16(d.getMonth() + 1)}-${pad2V16(d.getDate())}T${pad2V16(d.getHours())}:${pad2V16(d.getMinutes())}`
}

export function evaluateTodoReminderV16QuietHours(
  nowMs: number = Date.now(),
  options: TodoReminderV16QuietHoursOptions = {},
): TodoReminderV16QuietHoursStatus {
  const startHour = normalizeHourV16(options.startHour, 22)
  const endHour = normalizeHourV16(options.endHour, 8)
  const now = new Date(nowMs)
  const currentHour = now.getHours()

  let inQuietHours = false
  if (startHour < endHour) {
    inQuietHours = currentHour >= startHour && currentHour < endHour
  } else if (startHour > endHour) {
    inQuietHours = currentHour >= startHour || currentHour < endHour
  }

  let nextActiveAtMs = nowMs
  if (inQuietHours) {
    const next = new Date(nowMs)
    next.setMinutes(0, 0, 0)
    if (startHour > endHour && currentHour >= startHour) {
      next.setDate(next.getDate() + 1)
    }
    next.setHours(endHour)
    nextActiveAtMs = next.getTime()
  }

  const nextDate = new Date(nextActiveAtMs)
  const nextActiveLabel = inQuietHours
    ? `${pad2V16(nextDate.getHours())}:${pad2V16(nextDate.getMinutes())}`
    : '立即可达'

  return {
    inQuietHours,
    currentHour,
    startHour,
    endHour,
    nextActiveAtMs,
    nextActiveLabel,
  }
}

export interface TodoReminderV16RescheduleOptions {
  maxSuggestions?: number
  minSnoozeCount?: number
  quietHours?: TodoReminderV16QuietHoursOptions
}

export interface TodoReminderV16RescheduleSuggestion {
  id: number
  content: string
  author: string
  currentBucket: ReminderBucket
  snoozeCount: number
  escalationTier: EscalationTier
  suggestedDueAtMs: number
  suggestedDueAtIso: string
  reason: string
  actionLabel: string
}

export interface TodoReminderV16ReschedulePlan {
  totalCandidates: number
  suggestions: TodoReminderV16RescheduleSuggestion[]
}

export function suggestTodoReminderV16Reschedules(
  model: ReminderCenterModel,
  nowMs: number = Date.now(),
  options: TodoReminderV16RescheduleOptions = {},
): TodoReminderV16ReschedulePlan {
  const maxSuggestions = Math.max(1, options.maxSuggestions ?? 5)
  const minSnoozeCount = Math.max(1, options.minSnoozeCount ?? 2)

  const candidates = model.items
    .filter(
      (it) =>
        !it.done &&
        (it.bucket === 'overdue' || it.snoozeCount >= minSnoozeCount),
    )
    .sort((a, b) => b.urgencyScore - a.urgencyScore || a.id - b.id)

  const suggestions: TodoReminderV16RescheduleSuggestion[] = candidates
    .slice(0, maxSuggestions)
    .map((item) => {
      const offsetMinutes =
        item.escalationTier === 'critical'
          ? 30
          : item.escalationTier === 'warn'
            ? 60
            : item.snoozeCount >= minSnoozeCount
              ? 180
              : 120

      let suggestedDueAtMs = nowMs + offsetMinutes * 60 * 1000
      const qh = evaluateTodoReminderV16QuietHours(suggestedDueAtMs, options.quietHours)
      if (qh.inQuietHours) {
        suggestedDueAtMs = qh.nextActiveAtMs
      }

      const reason =
        item.bucket === 'overdue' && item.snoozeCount >= minSnoozeCount
          ? `已逾期且累计延后 ${item.snoozeCount} 次`
          : item.bucket === 'overdue'
            ? '当前已逾期，建议尽快重新排期'
            : `已连续延后 ${item.snoozeCount} 次，建议明确新时间`

      const actionLabel =
        item.escalationTier === 'critical' ? '优先重排' : '延后至合适时段'

      return {
        id: item.id,
        content: item.content,
        author: item.author,
        currentBucket: item.bucket,
        snoozeCount: item.snoozeCount,
        escalationTier: item.escalationTier,
        suggestedDueAtMs,
        suggestedDueAtIso: formatLocalIsoMinuteV16(suggestedDueAtMs),
        reason,
        actionLabel,
      }
    })

  return {
    totalCandidates: candidates.length,
    suggestions,
  }
}

export interface TodoReminderV16PriorityItem {
  id: number
  content: string
  author: string
  priority: TodoPriority
  bucket: ReminderBucket
  escalationTier: EscalationTier
  snoozeCount: number
  baseUrgencyScore: number
  escalationPriorityScore: number
  rank: number
}

export interface TodoReminderV16EscalationPriorityReport {
  totalPending: number
  criticalCount: number
  highUrgencyCount: number
  topItemId: number | null
  rankedItems: TodoReminderV16PriorityItem[]
}

const V16_ESCALATION_BONUS: Record<EscalationTier, number> = {
  none: 0,
  gentle: 15,
  warn: 35,
  critical: 60,
}

export function scoreTodoReminderV16EscalationPriority(
  model: ReminderCenterModel,
  options: { maxItems?: number } = {},
): TodoReminderV16EscalationPriorityReport {
  const pending = model.items.filter((it) => !it.done)
  const maxItems = Math.max(1, options.maxItems ?? (pending.length || 1))

  const scored = pending
    .map((item) => {
      const escalationBonus = V16_ESCALATION_BONUS[item.escalationTier] ?? 0
      const snoozeBonus = Math.min(30, Math.max(0, item.snoozeCount) * 6)
      const escalationPriorityScore = item.urgencyScore + escalationBonus + snoozeBonus
      return {
        id: item.id,
        content: item.content,
        author: item.author,
        priority: item.priority,
        bucket: item.bucket,
        escalationTier: item.escalationTier,
        snoozeCount: item.snoozeCount,
        baseUrgencyScore: item.urgencyScore,
        escalationPriorityScore,
        rank: 0,
      }
    })
    .sort((a, b) => b.escalationPriorityScore - a.escalationPriorityScore || a.id - b.id)

  scored.forEach((it, idx) => {
    it.rank = idx + 1
  })

  const criticalCount = scored.filter((it) => it.escalationTier === 'critical').length
  const highUrgencyCount = scored.filter((it) => it.escalationPriorityScore >= 120).length

  return {
    totalPending: scored.length,
    criticalCount,
    highUrgencyCount,
    topItemId: scored.length > 0 ? scored[0].id : null,
    rankedItems: scored.slice(0, maxItems),
  }
}

export interface TodoReminderV17AuthorDigestEntry {
  author: string
  totalPending: number
  overdueCount: number
  dueSoonCount: number
  highPriorityCount: number
  criticalCount: number
  topUrgencyScore: number
  topItemId: number | null
}

export interface TodoReminderV17AuthorDigestReport {
  totalPending: number
  busiestAuthor: string | null
  authors: TodoReminderV17AuthorDigestEntry[]
}

export function buildTodoReminderV17AuthorDigest(
  model: ReminderCenterModel,
): TodoReminderV17AuthorDigestReport {
  const byAuthor = new Map<string, ReminderCenterItem[]>()
  for (const item of model.items) {
    if (item.done) continue
    const key = item.author || 'unknown'
    const list = byAuthor.get(key)
    if (list) {
      list.push(item)
    } else {
      byAuthor.set(key, [item])
    }
  }

  const authors: TodoReminderV17AuthorDigestEntry[] = []
  for (const [author, list] of byAuthor.entries()) {
    const sorted = [...list].sort((a, b) => b.urgencyScore - a.urgencyScore || a.id - b.id)
    const top = sorted[0]
    authors.push({
      author,
      totalPending: list.length,
      overdueCount: list.filter((it) => it.bucket === 'overdue').length,
      dueSoonCount: list.filter((it) => it.isDueSoon).length,
      highPriorityCount: list.filter((it) => it.priority === 'high').length,
      criticalCount: list.filter((it) => it.escalationTier === 'critical').length,
      topUrgencyScore: top ? top.urgencyScore : 0,
      topItemId: top ? top.id : null,
    })
  }

  authors.sort(
    (a, b) =>
      b.totalPending - a.totalPending ||
      b.topUrgencyScore - a.topUrgencyScore ||
      a.author.localeCompare(b.author),
  )

  return {
    totalPending: authors.reduce((sum, entry) => sum + entry.totalPending, 0),
    busiestAuthor: authors.length > 0 ? authors[0].author : null,
    authors,
  }
}

export interface TodoReminderV17CategoryCluster {
  category: string
  count: number
  overdueCount: number
  highPriorityCount: number
  avgUrgencyScore: number
  itemIds: number[]
}

export function detectTodoReminderV17CategoryClusters(
  model: ReminderCenterModel,
  options: { minCount?: number } = {},
): TodoReminderV17CategoryCluster[] {
  const minCount = Math.max(1, options.minCount ?? 1)
  const groups = new Map<string, ReminderCenterItem[]>()

  for (const item of model.items) {
    if (item.done) continue
    const cat = (item.category ?? '').trim() || '未分类'
    const list = groups.get(cat)
    if (list) {
      list.push(item)
    } else {
      groups.set(cat, [item])
    }
  }

  const clusters: TodoReminderV17CategoryCluster[] = []
  for (const [category, list] of groups.entries()) {
    if (list.length < minCount) continue
    const totalUrgency = list.reduce((sum, it) => sum + it.urgencyScore, 0)
    clusters.push({
      category,
      count: list.length,
      overdueCount: list.filter((it) => it.bucket === 'overdue').length,
      highPriorityCount: list.filter((it) => it.priority === 'high').length,
      avgUrgencyScore: Math.round(totalUrgency / list.length),
      itemIds: list.map((it) => it.id),
    })
  }

  return clusters.sort(
    (a, b) =>
      b.count - a.count ||
      b.avgUrgencyScore - a.avgUrgencyScore ||
      a.category.localeCompare(b.category),
  )
}

export interface TodoReminderV17FocusBatchOptions {
  maxItems?: number
  includeUnscheduled?: boolean
  author?: string
}

export interface TodoReminderV17FocusBatchItem {
  id: number
  content: string
  author: string
  priority: TodoPriority
  bucket: ReminderBucket
  urgencyScore: number
  estimatedMinutes: number
}

export interface TodoReminderV17FocusBatchPlan {
  totalEligible: number
  estimatedMinutes: number
  summaryLabel: string
  items: TodoReminderV17FocusBatchItem[]
}

const V17_ESTIMATED_MINUTES_BY_PRIORITY: Record<TodoPriority, number> = {
  high: 25,
  medium: 15,
  normal: 10,
}

export function planTodoReminderV17FocusBatch(
  model: ReminderCenterModel,
  options: TodoReminderV17FocusBatchOptions = {},
): TodoReminderV17FocusBatchPlan {
  const maxItems = Math.max(1, options.maxItems ?? 5)
  const includeUnscheduled = options.includeUnscheduled ?? false
  const authorFilter = options.author?.trim()

  const eligible = model.items
    .filter((it) => {
      if (it.done) return false
      if (!includeUnscheduled && it.bucket === 'unscheduled') return false
      if (authorFilter && it.author !== authorFilter) return false
      return true
    })
    .sort((a, b) => b.urgencyScore - a.urgencyScore || a.id - b.id)

  const selected = eligible.slice(0, maxItems).map((it) => ({
    id: it.id,
    content: it.content,
    author: it.author,
    priority: it.priority,
    bucket: it.bucket,
    urgencyScore: it.urgencyScore,
    estimatedMinutes: V17_ESTIMATED_MINUTES_BY_PRIORITY[it.priority],
  }))

  const estimatedMinutes = selected.reduce((sum, it) => sum + it.estimatedMinutes, 0)
  const summaryLabel =
    selected.length === 0
      ? '暂无待专注事项'
      : `精选 ${selected.length} 项 · 预计 ${estimatedMinutes} 分钟`

  return {
    totalEligible: eligible.length,
    estimatedMinutes,
    summaryLabel,
    items: selected,
  }
}

export interface TodoReminderV18DailyLoadDay {
  dateKey: string
  dayLabel: string
  totalCount: number
  highPriorityCount: number
  recurringCount: number
  itemIds: number[]
}

export interface TodoReminderV18DailyLoadForecast {
  overdueCount: number
  unscheduledCount: number
  totalInWindow: number
  peakDateKey: string | null
  days: TodoReminderV18DailyLoadDay[]
}

function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function buildTodoReminderV18DailyLoadForecast(
  model: ReminderCenterModel,
  nowMs: number = Date.now(),
  options: { days?: number } = {},
): TodoReminderV18DailyLoadForecast {
  const horizonDays = Math.max(1, Math.floor(options.days ?? 7))
  const nowDate = new Date(nowMs)
  const startOfToday = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate(),
  ).getTime()

  const days: TodoReminderV18DailyLoadDay[] = []
  const dayMap = new Map<string, TodoReminderV18DailyLoadDay>()

  for (let i = 0; i < horizonDays; i++) {
    const d = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() + i)
    const dateKey = formatLocalDateKey(d)
    const dayLabel =
      i === 0
        ? '今天'
        : i === 1
          ? '明天'
          : `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`
    const entry: TodoReminderV18DailyLoadDay = {
      dateKey,
      dayLabel,
      totalCount: 0,
      highPriorityCount: 0,
      recurringCount: 0,
      itemIds: [],
    }
    days.push(entry)
    dayMap.set(dateKey, entry)
  }

  let overdueCount = 0
  let unscheduledCount = 0
  let totalInWindow = 0

  for (const item of model.items) {
    if (item.done) continue
    if (item.dueMs === null) {
      unscheduledCount += 1
      continue
    }
    if (item.dueMs < startOfToday) {
      overdueCount += 1
      continue
    }
    const key = formatLocalDateKey(new Date(item.dueMs))
    const bucket = dayMap.get(key)
    if (!bucket) continue
    bucket.totalCount += 1
    if (item.priority === 'high') bucket.highPriorityCount += 1
    if (item.repeat !== 'none') bucket.recurringCount += 1
    bucket.itemIds.push(item.id)
    totalInWindow += 1
  }

  let peakDateKey: string | null = null
  let peakTotal = 0
  let peakHigh = -1
  for (const day of days) {
    if (day.totalCount === 0) continue
    if (
      day.totalCount > peakTotal ||
      (day.totalCount === peakTotal && day.highPriorityCount > peakHigh)
    ) {
      peakTotal = day.totalCount
      peakHigh = day.highPriorityCount
      peakDateKey = day.dateKey
    }
  }

  return {
    overdueCount,
    unscheduledCount,
    totalInWindow,
    peakDateKey,
    days,
  }
}

export type TodoReminderV18StaleReason = 'snoozed' | 'overdue' | 'both'

export interface TodoReminderV18StaleItem {
  id: number
  content: string
  author: string
  snoozeCount: number
  overdueHours: number
  reason: TodoReminderV18StaleReason
  escalationTier: EscalationTier
  suggestedAction: string
}

export interface TodoReminderV18StaleReport {
  totalStale: number
  items: TodoReminderV18StaleItem[]
}

export function detectTodoReminderV18StaleItems(
  model: ReminderCenterModel,
  nowMs: number = Date.now(),
  options: { minSnoozeCount?: number; minOverdueHours?: number } = {},
): TodoReminderV18StaleReport {
  const minSnoozeCount = Math.max(1, options.minSnoozeCount ?? 2)
  const minOverdueHours = Math.max(1, options.minOverdueHours ?? 24)

  const staleItems: TodoReminderV18StaleItem[] = []
  for (const item of model.items) {
    if (item.done) continue
    const overdueHours =
      item.dueMs !== null && item.dueMs < nowMs
        ? Math.max(1, Math.round((nowMs - item.dueMs) / 3_600_000))
        : 0
    const isSnoozedStale = item.snoozeCount >= minSnoozeCount
    const isOverdueStale = overdueHours >= minOverdueHours

    if (!isSnoozedStale && !isOverdueStale) continue

    const reason: TodoReminderV18StaleReason =
      isSnoozedStale && isOverdueStale ? 'both' : isSnoozedStale ? 'snoozed' : 'overdue'
    const suggestedAction =
      reason === 'both'
        ? '多次顺延且已久未处理，建议拆分为更小步骤或重新约定时间'
        : reason === 'snoozed'
          ? '已多次顺延，建议确认是否仍需执行或直接清理'
          : '已逾期较久，建议今日优先收尾或重新排期'

    staleItems.push({
      id: item.id,
      content: item.content,
      author: item.author,
      snoozeCount: item.snoozeCount,
      overdueHours,
      reason,
      escalationTier: item.escalationTier,
      suggestedAction,
    })
  }

  staleItems.sort(
    (a, b) =>
      b.snoozeCount - a.snoozeCount ||
      b.overdueHours - a.overdueHours ||
      a.id - b.id,
  )

  return {
    totalStale: staleItems.length,
    items: staleItems,
  }
}

export interface TodoReminderV18AuthorLoad {
  pendingCount: number
  overdueCount: number
  highPriorityCount: number
  totalUrgencyScore: number
}

export interface TodoReminderV18CoupleBalanceReport {
  tangwz: TodoReminderV18AuthorLoad
  lixq: TodoReminderV18AuthorLoad
  otherCount: number
  heavierAuthor: 'tangwz' | 'lixq' | 'balanced'
  gapCount: number
  summaryLabel: string
}

export function summarizeTodoReminderV18CoupleBalance(
  model: ReminderCenterModel,
): TodoReminderV18CoupleBalanceReport {
  const tangwz: TodoReminderV18AuthorLoad = {
    pendingCount: 0,
    overdueCount: 0,
    highPriorityCount: 0,
    totalUrgencyScore: 0,
  }
  const lixq: TodoReminderV18AuthorLoad = {
    pendingCount: 0,
    overdueCount: 0,
    highPriorityCount: 0,
    totalUrgencyScore: 0,
  }
  let otherCount = 0

  for (const item of model.items) {
    if (item.done) continue
    const target =
      item.author === 'tangwz' ? tangwz : item.author === 'lixq' ? lixq : null
    if (!target) {
      otherCount += 1
      continue
    }
    target.pendingCount += 1
    if (item.bucket === 'overdue') target.overdueCount += 1
    if (item.priority === 'high') target.highPriorityCount += 1
    target.totalUrgencyScore += item.urgencyScore
  }

  const gapCount = Math.abs(tangwz.pendingCount - lixq.pendingCount)
  let heavierAuthor: 'tangwz' | 'lixq' | 'balanced' = 'balanced'
  if (tangwz.pendingCount > lixq.pendingCount) {
    heavierAuthor = 'tangwz'
  } else if (lixq.pendingCount > tangwz.pendingCount) {
    heavierAuthor = 'lixq'
  } else if (tangwz.totalUrgencyScore > lixq.totalUrgencyScore) {
    heavierAuthor = 'tangwz'
  } else if (lixq.totalUrgencyScore > tangwz.totalUrgencyScore) {
    heavierAuthor = 'lixq'
  }

  const summaryLabel =
    heavierAuthor === 'balanced'
      ? '双方待办均衡'
      : gapCount === 0
        ? `${heavierAuthor === 'tangwz' ? 'Tangwz' : 'Lixq'} 紧急度更高`
        : `${heavierAuthor === 'tangwz' ? 'Tangwz' : 'Lixq'} 待办多 ${gapCount} 项`

  return {
    tangwz,
    lixq,
    otherCount,
    heavierAuthor,
    gapCount,
    summaryLabel,
  }
}

export interface TodoReminderDigest {
  generatedAt: string
  totalPending: number
  overdueCount: number
  todayCount: number
  dueSoonCount: number
  highPriorityCount: number
  topFocusItems: EnrichedTodoReminderItem[]
  headline: string
}

export interface OverdueEscalationSummary {
  totalOverdue: number
  criticalCount: number
  warnCount: number
  gentleCount: number
  highestTier: EscalationTier
  summaryLabel: string
  topEscalated: EnrichedTodoReminderItem[]
}

export function buildTodoReminderDigest(
  todos: TodoItemInput[],
  reminders: TodoReminderMap,
  now: number | Date = Date.now(),
  maxFocusItems = 3,
): TodoReminderDigest {
  const nowMs = typeof now === 'number' ? now : now.getTime()
  const model = buildReminderCenterModel(todos, reminders, nowMs)
  const pending = model.items.filter((item) => !item.done)
  const limit = Math.max(1, Math.floor(maxFocusItems))

  const topFocusItems = [...pending]
    .sort((a, b) => {
      if (b.urgencyScore !== a.urgencyScore) return b.urgencyScore - a.urgencyScore
      const aDue = a.dueMs ?? Number.POSITIVE_INFINITY
      const bDue = b.dueMs ?? Number.POSITIVE_INFINITY
      if (aDue !== bDue) return aDue - bDue
      return a.id - b.id
    })
    .slice(0, limit)

  const { overdueCount, todayCount, dueSoonCount, highPriorityPending } = model.summary
  let headline = '暂无待办'
  if (pending.length > 0) {
    const parts: string[] = []
    if (overdueCount > 0) parts.push(`已逾期 ${overdueCount} 项`)
    if (todayCount > 0) parts.push(`今日待办 ${todayCount} 项`)
    if (dueSoonCount > 0) parts.push(`即将到期 ${dueSoonCount} 项`)
    headline = parts.length > 0 ? parts.join('，') : `共 ${pending.length} 项待办`
  }

  return {
    generatedAt: new Date(nowMs).toISOString(),
    totalPending: pending.length,
    overdueCount,
    todayCount,
    dueSoonCount,
    highPriorityCount: highPriorityPending,
    topFocusItems,
    headline,
  }
}

export function buildOverdueEscalationSummary(
  todos: TodoItemInput[],
  reminders: TodoReminderMap,
  now: number | Date = Date.now(),
  maxItems = 5,
): OverdueEscalationSummary {
  const nowMs = typeof now === 'number' ? now : now.getTime()
  const model = buildReminderCenterModel(todos, reminders, nowMs)
  const overdue = model.items.filter((item) => !item.done && item.bucket === 'overdue')

  let criticalCount = 0
  let warnCount = 0
  let gentleCount = 0
  for (const item of overdue) {
    if (item.escalationTier === 'critical') criticalCount += 1
    else if (item.escalationTier === 'warn') warnCount += 1
    else if (item.escalationTier === 'gentle') gentleCount += 1
  }

  const highestTier: EscalationTier =
    criticalCount > 0 ? 'critical' : warnCount > 0 ? 'warn' : gentleCount > 0 ? 'gentle' : 'none'

  const summaryLabel =
    overdue.length === 0
      ? '无逾期升级项'
      : criticalCount > 0
        ? `严重逾期 ${criticalCount} 项（共 ${overdue.length} 项逾期）`
        : warnCount > 0
          ? `警告逾期 ${warnCount} 项（共 ${overdue.length} 项逾期）`
          : `轻度逾期 ${overdue.length} 项`

  const limit = Math.max(1, Math.floor(maxItems))
  const topEscalated = [...overdue]
    .sort((a, b) => b.urgencyScore - a.urgencyScore || (a.dueMs ?? 0) - (b.dueMs ?? 0) || a.id - b.id)
    .slice(0, limit)

  return {
    totalOverdue: overdue.length,
    criticalCount,
    warnCount,
    gentleCount,
    highestTier,
    summaryLabel,
    topEscalated,
  }
}

export function computeSnoozeUntil(
  nowMs: number,
  durationMinutes: number,
  maxSnoozeHours = 72,
): string {
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now()
  const maxMinutes = Math.max(1, Math.floor(maxSnoozeHours * 60))
  const clampedMinutes = Math.min(maxMinutes, Math.max(1, Math.round(durationMinutes)))
  return new Date(safeNow + clampedMinutes * 60_000).toISOString()
}

export function computeNextRecurringDueAt(
  dueAt: string,
  repeat: TodoRepeatRule,
  nowMs?: number,
): string | null {
  if (repeat === 'none') return null
  const baseMs = parseDueMs(dueAt)
  if (baseMs === null) return null

  const stepDate = (d: Date): Date => {
    const next = new Date(d.getTime())
    if (repeat === 'daily') {
      next.setDate(next.getDate() + 1)
    } else if (repeat === 'weekly') {
      next.setDate(next.getDate() + 7)
    } else if (repeat === 'biweekly') {
      next.setDate(next.getDate() + 14)
    } else if (repeat === 'monthly') {
      const targetDay = next.getDate()
      next.setMonth(next.getMonth() + 1)
      if (next.getDate() !== targetDay) {
        next.setDate(0)
      }
    } else if (repeat === 'workdays') {
      do {
        next.setDate(next.getDate() + 1)
      } while (next.getDay() === 0 || next.getDay() === 6)
    }
    return next
  }

  let candidate = stepDate(new Date(baseMs))
  if (typeof nowMs === 'number' && Number.isFinite(nowMs)) {
    let guard = 0
    while (candidate.getTime() <= nowMs && guard < 400) {
      candidate = stepDate(candidate)
      guard += 1
    }
  }
  return candidate.toISOString()
}

export interface QuietHoursFilterResult {
  inQuietHours: boolean
  deliverable: EnrichedTodoReminderItem[]
  deferred: EnrichedTodoReminderItem[]
}

export function filterRemindersForQuietHours(
  items: readonly EnrichedTodoReminderItem[],
  quietStartHour: number,
  quietEndHour: number,
  now: number | Date = Date.now(),
  allowCritical = true,
): QuietHoursFilterResult {
  const nowDate = typeof now === 'number' ? new Date(now) : now
  const hour = nowDate.getHours()
  const start = ((Math.floor(quietStartHour) % 24) + 24) % 24
  const end = ((Math.floor(quietEndHour) % 24) + 24) % 24

  const inQuietHours =
    start === end
      ? false
      : start < end
        ? hour >= start && hour < end
        : hour >= start || hour < end

  if (!inQuietHours) {
    return { inQuietHours: false, deliverable: [...items], deferred: [] }
  }

  const deliverable: EnrichedTodoReminderItem[] = []
  const deferred: EnrichedTodoReminderItem[] = []
  for (const item of items) {
    if (allowCritical && (item.escalationTier === 'critical' || item.priority === 'high')) {
      deliverable.push(item)
    } else {
      deferred.push(item)
    }
  }
  return { inQuietHours: true, deliverable, deferred }
}

export interface SnoozePolicyEvaluation {
  id: number
  canSnooze: boolean
  remainingSnoozes: number
  shouldEscalate: boolean
  recommendedPreset: '1h' | '3h' | 'tomorrow9' | null
  reason: string
}

export function evaluateSnoozeEscalationPolicy(
  item: Pick<EnrichedTodoReminderItem, 'id' | 'priority' | 'snoozeCount' | 'escalationTier'>,
  maxSnoozes = 3,
): SnoozePolicyEvaluation {
  const safeMax = Math.max(1, Math.floor(maxSnoozes))
  const used = Math.max(0, Math.floor(item.snoozeCount))
  const remainingSnoozes = Math.max(0, safeMax - used)

  if (item.escalationTier === 'critical' || remainingSnoozes === 0) {
    return {
      id: item.id,
      canSnooze: false,
      remainingSnoozes: 0,
      shouldEscalate: true,
      recommendedPreset: null,
      reason:
        item.escalationTier === 'critical'
          ? '已达到严重逾期升级阈值，建议立即处理或拆解任务'
          : `已达最大顺延次数（${safeMax} 次），请优先完成或重新排期`,
    }
  }

  const recommendedPreset: '1h' | '3h' | 'tomorrow9' =
    item.priority === 'high' ? '1h' : item.priority === 'medium' ? '3h' : 'tomorrow9'

  return {
    id: item.id,
    canSnooze: true,
    remainingSnoozes,
    shouldEscalate: item.escalationTier === 'warn',
    recommendedPreset,
    reason:
      item.escalationTier === 'warn'
        ? `还可顺延 ${remainingSnoozes} 次（已重点催办，建议短时顺延）`
        : `还可顺延 ${remainingSnoozes} 次`,
  }
}

export interface ReminderDigestBucketGroup {
  bucket: ReminderBucket
  count: number
  highPriorityCount: number
  items: EnrichedTodoReminderItem[]
}

export interface BatchReminderDigest {
  totalActionable: number
  groups: Record<ReminderBucket, ReminderDigestBucketGroup>
}

export function groupRemindersByDigestBucket(
  items: readonly EnrichedTodoReminderItem[],
): BatchReminderDigest {
  const makeGroup = (bucket: ReminderBucket): ReminderDigestBucketGroup => ({
    bucket,
    count: 0,
    highPriorityCount: 0,
    items: [],
  })

  const groups: Record<ReminderBucket, ReminderDigestBucketGroup> = {
    overdue: makeGroup('overdue'),
    today: makeGroup('today'),
    upcoming: makeGroup('upcoming'),
    snoozed: makeGroup('snoozed'),
    unscheduled: makeGroup('unscheduled'),
  }

  let totalActionable = 0
  for (const item of items) {
    if (item.done) continue
    const group = groups[item.bucket]
    group.items.push(item)
    group.count += 1
    if (item.priority === 'high') {
      group.highPriorityCount += 1
    }
    if (item.bucket === 'overdue' || item.bucket === 'today') {
      totalActionable += 1
    }
  }

  return { totalActionable, groups }
}

export interface QuietHoursWindow {
  startHour: number
  endHour: number
}

export interface QuietHoursSnoozeInput {
  nowMs: number
  delayMinutes: number
  quietHours?: QuietHoursWindow
  minBufferMinutes?: number
}

export interface QuietHoursSnoozeResult {
  targetMs: number
  targetIso: string
  shiftedByQuietHours: boolean
  deferredMinutes: number
}

function isHourInQuietWindow(hour: number, window: QuietHoursWindow): boolean {
  const start = ((Math.floor(window.startHour) % 24) + 24) % 24
  const end = ((Math.floor(window.endHour) % 24) + 24) % 24
  if (start === end) return false
  if (start < end) {
    return hour >= start && hour < end
  }
  return hour >= start || hour < end
}

export function computeQuietHoursAwareSnooze(
  input: QuietHoursSnoozeInput,
): QuietHoursSnoozeResult {
  const safeDelay = Math.max(1, Math.round(input.delayMinutes))
  const rawTargetMs = input.nowMs + safeDelay * 60_000
  const bufferMs = Math.max(0, Math.round(input.minBufferMinutes ?? 0)) * 60_000

  if (!input.quietHours) {
    return {
      targetMs: rawTargetMs,
      targetIso: new Date(rawTargetMs).toISOString(),
      shiftedByQuietHours: false,
      deferredMinutes: 0,
    }
  }

  const targetDate = new Date(rawTargetMs)
  const hour = targetDate.getUTCHours()

  if (!isHourInQuietWindow(hour, input.quietHours)) {
    return {
      targetMs: rawTargetMs,
      targetIso: targetDate.toISOString(),
      shiftedByQuietHours: false,
      deferredMinutes: 0,
    }
  }

  const endHour = ((Math.floor(input.quietHours.endHour) % 24) + 24) % 24
  const shifted = new Date(rawTargetMs)
  shifted.setUTCHours(endHour, 0, 0, 0)
  if (shifted.getTime() <= rawTargetMs) {
    shifted.setUTCDate(shifted.getUTCDate() + 1)
  }

  const finalMs = shifted.getTime() + bufferMs
  return {
    targetMs: finalMs,
    targetIso: new Date(finalMs).toISOString(),
    shiftedByQuietHours: true,
    deferredMinutes: Math.max(0, Math.round((finalMs - rawTargetMs) / 60_000)),
  }
}

export interface WorkloadBalanceOptions {
  maxDailyFocusItems?: number
  overdueWeight?: number
  snoozePenalty?: number
  streakBonus?: number
  highPriorityBonus?: number
}

export interface ScoredReminderDigestItem {
  item: EnrichedTodoReminderItem
  compositeScore: number
  recommendedSlot: 'now' | 'today' | 'defer'
  rationale: string
}

export interface AuthorWorkloadSummary {
  pending: number
  overdue: number
  highPriority: number
}

export interface WorkloadBalancedDigest {
  focusNow: ScoredReminderDigestItem[]
  queueToday: ScoredReminderDigestItem[]
  deferrable: ScoredReminderDigestItem[]
  overloadCount: number
  authorBreakdown: Record<string, AuthorWorkloadSummary>
}

export function buildWorkloadBalancedDigest(
  items: readonly EnrichedTodoReminderItem[],
  options: WorkloadBalanceOptions = {},
): WorkloadBalancedDigest {
  const maxFocus = Math.max(1, Math.round(options.maxDailyFocusItems ?? 5))
  const overdueWeight = options.overdueWeight ?? 30
  const snoozePenalty = options.snoozePenalty ?? 8
  const streakBonus = options.streakBonus ?? 4
  const highPriorityBonus = options.highPriorityBonus ?? 25

  const authorBreakdown: Record<string, AuthorWorkloadSummary> = {}
  const scored: ScoredReminderDigestItem[] = []

  for (const item of items) {
    if (item.done) continue

    const authorKey = item.author || 'unknown'
    if (!authorBreakdown[authorKey]) {
      authorBreakdown[authorKey] = { pending: 0, overdue: 0, highPriority: 0 }
    }
    authorBreakdown[authorKey].pending += 1
    if (item.bucket === 'overdue') authorBreakdown[authorKey].overdue += 1
    if (item.priority === 'high') authorBreakdown[authorKey].highPriority += 1

    let score = item.urgencyScore
    const reasons: string[] = []

    if (item.bucket === 'overdue') {
      score += overdueWeight
      reasons.push('已逾期')
    } else if (item.bucket === 'today') {
      score += Math.round(overdueWeight * 0.5)
      reasons.push('今日到期')
    }

    if (item.priority === 'high') {
      score += highPriorityBonus
      reasons.push('高优先级')
    } else if (item.priority === 'medium') {
      score += Math.round(highPriorityBonus * 0.4)
    }

    if (item.snoozeCount > 0) {
      score += item.snoozeCount * snoozePenalty
      reasons.push(`已顺延${item.snoozeCount}次`)
    }

    if (item.streakCount > 0) {
      score += Math.min(item.streakCount, 5) * streakBonus
      reasons.push(`连续${item.streakCount}次`)
    }

    scored.push({
      item,
      compositeScore: score,
      recommendedSlot: 'defer',
      rationale: reasons.length > 0 ? reasons.join(' · ') : '常规待办',
    })
  }

  scored.sort((a, b) => {
    if (b.compositeScore !== a.compositeScore) {
      return b.compositeScore - a.compositeScore
    }
    const dueA = a.item.dueMs ?? Number.MAX_SAFE_INTEGER
    const dueB = b.item.dueMs ?? Number.MAX_SAFE_INTEGER
    if (dueA !== dueB) return dueA - dueB
    return a.item.id - b.item.id
  })

  const focusNow: ScoredReminderDigestItem[] = []
  const queueToday: ScoredReminderDigestItem[] = []
  const deferrable: ScoredReminderDigestItem[] = []

  for (const entry of scored) {
    const isActionable =
      entry.item.bucket === 'overdue' ||
      entry.item.bucket === 'today' ||
      entry.item.escalationTier === 'critical'

    if (isActionable && focusNow.length < maxFocus) {
      entry.recommendedSlot = 'now'
      focusNow.push(entry)
    } else if (isActionable) {
      entry.recommendedSlot = 'today'
      queueToday.push(entry)
    } else {
      entry.recommendedSlot = 'defer'
      deferrable.push(entry)
    }
  }

  return {
    focusNow,
    queueToday,
    deferrable,
    overloadCount: queueToday.length,
    authorBreakdown,
  }
}

export interface RescheduleWindowRecommendation {
  recommendedMs: number
  recommendedIso: string
  shiftedByQuietHours: boolean
  avoidedConflicts: number
  reason: string
}

export interface RecommendRescheduleOptions {
  nowMs?: number
  existingDueMs?: readonly number[]
  quietHours?: { startHour: number; endHour: number; enabled?: boolean }
  minGapMinutes?: number
  stepMinutes?: number
  maxSearchSteps?: number
}

export function recommendRescheduleWindow(
  item: Pick<EnrichedTodoReminderItem, 'priority' | 'snoozeCount' | 'escalationTier'>,
  options: RecommendRescheduleOptions = {},
): RescheduleWindowRecommendation {
  const nowMs = options.nowMs ?? Date.now()
  const minGapMs = Math.max(5, Math.round(options.minGapMinutes ?? 30)) * 60_000
  const stepMs = Math.max(10, Math.round(options.stepMinutes ?? 30)) * 60_000
  const maxSteps = Math.max(1, Math.min(96, Math.round(options.maxSearchSteps ?? 48)))

  const baseDelayMinutes =
    item.escalationTier === 'critical' || item.priority === 'high'
      ? 15
      : item.snoozeCount >= 2
        ? 45
        : 30

  let candidateMs = nowMs + baseDelayMinutes * 60_000
  const rounded = new Date(candidateMs)
  rounded.setSeconds(0, 0)
  candidateMs = rounded.getTime()

  let shiftedByQuietHours = false
  let avoidedConflicts = 0
  const occupied = (options.existingDueMs ?? []).filter((ms) => Number.isFinite(ms))

  const quietEnabled = options.quietHours && options.quietHours.enabled !== false

  for (let step = 0; step < maxSteps; step++) {
    if (quietEnabled && options.quietHours) {
      const snoozeCheck = computeQuietHoursAwareSnooze({
        nowMs: candidateMs,
        delayMinutes: 0,
        quietHours: options.quietHours,
        minBufferMinutes: 10,
      })
      if (snoozeCheck.shiftedByQuietHours) {
        candidateMs = snoozeCheck.targetMs
        shiftedByQuietHours = true
      }
    }

    const hasConflict = occupied.some((ms) => Math.abs(ms - candidateMs) < minGapMs)
    if (!hasConflict) {
      break
    }
    avoidedConflicts++
    candidateMs += stepMs
  }

  const reasons: string[] = []
  if (item.escalationTier === 'critical' || item.priority === 'high') {
    reasons.push('高优优先近窗')
  } else if (item.snoozeCount >= 2) {
    reasons.push('多次顺延留足缓冲')
  } else {
    reasons.push('常规顺延窗口')
  }
  if (shiftedByQuietHours) reasons.push('已避开免打扰时段')
  if (avoidedConflicts > 0) reasons.push(`避开 ${avoidedConflicts} 处排期冲突`)

  return {
    recommendedMs: candidateMs,
    recommendedIso: new Date(candidateMs).toISOString(),
    shiftedByQuietHours,
    avoidedConflicts,
    reason: reasons.join(' · '),
  }
}

export type OverdueBatchKey = 'immediate' | 'today' | 'gentle'

export interface OverdueEscalationBatch {
  key: OverdueBatchKey
  label: string
  items: EnrichedTodoReminderItem[]
  totalOverdueHours: number
  suggestedWindowLabel: string
  actionSummary: string
}

export function partitionOverdueEscalationBatches(
  items: readonly EnrichedTodoReminderItem[],
  nowMs = Date.now(),
): OverdueEscalationBatch[] {
  const immediate: EnrichedTodoReminderItem[] = []
  const today: EnrichedTodoReminderItem[] = []
  const gentle: EnrichedTodoReminderItem[] = []

  for (const item of items) {
    if (item.done || item.dueMs === null || item.dueMs >= nowMs) continue
    if (item.escalationTier === 'critical' || item.priority === 'high') {
      immediate.push(item)
    } else if (item.escalationTier === 'warn' || item.priority === 'medium') {
      today.push(item)
    } else {
      gentle.push(item)
    }
  }

  const defs: Array<{
    key: OverdueBatchKey
    label: string
    suggestedWindowLabel: string
    items: EnrichedTodoReminderItem[]
  }> = [
    { key: 'immediate', label: '立即攻坚批', suggestedWindowLabel: '现在起 1 小时内', items: immediate },
    { key: 'today', label: '今日清零批', suggestedWindowLabel: '今日下班/睡前', items: today },
    { key: 'gentle', label: '轻度顺延批', suggestedWindowLabel: '可合并至下一专注窗', items: gentle },
  ]

  return defs
    .filter((d) => d.items.length > 0)
    .map((d) => {
      const sorted = [...d.items].sort((a, b) => (a.dueMs ?? 0) - (b.dueMs ?? 0))
      const totalOverdueHours = sorted.reduce((sum, it) => {
        const hrs = it.dueMs !== null ? Math.max(1, Math.round((nowMs - it.dueMs) / 3_600_000)) : 0
        return sum + hrs
      }, 0)
      return {
        key: d.key,
        label: d.label,
        items: sorted,
        totalOverdueHours,
        suggestedWindowLabel: d.suggestedWindowLabel,
        actionSummary: `${d.label} ${sorted.length} 项（累计逾期 ${totalOverdueHours}h）· ${d.suggestedWindowLabel}`,
      }
    })
}

export interface SnoozeEscalationCapOptions {
  maxSnoozes?: number
  blockHighPriorityAfter?: number
}

export interface SnoozeEscalationCapResult {
  allowSnooze: boolean
  recommendedAction: 'snooze' | 'complete_now' | 'split_or_delegate'
  remainingSnoozes: number
  reason: string
}

export function evaluateSnoozeEscalationCap(
  item: Pick<EnrichedTodoReminderItem, 'done' | 'priority' | 'snoozeCount' | 'escalationTier'>,
  options: SnoozeEscalationCapOptions = {},
): SnoozeEscalationCapResult {
  if (item.done) {
    return {
      allowSnooze: false,
      recommendedAction: 'complete_now',
      remainingSnoozes: 0,
      reason: '该待办已完成，无需顺延',
    }
  }

  const maxSnoozes = Math.max(1, Math.floor(options.maxSnoozes ?? 3))
  const blockHighAfter = Math.max(1, Math.floor(options.blockHighPriorityAfter ?? 1))
  const count = Math.max(0, item.snoozeCount ?? 0)

  if (item.priority === 'high' && count >= blockHighAfter) {
    return {
      allowSnooze: false,
      recommendedAction: 'complete_now',
      remainingSnoozes: 0,
      reason: `高优先级事项已顺延 ${count} 次，建议立即处理`,
    }
  }

  if (item.escalationTier === 'critical' || count >= maxSnoozes) {
    return {
      allowSnooze: false,
      recommendedAction: 'split_or_delegate',
      remainingSnoozes: 0,
      reason: `已达顺延上限（${count}/${maxSnoozes}）或处于 L3 预警，建议拆解或协同完成`,
    }
  }

  const remainingSnoozes = Math.max(0, maxSnoozes - count)
  return {
    allowSnooze: true,
    recommendedAction: 'snooze',
    remainingSnoozes,
    reason: `可继续顺延（剩余 ${remainingSnoozes} 次机会）`,
  }
}

export interface RecurrenceWindowConflict {
  itemAId: number
  itemBId: number
  titleA: string
  titleB: string
  atMsA: number
  atMsB: number
  gapMinutes: number
}

export function detectRecurrenceWindowConflicts(
  items: readonly EnrichedTodoReminderItem[],
  horizonDays = 7,
  minGapMinutes = 30,
  nowMs = Date.now(),
): RecurrenceWindowConflict[] {
  const safeHorizonDays = Math.max(1, Math.min(30, Math.floor(horizonDays)))
  const horizonEndMs = nowMs + safeHorizonDays * 86_400_000
  const maxGapMs = Math.max(1, minGapMinutes) * 60_000

  const occurrences: Array<{ id: number; title: string; atMs: number }> = []

  for (const item of items) {
    if (item.done || item.dueMs === null || !item.dueAt || item.repeat === 'none') continue
    let cursorDueAt: string | null = item.dueAt
    let cursorMs: number | null = item.dueMs
    let guard = 0
    while (cursorDueAt && cursorMs !== null && cursorMs <= horizonEndMs && guard < 32) {
      if (cursorMs >= nowMs) {
        occurrences.push({ id: item.id, title: item.content, atMs: cursorMs })
      }
      cursorDueAt = computeNextRepeatDueAt(cursorDueAt, item.repeat)
      cursorMs = cursorDueAt ? parseDueMs(cursorDueAt) : null
      guard += 1
    }
  }

  occurrences.sort((a, b) => a.atMs - b.atMs)
  const conflicts: RecurrenceWindowConflict[] = []

  for (let i = 0; i < occurrences.length; i++) {
    const a = occurrences[i]!
    for (let j = i + 1; j < occurrences.length; j++) {
      const b = occurrences[j]!
      const diffMs = b.atMs - a.atMs
      if (diffMs > maxGapMs) break
      if (a.id === b.id) continue
      conflicts.push({
        itemAId: a.id,
        itemBId: b.id,
        titleA: a.title,
        titleB: b.title,
        atMsA: a.atMs,
        atMsB: b.atMs,
        gapMinutes: Math.round(diffMs / 60_000),
      })
    }
  }

  return conflicts
}

export interface QuietHoursDeferralEntry {
  id: number
  content: string
  originalDueMs: number
  deferredDueMs: number
  deferredIso: string
  deferredMinutes: number
}

export interface QuietHoursDeferralPlan {
  deferred: QuietHoursDeferralEntry[]
  untouchedIds: number[]
  totalDeferredMinutes: number
}

export function planQuietHoursDeferralBatch(
  items: readonly ReminderCenterItem[],
  quietHours: QuietHoursConfig,
  options: { nowMs?: number; minBufferMinutes?: number } = {},
): QuietHoursDeferralPlan {
  const minBufferMinutes = Math.max(0, Math.floor(options.minBufferMinutes ?? 10))
  const deferred: QuietHoursDeferralEntry[] = []
  const untouchedIds: number[] = []
  let totalDeferredMinutes = 0

  if (!quietHours.enabled) {
    for (const item of items) {
      if (!item.done) untouchedIds.push(item.id)
    }
    return { deferred, untouchedIds, totalDeferredMinutes: 0 }
  }

  for (const item of items) {
    if (item.done) continue
    if (item.dueMs === null || !Number.isFinite(item.dueMs)) {
      untouchedIds.push(item.id)
      continue
    }

    const start = ((Math.floor(quietHours.startHour) % 24) + 24) % 24
    const end = ((Math.floor(quietHours.endHour) % 24) + 24) % 24
    const dueDate = new Date(item.dueMs)
    const hour = dueDate.getHours()
    const inQuiet =
      start === end
        ? true
        : start < end
          ? hour >= start && hour < end
          : hour >= start || hour < end

    if (!inQuiet) {
      untouchedIds.push(item.id)
      continue
    }

    const shifted = new Date(item.dueMs)
    if (start > end && hour >= start) {
      shifted.setDate(shifted.getDate() + 1)
    }
    shifted.setHours(end, minBufferMinutes, 0, 0)
    if (shifted.getTime() <= item.dueMs) {
      shifted.setDate(shifted.getDate() + 1)
    }

    const deferredDueMs = shifted.getTime()
    const deferredMinutes = Math.max(1, Math.round((deferredDueMs - item.dueMs) / 60_000))
    totalDeferredMinutes += deferredMinutes
    deferred.push({
      id: item.id,
      content: item.content,
      originalDueMs: item.dueMs,
      deferredDueMs,
      deferredIso: shifted.toISOString(),
      deferredMinutes,
    })
  }

  return { deferred, untouchedIds, totalDeferredMinutes }
}

export type DigestWindowKey =
  | 'overdue'
  | 'next_2h'
  | 'later_today'
  | 'tomorrow'
  | 'this_week'
  | 'later'

export interface ReminderDigestWindowGroup {
  key: DigestWindowKey
  label: string
  items: ReminderCenterItem[]
  count: number
  highestPriority: TodoPriority
}

export function groupRemindersIntoDigestWindows(
  items: readonly ReminderCenterItem[],
  nowMs = Date.now(),
): ReminderDigestWindowGroup[] {
  const labels: Record<DigestWindowKey, string> = {
    overdue: '已逾期',
    next_2h: '2小时内',
    later_today: '今日稍晚',
    tomorrow: '明日',
    this_week: '本周内',
    later: '更晚或未排期',
  }
  const order: DigestWindowKey[] = [
    'overdue',
    'next_2h',
    'later_today',
    'tomorrow',
    'this_week',
    'later',
  ]
  const buckets: Record<DigestWindowKey, ReminderCenterItem[]> = {
    overdue: [],
    next_2h: [],
    later_today: [],
    tomorrow: [],
    this_week: [],
    later: [],
  }

  const nowDate = new Date(nowMs)
  const twoHoursMs = nowMs + 2 * 3_600_000

  for (const item of items) {
    if (item.done) continue
    if (item.dueMs === null || !Number.isFinite(item.dueMs)) {
      buckets.later.push(item)
      continue
    }
    if (item.dueMs < nowMs) {
      buckets.overdue.push(item)
    } else if (item.dueMs <= twoHoursMs) {
      buckets.next_2h.push(item)
    } else if (isSameLocalDay(new Date(item.dueMs), nowDate)) {
      buckets.later_today.push(item)
    } else {
      const diffDays = localDayDiff(nowMs, item.dueMs)
      if (diffDays === 1) {
        buckets.tomorrow.push(item)
      } else if (diffDays > 1 && diffDays <= 7) {
        buckets.this_week.push(item)
      } else {
        buckets.later.push(item)
      }
    }
  }

  const priorityRank: Record<TodoPriority, number> = { high: 3, medium: 2, normal: 1 }

  const groups: ReminderDigestWindowGroup[] = []
  for (const key of order) {
    const list = buckets[key]
    if (list.length === 0) continue
    list.sort((a, b) => {
      if (b.urgencyScore !== a.urgencyScore) return b.urgencyScore - a.urgencyScore
      if (a.dueMs !== null && b.dueMs !== null && a.dueMs !== b.dueMs) return a.dueMs - b.dueMs
      return a.id - b.id
    })
    let highestPriority: TodoPriority = 'normal'
    for (const it of list) {
      if (priorityRank[it.priority] > priorityRank[highestPriority]) {
        highestPriority = it.priority
      }
    }
    groups.push({
      key,
      label: labels[key],
      items: list,
      count: list.length,
      highestPriority,
    })
  }

  return groups
}

export interface SnoozeBudgetStatus {
  totalSnoozes: number
  remainingBudget: number
  overBudget: boolean
  flaggedHighPriorityIds: number[]
  statusLabel: string
}

export function computeSnoozeBudgetStatus(
  items: readonly ReminderCenterItem[],
  options: { maxTotalSnoozesPerDay?: number; highPrioritySnoozeLimit?: number } = {},
): SnoozeBudgetStatus {
  const maxTotal = Math.max(1, Math.floor(options.maxTotalSnoozesPerDay ?? 6))
  const highLimit = Math.max(0, Math.floor(options.highPrioritySnoozeLimit ?? 1))

  let totalSnoozes = 0
  const flaggedHighPriorityIds: number[] = []

  for (const item of items) {
    if (item.done) continue
    const count = Math.max(0, Math.floor(item.snoozeCount || 0))
    totalSnoozes += count
    if (item.priority === 'high' && count > highLimit) {
      flaggedHighPriorityIds.push(item.id)
    }
  }

  const remainingBudget = Math.max(0, maxTotal - totalSnoozes)
  const overBudget = totalSnoozes > maxTotal
  const statusLabel = overBudget
    ? `今日顺延已超额（${totalSnoozes}/${maxTotal}）`
    : flaggedHighPriorityIds.length > 0
      ? `剩余顺延额度 ${remainingBudget} 次（${flaggedHighPriorityIds.length} 项高优待处理）`
      : `剩余顺延额度 ${remainingBudget} 次`

  return {
    totalSnoozes,
    remainingBudget,
    overBudget,
    flaggedHighPriorityIds,
    statusLabel,
  }
}
