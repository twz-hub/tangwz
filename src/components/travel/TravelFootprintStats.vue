<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import TravelMonthlyLedger from './TravelMonthlyLedger.vue'
import type { PlaceSummary, Trip } from '@/lib/couple-travel'
import {
  buildTravelFootprintStats,
  buildTravelFootprintV5Insights,
  buildTravelFootprintV6Insights,
  buildTravelFootprintV7Insights,
  formatFootprintReportText,
  formatFootprintV5Summary,
  formatFootprintV6Digest,
  formatFootprintV7Digest,
  type FootprintAuthorFilter,
} from '@/lib/travel-footprint-stats'

const props = withDefaults(
  defineProps<{
    trips: Trip[]
    places: PlaceSummary[]
    activeCity?: string
    authorName?: (author: string) => string
  }>(),
  {
    activeCity: 'all',
  },
)

const emit = defineEmits<{
  'filter-city': [city: string]
  'filter-year': [year: string]
}>()

type ViewMode = 'overview' | 'timeline' | 'cities' | 'milestones'

const selectedYear = ref<string>('all')
const selectedAuthor = ref<FootprintAuthorFilter>('all')
const activeView = ref<ViewMode>('overview')
const copied = ref<boolean>(false)
let copyTimer: ReturnType<typeof setTimeout> | null = null

const resolveAuthorName = (who: string): string => {
  if (props.authorName) return props.authorName(who)
  return who === 'lixq' ? 'Lixq' : 'Tangwz'
}

const coupleNames = computed<[string, string]>(() => [
  resolveAuthorName('tangwz'),
  resolveAuthorName('lixq'),
])

const stats = computed(() =>
  buildTravelFootprintStats(props.trips, props.places, {
    year: selectedYear.value,
    author: selectedAuthor.value,
  }),
)

const hasAnyData = computed(
  () => props.trips.length > 0 || props.places.length > 0,
)

const hasFilteredData = computed(
  () => stats.value.totalTrips > 0 || stats.value.totalPlaces > 0,
)

const completionRate = computed(() => {
  if (stats.value.totalTrips === 0) return 0
  return Math.round((stats.value.completedTrips / stats.value.totalTrips) * 100)
})

const placesPerTrip = computed(() => {
  if (stats.value.totalTrips === 0) return 0
  return Math.round((stats.value.totalPlaces / stats.value.totalTrips) * 10) / 10
})

const maxYearlyTotal = computed(() => {
  let max = 1
  for (const item of stats.value.yearlyTrend) {
    const sum = item.tripCount + item.placeCount
    if (sum > max) max = sum
  }
  return max
})

const maxCityCount = computed(() => {
  const first = stats.value.topCities[0]
  return first && first.count > 0 ? first.count : 1
})

const authorCompare = computed(() => {
  const t = stats.value.authorBreakdown.tangwz
  const l = stats.value.authorBreakdown.lixq
  const tScore = t.trips + t.places
  const lScore = l.trips + l.places
  const total = tScore + lScore
  const tPct = total > 0 ? Math.round((tScore / total) * 100) : 50
  const lPct = total > 0 ? 100 - tPct : 50
  return {
    tangwz: { ...t, score: tScore, pct: tPct },
    lixq: { ...l, score: lScore, pct: lPct },
    total,
  }
})

const viewTabs: { key: ViewMode; label: string }[] = [
  { key: 'overview', label: '概览看板' },
  { key: 'timeline', label: '年度与四季' },
  { key: 'cities', label: '城市排行' },
  { key: 'milestones', label: '里程碑' },
]

function selectYear(year: string): void {
  selectedYear.value = year
  emit('filter-year', year)
}

function selectAuthor(author: FootprintAuthorFilter): void {
  selectedAuthor.value = author
}

function handleCityClick(city: string): void {
  const next = props.activeCity === city ? 'all' : city
  emit('filter-city', next)
}

const hasActiveFilter = computed(
  () => selectedYear.value !== 'all' || selectedAuthor.value !== 'all' || props.activeCity !== 'all',
)

function resetAllFilters(): void {
  if (selectedYear.value !== 'all') {
    selectYear('all')
  }
  selectedAuthor.value = 'all'
  if (props.activeCity !== 'all') {
    emit('filter-city', 'all')
  }
}

const rhythmSummary = computed(() => {
  const totalTrips = stats.value.totalTrips
  const completed = stats.value.completedTrips
  const planned = Math.max(0, totalTrips - completed)
  const citiesCount = stats.value.topCities.length
  const tTrips = stats.value.authorBreakdown.tangwz.trips
  const lTrips = stats.value.authorBreakdown.lixq.trips
  const balancedRatio =
    totalTrips > 0 ? Math.round((Math.min(tTrips, lTrips) / Math.max(1, totalTrips)) * 200) : 0
  return {
    planned,
    citiesCount,
    completionRate: completionRate.value,
    balancedRatio: Math.min(100, balancedRatio),
  }
})

