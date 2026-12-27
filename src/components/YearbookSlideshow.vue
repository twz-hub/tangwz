<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useButtonDialogFocus } from '@/composables/useButtonDialogFocus'
import {
  computeSlideshowProgress,
  extractSlideshowMonth,
  filterSlideshowEntries,
  groupSlideshowChapters,
  SLIDESHOW_EFFECT_LABELS,
  SLIDESHOW_SPEED_LABELS,
  SLIDESHOW_SPEED_MS,
  type SlideshowEffect,
  type SlideshowEntry,
  type SlideshowSpeed,
} from '@/lib/yearbook-slideshow'

export type {
  SlideshowChapter,
  SlideshowEffect,
  SlideshowEntry,
  SlideshowFilterOptions,
  SlideshowFrame,
  SlideshowProgress,
  SlideshowSpeed,
} from '@/lib/yearbook-slideshow'

const props = defineProps<{
  entries: SlideshowEntry[]
  opener?: HTMLElement
  initialIndex?: number
}>()

const emit = defineEmits<{
  close: []
}>()

const shellRef = ref<HTMLElement | null>(null)
useButtonDialogFocus(shellRef, props.opener)
const onlyWithPhotos = ref(false)
const activeMonth = ref<string>('all')
const speed = ref<SlideshowSpeed>('normal')
const effect = ref<SlideshowEffect>('kenburns')
const shuffleMode = ref(false)
const isFullscreen = ref(false)

const filteredEntries = computed(() =>
  filterSlideshowEntries(props.entries, {
    onlyWithPhotos: onlyWithPhotos.value,
    month: activeMonth.value === 'all' ? undefined : activeMonth.value,
  }),
)

const chapters = computed(() =>
  groupSlideshowChapters(
    filterSlideshowEntries(props.entries, {
      onlyWithPhotos: onlyWithPhotos.value,
    }),
  ),
)

const index = ref(
  Math.max(0, Math.min(props.initialIndex ?? 0, Math.max(0, props.entries.length - 1))),
)
const photoIndex = ref(0)
const playing = ref(false)
let timer: number | null = null

const current = computed(() => filteredEntries.value[index.value] ?? null)
const currentPhotos = computed(() =>
  (current.value?.images ?? []).filter((src) => Boolean(src && src.trim())),
)
const currentImage = computed(() => currentPhotos.value[photoIndex.value] ?? currentPhotos.value[0] ?? '')
const currentMonth = computed(() => (current.value ? extractSlideshowMonth(current.value.date) : ''))

const progress = computed(() => computeSlideshowProgress(index.value, filteredEntries.value.length))
const speedMs = computed(() => SLIDESHOW_SPEED_MS[speed.value])

const speedOrder: SlideshowSpeed[] = ['slow', 'normal', 'fast']
const effectOrder: SlideshowEffect[] = ['fade', 'slide', 'kenburns']

function clampIndex(): void {
  const len = filteredEntries.value.length
  if (len === 0) {
    index.value = 0
    photoIndex.value = 0
    return
  }
  if (index.value >= len) {
    index.value = len - 1
  } else if (index.value < 0) {
    index.value = 0
  }
  if (photoIndex.value >= currentPhotos.value.length) {
    photoIndex.value = 0
  }
}

watch([filteredEntries, onlyWithPhotos, activeMonth], () => {
  index.value = 0
  photoIndex.value = 0
  restartTimerIfPlaying()
})

watch(index, () => {
  photoIndex.value = 0
})

function prev(): void {
  const len = filteredEntries.value.length
  if (!len) return
  index.value = (index.value - 1 + len) % len
  photoIndex.value = 0
  restartTimerIfPlaying()
}

function next(): void {
  const len = filteredEntries.value.length
  if (!len) return
  if (shuffleMode.value && len > 1) {
    let nextIdx = Math.floor(Math.random() * len)
    if (nextIdx === index.value) nextIdx = (index.value + 1) % len
    index.value = nextIdx
  } else {
    index.value = (index.value + 1) % len
  }
  photoIndex.value = 0
  restartTimerIfPlaying()
}

