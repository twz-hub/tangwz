<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'

/**
 * 全站图片查看器：暗色蒙层 + 居中大图，ESC/点蒙层关闭，多图可左右切换。
 * 用法：<Lightbox v-if="lb" :images="lb.images" :index="lb.index" @close="lb = null" />
 */
const props = defineProps<{ images: string[]; index: number }>()
const emit = defineEmits<{ (e: 'close'): void }>()

const current = ref(0)
const closeButton = ref<HTMLButtonElement>()
const dialog = ref<HTMLDivElement>()
let previousFocus: HTMLElement | null = null
let previousOverflow = ''
let focusFrame: number | undefined

watch(
  () => [props.index, props.images.length] as const,
  ([index, length]) => {
    const requested = Number.isFinite(index) ? Math.trunc(index) : 0
    current.value = Math.max(0, Math.min(requested, length - 1))
  },
  { immediate: true },
)

function prev(): void {
  if (props.images.length < 2) return
  current.value = (current.value - 1 + props.images.length) % props.images.length
}

function next(): void {
  if (props.images.length < 2) return
  current.value = (current.value + 1) % props.images.length
}

function onKey(event: KeyboardEvent): void {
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
    const focusable = Array.from(dialog.value?.querySelectorAll<HTMLButtonElement>('button') ?? [])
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
  window.addEventListener('keydown', onKey)
  document.body.style.overflow = 'hidden'
  focusFrame = window.requestAnimationFrame(() => closeButton.value?.focus({ preventScroll: true }))
})
onUnmounted(() => {
  if (focusFrame !== undefined) window.cancelAnimationFrame(focusFrame)
  window.removeEventListener('keydown', onKey)
  document.body.style.overflow = previousOverflow
  if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
})
</script>

<template>
  <Teleport to="body">
    <Transition name="lb">
      <div ref="dialog" class="lightbox" role="dialog" aria-modal="true" aria-label="图片查看器" @click.self="emit('close')">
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
        <Transition name="lb-img" mode="out-in">
          <img
            v-if="images.length > 0"
            :key="current"
            class="lb-img"
            :src="images[current]"
            :alt="`图片 ${current + 1}`"
            @click="emit('close')"
          />
        </Transition>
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
        <span v-if="images.length > 1" class="lb-count" aria-live="polite">{{ current + 1 }} / {{ images.length }}</span>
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
}

.lb-img {
  max-width: 88vw;
  max-height: 84vh;
  max-height: 84dvh;
  object-fit: contain;
  border-radius: 14px;
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.6);
  cursor: zoom-out;
}

.lb-close,
.lb-nav {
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
  transition:
    background 0.2s,
    color 0.2s,
    transform 0.25s var(--ease-spring);
}

.lb-close:hover,
.lb-nav:hover {
  background: rgba(255, 255, 255, 0.16);
  color: var(--text-strong);
  transform: scale(1.08);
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

.lb-nav:hover {
  transform: translateY(-50%) scale(1.08);
}

.lb-count {
  position: absolute;
  bottom: calc(24px + env(safe-area-inset-bottom, 0px));
  left: 50%;
  transform: translateX(-50%);
  font-size: 13px;
  color: var(--text-dim);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.08em;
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
  transform: translateX(14px) scale(0.98);
}

.lb-img-leave-to {
  opacity: 0;
  transform: translateX(-10px) scale(0.985);
}
</style>
