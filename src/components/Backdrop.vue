<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'

import { backgroundConfig } from '@/config'
import { isDaytime, millisecondsUntilNextMinute } from '@/nest/garden-time'

const route = useRoute()
// Ordinary pages share a contrast veil; Nest's original scene backdrop is excluded.
const readable = computed(() => route.name !== 'nest')

// 背景和小窝窗景共享昼夜时段，庭院在白天时段内保留晨昏光照。
type Phase = 'day' | 'night'
const CROSSFADE_MS = 1400

function currentPhase(): Phase {
  return isDaytime(new Date()) ? 'day' : 'night'
}

const phase = ref<Phase>(currentPhase())

const bgVideo = computed(() => phase.value === 'day' ? backgroundConfig.bgVideoDay || backgroundConfig.bgVideo : backgroundConfig.bgVideo)

// 有壁纸（视频/图片）时，把装饰光斑调暗，避免盖住壁纸本身
const hasMedia = computed(() => Boolean(bgVideo.value || backgroundConfig.bgImage))

// 双层视频：front 是展示层；back 平时隐藏，只在时段切换时装新源交叉淡入，完成后互换身份
const videoA = ref<HTMLVideoElement | null>(null)
const videoB = ref<HTMLVideoElement | null>(null)
const frontSlot = ref<0 | 1>(0)
const slotSrcs = ref<[string | undefined, string | undefined]>([undefined, undefined])
const slotPhases = ref<[Phase | undefined, Phase | undefined]>([phase.value, undefined])
const fadingSlot = ref<0 | 1 | undefined>(undefined)
const paused = ref(true)

let motionPreference: MediaQueryList | undefined
let connection: (EventTarget & { saveData?: boolean }) | undefined
let startFrame: number | undefined
let startIdle: number | undefined
let startTimer: number | undefined
let phaseTimer: number | undefined
let fadeTimer: number | undefined
let active = false
let playbackRevision = 0
let removeGestureRetry: (() => void) | undefined

function slotEl(slot: 0 | 1): HTMLVideoElement | null {
  return slot === 0 ? videoA.value : videoB.value
}

function frontSrc(): string | undefined {
  return slotSrcs.value[frontSlot.value]
}

function poster(slot: 0 | 1): string | undefined {
  const which = slotPhases.value[slot]
  if (!which) return
  return (which === 'day' && backgroundConfig.bgVideoDay ? backgroundConfig.bgPosterDay : backgroundConfig.bgPoster) || backgroundConfig.bgImage || undefined
}

function layerClass(slot: 0 | 1): Record<string, boolean> {
  return {
    'is-idle': frontSlot.value !== slot && fadingSlot.value !== slot,
    'is-fading': fadingSlot.value === slot,
    'day-film': slotPhases.value[slot] === 'day' && Boolean(backgroundConfig.bgVideoDay),
  }
}

function cancelStart(): void {
  if (startFrame !== undefined) window.cancelAnimationFrame(startFrame)
  if (startIdle !== undefined) window.cancelIdleCallback(startIdle)
  if (startTimer !== undefined) window.clearTimeout(startTimer)
  startFrame = startIdle = startTimer = undefined
}

function cancelPlaybackRetry(): void {
  playbackRevision++
  removeGestureRetry?.()
  removeGestureRetry = undefined
}

