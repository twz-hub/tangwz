import type { GuestbookMessage } from './api'

export type ThreadSortMode = 'oldest' | 'newest' | 'author_first' | 'most_replies'

export interface GuestbookReplyMeta {
  message: GuestbookMessage
  rootId: number
  parentId: number
  replyToNickname: string | null
  replyToContentExcerpt: string | null
  depth: number
  floorNumber: number
  children: GuestbookReplyMeta[]
}

export interface FlattenedGuestbookReply extends GuestbookReplyMeta {
  visualDepth: number
  isCollapsedBranch: boolean
  hiddenDescendantCount: number
}

export interface FlattenThreadOptions {
  sort?: ThreadSortMode
  filterAuthor?: string | null
  collapseIds?: ReadonlySet<number>
  maxVisualDepth?: number
  rootAuthor?: string | null
  onlyOpReplies?: boolean
  onlyBookmarkedIds?: ReadonlySet<number> | null
  searchQuery?: string
}

export interface ThreadSummary {
  rootId: number
  totalReplies: number
  maxDepth: number
  participantCount: number
  participants: string[]
  latestReplyAt: number | null
  hasSubThreads: boolean
}

export interface ThreadDialoguePair {
  pairKey: string
  authorA: string
  authorB: string
  exchanges: number
}

export interface ThreadAnalyticsReport {
  rootId: number
  rootAuthor: string
  totalReplies: number
  opReplyCount: number
  opResponseRatePct: number
  avgReplyIntervalMinutes: number
  heatScore: number
  hotBranchRootId: number | null
  hotBranchReplyCount: number
  mentions: string[]
  dialoguePairs: ThreadDialoguePair[]
}

export interface ReplyTargetContext {
  target: GuestbookMessage
  root: GuestbookMessage
  chain: GuestbookMessage[]
}

export interface GroupedGuestbookReplies {
  topLevel: GuestbookMessage[]
  repliesByParent: Record<number, GuestbookMessage[]>
  threadTreesByRoot?: Record<number, GuestbookReplyMeta[]>
  summariesByRoot?: Record<number, ThreadSummary>
}

const DEFAULT_EXCERPT_LIMIT = 36
const DEFAULT_MAX_DEPTH = 12
const DEFAULT_MAX_VISUAL_DEPTH = 3

function normalizeNickname(raw: string | undefined | null): string {
  const trimmed = (raw ?? '').trim()
  return trimmed || '匿名'
}

function buildContentExcerpt(raw: string | undefined | null, maxLen = DEFAULT_EXCERPT_LIMIT): string | null {
  const cleaned = (raw ?? '').replace(/\s+/g, ' ').trim()
  if (!cleaned) return null
  const chars = Array.from(cleaned)
  if (chars.length <= maxLen) return cleaned
  return `${chars.slice(0, maxLen).join('')}…`
}

function compareChronological(a: GuestbookMessage, b: GuestbookMessage): number {
  return a.created_at - b.created_at || a.id - b.id
}

function resolveThreadStructure(messages: readonly GuestbookMessage[]): {
  byId: Map<number, GuestbookMessage>
  resolveRootId: (msg: GuestbookMessage) => number | null
  resolveDepthAndParent: (msg: GuestbookMessage, rootId: number) => { parentId: number; depth: number }
} {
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

  function resolveDepthAndParent(
    msg: GuestbookMessage,
    rootId: number,
  ): { parentId: number; depth: number } {
    const rawParentId =
      typeof msg.parent_id === 'number' && msg.parent_id > 0 && msg.parent_id !== msg.id && byId.has(msg.parent_id)
        ? msg.parent_id
        : rootId

    let depth = 1
    const visited = new Set<number>([msg.id])
    let cursor = byId.get(rawParentId)

    while (cursor && cursor.id !== rootId && depth < DEFAULT_MAX_DEPTH) {
      if (visited.has(cursor.id)) break
      visited.add(cursor.id)
      if (typeof cursor.parent_id !== 'number' || cursor.parent_id <= 0 || cursor.parent_id === cursor.id) {
        break
      }
      const nextParent = byId.get(cursor.parent_id)
      if (!nextParent) break
      depth += 1
      cursor = nextParent
    }

    return { parentId: rawParentId, depth }
  }

  return { byId, resolveRootId, resolveDepthAndParent }
}

/**
 * 构建指定顶层留言下的树形回复结构，同时计算每个节点的 depth、floorNumber、replyToNickname、replyToContentExcerpt 与 children。
 */
export function buildGuestbookThreadTree(
  messages: readonly GuestbookMessage[],
  rootId: number,
): GuestbookReplyMeta[] {
  const { byId, resolveRootId, resolveDepthAndParent } = resolveThreadStructure(messages)
  const threadMessages: GuestbookMessage[] = []

  for (const msg of messages) {
    if (msg.id === rootId) continue
    if (resolveRootId(msg) === rootId) {
      threadMessages.push(msg)
    }
  }

  threadMessages.sort(compareChronological)

  const nodeMap = new Map<number, GuestbookReplyMeta>()

  for (let i = 0; i < threadMessages.length; i++) {
    const msg = threadMessages[i]!
    const { parentId, depth } = resolveDepthAndParent(msg, rootId)
    const parentMsg = byId.get(parentId) ?? byId.get(rootId)
    const replyToNickname = parentMsg ? normalizeNickname(parentMsg.nickname) : null
    const replyToContentExcerpt = parentMsg ? buildContentExcerpt(parentMsg.content) : null

    nodeMap.set(msg.id, {
      message: msg,
      rootId,
      parentId,
      replyToNickname,
      replyToContentExcerpt,
      depth,
      floorNumber: i + 1,
      children: [],
    })
  }

  const roots: GuestbookReplyMeta[] = []
  for (const msg of threadMessages) {
    const node = nodeMap.get(msg.id)!
    const parentNode = node.parentId !== rootId ? nodeMap.get(node.parentId) : undefined
    if (parentNode && parentNode.message.id !== node.message.id) {
      parentNode.children.push(node)
    } else {
      roots.push(node)
    }
  }

  return roots
}

function countAllDescendants(node: GuestbookReplyMeta): number {
  let total = 0
  for (const child of node.children) {
    total += 1 + countAllDescendants(child)
  }
  return total
}

function subtreeHasAuthor(node: GuestbookReplyMeta, author: string): boolean {
  if (normalizeNickname(node.message.nickname) === author) return true
  for (const child of node.children) {
    if (subtreeHasAuthor(child, author)) return true
  }
  return false
}

function nodeMatchesSearch(node: GuestbookReplyMeta, queryLower: string): boolean {
  if (!queryLower) return true
  const hay = `${node.message.nickname} ${node.message.content} ${node.replyToNickname ?? ''} #${node.floorNumber}f`.toLowerCase()
  return hay.includes(queryLower)
}

function subtreeMatchesCriteria(
  node: GuestbookReplyMeta,
  predicate: (n: GuestbookReplyMeta) => boolean,
): boolean {
  if (predicate(node)) return true
  for (const child of node.children) {
    if (subtreeMatchesCriteria(child, predicate)) return true
  }
  return false
}

function sortMetaNodes(
  nodes: readonly GuestbookReplyMeta[],
  sortMode: ThreadSortMode,
  rootAuthor: string | null,
): GuestbookReplyMeta[] {
  const copy = [...nodes]
  if (sortMode === 'newest') {
    copy.sort((a, b) => b.message.created_at - a.message.created_at || b.message.id - a.message.id)
    return copy
  }
  if (sortMode === 'most_replies') {
    copy.sort((a, b) => {
      const aDesc = countAllDescendants(a)
      const bDesc = countAllDescendants(b)
      if (bDesc !== aDesc) return bDesc - aDesc
      return compareChronological(a.message, b.message)
    })
    return copy
  }
  if (sortMode === 'author_first') {
    copy.sort((a, b) => {
      const aScore =
        (rootAuthor && normalizeNickname(a.message.nickname) === rootAuthor ? 2 : 0) +
        (a.children.length > 0 ? 1 : 0)
      const bScore =
        (rootAuthor && normalizeNickname(b.message.nickname) === rootAuthor ? 2 : 0) +
        (b.children.length > 0 ? 1 : 0)
      if (bScore !== aScore) return bScore - aScore
      return compareChronological(a.message, b.message)
    })
    return copy
  }
  copy.sort((a, b) => compareChronological(a.message, b.message))
  return copy
}

/**
 * 将楼中楼树按指定排序、作者筛选与分支折叠状态展开为渲染列表。
 */
export function flattenThreadReplies(
  tree: readonly GuestbookReplyMeta[],
  options: FlattenThreadOptions = {},
): Array<GuestbookReplyMeta & { visualDepth: number; isCollapsedBranch: boolean; hiddenDescendantCount: number }> {
  const sortMode: ThreadSortMode = options.sort ?? 'oldest'
  const filterAuthor = options.filterAuthor ? normalizeNickname(options.filterAuthor) : null
  const collapseIds = options.collapseIds ?? new Set<number>()
  const maxVisualDepth = Math.max(1, options.maxVisualDepth ?? DEFAULT_MAX_VISUAL_DEPTH)
  const rootAuthor = options.rootAuthor ? normalizeNickname(options.rootAuthor) : null
  const onlyOpReplies = Boolean(options.onlyOpReplies)
  const onlyBookmarkedIds = options.onlyBookmarkedIds ?? null
  const searchQuery = (options.searchQuery ?? '').trim().toLowerCase()

  const matchesNode = (n: GuestbookReplyMeta): boolean => {
    const nick = normalizeNickname(n.message.nickname)
    if (filterAuthor && nick !== filterAuthor) return false
    if (onlyOpReplies && rootAuthor && nick !== rootAuthor) return false
    if (onlyBookmarkedIds && !onlyBookmarkedIds.has(n.message.id)) return false
    if (searchQuery && !nodeMatchesSearch(n, searchQuery)) return false
    return true
  }

  const hasAnyFilter = Boolean(
    filterAuthor || onlyOpReplies || onlyBookmarkedIds || searchQuery,
  )

  const result: FlattenedGuestbookReply[] = []

  function walk(nodes: readonly GuestbookReplyMeta[]): void {
    const ordered = sortMetaNodes(nodes, sortMode, rootAuthor)
    for (const node of ordered) {
      if (hasAnyFilter) {
        const branchMatches = filterAuthor && !onlyOpReplies && !onlyBookmarkedIds && !searchQuery
          ? subtreeHasAuthor(node, filterAuthor)
          : subtreeMatchesCriteria(node, matchesNode)
        if (!branchMatches) continue
      }

      const selfMatches = !hasAnyFilter || matchesNode(node)
      const isCollapsedBranch = collapseIds.has(node.message.id) && node.children.length > 0
      const hiddenDescendantCount = isCollapsedBranch ? countAllDescendants(node) : 0
      const visualDepth = Math.min(Math.max(1, node.depth), maxVisualDepth)

      if (selfMatches) {
        result.push({
          ...node,
          visualDepth,
          isCollapsedBranch,
          hiddenDescendantCount,
        })
      }

      if (!isCollapsedBranch && node.children.length > 0) {
        walk(node.children)
      }
    }
  }

  walk(tree)
  return result
}

