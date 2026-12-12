<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  buildYearbookMapReport,
  YEARBOOK_MAP_SOURCE_LABELS,
  type YearbookMapInputItem,
  type YearbookMapSpot,
} from '@/lib/yearbook-map'

const props = defineProps<{
  items: YearbookMapInputItem[]
  year: number
  selectedKeys?: Set<string> | string[]
  authorName: (author: string) => string
}>()

const emit = defineEmits<{
  toggleSelect: [key: string]
  filterKeyword: [city: string]
}>()

const regionFilter = ref<string>('all')
const includeHomeFallback = ref<boolean>(true)
const showRouteLines = ref<boolean>(true)
const activeCity = ref<string>('')

const baseReport = computed(() =>
  buildYearbookMapReport(props.items, {
    regionFilter: 'all',
    includeHomeFallback: includeHomeFallback.value,
  }),
)

const report = computed(() =>
  buildYearbookMapReport(props.items, {
    regionFilter: regionFilter.value,
    includeHomeFallback: includeHomeFallback.value,
  }),
)

const regionOptions = computed(() => [
  { key: 'all', label: '全部地区', count: baseReport.value.spots.reduce((sum, s) => sum + s.count, 0) },
  ...baseReport.value.regions.map((r) => ({
    key: r.region,
    label: r.region,
    count: r.count,
  })),
])

watch(
  () => report.value.spots,
  (spots) => {
    if (!spots.length) {
      activeCity.value = ''
      return
    }
    if (!activeCity.value || !spots.some((s) => s.city === activeCity.value)) {
      activeCity.value = spots[0]!.city
    }
  },
  { immediate: true },
)

const activeSpot = computed<YearbookMapSpot | null>(() => {
  if (!report.value.spots.length) return null
  return report.value.spots.find((s) => s.city === activeCity.value) ?? report.value.spots[0] ?? null
})

function isItemSelected(key: string): boolean {
  if (!props.selectedKeys) return false
  if (props.selectedKeys instanceof Set) return props.selectedKeys.has(key)
  return props.selectedKeys.includes(key)
}

function selectSpot(city: string): void {
  activeCity.value = city
}

function handleSpotKeydown(event: KeyboardEvent, city: string): void {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    selectSpot(city)
  }
}

const backdropRegions = [
  { name: '西北', x: 360, y: 210, rx: 145, ry: 72 },
  { name: '西南', x: 425, y: 375, rx: 135, ry: 82 },
  { name: '华北', x: 635, y: 195, rx: 85, ry: 55 },
  { name: '东北', x: 730, y: 140, rx: 75, ry: 58 },
  { name: '华中', x: 600, y: 345, rx: 72, ry: 52 },
  { name: '华东', x: 700, y: 335, rx: 82, ry: 85 },
  { name: '华南 · 港澳', x: 605, y: 458, rx: 88, ry: 56 },
  { name: '海外足迹', x: 845, y: 255, rx: 75, ry: 58 },
]
</script>

