<script setup lang="ts">
import { computed, ref } from 'vue'
import { safeStorage } from '@/utils'
import type { CoupleTodo } from '@/lib/api'
import {
  buildTodosGanttModel,
  type TodoGanttPriority,
  type TodoGanttRow,
  type TodoGanttSchedule,
} from '@/lib/todosGantt'

const props = withDefaults(
  defineProps<{
    todos: CoupleTodo[]
    reminders: Record<string, { dueAt?: string; priority?: TodoGanttPriority }>
    assignees: Record<string, 'tangwz' | 'lixq' | 'shared'>
    nowMs?: number
    canEditTodo: (id: number) => boolean
  }>(),
  {
    nowMs: undefined,
  },
)

const emit = defineEmits<{
  toggle: [id: number]
}>()

const SCHEDULES_STORAGE_KEY = 'tangwz:todo-gantt-schedules'

function loadSchedules(): Record<string, TodoGanttSchedule> {
  try {
    const raw = safeStorage.get(SCHEDULES_STORAGE_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: Record<string, TodoGanttSchedule> = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const rec = v as Record<string, unknown>
        const startDate = typeof rec.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rec.startDate)
          ? rec.startDate
          : undefined
        const endDate = typeof rec.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rec.endDate)
          ? rec.endDate
          : undefined
        if (startDate || endDate) {
          out[k] = {
            ...(startDate ? { startDate } : {}),
            ...(endDate ? { endDate } : {}),
          }
        }
      }
    }
    return out
  } catch {
    return {}
  }
}

const schedules = ref<Record<string, TodoGanttSchedule>>(loadSchedules())
const windowDays = ref<7 | 14 | 30>(14)
const offsetDays = ref<number>(-2)
const statusFilter = ref<'all' | 'active' | 'done'>('all')
const expandedId = ref<number | null>(null)
const draftStart = ref('')
const draftEnd = ref('')

function saveSchedules(): void {
  safeStorage.set(SCHEDULES_STORAGE_KEY, JSON.stringify(schedules.value))
}

function getAssignee(todo: CoupleTodo): string {
  return props.assignees[String(todo.id)] ?? todo.author ?? 'tangwz'
}

function assigneeLabel(assignee: string): string {
  if (assignee === 'shared') return '共同'
  return assignee === 'lixq' ? 'Lixq' : 'Tangwz'
}

function statusLabel(status: TodoGanttRow['status']): string {
  if (status === 'done') return '已完成'
  if (status === 'overdue') return '已逾期'
  if (status === 'upcoming') return '待开始'
  return '进行中'
}

const ganttModel = computed(() =>
  buildTodosGanttModel(props.todos, {
    windowDays: windowDays.value,
    offsetDays: offsetDays.value,
    nowMs: props.nowMs,
    reminders: props.reminders,
    schedules: schedules.value,
    getAssignee,
  }),
)

const filteredRows = computed(() => {
  return ganttModel.value.rows.filter((row) => {
    if (statusFilter.value === 'done') return row.todo.done
    if (statusFilter.value === 'active') return !row.todo.done
    return true
  })
})

function canToggle(todo: CoupleTodo): boolean {
  return props.canEditTodo(todo.id)
}

function setWindowDays(days: 7 | 14 | 30): void {
  windowDays.value = days
}

function shiftWindow(delta: number): void {
  offsetDays.value += delta
}

function resetToToday(): void {
  offsetDays.value = -2
}

function toggleExpandRow(row: TodoGanttRow): void {
  if (!props.canEditTodo(row.todo.id)) return
  if (expandedId.value === row.todo.id) {
    expandedId.value = null
    return
  }
  expandedId.value = row.todo.id
  draftStart.value = row.startDate
  draftEnd.value = row.endDate
}

