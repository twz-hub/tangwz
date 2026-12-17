<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import type { GuestbookMessage } from '@/lib/api'
import CopyActionFeedback from '@/components/CopyActionFeedback.vue'
import { useCopyActionFeedback } from '@/composables/useCopyActionFeedback'
import {
  analyzeDiscussionThreadTrees,
  buildGuestbookHotV13,
  computeAuthorHonorBadges,
  computeAuthorStreaks,
  computeGuestbookPulse,
  computeGuestbookVelocityWindow,
  computeGuestbookWeeklyTrend,
  explainGuestbookHotness,
  exportGuestbookHotSnapshotJson,
  extractHotGuestbookTopics,
  formatGuestbookHotReport,
  rankActiveGuestbookAuthors,
  rankHotGuestbookMessages,
  summarizeReactionLeaderboard,
  type GuestbookReactionMap,
  type HotSortDimension,
  type HotTimeRange,
} from '@/lib/guestbook-hot'

const props = withDefaults(
  defineProps<{
    messages: readonly GuestbookMessage[]
    reactions?: GuestbookReactionMap
    pinnedIds?: Iterable<number>
    repliesByParent?: ReadonlyMap<number, readonly GuestbookMessage[]> | Readonly<Record<number, readonly GuestbookMessage[]>>
    timeRange?: HotTimeRange
    limit?: number
    dimension?: HotSortDimension
    badgeFilter?: string
    selectedAuthor?: string | null
    filterQuery?: string
    nowMs?: number
  }>(),
  {
    reactions: () => ({}),
    pinnedIds: () => [],
    repliesByParent: undefined,
    timeRange: 'all',
    limit: 5,
    dimension: undefined,
    badgeFilter: undefined,
    selectedAuthor: null,
    filterQuery: '',
    nowMs: undefined,
  },
)

const emit = defineEmits<{
  'update:timeRange': [value: HotTimeRange]
  'update:limit': [value: number]
  'update:dimension': [value: HotSortDimension]
  'update:badgeFilter': [value: string]
  selectAuthor: [author: string]
  selectQuery: [query: string]
  selectTopic: [topic: string]
  selectMessage: [messageId: number]
}>()

const TIME_RANGES: ReadonlyArray<{ id: HotTimeRange; label: string }> = [
  { id: 'all', label: '全部时间' },
  { id: '30d', label: '近 30 天' },
  { id: '7d', label: '近 7 天' },
]

const LIMIT_OPTIONS = [5, 10] as const

const DIMENSIONS: ReadonlyArray<{ id: HotSortDimension; label: string; desc: string }> = [
  { id: 'comprehensive', label: '综合热度', desc: '综合回应、回复、置顶与时效' },
  { id: 'rising', label: '新晋飙升', desc: '近 14 天互动增速最快的新帖' },
  { id: 'reactions', label: '获赞最多', desc: '按表情回应总数优先排序' },
  { id: 'replies', label: '热议回复', desc: '按盖楼回复讨论热度排序' },
]

const BADGE_FILTERS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'all', label: '全部' },
  { id: '🔥 沸腾', label: '🔥 沸腾' },
  { id: '✨ 热议', label: '✨ 热议' },
  { id: '📌 置顶精选', label: '📌 置顶精选' },
]

const localDimension = ref<HotSortDimension>('comprehensive')
const localBadgeFilter = ref<string>('all')
const localKeyword = ref(props.filterQuery)

const activeDimension = computed<HotSortDimension>(() => props.dimension ?? localDimension.value)
const activeBadgeFilter = computed<string>(() => props.badgeFilter ?? localBadgeFilter.value)

watch(() => props.filterQuery, (query) => {
  if (localKeyword.value !== query) localKeyword.value = query
})

function resetHotFilters(): void {
  localKeyword.value = ''
  localBadgeFilter.value = 'all'
  if (props.selectedAuthor) emit('selectAuthor', '')
  emit('update:badgeFilter', 'all')
  emit('selectQuery', '')
}

function setDimension(dim: HotSortDimension): void {
  localDimension.value = dim
  emit('update:dimension', dim)
}

function setBadgeFilter(badge: string): void {
  const next = activeBadgeFilter.value === badge && badge !== 'all' ? 'all' : badge
  localBadgeFilter.value = next
  emit('update:badgeFilter', next)
}

const topLevelMessages = computed(() =>
  props.messages.filter((m) => !m.parent_id || m.parent_id <= 0),
)

const derivedRepliesByParent = computed(() => {
  if (props.repliesByParent) return props.repliesByParent
  const map: Record<number, GuestbookMessage[]> = {}
  for (const msg of props.messages) {
    if (msg.parent_id && msg.parent_id > 0) {
      if (!map[msg.parent_id]) map[msg.parent_id] = []
      map[msg.parent_id]!.push(msg)
    }
  }
  return map
})

const pulse = computed(() =>
  computeGuestbookPulse(
    props.messages,
    props.reactions,
    derivedRepliesByParent.value,
    props.nowMs,
  ),
)

const emojiLeaderboard = computed(() =>
  summarizeReactionLeaderboard(props.messages, props.reactions, 6),
)

