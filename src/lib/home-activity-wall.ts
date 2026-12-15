import type { PostSummary } from './api'

export interface HomeActivityMoment {
  id: number
  author: string
  content: string
  created_at: number
}

export interface HomeActivityItem {
  kind: 'post' | 'moment'
  /** Stable, source-qualified identifier: `post:${slug}` or `moment:${id}`. */
  key: string
  author: 'tangwz' | 'lixq'
  createdAt: number
  title: string
  text: string
  /** The excerpt is fallback copy. Moments also use the excerpt as their title. */
  placeholder: boolean
  href: string
}

export interface HomeActivityWallFilter {
  kind: 'all' | 'posts' | 'moments'
  author: 'all' | 'tangwz' | 'lixq'
  /** Local publication month (`YYYY-MM`) within the bounded loaded items. */
  month?: string
  /** Exact local publication day, intersected with all other controls. */
  day?: string
  /** Literal search within displayed titles/excerpts only, never the full source payload. */
  query?: string
}

export const HOME_ACTIVITY_POST_LIMIT = 3
export const HOME_ACTIVITY_MOMENT_LIMIT = 2
export const HOME_ACTIVITY_VIEW_LIMIT = 8

export const resolutionRecordLimit = 16
export const resolutionRecordTTL = 30 * 86_400_000
export const resolutionRecordKey = (profile: 'tangwz' | 'lixq') => `tangwz:home-view-resolutions:${profile}:v1`
export interface ViewResolutionRecord {
  at: number
  name: string
  action: 'skip' | 'copy' | 'replace'
  conflict: 'none' | 'id' | 'name' | 'both' | 'multiple'
  result: string
}
export interface ViewResolutionFilter {
  query?: string
  action?: 'all' | ViewResolutionRecord['action']
  conflict?: 'all' | ViewResolutionRecord['conflict']
  period?: 'all' | '7d' | '30d'
}
const validResolutionName = (value: unknown) => typeof value === 'string' && value.length <= 32
  && !/[\u0000-\u001f\u007f\ud800-\udfff]/u.test(value)

/** Read only bounded metadata; view filters and source payloads never enter this log. */
export function readViewResolutions(raw: string | null, profile: 'tangwz' | 'lixq', now: number): ViewResolutionRecord[] {
  if (raw === null) return []
  if (raw.length > 12_000) throw Error('size')
  const data = JSON.parse(raw)
  if (data?.version !== 1 || data.profile !== profile || Object.keys(data).length !== 3
    || !Array.isArray(data.records) || data.records.length > resolutionRecordLimit) throw Error('format')
  const records: ViewResolutionRecord[] = []
  for (const row of data.records) {
    if (!row || Object.keys(row).length !== 5 || !Number.isSafeInteger(row.at) || row.at < 0 || row.at > now
      || !validResolutionName(row.name) || !row.name || !validResolutionName(row.result)
      || !['skip', 'copy', 'replace'].includes(row.action)
      || !['none', 'id', 'name', 'both', 'multiple'].includes(row.conflict)
      || (row.action === 'skip' ? row.result !== '' : !row.result)) throw Error('record')
    if (row.at > now - resolutionRecordTTL) records.push(row)
  }
  return records
}

export function viewResolutionRecords(plan: ReturnType<typeof planActivityViewImport>, now: number): ViewResolutionRecord[] {
  if (plan.error || (!plan.added && !plan.replaced)) return []
  return plan.rows.map(row => {
    const match = row.conflicts[0]
    return {
      at: now, name: row.view.name, action: row.action,
      conflict: row.conflicts.length > 1 ? 'multiple' : !match ? 'none' : match.byId && match.byName ? 'both' : match.byId ? 'id' : 'name',
      result: row.action === 'skip' ? '' : row.result!.name,
    }
  })
}

