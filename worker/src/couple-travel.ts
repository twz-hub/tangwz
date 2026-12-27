import { parseJson } from './json.ts'

type TravelAuthor = 'tangwz' | 'lixq'
type TripStatus = 'planning' | 'completed'
interface ItineraryItem { id: string; date: string; content: string }
interface ChecklistItem { id: string; content: string; done: boolean; todo_id?: number }
interface TravelPhoto { id: string; dataUrl: string; caption: string }
interface TripInput {
  title: string
  destination: string
  start_date: string
  end_date: string
  status: TripStatus
  itinerary: ItineraryItem[]
  checklist: ChecklistItem[]
}
interface TripRow extends Omit<TripInput, 'itinerary' | 'checklist'> {
  id: number
  author: TravelAuthor
  itinerary: string
  checklist: string
  journal_id: number | null
  version: number
  created_at: number
  updated_at: number
}
interface PlaceInput { name: string; city: string; visited_on: string; note: string; photos: TravelPhoto[] }
interface PlaceRow extends Omit<PlaceInput, 'photos'> {
  id: number
  author: TravelAuthor
  photos: string
  photo_count: number
  version: number
  created_at: number
  updated_at: number
}

const BODY_LIMIT = 1_800_000
const encoder = new TextEncoder()

class TravelError extends Error {
  readonly status: number
  constructor(message: string, status = 400) { super(message); this.status = status }
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') ?? '')) throw new TravelError('请使用 JSON 提交', 415)
  const declared = Number(request.headers.get('Content-Length') ?? '0')
  if (Number.isFinite(declared) && declared > BODY_LIMIT) throw new TravelError('内容过大，请减少照片或文字', 413)
  const reader = request.body?.getReader()
  if (!reader) throw new TravelError('提交内容不能为空')
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false })
  let size = 0
  let text = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > BODY_LIMIT) {
        await reader.cancel().catch(() => {})
        throw new TravelError('内容过大，请减少照片或文字', 413)
      }
      text += decoder.decode(value, { stream: true })
    }
    text += decoder.decode()
  } catch (error) {
    if (error instanceof TravelError) throw error
    throw new TravelError('提交内容无法读取')
  } finally { reader.releaseLock() }
  let body: unknown
  try { body = parseJson(text) } catch { throw new TravelError('提交内容必须是有效 JSON') }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new TravelError('提交内容必须是 JSON 对象')
  return body as Record<string, unknown>
}

function text(body: Record<string, unknown>, key: string, max: number, required = false): string {
  const value = body[key]
  if (typeof value !== 'string' || value.length > max) throw new TravelError(`${key} 格式或长度不正确`)
  const trimmed = value.trim()
  if (required && !trimmed) throw new TravelError(`${key} 不能为空`)
  return trimmed
}

function calendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01' || value > '2199-12-31') return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function dateField(body: Record<string, unknown>, key: string): string {
  const value = text(body, key, 10, true)
  if (!calendarDate(value)) throw new TravelError('请填写有效的日期（1900–2199 年）')
  return value
}

function itemId(body: Record<string, unknown>, key = 'id'): string {
  const value = text(body, key, 80, true)
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new TravelError('条目标识不正确')
  return value
}

function itemObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TravelError('条目格式不正确')
  return value as Record<string, unknown>
}

function uniqueItems<T extends { id: string }>(items: T[]): T[] {
  if (new Set(items.map((item) => item.id)).size !== items.length) throw new TravelError('条目标识不能重复')
  return items
}