function resetFilters(): void {
  selectedYear.value = 'all'
  selectedAuthor.value = 'all'
  emit('filter-year', 'all')
  if (props.activeCity && props.activeCity !== 'all') {
    emit('filter-city', 'all')
  }
}

const v5Insights = computed(() =>
  buildTravelFootprintV5Insights(props.trips, props.places, stats.value),
)

const v6Insights = computed(() =>
  buildTravelFootprintV6Insights(props.trips, props.places, stats.value),
)

const v7Insights = computed(() =>
  buildTravelFootprintV7Insights(props.trips, props.places, stats.value),
)

async function copyReport(): Promise<void> {
  const baseText = formatFootprintReportText(stats.value, coupleNames.value)
  const v5Text = formatFootprintV5Summary(v5Insights.value)
  const v6Text = formatFootprintV6Digest(v6Insights.value)
  const v7Text = formatFootprintV7Digest(v7Insights.value)
  const text = `${baseText}\n✨ ${v5Text}\n🏅 ${v6Text}\n🗺️ ${v7Text}`
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
    }
    copied.value = true
    if (copyTimer) clearTimeout(copyTimer)
    copyTimer = setTimeout(() => {
      copied.value = false
    }, 2200)
  } catch {
    copied.value = false
  }
}

onBeforeUnmount(() => {
  if (copyTimer) clearTimeout(copyTimer)
})
</script>

