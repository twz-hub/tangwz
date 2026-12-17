import {
  extractTimelineHighlightTags,
  filterMilestones,
  getTimelinePeriods,
  type TimelineCategory,
  type TimelineMilestone,
  type TimelineSortOrder,
  type TimelineViewMode,
} from './aboutTimeline.ts'

export const ABOUT_TIMELINE_SHARE_QUERY = 'timelineView'
export const ABOUT_TIMELINE_SHARE_VERSION = 1
export const ABOUT_TIMELINE_SHARE_MAX_TOKEN_CHARS = 1_536
export const ABOUT_TIMELINE_SHARE_MAX_PAYLOAD_BYTES = 1_024
export const ABOUT_TIMELINE_SHARE_MAX_URL_CHARS = 4_096

export interface AboutTimelineShareState {
  category: TimelineCategory
  period: string
  highlightTag: string
  sortOrder: TimelineSortOrder
  onlyMajor: boolean
  viewMode: TimelineViewMode
  selectedMilestoneId: string
  compareLeftId: string
  compareRightId: string
}

export type AboutTimelineShareFailure =
  | 'missing'
  | 'duplicate'
  | 'too-large'
  | 'malformed'
  | 'unsupported-version'
  | 'invalid-state'
  | 'unknown-reference'
  | 'non-canonical'

export type AboutTimelineShareDecodeResult =
  | { ok: true; state: AboutTimelineShareState }
  | { ok: false; reason: AboutTimelineShareFailure }

interface AboutTimelineSharePayload {
  version: typeof ABOUT_TIMELINE_SHARE_VERSION
  state: AboutTimelineShareState
}

const categories: readonly TimelineCategory[] = ['全部', '里程碑', '功能', '工程']
const sortOrders: readonly TimelineSortOrder[] = ['asc', 'desc']
const viewModes: readonly TimelineViewMode[] = ['timeline', 'phases', 'compare']
const safeEntrySources = new Set(['about', 'footer', 'hub', 'home'])
const allowedCampaigns = new Set(['site-about-share', 'site-navigation'])
const stateKeys = [
  'category',
  'period',
  'highlightTag',
  'sortOrder',
  'onlyMajor',
  'viewMode',
  'selectedMilestoneId',
  'compareLeftId',
  'compareRightId',
] as const

function utf8Bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text)
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index]!)
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function decodeBase64Url(token: string): Uint8Array | null {
  if (!token || !/^[A-Za-z0-9_-]+$/.test(token)) return null
  const base64 = token.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
  try {
    const binary = atob(padded)
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index)
    }
    return bytes
  } catch {
    return null
  }
}

function hasExactKeys(value: unknown, expected: readonly string[]): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const keys = Object.keys(value)
  return keys.length === expected.length && expected.every((key) => Object.hasOwn(value, key))
}

function isTimelineShareState(
  value: unknown,
  milestones: readonly TimelineMilestone[],
): value is AboutTimelineShareState {
  if (!hasExactKeys(value, stateKeys)) return false
  if (!categories.includes(value.category as TimelineCategory)) return false
  if (!sortOrders.includes(value.sortOrder as TimelineSortOrder)) return false
  if (!viewModes.includes(value.viewMode as TimelineViewMode)) return false
  if (typeof value.onlyMajor !== 'boolean') return false
  if (typeof value.period !== 'string' || typeof value.highlightTag !== 'string') return false
  if (
    typeof value.selectedMilestoneId !== 'string' ||
    typeof value.compareLeftId !== 'string' ||
    typeof value.compareRightId !== 'string'
  ) {
    return false
  }

  const periods = getTimelinePeriods(milestones)
  const tags = extractTimelineHighlightTags(milestones).slice(0, 8).map((entry) => entry.tag)
  if (!periods.includes(value.period)) return false
  if (value.highlightTag !== '全部' && !tags.includes(value.highlightTag)) return false
  if (value.period.length > 24 || value.highlightTag.length > 60) return false

  const ids = new Set(milestones.map((milestone) => milestone.id))
  if (
    !ids.has(value.selectedMilestoneId) ||
    !ids.has(value.compareLeftId) ||
    !ids.has(value.compareRightId)
  ) {
    return false
  }
  const visibleIds = new Set(
    filterMilestones(milestones, {
      category: value.category as TimelineCategory,
      period: value.period,
      highlightTag: value.highlightTag,
      sortOrder: value.sortOrder as TimelineSortOrder,
      onlyMajor: value.onlyMajor,
    }).map((milestone) => milestone.id),
  )
  return visibleIds.has(value.selectedMilestoneId)
}

