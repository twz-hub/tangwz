<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute } from 'vue-router'

import BackTop from '@/components/BackTop.vue'
import EmptyState from '@/components/EmptyState.vue'
import PageNav from '@/components/PageNav.vue'
import PageFooter from '@/components/PageFooter.vue'
import { usePausableInterval } from '@/composables/usePausableInterval'
import { useGuestbookReaderNavigation } from '@/composables/useGuestbookReaderNavigation'
import { useGuestbookReaderPanel } from '@/composables/useGuestbookReaderPanel'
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
  REACTION_PALETTE_V2 as REACTION_EMOJIS,
  parseGuestbookStickers as parseMessageParts,
} from '@/lib/guestbook-stickers'
import {
  classifyGuestbookSubmitFailure,
  cloneGuestbookReplyTarget,
  describeGuestbookPublishSuccess,
  insertGuestbookMention,
  prepareGuestbookDraft,
  sameGuestbookDraft,
  type GuestbookDraftSnapshot,
  type GuestbookReplyTarget,
  type GuestbookSubmitState,
} from '@/lib/guestbook-composer'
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

const GuestbookThreadNode = defineAsyncComponent(() => import('@/components/guestbook/asyncPanels').then((m) => m.GuestbookThreadNode))
const GuestbookComposer = defineAsyncComponent(() => import('@/components/guestbook/asyncPanels').then((m) => m.GuestbookComposer))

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
  void rootNavigation.step('next')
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
const wallTab = ref<'all' | 'hot'>('all')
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
}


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

const {
  open: readerOptionsOpen, stage: readerOptionsStage, component: readerOptionsComponent,
  trigger: readerOptionsTrigger, region: readerOptionsRegion,
  toggle: toggleReaderOptions, close: closeReaderOptions, retry: retryReaderOptions,
  onKeydown: onReaderOptionsKeydown,
} = useGuestbookReaderPanel(() => import('@/components/guestbook/GuestbookReaderOptions.vue').then((m) => m.default))
const rootNavigation = useGuestbookReaderNavigation({
  ids: () => [...pinnedMessages.value, ...unpinnedMessages.value].map((message) => message.id),
  enabled: () => wallTab.value === 'all' && Boolean(filterQuery.value.trim()) && !loading.value,
  context: () => [filterQuery.value, searchScope.value, selectedAuthor.value, sortOrder.value, filteredMessages.value],
  resolve: (id) => wallSection.value?.querySelector<HTMLElement>(`[data-message-id="${id}"]`) ?? null,
  label: () => '匹配主留言线程',
})
const { message: readerNavigationMessage, position: readerMatchPosition, total: readerMatchTotal, pending: readerJumpPending } = rootNavigation
const readerAuthors = computed(() => avatarWallAuthors.value.map((author) => author.nickname))
function setReaderAuthor(author: string | null): void {
  selectedAuthor.value = author
}
const readerOptionSummary = computed(() => {
  const parts = [`${filteredMessages.value.length} 个主留言线程`]
  if (dateFrom.value || dateTo.value) parts.push('日期已限定')
  if (replyFacet.value !== 'all') parts.push('回复状态已限定')
  if (selectedAuthor.value) parts.push(`作者：${selectedAuthor.value}`)
  if (filterMode.value !== 'all') parts.push(`模式：${filterModes.find((item) => item.id === filterMode.value)?.label ?? ''}`)
  return parts.join(' · ')
})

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

