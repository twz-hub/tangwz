import { decodeQueue, encodeQueue, queueTagStatistics, type QueueItem } from './blog-reading-queue.ts'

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
