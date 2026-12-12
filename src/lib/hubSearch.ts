import type { PostSummary } from '@/lib/api'

export type HubSearchScope = 'all' | 'route' | 'post' | 'action'
export type HubSearchCategory = 'core' | 'life' | 'content' | 'action'

export interface HubSearchHighlightSegment {
  text: string
  matched: boolean
}

export interface HubSearchEntry {
  id: string
  title: string
  subtitle: string
  to: string
  kind: 'route' | 'post' | 'action'
  keywords?: string[]
  tags?: string[]
  category?: HubSearchCategory
  shortcutHint?: string
  action?: string
  updatedAt?: number
  score?: number
  matchedField?: string
}

export interface HubQuickActionEntry extends HubSearchEntry {
  kind: 'action'
  action: string
}

export interface ParsedHubSearchQuery {
  scope: HubSearchScope | null
  tagFilter: string | null
  cleanQuery: string
  tokens: string[]
}

export interface SearchHubEntriesV2Options {
  scope?: HubSearchScope
  recentRoutes?: readonly string[]
  pinnedIds?: readonly string[]
  limit?: number
}

export function buildRouteEntries(tangwzName: string, lixqName: string): HubSearchEntry[] {
  return [
    { id: 'route:tangwz', title: tangwzName, subtitle: '个人主页 · /tangwz', to: '/tangwz', kind: 'route', category: 'core', keywords: ['tangwz', '主页', '个人主页'] },
    { id: 'route:lixq', title: lixqName, subtitle: '个人主页 · /lixq', to: '/lixq', kind: 'route', category: 'core', keywords: ['lixq', '主页', '个人主页'] },
    { id: 'route:blog', title: 'Blog', subtitle: '博客文章 · /blog', to: '/blog', kind: 'route', category: 'content', keywords: ['blog', '博客', '文章', '随笔'] },
    { id: 'route:love', title: '情侣空间', subtitle: '日常与纪念日 · /love', to: '/love', kind: 'route', category: 'core', keywords: ['love', '情侣', '空间', 'couple', '动态'] },
    { id: 'route:trips', title: '一起出发', subtitle: '旅行计划 · /trips', to: '/trips', kind: 'route', category: 'life', keywords: ['travel', 'trips', '旅行', '出发', '行程'] },
    { id: 'route:memories', title: '年度回忆册', subtitle: '年度记录 · /memories', to: '/memories', kind: 'route', category: 'life', keywords: ['yearbook', 'memories', '回忆', '年度', '回忆册'] },
    { id: 'route:todos', title: '想做的事', subtitle: '共同清单 · /todos', to: '/todos', kind: 'route', category: 'life', keywords: ['todos', 'todo', '想做的事', '待办', '清单'] },
    { id: 'route:guestbook', title: '留言板', subtitle: '访客留言 · /guestbook', to: '/guestbook', kind: 'route', category: 'content', keywords: ['guestbook', '留言', '留言板'] },
    { id: 'route:about', title: '关于', subtitle: '站点介绍 · /about', to: '/about', kind: 'route', category: 'core', keywords: ['about', '关于', '介绍'] },
    { id: 'route:nest', title: '我们的小窝', subtitle: '三维小窝 · /nest', to: '/nest', kind: 'route', category: 'life', keywords: ['nest', '小窝', '猫', '3d'] },
  ]
}

