<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps<{
  src: string
  alt: string
  label: string
}>()
const emit = defineEmits<{ open: [] }>()
const image = ref<HTMLImageElement | null>(null)
const phase = ref<'loading' | 'ready' | 'failed'>('loading')
const attempt = ref(0)
let disposed = false

const actionLabel = computed(() => {
  if (!props.src) return `${props.label}：照片地址不可用`
  if (phase.value === 'failed') return `${props.label}：照片加载失败，点击重试`
  if (phase.value === 'loading') return `${props.label}：照片加载中`
  return props.label
})

function isCurrentImage(target: EventTarget | null): target is HTMLImageElement {
  return !disposed && Boolean(target) && target === image.value
    && image.value?.getAttribute('data-photo-attempt') === String(attempt.value)
}

function onLoad(event: Event): void {
  if (!isCurrentImage(event.currentTarget)) return
  phase.value = event.currentTarget.naturalWidth > 0 && event.currentTarget.naturalHeight > 0
    ? 'ready'
    : 'failed'
}

function onError(event: Event): void {
  if (isCurrentImage(event.currentTarget)) phase.value = 'failed'
}

async function checkCachedImage(revision: number): Promise<void> {
  await nextTick()
  if (disposed || revision !== attempt.value || !isCurrentImage(image.value)) return
  if (image.value?.complete) {
    phase.value = image.value.naturalWidth > 0 && image.value.naturalHeight > 0
      ? 'ready'
      : 'failed'
  }
}

function restart(): void {
  if (disposed) return
  attempt.value++
  phase.value = props.src ? 'loading' : 'failed'
  if (props.src) void checkCachedImage(attempt.value)
}

function activate(): void {
  if (disposed) return
  if (phase.value === 'failed') {
    // Remount the original URL; do not append tracking or cache-busting parameters.
    if (props.src) restart()
  } else if (phase.value === 'ready') {
    emit('open')
  }
}

watch(() => props.src, restart, { immediate: true, flush: 'sync' })
onBeforeUnmount(() => {
  disposed = true
  attempt.value++
  image.value = null
})
</script>

<template>
  <button
    class="couple-photo"
    type="button"
    :class="`is-${phase}`"
    :aria-label="actionLabel"
    :aria-busy="phase === 'loading'"
    :aria-disabled="phase === 'loading' || !src"
    :aria-haspopup="phase === 'ready' ? 'dialog' : undefined"
    @click="activate"
  >
    <img
      v-if="src && phase !== 'failed'"
      :key="attempt"
      ref="image"
      :src="src"
      :alt="alt"
      :data-photo-attempt="attempt"
      loading="lazy"
      decoding="async"
      @load="onLoad"
      @error="onError"
    />
    <span v-if="phase !== 'ready'" class="photo-placeholder" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <circle cx="8" cy="9" r="1.5" />
        <path d="m4 18 5-5 3 3 4-6 5 7" />
      </svg>
      <span>{{ phase === 'loading' ? '照片加载中…' : src ? '照片加载失败' : '照片地址不可用' }}</span>
      <span v-if="phase === 'failed' && src" class="photo-retry">点击重试</span>
    </span>
    <slot v-else />
  </button>
</template>

<style scoped>
.couple-photo {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 44px;
  padding: 0;
  overflow: hidden;
  border: 0;
  border-radius: inherit;
  background: transparent;
  color: var(--text-normal, #e5e7eb);
  font: inherit;
  text-align: center;
  cursor: zoom-in;
}

.couple-photo.is-loading {
  cursor: progress;
}

.couple-photo.is-failed {
  cursor: pointer;
}

.couple-photo[aria-disabled='true'].is-failed {
  cursor: default;
}

.couple-photo img {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.couple-photo.is-loading img {
  opacity: 0;
}

.photo-placeholder {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 8px;
  background: rgb(12 15 24 / 0.6);
  color: var(--text-strong, #fff);
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.photo-placeholder svg {
  flex: none;
  width: 22px;
  height: 22px;
}

.photo-retry {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.couple-photo:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: -4px;
}

@media (hover: none) {
  .couple-photo:active {
    box-shadow: inset 0 0 0 2px currentColor;
  }
}

@media (forced-colors: active) {
  .photo-placeholder {
    color: ButtonText;
    background: ButtonFace;
  }

  .couple-photo {
    border: 1px solid ButtonText;
  }
}
</style>