async function playSlot(slot: 0 | 1): Promise<void> {
  if (!active || paused.value || !bgVideo.value) return
  cancelPlaybackRetry()
  const revision = playbackRevision
  if (!slotSrcs.value[slot]) {
    slotSrcs.value[slot] = bgVideo.value
  }
  const source = slotSrcs.value[slot]
  const current = () => active && !paused.value && revision === playbackRevision
    && source === slotSrcs.value[slot] && slot === (fadingSlot.value ?? frontSlot.value)
  // 等 Vue 把 src 补到 DOM 再 play：同步调用时元素可能还是空源，play() 会直接拒绝
  await nextTick()
  if (!current()) return
  const video = slotEl(slot)
  if (!video || !video.paused) return
  const attempt = async (allowGesture: boolean): Promise<void> => {
    video.muted = true
    try {
      await video.play()
      if (!active || paused.value) video.pause()
    } catch {
      if (!allowGesture || !current()) return
      // click 也覆盖触屏。已装入的源直接在用户交互里重试；再次失败就保留海报。
      const retry = (event: Event): void => {
        if (!event.isTrusted) return
        if (event.type === 'keydown') {
          const key = event as KeyboardEvent
          if (key.repeat || key.isComposing || key.ctrlKey || key.metaKey || key.altKey
            || ['Escape', 'Shift', 'Control', 'Alt', 'Meta', 'AltGraph'].includes(key.key)) return
        }
        removeGestureRetry?.()
        removeGestureRetry = undefined
        if (current() && video.paused) void attempt(false)
      }
      document.addEventListener('click', retry, { capture: true })
      document.addEventListener('keydown', retry, { capture: true })
      removeGestureRetry = () => {
        document.removeEventListener('click', retry, { capture: true })
        document.removeEventListener('keydown', retry, { capture: true })
      }
    }
  }
  await attempt(true)
}

function pauseAll(): void {
  slotEl(0)?.pause()
  slotEl(1)?.pause()
}

function releaseSlot(slot: 0 | 1): void {
  if (!slotSrcs.value[slot]) return
  const video = slotEl(slot)
  video?.pause()
  slotSrcs.value[slot] = undefined
  // Removing src alone can leave the old decoded frame visible instead of the poster.
  void nextTick(() => {
    if (active && !slotSrcs.value[slot] && video?.isConnected) video.load()
  })
}

function startTransition(): void {
  const incoming: 0 | 1 = frontSlot.value === 0 ? 1 : 0
  slotPhases.value[incoming] = phase.value
  slotSrcs.value[incoming] = bgVideo.value
  fadingSlot.value = incoming
  fadeTimer = window.setTimeout(completeTransition, CROSSFADE_MS)
}

function completeTransition(): void {
  if (fadeTimer !== undefined) {
    window.clearTimeout(fadeTimer)
    fadeTimer = undefined
  }
  const incoming = fadingSlot.value
  if (incoming === undefined) return
  const outgoing: 0 | 1 = incoming === 0 ? 1 : 0
  // 淡入层已不透明盖住旧层：旧层落定为隐藏身份并清源释放内存
  releaseSlot(outgoing)
  slotPhases.value[outgoing] = undefined
  frontSlot.value = incoming
  fadingSlot.value = undefined
}

function applyPhase(animate: boolean): void {
  const next = currentPhase()
  if (next === phase.value) return
  phase.value = next
  if (fadingSlot.value !== undefined) completeTransition()
  if (!animate || !bgVideo.value || frontSrc() === undefined) {
    releaseSlot(frontSlot.value)
    slotPhases.value[frontSlot.value] = next
    return
  }
  startTransition()
}

function resumePlayback(): void {
  if (paused.value || !bgVideo.value) return
  if (fadingSlot.value !== undefined) {
    void playSlot(fadingSlot.value)
  } else if (frontSrc() !== undefined) {
    void playSlot(frontSlot.value)
  } else {
    // 先呈现轻量静帧，首屏绘制后再下载视频；省流和减少动态效果不请求视频。
    startFrame = window.requestAnimationFrame(() => {
      startFrame = undefined
      if (typeof window.requestIdleCallback === 'function') {
        startIdle = window.requestIdleCallback(() => {
          startIdle = undefined
          void playSlot(frontSlot.value)
        }, { timeout: 1200 })
      } else {
        startTimer = window.setTimeout(() => {
          startTimer = undefined
          void playSlot(frontSlot.value)
        }, 0)
      }
    })
  }
}

function schedulePhaseCheck(): void {
  phaseTimer = window.setTimeout(() => {
    phaseTimer = undefined
    if (!active || document.hidden) return
    if (phase.value !== currentPhase()) {
      cancelStart()
      applyPhase(!paused.value)
      resumePlayback()
    }
    schedulePhaseCheck()
  }, millisecondsUntilNextMinute(new Date()))
}

