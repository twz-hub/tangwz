<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  aggregateTravelMap,
  buildTravelMapCorridors,
  buildTravelMapSummaryText,
  computeClusterHeatTier,
  extractTravelMapYears,
  filterTravelMapAggregation,
  type DestinationCluster,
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
const recordKind = ref<'all' | 'trip' | 'place'>('all')
const searchQuery = ref<string>('')
const viewMode = ref<'clusters' | 'heatmap' | 'corridors'>('clusters')
const copyStatus = ref<string>('')

const availableYears = computed(() => extractTravelMapYears(props.trips, props.places))

const totalAggregation = computed(() => aggregateTravelMap(props.trips, props.places))

const filteredAggregation = computed(() =>
  filterTravelMapAggregation(props.trips, props.places, {
    region: selectedRegion.value,
    year: selectedYear.value,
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
  recordKind.value = 'all'
  searchQuery.value = ''
  if (props.activeCity !== 'all') {
    emit('filter-city', 'all')
  }
}

async function copySummary(): Promise<void> {
  const text = buildTravelMapSummaryText(filteredAggregation.value, corridors.value)
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
    }
    copyStatus.value = '已复制地图摘要'
  } catch {
    copyStatus.value = '复制失败'
  }
  setTimeout(() => {
    copyStatus.value = ''
  }, 2400)
}
</script>

<template>
  <section v-if="totalAggregation.totalRecords > 0" class="tma-card" aria-label="旅行地图聚合">
    <header class="tma-head">
      <div>
        <h3>旅行地图聚合</h3>
        <p>{{ filteredAggregation.totalDestinations }} 个目的地 · {{ filteredAggregation.totalRegions }} 个区域 · {{ filteredAggregation.totalRecords }} 次出发与足迹</p>
      </div>
      <div class="tma-actions">
        <button type="button" class="tma-reset" @click="copySummary">
          {{ copyStatus || '复制地图摘要' }}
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
        <svg class="tma-svg" viewBox="0 0 1000 560" role="img" aria-label="旅行足迹聚合地图">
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
        <p v-if="visibleClusters.length === 0" class="tma-empty">当前筛选条件下暂无匹配的目的地记录。</p>
        <ul v-else class="tma-list">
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
.tma-marker { cursor: pointer; outline: none; }
.tma-dot { fill: rgba(99, 102, 241, 0.75); stroke: rgba(255, 255, 255, 0.75); stroke-width: 1.5; transition: transform 0.16s ease, fill 0.16s ease; }
.tma-marker.heat-medium .tma-dot { fill: rgba(139, 92, 246, 0.82); }
.tma-marker.heat-high .tma-dot { fill: rgba(217, 70, 239, 0.86); }
.tma-marker.heat-peak .tma-dot { fill: rgba(244, 63, 94, 0.92); }
.tma-marker:hover .tma-dot, .tma-marker.is-active .tma-dot { fill: rgba(236, 72, 153, 0.95); stroke: #fff; }
.tma-count { fill: #fff; font-size: 11px; font-weight: 700; text-anchor: middle; pointer-events: none; }
.tma-label { fill: rgba(255, 255, 255, 0.85); font-size: 11px; text-anchor: middle; pointer-events: none; }
.tma-summary { display: flex; flex-direction: column; gap: 8px; max-height: 300px; overflow-y: auto; }
.tma-highlight { padding: 8px 10px; border-radius: 10px; background: rgba(236, 72, 153, 0.12); border: 1px solid rgba(236, 72, 153, 0.35); display: flex; flex-direction: column; gap: 2px; font-size: 0.8rem; }
.tma-corridor-box { padding: 7px 9px; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(255, 255, 255, 0.03); display: flex; flex-direction: column; gap: 4px; font-size: 0.76rem; }
.tma-corridor-tags { display: flex; flex-wrap: wrap; gap: 4px; }
.tma-corridor-tag { padding: 2px 7px; border-radius: 999px; background: rgba(236, 72, 153, 0.14); font-size: 0.72rem; }
.tma-empty { margin: 8px 0; font-size: 0.8rem; opacity: 0.68; }
.tma-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.tma-city-card { width: 100%; text-align: left; padding: 8px 10px; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.03); color: inherit; cursor: pointer; display: flex; flex-direction: column; gap: 3px; }
.tma-city-card.is-active { border-color: rgba(236, 72, 153, 0.7); background: rgba(236, 72, 153, 0.14); }
.tma-city-top { display: flex; justify-content: space-between; align-items: center; font-size: 0.86rem; }
.tma-badge { font-size: 0.74rem; opacity: 0.8; }
.tma-city-card small { font-size: 0.74rem; opacity: 0.68; }
@media (max-width: 780px) { .tma-body { grid-template-columns: 1fr; } }
</style>
