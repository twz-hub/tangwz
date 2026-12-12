export interface YearMonthDayBreakdown {
  years: number
  months: number
  days: number
  text: string
}

export interface MilestoneInfo {
  prev: number
  next: number
  daysRemaining: number
  dateText: string
  progress: number
  progressPct: number
  isTodayMilestone: boolean
}

export interface NextAnniversaryInfo {
  dateText: string
  daysRemaining: number
  yearsCount: number
}

export interface DateDisplayItem {
  title: string
  date: string
  label: string
  status: 'today' | 'tomorrow' | 'upcoming' | 'past'
  daysRemaining: number
  progress: number
  isHighlight: boolean
  badge?: string
  sortKey: number
}

export interface RawCoupleDate {
  title: string
  date: string
  repeat?: boolean | number
}

const FIXED_MILESTONES = [
  100, 200, 300, 365, 500, 730, 1000, 1095, 1314, 1500, 1825, 2000, 2500, 3000, 3650,
]

export function calendarDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000
}

/** 每年重复的月日在平年落地：2月29日钳到当年该月最后一天，而不是滚成 3 月 1 日 */
export function annualDate(year: number, monthIndex: number, day: number): Date {
  const lastDay = new Date(year, monthIndex + 1, 0).getDate()
  return new Date(year, monthIndex, Math.min(day, lastDay))
}

export function formatChineseDate(date: Date): string {
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
}

export function computeYearMonthDayBreakdown(start: Date, end: Date): YearMonthDayBreakdown {
  const s = new Date(start.getFullYear(), start.getMonth(), start.getDate())
  const e = new Date(end.getFullYear(), end.getMonth(), end.getDate())
  if (e <= s) {
    return { years: 0, months: 0, days: 0, text: '第 1 天' }
  }

  let years = e.getFullYear() - s.getFullYear()
  let months = e.getMonth() - s.getMonth()
  let days = e.getDate() - s.getDate()

  if (days < 0) {
    months -= 1
    const prevMonthLastDay = new Date(e.getFullYear(), e.getMonth(), 0).getDate()
    days += prevMonthLastDay
  }
  if (months < 0) {
    years -= 1
    months += 12
  }

  const parts: string[] = []
  if (years > 0) parts.push(`${years} 年`)
  if (months > 0) parts.push(`${months} 个月`)
  if (days > 0 || parts.length === 0) parts.push(`${days} 天`)

  return { years, months, days, text: parts.join(' ') }
}

export function computeMilestoneInfo(anniversary: Date, daysTogether: number): MilestoneInfo {
  const isTodayMilestone = FIXED_MILESTONES.includes(daysTogether) || (daysTogether > 3650 && daysTogether % 500 === 0)

  let prev = 0
  let next = FIXED_MILESTONES[FIXED_MILESTONES.length - 1] ?? 3650

  if (daysTogether < (FIXED_MILESTONES[FIXED_MILESTONES.length - 1] ?? 3650)) {
    for (const m of FIXED_MILESTONES) {
      if (m > daysTogether) {
        next = m
        break
      }
      prev = m
    }
  } else {
    const step = 500
    prev = Math.floor(daysTogether / step) * step
    next = prev + step
  }

  const date = new Date(anniversary.getTime())
  date.setDate(date.getDate() + (next - 1))
  const daysRemaining = Math.max(0, next - daysTogether)
  const span = Math.max(1, next - prev)
  const progress = Math.min(1, Math.max(0, (daysTogether - prev) / span))

  return {
    prev,
    next,
    daysRemaining,
    dateText: formatChineseDate(date),
    progress,
    progressPct: Math.round(progress * 100),
    isTodayMilestone,
  }
}

export function computeNextAnniversary(anniversary: Date, now: Date): NextAnniversaryInfo {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const todayDay = calendarDay(today)
  let next = annualDate(today.getFullYear(), anniversary.getMonth(), anniversary.getDate())
  if (next < today) {
    next = annualDate(today.getFullYear() + 1, anniversary.getMonth(), anniversary.getDate())
  }
  const daysRemaining = calendarDay(next) - todayDay
  const yearsCount = Math.max(1, next.getFullYear() - anniversary.getFullYear())
  return {
    dateText: formatChineseDate(next),
    daysRemaining,
    yearsCount,
  }
}

function formatCountdownLabel(days: number): {
  label: string
  status: DateDisplayItem['status']
} {
  if (days === 0) return { label: '就是今天！', status: 'today' }
  if (days === 1) return { label: '就是明天', status: 'tomorrow' }
  if (days > 1) return { label: `还有 ${days} 天`, status: 'upcoming' }
  return { label: `已过去 ${-days} 天`, status: 'past' }
}

export function buildDateDisplays(
  anniversary: Date,
  manualDates: RawCoupleDate[],
  now: Date,
): DateDisplayItem[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const todayDay = calendarDay(today)

  const nextAnniv = computeNextAnniversary(anniversary, today)
  const annivCountdown = formatCountdownLabel(nextAnniv.daysRemaining)
  const anniversaryEntry: DateDisplayItem = {
    title: '恋爱纪念日',
    date: `${anniversary.getMonth() + 1}月${anniversary.getDate()}日`,
    label: annivCountdown.label,
    status: annivCountdown.status,
    daysRemaining: nextAnniv.daysRemaining,
    progress: Math.min(1, Math.max(0, (365 - nextAnniv.daysRemaining) / 365)),
    isHighlight: nextAnniv.daysRemaining <= 7,
    badge: `第 ${nextAnniv.yearsCount} 周年`,
    sortKey: nextAnniv.daysRemaining,
  }

  const manualEntries: DateDisplayItem[] = manualDates.map((item) => {
    const [y, m, d] = item.date.split('-').map(Number)
    if (item.repeat) {
      let next = annualDate(today.getFullYear(), (m ?? 1) - 1, d ?? 1)
      if (next < today) next = annualDate(today.getFullYear() + 1, (m ?? 1) - 1, d ?? 1)
      const days = calendarDay(next) - todayDay
      const { label, status } = formatCountdownLabel(days)
      return {
        title: item.title,
        date: `${m ?? 1}月${d ?? 1}日`,
        label,
        status,
        daysRemaining: days,
        progress: Math.min(1, Math.max(0, (365 - days) / 365)),
        isHighlight: days <= 7,
        badge: '每年',
        sortKey: days,
      }
    }

    const target = new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1)
    const days = calendarDay(target) - todayDay
    const { label, status } = formatCountdownLabel(days)
    return {
      title: item.title,
      date: item.date,
      label,
      status,
      daysRemaining: days,
      progress: days === 0 ? 1 : days > 0 ? Math.min(1, Math.max(0.05, 1 - Math.min(days, 365) / 365)) : 0,
      isHighlight: days >= 0 && days <= 7,
      sortKey: days >= 0 ? days : 99_999 + -days,
    }
  })

  manualEntries.sort((a, b) => a.sortKey - b.sortKey)
  return [anniversaryEntry, ...manualEntries]
}
