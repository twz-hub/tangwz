<script setup lang="ts">
import { useId } from 'vue'
import type { RoomFestival } from '@/nest/room-festivals'

const id = useId()
const props = defineProps<{ selected: RoomFestival }>()
const emit = defineEmits<{ select: [selected: RoomFestival] }>()

const options: ReadonlyArray<{ id: RoomFestival; label: string }> = [
  { id: 'none', label: '无装饰' },
  { id: 'spring', label: '春日' },
  { id: 'winter', label: '冬日' },
]
</script>

<template>
  <section class="room-festivals" :aria-labelledby="`${id}-festival-heading`" data-room-festivals>
    <div class="festival-copy">
      <h3 :id="`${id}-festival-heading`">房间装饰主题</h3>
      <p>手动选择的小装饰，不代表真实节假日日历。</p>
    </div>
    <div class="festival-options" role="group" aria-label="选择房间装饰主题">
      <button v-for="option in options" :key="option.id" type="button"
        :data-room-festival="option.id" :aria-pressed="props.selected === option.id"
        :aria-label="`${option.label}装饰主题`" @click="emit('select', option.id)">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path v-if="option.id === 'spring'" d="M12 21v-7m0 1c-4 0-6-2-6-5 4 0 6 2 6 5Zm0-3c0-4 2-6 6-6 0 4-2 6-6 6Zm0-4a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" />
          <path v-else-if="option.id === 'winter'" d="M12 3v18m-7.8-13.5 15.6 9m-15.6 0 15.6-9M12 3l-1.8 2m1.8-2 1.8 2m-9.6 3.5 2.5-.2m-2.5.2 1.1 2.2m11.3 4.5 2.5.2m-2.5-.2 1.1-2.2M5.7 16.5l2.5.2m-2.5-.2 1.1-2.2m11.3-4.5 2.5-.2m-2.5.2-1.1-2.2M12 21l-1.8-2m1.8 2 1.8-2" />
          <path v-else d="M4 12h16m-8-8v16m-5.7-13.7 11.4 11.4m0-11.4L6.3 17.7" />
        </svg>
        <span>{{ option.label }}</span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.room-festivals { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; min-width: 0; padding: 10px 0 4px; color: #fff; }
.festival-copy { min-width: 0; }
.festival-copy h3 { margin: 0; font-size: 13px; font-weight: 600; }
.festival-copy p { margin: 5px 0 0; color: #e4e7ec; font-size: 10px; line-height: 1.55; }
.festival-options { display: flex; flex: 0 0 auto; gap: 4px; }
.festival-options button { display: grid; justify-items: center; align-content: center; gap: 2px; width: 52px; min-height: 44px; padding: 4px; border: 1px solid transparent; border-radius: 8px; color: #fff; background: transparent; font: inherit; font-size: 10px; cursor: pointer; }
.festival-options button[aria-pressed='true'] { border-color: #ffffff35; background: #ffffff12; }
.festival-options button:hover { background: #ffffff18; }
.festival-options button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.festival-options svg { width: 19px; height: 19px; fill: none; stroke: #fff; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
@media (max-width: 380px) {
  .room-festivals { align-items: flex-start; flex-direction: column; gap: 7px; }
}
</style>