/** Search the profile's already-loaded, bounded records; never reads activity items or view filters. */
export function filterViewResolutionRecords(records: readonly ViewResolutionRecord[],
  filter: ViewResolutionFilter = {}, now = Date.now()): ViewResolutionRecord[] {
  if (filter.query !== undefined && typeof filter.query !== 'string') return []
  const query = (filter.query ?? '').trim().normalize('NFKC').toLowerCase().replaceAll('ς', 'σ')
  if (query.length > 80 || /[\u0000-\u001f\u007f\ud800-\udfff]/u.test(query) || !Number.isSafeInteger(now) || now < 0) return []
  const action = filter.action ?? 'all'
  const conflict = filter.conflict ?? 'all'
  const period = filter.period ?? 'all'
  if (!['all', 'skip', 'copy', 'replace'].includes(action)
    || !['all', 'none', 'id', 'name', 'both', 'multiple'].includes(conflict)
    || !['all', '7d', '30d'].includes(period)) return []
  const actionLabels = { skip: '跳过', copy: '另存', replace: '替换' }
  const conflictLabels = { none: '无冲突', id: 'ID', name: '名称', both: 'ID 名称均相同', multiple: '多重冲突' }
  const threshold = period === 'all' ? now - resolutionRecordTTL : now - (period === '7d' ? 7 : 30) * 86_400_000
  return records.slice(0, resolutionRecordLimit).filter(record => record.at > now - resolutionRecordTTL
    && record.at >= threshold && (action === 'all' || record.action === action)
    && (conflict === 'all' || record.conflict === conflict)
    && (!query || `${record.at} ${new Date(record.at).toISOString()} ${record.name} ${record.result} ${actionLabels[record.action]} ${conflictLabels[record.conflict]}`
      .normalize('NFKC').toLowerCase().replaceAll('ς', 'σ').includes(query)))
}

type ViewResolutionStorage = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void | boolean
}

export function appendViewResolutions(storage: ViewResolutionStorage, profile: 'tangwz' | 'lixq',
  baseline: string | null, incoming: readonly ViewResolutionRecord[], now: number): boolean {
  const key = resolutionRecordKey(profile)
  const records = [...incoming, ...readViewResolutions(baseline, profile, now)]
    .sort((a, b) => b.at - a.at).slice(0, resolutionRecordLimit)
  const raw = JSON.stringify({ version: 1, profile, records })
  readViewResolutions(raw, profile, now)
  if (storage.getItem(key) !== baseline) return false
  try {
    const result = storage.setItem(key, raw)
    return result !== false
  } catch { return false }
}

/** Export only the already-filtered public preview fields; never include source payloads. */
export function serializeHomeActivityExport(items: readonly HomeActivityItem[]): string {
  return JSON.stringify(items.map(({ kind, author, createdAt, title, text, href }) => ({
    kind, author, createdAt: new Date(createdAt).toISOString(), title, text, href,
  })), null, 2)
}

const TITLE_LIMIT = 120
const TEXT_LIMIT = 280
const SLUG_LIMIT = 200

function isAuthor(value: unknown): value is HomeActivityItem['author'] {
  return value === 'tangwz' || value === 'lixq'
}

function isTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value)
    && value >= 0 && Number.isFinite(new Date(value).getTime())
}

function cleanText(value: unknown, limit: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.replace(/[\t-\r\u0085​⁠﻿]+/g, ' ').replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f\ud800-\udfff؜‎‏‪-‮⁦-⁩­]/gu, '').replace(/ {2,}/g, ' ').trim()
  if (!trimmed) return null
  const chars: string[] = []
  for (const char of trimmed) {
    if (chars.length === limit) return `${chars.join('')}…`
    chars.push(char)
  }
  return chars.join('')
}

function validSlug(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > SLUG_LIMIT
    || value === '.' || value === '..' || value.trim() !== value || /[\u0000-\u001f\u007f]/u.test(value)) return false
  try {
    encodeURIComponent(value)
    return true
  } catch {
    return false
  }
}

