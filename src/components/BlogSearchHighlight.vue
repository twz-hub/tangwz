<script setup lang="ts">
import { computed } from 'vue'
import { highlightSearchText } from '@/lib/blog-search-highlight'

const props = defineProps<{ text: string; query: string }>()
const parts = computed(() => highlightSearchText(props.text, props.query))
</script>

<template>
  <span><template v-for="(part, index) in parts" :key="index"><mark v-if="part.matched" class="search-match">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></span>
</template>

<style scoped>
.search-match {
  background: var(--blog-accent-soft);
  color: var(--surface-0);
  border-radius: 2px;
  padding-inline: 1px;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}
</style>
