<script setup lang="ts">
import { computed, ref } from 'vue'
import { aggregateTravelMap, type DestinationCluster } from '@/lib/travel-map-aggregation'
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

const aggregation = computed(() => aggregateTravelMap(props.trips, props.places))

const visibleClusters = computed(() =>
  selectedRegion.value === 'all'
    ? aggregation.value.clusters
    : aggregation.value.clusters.filter((c) => c.region === selectedRegion.value),
)

const activeCluster = computed<DestinationCluster | null>(() => {
  if (props.activeCity === 'all') return null
  return aggregation.value.clusters.find((c) => c.destination === props.activeCity) ?? null
})

function toggleRegion(region: string): void {
  selectedRegion.value = selectedRegion.value === region ? 'all' : region
}

function toggleCity(city: string): void {
  emit('filter-city', props.activeCity === city ? 'all' : city)
}
</script>

<template>
  <section v-if="aggregation.totalRecords > 0" class="tma-card" aria-label="旅行地图聚合">
    <header class="tma-head">
      <div>
        <h3>旅行地图聚合</h3>
        <p>{{ aggregation.totalDestinations }} 个目的地 · {{ aggregation.totalRegions }} 个区域 · {{ aggregation.totalRecords }} 次出发与足迹</p>
      </div>
      <div class="tma-actions">
        <button v-if="selectedRegion !== 'all'" type="button" class="tma-reset" @click="selectedRegion = 'all'">全部区域</button>
        <button v-if="activeCity !== 'all'" type="button" class="tma-reset" @click="emit('filter-city', 'all')">清除城市筛选</button>
      </div>
    </header>

    <div class="tma-regions" role="group" aria-label="按区域筛选">
      <button
        v-for="reg in aggregation.regions"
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
              <stop offset="0%" stop-color="rgba(236, 72, 153, 0.28)" />
              <stop offset="100%" stop-color="rgba(99, 102, 241, 0)" />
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
          <g
            v-for="cluster in visibleClusters"
            :key="cluster.id"
            class="tma-marker"
            :class="{ 'is-active': activeCity === cluster.destination }"
            tabindex="0"
            role="button"
            :aria-label="`${cluster.destination}，${cluster.count} 条记录`"
            @click="toggleCity(cluster.destination)"
            @keydown.enter.prevent="toggleCity(cluster.destination)"
            @keydown.space.prevent="toggleCity(cluster.destination)"
          >
            <circle :cx="cluster.x" :cy="cluster.y" :r="cluster.radius * 1.8" fill="url(#tma-glow)" />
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
        <ul class="tma-list">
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
.tma-regions { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
.tma-region-chip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(255, 255, 255, 0.03); color: inherit; font-size: 0.78rem; cursor: pointer; }
.tma-region-chip.is-active { border-color: rgba(236, 72, 153, 0.7); background: rgba(236, 72, 153, 0.16); }
.tma-body { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(220px, 1fr); gap: 12px; align-items: start; }
.tma-map-wrap { border-radius: 12px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(10, 14, 28, 0.45); overflow: hidden; }
.tma-svg { width: 100%; height: auto; display: block; }
.tma-grid line { stroke: rgba(255, 255, 255, 0.06); stroke-width: 1; }
.tma-marker { cursor: pointer; outline: none; }
.tma-dot { fill: rgba(99, 102, 241, 0.75); stroke: rgba(255, 255, 255, 0.75); stroke-width: 1.5; transition: transform 0.16s ease, fill 0.16s ease; }
.tma-marker:hover .tma-dot, .tma-marker.is-active .tma-dot { fill: rgba(236, 72, 153, 0.92); stroke: #fff; }
.tma-count { fill: #fff; font-size: 11px; font-weight: 700; text-anchor: middle; pointer-events: none; }
.tma-label { fill: rgba(255, 255, 255, 0.85); font-size: 11px; text-anchor: middle; pointer-events: none; }
.tma-summary { display: flex; flex-direction: column; gap: 8px; max-height: 300px; overflow-y: auto; }
.tma-highlight { padding: 8px 10px; border-radius: 10px; background: rgba(236, 72, 153, 0.12); border: 1px solid rgba(236, 72, 153, 0.35); display: flex; flex-direction: column; gap: 2px; font-size: 0.8rem; }
.tma-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.tma-city-card { width: 100%; text-align: left; padding: 8px 10px; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.03); color: inherit; cursor: pointer; display: flex; flex-direction: column; gap: 3px; }
.tma-city-card.is-active { border-color: rgba(236, 72, 153, 0.7); background: rgba(236, 72, 153, 0.14); }
.tma-city-top { display: flex; justify-content: space-between; align-items: center; font-size: 0.86rem; }
.tma-badge { font-size: 0.74rem; opacity: 0.8; }
.tma-city-card small { font-size: 0.74rem; opacity: 0.68; }
@media (max-width: 780px) { .tma-body { grid-template-columns: 1fr; } }
</style>
