<script setup lang="ts">
import { computed, onUnmounted, ref, toRef } from 'vue'
import {
  SMART_REMINDER_PRESETS,
  advanceRecurringReminderWithStreak,
  batchSnoozeOverdueReminders,
  buildFocusWindowPlan,
  buildReminderCenterModel,
  buildReminderDailyDigest,
  buildRemindersIcsCalendar,
  buildTodoReminderV5Digest,
  buildTodoReminderV6Health,
  buildTodoReminderV7DigestGroups,
  buildTodoReminderV8OwnerDigest,
  buildTodoReminderV9BatchPlan,
  computeNextActiveWindowStatus,
  computePresetDueAt,
  computeSnoozedDueAt,
  deferQuietHoursReminders,
  deferRemindersForFocusWindow,
  detectReminderScheduleConflicts,
  evaluateOverdueEscalations,
  evaluateSnoozeLimitAlerts,
  evaluateV9NotificationGate,
  formatReminderBriefingMarkdown,
  formatV7DigestPlainText,
  formatV8OwnerDigestPlainText,
  formatV9BatchPlanPlainText,
  isWithinQuietHours,
  rescheduleOverdueWithSpacing,
  resolveScheduleConflictsWithSpacing,
  type EnrichedTodoReminderItem,
  type QuietHoursConfig,
  type ReminderBucket,
  type ReminderSortMode,
  type TodoPriority,
  type TodoReminderConfig,
  type TodoReminderMap,
  type TodoRepeatRule,
} from '@/lib/todoReminders'

const props = defineProps<{
  todos: Array<{ id: number; content: string; author: string; done: boolean; created_at: number }>
  reminders: TodoReminderMap
  nowMs: number
  notificationSupported: boolean
  notificationPermission: NotificationPermission
  quietHours: QuietHoursConfig
  authorName: (author: string) => string
  canEditTodo: (id: number) => boolean
}>()

const emit = defineEmits<{
  updateReminder: [id: number, config: TodoReminderConfig | null]
  requestPermission: []
  toggleQuietHours: []
  toggleTodo: [id: number]
}>()

const selectedBucket = ref<'all' | ReminderBucket>('all')
const selectedPriority = ref<'all' | TodoPriority>('all')
const searchKeyword = ref('')
const sortMode = ref<ReminderSortMode>('urgency')

const editingId = ref<number | null>(null)
const draftDueAt = ref('')
const draftPriority = ref<TodoPriority>('normal')
const draftRepeat = ref<TodoRepeatRule>('none')
const draftLeadMinutes = ref<number>(0)
const draftNote = ref('')
const draftCategory = ref('')

const testNoticeMessage = ref('')
let testNoticeTimer: ReturnType<typeof setTimeout> | null = null

onUnmounted(() => {
  if (testNoticeTimer) clearTimeout(testNoticeTimer)
})

const quietHours = toRef(props, 'quietHours')

function canEditTodo(id: number): boolean {
  return props.canEditTodo(id)
}

function updateReminder(id: number, config: TodoReminderConfig | null): boolean {
  if (!props.canEditTodo(id)) return false
  emit('updateReminder', id, config)
  return true
}

function toggleTodo(id: number): void {
  if (props.canEditTodo(id)) emit('toggleTodo', id)
}

const quietActiveNow = computed(() => isWithinQuietHours(props.nowMs, quietHours.value))
const reminderRhythmSummary = computed(() => {
  const highCount = allPendingScheduledModel.value.items.filter((item) => item.priority === 'high').length
  return {
    quietLabel: quietActiveNow.value ? '免打扰时段中' : '正常提醒窗口',
    highCount,
    conflictCount: scheduleConflicts.value.length,
  }
})
const nextActiveWindow = computed(() =>
  computeNextActiveWindowStatus(props.nowMs, quietHours.value),
)

const v7Digest = computed(() => buildTodoReminderV7DigestGroups(allPendingScheduledModel.value))
const v8OwnerDigest = computed(() => buildTodoReminderV8OwnerDigest(allPendingScheduledModel.value))
const snoozeLimitAlerts = computed(() =>
  evaluateSnoozeLimitAlerts(allPendingScheduledModel.value.items, 3),
)
const quietDeferPreview = computed(() =>
  deferQuietHoursReminders(
    props.reminders,
    editableScheduledItems.value,
    quietHours.value,
    15,
    false,
  ),
)

const bucketFilters: Array<{ key: 'all' | ReminderBucket; label: string }> = [
  { key: 'all', label: '全部已设提醒' },
  { key: 'overdue', label: '已逾期' },
  { key: 'today', label: '今日到期' },
  { key: 'upcoming', label: '即将到期' },
  { key: 'unscheduled', label: '未设提醒' },
]

function bucketCount(key: 'all' | ReminderBucket): number {
  const s = centerModel.value.summary
  if (key === 'all') return s.totalScheduled
  if (key === 'overdue') return s.overdueCount
  if (key === 'today') return s.todayCount
  if (key === 'upcoming') return s.upcomingCount
  return s.unscheduledCount
}

