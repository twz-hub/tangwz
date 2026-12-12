<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId } from 'vue'
import { visitorAchievementBadges, type VisitorAchievementCategory, type VisitorAchievementState } from '@/nest/visitor-achievements'

const props = defineProps<{ state: VisitorAchievementState; storageAvailable: boolean }>()
const id = useId()
const selectedCategory = ref<'all' | VisitorAchievementCategory>('all')
const earnedBadges = computed(() => visitorAchievementBadges(props.state).filter(badge => badge.unlocked))
const earnedCategories = computed(() => [...new Set(earnedBadges.value.map(badge => badge.category))])
const visibleBadges = computed(() => earnedBadges.value.filter(badge => selectedCategory.value === 'all' || badge.category === selectedCategory.value))

const icons = {
  'first-pet': 'M8.5 11c1.1 0 2-1.6 2-3.5S9.6 4 8.5 4s-2 1.6-2 3.5S7.4 11 8.5 11m7 0c1.1 0 2-1.6 2-3.5S16.6 4 15.5 4s-2 1.6-2 3.5 0.9 3.5 2 3.5M4.5 15c1.1 0 2-1.1 2-2.5S5.6 10 4.5 10s-2 1.1-2 2.5S3.4 15 4.5 15m15 0c1.1 0 2-1.1 2-2.5S20.6 10 19.5 10s-2 1.1-2 2.5.9 2.5 2 2.5M12 12c-2.3 0-3.3 2.4-5 4-1.6 1.5-.6 5 1.7 5 1.2 0 2.1-.6 3.3-.6s2.1.6 3.3.6c2.3 0 3.3-3.5 1.7-5-1.7-1.6-2.7-4-5-4',
  'room-explorer': 'm12 3 10 9h-3v9h-5v-6h-4v6H5v-9H2zm0 2.7L7 10.2V19h1v-6h8v6h1v-8.8z',
  'memory-winner': 'M3 3h8v8H3zm2 2v4h4V5zm8-2h8v8h-8zm2 2v4h4V5zM3 13h8v8H3zm2 2v4h4v-4zm14-2 2 2-5 6-3-3 1.5-1.5 1.4 1.4z',
  'first-photo': 'M9 3 7 6H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3l-2-3zm3 5a5 5 0 1 1 0 10 5 5 0 0 1 0-10m0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  'object-collector': 'M3 3h8v8H3zm2 2v4h4V5zm8-2h8v8h-8zm2 2v4h4V5zM3 13h8v8H3zm2 2v4h4v-4zm10-2h2v3h3v2h-3v3h-2v-3h-3v-2h3z',
  'visit-trifecta': 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m-1 15-4-4 1.4-1.4L11 14.2l5.6-5.6L18 10z',
} as const

function labelForCategory(category: VisitorAchievementCategory): string {
  return category === 'objects' ? '物件互动' : '游戏与拍照'
}

onBeforeUnmount(() => {
  selectedCategory.value = 'all'
})
</script>

<template>
  <section class="achievement-wall" :aria-labelledby="`${id}-title`" @keydown.stop @keyup.stop>
    <h2 :id="`${id}-title`">本机探访徽章</h2>
    <p class="storage" role="status">
      {{ storageAvailable ? '进度保留在此浏览器本机；本图鉴只读，不会上传或更改进度。' : '浏览器存储不可用：进度仅在当前页面内存中保留；本图鉴不会上传或更改进度。' }}
    </p>
    <p class="earned-count" aria-live="polite">已获得 {{ earnedBadges.length }} 枚徽章。</p>

    <div v-if="earnedBadges.length" class="filters" role="group" aria-label="筛选已获得的徽章">
      <button type="button" :aria-pressed="selectedCategory === 'all'" @click="selectedCategory = 'all'">全部已获得</button>
      <button
        v-for="category in earnedCategories"
        :key="category"
        type="button"
        :aria-pressed="selectedCategory === category"
        @click="selectedCategory = category"
      >{{ labelForCategory(category) }}</button>
    </div>

    <p v-if="!earnedBadges.length" class="empty" role="status">还没有获得徽章，完成小窝里的真实互动后会在这里看到记录。</p>
    <ul v-else class="badges" aria-label="已获得的本机探访徽章">
      <li v-for="badge in visibleBadges" :key="badge.id" class="badge">
        <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor" aria-hidden="true" focusable="false"><path :d="icons[badge.id]" /></svg>
        <div class="badge-copy">
          <h3>{{ badge.title }}</h3>
          <p>{{ badge.description }}</p>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.achievement-wall { min-width: 0; color: #fff; font-size: 14px; line-height: 1.6; overflow-wrap: anywhere; }
h2 { margin: 0 0 8px; font-size: 18px; font-weight: 550; }
.storage, .earned-count, .empty { margin: 8px 0; color: #e0e8df; }
.filters { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0; }
.filters button[aria-pressed='true'] { outline: 2px solid #fff; outline-offset: 1px; }
.badges { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); gap: 10px 18px; margin: 16px 0; padding: 0; list-style: none; }
.badge { display: flex; align-items: flex-start; gap: 12px; min-width: 0; padding: 12px 0; border-bottom: 1px solid #ffffff26; }
.badge svg { flex: 0 0 28px; margin-top: 2px; color: #fff; }
.badge-copy { min-width: 0; }
h3 { margin: 0; font-size: 15px; font-weight: 550; }
.badge-copy p { margin: 4px 0 0; color: #e0e8df; }
button { min-width: 44px; min-height: 44px; max-width: 100%; padding: 8px 12px; border: 1px solid #ffffff50; border-radius: 6px; background: transparent; color: #fff; font: inherit; cursor: pointer; touch-action: manipulation; overflow-wrap: anywhere; }
button:hover { background: #ffffff12; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
</style>