const topRankedPreview = computed(() =>
  rankHotGuestbookMessages(
    topLevelMessages.value.length > 0 ? topLevelMessages.value : props.messages,
    {
      reactions: props.reactions,
      pinnedIds: props.pinnedIds,
      repliesByParent: derivedRepliesByParent.value,
      timeRange: props.timeRange,
      dimension: activeDimension.value,
      badgeFilter: activeBadgeFilter.value === 'all' ? '' : activeBadgeFilter.value,
      nowMs: props.nowMs,
      limit: props.limit ?? 5,
    },
  ),
)

const activeAuthors = computed(() =>
  rankActiveGuestbookAuthors(props.messages, props.reactions, 5),
)

const authorHonorBadges = computed(() =>
  computeAuthorHonorBadges(props.messages, props.reactions, props.pinnedIds, 5),
)

const hotDiscussionThreads = computed(() =>
  analyzeDiscussionThreadTrees(props.messages, props.reactions, 3),
)

const weeklyTrend = computed(() =>
  computeGuestbookWeeklyTrend(props.messages, props.reactions, props.nowMs, 4),
)

const velocityWindow = computed(() =>
  computeGuestbookVelocityWindow(props.messages, props.reactions, props.nowMs, 24),
)
const hotMomentumStrip = computed(() => {
  const topEmoji = emojiLeaderboard.value[0]
  const topThread = hotDiscussionThreads.value[0]
  return {
    recentCount: velocityWindow.value?.currentCount ?? 0,
    topEmojiLabel: topEmoji ? `${topEmoji.emoji} ×${topEmoji.count}` : '暂无',
    topThreadLabel: topThread ? `${topThread.totalReplies} 条回复` : '暂无讨论',
  }
})

const hotV13 = computed(() =>
  buildGuestbookHotV13(props.messages, {
    reactions: props.reactions,
    pinnedIds: props.pinnedIds,
    repliesByParent: derivedRepliesByParent.value,
    timeRange: props.timeRange,
    dimension: activeDimension.value,
    badgeFilter: activeBadgeFilter.value === 'all' ? '' : activeBadgeFilter.value,
    nowMs: props.nowMs,
    limit: props.limit ?? 5,
    momentumLimit: 3,
    resonanceLimit: 3,
    quietGemLimit: 3,
    topicClusterLimit: 4,
    decayLimit: 4,
    halfLifeHours: 36,
    risingStarLimit: 4,
    risingStarWindowDays: 7,
    topicMomentumLimit: 5,
    topicMomentumWindowDays: 7,
    reciprocityLimit: 4,
    densityWindowDays: 7,
    risingWindowHours: 72,
    risingLimit: 4,
    authorHeatLimit: 5,
    topicStreakWindowDays: 14,
    topicStreakLimit: 4,
  }),
)

const hotV12 = hotV13
const hotV11 = hotV13
const hotV10 = hotV13
const hotV9 = hotV13
const hotV8 = hotV13
const hotV7 = hotV13

const authorStreakMap = computed(() => {
  const map = new Map<string, { currentStreakDays: number; streakLabel: string }>()
  for (const s of computeAuthorStreaks(props.messages, props.nowMs, 20)) {
    map.set(s.nickname, { currentStreakDays: s.currentStreakDays, streakLabel: s.streakLabel })
  }
  return map
})

function formatHotnessTitle(msg: GuestbookMessage): string {
  const breakdown = explainGuestbookHotness(msg, {
    reactions: props.reactions,
    pinnedIds: props.pinnedIds,
    repliesByParent: derivedRepliesByParent.value,
    nowMs: props.nowMs,
  })
  return `点击定位 @${msg.nickname || '匿名'} · ${breakdown.summary}`
}

const hotTopics = computed(() =>
  extractHotGuestbookTopics(props.messages, 6),
)

function selectTopicItem(topic: string): void {
  emit('selectTopic', topic)
  emit('selectQuery', topic)
}

function selectPreviewItem(msg: GuestbookMessage): void {
  emit('selectMessage', msg.id)
  const snippet = msg.content.replace(/\s+/g, ' ').trim().slice(0, 14)
  if (snippet) emit('selectQuery', snippet)
}

function formatSnippet(raw: string): string {
  const clean = raw.replace(/\s+/g, ' ').trim()
  return clean.length > 42 ? `${clean.slice(0, 42)}…` : clean
}

const copiedKind = ref<'report' | 'json' | null>(null)
const {
  state: copyState,
  message: copyMessage,
  manualText: copyManualText,
  copyText,
  reset: resetCopy,
} = useCopyActionFeedback()
const expandedBreakdownId = ref<number | null>(null)

watch(copyState, (state) => {
  if (state !== 'copied') copiedKind.value = null
})

function toggleBreakdown(messageId: number): void {
  expandedBreakdownId.value = expandedBreakdownId.value === messageId ? null : messageId
}

function getHotnessSummary(msg: GuestbookMessage): string {
  return explainGuestbookHotness(msg, {
    reactions: props.reactions,
    pinnedIds: props.pinnedIds,
    repliesByParent: derivedRepliesByParent.value,
    nowMs: props.nowMs,
  }).summary
}

const hasActiveFilter = computed(() =>
  Boolean(props.selectedAuthor || props.filterQuery || activeBadgeFilter.value !== 'all'),
)

