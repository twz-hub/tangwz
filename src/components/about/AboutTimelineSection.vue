<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, ref, watch } from 'vue'
import { useCopyActionFeedback } from '@/composables/useCopyActionFeedback'

import type { AboutTimelineShareState } from '@/lib/aboutTimelineShare'
import {
  DEFAULT_TIMELINE_MILESTONES,
  buildTimelinePhaseGroups,
  compareTimelineMilestones,
  extractTimelineHighlightTags,
  filterMilestones,
  formatTimelineMarkdown,
  getAdjacentMilestoneId,
  getTimelinePeriods,
  getTimelineStats,
  type TimelineCategory,
  type TimelineMilestone,
  type TimelineSortOrder,
  type TimelineViewMode,
} from '@/lib/aboutTimeline'

const CopyActionFeedback = defineAsyncComponent(() => import('@/components/CopyActionFeedback.vue'))
const AboutTimelineSharePanel = defineAsyncComponent(
  () => import('./AboutTimelineSharePanel.vue'),
)

const props = withDefaults(
  defineProps<{
    initialMilestones?: TimelineMilestone[]
  }>(),
  {
    initialMilestones: () => DEFAULT_TIMELINE_MILESTONES,
  },
)

const timelineCategories: TimelineCategory[] = ['全部', '里程碑', '功能', '工程']

const timelineCategoryColors: Record<Exclude<TimelineCategory, '全部'>, string> = {
  里程碑: '#f472b6',
  功能: '#818cf8',
  工程: '#34d399',
}

const viewModes: Array<{ id: TimelineViewMode; label: string }> = [
  { id: 'timeline', label: '纵轴视图' },
  { id: 'phases', label: '阶段矩阵' },
  { id: 'compare', label: '双节点对比' },
]

const sourceMilestones = computed(() =>
  props.initialMilestones && props.initialMilestones.length > 0
    ? props.initialMilestones
    : DEFAULT_TIMELINE_MILESTONES,
)

const milestoneMap = computed(() => new Map(sourceMilestones.value.map((m) => [m.id, m])))

const viewMode = ref<TimelineViewMode>('timeline')
const activeTimelineCategory = ref<TimelineCategory>('全部')
const activeTimelinePeriod = ref<string>('全部')
const searchQuery = ref<string>('')
const activeHighlightTag = ref<string>('全部')
const sortOrder = ref<TimelineSortOrder>('asc')
const onlyMajor = ref<boolean>(false)
const shareState = computed<AboutTimelineShareState>(() => ({
  category: activeTimelineCategory.value,
  period: activeTimelinePeriod.value,
  highlightTag: activeHighlightTag.value,
  sortOrder: sortOrder.value,
  onlyMajor: onlyMajor.value,
  viewMode: viewMode.value,
  selectedMilestoneId: selectedMilestoneId.value,
  compareLeftId: compareLeftId.value,
  compareRightId: compareRightId.value,
}))

const firstId = computed(() => sourceMilestones.value[0]?.id ?? 'origin')
const lastId = computed(
  () => sourceMilestones.value[sourceMilestones.value.length - 1]?.id ?? firstId.value,
)

const selectedMilestoneId = ref<string>(firstId.value)
const expandedMilestoneIds = ref<Set<string>>(new Set([firstId.value]))

const compareLeftId = ref<string>(firstId.value)
const compareRightId = ref<string>(lastId.value)

const autoTourActive = ref<boolean>(false)
const milestoneSelectionAnnouncement = ref('')
const {
  state: copyState,
  message: copyMessage,
  manualText: copyManualText,
  copyText,
  reset: resetCopy,
} = useCopyActionFeedback()
let autoTourTimer: ReturnType<typeof setInterval> | null = null

const timelinePeriods = computed(() => getTimelinePeriods(sourceMilestones.value))

const highlightTagOptions = computed(() =>
  extractTimelineHighlightTags(sourceMilestones.value).slice(0, 8),
)

const filteredMilestones = computed(() =>
  filterMilestones(sourceMilestones.value, {
    category: activeTimelineCategory.value,
    period: activeTimelinePeriod.value,
    query: searchQuery.value,
    highlightTag: activeHighlightTag.value,
    sortOrder: sortOrder.value,
    onlyMajor: onlyMajor.value,
  }),
)

const hasActiveFilter = computed(
  () =>
    activeTimelineCategory.value !== '全部' ||
    activeTimelinePeriod.value !== '全部' ||
    searchQuery.value.trim().length > 0 ||
    activeHighlightTag.value !== '全部' ||
    onlyMajor.value,
)

