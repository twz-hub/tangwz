<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import type { GuestbookMessage } from '@/lib/api'
import { useCopyActionFeedback } from '@/composables/useCopyActionFeedback'
import { useGuestbookReaderNavigation } from '@/composables/useGuestbookReaderNavigation'
import { safeStorage } from '@/utils'
import {
  analyzeThreadConversation,
  buildCollapsedBranchStorageKey,
  buildCollapsedThreadPreview,
  buildGuestbookThreadTree,
  buildParticipantReplyChainDigest,
  buildReplyMentionPreview,
  buildSmartThreadDigest,
  buildThreadLastReadStorageKey,
  buildThreadMarkdownTranscript,
  collapseAllDeepBranches,
  computeAutoCollapsedBranches,
  computeThreadActivityBadge,
  computeThreadDepthSpan,
  countRecentReplies,
  countUnreadReplies,
  countUnreadRepliesByDepth,
  countVisibleThreadReplies,
  expandAllBranches,
  extractReplyTargetContext,
  findFirstUnreadReplyId,
  findMatchingReplyIds,
  findMostRecentReplyId,
  flattenThreadReplies,
  formatCollapsedBranchSummary,
  formatCollapsedOverviewLabel,
  formatQuoteReplySnippet,
  formatRecentRepliesBadge,
  formatReplyChainQuote,
  formatReplyPermalinkHash,
  formatThreadDepthSummary,
  formatThreadMatchBadge,
  formatThreadParticipantOverview,
  formatUnreadRepliesBadge,
  isRecentReply,
  isUnreadReply,
  parseCollapsedBranchIds,
  parseReplyPermalinkHash,
  parseThreadLastReadAt,
  resolveMatchNavigationIndex,
  resolveSiblingReplyId,
  resolveThreadAuthorBadge,
  serializeCollapsedBranchIds,
  sortWithPinnedReply,
  summarizeCollapsedBranchOverview,
  summarizeGuestbookThread,
  summarizeThreadParticipants,
  toggleBranchId,
  type ThreadSortMode,
} from '@/lib/guestbook-replies'

const props = withDefaults(
  defineProps<{
    rootMessage: GuestbookMessage
    allMessages: GuestbookMessage[]
    replies: GuestbookMessage[]
    timeAgo: (ts: number) => string
    activeReplyId?: number | null
    expanded?: boolean
  }>(),
  {
    activeReplyId: null,
    expanded: true,
  },
)

const emit = defineEmits<{
  reply: [message: GuestbookMessage, isNested: boolean]
  'toggle-expand': [expanded: boolean]
}>()

const BOOKMARK_STORAGE_KEY = 'tangwz:gb-thread-bookmarks'

const GUESTBOOK_STICKERS = [
  { key: '抱抱', token: '[抱抱]', icon: '🫂', kaomoji: '(つ´ω`)つ' },
  { key: '比心', token: '[比心]', icon: '🫶', kaomoji: '(｡･ω･｡)ﾉ♡' },
  { key: '加油', token: '[加油]', icon: '💪', kaomoji: '٩(ˊᗜˋ*)و' },
  { key: '贴贴', token: '[贴贴]', icon: '✨', kaomoji: '(˘³˘)♥' },
  { key: '打卡', token: '[打卡]', icon: '📌', kaomoji: '(•̀ᴗ•́)و' },
  { key: '干杯', token: '[干杯]', icon: '🥂', kaomoji: '( ^_^)／▼' },
] as const

const STICKER_MAP = new Map<string, (typeof GUESTBOOK_STICKERS)[number]>(
  GUESTBOOK_STICKERS.map((s) => [s.token, s]),
)
const STICKER_RE = /(\[(?:抱抱|比心|加油|贴贴|打卡|干杯)\])/g

type MessagePart =
  | { type: 'text'; value: string }
  | { type: 'sticker'; sticker: (typeof GUESTBOOK_STICKERS)[number] }

function parseMessageParts(text: string): MessagePart[] {
  const parts: MessagePart[] = []
  for (const seg of text.split(STICKER_RE)) {
    if (!seg) continue
    const sticker = STICKER_MAP.get(seg)
    if (sticker) {
      parts.push({ type: 'sticker', sticker })
    } else {
      parts.push({ type: 'text', value: seg })
    }
  }
  return parts
}