function prevPhoto(): void {
  const count = currentPhotos.value.length
  if (count <= 1) return
  photoIndex.value = (photoIndex.value - 1 + count) % count
  restartTimerIfPlaying()
}

function nextPhoto(): void {
  const count = currentPhotos.value.length
  if (count <= 1) return
  photoIndex.value = (photoIndex.value + 1) % count
  restartTimerIfPlaying()
}

function selectPhoto(idx: number): void {
  if (idx < 0 || idx >= currentPhotos.value.length) return
  photoIndex.value = idx
  restartTimerIfPlaying()
}

function selectEntry(idx: number): void {
  if (idx < 0 || idx >= filteredEntries.value.length) return
  index.value = idx
  photoIndex.value = 0
  restartTimerIfPlaying()
}

function jumpToChapter(month: string): void {
  if (activeMonth.value !== 'all' && activeMonth.value !== month) {
    activeMonth.value = 'all'
  }
  const targetIdx = filteredEntries.value.findIndex(
    (entry) => extractSlideshowMonth(entry.date) === month,
  )
  if (targetIdx >= 0) {
    index.value = targetIdx
    photoIndex.value = 0
    restartTimerIfPlaying()
  }
}

function advanceAutoPlay(): void {
  const len = filteredEntries.value.length
  if (!len) return
  // 顺次播放当前回忆内的多张照片，再切换下一条回忆
  if (currentPhotos.value.length > 1 && photoIndex.value + 1 < currentPhotos.value.length) {
    photoIndex.value += 1
    return
  }
  if (shuffleMode.value && len > 1) {
    let nextIdx = Math.floor(Math.random() * len)
    if (nextIdx === index.value) nextIdx = (index.value + 1) % len
    index.value = nextIdx
  } else {
    index.value = (index.value + 1) % len
  }
  photoIndex.value = 0
}

function stopTimer(): void {
  if (timer !== null) {
    window.clearInterval(timer)
    timer = null
  }
}

function startTimer(): void {
  stopTimer()
  const hasMultipleFrames =
    filteredEntries.value.length > 1 || currentPhotos.value.length > 1
  if (!playing.value || !hasMultipleFrames) return
  timer = window.setInterval(advanceAutoPlay, speedMs.value)
}

function restartTimerIfPlaying(): void {
  if (playing.value) startTimer()
}

function togglePlay(): void {
  playing.value = !playing.value
}

function cycleSpeed(): void {
  const idx = speedOrder.indexOf(speed.value)
  speed.value = speedOrder[(idx + 1) % speedOrder.length]!
}

function cycleEffect(): void {
  const idx = effectOrder.indexOf(effect.value)
  effect.value = effectOrder[(idx + 1) % effectOrder.length]!
}

async function toggleFullscreen(): Promise<void> {
  try {
    if (!document.fullscreenElement) {
      await shellRef.value?.requestFullscreen?.()
      isFullscreen.value = Boolean(document.fullscreenElement)
    } else {
      await document.exitFullscreen?.()
      isFullscreen.value = false
    }
  } catch {
    // 浏览器或环境不支持时静默降级
  }
}

function onFullscreenChange(): void {
  isFullscreen.value = Boolean(document.fullscreenElement)
}

watch([playing, speed], startTimer)

function onKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey) return
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('close')
  } else if (event.key === 'ArrowLeft') {
    prev()
  } else if (event.key === 'ArrowRight') {
    next()
  } else if (event.key === 'ArrowUp') {
    if (currentPhotos.value.length > 1) {
      event.preventDefault()
      prevPhoto()
    }
  } else if (event.key === 'ArrowDown') {
    if (currentPhotos.value.length > 1) {
      event.preventDefault()
      nextPhoto()
    }
  } else if (event.key === ' ' && event.target === shellRef.value) {
    event.preventDefault()
    togglePlay()
  } else if (event.key === 'f' || event.key === 'F') {
    event.preventDefault()
    void toggleFullscreen()
  }
}

onMounted(() => {
  clampIndex()
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('fullscreenchange', onFullscreenChange)
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (!reduced && (filteredEntries.value.length > 1 || currentPhotos.value.length > 1)) {
    playing.value = true
  }
})