function tripInput(body: Record<string, unknown>): TripInput {
  const title = text(body, 'title', 120, true)
  const destination = text(body, 'destination', 160, true)
  const start_date = dateField(body, 'start_date')
  const end_date = dateField(body, 'end_date')
  if (end_date < start_date || Date.parse(`${end_date}T00:00:00Z`) - Date.parse(`${start_date}T00:00:00Z`) > 365 * 86_400_000) {
    throw new TravelError('结束日期应不早于开始日期，行程不超过 366 天')
  }
  const status = text(body, 'status', 20)
  if (status !== 'planning' && status !== 'completed') throw new TravelError('请选择有效的行程状态')
  if (!Array.isArray(body.itinerary) || body.itinerary.length > 60) throw new TravelError('最多记录 60 项行程安排')
  if (!Array.isArray(body.checklist) || body.checklist.length > 60) throw new TravelError('最多记录 60 项准备事项')
  const itinerary = uniqueItems(body.itinerary.map((raw): ItineraryItem => {
    const value = itemObject(raw)
    const date = dateField(value, 'date')
    if (date < start_date || date > end_date) throw new TravelError('安排日期应在行程范围内')
    return { id: itemId(value), date, content: text(value, 'content', 1000, true) }
  }))
  const checklist = uniqueItems(body.checklist.map((raw): ChecklistItem => {
    const value = itemObject(raw)
    if (typeof value.done !== 'boolean') throw new TravelError('准备事项状态必须为 true 或 false')
    return { id: itemId(value), content: text(value, 'content', 240, true), done: value.done }
  }))
  const input: TripInput = { title, destination, start_date, end_date, status, itinerary, checklist }
  if (encoder.encode(JSON.stringify(input)).byteLength > 260_000) throw new TravelError('行程内容过大', 413)
  return input
}

function photo(raw: unknown): TravelPhoto {
  const value = itemObject(raw)
  const id = itemId(value)
  const caption = text(value, 'caption', 240)
  const dataUrl = text(value, 'dataUrl', 400_000)
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl)
  if (!match || match[2]!.length % 4) throw new TravelError('照片只支持 JPEG、PNG 或 WebP')
  let decoded: string
  try { decoded = atob(match[2]!) } catch { throw new TravelError('照片数据不完整') }
  const valid = match[1] === 'jpeg' ? decoded.startsWith('\xff\xd8\xff')
    : match[1] === 'png' ? decoded.startsWith('\x89PNG\r\n\x1a\n')
      : decoded.startsWith('RIFF') && decoded.slice(8, 12) === 'WEBP'
  if (!valid) throw new TravelError('照片内容与格式不符')
  return { id, caption, dataUrl }
}

function photos(body: Record<string, unknown>): TravelPhoto[] {
  if (!Array.isArray(body.photos) || body.photos.length > 4) throw new TravelError('每次最多保存 4 张照片')
  return uniqueItems(body.photos.map(photo))
}

function placeInput(body: Record<string, unknown>): PlaceInput {
  const input = {
    name: text(body, 'name', 120, true),
    city: text(body, 'city', 120, true),
    visited_on: dateField(body, 'visited_on'),
    note: text(body, 'note', 12_000),
    photos: photos(body),
  }
  if (encoder.encode(JSON.stringify(input)).byteLength > 1_700_000) throw new TravelError('足迹内容过大，请减少照片', 413)
  return input
}

function version(body: Record<string, unknown>): number {
  if (!Number.isSafeInteger(body.version) || (body.version as number) < 1) throw new TravelError('请重新打开后再操作')
  return body.version as number
}

function offset(url: URL): number {
  const offsets = url.searchParams.getAll('offset')
  if (offsets.length > 1) throw new TravelError('分页参数 offset 重复')
  const raw = offsets[0] ?? '0'
  if (!/^\d+$/.test(raw)) throw new TravelError('分页位置不正确')
  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value > 10_000) throw new TravelError('分页已超出范围')
  return value
}

function serializeTrip(row: TripRow, linkedTodos: { item_id: string; todo_id: number }[]) {
  const links = new Map(linkedTodos.map((link) => [link.item_id, link.todo_id]))
  return {
    ...row,
    itinerary: JSON.parse(row.itinerary) as ItineraryItem[],
    checklist: (JSON.parse(row.checklist) as ChecklistItem[]).map((item) => ({ ...item, ...(links.has(item.id) ? { todo_id: links.get(item.id)! } : {}) })),
  }
}

async function serializeTrips(db: D1Database, rows: TripRow[]) {
  if (!rows.length) return []
  const ids = rows.map((row) => row.id)
  const placeholders = ids.map((_, index) => `?${index + 1}`).join(', ')
  const { results } = await db.prepare(
    `SELECT trip_id, item_id, todo_id FROM couple_trip_todos WHERE trip_id IN (${placeholders})`,
  ).bind(...ids).all<{ trip_id: number; item_id: string; todo_id: number }>()
  const linksByTrip = new Map<number, { item_id: string; todo_id: number }[]>()
  for (const link of results ?? []) {
    const links = linksByTrip.get(link.trip_id) ?? []
    links.push(link)
    linksByTrip.set(link.trip_id, links)
  }
  return rows.map((row) => serializeTrip(row, linksByTrip.get(row.id) ?? []))
}

