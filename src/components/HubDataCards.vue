<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import {
  fetchCoupleWishes,
  fetchDeviceStatus,
  fetchGuestbook,
  fetchPosts,
} from '@/lib/api'
import { blogConfig, coupleConfig } from '@/config'
import {
  applyHubLayoutPreset,
  buildCardComparisonDeltaMap,
  buildHubActionPrompts,
  buildHubCategoryBreakdown,
  buildHubComparisonDigest,
  buildHubDataSummary,
  buildHubPinnedSummary,
  buildHubSnapshotExportBundle,
  computeHubMilestones,
  computeHubQuickActionBadges,
  computeSiteVitalityIndex,
  countHubThresholdSummary,
  evaluateHubCardHealth,
  evaluateHubCardThresholds,
  evaluateHubDataFreshness,
  evaluateHubFreshness,
  exportHubDataJson,
  filterAndSortHubCards,
  filterHubCardsByQuickMode,
  formatAccessibleCardSummary,
  getHubQuickFilterLabel,
  HUB_DEFAULT_CARD_ORDER,
  HUB_LAYOUT_PRESETS,
  moveHubCardInOrder,
  nextHubQuickFilterMode,
  normalizeProgressRing,
  reorderHubCards,
  resetHubCardOrder,
  togglePinnedHubCard,
  type HubCardCategory,
  type HubDataMetricCard,
  type HubDataSnapshotInput,
  type HubDataSummaryReport,
  type HubDensityMode,
  type HubLayoutPreset,
  type HubQuickFilterMode,
  type HubViewMode,
} from '@/lib/hubDataCards'
import { safeStorage } from '@/utils'
import HubPublicTrends from './HubPublicTrends.vue'
import type { HubPublicSourceState } from '@/lib/hub-public-trends'

const PIN_STORAGE_KEY = 'tangwz:hub-pinned-cards'
const VIEW_MODE_STORAGE_KEY = 'tangwz:hub-view-mode'
const PRESET_STORAGE_KEY = 'tangwz:hub-layout-preset'
const ORDER_STORAGE_KEY = 'tangwz:hub-card-order'
const PREV_SNAPSHOT_STORAGE_KEY = 'tangwz:hub-prev-snapshot'
const DENSITY_STORAGE_KEY = 'tangwz:hub-density'
const QUICK_FILTER_STORAGE_KEY = 'tangwz:hub-quick-filter'

const DEFAULT_CARD_ORDER: HubDataMetricCard['id'][] = [...HUB_DEFAULT_CARD_ORDER]

const router = useRouter()
const loading = ref(true)
const postSourceState = ref<HubPublicSourceState>('pending')
const guestbookSourceState = ref<HubPublicSourceState>('pending')
const wishesSourceState = ref<HubPublicSourceState>('pending')
const deviceSourceState = ref<HubPublicSourceState>('pending')
const snapshotIncomplete = ref(false)
const publicSourceStates = computed(() => ({ posts: postSourceState.value, guestbook: guestbookSourceState.value }))
const postsHasMore = ref(false)
const sampledAt = ref<number | null>(null)
let snapshotRevision = 0
const activeCategory = ref<HubCardCategory>('all')
const activePreset = ref<HubLayoutPreset>('balanced')
const pinnedIds = ref<string[]>([])
const customOrder = ref<HubDataMetricCard['id'][]>([...DEFAULT_CARD_ORDER])
const previousReport = ref<HubDataSummaryReport | null>(null)
const viewMode = ref<HubViewMode>('detailed')
const densityMode = ref<HubDensityMode>('cozy')
const quickFilterMode = ref<HubQuickFilterMode>('all')
const copiedMd = ref(false)
const copiedJson = ref(false)
const lastSyncedAtMs = ref<number | null>(null)
const dataFreshness = computed(() => evaluateHubDataFreshness(lastSyncedAtMs.value))
const lastSyncedTimeLabel = computed(() => {
  if (!lastSyncedAtMs.value) return '--:--'
  const d = new Date(lastSyncedAtMs.value)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
})

const categories: Array<{ id: HubCardCategory; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'love', label: '恋爱与心愿' },
  { id: 'content', label: '内容与互动' },
  { id: 'system', label: '设备与日常' },
]

const rawData = ref<HubDataSnapshotInput>({
  anniversary: coupleConfig.anniversary,
  blogSince: blogConfig.since,
})