function serializePayload(state: AboutTimelineShareState): string {
  const canonicalState: AboutTimelineShareState = {
    category: state.category,
    period: state.period,
    highlightTag: state.highlightTag,
    sortOrder: state.sortOrder,
    onlyMajor: state.onlyMajor,
    viewMode: state.viewMode,
    selectedMilestoneId: state.selectedMilestoneId,
    compareLeftId: state.compareLeftId,
    compareRightId: state.compareRightId,
  }
  const payload: AboutTimelineSharePayload = {
    version: ABOUT_TIMELINE_SHARE_VERSION,
    state: canonicalState,
  }
  return JSON.stringify(payload)
}

export function encodeAboutTimelineShareState(
  state: AboutTimelineShareState,
  milestones: readonly TimelineMilestone[],
): string | null {
  if (!isTimelineShareState(state, milestones)) return null
  const bytes = utf8Bytes(serializePayload(state))
  if (bytes.byteLength > ABOUT_TIMELINE_SHARE_MAX_PAYLOAD_BYTES) return null
  const token = encodeBase64Url(bytes)
  return token.length <= ABOUT_TIMELINE_SHARE_MAX_TOKEN_CHARS ? token : null
}

export function decodeAboutTimelineShareToken(
  token: string,
  milestones: readonly TimelineMilestone[],
): AboutTimelineShareDecodeResult {
  if (typeof token !== 'string' || token.length === 0) return { ok: false, reason: 'missing' }
  if (token.length > ABOUT_TIMELINE_SHARE_MAX_TOKEN_CHARS) return { ok: false, reason: 'too-large' }

  const bytes = decodeBase64Url(token)
  if (!bytes) return { ok: false, reason: 'malformed' }
  if (bytes.byteLength > ABOUT_TIMELINE_SHARE_MAX_PAYLOAD_BYTES) {
    return { ok: false, reason: 'too-large' }
  }
  if (encodeBase64Url(bytes) !== token) return { ok: false, reason: 'non-canonical' }

  let text: string
  let parsed: unknown
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    parsed = JSON.parse(text)
  } catch {
    return { ok: false, reason: 'malformed' }
  }
  if (!hasExactKeys(parsed, ['version', 'state'])) return { ok: false, reason: 'invalid-state' }
  if (parsed.version !== ABOUT_TIMELINE_SHARE_VERSION) {
    return { ok: false, reason: 'unsupported-version' }
  }
  if (!isTimelineShareState(parsed.state, milestones)) {
    const state = parsed.state
    if (
      hasExactKeys(state, stateKeys) &&
      ['selectedMilestoneId', 'compareLeftId', 'compareRightId'].some((key) =>
        typeof state[key] === 'string' && !milestones.some((milestone) => milestone.id === state[key]),
      )
    ) {
      return { ok: false, reason: 'unknown-reference' }
    }
    return { ok: false, reason: 'invalid-state' }
  }
  if (serializePayload(parsed.state) !== text) return { ok: false, reason: 'non-canonical' }
  return { ok: true, state: parsed.state }
}

export function readAboutTimelineShareQuery(
  search: string,
  milestones: readonly TimelineMilestone[],
): AboutTimelineShareDecodeResult {
  if (typeof search !== 'string') return { ok: false, reason: 'malformed' }
  if (search.length > ABOUT_TIMELINE_SHARE_MAX_URL_CHARS) return { ok: false, reason: 'too-large' }
  let params: URLSearchParams
  try {
    params = new URLSearchParams(search)
  } catch {
    return { ok: false, reason: 'malformed' }
  }
  const tokens = params.getAll(ABOUT_TIMELINE_SHARE_QUERY)
  if (tokens.length === 0) return { ok: false, reason: 'missing' }
  if (tokens.length !== 1) return { ok: false, reason: 'duplicate' }
  return decodeAboutTimelineShareToken(tokens[0]!, milestones)
}

