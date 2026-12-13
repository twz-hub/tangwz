<script setup lang="ts">
import { computed, useId } from 'vue'
import { CAT_DIARY_LABEL, CAT_DIARY_NOTICE, sampleCatDiary } from '@/nest/cat-diary'

/** Replace date when opening/refreshing the card; this component owns no clock. */
const props = withDefaults(defineProps<{ date: Date; showEarlier?: boolean }>(), { showEarlier: true })
const id = useId()
const diary = computed(() => sampleCatDiary(props.date))
</script>

<template>
  <section class="cat-diary glass" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-notice`" @keydown.stop @keyup.stop>
    <header>
      <h3 :id="`${id}-title`">麦麦的小日记</h3>
      <span class="fiction-label">{{ CAT_DIARY_LABEL }}</span>
    </header>
    <p :id="`${id}-notice`" class="notice">{{ CAT_DIARY_NOTICE }}</p>
    <template v-if="diary">
      <p class="date"><time :datetime="diary.dateKey">{{ diary.dateLabel }}</time> · {{ diary.current.isDay ? '日光片段' : '夜色片段' }}</p>
      <p class="weather-label">{{ diary.weatherLabel }}</p>
      <article class="vignette" aria-label="当前时段的虚构小故事">
        <h4>{{ diary.current.title }}</h4>
        <p>{{ diary.current.text }}</p>
      </article>
      <details v-if="showEarlier && diary.earlier.length" :key="diary.dateKey">
        <summary>今天更早的故事（{{ diary.earlier.length }} 段）</summary>
        <p class="earlier-notice">按时段选出的预写故事，不是访问或互动历史。</p>
        <ol>
          <li v-for="entry in diary.earlier" :key="entry.id">
            <h4><time :datetime="`${diary.dateKey}T${entry.timeLabel}`">{{ entry.timeLabel }}</time> · {{ entry.title }}</h4>
            <p>{{ entry.text }}</p>
          </li>
        </ol>
      </details>
    </template>
    <p v-else class="empty">暂时无法读取本地日期，等日期恢复后再翻开这个小故事。</p>
  </section>
</template>

<style scoped>
.cat-diary { box-sizing: border-box; min-width: 0; width: 100%; padding: 14px 16px; border-radius: 12px; color: #f5f5ed; font-size: 14px; line-height: 1.7; overflow-wrap: anywhere; text-align: left; }
header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; }
h3 { margin: 0; font: 500 18px/1.5 'Songti SC', SimSun, serif; }
.fiction-label, .notice, .weather-label, .earlier-notice { color: #e0e8df; font-size: 12px; }
.notice { margin: 6px 0 10px; }
.date { margin: 0; font-size: 12px; color: #f5f5ed; }
.weather-label { margin: 2px 0 10px; }
h4 { margin: 0; font-size: 14px; font-weight: 600; }
.vignette p, li p { margin: 4px 0 0; }
summary { box-sizing: border-box; min-height: 44px; padding: 10px 2px; color: #fff; cursor: pointer; touch-action: manipulation; }
summary:focus-visible { outline: 2px solid #fff; outline-offset: 2px; border-radius: 4px; }
summary:hover { text-decoration: underline; }
.earlier-notice { margin: 0 0 8px; }
ol { margin: 0; padding-left: 20px; }
li { padding-left: 2px; margin-bottom: 12px; }
li:last-child { margin-bottom: 0; }
.empty { margin: 10px 0 0; }
/* Static text is equally available with reduced motion. */
</style>