onUnmounted(() => {
  stopTimer()
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('fullscreenchange', onFullscreenChange)
})
</script>

<template>
  <div
    ref="shellRef"
    class="yb-slideshow"
    role="dialog"
    aria-modal="true"
    aria-label="年鉴幻灯片"
    tabindex="-1"
    @click.self="emit('close')"
  >
    <div class="yb-slide-shell">
      <div class="yb-slide-progress-track" aria-hidden="true">
        <div class="yb-slide-progress-fill" :style="{ width: `${progress.percentage}%` }" />
      </div>

      <header class="yb-slide-head">
        <div class="yb-slide-status">
          <span class="yb-slide-count">
            {{ filteredEntries.length ? `${index + 1} / ${filteredEntries.length}` : '0 / 0' }}
          </span>
          <span v-if="filteredEntries.length" class="yb-slide-pct">{{ progress.percentage }}%</span>
          <span v-if="currentPhotos.length > 1" class="yb-slide-subphoto-badge">
            照片 {{ photoIndex + 1 }}/{{ currentPhotos.length }}
          </span>
        </div>

        <div class="yb-slide-actions">
          <button
            v-if="filteredEntries.length > 1 || currentPhotos.length > 1"
            type="button"
            class="yb-slide-btn primary"
            @click="togglePlay"
          >
            {{ playing ? '暂停' : '自动播放' }}
          </button>
          <button
            type="button"
            class="yb-slide-btn"
            :aria-label="`切换播放速度，当前：${SLIDESHOW_SPEED_LABELS[speed]}`"
            @click="cycleSpeed"
          >
            {{ SLIDESHOW_SPEED_LABELS[speed] }}
          </button>
          <button
            type="button"
            class="yb-slide-btn"
            :aria-label="`切换过渡动效，当前：${SLIDESHOW_EFFECT_LABELS[effect]}`"
            @click="cycleEffect"
          >
            {{ SLIDESHOW_EFFECT_LABELS[effect] }}
          </button>
          <button
            v-if="filteredEntries.length > 1"
            type="button"
            class="yb-slide-btn"
            :class="{ active: shuffleMode }"
            :aria-pressed="shuffleMode"
            @click="shuffleMode = !shuffleMode"
          >
            {{ shuffleMode ? '乱序漫游' : '顺序播放' }}
          </button>
          <button
            type="button"
            class="yb-slide-btn"
            :class="{ active: onlyWithPhotos }"
            :aria-pressed="onlyWithPhotos"
            @click="onlyWithPhotos = !onlyWithPhotos"
          >
            只看有图
          </button>
          <button
            type="button"
            class="yb-slide-btn"
            :aria-label="isFullscreen ? '退出全屏' : '全屏放映'"
            @click="toggleFullscreen"
          >
            {{ isFullscreen ? '退出全屏' : '全屏' }}
          </button>
          <button
            type="button"
            class="yb-slide-btn"
            aria-label="关闭幻灯片"
            @click="emit('close')"
          >
            关闭
          </button>
        </div>
      </header>

      <nav v-if="chapters.length > 1" class="yb-slide-chapters" aria-label="月份章节跳转">
        <button
          v-for="ch in chapters"
          :key="ch.month"
          type="button"
          class="yb-chapter-chip"
          :class="{ active: currentMonth === ch.month }"
          @click="jumpToChapter(ch.month)"
        >
          <span>{{ ch.label }}</span>
          <small>{{ ch.count }}</small>
        </button>
      </nav>

      <div v-if="current" class="yb-slide-stage" :data-effect="effect">
        <button
          v-if="filteredEntries.length > 1"
          type="button"
          class="yb-slide-nav prev"
          aria-label="上一张"
          @click="prev"
        >
          ‹
        </button>

        <figure :key="`${current.id}-${photoIndex}`" class="yb-slide-card" :class="`effect-${effect}`">
          <div v-if="currentImage" class="yb-slide-media">
            <img
              :src="currentImage"
              :alt="current.title"
              class="yb-slide-img"
              :class="{ 'is-kenburns': effect === 'kenburns' && playing }"
              :style="{ '--kb-duration': `${speedMs}ms` }"
            />
            <div v-if="currentPhotos.length > 1" class="yb-subphoto-bar" role="group" aria-label="同回忆照片切换">
              <button
                type="button"
                class="yb-subphoto-arrow"
                aria-label="上一张子图"
                @click.stop="prevPhoto"
              >
                ‹
              </button>
              <button
                v-for="(src, pIdx) in currentPhotos"
                :key="`${current.id}-photo-${pIdx}`"
                type="button"
                class="yb-subphoto-thumb"
                :class="{ active: pIdx === photoIndex }"
                :aria-label="`查看照片 ${pIdx + 1}/${currentPhotos.length}`"
                @click.stop="selectPhoto(pIdx)"
              >
                <img :src="src" :alt="`缩略图 ${pIdx + 1}`" />
              </button>
              <button
                type="button"
                class="yb-subphoto-arrow"
                aria-label="下一张子图"
                @click.stop="nextPhoto"
              >
                ›
              </button>
            </div>
          </div>

          <figcaption class="yb-slide-caption">
            <div class="yb-slide-meta">
              <span>{{ current.date }}</span>
              <span v-if="current.sourceLabel"> · {{ current.sourceLabel }}</span>
              <span v-if="current.authorLabel"> · {{ current.authorLabel }}</span>
              <span v-if="current.mood"> · {{ current.mood }}</span>
              <span v-if="current.location"> · {{ current.location }}</span>
            </div>
            <h3>{{ current.title }}</h3>
            <p v-if="current.summary">{{ current.summary }}</p>
          </figcaption>
        </figure>

        <button
          v-if="filteredEntries.length > 1"
          type="button"
          class="yb-slide-nav next"
          aria-label="下一张"
          @click="next"
        >
          ›
        </button>
      </div>

      <div v-else class="yb-slide-empty" role="status">
        <p>当前筛选下没有可放映的回忆。</p>
        <button v-if="onlyWithPhotos" type="button" class="yb-slide-btn" @click="onlyWithPhotos = false">
          显示全部回忆
        </button>
      </div>

      <div v-if="filteredEntries.length > 1" class="yb-filmstrip" role="region" aria-label="胶片缩略图带">
        <button
          v-for="(item, i) in filteredEntries"
          :key="item.id"
          type="button"
          class="yb-film-item"
          :class="{ active: i === index }"
          :aria-label="`第 ${i + 1} 张：${item.title}`"
          @click="selectEntry(i)"
        >
          <img v-if="item.images?.[0]" :src="item.images[0]" :alt="item.title" class="yb-film-thumb" loading="lazy" />
          <span v-else class="yb-film-text">{{ item.title.slice(0, 6) }}</span>
          <small class="yb-film-idx">{{ String(i + 1).padStart(2, '0') }}</small>
        </button>
      </div>

      <div v-if="filteredEntries.length > 1" class="yb-slide-dots" role="tablist" aria-label="幻灯片页码">
        <button
          v-for="(item, i) in filteredEntries"
          :key="item.id"
          type="button"
          class="yb-slide-dot"
          :class="{ active: i === index }"
          :aria-label="`第 ${i + 1} 张`"
          @click="selectEntry(i)"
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
  background: rgba(6, 10, 22, 0.92);
  backdrop-filter: blur(20px);
  display: grid;
  place-items: center;
  padding: 18px;
}

