<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'

import { backgroundConfig } from '@/config'

const route = useRoute()

// 有壁纸（视频/图片）时，把装饰光斑调暗，避免盖住壁纸本身
const hasMedia = computed(() => Boolean(backgroundConfig.bgVideo || backgroundConfig.bgImage))

const videoEl = ref<HTMLVideoElement | null>(null)
const videoSource = ref<string>()
const paused = ref(true)
let motionPreference: MediaQueryList | undefined
let connection: (EventTarget & { saveData?: boolean }) | undefined
let startFrame: number | undefined
let startIdle: number | undefined
let startTimer: number | undefined
let active = false

function cancelStart(): void {
  if (startFrame !== undefined) window.cancelAnimationFrame(startFrame)
  if (startIdle !== undefined) window.cancelIdleCallback(startIdle)
  if (startTimer !== undefined) window.clearTimeout(startTimer)
  startFrame = startIdle = startTimer = undefined
}

async function playVideo(): Promise<void> {
  if (!active || paused.value) return
  if (!videoSource.value) {
    videoSource.value = backgroundConfig.bgVideo
    await nextTick()
  }
  const video = videoEl.value
  if (!video || !active || paused.value) return
  video.muted = true
  try {
    await video.play()
    if (!active || paused.value) video.pause()
  } catch {
    /* 自动播放被拦截时保留静态星空。 */
  }
}

function syncPlayback(): void {
  paused.value = document.hidden || Boolean(motionPreference?.matches || connection?.saveData)
  cancelStart()
  if (!backgroundConfig.bgVideo) return
  if (paused.value) {
    videoEl.value?.pause()
  } else if (videoSource.value) {
    void playVideo()
  } else {
    // 先呈现轻量静帧，首屏绘制后再下载视频；省流和减少动态效果不请求视频。
    startFrame = window.requestAnimationFrame(() => {
      startFrame = undefined
      if (typeof window.requestIdleCallback === 'function') {
        startIdle = window.requestIdleCallback(() => {
          startIdle = undefined
          void playVideo()
        }, { timeout: 1200 })
      } else {
        startTimer = window.setTimeout(() => {
          startTimer = undefined
          void playVideo()
        }, 0)
      }
    })
  }
}

onMounted(() => {
  active = true
  motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
  connection = (navigator as Navigator & { connection?: typeof connection }).connection
  motionPreference.addEventListener('change', syncPlayback)
  connection?.addEventListener('change', syncPlayback)
  document.addEventListener('visibilitychange', syncPlayback)
  syncPlayback()
})

onUnmounted(() => {
  active = false
  cancelStart()
  document.removeEventListener('visibilitychange', syncPlayback)
  motionPreference?.removeEventListener('change', syncPlayback)
  connection?.removeEventListener('change', syncPlayback)
  videoEl.value?.pause()
})
</script>

<template>
  <div
    class="backdrop"
    :class="{
      'is-paused': paused,
      'is-static': hasMedia && route.name !== 'nest',
    }"
    aria-hidden="true"
  >
    <video
      v-if="backgroundConfig.bgVideo"
      ref="videoEl"
      class="bg-video"
      :src="videoSource"
      :poster="backgroundConfig.bgPoster || backgroundConfig.bgImage || undefined"
      loop
      muted
      playsinline
      preload="none"
    ></video>
    <img v-else-if="backgroundConfig.bgImage" class="bg-image" :src="backgroundConfig.bgImage" alt="" />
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

.bg-video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  /* 星空素材普遍录得偏暗，提亮把星星顶出来；进场时从渐变底色上缓缓显影 */
  filter: brightness(1.9) contrast(1.12);
  animation: video-in 0.8s ease-out both;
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
