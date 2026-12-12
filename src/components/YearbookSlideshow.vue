<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

export interface SlideshowEntry {
  id: string
  title: string
  date: string
  authorLabel?: string
  summary?: string
  images?: string[]
}

const props = defineProps<{
  entries: SlideshowEntry[]
  initialIndex?: number
}>()

const emit = defineEmits<{
  close: []
}>()

const index = ref(Math.max(0, Math.min(props.initialIndex ?? 0, Math.max(0, props.entries.length - 1))))
const playing = ref(false)
let timer: number | null = null

const current = computed(() => props.entries[index.value] ?? null)
const currentImage = computed(() => current.value?.images?.[0] ?? '')

function prev(): void {
  if (!props.entries.length) return
  index.value = (index.value - 1 + props.entries.length) % props.entries.length
}

function next(): void {
  if (!props.entries.length) return
  index.value = (index.value + 1) % props.entries.length
}

function stopTimer(): void {
  if (timer !== null) {
    window.clearInterval(timer)
    timer = null
  }
}

function startTimer(): void {
  stopTimer()
  if (!playing.value || props.entries.length <= 1) return
  timer = window.setInterval(next, 4200)
}

function togglePlay(): void {
  playing.value = !playing.value
}

watch(playing, startTimer)

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    emit('close')
  } else if (event.key === 'ArrowLeft') {
    prev()
  } else if (event.key === 'ArrowRight') {
    next()
  } else if (event.key === ' ') {
    event.preventDefault()
    togglePlay()
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (!reduced && props.entries.length > 1) {
    playing.value = true
  }
})

onUnmounted(() => {
  stopTimer()
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div class="yb-slideshow" role="dialog" aria-modal="true" aria-label="年鉴幻灯片" @click.self="emit('close')">
    <div class="yb-slide-shell">
      <header class="yb-slide-head">
        <span class="yb-slide-count">{{ entries.length ? `${index + 1} / ${entries.length}` : '0 / 0' }}</span>
        <div class="yb-slide-actions">
          <button v-if="entries.length > 1" type="button" class="yb-slide-btn" @click="togglePlay">
            {{ playing ? '暂停' : '自动播放' }}
          </button>
          <button type="button" class="yb-slide-btn" aria-label="关闭幻灯片" @click="emit('close')">关闭</button>
        </div>
      </header>

      <div v-if="current" class="yb-slide-stage">
        <button v-if="entries.length > 1" type="button" class="yb-slide-nav prev" aria-label="上一张" @click="prev">‹</button>

        <figure class="yb-slide-card">
          <img v-if="currentImage" :src="currentImage" :alt="current.title" class="yb-slide-img" />
          <figcaption class="yb-slide-caption">
            <div class="yb-slide-meta">
              <span>{{ current.date }}</span>
              <span v-if="current.authorLabel"> · {{ current.authorLabel }}</span>
            </div>
            <h3>{{ current.title }}</h3>
            <p v-if="current.summary">{{ current.summary }}</p>
          </figcaption>
        </figure>

        <button v-if="entries.length > 1" type="button" class="yb-slide-nav next" aria-label="下一张" @click="next">›</button>
      </div>

      <div v-if="entries.length > 1" class="yb-slide-dots" role="tablist" aria-label="幻灯片页码">
        <button
          v-for="(item, i) in entries"
          :key="item.id"
          type="button"
          class="yb-slide-dot"
          :class="{ active: i === index }"
          :aria-label="`第 ${i + 1} 张`"
          @click="index = i"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.yb-slideshow {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: rgba(6, 10, 22, 0.9);
  backdrop-filter: blur(18px);
  display: grid;
  place-items: center;
  padding: 20px;
}

.yb-slide-shell {
  width: min(920px, 100%);
  max-height: 92vh;
  display: grid;
  gap: 14px;
}

.yb-slide-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  color: rgba(255, 255, 255, 0.8);
  font-size: 13px;
}

.yb-slide-actions {
  display: flex;
  gap: 8px;
}

.yb-slide-btn {
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  font-size: 12.5px;
  cursor: pointer;
}

.yb-slide-stage {
  position: relative;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
}

.yb-slide-card {
  margin: 0;
  border-radius: 18px;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(15, 23, 42, 0.72);
  display: grid;
  max-height: 76vh;
}

.yb-slide-img {
  width: 100%;
  max-height: 52vh;
  object-fit: contain;
  background: rgba(0, 0, 0, 0.35);
}

.yb-slide-caption {
  padding: 16px 20px;
  display: grid;
  gap: 6px;
}

.yb-slide-meta {
  font-size: 12px;
  color: #a5b4fc;
}

.yb-slide-caption h3 {
  margin: 0;
  font-size: 18px;
  color: #fff;
}

.yb-slide-caption p {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.65;
  color: rgba(255, 255, 255, 0.78);
}

.yb-slide-nav {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  font-size: 22px;
  cursor: pointer;
}

.yb-slide-dots {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 6px;
}

.yb-slide-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  border: 0;
  padding: 0;
  background: rgba(255, 255, 255, 0.28);
  cursor: pointer;
}

.yb-slide-dot.active {
  background: #a5b4fc;
  transform: scale(1.25);
}

@media (max-width: 640px) {
  .yb-slide-stage {
    grid-template-columns: minmax(0, 1fr);
  }
  .yb-slide-nav {
    display: none;
  }
}
</style>
