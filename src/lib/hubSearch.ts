import type { PostSummary } from './api.ts'
import { safeStorage } from '../utils.ts'

export type HubSearchKind = 'route' | 'post' | 'action'
export type HubSearchScope = 'all' | 'route' | 'post' | 'action'
export type HubSearchCategory = 'core' | 'life' | 'content' | 'action'
export type HubSearchSortMode = 'relevance' | 'newest' | 'kind'

export type PostInput = PostSummary

export interface HubSearchHighlightSegment {
  text: string
  matched: boolean
}

export type HighlightSegment = HubSearchHighlightSegment

export interface HubSearchEntry {
  id: string
  title: string
  subtitle: string
  to: string
  kind: HubSearchKind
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
  authorFilter?: string | null
  categoryFilter?: HubSearchCategory | null
  excludedTerms?: string[]
  cleanQuery: string
  tokens: string[]
}

export type ParsedHubQuery = ParsedHubSearchQuery

export interface SearchHubEntriesV2Options {
  scope?: HubSearchScope
  recentRoutes?: readonly string[]
  pinnedIds?: readonly string[]
  usageCounts?: Readonly<Record<string, number>>
  sortMode?: HubSearchSortMode
  limit?: number
}

export interface HubInstantAnswer {
  type: 'math' | 'date' | 'anniversary' | 'unit' | 'currency' | 'color'
  title: string
  primaryValue: string
  subtitle: string
  copyText: string
}

export interface HubCommandMacro {
  id: string
  trigger: string
  label: string
  description: string
  expandedQuery: string
  targetRoute?: string
}

export const HUB_SEARCH_HISTORY_STORAGE_KEY = 'tangwz:hub-search-history'
export const HUB_PINNED_QUERIES_STORAGE_KEY = 'tangwz:hub-search-pins'
export const HUB_USAGE_COUNTS_STORAGE_KEY = 'tangwz:hub-search-usage'

export const HUB_COMMAND_MACROS: readonly HubCommandMacro[] = [
  {
    id: 'macro:night',
    trigger: 'macro:night',
    label: '夜间沉浸阅读',
    description: '检索极简模式与夜间小窝入口',
    expandedQuery: '极简 小窝',
    targetRoute: '/nest',
  },
  {
    id: 'macro:trip-prep',
    trigger: 'macro:trip',
    label: '出行筹备联查',
    description: '快速定位旅行足迹、预算与待办清单',
    expandedQuery: '旅行 清单',
    targetRoute: '/trips',
  },
  {
    id: 'macro:anniv-review',
    trigger: 'macro:love',
    label: '恋爱回顾工作流',
    description: '直达情侣空间与年度回忆册',
    expandedQuery: '情侣 回忆册',
    targetRoute: '/memories',
  },
] as const

/**
 * 站内核心词条的拼音首字母与常用别名映射表（v3）
 */
const PINYIN_AND_ALIAS_MAP: Record<string, string[]> = {
  'route:tangwz': ['twz', 'tangwz', 'zy', 'grzy', '个人主页'],
  'route:lixq': ['lxq', 'lixq', 'zy', 'grzy', '个人主页'],
  'route:blog': ['bk', 'blog', 'wz', 'sb', '博客文章', '随笔'],
  'route:love': ['ql', 'qlkj', 'love', 'couple', 'jnr', 'dt', '情侣空间', '纪念日'],
  'route:trips': ['yjcf', 'lx', 'lxzj', 'xc', 'travel', 'trips', '一起出发', '旅行足迹', '行程预算'],
  'route:memories': ['hyc', 'ndhyc', 'yb', 'yearbook', 'memories', '年度回忆册'],
  'route:todos': ['db', 'xzds', 'qd', 'todo', 'todos', '想做的事', '共同清单'],
  'route:guestbook': ['lyb', 'ly', 'gb', 'guestbook', '留言板', '访客留言'],
  'route:about': ['gy', 'gybz', 'js', 'about', '关于本站', '站点介绍'],
  'route:nest': ['xw', 'wmdxw', 'mao', 'cat', 'nest', '3d', '我们的小窝', '三维小窝'],
  'action:toggle-minimal': ['jj', 'jjms', 'qhjj', 'minimal', '极简模式', '切换极简'],
  'action:roll-food': ['csm', 'sjms', 'food', 'eat', '今天吃什么', '随机美食'],
  'action:open-trips': ['lxzj', 'yjcf', 'lx', '打开旅行足迹'],
  'action:open-memories': ['hyc', 'ndhyc', 'yb', '前往年度回忆册'],
  'action:write-guestbook': ['xly', 'lyb', 'ly', '写新留言'],
  'action:open-admin': ['gl', 'ht', 'glt', 'fbwz', 'admin', '撰写管理台'],
}

const TERM_ALIAS_EXPANSIONS: Record<string, string[]> = {
  ql: ['情侣', '情侣空间'],
  qlkj: ['情侣空间', '日常与纪念日'],
  love: ['情侣空间', '纪念日', '恋爱'],
  yjcf: ['一起出发', '旅行足迹', '行程'],
  lx: ['旅行', '一起出发', '行程'],
  travel: ['一起出发', '旅行计划', '旅行足迹'],
  lyb: ['留言板', '访客留言', '写新留言'],
  gb: ['留言板', 'guestbook'],
  hyc: ['年度回忆册', '回忆册', '年度记录'],
  ndhyc: ['年度回忆册'],
  yb: ['年度回忆册', 'yearbook'],
  xw: ['我们的小窝', '三维小窝'],
  nest: ['我们的小窝', '三维小窝', '3d'],
  '3d': ['我们的小窝', '三维小窝', 'three'],
  db: ['想做的事', '待办', '共同清单'],
  xzds: ['想做的事', '共同清单'],
  todo: ['想做的事', '待办', '清单'],
  gy: ['关于', '关于本站', '站点介绍'],
  about: ['关于', '站点介绍'],
  bk: ['博客', 'blog', '文章'],
  blog: ['博客', '文章', '随笔'],
  jj: ['极简', '极简模式', '切换极简模式'],
  jjms: ['极简模式', '切换极简模式'],
  csm: ['吃什么', '随机今天吃什么'],
  gl: ['管理', '进入撰写与管理台'],
}