const hasActiveFilters = computed(
  () =>
    selectedBucket.value !== 'all' ||
    selectedPriority.value !== 'all' ||
    searchKeyword.value.trim() !== '',
)

function resetFilters(): void {
  selectedBucket.value = 'all'
  selectedPriority.value = 'all'
  searchKeyword.value = ''
}

const priorityFilters: Array<{ key: 'all' | TodoPriority; label: string }> = [
  { key: 'all', label: '全部优先级' },
  { key: 'high', label: '紧急' },
  { key: 'medium', label: '重要' },
]

const repeatOptions: Array<{ key: TodoRepeatRule; label: string }> = [
  { key: 'none', label: '不重复' },
  { key: 'daily', label: '每天' },
  { key: 'workdays', label: '工作日 (周一至五)' },
  { key: 'weekly', label: '每周' },
  { key: 'biweekly', label: '每两周' },
  { key: 'monthly', label: '每月' },
]

const leadOptions: Array<{ value: number; label: string }> = [
  { value: 0, label: '准点提醒' },
  { value: 15, label: '提前 15 分钟' },
  { value: 30, label: '提前 30 分钟' },
  { value: 60, label: '提前 1 小时' },
  { value: 1440, label: '提前 1 天' },
]

const categoryOptions: string[] = ['日常', '出行', '纪念日', '工作', '购物']

const centerModel = computed(() =>
  buildReminderCenterModel(props.todos, props.reminders, props.nowMs, {
    bucket: selectedBucket.value,
    priority: selectedPriority.value,
    keyword: searchKeyword.value,
    sortMode: sortMode.value,
  }),
)

const allPendingScheduledModel = computed(() =>
  buildReminderCenterModel(props.todos, props.reminders, props.nowMs, {
    bucket: 'all',
    priority: 'all',
  }),
)

const scheduleConflicts = computed(() =>
  detectReminderScheduleConflicts(allPendingScheduledModel.value.items, 30),
)

const editableScheduledItems = computed(() =>
  allPendingScheduledModel.value.items.filter(item => item.dueAt && props.canEditTodo(item.id)),
)
const editableOverdueIds = computed(() =>
  editableScheduledItems.value.filter(item => item.bucket === 'overdue').map(item => item.id),
)
const editableConflicts = computed(() => detectReminderScheduleConflicts(editableScheduledItems.value, 30))

const overdueEscalations = computed(() =>
  evaluateOverdueEscalations(allPendingScheduledModel.value.items, props.nowMs),
)

const dailyDigest = computed(() =>
  buildReminderDailyDigest(allPendingScheduledModel.value),
)

const v5Digest = computed(() =>
  buildTodoReminderV5Digest(allPendingScheduledModel.value, props.nowMs, quietHours.value),
)

const v6Health = computed(() =>
  buildTodoReminderV6Health(allPendingScheduledModel.value, props.nowMs, 30),
)

const v9BatchPlan = computed(() =>
  buildTodoReminderV9BatchPlan(allPendingScheduledModel.value, props.nowMs),
)

const v9Gate = computed(() =>
  evaluateV9NotificationGate(props.nowMs, 'normal', { quietHours: quietHours.value }),
)

function priorityLabel(p: TodoPriority): string {
  if (p === 'high') return '紧急'
  if (p === 'medium') return '重要'
  return '普通'
}

function repeatLabel(r: TodoRepeatRule): string {
  if (r === 'daily') return '每天'
  if (r === 'workdays') return '工作日'
  if (r === 'weekly') return '每周'
  if (r === 'biweekly') return '每两周'
  if (r === 'monthly') return '每月'
  return ''
}

function leadLabel(leadMinutes: number): string {
  if (leadMinutes === 15) return '提前 15m'
  if (leadMinutes === 30) return '提前 30m'
  if (leadMinutes === 60) return '提前 1h'
  if (leadMinutes === 1440) return '提前 1天'
  return ''
}

function showFeedback(msg: string): void {
  testNoticeMessage.value = msg
  if (testNoticeTimer) clearTimeout(testNoticeTimer)
  testNoticeTimer = setTimeout(() => {
    testNoticeMessage.value = ''
  }, 2600)
}

function openEditor(item: EnrichedTodoReminderItem): void {
  if (!props.canEditTodo(item.id)) return
  if (editingId.value === item.id) {
    editingId.value = null
    return
  }
  const existing = props.reminders[String(item.id)]
  draftDueAt.value = existing?.dueAt ?? computeSnoozedDueAt(props.nowMs, 'tomorrow9')
  draftPriority.value = existing?.priority ?? 'normal'
  draftRepeat.value = existing?.repeat ?? 'none'
  draftLeadMinutes.value = existing?.leadMinutes ?? 0
  draftNote.value = existing?.note ?? ''
  draftCategory.value = existing?.category ?? ''
  editingId.value = item.id
}

function applySmartPreset(presetId: string): void {
  if (editingId.value === null || !props.canEditTodo(editingId.value)) return
  const preset = SMART_REMINDER_PRESETS.find((p) => p.id === presetId)
  draftDueAt.value = computePresetDueAt(presetId, props.nowMs)
  if (preset && draftPriority.value === 'normal' && preset.priority !== 'normal') {
    draftPriority.value = preset.priority
  }
}

