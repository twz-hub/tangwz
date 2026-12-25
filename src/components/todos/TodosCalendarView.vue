<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { CoupleTodo } from '@/lib/api'
import type { TodoPriority, TodoReminderConfig } from '@/lib/todoReminders'
import {
  buildFocusDaySummary,
  buildMonthAgendaList,
  buildTodosCalendarMonth,
  buildTodosCalendarWeek,
  buildUpcomingWindowDigest,
  computeAuthorBalanceInsight,
  computeCalendarStreakSummary,
  computeHeatmapIntensity,
  computeMonthCarryOverForecast,
  computeMonthCompletionStreakSummary,
  computeMonthDensitySummary,
  computeMonthPeakDaySummary,
  computeMonthPendingPrioritySummary,
  computeMonthPriorityBreakdown,
  computeMonthPriorityAndWeekendSplit,
  computeMonthlyWorkloadBalance,
  computeOverdueClusterSummary,
  computeOverdueDaysCount,
  computeQuickDateJumpTargets,
  computeRescheduledDueAt,
  computeSelectedDayFocusBrief,
  computeWeekCompletionMomentum,
  computeWeekPaceSummary,
  exportMonthAgendaMarkdown,
  exportMonthTodosIcs,
  filterCalendarDayItems,
  findNextFreeDay,
  formatDayDensityLabel,
  getDayAgenda,
  getOverdueTodosInMonth,
  groupCalendarTodosSmart,
  searchCalendarMonthTodos,
  stepDateKey,
  stepYearMonth,
  toLocalDateKey,
  type CalendarDayCell,
  type CalendarTodoItem,
} from '@/lib/todosCalendar'

const props = withDefaults(
  defineProps<{
    todos: CoupleTodo[]
    reminders: Record<string, TodoReminderConfig>
    habits?: Array<{ id: string; name: string; dates: string[] }>
    nowMs?: number
    authorName: (author: string) => string
    canEditTodo: (id: number) => boolean
    quickAdd: (content: string, dateKey: string) => Promise<boolean>
    adding: boolean
  }>(),
  {
    habits: () => [],
    nowMs: undefined,
  },
)

const emit = defineEmits<{
  toggle: [id: number]
  'update-due': [id: number, dueAt: string, priority: 'high' | 'medium' | 'normal']
}>()

const WEEKDAY_HEADERS = ['一', '二', '三', '四', '五', '六', '日'] as const

const effectiveNowMs = computed(() => props.nowMs ?? Date.now())
const initialDate = new Date(props.nowMs ?? Date.now())

const currentYear = ref(initialDate.getFullYear())
const currentMonth = ref(initialDate.getMonth() + 1)
const calendarMode = ref<'month' | 'week' | 'agenda'>('month')
const filterAuthor = ref<'all' | 'tangwz' | 'lixq'>('all')
const filterStatus = ref<'all' | 'pending' | 'done'>('all')
const onlyOverdue = ref(false)
const onlyHighPriority = ref(false)
const includeUnscheduledByCreated = ref(true)
const selectedDateKey = ref(toLocalDateKey(initialDate) ?? `${currentYear.value}-${String(currentMonth.value).padStart(2, '0')}-01`)
const copyAgendaHint = ref('')

const editingTodoId = ref<number | null>(null)
const draftTime = ref('18:00')
const draftPriority = ref<TodoPriority>('normal')
const quickAddTitle = ref('')
const selectedUnscheduledId = ref<string>('')
const searchQuery = ref('')

function canEditTodo(id: number): boolean {
  return props.canEditTodo(id)
}

const monthModel = computed(() =>
  buildTodosCalendarMonth({
    year: currentYear.value,
    month: currentMonth.value,
    todos: props.todos,
    reminders: props.reminders,
    habits: props.habits,
    nowMs: effectiveNowMs.value,
    includeUnscheduledByCreated: includeUnscheduledByCreated.value,
    filterAuthor: filterAuthor.value,
    filterStatus: filterStatus.value,
  }),
)

const weekModel = computed(() =>
  buildTodosCalendarWeek(monthModel.value, selectedDateKey.value),
)

const streakSummary = computed(() =>
  computeCalendarStreakSummary(monthModel.value),
)

const monthAgendaList = computed(() =>
  buildMonthAgendaList(monthModel.value),
)

const smartGroups = computed(() =>
  groupCalendarTodosSmart(monthModel.value, effectiveNowMs.value),
)

const upcomingDigest = computed(() =>
  buildUpcomingWindowDigest(monthModel.value, effectiveNowMs.value, 7),
)

const authorBalance = computed(() =>
  computeAuthorBalanceInsight(monthModel.value),
)

const priorityBreakdown = computed(() =>
  computeMonthPriorityBreakdown(monthModel.value),
)

const weekPaceSummary = computed(() =>
  computeWeekPaceSummary(weekModel.value),
)

const searchHits = computed(() =>
  searchCalendarMonthTodos(monthModel.value, searchQuery.value, 10),
)

const todayKey = computed(() => toLocalDateKey(effectiveNowMs.value) ?? '')

const overdueTodosInMonth = computed(() =>
  getOverdueTodosInMonth(monthModel.value),
)

const overdueClusterSummary = computed(() =>
  computeOverdueClusterSummary(monthModel.value, todayKey.value),
)

const monthlyWorkloadBalance = computed(() =>
  computeMonthlyWorkloadBalance(monthModel.value),
)

const monthCarryOverForecast = computed(() =>
  computeMonthCarryOverForecast(monthModel.value, todayKey.value),
)

const weekCompletionMomentum = computed(() =>
  computeWeekCompletionMomentum(weekModel.value),
)

const quickDateJumpTargets = computed(() =>
  computeQuickDateJumpTargets(monthModel.value, todayKey.value),
)

const selectedDayFocusBrief = computed(() =>
  computeSelectedDayFocusBrief(selectedDayCell.value),
)

const monthPriorityAndWeekendSplit = computed(() =>
  computeMonthPriorityAndWeekendSplit(monthModel.value),
)

const nextFreeDateKey = computed(() => {
  if (!selectedDayCell.value) return null
  return findNextFreeDay(monthModel.value, selectedDayCell.value.dateKey)
})

const monthCompletionPct = computed(() => {
  const total = monthModel.value.summary.pendingInMonth + monthModel.value.summary.doneInMonth
  return total > 0 ? Math.round((monthModel.value.summary.doneInMonth / total) * 100) : 0
})

