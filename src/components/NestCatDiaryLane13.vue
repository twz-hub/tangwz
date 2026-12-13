<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { CAT_DIARY_LANE13_CHAPTERS, CAT_DIARY_LANE13_LABEL, CAT_DIARY_LANE13_NOTICE, sampleCatDiaryLane13, type CatDiaryLane13ChapterId } from '@/nest/cat-diary-lane13'

/**
 * Standalone phase-two reading card. The parent supplies the local Date when the
 * card is opened; this component owns only its temporary chapter selection.
 */
const props = defineProps<{ date: Date }>()
const id = useId()
const chapter = ref<CatDiaryLane13ChapterId>('notice')
const page = computed(() => sampleCatDiaryLane13(props.date, chapter.value))
</script>

<template>
  <section class="cat-diary-lane13 glass" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-notice`" @keydown.stop @keyup.stop>
    <header>
      <h3 :id="`${id}-title`">麦麦的成长小笺</h3>
      <span class="fiction-label">{{ CAT_DIARY_LANE13_LABEL }}</span>
    </header>
    <p :id="`${id}-notice`" class="notice">{{ CAT_DIARY_LANE13_NOTICE }}</p>
    <nav class="chapters" aria-label="选择故事章节">
      <button
        v-for="item in CAT_DIARY_LANE13_CHAPTERS"
        :key="item.id"
        type="button"
        :aria-pressed="chapter === item.id"
        @click="chapter = item.id"
      >{{ item.label }}</button>
    </nav>
    <template v-if="page">
      <p class="date"><time :datetime="page.dateKey">{{ page.dateLabel }}</time> · {{ page.isDay ? '日光片段' : '夜色片段' }} · {{ page.weatherLabel }}</p>
      <article class="vignette" aria-label="当前章节的虚构成长故事">
        <h4>{{ page.title }}</h4>
        <p v-for="(paragraph, index) in page.paragraphs" :key="`${page.id}:${index}`">{{ paragraph }}</p>
      </article>
    </template>
    <p v-else class="empty">暂时无法读取本地日期，等日期恢复后再翻开这段小笺。</p>
  </section>
</template>

<style scoped>
.cat-diary-lane13 { box-sizing: border-box; min-width: 0; width: 100%; padding: 14px 16px; border-radius: 12px; color: #f5f5ed; font-size: 14px; line-height: 1.7; overflow-wrap: anywhere; text-align: left; }
header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; }
h3 { margin: 0; font: 500 18px/1.5 'Songti SC', SimSun, serif; }
.fiction-label, .notice { color: #e0e8df; font-size: 12px; }
.notice { margin: 6px 0 10px; }
.chapters { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 10px; }
button { box-sizing: border-box; min-height: 44px; padding: 8px 12px; border: 1px solid #ffffff45; border-radius: 999px; background: transparent; color: #fff; font: inherit; cursor: pointer; touch-action: manipulation; }
button[aria-pressed="true"] { background: #ffffff16; border-style: dashed; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
button:hover { text-decoration: underline; }
.date { margin: 0 0 10px; font-size: 12px; color: #f5f5ed; }
h4 { margin: 0; font-size: 14px; font-weight: 600; }
.vignette p { margin: 4px 0 0; }
.empty { margin: 10px 0 0; }
@media (prefers-reduced-motion: reduce) { button, button:hover, button:focus-visible, button:active { transition: none; animation: none; transform: none; } }
</style>