// Summary values describe the filtered timeline, not the presentation direction. Keep
// the source's canonical order so reversing cards cannot make an older version current.
const timelineStatsMilestones = computed(() =>
  filterMilestones(sourceMilestones.value, {
    category: activeTimelineCategory.value,
    period: activeTimelinePeriod.value,
    query: searchQuery.value,
    highlightTag: activeHighlightTag.value,
    sortOrder: 'asc',
    onlyMajor: onlyMajor.value,
  }),
)
const timelineStats = computed(() => getTimelineStats(timelineStatsMilestones.value))

const phaseGroups = computed(() =>
  buildTimelinePhaseGroups(filteredMilestones.value, sortOrder.value),
)

const activeMilestone = computed(
  () =>
    filteredMilestones.value.find((m) => m.id === selectedMilestoneId.value) ??
    filteredMilestones.value[0] ??
    null,
)

const activeMilestoneIndex = computed(() =>
  activeMilestone.value
    ? filteredMilestones.value.findIndex((m) => m.id === activeMilestone.value!.id)
    : -1,
)

const prevMilestoneId = computed(() =>
  activeMilestone.value
    ? getAdjacentMilestoneId(filteredMilestones.value, activeMilestone.value.id, 'prev')
    : null,
)

const nextMilestoneId = computed(() =>
  activeMilestone.value
    ? getAdjacentMilestoneId(filteredMilestones.value, activeMilestone.value.id, 'next')
    : null,
)

const allExpanded = computed(
  () =>
    filteredMilestones.value.length > 0 &&
    filteredMilestones.value.every((m) => expandedMilestoneIds.value.has(m.id)),
)

const activeRelatedMilestones = computed(() => {
  const current = activeMilestone.value
  if (!current?.relatedIds?.length) return []
  return current.relatedIds
    .map((id) => milestoneMap.value.get(id))
    .filter((m): m is TimelineMilestone => Boolean(m))
})

const compareLeftNode = computed(
  () => milestoneMap.value.get(compareLeftId.value) ?? sourceMilestones.value[0] ?? null,
)
const compareRightNode = computed(
  () =>
    milestoneMap.value.get(compareRightId.value) ??
    sourceMilestones.value[sourceMilestones.value.length - 1] ??
    null,
)

const comparisonResult = computed(() => {
  if (!compareLeftNode.value || !compareRightNode.value) return null
  return compareTimelineMilestones(compareLeftNode.value, compareRightNode.value)
})

function applySharedTimelineState(state: AboutTimelineShareState) {
  stopAutoTour()
  activeTimelineCategory.value = state.category
  activeTimelinePeriod.value = state.period
  activeHighlightTag.value = state.highlightTag
  sortOrder.value = state.sortOrder
  onlyMajor.value = state.onlyMajor
  viewMode.value = state.viewMode
  compareLeftId.value = state.compareLeftId
  compareRightId.value = state.compareRightId
  searchQuery.value = ''
  selectedMilestoneId.value = state.selectedMilestoneId
  if (!filteredMilestones.value.some((item) => item.id === state.selectedMilestoneId)) {
    selectedMilestoneId.value = filteredMilestones.value[0]?.id ?? firstId.value
  }
  expandedMilestoneIds.value = new Set([selectedMilestoneId.value])
}

function ensureValidMilestoneSelection() {
  const list = filteredMilestones.value
  if (!list.some((m) => m.id === selectedMilestoneId.value) && list[0]) {
    selectMilestone(list[0].id, false)
  }
}

function selectTimelineCategory(cat: TimelineCategory) {
  activeTimelineCategory.value = cat
  ensureValidMilestoneSelection()
}

function selectTimelinePeriod(period: string) {
  activeTimelinePeriod.value = period
  ensureValidMilestoneSelection()
}

function toggleHighlightTag(tag: string) {
  activeHighlightTag.value = activeHighlightTag.value === tag ? '全部' : tag
  ensureValidMilestoneSelection()
}

function toggleSortOrder() {
  sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc'
}

function toggleOnlyMajor() {
  onlyMajor.value = !onlyMajor.value
  ensureValidMilestoneSelection()
}

function onSearchInput() {
  ensureValidMilestoneSelection()
}

function selectMilestone(id: string, announce = true) {
  selectedMilestoneId.value = id
  if (announce) {
    const target = milestoneMap.value.get(id)
    if (target) milestoneSelectionAnnouncement.value = `已选择里程碑：${target.title}。`
  }
  expandedMilestoneIds.value = new Set(expandedMilestoneIds.value).add(id)
}