/**
 * 统计指定顶层留言的楼中楼参与人数、最大嵌套深度、参与者名单和最后回复时间。
 */
export function summarizeGuestbookThread(
  messages: readonly GuestbookMessage[],
  rootId: number,
): ThreadSummary {
  const tree = buildGuestbookThreadTree(messages, rootId)
  const rootMsg = messages.find((m) => m.id === rootId)
  const participantSet = new Set<string>()
  if (rootMsg) {
    participantSet.add(normalizeNickname(rootMsg.nickname))
  }

  let totalReplies = 0
  let maxDepth = 0
  let latestReplyAt: number | null = null

  function traverse(nodes: readonly GuestbookReplyMeta[]): void {
    for (const node of nodes) {
      totalReplies += 1
      if (node.depth > maxDepth) maxDepth = node.depth
      if (latestReplyAt === null || node.message.created_at > latestReplyAt) {
        latestReplyAt = node.message.created_at
      }
      participantSet.add(normalizeNickname(node.message.nickname))
      if (node.children.length > 0) {
        traverse(node.children)
      }
    }
  }

  traverse(tree)

  const participants = Array.from(participantSet)
  return {
    rootId,
    totalReplies,
    maxDepth,
    participantCount: participants.length,
    participants,
    latestReplyAt,
    hasSubThreads: maxDepth >= 2,
  }
}

export function extractThreadMentions(text: string): string[] {
  const mentions: string[] = []
  const seen = new Set<string>()
  for (const m of (text || '').matchAll(/@([^\s@:：,，.。!！?？]+)/g)) {
    const name = (m[1] || '').trim()
    if (!name) continue
    const lower = name.toLowerCase()
    if (!seen.has(lower)) {
      seen.add(lower)
      mentions.push(name)
    }
  }
  return mentions
}

/**
 * 三期新增：分析本楼对话活跃度、楼主回应率、往返对话对、热门子分支与平均回复间隔。
 */
export function analyzeThreadConversation(
  messages: readonly GuestbookMessage[],
  rootId: number,
): ThreadAnalyticsReport {
  const rootMsg = messages.find((m) => m.id === rootId)
  const rootAuthor = normalizeNickname(rootMsg?.nickname)
  const tree = buildGuestbookThreadTree(messages, rootId)
  const allNodes = flattenThreadReplies(tree, { sort: 'oldest' })

  let opReplyCount = 0
  let nonOpReplyCount = 0
  const mentionSet = new Set<string>()
  const pairCounts = new Map<string, { authorA: string; authorB: string; exchanges: number }>()
  const timestamps: number[] = rootMsg ? [rootMsg.created_at] : []

  for (const node of allNodes) {
    const author = normalizeNickname(node.message.nickname)
    if (author === rootAuthor) opReplyCount += 1
    else nonOpReplyCount += 1

    timestamps.push(node.message.created_at)
    for (const m of extractThreadMentions(node.message.content)) {
      mentionSet.add(m)
    }

    const parentAuthor = node.replyToNickname ?? rootAuthor
    if (parentAuthor && parentAuthor !== author) {
      const [a, b] = [author, parentAuthor].sort((x, y) => x.localeCompare(y, 'zh-CN'))
      const key = `${a}<->${b}`
      const existing = pairCounts.get(key)
      if (existing) existing.exchanges += 1
      else pairCounts.set(key, { authorA: a!, authorB: b!, exchanges: 1 })
    }
  }

  timestamps.sort((a, b) => a - b)
  let totalDeltaMs = 0
  let deltaCount = 0
  for (let i = 1; i < timestamps.length; i++) {
    const diff = timestamps[i]! - timestamps[i - 1]!
    if (diff >= 0) {
      totalDeltaMs += diff
      deltaCount += 1
    }
  }
  const avgReplyIntervalMinutes =
    deltaCount > 0 ? Math.max(1, Math.round(totalDeltaMs / deltaCount / 60_000)) : 0

  const opResponseRatePct =
    nonOpReplyCount > 0
      ? Math.min(100, Math.round((opReplyCount / nonOpReplyCount) * 100))
      : opReplyCount > 0
        ? 100
        : 0

  let hotBranchRootId: number | null = null
  let hotBranchReplyCount = 0
  for (const topNode of tree) {
    const branchSize = 1 + countAllDescendants(topNode)
    if (branchSize > hotBranchReplyCount) {
      hotBranchReplyCount = branchSize
      hotBranchRootId = topNode.message.id
    }
  }

  const dialoguePairs = [...pairCounts.entries()]
    .map(([pairKey, info]) => ({ pairKey, ...info }))
    .sort((a, b) => b.exchanges - a.exchanges)

  const heatScore =
    allNodes.length * 10 +
    opReplyCount * 6 +
    dialoguePairs.reduce((acc, p) => acc + p.exchanges * 4, 0)

  return {
    rootId,
    rootAuthor,
    totalReplies: allNodes.length,
    opReplyCount,
    opResponseRatePct,
    avgReplyIntervalMinutes,
    heatScore,
    hotBranchRootId,
    hotBranchReplyCount,
    mentions: [...mentionSet],
    dialoguePairs,
  }
}

/**
 * 三期新增：在本楼内搜索关键词、楼层号（如 #2 或 2F）或被提及人。
 */
export function searchThreadReplies(
  tree: readonly GuestbookReplyMeta[],
  query: string,
): FlattenedGuestbookReply[] {
  const q = (query ?? '').trim()
  if (!q) return flattenThreadReplies(tree, { sort: 'oldest' })
  const floorMatch = /^#?(\d+)f?$/i.exec(q)
  const all = flattenThreadReplies(tree, { sort: 'oldest' })
  if (floorMatch) {
    const targetFloor = Number(floorMatch[1])
    return all.filter((n) => n.floorNumber === targetFloor || n.message.id === targetFloor)
  }
  const lower = q.toLowerCase()
  return all.filter((n) => nodeMatchesSearch(n, lower))
}

/**
 * 三期新增：导出本楼完整对话纪要 Markdown。
 */
export function buildThreadMarkdownTranscript(
  messages: readonly GuestbookMessage[],
  rootId: number,
  formatTime?: (ts: number) => string,
): string {
  const rootMsg = messages.find((m) => m.id === rootId)
  if (!rootMsg) return ''
  const fmt =
    formatTime ??
    ((ts: number) => {
      const d = new Date(ts)
      return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 16).replace('T', ' ')
    })
  const rootAuthor = normalizeNickname(rootMsg.nickname)
  const tree = buildGuestbookThreadTree(messages, rootId)
  const flat = flattenThreadReplies(tree, { sort: 'oldest', rootAuthor })
  const analytics = analyzeThreadConversation(messages, rootId)

  const lines: string[] = [
    `# 留言楼中楼对话纪要 (#${rootMsg.id})`,
    '',
    `> **楼主 ${rootAuthor}**（${fmt(rootMsg.created_at)}）：${rootMsg.content.trim()}`,
    '',
    `- **总回复**：${analytics.totalReplies} 条 · **楼主回应率**：${analytics.opResponseRatePct}% · **热度**：${analytics.heatScore}`,
    '',
    '## 楼层明细',
  ]

  for (const node of flat) {
    const indent = '  '.repeat(Math.max(0, node.depth - 1))
    const author = normalizeNickname(node.message.nickname)
    const opTag = author === rootAuthor ? ' `[楼主]`' : ''
    const replyTo = node.depth >= 2 && node.replyToNickname ? ` 回复 @${node.replyToNickname}` : ''
    lines.push(
      `${indent}- **#${node.floorNumber}F ${author}**${opTag}${replyTo} (${fmt(node.message.created_at)})：${node.message.content.trim()}`,
    )
  }

  return lines.join('\n')
}

/**
 * 给定任意一条留言 ID，回溯其从顶层主帖到当前楼层的完整对话上下文链。
 */
export function extractReplyTargetContext(
  messages: readonly GuestbookMessage[],
  targetId: number,
): ReplyTargetContext | null {
  const { byId } = resolveThreadStructure(messages)
  const target = byId.get(targetId)
  if (!target) return null

  const chainReversed: GuestbookMessage[] = [target]
  const visited = new Set<number>([target.id])
  let current: GuestbookMessage = target

  while (
    typeof current.parent_id === 'number' &&
    current.parent_id > 0 &&
    current.parent_id !== current.id &&
    !visited.has(current.parent_id)
  ) {
    const parent = byId.get(current.parent_id)
    if (!parent) break
    visited.add(parent.id)
    chainReversed.push(parent)
    current = parent
  }

  const chain = chainReversed.reverse()
  const root = chain[0]!
  return {
    target,
    root,
    chain,
  }
}

/**
 * 将留言列表按 parent_id 分组为顶层留言与楼中楼回复。
 * - 若 parent_id 缺失、无效或指向不存在的留言（孤儿回复），回退为顶层留言，避免丢失内容。
 * - 多层回复（回复某条回复）会沿着父链归并到所属顶层留言下，防止循环引用。
 * - 同一顶层留言下的回复按时间正序（created_at ASC, id ASC）排列。
 */