/** Normalize only the already-loaded first three posts and first two moments. */
export function buildHomeActivityWall(
  posts: readonly PostSummary[],
  moments: readonly HomeActivityMoment[],
): HomeActivityItem[] {
  const output: Array<{ item: HomeActivityItem; sourceOrder: number }> = []
  const seen = new Set<string>()
  let sourceOrder = 0

  if (Array.isArray(posts)) {
    for (const candidate of posts.slice(0, HOME_ACTIVITY_POST_LIMIT) as readonly unknown[]) {
      const order = sourceOrder++
      if (!candidate || typeof candidate !== 'object') continue
      const post = candidate as Partial<PostSummary>
      if (!validSlug(post.slug) || !isAuthor(post.author) || !isTimestamp(post.created_at)) continue
      const title = cleanText(post.title, TITLE_LIMIT)
      const summary = cleanText(post.summary, TEXT_LIMIT)
      if (!title) continue
      const key = `post:${post.slug}`
      if (seen.has(key)) continue
      seen.add(key)
      output.push({
        sourceOrder: order,
        item: {
          kind: 'post', key, author: post.author, createdAt: post.created_at,
          title, text: summary ?? '本文暂无摘要。', placeholder: summary === null,
          href: `/blog/${encodeURIComponent(post.slug)}`,
        },
      })
    }
  }

  if (Array.isArray(moments)) {
    for (const candidate of moments.slice(0, HOME_ACTIVITY_MOMENT_LIMIT) as readonly unknown[]) {
      const order = sourceOrder++
      if (!candidate || typeof candidate !== 'object') continue
      const moment = candidate as Partial<HomeActivityMoment>
      if (!Number.isSafeInteger(moment.id) || (moment.id as number) <= 0
        || !isAuthor(moment.author) || !isTimestamp(moment.created_at)) continue
      const content = cleanText(moment.content, TEXT_LIMIT)
      const text = content ?? '这条公开动态没有文字；首页不展示照片。'
      const key = `moment:${moment.id}`
      if (seen.has(key)) continue
      seen.add(key)
      output.push({
        sourceOrder: order,
        item: {
          kind: 'moment', key, author: moment.author, createdAt: moment.created_at,
          title: text, text, placeholder: content === null, href: '/love',
        },
      })
    }
  }

  return output
    .sort((a, b) => b.item.createdAt - a.item.createdAt || a.sourceOrder - b.sourceOrder)
    .map(({ item }) => item)
}

function searchText(value: string): string {
  return value.normalize('NFKC').toLowerCase().replaceAll('ς', 'σ').replace(/[\s\u0085]+/gu, ' ').trim()
}

function monthKey(timestamp: number): string | null {
  const date = new Date(timestamp)
  return Number.isFinite(date.getTime())
    ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    : null
}

/** Local day keys share the month control's timezone, including extended years. */
export function homeActivityWallDay(timestamp: number): string | null {
  const month = monthKey(timestamp)
  return month === null ? null : `${month}-${String(new Date(timestamp).getDate()).padStart(2, '0')}`
}

function validDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4,}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/u.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(0)
  date.setFullYear(year!, month! - 1, day!)
  date.setHours(12, 0, 0, 0)
  return homeActivityWallDay(date.getTime()) === value
}

export interface ActivityView extends Required<HomeActivityWallFilter> {
  order: 'newest' | 'oldest'
}
export interface SavedActivityView extends ActivityView {
  id: string
  name: string
  isDefault?: true
}

// Whitelist the same six controls for both sources. Never spread stored metadata into a link.
function activityView(input: Partial<ActivityView>): ActivityView | null {
  const { kind, author, order, month, day, query } = input
  if (kind !== 'all' && kind !== 'posts' && kind !== 'moments') return null
  if (author !== 'all' && author !== 'tangwz' && author !== 'lixq') return null
  if (order !== 'newest' && order !== 'oldest') return null
  if (typeof month !== 'string' || month.length > 9 || (month !== 'all' && !validDay(`${month}-01`))) return null
  if (typeof day !== 'string' || day.length > 12 || (day !== 'all' && (!validDay(day)
    || (month !== 'all' && !day.startsWith(`${month}-`))))) return null
  if (typeof query !== 'string' || query.length > 120 || /[\u0000-\u001f\u007f\ud800-\udfff]/u.test(query)) return null
  return { kind, author, order, month, day, query }
}

