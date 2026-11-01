<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

import { NestScene } from '@/nest/scene'

const canvasRef = ref<HTMLCanvasElement | null>(null)
const phase = ref<'far' | 'entering' | 'inside' | 'leaving'>('far')
const dragging = ref(false)

let scene: NestScene | null = null
let reduced = false
let syncTimer = 0

function syncPhase(): void {
  if (scene) phase.value = scene.phase
}

function enterNest(): void {
  scene?.enterNest()
  window.clearTimeout(syncTimer)
  syncTimer = window.setTimeout(syncPhase, 1150)
}

function leaveNest(): void {
  scene?.leaveNest()
  window.clearTimeout(syncTimer)
  syncTimer = window.setTimeout(syncPhase, 1150)
}

function onDown(event: PointerEvent): void {
  const el = event.currentTarget as HTMLElement
  scene?.pointerDown(event, el)
  dragging.value = scene?.draggingNow ?? false
}

function onMove(event: PointerEvent): void {
  scene?.pointerMove(event)
}

function onUp(event: PointerEvent): void {
  const el = event.currentTarget as HTMLElement
  scene?.pointerUp(event, el)
  dragging.value = scene?.draggingNow ?? false
}

function resize(): void {
  const el = canvasRef.value?.parentElement
  if (el) scene?.resize(el.clientWidth, el.clientHeight)
}

function onResize(): void {
  resize()
}

onMounted(() => {
  reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (canvasRef.value) scene = new NestScene(canvasRef.value, reduced)
  resize()
  window.addEventListener('resize', onResize)
  scene?.start()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize)
  scene?.dispose()
  scene = null
})
</script>

<template>
  <div class="nest-page" :data-phase="phase">
    <header class="nest-top">
      <RouterLink class="back-link glass-chip" to="/" aria-label="返回主页">← 主页</RouterLink>
      <span class="nest-title">我们的小窝</span>
      <span class="top-spacer" aria-hidden="true"></span>
    </header>

    <div
      class="nest-stage"
      :class="{ 'is-dragging': dragging }"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
    >
      <canvas ref="canvasRef" class="nest-canvas"></canvas>
      <p class="hint" aria-hidden="true">
        {{ phase === 'far' ? '拖动环视 · 它就悬浮在这片星空里' : '拖动环视 · 电视能换台，壁炉、灯和猫都能点' }}
      </p>
    </div>

    <button v-if="phase === 'far'" class="enter-btn glass" type="button" @click="enterNest">进入小窝</button>
    <button v-if="phase === 'inside'" class="exit-btn glass" type="button" @click="leaveNest">← 远观</button>
  </div>
</template>

<style scoped>
.nest-page {
  min-height: 100vh;
  min-height: 100dvh;
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.nest-top {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px 20px;
  position: relative;
  z-index: 30;
}

.back-link {
  padding: 8px 16px;
  font-size: 13.5px;
  color: var(--text-normal);
  text-decoration: none;
}

.nest-title {
  font-family: 'Pacifico', cursive;
  font-size: 21px;
  color: var(--text-strong);
  text-shadow: 0 2px 14px rgba(2, 6, 23, 0.55);
}

.top-spacer {
  flex: 1;
}

.nest-stage {
  flex: 1;
  position: relative;
  touch-action: none;
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
}

.nest-stage.is-dragging {
  cursor: grabbing;
}

.nest-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}

.hint {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 8vh;
  text-align: center;
  font-size: 13px;
  color: var(--text-dim);
  letter-spacing: 0.08em;
  pointer-events: none;
  text-shadow: 0 2px 10px rgba(2, 6, 23, 0.6);
}

.enter-btn,
.exit-btn {
  position: absolute;
  z-index: 30;
  cursor: pointer;
  transition: transform 0.25s var(--ease-spring), background 0.25s;
}

.enter-btn {
  left: 50%;
  bottom: 13vh;
  transform: translateX(-50%);
  padding: 13px 34px;
  border-radius: 999px;
  font-size: 15px;
  font-weight: 600;
  color: #fff;
  background: linear-gradient(135deg, #818cf8, #6366f1 55%, #d946ef);
  border: 1px solid rgba(255, 255, 255, 0.3);
  box-shadow: 0 10px 30px rgba(99, 102, 241, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.35);
}

.enter-btn:hover {
  transform: translateX(-50%) translateY(-2px);
  filter: brightness(1.08);
}

.exit-btn {
  left: 20px;
  bottom: 20px;
  padding: 9px 18px;
  border-radius: 12px;
  font-size: 13.5px;
  font-weight: 500;
  color: var(--text-normal);
  background: rgba(13, 18, 42, 0.6);
  backdrop-filter: blur(14px);
  border: 1px solid rgba(255, 255, 255, 0.16);
}

.exit-btn:hover {
  background: rgba(13, 18, 42, 0.8);
  color: var(--text-strong);
  transform: translateY(-2px);
}

@media (prefers-reduced-motion: reduce) {
  .enter-btn,
  .exit-btn {
    transition-duration: 0.15s;
  }
}
</style>