export function groupGuestbookReplies(messages: GuestbookMessage[]): GroupedGuestbookReplies {
  const { resolveRootId } = resolveThreadStructure(messages)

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
    list.sort(compareChronological)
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

export type GuestbookFilterMode =
  | 'all'
  | 'pinned'
  | 'reacted'
  | 'recent'
  | 'with-replies'
  | 'with-stickers'

const STICKER_TOKEN_RE = /\[(?:抱抱|比心|贴贴|摸头|加油|干杯|撒花|好运|打卡|收到|喝茶|晚安|害羞|期待)\]/

export function hasGuestbookSticker(text: string): boolean {
  return STICKER_TOKEN_RE.test(text)
}

export interface ApplyGuestbookFiltersOptions {
  query?: string
  author?: string | null
  mode?: GuestbookFilterMode
  sortOrder?: 'newest' | 'oldest'
  nowMs?: number
  isPinned?: (id: number) => boolean
  hasReactions?: (id: number) => boolean
  repliesFor?: (id: number) => GuestbookMessage[]
}

export function applyGuestbookFilters(
  messages: readonly GuestbookMessage[],
  options: ApplyGuestbookFiltersOptions = {},
): GuestbookMessage[] {
  const q = (options.query ?? '').trim().toLowerCase()
  const author = options.author ?? null
  const mode = options.mode ?? 'all'
  const sortOrder = options.sortOrder ?? 'newest'
  const nowMs = options.nowMs ?? Date.now()
  const isPinned = options.isPinned ?? (() => false)
  const hasReactions = options.hasReactions ?? (() => false)
  const repliesFor = options.repliesFor ?? (() => [])

  let base = [...messages]
  if (author) {
    base = base.filter((m) => (m.nickname.trim() || '匿名') === author)
  }
  if (q) {
    base = base.filter((m) => {
      if (m.content.toLowerCase().includes(q) || m.nickname.toLowerCase().includes(q)) return true
      return repliesFor(m.id).some(
        (r) => r.content.toLowerCase().includes(q) || r.nickname.toLowerCase().includes(q),
      )
    })
  }
  if (mode === 'pinned') {
    base = base.filter((m) => isPinned(m.id))
  } else if (mode === 'reacted') {
    base = base.filter((m) => hasReactions(m.id))
  } else if (mode === 'recent') {
    const cutoff = nowMs - 7 * 86_400_000
    base = base.filter((m) => m.created_at >= cutoff)
  } else if (mode === 'with-replies') {
    base = base.filter((m) => repliesFor(m.id).length > 0)
  } else if (mode === 'with-stickers') {
    base = base.filter(
      (m) =>
        hasGuestbookSticker(m.content) ||
        repliesFor(m.id).some((r) => hasGuestbookSticker(r.content)),
    )
  }
  return sortOrder === 'newest' ? base : [...base].reverse()
}

// --- 留言楼中楼四期 (Guestbook Nested v4) ---

export interface ThreadParticipantStat {
  nickname: string
  replyCount: number
  isOp: boolean
  firstReplyAt: number
  lastReplyAt: number
}

/**
 * 收集深度 >= minDepth 且拥有子回复的分支节点 ID，用于一键折叠深层分支。
 */
export function collapseAllDeepBranches(
  tree: readonly GuestbookReplyMeta[],
  minDepth = 1,
): Set<number> {
  const collapsed = new Set<number>()
  function walk(nodes: readonly GuestbookReplyMeta[]): void {
    for (const node of nodes) {
      if (node.children.length > 0 && node.depth >= minDepth) {
        collapsed.add(node.message.id)
      }
      if (node.children.length > 0) {
        walk(node.children)
      }
    }
  }
  walk(tree)
  return collapsed
}

/**
 * 返回空集合以展开全部分支。
 */
export function expandAllBranches(): Set<number> {
  return new Set<number>()
}

/**
 * 切换单个分支节点的折叠状态，返回新的 Set。
 */
export function toggleBranchId(current: ReadonlySet<number>, targetId: number): Set<number> {
  const next = new Set(current)
  if (next.has(targetId)) {
    next.delete(targetId)
  } else {
    next.add(targetId)
  }
  return next
}

/**
 * 格式化 @提及 前缀。
 */
export function formatMentionPrefix(nickname: string | undefined | null): string {
  return `@${normalizeNickname(nickname)} `
}

/**
 * 格式化引用回复片段，如 `@Tangwz 「谢谢夸奖…」`。
 */
export function formatQuoteReplySnippet(
  message: Pick<GuestbookMessage, 'nickname' | 'content'>,
  maxLen = 28,
): string {
  const name = normalizeNickname(message.nickname)
  const excerpt = buildContentExcerpt(message.content, maxLen)
  return excerpt ? `@${name} 「${excerpt}」` : `@${name}`
}

/**
 * 统计指定楼中楼主题下的参与者分布（按回复数降序、首次回复时间升序）。
 */
export function summarizeThreadParticipants(
  messages: readonly GuestbookMessage[],
  rootId: number,
): ThreadParticipantStat[] {
  const { byId, resolveRootId } = resolveThreadStructure(messages)
  const rootMsg = byId.get(rootId)
  const rootAuthor = rootMsg ? normalizeNickname(rootMsg.nickname) : null
  const statsMap = new Map<string, ThreadParticipantStat>()

  for (const msg of messages) {
    if (msg.id === rootId) continue
    if (resolveRootId(msg) !== rootId) continue
    const nickname = normalizeNickname(msg.nickname)
    const existing = statsMap.get(nickname)
    if (existing) {
      existing.replyCount += 1
      if (msg.created_at < existing.firstReplyAt) existing.firstReplyAt = msg.created_at
      if (msg.created_at > existing.lastReplyAt) existing.lastReplyAt = msg.created_at
    } else {
      statsMap.set(nickname, {
        nickname,
        replyCount: 1,
        isOp: rootAuthor !== null && nickname === rootAuthor,
        firstReplyAt: msg.created_at,
        lastReplyAt: msg.created_at,
      })
    }
  }

  return Array.from(statsMap.values()).sort(
    (a, b) => b.replyCount - a.replyCount || a.firstReplyAt - b.firstReplyAt,
  )
}

// --- 留言楼中楼五期 (Guestbook Nested v5) ---

export type ThreadActivityLevel = 'quiet' | 'warm' | 'hot'

export interface ThreadActivityBadge {
  level: ThreadActivityLevel
  label: string
}

/**
 * 根据楼中楼对话分析结果计算活跃度徽章等级。
 */
export function computeThreadActivityBadge(
  analytics: Pick<ThreadAnalyticsReport, 'heatScore' | 'totalReplies'>,
): ThreadActivityBadge {
  if (analytics.heatScore >= 80 || analytics.totalReplies >= 6) {
    return { level: 'hot', label: '🔥 热议中' }
  }
  if (analytics.heatScore >= 30 || analytics.totalReplies >= 3) {
    return { level: 'warm', label: '✨ 活跃' }
  }
  return { level: 'quiet', label: '💬 讨论' }
}

export interface NodeMentionChainInfo {
  isOp: boolean
  isReplyToOp: boolean
  mentions: string[]
}

/**
 * 提取单个楼层节点的楼主身份、是否回复楼主及正文 @提及列表。
 */
export function extractNodeMentionChain(
  node: Pick<GuestbookReplyMeta, 'message' | 'replyToNickname'>,
  rootAuthor: string,
): NodeMentionChainInfo {
  const normalizedRoot = normalizeNickname(rootAuthor)
  const author = normalizeNickname(node.message.nickname)
  return {
    isOp: author === normalizedRoot,
    isReplyToOp: Boolean(node.replyToNickname && normalizeNickname(node.replyToNickname) === normalizedRoot),
    mentions: extractThreadMentions(node.message.content),
  }
}

/**
 * 生成单行楼中楼智能摘要，用于工具栏提示或紧凑视图。
 */
export function buildSmartThreadDigest(
  messages: readonly GuestbookMessage[],
  rootId: number,
): string {
  const summary = summarizeGuestbookThread(messages, rootId)
  if (summary.totalReplies === 0) return '暂无回复'
  const analytics = analyzeThreadConversation(messages, rootId)
  const parts = [
    `${summary.participantCount} 人参与`,
    `${summary.totalReplies} 条回复`,
    `最高 L${summary.maxDepth}`,
  ]
  if (analytics.opReplyCount > 0) {
    parts.push(`楼主回应 ${analytics.opResponseRatePct}%`)
  }
  return parts.join(' · ')
}

// --- 留言楼中楼六期 (Guestbook Nested v6) ---

export interface ThreadAuthorBadge {
  isOp: boolean
  isReplyToOp: boolean
  isHotBranchRoot: boolean
  isPinnedReply: boolean
  label: string | null
}

/**
 * 解析单个楼层节点的作者徽章（置顶 > 楼主 > 热门分支）。
 */
export function resolveThreadAuthorBadge(
  node: Pick<GuestbookReplyMeta, 'message' | 'replyToNickname'>,
  rootAuthor: string,
  options: { hotBranchRootId?: number | null; pinnedReplyId?: number | null } = {},
): ThreadAuthorBadge {
  const mentionInfo = extractNodeMentionChain(node, rootAuthor)
  const isHotBranchRoot =
    typeof options.hotBranchRootId === 'number' && node.message.id === options.hotBranchRootId
  const isPinnedReply =
    typeof options.pinnedReplyId === 'number' && node.message.id === options.pinnedReplyId

  let label: string | null = null
  if (isPinnedReply) label = '📌 置顶'
  else if (mentionInfo.isOp) label = '楼主'
  else if (isHotBranchRoot) label = '🔥 热门分支'

  return {
    isOp: mentionInfo.isOp,
    isReplyToOp: mentionInfo.isReplyToOp,
    isHotBranchRoot,
    isPinnedReply,
    label,
  }
}

/**
 * 将置顶回复提前到列表首位，其余项保持原有顺序。
 */
export function sortWithPinnedReply<T extends { message: { id: number } }>(
  items: readonly T[],
  pinnedReplyId: number | null,
): T[] {
  if (pinnedReplyId === null) return [...items]
  const pinned: T[] = []
  const rest: T[] = []
  for (const item of items) {
    if (item.message.id === pinnedReplyId) pinned.push(item)
    else rest.push(item)
  }
  return [...pinned, ...rest]
}

/**
 * 生成折叠分支的紧凑提示文案。
 */
export function buildCollapsedThreadPreview(totalReplies: number, hiddenCount: number): string {
  const safeHidden = Math.max(0, hiddenCount)
  const safeTotal = Math.max(safeHidden, totalReplies)
  return `已折叠 ${safeHidden} 条子回复（本楼共 ${safeTotal} 条）`
}

/**
 * 判断分支是否达到自动折叠深度阈值。
 */
export function shouldAutoCollapseBranch(
  node: Pick<GuestbookReplyMeta, 'depth' | 'children'>,
  maxAutoExpandDepth = 2,
): boolean {
  return node.children.length > 0 && node.depth >= maxAutoExpandDepth
}

/**
 * 生成楼层永久锚点 Hash。
 */
export function formatReplyPermalinkHash(rootId: number, replyId: number): string {
  return `#gb-thread-${rootId}-reply-${replyId}`
}

/**
 * 格式化多级对话链的紧凑引用文本。
 */
export function formatReplyChainQuote(
  chain: readonly GuestbookMessage[],
  maxSteps = 3,
): string {
  if (chain.length === 0) return ''
  const limit = Math.max(1, maxSteps)
  const slice = chain.length > limit ? chain.slice(chain.length - limit) : chain
  return slice
    .map((msg) => {
      const name = normalizeNickname(msg.nickname)
      const excerpt = buildContentExcerpt(msg.content, 20) ?? ''
      return `@${name}: ${excerpt}`
    })
    .join(' → ')
}

// --- 留言楼中楼七期 (Guestbook Nested v7) ---

export interface ParsedReplyPermalink {
  rootId: number
  replyId: number
}

/**
 * 解析楼层永久锚点 Hash（与 formatReplyPermalinkHash 配对）。
 */
export function parseReplyPermalinkHash(hash: string): ParsedReplyPermalink | null {
  const match = /^#?gb-thread-(\d+)-reply-(\d+)$/.exec((hash ?? '').trim())
  if (!match) return null
  const rootId = Number(match[1])
  const replyId = Number(match[2])
  if (!Number.isFinite(rootId) || !Number.isFinite(replyId) || rootId <= 0 || replyId <= 0) {
    return null
  }
  return { rootId, replyId }
}

/**
 * 基于深度阈值自动收集需要默认折叠的深层分支 ID 集合。
 */
export function computeAutoCollapsedBranches(
  tree: readonly GuestbookReplyMeta[],
  maxAutoExpandDepth = 2,
): Set<number> {
  const collapsed = new Set<number>()
  function walk(nodes: readonly GuestbookReplyMeta[]): void {
    for (const node of nodes) {
      if (shouldAutoCollapseBranch(node, maxAutoExpandDepth)) {
        collapsed.add(node.message.id)
      }
      if (node.children.length > 0) {
        walk(node.children)
      }
    }
  }
  walk(tree)
  return collapsed
}

/**
 * 生成单条回复的紧凑提及预览文本（如 `#2F @Tangwz → @Lixq：…`）。
 */
export function buildReplyMentionPreview(
  node: Pick<GuestbookReplyMeta, 'message' | 'replyToNickname' | 'floorNumber'>,
  maxLen = 40,
): string {
  const author = normalizeNickname(node.message.nickname)
  const target = node.replyToNickname ? ` → @${normalizeNickname(node.replyToNickname)}` : ''
  const excerpt = buildContentExcerpt(node.message.content, maxLen) ?? ''
  return `#${node.floorNumber}F @${author}${target}${excerpt ? `：${excerpt}` : ''}`
}

/**
 * 统计当前展开列表中可见回复数与因分支折叠而隐藏的后代回复数。
 */
export function countVisibleThreadReplies(
  flattened: readonly FlattenedGuestbookReply[],
): { visible: number; hiddenByCollapse: number } {
  let hiddenByCollapse = 0
  for (const item of flattened) {
    if (item.isCollapsedBranch && item.hiddenDescendantCount > 0) {
      hiddenByCollapse += item.hiddenDescendantCount
    }
  }
  return {
    visible: flattened.length,
    hiddenByCollapse,
  }
}

// --- 留言楼中楼八期 (Guestbook Nested v8) ---

const DEFAULT_RECENT_REPLY_WINDOW_MS = 24 * 60 * 60 * 1000

/**
 * 生成指定顶层留言的分支折叠记忆存储键。
 */
export function buildCollapsedBranchStorageKey(rootId: number): string {
  return `tangwz:gb-thread-collapsed:${rootId}`
}

/**
 * 序列化折叠分支 ID 集合为 JSON 字符串。
 */
export function serializeCollapsedBranchIds(ids: ReadonlySet<number>): string {
  return JSON.stringify(Array.from(ids).filter((id) => Number.isInteger(id) && id > 0))
}

/**
 * 解析持久化的折叠分支 ID 集合，容错处理无效 JSON 或非正整数。
 */
export function parseCollapsedBranchIds(raw: string | null | undefined): Set<number> {
  if (!raw) return new Set<number>()
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return new Set<number>()
    const result = new Set<number>()
    for (const item of parsed) {
      if (typeof item === 'number' && Number.isInteger(item) && item > 0) {
        result.add(item)
      }
    }
    return result
  } catch {
    return new Set<number>()
  }
}

