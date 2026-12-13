import type { CoupleTodo } from '@/lib/api'
import type { TodoPriority, TodoReminderConfig } from '@/lib/todoReminders'

export type CalendarEventKind = 'due' | 'created' | 'habit'
export type CalendarWorkloadLevel = 'idle' | 'light' | 'moderate' | 'heavy' | 'overload'

export interface CalendarTodoItem {
  id: number
  content: string
  author: 'tangwz' | 'lixq'
  done: boolean
  dateKey: string
  timeLabel: string | null
  source: 'due' | 'created'
  priority: 'high' | 'medium' | 'normal'
  isOverdue: boolean
}

export interface CalendarDayCell {
  dateKey: string
  dayOfMonth: number
  inCurrentMonth: boolean
  isToday: boolean
  isWeekend: boolean
  items: CalendarTodoItem[]
  pendingCount: number
  doneCount: number
  overdueCount: number
  highPriorityCount: number
  habitCheckins: string[]
  workloadLevel?: CalendarWorkloadLevel
  workloadScore?: number
}

export interface CalendarMonthSummary {
  totalScheduledInMonth: number
  pendingInMonth: number
  doneInMonth: number
  overdueInMonth: number
  activeDaysCount: number
  busiestDay: { dateKey: string; count: number } | null
  habitCheckinTotal: number
}

export interface CalendarMonthModel {
  year: number
  month: number
  monthLabel: string
  weeks: CalendarDayCell[][]
  cells: CalendarDayCell[]
  summary: CalendarMonthSummary
}

export interface CalendarWeekModel {
  startDateKey: string
  endDateKey: string
  weekLabel: string
  days: CalendarDayCell[]
  totalPending: number
  totalDone: number
  totalOverdue: number
  freeDays: string[]
}

export interface BuildTodosCalendarMonthOptions {
  year: number
  month: number
  todos: readonly CoupleTodo[]
  reminders?: Record<string, TodoReminderConfig>
  habits?: readonly { id: string; name: string; dates: string[] }[]
  nowMs?: number
  includeUnscheduledByCreated?: boolean
  filterAuthor?: 'all' | 'tangwz' | 'lixq'
  filterStatus?: 'all' | 'pending' | 'done'
}

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const DATETIME_PREFIX_RE = /^(\d{4}-\d{2}-\d{2})[T\s](\d{2}:\d{2})/

function formatDateObjToLocalKey(date: Date): string | null {
  const time = date.getTime()
  if (Number.isNaN(time)) return null
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function toLocalDateKey(input: number | string | Date): string | null {
  if (input instanceof Date) {
    return formatDateObjToLocalKey(input)
  }
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input <= 0) return null
    return formatDateObjToLocalKey(new Date(input))
  }
  if (typeof input === 'string') {
    const trimmed = input.trim()
    if (!trimmed) return null
    const dateOnlyMatch = DATE_ONLY_RE.exec(trimmed)
    if (dateOnlyMatch) {
      const y = Number(dateOnlyMatch[1])
      const m = Number(dateOnlyMatch[2])
      const d = Number(dateOnlyMatch[3])
      const constructed = new Date(y, m - 1, d)
      if (
        constructed.getFullYear() === y &&
        constructed.getMonth() === m - 1 &&
        constructed.getDate() === d
      ) {
        return trimmed
      }
      return null
    }
    const dtMatch = DATETIME_PREFIX_RE.exec(trimmed)
    if (dtMatch && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(trimmed)) {
      return toLocalDateKey(dtMatch[1]!)
    }
    return formatDateObjToLocalKey(new Date(trimmed))
  }
  return null
}

export function extractTimeLabel(dueAt?: string): string | null {
  if (!dueAt || typeof dueAt !== 'string') return null
  const trimmed = dueAt.trim()
  const match = DATETIME_PREFIX_RE.exec(trimmed)
  if (!match) return null
  const timePart = match[2]!
  const [hhStr, mmStr] = timePart.split(':')
  const hh = Number(hhStr)
  const mm = Number(mmStr)
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null
  }
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

export function stepYearMonth(
  year: number,
  month: number,
  deltaMonths: number,
): { year: number; month: number } {
  const safeYear = Number.isFinite(year) ? Math.trunc(year) : new Date().getFullYear()
  const safeMonth = Number.isFinite(month) ? Math.trunc(month) : new Date().getMonth() + 1
  const safeDelta = Number.isFinite(deltaMonths) ? Math.trunc(deltaMonths) : 0
  const totalMonths = safeYear * 12 + (safeMonth - 1) + safeDelta
  const nextYear = Math.floor(totalMonths / 12)
  const nextMonth0 = ((totalMonths % 12) + 12) % 12
  return {
    year: nextYear,
    month: nextMonth0 + 1,
  }
}

export function stepDateKey(dateKey: string, deltaDays: number): string {
  const m = DATE_ONLY_RE.exec((dateKey || '').trim())
  const base = m
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    : new Date()
  const target = new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate() + Math.trunc(deltaDays || 0),
  )
  return formatDateObjToLocalKey(target) ?? dateKey
}

export function computeDayWorkload(cell: Pick<CalendarDayCell, 'pendingCount' | 'doneCount' | 'overdueCount' | 'highPriorityCount' | 'habitCheckins'>): {
  score: number
  level: CalendarWorkloadLevel
} {
  const score =
    cell.pendingCount * 2 +
    cell.highPriorityCount * 2 +
    cell.overdueCount * 3 +
    cell.doneCount +
    cell.habitCheckins.length
  let level: CalendarWorkloadLevel = 'idle'
  if (score === 0) level = 'idle'
  else if (score <= 2) level = 'light'
  else if (score <= 5) level = 'moderate'
  else if (score <= 8) level = 'heavy'
  else level = 'overload'
  return { score, level }
}

function normalizeAuthor(author: string): 'tangwz' | 'lixq' {
  return author === 'lixq' ? 'lixq' : 'tangwz'
}

function normalizePriority(priority?: TodoPriority | string): 'high' | 'medium' | 'normal' {
  if (priority === 'high' || priority === 'medium') return priority
  return 'normal'
}

const PRIORITY_WEIGHT: Record<'high' | 'medium' | 'normal', number> = {
  high: 3,
  medium: 2,
  normal: 1,
}

function computeIsOverdue(
  done: boolean,
  source: 'due' | 'created',
  dateKey: string,
  dueAt: string | undefined,
  nowMs: number,
  todayKey: string,
): boolean {
  if (done || source !== 'due') return false
  if (dueAt) {
    const trimmed = dueAt.trim()
    if (DATETIME_PREFIX_RE.test(trimmed)) {
      const parsedMs = new Date(trimmed).getTime()
      if (!Number.isNaN(parsedMs)) {
        return parsedMs < nowMs
      }
    }
  }
  return dateKey < todayKey
}

export function buildTodosCalendarMonth(
  options: BuildTodosCalendarMonthOptions,
): CalendarMonthModel {
  const {
    year,
    month,
    todos,
    reminders = {},
    habits = [],
    nowMs = Date.now(),
    includeUnscheduledByCreated = true,
    filterAuthor = 'all',
    filterStatus = 'all',
  } = options

  const normalizedYM = stepYearMonth(year, month, 0)
  const targetYear = normalizedYM.year
  const targetMonth = normalizedYM.month
  const todayKey = toLocalDateKey(nowMs) ?? ''

  const firstOfMonth = new Date(targetYear, targetMonth - 1, 1)
  // 周一作为每周第一天：周日(0) -> 6, 周一(1) -> 0, ..., 周六(6) -> 5
  const leadingDays = (firstOfMonth.getDay() + 6) % 7
  const gridStartDate = new Date(targetYear, targetMonth - 1, 1 - leadingDays)

  const itemsByDate = new Map<string, CalendarTodoItem[]>()

  for (const todo of todos) {
    const author = normalizeAuthor(todo.author)
    if (filterAuthor !== 'all' && author !== filterAuthor) continue
    if (filterStatus === 'pending' && todo.done) continue
    if (filterStatus === 'done' && !todo.done) continue

    const rem = reminders[String(todo.id)]
    const rawDueAt = rem?.dueAt?.trim()
    const dueDateKey = rawDueAt ? toLocalDateKey(rawDueAt) : null

    let dateKey: string | null = null
    let source: 'due' | 'created' = 'due'
    let timeLabel: string | null = null

    if (dueDateKey) {
      dateKey = dueDateKey
      source = 'due'
      timeLabel = extractTimeLabel(rawDueAt)
    } else if (includeUnscheduledByCreated) {
      dateKey = toLocalDateKey(todo.created_at)
      source = 'created'
      timeLabel = null
    }

    if (!dateKey) continue

    const priority = normalizePriority(rem?.priority)
    const isOverdue = computeIsOverdue(
      todo.done,
      source,
      dateKey,
      rawDueAt,
      nowMs,
      todayKey,
    )

    const item: CalendarTodoItem = {
      id: todo.id,
      content: todo.content,
      author,
      done: todo.done,
      dateKey,
      timeLabel,
      source,
      priority,
      isOverdue,
    }

    const bucket = itemsByDate.get(dateKey)
    if (bucket) {
      bucket.push(item)
    } else {
      itemsByDate.set(dateKey, [item])
    }
  }

  for (const list of itemsByDate.values()) {
    list.sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1
      if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1
      const pwDiff = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority]
      if (pwDiff !== 0) return pwDiff
      if (a.timeLabel && b.timeLabel && a.timeLabel !== b.timeLabel) {
        return a.timeLabel.localeCompare(b.timeLabel)
      }
      if (a.timeLabel && !b.timeLabel) return -1
      if (!a.timeLabel && b.timeLabel) return 1
      return a.id - b.id
    })
  }

  const habitsByDate = new Map<string, string[]>()
  for (const habit of habits) {
    const habitName = habit.name?.trim()
    if (!habitName || !Array.isArray(habit.dates)) continue
    for (const rawDate of habit.dates) {
      const key = toLocalDateKey(rawDate)
      if (!key) continue
      const existing = habitsByDate.get(key)
      if (existing) {
        if (!existing.includes(habitName)) existing.push(habitName)
      } else {
        habitsByDate.set(key, [habitName])
      }
    }
  }

  const cells: CalendarDayCell[] = []
  let totalScheduledInMonth = 0
  let pendingInMonth = 0
  let doneInMonth = 0
  let overdueInMonth = 0
  let activeDaysCount = 0
  let habitCheckinTotal = 0
  let busiestDay: { dateKey: string; count: number } | null = null

  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(
      gridStartDate.getFullYear(),
      gridStartDate.getMonth(),
      gridStartDate.getDate() + i,
    )
    const dateKey = formatDateObjToLocalKey(cellDate) ?? ''
    const dayOfMonth = cellDate.getDate()
    const inCurrentMonth =
      cellDate.getFullYear() === targetYear && cellDate.getMonth() === targetMonth - 1
    const dayOfWeek = cellDate.getDay()
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6
    const isToday = dateKey === todayKey

    const dayItems = itemsByDate.get(dateKey) ?? []
    const habitCheckins = habitsByDate.get(dateKey) ?? []

    let pendingCount = 0
    let doneCount = 0
    let overdueCount = 0
    let highPriorityCount = 0

    for (const item of dayItems) {
      if (item.done) {
        doneCount += 1
      } else {
        pendingCount += 1
        if (item.isOverdue) overdueCount += 1
        if (item.priority === 'high') highPriorityCount += 1
      }
    }

    if (inCurrentMonth) {
      totalScheduledInMonth += dayItems.length
      pendingInMonth += pendingCount
      doneInMonth += doneCount
      overdueInMonth += overdueCount
      habitCheckinTotal += habitCheckins.length
      if (dayItems.length > 0 || habitCheckins.length > 0) {
        activeDaysCount += 1
      }
      if (dayItems.length > 0) {
        if (!busiestDay || dayItems.length > busiestDay.count) {
          busiestDay = { dateKey, count: dayItems.length }
        }
      }
    }

    const workload = computeDayWorkload({
      pendingCount,
      doneCount,
      overdueCount,
      highPriorityCount,
      habitCheckins,
    })

    cells.push({
      dateKey,
      dayOfMonth,
      inCurrentMonth,
      isToday,
      isWeekend,
      items: dayItems,
      pendingCount,
      doneCount,
      overdueCount,
      highPriorityCount,
      habitCheckins,
      workloadLevel: workload.level,
      workloadScore: workload.score,
    })
  }

  const weeks: CalendarDayCell[][] = []
  for (let w = 0; w < 6; w++) {
    weeks.push(cells.slice(w * 7, (w + 1) * 7))
  }

  return {
    year: targetYear,
    month: targetMonth,
    monthLabel: `${targetYear} 年 ${targetMonth} 月`,
    weeks,
    cells,
    summary: {
      totalScheduledInMonth,
      pendingInMonth,
      doneInMonth,
      overdueInMonth,
      activeDaysCount,
      busiestDay,
      habitCheckinTotal,
    },
  }
}

