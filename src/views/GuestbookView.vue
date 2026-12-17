<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import BackTop from '@/components/BackTop.vue'
import DatePicker from '@/components/DatePicker.vue'
import EmptyState from '@/components/EmptyState.vue'
import PageNav from '@/components/PageNav.vue'
import PageFooter from '@/components/PageFooter.vue'
import { usePausableInterval } from '@/composables/usePausableInterval'
import { fetchGuestbook, postGuestbook, type GuestbookMessage } from '@/lib/api'
import type {
  GuestbookReactionEntry as ReactionEntry,
  GuestbookReactionMap as ReactionMap,
  HotTimeRange,
} from '@/lib/guestbook-hot'
import {
  applyGuestbookFilters,
  countUnreadGuestbookReplies,
  filterFeaturedMessages,
  getRepliesFor,
  groupGuestbookReplies,
  markAllGuestbookRepliesRead,
  toggleFeaturedMessage,
  type GuestbookFilterMode,
} from '@/lib/guestbook-replies'
import {
  filterGuestbookThreads,
  resolveGuestbookLocalDateRange,
  selectVisibleGuestbookThreads,
  type GuestbookReplyFacet,
  type GuestbookSearchScope,
} from '@/lib/guestbook-filters'
import {
  MODERATION_HIDE_WALL_STORAGE_KEY,
  MODERATION_STATE_STORAGE_KEY,
  filterModeratedMessages,
  type ModerationStateMap,
} from '@/lib/guestbook-moderation'
import {
  GUESTBOOK_STICKERS_V2,
  REACTION_PALETTE_V2 as REACTION_EMOJIS,
  parseGuestbookStickers as parseMessageParts,
  recordRecentSticker,
} from '@/lib/guestbook-stickers'
import { safeStorage } from '@/utils'

const GuestbookHotBoard = defineAsyncComponent(() => import('@/components/guestbook/asyncPanels').then((m) => m.GuestbookHotBoard))
const route = useRoute()
const linkagePlace = computed(() => typeof route.query.place === 'string' ? route.query.place.trim() : '')
const linkageDate = computed(() => typeof route.query.date === 'string' ? route.query.date.trim() : '')
const linkageHighlight = computed(() => typeof route.query.highlight === 'string' ? route.query.highlight.trim() : '')
const linkageDismissed = ref(false)
const hasLinkageQuery = computed(() => Boolean(linkagePlace.value || linkageDate.value || linkageHighlight.value))
const linkageSummary = computed(() => {
  const parts: string[] = []
  if (linkagePlace.value) parts.push(`地点「${linkagePlace.value}」`)
  if (linkageDate.value) parts.push(`日期「${linkageDate.value}」`)
  if (linkageHighlight.value) parts.push(`关键词「${linkageHighlight.value}」`)
  return parts.join(' · ')
})
function isGuestbookLinkageMatch(message: { id?: string | number; nickname?: string; content?: string; created_at?: string | number }): boolean {
  if (!hasLinkageQuery.value || linkageDismissed.value) return false
  const p = linkagePlace.value.toLowerCase()
  const d = linkageDate.value.toLowerCase()
  const h = linkageHighlight.value.toLowerCase()
  const nick = (message.nickname || '').toLowerCase()
  const content = (message.content || '').toLowerCase()
  const created = String(message.created_at || '').toLowerCase()
  const id = String(message.id ?? '').toLowerCase()
  return Boolean(
    (p && content.includes(p))
    || (d && created.includes(d))
    || (h && (id === h || nick.includes(h) || content.includes(h)))
  )
}
watch([linkagePlace, linkageDate, linkageHighlight], () => { linkageDismissed.value = false })

const GuestbookModerationPanel = defineAsyncComponent(() => import('@/components/guestbook/asyncPanels').then((m) => m.GuestbookModerationPanel))
const GuestbookThreadNode = defineAsyncComponent(() => import('@/components/guestbook/asyncPanels').then((m) => m.GuestbookThreadNode))
const GuestbookStickerPopover = defineAsyncComponent(() => import('@/components/guestbook/asyncPanels').then((m) => m.GuestbookStickerPopover))

const AVATAR_TONES = [
  'linear-gradient(135deg, #818cf8, #6366f1)',
  'linear-gradient(135deg, #f472b6, #ec4899)',
  'linear-gradient(135deg, #38bdf8, #0284c7)',
  'linear-gradient(135deg, #34d399, #059669)',
  'linear-gradient(135deg, #fbbf24, #d97706)',
  'linear-gradient(135deg, #c084fc, #9333ea)',
]

function avatarTone(name: string): string {
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0
  return AVATAR_TONES[hash % AVATAR_TONES.length]!
}

function avatarInitial(name: string): string {
  const ch = Array.from(name.trim())[0]
  return ch ? ch.toUpperCase() : '匿'
}