/**
 * 判断回复是否为近期新回复（默认 24 小时内）。
 */
export function isRecentReply(
  createdAt: number,
  nowMs = Date.now(),
  windowMs = DEFAULT_RECENT_REPLY_WINDOW_MS,
): boolean {
  if (!Number.isFinite(createdAt) || createdAt <= 0) return false
  const diff = nowMs - createdAt
  return diff >= 0 && diff <= windowMs
}

/**
 * 在已展开的楼层列表中查找同父节点下的上一个或下一个同级回复 ID。
 */
export function resolveSiblingReplyId(
  flattened: readonly FlattenedGuestbookReply[],
  currentId: number,
  direction: 'prev' | 'next',
): number | null {
  const current = flattened.find((item) => item.message.id === currentId)
  if (!current) return null
  const siblings = flattened.filter((item) => item.parentId === current.parentId)
  const idx = siblings.findIndex((item) => item.message.id === currentId)
  if (idx === -1) return null
  const targetIdx = direction === 'next' ? idx + 1 : idx - 1
  const target = siblings[targetIdx]
  return target ? target.message.id : null
}

// --- 留言楼中楼九期 (Guestbook Nested v9) ---

/**
 * 生成指定顶层留言的最后阅读时间存储键。
 */
export function buildThreadLastReadStorageKey(rootId: number): string {
  return `tangwz:gb-thread-last-read:${rootId}`
}

/**
 * 解析持久化的最后阅读时间戳，无效或缺失时返回 0。
 */
export function parseThreadLastReadAt(raw: string | null | undefined): number {
  if (!raw) return 0
  const num = Number(raw)
  return Number.isFinite(num) && num > 0 ? num : 0
}

/**
 * 判断回复是否为上次阅读后的未读新回复（仅在存在有效 lastReadAt 时生效）。
 */
export function isUnreadReply(createdAt: number, lastReadAt: number): boolean {
  if (!Number.isFinite(createdAt) || createdAt <= 0) return false
  if (!Number.isFinite(lastReadAt) || lastReadAt <= 0) return false
  return createdAt > lastReadAt
}

/**
 * 统计当前展开列表中未读回复的数量。
 */
export function countUnreadReplies(
  flattened: readonly FlattenedGuestbookReply[],
  lastReadAt: number,
): number {
  if (!Number.isFinite(lastReadAt) || lastReadAt <= 0) return 0
  let count = 0
  for (const item of flattened) {
    if (isUnreadReply(item.message.created_at, lastReadAt)) {
      count += 1
    }
  }
  return count
}

/**
 * 查找当前展开列表中第一条未读回复的 ID，用于一键跳转。
 */
export function findFirstUnreadReplyId(
  flattened: readonly FlattenedGuestbookReply[],
  lastReadAt: number,
): number | null {
  if (!Number.isFinite(lastReadAt) || lastReadAt <= 0) return null
  for (const item of flattened) {
    if (isUnreadReply(item.message.created_at, lastReadAt)) {
      return item.message.id
    }
  }
  return null
}

// --- 留言楼中楼十期 (Guestbook Nested v10) ---

/**
 * 查找当前展开列表中最新一条回复的 ID（按 created_at 降序、id 降序），用于一键跳到最新。
 */
export function findMostRecentReplyId(
  flattened: readonly FlattenedGuestbookReply[],
): number | null {
  let latest: FlattenedGuestbookReply | null = null
  for (const item of flattened) {
    if (
      !latest ||
      item.message.created_at > latest.message.created_at ||
      (item.message.created_at === latest.message.created_at && item.message.id > latest.message.id)
    ) {
      latest = item
    }
  }
  return latest ? latest.message.id : null
}

/**
 * 统计当前展开列表中各层级的回复数量分布（如 { 1: 3, 2: 2 }）。
 */
export function countReplyDepthDistribution(
  flattened: readonly FlattenedGuestbookReply[],
): Record<number, number> {
  const dist: Record<number, number> = {}
  for (const item of flattened) {
    dist[item.depth] = (dist[item.depth] ?? 0) + 1
  }
  return dist
}

/**
 * 格式化楼层深度分布的紧凑摘要（如 `L1: 3 · L2: 2`）。
 */
export function formatThreadDepthSummary(
  flattened: readonly FlattenedGuestbookReply[],
): string {
  const dist = countReplyDepthDistribution(flattened)
  const depths = Object.keys(dist)
    .map(Number)
    .sort((a, b) => a - b)
  if (depths.length === 0) return ''
  return depths.map((d) => `L${d}: ${dist[d]}`).join(' · ')
}

// --- 留言楼中楼十一期 (Guestbook Nested v11) ---

export interface CollapsedBranchSummary {
  collapsedBranchCount: number
  hiddenReplyCount: number
  hiddenAuthors: string[]
}

/**
 * 统计当前展开列表中已折叠分支的数量、隐藏回复总数及分支发起者列表。
 */
export function summarizeCollapsedBranches(
  flattened: readonly FlattenedGuestbookReply[],
): CollapsedBranchSummary {
  let collapsedBranchCount = 0
  let hiddenReplyCount = 0
  const seenAuthors = new Set<string>()
  const hiddenAuthors: string[] = []

  for (const item of flattened) {
    if (!item.isCollapsedBranch) continue
    collapsedBranchCount += 1
    hiddenReplyCount += Math.max(0, item.hiddenDescendantCount)
    const author = normalizeNickname(item.message.nickname)
    if (!seenAuthors.has(author)) {
      seenAuthors.add(author)
      hiddenAuthors.push(author)
    }
  }

  return {
    collapsedBranchCount,
    hiddenReplyCount,
    hiddenAuthors,
  }
}

/**
 * 格式化已折叠分支的紧凑摘要（如 `已折叠 2 个分支 · 隐藏 5 条回复`）。
 */
