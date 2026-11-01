<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'

import Backdrop from '@/components/Backdrop.vue'
import ErrorBoundary from '@/components/ErrorBoundary.vue'
import { loadSiteSettings } from '@/composables/useSiteSettings'

// 系统设置（头像/公告等）在挂载时拉取，全站页面共享
onMounted(() => {
  void loadSiteSettings()
})

// 指针光泽跟随：限制到每帧一次，避免高频 pointermove 触发重复布局计算。
let pointerFrame: number | undefined
let pendingPointer: PointerEvent | null = null

function onPointerMove(event: PointerEvent): void {
  if (event.pointerType === 'touch') return
  pendingPointer = event
  if (pointerFrame !== undefined) return
  pointerFrame = window.requestAnimationFrame(() => {
    pointerFrame = undefined
    const current = pendingPointer
    pendingPointer = null
    if (!current) return
    const target = (current.target as HTMLElement | null)?.closest?.('.spotlight')
    if (!(target instanceof HTMLElement)) return
    const rect = target.getBoundingClientRect()
    target.style.setProperty('--mx', `${current.clientX - rect.left}px`)
    target.style.setProperty('--my', `${current.clientY - rect.top}px`)
  })
}

onMounted(() => {
  window.addEventListener('pointermove', onPointerMove, { passive: true })
})
onUnmounted(() => {
  window.removeEventListener('pointermove', onPointerMove)
  if (pointerFrame !== undefined) window.cancelAnimationFrame(pointerFrame)
})
</script>

<template>
  <Backdrop />
  <ErrorBoundary>
    <RouterView v-slot="{ Component, route }">
      <Transition name="page" mode="out-in">
        <component :is="Component" :key="String(route.meta.profile ?? route.name ?? route.path)" />
      </Transition>
    </RouterView>
  </ErrorBoundary>
</template>
