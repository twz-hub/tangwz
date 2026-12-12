export type YearbookCompareSource = 'diary' | 'daily' | 'album' | 'moment'

export interface YearbookCompareInputItem {
  date: string
  source: 'diary' | 'daily' | 'album' | 'moment'
  photoCount: number
  author: string
  title?: string
  excerpt?: string
}

export interface YearbookBusiestMonth {
  month: number
  label: string
  count: number
}

export interface YearbookYearStats {
  year: number
  entries: number
  photos: number
  activeMonths: number
  bySource: Record<YearbookCompareSource, number>
  byAuthor: {
    tangwz: number
    lixq: number
    other: number
  }
  monthlyCounts: number[]
  busiestMonth: YearbookBusiestMonth | null
  topMemory: YearbookCompareInputItem | null
}

export interface YearbookMetricDelta {
  diff: number
  trend: 'up' | 'down' | 'same'
  badge: string
  label: string
}

export interface YearbookMonthlySeriesItem {
  month: number
  label: string
  countA: number
  countB: number
}

export interface YearbookCompareReport {
  yearA: number
  yearB: number
  statsA: YearbookYearStats
  statsB: YearbookYearStats
  entries: { a: number; b: number; delta: number; badge: string }
  photos: { a: number; b: number; delta: number; badge: string }
  activeMonths: { a: number; b: number; delta: number; badge: string }
  bySource: Record<YearbookCompareSource, { a: number; b: number; delta: number; label: string }>
  byAuthor: {
    tangwz: { a: number; b: number; delta: number }
    lixq: { a: number; b: number; delta: number }
  }
  monthlySeries: Array<{ month: number; label: string; countA: number; countB: number }>
  maxMonthlyCount: number
  busiestMonthA: YearbookBusiestMonth | null
  busiestMonthB: YearbookBusiestMonth | null
  deltas: {
    entries: YearbookMetricDelta
    photos: YearbookMetricDelta
    activeMonths: YearbookMetricDelta
  }
}

export const YEARBOOK_COMPARE_SOURCE_LABELS: Record<YearbookCompareSource, string> = {
  diary: '我们的日记',
  daily: '日常碎片',
  album: '照片夹',
  moment: '我们的动态',
}

const SOURCES: readonly YearbookCompareSource[] = ['diary', 'daily', 'album', 'moment']

export function formatCompareDeltaBadge(diff: number): string {
  if (!Number.isFinite(diff) || diff === 0) return '±0'
  return diff > 0 ? `+${diff}` : `${diff}`
}

function buildMetricDelta(a: number, b: number, unit: string): YearbookMetricDelta {
  const diff = a - b
  const trend: 'up' | 'down' | 'same' = diff > 0 ? 'up' : diff < 0 ? 'down' : 'same'
  const badge = formatCompareDeltaBadge(diff)
  const label =
    diff > 0
      ? `较对比年增加 ${diff} ${unit}`
      : diff < 0
        ? `较对比年减少 ${Math.abs(diff)} ${unit}`
        : '与对比年持平'
  return { diff, trend, badge, label }
}

function parseEntryMonth(date: string, targetYear: number): number | null {
  const prefix = `${targetYear}-`
  if (!date.startsWith(prefix)) return null
  const monthPart = date.slice(prefix.length, prefix.length + 2)
  if (!/^\d{2}$/.test(monthPart)) return null
  const month = Number(monthPart)
  if (!Number.isInteger(month) || month < 1 || month > 12) return null
  return month
}

function normalizeAuthorBucket(author: string): 'tangwz' | 'lixq' | 'other' {
  const lower = author.trim().toLowerCase()
  if (lower === 'tangwz') return 'tangwz'
  if (lower === 'lixq') return 'lixq'
  return 'other'
}

