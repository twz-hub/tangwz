import type { PostSummary } from '@/lib/api'

export interface HubSearchEntry {
  id: string
  title: string
  subtitle: string
  to: string
  kind: 'route' | 'post'
  keywords?: string[]
  tags?: string[]
}

export function buildRouteEntries(tangwzName: string, lixqName: string): HubSearchEntry[] {
  return [
    { id: 'route:tangwz', title: tangwzName, subtitle: '个人主页 · /tangwz', to: '/tangwz', kind: 'route', keywords: ['tangwz', '主页', '个人主页'] },
    { id: 'route:lixq', title: lixqName, subtitle: '个人主页 · /lixq', to: '/lixq', kind: 'route', keywords: ['lixq', '主页', '个人主页'] },
    { id: 'route:blog', title: 'Blog', subtitle: '博客文章 · /blog', to: '/blog', kind: 'route', keywords: ['blog', '博客', '文章', '随笔'] },
    { id: 'route:love', title: '情侣空间', subtitle: '日常与纪念日 · /love', to: '/love', kind: 'route', keywords: ['love', '情侣', '空间', 'couple', '动态'] },
    { id: 'route:trips', title: '一起出发', subtitle: '旅行计划 · /trips', to: '/trips', kind: 'route', keywords: ['travel', 'trips', '旅行', '出发', '行程'] },
    { id: 'route:memories', title: '年度回忆册', subtitle: '年度记录 · /memories', to: '/memories', kind: 'route', keywords: ['yearbook', 'memories', '回忆', '年度', '回忆册'] },
    { id: 'route:todos', title: '想做的事', subtitle: '共同清单 · /todos', to: '/todos', kind: 'route', keywords: ['todos', 'todo', '想做的事', '待办', '清单'] },
    { id: 'route:guestbook', title: '留言板', subtitle: '访客留言 · /guestbook', to: '/guestbook', kind: 'route', keywords: ['guestbook', '留言', '留言板'] },
    { id: 'route:about', title: '关于', subtitle: '站点介绍 · /about', to: '/about', kind: 'route', keywords: ['about', '关于', '介绍'] },
    { id: 'route:nest', title: '我们的小窝', subtitle: '三维小窝 · /nest', to: '/nest', kind: 'route', keywords: ['nest', '小窝', '猫', '3d'] },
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
      keywords: [post.slug, post.author],
      tags,
    }
  })
}

function scoreEntry(entry: HubSearchEntry, q: string): number {
  const title = entry.title.toLowerCase()
  const subtitle = entry.subtitle.toLowerCase()
  const to = entry.to.toLowerCase()
  const keywords = entry.keywords ?? []
  const tags = entry.tags ?? []

  if (title === q) return 100
  if (title.startsWith(q)) return 85
  if (title.includes(q)) return 70
  if (tags.some((t) => t.toLowerCase() === q)) return 65
  if (keywords.some((kw) => kw.toLowerCase() === q)) return 60
  if (tags.some((t) => t.toLowerCase().includes(q))) return 50
  if (keywords.some((kw) => kw.toLowerCase().includes(q))) return 45
  if (to.includes(q)) return 35
  if (subtitle.includes(q)) return 25
  return 0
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