function jumpToRelatedMilestone(id: string) {
  if (!filteredMilestones.value.some((m) => m.id === id)) {
    activeTimelineCategory.value = '全部'
    activeTimelinePeriod.value = '全部'
    searchQuery.value = ''
    activeHighlightTag.value = '全部'
    onlyMajor.value = false
  }
  selectMilestone(id)
}

function toggleMilestoneExpand(id: string) {
  const next = new Set(expandedMilestoneIds.value)
  if (!next.delete(id)) next.add(id)
  expandedMilestoneIds.value = next
}

function toggleExpandAll() {
  expandedMilestoneIds.value = new Set(
    allExpanded.value ? [] : filteredMilestones.value.map((m) => m.id),
  )
}

function stepMilestone(direction: 'prev' | 'next') {
  const targetId = direction === 'prev' ? prevMilestoneId.value : nextMilestoneId.value
  if (targetId) selectMilestone(targetId)
}

function stopAutoTour() {
  autoTourActive.value = false
  if (autoTourTimer !== null) {
    clearInterval(autoTourTimer)
    autoTourTimer = null
  }
}

function toggleAutoTour() {
  if (autoTourActive.value) {
    stopAutoTour()
    return
  }
  const list = filteredMilestones.value
  if (list.length <= 1) return
  autoTourActive.value = true
  autoTourTimer = setInterval(() => {
    const currentList = filteredMilestones.value
    if (currentList.length <= 1) {
      stopAutoTour()
      return
    }
    const nextId = nextMilestoneId.value ?? currentList[0]!.id
    selectMilestone(nextId, false)
  }, 2800)
}

function resetTimelineFilters() {
  stopAutoTour()
  activeTimelineCategory.value = '全部'
  activeTimelinePeriod.value = '全部'
  searchQuery.value = ''
  activeHighlightTag.value = '全部'
  sortOrder.value = 'asc'
  onlyMajor.value = false
  ensureValidMilestoneSelection()
}

watch(filteredMilestones, resetCopy, { flush: 'sync' })

async function copyTimelineReport(): Promise<void> {
  const markdown = formatTimelineMarkdown(filteredMilestones.value, timelineStats.value)
  await copyText(markdown, {
    success: '演进报告已复制。',
    manual: '无法自动复制，请手动复制下方演进报告。',
  })
}

watch(
  () => filteredMilestones.value.length,
  (len) => {
    if (len <= 1 && autoTourActive.value) {
      stopAutoTour()
    }
  },
)

onBeforeUnmount(() => {
  stopAutoTour()
  resetCopy()
})
</script>