function saveEditor(id: number): void {
  if (!props.canEditTodo(id)) return
  const existing = props.reminders[String(id)]
  const dueAt = draftDueAt.value.trim()
  const priority = draftPriority.value
  const repeat = draftRepeat.value
  const leadMinutes = draftLeadMinutes.value
  const note = draftNote.value.trim()
  if (note.length > 120) {
    showFeedback('备注不能超过 120 字符')
    return
  }
  const category = draftCategory.value.trim()

  if (!dueAt && priority === 'normal' && repeat === 'none' && !leadMinutes && !note && !category) {
    updateReminder(id, null)
  } else {
    updateReminder(id, {
      ...(dueAt ? { dueAt } : {}),
      ...(priority !== 'normal' ? { priority } : {}),
      ...(repeat !== 'none' ? { repeat } : {}),
      ...(leadMinutes > 0 ? { leadMinutes } : {}),
      ...(note ? { note } : {}),
      ...(category ? { category } : {}),
      ...(existing?.snoozeCount ? { snoozeCount: existing.snoozeCount } : {}),
      notified: false,
    })
  }
  editingId.value = null
}

function clearReminder(id: number): void {
  if (!updateReminder(id, null)) return
  if (editingId.value === id) editingId.value = null
}

function snoozeItem(
  item: EnrichedTodoReminderItem,
  preset: '1h' | '3h' | 'tomorrow9' | 'nextMon9',
): void {
  const existing = props.reminders[String(item.id)]
  const nextDue = computeSnoozedDueAt(props.nowMs, preset)
  const nextCount = (existing?.snoozeCount ?? 0) + 1
  updateReminder(item.id, {
    ...existing,
    dueAt: nextDue,
    snoozedUntil: undefined,
    snoozeCount: nextCount,
    notified: false,
  })
}

function batchSnoozeOverdue(preset: '1h' | '3h' | 'tomorrow9am'): void {
  const overdueIds = editableOverdueIds.value
  if (overdueIds.length === 0) return
  const updatedMap = batchSnoozeOverdueReminders(props.reminders, overdueIds, preset, props.nowMs)
  for (const id of overdueIds) {
    const cfg = updatedMap[String(id)]
    if (cfg) updateReminder(id, cfg)
  }
  showFeedback(`已顺延 ${overdueIds.length} 项逾期提醒`)
}

function batchSpreadOverdue(): void {
  const overdueIds = editableOverdueIds.value
  if (overdueIds.length === 0) return
  const updatedMap = rescheduleOverdueWithSpacing(
    props.reminders,
    overdueIds,
    props.nowMs,
    30,
    quietHours.value,
  )
  for (const id of overdueIds) {
    const cfg = updatedMap[String(id)]
    if (cfg) updateReminder(id, cfg)
  }
  showFeedback(`已智能错峰顺延 ${overdueIds.length} 项逾期提醒`)
}

function applyFocusWindow(): void {
  const plan = buildFocusWindowPlan({ ...allPendingScheduledModel.value, items: editableScheduledItems.value }, props.nowMs, 60, 3)
  if (plan.deferredIds.length === 0) return
  const updatedMap = deferRemindersForFocusWindow(props.reminders, plan.deferredIds, plan.focusEndMs, 15)
  for (const id of plan.deferredIds) {
    const cfg = updatedMap[String(id)]
    if (cfg) updateReminder(id, cfg)
  }
  showFeedback(plan.summaryText)
}

function resolveConflicts(): void {
  if (editableConflicts.value.length === 0) return
  const updatedMap = resolveScheduleConflictsWithSpacing(
    props.reminders,
    editableScheduledItems.value,
    props.nowMs,
    30,
  )
  let adjusted = 0
  for (const item of editableScheduledItems.value) {
    const config = updatedMap[String(item.id)]
    if (config && config !== props.reminders[String(item.id)] && updateReminder(item.id, config)) adjusted++
  }
  if (adjusted) showFeedback(`已调整 ${adjusted} 项冲突提醒`)
}

function advanceRepeatCycle(item: EnrichedTodoReminderItem): void {
  if (!props.canEditTodo(item.id)) return
  if (item.repeat === 'none') {
    toggleTodo(item.id)
    return
  }
  const existing = props.reminders[String(item.id)]
  const baseDue = item.dueAt ?? computeSnoozedDueAt(props.nowMs, 'tomorrow9')
  const updated = advanceRecurringReminderWithStreak(existing, baseDue, props.nowMs)
  updateReminder(item.id, updated)
  showFeedback(`已推进下一周期 · 连续完成 ${updated.streakCount ?? 1} 次`)
}

function exportIcsFile(): void {
  const icsContent = buildRemindersIcsCalendar(allPendingScheduledModel.value.items)
  try {
    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'tangwz-todos-reminders.ics'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    showFeedback('已导出 .ics 日历文件')
  } catch {
    showFeedback('日历文件导出失败')
  }
}

