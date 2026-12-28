/**
 * Tangwz API Worker
 * 设备状态心跳 + 博客文章 API + 情侣空间（动态/纪念日/心愿/清单/记账已移除）。
 * D1 存储，零运行时依赖，全部跑在 Cloudflare 免费额度内。
 *
 * 鉴权模型：
 *   - 管理令牌（ADMIN_TOKEN）：站长超级令牌，映射为 tangwz 身份——博客文章
 *     管理（可读写删两人全部）、留言板清理、系统设置、图床上传，以及与
 *     TANGWZ_TOKEN 相同的小窝手账/行程权限
 *   - 情侣双人令牌：TANGWZ_TOKEN（Tangwz）/ LIXQ_TOKEN（Lixq），
 *     登录后解析出作者身份，只能管理自己发布的内容；空间设置两人都可改
 *
 * 路由：
 *   POST /api/heartbeat            设备心跳（Bearer 设备令牌）
 *   GET  /api/status               设备在线状态（边缘缓存 30s）
 *   GET  /api/geo                  访客 IP 地理（Cloudflare 边缘数据，天气自动定位用）
 *   GET  /api/posts                已发布文章列表（分页）
 *   GET  /api/posts/:slug          单篇文章
 *   GET  /api/admin/posts          自己的文章（含草稿；管理令牌可读全部）
 *   POST /api/admin/posts          新建/更新文章（旧客户端按 slug 判定，更新仍需版本）
 *   DELETE /api/admin/posts/:slug  按文章版本删除
 *   GET  /api/couple/check         情侣口令校验（返回登录身份）
 *   GET  /api/couple/profile       空间设置（公开读）
 *   PUT  /api/couple/profile       空间设置（双人令牌均可写）
 *   GET  /api/couple/moments       动态（公开读）
 *   POST /api/couple/moments       发动态（作者=令牌身份，可带≤4张图）
 *   DELETE /api/couple/moments/:id 删动态（仅作者本人）
 *   GET  /api/couple/dates         纪念日（公开读）
 *   POST /api/couple/dates         添加纪念日
 *   DELETE /api/couple/dates/:id   仅作者本人
 *   GET  /api/couple/wishes        心愿（公开读）
 *   POST /api/couple/wishes        添加心愿
 *   PUT  /api/couple/wishes/:id    翻转完成状态（仅作者本人）
 *   DELETE /api/couple/wishes/:id  仅作者本人
 *   GET  /api/couple/todos         想做的事（口令门内）
 *   POST /api/couple/todos         添加（作者=令牌身份）
 *   PUT  /api/couple/todos/:id     翻转完成状态（仅作者本人）
 *   DELETE /api/couple/todos/:id   仅作者本人
 *   GET/POST /api/couple/trips     私密共享行程（最多一个计划中）
 *   GET/PUT/DELETE /api/couple/trips/:id  共读共改、创建者可删，版本检查
 *   POST /api/couple/trips/:id/todos    幂等导入准备事项到当前作者的待办
 *   POST /api/couple/trips/:id/journal  幂等归档已完成行程到书架
 *   GET/POST /api/couple/places    私密旅行足迹
 *   GET/PUT/DELETE /api/couple/places/:id  共读、创建者可改删，版本检查
 *   GET/HEAD /feed.xml /atom.xml  最近 40 篇公开文章摘要（RSS/Atom）
 *   GET  /api/guestbook            留言板（公开读）
 *   POST /api/guestbook            留言（60s/IP 频控）
 *   DELETE /api/guestbook/:id      管理令牌清理
 *   GET  /api/site/settings        全站设置（公开读）
 *   PUT  /api/site/settings        全站设置（管理身份，头像/城市字段级归属）
 *   POST /api/upload               图床上传（管理身份；未配 R2 时 503）
 *   POST /api/telemetry            前端错误遥测（限频，无业务数据）
 *   GET/HEAD /sitemap.xml          已发布文章 + 静态页站点地图
 *   /api/nest/journal*             小窝手账（口令门内，见 nest-journal.ts）
 */

import { receiveTelemetry } from './telemetry.ts'
import { receiveNestJournal } from './nest-journal.ts'
import { receiveCoupleTravel } from './couple-travel.ts'
import { receiveBlogFeed } from './feed.ts'
import { parseJson } from './json.ts'

export /** R2 图床桶的最小接口（零依赖，避免引 workers-types） */
interface R2Like {
  put(
    key: string,
    value: ArrayBuffer,
    options?: { httpMetadata?: { contentType: string; cacheControl: string } },
  ): Promise<unknown>
  head(key: string): Promise<unknown | null>
}

interface Env {
  DB: D1Database
  /** 逗号分隔的允许跨域来源 */
  ALLOWED_ORIGINS: string
  /** 后台管理令牌 */
  ADMIN_TOKEN: string
  /** Tangwz 的情侣空间口令 */
  TANGWZ_TOKEN: string
  /** Lixq 的情侣空间口令 */
  LIXQ_TOKEN: string
  /** 设备心跳令牌，格式 "pc:令牌1,phone:令牌2" */
  DEVICE_TOKENS: string
  /** R2 图床绑定（桶未创建/未绑定时为 undefined，上传接口自动 503，前端降级 data URL） */
  IMAGES?: R2Like
  /** 图床公开访问域名，如 https://img.tangwz.cn */
  PUBLIC_IMG_BASE?: string
  TELEMETRY_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> }
}

type CoupleAuthor = 'tangwz' | 'lixq'

interface DeviceRow {
  device_id: string
  name: string
  device_type: string
  author: string
  last_seen: number
  battery: number | null
  charging: number | null
}

interface PostRow {
  id: number
  slug: string
  title: string
  summary: string
  content_md: string
  tags: string
  status: string
  author: string
  created_at: number
  updated_at: number
}

type PostSummaryRow = Pick<
  PostRow,
  'slug' | 'title' | 'summary' | 'tags' | 'author' | 'created_at' | 'updated_at'
>

interface CoupleProfileRow {
  name1: string
  name2: string
  avatar1: string
  avatar2: string
  anniversary: string
  quotes: string
}

interface CoupleMomentRow {
  id: number
  author: string
  content: string
  images: string
  created_at: number
}

interface CoupleDateRow {
  id: number
  title: string
  date: string
  repeat: number
  author: string
  created_at: number
}

interface CoupleWishRow {
  id: number
  content: string
  done: number
  author: string
  created_at: number
}

interface CoupleTodoRow {
  id: number
  content: string
  done: number
  author: string
  created_at: number
}

interface GuestbookRow {
  id: number
  parent_id: number | null
  nickname: string
  content: string
  created_at: number
}

interface SiteSettingsRow {
  tangwz_avatar: string
  lixq_avatar: string
  tangwz_city: string
  lixq_city: string
  notice: string
  now_text: string
}

/** 在线判定阈值：PC 3 分钟、手机 10 分钟内有心跳即算在线 */
const ONLINE_THRESHOLD: Record<string, number> = { pc: 3 * 60_000, phone: 10 * 60_000 }
const DEFAULT_THRESHOLD = 10 * 60_000

const encoder = new TextEncoder()

class RequestError extends Error {
  status: number

  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

async function readBodyBytes(
  request: Request,
  maxBytes: number,
  tooLargeMessage: string,
  unreadableMessage = '请求内容读取失败',
): Promise<ArrayBuffer> {
  // 保留旧客户端合同：显式 chunked 传输仍拒绝，普通 Fetch 请求可以不声明长度。
  if ((request.headers.get('transfer-encoding') ?? '').toLowerCase().includes('chunked')) {
    throw new RequestError('不支持分块传输', 411)
  }
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new RequestError(tooLargeMessage, 413)
  }
  const reader = request.body?.getReader()
  if (!reader) return new ArrayBuffer(0)
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBytes) {
        await reader.cancel().catch(() => {})
        throw new RequestError(tooLargeMessage, 413)
      }
      chunks.push(value)
    }
  } catch (error) {
    if (error instanceof RequestError) throw error
    throw new RequestError(unreadableMessage)
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes.buffer
}

async function readJsonBody<T extends string>(
  request: Request,
  stringFields: readonly T[],
  maxBytes = 4_500_000,
): Promise<Partial<Record<T, string>> & Record<string, unknown>> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') ?? '')) {
    throw new RequestError('请求内容必须使用 application/json', 415)
  }
  const bytes = await readBodyBytes(request, maxBytes, '请求体过大', '请求内容必须是 JSON 对象')
  let body: unknown
  try { body = parseJson(new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes)) } catch { throw new RequestError('请求内容必须是 JSON 对象') }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new RequestError('请求内容必须是 JSON 对象')
  }
  const fields = body as Record<string, unknown>
  for (const key of stringFields) {
    if (fields[key] !== undefined && typeof fields[key] !== 'string') {
      throw new RequestError(`${key} 必须是字符串`)
    }
  }
  return fields as Partial<Record<T, string>> & Record<string, unknown>
}

