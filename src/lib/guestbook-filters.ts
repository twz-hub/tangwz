export interface GuestbookFilterMessage {
  id: number
  nickname: string
  content: string
  created_at: number
  parent_id?: number | null
}

export function selectVisibleGuestbookThreads<T extends GuestbookFilterMessage>(
  grouped: { topLevel: readonly T[]; repliesByParent: Readonly<Record<number, readonly T[]>> },
  isVisible: (message: T) => boolean,
): { topLevel: T[]; repliesByParent: Record<number, T[]>; messages: T[] } {
  const topLevel = grouped.topLevel.filter(isVisible)
  const repliesByParent: Record<number, T[]> = {}
  const messages: T[] = []

  for (const root of topLevel) {
    const replies = grouped.repliesByParent[root.id] ?? []
    const byId = new Map(replies.map((reply) => [reply.id, reply]))
    const visibility = new Map<number, boolean>([[root.id, true]])
    const visiting = new Set<number>()
    const individuallyVisible = new Set(replies.filter(isVisible).map((reply) => reply.id))

    function hasVisibleParents(reply: T): boolean {
      if (visibility.has(reply.id)) return visibility.get(reply.id)!
      if (!individuallyVisible.has(reply.id) || visiting.has(reply.id)) return false
      visiting.add(reply.id)
      const parentId = reply.parent_id
      const parent = typeof parentId === 'number' ? byId.get(parentId) : undefined
      const visible = parentId === root.id || (parent !== undefined && hasVisibleParents(parent))
      visiting.delete(reply.id)
      visibility.set(reply.id, visible)
      return visible
    }

    const visibleReplies = replies.filter(hasVisibleParents)
    repliesByParent[root.id] = visibleReplies
    messages.push(root, ...visibleReplies)
  }
  return { topLevel, repliesByParent, messages }
}
