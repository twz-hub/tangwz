import { decodeQueue, encodeQueue, queueLimit, queueTagLimit, queueTags, queueTagStatistics, type QueueItem } from './blog-reading-queue.ts'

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

function trendExportPayload(before: QueueTagSnapshot, after: QueueTagSnapshot, changedOnly: boolean): QueueTagTrendExport {
  const comparison = compareQueueTagSnapshots(before, after)
  if (!comparison) throw new Error('time order')
  const rows = (changedOnly ? comparison.rows.filter(row => row.delta !== 0) : comparison.rows)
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
export function encodeQueueTagTrend(before: QueueTagSnapshot, after: QueueTagSnapshot, changedOnly = false): string {
  const raw = JSON.stringify(trendExportPayload(before, after, changedOnly))
  if (raw.length > queueTagTrendExportLimit) throw new Error('size')
  return raw
}

function trendCsvCell(value: string | number): string {
  const raw = String(value)
  const safe = typeof value === 'string' && /^[\s]*[=+@-]/u.test(raw) ? `'${raw}` : raw
  return /[",\n\r]/u.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

/** CSV has the same aggregate-only boundary and is safe to open in spreadsheet apps. */
export function encodeQueueTagTrendCsv(before: QueueTagSnapshot, after: QueueTagSnapshot, changedOnly = false): string {
  const payload = trendExportPayload(before, after, changedOnly)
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
