<script setup lang="ts">
import { computed } from 'vue'

// 列表里原地筛选，正文里提供可复制、可在新标签页打开的链接。
const props = defineProps<{ tags: string; activeTag?: string }>()
const emit = defineEmits<{ toggle: [tag: string] }>()
const names = computed(() => [...new Set(props.tags.split(',').map(tag => tag.trim()).filter(Boolean))])
</script>

<template>
  <template v-for="name in names" :key="name">
    <button v-if="activeTag !== undefined" type="button" class="post-tag"
      :aria-label="`筛选标签：${name}`" :aria-pressed="activeTag === name" @click="emit('toggle', name)">
      <span aria-hidden="true">#</span>{{ name }}
    </button>
    <RouterLink v-else class="post-tag" :to="{ name: 'blog', query: { tag: name } }" :aria-label="`查看${name}标签下的文章`">
      <span aria-hidden="true">#</span>{{ name }}
    </RouterLink>
  </template>
</template>

<style scoped>
.post-tag {
  position: relative;
  z-index: 1;
  display: inline-block;
  max-width: 100%;
  min-height: 32px;
  padding: 5px 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text-normal);
  font: inherit;
  line-height: 22px;
  text-align: start;
  overflow-wrap: anywhere;
  cursor: pointer;
}
.post-tag span { margin-inline-end: 0.2em; opacity: 0.75; }
.post-tag[aria-pressed='true'] { text-decoration: underline; text-underline-offset: 4px; }
.post-tag:focus-visible { outline: 2px solid currentColor; outline-offset: 1px; }
@media (hover: hover) {
  .post-tag:hover { background: rgba(255,255,255,0.1); color: var(--text-strong); }
}
@media (pointer: coarse) { .post-tag { min-height: 44px; padding-block: 11px; } }
</style>
