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
  cleanQuery: string
  tokens: string[]
}

export type ParsedHubQuery = ParsedHubSearchQuery

export interface SearchHubEntriesV2Options {
  scope?: HubSearchScope
  recentRoutes?: readonly string[]
  pinnedIds?: readonly string[]
  sortMode?: HubSearchSortMode
  limit?: number
}

export interface HubInstantAnswer {
  type: 'math' | 'date' | 'anniversary' | 'unit'
  title: string
  primaryValue: string
  subtitle: string
  copyText: string
}

export const HUB_SEARCH_HISTORY_STORAGE_KEY = 'tangwz:hub-search-history'
export const HUB_PINNED_QUERIES_STORAGE_KEY = 'tangwz:hub-search-pins'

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
    if (parsed.tagFilter) {
      const tags = entry.tags ?? []
      const matchedTag = tags.some((tag) => tag.toLowerCase().includes(parsed.tagFilter!))
      if (!matchedTag) return false
    }
    return true
  })

  if (parsed.tokens.length === 0) {
    if (parsed.scope === 'action') {
      const base = scopeFiltered.map((entry) => ({
        ...entry,
        score: 80,
        matchedField: 'action',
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

  return null
}