function toggleThreadExpanded(threadId: number, expanded?: boolean): void {
  const next = new Set(expandedThreadIds.value)
  const shouldExpand = expanded ?? !next.has(threadId)
  if (shouldExpand) next.add(threadId)
  else next.delete(threadId)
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

const replyTarget = ref<GuestbookReplyTarget | null>(null)
const nickname = ref(safeStorage.get('tangwz:gb-nick') ?? '')
const content = ref('')
const posting = ref(false)
const composerError = ref('')
const composerSuccess = ref('')
const submissionState = ref<GuestbookSubmitState>('idle')
let draftRevision = 0
let disposed = false
let loadId = 0
// A confirmed POST may still be refreshing the list; that is not a pending publish.
const publishPending = computed(() => submissionState.value === 'posting')
// Editing or a later successful POST cannot resolve an earlier uncertain request.
const publishUncertain = ref(false)
const needsLeaveWarning = computed(() => publishPending.value || publishUncertain.value || Boolean(content.value.trim()))

function beforeDraftUnload(event: BeforeUnloadEvent): void {
  if (disposed || !needsLeaveWarning.value) return
  event.preventDefault()
  event.returnValue = ''
}

watch(needsLeaveWarning, (needed) => {
  if (needed) window.addEventListener('beforeunload', beforeDraftUnload)
  else window.removeEventListener('beforeunload', beforeDraftUnload)
}, { flush: 'sync' })

onBeforeRouteLeave(() => {
  if (disposed || !needsLeaveWarning.value) return true
  // Allowing navigation never cancels a request or clears a draft ahead of unmount.
  return window.confirm(publishPending.value
    ? '发布请求仍在等待结果，离开不会撤销请求，留言仍可能发布成功；本页草稿也不会自动恢复。仍要离开吗？'
    : publishUncertain.value
      ? '暂时无法确认留言是否发布成功；离开不会撤销请求，也不会自动重发，本页草稿不会自动恢复。仍要离开吗？'
      : '还有未发布的留言，离开后本页草稿不会自动恢复。仍要离开吗？')
})
/** 刚发布成功的留言 id：列表里高亮一次 */
const freshId = ref<number | null>(null)

function markDraftChanged(): void {
  draftRevision += 1
  composerError.value = ''
  composerSuccess.value = ''
  if (!posting.value) submissionState.value = 'idle'
}

function updateContent(value: string): void {
  if (value === content.value) return
  content.value = value
  markDraftChanged()
}

function updateNickname(value: string): void {
  if (value === nickname.value) return
  nickname.value = value
  markDraftChanged()
}

function currentDraft(): { nickname: string; content: string; target: GuestbookReplyTarget | null; revision: number } {
  return {
    nickname: nickname.value,
    content: content.value,
    target: cloneGuestbookReplyTarget(replyTarget.value),
    revision: draftRevision,
  }
}

function replyTo(message: GuestbookMessage, _isNested = false): void {
  const nick = message.nickname.trim() || '匿名'
  const target = { id: message.id, nickname: nick, content: message.content }
  const mention = insertGuestbookMention(content.value, nick)
  replyTarget.value = target
  draftRevision += 1
  composerSuccess.value = ''
  if (mention.inserted) {
    content.value = mention.text
    composerError.value = ''
  } else if (mention.reason === 'capacity') {
    composerError.value = '当前草稿已接近 500 字，未插入回应提示；原文已保留。'
  } else {
    composerError.value = ''
  }
  if (!posting.value) submissionState.value = 'idle'
}

function cancelReply(): void {
  if (!replyTarget.value) return
  replyTarget.value = null
  markDraftChanged()
}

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
  loadFailed.value = false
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
  window.removeEventListener('beforeunload', beforeDraftUnload)
})