async function serializeTripWithLinks(db: D1Database, row: TripRow) {
  return (await serializeTrips(db, [row]))[0]!
}

function serializePlace(row: PlaceRow) { return { ...row, photos: JSON.parse(row.photos) as TravelPhoto[] } }

export async function receiveCoupleTravel(
  request: Request,
  db: D1Database,
  author: TravelAuthor | null,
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
  const match = /^\/api\/couple\/(trips|places)(?:\/(\d+)(?:\/(todos|journal))?)?$/.exec(url.pathname)
  if (!match) return reply({ error: '找不到这段旅程' }, 404)
  const kind = match[1]!
  const id = match[2] ? Number(match[2]) : null
  const action = match[3]
  if (id !== null && (!Number.isSafeInteger(id) || id < 1)) return reply({ error: '找不到这段旅程' }, 404)
  if (kind === 'places' && action) return reply({ error: '找不到这段旅程' }, 404)
  try {
    if (!id && request.method === 'GET') {
      const start = offset(url)
      if (kind === 'trips') {
        const { results } = await db.prepare('SELECT * FROM couple_trips ORDER BY CASE status WHEN \'planning\' THEN 0 ELSE 1 END, start_date DESC, id DESC LIMIT 21 OFFSET ?1').bind(start).all<TripRow>()
        const trips = await serializeTrips(db, (results ?? []).slice(0, 20))
        return reply({ trips, hasMore: (results?.length ?? 0) > 20 && start + 20 <= 10_000, author })
      }
      const { results } = await db.prepare('SELECT id, name, city, visited_on, note, photo_count, author, version, created_at, updated_at FROM couple_places ORDER BY visited_on DESC, id DESC LIMIT 21 OFFSET ?1').bind(start).all()
      return reply({ places: (results ?? []).slice(0, 20), hasMore: (results?.length ?? 0) > 20 && start + 20 <= 10_000, author })
    }
    if (!id && request.method === 'POST') {
      const now = Date.now()
      if (kind === 'trips') {
        const input = tripInput(await readBody(request))
        if (input.status === 'planning' && await db.prepare('SELECT id FROM couple_trips WHERE status = \'planning\'').first()) throw new TravelError('已经有一个准备中的行程，先完成或删除它吧', 409)
        const row = await db.prepare(`INSERT INTO couple_trips (title,destination,start_date,end_date,status,itinerary,checklist,author,created_at,updated_at,version)
          VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?9,1) RETURNING *`)
          .bind(input.title, input.destination, input.start_date, input.end_date, input.status, JSON.stringify(input.itinerary), JSON.stringify(input.checklist), author, now).first<TripRow>()
        if (!row) throw new Error('Trip insert failed')
        return reply({ trip: await serializeTripWithLinks(db, row) }, 201)
      }
      const input = placeInput(await readBody(request))
      const row = await db.prepare(`INSERT INTO couple_places (name,city,visited_on,note,photos,photo_count,author,created_at,updated_at,version)
        VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?8,1) RETURNING *`)
        .bind(input.name, input.city, input.visited_on, input.note, JSON.stringify(input.photos), input.photos.length, author, now).first<PlaceRow>()
      if (!row) throw new Error('Place insert failed')
      return reply({ place: serializePlace(row) }, 201)
    }
    if (id && kind === 'trips') {
      const current = await db.prepare('SELECT * FROM couple_trips WHERE id = ?1').bind(id).first<TripRow>()
      if (!current) return reply({ error: '这段旅程已经不在了' }, 404)
      if (!action && request.method === 'GET') return reply({ trip: await serializeTripWithLinks(db, current) })
      if (action === 'todos' && request.method === 'POST') {
        const body = await readBody(request)
        const item_id = itemId(body, 'item_id')
        const expected = version(body)
        const item = (JSON.parse(current.checklist) as ChecklistItem[]).find((entry) => entry.id === item_id)
        if (!item) throw new TravelError('准备事项已经不在这个行程中', 404)
        const existing = await db.prepare('SELECT todo_id FROM couple_trip_todos WHERE trip_id = ?1 AND item_id = ?2').bind(id, item_id).first<{ todo_id: number }>()
        if (existing) {
          const updated = await db.prepare('SELECT * FROM couple_trips WHERE id = ?1').bind(id).first<TripRow>()
          if (!updated) return reply({ error: '这段旅程已经不在了' }, 404)
          return reply({ trip: await serializeTripWithLinks(db, updated), todo_id: existing.todo_id, alreadyImported: true })
        }
        if (current.version !== expected) throw new TravelError('行程已有新修改，请重新打开后再操作', 409)
        const operation = crypto.randomUUID()
        const now = Date.now()
        // D1 batch runs these statements in one transaction; changes() scopes the link to this insert.
        await db.batch([
          db.prepare(`INSERT INTO couple_todos(content,done,author,created_at)
            SELECT ?1,0,?2,?3 FROM couple_trips WHERE id=?4 AND version=?5
            AND NOT EXISTS (SELECT 1 FROM couple_trip_todos WHERE trip_id=?4 AND item_id=?6)`)
            .bind(item.content, author, now, id, expected, item_id),
          db.prepare(`INSERT INTO couple_trip_todos(trip_id,item_id,todo_id,author,operation_id)
            SELECT ?1,?2,last_insert_rowid(),?3,?4 WHERE changes()>0`)
            .bind(id, item_id, author, operation),
          db.prepare(`UPDATE couple_trips SET version=version+1,updated_at=?1 WHERE id=?2 AND version=?3
            AND EXISTS(SELECT 1 FROM couple_trip_todos WHERE trip_id=?2 AND item_id=?4 AND operation_id=?5)`)
            .bind(now, id, expected, item_id, operation),
        ])
        const linked = await db.prepare('SELECT todo_id,operation_id FROM couple_trip_todos WHERE trip_id = ?1 AND item_id = ?2').bind(id, item_id).first<{ todo_id: number; operation_id: string }>()
        const updated = await db.prepare('SELECT * FROM couple_trips WHERE id = ?1').bind(id).first<TripRow>()
        if (!linked || !updated) throw new TravelError('行程已有新修改，请重新打开后再操作', 409)
        return reply({ trip: await serializeTripWithLinks(db, updated), todo_id: linked.todo_id, alreadyImported: linked.operation_id !== operation })
      }
      if (action === 'journal' && request.method === 'POST') {
        const body = await readBody(request)
        const expected = version(body)
        if (current.journal_id !== null) return reply({ trip: await serializeTripWithLinks(db, current), journal_id: current.journal_id, alreadyArchived: true })
        if (current.status !== 'completed') throw new TravelError('完成行程后再整理进书架吧', 409)
        if (current.version !== expected) throw new TravelError('行程已有新修改，请重新打开后再操作', 409)
        const book = text(body, 'book', 10)
        if (book !== 'diary' && book !== 'album') throw new TravelError('请选择日记或照片夹')
        const content = text(body, 'content', 12_000)
        const attached = photos(body)
        if (!content && !attached.length) throw new TravelError('写下旅途感想，或夹入一张照片')
        if (encoder.encode(JSON.stringify({ content, photos: attached })).byteLength > 1_700_000) throw new TravelError('这一页内容过大', 413)
        const now = Date.now()
        const result = await db.batch([
          db.prepare(`INSERT INTO nest_journal(book,title,entry_date,mood,content,photos,photo_count,author,created_at,updated_at,version)
            SELECT ?1,title,end_date,'',?2,?3,?4,?5,?6,?6,1 FROM couple_trips
            WHERE id=?7 AND version=?8 AND status='completed' AND journal_id IS NULL`)
            .bind(book, content, JSON.stringify(attached), attached.length, author, now, id, expected),
          db.prepare(`UPDATE couple_trips SET journal_id=last_insert_rowid(),version=version+1,updated_at=?1
            WHERE id=?2 AND version=?3 AND journal_id IS NULL AND changes()>0`)
            .bind(now, id, expected),
        ])
        const updated = await db.prepare('SELECT * FROM couple_trips WHERE id = ?1').bind(id).first<TripRow>()
        if (!updated?.journal_id) throw new TravelError('行程已有新修改，请重新打开后再操作', 409)
        return reply({ trip: await serializeTripWithLinks(db, updated), journal_id: updated.journal_id, alreadyArchived: !result[0]?.meta.changes })
      }
      if (!action && (request.method === 'PUT' || request.method === 'DELETE')) {
        const body = await readBody(request)
        const expected = version(body)
        if (request.method === 'DELETE') {
          if (current.author !== author) throw new TravelError('只能删除自己发起的行程', 403)
          const deleted = await db.prepare('DELETE FROM couple_trips WHERE id=?1 AND author=?2 AND version=?3 RETURNING id').bind(id, author, expected).first()
          return deleted ? reply({ ok: true }) : reply({ error: '行程已有新修改，请重新打开后再操作' }, 409)
        }
        const input = tripInput(body)
        if (input.status === 'planning' && await db.prepare('SELECT id FROM couple_trips WHERE status=\'planning\' AND id<>?1').bind(id).first()) throw new TravelError('已经有一个准备中的行程', 409)
        const row = await db.prepare(`UPDATE couple_trips SET title=?1,destination=?2,start_date=?3,end_date=?4,status=?5,itinerary=?6,checklist=?7,version=version+1,updated_at=?8
          WHERE id=?9 AND version=?10 RETURNING *`)
          .bind(input.title, input.destination, input.start_date, input.end_date, input.status, JSON.stringify(input.itinerary), JSON.stringify(input.checklist), Date.now(), id, expected).first<TripRow>()
        return row ? reply({ trip: await serializeTripWithLinks(db, row) }) : reply({ error: '行程已有新修改，请重新打开后再操作' }, 409)
      }
    }
    if (id && kind === 'places' && !action) {
      const current = await db.prepare('SELECT * FROM couple_places WHERE id=?1').bind(id).first<PlaceRow>()
      if (!current) return reply({ error: '这处足迹已经不在了' }, 404)
      if (request.method === 'GET') return reply({ place: serializePlace(current) })
      if (request.method === 'PUT' || request.method === 'DELETE') {
        if (current.author !== author) throw new TravelError('只能修改和删除自己留下的足迹', 403)
        const body = await readBody(request)
        const expected = version(body)
        if (request.method === 'DELETE') {
          const deleted = await db.prepare('DELETE FROM couple_places WHERE id=?1 AND author=?2 AND version=?3 RETURNING id').bind(id, author, expected).first()
          return deleted ? reply({ ok: true }) : reply({ error: '这处足迹已有新修改，请重新打开后再操作' }, 409)
        }
        const input = placeInput(body)
        const row = await db.prepare(`UPDATE couple_places SET name=?1,city=?2,visited_on=?3,note=?4,photos=?5,photo_count=?6,version=version+1,updated_at=?7
          WHERE id=?8 AND author=?9 AND version=?10 RETURNING *`)
          .bind(input.name, input.city, input.visited_on, input.note, JSON.stringify(input.photos), input.photos.length, Date.now(), id, author, expected).first<PlaceRow>()
        return row ? reply({ place: serializePlace(row) }) : reply({ error: '这处足迹已有新修改，请重新打开后再操作' }, 409)
      }
    }
    const response = reply({ error: '不支持此操作' }, 405)
    response.headers.set('Allow', action ? 'POST' : id ? 'GET, PUT, DELETE' : 'GET, POST')
    return response
  } catch (cause) {
    if (cause instanceof TravelError) return reply({ error: cause.message }, cause.status)
    // Do not include SQL, private text, images or tokens in diagnostics.
    if (cause instanceof Error && /UNIQUE constraint failed: couple_trips\.status/i.test(cause.message)) return reply({ error: '已经有一个准备中的行程', status: 'conflict' }, 409)
    console.error('Couple travel storage unavailable')
    const response = reply({ error: '旅途记录暂时无法连接，请稍后重试' }, 503)
    response.headers.set('Retry-After', '60')
    return response
  }
}