async function copyScheduleSummary(): Promise<void> {
  const items = allPendingScheduledModel.value.items.filter((i) => i.dueAt)
  if (items.length === 0) {
    showFeedback('暂无已设时间的提醒可复制')
    return
  }
  const text = formatReminderBriefingMarkdown(allPendingScheduledModel.value, props.nowMs)
  try {
    await navigator.clipboard.writeText(text)
    showFeedback('已复制提醒日程摘要')
  } catch {
    showFeedback('复制失败，请检查剪贴板权限')
  }
}

function sendTestNotification(): void {
  if (quietActiveNow.value) {
    showFeedback('夜间免打扰生效中，已静默拦截桌面通知')
    return
  }
  if (!props.notificationSupported || props.notificationPermission !== 'granted') return
  try {
    new Notification('想做的事 · 智能提醒中心', {
      body: `当前共 ${centerModel.value.summary.totalScheduled} 项提醒，今日到期 ${centerModel.value.summary.todayCount} 项`,
    })
    showFeedback('已请求发送测试提醒')
  } catch {
    showFeedback('测试提醒发送失败，请检查浏览器通知设置')
  }
}

function applyQuietHoursDefer(): void {
  const result = quietDeferPreview.value
  if (result.deferredIds.length === 0) {
    showFeedback('当前无落入免打扰时段的普通提醒')
    return
  }
  for (const id of result.deferredIds) {
    const cfg = result.updatedReminders[String(id)]
    if (cfg) updateReminder(id, cfg)
  }
  showFeedback(`已顺延 ${result.deferredIds.length} 项免打扰时段提醒`)
}

async function copyV7Digest(): Promise<void> {
  const text = formatV7DigestPlainText(v7Digest.value)
  try {
    await navigator.clipboard.writeText(text)
    showFeedback('已复制分组摘要')
  } catch {
    showFeedback(v7Digest.value.headline)
  }
}

async function copyV8OwnerDigest(): Promise<void> {
  const text = formatV8OwnerDigestPlainText(v8OwnerDigest.value)
  try {
    await navigator.clipboard.writeText(text)
    showFeedback('已复制按归属摘要')
  } catch {
    showFeedback(v8OwnerDigest.value.headline)
  }
}

async function copyV9BatchPlan(): Promise<void> {
  const text = formatV9BatchPlanPlainText(v9BatchPlan.value)
  try {
    await navigator.clipboard.writeText(text)
    showFeedback('已复制分批提醒计划')
  } catch {
    showFeedback(v9BatchPlan.value.headline)
  }
}
</script>