export function readActivityViews(raw: string | null): SavedActivityView[] {
  if (!raw || raw.length > 16_000) return []
  let list: unknown
  try { list = JSON.parse(raw) } catch { return [] }
  if (!Array.isArray(list)) return []
  const views: SavedActivityView[] = []
  for (const item of list.slice(0, HOME_ACTIVITY_VIEW_LIMIT)) {
    if (!item || typeof item.id !== 'string' || !item.id || item.id.length > 80
      || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 32
      || [item.id, item.name].some(value => /[\u0000-\u001f\u007f\ud800-\udfff]/u.test(value))
      || views.some(view => view.id === item.id)) continue
    const controls = activityView(item)
    if (!controls) continue
    const view: SavedActivityView = { ...controls, id: item.id, name: item.name }
    if (item.isDefault === true && !views.some(row => row.isDefault)) view.isDefault = true
    views.push(view)
  }
  return views
}

const activityViewsFormat = 'tangwz-home-activity-views'
export type ActivityViewImportAction = 'skip' | 'copy' | 'replace'

/** Separate from result exports and share links: only eight named local controls. */
export function encodeActivityViews(profile: 'tangwz' | 'lixq', views: readonly SavedActivityView[]): string {
  const rows = readActivityViews(JSON.stringify(views))
  if (views.length > HOME_ACTIVITY_VIEW_LIMIT || rows.length !== views.length) throw new Error('invalid views')
  return JSON.stringify({ format: activityViewsFormat, version: 1, profile, views: rows }, null, 2)
}

export function decodeActivityViews(raw: string, profile: 'tangwz' | 'lixq'): SavedActivityView[] {
  if (raw.length > 16_000 || /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u.test(raw)) throw new Error('file too large')
  const data = JSON.parse(raw)
  if (!data || data.format !== activityViewsFormat || data.version !== 1 || data.profile !== profile
    || !Array.isArray(data.views) || data.views.length > HOME_ACTIVITY_VIEW_LIMIT) throw new Error('invalid view file')
  const views = readActivityViews(JSON.stringify(data.views))
  if (views.length !== data.views.length
    || data.views.filter((row: SavedActivityView) => row?.isDefault === true).length > 1) throw new Error('invalid views')
  return views
}

function activityViewMatches(current: readonly SavedActivityView[], incoming: SavedActivityView) {
  const name = searchText(incoming.name)
  return current.map(target => ({ target, byId: target.id === incoming.id, byName: searchText(target.name) === name }))
    .filter(match => match.byId || match.byName)
}

export function activityViewConflicts(current: readonly SavedActivityView[], incoming: SavedActivityView): SavedActivityView[] {
  return activityViewMatches(current, incoming).map(match => match.target)
}

/** Batch choices are only draft edits. A replacement must have one original target,
 * and no other incoming replacement may claim that target in the resulting plan. */
export function batchActivityViewActions(
  current: readonly SavedActivityView[], incoming: readonly SavedActivityView[],
  actions: Readonly<Record<string, ActivityViewImportAction>>, selected: ReadonlySet<string>,
  action: ActivityViewImportAction,
) {
  const next: Record<string, ActivityViewImportAction> = { ...actions }
  let changed = 0
  let blocked = 0
  if (!['skip', 'copy', 'replace'].includes(action)) return { actions: next, changed, blocked: selected.size }
  const matches = new Map(incoming.map(view => [view.id, activityViewMatches(current, view)]))
  const claimants = new Map<string, number>()
  if (action === 'replace') {
    for (const view of incoming) {
      const targets = matches.get(view.id)!
      const claimsTarget = selected.has(view.id) ? action === 'replace' : actions[view.id] === 'replace'
      if (targets.length !== 1 || !claimsTarget) continue
      const target = targets[0]!.target
      claimants.set(target.id, (claimants.get(target.id) ?? 0) + 1)
    }
  }
  for (const view of incoming) {
    if (!selected.has(view.id)) continue
    const targets = matches.get(view.id)!
    if (action === 'replace' && (targets.length !== 1 || claimants.get(targets[0]!.target.id) !== 1)) {
      blocked++
      continue
    }
    if (next[view.id] !== action) { next[view.id] = action; changed++ }
  }
  return { actions: next, changed, blocked }
}

