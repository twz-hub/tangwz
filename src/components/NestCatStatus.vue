<script setup lang="ts">
import { useId } from 'vue'
import type { CatStatusSnapshot } from '@/nest/cat-status'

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
.care { border-top: 1px solid #ffffff26; padding-top: 8px; }
ul { display: flex; flex-wrap: wrap; gap: 6px; margin: 7px 0 0; padding: 0; list-style: none; }
li { padding: 2px 8px; border: 1px solid #ffffff38; border-radius: 999px; color: #f4f4ed; font-size: 12px; }
</style>
