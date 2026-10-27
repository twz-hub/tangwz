import { fetchJson } from '@/utils'

/** 后端 API 地址：开发环境 .env.development 指向本地 wrangler dev；留空表示同源 */
const API_BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/+$/, '')

// ---------- 设备状态 ----------

export interface DeviceStatus {
  id: string
  name: string
  type: string
  author: string
  online: boolean
  battery: number | null
  charging: boolean
  lastSeen: number
}

export async function fetchDeviceStatus(): Promise<DeviceStatus[]> {
  const data = await fetchJson<{ devices: DeviceStatus[] }>(`${API_BASE}/api/status`, 8000)
  return data.devices
}

// ---------- 博客文章 ----------

export interface PostSummary {
  slug: string
  title: string
  summary: string
  tags: string
  author: string
  created_at: number
  updated_at: number
}

export interface PostFull extends PostSummary {
  content_md: string
  status: string
}

export async function fetchPosts(
  limit = 20,
  offset = 0,
): Promise<{ posts: PostSummary[]; hasMore: boolean }> {
  return fetchJson<{ posts: PostSummary[]; hasMore: boolean }>(
    `${API_BASE}/api/posts?limit=${limit}&offset=${offset}`,
    10000,
  )
}

export async function fetchPost(slug: string): Promise<PostFull> {
  const data = await fetchJson<{ post: PostFull }>(
    `${API_BASE}/api/posts/${encodeURIComponent(slug)}`,
    10000,
  )
  return data.post
}

// ---------- 后台接口（Bearer 管理令牌） ----------

export interface AdminPostSummary extends PostSummary {
  status: string
  author: string
}

export interface PostInput {
  slug?: string
  title: string
  summary: string
  content_md: string
  tags: string
  status: 'published' | 'draft'
}

export async function adminListPosts(token: string): Promise<AdminPostSummary[]> {
  const res = await fetch(`${API_BASE}/api/admin/posts`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (res.status === 401) throw new Error('令牌无效')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = (await res.json()) as { posts: AdminPostSummary[] }
  return data.posts
}

export async function adminGetPost(token: string, slug: string): Promise<PostFull> {
  const res = await fetch(`${API_BASE}/api/admin/posts/${encodeURIComponent(slug)}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (res.status === 401) throw new Error('令牌无效')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = (await res.json()) as { post: PostFull }
  return data.post
}

export async function adminSavePost(token: string, post: PostInput): Promise<{ slug: string }> {
  const res = await fetch(`${API_BASE}/api/admin/posts`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(post),
  })
  if (res.status === 401) throw new Error('令牌无效')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return (await res.json()) as { slug: string }
}

export async function adminDeletePost(token: string, slug: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/admin/posts/${encodeURIComponent(slug)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (res.status === 401) throw new Error('令牌无效')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
}

// ---------- 留言板：读公开，写有频率限制，删除需管理令牌 ----------

export interface GuestbookMessage {
  id: number
  nickname: string
  content: string
  created_at: number
}

export async function fetchGuestbook(): Promise<GuestbookMessage[]> {
  const data = await fetchJson<{ messages: GuestbookMessage[] }>(
    `${API_BASE}/api/guestbook`,
    8000,
  )
  return data.messages
}

export async function postGuestbook(nickname: string, content: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/guestbook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nickname, content }),
  })
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(data?.error ?? `HTTP ${res.status}`)
  }
}

export async function adminDeleteGuestbook(token: string, id: number): Promise<void> {
  const res = await fetch(`${API_BASE}/api/guestbook/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (res.status === 401) throw new Error('令牌无效')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
}

// ---------- 情侣空间：读公开，写需双人口令（作者身份由后端按口令解析） ----------

export type CoupleAuthor = 'tangwz' | 'lixq'

/** 口令校验：有效返回作者身份，无效返回 null */
export async function coupleCheckAuth(token: string): Promise<CoupleAuthor | null> {
  const res = await fetch(`${API_BASE}/api/couple/check`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) return null
  const data = (await res.json()) as { author: CoupleAuthor }
  return data.author
}

export interface CoupleProfile {
  name1: string
  name2: string
  avatar1: string
  avatar2: string
  anniversary: string
  quotes: string
}

/** 空间设置公开只读；null 表示还没保存过（前端回退到 config 默认值） */
export async function fetchCoupleProfile(): Promise<CoupleProfile | null> {
  const data = await fetchJson<{ profile: CoupleProfile | null }>(
    `${API_BASE}/api/couple/profile`,
    8000,
  )
  return data.profile
}

/** 空间设置两人都可保存；只提交允许管理的字段，服务端按口令身份过滤 */
export async function adminSaveCoupleProfile(
  token: string,
  profile: Partial<CoupleProfile>,
): Promise<void> {
  const res = await fetch(`${API_BASE}/api/couple/profile`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
}

export interface CoupleMoment {
  id: number
  author: string
  content: string
  images: string[]
  created_at: number
}

export async function coupleListMoments(): Promise<CoupleMoment[]> {
  const data = await fetchJson<{ moments: CoupleMoment[] }>(
    `${API_BASE}/api/couple/moments`,
    8000,
  )
  return data.moments
}

/** 分页拉动态（/love 用）：首页 limit 条，向后翻用 before_id = 上一页最小 id */
export async function coupleListMomentsPaged(
  limit = 20,
  beforeId?: number,
): Promise<CoupleMoment[]> {
  const params = new URLSearchParams({ limit: String(limit) })
  if (beforeId) params.set('before_id', String(beforeId))
  const data = await fetchJson<{ moments: CoupleMoment[] }>(
    `${API_BASE}/api/couple/moments?${params}`,
    8000,
  )
  return data.moments
}

/** images：0~4 张 data URL（前端已压缩），内容和图片至少一样 */
export async function coupleCreateMoment(
  token: string,
  content: string,
  images: string[] = [],
): Promise<void> {
  const res = await fetch(`${API_BASE}/api/couple/moments`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ content, images }),
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
}

export async function coupleDeleteMoment(token: string, id: number): Promise<void> {
  const res = await fetch(`${API_BASE}/api/couple/moments/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
}

// ---------- 图床上传（R2）：返回公开 URL；503 = 未启用，调用方降级 data URL ----------

export async function uploadImage(token: string, blob: Blob): Promise<string> {
  const res = await fetch(`${API_BASE}/api/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/jpeg' },
    body: blob,
  })
  if (res.status === 503) throw new Error('图床未启用')
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = (await res.json()) as { url: string }
  return data.url
}

export interface CoupleDate {
  id: number
  title: string
  date: string
  repeat: boolean
  author: string
}

export async function fetchCoupleDates(): Promise<CoupleDate[]> {
  const data = await fetchJson<{ dates: CoupleDate[] }>(`${API_BASE}/api/couple/dates`, 8000)
  return data.dates
}

export async function coupleCreateDate(
  token: string,
  title: string,
  date: string,
  repeat: boolean,
): Promise<void> {
  const res = await fetch(`${API_BASE}/api/couple/dates`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, date, repeat }),
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(data?.error ?? `HTTP ${res.status}`)
  }
}

