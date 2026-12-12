import type { GuestbookMessage } from './api'

export interface GroupedGuestbookReplies {
  topLevel: GuestbookMessage[]
  repliesByParent: Record<number, GuestbookMessage[]>
}

/**
 * 将留言列表按 parent_id 分组为顶层留言与楼中楼回复。
 * - 若 parent_id 缺失、无效或指向不存在的留言（孤儿回复），回退为顶层留言，避免丢失内容。
 * - 多层回复（回复某条回复）会沿着父链归并到所属顶层留言下，防止循环引用。
 * - 同一顶层留言下的回复按时间正序（created_at ASC, id ASC）排列。
 */
export function groupGuestbookReplies(messages: GuestbookMessage[]): GroupedGuestbookReplies {
  const byId = new Map<number, GuestbookMessage>()
  for (const msg of messages) {
    byId.set(msg.id, msg)
  }

  const rootCache = new Map<number, number | null>()

  function resolveRootId(msg: GuestbookMessage): number | null {
    if (typeof msg.parent_id !== 'number' || msg.parent_id <= 0 || msg.parent_id === msg.id) {
      return null
    }
    if (rootCache.has(msg.id)) return rootCache.get(msg.id) ?? null

    const visited = new Set<number>([msg.id])
    let current: GuestbookMessage | undefined = byId.get(msg.parent_id)
    if (!current) {
      rootCache.set(msg.id, null)
      return null
    }

    while (
      current &&
      typeof current.parent_id === 'number' &&
      current.parent_id > 0 &&
      !visited.has(current.parent_id)
    ) {
      visited.add(current.id)
      const parent = byId.get(current.parent_id)
      if (!parent) break
      current = parent
    }

    const rootId = current ? current.id : null
    rootCache.set(msg.id, rootId)
    return rootId
  }

  const topLevel: GuestbookMessage[] = []
  const repliesByParent: Record<number, GuestbookMessage[]> = {}

  for (const msg of messages) {
    const rootId = resolveRootId(msg)
    if (rootId === null) {
      topLevel.push(msg)
    } else {
      if (!repliesByParent[rootId]) repliesByParent[rootId] = []
      repliesByParent[rootId].push(msg)
    }
  }

  for (const list of Object.values(repliesByParent)) {
    list.sort((a, b) => a.created_at - b.created_at || a.id - b.id)
  }

  return { topLevel, repliesByParent }
}

export function getRepliesFor(
  repliesByParent: Record<number, GuestbookMessage[]>,
  parentId: number,
): GuestbookMessage[] {
  return repliesByParent[parentId] ?? []
}

export function countRepliesFor(
  repliesByParent: Record<number, GuestbookMessage[]>,
  parentId: number,
): number {
  return repliesByParent[parentId]?.length ?? 0
}
