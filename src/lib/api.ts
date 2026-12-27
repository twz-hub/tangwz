import { fetchJson, HttpError } from '@/utils'

/** 后端 API 地址：开发环境 .env.development 指向本地 wrangler dev；留空表示同源 */
const API_BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/+$/, '')

interface RequestOptions {
  method?: string
  token?: string
  body?: unknown
  timeoutMs?: number
  contentType?: string
}

/** 保持调用方的 ApiError 名称，公开读与鉴权写共用同一套 HTTP 错误。 */
export { HttpError as ApiError }

async function requestJson<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (options.token) headers.Authorization = `Bearer ${options.token}`
  if (options.body !== undefined) headers['Content-Type'] = options.contentType ?? 'application/json'
  try {
    return await fetchJson<T>(`${API_BASE}${path}`, options.timeoutMs ?? 10000, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined
        ? undefined
        : options.contentType && options.contentType !== 'application/json'
          ? (options.body as BodyInit)
          : JSON.stringify(options.body),
    })
  } catch (error) {
    if (error instanceof HttpError && error.status === 401) {
      throw new HttpError(401, '口令或令牌无效')
    }
    throw error
  }
}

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

export async function fetchDeviceStatus(signal?: AbortSignal): Promise<DeviceStatus[]> {
  const data = await fetchJson<{ devices: DeviceStatus[] }>(`${API_BASE}/api/status`, 8000, {
    signal,
    cache: 'no-store',
  })
  return data.devices
}

export interface IpGeoInfo {
  /** Cloudflare 边缘按访客 IP 给出的城市名（通常为英文），可能为空 */
  city: string
  latitude: number | null
  longitude: number | null
}

export async function fetchIpGeo(signal?: AbortSignal): Promise<IpGeoInfo> {
  return fetchJson<IpGeoInfo>(`${API_BASE}/api/geo`, 5000, { signal })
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
  signal?: AbortSignal,
): Promise<{ posts: PostSummary[]; hasMore: boolean }> {
  return fetchJson<{ posts: PostSummary[]; hasMore: boolean }>(
    `${API_BASE}/api/posts?limit=${limit}&offset=${offset}`,
    10000,
    { signal },
  )
}

export async function fetchPost(slug: string, signal?: AbortSignal): Promise<{
  post: PostFull
  previous: PostSummary | null
  next: PostSummary | null
}> {
  return fetchJson<{
    post: PostFull
    previous: PostSummary | null
    next: PostSummary | null
  }>(
    `${API_BASE}/api/posts/${encodeURIComponent(slug)}`,
    10000,
    { signal },
  )
}

// ---------- 后台接口（Bearer 管理令牌） ----------

export interface AdminPostSummary extends PostSummary {
  id: number
  status: string
  author: string
}

export type AdminPostRevision = Pick<AdminPostSummary, 'id' | 'updated_at'>

export interface PostInput {
  intent: 'create' | 'update'
  expected_post_id?: number
  expected_updated_at?: number
  slug?: string
  title: string
  summary: string
  content_md: string
  tags: string
  status: 'published' | 'draft'
}

export async function adminListPosts(token: string): Promise<AdminPostSummary[]> {
  const data = await requestJson<{ posts: AdminPostSummary[] }>('/api/admin/posts', { token })
  return data.posts
}

export async function adminGetPost(token: string, slug: string): Promise<PostFull & AdminPostRevision> {
  const data = await requestJson<{ post: PostFull & AdminPostRevision }>(
    `/api/admin/posts/${encodeURIComponent(slug)}`,
    { token },
  )
  return data.post
}

export async function adminSavePost(token: string, post: PostInput): Promise<AdminPostRevision & { slug: string }> {
  return requestJson<AdminPostRevision & { slug: string }>('/api/admin/posts', { method: 'POST', token, body: post })
}

export async function adminDeletePost(token: string, slug: string, expected: AdminPostRevision): Promise<void> {
  await requestJson(`/api/admin/posts/${encodeURIComponent(slug)}`, {
    method: 'DELETE', token, body: { expected_post_id: expected.id, expected_updated_at: expected.updated_at },
  })
}

// ---------- 留言板：读公开，写有频率限制，删除需管理令牌 ----------

export interface GuestbookMessage {
  id: number
  nickname: string
  content: string
  created_at: number
  parent_id?: number | null
}

export async function fetchGuestbook(): Promise<GuestbookMessage[]> {
  const data = await fetchJson<{ messages: GuestbookMessage[] }>(
    `${API_BASE}/api/guestbook`,
    8000,
  )
  return data.messages
}

export async function postGuestbook(
  nickname: string,
  content: string,
  parentId?: number | null,
): Promise<void> {
  const body: Record<string, unknown> = { nickname, content }
  if (typeof parentId === 'number' && Number.isFinite(parentId) && parentId > 0) {
    body.parent_id = parentId
  }
  await requestJson('/api/guestbook', { method: 'POST', body })
}

export async function adminDeleteGuestbook(token: string, id: number): Promise<void> {
  await requestJson(`/api/guestbook/${id}`, { method: 'DELETE', token })
}

// ---------- 情侣空间：读公开，写需双人口令（作者身份由后端按口令解析） ----------

export type CoupleAuthor = 'tangwz' | 'lixq'