<template>
  <section
    class="tfs-panel glass"
    role="region"
    aria-label="旅行足迹统计二期"
  >
    <header class="tfs-header">
      <div class="tfs-title-wrap">
        <span class="eyebrow">FOOTPRINT ANALYTICS V2</span>
        <div class="tfs-title-row">
          <h3 class="tfs-title">旅行足迹统计</h3>
          <span v-if="hasFilteredData" class="tfs-filter-badge" title="已完成行程占比">
            完成率 {{ completionRate }}%
          </span>
          <span v-if="hasFilteredData" class="tfs-filter-badge" title="当前筛选统计">
            {{ stats.totalTrips }} 次行程 · {{ stats.totalPlaces }} 个足迹
          </span>
          <span
            v-if="selectedYear === 'all' && selectedAuthor === 'all'"
            class="tfs-filter-badge"
            title="当前统计范围"
          >
            全部年份与作者
          </span>
          <span v-if="selectedYear !== 'all'" class="tfs-filter-badge">{{ selectedYear }} 年</span>
          <span v-if="activeCity !== 'all'" class="tfs-filter-badge" title="当前城市筛选">城市：{{ activeCity }}</span>
          <span v-if="selectedAuthor !== 'all'" class="tfs-filter-badge">
            {{ resolveAuthorName(selectedAuthor) }}
          </span>
          <button
            v-if="activeCity && activeCity !== 'all'"
            type="button"
            class="tfs-filter-badge tfs-filter-badge-btn"
            :title="`清除城市筛选：${activeCity}`"
            @click="emit('filter-city', 'all')"
          >
            {{ activeCity }} ×
          </button>
        </div>
        <p class="tfs-subtitle">
          聚合行程天数、四季节律、城市频次与双人足迹里程碑<template v-if="hasFilteredData"> · 完成率 {{ completionRate }}%</template>
        </p>
      </div>

      <div class="tfs-controls">
        <!-- 年份筛选器 -->
        <div class="tfs-select-group" role="group" aria-label="年份筛选">
          <label class="tfs-sr-only" for="tfs-year-select">按年份筛选</label>
          <select
            id="tfs-year-select"
            class="tfs-select glass-chip"
            :value="selectedYear"
            aria-label="选择统计年份"
            @change="selectYear(($event.target as HTMLSelectElement).value)"
          >
            <option value="all">全部年份</option>
            <option v-for="yr in stats.availableYears" :key="yr" :value="yr">
              {{ yr }} 年
            </option>
          </select>
        </div>

        <!-- 作者筛选胶囊 -->
        <div class="tfs-author-pills" role="group" aria-label="作者筛选">
          <button
            type="button"
            class="tfs-pill"
            :class="{ 'is-active': selectedAuthor === 'all' }"
            :aria-pressed="selectedAuthor === 'all'"
            @click="selectAuthor('all')"
          >
            全部
          </button>
          <button
            type="button"
            class="tfs-pill"
            :class="{ 'is-active': selectedAuthor === 'tangwz' }"
            :aria-pressed="selectedAuthor === 'tangwz'"
            @click="selectAuthor('tangwz')"
          >
            {{ resolveAuthorName('tangwz') }}
          </button>
          <button
            type="button"
            class="tfs-pill"
            :class="{ 'is-active': selectedAuthor === 'lixq' }"
            :aria-pressed="selectedAuthor === 'lixq'"
            @click="selectAuthor('lixq')"
          >
            {{ resolveAuthorName('lixq') }}
          </button>
        </div>

        <!-- 重置筛选按钮 -->
        <button
          v-if="hasActiveFilter"
          type="button"
          class="tfs-copy-btn glass-chip"
          title="重置年份、作者与城市筛选"
          @click="resetAllFilters"
        >
          重置筛选
        </button>

        <!-- 足迹完成率徽章 -->
        <span
          v-if="hasFilteredData"
          class="tfs-pill"
          aria-label="筛选行程完成率"
        >
          已完成 {{ stats.completedTrips }}/{{ stats.totalTrips }} · {{ completionRate }}%
        </span>
        <span
          v-if="hasFilteredData && stats.totalTrips > 0"
          class="tfs-pill"
          aria-label="平均每程打卡地点与双人足迹占比"
        >
          均 {{ placesPerTrip }} 地点/程 · {{ coupleNames[0] }} {{ authorCompare.tangwz.pct }}% / {{ coupleNames[1] }} {{ authorCompare.lixq.pct }}%
        </span>

        <!-- 复制报告按钮 -->
        <button
          type="button"
          class="tfs-copy-btn glass-chip"
          :class="{ 'is-copied': copied }"
          :disabled="!hasFilteredData"
          aria-label="复制足迹报告"
          @click="copyReport"
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path v-if="copied" d="m5 12 4 4L19 6" />
            <path v-else d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2M16 4h2a2 2 0 0 1 2 2v4M8 4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v0a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2Z" />
          </svg>
          <span>{{ copied ? '已复制报告' : '复制足迹报告' }}</span>
        </button>
      </div>
    </header>

    <!-- 视图切换栏 -->
    <nav class="tfs-tabs" role="tablist" aria-label="足迹统计视图切换">
      <button
        v-for="tabItem in viewTabs"
        :key="tabItem.key"
        type="button"
        role="tab"
        class="tfs-tab"
        :class="{ 'is-active': activeView === tabItem.key }"
        :aria-selected="activeView === tabItem.key"
        @click="activeView = tabItem.key"
      >
        {{ tabItem.label }}
      </button>
      <button
        v-if="selectedYear !== 'all' || selectedAuthor !== 'all' || (activeCity && activeCity !== 'all')"
        type="button"
        class="tfs-reset-btn"
        @click="resetFilters"
      >
        重置筛选
      </button>
    </nav>

    <!-- 空状态 -->
    <div v-if="!hasAnyData" class="tfs-empty" role="status">
      <p class="tfs-empty-title">暂无旅行与足迹记录</p>
      <p class="tfs-empty-desc">添加第一段行程或打卡城市足迹后，这里将生成专属的多维旅行统计报表。</p>
    </div>

    <div v-else-if="!hasFilteredData" class="tfs-empty" role="status">
      <p class="tfs-empty-title">当前筛选条件下暂无足迹数据</p>
      <p class="tfs-empty-desc">试试切换全部年份或全部作者查看完整足迹统计。</p>
      <button type="button" class="tfs-pill is-active" @click="resetFilters">恢复全部数据</button>
    </div>

    <template v-else>
      <!-- 核心指标行 -->
      <div class="tfs-kpi-grid" role="group" aria-label="核心足迹指标">
        <article class="tfs-kpi-card glass-chip">
          <span class="tfs-kpi-label">总行程 / 完成率</span>
          <div class="tfs-kpi-main">
            <strong class="tfs-kpi-value">{{ stats.totalTrips }}</strong>
            <span class="tfs-kpi-unit">次行程</span>
          </div>
          <p class="tfs-kpi-meta">
            已完成 {{ stats.completedTrips }} · 规划中 {{ stats.planningTrips }}（{{ completionRate }}%）
          </p>
          <div class="tfs-kpi-progress" aria-hidden="true">
            <div class="tfs-kpi-progress-fill" :style="{ width: `${completionRate}%` }" />
          </div>
        </article>

        <article class="tfs-kpi-card glass-chip">
          <span class="tfs-kpi-label">累计旅行天数</span>
          <div class="tfs-kpi-main">
            <strong class="tfs-kpi-value">{{ stats.totalTripDays }}</strong>
            <span class="tfs-kpi-unit">天在路上</span>
          </div>
          <p class="tfs-kpi-meta">
            平均每次 {{ stats.totalTrips > 0 ? (stats.totalTripDays / stats.totalTrips).toFixed(1) : '0.0' }} 天
          </p>
        </article>

        <article class="tfs-kpi-card glass-chip">
          <span class="tfs-kpi-label">点亮城市与区域</span>
          <div class="tfs-kpi-main">
            <strong class="tfs-kpi-value">{{ stats.totalCities }}</strong>
            <span class="tfs-kpi-unit">座城市</span>
          </div>
          <p class="tfs-kpi-meta">
            跨越 {{ stats.totalRegions }} 个地理区域
          </p>
        </article>

        <article class="tfs-kpi-card glass-chip">
          <span class="tfs-kpi-label">足迹站点与照片</span>
          <div class="tfs-kpi-main">
            <strong class="tfs-kpi-value">{{ stats.totalPlaces }}</strong>
            <span class="tfs-kpi-unit">处站点</span>
          </div>
          <p class="tfs-kpi-meta">
            珍藏 {{ stats.totalPhotos }} 张足迹照片
          </p>
        </article>
      </div>

      <!-- 年度趋势与四季分布 (在 overview 或 timeline 视图展示) -->
      <div
        v-if="activeView === 'overview' || activeView === 'timeline'"
        class="tfs-section-grid"
      >
        <!-- 年度趋势 -->
        <section class="tfs-subcard glass-chip" aria-label="年度旅行趋势">
          <div class="tfs-subhead">
            <h4>年度旅行趋势</h4>
            <div class="tfs-legend" aria-hidden="true">
              <span class="tfs-legend-item"><i class="tfs-legend-dot is-trip" />行程</span>
              <span class="tfs-legend-item"><i class="tfs-legend-dot is-place" />足迹</span>
            </div>
            <span class="tfs-submeta">点击年份可快速筛选</span>
          </div>
          <div v-if="stats.yearlyTrend.length === 0" class="tfs-mini-empty">
            暂无年度趋势数据
          </div>
          <ul v-else class="tfs-year-list">
            <li
              v-for="item in stats.yearlyTrend"
              :key="item.year"
              class="tfs-year-row"
              :class="{ 'is-selected': selectedYear === item.year }"
            >
              <button
                type="button"
                class="tfs-year-btn"
                :aria-label="`${item.year}年：${item.tripCount}次行程，${item.placeCount}处足迹，${item.totalDays}天`"
                @click="selectYear(selectedYear === item.year ? 'all' : item.year)"
              >
                <div class="tfs-year-top">
                  <strong class="tfs-year-name">{{ item.year }} 年</strong>
                  <span class="tfs-year-numbers">
                    {{ item.tripCount }} 行程 · {{ item.placeCount }} 足迹 · {{ item.cityCount }} 城 · {{ item.totalDays }} 天
                  </span>
                </div>
                <div class="tfs-bar-track" aria-hidden="true">
                  <div
                    class="tfs-bar-fill is-trip"
                    :style="{ width: `${Math.round((item.tripCount / maxYearlyTotal) * 100)}%` }"
                  />
                  <div
                    class="tfs-bar-fill is-place"
                    :style="{ width: `${Math.round((item.placeCount / maxYearlyTotal) * 100)}%` }"
                  />
                </div>
              </button>
            </li>
          </ul>
        </section>

        <!-- 四季分布 -->
        <section class="tfs-subcard glass-chip" aria-label="四季出行分布">
          <div class="tfs-subhead">
            <h4>四季出行节律</h4>
            <span class="tfs-submeta">按出发与到访月份统计</span>
          </div>
          <ul class="tfs-season-list">
            <li
              v-for="s in stats.seasonalBreakdown"
              :key="s.season"
              class="tfs-season-row"
            >
              <div class="tfs-season-top">
                <span class="tfs-season-label" :data-season="s.season">{{ s.label }}</span>
                <span class="tfs-season-detail">
                  {{ s.total }} 次（{{ s.tripCount }} 行程 / {{ s.placeCount }} 足迹）· {{ s.percentage }}%
                </span>
              </div>
              <div class="tfs-bar-track" aria-hidden="true">
                <div
                  class="tfs-bar-fill"
                  :class="`season-${s.season}`"
                  :style="{ width: `${s.percentage}%` }"
                />
              </div>
            </li>
          </ul>
        </section>
      </div>

      <!-- Top 城市排行榜与里程碑/双人贡献 -->
      <div
        v-if="activeView === 'overview' || activeView === 'cities' || activeView === 'milestones'"
        class="tfs-section-grid"
      >
        <!-- Top 城市排行榜 -->
        <section
          v-if="activeView === 'overview' || activeView === 'cities'"
          class="tfs-subcard glass-chip"
          aria-label="热门到访城市排行榜"
        >
          <div class="tfs-subhead">
            <h4>Top 到访城市榜</h4>
            <button
              v-if="activeCity && activeCity !== 'all'"
              type="button"
              class="tfs-clear-city"
              @click="emit('filter-city', 'all')"
            >
              清除「{{ activeCity }}」筛选
            </button>
            <span v-else class="tfs-submeta">点击城市联动筛选足迹</span>
          </div>

          <div v-if="stats.topCities.length === 0" class="tfs-mini-empty">
            暂无城市记录
          </div>
          <ol v-else class="tfs-city-list">
            <li
              v-for="(cityItem, idx) in stats.topCities.slice(0, activeView === 'cities' ? 12 : 6)"
              :key="cityItem.city"
              class="tfs-city-item"
            >
              <button
                type="button"
                class="tfs-city-btn"
                :class="{ 'is-active': activeCity === cityItem.city }"
                :aria-pressed="activeCity === cityItem.city"
                @click="handleCityClick(cityItem.city)"
              >
                <div class="tfs-city-line">
                  <span class="tfs-rank-badge" :class="{ 'is-top3': idx < 3 }">#{{ idx + 1 }}</span>
                  <strong class="tfs-city-name">{{ cityItem.city }}</strong>
                  <span class="tfs-city-region">{{ cityItem.region }}</span>
                  <span class="tfs-city-count">{{ cityItem.count }} 次</span>
                </div>
                <div class="tfs-bar-track tfs-city-bar" aria-hidden="true">
                  <div
                    class="tfs-bar-fill is-city"
                    :style="{ width: `${Math.round((cityItem.count / maxCityCount) * 100)}%` }"
                  />
                </div>
                <div class="tfs-city-sub">
                  <span>{{ cityItem.tripCount }} 行程 · {{ cityItem.placeCount }} 足迹 · {{ cityItem.photoCount }} 图</span>
                  <span v-if="cityItem.latestDate">最近：{{ cityItem.latestDate }}</span>
                </div>
              </button>
            </li>
          </ol>
        </section>

        <!-- 旅行里程碑与双人贡献 -->
        <section
          v-if="activeView === 'overview' || activeView === 'milestones'"
          class="tfs-subcard glass-chip"
          aria-label="旅行里程碑与双人贡献"
        >
          <div class="tfs-subhead">
            <h4>旅行里程碑 & 双人贡献</h4>
            <span class="tfs-submeta">共同留下的高光时刻</span>
          </div>

          <div class="tfs-milestone-grid">
            <div class="tfs-milestone-item">
              <span class="tfs-ms-tag">最早足迹</span>
              <template v-if="stats.milestones.firstFootprint">
                <strong class="tfs-ms-title">{{ stats.milestones.firstFootprint.title }}</strong>
                <span class="tfs-ms-meta">
                  {{ stats.milestones.firstFootprint.city }} · {{ stats.milestones.firstFootprint.date }}
                </span>
              </template>
              <span v-else class="tfs-ms-empty">待解锁</span>
            </div>

            <div class="tfs-milestone-item">
              <span class="tfs-ms-tag">最近出发</span>
              <template v-if="stats.milestones.latestFootprint">
                <strong class="tfs-ms-title">{{ stats.milestones.latestFootprint.title }}</strong>
                <span class="tfs-ms-meta">
                  {{ stats.milestones.latestFootprint.city }} · {{ stats.milestones.latestFootprint.date }}
                </span>
              </template>
              <span v-else class="tfs-ms-empty">待解锁</span>
            </div>

            <div class="tfs-milestone-item">
              <span class="tfs-ms-tag">最长旅程</span>
              <template v-if="stats.milestones.longestTrip">
                <strong class="tfs-ms-title">
                  {{ stats.milestones.longestTrip.title }}（{{ stats.milestones.longestTrip.days }} 天）
                </strong>
                <span class="tfs-ms-meta">
                  {{ stats.milestones.longestTrip.destination }} · {{ stats.milestones.longestTrip.startDate }}
                </span>
              </template>
              <span v-else class="tfs-ms-empty">待解锁</span>
            </div>

            <div class="tfs-milestone-item">
              <span class="tfs-ms-tag">最常去城市</span>
              <template v-if="stats.milestones.mostVisitedCity">
                <strong class="tfs-ms-title">{{ stats.milestones.mostVisitedCity.city }}</strong>
                <span class="tfs-ms-meta">累计到访 {{ stats.milestones.mostVisitedCity.count }} 次</span>
              </template>
              <span v-else class="tfs-ms-empty">待解锁</span>
            </div>
          </div>

          <!-- 双人贡献对比条 -->
          <div class="tfs-author-compare" role="group" aria-label="双人记录贡献对比">
            <div class="tfs-author-head">
              <span class="tfs-author-stat">
                <strong>{{ coupleNames[0] }}</strong>
                {{ authorCompare.tangwz.trips }} 行程 · {{ authorCompare.tangwz.places }} 足迹 · {{ authorCompare.tangwz.photos }} 图
              </span>
              <span class="tfs-author-stat is-right">
                <strong>{{ coupleNames[1] }}</strong>
                {{ authorCompare.lixq.trips }} 行程 · {{ authorCompare.lixq.places }} 足迹 · {{ authorCompare.lixq.photos }} 图
              </span>
            </div>
            <div class="tfs-dual-bar" aria-hidden="true">
              <div class="tfs-dual-left" :style="{ width: `${authorCompare.tangwz.pct}%` }" />
              <div class="tfs-dual-right" :style="{ width: `${authorCompare.lixq.pct}%` }" />
            </div>
          </div>
        </section>

        <section class="tfs-panel tfs-v5-panel" aria-label="旅行节奏与记忆密度">
          <div class="tfs-panel-head">
            <h4 class="tfs-panel-title">旅行节奏与记忆密度</h4>
            <span class="tfs-panel-hint">{{ v5Insights.explorationTier }} · 共 {{ trips.length }} 次行程</span>
          </div>
          <div class="tfs-v5-grid">
            <div class="tfs-v5-item">
              <span class="tfs-v5-label">平均行程</span>
              <strong class="tfs-v5-val">{{ v5Insights.pace.avgTripDays }} 天</strong>
            </div>
            <div class="tfs-v5-item">
              <span class="tfs-v5-label">平均间隔</span>
              <strong class="tfs-v5-val">{{ v5Insights.pace.avgGapDays !== null ? `${v5Insights.pace.avgGapDays} 天` : '—' }}</strong>
            </div>
            <div class="tfs-v5-item">
              <span class="tfs-v5-label">连续月数</span>
              <strong class="tfs-v5-val">{{ v5Insights.pace.longestMonthlyStreak }} 个月</strong>
            </div>
            <div class="tfs-v5-item">
              <span class="tfs-v5-label">图文丰富率</span>
              <strong class="tfs-v5-val">{{ v5Insights.memoryDensity.memoryRichnessRate }}%</strong>
            </div>
          </div>
        </section>

        <section class="tfs-panel tfs-v5-panel" aria-label="足迹徽章与双人共鸣">
          <div class="tfs-panel-head">
            <h4 class="tfs-panel-title">足迹徽章与双人共鸣</h4>
            <span class="tfs-panel-hint">已解锁 {{ v6Insights.unlockedBadgeCount }}/{{ v6Insights.badges.length }}</span>
          </div>
          <div class="tfs-v5-grid">
            <div class="tfs-v5-item">
              <span class="tfs-v5-label">偏爱季节</span>
              <strong class="tfs-v5-val">{{ v6Insights.cadence.favoriteSeason ? v6Insights.cadence.favoriteSeason.label : '—' }}</strong>
            </div>
            <div class="tfs-v5-item">
              <span class="tfs-v5-label">活跃月份</span>
              <strong class="tfs-v5-val">{{ v6Insights.cadence.activeMonthsCount }} 个月</strong>
            </div>
            <div class="tfs-v5-item">
              <span class="tfs-v5-label">共同城市</span>
              <strong class="tfs-v5-val">{{ v6Insights.synergy.sharedCitiesCount }} 座</strong>
            </div>
            <div class="tfs-v5-item">
              <span class="tfs-v5-label">双人共鸣度</span>
              <strong class="tfs-v5-val">{{ v6Insights.synergy.synergyRate }}%</strong>
            </div>
          </div>
        </section>

        <section class="tfs-panel tfs-v5-panel" aria-label="月度热力与重访密度">
          <div class="tfs-panel-head">
            <h4 class="tfs-panel-title">月度热力与重访密度</h4>
            <span class="tfs-panel-hint">
              {{ v7Insights.peakMonth ? `高频 ${v7Insights.peakMonth.label}` : '暂无峰值' }}
            </span>
          </div>
          <div class="tfs-v5-grid">
            <div class="tfs-v5-item">
              <span class="tfs-v5-label">重访城市</span>
              <strong class="tfs-v5-val">{{ v7Insights.revisitDensity.revisitedCitiesCount }} 座</strong>
            </div>
            <div class="tfs-v5-item">
              <span class="tfs-v5-label">城市重访率</span>
              <strong class="tfs-v5-val">{{ v7Insights.revisitDensity.revisitRate }}%</strong>
            </div>
            <div class="tfs-v5-item">
              <span class="tfs-v5-label">城均足迹</span>
              <strong class="tfs-v5-val">{{ v7Insights.revisitDensity.avgFootprintsPerCity }} 次</strong>
            </div>
            <div class="tfs-v5-item">
              <span class="tfs-v5-label">游记关联率</span>
              <strong class="tfs-v5-val">{{ v7Insights.execution.journalLinkedRate }}%</strong>
            </div>
          </div>
        </section>

        <section class="tfs-panel tfs-v5-panel" aria-label="出行节奏与同行分布">
          <div class="tfs-panel-head">
            <h4 class="tfs-panel-title">出行节奏与同行分布</h4>
            <span class="tfs-panel-hint">
              {{ rhythmSummary.citiesCount > 0 ? `覆盖 ${rhythmSummary.citiesCount} 座热门城市` : '暂无城市分布' }}
            </span>
          </div>
          <div class="tfs-v5-grid">
            <div class="tfs-v5-item">
              <span class="tfs-v5-label">行程完成率</span>
              <strong class="tfs-v5-val">{{ rhythmSummary.completionRate }}%</strong>
            </div>
            <div class="tfs-v5-item">
              <span class="tfs-v5-label">待出发计划</span>
              <strong class="tfs-v5-val">{{ rhythmSummary.planned }} 次</strong>
            </div>
            <div class="tfs-v5-item">
              <span class="tfs-v5-label">双人均衡度</span>
              <strong class="tfs-v5-val">{{ rhythmSummary.balancedRatio }}%</strong>
            </div>
            <div class="tfs-v5-item">
              <span class="tfs-v5-label">活跃城市数</span>
              <strong class="tfs-v5-val">{{ rhythmSummary.citiesCount }} 座</strong>
            </div>
          </div>
        </section>
      </div>
    </template>
    <TravelMonthlyLedger
      v-if="hasAnyData"
      :trips="trips"
      :places="places"
      :year="selectedYear"
      :author="selectedAuthor"
      :city="activeCity"
      :author-name="resolveAuthorName"
    />
  </section>