function loadPinnedCards(): string[] {
  try {
    const raw = safeStorage.get(PIN_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function loadCustomOrder(): HubDataMetricCard['id'][] {
  try {
    const raw = safeStorage.get(ORDER_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (!Array.isArray(parsed)) return [...DEFAULT_CARD_ORDER]
    const valid = parsed.filter((x): x is HubDataMetricCard['id'] =>
      DEFAULT_CARD_ORDER.includes(x as HubDataMetricCard['id']),
    )
    return valid.length === DEFAULT_CARD_ORDER.length ? valid : [...DEFAULT_CARD_ORDER]
  } catch {
    return [...DEFAULT_CARD_ORDER]
  }
}

function loadPreviousReport(): HubDataSummaryReport | null {
  try {
    const raw = safeStorage.get(PREV_SNAPSHOT_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as HubDataSummaryReport) : null
  } catch {
    return null
  }
}

function handleTogglePin(cardId: string, ev: Event) {
  ev.stopPropagation()
  pinnedIds.value = togglePinnedHubCard(pinnedIds.value, cardId)
  safeStorage.set(PIN_STORAGE_KEY, JSON.stringify(pinnedIds.value))
}

const draggedCardId = ref<HubDataMetricCard['id'] | null>(null)
const dragOverCardId = ref<HubDataMetricCard['id'] | null>(null)

function onCardDragStart(cardId: HubDataMetricCard['id'], event: DragEvent): void {
  draggedCardId.value = cardId
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', cardId)
  }
}

function onCardDragOver(cardId: HubDataMetricCard['id'], event: DragEvent): void {
  if (!draggedCardId.value || draggedCardId.value === cardId) return
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  dragOverCardId.value = cardId
}

function onCardDrop(targetId: HubDataMetricCard['id'], event: DragEvent): void {
  const sourceId = draggedCardId.value || (event.dataTransfer?.getData('text/plain') as HubDataMetricCard['id'] | undefined)
  draggedCardId.value = null
  dragOverCardId.value = null
  if (!sourceId || sourceId === targetId) return
  const next = [...customOrder.value]
  const fromIdx = next.indexOf(sourceId)
  const toIdx = next.indexOf(targetId)
  if (fromIdx === -1 || toIdx === -1) return
  next.splice(fromIdx, 1)
  next.splice(toIdx, 0, sourceId)
  customOrder.value = next
  safeStorage.set(ORDER_STORAGE_KEY, JSON.stringify(customOrder.value))
}

function onCardDragEnd(): void {
  draggedCardId.value = null
  dragOverCardId.value = null
}

function handleMoveCard(cardId: HubDataMetricCard['id'], direction: 'left' | 'right', ev: Event) {
  ev.stopPropagation()
  customOrder.value = moveHubCardInOrder(customOrder.value, cardId, direction)
  safeStorage.set(ORDER_STORAGE_KEY, JSON.stringify(customOrder.value))
}

async function loadSnapshot() {
  const revision = ++snapshotRevision
  loading.value = true
  snapshotIncomplete.value = false
  postSourceState.value = 'pending'
  guestbookSourceState.value = 'pending'
  wishesSourceState.value = 'pending'
  deviceSourceState.value = 'pending'
  try {
    const [postsRes, gbRes, wishesRes, statusRes] = await Promise.allSettled([
      fetchPosts(50, 0),
      fetchGuestbook(),
      fetchCoupleWishes(),
      fetchDeviceStatus(),
    ])
    if (revision !== snapshotRevision) return

    const postsReady = postsRes.status === 'fulfilled'
    const guestbookReady = gbRes.status === 'fulfilled'
    postSourceState.value = postsReady ? 'ready' : 'failed'
    guestbookSourceState.value = guestbookReady ? 'ready' : 'failed'
    wishesSourceState.value = wishesRes.status === 'fulfilled' ? 'ready' : 'failed'
    deviceSourceState.value = statusRes.status === 'fulfilled' ? 'ready' : 'failed'
    postsHasMore.value = postsReady ? postsRes.value.hasMore : false
    const anyPublicSourceReady = postsReady || guestbookReady
    const sampledAtMs = anyPublicSourceReady ? Date.now() : null
    sampledAt.value = sampledAtMs
    const nextData: HubDataSnapshotInput = {
      anniversary: coupleConfig.anniversary,
      blogSince: blogConfig.since,
      // Retain last-known card inputs on failure; trend rows use only a fresh sample timestamp.
      posts: postsReady ? postsRes.value.posts : rawData.value.posts,
      guestbook: guestbookReady ? gbRes.value : rawData.value.guestbook,
      wishes: wishesRes.status === 'fulfilled' ? wishesRes.value : rawData.value.wishes,
      devices: statusRes.status === 'fulfilled' ? statusRes.value : rawData.value.devices,
      ...(sampledAtMs !== null ? { nowMs: sampledAtMs } : {}),
    }
    rawData.value = nextData
    const allSourcesReady = postsReady && guestbookReady
      && wishesRes.status === 'fulfilled' && statusRes.status === 'fulfilled'
    snapshotIncomplete.value = !allSourcesReady
    if (allSourcesReady) {
      const nextReport = buildHubDataSummary(nextData)
      safeStorage.set(PREV_SNAPSHOT_STORAGE_KEY, JSON.stringify(nextReport))
      lastSyncedAtMs.value = sampledAtMs
    }
  } finally {
    if (revision === snapshotRevision) loading.value = false
  }
}

const hasCustomOrder = computed(() => customOrder.value.length > 0)

function handleResetOrder(): void {
  customOrder.value = []
  safeStorage.remove(ORDER_STORAGE_KEY)
}

onMounted(() => {
  pinnedIds.value = loadPinnedCards()
  customOrder.value = loadCustomOrder()
  previousReport.value = loadPreviousReport()
  const savedMode = safeStorage.get(VIEW_MODE_STORAGE_KEY)
  if (savedMode === 'compact' || savedMode === 'detailed') {
    viewMode.value = savedMode
  }
  const savedDensity = safeStorage.get(DENSITY_STORAGE_KEY)
  if (savedDensity === 'cozy' || savedDensity === 'dense') {
    densityMode.value = savedDensity
  }
  const savedPreset = safeStorage.get(PRESET_STORAGE_KEY)
  if (HUB_LAYOUT_PRESETS.some((p) => p.id === savedPreset)) {
    activePreset.value = savedPreset as HubLayoutPreset
  }
  const savedQuickFilter = safeStorage.get(QUICK_FILTER_STORAGE_KEY)
  if (savedQuickFilter === 'all' || savedQuickFilter === 'pinned' || savedQuickFilter === 'attention') {
    quickFilterMode.value = savedQuickFilter
  }
  void loadSnapshot()
})

onUnmounted(() => {
  snapshotRevision += 1
})

const report = computed(() => buildHubDataSummary(rawData.value))
const comparisonDigest = computed(() => buildHubComparisonDigest(report.value, previousReport.value))
const cardComparisonDeltas = computed(() => {
  if (snapshotIncomplete.value || postSourceState.value === 'pending' || guestbookSourceState.value === 'pending') return {}
  return buildCardComparisonDeltaMap(report.value, previousReport.value)
})
const displayCards = computed(() => {
  const sources: Partial<Record<HubDataMetricCard['id'], { state: HubPublicSourceState; hasSample: boolean }>> = {
    posts: { state: postSourceState.value, hasSample: rawData.value.posts !== undefined },
    guestbook: { state: guestbookSourceState.value, hasSample: rawData.value.guestbook !== undefined },
    couple: { state: wishesSourceState.value, hasSample: rawData.value.wishes !== undefined },
    devices: { state: deviceSourceState.value, hasSample: rawData.value.devices !== undefined },
  }
  return report.value.cards.map((card) => {
    const source = sources[card.id]
    if (!source || source.state === 'ready') return card
    const pending = source.state === 'pending'
    if (source.hasSample) {
      return {
        ...card,
        badge: pending ? '正在刷新' : '旧样本',
        subtext: pending ? '正在更新；当前数字来自最近一次可用样本' : '来源读取失败；当前数字来自最近一次可用样本，并非实时状态',
        trendDelta: undefined,
        sparkline: undefined,
      }
    }
    return {
      ...card,
      value: pending ? '读取中…' : '暂不可用',
      badge: pending ? '读取中' : '读取失败',
      subtext: pending ? '正在读取公开样本，暂不报告零值' : '来源读取失败，尚无可用样本',
      trendDelta: undefined,
      sparkline: undefined,
    }
  })
})
const vitality = computed(() => computeSiteVitalityIndex(report.value))
const crossTrend = computed(() => ({
  summaryLabel: '实测日期趋势见下方公开记录样本表（不是全部站点指标的历史）',
}))
const healthOverview = computed(() => evaluateHubCardHealth(report.value))
const cardThresholds = computed(() => evaluateHubCardThresholds(report.value))
const thresholdSummary = computed(() => countHubThresholdSummary(cardThresholds.value))
const pinnedSummary = computed(() => buildHubPinnedSummary(report.value.cards, pinnedIds.value))
const categoryBreakdown = computed(() =>
  buildHubCategoryBreakdown(visibleCards.value, report.value.cards.length),
)
const freshnessOverview = computed(() => evaluateHubFreshness(rawData.value))
const quickBadges = computed(() => computeHubQuickActionBadges(report.value))
const milestones = computed(() =>
  computeHubMilestones(report.value, { anniversary: rawData.value.anniversary }),
)
const topActionPrompt = computed(
  () => buildHubActionPrompts(report.value, milestones.value, 1)[0] ?? null,
)
const visibleCards = computed(() => {
  let base: HubDataMetricCard[]
  if (activeCategory.value !== 'all') {
    const filtered = filterAndSortHubCards(displayCards.value, {
      category: activeCategory.value,
      pinnedIds: pinnedIds.value,
    })
    base = reorderHubCards(filtered, customOrder.value, pinnedIds.value)
  } else {
    const presetCards = applyHubLayoutPreset(displayCards.value, activePreset.value, pinnedIds.value)
    base = activePreset.value === 'balanced'
      ? reorderHubCards(presetCards, customOrder.value, pinnedIds.value)
      : presetCards
  }
  return filterHubCardsByQuickMode(base, {
    mode: quickFilterMode.value,
    pinnedIds: pinnedIds.value,
    healthOverview: healthOverview.value,
    comparisonDeltas: cardComparisonDeltas.value,
  })
})

function cycleQuickFilter() {
  quickFilterMode.value = nextHubQuickFilterMode(quickFilterMode.value)
  safeStorage.set(QUICK_FILTER_STORAGE_KEY, quickFilterMode.value)
}

function resetQuickFilter() {
  quickFilterMode.value = 'all'
  safeStorage.set(QUICK_FILTER_STORAGE_KEY, 'all')
}

function cycleLayoutPreset() {
  const idx = HUB_LAYOUT_PRESETS.findIndex((p) => p.id === activePreset.value)
  const next = HUB_LAYOUT_PRESETS[(idx + 1) % HUB_LAYOUT_PRESETS.length] ?? HUB_LAYOUT_PRESETS[0]!
  activePreset.value = next.id
  activeCategory.value = next.category
  viewMode.value = next.viewMode
  safeStorage.set(PRESET_STORAGE_KEY, next.id)
  safeStorage.set(VIEW_MODE_STORAGE_KEY, next.viewMode)
}

const currentPresetLabel = computed(
  () => HUB_LAYOUT_PRESETS.find((p) => p.id === activePreset.value)?.label ?? '均衡全景',
)

function toggleViewMode() {
  viewMode.value = viewMode.value === 'detailed' ? 'compact' : 'detailed'
  safeStorage.set(VIEW_MODE_STORAGE_KEY, viewMode.value)
}

function toggleDensityMode() {
  densityMode.value = densityMode.value === 'cozy' ? 'dense' : 'cozy'
  safeStorage.set(DENSITY_STORAGE_KEY, densityMode.value)
}

const hasCustomArrangement = computed(
  () =>
    pinnedIds.value.length > 0 ||
    customOrder.value.some((id, idx) => id !== DEFAULT_CARD_ORDER[idx]),
)

function resetCardArrangement() {
  pinnedIds.value = []
  customOrder.value = resetHubCardOrder()
  safeStorage.set(PIN_STORAGE_KEY, JSON.stringify([]))
  safeStorage.set(ORDER_STORAGE_KEY, JSON.stringify(customOrder.value))
}

async function copyPulseMarkdown() {
  try {
    const bundle = buildHubSnapshotExportBundle(report.value, {
      milestones: milestones.value,
      previousReport: previousReport.value,
    })
    await navigator.clipboard.writeText(bundle.markdown)
    copiedMd.value = true
    setTimeout(() => {
      copiedMd.value = false
    }, 1800)
  } catch {
    // ignore clipboard errors
  }
}

async function copyPulseJson() {
  try {
    const bundle = buildHubSnapshotExportBundle(report.value, {
      milestones: milestones.value,
      previousReport: previousReport.value,
    })
    await navigator.clipboard.writeText(
      bundle.json || exportHubDataJson(report.value, { milestones: milestones.value }),
    )
    copiedJson.value = true
    setTimeout(() => {
      copiedJson.value = false
    }, 1800)
  } catch {
    // ignore clipboard errors
  }
}
</script>

<template>
  <section class="hub-data-section" aria-label="全站数据脉冲">
    <div class="hub-data-head">
      <div class="hub-data-title-wrap">
        <span class="hub-data-dot" :class="{ loading }" />
        <span class="hub-data-title">全站数据概览</span>
        <span class="hub-vitality-badge" :data-level="vitality.level">
          活力 {{ vitality.score }} · {{ vitality.label }}
        </span>
        <span class="hub-trend-pill">{{ crossTrend.summaryLabel }}</span>
        <span class="hub-health-pill" :data-attention="healthOverview.attentionCount > 0">
          {{ healthOverview.statusLabel }}
        </span>
        <button
          v-if="healthOverview.attentionCount > 0"
          type="button"
          class="hub-health-pill"
          data-attention="true"
          :aria-pressed="quickFilterMode === 'attention'"
          :title="`当前有 ${healthOverview.attentionCount} 项待关注通知，点击仅看需关注卡片`"
          @click="quickFilterMode = quickFilterMode === 'attention' ? 'all' : 'attention'"
        >
          通知：需关注 {{ healthOverview.attentionCount }} 项
        </button>
        <span v-else-if="!loading" class="hub-health-pill" title="当前无待处理通知">
          通知：一切正常
        </span>
        <span class="hub-health-pill" :data-attention="freshnessOverview.staleCount > 0">
          {{ freshnessOverview.label }}
        </span>
        <span v-if="lastSyncedTimeLabel" class="hub-health-pill" title="最近一次数据同步时间">
          同步于 {{ lastSyncedTimeLabel }}
        </span>
        <span v-if="pinnedIds.length > 0" class="hub-health-pill" title="当前已置顶卡片数量">
          置顶 {{ pinnedIds.length }}
        </span>
        <span v-if="quickFilterMode !== 'all'" class="hub-health-pill" title="当前快捷筛选模式">
          筛选：{{ getHubQuickFilterLabel(quickFilterMode) }}
        </span>
        <span
          v-if="thresholdSummary.goalMetCount > 0"
          class="hub-health-pill"
          data-threshold-summary="goal-met"
        >
          达标 {{ thresholdSummary.goalMetCount }}
        </span>
        <span v-if="comparisonDigest.hasChanges && !snapshotIncomplete && postSourceState !== 'pending' && guestbookSourceState !== 'pending'" class="hub-compare-pill">
          较上次：{{ comparisonDigest.summaryText }}
        </span>
        <span
          v-if="pinnedSummary.hasPinned"
          class="hub-health-pill"
          data-pinned-summary="true"
        >
          {{ pinnedSummary.summaryLabel }}
        </span>
        <span
          class="hub-health-pill"
          data-category-breakdown="true"
        >
          {{ categoryBreakdown.summaryLabel }}
        </span>
        <span
          class="hub-freshness-pill"
          :data-freshness="dataFreshness.level"
          :title="`上次同步：${dataFreshness.ageLabel} (${lastSyncedTimeLabel})`"
        >
          {{ dataFreshness.statusLabel }} · {{ lastSyncedTimeLabel }}
        </span>
        <button
          v-if="topActionPrompt"
          type="button"
          class="glass-chip hub-action-prompt"
          @click="router.push(topActionPrompt.to)"
        >
          {{ topActionPrompt.title }} · {{ topActionPrompt.actionLabel }}
        </button>
      </div>
      <div class="hub-data-meta">
        <div class="hub-cat-pills" role="tablist" aria-label="脉冲分类筛选">
          <button
            v-for="cat in categories"
            :key="cat.id"
            type="button"
            role="tab"
            class="glass-chip hub-cat-btn"
            :class="{ on: activeCategory === cat.id }"
            :aria-selected="activeCategory === cat.id"
            @click="activeCategory = cat.id"
          >
            {{ cat.label }}
          </button>
        </div>
        <button
          type="button"
          class="glass-chip hub-refresh-btn"
          :disabled="loading"
          title="重新拉取最新数据"
          @click="loadSnapshot"
        >
          {{ loading ? '刷新中…' : '刷新数据' }}
        </button>
        <button
          type="button"
          class="glass-chip hub-refresh-btn"
          title="切换看板预设布局"
          @click="cycleLayoutPreset"
        >
          布局：{{ currentPresetLabel }}
        </button>
        <button
          type="button"
          class="glass-chip hub-refresh-btn"
          @click="toggleViewMode"
        >
          {{ viewMode === 'compact' ? '详尽' : '紧凑' }}
        </button>
        <button
          type="button"
          class="glass-chip hub-refresh-btn"
          title="切换卡片密度"
          @click="toggleDensityMode"
        >
          {{ densityMode === 'dense' ? '密度：高' : '密度：舒' }}
        </button>
        <button
          type="button"
          class="glass-chip hub-refresh-btn"
          :class="{ on: quickFilterMode !== 'all' }"
          title="快速筛选卡片"
          @click="cycleQuickFilter"
        >
          筛选：{{ getHubQuickFilterLabel(quickFilterMode) }}
        </button>
        <button
          v-if="hasCustomArrangement"
          type="button"
          class="glass-chip hub-refresh-btn"
          title="恢复默认排序与置顶"
          @click="resetCardArrangement"
        >
          重置排序
        </button>
        <button
          type="button"
          class="glass-chip hub-refresh-btn"
          @click="copyPulseMarkdown"
        >
          {{ copiedMd ? '已复制摘要' : '复制摘要' }}
        </button>
        <button
          type="button"
          class="glass-chip hub-refresh-btn"
          @click="copyPulseJson"
        >
          {{ copiedJson ? '已导出 JSON' : '导出 JSON' }}
        </button>
        <button
          type="button"
          class="glass-chip hub-refresh-btn"
          :disabled="loading"
          @click="loadSnapshot"
        >
          {{ loading ? '同步中…' : '刷新数据' }}
        </button>
      </div>
    </div>
    <p v-if="snapshotIncomplete" class="hub-source-warning" role="status">
      部分数据源读取失败；公开趋势会单独标示不可比较，其他卡片可能保留最近可用摘要。本次不计作完整同步。请刷新重试。
    </p>

    <div v-if="milestones.length > 0" class="hub-milestones" aria-label="近期里程碑倒计时">
      <div v-for="m in milestones" :key="m.id" class="hub-milestone-chip">
        <svg class="ms-ring" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">
          <circle cx="7" cy="7" r="5" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="1.8" />
          <circle
            cx="7"
            cy="7"
            r="5"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            :stroke-dasharray="normalizeProgressRing(m.progressPct, 100, 5).circumference"
            :stroke-dashoffset="normalizeProgressRing(m.progressPct, 100, 5).dashOffset"
            transform="rotate(-90 7 7)"
          />
        </svg>
        <span class="ms-label">{{ m.label }}</span>
        <span class="ms-rem">还剩 {{ m.remainingDays }} 天</span>
        <span class="ms-bar" aria-hidden="true">
          <span class="ms-fill" :style="{ width: `${m.progressPct}%` }" />
        </span>
      </div>
    </div>

    <div
      class="hub-data-grid"
      :class="{ 'is-compact': viewMode === 'compact', 'is-dense': densityMode === 'dense' }"
    >
      <article
        v-for="card in visibleCards"
        :key="card.id"
        class="glass hub-metric-card spotlight"
        draggable="true"
        :class="{
          'is-pinned': pinnedIds.includes(card.id),
          'has-activity': Boolean(cardComparisonDeltas[card.id]),
          'is-dragging': draggedCardId === card.id,
          'is-drag-over': dragOverCardId === card.id,
        }"
        :data-tone="card.tone"
        :data-threshold="cardThresholds[card.id].level"
        @dragstart="onCardDragStart(card.id, $event)"
        @dragover.prevent="onCardDragOver(card.id, $event)"
        @drop.prevent="onCardDrop(card.id, $event)"
        @dragend="onCardDragEnd"
      >
        <div class="metric-top">
          <RouterLink
            class="metric-card-link"
            :to="card.to"
            :aria-label="formatAccessibleCardSummary(card, { isPinned: pinnedIds.includes(card.id), actionCount: quickBadges.byCardId[card.id] })"
          >
            <span class="metric-title">{{ card.label }}</span>
          </RouterLink>
          <div class="metric-top-right" role="group" :aria-label="`${card.label}卡片操作`">
            <span v-if="cardComparisonDeltas[card.id]" class="metric-compare-delta">
              {{ cardComparisonDeltas[card.id] }}
            </span>
            <span v-if="card.badge" class="metric-badge">{{ card.badge }}</span>
            <template v-if="viewMode === 'detailed'">
              <button
                type="button"
                class="order-btn"
                aria-label="上移卡片"
                title="上移"
                @click="handleMoveCard(card.id, 'left', $event)"
              >
                上移
              </button>
              <button
                type="button"
                class="order-btn"
                aria-label="下移卡片"
                title="下移"
                @click="handleMoveCard(card.id, 'right', $event)"
              >
                下移
              </button>
            </template>
            <button
              type="button"
              class="pin-btn"
              :class="{ on: pinnedIds.includes(card.id) }"
              :aria-label="pinnedIds.includes(card.id) ? '取消置顶卡片' : '置顶该指标卡'"
              :title="pinnedIds.includes(card.id) ? '取消置顶' : '置顶卡片'"
              @click="handleTogglePin(card.id, $event)"
            >
              ★
            </button>
          </div>
        </div>
        <div class="metric-value-row">
          <span class="metric-value">{{ card.value }}</span>
        </div>
        <div v-if="viewMode === 'detailed'" class="metric-foot">
          <span class="metric-sub">{{ card.subtext }}</span>
          <span
            v-if="cardThresholds[card.id].level !== 'normal'"
            class="metric-threshold-tag"
            :data-level="cardThresholds[card.id].level"
          >
            {{ cardThresholds[card.id].label }}
          </span>
          <span v-if="card.trendDelta" class="metric-delta">
            {{ card.trendDelta }}
          </span>
        </div>
      </article>
    </div>
    <div class="hub-pulse-strip" role="status" aria-label="数据卡脉冲摘要">
      <span>当前展示 {{ visibleCards.length }} 张数据卡</span>
      <span v-if="pinnedIds.length > 0">已置顶 {{ pinnedIds.length }} 项</span>
      <span v-if="thresholdSummary.goalMetCount > 0">已达标 {{ thresholdSummary.goalMetCount }} 项</span>
      <button
        v-if="hasCustomOrder"
        type="button"
        class="glass-chip hub-refresh-btn"
        @click="handleResetOrder"
      >
        恢复默认顺序
      </button>
      <button
        v-if="quickFilterMode !== 'all'"
        type="button"
        class="glass-chip hub-refresh-btn"
        @click="resetQuickFilter"
      >
        显示全部
      </button>
    </div>
    <HubPublicTrends
      :data="rawData"
      :sources="publicSourceStates"
      :posts-has-more="postsHasMore"
      :sampled-at="sampledAt"
    />
    <div v-if="visibleCards.length === 0" class="hub-empty-state">
      <span>当前筛选（{{ getHubQuickFilterLabel(quickFilterMode) }}）暂无匹配卡片</span>
      <button type="button" class="glass-chip hub-refresh-btn" @click="resetQuickFilter">
        显示全部
      </button>
    </div>
  </section>
</template>

<style scoped>
.hub-data-section {
  width: 100%;
  margin-top: 6px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.hub-source-warning {
  margin: 0;
  min-width: 0;
  padding-left: 10px;
  border-left: 2px solid rgb(251 191 36 / 72%);
  font-size: .8rem;
  line-height: 1.6;
  overflow-wrap: anywhere;
  color: rgb(255 255 255 / 90%);
}

.hub-metric-card[data-threshold='goal-met'] {
  box-shadow: inset 0 0 0 1px rgba(52, 211, 153, 0.28);
}

.hub-metric-card[data-threshold='warning'] {
  box-shadow: inset 0 0 0 1px rgba(251, 191, 36, 0.28);
}

.metric-threshold-tag {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 999px;
  letter-spacing: 0.02em;
  white-space: nowrap;
}

.metric-threshold-tag[data-level='goal-met'] {
  color: #6ee7b7;
  background: rgba(16, 185, 129, 0.16);
}

.metric-threshold-tag[data-level='warning'] {
  color: #fcd34d;
  background: rgba(245, 158, 11, 0.16);
}

.hub-data-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 0 4px;
}

.hub-data-title-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.hub-data-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #10b981;
  box-shadow: 0 0 10px #10b981;
}

.hub-data-dot.loading {
  background: #f59e0b;
  box-shadow: 0 0 10px #f59e0b;
}

.hub-data-title {
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: rgba(255, 255, 255, 0.88);
}

.hub-milestones {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 0 4px;
}

.hub-milestone-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 0.72rem;
  color: rgba(255, 255, 255, 0.82);
}