export async function coupleDeleteDate(token: string, id: number): Promise<void> {
  const res = await fetch(`${API_BASE}/api/couple/dates/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
}

export interface CoupleWish {
  id: number
  content: string
  done: boolean
  author: string
  created_at: number
}

export async function fetchCoupleWishes(): Promise<CoupleWish[]> {
  const data = await fetchJson<{ wishes: CoupleWish[] }>(`${API_BASE}/api/couple/wishes`, 8000)
  return data.wishes
}

export async function coupleCreateWish(token: string, content: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/couple/wishes`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ content }),
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(data?.error ?? `HTTP ${res.status}`)
  }
}

export async function coupleToggleWish(token: string, id: number): Promise<void> {
  const res = await fetch(`${API_BASE}/api/couple/wishes/${id}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
}

export async function coupleDeleteWish(token: string, id: number): Promise<void> {
  const res = await fetch(`${API_BASE}/api/couple/wishes/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
}

export interface CoupleTodo {
  id: number
  content: string
  done: boolean
  author: string
  created_at: number
}

export async function fetchCoupleTodos(token: string): Promise<CoupleTodo[]> {
  const res = await fetch(`${API_BASE}/api/couple/todos`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = (await res.json()) as { todos: CoupleTodo[] }
  return data.todos
}

export async function coupleCreateTodo(token: string, content: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/couple/todos`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ content }),
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(data?.error ?? `HTTP ${res.status}`)
  }
}

export async function coupleToggleTodo(token: string, id: number): Promise<void> {
  const res = await fetch(`${API_BASE}/api/couple/todos/${id}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
}

export async function coupleDeleteTodo(token: string, id: number): Promise<void> {
  const res = await fetch(`${API_BASE}/api/couple/todos/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
}

// ---------- 系统设置：读公开，写需管理权限 ----------

export interface SiteSettings {
  tangwz_avatar: string
  lixq_avatar: string
  tangwz_city: string
  lixq_city: string
  notice: string
  now_text: string
}

/** null 表示没保存过（前端回退到 config 默认值） */
export async function fetchSiteSettings(): Promise<SiteSettings | null> {
  const data = await fetchJson<{ settings: SiteSettings | null }>(
    `${API_BASE}/api/site/settings`,
    8000,
  )
  return data.settings
}

/** 只提交允许管理的字段：服务端按口令身份过滤，未提交的字段保留原值 */
export async function saveSiteSettings(
  token: string,
  settings: Partial<SiteSettings>,
): Promise<void> {
  const res = await fetch(`${API_BASE}/api/site/settings`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  })
  if (res.status === 401) throw new Error('令牌无效')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
}