export function getDayAgenda(
  monthModel: CalendarMonthModel,
  dateKey: string,
): CalendarDayCell | null {
  if (!dateKey) return null
  return monthModel.cells.find((cell) => cell.dateKey === dateKey) ?? null
}

/**
 * 二期新增：根据选中日期提取所在周的 7 天周视图模型。
 */
export function buildTodosCalendarWeek(
  monthModel: CalendarMonthModel,
  anchorDateKey: string,
): CalendarWeekModel {
  const matchedWeek =
    monthModel.weeks.find((week) => week.some((c) => c.dateKey === anchorDateKey)) ??
    monthModel.weeks[0] ??
    []

  const startDateKey = matchedWeek[0]?.dateKey ?? anchorDateKey
  const endDateKey = matchedWeek[matchedWeek.length - 1]?.dateKey ?? anchorDateKey

  let totalPending = 0
  let totalDone = 0
  let totalOverdue = 0
  const freeDays: string[] = []

  for (const d of matchedWeek) {
    totalPending += d.pendingCount
    totalDone += d.doneCount
    totalOverdue += d.overdueCount
    if (d.pendingCount === 0 && d.overdueCount === 0) {
      freeDays.push(d.dateKey)
    }
  }

  return {
    startDateKey,
    endDateKey,
    weekLabel: `${startDateKey.slice(5)} 至 ${endDateKey.slice(5)}`,
    days: matchedWeek,
    totalPending,
    totalDone,
    totalOverdue,
    freeDays,
  }
}

/**
 * 二期新增：计算单条待办顺延 N 天或顺延到下周同日的新 dueAt 字符串，保留原时间。
 */
export function computeRescheduledDueAt(
  currentDateKey: string,
  timeLabel: string | null | undefined,
  deltaDays: number,
): string {
  const nextDateKey = stepDateKey(currentDateKey, deltaDays)
  const time = timeLabel && /^\d{2}:\d{2}$/.test(timeLabel) ? timeLabel : '18:00'
  return `${nextDateKey}T${time}`
}

/**
 * 二期新增：生成月度日程与习惯打卡 Markdown 报告。
 */
export function exportMonthAgendaMarkdown(
  monthModel: CalendarMonthModel,
  authorName: (author: string) => string = (who) => (who === 'lixq' ? 'Lixq' : 'Tangwz'),
): string {
  const s = monthModel.summary
  const lines: string[] = [
    `# ${monthModel.monthLabel} 待办日程表`,
    '',
    `- **本月总事项**：${s.totalScheduledInMonth} 项（待办 ${s.pendingInMonth} · 已完成 ${s.doneInMonth} · 逾期 ${s.overdueInMonth}）`,
    `- **活跃天数**：${s.activeDaysCount} 天 · **习惯打卡**：${s.habitCheckinTotal} 次`,
    '',
  ]

  const activeCells = monthModel.cells.filter(
    (c) => c.inCurrentMonth && (c.items.length > 0 || c.habitCheckins.length > 0),
  )

  if (activeCells.length === 0) {
    lines.push('_本月暂无排期事项_')
    return lines.join('\n')
  }

  for (const cell of activeCells) {
    lines.push(`## ${cell.dateKey}${cell.isToday ? ' (今天)' : ''}`)
    if (cell.habitCheckins.length > 0) {
      lines.push(`- ✨ 习惯打卡：${cell.habitCheckins.join('、')}`)
    }
    for (const item of cell.items) {
      const box = item.done ? '[x]' : '[ ]'
      const time = item.timeLabel ? ` \`${item.timeLabel}\`` : ''
      const prio = item.priority === 'high' ? ' 🔥' : item.priority === 'medium' ? ' ⭐' : ''
      lines.push(`- ${box}${time} ${item.content} — *${authorName(item.author)}*${prio}`)
    }
    lines.push('')
  }

  return lines.join('\n').trim()
}

// --- Todos 日历三期 (Todos Calendar v3) ---

export interface CalendarStreakSummary {
  longestActiveStreak: number
  currentActiveStreak: number
  heatmapIntensityDistribution: Record<CalendarWorkloadLevel, number>
  totalCompletedActions: number
}

export interface FocusDaySummary {
  dateKey: string
  pendingCount: number
  doneCount: number
  overdueCount: number
  highPriorityCount: number
  completionRatePct: number
  workloadLevel: CalendarWorkloadLevel
  recommendedAction: string
}

/**
 * 三期新增：统计当月连续打卡/完成天数（Streak）与热力强度分布。
 */
export function computeCalendarStreakSummary(
  monthModel: CalendarMonthModel,
): CalendarStreakSummary {
  const dist: Record<CalendarWorkloadLevel, number> = {
    idle: 0,
    light: 0,
    moderate: 0,
    heavy: 0,
    overload: 0,
  }

  let longest = 0
  let running = 0
  let current = 0

  const monthCells = monthModel.cells.filter((c) => c.inCurrentMonth)
  for (const cell of monthCells) {
    const level = cell.workloadLevel ?? computeDayWorkload(cell).level
    dist[level] += 1

    const isActive = cell.doneCount > 0 || cell.habitCheckins.length > 0
    if (isActive) {
      running += 1
      if (running > longest) longest = running
      current = running
    } else {
      running = 0
    }
  }

  return {
    longestActiveStreak: longest,
    currentActiveStreak: current,
    heatmapIntensityDistribution: dist,
    totalCompletedActions: monthModel.summary.doneInMonth + monthModel.summary.habitCheckinTotal,
  }
}

/**
 * 三期新增：构建聚焦日（选中日期）的完成率、负荷等级与行动建议摘要。
 */
export function buildFocusDaySummary(cell: CalendarDayCell | null): FocusDaySummary {
  if (!cell) {
    return {
      dateKey: '',
      pendingCount: 0,
      doneCount: 0,
      overdueCount: 0,
      highPriorityCount: 0,
      completionRatePct: 0,
      workloadLevel: 'idle',
      recommendedAction: '请选择日期查看日程',
    }
  }

  const total = cell.pendingCount + cell.doneCount
  const completionRatePct = total > 0 ? Math.round((cell.doneCount / total) * 100) : 0
  const workloadLevel = cell.workloadLevel ?? computeDayWorkload(cell).level

  let recommendedAction = '节奏适中，按序推进即可'
  if (total === 0 && cell.habitCheckins.length === 0) {
    recommendedAction = '今日暂无排期，可轻松安排或打卡'
  } else if (cell.pendingCount === 0 && total > 0) {
    recommendedAction = '当日待办已全部完成'
  } else if (cell.overdueCount > 0) {
    recommendedAction = '存在逾期事项，建议优先处理或顺延'
  } else if (cell.highPriorityCount > 0 || workloadLevel === 'heavy' || workloadLevel === 'overload') {
    recommendedAction = '待办较集中，建议优先完成紧急事项'
  }

  return {
    dateKey: cell.dateKey,
    pendingCount: cell.pendingCount,
    doneCount: cell.doneCount,
    overdueCount: cell.overdueCount,
    highPriorityCount: cell.highPriorityCount,
    completionRatePct,
    workloadLevel,
    recommendedAction,
  }
}