interface ActivityViewImportRow {
  view: SavedActivityView
  action: ActivityViewImportAction
  conflicts: ReturnType<typeof activityViewMatches>
  result?: SavedActivityView
}

export function planActivityViewImport(
  current: readonly SavedActivityView[], incoming: readonly SavedActivityView[],
  actions: Readonly<Record<string, ActivityViewImportAction>>,
) {
  const original = readActivityViews(JSON.stringify(current))
  const sources = readActivityViews(JSON.stringify(incoming))
  // Count all choices, even if an early row prevents the combination from being saved.
  const rows: ActivityViewImportRow[] = sources.map(view => ({
    view, action: Object.hasOwn(actions, view.id) ? actions[view.id] : 'skip',
    conflicts: activityViewMatches(original, view),
  }))
  const added = rows.filter(row => row.action === 'copy').length
  const plan = {
    rows, views: original, added, replaced: rows.filter(row => row.action === 'replace').length,
    skipped: rows.filter(row => row.action === 'skip').length,
    remaining: HOME_ACTIVITY_VIEW_LIMIT - original.length - added, error: '',
  }
  if (original.length !== current.length || sources.length !== incoming.length) {
    return { ...plan, error: '视图数据无效，请重新预览。' }
  }

  // Match only the original snapshot. Allocate copy names in file order against the working set.
  const views = [...original]
  const replacedTargets = new Set<string>()
  const errors: string[] = []
  for (const row of rows) {
    const { view, action, conflicts } = row
    if (action === 'skip') continue
    const next = { ...view }
    delete next.isDefault
    if (action === 'replace') {
      if (conflicts.length !== 1) {
        errors.push(`「${view.name}」没有唯一的本机替换目标，请另存或跳过。`)
        continue
      }
      const { target } = conflicts[0]!
      next.id = target.id
      if (target.isDefault) next.isDefault = true
      row.result = next // Show the proposed output even if another row makes the combination invalid.
      if (replacedTargets.has(target.id)) {
        errors.push(`多项同时替换本机视图「${target.name}」，请只保留一项替换，其余另存或跳过。`)
        continue
      }
      if (views.some(item => item.id !== target.id && searchText(item.name) === searchText(view.name))) {
        errors.push(`替换后的名称「${view.name}」与其他合并项冲突，请另存或跳过。`)
        continue
      }
      replacedTargets.add(target.id)
      views[original.indexOf(target)] = next
    } else if (action === 'copy') {
      for (let suffix = 1; views.some(item => item.id === next.id); suffix++) {
        next.id = `${view.id.slice(0, 65).replace(/[\ud800-\udbff]$/u, '')}-import-${suffix}`
      }
      for (let suffix = 1; views.some(item => searchText(item.name) === searchText(next.name)); suffix++) {
        const ending = `（导入 ${suffix}）`
        next.name = view.name.slice(0, 32 - ending.length).replace(/[\ud800-\udbff]$/u, '') + ending
      }
      row.result = next
      views.push(next)
    } else errors.push('请选择有效的合并方式。')
  }
  if (plan.remaining < 0) errors.push('合并后超过 8 个视图，请减少另存项；不会自动删除已有视图。')
  return { ...plan, views, error: errors[0] ?? '' }
}

const activityViewPrefix = '#wall-v1='
function base64UrlEncode(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '')
}
function base64UrlDecode(text: string): string {
  if (!/^[\w-]*$/u.test(text) || text.length > 1400) throw new Error('invalid view link')
  const base64 = text.replace(/-/gu, '+').replace(/_/gu, '/') + '='.repeat((4 - text.length % 4) % 4)
  const binary = atob(base64)
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0))
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
}
/** Base64url avoids Vue Router's reserved-character and percent-decoding of hashes. */
export function activityViewPath(profile: 'lixq' | 'tangwz', view: ActivityView): string {
  const controls = activityView(view)
  if (!controls) return ''
  const { kind, author, order, month, day, query } = controls
  const payload = base64UrlEncode(JSON.stringify([profile, kind, author, order, month, day, query]))
  return payload.length <= 1400 ? `/${profile}${activityViewPrefix}${payload}` : ''
}

