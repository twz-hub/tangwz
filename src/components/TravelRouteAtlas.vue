<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import type { PlaceSummary } from '@/lib/couple-travel'

const props = defineProps<{
  places: PlaceSummary[]
  allPlaces: PlaceSummary[]
  selectedId: number | null
  activeCity?: string
  disabled?: boolean
}>()

const emit = defineEmits<{
  (e: 'select', place: PlaceSummary): void
  (e: 'filterCity', city: string): void
}>()
const gid = useId()
const hoveredId = ref<number | null>(null)
const zoom = ref(1)

const zoomOrigin = computed(() => {
  const target = activeNode.value
  return target ? `${target.xPct}% ${target.yPct}%` : '50% 50%'
})

function setZoom(next: number): void {
  zoom.value = Math.min(2, Math.max(1, Number(next.toFixed(2))))
}

function stepNode(delta: number): void {
  const list = nodes.value
  if (!list.length || props.disabled) return
  const currentIdx = list.findIndex((n) => n.place.id === (props.selectedId ?? hoveredId.value))
  const nextIdx = currentIdx === -1
    ? (delta > 0 ? 0 : list.length - 1)
    : (currentIdx + delta + list.length) % list.length
  emit('select', list[nextIdx].place)
}

function onNodeKeydown(e: KeyboardEvent, index: number): void {
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
    e.preventDefault()
    const next = nodes.value[(index + 1) % nodes.value.length]
    if (next) emit('select', next.place)
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
    e.preventDefault()
    const prev = nodes.value[(index - 1 + nodes.value.length) % nodes.value.length]
    if (prev) emit('select', prev.place)
  }
}

const stats = computed(() => {
  const cities = new Map<string, number>()
  const years = new Set<string>()
  let photos = 0
  for (const place of props.places) {
    const city = place.city.trim()
    if (city) cities.set(city, (cities.get(city) || 0) + 1)
    const year = place.visited_on.slice(0, 4)
    if (/^\d{4}$/.test(year)) years.add(year)
    photos += place.photo_count || 0
  }
  let topCity: { name: string; count: number } | null = null
  for (const [name, count] of cities) {
    if (!topCity || count > topCity.count) topCity = { name, count }
  }
  return {
    stops: props.places.length,
    cities: cities.size,
    years: years.size,
    photos,
    topCity,
  }
})

const nodes = computed(() => {
  const ordered = [...props.places].sort(
    (a, b) => a.visited_on.localeCompare(b.visited_on) || a.id - b.id,
  )
  const count = ordered.length
  return ordered.map((place, index) => {
    const x = count === 1 ? 500 : 90 + (index / (count - 1)) * 820
    const rawY = count === 1
      ? 144
      : 140 + Math.sin(index * 1.18 + 0.45) * 44 + ((place.id % 3) - 1) * 10
    const y = Math.round(Math.max(74, Math.min(206, rawY)))
    return {
      place,
      x: Math.round(x),
      y,
      xPct: (x / 10).toFixed(2),
      yPct: (y / 3).toFixed(2),
    }
  })
})

const routePath = computed(() => {
  const list = nodes.value
  if (!list.length) return ''
  if (list.length === 1) return 'M 140 176 Q 500 106 860 176'
  let d = `M ${list[0].x} ${list[0].y}`
  for (let i = 1; i < list.length; i++) {
    const prev = list[i - 1]
    const curr = list[i]
    const midX = Math.round((prev.x + curr.x) / 2)
    d += ` C ${midX} ${prev.y}, ${midX} ${curr.y}, ${curr.x} ${curr.y}`
  }
  return d
})

const areaPath = computed(() => {
  const list = nodes.value
  if (list.length < 2) return ''
  return `${routePath.value} L ${list[list.length - 1].x} 285 L ${list[0].x} 285 Z`
})

const activeNode = computed(() => {
  const target = hoveredId.value ?? props.selectedId
  return target == null ? null : nodes.value.find((item) => item.place.id === target) ?? null
})