function pageInteger(value: string | null, fallback: number, min: number, max: number): number {
  if (value === null || value.trim() === '') return fallback
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.floor(parsed))) : fallback
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function imageBase(env: Env): URL | null {
  try {
    const base = new URL(env.PUBLIC_IMG_BASE ?? '')
    return base.protocol === 'https:' && !base.username && !base.password && !base.search && !base.hash
      ? base
      : null
  } catch {
    return null
  }
}

function momentImages(value: unknown, env: Env): string[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > 4) {
    throw new RequestError('图片必须是数组，最多 4 张')
  }
  return value.map((image: unknown) => {
    if (typeof image !== 'string') throw new RequestError('图片地址无效')
    if (image.startsWith('data:')) {
      if (image.length > 400_000) throw new RequestError('图片过大，请换小一点的')
      if (!/^data:image\/(?:jpeg|png|gif|webp|avif);base64,[a-z0-9+/=\r\n]+$/i.test(image)) {
        throw new RequestError('图片格式无效')
      }
    } else {
      let url: URL
      try {
        url = new URL(image)
      } catch {
        throw new RequestError('图片地址无效')
      }
      const base = imageBase(env)
      if (
        !base || url.origin !== base.origin || url.username || url.password ||
        !url.pathname.startsWith(`${base.pathname.replace(/\/+$/, '')}/img/`) || image.length > 2048
      ) {
        throw new RequestError('图片地址必须来自本站图床')
      }
    }
    return image
  })
}

/** 头像字段校验：空串=显式清空；非空必须是受限位图 data URL、本站图床 URL 或站内相对路径（与动态图片同一白名单，体积一并把关）。 */
function avatarImage(value: unknown, env: Env): string | null {
  if (value === undefined) return null
  if (typeof value !== 'string') throw new RequestError('头像地址无效')
  const text = value.trim()
  if (text === '') return ''
  // 站内相对路径（config 兜底头像走 /avatar-240.webp 这类静态资源）：限无查询无攀升的同源图片扩展名
  if (
    /^\/(?!\/)[A-Za-z0-9._\-/]+\.(?:png|jpe?g|webp|gif|avif)$/i.test(text) &&
    !text.split('/').some(segment => segment === '.' || segment === '..')
  ) return text
  return momentImages([text], env)[0]!
}

function isAllowedOrigin(origin: string, env: Env): boolean {
  if (!origin) return false
  // secret 未配置时回退空串，空列表本就安全（全部拒绝），别让 TypeError 变 500
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  if (allowed.includes(origin)) return true
  try {
    const parsed = new URL(origin)
    return parsed.protocol === 'https:' && parsed.hostname.endsWith('.tangwz.pages.dev')
  } catch {
    return false
  }
}

function corsHeaders(env: Env, request: Request): Record<string, string> {
  const origin = request.headers.get('Origin') ?? ''
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
  if (origin && isAllowedOrigin(origin, env)) {
    headers['Access-Control-Allow-Origin'] = origin
  }
  return headers
}

function json(data: unknown, env: Env, request: Request, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': status >= 400 || bearer(request) ? 'no-store' : 'no-cache',
      ...corsHeaders(env, request),
    },
  })
}

function bearer(request: Request): string {
  const header = request.headers.get('Authorization') ?? ''
  // scheme 按 RFC 7235 不区分大小写
  return /^bearer /i.test(header) ? header.slice(7) : ''
}

const MAX_BLOCKED_RATE_KEYS = 2048
const blockedRateLimits = new WeakMap<D1Database, { bucket: number; keys: Map<string, true> }>()

/** D1 enforces the atomic cap; the bounded local cache only short-circuits known rejections. */
async function rateLimited(env: Env, key: string, cap: number): Promise<boolean> {
  const bucket = Math.floor(Date.now() / 60_000)
  let blocked = blockedRateLimits.get(env.DB)
  let rolled = false
  if (!blocked || blocked.bucket !== bucket) {
    blocked = { bucket, keys: new Map() }
    blockedRateLimits.set(env.DB, blocked)
    rolled = true
  }
  if (blocked.keys.has(key)) return false
  if (rolled) {
    // key 含原始 IP：每 isolate 每分钟至多清理一次，只保留当前/上一分钟桶，
    // 避免按 IP 无界积累行与长期留存。清理失败不影响本次限频判定。
    try {
      await env.DB.prepare('DELETE FROM rate_limit WHERE bucket < ?1').bind(bucket - 1).run()
    } catch { /* best-effort retention cleanup */ }
  }
  const counted = await env.DB.prepare(
    `INSERT INTO rate_limit (key, bucket, count) VALUES (?1, ?2, 1)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN bucket = ?2 THEN count + 1 ELSE 1 END,
       bucket = ?2
     WHERE bucket < ?2 OR (bucket = ?2 AND count < ?3)
     RETURNING count`,
  )
    .bind(key, bucket, cap)
    .first<{ count: number }>()
  const allowed = Boolean(counted && Number.isSafeInteger(counted.count) && counted.count > 0 && counted.count <= cap)
  // A saturated UPSERT returns no row. Fail closed and avoid repeated D1 queries for this bucket.
  if (!allowed) {
    if (blocked.keys.size >= MAX_BLOCKED_RATE_KEYS) {
      const oldest = blocked.keys.keys().next().value
      if (oldest !== undefined) blocked.keys.delete(oldest)
    }
    blocked.keys.set(key, true)
  }
  return allowed
}

function decodePathSegment(value: string): string | null {
  try {
    return decodeURIComponent(value)
  } catch {
    return null
  }
}

function invalidateSitemap(request: Request, ctx: ExecutionContext): void {
  const cacheKey = new Request(new URL('/sitemap.xml', request.url).toString(), { method: 'GET' })
  ctx.waitUntil(caches.default.delete(cacheKey))
}

/** 常量时间令牌比较：先哈希再比，避免时序侧信道 */
async function tokenEquals(actual: string, expected: string): Promise<boolean> {
  if (!actual || !expected) return false
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(actual)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ])
  return crypto.subtle.timingSafeEqual(a, b)
}

/** 后台管理权限：管理令牌或任一情侣口令（两个人都有后台权限，内容归属各自独立） */
async function hasManageAccess(request: Request, env: Env): Promise<boolean> {
  return (await manageAuthor(request, env)) !== null
}

/** 管理者身份：管理令牌视作站长 tangwz，情侣口令解析出各自身份 */
async function manageAuthor(request: Request, env: Env): Promise<CoupleAuthor | null> {
  const token = bearer(request)
  if (await tokenEquals(token, env.ADMIN_TOKEN)) return 'tangwz'
  if (await tokenEquals(token, env.TANGWZ_TOKEN)) return 'tangwz'
  if (await tokenEquals(token, env.LIXQ_TOKEN)) return 'lixq'
  return null
}

function isPostRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function isPostId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

async function hasManageablePost(env: Env, slug: string, author: CoupleAuthor | null): Promise<boolean> {
  const post = await env.DB.prepare('SELECT 1 FROM posts WHERE slug = ?1 AND (?2 IS NULL OR author = ?2)')
    .bind(slug, author)
    .first()
  return post !== null
}

/** 情侣双人令牌 → 作者身份；无效返回 null */
async function resolveCoupleAuthor(request: Request, env: Env): Promise<CoupleAuthor | null> {
  const token = bearer(request)
  if (token && (await tokenEquals(token, env.TANGWZ_TOKEN))) return 'tangwz'
  if (token && (await tokenEquals(token, env.LIXQ_TOKEN))) return 'lixq'
  return null
}

/** 解析 DEVICE_TOKENS，返回 token -> deviceId 的映射 */
function parseDeviceTokens(raw: string): Map<string, string> {
  const map = new Map<string, string>()
  for (const entry of raw.split(',')) {
    const trimmed = entry.trim()
    if (!trimmed) continue
    const sep = trimmed.lastIndexOf(':')
    if (sep <= 0) continue
    map.set(trimmed.slice(sep + 1), trimmed.slice(0, sep))
  }
  return map
}

/** 动态图片列是 data URL 的 JSON 数组，容错解析（坏数据当空数组） */
function safeParseImages(raw: string | null | undefined): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

function slugify(title: string): string {
  // 只保留 ASCII 字母数字（中文标题生成不出合法 slug，剥掉后用时间戳兜底），
  // 汉字不转写：URL 百分号编码太丑，不如短随机串
  const base = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return base || `post-${Date.now().toString(36)}`
}

