<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import {
  aggregateTravelMap,
  buildTravelMapCorridors,
  buildTravelMapSummaryText,
  buildTravelTrajectory,
  computeAuthorComparison,
  computeClusterHeatTier,
  computeRegionalCoverage,
  computeSeasonBreakdown,
  computeTravelDensityInsights,
  exportTravelMapGeoJson,
  extractTravelMapYears,
  filterTravelMapAggregation,
  formatTravelMapJsonBundle,
  formatTravelMapMarkdownReport,
  inferRegion,
  inferTravelSeason,
  type DestinationCluster,
  type TravelMapSeason,
} from '@/lib/travel-map-aggregation'
import type { PlaceSummary, Trip } from '@/lib/couple-travel'

const props = defineProps<{
  trips: Trip[]
  places: PlaceSummary[]
  activeCity: string
}>()

const emit = defineEmits<{
  'filter-city': [city: string]
}>()

const selectedRegion = ref<string>('all')
const selectedYear = ref<string>('all')
const selectedSeason = ref<TravelMapSeason>('all')
const selectedAuthor = ref<'all' | 'tangwz' | 'lixq'>('all')
const recordKind = ref<'all' | 'trip' | 'place'>('all')
const searchQuery = ref<string>('')
const viewMode = ref<'clusters' | 'heatmap' | 'corridors' | 'trajectory' | 'coverage' | 'insights'>('clusters')
const activeStep = ref<number>(0)
const isPlaying = ref<boolean>(false)
const playSpeed = ref<1 | 2>(1)
let playTimer: ReturnType<typeof setInterval> | null = null
const copyStatus = ref<string>('')

const availableYears = computed(() => extractTravelMapYears(props.trips, props.places))

const totalAggregation = computed(() => aggregateTravelMap(props.trips, props.places))

const filteredRecords = computed(() => {
  const year = selectedYear.value.trim()
  const season = selectedSeason.value
  const author = selectedAuthor.value
  const kind = recordKind.value
  const query = searchQuery.value.trim().toLowerCase()
  const regionFilter = selectedRegion.value.trim()

  const trips =
    kind === 'place'
      ? []
      : props.trips.filter((t) => {
          const dest = t.destination.trim()
          if (!dest) return false
          const reg = inferRegion(dest)
          if (regionFilter !== 'all' && reg !== regionFilter) return false
          if (year !== 'all' && year !== '' && !t.start_date.startsWith(year)) return false
          if (season !== 'all' && inferTravelSeason(t.start_date) !== season) return false
          if (author !== 'all' && t.author !== author) return false
          if (query) {
            if (
              !dest.toLowerCase().includes(query) &&
              !t.title.toLowerCase().includes(query) &&
              !reg.toLowerCase().includes(query)
            ) {
              return false
            }
          }
          return true
        })

  const places =
    kind === 'trip'
      ? []
      : props.places.filter((p) => {
          const dest = p.city.trim()
          if (!dest) return false
          const reg = inferRegion(dest)
          if (regionFilter !== 'all' && reg !== regionFilter) return false
          if (year !== 'all' && year !== '' && !p.visited_on.startsWith(year)) return false
          if (season !== 'all' && inferTravelSeason(p.visited_on) !== season) return false
          if (author !== 'all' && p.author !== author) return false
          if (query) {
            if (
              !dest.toLowerCase().includes(query) &&
              !p.name.toLowerCase().includes(query) &&
              !reg.toLowerCase().includes(query)
            ) {
              return false
            }
          }
          return true
        })

  return { trips, places }
})

const filteredAggregation = computed(() =>
  filterTravelMapAggregation(props.trips, props.places, {
    region: selectedRegion.value,
    year: selectedYear.value,
    season: selectedSeason.value,
    author: selectedAuthor.value,
    recordKind: recordKind.value,
    query: searchQuery.value,
  }),
)

const visibleClusters = computed(() => filteredAggregation.value.clusters)

const maxClusterCount = computed(() =>
  visibleClusters.value.reduce((max, c) => (c.count > max ? c.count : max), 0),
)

