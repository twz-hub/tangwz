import type { GuestbookMessage } from '@/lib/api'

export interface GuestbookReactionEntry {
  count: number
  reacted: boolean
}

export type GuestbookReactionMap = Record<string, Record<string, GuestbookReactionEntry>>

export interface HotGuestbookItem {
  message: GuestbookMessage
  rank: number
  score: number
  reactionCount: number
  isPinned: boolean
}

export interface RankHotGuestbookOptions {
  reactions?: GuestbookReactionMap
  pinnedIds?: Iterable<number>
  nowMs?: number
  limit?: number
}

const DAY_MS = 86_400_000

export function countMessageReactions(reactions: GuestbookReactionMap | undefined, messageId: number): number {
  if (!reactions) return 0
  const entries = reactions[String(messageId)]
  if (!entries) return 0
  let total = 0
  for (const entry of Object.values(entries)) {
    if (entry && typeof entry.count === 'number' && entry.count > 0) {
      total += entry.count
    }
  }
  return total
}

export function scoreGuestbookMessage(
  message: GuestbookMessage,
  options: Omit<RankHotGuestbookOptions, 'limit'> = {},
): { score: number; reactionCount: number; isPinned: boolean } {
  const reactions = options.reactions
  const pinnedSet = options.pinnedIds instanceof Set
    ? options.pinnedIds
    : new Set(options.pinnedIds ?? [])
  const nowMs = options.nowMs ?? Date.now()

  const reactionCount = countMessageReactions(reactions, message.id)
  const isPinned = pinnedSet.has(message.id)
  const contentLength = message.content.trim().length
  const ageDays = Math.max(0, (nowMs - message.created_at) / DAY_MS)

  const reactionScore = reactionCount * 10
  const pinBonus = isPinned ? 25 : 0
  const lengthBonus = Math.min(12, Math.floor(contentLength / 20))
  const recencyBonus = Math.max(0, 8 - Math.floor(ageDays / 7))

  return {
    score: reactionScore + pinBonus + lengthBonus + recencyBonus,
    reactionCount,
    isPinned,
  }
}

export function rankHotGuestbookMessages(
  messages: readonly GuestbookMessage[],
  options: RankHotGuestbookOptions = {},
): HotGuestbookItem[] {
  const pinnedSet = options.pinnedIds instanceof Set
    ? options.pinnedIds
    : new Set(options.pinnedIds ?? [])
  const nowMs = options.nowMs ?? Date.now()
  const limit = options.limit ?? 5

  if (limit <= 0 || messages.length === 0) return []

  const scored = messages.map((message) => {
    const { score, reactionCount, isPinned } = scoreGuestbookMessage(message, {
      reactions: options.reactions,
      pinnedIds: pinnedSet,
      nowMs,
    })
    return { message, score, reactionCount, isPinned }
  })

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    if (b.reactionCount !== a.reactionCount) return b.reactionCount - a.reactionCount
    if (b.message.created_at !== a.message.created_at) return b.message.created_at - a.message.created_at
    return b.message.id - a.message.id
  })

  return scored.slice(0, limit).map((item, index) => ({
    ...item,
    rank: index + 1,
  }))
}