export function buildAboutTimelineShareUrl(
  currentHref: string,
  state: AboutTimelineShareState,
  milestones: readonly TimelineMilestone[],
): string | null {
  const token = encodeAboutTimelineShareState(state, milestones)
  if (!token) return null
  try {
    const current = new URL(currentHref)
    if (current.protocol !== 'https:' && current.protocol !== 'http:') return null
    if (current.pathname !== '/about' || current.username || current.password) return null
    const url = new URL(current.origin + current.pathname)
    const sources = current.searchParams.getAll('from')
    const campaigns = current.searchParams.getAll('campaign')
    const from = sources.length === 1 ? sources[0] : undefined
    const campaign = campaigns.length === 1 ? campaigns[0] : undefined
    if (from && safeEntrySources.has(from)) url.searchParams.set('from', from)
    if (campaign && allowedCampaigns.has(campaign)) url.searchParams.set('campaign', campaign)
    url.searchParams.set(ABOUT_TIMELINE_SHARE_QUERY, token)
    const result = url.toString()
    return result.length <= ABOUT_TIMELINE_SHARE_MAX_URL_CHARS ? result : null
  } catch {
    return null
  }
}

export function validateAboutTimelineShareState(
  value: unknown,
  milestones: readonly TimelineMilestone[],
): value is AboutTimelineShareState {
  return isTimelineShareState(value, milestones)
}

export function describeAboutTimelineShareState(
  state: AboutTimelineShareState,
  milestones: readonly TimelineMilestone[],
): string[] {
  if (!isTimelineShareState(state, milestones)) return ['链接状态已失效，未应用任何更改。']
  const selected = milestones.find((milestone) => milestone.id === state.selectedMilestoneId)
  const compareLeft = milestones.find((milestone) => milestone.id === state.compareLeftId)
  const compareRight = milestones.find((milestone) => milestone.id === state.compareRightId)
  const filtered = filterMilestones(milestones, {
    category: state.category,
    period: state.period,
    highlightTag: state.highlightTag,
    sortOrder: state.sortOrder,
    onlyMajor: state.onlyMajor,
  })
  const items = [
    `分类：${state.category}`,
    `时段：${state.period === '全部' ? '全部时段' : state.period}`,
    `亮点标签：${state.highlightTag === '全部' ? '全部标签' : state.highlightTag}`,
    `排序：${state.sortOrder === 'asc' ? '正序' : '倒序'}`,
    `核心节点：${state.onlyMajor ? '仅显示' : '显示全部'}`,
    `视图：${state.viewMode === 'timeline' ? '纵轴视图' : state.viewMode === 'phases' ? '阶段矩阵' : '双节点对比'}`,
    `匹配节点：${filtered.length} 项`,
  ]
  if (selected) items.push(`选中节点：${selected.title}`)
  if (compareLeft && compareRight) items.push(`对比节点：${compareLeft.title} → ${compareRight.title}`)
  return items
}

export function removeAboutTimelineShareQuery(currentHref: string): string | null {
  try {
    const url = new URL(currentHref)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    url.searchParams.delete(ABOUT_TIMELINE_SHARE_QUERY)
    return url.toString()
  } catch {
    return null
  }
}

export function describeAboutTimelineShareFailure(reason: AboutTimelineShareFailure): string {
  switch (reason) {
    case 'missing':
      return '没有待应用的时间线链接。'
    case 'duplicate':
      return '链接包含重复的视图参数，无法安全预览。'
    case 'too-large':
      return '视图参数超出允许长度，已拒绝读取。'
    case 'malformed':
      return '链接内容无法解析，请确认链接完整。'
    case 'unsupported-version':
      return '此链接使用了当前页面不支持的版本。'
    case 'unknown-reference':
      return '链接引用的里程碑已不存在，未应用任何设置。'
    case 'non-canonical':
      return '链接参数不是受支持的标准格式，已拒绝应用。'
    case 'invalid-state':
      return '链接包含无效筛选条件，未应用任何设置。'
  }
}