function applyScheduleFor(todoId: number): void {
  if (!props.canEditTodo(todoId)) return
  const key = String(todoId)
  const s = draftStart.value.trim()
  const e = draftEnd.value.trim()
  if (!s && !e) {
    clearScheduleFor(todoId)
    return
  }
  const startDate = s && e && s > e ? e : s
  const endDate = s && e && s > e ? s : e
  schedules.value = {
    ...schedules.value,
    [key]: {
      ...(startDate ? { startDate } : {}),
      ...(endDate ? { endDate } : {}),
    },
  }
  saveSchedules()
  expandedId.value = null
}

function clearScheduleFor(todoId: number): void {
  if (!props.canEditTodo(todoId)) return
  const key = String(todoId)
  const next = { ...schedules.value }
  delete next[key]
  schedules.value = next
  saveSchedules()
  expandedId.value = null
}
</script>

<template>
  <section class="gantt-card glass" aria-label="待办甘特图">
    <!-- 顶部工具栏 -->
    <header class="gantt-toolbar">
      <div class="gantt-head-info">
        <strong class="gantt-title">甘特排期</strong>
        <span class="gantt-range">
          {{ ganttModel.windowStartDate }} ~ {{ ganttModel.windowEndDate }}
        </span>
        <span class="gantt-stat-chip glass-chip">
          已排期 {{ ganttModel.scheduledCount }}/{{ ganttModel.total }}
        </span>
        <span v-if="ganttModel.overdueCount > 0" class="gantt-stat-chip is-overdue">
          逾期 {{ ganttModel.overdueCount }}
        </span>
      </div>

      <div class="gantt-controls">
        <div class="gantt-pill-group" role="group" aria-label="时间跨度切换">
          <button
            v-for="span in ([7, 14, 30] as const)"
            :key="span"
            type="button"
            class="gantt-pill"
            :aria-pressed="windowDays === span"
            @click="setWindowDays(span)"
          >
            {{ span }}天
          </button>
        </div>

        <div class="gantt-pill-group" role="group" aria-label="时间窗口平移">
          <button type="button" class="gantt-pill" @click="shiftWindow(-windowDays)">
            ← 上一周期
          </button>
          <button
            type="button"
            class="gantt-pill"
            :disabled="offsetDays === -2"
            @click="resetToToday"
          >
            今天
          </button>
          <button type="button" class="gantt-pill" @click="shiftWindow(windowDays)">
            下一周期 →
          </button>
        </div>

        <div class="gantt-pill-group" role="group" aria-label="状态筛选">
          <button
            type="button"
            class="gantt-pill"
            :aria-pressed="statusFilter === 'all'"
            @click="statusFilter = 'all'"
          >
            全部
          </button>
          <button
            type="button"
            class="gantt-pill"
            :aria-pressed="statusFilter === 'active'"
            @click="statusFilter = 'active'"
          >
            进行中
          </button>
          <button
            type="button"
            class="gantt-pill"
            :aria-pressed="statusFilter === 'done'"
            @click="statusFilter = 'done'"
          >
            已完成
          </button>
        </div>
      </div>
    </header>

    <!-- 甘特图主体 -->
    <div v-if="filteredRows.length === 0" class="gantt-empty">
      当前筛选下暂无待办事项
    </div>

    <div v-else class="gantt-scroll">
      <div class="gantt-table" :style="{ '--gantt-days': String(windowDays) }">
        <!-- 顶部日期刻度尺 -->
        <div class="gantt-scale-row">
          <div class="gantt-task-col gantt-scale-head">事项 / 负责人</div>
          <div class="gantt-track-col gantt-scale-days">
            <div
              v-for="day in ganttModel.days"
              :key="day.dateKey"
              class="gantt-day-cell"
              :class="{ 'is-today': day.isToday, 'is-weekend': day.isWeekend }"
            >
              <span class="gantt-day-date">{{ day.label }}</span>
              <span class="gantt-day-week">{{ day.isToday ? '今天' : day.weekday }}</span>
            </div>
            <div
              v-if="ganttModel.todayPct >= 0"
              class="gantt-today-line"
              :style="{ left: `${ganttModel.todayPct}%` }"
              aria-hidden="true"
            />
          </div>
        </div>

        <!-- 任务列表行 -->
        <div
          v-for="row in filteredRows"
          :key="row.todo.id"
          class="gantt-item-group"
        >
          <div class="gantt-row" :class="{ 'is-done': row.todo.done }">
            <div class="gantt-task-col">
              <button
                v-if="canToggle(row.todo)"
                type="button"
                class="gantt-check"
                :class="{ checked: row.todo.done }"
                :aria-label="(row.todo.done ? '恢复未完成：' : '标记完成：') + row.todo.content"
                @click.stop="emit('toggle', row.todo.id)"
              >
                <span class="gantt-check-dot" :class="{ checked: row.todo.done }">
                  {{ row.todo.done ? '✓' : '' }}
                </span>
              </button>
              <span v-else class="gantt-check" aria-hidden="true">
                <span class="gantt-check-dot is-readonly" :class="{ checked: row.todo.done }">
                  {{ row.todo.done ? '✓' : '' }}
                </span>
              </span>

              <button
                type="button"
                class="gantt-task-btn"
                :disabled="!canToggle(row.todo)"
                :aria-expanded="expandedId === row.todo.id"
                :title="`点击调整排期：${row.todo.content}`"
                @click="toggleExpandRow(row)"
              >
                <span class="gantt-task-name">{{ row.todo.content }}</span>
              </button>

              <span class="gantt-assignee" :data-assignee="row.assignee">
                {{ assigneeLabel(row.assignee) }}
              </span>
            </div>

            <div
              class="gantt-track-col"
              role="button"
              :tabindex="canToggle(row.todo) ? 0 : -1"
              :aria-disabled="!canToggle(row.todo)"
              :aria-label="`${row.todo.content}：${row.startDate} 至 ${row.endDate}，共 ${row.durationDays} 天（${statusLabel(row.status)}）`"
              @click="toggleExpandRow(row)"
              @keydown.enter.prevent="toggleExpandRow(row)"
              @keydown.space.prevent="toggleExpandRow(row)"
            >
              <div class="gantt-grid-bg" aria-hidden="true">
                <span
                  v-for="day in ganttModel.days"
                  :key="day.dateKey"
                  class="gantt-grid-cell"
                  :class="{ 'is-today': day.isToday, 'is-weekend': day.isWeekend }"
                />
              </div>
              <div
                v-if="ganttModel.todayPct >= 0"
                class="gantt-today-line"
                :style="{ left: `${ganttModel.todayPct}%` }"
                aria-hidden="true"
              />
              <div
                class="gantt-bar"
                :class="[
                  `is-${row.status}`,
                  `priority-${row.priority}`,
                  { 'is-out': !row.inWindow },
                ]"
                :style="{ left: `${row.leftPct}%`, width: `${row.widthPct}%` }"
              >
                <span class="gantt-bar-label">
                  {{ row.startDate.slice(5) }} ~ {{ row.endDate.slice(5) }} · {{ row.durationDays }}d
                </span>
              </div>
            </div>
          </div>

          <!-- 展开的紧凑排期调整行 -->
          <form
            v-if="expandedId === row.todo.id"
            class="gantt-schedule-editor form-row"
            @submit.prevent="applyScheduleFor(row.todo.id)"
          >
            <label class="gantt-date-field">
              <span>开始</span>
              <input
                v-model="draftStart"
                type="date"
                class="field is-compact"
                :aria-label="`开始日期：${row.todo.content}`"
              />
            </label>
            <label class="gantt-date-field">
              <span>结束</span>
              <input
                v-model="draftEnd"
                type="date"
                class="field is-compact"
                :aria-label="`结束日期：${row.todo.content}`"
              />
            </label>
            <button type="submit" class="gantt-action-btn primary">保存排期</button>
            <button
              v-if="schedules[String(row.todo.id)]"
              type="button"
              class="gantt-action-btn"
              @click="clearScheduleFor(row.todo.id)"
            >
              恢复默认
            </button>
            <button
              type="button"
              class="gantt-action-btn"
              @click="expandedId = null"
            >
              收起
            </button>
          </form>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.gantt-card {
  padding: 18px 20px;
  display: grid;
  gap: 14px;
}

