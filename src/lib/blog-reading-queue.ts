import { validCollectionSlug } from './blog-collections-minimal.ts'

export const queueKey = 'tangwz:blog-reading-queue:v1'
export const reminderKey = 'tangwz:blog-update-checkpoint:v1'
export const queueLimit = 30
const characterLimit = 40_000
export const queueTagLimit = 5
export const queueTagLength = 20
export interface QueueItem { slug: string; title: string; tags?: string[] }
export type QueueMergePolicy = 'append' | 'prioritize'

/** A tag must round-trip through both v1 JSON and the comma-separated editor. */
export function queueTags(values: unknown): string[] {
  if (!Array.isArray(values) || values.length > queueTagLimit) throw new Error('tags')
  const tags = new Set<string>()
  for (const value of values) {
    if (typeof value !== 'string' || /[,，、\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(value)) throw new Error('tag')
    const tag = value.trim().normalize('NFC')
    if (!tag || [...tag].length > queueTagLength) throw new Error('tag')
    tags.add(tag)
  }
  return [...tags]
}

export type QueueTagMatch = 'any' | 'all'
export type QueueTagBatchAction = 'add' | 'remove'
export const untaggedFilterKey = '未标记'
export const queueTagFilterKey = (tag: string) => `#${tag}`

/** Filter on personal labels; public article tags are deliberately not involved. */
export function filterQueueItems<T extends QueueItem>(items: readonly T[], filters: readonly string[], match: QueueTagMatch,
  titleQuery = ''): T[] {
  if (!Array.isArray(items) || !Array.isArray(filters) || !['any', 'all'].includes(match) || typeof titleQuery !== 'string' ||
    titleQuery.length > 80 || /[\p{Cc}\p{Cs}]/u.test(titleQuery)) return []
  const query = titleQuery.trim().normalize('NFKC').toLowerCase()
  return items.filter(item => {
    if (query && !item.title.normalize('NFKC').toLowerCase().includes(query)) return false
    if (!filters.length) return true
    const keys = item.tags?.length ? item.tags.map(queueTagFilterKey) : [untaggedFilterKey]
    return match === 'all' ? filters.every(key => keys.includes(key)) : filters.some(key => keys.includes(key))
  })
}

export interface QueueFilterRefinement {
  excluded: string[]
  from: number
  to: number
}
export function emptyQueueFilterRefinement(): QueueFilterRefinement {
  return { excluded: [], from: 1, to: queueLimit }
}
function validQueueFilterKey(key: unknown): key is string {
  if (key === untaggedFilterKey) return true
  if (typeof key !== 'string' || !key.startsWith('#')) return false
  try { return queueTags([key.slice(1)])[0] === key.slice(1) } catch { return false }
}
function validQueueFilterKeys(keys: unknown): keys is string[] {
  return Array.isArray(keys) && keys.length <= queueLimit * queueTagLimit + 1 &&
    new Set(keys).size === keys.length && keys.every(validQueueFilterKey)
}
export function validQueueFilterRefinement(filter: QueueFilterRefinement): boolean {
  return !!filter && Object.keys(filter).length === 3 &&
    Object.keys(filter).every(key => ['excluded', 'from', 'to'].includes(key)) &&
    validQueueFilterKeys(filter.excluded) && Number.isSafeInteger(filter.from) &&
    Number.isSafeInteger(filter.to) && filter.from >= 1 && filter.to <= queueLimit && filter.from <= filter.to
}
/** Positions belong to the full canonical queue, not the already filtered array.
 * Exclusions are an OR veto, after title/group/inclusion matching; contradictory
 * include/exclude conditions intentionally produce no results, never a fallback. */
export function refineQueueItems<T extends QueueItem>(items: readonly T[], canonical: readonly QueueItem[],
  filter: QueueFilterRefinement): T[] {
  if (!validQueueFilterRefinement(filter)) return []
  const positions = new Map(canonical.map((row, index) => [row.slug, index + 1]))
  return items.filter(row => {
    const position = positions.get(row.slug)
    const keys = row.tags?.length ? row.tags.map(queueTagFilterKey) : [untaggedFilterKey]
    return position !== undefined && position >= filter.from && position <= filter.to &&
      !filter.excluded.some(key => keys.includes(key))
  })
}
export interface QueueFilterProfile {
  group: string
  tags: string[]
  match: QueueTagMatch
  query: string
  refinement: QueueFilterRefinement
}
export const queueFilterShareLimit = 16_000
/** Fixed-field copies only: filter sharing never serializes a queue item, reading
 * position, saved state or export selection. Labels and title-query text are public
 * to a recipient, so sharing is always an explicit preview-and-copy action. */
function copyQueueFilterProfile(profile: QueueFilterProfile): QueueFilterProfile | null {
  if (!profile || Object.keys(profile).length !== 5 ||
    Object.keys(profile).some(key => !['group', 'tags', 'match', 'query', 'refinement'].includes(key)) ||
    (profile.group !== '' && !validQueueFilterKey(profile.group)) || !validQueueFilterKeys(profile.tags) ||
    !['any', 'all'].includes(profile.match) || typeof profile.query !== 'string' || profile.query.length > 80 ||
    /[\p{Cc}\p{Cs}]/u.test(profile.query) || !validQueueFilterRefinement(profile.refinement)) return null
  return { group: profile.group, tags: [...profile.tags], match: profile.match, query: profile.query,
    refinement: { excluded: [...profile.refinement.excluded], from: profile.refinement.from, to: profile.refinement.to } }
}
export function encodeQueueFilterProfile(profile: QueueFilterProfile): string {
  const filter = copyQueueFilterProfile(profile)
  if (!filter) throw new Error('filter')
  const raw = JSON.stringify({ format: 'tangwz-reading-queue-filter', version: 1, filter })
  if (raw.length > queueFilterShareLimit) throw new Error('size')
  return raw
}
export function decodeQueueFilterProfile(raw: string): QueueFilterProfile {
  if (typeof raw !== 'string' || raw.length > queueFilterShareLimit) throw new Error('size')
  const envelope = JSON.parse(raw)
  if (!envelope || Array.isArray(envelope) || Object.keys(envelope).length !== 3 ||
    Object.keys(envelope).some(key => !['format', 'version', 'filter'].includes(key)) ||
    envelope.format !== 'tangwz-reading-queue-filter' || envelope.version !== 1) throw new Error('format')
  const filter = copyQueueFilterProfile(envelope.filter)
  if (!filter) throw new Error('filter')
  return filter
}
/** Unknown referenced labels block reception rather than being dropped and silently
 * broadening a filter. A personal label named 未标记 is still distinct from no label. */
export function missingQueueFilterKeys(items: readonly QueueItem[], profile: QueueFilterProfile): string[] {
  if (!copyQueueFilterProfile(profile)) throw new Error('filter')
  const present = new Set(items.flatMap(row => row.tags?.length ? row.tags.map(queueTagFilterKey) : [untaggedFilterKey]))
  const requested = [profile.group, ...profile.tags, ...profile.refinement.excluded].filter(Boolean)
  return [...new Set(requested)].filter(key => !present.has(key))
}
export function filterQueueByProfile<T extends QueueItem>(items: readonly T[], profile: QueueFilterProfile): T[] {
  if (!copyQueueFilterProfile(profile) || missingQueueFilterKeys(items, profile).length) return []
  const grouped = profile.group ? filterQueueItems(items, [profile.group], 'any') : items
  return refineQueueItems(filterQueueItems(grouped, profile.tags, profile.match, profile.query), items, profile.refinement)
}

/** Counts describe this queue only, never public article tags or reading completion.
 * A multi-labelled article counts once per label, so rows are not additive shares. */
export interface QueueTagStatisticsRow {
  tag: string
  key: string
  count: number
  visibleCount: number
}
export interface QueueTagStatistics {
  total: number
  visibleTotal: number
  tagged: number
  untagged: number
  multiple: number
  assignments: number
  visibleUntagged: number
  rows: QueueTagStatisticsRow[]
}
export function queueTagStatistics(items: readonly QueueItem[], visible: readonly QueueItem[] = items): QueueTagStatistics {
  const visibleSlugs = new Set(visible.map(item => item.slug))
  const seen = new Set<string>()
  const counts = new Map<string, QueueTagStatisticsRow>()
  let total = 0
  let visibleTotal = 0
  let tagged = 0
  let untagged = 0
  let multiple = 0
  let assignments = 0
  let visibleUntagged = 0
  for (const item of items) {
    if (seen.has(item.slug)) continue
    seen.add(item.slug)
    total++
    const shown = visibleSlugs.has(item.slug)
    if (shown) visibleTotal++
    const tags = queueTags(item.tags ?? [])
    if (tags.length) tagged++
    else {
      untagged++
      if (shown) visibleUntagged++
    }
    if (tags.length > 1) multiple++
    assignments += tags.length
    for (const tag of tags) {
      const row = counts.get(tag) ?? { tag, key: queueTagFilterKey(tag), count: 0, visibleCount: 0 }
      row.count++
      if (shown) row.visibleCount++
      counts.set(tag, row)
    }
  }
  // Stable ties retain first queue occurrence; no ranking changes a label's identity.
  const rows = [...counts.values()].sort((a, b) => b.count - a.count)
  return { total, visibleTotal, tagged, untagged, multiple, assignments, visibleUntagged, rows }
}

export interface QueueTagStatisticsFilter {
  query: string
  minCount: number
  maxCount?: number
  presence: 'all' | 'visible' | 'hidden'
}
export function emptyQueueTagStatisticsFilter(): QueueTagStatisticsFilter {
  return { query: '', minCount: 0, maxCount: queueLimit, presence: 'all' }
}
/** Filter aggregate rows only. Preserve canonical row identity for table/export parity;
 * the scope sets which count the threshold tests, never a new article selection. */
export function filterQueueTagStatistics(stats: QueueTagStatistics, scope: QueueTagStatisticsScope,
  filter: QueueTagStatisticsFilter): QueueTagStatisticsRow[] {
  if (!['queue', 'filtered'].includes(scope) || !filter || typeof filter.query !== 'string' || filter.query.length > 80 ||
    /[\p{Cc}\p{Cs}]/u.test(filter.query) || !Number.isSafeInteger(filter.minCount) || filter.minCount < 0 ||
    filter.minCount > queueLimit || !Number.isSafeInteger(filter.maxCount ?? queueLimit) ||
    (filter.maxCount ?? queueLimit) < filter.minCount || (filter.maxCount ?? queueLimit) > queueLimit ||
    !['all', 'visible', 'hidden'].includes(filter.presence)) return []
  const query = filter.query.trim().normalize('NFKC').toLowerCase()
  return stats.rows.filter(row => (scope === 'queue' || row.visibleCount > 0) &&
    (scope === 'queue' ? row.count : row.visibleCount) >= filter.minCount &&
    (scope === 'queue' ? row.count : row.visibleCount) <= (filter.maxCount ?? queueLimit) &&
    (filter.presence === 'all' || (filter.presence === 'visible' ? row.visibleCount > 0 : row.visibleCount === 0)) &&
    row.tag.normalize('NFKC').toLowerCase().includes(query))
}

export type QueueTagStatisticsScope = 'queue' | 'filtered'
export const queueTagStatisticsExportLimit = 24_000
export interface QueueTagStatisticsExport {
  format: 'tangwz-reading-queue-tag-statistics'
  version: 2
  generatedAt: string
  scope: QueueTagStatisticsScope
  scopeMeaning: string
  total: number
  visibleTotal: number
  tagged: number
  untagged: number
  visibleUntagged: number
  multiple: number
  assignments: number
  rows: Array<{ tag: string; count: number; visibleCount: number }>
}

function statisticsExportPayload(stats: QueueTagStatistics, scope: QueueTagStatisticsScope,
  rows: readonly QueueTagStatisticsRow[] = stats.rows, generatedAt = Date.now()): QueueTagStatisticsExport {
  const total = (value: number, maximum = queueLimit) => Number.isSafeInteger(value) && value >= 0 && value <= maximum
  const labels = new Set<string>()
  let assignments = 0
  let visibleAssignments = 0
  if (!stats || Object.keys(stats).length !== 8 ||
    !['total', 'visibleTotal', 'tagged', 'untagged', 'visibleUntagged', 'multiple', 'assignments', 'rows'].every(key => Object.hasOwn(stats, key)) ||
    !Array.isArray(stats.rows) || stats.rows.length > queueLimit * queueTagLimit ||
    !total(stats.total) || !total(stats.visibleTotal, stats.total) || !total(stats.tagged, stats.total) ||
    !total(stats.untagged, stats.total) || stats.tagged + stats.untagged !== stats.total ||
    !total(stats.visibleUntagged, Math.min(stats.untagged, stats.visibleTotal)) ||
    !total(stats.multiple, stats.tagged) || !total(stats.assignments, queueLimit * queueTagLimit) ||
    stats.assignments < stats.tagged + stats.multiple || stats.assignments > stats.tagged + stats.multiple * (queueTagLimit - 1) ||
    !Number.isSafeInteger(generatedAt) || generatedAt < 0 || !Number.isFinite(new Date(generatedAt).getTime())) throw new Error('statistics')
  for (const row of stats.rows) {
    if (!row || Object.keys(row).length !== 4 || !['tag', 'key', 'count', 'visibleCount'].every(key => Object.hasOwn(row, key)) ||
      typeof row.tag !== 'string' || queueTags([row.tag])[0] !== row.tag || labels.has(row.tag) ||
      row.key !== queueTagFilterKey(row.tag) || !total(row.count, stats.tagged) || row.count < 1 ||
      !total(row.visibleCount, Math.min(row.count, stats.visibleTotal - stats.visibleUntagged))) throw new Error('statistics')
    labels.add(row.tag)
    assignments += row.count
    visibleAssignments += row.visibleCount
  }
  const visibleMinimum = stats.visibleTotal - stats.visibleUntagged
  if (visibleMinimum > stats.tagged || stats.multiple > Math.floor(stats.assignments / 2) ||
    assignments !== stats.assignments || visibleAssignments < visibleMinimum ||
    visibleAssignments > visibleMinimum * queueTagLimit) throw new Error('statistics')
  if (!Array.isArray(rows) || rows.length > stats.rows.length || new Set(rows).size !== rows.length ||
    rows.some(row => !stats.rows.includes(row))) throw new Error('rows')
  const selected = scope === 'filtered' ? rows.filter(row => row.visibleCount > 0) : rows
  return {
    format: 'tangwz-reading-queue-tag-statistics', version: 2, generatedAt: new Date(generatedAt).toISOString(), scope,
    scopeMeaning: '总篇数是当前阅读队列；筛选篇数是当前文章筛选命中；标签篇数是包含对应个人标签的文章数，标签间可能重叠；未标记单列。',
    total: stats.total, visibleTotal: stats.visibleTotal, tagged: stats.tagged,
    untagged: stats.untagged, visibleUntagged: stats.visibleUntagged,
    multiple: stats.multiple, assignments: stats.assignments,
    // Article slugs, titles, public tags and reading positions are intentionally absent.
    rows: selected.map(({ tag, count, visibleCount }) => ({ tag, count, visibleCount })),
  }
}

/** Export only bounded aggregate metadata; no queue item or article data is serialized. */
export function encodeQueueTagStatistics(stats: QueueTagStatistics, scope: QueueTagStatisticsScope,
  rows: readonly QueueTagStatisticsRow[] = stats.rows, generatedAt = Date.now()): string {
  if (scope !== 'queue' && scope !== 'filtered') throw new Error('scope')
  const raw = JSON.stringify(statisticsExportPayload(stats, scope, rows, generatedAt))
  if (raw.length > queueTagStatisticsExportLimit) throw new Error('size')
  return raw
}

/** Count-only handoff, separate from the label-bearing statistics download.
 * A row is an assignment count, not a distinct article or evidence of reading.
 * Empty extrema remain null: no absent observation is invented as a zero. */
export function encodeQueueTagStatisticsCounts(stats: QueueTagStatistics, scope: QueueTagStatisticsScope,
  rows: readonly QueueTagStatisticsRow[]): string {
  const fields = ['total', 'visibleTotal', 'tagged', 'untagged', 'multiple', 'assignments', 'visibleUntagged', 'rows']
  const count = (value: number, maximum = queueLimit) => Number.isSafeInteger(value) && value >= 0 && value <= maximum
  if (!stats || Object.keys(stats).length !== fields.length || Object.keys(stats).some(key => !fields.includes(key)) ||
    !['queue', 'filtered'].includes(scope) || !count(stats.total) || !count(stats.visibleTotal, stats.total) ||
    !count(stats.tagged, stats.total) || !count(stats.untagged, stats.total) || stats.tagged + stats.untagged !== stats.total ||
    !count(stats.multiple, stats.tagged) || !count(stats.visibleUntagged, Math.min(stats.untagged, stats.visibleTotal)) ||
    stats.visibleTotal - stats.visibleUntagged > stats.tagged ||
    !count(stats.assignments, queueLimit * queueTagLimit) || stats.assignments < stats.tagged + stats.multiple ||
    stats.assignments > stats.tagged + stats.multiple * (queueTagLimit - 1) ||
    !Array.isArray(stats.rows) || stats.rows.length > queueLimit * queueTagLimit || !Array.isArray(rows) ||
    rows.length > stats.rows.length || new Set(rows).size !== rows.length) throw new Error('statistics')
  const labels = new Set<string>()
  let totalAssignments = 0
  for (const row of stats.rows) {
    if (!row || Object.keys(row).length !== 4 || Object.keys(row).some(key => !['tag', 'key', 'count', 'visibleCount'].includes(key)) ||
      typeof row.tag !== 'string' || queueTags([row.tag])[0] !== row.tag || labels.has(row.tag) ||
      row.key !== queueTagFilterKey(row.tag) || !count(row.count, stats.tagged) || row.count === 0 ||
      !count(row.visibleCount, Math.min(row.count, stats.visibleTotal - stats.visibleUntagged))) throw new Error('statistics')
    labels.add(row.tag)
    totalAssignments += row.count
  }
  if (totalAssignments !== stats.assignments || rows.some(row => !stats.rows.includes(row))) throw new Error('statistics')
  const expectedVisible = stats.visibleTotal - stats.visibleUntagged
  const visibleAssignments = stats.rows.reduce((sum, row) => sum + row.visibleCount, 0)
  if (visibleAssignments < expectedVisible || visibleAssignments > expectedVisible * queueTagLimit) throw new Error('statistics')
  const displayed = scope === 'filtered' ? rows.filter(row => row.visibleCount > 0) : rows
  const counts = displayed.map(row => scope === 'queue' ? row.count : row.visibleCount)
  return JSON.stringify({ format: 'tangwz-reading-queue-statistics-counts', version: 1, scope,
    queue: { total: stats.total, visible: stats.visibleTotal, tagged: stats.tagged, untagged: stats.untagged,
      multiple: stats.multiple, assignments: stats.assignments, visibleUntagged: stats.visibleUntagged },
    displayed: { labels: displayed.length, assignments: counts.reduce((sum, value) => sum + value, 0),
      minimum: counts.length ? Math.min(...counts) : null, maximum: counts.length ? Math.max(...counts) : null } })
}

function csvCell(value: string | number): string {
  const raw = String(value)
  // Prefix spreadsheet formula starters so personal tag labels remain inert on open.
  const text = typeof value === 'string' && /^[\s]*[=+@-]/u.test(raw) ? `'${raw}` : raw
  return /[",\n\r]/u.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** A spreadsheet-friendly companion export with the same metadata-only boundary. */
export function encodeQueueTagStatisticsCsv(stats: QueueTagStatistics, scope: QueueTagStatisticsScope,
  rows: readonly QueueTagStatisticsRow[] = stats.rows, generatedAt = Date.now()): string {
  if (scope !== 'queue' && scope !== 'filtered') throw new Error('scope')
  const payload = statisticsExportPayload(stats, scope, rows, generatedAt)
  const lines = [
    ['生成时间（UTC）', payload.generatedAt],
    ['范围', payload.scope === 'queue' ? '全清单' : '筛选命中标签'],
    ['口径说明', payload.scopeMeaning],
    ['总篇数', payload.total], ['当前筛选篇数', payload.visibleTotal], ['已标记篇数', payload.tagged],
    ['未标记篇数', payload.untagged], ['当前筛选未标记篇数', payload.visibleUntagged],
    ['多标签篇数', payload.multiple], ['标签分配次数', payload.assignments],
    [], ['标签', '全清单篇数', '当前筛选篇数'],
    ...payload.rows.map(row => [row.tag, row.count, row.visibleCount]),
    ['未标记（无标签）', payload.untagged, payload.visibleUntagged],
  ].map(row => row.map(cell => csvCell(cell ?? '')).join(','))
  const raw = `${lines.join('\n')}\n`
  if (raw.length > queueTagStatisticsExportLimit) throw new Error('size')
  return raw
}

function markdownCell(value: string): string {
  // Escape every ASCII punctuation mark and neutralize line/bidi controls so labels
  // remain literal table text rather than HTML, Markdown links or injected rows.
  const escaped = [...value].map(character => {
    const code = character.codePointAt(0)!
    return code >= 33 && code <= 47 || code >= 58 && code <= 64 || code >= 91 && code <= 96 || code >= 123 && code <= 126
      ? `\\${character}` : character
  }).join('')
  return escaped.replace(/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}​⁠﻿]/gu, '�')
}

/** A compact human-readable report with the same aggregate-only fields as CSV/JSON. */
export function encodeQueueTagStatisticsMarkdown(stats: QueueTagStatistics, scope: QueueTagStatisticsScope,
  rows: readonly QueueTagStatisticsRow[] = stats.rows, generatedAt = Date.now()): string {
  if (scope !== 'queue' && scope !== 'filtered') throw new Error('scope')
  const payload = statisticsExportPayload(stats, scope, rows, generatedAt)
  const lines = [
    '# 阅读清单个人标签统计', '',
    `- 生成时间（UTC）：${payload.generatedAt}`,
    `- 统计范围：${payload.scope === 'queue' ? '全清单' : '筛选命中标签'}`,
    `- 全清单篇数：${payload.total}`,
    `- 当前筛选篇数：${payload.visibleTotal}`,
    `- 已标记篇数：${payload.tagged}`,
    `- 未标记篇数：${payload.untagged}`,
    `- 当前筛选未标记篇数：${payload.visibleUntagged}`,
    `- 多标签篇数：${payload.multiple}`,
    `- 标签关联次数：${payload.assignments}`,
    '',
    '| 个人标签 | 全清单篇数 | 当前筛选篇数 |',
    '| --- | ---: | ---: |',
    ...payload.rows.map(row => `| ${markdownCell(row.tag)} | ${row.count} | ${row.visibleCount} |`),
    `| 未标记（无标签） | ${payload.untagged} | ${payload.visibleUntagged} |`,
    '',
    '> 口径：全清单篇数取当前队列；标签篇数是包含该个人标签的队列文章数，当前筛选篇数只计当前文章筛选命中的子集，未标记数另列；标签行可能重叠，不能相加为文章总数。导出不含文章身份、标题、正文、公开标签、收藏或阅读位置。',
    '',
  ]
  const raw = lines.join('\n')
  if (raw.length > queueTagStatisticsExportLimit) throw new Error('size')
  return raw
}

/** Preview an atomic batch label edit; one over-limit article blocks the entire batch. */
export function planQueueTagBatch(
  current: readonly QueueItem[], selected: ReadonlySet<string>, text: string, action: QueueTagBatchAction,
) {
  const selectedCount = current.filter(item => selected.has(item.slug)).length
  let requested: string[]
  try {
    requested = queueTags(text.trim() ? text.split(/[,，、]/u) : [])
  } catch {
    return { items: [...current], selectedCount, changedCount: 0, unchangedCount: selectedCount,
      overLimitCount: 0, invalid: true, tooLarge: false, changed: false, canApply: false }
  }

  let changedCount = 0
  let overLimitCount = 0
  const items = current.map(item => {
    if (!selected.has(item.slug)) return item
    const existing = item.tags ?? []
    let tags: string[]
    if (action === 'add') {
      try { tags = queueTags([...new Set([...existing, ...requested])]) }
      catch { overLimitCount++; return item }
    } else {
      const removing = new Set(requested)
      tags = existing.filter(tag => !removing.has(tag))
    }
    if (tags.length === existing.length && tags.every((tag, index) => tag === existing[index])) return item
    changedCount++
    return { ...item, ...(tags.length ? { tags } : { tags: undefined }) }
  })
  // Omit empty tag arrays to preserve the v1 canonical representation.
  for (let index = 0; index < items.length; index++) {
    const item = items[index]
    if (item.tags?.length === 0) {
      const { tags: _tags, ...untagged } = item
      items[index] = untagged
    }
  }
  const tooLarge = JSON.stringify({ format: 'tangwz-reading-queue', version: 1, items: items.map(queueItem) }).length > characterLimit
  const unchangedCount = selectedCount - changedCount - overLimitCount
  const changed = changedCount > 0
  return { items, selectedCount, changedCount, unchangedCount, overLimitCount, invalid: false, tooLarge, changed,
    canApply: changed && !overLimitCount && !tooLarge }
}

export type QueueBatchDestination = 'front' | 'back' | 'before' | 'after'
export interface QueueBatchMovePlan {
  readonly source: readonly QueueItem[]
  readonly fingerprint: string
  readonly selected: readonly string[]
  readonly destination: QueueBatchDestination
  readonly anchor: string
  readonly anchorTitle: string
  readonly anchorPosition: number | null
  readonly selectedCount: number
  readonly shiftedOthers: number
  readonly changed: boolean
  readonly positions: readonly Readonly<{ slug: string; title: string; from: number; to: number }>[]
  readonly affectedPositions: readonly Readonly<{ slug: string; title: string; from: number; to: number; selected: boolean }>[]
}
const queueMovePlans = new WeakSet<QueueBatchMovePlan>()
/** Stable partition/insertion only: selected and unselected entries each retain
 * canonical relative order. An anchor may be hidden by the current UI filters,
 * but must still be a real, unselected member of the complete queue. */
export function planQueueBatchMove(current: readonly QueueItem[], selected: readonly string[],
  destination: QueueBatchDestination, anchor = ''): QueueBatchMovePlan | null {
  if (!Array.isArray(current) || !Array.isArray(selected) || !selected.length ||
    !['front', 'back', 'before', 'after'].includes(destination) || new Set(selected).size !== selected.length ||
    typeof anchor !== 'string') return null
  let fingerprint: string
  try { fingerprint = encodeQueue(current); decodeQueue(fingerprint) } catch { return null }
  const anchored = destination === 'before' || destination === 'after'
  const anchorRow = anchored ? current.find(row => row.slug === anchor) : undefined
  if (anchored ? !anchorRow || selected.includes(anchor) : anchor !== '') return null
  if (selected.some(slug => !current.some(row => row.slug === slug))) return null
  const chosen = new Set(selected)
  const picked = current.filter(row => chosen.has(row.slug))
  const others = current.filter(row => !chosen.has(row.slug))
  const insertAt = anchored ? others.findIndex(row => row.slug === anchor) + (destination === 'after' ? 1 : 0)
    : destination === 'front' ? 0 : others.length
  const ordered = [...others.slice(0, insertAt), ...picked, ...others.slice(insertAt)]
  const positions = new Map(ordered.map((row, index) => [row.slug, index + 1]))
  const affectedPositions = current.flatMap((row, index) => {
    const to = positions.get(row.slug)!
    return to === index + 1 ? [] : [{ slug: row.slug, title: row.title, from: index + 1, to, selected: chosen.has(row.slug) }]
  })
  const selectedOrder = Object.freeze(picked.map(row => row.slug))
  const selectedPositions = Object.freeze(current.flatMap((row, index) => chosen.has(row.slug)
    ? [Object.freeze({ slug: row.slug, title: row.title, from: index + 1, to: positions.get(row.slug)! })] : []))
  const affected = Object.freeze(affectedPositions.map(row => Object.freeze(row)))
  const plan = Object.freeze({ source: current, fingerprint, selected: selectedOrder, destination,
    anchor: anchored ? anchor : '', anchorTitle: anchorRow?.title ?? '',
    anchorPosition: anchorRow ? current.indexOf(anchorRow) + 1 : null,
    selectedCount: picked.length,
    shiftedOthers: affected.filter(row => !row.selected).length,
    changed: ordered.some((row, index) => row !== current[index]),
    positions: selectedPositions, affectedPositions: affected })
  queueMovePlans.add(plan)
  return plan
}
/** Revalidate the exact source at confirmation, then derive the order again rather
 * than trusting a mutable preview array. The store still performs its own CAS. */
export function applyQueueBatchMove(current: readonly QueueItem[], plan: QueueBatchMovePlan): QueueItem[] | null {
  if (!plan || plan.source !== current || !queueMovePlans.has(plan)) return null
  const fresh = planQueueBatchMove(current, plan.selected, plan.destination, plan.anchor)
  if (!fresh?.changed || fresh.fingerprint !== plan.fingerprint) return null
  const chosen = new Set(fresh.selected)
  const picked = current.filter(row => chosen.has(row.slug))
  const others = current.filter(row => !chosen.has(row.slug))
  const insertAt = fresh.destination === 'before' || fresh.destination === 'after'
    ? others.findIndex(row => row.slug === fresh.anchor) + (fresh.destination === 'after' ? 1 : 0)
    : fresh.destination === 'front' ? 0 : others.length
  return [...others.slice(0, insertAt), ...picked, ...others.slice(insertAt)]
}

export function queueItem(post: QueueItem): QueueItem {
  const title = post.title.trim().slice(0, 240).replace(/[\ud800-\udbff]$/, '')
  const tags = post.tags === undefined ? [] : queueTags(post.tags)
  return { slug: post.slug, title: title || post.slug, ...(tags.length ? { tags } : {}) }
}
export function encodeQueue(items: readonly QueueItem[]): string {
  return JSON.stringify({ format: 'tangwz-reading-queue', version: 1, items: items.map(queueItem) })
}
export function decodeQueue(raw: string): QueueItem[] {
  if (raw.length > characterLimit) throw new Error('size')
  const bundle = JSON.parse(raw)
  if (bundle?.format !== 'tangwz-reading-queue' || bundle.version !== 1
    || !Array.isArray(bundle.items) || bundle.items.length > queueLimit) throw new Error('format')
  const seen = new Set<string>()
  return bundle.items.map((row: QueueItem) => {
    // Named article routes encode interior slashes, ? and # as part of the exact slug.
    // Continue rejecting absolute paths and dot segments in transferred files.
    if (!row || !validCollectionSlug(row.slug) || seen.has(row.slug)
      || /^(?:[\\/]|[a-z][a-z0-9+.-]*:[\\/])|(?:^|[\\/])\.{1,2}(?:[\\/]|$)/iu.test(row.slug)
      || typeof row.title !== 'string' || !row.title.trim() || row.title.length > 240
      || /[\ud800-\udfff]/u.test(row.title)) throw new Error('item')
    seen.add(row.slug)
    return queueItem(row)
  })
}

/** A chosen duplicate can move but keeps its local title and tags, including an empty tag list. */
export function planQueueImport(
  current: readonly QueueItem[], incoming: readonly QueueItem[], selected: ReadonlySet<string>, policy: QueueMergePolicy,
) {
  const local = new Map(current.map(row => [row.slug, row]))
  const rows = incoming.map(item => {
    const duplicate = local.has(item.slug)
    const selectable = !duplicate || policy === 'prioritize'
    return { ...item, duplicate, selectable, checked: selectable && selected.has(item.slug) }
  })
  const chosen = rows.filter(row => row.checked)
  const chosenSlugs = new Set(chosen.map(row => row.slug))
  const ordered = incoming.filter(row => chosenSlugs.has(row.slug)).map(row => local.get(row.slug) ?? row)
  const items = policy === 'prioritize'
    ? [...ordered, ...current.filter(row => !chosenSlugs.has(row.slug))]
    : [...current, ...ordered]
  const duplicates = rows.filter(row => row.duplicate).length
  const capacity = queueLimit - current.length
  const additions = items.length - current.length
  const changed = items.some((row, i) => row.slug !== current[i]?.slug)
  const tooLarge = encodeQueue(items).length > characterLimit
  return {
    rows, items, duplicates, capacity, additions, selectedCount: chosen.length, changed, tooLarge,
    canApply: changed && additions <= capacity && !tooLarge,
  }
}

/** Keep an unsaved list through article navigation, even if the browser refuses storage. */
export function createQueueStore(getStorage: () => Pick<Storage, 'getItem' | 'setItem'>) {
  let volatile: QueueItem[] | undefined
  let base: string | null = null
  function read() {
    if (volatile) return { items: volatile, sessionOnly: true }
    try {
      base = getStorage().getItem(queueKey)
      return { items: base === null ? [] : decodeQueue(base), sessionOnly: false }
    } catch {
      volatile = []
      return { items: volatile, sessionOnly: true }
    }
  }
  function write(next: QueueItem[]) {
    const raw = encodeQueue(next)
    const items = decodeQueue(raw)
    if (!volatile) {
      try {
        const storage = getStorage()
        if (storage.getItem(queueKey) !== base) return { ...read(), conflict: true }
        storage.setItem(queueKey, raw)
        base = raw
        return { items, sessionOnly: false, conflict: false }
      } catch { /* keep the edits in memory */ }
    }
    volatile = items
    return { items, sessionOnly: true, conflict: false }
  }
  return { read, write }
}
export const queueStore = createQueueStore(() => window.localStorage)