// --- Todos 日历四期 (Todos Calendar v4) ---

export type CalendarHeatmapLevel = 0 | 1 | 2 | 3 | 4

export interface CalendarHeatmapIntensity {
  level: CalendarHeatmapLevel
  completionRatePct: number
  activityScore: number
}

export interface CalendarAgendaDay {
  dateKey: string
  dayOfMonth: number
  isToday: boolean
  isWeekend: boolean
  pendingCount: number
  doneCount: number
  overdueCount: number
  items: CalendarTodoItem[]
  habitCheckins: string[]
  heatmap: CalendarHeatmapIntensity
}

export interface CalendarSmartGroups {
  overdue: CalendarTodoItem[]
  today: CalendarTodoItem[]
  upcoming: CalendarTodoItem[]
  later: CalendarTodoItem[]
}

/**
 * 四期新增：计算单日完成率与活跃度热力等级（0-4）。
 */
export function computeHeatmapIntensity(
  cell: Pick<CalendarDayCell, 'pendingCount' | 'doneCount' | 'habitCheckins'>,
): CalendarHeatmapIntensity {
  const total = cell.pendingCount + cell.doneCount
  const completionRatePct = total > 0 ? Math.round((cell.doneCount / total) * 100) : 0
  const activityScore = cell.doneCount * 2 + cell.habitCheckins.length * 2 + cell.pendingCount

  let level: CalendarHeatmapLevel = 0
  if (activityScore === 0) level = 0
  else if (activityScore <= 2) level = 1
  else if (activityScore <= 4) level = 2
  else if (activityScore <= 7) level = 3
  else level = 4

  return {
    level,
    completionRatePct,
    activityScore,
  }
}

/**
 * 四期新增：将月历模型投影为按时间顺序排列的活跃日程列表（仅包含有事项或习惯打卡的日期）。
 */
export function buildMonthAgendaList(
  monthModel: CalendarMonthModel,
  includeOutsideMonth = false,
): CalendarAgendaDay[] {
  const result: CalendarAgendaDay[] = []
  for (const cell of monthModel.cells) {
    if (!includeOutsideMonth && !cell.inCurrentMonth) continue
    if (cell.items.length === 0 && cell.habitCheckins.length === 0) continue
    result.push({
      dateKey: cell.dateKey,
      dayOfMonth: cell.dayOfMonth,
      isToday: cell.isToday,
      isWeekend: cell.isWeekend,
      pendingCount: cell.pendingCount,
      doneCount: cell.doneCount,
      overdueCount: cell.overdueCount,
      items: cell.items,
      habitCheckins: cell.habitCheckins,
      heatmap: computeHeatmapIntensity(cell),
    })
  }
  return result
}

/**
 * 四期新增：按逾期、今日、未来 7 天（即将到来）与更晚对当月未完成待办进行智能分组。
 */
export function groupCalendarTodosSmart(
  monthModel: CalendarMonthModel,
  nowMs = Date.now(),
): CalendarSmartGroups {
  const todayKey = toLocalDateKey(nowMs) ?? ''
  const upcomingEndKey = todayKey ? stepDateKey(todayKey, 7) : ''

  const overdue: CalendarTodoItem[] = []
  const today: CalendarTodoItem[] = []
  const upcoming: CalendarTodoItem[] = []
  const later: CalendarTodoItem[] = []

  for (const cell of monthModel.cells) {
    if (!cell.inCurrentMonth) continue
    for (const item of cell.items) {
      if (item.done) continue
      if (item.isOverdue || (todayKey && item.dateKey < todayKey)) {
        overdue.push(item)
      } else if (todayKey && item.dateKey === todayKey) {
        today.push(item)
      } else if (upcomingEndKey && item.dateKey <= upcomingEndKey) {
        upcoming.push(item)
      } else {
        later.push(item)
      }
    }
  }

  return { overdue, today, upcoming, later }
}

// --- Todos 日历五期 (Todos Calendar v5) ---

export interface CalendarAuthorStats {
  total: number
  pending: number
  done: number
  overdue: number
}

export interface CalendarBalanceInsight {
  tangwz: CalendarAuthorStats
  lixq: CalendarAuthorStats
  heavierAuthor: 'tangwz' | 'lixq' | 'balanced'
}

export interface CalendarIcsOptions {
  calendarName?: string
  includeDone?: boolean
  authorName?: (author: string) => string
}

/**
 * 五期新增：统计双人在当月的待办分布与协作均衡度。
 */
export function computeAuthorBalanceInsight(
  monthModel: CalendarMonthModel,
): CalendarBalanceInsight {
  const tangwz: CalendarAuthorStats = { total: 0, pending: 0, done: 0, overdue: 0 }
  const lixq: CalendarAuthorStats = { total: 0, pending: 0, done: 0, overdue: 0 }

  for (const cell of monthModel.cells) {
    if (!cell.inCurrentMonth) continue
    for (const item of cell.items) {
      const target = item.author === 'lixq' ? lixq : tangwz
      target.total += 1
      if (item.done) {
        target.done += 1
      } else {
        target.pending += 1
        if (item.isOverdue) target.overdue += 1
      }
    }
  }

  let heavierAuthor: 'tangwz' | 'lixq' | 'balanced' = 'balanced'
  if (tangwz.pending > lixq.pending) heavierAuthor = 'tangwz'
  else if (lixq.pending > tangwz.pending) heavierAuthor = 'lixq'

  return { tangwz, lixq, heavierAuthor }
}

/**
 * 五期新增：从指定日期起向后查找当月第一个无待办且无逾期的空闲日。
 */
export function findNextFreeDay(
  monthModel: CalendarMonthModel,
  fromDateKey: string,
): string | null {
  for (const cell of monthModel.cells) {
    if (!cell.inCurrentMonth) continue
    if (cell.dateKey <= fromDateKey) continue
    if (cell.pendingCount === 0 && cell.overdueCount === 0) {
      return cell.dateKey
    }
  }
  return null
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
}

/**
 * 五期新增：将当月日历待办导出为标准 iCalendar (.ics) 文本。
 */
export function exportMonthTodosIcs(
  monthModel: CalendarMonthModel,
  options: CalendarIcsOptions = {},
): string {
  const {
    calendarName = `${monthModel.monthLabel} 待办日历`,
    includeDone = true,
    authorName = (who) => (who === 'lixq' ? 'Lixq' : 'Tangwz'),
  } = options

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Tangwz//TodosCalendar v5//ZH',
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
  ]

  for (const cell of monthModel.cells) {
    if (!cell.inCurrentMonth) continue
    for (const item of cell.items) {
      if (!includeDone && item.done) continue
      const compactDate = item.dateKey.replace(/-/g, '')
      const uid = `todo-${item.id}-${compactDate}@tangwz`
      const summary = escapeIcsText(`${item.done ? '[已完成] ' : ''}${item.content}`)
      const desc = escapeIcsText(`负责人：${authorName(item.author)}`)
      const priority = item.priority === 'high' ? 1 : item.priority === 'medium' ? 5 : 9

      lines.push('BEGIN:VEVENT')
      lines.push(`UID:${uid}`)
      if (item.timeLabel) {
        const hhmm = item.timeLabel.replace(':', '')
        lines.push(`DTSTART:${compactDate}T${hhmm}00`)
      } else {
        lines.push(`DTSTART;VALUE=DATE:${compactDate}`)
      }
      lines.push(`SUMMARY:${summary}`)
      lines.push(`DESCRIPTION:${desc}`)
      lines.push(`PRIORITY:${priority}`)
      lines.push(`STATUS:${item.done ? 'COMPLETED' : 'NEEDS-ACTION'}`)
      lines.push('END:VEVENT')
    }
  }

  lines.push('END:VCALENDAR')
  return lines.join('\r\n')
}

// --- Todos 日历六期 (Todos Calendar v6) ---

/**
 * 六期新增：计算指定日期相对今天的逾期天数（非逾期或无效日期返回 0）。
 */
export function computeOverdueDaysCount(dateKey: string, todayKey: string): number {
  const m1 = DATE_ONLY_RE.exec((dateKey || '').trim())
  const m2 = DATE_ONLY_RE.exec((todayKey || '').trim())
  if (!m1 || !m2) return 0
  const d1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]))
  const d2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]))
  const diffDays = Math.floor((d2 - d1) / 86_400_000)
  return diffDays > 0 ? diffDays : 0
}

/**
 * 六期新增：提取当月所有未完成且已逾期的待办事项，按日期升序、优先级降序排列。
 */
export function getOverdueTodosInMonth(monthModel: CalendarMonthModel): CalendarTodoItem[] {
  const result: CalendarTodoItem[] = []
  for (const cell of monthModel.cells) {
    if (!cell.inCurrentMonth) continue
    for (const item of cell.items) {
      if (!item.done && item.isOverdue) {
        result.push(item)
      }
    }
  }
  result.sort((a, b) => {
    if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey)
    return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority]
  })
  return result
}

// --- Todos 日历七期 (Todos Calendar v7) ---

export interface CalendarUpcomingDayDigest {
  dateKey: string
  pendingCount: number
  highPriorityCount: number
  topItemContent: string
}

export interface CalendarUpcomingDigest {
  windowDays: number
  totalUpcoming: number
  highPriorityCount: number
  byDay: CalendarUpcomingDayDigest[]
}

/**
 * 七期新增：汇总从今天起未来 N 天（默认 7 天）内的待办速览，便于快速跳转。
 */