function loadBookmarkedIds(): number[] {
  try {
    const raw = safeStorage.get(BOOKMARK_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((v): v is number => typeof v === 'number') : []
  } catch {
    return []
  }
}

const DEFAULT_COLLAPSED_THRESHOLD = 3
const CopyActionFeedback = defineAsyncComponent(() => import('@/components/CopyActionFeedback.vue'))
const { state: copyState, message: copyMessage, manualText: copyManualText, copyText: writeCopyText, reset: resetCopyFeedback } = useCopyActionFeedback()
const threadRegion = ref<HTMLElement | null>(null)
const threadOptionsTrigger = ref<HTMLButtonElement | null>(null)
const threadOptionsRegion = ref<HTMLElement | null>(null)
const threadOptionsId = `guestbook-thread-options-${useId()}`
let threadOptionsRevision = 0
let disposed = false

const sortMode = ref<ThreadSortMode>('oldest')
const selectedAuthor = ref<string | null>(null)
const onlyOpReplies = ref(false)
const onlyUnread = ref(false)
const onlyBookmarked = ref(false)
const threadQuery = ref('')
const threadOptionsOpen = ref(false)
const bookmarkedIds = ref<number[]>(loadBookmarkedIds())
const bookmarkedSet = computed(() => new Set(bookmarkedIds.value))

const isThreadExpanded = ref(props.expanded)
const collapsedBranchIds = ref<Set<number>>(new Set())
const contextTargetId = ref<number | null>(null)
const highlightedFloorId = ref<number | null>(null)

const matchingReplyIds = computed(() =>
  findMatchingReplyIds(flattenedReplies.value, threadQuery.value),
)
const currentMatchIndex = computed(() =>
  highlightedFloorId.value !== null ? matchingReplyIds.value.indexOf(highlightedFloorId.value) : -1,
)
const threadMatchBadge = computed(() =>
  formatThreadMatchBadge(matchingReplyIds.value.length, currentMatchIndex.value),
)

function jumpToMatch(direction: 'prev' | 'next'): void {
  const nav = resolveMatchNavigationIndex(
    matchingReplyIds.value,
    highlightedFloorId.value,
    direction,
  )
  if (nav.targetId !== null) {
    jumpToFloor(nav.targetId)
  }
}
const pinnedReplyId = ref<number | null>(null)
const lastReadAt = ref<number>(0)

const rootAuthor = computed(() => props.rootMessage.nickname.trim() || '匿名')

const combinedMessages = computed<GuestbookMessage[]>(() => {
  if (props.allMessages.length > 0) return props.allMessages
  return [props.rootMessage, ...props.replies]
})

const threadSummary = computed(() =>
  summarizeGuestbookThread(combinedMessages.value, props.rootMessage.id),
)

const threadAnalytics = computed(() =>
  analyzeThreadConversation(combinedMessages.value, props.rootMessage.id),
)

const participantStats = computed(() =>
  summarizeThreadParticipants(combinedMessages.value, props.rootMessage.id),
)

const activityBadge = computed(() =>
  computeThreadActivityBadge(threadAnalytics.value),
)

const smartDigest = computed(() =>
  buildSmartThreadDigest(combinedMessages.value, props.rootMessage.id),
)

const hasCollapsedBranches = computed(() => collapsedBranchIds.value.size > 0)

const threadTree = computed(() =>
  buildGuestbookThreadTree(combinedMessages.value, props.rootMessage.id),
)

const flattenedReplies = computed(() => {
  const base = flattenThreadReplies(threadTree.value, {
    sort: sortMode.value,
    filterAuthor: selectedAuthor.value,
    collapseIds: collapsedBranchIds.value,
    maxVisualDepth: 3,
    rootAuthor: rootAuthor.value,
    onlyOpReplies: onlyOpReplies.value,
    onlyBookmarkedIds: onlyBookmarked.value ? bookmarkedSet.value : null,
    searchQuery: threadQuery.value,
  })
  if (!onlyUnread.value) return base
  return base.filter((node) => countUnreadReplies([node], lastReadAt.value) > 0)
})

const depthSummary = computed(() => formatThreadDepthSummary(flattenedReplies.value))
const collapsedBranchSummary = computed(() => formatCollapsedBranchSummary(flattenedReplies.value))
const participantChainDigest = computed(() => buildParticipantReplyChainDigest(flattenedReplies.value))
const participantOverview = computed(() => formatThreadParticipantOverview(participantStats.value))
const recentRepliesBadge = computed(() =>
  formatRecentRepliesBadge(countRecentReplies(flattenedReplies.value)),
)
const unreadDepthBreakdown = computed(() =>
  countUnreadRepliesByDepth(flattenedReplies.value, lastReadAt.value),
)
const unreadRepliesBadge = computed(() =>
  formatUnreadRepliesBadge(
    unreadDepthBreakdown.value.direct + unreadDepthBreakdown.value.nested,
    unreadDepthBreakdown.value,
  ),
)
const threadDepthSpan = computed(() => computeThreadDepthSpan(flattenedReplies.value))
const collapsedOverviewLabel = computed(() =>
  formatCollapsedOverviewLabel(summarizeCollapsedBranchOverview(flattenedReplies.value)),
)

const latestReplyId = computed(() => findMostRecentReplyId(flattenedReplies.value))

function jumpToLatestReply() {
  if (latestReplyId.value === null) return
  jumpToFloor(latestReplyId.value)
}

const hasThreadFilter = computed(() =>
  Boolean(
    selectedAuthor.value ||
      onlyOpReplies.value ||
      onlyUnread.value ||
      onlyBookmarked.value ||
      threadQuery.value.trim(),
  ),
)

const displayedReplies = computed(() => {
  const list = sortWithPinnedReply(flattenedReplies.value, pinnedReplyId.value)
  if (isThreadExpanded.value || hasThreadFilter.value || list.length <= DEFAULT_COLLAPSED_THRESHOLD) {
    return list
  }
  return list.slice(0, DEFAULT_COLLAPSED_THRESHOLD)
})

const activeContext = computed(() => {
  if (contextTargetId.value === null) return null
  return extractReplyTargetContext(combinedMessages.value, contextTargetId.value)
})

const visibilityStats = computed(() => countVisibleThreadReplies(flattenedReplies.value))

const unreadCount = computed(() => countUnreadReplies(flattenedReplies.value, lastReadAt.value))

const firstUnreadReplyId = computed(() =>
  findFirstUnreadReplyId(flattenedReplies.value, lastReadAt.value),
)

function markThreadAsRead(): void {
  const latestTs = threadSummary.value.latestReplyAt ?? Date.now()
  const nextTs = Math.max(latestTs, Date.now())
  lastReadAt.value = nextTs
  safeStorage.set(buildThreadLastReadStorageKey(props.rootMessage.id), String(nextTs))
}

function jumpToFirstUnread(): void {
  if (firstUnreadReplyId.value !== null) {
    jumpToFloor(firstUnreadReplyId.value)
  }
}

// Navigation may reveal the three-reply preview, but never clears an author/query
// filter or a collapsed branch. A hidden destination is reported, not substituted.
const floorNavigation = useGuestbookReaderNavigation({
  ids: () => flattenedReplies.value.map((node) => node.message.id),
  enabled: () => threadSummary.value.totalReplies > 0,
  context: () => [props.rootMessage.id, sortMode.value, selectedAuthor.value,
    onlyOpReplies.value, onlyUnread.value, onlyBookmarked.value, threadQuery.value,
    [...collapsedBranchIds.value].sort((a, b) => a - b).join(','),
    [...bookmarkedIds.value].sort((a, b) => a - b).join(','), pinnedReplyId.value,
    lastReadAt.value],
  prepare: (id) => {
    if (!isThreadExpanded.value) emit('toggle-expand', true)
    isThreadExpanded.value = true
    highlightedFloorId.value = id
  },
  resolve: (id) => threadRegion.value?.querySelector<HTMLElement>(
    `[id="${formatReplyPermalinkHash(props.rootMessage.id, id).slice(1)}"]`,
  ) ?? null,
  label: (id) => {
    const floor = flattenedReplies.value.find((node) => node.message.id === id)?.floorNumber
    return floor ? `第 ${floor} 楼` : '目标回复'
  },
})
const { message: floorNavigationMessage } = floorNavigation

function applyPermalinkHighlightFromHash(): void {
  if (typeof window === 'undefined') return
  const parsed = parseReplyPermalinkHash(window.location.hash)
  if (parsed && parsed.rootId === props.rootMessage.id) {
    isThreadExpanded.value = true
    highlightedFloorId.value = parsed.replyId
  }
}

watch(
  () => props.rootMessage.id,
  (rootId) => {
    selectedAuthor.value = null
    onlyOpReplies.value = false
    onlyUnread.value = false
    onlyBookmarked.value = false
    threadQuery.value = ''
    contextTargetId.value = null
    highlightedFloorId.value = null
    pinnedReplyId.value = null
    threadOptionsOpen.value = false
    threadOptionsRevision++
    isThreadExpanded.value = props.expanded
    floorNavigation.cancel()
    resetCopyFeedback()
    collapsedBranchIds.value = parseCollapsedBranchIds(
      safeStorage.get(buildCollapsedBranchStorageKey(rootId)),
    )
    lastReadAt.value = parseThreadLastReadAt(
      safeStorage.get(buildThreadLastReadStorageKey(rootId)),
    )
    applyPermalinkHighlightFromHash()
  },
  { immediate: true, flush: 'sync' },
)
watch(() => props.expanded, (expanded) => {
  isThreadExpanded.value = expanded
})
watch(threadOptionsOpen, (open) => {
  if (!open) resetCopyFeedback()
}, { flush: 'sync' })

async function closeThreadOptions(restoreFocus = false): Promise<void> {
  if (!threadOptionsOpen.value) return
  const active = typeof document === 'undefined' ? null : document.activeElement
  const returnFocus = restoreFocus || (active !== null && Boolean(threadOptionsRegion.value?.contains(active)))
  threadOptionsOpen.value = false
  const request = ++threadOptionsRevision
  await nextTick()
  if (disposed || request !== threadOptionsRevision || threadOptionsOpen.value || !returnFocus
    || (typeof document !== 'undefined' && document.hidden)) return
  if (threadOptionsTrigger.value?.isConnected) threadOptionsTrigger.value.focus({ preventScroll: true })
}

function toggleThreadOptions(): void {
  if (disposed || (typeof document !== 'undefined' && document.hidden)) return
  if (threadOptionsOpen.value) void closeThreadOptions()
  else {
    threadOptionsRevision++
    threadOptionsOpen.value = true
  }
}

function onThreadOptionsKeydown(event: KeyboardEvent): void {
  if (!threadOptionsOpen.value || event.key !== 'Escape' || event.isComposing
    || event.keyCode === 229 || event.defaultPrevented) return
  event.preventDefault()
  event.stopPropagation()
  void closeThreadOptions(true)
}

function onVisibilityChange(): void {
  if (!document.hidden) return
  void closeThreadOptions()
  resetCopyFeedback()
}
onMounted(() => document.addEventListener('visibilitychange', onVisibilityChange))
onBeforeUnmount(() => {
  disposed = true
  threadOptionsRevision++
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange)
})

