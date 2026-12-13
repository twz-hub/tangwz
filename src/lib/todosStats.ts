import type { CoupleTodo } from './api.ts'
import { normalizeTodoTimestampMs } from './todosWeeklyReport.ts'
import type { TodoPriority, TodoReminderConfig } from './todoReminders.ts'

export interface TodoPriorityDistribution {
  high: { total: number; done: number }
  medium: { total: number; done: number }
  normal: { total: number; done: number }
}

export interface TodoCollaborationMetrics {
  tangwz: { total: number; done: number }
  lixq: { total: number; done: number }
  shared: { total: number; done: number }
  sharedRatio: number
}

export interface TodoVelocityWindow {
  days: number
  added: number
  completed: number
  rate: number
}

export interface TodoTagRankingItem {
  tag: string
  total: number
  done: number
  rate: number
}

export interface HabitConsistencySummary {
  totalHabits: number
  activeToday: number
  totalCheckinsLast7Days: number
  consistencyScore: number
  topStreakHabit: { name: string; count: number } | null
}

export interface TodosStatsOverview {
  total: number
  completed: number
  pending: number
  completionRate: number
  overduePending: number
  dueSoonPending: number
  priority: TodoPriorityDistribution
  collaboration: TodoCollaborationMetrics
  velocity7d: TodoVelocityWindow
  velocity30d: TodoVelocityWindow
  topTags: TodoTagRankingItem[]
  habits: HabitConsistencySummary
}

export interface BuildTodosStatsOptions {
  nowMs?: number
  reminders?: Record<string, TodoReminderConfig>
  assignees?: Record<string, 'tangwz' | 'lixq' | 'shared'>
  getTags?: (todo: CoupleTodo) => string[]
  habits?: Array<{ id: string; name: string; dates: string[] }>
}

function formatLocalDate(ms: number): string {
  const d = new Date(ms)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function buildTodosStatsOverview(
  todos: readonly CoupleTodo[],
  options: BuildTodosStatsOptions = {},
): TodosStatsOverview {
  const nowMs = options.nowMs ?? Date.now()
  const reminders = options.reminders ?? {}
  const assignees = options.assignees ?? {}
  const getTags = options.getTags ?? (() => [])
  const habits = options.habits ?? []

  const total = todos.length
  const completed = todos.filter((t) => t.done).length
  const pending = total - completed
  const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0

  const priority: TodoPriorityDistribution = {
    high: { total: 0, done: 0 },
    medium: { total: 0, done: 0 },
    normal: { total: 0, done: 0 },
  }

  const collaboration: TodoCollaborationMetrics = {
    tangwz: { total: 0, done: 0 },
    lixq: { total: 0, done: 0 },
    shared: { total: 0, done: 0 },
    sharedRatio: 0,
  }

  const todayKey = formatLocalDate(nowMs)
  const soonKey = formatLocalDate(nowMs + 3 * 86_400_000)
  let overduePending = 0
  let dueSoonPending = 0

  const cutoff7d = nowMs - 7 * 86_400_000
  const cutoff30d = nowMs - 30 * 86_400_000
  let added7d = 0
  let completed7d = 0
  let added30d = 0
  let completed30d = 0

  const tagMap = new Map<string, { total: number; done: number }>()

  for (const todo of todos) {
    const rem = reminders[String(todo.id)]
    const prio: TodoPriority =
      rem?.priority === 'high' || rem?.priority === 'medium' ? rem.priority : 'normal'
    priority[prio].total += 1
    if (todo.done) priority[prio].done += 1

    const owner = assignees[String(todo.id)] ?? (todo.author === 'lixq' ? 'lixq' : 'tangwz')
    const bucket = owner === 'shared' ? 'shared' : owner === 'lixq' ? 'lixq' : 'tangwz'
    collaboration[bucket].total += 1
    if (todo.done) collaboration[bucket].done += 1

    const dueRaw = rem?.dueAt ?? (rem as { dueDate?: string } | undefined)?.dueDate
    if (!todo.done && dueRaw) {
      const dueKey = dueRaw.slice(0, 10)
      if (dueKey < todayKey) overduePending += 1
      else if (dueKey <= soonKey) dueSoonPending += 1
    }

    const createdMs = normalizeTodoTimestampMs(todo.created_at)
    if (createdMs >= cutoff7d) {
      added7d += 1
      if (todo.done) completed7d += 1
    }
    if (createdMs >= cutoff30d) {
      added30d += 1
      if (todo.done) completed30d += 1
    }

    for (const raw of getTags(todo)) {
      const tag = raw.trim().replace(/^#+/, '')
      if (!tag) continue
      const prev = tagMap.get(tag) ?? { total: 0, done: 0 }
      prev.total += 1
      if (todo.done) prev.done += 1
      tagMap.set(tag, prev)
    }
  }

  collaboration.sharedRatio =
    total > 0 ? Math.round((collaboration.shared.total / total) * 100) : 0

  const topTags: TodoTagRankingItem[] = [...tagMap.entries()]
    .map(([tag, val]) => ({
      tag,
      total: val.total,
      done: val.done,
      rate: val.total > 0 ? Math.round((val.done / val.total) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total || b.done - a.done || a.tag.localeCompare(b.tag))
    .slice(0, 8)

  // Habit consistency in last 7 days
  const last7Keys = new Set<string>()
  for (let i = 0; i < 7; i++) {
    last7Keys.add(formatLocalDate(nowMs - i * 86_400_000))
  }
  let activeToday = 0
  let totalCheckinsLast7Days = 0
  let topStreakHabit: { name: string; count: number } | null = null

  for (const h of habits) {
    if (h.dates.includes(todayKey)) activeToday += 1
    const in7 = h.dates.filter((d) => last7Keys.has(d)).length
    totalCheckinsLast7Days += in7
    if (h.dates.length > 0 && (!topStreakHabit || h.dates.length > topStreakHabit.count)) {
      topStreakHabit = { name: h.name, count: h.dates.length }
    }
  }

  const maxPossibleCheckins = habits.length * 7
  const consistencyScore =
    maxPossibleCheckins > 0 ? Math.round((totalCheckinsLast7Days / maxPossibleCheckins) * 100) : 0

  return {
    total,
    completed,
    pending,
    completionRate,
    overduePending,
    dueSoonPending,
    priority,
    collaboration,
    velocity7d: {
      days: 7,
      added: added7d,
      completed: completed7d,
      rate: added7d > 0 ? Math.round((completed7d / added7d) * 100) : 0,
    },
    velocity30d: {
      days: 30,
      added: added30d,
      completed: completed30d,
      rate: added30d > 0 ? Math.round((completed30d / added30d) * 100) : 0,
    },
    topTags,
    habits: {
      totalHabits: habits.length,
      activeToday,
      totalCheckinsLast7Days,
      consistencyScore,
      topStreakHabit,
    },
  }
}