export function buildUpcomingWindowDigest(
  monthModel: CalendarMonthModel,
  nowMs = Date.now(),
  windowDays = 7,
): CalendarUpcomingDigest {
  const safeDays = Math.max(1, Math.min(31, Math.trunc(windowDays)))
  const todayKey = toLocalDateKey(nowMs) ?? ''
  const endKey = todayKey ? stepDateKey(todayKey, safeDays) : ''

  let totalUpcoming = 0
  let highPriorityCount = 0
  const byDay: CalendarUpcomingDayDigest[] = []

  for (const cell of monthModel.cells) {
    if (!cell.inCurrentMonth) continue
    if (todayKey && cell.dateKey < todayKey) continue
    if (endKey && cell.dateKey > endKey) continue

    const pendingItems = cell.items.filter((item) => !item.done)
    if (pendingItems.length === 0) continue

    const highCount = pendingItems.filter((item) => item.priority === 'high').length
    totalUpcoming += pendingItems.length
    highPriorityCount += highCount
    byDay.push({
      dateKey: cell.dateKey,
      pendingCount: pendingItems.length,
      highPriorityCount: highCount,
      topItemContent: pendingItems[0]?.content ?? '',
    })
  }

  return {
    windowDays: safeDays,
    totalUpcoming,
    highPriorityCount,
    byDay,
  }
}

/**
 * 七期新增：按逾期/紧急状态过滤单日日程列表。
 */
export function filterCalendarDayItems(
  items: readonly CalendarTodoItem[],
  options: { onlyOverdue?: boolean; onlyHighPriority?: boolean } = {},
): CalendarTodoItem[] {
  const { onlyOverdue = false, onlyHighPriority = false } = options
  if (!onlyOverdue && !onlyHighPriority) return [...items]
  return items.filter((item) => {
    if (onlyOverdue && !(item.isOverdue && !item.done)) return false
    if (onlyHighPriority && !(item.priority === 'high' && !item.done)) return false
    return true
  })
}

// --- Todos 日历八期 (Todos Calendar v8) ---

export interface CalendarPriorityBreakdown {
  high: number
  medium: number
  normal: number
  totalPending: number
}

export interface CalendarSearchHit {
  item: CalendarTodoItem
  dateKey: string
}

/**
 * 八期新增：统计当月未完成待办的优先级分布。
 */
export function computeMonthPriorityBreakdown(
  monthModel: CalendarMonthModel,
): CalendarPriorityBreakdown {
  let high = 0
  let medium = 0
  let normal = 0

  for (const cell of monthModel.cells) {
    if (!cell.inCurrentMonth) continue
    for (const item of cell.items) {
      if (item.done) continue
      if (item.priority === 'high') high += 1
      else if (item.priority === 'medium') medium += 1
      else normal += 1
    }
  }

  return {
    high,
    medium,
    normal,
    totalPending: high + medium + normal,
  }
}

/**
 * 八期新增：在当月日历事项中按关键词检索，返回匹配事项与所在日期（最多 limit 条）。
 */
export function searchCalendarMonthTodos(
  monthModel: CalendarMonthModel,
  query: string,
  limit = 12,
): CalendarSearchHit[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return []

  const hits: CalendarSearchHit[] = []
  const maxHits = Math.max(1, Math.min(50, Math.trunc(limit)))

  for (const cell of monthModel.cells) {
    if (!cell.inCurrentMonth) continue
    for (const item of cell.items) {
      if (item.content.toLowerCase().includes(needle)) {
        hits.push({ item, dateKey: cell.dateKey })
        if (hits.length >= maxHits) return hits
      }
    }
  }

  return hits
}

// --- Todos 日历九期 (Todos Calendar v9) ---

export interface CalendarWeekPaceSummary {
  weekPending: number
  weekDone: number
  weekOverdue: number
  weekCompletionPct: number
  busiestDateKey: string | null
  busiestCount: number
}

/**
 * 九期新增：统计当前周视图的完成节奏与最忙日，便于评估周内负荷均衡。
 */
export function computeWeekPaceSummary(
  weekModel: CalendarWeekModel,
): CalendarWeekPaceSummary {
  let weekPending = 0
  let weekDone = 0
  let weekOverdue = 0
  let busiestDateKey: string | null = null
  let busiestCount = 0

  for (const cell of weekModel.days) {
    weekPending += cell.pendingCount
    weekDone += cell.doneCount
    for (const item of cell.items) {
      if (!item.done && item.isOverdue) {
        weekOverdue += 1
      }
    }
    const dayTotal = cell.items.length
    if (dayTotal > busiestCount) {
      busiestCount = dayTotal
      busiestDateKey = cell.dateKey
    }
  }

  const total = weekPending + weekDone
  return {
    weekPending,
    weekDone,
    weekOverdue,
    weekCompletionPct: total > 0 ? Math.round((weekDone / total) * 100) : 0,
    busiestDateKey,
    busiestCount,
  }
}

/**
 * 九期新增：将单日负荷等级映射为简洁的中文节奏标签。
 */
export function formatDayDensityLabel(cell: CalendarDayCell | null): string {
  if (!cell || cell.items.length === 0) return '今日空闲'
  switch (cell.workloadLevel) {
    case 'overload':
      return '负荷过载'
    case 'heavy':
      return '日程较满'
    case 'moderate':
      return '节奏适中'
    default:
      return '轻松有序'
  }
}

// --- Todos 日历十一期 (Todos Calendar v11) ---

export interface CalendarOverdueClusterSummary {
  totalOverdue: number
  overdueDaysCount: number
  oldestOverdueDateKey: string | null
  maxOverdueAgeDays: number
  highPriorityOverdueCount: number
  heaviestOverdueDateKey: string | null
  heaviestOverdueCount: number
}

export interface CalendarMonthlyWorkloadBalance {
  weekdayPending: number
  weekendPending: number
  heavyOrOverloadDays: number
  idleDays: number
  averageDailyLoadScore: number
  balanceHint: string
}

/**
 * 十一期新增：汇总当月逾期事项的聚集天数、最久逾期天数与最重逾期日。
 */
export function computeOverdueClusterSummary(
  monthModel: CalendarMonthModel,
  todayKey = '',
): CalendarOverdueClusterSummary {
  let totalOverdue = 0
  let overdueDaysCount = 0
  let oldestOverdueDateKey: string | null = null
  let highPriorityOverdueCount = 0
  let heaviestOverdueDateKey: string | null = null
  let heaviestOverdueCount = 0

  for (const cell of monthModel.cells) {
    if (!cell.inCurrentMonth) continue
    const overdueItems = cell.items.filter((item) => !item.done && item.isOverdue)
    if (overdueItems.length === 0) continue

    overdueDaysCount += 1
    totalOverdue += overdueItems.length
    if (!oldestOverdueDateKey || cell.dateKey < oldestOverdueDateKey) {
      oldestOverdueDateKey = cell.dateKey
    }
    for (const item of overdueItems) {
      if (item.priority === 'high') highPriorityOverdueCount += 1
    }
    if (
      overdueItems.length > heaviestOverdueCount ||
      (overdueItems.length === heaviestOverdueCount &&
        heaviestOverdueDateKey !== null &&
        cell.dateKey < heaviestOverdueDateKey)
    ) {
      heaviestOverdueCount = overdueItems.length
      heaviestOverdueDateKey = cell.dateKey
    }
  }

  const maxOverdueAgeDays =
    oldestOverdueDateKey && todayKey
      ? computeOverdueDaysCount(oldestOverdueDateKey, todayKey)
      : 0

  return {
    totalOverdue,
    overdueDaysCount,
    oldestOverdueDateKey,
    maxOverdueAgeDays,
    highPriorityOverdueCount,
    heaviestOverdueDateKey,
    heaviestOverdueCount,
  }
}

/**
 * 十一期新增：评估当月工作日/周末待办分布与高负荷日集中度。
 */
export function computeMonthlyWorkloadBalance(
  monthModel: CalendarMonthModel,
): CalendarMonthlyWorkloadBalance {
  let weekdayPending = 0
  let weekendPending = 0
  let heavyOrOverloadDays = 0
  let idleDays = 0
  let scoreSum = 0
  let monthDays = 0
  let totalItems = 0

  for (const cell of monthModel.cells) {
    if (!cell.inCurrentMonth) continue
    monthDays += 1
    totalItems += cell.items.length
    if (cell.isWeekend) {
      weekendPending += cell.pendingCount
    } else {
      weekdayPending += cell.pendingCount
    }
    const workload =
      cell.workloadLevel !== undefined && cell.workloadScore !== undefined
        ? { level: cell.workloadLevel, score: cell.workloadScore }
        : computeDayWorkload(cell)
    scoreSum += workload.score
    if (workload.level === 'heavy' || workload.level === 'overload') {
      heavyOrOverloadDays += 1
    } else if (workload.level === 'idle') {
      idleDays += 1
    }
  }

  const averageDailyLoadScore =
    monthDays > 0 ? Math.round((scoreSum / monthDays) * 10) / 10 : 0

  let balanceHint = '月度节奏均衡'
  if (totalItems === 0) {
    balanceHint = '本月暂无排期'
  } else if (weekendPending > weekdayPending && weekendPending >= 3) {
    balanceHint = '周末待办偏多，注意留白'
  } else if (heavyOrOverloadDays >= 3) {
    balanceHint = '高负荷日较集中，建议分散顺延'
  }

  return {
    weekdayPending,
    weekendPending,
    heavyOrOverloadDays,
    idleDays,
    averageDailyLoadScore,
    balanceHint,
  }
}

export interface CalendarQuickReschedulePlan {
  fromDateKey: string
  targetDateKey: string | null
  movableCount: number
  suggestedItemIds: number[]
  suggestedDueAtById: Record<number, string>
  reason: string
}

export interface CalendarMonthCarryOverForecast {
  overdueCarryOverCount: number
  upcomingPendingCount: number
  activeCompletionStreakDays: number
  projectedMonthCompletionPct: number
  carryOverRisk: 'low' | 'medium' | 'high'
}

/**
 * 十二期新增：为指定日期的待办生成一键顺延/改期建议，优先保留原时间并落到下一个空闲日。
 */
