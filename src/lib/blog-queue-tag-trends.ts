import { decodeQueue, encodeQueue, queueLimit, queueTagLimit, queueTags, queueTagStatistics, type QueueItem } from './blog-reading-queue.ts'

function encodeQueueTagExportMarkdown(entries: readonly QueueTagExportRecord[], retained: number, matched: number | undefined,
  summary: ReturnType<typeof summarizeQueueTagExportRequests>, groups: readonly QueueTagExportGroup[], generatedAt: number): string {
  const rows = entries.map(row => `| ${row.id} | ${new Date(row.at).toISOString()} | ${row.kind} | ${row.scope} | ${row.format} | ${row.observations} | ${row.rows} | ${row.characters} |`)
  const groupsTable = groups.map(row => `| ${row.kind} | ${row.format} | ${row.requests} | ${row.empty} | ${row.rows} | ${row.characters} | ${row.smallest} | ${row.largest} |`)
  const lines = [
    '# 阅读清单导出发起记录', '',
    `- 报告生成时间（UTC）：${new Date(generatedAt).toISOString()}`,
    `- 当前展示：${summary.requests} / 保留 ${retained} 次${matched === undefined ? '' : `，筛选命中 ${matched} 次`}`,
    `- 趋势比较：${summary.comparison}`,
    `- 快照序列：${summary.series}`,
    `- 基础全部：${summary.whole}；基础子集：${summary.limited}`,
    `- JSON：${summary.json}；CSV：${summary.csv}；Markdown：${summary.markdown}`,
    `- 观测次数：${summary.observations}；累计行次：${summary.rows}；累计字符：${summary.characters}`,
    '',
    '| 类型 | 格式 | 请求数 | 零行 | 累计行次 | 字符数 | 最小字符 | 最大字符 |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...groupsTable,
    '',
    '| 序号 | 发起时间 | 类型 | 范围 | 格式 | 观测 | 行数 | 字符数 |',
    '| ---: | --- | --- | --- | --- | ---: | ---: | ---: |',
    ...rows,
    '',
    '> 记录仅表示本页曾允许发起下载，不证明浏览器保存成功；不含文件名、URL、查询文字、标签名、正文或文章身份。字符数不是字节数或流量。',
    '',
  ]
  return lines.join('\n')
}

export const queueTagSnapshotLimit = 6
export interface QueueTagSnapshot {
  at: number
  total: number
  untagged: number
  tagged: number
  multiple: number
  assignments: number
  rows: Array<{ tag: string; count: number }>
}

/** An explicit all-queue observation, never a filter-dependent or automatic event.
 * Only aggregates leave this function; no article identity or reading state survives. */
export function captureQueueTagSnapshot(items: readonly QueueItem[], at: number): QueueTagSnapshot {
  if (!Number.isSafeInteger(at) || at < 0 || !Number.isFinite(new Date(at).getTime())) throw new Error('time')
  const stats = queueTagStatistics(decodeQueue(encodeQueue(items)))
  const { total, untagged, tagged, multiple, assignments } = stats
  return { at, total, untagged, tagged, multiple, assignments, rows: stats.rows.map(({ tag, count }) => ({ tag, count })) }
}

/** Six observations live only in the owning panel. Repeated or reversed clocks do
 * not silently replace a snapshot which may already be selected for comparison. */
export function appendQueueTagSnapshot(history: readonly QueueTagSnapshot[], snapshot: QueueTagSnapshot): QueueTagSnapshot[] {
  if (history.some(row => row.at >= snapshot.at)) throw new Error('time order')
  return [...history, snapshot].slice(-queueTagSnapshotLimit)
}

export function compareQueueTagSnapshots(before: QueueTagSnapshot, after: QueueTagSnapshot) {
  if (before.at >= after.at) return null
  const left = new Map(before.rows.map(row => [row.tag, row.count]))
  const right = new Map(after.rows.map(row => [row.tag, row.count]))
  const rows = [...new Set([...left.keys(), ...right.keys()])].map(tag => {
    const previous = left.get(tag) ?? 0
    const current = right.get(tag) ?? 0
    const delta = current - previous
    const state = !previous ? '新增标签' : !current ? '已消失标签' : delta > 0 ? '篇数增加' : delta < 0 ? '篇数减少' : '未变化'
    return { tag, previous, current, delta, state }
  }).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0))
  return { rows, totalDelta: after.total - before.total, untaggedDelta: after.untagged - before.untagged,
    assignmentsDelta: after.assignments - before.assignments, changed: rows.filter(row => row.delta !== 0).length }
}

/** Trend downloads are still aggregate-only. Compact tuple rows keep the six-snapshot
 * worst case bounded without leaking queue article ids, titles, or reading state. */