</template>

<style scoped>
.tfs-panel {
  margin: 16px 0;
  padding: 20px;
  border-radius: 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.tfs-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  clip-path: inset(50%);
  overflow: hidden;
  white-space: nowrap;
}

.tfs-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 14px;
}

.tfs-title-wrap {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.tfs-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.tfs-title {
  margin: 0;
  font-size: 1.12rem;
  font-weight: 700;
  color: var(--text-strong);
}

.tfs-filter-badge {
  font-size: 0.72rem;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(129, 140, 248, 0.2);
  border: 1px solid rgba(129, 140, 248, 0.45);
  color: var(--accent-soft);
}

.tfs-filter-badge-btn {
  cursor: pointer;
  transition: background 0.18s ease, border-color 0.18s ease;
}

.tfs-filter-badge-btn:hover {
  background: rgba(244, 114, 182, 0.24);
  border-color: rgba(244, 114, 182, 0.55);
}

.tfs-kpi-progress {
  margin-top: 4px;
  height: 4px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  overflow: hidden;
}

.tfs-kpi-progress-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, rgba(129, 140, 248, 0.85), rgba(244, 114, 182, 0.85));
  transition: width 0.28s ease;
}

.tfs-legend {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 0.72rem;
  color: var(--text-dim);
}

.tfs-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.tfs-legend-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  display: inline-block;
}

