<script setup lang="ts">
import { computed } from 'vue'

interface Heading { id: string; title: string; level: number }

const props = defineProps<{
  headings: Heading[]
  activeHeadingId: string
}>()
const emit = defineEmits<{ navigate: [id: string] }>()

const activeIndex = computed(() => props.headings.findIndex(({ id }) => id === props.activeHeadingId))
const previousHeading = computed(() => activeIndex.value > 0 ? props.headings[activeIndex.value - 1] : null)
const nextHeading = computed(() => activeIndex.value < 0 ? props.headings[0] ?? null : props.headings[activeIndex.value + 1] ?? null)
const position = computed(() => {
  if (!props.headings.length) return '本文没有可导航的二级或三级标题。'
  const index = activeIndex.value
  return index < 0 ? '尚未定位到标题' : `标题 ${index + 1} / ${props.headings.length}`
})
</script>

<template>
  <nav class="section-navigation" aria-label="文章标题导航">
    <p class="section-position">{{ position }}<span v-if="activeIndex >= 0"> · {{ headings[activeIndex]?.title }}</span></p>
    <div class="section-actions">
      <button type="button" class="continue-reading" :disabled="!previousHeading" :aria-label="previousHeading ? `上一个标题：${previousHeading.title}` : '没有上一个标题'" @click="previousHeading && emit('navigate', previousHeading.id)">上一个标题</button>
      <button type="button" class="continue-reading" :disabled="!nextHeading" :aria-label="nextHeading ? `前往下一个标题：${nextHeading.title}` : '没有下一个标题'" @click="nextHeading && emit('navigate', nextHeading.id)">下一个标题</button>
    </div>
    <p class="section-help">按文章目录中的二级、三级标题前后跳转，并更新文章锚点。</p>
  </nav>
</template>

<style scoped>
.section-navigation { margin-top: 14px; padding: 14px; border: 1px solid var(--blog-line); border-radius: 10px; background: rgba(255,255,255,.035); }
.section-position { color: var(--blog-ink-strong); overflow-wrap: anywhere; }
.section-position span,.section-help { color: var(--blog-ink-muted); }
.section-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.continue-reading { min-height: 44px; padding: 8px 12px; border: 1px solid var(--blog-line); border-radius: 8px; color: var(--blog-ink-strong); background: var(--surface-0); cursor: pointer; }
.continue-reading:hover { background: var(--glass-hover); }
.continue-reading:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 2px; }
.continue-reading:disabled { opacity: .6; cursor: default; }
.section-help { margin-top: 8px; font-size: .82rem; line-height: 1.5; }
</style>