.gantt-toolbar,
.gantt-head-info,
.gantt-controls,
.gantt-pill-group,
.gantt-task-col,
.gantt-date-field {
  display: flex;
  align-items: center;
}

.gantt-toolbar {
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}

.gantt-head-info,
.gantt-controls {
  flex-wrap: wrap;
  gap: 8px;
}

.gantt-title {
  font-size: 15px;
  color: var(--text-strong);
}

.gantt-range {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.68);
  font-variant-numeric: tabular-nums;
}

.gantt-stat-chip,
.gantt-assignee,
.gantt-pill {
  border-radius: 999px;
  font-size: 12px;
}

.gantt-stat-chip {
  padding: 2px 9px;
  color: var(--text-normal);
}

.gantt-stat-chip.is-overdue {
  background: rgba(244, 63, 94, 0.18);
  border: 1px solid rgba(244, 63, 94, 0.35);
  color: #fecdd3;
}

.gantt-pill-group {
  gap: 4px;
}

.gantt-pill,
.gantt-action-btn {
  min-height: 30px;
  padding: 0 10px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
  color: var(--text-normal);
  cursor: pointer;
}

.gantt-pill[aria-pressed='true'],
.gantt-action-btn.primary {
  background: rgba(244, 114, 182, 0.18);
  border-color: rgba(244, 114, 182, 0.5);
  color: #fff;
  font-weight: 600;
}