const monthDensitySummary = computed(() =>
  computeMonthDensitySummary(monthModel.value),
)

const monthPeakDaySummary = computed(() =>
  computeMonthPeakDaySummary(monthModel.value),
)

const monthCompletionStreakSummary = computed(() =>
  computeMonthCompletionStreakSummary(monthModel.value),
)

const monthPendingPrioritySummary = computed(() =>
  computeMonthPendingPrioritySummary(monthModel.value),
)

const monthDensityLabel = computed(() => {
  const tier = monthDensitySummary.value.densityTier
  if (tier === 'packed') return '紧凑'
  if (tier === 'balanced') return '均衡'
  return '轻松'
})

const visibleGridCells = computed<CalendarDayCell[]>(() =>
  calendarMode.value === 'week' ? weekModel.value.days : monthModel.value.cells,
)

function ensureValidSelection(): void {
  const existing = getDayAgenda(monthModel.value, selectedDateKey.value)
  if (existing) return
  const todayCell = monthModel.value.cells.find((c) => c.isToday && c.inCurrentMonth)
  if (todayCell) {
    selectedDateKey.value = todayCell.dateKey
    return
  }
  const firstInMonth = monthModel.value.cells.find((c) => c.inCurrentMonth)
  if (firstInMonth) {
    selectedDateKey.value = firstInMonth.dateKey
  }
}

watch(
  () => [currentYear.value, currentMonth.value],
  () => {
    ensureValidSelection()
    editingTodoId.value = null
  },
)

const selectedDayCell = computed<CalendarDayCell | null>(() => {
  return (
    getDayAgenda(monthModel.value, selectedDateKey.value) ??
    monthModel.value.cells.find((c) => c.inCurrentMonth) ??
    monthModel.value.cells[0] ??
    null
  )
})

const focusDaySummary = computed(() =>
  buildFocusDaySummary(selectedDayCell.value),
)

const selectedDayDensityLabel = computed(() =>
  formatDayDensityLabel(selectedDayCell.value),
)

const selectedDayItems = computed(() => {
  const items = selectedDayCell.value?.items ?? []
  return filterCalendarDayItems(items, {
    onlyOverdue: onlyOverdue.value,
    onlyHighPriority: onlyHighPriority.value,
  })
})

const editableSelectedDayItems = computed(() =>
  selectedDayCell.value?.items.filter((item) => !item.done && props.canEditTodo(item.id)) ?? [],
)

const editableOverdueTodosInMonth = computed(() =>
  overdueTodosInMonth.value.filter((item) => props.canEditTodo(item.id)),
)

const unscheduledTodos = computed(() => {
  return props.todos.filter((todo) => {
    if (todo.done) return false
    const dueAt = props.reminders[String(todo.id)]?.dueAt?.trim()
    return !dueAt
  })
})

function shiftPeriod(delta: number): void {
  if (calendarMode.value === 'week') {
    const nextDateKey = stepDateKey(selectedDateKey.value, delta * 7)
    const parts = nextDateKey.split('-').map(Number)
    if (parts.length === 3 && Number.isInteger(parts[0]) && Number.isInteger(parts[1])) {
      currentYear.value = parts[0]!
      currentMonth.value = parts[1]!
    }
    selectedDateKey.value = nextDateKey
    return
  }
  const next = stepYearMonth(currentYear.value, currentMonth.value, delta)
  currentYear.value = next.year
  currentMonth.value = next.month
}

function jumpToToday(): void {
  const now = new Date(effectiveNowMs.value)
  currentYear.value = now.getFullYear()
  currentMonth.value = now.getMonth() + 1
  const todayKey = toLocalDateKey(now)
  if (todayKey) selectedDateKey.value = todayKey
}

function selectCell(cell: CalendarDayCell): void {
  selectedDateKey.value = cell.dateKey
  editingTodoId.value = null
  if (!cell.inCurrentMonth) {
    const parts = cell.dateKey.split('-')
    const y = Number(parts[0])
    const m = Number(parts[1])
    if (Number.isInteger(y) && Number.isInteger(m)) {
      currentYear.value = y
      currentMonth.value = m
    }
  }
}

function onCellKeydown(event: KeyboardEvent, index: number): void {
  let offset = 0
  if (event.key === 'ArrowLeft') offset = -1
  else if (event.key === 'ArrowRight') offset = 1
  else if (event.key === 'ArrowUp') offset = -7
  else if (event.key === 'ArrowDown') offset = 7
  else return

  event.preventDefault()
  const cells = visibleGridCells.value
  const nextIdx = index + offset
  if (nextIdx >= 0 && nextIdx < cells.length) {
    const target = cells[nextIdx]
    if (target) selectCell(target)
    return
  }

  const currentCell = cells[index]
  if (!currentCell) return
  const nextKey = stepDateKey(currentCell.dateKey, offset)
  const parts = nextKey.split('-').map(Number)
  if (parts.length === 3) {
    currentYear.value = parts[0]!
    currentMonth.value = parts[1]!
  }
  selectedDateKey.value = nextKey
}

function openDueEditor(item: CalendarTodoItem): void {
  if (!props.canEditTodo(item.id)) return
  if (editingTodoId.value === item.id) {
    editingTodoId.value = null
    return
  }
  editingTodoId.value = item.id
  draftTime.value = item.timeLabel ?? '18:00'
  draftPriority.value = item.priority
}

function saveDueEditor(item: CalendarTodoItem): void {
  if (!props.canEditTodo(item.id)) return
  const time = /^\d{2}:\d{2}$/.test(draftTime.value.trim()) ? draftTime.value.trim() : '18:00'
  const dueAt = `${item.dateKey}T${time}`
  emit('update-due', item.id, dueAt, draftPriority.value)
  editingTodoId.value = null
}

function quickRescheduleItem(item: CalendarTodoItem, deltaDays: number): void {
  if (!props.canEditTodo(item.id)) return
  const dueAt = computeRescheduledDueAt(item.dateKey, item.timeLabel, deltaDays)
  emit('update-due', item.id, dueAt, item.priority)
}

function batchPostponeDayPending(deltaDays: number): void {
  const day = selectedDayCell.value
  if (!day) return
  for (const item of day.items) {
    if (item.done) continue
    quickRescheduleItem(item, deltaDays)
  }
}