async function handleRequest(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)
    const path = url.pathname
    if (request.method === 'HEAD' && (path === '/api/posts' || /^\/api\/posts\/[^/]+$/.test(path))) {
      const getRequest = new Request(request, { method: 'GET' })
      const getResponse = await handleRequest(getRequest, env, ctx)
      return new Response(null, getResponse)
    }

    try {
    // 认证限频：带 Authorization 的 /api 请求按 IP 按分钟计数（上限 30）。情侣口令是
    // 用户自选的短数值口令（好记优先），硬限频压缩暴力枚举空间。ratelimits 绑定在本
    // 环境实测不计数（telemetry 绑定同样），故走 D1 原子计数——与留言板频控同款可靠
    // 模式：检查与写入同一条 UPSERT，并发请求不会同时通过。旧桶计数自然被新桶覆盖。
    const clientIp = request.headers.get('CF-Connecting-IP') ?? 'local'
    if (url.pathname.startsWith('/api/') && request.headers.has('Authorization')) {
      if (!(await rateLimited(env, `auth:${clientIp}`, 30))) {
        const limited = json({ error: '请求太频繁了，稍后再试' }, env, request, 429)
        limited.headers.set('Retry-After', '60')
        if (/^\/api\/(?:nest\/journal|couple\/(?:trips|places))(?:\/|$)/.test(path)) {
          limited.headers.set('X-Robots-Tag', 'noindex, nofollow')
          limited.headers.set('Vary', 'Origin, Authorization')
        }
        return limited
      }
    }
    if (path === '/api/telemetry' && request.method === 'POST') {
      if (!(await rateLimited(env, `tel:${clientIp}`, 10))) {
        const limited = json({ error: '上报太频繁了' }, env, request, 429)
        limited.headers.set('Retry-After', '60')
        return limited
      }
      return await receiveTelemetry(request, env.ALLOWED_ORIGINS ?? '', env.TELEMETRY_LIMITER)
    }
    // ---------- sitemap.xml：静态路由 + 已发布文章（SEO，边缘缓存 5 分钟） ----------
    if (path === '/sitemap.xml' && (request.method === 'GET' || request.method === 'HEAD')) {
      const cacheKey = new Request(`${url.origin}/sitemap.xml`, { method: 'GET' })
      const cached = await caches.default.match(cacheKey)
      if (cached) return request.method === 'HEAD' ? new Response(null, cached) : cached

      const { results } = await env.DB.prepare(
        `SELECT slug, updated_at FROM posts WHERE status = 'published' ORDER BY updated_at DESC LIMIT 500`,
      ).all<{ slug: string; updated_at: number }>()

      const base = 'https://www.tangwz.cn'
      const today = new Date().toISOString().slice(0, 10)
      const staticPaths = ['', '/tangwz', '/lixq', '/love', '/nest', '/blog', '/guestbook', '/about']
      const items = [
        ...staticPaths.map((p) =>
          `  <url><loc>${base}${p || '/'}</loc><lastmod>${today}</lastmod><priority>${p === '' ? '1.0' : '0.8'}</priority></url>`,
        ),
        ...(results ?? []).map(
          (r) =>
            `  <url><loc>${base}/blog/${encodeURIComponent(r.slug)}</loc><lastmod>${new Date(r.updated_at).toISOString().slice(0, 10)}</lastmod><priority>0.6</priority></url>`,
        ),
      ]
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items.join('\n')}\n</urlset>`
      const response = new Response(xml, {
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
          'X-Content-Type-Options': 'nosniff',
        },
      })
      ctx?.waitUntil(caches.default.put(cacheKey, response.clone()))
      return request.method === 'HEAD' ? new Response(null, response) : response
    }

      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: corsHeaders(env, request) })
      }

    if (path === '/api/nest/journal' || path.startsWith('/api/nest/journal/')) {
      return await receiveNestJournal(request, env.DB, await manageAuthor(request, env),
        (data, status = 200) => json(data, env, request, status))
    }

    if (/^\/api\/couple\/(trips|places)(\/|$)/.test(path)) {
      return await receiveCoupleTravel(request, env.DB, await manageAuthor(request, env),
        (data, status = 200) => json(data, env, request, status))
    }

    if (path === '/feed.xml' || path === '/atom.xml') {
      return await receiveBlogFeed(request, env.DB, path === '/feed.xml' ? 'rss' : 'atom', corsHeaders(env, request))
    }

    // ---------- 设备心跳 ----------
    if (path === '/api/heartbeat' && request.method === 'POST') {
      const token = bearer(request)
      // 与情侣令牌同级的常量时间比较：逐一遍历且不提前退出，避免匹配位置泄露时序
      let deviceId: string | null = null
      // secret 未配置时回退空串：解析出空 map → 统一走 401，而不是 TypeError 变 500
      for (const [candidate, id] of parseDeviceTokens(env.DEVICE_TOKENS ?? '')) {
        if (await tokenEquals(token, candidate)) deviceId = id
      }
      if (!deviceId) return json({ error: 'unauthorized' }, env, request, 401)

      // 设备标识格式 "{author}-{type}"，如 tangwz-pc / lixq-phone：两人各有电脑+手机
      const idMatch = deviceId.match(/^(tangwz|lixq)-(pc|phone)$/)
      if (!idMatch) return json({ error: 'unknown device' }, env, request, 400)
      const deviceAuthor = idMatch[1] ?? 'tangwz'
      const deviceType = idMatch[2] ?? 'pc'
      const deviceName = `${deviceAuthor === 'tangwz' ? 'Tangwz' : 'Lixq'} - ${deviceType === 'pc' ? 'PC' : 'Phone'}`

      // 心跳载荷只有电量/充电两个字段，给小上限避免无谓的大 body 解析
      const body: Record<string, unknown> = request.body ? await readJsonBody(request, [], 4096) : {}
      if (
        (body.battery != null && (typeof body.battery !== 'number' || !Number.isFinite(body.battery))) ||
        (body.charging != null && typeof body.charging !== 'boolean')
      ) {
        return json({ error: '电量必须是数字，充电状态必须是布尔值' }, env, request, 400)
      }
      const battery =
        typeof body.battery === 'number' ? Math.max(0, Math.min(100, Math.round(body.battery))) : null
      const charging = typeof body.charging === 'boolean' ? (body.charging ? 1 : 0) : null

      await env.DB.prepare(
        `INSERT INTO devices (device_id, name, device_type, author, last_seen, battery, charging)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(device_id) DO UPDATE SET last_seen = ?5, battery = ?6, charging = ?7`,
      )
        .bind(deviceId, deviceName, deviceType, deviceAuthor, Date.now(), battery, charging)
        .run()

      return json({ ok: true }, env, request)
    }

    // ---------- 设备状态（边缘缓存 30s） ----------
    if (path === '/api/status' && request.method === 'GET') {
      // Cache only public data: neither arbitrary query strings nor forged preview origins create entries.
      const cacheKey = new Request(new URL(path, url.origin).toString(), { method: 'GET' })
      let cached = await caches.default.match(cacheKey)
      if (!cached) {
        const { results } = await env.DB.prepare(
          'SELECT device_id, name, device_type, author, last_seen, battery, charging FROM devices ORDER BY device_id',
        ).all<DeviceRow>()
        const now = Date.now()
        const devices = (results ?? []).map((row) => {
          const threshold = ONLINE_THRESHOLD[row.device_type] ?? DEFAULT_THRESHOLD
          return {
            id: row.device_id,
            name: row.name,
            type: row.device_type,
            author: row.author,
            online: now - row.last_seen < threshold,
            battery: row.battery,
            charging: row.charging === 1,
            lastSeen: row.last_seen,
          }
        })
        cached = new Response(JSON.stringify({ devices }), { headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=30',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
        } })
        ctx.waitUntil(caches.default.put(cacheKey, cached.clone()))
      }
      // Matched responses may be immutable; attach only the current request's CORS headers to a copy.
      const response = new Response(cached.body, cached)
      for (const [name, value] of Object.entries(corsHeaders(env, request))) response.headers.set(name, value)
      return response
    }

    // ---------- 访客 IP 地理（Cloudflare 边缘自带数据，免 key，天气自动定位用） ----------
    if (path === '/api/geo' && request.method === 'GET') {
      const cf = request.cf
      const latitude = Number(cf?.latitude)
      const longitude = Number(cf?.longitude)
      const response = json(
        {
          city: typeof cf?.city === 'string' ? cf.city : '',
          latitude: Number.isFinite(latitude) ? latitude : null,
          longitude: Number.isFinite(longitude) ? longitude : null,
        },
        env,
        request,
      )
      // 按访客 IP 动态生成，任何缓存层都不要存储
      response.headers.set('Cache-Control', 'no-store')
      return response
    }

    // ---------- 文章列表（仅已发布） ----------
    if (path === '/api/posts' && request.method === 'GET') {
      const repeated = ['limit', 'offset'].find(key => url.searchParams.getAll(key).length > 1)
      if (repeated) return json({ error: `文章目录分页参数 ${repeated} 重复` }, env, request, 400)
      const limit = pageInteger(url.searchParams.get('limit'), 20, 1, 50)
      // OFFSET 是逐行扫描丢弃，不封顶的深分页一次查询就能空转拖垮 D1；公开接口按当前量级 1 万行封顶足够
      const offset = pageInteger(url.searchParams.get('offset'), 0, 0, Number.MAX_SAFE_INTEGER)
      if (offset > 10_000) return json({ error: '文章目录翻页已超出范围' }, env, request, 400)
      const { results } = await env.DB.prepare(
        `SELECT slug, title, summary, tags, author, created_at, updated_at FROM posts
         WHERE status = 'published' ORDER BY created_at DESC, id DESC LIMIT ?1 OFFSET ?2`,
      )
        .bind(limit + 1, offset)
        .all<PostRow>()
      const rows = results ?? []
      const response = json(
        { posts: rows.slice(0, limit), hasMore: rows.length > limit },
        env,
        request,
      )
      response.headers.set('Cache-Control', 'public, max-age=60')
      return response
    }

    // ---------- 单篇文章 ----------
    const slugMatch = path.match(/^\/api\/posts\/([^/]+)$/)
    if (slugMatch && request.method === 'GET') {
      const slug = decodePathSegment(slugMatch[1])
      if (slug === null) return json({ error: 'not found' }, env, request, 404)
      const post = await env.DB.prepare(
        'SELECT id, slug, title, summary, content_md, tags, status, author, created_at, updated_at FROM posts WHERE slug = ?1',
      )
        .bind(slug)
        .first<PostRow>()
      if (!post) {
        return json({ error: 'not found' }, env, request, 404)
      }
      if (post.status !== 'published') {
        const isAdmin = await tokenEquals(bearer(request), env.ADMIN_TOKEN)
        const author = await manageAuthor(request, env)
        if (!isAdmin && (!author || post.author !== author)) {
          return json({ error: 'not found' }, env, request, 404)
        }
      }
      const [previous, next] = post.status === 'published'
        ? await Promise.all([
            env.DB.prepare(
              `SELECT slug, title, summary, tags, author, created_at, updated_at FROM posts
               WHERE status = 'published' AND (created_at > ?1 OR (created_at = ?1 AND id > ?2))
               ORDER BY created_at ASC, id ASC LIMIT 1`,
            ).bind(post.created_at, post.id).first<PostSummaryRow>(),
            env.DB.prepare(
              `SELECT slug, title, summary, tags, author, created_at, updated_at FROM posts
               WHERE status = 'published' AND (created_at < ?1 OR (created_at = ?1 AND id < ?2))
               ORDER BY created_at DESC, id DESC LIMIT 1`,
            ).bind(post.created_at, post.id).first<PostSummaryRow>(),
          ])
        : [null, null]
      return json({ post, previous: previous ?? null, next: next ?? null }, env, request)
    }

    // ---------- 后台：文章管理 ----------
    if (path === '/api/admin/posts' && request.method === 'GET') {
      const author = await manageAuthor(request, env)
      if (!author) return json({ error: 'unauthorized' }, env, request, 401)
      const isAdmin = await tokenEquals(bearer(request), env.ADMIN_TOKEN)
      const statement = env.DB.prepare(
        `SELECT id, slug, title, summary, tags, author, status, created_at, updated_at FROM posts
         ${isAdmin ? '' : 'WHERE author = ?1'}
         ORDER BY updated_at DESC, id DESC
         LIMIT 500`,
      )
      const { results } = await (isAdmin ? statement : statement.bind(author)).all<PostRow>()
      return json({ posts: results ?? [] }, env, request)
    }

    if (path === '/api/admin/posts' && request.method === 'POST') {
      if (!(await hasManageAccess(request, env))) return json({ error: 'unauthorized' }, env, request, 401)
      const body = await readJsonBody(request, ['slug', 'title', 'summary', 'content_md', 'tags', 'status', 'intent'])
      if (!body.title?.trim() || !body.content_md?.trim()) {
        return json({ error: 'title 和 content_md 必填' }, env, request, 400)
      }
      // 正文内嵌图片 data URL 时会变大，D1 单行上限 2MB，留余量
      if (encoder.encode(body.content_md).byteLength > 1_500_000) {
        return json({ error: '正文过大，请减少或压缩图片' }, env, request, 400)
      }
      if (body.title.length > 200 || (body.summary?.length ?? 0) > 2000 || (body.tags?.length ?? 0) > 1000) {
        return json({ error: '标题、摘要或标签过长' }, env, request, 400)
      }
      if (body.status !== undefined && body.status !== 'draft' && body.status !== 'published') {
        return json({ error: '文章状态无效' }, env, request, 400)
      }
      const author = await manageAuthor(request, env)
      if (!author) return json({ error: 'unauthorized' }, env, request, 401)
      const wantedSlug = body.slug?.trim() ?? ''
      if (body.intent !== undefined && body.intent !== 'create' && body.intent !== 'update') {
        return json({ error: '文章保存方式无效' }, env, request, 400)
      }
      const updating = body.intent === 'update' || (body.intent === undefined && (body.expected_post_id !== undefined || body.expected_updated_at !== undefined))
      if (updating && !wantedSlug) return json({ error: '更新文章需要 slug' }, env, request, 400)
      let slug = (wantedSlug || slugify(body.title)).toLowerCase()
      if (!/^[a-z0-9-]{1,200}$/.test(slug)) {
        return json({ error: 'slug 只能包含小写字母、数字和连字符' }, env, request, 400)
      }
      const summary = body.summary?.trim() ?? ''
      const tags = body.tags?.trim() ?? ''
      const now = Date.now()
      let saved: { id: number; updated_at: number } | null = null

      const existing = body.intent === undefined && wantedSlug
        ? await env.DB.prepare('SELECT author FROM posts WHERE slug = ?1').bind(slug).first<{ author: string }>()
        : null
      if (updating || existing) {
        const isAdmin = await tokenEquals(bearer(request), env.ADMIN_TOKEN)
        if (existing && !isAdmin && existing.author !== author) {
          return json({ error: '文章地址已被占用，请换一个 slug 后重试' }, env, request, 409)
        }
        const expectedUpdatedAt = body.expected_updated_at
        const expectedId = body.expected_post_id
        if (!isPostRevision(expectedUpdatedAt) || !isPostId(expectedId)) {
          return json({ error: '缺少有效的文章版本，请重新打开文章后再保存' }, env, request, 400)
        }
        saved = await env.DB.prepare(
          `UPDATE posts SET title = ?1, summary = ?2, content_md = ?3, tags = ?4, status = COALESCE(?5, status), updated_at = MAX(?6, updated_at + 1)
           WHERE slug = ?7 AND (?8 IS NULL OR author = ?8) AND updated_at = ?9 AND id = ?10 RETURNING id, updated_at`,
        )
          .bind(body.title.trim(), summary, body.content_md, tags, body.status ?? null, now, slug, isAdmin ? null : author, expectedUpdatedAt, expectedId)
          .first<{ id: number; updated_at: number }>()
        if (!saved) {
          return await hasManageablePost(env, slug, isAdmin ? null : author)
            ? json({ error: '文章已有新的修改，请保留当前内容并重新打开文章后再保存' }, env, request, 409)
            : json({ error: 'not found' }, env, request, 404)
        }
      } else {
        const baseSlug = slug.slice(0, 190)
        for (let attempt = 0; attempt < (wantedSlug ? 1 : 4); attempt++) {
          if (attempt > 0) slug = `${baseSlug}-${crypto.randomUUID().slice(0, 8)}`
          saved = await env.DB.prepare(
            `INSERT INTO posts (slug, title, summary, content_md, tags, status, author, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)
             ON CONFLICT(slug) DO NOTHING RETURNING id, updated_at`,
          )
            .bind(slug, body.title.trim(), summary, body.content_md, tags, body.status ?? 'draft', author, now)
            .first<{ id: number; updated_at: number }>()
          if (saved) break
        }
        if (!saved) return json({ error: '文章地址已被占用，请换一个 slug 后重试' }, env, request, 409)
      }
      invalidateSitemap(request, ctx)
      return json({ ok: true, slug, id: saved.id, updated_at: saved.updated_at }, env, request)
    }

    const adminSlugMatch = path.match(/^\/api\/admin\/posts\/([^/]+)$/)
    if (adminSlugMatch && request.method === 'GET') {
      const token = bearer(request)
      const isAdmin = token ? await tokenEquals(token, env.ADMIN_TOKEN) : false
      const author = await manageAuthor(request, env)
      if (!isAdmin && !author) return json({ error: 'unauthorized' }, env, request, 401)
      const slug = decodePathSegment(adminSlugMatch[1])
      if (slug === null) return json({ error: 'not found' }, env, request, 404)
      const post = await env.DB.prepare(
        'SELECT id, slug, title, summary, content_md, tags, status, author, created_at, updated_at FROM posts WHERE slug = ?1',
      )
        .bind(slug)
        .first<PostRow>()
      if (!post) return json({ error: 'not found' }, env, request, 404)
      // 草稿只有作者本人（或管理令牌）能读，已发布文章任何管理身份可读；
      // 对方草稿与不存在统一 404，不泄露草稿 slug 的存在性
      if (!isAdmin && post.status !== 'published' && post.author !== author) {
        return json({ error: 'not found' }, env, request, 404)
      }
      return json({ post }, env, request)
    }
    if (adminSlugMatch && request.method === 'DELETE') {
      const token = bearer(request)
      const isAdmin = token ? await tokenEquals(token, env.ADMIN_TOKEN) : false
      const author = await manageAuthor(request, env)
      if (!author) return json({ error: 'unauthorized' }, env, request, 401)
      const slug = decodePathSegment(adminSlugMatch[1])
      if (slug === null) return json({ error: 'not found' }, env, request, 404)

      const body = request.body ? await readJsonBody(request, [], 4096) : null
      const expectedUpdatedAt = body?.expected_updated_at
      const expectedId = body?.expected_post_id
      if (!isPostRevision(expectedUpdatedAt) || !isPostId(expectedId)) {
        return json({ error: '缺少有效的文章版本，请重新打开文章后再删除' }, env, request, 400)
      }
      const requiredAuthor = isAdmin ? null : author
      const deleted = await env.DB.prepare('DELETE FROM posts WHERE slug = ?1 AND (?2 IS NULL OR author = ?2) AND updated_at = ?3 AND id = ?4')
        .bind(slug, requiredAuthor, expectedUpdatedAt, expectedId)
        .run()
      if (deleted.meta.changes === 0) {
        return await hasManageablePost(env, slug, requiredAuthor)
          ? json({ error: '文章已有新的修改，请重新打开文章后再删除' }, env, request, 409)
          : json({ error: 'not found' }, env, request, 404)
      }
      invalidateSitemap(request, ctx)
      return json({ ok: true }, env, request)
    }

    // ---------- 情侣口令校验（返回登录身份） ----------
    if (path === '/api/couple/check' && request.method === 'GET') {
      const author = await resolveCoupleAuthor(request, env)
      if (!author) return json({ error: 'unauthorized' }, env, request, 401)
      return json({ ok: true, author }, env, request)
    }

    // ---------- 空间设置：读公开，双人令牌均可写（单行表） ----------
    if (path === '/api/couple/profile' && request.method === 'GET') {
      const profile = await env.DB.prepare(
        'SELECT name1, name2, avatar1, avatar2, anniversary, quotes FROM couple_profile WHERE id = 1',
      ).first<CoupleProfileRow>()
      return json({ profile: profile ?? null }, env, request)
    }

    if (path === '/api/couple/profile' && request.method === 'PUT') {
      const author = await resolveCoupleAuthor(request, env)
      if (!author) return json({ error: 'unauthorized' }, env, request, 401)
      const body = await readJsonBody(request, ['name1', 'name2', 'avatar1', 'avatar2', 'anniversary', 'quotes'])
      // 头像必须是受限位图 data URL 或本站图床 URL（空串=显式清空），体积由白名单一并把关。
      // 校验只作用于会真正写入的字段：越权字段本就被忽略，不该因格式问题把整个请求打回
      const avatar1 = author === 'tangwz' ? avatarImage(body.avatar1, env) : null
      const avatar2 = author === 'lixq' ? avatarImage(body.avatar2, env) : null
      if (body.anniversary?.trim() && !isCalendarDate(body.anniversary.trim())) {
        return json({ error: '纪念日格式应为 YYYY-MM-DD' }, env, request, 400)
      }
      if ((body.name1?.length ?? 0) > 50 || (body.name2?.length ?? 0) > 50 || (body.quotes?.length ?? 0) > 20_000) {
        return json({ error: '名字或情话过长' }, env, request, 400)
      }
      const expected = body.expected
      if (expected !== undefined && (!expected || typeof expected !== 'object' || Array.isArray(expected))) {
        return json({ error: 'expected 必须是对象' }, env, request, 400)
      }
      const expectedRecord = expected as Record<string, unknown> | undefined
      const ownedFields = [
        ...(author === 'tangwz' ? ['name1', 'avatar1'] : ['name2', 'avatar2']),
        'anniversary', 'quotes',
      ]
      if (ownedFields.some(field => body[field] !== undefined && typeof expectedRecord?.[field] !== 'string')) {
        return json({ error: '缺少字段版本，请刷新后重试' }, env, request, 400)
      }
      // 字段级归属：名字/头像各自只能写自己的（槽位 1=Tangwz，2=Lixq），纪念日/情话共同维护
      // null 表示不更新；SQL 直接保留当前值，避免两人同时保存互相覆盖。
      // 头像双写镜像：情侣空间槽位（槽1=Tangwz、槽2=Lixq）与系统设置头像互为同一真相，
      // 仅镜像本请求实际提交的字段；空串=显式清空，另一张表对应列同步清空。
      // 两表写入走 batch（隐式事务）：镜像失败不再留下半边不一致，还省一次往返
      const mirrorTangwz = author === 'tangwz' && body.avatar1 !== undefined
      const mirrorLixq = author === 'lixq' && body.avatar2 !== undefined
      const statements = [
        env.DB.prepare(
          `INSERT INTO couple_profile (id, name1, name2, avatar1, avatar2, anniversary, quotes)
           SELECT 1, COALESCE(?1, ''), COALESCE(?2, ''), COALESCE(?3, ''), COALESCE(?4, ''), COALESCE(?5, ''), COALESCE(?6, '')
           WHERE (?1 IS NULL OR COALESCE((SELECT name1 FROM couple_profile WHERE id = 1), '') = ?7)
             AND (?2 IS NULL OR COALESCE((SELECT name2 FROM couple_profile WHERE id = 1), '') = ?8)
             AND (?3 IS NULL OR COALESCE((SELECT avatar1 FROM couple_profile WHERE id = 1), '') = ?9)
             AND (?4 IS NULL OR COALESCE((SELECT avatar2 FROM couple_profile WHERE id = 1), '') = ?10)
             AND (?5 IS NULL OR COALESCE((SELECT anniversary FROM couple_profile WHERE id = 1), '') = ?11)
             AND (?6 IS NULL OR COALESCE((SELECT quotes FROM couple_profile WHERE id = 1), '') = ?12)
           ON CONFLICT(id) DO UPDATE SET
             name1 = COALESCE(?1, name1), name2 = COALESCE(?2, name2),
             avatar1 = COALESCE(?3, avatar1), avatar2 = COALESCE(?4, avatar2),
             anniversary = COALESCE(?5, anniversary), quotes = COALESCE(?6, quotes)`,
        )
          .bind(
            author === 'tangwz' ? body.name1?.trim() ?? null : null,
            author === 'lixq' ? body.name2?.trim() ?? null : null,
            author === 'tangwz' ? avatar1 : null,
            author === 'lixq' ? avatar2 : null,
            body.anniversary?.trim() ?? null,
            body.quotes?.trim() ?? null,
            expectedRecord?.name1 ?? null,
            expectedRecord?.name2 ?? null,
            expectedRecord?.avatar1 ?? null,
            expectedRecord?.avatar2 ?? null,
            expectedRecord?.anniversary ?? null,
            expectedRecord?.quotes ?? null,
          ),
      ]
      if (mirrorTangwz || mirrorLixq) {
        statements.push(
          env.DB.prepare(
            `INSERT INTO site_settings (id, tangwz_avatar, lixq_avatar)
             SELECT 1, COALESCE(?1, ''), COALESCE(?2, '') WHERE changes() > 0
             ON CONFLICT(id) DO UPDATE SET
               tangwz_avatar = COALESCE(?1, tangwz_avatar), lixq_avatar = COALESCE(?2, lixq_avatar)`,
          )
            .bind(
              mirrorTangwz ? avatar1 : null,
              mirrorLixq ? avatar2 : null,
            ),
        )
      }
      const results = await env.DB.batch(statements)
      if (!results[0]?.meta?.changes) {
        return json({ error: '内容已有新的修改，请刷新后重试' }, env, request, 409)
      }
      return json({ ok: true }, env, request)
    }

    // ---------- 情侣动态：读公开，写入作者 = 令牌身份 ----------
    if (path === '/api/couple/moments' && request.method === 'GET') {
      // 分页：?limit=20&before_id=<上一页最后一条id>；images 列存的是 data URL/图床 URL，
      // 单条最坏 ≈1.6MB：上限必须按"条数×字节"留出 D1 单查询 50MB / isolate 128MB 的余量
      const limit = pageInteger(url.searchParams.get('limit'), 20, 1, 20)
      const beforeId = pageInteger(url.searchParams.get('before_id'), 0, 0, Number.MAX_SAFE_INTEGER)
      const { results } = await env.DB.prepare(
        beforeId
          ? 'SELECT id, author, content, images, created_at FROM couple_moments WHERE id < ?1 ORDER BY id DESC LIMIT ?2'
          : 'SELECT id, author, content, images, created_at FROM couple_moments ORDER BY id DESC LIMIT ?1',
      )
        .bind(...(beforeId ? [beforeId, limit] : [limit]))
        .all<CoupleMomentRow>()
      return json(
        {
          moments: (results ?? []).map((r) => ({
            id: r.id,
            author: r.author,
            content: r.content,
            created_at: r.created_at,
            images: safeParseImages(r.images),
          })),
        },
        env,
        request,
      )
    }

    if (path === '/api/couple/moments' && request.method === 'POST') {
      const author = await resolveCoupleAuthor(request, env)
      if (!author) return json({ error: 'unauthorized' }, env, request, 401)
      const body = await readJsonBody(request, ['content'])
      const content = (body.content ?? '').trim()
      if (content.length > 500) return json({ error: '动态文字不能超过 500 字符' }, env, request, 400)
      const images = momentImages(body.images, env)
      if (!content && images.length === 0) {
        return json({ error: '内容和图片至少要有一样' }, env, request, 400)
      }
      const result = await env.DB.prepare(
        'INSERT INTO couple_moments (author, content, images, created_at) VALUES (?1, ?2, ?3, ?4)',
      )
        .bind(author, content, JSON.stringify(images), Date.now())
        .run()
      return json({ ok: true, id: result.meta.last_row_id }, env, request)
    }

    const momentIdMatch = path.match(/^\/api\/couple\/moments\/(\d+)$/)
    if (momentIdMatch && request.method === 'DELETE') {
      const author = await resolveCoupleAuthor(request, env)
      if (!author) return json({ error: 'unauthorized' }, env, request, 401)
      const row = await env.DB.prepare('SELECT author FROM couple_moments WHERE id = ?1')
        .bind(Number(momentIdMatch[1]))
        .first<{ author: string }>()
      if (!row) return json({ error: 'not found' }, env, request, 404)
      if (row.author !== author) return json({ error: '只能管理自己的内容' }, env, request, 403)
      const deleted = await env.DB.prepare('DELETE FROM couple_moments WHERE id = ?1 AND author = ?2')
        .bind(Number(momentIdMatch[1]), author)
        .run()
      if (deleted.meta.changes === 0) return json({ error: 'not found' }, env, request, 404)
      return json({ ok: true }, env, request)
    }

    // ---------- 情侣纪念日：读公开，写作者 = 令牌身份，删除仅本人 ----------
    if (path === '/api/couple/dates' && request.method === 'GET') {
      const { results } = await env.DB.prepare(
        'SELECT id, title, date, repeat, author, created_at FROM couple_dates ORDER BY date',
      ).all<CoupleDateRow>()
      return json(
        { dates: (results ?? []).map((r) => ({ ...r, repeat: r.repeat === 1 })) },
        env,
        request,
      )
    }

    if (path === '/api/couple/dates' && request.method === 'POST') {
      const author = await resolveCoupleAuthor(request, env)
      if (!author) return json({ error: 'unauthorized' }, env, request, 401)
      const body = await readJsonBody(request, ['title', 'date'])
      if (!body.title?.trim() || !isCalendarDate(body.date ?? '') || (body.repeat !== undefined && typeof body.repeat !== 'boolean')) {
        return json({ error: '标题和日期（YYYY-MM-DD）必填' }, env, request, 400)
      }
      if (body.title.trim().length > 30) return json({ error: '纪念日名称不能超过 30 字符' }, env, request, 400)
      const result = await env.DB.prepare(
        'INSERT INTO couple_dates (title, date, repeat, author, created_at) VALUES (?1, ?2, ?3, ?4, ?5)',
      )
        .bind(body.title.trim(), body.date, body.repeat ? 1 : 0, author, Date.now())
        .run()
      return json({ ok: true, id: result.meta.last_row_id }, env, request)
    }

    const dateIdMatch = path.match(/^\/api\/couple\/dates\/(\d+)$/)
    if (dateIdMatch && request.method === 'DELETE') {
      const author = await resolveCoupleAuthor(request, env)
      if (!author) return json({ error: 'unauthorized' }, env, request, 401)
      const row = await env.DB.prepare('SELECT author FROM couple_dates WHERE id = ?1')
        .bind(Number(dateIdMatch[1]))
        .first<{ author: string }>()
      if (!row) return json({ error: 'not found' }, env, request, 404)
      if (row.author !== author) return json({ error: '只能管理自己的内容' }, env, request, 403)
      const deleted = await env.DB.prepare('DELETE FROM couple_dates WHERE id = ?1 AND author = ?2')
        .bind(Number(dateIdMatch[1]), author)
        .run()
      if (deleted.meta.changes === 0) return json({ error: 'not found' }, env, request, 404)
      return json({ ok: true }, env, request)
    }

    // ---------- 情侣心愿：读公开，写作者 = 令牌身份，翻转/删除仅本人 ----------
    if (path === '/api/couple/wishes' && request.method === 'GET') {
      const { results } = await env.DB.prepare(
        'SELECT id, content, done, author, created_at FROM couple_wishes ORDER BY done, created_at DESC',
      ).all<CoupleWishRow>()
      return json(
        { wishes: (results ?? []).map((r) => ({ ...r, done: r.done === 1 })) },
        env,
        request,
      )
    }

    if (path === '/api/couple/wishes' && request.method === 'POST') {
      const author = await resolveCoupleAuthor(request, env)
      if (!author) return json({ error: 'unauthorized' }, env, request, 401)
      const body = await readJsonBody(request, ['content'])
      const content = (body.content ?? '').trim()
      if (content.length > 100) return json({ error: '心愿不能超过 100 字符' }, env, request, 400)
      if (!content) return json({ error: 'content 必填' }, env, request, 400)
      const result = await env.DB.prepare(
        'INSERT INTO couple_wishes (content, done, author, created_at) VALUES (?1, 0, ?2, ?3)',
      )
        .bind(content, author, Date.now())
        .run()
      return json({ ok: true, id: result.meta.last_row_id }, env, request)
    }

    const wishIdMatch = path.match(/^\/api\/couple\/wishes\/(\d+)$/)
    if (wishIdMatch && request.method === 'PUT') {
      const author = await resolveCoupleAuthor(request, env)
      if (!author) return json({ error: 'unauthorized' }, env, request, 401)
      const body = request.body ? await readJsonBody(request, [], 4096) : null
      const expectedDone = body?.expected_done
      if (typeof expectedDone !== 'boolean') {
        return json({ error: '缺少有效的完成状态，请刷新后重试' }, env, request, 400)
      }
      const id = Number(wishIdMatch[1])
      const row = await env.DB.prepare('SELECT done, author FROM couple_wishes WHERE id = ?1')
        .bind(id)
        .first<CoupleWishRow>()
      if (!row) return json({ error: 'not found' }, env, request, 404)
      if (row.author !== author) return json({ error: '只能管理自己的内容' }, env, request, 403)
      const updated = await env.DB.prepare('UPDATE couple_wishes SET done = CASE WHEN done = 1 THEN 0 ELSE 1 END WHERE id = ?1 AND author = ?2 AND done = ?3')
        .bind(id, author, Number(expectedDone))
        .run()
      if (updated.meta.changes === 0) {
        const remaining = await env.DB.prepare('SELECT 1 FROM couple_wishes WHERE id = ?1 AND author = ?2').bind(id, author).first()
        return remaining
          ? json({ error: '完成状态已有新的修改，请刷新后重试' }, env, request, 409)
          : json({ error: 'not found' }, env, request, 404)
      }
      return json({ ok: true }, env, request)
    }

    if (wishIdMatch && request.method === 'DELETE') {
      const author = await resolveCoupleAuthor(request, env)
      if (!author) return json({ error: 'unauthorized' }, env, request, 401)
      const row = await env.DB.prepare('SELECT author FROM couple_wishes WHERE id = ?1')
        .bind(Number(wishIdMatch[1]))
        .first<CoupleWishRow>()
      if (!row) return json({ error: 'not found' }, env, request, 404)
      if (row.author !== author) return json({ error: '只能管理自己的内容' }, env, request, 403)
      const deleted = await env.DB.prepare('DELETE FROM couple_wishes WHERE id = ?1 AND author = ?2')
        .bind(Number(wishIdMatch[1]), author)
        .run()
      if (deleted.meta.changes === 0) return json({ error: 'not found' }, env, request, 404)
      return json({ ok: true }, env, request)
    }

    // ---------- 想做的事（清单）：口令门内读写，作者 = 令牌身份，翻转/删除仅本人 ----------
    if (path === '/api/couple/todos' && request.method === 'GET') {
      const author = await resolveCoupleAuthor(request, env)
      if (!author) return json({ error: 'unauthorized' }, env, request, 401)
      const { results } = await env.DB.prepare(
        'SELECT id, content, done, author, created_at FROM couple_todos ORDER BY done, created_at DESC',
      ).all<CoupleTodoRow>()
      return json(
        { todos: (results ?? []).map((r) => ({ ...r, done: r.done === 1 })) },
        env,
        request,
      )
    }

    if (path === '/api/couple/todos' && request.method === 'POST') {
      const author = await resolveCoupleAuthor(request, env)
      if (!author) return json({ error: 'unauthorized' }, env, request, 401)
      const body = await readJsonBody(request, ['content'])
      const content = (body.content ?? '').trim()
      if (content.length > 100) return json({ error: '待办不能超过 100 字符' }, env, request, 400)
      if (!content) return json({ error: 'content 必填' }, env, request, 400)
      const result = await env.DB.prepare(
        'INSERT INTO couple_todos (content, done, author, created_at) VALUES (?1, 0, ?2, ?3)',
      )
        .bind(content, author, Date.now())
        .run()
      return json({ ok: true, id: result.meta.last_row_id }, env, request)
    }

    const todoIdMatch = path.match(/^\/api\/couple\/todos\/(\d+)$/)
    if (todoIdMatch && request.method === 'PUT') {
      const author = await resolveCoupleAuthor(request, env)
      if (!author) return json({ error: 'unauthorized' }, env, request, 401)
      const body = request.body ? await readJsonBody(request, [], 4096) : null
      const expectedDone = body?.expected_done
      if (typeof expectedDone !== 'boolean') {
        return json({ error: '缺少有效的完成状态，请刷新后重试' }, env, request, 400)
      }
      const id = Number(todoIdMatch[1])
      const row = await env.DB.prepare('SELECT done, author FROM couple_todos WHERE id = ?1')
        .bind(id)
        .first<CoupleTodoRow>()
      if (!row) return json({ error: 'not found' }, env, request, 404)
      if (row.author !== author) return json({ error: '只能管理自己的内容' }, env, request, 403)
      const updated = await env.DB.prepare('UPDATE couple_todos SET done = CASE WHEN done = 1 THEN 0 ELSE 1 END WHERE id = ?1 AND author = ?2 AND done = ?3')
        .bind(id, author, Number(expectedDone))
        .run()
      if (updated.meta.changes === 0) {
        const remaining = await env.DB.prepare('SELECT 1 FROM couple_todos WHERE id = ?1 AND author = ?2').bind(id, author).first()
        return remaining
          ? json({ error: '完成状态已有新的修改，请刷新后重试' }, env, request, 409)
          : json({ error: 'not found' }, env, request, 404)
      }
      return json({ ok: true }, env, request)
    }

    if (todoIdMatch && request.method === 'DELETE') {
      const author = await resolveCoupleAuthor(request, env)
      if (!author) return json({ error: 'unauthorized' }, env, request, 401)
      const body = request.body ? await readJsonBody(request, [], 4096) : null
      const expectedDone = body?.expected_done
      if (expectedDone !== undefined && typeof expectedDone !== 'boolean') {
        return json({ error: '缺少有效的完成状态，请刷新后重试' }, env, request, 400)
      }
      const id = Number(todoIdMatch[1])
      const row = await env.DB.prepare('SELECT author FROM couple_todos WHERE id = ?1')
        .bind(id)
        .first<CoupleTodoRow>()
      if (!row) return json({ error: 'not found' }, env, request, 404)
      if (row.author !== author) return json({ error: '只能管理自己的内容' }, env, request, 403)
      const deleted = await env.DB.prepare('DELETE FROM couple_todos WHERE id = ?1 AND author = ?2 AND (?3 IS NULL OR done = ?3)')
        .bind(id, author, expectedDone === undefined ? null : Number(expectedDone))
        .run()
      if (deleted.meta.changes === 0) {
        const remaining = expectedDone !== undefined && await env.DB.prepare('SELECT 1 FROM couple_todos WHERE id = ?1 AND author = ?2').bind(id, author).first()
        return remaining
          ? json({ error: '完成状态已有新的修改，请刷新后重试' }, env, request, 409)
          : json({ error: 'not found' }, env, request, 404)
      }
      return json({ ok: true }, env, request)
    }

    // ---------- 留言板：读公开，写有频率限制，删除需管理令牌 ----------
    if (path === '/api/guestbook' && request.method === 'GET') {
      const list = (parent: 'parent_id' | 'NULL AS parent_id') => env.DB.prepare(
        `SELECT id, ${parent}, nickname, content, created_at FROM guestbook ORDER BY created_at DESC, id DESC LIMIT 200`,
      ).all<GuestbookRow>()
      let results: GuestbookRow[]
      try {
        results = (await list('parent_id')).results
      } catch (error) {
        if (!(error instanceof Error && /no such column: parent_id\b/i.test(error.message))) throw error
        results = (await list('NULL AS parent_id')).results
      }
      return json({ messages: results ?? [] }, env, request)
    }

    if (path === '/api/guestbook' && request.method === 'POST') {
      // JSON requires a browser preflight, preventing silent cross-site simple-request submissions.
      if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') ?? '')) {
        return json({ error: '请求内容必须使用 application/json' }, env, request, 415)
      }
      // 未登录写入口：昵称/内容上限仅数百字，16KB 上限足够（含 JSON 转义膨胀），
      // 避免频控判定前先解析数 MB 的 body
      const body = await readJsonBody(request, ['nickname', 'content'], 16_384)
      const nickname = (body.nickname ?? '').trim() || '匿名'
      const content = (body.content ?? '').trim()
      if (nickname.length > 20) return json({ error: '昵称不能超过 20 字符' }, env, request, 400)
      if (content.length > 500) return json({ error: '留言不能超过 500 字符' }, env, request, 400)
      if (!content) return json({ error: '内容不能为空' }, env, request, 400)
      const parentId = body.parent_id ?? null
      if (parentId !== null && (typeof parentId !== 'number' || !Number.isSafeInteger(parentId) || parentId <= 0)) {
        return json({ error: '回复目标无效' }, env, request, 400)
      }

      // 每个 IP 60 秒只能留一条，防灌水
      const ip = request.headers.get('CF-Connecting-IP') ?? 'local'
      const now = Date.now()
      // 检查与写入放在同一条语句，防止两个并发请求同时通过频控。
      let inserted: D1Result
      if (parentId === null) {
        inserted = await env.DB.prepare(
          `INSERT INTO guestbook (nickname, content, ip, created_at)
           SELECT ?1, ?2, ?3, ?4
           WHERE NOT EXISTS (SELECT 1 FROM guestbook WHERE ip = ?3 AND created_at > ?5)`,
        ).bind(nickname, content, ip, now, now - 60_000).run()
      } else {
        try {
          inserted = await env.DB.prepare(
            `INSERT INTO guestbook (nickname, content, ip, created_at, parent_id)
             SELECT ?1, ?2, ?3, ?4, ?5
             WHERE EXISTS (SELECT 1 FROM guestbook WHERE id = ?5)
               AND NOT EXISTS (SELECT 1 FROM guestbook WHERE ip = ?3 AND created_at > ?6)`,
          ).bind(nickname, content, ip, now, parentId, now - 60_000).run()
        } catch (error) {
          if (!(error instanceof Error && /table guestbook has no column named parent_id\b/i.test(error.message))) throw error
          return json({ error: '留言回复暂不可用，请稍后再试或取消回复' }, env, request, 503)
        }
      }
      if (inserted.meta.changes === 0) {
        if (parentId !== null && !await env.DB.prepare('SELECT 1 FROM guestbook WHERE id = ?1').bind(parentId).first()) {
          return json({ error: '要回复的留言已不存在，请刷新或取消回复' }, env, request, 404)
        }
        const response = json({ error: '发布太频繁啦，喝口水休息一下' }, env, request, 429)
        response.headers.set('Retry-After', '60')
        return response
      }
      return json({ ok: true }, env, request)
    }

    const gbIdMatch = path.match(/^\/api\/guestbook\/(\d+)$/)
    if (gbIdMatch && request.method === 'DELETE') {
      // 仅管理令牌可清理留言（AGENTS.md 约定）；情侣口令管理各自内容，但不能删全站留言
      if (!(await tokenEquals(bearer(request), env.ADMIN_TOKEN))) {
        return json({ error: 'unauthorized' }, env, request, 401)
      }
      const deleted = await env.DB.prepare('DELETE FROM guestbook WHERE id = ?1')
        .bind(Number(gbIdMatch[1]))
        .run()
      if (deleted.meta.changes === 0) return json({ error: 'not found' }, env, request, 404)
      return json({ ok: true }, env, request)
    }

    // ---------- 系统设置：读公开，写需管理权限（单行表） ----------
    if (path === '/api/site/settings' && request.method === 'GET') {
      const settings = await env.DB.prepare(
        'SELECT tangwz_avatar, lixq_avatar, tangwz_city, lixq_city, notice, now_text FROM site_settings WHERE id = 1',
      ).first<SiteSettingsRow>()
      return json({ settings: settings ?? null }, env, request)
    }

    if (path === '/api/site/settings' && request.method === 'PUT') {
      // 字段级权限：头像各自只能改自己的（管理令牌两个都能改），公告/此刻全站共用
      const token = bearer(request)
      const isAdmin = token ? await tokenEquals(token, env.ADMIN_TOKEN) : false
      const author = await manageAuthor(request, env)
      if (!isAdmin && !author) {
        return json({ error: 'unauthorized' }, env, request, 401)
      }
      const body = await readJsonBody(request, ['tangwz_avatar', 'lixq_avatar', 'tangwz_city', 'lixq_city', 'notice', 'now_text'])
      const canTangwz = isAdmin || author === 'tangwz'
      const canLixq = isAdmin || author === 'lixq'
      // 头像必须是受限位图 data URL 或本站图床 URL（空串=显式清空）。
      // 校验只作用于有权限写入的字段：越权字段本就被忽略，不该因格式问题把整个请求打回
      const tangwzAvatar = canTangwz ? avatarImage(body.tangwz_avatar, env) : null
      const lixqAvatar = canLixq ? avatarImage(body.lixq_avatar, env) : null
      // 城市长度保护
      for (const key of ['tangwz_city', 'lixq_city'] as const) {
        if ((body[key]?.length ?? 0) > 30) {
          return json({ error: '城市名太长了' }, env, request, 400)
        }
      }
      if ((body.notice?.length ?? 0) > 5000 || (body.now_text?.length ?? 0) > 5000) {
        return json({ error: '公告或此刻内容过长' }, env, request, 400)
      }
      const expected = body.expected
      if (expected !== undefined && (!expected || typeof expected !== 'object' || Array.isArray(expected))) {
        return json({ error: 'expected 必须是对象' }, env, request, 400)
      }
      const expectedRecord = expected as Record<string, unknown> | undefined
      const writableFields = [
        ...(canTangwz ? ['tangwz_avatar', 'tangwz_city'] : []),
        ...(canLixq ? ['lixq_avatar', 'lixq_city'] : []),
        'notice', 'now_text',
      ]
      if (writableFields.some(field => body[field] !== undefined && typeof expectedRecord?.[field] !== 'string')) {
        return json({ error: '缺少字段版本，请刷新后重试' }, env, request, 400)
      }
      // 部分更新：只写有权限且已提交的字段，其余保留库中现值。
      // 头像双写镜像：系统设置头像与情侣空间槽位保持一致（仅镜像实际提交的字段）。
      // 两表写入走 batch（隐式事务），镜像失败不留半边不一致
      const mirrorTangwz = canTangwz && body.tangwz_avatar !== undefined
      const mirrorLixq = canLixq && body.lixq_avatar !== undefined
      const statements = [
        env.DB.prepare(
          `INSERT INTO site_settings (id, tangwz_avatar, lixq_avatar, tangwz_city, lixq_city, notice, now_text)
           SELECT 1, COALESCE(?1, ''), COALESCE(?2, ''), COALESCE(?3, ''), COALESCE(?4, ''), COALESCE(?5, ''), COALESCE(?6, '')
           WHERE (?1 IS NULL OR COALESCE((SELECT tangwz_avatar FROM site_settings WHERE id = 1), '') = ?7)
             AND (?2 IS NULL OR COALESCE((SELECT lixq_avatar FROM site_settings WHERE id = 1), '') = ?8)
             AND (?3 IS NULL OR COALESCE((SELECT tangwz_city FROM site_settings WHERE id = 1), '') = ?9)
             AND (?4 IS NULL OR COALESCE((SELECT lixq_city FROM site_settings WHERE id = 1), '') = ?10)
             AND (?5 IS NULL OR COALESCE((SELECT notice FROM site_settings WHERE id = 1), '') = ?11)
             AND (?6 IS NULL OR COALESCE((SELECT now_text FROM site_settings WHERE id = 1), '') = ?12)
           ON CONFLICT(id) DO UPDATE SET
             tangwz_avatar = COALESCE(?1, tangwz_avatar), lixq_avatar = COALESCE(?2, lixq_avatar),
             tangwz_city = COALESCE(?3, tangwz_city), lixq_city = COALESCE(?4, lixq_city),
             notice = COALESCE(?5, notice), now_text = COALESCE(?6, now_text)`,
        )
          .bind(
            canTangwz ? tangwzAvatar : null,
            canLixq ? lixqAvatar : null,
            canTangwz ? body.tangwz_city?.trim() ?? null : null,
            canLixq ? body.lixq_city?.trim() ?? null : null,
            body.notice?.trim() ?? null,
            body.now_text?.trim() ?? null,
            expectedRecord?.tangwz_avatar ?? null,
            expectedRecord?.lixq_avatar ?? null,
            expectedRecord?.tangwz_city ?? null,
            expectedRecord?.lixq_city ?? null,
            expectedRecord?.notice ?? null,
            expectedRecord?.now_text ?? null,
          ),
      ]
      if (mirrorTangwz || mirrorLixq) {
        statements.push(
          env.DB.prepare(
             `INSERT INTO couple_profile (id, avatar1, avatar2)
             SELECT 1, COALESCE(?1, ''), COALESCE(?2, '') WHERE changes() > 0
             ON CONFLICT(id) DO UPDATE SET
               avatar1 = COALESCE(?1, avatar1), avatar2 = COALESCE(?2, avatar2)`,
          )
            .bind(
              mirrorTangwz ? tangwzAvatar : null,
              mirrorLixq ? lixqAvatar : null,
            ),
        )
      }
      const results = await env.DB.batch(statements)
      if (!results[0]?.meta?.changes) {
        return json({ error: '内容已有新的修改，请刷新后重试' }, env, request, 409)
      }
      return json({ ok: true }, env, request)
    }

    // ---------- 图床上传：双人任一口令或管理令牌，原图进 R2、返回公开 URL ----------
    if (path === '/api/upload' && request.method === 'POST') {
      const author = await manageAuthor(request, env)
      if (!author) return json({ error: 'unauthorized' }, env, request, 401)
      const base = imageBase(env)
      if (!env.IMAGES || !base) {
        return json({ error: '图床未启用' }, env, request, 503)
      }
      const contentType = (request.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase()
      const extensions: Record<string, string> = {
        'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif',
        'image/webp': 'webp', 'image/avif': 'avif',
      }
      const ext = Object.hasOwn(extensions, contentType) ? extensions[contentType] : undefined
      if (!ext) {
        return json({ error: '只接受 JPEG、PNG、GIF、WebP 或 AVIF 图片' }, env, request, 400)
      }
      const body = await readBodyBytes(request, 4_000_000, '图片过大（>4MB）')
      if (body.byteLength === 0) return json({ error: '空文件' }, env, request, 400)
      // 内容哈希做键：同一张图永远同一条 URL，天然去重 + 可长缓存
      const digest = await crypto.subtle.digest('SHA-256', body)
      const hash = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 32)
      const key = `img/${hash}.${ext}`
      const exists = await env.IMAGES.head(key)
      if (!exists) {
        await env.IMAGES.put(key, body, {
          httpMetadata: {
            contentType,
            cacheControl: 'public, max-age=31536000, immutable',
          },
        })
      }
      return json({ url: `${base.href.replace(/\/+$/, '')}/${key}` }, env, request)
    }

      return json({ error: 'not found' }, env, request, 404)
    } catch (error) {
      if (error instanceof RequestError) {
        return json({ error: error.message }, env, request, error.status)
      }
      // 只记错误类型，不打完整对象：D1 等下游错误信息可能夹带绑定值
      console.error('Unhandled API error', error instanceof Error ? error.name : typeof error)
      return json({ error: '服务暂时不可用' }, env, request, 500)
    }
}

export default { fetch: handleRequest } satisfies ExportedHandler<Env>
