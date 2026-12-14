<script setup lang="ts">
import { computed, onMounted, onUpdated } from 'vue'
import { highlightSearchText } from '@/lib/blog-search-highlight'

const props = defineProps<{ text: string; query: string }>()
const parts = computed(() => highlightSearchText(props.text, props.query))
const emit = defineEmits<{ ready: [] }>()
onMounted(() => emit('ready'))
onUpdated(() => emit('ready'))
</script>

<template>
  <span><template v-for="(part, index) in parts" :key="index"><mark v-if="part.matched" class="search-match" data-search-hit tabindex="-1">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></span>
</template>

<style scoped>
.search-match {
  background: var(--blog-accent-soft);
  color: var(--surface-0);
  border-radius: 2px;
  padding-inline: 1px;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
  scroll-margin-block: 140px 80px;
}
.search-match[aria-current="true"],
.search-match:focus-visible {
  outline: 2px solid var(--blog-ink-strong);
  outline-offset: 3px;
  background: var(--blog-accent);
}
</style>