async function copyMonthAgenda(): Promise<void> {
  const md = exportMonthAgendaMarkdown(monthModel.value, props.authorName)
  try {
    await navigator.clipboard.writeText(md)
    copyAgendaHint.value = '已复制日程 Markdown'
    setTimeout(() => {
      copyAgendaHint.value = ''
    }, 2000)
  } catch {
    copyAgendaHint.value = '复制失败'
  }
}

function downloadMonthIcs(): void {
  const ics = exportMonthTodosIcs(monthModel.value, { authorName: props.authorName })
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `todos-${monthModel.value.year}-${String(monthModel.value.month).padStart(2, '0')}.ics`
  link.click()
  URL.revokeObjectURL(url)
}

function postponeDayToNextFreeDay(): void {
  const day = selectedDayCell.value
  const targetKey = nextFreeDateKey.value
  if (!day || !targetKey) return
  for (const item of day.items) {
    if (item.done || !props.canEditTodo(item.id)) continue
    const time = item.timeLabel ?? '18:00'
    emit('update-due', item.id, `${targetKey}T${time}`, item.priority)
  }
}

function rescueOverdueToToday(): void {
  const targetKey = todayKey.value
  if (!targetKey) return
  for (const item of editableOverdueTodosInMonth.value) {
    const time = item.timeLabel ?? '18:00'
    emit('update-due', item.id, `${targetKey}T${time}`, item.priority)
  }
  onlyOverdue.value = false
}

function scheduleTodoToSelectedDay(todoId?: number): void {
  const day = selectedDayCell.value
  if (!day) return
  const id = typeof todoId === 'number' ? todoId : Number(selectedUnscheduledId.value)
  if (!Number.isInteger(id) || id <= 0) return
  if (!props.canEditTodo(id)) return
  const existingPriority = props.reminders[String(id)]?.priority ?? 'normal'
  emit('update-due', id, `${day.dateKey}T18:00`, existingPriority)
  if (!todoId) selectedUnscheduledId.value = ''
}

async function submitQuickAdd(): Promise<void> {
  const content = quickAddTitle.value.trim()
  const day = selectedDayCell.value
  if (!content || !day || props.adding) return
  const draft = quickAddTitle.value
  const succeeded = await props.quickAdd(content, day.dateKey)
  if (succeeded && quickAddTitle.value === draft) quickAddTitle.value = ''
}

function priorityLabel(p: TodoPriority): string {
  if (p === 'high') return '紧急'
  if (p === 'medium') return '重要'
  return '普通'
}
</script>

