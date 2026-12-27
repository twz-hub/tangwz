import { parseJson } from './json.ts'

type JournalAuthor = 'tangwz' | 'lixq'
type JournalBook = 'diary' | 'daily' | 'album'
type JournalMood = '' | 'calm' | 'happy' | 'miss' | 'tired' | 'grateful'

interface JournalPhoto { id: string; dataUrl: string; caption: string }
interface JournalInput {
  book: JournalBook
  title: string
  entry_date: string
  mood: JournalMood
  content: string
  photos: JournalPhoto[]
}
interface JournalRow extends Omit<JournalInput, 'photos'> {
  id: number
  author: JournalAuthor
  photos: string
  photo_count: number
  created_at: number
  updated_at: number
  version: number
}

const MAX_BODY_BYTES = 1_800_000
const encoder = new TextEncoder()
const books = new Set(['diary', 'daily', 'album'])
const moods = new Set(['', 'calm', 'happy', 'miss', 'tired', 'grateful'])

class JournalError extends Error {
  readonly status: number
  constructor(message: string, status = 400) { super(message); this.status = status }
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') ?? '')) {
    throw new JournalError('请使用 JSON 提交手账', 415)
  }
  const declared = Number(request.headers.get('Content-Length') ?? '0')
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) throw new JournalError('这一页照片太多，请减少后重试', 413)
  const reader = request.body?.getReader()
  if (!reader) throw new JournalError('手账内容不能为空')
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false })
  let size = 0
  let text = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => {})
        throw new JournalError('这一页照片太多，请减少后重试', 413)
      }
      text += decoder.decode(value, { stream: true })
    }
    text += decoder.decode()
  } catch (error) {
    if (error instanceof JournalError) throw error
    throw new JournalError('手账内容无法读取')
  } finally { reader.releaseLock() }
  let value: unknown
  try { value = parseJson(text) } catch { throw new JournalError('手账内容必须是有效 JSON') }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new JournalError('手账内容必须是 JSON 对象')
  return value as Record<string, unknown>
}

function textField(body: Record<string, unknown>, key: string, max: number): string {
  const value = body[key]
  if (typeof value !== 'string' || value.length > max) throw new JournalError(`${key} 格式或长度不正确`)
  return value.trim()
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value && value >= '1900-01-01' && value <= '2199-12-31'
}

function photo(value: unknown): JournalPhoto {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new JournalError('照片格式不正确')
  const raw = value as Record<string, unknown>
  const id = textField(raw, 'id', 80)
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) throw new JournalError('照片标识不正确')
  const caption = textField(raw, 'caption', 240)
  const dataUrl = textField(raw, 'dataUrl', 400_000)
  const match = /^data:image\/(jpeg|png|webp);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(dataUrl)
  if (!match || match[2]!.length % 4 !== 0) throw new JournalError('照片只支持 JPEG、PNG 或 WebP')
  let decoded: string
  try { decoded = atob(match[2]!) } catch { throw new JournalError('照片数据不完整') }
  const signature = match[1] === 'jpeg' ? decoded.startsWith('\xff\xd8\xff')
    : match[1] === 'png' ? decoded.startsWith('\x89PNG\r\n\x1a\n')
      : decoded.startsWith('RIFF') && decoded.slice(8, 12) === 'WEBP'
  if (!signature) throw new JournalError('照片内容与格式不符')
  return { id, dataUrl, caption }
}

function validateInput(body: Record<string, unknown>): JournalInput {
  const book = textField(body, 'book', 20)
  if (!books.has(book)) throw new JournalError('请选择一本手账')
  const entry_date = textField(body, 'entry_date', 10)
  if (!validDate(entry_date)) throw new JournalError('日期应为有效的 YYYY-MM-DD（1900–2199 年）')
  const title = textField(body, 'title', 120) || entry_date
  const content = textField(body, 'content', 12_000)
  const mood = textField(body, 'mood', 20)
  if (!moods.has(mood)) throw new JournalError('请选择有效的心情')
  if (!Array.isArray(body.photos) || body.photos.length > 4) throw new JournalError('每页最多夹 4 张照片')
  const photos = body.photos.map(photo)
  if (new Set(photos.map((item) => item.id)).size !== photos.length) throw new JournalError('照片标识重复')
  if (!content && !photos.length) throw new JournalError('写下一点内容，或夹一张照片吧')
  // Leave space below D1's 2 MB row limit even for multi-byte diary text.
  if (encoder.encode(JSON.stringify({ title, content, photos })).byteLength > 1_700_000) throw new JournalError('这一页内容过大，请拆成两页', 413)
  return { book: book as JournalBook, title, entry_date, mood: mood as JournalMood, content, photos }
}

function versionOf(body: Record<string, unknown>): number {
  if (!Number.isSafeInteger(body.version) || (body.version as number) < 1) throw new JournalError('缺少有效的手账版本，请重新打开这一页')
  return body.version as number
}

function entry(row: JournalRow) {
  const { photo_count: _, ...rest } = row
  return { ...rest, photos: JSON.parse(row.photos) as JournalPhoto[] }
}

