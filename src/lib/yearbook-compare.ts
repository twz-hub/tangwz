export type YearbookCompareSource = 'diary' | 'daily' | 'album' | 'moment'

export interface YearbookCompareInputItem {
  date: string
  source: 'diary' | 'daily' | 'album' | 'moment'
  photoCount: number
  author: string
  title?: string
  excerpt?: string
}

export type YearbookComparableItem = YearbookCompareInputItem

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

export type YearbookDeltaMetric = YearbookMetricDelta

export interface YearbookMonthlySeriesItem {
  month: number
  label: string
  countA: number
  countB: number
}

export type MonthCompareBar = YearbookMonthlySeriesItem

export type SeasonKey = 'spring' | 'summer' | 'autumn' | 'winter'

export interface SeasonCompareItem {
  season: SeasonKey
  label: string
  countA: number
  countB: number
  photosA: number
  photosB: number
  delta: number
  dominantSourceA: string | null
}

export interface AuthorSynergyComparison {
  balanceScoreA: number
  balanceScoreB: number
  coActiveMonthsA: number
  coActiveMonthsB: number
  longestStreakA: number
  longestStreakB: number
  photoDensityA: number
  photoDensityB: number
}

export interface TopicEvolutionResult {
  sharedTopics: { token: string; countA: number; countB: number }[]
  emergingInA: { token: string; count: number }[]
  fadingFromB: { token: string; count: number }[]
}

export interface SameCalendarDayEcho {
  monthDay: string
  label: string
  itemA: YearbookCompareInputItem
  itemB: YearbookCompareInputItem
  totalPhotos: number
}

export interface QuarterlyMomentumItem {
  quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4'
  label: string
  entriesA: number
  entriesB: number
  photosA: number
  photosB: number
  momentumScoreA: number
  momentumScoreB: number
  deltaScore: number
}

export interface YearbookGrowthRadarAxis {
  key: 'volume' | 'imagery' | 'consistency' | 'synergy' | 'diversity'
  label: string
  scoreA: number
  scoreB: number
  delta: number
}

export interface YearbookPaceComparison {
  avgEntriesPerActiveMonthA: number
  avgEntriesPerActiveMonthB: number
  avgPhotosPerEntryA: number
  avgPhotosPerEntryB: number
  peakMonthShareA: number
  peakMonthShareB: number
  paceVerdict: string
}

export interface YearbookMilestoneDiff {
  longestStreakDelta: number
  coActiveMonthsDelta: number
  newTopicsCount: number
  fadedTopicsCount: number
  echoesCount: number
  topGrowthAxis: { label: string; delta: number } | null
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
  seasonal: SeasonCompareItem[]
  synergy: AuthorSynergyComparison
  topics: TopicEvolutionResult
  insightHighlights: string[]
  sameDayEchoes: SameCalendarDayEcho[]
  quarterlyMomentum: QuarterlyMomentumItem[]
  growthRadar: YearbookGrowthRadarAxis[]
  pace: YearbookPaceComparison
  milestoneDiff: YearbookMilestoneDiff
}

export const YEARBOOK_COMPARE_SOURCE_LABELS: Record<YearbookCompareSource, string> = {
  diary: '我们的日记',
  daily: '日常碎片',
  album: '照片夹',
  moment: '我们的动态',
}

const SOURCES: readonly YearbookCompareSource[] = ['diary', 'daily', 'album', 'moment']

const SEASON_DEFS: readonly { key: SeasonKey; label: string; months: readonly number[] }[] = [
  { key: 'spring', label: '春季 (3–5月)', months: [3, 4, 5] },
  { key: 'summer', label: '夏季 (6–8月)', months: [6, 7, 8] },
  { key: 'autumn', label: '秋季 (9–11月)', months: [9, 10, 11] },
  { key: 'winter', label: '冬季 (12–2月)', months: [12, 1, 2] },
]

const TOPIC_STOPWORDS = new Set([
  '我们',
  '一起',
  '今天',
  '今年',
  '去年',
  '这一',
  '一个',
  '一次',
  '一天',
  '时候',
  '可以',
  '没有',
  '还是',
  '就是',
  '因为',
  '所以',
  '觉得',
  '非常',
  '很多',
  '一些',
  '这个',
  '那个',
  '这里',
  '那里',
  '已经',
  '开始',
  '自己',
  '出来',
  '回来',
  '留下',
  '照片',
  '记录',
  '日记',
  '动态',
  '日常',
  '的',
  '了',
  '在',
  '和',
  '与',
  '是',
  'the',
  'and',
  'for',
  'with',
  'this',
  'that',
  'from',
])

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

function parseAnyMonth(date: string): number | null {
  const match = /^\d{4}-(\d{2})/.exec(date)
  if (!match) return null
  const month = Number(match[1])
  if (!Number.isInteger(month) || month < 1 || month > 12) return null
  return month
}

function normalizeAuthorBucket(author: string): 'tangwz' | 'lixq' | 'other' {
  const lower = author.trim().toLowerCase()
  if (lower === 'tangwz') return 'tangwz'
  if (lower === 'lixq') return 'lixq'
  return 'other'
}

function monthToSeason(month: number): SeasonKey {
  if (month >= 3 && month <= 5) return 'spring'
  if (month >= 6 && month <= 8) return 'summer'
  if (month >= 9 && month <= 11) return 'autumn'
  return 'winter'
}

export function buildSeasonalComparison(
  itemsA: readonly YearbookComparableItem[],
  itemsB: readonly YearbookComparableItem[],
): SeasonCompareItem[] {
  const bucketA: Record<
    SeasonKey,
    { count: number; photos: number; bySource: Record<YearbookCompareSource, number> }
  > = {
    spring: { count: 0, photos: 0, bySource: { diary: 0, daily: 0, album: 0, moment: 0 } },
    summer: { count: 0, photos: 0, bySource: { diary: 0, daily: 0, album: 0, moment: 0 } },
    autumn: { count: 0, photos: 0, bySource: { diary: 0, daily: 0, album: 0, moment: 0 } },
    winter: { count: 0, photos: 0, bySource: { diary: 0, daily: 0, album: 0, moment: 0 } },
  }
  const bucketB: Record<SeasonKey, { count: number; photos: number }> = {
    spring: { count: 0, photos: 0 },
    summer: { count: 0, photos: 0 },
    autumn: { count: 0, photos: 0 },
    winter: { count: 0, photos: 0 },
  }

  for (const item of itemsA) {
    const month = parseAnyMonth(item.date)
    if (month === null) continue
    const sk = monthToSeason(month)
    const safePhotos =
      Number.isFinite(item.photoCount) && item.photoCount > 0 ? Math.floor(item.photoCount) : 0
    bucketA[sk].count += 1
    bucketA[sk].photos += safePhotos
    if (item.source in bucketA[sk].bySource) {
      bucketA[sk].bySource[item.source] += 1
    }
  }

  for (const item of itemsB) {
    const month = parseAnyMonth(item.date)
    if (month === null) continue
    const sk = monthToSeason(month)
    const safePhotos =
      Number.isFinite(item.photoCount) && item.photoCount > 0 ? Math.floor(item.photoCount) : 0
    bucketB[sk].count += 1
    bucketB[sk].photos += safePhotos
  }

  return SEASON_DEFS.map((def) => {
    const a = bucketA[def.key]
    const b = bucketB[def.key]
    let dominantSourceA: string | null = null
    let bestCount = 0
    for (const src of SOURCES) {
      if (a.bySource[src] > bestCount) {
        bestCount = a.bySource[src]
        dominantSourceA = YEARBOOK_COMPARE_SOURCE_LABELS[src]
      }
    }
    return {
      season: def.key,
      label: def.label,
      countA: a.count,
      countB: b.count,
      photosA: a.photos,
      photosB: b.photos,
      delta: a.count - b.count,
      dominantSourceA,
    }
  })
}

function calcSingleYearSynergy(items: readonly YearbookComparableItem[]) {
  let tangwzCount = 0
  let lixqCount = 0
  let totalEntries = 0
  let totalPhotos = 0
  const monthAuthors = Array.from({ length: 12 }, () => ({ tangwz: 0, lixq: 0, any: 0 }))

  for (const item of items) {
    const month = parseAnyMonth(item.date)
    if (month === null) continue
    totalEntries += 1
    const safePhotos =
      Number.isFinite(item.photoCount) && item.photoCount > 0 ? Math.floor(item.photoCount) : 0
    totalPhotos += safePhotos

    const bucket = normalizeAuthorBucket(item.author)
    const mSlot = monthAuthors[month - 1]!
    mSlot.any += 1
    if (bucket === 'tangwz') {
      tangwzCount += 1
      mSlot.tangwz += 1
    } else if (bucket === 'lixq') {
      lixqCount += 1
      mSlot.lixq += 1
    }
  }

  const coupleTotal = tangwzCount + lixqCount
  const balanceScore =
    coupleTotal > 0
      ? Math.round((1 - Math.abs(tangwzCount - lixqCount) / coupleTotal) * 100)
      : 0

  let coActiveMonths = 0
  let longestStreak = 0
  let currentStreak = 0
  for (let i = 0; i < 12; i++) {
    const slot = monthAuthors[i]!
    if (slot.tangwz > 0 && slot.lixq > 0) {
      coActiveMonths += 1
    }
    if (slot.any > 0) {
      currentStreak += 1
      if (currentStreak > longestStreak) longestStreak = currentStreak
    } else {
      currentStreak = 0
    }
  }

  const photoDensity =
    totalEntries > 0 ? Math.round((totalPhotos / totalEntries) * 10) / 10 : 0

  return {
    balanceScore,
    coActiveMonths,
    longestStreak,
    photoDensity,
  }
}

export function computeAuthorSynergy(
  itemsA: readonly YearbookComparableItem[],
  itemsB: readonly YearbookComparableItem[],
): AuthorSynergyComparison {
  const synA = calcSingleYearSynergy(itemsA)
  const synB = calcSingleYearSynergy(itemsB)
  return {
    balanceScoreA: synA.balanceScore,
    balanceScoreB: synB.balanceScore,
    coActiveMonthsA: synA.coActiveMonths,
    coActiveMonthsB: synB.coActiveMonths,
    longestStreakA: synA.longestStreak,
    longestStreakB: synB.longestStreak,
    photoDensityA: synA.photoDensity,
    photoDensityB: synB.photoDensity,
  }
}