export function buildRouteEntries(tangwzName = 'Tangwz', lixqName = 'Lixq'): HubSearchEntry[] {
  return [
    { id: 'route:tangwz', title: tangwzName, subtitle: '个人主页 · /tangwz', to: '/tangwz', kind: 'route', category: 'core', keywords: ['tangwz', '主页', '个人主页', ...(PINYIN_AND_ALIAS_MAP['route:tangwz'] ?? [])] },
    { id: 'route:lixq', title: lixqName, subtitle: '个人主页 · /lixq', to: '/lixq', kind: 'route', category: 'core', keywords: ['lixq', '主页', '个人主页', ...(PINYIN_AND_ALIAS_MAP['route:lixq'] ?? [])] },
    { id: 'route:blog', title: 'Blog', subtitle: '博客文章 · /blog', to: '/blog', kind: 'route', category: 'content', keywords: ['blog', '博客', '文章', '随笔', ...(PINYIN_AND_ALIAS_MAP['route:blog'] ?? [])] },
    { id: 'route:love', title: '情侣空间', subtitle: '日常与纪念日 · /love', to: '/love', kind: 'route', category: 'core', keywords: ['love', '情侣', '空间', 'couple', '动态', ...(PINYIN_AND_ALIAS_MAP['route:love'] ?? [])] },
    { id: 'route:trips', title: '一起出发', subtitle: '旅行计划 · /trips', to: '/trips', kind: 'route', category: 'life', keywords: ['travel', 'trips', '旅行', '出发', '行程', ...(PINYIN_AND_ALIAS_MAP['route:trips'] ?? [])] },
    { id: 'route:memories', title: '年度回忆册', subtitle: '年度记录 · /memories', to: '/memories', kind: 'route', category: 'life', keywords: ['yearbook', 'memories', '回忆', '年度', '回忆册', ...(PINYIN_AND_ALIAS_MAP['route:memories'] ?? [])] },
    { id: 'route:todos', title: '想做的事', subtitle: '共同清单 · /todos', to: '/todos', kind: 'route', category: 'life', keywords: ['todos', 'todo', '想做的事', '待办', '清单', ...(PINYIN_AND_ALIAS_MAP['route:todos'] ?? [])] },
    { id: 'route:guestbook', title: '留言板', subtitle: '访客留言 · /guestbook', to: '/guestbook', kind: 'route', category: 'content', keywords: ['guestbook', '留言', '留言板', ...(PINYIN_AND_ALIAS_MAP['route:guestbook'] ?? [])] },
    { id: 'route:about', title: '关于', subtitle: '站点介绍 · /about', to: '/about', kind: 'route', category: 'core', keywords: ['about', '关于', '介绍', ...(PINYIN_AND_ALIAS_MAP['route:about'] ?? [])] },
    { id: 'route:nest', title: '我们的小窝', subtitle: '三维小窝 · /nest', to: '/nest', kind: 'route', category: 'life', keywords: ['nest', '小窝', '猫', '3d', ...(PINYIN_AND_ALIAS_MAP['route:nest'] ?? [])] },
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
      keywords: ['minimal', '极简', '切换', '专注', '模式', ...(PINYIN_AND_ALIAS_MAP['action:toggle-minimal'] ?? [])],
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
      keywords: ['food', 'eat', '吃什么', '随机', '抽签', '美食', ...(PINYIN_AND_ALIAS_MAP['action:roll-food'] ?? [])],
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
      keywords: ['trips', 'travel', '旅行', '足迹', '出发', ...(PINYIN_AND_ALIAS_MAP['action:open-trips'] ?? [])],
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
      keywords: ['memories', 'yearbook', '回忆册', '年度', ...(PINYIN_AND_ALIAS_MAP['action:open-memories'] ?? [])],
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
      keywords: ['guestbook', '留言', '写留言', ...(PINYIN_AND_ALIAS_MAP['action:write-guestbook'] ?? [])],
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
      keywords: ['admin', '管理', '后台', '写文章', '发布', ...(PINYIN_AND_ALIAS_MAP['action:open-admin'] ?? [])],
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

/**
 * 子序列模糊匹配（如 "情侣册" 命中 "情侣年度回忆册"，"旅预" 命中 "旅行预算"）
 */
export function isSubsequenceMatch(queryToken: string, targetText: string): boolean {
  const q = queryToken.trim().toLowerCase()
  const t = targetText.toLowerCase()
  if (q.length < 2 || q.length > t.length) return false
  if (t.includes(q)) return true
  let qi = 0
  for (let ti = 0; ti < t.length && qi < q.length; ti += 1) {
    if (t[ti] === q[qi]) {
      qi += 1
    }
  }
  return qi === q.length
}

/**
 * 计算三期拼音首字母、同义别名与字符子序列模糊匹配加分
 */
export function computeFuzzyTokenScore(
  entry: HubSearchEntry,
  rawToken: string,
): { score: number; matchedField: string } {
  const q = rawToken.trim().toLowerCase()
  if (!q) return { score: 0, matchedField: '' }

  // 1. 内置条目级拼音/别名表命中
  const entryAliases = PINYIN_AND_ALIAS_MAP[entry.id]
  if (entryAliases) {
    if (entryAliases.some((a) => a.toLowerCase() === q)) {
      return { score: 62, matchedField: 'alias' }
    }
    if (q.length >= 2 && entryAliases.some((a) => a.toLowerCase().startsWith(q))) {
      return { score: 48, matchedField: 'alias' }
    }
  }

  // 2. 通用术语/拼音缩写扩展命中
  const expansions = TERM_ALIAS_EXPANSIONS[q]
  if (expansions && expansions.length > 0) {
    const titleLower = entry.title.toLowerCase()
    const subLower = entry.subtitle.toLowerCase()
    const kwList = (entry.keywords ?? []).map((k) => k.toLowerCase())
    const tagList = (entry.tags ?? []).map((t) => t.toLowerCase())

    for (const exp of expansions) {
      const expLower = exp.toLowerCase()
      if (titleLower.includes(expLower)) return { score: 60, matchedField: 'alias' }
      if (tagList.some((t) => t.includes(expLower))) return { score: 52, matchedField: 'tag' }
      if (kwList.some((k) => k.includes(expLower))) return { score: 48, matchedField: 'keyword' }
      if (subLower.includes(expLower)) return { score: 36, matchedField: 'subtitle' }
    }
  }

  // 3. 字符子序列匹配（针对 ≥2 字符缩写词，如 "情侣册" -> "情侣年度回忆册"、"旅预" -> "旅行预算"）
  if (q.length >= 2) {
    if (isSubsequenceMatch(q, entry.title)) {
      return { score: 42, matchedField: 'fuzzy-title' }
    }
    if ((entry.tags ?? []).some((tag) => isSubsequenceMatch(q, tag))) {
      return { score: 36, matchedField: 'fuzzy-tag' }
    }
    if ((entry.keywords ?? []).some((kw) => isSubsequenceMatch(q, kw))) {
      return { score: 32, matchedField: 'fuzzy-keyword' }
    }
    if (isSubsequenceMatch(q, entry.subtitle)) {
      return { score: 22, matchedField: 'fuzzy-subtitle' }
    }
  }

  return { score: 0, matchedField: '' }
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

  return computeFuzzyTokenScore(entry, q)
}

export function scoreEntry(entry: HubSearchEntry, q: string): number {
  return scoreEntryWithField(entry, q.trim().toLowerCase()).score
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

export const searchHubEntries = rankHubSearch

export function parseHubSearchQuery(rawQuery: string): ParsedHubSearchQuery {
  let rest = rawQuery.trim()
  let scope: HubSearchScope | null = null
  let tagFilter: string | null = null
  let authorFilter: string | null = null
  let categoryFilter: HubSearchCategory | null = null
  const excludedTerms: string[] = []

  // Macro expansion check
  const matchedMacro = HUB_COMMAND_MACROS.find((m) => m.trigger.toLowerCase() === rest.toLowerCase())
  if (matchedMacro) {
    rest = matchedMacro.expandedQuery
  }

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
    if (lower.startsWith('author:') && authorFilter === null) {
      const val = token.slice(7).trim().toLowerCase()
      if (val) {
        authorFilter = val
        continue
      }
    }
    if ((lower.startsWith('cat:') || lower.startsWith('category:')) && categoryFilter === null) {
      const val = token.slice(token.indexOf(':') + 1).trim().toLowerCase()
      if (val === 'core' || val === 'life' || val === 'content' || val === 'action') {
        categoryFilter = val
        continue
      }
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
    if ((token.startsWith('-') || token.startsWith('!')) && token.length > 1 && !/^-\d/.test(token)) {
      const ex = token.slice(1).trim().toLowerCase()
      if (ex) {
        excludedTerms.push(ex)
        continue
      }
    }
    cleanTokens.push(lower)
  }

  return {
    scope,
    tagFilter,
    authorFilter,
    categoryFilter,
    excludedTerms,
    cleanQuery: cleanTokens.join(' '),
    tokens: cleanTokens,
  }
}

export function sortHubSearchEntries(
  entries: HubSearchEntry[],
  mode: HubSearchSortMode = 'relevance',
  rawQuery?: string,
): HubSearchEntry[] {
  const kindOrder: Record<HubSearchEntry['kind'], number> = {
    route: 0,
    action: 1,
    post: 2,
  }
  const qLower = rawQuery?.trim().toLowerCase() ?? ''

  return [...entries].sort((a, b) => {
    if (mode === 'newest') {
      const aTime = a.updatedAt ?? 0
      const bTime = b.updatedAt ?? 0
      if (bTime !== aTime) return bTime - aTime
      const aScore = a.score ?? (qLower ? scoreEntry(a, qLower) : 0)
      const bScore = b.score ?? (qLower ? scoreEntry(b, qLower) : 0)
      if (bScore !== aScore) return bScore - aScore
      return kindOrder[a.kind] - kindOrder[b.kind]
    }

    if (mode === 'kind') {
      if (a.kind !== b.kind) return kindOrder[a.kind] - kindOrder[b.kind]
      const aScore = a.score ?? (qLower ? scoreEntry(a, qLower) : 0)
      const bScore = b.score ?? (qLower ? scoreEntry(b, qLower) : 0)
      if (bScore !== aScore) return bScore - aScore
      return (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
    }

    // relevance
    const aScore = a.score ?? (qLower ? scoreEntry(a, qLower) : 0)
    const bScore = b.score ?? (qLower ? scoreEntry(b, qLower) : 0)
    if (bScore !== aScore) return bScore - aScore
    if (a.kind !== b.kind) return kindOrder[a.kind] - kindOrder[b.kind]
    return (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
  })
}

export function searchHubEntriesV2(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  options: SearchHubEntriesV2Options = {},
): HubSearchEntry[] {
  const limit = Math.max(1, options.limit ?? 12)
  const sortMode = options.sortMode ?? 'relevance'
  const parsed = parseHubSearchQuery(rawQuery)
  const effectiveScope: HubSearchScope = parsed.scope ?? options.scope ?? 'all'
  const recentSet = new Set(options.recentRoutes ?? [])
  const pinnedSet = new Set(options.pinnedIds ?? [])

  const scopeFiltered = entries.filter((entry) => {
    if (effectiveScope !== 'all' && entry.kind !== effectiveScope) return false
    if (parsed.categoryFilter && entry.category !== parsed.categoryFilter) return false
    if (parsed.authorFilter) {
      const kws = (entry.keywords ?? []).map((k) => k.toLowerCase())
      const titleLower = entry.title.toLowerCase()
      if (!kws.some((k) => k.includes(parsed.authorFilter!)) && !titleLower.includes(parsed.authorFilter!)) {
        return false
      }
    }
    if (parsed.tagFilter) {
      const tags = entry.tags ?? []
      const matchedTag = tags.some((tag) => tag.toLowerCase().includes(parsed.tagFilter!))
      if (!matchedTag) return false
    }
    if (parsed.excludedTerms && parsed.excludedTerms.length > 0) {
      const haystack = `${entry.title} ${entry.subtitle} ${(entry.tags ?? []).join(' ')} ${(entry.keywords ?? []).join(' ')}`.toLowerCase()
      if (parsed.excludedTerms.some((ex) => haystack.includes(ex))) {
        return false
      }
    }
    return true
  })

  if (parsed.tokens.length === 0) {
    if (parsed.scope === 'action' || parsed.authorFilter || parsed.categoryFilter || (parsed.excludedTerms && parsed.excludedTerms.length > 0)) {
      const base = scopeFiltered.map((entry) => ({
        ...entry,
        score: 80,
        matchedField: parsed.scope === 'action' ? 'action' : 'filter',
      }))
      return sortHubSearchEntries(base, sortMode, rawQuery).slice(0, limit)
    }
    if (parsed.tagFilter) {
      const base = scopeFiltered.map((entry) => ({
        ...entry,
        score: 65,
        matchedField: 'tag',
      }))
      return sortHubSearchEntries(base, sortMode, rawQuery).slice(0, limit)
    }
    if (parsed.scope === 'route' || parsed.scope === 'post') {
      const base = scopeFiltered.map((entry) => ({
        ...entry,
        score: 60,
        matchedField: parsed.scope!,
      }))
      return sortHubSearchEntries(base, sortMode, rawQuery).slice(0, limit)
    }
    return []
  }

  const scored: HubSearchEntry[] = []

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
    const usageFreq = options.usageCounts?.[entry.id] ?? options.usageCounts?.[entry.to] ?? 0
    if (usageFreq > 0) {
      totalScore += Math.min(18, usageFreq * 3)
    }

    scored.push({
      ...entry,
      score: totalScore,
      matchedField: primaryField || 'title',
    })
  }

  return sortHubSearchEntries(scored, sortMode, rawQuery).slice(0, limit)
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
    let foundDirect = false
    let startIdx = 0
    while (startIdx < lowerText.length) {
      const idx = lowerText.indexOf(term, startIdx)
      if (idx === -1) break
      foundDirect = true
      for (let i = idx; i < idx + term.length; i += 1) {
        matchedMask[i] = 1
      }
      startIdx = idx + Math.max(1, term.length)
    }

    // 若未直接连续命中且符合子序列匹配，标记子序列字符位
    if (!foundDirect && term.length >= 2 && isSubsequenceMatch(term, lowerText)) {
      let qi = 0
      for (let ti = 0; ti < lowerText.length && qi < term.length; ti += 1) {
        if (lowerText[ti] === term[qi]) {
          matchedMask[ti] = 1
          qi += 1
        }
      }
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

export function loadSearchHistory(maxItems = 6): string[] {
  const raw = safeStorage.get(HUB_SEARCH_HISTORY_STORAGE_KEY)
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return parsed
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .slice(0, Math.max(1, maxItems))
    }
  } catch {
    // 忽略损坏缓存
  }
  return []
}

export function saveSearchHistory(history: readonly string[]): void {
  safeStorage.set(HUB_SEARCH_HISTORY_STORAGE_KEY, JSON.stringify([...history]))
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

export function loadPinnedQueries(maxItems = 8): string[] {
  const raw = safeStorage.get(HUB_PINNED_QUERIES_STORAGE_KEY)
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return parsed
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .slice(0, Math.max(1, maxItems))
    }
  } catch {
    // 忽略损坏缓存
  }
  return []
}

export function togglePinnedQuery(
  current: string[],
  query: string,
  maxItems = 8,
): string[] {
  const normalized = query.trim().replace(/\s+/g, ' ')
  if (!normalized) return current.slice(0, Math.max(1, maxItems))
  const lower = normalized.toLowerCase()
  const exists = current.some((item) => item.trim().toLowerCase() === lower)
  const next = exists
    ? current.filter((item) => item.trim().toLowerCase() !== lower)
    : [normalized, ...current]
  const capped = next.slice(0, Math.max(1, maxItems))
  safeStorage.set(HUB_PINNED_QUERIES_STORAGE_KEY, JSON.stringify(capped))
  return capped
}

/**
 * 安全递归下降算术求值器（支持 +, -, *, /, %, 括号与小数，严禁 eval / Function）
 */
function evaluateSafeArithmetic(expr: string): number | null {
  const cleaned = expr.replace(/\s+/g, '')
  if (!cleaned || !/^[0-9+\-*/%.()]+$/.test(cleaned)) return null
  // 必须至少包含一个运算符或显式算式结构
  if (!/[+\-*/%]/.test(cleaned)) return null

  let pos = 0

  function parseExpression(): number | null {
    let left = parseTerm()
    if (left === null) return null
    while (pos < cleaned.length) {
      const op = cleaned[pos]
      if (op !== '+' && op !== '-') break
      pos += 1
      const right = parseTerm()
      if (right === null) return null
      left = op === '+' ? left + right : left - right
    }
    return left
  }

  function parseTerm(): number | null {
    let left = parseFactor()
    if (left === null) return null
    while (pos < cleaned.length) {
      const op = cleaned[pos]
      if (op !== '*' && op !== '/' && op !== '%') break
      pos += 1
      const right = parseFactor()
      if (right === null) return null
      if ((op === '/' || op === '%') && right === 0) return null
      if (op === '*') left *= right
      else if (op === '/') left /= right
      else left %= right
    }
    return left
  }

  function parseFactor(): number | null {
    if (pos >= cleaned.length) return null
    const ch = cleaned[pos]
    if (ch === '+' || ch === '-') {
      pos += 1
      const val = parseFactor()
      if (val === null) return null
      return ch === '-' ? -val : val
    }
    if (ch === '(') {
      pos += 1
      const val = parseExpression()
      if (val === null || cleaned[pos] !== ')') return null
      pos += 1
      return val
    }
    const start = pos
    let dotCount = 0
    while (pos < cleaned.length) {
      const c = cleaned[pos]!
      if (c >= '0' && c <= '9') {
        pos += 1
      } else if (c === '.') {
        dotCount += 1
        if (dotCount > 1) return null
        pos += 1
      } else {
        break
      }
    }
    if (pos === start) return null
    const numStr = cleaned.slice(start, pos)
    if (numStr === '.') return null
    const num = Number(numStr)
    return Number.isFinite(num) ? num : null
  }

  const result = parseExpression()
  if (result === null || pos !== cleaned.length || !Number.isFinite(result)) return null
  return result
}

function formatNumberResult(val: number): string {
  const rounded = Math.round((val + Number.EPSILON) * 1e6) / 1e6
  return String(rounded)
}

function parseYmdUtc(ymd: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim())
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const dt = new Date(Date.UTC(year, month - 1, day))
  if (
    dt.getUTCFullYear() !== year
    || dt.getUTCMonth() !== month - 1
    || dt.getUTCDate() !== day
  ) {
    return null
  }
  return dt.getTime()
}

function getTodayUtcMs(nowMs = Date.now()): number {
  const now = new Date(nowMs)
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
}

/**
 * Hub 即时内联工具指令（算式计算、恋爱纪念日天数与里程碑、指定日期倒数/累计）
 */
export function evaluateHubInstantCommand(
  rawQuery: string,
  options?: { anniversary?: string; nowMs?: number },
): HubInstantAnswer | null {
  const trimmed = rawQuery.trim()
  if (!trimmed) return null

  const nowMs = options?.nowMs ?? Date.now()
  const todayUtc = getTodayUtcMs(nowMs)

  // 1. 恋爱纪念日速查
  const lower = trimmed.toLowerCase()
  if (
    lower === '纪念日'
    || lower === '恋爱纪念日'
    || lower === '在一起'
    || lower === 'days'
    || lower === 'love days'
    || lower === 'anniversary'
  ) {
    const annivStr = options?.anniversary?.trim() || '2024-05-20'
    const annivUtc = parseYmdUtc(annivStr) ?? parseYmdUtc('2024-05-20')!
    const diffDays = Math.floor((todayUtc - annivUtc) / 86_400_000)
    const totalDays = Math.max(1, diffDays + 1)
    const nextHundred = Math.ceil(totalDays / 100) * 100
    const toNextHundred = nextHundred - totalDays
    const years = Math.floor(totalDays / 365)
    const nextYearDays = (years + 1) * 365 - totalDays

    return {
      type: 'anniversary',
      title: `恋爱纪念日 · 始于 ${annivStr}`,
      primaryValue: `已相伴 ${totalDays} 天`,
      subtitle:
        toNextHundred === 0
          ? `今天正是第 ${nextHundred} 天整里程碑！距 ${years + 1} 周年还有 ${nextYearDays} 天`
          : `距第 ${nextHundred} 天纪念还有 ${toNextHundred} 天 · 距 ${years + 1} 周年约 ${nextYearDays} 天`,
      copyText: `自 ${annivStr} 起已相伴 ${totalDays} 天`,
    }
  }

  // 2. 指定日期倒计时 / 天数差 (date:YYYY-MM-DD)
  if (lower.startsWith('date:')) {
    const datePart = trimmed.slice(5).trim()
    const targetUtc = parseYmdUtc(datePart)
    if (targetUtc !== null) {
      const deltaDays = Math.round((targetUtc - todayUtc) / 86_400_000)
      if (deltaDays === 0) {
        return {
          type: 'date',
          title: `日期速算 · ${datePart}`,
          primaryValue: '就是今天 (0 天)',
          subtitle: '目标日期与今日相同',
          copyText: `${datePart} 就是今天`,
        }
      }
      if (deltaDays > 0) {
        return {
          type: 'date',
          title: `目标日倒计时 · ${datePart}`,
          primaryValue: `还有 ${deltaDays} 天`,
          subtitle: `距离 ${datePart} 剩余 ${deltaDays} 天（约 ${(deltaDays / 7).toFixed(1)} 周）`,
          copyText: `距离 ${datePart} 还有 ${deltaDays} 天`,
        }
      }
      const passed = Math.abs(deltaDays)
      return {
        type: 'date',
        title: `日期累计 · ${datePart}`,
        primaryValue: `已过去 ${passed} 天`,
        subtitle: `自 ${datePart} 至今已 ${passed} 天（含首尾共 ${passed + 1} 天）`,
        copyText: `自 ${datePart} 至今已过去 ${passed} 天`,
      }
    }
  }

  // 3. 数学算式速算（支持 = 开头、calc: 开头或纯四则运算表达式）
  let mathCandidate = ''
  if (trimmed.startsWith('=')) {
    mathCandidate = trimmed.slice(1).trim()
  } else if (lower.startsWith('calc:')) {
    mathCandidate = trimmed.slice(5).trim()
  } else if (/^[0-9(][0-9+\-*/%.()\s]*[0-9)]$/.test(trimmed) && /[+\-*/%]/.test(trimmed)) {
    // 排除纯 YYYY-MM-DD 日期格式被当作减法
    if (!/^\d{4}-\d{1,2}-\d{1,2}$/.test(trimmed)) {
      mathCandidate = trimmed
    }
  }

  if (mathCandidate) {
    const val = evaluateSafeArithmetic(mathCandidate)
    if (val !== null) {
      const formatted = formatNumberResult(val)
      return {
        type: 'math',
        title: `即时计算 · ${mathCandidate}`,
        primaryValue: `= ${formatted}`,
        subtitle: '安全算术引擎 · 点击或按复制按钮即可复制计算结果',
        copyText: formatted,
      }
    }
  }

  // 4. 四期：外币与单位即时换算 (如 "100 usd", "10000 jpy to cny", "50 km to mi", "25 c to f")
  const fxRates: Record<string, { name: string; toCny: number }> = {
    usd: { name: '美元 (USD)', toCny: 7.2 },
    jpy: { name: '日元 (JPY)', toCny: 0.048 },
    eur: { name: '欧元 (EUR)', toCny: 7.8 },
    hkd: { name: '港币 (HKD)', toCny: 0.92 },
    thb: { name: '泰铢 (THB)', toCny: 0.21 },
    cny: { name: '人民币 (CNY)', toCny: 1 },
    rmb: { name: '人民币 (CNY)', toCny: 1 },
  }
  const fxMatch = /^(\d+(?:\.\d+)?)\s*(usd|jpy|eur|hkd|thb|cny|rmb)(?:\s*(?:to|in|->|=)?\s*(usd|jpy|eur|hkd|thb|cny|rmb))?$/i.exec(trimmed)
  if (fxMatch) {
    const amount = Number(fxMatch[1])
    const fromCode = fxMatch[2]!.toLowerCase()
    const toCode = (fxMatch[3] || (fromCode === 'cny' || fromCode === 'rmb' ? 'usd' : 'cny')).toLowerCase()
    const fromMeta = fxRates[fromCode]
    const toMeta = fxRates[toCode]
    if (fromMeta && toMeta && Number.isFinite(amount)) {
      const inCny = amount * fromMeta.toCny
      const targetVal = Math.round((inCny / toMeta.toCny) * 100) / 100
      return {
        type: 'currency',
        title: `汇率速算 · ${fromMeta.name} → ${toMeta.name}`,
        primaryValue: `${targetVal.toFixed(2)} ${toCode.toUpperCase()}`,
        subtitle: `${amount} ${fromCode.toUpperCase()} ≈ ¥${inCny.toFixed(2)} CNY`,
        copyText: `${targetVal.toFixed(2)} ${toCode.toUpperCase()}`,
      }
    }
  }

  const unitMatch = /^(-?\d+(?:\.\d+)?)\s*(km|mi|kg|lb|c|f)(?:\s*(?:to|in|->)?\s*(km|mi|kg|lb|c|f))?$/i.exec(trimmed)
  if (unitMatch) {
    const val = Number(unitMatch[1])
    const uFrom = unitMatch[2]!.toLowerCase()
    if (uFrom === 'km') {
      const mi = (val * 0.621371).toFixed(2)
      return {
        type: 'unit',
        title: `里程换算 · ${val} 公里 (km)`,
        primaryValue: `${mi} 英里 (mi)`,
        subtitle: '1 km ≈ 0.6214 mi',
        copyText: `${mi} mi`,
      }
    }
    if (uFrom === 'mi') {
      const km = (val / 0.621371).toFixed(2)
      return {
        type: 'unit',
        title: `里程换算 · ${val} 英里 (mi)`,
        primaryValue: `${km} 公里 (km)`,
        subtitle: '1 mi ≈ 1.6093 km',
        copyText: `${km} km`,
      }
    }
    if (uFrom === 'kg') {
      const lb = (val * 2.20462).toFixed(2)
      return {
        type: 'unit',
        title: `重量换算 · ${val} 千克 (kg)`,
        primaryValue: `${lb} 磅 (lb)`,
        subtitle: '1 kg ≈ 2.2046 lb',
        copyText: `${lb} lb`,
      }
    }
    if (uFrom === 'lb') {
      const kg = (val / 2.20462).toFixed(2)
      return {
        type: 'unit',
        title: `重量换算 · ${val} 磅 (lb)`,
        primaryValue: `${kg} 千克 (kg)`,
        subtitle: '1 lb ≈ 0.4536 kg',
        copyText: `${kg} kg`,
      }
    }
    if (uFrom === 'c') {
      const f = ((val * 9) / 5 + 32).toFixed(1)
      return {
        type: 'unit',
        title: `温度换算 · ${val}°C`,
        primaryValue: `${f}°F`,
        subtitle: '摄氏度转华氏度',
        copyText: `${f}°F`,
      }
    }
    if (uFrom === 'f') {
      const c = (((val - 32) * 5) / 9).toFixed(1)
      return {
        type: 'unit',
        title: `温度换算 · ${val}°F`,
        primaryValue: `${c}°C`,
        subtitle: '华氏度转摄氏度',
        copyText: `${c}°C`,
      }
    }
  }

  // 5. 四期：HEX 色彩解析预览 (如 "#6366f1" 或 "color:#ec4899")
  const hexMatch = /^(?:color:)?#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(trimmed)
  if (hexMatch) {
    let hex = hexMatch[1]!.toLowerCase()
    if (hex.length === 3) {
      hex = `${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`
    }
    const r = Number.parseInt(hex.slice(0, 2), 16)
    const g = Number.parseInt(hex.slice(2, 4), 16)
    const b = Number.parseInt(hex.slice(4, 6), 16)
    const rgbText = `rgb(${r}, ${g}, ${b})`
    return {
      type: 'color',
      title: `色彩速查 · #${hex.toUpperCase()}`,
      primaryValue: rgbText,
      subtitle: `HEX #${hex.toUpperCase()} · 红 ${r} / 绿 ${g} / 蓝 ${b}`,
      copyText: rgbText,
    }
  }

  return null
}

export function recordEntryUsage(
  counts: Readonly<Record<string, number>>,
  entryId: string,
): Record<string, number> {
  const key = entryId.trim()
  if (!key) return { ...counts }
  const next: Record<string, number> = {
    ...counts,
    [key]: (counts[key] ?? 0) + 1,
  }
  safeStorage.set(HUB_USAGE_COUNTS_STORAGE_KEY, JSON.stringify(next))
  return next
}

// ============================================================================
// 五期：结构化过滤胶囊解析、命中原因说明与快捷键提示
// ============================================================================

export interface HubSearchFilterChip {
  key: 'scope' | 'tag' | 'author' | 'category' | 'exclude'
  label: string
  token: string
}

export interface HubSearchQueryDescription {
  chips: HubSearchFilterChip[]
  cleanQuery: string
  hasFilters: boolean
}

const SCOPE_LABELS: Record<HubSearchScope, string> = {
  all: '全部',
  route: '页面',
  post: '文章',
  action: '指令',
}

const CATEGORY_LABELS: Record<HubSearchCategory, string> = {
  core: '核心',
  life: '生活',
  content: '内容',
  action: '动作',
}

export function describeHubSearchQuery(rawQuery: string): HubSearchQueryDescription {
  const parsed = parseHubSearchQuery(rawQuery)
  const chips: HubSearchFilterChip[] = []

  if (parsed.scope && parsed.scope !== 'all') {
    chips.push({
      key: 'scope',
      label: `范围:${SCOPE_LABELS[parsed.scope]}`,
      token: `type:${parsed.scope}`,
    })
  }
  if (parsed.tagFilter) {
    chips.push({
      key: 'tag',
      label: `标签:#${parsed.tagFilter}`,
      token: `#${parsed.tagFilter}`,
    })
  }
  if (parsed.authorFilter) {
    chips.push({
      key: 'author',
      label: `作者:@${parsed.authorFilter}`,
      token: `@${parsed.authorFilter}`,
    })
  }
  if (parsed.categoryFilter) {
    chips.push({
      key: 'category',
      label: `分类:${CATEGORY_LABELS[parsed.categoryFilter]}`,
      token: `cat:${parsed.categoryFilter}`,
    })
  }
  if (parsed.excludedTerms && parsed.excludedTerms.length > 0) {
    for (const term of parsed.excludedTerms) {
      chips.push({
        key: 'exclude',
        label: `排除:-${term}`,
        token: `-${term}`,
      })
    }
  }

  return {
    chips,
    cleanQuery: parsed.cleanQuery,
    hasFilters: chips.length > 0,
  }
}

const MATCH_FIELD_LABELS: Record<string, string> = {
  title: '标题命中',
  subtitle: '路径/摘要命中',
  tag: '标签命中',
  keyword: '关键词命中',
  pinyin: '拼音首字母',
  fuzzy: '模糊匹配',
  pinned: '置顶优先',
  recent: '最近访问',
  usage: '高频常用',
}

export function formatHubSearchMatchReason(
  entry: Pick<HubSearchEntry, 'matchedField' | 'score'>,
): string | null {
  if (entry.matchedField && MATCH_FIELD_LABELS[entry.matchedField]) {
    return MATCH_FIELD_LABELS[entry.matchedField]!
  }
  if (typeof entry.score === 'number' && entry.score >= 100) {
    return '精确匹配'
  }
  return null
}

export const HUB_KEYBOARD_HINTS: readonly { keys: string; label: string }[] = [
  { keys: '↑↓', label: '选择' },
  { keys: 'Enter', label: '打开' },
  { keys: 'Tab', label: '切换范围' },
  { keys: 'Esc', label: '清空/收起' },
]

function editDistanceBounded(a: string, b: string, maxDist: number): number {
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1
  const m = a.length
  const n = b.length
  let prev = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    const curr = [i]
    let rowMin = i
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      const val = Math.min(prev[j]! + 1, curr[j - 1]! + 1, prev[j - 1]! + cost)
      curr.push(val)
      if (val < rowMin) rowMin = val
    }
    if (rowMin > maxDist) return maxDist + 1
    prev = curr
  }
  return prev[n]!
}