watch(
  [
    () => props.messages,
    () => props.reactions,
    () => props.pinnedIds,
    () => props.repliesByParent,
    () => props.selectedAuthor,
    () => props.filterQuery,
    () => props.timeRange,
    () => props.limit,
    activeDimension,
    activeBadgeFilter,
  ],
  () => resetCopy(),
)

function clearBoardFilters(): void {
  if (props.selectedAuthor) emit('selectAuthor', '')
  if (props.filterQuery) emit('selectQuery', '')
  if (activeBadgeFilter.value !== 'all') setBadgeFilter('all')
}
async function copyHotReport(): Promise<void> {
  const text = formatGuestbookHotReport(topRankedPreview.value, pulse.value, hotTopics.value)
  const result = await copyText(text, {
    success: '热榜速报已复制。',
    manual: '无法自动复制，请手动复制下方热榜速报。',
  })
  if (result !== 'stale') copiedKind.value = result === 'copied' ? 'report' : null
}

async function copyHotJsonSnapshot(): Promise<void> {
  const json = exportGuestbookHotSnapshotJson(
    topRankedPreview.value,
    pulse.value,
    hotDiscussionThreads.value,
    authorHonorBadges.value,
    velocityWindow.value,
  )
  const result = await copyText(json, {
    success: 'JSON 快照已复制。',
    manual: '无法自动复制，请手动复制下方 JSON 快照。',
  })
  if (result !== 'stale') copiedKind.value = result === 'copied' ? 'json' : null
}

onUnmounted(resetCopy)
</script>