export function formatCollapsedBranchSummary(
  flattened: readonly FlattenedGuestbookReply[],
): string {
  const { collapsedBranchCount, hiddenReplyCount } = summarizeCollapsedBranches(flattened)
  if (collapsedBranchCount === 0 || hiddenReplyCount === 0) return ''
  return `已折叠 ${collapsedBranchCount} 个分支 · 隐藏 ${hiddenReplyCount} 条回复`
}

/**
 * 生成当前展开列表的参与者回复链摘要（按回复数降序取前 N 位，如 `活跃回复：张三(3) · 李四(2)`）。
 */
export function buildParticipantReplyChainDigest(
  flattened: readonly FlattenedGuestbookReply[],
  maxParticipants = 3,
): string {
  if (flattened.length === 0 || maxParticipants <= 0) return ''
  const counts = new Map<string, number>()
  for (const item of flattened) {
    const author = normalizeNickname(item.message.nickname)
    counts.set(author, (counts.get(author) ?? 0) + 1)
  }
  const ranked = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxParticipants)
  if (ranked.length === 0) return ''
  return `活跃回复：${ranked.map(([name, count]) => `${name}(${count})`).join(' · ')}`
}

// --- 留言楼中楼十二期 (Guestbook Nested v12) ---

export interface ThreadMentionSummary {
  nickname: string
  mentionCount: number
}

/**
 * 构建从主楼到目标回复的昵称面包屑（如 `楼主 → Alice → Bob`），超长时保留首尾并折叠中间节点。
 */
export function buildReplyChainBreadcrumb(
  messages: readonly GuestbookMessage[],
  targetId: number,
  maxSteps = 4,
): string {
  if (maxSteps <= 0 || messages.length === 0) return ''
  const byId = new Map<number, GuestbookMessage>()
  for (const msg of messages) {
    byId.set(msg.id, msg)
  }
  const target = byId.get(targetId)
  if (!target) return ''

  const chain: string[] = []
  const visited = new Set<number>()
  let current: GuestbookMessage | undefined = target
  while (current && !visited.has(current.id)) {
    visited.add(current.id)
    chain.push(normalizeNickname(current.nickname))
    if (typeof current.parent_id !== 'number' || current.parent_id <= 0 || current.parent_id === current.id) {
      break
    }
    current = byId.get(current.parent_id)
  }
  chain.reverse()

  if (chain.length <= maxSteps) {
    return chain.join(' → ')
  }
  if (maxSteps === 1) {
    return chain[chain.length - 1]
  }
  const tailCount = maxSteps - 1
  return [chain[0], '…', ...chain.slice(-tailCount)].join(' → ')
}

const MENTION_TOKEN_RE = /@([^\s@:：,，.。!！?？()（）[\]【】]{1,24})/g

/**
 * 统计当前展开列表中被 `@提及` 或直接回复的目标昵称频次，按次数降序返回前 N 位。
 */
export function summarizeThreadMentions(
  flattened: readonly FlattenedGuestbookReply[],
  maxMentions = 5,
): ThreadMentionSummary[] {
  if (flattened.length === 0 || maxMentions <= 0) return []
  const counts = new Map<string, number>()

  for (const item of flattened) {
    const seenInItem = new Set<string>()
    if (item.replyToNickname) {
      const target = normalizeNickname(item.replyToNickname)
      seenInItem.add(target)
    }
    const content = item.message.content ?? ''
    for (const match of content.matchAll(MENTION_TOKEN_RE)) {
      const name = match[1]?.trim()
      if (name) {
        seenInItem.add(name)
      }
    }
    for (const name of seenInItem) {
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, maxMentions)
    .map(([nickname, mentionCount]) => ({ nickname, mentionCount }))
}

/**
 * 格式化当前展开列表的被提及/回复热点摘要（如 `常被提及：@Alice(3) · @Bob(2)`）。
 */
export function formatThreadMentionSummary(
  flattened: readonly FlattenedGuestbookReply[],
  maxMentions = 3,
): string {
  const top = summarizeThreadMentions(flattened, maxMentions)
  if (top.length === 0) return ''
  return `常被提及：${top.map((item) => `@${item.nickname}(${item.mentionCount})`).join(' · ')}`
}

// --- 留言楼中楼十三期 (Guestbook Nested v13) ---

export interface PaginatedFlattenedReplies {
  items: FlattenedGuestbookReply[]
  page: number
  pageSize: number
  totalItems: number
  totalPages: number
  hasMore: boolean
}

export interface ThreadActivitySummary {
  totalReplies: number
  recentReplies: number
  activeAuthors: number
  latestReplyAt: number | null
  isActive: boolean
}

/**
 * 对展开后的楼中楼回复列表进行分页切片，页码与每页条数自动钳制到有效范围。
 */
export function paginateFlattenedReplies(
  flattened: readonly FlattenedGuestbookReply[],
  page = 1,
  pageSize = 20,
): PaginatedFlattenedReplies {
  const safePageSize = Math.max(1, Math.floor(pageSize))
  const totalItems = flattened.length
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize))
  const safePage = Math.min(Math.max(1, Math.floor(page)), totalPages)
  const start = (safePage - 1) * safePageSize
  const items = flattened.slice(start, start + safePageSize)
  return {
    items,
    page: safePage,
    pageSize: safePageSize,
    totalItems,
    totalPages,
    hasMore: safePage < totalPages,
  }
}

/**
 * 统计指定时间窗口内（默认 24 小时）的楼中楼活跃回复数与参与作者数。
 */
export function summarizeThreadActivityWindow(
  flattened: readonly FlattenedGuestbookReply[],
  windowMs = 86_400_000,
  nowMs = Date.now(),
): ThreadActivitySummary {
  const totalReplies = flattened.length
  if (totalReplies === 0) {
    return {
      totalReplies: 0,
      recentReplies: 0,
      activeAuthors: 0,
      latestReplyAt: null,
      isActive: false,
    }
  }

  const cutoff = nowMs - Math.max(0, windowMs)
  let recentReplies = 0
  let latestReplyAt: number | null = null
  const authors = new Set<string>()

  for (const item of flattened) {
    const ts = item.message.created_at
    if (latestReplyAt === null || ts > latestReplyAt) {
      latestReplyAt = ts
    }
    if (ts >= cutoff) {
      recentReplies += 1
      authors.add(normalizeNickname(item.message.nickname))
    }
  }

  return {
    totalReplies,
    recentReplies,
    activeAuthors: authors.size,
    latestReplyAt,
    isActive: recentReplies > 0,
  }
}

/**
 * 格式化楼中楼近期活跃度徽标（无近期回复时返回空字符串）。
 */
export function formatThreadActivityBadge(summary: ThreadActivitySummary): string {
  if (!summary.isActive || summary.recentReplies <= 0) return ''
  return `近期 ${summary.recentReplies} 条回复 · ${summary.activeAuthors} 人参与`
}

// --- 留言楼中楼十四期 (Guestbook Nested v14) ---

export interface ThreadMatchNavigation {
  targetId: number | null
  index: number
  total: number
}

/**
 * 在展开的楼中楼回复列表中按关键词（匹配昵称或正文）检索，返回命中的 message.id 有序数组。
 */
export function findMatchingReplyIds(
  flattened: readonly FlattenedGuestbookReply[],
  query: string,
): number[] {
  const normalized = query.trim().toLowerCase()
  if (!normalized || flattened.length === 0) return []

  const matched: number[] = []
  for (const item of flattened) {
    const nickname = normalizeNickname(item.message.nickname).toLowerCase()
    const content = (item.message.content ?? '').toLowerCase()
    if (nickname.includes(normalized) || content.includes(normalized)) {
      matched.push(item.message.id)
    }
  }
  return matched
}

/**
 * 在命中回复 ID 列表中按方向循环定位上一条或下一条。
 */
export function resolveMatchNavigationIndex(
  matchIds: readonly number[],
  currentId: number | null,
  direction: 'prev' | 'next' = 'next',
): ThreadMatchNavigation {
  const total = matchIds.length
  if (total === 0) {
    return { targetId: null, index: -1, total: 0 }
  }

  const currentIdx = currentId !== null ? matchIds.indexOf(currentId) : -1
  let nextIdx: number
  if (currentIdx === -1) {
    nextIdx = direction === 'prev' ? total - 1 : 0
  } else if (direction === 'prev') {
    nextIdx = (currentIdx - 1 + total) % total
  } else {
    nextIdx = (currentIdx + 1) % total
  }

  return {
    targetId: matchIds[nextIdx] ?? null,
    index: nextIdx,
    total,
  }
}

/**
 * 格式化楼内关键词命中计数徽标（无命中时返回空字符串）。
 */
export function formatThreadMatchBadge(matchCount: number, currentIndex = -1): string {
  if (matchCount <= 0) return ''
  if (currentIndex >= 0 && currentIndex < matchCount) {
    return `命中 ${matchCount} 条 · ${currentIndex + 1}/${matchCount}`
  }
  return `命中 ${matchCount} 条`
}

/**
 * 生成指定楼中楼回复的紧凑对话链分享摘要，超长自动截断。
 */
export function buildBranchShareSnippet(
  rootMessage: GuestbookMessage,
  flattened: readonly FlattenedGuestbookReply[],
  targetReplyId: number,
  maxLength = 240,
): string {
  const byId = new Map<number, GuestbookMessage>()
  byId.set(rootMessage.id, rootMessage)
  for (const item of flattened) {
    byId.set(item.message.id, item.message)
  }

  const target = byId.get(targetReplyId)
  if (!target) return ''

  const chain: GuestbookMessage[] = []
  const visited = new Set<number>()
  let cursor: GuestbookMessage | undefined = target
  while (cursor && !visited.has(cursor.id)) {
    visited.add(cursor.id)
    chain.push(cursor)
    if (cursor.parent_id == null) break
    cursor = byId.get(cursor.parent_id)
  }
  chain.reverse()

  const lines = chain.map((node, idx) => {
    const author = normalizeNickname(node.nickname)
    const clean = (node.content ?? '').replace(/\s+/g, ' ').trim()
    const prefix = idx === 0 ? '[主楼]' : '↳'
    return `${prefix} ${author}: ${clean}`
  })

  const joined = lines.join('\n')
  const safeMax = Math.max(20, Math.floor(maxLength))
  if (joined.length <= safeMax) return joined
  return `${joined.slice(0, safeMax - 1).trimEnd()}…`
}

