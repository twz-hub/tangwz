<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

/**
 * 全站图片查看器：暗色蒙层 + 居中大图，ESC/点蒙层关闭，多图可左右切换。
 * 用法：<Lightbox v-if="lb" :images="lb.images" :index="lb.index" @close="lb = null" />
 */
export interface LightboxCaption {
  text?: string
  author?: string
  date?: string
}

const props = defineProps<{
  images: string[]
  index: number
  captions?: LightboxCaption[]
  thumbnails?: boolean
}>()
const emit = defineEmits<{ (e: 'close'): void }>()

const current = ref(0)
const closeButton = ref<HTMLButtonElement>()
const retryButton = ref<HTMLButtonElement>()
const dialog = ref<HTMLDivElement>()
const imageElement = ref<HTMLImageElement>()
const imageState = ref<'loading' | 'ready' | 'error'>('loading')
const imageAttempt = ref(0)
const imageRevision = ref(0)
const direction = ref(1)
const imageSource = computed(() => props.images[current.value] ?? '')
const currentCaption = computed(() => props.captions?.[current.value])
const hasCaption = computed(() => {
  const c = currentCaption.value
  return Boolean(c && (c.text || c.author || c.date))
})
let previousFocus: HTMLElement | null = null
let previousOverflow = ''
let previousPadding = ''
let background: HTMLElement | null = null
let previousInert = false
let focusFrame: number | undefined
let gesture: { pointerId: number; x: number; y: number; time: number } | undefined
let ignoreClickUntil = 0

watch(
  () => [props.index, props.images.length] as const,
  ([index, length]) => {
    const requested = Number.isFinite(index) ? Math.trunc(index) : 0
    current.value = Math.max(0, Math.min(requested, length - 1))
  },
  { immediate: true },
)

watch(() => [current.value, imageSource.value, imageAttempt.value], () => {
  if (imageSource.value && retryButton.value && document.activeElement === retryButton.value) {
    closeButton.value?.focus({ preventScroll: true })
  }
  imageState.value = imageSource.value ? 'loading' : 'error'
  imageRevision.value += 1
}, { immediate: true, flush: 'sync' })

function prev(): void {
  if (props.images.length < 2) return
  direction.value = -1
  current.value = (current.value - 1 + props.images.length) % props.images.length
}

function next(): void {
  if (props.images.length < 2) return
  direction.value = 1
  current.value = (current.value + 1) % props.images.length
}

function jumpTo(targetIndex: number): void {
  if (targetIndex === current.value || targetIndex < 0 || targetIndex >= props.images.length) return
  direction.value = targetIndex > current.value ? 1 : -1
  current.value = targetIndex
}

function onImageLoad(event: Event): void {
  if (event.target === imageElement.value &&
      imageElement.value?.dataset.imageRevision === String(imageRevision.value)) imageState.value = 'ready'
}

function onImageError(event: Event): void {
  if (event.target === imageElement.value &&
      imageElement.value?.dataset.imageRevision === String(imageRevision.value)) imageState.value = 'error'
}

function closeFromSurface(): void {
  if (performance.now() < ignoreClickUntil) return
  emit('close')
}

function onPointerDown(event: PointerEvent): void {
  if (event.pointerType !== 'touch' || props.images.length < 2) return
  if ((event.target as HTMLElement).closest('button')) return
  if (!event.isPrimary) {
    gesture = undefined
    ignoreClickUntil = performance.now() + 600
    return
  }
  gesture = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now() }
  const surface = event.currentTarget as HTMLElement
  try {
    surface.setPointerCapture(event.pointerId)
  } catch {
    // setPointerCapture 在指针 ID 无活跃指针时抛 NotFoundError，静默处理
  }
}

function onPointerUp(event: PointerEvent): void {
  if (!gesture || event.pointerId !== gesture.pointerId) return
  const dx = event.clientX - gesture.x
  const dy = event.clientY - gesture.y
  const elapsed = performance.now() - gesture.time
  gesture = undefined
  if (Math.hypot(dx, dy) < 12) return
  // 触摸滑动后的合成 click 不应立即关闭刚切换的图片。
  ignoreClickUntil = performance.now() + 600
  if (elapsed > 1200 || Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.3) return
  if (dx < 0) next()
  else prev()
}

function onPointerCancel(): void {
  gesture = undefined
  ignoreClickUntil = performance.now() + 600
}

function onKey(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey) return
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('close')
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    prev()
  } else if (event.key === 'ArrowRight') {
    event.preventDefault()
    next()
  } else if (event.key === 'Tab') {
    const focusable = Array.from(dialog.value?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])
    if (focusable.length === 0) return
    const first = focusable[0]!
    const last = focusable[focusable.length - 1]!
    if (!dialog.value?.contains(document.activeElement)) {
      event.preventDefault()
      const target = event.shiftKey ? last : first
      target.focus({ preventScroll: true })
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus({ preventScroll: true })
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus({ preventScroll: true })
    }
  }
}

