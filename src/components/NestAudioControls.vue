<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  createNestAudioController,
  type NestAudioEnvironment,
  type NestAudioState,
  type NestCatSound,
} from '../nest/nest-audio'

const props = withDefaults(defineProps<{
  visible?: boolean
  paused?: boolean
  environment?: NestAudioEnvironment
}>(), {
  visible: true,
  paused: false,
  environment: 'room',
})

const controller = createNestAudioController()
const state = ref<NestAudioState>(controller.getState())
const unsubscribe = controller.subscribe(next => { state.value = next })
const statusLabel = computed(() => {
  switch (state.value.status) {
    case 'paused': return '声音已暂停'
    case 'needs-gesture': return '恢复声音'
    case 'unsupported': return '不支持声音'
    case 'error': return '声音不可用，点击重试'
    case 'enabling': return '取消开启声音'
    default: return '声音'
  }
})

function syncVisibility() {
  controller.setVisible(props.visible && (typeof document === 'undefined' || !document.hidden))
}
function toggleSound(event: MouseEvent) {
  if (!event.isTrusted) return
  if (state.value.enabled && state.value.status !== 'needs-gesture') controller.disable()
  else void controller.enableFromGesture(event)
}
function toggleAmbient(event: MouseEvent) {
  if (!event.isTrusted || state.value.status !== 'running') return
  controller.setAmbientEnabled(!state.value.ambientEnabled)
}
function playCat(kind: NestCatSound = 'meow') { return controller.playCat(kind) }

watch(() => props.visible, syncVisibility, { immediate: true, flush: 'sync' })
watch(() => props.paused, controller.setPaused, { immediate: true, flush: 'sync' })
watch(() => props.environment, controller.setEnvironment, { immediate: true })
onMounted(() => {
  document.addEventListener('visibilitychange', syncVisibility)
  syncVisibility()
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', syncVisibility)
  unsubscribe()
  controller.dispose()
})

defineExpose({ playCat })
</script>

<template>
  <div class="nest-audio-controls" role="group" aria-label="小窝声音">
    <button
      type="button"
      class="audio-button"
      :aria-pressed="state.enabled && state.status === 'running'"
      :aria-label="statusLabel"
      :title="statusLabel"
      :disabled="state.status === 'unsupported' || (!state.enabled && (paused || !visible))"
      @click="toggleSound"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Zm12.5 3a4.5 4.5 0 0 0-2.1-3.8v1.9a2.4 2.4 0 0 1 0 3.8v1.9a4.5 4.5 0 0 0 2.1-3.8Zm0-8.2v2a8 8 0 0 1 0 12.4v2a10 10 0 0 0 0-16.4Z" /></svg>
      <span>{{ statusLabel }}</span>
    </button>
    <button
      type="button"
      class="audio-button ambient-button"
      :aria-pressed="state.ambientEnabled"
      :aria-label="state.ambientEnabled ? '关闭环境声' : '开启环境声'"
      :title="state.ambientEnabled ? '关闭环境声' : '开启环境声'"
      :disabled="!state.enabled || state.status !== 'running'"
      @click="toggleAmbient"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12c3.2-4.5 6.4-4.5 9.6 0s6.4 4.5 9.4 0M3 17c3.2-4.5 6.4-4.5 9.6 0s6.4 4.5 9.4 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
      <span>环境声</span>
    </button>
  </div>
</template>

<style scoped>
.nest-audio-controls { display: inline-flex; align-items: center; gap: 6px; color: #fff; }
.audio-button { min-width: 44px; min-height: 44px; display: inline-flex; align-items: center; justify-content: center; gap: 5px; padding: 6px 9px; border: 1px solid rgb(255 255 255 / 0.24); border-radius: 999px; color: inherit; background: rgb(0 0 0 / 0.14); font: inherit; font-size: 12px; cursor: pointer; }
.audio-button:hover:not(:disabled), .audio-button:focus-visible:not(:disabled) { background: rgb(255 255 255 / 0.16); }
.audio-button:disabled { cursor: not-allowed; opacity: .48; }
.audio-button svg { width: 19px; height: 19px; flex: 0 0 auto; fill: currentColor; }
@media (max-width: 420px) { .audio-button span { max-width: 6em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } }
</style>