<template>
  <section class="cal-card glass" aria-label="待办日历视图">
    <!-- 月历/周历顶栏 -->
    <header class="cal-toolbar">
      <div class="cal-nav-group">
        <strong class="cal-month-title">
          {{ calendarMode === 'week' ? `${monthModel.monthLabel} · 周视图 (${weekModel.weekLabel})` : monthModel.monthLabel }}
        </strong>
        <span class="cal-pill">
          {{ calendarMode === 'week' ? '周视图' : calendarMode === 'agenda' ? '日程视图' : '月视图' }}
        </span>
        <div class="cal-pill-group" role="group" aria-label="周期切换">
          <button type="button" class="cal-pill" @click="shiftPeriod(-1)">
            {{ calendarMode === 'week' ? '← 上一周' : '← 上个月' }}
          </button>
          <button type="button" class="cal-pill" @click="jumpToToday">今天</button>
          <button
            v-if="filterAuthor !== 'all' || filterStatus !== 'all' || onlyOverdue || onlyHighPriority || searchQuery.trim().length > 0"
            type="button"
            class="cal-pill"
            @click="filterAuthor = 'all'; filterStatus = 'all'; onlyOverdue = false; onlyHighPriority = false; searchQuery = ''"
          >
            重置筛选
          </button>
          <button type="button" class="cal-pill" @click="shiftPeriod(1)">
            {{ calendarMode === 'week' ? '下一周 →' : '下个月 →' }}
          </button>
        </div>

        <div class="cal-pill-group" role="group" aria-label="日历粒度切换">
          <button
            type="button"
            class="cal-pill"
            :aria-pressed="calendarMode === 'month'"
            @click="calendarMode = 'month'"
          >
            月视图
          </button>
          <button
            type="button"
            class="cal-pill"
            :aria-pressed="calendarMode === 'week'"
            @click="calendarMode = 'week'"
          >
            周视图
          </button>
          <button
            type="button"
            class="cal-pill"
            :aria-pressed="calendarMode === 'agenda'"
            @click="calendarMode = 'agenda'"
          >
            日程流
          </button>
        </div>
      </div>

      <div class="cal-filter-group">
        <div class="cal-pill-group" role="group" aria-label="归属人筛选">
          <button
            type="button"
            class="cal-pill"
            :aria-pressed="filterAuthor === 'all'"
            @click="filterAuthor = 'all'"
          >
            双人
          </button>
          <button
            type="button"
            class="cal-pill"
            :aria-pressed="filterAuthor === 'tangwz'"
            @click="filterAuthor = 'tangwz'"
          >
            {{ authorName('tangwz') }}
          </button>
          <button
            type="button"
            class="cal-pill"
            :aria-pressed="filterAuthor === 'lixq'"
            @click="filterAuthor = 'lixq'"
          >
            {{ authorName('lixq') }}
          </button>
        </div>

        <div class="cal-pill-group" role="group" aria-label="状态筛选">
          <button
            type="button"
            class="cal-pill"
            :aria-pressed="filterStatus === 'all'"
            @click="filterStatus = 'all'"
          >
            全部
          </button>
          <button
            type="button"
            class="cal-pill"
            :aria-pressed="filterStatus === 'pending'"
            @click="filterStatus = 'pending'"
          >
            待办
          </button>
          <button
            type="button"
            class="cal-pill"
            :aria-pressed="filterStatus === 'done'"
            @click="filterStatus = 'done'"
          >
            已完成
          </button>
        </div>

        <button
          type="button"
          class="cal-pill"
          :aria-pressed="includeUnscheduledByCreated"
          @click="includeUnscheduledByCreated = !includeUnscheduledByCreated"
        >
          显示创建日
        </button>

        <button type="button" class="cal-pill" @click="copyMonthAgenda">
          {{ copyAgendaHint || '导出月历清单' }}
        </button>

        <button type="button" class="cal-pill" @click="downloadMonthIcs">
          导出 .ics
        </button>

        <input
          v-model="searchQuery"
          type="search"
          class="cal-search-input"
          placeholder="搜本月待办…"
          aria-label="搜索本月待办事项"
        />
      </div>
    </header>

    <div class="cal-focus-strip" role="region" aria-label="日历快捷焦点">
      <button type="button" class="cal-pill" @click="jumpToToday">
        今日焦点
      </button>
      <button
        type="button"
        class="cal-pill"
        :class="{ 'is-active': onlyOverdue }"
        :aria-pressed="onlyOverdue"
        @click="onlyOverdue = !onlyOverdue"
      >
        仅看逾期
      </button>
      <button
        type="button"
        class="cal-pill"
        :class="{ 'is-active': onlyHighPriority }"
        :aria-pressed="onlyHighPriority"
        @click="onlyHighPriority = !onlyHighPriority"
      >
        仅看高优
      </button>
      <span class="cal-focus-meta">
        本月未完成 {{ monthModel.summary.pendingInMonth }} 项
      </span>
    </div>

    <!-- 月度统计摘要条 -->
    <div class="cal-summary-bar" aria-label="月度待办统计摘要">
      <span class="cal-stat-chip glass-chip">
        本月事项 <b>{{ monthModel.summary.totalScheduledInMonth }}</b>
      </span>
      <span class="cal-stat-chip glass-chip">
        待完成 <b>{{ monthModel.summary.pendingInMonth }}</b>
      </span>
      <span class="cal-stat-chip glass-chip">
        已完成 <b>{{ monthModel.summary.doneInMonth }}</b>
      </span>
      <span
        class="cal-stat-chip glass-chip"
        :class="{ 'is-overdue': monthModel.summary.overdueInMonth > 0 }"
      >
        已逾期 <b>{{ monthModel.summary.overdueInMonth }}</b>
      </span>
      <span class="cal-stat-chip glass-chip">
        月度密度 <b>{{ monthDensityLabel }}</b> ({{ monthDensitySummary.activeDays }}/{{ monthDensitySummary.totalDaysInMonth }}天)
      </span>
      <span
        v-if="monthPeakDaySummary.peakDateKey"
        class="cal-stat-chip glass-chip"
      >
        峰值日 <b>{{ monthPeakDaySummary.peakDateKey.slice(5) }}</b> ({{ monthPeakDaySummary.peakTotalCount }}项)
      </span>
      <span
        v-if="monthCompletionStreakSummary.longestDoneStreak > 0"
        class="cal-stat-chip glass-chip"
      >
        最长连击 <b>{{ monthCompletionStreakSummary.longestDoneStreak }}天</b>
      </span>
      <span
        v-if="monthPendingPrioritySummary.highPendingCount > 0"
        class="cal-stat-chip glass-chip"
      >
        高优待办 <b>{{ monthPendingPrioritySummary.highPendingCount }}项</b> ({{ monthPendingPrioritySummary.highPrioritySharePct }}%)
      </span>
      <button
        type="button"
        class="cal-pill is-mini"
        :aria-pressed="filterStatus === 'pending'"
        @click="filterStatus = filterStatus === 'pending' ? 'all' : 'pending'"
      >
        {{ filterStatus === 'pending' ? '显示全部状态' : `仅看未完成 (${monthModel.summary.pendingInMonth})` }}
      </button>
      <button
        v-if="overdueTodosInMonth.length > 0"
        type="button"
        class="cal-pill is-mini"
        :aria-pressed="onlyOverdue"
        @click="onlyOverdue = !onlyOverdue"
      >
        {{ onlyOverdue ? '显示全部日程' : `仅看逾期 (${overdueTodosInMonth.length})` }}
      </button>
      <button
        type="button"
        class="cal-pill is-mini"
        :aria-pressed="onlyHighPriority"
        @click="onlyHighPriority = !onlyHighPriority"
      >
        {{ onlyHighPriority ? '取消仅看紧急' : '仅看紧急' }}
      </button>
      <button
        v-if="overdueTodosInMonth.length > 0 && todayKey"
        type="button"
        class="cal-pill is-mini"
        title="将本月所有逾期未完成待办顺延至今天"
        :disabled="editableOverdueTodosInMonth.length === 0"
        @click="rescueOverdueToToday"
      >
        逾期移至今日
      </button>
      <span class="cal-stat-chip glass-chip">
        活跃天数 <b>{{ monthModel.summary.activeDaysCount }}</b>
      </span>
      <span class="cal-stat-chip glass-chip">
        习惯打卡 <b>{{ monthModel.summary.habitCheckinTotal }}</b> 次
      </span>
      <span v-if="streakSummary.longestActiveStreak > 0" class="cal-stat-chip glass-chip">
        最长连胜 <b>{{ streakSummary.longestActiveStreak }}</b> 天
      </span>
      <span class="cal-stat-chip glass-chip cal-completion-chip" :title="`已完成 ${monthModel.summary.doneInMonth} / 待办 ${monthModel.summary.pendingInMonth}`">
        本月完成率 <b>{{ monthCompletionPct }}%</b>
        <span class="cal-progress-track" aria-hidden="true">
          <span class="cal-progress-fill" :style="{ width: `${monthCompletionPct}%` }" />
        </span>
      </span>
      <button
        v-if="todayKey && selectedDateKey !== todayKey"
        type="button"
        class="cal-pill is-mini cal-today-jump"
        @click="jumpToToday"
      >
        回到今日 ({{ todayKey.slice(5) }})
      </button>
      <span class="cal-stat-chip glass-chip">
        完成率 <b>{{ monthCompletionPct }}%</b>
      </span>
      <span v-if="smartGroups.upcoming.length > 0" class="cal-stat-chip glass-chip">
        近7日待办 <b>{{ smartGroups.upcoming.length }}</b>
      </span>
      <span
        v-if="authorBalance.tangwz.total > 0 || authorBalance.lixq.total > 0"
        class="cal-stat-chip glass-chip"
      >
        协作 {{ authorName('tangwz') }} <b>{{ authorBalance.tangwz.pending }}</b> · {{ authorName('lixq') }} <b>{{ authorBalance.lixq.pending }}</b>
      </span>
      <span class="cal-stat-chip glass-chip">
        {{ focusDaySummary.recommendedAction }}
      </span>
      <span v-if="calendarMode === 'week'" class="cal-stat-chip glass-chip">
        本周空闲日 <b>{{ weekModel.freeDays.length }}</b> 天
      </span>
      <span v-if="priorityBreakdown.totalPending > 0" class="cal-stat-chip glass-chip">
        待办优先级 紧急 <b>{{ priorityBreakdown.high }}</b> · 重要 <b>{{ priorityBreakdown.medium }}</b> · 普通 <b>{{ priorityBreakdown.normal }}</b>
      </span>
      <span class="cal-stat-chip glass-chip">
        选中日负荷 <b>{{ selectedDayDensityLabel }}</b>
      </span>
      <span
        v-if="overdueClusterSummary.totalOverdue > 0"
        class="cal-stat-chip glass-chip is-overdue"
      >
        逾期集中 <b>{{ overdueClusterSummary.overdueDaysCount }}</b> 天
        <template v-if="overdueClusterSummary.maxOverdueAgeDays > 0">
          · 最久 <b>{{ overdueClusterSummary.maxOverdueAgeDays }}</b> 天
        </template>
      </span>
      <span class="cal-stat-chip glass-chip">
        月度节奏 <b>{{ monthlyWorkloadBalance.balanceHint }}</b>
        <template v-if="monthlyWorkloadBalance.heavyOrOverloadDays > 0">
          · 高负荷 <b>{{ monthlyWorkloadBalance.heavyOrOverloadDays }}</b> 天
        </template>
      </span>
      <span
        v-if="monthCarryOverForecast.overdueCarryOverCount > 0 || monthCarryOverForecast.activeCompletionStreakDays > 0"
        class="cal-stat-chip glass-chip"
      >
        连续完成 <b>{{ monthCarryOverForecast.activeCompletionStreakDays }}</b> 天
        <template v-if="monthCarryOverForecast.overdueCarryOverCount > 0">
          · 待结转 <b>{{ monthCarryOverForecast.overdueCarryOverCount }}</b> 项
        </template>
      </span>
      <span
        v-if="calendarMode === 'week' && (weekPaceSummary.weekPending > 0 || weekPaceSummary.weekDone > 0)"
        class="cal-stat-chip glass-chip"
      >
        本周完成率 <b>{{ weekCompletionMomentum.completionPct }}%</b>
        · 活跃 <b>{{ weekCompletionMomentum.activeDaysCount }}</b> 天
      </span>
      <button
        v-if="quickDateJumpTargets.firstOverdueDateKey"
        type="button"
        class="cal-stat-chip glass-chip"
        @click="selectedDateKey = quickDateJumpTargets.firstOverdueDateKey"
      >
        跳至首个逾期 ({{ quickDateJumpTargets.firstOverdueDateKey.slice(5) }})
      </button>
      <button
        v-else-if="quickDateJumpTargets.nextPendingDateKey"
        type="button"
        class="cal-stat-chip glass-chip"
        @click="selectedDateKey = quickDateJumpTargets.nextPendingDateKey"
      >
        跳至最近待办 ({{ quickDateJumpTargets.nextPendingDateKey.slice(5) }})
      </button>
      <span class="cal-stat-chip glass-chip">
        本周进度 <b>{{ weekPaceSummary.weekCompletionPct }}%</b>
        <template v-if="weekPaceSummary.busiestDateKey">
          · 最忙 {{ weekPaceSummary.busiestDateKey.slice(5) }} ({{ weekPaceSummary.busiestCount }})
        </template>
      </span>
      <span
        v-if="monthPriorityAndWeekendSplit.highPriorityPendingInMonth > 0 || monthPriorityAndWeekendSplit.weekendPendingCount > 0"
        class="cal-stat-chip glass-chip"
      >
        高优待办 <b>{{ monthPriorityAndWeekendSplit.highPriorityPendingInMonth }}</b>
        · 周末占比 <b>{{ monthPriorityAndWeekendSplit.weekendSharePct }}%</b>
      </span>
      <span
        v-if="selectedDayFocusBrief.totalCount > 0"
        class="cal-stat-chip glass-chip"
      >
        选中日完成 <b>{{ selectedDayFocusBrief.completionPct }}%</b>
        <template v-if="selectedDayFocusBrief.highPriorityPendingCount > 0">
          · 高优 <b>{{ selectedDayFocusBrief.highPriorityPendingCount }}</b>
        </template>
      </span>
    </div>

    <!-- 本月关键词检索结果条 -->
    <div v-if="searchQuery.trim()" class="cal-search-strip" aria-label="本月待办搜索结果">
      <span class="cal-sub-label">搜索 “{{ searchQuery.trim() }}”：</span>
      <span v-if="searchHits.length === 0" class="cal-sub-label">本月暂无匹配事项</span>
      <button
        v-for="hit in searchHits"
        :key="`${hit.dateKey}-${hit.item.id}`"
        type="button"
        class="cal-pill is-mini"
        :aria-pressed="selectedDayCell?.dateKey === hit.dateKey"
        @click="selectedDateKey = hit.dateKey"
      >
        {{ hit.dateKey.slice(5) }} · {{ hit.item.content }}
      </button>
      <button type="button" class="cal-pill is-mini" @click="searchQuery = ''">清空</button>
    </div>

    <!-- 主体：左/上 日历网格 + 右/下 选中日期日程栏 -->
    <div class="cal-body">
      <div class="cal-grid-wrap">
        <template v-if="calendarMode === 'agenda'">
          <div class="cal-agenda-stream" aria-label="月度日程流">
            <div v-if="monthAgendaList.length === 0" class="cal-empty">
              本月暂无排期或打卡记录
            </div>
            <button
              v-for="day in monthAgendaList"
              :key="day.dateKey"
              type="button"
              class="cal-stream-row"
              :class="{ 'is-selected': selectedDayCell?.dateKey === day.dateKey, 'is-today': day.isToday }"
              @click="selectedDateKey = day.dateKey"
            >
              <div class="cal-stream-head">
                <span class="cal-day-num">{{ day.dateKey }}</span>
                <span v-if="day.isToday" class="cal-today-tag">今</span>
                <span class="cal-agenda-meta">
                  完成 {{ day.doneCount }}/{{ day.pendingCount + day.doneCount }}
                </span>
                <span v-if="day.habitCheckins.length > 0" class="cal-habit-star">
                  ✨{{ day.habitCheckins.length }}
                </span>
              </div>
              <div class="cal-stream-items">
                <span
                  v-for="item in day.items.slice(0, 3)"
                  :key="item.id"
                  class="cal-preview-line"
                  :class="{ 'is-done': item.done, 'is-urgent': !item.done && (item.isOverdue || item.priority === 'high') }"
                >
                  {{ item.done ? '✓' : '○' }} {{ item.content }}
                </span>
                <span v-if="day.items.length > 3" class="cal-preview-more">+{{ day.items.length - 3 }} 项</span>
              </div>
            </button>
          </div>
        </template>

        <template v-else>
        <div class="cal-weekdays" aria-hidden="true">
          <span v-for="w in WEEKDAY_HEADERS" :key="w" class="cal-weekday">{{ w }}</span>
        </div>

        <div
          class="cal-grid"
          :class="{ 'is-week': calendarMode === 'week' }"
          role="grid"
          :aria-label="monthModel.monthLabel"
        >
          <button
            v-for="(cell, idx) in visibleGridCells"
            :key="cell.dateKey"
            type="button"
            role="gridcell"
            class="cal-cell"
            :data-workload="cell.workloadLevel"
            :data-heatmap="computeHeatmapIntensity(cell).level"
            :class="{
              'is-outside': !cell.inCurrentMonth,
              'is-today': cell.isToday,
              'is-weekend': cell.isWeekend,
              'is-selected': selectedDayCell?.dateKey === cell.dateKey,
              'has-overdue': cell.overdueCount > 0,
            }"
            :aria-selected="selectedDayCell?.dateKey === cell.dateKey"
            :aria-label="`${cell.dateKey}，待办 ${cell.pendingCount} 项，已完成 ${cell.doneCount} 项`"
            @click="selectCell(cell)"
            @keydown="onCellKeydown($event, idx)"
          >
            <div class="cal-cell-top">
              <span class="cal-day-num">{{ cell.dayOfMonth }}</span>
              <span v-if="cell.isToday" class="cal-today-tag">今</span>
              <span
                v-if="cell.habitCheckins.length > 0"
                class="cal-habit-star"
                :title="`习惯打卡：${cell.habitCheckins.join('、')}`"
              >
                ✨{{ cell.habitCheckins.length }}
              </span>
            </div>

            <div class="cal-cell-badges">
              <span
                v-if="cell.overdueCount > 0 || cell.highPriorityCount > 0"
                class="cal-dot is-urgent"
                :title="`紧急/逾期 ${Math.max(cell.overdueCount, cell.highPriorityCount)} 项`"
              >
                {{ Math.max(cell.overdueCount, cell.highPriorityCount) }}
              </span>
              <span
                v-if="cell.pendingCount > 0"
                class="cal-dot is-pending"
                :title="`待完成 ${cell.pendingCount} 项`"
              >
                {{ cell.pendingCount }}
              </span>
              <span
                v-if="cell.doneCount > 0"
                class="cal-dot is-done"
                :title="`已完成 ${cell.doneCount} 项`"
              >
                {{ cell.doneCount }}
              </span>
            </div>

            <div v-if="cell.items.length > 0" class="cal-cell-previews">
              <span
                v-for="preview in cell.items.slice(0, calendarMode === 'week' ? 4 : 2)"
                :key="preview.id"
                class="cal-preview-line"
                :class="{
                  'is-done': preview.done,
                  'is-urgent': !preview.done && (preview.isOverdue || preview.priority === 'high'),
                }"
              >
                {{ preview.content }}
              </span>
              <span v-if="cell.items.length > (calendarMode === 'week' ? 4 : 2)" class="cal-preview-more">
                +{{ cell.items.length - (calendarMode === 'week' ? 4 : 2) }} 项
              </span>
            </div>
          </button>
        </div>
        </template>
      </div>

      <!-- 选中日期详情与日程侧栏 -->
      <aside v-if="selectedDayCell" class="cal-agenda" aria-label="选中日期日程">
        <div class="cal-agenda-head">
          <div>
            <strong class="cal-agenda-date">{{ selectedDayCell.dateKey }}</strong>
            <span v-if="selectedDayCell.isToday" class="cal-badge is-today">今天</span>
          </div>
          <span class="cal-agenda-meta">
            待办 {{ selectedDayCell.pendingCount }} · 完成 {{ selectedDayCell.doneCount }}
          </span>
        </div>

        <!-- 当日批量顺延快捷栏 -->
        <div v-if="selectedDayCell.pendingCount > 0" class="cal-pill-group">
          <span class="cal-sub-label">当日待办快捷调期：</span>
          <button type="button" class="cal-pill is-mini" :disabled="editableSelectedDayItems.length === 0" @click="batchPostponeDayPending(1)">
            全部顺延 +1天
          </button>
          <button type="button" class="cal-pill is-mini" :disabled="editableSelectedDayItems.length === 0" @click="batchPostponeDayPending(7)">
            顺延至下周
          </button>
          <button
            v-if="nextFreeDateKey"
            type="button"
            class="cal-pill is-mini"
            :title="`移至本月下一个空闲日 ${nextFreeDateKey}`"
            :disabled="editableSelectedDayItems.length === 0"
            @click="postponeDayToNextFreeDay"
          >
            移至空闲日 ({{ nextFreeDateKey.slice(5) }})
          </button>
        </div>

        <!-- 当日习惯打卡 -->
        <div v-if="selectedDayCell.habitCheckins.length > 0" class="cal-habit-box">
          <span class="cal-sub-label">✨ 当日已打卡习惯</span>
          <div class="cal-habit-tags">
            <span v-for="hName in selectedDayCell.habitCheckins" :key="hName" class="cal-badge is-habit">
              ✓ {{ hName }}
            </span>
          </div>
        </div>

        <!-- 当日事项列表 -->
        <div v-if="selectedDayItems.length === 0" class="cal-empty">
          {{ onlyOverdue || onlyHighPriority ? '当前筛选下暂无匹配事项' : '当日暂无排期事项，可在下方快速新建或排期' }}
        </div>

        <ul v-else class="cal-agenda-list">
          <li
            v-for="item in selectedDayItems"
            :key="item.id"
            class="cal-agenda-item"
            :class="{ 'is-done': item.done, 'is-overdue': item.isOverdue }"
          >
            <div class="cal-item-row">
              <button
                type="button"
                class="cal-check"
                :disabled="!canEditTodo(item.id)"
                :aria-label="`${item.done ? '恢复未完成' : '标记完成'}：${item.content}`"
                @click="emit('toggle', item.id)"
              >
                <span class="cal-check-dot" :class="{ checked: item.done }">
                  {{ item.done ? '✓' : '' }}
                </span>
              </button>

              <div class="cal-item-info">
                <span class="cal-item-title">{{ item.content }}</span>
                <div class="cal-item-tags">
                  <span class="cal-badge" :data-author="item.author">{{ authorName(item.author) }}</span>
                  <span class="cal-badge" :data-priority="item.priority">{{ priorityLabel(item.priority) }}</span>
                  <span v-if="item.timeLabel" class="cal-badge">{{ item.timeLabel }}</span>
                  <span v-else-if="item.source === 'created'" class="cal-badge">创建日</span>
                  <span v-if="item.isOverdue" class="cal-badge is-overdue">
                    {{ computeOverdueDaysCount(item.dateKey, todayKey) > 0 ? `逾期 ${computeOverdueDaysCount(item.dateKey, todayKey)} 天` : '已逾期' }}
                  </span>
                </div>
              </div>

              <button
                v-if="!item.done"
                type="button"
                class="cal-pill is-mini"
                title="顺延到明天"
                :disabled="!canEditTodo(item.id)"
                @click="quickRescheduleItem(item, 1)"
              >
                +1d
              </button>

              <button
                type="button"
                class="cal-pill is-mini"
                :aria-expanded="editingTodoId === item.id"
                :disabled="!canEditTodo(item.id)"
                @click="openDueEditor(item)"
              >
                {{ editingTodoId === item.id ? '收起' : '排期' }}
              </button>
            </div>

            <form
              v-if="editingTodoId === item.id"
              class="cal-item-editor form-row"
              @submit.prevent="saveDueEditor(item)"
            >
              <input
                v-model="draftTime"
                type="time"
                class="field is-compact"
                :aria-label="`时间：${item.content}`"
              />
              <select
                v-model="draftPriority"
                class="field is-compact"
                :aria-label="`优先级：${item.content}`"
              >
                <option value="normal">普通</option>
                <option value="medium">重要</option>
                <option value="high">紧急</option>
              </select>
              <button type="submit" class="cal-pill is-primary">保存</button>
            </form>
          </li>
        </ul>

        <!-- 近7日速览（点击跳转） -->
        <div v-if="upcomingDigest.byDay.length > 0" class="cal-upcoming-box">
          <span class="cal-sub-label">
            近 7 日速览（共 {{ upcomingDigest.totalUpcoming }} 项<template v-if="upcomingDigest.highPriorityCount > 0"> · 紧急 {{ upcomingDigest.highPriorityCount }}</template>）
          </span>
          <div class="cal-pill-group">
            <button
              v-for="uDay in upcomingDigest.byDay"
              :key="uDay.dateKey"
              type="button"
              class="cal-pill is-mini"
              :aria-pressed="selectedDayCell?.dateKey === uDay.dateKey"
              :title="uDay.topItemContent"
              @click="selectedDateKey = uDay.dateKey"
            >
              {{ uDay.dateKey.slice(5) }} ({{ uDay.pendingCount }})
            </button>
          </div>
        </div>

        <!-- 按日快速安排：新建事项 + 一键排入未排期事项 -->
        <div class="cal-quick-panel">
          <form class="form-row" @submit.prevent="submitQuickAdd">
            <input
              v-model="quickAddTitle"
              type="text"
              class="field"
              :placeholder="`在 ${selectedDayCell.dateKey} 新建并排期事项…`"
              :aria-label="`在 ${selectedDayCell.dateKey} 新建待办事项`"
              :disabled="adding"
            />
            <button type="submit" class="cal-pill is-primary" :disabled="adding || !quickAddTitle.trim()">
              {{ adding ? '添加中…' : '新建排期' }}
            </button>
          </form>

          <div v-if="unscheduledTodos.length > 0" class="cal-unscheduled-box">
            <span class="cal-sub-label">将未设提醒待办排入 {{ selectedDayCell.dateKey }} (18:00)</span>
            <div class="form-row">
              <select
                v-model="selectedUnscheduledId"
                class="field"
                aria-label="选择未排期待办事项"
              >
                <option value="">选择待排期事项（共 {{ unscheduledTodos.length }} 项）…</option>
                <option v-for="u in unscheduledTodos" :key="u.id" :value="String(u.id)">
                  {{ u.content }}（{{ authorName(u.author) }}）
                </option>
              </select>
              <button
                type="button"
                class="cal-pill is-primary"
                :disabled="!selectedUnscheduledId || !canEditTodo(Number(selectedUnscheduledId))"
                @click="scheduleTodoToSelectedDay()"
              >
                排入该日
              </button>
            </div>
          </div>
        </div>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.cal-card { padding: 18px 20px; display: grid; gap: 14px; }