const corridors = computed(() => {
  const fullCorridors = buildTravelMapCorridors(props.trips, props.places)
  if (visibleClusters.value.length === 0) return []
  const visibleDestSet = new Set(visibleClusters.value.map((c) => c.destination.toLowerCase()))
  return fullCorridors.filter(
    (c) => visibleDestSet.has(c.from.toLowerCase()) && visibleDestSet.has(c.to.toLowerCase()),
  )
})

const trajectory = computed(() =>
  buildTravelTrajectory(filteredRecords.value.trips, filteredRecords.value.places),
)

const regionalCoverage = computed(() => computeRegionalCoverage(filteredAggregation.value))

const authorComparison = computed(() =>
  computeAuthorComparison(filteredRecords.value.trips, filteredRecords.value.places),
)

const seasonBreakdown = computed(() =>
  computeSeasonBreakdown(filteredRecords.value.trips, filteredRecords.value.places),
)

const densityInsights = computed(() =>
  computeTravelDensityInsights(
    filteredRecords.value.trips,
    filteredRecords.value.places,
    filteredAggregation.value,
  ),
)

watch(
  () => trajectory.value.stops.length,
  (len) => {
    if (len === 0) {
      activeStep.value = 0
    } else if (activeStep.value <= 0 || activeStep.value > len) {
      activeStep.value = len
    }
  },
  { immediate: true },
)

const trajectoryPoints = computed(() => {
  const limit = activeStep.value > 0 ? activeStep.value : trajectory.value.stops.length
  return trajectory.value.stops
    .slice(0, limit)
    .map((s) => `${s.x},${s.y}`)
    .join(' ')
})

const activeTrajectoryStop = computed(() => {
  if (trajectory.value.stops.length === 0) return null
  const idx = Math.max(0, Math.min(trajectory.value.stops.length - 1, activeStep.value - 1))
  return trajectory.value.stops[idx] ?? null
})

function stepNext(): void {
  const len = trajectory.value.stops.length
  if (len === 0) return
  activeStep.value = activeStep.value >= len ? 1 : activeStep.value + 1
}

function resetTrajectoryStep(): void {
  stopPlayback()
  activeStep.value = trajectory.value.stops.length
}

function stopPlayback(): void {
  if (playTimer) {
    clearInterval(playTimer)
    playTimer = null
  }
  isPlaying.value = false
}

function startPlayback(): void {
  const len = trajectory.value.stops.length
  if (len <= 1) return
  if (activeStep.value >= len || activeStep.value <= 0) {
    activeStep.value = 1
  }
  if (playTimer) clearInterval(playTimer)
  isPlaying.value = true
  const intervalMs = playSpeed.value === 2 ? 550 : 1050
  playTimer = setInterval(() => {
    const total = trajectory.value.stops.length
    if (total === 0) {
      stopPlayback()
      return
    }
    if (activeStep.value >= total) {
      stopPlayback()
    } else {
      activeStep.value += 1
    }
  }, intervalMs)
}

function togglePlayback(): void {
  if (isPlaying.value) {
    stopPlayback()
  } else {
    startPlayback()
  }
}

function togglePlaySpeed(): void {
  playSpeed.value = playSpeed.value === 1 ? 2 : 1
  if (isPlaying.value) {
    startPlayback()
  }
}

watch(viewMode, (mode) => {
  if (mode !== 'trajectory') {
    stopPlayback()
  }
})

onUnmounted(() => {
  stopPlayback()
})

const activeCluster = computed<DestinationCluster | null>(() => {
  if (props.activeCity === 'all') return null
  return (
    filteredAggregation.value.clusters.find((c) => c.destination === props.activeCity) ??
    totalAggregation.value.clusters.find((c) => c.destination === props.activeCity) ??
    null
  )
})

const hasActiveFilters = computed(
  () =>
    selectedRegion.value !== 'all' ||
    selectedYear.value !== 'all' ||
    selectedSeason.value !== 'all' ||
    selectedAuthor.value !== 'all' ||
    recordKind.value !== 'all' ||
    searchQuery.value.trim() !== '',
)