export function computeQuickReschedulePlan(
  monthModel: CalendarMonthModel,
  fromDateKey: string,
  targetDateKey?: string | null,
  options?: { onlyOverdue?: boolean; maxItems?: number },
): CalendarQuickReschedulePlan {
  const sourceCell = monthModel.cells.find((c) => c.dateKey === fromDateKey)
  if (!sourceCell) {
    return {
      fromDateKey,
      targetDateKey: null,
      movableCount: 0,
      suggestedItemIds: [],
      suggestedDueAtById: {},
      reason: '未找到指定日期',
    }
  }

  const onlyOverdue = options?.onlyOverdue ?? false
  const maxItems = Math.max(1, options?.maxItems ?? 5)
  const candidates = sourceCell.items
    .filter((item) => !item.done && (!onlyOverdue || item.isOverdue))
    .slice(0, maxItems)

  if (candidates.length === 0) {
    return {
      fromDateKey,
      targetDateKey: null,
      movableCount: 0,
      suggestedItemIds: [],
      suggestedDueAtById: {},
      reason: '无待改期事项',
    }
  }

  const resolvedTarget =
    targetDateKey && targetDateKey !== fromDateKey
      ? targetDateKey
      : findNextFreeDay(monthModel, fromDateKey)

  if (!resolvedTarget) {
    return {
      fromDateKey,
      targetDateKey: null,
      movableCount: 0,
      suggestedItemIds: [],
      suggestedDueAtById: {},
      reason: '未找到合适空闲日',
    }
  }

  const suggestedItemIds: number[] = []
  const suggestedDueAtById: Record<number, string> = {}
  for (const item of candidates) {
    suggestedItemIds.push(item.id)
    suggestedDueAtById[item.id] = computeRescheduledDueAt(
      resolvedTarget,
      item.timeLabel ?? '18:00',
      0,
    )
  }

  return {
    fromDateKey,
    targetDateKey: resolvedTarget,
    movableCount: suggestedItemIds.length,
    suggestedItemIds,
    suggestedDueAtById,
    reason: `建议顺延 ${suggestedItemIds.length} 项至 ${resolvedTarget.slice(5)}`,
  }
}

/**
 * 十二期新增：汇总当月逾期结转压力、连续完成天数与结转风险等级。
 */
export function computeMonthCarryOverForecast(
  monthModel: CalendarMonthModel,
  todayKey = '',
): CalendarMonthCarryOverForecast {
  let overdueCarryOverCount = 0
  let upcomingPendingCount = 0
  let currentStreak = 0
  let activeCompletionStreakDays = 0

  for (const cell of monthModel.cells) {
    if (!cell.inCurrentMonth) continue
    if (cell.doneCount > 0) {
      currentStreak += 1
      if (currentStreak > activeCompletionStreakDays) {
        activeCompletionStreakDays = currentStreak
      }
    } else {
      currentStreak = 0
    }

    for (const item of cell.items) {
      if (item.done) continue
      if (item.isOverdue) {
        overdueCarryOverCount += 1
      } else if (!todayKey || cell.dateKey >= todayKey) {
        upcomingPendingCount += 1
      }
    }
  }

  const total = monthModel.summary.doneInMonth + monthModel.summary.pendingInMonth
  const projectedMonthCompletionPct =
    total > 0 ? Math.round((monthModel.summary.doneInMonth / total) * 100) : 0

  const carryOverRisk: 'low' | 'medium' | 'high' =
    overdueCarryOverCount >= 4
      ? 'high'
      : overdueCarryOverCount >= 1
        ? 'medium'
        : 'low'

  return {
    overdueCarryOverCount,
    upcomingPendingCount,
    activeCompletionStreakDays,
    projectedMonthCompletionPct,
    carryOverRisk,
  }
}

export interface CalendarWeekCompletionMomentum {
  totalScheduled: number
  completionPct: number
  activeDaysCount: number
  topDayDateKey: string | null
  momentum: 'ahead' | 'steady' | 'behind'
}

export interface CalendarQuickDateJumpTargets {
  todayDateKey: string | null
  nextPendingDateKey: string | null
  firstOverdueDateKey: string | null
  nextFreeDateKey: string | null
}

/**
 * 十三期新增：汇总当前周的完成率、活跃天数、峰值日与推进节奏。
 */
export function computeWeekCompletionMomentum(
  weekModel: CalendarWeekModel,
): CalendarWeekCompletionMomentum {
  const totalScheduled = weekModel.totalPending + weekModel.totalDone
  const completionPct =
    totalScheduled > 0 ? Math.round((weekModel.totalDone / totalScheduled) * 100) : 0

  let activeDaysCount = 0
  let topDayDateKey: string | null = null
  let topDayCount = 0

  for (const day of weekModel.days) {
    const dayTotal = day.pendingCount + day.doneCount
    if (dayTotal > 0) {
      activeDaysCount += 1
      if (dayTotal > topDayCount) {
        topDayCount = dayTotal
        topDayDateKey = day.dateKey
      }
    }
  }

  const momentum: 'ahead' | 'steady' | 'behind' =
    weekModel.totalOverdue > 0
      ? 'behind'
      : completionPct >= 60 && weekModel.totalDone > 0
        ? 'ahead'
        : 'steady'

  return {
    totalScheduled,
    completionPct,
    activeDaysCount,
    topDayDateKey,
    momentum,
  }
}

/**
 * 十三期新增：计算当月快速跳转目标（今日、最近待办日、首个逾期日、下一空闲日）。
 */
export function computeQuickDateJumpTargets(
  monthModel: CalendarMonthModel,
  todayKey = '',
): CalendarQuickDateJumpTargets {
  const inMonthCells = monthModel.cells.filter((c) => c.inCurrentMonth)
  const todayCell = todayKey
    ? inMonthCells.find((c) => c.dateKey === todayKey) ?? null
    : null

  const firstOverdueCell = inMonthCells.find((c) => c.overdueCount > 0) ?? null
  const nextPendingCell =
    inMonthCells.find(
      (c) => c.pendingCount > 0 && (!todayKey || c.dateKey >= todayKey),
    ) ?? null

  const anchorKey = todayKey || inMonthCells[0]?.dateKey || ''
  const nextFreeDateKey = anchorKey ? findNextFreeDay(monthModel, anchorKey) : null

  return {
    todayDateKey: todayCell?.dateKey ?? null,
    nextPendingDateKey: nextPendingCell?.dateKey ?? null,
    firstOverdueDateKey: firstOverdueCell?.dateKey ?? null,
    nextFreeDateKey,
  }
}

export interface CalendarSelectedDayFocusBrief {
  dateKey: string | null
  totalCount: number
  pendingCount: number
  doneCount: number
  overdueCount: number
  highPriorityPendingCount: number
  completionPct: number
  focusLabel: 'clear' | 'done' | 'overdue' | 'busy' | 'normal'
}

export interface CalendarMonthPriorityAndWeekendSplit {
  highPriorityPendingInMonth: number
  weekdayPendingCount: number
  weekendPendingCount: number
  weekendSharePct: number
}

/**
 * 十四期新增：计算当前选中日期的聚焦摘要（完成率、高优待办数与状态标签）。
 */
export function computeSelectedDayFocusBrief(
  dayCell: CalendarDayCell | null,
): CalendarSelectedDayFocusBrief {
  if (!dayCell) {
    return {
      dateKey: null,
      totalCount: 0,
      pendingCount: 0,
      doneCount: 0,
      overdueCount: 0,
      highPriorityPendingCount: 0,
      completionPct: 0,
      focusLabel: 'clear',
    }
  }

  const totalCount = dayCell.pendingCount + dayCell.doneCount
  const completionPct =
    totalCount > 0 ? Math.round((dayCell.doneCount / totalCount) * 100) : 0
  const highPriorityPendingCount = dayCell.items.filter(
    (item) => !item.done && item.priority === 'high',
  ).length

  let focusLabel: CalendarSelectedDayFocusBrief['focusLabel'] = 'normal'
  if (totalCount === 0) {
    focusLabel = 'clear'
  } else if (dayCell.pendingCount === 0) {
    focusLabel = 'done'
  } else if (dayCell.overdueCount > 0) {
    focusLabel = 'overdue'
  } else if (dayCell.pendingCount >= 4 || highPriorityPendingCount >= 2) {
    focusLabel = 'busy'
  }

  return {
    dateKey: dayCell.dateKey,
    totalCount,
    pendingCount: dayCell.pendingCount,
    doneCount: dayCell.doneCount,
    overdueCount: dayCell.overdueCount,
    highPriorityPendingCount,
    completionPct,
    focusLabel,
  }
}

/**
 * 十四期新增：统计当月高优待办数量与工作日/周末待办分布占比。
 */
export function computeMonthPriorityAndWeekendSplit(
  monthModel: CalendarMonthModel,
): CalendarMonthPriorityAndWeekendSplit {
  let highPriorityPendingInMonth = 0
  let weekdayPendingCount = 0
  let weekendPendingCount = 0

  for (const cell of monthModel.cells) {
    if (!cell.inCurrentMonth) continue
    const [y, m, d] = cell.dateKey.split('-').map(Number)
    const dayOfWeek = new Date(y, m - 1, d).getDay()
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6

    if (isWeekend) {
      weekendPendingCount += cell.pendingCount
    } else {
      weekdayPendingCount += cell.pendingCount
    }

    for (const item of cell.items) {
      if (!item.done && item.priority === 'high') {
        highPriorityPendingInMonth += 1
      }
    }
  }

  const totalPending = weekdayPendingCount + weekendPendingCount
  const weekendSharePct =
    totalPending > 0 ? Math.round((weekendPendingCount / totalPending) * 100) : 0

  return {
    highPriorityPendingInMonth,
    weekdayPendingCount,
    weekendPendingCount,
    weekendSharePct,
  }
}

export interface CalendarMonthDensitySummary {
  totalDaysInMonth: number
  activeDays: number
  idleDays: number
  heavyOrOverloadDays: number
  avgItemsPerActiveDay: number
  densityTier: 'calm' | 'balanced' | 'packed'
}

/**
 * 十五期新增：统计当月日程密度（活跃天数、空闲天数、高负荷天数与日均事项数）。
 */