<template>
  <aside class="gb-hot-board" aria-label="留言热榜控制与风向标">
    <div class="gb-hot-momentum-strip" aria-label="热榜互动动量概览">
      <span>24h 新增：<strong>{{ hotMomentumStrip.recentCount }} 条</strong></span>
      <span>表情冠军：<strong>{{ hotMomentumStrip.topEmojiLabel }}</strong></span>
      <span>最热串：<strong>{{ hotMomentumStrip.topThreadLabel }}</strong></span>
      <span>热议串：<strong>{{ hotDiscussionThreads.length }} 个</strong></span>
    </div>
    <!-- 顶部时间跨度、规模与维度切换栏 -->
    <div class="gb-hot-toolbar">
      <div class="gb-hot-group" role="group" aria-label="热榜排序维度">
        <span class="gb-hot-label">热榜维度</span>
        <button
          v-for="dim in DIMENSIONS"
          :key="dim.id"
          type="button"
          class="gb-hot-chip"
          :class="{ 'is-active': activeDimension === dim.id }"
          :aria-pressed="activeDimension === dim.id"
          :title="dim.desc"
          @click="setDimension(dim.id)"
        >
          {{ dim.label }}
        </button>
      </div>
      <div class="gb-hot-group" role="group" aria-label="热榜时间范围">
        <span class="gb-hot-label">时间跨度</span>
        <button
          v-for="range in TIME_RANGES"
          :key="range.id"
          type="button"
          class="gb-hot-chip"
          :class="{ 'is-active': props.timeRange === range.id }"
          :aria-pressed="props.timeRange === range.id"
          @click="emit('update:timeRange', range.id)"
        >
          {{ range.label }}
        </button>
      </div>
      <div class="gb-hot-group" role="group" aria-label="热榜展示条数">
        <span class="gb-hot-label">榜单规模</span>
        <button
          v-for="size in LIMIT_OPTIONS"
          :key="size"
          type="button"
          class="gb-hot-chip"
          :class="{ 'is-active': props.limit === size }"
          :aria-pressed="props.limit === size"
          @click="emit('update:limit', size)"
        >
          Top {{ size }}
        </button>
      </div>
      <div class="gb-hot-group gb-hot-quick-search" role="search" aria-label="热榜关键词过滤">
        <input
          v-model.trim="localKeyword"
          type="search"
          class="gb-hot-search-input"
          placeholder="按关键词过滤热榜…"
          aria-label="按关键词过滤热榜"
          @input="emit('selectQuery', localKeyword)"
        />
        <button
          v-if="localKeyword || activeBadgeFilter !== 'all' || props.selectedAuthor"
          type="button"
          class="gb-hot-chip"
          @click="resetHotFilters"
        >
          重置筛选
        </button>
      </div>
    </div>

    <!-- 徽章筛选胶囊栏 -->
    <div class="gb-hot-toolbar gb-hot-subbar">
      <div class="gb-hot-group" role="group" aria-label="热榜徽章筛选">
        <span class="gb-hot-label">热度标签</span>
        <button
          v-for="b in BADGE_FILTERS"
          :key="b.id"
          type="button"
          class="gb-hot-chip"
          :class="{ 'is-active': activeBadgeFilter === b.id }"
          :aria-pressed="activeBadgeFilter === b.id"
          @click="setBadgeFilter(b.id)"
        >
          {{ b.label }}
        </button>
      </div>
      <div class="gb-hot-group">
        <button
          type="button"
          class="gb-hot-chip gb-copy-btn"
          :class="{ 'is-copied': copiedKind === 'json' }"
          @click="copyHotJsonSnapshot"
        >
          {{ copiedKind === 'json' ? '✓ 已复制JSON' : '📦 复制 JSON 快照' }}
        </button>
        <button
          type="button"
          class="gb-hot-chip gb-copy-btn"
          :class="{ 'is-copied': copiedKind === 'report' }"
          @click="copyHotReport"
        >
          {{ copiedKind === 'report' ? '✓ 已复制速报' : '📋 复制热榜速报' }}
        </button>
      </div>
    </div>

    <CopyActionFeedback
      :state="copyState"
      :message="copyMessage"
      :text="copyManualText"
      @dismiss="resetCopy"
    />

    <!-- 当前筛选状态栏 -->
    <div v-if="hasActiveFilter" class="gb-active-filter-bar" role="status" aria-label="当前热榜筛选">
      <span class="gb-hot-label">当前筛选：</span>
      <span v-if="activeBadgeFilter !== 'all'" class="gb-filter-pill">标签 {{ activeBadgeFilter }}</span>
      <span v-if="props.selectedAuthor" class="gb-filter-pill">作者 @{{ props.selectedAuthor }}</span>
      <span v-if="props.filterQuery" class="gb-filter-pill">关键词 “{{ props.filterQuery }}”</span>
      <button type="button" class="gb-hot-chip gb-clear-filter-btn" @click="clearBoardFilters">
        ✕ 清除筛选
      </button>
    </div>

    <!-- 社区互动脉搏卡 (Pulse Bar) -->
    <div class="gb-pulse-grid" role="region" aria-label="社区互动脉搏">
      <div class="gb-pulse-item">
        <span class="gb-pulse-label">互动率</span>
        <strong class="gb-pulse-value">{{ pulse.interactionRatePct }}%</strong>
      </div>
      <div class="gb-pulse-item">
        <span class="gb-pulse-label">累计表情互动</span>
        <strong class="gb-pulse-value">{{ pulse.totalReactions }}</strong>
      </div>
      <div class="gb-pulse-item">
        <span class="gb-pulse-label">累计盖楼回复</span>
        <strong class="gb-pulse-value">{{ pulse.totalReplies }}</strong>
      </div>
      <div class="gb-pulse-item">
        <span class="gb-pulse-label">活跃高峰时段</span>
        <strong class="gb-pulse-value gb-pulse-period">{{ pulse.peakPeriodLabel }}</strong>
      </div>
      <div class="gb-pulse-item">
        <span class="gb-pulse-label">24h 互动增速</span>
        <strong class="gb-pulse-value">{{ velocityWindow.trendLabel }}</strong>
      </div>
      <div class="gb-pulse-item">
        <span class="gb-pulse-label">榜单多样性</span>
        <strong class="gb-pulse-value">{{ hotV7.diversityRatioPct }}%</strong>
      </div>
    </div>

    <!-- v6 飙升动能榜 (Momentum Strip) -->
    <div
      v-if="hotV7.momentumTop.length > 0"
      class="gb-hot-toolbar gb-hot-subbar"
      role="region"
      aria-label="近期飙升动能"
    >
      <div class="gb-hot-group">
        <span class="gb-hot-label">飙升动能</span>
        <button
          v-for="item in hotV7.momentumTop"
          :key="item.message.id"
          type="button"
          class="gb-hot-chip"
          :title="`动能 ${item.momentumScore} · ${item.velocityPerHour}/h`"
          @click="selectPreviewItem(item.message)"
        >
          {{ item.momentumLabel }} · @{{ item.message.nickname || '匿名' }}
        </button>
      </div>
    </div>

    <!-- 全站表情风向标 (Emoji Leaderboard) -->
    <div v-if="emojiLeaderboard.length > 0" class="gb-hot-block gb-emoji-board" aria-label="全站表情风向标">
      <span class="gb-hot-label">全站表情风向标</span>
      <div class="gb-emoji-list">
        <div
          v-for="item in emojiLeaderboard"
          :key="item.emoji"
          class="gb-emoji-pill"
          :title="`${item.emoji} 共 ${item.count} 次回应 · 覆盖 ${item.messageCount} 条留言 (${item.sharePct}%)`"
        >
          <span class="gb-emoji-icon" aria-hidden="true">{{ item.emoji }}</span>
          <span class="gb-emoji-count">{{ item.count }}</span>
          <span class="gb-emoji-pct">{{ item.sharePct }}%</span>
          <span class="gb-emoji-bar">
            <span class="gb-emoji-fill" :style="{ width: `${Math.max(8, item.sharePct)}%` }"></span>
          </span>
        </div>
      </div>
    </div>

    <!-- 热榜 TOP 速览榜 -->
    <div v-if="topRankedPreview.length > 0" class="gb-hot-block gb-top-preview" aria-label="热榜 TOP 速览榜">
      <span class="gb-hot-label">
        热榜 TOP 速览（{{ DIMENSIONS.find((d) => d.id === activeDimension)?.label ?? '综合热度' }}）
      </span>
      <ol class="gb-preview-list">
        <li
          v-for="item in topRankedPreview"
          :key="`preview-${item.message.id}`"
          class="gb-preview-row"
          :class="{
            'is-podium': item.rank <= 3,
            [`podium-${item.rank}`]: item.rank <= 3,
          }"
        >
          <div class="gb-preview-main">
            <button
              type="button"
              class="gb-preview-btn"
              :title="formatHotnessTitle(item.message)"
              @click="selectPreviewItem(item.message)"
            >
              <span class="gb-preview-rank" :class="`rank-${item.rank}`">
                <template v-if="item.rank === 1">🥇</template>
                <template v-else-if="item.rank === 2">🥈</template>
                <template v-else-if="item.rank === 3">🥉</template>
                #{{ item.rank }}
              </span>
              <span class="gb-preview-badge">{{ item.badge }}</span>
              <strong class="gb-preview-author">@{{ item.message.nickname || '匿名' }}</strong>
              <span class="gb-preview-snippet">{{ formatSnippet(item.message.content) }}</span>
              <span v-if="item.topEmojis.length > 0" class="gb-preview-emojis">
                <span v-for="e in item.topEmojis" :key="e.emoji" class="gb-preview-emoji">
                  {{ e.emoji }}{{ e.count }}
                </span>
              </span>
              <span class="gb-preview-metrics">
                <template v-if="activeDimension === 'rising'">飙升 {{ item.risingScore }}</template>
                <template v-else>热度 {{ item.score }}</template>
                <template v-if="item.reactionCount > 0"> · {{ item.reactionCount }}赞</template>
                <template v-if="item.replyCount > 0"> · {{ item.replyCount }}评</template>
              </span>
            </button>
            <button
              type="button"
              class="gb-hot-chip gb-breakdown-toggle"
              :aria-expanded="expandedBreakdownId === item.message.id"
              :title="expandedBreakdownId === item.message.id ? '收起热度构成' : '查看热度构成'"
              @click="toggleBreakdown(item.message.id)"
            >
              {{ expandedBreakdownId === item.message.id ? '收起' : '拆解' }}
            </button>
          </div>
          <div
            v-if="expandedBreakdownId === item.message.id"
            class="gb-preview-breakdown"
            role="region"
            :aria-label="`#${item.rank} 热度构成`"
          >
            <span class="gb-breakdown-text">{{ getHotnessSummary(item.message) }}</span>
            <button
              type="button"
              class="gb-hot-chip gb-jump-btn"
              @click="selectPreviewItem(item.message)"
            >
              定位到留言 ↗
            </button>
          </div>
        </li>
      </ol>
    </div>

    <div v-if="activeAuthors.length > 0 || hotTopics.length > 0" class="gb-hot-insights">
      <div v-if="activeAuthors.length > 0" class="gb-hot-block">
        <span class="gb-hot-label">活跃访客与四期荣誉徽章</span>
        <div class="gb-hot-chips" role="group" aria-label="活跃访客榜">
          <button
            v-for="(author, idx) in authorHonorBadges"
            :key="author.nickname"
            type="button"
            class="gb-hot-author"
            :class="{ 'is-active': props.selectedAuthor === author.nickname }"
            :aria-pressed="props.selectedAuthor === author.nickname"
            :title="`点击筛选 ${author.nickname}（${author.badgeLabel} · ${author.messageCount} 条留言 · ${author.reactionReceived} 次获赞）`"
            @click="emit('selectAuthor', author.nickname)"
          >
            <span class="gb-author-rank">#{{ idx + 1 }}</span>
            <strong class="gb-author-name">{{ author.nickname }}</strong>
            <span class="gb-author-stat">
              {{ author.badgeLabel }} · {{ author.messageCount }}条<template v-if="author.reactionReceived > 0">/{{ author.reactionReceived }}赞</template>
            </span>
            <span
              v-if="(authorStreakMap.get(author.nickname)?.currentStreakDays ?? 0) >= 2"
              class="gb-streak-pill"
              :title="`连续活跃 ${authorStreakMap.get(author.nickname)?.currentStreakDays} 天`"
            >
              🔥 {{ authorStreakMap.get(author.nickname)?.streakLabel }}
            </span>
          </button>
        </div>
      </div>

      <div v-if="hotDiscussionThreads.length > 0" class="gb-hot-block">
        <span class="gb-hot-label">热议盖楼串 ({{ hotDiscussionThreads.length }}) · 近4周热度 {{ weeklyTrend[weeklyTrend.length - 1]?.engagementScore ?? 0 }}</span>
        <div class="gb-hot-chips" role="group" aria-label="热议盖楼串">
          <button
            v-for="th in hotDiscussionThreads"
            :key="th.rootId"
            type="button"
            class="gb-hot-topic"
            @click="emit('selectMessage', th.rootId)"
          >
            <span>@{{ th.rootAuthor }}</span>
            <span class="gb-topic-count">{{ th.totalReplies }}评·{{ th.maxDepth }}层</span>
          </button>
        </div>
      </div>

      <div v-if="hotTopics.length > 0" class="gb-hot-block">
        <span class="gb-hot-label">高频贴纸 / 话题</span>
        <div class="gb-hot-chips" role="group" aria-label="高频贴纸与话题">
          <button
            v-for="item in hotTopics"
            :key="item.topic"
            type="button"
            class="gb-hot-topic"
            :class="{ 'is-active': props.filterQuery === item.topic }"
            :aria-pressed="props.filterQuery === item.topic"
            @click="selectTopicItem(item.topic)"
          >
            <span>{{ item.topic }}</span>
            <span class="gb-topic-count">×{{ item.count }}</span>
          </button>
        </div>
      </div>
      <div v-if="hotV7.quietGems.length > 0" class="gb-hot-block">
        <span class="gb-hot-label">
          七期遗珠发现 · {{ hotV7.communityHealthLabel }}（共鸣均分 {{ hotV7.avgResonanceScore }}）
        </span>
        <div class="gb-hot-chips" role="group" aria-label="遗珠发现">
          <button
            v-for="gem in hotV7.quietGems"
            :key="`gem-${gem.message.id}`"
            type="button"
            class="gb-hot-topic"
            :title="`点击定位 @${gem.message.nickname || '匿名'} · ${gem.gemReason}`"
            @click="selectPreviewItem(gem.message)"
          >
            <span>@{{ gem.message.nickname || '匿名' }}</span>
            <span class="gb-topic-count">{{ gem.gemReason }}</span>
          </button>
        </div>
      </div>
      <div v-if="hotV8.topicClusters.length > 0" class="gb-hot-block">
        <span class="gb-hot-label">
          八期话题聚类 · {{ hotV8.dominantMoodLabel }}
        </span>
        <div class="gb-hot-chips" role="group" aria-label="话题聚类">
          <button
            v-for="cluster in hotV8.topicClusters"
            :key="`cluster-${cluster.topic}`"
            type="button"
            class="gb-hot-topic"
            :class="{ 'is-active': props.filterQuery === cluster.topic }"
            :title="`${cluster.topic} · ${cluster.messageCount}条留言 · ${cluster.uniqueAuthors}位访客 · 聚类分 ${cluster.clusterScore}`"
            @click="selectTopicItem(cluster.topic)"
          >
            <span>{{ cluster.topic }}</span>
            <span class="gb-topic-count">{{ cluster.heatLabel }} · {{ cluster.messageCount }}条</span>
          </button>
        </div>
      </div>
      <div v-if="hotV8.decayHotTop.length > 0" class="gb-hot-block">
        <span class="gb-hot-label">八期半衰热力榜（36h 衰减窗口）</span>
        <div class="gb-hot-chips" role="group" aria-label="半衰热力榜">
          <button
            v-for="item in hotV8.decayHotTop"
            :key="`decay-${item.message.id}`"
            type="button"
            class="gb-hot-topic"
            :title="`衰减分 ${item.decayedScore}（原始 ${item.rawScore} · 衰减系数 ${item.decayFactor}）`"
            @click="selectPreviewItem(item.message)"
          >
            <span>{{ item.freshnessLabel }} · @{{ item.message.nickname || '匿名' }}</span>
            <span class="gb-topic-count">{{ item.decayedScore }}</span>
          </button>
        </div>
      </div>
      <div v-if="hotV9.risingStars.length > 0" class="gb-hot-block">
        <span class="gb-hot-label">
          九期新星与互动平衡 · {{ hotV9.interactionBalance.balanceLabel }}
        </span>
        <div class="gb-hot-chips" role="group" aria-label="九期新星榜">
          <button
            v-for="star in hotV9.risingStars"
            :key="`star-${star.nickname}`"
            type="button"
            class="gb-hot-topic"
            :class="{ 'is-active': props.selectedAuthor === star.nickname }"
            :title="`${star.nickname} · ${star.starLabel} · 近7天 ${star.recentMessages} 条（新星分 ${star.starScore}）`"
            @click="emit('selectAuthor', star.nickname)"
          >
            <span>{{ star.starLabel }} · @{{ star.nickname }}</span>
            <span class="gb-topic-count">{{ star.recentMessages }}条</span>
          </button>
        </div>
      </div>
      <div v-if="hotV10.topicMomentum.length > 0" class="gb-hot-block">
        <span class="gb-hot-label">十期话题动量</span>
        <div class="gb-hot-chips" role="group" aria-label="十期话题动量">
          <button
            v-for="item in hotV10.topicMomentum"
            :key="`tm-${item.topic}`"
            type="button"
            class="gb-hot-topic"
            :title="`${item.topic} · ${item.trendLabel} · 近7天 ${item.recentCount} / 累计 ${item.totalCount}（动量 ${item.momentumScore}）`"
            @click="selectTopicItem(item.topic)"
          >
            <span>{{ item.trendLabel }} · {{ item.topic }}</span>
            <span class="gb-topic-count">{{ item.recentCount }}/{{ item.totalCount }}</span>
          </button>
        </div>
      </div>
      <div v-if="hotV10.authorReciprocity.length > 0" class="gb-hot-block">
        <span class="gb-hot-label">十期互动互惠</span>
        <div class="gb-hot-chips" role="group" aria-label="十期互动互惠">
          <button
            v-for="item in hotV10.authorReciprocity"
            :key="`rec-${item.nickname}`"
            type="button"
            class="gb-hot-topic"
            :class="{ 'is-active': props.selectedAuthor === item.nickname }"
            :title="`${item.nickname} · ${item.reciprocityLabel} · 回复 ${item.repliesGiven} / 被回 ${item.repliesReceived} · 互惠对象 ${item.mutualPartners} 位`"
            @click="emit('selectAuthor', item.nickname)"
          >
            <span>{{ item.reciprocityLabel }} · @{{ item.nickname }}</span>
            <span class="gb-topic-count">{{ item.repliesGiven }}/{{ item.repliesReceived }}</span>
          </button>
        </div>
      </div>
      <div class="gb-hot-block">
        <span class="gb-hot-label">十一期风向标与互动密度</span>
        <div class="gb-hot-chips" role="group" aria-label="十一期风向标与互动密度">
          <span
            class="gb-hot-topic"
            :title="hotV11.windvane.summaryText"
          >
            <span>{{ hotV11.windvane.summaryText }}</span>
          </span>
          <span
            class="gb-hot-topic"
            :title="`近${hotV11.interactionDensity.windowDays}天：主贴 ${hotV11.interactionDensity.totalPosts} · 回复 ${hotV11.interactionDensity.totalReplies} · 回应 ${hotV11.interactionDensity.totalReactions}`"
          >
            <span>{{ hotV11.interactionDensity.densityLabel }}</span>
            <span class="gb-topic-count">{{ hotV11.interactionDensity.averageDensity }}</span>
          </span>
          <span
            v-if="hotV11.interactionDensity.peakDay"
            class="gb-hot-topic"
            :title="`峰值日 ${hotV11.interactionDensity.peakDay.date}：主贴 ${hotV11.interactionDensity.peakDay.posts} · 回复 ${hotV11.interactionDensity.peakDay.replies} · 回应 ${hotV11.interactionDensity.peakDay.reactions}`"
          >
            <span>峰值 {{ hotV11.interactionDensity.peakDay.date.slice(5) }}</span>
            <span class="gb-topic-count">{{ hotV11.interactionDensity.peakDay.density }}</span>
          </span>
        </div>
      </div>
      <div v-if="hotV12.risingEntries.length > 0" class="gb-hot-block">
        <span class="gb-hot-label">十二期新晋增速榜（72h 动量）</span>
        <div class="gb-hot-chips" role="group" aria-label="十二期新晋增速榜">
          <button
            v-for="item in hotV12.risingEntries"
            :key="`v12-rise-${item.message.id}`"
            type="button"
            class="gb-hot-topic"
            :title="`@${item.message.nickname || '匿名'} · ${item.velocityLabel} · 速率 ${item.velocityScore}（${item.ageHours}h 前 · 回应 ${item.reactionCount} · 回复 ${item.replyCount}）`"
            @click="selectPreviewItem(item.message)"
          >
            <span>{{ item.velocityLabel }} · @{{ item.message.nickname || '匿名' }}</span>
            <span class="gb-topic-count">{{ item.velocityScore }}</span>
          </button>
        </div>
      </div>
      <div v-if="hotV12.authorHeatBreakdown.length > 0" class="gb-hot-block">
        <span class="gb-hot-label">十二期作者热力贡献</span>
        <div class="gb-hot-chips" role="group" aria-label="十二期作者热力贡献">
          <button
            v-for="item in hotV12.authorHeatBreakdown"
            :key="`v12-author-${item.nickname}`"
            type="button"
            class="gb-hot-topic"
            :class="{ 'is-active': props.selectedAuthor === item.nickname }"
            :title="`@${item.nickname} · 热力分 ${item.heatScore}（占比 ${item.heatSharePct}%）· 主贴 ${item.postCount} · 回复 ${item.replyCount} · 获赞 ${item.reactionReceived}${item.topTopics.length ? ` · 话题 ${item.topTopics.join(' ')}` : ''}`"
            @click="emit('selectAuthor', item.nickname)"
          >
            <span>@{{ item.nickname }}</span>
            <span class="gb-topic-count">{{ item.heatSharePct }}%</span>
          </button>
        </div>
      </div>
      <div v-if="hotV13.topicStreaks.length > 0" class="gb-hot-block">
        <span class="gb-hot-label">十三期话题连击榜（14d）</span>
        <div class="gb-hot-chips" role="group" aria-label="十三期话题连击榜">
          <button
            v-for="item in hotV13.topicStreaks"
            :key="`v13-streak-${item.topic}`"
            type="button"
            class="gb-hot-topic"
            :title="`${item.topic} · ${item.streakLabel} · 连续 ${item.consecutiveDays} 天 · 活跃 ${item.activeDays} 天 · 提及 ${item.totalMentions} 次 · ${item.uniqueAuthors} 人参与`"
            @click="emit('selectTopic', item.topic)"
          >
            <span>{{ item.streakLabel }} · {{ item.topic }}</span>
            <span class="gb-topic-count">{{ item.consecutiveDays }}d</span>
          </button>
        </div>
      </div>
      <div v-if="hotV13.v13Digest.totalMessages > 0" class="gb-hot-block">
        <span class="gb-hot-label">十三期速览 · 峰值时段 {{ hotV13.v13Digest.hottestHourLabel }}</span>
        <span class="gb-hot-label">{{ hotV13.v13Digest.digestText }}</span>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.gb-hot-board {
  display: grid;
  gap: 10px;
  padding: 12px 14px;
  border-radius: var(--radius-chip, 14px);
  background: rgba(15, 23, 42, 0.36);
  border: 1px solid rgba(255, 255, 255, 0.1);
}