/** 无效口令返回 null；网络故障抛错，避免把暂时断网误判成凭据失效。 */
export async function coupleCheckAuth(token: string): Promise<CoupleAuthor | null> {
  try {
    const data = await requestJson<{ author: CoupleAuthor }>('/api/couple/check', { token })
    if (data.author !== 'tangwz' && data.author !== 'lixq') throw new Error('身份响应无效')
    return data.author
  } catch (error) {
    if (error instanceof HttpError && error.status === 401) return null
    throw error
  }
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
  expected: Partial<CoupleProfile>,
): Promise<void> {
  await requestJson('/api/couple/profile', { method: 'PUT', token, body: { ...profile, expected } })
}

export interface CoupleMoment {
  id: number
  author: string
  content: string
  images: string[]
  created_at: number
}

/** 分页拉动态（/love 用）：首页 limit 条，向后翻用 before_id = 上一页最小 id */
export async function coupleListMomentsPaged(
  limit = 20,
  beforeId?: number,
  signal?: AbortSignal,
): Promise<CoupleMoment[]> {
  const params = new URLSearchParams({ limit: String(limit) })
  if (beforeId) params.set('before_id', String(beforeId))
  const data = await fetchJson<{ moments: CoupleMoment[] }>(
    `${API_BASE}/api/couple/moments?${params}`,
    8000,
    { signal },
  )
  return data.moments
}

/**
 * 后台管理用：按 20 条/页翻完全量动态。images 列存的是 data URL/图床 URL，
 * 单条最坏 1.6MB，页大了会撞 D1 单查询 50MB / isolate 128MB 的上限。
 */
export async function coupleListAllMoments(): Promise<CoupleMoment[]> {
  const all: CoupleMoment[] = []
  let beforeId: number | undefined
  for (;;) {
    const page = await coupleListMomentsPaged(20, beforeId)
    all.push(...page)
    if (page.length < 20) return all
    beforeId = page[page.length - 1]?.id
    if (!beforeId) return all
  }
}

/** images：0~4 张 data URL（前端已压缩），内容和图片至少一样；返回新动态 id 供本地插入列表 */
export async function coupleCreateMoment(
  token: string,
  content: string,
  images: string[] = [],
): Promise<{ id: number }> {
  return requestJson<{ id: number }>('/api/couple/moments', { method: 'POST', token, body: { content, images } })
}

export async function coupleDeleteMoment(token: string, id: number): Promise<void> {
  await requestJson(`/api/couple/moments/${id}`, { method: 'DELETE', token })
}

// ---------- 图床上传（R2）：返回公开 URL；503 = 未启用，调用方降级 data URL ----------

export async function uploadImage(token: string, blob: Blob): Promise<string> {
  const data = await requestJson<{ url: string }>('/api/upload', {
    method: 'POST',
    token,
    body: blob,
    contentType: 'image/jpeg',
    timeoutMs: 30000,
  })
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
  await requestJson('/api/couple/dates', { method: 'POST', token, body: { title, date, repeat } })
}

export async function coupleDeleteDate(token: string, id: number): Promise<void> {
  await requestJson(`/api/couple/dates/${id}`, { method: 'DELETE', token })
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
  await requestJson('/api/couple/wishes', { method: 'POST', token, body: { content } })
}

export async function coupleToggleWish(token: string, id: number, expectedDone: boolean): Promise<void> {
  await requestJson(`/api/couple/wishes/${id}`, {
    method: 'PUT', token,
    body: { expected_done: expectedDone },
  })
}

export async function coupleDeleteWish(token: string, id: number): Promise<void> {
  await requestJson(`/api/couple/wishes/${id}`, { method: 'DELETE', token })
}

export interface CoupleTodo {
  id: number
  content: string
  done: boolean
  author: string
  created_at: number
}

export async function fetchCoupleTodos(token: string): Promise<CoupleTodo[]> {
  const data = await requestJson<{ todos: CoupleTodo[] }>('/api/couple/todos', { token })
  return data.todos
}

export async function coupleCreateTodo(token: string, content: string): Promise<number | undefined> {
  const result = await requestJson<{ id?: unknown }>('/api/couple/todos', { method: 'POST', token, body: { content } })
  return typeof result.id === 'number' && Number.isInteger(result.id) ? result.id : undefined
}

export async function coupleToggleTodo(token: string, id: number, expectedDone: boolean): Promise<void> {
  await requestJson(`/api/couple/todos/${id}`, {
    method: 'PUT', token,
    body: { expected_done: expectedDone },
  })
}

export async function coupleDeleteTodo(token: string, id: number, expectedDone?: boolean): Promise<void> {
  await requestJson(`/api/couple/todos/${id}`, {
    method: 'DELETE', token,
    body: expectedDone === undefined ? undefined : { expected_done: expectedDone },
  })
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
export async function fetchSiteSettings(signal?: AbortSignal): Promise<SiteSettings | null> {
  const data = await fetchJson<{ settings: SiteSettings | null }>(
    `${API_BASE}/api/site/settings`,
    8000,
    { signal },
  )
  return data.settings
}

/** 只提交允许管理的字段：服务端按口令身份过滤，未提交的字段保留原值 */
export async function saveSiteSettings(
  token: string,
  settings: Partial<SiteSettings>,
  expected: Partial<SiteSettings>,
): Promise<void> {
  await requestJson('/api/site/settings', { method: 'PUT', token, body: { ...settings, expected } })
}