export function computeMonthDensitySummary(
  monthModel: CalendarMonthModel,
): CalendarMonthDensitySummary {
  let totalDaysInMonth = 0
  let activeDays = 0
  let idleDays = 0
  let heavyOrOverloadDays = 0
  let totalItems = 0

  for (const cell of monthModel.cells) {
    if (!cell.inCurrentMonth) continue
    totalDaysInMonth += 1
    const dayTotal = cell.pendingCount + cell.doneCount
    if (dayTotal > 0) {
      activeDays += 1
      totalItems += dayTotal
    } else {
      idleDays += 1
    }
    if (
      cell.workloadLevel === 'heavy' ||
      cell.workloadLevel === 'overload' ||
      cell.pendingCount >= 4
    ) {
      heavyOrOverloadDays += 1
    }
  }

  const avgItemsPerActiveDay =
    activeDays > 0 ? Math.round((totalItems / activeDays) * 10) / 10 : 0

  let densityTier: CalendarMonthDensitySummary['densityTier'] = 'balanced'
  if (activeDays === 0 || (avgItemsPerActiveDay < 2 && heavyOrOverloadDays === 0)) {
    densityTier = 'calm'
  } else if (heavyOrOverloadDays >= 3 || avgItemsPerActiveDay >= 3.5) {
    densityTier = 'packed'
  }

  return {
    totalDaysInMonth,
    activeDays,
    idleDays,
    heavyOrOverloadDays,
    avgItemsPerActiveDay,
    densityTier,
  }
}

export interface CalendarMonthPeakDaySummary {
  peakDateKey: string | null
  peakTotalCount: number
  peakPendingCount: number
  peakDoneCount: number
  multiItemDays: number
  singleItemDays: number
}

/**
 * 十六期新增：统计当月峰值日（事项最多的一天）及单/多事项天数分布。
 */
export function computeMonthPeakDaySummary(
  monthModel: CalendarMonthModel,
): CalendarMonthPeakDaySummary {
  let peakDateKey: string | null = null
  let peakTotalCount = 0
  let peakPendingCount = 0
  let peakDoneCount = 0
  let multiItemDays = 0
  let singleItemDays = 0

  for (const cell of monthModel.cells) {
    if (!cell.inCurrentMonth) continue
    const total = cell.pendingCount + cell.doneCount
    if (total === 1) {
      singleItemDays += 1
    } else if (total >= 2) {
      multiItemDays += 1
    }

    if (
      total > peakTotalCount ||
      (total > 0 && total === peakTotalCount && cell.pendingCount > peakPendingCount)
    ) {
      peakDateKey = cell.dateKey
      peakTotalCount = total
      peakPendingCount = cell.pendingCount
      peakDoneCount = cell.doneCount
    }
  }

  return {
    peakDateKey,
    peakTotalCount,
    peakPendingCount,
    peakDoneCount,
    multiItemDays,
    singleItemDays,
  }
}

export interface CalendarMonthCompletionStreakSummary {
  longestDoneStreak: number
  doneDaysCount: number
  zeroDonePendingDaysCount: number
  bestStreakRange: { startDateKey: string; endDateKey: string } | null
}

/**
 * 十七期新增：统计当月连续完成天数（最长连击）、完成天数及仅待办未完成天数。
 */
export function computeMonthCompletionStreakSummary(
  monthModel: CalendarMonthModel,
): CalendarMonthCompletionStreakSummary {
  let longestDoneStreak = 0
  let doneDaysCount = 0
  let zeroDonePendingDaysCount = 0
  let bestStreakRange: { startDateKey: string; endDateKey: string } | null = null

  let currentRunLength = 0
  let currentRunStart: string | null = null

  for (const cell of monthModel.cells) {
    if (!cell.inCurrentMonth) continue

    if (cell.doneCount > 0) {
      doneDaysCount += 1
      currentRunLength += 1
      if (currentRunStart === null) {
        currentRunStart = cell.dateKey
      }
      if (currentRunLength > longestDoneStreak) {
        longestDoneStreak = currentRunLength
        bestStreakRange = {
          startDateKey: currentRunStart,
          endDateKey: cell.dateKey,
        }
      }
    } else {
      currentRunLength = 0
      currentRunStart = null
      if (cell.pendingCount > 0) {
        zeroDonePendingDaysCount += 1
      }
    }
  }

  return {
    longestDoneStreak,
    doneDaysCount,
    zeroDonePendingDaysCount,
    bestStreakRange,
  }
}

export interface CalendarMonthPendingPrioritySummary {
  totalPendingCount: number
  highPendingCount: number
  normalPendingCount: number
  lowPendingCount: number
  overduePendingCount: number
  highPriorityDaysCount: number
  highPrioritySharePct: number
}

/**
 * 十八期新增：统计当月待办事项的优先级分布、逾期数量及高优待办占比。
 */
export function computeMonthPendingPrioritySummary(
  monthModel: CalendarMonthModel,
): CalendarMonthPendingPrioritySummary {
  let totalPendingCount = 0
  let highPendingCount = 0
  let normalPendingCount = 0
  let lowPendingCount = 0
  let overduePendingCount = 0
  let highPriorityDaysCount = 0

  for (const cell of monthModel.cells) {
    if (!cell.inCurrentMonth) continue

    let dayHasHighPending = false
    for (const item of cell.items) {
      if (item.done) continue
      totalPendingCount += 1
      if (item.isOverdue) {
        overduePendingCount += 1
      }
      if (item.priority === 'high') {
        highPendingCount += 1
        dayHasHighPending = true
      } else if ((item.priority as string) === 'low') {
        lowPendingCount += 1
      } else {
        normalPendingCount += 1
      }
    }

    if (dayHasHighPending) {
      highPriorityDaysCount += 1
    }
  }

  const highPrioritySharePct =
    totalPendingCount > 0 ? Math.round((highPendingCount / totalPendingCount) * 100) : 0

  return {
    totalPendingCount,
    highPendingCount,
    normalPendingCount,
    lowPendingCount,
    overduePendingCount,
    highPriorityDaysCount,
    highPrioritySharePct,
  }
}

export interface CalendarTimeSlotConflict {
  dateKey: string
  timeLabel: string
  items: CalendarTodoItem[]
  conflictCount: number
}

/**
 * 检测同一天同一时间点（timeLabel）存在多个待办的日程冲突。
 */
export function detectCalendarTimeConflicts(
  monthModel: CalendarMonthModel,
  includeDone = false,
): CalendarTimeSlotConflict[] {
  const conflicts: CalendarTimeSlotConflict[] = []

  for (const cell of monthModel.cells) {
    if (!cell.inCurrentMonth) continue
    const byTime = new Map<string, CalendarTodoItem[]>()
    for (const item of cell.items) {
      if (!includeDone && item.done) continue
      if (!item.timeLabel) continue
      const bucket = byTime.get(item.timeLabel)
      if (bucket) bucket.push(item)
      else byTime.set(item.timeLabel, [item])
    }

    for (const [timeLabel, items] of byTime.entries()) {
      if (items.length > 1) {
        conflicts.push({
          dateKey: cell.dateKey,
          timeLabel,
          items,
          conflictCount: items.length,
        })
      }
    }
  }

  return conflicts
}

export interface CalendarIcsEvent {
  uid: string
  summary: string
  dtStart: string
  description: string
  status: 'CONFIRMED' | 'COMPLETED'
}

/**
 * 生成当月待办的结构化 iCal 事件列表，供导出 .ics 前置组装使用。
 */
export function buildCalendarIcsEvents(
  monthModel: CalendarMonthModel,
  options: CalendarIcsOptions = {},
): CalendarIcsEvent[] {
  const includeDone = options.includeDone ?? false
  const authorName = options.authorName ?? ((who: string) => (who === 'lixq' ? 'Lixq' : 'Tangwz'))
  const events: CalendarIcsEvent[] = []

  for (const cell of monthModel.cells) {
    if (!cell.inCurrentMonth) continue
    for (const item of cell.items) {
      if (!includeDone && item.done) continue
      const compactDate = cell.dateKey.replace(/-/g, '')
      const dtStart = item.timeLabel
        ? `${compactDate}T${item.timeLabel.replace(':', '')}00`
        : compactDate
      events.push({
        uid: `todo-${item.id}-${compactDate}@tangwz`,
        summary: item.content,
        dtStart,
        description: `负责人: ${authorName(item.author)} | 优先级: ${item.priority}`,
        status: item.done ? 'COMPLETED' : 'CONFIRMED',
      })
    }
  }

  return events
}

export interface CalendarRecurringProjection {
  dateKey: string
  sourceTodoId: number
  content: string
  author: 'tangwz' | 'lixq'
  occurrenceIndex: number
}

/**
 * 按固定间隔天数推演周期性待办的未来日期；若传入 monthModel，则仅保留当月网格内的日期。
 */
export function projectRecurringTodoDates(
  todo: Pick<CoupleTodo, 'id' | 'content' | 'author'>,
  startDateKey: string,
  intervalDays: number,
  count: number,
  monthModel?: CalendarMonthModel,
): CalendarRecurringProjection[] {
  const safeInterval = Math.max(1, Math.trunc(intervalDays || 1))
  const safeCount = Math.max(0, Math.trunc(count || 0))
  if (safeCount === 0 || !toLocalDateKey(startDateKey)) return []

  const validMonthKeys = monthModel
    ? new Set(monthModel.cells.filter((c) => c.inCurrentMonth).map((c) => c.dateKey))
    : null

  const author = normalizeAuthor(todo.author)
  const projections: CalendarRecurringProjection[] = []

  for (let i = 0; i < safeCount; i++) {
    const dateKey = stepDateKey(startDateKey, i * safeInterval)
    if (validMonthKeys && !validMonthKeys.has(dateKey)) continue
    projections.push({
      dateKey,
      sourceTodoId: todo.id,
      content: todo.content,
      author,
      occurrenceIndex: i + 1,
    })
  }

  return projections
}

export interface CalendarPeriodCompletionStats {
  dayCount: number
  totalTodos: number
  doneTodos: number
  pendingTodos: number
  overdueTodos: number
  completionRatePct: number
  habitCheckins: number
  averageWorkloadScore: number
}

/**
 * 统计任意日期切片（如单周或当月）的待办完成率、习惯打卡与平均负荷分。
 */