const cityStories = computed(() => {
  const map = new Map<string, { city: string; stops: number; photos: number; latest: string; sample: string }>()
  for (const place of props.allPlaces) {
    const city = place.city.trim()
    if (!city) continue
    const existing = map.get(city)
    if (!existing) {
      map.set(city, {
        city,
        stops: 1,
        photos: place.photo_count || 0,
        latest: place.visited_on,
        sample: place.name,
      })
    } else {
      existing.stops += 1
      existing.photos += place.photo_count || 0
      if (place.visited_on > existing.latest) {
        existing.latest = place.visited_on
        existing.sample = place.name
      }
    }
  }
  return [...map.values()].sort((a, b) => b.latest.localeCompare(a.latest) || a.city.localeCompare(b.city, 'zh-CN'))
})

const stars = [
  [78, 52, 1.3], [210, 38, 1.1], [345, 64, 1.4], [480, 34, 1], [630, 56, 1.5],
  [775, 42, 1.2], [912, 68, 1.3], [154, 244, 1.1], [540, 254, 1.2], [848, 240, 1.1],
]
</script>

<template>
  <section class="atlas" aria-label="足迹航线星图">
    <header class="atlas-head">
      <div class="atlas-title">
        <span class="atlas-kicker">FOOTPRINT ATLAS</span>
        <h3>足迹航线</h3>
      </div>
      <div class="atlas-metrics" aria-label="足迹统计">
        <span>已打卡 <strong>{{ stats.stops }}</strong> 站</span>
        <span><strong>{{ stats.cities }}</strong> 座城市</span>
        <span v-if="stats.years"><strong>{{ stats.years }}</strong> 个年份</span>
        <span><strong>{{ stats.photos }}</strong> 张照片</span>
        <span v-if="stats.topCity">常去 <strong>{{ stats.topCity.name }}</strong>（{{ stats.topCity.count }}）</span>
        <span v-if="nodes.length > 1" class="atlas-zoom" role="group" aria-label="地图缩放">
          <button type="button" class="atlas-zoom-btn" :disabled="zoom <= 1" aria-label="缩小地图" @click="setZoom(zoom - 0.35)">−</button>
          <button type="button" class="atlas-zoom-btn" :disabled="zoom === 1" aria-label="重置缩放" @click="setZoom(1)">{{ zoom === 1 ? '1×' : `${zoom.toFixed(1)}×` }}</button>
          <button type="button" class="atlas-zoom-btn" :disabled="zoom >= 1.7" aria-label="放大地图" @click="setZoom(zoom + 0.35)">+</button>
        </span>
      </div>
    </header>

    <div v-if="nodes.length" class="atlas-stage" :class="{ 'is-dense': nodes.length > 7 }">
      <div class="atlas-canvas" :style="{ transform: `scale(${zoom})`, transformOrigin: zoomOrigin }">
      <svg class="atlas-svg" viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient :id="`r-${gid}`" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#55a88b" stop-opacity=".45" />
            <stop offset="50%" stop-color="#8be0c4" stop-opacity=".95" />
            <stop offset="100%" stop-color="#c9f5e6" stop-opacity=".75" />
          </linearGradient>
          <linearGradient :id="`a-${gid}`" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#8be0c4" stop-opacity=".22" />
            <stop offset="100%" stop-color="#8be0c4" stop-opacity="0" />
          </linearGradient>
        </defs>
        <g fill="#d8f5ea" opacity=".32">
          <circle v-for="([sx, sy, sr], idx) in stars" :key="idx" :cx="sx" :cy="sy" :r="sr" />
        </g>
        <line x1="60" y1="150" x2="940" y2="150" stroke="#8be0c4" stroke-opacity=".12" stroke-dasharray="4 8" />
        <path v-if="areaPath" :d="areaPath" :fill="`url(#a-${gid})`" />
        <path
          :d="routePath"
          fill="none"
          :stroke="`url(#r-${gid})`"
          stroke-width="2.5"
          stroke-linecap="round"
          :stroke-dasharray="nodes.length === 1 ? '6 7' : undefined"
        />
      </svg>

      <button
        v-for="(node, index) in nodes"
        :key="node.place.id"
        type="button"
        class="atlas-node"
        :class="{
          'is-active': node.place.id === selectedId,
          'is-edge': index === 0 || index === nodes.length - 1,
          'is-above': index % 2 === 1,
        }"
        :style="{ left: `${node.xPct}%`, top: `${node.yPct}%` }"
        :aria-label="`${node.place.name}（${node.place.city} · ${node.place.visited_on}）`"
        :aria-current="node.place.id === selectedId ? 'true' : undefined"
        :disabled="disabled"
        @click="emit('select', node.place)"
        @mouseenter="hoveredId = node.place.id"
        @mouseleave="hoveredId = null"
        @focus="hoveredId = node.place.id"
        @blur="hoveredId = null"
        @keydown="onNodeKeydown($event, index)"
      >
        <span class="atlas-dot" aria-hidden="true" />
        <span class="atlas-tag" aria-hidden="true">
          {{ nodes.length <= 4 ? node.place.name : node.place.city }}
        </span>
      </button>
      </div>
    </div>

    <div v-else class="atlas-empty">
      <p>{{ allPlaces.length ? '当前筛选下没有足迹坐标' : '点亮第一站后，这里会连成你们的航线' }}</p>
    </div>

    <div v-if="cityStories.length > 1" class="atlas-cities" role="group" aria-label="城市故事卡筛选">
      <button
        v-for="story in cityStories"
        :key="story.city"
        type="button"
        class="atlas-city-card"
        :class="{ 'is-active': activeCity === story.city }"
        :aria-pressed="activeCity === story.city"
        :disabled="disabled"
        @click="emit('filterCity', activeCity === story.city ? 'all' : story.city)"
      >
        <span class="atlas-city-head">
          <strong>{{ story.city }}</strong>
          <span>{{ story.stops }} 站 · {{ story.photos }} 图</span>
        </span>
        <span class="atlas-city-sample">{{ story.sample }} · {{ story.latest }}</span>
      </button>
    </div>

    <footer class="atlas-foot">
      <span v-if="activeNode">
        {{ activeNode.place.name }} · {{ activeNode.place.city }} · {{ activeNode.place.visited_on }}
      </span>
      <span v-else-if="nodes.length > 1">
        {{ nodes[0].place.visited_on }} — {{ nodes[nodes.length - 1].place.visited_on }}
      </span>
      <span v-else-if="nodes.length === 1">
        {{ nodes[0].place.visited_on }} · 第一枚航标
      </span>
      <span v-else>航线待点亮</span>
      <span class="atlas-hint">
        <template v-if="nodes.length > 1">
          <button type="button" class="atlas-step-btn" :disabled="disabled" @click="stepNode(-1)">← 上一站</button>
          <button type="button" class="atlas-step-btn" :disabled="disabled" @click="stepNode(1)">下一站 →</button>
        </template>
        <span v-else>{{ places.length !== allPlaces.length ? `筛选 ${places.length} / ${allPlaces.length} 站` : '点击星标打开那一站' }}</span>
      </span>
    </footer>
  </section>