<template>
  <section class="rc-card glass" aria-label="智能提醒中心">
    <header class="rc-head">
      <div class="rc-title-wrap">
        <svg class="rc-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="currentColor"
            d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4a1.5 1.5 0 0 0-3 0v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2Z"
          />
        </svg>
        <strong class="rc-title">智能提醒中心</strong>
        <span class="rc-badge glass-chip">{{ reminderRhythmSummary.quietLabel }}</span>
        <span class="rc-badge glass-chip">已设 {{ centerModel.summary.totalScheduled }}</span>
        <span v-if="centerModel.summary.overdueCount > 0" class="rc-badge is-overdue">
          已逾期 {{ centerModel.summary.overdueCount }}
        </span>
        <span class="rc-badge is-today">
          今日到期 {{ centerModel.summary.todayCount }}
        </span>
        <span class="rc-badge is-upcoming">
          即将到期 {{ centerModel.summary.upcomingCount }}
        </span>
        <span v-if="centerModel.summary.dueSoonCount > 0" class="rc-badge is-duesoon">
          即将到期预警 {{ centerModel.summary.dueSoonCount }}
        </span>
        <span v-if="centerModel.summary.recurringCount > 0" class="rc-badge is-recurring">
          周期循环 {{ centerModel.summary.recurringCount }}
        </span>
        <span v-if="scheduleConflicts.length > 0" class="rc-badge is-overdue" :title="`发现 ${scheduleConflicts.length} 处 30 分钟内时段撞车`">
          ⚡ 冲突 {{ scheduleConflicts.length }}
        </span>
        <span v-if="overdueEscalations.some((e) => e.tier === 'critical')" class="rc-badge is-overdue">
          🚨 L3升级 {{ overdueEscalations.filter((e) => e.tier === 'critical').length }}
        </span>
        <span v-if="centerModel.summary.highPriorityPending > 0" class="rc-badge is-high">
          紧急待办 {{ centerModel.summary.highPriorityPending }}
        </span>
        <span class="rc-badge glass-chip" :title="v6Health.headline">
          健康度 {{ v6Health.score }} · {{ v6Health.gradeLabel }}
        </span>
        <span
          v-if="snoozeLimitAlerts.length > 0"
          class="rc-badge is-overdue"
          :title="`${snoozeLimitAlerts[0].content} 已顺延 ${snoozeLimitAlerts[0].snoozeCount} 次`"
        >
          ⚠️ 多次顺延 {{ snoozeLimitAlerts.length }}
        </span>
        <span class="rc-badge glass-chip">
          未设 {{ centerModel.summary.unscheduledCount }}
        </span>
      </div>

      <div class="rc-perm-actions">
        <span v-if="testNoticeMessage" class="rc-notice-feedback" role="status">
          {{ testNoticeMessage }}
        </span>
        <button
          type="button"
          class="rc-btn"
          :class="{ primary: quietHours.enabled }"
          :aria-pressed="quietHours.enabled"
          :title="nextActiveWindow.label"
          @click="emit('toggleQuietHours')"
        >
          {{ quietHours.enabled ? (quietActiveNow ? '🌙 免打扰生效中' : '🌙 免打扰已开启') : '夜间免打扰 (23:00-08:00)' }}
        </button>
        <button
          v-if="quietHours.enabled && quietDeferPreview.deferredIds.length > 0"
          type="button"
          class="rc-btn"
          @click="applyQuietHoursDefer"
        >
          顺延免打扰 ({{ quietDeferPreview.deferredIds.length }})
        </button>
        <button type="button" class="rc-btn" :title="v7Digest.headline" @click="copyV7Digest">
          复制分组摘要
        </button>
        <button type="button" class="rc-btn" :title="v8OwnerDigest.headline" @click="copyV8OwnerDigest">
          按归属摘要
        </button>
        <button type="button" class="rc-btn" @click="exportIcsFile">导出日历 (.ics)</button>
        <button type="button" class="rc-btn" @click="copyScheduleSummary">复制日程</button>
        <button
          v-if="notificationSupported && notificationPermission === 'default'"
          type="button"
          class="rc-btn primary"
          @click="emit('requestPermission')"
        >
          开启浏览器提醒
        </button>
        <button
          v-else
          type="button"
          class="rc-btn"
          :disabled="!notificationSupported || notificationPermission !== 'granted'"
          @click="sendTestNotification"
        >
          {{ !notificationSupported ? '不支持浏览器提醒' : notificationPermission === 'denied' ? '浏览器提醒已禁用' : '发送测试提醒' }}
        </button>
      </div>
    </header>

    <div class="rc-rhythm-strip" aria-label="提醒节奏与冲突概览">
      <span>时段：<strong>{{ reminderRhythmSummary.quietLabel }}</strong></span>
      <span>紧急待办：<strong>{{ reminderRhythmSummary.highCount }} 项</strong></span>
      <span>时段冲突：<strong>{{ reminderRhythmSummary.conflictCount }} 处</strong></span>
    </div>

    <div class="rc-digest" role="status" aria-live="polite">
      <span>{{ v5Digest.digestText }}</span>
      <span v-if="v9BatchPlan.totalBatched > 0" class="rc-digest-top">
        {{ v9BatchPlan.nextActionSummary }}
        <template v-if="!v9Gate.shouldNotifyNow && v9Gate.holdUntilAt">
          （静默至 {{ v9Gate.holdUntilAt.slice(11, 16) }}）
        </template>
      </span>
      <button
        v-if="v9BatchPlan.totalBatched > 0"
        type="button"
        class="rc-snooze"
        @click="copyV9BatchPlan"
      >
        复制分批计划
      </button>
      <span v-if="dailyDigest.topActionItems.length > 0" class="rc-digest-top">
        优先：{{ dailyDigest.topActionItems.map((i) => i.content).join(' / ') }}
      </span>
    </div>

    <div class="rc-toolbar">
      <div class="rc-search-sort">
        <input
          v-model="searchKeyword"
          type="search"
          class="rc-search-input"
          placeholder="搜索待办或备注..."
          aria-label="搜索待办或备注"
        />
        <select v-model="sortMode" class="rc-sort-select" aria-label="提醒排序方式">
          <option value="urgency">按紧急度</option>
          <option value="dueAsc">按到期时间</option>
          <option value="priorityDesc">按优先级</option>
        </select>
      </div>

      <div v-if="centerModel.summary.overdueCount > 0 || scheduleConflicts.length > 0 || allPendingScheduledModel.summary.totalScheduled > 3" class="rc-batch-bar">
        <template v-if="centerModel.summary.overdueCount > 0">
          <span class="rc-batch-label">一键顺延我的逾期：</span>
          <button type="button" class="rc-snooze is-batch" :disabled="!editableOverdueIds.length" @click="batchSnoozeOverdue('1h')">
            全部 +1h
          </button>
          <button type="button" class="rc-snooze is-batch" :disabled="!editableOverdueIds.length" @click="batchSnoozeOverdue('tomorrow9am')">
            全部顺延至明早 09:00
          </button>
          <button type="button" class="rc-snooze is-batch" :disabled="!editableOverdueIds.length" @click="batchSpreadOverdue">
            智能错峰顺延
          </button>
        </template>
        <button
          v-if="scheduleConflicts.length > 0"
          type="button"
          class="rc-snooze is-batch"
          :disabled="!editableConflicts.length"
          @click="resolveConflicts"
        >
          一键消解冲突
        </button>
        <button
          v-if="allPendingScheduledModel.summary.totalScheduled > 3"
          type="button"
          class="rc-snooze is-batch"
          :disabled="editableScheduledItems.length <= 3"
          @click="applyFocusWindow"
        >
          专注 1h (顺延其余)
        </button>
      </div>
    </div>

    <div class="rc-filters">
      <div class="rc-pill-group" role="group" aria-label="提醒分桶筛选">
        <button
          v-for="tab in bucketFilters"
          :key="tab.key"
          type="button"
          class="rc-pill"
          :aria-pressed="selectedBucket === tab.key"
          @click="selectedBucket = tab.key"
        >
          {{ tab.label }} ({{ bucketCount(tab.key) }})
        </button>
      </div>
      <div class="rc-pill-group" role="group" aria-label="优先级筛选">
        <button
          v-for="pf in priorityFilters"
          :key="pf.key"
          type="button"
          class="rc-pill"
          :aria-pressed="selectedPriority === pf.key"
          @click="selectedPriority = pf.key"
        >
          {{ pf.label }}
        </button>
      </div>
    </div>

    <div class="rc-quick-strip" aria-label="提醒状态速览">
      <button
        type="button"
        class="rc-quick-chip"
        :class="{ active: selectedBucket === 'overdue' }"
        @click="selectedBucket = selectedBucket === 'overdue' ? 'all' : 'overdue'"
      >
        已逾期 <strong>{{ centerModel.summary.overdueCount }}</strong>
      </button>
      <button
        type="button"
        class="rc-quick-chip"
        :class="{ active: selectedBucket === 'today' }"
        @click="selectedBucket = selectedBucket === 'today' ? 'all' : 'today'"
      >
        今日待办 <strong>{{ centerModel.summary.todayCount }}</strong>
      </button>
      <button
        type="button"
        class="rc-quick-chip"
        :class="{ active: selectedBucket === 'upcoming' }"
        @click="selectedBucket = selectedBucket === 'upcoming' ? 'all' : 'upcoming'"
      >
        即将到期 <strong>{{ centerModel.summary.upcomingCount }}</strong>
      </button>
    </div>

    <div v-if="centerModel.items.length === 0" class="rc-empty">
      <p>当前筛选下暂无提醒事项，可切换到「未设提醒」为待办配置到期时间与周期</p>
      <button
        v-if="hasActiveFilters"
        type="button"
        class="rc-pill rc-empty-reset"
        @click="resetFilters"
      >
        重置筛选
      </button>
    </div>

    <ul v-else class="rc-list">
      <li
        v-for="item in centerModel.items"
        :key="item.id"
        class="rc-item"
        :class="[`is-${item.bucket}`, { 'is-due-soon': item.isDueSoon }]"
      >
        <div class="rc-item-main">
          <button
            type="button"
            class="rc-check"
            :aria-label="`标记完成：${item.content}`"
            :disabled="!canEditTodo(item.id)"
            @click="toggleTodo(item.id)"
          >
            <span class="rc-check-dot" />
          </button>

          <div class="rc-item-body">
            <div class="rc-item-top">
              <span class="rc-item-title">{{ item.content }}</span>
              <span class="rc-tag" :data-author="item.author">{{ authorName(item.author) }}</span>
              <span class="rc-tag" :data-priority="item.priority">{{ priorityLabel(item.priority) }}</span>
              <span v-if="item.category" class="rc-tag is-category">{{ item.category }}</span>
              <span v-if="item.repeat !== 'none'" class="rc-tag is-repeat">
                {{ repeatLabel(item.repeat) }}
              </span>
              <span v-if="item.leadMinutes > 0" class="rc-tag is-lead">
                {{ leadLabel(item.leadMinutes) }}
              </span>
              <span v-if="item.isDueSoon" class="rc-tag is-duesoon-tag">即将到期预警</span>
              <span v-if="item.snoozeCount > 0" class="rc-tag is-snoozed-count">
                已顺延 {{ item.snoozeCount }} 次
              </span>
              <span v-if="item.streakCount > 0" class="rc-tag is-repeat">
                🔥 打卡 ×{{ item.streakCount }}
              </span>
              <span v-if="item.escalationTier === 'critical'" class="rc-tag" data-priority="high">
                L3 红色催办
              </span>
              <span v-else-if="item.escalationTier === 'warn'" class="rc-tag" data-priority="medium">
                L2 重点催办
              </span>
              <span class="rc-remaining" :class="`is-${item.bucket}`">
                {{ item.remainingLabel }}
              </span>
            </div>

            <p v-if="item.note" class="rc-item-note">📌 {{ item.note }}</p>

            <div class="rc-item-actions">
              <button
                type="button"
                class="rc-snooze is-complete"
                :disabled="!canEditTodo(item.id)"
                @click="toggleTodo(item.id)"
              >
                快速完成
              </button>
              <button type="button" class="rc-snooze" :disabled="!canEditTodo(item.id)" @click="snoozeItem(item, '1h')">延后 1h</button>
              <button type="button" class="rc-snooze" :disabled="!canEditTodo(item.id)" @click="snoozeItem(item, '3h')">延后 3h</button>
              <button type="button" class="rc-snooze" :disabled="!canEditTodo(item.id)" @click="snoozeItem(item, 'tomorrow9')">明早 9:00</button>
              <button type="button" class="rc-snooze" :disabled="!canEditTodo(item.id)" @click="snoozeItem(item, 'nextMon9')">下周一</button>
              <button
                v-if="item.repeat !== 'none'"
                type="button"
                class="rc-snooze is-repeat-advance"
                :disabled="!canEditTodo(item.id)"
                @click="advanceRepeatCycle(item)"
              >
                完成并顺延下一周期
              </button>
              <button
                type="button"
                class="rc-snooze"
                :aria-expanded="editingId === item.id && canEditTodo(item.id)"
                :disabled="!canEditTodo(item.id)"
                @click="openEditor(item)"
              >
                {{ editingId === item.id ? '收起设置' : '调整提醒' }}
              </button>
              <button
                v-if="item.dueAt || item.priority !== 'normal' || item.repeat !== 'none' || item.note || item.category"
                type="button"
                class="rc-snooze is-clear"
                :disabled="!canEditTodo(item.id)"
                @click="clearReminder(item.id)"
              >
                清除
              </button>
            </div>
          </div>
        </div>

        <form v-if="editingId === item.id && canEditTodo(item.id)" class="rc-editor" @submit.prevent="saveEditor(item.id)">
          <div class="rc-presets-row">
            <span class="rc-preset-label">快捷预设：</span>
            <button
              v-for="preset in SMART_REMINDER_PRESETS"
              :key="preset.id"
              type="button"
              class="rc-snooze"
              @click="applySmartPreset(preset.id)"
            >
              {{ preset.label }}
            </button>
          </div>

          <div class="form-row rc-editor-fields">
            <input
              v-model="draftDueAt"
              type="datetime-local"
              class="field is-compact"
              :aria-label="`到期时间：${item.content}`"
            />
            <select v-model="draftPriority" class="field is-compact" :aria-label="`优先级：${item.content}`">
              <option value="normal">普通</option>
              <option value="medium">重要</option>
              <option value="high">紧急</option>
            </select>
            <select v-model="draftRepeat" class="field is-compact" :aria-label="`重复周期：${item.content}`">
              <option v-for="rep in repeatOptions" :key="rep.key" :value="rep.key">
                {{ rep.label }}
              </option>
            </select>
            <select v-model.number="draftLeadMinutes" class="field is-compact" :aria-label="`提前提醒：${item.content}`">
              <option v-for="lead in leadOptions" :key="lead.value" :value="lead.value">
                {{ lead.label }}
              </option>
            </select>
            <select v-model="draftCategory" class="field is-compact" :aria-label="`提醒分类：${item.content}`">
              <option value="">无分类</option>
              <option v-for="cat in categoryOptions" :key="cat" :value="cat">
                {{ cat }}
              </option>
            </select>
            <input
              v-model="draftNote"
              type="text"
              class="field rc-note-input"
              placeholder="备注说明（选填，如：提前准备好证件）"
              :aria-label="`备注说明：${item.content}`"
            />
            <button type="submit" class="rc-btn primary">保存提醒</button>
          </div>
        </form>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.rc-card { padding: 18px 20px; display: grid; gap: 14px; }
