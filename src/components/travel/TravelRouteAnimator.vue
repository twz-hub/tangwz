<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import type { PlaceSummary, Trip } from '@/lib/couple-travel'
import {
  buildRouteStopNodes,
  buildRouteStoryCards,
  buildRouteSvgPath,
  interpolateRoutePoint,
  type RouteAnimationMode,
  type RouteAnimationStop,
} from '@/lib/travel-route-animation'

const props = withDefaults(defineProps<{
  places: PlaceSummary[]
  trip?: Trip | null
}>(), {
  trip: null,
})

const uid = useId()
const mode = ref<RouteAnimationMode>('places')
const playing = ref(false)
const speed = ref<1 | 2>(1)
const progressPct = ref(0)
const reducedMotion = ref(false)

let rafId: number | null = null
let lastFrameAt = 0
let mediaQuery: MediaQueryList | null = null

const hasTripRoute = computed(() => Boolean(props.trip && props.trip.itinerary.length > 0))
const hasPlacesRoute = computed(() => props.places.length > 0)

watch(
  () => [hasTripRoute.value, hasPlacesRoute.value, props.trip?.id] as const,
  ([canTrip, canPlaces]) => {
    stopAnimation()
    if (mode.value === 'itinerary' && !canTrip) {
      mode.value = 'places'
    } else if (mode.value === 'places' && !canPlaces && canTrip) {
      mode.value = 'itinerary'
    }
    progressPct.value = reducedMotion.value ? 100 : 0
  },
  { immediate: true },
)

const stops = computed<RouteAnimationStop[]>(() => {
  if (mode.value === 'itinerary' && props.trip) {
    return buildRouteStopNodes(props.trip.itinerary, 'itinerary')
  }
  return buildRouteStopNodes(props.places, 'places')
})

const routePath = computed(() => buildRouteSvgPath(stops.value))
const normalizedProgress = computed(() => Math.min(1, Math.max(0, progressPct.value / 100)))
const interpolated = computed(() => interpolateRoutePoint(stops.value, normalizedProgress.value))
const activeStop = computed(() => interpolated.value.currentStop)
const activeIndex = computed(() => interpolated.value.activeIndex)
const storyCards = computed(() => buildRouteStoryCards(stops.value, props.places, props.trip))
const dashOffset = computed(() => Number((100 - Math.min(100, Math.max(0, progressPct.value))).toFixed(2)))

const stars = [
  [64, 34, 1.2], [178, 28, 1], [312, 42, 1.3], [446, 26, 1.1],
  [588, 38, 1.4], [724, 32, 1.1], [126, 192, 1.1], [668, 196, 1.2],
] as const

function updateMediaMotion(): void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
  mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  reducedMotion.value = mediaQuery.matches
}

function onMotionChange(event: MediaQueryListEvent): void {
  reducedMotion.value = event.matches
  if (reducedMotion.value && playing.value) {
    stopAnimation()
    progressPct.value = 100
  }
}

function stopAnimation(): void {
  playing.value = false
  if (rafId !== null && typeof window !== 'undefined') {
    window.cancelAnimationFrame(rafId)
    rafId = null
  }
}

function tick(now: number): void {
  if (!playing.value) return
  const dt = Math.max(0, now - lastFrameAt)
  lastFrameAt = now
  const durationMs = Math.max(2800, stops.value.length * 1400) / speed.value
  const next = progressPct.value + (dt / durationMs) * 100
  if (next >= 100) {
    progressPct.value = 100
    stopAnimation()
    return
  }
  progressPct.value = Number(next.toFixed(2))
  rafId = window.requestAnimationFrame(tick)
}

function togglePlay(): void {
  if (stops.value.length <= 1) {
    progressPct.value = stops.value.length === 1 ? 100 : 0
    return
  }
  if (playing.value) {
    stopAnimation()
    return
  }
  if (reducedMotion.value) {
    if (progressPct.value >= 100) {
      progressPct.value = 0
    } else {
      stepStop(1)
    }
    return
  }
  if (progressPct.value >= 100) {
    progressPct.value = 0
  }
  playing.value = true
  lastFrameAt = performance.now()
  rafId = window.requestAnimationFrame(tick)
}