export const queueTagTrendExportLimit = 24_000
export type QueueTagTrendRow = { tag: string; previous: number; current: number; delta: number; state: string }
export const queueTagTrendStates = ['新增标签', '已消失标签', '篇数增加', '篇数减少', '未变化'] as const
export function summarizeQueueTagTrendRows(rows: readonly QueueTagTrendRow[]) {
  const summary = { appeared: 0, disappeared: 0, increased: 0, decreased: 0, unchanged: 0, labels: 0 }
  if (!Array.isArray(rows)) return summary
  for (const row of rows) {
    if (!row || !queueTagTrendStates.includes(row.state as typeof queueTagTrendStates[number])) continue
    if (row.state === '新增标签') summary.appeared++
    else if (row.state === '已消失标签') summary.disappeared++
    else if (row.state === '篇数增加') summary.increased++
    else if (row.state === '篇数减少') summary.decreased++
    else summary.unchanged++
    summary.labels++
  }
  return summary
}
/** Count-only handoff for one exact visible comparison. It intentionally omits tag
 * labels, query text, endpoint times, snapshot rows and article identity. */
export function encodeQueueTagTrendCountSummary(rows: readonly QueueTagTrendRow[]): string {
  // Both endpoints can have entirely different labels: the union is twice one
  // snapshot's maximum, even though neither snapshot exceeds its original cap.
  if (!Array.isArray(rows) || rows.length > queueLimit * queueTagLimit * 2) throw new Error('rows')
  const seen = new Set<string>()
  const valid = rows.every(row => {
    if (!row || Object.keys(row).length !== 5 || Object.keys(row).some(key => !['tag', 'previous', 'current', 'delta', 'state'].includes(key)) ||
      typeof row.tag !== 'string' || queueTags([row.tag])[0] !== row.tag || seen.has(row.tag)) return false
    seen.add(row.tag)
    const state = row.previous === 0 ? '新增标签' : row.current === 0 ? '已消失标签' :
      row.delta > 0 ? '篇数增加' : row.delta < 0 ? '篇数减少' : '未变化'
    return Number.isSafeInteger(row.previous) && row.previous >= 0 && row.previous <= queueLimit &&
      Number.isSafeInteger(row.current) && row.current >= 0 && row.current <= queueLimit &&
      row.previous + row.current > 0 && row.delta === row.current - row.previous && row.state === state
  })
  if (!valid) throw new Error('rows')
  const selected = filterQueueTagTrendRows(rows, false, emptyQueueTagTrendFilter())
  if (selected.length !== rows.length) throw new Error('rows')
  const counts = summarizeQueueTagTrendRows(selected)
  return JSON.stringify({ format: 'tangwz-reading-queue-trend-counts', version: 1,
    scope: 'visible-rows', rows: counts.labels, outcomes: {
      appeared: counts.appeared, disappeared: counts.disappeared, increased: counts.increased,
      decreased: counts.decreased, unchanged: counts.unchanged,
    } })
}

export interface QueueTagTrendFilter {
  query: string
  state: 'all' | typeof queueTagTrendStates[number]
  minDelta: number
  maxDelta?: number
  minPrevious?: number
  maxPrevious?: number
  minCurrent?: number
  maxCurrent?: number
}
export function emptyQueueTagTrendFilter(): QueueTagTrendFilter {
  return { query: '', state: 'all', minDelta: 0, maxDelta: queueLimit,
    minPrevious: 0, maxPrevious: queueLimit, minCurrent: 0, maxCurrent: queueLimit }
}
function validTrendFilter(filter: QueueTagTrendFilter): boolean {
  if (!filter || typeof filter !== 'object' || Array.isArray(filter) ||
    Object.keys(filter).some(key => !['query', 'state', 'minDelta', 'maxDelta', 'minPrevious', 'maxPrevious', 'minCurrent', 'maxCurrent'].includes(key)) ||
    typeof filter.query !== 'string' || filter.query.length > 80 || /[\p{Cc}\p{Cs}]/u.test(filter.query) ||
    !['all', ...queueTagTrendStates].includes(filter.state)) return false
  // Legacy three-field callers get neutral bounds, not rewritten or narrowed data.
  const ranges = [[filter.minDelta, filter.maxDelta ?? queueLimit],
    [filter.minPrevious ?? 0, filter.maxPrevious ?? queueLimit],
    [filter.minCurrent ?? 0, filter.maxCurrent ?? queueLimit]]
  return ranges.every(([minimum, maximum]) => Number.isSafeInteger(minimum) && Number.isSafeInteger(maximum) &&
    minimum! >= 0 && maximum! <= queueLimit && minimum! <= maximum!) &&
    Object.entries(filter).every(([key, value]) => key === 'query' || key === 'state' || Number.isSafeInteger(value))
}
/** The same aggregate projection supplies both the table and downloads; never
 * reconstruct article identities from label counts or silently broaden no matches. */