<template>
  <section class="yb-map-panel glass" aria-label="年鉴足迹与记忆地图">
    <header class="yb-map-header">
      <div class="yb-map-title-wrap">
        <span class="yb-map-badge">{{ year }} 年鉴地图</span>
        <h3 class="yb-map-title">年度足迹与城市记忆坐标</h3>
        <span class="yb-map-sub">
          已识别 {{ report.totalMatchedEntries }} 条地点记录
          <template v-if="report.totalUnmatchedEntries > 0">
            · {{ report.totalUnmatchedEntries }} 条未标注地点
          </template>
        </span>
      </div>

      <div class="yb-map-toggles">
        <button
          type="button"
          class="yb-map-toggle glass-chip"
          :class="{ active: includeHomeFallback }"
          :aria-pressed="includeHomeFallback"
          @click="includeHomeFallback = !includeHomeFallback"
        >
          <span class="yb-map-dot" />
          包含小窝日常兜底
        </button>
        <button
          type="button"
          class="yb-map-toggle glass-chip"
          :class="{ active: showRouteLines }"
          :aria-pressed="showRouteLines"
          @click="showRouteLines = !showRouteLines"
        >
          <span class="yb-map-dot" />
          显示年度轨迹连线
        </button>
      </div>
    </header>

    <div class="yb-map-metrics" role="region" aria-label="足迹统计概览">
      <article class="yb-map-metric">
        <span class="yb-map-metric-label">点亮城市 / 坐标</span>
        <strong class="yb-map-metric-val">{{ report.totalCities }}</strong>
        <small class="yb-map-metric-hint">覆盖 {{ report.totalRegions }} 个区域</small>
      </article>
      <article class="yb-map-metric">
        <span class="yb-map-metric-label">关联回忆条目</span>
        <strong class="yb-map-metric-val">{{ report.spots.reduce((acc, s) => acc + s.count, 0) }}</strong>
        <small class="yb-map-metric-hint">年度足迹连线 {{ report.routeLines.length }} 段</small>
      </article>
      <article class="yb-map-metric">
        <span class="yb-map-metric-label">足迹影像照片</span>
        <strong class="yb-map-metric-val">{{ report.totalPhotos }}</strong>
        <small class="yb-map-metric-hint">记录沿途风景与日常</small>
      </article>
      <article class="yb-map-metric">
        <span class="yb-map-metric-label">最常停留坐标</span>
        <strong class="yb-map-metric-val">{{ report.spots[0]?.city || '—' }}</strong>
        <small class="yb-map-metric-hint">
          {{ report.spots[0] ? `${report.spots[0].count} 条记录 · ${report.spots[0].photoCount} 张图` : '暂无匹配足迹' }}
        </small>
      </article>
    </div>

    <div class="yb-map-filters" role="tablist" aria-label="按区域筛选足迹">
      <button
        v-for="opt in regionOptions"
        :key="opt.key"
        type="button"
        role="tab"
        class="yb-map-chip glass-chip"
        :class="{ active: regionFilter === opt.key }"
        :aria-selected="regionFilter === opt.key"
        @click="regionFilter = opt.key"
      >
        <span>{{ opt.label }}</span>
        <small>{{ opt.count }}</small>
      </button>
    </div>

    <div class="yb-map-stage">
      <div class="yb-map-canvas-wrap">
        <svg
          class="yb-map-svg"
          viewBox="0 0 960 540"
          role="img"
          :aria-label="`${year} 年鉴足迹地图，共点亮 ${report.totalCities} 个坐标`"
        >
          <defs>
            <radialGradient id="yb-spot-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#ec4899" stop-opacity="0.55" />
              <stop offset="60%" stop-color="#6366f1" stop-opacity="0.22" />
              <stop offset="100%" stop-color="#6366f1" stop-opacity="0" />
            </radialGradient>
            <linearGradient id="yb-route-grad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="#818cf8" stop-opacity="0.7" />
              <stop offset="100%" stop-color="#f472b6" stop-opacity="0.85" />
            </linearGradient>
          </defs>

          <!-- 经纬网格背景 -->
          <g class="yb-map-grid" aria-hidden="true">
            <line v-for="col in 11" :key="`v-${col}`" :x1="col * 80" y1="20" :x2="col * 80" y2="520" />
            <line v-for="row in 6" :key="`h-${row}`" x1="20" :y1="row * 80" x2="940" :y2="row * 80" />
          </g>

          <!-- 区域底图轮廓 -->
          <g class="yb-map-regions-bg" aria-hidden="true">
            <g v-for="zone in backdropRegions" :key="zone.name">
              <ellipse :cx="zone.x" :cy="zone.y" :rx="zone.rx" :ry="zone.ry" class="yb-zone-ellipse" />
              <text :x="zone.x" :y="zone.y" class="yb-zone-label">{{ zone.name }}</text>
            </g>
          </g>

          <!-- 年度时间顺序轨迹连线 -->
          <g v-if="showRouteLines && report.routeLines.length > 0" class="yb-map-routes" aria-hidden="true">
            <line
              v-for="line in report.routeLines"
              :key="line.key"
              :x1="line.x1"
              :y1="line.y1"
              :x2="line.x2"
              :y2="line.y2"
              class="yb-route-line"
            />
          </g>

          <!-- 城市足迹坐标节点 -->
          <g class="yb-map-spots">
            <g
              v-for="spot in report.spots"
              :key="spot.city"
              class="yb-spot-node"
              :class="{ active: activeSpot?.city === spot.city }"
              role="button"
              tabindex="0"
              :aria-label="`${spot.city}（${spot.region}）：${spot.count} 条回忆，${spot.photoCount} 张照片`"
              :aria-pressed="activeSpot?.city === spot.city"
              @click="selectSpot(spot.city)"
              @keydown="handleSpotKeydown($event, spot.city)"
            >
              <circle
                :cx="spot.x"
                :cy="spot.y"
                :r="spot.radius * 2.2"
                fill="url(#yb-spot-glow)"
                class="yb-spot-halo"
              />
              <circle
                :cx="spot.x"
                :cy="spot.y"
                :r="spot.radius"
                class="yb-spot-core"
              />
              <text :x="spot.x" :y="spot.y - spot.radius - 7" class="yb-spot-label">
                {{ spot.city }} ({{ spot.count }})
              </text>
            </g>
          </g>
        </svg>

        <div v-if="report.spots.length === 0" class="yb-map-empty">
          <p>当前筛选条件下未识别到城市足迹，可开启「包含小窝日常兜底」或在日记标题中写下旅行城市名称。</p>
        </div>
      </div>

      <!-- 选中城市的记忆抽屉 -->
      <aside class="yb-map-drawer" aria-label="选中城市回忆详情">
        <template v-if="activeSpot">
          <div class="yb-drawer-head">
            <div>
              <div class="yb-drawer-title-row">
                <h4>{{ activeSpot.city }}</h4>
                <span class="yb-drawer-region">{{ activeSpot.region }}</span>
              </div>
              <p class="yb-drawer-meta">
                {{ activeSpot.count }} 条回忆 · {{ activeSpot.photoCount }} 张照片 ·
                {{ activeSpot.firstDate }} 至 {{ activeSpot.lastDate }}
              </p>
            </div>
            <button
              v-if="activeSpot.city !== '小窝日常'"
              type="button"
              class="yb-drawer-filter-btn glass-chip"
              @click="emit('filterKeyword', activeSpot.city)"
            >
              在列表中搜索「{{ activeSpot.city }}」
            </button>
          </div>

          <div v-if="activeSpot.months.length" class="yb-drawer-months">
            <span v-for="m in activeSpot.months" :key="m" class="yb-month-tag">{{ m }}</span>
          </div>

          <ul class="yb-drawer-list">
            <li v-for="item in activeSpot.items" :key="item.key" class="yb-drawer-item">
              <div class="yb-drawer-item-main">
                <div class="yb-drawer-item-top">
                  <span class="yb-item-source">{{ YEARBOOK_MAP_SOURCE_LABELS[item.source] }}</span>
                  <time class="yb-item-date">{{ item.date }}</time>
                  <span class="yb-item-author">{{ authorName(item.author) }}</span>
                  <span v-if="item.photoCount > 0" class="yb-item-photos">{{ item.photoCount }} 图</span>
                </div>
                <strong class="yb-item-title">{{ item.title }}</strong>
                <p v-if="item.excerpt" class="yb-item-excerpt">{{ item.excerpt }}</p>
              </div>
              <button
                type="button"
                class="yb-item-select-btn glass-chip"
                :class="{ selected: isItemSelected(item.key) }"
                :aria-pressed="isItemSelected(item.key)"
                @click="emit('toggleSelect', item.key)"
              >
                {{ isItemSelected(item.key) ? '已选入册' : '+ 选入年鉴' }}
              </button>
            </li>
          </ul>
        </template>
        <div v-else class="yb-drawer-placeholder">
          <p>点击地图上的发光坐标点，查看该城市的年度回忆与照片记录。</p>
        </div>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.yb-map-panel {
  display: grid;
  gap: 0.9rem;
  padding: 1.05rem 1.2rem;
  border-radius: 16px;
}

