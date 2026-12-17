import type { HubDataSnapshotInput } from './hubDataCards.ts'

export type HubPublicSourceState = 'pending' | 'ready' | 'failed'
export interface HubPublicTrendDay { date: string; posts: number; guestbook: number }
export interface HubPublicTrendComparison { current: number; previous: number; delta: number; percent: number | null }

function localDayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

/** Loaded public timestamp samples only. Never replace an empty series with demo points. */
export function buildHubPublicTrends(input: Pick<HubDataSnapshotInput, 'posts' | 'guestbook'>, days: 7 | 14 | 30, nowMs: number) {
  const now = new Date(nowMs)
  if (!Number.isFinite(nowMs) || !Number.isFinite(now.getTime()) || ![7, 14, 30].includes(days)) throw new Error('Invalid trend window')
  const rows: HubPublicTrendDay[] = []
  const allDays = new Map<string, HubPublicTrendDay>()
  for (let offset = days * 2 - 1; offset >= 0; offset--) {
    const date = localDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset))
    const row = { date, posts: 0, guestbook: 0 }
    allDays.set(date, row)
    if (offset < days) rows.push(row)
  }
  const excluded = { posts: 0, guestbook: 0 }
  const seenPosts = new Set<string>(), seenMessages = new Set<number>()
  for (const post of input.posts ?? []) {
    if (seenPosts.has(post.slug)) continue
    seenPosts.add(post.slug)
    if (!Number.isFinite(post.created_at) || post.created_at < 0 || post.created_at > nowMs) { excluded.posts++; continue }
    const row = allDays.get(localDayKey(new Date(post.created_at)))
    if (row) row.posts++
  }
  for (const message of input.guestbook ?? []) {
    if (seenMessages.has(message.id)) continue
    seenMessages.add(message.id)
    if (!Number.isFinite(message.created_at) || message.created_at < 0 || message.created_at > nowMs) { excluded.guestbook++; continue }
    const row = allDays.get(localDayKey(new Date(message.created_at)))
    if (row) row.guestbook++
  }
  const comparisons = {} as Record<'posts' | 'guestbook', HubPublicTrendComparison>
  for (const source of ['posts', 'guestbook'] as const) {
    const current = rows.reduce((sum, row) => sum + row[source], 0)
    const previous = [...allDays.values()].slice(0, days).reduce((sum, row) => sum + row[source], 0)
    comparisons[source] = { current, previous, delta: current - previous,
      percent: previous > 0 ? Math.round((current - previous) / previous * 100) : null }
  }
  return { rows, comparisons, excluded, previousStart: [...allDays.keys()][0]!, previousEnd: [...allDays.keys()][days - 1]! }
}
