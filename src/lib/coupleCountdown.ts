interface NextAnniversaryInfo {
  daysRemaining: number
  yearsCount: number
}

export interface DateDisplayItem {
  title: string
  date: string
  label: string
  status: 'today' | 'tomorrow' | 'upcoming' | 'past'
  daysRemaining: number
  isHighlight: boolean
  badge?: string
  sortKey: number
}

export interface RawCoupleDate {
  title: string
  date: string
  repeat?: boolean | number
}

export function calendarDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000
}

/** 每年重复的月日在平年落地：2月29日钳到当年该月最后一天，而不是滚成 3 月 1 日 */
function annualDate(year: number, monthIndex: number, day: number): Date {
  const lastDay = new Date(year, monthIndex + 1, 0).getDate()
  return new Date(year, monthIndex, Math.min(day, lastDay))
}

export function formatChineseDate(date: Date): string {
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
}

function computeNextAnniversary(anniversary: Date, now: Date): NextAnniversaryInfo {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const todayDay = calendarDay(today)
  let next = annualDate(today.getFullYear(), anniversary.getMonth(), anniversary.getDate())
  if (next < today) {
    next = annualDate(today.getFullYear() + 1, anniversary.getMonth(), anniversary.getDate())
  }
  const daysRemaining = calendarDay(next) - todayDay
  const yearsCount = Math.max(1, next.getFullYear() - anniversary.getFullYear())
  return {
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
      isHighlight: days >= 0 && days <= 7,
      sortKey: days >= 0 ? days : 99_999 + -days,
    }
  })

  manualEntries.sort((a, b) => a.sortKey - b.sortKey)
  return [anniversaryEntry, ...manualEntries]
}