async function submit(): Promise<void> {
  if (posting.value) return
  composerError.value = ''
  composerSuccess.value = ''
  const prepared = prepareGuestbookDraft(nickname.value, content.value)
  if (!prepared.ok) {
    composerError.value = prepared.error
    submissionState.value = 'rejected'
    return
  }

  const snapshot: GuestbookDraftSnapshot = {
    rawNickname: nickname.value,
    rawContent: content.value,
    nickname: prepared.draft.nickname,
    content: prepared.draft.content,
    target: cloneGuestbookReplyTarget(replyTarget.value),
    revision: draftRevision,
  }
  const previousIds = new Set(messages.value.map((message) => message.id))
  posting.value = true
  submissionState.value = 'posting'
  try {
    // Worker 当前只保存公开留言本身；回应对象只用于本页的 @ 提示，不能伪装成服务端线程。
    await postGuestbook(snapshot.nickname, snapshot.content)
    if (disposed) return
    const afterPost = currentDraft()
    const unchanged = sameGuestbookDraft(snapshot, afterPost)
    if (unchanged) {
      content.value = ''
      replyTarget.value = null
      draftRevision += 1
    }
    safeStorage.set('tangwz:gb-nick', snapshot.nickname === '匿名' ? '' : snapshot.nickname)
    submissionState.value = 'confirmed'
    let refreshSucceeded = false
    if (await loadMessages()) {
      refreshSucceeded = true
      freshId.value = messages.value.find((message) =>
        !previousIds.has(message.id) &&
        message.content === snapshot.content &&
        message.nickname === snapshot.nickname,
      )?.id ?? null
    }
    if (!disposed) {
      composerSuccess.value = describeGuestbookPublishSuccess(snapshot.target, !unchanged, refreshSucceeded)
      if (!refreshSucceeded) composerError.value = '公开留言已提交，但当前列表刷新失败；可点击上方重试，不会重复发布。'
    }
  } catch (error) {
    if (!disposed) {
      const failure = classifyGuestbookSubmitFailure(error)
      if (failure.kind === 'uncertain') publishUncertain.value = true
      submissionState.value = failure.kind === 'uncertain' ? 'uncertain' : 'rejected'
      composerError.value = failure.message
    }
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

      <GuestbookComposer
        :content="content"
        :nickname="nickname"
        :reply-target="replyTarget"
        :posting="posting"
        :error="composerError"
        :success="composerSuccess"
        :submission-state="submissionState"
        :messages="messages"
        @update:content="updateContent"
        @update:nickname="updateNickname"
        @cancel-reply="cancelReply"
        @submit="submit"
        @keydown="onComposerKeydown"
      />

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
      <section ref="wallSection" class="wall glass" aria-label="公开留言" :aria-busy="refreshing">
        <div class="wall-title">
          <div class="wall-heading-group">
            <h2>{{ wallTab === 'hot' ? '留言热榜' : '最近留言' }}</h2>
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
            </div>
          </div>
          <div class="wall-actions">
            <span v-if="!loading && (!loadFailed || messages.length)" class="count">
              {{ wallTab === 'hot' ? `Top ${hotLimit}` : `已筛出 ${filteredMessages.length} / 已加载 ${groupedMessages.topLevel.length} 个根留言线程` }}
            </span>
            <button
              v-if="!loading && messages.length > 0"
              :ref="(element) => { readerOptionsTrigger = element as HTMLElement | null }"
              class="sort-btn reader-options-toggle"
              type="button"
              :aria-expanded="readerOptionsOpen"
              aria-controls="guestbook-reader-options"
              @click="toggleReaderOptions"
            >
              {{ readerOptionsOpen ? '收起选项' : '筛选与阅读选项' }}{{ activeFilterChips.length ? ` (${activeFilterChips.length})` : '' }}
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
        <div v-if="!loading && messages.length > 0" class="wall-search">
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
            {{ filteredMessages.length > 0 ? `匹配 ${filteredMessages.length} 个主留言线程` : '无匹配主留言线程' }}
          </span>
          <button
            v-if="filterQuery.trim() && filteredMessages.length > 0 && wallTab === 'all'"
            class="sort-btn search-jump-btn"
            type="button"
            :disabled="readerJumpPending"
            @click="jumpToNextMatch"
          >
            下一条匹配{{ readerMatchPosition ? ` (${readerMatchPosition}/${readerMatchTotal})` : '' }}
          </button>
          <span v-if="filterQuery.trim() && wallTab === 'hot'" class="count">切回全部留言可按显示顺序定位。</span>
          <button v-if="filterQuery" class="clear-btn" type="button" @click="filterQuery = ''">清除</button>
        </div>
        <p v-if="readerNavigationMessage" class="reader-navigation-status" role="status" aria-live="polite" aria-atomic="true">{{ readerNavigationMessage }}</p>
        <div
          v-if="!loading && messages.length > 0"
          id="guestbook-reader-options"
          :ref="(element) => { readerOptionsRegion = element as HTMLElement | null }"
          :hidden="!readerOptionsOpen"
          class="reader-options-region"
          role="region"
          tabindex="-1"
          aria-label="筛选与阅读选项"
          @keydown="onReaderOptionsKeydown"
        >
          <p v-if="readerOptionsStage === 'loading'" role="status">正在加载阅读选项…</p>
          <div v-else-if="readerOptionsStage === 'error'" role="alert">
            阅读选项暂时未能加载，仍可搜索和阅读留言。
            <button class="retry-btn" type="button" @click="retryReaderOptions">重试加载选项</button>
          </div>
          <component
            :is="readerOptionsComponent"
            v-if="readerOptionsOpen && readerOptionsComponent"
            v-model:date-from="dateFrom"
            v-model:date-to="dateTo"
            v-model:search-scope="searchScope"
            v-model:reply-facet="replyFacet"
            v-model:filter-mode="filterMode"
            v-model:only-featured="onlyFeatured"
            v-model:sort-order="sortOrder"
            :modes="filterModes"
            :reply-facets="replyFacets"
            :authors="readerAuthors"
            :selected-author="selectedAuthor"
            :history="searchHistory"
            :featured-count="featuredIds.length"
            :reply-notify-enabled="replyNotifyEnabled"
            :unread-count="unreadReplyCount"
            :expanded-count="expandedThreadCount"
            :thread-count="threadedRootIds.length"
            :all-expanded="allThreadsExpanded"
            :reactions="reactionSummary.counts"
            :reaction-total="reactionSummary.total"
            :top-reaction="reactionSummary.top"
            :active-reaction="activeReactionFilter"
            @select-author="setReaderAuthor"
            @select-history="filterQuery = $event"
            @remove-history="removeSearchHistoryItem"
            @clear-history="clearSearchHistory"
            @toggle-notify="toggleReplyNotify"
            @mark-read="markRepliesRead"
            @toggle-expand="toggleAllThreadsExpanded"
            @select-reaction="toggleReactionFilter"
            @close="closeReaderOptions(true)"
          />
        </div>
        <div v-if="!loading && messages.length > 0" class="wall-filters" aria-label="当前阅读范围">
          <p id="guestbook-date-range-help" class="filter-semantics">
            已加载 {{ groupedMessages.topLevel.length }} 个根留言线程，本浏览器显示范围内有 {{ visibleThreads.topLevel.length }} 个；{{ readerOptionSummary }}。
            日期按访客浏览器本地日历筛选主留言发布时间（起止日均包含，不按回复日期筛选）；仅本浏览器当前可见的回复参与搜索、回复状态和未读数。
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
        <div v-if="loading" class="sk-list" aria-hidden="true">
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
              tabindex="-1"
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
                <RouterLink class="gb-cross-link" :to="{ path: '/trips', query: { view: 'places', date: String(message.created_at || '').slice(0, 10), highlight: message.nickname } }">查看同日足迹</RouterLink>
                <RouterLink class="gb-cross-link" :to="{ path: '/memories', query: { date: String(message.created_at || '').slice(0, 10), highlight: message.nickname } }">查看同日年鉴</RouterLink>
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
                @toggle-expand="toggleThreadExpanded(message.id, $event)"
              />
            </li>
          </ul>
        </div>
        <ul v-if="unpinnedMessages.length > 0" class="message-list">
          <li
            v-for="(message, i) in unpinnedMessages"
            :key="message.id"
            :data-message-id="message.id"
            tabindex="-1"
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
                <RouterLink class="gb-cross-link" :to="{ path: '/trips', query: { view: 'places', date: String(message.created_at || '').slice(0, 10), highlight: message.nickname } }">查看同日足迹</RouterLink>
                <RouterLink class="gb-cross-link" :to="{ path: '/memories', query: { date: String(message.created_at || '').slice(0, 10), highlight: message.nickname } }">查看同日年鉴</RouterLink>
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
              @toggle-expand="toggleThreadExpanded(message.id, $event)"
            />
          </li>
        </ul>
        </template>
      </section>

      <PageFooter class="enter" style="--d: 0.3s" />
      <BackTop />
    </main>
  </div>
</template>

<style scoped>
.guestbook-page{min-height:100dvh;position:relative;z-index:1;display:flex;flex-direction:column;padding:4vh 16px 0}
.container,.avatar-wall,.wall,.sk-list,.message-list,.sk-card,.pinned-section{display:grid}
.container{width:min(680px,100%);margin:0 auto;flex:1;grid-template-columns:minmax(0,1fr);gap:20px;align-content:start}
.gb-title{font-size:30px;font-weight:700;background:linear-gradient(120deg,#a5b4fc,#e879f9 60%,#f472b6);-webkit-background-clip:text;background-clip:text;color:transparent}
.gb-sub{margin-top:4px;font-size:13.5px;color:rgba(255,255,255,.72)}
.avatar-wall,.wall{padding:20px 24px;gap:14px}
.wall-title,.pinned-heading,.message-head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
.wall-title{color:var(--text-strong);font-weight:600}
.wall-title h2{font-size:17px}
.wall-actions,.message-author,.message-meta,.message-reactions,.wall-heading-group{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap}
.hint,.wall-tooltip span,.sticker-label{font-size:11.5px;color:rgba(255,255,255,.82)}
.gb-linkage-banner{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;border-radius:12px;background:rgba(251,191,36,.16);border:1px solid rgba(251,191,36,.5);color:#fef3c7;font-size:.875rem}
.gb-linkage-close{min-height:44px;min-width:44px;padding:0 12px;border-radius:8px;border:1px solid rgba(254,243,199,.4);background:transparent;color:#fef3c7;cursor:pointer}
.is-linkage-highlight{outline:2px solid #fbbf24;outline-offset:2px;background:rgba(251,191,36,.1)}
.gb-cross-link{display:inline-flex;align-items:center;min-height:44px;padding:0 8px;font-size:12px;color:#fde68a;text-decoration:underline}
.guestbook-page :deep(button:focus-visible),.guestbook-page :deep(a:focus-visible),.guestbook-page :deep(input:focus-visible),.guestbook-page :deep(textarea:focus-visible){outline:2px solid #fbbf24;outline-offset:2px}
@media (max-width:640px){.guestbook-page :deep(button),.guestbook-page :deep(.reaction-btn){min-height:44px;min-width:44px}}
.search-field,.btn,.icon-btn,.clear-btn,.retry-btn{min-height:44px}
.count,.reaction-count,.wall-count,.message-time{font-size:12px;color:rgba(255,255,255,.68);font-variant-numeric:tabular-nums}
.btn{padding:9px 20px;border-radius:12px;border:1px solid rgba(255,255,255,.25);background:linear-gradient(145deg,#818cf8,#6366f1 55%,#d946ef);color:#fff;font-weight:600;cursor:pointer}
.btn:disabled{opacity:.55;cursor:wait}
.icon-btn,.clear-btn{min-width:44px;padding:0 10px;display:inline-grid;place-items:center;border-radius:8px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:var(--text-normal);font-size:12.5px;cursor:pointer}
.spinning{animation:spin .9s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.wall-search,.avatar-wall-grid{display:flex;flex-wrap:wrap;gap:8px}
.error,.success{padding:6px 10px;border-inline-start:2px solid currentColor;font-size:13px}
.error{color:var(--danger);background:rgba(127,29,29,.18)}
.success{color:var(--success);background:rgba(6,78,59,.2)}
.retry-btn{border:0;background:none;color:var(--accent);font-size:12.5px;cursor:pointer}
.empty{color:rgba(255,255,255,.7);font-size:13.5px}
.sk-list,.message-list{list-style:none;margin:0;padding:0;gap:10px}
.sk-list{display:grid;gap:10px}
.sk-card,.message{min-width:0;padding:14px 16px;border-radius:var(--radius-chip);background:rgba(8,14,32,.3);border:1px solid rgba(255,255,255,.08)}
.sk-card{display:grid;gap:10px}
.guestbook-page-loading{margin:0;padding:8px 0;color:var(--text-strong);font-size:.9rem;line-height:1.6}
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
@media (max-width:560px){.avatar-wall,.wall{padding-inline:16px}}
.reader-options-region{display:grid;gap:10px;padding:12px;border:1px solid rgba(255,255,255,.1);border-radius:12px;background:rgba(255,255,255,.035)}
.reader-options-region[hidden]{display:none}
.guestbook-page .message[tabindex="-1"]:focus,.guestbook-page .reader-options-region:focus{outline:2px solid var(--accent-soft,#a5b4fc);outline-offset:2px}
@media (forced-colors: active){.guestbook-page .message[tabindex="-1"]:focus,.guestbook-page .reader-options-region:focus{outline-color:Highlight}}
.reader-navigation-status{margin:0;padding:6px 10px;border-inline-start:2px solid var(--accent,#a5b4fc);color:var(--text-normal,rgba(255,255,255,.82));font-size:12px}
mark.search-hit{background:rgba(251,191,36,.32);color:inherit;padding:0 2px;border-radius:4px}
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
@media(max-width:560px){.reset-filters-btn{justify-self:start}}
</style>