function isSubsequence(needle: string, haystack: string): boolean {
  let ni = 0
  for (let hi = 0; hi < haystack.length && ni < needle.length; hi++) {
    if (haystack[hi] === needle[ni]) ni++
  }
  return ni === needle.length
}

export function scoreHubFuzzyMatch(query: string, target: string): number {
  const q = query.trim().toLowerCase()
  const t = target.trim().toLowerCase()
  if (!q || !t) return 0
  if (t === q) return 100
  const idx = t.indexOf(q)
  if (idx !== -1) return 80 - Math.min(20, idx)
  if (q.length >= 2 && isSubsequence(q, t)) {
    return 45 + Math.round((q.length / t.length) * 20)
  }
  const maxDist = q.length >= 6 ? 2 : q.length >= 3 ? 1 : 0
  if (maxDist > 0) {
    const words = t.split(/[\s\-_/.,:;]+/).filter(Boolean)
    let bestDist = maxDist + 1
    for (const w of words) {
      const d = editDistanceBounded(q, w, maxDist)
      if (d < bestDist) bestDist = d
    }
    if (bestDist <= maxDist) {
      if (bestDist === 1) return 35
      if (bestDist === 2) return 25
    }
  }
  return 0
}

export interface HubSearchV6Options extends SearchHubEntriesV2Options {
  fuzzyThreshold?: number
}

export interface HubSearchV6Result {
  results: HubSearchEntry[]
  usedFuzzy: boolean
  querySummary: HubSearchQueryDescription
}

export function buildHubSearchV6(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  options: HubSearchV6Options = {},
): HubSearchV6Result {
  const querySummary = describeHubSearchQuery(rawQuery)
  const direct = searchHubEntriesV2(entries, rawQuery, options)
  if (direct.length > 0 || !querySummary.cleanQuery) {
    return { results: direct, usedFuzzy: false, querySummary }
  }

  const parsed = parseHubSearchQuery(rawQuery)
  const effectiveScope = parsed.scope ?? options.scope ?? 'all'
  const threshold = options.fuzzyThreshold ?? 30
  const excluded = parsed.excludedTerms ?? []
  const fuzzyHits: HubSearchEntry[] = []

  for (const entry of entries) {
    if (effectiveScope !== 'all' && entry.kind !== effectiveScope) continue
    if (parsed.categoryFilter && entry.category !== parsed.categoryFilter) continue
    const haystack = [
      entry.title,
      entry.subtitle,
      ...(entry.keywords ?? []),
      ...(entry.tags ?? []),
    ]
      .join(' ')
      .toLowerCase()
    if (excluded.some((term) => haystack.includes(term.toLowerCase()))) continue

    const bestScore = Math.max(
      scoreHubFuzzyMatch(querySummary.cleanQuery, entry.title),
      scoreHubFuzzyMatch(querySummary.cleanQuery, entry.subtitle) * 0.9,
      ...(entry.keywords ?? []).map((k) => scoreHubFuzzyMatch(querySummary.cleanQuery, k) * 0.95),
      ...(entry.tags ?? []).map((t) => scoreHubFuzzyMatch(querySummary.cleanQuery, t) * 0.9),
    )

    if (bestScore >= threshold) {
      fuzzyHits.push({
        ...entry,
        score: Math.round(bestScore),
        matchedField: 'fuzzy',
      })
    }
  }

  fuzzyHits.sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
  const limited = options.limit ? fuzzyHits.slice(0, options.limit) : fuzzyHits
  return {
    results: limited,
    usedFuzzy: limited.length > 0,
    querySummary,
  }
}

export interface HubSearchSuggestion {
  suggestion: string
  matchedToken: string
  score: number
}

export interface HubSearchKindCounts {
  all: number
  route: number
  post: number
  action: number
}

export interface HubSearchV7Result extends HubSearchV6Result {
  suggestion: HubSearchSuggestion | null
  kindCounts: HubSearchKindCounts
}

