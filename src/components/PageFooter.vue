<script setup lang="ts">
import { computed } from 'vue'

import { siteConfig } from '@/config'

const year = new Date().getFullYear()
const range = computed(() => {
  const start = siteConfig.footer.startYear
  return start === year ? `${start}` : `${start} - ${year}`
})
</script>

<template>
  <footer class="footer">
    <p>
      Copyright © {{ range }}
      <strong>{{ siteConfig.name }}</strong>
    </p>
    <p class="extra">{{ siteConfig.footer.extra }}</p>
  </footer>
</template>

<style scoped>
.footer {
  padding: 28px 16px 20px;
  text-align: center;
  font-size: 13px;
  color: var(--text-dim);
}

.footer strong {
  color: var(--text-normal);
}

.extra {
  margin-top: 4px;
  font-size: 12px;
}
</style>