function toggleMainThreadExpansion(): void {
  const expanded = !isThreadExpanded.value
  floorNavigation.cancel()
  isThreadExpanded.value = expanded
  emit('toggle-expand', expanded)
}

function toggleFloorBookmark(msgId: number): void {
  const exists = bookmarkedIds.value.includes(msgId)
  const next = exists
    ? bookmarkedIds.value.filter((id) => id !== msgId)
    : [msgId, ...bookmarkedIds.value]
  bookmarkedIds.value = next
  safeStorage.set(BOOKMARK_STORAGE_KEY, JSON.stringify(next))
}

async function copyPayload(text: string, success: string): Promise<void> {
  await writeCopyText(text, {
    success,
    manual: '浏览器未允许自动复制。文本已保留，请点选下方文本框后手动复制。',
    empty: '没有可复制的内容。',
  })
}

async function copyThreadTranscript(): Promise<void> {
  const markdown = buildThreadMarkdownTranscript(
    combinedMessages.value,
    props.rootMessage.id,
    props.timeAgo,
  )
  if (markdown) await copyPayload(markdown, '已复制对话纪要')
}

function persistCollapsedBranches(ids: ReadonlySet<number>): void {
  safeStorage.set(
    buildCollapsedBranchStorageKey(props.rootMessage.id),
    serializeCollapsedBranchIds(ids),
  )
}

