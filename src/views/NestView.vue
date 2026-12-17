<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef, ref } from 'vue'
import { useProfileHome } from '@/composables/useProfileHome'

// Keep this route's static closure small. In particular, no scene, weather or
// Three imports may run before the visitor can see the loading shell.
const Experience = shallowRef<typeof import('@/components/NestExperience.vue')['default'] | null>(null)
const failed = ref(false)
const { homePath } = useProfileHome()
let disposed = false
let generation = 0
let paintFrame = 0
let focusFrame = 0

function prepare(): void {
  if (disposed || Experience.value) return
  const current = ++generation
  failed.value = false
  cancelAnimationFrame(paintFrame)
  // One nextTick is not a paint boundary. Two animation frames leave a paint
  // opportunity for the shell before import evaluation/scene construction.
  paintFrame = requestAnimationFrame(() => {
    paintFrame = requestAnimationFrame(() => {
      paintFrame = 0
      if (!disposed && current === generation) void load(current)
    })
  })
}
async function load(current: number): Promise<void> {
  try {
    const module = await import('@/components/NestExperience.vue')
    if (disposed || current !== generation) return
    Experience.value = module.default
    focusFrame = requestAnimationFrame(() => {
      focusFrame = 0
      if (disposed || current !== generation) return
      const main = document.querySelector<HTMLElement>('[data-route-path="/nest"] main')
      if (main) {
        main.id ||= 'main-content'
        main.tabIndex = -1
        if (!document.activeElement || document.activeElement === document.body) main.focus({ preventScroll: true })
      }
    })
  } catch {
    if (!disposed && current === generation) failed.value = true
  }
}
onMounted(prepare)
onBeforeUnmount(() => {
  disposed = true
  generation++
  cancelAnimationFrame(paintFrame)
  cancelAnimationFrame(focusFrame)
  Experience.value = null
})
</script>

<template>
  <div v-if="Experience" data-route-path="/nest"><Experience /></div>
  <main v-else class="nest-loading-page" data-route-path="/nest" :data-page-loading="!failed" data-nest-loading-shell>
    <RouterLink class="nest-loading-back" :to="homePath">返回主页</RouterLink>
    <div class="nest-loading-content">
      <svg class="nest-loading-house" viewBox="0 0 160 120" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <path d="m24 55 56-40 56 40M36 48v54h88V48M68 102V70h24v32M46 58h13v15H46zM102 58h13v15h-13zM18 105h124" />
        <path d="M58 29V17h13M104 27v-9h12v18M76 48h8" />
      </svg>
      <h1>我们的小窝</h1>
      <div v-if="failed" role="alert" data-nest-load-error>
        <p>小窝界面暂时未能载入</p>
        <p>请检查网络后重试；也可以先返回主页。</p>
        <button type="button" @click="prepare">重新加载小窝</button>
      </div>
      <div v-else role="status" aria-live="polite" aria-atomic="true" data-nest-load-status>
        <p><span class="nest-loading-dot" aria-hidden="true"></span>小窝加载中…</p>
        <p>正在载入房间界面，随后准备三维场景。首次打开可能稍久。</p>
      </div>
    </div>
  </main>
</template>

<style scoped>
.nest-loading-page { position: relative; z-index: 1; min-height: 100dvh; box-sizing: border-box; padding: max(24px, env(safe-area-inset-top)) max(20px, env(safe-area-inset-right)) max(24px, env(safe-area-inset-bottom)) max(20px, env(safe-area-inset-left)); color: #edf3f0; }
.nest-loading-back { display: inline-flex; align-items: center; min-height: 44px; padding-inline: 12px; color: inherit; text-decoration: none; border-radius: 8px; }
.nest-loading-content { display: grid; justify-items: center; align-content: center; min-height: calc(100dvh - 116px); max-width: 460px; margin-inline: auto; text-align: center; text-shadow: 0 2px 12px #081111; }
.nest-loading-house { width: min(160px, 50vw); height: auto; opacity: .85; }
.nest-loading-content h1 { margin: 12px 0; font-size: 24px; }
.nest-loading-content p { margin: 10px 0; font-size: 14px; line-height: 1.7; overflow-wrap: anywhere; }
.nest-loading-dot { display: inline-block; width: 8px; height: 8px; margin-right: 8px; border-radius: 50%; background: currentColor; animation: nest-loading-breathe 1.6s ease-in-out infinite alternate; }
.nest-loading-content button { min-height: 44px; padding: 10px 18px; margin-top: 8px; border: 1px solid #ffffff70; border-radius: 8px; background: #13201ee6; color: inherit; font: inherit; cursor: pointer; }
.nest-loading-back:focus-visible, .nest-loading-content button:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
@keyframes nest-loading-breathe { to { opacity: .35; } }
@media (prefers-reduced-motion: reduce) { .nest-loading-dot { animation: none; } }
@media (max-height: 420px) { .nest-loading-house { width: 90px; } .nest-loading-content { min-height: 220px; } .nest-loading-content h1 { font-size: 20px; margin: 4px 0; } }
</style>