function toggleSpeed(): void {
  speed.value = speed.value === 1 ? 2 : 1
}

function jumpToStop(index: number): void {
  const list = stops.value
  if (!list.length) return
  stopAnimation()
  const clamped = Math.min(list.length - 1, Math.max(0, index))
  progressPct.value = Number((list[clamped].progress * 100).toFixed(2))
}

function stepStop(delta: number): void {
  const list = stops.value
  if (!list.length) return
  const baseIdx = activeIndex.value < 0 ? 0 : activeIndex.value
  const nextIdx = Math.min(list.length - 1, Math.max(0, baseIdx + delta))
  jumpToStop(nextIdx)
}

function switchMode(next: RouteAnimationMode): void {
  if (mode.value === next) return
  stopAnimation()
  mode.value = next
  progressPct.value = reducedMotion.value ? 100 : 0
}

function onRangeInput(event: Event): void {
  stopAnimation()
  const target = event.target as HTMLInputElement | null
  const val = Number(target?.value ?? 0)
  progressPct.value = Number.isFinite(val) ? Math.min(100, Math.max(0, val)) : 0
}

onMounted(() => {
  updateMediaMotion()
  mediaQuery?.addEventListener?.('change', onMotionChange)
  if (reducedMotion.value && stops.value.length > 0) {
    progressPct.value = 100
  }
})

onBeforeUnmount(() => {
  stopAnimation()
  mediaQuery?.removeEventListener?.('change', onMotionChange)
})
</script>