function toggleBranchCollapse(id: number): void {
  collapsedBranchIds.value = toggleBranchId(collapsedBranchIds.value, id)
  persistCollapsedBranches(collapsedBranchIds.value)
}

function collapseDeepBranches(): void {
  const auto = computeAutoCollapsedBranches(threadTree.value, 2)
  collapsedBranchIds.value = auto.size > 0 ? auto : collapseAllDeepBranches(threadTree.value, 1)
  persistCollapsedBranches(collapsedBranchIds.value)
}

function expandAllThreadBranches(): void {
  collapsedBranchIds.value = expandAllBranches()
  persistCollapsedBranches(collapsedBranchIds.value)
}

async function copyQuoteSnippet(msg: GuestbookMessage): Promise<void> {
  await copyPayload(formatQuoteReplySnippet(msg), '已复制引用')
}

function togglePinnedReply(replyId: number): void {
  pinnedReplyId.value = pinnedReplyId.value === replyId ? null : replyId
}

async function copyReplyPermalink(replyId: number): Promise<void> {
  const hash = formatReplyPermalinkHash(props.rootMessage.id, replyId)
  const url = typeof window !== 'undefined'
    ? `${window.location.origin}${window.location.pathname}${hash}`
    : hash
  await copyPayload(url, '已复制楼层链接')
}

async function copyContextChainQuote(): Promise<void> {
  if (!activeContext.value) return
  const text = formatReplyChainQuote(activeContext.value.chain)
  if (text) await copyPayload(text, '已复制对话链')
}

function toggleAuthorFilter(name: string): void {
  selectedAuthor.value = selectedAuthor.value === name ? null : name
}

function toggleContextChain(id: number): void {
  if (contextTargetId.value === id) {
    contextTargetId.value = null
    highlightedFloorId.value = null
    pinnedReplyId.value = null
  } else {
    contextTargetId.value = id
    isThreadExpanded.value = true
  }
}

function jumpToFloor(targetId: number): Promise<boolean> {
  return floorNavigation.goTo(targetId)
}

function focusParentMessage(parentId: number, currentId: number): void {
  isThreadExpanded.value = true
  highlightedFloorId.value = parentId === props.rootMessage.id ? currentId : parentId
  toggleContextChain(currentId)
}

function resetThreadFilters(): void {
  selectedAuthor.value = null
  onlyOpReplies.value = false
  onlyUnread.value = false
  onlyBookmarked.value = false
  threadQuery.value = ''
}

const SORT_OPTIONS: ReadonlyArray<{ id: ThreadSortMode; label: string }> = [
  { id: 'oldest', label: '最早楼层' },
  { id: 'newest', label: '最新优先' },
  { id: 'author_first', label: '楼主优先' },
  { id: 'most_replies', label: '热议子支' },
]
</script>