.ms-rem {
  color: rgba(255, 255, 255, 0.56);
}

.ms-bar {
  width: 36px;
  height: 4px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.14);
  overflow: hidden;
}

.ms-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #6366f1, #ec4899);
}

.hub-data-grid.is-compact {
  gap: 8px;
}

.hub-data-grid.is-compact .hub-metric-card {
  padding: 10px 12px;
}

.hub-data-grid.is-dense {
  grid-template-columns: repeat(auto-fit, minmax(136px, 1fr));
  gap: 7px;
}

.hub-data-grid.is-dense .hub-metric-card {
  padding: 9px 11px;
  gap: 3px;
}

.hub-vitality-badge {
  font-size: 0.7rem;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(16, 185, 129, 0.14);
  border: 1px solid rgba(16, 185, 129, 0.32);
  color: #a7f3d0;
  font-variant-numeric: tabular-nums;
}

.hub-vitality-badge[data-level='vibrant'] {
  background: rgba(244, 114, 182, 0.15);
  border-color: rgba(244, 114, 182, 0.36);
  color: #fbcfe8;
}

.hub-trend-pill {
  font-size: 0.68rem;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(99, 102, 241, 0.14);
  border: 1px solid rgba(165, 180, 252, 0.28);
  color: rgba(224, 231, 255, 0.9);
}

