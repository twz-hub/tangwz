<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'

import Backdrop from '@/components/Backdrop.vue'
import ErrorBoundary from '@/components/ErrorBoundary.vue'
import { loadSiteSettings } from '@/composables/useSiteSettings'

// 系统设置（头像/公告等）在挂载时拉取，全站页面共享
onMounted(() => {
  void loadSiteSettings()
})

// 指针光泽跟随：一个全局监听给 hover 中的 .spotlight 元素写坐标变量
function onPointerMove(event: PointerEvent): void {
  const target = (event.target as HTMLElement | null)?.closest?.('.spotlight')
  if (!(target instanceof HTMLElement)) return
  const rect = target.getBoundingClientRect()
  target.style.setProperty('--mx', `${event.clientX - rect.left}px`)
  target.style.setProperty('--my', `${event.clientY - rect.top}px`)
}

onMounted(() => {
  window.addEventListener('pointermove', onPointerMove, { passive: true })
})
onUnmounted(() => {
  window.removeEventListener('pointermove', onPointerMove)
})
</script>

<template>
  <Backdrop />
  <ErrorBoundary>
    <RouterView v-slot="{ Component }">
      <Transition name="page" mode="out-in">
        <component :is="Component" />
      </Transition>
    </RouterView>
  </ErrorBoundary>
</template>
