<script setup lang="ts">
import { onMounted } from 'vue'

import Backdrop from '@/components/Backdrop.vue'
import { loadSiteSettings } from '@/composables/useSiteSettings'

// 系统设置（头像/公告等）在挂载时拉取，全站页面共享
onMounted(() => {
  void loadSiteSettings()
})
</script>

<template>
  <Backdrop />
  <RouterView v-slot="{ Component }">
    <Transition name="page" mode="out-in">
      <component :is="Component" />
    </Transition>
  </RouterView>
</template>