.hub-health-pill {
  font-size: 0.68rem;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(16, 185, 129, 0.14);
  border: 1px solid rgba(110, 231, 183, 0.28);
  color: rgba(209, 250, 229, 0.92);
}

.hub-health-pill[data-attention='true'] {
  background: rgba(245, 158, 11, 0.16);
  border-color: rgba(252, 211, 77, 0.34);
  color: #fde68a;
}

.hub-compare-pill {
  font-size: 0.68rem;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(236, 72, 153, 0.14);
  border: 1px solid rgba(244, 114, 182, 0.3);
  color: #fbcfe8;
}

.hub-freshness-pill {
  font-size: 0.68rem;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(16, 185, 129, 0.12);
  border: 1px solid rgba(110, 231, 183, 0.28);
  color: #a7f3d0;
}

.hub-freshness-pill[data-freshness='aging'] {
  background: rgba(245, 158, 11, 0.14);
  border-color: rgba(252, 211, 77, 0.32);
  color: #fde68a;
}

.hub-freshness-pill[data-freshness='stale'] {
  background: rgba(255, 255, 255, 0.06);
  border-color: rgba(255, 255, 255, 0.16);
  color: rgba(255, 255, 255, 0.72);
}

.hub-action-prompt {
  font-size: 0.68rem;
  padding: 2px 9px;
  border-radius: 999px;
  color: rgba(244, 244, 255, 0.92);
}