function toggleRegion(region: string): void {
  selectedRegion.value = selectedRegion.value === region ? 'all' : region
}

function toggleCity(city: string): void {
  emit('filter-city', props.activeCity === city ? 'all' : city)
}

function resetAllFilters(): void {
  selectedRegion.value = 'all'
  selectedYear.value = 'all'
  selectedSeason.value = 'all'
  selectedAuthor.value = 'all'
  recordKind.value = 'all'
  searchQuery.value = ''
  if (props.activeCity !== 'all') {
    emit('filter-city', 'all')
  }
}

async function copyWithNotice(text: string, label: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    copyStatus.value = label
  } catch {
    copyStatus.value = '复制失败'
  }
  setTimeout(() => {
    copyStatus.value = ''
  }, 2400)
}

async function copySummary(): Promise<void> {
  await copyWithNotice(
    buildTravelMapSummaryText(filteredAggregation.value, corridors.value),
    '已复制地图摘要',
  )
}

async function copyMarkdownReport(): Promise<void> {
  await copyWithNotice(
    formatTravelMapMarkdownReport(filteredAggregation.value, corridors.value, trajectory.value),
    '已复制 Markdown 报告',
  )
}

async function exportGeoJson(): Promise<void> {
  await copyWithNotice(
    exportTravelMapGeoJson(filteredAggregation.value, corridors.value),
    '已复制 GeoJSON',
  )
}

async function exportJsonBundle(): Promise<void> {
  await copyWithNotice(
    formatTravelMapJsonBundle(
      filteredAggregation.value,
      corridors.value,
      trajectory.value,
      densityInsights.value,
      authorComparison.value,
    ),
    '已复制 JSON 洞察',
  )
}
</script>