<template>
  <div v-if="threadSummary.totalReplies > 0" ref="threadRegion" class="gb-thread-v2" aria-label="楼中楼回复讨论区">
    <!-- 顶部楼中楼统计与工具栏 -->
    <div class="gb-thread-toolbar">
      <div class="gb-thread-stats">
        <span class="gb-stat-badge" :class="`is-heat-${activityBadge.level}`" :title="smartDigest">
          {{ activityBadge.label }}
        </span>
        <span class="gb-stat-pill" :title="participantOverview || participantChainDigest || undefined">
          共 {{ threadSummary.totalReplies }} 条回复 · {{ threadSummary.participantCount }} 人参与
        </span>
        <span v-if="unreadCount === 0" class="gb-stat-pill">已全部阅读</span>
        <button
          v-if="selectedAuthor"
          type="button"
          class="gb-stat-pill"
          title="点击清除作者筛选"
          @click="selectedAuthor = null"
        >
          仅看 {{ selectedAuthor }} ×
        </button>
        <span v-if="unreadCount > 0 && unreadDepthBreakdown.nested > 0" class="gb-stat-pill">
          含 {{ unreadDepthBreakdown.nested }} 条嵌套未读
        </span>
        <span v-if="unreadCount > 0 && unreadDepthBreakdown.direct > 0" class="gb-stat-pill">
          含 {{ unreadDepthBreakdown.direct }} 条直属未读
        </span>
        <span v-if="recentRepliesBadge" class="gb-stat-badge is-recent">
          {{ recentRepliesBadge }}
        </span>
        <span
          v-if="unreadRepliesBadge"
          class="gb-stat-badge is-unread"
          :title="`直属 ${unreadDepthBreakdown.direct} · 楼中楼 ${unreadDepthBreakdown.nested}`"
        >
          {{ unreadRepliesBadge }}
        </span>
        <span v-if="threadDepthSpan.maxDepth >= 2" class="gb-stat-pill">
          最深 {{ threadDepthSpan.maxDepth }} 层
        </span>
        <span v-if="collapsedOverviewLabel" class="gb-stat-pill">
          {{ collapsedOverviewLabel }}
        </span>
        <span v-if="collapsedBranchSummary" class="gb-stat-pill">
          {{ collapsedBranchSummary }}
        </span>
        <span v-if="threadSummary.hasSubThreads" class="gb-stat-badge" :title="depthSummary">
          含多级楼中楼 (L{{ threadSummary.maxDepth }})
        </span>
        <button
          v-if="unreadCount > 0"
          type="button"
          class="gb-stat-badge is-unread"
          title="点击跳转到第一条未读回复"
          @click="jumpToFirstUnread"
        >
          未读 {{ unreadCount }}
        </button>
        <span v-if="threadAnalytics.opReplyCount > 0" class="gb-stat-badge is-op">
          楼主回应 {{ threadAnalytics.opResponseRatePct }}%
        </span>
        <span v-if="threadAnalytics.dialoguePairs.length > 0" class="gb-stat-pill">
          往返对话 {{ threadAnalytics.dialoguePairs[0]!.authorA }} ⇄ {{ threadAnalytics.dialoguePairs[0]!.authorB }} ({{ threadAnalytics.dialoguePairs[0]!.exchanges }})
        </span>
      </div>

      <div class="gb-thread-controls">
        <button
          type="button"
          class="gb-ctrl-chip"
          :aria-expanded="isThreadExpanded"
          @click="toggleMainThreadExpansion"
        >
          {{ isThreadExpanded ? '收起楼中楼' : `展开楼中楼 (${replies.length})` }}
        </button>
        <button v-if="unreadCount > 0" type="button" class="gb-ctrl-chip" @click="jumpToFirstUnread">
          跳到首条未读
        </button>
        <button
          type="button"
          class="gb-ctrl-chip"
          ref="threadOptionsTrigger"
          :aria-expanded="threadOptionsOpen"
          :aria-controls="threadOptionsId"
          @click="toggleThreadOptions"
        >
          {{ threadOptionsOpen ? '收起楼层选项' : '楼层阅读选项' }}
        </button>
      </div>
    </div>
    <div v-if="floorNavigationMessage" class="gb-navigation-status" role="status" aria-live="polite">
      {{ floorNavigationMessage }}
    </div>
    <div
      :id="threadOptionsId" ref="threadOptionsRegion" :hidden="!threadOptionsOpen"
      class="gb-thread-options" role="region" aria-label="楼中楼阅读选项"
      @keydown="onThreadOptionsKeydown"
    >
      <div v-if="threadSummary.totalReplies >= 2" class="gb-sort-Switch" role="group" aria-label="楼中楼排序方式">
        <span class="gb-bar-label">排序</span>
        <button
          v-for="opt in SORT_OPTIONS" :key="opt.id" type="button" class="gb-ctrl-chip"
          :class="{ 'is-active': sortMode === opt.id }" :aria-pressed="sortMode === opt.id"
          @click="sortMode = opt.id"
        >{{ opt.label }}</button>
      </div>
      <div class="gb-thread-option-row">
        <button v-if="latestReplyId !== null" type="button" class="gb-ctrl-chip" @click="jumpToLatestReply">定位最新</button>
        <button type="button" class="gb-ctrl-chip" :class="{ 'is-active': onlyOpReplies }" :aria-pressed="onlyOpReplies" @click="onlyOpReplies = !onlyOpReplies">只看楼主</button>
        <button v-if="unreadCount > 0 || onlyUnread" type="button" class="gb-ctrl-chip" :class="{ 'is-active': onlyUnread }" :aria-pressed="onlyUnread" @click="onlyUnread = !onlyUnread">只看未读 ({{ unreadCount }})</button>
        <button type="button" class="gb-ctrl-chip" :class="{ 'is-active': onlyBookmarked }" :aria-pressed="onlyBookmarked" @click="onlyBookmarked = !onlyBookmarked">★ 书签楼层</button>
        <button v-if="isThreadExpanded && threadSummary.hasSubThreads" type="button" class="gb-ctrl-chip" :class="{ 'is-active': hasCollapsedBranches }" @click="hasCollapsedBranches ? expandAllThreadBranches() : collapseDeepBranches()">{{ hasCollapsedBranches ? '全部展开' : '折叠深层' }}</button>
        <button v-if="unreadCount > 0" type="button" class="gb-ctrl-chip" @click="markThreadAsRead">标为已读</button>
        <button type="button" class="gb-ctrl-chip" @click="copyThreadTranscript">复制对话纪要</button>
      </div>
      <button type="button" class="gb-ctrl-chip" @click="closeThreadOptions(true)">收起楼层选项（保留筛选）</button>
    </div>
    <CopyActionFeedback
      v-if="copyState !== 'idle'"
      :state="copyState" :message="copyMessage" :text="copyManualText"
      @dismiss="resetCopyFeedback"
    />

    <!-- 参与者胶囊筛选与楼内检索栏 -->
    <div v-if="threadSummary.totalReplies >= 2" class="gb-participants-bar" role="group" aria-label="按本楼层参与者与关键词筛选">
      <template v-if="participantStats.length > 1">
        <span class="gb-bar-label">参与者：</span>
        <button
          v-for="p in participantStats"
          :key="p.nickname"
          type="button"
          class="gb-participant-chip"
          :class="{ 'is-active': selectedAuthor === p.nickname }"
          :aria-pressed="selectedAuthor === p.nickname"
          @click="toggleAuthorFilter(p.nickname)"
        >
          <span>{{ p.nickname }} ({{ p.replyCount }})</span>
          <span v-if="p.isOp" class="gb-op-tag">楼主</span>
        </button>
      </template>

      <input
        v-model="threadQuery"
        type="search"
        class="gb-thread-search"
        placeholder="搜楼内关键词或 #楼层…"
        aria-label="搜索本楼回复"
      />

      <span v-if="threadMatchBadge" class="gb-thread-match-nav" role="status" aria-live="polite">
        <span class="gb-thread-match-badge">{{ threadMatchBadge }}</span>
        <button
          type="button"
          class="gb-match-btn"
          title="上一条匹配"
          aria-label="上一条匹配"
          @click="jumpToMatch('prev')"
        >
          ↑
        </button>
        <button
          type="button"
          class="gb-match-btn"
          title="下一条匹配"
          aria-label="下一条匹配"
          @click="jumpToMatch('next')"
        >
          ↓
        </button>
      </span>

      <button
        v-if="hasThreadFilter"
        type="button"
        class="gb-clear-chip"
        @click="resetThreadFilters"
      >
        显示全部
      </button>
    </div>

    <!-- 内联对话上下文链回溯框 -->
    <div v-if="activeContext && activeContext.chain.length > 1" class="gb-context-drawer" role="region" aria-label="对话上下文回溯">
      <div class="gb-context-head">
        <span class="gb-context-title">
          对话上下文链（{{ activeContext.chain.length }} 层）
        </span>
        <div class="gb-reply-meta">
          <button type="button" class="gb-context-close" @click="copyContextChainQuote">
            复制对话链
          </button>
          <button type="button" class="gb-context-close" @click="contextTargetId = null">
            收起上下文 ×
          </button>
        </div>
      </div>
      <ol class="gb-context-chain">
        <li
          v-for="(step, idx) in activeContext.chain"
          :key="`ctx-${step.id}`"
          class="gb-context-step"
          :class="{ 'is-target': step.id === activeContext.target.id }"
        >
          <span class="gb-step-badge">{{ idx === 0 ? '主帖' : `第 ${idx} 层` }}</span>
          <strong class="gb-step-author">{{ step.nickname.trim() || '匿名' }}</strong>
          <span class="gb-step-text">{{ step.content }}</span>
        </li>
      </ol>
    </div>

    <!-- 回复列表 -->
    <ul v-if="displayedReplies.length > 0" class="gb-reply-list">
      <li
        v-for="node in displayedReplies"
        :id="formatReplyPermalinkHash(props.rootMessage.id, node.message.id).slice(1)"
        :key="node.message.id"
        class="gb-reply-item"
        tabindex="-1"
        :class="[
          `depth-${node.visualDepth}`,
          {
            'is-active-target': props.activeReplyId === node.message.id,
            'is-highlighted': highlightedFloorId === node.message.id,
            'is-pinned-reply': pinnedReplyId === node.message.id,
            'is-recent-reply': isRecentReply(node.message.created_at),
            'is-unread-reply': isUnreadReply(node.message.created_at, lastReadAt),
          },
        ]"
        :style="{ '--visual-depth': node.visualDepth }"
      >
        <div class="gb-reply-head">
          <div class="gb-reply-author-wrap">
            <span class="gb-floor-badge" :title="buildReplyMentionPreview(node)">#{{ node.floorNumber }}F</span>
            <span v-if="node.depth >= 2" class="gb-floor-badge">L{{ node.depth }}</span>
            <span class="gb-reply-author">{{ node.message.nickname.trim() || '匿名' }}</span>
            <span
              v-if="resolveThreadAuthorBadge(node, rootAuthor, { hotBranchRootId: threadAnalytics.hotBranchRootId, pinnedReplyId }).isPinnedReply"
              class="gb-stat-badge is-heat-hot"
            >
              📌 置顶
            </span>
            <span v-if="(node.message.nickname.trim() || '匿名') === rootAuthor" class="gb-op-tag">楼主</span>
            <span v-if="isRecentReply(node.message.created_at)" class="gb-stat-badge is-recent">新</span>
            <span v-if="isUnreadReply(node.message.created_at, lastReadAt)" class="gb-stat-badge is-unread">未读</span>
            <span v-if="threadAnalytics.hotBranchRootId === node.message.id && threadAnalytics.hotBranchReplyCount >= 2" class="gb-stat-badge">
              🔥 热门分支
            </span>

            <button
              v-if="node.depth >= 2 && node.replyToNickname"
              type="button"
              class="gb-reply-to-badge"
              :title="'点击查看完整对话上下文'"
              @click="focusParentMessage(node.parentId, node.message.id)"
            >
              <span>回复 @{{ node.replyToNickname }}</span>
            </button>
          </div>

          <div class="gb-reply-meta">
            <span class="gb-reply-time">{{ props.timeAgo(node.message.created_at) }}</span>
            <button
              v-if="node.depth >= 2"
              type="button"
              class="gb-ctrl-chip"
              title="跳转到上一级回复"
              aria-label="跳转到上一级回复"
              @click="jumpToFloor(node.parentId)"
            >
              ↑
            </button>
            <button
              v-if="resolveSiblingReplyId(flattenedReplies, node.message.id, 'next') !== null"
              type="button"
              class="gb-ctrl-chip"
              title="跳转到下一条同级回复"
              aria-label="跳转到下一条同级回复"
              @click="jumpToFloor(resolveSiblingReplyId(flattenedReplies, node.message.id, 'next')!)"
            >
              ↓
            </button>
            <button
              type="button"
              class="gb-ctrl-chip"
              :class="{ 'is-active': pinnedReplyId === node.message.id }"
              :aria-pressed="pinnedReplyId === node.message.id"
              @click="togglePinnedReply(node.message.id)"
            >
              {{ pinnedReplyId === node.message.id ? '取消置顶' : '置顶' }}
            </button>
            <button
              type="button"
              class="gb-ctrl-chip"
              @click="copyReplyPermalink(node.message.id)"
            >
              链接
            </button>
            <button
              type="button"
              class="gb-ctrl-chip"
              :class="{ 'is-active': bookmarkedSet.has(node.message.id) }"
              :aria-label="bookmarkedSet.has(node.message.id) ? '取消书签' : '添加楼层书签'"
              @click="toggleFloorBookmark(node.message.id)"
            >
              {{ bookmarkedSet.has(node.message.id) ? '★' : '☆' }}
            </button>
            <button
              v-if="node.children.length > 0"
              type="button"
              class="gb-branch-btn"
              :aria-expanded="!node.isCollapsedBranch"
              @click="toggleBranchCollapse(node.message.id)"
            >
              {{
                node.isCollapsedBranch
                  ? `展开 ${node.hiddenDescendantCount} 条子回复`
                  : `折叠子分支 (${node.children.length})`
              }}
            </button>
            <button
              type="button"
              class="gb-reply-btn"
              :aria-label="`回复 ${node.message.nickname}`"
              @click="emit('reply', node.message, true)"
            >
              回复
            </button>
          </div>
        </div>

        <!-- 二级及以上楼中楼的被回复原话简短引用气泡 -->
        <div
          v-if="node.depth >= 2 && node.replyToContentExcerpt"
          class="gb-quote-bubble"
          role="button"
          tabindex="0"
          :aria-label="`查看 @${node.replyToNickname ?? '匿名'} 的原话上下文`"
          @click="toggleContextChain(node.message.id)"
          @keydown.enter.prevent="toggleContextChain(node.message.id)"
        >
          <span class="gb-quote-author">@{{ node.replyToNickname ?? '匿名' }}：</span>
          <span class="gb-quote-excerpt">{{ node.replyToContentExcerpt }}</span>
          <span class="gb-quote-action">{{ contextTargetId === node.message.id ? '收起脉络' : '查看对话链' }}</span>
        </div>

        <p class="gb-reply-content">
          <template v-for="(part, idx) in parseMessageParts(node.message.content)" :key="idx">
            <span v-if="part.type === 'sticker'" class="gb-sticker-badge" :title="part.sticker.kaomoji">
              <span aria-hidden="true">{{ part.sticker.icon }}</span>
              <span>{{ part.sticker.key }}</span>
            </span>
            <template v-else>{{ part.value }}</template>
          </template>
          <button type="button" class="gb-unfold-link" @click="copyQuoteSnippet(node.message)">
            引用
          </button>
        </p>

        <!-- 子分支已折叠提示条 -->
        <div v-if="node.isCollapsedBranch && node.hiddenDescendantCount > 0" class="gb-collapsed-notice">
          <span>{{ buildCollapsedThreadPreview(threadSummary.totalReplies, node.hiddenDescendantCount) }}</span>
          <button type="button" class="gb-unfold-link" @click="toggleBranchCollapse(node.message.id)">
            点击展开
          </button>
        </div>
      </li>
    </ul>

    <div v-else class="gb-collapsed-notice">
      <span>当前楼层筛选下暂无匹配回复</span>
      <button type="button" class="gb-unfold-link" @click="resetThreadFilters">重置筛选</button>
    </div>

    <!-- 底部展开/收起全部回复按钮 -->
    <div v-if="flattenedReplies.length > DEFAULT_COLLAPSED_THRESHOLD && !hasThreadFilter" class="gb-thread-footer">
      <button
        type="button"
        class="gb-thread-toggle"
        @click="toggleMainThreadExpansion"
      >
        {{
          isThreadExpanded
            ? '收起回复'
            : `展开全部 ${flattenedReplies.length} 条回复${visibilityStats.hiddenByCollapse > 0 ? `（另有 ${visibilityStats.hiddenByCollapse} 条已折叠）` : ''}`
        }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.gb-thread-v2 {
  margin-top: 12px;
  padding-left: 12px;
  border-left: 2px solid rgba(129, 140, 248, 0.28);
  display: grid;
  gap: 8px;
}

.gb-thread-toolbar,
.gb-participants-bar,
.gb-reply-head,
.gb-context-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 6px 10px;
}