.ms-ring {
  color: #c7d2fe;
  flex-shrink: 0;
}

.hub-data-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.hub-cat-pills {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.hub-cat-btn {
  padding: 3px 9px;
  font-size: 0.71rem;
  color: var(--text-muted);
  cursor: pointer;
}

.hub-cat-btn.on {
  color: #fff;
  border-color: rgba(165, 180, 252, 0.55);
}

.hub-refresh-btn {
  padding: 4px 10px;
  font-size: 0.72rem;
  color: var(--text-muted);
  cursor: pointer;
}

.hub-refresh-btn.on {
  color: #fff;
  border-color: rgba(165, 180, 252, 0.55);
}

.hub-empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 14px 12px;
  border-radius: 12px;
  border: 1px dashed rgba(255, 255, 255, 0.14);
  color: var(--text-muted);
  font-size: 0.76rem;
}

.hub-data-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
}

.hub-metric-card {
  position: relative;
  padding: 13px 15px;
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 5px;
  color: var(--text);
  transition: transform 0.28s var(--ease-spring), border-color 0.25s;
}

.hub-metric-card.is-pinned {
  border-color: rgba(251, 191, 36, 0.35);
}

.hub-metric-card.has-activity {
  border-color: rgba(244, 114, 182, 0.34);
}