<template>
  <section class="card glass enter" style="--d: 0.305s" aria-label="站点时间线">
    <p class="sr-only" role="status" aria-live="polite" aria-atomic="true">{{ milestoneSelectionAnnouncement }}</p>
    <!-- 顶栏：标题 + 视图切换 + 分类筛选 -->
    <div class="timeline-head">
      <div class="timeline-title-wrap">
        <h2 class="card-title">站点时间线</h2>
        <div class="timeline-view-switch" role="tablist" aria-label="时间线展示视图切换">
          <button
            v-for="mode in viewModes"
            :key="mode.id"
            type="button"
            role="tab"
            :aria-selected="viewMode === mode.id"
            class="skill-filter-chip glass-chip"
            :class="{ 'is-active': viewMode === mode.id }"
            @click="viewMode = mode.id"
          >
            {{ mode.label }}
          </button>
        </div>
      </div>

      <div class="timeline-filters" role="tablist" aria-label="时间线分类筛选">
        <button
          v-for="cat in timelineCategories"
          :key="cat"
          type="button"
          role="tab"
          :aria-selected="activeTimelineCategory === cat"
          class="skill-filter-chip glass-chip"
          :class="{ 'is-active': activeTimelineCategory === cat }"
          @click="selectTimelineCategory(cat)"
        >
          <span
            v-if="cat !== '全部'"
            class="skill-cat-dot"
            :style="{ background: timelineCategoryColors[cat] }"
            aria-hidden="true"
          ></span>
          {{ cat }}
        </button>
      </div>
    </div>

    <!-- 控制区：时段筛选 + 搜索框 + 亮点胶囊 + 摘要操作栏 -->
    <AboutTimelineSharePanel
      :state="shareState"
      :milestones="sourceMilestones"
      @apply="applySharedTimelineState"
    />

    <div class="timeline-controls">
      <div class="timeline-toolbar-row">
        <div class="timeline-periods" role="tablist" aria-label="时间线月份筛选">
          <button
            v-for="period in timelinePeriods"
            :key="period"
            type="button"
            role="tab"
            :aria-selected="activeTimelinePeriod === period"
            class="skill-filter-chip glass-chip"
            :class="{ 'is-active': activeTimelinePeriod === period }"
            @click="selectTimelinePeriod(period)"
          >
            {{ period === '全部' ? '全部时段' : period }}
          </button>
        </div>

        <div class="timeline-search-group">
          <input
            v-model="searchQuery"
            type="search"
            class="timeline-search-input glass-chip"
            placeholder="搜索里程碑、版本号或指标…"
            aria-label="搜索时间线里程碑"
            @input="onSearchInput"
          />
          <button
            type="button"
            class="skill-filter-chip glass-chip"
            :class="{ 'is-active': onlyMajor }"
            :aria-pressed="onlyMajor"
            @click="toggleOnlyMajor"
          >
            核心节点
          </button>
          <button
            type="button"
            class="skill-filter-chip glass-chip"
            :aria-label="sortOrder === 'asc' ? '切换为倒序排列' : '切换为正序排列'"
            @click="toggleSortOrder"
          >
            {{ sortOrder === 'asc' ? '正序 ↑' : '倒序 ↓' }}
          </button>
        </div>
      </div>

      <!-- 亮点标签快捷筛选栏 -->
      <div v-if="highlightTagOptions.length > 0" class="timeline-tag-bar" aria-label="亮点标签筛选">
        <span class="timeline-tag-label">亮点标签：</span>
        <button
          type="button"
          class="timeline-tag-chip glass-chip"
          :class="{ 'is-active': activeHighlightTag === '全部' }"
          @click="toggleHighlightTag('全部')"
        >
          全部标签
        </button>
        <button
          v-for="item in highlightTagOptions"
          :key="item.tag"
          type="button"
          class="timeline-tag-chip glass-chip"
          :class="{ 'is-active': activeHighlightTag === item.tag }"
          @click="toggleHighlightTag(item.tag)"
        >
          {{ item.tag }}
        </button>
      </div>

      <!-- 统计与操作栏 -->
      <div class="timeline-summary-bar">
        <div class="timeline-stat-group">
          <span class="timeline-stat-pill">共 {{ timelineStats.total }} 项</span>
          <span class="timeline-stat-pill">{{ timelineStats.span }}</span>
          <span class="timeline-stat-pill">
            里程碑 {{ timelineStats.byCategory.里程碑 }} · 功能 {{ timelineStats.byCategory.功能 }} · 工程 {{ timelineStats.byCategory.工程 }}
          </span>
          <span v-if="timelineStats.latestVersion" class="timeline-stat-pill">
            当前版本 {{ timelineStats.latestVersion }}
          </span>
        </div>

        <div class="timeline-action-group">
          <button
            v-if="hasActiveFilter"
            type="button"
            class="timeline-action-btn glass-chip"
            @click="resetTimelineFilters"
          >
            重置筛选
          </button>
          <button
            v-if="filteredMilestones.length > 0 && viewMode === 'timeline'"
            type="button"
            class="timeline-action-btn glass-chip"
            @click="toggleExpandAll"
          >
            {{ allExpanded ? '收起全部' : '展开全部' }}
          </button>
          <button
            v-if="filteredMilestones.length > 0"
            type="button"
            class="timeline-action-btn glass-chip"
            @click="copyTimelineReport"
          >
            {{ copyState === 'copied' ? '已复制演进报告' : '复制演进报告' }}
          </button>
        </div>
        <CopyActionFeedback v-if="copyState !== 'idle'" :state="copyState" :message="copyMessage" :text="copyManualText" @dismiss="resetCopy" />
      </div>
    </div>

    <!-- 视图 1：经典纵轴卡片流 -->
    <template v-if="viewMode === 'timeline'">
      <ol v-if="filteredMilestones.length > 0" class="timeline-list" aria-label="站点演进时间线">
        <li
          v-for="(item, idx) in filteredMilestones"
          :key="item.id"
          v-reveal
          class="timeline-item"
          :style="{ '--rd': `${idx * 0.04}s` }"
        >
          <div
            class="timeline-card glass-chip spotlight"
            :class="{ 'is-active': activeMilestone?.id === item.id }"
          >
            <span
              class="timeline-node"
              :style="{ background: timelineCategoryColors[item.category] }"
              aria-hidden="true"
            ></span>
            <div class="timeline-card-row">
              <button
                type="button"
                class="timeline-btn"
                :aria-pressed="activeMilestone?.id === item.id"
                @click="selectMilestone(item.id)"
              >
                <span class="timeline-meta">
                  <span class="timeline-date">{{ item.date }}</span>
                  <span v-if="item.version" class="timeline-version-badge">{{ item.version }}</span>
                  <span class="timeline-badge">{{ item.category }}</span>
                </span>
                <span class="timeline-title">{{ item.title }}</span>
              </button>
              <button
                type="button"
                class="timeline-expand-btn"
                :aria-expanded="expandedMilestoneIds.has(item.id)"
                :aria-label="`${expandedMilestoneIds.has(item.id) ? '收起' : '展开'} ${item.title} 详情`"
                @click="toggleMilestoneExpand(item.id)"
              >
                <svg
                  viewBox="0 0 24 24"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  class="timeline-chevron"
                  :class="{ 'is-open': expandedMilestoneIds.has(item.id) }"
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
            </div>
            <div v-if="expandedMilestoneIds.has(item.id)" class="timeline-inline-body">
              <p class="timeline-inline-desc">{{ item.summary }}</p>

              <div v-if="item.metrics?.length" class="timeline-metrics-row">
                <span
                  v-for="m in item.metrics"
                  :key="`${item.id}-${m.label}`"
                  class="timeline-metric-pill"
                >
                  <span class="timeline-metric-label">{{ m.label }}</span>
                  <strong class="timeline-metric-val">{{ m.value }}</strong>
                </span>
              </div>

              <div class="timeline-inline-foot">
                <div class="timeline-highlights">
                  <span v-for="tag in item.highlights" :key="tag" class="skill-mini-chip">
                    {{ tag }}
                  </span>
                </div>
                <RouterLink
                  v-if="item.route"
                  :to="item.route"
                  class="timeline-route-link glass-chip"
                >
                  前往 {{ item.routeLabel || item.title }} →
                </RouterLink>
              </div>
            </div>
          </div>
        </li>
      </ol>

      <div v-else class="timeline-empty glass-chip">
        <p class="timeline-detail-desc">当前筛选条件下暂无里程碑记录</p>
        <button type="button" class="timeline-action-btn glass-chip" @click="resetTimelineFilters">
          重置筛选
        </button>
      </div>
    </template>

    <!-- 视图 2：阶段矩阵 / 演进图谱视图 -->
    <template v-else-if="viewMode === 'phases'">
      <div v-if="phaseGroups.length > 0" class="phase-matrix" aria-label="阶段演进矩阵">
        <div v-for="group in phaseGroups" :key="group.period" class="phase-group glass-chip">
          <div class="phase-group-head">
            <div class="phase-group-title-row">
              <strong class="phase-group-title">{{ group.label }}</strong>
              <span class="timeline-badge">{{ group.count }} 个节点</span>
            </div>
            <div class="phase-group-cats">
              <span v-if="group.categories.里程碑 > 0" class="timeline-stat-pill">
                里程碑 {{ group.categories.里程碑 }}
              </span>
              <span v-if="group.categories.功能 > 0" class="timeline-stat-pill">
                功能 {{ group.categories.功能 }}
              </span>
              <span v-if="group.categories.工程 > 0" class="timeline-stat-pill">
                工程 {{ group.categories.工程 }}
              </span>
            </div>
          </div>

          <div class="phase-grid">
            <article
              v-for="item in group.items"
              :key="item.id"
              class="phase-card glass-chip"
              :class="{ 'is-active': activeMilestone?.id === item.id }"
              @click="selectMilestone(item.id)"
            >
              <div class="phase-card-top">
                <span class="timeline-meta">
                  <span
                    class="skill-cat-dot"
                    :style="{ background: timelineCategoryColors[item.category] }"
                    aria-hidden="true"
                  ></span>
                  <span v-if="item.version" class="timeline-version-badge">{{ item.version }}</span>
                  <span class="timeline-badge">{{ item.category }}</span>
                </span>
                <span v-if="item.impactScore" class="timeline-score-pill">
                  演进指数 {{ item.impactScore }}
                </span>
              </div>
              <h3 class="timeline-title">{{ item.title }}</h3>
              <p class="timeline-inline-desc">{{ item.summary }}</p>
              <div class="timeline-highlights">
                <span v-for="tag in item.highlights" :key="tag" class="skill-mini-chip">
                  {{ tag }}
                </span>
              </div>
            </article>
          </div>
        </div>
      </div>

      <div v-else class="timeline-empty glass-chip">
        <p class="timeline-detail-desc">当前筛选条件下暂无阶段数据</p>
        <button type="button" class="timeline-action-btn glass-chip" @click="resetTimelineFilters">
          重置筛选
        </button>
      </div>
    </template>

    <!-- 视图 3：双节点对比视图 -->
    <template v-else>
      <div class="compare-panel glass-chip" aria-label="里程碑双节点对比">
        <div class="compare-selectors">
          <label class="compare-field">
            <span class="compare-label">基准节点 A</span>
            <select v-model="compareLeftId" class="compare-select glass-chip" aria-label="选择基准节点 A">
              <option v-for="m in sourceMilestones" :key="`left-${m.id}`" :value="m.id">
                [{{ m.date }}] {{ m.title }} {{ m.version ? `(${m.version})` : '' }}
              </option>
            </select>
          </label>
          <span class="compare-vs" aria-hidden="true">VS</span>
          <label class="compare-field">
            <span class="compare-label">对比节点 B</span>
            <select v-model="compareRightId" class="compare-select glass-chip" aria-label="选择对比节点 B">
              <option v-for="m in sourceMilestones" :key="`right-${m.id}`" :value="m.id">
                [{{ m.date }}] {{ m.title }} {{ m.version ? `(${m.version})` : '' }}
              </option>
            </select>
          </label>
        </div>

        <div v-if="comparisonResult" class="compare-body">
          <p class="compare-summary">{{ comparisonResult.summaryText }}</p>

          <div class="compare-cards">
            <div
              v-for="node in [comparisonResult.earlier, comparisonResult.later]"
              :key="`cmp-${node.id}`"
              class="compare-card glass-chip"
            >
              <div class="timeline-meta">
                <span
                  class="skill-cat-dot"
                  :style="{ background: timelineCategoryColors[node.category] }"
                  aria-hidden="true"
                ></span>
                <span class="timeline-date">{{ node.date }}</span>
                <span v-if="node.version" class="timeline-version-badge">{{ node.version }}</span>
                <span class="timeline-badge">{{ node.category }}</span>
              </div>
              <h4 class="timeline-title">{{ node.title }}</h4>
              <p class="timeline-inline-desc">{{ node.summary }}</p>
              <div v-if="node.metrics?.length" class="timeline-metrics-row">
                <span
                  v-for="m in node.metrics"
                  :key="`cmp-${node.id}-${m.label}`"
                  class="timeline-metric-pill"
                >
                  <span class="timeline-metric-label">{{ m.label }}</span>
                  <strong class="timeline-metric-val">{{ m.value }}</strong>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- 底部选中里程碑详情巡览台 + 自动巡览 -->
    <div v-if="activeMilestone" class="timeline-detail glass-chip">
      <div class="timeline-detail-head">
        <div class="timeline-detail-title-row">
          <span
            class="skill-cat-dot"
            :style="{ background: timelineCategoryColors[activeMilestone.category] }"
            aria-hidden="true"
          ></span>
          <h3 class="timeline-detail-title">{{ activeMilestone.title }}</h3>
          <span v-if="activeMilestone.version" class="timeline-version-badge">
            {{ activeMilestone.version }}
          </span>
          <span class="timeline-badge">{{ activeMilestone.category }}</span>
        </div>
        <div class="timeline-nav-group">
          <span class="timeline-date">{{ activeMilestone.date }}</span>
          <button
            v-if="filteredMilestones.length > 1"
            type="button"
            class="timeline-action-btn glass-chip"
            :class="{ 'is-active': autoTourActive }"
            :aria-pressed="autoTourActive"
            @click="toggleAutoTour"
          >
            {{ autoTourActive ? '暂停巡览' : '自动巡览' }}
          </button>
          <div class="timeline-nav-controls" role="group" aria-label="里程碑前后导航">
            <button
              type="button"
              class="timeline-nav-btn glass-chip"
              :disabled="!prevMilestoneId"
              aria-label="上一项里程碑"
              @click="stepMilestone('prev')"
            >
              ←
            </button>
            <span class="timeline-nav-pos">
              {{ activeMilestoneIndex + 1 }} / {{ filteredMilestones.length }}
            </span>
            <button
              type="button"
              class="timeline-nav-btn glass-chip"
              :disabled="!nextMilestoneId"
              aria-label="下一项里程碑"
              @click="stepMilestone('next')"
            >
              →
            </button>
          </div>
        </div>
      </div>

      <p class="timeline-detail-desc">{{ activeMilestone.summary }}</p>

      <div v-if="activeMilestone.metrics?.length" class="timeline-metrics-row">
        <span
          v-for="m in activeMilestone.metrics"
          :key="`detail-${activeMilestone.id}-${m.label}`"
          class="timeline-metric-pill"
        >
          <span class="timeline-metric-label">{{ m.label }}</span>
          <strong class="timeline-metric-val">{{ m.value }}</strong>
        </span>
      </div>

      <div class="timeline-detail-foot">
        <div class="timeline-highlights">
          <span v-for="tag in activeMilestone.highlights" :key="tag" class="skill-mini-chip">
            {{ tag }}
          </span>
        </div>

        <div class="timeline-detail-links">
          <button
            v-for="rel in activeRelatedMilestones"
            :key="`rel-${rel.id}`"
            type="button"
            class="timeline-rel-btn glass-chip"
            @click="jumpToRelatedMilestone(rel.id)"
          >
            关联：{{ rel.title }}
          </button>
          <RouterLink
            v-if="activeMilestone.route"
            :to="activeMilestone.route"
            class="timeline-route-link glass-chip"
          >
            访问 {{ activeMilestone.routeLabel || activeMilestone.title }} →
          </RouterLink>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.card { padding: 24px 28px; display: grid; gap: 14px; }