.gb-participants-bar {
  justify-content: flex-start;
  gap: 6px;
}

.gb-thread-stats,
.gb-thread-controls,
.gb-sort-Switch,
.gb-reply-author-wrap,
.gb-reply-meta {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.gb-stat-pill,
.gb-bar-label {
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.64);
  font-variant-numeric: tabular-nums;
}

.gb-stat-badge,
.gb-op-tag,
.gb-floor-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.gb-stat-badge {
  color: #c4b5fd;
  background: rgba(139, 92, 246, 0.16);
  border: 1px solid rgba(167, 139, 250, 0.32);
}

.gb-stat-badge.is-heat-hot {
  color: #fde68a;
  background: rgba(245, 158, 11, 0.16);
  border-color: rgba(251, 191, 36, 0.36);
}

.gb-stat-badge.is-heat-warm {
  color: #a5b4fc;
  background: rgba(99, 102, 241, 0.16);
  border-color: rgba(129, 140, 248, 0.36);
}

.gb-stat-badge.is-op,
.gb-op-tag {
  color: #fbcfe8;
  background: rgba(236, 72, 153, 0.18);
  border: 1px solid rgba(244, 114, 182, 0.36);
}

.gb-stat-badge.is-recent {
  color: #6ee7b7;
  background: rgba(16, 185, 129, 0.16);
  border-color: rgba(52, 211, 153, 0.36);
}