.hub-metric-card:hover,
.hub-metric-card:focus-within {
  transform: translateY(-3px);
}

.metric-card-link {
  color: inherit;
  text-decoration: none;
}

.metric-card-link::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  border-radius: var(--radius);
}

.metric-card-link:focus-visible {
  outline: none;
}

.metric-card-link:focus-visible::after {
  outline: 2px solid var(--accent-soft);
  outline-offset: 2px;
}

.metric-top-right button {
  position: relative;
  z-index: 2;
}

.metric-top-right button:focus-visible {
  outline: 2px solid var(--accent-soft);
  outline-offset: 2px;
}

.metric-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}

.metric-top-right {
  display: flex;
  align-items: center;
  gap: 5px;
}

.metric-title {
  font-size: 0.75rem;
  color: var(--text-muted);
  font-weight: 600;
}

.metric-badge {
  font-size: 0.67rem;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.06);
  color: rgba(255, 255, 255, 0.82);
}

.metric-compare-delta {
  font-size: 0.65rem;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(236, 72, 153, 0.16);
  color: #fbcfe8;
  font-variant-numeric: tabular-nums;
}

.order-btn {
  border: 0;
  background: transparent;
  color: rgba(255, 255, 255, 0.28);
  font-size: 0.8rem;
  line-height: 1;
  padding: 2px;
  cursor: pointer;
}

