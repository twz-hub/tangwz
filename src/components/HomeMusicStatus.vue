<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useMinimal } from '@/composables/useMinimal'
import { useSiteConfig } from '@/composables/useSiteConfig'
import { safeMediaUrl } from '@/lib/home-media'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{ active?: boolean; profileKey?: string; managementMode?: boolean }>(), { active: true })
// Optional additions keep the component usable before either profile config opts in.
const config = useSiteConfig() as ReturnType<typeof useSiteConfig> & {
  music?: { title: string; artist?: string; src?: string }
  status?: { text: string; updatedAt?: string }
}
const { minimal } = useMinimal()
// The explicitly opened admin tool is independent of the visitor Home layout.
// Never toggle or persist that global preference to make this panel usable.
const minimalBlocked = computed(() => minimal.value && !props.managementMode)
const titleId = useId()
const musicId = useId()
const scopeId = useId()
const audio = ref<HTMLAudioElement | null>(null)
const loadedSrc = ref('')
const mediaError = ref(false)
let disposed = false
const musicTitle = computed(() => config.music?.title?.trim() || '')
const artist = computed(() => config.music?.artist?.trim() || '')
const mediaUrl = computed(() => safeMediaUrl(config.music?.src))
const statusText = computed(() => config.status?.text?.trim() || '')
const updatedAt = computed(() => config.status?.updatedAt?.trim() || '')

function release(): void {
  // Run before removal so native media stops even when its DOM ref is about to disappear.
  const element = audio.value
  if (element) {
    element.pause()
    element.removeAttribute('src')
    element.load()
  }
  loadedSrc.value = ''
}
function loadMusic(): void {
  if (disposed || !props.active || minimalBlocked.value || document.hidden || !musicTitle.value || !mediaUrl.value) return
  mediaError.value = false
  loadedSrc.value = mediaUrl.value
  // This reveals native controls, not playback. Only the visitor can press Play.
}
function onMediaError(): void {
  if (!loadedSrc.value) return
  mediaError.value = true
  release()
}
function onVisibilityChange(): void {
  if (document.hidden) release()
}
watch(() => [props.active, props.profileKey, minimalBlocked.value, props.managementMode, mediaUrl.value, musicTitle.value, artist.value], () => {
  release()
  mediaError.value = false
}, { flush: 'sync' })
onMounted(() => {
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('pagehide', release)
})
onBeforeUnmount(() => {
  disposed = true
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('pagehide', release)
  release()
})
</script>

<template>
  <section v-if="active && !minimalBlocked" class="home-music-status" :aria-labelledby="titleId">
    <header>
      <p class="media-eyebrow">个人分享 · 手动配置</p>
      <h2 :id="titleId">音乐与近况</h2>
    </header>
    <div class="media-columns">
      <div class="music-section" :aria-labelledby="musicId">
        <h3 :id="musicId">分享的音乐</h3>
        <template v-if="musicTitle">
          <p class="music-title">{{ musicTitle }}</p>
          <p v-if="artist" class="media-meta">{{ artist }}</p>
          <p v-if="!mediaUrl" class="media-meta">仅分享曲目信息，未提供可用的站内音频。</p>
          <template v-else>
            <p :id="scopeId" class="media-meta">非实时播放状态。点击加载后使用原生控件播放；不自动播放，关闭工具、离开页面或隐藏标签页会释放音频，返回后需重新加载。{{ managementMode ? '管理工具独立于访客主页的极简外观，不修改该偏好。' : '进入极简模式也会释放音频。' }}</p>
            <button
              v-if="!loadedSrc"
              type="button"
              :aria-describedby="scopeId"
              @click="loadMusic"
            >{{ mediaError ? '重试加载音频' : '加载音频控件' }}</button>
            <template v-else>
              <audio ref="audio" controls preload="none" :src="loadedSrc" :aria-label="`${musicTitle} · 原生音频播放器`" :aria-describedby="scopeId" @error="onMediaError">
                你的浏览器不支持音频播放。
              </audio>
              <button type="button" @click="release">停止并释放音频</button>
            </template>
            <p v-if="mediaError" class="media-meta" role="status">音频暂时无法播放；已停止加载，可手动重试。</p>
          </template>
        </template>
        <p v-else class="media-meta">尚未配置分享的音乐，不代表正在播放。</p>
      </div>
      <div class="status-section">
        <h3>配置的近况</h3>
        <p class="media-meta">由主页主人手动填写，不是实时设备状态。</p>
        <p v-if="statusText" class="status-text">{{ statusText }}</p>
        <p v-else class="media-meta">尚未配置近况。</p>
        <p v-if="statusText && updatedAt" class="media-meta">配置更新时间：{{ updatedAt }}</p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.home-music-status { min-width: 0; color: var(--home-ink); text-shadow: 0 2px 12px var(--home-ink-shadow); }
.media-eyebrow,.media-meta { color: var(--home-ink-muted); font-size: var(--home-size-meta); line-height: var(--home-leading-body); }
.media-eyebrow { margin-bottom: var(--home-space-2); }
h2 { color: var(--home-ink-strong); font-size: var(--home-size-title); font-weight: 500; line-height: var(--home-leading-tight); }
h3 { color: var(--home-ink-strong); font-size: var(--home-size-body); font-weight: 500; }
.media-columns { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--home-space-5); margin-top: var(--home-space-4); }
.music-section,.status-section { min-width: 0; }
.music-title,.status-text { margin-top: var(--home-space-2); font-size: var(--home-size-body); line-height: var(--home-leading-body); white-space: pre-wrap; }
.media-meta { margin-top: var(--home-space-2); }
button { min-height: 44px; max-width: 100%; margin-top: var(--home-space-3); padding: 8px 14px; border: 1px solid var(--home-ink-line); border-radius: 6px; background: transparent; color: var(--home-ink); font: inherit; cursor: pointer; }
audio { display: block; width: 100%; max-width: 100%; min-width: 0; min-height: 44px; margin-top: var(--home-space-3); }
.home-music-status :is(p, h2, h3, button) { min-width: 0; overflow-wrap: anywhere; }
button:focus-visible,audio:focus-visible { outline: 2px solid var(--home-accent-focus); outline-offset: 4px; }
button:active { color: var(--home-accent-soft); }
@media (hover: hover) and (pointer: fine) { button:hover { color: var(--home-accent-soft); } }
@media (max-width: 600px) { .media-columns { grid-template-columns: minmax(0, 1fr); } }
@media print { .home-music-status { display: none !important; } }
</style>