export function buildQuickActionEntries(): HubQuickActionEntry[] {
  return [
    {
      id: 'action:toggle-minimal',
      title: '切换极简模式',
      subtitle: '快捷指令 · 切换全站极简视图与完整布局',
      to: '/',
      kind: 'action',
      category: 'action',
      action: 'toggle-minimal',
      shortcutHint: '> 极简',
      keywords: ['minimal', '极简', '切换', '专注', '模式'],
    },
    {
      id: 'action:roll-food',
      title: '随机今天吃什么',
      subtitle: '快捷指令 · 展开小工具并抽签决定今日美食',
      to: '/',
      kind: 'action',
      category: 'action',
      action: 'roll-food',
      shortcutHint: '> 吃什么',
      keywords: ['food', 'eat', '吃什么', '随机', '抽签', '美食'],
    },
    {
      id: 'action:open-trips',
      title: '打开旅行足迹',
      subtitle: '快捷指令 · 前往一起出发规划行程 (/trips)',
      to: '/trips',
      kind: 'action',
      category: 'action',
      action: 'open-trips',
      shortcutHint: '> 旅行',
      keywords: ['trips', 'travel', '旅行', '足迹', '出发'],
    },
    {
      id: 'action:open-memories',
      title: '前往年度回忆册',
      subtitle: '快捷指令 · 翻阅年度故事与照片 (/memories)',
      to: '/memories',
      kind: 'action',
      category: 'action',
      action: 'open-memories',
      shortcutHint: '> 回忆册',
      keywords: ['memories', 'yearbook', '回忆册', '年度'],
    },
    {
      id: 'action:write-guestbook',
      title: '写新留言',
      subtitle: '快捷指令 · 前往留言板留下足迹 (/guestbook)',
      to: '/guestbook',
      kind: 'action',
      category: 'action',
      action: 'write-guestbook',
      shortcutHint: '> 留言',
      keywords: ['guestbook', '留言', '写留言'],
    },
    {
      id: 'action:open-admin',
      title: '进入撰写与管理台',
      subtitle: '快捷指令 · 发布新文章或维护系统设置 (/admin)',
      to: '/admin',
      kind: 'action',
      category: 'action',
      action: 'open-admin',
      shortcutHint: '> 管理',
      keywords: ['admin', '管理', '后台', '写文章', '发布'],
    },
  ]
}

export function postsToSearchEntries(posts: PostSummary[]): HubSearchEntry[] {
  return posts.map((post) => {
    const tags = post.tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean)
    const metaParts = [
      tags.length > 0 ? tags.slice(0, 2).join(' · ') : '',
      post.summary.trim(),
    ].filter(Boolean)
    return {
      id: `post:${post.slug}`,
      title: post.title,
      subtitle: metaParts.join(' — ') || `文章 · /blog/${post.slug}`,
      to: `/blog/${encodeURIComponent(post.slug)}`,
      kind: 'post',
      category: 'content',
      keywords: [post.slug, post.author],
      tags,
      updatedAt: post.updated_at || post.created_at,
    }
  })
}

function scoreEntryWithField(
  entry: HubSearchEntry,
  q: string,
): { score: number; matchedField: string } {
  const title = entry.title.toLowerCase()
  const subtitle = entry.subtitle.toLowerCase()
  const to = entry.to.toLowerCase()
  const keywords = entry.keywords ?? []
  const tags = entry.tags ?? []

  if (title === q) return { score: 100, matchedField: 'title' }
  if (title.startsWith(q)) return { score: 85, matchedField: 'title' }
  if (title.includes(q)) return { score: 70, matchedField: 'title' }
  if (tags.some((t) => t.toLowerCase() === q)) return { score: 65, matchedField: 'tag' }
  if (keywords.some((kw) => kw.toLowerCase() === q)) return { score: 60, matchedField: 'keyword' }
  if (tags.some((t) => t.toLowerCase().includes(q))) return { score: 50, matchedField: 'tag' }
  if (keywords.some((kw) => kw.toLowerCase().includes(q))) return { score: 45, matchedField: 'keyword' }
  if (to.includes(q)) return { score: 35, matchedField: 'route' }
  if (subtitle.includes(q)) return { score: 25, matchedField: 'subtitle' }
  return { score: 0, matchedField: '' }
}

function scoreEntry(entry: HubSearchEntry, q: string): number {
  return scoreEntryWithField(entry, q).score
}

export function rankHubSearch(
  entries: HubSearchEntry[],
  query: string,
  limit = 12,
): HubSearchEntry[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const scored: { entry: HubSearchEntry; score: number }[] = []
  for (const entry of entries) {
    const score = scoreEntry(entry, q)
    if (score > 0) scored.push({ entry, score })
  }
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    if (a.entry.kind !== b.entry.kind) return a.entry.kind === 'route' ? -1 : 1
    return 0
  })
  return scored.slice(0, limit).map((item) => item.entry)
}