function extractTokensFromItems(items: readonly YearbookComparableItem[]): Map<string, number> {
  const counts = new Map<string, number>()

  for (const item of items) {
    const text = `${item.title ?? ''} ${item.excerpt ?? ''}`.trim()
    if (!text) continue

    const seenInItem = new Set<string>()

    // 1. Extract explicit #tags
    for (const match of text.matchAll(/#([\u4e00-\u9fa5A-Za-z0-9_-]{2,12})/g)) {
      const tag = `#${match[1]!.toLowerCase()}`
      seenInItem.add(tag)
    }

    // 2. Extract Chinese phrases (2..6 chars) and English words (3..12 chars)
    const cleaned = text.replace(/#[\u4e00-\u9fa5A-Za-z0-9_-]+/g, ' ')
    for (const match of cleaned.matchAll(/[\u4e00-\u9fa5]{2,6}|[A-Za-z]{3,12}/g)) {
      const raw = match[0]!.toLowerCase()
      if (TOPIC_STOPWORDS.has(raw)) continue
      seenInItem.add(raw)
    }

    for (const tok of seenInItem) {
      counts.set(tok, (counts.get(tok) ?? 0) + 1)
    }
  }

  return counts
}

export function compareYearlyTopics(
  itemsA: readonly YearbookComparableItem[],
  itemsB: readonly YearbookComparableItem[],
  limit = 6,
): TopicEvolutionResult {
  const safeLimit = Math.max(1, Math.floor(limit || 6))
  const mapA = extractTokensFromItems(itemsA)
  const mapB = extractTokensFromItems(itemsB)

  const sharedTopics: { token: string; countA: number; countB: number }[] = []
  const emergingInA: { token: string; count: number }[] = []
  const fadingFromB: { token: string; count: number }[] = []

  for (const [token, countA] of mapA.entries()) {
    const countB = mapB.get(token) ?? 0
    if (countB > 0) {
      sharedTopics.push({ token, countA, countB })
    } else {
      emergingInA.push({ token, count: countA })
    }
  }

  for (const [token, countB] of mapB.entries()) {
    if (!mapA.has(token)) {
      fadingFromB.push({ token, count: countB })
    }
  }

  sharedTopics.sort(
    (x, y) => y.countA + y.countB - (x.countA + x.countB) || x.token.localeCompare(y.token, 'zh-CN'),
  )
  emergingInA.sort((x, y) => y.count - x.count || x.token.localeCompare(y.token, 'zh-CN'))
  fadingFromB.sort((x, y) => y.count - x.count || x.token.localeCompare(y.token, 'zh-CN'))

  return {
    sharedTopics: sharedTopics.slice(0, safeLimit),
    emergingInA: emergingInA.slice(0, safeLimit),
    fadingFromB: fadingFromB.slice(0, safeLimit),
  }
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

function buildInsightHighlights(
  yearA: number,
  yearB: number,
  statsA: YearbookYearStats,
  statsB: YearbookYearStats,
  seasonal: SeasonCompareItem[],
  synergy: AuthorSynergyComparison,
  topics: TopicEvolutionResult,
): string[] {
  const insights: string[] = []

  const entryDiff = statsA.entries - statsB.entries
  if (entryDiff > 0) {
    insights.push(`${yearA} 年共留下 ${statsA.entries} 条回忆，比 ${yearB} 年多记录了 ${entryDiff} 条。`)
  } else if (entryDiff < 0) {
    insights.push(`${yearA} 年收录 ${statsA.entries} 条回忆，较 ${yearB} 年精简了 ${Math.abs(entryDiff)} 条。`)
  } else {
    insights.push(`${yearA} 年与 ${yearB} 年记录数持平（各 ${statsA.entries} 条），节奏稳定如一。`)
  }

  const topSeasonA = [...seasonal].sort((a, b) => b.countA - a.countA)[0]
  if (topSeasonA && topSeasonA.countA > 0) {
    insights.push(
      `${yearA} 年最活跃的季节是${topSeasonA.label}（${topSeasonA.countA} 条记录、${topSeasonA.photosA} 张照片）。`,
    )
  }

  insights.push(
    `双人共创均衡度为 ${synergy.balanceScoreA} 分（${yearB} 年 ${synergy.balanceScoreB} 分），共同活跃 ${synergy.coActiveMonthsA} 个月，最长连续记录 ${synergy.longestStreakA} 个月。`,
  )

  if (topics.sharedTopics.length > 0) {
    const names = topics.sharedTopics.slice(0, 3).map((t) => `「${t.token}」`).join('、')
    insights.push(`跨年延续的共同高频主题：${names}。`)
  } else if (topics.emergingInA.length > 0) {
    const names = topics.emergingInA.slice(0, 3).map((t) => `「${t.token}」`).join('、')
    insights.push(`${yearA} 年解锁的新兴记忆关键词：${names}。`)
  }

  return insights
}

export function buildYearbookCompareReport(
  items: readonly YearbookCompareInputItem[],
  yearA: number,
  yearB: number,
): YearbookCompareReport {
  const statsA = summarizeSingleYear(items, yearA)
  const statsB = summarizeSingleYear(items, yearB)

  const itemsA = items.filter((it) => parseEntryMonth(it.date, yearA) !== null)
  const itemsB = items.filter((it) => parseEntryMonth(it.date, yearB) !== null)

  const seasonal = buildSeasonalComparison(itemsA, itemsB)
  const synergy = computeAuthorSynergy(itemsA, itemsB)
  const topics = compareYearlyTopics(itemsA, itemsB)
  const sameDayEchoes = findSameCalendarDayEchoes(itemsA, itemsB)
  const quarterlyMomentum = computeQuarterlyMomentum(itemsA, itemsB)
  const growthRadar = computeYearbookGrowthRadar(statsA, statsB, synergy)
  const pace = computeYearbookPaceComparison(statsA, statsB)
  const milestoneDiff = computeYearbookMilestoneDiff(synergy, topics, sameDayEchoes, growthRadar)
  const insightHighlights = buildInsightHighlights(
    yearA,
    yearB,
    statsA,
    statsB,
    seasonal,
    synergy,
    topics,
  )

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
    seasonal,
    synergy,
    topics,
    insightHighlights,
    sameDayEchoes,
    quarterlyMomentum,
    growthRadar,
    pace,
    milestoneDiff,
  }
}

export function formatYearbookCompareMarkdown(
  report: YearbookCompareReport,
  authorLabels: { tangwz: string; lixq: string } = { tangwz: 'Tangwz', lixq: 'Lixq' },
): string {
  const { yearA, yearB, entries, photos, activeMonths, seasonal, synergy, topics, insightHighlights } =
    report

  const lines: string[] = [
    `# ${yearA} vs ${yearB} 年度深度对比报告`,
    '',
    '## 核心指标总览',
    `- **记录总数**：${yearA}年 **${entries.a}** 条 vs ${yearB}年 **${entries.b}** 条（${entries.badge}）`,
    `- **珍藏照片**：${yearA}年 **${photos.a}** 张 vs ${yearB}年 **${photos.b}** 张（${photos.badge}）`,
    `- **活跃月份**：${yearA}年 **${activeMonths.a}** 个月 vs ${yearB}年 **${activeMonths.b}** 个月（${activeMonths.badge}）`,
    `- **最忙碌月份**：${yearA}年 ${report.busiestMonthA ? `${report.busiestMonthA.label}(${report.busiestMonthA.count}条)` : '暂无'} / ${yearB}年 ${report.busiestMonthB ? `${report.busiestMonthB.label}(${report.busiestMonthB.count}条)` : '暂无'}`,
    '',
    '## 四季节律对照',
    '| 季节 | ' + `${yearA}年 (记录/照片)` + ' | ' + `${yearB}年 (记录/照片)` + ' | 增减 | 主导来源 |',
    '| :--- | :---: | :---: | :---: | :--- |',
  ]

  for (const s of seasonal) {
    lines.push(
      `| ${s.label} | ${s.countA} 条 / ${s.photosA} 张 | ${s.countB} 条 / ${s.photosB} 张 | ${formatCompareDeltaBadge(s.delta)} | ${s.dominantSourceA ?? '—'} |`,
    )
  }

  lines.push(
    '',
    '## 共创默契指标',
    `- **${authorLabels.tangwz} 记录数**：${report.byAuthor.tangwz.a} vs ${report.byAuthor.tangwz.b}`,
    `- **${authorLabels.lixq} 记录数**：${report.byAuthor.lixq.a} vs ${report.byAuthor.lixq.b}`,
    `- **双人均衡度**：${synergy.balanceScoreA} 分 vs ${synergy.balanceScoreB} 分`,
    `- **共同活跃月份**：${synergy.coActiveMonthsA} 个月 vs ${synergy.coActiveMonthsB} 个月`,
    `- **最长连续记录**：${synergy.longestStreakA} 个月 vs ${synergy.longestStreakB} 个月`,
    `- **篇均配图密度**：${synergy.photoDensityA} 张/篇 vs ${synergy.photoDensityB} 张/篇`,
  )

  if (
    topics.sharedTopics.length ||
    topics.emergingInA.length ||
    topics.fadingFromB.length
  ) {
    lines.push('', '## 主题与记忆演变')
    if (topics.sharedTopics.length) {
      lines.push(
        `- **共同高频记忆**：${topics.sharedTopics.map((t) => `${t.token}(${t.countA}/${t.countB})`).join('、')}`,
      )
    }
    if (topics.emergingInA.length) {
      lines.push(
        `- **${yearA} 新兴主题**：${topics.emergingInA.map((t) => `${t.token}(${t.count})`).join('、')}`,
      )
    }
    if (topics.fadingFromB.length) {
      lines.push(
        `- **${yearB} 专属印记**：${topics.fadingFromB.map((t) => `${t.token}(${t.count})`).join('、')}`,
      )
    }
  }

  if (insightHighlights.length) {
    lines.push('', '## 年度洞察摘要')
    for (const item of insightHighlights) {
      lines.push(`- ${item}`)
    }
  }

  return lines.join('\n')
}

export function findSameCalendarDayEchoes(
  itemsA: readonly YearbookCompareInputItem[],
  itemsB: readonly YearbookCompareInputItem[],
  limit = 6,
): SameCalendarDayEcho[] {
  const extractMd = (date: string): string | null => {
    const m = /^\d{4}-(\d{2}-\d{2})/.exec(date.trim())
    return m ? m[1]! : null
  }
  const mapB = new Map<string, YearbookCompareInputItem>()
  for (const b of itemsB) {
    const md = extractMd(b.date)
    if (!md) continue
    const prev = mapB.get(md)
    if (!prev || (b.photoCount ?? 0) > (prev.photoCount ?? 0)) {
      mapB.set(md, b)
    }
  }

  const echoes: SameCalendarDayEcho[] = []
  const seenMd = new Set<string>()
  for (const a of itemsA) {
    const md = extractMd(a.date)
    if (!md || seenMd.has(md)) continue
    const matchedB = mapB.get(md)
    if (!matchedB) continue
    seenMd.add(md)
    const [mm, dd] = md.split('-')
    echoes.push({
      monthDay: md,
      label: `${Number(mm)}月${Number(dd)}日`,
      itemA: a,
      itemB: matchedB,
      totalPhotos: Math.max(0, a.photoCount || 0) + Math.max(0, matchedB.photoCount || 0),
    })
  }

  return echoes
    .sort((x, y) => y.totalPhotos - x.totalPhotos || x.monthDay.localeCompare(y.monthDay))
    .slice(0, Math.max(1, limit))
}

export function computeQuarterlyMomentum(
  itemsA: readonly YearbookCompareInputItem[],
  itemsB: readonly YearbookCompareInputItem[],
): QuarterlyMomentumItem[] {
  const quarters: readonly { key: 'Q1' | 'Q2' | 'Q3' | 'Q4'; label: string; months: readonly number[] }[] = [
    { key: 'Q1', label: 'Q1 (1–3月)', months: [1, 2, 3] },
    { key: 'Q2', label: 'Q2 (4–6月)', months: [4, 5, 6] },
    { key: 'Q3', label: 'Q3 (7–9月)', months: [7, 8, 9] },
    { key: 'Q4', label: 'Q4 (10–12月)', months: [10, 11, 12] },
  ]

  return quarters.map((q) => {
    let entriesA = 0
    let photosA = 0
    let entriesB = 0
    let photosB = 0

    for (const it of itemsA) {
      const m = parseAnyMonth(it.date)
      if (m !== null && q.months.includes(m)) {
        entriesA += 1
        photosA += Math.max(0, Math.floor(it.photoCount || 0))
      }
    }
    for (const it of itemsB) {
      const m = parseAnyMonth(it.date)
      if (m !== null && q.months.includes(m)) {
        entriesB += 1
        photosB += Math.max(0, Math.floor(it.photoCount || 0))
      }
    }

    const momentumScoreA = entriesA * 10 + photosA * 3
    const momentumScoreB = entriesB * 10 + photosB * 3
    return {
      quarter: q.key,
      label: q.label,
      entriesA,
      entriesB,
      photosA,
      photosB,
      momentumScoreA,
      momentumScoreB,
      deltaScore: momentumScoreA - momentumScoreB,
    }
  })
}

export function computeYearbookGrowthRadar(
  statsA: YearbookYearStats,
  statsB: YearbookYearStats,
  synergy: AuthorSynergyComparison,
): YearbookGrowthRadarAxis[] {
  const clamp100 = (n: number) => Math.max(0, Math.min(100, Math.round(n)))
  const maxEntries = Math.max(12, statsA.entries, statsB.entries)
  const maxPhotos = Math.max(24, statsA.photos, statsB.photos)

  const countActiveSources = (bySource: Record<YearbookCompareSource, number>): number =>
    SOURCES.filter((s) => (bySource[s] ?? 0) > 0).length

  const volA = clamp100((statsA.entries / maxEntries) * 100)
  const volB = clamp100((statsB.entries / maxEntries) * 100)

  const imgA = clamp100((statsA.photos / maxPhotos) * 100)
  const imgB = clamp100((statsB.photos / maxPhotos) * 100)

  const conA = clamp100((statsA.activeMonths / 12) * 100)
  const conB = clamp100((statsB.activeMonths / 12) * 100)

  const synA = clamp100(synergy.balanceScoreA)
  const synB = clamp100(synergy.balanceScoreB)

  const divA = clamp100((countActiveSources(statsA.bySource) / 4) * 100)
  const divB = clamp100((countActiveSources(statsB.bySource) / 4) * 100)

  return [
    { key: 'volume', label: '记录丰度', scoreA: volA, scoreB: volB, delta: volA - volB },
    { key: 'imagery', label: '影像珍藏', scoreA: imgA, scoreB: imgB, delta: imgA - imgB },
    { key: 'consistency', label: '月度连贯', scoreA: conA, scoreB: conB, delta: conA - conB },
    { key: 'synergy', label: '双人共创', scoreA: synA, scoreB: synB, delta: synA - synB },
    { key: 'diversity', label: '载体多元', scoreA: divA, scoreB: divB, delta: divA - divB },
  ]
}

export function computeYearbookPaceComparison(
  statsA: YearbookYearStats,
  statsB: YearbookYearStats,
): YearbookPaceComparison {
  const round1 = (n: number) => Math.round(n * 10) / 10
  const avgEntriesPerActiveMonthA =
    statsA.activeMonths > 0 ? round1(statsA.entries / statsA.activeMonths) : 0
  const avgEntriesPerActiveMonthB =
    statsB.activeMonths > 0 ? round1(statsB.entries / statsB.activeMonths) : 0
  const avgPhotosPerEntryA = statsA.entries > 0 ? round1(statsA.photos / statsA.entries) : 0
  const avgPhotosPerEntryB = statsB.entries > 0 ? round1(statsB.photos / statsB.entries) : 0
  const peakMonthShareA =
    statsA.entries > 0 && statsA.busiestMonth
      ? Math.round((statsA.busiestMonth.count / statsA.entries) * 100)
      : 0
  const peakMonthShareB =
    statsB.entries > 0 && statsB.busiestMonth
      ? Math.round((statsB.busiestMonth.count / statsB.entries) * 100)
      : 0

  let paceVerdict = '均衡沉淀'
  if (avgEntriesPerActiveMonthA > avgEntriesPerActiveMonthB && statsA.activeMonths >= statsB.activeMonths) {
    paceVerdict = '稳步提速'
  } else if (peakMonthShareA >= 45 && statsA.entries > 0) {
    paceVerdict = '集中爆发'
  } else if (avgEntriesPerActiveMonthA < avgEntriesPerActiveMonthB) {
    paceVerdict = '节奏放缓'
  }

  return {
    avgEntriesPerActiveMonthA,
    avgEntriesPerActiveMonthB,
    avgPhotosPerEntryA,
    avgPhotosPerEntryB,
    peakMonthShareA,
    peakMonthShareB,
    paceVerdict,
  }
}

export function computeYearbookMilestoneDiff(
  synergy: AuthorSynergyComparison,
  topics: TopicEvolutionResult,
  sameDayEchoes: readonly SameCalendarDayEcho[],
  growthRadar: readonly YearbookGrowthRadarAxis[],
): YearbookMilestoneDiff {
  const bestAxis = [...growthRadar]
    .filter((axis) => axis.delta > 0)
    .sort((a, b) => b.delta - a.delta)[0]

  return {
    longestStreakDelta: synergy.longestStreakA - synergy.longestStreakB,
    coActiveMonthsDelta: synergy.coActiveMonthsA - synergy.coActiveMonthsB,
    newTopicsCount: topics.emergingInA.length,
    fadedTopicsCount: topics.fadingFromB.length,
    echoesCount: sameDayEchoes.length,
    topGrowthAxis: bestAxis ? { label: bestAxis.label, delta: bestAxis.delta } : null,
  }
}

export function exportYearbookCompareJson(report: YearbookCompareReport): string {
  return JSON.stringify(
    {
      version: 5,
      yearA: report.yearA,
      yearB: report.yearB,
      entries: report.entries,
      photos: report.photos,
      activeMonths: report.activeMonths,
      synergy: report.synergy,
      quarterlyMomentum: report.quarterlyMomentum,
      growthRadar: report.growthRadar,
      pace: report.pace,
      milestoneDiff: report.milestoneDiff,
      sameDayEchoesCount: report.sameDayEchoes.length,
    },
    null,
    2,
  )
}

export interface CategoryShiftItem {
  source: YearbookCompareSource
  label: string
  countA: number
  countB: number
  countDelta: number
  shareA: number
  shareB: number
  shareDelta: number
}

export interface YearbookCompareV6Summary {
  categoryShifts: CategoryShiftItem[]
  dominantShift: CategoryShiftItem | null
  highlightDeltaScore: number
  highlightVerdict: '全面跃升' | '稳中有进' | '轻量沉淀' | '平缓过渡'
  streakSummary: string
}

export function computeCategoryShift(
  statsA: YearbookYearStats,
  statsB: YearbookYearStats,
): CategoryShiftItem[] {
  const totalA = Math.max(0, statsA.entries)
  const totalB = Math.max(0, statsB.entries)
  const round1 = (n: number) => Math.round(n * 10) / 10

  const items: CategoryShiftItem[] = SOURCES.map((source) => {
    const countA = Math.max(0, statsA.bySource[source] ?? 0)
    const countB = Math.max(0, statsB.bySource[source] ?? 0)
    const shareA = totalA > 0 ? round1((countA / totalA) * 100) : 0
    const shareB = totalB > 0 ? round1((countB / totalB) * 100) : 0
    return {
      source,
      label: YEARBOOK_COMPARE_SOURCE_LABELS[source],
      countA,
      countB,
      countDelta: countA - countB,
      shareA,
      shareB,
      shareDelta: round1(shareA - shareB),
    }
  })

  return items.sort(
    (a, b) =>
      Math.abs(b.shareDelta) - Math.abs(a.shareDelta) ||
      Math.abs(b.countDelta) - Math.abs(a.countDelta) ||
      SOURCES.indexOf(a.source) - SOURCES.indexOf(b.source),
  )
}

export function buildYearbookCompareV6(report: YearbookCompareReport): YearbookCompareV6Summary {
  const categoryShifts = computeCategoryShift(report.statsA, report.statsB)
  const topShift = categoryShifts[0] ?? null
  const dominantShift =
    topShift && (topShift.shareDelta !== 0 || topShift.countDelta !== 0) ? topShift : null

  const highlightDeltaScore =
    report.entries.delta * 3 +
    report.photos.delta +
    report.activeMonths.delta * 5 +
    report.milestoneDiff.longestStreakDelta * 4 +
    report.milestoneDiff.echoesCount * 2

  let highlightVerdict: YearbookCompareV6Summary['highlightVerdict'] = '平缓过渡'
  if (highlightDeltaScore >= 20 && report.entries.delta > 0) {
    highlightVerdict = '全面跃升'
  } else if (highlightDeltaScore > 0) {
    highlightVerdict = '稳中有进'
  } else if (highlightDeltaScore < 0) {
    highlightVerdict = '轻量沉淀'
  }

  const streakDelta = report.milestoneDiff.longestStreakDelta
  const coActiveDelta = report.milestoneDiff.coActiveMonthsDelta
  const streakPart =
    streakDelta > 0
      ? `最长连月 +${streakDelta} 月`
      : streakDelta < 0
        ? `最长连月 ${streakDelta} 月`
        : '最长连月持平'
  const coActivePart =
    coActiveDelta > 0
      ? `双人共创月 +${coActiveDelta}`
      : coActiveDelta < 0
        ? `双人共创月 ${coActiveDelta}`
        : '双人共创月持平'

  return {
    categoryShifts,
    dominantShift,
    highlightDeltaScore,
    highlightVerdict,
    streakSummary: `${streakPart} · ${coActivePart}`,
  }
}

export interface QuarterlyShiftSummary {
  bestQuarterA: QuarterlyMomentumItem | null
  bestQuarterB: QuarterlyMomentumItem | null
  biggestGainQuarter: QuarterlyMomentumItem | null
  biggestDropQuarter: QuarterlyMomentumItem | null
}

export interface AuthorBalanceShift {
  tangwzShareA: number
  tangwzShareB: number
  tangwzShareDelta: number
  lixqShareA: number
  lixqShareB: number
  lixqShareDelta: number
  balanceDelta: number
  balanceTrend: 'more-balanced' | 'less-balanced' | 'steady'
}

export interface YearbookCompareV7Summary {
  quarterlyShift: QuarterlyShiftSummary
  authorShift: AuthorBalanceShift
  echoDensityRate: number
  v7Headline: string
}

export function computeQuarterlyShift(
  quarterlyMomentum: readonly QuarterlyMomentumItem[],
): QuarterlyShiftSummary {
  let bestQuarterA: QuarterlyMomentumItem | null = null
  let bestQuarterB: QuarterlyMomentumItem | null = null
  let biggestGainQuarter: QuarterlyMomentumItem | null = null
  let biggestDropQuarter: QuarterlyMomentumItem | null = null

  for (const q of quarterlyMomentum) {
    if (q.momentumScoreA > 0 && (!bestQuarterA || q.momentumScoreA > bestQuarterA.momentumScoreA)) {
      bestQuarterA = q
    }
    if (q.momentumScoreB > 0 && (!bestQuarterB || q.momentumScoreB > bestQuarterB.momentumScoreB)) {
      bestQuarterB = q
    }
    if (q.deltaScore > 0 && (!biggestGainQuarter || q.deltaScore > biggestGainQuarter.deltaScore)) {
      biggestGainQuarter = q
    }
    if (q.deltaScore < 0 && (!biggestDropQuarter || q.deltaScore < biggestDropQuarter.deltaScore)) {
      biggestDropQuarter = q
    }
  }

  return {
    bestQuarterA,
    bestQuarterB,
    biggestGainQuarter,
    biggestDropQuarter,
  }
}

export function computeAuthorBalanceShift(report: YearbookCompareReport): AuthorBalanceShift {
  const round1 = (n: number) => Math.round(n * 10) / 10
  const totalA = Math.max(0, report.byAuthor.tangwz.a) + Math.max(0, report.byAuthor.lixq.a)
  const totalB = Math.max(0, report.byAuthor.tangwz.b) + Math.max(0, report.byAuthor.lixq.b)

  const tangwzShareA = totalA > 0 ? round1((report.byAuthor.tangwz.a / totalA) * 100) : 0
  const tangwzShareB = totalB > 0 ? round1((report.byAuthor.tangwz.b / totalB) * 100) : 0
  const lixqShareA = totalA > 0 ? round1((report.byAuthor.lixq.a / totalA) * 100) : 0
  const lixqShareB = totalB > 0 ? round1((report.byAuthor.lixq.b / totalB) * 100) : 0

  const balanceDelta = report.synergy.balanceScoreA - report.synergy.balanceScoreB
  const balanceTrend: AuthorBalanceShift['balanceTrend'] =
    balanceDelta > 0 ? 'more-balanced' : balanceDelta < 0 ? 'less-balanced' : 'steady'

  return {
    tangwzShareA,
    tangwzShareB,
    tangwzShareDelta: round1(tangwzShareA - tangwzShareB),
    lixqShareA,
    lixqShareB,
    lixqShareDelta: round1(lixqShareA - lixqShareB),
    balanceDelta,
    balanceTrend,
  }
}

export function buildYearbookCompareV7(report: YearbookCompareReport): YearbookCompareV7Summary {
  const quarterlyShift = computeQuarterlyShift(report.quarterlyMomentum)
  const authorShift = computeAuthorBalanceShift(report)
  const echoDensityRate =
    report.statsA.entries > 0
      ? Math.round((report.sameDayEchoes.length / report.statsA.entries) * 1000) / 10
      : 0

  const qPart = quarterlyShift.bestQuarterA
    ? `高光季度 ${quarterlyShift.bestQuarterA.quarter}`
    : '暂无季度峰值'
  const balancePart =
    authorShift.balanceTrend === 'more-balanced'
      ? `共创均衡度 +${authorShift.balanceDelta}%`
      : authorShift.balanceTrend === 'less-balanced'
        ? `共创均衡度 ${authorShift.balanceDelta}%`
        : '共创均衡度持平'
  const echoPart = `同日回响率 ${echoDensityRate}%`

  return {
    quarterlyShift,
    authorShift,
    echoDensityRate,
    v7Headline: `${qPart} · ${balancePart} · ${echoPart}`,
  }
}

export interface SeasonalShiftSummary {
  peakSeasonA: SeasonCompareItem | null
  peakSeasonB: SeasonCompareItem | null
  biggestGainSeason: SeasonCompareItem | null
  biggestDropSeason: SeasonCompareItem | null
  seasonalConcentrationA: number
}

export interface TopicTurnoverSummary {
  sharedCount: number
  emergingCount: number
  fadingCount: number
  turnoverRate: number
  continuityTrend: 'high-continuity' | 'balanced-shift' | 'fresh-chapter' | 'empty'
}

export interface YearbookCompareV8Summary {
  seasonalShift: SeasonalShiftSummary
  topicTurnover: TopicTurnoverSummary
  v8Headline: string
}

export function computeSeasonalShift(seasons: readonly SeasonCompareItem[]): SeasonalShiftSummary {
  let peakSeasonA: SeasonCompareItem | null = null
  let peakSeasonB: SeasonCompareItem | null = null
  let biggestGainSeason: SeasonCompareItem | null = null
  let biggestDropSeason: SeasonCompareItem | null = null
  let totalA = 0

  for (const s of seasons) {
    totalA += Math.max(0, s.countA)
    if (s.countA > 0 && (!peakSeasonA || s.countA > peakSeasonA.countA)) {
      peakSeasonA = s
    }
    if (s.countB > 0 && (!peakSeasonB || s.countB > peakSeasonB.countB)) {
      peakSeasonB = s
    }
    if (s.delta > 0 && (!biggestGainSeason || s.delta > biggestGainSeason.delta)) {
      biggestGainSeason = s
    }
    if (s.delta < 0 && (!biggestDropSeason || s.delta < biggestDropSeason.delta)) {
      biggestDropSeason = s
    }
  }

  const seasonalConcentrationA =
    totalA > 0 && peakSeasonA ? Math.round((peakSeasonA.countA / totalA) * 1000) / 10 : 0

  return {
    peakSeasonA,
    peakSeasonB,
    biggestGainSeason,
    biggestDropSeason,
    seasonalConcentrationA,
  }
}

export function computeTopicTurnover(topics: TopicEvolutionResult): TopicTurnoverSummary {
  const sharedCount = topics.sharedTopics.length
  const emergingCount = topics.emergingInA.length
  const fadingCount = topics.fadingFromB.length
  const total = sharedCount + emergingCount + fadingCount
  const turnoverRate = total > 0 ? Math.round(((emergingCount + fadingCount) / total) * 1000) / 10 : 0

  let continuityTrend: TopicTurnoverSummary['continuityTrend'] = 'empty'
  if (total > 0) {
    if (turnoverRate <= 40) continuityTrend = 'high-continuity'
    else if (turnoverRate < 75) continuityTrend = 'balanced-shift'
    else continuityTrend = 'fresh-chapter'
  }

  return {
    sharedCount,
    emergingCount,
    fadingCount,
    turnoverRate,
    continuityTrend,
  }
}

export function buildYearbookCompareV8(report: YearbookCompareReport): YearbookCompareV8Summary {
  const seasonalShift = computeSeasonalShift(report.seasonal)
  const topicTurnover = computeTopicTurnover(report.topics)

  const seasonPart = seasonalShift.peakSeasonA
    ? `旺季 ${seasonalShift.peakSeasonA.label}`
    : '暂无旺季数据'
  const turnoverPart = `主题更替率 ${topicTurnover.turnoverRate}%`
  const trendPart =
    topicTurnover.continuityTrend === 'high-continuity'
      ? '延续性强'
      : topicTurnover.continuityTrend === 'balanced-shift'
        ? '稳步演进'
        : topicTurnover.continuityTrend === 'fresh-chapter'
          ? '全新篇章'
          : '暂无主题'

  return {
    seasonalShift,
    topicTurnover,
    v8Headline: `${seasonPart} · ${turnoverPart} · ${trendPart}`,
  }
}

export interface SourceMixEntry {
  source: YearbookCompareSource
  label: string
  count: number
  share: number
}

export interface SourceMixDeltaEntry {
  source: YearbookCompareSource
  label: string
  delta: number
}

export interface SourceMixShiftSummary {
  dominantSourceA: SourceMixEntry | null
  dominantSourceB: SourceMixEntry | null
  biggestGainSource: SourceMixDeltaEntry | null
  biggestDropSource: SourceMixDeltaEntry | null
  diversityCountA: number
  diversityCountB: number
}

export interface ConsistencyComparisonSummary {
  longestStreakA: number
  longestStreakB: number
  longestStreakDelta: number
  activeMonthRateA: number
  activeMonthRateB: number
  consistencyTrend: 'more-consistent' | 'less-consistent' | 'steady' | 'empty'
}

export interface YearbookCompareV9Summary {
  sourceMixShift: SourceMixShiftSummary
  consistency: ConsistencyComparisonSummary
  v9Headline: string
}

export function computeSourceMixShift(report: YearbookCompareReport): SourceMixShiftSummary {
  const round1 = (n: number) => Math.round(n * 10) / 10
  let totalA = 0
  let totalB = 0
  for (const s of SOURCES) {
    totalA += Math.max(0, report.bySource[s].a)
    totalB += Math.max(0, report.bySource[s].b)
  }

  let dominantSourceA: SourceMixEntry | null = null
  let dominantSourceB: SourceMixEntry | null = null
  let biggestGainSource: SourceMixDeltaEntry | null = null
  let biggestDropSource: SourceMixDeltaEntry | null = null
  let diversityCountA = 0
  let diversityCountB = 0

  for (const s of SOURCES) {
    const item = report.bySource[s]
    if (item.a > 0) {
      diversityCountA += 1
      if (!dominantSourceA || item.a > dominantSourceA.count) {
        dominantSourceA = {
          source: s,
          label: item.label,
          count: item.a,
          share: totalA > 0 ? round1((item.a / totalA) * 100) : 0,
        }
      }
    }
    if (item.b > 0) {
      diversityCountB += 1
      if (!dominantSourceB || item.b > dominantSourceB.count) {
        dominantSourceB = {
          source: s,
          label: item.label,
          count: item.b,
          share: totalB > 0 ? round1((item.b / totalB) * 100) : 0,
        }
      }
    }
    if (item.delta > 0 && (!biggestGainSource || item.delta > biggestGainSource.delta)) {
      biggestGainSource = { source: s, label: item.label, delta: item.delta }
    }
    if (item.delta < 0 && (!biggestDropSource || item.delta < biggestDropSource.delta)) {
      biggestDropSource = { source: s, label: item.label, delta: item.delta }
    }
  }

  return {
    dominantSourceA,
    dominantSourceB,
    biggestGainSource,
    biggestDropSource,
    diversityCountA,
    diversityCountB,
  }
}

export function computeConsistencyComparison(
  report: YearbookCompareReport,
): ConsistencyComparisonSummary {
  const round1 = (n: number) => Math.round(n * 10) / 10
  const longestStreakA = report.synergy.longestStreakA
  const longestStreakB = report.synergy.longestStreakB
  const longestStreakDelta = longestStreakA - longestStreakB
  const activeMonthRateA = round1((report.statsA.activeMonths / 12) * 100)
  const activeMonthRateB = round1((report.statsB.activeMonths / 12) * 100)

  let consistencyTrend: ConsistencyComparisonSummary['consistencyTrend'] = 'steady'
  if (report.statsA.entries === 0 && report.statsB.entries === 0) {
    consistencyTrend = 'empty'
  } else if (
    longestStreakDelta > 0 ||
    (longestStreakDelta === 0 && report.statsA.activeMonths > report.statsB.activeMonths)
  ) {
    consistencyTrend = 'more-consistent'
  } else if (
    longestStreakDelta < 0 ||
    (longestStreakDelta === 0 && report.statsA.activeMonths < report.statsB.activeMonths)
  ) {
    consistencyTrend = 'less-consistent'
  }

  return {
    longestStreakA,
    longestStreakB,
    longestStreakDelta,
    activeMonthRateA,
    activeMonthRateB,
    consistencyTrend,
  }
}

export function buildYearbookCompareV9(report: YearbookCompareReport): YearbookCompareV9Summary {
  const sourceMixShift = computeSourceMixShift(report)
  const consistency = computeConsistencyComparison(report)

  const sourcePart = sourceMixShift.dominantSourceA
    ? `主力 ${sourceMixShift.dominantSourceA.label} (${sourceMixShift.dominantSourceA.share}%)`
    : '暂无内容分布'
  const streakPart = `最长连更 ${consistency.longestStreakA} 月`
  const trendPart =
    consistency.consistencyTrend === 'more-consistent'
      ? '节奏更稳'
      : consistency.consistencyTrend === 'less-consistent'
        ? '节奏放缓'
        : consistency.consistencyTrend === 'steady'
          ? '节奏持平'
          : '暂无记录'

  return {
    sourceMixShift,
    consistency,
    v9Headline: `${sourcePart} · ${streakPart} · ${trendPart}`,
  }
}

export interface PeakMonthSummaryItem {
  month: number
  label: string
  count: number
  share: number
}

export interface PeakMonthComparisonSummary {
  peakMonthA: PeakMonthSummaryItem | null
  peakMonthB: PeakMonthSummaryItem | null
  peakCountDelta: number
  quietMonthsA: number
  quietMonthsB: number
}

export interface MilestoneEchoTopItem {
  monthDay: string
  label: string
  totalPhotos: number
}

export interface MilestoneMemoryItem {
  title: string
  date: string
  photoCount: number
}

export interface MilestoneEchoSummary {
  echoCount: number
  topEcho: MilestoneEchoTopItem | null
  topMemoryA: MilestoneMemoryItem | null
  topMemoryB: MilestoneMemoryItem | null
}

export interface YearbookCompareV10Summary {
  peakComparison: PeakMonthComparisonSummary
  milestoneEcho: MilestoneEchoSummary
  v10Headline: string
}

export function computePeakMonthComparison(
  report: YearbookCompareReport,
): PeakMonthComparisonSummary {
  const round1 = (n: number) => Math.round(n * 10) / 10
  const busiestA = report.statsA.busiestMonth
  const busiestB = report.statsB.busiestMonth

  const peakMonthA: PeakMonthSummaryItem | null =
    busiestA && busiestA.count > 0
      ? {
          month: busiestA.month,
          label: busiestA.label,
          count: busiestA.count,
          share:
            report.statsA.entries > 0 ? round1((busiestA.count / report.statsA.entries) * 100) : 0,
        }
      : null

  const peakMonthB: PeakMonthSummaryItem | null =
    busiestB && busiestB.count > 0
      ? {
          month: busiestB.month,
          label: busiestB.label,
          count: busiestB.count,
          share:
            report.statsB.entries > 0 ? round1((busiestB.count / report.statsB.entries) * 100) : 0,
        }
      : null

  const peakCountDelta = (peakMonthA?.count ?? 0) - (peakMonthB?.count ?? 0)
  const quietMonthsA = report.statsA.monthlyCounts.filter((c) => c === 0).length
  const quietMonthsB = report.statsB.monthlyCounts.filter((c) => c === 0).length

  return {
    peakMonthA,
    peakMonthB,
    peakCountDelta,
    quietMonthsA,
    quietMonthsB,
  }
}

export function computeMilestoneEchoSummary(report: YearbookCompareReport): MilestoneEchoSummary {
  const echoCount = report.sameDayEchoes.length
  const firstEcho = report.sameDayEchoes[0] ?? null
  const topEcho: MilestoneEchoTopItem | null = firstEcho
    ? {
        monthDay: firstEcho.monthDay,
        label: firstEcho.label,
        totalPhotos: firstEcho.totalPhotos,
      }
    : null

  const memA = report.statsA.topMemory
  const memB = report.statsB.topMemory

  const topMemoryA: MilestoneMemoryItem | null = memA
    ? {
        title: memA.title || memA.excerpt || memA.date,
        date: memA.date,
        photoCount: memA.photoCount,
      }
    : null

  const topMemoryB: MilestoneMemoryItem | null = memB
    ? {
        title: memB.title || memB.excerpt || memB.date,
        date: memB.date,
        photoCount: memB.photoCount,
      }
    : null

  return {
    echoCount,
    topEcho,
    topMemoryA,
    topMemoryB,
  }
}

export function buildYearbookCompareV10(report: YearbookCompareReport): YearbookCompareV10Summary {
  const peakComparison = computePeakMonthComparison(report)
  const milestoneEcho = computeMilestoneEchoSummary(report)

  const peakPart = peakComparison.peakMonthA
    ? `峰值 ${peakComparison.peakMonthA.label} (${peakComparison.peakMonthA.count} 篇)`
    : '暂无峰值月'
  const echoPart = `同日回响 ${milestoneEcho.echoCount} 处`
  const quietPart = `留白 ${peakComparison.quietMonthsA} 月`

  return {
    peakComparison,
    milestoneEcho,
    v10Headline: `${peakPart} · ${echoPart} · ${quietPart}`,
  }
}

export type CompareTrendDirection = 'up' | 'down' | 'flat'
export type CompareOverallMomentum = 'growing' | 'cooling' | 'balanced' | 'empty'

export interface CompareMetricTrendItem {
  key: 'entries' | 'photos' | 'avgPhotos' | 'activeMonths'
  label: string
  valueA: number
  valueB: number
  delta: number
  pctDelta: number | null
  trend: CompareTrendDirection
}

export interface CompareTrendHighlightsSummary {
  metrics: CompareMetricTrendItem[]
  strongestGain: CompareMetricTrendItem | null
  biggestDrop: CompareMetricTrendItem | null
  overallMomentum: CompareOverallMomentum
}

export interface CompareSnapshotSummary {
  yearPairLabel: string
  entriesDeltaText: string
  photosDeltaText: string
  snapshotLine: string
}

export interface YearbookCompareV11Summary {
  trendHighlights: CompareTrendHighlightsSummary
  snapshot: CompareSnapshotSummary
  v11Headline: string
}

function formatSignedMetricDelta(delta: number, unit: string): string {
  if (delta > 0) return `+${delta} ${unit}`
  if (delta < 0) return `${delta} ${unit}`
  return `持平`
}

export function computeMetricTrendHighlights(
  report: YearbookCompareReport,
): CompareTrendHighlightsSummary {
  const round1 = (n: number) => Math.round(n * 10) / 10
  const defs: Array<{
    key: CompareMetricTrendItem['key']
    label: string
    valueA: number
    valueB: number
  }> = [
    { key: 'entries', label: '篇数', valueA: report.statsA.entries, valueB: report.statsB.entries },
    { key: 'photos', label: '照片', valueA: report.statsA.photos, valueB: report.statsB.photos },
    {
      key: 'avgPhotos',
      label: '篇均照片',
      valueA:
        report.statsA.entries > 0 ? round1(report.statsA.photos / report.statsA.entries) : 0,
      valueB:
        report.statsB.entries > 0 ? round1(report.statsB.photos / report.statsB.entries) : 0,
    },
    {
      key: 'activeMonths',
      label: '活跃月数',
      valueA: report.statsA.activeMonths,
      valueB: report.statsB.activeMonths,
    },
  ]

  const metrics: CompareMetricTrendItem[] = defs.map((d) => {
    const delta = d.valueA - d.valueB
    const pctDelta = d.valueB > 0 ? round1((delta / d.valueB) * 100) : null
    const trend: CompareTrendDirection = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'
    return {
      key: d.key,
      label: d.label,
      valueA: d.valueA,
      valueB: d.valueB,
      delta,
      pctDelta,
      trend,
    }
  })

  const gains = metrics.filter((m) => m.delta > 0)
  const drops = metrics.filter((m) => m.delta < 0)

  const strongestGain =
    gains.length > 0
      ? gains.reduce((best, cur) => {
          const bestScore = best.pctDelta ?? best.delta * 100
          const curScore = cur.pctDelta ?? cur.delta * 100
          return curScore > bestScore ? cur : best
        })
      : null

  const biggestDrop =
    drops.length > 0
      ? drops.reduce((worst, cur) => {
          const worstScore = worst.pctDelta ?? worst.delta * 100
          const curScore = cur.pctDelta ?? cur.delta * 100
          return curScore < worstScore ? cur : worst
        })
      : null

  let overallMomentum: CompareOverallMomentum = 'balanced'
  if (
    report.statsA.entries === 0 &&
    report.statsB.entries === 0 &&
    report.statsA.photos === 0 &&
    report.statsB.photos === 0
  ) {
    overallMomentum = 'empty'
  } else if (gains.length > drops.length) {
    overallMomentum = 'growing'
  } else if (drops.length > gains.length) {
    overallMomentum = 'cooling'
  }

  return {
    metrics,
    strongestGain,
    biggestDrop,
    overallMomentum,
  }
}

export function computeCompareSnapshotSummary(
  report: YearbookCompareReport,
): CompareSnapshotSummary {
  const yearPairLabel = `${report.yearA} vs ${report.yearB}`
  const entriesDelta = report.statsA.entries - report.statsB.entries
  const photosDelta = report.statsA.photos - report.statsB.photos
  const entriesDeltaText = formatSignedMetricDelta(entriesDelta, '篇')
  const photosDeltaText = formatSignedMetricDelta(photosDelta, '张')
  const snapshotLine = `${yearPairLabel} · 篇数 ${entriesDeltaText} · 照片 ${photosDeltaText}`

  return {
    yearPairLabel,
    entriesDeltaText,
    photosDeltaText,
    snapshotLine,
  }
}

export function buildYearbookCompareV11(report: YearbookCompareReport): YearbookCompareV11Summary {
  const trendHighlights = computeMetricTrendHighlights(report)
  const snapshot = computeCompareSnapshotSummary(report)

  const momentumText =
    trendHighlights.overallMomentum === 'growing'
      ? '整体升温'
      : trendHighlights.overallMomentum === 'cooling'
        ? '整体放缓'
        : trendHighlights.overallMomentum === 'balanced'
          ? '整体持平'
          : '暂无对比趋势'

  const v11Headline =
    trendHighlights.overallMomentum === 'empty'
      ? '暂无对比趋势'
      : `篇数 ${snapshot.entriesDeltaText} · 照片 ${snapshot.photosDeltaText} · ${momentumText}`

  return {
    trendHighlights,
    snapshot,
    v11Headline,
  }
}

export interface CompareSourceBreakdownItem {
  source: YearbookCompareSource
  label: string
  countA: number
  countB: number
  delta: number
  shareA: number
  shareB: number
  shareDelta: number
  trend: CompareTrendDirection
}

export interface CompareCategoryShiftSummary {
  sources: CompareSourceBreakdownItem[]
  topGrowingSource: CompareSourceBreakdownItem | null
  topDecliningSource: CompareSourceBreakdownItem | null
  dominantSourceA: CompareSourceBreakdownItem | null
  dominantSourceB: CompareSourceBreakdownItem | null
}

export interface CompareMilestoneDeltaSummary {
  longestStreakDelta: number
  coActiveMonthsDelta: number
  echoesCount: number
  newTopicsCount: number
  fadedTopicsCount: number
  milestoneBadge: string
}

export interface YearbookCompareV12Summary {
  categoryShift: CompareCategoryShiftSummary
  milestoneSummary: CompareMilestoneDeltaSummary
  v12Headline: string
}

export function computeCategoryShiftSummary(
  report: YearbookCompareReport,
): CompareCategoryShiftSummary {
  const round1 = (n: number) => Math.round(n * 10) / 10
  const totalA = report.statsA.entries
  const totalB = report.statsB.entries

  const sources: CompareSourceBreakdownItem[] = SOURCES.map((source) => {
    const entry = report.bySource[source]
    const countA = entry.a
    const countB = entry.b
    const delta = countA - countB
    const shareA = totalA > 0 ? round1((countA / totalA) * 100) : 0
    const shareB = totalB > 0 ? round1((countB / totalB) * 100) : 0
    const shareDelta = round1(shareA - shareB)
    const trend: CompareTrendDirection = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'
    return {
      source,
      label: entry.label,
      countA,
      countB,
      delta,
      shareA,
      shareB,
      shareDelta,
      trend,
    }
  })

  const growing = sources.filter((s) => s.delta > 0)
  const declining = sources.filter((s) => s.delta < 0)

  const topGrowingSource =
    growing.length > 0
      ? growing.reduce((best, cur) => (cur.delta > best.delta ? cur : best))
      : null

  const topDecliningSource =
    declining.length > 0
      ? declining.reduce((worst, cur) => (cur.delta < worst.delta ? cur : worst))
      : null

  const activeA = sources.filter((s) => s.countA > 0)
  const activeB = sources.filter((s) => s.countB > 0)

  const dominantSourceA =
    activeA.length > 0
      ? activeA.reduce((best, cur) => (cur.countA > best.countA ? cur : best))
      : null

  const dominantSourceB =
    activeB.length > 0
      ? activeB.reduce((best, cur) => (cur.countB > best.countB ? cur : best))
      : null

  return {
    sources,
    topGrowingSource,
    topDecliningSource,
    dominantSourceA,
    dominantSourceB,
  }
}

export function computeMilestoneDeltaSummary(
  report: YearbookCompareReport,
): CompareMilestoneDeltaSummary {
  const {
    longestStreakDelta,
    coActiveMonthsDelta,
    echoesCount,
    newTopicsCount,
    fadedTopicsCount,
  } = report.milestoneDiff

  const parts: string[] = []
  if (longestStreakDelta !== 0) {
    parts.push(`连更 ${formatCompareDeltaBadge(longestStreakDelta)} 月`)
  }
  if (coActiveMonthsDelta !== 0) {
    parts.push(`共写 ${formatCompareDeltaBadge(coActiveMonthsDelta)} 月`)
  }
  if (echoesCount > 0) {
    parts.push(`同日回响 ${echoesCount} 处`)
  }

  const milestoneBadge = parts.length > 0 ? parts.join(' · ') : '暂无里程碑变化'

  return {
    longestStreakDelta,
    coActiveMonthsDelta,
    echoesCount,
    newTopicsCount,
    fadedTopicsCount,
    milestoneBadge,
  }
}

export function buildYearbookCompareV12(report: YearbookCompareReport): YearbookCompareV12Summary {
  const categoryShift = computeCategoryShiftSummary(report)
  const milestoneSummary = computeMilestoneDeltaSummary(report)

  const hasData = report.statsA.entries > 0 || report.statsB.entries > 0
  let v12Headline = '暂无分类与里程碑对比'

  if (hasData) {
    const parts: string[] = []
    if (categoryShift.dominantSourceA) {
      parts.push(`主力 ${categoryShift.dominantSourceA.label} (${categoryShift.dominantSourceA.shareA}%)`)
    }
    if (categoryShift.topGrowingSource) {
      parts.push(
        `增幅最大 ${categoryShift.topGrowingSource.label} (+${categoryShift.topGrowingSource.delta})`,
      )
    }
    if (milestoneSummary.milestoneBadge !== '暂无里程碑变化') {
      parts.push(milestoneSummary.milestoneBadge)
    }
    v12Headline = parts.length > 0 ? parts.join(' · ') : '各分类分布持平'
  }

  return {
    categoryShift,
    milestoneSummary,
    v12Headline,
  }
}

export interface CompareAuthorContributionItem {
  author: 'tangwz' | 'lixq'
  countA: number
  countB: number
  delta: number
  shareA: number
  shareB: number
  shareDelta: number
  trend: CompareTrendDirection
}

export interface CompareAuthorSynergySummary {
  authors: CompareAuthorContributionItem[]
  balanceScoreA: number
  balanceScoreB: number
  balanceDelta: number
  leadingAuthorA: 'tangwz' | 'lixq' | 'tie' | null
  leadingAuthorB: 'tangwz' | 'lixq' | 'tie' | null
  synergyVerdict: string
}

export interface CompareSeasonalRhythmSummary {
  peakSeasonA: SeasonCompareItem | null
  peakSeasonB: SeasonCompareItem | null
  topGrowingSeason: SeasonCompareItem | null
  topDecliningSeason: SeasonCompareItem | null
  rhythmBadge: string
}

export interface YearbookCompareV13Summary {
  authorSynergy: CompareAuthorSynergySummary
  seasonalRhythm: CompareSeasonalRhythmSummary
  v13Headline: string
}

export function computeAuthorSynergySummary(
  report: YearbookCompareReport,
): CompareAuthorSynergySummary {
  const round1 = (n: number) => Math.round(n * 10) / 10
  const authorKeys: ('tangwz' | 'lixq')[] = ['tangwz', 'lixq']
  const totalA = report.statsA.byAuthor.tangwz + report.statsA.byAuthor.lixq
  const totalB = report.statsB.byAuthor.tangwz + report.statsB.byAuthor.lixq

  const authors: CompareAuthorContributionItem[] = authorKeys.map((author) => {
    const countA = report.statsA.byAuthor[author]
    const countB = report.statsB.byAuthor[author]
    const delta = countA - countB
    const shareA = totalA > 0 ? round1((countA / totalA) * 100) : 0
    const shareB = totalB > 0 ? round1((countB / totalB) * 100) : 0
    const shareDelta = round1(shareA - shareB)
    const trend: CompareTrendDirection = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'
    return {
      author,
      countA,
      countB,
      delta,
      shareA,
      shareB,
      shareDelta,
      trend,
    }
  })

  const { balanceScoreA, balanceScoreB } = report.synergy
  const balanceDelta = round1(balanceScoreA - balanceScoreB)

  const resolveLeader = (t: number, l: number): 'tangwz' | 'lixq' | 'tie' | null => {
    if (t === 0 && l === 0) return null
    if (t === l) return 'tie'
    return t > l ? 'tangwz' : 'lixq'
  }

  const leadingAuthorA = resolveLeader(report.statsA.byAuthor.tangwz, report.statsA.byAuthor.lixq)
  const leadingAuthorB = resolveLeader(report.statsB.byAuthor.tangwz, report.statsB.byAuthor.lixq)

  let synergyVerdict = '暂无作者数据'
  if (leadingAuthorA === 'tie') {
    synergyVerdict = '双人均衡协同'
  } else if (leadingAuthorA === 'tangwz') {
    synergyVerdict = balanceScoreA >= 70 ? '双人协同 · Tangwz 略多' : 'Tangwz 主导'
  } else if (leadingAuthorA === 'lixq') {
    synergyVerdict = balanceScoreA >= 70 ? '双人协同 · Lixq 略多' : 'Lixq 主导'
  }

  return {
    authors,
    balanceScoreA,
    balanceScoreB,
    balanceDelta,
    leadingAuthorA,
    leadingAuthorB,
    synergyVerdict,
  }
}

export function computeSeasonalRhythmSummary(
  report: YearbookCompareReport,
): CompareSeasonalRhythmSummary {
  const seasons = report.seasonal
  const activeA = seasons.filter((s) => s.countA > 0)
  const activeB = seasons.filter((s) => s.countB > 0)

  const peakSeasonA =
    activeA.length > 0
      ? activeA.reduce((best, cur) => (cur.countA > best.countA ? cur : best))
      : null

  const peakSeasonB =
    activeB.length > 0
      ? activeB.reduce((best, cur) => (cur.countB > best.countB ? cur : best))
      : null

  const growing = seasons.filter((s) => s.delta > 0)
  const declining = seasons.filter((s) => s.delta < 0)

  const topGrowingSeason =
    growing.length > 0
      ? growing.reduce((best, cur) => (cur.delta > best.delta ? cur : best))
      : null

  const topDecliningSeason =
    declining.length > 0
      ? declining.reduce((worst, cur) => (cur.delta < worst.delta ? cur : worst))
      : null

  const parts: string[] = []
  if (peakSeasonA) {
    parts.push(`旺季 ${peakSeasonA.label} (${peakSeasonA.countA} 篇)`)
  }
  if (topGrowingSeason) {
    parts.push(`增幅最大 ${topGrowingSeason.label} (+${topGrowingSeason.delta})`)
  }

  const rhythmBadge = parts.length > 0 ? parts.join(' · ') : '暂无季节节奏变化'

  return {
    peakSeasonA,
    peakSeasonB,
    topGrowingSeason,
    topDecliningSeason,
    rhythmBadge,
  }
}

export function buildYearbookCompareV13(report: YearbookCompareReport): YearbookCompareV13Summary {
  const authorSynergy = computeAuthorSynergySummary(report)
  const seasonalRhythm = computeSeasonalRhythmSummary(report)

  const hasData = report.statsA.entries > 0 || report.statsB.entries > 0
  let v13Headline = '暂无作者协同与季节节奏对比'

  if (hasData) {
    const parts: string[] = []
    if (authorSynergy.synergyVerdict !== '暂无作者数据') {
      parts.push(`${authorSynergy.synergyVerdict} (均衡度 ${authorSynergy.balanceScoreA}%)`)
    }
    if (seasonalRhythm.rhythmBadge !== '暂无季节节奏变化') {
      parts.push(seasonalRhythm.rhythmBadge)
    }
    v13Headline = parts.length > 0 ? parts.join(' · ') : '作者与季节分布持平'
  }

  return {
    authorSynergy,
    seasonalRhythm,
    v13Headline,
  }
}

export interface CompareSourceMixItem {
  source: YearbookCompareSource
  label: string
  countA: number
  countB: number
  delta: number
  shareA: number
  shareB: number
  shareDelta: number
  trend: CompareTrendDirection
}

export interface CompareSourceMixSummary {
  sources: CompareSourceMixItem[]
  dominantSourceA: CompareSourceMixItem | null
  dominantSourceB: CompareSourceMixItem | null
  topGrowingSource: CompareSourceMixItem | null
  topDecliningSource: CompareSourceMixItem | null
  mixVerdict: string
}

export interface CompareMonthlyExtreme {
  month: number
  label: string
  countA: number
  countB: number
  delta: number
}

export interface CompareMonthlyVolatilitySummary {
  activeMonthsA: number
  activeMonthsB: number
  activeMonthsDelta: number
  peakMonthA: YearbookBusiestMonth | null
  peakMonthB: YearbookBusiestMonth | null
  mostImprovedMonth: CompareMonthlyExtreme | null
  mostDeclinedMonth: CompareMonthlyExtreme | null
  consistencyVerdict: string
}

export interface YearbookCompareV14Summary {
  sourceMix: CompareSourceMixSummary
  monthlyVolatility: CompareMonthlyVolatilitySummary
  v14Headline: string
}

export function computeSourceMixSummary(
  report: YearbookCompareReport,
): CompareSourceMixSummary {
  const round1 = (n: number) => Math.round(n * 10) / 10
  const sourceKeys: YearbookCompareSource[] = ['diary', 'daily', 'album', 'moment']
  const totalA = report.statsA.entries
  const totalB = report.statsB.entries

  const sources: CompareSourceMixItem[] = sourceKeys.map((source) => {
    const entry = report.bySource[source]
    const countA = entry.a
    const countB = entry.b
    const delta = entry.delta
    const shareA = totalA > 0 ? round1((countA / totalA) * 100) : 0
    const shareB = totalB > 0 ? round1((countB / totalB) * 100) : 0
    const shareDelta = round1(shareA - shareB)
    const trend: CompareTrendDirection = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'
    return {
      source,
      label: entry.label,
      countA,
      countB,
      delta,
      shareA,
      shareB,
      shareDelta,
      trend,
    }
  })

  const activeA = sources.filter((s) => s.countA > 0)
  const activeB = sources.filter((s) => s.countB > 0)

  const dominantSourceA =
    activeA.length > 0
      ? activeA.reduce((best, cur) => (cur.countA > best.countA ? cur : best))
      : null

  const dominantSourceB =
    activeB.length > 0
      ? activeB.reduce((best, cur) => (cur.countB > best.countB ? cur : best))
      : null

  const growing = sources.filter((s) => s.delta > 0)
  const declining = sources.filter((s) => s.delta < 0)

  const topGrowingSource =
    growing.length > 0
      ? growing.reduce((best, cur) => (cur.delta > best.delta ? cur : best))
      : null

  const topDecliningSource =
    declining.length > 0
      ? declining.reduce((worst, cur) => (cur.delta < worst.delta ? cur : worst))
      : null

  let mixVerdict = '暂无来源数据'
  if (totalA > 0 || totalB > 0) {
    if (topGrowingSource && topGrowingSource.shareDelta > 0) {
      mixVerdict = `重心倾向${topGrowingSource.label} (+${topGrowingSource.shareDelta}%)`
    } else if (dominantSourceA) {
      mixVerdict = `${dominantSourceA.label}为主 (${dominantSourceA.shareA}%)`
    } else {
      mixVerdict = '来源结构持平'
    }
  }

  return {
    sources,
    dominantSourceA,
    dominantSourceB,
    topGrowingSource,
    topDecliningSource,
    mixVerdict,
  }
}

export function computeMonthlyVolatilitySummary(
  report: YearbookCompareReport,
): CompareMonthlyVolatilitySummary {
  const activeMonthsA = report.statsA.activeMonths
  const activeMonthsB = report.statsB.activeMonths
  const activeMonthsDelta = activeMonthsA - activeMonthsB
  const peakMonthA = report.busiestMonthA
  const peakMonthB = report.busiestMonthB

  const extremes: CompareMonthlyExtreme[] = report.monthlySeries.map((m) => ({
    month: m.month,
    label: m.label,
    countA: m.countA,
    countB: m.countB,
    delta: m.countA - m.countB,
  }))

  const improved = extremes.filter((m) => m.delta > 0)
  const declined = extremes.filter((m) => m.delta < 0)

  const mostImprovedMonth =
    improved.length > 0
      ? improved.reduce((best, cur) => (cur.delta > best.delta ? cur : best))
      : null

  const mostDeclinedMonth =
    declined.length > 0
      ? declined.reduce((worst, cur) => (cur.delta < worst.delta ? cur : worst))
      : null

  let consistencyVerdict = '暂无月度数据'
  if (report.statsA.entries > 0 || report.statsB.entries > 0) {
    if (activeMonthsA >= 8) {
      consistencyVerdict = `全年高频活跃 (${activeMonthsA} 个月)`
    } else if (activeMonthsA >= 4) {
      consistencyVerdict = `阶段性活跃 (${activeMonthsA} 个月)`
    } else if (activeMonthsA > 0) {
      consistencyVerdict = `波峰集中 (${activeMonthsA} 个月)`
    } else {
      consistencyVerdict = '基准年暂无月度记录'
    }
  }

  return {
    activeMonthsA,
    activeMonthsB,
    activeMonthsDelta,
    peakMonthA,
    peakMonthB,
    mostImprovedMonth,
    mostDeclinedMonth,
    consistencyVerdict,
  }
}

export function buildYearbookCompareV14(report: YearbookCompareReport): YearbookCompareV14Summary {
  const sourceMix = computeSourceMixSummary(report)
  const monthlyVolatility = computeMonthlyVolatilitySummary(report)

  const hasData = report.statsA.entries > 0 || report.statsB.entries > 0
  let v14Headline = '暂无来源结构与月度波动对比'

  if (hasData) {
    const parts: string[] = []
    if (sourceMix.mixVerdict !== '暂无来源数据') {
      parts.push(sourceMix.mixVerdict)
    }
    if (monthlyVolatility.consistencyVerdict !== '暂无月度数据') {
      parts.push(monthlyVolatility.consistencyVerdict)
    }
    if (monthlyVolatility.mostImprovedMonth) {
      parts.push(
        `单月增幅最大 ${monthlyVolatility.mostImprovedMonth.label} (+${monthlyVolatility.mostImprovedMonth.delta})`,
      )
    }
    v14Headline = parts.length > 0 ? parts.join(' · ') : '来源结构与月度分布持平'
  }

  return {
    sourceMix,
    monthlyVolatility,
    v14Headline,
  }
}

export interface CompareTopicOverlapSummary {
  sharedCount: number
  emergingCount: number
  fadingCount: number
  totalUniqueTopics: number
  overlapRate: number
  topSharedTopic: { token: string; countA: number; countB: number; combinedCount: number } | null
  topEmergingTopic: { token: string; count: number } | null
  topFadingTopic: { token: string; count: number } | null
  topicVerdict: string
}

export interface CompareQuarterlyMomentumShift {
  strongestQuarterA: { quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4'; label: string; momentumScore: number } | null
  strongestQuarterB: { quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4'; label: string; momentumScore: number } | null
  mostImprovedQuarter: { quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4'; label: string; deltaScore: number } | null
  mostDeclinedQuarter: { quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4'; label: string; deltaScore: number } | null
  momentumVerdict: string
}

export interface YearbookCompareV15Summary {
  topicOverlap: CompareTopicOverlapSummary
  quarterlyShift: CompareQuarterlyMomentumShift
  v15Headline: string
}

export function computeTopicOverlapSummary(
  report: YearbookCompareReport,
): CompareTopicOverlapSummary {
  const { sharedTopics, emergingInA, fadingFromB } = report.topics
  const sharedCount = sharedTopics.length
  const emergingCount = emergingInA.length
  const fadingCount = fadingFromB.length
  const totalUniqueTopics = sharedCount + emergingCount + fadingCount
  const overlapRate =
    totalUniqueTopics > 0 ? Math.round((sharedCount / totalUniqueTopics) * 100) : 0

  const topSharedTopic =
    sharedTopics.length > 0
      ? sharedTopics
          .map((t) => ({
            token: t.token,
            countA: t.countA,
            countB: t.countB,
            combinedCount: t.countA + t.countB,
          }))
          .reduce((best, cur) => (cur.combinedCount > best.combinedCount ? cur : best))
      : null

  const topEmergingTopic =
    emergingInA.length > 0
      ? emergingInA.reduce((best, cur) => (cur.count > best.count ? cur : best))
      : null

  const topFadingTopic =
    fadingFromB.length > 0
      ? fadingFromB.reduce((best, cur) => (cur.count > best.count ? cur : best))
      : null

  let topicVerdict = '暂无主题重叠数据'
  if (totalUniqueTopics > 0) {
    if (overlapRate >= 50) {
      topicVerdict = `主题高度延续 (${overlapRate}%)`
    } else if (overlapRate >= 20) {
      topicVerdict = `主题稳步演进 (${overlapRate}%)`
    } else {
      topicVerdict = `主题大幅焕新 (${overlapRate}%)`
    }
  }

  return {
    sharedCount,
    emergingCount,
    fadingCount,
    totalUniqueTopics,
    overlapRate,
    topSharedTopic,
    topEmergingTopic,
    topFadingTopic,
    topicVerdict,
  }
}

export function computeQuarterlyMomentumShift(
  report: YearbookCompareReport,
): CompareQuarterlyMomentumShift {
  const activeA = report.quarterlyMomentum.filter((q) => q.momentumScoreA > 0)
  const activeB = report.quarterlyMomentum.filter((q) => q.momentumScoreB > 0)

  const strongestAItem =
    activeA.length > 0
      ? activeA.reduce((best, cur) => (cur.momentumScoreA > best.momentumScoreA ? cur : best))
      : null
  const strongestBItem =
    activeB.length > 0
      ? activeB.reduce((best, cur) => (cur.momentumScoreB > best.momentumScoreB ? cur : best))
      : null

  const strongestQuarterA = strongestAItem
    ? {
        quarter: strongestAItem.quarter,
        label: strongestAItem.label,
        momentumScore: strongestAItem.momentumScoreA,
      }
    : null

  const strongestQuarterB = strongestBItem
    ? {
        quarter: strongestBItem.quarter,
        label: strongestBItem.label,
        momentumScore: strongestBItem.momentumScoreB,
      }
    : null

  const improved = report.quarterlyMomentum.filter((q) => q.deltaScore > 0)
  const declined = report.quarterlyMomentum.filter((q) => q.deltaScore < 0)

  const mostImprovedItem =
    improved.length > 0
      ? improved.reduce((best, cur) => (cur.deltaScore > best.deltaScore ? cur : best))
      : null
  const mostDeclinedItem =
    declined.length > 0
      ? declined.reduce((worst, cur) => (cur.deltaScore < worst.deltaScore ? cur : worst))
      : null

  const mostImprovedQuarter = mostImprovedItem
    ? {
        quarter: mostImprovedItem.quarter,
        label: mostImprovedItem.label,
        deltaScore: mostImprovedItem.deltaScore,
      }
    : null

  const mostDeclinedQuarter = mostDeclinedItem
    ? {
        quarter: mostDeclinedItem.quarter,
        label: mostDeclinedItem.label,
        deltaScore: mostDeclinedItem.deltaScore,
      }
    : null

  let momentumVerdict = '暂无季度动能数据'
  if (report.statsA.entries > 0 || report.statsB.entries > 0) {
    if (mostImprovedQuarter) {
      momentumVerdict = `季度动能跃升 ${mostImprovedQuarter.quarter} (+${mostImprovedQuarter.deltaScore})`
    } else if (strongestQuarterA) {
      momentumVerdict = `${strongestQuarterA.quarter} 动能领先 (${strongestQuarterA.momentumScore})`
    } else {
      momentumVerdict = '季度动能持平'
    }
  }

  return {
    strongestQuarterA,
    strongestQuarterB,
    mostImprovedQuarter,
    mostDeclinedQuarter,
    momentumVerdict,
  }
}

export function buildYearbookCompareV15(report: YearbookCompareReport): YearbookCompareV15Summary {
  const topicOverlap = computeTopicOverlapSummary(report)
  const quarterlyShift = computeQuarterlyMomentumShift(report)

  const hasData = report.statsA.entries > 0 || report.statsB.entries > 0
  let v15Headline = '暂无主题重叠与季度动能对比'

  if (hasData) {
    const parts: string[] = []
    if (topicOverlap.topicVerdict !== '暂无主题重叠数据') {
      parts.push(topicOverlap.topicVerdict)
    }
    if (quarterlyShift.momentumVerdict !== '暂无季度动能数据') {
      parts.push(quarterlyShift.momentumVerdict)
    }
    if (topicOverlap.topEmergingTopic) {
      parts.push(`新增焦点「${topicOverlap.topEmergingTopic.token}」`)
    }
    v15Headline = parts.length > 0 ? parts.join(' · ') : '主题与季度动能持平'
  }

  return {
    topicOverlap,
    quarterlyShift,
    v15Headline,
  }
}

export type ConsistencyTier = 'steady' | 'moderate' | 'sporadic' | 'empty'

export interface CompareStreakConsistencySummary {
  longestStreakA: number
  longestStreakB: number
  longestStreakDelta: number
  coActiveMonthsA: number
  coActiveMonthsB: number
  coActiveMonthsDelta: number
  activeMonthsA: number
  activeMonthsB: number
  activeMonthsDelta: number
  balanceScoreA: number
  balanceScoreB: number
  consistencyTierA: ConsistencyTier
  consistencyTierB: ConsistencyTier
  consistencyVerdict: string
}

export interface CompareV16MilestoneDeltaSummary {
  longestStreakDelta: number
  coActiveMonthsDelta: number
  newTopicsCount: number
  fadedTopicsCount: number
  echoesCount: number
  topGrowthAxis: { label: string; delta: number } | null
  topDeclineAxis: { label: string; delta: number } | null
  milestoneVerdict: string
}

export interface YearbookCompareV16Summary {
  streakConsistency: CompareStreakConsistencySummary
  milestoneDelta: CompareV16MilestoneDeltaSummary
  v16Headline: string
}

function classifyConsistencyTier(activeMonths: number): ConsistencyTier {
  if (activeMonths <= 0) return 'empty'
  if (activeMonths >= 9) return 'steady'
  if (activeMonths >= 4) return 'moderate'
  return 'sporadic'
}

export function computeStreakConsistencyComparison(
  report: YearbookCompareReport,
): CompareStreakConsistencySummary {
  const longestStreakA = report.synergy.longestStreakA
  const longestStreakB = report.synergy.longestStreakB
  const longestStreakDelta = longestStreakA - longestStreakB

  const coActiveMonthsA = report.synergy.coActiveMonthsA
  const coActiveMonthsB = report.synergy.coActiveMonthsB
  const coActiveMonthsDelta = coActiveMonthsA - coActiveMonthsB

  const activeMonthsA = report.activeMonths.a
  const activeMonthsB = report.activeMonths.b
  const activeMonthsDelta = report.activeMonths.delta

  const balanceScoreA = report.synergy.balanceScoreA
  const balanceScoreB = report.synergy.balanceScoreB

  const consistencyTierA = classifyConsistencyTier(activeMonthsA)
  const consistencyTierB = classifyConsistencyTier(activeMonthsB)

  const hasData = report.statsA.entries > 0 || report.statsB.entries > 0
  let consistencyVerdict = '暂无连击与活跃度数据'

  if (hasData) {
    if (longestStreakDelta > 0 && activeMonthsDelta >= 0) {
      consistencyVerdict = `连续记录拉长至 ${longestStreakA} 个月 (+${longestStreakDelta})`
    } else if (longestStreakDelta < 0) {
      consistencyVerdict = `连续记录回落至 ${longestStreakA} 个月 (${longestStreakDelta})`
    } else if (coActiveMonthsDelta > 0) {
      consistencyVerdict = `共同活跃月份增至 ${coActiveMonthsA} 个月 (+${coActiveMonthsDelta})`
    } else if (activeMonthsDelta > 0) {
      consistencyVerdict = `活跃月份增至 ${activeMonthsA} 个月 (+${activeMonthsDelta})`
    } else {
      consistencyVerdict = `连续记录保持 ${longestStreakA} 个月`
    }
  }

  return {
    longestStreakA,
    longestStreakB,
    longestStreakDelta,
    coActiveMonthsA,
    coActiveMonthsB,
    coActiveMonthsDelta,
    activeMonthsA,
    activeMonthsB,
    activeMonthsDelta,
    balanceScoreA,
    balanceScoreB,
    consistencyTierA,
    consistencyTierB,
    consistencyVerdict,
  }
}

export function computeCompareV16MilestoneDelta(
  report: YearbookCompareReport,
): CompareV16MilestoneDeltaSummary {
  const {
    longestStreakDelta,
    coActiveMonthsDelta,
    newTopicsCount,
    fadedTopicsCount,
    echoesCount,
    topGrowthAxis,
  } = report.milestoneDiff

  const declinedAxes = report.growthRadar.filter((axis) => axis.delta < 0)
  const topDeclineItem =
    declinedAxes.length > 0
      ? declinedAxes.reduce((worst, cur) => (cur.delta < worst.delta ? cur : worst))
      : null
  const topDeclineAxis = topDeclineItem
    ? { label: topDeclineItem.label, delta: topDeclineItem.delta }
    : null

  const hasData = report.statsA.entries > 0 || report.statsB.entries > 0
  let milestoneVerdict = '暂无里程碑对比数据'

  if (hasData) {
    if (topGrowthAxis && topGrowthAxis.delta > 0) {
      milestoneVerdict = `${topGrowthAxis.label}维度领先 (+${topGrowthAxis.delta})`
    } else if (echoesCount > 0) {
      milestoneVerdict = `同日回响 ${echoesCount} 次`
    } else if (newTopicsCount > 0) {
      milestoneVerdict = `新增主题 ${newTopicsCount} 个`
    } else {
      milestoneVerdict = '里程碑维度整体持平'
    }
  }

  return {
    longestStreakDelta,
    coActiveMonthsDelta,
    newTopicsCount,
    fadedTopicsCount,
    echoesCount,
    topGrowthAxis,
    topDeclineAxis,
    milestoneVerdict,
  }
}

export function buildYearbookCompareV16(report: YearbookCompareReport): YearbookCompareV16Summary {
  const streakConsistency = computeStreakConsistencyComparison(report)
  const milestoneDelta = computeCompareV16MilestoneDelta(report)

  const hasData = report.statsA.entries > 0 || report.statsB.entries > 0
  let v16Headline = '暂无连击与里程碑对比'

  if (hasData) {
    const parts: string[] = []
    if (streakConsistency.consistencyVerdict !== '暂无连击与活跃度数据') {
      parts.push(streakConsistency.consistencyVerdict)
    }
    if (milestoneDelta.milestoneVerdict !== '暂无里程碑对比数据') {
      parts.push(milestoneDelta.milestoneVerdict)
    }
    if (milestoneDelta.echoesCount > 0) {
      parts.push(`同日回响 ${milestoneDelta.echoesCount} 处`)
    }
    v16Headline = parts.length > 0 ? parts.join(' · ') : '连击与里程碑持平'
  }

  return {
    streakConsistency,
    milestoneDelta,
    v16Headline,
  }
}

export type PhotoDensityTier = 'rich' | 'balanced' | 'light' | 'empty'

export interface ComparePhotoDensitySummary {
  photosA: number
  photosB: number
  photosDelta: number
  photosPerEntryA: number
  photosPerEntryB: number
  photosPerEntryDelta: number
  densityTierA: PhotoDensityTier
  densityTierB: PhotoDensityTier
  densityVerdict: string
}

export type SynergyDirection = 'improving' | 'declining' | 'steady' | 'empty'

export interface CompareBalanceMomentumSummary {
  balanceScoreA: number
  balanceScoreB: number
  balanceDelta: number
  coActiveMonthsA: number
  coActiveMonthsB: number
  coActiveMonthsDelta: number
  synergyDirection: SynergyDirection
  momentumVerdict: string
}

export interface YearbookCompareV17Summary {
  photoDensity: ComparePhotoDensitySummary
  balanceMomentum: CompareBalanceMomentumSummary
  v17Headline: string
}

function classifyPhotoDensityTier(entries: number, photosPerEntry: number): PhotoDensityTier {
  if (entries <= 0) return 'empty'
  if (photosPerEntry >= 3) return 'rich'
  if (photosPerEntry >= 1.5) return 'balanced'
  return 'light'
}

export function computePhotoDensityComparison(
  report: YearbookCompareReport,
): ComparePhotoDensitySummary {
  const photosA = report.statsA.photos
  const photosB = report.statsB.photos
  const photosDelta = photosA - photosB

  const entriesA = report.statsA.entries
  const entriesB = report.statsB.entries

  const photosPerEntryA = entriesA > 0 ? Number((photosA / entriesA).toFixed(2)) : 0
  const photosPerEntryB = entriesB > 0 ? Number((photosB / entriesB).toFixed(2)) : 0
  const photosPerEntryDelta = Number((photosPerEntryA - photosPerEntryB).toFixed(2))

  const densityTierA = classifyPhotoDensityTier(entriesA, photosPerEntryA)
  const densityTierB = classifyPhotoDensityTier(entriesB, photosPerEntryB)

  const hasData = entriesA > 0 || entriesB > 0
  let densityVerdict = '暂无影像密度对比数据'

  if (hasData) {
    if (photosPerEntryDelta > 0) {
      densityVerdict = `篇均影像升至 ${photosPerEntryA} 张 (+${photosPerEntryDelta})`
    } else if (photosPerEntryDelta < 0) {
      densityVerdict = `篇均影像降至 ${photosPerEntryA} 张 (${photosPerEntryDelta})`
    } else {
      densityVerdict = `篇均影像保持 ${photosPerEntryA} 张`
    }
  }

  return {
    photosA,
    photosB,
    photosDelta,
    photosPerEntryA,
    photosPerEntryB,
    photosPerEntryDelta,
    densityTierA,
    densityTierB,
    densityVerdict,
  }
}

export function computeBalanceMomentumComparison(
  report: YearbookCompareReport,
): CompareBalanceMomentumSummary {
  const balanceScoreA = report.synergy.balanceScoreA
  const balanceScoreB = report.synergy.balanceScoreB
  const balanceDelta = Number((balanceScoreA - balanceScoreB).toFixed(2))

  const coActiveMonthsA = report.synergy.coActiveMonthsA
  const coActiveMonthsB = report.synergy.coActiveMonthsB
  const coActiveMonthsDelta = coActiveMonthsA - coActiveMonthsB

  const hasData = report.statsA.entries > 0 || report.statsB.entries > 0
  let synergyDirection: SynergyDirection = 'empty'
  let momentumVerdict = '暂无双人协同动量数据'

  if (hasData) {
    if (balanceDelta > 0 || (balanceDelta === 0 && coActiveMonthsDelta > 0)) {
      synergyDirection = 'improving'
      momentumVerdict =
        balanceDelta > 0
          ? `双人均衡度提升至 ${balanceScoreA} (+${balanceDelta})`
          : `共同活跃月份增至 ${coActiveMonthsA} 个月 (+${coActiveMonthsDelta})`
    } else if (balanceDelta < 0 || coActiveMonthsDelta < 0) {
      synergyDirection = 'declining'
      momentumVerdict =
        balanceDelta < 0
          ? `双人均衡度回落至 ${balanceScoreA} (${balanceDelta})`
          : `共同活跃月份降至 ${coActiveMonthsA} 个月 (${coActiveMonthsDelta})`
    } else {
      synergyDirection = 'steady'
      momentumVerdict = `双人协同保持均衡 (${balanceScoreA})`
    }
  }

  return {
    balanceScoreA,
    balanceScoreB,
    balanceDelta,
    coActiveMonthsA,
    coActiveMonthsB,
    coActiveMonthsDelta,
    synergyDirection,
    momentumVerdict,
  }
}

export function buildYearbookCompareV17(report: YearbookCompareReport): YearbookCompareV17Summary {
  const photoDensity = computePhotoDensityComparison(report)
  const balanceMomentum = computeBalanceMomentumComparison(report)

  const hasData = report.statsA.entries > 0 || report.statsB.entries > 0
  let v17Headline = '暂无影像密度与协同动量对比'

  if (hasData) {
    v17Headline = `${photoDensity.densityVerdict} · ${balanceMomentum.momentumVerdict}`
  }

  return {
    photoDensity,
    balanceMomentum,
    v17Headline,
  }
}

export type SourceShareTrend = 'expanding' | 'shrinking' | 'stable' | 'empty'

export interface CompareSourceMixRow {
  source: string
  countA: number
  countB: number
  delta: number
  shareA: number
  shareB: number
  shareDelta: number
  trend: SourceShareTrend
}

export interface CompareSourceMixV18Summary {
  rows: CompareSourceMixRow[]
  dominantSourceA: string | null
  dominantSourceB: string | null
  shiftedDominant: boolean
  mixVerdict: string
}

export interface YearbookCompareV18Summary {
  sourceMix: CompareSourceMixV18Summary
  markdownReport: string
  v18Headline: string
}

export function computeSourceMixComparison(
  report: YearbookCompareReport,
): CompareSourceMixV18Summary {
  const totalA = report.statsA.entries
  const totalB = report.statsB.entries
  const hasData = totalA > 0 || totalB > 0

  if (!hasData) {
    return {
      rows: [],
      dominantSourceA: null,
      dominantSourceB: null,
      shiftedDominant: false,
      mixVerdict: '暂无内容来源分布对比数据',
    }
  }

  const sourceKeys = Array.from(
    new Set([
      ...Object.keys(report.statsA.bySource ?? {}),
      ...Object.keys(report.statsB.bySource ?? {}),
    ]),
  ).sort()

  const rows: CompareSourceMixRow[] = sourceKeys.map((source) => {
    const countA = (report.statsA.bySource as Record<string, number>)?.[source] ?? 0
    const countB = (report.statsB.bySource as Record<string, number>)?.[source] ?? 0
    const delta = countA - countB
    const shareA = totalA > 0 ? Number(((countA / totalA) * 100).toFixed(1)) : 0
    const shareB = totalB > 0 ? Number(((countB / totalB) * 100).toFixed(1)) : 0
    const shareDelta = Number((shareA - shareB).toFixed(1))

    let trend: SourceShareTrend = 'stable'
    if (countA === 0 && countB === 0) {
      trend = 'empty'
    } else if (shareDelta >= 5) {
      trend = 'expanding'
    } else if (shareDelta <= -5) {
      trend = 'shrinking'
    }

    return {
      source,
      countA,
      countB,
      delta,
      shareA,
      shareB,
      shareDelta,
      trend,
    }
  })

  const dominantRowA = rows.reduce<CompareSourceMixRow | null>(
    (best, row) => (row.countA > 0 && (!best || row.countA > best.countA) ? row : best),
    null,
  )
  const dominantRowB = rows.reduce<CompareSourceMixRow | null>(
    (best, row) => (row.countB > 0 && (!best || row.countB > best.countB) ? row : best),
    null,
  )

  const dominantSourceA = dominantRowA?.source ?? null
  const dominantSourceB = dominantRowB?.source ?? null
  const shiftedDominant = Boolean(dominantSourceA && dominantSourceB && dominantSourceA !== dominantSourceB)

  let mixVerdict = '内容来源结构保持稳定'
  if (shiftedDominant && dominantSourceA && dominantSourceB) {
    mixVerdict = `主力来源由 ${dominantSourceB} 转向 ${dominantSourceA}`
  } else if (dominantSourceA && dominantRowA) {
    mixVerdict = `主力来源为 ${dominantSourceA} (${dominantRowA.shareA}%)`
  }

  return {
    rows,
    dominantSourceA,
    dominantSourceB,
    shiftedDominant,
    mixVerdict,
  }
}

export function formatYearbookCompareV18Markdown(report: YearbookCompareReport): string {
  const v17 = buildYearbookCompareV17(report)
  const sourceMix = computeSourceMixComparison(report)

  const entriesDelta = report.statsA.entries - report.statsB.entries
  const photosDelta = report.statsA.photos - report.statsB.photos

  const lines = [
    `# ${report.yearA} vs ${report.yearB} 年鉴对比报告`,
    '',
    `- 记录条数：${report.statsA.entries} vs ${report.statsB.entries} (${entriesDelta >= 0 ? '+' : ''}${entriesDelta})`,
    `- 影像数量：${report.statsA.photos} vs ${report.statsB.photos} (${photosDelta >= 0 ? '+' : ''}${photosDelta})`,
    `- 影像密度：${v17.photoDensity.densityVerdict}`,
    `- 双人协同：${v17.balanceMomentum.momentumVerdict}`,
    `- 来源结构：${sourceMix.mixVerdict}`,
  ]

  if (sourceMix.rows.length > 0) {
    lines.push('', '## 来源分布')
    for (const row of sourceMix.rows) {
      lines.push(
        `- ${row.source}: ${row.countA} (${row.shareA}%) vs ${row.countB} (${row.shareB}%) [${row.delta >= 0 ? '+' : ''}${row.delta}]`,
      )
    }
  }

  return lines.join('\n')
}

export function buildYearbookCompareV18(report: YearbookCompareReport): YearbookCompareV18Summary {
  const sourceMix = computeSourceMixComparison(report)
  const markdownReport = formatYearbookCompareV18Markdown(report)
  const hasData = report.statsA.entries > 0 || report.statsB.entries > 0

  const v18Headline = hasData
    ? `${sourceMix.mixVerdict} · ${report.yearA} vs ${report.yearB}`
    : '暂无来源结构与对比报告数据'

  return {
    sourceMix,
    markdownReport,
    v18Headline,
  }
}

export interface YearbookCategoryBalanceInsight {
  dominantSourceA: YearbookCompareSource | null
  dominantSourceB: YearbookCompareSource | null
  diversityCountA: number
  diversityCountB: number
  balanceScoreA: number
  balanceScoreB: number
  shifted: boolean
  summary: string
}

export interface YearbookPhotoDensityInsight {
  photosPerEntryA: number
  photosPerEntryB: number
  delta: number
  trend: 'up' | 'down' | 'same'
  summary: string
}

export interface YearbookCompareInsights {
  yearA: number
  yearB: number
  hasData: boolean
  categoryBalance: YearbookCategoryBalanceInsight
  photoDensity: YearbookPhotoDensityInsight
  highlights: string[]
}

const COMPARE_SOURCES: YearbookCompareSource[] = ['diary', 'daily', 'album', 'moment']

function computeCategoryBalanceScore(counts: Record<YearbookCompareSource, number>, total: number): number {
  if (total <= 0) return 0
  const active = COMPARE_SOURCES.filter((s) => counts[s] > 0)
  if (active.length <= 1) return active.length === 1 ? 25 : 0
  const maxShare = Math.max(...active.map((s) => counts[s] / total))
  const evenness = 1 - (maxShare - 1 / active.length)
  return Math.max(0, Math.min(100, Math.round((active.length / COMPARE_SOURCES.length) * 50 + evenness * 50)))
}

export function buildYearbookCompareInsights(report: YearbookCompareReport): YearbookCompareInsights {
  const { yearA, yearB, statsA, statsB } = report
  const hasData = statsA.entries > 0 || statsB.entries > 0

  const dominantSourceA =
    COMPARE_SOURCES.reduce<YearbookCompareSource | null>((best, src) => {
      if (statsA.bySource[src] <= 0) return best
      if (!best || statsA.bySource[src] > statsA.bySource[best]) return src
      return best
    }, null)

  const dominantSourceB =
    COMPARE_SOURCES.reduce<YearbookCompareSource | null>((best, src) => {
      if (statsB.bySource[src] <= 0) return best
      if (!best || statsB.bySource[src] > statsB.bySource[best]) return src
      return best
    }, null)

  const diversityCountA = COMPARE_SOURCES.filter((s) => statsA.bySource[s] > 0).length
  const diversityCountB = COMPARE_SOURCES.filter((s) => statsB.bySource[s] > 0).length
  const balanceScoreA = computeCategoryBalanceScore(statsA.bySource, statsA.entries)
  const balanceScoreB = computeCategoryBalanceScore(statsB.bySource, statsB.entries)
  const shifted = Boolean(dominantSourceA && dominantSourceB && dominantSourceA !== dominantSourceB)

  let balanceSummary = '暂无足够记录评估分类均衡度'
  if (hasData) {
    if (shifted && dominantSourceA && dominantSourceB) {
      balanceSummary = `${yearA} 年主力记录从 ${YEARBOOK_COMPARE_SOURCE_LABELS[dominantSourceB]} 转向 ${YEARBOOK_COMPARE_SOURCE_LABELS[dominantSourceA]}，均衡度 ${balanceScoreA} 分`
    } else if (dominantSourceA) {
      balanceSummary = `${yearA} 年以 ${YEARBOOK_COMPARE_SOURCE_LABELS[dominantSourceA]} 为主，覆盖 ${diversityCountA} 类记录，均衡度 ${balanceScoreA} 分`
    } else {
      balanceSummary = `${yearA} 年暂无新增分类记录（${yearB} 年覆盖 ${diversityCountB} 类）`
    }
  }

  const photosPerEntryA = statsA.entries > 0 ? Number((statsA.photos / statsA.entries).toFixed(2)) : 0
  const photosPerEntryB = statsB.entries > 0 ? Number((statsB.photos / statsB.entries).toFixed(2)) : 0
  const densityDelta = Number((photosPerEntryA - photosPerEntryB).toFixed(2))
  const densityTrend: 'up' | 'down' | 'same' =
    densityDelta > 0.05 ? 'up' : densityDelta < -0.05 ? 'down' : 'same'

  let densitySummary = '暂无影像密度对比数据'
  if (hasData) {
    if (densityTrend === 'up') {
      densitySummary = `${yearA} 年平均每条记录配图 ${photosPerEntryA} 张，较 ${yearB} 年提升 ${densityDelta} 张`
    } else if (densityTrend === 'down') {
      densitySummary = `${yearA} 年平均每条记录配图 ${photosPerEntryA} 张，较 ${yearB} 年减少 ${Math.abs(densityDelta)} 张`
    } else {
      densitySummary = `${yearA} 年与 ${yearB} 年影像密度持平（约 ${photosPerEntryA} 张/条）`
    }
  }

  const highlights: string[] = []
  if (hasData) {
    highlights.push(balanceSummary)
    highlights.push(densitySummary)
    if (report.busiestMonthA) {
      highlights.push(`${yearA} 年最活跃月份为 ${report.busiestMonthA.label}（${report.busiestMonthA.count} 条）`)
    }
  }

  return {
    yearA,
    yearB,
    hasData,
    categoryBalance: {
      dominantSourceA,
      dominantSourceB,
      diversityCountA,
      diversityCountB,
      balanceScoreA,
      balanceScoreB,
      shifted,
      summary: balanceSummary,
    },
    photoDensity: {
      photosPerEntryA,
      photosPerEntryB,
      delta: densityDelta,
      trend: densityTrend,
      summary: densitySummary,
    },
    highlights,
  }
}

export interface MultiYearTrendPoint {
  year: number
  entries: number
  photos: number
  entriesDelta: number | null
  photosDelta: number | null
}

export function buildMultiYearTrend(
  items: readonly YearbookCompareInputItem[],
  years: readonly number[],
): MultiYearTrendPoint[] {
  const sortedYears = [...new Set(years.filter((y) => Number.isInteger(y)))].sort((a, b) => a - b)
  const points: MultiYearTrendPoint[] = []

  for (let i = 0; i < sortedYears.length; i += 1) {
    const year = sortedYears[i]!
    const prefix = `${year}-`
    let entries = 0
    let photos = 0
    for (const item of items) {
      if (item.date.startsWith(prefix)) {
        entries += 1
        photos += Math.max(0, Number(item.photoCount) || 0)
      }
    }
    const prev = i > 0 ? points[i - 1]! : null
    points.push({
      year,
      entries,
      photos,
      entriesDelta: prev ? entries - prev.entries : null,
      photosDelta: prev ? photos - prev.photos : null,
    })
  }

  return points
}

export interface YearbookMilestoneComparison {
  entriesDiff: number
  photosDiff: number
  activeMonthsDiff: number
  busiestMonthChanged: boolean
  summary: string
}

export function compareYearbookMilestones(
  statsA: YearbookYearStats,
  statsB: YearbookYearStats,
): YearbookMilestoneComparison {
  const entriesDiff = statsA.entries - statsB.entries
  const photosDiff = statsA.photos - statsB.photos
  const activeMonthsDiff = statsA.activeMonths - statsB.activeMonths
  const busiestMonthChanged =
    (statsA.busiestMonth?.month ?? null) !== (statsB.busiestMonth?.month ?? null)

  const entriesText =
    entriesDiff > 0
      ? `记录增加 ${entriesDiff} 条`
      : entriesDiff < 0
        ? `记录减少 ${Math.abs(entriesDiff)} 条`
        : '记录数持平'
  const photosText =
    photosDiff > 0
      ? `照片增加 ${photosDiff} 张`
      : photosDiff < 0
        ? `照片减少 ${Math.abs(photosDiff)} 张`
        : '照片数持平'

  return {
    entriesDiff,
    photosDiff,
    activeMonthsDiff,
    busiestMonthChanged,
    summary: `${statsA.year} 年较 ${statsB.year} 年${entriesText}，${photosText}`,
  }
}

export interface YearbookHighlightDiff {
  topMemoryA: YearbookCompareInputItem | null
  topMemoryB: YearbookCompareInputItem | null
  topPhotoDelta: number
  sharedActiveMonths: number[]
  onlyInAMonths: number[]
  onlyInBMonths: number[]
  summary: string
}

export function diffYearbookHighlights(
  statsA: YearbookYearStats,
  statsB: YearbookYearStats,
): YearbookHighlightDiff {
  const sharedActiveMonths: number[] = []
  const onlyInAMonths: number[] = []
  const onlyInBMonths: number[] = []

  for (let i = 0; i < 12; i += 1) {
    const aActive = (statsA.monthlyCounts[i] ?? 0) > 0
    const bActive = (statsB.monthlyCounts[i] ?? 0) > 0
    const month = i + 1
    if (aActive && bActive) sharedActiveMonths.push(month)
    else if (aActive) onlyInAMonths.push(month)
    else if (bActive) onlyInBMonths.push(month)
  }

  const photosA = statsA.topMemory?.photoCount ?? 0
  const photosB = statsB.topMemory?.photoCount ?? 0
  const topPhotoDelta = photosA - photosB

  const summary = `共同活跃 ${sharedActiveMonths.length} 个月，${statsA.year} 年新增活跃 ${onlyInAMonths.length} 个月`

  return {
    topMemoryA: statsA.topMemory,
    topMemoryB: statsB.topMemory,
    topPhotoDelta,
    sharedActiveMonths,
    onlyInAMonths,
    onlyInBMonths,
    summary,
  }
}

export interface SeasonalRhythmComparison {
  peakSeasonA: SeasonKey | null
  peakSeasonB: SeasonKey | null
  biggestShiftSeason: SeasonKey | null
  biggestShiftDelta: number
  isPeakShifted: boolean
  summary: string
}

export function compareSeasonalRhythm(
  itemsA: readonly YearbookComparableItem[],
  itemsB: readonly YearbookComparableItem[],
): SeasonalRhythmComparison {
  const seasonal = buildSeasonalComparison(itemsA, itemsB)
  let peakSeasonA: SeasonKey | null = null
  let peakCountA = 0
  let peakSeasonB: SeasonKey | null = null
  let peakCountB = 0
  let biggestShiftSeason: SeasonKey | null = null
  let biggestShiftDelta = 0

  for (const row of seasonal) {
    if (row.countA > peakCountA) {
      peakCountA = row.countA
      peakSeasonA = row.season
    }
    if (row.countB > peakCountB) {
      peakCountB = row.countB
      peakSeasonB = row.season
    }
    if (Math.abs(row.delta) > Math.abs(biggestShiftDelta)) {
      biggestShiftDelta = row.delta
      biggestShiftSeason = row.season
    }
  }

  const isPeakShifted = peakSeasonA !== null && peakSeasonB !== null && peakSeasonA !== peakSeasonB
  const summary = isPeakShifted
    ? `高峰季节由 ${peakSeasonB} 转向 ${peakSeasonA}`
    : peakSeasonA
      ? `高峰季节保持在 ${peakSeasonA}`
      : '暂无足够季节数据'

  return {
    peakSeasonA,
    peakSeasonB,
    biggestShiftSeason,
    biggestShiftDelta,
    isPeakShifted,
    summary,
  }
}

export interface MultiYearTrajectoryPoint {
  year: number
  entries: number
  photos: number
  activeMonths: number
  photoDensity: number
  balanceScore: number
  longestStreak: number
  momentumScore: number
  entriesDeltaFromPrev: number | null
  photosDeltaFromPrev: number | null
  momentumDeltaFromPrev: number | null
}

export type MultiYearTrajectoryTrend =
  | 'accelerating'
  | 'declining'
  | 'steady'
  | 'volatile'
  | 'insufficient'

export interface MultiYearTrendTrajectory {
  years: number[]
  points: MultiYearTrajectoryPoint[]
  overallTrend: MultiYearTrajectoryTrend
  bestYearByEntries: number | null
  bestYearByPhotos: number | null
  bestYearByMomentum: number | null
  netEntriesChange: number
  netPhotosChange: number
  averageEntriesPerYear: number
  summary: string
}

export function computeMultiYearTrendTrajectory(
  items: readonly YearbookCompareInputItem[],
  years: readonly number[],
): MultiYearTrendTrajectory {
  const sortedYears = Array.from(
    new Set(years.filter((y) => Number.isInteger(y) && y > 0)),
  ).sort((a, b) => a - b)

  if (sortedYears.length === 0) {
    return {
      years: [],
      points: [],
      overallTrend: 'insufficient',
      bestYearByEntries: null,
      bestYearByPhotos: null,
      bestYearByMomentum: null,
      netEntriesChange: 0,
      netPhotosChange: 0,
      averageEntriesPerYear: 0,
      summary: '暂无有效年份可用于多年度趋势分析',
    }
  }

  const points: MultiYearTrajectoryPoint[] = []
  let bestYearByEntries: number | null = null
  let bestEntries = -1
  let bestYearByPhotos: number | null = null
  let bestPhotos = -1
  let bestYearByMomentum: number | null = null
  let bestMomentum = -1
  let totalEntries = 0

  for (let i = 0; i < sortedYears.length; i += 1) {
    const year = sortedYears[i]!
    const stats = summarizeSingleYear(items, year)
    const yearItems = items.filter((it) => parseEntryMonth(it.date, year) !== null)
    const syn = calcSingleYearSynergy(yearItems)

    // Composite momentum score (0..100):
    // - activeMonths coverage (up to 35 pts)
    // - entry volume (up to 30 pts, saturates around 30 entries)
    // - author balance (up to 20 pts)
    // - photo density (up to 15 pts, saturates around 3 photos/entry)
    const activeScore = Math.min(35, (stats.activeMonths / 12) * 35)
    const volumeScore = Math.min(30, (stats.entries / 30) * 30)
    const balancePart = (syn.balanceScore / 100) * 20
    const densityPart = Math.min(15, (syn.photoDensity / 3) * 15)
    const momentumScore = Math.round(activeScore + volumeScore + balancePart + densityPart)

    const prev = i > 0 ? points[i - 1]! : null
    const entriesDeltaFromPrev = prev ? stats.entries - prev.entries : null
    const photosDeltaFromPrev = prev ? stats.photos - prev.photos : null
    const momentumDeltaFromPrev = prev ? momentumScore - prev.momentumScore : null

    if (stats.entries > bestEntries) {
      bestEntries = stats.entries
      bestYearByEntries = year
    }
    if (stats.photos > bestPhotos) {
      bestPhotos = stats.photos
      bestYearByPhotos = year
    }
    if (momentumScore > bestMomentum) {
      bestMomentum = momentumScore
      bestYearByMomentum = year
    }
    totalEntries += stats.entries

    points.push({
      year,
      entries: stats.entries,
      photos: stats.photos,
      activeMonths: stats.activeMonths,
      photoDensity: syn.photoDensity,
      balanceScore: syn.balanceScore,
      longestStreak: syn.longestStreak,
      momentumScore,
      entriesDeltaFromPrev,
      photosDeltaFromPrev,
      momentumDeltaFromPrev,
    })
  }

  const first = points[0]!
  const last = points[points.length - 1]!
  const netEntriesChange = last.entries - first.entries
  const netPhotosChange = last.photos - first.photos
  const averageEntriesPerYear = Math.round((totalEntries / points.length) * 10) / 10

  let overallTrend: MultiYearTrajectoryTrend = 'insufficient'
  if (points.length >= 2) {
    const deltas = points
      .slice(1)
      .map((p) => p.momentumDeltaFromPrev ?? 0)
    const hasUp = deltas.some((d) => d > 3)
    const hasDown = deltas.some((d) => d < -3)

    if (hasUp && hasDown) {
      overallTrend = 'volatile'
    } else if (hasUp && !hasDown) {
      overallTrend = 'accelerating'
    } else if (hasDown && !hasUp) {
      overallTrend = 'declining'
    } else {
      overallTrend = 'steady'
    }
  }

  const trendTextMap: Record<MultiYearTrajectoryTrend, string> = {
    accelerating: '整体呈上升加速趋势',
    declining: '整体呈回落趋势',
    steady: '整体节奏保持平稳',
    volatile: '各年度存在起伏波动',
    insufficient: '单年度样本暂不足以判断跨年趋势',
  }

  const summary =
    points.length >= 2
      ? `${first.year}–${last.year} 年${trendTextMap[overallTrend]}，净变化 ${formatCompareDeltaBadge(netEntriesChange)} 条记录、${formatCompareDeltaBadge(netPhotosChange)} 张照片`
      : `${first.year} 年共 ${first.entries} 条记录（动量分 ${first.momentumScore}），${trendTextMap[overallTrend]}`

  return {
    years: sortedYears,
    points,
    overallTrend,
    bestYearByEntries,
    bestYearByPhotos,
    bestYearByMomentum,
    netEntriesChange,
    netPhotosChange,
    averageEntriesPerYear,
    summary,
  }
}

export interface SourceDistributionItem {
  source: YearbookCompareSource
  label: string
  countA: number
  countB: number
  shareA: number
  shareB: number
  shareDelta: number
  countDelta: number
}

export interface SourceDistributionComparison {
  items: SourceDistributionItem[]
  totalA: number
  totalB: number
  dominantSourceA: YearbookCompareSource | null
  dominantSourceB: YearbookCompareSource | null
  dominantShifted: boolean
  diversityScoreA: number
  diversityScoreB: number
  divergenceScore: number
  summary: string
}

function calcNormalizedEntropy(counts: readonly number[], total: number): number {
  if (total <= 0 || counts.length <= 1) return 0
  let entropy = 0
  for (const c of counts) {
    if (c <= 0) continue
    const p = c / total
    entropy -= p * Math.log2(p)
  }
  const maxEntropy = Math.log2(counts.length)
  if (maxEntropy <= 0) return 0
  return Math.round((entropy / maxEntropy) * 100)
}

export function compareSourceDistribution(
  itemsA: readonly YearbookComparableItem[],
  itemsB: readonly YearbookComparableItem[],
): SourceDistributionComparison {
  const countsA: Record<YearbookCompareSource, number> = { diary: 0, daily: 0, album: 0, moment: 0 }
  const countsB: Record<YearbookCompareSource, number> = { diary: 0, daily: 0, album: 0, moment: 0 }

  let totalA = 0
  for (const item of itemsA) {
    if (item.source in countsA) {
      countsA[item.source] += 1
      totalA += 1
    }
  }

  let totalB = 0
  for (const item of itemsB) {
    if (item.source in countsB) {
      countsB[item.source] += 1
      totalB += 1
    }
  }

  let dominantSourceA: YearbookCompareSource | null = null
  let bestA = 0
  let dominantSourceB: YearbookCompareSource | null = null
  let bestB = 0
  let tvdSum = 0

  const items: SourceDistributionItem[] = SOURCES.map((source) => {
    const countA = countsA[source]
    const countB = countsB[source]
    if (countA > bestA) {
      bestA = countA
      dominantSourceA = source
    }
    if (countB > bestB) {
      bestB = countB
      dominantSourceB = source
    }
    const pA = totalA > 0 ? countA / totalA : 0
    const pB = totalB > 0 ? countB / totalB : 0
    tvdSum += Math.abs(pA - pB)

    const shareA = Math.round(pA * 1000) / 10
    const shareB = Math.round(pB * 1000) / 10
    const shareDelta = Math.round((shareA - shareB) * 10) / 10

    return {
      source,
      label: YEARBOOK_COMPARE_SOURCE_LABELS[source],
      countA,
      countB,
      shareA,
      shareB,
      shareDelta,
      countDelta: countA - countB,
    }
  })

  const diversityScoreA = calcNormalizedEntropy(
    SOURCES.map((s) => countsA[s]),
    totalA,
  )
  const diversityScoreB = calcNormalizedEntropy(
    SOURCES.map((s) => countsB[s]),
    totalB,
  )
  const divergenceScore = totalA > 0 && totalB > 0 ? Math.round((tvdSum / 2) * 100) : 0
  const dominantShifted =
    dominantSourceA !== null && dominantSourceB !== null && dominantSourceA !== dominantSourceB

  let summary: string
  if (totalA === 0 && totalB === 0) {
    summary = '两年均暂无可统计的来源分布记录'
  } else if (dominantShifted && dominantSourceA && dominantSourceB) {
    summary = `主导记录方式从「${YEARBOOK_COMPARE_SOURCE_LABELS[dominantSourceB]}」转向「${YEARBOOK_COMPARE_SOURCE_LABELS[dominantSourceA]}」，分布差异度 ${divergenceScore}%`
  } else if (dominantSourceA) {
    summary = `两年均以「${YEARBOOK_COMPARE_SOURCE_LABELS[dominantSourceA]}」为主，分布差异度 ${divergenceScore}%`
  } else {
    summary = `来源分布差异度 ${divergenceScore}%`
  }

  return {
    items,
    totalA,
    totalB,
    dominantSourceA,
    dominantSourceB,
    dominantShifted,
    diversityScoreA,
    diversityScoreB,
    divergenceScore,
    summary,
  }
}

export interface CategoryYoYItem {
  source: YearbookCompareSource
  label: string
  countA: number
  countB: number
  delta: number
  growthPct: number | null
  photosA: number
  photosB: number
  photosDelta: number
}

export interface CategoryYoYComparisonResult {
  items: CategoryYoYItem[]
  fastestGrowingSource: YearbookCompareSource | null
  largestDeclineSource: YearbookCompareSource | null
  summary: string
}

export function compareCategoryYoYGrowth(
  itemsA: readonly { source: YearbookCompareSource; photoCount?: number }[],
  itemsB: readonly { source: YearbookCompareSource; photoCount?: number }[],
): CategoryYoYComparisonResult {
  const countsA: Record<YearbookCompareSource, number> = { album: 0, diary: 0, daily: 0, moment: 0 }
  const countsB: Record<YearbookCompareSource, number> = { album: 0, diary: 0, daily: 0, moment: 0 }
  const photosA: Record<YearbookCompareSource, number> = { album: 0, diary: 0, daily: 0, moment: 0 }
  const photosB: Record<YearbookCompareSource, number> = { album: 0, diary: 0, daily: 0, moment: 0 }

  for (const item of itemsA) {
    if (item.source in countsA) {
      countsA[item.source] += 1
      photosA[item.source] += Math.max(0, item.photoCount || 0)
    }
  }
  for (const item of itemsB) {
    if (item.source in countsB) {
      countsB[item.source] += 1
      photosB[item.source] += Math.max(0, item.photoCount || 0)
    }
  }

  let fastestGrowingSource: YearbookCompareSource | null = null
  let bestDelta = 0
  let largestDeclineSource: YearbookCompareSource | null = null
  let worstDelta = 0

  const items: CategoryYoYItem[] = SOURCES.map((source) => {
    const cA = countsA[source]
    const cB = countsB[source]
    const delta = cA - cB
    const growthPct = cB > 0 ? Math.round((delta / cB) * 1000) / 10 : cA > 0 ? null : 0

    if (delta > bestDelta) {
      bestDelta = delta
      fastestGrowingSource = source
    }
    if (delta < worstDelta) {
      worstDelta = delta
      largestDeclineSource = source
    }

    return {
      source,
      label: YEARBOOK_COMPARE_SOURCE_LABELS[source],
      countA: cA,
      countB: cB,
      delta,
      growthPct,
      photosA: photosA[source],
      photosB: photosB[source],
      photosDelta: photosA[source] - photosB[source],
    }
  })

  let summary: string
  if (fastestGrowingSource && largestDeclineSource) {
    summary = `「${YEARBOOK_COMPARE_SOURCE_LABELS[fastestGrowingSource]}」增长最多（+${bestDelta}），「${YEARBOOK_COMPARE_SOURCE_LABELS[largestDeclineSource]}」减少最多（${worstDelta}）`
  } else if (fastestGrowingSource) {
    summary = `「${YEARBOOK_COMPARE_SOURCE_LABELS[fastestGrowingSource]}」增长最多（+${bestDelta}）`
  } else if (largestDeclineSource) {
    summary = `「${YEARBOOK_COMPARE_SOURCE_LABELS[largestDeclineSource]}」减少最多（${worstDelta}）`
  } else {
    summary = '各分类记录数量与上年持平'
  }

  return {
    items,
    fastestGrowingSource,
    largestDeclineSource,
    summary,
  }
}

export interface MonthlyConsistencyResult {
  activeMonths: number
  longestStreakMonths: number
  longestGapMonths: number
  coefficientOfVariation: number
  consistencyScore: number
  verdict: 'steady' | 'seasonal' | 'bursty' | 'empty'
}

export function computeMonthlyConsistencyScore(
  items: readonly YearbookComparableItem[],
  year?: number,
): MonthlyConsistencyResult {
  const counts = new Array<number>(12).fill(0)
  let total = 0

  for (const item of items) {
    const month = year !== undefined ? parseEntryMonth(item.date, year) : parseAnyMonth(item.date)
    if (month === null) continue
    counts[month - 1]! += 1
    total += 1
  }

  if (total === 0) {
    return {
      activeMonths: 0,
      longestStreakMonths: 0,
      longestGapMonths: 12,
      coefficientOfVariation: 0,
      consistencyScore: 0,
      verdict: 'empty',
    }
  }

  let activeMonths = 0
  let longestStreakMonths = 0
  let currentStreak = 0
  let longestGapMonths = 0
  let currentGap = 0

  for (let i = 0; i < 12; i++) {
    if (counts[i]! > 0) {
      activeMonths += 1
      currentStreak += 1
      if (currentStreak > longestStreakMonths) longestStreakMonths = currentStreak
      currentGap = 0
    } else {
      currentGap += 1
      if (currentGap > longestGapMonths) longestGapMonths = currentGap
      currentStreak = 0
    }
  }

  const mean = total / 12
  const variance = counts.reduce((acc, c) => acc + Math.pow(c - mean, 2), 0) / 12
  const stdDev = Math.sqrt(variance)
  const cv = mean > 0 ? Math.round((stdDev / mean) * 100) / 100 : 0

  // Score combines active month coverage (60%) and evenness (40%)
  const coveragePart = (activeMonths / 12) * 60
  const evennessPart = Math.max(0, 1 - Math.min(2, cv) / 2) * 40
  const consistencyScore = Math.round(coveragePart + evennessPart)

  const verdict: MonthlyConsistencyResult['verdict'] =
    consistencyScore >= 70 ? 'steady' : consistencyScore >= 40 ? 'seasonal' : 'bursty'

  return {
    activeMonths,
    longestStreakMonths,
    longestGapMonths,
    coefficientOfVariation: cv,
    consistencyScore,
    verdict,
  }
}

export interface MilestoneVelocityComparison {
  yearA: number
  yearB: number
  cumulativeEntriesA: [number, number, number, number]
  cumulativeEntriesB: [number, number, number, number]
  cumulativePhotosA: [number, number, number, number]
  cumulativePhotosB: [number, number, number, number]
  leadQuarter: 'Q1' | 'Q2' | 'Q3' | 'Q4' | null
  entryVelocityDeltaPct: number
  photoVelocityDeltaPct: number
}

export function compareMilestoneVelocity(
  itemsA: readonly YearbookComparableItem[],
  itemsB: readonly YearbookComparableItem[],
  yearA: number,
  yearB: number,
): MilestoneVelocityComparison {
  const qEntriesA = [0, 0, 0, 0]
  const qEntriesB = [0, 0, 0, 0]
  const qPhotosA = [0, 0, 0, 0]
  const qPhotosB = [0, 0, 0, 0]

  for (const item of itemsA) {
    const m = parseEntryMonth(item.date, yearA) ?? parseAnyMonth(item.date)
    if (m === null) continue
    const qIdx = Math.floor((m - 1) / 3)
    qEntriesA[qIdx]! += 1
    qPhotosA[qIdx]! += Number.isFinite(item.photoCount) && item.photoCount > 0 ? Math.floor(item.photoCount) : 0
  }

  for (const item of itemsB) {
    const m = parseEntryMonth(item.date, yearB) ?? parseAnyMonth(item.date)
    if (m === null) continue
    const qIdx = Math.floor((m - 1) / 3)
    qEntriesB[qIdx]! += 1
    qPhotosB[qIdx]! += Number.isFinite(item.photoCount) && item.photoCount > 0 ? Math.floor(item.photoCount) : 0
  }

  const cumEntriesA: [number, number, number, number] = [0, 0, 0, 0]
  const cumEntriesB: [number, number, number, number] = [0, 0, 0, 0]
  const cumPhotosA: [number, number, number, number] = [0, 0, 0, 0]
  const cumPhotosB: [number, number, number, number] = [0, 0, 0, 0]

  const quarterLabels: Array<'Q1' | 'Q2' | 'Q3' | 'Q4'> = ['Q1', 'Q2', 'Q3', 'Q4']
  let leadQuarter: 'Q1' | 'Q2' | 'Q3' | 'Q4' | null = null

  for (let i = 0; i < 4; i++) {
    cumEntriesA[i] = (i > 0 ? cumEntriesA[i - 1]! : 0) + qEntriesA[i]!
    cumEntriesB[i] = (i > 0 ? cumEntriesB[i - 1]! : 0) + qEntriesB[i]!
    cumPhotosA[i] = (i > 0 ? cumPhotosA[i - 1]! : 0) + qPhotosA[i]!
    cumPhotosB[i] = (i > 0 ? cumPhotosB[i - 1]! : 0) + qPhotosB[i]!

    if (leadQuarter === null && cumEntriesA[i]! > cumEntriesB[i]!) {
      leadQuarter = quarterLabels[i]!
    }
  }

  const totalEntriesA = cumEntriesA[3]
  const totalEntriesB = cumEntriesB[3]
  const totalPhotosA = cumPhotosA[3]
  const totalPhotosB = cumPhotosB[3]

  const entryVelocityDeltaPct =
    totalEntriesB > 0
      ? Math.round(((totalEntriesA - totalEntriesB) / totalEntriesB) * 1000) / 10
      : totalEntriesA > 0
        ? 100
        : 0

  const photoVelocityDeltaPct =
    totalPhotosB > 0
      ? Math.round(((totalPhotosA - totalPhotosB) / totalPhotosB) * 1000) / 10
      : totalPhotosA > 0
        ? 100
        : 0

  return {
    yearA,
    yearB,
    cumulativeEntriesA: cumEntriesA,
    cumulativeEntriesB: cumEntriesB,
    cumulativePhotosA: cumPhotosA,
    cumulativePhotosB: cumPhotosB,
    leadQuarter,
    entryVelocityDeltaPct,
    photoVelocityDeltaPct,
  }
}