/** Auth is resolved by the API router before any journal row is accessed. */
export async function receiveNestJournal(
  request: Request,
  db: D1Database,
  author: JournalAuthor | null,
  respond: (data: unknown, status?: number) => Response,
): Promise<Response> {
  const reply = (data: unknown, status = 200) => {
    const response = respond(data, status)
    response.headers.set('Cache-Control', 'no-store')
    response.headers.set('Pragma', 'no-cache')
    response.headers.set('X-Robots-Tag', 'noindex, nofollow')
    response.headers.set('Vary', 'Origin, Authorization')
    return response
  }
  if (!author) return reply({ error: '请先输入两个人的空间口令' }, 401)
  const url = new URL(request.url)
  const match = /^\/api\/nest\/journal(?:\/(\d+))?$/.exec(url.pathname)
  if (!match) return reply({ error: '找不到这一页' }, 404)
  const id = match[1] ? Number(match[1]) : null
  if (id !== null && (!Number.isSafeInteger(id) || id < 1)) return reply({ error: '找不到这一页' }, 404)
  try {
    if (!id && request.method === 'GET') {
      const repeated = ['book', 'offset'].find(key => url.searchParams.getAll(key).length > 1)
      if (repeated) throw new JournalError(`手账目录参数 ${repeated} 重复`)
      const book = url.searchParams.get('book') ?? 'diary'
      if (!books.has(book)) throw new JournalError('请选择一本手账')
      const rawOffset = Number(url.searchParams.get('offset') ?? '0')
      if (rawOffset > 10_000) throw new JournalError('目录翻页已超出范围')
      const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.floor(rawOffset)) : 0
      const { results } = await db.prepare(
        `SELECT id, book, title, entry_date, mood, author, created_at, updated_at, version,
         photo_count, substr(content, 1, 160) AS excerpt FROM nest_journal
         WHERE book = ?1 ORDER BY entry_date DESC, id DESC LIMIT 21 OFFSET ?2`,
      ).bind(book, offset).all()
      return reply({ entries: (results ?? []).slice(0, 20), hasMore: (results?.length ?? 0) > 20 && offset + 20 <= 10_000, author })
    }
    if (id && request.method === 'GET') {
      const row = await db.prepare('SELECT * FROM nest_journal WHERE id = ?1').bind(id).first<JournalRow>()
      return row ? reply({ entry: entry(row) }) : reply({ error: '这一页已经不在了' }, 404)
    }
    if (!id && request.method === 'POST') {
      const input = validateInput(await readBody(request))
      const now = Date.now()
      const row = await db.prepare(
        `INSERT INTO nest_journal (book, title, entry_date, mood, content, photos, photo_count, author, created_at, updated_at, version)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9, 1) RETURNING *`,
      ).bind(input.book, input.title, input.entry_date, input.mood, input.content, JSON.stringify(input.photos), input.photos.length, author, now).first<JournalRow>()
      if (!row) throw new Error('Journal insert returned no row')
      return reply({ entry: entry(row) }, 201)
    }
    if (id && (request.method === 'PUT' || request.method === 'DELETE')) {
      const body = await readBody(request)
      const version = versionOf(body)
      const current = await db.prepare('SELECT author, version FROM nest_journal WHERE id = ?1').bind(id).first<{ author: string; version: number }>()
      if (!current) return reply({ error: '这一页已经不在了' }, 404)
      if (current.author !== author) return reply({ error: '只能修改和删除自己写下的内容' }, 403)
      if (request.method === 'DELETE') {
        const deleted = await db.prepare('DELETE FROM nest_journal WHERE id = ?1 AND author = ?2 AND version = ?3 RETURNING id').bind(id, author, version).first()
        return deleted ? reply({ ok: true }) : reply({ error: '这一页有了新的修改，请重新打开后再操作' }, 409)
      }
      const input = validateInput(body)
      const row = await db.prepare(
        `UPDATE nest_journal SET book = ?1, title = ?2, entry_date = ?3, mood = ?4,
         content = ?5, photos = ?6, photo_count = ?7, updated_at = ?8, version = version + 1
         WHERE id = ?9 AND author = ?10 AND version = ?11 RETURNING *`,
      ).bind(input.book, input.title, input.entry_date, input.mood, input.content, JSON.stringify(input.photos), input.photos.length, Date.now(), id, author, version).first<JournalRow>()
      return row ? reply({ entry: entry(row) }) : reply({ error: '这一页有了新的修改，请重新打开后再操作' }, 409)
    }
    const response = reply({ error: '不支持此操作' }, 405)
    response.headers.set('Allow', id ? 'GET, PUT, DELETE' : 'GET, POST')
    return response
  } catch (error) {
    if (error instanceof JournalError) return reply({ error: error.message }, error.status)
    // Database errors can contain SQL or bound content. Keep logs value-free.
    console.error('Nest journal storage unavailable')
    const response = reply({ error: '手账暂时无法连接，请稍后重试' }, 503)
    response.headers.set('Retry-After', '60')
    return response
  }
}