function syncPlayback(): void {
  const wasPaused = paused.value
  const still = Boolean(motionPreference?.matches || connection?.saveData)
  paused.value = document.hidden || still
  cancelStart()
  window.clearTimeout(phaseTimer)
  phaseTimer = undefined
  if (paused.value) {
    cancelPlaybackRetry()
    pauseAll()
    if (fadingSlot.value !== undefined) completeTransition()
    if (still) releaseSlot(frontSlot.value)
  }
  if (document.hidden) return
  applyPhase(!wasPaused && !paused.value)
  resumePlayback()
  schedulePhaseCheck()
}

onMounted(() => {
  active = true
  motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
  connection = (navigator as Navigator & { connection?: typeof connection }).connection
  motionPreference.addEventListener('change', syncPlayback)
  connection?.addEventListener('change', syncPlayback)
  document.addEventListener('visibilitychange', syncPlayback)
  // 整分钟对时，常驻页面也能在 7:00/19:00 换背景。
  syncPlayback()
})

onUnmounted(() => {
  active = false
  cancelPlaybackRetry()
  cancelStart()
  if (phaseTimer !== undefined) window.clearTimeout(phaseTimer)
  if (fadeTimer !== undefined) window.clearTimeout(fadeTimer)
  document.removeEventListener('visibilitychange', syncPlayback)
  motionPreference?.removeEventListener('change', syncPlayback)
  connection?.removeEventListener('change', syncPlayback)
  pauseAll()
})
</script>

<template>
  <div
    class="backdrop"
    :class="{
      'is-paused': paused,
      'is-static': hasMedia && route.name !== 'nest',
      'is-day': phase === 'day',
      'is-readable': readable,
    }"
    aria-hidden="true"
  >
    <template v-if="bgVideo || slotSrcs[0] !== undefined || slotSrcs[1] !== undefined">
      <video
        ref="videoA"
        class="bg-video"
        :class="layerClass(0)"
        :src="slotSrcs[0]"
        :poster="poster(0)"
        loop
        muted
        playsinline
        preload="none"
      ></video>
      <video
        ref="videoB"
        class="bg-video bg-video--alt"
        :class="layerClass(1)"
        :src="slotSrcs[1]"
        :poster="poster(1)"
        loop
        muted
        playsinline
        preload="none"
      ></video>
    </template>
    <img v-else-if="backgroundConfig.bgImage" class="bg-image" :src="backgroundConfig.bgImage" alt="" loading="lazy" decoding="async" fetchpriority="low" />
    <div class="blob blob-a" :class="{ 'is-dim': hasMedia }"></div>
    <div class="blob blob-b" :class="{ 'is-dim': hasMedia }"></div>
    <div class="blob blob-c" :class="{ 'is-dim': hasMedia }"></div>
    <div class="noise" :class="{ 'is-faint': hasMedia }"></div>
    <!-- 四角轻压暗，把视线收进画面中心，卡片更有"浮"的纵深 -->
    <div class="vignette"></div>
  </div>
</template>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  /* 不用负 z-index：负值层级里的合成视频层在 Chromium 下可能整层不上屏 */
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
  background: linear-gradient(160deg, #0f172a 0%, #1e1b4b 50%, #312e81 100%);
}

/* 白天兜底渐变单独一层，昼夜切换时交叉淡入而不是瞬间跳色（CSS 渐变本身不可过渡） */
.backdrop::before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(160deg, #2b5c9c 0%, #3d76b8 50%, #7aa8d4 100%);
  opacity: 0;
  transition: opacity 1.4s ease;
}

.is-day::before {
  opacity: 1;
}

/* 让白字在画面最亮的云层上也有衬底；两侧仍能看清晴空。 */
.backdrop.is-static::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 3;
  background: linear-gradient(90deg, rgb(13 25 38 / .44), rgb(13 25 38 / .68) 24% 76%, rgb(13 25 38 / .44));
  opacity: 0;
  transition: opacity 1.4s ease;
}

.backdrop.is-static.is-day::after {
  opacity: 1;
}