export function readSharedActivityView(profile: 'lixq' | 'tangwz', hash: string): ActivityView | null {
  if (!hash.startsWith(activityViewPrefix) || hash.length > 1410) return null
  try {
    const row = JSON.parse(base64UrlDecode(hash.slice(activityViewPrefix.length)))
    if (!Array.isArray(row) || row.length !== 7 || row[0] !== profile) return null
    const [, kind, author, order, month, day, query] = row
    return activityView({ kind, author, order, month, day, query })
  } catch { return null }
}

/** Distinct local publication months represented by the already-loaded items. */
export function homeActivityWallMonths(items: readonly HomeActivityItem[]): string[] {
  return Array.isArray(items)
    ? [...new Set(items.map(item => monthKey(item.createdAt)).filter((month): month is string => month !== null))].sort((a, b) => Number(b.replace('-', '')) - Number(a.replace('-', '')))
    : []
}

/** Apply local controls to normalized display items without mutating or fetching sources. */
export function filterHomeActivityWall(
  items: readonly HomeActivityItem[],
  filter: HomeActivityWallFilter,
): HomeActivityItem[] {
  if (!Array.isArray(items)) return []
  const validKind = filter?.kind === 'all' || filter?.kind === 'posts' || filter?.kind === 'moments'
  const validAuthor = filter?.author === 'all' || filter?.author === 'tangwz' || filter?.author === 'lixq'
  if (!validKind || !validAuthor || (filter.query !== undefined && typeof filter.query !== 'string')
    || (filter.month !== undefined && (typeof filter.month !== 'string' || !/^\d{4,}-(0[1-9]|1[0-2])$/u.test(filter.month)))) return []
  if (/[\ud800-\udfff]/u.test(filter.query ?? '')) return []
  if (filter.day !== undefined && !validDay(filter.day)) return []
  const query = searchText(filter.query ?? '')
  return items.filter(item => (filter.kind === 'all' || item.kind === (filter.kind === 'posts' ? 'post' : 'moment'))
    && (filter.author === 'all' || item.author === filter.author)
    && (filter.month === undefined || monthKey(item.createdAt) === filter.month)
    && (filter.day === undefined || homeActivityWallDay(item.createdAt) === filter.day)
    && (!query || (item.kind === 'post' && searchText(item.title).includes(query))
      || (!item.placeholder && searchText(item.text).includes(query))))
}

/** Replacement counts: retain every constraint except the facet being explored.
 * Call only with buildHomeActivityWall's bounded, identity-deduplicated display items.
 * Equal excerpts across different public identities are not evidence of duplicate records.
 */
export function homeActivityWallFacets(items: readonly HomeActivityItem[], filter: HomeActivityWallFilter) {
  const count = (replacement: Partial<HomeActivityWallFilter>) => filterHomeActivityWall(items, { ...filter, ...replacement }).length
  const days = new Map<string, { value: string; count: number; posts: number; moments: number; timestamp: number }>()
  for (const item of filterHomeActivityWall(items, { ...filter, day: undefined })) {
    const value = homeActivityWallDay(item.createdAt)
    if (value === null) continue
    let day = days.get(value)
    if (!day) {
      day = { value, count: 0, posts: 0, moments: 0, timestamp: item.createdAt }
      days.set(value, day)
    }
    day.count += 1
    day[item.kind === 'post' ? 'posts' : 'moments'] += 1
  }
  return {
    kinds: { all: count({ kind: 'all' }), posts: count({ kind: 'posts' }), moments: count({ kind: 'moments' }) },
    authors: { all: count({ author: 'all' }), tangwz: count({ author: 'tangwz' }), lixq: count({ author: 'lixq' }) },
    days: [...days.values()].sort((a, b) => b.timestamp - a.timestamp).map(({ timestamp: _timestamp, ...day }) => day),
  }
}