export function filterQueueTagTrendRows(rows: readonly QueueTagTrendRow[], changedOnly: boolean,
  filter: QueueTagTrendFilter = emptyQueueTagTrendFilter()): QueueTagTrendRow[] {
  if (!validTrendFilter(filter) || !Array.isArray(rows) || typeof changedOnly !== 'boolean' || rows.some(row =>
    !row || typeof row.tag !== 'string' || !Number.isSafeInteger(row.previous) || row.previous < 0 ||
    !Number.isSafeInteger(row.current) || row.current < 0 || row.delta !== row.current - row.previous ||
    !queueTagTrendStates.includes(row.state as typeof queueTagTrendStates[number]))) return []
  const query = filter.query.trim().normalize('NFKC').toLowerCase()
  return rows.filter(row => (!changedOnly || row.delta !== 0) && Math.abs(row.delta) >= filter.minDelta &&
    Math.abs(row.delta) <= (filter.maxDelta ?? queueLimit) &&
    row.previous >= (filter.minPrevious ?? 0) && row.previous <= (filter.maxPrevious ?? queueLimit) &&
    row.current >= (filter.minCurrent ?? 0) && row.current <= (filter.maxCurrent ?? queueLimit) &&
    (filter.state === 'all' || row.state === filter.state) && row.tag.normalize('NFKC').toLowerCase().includes(query))
}
export interface QueueTagTrendExport {
  format: 'tangwz-reading-queue-tag-trend'
  version: 1
  from: number
  to: number
  before: { total: number; untagged: number; tagged: number; multiple: number; assignments: number }
  after: { total: number; untagged: number; tagged: number; multiple: number; assignments: number }
  totalDelta: number
  untaggedDelta: number
  assignmentsDelta: number
  changed: number
  /** [personal tag, from count, to count, delta, state] */
  rows: Array<[string, number, number, number, string]>
}

function trendExportPayload(before: QueueTagSnapshot, after: QueueTagSnapshot, changedOnly: boolean,
  filter: QueueTagTrendFilter = emptyQueueTagTrendFilter()): QueueTagTrendExport {
  const comparison = compareQueueTagSnapshots(before, after)
  if (!comparison) throw new Error('time order')
  const rows = filterQueueTagTrendRows(comparison.rows, changedOnly, filter)
    .map(row => [row.tag, row.previous, row.current, row.delta, row.state] as [string, number, number, number, string])
  return {
    format: 'tangwz-reading-queue-tag-trend', version: 1, from: before.at, to: after.at,
    before: { total: before.total, untagged: before.untagged, tagged: before.tagged, multiple: before.multiple, assignments: before.assignments },
    after: { total: after.total, untagged: after.untagged, tagged: after.tagged, multiple: after.multiple, assignments: after.assignments },
    totalDelta: comparison.totalDelta, untaggedDelta: comparison.untaggedDelta,
    assignmentsDelta: comparison.assignmentsDelta, changed: comparison.changed, rows,
  }
}

/** JSON is a portable comparison, not a dump of either queue snapshot. */
export function encodeQueueTagTrend(before: QueueTagSnapshot, after: QueueTagSnapshot, changedOnly = false,
  filter: QueueTagTrendFilter = emptyQueueTagTrendFilter()): string {
  const raw = JSON.stringify(trendExportPayload(before, after, changedOnly, filter))
  if (raw.length > queueTagTrendExportLimit) throw new Error('size')
  return raw
}