export function suggestHubQueryCorrection(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  threshold = 35,
): HubSearchSuggestion | null {
  const parsed = parseHubSearchQuery(rawQuery)
  const clean = parsed.cleanQuery.trim()
  if (!clean || clean.length < 2) return null

  let bestToken = ''
  let bestScore = 0
  const seen = new Set<string>()

  for (const entry of entries) {
    const candidates = [
      entry.title,
      ...(entry.keywords ?? []),
      ...(entry.tags ?? []),
    ]
    for (const rawCandidate of candidates) {
      const candidate = rawCandidate.trim()
      if (!candidate) continue
      const lower = candidate.toLowerCase()
      if (seen.has(lower) || lower === clean.toLowerCase()) continue
      seen.add(lower)

      const score = scoreHubFuzzyMatch(clean, candidate)
      if (score >= threshold && score > bestScore) {
        bestScore = score
        bestToken = candidate
      }
    }
  }

  if (!bestToken) return null

  const prefixTokens = rawQuery
    .trim()
    .split(/\s+/)
    .filter((t) => /^(type:|#|@|cat:|-)/i.test(t))
  const suggestion = prefixTokens.length > 0
    ? `${prefixTokens.join(' ')} ${bestToken}`
    : bestToken

  return {
    suggestion,
    matchedToken: bestToken,
    score: Math.round(bestScore),
  }
}

export function buildHubSearchV7(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  options: HubSearchV6Options = {},
): HubSearchV7Result {
  const v6 = buildHubSearchV6(entries, rawQuery, options)
  const kindCounts: HubSearchKindCounts = {
    all: v6.results.length,
    route: 0,
    post: 0,
    action: 0,
  }
  for (const item of v6.results) {
    kindCounts[item.kind]++
  }

  const shouldSuggest = v6.querySummary.cleanQuery.length >= 2
    && (v6.usedFuzzy || v6.results.length === 0)
  const suggestion = shouldSuggest
    ? suggestHubQueryCorrection(entries, rawQuery)
    : null

  return {
    ...v6,
    suggestion,
    kindCounts,
  }
}

export type HubSearchIntent = 'command' | 'route' | 'tag' | 'author' | 'category' | 'general'

export interface HubSearchIntentInfo {
  intent: HubSearchIntent
  label: string
}

export interface HubSearchGroup {
  kind: HubSearchKind
  label: string
  items: HubSearchEntry[]
}

export interface HubSearchV8Result extends HubSearchV7Result {
  groups: HubSearchGroup[]
  intent: HubSearchIntentInfo
  hasExactMatch: boolean
}

const GROUP_LABELS: Record<HubSearchKind, string> = {
  action: '快捷指令',
  route: '站内页面',
  post: '博客文章',
}

const GROUP_ORDER: readonly HubSearchKind[] = ['action', 'route', 'post']

export function detectHubSearchIntent(rawQuery: string): HubSearchIntentInfo {
  const trimmed = rawQuery.trim()
  if (trimmed.startsWith('>') || /^macro:/i.test(trimmed) || /(?:^|\s)type:action\b/i.test(trimmed)) {
    return { intent: 'command', label: '指令模式' }
  }
  if (trimmed.startsWith('/') || /(?:^|\s)type:route\b/i.test(trimmed)) {
    return { intent: 'route', label: '路由直达' }
  }
  const parsed = parseHubSearchQuery(trimmed)
  if (parsed.tagFilter) {
    return { intent: 'tag', label: `标签 #${parsed.tagFilter}` }
  }
  const authorMatch = trimmed.match(/(?:^|\s)@([^\s]+)/)
  if (parsed.authorFilter || authorMatch) {
    const author = parsed.authorFilter ?? authorMatch![1]
    return { intent: 'author', label: `作者 @${author}` }
  }
  if (parsed.categoryFilter) {
    return { intent: 'category', label: `分类 ${parsed.categoryFilter}` }
  }
  return { intent: 'general', label: '全站检索' }
}

export function groupHubSearchResults(
  entries: readonly HubSearchEntry[],
): HubSearchGroup[] {
  const buckets: Record<HubSearchKind, HubSearchEntry[]> = {
    action: [],
    route: [],
    post: [],
  }
  for (const entry of entries) {
    buckets[entry.kind].push(entry)
  }
  const groups: HubSearchGroup[] = []
  for (const kind of GROUP_ORDER) {
    if (buckets[kind].length > 0) {
      groups.push({
        kind,
        label: GROUP_LABELS[kind],
        items: buckets[kind],
      })
    }
  }
  return groups
}

export function buildHubSearchV8(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  options: HubSearchV6Options = {},
): HubSearchV8Result {
  const v7 = buildHubSearchV7(entries, rawQuery, options)
  const groups = groupHubSearchResults(v7.results)
  const intent = detectHubSearchIntent(rawQuery)
  const hasExactMatch = v7.results.length > 0 && !v7.usedFuzzy

  return {
    ...v7,
    groups,
    intent,
    hasExactMatch,
  }
}

export interface HubQueryRefineHint {
  label: string
  query: string
}

export interface HubSearchV9Options extends HubSearchV6Options {
  fallbackLimit?: number
}

export interface HubSearchV9Result extends HubSearchV8Result {
  fallbacks: HubSearchEntry[]
  refineHints: HubQueryRefineHint[]
  isEmpty: boolean
}

export function buildZeroResultFallbacks(
  entries: readonly HubSearchEntry[],
  options: HubSearchV9Options = {},
): HubSearchEntry[] {
  const limit = Math.max(1, options.fallbackLimit ?? 4)
  const scope = options.scope ?? 'all'
  const recentSet = new Set(options.recentRoutes ?? [])
  const pinnedSet = new Set(options.pinnedIds ?? [])
  const usageCounts = options.usageCounts ?? {}

  const candidates = scope === 'all'
    ? entries
    : entries.filter((entry) => entry.kind === scope)

  const scored = candidates.map((entry) => {
    let priority = 0
    const usage = usageCounts[entry.id] ?? usageCounts[entry.to] ?? 0
    if (usage > 0) priority += Math.min(40, usage * 8)
    if (recentSet.has(entry.to)) priority += 20
    const shortId = entry.id.replace(/^(route|post|action):/, '')
    if (pinnedSet.has(shortId) || pinnedSet.has(entry.id)) priority += 12
    if (entry.kind === 'route') priority += 4
    else if (entry.kind === 'action') priority += 2
    return { entry, priority }
  })

  scored.sort((a, b) => b.priority - a.priority)
  return scored.slice(0, limit).map((item) => item.entry)
}

export function buildQueryRefineHints(
  rawQuery: string,
  v8: HubSearchV8Result,
): HubQueryRefineHint[] {
  const trimmed = rawQuery.trim()
  if (!trimmed) return []

  const hints: HubQueryRefineHint[] = []
  const parsed = parseHubSearchQuery(trimmed)

  if (v8.results.length === 0) {
    if (parsed.scope || parsed.tagFilter || parsed.authorFilter || parsed.categoryFilter) {
      if (parsed.cleanQuery) {
        hints.push({ label: `全站搜 "${parsed.cleanQuery}"`, query: parsed.cleanQuery })
      }
    }
    if (!trimmed.startsWith('>')) {
      hints.push({ label: '查看快捷指令', query: '>' })
    }
    return hints.slice(0, 3)
  }

  if (v8.intent.intent === 'general' && v8.kindCounts.post > 0 && v8.kindCounts.route > 0) {
    hints.push({ label: `仅看文章 (${v8.kindCounts.post})`, query: `post:${parsed.cleanQuery || trimmed}` })
    hints.push({ label: `仅看页面 (${v8.kindCounts.route})`, query: `route:${parsed.cleanQuery || trimmed}` })
  }

  return hints.slice(0, 2)
}

export function buildHubSearchV9(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  options: HubSearchV9Options = {},
): HubSearchV9Result {
  const v8 = buildHubSearchV8(entries, rawQuery, options)
  const isEmpty = v8.results.length === 0
  const fallbacks = isEmpty && rawQuery.trim().length > 0
    ? buildZeroResultFallbacks(entries, options)
    : []
  const refineHints = buildQueryRefineHints(rawQuery, v8)

  return {
    ...v8,
    fallbacks,
    refineHints,
    isEmpty,
  }
}

export interface HubNaturalActionMatch {
  entry: HubSearchEntry
  reason: string
  matchedPhrase: string
}

export interface HubSearchNavItem {
  flatIndex: number
  groupKind: HubSearchKind
  groupLabel: string
  entry: HubSearchEntry
}

export interface HubSearchNavSection {
  kind: HubSearchKind
  label: string
  startIndex: number
  items: HubSearchNavItem[]
}

export interface HubSearchGroupedNav {
  sections: HubSearchNavSection[]
  flatItems: HubSearchNavItem[]
  totalCount: number
}

export interface HubSearchV10Result extends HubSearchV9Result {
  naturalAction: HubNaturalActionMatch | null
  groupedNav: HubSearchGroupedNav
}

const NATURAL_ACTION_RULES: readonly {
  phrases: readonly string[]
  targetId: string
  reason: string
}[] = [
  { phrases: ['去小窝', '打开小窝', '看猫', '3d小窝', '三维小窝'], targetId: 'route:nest', reason: '自然语言直达 · 我们的小窝' },
  { phrases: ['写留言', '去留言', '留个言', '访客留言'], targetId: 'action:write-guestbook', reason: '自然语言直达 · 写新留言' },
  { phrases: ['今天吃什么', '吃啥', '随机美食', '抽签吃饭'], targetId: 'action:roll-food', reason: '自然语言直达 · 随机今天吃什么' },
  { phrases: ['开启极简', '切换极简', '极简模式', '专注模式'], targetId: 'action:toggle-minimal', reason: '自然语言直达 · 切换极简模式' },
  { phrases: ['看回忆册', '打开回忆册', '年度回忆'], targetId: 'action:open-memories', reason: '自然语言直达 · 年度回忆册' },
  { phrases: ['规划旅行', '去旅行', '看行程', '旅行足迹'], targetId: 'action:open-trips', reason: '自然语言直达 · 旅行足迹' },
  { phrases: ['去管理台', '打开后台', '写文章', '发布文章'], targetId: 'action:open-admin', reason: '自然语言直达 · 撰写与管理台' },
]

export function resolveNaturalLanguageAction(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
): HubNaturalActionMatch | null {
  const normalized = rawQuery.trim().toLowerCase()
  if (normalized.length < 2) return null

  for (const rule of NATURAL_ACTION_RULES) {
    const matchedPhrase = rule.phrases.find((p) => normalized.includes(p.toLowerCase()))
    if (!matchedPhrase) continue
    const target = entries.find((e) => e.id === rule.targetId)
    if (target) {
      return {
        entry: target,
        reason: rule.reason,
        matchedPhrase,
      }
    }
  }
  return null
}

export function buildGroupedNavResults(
  groups: readonly HubSearchGroup[],
): HubSearchGroupedNav {
  const sections: HubSearchNavSection[] = []
  const flatItems: HubSearchNavItem[] = []
  let cursor = 0

  for (const group of groups) {
    if (group.items.length === 0) continue
    const startIndex = cursor
    const sectionItems: HubSearchNavItem[] = []
    for (const entry of group.items) {
      const navItem: HubSearchNavItem = {
        flatIndex: cursor,
        groupKind: group.kind,
        groupLabel: group.label,
        entry,
      }
      sectionItems.push(navItem)
      flatItems.push(navItem)
      cursor += 1
    }
    sections.push({
      kind: group.kind,
      label: group.label,
      startIndex,
      items: sectionItems,
    })
  }

  return {
    sections,
    flatItems,
    totalCount: flatItems.length,
  }
}

export function buildHubSearchV10(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  options: HubSearchV9Options = {},
): HubSearchV10Result {
  const v9 = buildHubSearchV9(entries, rawQuery, options)
  const naturalAction = resolveNaturalLanguageAction(entries, rawQuery)

  let mergedResults = v9.results
  if (naturalAction && !mergedResults.some((item) => item.id === naturalAction.entry.id)) {
    const limit = Math.max(1, options.limit ?? 12)
    mergedResults = [naturalAction.entry, ...mergedResults].slice(0, limit)
  }

  const groups = groupHubSearchResults(mergedResults)
  const groupedNav = buildGroupedNavResults(groups)

  return {
    ...v9,
    results: mergedResults,
    groups,
    isEmpty: mergedResults.length === 0,
    naturalAction,
    groupedNav,
  }
}

export type HubSearchIntentKind = 'command' | 'filter' | 'question' | 'navigation' | 'browse'

export interface HubSearchQueryIntent {
  kind: HubSearchIntentKind
  label: string
  hint: string
}

export interface HubSearchEmptyRecovery {
  reason: string
  suggestedEntries: HubSearchEntry[]
  suggestedQueries: string[]
}

export interface HubSearchV11Result extends HubSearchV10Result {
  queryIntent: HubSearchQueryIntent
  emptyRecovery: HubSearchEmptyRecovery | null
}

export function classifyHubSearchIntent(rawQuery: string): HubSearchQueryIntent {
  const trimmed = rawQuery.trim()
  if (!trimmed) {
    return { kind: 'browse', label: '浏览模式', hint: '输入关键词、#标签 或 /指令' }
  }
  if (trimmed.startsWith('/') || trimmed.startsWith('macro:') || trimmed.startsWith('>')) {
    return { kind: 'command', label: '快捷指令', hint: '按 Enter 立即执行或跳转' }
  }
  if (/(?:^|\s)(?:in:|tag:|author:|cat:|-)[^\s]+/i.test(trimmed)) {
    return { kind: 'filter', label: '组合筛选', hint: '支持多条件与 -排除词精确过滤' }
  }
  if (/[？?]$/.test(trimmed) || /^(?:怎么|如何|什么|在哪|为什么|多少)/.test(trimmed)) {
    return { kind: 'question', label: '意图问答', hint: '已尝试匹配自然语言动作与相关页面' }
  }
  return { kind: 'navigation', label: '直达检索', hint: '支持路由、文章标题与拼音首字母' }
}

export function buildHubSearchEmptyRecovery(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  recentRoutes: readonly string[] = [],
): HubSearchEmptyRecovery {
  const trimmed = rawQuery.trim()
  const recentSet = new Set(recentRoutes)
  const prioritized = [...entries]
    .sort((a, b) => {
      const aRecent = recentSet.has(a.to) ? 1 : 0
      const bRecent = recentSet.has(b.to) ? 1 : 0
      if (aRecent !== bRecent) return bRecent - aRecent
      if (a.kind !== b.kind) {
        const order: Record<HubSearchKind, number> = { route: 0, action: 1, post: 2 }
        return order[a.kind] - order[b.kind]
      }
      return a.title.localeCompare(b.title, 'zh-CN')
    })
    .slice(0, 4)

  const suggestedQueries = ['in:post', 'in:route', 'macro:trip', 'macro:love']
  return {
    reason: trimmed ? `未找到与“${trimmed}”完全匹配的内容` : '当前暂无可展示结果',
    suggestedEntries: prioritized,
    suggestedQueries,
  }
}

export function buildHubSearchV11(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  options: HubSearchV9Options = {},
): HubSearchV11Result {
  const v10 = buildHubSearchV10(entries, rawQuery, options)
  const queryIntent = classifyHubSearchIntent(rawQuery)
  const emptyRecovery = v10.isEmpty
    ? buildHubSearchEmptyRecovery(entries, rawQuery, options.recentRoutes)
    : null

  return {
    ...v10,
    queryIntent,
    emptyRecovery,
  }
}

export interface HubScopeChip {
  scope: HubSearchScope
  label: string
  count: number
}

export interface HubSearchV12Result extends HubSearchV11Result {
  scopeChips: HubScopeChip[]
  pinnedBoostCount: number
}

export function buildHubScopeChips(entries: readonly HubSearchEntry[]): HubScopeChip[] {
  let routeCount = 0
  let postCount = 0
  let actionCount = 0

  for (const entry of entries) {
    if (entry.kind === 'route') routeCount += 1
    else if (entry.kind === 'post') postCount += 1
    else if (entry.kind === 'action') actionCount += 1
  }

  return [
    { scope: 'all', label: '全部', count: entries.length },
    { scope: 'route', label: '页面', count: routeCount },
    { scope: 'post', label: '文章', count: postCount },
    { scope: 'action', label: '指令', count: actionCount },
  ]
}

export function boostPinnedHubEntries(
  entries: readonly HubSearchEntry[],
  pinnedIds: readonly string[] = [],
): { results: HubSearchEntry[]; pinnedBoostCount: number } {
  if (pinnedIds.length === 0 || entries.length <= 1) {
    return { results: [...entries], pinnedBoostCount: 0 }
  }

  const pinSet = new Set(pinnedIds)
  const pinned: HubSearchEntry[] = []
  const regular: HubSearchEntry[] = []

  for (const entry of entries) {
    const normalizedId = entry.id.replace(/^route:/, '')
    if (pinSet.has(entry.id) || pinSet.has(normalizedId)) {
      pinned.push(entry)
    } else {
      regular.push(entry)
    }
  }

  return {
    results: [...pinned, ...regular],
    pinnedBoostCount: pinned.length,
  }
}

export function buildHubSearchV12(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  options: HubSearchV9Options = {},
): HubSearchV12Result {
  const v11 = buildHubSearchV11(entries, rawQuery, options)
  const { results: boostedResults, pinnedBoostCount } = boostPinnedHubEntries(
    v11.results,
    options.pinnedIds ?? [],
  )
  const groups = groupHubSearchResults(boostedResults)
  const groupedNav = buildGroupedNavResults(groups)
  const scopeChips = buildHubScopeChips(boostedResults)

  return {
    ...v11,
    results: boostedResults,
    groups,
    groupedNav,
    scopeChips,
    pinnedBoostCount,
  }
}

export interface HubSearchPreviewSummary {
  totalResults: number
  pinnedCount: number
  recentHitCount: number
  topEntryId: string | null
  topEntryTitle: string | null
  headline: string
}

export interface HubSearchV13Result extends HubSearchV12Result {
  recentBoostCount: number
  previewSummary: HubSearchPreviewSummary
}

export function boostRecentHubEntries(
  entries: readonly HubSearchEntry[],
  recentRoutes: readonly string[] = [],
  pinnedIds: readonly string[] = [],
): { results: HubSearchEntry[]; recentBoostCount: number } {
  if (recentRoutes.length === 0 || entries.length <= 1) {
    return { results: [...entries], recentBoostCount: 0 }
  }

  const recentSet = new Set(recentRoutes)
  const pinSet = new Set(pinnedIds)
  const pinned: HubSearchEntry[] = []
  const recent: HubSearchEntry[] = []
  const regular: HubSearchEntry[] = []

  for (const entry of entries) {
    const normalizedId = entry.id.replace(/^route:/, '')
    if (pinSet.has(entry.id) || pinSet.has(normalizedId)) {
      pinned.push(entry)
    } else if (recentSet.has(entry.to)) {
      recent.push(entry)
    } else {
      regular.push(entry)
    }
  }

  return {
    results: [...pinned, ...recent, ...regular],
    recentBoostCount: recent.length,
  }
}

export function buildHubSearchPreviewSummary(
  results: readonly HubSearchEntry[],
  options: {
    pinnedBoostCount?: number
    recentBoostCount?: number
    recentRoutes?: readonly string[]
  } = {},
): HubSearchPreviewSummary {
  const totalResults = results.length
  const pinnedCount = options.pinnedBoostCount ?? 0
  const recentSet = new Set(options.recentRoutes ?? [])
  const recentHitCount =
    options.recentBoostCount ??
    results.filter((entry) => recentSet.has(entry.to)).length
  const topEntry = results[0] ?? null

  if (totalResults === 0) {
    return {
      totalResults: 0,
      pinnedCount: 0,
      recentHitCount: 0,
      topEntryId: null,
      topEntryTitle: null,
      headline: '暂无匹配结果',
    }
  }

  const parts = [`共 ${totalResults} 项`]
  if (pinnedCount > 0) parts.push(`置顶 ${pinnedCount} 项`)
  if (recentHitCount > 0) parts.push(`最近访问 ${recentHitCount} 项`)
  if (topEntry) parts.push(`首选：${topEntry.title}`)

  return {
    totalResults,
    pinnedCount,
    recentHitCount,
    topEntryId: topEntry?.id ?? null,
    topEntryTitle: topEntry?.title ?? null,
    headline: parts.join(' · '),
  }
}

export function buildHubSearchV13(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  options: HubSearchV9Options = {},
): HubSearchV13Result {
  const v12 = buildHubSearchV12(entries, rawQuery, options)
  const { results: boostedResults, recentBoostCount } = boostRecentHubEntries(
    v12.results,
    options.recentRoutes ?? [],
    options.pinnedIds ?? [],
  )
  const groups = groupHubSearchResults(boostedResults)
  const groupedNav = buildGroupedNavResults(groups)
  const scopeChips = buildHubScopeChips(boostedResults)
  const previewSummary = buildHubSearchPreviewSummary(boostedResults, {
    pinnedBoostCount: v12.pinnedBoostCount,
    recentBoostCount,
    recentRoutes: options.recentRoutes,
  })

  return {
    ...v12,
    results: boostedResults,
    groups,
    groupedNav,
    scopeChips,
    recentBoostCount,
    previewSummary,
  }
}

export interface HubSearchBreakdown {
  total: number
  byKind: Record<HubSearchKind, number>
  byCategory: Record<HubSearchCategory, number>
  dominantKind: HubSearchKind | null
}

export interface HubSearchV14Result extends HubSearchV13Result {
  frequentBoostCount: number
  breakdown: HubSearchBreakdown
}

export function boostFrequentHubEntries(
  entries: readonly HubSearchEntry[],
  usageCounts: Readonly<Record<string, number>> = {},
  pinnedIds: readonly string[] = [],
  recentRoutes: readonly string[] = [],
): { results: HubSearchEntry[]; frequentBoostCount: number } {
  if (entries.length <= 1 || Object.keys(usageCounts).length === 0) {
    return { results: [...entries], frequentBoostCount: 0 }
  }

  const pinSet = new Set(pinnedIds)
  const recentSet = new Set(recentRoutes)
  const pinned: HubSearchEntry[] = []
  const recent: HubSearchEntry[] = []
  const frequent: { entry: HubSearchEntry; count: number; index: number }[] = []
  const regular: HubSearchEntry[] = []

  entries.forEach((entry, index) => {
    const normalizedId = entry.id.replace(/^route:/, '')
    if (pinSet.has(entry.id) || pinSet.has(normalizedId)) {
      pinned.push(entry)
    } else if (recentSet.has(entry.to)) {
      recent.push(entry)
    } else {
      const count = usageCounts[entry.id] ?? 0
      if (count > 0) {
        frequent.push({ entry, count, index })
      } else {
        regular.push(entry)
      }
    }
  })

  frequent.sort((a, b) => (b.count !== a.count ? b.count - a.count : a.index - b.index))

  return {
    results: [...pinned, ...recent, ...frequent.map((item) => item.entry), ...regular],
    frequentBoostCount: frequent.length,
  }
}

export function buildHubSearchBreakdown(
  results: readonly HubSearchEntry[],
): HubSearchBreakdown {
  const byKind: Record<HubSearchKind, number> = {
    route: 0,
    post: 0,
    action: 0,
  }
  const byCategory: Record<HubSearchCategory, number> = {
    core: 0,
    life: 0,
    content: 0,
    action: 0,
  }

  for (const entry of results) {
    byKind[entry.kind] += 1
    if (entry.category) {
      byCategory[entry.category] += 1
    }
  }

  let dominantKind: HubSearchKind | null = null
  let maxCount = 0
  for (const kind of ['route', 'post', 'action'] as const) {
    if (byKind[kind] > maxCount) {
      maxCount = byKind[kind]
      dominantKind = kind
    }
  }

  return {
    total: results.length,
    byKind,
    byCategory,
    dominantKind,
  }
}

export function buildHubSearchV14(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  options: HubSearchV9Options = {},
): HubSearchV14Result {
  const v13 = buildHubSearchV13(entries, rawQuery, options)
  const { results: boostedResults, frequentBoostCount } = boostFrequentHubEntries(
    v13.results,
    options.usageCounts ?? {},
    options.pinnedIds ?? [],
    options.recentRoutes ?? [],
  )
  const groups = groupHubSearchResults(boostedResults)
  const groupedNav = buildGroupedNavResults(groups)
  const scopeChips = buildHubScopeChips(boostedResults)
  const previewSummary = buildHubSearchPreviewSummary(boostedResults, {
    pinnedBoostCount: v13.pinnedBoostCount,
    recentBoostCount: v13.recentBoostCount,
    recentRoutes: options.recentRoutes,
  })
  const breakdown = buildHubSearchBreakdown(boostedResults)

  return {
    ...v13,
    results: boostedResults,
    groups,
    groupedNav,
    scopeChips,
    previewSummary,
    frequentBoostCount,
    breakdown,
  }
}

export type HubQueryIntentKind =
  | 'empty'
  | 'instant'
  | 'macro'
  | 'scoped'
  | 'navigation'
  | 'content'

export interface HubQueryIntentSummary {
  kind: HubQueryIntentKind
  activeFacets: string[]
  hasExclusions: boolean
}

export interface HubSearchV15Result extends Omit<HubSearchV14Result, 'intent'> {
  intent: HubQueryIntentSummary
  snippets: Record<string, string>
}

export function detectHubQueryIntent(
  rawQuery: string,
  v14: Pick<HubSearchV14Result, 'isEmpty' | 'breakdown'> & {
    instantAnswer?: unknown
    parsed?: {
      scope?: string
      tagFilter?: string
      authorFilter?: string
      categoryFilter?: string
      excludedTerms?: string[]
    }
  },
): HubQueryIntentSummary {
  const trimmed = rawQuery.trim()
  const activeFacets: string[] = []
  const parsed = v14.parsed
  if (parsed?.scope) activeFacets.push(`scope:${parsed.scope}`)
  if (parsed?.tagFilter) activeFacets.push(`tag:${parsed.tagFilter}`)
  if (parsed?.authorFilter) activeFacets.push(`author:${parsed.authorFilter}`)
  if (parsed?.categoryFilter) activeFacets.push(`category:${parsed.categoryFilter}`)
  const excluded = parsed?.excludedTerms ?? []
  for (const term of excluded) {
    activeFacets.push(`-${term}`)
  }

  let kind: HubQueryIntentKind = 'content'
  if (v14.instantAnswer) {
    kind = 'instant'
  } else if (v14.isEmpty && activeFacets.length === 0) {
    kind = 'empty'
  } else if (/^macro:/i.test(trimmed)) {
    kind = 'macro'
  } else if (activeFacets.length > 0) {
    kind = 'scoped'
  } else if (
    v14.breakdown.dominantKind === 'route' ||
    v14.breakdown.dominantKind === 'action'
  ) {
    kind = 'navigation'
  }

  return {
    kind,
    activeFacets,
    hasExclusions: excluded.length > 0,
  }
}

export function buildHubSearchSnippets(
  results: readonly HubSearchEntry[],
  maxLength = 72,
): Record<string, string> {
  const snippets: Record<string, string> = {}
  const limit = Math.max(16, maxLength)

  for (const entry of results) {
    let raw = entry.subtitle?.trim() || ''
    if (!raw && entry.tags?.length) {
      raw = entry.tags.map((t) => `#${t}`).join(' ')
    }
    if (!raw && entry.keywords?.length) {
      raw = entry.keywords.join(' · ')
    }
    if (!raw) {
      raw = entry.to
    }
    snippets[entry.id] =
      raw.length > limit ? `${raw.slice(0, limit - 1).trimEnd()}…` : raw
  }

  return snippets
}

export function buildHubSearchV15(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  options: HubSearchV9Options = {},
): HubSearchV15Result {
  const v14 = buildHubSearchV14(entries, rawQuery, options)
  const intent = detectHubQueryIntent(rawQuery, v14)
  const snippets = buildHubSearchSnippets(v14.results)

  return {
    ...v14,
    intent,
    snippets,
  }
}

export interface HubQueryCompletion {
  query: string
  label: string
  source: 'title' | 'tag' | 'macro'
}

export interface HubRankedRecentQuery {
  query: string
  count: number
  lastIndex: number
}

export interface HubFacetCounts {
  byKind: Record<HubSearchKind, number>
  byCategory: Record<HubSearchCategory, number>
  byTag: Record<string, number>
  topTags: Array<{ tag: string; count: number }>
}

export interface HubSearchV16Options extends HubSearchV9Options {
  recentQueries?: readonly string[]
  completionLimit?: number
}

export interface HubSearchV16Result extends HubSearchV15Result {
  completions: HubQueryCompletion[]
  facets: HubFacetCounts
  rankedRecent: HubRankedRecentQuery[]
}

export function buildHubQueryCompletions(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  limit = 5,
): HubQueryCompletion[] {
  const maxItems = Math.max(1, limit)
  const needle = rawQuery.trim().toLowerCase()
  const seen = new Set<string>()
  const prefixMatches: HubQueryCompletion[] = []
  const substringMatches: HubQueryCompletion[] = []

  const pushCandidate = (item: HubQueryCompletion) => {
    const key = item.query.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    if (!needle || key.startsWith(needle)) {
      prefixMatches.push(item)
    } else if (key.includes(needle) || item.label.toLowerCase().includes(needle)) {
      substringMatches.push(item)
    }
  }

  for (const macro of HUB_COMMAND_MACROS) {
    pushCandidate({
      query: macro.trigger,
      label: macro.label,
      source: 'macro',
    })
  }

  for (const entry of entries) {
    if (entry.title?.trim()) {
      pushCandidate({
        query: entry.title.trim(),
        label: entry.subtitle?.trim() || entry.to,
        source: 'title',
      })
    }
    for (const tag of entry.tags ?? []) {
      const cleanTag = tag.trim()
      if (!cleanTag) continue
      pushCandidate({
        query: `#${cleanTag}`,
        label: `标签 · ${cleanTag}`,
        source: 'tag',
      })
    }
  }

  return [...prefixMatches, ...substringMatches].slice(0, maxItems)
}

export function rankRecentHubQueries(
  queries: readonly string[],
  limit = 8,
): HubRankedRecentQuery[] {
  const maxItems = Math.max(1, limit)
  const stats = new Map<string, HubRankedRecentQuery>()

  queries.forEach((raw, index) => {
    const trimmed = raw.trim()
    if (!trimmed) return
    const key = trimmed.toLowerCase()
    const existing = stats.get(key)
    if (existing) {
      existing.query = trimmed
      existing.count += 1
      existing.lastIndex = index
    } else {
      stats.set(key, {
        query: trimmed,
        count: 1,
        lastIndex: index,
      })
    }
  })

  return [...stats.values()]
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count
      return b.lastIndex - a.lastIndex
    })
    .slice(0, maxItems)
}

