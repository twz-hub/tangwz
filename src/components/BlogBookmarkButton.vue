<script setup lang="ts">
defineProps<{ title: string; saved: boolean; showLabel?: boolean }>()
defineEmits<{ toggle: [] }>()
</script>

<template>
  <button class="bookmark-button" :class="{ labelled: showLabel }" type="button" :aria-label="`收藏《${title}》`"
    :aria-pressed="saved" :title="saved ? '取消收藏' : '收藏到本机'" @click="$emit('toggle')">
    <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="1.7"
      :fill="saved ? 'currentColor' : 'none'" stroke-linejoin="round" aria-hidden="true">
      <path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4z" />
    </svg>
    <span v-if="showLabel">{{ saved ? '已收藏' : '收藏' }}</span>
  </button>
</template>

<style scoped>
.bookmark-button {
  position: relative;
  z-index: 1;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 44px;
  min-height: 44px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-chip);
  background: transparent;
  color: var(--text-normal);
  cursor: pointer;
  touch-action: manipulation;
}
.bookmark-button.labelled { padding: 0 10px; font-size: 13px; }
.bookmark-button[aria-pressed='true'] { color: var(--text-strong); }
.bookmark-button:focus-visible { outline: 2px solid currentColor; outline-offset: 1px; }
@media (hover: hover) {
  .bookmark-button:hover { background: var(--glass-hover); color: var(--text-strong); }
}
</style>