function trendCsvCell(value: string | number): string {
  const raw = String(value)
  const safe = typeof value === 'string' && /^[\s]*[=+@-]/u.test(raw) ? `'${raw}` : raw
  return /[",\n\r]/u.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

/** CSV has the same aggregate-only boundary and is safe to open in spreadsheet apps. */
export function encodeQueueTagTrendCsv(before: QueueTagSnapshot, after: QueueTagSnapshot, changedOnly = false,
  filter: QueueTagTrendFilter = emptyQueueTagTrendFilter()): string {
  const payload = trendExportPayload(before, after, changedOnly, filter)
  const lines = [
    ['起点', new Date(payload.from).toISOString()], ['终点', new Date(payload.to).toISOString()],
    ['起点总篇数', payload.before.total], ['终点总篇数', payload.after.total],
    ['总篇数变化', payload.totalDelta], ['起点未标记篇数', payload.before.untagged],
    ['终点未标记篇数', payload.after.untagged], ['未标记篇数变化', payload.untaggedDelta],
    ['起点标签关联次数', payload.before.assignments], ['终点标签关联次数', payload.after.assignments],
    ['标签关联次数变化', payload.assignmentsDelta], ['变化标签种数', payload.changed],
    [], ['个人标签', '起点篇数', '终点篇数', '变化篇数', '状态'],
    ...payload.rows,
  ].map(row => row.map(cell => trendCsvCell(cell ?? '')).join(','))
  const raw = `${lines.join('\n')}\n`
  if (raw.length > queueTagTrendExportLimit) throw new Error('size')
  return raw
}

/** Validate aggregates without ever reading an article or loading stored history. */
function validateSnapshotSeries(history: readonly QueueTagSnapshot[]): void {
  if (!Array.isArray(history) || history.length > queueTagSnapshotLimit) throw new Error('snapshots')
  for (let i = 0; i < history.length; i++) {
    const row = history[i]!
    if (!row || typeof row !== 'object' || !Number.isSafeInteger(row.at) || row.at < 0 || !Number.isFinite(new Date(row.at).getTime()) ||
      (i > 0 && history[i - 1]!.at >= row.at) ||
      ![row.total, row.untagged, row.tagged, row.multiple].every(n => Number.isSafeInteger(n) && n >= 0 && n <= queueLimit) ||
      row.untagged + row.tagged !== row.total || row.multiple > row.tagged ||
      !Number.isSafeInteger(row.assignments) || row.assignments < row.tagged + row.multiple ||
      row.assignments > row.tagged + row.multiple * (queueTagLimit - 1) ||
      !Array.isArray(row.rows) || row.rows.length > queueLimit * queueTagLimit ||
      Object.keys(row).some(key => !['at', 'total', 'untagged', 'tagged', 'multiple', 'assignments', 'rows'].includes(key))) throw new Error('snapshots')
    const tags = new Set<string>()
    let assignments = 0
    for (const tag of row.rows) {
      if (!tag || typeof tag !== 'object' || Object.keys(tag).some(key => key !== 'tag' && key !== 'count') ||
        queueTags([tag.tag])[0] !== tag.tag || tags.has(tag.tag) ||
        !Number.isSafeInteger(tag.count) || tag.count < 1 || tag.count > row.tagged) throw new Error('snapshots')
      tags.add(tag.tag)
      assignments += tag.count
    }
    if (assignments !== row.assignments) throw new Error('snapshots')
  }
}

export interface QueueTagSnapshotFilter {
  tag: string
  population: 'all' | 'tagged' | 'untagged'
  minTotal: number
}
export function emptyQueueTagSnapshotFilter(): QueueTagSnapshotFilter { return { tag: '', population: 'all', minTotal: 0 } }
/** Presentation only. Never substitutes the canonical history used by exports/removal. */
export function filterQueueTagSnapshots(history: readonly QueueTagSnapshot[], filter: QueueTagSnapshotFilter): readonly QueueTagSnapshot[] {
  if (!filter || typeof filter.tag !== 'string' || (filter.tag && queueTags([filter.tag])[0] !== filter.tag) ||
    !['all', 'tagged', 'untagged'].includes(filter.population) || !Number.isSafeInteger(filter.minTotal) ||
    filter.minTotal < 0 || filter.minTotal > queueLimit) return []
  return history.filter(row => row.total >= filter.minTotal &&
    (!filter.tag || row.rows.some(tag => tag.tag === filter.tag)) &&
    (filter.population === 'all' || (filter.population === 'tagged' ? row.tagged > 0 : row.untagged > 0)))
}

/** Counts label outcomes, not articles gained/lost or a continuous activity history. */
export function summarizeQueueTagComparison(before: QueueTagSnapshot, after: QueueTagSnapshot) {
  const comparison = compareQueueTagSnapshots(before, after)
  if (!comparison) return null
  const counts = { appeared: 0, disappeared: 0, increased: 0, decreased: 0, unchanged: 0 }
  for (const row of comparison.rows) {
    if (!row.previous) counts.appeared++
    else if (!row.current) counts.disappeared++
    else if (row.delta > 0) counts.increased++
    else if (row.delta < 0) counts.decreased++
    else counts.unchanged++
  }
  return { ...counts, labels: comparison.rows.length }
}
/** Min/max are observed values only, including zero when absent in an actual snapshot. */
export function queueTagObservationStatistics(history: readonly QueueTagSnapshot[], tag: string) {
  validateSnapshotSeries(history)
  if (!tag || !history.some(snapshot => snapshot.rows.some(row => row.tag === tag))) return null
  const counts = history.map(snapshot => snapshot.rows.find(row => row.tag === tag)?.count ?? 0)
  const first = counts[0]!, last = counts.at(-1)!
  let increasing = 0, decreasing = 0, unchanged = 0, positiveDelta = 0, negativeDelta = 0
  for (let index = 1; index < counts.length; index++) {
    const delta = counts[index]! - counts[index - 1]!
    if (delta > 0) { increasing++; positiveDelta += delta }
    else if (delta < 0) { decreasing++; negativeDelta += Math.abs(delta) }
    else unchanged++
  }
  return { observations: counts.length, first, last, minimum: Math.min(...counts), maximum: Math.max(...counts),
    range: Math.max(...counts) - Math.min(...counts), delta: last - first, increasing, decreasing, unchanged,
    positiveDelta, negativeDelta }
}

/** Adjacent retained observations only: deletion/eviction redefines the visible
 * baseline. Null deltas at the first point are not an invented zero observation. */
export function queueTagSnapshotSteps(history: readonly QueueTagSnapshot[]) {
  validateSnapshotSeries(history)
  return history.map((snapshot, index) => {
    const previous = history[index - 1]
    const comparison = previous ? compareQueueTagSnapshots(previous, snapshot) : null
    return { at: snapshot.at, previousAt: previous?.at ?? null, total: snapshot.total,
      totalDelta: comparison?.totalDelta ?? null, untaggedDelta: comparison?.untaggedDelta ?? null,
      assignmentsDelta: comparison?.assignmentsDelta ?? null,
      outcomes: previous ? summarizeQueueTagComparison(previous, snapshot) : null }
  })
}

export type QueueTagIntervalDirection = 'increase' | 'decrease' | 'unchanged'
export interface QueueTagIntervalFilter {
  direction: 'all' | QueueTagIntervalDirection
  minDelta: number
}
export function emptyQueueTagIntervalFilter(): QueueTagIntervalFilter {
  return { direction: 'all', minDelta: 0 }
}
/** Only adjacent retained manual observations form intervals. Filtering this list
 * never joins the surviving rows to invent new intervals or changes export scope. */
export function filterQueueTagIntervals(history: readonly QueueTagSnapshot[], filter: QueueTagIntervalFilter) {
  if (!filter || typeof filter !== 'object' || Object.keys(filter).length !== 2 ||
    Object.keys(filter).some(key => !['direction', 'minDelta'].includes(key)) ||
    !['all', 'increase', 'decrease', 'unchanged'].includes(filter.direction) ||
    !Number.isSafeInteger(filter.minDelta) || filter.minDelta < 0 || filter.minDelta > queueLimit) return []
  const steps = queueTagSnapshotSteps(history)
  return steps.flatMap((step, index) => {
    if (step.previousAt === null || step.totalDelta === null || !step.outcomes) return []
    const delta = step.totalDelta
    const direction: QueueTagIntervalFilter['direction'] = delta > 0 ? 'increase' : delta < 0 ? 'decrease' : 'unchanged'
    if (Math.abs(delta) < filter.minDelta || (filter.direction !== 'all' && filter.direction !== direction)) return []
    return [{ from: step.previousAt, to: step.at, beforeTotal: history[index - 1]!.total,
      total: step.total, delta, direction, outcomes: step.outcomes }]
  })
}

export const queueTagExportHistoryLimit = 6
export interface QueueTagExportRequest {
  at: number
  kind: 'statistics' | 'comparison' | 'series'
  scope: 'queue' | 'filtered' | 'all' | 'changed' | 'tag'
  format: 'json' | 'csv' | 'markdown'
  observations: number
  rows: number
  characters: number
}
export interface QueueTagExportRecord extends QueueTagExportRequest { id: number }
/** Safe request metadata only. Activation is not proof of browser save completion.
 * Do not pass names, payloads, filenames, URLs or article data into panel history. */
export function appendQueueTagExportRequest(history: readonly QueueTagExportRecord[], request: QueueTagExportRequest): QueueTagExportRecord[] {
  validateQueueTagExportHistory(history)
  const scopes = { statistics: ['queue', 'filtered'], comparison: ['all', 'changed'], series: ['all', 'tag'] }
  if (!Object.hasOwn(scopes, request.kind) || !scopes[request.kind].includes(request.scope) ||
    !['json', 'csv', 'markdown'].includes(request.format) || (request.format === 'markdown' && request.kind !== 'statistics') ||
    !Number.isSafeInteger(request.at) || request.at < 0 ||
    !Number.isFinite(new Date(request.at).getTime()) || !Number.isSafeInteger(request.observations) ||
    request.observations < 1 || request.observations > queueTagSnapshotLimit ||
    (request.kind === 'comparison' && request.observations !== 2) || (request.kind === 'statistics' && request.observations !== 1) ||
    !Number.isSafeInteger(request.rows) || request.rows < 0 || request.rows > queueLimit * queueTagLimit * queueTagSnapshotLimit ||
    !Number.isSafeInteger(request.characters) || request.characters < 1 || request.characters > queueTagTrendExportLimit) throw new Error('request')
  const { at, kind, scope, format, observations, rows, characters } = request
  return [...history, { id: (history.at(-1)?.id ?? 0) + 1, at, kind, scope, format, observations, rows, characters }].slice(-queueTagExportHistoryLimit)
}

export interface QueueTagExportFilter {
  kind: 'all' | QueueTagExportRequest['kind']
  format: 'all' | QueueTagExportRequest['format']
  scope: 'all' | 'whole' | 'limited'
  minRows: number
}
export function emptyQueueTagExportFilter(): QueueTagExportFilter {
  return { kind: 'all', format: 'all', scope: 'all', minRows: 0 }
}
function validateQueueTagExportHistory(history: readonly QueueTagExportRecord[]): void {
  if (!Array.isArray(history) || history.length > queueTagExportHistoryLimit) throw new Error('history')
  const ids = new Set<number>()
  for (const row of history) {
    if (!row || typeof row !== 'object' || Object.keys(row).some(key =>
      !['id', 'at', 'kind', 'scope', 'format', 'observations', 'rows', 'characters'].includes(key)) ||
      !Number.isSafeInteger(row.id) || row.id < 1 || ids.has(row.id)) throw new Error('history')
    ids.add(row.id)
    appendQueueTagExportRequest([], row)
  }
}
function validQueueTagExportFilter(filter: QueueTagExportFilter): boolean {
  return !!filter && Object.keys(filter).length === 4 &&
    Object.keys(filter).every(key => ['kind', 'format', 'scope', 'minRows'].includes(key)) &&
    ['all', 'statistics', 'comparison', 'series'].includes(filter.kind) &&
    ['all', 'json', 'csv', 'markdown'].includes(filter.format) && ['all', 'whole', 'limited'].includes(filter.scope) &&
    Number.isSafeInteger(filter.minRows) && filter.minRows >= 0 && filter.minRows <= queueLimit * queueTagLimit * queueTagSnapshotLimit
}
/** Filter safe activation metadata only; a hidden record is still retained and no
 * record proves a file was saved. Scope describes base options, not row-level filters.
 * Return canonical rows for display/export parity. */
export function filterQueueTagExportRequests(history: readonly QueueTagExportRecord[], filter: QueueTagExportFilter): QueueTagExportRecord[] {
  try { validateQueueTagExportHistory(history) } catch { return [] }
  if (!validQueueTagExportFilter(filter)) return []
  return history.filter(row => (filter.kind === 'all' || row.kind === filter.kind) &&
    (filter.format === 'all' || row.format === filter.format) && row.rows >= filter.minRows &&
    (filter.scope === 'all' || (filter.scope === 'whole' ? ['queue', 'all'].includes(row.scope) : !['queue', 'all'].includes(row.scope))))
}
export function summarizeQueueTagExportRequests(rows: readonly QueueTagExportRecord[]) {
  try { validateQueueTagExportHistory(rows) } catch { return { requests: 0, statistics: 0, comparison: 0, series: 0, whole: 0, limited: 0, json: 0, csv: 0, markdown: 0, observations: 0, rows: 0, characters: 0 } }
  return { requests: rows.length, statistics: rows.filter(row => row.kind === 'statistics').length,
    comparison: rows.filter(row => row.kind === 'comparison').length, series: rows.filter(row => row.kind === 'series').length,
    whole: rows.filter(row => ['queue', 'all'].includes(row.scope)).length,
    limited: rows.filter(row => !['queue', 'all'].includes(row.scope)).length,
    json: rows.filter(row => row.format === 'json').length, csv: rows.filter(row => row.format === 'csv').length,
    markdown: rows.filter(row => row.format === 'markdown').length,
    observations: rows.reduce((sum, row) => sum + row.observations, 0),
    rows: rows.reduce((sum, row) => sum + row.rows, 0), characters: rows.reduce((sum, row) => sum + row.characters, 0) }
}
export interface QueueTagExportGroup {
  kind: QueueTagExportRequest['kind']
  format: QueueTagExportRequest['format']
  requests: number
  empty: number
  rows: number
  characters: number
  smallest: number
  largest: number
}
/** Group only the currently filtered safe request records. Repeated activations
 * remain repeated requests; character counts are payload characters, not bytes,
 * network traffic, disk usage or proof that any file was saved. */
export function groupQueueTagExportRequests(rows: readonly QueueTagExportRecord[]): QueueTagExportGroup[] {
  validateQueueTagExportHistory(rows)
  const groups: QueueTagExportGroup[] = []
  for (const kind of ['statistics', 'comparison', 'series'] as const) {
    for (const format of (kind === 'statistics' ? ['json', 'csv', 'markdown'] as const : ['json', 'csv'] as const)) {
      const entries = rows.filter(row => row.kind === kind && row.format === format)
      if (!entries.length) continue
      groups.push({ kind, format, requests: entries.length, empty: entries.filter(row => row.rows === 0).length,
        rows: entries.reduce((sum, row) => sum + row.rows, 0),
        characters: entries.reduce((sum, row) => sum + row.characters, 0),
        smallest: Math.min(...entries.map(row => row.characters)),
        largest: Math.max(...entries.map(row => row.characters)) })
    }
  }
  return groups
}
/** The log export is not another statistics/trend request and never recursively
 * records itself. Re-validate and project every field; caller extras cannot leak. */
export function encodeQueueTagExportRequests(history: readonly QueueTagExportRecord[], filter: QueueTagExportFilter,
  format: 'json' | 'csv' | 'markdown', generatedAt = Date.now()): string {
  if (!Array.isArray(history) || history.length > queueTagExportHistoryLimit || !['json', 'csv', 'markdown'].includes(format) ||
    !Number.isSafeInteger(generatedAt) || generatedAt < 0 || !Number.isFinite(new Date(generatedAt).getTime())) throw new Error('history')
  validateQueueTagExportHistory(history)
  const safe = history.map(row => ({ id: row.id, at: row.at, kind: row.kind, scope: row.scope, format: row.format,
    observations: row.observations, rows: row.rows, characters: row.characters }))
  const entries = filterQueueTagExportRequests(safe, filter)
  return encodeQueueTagExportProjection(entries, format, safe.length, undefined, generatedAt)
}
function encodeQueueTagExportProjection(entries: readonly QueueTagExportRecord[], format: 'json' | 'csv' | 'markdown',
  retained: number, matched?: number, generatedAt = Date.now()): string {
  const summary = summarizeQueueTagExportRequests(entries)
  const groups = groupQueueTagExportRequests(entries)
  const version = matched === undefined ? 3 : 4
  const raw = format === 'json' ? JSON.stringify(version === 3
    ? { format: 'tangwz-queue-export-requests', version, generatedAt: new Date(generatedAt).toISOString(), scopeMeaning: '基础范围，不记录额外行级筛选', retained, summary, groups, entries }
    : { format: 'tangwz-queue-export-requests', version, generatedAt: new Date(generatedAt).toISOString(), scopeMeaning: '基础范围，不记录额外行级筛选', retained, matched, selected: entries.length, summary, groups, entries }) : format === 'csv' ? [
    ['报告生成时间（UTC）', new Date(generatedAt).toISOString()],
    ['记录含义', '仅下载发起，不证明文件保存'], ['保留请求数', retained], ['Markdown 标签统计请求数', summary.markdown],
    ...(matched === undefined ? [] : [['筛选命中请求数', matched], ['明确选中请求数', entries.length]]), ['显示请求数', summary.requests],
    ['标签统计', summary.statistics], ['趋势比较', summary.comparison], ['快照序列', summary.series],
    ['范围含义', '仅基础选项，不记录额外行级筛选'], ['基础全部请求', summary.whole], ['基础子集请求', summary.limited], ['观测次数合计（可重复）', summary.observations],
    ['累计行次（可重复）', summary.rows], ['累计字符数（可重复）', summary.characters],
    ['分组类型', '格式', '发起次数', '零行请求', '累计行次', '累计字符', '最小载荷字符', '最大载荷字符'],
    ...groups.map(row => [row.kind, row.format, row.requests, row.empty, row.rows, row.characters, row.smallest, row.largest]),
    ['序号', '发起时间', '类型', '范围', '格式', '观测数', '聚合行数', '字符数'],
    ...entries.map(row => [row.id, new Date(row.at).toISOString(), row.kind, row.scope, row.format, row.observations, row.rows, row.characters]),
  ].map(row => row.map(trendCsvCell).join(',')).join('\n') + '\n' : encodeQueueTagExportMarkdown(entries, retained, matched, summary, groups, generatedAt)
  if (raw.length > queueTagTrendExportLimit) throw new Error('size')
  return raw
}

/** An independently selected metadata report never falls back to all matches.
 * Plans capture identity and content: even an equal-looking replacement history
 * needs a new preview, and in-place changes cannot reuse the old download. */
export interface QueueTagSelectedExportPlan {
  readonly history: readonly QueueTagExportRecord[]
  readonly format: 'json' | 'csv' | 'markdown'
  readonly retained: number
  readonly matched: number
  readonly selected: number
  readonly ids: readonly number[]
  readonly payload: string
  readonly characters: number
  readonly summary: Readonly<ReturnType<typeof summarizeQueueTagExportRequests>>
  readonly groups: readonly Readonly<QueueTagExportGroup>[]
}
const selectedExportPlans = new WeakMap<QueueTagSelectedExportPlan, {
  history: readonly QueueTagExportRecord[]; fingerprint: string; filter: string; planPayload: string
}>()
export function planQueueTagSelectedExport(history: readonly QueueTagExportRecord[], filter: QueueTagExportFilter,
  ids: readonly number[], format: 'json' | 'csv' | 'markdown'): QueueTagSelectedExportPlan | null {
  try {
    validateQueueTagExportHistory(history)
    if (!validQueueTagExportFilter(filter) || !['json', 'csv', 'markdown'].includes(format) || !Array.isArray(ids) ||
      !ids.length || ids.length > queueTagExportHistoryLimit || new Set(ids).size !== ids.length ||
      ids.some(id => !Number.isSafeInteger(id) || id < 1)) return null
    const matched = filterQueueTagExportRequests(history, filter)
    if (ids.some(id => !matched.some(row => row.id === id))) return null
    const entries = matched.filter(row => ids.includes(row.id))
    // Explicit field projection; no caller extras or filter/query values travel.
    const safe = entries.map(({ id, at, kind, scope, format, observations, rows, characters }) =>
      ({ id, at, kind, scope, format, observations, rows, characters }))
    const payload = encodeQueueTagExportProjection(safe, format, history.length, matched.length, Date.now())
    const plan = Object.freeze({ history, format, retained: history.length, matched: matched.length, selected: safe.length,
      ids: Object.freeze(safe.map(row => row.id)), payload, characters: payload.length,
      summary: Object.freeze(summarizeQueueTagExportRequests(safe)),
      groups: Object.freeze(groupQueueTagExportRequests(safe).map(row => Object.freeze(row))) })
    selectedExportPlans.set(plan, { history, fingerprint: JSON.stringify(history), filter: JSON.stringify(filter), planPayload: plan.payload })
    return plan
  } catch { return null }
}
export function currentQueueTagSelectedExport(history: readonly QueueTagExportRecord[], filter: QueueTagExportFilter,
  ids: readonly number[], format: 'json' | 'csv' | 'markdown', plan: QueueTagSelectedExportPlan): boolean {
  const captured = plan && selectedExportPlans.get(plan)
  if (!captured || captured.history !== history || format !== plan.format || captured.planPayload !== plan.payload || !Array.isArray(ids) ||
    ids.length !== plan.ids.length || new Set(ids).size !== ids.length || ids.some(id => !plan.ids.includes(id))) return false
  try {
    validateQueueTagExportHistory(history)
    return validQueueTagExportFilter(filter) && captured.fingerprint === JSON.stringify(history) &&
      captured.filter === JSON.stringify(filter)
  } catch { return false }
}

/** Selection changes only comparison endpoints; sorting never reorders canonical
 * history, and missing/duplicate selections never broaden to other snapshots. */
export function selectQueueTagComparison(history: readonly QueueTagSnapshot[], times: readonly number[]) {
  validateSnapshotSeries(history)
  if (!Array.isArray(times) || times.length !== 2 || times.some(at => !Number.isSafeInteger(at)) || times[0] === times[1]) return null
  const selected = history.filter(row => times.includes(row.at))
  return selected.length === 2 ? { from: selected[0]!.at, to: selected[1]!.at } : null
}
export interface QueueTagComparisonPlan {
  history: readonly QueueTagSnapshot[]
  from: number
  to: number
}
const queueTagComparisonPlans = new WeakMap<object, { times: readonly number[]; endpoints: readonly QueueTagSnapshot[] }>()
export function planQueueTagComparison(history: readonly QueueTagSnapshot[], times: readonly number[]): QueueTagComparisonPlan | null {
  const selected = selectQueueTagComparison(history, times)
  if (!selected) return null
  const endpoints = Object.freeze([history.find(row => row.at === selected.from)!, history.find(row => row.at === selected.to)!])
  const plan = Object.freeze({ history, ...selected })
  queueTagComparisonPlans.set(plan, { times: Object.freeze([...times]), endpoints })
  return plan
}
export function applyQueueTagComparison(history: readonly QueueTagSnapshot[], plan: QueueTagComparisonPlan): { from: number; to: number } | null {
  const captured = plan.history === history ? queueTagComparisonPlans.get(plan) : undefined
  const selected = captured ? selectQueueTagComparison(history, captured.times) : null
  if (!selected || selected.from !== plan.from || selected.to !== plan.to ||
    history.find(row => row.at === selected.from) !== captured!.endpoints[0] ||
    history.find(row => row.at === selected.to) !== captured!.endpoints[1]) return null
  return selected
}

export interface QueueTagSnapshotRemoval {
  history: readonly QueueTagSnapshot[]
  removed: readonly number[]
  remaining: readonly QueueTagSnapshot[]
}
const queueTagRemovalPlans = new WeakMap<object, readonly number[]>()
/** An immutable history identity, not a row number which can change after eviction. */
export function planQueueTagSnapshotRemoval(history: readonly QueueTagSnapshot[], times: readonly number[]): QueueTagSnapshotRemoval | null {
  validateSnapshotSeries(history)
  if (!times.length || times.length > queueTagSnapshotLimit || new Set(times).size !== times.length ||
    times.some(at => !history.some(snapshot => snapshot.at === at))) return null
  const removed = Object.freeze([...times])
  const plan = Object.freeze({ history, removed, remaining: Object.freeze(history.filter(snapshot => !removed.includes(snapshot.at))) })
  queueTagRemovalPlans.set(plan, removed)
  return plan
}
export function applyQueueTagSnapshotRemoval(history: readonly QueueTagSnapshot[], plan: QueueTagSnapshotRemoval): QueueTagSnapshot[] | null {
  if (plan.history !== history || queueTagRemovalPlans.get(plan) !== plan.removed) return null
  const verified = planQueueTagSnapshotRemoval(history, plan.removed)
  return verified ? [...verified.remaining] : null
}

/** All retained manual observations or one selected personal label, never interpolated.
 * Projection is explicit so extra fields on a snapshot cannot become export data. */
export function encodeQueueTagSnapshotSeries(history: readonly QueueTagSnapshot[], format: 'json' | 'csv', tag = ''): string {
  validateSnapshotSeries(history)
  if (!history.length || !['json', 'csv'].includes(format) || typeof tag !== 'string' ||
    (tag && !history.some(snapshot => snapshot.rows.some(row => row.tag === tag)))) throw new Error('scope')
  const snapshots = history.map(snapshot => ({
    at: snapshot.at, total: snapshot.total, untagged: snapshot.untagged, tagged: snapshot.tagged,
    multiple: snapshot.multiple, assignments: snapshot.assignments,
    rows: tag ? [[tag, snapshot.rows.find(row => row.tag === tag)?.count ?? 0]]
      : snapshot.rows.map(row => [row.tag, row.count]),
  }))
  const raw = format === 'json' ? JSON.stringify({
    format: 'tangwz-reading-queue-tag-series', version: 1, scope: tag ? 'tag' : 'all', tag, snapshots,
  }) : [
    ['范围', tag ? '单个个人标签轨迹' : '全部保留的手动快照'],
    ['个人标签范围', tag],
    ['记录类型', '时点序号', '记录时间', '总篇数', '未标记', '已标记', '多标签', '标签关联次数', '个人标签', '标签篇数'],
    ...snapshots.flatMap((snapshot, index) => [
      ['汇总', index + 1, new Date(snapshot.at).toISOString(), snapshot.total, snapshot.untagged, snapshot.tagged, snapshot.multiple, snapshot.assignments, '', ''],
      ...snapshot.rows.map(row => ['标签', index + 1, new Date(snapshot.at).toISOString(), '', '', '', '', '', row[0]!, row[1]!]),
    ]),
  ].map(row => row.map(trendCsvCell).join(',')).join('\n') + '\n'
  if (raw.length > queueTagTrendExportLimit) throw new Error('size')
  return raw
}