const GUESTBOOK_STICKERS = GUESTBOOK_STICKERS_V2.slice(0, 6)
const RECENT_STICKERS_KEY = 'tangwz:gb-recent-stickers'
const stickerPanelOpen = ref(false)
const recentStickers = ref<string[]>((() => {
  try {
    const parsed = JSON.parse(safeStorage.get(RECENT_STICKERS_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch { return [] }
})())

function insertSticker(token: string): void {
  const cur = content.value
  const prefix = cur && !/\s$/.test(cur) ? ' ' : ''
  const next = `${cur}${prefix}${token} `
  if (next.length <= 500) {
    content.value = next
    recentStickers.value = recordRecentSticker(recentStickers.value, token)
    safeStorage.set(RECENT_STICKERS_KEY, JSON.stringify(recentStickers.value))
  }
  composerInput.value?.focus()
}
const REACTIONS_KEY = 'tangwz:guestbook-reactions'
const PINS_KEY = 'tangwz:guestbook-pins'
const FEATURED_KEY = 'tangwz:guestbook-featured'
const REPLY_NOTIFY_KEY = 'tangwz:guestbook-reply-notify'
const REPLY_READ_IDS_KEY = 'tangwz:guestbook-reply-read-ids'
const EXPANDED_THREADS_KEY = 'tangwz:guestbook-expanded-threads'
const SEARCH_HISTORY_KEY = 'tangwz:guestbook-search-history'
const MAX_SEARCH_HISTORY = 6

function loadSearchHistory(): string[] {
  try {
    const raw = safeStorage.get(SEARCH_HISTORY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, MAX_SEARCH_HISTORY)
      : []
  } catch {
    return []
  }
}

const searchHistory = ref<string[]>(loadSearchHistory())
const activeMatchIndex = ref(0)

function saveSearchHistory(items: string[]): void {
  safeStorage.set(SEARCH_HISTORY_KEY, JSON.stringify(items.slice(0, MAX_SEARCH_HISTORY)))
}

function recordSearchHistory(term: string): void {
  const clean = term.trim()
  if (!clean) return
  const next = [clean, ...searchHistory.value.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, MAX_SEARCH_HISTORY)
  searchHistory.value = next
  saveSearchHistory(next)
}

function removeSearchHistoryItem(term: string): void {
  const next = searchHistory.value.filter((x) => x !== term)
  searchHistory.value = next
  saveSearchHistory(next)
}

function clearSearchHistory(): void {
  searchHistory.value = []
  saveSearchHistory([])
}

function splitSearchHighlight(text: string, query: string): Array<{ text: string; hit: boolean }> {
  const q = query.trim()
  if (!q || !text) return [{ text, hit: false }]
  const lowerText = text.toLowerCase()
  const lowerQ = q.toLowerCase()
  const parts: Array<{ text: string; hit: boolean }> = []
  let cursor = 0
  while (cursor < text.length) {
    const idx = lowerText.indexOf(lowerQ, cursor)
    if (idx === -1) {
      parts.push({ text: text.slice(cursor), hit: false })
      break
    }
    if (idx > cursor) parts.push({ text: text.slice(cursor, idx), hit: false })
    parts.push({ text: text.slice(idx, idx + q.length), hit: true })
    cursor = idx + q.length
  }
  return parts
}

function jumpToNextMatch(): void {
  if (!filteredMessages.value.length) return
  const idx = activeMatchIndex.value % filteredMessages.value.length
  const target = filteredMessages.value[idx]
  activeMatchIndex.value = (idx + 1) % filteredMessages.value.length
  if (!target || typeof document === 'undefined') return
  const el = document.querySelector(`[data-message-id="${target.id}"]`)
  if (el && typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
}

function loadExpandedThreadIds(): number[] {
  try {
    const raw = safeStorage.get(EXPANDED_THREADS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter((id): id is number => typeof id === 'number') : []
  } catch {
    return []
  }
}

function saveExpandedThreadIds(ids: Set<number>): void {
  safeStorage.set(EXPANDED_THREADS_KEY, JSON.stringify(Array.from(ids)))
}

function loadReactions(): ReactionMap {
  try {
    const raw = safeStorage.get(REACTIONS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as ReactionMap) : {}
  } catch {
    return {}
  }
}

function loadPins(): number[] {
  try {
    const raw = safeStorage.get(PINS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter((id): id is number => typeof id === 'number') : []
  } catch {
    return []
  }
}

const reactions = ref<ReactionMap>(loadReactions())
const pinnedIds = ref<number[]>(loadPins())
const expandedThreadIds = ref<Set<number>>(new Set(loadExpandedThreadIds()))

function loadModerationMap(): ModerationStateMap {
  try {
    const raw = safeStorage.get(MODERATION_STATE_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as ModerationStateMap) : {}
  } catch {
    return {}
  }
}

const moderationMap = ref<ModerationStateMap>(loadModerationMap())
const hideFlaggedOnWall = ref<boolean>(safeStorage.get(MODERATION_HIDE_WALL_STORAGE_KEY) !== '0')

function updateModerationMap(next: ModerationStateMap): void {
  moderationMap.value = next
  safeStorage.set(MODERATION_STATE_STORAGE_KEY, JSON.stringify(next))
}

function updateHideFlagged(val: boolean): void {
  hideFlaggedOnWall.value = val
  safeStorage.set(MODERATION_HIDE_WALL_STORAGE_KEY, val ? '1' : '0')
}

function onModeratedDeleted(ids: number[]): void {
  const idSet = new Set(ids)
  messages.value = messages.value.filter((m) => !idSet.has(m.id))
}

function isPinned(id: number): boolean {
  return pinnedIds.value.includes(id)
}

function togglePin(id: number): void {
  if (isPinned(id)) {
    pinnedIds.value = pinnedIds.value.filter((item) => item !== id)
  } else {
    pinnedIds.value = [id, ...pinnedIds.value]
  }
  safeStorage.set(PINS_KEY, JSON.stringify(pinnedIds.value))
}

function getReaction(messageId: number, emoji: string): ReactionEntry {
  return reactions.value[String(messageId)]?.[emoji] ?? { count: 0, reacted: false }
}

function toggleReaction(messageId: number, emoji: string): void {
  const key = String(messageId)
  const current = getReaction(messageId, emoji)
  const next: ReactionEntry = current.reacted
    ? { count: Math.max(0, current.count - 1), reacted: false }
    : { count: current.count + 1, reacted: true }
  reactions.value = {
    ...reactions.value,
    [key]: {
      ...(reactions.value[key] ?? {}),
      [emoji]: next,
    },
  }
  safeStorage.set(REACTIONS_KEY, JSON.stringify(reactions.value))
}

const messages = ref<GuestbookMessage[]>([])
const loading = ref(true)
const loadFailed = ref(false)
const refreshing = ref(false)
const filterQuery = ref('')
const searchScope = ref<GuestbookSearchScope>('all')
const selectedAuthor = ref<string | null>(null)
const dateFrom = ref('')
const dateTo = ref('')
const replyFacet = ref<GuestbookReplyFacet>('all')
const dateRange = computed(() => resolveGuestbookLocalDateRange(dateFrom.value, dateTo.value))
const replyFacets = [
  { id: 'all', label: '全部回复状态' },
  { id: 'with-replies', label: '有可见回复' },
  { id: 'without-replies', label: '无可见回复' },
] as const
const wallTab = ref<'all' | 'hot' | 'moderation'>('all')
const hotTimeRange = ref<HotTimeRange>('all')
const hotLimit = ref(5)
const sortOrder = ref<'newest' | 'oldest'>('newest')
const filterMode = ref<GuestbookFilterMode>('all')
const filterModes = [
  { id: 'all', label: '全部' },
  { id: 'pinned', label: '已置顶' },
  { id: 'reacted', label: '有回应' },
  { id: 'with-replies', label: '有回复' },
  { id: 'with-stickers', label: '含表情包' },
  { id: 'recent', label: '近 7 天' },
] as const
const composerInput = ref<HTMLTextAreaElement | null>(null)
const wallSection = ref<HTMLElement | null>(null)

function toggleAuthorFilter(author: string): void {
  if (selectedAuthor.value === author) {
    selectedAuthor.value = null
    return
  }
  selectedAuthor.value = author
  wallSection.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}

function clearAllFilters(): void {
  filterQuery.value = ''
  searchScope.value = 'all'
  selectedAuthor.value = null
  filterMode.value = 'all'
  dateFrom.value = ''
  dateTo.value = ''
  replyFacet.value = 'all'
  onlyFeatured.value = false
  activeReactionFilter.value = null
  sortOrder.value = 'newest'
  activeMatchIndex.value = 0
}

// Resolve parent links before moderation so hidden roots/branches cannot become new top-level posts.
const groupedMessages = computed(() => groupGuestbookReplies(messages.value))
const visibleThreads = computed(() => {
  const visibleIds = new Set(filterModeratedMessages(messages.value, moderationMap.value, {
    includePending: !hideFlaggedOnWall.value,
  }).map((message) => message.id))
  return selectVisibleGuestbookThreads(groupedMessages.value, (message) => visibleIds.has(message.id))
})
const visibleThreadMessages = computed(() => visibleThreads.value.messages)

interface AvatarWallAuthor {
  nickname: string
  count: number
  latestAt: number
  latestContent: string
  tone: string
  initial: string
}

const avatarWallAuthors = computed<AvatarWallAuthor[]>(() => {
  const map = new Map<string, AvatarWallAuthor>()
  for (const m of visibleThreadMessages.value) {
    const name = m.nickname.trim() || '匿名'
    const existing = map.get(name)
    if (!existing) {
      map.set(name, {
        nickname: name,
        count: 1,
        latestAt: m.created_at,
        latestContent: m.content,
        tone: avatarTone(name),
        initial: avatarInitial(name),
      })
    } else {
      existing.count += 1
      if (m.created_at > existing.latestAt) {
        existing.latestAt = m.created_at
        existing.latestContent = m.content
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => b.latestAt - a.latestAt)
})

function repliesFor(id: number): GuestbookMessage[] {
  return getRepliesFor(visibleThreads.value.repliesByParent, id)
}

const filteredMessages = computed(() => {
  if (!dateRange.value.valid) return []
  let base = filterGuestbookThreads(visibleThreads.value.topLevel, {
    author: selectedAuthor.value,
    query: filterQuery.value,
    searchScope: searchScope.value,
    dateFrom: dateFrom.value,
    dateTo: dateTo.value,
    replyFacet: replyFacet.value,
    repliesFor,
  })
  if (filterMode.value === 'pinned') {
    base = base.filter((m) => isPinned(m.id))
  } else if (filterMode.value === 'reacted') {
    base = base.filter((m) => REACTION_EMOJIS.some((emoji) => getReaction(m.id, emoji).count > 0))
  } else if (filterMode.value === 'recent') {
    const cutoff = now.value.getTime() - 7 * 86_400_000
    base = base.filter((m) => m.created_at >= cutoff)
  } else if (filterMode.value === 'with-replies') {
    base = base.filter((m) => repliesFor(m.id).length > 0)
  } else if (filterMode.value === 'with-stickers') {
    base = applyGuestbookFilters(base, {
      mode: 'with-stickers',
      repliesFor,
    })
  }
  if (onlyFeatured.value) {
    base = filterFeaturedMessages(base, featuredIds.value)
  }
  if (activeReactionFilter.value) {
    const targetEmoji = activeReactionFilter.value
    base = base.filter((m) => getReaction(m.id, targetEmoji).count > 0)
  }
  return sortOrder.value === 'newest' ? base : [...base].reverse()
})

function loadIdList(key: string): number[] {
  try {
    const raw = safeStorage.get(key)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter((x): x is number => typeof x === 'number' && Number.isInteger(x) && x > 0) : []
  } catch {
    return []
  }
}

const featuredIds = ref<number[]>(loadIdList(FEATURED_KEY))
const onlyFeatured = ref(false)
const activeReactionFilter = ref<string | null>(null)

type ActiveFilterKey = 'query' | 'scope' | 'author' | 'mode' | 'date-from' | 'date-to' | 'replies' | 'featured' | 'reaction' | 'sort'
const activeFilterChips = computed(() => {
  const chips: Array<{ key: ActiveFilterKey; label: string }> = []
  if (filterQuery.value) chips.push({ key: 'query', label: `搜索：${filterQuery.value}` })
  if (searchScope.value !== 'all') {
    chips.push({ key: 'scope', label: searchScope.value === 'author' ? '搜索范围：仅昵称' : '搜索范围：仅回复' })
  }
  if (selectedAuthor.value) chips.push({ key: 'author', label: `主留言作者：${selectedAuthor.value}` })
  if (filterMode.value !== 'all') {
    chips.push({ key: 'mode', label: `模式：${filterModes.find((mode) => mode.id === filterMode.value)!.label}` })
  }
  if (dateFrom.value) chips.push({ key: 'date-from', label: `主留言起日：${dateFrom.value}` })
  if (dateTo.value) chips.push({ key: 'date-to', label: `主留言止日：${dateTo.value}` })
  if (replyFacet.value !== 'all') {
    chips.push({ key: 'replies', label: `回复状态：${replyFacets.find((facet) => facet.id === replyFacet.value)!.label}` })
  }
  if (onlyFeatured.value) chips.push({ key: 'featured', label: '仅本浏览器精选' })
  if (activeReactionFilter.value) chips.push({ key: 'reaction', label: `本浏览器表情：${activeReactionFilter.value}` })
  if (sortOrder.value !== 'newest') chips.push({ key: 'sort', label: '排序：最早在前' })
  return chips
})

function removeFilterChip(key: ActiveFilterKey): void {
  switch (key) {
    case 'query': filterQuery.value = ''; break
    case 'scope': searchScope.value = 'all'; break
    case 'author': selectedAuthor.value = null; break
    case 'mode': filterMode.value = 'all'; break
    case 'date-from': dateFrom.value = ''; break
    case 'date-to': dateTo.value = ''; break
    case 'replies': replyFacet.value = 'all'; break
    case 'featured': onlyFeatured.value = false; break
    case 'reaction': activeReactionFilter.value = null; break
    case 'sort': sortOrder.value = 'newest'; break
  }
  activeMatchIndex.value = 0
}

watch([filteredMessages, filterQuery, searchScope], () => { activeMatchIndex.value = 0 })

function toggleReactionFilter(emoji: string): void {
  activeReactionFilter.value = activeReactionFilter.value === emoji ? null : emoji
}
const isFeatured = (id: number) => featuredIds.value.includes(id)
function toggleFeatured(id: number): void {
  featuredIds.value = toggleFeaturedMessage(featuredIds.value, id)
  safeStorage.set(FEATURED_KEY, JSON.stringify(featuredIds.value))
}

const replyNotifyEnabled = ref<boolean>(safeStorage.get(REPLY_NOTIFY_KEY) !== '0')
const readReplyIds = ref<number[]>(loadIdList(REPLY_READ_IDS_KEY))
const unreadReplyCount = computed(() => countUnreadGuestbookReplies(visibleThreadMessages.value, readReplyIds.value, replyNotifyEnabled.value))
function toggleReplyNotify(): void {
  replyNotifyEnabled.value = !replyNotifyEnabled.value
  safeStorage.set(REPLY_NOTIFY_KEY, replyNotifyEnabled.value ? '1' : '0')
}
function markRepliesRead(): void {
  readReplyIds.value = markAllGuestbookRepliesRead(visibleThreadMessages.value)
  safeStorage.set(REPLY_READ_IDS_KEY, JSON.stringify(readReplyIds.value))
}

const pinnedMessages = computed(() =>
  filteredMessages.value
    .filter((m) => isFeatured(m.id) || isPinned(m.id))
    .sort((a, b) => Number(isFeatured(b.id)) - Number(isFeatured(a.id))),
)
const unpinnedMessages = computed(() => filteredMessages.value.filter((m) => !isFeatured(m.id) && !isPinned(m.id)))

const reactionSummary = computed(() => {
  const counts = REACTION_EMOJIS.map((emoji) => {
    const count = filteredMessages.value.reduce((sum, m) => sum + getReaction(m.id, emoji).count, 0)
    return { emoji, count }
  })
  const total = counts.reduce((sum, item) => sum + item.count, 0)
  const sorted = [...counts].sort((a, b) => b.count - a.count)
  const top = sorted[0] && sorted[0].count > 0 ? sorted[0] : null
  return { counts, total, top }
})
const threadedRootIds = computed(() =>
  filteredMessages.value.filter((m) => repliesFor(m.id).length > 0).map((m) => m.id),
)
const expandedThreadCount = computed(
  () => threadedRootIds.value.filter((id) => expandedThreadIds.value.has(id)).length,
)
const allThreadsExpanded = computed(
  () => threadedRootIds.value.length > 0 && expandedThreadCount.value === threadedRootIds.value.length,
)

function toggleThreadExpanded(threadId: number): void {
  const next = new Set(expandedThreadIds.value)
  if (next.has(threadId)) {
    next.delete(threadId)
  } else {
    next.add(threadId)
  }
  expandedThreadIds.value = next
  saveExpandedThreadIds(next)
}

function toggleAllThreadsExpanded(): void {
  const next = new Set(expandedThreadIds.value)
  if (allThreadsExpanded.value) {
    for (const id of threadedRootIds.value) next.delete(id)
  } else {
    for (const id of threadedRootIds.value) next.add(id)
  }
  expandedThreadIds.value = next
  saveExpandedThreadIds(next)
}

const replyTarget = ref<{ id: number; nickname: string; content: string } | null>(null)

function replyTo(message: GuestbookMessage, isNested = false): void {
  const nick = message.nickname.trim() || '匿名'
  replyTarget.value = { id: message.id, nickname: nick, content: message.content }
  if (isNested) {
    const mention = `@${nick} `
    if (!content.value.startsWith(mention)) {
      content.value = `${mention}${content.value}`.slice(0, 500)
    }
  }
  composerInput.value?.focus()
}

function cancelReply(): void {
  replyTarget.value = null
}

function savedNickname(): string {
  return safeStorage.get('tangwz:gb-nick') ?? ''
}

const nickname = ref(savedNickname())
const content = ref('')

const SENSITIVE_TERMS: Array<{ label: string; pattern: RegExp }> = [
  { label: '外链网址', pattern: /https?:\/\/|www\./i },
  { label: '引流/广告词', pattern: /(?:加微|微信群|QQ群|代购|刷单|兼职日结|免费领)/i },
  { label: '不文明用语', pattern: /(?:傻逼|操你|妈的|去死|垃圾站)/i },
]

const sensitiveHints = computed(() => {
  const text = `${nickname.value} ${content.value}`.trim()
  if (!text) return []
  return SENSITIVE_TERMS.filter((item) => item.pattern.test(text)).map((item) => item.label)
})
const posting = ref(false)
const composerError = ref('')
const composerSuccess = ref('')
let disposed = false
let loadId = 0
/** 刚发布成功的留言 id：列表里高亮一次 */
const freshId = ref<number | null>(null)

function onComposerKeydown(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault()
    void submit()
  }
}

const now = ref(new Date())
usePausableInterval(() => {
  now.value = new Date()
}, 60_000)

async function loadMessages(): Promise<boolean> {
  const id = ++loadId
  loading.value = messages.value.length === 0
  refreshing.value = true
  try {
    const result = await fetchGuestbook()
    if (disposed || id !== loadId) return false
    messages.value = result
    loadFailed.value = false
    return true
  } catch {
    if (!disposed && id === loadId) loadFailed.value = true
    return false
  } finally {
    if (!disposed && id === loadId) {
      loading.value = false
      refreshing.value = false
    }
  }
}

onMounted(() => void loadMessages())
onUnmounted(() => {
  disposed = true
  ++loadId
})

async function submit(): Promise<void> {
  if (posting.value) return
  composerSuccess.value = ''
  if (!content.value.trim()) {
    composerError.value = '写点什么再发布吧'
    return
  }
  posting.value = true
  composerError.value = ''
  const submittedContent = content.value
  const submittedNickname = nickname.value.trim()
  const submittedParentId = replyTarget.value?.id ?? null
  const previousIds = new Set(messages.value.map((message) => message.id))
  try {
    await postGuestbook(submittedNickname, submittedContent, submittedParentId)
    if (disposed) return
    if (content.value === submittedContent) content.value = ''
    replyTarget.value = null
    composerSuccess.value = submittedParentId ? '回复已发布' : '留言已发布'
    safeStorage.set('tangwz:gb-nick', submittedNickname)
    if (await loadMessages()) {
      freshId.value = messages.value.find((message) =>
        !previousIds.has(message.id) &&
        message.content === submittedContent.trim() &&
        message.nickname === (submittedNickname || '匿名'),
      )?.id ?? null
    } else if (!disposed) {
      composerSuccess.value = '留言已发布，列表暂未刷新。'
    }
  } catch (error) {
    if (!disposed) composerError.value = error instanceof Error ? error.message : '发布失败'
  } finally {
    if (!disposed) posting.value = false
  }
}

function timeAgo(ts: number): string {
  const minutes = Math.max(0, Math.floor((now.value.getTime() - ts) / 60_000))
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  const d = new Date(ts)
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
}
</script>

<template>
  <div class="guestbook-page">
    <main class="container">
      <PageNav back-to="/" back-label="返回主页" />

      <header class="gb-header enter-blur" style="--d: 0.1s">
        <h1 class="gb-title">留言板</h1>
        <p class="gb-sub">路过就留句话吧，都会被好好收着</p>
      </header>
      <div v-if="hasLinkageQuery && !linkageDismissed" class="gb-linkage-banner" role="status" aria-live="polite">
        <span>跨页联动高亮：{{ linkageSummary }}</span>
        <button type="button" class="gb-linkage-close" aria-label="关闭跨页联动高亮提示" @click="linkageDismissed = true">关闭</button>
      </div>
      <p v-if="loading && messages.length === 0" class="guestbook-page-loading" role="status" aria-label="留言加载中" aria-live="polite" aria-atomic="true">
        正在读取公开留言，请稍候…
      </p>

      <!-- 发布 -->
      <section class="composer glass enter" style="--d: 0.16s" :aria-busy="posting">
        <div class="field-heading">
          <label for="guestbook-message">{{ replyTarget ? `回复 @${replyTarget.nickname}` : '留言内容' }}</label>
          <span class="heading-meta">
            <span class="hint">Ctrl / ⌘ + Enter 发布</span>
            <span id="guestbook-count" class="count" :class="{ 'is-warn': content.length >= 450 }">{{ content.length }}/500</span>
          </span>
        </div>
        <div v-if="replyTarget" class="reply-banner" role="status">
          <span class="reply-banner-text">正在回复 <strong>@{{ replyTarget.nickname }}</strong>：{{ replyTarget.content }}</span>
          <button class="reply-banner-cancel" type="button" @click="cancelReply">取消回复</button>
        </div>
        <textarea
          ref="composerInput"
          id="guestbook-message"
          v-model="content"
          class="field"
          rows="3"
          maxlength="500"
          placeholder="写点什么…"
          aria-describedby="guestbook-count"
          @keydown="onComposerKeydown"
        ></textarea>
        <p v-if="sensitiveHints.length" class="gb-sensitive-hint" role="status">
          提示：检测到可能包含{{ sensitiveHints.join('、') }}，建议文明友好交流、避免外链或广告。
        </p>
        <div class="sticker-picker" role="group" aria-label="插入表情包">
          <span class="sticker-label">表情包</span>
          <span v-if="content.includes('[')" class="sticker-label" aria-live="polite">
            已插入 {{ content.match(/\[[^\]]+\]/g)?.length ?? 0 }} 个
          </span>
          <span v-if="content.length > 0" class="sticker-label" aria-live="polite">
            {{ content.length }}/500 字<template v-if="content.length >= 500"> · 已达上限</template><template v-else-if="content.length >= 450"> · 即将上限</template><template v-else> · 还可输入 {{ 500 - content.length }} 字</template>
          </span>
          <button
            v-for="s in GUESTBOOK_STICKERS"
            :key="s.key"
            type="button"
            class="sticker-btn"
            :title="`${s.key} ${s.kaomoji}`"
            :aria-label="`插入${s.key}表情包`"
            @click="insertSticker(s.token)"
          >
            <span aria-hidden="true">{{ s.icon }}</span>
            <span>{{ s.key }}</span>
          </button>
          <button
            type="button"
            class="sticker-btn"
            :aria-expanded="stickerPanelOpen"
            @click="stickerPanelOpen = !stickerPanelOpen"
          >
            {{ stickerPanelOpen ? '收起表情' : '更多表情 ▾' }}
          </button>
        </div>
        <GuestbookStickerPopover
          v-if="stickerPanelOpen"
          :recent-tokens="recentStickers"
          :messages="messages"
          @select-sticker="insertSticker"
          @select-kaomoji="insertSticker"
        />
        <div class="form-row">
          <input
            v-model="nickname"
            class="field"
            type="text"
            maxlength="20"
            placeholder="昵称（可匿名）"
            aria-label="昵称"
          />
          <button class="btn primary" type="button" :disabled="posting" @click="submit">
            {{ posting ? '发布中…' : '发布留言' }}
          </button>
        </div>
        <p v-if="composerError" class="error" role="alert">{{ composerError }}</p>
        <p v-if="composerSuccess" class="success" role="status">{{ composerSuccess }}</p>
      </section>

      <!-- 留言头像墙 -->
      <section
        v-if="!loading && avatarWallAuthors.length > 0"
        v-reveal
        class="avatar-wall glass"
        aria-label="留言头像墙"
      >
        <div class="wall-title">
          <h2>留言头像墙</h2>
          <div class="wall-actions">
            <button
              v-if="selectedAuthor"
              class="glass-chip author-filter-chip"
              type="button"
              @click="selectedAuthor = null"
            >
              <span>筛选：{{ selectedAuthor }}</span>
              <span aria-hidden="true">×</span>
            </button>
            <span class="count">{{ avatarWallAuthors.length }} 位访客</span>
          </div>
        </div>
        <div class="avatar-wall-grid" role="group" aria-label="按访客筛选留言">
          <button
            v-for="author in avatarWallAuthors"
            :key="author.nickname"
            type="button"
            class="avatar-wall-item"
            :class="{ 'is-active': selectedAuthor === author.nickname }"
            :aria-pressed="selectedAuthor === author.nickname"
            :title="`${author.nickname} · ${author.count} 条留言 · 最近 ${timeAgo(author.latestAt)}`"
            :aria-label="`筛选 ${author.nickname} 的 ${author.count} 条留言`"
            @click="toggleAuthorFilter(author.nickname)"
          >
            <span class="wall-squircle" :style="{ background: author.tone }" aria-hidden="true">
              {{ author.initial }}
            </span>
            <span v-if="author.count > 1" class="wall-count" aria-hidden="true">{{ author.count }}</span>
            <span class="wall-tooltip" role="tooltip">
              <strong>{{ author.nickname }}</strong>
              <span>{{ author.count }} 条 · {{ timeAgo(author.latestAt) }}</span>
            </span>
          </button>
        </div>
      </section>

      <!-- 留言墙 -->
      <section ref="wallSection" v-reveal class="wall glass" :aria-busy="refreshing">
        <div class="wall-title">
          <div class="wall-heading-group">
            <h2>{{ wallTab === 'hot' ? '留言热榜' : wallTab === 'moderation' ? '留言审核' : '最近留言' }}</h2>
            <div v-if="messages.length > 0" class="wall-tabs" role="tablist" aria-label="留言视图切换">
              <button
                type="button"
                role="tab"
                class="wall-tab"
                :class="{ 'is-active': wallTab === 'all' }"
                :aria-selected="wallTab === 'all'"
                @click="wallTab = 'all'"
              >
                全部留言
              </button>
              <button
                type="button"
                role="tab"
                class="wall-tab"
                :class="{ 'is-active': wallTab === 'hot' }"
                :aria-selected="wallTab === 'hot'"
                @click="wallTab = 'hot'"
              >
                留言热榜
              </button>
              <button
                type="button"
                role="tab"
                class="wall-tab"
                :class="{ 'is-active': wallTab === 'moderation' }"
                :aria-selected="wallTab === 'moderation'"
                @click="wallTab = 'moderation'"
              >
                留言审核
              </button>
            </div>
          </div>
          <div class="wall-actions">
            <span v-if="wallTab !== 'moderation' && !loading && (!loadFailed || messages.length)" class="count">
              {{ wallTab === 'hot' ? `Top ${hotLimit}` : `已筛出 ${filteredMessages.length} / 已加载 ${groupedMessages.topLevel.length} 个根留言线程` }}
            </span>
            <template v-if="!loading && messages.length > 0">
              <button
                v-for="mode in filterModes"
                :key="mode.id"
                class="sort-btn"
                type="button"
                :class="{ active: filterMode === mode.id }"
                :aria-pressed="filterMode === mode.id"
                @click="filterMode = mode.id"
              >
                {{ mode.label }}
              </button>
              <button
                class="sort-btn"
                type="button"
                :class="{ active: onlyFeatured }"
                :aria-pressed="onlyFeatured"
                @click="onlyFeatured = !onlyFeatured"
              >
                精选留言 ({{ featuredIds.length }})
              </button>
              <button
                class="sort-btn"
                type="button"
                :class="{ active: replyNotifyEnabled }"
                :aria-pressed="replyNotifyEnabled"
                @click="toggleReplyNotify"
              >
                新回复提醒{{ replyNotifyEnabled ? '：开' : '：关' }}
              </button>
              <button
                v-if="unreadReplyCount > 0"
                class="sort-btn active"
                type="button"
                @click="markRepliesRead"
              >
                {{ unreadReplyCount }} 条新回复 · 全部已读
              </button>
            </template>
            <button
              v-if="wallTab === 'all' && threadedRootIds.length > 0"
              class="sort-btn"
              type="button"
              :class="{ active: allThreadsExpanded }"
              :aria-pressed="allThreadsExpanded"
              @click="toggleAllThreadsExpanded"
            >
              {{ allThreadsExpanded ? '全部收起' : '全部展开' }} ({{ expandedThreadCount }}/{{ threadedRootIds.length }})
            </button>
            <button
              v-if="wallTab === 'all' && messages.length > 1"
              class="sort-btn"
              type="button"
              :aria-pressed="sortOrder === 'oldest'"
              @click="sortOrder = sortOrder === 'newest' ? 'oldest' : 'newest'"
            >
              {{ sortOrder === 'newest' ? '最新在前' : '最早在前' }}
            </button>
            <button
              class="icon-btn"
              type="button"
              aria-label="刷新留言"
              title="刷新留言"
              :disabled="refreshing"
              @click="loadMessages"
            >
              <svg :class="{ spinning: refreshing }" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6" />
              </svg>
            </button>
          </div>
        </div>
        <div v-if="!loading && messages.length > 0 && wallTab !== 'moderation'" class="wall-search">
          <input
            v-model="filterQuery"
            class="field search-field"
            type="search"
            aria-label="搜索留言"
            placeholder="搜索留言、昵称或回复…"
            title="支持按留言正文、昵称与回复内容实时搜索"
            @keydown.enter="recordSearchHistory(filterQuery)"
            @blur="recordSearchHistory(filterQuery)"
          />
          <span v-if="filterQuery.trim()" class="count" role="status" aria-live="polite">
            {{ filteredMessages.length > 0 ? `匹配 ${filteredMessages.length} / ${messages.length} 条` : '无匹配留言' }}
          </span>
          <button
            v-if="filterQuery.trim() && filteredMessages.length > 0"
            class="sort-btn search-jump-btn"
            type="button"
            @click="jumpToNextMatch"
          >
            下一条匹配
          </button>
          <button
            class="sort-btn"
            type="button"
            :aria-pressed="searchScope !== 'all'"
            @click="searchScope = searchScope === 'all' ? 'author' : searchScope === 'author' ? 'reply' : 'all'"
          >
            {{ searchScope === 'all' ? '搜：全部' : searchScope === 'author' ? '搜：仅昵称' : '搜：仅回复' }}
          </button>
          <button v-if="filterQuery" class="clear-btn" type="button" @click="filterQuery = ''">清除</button>
        </div>
        <div v-if="!loading && messages.length > 0 && wallTab !== 'moderation'" class="wall-filters" aria-label="留言组合筛选">
          <div class="wall-date-range">
            <label class="filter-label" for="guestbook-date-from">主留言日期从</label>
            <DatePicker
              id="guestbook-date-from"
              :model-value="dateFrom"
              class="field filter-date-picker"
              label="主留言日期起始（访客本地日期）"
              placeholder="不限起始日期"
              @update:model-value="dateFrom = $event"
            />
            <label class="filter-label" for="guestbook-date-to">至</label>
            <DatePicker
              id="guestbook-date-to"
              :model-value="dateTo"
              class="field filter-date-picker"
              label="主留言日期结束（访客本地日期）"
              placeholder="不限结束日期"
              @update:model-value="dateTo = $event"
            />
          </div>
          <label class="filter-label reply-facet-label" for="guestbook-reply-facet">回复状态</label>
          <select id="guestbook-reply-facet" v-model="replyFacet" class="field reply-facet-select">
            <option v-for="facet in replyFacets" :key="facet.id" :value="facet.id">{{ facet.label }}</option>
          </select>
          <p id="guestbook-date-range-help" class="filter-semantics">
            已加载 {{ groupedMessages.topLevel.length }} 个根留言线程，审核筛选后当前显示 {{ visibleThreads.topLevel.length }} 个；当前筛选显示 {{ filteredMessages.length }} 个主留言线程。
            日期按访客浏览器本地日历筛选主留言发布时间（起止日均包含，不按回复日期筛选）；仅当前审核显示范围内的回复参与搜索、回复状态和未读数。
            置顶、精选与表情回应仅保存在此浏览器。
          </p>
          <p v-if="!dateRange.valid" class="error" role="alert">{{ dateRange.error }}</p>
          <div v-if="activeFilterChips.length" class="active-filter-chips" role="group" aria-label="当前筛选条件">
            <span class="filter-label">当前条件</span>
            <button
              v-for="chip in activeFilterChips"
              :key="chip.key"
              type="button"
              class="glass-chip active-filter-chip"
              :aria-label="`移除筛选：${chip.label}`"
              @click="removeFilterChip(chip.key)"
            >
              {{ chip.label }} <span aria-hidden="true">×</span>
            </button>
            <button type="button" class="clear-btn reset-filters-btn" @click="clearAllFilters">清除全部筛选</button>
          </div>
        </div>
        <div v-if="!loading && messages.length > 0 && wallTab !== 'moderation' && searchHistory.length > 0" class="wall-search-history" aria-label="最近搜索">
          <span class="search-history-label">最近搜索：</span>
          <span v-for="item in searchHistory" :key="item" class="search-history-chip">
            <button type="button" class="search-history-btn" @click="filterQuery = item; activeMatchIndex = 0">
              {{ item }}
            </button>
            <button
              type="button"
              class="search-history-remove"
              :aria-label="`删除搜索记录 ${item}`"
              @click="removeSearchHistoryItem(item)"
            >
              ×
            </button>
          </span>
          <button type="button" class="clear-btn search-history-clear" @click="clearSearchHistory">清空历史</button>
        </div>
        <div v-if="loading" class="sk-list" aria-label="留言加载中">
          <div v-for="n in 3" :key="n" class="sk-card" aria-hidden="true">
            <div class="sk-head">
              <span class="skeleton sk-av"></span>
              <span class="skeleton sk-name"></span>
            </div>
            <span class="skeleton sk-line"></span>
            <span class="skeleton sk-line short"></span>
          </div>
        </div>
        <div v-if="!loading && loadFailed" class="empty" role="alert">
          {{ messages.length ? '留言刷新失败。' : '留言加载失败。' }}
          <button class="retry-btn" type="button" :disabled="refreshing" @click="loadMessages">重试</button>
        </div>
        <EmptyState v-if="!loading && !loadFailed && messages.length === 0" text="还没有留言，来做第一个吧" />
        <div v-else-if="!loading && messages.length > 0 && filteredMessages.length === 0" class="empty">
          没有找到匹配的留言。
          <button class="retry-btn" type="button" @click="clearAllFilters">清除筛选</button>
        </div>
        <GuestbookHotBoard
          v-if="!loading && wallTab === 'hot' && messages.length > 0"
          v-model:time-range="hotTimeRange"
          v-model:limit="hotLimit"
          :messages="filteredMessages"
          :reactions="reactions"
          :pinned-ids="pinnedIds"
          :replies-by-parent="visibleThreads.repliesByParent"
          :selected-author="selectedAuthor"
          :filter-query="filterQuery"
          @select-author="toggleAuthorFilter"
          @select-query="filterQuery = filterQuery === $event ? '' : $event"
        />
        <template v-else-if="wallTab === 'all'">
        <div v-if="filteredMessages.length > 0" class="reaction-summary-bar" aria-label="表情反应统计">
          <div class="reaction-summary-items">
            <span class="reaction-summary-title">表情统计 ({{ reactionSummary.total }})</span>
            <button
              v-for="item in reactionSummary.counts"
              :key="`summary-${item.emoji}`"
              type="button"
              class="reaction-summary-chip"
              :class="{
                'is-top': reactionSummary.top?.emoji === item.emoji,
                'is-active': activeReactionFilter === item.emoji,
              }"
              :aria-pressed="activeReactionFilter === item.emoji"
              :title="`按 ${item.emoji} 筛选留言`"
              @click="toggleReactionFilter(item.emoji)"
            >
              {{ item.emoji }} {{ item.count }}
            </button>
            <button
              v-if="activeReactionFilter"
              type="button"
              class="glass-chip reaction-filter-clear"
              @click="activeReactionFilter = null"
            >
              清除表情筛选
            </button>
            <span v-if="reactionSummary.top" class="reaction-summary-hot">
              最热 {{ reactionSummary.top.emoji }} ({{ reactionSummary.top.count }})
            </span>
          </div>
          <button
            v-if="threadedRootIds.length > 0"
            type="button"
            class="glass-chip thread-toggle-all-btn"
            @click="toggleAllThreadsExpanded"
          >
            {{ allThreadsExpanded ? '一键折叠全部回复' : `一键展开全部回复 (${threadedRootIds.length})` }}
          </button>
        </div>
        <div v-if="pinnedMessages.length > 0" class="pinned-section" aria-label="置顶留言">
          <div class="pinned-heading">
            <span class="pin-badge">置顶留言</span>
            <span class="count">{{ pinnedMessages.length }} 条</span>
          </div>
          <ul class="message-list">
            <li
              v-for="(message, i) in pinnedMessages"
              :key="`pinned-${message.id}`"
              :data-message-id="message.id"
              v-reveal
              class="message spotlight is-pinned"
              :class="{ 'is-fresh': message.id === freshId, 'is-linkage-highlight': isGuestbookLinkageMatch(message) }"
              :style="{ '--rd': `${(i % 6) * 0.05}s` }"
            >
              <div class="message-head">
                <div class="message-author">
                  <span class="message-avatar" :style="{ background: avatarTone(message.nickname) }" aria-hidden="true">
                    {{ avatarInitial(message.nickname) }}
                  </span>
                  <span class="message-name">
                    <template v-for="(seg, sIdx) in splitSearchHighlight(message.nickname, filterQuery)" :key="sIdx">
                      <mark v-if="seg.hit" class="search-hit">{{ seg.text }}</mark>
                      <template v-else>{{ seg.text }}</template>
                    </template>
                  </span>
                  <span v-if="isFeatured(message.id)" class="pin-badge featured-pin-badge">精选置顶</span>
                  <span v-else class="pin-badge">置顶</span>
                </div>
                <div class="message-meta">
                  <span class="message-time">{{ timeAgo(message.created_at) }}</span>
                  <button
                    class="pin-btn is-pinned"
                    type="button"
                    :aria-pressed="true"
                    :aria-label="`取消置顶 ${message.nickname} 的留言`"
                    @click="togglePin(message.id)"
                  >
                    取消置顶
                  </button>
                  <button
                    class="pin-btn"
                    type="button"
                    :class="{ active: isFeatured(message.id) }"
                    :aria-pressed="isFeatured(message.id)"
                    @click="toggleFeatured(message.id)"
                  >
                    {{ isFeatured(message.id) ? '已精选' : '精选' }}
                  </button>
                  <button
                    class="reply-btn"
                    type="button"
                    :aria-label="`回复 ${message.nickname}`"
                    @click="replyTo(message)"
                  >
                    回复
                  </button>
                </div>
              </div>
              <p class="message-content">
                <template v-for="(part, idx) in parseMessageParts(message.content)" :key="idx">
                  <span v-if="part.type === 'sticker'" class="gb-sticker-badge" :title="part.sticker.kaomoji">
                    <span aria-hidden="true">{{ part.sticker.icon }}</span>
                    <span>{{ part.sticker.key }}</span>
                  </span>
                  <template v-else>
                    <template v-for="(seg, sIdx) in splitSearchHighlight(part.value, filterQuery)" :key="sIdx">
                      <mark v-if="seg.hit" class="search-hit">{{ seg.text }}</mark>
                      <template v-else>{{ seg.text }}</template>
                    </template>
                  </template>
                </template>
              </p>
              <div class="message-reactions" role="group" :aria-label="`${message.nickname} 留言的表情回应`">
                <RouterLink class="gb-cross-link" :to="{ path: '/travel', query: { view: 'places', date: String(message.created_at || '').slice(0, 10), highlight: message.nickname } }">查看同日足迹</RouterLink>
                <RouterLink class="gb-cross-link" :to="{ path: '/yearbook', query: { date: String(message.created_at || '').slice(0, 10), highlight: message.nickname } }">查看同日年鉴</RouterLink>
                <button
                  v-for="emoji in REACTION_EMOJIS"
                  :key="emoji"
                  type="button"
                  class="reaction-btn"
                  :class="{ 'is-reacted': getReaction(message.id, emoji).reacted }"
                  :aria-pressed="getReaction(message.id, emoji).reacted"
                  :aria-label="`${emoji} 回应 (${getReaction(message.id, emoji).count})`"
                  @click="toggleReaction(message.id, emoji)"
                >
                  <span aria-hidden="true">{{ emoji }}</span>
                  <span v-if="getReaction(message.id, emoji).count > 0" class="reaction-count">
                    {{ getReaction(message.id, emoji).count }}
                  </span>
                </button>
              </div>
              <GuestbookThreadNode
                v-if="repliesFor(message.id).length > 0"
                :root-message="message"
                :all-messages="visibleThreadMessages"
                :replies="repliesFor(message.id)"
                :time-ago="timeAgo"
                :active-reply-id="replyTarget?.id ?? null"
                :expanded="expandedThreadIds.has(message.id)"
                @reply="replyTo"
                @toggle-expand="toggleThreadExpanded(message.id)"
              />
            </li>
          </ul>
        </div>
        <ul v-if="unpinnedMessages.length > 0" class="message-list">
          <li
            v-for="(message, i) in unpinnedMessages"
            :key="message.id"
            :data-message-id="message.id"
            v-reveal
            class="message spotlight"
            :class="{ 'is-fresh': message.id === freshId, 'is-linkage-highlight': isGuestbookLinkageMatch(message) }"
            :style="{ '--rd': `${(i % 6) * 0.05}s` }"
          >
            <div class="message-head">
              <div class="message-author">
                <span class="message-avatar" :style="{ background: avatarTone(message.nickname) }" aria-hidden="true">
                  {{ avatarInitial(message.nickname) }}
                </span>
                <span class="message-name">
                    <template v-for="(seg, sIdx) in splitSearchHighlight(message.nickname, filterQuery)" :key="sIdx">
                      <mark v-if="seg.hit" class="search-hit">{{ seg.text }}</mark>
                      <template v-else>{{ seg.text }}</template>
                    </template>
                  </span>
              </div>
              <div class="message-meta">
                <span class="message-time">{{ timeAgo(message.created_at) }}</span>
                <button
                  class="pin-btn"
                  type="button"
                  :aria-pressed="false"
                  :aria-label="`置顶 ${message.nickname} 的留言`"
                  @click="togglePin(message.id)"
                >
                  置顶
                </button>
                <button
                  class="pin-btn"
                  type="button"
                  :class="{ active: isFeatured(message.id) }"
                  :aria-pressed="isFeatured(message.id)"
                  @click="toggleFeatured(message.id)"
                >
                  {{ isFeatured(message.id) ? '已精选' : '精选' }}
                </button>
                <button
                  class="reply-btn"
                  type="button"
                  :aria-label="`回复 ${message.nickname}`"
                  @click="replyTo(message)"
                >
                  回复
                </button>
              </div>
            </div>
            <p class="message-content">
              <template v-for="(part, idx) in parseMessageParts(message.content)" :key="idx">
                <span v-if="part.type === 'sticker'" class="gb-sticker-badge" :title="part.sticker.kaomoji">
                  <span aria-hidden="true">{{ part.sticker.icon }}</span>
                  <span>{{ part.sticker.key }}</span>
                </span>
                <template v-else>
                    <template v-for="(seg, sIdx) in splitSearchHighlight(part.value, filterQuery)" :key="sIdx">
                      <mark v-if="seg.hit" class="search-hit">{{ seg.text }}</mark>
                      <template v-else>{{ seg.text }}</template>
                    </template>
                  </template>
              </template>
            </p>
            <div class="message-reactions" role="group" :aria-label="`${message.nickname} 留言的表情回应`">
                <RouterLink class="gb-cross-link" :to="{ path: '/travel', query: { view: 'places', date: String(message.created_at || '').slice(0, 10), highlight: message.nickname } }">查看同日足迹</RouterLink>
                <RouterLink class="gb-cross-link" :to="{ path: '/yearbook', query: { date: String(message.created_at || '').slice(0, 10), highlight: message.nickname } }">查看同日年鉴</RouterLink>
              <button
                v-for="emoji in REACTION_EMOJIS"
                :key="emoji"
                type="button"
                class="reaction-btn"
                :class="{ 'is-reacted': getReaction(message.id, emoji).reacted }"
                :aria-pressed="getReaction(message.id, emoji).reacted"
                :aria-label="`${emoji} 回应 (${getReaction(message.id, emoji).count})`"
                @click="toggleReaction(message.id, emoji)"
              >
                <span aria-hidden="true">{{ emoji }}</span>
                <span v-if="getReaction(message.id, emoji).count > 0" class="reaction-count">
                  {{ getReaction(message.id, emoji).count }}
                </span>
              </button>
            </div>
            <GuestbookThreadNode
              v-if="repliesFor(message.id).length > 0"
              :root-message="message"
              :all-messages="visibleThreadMessages"
              :replies="repliesFor(message.id)"
              :time-ago="timeAgo"
              :active-reply-id="replyTarget?.id ?? null"
              :expanded="expandedThreadIds.has(message.id)"
              @reply="replyTo"
              @toggle-expand="toggleThreadExpanded(message.id)"
            />
          </li>
        </ul>
        </template>
        <GuestbookModerationPanel
          v-else-if="wallTab === 'moderation'"
          :messages="messages"
          :moderation-map="moderationMap"
          :hide-flagged-on-wall="hideFlaggedOnWall"
          @update:moderation-map="updateModerationMap"
          @update:hide-flagged-on-wall="updateHideFlagged"
          @deleted="onModeratedDeleted"
          @refresh="loadMessages"
        />
      </section>

      <PageFooter class="enter" style="--d: 0.3s" />
      <BackTop />
    </main>
  </div>
</template>

<style scoped>
.guestbook-page{min-height:100dvh;position:relative;z-index:1;display:flex;flex-direction:column;padding:4vh 16px 0}
.container,.composer,.avatar-wall,.wall,.sk-list,.message-list,.sk-card,.pinned-section{display:grid}
.container{width:min(680px,100%);margin:0 auto;flex:1;grid-template-columns:minmax(0,1fr);gap:20px;align-content:start}
.gb-title{font-size:30px;font-weight:700;background:linear-gradient(120deg,#a5b4fc,#e879f9 60%,#f472b6);-webkit-background-clip:text;background-clip:text;color:transparent}
.gb-sub{margin-top:4px;font-size:13.5px;color:rgba(255,255,255,.72)}
.composer,.avatar-wall,.wall{padding:20px 24px;gap:14px}
.field-heading,.wall-title,.pinned-heading,.message-head,.reply-banner{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
.field-heading,.wall-title{color:var(--text-strong);font-weight:600}
.field-heading{font-size:15px}
.wall-title h2{font-size:17px}
.heading-meta,.wall-actions,.message-author,.message-meta,.message-reactions,.wall-heading-group,.sticker-picker{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap}
.hint,.wall-tooltip span,.sticker-label{font-size:11.5px;color:rgba(255,255,255,.82)}
.gb-linkage-banner{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;border-radius:12px;background:rgba(251,191,36,.16);border:1px solid rgba(251,191,36,.5);color:#fef3c7;font-size:.875rem}
.gb-linkage-close{min-height:44px;min-width:44px;padding:0 12px;border-radius:8px;border:1px solid rgba(254,243,199,.4);background:transparent;color:#fef3c7;cursor:pointer}
.is-linkage-highlight{outline:2px solid #fbbf24;outline-offset:2px;background:rgba(251,191,36,.1)}
.gb-cross-link{display:inline-flex;align-items:center;min-height:44px;padding:0 8px;font-size:12px;color:#fde68a;text-decoration:underline}
.guestbook-page :deep(button:focus-visible),.guestbook-page :deep(a:focus-visible),.guestbook-page :deep(input:focus-visible),.guestbook-page :deep(textarea:focus-visible){outline:2px solid #fbbf24;outline-offset:2px}
@media (max-width:640px){.guestbook-page :deep(button),.guestbook-page :deep(.reaction-btn){min-height:44px;min-width:44px}}
.form-row{display:grid;grid-template-columns:minmax(0,1fr) auto}
.form-row .field,.search-field,.btn,.icon-btn,.clear-btn,.retry-btn{min-height:44px}
.field{width:100%;min-width:0;padding:10px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(2,6,23,.25);color:var(--text-strong)}
.field::placeholder{color:rgba(255,255,255,.54)}
.field:focus-visible{outline:2px solid var(--accent);border-color:var(--accent)}
textarea.field{resize:vertical;line-height:1.7}
.gb-sensitive-hint{margin:0;padding:8px 12px;border-radius:8px;font-size:12.5px;color:#fde68a;background:rgba(245,158,11,.12);border:1px solid rgba(245,158,11,.28)}
.count,.reaction-count,.wall-count,.message-time{font-size:12px;color:rgba(255,255,255,.68);font-variant-numeric:tabular-nums}
.count.is-warn{color:var(--accent-pink);font-weight:600}
.btn{padding:9px 20px;border-radius:12px;border:1px solid rgba(255,255,255,.25);background:linear-gradient(145deg,#818cf8,#6366f1 55%,#d946ef);color:#fff;font-weight:600;cursor:pointer}
.btn:disabled{opacity:.55;cursor:wait}
.icon-btn,.clear-btn{min-width:44px;padding:0 10px;display:inline-grid;place-items:center;border-radius:8px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:var(--text-normal);font-size:12.5px;cursor:pointer}
.spinning{animation:spin .9s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.wall-search,.avatar-wall-grid{display:flex;flex-wrap:wrap;gap:8px}
.error,.success{padding:6px 10px;border-inline-start:2px solid currentColor;font-size:13px}
.error{color:var(--danger);background:rgba(127,29,29,.18)}
.success{color:var(--success);background:rgba(6,78,59,.2)}
.retry-btn,.reply-banner-cancel{border:0;background:none;color:var(--accent);font-size:12.5px;cursor:pointer}
.empty{color:rgba(255,255,255,.7);font-size:13.5px}
.sk-list,.message-list{list-style:none;margin:0;padding:0;gap:10px}
.sk-list{display:grid;gap:10px}
.sk-card,.message{min-width:0;padding:14px 16px;border-radius:var(--radius-chip);background:rgba(8,14,32,.3);border:1px solid rgba(255,255,255,.08)}
.sk-card{display:grid;gap:10px}
.guestbook-page-loading{margin:10px 0;padding:10px 12px;border-radius:12px;border:1px solid rgba(129,140,248,.34);background:rgba(99,102,241,.14);color:var(--text-strong);font-size:.9rem;line-height:1.6}
.sk-head{display:flex;align-items:center;gap:10px}
.sk-av{width:28px;height:28px;border-radius:50%}
.sk-name{width:96px;height:14px}
.sk-line{width:100%;height:14px}
.sk-line.short{width:64%}
.message-avatar,.wall-squircle{display:grid;place-items:center;font-weight:700;color:#fff}
.message-avatar{width:26px;height:26px;border-radius:50%;font-size:12px}
.message-name{font-size:13.5px;font-weight:600;color:var(--accent-soft)}
.message-content{margin-top:8px;font-size:15px;color:var(--text-strong);line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere}
.sort-btn,.reply-btn,.pin-btn,.reaction-btn,.sticker-btn,.gb-sticker-badge,.pin-badge,.author-filter-chip{display:inline-flex;align-items:center;gap:4px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:var(--text-normal);font-size:12px;padding:2px 8px;border-radius:999px;cursor:pointer}
.pin-btn.is-pinned,.pin-badge,.gb-sticker-badge{color:#fbcfe8;border-color:rgba(244,114,182,.4);background:rgba(236,72,153,.16)}
.pinned-section{gap:10px;padding:12px;border-radius:var(--radius-chip);background:rgba(244,114,182,.06);border:1px solid rgba(244,114,182,.22)}
.message.is-pinned{border-color:rgba(244,114,182,.28)}
.message-reactions{margin-top:10px;gap:6px}
.reaction-btn.is-reacted,.wall-tab.is-active,.sort-btn.active{border-color:rgba(129,140,248,.55);background:rgba(99,102,241,.28);color:#fff}
.avatar-wall-item{position:relative;padding:3px;border-radius:12px;border:1px solid transparent;background:none;cursor:pointer}
.avatar-wall-item.is-active{border-color:rgba(244,114,182,.7)}
.wall-squircle{width:40px;height:40px;border-radius:12px;font-size:16px}
.wall-count{position:absolute;top:-3px;right:-3px;padding:0 5px;border-radius:999px;background:rgba(15,23,42,.9);border:1px solid rgba(255,255,255,.24);font-size:11px}
.wall-tooltip{position:absolute;left:50%;bottom:calc(100% + 6px);transform:translateX(-50%);padding:4px 8px;border-radius:8px;background:rgba(15,23,42,.92);font-size:11px;white-space:nowrap;display:grid;pointer-events:none;opacity:0;z-index:10}
.avatar-wall-item:hover .wall-tooltip,.avatar-wall-item:focus-visible .wall-tooltip{opacity:1}
.wall-tabs{display:inline-flex;gap:4px;padding:3px;border-radius:999px;background:rgba(255,255,255,.05)}
.wall-tab{border:0;background:none;color:var(--muted);font:inherit;font-size:12px;padding:4px 10px;border-radius:999px;cursor:pointer}
.reply-banner{padding:6px 10px;border-radius:8px;background:rgba(99,102,241,.14);font-size:12px}
.reply-banner-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media (max-width:560px){.composer,.avatar-wall,.wall{padding-inline:16px}.form-row{gap:8px}}
.wall-search-history{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:8px}
.search-history-label{font-size:.8rem;color:var(--text-muted,rgba(255,255,255,.65))}
.search-history-chip{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14)}
.search-history-btn,.search-history-remove{background:none;border:0;color:inherit;cursor:pointer;font-size:.82rem;padding:2px 4px}
.search-history-remove{opacity:.7}
.search-history-remove:hover{opacity:1}
mark.search-hit{background:rgba(251,191,36,.32);color:inherit;padding:0 2px;border-radius:4px}
.reaction-summary-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin:0 0 14px;padding:10px 14px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1)}
.reaction-summary-items{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:.84rem}
.reaction-summary-title{font-weight:600;opacity:.9}
.reaction-summary-chip{padding:2px 8px;border-radius:999px;background:rgba(255,255,255,.06);font-variant-numeric:tabular-nums}
.reaction-summary-chip.is-top{background:rgba(251,191,36,.2);border:1px solid rgba(251,191,36,.45)}
.reaction-summary-hot{font-size:.82rem;color:#fbbf24;font-weight:600}
.featured-pin-badge{background:linear-gradient(135deg,#f59e0b,#ec4899);color:#fff}
.wall-filters{display:grid;gap:10px;padding:12px;border:1px solid rgba(255,255,255,.1);border-radius:12px;background:rgba(255,255,255,.035)}
.wall-date-range{display:grid;grid-template-columns:auto minmax(120px,1fr) auto minmax(120px,1fr);align-items:center;gap:8px}
.filter-label{font-size:.8rem;color:var(--text-normal,rgba(255,255,255,.82))}
.filter-date-picker{min-height:44px}
.reply-facet-select{max-width:280px}
.filter-semantics{margin:0;font-size:.78rem;line-height:1.65;color:var(--text-normal,rgba(255,255,255,.8))}
.active-filter-chips{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.active-filter-chip{min-height:36px}
.reset-filters-btn{width:auto}
@media(max-width:560px){.wall-date-range{grid-template-columns:1fr;gap:6px}.reply-facet-select{max-width:none}.reset-filters-btn{justify-self:start}}
</style>
