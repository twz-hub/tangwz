<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'

interface Heading { id: string; title: string; level: number }

const props = defineProps<{
  headings: Heading[]
  activeHeadingId: string
}>()
const emit = defineEmits<{ navigate: [id: string] }>()
const helpId = useId()

function headingLabel(heading?: Heading): string {
  const title = heading?.title.replace(/[\t-\r\u0085​⁠﻿]+/g, ' ')
    .replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f\p{Bidi_Control}­\ud800-\udfff]/gu, '').trim()
  if (title) return title
  const id = heading?.id.replace(/[\u0000-\u001f\u007f-\u009f\p{Bidi_Control}­​⁠﻿\ud800-\udfff]/gu, '').trim()
  return id || '未命名标题'
}

// Choosing an option never moves the reader; only the explicit action navigates.
const selectedHeadingId = ref('')
// Empty IDs are reserved for the native chooser placeholder.
const targets = computed(() => {
  const counts = new Map<string, number>()
  for (const { id } of props.headings) counts.set(id, (counts.get(id) ?? 0) + 1)
  return props.headings.filter(({ id, level }) => (level === 2 || level === 3) && id.trim() && counts.get(id) === 1)
})
const selectedHeading = computed(() => targets.value.find(({ id }) => id === selectedHeadingId.value))
watch([() => props.headings, () => props.activeHeadingId], () => { selectedHeadingId.value = '' }, { flush: 'sync' })
// In-place edits can change the chosen destination's title or hierarchy.
watch([selectedHeadingId, selectedHeading, () => selectedHeading.value?.title, () => selectedHeading.value?.level], ([id, heading], [previousId]) => {
  if (!heading || id === previousId) selectedHeadingId.value = ''
}, { flush: 'sync' })
function goToSelectedHeading(): void {
  const heading = selectedHeading.value
  if (!heading) return
  selectedHeadingId.value = ''
  emit('navigate', heading.id)
}

function goToAdjacentHeading(heading: Heading | null): void {
  if (!heading || heading !== previousHeading.value && heading !== nextHeading.value) return
  selectedHeadingId.value = ''
  emit('navigate', heading.id)
}

const activeIndex = computed(() => targets.value.findIndex(({ id }) => id === props.activeHeadingId))
const previousHeading = computed(() => activeIndex.value > 0 ? targets.value[activeIndex.value - 1] : null)
const nextHeading = computed(() => activeIndex.value < 0 ? targets.value[0] ?? null : targets.value[activeIndex.value + 1] ?? null)
const position = computed(() => {
  if (!targets.value.length) return '本文没有可导航的二级或三级标题。'
  const index = activeIndex.value
  return index < 0 ? '尚未定位到标题' : `标题 ${index + 1} / ${targets.value.length}`
})
</script>

<template>
  <nav class="section-navigation" aria-label="文章标题导航">
    <p class="section-position">{{ position }}<span v-if="activeIndex >= 0"> · {{ headingLabel(targets[activeIndex]) }}</span></p>
    <div class="section-actions">
      <button type="button" class="continue-reading" :disabled="!previousHeading" :aria-label="previousHeading ? `上一个标题：${headingLabel(previousHeading)}` : '没有上一个标题'" @click="goToAdjacentHeading(previousHeading)">上一个标题</button>
      <button type="button" class="continue-reading" :disabled="!nextHeading" :aria-label="nextHeading ? `前往下一个标题：${headingLabel(nextHeading)}` : '没有下一个标题'" @click="goToAdjacentHeading(nextHeading)">下一个标题</button>
    </div>
    <div v-if="targets.length" class="form-row section-picker">
      <label class="field">
        <span>选择要前往的标题</span>
        <select :value="selectedHeadingId" :aria-describedby="helpId" @change="selectedHeadingId = ($event.target as HTMLSelectElement).value">
          <option disabled value="">请选择标题</option>
          <option v-for="(heading, index) in targets" :key="heading.id" :value="heading.id">{{ index + 1 }} · {{ heading.level === 3 ? '子标题：' : '' }}{{ headingLabel(heading) }}{{ heading.id === activeHeadingId ? ' · 正在阅读' : '' }}</option>
        </select>
      </label>
      <button type="button" class="continue-reading" :disabled="!selectedHeading" :aria-label="selectedHeading ? `前往所选标题：${headingLabel(selectedHeading)}` : '请先选择标题'" @click="goToSelectedHeading">前往所选标题</button>
    </div>
    <p v-if="targets.length" :id="helpId" class="section-help">按文章目录中的二级、三级标题跳转，并更新文章锚点。选择标题后，点击“前往所选标题”才会跳转。</p>
  </nav>
</template>

<style scoped>
.section-navigation { margin-top: 14px; padding: 14px; border: 1px solid var(--blog-line); border-radius: 10px; background: rgba(255,255,255,.035); }
.section-position { color: var(--blog-ink-strong); overflow-wrap: anywhere; }
.section-position span,.section-help { color: var(--blog-ink-muted); }
.section-actions,.section-picker { margin-top: 8px; }
.section-picker { align-items: end; }
.section-picker label { display: grid; align-content: end; gap: 6px; min-width: 0; color: var(--blog-ink-muted); }
.section-picker select { width: 100%; min-width: 0; min-height: 44px; padding: 8px; border: 1px solid var(--blog-line); border-radius: 8px; color: var(--blog-ink-strong); background: var(--surface-0); }
.section-picker select:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 2px; }
.continue-reading { min-height: 44px; padding: 8px 12px; border: 1px solid var(--blog-line); border-radius: 8px; color: var(--blog-ink-strong); background: var(--surface-0); cursor: pointer; }
.continue-reading:hover { background: var(--glass-hover); }
.continue-reading:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 2px; }
.continue-reading:disabled { opacity: .6; cursor: default; }
.section-help { margin-top: 8px; font-size: .82rem; line-height: 1.5; }
</style>