.gb-hot-toolbar,
.gb-hot-insights {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px 14px;
}

.gb-hot-subbar,
.gb-hot-insights {
  padding-top: 8px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}

.gb-hot-insights {
  align-items: flex-start;
}

.gb-hot-group,
.gb-hot-chips,
.gb-emoji-list {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.gb-hot-block {
  display: grid;
  gap: 6px;
}

.gb-hot-label,
.gb-pulse-label {
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.62);
}

.gb-hot-chip,
.gb-hot-author,
.gb-hot-topic {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.04);
  color: var(--text-normal, rgba(255, 255, 255, 0.82));
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.gb-hot-chip.is-active,
.gb-hot-author.is-active,
.gb-hot-topic.is-active {
  border-color: rgba(244, 114, 182, 0.55);
  background: rgba(236, 72, 153, 0.22);
  color: #fff;
}

.gb-copy-btn.is-copied {
  border-color: rgba(52, 211, 153, 0.55);
  background: rgba(16, 185, 129, 0.2);
  color: #d1fae5;
}

.gb-pulse-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 8px;
  padding: 8px 10px;
  border-radius: 10px;
  background: rgba(2, 6, 23, 0.28);
  border: 1px solid rgba(255, 255, 255, 0.07);
}

.gb-pulse-item {
  display: grid;
  gap: 2px;
}