// --- 留言楼中楼十五期 (Guestbook Nested v15) ---

/**
 * 格式化参与者概览摘要（如 "Alice(3)、Bob(2) 等 4 人"），用于工具栏悬停提示。
 */
export function formatThreadParticipantOverview(
  participants: readonly ThreadParticipantStat[],
  maxVisible = 3,
): string {
  if (participants.length === 0) return ''
  const limit = Math.max(1, Math.floor(maxVisible))
  const head = participants
    .slice(0, limit)
    .map((p) => `${p.nickname}(${p.replyCount})`)
    .join('、')
  if (participants.length <= limit) return head
  return `${head} 等 ${participants.length} 人`
}

/**
 * 统计指定时间窗口内的近期回复数量（默认 24 小时）。
 */
export function countRecentReplies(
  flattened: readonly FlattenedGuestbookReply[],
  nowMs = Date.now(),
  windowMs = 24 * 60 * 60 * 1000,
): number {
  if (flattened.length === 0 || windowMs <= 0) return 0
  const cutoff = nowMs - windowMs
  let count = 0
  for (const item of flattened) {
    if (item.message.created_at >= cutoff && item.message.created_at <= nowMs) {
      count += 1
    }
  }
  return count
}

/**
 * 格式化近期活跃回复徽标（无近期回复时返回空字符串）。
 */
export function formatRecentRepliesBadge(recentCount: number): string {
  if (recentCount <= 0) return ''
  return `近24h +${recentCount}`
}

// --- 留言楼中楼十六期 (Guestbook Nested v16) ---

export interface UnreadDepthBreakdown {
  direct: number
  nested: number
}

export interface ThreadDepthSpan {
  maxDepth: number
  deepBranchCount: number
}

/**
 * 按层级统计未读回复数量：直属回复（depth === 1）与楼中楼回复（depth > 1）。
 */
export function countUnreadRepliesByDepth(
  flattened: readonly FlattenedGuestbookReply[],
  lastReadAtMs?: number | null,
): UnreadDepthBreakdown {
  if (flattened.length === 0 || !lastReadAtMs || lastReadAtMs <= 0) {
    return { direct: 0, nested: 0 }
  }
  let direct = 0
  let nested = 0
  for (const item of flattened) {
    if (!isUnreadReply(item.message.created_at, lastReadAtMs)) continue
    if (item.depth <= 1) {
      direct += 1
    } else {
      nested += 1
    }
  }
  return { direct, nested }
}

/**
 * 格式化未读回复徽标（无未读时返回空字符串）。
 */
export function formatUnreadRepliesBadge(
  unreadCount: number,
  breakdown?: UnreadDepthBreakdown,
): string {
  if (unreadCount <= 0) return ''
  if (breakdown && breakdown.nested > 0) {
    return `未读 ${unreadCount}（含 ${breakdown.nested} 楼中楼）`
  }
  return `未读 ${unreadCount}`
}

/**
 * 计算楼中楼最大深度与深层（depth >= 2）回复数量。
 */
export function computeThreadDepthSpan(
  flattened: readonly FlattenedGuestbookReply[],
): ThreadDepthSpan {
  if (flattened.length === 0) {
    return { maxDepth: 0, deepBranchCount: 0 }
  }
  let maxDepth = 0
  let deepBranchCount = 0
  for (const item of flattened) {
    if (item.depth > maxDepth) maxDepth = item.depth
    if (item.depth >= 2) deepBranchCount += 1
  }
  return { maxDepth, deepBranchCount }
}

export interface ThreadCollapseOverview {
  collapsedBranchCount: number
  totalHiddenReplies: number
}

/**
 * 汇总当前扁平回复列表中被折叠的分支数量与隐藏回复总数。
 */
export function summarizeCollapsedBranchOverview(
  flattened: readonly FlattenedGuestbookReply[],
): ThreadCollapseOverview {
  let collapsedBranchCount = 0
  let totalHiddenReplies = 0
  for (const item of flattened) {
    if (!item.isCollapsedBranch) continue
    collapsedBranchCount += 1
    totalHiddenReplies += Math.max(0, item.hiddenDescendantCount)
  }
  return { collapsedBranchCount, totalHiddenReplies }
}

/**
 * 格式化折叠分支概览文案（无折叠分支时返回空字符串）。
 */
export function formatCollapsedOverviewLabel(overview: ThreadCollapseOverview): string {
  if (overview.collapsedBranchCount <= 0 || overview.totalHiddenReplies <= 0) {
    return ''
  }
  return `已折叠 ${overview.collapsedBranchCount} 处分支（共 ${overview.totalHiddenReplies} 条回复）`
}

/**
 * 收集楼中楼回复中出现过的被提及昵称（去重并保持首次出现顺序）。
 */
export function collectReplyMentions(
  flattened: readonly FlattenedGuestbookReply[],
): string[] {
  const seen = new Set<string>()
  const mentions: string[] = []
  for (const item of flattened) {
    const target = item.replyToNickname?.trim()
    if (!target || seen.has(target)) continue
    seen.add(target)
    mentions.push(target)
  }
  return mentions
}

/**
 * 按层级深度升序、时间升序、ID 升序返回新的扁平回复数组。
 */
export function sortRepliesByDepthAndTime(
  flattened: readonly FlattenedGuestbookReply[],
): FlattenedGuestbookReply[] {
  return [...flattened].sort(
    (a, b) =>
      a.depth - b.depth ||
      a.message.created_at - b.message.created_at ||
      a.message.id - b.message.id,
  )
}

export interface ThreadMentionStat {
  target: string
  count: number
}

/**
 * 统计楼中楼中被回复对象的提及次数（按次数降序、首次出现顺序）。
 */
export function summarizeReplyMentionStats(
  flattened: readonly FlattenedGuestbookReply[],
): ThreadMentionStat[] {
  const counts = new Map<string, number>()
  const order: string[] = []
  for (const item of flattened) {
    const target = item.replyToNickname?.trim()
    if (!target) continue
    if (!counts.has(target)) {
      order.push(target)
      counts.set(target, 1)
    } else {
      counts.set(target, (counts.get(target) ?? 0) + 1)
    }
  }
  return order
    .map((target) => ({ target, count: counts.get(target) ?? 0 }))
    .sort((a, b) => b.count - a.count)
}

/**
 * 格式化高频被回复对象摘要文案（无数据时返回空字符串）。
 */
export function formatReplyMentionStatsLabel(
  stats: readonly ThreadMentionStat[],
  maxItems = 3,
): string {
  if (stats.length === 0 || maxItems <= 0) return ''
  const top = stats.slice(0, maxItems)
  return `常被回复：${top.map((item) => `${item.target} (${item.count})`).join('、')}`
}

export interface ThreadReplyDensity {
  totalReplies: number
  uniqueAuthors: number
  earliestAt: number | null
  latestAt: number | null
  spanSeconds: number
}

/**
 * 计算楼中楼回复密度与时间跨度指标。
 */
export function computeThreadReplyDensity(
  flattened: readonly FlattenedGuestbookReply[],
): ThreadReplyDensity {
  if (flattened.length === 0) {
    return {
      totalReplies: 0,
      uniqueAuthors: 0,
      earliestAt: null,
      latestAt: null,
      spanSeconds: 0,
    }
  }
  const authors = new Set<string>()
  let earliestAt = Number.POSITIVE_INFINITY
  let latestAt = Number.NEGATIVE_INFINITY
  for (const item of flattened) {
    const nick = item.message.nickname.trim()
    if (nick) authors.add(nick)
    if (item.message.created_at < earliestAt) earliestAt = item.message.created_at
    if (item.message.created_at > latestAt) latestAt = item.message.created_at
  }
  return {
    totalReplies: flattened.length,
    uniqueAuthors: authors.size,
    earliestAt,
    latestAt,
    spanSeconds: Math.max(0, latestAt - earliestAt),
  }
}

/**
 * 按参与者昵称（作者或被回复对象，忽略大小写）筛选扁平回复列表。
 */
export function filterFlattenedRepliesByParticipant(
  flattened: readonly FlattenedGuestbookReply[],
  nickname: string,
): FlattenedGuestbookReply[] {
  const query = nickname.trim().toLowerCase()
  if (!query) return [...flattened]
  return flattened.filter((item) => {
    const author = item.message.nickname.trim().toLowerCase()
    const target = item.replyToNickname?.trim().toLowerCase() ?? ''
    return author === query || target === query
  })
}

export type GuestbookModerationFlag = 'clean' | 'spam_suspect' | 'duplicate' | 'excessive_mentions'

export interface ThreadModerationItem {
  id: number
  nickname: string
  flags: GuestbookModerationFlag[]
  mentionCount: number
}

export interface ThreadModerationSummary {
  totalChecked: number
  flaggedCount: number
  flaggedItems: ThreadModerationItem[]
}

/**
 * 审核辅助：检测楼中楼回复中的高频 @提及、同作者重复刷屏或敏感词嫌疑。
 */
export function inspectThreadModeration(
  flattened: readonly FlattenedGuestbookReply[],
  options: { maxMentions?: number; spamKeywords?: readonly string[] } = {},
): ThreadModerationSummary {
  const maxMentions = Math.max(1, options.maxMentions ?? 4)
  const keywords = (options.spamKeywords ?? [])
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean)

  const seenByAuthor = new Map<string, Set<string>>()
  const flaggedItems: ThreadModerationItem[] = []

  for (const item of flattened) {
    const flags: GuestbookModerationFlag[] = []
    const nick = normalizeNickname(item.message.nickname)
    const contentNorm = item.message.content.replace(/\s+/g, ' ').trim().toLowerCase()
    const mentions = extractThreadMentions(item.message.content)

    if (mentions.length > maxMentions) {
      flags.push('excessive_mentions')
    }

    if (keywords.length > 0 && keywords.some((kw) => contentNorm.includes(kw))) {
      flags.push('spam_suspect')
    }

    if (contentNorm) {
      let authorSeen = seenByAuthor.get(nick)
      if (!authorSeen) {
        authorSeen = new Set<string>()
        seenByAuthor.set(nick, authorSeen)
      }
      if (authorSeen.has(contentNorm)) {
        flags.push('duplicate')
      } else {
        authorSeen.add(contentNorm)
      }
    }

    if (flags.length > 0) {
      flaggedItems.push({
        id: item.message.id,
        nickname: nick,
        flags,
        mentionCount: mentions.length,
      })
    }
  }

  return {
    totalChecked: flattened.length,
    flaggedCount: flaggedItems.length,
    flaggedItems,
  }
}