.yb-map-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.7rem;
}

.yb-map-title-wrap {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
}

.yb-map-badge {
  padding: 0.22rem 0.65rem;
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 700;
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.28), rgba(236, 72, 153, 0.28));
  border: 1px solid rgba(236, 72, 153, 0.4);
}

.yb-map-title {
  margin: 0;
  font-size: 0.98rem;
  font-weight: 600;
}

.yb-map-sub {
  font-size: 0.78rem;
  opacity: 0.72;
}

.yb-map-toggles {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.yb-map-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.38rem;
  padding: 0.28rem 0.72rem;
  border-radius: 999px;
  font-size: 0.78rem;
  color: inherit;
  cursor: pointer;
}

.yb-map-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.32);
  transition: background-color 0.2s ease, box-shadow 0.2s ease;
}

.yb-map-toggle.active .yb-map-dot {
  background: #f472b6;
  box-shadow: 0 0 8px #f472b6;
}

.yb-map-metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 0.65rem;
}

.yb-map-metric {
  display: grid;
  gap: 0.22rem;
  padding: 0.7rem 0.85rem;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.025);
}

.yb-map-metric-label {
  font-size: 0.76rem;
  opacity: 0.74;
}

.yb-map-metric-val {
  font-size: 1.24rem;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}

.yb-map-metric-hint {
  font-size: 0.72rem;
  opacity: 0.68;
}

.yb-map-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.42rem;
}

