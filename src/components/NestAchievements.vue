<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { visitorAchievementBadges, type VisitorAchievementState } from '@/nest/visitor-achievements'

const props = defineProps<{ state: VisitorAchievementState; storageAvailable: boolean }>()
const emit = defineEmits<{ reset: [] }>()
const id = useId()
const confirmingReset = ref(false)
const badges = computed(() => visitorAchievementBadges(props.state))
const selectedCategory = ref<'all' | 'objects' | 'activities'>('all')
const visibleBadges = computed(() => badges.value.filter(badge => selectedCategory.value === 'all' || badge.category === selectedCategory.value))
const unlockedCount = computed(() => badges.value.filter(badge => badge.unlocked).length)
const hasProgress = computed(() => props.state.interactions.length > 0 || props.state.memoryWon || props.state.photoCaptured)
const icons = {
  'first-pet': 'M8.5 11c1.1 0 2-1.6 2-3.5S9.6 4 8.5 4s-2 1.6-2 3.5S7.4 11 8.5 11m7 0c1.1 0 2-1.6 2-3.5S16.6 4 15.5 4s-2 1.6-2 3.5 0.9 3.5 2 3.5M4.5 15c1.1 0 2-1.1 2-2.5S5.6 10 4.5 10s-2 1.1-2 2.5S3.4 15 4.5 15m15 0c1.1 0 2-1.1 2-2.5S20.6 10 19.5 10s-2 1.1-2 2.5.9 2.5 2 2.5M12 12c-2.3 0-3.3 2.4-5 4-1.6 1.5-.6 5 1.7 5 1.2 0 2.1-.6 3.3-.6s2.1.6 3.3.6c2.3 0 3.3-3.5 1.7-5-1.7-1.6-2.7-4-5-4',
  'room-explorer': 'm12 3 10 9h-3v9h-5v-6h-4v6H5v-9H2zm0 2.7L7 10.2V19h1v-6h8v6h1v-8.8z',
  'memory-winner': 'M3 3h8v8H3zm2 2v4h4V5zm8-2h8v8h-8zm2 2v4h4V5zM3 13h8v8H3zm2 2v4h4v-4zm14-2 2 2-5 6-3-3 1.5-1.5 1.4 1.4z',
  'first-photo': 'M9 3 7 6H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3l-2-3zm3 5a5 5 0 1 1 0 10 5 5 0 0 1 0-10m0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  'object-collector': 'M3 3h8v8H3zm2 2v4h4V5zm8-2h8v8h-8zm2 2v4h4V5zM3 13h8v8H3zm2 2v4h4v-4zm10-2h2v3h3v2h-3v3h-2v-3h-3v-2h3z',
  'visit-trifecta': 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m-1 15-4-4 1.4-1.4L11 14.2l5.6-5.6L18 10z',
} as const

function requestReset(): void {
  if (hasProgress.value) confirmingReset.value = true
}

function confirmReset(): void {
  if (!confirmingReset.value) return
  confirmingReset.value = false
  // This is a request after explicit confirmation; only the owner changes/saves state.
  emit('reset')
}
</script>

<template>
  <section class="nest-achievements" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-privacy`" @keydown.stop @keyup.stop>
    <h2 :id="`${id}-title`">本机探访徽章</h2>
    <p :id="`${id}-privacy`" class="privacy">只记录本机完成过的固定互动类型，不记录姓名、文字、私密书页、照片内容或时间；不会上传，也不与其他访客共享。查看图鉴、打开菜单或重复同一种互动不会增加进度。</p>
    <p class="storage" role="status">{{ storageAvailable ? '进度仅保留在此浏览器本机，清除浏览器数据会丢失；不跨设备同步。' : '浏览器存储不可用：进度仅在当前页面内存中保留，刷新或离开后可能丢失。' }}</p>
    <p class="progress" aria-live="polite">已获得 {{ unlockedCount }} / {{ badges.length }} 枚本机徽章。</p>
    <div class="filters" role="group" aria-label="按徽章类别筛选">
      <button type="button" :aria-pressed="selectedCategory === 'all'" @click="selectedCategory = 'all'">全部</button>
      <button type="button" :aria-pressed="selectedCategory === 'objects'" @click="selectedCategory = 'objects'">物件互动</button>
      <button type="button" :aria-pressed="selectedCategory === 'activities'" @click="selectedCategory = 'activities'">游戏与拍照</button>
    </div>
    <ul class="badges" aria-label="本机徽章及完成条件">
      <li v-for="badge in visibleBadges" :key="badge.id" :class="{ unlocked: badge.unlocked }">
        <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden="true" focusable="false"><path :d="icons[badge.id]" /></svg>
        <div class="badge-copy">
          <h3>{{ badge.title }}<span class="badge-status">{{ badge.unlocked ? '已获得' : '未获得' }}</span></h3>
          <p>{{ badge.description }}</p>
          <p v-if="badge.progressText" class="badge-progress">{{ badge.progressText }}</p>
        </div>
      </li>
    </ul>
    <div v-if="confirmingReset" class="reset-confirmation" role="group" :aria-labelledby="`${id}-reset`">
      <p :id="`${id}-reset`">确定清空本机全部徽章和互动进度？此操作不会影响书架、照片或其他小窝设置，清空后不能撤销。</p>
      <div class="form-row end">
        <button type="button" @click="confirmingReset = false">取消清空</button>
        <button type="button" @click="confirmReset">确定清空本机徽章</button>
      </div>
    </div>
    <div v-else class="form-row end">
      <button type="button" :disabled="!hasProgress" @click="requestReset">清空本机徽章进度…</button>
    </div>
  </section>
</template>

<style scoped>
.nest-achievements { min-width: 0; color: #fff; font-size: 14px; line-height: 1.65; overflow-wrap: anywhere; }
h2 { margin: 0 0 8px; font-size: 18px; font-weight: 550; }
.privacy, .storage, .progress { margin: 8px 0; color: #e0e8df; }
.filters { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0; }
.filters button[aria-pressed='true'] { outline: 2px solid #fff; outline-offset: 1px; }
.badges { display: grid; gap: 12px; margin: 16px 0; padding: 0; list-style: none; }
.badges li { display: flex; align-items: flex-start; gap: 12px; min-width: 0; padding: 12px 0; border-bottom: 1px solid #ffffff26; }
.badges svg { flex: 0 0 26px; margin-top: 3px; color: #fff; }
.badge-copy { min-width: 0; }
h3 { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 12px; margin: 0; font-size: 15px; font-weight: 550; }
.badge-status { font-size: 12px; font-weight: 400; color: #d3e0d8; }
.unlocked .badge-status { text-decoration: underline; text-underline-offset: 3px; }
.badge-copy p { margin: 4px 0 0; color: #e0e8df; }
.badge-copy .badge-progress { color: #d3e0d8; font-size: 12px; }
.reset-confirmation { padding: 12px 0; }
.reset-confirmation p { margin: 0 0 10px; }
.form-row { flex-wrap: wrap; gap: 8px; }
button { min-width: 44px; min-height: 44px; max-width: 100%; padding: 8px 12px; border: 1px solid #ffffff50; border-radius: 6px; background: transparent; color: #fff; font: inherit; cursor: pointer; touch-action: manipulation; overflow-wrap: anywhere; }
button:hover { background: #ffffff12; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
button:disabled { opacity: .55; cursor: default; }
</style>
