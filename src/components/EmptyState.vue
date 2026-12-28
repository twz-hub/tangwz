<script setup lang="ts">
/** 全站统一空状态：淡色大图标 + 一句话，比裸文字有质感 */
defineProps<{ text: string }>()
</script>

<template>
  <div class="empty-state" role="status" aria-live="polite">
    <svg
      class="empty-icon"
      viewBox="0 0 24 24"
      width="34"
      height="34"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M3 17.5 8 12l4.2 4.2L19 9.4M19 9.4h-4.2M19 9.4v4.2" />
    </svg>
    <p class="empty-text">{{ text }}</p>
  </div>
</template>

<style scoped>
.empty-state {
  padding: 14px 0 6px;
  display: grid;
  justify-items: center;
  gap: 10px;
}

.empty-icon {
  color: var(--text-dim);
  opacity: 0.55;
}

.empty-text {
  font-size: 13.5px;
  color: var(--text-dim);
  text-align: center;
  line-height: 1.7;
}
</style>