export interface ThreadCollapsedPreview {
  hiddenCount: number
  hiddenAuthors: string[]
  previewLabel: string
}

/**
 * 为已折叠的楼中楼分支生成摘要预览（隐藏条数与参与作者列表）。
 */
export function buildCollapsedBranchPreview(
  node: GuestbookReplyMeta,
  maxAuthors = 3,
): ThreadCollapsedPreview {
  const authors: string[] = []
  const seen = new Set<string>()
  let hiddenCount = 0

  function walk(children: readonly GuestbookReplyMeta[]): void {
    for (const child of children) {
      hiddenCount += 1
      const nick = normalizeNickname(child.message.nickname)
      if (!seen.has(nick)) {
        seen.add(nick)
        authors.push(nick)
      }
      if (child.children.length > 0) {
        walk(child.children)
      }
    }
  }

  walk(node.children)

  if (hiddenCount === 0) {
    return { hiddenCount: 0, hiddenAuthors: [], previewLabel: '' }
  }

  const shown = authors.slice(0, Math.max(1, maxAuthors))
  const suffix = authors.length > shown.length ? ' 等' : ''
  return {
    hiddenCount,
    hiddenAuthors: authors,
    previewLabel: `已折叠 ${hiddenCount} 条回复（${shown.join('、')}${suffix}）`,
  }
}

/**
 * 按楼层号（如 #2、2F）或留言 ID 定位扁平化回复列表中的目标节点。
 */
export function findThreadReplyAnchor(
  flattened: readonly FlattenedGuestbookReply[],
  targetIdOrFloor: number | string,
): FlattenedGuestbookReply | null {
  if (typeof targetIdOrFloor === 'number') {
    if (!Number.isFinite(targetIdOrFloor)) return null
    return (
      flattened.find(
        (item) => item.message.id === targetIdOrFloor || item.floorNumber === targetIdOrFloor,
      ) ?? null
    )
  }

  const raw = targetIdOrFloor.trim()
  if (!raw) return null
  const floorMatch = /^#?(\d+)f?$/i.exec(raw)
  if (!floorMatch) return null
  const num = Number(floorMatch[1])
  return (
    flattened.find((item) => item.floorNumber === num) ??
    flattened.find((item) => item.message.id === num) ??
    null
  )
}

export interface ThreadNotificationTargets {
  replyId: number
  replyAuthor: string
  parentAuthor: string | null
  rootAuthor: string | null
  mentionedAuthors: string[]
  notifyRecipients: string[]
}

/**
 * 计算某条回复应触发的提醒对象（父楼层作者、楼主与正文 @提及，自动排除回复者自身并去重）。
 */
export function buildThreadNotificationTargets(
  messages: readonly GuestbookMessage[],
  targetReplyId: number,
): ThreadNotificationTargets | null {
  const ctx = extractReplyTargetContext(messages, targetReplyId)
  if (!ctx) return null

  const replyAuthor = normalizeNickname(ctx.target.nickname)
  const parentMsg = ctx.chain.length >= 2 ? ctx.chain[ctx.chain.length - 2]! : null
  const rawParentAuthor = parentMsg ? normalizeNickname(parentMsg.nickname) : null
  const parentAuthor = rawParentAuthor && rawParentAuthor !== replyAuthor ? rawParentAuthor : null

  const rawRootAuthor = normalizeNickname(ctx.root.nickname)
  const rootAuthor =
    ctx.root.id !== ctx.target.id && rawRootAuthor !== replyAuthor ? rawRootAuthor : null

  const mentionedAuthors = extractThreadMentions(ctx.target.content).filter(
    (m) => m.toLowerCase() !== replyAuthor.toLowerCase(),
  )

  const notifyRecipients: string[] = []
  const seen = new Set<string>()
  const pushUnique = (name: string | null) => {
    if (!name) return
    const key = name.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      notifyRecipients.push(name)
    }
  }

  pushUnique(parentAuthor)
  pushUnique(rootAuthor)
  for (const m of mentionedAuthors) pushUnique(m)

  return {
    replyId: ctx.target.id,
    replyAuthor,
    parentAuthor,
    rootAuthor,
    mentionedAuthors,
    notifyRecipients,
  }
}

export interface ThreadActivityBucket {
  bucketStart: number
  count: number
  authors: string[]
}

/**
 * 按时间窗口（默认 1 小时）聚合指定楼中楼的回复活跃度分布。
 */
export function summarizeThreadActivityBuckets(
  messages: readonly GuestbookMessage[],
  rootId: number,
  bucketMs = 3_600_000,
): ThreadActivityBucket[] {
  const safeBucketMs = Math.max(1, Math.floor(bucketMs))
  const tree = buildGuestbookThreadTree(messages, rootId)
  const flat = flattenThreadReplies(tree, { sort: 'oldest' })
  if (flat.length === 0) return []

  const buckets = new Map<number, { count: number; authors: string[]; seen: Set<string> }>()
  for (const node of flat) {
    const bucketStart = Math.floor(node.message.created_at / safeBucketMs) * safeBucketMs
    const author = normalizeNickname(node.message.nickname)
    let entry = buckets.get(bucketStart)
    if (!entry) {
      entry = { count: 0, authors: [], seen: new Set<string>() }
      buckets.set(bucketStart, entry)
    }
    entry.count += 1
    if (!entry.seen.has(author)) {
      entry.seen.add(author)
      entry.authors.push(author)
    }
  }

  return [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([bucketStart, entry]) => ({
      bucketStart,
      count: entry.count,
      authors: entry.authors,
    }))
}

// --- 楼中楼阅读进度与未读回复追踪 (Reading Progress & Unread Tracking) ---

export interface ThreadReadCursorInput {
  lastReadAt?: number | null
  lastReadId?: number | null
}

export interface ThreadReadCursor {
  rootId: number
  lastReadId: number | null
  lastReadAt: number | null
}

export interface ThreadReadingProgress {
  rootId: number
  totalReplies: number
  readCount: number
  unreadCount: number
  progressPct: number
  firstUnreadId: number | null
  latestReplyId: number | null
  latestReplyAt: number | null
  hasUnread: boolean
}

export interface PartitionedThreadReplies {
  read: FlattenedGuestbookReply[]
  unread: FlattenedGuestbookReply[]
}

/**
 * 将扁平化的楼中楼回复列表按已读游标（优先 lastReadAt，其次 lastReadId）拆分为已读与未读两部分。
 */
export function partitionReadAndUnreadReplies(
  flattened: readonly FlattenedGuestbookReply[],
  cursor: ThreadReadCursorInput = {},
): PartitionedThreadReplies {
  if (flattened.length === 0) {
    return { read: [], unread: [] }
  }

  const { lastReadAt, lastReadId } = cursor
  if (typeof lastReadAt === 'number' && Number.isFinite(lastReadAt)) {
    const read: FlattenedGuestbookReply[] = []
    const unread: FlattenedGuestbookReply[] = []
    for (const item of flattened) {
      if (item.message.created_at <= lastReadAt) {
        read.push(item)
      } else {
        unread.push(item)
      }
    }
    return { read, unread }
  }

  if (typeof lastReadId === 'number' && Number.isFinite(lastReadId)) {
    const idx = flattened.findIndex((item) => item.message.id === lastReadId)
    if (idx === -1) {
      return { read: [], unread: [...flattened] }
    }
    return {
      read: flattened.slice(0, idx + 1),
      unread: flattened.slice(idx + 1),
    }
  }

  return { read: [], unread: [...flattened] }
}

/**
 * 在扁平化回复列表中查找第一条未读回复节点。
 */
export function findFirstUnreadReply(
  flattened: readonly FlattenedGuestbookReply[],
  cursor: ThreadReadCursorInput = {},
): FlattenedGuestbookReply | null {
  const { unread } = partitionReadAndUnreadReplies(flattened, cursor)
  return unread[0] ?? null
}

/**
 * 计算指定楼中楼主题的阅读进度与未读统计。
 */
export function computeThreadReadingProgress(
  messages: readonly GuestbookMessage[],
  rootId: number,
  cursor: ThreadReadCursorInput = {},
): ThreadReadingProgress {
  const tree = buildGuestbookThreadTree(messages, rootId)
  const flat = flattenThreadReplies(tree, { sort: 'oldest' })
  const totalReplies = flat.length

  if (totalReplies === 0) {
    return {
      rootId,
      totalReplies: 0,
      readCount: 0,
      unreadCount: 0,
      progressPct: 100,
      firstUnreadId: null,
      latestReplyId: null,
      latestReplyAt: null,
      hasUnread: false,
    }
  }

  const { read, unread } = partitionReadAndUnreadReplies(flat, cursor)
  const latest = flat[flat.length - 1]!
  const readCount = read.length
  const unreadCount = unread.length
  const progressPct = Math.round((readCount / totalReplies) * 100)

  return {
    rootId,
    totalReplies,
    readCount,
    unreadCount,
    progressPct,
    firstUnreadId: unread[0]?.message.id ?? null,
    latestReplyId: latest.message.id,
    latestReplyAt: latest.message.created_at,
    hasUnread: unreadCount > 0,
  }
}

/**
 * 生成用于持久化当前楼中楼最新已读位置的游标。
 */
export function markThreadReadCursor(
  messages: readonly GuestbookMessage[],
  rootId: number,
): ThreadReadCursor {
  const tree = buildGuestbookThreadTree(messages, rootId)
  const flat = flattenThreadReplies(tree, { sort: 'oldest' })
  if (flat.length === 0) {
    return { rootId, lastReadId: null, lastReadAt: null }
  }
  const latest = flat[flat.length - 1]!
  return {
    rootId,
    lastReadId: latest.message.id,
    lastReadAt: latest.message.created_at,
  }
}

export interface PaginatedThreadResult {
  items: FlattenedGuestbookReply[]
  page: number
  pageSize: number
  totalItems: number
  totalPages: number
  hasPrev: boolean
  hasNext: boolean
  startFloor: number | null
  endFloor: number | null
}

/**
 * 对展开后的楼中楼列表进行分页，并支持按 maxVisualDepth 限制视觉缩进深度。
 */