</template>

<style scoped>
.atlas {
  margin-bottom: 18px;
  padding: 18px 20px 14px;
  border-radius: 16px;
  border: 1px solid rgba(190, 226, 210, 0.16);
  background: rgba(8, 20, 22, 0.72);
  backdrop-filter: blur(24px) saturate(1.4);
  box-shadow: 0 18px 42px rgba(2, 10, 12, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.14);
}
.atlas-head, .atlas-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.atlas-kicker { display: block; font-size: 12px; letter-spacing: .1em; color: #8be0c4; }
.atlas-title h3 { margin: 2px 0 0; font-size: 16px; font-weight: 500; color: #fff; }
.atlas-metrics { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 12px; color: #b9d0c4; }
.atlas-metrics span { padding: 4px 10px; border-radius: 999px; background: rgba(139, 224, 196, 0.08); border: 1px solid rgba(139, 224, 196, 0.16); }
.atlas-metrics strong { color: #eef5f0; font-weight: 600; }
.atlas-stage { position: relative; width: 100%; height: 192px; margin: 12px 0 6px; border-radius: 12px; background: radial-gradient(circle at 50% 45%, rgba(85, 168, 139, 0.12), rgba(4, 12, 14, 0.38)); border: 1px solid rgba(190, 226, 210, 0.1); overflow: hidden; }
.atlas-canvas { position: relative; width: 100%; height: 100%; transition: transform .25s ease; }
.atlas-zoom { display: inline-flex; align-items: center; gap: 4px; margin-left: 4px; }
.atlas-zoom-btn, .atlas-step-btn { padding: 2px 8px; border-radius: 999px; border: 1px solid rgba(190, 226, 210, 0.22); background: rgba(139, 224, 196, 0.08); color: #eef5f0; font-size: 12px; cursor: pointer; transition: background .15s ease, border-color .15s ease; }
.atlas-zoom-btn:hover:not(:disabled), .atlas-step-btn:hover:not(:disabled) { background: rgba(139, 224, 196, 0.2); border-color: #8be0c4; }
.atlas-zoom-btn:disabled, .atlas-step-btn:disabled { opacity: 0.4; cursor: default; }
.atlas-zoom-btn:focus-visible, .atlas-step-btn:focus-visible { outline: 2px solid #a0dfca; outline-offset: 2px; }
.atlas-svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.atlas-node { position: absolute; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 50%; background: transparent; transform: translate(-50%, -50%); display: grid; place-items: center; color: #eef5f0; z-index: 1; transition: transform .2s ease; }
.atlas-node:hover:not(:disabled), .atlas-node:focus-visible, .atlas-node.is-active { z-index: 3; transform: translate(-50%, -50%) scale(1.08); }
.atlas-node:focus-visible { outline: 2px solid #a0dfca; outline-offset: 2px; }
.atlas-dot { width: 11px; height: 11px; border-radius: 50%; background: #8be0c4; border: 2px solid #0b1b1c; box-shadow: 0 0 0 3px rgba(139, 224, 196, 0.22), 0 0 14px rgba(139, 224, 196, 0.65); transition: box-shadow .2s ease, background .2s ease; }
.atlas-node.is-active .atlas-dot { width: 13px; height: 13px; background: #fff; box-shadow: 0 0 0 5px rgba(139, 224, 196, 0.34), 0 0 20px #8be0c4; }
.atlas-tag { position: absolute; top: calc(100% - 6px); left: 50%; transform: translateX(-50%); padding: 2px 8px; border-radius: 999px; background: rgba(8, 20, 22, 0.88); border: 1px solid rgba(190, 226, 210, 0.22); font-size: 12px; line-height: 1.4; color: #eef5f0; white-space: nowrap; max-width: 116px; overflow: hidden; text-overflow: ellipsis; pointer-events: none; }
.atlas-node.is-above .atlas-tag { top: auto; bottom: calc(100% - 6px); }
.atlas-node.is-active .atlas-tag { border-color: #8be0c4; color: #fff; }
.atlas-stage.is-dense .atlas-node:not(.is-active):not(.is-edge) .atlas-tag { opacity: 0; }
.atlas-stage.is-dense .atlas-node:hover .atlas-tag, .atlas-stage.is-dense .atlas-node:focus-visible .atlas-tag { opacity: 1; }
.atlas-empty { padding: 30px 12px; text-align: center; color: #b9d0c4; font-size: 13px; }
.atlas-cities { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 8px; margin: 10px 0 8px; }
.atlas-city-card { display: flex; flex-direction: column; gap: 3px; padding: 8px 10px; border-radius: 10px; border: 1px solid rgba(190, 226, 210, 0.14); background: rgba(139, 224, 196, 0.05); color: #eef5f0; text-align: left; cursor: pointer; transition: border-color .18s ease, background .18s ease, transform .18s ease; }
.atlas-city-card:hover:not(:disabled) { border-color: rgba(139, 224, 196, 0.4); background: rgba(139, 224, 196, 0.12); transform: translateY(-1px); }
.atlas-city-card.is-active { border-color: #8be0c4; background: rgba(139, 224, 196, 0.18); box-shadow: 0 0 0 1px rgba(139, 224, 196, 0.25); }
.atlas-city-card:focus-visible { outline: 2px solid #a0dfca; outline-offset: 2px; }
.atlas-city-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 12px; color: #b9d0c4; }
.atlas-city-head strong { font-size: 13px; color: #fff; font-weight: 600; }
.atlas-city-sample { font-size: 12px; color: #9ad8c1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.atlas-foot { font-size: 12px; color: #b9d0c4; padding-top: 6px; border-top: 1px solid rgba(190, 226, 210, 0.12); }
.atlas-hint { color: #9ad8c1; }
@media (max-width: 640px) {
  .atlas { padding: 14px 14px 12px; }
  .atlas-stage { height: 168px; }
  .atlas-node:not(.is-active):not(.is-edge) .atlas-tag { opacity: 0; }
  .atlas-node:hover .atlas-tag, .atlas-node:focus-visible .atlas-tag { opacity: 1; }
}
</style>