.gb-pulse-value {
  font-size: 14px;
  font-weight: 700;
  color: var(--text-strong, #fff);
  font-variant-numeric: tabular-nums;
}

.gb-pulse-period {
  font-size: 12.5px;
  color: #f9a8d4;
}

.gb-emoji-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.1);
  font-size: 12px;
}

.gb-emoji-count,
.gb-emoji-pct,
.gb-author-rank,
.gb-author-stat,
.gb-topic-count,
.gb-preview-metrics {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.65);
  font-variant-numeric: tabular-nums;
}

.gb-emoji-bar {
  width: 32px;
  height: 4px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  overflow: hidden;
}

.gb-emoji-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #818cf8, #f472b6);
}

.gb-preview-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 5px;
}

.gb-preview-btn {
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  padding: 6px 10px;
  border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.03);
  color: var(--text-normal, rgba(255, 255, 255, 0.85));
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}

.gb-preview-btn:hover {
  border-color: rgba(244, 114, 182, 0.4);
  background: rgba(244, 114, 182, 0.08);
}

.gb-preview-rank {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: #a5b4fc;
}

.gb-preview-rank.rank-1 {
  color: #fef08a;
}

.gb-preview-rank.rank-2 {
  color: #e2e8f0;
}

.gb-preview-rank.rank-3 {
  color: #fed7aa;
}