export function computePeriodCompletionStats(
  days: readonly CalendarDayCell[],
): CalendarPeriodCompletionStats {
  let totalTodos = 0
  let doneTodos = 0
  let pendingTodos = 0
  let overdueTodos = 0
  let habitCheckins = 0
  let workloadSum = 0

  for (const day of days) {
    doneTodos += day.doneCount
    pendingTodos += day.pendingCount
    overdueTodos += day.overdueCount
    totalTodos += day.doneCount + day.pendingCount
    habitCheckins += day.habitCheckins.length
    workloadSum += day.workloadScore ?? computeDayWorkload(day).score
  }

  const dayCount = days.length
  const completionRatePct = totalTodos > 0 ? Math.round((doneTodos / totalTodos) * 100) : 0
  const averageWorkloadScore = dayCount > 0 ? Math.round((workloadSum / dayCount) * 10) / 10 : 0

  return {
    dayCount,
    totalTodos,
    doneTodos,
    pendingTodos,
    overdueTodos,
    completionRatePct,
    habitCheckins,
    averageWorkloadScore,
  }
}

/**
 * 从候选日期中挑选负荷最低的一天（用于智能顺延或均衡排期）。
 */
export function findLightestAvailableDay(
  days: readonly CalendarDayCell[],
  options: { afterDateKey?: string; excludeWeekends?: boolean } = {},
): CalendarDayCell | null {
  const { afterDateKey, excludeWeekends = false } = options
  let best: CalendarDayCell | null = null
  let bestScore = Infinity

  for (const day of days) {
    if (afterDateKey && day.dateKey <= afterDateKey) continue
    if (excludeWeekends && day.isWeekend) continue
    const score = day.workloadScore ?? computeDayWorkload(day).score
    if (score < bestScore) {
      bestScore = score
      best = day
    }
  }

  return best
}

export interface CalendarRescheduleSuggestion {
  todoId: number
  content: string
  fromDateKey: string
  suggestedDateKey: string
  fromWorkloadScore: number
  targetWorkloadScore: number
  reason: string
}

export interface RecommendRescheduleOptions {
  fromDateKey?: string
  maxSuggestions?: number
  excludeWeekends?: boolean
  overloadThreshold?: number
  includeOverdueOnly?: boolean
}

/**
 * 为高负荷日或已逾期但未完成的待办推荐更均衡的顺延日期，并模拟分配后的负荷避免扎堆。
 */
export function recommendRescheduleSlots(
  monthModel: CalendarMonthModel,
  options: RecommendRescheduleOptions = {},
): CalendarRescheduleSuggestion[] {
  const {
    fromDateKey,
    maxSuggestions = 5,
    excludeWeekends = false,
    overloadThreshold = 6,
    includeOverdueOnly = false,
  } = options

  if (maxSuggestions <= 0) return []

  const simulatedScores = new Map<string, number>()
  for (const cell of monthModel.cells) {
    simulatedScores.set(cell.dateKey, cell.workloadScore ?? computeDayWorkload(cell).score)
  }

  const candidateTargets = monthModel.cells.filter((cell) => {
    if (fromDateKey && cell.dateKey <= fromDateKey) return false
    if (excludeWeekends && cell.isWeekend) return false
    return true
  })

  if (candidateTargets.length === 0) return []

  const suggestions: CalendarRescheduleSuggestion[] = []

  for (const cell of monthModel.cells) {
    if (suggestions.length >= maxSuggestions) break
    const sourceScore = simulatedScores.get(cell.dateKey) ?? 0
    const isOverloaded = sourceScore >= overloadThreshold

    for (const item of cell.items) {
      if (suggestions.length >= maxSuggestions) break
      if (item.done) continue
      if (includeOverdueOnly && !item.isOverdue) continue
      if (!includeOverdueOnly && !item.isOverdue && !isOverloaded) continue

      let bestTarget: CalendarDayCell | null = null
      let bestTargetScore = Infinity

      for (const target of candidateTargets) {
        if (target.dateKey === cell.dateKey) continue
        const targetScore = simulatedScores.get(target.dateKey) ?? 0
        if (targetScore < bestTargetScore) {
          bestTargetScore = targetScore
          bestTarget = target
        }
      }

      if (!bestTarget) continue
      if (!item.isOverdue && bestTargetScore >= sourceScore) continue

      const itemWeight = item.priority === 'high' ? 3 : item.priority === 'medium' ? 2 : 1
      simulatedScores.set(cell.dateKey, Math.max(0, sourceScore - itemWeight))
      simulatedScores.set(bestTarget.dateKey, bestTargetScore + itemWeight)

      suggestions.push({
        todoId: item.id,
        content: item.content,
        fromDateKey: cell.dateKey,
        suggestedDateKey: bestTarget.dateKey,
        fromWorkloadScore: sourceScore,
        targetWorkloadScore: bestTargetScore,
        reason: item.isOverdue ? 'overdue' : 'overload',
      })
    }
  }

  return suggestions
}

export interface CalendarWeekComparison {
  currentWeek: CalendarPeriodCompletionStats
  previousWeek: CalendarPeriodCompletionStats
  pendingDelta: number
  doneDelta: number
  completionRateDeltaPct: number
  workloadScoreDelta: number
  trend: 'lighter' | 'heavier' | 'steady'
}

/**
 * 对比相邻两周的待办完成情况与平均负荷变化趋势。
 */
export function compareWeekWorkloads(
  currentWeekDays: readonly CalendarDayCell[],
  previousWeekDays: readonly CalendarDayCell[],
): CalendarWeekComparison {
  const currentWeek = computePeriodCompletionStats(currentWeekDays)
  const previousWeek = computePeriodCompletionStats(previousWeekDays)

  const pendingDelta = currentWeek.pendingTodos - previousWeek.pendingTodos
  const doneDelta = currentWeek.doneTodos - previousWeek.doneTodos
  const completionRateDeltaPct = currentWeek.completionRatePct - previousWeek.completionRatePct
  const workloadScoreDelta =
    Math.round((currentWeek.averageWorkloadScore - previousWeek.averageWorkloadScore) * 10) / 10

  const trend: CalendarWeekComparison['trend'] =
    workloadScoreDelta <= -1 ? 'lighter' : workloadScoreDelta >= 1 ? 'heavier' : 'steady'

  return {
    currentWeek,
    previousWeek,
    pendingDelta,
    doneDelta,
    completionRateDeltaPct,
    workloadScoreDelta,
    trend,
  }
}

export interface CalendarHabitStreakSummary {
  habitId: string
  habitName: string
  totalCheckins: number
  currentStreak: number
  longestStreak: number
  lastCheckinDateKey: string | null
}

function parseDateKeyToUtcDayIndex(dateKey: string): number | null {
  const match = DATE_ONLY_RE.exec(dateKey)
  if (!match) return null
  const y = Number(match[1])
  const m = Number(match[2])
  const d = Number(match[3])
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000)
}

/**
 * 统计每个习惯的总打卡次数、当前连续天数与历史最长连续天数。
 */
export function analyzeHabitStreaks(
  habits: readonly { id: string; name: string; dates: readonly string[] }[],
  referenceDateKey?: string,
): CalendarHabitStreakSummary[] {
  const refDayIndex = referenceDateKey ? parseDateKeyToUtcDayIndex(referenceDateKey) : null

  return habits.map((habit) => {
    const uniqueDayIndices = Array.from(
      new Set(
        habit.dates
          .map((d) => toLocalDateKey(d))
          .filter((d): d is string => d !== null)
          .map((d) => parseDateKeyToUtcDayIndex(d))
          .filter((idx): idx is number => idx !== null),
      ),
    ).sort((a, b) => a - b)

    if (uniqueDayIndices.length === 0) {
      return {
        habitId: habit.id,
        habitName: habit.name,
        totalCheckins: 0,
        currentStreak: 0,
        longestStreak: 0,
        lastCheckinDateKey: null,
      }
    }

    let longestStreak = 1
    let run = 1
    for (let i = 1; i < uniqueDayIndices.length; i++) {
      if (uniqueDayIndices[i]! === uniqueDayIndices[i - 1]! + 1) {
        run += 1
        if (run > longestStreak) longestStreak = run
      } else {
        run = 1
      }
    }

    const lastIdx = uniqueDayIndices[uniqueDayIndices.length - 1]!
    const lastDate = new Date(lastIdx * 86_400_000)
    const lastCheckinDateKey = `${lastDate.getUTCFullYear()}-${String(lastDate.getUTCMonth() + 1).padStart(2, '0')}-${String(lastDate.getUTCDate()).padStart(2, '0')}`

    let currentStreak = 0
    if (refDayIndex === null || lastIdx === refDayIndex || lastIdx === refDayIndex - 1) {
      currentStreak = 1
      for (let i = uniqueDayIndices.length - 2; i >= 0; i--) {
        if (uniqueDayIndices[i]! === uniqueDayIndices[i + 1]! - 1) {
          currentStreak += 1
        } else {
          break
        }
      }
    }

    return {
      habitId: habit.id,
      habitName: habit.name,
      totalCheckins: uniqueDayIndices.length,
      currentStreak,
      longestStreak,
      lastCheckinDateKey,
    }
  })
}

export interface OverdueRolloverSummary {
  referenceDateKey: string
  totalOverdueCount: number
  byAuthor: { tangwz: number; lixq: number }
  byPriority: { high: number; medium: number; normal: number }
  oldestOverdueDateKey: string | null
  suggestedRolloverDateKey: string
  items: CalendarTodoItem[]
}

/**
 * 汇总指定参考日期之前的逾期未完成事项，并给出顺延目标日期建议。
 */