.yb-slide-shell {
  width: min(980px, 100%);
  max-height: 94vh;
  display: grid;
  gap: 12px;
}

.yb-slide-progress-track {
  width: 100%;
  height: 3px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  overflow: hidden;
}

.yb-slide-progress-fill {
  height: 100%;
  background: linear-gradient(90deg, #6366f1, #ec4899);
  transition: width 0.35s ease;
}

.yb-slide-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  color: rgba(255, 255, 255, 0.85);
  font-size: 13px;
}

.yb-slide-status {
  display: flex;
  align-items: center;
  gap: 8px;
}

.yb-slide-pct,
.yb-slide-subphoto-badge {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11.5px;
  background: rgba(165, 180, 252, 0.16);
  color: #c7d2fe;
}

.yb-slide-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.yb-slide-btn {
  padding: 5px 11px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  font-size: 12px;
  cursor: pointer;
  transition: background-color 0.2s ease, border-color 0.2s ease;
}

.yb-slide-btn:hover {
  background: rgba(255, 255, 255, 0.16);
}

.yb-slide-btn.active,
.yb-slide-btn.primary {
  border-color: rgba(165, 180, 252, 0.55);
  background: rgba(99, 102, 241, 0.28);
}

.yb-slide-chapters {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.yb-chapter-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.05);
  color: rgba(255, 255, 255, 0.78);
  font-size: 11.5px;
  cursor: pointer;
}

