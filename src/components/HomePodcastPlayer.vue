<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useSiteConfig } from '@/composables/useSiteConfig'
import { safeMediaUrl } from '@/lib/home-media'

type PodcastEpisode = { title: string; src: string; description?: string }
const props = withDefaults(defineProps<{ active?: boolean; profileKey?: string }>(), { active: true })
const config = useSiteConfig() as ReturnType<typeof useSiteConfig> & { podcasts?: PodcastEpisode[] }
const headingId = `podcast-${useId()}`
const episodes = computed<PodcastEpisode[]>(() => {
  const configured: unknown = config.podcasts
  if (!Array.isArray(configured)) return []
  return configured.slice(0, 12).flatMap(value => {
    if (!value || typeof value !== 'object') return []
    const src = safeMediaUrl(value.src)
    const title = typeof value.title === 'string' ? value.title.trim().slice(0, 160) : ''
    if (!src || !title) return []
    return [{ title, src, description: typeof value.description === 'string' ? value.description.trim().slice(0, 600) : '' }]
  })
})
const audio = ref<HTMLAudioElement | null>(null)
const selectedIndex = ref<number | null>(null)
const selected = computed(() => selectedIndex.value === null ? null : episodes.value[selectedIndex.value] ?? null)
const playing = ref(false)
const notice = ref('选择一集后才会加载音频，不会自动播放。')
const failed = ref(false)
let revision = 0
let disposed = false
let detachEvents = () => {}

function available() {
  return !disposed && props.active && (typeof document === 'undefined' || !document.hidden)
}

function release() {
  revision++
  detachEvents()
  detachEvents = () => {}
  const element = audio.value
  if (element && element.hasAttribute('src')) {
    element.pause()
    try { element.currentTime = 0 } catch { /* Some engines cannot seek an unloaded resource. */ }
    element.removeAttribute('src')
    element.load()
  }
  playing.value = false
}

function stop() {
  release()
  selectedIndex.value = null
  failed.value = false
  notice.value = '音频已停止并释放；再次选择一集即可加载。'
}

function selectEpisode(index: number) {
  if (!available() || !Number.isInteger(index)) return
  const episode = episodes.value[index]
  const element = audio.value
  if (!episode || !element) return
  release()
  selectedIndex.value = index
  failed.value = false
  notice.value = `已选择《${episode.title}》，点击播放开始收听。`
  const ticket = revision
  const current = () => available() && ticket === revision
  const onPlay = () => { if (current()) { playing.value = true; notice.value = '正在收听。' } }
  const onPause = () => { if (current()) { playing.value = false; if (!failed.value) notice.value = '已暂停，可继续播放。' } }
  const onEnded = () => { if (current()) { playing.value = false; notice.value = '本集已结束，不会自动播放下一集。' } }
  const onError = () => {
    if (!current()) return
    playing.value = false
    failed.value = true
    notice.value = '音频加载或播放失败，请重试，或选择其他集。'
  }
  const events = { play: onPlay, pause: onPause, ended: onEnded, error: onError }
  for (const [name, handler] of Object.entries(events)) element.addEventListener(name, handler)
  detachEvents = () => {
    for (const [name, handler] of Object.entries(events)) element.removeEventListener(name, handler)
  }
  element.src = episode.src
  try { element.load() } catch { onError() }
}

async function playOrPause() {
  const element = audio.value
  if (!available() || !selected.value || !element || failed.value) return
  if (!element.paused) { element.pause(); return }
  const ticket = revision
  try {
    await element.play()
  } catch {
    if (ticket !== revision || !available()) return
    playing.value = false
    notice.value = '暂时无法播放，请再次点击播放；若仍失败可重新加载本集。'
  }
}

function retry() {
  if (selectedIndex.value !== null) selectEpisode(selectedIndex.value)
}
function onVisibilityChange() { if (document.hidden) stop() }
watch(() => props.active, active => { if (!active) stop() }, { flush: 'sync' })
watch(() => props.profileKey, () => stop(), { flush: 'sync' })
watch(episodes, () => stop(), { flush: 'sync' })
onMounted(() => {
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('pagehide', stop)
})
onBeforeUnmount(() => {
  disposed = true
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('pagehide', stop)
  release()
})
</script>

<template>
  <section class="home-podcast" :aria-labelledby="headingId">
    <header>
      <h2 :id="headingId">播客小站</h2>
      <p>只收听已配置的本站音频，不连接外部播客或订阅源。</p>
    </header>
    <p v-if="!episodes.length" class="podcast-empty">还没有配置可播放的播客集数。</p>
    <template v-else>
      <ol class="podcast-episodes" aria-label="播客集数">
        <li v-for="(episode, index) in episodes" :key="`${index}:${episode.src}`">
          <button type="button" class="podcast-episode" :aria-pressed="selectedIndex === index" :disabled="!active" @click="selectEpisode(index)">
            <span class="podcast-title">{{ episode.title }}</span>
            <span v-if="episode.description" class="podcast-description">{{ episode.description }}</span>
          </button>
        </li>
      </ol>
    </template>
    <div class="podcast-player" :hidden="!episodes.length">
      <p v-if="selected" class="podcast-current">当前选择：{{ selected.title }}</p>
      <audio ref="audio" controls preload="none" aria-label="播客音频播放器" :aria-describedby="`${headingId}-status`">当前浏览器不支持音频播放。</audio>
      <div v-if="selected" class="podcast-actions">
        <button v-if="!failed" type="button" :disabled="!active" @click="playOrPause">{{ playing ? '暂停' : '播放' }}</button>
        <button type="button" :disabled="!active" @click="retry">{{ failed ? '重试加载本集' : '重新加载本集' }}</button>
        <button type="button" @click="stop">停止并释放</button>
      </div>
    </div>
    <p :id="`${headingId}-status`" class="podcast-status" role="status" aria-live="polite">{{ notice }}</p>
  </section>
</template>

<style scoped>
.home-podcast { min-width: 0; color: var(--text, #fff); }
.home-podcast header { margin-bottom: 16px; }
.home-podcast h2 { margin: 0 0 8px; font-size: 1.1rem; }
.home-podcast header p, .podcast-empty, .podcast-status { margin: 0; font-size: .85rem; line-height: 1.65; opacity: .8; }
.podcast-episodes { list-style: none; padding: 0; margin: 0 0 16px; display: grid; gap: 8px; max-height: 320px; overflow-y: auto; }
.podcast-episodes li { min-width: 0; }
.home-podcast button { min-height: 44px; padding: 10px 14px; border: 1px solid rgb(255 255 255 / .15); border-radius: 12px; color: inherit; background: transparent; font: inherit; cursor: pointer; }
.podcast-episode { width: 100%; text-align: left; display: grid; gap: 4px; overflow-wrap: anywhere; }
.podcast-title { font-weight: 600; }
.podcast-description { font-size: .82rem; line-height: 1.6; opacity: .8; }
.home-podcast button:hover, .podcast-episode[aria-pressed="true"] { background: rgb(255 255 255 / .08); }
.home-podcast button:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
.home-podcast button:disabled { opacity: .5; cursor: default; }
.podcast-player { min-width: 0; }
.podcast-player[hidden] { display: none; }
.podcast-current { margin: 0 0 8px; overflow-wrap: anywhere; }
audio { display: block; width: 100%; max-width: 100%; }
.podcast-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.podcast-status { margin-top: 12px; overflow-wrap: anywhere; }
@media (max-width: 480px) { .podcast-actions button { flex: 1 1 120px; } }
@media print { .home-podcast { display: none !important; } }
</style>
