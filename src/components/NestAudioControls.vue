<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  createNestAudioController,
  type NestAudioEnvironment,
  type NestAudioState,
  type NestCatSound,
} from '../nest/nest-audio'
import { createNestDayNightMusicController, type NestDayNightMusicEnvironment } from '../nest/day-night-music'

const props = withDefaults(defineProps<{
  visible?: boolean
  paused?: boolean
  environment?: NestAudioEnvironment
  musicPhase?: NestDayNightMusicEnvironment
}>(), {
  visible: true,
  paused: false,
  environment: 'room',
})

const emit = defineEmits<{ musicActive: [active: boolean] }>()
const controller = createNestAudioController()
const music = createNestDayNightMusicController()
const musicState = ref(music.getState())
const unsubscribeMusic = music.subscribe(next => {
  musicState.value = next
  emit('musicActive', next.status === 'enabling' || next.status === 'running')
})
const musicLabel = computed(() => {
  switch (musicState.value.status) {
    case 'enabling': return '取消开启音乐'
    case 'running': return '停止音乐'
    case 'paused': return '音乐已暂停'
    case 'needs-gesture': return '恢复音乐'
    case 'unsupported': return '不支持音乐'
    case 'error': return '音乐不可用，点击重试'
    default: return '播放音乐'
  }
})
const musicStatusLabel = computed(() => {
  switch (musicState.value.status) {
    case 'enabling': return '正在开启昼夜音乐。'
    case 'running': return musicState.value.environment === 'day' ? '正在播放日间曲。' : '正在播放夜间曲。'
    case 'paused': return '昼夜音乐已因页面状态暂停，请点击恢复。'
    case 'needs-gesture': return '昼夜音乐等待你再次点击恢复。'
    case 'unsupported': return '此浏览器不支持合成音乐。'
    case 'error': return '昼夜音乐不可用。'
    default: return musicState.value.environment === 'day' ? '日间曲待机。' : '夜间曲待机。'
  }
})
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
  const visible = props.visible && (typeof document === 'undefined' || !document.hidden)
  controller.setVisible(visible)
  music.setVisible(visible)
}
function toggleSound(event: MouseEvent) {
  if (!event.isTrusted) return
  music.disable()
  if (state.value.enabled && state.value.status !== 'needs-gesture') controller.disable()
  else {
    state.value.status === 'needs-gesture' && controller.disable()
    void controller.enableFromGesture(event)
  }
}
function stopMusic() { music.disable() }
function toggleMusic(event: MouseEvent) {
  if (!event.isTrusted || document.hidden) return
  if (musicState.value.status === 'enabling' || musicState.value.status === 'running') stopMusic()
  else if (props.visible && !props.paused && props.musicPhase) {
    controller.disable()
    void music.enableFromGesture(event)
  }
}
function toggleAmbient(event: MouseEvent) {
  if (!event.isTrusted || state.value.status !== 'running') return
  controller.setAmbientEnabled(!state.value.ambientEnabled)
}
function playCat(kind: NestCatSound = 'meow') { return controller.playCat(kind) }

watch(() => props.visible, syncVisibility, { immediate: true, flush: 'sync' })
watch(() => props.paused, paused => { controller.setPaused(paused); music.setPaused(paused) }, { immediate: true, flush: 'sync' })
watch(() => props.musicPhase, phase => { if (phase) music.setEnvironment(phase) }, { immediate: true, flush: 'sync' })
watch(() => props.environment, controller.setEnvironment, { immediate: true })
onMounted(() => {
  document.addEventListener('visibilitychange', syncVisibility)
  window.addEventListener('pagehide', stopMusic)
  syncVisibility()
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', syncVisibility)
  window.removeEventListener('pagehide', stopMusic)
  unsubscribeMusic()
  music.dispose()
  emit('musicActive', false)
  unsubscribe()
  controller.dispose()
})

defineExpose({ playCat, stopMusic })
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
    <span v-if="musicPhase" class="music-controls">
      <button
        type="button"
        class="audio-button"
        :disabled="paused || !visible || musicState.status === 'unsupported'"
        @click="toggleMusic"
      >{{ musicLabel }}</button>
      <span role="status">{{ musicPhase === 'day' ? '日间曲 · 跟随本地时段' : '夜间曲 · 跟随本地时段' }}</span>
      <span class="sr-only" role="status">{{ musicStatusLabel }}</span>
    </span>
  </div>
</template>

<style scoped>
.nest-audio-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; color: #fff; }
.music-controls { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 12px; }
.audio-button { min-width: 44px; min-height: 44px; display: inline-flex; align-items: center; justify-content: center; gap: 5px; padding: 6px 9px; border: 1px solid rgb(255 255 255 / 0.24); border-radius: 999px; color: inherit; background: rgb(0 0 0 / 0.14); font: inherit; font-size: 12px; cursor: pointer; }
.audio-button:hover:not(:disabled), .audio-button:focus-visible:not(:disabled) { background: rgb(255 255 255 / 0.16); }
.audio-button:disabled { cursor: not-allowed; opacity: .48; }
.audio-button svg { width: 19px; height: 19px; flex: 0 0 auto; fill: currentColor; }
@media (max-width: 420px) { .audio-button span { max-width: 6em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } }
</style>