.yb-chapter-chip.active {
  border-color: rgba(236, 72, 153, 0.5);
  background: rgba(236, 72, 153, 0.2);
  color: #fff;
}

.yb-chapter-chip small {
  opacity: 0.7;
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
  background: rgba(15, 23, 42, 0.76);
  display: grid;
  max-height: 70vh;
}

.yb-slide-card.effect-fade {
  animation: yb-fade-in 0.42s ease;
}

.yb-slide-card.effect-slide {
  animation: yb-slide-in 0.38s cubic-bezier(0.22, 1, 0.36, 1);
}

.yb-slide-media {
  position: relative;
  overflow: hidden;
  background: rgba(0, 0, 0, 0.42);
}

.yb-slide-img {
  width: 100%;
  max-height: 48vh;
  object-fit: contain;
  display: block;
}

.yb-slide-img.is-kenburns {
  animation: yb-kenburns var(--kb-duration, 4200ms) ease-out forwards;
}

.yb-subphoto-bar {
  position: absolute;
  bottom: 10px;
  left: 50%;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 8px;
  border-radius: 999px;
  background: rgba(8, 12, 24, 0.72);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.16);
}

.yb-subphoto-arrow {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 0;
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
  cursor: pointer;
  font-size: 14px;
  line-height: 1;
}

.yb-subphoto-thumb {
  width: 34px;
  height: 26px;
  padding: 0;
  border-radius: 6px;
  overflow: hidden;
  border: 1.5px solid transparent;
  background: transparent;
  cursor: pointer;
  opacity: 0.72;
}

.yb-subphoto-thumb.active {
  border-color: #a5b4fc;
  opacity: 1;
}

.yb-subphoto-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.yb-slide-caption {
  padding: 14px 20px;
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
  max-height: 110px;
  overflow-y: auto;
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

.yb-slide-empty {
  padding: 40px 20px;
  text-align: center;
  color: rgba(255, 255, 255, 0.75);
  display: grid;
  place-items: center;
  gap: 10px;
}

.yb-filmstrip {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding: 4px 2px;
  scrollbar-width: thin;
}

.yb-film-item {
  position: relative;
  flex: 0 0 68px;
  height: 46px;
  border-radius: 8px;
  overflow: hidden;
  border: 1.5px solid rgba(255, 255, 255, 0.14);
  background: rgba(15, 23, 42, 0.8);
  padding: 0;
  color: rgba(255, 255, 255, 0.82);
  cursor: pointer;
  display: grid;
  place-items: center;
}

.yb-film-item.active {
  border-color: #a5b4fc;
  box-shadow: 0 0 0 2px rgba(165, 180, 252, 0.25);
}

.yb-film-thumb {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.yb-film-text {
  font-size: 10.5px;
  padding: 2px 4px;
  text-align: center;
  line-height: 1.2;
}

.yb-film-idx {
  position: absolute;
  right: 4px;
  bottom: 2px;
  font-size: 9.5px;
  padding: 0 4px;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.6);
  color: #e0e7ff;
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

@keyframes yb-fade-in {
  from {
    opacity: 0.25;
  }
  to {
    opacity: 1;
  }
}

@keyframes yb-slide-in {
  from {
    opacity: 0.35;
    transform: translateX(18px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}

@keyframes yb-kenburns {
  from {
    transform: scale(1);
  }
  to {
    transform: scale(1.06);
  }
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