export function buildHubFacetCounts(
  entries: readonly HubSearchEntry[],
): HubFacetCounts {
  const byKind: Record<HubSearchKind, number> = {
    route: 0,
    post: 0,
    action: 0,
  }
  const byCategory: Record<HubSearchCategory, number> = {
    core: 0,
    life: 0,
    content: 0,
    action: 0,
  }
  const byTag: Record<string, number> = {}

  for (const entry of entries) {
    byKind[entry.kind] = (byKind[entry.kind] ?? 0) + 1
    if (entry.category) {
      byCategory[entry.category] = (byCategory[entry.category] ?? 0) + 1
    }
    for (const tag of entry.tags ?? []) {
      const cleanTag = tag.trim()
      if (!cleanTag) continue
      byTag[cleanTag] = (byTag[cleanTag] ?? 0) + 1
    }
  }

  const topTags = Object.entries(byTag)
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.tag.localeCompare(b.tag)))
    .slice(0, 8)

  return {
    byKind,
    byCategory,
    byTag,
    topTags,
  }
}

export function buildHubSearchV16(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  options: HubSearchV16Options = {},
): HubSearchV16Result {
  const v15 = buildHubSearchV15(entries, rawQuery, options)
  const completions = buildHubQueryCompletions(
    entries,
    rawQuery,
    options.completionLimit ?? 5,
  )
  const facets = buildHubFacetCounts(v15.results)
  const rankedRecent = rankRecentHubQueries(options.recentQueries ?? [])

  return {
    ...v15,
    completions,
    facets,
    rankedRecent,
  }
}