.gb-preview-badge,
.gb-preview-emoji {
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 11px;
  background: rgba(236, 72, 153, 0.16);
  color: #fbcfe8;
}

.gb-preview-author,
.gb-author-name {
  font-weight: 600;
  color: var(--text-strong, #fff);
}

.gb-preview-snippet {
  flex: 1;
  min-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gb-preview-emojis {
  display: inline-flex;
  gap: 4px;
}

.gb-active-filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 10px;
  background: rgba(236, 72, 153, 0.1);
  border: 1px solid rgba(244, 114, 182, 0.28);
}

.gb-filter-pill {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11.5px;
  background: rgba(255, 255, 255, 0.08);
  color: #fbcfe8;
}

.gb-clear-filter-btn {
  margin-left: auto;
  font-size: 11.5px;
  padding: 2px 8px;
}

.gb-preview-row {
  display: grid;
  gap: 4px;
  border-radius: 10px;
}

.gb-preview-row.is-podium {
  border-left: 3px solid rgba(254, 240, 138, 0.65);
  background: linear-gradient(90deg, rgba(254, 240, 138, 0.06), transparent 60%);
}

.gb-preview-row.podium-2 {
  border-left-color: rgba(226, 232, 240, 0.65);
  background: linear-gradient(90deg, rgba(226, 232, 240, 0.06), transparent 60%);
}

.gb-preview-row.podium-3 {
  border-left-color: rgba(254, 215, 170, 0.65);
  background: linear-gradient(90deg, rgba(254, 215, 170, 0.06), transparent 60%);
}

.gb-preview-main {
  display: flex;
  align-items: stretch;
  gap: 6px;
}

.gb-preview-main .gb-preview-btn {
  flex: 1;
  min-width: 0;
}

.gb-breakdown-toggle {
  flex-shrink: 0;
  font-size: 11px;
  padding: 0 9px;
  border-radius: 9px;
}

.gb-preview-breakdown {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  padding: 6px 10px;
  margin: 0 2px 2px;
  border-radius: 8px;
  background: rgba(2, 6, 23, 0.42);
  border: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.78);
}

.gb-jump-btn {
  font-size: 11px;
  padding: 2px 8px;
}

.gb-streak-pill {
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10.5px;
  background: rgba(245, 158, 11, 0.18);
  border: 1px solid rgba(251, 191, 36, 0.35);
  color: #fde68a;
}
</style>

