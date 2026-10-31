/**
 * Tangwz API Worker
 * 设备状态心跳 + 博客文章 API + 情侣空间（动态/纪念日/心愿/清单/记账已移除）。
 * D1 存储，零运行时依赖，全部跑在 Cloudflare 免费额度内。
 *
 * 鉴权模型：
 *   - 管理令牌（ADMIN_TOKEN）：博客文章管理 + 留言板清理
 *   - 情侣双人令牌：TANGWZ_TOKEN（Tangwz）/ LIXQ_TOKEN（Lixq），
 *     登录后解析出作者身份，只能管理自己发布的内容；空间设置两人都可改
 *
 * 路由：
 *   POST /api/heartbeat            设备心跳（Bearer 设备令牌）
 *   GET  /api/status               设备在线状态（边缘缓存 30s）
 *   GET  /api/posts                已发布文章列表（分页）
 *   GET  /api/posts/:slug          单篇文章
 *   GET  /api/admin/posts          全部文章（含草稿，Bearer 管理令牌）
 *   POST /api/admin/posts          新建/更新文章（按 slug 判定）
 *   DELETE /api/admin/posts/:slug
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
 *   GET  /api/guestbook            留言板（公开读）
 *   POST /api/guestbook            留言（60s/IP 频控）
 *   DELETE /api/guestbook/:id      管理令牌清理
 */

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

function corsHeaders(env: Env, request: Request): Record<string, string> {
  const origin = request.headers.get('Origin') ?? ''
  const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
  let isAllowed = allowed.includes(origin)
  if (!isAllowed && origin) {
    try {
      const parsed = new URL(origin)
      isAllowed = parsed.protocol === 'https:' && parsed.hostname.endsWith('.tangwz.pages.dev')
    } catch {
      isAllowed = false
    }
  }
  if (origin && isAllowed) {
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
      'Cache-Control': status >= 400 ? 'no-store' : 'no-cache',
      ...corsHeaders(env, request),
    },
  })
}