.yb-map-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.26rem 0.68rem;
  border-radius: 999px;
  font-size: 0.78rem;
  color: inherit;
  cursor: pointer;
}

.yb-map-chip.active {
  border-color: rgba(236, 72, 153, 0.55);
  box-shadow: 0 0 12px rgba(236, 72, 153, 0.22);
}

.yb-map-chip small {
  opacity: 0.72;
  font-variant-numeric: tabular-nums;
}

.yb-map-stage {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(270px, 1fr);
  gap: 0.85rem;
  align-items: start;
}

.yb-map-canvas-wrap {
  position: relative;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: radial-gradient(circle at 55% 45%, rgba(99, 102, 241, 0.12), rgba(15, 23, 42, 0.45));
  overflow: hidden;
}

.yb-map-svg {
  display: block;
  width: 100%;
  height: auto;
}

.yb-map-grid line {
  stroke: rgba(255, 255, 255, 0.045);
  stroke-width: 1;
}

.yb-zone-ellipse {
  fill: rgba(255, 255, 255, 0.02);
  stroke: rgba(255, 255, 255, 0.07);
  stroke-dasharray: 4 4;
}

.yb-zone-label {
  fill: rgba(255, 255, 255, 0.22);
  font-size: 13px;
  text-anchor: middle;
  dominant-baseline: middle;
  pointer-events: none;
  user-select: none;
}

.yb-route-line {
  stroke: url(#yb-route-grad);
  stroke-width: 2;
  stroke-dasharray: 6 5;
}

.yb-spot-node {
  cursor: pointer;
  outline: none;
}

.yb-spot-core {
  fill: #f472b6;
  stroke: #ffffff;
  stroke-width: 1.6;
  transition: transform 0.2s ease, fill 0.2s ease;
}

.yb-spot-node.active .yb-spot-core,
.yb-spot-node:hover .yb-spot-core,
.yb-spot-node:focus-visible .yb-spot-core {
  fill: #818cf8;
  stroke-width: 2.4;
}

.yb-spot-label {
  fill: rgba(255, 255, 255, 0.92);
  font-size: 12px;
  font-weight: 600;
  text-anchor: middle;
  paint-order: stroke;
  stroke: rgba(15, 23, 42, 0.82);
  stroke-width: 3px;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.yb-map-empty {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.2rem;
  text-align: center;
  font-size: 0.84rem;
  background: rgba(15, 23, 42, 0.6);
}

.yb-map-drawer {
  display: grid;
  gap: 0.65rem;
  padding: 0.85rem 0.95rem;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: rgba(255, 255, 255, 0.025);
  max-height: 390px;
  overflow-y: auto;
}

.yb-drawer-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
}

.yb-drawer-title-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.yb-drawer-title-row h4 {
  margin: 0;
  font-size: 1rem;
}

.yb-drawer-region {
  padding: 0.1rem 0.48rem;
  border-radius: 999px;
  font-size: 0.72rem;
  background: rgba(99, 102, 241, 0.22);
}

.yb-drawer-meta {
  margin: 0.2rem 0 0;
  font-size: 0.74rem;
  opacity: 0.72;
}

.yb-drawer-filter-btn {
  padding: 0.24rem 0.6rem;
  border-radius: 999px;
  font-size: 0.74rem;
  color: inherit;
  cursor: pointer;
}

.yb-drawer-months {
  display: flex;
  flex-wrap: wrap;
  gap: 0.32rem;
}

.yb-month-tag {
  padding: 0.1rem 0.45rem;
  border-radius: 6px;
  font-size: 0.7rem;
  background: rgba(255, 255, 255, 0.07);
}

.yb-drawer-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.5rem;
}

.yb-drawer-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  padding: 0.55rem 0.65rem;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  background: rgba(255, 255, 255, 0.02);
}

.yb-drawer-item-main {
  min-width: 0;
  display: grid;
  gap: 0.18rem;
}

.yb-drawer-item-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.38rem;
  font-size: 0.7rem;
  opacity: 0.75;
}

.yb-item-title {
  font-size: 0.84rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.yb-item-excerpt {
  margin: 0;
  font-size: 0.74rem;
  opacity: 0.7;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.yb-item-select-btn {
  flex-shrink: 0;
  padding: 0.24rem 0.58rem;
  border-radius: 999px;
  font-size: 0.72rem;
  color: inherit;
  cursor: pointer;
}

.yb-item-select-btn.selected {
  border-color: rgba(52, 211, 153, 0.55);
  color: #6ee7b7;
}

@media (max-width: 860px) {
  .yb-map-stage {
    grid-template-columns: 1fr;
  }
}
</style>