.gb-stat-badge.is-unread {
  color: #93c5fd;
  background: rgba(59, 130, 246, 0.18);
  border-color: rgba(96, 165, 250, 0.42);
  cursor: pointer;
}

.gb-reply-item.is-unread-reply {
  border-left: 2px solid rgba(96, 165, 250, 0.65);
  padding-left: 8px;
}

.gb-floor-badge {
  color: rgba(255, 255, 255, 0.62);
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.1);
}

.gb-ctrl-chip,
.gb-participant-chip,
.gb-clear-chip,
.gb-reply-btn,
.gb-branch-btn,
.gb-reply-to-badge,
.gb-sticker-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.13);
  background: rgba(255, 255, 255, 0.04);
  color: var(--text-normal, rgba(255, 255, 255, 0.8));
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
}

.gb-thread-search {
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(2, 6, 23, 0.42);
  color: #fff;
  font-size: 11.5px;
  min-width: 140px;
}

.gb-ctrl-chip.is-active,
.gb-participant-chip.is-active {
  border-color: rgba(129, 140, 248, 0.58);
  background: rgba(99, 102, 241, 0.25);
  color: #fff;
}

.gb-reply-to-badge {
  color: #a5b4fc;
  border-color: rgba(129, 140, 248, 0.32);
  background: rgba(99, 102, 241, 0.12);
}