onMounted(() => {
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  previousOverflow = document.body.style.overflow
  previousPadding = document.body.style.paddingRight
  const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth
  if (scrollbarWidth > 0) {
    document.body.style.paddingRight = `${parseFloat(getComputedStyle(document.body).paddingRight) + scrollbarWidth}px`
  }
  background = document.getElementById('app')
  if (background) {
    previousInert = background.inert
    background.inert = true
  }
  window.addEventListener('keydown', onKey)
  document.body.style.overflow = 'hidden'
  focusFrame = window.requestAnimationFrame(() => closeButton.value?.focus({ preventScroll: true }))
})
onUnmounted(() => {
  if (focusFrame !== undefined) window.cancelAnimationFrame(focusFrame)
  window.removeEventListener('keydown', onKey)
  document.body.style.overflow = previousOverflow
  document.body.style.paddingRight = previousPadding
  if (background) background.inert = previousInert
  if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
})
</script>

<template>
  <Teleport to="body">
    <Transition name="lb" appear>
      <div ref="dialog" class="lightbox" role="dialog" aria-modal="true" aria-label="图片查看器" @click.self="closeFromSurface">
        <button ref="closeButton" class="lb-close" type="button" aria-label="关闭" @click="emit('close')">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        <button
          v-if="images.length > 1"
          class="lb-nav is-prev"
          type="button"
          aria-label="上一张"
          @click="prev"
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <div
          class="lb-stage"
          :style="{ '--image-direction': direction }"
          :aria-busy="imageState === 'loading'"
          @pointerdown="onPointerDown"
          @pointerup="onPointerUp"
          @pointercancel="onPointerCancel"
          @click.self="closeFromSurface"
        >
          <Transition name="lb-img" mode="out-in">
            <img
              v-if="imageSource"
              :key="imageRevision"
              ref="imageElement"
              :data-image-revision="imageRevision"
              class="lb-img"
              :class="{ 'is-loading': imageState !== 'ready' }"
              :src="imageSource"
              :alt="`图片 ${current + 1}`"
              decoding="async"
              draggable="false"
              @load="onImageLoad"
              @error="onImageError"
              @click="closeFromSurface"
            />
          </Transition>
          <span v-if="imageState === 'loading'" class="lb-loading" role="status" aria-label="图片加载中"></span>
          <div v-else-if="imageState === 'error'" class="lb-error" role="status">
            <span>图片加载失败</span>
            <button ref="retryButton" type="button" class="lb-retry" aria-label="重新加载图片" title="重新加载图片" @click.stop="imageAttempt++">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
                <path d="M17.65 6.35A7.95 7.95 0 0012 4a8 8 0 108 8h-2a6 6 0 11-1.76-4.24L13 11h8V3l-3.35 3.35z" />
              </svg>
            </button>
          </div>
        </div>
        <button
          v-if="images.length > 1"
          class="lb-nav is-next"
          type="button"
          aria-label="下一张"
          @click="next"
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9 5l7 7-7 7" />
          </svg>
        </button>
        <div v-if="hasCaption || (thumbnails && images.length > 1) || images.length > 1" class="lb-footer" @click.stop>
          <div v-if="hasCaption" class="lb-caption">
            <p v-if="currentCaption?.author || currentCaption?.date" class="lb-caption-meta">
              <span v-if="currentCaption?.author">{{ currentCaption.author }}</span>
              <span v-if="currentCaption?.author && currentCaption?.date" aria-hidden="true">·</span>
              <span v-if="currentCaption?.date">{{ currentCaption.date }}</span>
            </p>
            <p v-if="currentCaption?.text" class="lb-caption-text">{{ currentCaption.text }}</p>
          </div>
          <div v-if="thumbnails && images.length > 1" class="lb-thumbs" role="tablist" aria-label="缩略图导航">
            <button
              v-for="(src, i) in images"
              :key="i"
              type="button"
              role="tab"
              class="lb-thumb"
              :class="{ 'is-active': i === current }"
              :aria-selected="i === current"
              :aria-label="`切换到第 ${i + 1} 张`"
              @click="jumpTo(i)"
            >
              <img :src="src" alt="" loading="lazy" />
            </button>
          </div>
          <span v-if="images.length > 1" class="lb-count" role="status" aria-live="polite" aria-atomic="true">第 {{ current + 1 }} 张，共 {{ images.length }} 张</span>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.lightbox {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: grid;
  place-items: center;
  background: rgba(2, 6, 23, 0.88);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  overscroll-behavior: contain;
}

.lb-stage {
  position: relative;
  width: min(88vw, 1440px);
  height: 84vh;
  height: 84dvh;
  display: grid;
  place-items: center;
  touch-action: pan-y pinch-zoom;
}

.lb-loading,
.lb-error {
  position: absolute;
  color: var(--text-normal);
}