.gantt-pill:disabled {
  opacity: 0.45;
  cursor: default;
}

.gantt-empty {
  padding: 24px 12px;
  text-align: center;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.65);
}

.gantt-scroll {
  overflow-x: auto;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(2, 6, 23, 0.18);
}

.gantt-table {
  min-width: 620px;
  display: grid;
}

.gantt-scale-row,
.gantt-row {
  display: grid;
  grid-template-columns: 220px minmax(380px, 1fr);
  align-items: stretch;
}

.gantt-scale-row {
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.03);
}

.gantt-item-group {
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.gantt-item-group:last-child {
  border-bottom: 0;
}

.gantt-task-col {
  padding: 8px 10px;
  gap: 6px;
  border-right: 1px solid rgba(255, 255, 255, 0.08);
  min-width: 0;
}

.gantt-scale-head {
  font-size: 12px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.68);
}

.gantt-check {
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  background: none;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  cursor: pointer;
}

.gantt-check-dot {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.34);
  color: #fff;
  font-size: 11px;
  display: grid;
  place-items: center;
}

.gantt-check-dot.checked {
  background: linear-gradient(145deg, #818cf8, #ec4899);
  border-color: transparent;
}

.gantt-check-dot.is-readonly {
  border-style: dashed;
  opacity: 0.5;
}

.gantt-task-btn {
  flex: 1;
  min-width: 0;
  padding: 0;
  border: 0;
  background: none;
  color: var(--text-strong);
  text-align: left;
  cursor: pointer;
}

.gantt-task-name {
  display: block;
  font-size: 13px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.gantt-row.is-done .gantt-task-name {
  color: rgba(255, 255, 255, 0.56);
  text-decoration: line-through;
}

.gantt-assignee {
  padding: 1px 7px;
  font-size: 11px;
  border: 1px solid rgba(129, 140, 248, 0.28);
  background: rgba(129, 140, 248, 0.14);
  color: #c7d2fe;
  flex-shrink: 0;
}

.gantt-assignee[data-assignee='lixq'] {
  border-color: rgba(244, 114, 182, 0.28);
  background: rgba(244, 114, 182, 0.14);
  color: #fbcfe8;
}

.gantt-assignee[data-assignee='shared'] {
  border-color: rgba(236, 72, 153, 0.42);
  background: rgba(236, 72, 153, 0.14);
  color: #fce7f3;
}

.gantt-track-col {
  position: relative;
  min-height: 40px;
  display: flex;
  align-items: center;
  cursor: pointer;
}

.gantt-scale-days,
.gantt-grid-bg {
  display: grid;
  grid-template-columns: repeat(var(--gantt-days, 14), minmax(0, 1fr));
  width: 100%;
}

.gantt-scale-days {
  cursor: default;
}

.gantt-day-cell {
  padding: 5px 2px;
  text-align: center;
  border-right: 1px solid rgba(255, 255, 255, 0.05);
  display: grid;
  gap: 1px;
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.65);
}

.gantt-day-cell.is-weekend,
.gantt-grid-cell.is-weekend {
  background: rgba(255, 255, 255, 0.02);
}

.gantt-day-cell.is-today {
  background: rgba(244, 114, 182, 0.16);
  color: #fff;
  font-weight: 600;
}

.gantt-day-date {
  font-variant-numeric: tabular-nums;
}

.gantt-grid-bg {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.gantt-grid-cell {
  border-right: 1px solid rgba(255, 255, 255, 0.04);
}

.gantt-grid-cell.is-today {
  background: rgba(244, 114, 182, 0.06);
}

.gantt-today-line {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  background: rgba(244, 114, 182, 0.78);
  box-shadow: 0 0 8px rgba(244, 114, 182, 0.6);
  pointer-events: none;
  z-index: 2;
}

.gantt-bar {
  position: relative;
  z-index: 1;
  height: 24px;
  border-radius: 999px;
  padding: 0 8px;
  display: flex;
  align-items: center;
  background: linear-gradient(90deg, rgba(99, 102, 241, 0.72), rgba(236, 72, 153, 0.72));
  border: 1px solid rgba(255, 255, 255, 0.24);
  color: #fff;
  font-size: 11px;
  overflow: hidden;
  white-space: nowrap;
  transition: left 0.25s var(--ease-soft), width 0.25s var(--ease-soft);
}

.gantt-bar.priority-medium {
  background: linear-gradient(90deg, rgba(245, 158, 11, 0.75), rgba(236, 72, 153, 0.75));
}

.gantt-bar.priority-high,
.gantt-bar.is-overdue {
  background: linear-gradient(90deg, rgba(244, 63, 94, 0.82), rgba(251, 113, 133, 0.78));
  border-color: rgba(254, 205, 211, 0.45);
}

.gantt-bar.is-upcoming {
  background: linear-gradient(90deg, rgba(56, 189, 248, 0.62), rgba(129, 140, 248, 0.65));
}

.gantt-bar.is-done {
  background: rgba(148, 163, 184, 0.28);
  border-color: rgba(255, 255, 255, 0.16);
  color: rgba(255, 255, 255, 0.72);
}

.gantt-bar.is-out {
  opacity: 0.45;
  border-style: dashed;
}

.gantt-bar-label {
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}

.gantt-schedule-editor {
  padding: 8px 12px;
  background: rgba(2, 6, 23, 0.32);
  border-top: 1px solid rgba(255, 255, 255, 0.06);
  flex-wrap: wrap;
  gap: 8px;
}

.gantt-date-field {
  gap: 6px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.74);
}

.gantt-date-field .field.is-compact {
  min-height: 32px;
  padding: 4px 8px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(2, 6, 23, 0.35);
  color: var(--text-strong);
  font-size: 12px;
}

.gantt-action-btn {
  border-radius: 8px;
  font-size: 12px;
}
</style>