.tfs-legend-dot.is-trip {
  background: rgba(129, 140, 248, 0.9);
}

.tfs-legend-dot.is-place {
  background: rgba(244, 114, 182, 0.9);
}

.tfs-subtitle {
  margin: 0;
  font-size: 0.82rem;
  color: var(--text-dim);
}

.tfs-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.tfs-select {
  padding: 6px 12px;
  font-size: 0.8rem;
  color: var(--text-strong);
  cursor: pointer;
  background: rgba(13, 18, 42, 0.45);
}

.tfs-select option {
  background: #0d122a;
  color: #fff;
}

.tfs-author-pills {
  display: inline-flex;
  padding: 3px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(2, 6, 23, 0.3);
  gap: 4px;
}

.tfs-pill {
  border: none;
  background: transparent;
  color: var(--text-dim);
  padding: 4px 11px;
  border-radius: 999px;
  font-size: 0.78rem;
  cursor: pointer;
  transition: color 0.2s, background 0.2s;
}

.tfs-pill.is-active {
  background: linear-gradient(135deg, rgba(129, 140, 248, 0.36), rgba(244, 114, 182, 0.32));
  color: var(--text-strong);
  font-weight: 600;
}

.tfs-copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  font-size: 0.78rem;
  color: var(--text-strong);
  cursor: pointer;
  transition: border-color 0.2s, transform 0.15s;
}