export interface HubSearchPresetInput {
  id: string
  label: string
  query: string
  description?: string
}

export interface HubSearchSavedPreset extends HubSearchPresetInput {
  active: boolean
  estimatedCount: number
}

export interface HubSearchBreadcrumb {
  key: 'root' | 'scope' | 'tag' | 'author' | 'category' | 'query'
  label: string
  value: string
  clearQuery: string
}

export interface HubSearchQuickStats {
  totalEntries: number
  matchedEntries: number
  matchRatio: number
  hasActiveFilter: boolean
  topKind: HubSearchKind | null
}

export interface HubSearchV17Options extends HubSearchV16Options {
  presets?: readonly HubSearchPresetInput[]
}

export interface HubSearchV17Result extends HubSearchV16Result {
  presets: HubSearchSavedPreset[]
  breadcrumbs: HubSearchBreadcrumb[]
  quickStats: HubSearchQuickStats
}

const DEFAULT_HUB_SEARCH_PRESETS: readonly HubSearchPresetInput[] = [
  { id: 'preset:posts', label: '全部文章', query: 'post:', description: '浏览博客文章' },
  { id: 'preset:routes', label: '站内页面', query: 'route:', description: '快速直达功能页' },
  { id: 'preset:actions', label: '快捷指令', query: '>', description: '查看可执行动作' },
  { id: 'preset:travel', label: '旅行标签', query: '#旅行', description: '筛选旅行相关记录' },
]

export function buildHubSavedPresets(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  customPresets?: readonly HubSearchPresetInput[],
): HubSearchSavedPreset[] {
  const presets = customPresets && customPresets.length > 0
    ? customPresets
    : DEFAULT_HUB_SEARCH_PRESETS
  const normalizedQuery = rawQuery.trim().toLowerCase()

  return presets.map((preset) => {
    const presetQuery = preset.query.trim()
    const matched = searchHubEntriesV2(entries, presetQuery, { limit: entries.length || 1 })
    return {
      ...preset,
      active: normalizedQuery.length > 0 && normalizedQuery === presetQuery.toLowerCase(),
      estimatedCount: matched.length,
    }
  })
}

export function buildHubSearchBreadcrumbs(
  rawQuery: string,
): HubSearchBreadcrumb[] {
  const trimmed = rawQuery.trim()
  const breadcrumbs: HubSearchBreadcrumb[] = [
    {
      key: 'root',
      label: '全站',
      value: '',
      clearQuery: '',
    },
  ]

  if (!trimmed) return breadcrumbs

  const parsed = parseHubSearchQuery(trimmed)
  const tokens = trimmed.split(/\s+/).filter(Boolean)

  const removeToken = (predicate: (token: string) => boolean): string =>
    tokens.filter((t) => !predicate(t)).join(' ')

  if (parsed.scope && parsed.scope !== 'all') {
    breadcrumbs.push({
      key: 'scope',
      label: `范围:${parsed.scope === 'route' ? '页面' : parsed.scope === 'post' ? '文章' : '指令'}`,
      value: parsed.scope,
      clearQuery: removeToken((t) => /^(?:in:|type:|post:|route:|action:)/i.test(t)),
    })
  }

  if (parsed.tagFilter) {
    breadcrumbs.push({
      key: 'tag',
      label: `标签:#${parsed.tagFilter}`,
      value: parsed.tagFilter,
      clearQuery: removeToken((t) => /^#|^tag:/i.test(t)),
    })
  }

  if (parsed.authorFilter) {
    breadcrumbs.push({
      key: 'author',
      label: `作者:@${parsed.authorFilter}`,
      value: parsed.authorFilter,
      clearQuery: removeToken((t) => /^@|^author:/i.test(t)),
    })
  }

  if (parsed.categoryFilter) {
    breadcrumbs.push({
      key: 'category',
      label: `分类:${CATEGORY_LABELS[parsed.categoryFilter]}`,
      value: parsed.categoryFilter,
      clearQuery: removeToken((t) => /^cat:/i.test(t)),
    })
  }

  if (parsed.cleanQuery) {
    breadcrumbs.push({
      key: 'query',
      label: `关键词:${parsed.cleanQuery}`,
      value: parsed.cleanQuery,
      clearQuery: removeToken(
        (t) => !/^(?:in:|type:|post:|route:|action:|#|tag:|@|author:|cat:|-)/i.test(t),
      ),
    })
  }

  return breadcrumbs
}

export function buildHubSearchQuickStats(
  entries: readonly HubSearchEntry[],
  result: Pick<HubSearchV16Result, 'results' | 'facets' | 'querySummary'>,
): HubSearchQuickStats {
  const totalEntries = entries.length
  const matchedEntries = result.results.length
  const matchRatio = totalEntries > 0
    ? Number((matchedEntries / totalEntries).toFixed(2))
    : 0

  const kindEntries: Array<[HubSearchKind, number]> = [
    ['route', result.facets.byKind.route],
    ['post', result.facets.byKind.post],
    ['action', result.facets.byKind.action],
  ]
  kindEntries.sort((a, b) => b[1] - a[1])
  const topKind = kindEntries[0] && kindEntries[0][1] > 0 ? kindEntries[0][0] : null

  return {
    totalEntries,
    matchedEntries,
    matchRatio,
    hasActiveFilter: result.querySummary.hasFilters || result.querySummary.cleanQuery.length > 0,
    topKind,
  }
}

export function buildHubSearchV17(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  options: HubSearchV17Options = {},
): HubSearchV17Result {
  const v16 = buildHubSearchV16(entries, rawQuery, options)
  const presets = buildHubSavedPresets(entries, rawQuery, options.presets)
  const breadcrumbs = buildHubSearchBreadcrumbs(rawQuery)
  const quickStats = buildHubSearchQuickStats(entries, v16)

  return {
    ...v16,
    presets,
    breadcrumbs,
    quickStats,
  }
}

export interface HubSearchResultHighlight {
  id: string
  title: string
  matchedTerms: string[]
  titleHasMatch: boolean
  subtitleHasMatch: boolean
  tagMatches: string[]
}

export interface HubSearchRelatedQuery {
  query: string
  label: string
  reason: 'tag' | 'scope' | 'category'
}

export interface HubSearchKeyboardHint {
  key: string
  label: string
}

export interface HubSearchV18Options extends HubSearchV17Options {
  relatedLimit?: number
}

export interface HubSearchV18Result extends HubSearchV17Result {
  highlights: HubSearchResultHighlight[]
  relatedQueries: HubSearchRelatedQuery[]
  keyboardHints: HubSearchKeyboardHint[]
}

export function buildHubSearchResultHighlights(
  results: readonly HubSearchEntry[],
  rawQuery: string,
): HubSearchResultHighlight[] {
  const parsed = parseHubSearchQuery(rawQuery)
  const terms = parsed.cleanQuery
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
  const tagFilterLower = parsed.tagFilter?.toLowerCase() ?? ''

  return results.map((entry) => {
    const titleLower = entry.title.toLowerCase()
    const subtitleLower = (entry.subtitle ?? '').toLowerCase()
    const matchedTerms = terms.filter(
      (term) =>
        titleLower.includes(term) ||
        subtitleLower.includes(term) ||
        (entry.tags ?? []).some((tag) => tag.toLowerCase().includes(term)),
    )

    const titleHasMatch = terms.some((term) => titleLower.includes(term))
    const subtitleHasMatch = terms.some((term) => subtitleLower.includes(term))
    const tagMatches = (entry.tags ?? []).filter((tag) => {
      const tagLower = tag.toLowerCase()
      return (
        (tagFilterLower.length > 0 && tagLower === tagFilterLower) ||
        terms.some((term) => tagLower.includes(term))
      )
    })

    return {
      id: entry.id,
      title: entry.title,
      matchedTerms,
      titleHasMatch,
      subtitleHasMatch,
      tagMatches,
    }
  })
}

export function buildHubSearchRelatedQueries(
  _entries: readonly HubSearchEntry[],
  rawQuery: string,
  result: Pick<HubSearchV17Result, 'facets' | 'querySummary'>,
  limit = 4,
): HubSearchRelatedQuery[] {
  const cap = Math.max(0, limit)
  if (cap === 0) return []

  const trimmed = rawQuery.trim()
  const parsed = parseHubSearchQuery(trimmed)
  const suggestions: HubSearchRelatedQuery[] = []
  const seen = new Set<string>()

  const pushUnique = (item: HubSearchRelatedQuery) => {
    const key = item.query.trim().toLowerCase()
    if (!key || seen.has(key) || key === trimmed.toLowerCase()) return
    seen.add(key)
    suggestions.push(item)
  }

  for (const tagItem of result.facets.topTags) {
    if (suggestions.length >= cap) break
    if (parsed.tagFilter?.toLowerCase() === tagItem.tag.toLowerCase()) continue
    const nextQuery = trimmed ? `${trimmed} #${tagItem.tag}` : `#${tagItem.tag}`
    pushUnique({
      query: nextQuery,
      label: `加上 #${tagItem.tag}`,
      reason: 'tag',
    })
  }

  if (suggestions.length < cap && !parsed.scope) {
    if (result.facets.byKind.post > 0) {
      pushUnique({
        query: trimmed ? `post: ${trimmed}` : 'post:',
        label: '仅看文章',
        reason: 'scope',
      })
    }
    if (suggestions.length < cap && result.facets.byKind.route > 0) {
      pushUnique({
        query: trimmed ? `route: ${trimmed}` : 'route:',
        label: '仅看页面',
        reason: 'scope',
      })
    }
  }

  if (suggestions.length < cap && !parsed.categoryFilter) {
    const categories: Array<[HubSearchCategory, number]> = [
      ['core', result.facets.byCategory.core],
      ['life', result.facets.byCategory.life],
      ['content', result.facets.byCategory.content],
      ['action', result.facets.byCategory.action],
    ]
    categories.sort((a, b) => b[1] - a[1])
    for (const [cat, count] of categories) {
      if (suggestions.length >= cap) break
      if (count <= 0) continue
      pushUnique({
        query: trimmed ? `${trimmed} cat:${cat}` : `cat:${cat}`,
        label: `分类:${CATEGORY_LABELS[cat]}`,
        reason: 'category',
      })
    }
  }

  return suggestions.slice(0, cap)
}

export function buildHubSearchKeyboardHints(
  result: Pick<HubSearchV17Result, 'results' | 'breadcrumbs'>,
): HubSearchKeyboardHint[] {
  const hints: HubSearchKeyboardHint[] = []
  if (result.results.length > 0) {
    hints.push({ key: '↑↓', label: '选择' })
    hints.push({ key: 'Enter', label: '打开' })
  }
  if (result.breadcrumbs.length > 1) {
    hints.push({ key: 'Backspace', label: '移除筛选' })
  }
  hints.push({ key: 'Esc', label: result.breadcrumbs.length > 1 ? '清空' : '关闭' })
  return hints
}

export function buildHubSearchV18(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  options: HubSearchV18Options = {},
): HubSearchV18Result {
  const v17 = buildHubSearchV17(entries, rawQuery, options)
  const highlights = buildHubSearchResultHighlights(v17.results, rawQuery)
  const relatedQueries = buildHubSearchRelatedQueries(
    entries,
    rawQuery,
    v17,
    options.relatedLimit ?? 4,
  )
  const keyboardHints = buildHubSearchKeyboardHints(v17)

  return {
    ...v17,
    highlights,
    relatedQueries,
    keyboardHints,
  }
}

export type HubSearchDeepIntentKind =
  | 'empty'
  | 'action'
  | 'filter'
  | 'read'
  | 'navigate'
  | 'explore'

export interface HubSearchIntentAnalysis {
  intent: HubSearchDeepIntentKind
  confidence: 'high' | 'medium' | 'low'
  matchedSignals: string[]
  suggestedScope: HubSearchScope | null
}

export interface HubSearchShortcut {
  id: string
  label: string
  description: string
  query: string
  to?: string
  action?: string
  kind: 'macro' | 'action' | 'route'
  shortcutHint?: string
}

export interface HubSearchShortcutsOptions {
  limit?: number
  recentRoutes?: readonly string[]
}

export interface HubSearchDeepResultsOptions extends HubSearchV18Options {
  shortcutLimit?: number
}

export interface HubSearchDeepResult extends HubSearchV18Result {
  intentAnalysis: HubSearchIntentAnalysis
  shortcuts: HubSearchShortcut[]
}

const ACTION_INTENT_KEYWORDS = [
  'action:',
  'macro:',
  '切换',
  '打开',
  '跳转',
  '设置',
  '极简',
  '夜间',
  '深色',
  '浅色',
  '复制',
  '清空',
] as const

const READ_INTENT_KEYWORDS = [
  'post:',
  '博客',
  '文章',
  '随笔',
  '记录',
  '笔记',
  'blog',
  'post',
  'article',
  'notes',
] as const

const NAVIGATE_INTENT_KEYWORDS = [
  'route:',
  '主页',
  '小窝',
  '情侣',
  '旅行',
  '回忆',
  '清单',
  '留言',
  '关于',
  'nest',
  'love',
  'trips',
  'memories',
  'todos',
  'guestbook',
  'about',
] as const

export function analyzeHubSearchIntent(rawQuery: string): HubSearchIntentAnalysis {
  const trimmed = rawQuery.trim()
  if (!trimmed) {
    return {
      intent: 'empty',
      confidence: 'high',
      matchedSignals: [],
      suggestedScope: null,
    }
  }

  const lower = trimmed.toLowerCase()
  const signals: string[] = []

  if (
    lower.includes('tag:') ||
    lower.includes('cat:') ||
    lower.includes('author:') ||
    /(?:^|\s)-\S+/.test(trimmed)
  ) {
    signals.push('structured-filter')
    return {
      intent: 'filter',
      confidence: 'high',
      matchedSignals: signals,
      suggestedScope: null,
    }
  }

  for (const kw of ACTION_INTENT_KEYWORDS) {
    if (lower.includes(kw)) {
      signals.push(kw)
    }
  }
  if (signals.length > 0) {
    return {
      intent: 'action',
      confidence: signals.some((s) => s.endsWith(':')) ? 'high' : 'medium',
      matchedSignals: signals,
      suggestedScope: 'action',
    }
  }

  for (const kw of READ_INTENT_KEYWORDS) {
    if (lower.includes(kw)) {
      signals.push(kw)
    }
  }
  if (signals.length > 0) {
    return {
      intent: 'read',
      confidence: lower.includes('post:') ? 'high' : 'medium',
      matchedSignals: signals,
      suggestedScope: 'post',
    }
  }

  for (const kw of NAVIGATE_INTENT_KEYWORDS) {
    if (lower.includes(kw)) {
      signals.push(kw)
    }
  }
  if (signals.length > 0 || trimmed.startsWith('/')) {
    if (trimmed.startsWith('/')) signals.push('path-prefix')
    return {
      intent: 'navigate',
      confidence: lower.includes('route:') || trimmed.startsWith('/') ? 'high' : 'medium',
      matchedSignals: signals,
      suggestedScope: 'route',
    }
  }

  return {
    intent: 'explore',
    confidence: 'low',
    matchedSignals: [],
    suggestedScope: 'all',
  }
}

export function buildHubSearchShortcuts(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  options: HubSearchShortcutsOptions = {},
): HubSearchShortcut[] {
  const cap = Math.max(0, options.limit ?? 4)
  if (cap === 0) return []

  const trimmed = rawQuery.trim()
  const lower = trimmed.toLowerCase()
  const intent = analyzeHubSearchIntent(rawQuery)
  const shortcuts: HubSearchShortcut[] = []
  const seenIds = new Set<string>()

  const pushShortcut = (item: HubSearchShortcut) => {
    if (shortcuts.length >= cap || seenIds.has(item.id)) return
    seenIds.add(item.id)
    shortcuts.push(item)
  }

  const actionEntries = entries.filter((entry) => entry.kind === 'action')
  for (const entry of actionEntries) {
    const haystack = `${entry.title} ${entry.subtitle} ${(entry.keywords ?? []).join(' ')}`.toLowerCase()
    if (!lower || haystack.includes(lower) || intent.intent === 'action') {
      pushShortcut({
        id: `shortcut:${entry.id}`,
        label: entry.title,
        description: entry.subtitle,
        query: entry.title,
        to: entry.to,
        action: entry.action,
        kind: 'action',
        shortcutHint: entry.shortcutHint,
      })
    }
  }

  for (const macro of HUB_COMMAND_MACROS) {
    const matchesQuery =
      !lower ||
      macro.trigger.toLowerCase().includes(lower) ||
      macro.label.toLowerCase().includes(lower) ||
      macro.expandedQuery.toLowerCase().includes(lower)
    if (matchesQuery || intent.intent === 'empty' || intent.intent === 'action') {
      pushShortcut({
        id: macro.id,
        label: macro.label,
        description: macro.description,
        query: macro.trigger,
        to: macro.targetRoute,
        kind: 'macro',
        shortcutHint: macro.trigger,
      })
    }
  }

  if (options.recentRoutes && options.recentRoutes.length > 0) {
    for (const recentRoute of options.recentRoutes) {
      const routeEntry = entries.find((entry) => entry.kind === 'route' && entry.to === recentRoute)
      if (!routeEntry) continue
      pushShortcut({
        id: `recent:${routeEntry.id}`,
        label: routeEntry.title,
        description: `最近访问 · ${routeEntry.subtitle}`,
        query: routeEntry.title,
        to: routeEntry.to,
        kind: 'route',
        shortcutHint: routeEntry.shortcutHint ?? routeEntry.to,
      })
    }
  }

  return shortcuts.slice(0, cap)
}

export function buildHubSearchDeepResults(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  options: HubSearchDeepResultsOptions = {},
): HubSearchDeepResult {
  const base = buildHubSearchV18(entries, rawQuery, options)
  const intentAnalysis = analyzeHubSearchIntent(rawQuery)
  const shortcuts = buildHubSearchShortcuts(entries, rawQuery, {
    limit: options.shortcutLimit ?? 4,
    recentRoutes: options.recentRoutes,
  })

  return {
    ...base,
    intentAnalysis,
    shortcuts,
  }
}

export function highlightHubSearchSnippet(
  text: string,
  tokens: readonly string[],
): HubSearchHighlightSegment[] {
  if (!text) return []
  const cleanTokens = tokens
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length > 0)
  if (cleanTokens.length === 0) {
    return [{ text, matched: false }]
  }

  const lower = text.toLowerCase()
  const ranges: Array<[number, number]> = []
  for (const token of cleanTokens) {
    let idx = lower.indexOf(token)
    while (idx !== -1) {
      ranges.push([idx, idx + token.length])
      idx = lower.indexOf(token, idx + token.length)
    }
  }

  if (ranges.length === 0) {
    return [{ text, matched: false }]
  }

  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const merged: Array<[number, number]> = [ranges[0]]
  for (let i = 1; i < ranges.length; i += 1) {
    const prev = merged[merged.length - 1]
    const curr = ranges[i]
    if (curr[0] <= prev[1]) {
      prev[1] = Math.max(prev[1], curr[1])
    } else {
      merged.push(curr)
    }
  }

  const segments: HubSearchHighlightSegment[] = []
  let cursor = 0
  for (const [start, end] of merged) {
    if (start > cursor) {
      segments.push({ text: text.slice(cursor, start), matched: false })
    }
    segments.push({ text: text.slice(start, end), matched: true })
    cursor = end
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), matched: false })
  }
  return segments
}