<template>
  <section v-if="totalAggregation.totalRecords > 0" class="tma-card" aria-label="旅行地图聚合">
    <header class="tma-head">
      <div>
        <h3>旅行地图聚合</h3>
        <p>{{ filteredAggregation.totalDestinations }} 个目的地 · {{ filteredAggregation.totalRegions }} 个区域 · {{ filteredAggregation.totalRecords }} 次出发与足迹 · 约 {{ trajectory.totalDistanceKm }} km</p>
        <p v-if="filteredAggregation.clusters.length > 0" class="tma-top-dest">
          <button
            type="button"
            class="tma-reset"
            @click="toggleCity(filteredAggregation.clusters[0].destination)"
          >
            最常去：{{ filteredAggregation.clusters[0].destination }} ({{ filteredAggregation.clusters[0].count }} 次)
          </button>
        </p>
      </div>
      <div class="tma-actions">
        <button type="button" class="tma-reset" @click="copySummary">
          {{ copyStatus || '复制地图摘要' }}
        </button>
        <button type="button" class="tma-reset" @click="copyMarkdownReport">
          复制 Markdown 报告
        </button>
        <button type="button" class="tma-reset" @click="exportGeoJson">
          导出 GeoJSON
        </button>
        <button type="button" class="tma-reset" @click="exportJsonBundle">
          导出 JSON 洞察
        </button>
        <button v-if="activeCity !== 'all'" type="button" class="tma-reset" @click="toggleCity(activeCity)">
          当前城市：{{ activeCity }} ×
        </button>
        <button v-if="visibleClusters.length > 0 && activeCity !== visibleClusters[0].destination" type="button" class="tma-reset" @click="emit('filter-city', visibleClusters[0].destination)">
          最常去：{{ visibleClusters[0].destination }} ({{ visibleClusters[0].count }})
        </button>
        <button v-if="hasActiveFilters || activeCity !== 'all'" type="button" class="tma-reset" @click="resetAllFilters">
          重置筛选
        </button>
      </div>
    </header>

    <div class="tma-toolbar" role="group" aria-label="旅行地图二维筛选与图层切换">
      <div class="tma-filter-group">
        <select v-model="selectedYear" class="tma-select" aria-label="按年份筛选">
          <option value="all">全部年份</option>
          <option v-for="yr in availableYears" :key="yr" :value="yr">{{ yr }} 年</option>
        </select>

        <select v-model="selectedSeason" class="tma-select" aria-label="按季节筛选">
          <option value="all">全部季节</option>
          <option value="spring">春</option>
          <option value="summer">夏</option>
          <option value="autumn">秋</option>
          <option value="winter">冬</option>
        </select>

        <select v-model="selectedAuthor" class="tma-select" aria-label="按作者筛选">
          <option value="all">全部作者</option>
          <option value="tangwz">Tangwz</option>
          <option value="lixq">Lixq</option>
        </select>

        <div class="tma-segmented" role="group" aria-label="记录类型筛选">
          <button type="button" :class="{ 'is-active': recordKind === 'all' }" @click="recordKind = 'all'">全部</button>
          <button type="button" :class="{ 'is-active': recordKind === 'trip' }" @click="recordKind = 'trip'">仅行程</button>
          <button type="button" :class="{ 'is-active': recordKind === 'place' }" @click="recordKind = 'place'">仅足迹</button>
        </div>

        <input
          v-model="searchQuery"
          type="search"
          class="tma-search"
          placeholder="搜索城市 / 标题 / 区域..."
          aria-label="搜索旅行目的地或记录"
        />
      </div>

      <div class="tma-segmented" role="group" aria-label="地图图层模式">
        <button type="button" :class="{ 'is-active': viewMode === 'clusters' }" @click="viewMode = 'clusters'">聚合气泡</button>
        <button type="button" :class="{ 'is-active': viewMode === 'heatmap' }" @click="viewMode = 'heatmap'">热力图层</button>
        <button type="button" :class="{ 'is-active': viewMode === 'corridors' }" @click="viewMode = 'corridors'">路线走廊</button>
        <button type="button" :class="{ 'is-active': viewMode === 'trajectory' }" @click="viewMode = 'trajectory'">轨迹回放</button>
        <button type="button" :class="{ 'is-active': viewMode === 'coverage' }" @click="viewMode = 'coverage'">区域解锁</button>
        <button type="button" :class="{ 'is-active': viewMode === 'insights' }" @click="viewMode = 'insights'">足迹洞察</button>
      </div>
    </div>

    <div class="tma-regions" role="group" aria-label="按区域筛选">
      <button
        v-for="reg in filteredAggregation.regions"
        :key="reg.region"
        type="button"
        class="tma-region-chip"
        :class="{ 'is-active': selectedRegion === reg.region }"
        @click="toggleRegion(reg.region)"
      >
        <strong>{{ reg.region }}</strong>
        <span>{{ reg.count }} 次 · {{ reg.destinations.length }} 城</span>
      </button>
    </div>

    <div class="tma-body">
      <div class="tma-map-wrap">
        <svg class="tma-svg" viewBox="0 0 1000 560" role="group" aria-label="旅行足迹聚合地图">
          <defs>
            <radialGradient id="tma-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="rgba(236, 72, 153, 0.34)" />
              <stop offset="100%" stop-color="rgba(99, 102, 241, 0)" />
            </radialGradient>
            <radialGradient id="tma-heat-peak" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="rgba(244, 63, 94, 0.55)" />
              <stop offset="55%" stop-color="rgba(236, 72, 153, 0.22)" />
              <stop offset="100%" stop-color="rgba(236, 72, 153, 0)" />
            </radialGradient>
          </defs>
          <g class="tma-grid" aria-hidden="true">
            <line x1="0" y1="140" x2="1000" y2="140" />
            <line x1="0" y1="280" x2="1000" y2="280" />
            <line x1="0" y1="420" x2="1000" y2="420" />
            <line x1="250" y1="0" x2="250" y2="560" />
            <line x1="500" y1="0" x2="500" y2="560" />
            <line x1="750" y1="0" x2="750" y2="560" />
          </g>

          <g v-if="viewMode === 'corridors'" class="tma-corridors" aria-label="旅行路线走廊">
            <line
              v-for="corridor in corridors"
              :key="corridor.id"
              class="tma-corridor-line"
              :x1="corridor.fromX"
              :y1="corridor.fromY"
              :x2="corridor.toX"
              :y2="corridor.toY"
              :stroke-width="Math.min(5, 1.4 + corridor.count * 0.8)"
            />
          </g>

          <g v-if="viewMode === 'trajectory' && trajectory.stops.length > 0" class="tma-trajectory" aria-label="时序旅行轨迹">
            <polyline
              v-if="trajectoryPoints"
              class="tma-traj-line"
              :points="trajectoryPoints"
            />
            <g
              v-for="stop in trajectory.stops.slice(0, activeStep || trajectory.stops.length)"
              :key="stop.id"
              class="tma-traj-step"
              :class="{ 'is-current': activeTrajectoryStop?.id === stop.id }"
              role="button"
              tabindex="0"
              :aria-label="`第 ${stop.step} 站：${stop.destination}`"
              :aria-current="activeTrajectoryStop?.id === stop.id ? 'step' : undefined"
              @click="activeStep = stop.step"
              @keydown.enter.prevent="activeStep = stop.step"
              @keydown.space.prevent="activeStep = stop.step"
            >
              <circle class="tma-traj-badge" :cx="stop.x + 12" :cy="stop.y - 12" r="9" />
              <text class="tma-traj-num" :x="stop.x + 12" :y="stop.y - 9">{{ stop.step }}</text>
            </g>
          </g>

          <g
            v-for="cluster in visibleClusters"
            :key="cluster.id"
            class="tma-marker"
            :class="[
              `heat-${computeClusterHeatTier(cluster.count, maxClusterCount)}`,
              { 'is-active': activeCity === cluster.destination },
            ]"
            tabindex="0"
            role="button"
            :aria-label="`${cluster.destination}，${cluster.count} 条记录`"
            :aria-pressed="activeCity === cluster.destination"
            @click="toggleCity(cluster.destination)"
            @keydown.enter.prevent="toggleCity(cluster.destination)"
            @keydown.space.prevent="toggleCity(cluster.destination)"
          >
            <circle
              :cx="cluster.x"
              :cy="cluster.y"
              :r="viewMode === 'heatmap' ? cluster.radius * 2.6 : cluster.radius * 1.8"
              :fill="viewMode === 'heatmap' ? 'url(#tma-heat-peak)' : 'url(#tma-glow)'"
            />
            <circle class="tma-dot" :cx="cluster.x" :cy="cluster.y" :r="cluster.radius" />
            <text class="tma-count" :x="cluster.x" :y="cluster.y + 4">{{ cluster.count }}</text>
            <text class="tma-label" :x="cluster.x" :y="cluster.y + cluster.radius + 14">{{ cluster.destination }}</text>
          </g>
        </svg>

        <div v-if="viewMode === 'trajectory' && trajectory.stops.length > 0" class="tma-stepper" aria-label="轨迹步进控制">
          <div class="tma-stepper-info">
            <strong>第 {{ activeStep }} / {{ trajectory.stops.length }} 站</strong>
            <span v-if="activeTrajectoryStop">
              {{ activeTrajectoryStop.date }} · {{ activeTrajectoryStop.destination }}（{{ activeTrajectoryStop.name }}，累计 {{ activeTrajectoryStop.cumulativeKm }} km）
            </span>
          </div>
          <div class="tma-stepper-btns">
            <input
              v-model.number="activeStep"
              type="range"
              min="1"
              :max="trajectory.stops.length"
              aria-label="轨迹进度滑块"
            />
            <button type="button" class="tma-reset" @click="togglePlayback">
              {{ isPlaying ? '暂停' : '播放' }}
            </button>
            <button type="button" class="tma-reset" @click="togglePlaySpeed">
              {{ playSpeed }}x
            </button>
            <button type="button" class="tma-reset" @click="stepNext">下一步</button>
            <button type="button" class="tma-reset" @click="resetTrajectoryStep">重置</button>
          </div>
        </div>
      </div>

      <div class="tma-summary">
        <div v-if="activeCluster" class="tma-highlight">
          <strong>{{ activeCluster.destination }}（{{ activeCluster.region }}）</strong>
          <span>{{ activeCluster.tripCount }} 行程 · {{ activeCluster.placeCount }} 足迹 · {{ activeCluster.photoCount }} 张照片</span>
          <small>{{ activeCluster.firstDate }} — {{ activeCluster.lastDate }}</small>
        </div>
        <div v-if="viewMode === 'corridors' && corridors.length > 0" class="tma-corridor-box">
          <strong>热门城际走廊</strong>
          <div class="tma-corridor-tags">
            <span v-for="c in corridors.slice(0, 4)" :key="c.id" class="tma-corridor-tag">
              {{ c.from }} ↔ {{ c.to }} ({{ c.count }})
            </span>
          </div>
        </div>
        <div v-if="viewMode === 'trajectory' && trajectory.stops.length > 0" class="tma-corridor-box">
          <strong>轨迹里程统计</strong>
          <small>总里程约 {{ trajectory.totalDistanceKm }} km · 跨度 {{ trajectory.spanDays }} 天 · 最远 {{ trajectory.farthestCity ?? '—' }} ({{ trajectory.farthestKm }} km)</small>
        </div>
        <div v-if="viewMode === 'coverage'" class="tma-coverage-panel" aria-label="八大区域覆盖度">
          <div class="tma-coverage-head">
            <strong>已点亮 {{ regionalCoverage.unlockedRegions }}/{{ regionalCoverage.totalRegionsPool }} 大区</strong>
            <span>总覆盖 {{ regionalCoverage.overallCoveragePct }}%</span>
          </div>
          <div v-for="item in regionalCoverage.items" :key="item.region" class="tma-cov-row">
            <div class="tma-cov-meta">
              <span>{{ item.region }} <em>{{ item.unlocked ? '已解锁' : '待探索' }}</em></span>
              <small>{{ item.visitedCities }}/{{ item.totalKnownCities }} 城 · {{ item.coveragePct }}%</small>
            </div>
            <div class="tma-cov-track">
              <div class="tma-cov-fill" :style="{ width: `${item.coveragePct}%` }"></div>
            </div>
          </div>
        </div>
        <div v-if="viewMode === 'insights'" class="tma-insights-panel" aria-label="足迹深度洞察">
          <div class="tma-insight-grid">
            <div class="tma-insight-stat">
              <small>平均每城打卡</small>
              <strong>{{ densityInsights.avgRecordsPerCity }} 次</strong>
            </div>
            <div class="tma-insight-stat">
              <small>复访城市</small>
              <strong>{{ densityInsights.repeatCities }} 城 ({{ densityInsights.repeatRatePct }}%)</strong>
            </div>
            <div class="tma-insight-stat">
              <small>最忙碌年份</small>
              <strong>{{ densityInsights.busiestYear ? `${densityInsights.busiestYear} (${densityInsights.busiestYearCount}次)` : '—' }}</strong>
            </div>
            <div class="tma-insight-stat">
              <small>最偏爱季节</small>
              <strong>{{ densityInsights.peakSeason ?? '—' }}</strong>
            </div>
          </div>

          <div class="tma-corridor-box">
            <strong>双人足迹对比</strong>
            <div class="tma-author-compare">
              <div class="tma-author-col">
                <span>Tangwz</span>
                <small>{{ authorComparison.tangwz.uniqueCities }} 城 · {{ authorComparison.tangwz.totalRecords }} 条 · {{ authorComparison.tangwz.estimatedKm }} km</small>
              </div>
              <div class="tma-author-col">
                <span>Lixq</span>
                <small>{{ authorComparison.lixq.uniqueCities }} 城 · {{ authorComparison.lixq.totalRecords }} 条 · {{ authorComparison.lixq.estimatedKm }} km</small>
              </div>
            </div>
            <small v-if="authorComparison.sharedCities.length > 0">
              共同打卡 {{ authorComparison.sharedCities.length }} 城：{{ authorComparison.sharedCities.slice(0, 5).join('、') }}
            </small>
          </div>

          <div class="tma-coverage-panel">
            <strong>四季出行分布</strong>
            <div v-for="s in seasonBreakdown" :key="s.season" class="tma-cov-row">
              <div class="tma-cov-meta">
                <span>{{ s.label }}季</span>
                <small>{{ s.count }} 次 · {{ s.pct }}%</small>
              </div>
              <div class="tma-cov-track">
                <div class="tma-cov-fill" :style="{ width: `${s.pct}%` }"></div>
              </div>
            </div>
          </div>
        </div>
        <p v-if="visibleClusters.length === 0" class="tma-empty">当前筛选条件下暂无匹配的目的地记录。</p>
        <ul v-else-if="viewMode !== 'coverage' && viewMode !== 'insights'" class="tma-list">
          <li v-for="cluster in visibleClusters" :key="cluster.id">
            <button
              type="button"
              class="tma-city-card"
              :class="{ 'is-active': activeCity === cluster.destination }"
              @click="toggleCity(cluster.destination)"
            >
              <div class="tma-city-top">
                <strong>{{ cluster.destination }}</strong>
                <span class="tma-badge">{{ cluster.count }} 次</span>
              </div>
              <small>{{ cluster.region }} · {{ cluster.firstDate === cluster.lastDate ? cluster.lastDate : `${cluster.firstDate} ~ ${cluster.lastDate}` }}</small>
            </button>
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>