export function parseHubSearchQuery(rawQuery: string): ParsedHubSearchQuery {
  let rest = rawQuery.trim()
  let scope: HubSearchScope | null = null
  let tagFilter: string | null = null

  if (rest.startsWith('>')) {
    scope = 'action'
    rest = rest.slice(1).trim()
  }

  const rawTokens = rest.split(/\s+/).filter(Boolean)
  const cleanTokens: string[] = []

  for (const token of rawTokens) {
    const lower = token.toLowerCase()
    if ((lower.startsWith('cmd:') || lower.startsWith('action:')) && scope === null) {
      scope = 'action'
      const tail = token.slice(token.indexOf(':') + 1).trim().toLowerCase()
      if (tail) cleanTokens.push(tail)
      continue
    }
    if ((lower.startsWith('post:') || lower.startsWith('blog:')) && scope === null) {
      scope = 'post'
      const tail = token.slice(token.indexOf(':') + 1).trim().toLowerCase()
      if (tail) cleanTokens.push(tail)
      continue
    }
    if ((lower.startsWith('page:') || lower.startsWith('route:')) && scope === null) {
      scope = 'route'
      const tail = token.slice(token.indexOf(':') + 1).trim().toLowerCase()
      if (tail) cleanTokens.push(tail)
      continue
    }
    if (lower.startsWith('tag:') && tagFilter === null) {
      const tagVal = token.slice(4).trim().toLowerCase()
      if (tagVal) {
        tagFilter = tagVal
        continue
      }
    }
    if (token.startsWith('#') && token.length > 1 && tagFilter === null) {
      tagFilter = token.slice(1).trim().toLowerCase()
      continue
    }
    cleanTokens.push(lower)
  }

  return {
    scope,
    tagFilter,
    cleanQuery: cleanTokens.join(' '),
    tokens: cleanTokens,
  }
}

export function searchHubEntriesV2(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  options: SearchHubEntriesV2Options = {},
): HubSearchEntry[] {
  const limit = Math.max(1, options.limit ?? 12)
  const parsed = parseHubSearchQuery(rawQuery)
  const effectiveScope: HubSearchScope = parsed.scope ?? options.scope ?? 'all'
  const recentSet = new Set(options.recentRoutes ?? [])
  const pinnedSet = new Set(options.pinnedIds ?? [])

  const scopeFiltered = entries.filter((entry) => {
    if (effectiveScope !== 'all' && entry.kind !== effectiveScope) return false
    if (parsed.tagFilter) {
      const tags = entry.tags ?? []
      const matchedTag = tags.some((tag) => tag.toLowerCase().includes(parsed.tagFilter!))
      if (!matchedTag) return false
    }
    return true
  })

  if (parsed.tokens.length === 0) {
    if (parsed.scope === 'action') {
      return scopeFiltered.slice(0, limit).map((entry) => ({
        ...entry,
        score: 80,
        matchedField: 'action',
      }))
    }
    if (parsed.tagFilter) {
      return scopeFiltered.slice(0, limit).map((entry) => ({
        ...entry,
        score: 65,
        matchedField: 'tag',
      }))
    }
    if (parsed.scope === 'route' || parsed.scope === 'post') {
      return scopeFiltered.slice(0, limit).map((entry) => ({
        ...entry,
        score: 60,
        matchedField: parsed.scope!,
      }))
    }
    return []
  }

  const scored: { entry: HubSearchEntry; score: number }[] = []

  for (const entry of scopeFiltered) {
    let totalScore = 0
    let matchedCount = 0
    let primaryField = ''

    if (parsed.tokens.length > 1) {
      const fullMatch = scoreEntryWithField(entry, parsed.cleanQuery)
      if (fullMatch.score > 0) {
        totalScore += fullMatch.score + 25
        primaryField = fullMatch.matchedField
      }
    }

    for (const token of parsed.tokens) {
      const res = scoreEntryWithField(entry, token)
      if (res.score > 0) {
        matchedCount += 1
        totalScore += res.score
        if (!primaryField) primaryField = res.matchedField
      }
    }

    if (matchedCount === 0) continue

    if (parsed.tokens.length > 1) {
      if (matchedCount === parsed.tokens.length) {
        totalScore += 30
      } else {
        totalScore = Math.round(totalScore * 0.55)
      }
    }

    if (recentSet.has(entry.to)) {
      totalScore += 8
    }
    const shortId = entry.id.replace(/^(route|post|action):/, '')
    if (pinnedSet.has(shortId) || pinnedSet.has(entry.id)) {
      totalScore += 6
    }

    scored.push({
      entry: {
        ...entry,
        score: totalScore,
        matchedField: primaryField || 'title',
      },
      score: totalScore,
    })
  }

  const kindOrder: Record<HubSearchEntry['kind'], number> = {
    route: 0,
    action: 1,
    post: 2,
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    if (a.entry.kind !== b.entry.kind) return kindOrder[a.entry.kind] - kindOrder[b.entry.kind]
    return (b.entry.updatedAt ?? 0) - (a.entry.updatedAt ?? 0)
  })

  return scored.slice(0, limit).map((item) => item.entry)
}