export function suggestHubSearchQueries(
  entries: readonly HubSearchEntry[],
  partialQuery: string,
  recentQueries: readonly string[] = [],
  limit = 6,
): string[] {
  const cap = Math.max(1, Math.floor(limit))
  const needle = partialQuery.trim().toLowerCase()
  const seen = new Set<string>()
  const suggestions: string[] = []

  const pushSuggestion = (raw: string) => {
    const trimmed = raw.trim()
    if (!trimmed) return
    const key = trimmed.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    suggestions.push(trimmed)
  }

  for (const recent of recentQueries) {
    if (!needle || recent.toLowerCase().includes(needle)) {
      pushSuggestion(recent)
      if (suggestions.length >= cap) return suggestions
    }
  }

  for (const entry of entries) {
    const candidates = [entry.title, ...(entry.tags ?? []), ...(entry.keywords ?? [])]
    for (const candidate of candidates) {
      if (!needle || candidate.toLowerCase().includes(needle)) {
        pushSuggestion(candidate)
        if (suggestions.length >= cap) return suggestions
      }
    }
  }

  return suggestions
}

export function computeFuzzyMatchScore(query: string, target: string): number {
  const q = query.trim().toLowerCase()
  const t = target.trim().toLowerCase()
  if (!q || !t) return 0
  if (q === t) return 1
  if (t.includes(q)) return Math.min(0.95, 0.75 + (q.length / t.length) * 0.2)

  let qi = 0
  let gaps = 0
  let lastMatchIdx = -1
  for (let ti = 0; ti < t.length && qi < q.length; ti += 1) {
    if (t[ti] === q[qi]) {
      if (lastMatchIdx !== -1 && ti - lastMatchIdx > 1) {
        gaps += ti - lastMatchIdx - 1
      }
      lastMatchIdx = ti
      qi += 1
    }
  }
  if (qi < q.length) return 0
  const density = q.length / (q.length + gaps)
  return Number(Math.max(0.1, Math.min(0.7, density * 0.7)).toFixed(4))
}

export interface ExpandedHubSearchQuery {
  originalQuery: string
  expandedTerms: string[]
  macroMatched: HubCommandMacro | null
}

export function expandHubSearchQuerySynonyms(
  rawQuery: string,
  maxExpansions = 6,
): ExpandedHubSearchQuery {
  const trimmed = rawQuery.trim()
  const cap = Math.max(1, Math.floor(maxExpansions))
  const macroMatched =
    HUB_COMMAND_MACROS.find((m) => m.trigger.toLowerCase() === trimmed.toLowerCase()) ?? null
  const parsed = parseHubSearchQuery(trimmed)

  const seen = new Set<string>()
  const expandedTerms: string[] = []
  const pushTerm = (term: string) => {
    const clean = term.trim()
    if (!clean) return
    const key = clean.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    expandedTerms.push(clean)
  }

  for (const token of parsed.tokens) {
    pushTerm(token)
    const aliases = TERM_ALIAS_EXPANSIONS[token.toLowerCase()] ?? []
    for (const alias of aliases) {
      if (expandedTerms.length >= cap) break
      pushTerm(alias)
    }
    if (expandedTerms.length >= cap) break
  }

  return {
    originalQuery: trimmed,
    expandedTerms: expandedTerms.slice(0, cap),
    macroMatched,
  }
}

export interface HubSearchFacetCounts {
  total: number
  byKind: Record<HubSearchKind, number>
  byCategory: Record<HubSearchCategory, number>
  topTags: Array<{ tag: string; count: number }>
}

export function buildHubSearchFacetCounts(
  entries: readonly HubSearchEntry[],
  tagLimit = 8,
): HubSearchFacetCounts {
  const byKind: Record<HubSearchKind, number> = { route: 0, post: 0, action: 0 }
  const byCategory: Record<HubSearchCategory, number> = {
    core: 0,
    life: 0,
    content: 0,
    action: 0,
  }
  const tagMap = new Map<string, { display: string; count: number }>()

  for (const entry of entries) {
    byKind[entry.kind] += 1
    if (entry.category) {
      byCategory[entry.category] += 1
    }
    const seenTags = new Set<string>()
    for (const rawTag of entry.tags ?? []) {
      const tag = rawTag.trim()
      if (!tag) continue
      const key = tag.toLowerCase()
      if (seenTags.has(key)) continue
      seenTags.add(key)
      const prev = tagMap.get(key)
      if (prev) {
        prev.count += 1
      } else {
        tagMap.set(key, { display: tag, count: 1 })
      }
    }
  }

  const topTags = Array.from(tagMap.values())
    .sort((a, b) => b.count - a.count || a.display.localeCompare(b.display))
    .slice(0, Math.max(1, Math.floor(tagLimit)))
    .map((item) => ({ tag: item.display, count: item.count }))

  return {
    total: entries.length,
    byKind,
    byCategory,
    topTags,
  }
}

export interface HubSearchRecencyOptions {
  nowMs?: number
  halfLifeDays?: number
  recencyMaxBoost?: number
  limit?: number
}

export interface HubSearchRecencyScore {
  score: number
  baseScore: number
  recencyBoost: number
  matchedField: string
}

export function scoreHubEntryWithRecency(
  entry: HubSearchEntry,
  rawQuery: string,
  options: HubSearchRecencyOptions = {},
): HubSearchRecencyScore {
  const q = rawQuery.trim().toLowerCase()
  if (!q) {
    return { score: 0, baseScore: 0, recencyBoost: 0, matchedField: '' }
  }

  const base = scoreEntryWithField(entry, q)
  if (base.score <= 0) {
    return { score: 0, baseScore: 0, recencyBoost: 0, matchedField: '' }
  }

  const maxBoost = Math.max(0, options.recencyMaxBoost ?? 15)
  const halfLifeDays = Math.max(1, options.halfLifeDays ?? 30)
  const nowMs = options.nowMs ?? Date.now()

  let recencyBoost = 0
  if (typeof entry.updatedAt === 'number' && Number.isFinite(entry.updatedAt) && entry.updatedAt > 0) {
    const updatedMs = entry.updatedAt < 1e11 ? entry.updatedAt * 1000 : entry.updatedAt
    const ageDays = Math.max(0, (nowMs - updatedMs) / (1000 * 60 * 60 * 24))
    recencyBoost = Math.round(maxBoost * Math.exp(-ageDays / halfLifeDays) * 100) / 100
  }

  return {
    score: Math.round((base.score + recencyBoost) * 100) / 100,
    baseScore: base.score,
    recencyBoost,
    matchedField: base.matchedField,
  }
}