export function summarizeSingleYear(
  items: readonly YearbookCompareInputItem[],
  year: number,
): YearbookYearStats {
  const bySource: Record<YearbookCompareSource, number> = {
    diary: 0,
    daily: 0,
    album: 0,
    moment: 0,
  }
  const byAuthor = {
    tangwz: 0,
    lixq: 0,
    other: 0,
  }
  const monthlyCounts = Array.from({ length: 12 }, () => 0)
  let entries = 0
  let photos = 0
  let topMemory: YearbookCompareInputItem | null = null

  for (const item of items) {
    const month = parseEntryMonth(item.date, year)
    if (month === null) continue
    entries += 1
    const safePhotos = Number.isFinite(item.photoCount) && item.photoCount > 0 ? Math.floor(item.photoCount) : 0
    photos += safePhotos
    if (item.source in bySource) {
      bySource[item.source] += 1
    }
    const authorBucket = normalizeAuthorBucket(item.author)
    byAuthor[authorBucket] += 1
    monthlyCounts[month - 1]! += 1

    if (
      !topMemory ||
      safePhotos > topMemory.photoCount ||
      (safePhotos === topMemory.photoCount && item.date.localeCompare(topMemory.date) > 0)
    ) {
      topMemory = item
    }
  }

  let activeMonths = 0
  let busiestMonth: YearbookBusiestMonth | null = null
  for (let i = 0; i < 12; i++) {
    const count = monthlyCounts[i]!
    if (count > 0) {
      activeMonths += 1
      if (!busiestMonth || count > busiestMonth.count) {
        busiestMonth = {
          month: i + 1,
          label: `${i + 1}月`,
          count,
        }
      }
    }
  }

  return {
    year,
    entries,
    photos,
    activeMonths,
    bySource,
    byAuthor,
    monthlyCounts,
    busiestMonth,
    topMemory,
  }
}

export function buildYearbookCompareReport(
  items: readonly YearbookCompareInputItem[],
  yearA: number,
  yearB: number,
): YearbookCompareReport {
  const statsA = summarizeSingleYear(items, yearA)
  const statsB = summarizeSingleYear(items, yearB)

  const entriesDelta = buildMetricDelta(statsA.entries, statsB.entries, '条')
  const photosDelta = buildMetricDelta(statsA.photos, statsB.photos, '张')
  const activeMonthsDelta = buildMetricDelta(statsA.activeMonths, statsB.activeMonths, '个月')

  const monthlySeries: YearbookMonthlySeriesItem[] = Array.from({ length: 12 }, (_, idx) => {
    const month = idx + 1
    const countA = statsA.monthlyCounts[idx]!
    const countB = statsB.monthlyCounts[idx]!
    return {
      month,
      label: `${month}月`,
      countA,
      countB,
    }
  })

  const maxMonthlyCount = Math.max(
    1,
    ...monthlySeries.map((item) => Math.max(item.countA, item.countB)),
  )

  const bySource = {} as Record<YearbookCompareSource, { a: number; b: number; delta: number; label: string }>
  for (const src of SOURCES) {
    const a = statsA.bySource[src]
    const b = statsB.bySource[src]
    bySource[src] = {
      a,
      b,
      delta: a - b,
      label: YEARBOOK_COMPARE_SOURCE_LABELS[src],
    }
  }

  return {
    yearA,
    yearB,
    statsA,
    statsB,
    entries: {
      a: statsA.entries,
      b: statsB.entries,
      delta: entriesDelta.diff,
      badge: entriesDelta.badge,
    },
    photos: {
      a: statsA.photos,
      b: statsB.photos,
      delta: photosDelta.diff,
      badge: photosDelta.badge,
    },
    activeMonths: {
      a: statsA.activeMonths,
      b: statsB.activeMonths,
      delta: activeMonthsDelta.diff,
      badge: activeMonthsDelta.badge,
    },
    bySource,
    byAuthor: {
      tangwz: {
        a: statsA.byAuthor.tangwz,
        b: statsB.byAuthor.tangwz,
        delta: statsA.byAuthor.tangwz - statsB.byAuthor.tangwz,
      },
      lixq: {
        a: statsA.byAuthor.lixq,
        b: statsB.byAuthor.lixq,
        delta: statsA.byAuthor.lixq - statsB.byAuthor.lixq,
      },
    },
    monthlySeries,
    maxMonthlyCount,
    busiestMonthA: statsA.busiestMonth,
    busiestMonthB: statsB.busiestMonth,
    deltas: {
      entries: entriesDelta,
      photos: photosDelta,
      activeMonths: activeMonthsDelta,
    },
  }
}