.card-title { font-size: 14px; font-weight: 600; color: rgba(255, 255, 255, 0.72); letter-spacing: 0.08em; }
.timeline-head, .timeline-title-wrap, .timeline-view-switch, .timeline-filters, .timeline-toolbar-row, .timeline-periods, .timeline-search-group, .timeline-tag-bar, .timeline-summary-bar, .timeline-stat-group, .timeline-action-group, .timeline-detail-head, .timeline-detail-title-row, .timeline-nav-group, .timeline-nav-controls, .timeline-inline-foot, .timeline-detail-foot, .timeline-detail-links { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.timeline-head, .timeline-toolbar-row, .timeline-summary-bar, .timeline-detail-head, .timeline-inline-foot, .timeline-detail-foot { justify-content: space-between; }
.timeline-filters, .timeline-view-switch, .timeline-periods, .timeline-stat-group, .timeline-action-group, .timeline-nav-controls { gap: 6px; }
.skill-filter-chip, .timeline-tag-chip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px; border-radius: 999px; font-size: 12px; color: rgba(255, 255, 255, 0.72); cursor: pointer; }
.timeline-tag-chip { padding: 3px 9px; font-size: 11.5px; }
.skill-filter-chip:hover, .skill-filter-chip:focus-visible, .skill-filter-chip.is-active, .timeline-tag-chip:hover, .timeline-tag-chip:focus-visible, .timeline-tag-chip.is-active, .timeline-action-btn.is-active { color: var(--text-strong); border-color: rgba(165, 180, 252, 0.52); }
.skill-cat-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.timeline-controls { display: grid; gap: 10px; }
.timeline-search-input { min-width: 170px; padding: 5px 12px; border-radius: 999px; font-size: 12px; color: var(--text-strong); outline: none; }
.timeline-search-input::placeholder { color: rgba(255, 255, 255, 0.45); }
.timeline-search-input:focus-visible { border-color: rgba(165, 180, 252, 0.55); }
.timeline-tag-label { font-size: 11.5px; color: rgba(255, 255, 255, 0.56); }
.timeline-stat-pill, .timeline-score-pill { font-size: 11.5px; color: rgba(255, 255, 255, 0.68); padding: 3px 9px; border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.03); font-variant-numeric: tabular-nums; }
.timeline-action-btn, .timeline-nav-btn, .timeline-rel-btn, .timeline-route-link { padding: 4px 10px; border-radius: 999px; font-size: 11.5px; color: var(--text-normal); cursor: pointer; text-decoration: none; transition: border-color 0.2s, color 0.2s; }
.timeline-route-link { color: var(--accent-soft); }
.timeline-action-btn:hover, .timeline-action-btn:focus-visible, .timeline-nav-btn:hover:not(:disabled), .timeline-nav-btn:focus-visible:not(:disabled), .timeline-rel-btn:hover, .timeline-rel-btn:focus-visible, .timeline-route-link:hover, .timeline-route-link:focus-visible { border-color: rgba(165, 180, 252, 0.5); color: var(--text-strong); outline: none; }
.timeline-nav-btn:disabled { opacity: 0.35; cursor: not-allowed; }
.timeline-nav-pos { font-size: 11.5px; color: rgba(255, 255, 255, 0.68); font-variant-numeric: tabular-nums; min-width: 34px; text-align: center; }
.timeline-list { position: relative; list-style: none; margin: 0; padding: 0 0 0 18px; display: grid; gap: 10px; }
.timeline-list::before { content: ""; position: absolute; left: 5px; top: 12px; bottom: 12px; width: 1px; background: linear-gradient(to bottom, rgba(165, 180, 252, 0.45), rgba(244, 114, 182, 0.35), rgba(255, 255, 255, 0.08)); }
.timeline-item { position: relative; }
.timeline-card, .phase-group, .compare-panel, .timeline-detail { border-radius: 14px; padding: 12px 14px; display: grid; gap: 8px; }
.timeline-card, .phase-card { transition: border-color 0.2s, box-shadow 0.2s; }
.timeline-card.is-active, .phase-card.is-active { border-color: rgba(165, 180, 252, 0.52); box-shadow: 0 0 16px rgba(99, 102, 241, 0.2); }
.timeline-card-row, .phase-group-head, .phase-card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.timeline-btn { flex: 1; min-width: 0; background: none; border: none; padding: 0; text-align: left; display: grid; gap: 4px; cursor: pointer; color: var(--text-normal); }
.timeline-btn:hover, .timeline-btn:focus-visible { color: var(--text-strong); outline: none; }
.timeline-title, .timeline-detail-title, .phase-group-title { font-size: 14px; font-weight: 600; color: var(--text-strong); margin: 0; }
.timeline-detail-title { font-size: 15px; }
.timeline-expand-btn { flex-shrink: 0; width: 28px; height: 28px; display: grid; place-items: center; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.04); color: rgba(255, 255, 255, 0.72); cursor: pointer; }
.timeline-chevron { transition: transform 0.25s var(--ease-spring); }
.timeline-chevron.is-open { transform: rotate(180deg); }
.timeline-inline-body { display: grid; gap: 8px; padding-top: 6px; border-top: 1px solid rgba(255, 255, 255, 0.08); }
.timeline-inline-desc, .timeline-detail-desc, .compare-summary { font-size: 12.5px; line-height: 1.6; color: rgba(255, 255, 255, 0.8); margin: 0; }
.timeline-metrics-row, .timeline-highlights, .phase-group-title-row, .phase-group-cats { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.timeline-metric-pill { display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 8px; background: rgba(255, 255, 255, 0.035); border: 1px solid rgba(255, 255, 255, 0.09); font-size: 11.5px; }
.timeline-metric-label { color: rgba(255, 255, 255, 0.58); }
.timeline-metric-val { color: var(--text-strong); font-variant-numeric: tabular-nums; }
.timeline-node { position: absolute; left: -17px; top: 18px; width: 9px; height: 9px; border-radius: 50%; box-shadow: 0 0 0 3px rgba(15, 23, 42, 0.65); }
.timeline-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
.timeline-date { font-size: 12px; color: rgba(255, 255, 255, 0.62); font-variant-numeric: tabular-nums; }
.timeline-badge, .timeline-version-badge, .skill-mini-chip { border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(255, 255, 255, 0.05); font-size: 11px; color: var(--text-normal); padding: 2px 8px; }
.timeline-version-badge { border-color: rgba(165, 180, 252, 0.38); color: var(--accent-soft); font-variant-numeric: tabular-nums; }
.skill-mini-chip { font-size: 12px; padding: 3px 9px; }
.timeline-empty { border-radius: 14px; padding: 16px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
.phase-matrix, .compare-body { display: grid; gap: 10px; }
.phase-grid, .compare-cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.phase-card, .compare-card { border-radius: 12px; padding: 12px; display: grid; gap: 7px; align-content: start; cursor: pointer; }
.compare-card { cursor: default; }
.compare-selectors { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.compare-field { flex: 1; min-width: 180px; display: grid; gap: 4px; }
.compare-label { font-size: 11.5px; color: rgba(255, 255, 255, 0.6); }
.compare-select { width: 100%; padding: 6px 10px; border-radius: 10px; font-size: 12px; color: var(--text-strong); background: rgba(15, 23, 42, 0.55); }
.compare-vs { font-size: 12px; font-weight: 700; color: var(--accent-soft); padding-top: 16px; }
@media (max-width: 560px) {
  .card { padding: 20px 18px; }
  .phase-grid, .compare-cards { grid-template-columns: 1fr; }
  .timeline-search-input { width: 100%; }
}
</style>