export function highlightSearchMatch(
  text: string,
  rawQuery: string,
): HubSearchHighlightSegment[] {
  if (!text) return []
  const parsed = parseHubSearchQuery(rawQuery)
  const terms = [...parsed.tokens]
  if (parsed.tagFilter && !terms.includes(parsed.tagFilter)) {
    terms.push(parsed.tagFilter)
  }
  const validTerms = Array.from(new Set(terms.filter((t) => t.length > 0))).sort(
    (a, b) => b.length - a.length,
  )
  if (validTerms.length === 0) {
    return [{ text, matched: false }]
  }

  const lowerText = text.toLowerCase()
  const matchedMask = new Uint8Array(text.length)

  for (const term of validTerms) {
    let startIdx = 0
    while (startIdx < lowerText.length) {
      const idx = lowerText.indexOf(term, startIdx)
      if (idx === -1) break
      for (let i = idx; i < idx + term.length; i += 1) {
        matchedMask[i] = 1
      }
      startIdx = idx + Math.max(1, term.length)
    }
  }

  const segments: HubSearchHighlightSegment[] = []
  let cursor = 0
  while (cursor < text.length) {
    const isMatched = matchedMask[cursor] === 1
    let end = cursor + 1
    while (end < text.length && (matchedMask[end] === 1) === isMatched) {
      end += 1
    }
    segments.push({
      text: text.slice(cursor, end),
      matched: isMatched,
    })
    cursor = end
  }

  return segments
}

export function extractPopularPostTags(
  posts: readonly PostSummary[],
  limit = 8,
): { tag: string; count: number }[] {
  const counts = new Map<string, { display: string; count: number }>()
  for (const post of posts) {
    if (!post.tags) continue
    const seenInPost = new Set<string>()
    for (const raw of post.tags.split(',')) {
      const trimmed = raw.trim()
      if (!trimmed) continue
      const key = trimmed.toLowerCase()
      if (seenInPost.has(key)) continue
      seenInPost.add(key)
      const prev = counts.get(key)
      if (prev) {
        prev.count += 1
      } else {
        counts.set(key, { display: trimmed, count: 1 })
      }
    }
  }
  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count || a.display.localeCompare(b.display))
    .slice(0, Math.max(1, limit))
    .map((item) => ({ tag: item.display, count: item.count }))
}

export function recordSearchHistory(
  history: readonly string[],
  query: string,
  maxItems = 6,
): string[] {
  const normalized = query.trim().replace(/\s+/g, ' ')
  if (normalized.length < 2) {
    return history.slice(0, Math.max(1, maxItems))
  }
  const lower = normalized.toLowerCase()
  const filtered = history.filter((item) => item.trim().toLowerCase() !== lower)
  return [normalized, ...filtered].slice(0, Math.max(1, maxItems))
}

