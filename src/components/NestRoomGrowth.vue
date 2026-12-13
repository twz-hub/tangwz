<script setup lang="ts">
import { computed, useId } from 'vue'
import { ROOM_GROWTH_DECORATIONS, ROOM_GROWTH_INTERACTIONS, unlockedRoomGrowthIds, type RoomGrowthDecorationId, type RoomGrowthState } from '@/nest/room-growth'

const props = defineProps<{ state: RoomGrowthState; storageAvailable: boolean; disabled?: boolean }>()
const emit = defineEmits<{ toggle: [id: RoomGrowthDecorationId] }>()
const headingId = useId()
const unlocked = computed(() => unlockedRoomGrowthIds(props.state))
const count = computed(() => new Set(props.state.interactions.filter(kind => ROOM_GROWTH_INTERACTIONS.includes(kind))).size)
function toggle(id: RoomGrowthDecorationId): void {
  if (!props.disabled && unlocked.value.includes(id)) emit('toggle', id)
}
</script>

<template>
  <section class="room-growth" :aria-labelledby="headingId" data-room-growth>
    <h3 :id="headingId">让小窝慢慢生长</h3>
    <p class="growth-hint">和屋里不同物件互动，留下一点小装饰。每种互动只记一次，不必反复点击。</p>
    <p class="growth-count" role="status" aria-live="polite">已体验 {{ count }} 种互动 · 装饰 {{ unlocked.length }} / {{ ROOM_GROWTH_DECORATIONS.length }}</p>
    <ul class="growth-items">
      <li v-for="item in ROOM_GROWTH_DECORATIONS" :key="item.id">
        <button type="button" :data-room-growth-item="item.id" :disabled="disabled || !unlocked.includes(item.id)"
          :aria-pressed="state.selected.includes(item.id)" :aria-label="`${item.title}，${unlocked.includes(item.id) ? state.selected.includes(item.id) ? '已摆放，点击收起' : '已解锁，点击摆放' : `体验 ${item.required} 种互动后解锁`}`" @click="toggle(item.id)">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path v-if="item.id === 'wall-sprig'" d="M12 21V4m0 9C5 13 4 9 4 6c5 0 8 2 8 7Zm0-5c0-4 3-6 8-6 0 4-2 7-8 7m0 9c0-4 3-6 8-6 0 4-2 7-8 7Z" />
            <path v-else-if="item.id === 'keepsake-shelf'" d="M3 16h18M5 16v5m14-5v5M7 16V9h6v7m-3-7V3m0 3C7 6 6 4 6 2m4 4c3 0 4-2 4-4m2 14v-5h4v5" />
            <path v-else d="M4 4h16M6 4v15h12V4M9 19v3m3-3v3m3-3v3M9 9h6m-6 4h6" />
          </svg>
          <span class="growth-label"><span>{{ item.title }}</span><small>{{ unlocked.includes(item.id) ? item.description : `体验 ${item.required} 种互动后解锁` }}</small></span>
          <span class="growth-state">{{ unlocked.includes(item.id) ? state.selected.includes(item.id) ? '收起' : '摆放' : `${Math.min(count, item.required)} / ${item.required}` }}</span>
        </button>
      </li>
    </ul>
    <p class="growth-privacy">{{ storageAvailable ? '只保存在当前浏览器，不上传、不同步；清除浏览器数据会重置。' : '浏览器无法保存，目前仅本页会话保留；刷新或离页后会重置。' }}</p>
  </section>
</template>

<style scoped>
.room-growth { min-width: 0; padding: 12px 0 4px; color: #fff; }
.room-growth h3 { margin: 0; font-size: 14px; font-weight: 600; }
.growth-hint, .growth-count, .growth-privacy { margin: 8px 0 0; color: #e4e7ec; font-size: 11px; line-height: 1.7; overflow-wrap: anywhere; }
.growth-count { color: #fff; }
.growth-items { display: grid; gap: 5px; margin: 10px 0 0; padding: 0; list-style: none; }
.growth-items button { display: flex; align-items: center; gap: 9px; width: 100%; min-width: 0; min-height: 44px; padding: 8px; border: 1px solid transparent; border-radius: 8px; color: #fff; background: transparent; text-align: left; font: inherit; cursor: pointer; }
.growth-items button[aria-pressed=true] { border-color: #ffffff26; background: #ffffff09; }
.growth-items button:hover:not(:disabled) { background: #ffffff12; }
.growth-items button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.growth-items button:disabled { cursor: default; }
.growth-items button:disabled .growth-label, .growth-items button:disabled .growth-state { color: #d5d9e0; }
.growth-items svg { flex: 0 0 22px; width: 22px; height: 22px; fill: none; stroke: #fff; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.growth-label { display: grid; min-width: 0; flex: 1; gap: 3px; font-size: 12px; overflow-wrap: anywhere; }
.growth-label small { color: #d5d9e0; font-size: 10px; }
.growth-state { flex-shrink: 0; font-size: 11px; }
</style>
