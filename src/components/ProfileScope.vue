<script setup lang="ts">
import { provide } from 'vue'

import { PROFILE_KEY, SITE_CONFIG_KEY, resolveProfile } from '@/composables/useSiteConfig'

const props = defineProps<{ profile: string }>()

// 由 profile key 重建内容，导航留在外层，避免切换身份时丢失焦点。
provide(SITE_CONFIG_KEY, resolveProfile(props.profile))
provide(PROFILE_KEY, props.profile)
</script>

<template>
  <div class="profile-content">
    <slot />
  </div>
</template>