/* 星空在透明玻璃后仍可能透出亮点；置于视频之上、氛围层之下，只压普通页面夜景。 */
.backdrop.is-readable:not(.is-day)::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 2;
  background: rgb(5 8 20 / .36);
  opacity: 1;
  pointer-events: none;
  transition: opacity 1.4s ease;
}

.bg-video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  /* 星空素材普遍录得偏暗，提亮把星星顶出来；进场时从渐变底色上缓缓显影 */
  filter: brightness(1.9) contrast(1.12);
  /* fill-mode 用 backwards：不能用 both/forwards，会把 opacity 锁死盖过下面的淡入淡出类 */
  animation: video-in 0.8s ease-out backwards;
  transition: opacity 1.4s ease;
}

/* 副层不播入场动画：它只在时段切换时装载，淡入全靠 transition */
.bg-video--alt {
  animation: none;
}

.bg-video.is-idle {
  opacity: 0;
}

/* 切换中的层浮到最上，盖住仍在播放的旧时段 */
.bg-video.is-fading {
  z-index: 2;
  opacity: 1;
}

.bg-video.day-film {
  /* 白天素材本身够亮，只做轻微统一；沿用夜间提亮会把云整个过曝 */
  filter: brightness(1.02) saturate(1.06);
}

@media (prefers-reduced-motion: reduce) {
  .backdrop.is-readable:not(.is-day)::after,
  .backdrop.is-static::after,
  .bg-video {
    transition: none;
  }
}

@media (max-width: 720px) {
  .backdrop.is-static::after {
    background: rgb(13 25 38 / .66);
  }
}

/* 光斑/噪点/压暗要一直浮在双层视频之上（淡入层 z-index 2） */
.blob,
.noise,
.vignette {
  z-index: 3;
}

@keyframes video-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.bg-image {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.blob {
  position: absolute;
  width: 46vw;
  height: 46vw;
  min-width: 360px;
  min-height: 360px;
  border-radius: 50%;
  filter: blur(90px);
  opacity: 0.58;
  transition: opacity 1.2s;
}

.is-paused .blob {
  animation-play-state: paused;
}

/* 壁纸在场时光斑透明度很低，非小窝路由不再让模糊层持续移动重绘。 */
.is-static .blob {
  animation: none;
}

/* 壁纸在场时光斑退到幕后，只留一点氛围色 */
.is-dim {
  opacity: 0.16;
}

/* 白天把品红光斑换成天蓝色：粉紫叠在蓝天上会显出一块粉，整体也再调暗 */
.is-day .blob {
  opacity: 0.1;
}

.is-day .blob-b {
  background: radial-gradient(circle, #38bdf8, transparent 70%);
}

/* 白天四角压暗收轻一点，别把蓝天边缘压灰 */
.is-day .vignette {
  background: radial-gradient(ellipse at 50% 42%, transparent 60%, rgba(2, 6, 23, 0.24) 100%);
}

/* 噪点会压暗星点，有壁纸时几乎关掉 */
.noise.is-faint {
  opacity: 0.02;
}

.blob-a {
  top: -8%;
  left: 14%;
  background: radial-gradient(circle, #6366f1, transparent 70%);
  animation: drift-a 22s ease-in-out infinite alternate;
}

.blob-b {
  bottom: -12%;
  right: 8%;
  background: radial-gradient(circle, #d946ef, transparent 70%);
  animation: drift-b 26s ease-in-out infinite alternate;
}

.blob-c {
  top: 34%;
  right: 26%;
  background: radial-gradient(circle, #06b6d4, transparent 70%);
  animation: drift-c 30s ease-in-out infinite alternate;
}

.noise {
  position: absolute;
  inset: 0;
  opacity: 0.05;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)'/%3E%3C/svg%3E");
}

.vignette {
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse at 50% 42%, transparent 52%, rgba(2, 6, 23, 0.42) 100%);
}

@keyframes drift-a {
  to {
    transform: translate(9vw, 12vh) scale(1.15);
  }
}

@keyframes drift-b {
  to {
    transform: translate(-10vw, -8vh) scale(1.1);
  }
}

@keyframes drift-c {
  to {
    transform: translate(-8vw, 10vh) scale(1.12);
  }
}
</style>
