<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useButtonDialogFocus } from '@/composables/useButtonDialogFocus'
import type { TravelStorySlide } from '@/lib/travel-story'

const props = withDefaults(defineProps<{
  slides: TravelStorySlide[]
  opener?: HTMLElement
  title?: string
  initialIndex?: number
  intervalMs?: number
}>(), {
  title: '旅行故事',
  initialIndex: 0,
  intervalMs: 4500,
})

const emit = defineEmits<{ (e: 'close'): void }>()

const shell = ref<HTMLElement | null>(null)
useButtonDialogFocus(shell, props.opener)
const current = ref(0)
const playing = ref(false)
const progress = ref(0)
let timer: number | undefined
let rafId: number | undefined
let startedAt = 0

const activeSlide = computed(() => props.slides[current.value] ?? null)
const canNavigate = computed(() => props.slides.length > 1)

watch(
  () => [props.initialIndex, props.slides.length] as const,
  ([idx, len]) => {
    const safe = Number.isFinite(idx) ? Math.trunc(idx) : 0
    current.value = len > 0 ? Math.max(0, Math.min(safe, len - 1)) : 0
  },
  { immediate: true },
)

function clearTimers(): void {
  if (timer !== undefined) {
    window.clearTimeout(timer)
    timer = undefined
  }
  if (rafId !== undefined) {
    window.cancelAnimationFrame(rafId)
    rafId = undefined
  }
}

function scheduleNext(): void {
  clearTimers()
  progress.value = 0
  if (!playing.value || !canNavigate.value) return

  startedAt = performance.now()
  const tick = (now: number) => {
    if (!playing.value) return
    const elapsed = now - startedAt
    progress.value = Math.min(100, (elapsed / props.intervalMs) * 100)
    if (elapsed < props.intervalMs) {
      rafId = window.requestAnimationFrame(tick)
    }
  }
  rafId = window.requestAnimationFrame(tick)
  timer = window.setTimeout(() => {
    next()
  }, props.intervalMs)
}

function prev(): void {
  if (!canNavigate.value) return
  current.value = (current.value - 1 + props.slides.length) % props.slides.length
  if (playing.value) scheduleNext()
}

function next(): void {
  if (!canNavigate.value) return
  current.value = (current.value + 1) % props.slides.length
  if (playing.value) scheduleNext()
}

function togglePlay(): void {
  if (!canNavigate.value) return
  playing.value = !playing.value
  if (playing.value) scheduleNext()
  else {
    clearTimers()
    progress.value = 0
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey) return
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('close')
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    prev()
  } else if (event.key === 'ArrowRight') {
    event.preventDefault()
    next()
  } else if (event.key === ' ' && event.target === shell.value) {
    event.preventDefault()
    togglePlay()
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  clearTimers()
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div ref="shell" class="story-overlay" role="dialog" aria-modal="true" :aria-label="`${title} 故事模式`" tabindex="-1" @click.self="emit('close')">
    <header class="story-topbar glass">
      <div class="story-title-group">
        <strong>{{ title }}</strong>
        <span class="story-counter">{{ slides.length ? `${current + 1} / ${slides.length}` : '0 / 0' }}</span>
      </div>
      <div class="story-controls">
        <button v-if="canNavigate" type="button" class="story-btn" :aria-pressed="playing" @click="togglePlay">
          {{ playing ? '暂停播放' : '自动播放' }}
        </button>
        <button type="button" class="story-btn" aria-label="关闭故事模式" @click="emit('close')">关闭</button>
      </div>
      <div v-if="canNavigate" class="story-progress-track" aria-hidden="true">
        <span class="story-progress-fill" :style="{ width: `${playing ? progress : ((current + 1) / slides.length) * 100}%` }" />
      </div>
    </header>

    <main class="story-stage">
      <button v-if="canNavigate" type="button" class="story-nav glass" aria-label="上一张" @click="prev">‹</button>
      <figure v-if="activeSlide" class="story-figure">
        <img :key="activeSlide.id" :src="activeSlide.dataUrl" :alt="activeSlide.caption || activeSlide.placeName" />
      </figure>
      <button v-if="canNavigate" type="button" class="story-nav glass" aria-label="下一张" @click="next">›</button>
    </main>

    <footer v-if="activeSlide" class="story-meta glass">
      <div class="story-meta-badges">
        <span class="story-badge">第 {{ activeSlide.stationIndex }} 站</span>
        <time>{{ activeSlide.visitedOn }}</time>
        <span>{{ activeSlide.city }}</span>
        <strong>{{ activeSlide.placeName }}</strong>
      </div>
      <p v-if="activeSlide.caption" class="story-caption">{{ activeSlide.caption }}</p>
    </footer>
  </div>
</template>

<style scoped>
.story-overlay {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: grid;
  grid-template-rows: auto 1fr auto;
  gap: 16px;
  padding: 20px;
  background: rgba(7, 10, 18, 0.88);
  backdrop-filter: blur(24px) saturate(1.4);
  color: #f8fafc;
}
.story-topbar {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 18px;
  border-radius: 16px;
  overflow: hidden;
}
.story-title-group {
  display: flex;
  align-items: baseline;
  gap: 12px;
}
.story-counter {
  font-size: 0.85rem;
  color: rgba(248, 250, 252, 0.72);
  font-variant-numeric: tabular-nums;
}
.story-controls {
  display: flex;
  align-items: center;
  gap: 8px;
}
.story-btn {
  padding: 6px 14px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.08);
  color: inherit;
  font-size: 0.85rem;
  cursor: pointer;
  transition: background 0.2s ease, border-color 0.2s ease;
}
.story-btn:hover {
  background: rgba(255, 255, 255, 0.16);
  border-color: rgba(255, 255, 255, 0.3);
}
.story-progress-track {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  background: rgba(255, 255, 255, 0.1);
}
.story-progress-fill {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #6366f1, #ec4899);
  transition: width 0.12s linear;
}
.story-stage {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 16px;
  min-height: 0;
}
.story-figure {
  margin: 0;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 0;
}
.story-figure img {
  max-width: 100%;
  max-height: calc(100vh - 210px);
  object-fit: contain;
  border-radius: 14px;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
}
.story-nav {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 1.5rem;
  line-height: 1;
  color: inherit;
  cursor: pointer;
}
.story-meta {
  padding: 14px 18px;
  border-radius: 16px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.story-meta-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  font-size: 0.9rem;
}
.story-badge {
  padding: 2px 10px;
  border-radius: 999px;
  background: rgba(99, 102, 241, 0.28);
  border: 1px solid rgba(129, 140, 248, 0.45);
  font-size: 0.78rem;
}
.story-caption {
  margin: 0;
  color: rgba(248, 250, 252, 0.86);
  font-size: 0.95rem;
  line-height: 1.5;
}
@media (max-width: 640px) {
  .story-overlay { padding: 12px; gap: 10px; }
  .story-stage { grid-template-columns: 1fr; position: relative; }
  .story-nav { position: absolute; top: 50%; transform: translateY(-50%); z-index: 2; }
  .story-nav:first-of-type { left: 8px; }
  .story-nav:last-of-type { right: 8px; }
}
</style>
