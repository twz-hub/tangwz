import type { CoupleTodo } from './api'

export interface WeeklyReportAuthorStat {
  author: string
  total: number
  completed: number
}

export interface WeeklyReportTagStat {
  tag: string
  total: number
  completed: number
}

export interface WeeklyReportHighlight {
  id: number
  content: string
  author: string
  createdAtMs: number
}

export interface WeeklyReport {
  startMs: number
  endMs: number
  startDateKey: string
  endDateKey: string
  label: string
  addedCount: number
  completedCount: number
  completionRate: number
  byAuthor: WeeklyReportAuthorStat[]
  byTag: WeeklyReportTagStat[]
  highlights: WeeklyReportHighlight[]
}

export interface BuildWeeklyReportOptions {
  referenceDate?: Date | number
  weekOffset?: number
  getTags?: (todo: CoupleTodo) => string[]
  maxHighlights?: number
}

function formatDateKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function normalizeTodoTimestampMs(createdAt: number): number {
  if (!Number.isFinite(createdAt) || createdAt <= 0) return 0
  return createdAt < 1e12 ? createdAt * 1000 : createdAt
}

export function getWeekRange(
  referenceDate: Date | number = new Date(),
  weekOffset = 0,
): {
  startMs: number
  endMs: number
  startDateKey: string
  endDateKey: string
  label: string
} {
  const base = referenceDate instanceof Date ? new Date(referenceDate.getTime()) : new Date(referenceDate)
  const day = base.getDay()
  const diffToMonday = day === 0 ? -6 : 1 - day
  const monday = new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate() + diffToMonday + weekOffset * 7,
    0,
    0,
    0,
    0,
  )
  const nextMonday = new Date(
    monday.getFullYear(),
    monday.getMonth(),
    monday.getDate() + 7,
    0,
    0,
    0,
    0,
  )
  const sunday = new Date(
    monday.getFullYear(),
    monday.getMonth(),
    monday.getDate() + 6,
    0,
    0,
    0,
    0,
  )
  const startDateKey = formatDateKey(monday)
  const endDateKey = formatDateKey(sunday)
  return {
    startMs: monday.getTime(),
    endMs: nextMonday.getTime(),
    startDateKey,
    endDateKey,
    label: `${startDateKey} ~ ${endDateKey}`,
  }
}

export function buildWeeklyReport(
  todos: CoupleTodo[],
  options: BuildWeeklyReportOptions = {},
): WeeklyReport {
  const {
    referenceDate = new Date(),
    weekOffset = 0,
    getTags = () => [],
    maxHighlights = 5,
  } = options

  const range = getWeekRange(referenceDate, weekOffset)
  const weekTodos = todos.filter((todo) => {
    const ms = normalizeTodoTimestampMs(todo.created_at)
    return ms >= range.startMs && ms < range.endMs
  })

  const addedCount = weekTodos.length
  const completedTodos = weekTodos.filter((todo) => todo.done)
  const completedCount = completedTodos.length
  const completionRate = addedCount > 0 ? Math.round((completedCount / addedCount) * 100) : 0

  const authorMap = new Map<string, WeeklyReportAuthorStat>()
  const tagMap = new Map<string, WeeklyReportTagStat>()

  for (const todo of weekTodos) {
    const authorKey = todo.author?.trim() || '未知'
    const authorStat = authorMap.get(authorKey) ?? { author: authorKey, total: 0, completed: 0 }
    authorStat.total += 1
    if (todo.done) authorStat.completed += 1
    authorMap.set(authorKey, authorStat)

    for (const rawTag of getTags(todo)) {
      const tag = rawTag.trim()
      if (!tag) continue
      const tagStat = tagMap.get(tag) ?? { tag, total: 0, completed: 0 }
      tagStat.total += 1
      if (todo.done) tagStat.completed += 1
      tagMap.set(tag, tagStat)
    }
  }

  const byAuthor = [...authorMap.values()].sort(
    (a, b) => b.total - a.total || a.author.localeCompare(b.author),
  )
  const byTag = [...tagMap.values()].sort(
    (a, b) => b.total - a.total || a.tag.localeCompare(b.tag),
  )

  const highlights = completedTodos
    .map((todo) => ({
      id: todo.id,
      content: todo.content,
      author: todo.author?.trim() || '未知',
      createdAtMs: normalizeTodoTimestampMs(todo.created_at),
    }))
    .sort((a, b) => b.createdAtMs - a.createdAtMs || b.id - a.id)
    .slice(0, Math.max(0, maxHighlights))

  return {
    ...range,
    addedCount,
    completedCount,
    completionRate,
    byAuthor,
    byTag,
    highlights,
  }
}

export function formatWeeklyReportMarkdown(
  report: WeeklyReport,
  authorLabel: (author: string) => string = (author) => author,
): string {
  const lines: string[] = [
    `## 待办周报 (${report.label})`,
    '',
    `- 新增待办：${report.addedCount} 项`,
    `- 已完成：${report.completedCount} 项`,
    `- 完成率：${report.completionRate}%`,
  ]

  if (report.byAuthor.length > 0) {
    lines.push('', '### 成员统计')
    for (const item of report.byAuthor) {
      lines.push(`- ${authorLabel(item.author)}：完成 ${item.completed} / ${item.total} 项`)
    }
  }

  if (report.byTag.length > 0) {
    lines.push('', '### 标签分布')
    for (const item of report.byTag) {
      lines.push(`- #${item.tag}：完成 ${item.completed} / ${item.total} 项`)
    }
  }

  lines.push('', '### 本周完成亮点')
  if (report.highlights.length === 0) {
    lines.push('- 暂无已完成事项')
  } else {
    for (const item of report.highlights) {
      lines.push(`- [x] ${item.content}（${authorLabel(item.author)}）`)
    }
  }

  return lines.join('\n')
}