<template>
  <section class="tra-card" aria-label="旅行路线动画">
    <header class="tra-head">
      <div>
        <span class="tra-kicker">ROUTE ANIMATOR</span>
        <h3>{{ mode === 'itinerary' && trip ? `${trip.title} · 行程路线动画` : '足迹航线动画' }}</h3>
      </div>
      <div v-if="hasTripRoute && hasPlacesRoute" class="tra-modes" role="group" aria-label="动画路线模式">
        <button
          type="button"
          class="tra-btn"
          :class="{ 'is-active': mode === 'places' }"
          :aria-pressed="mode === 'places'"
          @click="switchMode('places')"
        >
          足迹航线
        </button>
        <button
          type="button"
          class="tra-btn"
          :class="{ 'is-active': mode === 'itinerary' }"
          :aria-pressed="mode === 'itinerary'"
          @click="switchMode('itinerary')"
        >
          当前行程路线
        </button>
      </div>
    </header>

    <div v-if="stops.length" class="tra-stage">
      <svg class="tra-svg" viewBox="0 0 800 220" role="img" aria-label="旅行路线轨迹画布">
        <defs>
          <linearGradient :id="`tra-line-${uid}`" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#55a88b" />
            <stop offset="55%" stop-color="#8be0c4" />
            <stop offset="100%" stop-color="#d7faec" />
          </linearGradient>
          <radialGradient :id="`tra-cursor-${uid}`" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#ffffff" stop-opacity="1" />
            <stop offset="45%" stop-color="#8be0c4" stop-opacity="0.85" />
            <stop offset="100%" stop-color="#8be0c4" stop-opacity="0" />
          </radialGradient>
        </defs>

        <g class="tra-grid" aria-hidden="true">
          <line x1="48" y1="64" x2="752" y2="64" />
          <line x1="48" y1="112" x2="752" y2="112" />
          <line x1="48" y1="160" x2="752" y2="160" />
          <circle v-for="([sx, sy, sr], idx) in stars" :key="idx" :cx="sx" :cy="sy" :r="sr" />
        </g>

        <path
          v-if="routePath"
          :d="routePath"
          class="tra-track-bg"
          pathLength="100"
        />
        <path
          v-if="routePath"
          :d="routePath"
          class="tra-track-fg"
          :stroke="`url(#tra-line-${uid})`"
          pathLength="100"
          stroke-dasharray="100"
          :stroke-dashoffset="dashOffset"
        />

        <g
          v-for="(stop, idx) in stops"
          :key="stop.id"
          class="tra-stop"
          :class="{ 'is-passed': stop.progress <= normalizedProgress + 0.001, 'is-current': idx === activeIndex }"
          role="button"
          tabindex="0"
          :aria-label="`第 ${idx + 1} 站：${stop.label}（${stop.date}）`"
          @click="jumpToStop(idx)"
          @keydown.enter.prevent="jumpToStop(idx)"
          @keydown.space.prevent="jumpToStop(idx)"
        >
          <circle :cx="stop.x" :cy="stop.y" :r="idx === activeIndex ? 6.5 : 4.5" class="tra-dot" />
          <text
            :x="stop.x"
            :y="idx % 2 === 0 ? stop.y + 20 : stop.y - 12"
            text-anchor="middle"
            class="tra-label"
          >
            {{ stop.label }}
          </text>
        </g>

        <g v-if="activeStop" class="tra-cursor" aria-hidden="true">
          <circle :cx="interpolated.x" :cy="interpolated.y" r="14" :fill="`url(#tra-cursor-${uid})`" />
          <circle :cx="interpolated.x" :cy="interpolated.y" r="4.5" fill="#ffffff" />
        </g>
      </svg>
    </div>

    <p v-else class="tra-empty">记录足迹或行程安排后，可在此回放你们的路线轨迹。</p>

    <div v-if="storyCards.length" class="tra-story-cards" aria-label="城市故事线">
      <button
        v-for="card in storyCards"
        :key="card.index"
        type="button"
        class="tra-story-card"
        :class="{ active: card.index === activeIndex }"
        :aria-expanded="card.index === activeIndex"
        @click="jumpToStop(card.index)"
      >
        <div class="tra-story-head">
          <strong>{{ card.index + 1 }}. {{ card.title }}</strong>
          <span>{{ card.date }}</span>
        </div>
        <div v-if="card.index === activeIndex" class="tra-story-body">
          <p>{{ card.highlight }}</p>
          <p class="tra-story-meta">照片 {{ card.photoCount }} 张 · {{ card.budgetSummary }}</p>
        </div>
      </button>
    </div>

    <div v-if="stops.length" class="tra-controls">
      <div class="tra-btn-row">
        <button
          type="button"
          class="tra-btn tra-primary"
          :disabled="stops.length <= 1"
          :aria-pressed="playing"
          @click="togglePlay"
        >
          {{ playing ? '暂停' : progressPct >= 100 ? '重播' : '播放' }}
        </button>
        <button
          type="button"
          class="tra-btn"
          :disabled="stops.length <= 1"
          :aria-label="`切换倍速，当前 ${speed}x`"
          @click="toggleSpeed"
        >
          {{ speed }}x
        </button>
        <button
          type="button"
          class="tra-btn"
          :disabled="activeIndex <= 0"
          @click="stepStop(-1)"
        >
          ← 上一站
        </button>
        <button
          type="button"
          class="tra-btn"
          :disabled="activeIndex >= stops.length - 1"
          @click="stepStop(1)"
        >
          下一站 →
        </button>
      </div>

      <label class="tra-slider-wrap">
        <span class="tra-slider-text">进度 {{ Math.round(progressPct) }}%</span>
        <input
          type="range"
          min="0"
          max="100"
          step="1"
          :value="Math.round(progressPct)"
          :disabled="stops.length <= 1"
          aria-label="路线动画进度"
          @input="onRangeInput"
        />
      </label>
    </div>

    <footer v-if="activeStop" class="tra-detail" aria-live="polite">
      <div class="tra-detail-top">
        <span class="tra-badge">第 {{ activeIndex + 1 }} / {{ stops.length }} 站</span>
        <strong>{{ activeStop.label }}</strong>
        <time v-if="activeStop.date">{{ activeStop.date }}</time>
      </div>
      <p class="tra-detail-sub">{{ activeStop.subLabel }}</p>
    </footer>
  </section>