.lb-loading {
  width: 30px;
  height: 30px;
  border: 2px solid rgba(255, 255, 255, 0.2);
  border-top-color: currentColor;
  border-radius: 50%;
  pointer-events: none;
  animation: lb-spin 0.8s linear infinite;
}

@keyframes lb-spin {
  to { transform: rotate(360deg); }
}

.lb-error {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 14px;
}

.lb-img {
  max-width: 100%;
  max-height: 100%;
  min-width: 0;
  min-height: 0;
  object-fit: contain;
  border-radius: 8px;
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.6);
  cursor: zoom-out;
}

.lb-img.is-loading {
  opacity: 0;
}

.lb-close,
.lb-nav,
.lb-retry {
  position: absolute;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.08);
  color: var(--text-normal);
  cursor: pointer;
  touch-action: manipulation;
  z-index: 2;
  transition:
    background 0.2s,
    color 0.2s,
    transform 0.25s var(--ease-spring);
}

.lb-close:focus-visible,
.lb-nav:focus-visible,
.lb-retry:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 2px;
}

.lb-retry {
  position: relative;
}

.lb-close {
  top: calc(22px + env(safe-area-inset-top, 0px));
  right: 26px;
}

.lb-nav {
  top: 50%;
  transform: translateY(-50%);
}

.lb-nav.is-prev {
  left: 22px;
}

.lb-nav.is-next {
  right: 22px;
}

.lb-footer {
  position: absolute;
  bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  max-width: min(90vw, 720px);
  z-index: 2;
}

.lb-caption {
  text-align: center;
  padding: 6px 14px;
  border-radius: 10px;
  background: rgba(2, 6, 23, 0.6);
  color: var(--text-normal);
  font-size: 13px;
  line-height: 1.45;
}

.lb-caption-meta {
  display: flex;
  justify-content: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-dim);
}

.lb-caption-text {
  margin-top: 2px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.lb-thumbs {
  display: flex;
  gap: 6px;
  max-width: 100%;
  overflow-x: auto;
  padding: 4px;
  scrollbar-width: none;
}

.lb-thumbs::-webkit-scrollbar {
  display: none;
}

.lb-thumb {
  flex: none;
  width: 40px;
  height: 40px;
  padding: 0;
  border-radius: 6px;
  border: 2px solid transparent;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.08);
  opacity: 0.55;
  cursor: pointer;
  transition: opacity 0.18s, border-color 0.18s;
}

.lb-thumb.is-active {
  opacity: 1;
  border-color: #f472b6;
}

.lb-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.lb-count {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.76);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0;
  pointer-events: none;
}

/* 进出过渡：蒙层淡入 + 图片轻微放大落定 */
.lb-enter-active,
.lb-leave-active {
  transition: opacity 0.22s ease;
}

.lb-enter-active .lb-img,
.lb-leave-active .lb-img {
  transition: transform 0.26s var(--ease-spring);
}

.lb-enter-from,
.lb-leave-to {
  opacity: 0;
}

.lb-enter-from .lb-img {
  transform: scale(0.94);
}

.lb-leave-to .lb-img {
  transform: scale(0.96);
}

/* 图片间切换：新图淡入轻移，方向感由 key 变化驱动 */
.lb-img-enter-active {
  transition:
    opacity 0.2s ease,
    transform 0.24s var(--ease-spring);
}

.lb-img-leave-active {
  transition:
    opacity 0.14s ease,
    transform 0.14s ease;
}

.lb-img-enter-from {
  opacity: 0;
  transform: translateX(calc(14px * var(--image-direction))) scale(0.98);
}

.lb-img-leave-to {
  opacity: 0;
  transform: translateX(calc(-10px * var(--image-direction))) scale(0.985);
}

@media (hover: hover) and (pointer: fine) {
  .lb-close:hover,
  .lb-nav:hover,
  .lb-retry:hover {
    background: rgba(255, 255, 255, 0.16);
    color: var(--text-strong);
    transform: scale(1.08);
  }

  .lb-nav:hover {
    transform: translateY(-50%) scale(1.08);
  }
}

.lb-close:active,
.lb-retry:active {
  transform: scale(0.94);
}

.lb-nav:active {
  transform: translateY(-50%) scale(0.94);
}

@media (max-width: 560px) {
  .lb-stage {
    width: calc(100% - 24px);
    height: calc(100dvh - 164px);
  }

  .lb-nav {
    top: auto;
    bottom: calc(20px + env(safe-area-inset-bottom, 0px));
    transform: none;
  }

  .lb-nav:active {
    transform: scale(0.94);
  }

  .lb-nav:hover {
    transform: none;
  }

  .lb-close {
    right: max(16px, env(safe-area-inset-right, 0px));
    top: calc(16px + env(safe-area-inset-top, 0px));
  }

  .lb-footer {
    bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  }
}

@media (prefers-reduced-motion: reduce) {
  .lb-loading {
    animation: none;
  }
}
</style>