export function summarizeOverdueRollover(
  monthModel: CalendarMonthModel,
  referenceDateKey: string,
): OverdueRolloverSummary {
  const overdueItems: CalendarTodoItem[] = []
  const byAuthor = { tangwz: 0, lixq: 0 }
  const byPriority = { high: 0, medium: 0, normal: 0 }
  let oldestOverdueDateKey: string | null = null

  for (const cell of monthModel.cells) {
    if (!cell.inCurrentMonth) continue
    for (const item of cell.items) {
      if (item.done) continue
      if (item.isOverdue || (referenceDateKey && item.dateKey < referenceDateKey)) {
        overdueItems.push(item)
        byAuthor[item.author] += 1
        byPriority[item.priority] += 1
        if (!oldestOverdueDateKey || item.dateKey < oldestOverdueDateKey) {
          oldestOverdueDateKey = item.dateKey
        }
      }
    }
  }

  overdueItems.sort((a, b) => {
    const pwDiff = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority]
    if (pwDiff !== 0) return pwDiff
    if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey)
    return a.id - b.id
  })

  const futureCells = monthModel.cells.filter(
    (c) => c.inCurrentMonth && (!referenceDateKey || c.dateKey >= referenceDateKey),
  )
  let lightestCell: CalendarDayCell | null = null
  for (const c of futureCells) {
    if (
      !lightestCell ||
      (c.workloadScore ?? 0) < (lightestCell.workloadScore ?? 0)
    ) {
      lightestCell = c
    }
  }

  const suggestedRolloverDateKey =
    lightestCell?.dateKey ?? stepDateKey(referenceDateKey || monthModel.cells[0]?.dateKey || '2026-01-01', 1)

  return {
    referenceDateKey,
    totalOverdueCount: overdueItems.length,
    byAuthor,
    byPriority,
    oldestOverdueDateKey,
    suggestedRolloverDateKey,
    items: overdueItems,
  }
}

export interface DayFreeTimeSlot {
  startTime: string
  endTime: string
}

export interface DayFreeTimeSlotsResult {
  dateKey: string
  occupiedTimes: string[]
  freeSlots: DayFreeTimeSlot[]
}

function formatMinutesToHHMM(totalMinutes: number): string {
  const hh = Math.floor(totalMinutes / 60)
  const mm = totalMinutes % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

/**
 * 检测指定日期单元格内的空闲时间段（默认 09:00 - 21:00，步长 60 分钟）。
 */
export function findFreeTimeSlotsForDay(
  cell: CalendarDayCell | null,
  options: { startHour?: number; endHour?: number; slotMinutes?: number } = {},
): DayFreeTimeSlotsResult {
  const startHour = Math.max(0, Math.min(23, Math.floor(options.startHour ?? 9)))
  const endHour = Math.max(startHour + 1, Math.min(24, Math.floor(options.endHour ?? 21)))
  const slotMinutes = Math.max(15, Math.min(240, Math.floor(options.slotMinutes ?? 60)))

  if (!cell) {
    return { dateKey: '', occupiedTimes: [], freeSlots: [] }
  }

  const occupiedSet = new Set<string>()
  for (const item of cell.items) {
    if (!item.done && item.timeLabel) {
      occupiedSet.add(item.timeLabel)
    }
  }
  const occupiedTimes = Array.from(occupiedSet).sort()

  const freeSlots: DayFreeTimeSlot[] = []
  const startMin = startHour * 60
  const endMin = endHour * 60

  for (let m = startMin; m + slotMinutes <= endMin; m += slotMinutes) {
    const startTime = formatMinutesToHHMM(m)
    const endTime = formatMinutesToHHMM(m + slotMinutes)
    if (!occupiedSet.has(startTime)) {
      freeSlots.push({ startTime, endTime })
    }
  }

  return {
    dateKey: cell.dateKey,
    occupiedTimes,
    freeSlots,
  }
}

// --- Todos 日历十三期：连续打卡与多日空闲窗口 (Round 3) ---

export type CalendarBalanceTier = 'balanced' | 'skewed' | 'overloaded'

export interface CalendarStreakAndBalanceReport {
  activeDaysCount: number
  longestStreakDays: number
  currentStreakDays: number
  weekdayPending: number
  weekendPending: number
  balanceScore: number
  balanceTier: CalendarBalanceTier
}

/**
 * 十三期新增：综合检测当月连续完成/打卡天数与工作日/周末负荷均衡度评分（0-100）。
 */
export function evaluateCalendarStreakAndBalance(
  monthModel: CalendarMonthModel,
): CalendarStreakAndBalanceReport {
  const streakSummary = computeCalendarStreakSummary(monthModel)
  const balance = computeMonthlyWorkloadBalance(monthModel)

  let activeDaysCount = 0
  let totalMonthDays = 0
  for (const cell of monthModel.cells) {
    if (!cell.inCurrentMonth) continue
    totalMonthDays += 1
    if (cell.doneCount > 0 || cell.habitCheckins.length > 0) {
      activeDaysCount += 1
    }
  }

  const totalPending = balance.weekdayPending + balance.weekendPending
  const weekendRatio = totalPending > 0 ? balance.weekendPending / totalPending : 0
  const overloadRatio =
    totalMonthDays > 0 ? balance.heavyOrOverloadDays / totalMonthDays : 0

  const penalty = Math.round(weekendRatio * 35 + overloadRatio * 65)
  const balanceScore = Math.max(0, Math.min(100, 100 - penalty))

  let balanceTier: CalendarBalanceTier = 'balanced'
  if (balanceScore < 55) balanceTier = 'overloaded'
  else if (balanceScore < 80) balanceTier = 'skewed'

  return {
    activeDaysCount,
    longestStreakDays: streakSummary.longestActiveStreak,
    currentStreakDays: streakSummary.currentActiveStreak,
    weekdayPending: balance.weekdayPending,
    weekendPending: balance.weekendPending,
    balanceScore,
    balanceTier,
  }
}

export interface MultiDayFreeWindowDay {
  dateKey: string
  freeSlotCount: number
  occupiedCount: number
  freeSlots: DayFreeTimeSlot[]
}

export interface MultiDayFreeWindowsResult {
  fromDateKey: string
  windowDays: number
  totalFreeSlots: number
  bestDateKey: string | null
  days: MultiDayFreeWindowDay[]
}

/**
 * 十三期新增：跨多日窗口扫描空闲时间段，汇总每日可用时段并推荐最宽松日期。
 */
export function findMultiDayFreeWindows(
  monthModel: CalendarMonthModel,
  options: {
    fromDateKey?: string
    days?: number
    startHour?: number
    endHour?: number
    slotMinutes?: number
  } = {},
): MultiDayFreeWindowsResult {
  const windowDays = Math.max(1, Math.min(14, Math.floor(options.days ?? 7)))
  const monthCells = monthModel.cells.filter((c) => c.inCurrentMonth)
  const fromDateKey = options.fromDateKey ?? monthCells[0]?.dateKey ?? ''

  const targetCells = monthCells
    .filter((c) => !fromDateKey || c.dateKey >= fromDateKey)
    .slice(0, windowDays)

  const days: MultiDayFreeWindowDay[] = []
  let totalFreeSlots = 0
  let bestDateKey: string | null = null
  let bestCount = -1

  for (const cell of targetCells) {
    const dayResult = findFreeTimeSlotsForDay(cell, {
      startHour: options.startHour,
      endHour: options.endHour,
      slotMinutes: options.slotMinutes,
    })
    totalFreeSlots += dayResult.freeSlots.length
    if (dayResult.freeSlots.length > bestCount) {
      bestCount = dayResult.freeSlots.length
      bestDateKey = cell.dateKey
    }
    days.push({
      dateKey: cell.dateKey,
      freeSlotCount: dayResult.freeSlots.length,
      occupiedCount: dayResult.occupiedTimes.length,
      freeSlots: dayResult.freeSlots,
    })
  }

  return {
    fromDateKey,
    windowDays,
    totalFreeSlots,
    bestDateKey,
    days,
  }
}

export interface AgendaRangeSummary {
  startDateKey: string
  endDateKey: string
  dayCount: number
  totalItems: number
  pendingCount: number
  doneCount: number
  overdueCount: number
  habitCheckinTotal: number
  busiestDateKey: string | null
}

/**
 * 汇总指定闭区间 [startDateKey, endDateKey] 内的待办与习惯打卡统计。
 */
export function computeAgendaRangeSummary(
  monthModel: CalendarMonthModel,
  startDateKey: string,
  endDateKey: string,
): AgendaRangeSummary {
  const [fromKey, toKey] =
    startDateKey <= endDateKey ? [startDateKey, endDateKey] : [endDateKey, startDateKey]

  const matched = monthModel.cells.filter(
    (c) => c.dateKey >= fromKey && c.dateKey <= toKey,
  )

  let totalItems = 0
  let pendingCount = 0
  let doneCount = 0
  let overdueCount = 0
  let habitCheckinTotal = 0
  let busiestDateKey: string | null = null
  let busiestCount = 0

  for (const cell of matched) {
    totalItems += cell.items.length
    pendingCount += cell.pendingCount
    doneCount += cell.doneCount
    overdueCount += cell.overdueCount
    habitCheckinTotal += cell.habitCheckins.length
    if (cell.items.length > busiestCount) {
      busiestCount = cell.items.length
      busiestDateKey = cell.dateKey
    }
  }

  return {
    startDateKey: fromKey,
    endDateKey: toKey,
    dayCount: matched.length,
    totalItems,
    pendingCount,
    doneCount,
    overdueCount,
    habitCheckinTotal,
    busiestDateKey,
  }
}

export interface AuthorOverlapDay {
  dateKey: string
  tangwzCount: number
  lixqCount: number
  totalCount: number
}

/**
 * 查找当月内两位作者均有排期事项的重叠日期，按总事项数降序排列。
 */
export function findAuthorOverlapDays(
  monthModel: CalendarMonthModel,
): AuthorOverlapDay[] {
  const overlaps: AuthorOverlapDay[] = []

  for (const cell of monthModel.cells) {
    if (!cell.inCurrentMonth || cell.items.length < 2) continue
    let tangwzCount = 0
    let lixqCount = 0
    for (const item of cell.items) {
      if (item.author === 'lixq') lixqCount += 1
      else tangwzCount += 1
    }
    if (tangwzCount > 0 && lixqCount > 0) {
      overlaps.push({
        dateKey: cell.dateKey,
        tangwzCount,
        lixqCount,
        totalCount: tangwzCount + lixqCount,
      })
    }
  }

  overlaps.sort((a, b) => b.totalCount - a.totalCount || a.dateKey.localeCompare(b.dateKey))
  return overlaps
}