.order-btn:hover {
  color: rgba(255, 255, 255, 0.85);
}

.pin-btn {
  border: 0;
  background: transparent;
  color: rgba(255, 255, 255, 0.28);
  font-size: 0.76rem;
  line-height: 1;
  padding: 2px;
  cursor: pointer;
}

.pin-btn.on,
.pin-btn:hover {
  color: #fbbf24;
}

.metric-value-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
}

.metric-value {
  font-size: 1.28rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}

.metric-spark {
  color: rgba(199, 210, 254, 0.75);
  flex-shrink: 0;
}

.hub-metric-card[data-tone='pink'] .metric-spark {
  color: rgba(244, 114, 182, 0.8);
}

.hub-metric-card[data-tone='emerald'] .metric-spark {
  color: rgba(52, 211, 153, 0.8);
}

.hub-metric-card[data-tone='amber'] .metric-spark {
  color: rgba(251, 191, 36, 0.8);
}

.metric-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}

.metric-sub {
  font-size: 0.71rem;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.metric-delta {
  font-size: 0.66rem;
  color: rgba(165, 180, 252, 0.85);
  white-space: nowrap;
  flex-shrink: 0;
}

.metric-delta[data-trend='up'] {
  color: #a7f3d0;
}

.metric-delta[data-trend='down'] {
  color: #fde68a;
}
</style>