.cal-toolbar, .cal-nav-group, .cal-filter-group, .cal-pill-group, .cal-summary-bar, .cal-cell-top, .cal-cell-badges, .cal-agenda-head, .cal-habit-tags, .cal-item-row, .cal-item-tags {
  display: flex; align-items: center; flex-wrap: wrap; gap: 8px;
}
.cal-toolbar, .cal-agenda-head, .cal-cell-top { justify-content: space-between; }
.cal-month-title, .cal-agenda-date { font-size: 15px; color: var(--text-strong); font-variant-numeric: tabular-nums; }
.cal-pill, .cal-stat-chip, .cal-badge, .cal-dot { border-radius: 999px; font-size: 12px; }
.cal-pill {
  min-height: 28px; padding: 0 10px; border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04); color: var(--text-normal); cursor: pointer;
}
.cal-pill[aria-pressed='true'], .cal-pill.is-primary {
  background: rgba(244, 114, 182, 0.18); border-color: rgba(244, 114, 182, 0.5); color: #fff; font-weight: 600;
}
.cal-pill:disabled { opacity: 0.45; cursor: default; }
.cal-pill.is-mini { min-height: 24px; padding: 0 8px; font-size: 11px; }
.cal-stat-chip { padding: 3px 10px; color: var(--text-normal); font-variant-numeric: tabular-nums; }
.cal-stat-chip.is-overdue, .cal-badge.is-overdue {
  background: rgba(244, 63, 94, 0.18); border: 1px solid rgba(244, 63, 94, 0.4); color: #fecdd3;
}
.cal-body { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(280px, 1fr); gap: 14px; align-items: start; }
.cal-grid-wrap, .cal-agenda {
  border-radius: 14px; border: 1px solid rgba(255, 255, 255, 0.08); background: rgba(2, 6, 23, 0.2); padding: 10px;
}
.cal-weekdays, .cal-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; }
.cal-weekdays { margin-bottom: 6px; text-align: center; font-size: 12px; color: rgba(255, 255, 255, 0.62); }
.cal-cell {
  min-height: 76px; padding: 6px; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.07);
  background: rgba(255, 255, 255, 0.02); color: var(--text-normal); text-align: left;
  display: flex; flex-direction: column; gap: 4px; cursor: pointer;
}
.cal-grid.is-week .cal-cell { min-height: 120px; }
.cal-cell[data-workload='moderate'] { background: rgba(129, 140, 248, 0.06); }
.cal-cell[data-workload='heavy'], .cal-cell[data-workload='overload'] { background: rgba(244, 114, 182, 0.09); }
.cal-cell[data-heatmap='3'] { box-shadow: inset 0 -2px 0 rgba(52, 211, 153, 0.35); }
.cal-cell[data-heatmap='4'] { box-shadow: inset 0 -2px 0 rgba(52, 211, 153, 0.65); }
.cal-agenda-stream { display: grid; gap: 8px; max-height: 460px; overflow-y: auto; }
.cal-stream-row {
  width: 100%; padding: 8px 10px; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.02); color: var(--text-normal); text-align: left;
  display: grid; gap: 4px; cursor: pointer;
}
.cal-stream-row.is-selected { outline: 2px solid #f472b6; background: rgba(244, 114, 182, 0.12); }
.cal-stream-head { display: flex; align-items: center; gap: 8px; }
.cal-stream-items { display: grid; gap: 2px; }
.cal-cell.is-outside { opacity: 0.42; }
.cal-cell.is-today { border-color: rgba(244, 114, 182, 0.55); background: rgba(244, 114, 182, 0.08); }
.cal-cell.is-selected { outline: 2px solid #f472b6; background: rgba(244, 114, 182, 0.14); }
.cal-day-num { font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; }
.cal-today-tag, .cal-habit-star { font-size: 10px; padding: 0 5px; border-radius: 999px; }
.cal-today-tag { background: rgba(244, 114, 182, 0.28); color: #fff; }
.cal-habit-star { color: #fde68a; margin-left: auto; }
.cal-cell-badges { gap: 4px; }
.cal-dot { padding: 0 5px; font-size: 10px; line-height: 1.5; font-variant-numeric: tabular-nums; }
.cal-dot.is-urgent { background: rgba(244, 63, 94, 0.28); color: #fecdd3; }
.cal-dot.is-pending { background: rgba(129, 140, 248, 0.25); color: #e0e7ff; }
.cal-dot.is-done { background: rgba(52, 211, 153, 0.22); color: #a7f3d0; }
.cal-cell-previews { display: grid; gap: 2px; margin-top: auto; }
.cal-preview-line, .cal-preview-more { font-size: 10.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cal-preview-line.is-done { text-decoration: line-through; opacity: 0.55; }
.cal-preview-line.is-urgent { color: #fecdd3; }
.cal-preview-more { color: rgba(255, 255, 255, 0.55); }
.cal-agenda { display: grid; gap: 12px; }
.cal-agenda-meta, .cal-sub-label { font-size: 12px; color: rgba(255, 255, 255, 0.68); }
.cal-habit-box, .cal-quick-panel, .cal-unscheduled-box, .cal-upcoming-box { display: grid; gap: 6px; padding-top: 8px; border-top: 1px solid rgba(255, 255, 255, 0.07); }
.cal-agenda-list { list-style: none; display: grid; gap: 8px; }
.cal-agenda-item { padding: 8px 10px; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.08); background: rgba(255, 255, 255, 0.03); display: grid; gap: 6px; }
.cal-agenda-item.is-overdue { border-color: rgba(244, 63, 94, 0.35); background: rgba(244, 63, 94, 0.05); }
.cal-item-row { flex-wrap: nowrap; }
.cal-check { width: 22px; height: 22px; border: 0; background: none; display: grid; place-items: center; cursor: pointer; flex-shrink: 0; }
.cal-check-dot { width: 16px; height: 16px; border-radius: 50%; border: 2px solid rgba(255, 255, 255, 0.36); color: #fff; font-size: 10px; display: grid; place-items: center; }
.cal-check-dot.checked { background: linear-gradient(145deg, #818cf8, #ec4899); border-color: transparent; }
.cal-item-info { flex: 1; min-width: 0; display: grid; gap: 4px; }
.cal-item-title { font-size: 13px; color: var(--text-strong); word-break: break-word; }
.cal-agenda-item.is-done .cal-item-title { text-decoration: line-through; opacity: 0.58; }
.cal-badge { padding: 1px 7px; font-size: 11px; border: 1px solid rgba(255, 255, 255, 0.12); }
.cal-badge.is-today, .cal-badge[data-author='lixq'] { background: rgba(244, 114, 182, 0.16); color: #fbcfe8; }
.cal-badge[data-author='tangwz'] { background: rgba(129, 140, 248, 0.16); color: #c7d2fe; }
.cal-badge[data-priority='high'] { background: rgba(244, 63, 94, 0.2); color: #fecdd3; }
.cal-badge[data-priority='medium'], .cal-badge.is-habit { background: rgba(245, 158, 11, 0.16); color: #fde68a; }
.cal-empty { padding: 16px 8px; text-align: center; font-size: 12.5px; color: rgba(255, 255, 255, 0.6); }
.cal-item-editor .field.is-compact, .cal-quick-panel .field, .cal-search-input {
  min-height: 30px; padding: 3px 8px; border-radius: 8px; font-size: 12px;
  border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(2, 6, 23, 0.4); color: var(--text-strong);
}
.cal-search-input { width: 132px; min-height: 28px; }
.cal-search-strip { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding: 6px 10px; border-radius: 10px; background: rgba(255, 255, 255, 0.03); border: 1px solid rgba(255, 255, 255, 0.07); }
.cal-completion-chip { display: inline-flex; align-items: center; gap: 6px; }
.cal-progress-track { width: 44px; height: 5px; border-radius: 999px; background: rgba(255, 255, 255, 0.14); overflow: hidden; display: inline-block; }
.cal-progress-fill { display: block; height: 100%; border-radius: 999px; background: linear-gradient(90deg, #818cf8, #ec4899); transition: width 0.25s ease; }
.cal-today-jump { border-color: rgba(244, 114, 182, 0.4); color: #fbcfe8; }
@media (max-width: 860px) {
  .cal-body { grid-template-columns: 1fr; }
  .cal-cell-previews { display: none; }
  .cal-cell { min-height: 54px; }
}
</style>
