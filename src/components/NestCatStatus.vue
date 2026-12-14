<script setup lang="ts">
import { useId } from 'vue'
import type { CatStatusSnapshot } from '@/nest/cat-status'
import { CAT_ROUTINE_SCHEDULE } from '@/nest/cat-routine'

export type { CatStatusSnapshot } from '@/nest/cat-status'

const props = defineProps<{ snapshot: CatStatusSnapshot }>()
const id = useId()
</script>

<template>
  <section class="cat-status" data-cat-status :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-note`">
    <h3 :id="`${id}-title`">麦麦现在的状态</h3>
    <p :id="`${id}-note`" class="status-note">场景状态，不是真实动物健康监测。</p>
    <dl class="status-list">
      <div>
        <dt>场景</dt>
        <dd>{{ props.snapshot.availabilityLabel }}</dd>
      </div>
      <div>
        <dt>行为</dt>
        <dd>{{ props.snapshot.behaviorLabel }}</dd>
      </div>
      <div>
        <dt>心情</dt>
        <dd>{{ props.snapshot.moodLabel }}</dd>
      </div>
      <div>
        <dt>日常节律</dt>
        <dd>{{ props.snapshot.routineLabel }}</dd>
      </div>
      <div>
        <dt>季节小动作</dt>
        <dd>{{ props.snapshot.seasonalLabel }}</dd>
      </div>
    </dl>
    <details class="routine" data-cat-routine-schedule>
      <summary>查看麦麦的一天</summary>
      <p>按访客本地时间安排的虚构作息；进食只是姿态，不代表饥饿值。睡眠与进食等到安全静止处才开始，不打断走动、跳跃或当前互动。手动室内昼夜不改变作息。</p>
      <ol>
        <li v-for="slot in CAT_ROUTINE_SCHEDULE" :key="slot.startMinute" :data-routine-start="slot.startMinute">
          <span>{{ slot.timeLabel }}</span> · {{ slot.label }}
        </li>
      </ol>
    </details>
    <div class="care">
      <h4>本次访问的陪伴</h4>
      <ul>
        <li v-for="label in props.snapshot.careLabels" :key="label">{{ label }}</li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.cat-status { min-width: 0; color: #fff; font-size: 14px; line-height: 1.6; overflow-wrap: anywhere; }
h3, h4, p { margin: 0; }
h3 { font-size: 1rem; font-weight: 600; }
h4 { font-size: 13px; font-weight: 600; }
.status-note { margin-top: 6px; color: #d5d9e0; font-size: 12px; }
.status-list { display: grid; gap: 6px; margin: 12px 0; }
.status-list div { display: flex; align-items: baseline; justify-content: space-between; gap: 14px; border-top: 1px solid #ffffff26; padding-top: 6px; }
dt { color: #d5d9e0; }
dd { margin: 0; text-align: end; }
.routine { margin: 12px 0; }
.routine summary { cursor: pointer; }
.routine p { margin-top: 8px; color: #d5d9e0; font-size: 12px; }
.routine ol { display: grid; gap: 4px; margin: 8px 0; padding-left: 22px; }
.routine li { padding: 0; border: 0; border-radius: 0; font-size: 13px; }
.routine li span { font-variant-numeric: tabular-nums; }
.care { border-top: 1px solid #ffffff26; padding-top: 8px; }
ul { display: flex; flex-wrap: wrap; gap: 6px; margin: 7px 0 0; padding: 0; list-style: none; }
li { padding: 2px 8px; border: 1px solid #ffffff38; border-radius: 999px; color: #f4f4ed; font-size: 12px; }
</style>