.tfs-copy-btn:hover:not(:disabled) {
  border-color: rgba(129, 140, 248, 0.5);
}

.tfs-copy-btn.is-copied {
  border-color: rgba(110, 231, 183, 0.6);
  color: var(--success);
}

.tfs-tabs {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  padding-bottom: 10px;
}

.tfs-tab {
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-dim);
  padding: 5px 12px;
  border-radius: 999px;
  font-size: 0.8rem;
  cursor: pointer;
  transition: all 0.2s;
}

.tfs-tab.is-active {
  border-color: rgba(244, 114, 182, 0.5);
  background: rgba(244, 114, 182, 0.14);
  color: var(--text-strong);
}

.tfs-reset-btn {
  margin-left: auto;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: transparent;
  color: var(--text-normal);
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 0.75rem;
  cursor: pointer;
}

.tfs-kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.tfs-kpi-card {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.tfs-kpi-label {
  font-size: 0.76rem;
  color: var(--text-dim);
}

.tfs-kpi-main {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.tfs-kpi-value {
  font-size: 1.5rem;
  font-weight: 800;
  color: var(--text-strong);
  line-height: 1.2;
}

.tfs-kpi-unit {
  font-size: 0.78rem;
  color: var(--accent-soft);
}

.tfs-kpi-meta {
  margin: 0;
  font-size: 0.75rem;
  color: var(--text-dim);
}

.tfs-section-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.tfs-subcard {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.tfs-subhead {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.tfs-subhead h4 {
  margin: 0;
  font-size: 0.92rem;
  color: var(--text-strong);
}

.tfs-submeta {
  font-size: 0.74rem;
  color: var(--text-dim);
}

.tfs-clear-city {
  border: 1px solid rgba(244, 114, 182, 0.5);
  background: rgba(244, 114, 182, 0.14);
  color: var(--text-strong);
  border-radius: 999px;
  padding: 2px 9px;
  font-size: 0.73rem;
  cursor: pointer;
}

.tfs-year-list,
.tfs-season-list,
.tfs-city-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tfs-year-btn,
.tfs-city-btn {
  width: 100%;
  text-align: left;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.02);
  border-radius: 12px;
  padding: 8px 10px;
  color: inherit;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 6px;
  transition: border-color 0.2s, background 0.2s;
}

.tfs-year-row.is-selected .tfs-year-btn,
.tfs-city-btn.is-active {
  border-color: rgba(244, 114, 182, 0.65);
  background: rgba(244, 114, 182, 0.12);
}

.tfs-year-top,
.tfs-season-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  font-size: 0.8rem;
}

.tfs-year-name {
  color: var(--text-strong);
}

.tfs-year-numbers,
.tfs-season-detail {
  font-size: 0.74rem;
  color: var(--text-dim);
}

.tfs-bar-track {
  width: 100%;
  height: 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.07);
  overflow: hidden;
  display: flex;
  gap: 2px;
}

.tfs-bar-fill {
  height: 100%;
  border-radius: 999px;
  transition: width 0.35s var(--ease-soft);
}

.tfs-bar-fill.is-trip {
  background: linear-gradient(90deg, #6366f1, #818cf8);
}

.tfs-bar-fill.is-place {
  background: linear-gradient(90deg, #ec4899, #f472b6);
}

.tfs-bar-fill.is-city {
  background: linear-gradient(90deg, #818cf8, #f472b6);
}

.tfs-bar-fill.season-spring {
  background: linear-gradient(90deg, #34d399, #6ee7b7);
}

.tfs-bar-fill.season-summer {
  background: linear-gradient(90deg, #f472b6, #fb7185);
}

.tfs-bar-fill.season-autumn {
  background: linear-gradient(90deg, #f59e0b, #fbbf24);
}

.tfs-bar-fill.season-winter {
  background: linear-gradient(90deg, #60a5fa, #818cf8);
}

.tfs-season-row {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 4px 0;
}

.tfs-season-label {
  font-weight: 600;
  color: var(--text-strong);
}

.tfs-city-line {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.84rem;
}

.tfs-rank-badge {
  font-size: 0.72rem;
  padding: 1px 6px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.08);
  color: var(--text-dim);
}

.tfs-rank-badge.is-top3 {
  background: rgba(244, 114, 182, 0.22);
  color: #f9a8d4;
  font-weight: 700;
}

.tfs-city-name {
  color: var(--text-strong);
}

.tfs-city-region {
  font-size: 0.72rem;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  color: var(--text-dim);
}

.tfs-city-count {
  margin-left: auto;
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--accent-soft);
}

.tfs-city-sub {
  display: flex;
  justify-content: space-between;
  font-size: 0.72rem;
  color: var(--text-dim);
}

.tfs-milestone-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.tfs-milestone-item {
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.025);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.tfs-ms-tag {
  font-size: 0.7rem;
  color: var(--accent-soft);
  letter-spacing: 0.04em;
}

.tfs-ms-title {
  font-size: 0.86rem;
  color: var(--text-strong);
  word-break: break-word;
}

.tfs-ms-meta,
.tfs-ms-empty {
  font-size: 0.73rem;
  color: var(--text-dim);
}

.tfs-author-compare {
  margin-top: 4px;
  padding-top: 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.tfs-author-head {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 0.75rem;
  color: var(--text-normal);
  flex-wrap: wrap;
}

.tfs-author-stat strong {
  color: var(--text-strong);
  margin-right: 4px;
}

.tfs-dual-bar {
  width: 100%;
  height: 8px;
  border-radius: 999px;
  overflow: hidden;
  display: flex;
  background: rgba(255, 255, 255, 0.08);
}

.tfs-dual-left {
  height: 100%;
  background: linear-gradient(90deg, #6366f1, #818cf8);
  transition: width 0.35s var(--ease-soft);
}

.tfs-dual-right {
  height: 100%;
  background: linear-gradient(90deg, #ec4899, #f472b6);
  transition: width 0.35s var(--ease-soft);
}

.tfs-empty,
.tfs-mini-empty {
  padding: 20px;
  text-align: center;
  color: var(--text-dim);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.tfs-empty-title {
  margin: 0;
  font-size: 0.92rem;
  font-weight: 600;
  color: var(--text-strong);
}

.tfs-empty-desc {
  margin: 0;
  font-size: 0.8rem;
}

@media (max-width: 900px) {
  .tfs-kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .tfs-section-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 560px) {
  .tfs-panel {
    padding: 14px;
  }
  .tfs-kpi-grid,
  .tfs-milestone-grid {
    grid-template-columns: 1fr;
  }
}
</style>