export function paginateFlattenedThread(
  flatReplies: readonly FlattenedGuestbookReply[],
  options: {
    page?: number
    pageSize?: number
    maxVisualDepth?: number
  } = {},
): PaginatedThreadResult {
  const pageSize = Math.max(1, Math.floor(options.pageSize ?? 20))
  const totalItems = flatReplies.length
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize))
  const page = Math.min(totalPages, Math.max(1, Math.floor(options.page ?? 1)))
  const start = (page - 1) * pageSize
  const slice = flatReplies.slice(start, start + pageSize)
  const items =
    typeof options.maxVisualDepth === 'number' && options.maxVisualDepth >= 1
      ? slice.map((item) => ({
          ...item,
          visualDepth: Math.min(item.visualDepth, Math.floor(options.maxVisualDepth!)),
        }))
      : slice

  return {
    items,
    page,
    pageSize,
    totalItems,
    totalPages,
    hasPrev: page > 1,
    hasNext: page < totalPages,
    startFloor: items[0]?.floorNumber ?? null,
    endFloor: items[items.length - 1]?.floorNumber ?? null,
  }
}

/**
 * 在楼中楼树顶层分支中按置顶与审核降权规则排序（置顶优先，降权沉底或隐藏）。
 */
export function sortThreadWithModerationAndPins(
  tree: readonly GuestbookReplyMeta[],
  options: {
    pinnedIds?: ReadonlySet<number> | readonly number[]
    demotedIds?: ReadonlySet<number> | readonly number[]
    hideDemoted?: boolean
  } = {},
): GuestbookReplyMeta[] {
  const pinnedSet =
    options.pinnedIds instanceof Set ? options.pinnedIds : new Set(options.pinnedIds ?? [])
  const demotedSet =
    options.demotedIds instanceof Set ? options.demotedIds : new Set(options.demotedIds ?? [])

  const filtered = options.hideDemoted
    ? tree.filter((node) => !demotedSet.has(node.message.id))
    : [...tree]

  return filtered.sort((a, b) => {
    const aPin = pinnedSet.has(a.message.id) ? 1 : 0
    const bPin = pinnedSet.has(b.message.id) ? 1 : 0
    if (aPin !== bPin) return bPin - aPin

    const aDemoted = demotedSet.has(a.message.id) ? 1 : 0
    const bDemoted = demotedSet.has(b.message.id) ? 1 : 0
    if (aDemoted !== bDemoted) return aDemoted - bDemoted

    return compareChronological(a.message, b.message)
  })
}

// --- 留言楼中楼十一期：热度速率与互动图谱 (Round 3) ---

export type ThreadHeatTier = 'cold' | 'warm' | 'hot' | 'blazing'

export interface ThreadHeatVelocityReport {
  rootId: number
  totalReplies: number
  recentReplies: number
  spanMinutes: number
  repliesPerHour: number
  heatScore: number
  tier: ThreadHeatTier
}

/**
 * 计算指定楼中楼主题的回复热度与速率（结合回复总量、近期活跃度与回复频率）。
 */
export function computeThreadHeatAndVelocity(
  messages: readonly GuestbookMessage[],
  rootId: number,
  options: { nowMs?: number; recentWindowMs?: number } = {},
): ThreadHeatVelocityReport {
  const nowMs = options.nowMs ?? Date.now()
  const recentWindowMs = Math.max(60_000, options.recentWindowMs ?? DEFAULT_RECENT_REPLY_WINDOW_MS)
  const { resolveRootId } = resolveThreadStructure(messages)

  const replies = messages
    .filter((m) => m.id !== rootId && resolveRootId(m) === rootId)
    .sort(compareChronological)

  const totalReplies = replies.length
  if (totalReplies === 0) {
    return {
      rootId,
      totalReplies: 0,
      recentReplies: 0,
      spanMinutes: 0,
      repliesPerHour: 0,
      heatScore: 0,
      tier: 'cold',
    }
  }

  let recentReplies = 0
  for (const r of replies) {
    if (isRecentReply(r.created_at, nowMs, recentWindowMs)) {
      recentReplies += 1
    }
  }

  const firstAt = replies[0]!.created_at
  const lastAt = replies[replies.length - 1]!.created_at
  const spanMinutes = Math.max(1, Math.round(Math.max(0, lastAt - firstAt) / 60_000))
  const spanHours = Math.max(1 / 60, spanMinutes / 60)
  const repliesPerHour = Math.round((totalReplies / spanHours) * 100) / 100

  const heatScore = Math.round(
    totalReplies * 8 + recentReplies * 12 + Math.min(40, repliesPerHour * 10),
  )

  let tier: ThreadHeatTier = 'cold'
  if (heatScore >= 120) tier = 'blazing'
  else if (heatScore >= 60) tier = 'hot'
  else if (heatScore >= 20) tier = 'warm'

  return {
    rootId,
    totalReplies,
    recentReplies,
    spanMinutes,
    repliesPerHour,
    heatScore,
    tier,
  }
}

export interface ThreadInteractionEdge {
  from: string
  to: string
  weight: number
}

export interface ThreadInteractionGraph {
  rootId: number
  participants: string[]
  edges: ThreadInteractionEdge[]
  topParticipant: string | null
  totalInteractions: number
}

/**
 * 构建指定楼中楼主题的参与者互动与 @提及关系图谱摘要。
 */
export function buildThreadInteractionGraph(
  messages: readonly GuestbookMessage[],
  rootId: number,
): ThreadInteractionGraph {
  const { byId, resolveRootId } = resolveThreadStructure(messages)
  const participantSet = new Set<string>()
  const activityCounts = new Map<string, number>()
  const edgeMap = new Map<string, ThreadInteractionEdge>()

  const addEdge = (from: string, to: string) => {
    if (!from || !to || from === to) return
    const key = `${from}->${to}`
    const existing = edgeMap.get(key)
    if (existing) {
      existing.weight += 1
    } else {
      edgeMap.set(key, { from, to, weight: 1 })
    }
  }

  for (const msg of messages) {
    if (msg.id !== rootId && resolveRootId(msg) !== rootId) continue
    const author = normalizeNickname(msg.nickname)
    participantSet.add(author)
    if (msg.id !== rootId) {
      activityCounts.set(author, (activityCounts.get(author) ?? 0) + 1)
      const parent = typeof msg.parent_id === 'number' ? byId.get(msg.parent_id) : undefined
      if (parent) {
        addEdge(author, normalizeNickname(parent.nickname))
      }
      for (const mentioned of extractThreadMentions(msg.content)) {
        const target = normalizeNickname(mentioned)
        participantSet.add(target)
        addEdge(author, target)
      }
    }
  }

  const edges = Array.from(edgeMap.values()).sort(
    (a, b) => b.weight - a.weight || a.from.localeCompare(b.from),
  )

  let topParticipant: string | null = null
  let topCount = 0
  for (const [name, count] of activityCounts.entries()) {
    if (count > topCount) {
      topCount = count
      topParticipant = name
    }
  }

  return {
    rootId,
    participants: Array.from(participantSet),
    edges,
    topParticipant,
    totalInteractions: edges.reduce((sum, e) => sum + e.weight, 0),
  }
}

export interface ThreadReplyBreadcrumbItem {
  id: number
  nickname: string
  excerpt: string | null
  depth: number
}

export interface ThreadReplyBreadcrumb {
  targetId: number
  rootId: number
  isTopLevel: boolean
  depth: number
  items: ThreadReplyBreadcrumbItem[]
}

/**
 * 构建从顶层主帖到指定回复节点的面包屑路径，便于深层楼中楼跳转与上下文展示。
 */
export function buildThreadReplyBreadcrumb(
  messages: readonly GuestbookMessage[],
  targetId: number,
  excerptLimit = 24,
): ThreadReplyBreadcrumb | null {
  const ctx = extractReplyTargetContext(messages, targetId)
  if (!ctx) return null

  const items: ThreadReplyBreadcrumbItem[] = ctx.chain.map((msg, index) => ({
    id: msg.id,
    nickname: normalizeNickname(msg.nickname),
    excerpt: buildContentExcerpt(msg.content, excerptLimit),
    depth: index,
  }))

  return {
    targetId: ctx.target.id,
    rootId: ctx.root.id,
    isTopLevel: ctx.chain.length === 1,
    depth: Math.max(0, ctx.chain.length - 1),
    items,
  }
}

export interface ThreadDepthHistogram {
  totalNodes: number
  maxDepth: number
  deepestNodeId: number | null
  byDepth: Record<number, number>
}

/**
 * 统计楼中楼树各深度的节点分布、最大深度与最深节点 ID。
 */
export function computeThreadReplyDepthHistogram(
  tree: readonly GuestbookReplyMeta[],
): ThreadDepthHistogram {
  const byDepth: Record<number, number> = {}
  let totalNodes = 0
  let maxDepth = 0
  let deepestNodeId: number | null = null

  function walk(nodes: readonly GuestbookReplyMeta[]): void {
    for (const node of nodes) {
      totalNodes += 1
      byDepth[node.depth] = (byDepth[node.depth] ?? 0) + 1
      if (node.depth > maxDepth) {
        maxDepth = node.depth
        deepestNodeId = node.message.id
      }
      if (node.children.length > 0) {
        walk(node.children)
      }
    }
  }

  walk(tree)

  return {
    totalNodes,
    maxDepth,
    deepestNodeId,
    byDepth,
  }
}

export function toggleFeaturedMessage(featuredIds: number[], messageId: number): number[] {
  if (!Number.isInteger(messageId) || messageId <= 0) return featuredIds
  return featuredIds.includes(messageId)
    ? featuredIds.filter((id) => id !== messageId)
    : [...featuredIds, messageId]
}

export function filterFeaturedMessages(
  messages: GuestbookMessage[],
  featuredIds: ReadonlySet<number> | number[],
): GuestbookMessage[] {
  const set = featuredIds instanceof Set ? featuredIds : new Set(featuredIds)
  return messages.filter((item) => set.has(item.id))
}

export function countUnreadGuestbookReplies(
  messages: GuestbookMessage[],
  readReplyIds: ReadonlySet<number> | number[],
  notifyEnabled = true,
): number {
  if (!notifyEnabled) return 0
  const readSet = readReplyIds instanceof Set ? readReplyIds : new Set(readReplyIds)
  return messages.filter((item) => item.parent_id != null && !readSet.has(item.id)).length
}

export function markAllGuestbookRepliesRead(messages: GuestbookMessage[]): number[] {
  return messages.filter((item) => item.parent_id != null).map((item) => item.id)
}