.rc-head, .rc-title-wrap, .rc-perm-actions, .rc-toolbar, .rc-search-sort, .rc-batch-bar, .rc-filters, .rc-pill-group, .rc-item-main, .rc-item-top, .rc-item-actions, .rc-presets-row, .rc-editor-fields {
  display: flex; align-items: center; flex-wrap: wrap; gap: 8px;
}
.rc-head, .rc-toolbar, .rc-filters { justify-content: space-between; }
.rc-icon { width: 18px; height: 18px; color: #f472b6; flex-shrink: 0; }
.rc-title { font-size: 15px; color: var(--text-strong); }
.rc-badge, .rc-pill, .rc-tag, .rc-remaining, .rc-snooze, .rc-btn {
  border-radius: 999px; font-size: 12px; line-height: 1.4;
}
.rc-badge { padding: 2px 9px; border: 1px solid rgba(255, 255, 255, 0.12); color: var(--text-normal); }
.rc-badge.is-overdue, .rc-remaining.is-overdue {
  background: rgba(244, 63, 94, 0.18); border-color: rgba(244, 63, 94, 0.4); color: #fecdd3;
}
.rc-badge.is-today, .rc-remaining.is-today {
  background: rgba(245, 158, 11, 0.18); border-color: rgba(245, 158, 11, 0.4); color: #fde68a;
}
.rc-badge.is-upcoming, .rc-remaining.is-upcoming {
  background: rgba(56, 189, 248, 0.15); border-color: rgba(56, 189, 248, 0.35); color: #bae6fd;
}
.rc-badge.is-duesoon, .rc-tag.is-duesoon-tag {
  background: rgba(251, 146, 60, 0.2); border-color: rgba(251, 146, 60, 0.45); color: #fed7aa;
}
.rc-badge.is-recurring {
  background: rgba(99, 102, 241, 0.18); border-color: rgba(99, 102, 241, 0.4); color: #e0e7ff;
}
.rc-badge.is-high {
  background: rgba(236, 72, 153, 0.18); border-color: rgba(236, 72, 153, 0.4); color: #fbcfe8;
}
.rc-notice-feedback { font-size: 12px; color: var(--success); }
.rc-search-input, .rc-sort-select {
  min-height: 30px; padding: 3px 10px; border-radius: 999px; font-size: 12px;
  border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(2, 6, 23, 0.36); color: var(--text-strong);
}
.rc-search-input { min-width: 190px; }
.rc-batch-label, .rc-preset-label { font-size: 12px; color: var(--text-muted); }
.rc-pill, .rc-btn, .rc-snooze {
  min-height: 28px; padding: 0 10px; border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04); color: var(--text-normal); cursor: pointer;
}
.rc-pill[aria-pressed='true'], .rc-btn.primary, .rc-snooze.is-repeat-advance, .rc-snooze.is-batch {
  background: rgba(244, 114, 182, 0.18); border-color: rgba(244, 114, 182, 0.5); color: #fff; font-weight: 600;
}
.rc-snooze:hover, .rc-pill:hover, .rc-btn:hover { background: rgba(255, 255, 255, 0.1); }
.rc-snooze.is-clear { color: var(--danger); border-color: rgba(252, 165, 165, 0.28); }
.rc-snooze.is-complete { color: var(--success, #86efac); border-color: rgba(134, 239, 172, 0.35); }
.rc-empty { padding: 22px 12px; text-align: center; font-size: 13px; color: rgba(255, 255, 255, 0.65); display: grid; justify-items: center; gap: 10px; }
.rc-empty p { margin: 0; }
.rc-list { list-style: none; display: grid; gap: 10px; }
.rc-item {
  padding: 10px 12px; border-radius: 14px; border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(2, 6, 23, 0.22); display: grid; gap: 8px;
}
.rc-item.is-overdue { border-color: rgba(244, 63, 94, 0.32); }
.rc-item.is-due-soon { border-color: rgba(251, 146, 60, 0.35); }
.rc-item-main { align-items: flex-start; flex-wrap: nowrap; }
.rc-check {
  width: 24px; height: 24px; margin-top: 1px; border: 0; background: none;
  display: grid; place-items: center; cursor: pointer; flex-shrink: 0;
}
.rc-check-dot {
  width: 16px; height: 16px; border-radius: 50%; border: 2px solid rgba(255, 255, 255, 0.36);
}
.rc-check:hover .rc-check-dot { border-color: #f472b6; }
.rc-item-body { flex: 1; min-width: 0; display: grid; gap: 6px; }
.rc-item-title { font-size: 13.5px; color: var(--text-strong); font-weight: 500; word-break: break-word; }
.rc-item-note { font-size: 12px; color: rgba(255, 255, 255, 0.72); margin: 0; word-break: break-word; }
.rc-tag, .rc-remaining { padding: 1px 8px; font-size: 11px; border: 1px solid rgba(255, 255, 255, 0.12); }
.rc-tag[data-author='tangwz'] { background: rgba(129, 140, 248, 0.15); color: #c7d2fe; border-color: rgba(129, 140, 248, 0.3); }
.rc-tag[data-author='lixq'] { background: rgba(244, 114, 182, 0.15); color: #fbcfe8; border-color: rgba(244, 114, 182, 0.3); }
.rc-tag[data-priority='high'] { background: rgba(244, 63, 94, 0.2); color: #fecdd3; border-color: rgba(244, 63, 94, 0.4); }
.rc-tag[data-priority='medium'] { background: rgba(245, 158, 11, 0.18); color: #fde68a; border-color: rgba(245, 158, 11, 0.38); }
.rc-tag.is-repeat { background: rgba(99, 102, 241, 0.18); color: #e0e7ff; border-color: rgba(99, 102, 241, 0.38); }
.rc-tag.is-category { background: rgba(16, 185, 129, 0.16); color: #a7f3d0; border-color: rgba(16, 185, 129, 0.35); }
.rc-tag.is-lead { background: rgba(56, 189, 248, 0.15); color: #bae6fd; border-color: rgba(56, 189, 248, 0.35); }
.rc-tag.is-snoozed-count { background: rgba(168, 85, 247, 0.16); color: #e9d5ff; border-color: rgba(168, 85, 247, 0.35); }
.rc-remaining { margin-left: auto; font-variant-numeric: tabular-nums; color: rgba(255, 255, 255, 0.72); }
.rc-editor { padding-top: 8px; border-top: 1px solid rgba(255, 255, 255, 0.06); display: grid; gap: 8px; }
.rc-editor .field.is-compact, .rc-editor .rc-note-input {
  min-height: 30px; padding: 3px 8px; border-radius: 8px; font-size: 12px;
  border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(2, 6, 23, 0.4); color: var(--text-strong);
}
.rc-note-input { flex: 1; min-width: 180px; }
.rc-digest {
  display: flex; flex-wrap: wrap; gap: 8px; align-items: center;
  padding: 6px 10px; border-radius: 10px; font-size: 12px;
  background: rgba(255, 255, 255, 0.04); color: var(--text-normal);
}
.rc-digest-top { color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
</style>