<style scoped>
.tma-card { margin: 14px 0; padding: 14px; border-radius: 16px; border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(255, 255, 255, 0.04); }
.tma-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 10px; }
.tma-head h3 { margin: 0; font-size: 1rem; }
.tma-head p { margin: 2px 0 0; font-size: 0.82rem; opacity: 0.72; }
.tma-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.tma-reset { border: 1px solid rgba(255, 255, 255, 0.2); background: transparent; color: inherit; border-radius: 999px; padding: 4px 10px; font-size: 0.78rem; cursor: pointer; }
.tma-toolbar { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
.tma-filter-group { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.tma-select, .tma-search { padding: 4px 10px; border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.16); background: rgba(15, 23, 42, 0.45); color: inherit; font-size: 0.78rem; outline: none; }
.tma-select:focus-visible, .tma-search:focus-visible { border-color: rgba(139, 224, 196, 0.52); box-shadow: 0 0 0 3px rgba(139, 224, 196, 0.14); }
.tma-search { min-width: 150px; }
.tma-segmented { display: inline-flex; border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(255, 255, 255, 0.03); padding: 2px; gap: 2px; }
.tma-segmented button { border: 0; background: transparent; color: inherit; padding: 3px 9px; border-radius: 999px; font-size: 0.75rem; cursor: pointer; opacity: 0.78; }
.tma-segmented button.is-active { background: rgba(236, 72, 153, 0.24); opacity: 1; font-weight: 600; }
.tma-regions { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
.tma-region-chip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(255, 255, 255, 0.03); color: inherit; font-size: 0.78rem; cursor: pointer; }
.tma-region-chip.is-active { border-color: rgba(236, 72, 153, 0.7); background: rgba(236, 72, 153, 0.16); }
.tma-body { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(220px, 1fr); gap: 12px; align-items: start; }
.tma-map-wrap { border-radius: 12px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(10, 14, 28, 0.45); overflow: hidden; }
.tma-svg { width: 100%; height: auto; display: block; }
.tma-grid line { stroke: rgba(255, 255, 255, 0.06); stroke-width: 1; }
.tma-corridor-line { stroke: rgba(236, 72, 153, 0.48); stroke-dasharray: 5 4; stroke-linecap: round; }
.tma-traj-line { fill: none; stroke: rgba(56, 189, 248, 0.78); stroke-width: 2.2; stroke-dasharray: 6 4; }
.tma-traj-step { cursor: pointer; }
.tma-traj-badge { fill: rgba(14, 165, 233, 0.88); stroke: #fff; stroke-width: 1.2; }
.tma-traj-step.is-current .tma-traj-badge { fill: rgba(244, 63, 94, 0.95); }
.tma-traj-num { fill: #fff; font-size: 10px; font-weight: 700; text-anchor: middle; pointer-events: none; }
.tma-stepper { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; padding: 8px 10px; border-top: 1px solid rgba(255, 255, 255, 0.08); font-size: 0.76rem; }
.tma-stepper-info { display: flex; flex-direction: column; gap: 2px; }
.tma-stepper-btns { display: flex; align-items: center; gap: 6px; }
.tma-marker { cursor: pointer; }
.tma-dot { fill: rgba(99, 102, 241, 0.75); stroke: rgba(255, 255, 255, 0.75); stroke-width: 1.5; transition: transform 0.16s ease, fill 0.16s ease; }
.tma-marker.heat-medium .tma-dot { fill: rgba(139, 92, 246, 0.82); }
.tma-marker.heat-high .tma-dot { fill: rgba(217, 70, 239, 0.86); }
.tma-marker.heat-peak .tma-dot { fill: rgba(244, 63, 94, 0.92); }
.tma-marker:hover .tma-dot, .tma-marker:focus-visible .tma-dot, .tma-marker.is-active .tma-dot { fill: rgba(236, 72, 153, 0.95); stroke: #fff; stroke-width: 3; }
.tma-count { fill: #fff; font-size: 11px; font-weight: 700; text-anchor: middle; pointer-events: none; }
.tma-label { fill: rgba(255, 255, 255, 0.85); font-size: 11px; text-anchor: middle; pointer-events: none; }
.tma-summary { display: flex; flex-direction: column; gap: 8px; max-height: 300px; overflow-y: auto; }
.tma-highlight { padding: 8px 10px; border-radius: 10px; background: rgba(236, 72, 153, 0.12); border: 1px solid rgba(236, 72, 153, 0.35); display: flex; flex-direction: column; gap: 2px; font-size: 0.8rem; }
.tma-corridor-box { padding: 7px 9px; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(255, 255, 255, 0.03); display: flex; flex-direction: column; gap: 4px; font-size: 0.76rem; }
.tma-corridor-tags { display: flex; flex-wrap: wrap; gap: 4px; }
.tma-corridor-tag { padding: 2px 7px; border-radius: 999px; background: rgba(236, 72, 153, 0.14); font-size: 0.72rem; }
.tma-coverage-panel { display: flex; flex-direction: column; gap: 6px; font-size: 0.76rem; }
.tma-coverage-head { display: flex; justify-content: space-between; align-items: center; }
.tma-cov-row { display: flex; flex-direction: column; gap: 3px; }
.tma-cov-meta { display: flex; justify-content: space-between; align-items: center; }
.tma-cov-meta em { font-style: normal; font-size: 0.7rem; opacity: 0.75; margin-left: 4px; }
.tma-cov-track { height: 5px; border-radius: 999px; background: rgba(255, 255, 255, 0.1); overflow: hidden; }
.tma-cov-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #6366f1, #ec4899); }
.tma-insights-panel { display: flex; flex-direction: column; gap: 8px; font-size: 0.76rem; }
.tma-insight-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.tma-insight-stat { padding: 7px 9px; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.03); display: flex; flex-direction: column; gap: 2px; }
.tma-insight-stat small { font-size: 0.7rem; opacity: 0.7; }
.tma-author-compare { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.tma-author-col { display: flex; flex-direction: column; gap: 2px; padding: 5px 7px; border-radius: 8px; background: rgba(255, 255, 255, 0.03); }
.tma-author-col span { font-weight: 600; }
.tma-empty { margin: 8px 0; font-size: 0.8rem; opacity: 0.68; }
.tma-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.tma-city-card { width: 100%; text-align: left; padding: 8px 10px; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.03); color: inherit; cursor: pointer; display: flex; flex-direction: column; gap: 3px; }
.tma-city-card.is-active { border-color: rgba(236, 72, 153, 0.7); background: rgba(236, 72, 153, 0.14); }
.tma-city-top { display: flex; justify-content: space-between; align-items: center; font-size: 0.86rem; }
.tma-badge { font-size: 0.74rem; opacity: 0.8; }
.tma-city-card small { font-size: 0.74rem; opacity: 0.68; }
@media (max-width: 780px) { .tma-body { grid-template-columns: 1fr; } }
</style>
