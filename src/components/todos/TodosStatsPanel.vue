<script setup lang="ts">
import { computed } from 'vue'
import type { CoupleTodo } from '@/lib/api'
import type { TodoReminderConfig } from '@/lib/todoReminders'
import { buildTodosStatsOverview } from '@/lib/todosStats'

const props = defineProps<{
  todos: CoupleTodo[]
  reminders: Record<string, TodoReminderConfig>
  assignees: Record<string, 'tangwz' | 'lixq' | 'shared'>
  habits: Array<{ id: string; name: string; dates: string[] }>
  getTags: (todo: CoupleTodo) => string[]
  authorName: (key: string) => string
  nowMs?: number
}>()

const stats = computed(() =>
  buildTodosStatsOverview(props.todos, {
    nowMs: props.nowMs ?? Date.now(),
    reminders: props.reminders,
    assignees: props.assignees,
    habits: props.habits,
    getTags: props.getTags,
  }),
)
</script>

<template>
  <section class="todos-stats-panel glass enter" style="--d: 0.2s" aria-label="多维统计面板">
    <div class="ts-head">
      <div>
        <h2 class="ts-title">多维统计二期</h2>
        <p class="ts-sub">优先级分布、双人协作指数、近 7/30 天执行速率与习惯坚持度</p>
      </div>
      <span class="ts-badge">共同协作占比 {{ stats.collaboration.sharedRatio }}%</span>
    </div>

    <div class="ts-grid">
      <div class="ts-card glass-chip">
        <span class="ts-label">近 7 天速率</span>
        <strong class="ts-val">{{ stats.velocity7d.completed }} / {{ stats.velocity7d.added }}</strong>
        <small class="ts-hint">完成率 {{ stats.velocity7d.rate }}%</small>
      </div>
      <div class="ts-card glass-chip">
        <span class="ts-label">近 30 天速率</span>
        <strong class="ts-val">{{ stats.velocity30d.completed }} / {{ stats.velocity30d.added }}</strong>
        <small class="ts-hint">完成率 {{ stats.velocity30d.rate }}%</small>
      </div>
      <div class="ts-card glass-chip">
        <span class="ts-label">时效预警</span>
        <strong class="ts-val">{{ stats.overduePending }} 逾期</strong>
        <small class="ts-hint">3 日内到期 {{ stats.dueSoonPending }} 项</small>
      </div>
      <div class="ts-card glass-chip">
        <span class="ts-label">习惯坚持度 (7d)</span>
        <strong class="ts-val">{{ stats.habits.consistencyScore }}%</strong>
        <small class="ts-hint">今日打卡 {{ stats.habits.activeToday }}/{{ stats.habits.totalHabits }}</small>
      </div>
    </div>

    <div class="ts-section">
      <h3 class="ts-sec-title">优先级与双人分工</h3>
      <div class="ts-pills">
        <span class="ts-pill is-high">高优 {{ stats.priority.high.done }}/{{ stats.priority.high.total }}</span>
        <span class="ts-pill is-medium">中优 {{ stats.priority.medium.done }}/{{ stats.priority.medium.total }}</span>
        <span class="ts-pill">普通 {{ stats.priority.normal.done }}/{{ stats.priority.normal.total }}</span>
        <span class="ts-pill">{{ authorName('tangwz') }} {{ stats.collaboration.tangwz.done }}/{{ stats.collaboration.tangwz.total }}</span>
        <span class="ts-pill">{{ authorName('lixq') }} {{ stats.collaboration.lixq.done }}/{{ stats.collaboration.lixq.total }}</span>
        <span class="ts-pill is-shared">共同 {{ stats.collaboration.shared.done }}/{{ stats.collaboration.shared.total }}</span>
      </div>
    </div>

    <div v-if="stats.topTags.length" class="ts-section">
      <h3 class="ts-sec-title">热门标签达成榜</h3>
      <div class="ts-pills">
        <span v-for="item in stats.topTags" :key="item.tag" class="ts-pill">
          #{{ item.tag }} {{ item.done }}/{{ item.total }} ({{ item.rate }}%)
        </span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.todos-stats-panel{padding:20px 24px;display:grid;gap:14px}
.ts-head{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap}
.ts-title{margin:0;font-size:15px;color:var(--text-strong)}
.ts-sub,.ts-label,.ts-hint{margin:2px 0 0;font-size:12px;color:rgba(255,255,255,.68)}
.ts-badge,.ts-pill{padding:3px 10px;border-radius:999px;font-size:12px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:var(--text-normal)}
.ts-badge,.ts-pill.is-shared{border-color:rgba(236,72,153,.4);background:rgba(236,72,153,.15);color:#fbcfe8}
.ts-pill.is-high{border-color:rgba(244,63,94,.4);background:rgba(244,63,94,.16);color:#fecdd3}
.ts-pill.is-medium{border-color:rgba(251,191,36,.35);background:rgba(251,191,36,.15);color:#fde68a}
.ts-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.ts-card{padding:10px 12px;border-radius:12px;display:grid;gap:2px}
.ts-val{font-size:16px;font-weight:700;color:var(--text-strong);font-variant-numeric:tabular-nums}
.ts-section{display:grid;gap:8px}
.ts-sec-title{margin:0;font-size:13px;color:rgba(255,255,255,.78)}
.ts-pills{display:flex;flex-wrap:wrap;gap:6px}
@media (max-width:640px){.ts-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