function bearer(request: Request): string {
  const header = request.headers.get('Authorization') ?? ''
  return header.startsWith('Bearer ') ? header.slice(7) : ''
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

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url)
    const path = url.pathname

    // ---------- sitemap.xml：静态路由 + 已发布文章（SEO，边缘缓存 1 小时） ----------
    if (path === '/sitemap.xml' && request.method === 'GET') {
      const cacheKey = new Request(`${url.origin}/sitemap.xml`, { method: 'GET' })
      const cached = await caches.default.match(cacheKey)
      if (cached) return cached

      const { results } = await env.DB.prepare(
        `SELECT slug, updated_at FROM posts WHERE status = 'published' ORDER BY updated_at DESC LIMIT 500`,
      ).all<{ slug: string; updated_at: number }>()

      const base = 'https://www.tangwz.cn'
      const today = new Date().toISOString().slice(0, 10)
      const staticPaths = ['', '/tangwz', '/lixq', '/love', '/blog', '/guestbook', '/todos', '/about']
      const items = [
        ...staticPaths.map((p) =>
          `  <url><loc>${base}${p || '/'}</loc><lastmod>${today}</lastmod><priority>${p === '' ? '1.0' : '0.8'}</priority></url>`,
        ),
        ...(results ?? []).map(
          (r) =>
            `  <url><loc>${base}/blog/${r.slug}</loc><lastmod>${new Date(r.updated_at).toISOString().slice(0, 10)}</lastmod><priority>0.6</priority></url>`,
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
      return response
    }

    try {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: corsHeaders(env, request) })
      }

    // ---------- 设备心跳 ----------
    if (path === '/api/heartbeat' && request.method === 'POST') {
      const token = bearer(request)
      const deviceId = parseDeviceTokens(env.DEVICE_TOKENS).get(token)
      if (!deviceId) return json({ error: 'unauthorized' }, env, request, 401)

      // 设备标识格式 "{author}-{type}"，如 tangwz-pc / lixq-phone：两人各有电脑+手机
      const idMatch = deviceId.match(/^(tangwz|lixq)-(pc|phone)$/)
      if (!idMatch) return json({ error: 'unknown device' }, env, request, 400)
      const deviceAuthor = idMatch[1] ?? 'tangwz'
      const deviceType = idMatch[2] ?? 'pc'
      const deviceName = `${deviceAuthor === 'tangwz' ? 'Tangwz' : 'Lixq'} - ${deviceType === 'pc' ? 'PC' : 'Phone'}`

      const body = (await request.json().catch(() => ({}))) as {
        battery?: number | null
        charging?: boolean | null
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
      // The response contains CORS headers that vary by request origin; keep a
      // cache entry per origin instead of serving the first origin's headers.
      const cacheUrl = new URL(url)
      cacheUrl.searchParams.set('__cors_origin', request.headers.get('Origin') ?? '')
      const cacheKey = new Request(cacheUrl.toString(), { method: 'GET' })
      const cached = await caches.default.match(cacheKey)
      if (cached) return cached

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
      const response = json({ devices }, env, request)
      response.headers.set('Cache-Control', 'public, max-age=30')
      ctx.waitUntil(caches.default.put(cacheKey, response.clone()))
      return response
    }

    // ---------- 文章列表（仅已发布） ----------
    if (path === '/api/posts' && request.method === 'GET') {
      const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit')) || 20))
      const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0)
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
      if (!post || (post.status !== 'published' && !(await hasManageAccess(request, env)))) {
        return json({ error: 'not found' }, env, request, 404)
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
      if (!(await hasManageAccess(request, env))) return json({ error: 'unauthorized' }, env, request, 401)
      const { results } = await env.DB.prepare(
        `SELECT slug, title, summary, tags, author, status, created_at, updated_at FROM posts
         ORDER BY updated_at DESC`,
      ).all<PostRow>()
      return json({ posts: results ?? [] }, env, request)
    }

    if (path === '/api/admin/posts' && request.method === 'POST') {
      if (!(await hasManageAccess(request, env))) return json({ error: 'unauthorized' }, env, request, 401)
      const body = (await request.json().catch(() => null)) as {
        slug?: string
        title?: string
        summary?: string
        content_md?: string
        tags?: string
        status?: string
      } | null
      if (!body || !body.title?.trim() || !body.content_md?.trim()) {
        return json({ error: 'title 和 content_md 必填' }, env, request, 400)
      }
      // 正文内嵌图片 data URL 时会变大，D1 单行上限 2MB，留余量
      if (body.content_md.length > 1_500_000) {
        return json({ error: '正文过大，请减少或压缩图片' }, env, request, 400)
      }
      const author = await manageAuthor(request, env)
      if (!author) return json({ error: 'unauthorized' }, env, request, 401)
      const wantedSlug = body.slug?.trim() ?? ''
      let slug = (wantedSlug || slugify(body.title)).toLowerCase()
      if (!/^[a-z0-9-]+$/.test(slug)) {
        return json({ error: 'slug 只能包含小写字母、数字和连字符' }, env, request, 400)
      }
      // 自动生成的 slug 撞车时加随机尾缀，避免 upsert 语义覆盖掉旧文
      if (!wantedSlug) {
        for (let attempt = 0; attempt < 3; attempt++) {
          const clash = await env.DB.prepare('SELECT id FROM posts WHERE slug = ?1')
            .bind(slug)
            .first<{ id: number }>()
          if (!clash) break
          slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`
        }
      }
      const status = body.status === 'draft' ? 'draft' : 'published'
      const summary = body.summary?.trim() ?? ''
      const tags = body.tags?.trim() ?? ''
      const now = Date.now()

      const existing = await env.DB.prepare('SELECT id, author FROM posts WHERE slug = ?1').bind(slug).first<{ id: number; author: string }>()
      if (existing && existing.author !== author) {
        return json({ error: '只能管理自己的文章' }, env, request, 403)
      }
      if (existing) {
        await env.DB.prepare(
          `UPDATE posts SET title = ?1, summary = ?2, content_md = ?3, tags = ?4, status = ?5, updated_at = ?6
           WHERE slug = ?7`,
        )
          .bind(body.title.trim(), summary, body.content_md, tags, status, now, slug)
          .run()
      } else {
        await env.DB.prepare(
          `INSERT INTO posts (slug, title, summary, content_md, tags, status, author, created_at, updated_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)`,
        )
          .bind(slug, body.title.trim(), summary, body.content_md, tags, status, author, now)
          .run()
      }
      invalidateSitemap(request, ctx)
      return json({ ok: true, slug }, env, request)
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
        'SELECT slug, title, summary, content_md, tags, status, author, created_at, updated_at FROM posts WHERE slug = ?1',
      )
        .bind(slug)
        .first<PostRow>()
      if (!post) return json({ error: 'not found' }, env, request, 404)
      // 草稿只有作者本人（或管理令牌）能读，已发布文章任何管理身份可读
      if (!isAdmin && post.status !== 'published' && post.author !== author) {
        return json({ error: '只能管理自己的内容' }, env, request, 403)
      }
      return json({ post }, env, request)
    }
    if (adminSlugMatch && request.method === 'DELETE') {
      if (!(await hasManageAccess(request, env))) return json({ error: 'unauthorized' }, env, request, 401)
      const slug = decodePathSegment(adminSlugMatch[1])
      if (slug === null) return json({ error: 'not found' }, env, request, 404)
      await env.DB.prepare('DELETE FROM posts WHERE slug = ?1').bind(slug).run()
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
      const body = (await request.json().catch(() => null)) as {
        name1?: string
        name2?: string
        avatar1?: string
        avatar2?: string
        anniversary?: string
        quotes?: string
      } | null
      if (!body) return json({ error: 'invalid body' }, env, request, 400)
      // data URL 体积保护：超过约 300KB 拒绝
      for (const key of ['avatar1', 'avatar2'] as const) {
        if ((body[key]?.length ?? 0) > 400_000) {
          return json({ error: '头像图片过大，请换一张小一点的' }, env, request, 400)
        }
      }
      if (body.anniversary !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(body.anniversary.trim())) {
        return json({ error: '纪念日格式应为 YYYY-MM-DD' }, env, request, 400)
      }
      // 字段级归属：名字/头像各自只能写自己的（槽位 1=Tangwz，2=Lixq），纪念日/情话共同维护
      const existing = await env.DB.prepare(
        'SELECT name1, name2, avatar1, avatar2, anniversary, quotes FROM couple_profile WHERE id = 1',
      ).first<CoupleProfileRow>()
      const next = {
        name1: author === 'tangwz' && body.name1 !== undefined
          ? body.name1
          : existing?.name1 ?? '',
        name2: author === 'lixq' && body.name2 !== undefined
          ? body.name2
          : existing?.name2 ?? '',
        avatar1: author === 'tangwz' && body.avatar1 !== undefined
          ? body.avatar1
          : existing?.avatar1 ?? '',
        avatar2: author === 'lixq' && body.avatar2 !== undefined
          ? body.avatar2
          : existing?.avatar2 ?? '',
        anniversary: body.anniversary !== undefined ? body.anniversary : existing?.anniversary ?? '',
        quotes: body.quotes !== undefined ? body.quotes : existing?.quotes ?? '',
      }
      await env.DB.prepare(
        `INSERT INTO couple_profile (id, name1, name2, avatar1, avatar2, anniversary, quotes)
         VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(id) DO UPDATE SET
           name1 = ?1, name2 = ?2, avatar1 = ?3, avatar2 = ?4, anniversary = ?5, quotes = ?6`,
      )
        .bind(
          next.name1.trim(),
          next.name2.trim(),
          next.avatar1.trim(),
          next.avatar2.trim(),
          next.anniversary.trim(),
          next.quotes.trim(),
        )
        .run()
      return json({ ok: true }, env, request)
    }

    // ---------- 情侣动态：读公开，写入作者 = 令牌身份 ----------
    if (path === '/api/couple/moments' && request.method === 'GET') {
      // 分页：?limit=20&before_id=<上一页最后一条id>；不带参数保持旧行为（最近 200 条）
      const limitParam = Number(url.searchParams.get('limit') ?? '')
      const beforeParam = Number(url.searchParams.get('before_id') ?? '')
      const limit =
        Number.isFinite(limitParam) && limitParam > 0 ? Math.min(100, Math.floor(limitParam)) : 200
      const beforeId =
        Number.isFinite(beforeParam) && beforeParam > 0 ? Math.floor(beforeParam) : null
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
      const body = (await request.json().catch(() => null)) as {
        content?: string
        images?: unknown
      } | null
      const content = (body?.content ?? '').trim().slice(0, 500)
      if (!content && (!Array.isArray(body?.images) || body.images.length === 0)) {
        return json({ error: '内容和图片至少要有一样' }, env, request, 400)
      }
      // 图片：data URL 数组，最多 4 张、每张 ≤400KB（前端已压缩，这里兜底）
      const rawImages = Array.isArray(body?.images) ? body.images : []
      const images = rawImages
        .filter((v): v is string => typeof v === 'string' && v.startsWith('data:image/'))
        .slice(0, 4)
      if (images.some((v) => v.length > 400_000)) {
        return json({ error: '图片过大，请换小一点的' }, env, request, 400)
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
      await env.DB.prepare('DELETE FROM couple_moments WHERE id = ?1')
        .bind(Number(momentIdMatch[1]))
        .run()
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
      const body = (await request.json().catch(() => null)) as {
        title?: string
        date?: string
        repeat?: boolean
      } | null
      if (!body || !body.title?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(body.date ?? '')) {
        return json({ error: '标题和日期（YYYY-MM-DD）必填' }, env, request, 400)
      }
      const result = await env.DB.prepare(
        'INSERT INTO couple_dates (title, date, repeat, author, created_at) VALUES (?1, ?2, ?3, ?4, ?5)',
      )
        .bind(body.title.trim().slice(0, 30), body.date, body.repeat ? 1 : 0, author, Date.now())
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
      await env.DB.prepare('DELETE FROM couple_dates WHERE id = ?1').bind(Number(dateIdMatch[1])).run()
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
      const body = (await request.json().catch(() => null)) as { content?: string } | null
      const content = (body?.content ?? '').trim().slice(0, 100)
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
      const id = Number(wishIdMatch[1])
      const row = await env.DB.prepare('SELECT done, author FROM couple_wishes WHERE id = ?1')
        .bind(id)
        .first<CoupleWishRow>()
      if (!row) return json({ error: 'not found' }, env, request, 404)
      if (row.author !== author) return json({ error: '只能管理自己的内容' }, env, request, 403)
      await env.DB.prepare('UPDATE couple_wishes SET done = ?1 WHERE id = ?2')
        .bind(row.done === 1 ? 0 : 1, id)
        .run()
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
      await env.DB.prepare('DELETE FROM couple_wishes WHERE id = ?1').bind(Number(wishIdMatch[1])).run()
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
      const body = (await request.json().catch(() => null)) as { content?: string } | null
      const content = (body?.content ?? '').trim().slice(0, 100)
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
      const id = Number(todoIdMatch[1])
      const row = await env.DB.prepare('SELECT done, author FROM couple_todos WHERE id = ?1')
        .bind(id)
        .first<CoupleTodoRow>()
      if (!row) return json({ error: 'not found' }, env, request, 404)
      if (row.author !== author) return json({ error: '只能管理自己的内容' }, env, request, 403)
      await env.DB.prepare('UPDATE couple_todos SET done = ?1 WHERE id = ?2')
        .bind(row.done === 1 ? 0 : 1, id)
        .run()
      return json({ ok: true }, env, request)
    }

    if (todoIdMatch && request.method === 'DELETE') {
      const author = await resolveCoupleAuthor(request, env)
      if (!author) return json({ error: 'unauthorized' }, env, request, 401)
      const row = await env.DB.prepare('SELECT author FROM couple_todos WHERE id = ?1')
        .bind(Number(todoIdMatch[1]))
        .first<CoupleTodoRow>()
      if (!row) return json({ error: 'not found' }, env, request, 404)
      if (row.author !== author) return json({ error: '只能管理自己的内容' }, env, request, 403)
      await env.DB.prepare('DELETE FROM couple_todos WHERE id = ?1').bind(Number(todoIdMatch[1])).run()
      return json({ ok: true }, env, request)
    }

    // ---------- 留言板：读公开，写有频率限制，删除需管理令牌 ----------
    if (path === '/api/guestbook' && request.method === 'GET') {
      const { results } = await env.DB.prepare(
        'SELECT id, nickname, content, created_at FROM guestbook ORDER BY created_at DESC LIMIT 200',
      ).all<GuestbookRow>()
      return json({ messages: results ?? [] }, env, request)
    }

    if (path === '/api/guestbook' && request.method === 'POST') {
      const body = (await request.json().catch(() => null)) as {
        nickname?: string
        content?: string
      } | null
      const nickname = (body?.nickname ?? '').trim().slice(0, 20) || '匿名'
      const content = (body?.content ?? '').trim().slice(0, 500)
      if (!content) return json({ error: '内容不能为空' }, env, request, 400)

      // 每个 IP 60 秒只能留一条，防灌水
      const ip = request.headers.get('CF-Connecting-IP') ?? 'local'
      const recent = await env.DB.prepare(
        'SELECT created_at FROM guestbook WHERE ip = ?1 ORDER BY created_at DESC LIMIT 1',
      )
        .bind(ip)
        .first<{ created_at: number }>()
      if (recent && Date.now() - recent.created_at < 60_000) {
        return json({ error: '发布太频繁啦，喝口水休息一下' }, env, request, 429)
      }

      await env.DB.prepare(
        'INSERT INTO guestbook (nickname, content, ip, created_at) VALUES (?1, ?2, ?3, ?4)',
      )
        .bind(nickname, content, ip, Date.now())
        .run()
      return json({ ok: true }, env, request)
    }

    const gbIdMatch = path.match(/^\/api\/guestbook\/(\d+)$/)
    if (gbIdMatch && request.method === 'DELETE') {
      if (!(await hasManageAccess(request, env))) return json({ error: 'unauthorized' }, env, request, 401)
      await env.DB.prepare('DELETE FROM guestbook WHERE id = ?1')
        .bind(Number(gbIdMatch[1]))
        .run()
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
      const body = (await request.json().catch(() => null)) as {
        tangwz_avatar?: string
        lixq_avatar?: string
        tangwz_city?: string
        lixq_city?: string
        notice?: string
        now_text?: string
      } | null
      if (!body) return json({ error: 'invalid body' }, env, request, 400)
      // data URL 体积保护：超过约 300KB 拒绝
      for (const key of ['tangwz_avatar', 'lixq_avatar'] as const) {
        if ((body[key]?.length ?? 0) > 400_000) {
          return json({ error: '头像图片过大，请换一张小一点的' }, env, request, 400)
        }
      }
      // 城市长度保护
      for (const key of ['tangwz_city', 'lixq_city'] as const) {
        if ((body[key]?.length ?? 0) > 30) {
          return json({ error: '城市名太长了' }, env, request, 400)
        }
      }
      const canTangwz = isAdmin || author === 'tangwz'
      const canLixq = isAdmin || author === 'lixq'
      // 部分更新：只写有权限且已提交的字段，其余保留库中现值
      const existing = await env.DB.prepare(
        'SELECT tangwz_avatar, lixq_avatar, tangwz_city, lixq_city, notice, now_text FROM site_settings WHERE id = 1',
      ).first<SiteSettingsRow>()
      const next = {
        tangwz_avatar: canTangwz && body.tangwz_avatar !== undefined
          ? body.tangwz_avatar.trim()
          : existing?.tangwz_avatar ?? '',
        lixq_avatar: canLixq && body.lixq_avatar !== undefined
          ? body.lixq_avatar.trim()
          : existing?.lixq_avatar ?? '',
        tangwz_city: canTangwz && body.tangwz_city !== undefined
          ? body.tangwz_city.trim()
          : existing?.tangwz_city ?? '',
        lixq_city: canLixq && body.lixq_city !== undefined
          ? body.lixq_city.trim()
          : existing?.lixq_city ?? '',
        notice: body.notice !== undefined ? body.notice : existing?.notice ?? '',
        now_text: body.now_text !== undefined ? body.now_text : existing?.now_text ?? '',
      }
      await env.DB.prepare(
        `INSERT INTO site_settings (id, tangwz_avatar, lixq_avatar, tangwz_city, lixq_city, notice, now_text)
         VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(id) DO UPDATE SET
           tangwz_avatar = ?1, lixq_avatar = ?2, tangwz_city = ?3, lixq_city = ?4, notice = ?5, now_text = ?6`,
      )
        .bind(
          next.tangwz_avatar.trim(),
          next.lixq_avatar.trim(),
          next.tangwz_city.trim(),
          next.lixq_city.trim(),
          next.notice.trim(),
          next.now_text.trim(),
        )
        .run()
      return json({ ok: true }, env, request)
    }

    // ---------- 图床上传：双人任一口令或管理令牌，原图进 R2、返回公开 URL ----------
    if (path === '/api/upload' && request.method === 'POST') {
      const author = await manageAuthor(request, env)
      if (!author) return json({ error: 'unauthorized' }, env, request, 401)
      if (!env.IMAGES) {
        return json({ error: '图床未启用' }, env, request, 503)
      }
      const contentType = request.headers.get('Content-Type') ?? ''
      if (!contentType.startsWith('image/')) {
        return json({ error: '只接受图片' }, env, request, 400)
      }
      const body = await request.arrayBuffer()
      if (body.byteLength === 0) return json({ error: '空文件' }, env, request, 400)
      if (body.byteLength > 4_000_000) {
        return json({ error: '图片过大（>4MB）' }, env, request, 400)
      }
      // 内容哈希做键：同一张图永远同一条 URL，天然去重 + 可长缓存
      const digest = await crypto.subtle.digest('SHA-256', body)
      const hash = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 32)
      const ext = contentType.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg'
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
      const base = (env.PUBLIC_IMG_BASE ?? '').replace(/\/+$/, '')
      return json({ url: `${base}/${key}` }, env, request)
    }

      return json({ error: 'not found' }, env, request, 404)
    } catch (error) {
      console.error('Unhandled API error', error)
      return json({ error: '服务暂时不可用' }, env, request, 500)
    }
  },
} satisfies ExportedHandler<Env>