export function rankHubSearchWithRecency(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  options: HubSearchRecencyOptions = {},
): HubSearchEntry[] {
  const q = rawQuery.trim().toLowerCase()
  if (!q) return []
  const limit = Math.max(1, Math.floor(options.limit ?? 12))
  const kindOrder: Record<HubSearchKind, number> = { route: 0, action: 1, post: 2 }

  const scored: Array<{ entry: HubSearchEntry; detail: HubSearchRecencyScore }> = []
  for (const entry of entries) {
    const detail = scoreHubEntryWithRecency(entry, q, options)
    if (detail.score > 0) {
      scored.push({ entry, detail })
    }
  }

  scored.sort((a, b) => {
    if (b.detail.score !== a.detail.score) return b.detail.score - a.detail.score
    const aTime = a.entry.updatedAt ?? 0
    const bTime = b.entry.updatedAt ?? 0
    if (bTime !== aTime) return bTime - aTime
    return kindOrder[a.entry.kind] - kindOrder[b.entry.kind]
  })

  return scored.slice(0, limit).map(({ entry, detail }) => ({
    ...entry,
    score: detail.score,
    matchedField: detail.matchedField,
  }))
}

export interface HubSearchFacetFilter {
  kind?: HubSearchKind | 'all'
  category?: HubSearchCategory | 'all'
  tag?: string | null
  tagLimit?: number
}

export interface HubSearchFacetFilterResult {
  entries: HubSearchEntry[]
  facets: HubSearchFacetCounts
}

export function filterHubEntriesByFacet(
  entries: readonly HubSearchEntry[],
  filter: HubSearchFacetFilter = {},
): HubSearchFacetFilterResult {
  const kind = filter.kind && filter.kind !== 'all' ? filter.kind : null
  const category = filter.category && filter.category !== 'all' ? filter.category : null
  const tagLower = filter.tag?.trim().toLowerCase() || null

  const filtered = entries.filter((entry) => {
    if (kind && entry.kind !== kind) return false
    if (category && entry.category !== category) return false
    if (tagLower) {
      const hasTag = (entry.tags ?? []).some((t) => t.trim().toLowerCase() === tagLower)
      if (!hasTag) return false
    }
    return true
  })

  return {
    entries: filtered,
    facets: buildHubSearchFacetCounts(filtered, filter.tagLimit ?? 8),
  }
}

export interface HubSearchExtractedEntities {
  tags: string[]
  authors: string[]
  routePaths: string[]
  years: number[]
  excludedTerms: string[]
  residualQuery: string
}

export function extractHubSearchEntities(rawQuery: string): HubSearchExtractedEntities {
  const tokens = rawQuery.trim().split(/\s+/).filter(Boolean)
  const tags: string[] = []
  const authors: string[] = []
  const routePaths: string[] = []
  const years: number[] = []
  const excludedTerms: string[] = []
  const residual: string[] = []

  const pushUnique = <T>(arr: T[], value: T) => {
    if (!arr.includes(value)) arr.push(value)
  }

  for (const token of tokens) {
    const lower = token.toLowerCase()
    if (lower.startsWith('tag:') && token.length > 4) {
      pushUnique(tags, token.slice(4).toLowerCase())
    } else if (token.startsWith('#') && token.length > 1) {
      pushUnique(tags, token.slice(1).toLowerCase())
    } else if (lower.startsWith('author:') && token.length > 7) {
      pushUnique(authors, token.slice(7).toLowerCase())
    } else if (token.startsWith('@') && token.length > 1) {
      pushUnique(authors, token.slice(1).toLowerCase())
    } else if (token.startsWith('/') && token.length > 1) {
      pushUnique(routePaths, lower)
    } else if (/^(19|20)\d{2}$/.test(token)) {
      pushUnique(years, Number(token))
    } else if (token.startsWith('-') && token.length > 1) {
      pushUnique(excludedTerms, token.slice(1).toLowerCase())
    } else {
      residual.push(token)
    }
  }

  return {
    tags,
    authors,
    routePaths,
    years,
    excludedTerms,
    residualQuery: residual.join(' '),
  }
}

export interface HubSearchFacetRerankOptions {
  preferredKind?: HubSearchKind | null
  preferredCategory?: HubSearchCategory | null
  preferredTags?: readonly string[]
  kindBoost?: number
  categoryBoost?: number
  tagBoost?: number
  limit?: number
}

export function rerankHubSearchByFacet(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  options: HubSearchFacetRerankOptions = {},
): HubSearchEntry[] {
  const q = rawQuery.trim().toLowerCase()
  if (!q) return []

  const limit = Math.max(1, Math.floor(options.limit ?? 12))
  const kindBoost = Math.max(0, options.kindBoost ?? 12)
  const categoryBoost = Math.max(0, options.categoryBoost ?? 8)
  const tagBoost = Math.max(0, options.tagBoost ?? 6)
  const preferredTags = new Set(
    (options.preferredTags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean),
  )

  const scored: Array<{ entry: HubSearchEntry; score: number; matchedField: string }> = []
  for (const entry of entries) {
    const base = scoreEntryWithField(entry, q)
    if (base.score <= 0) continue

    let boost = 0
    if (options.preferredKind && entry.kind === options.preferredKind) {
      boost += kindBoost
    }
    if (options.preferredCategory && entry.category === options.preferredCategory) {
      boost += categoryBoost
    }
    if (preferredTags.size > 0 && entry.tags?.length) {
      const overlap = entry.tags.filter((t) => preferredTags.has(t.trim().toLowerCase())).length
      boost += overlap * tagBoost
    }

    scored.push({
      entry,
      score: Math.round((base.score + boost) * 100) / 100,
      matchedField: base.matchedField,
    })
  }

  scored.sort((a, b) => b.score - a.score)

  return scored.slice(0, limit).map(({ entry, score, matchedField }) => ({
    ...entry,
    score,
    matchedField,
  }))
}

export interface HubSearchRecoverySuggestions {
  relaxedQuery: string | null
  fuzzyMatches: HubSearchEntry[]
  popularTags: string[]
  fallbackEntries: HubSearchEntry[]
}

export function buildZeroResultRecoverySuggestions(
  entries: readonly HubSearchEntry[],
  rawQuery: string,
  limit = 4,
): HubSearchRecoverySuggestions {
  const safeLimit = Math.max(1, Math.floor(limit))
  const entities = extractHubSearchEntities(rawQuery)
  const trimmed = rawQuery.trim()
  const relaxedQuery =
    entities.residualQuery && entities.residualQuery.toLowerCase() !== trimmed.toLowerCase()
      ? entities.residualQuery
      : null

  const fuzzyTarget = (entities.residualQuery || trimmed).toLowerCase()
  const fuzzyMatches = fuzzyTarget
    ? entries
        .map((entry) => {
          const titleScore = computeFuzzyMatchScore(fuzzyTarget, entry.title)
          const routeScore = computeFuzzyMatchScore(fuzzyTarget, entry.to)
          const best = Math.max(titleScore, routeScore)
          return { entry, score: best }
        })
        .filter((item) => item.score > 0.2)
        .sort((a, b) => b.score - a.score)
        .slice(0, safeLimit)
        .map((item) => ({
          ...item.entry,
          score: Math.round(item.score * 100) / 100,
          matchedField: 'fuzzy',
        }))
    : []

  const facets = buildHubSearchFacetCounts(entries, safeLimit)
  const popularTags = facets.topTags.map((t) => t.tag)

  const fallbackEntries = entries
    .filter((entry) => entry.kind === 'route')
    .slice(0, safeLimit)

  return {
    relaxedQuery,
    fuzzyMatches,
    popularTags,
    fallbackEntries,
  }
}

export interface HubSearchSnippetHighlight {
  snippet: string
  segments: HubSearchHighlightSegment[]
  hasMatch: boolean
}

export function extractMatchedSnippetHighlight(
  text: string,
  rawQuery: string,
  maxLength = 80,
): HubSearchSnippetHighlight {
  if (!text) {
    return { snippet: '', segments: [], hasMatch: false }
  }
  const safeMax = Math.max(16, Math.floor(maxLength))
  const fullSegments = highlightSearchMatch(text, rawQuery)
  const firstMatchIdx = fullSegments.findIndex((seg) => seg.matched)

  if (firstMatchIdx === -1) {
    const clipped = text.length > safeMax ? `${text.slice(0, safeMax - 1).trimEnd()}…` : text
    return {
      snippet: clipped,
      segments: [{ text: clipped, matched: false }],
      hasMatch: false,
    }
  }

  if (text.length <= safeMax) {
    return {
      snippet: text,
      segments: fullSegments,
      hasMatch: true,
    }
  }

  let matchStartOffset = 0
  for (let i = 0; i < firstMatchIdx; i++) {
    matchStartOffset += fullSegments[i]!.text.length
  }
  const matchLen = fullSegments[firstMatchIdx]!.text.length
  const contextBefore = Math.floor((safeMax - matchLen) / 2)
  const start = Math.max(0, matchStartOffset - Math.max(8, contextBefore))
  const end = Math.min(text.length, start + safeMax)
  const adjustedStart = Math.max(0, end - safeMax)

  const prefix = adjustedStart > 0 ? '…' : ''
  const suffix = end < text.length ? '…' : ''
  const windowText = `${prefix}${text.slice(adjustedStart, end)}${suffix}`

  return {
    snippet: windowText,
    segments: highlightSearchMatch(windowText, rawQuery),
    hasMatch: true,
  }
}

export interface FacetedMatchResult {
  matched: boolean
  matchedFacets: string[]
}

export function matchHubEntryWithFacetedFilters(
  entry: HubSearchEntry,
  rawQuery: string,
): FacetedMatchResult {
  const parsed = parseHubSearchQuery(rawQuery)
  const matchedFacets: string[] = []

  if (parsed.scope && parsed.scope !== 'all') {
    if (entry.kind !== parsed.scope) return { matched: false, matchedFacets: [] }
    matchedFacets.push(`scope:${parsed.scope}`)
  }

  if (parsed.categoryFilter) {
    if (entry.category !== parsed.categoryFilter) return { matched: false, matchedFacets: [] }
    matchedFacets.push(`category:${parsed.categoryFilter}`)
  }

  if (parsed.authorFilter) {
    const kws = (entry.keywords ?? []).map((k) => k.toLowerCase())
    const titleLower = entry.title.toLowerCase()
    if (!kws.some((k) => k.includes(parsed.authorFilter!)) && !titleLower.includes(parsed.authorFilter!)) {
      return { matched: false, matchedFacets: [] }
    }
    matchedFacets.push(`author:${parsed.authorFilter}`)
  }

  if (parsed.tagFilter) {
    const tags = entry.tags ?? []
    if (!tags.some((t) => t.toLowerCase().includes(parsed.tagFilter!))) {
      return { matched: false, matchedFacets: [] }
    }
    matchedFacets.push(`tag:${parsed.tagFilter}`)
  }

  if (parsed.excludedTerms && parsed.excludedTerms.length > 0) {
    const haystack = `${entry.title} ${entry.subtitle} ${(entry.tags ?? []).join(' ')} ${(entry.keywords ?? []).join(' ')}`.toLowerCase()
    if (parsed.excludedTerms.some((ex) => haystack.includes(ex))) {
      return { matched: false, matchedFacets: [] }
    }
  }

  for (const token of parsed.tokens) {
    const res = scoreEntryWithField(entry, token)
    if (res.score <= 0) return { matched: false, matchedFacets: [] }
    if (res.matchedField && !matchedFacets.includes(res.matchedField)) {
      matchedFacets.push(res.matchedField)
    }
  }

  return { matched: true, matchedFacets }
}

export function rankHubEntriesByWeightedTags(
  entries: readonly HubSearchEntry[],
  preferredTags: Readonly<Record<string, number>>,
  rawQuery = '',
  limit = 12,
): HubSearchEntry[] {
  const normalizedWeights = new Map<string, number>()
  for (const [tag, weight] of Object.entries(preferredTags)) {
    const key = tag.trim().toLowerCase()
    if (key && Number.isFinite(weight) && weight !== 0) {
      normalizedWeights.set(key, weight)
    }
  }

  const trimmedQuery = rawQuery.trim().toLowerCase()
  const safeLimit = Math.max(1, Math.floor(limit))
  const scored: HubSearchEntry[] = []

  for (const entry of entries) {
    const baseScore = trimmedQuery ? scoreEntry(entry, trimmedQuery) : 40
    if (trimmedQuery && baseScore <= 0) continue

    let tagBonus = 0
    for (const tag of entry.tags ?? []) {
      const w = normalizedWeights.get(tag.trim().toLowerCase())
      if (w !== undefined) tagBonus += w
    }

    const total = baseScore + tagBonus
    if (total <= 0) continue
    scored.push({
      ...entry,
      score: total,
    })
  }

  scored.sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
  return scored.slice(0, safeLimit)
}

export function buildSearchHistorySuggestions(
  history: readonly string[],
  rawQuery: string,
  limit = 6,
): string[] {
  const safeLimit = Math.max(1, Math.floor(limit))
  const q = rawQuery.trim().toLowerCase()
  const seen = new Set<string>()
  const uniqueHistory: string[] = []

  for (const item of history) {
    const trimmed = item.trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    uniqueHistory.push(trimmed)
  }

  if (!q) return uniqueHistory.slice(0, safeLimit)

  const ranked: Array<{ item: string; rank: number }> = []
  for (const item of uniqueHistory) {
    const lower = item.toLowerCase()
    if (lower === q) {
      ranked.push({ item, rank: 3 })
    } else if (lower.startsWith(q)) {
      ranked.push({ item, rank: 2 })
    } else if (lower.includes(q)) {
      ranked.push({ item, rank: 1 })
    } else if (q.length >= 2 && isSubsequenceMatch(q, lower)) {
      ranked.push({ item, rank: 0.5 })
    }
  }

  ranked.sort((a, b) => b.rank - a.rank)
  return ranked.slice(0, safeLimit).map((r) => r.item)
}
