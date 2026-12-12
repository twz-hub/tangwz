<script setup lang="ts">
import { computed } from 'vue'

import { useSiteConfig } from '@/composables/useSiteConfig'

const siteConfig = useSiteConfig()

const year = new Date().getFullYear()
const range = computed(() => {
  const start = siteConfig.footer.startYear
  return start === year ? `${start}` : `${start} - ${year}`
})
</script>

<template>
  <footer class="footer" aria-label="版权信息">
    <p>
      Copyright © {{ range }}
      <strong>{{ siteConfig.name }}</strong>
      <span class="dot" aria-hidden="true">·</span>
      {{ siteConfig.footer.extra }}
    </p>
  </footer>
</template>

<style scoped>
.footer {
  padding: 12px 16px;
  text-align: center;
  font-size: 12.5px;
  color: var(--text-dim);
}

.footer strong {
  color: var(--text-normal);
}

.dot {
  margin: 0 6px;
}
</style>
