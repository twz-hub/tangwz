<script setup lang="ts">
import { computed, ref } from 'vue'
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

const trendSummary = computed(() => {
  const delta = stats.value.velocity7d.rate - stats.value.velocity30d.rate
  const direction = delta > 0 ? '上升' : delta < 0 ? '回落' : '持平'
  const sign = delta > 0 ? '+' : ''
  return {
    delta,
    direction,
    label: `近 7 天完成率 ${stats.value.velocity7d.rate}%（较近 30 天 ${sign}${delta}%，${direction}），累计完成率 ${stats.value.completionRate}%`,
  }
})

const priorityBars = computed(() => {
  const list = [
    { key: 'high', label: '高优', ...stats.value.priority.high, cls: 'is-high' },
    { key: 'medium', label: '中优', ...stats.value.priority.medium, cls: 'is-medium' },
    { key: 'normal', label: '普通', ...stats.value.priority.normal, cls: 'is-normal' },
  ]
  return list.map((item) => ({
    ...item,
    pct: item.total > 0 ? Math.round((item.done / item.total) * 100) : 0,
  }))
})

const reportCopied = ref(false)
const weeklyReportMarkdown = computed(() => {
  const s = stats.value
  const tagLines = s.topTags.length
    ? s.topTags.map((t) => `- #${t.tag}: ${t.done}/${t.total} (${t.rate}%)`).join('\n')
    : '- 暂无分类标签'
  return [
    '# 本周待办完成统计周报',
    '',
    `- 本周完成数：${s.velocity7d.completed} / ${s.velocity7d.added}`,
    `- 本周完成率：${s.velocity7d.rate}%（累计完成率 ${s.completionRate}%）`,
    `- 逾期 / 3 日内到期：${s.overduePending} / ${s.dueSoonPending}`,
    '',
    '## 分类分布',
    tagLines,
  ].join('\n')
})

async function copyWeeklyReport(): Promise<void> {
  try {
    await navigator.clipboard.writeText(weeklyReportMarkdown.value)
    reportCopied.value = true
    setTimeout(() => {
      reportCopied.value = false
    }, 2000)
  } catch {
    reportCopied.value = false
  }
}

function exportWeeklyReport(): void {
  const blob = new Blob([weeklyReportMarkdown.value], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'todos-weekly-report.md'
  a.click()
  URL.revokeObjectURL(url)
}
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

    <div class="ts-trend glass-chip" aria-label="完成率趋势">
      <span class="ts-label">完成率趋势</span>
      <span class="ts-trend-text">{{ trendSummary.label }}</span>
    </div>

    <div class="ts-section">
      <h3 class="ts-sec-title">优先级与双人分工</h3>
      <div class="ts-bars">
        <div v-for="bar in priorityBars" :key="bar.key" class="ts-bar-row">
          <span class="ts-bar-label">{{ bar.label }} {{ bar.done }}/{{ bar.total }}</span>
          <div class="ts-bar-track" role="progressbar" :aria-valuenow="bar.pct" aria-valuemin="0" aria-valuemax="100">
            <div class="ts-bar-fill" :class="bar.cls" :style="{ width: `${bar.pct}%` }" />
          </div>
          <span class="ts-bar-pct">{{ bar.pct }}%</span>
        </div>
      </div>
      <div class="ts-pills">
        <span class="ts-pill">{{ authorName('tangwz') }} {{ stats.collaboration.tangwz.done }}/{{ stats.collaboration.tangwz.total }}</span>
        <span class="ts-pill">{{ authorName('lixq') }} {{ stats.collaboration.lixq.done }}/{{ stats.collaboration.lixq.total }}</span>
        <span class="ts-pill is-shared">共同 {{ stats.collaboration.shared.done }}/{{ stats.collaboration.shared.total }}</span>
      </div>
    </div>

    <div v-if="stats.topTags.length" class="ts-section">
      <h3 class="ts-sec-title">分类标签达成榜</h3>
      <div class="ts-bars">
        <div v-for="item in stats.topTags" :key="item.tag" class="ts-bar-row">
          <span class="ts-bar-label">#{{ item.tag }} {{ item.done }}/{{ item.total }}</span>
          <div class="ts-bar-track" role="progressbar" :aria-valuenow="item.rate" aria-valuemin="0" aria-valuemax="100">
            <div class="ts-bar-fill is-tag" :style="{ width: `${item.rate}%` }" />
          </div>
          <span class="ts-bar-pct">{{ item.rate }}%</span>
        </div>
      </div>
    </div>
    <div class="ts-section ts-report glass-chip" aria-label="本周完成统计周报">
      <div class="ts-report-head">
        <div>
          <h3 class="ts-sec-title">本周完成统计周报</h3>
          <p class="ts-hint">
            本周完成 {{ stats.velocity7d.completed }} 项 · 完成率 {{ stats.velocity7d.rate }}% · 分类 {{ stats.topTags.length }} 项
          </p>
        </div>
        <div class="ts-report-actions">
          <button type="button" class="ts-btn" @click="copyWeeklyReport">
            {{ reportCopied ? '已复制' : '复制周报' }}
          </button>
          <button type="button" class="ts-btn" @click="exportWeeklyReport">
            导出周报 (.md)
          </button>
        </div>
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
.ts-trend{padding:10px 12px;border-radius:12px;display:grid;gap:2px}
.ts-trend-text{font-size:13px;color:var(--text-normal)}
.ts-bars{display:grid;gap:6px}
.ts-bar-row{display:grid;grid-template-columns:110px minmax(0,1fr) 40px;align-items:center;gap:8px;font-size:12px}
.ts-bar-label{color:var(--text-normal);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ts-bar-track{height:8px;border-radius:999px;background:rgba(255,255,255,.08);overflow:hidden}
.ts-bar-fill{height:100%;border-radius:999px;background:rgba(148,163,184,.7)}
.ts-bar-fill.is-high{background:rgba(244,63,94,.8)}
.ts-bar-fill.is-medium{background:rgba(251,191,36,.8)}
.ts-bar-fill.is-tag{background:rgba(236,72,153,.75)}
.ts-bar-pct{text-align:right;color:rgba(255,255,255,.72);font-variant-numeric:tabular-nums}
.ts-report{padding:10px 12px;border-radius:12px}
.ts-report-head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
.ts-report-actions{display:flex;gap:8px;flex-wrap:wrap}
.ts-btn{padding:4px 10px;border-radius:999px;font-size:12px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.08);color:var(--text-normal);cursor:pointer}
.ts-btn:hover{background:rgba(255,255,255,.14)}
@media (max-width:640px){.ts-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