.gb-sticker-badge {
  color: #fbcfe8;
  border-color: rgba(244, 114, 182, 0.4);
  background: rgba(236, 72, 153, 0.16);
  cursor: default;
}

.gb-reply-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 8px;
}

.gb-reply-item {
  position: relative;
  padding: 9px 12px;
  border-radius: 11px;
  background: rgba(15, 23, 42, 0.34);
  border: 1px solid rgba(255, 255, 255, 0.08);
  transition: border-color 0.2s ease, background 0.2s ease;
}

.gb-reply-item:focus {
  outline: 2px solid var(--accent-soft, #c7d2fe);
  outline-offset: 2px;
}

.gb-reply-item.depth-2 {
  margin-left: 14px;
  border-left: 2px solid rgba(167, 139, 250, 0.42);
}

.gb-reply-item.depth-3 {
  margin-left: 26px;
  border-left: 2px solid rgba(244, 114, 182, 0.45);
}

.gb-reply-item.is-active-target,
.gb-reply-item.is-highlighted {
  border-color: rgba(244, 114, 182, 0.55);
  background: rgba(236, 72, 153, 0.11);
}

.gb-reply-item.is-recent-reply {
  border-color: rgba(52, 211, 153, 0.28);
}

.gb-reply-author {
  font-size: 13px;
  font-weight: 600;
  color: var(--accent-soft, #c7d2fe);
}

.gb-reply-time {
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.56);
}

.gb-quote-bubble {
  margin-top: 6px;
  padding: 5px 9px;
  border-radius: 8px;
  background: rgba(2, 6, 23, 0.38);
  border-left: 2px solid rgba(129, 140, 248, 0.55);
  font-size: 12px;
  color: rgba(255, 255, 255, 0.72);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  cursor: pointer;
}

.gb-quote-author {
  font-weight: 600;
  color: #a5b4fc;
}

.gb-quote-excerpt {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gb-quote-action {
  font-size: 11px;
  color: var(--accent, #818cf8);
}

.gb-reply-content {
  margin: 6px 0 0;
  font-size: 13.5px;
  color: var(--text-strong, #fff);
  line-height: 1.65;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.gb-collapsed-notice {
  margin-top: 6px;
  padding-top: 5px;
  border-top: 1px dashed rgba(255, 255, 255, 0.1);
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.6);
}

.gb-unfold-link,
.gb-thread-toggle,
.gb-context-close {
  border: 0;
  background: none;
  color: var(--accent, #818cf8);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  padding: 0;
}

.gb-context-drawer {
  padding: 9px 11px;
  border-radius: 10px;
  background: rgba(15, 23, 42, 0.55);
  border: 1px solid rgba(129, 140, 248, 0.32);
  display: grid;
  gap: 6px;
}

.gb-context-title {
  font-size: 12px;
  font-weight: 600;
  color: #c7d2fe;
}

.gb-context-chain {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 4px;
}

.gb-context-step {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.78);
  padding: 3px 6px;
  border-radius: 6px;
}

.gb-context-step.is-target {
  background: rgba(99, 102, 241, 0.18);
  color: #fff;
}

.gb-step-badge {
  font-size: 10.5px;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.08);
  color: rgba(255, 255, 255, 0.68);
  flex-shrink: 0;
}

.gb-step-author {
  color: #a5b4fc;
  flex-shrink: 0;
}

.gb-step-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (forced-colors: active) {
  .gb-reply-item:focus {
    outline-color: Highlight;
  }
}

@media (max-width: 560px) {
  .gb-reply-item.depth-2 { margin-left: 8px; }
  .gb-reply-item.depth-3 { margin-left: 14px; }
}

.gb-thread-match-nav {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 6px;
  border-radius: 999px;
  background: rgba(99, 102, 241, 0.14);
  border: 1px solid rgba(165, 180, 252, 0.25);
  font-size: 12px;
  color: #e0e7ff;
}

.gb-thread-match-badge {
  padding: 0 4px;
  white-space: nowrap;
}

.gb-match-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.06);
  color: inherit;
  font-size: 11px;
  line-height: 1;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.gb-match-btn:hover {
  background: rgba(99, 102, 241, 0.28);
  border-color: rgba(165, 180, 252, 0.45);
}
</style>