</template>

<style scoped>
.tra-card {
  margin: 14px 0;
  padding: 16px 18px;
  border-radius: 16px;
  border: 1px solid rgba(190, 226, 210, 0.16);
  background: rgba(8, 20, 22, 0.72);
  backdrop-filter: blur(22px) saturate(1.35);
  color: #eef5f0;
}
.tra-head, .tra-controls, .tra-btn-row, .tra-detail-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.tra-kicker {
  display: block;
  font-size: 11px;
  letter-spacing: 0.1em;
  color: #8be0c4;
}
.tra-head h3 {
  margin: 2px 0 0;
  font-size: 15px;
  font-weight: 600;
}
.tra-modes { display: flex; gap: 6px; }
.tra-stage {
  margin: 12px 0;
  border-radius: 12px;
  border: 1px solid rgba(190, 226, 210, 0.12);
  background: radial-gradient(circle at 50% 45%, rgba(85, 168, 139, 0.14), rgba(4, 12, 14, 0.45));
  overflow: hidden;
}
.tra-svg { display: block; width: 100%; height: auto; }
.tra-grid line { stroke: rgba(139, 224, 196, 0.1); stroke-dasharray: 4 8; }
.tra-grid circle { fill: rgba(216, 245, 234, 0.32); }
.tra-track-bg, .tra-track-fg { fill: none; stroke-linecap: round; }
.tra-track-bg { stroke: rgba(139, 224, 196, 0.18); stroke-width: 2; stroke-dasharray: 4 6; }
.tra-track-fg { stroke-width: 3; transition: stroke-dashoffset 0.08s linear; }
.tra-stop { cursor: pointer; outline: none; }
.tra-dot { fill: #23473e; stroke: rgba(139, 224, 196, 0.55); stroke-width: 1.8; transition: fill 0.2s, r 0.2s; }
.tra-stop.is-passed .tra-dot { fill: #8be0c4; stroke: #0b1b1c; }
.tra-stop.is-current .tra-dot { fill: #fff; stroke: #8be0c4; stroke-width: 2.4; }
.tra-label { fill: rgba(238, 245, 240, 0.78); font-size: 11px; pointer-events: none; }
.tra-stop.is-current .tra-label { fill: #fff; font-weight: 600; }
.tra-stop:focus-visible .tra-dot { stroke: #fff; stroke-width: 3; }
.tra-stop:focus-visible .tra-label { fill: #fff; font-weight: 600; }
.tra-btn {
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid rgba(190, 226, 210, 0.22);
  background: rgba(139, 224, 196, 0.08);
  color: #eef5f0;
  font-size: 12px;
  cursor: pointer;
}
.tra-btn.is-active, .tra-primary {
  border-color: #8be0c4;
  background: rgba(139, 224, 196, 0.22);
  color: #fff;
}
.tra-btn:disabled { opacity: 0.42; cursor: default; }
.tra-slider-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 180px;
  font-size: 12px;
  color: #b9d0c4;
}
.tra-slider-wrap input { flex: 1; accent-color: #8be0c4; cursor: pointer; }
.tra-slider-text { white-space: nowrap; font-variant-numeric: tabular-nums; }
.tra-detail {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(190, 226, 210, 0.14);
  background: rgba(139, 224, 196, 0.06);
}
.tra-detail-top { justify-content: flex-start; font-size: 13px; }
.tra-detail-top time { margin-left: auto; font-size: 12px; color: #9ad8c1; }
.tra-badge {
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(139, 224, 196, 0.18);
  color: #c9f5e6;
  font-size: 11px;
}
.tra-detail-sub, .tra-empty {
  margin: 4px 0 0;
  font-size: 12px;
  color: #b9d0c4;
}
</style>
