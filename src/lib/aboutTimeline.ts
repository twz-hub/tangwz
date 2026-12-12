export type TimelineCategory = '全部' | '里程碑' | '功能' | '工程'

export interface TimelineMilestone {
  id: string
  date: string
  title: string
  category: Exclude<TimelineCategory, '全部'>
  summary: string
  highlights: string[]
}

export interface TimelineFilterOptions {
  category?: TimelineCategory
  period?: string
}

export interface TimelineStats {
  total: number
  span: string
  byCategory: Record<Exclude<TimelineCategory, '全部'>, number>
}

export function getTimelinePeriods(milestones: readonly TimelineMilestone[]): string[] {
  const seen = new Set<string>()
  for (const item of milestones) {
    if (item.date) seen.add(item.date)
  }
  return ['全部', ...Array.from(seen).sort()]
}

export function filterMilestones(
  milestones: readonly TimelineMilestone[],
  options: TimelineFilterOptions = {},
): TimelineMilestone[] {
  const { category = '全部', period = '全部' } = options
  return milestones.filter((item) => {
    const matchCategory = category === '全部' || item.category === category
    const matchPeriod = period === '全部' || item.date === period || item.date.startsWith(period)
    return matchCategory && matchPeriod
  })
}

export function getTimelineStats(milestones: readonly TimelineMilestone[]): TimelineStats {
  const byCategory: Record<Exclude<TimelineCategory, '全部'>, number> = {
    里程碑: 0,
    功能: 0,
    工程: 0,
  }
  const dates: string[] = []
  for (const item of milestones) {
    byCategory[item.category] = (byCategory[item.category] ?? 0) + 1
    if (item.date) dates.push(item.date)
  }
  dates.sort()
  const span =
    dates.length === 0
      ? '暂无'
      : dates[0] === dates[dates.length - 1]
        ? dates[0]!
        : `${dates[0]} ~ ${dates[dates.length - 1]}`

  return {
    total: milestones.length,
    span,
    byCategory,
  }
}

export function getAdjacentMilestoneId(
  milestones: readonly TimelineMilestone[],
  currentId: string,
  direction: 'prev' | 'next',
): string | null {
  if (milestones.length === 0) return null
  const idx = milestones.findIndex((item) => item.id === currentId)
  if (idx === -1) return milestones[0]!.id
  const nextIdx = direction === 'prev' ? idx - 1 : idx + 1
  if (nextIdx < 0 || nextIdx >= milestones.length) return null
  return milestones[nextIdx]!.id
}
