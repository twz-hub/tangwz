<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  buildReminderCenterModel,
  computeNextRepeatDueAt,
  computeSnoozedDueAt,
  type EnrichedTodoReminderItem,
  type ReminderBucket,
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
  authorName: (author: string) => string
}>()

const emit = defineEmits<{
  updateReminder: [id: number, config: TodoReminderConfig | null]
  requestPermission: []
  toggleTodo: [id: number]
}>()

const selectedBucket = ref<'all' | ReminderBucket>('all')
const selectedPriority = ref<'all' | TodoPriority>('all')
const editingId = ref<number | null>(null)
const draftDueAt = ref('')
const draftPriority = ref<TodoPriority>('normal')
const draftRepeat = ref<TodoRepeatRule>('none')
const testNoticeMessage = ref('')
let testNoticeTimer: ReturnType<typeof setTimeout> | null = null

const bucketFilters: Array<{ key: 'all' | ReminderBucket; label: string }> = [
  { key: 'all', label: '全部已设提醒' },
  { key: 'overdue', label: '已逾期' },
  { key: 'today', label: '今日到期' },
  { key: 'upcoming', label: '即将到期' },
  { key: 'unscheduled', label: '未设提醒' },
]

const priorityFilters: Array<{ key: 'all' | TodoPriority; label: string }> = [
  { key: 'all', label: '全部优先级' },
  { key: 'high', label: '紧急' },
  { key: 'medium', label: '重要' },
]

const repeatOptions: Array<{ key: TodoRepeatRule; label: string }> = [
  { key: 'none', label: '不重复' },
  { key: 'daily', label: '每天' },
  { key: 'weekly', label: '每周' },
  { key: 'monthly', label: '每月' },
]

const centerModel = computed(() =>
  buildReminderCenterModel(props.todos, props.reminders, props.nowMs, {
    bucket: selectedBucket.value,
    priority: selectedPriority.value,
  }),
)

function priorityLabel(p: TodoPriority): string {
  if (p === 'high') return '紧急'
  if (p === 'medium') return '重要'
  return '普通'
}

function repeatLabel(r: TodoRepeatRule): string {
  if (r === 'daily') return '每天'
  if (r === 'weekly') return '每周'
  if (r === 'monthly') return '每月'
  return ''
}

function openEditor(item: EnrichedTodoReminderItem): void {
  if (editingId.value === item.id) {
    editingId.value = null
    return
  }
  const existing = props.reminders[String(item.id)]
  draftDueAt.value = existing?.dueAt ?? computeSnoozedDueAt(props.nowMs, 'tomorrow9')
  draftPriority.value = existing?.priority ?? 'normal'
  draftRepeat.value = existing?.repeat ?? 'none'
  editingId.value = item.id
}

function saveEditor(id: number): void {
  const dueAt = draftDueAt.value.trim()
  const priority = draftPriority.value
  const repeat = draftRepeat.value
  if (!dueAt && priority === 'normal' && repeat === 'none') {
    emit('updateReminder', id, null)
  } else {
    emit('updateReminder', id, {
      ...(dueAt ? { dueAt } : {}),
      ...(priority !== 'normal' ? { priority } : {}),
      ...(repeat !== 'none' ? { repeat } : {}),
      notified: false,
    })
  }
  editingId.value = null
}

function clearReminder(id: number): void {
  emit('updateReminder', id, null)
  if (editingId.value === id) editingId.value = null
}

function snoozeItem(
  item: EnrichedTodoReminderItem,
  preset: '1h' | '3h' | 'tomorrow9' | 'nextMon9',
): void {
  const existing = props.reminders[String(item.id)]
  const nextDue = computeSnoozedDueAt(props.nowMs, preset)
  emit('updateReminder', item.id, {
    ...existing,
    dueAt: nextDue,
    snoozedUntil: undefined,
    notified: false,
  })
}

function advanceRepeatCycle(item: EnrichedTodoReminderItem): void {
  const existing = props.reminders[String(item.id)]
  const baseDue = item.dueAt ?? computeSnoozedDueAt(props.nowMs, 'tomorrow9')
  const nextDue = computeNextRepeatDueAt(baseDue, item.repeat)
  if (!nextDue) {
    emit('toggleTodo', item.id)
    return
  }
  emit('updateReminder', item.id, {
    ...existing,
    dueAt: nextDue,
    repeat: item.repeat,
    priority: item.priority,
    notified: false,
  })
}

function sendTestNotification(): void {
  if (props.notificationSupported && props.notificationPermission === 'granted') {
    try {
      new Notification('想做的事 · 智能提醒中心', {
        body: `当前共 ${centerModel.value.summary.totalScheduled} 项提醒，今日到期 ${centerModel.value.summary.todayCount} 项`,
      })
    } catch {
      // 受限环境静默降级
    }
  }
  testNoticeMessage.value = '已发送提醒检测'
  if (testNoticeTimer) clearTimeout(testNoticeTimer)
  testNoticeTimer = setTimeout(() => {
    testNoticeMessage.value = ''
  }, 2400)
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
        <span v-if="centerModel.summary.highPriorityPending > 0" class="rc-badge is-high">
          紧急待办 {{ centerModel.summary.highPriorityPending }}
        </span>
      </div>

      <div class="rc-perm-actions">
        <span v-if="testNoticeMessage" class="rc-notice-feedback" role="status">
          {{ testNoticeMessage }}
        </span>
        <button
          v-if="notificationSupported && notificationPermission !== 'granted'"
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
          @click="sendTestNotification"
        >
          发送测试提醒
        </button>
      </div>
    </header>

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
          {{ tab.label }}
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

    <div v-if="centerModel.items.length === 0" class="rc-empty">
      当前筛选下暂无提醒事项，可切换到「未设提醒」为待办配置到期时间与周期
    </div>

    <ul v-else class="rc-list">
      <li v-for="item in centerModel.items" :key="item.id" class="rc-item" :class="`is-${item.bucket}`">
        <div class="rc-item-main">
          <button
            type="button"
            class="rc-check"
            :aria-label="`标记完成：${item.content}`"
            @click="emit('toggleTodo', item.id)"
          >
            <span class="rc-check-dot" />
          </button>

          <div class="rc-item-body">
            <div class="rc-item-top">
              <span class="rc-item-title">{{ item.content }}</span>
              <span class="rc-tag" :data-author="item.author">{{ authorName(item.author) }}</span>
              <span class="rc-tag" :data-priority="item.priority">{{ priorityLabel(item.priority) }}</span>
              <span v-if="item.repeat !== 'none'" class="rc-tag is-repeat">
                {{ repeatLabel(item.repeat) }}
              </span>
              <span class="rc-remaining" :class="`is-${item.bucket}`">
                {{ item.remainingLabel }}
              </span>
            </div>

            <div class="rc-item-actions">
              <button type="button" class="rc-snooze" @click="snoozeItem(item, '1h')">延后 1h</button>
              <button type="button" class="rc-snooze" @click="snoozeItem(item, '3h')">延后 3h</button>
              <button type="button" class="rc-snooze" @click="snoozeItem(item, 'tomorrow9')">明早 9:00</button>
              <button type="button" class="rc-snooze" @click="snoozeItem(item, 'nextMon9')">下周一</button>
              <button
                v-if="item.repeat !== 'none'"
                type="button"
                class="rc-snooze is-repeat-advance"
                @click="advanceRepeatCycle(item)"
              >
                完成并顺延下一周期
              </button>
              <button
                type="button"
                class="rc-snooze"
                :aria-expanded="editingId === item.id"
                @click="openEditor(item)"
              >
                {{ editingId === item.id ? '收起设置' : '调整提醒' }}
              </button>
              <button
                v-if="item.dueAt || item.priority !== 'normal' || item.repeat !== 'none'"
                type="button"
                class="rc-snooze is-clear"
                @click="clearReminder(item.id)"
              >
                清除
              </button>
            </div>
          </div>
        </div>

        <form v-if="editingId === item.id" class="rc-editor form-row" @submit.prevent="saveEditor(item.id)">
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
          <button type="submit" class="rc-btn primary">保存提醒</button>
        </form>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.rc-card { padding: 18px 20px; display: grid; gap: 14px; }
.rc-head, .rc-title-wrap, .rc-perm-actions, .rc-filters, .rc-pill-group, .rc-item-main, .rc-item-top, .rc-item-actions {
  display: flex; align-items: center; flex-wrap: wrap; gap: 8px;
}
.rc-head, .rc-filters { justify-content: space-between; }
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
.rc-badge.is-high {
  background: rgba(236, 72, 153, 0.18); border-color: rgba(236, 72, 153, 0.4); color: #fbcfe8;
}
.rc-notice-feedback { font-size: 12px; color: var(--success); }
.rc-pill, .rc-btn, .rc-snooze {
  min-height: 28px; padding: 0 10px; border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04); color: var(--text-normal); cursor: pointer;
}
.rc-pill[aria-pressed='true'], .rc-btn.primary, .rc-snooze.is-repeat-advance {
  background: rgba(244, 114, 182, 0.18); border-color: rgba(244, 114, 182, 0.5); color: #fff; font-weight: 600;
}
.rc-snooze:hover, .rc-pill:hover, .rc-btn:hover { background: rgba(255, 255, 255, 0.1); }
.rc-snooze.is-clear { color: var(--danger); border-color: rgba(252, 165, 165, 0.28); }
.rc-empty { padding: 22px 12px; text-align: center; font-size: 13px; color: rgba(255, 255, 255, 0.65); }
.rc-list { list-style: none; display: grid; gap: 10px; }
.rc-item {
  padding: 10px 12px; border-radius: 14px; border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(2, 6, 23, 0.22); display: grid; gap: 8px;
}
.rc-item.is-overdue { border-color: rgba(244, 63, 94, 0.32); }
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
.rc-tag, .rc-remaining { padding: 1px 8px; font-size: 11px; border: 1px solid rgba(255, 255, 255, 0.12); }
.rc-tag[data-author='tangwz'] { background: rgba(129, 140, 248, 0.15); color: #c7d2fe; border-color: rgba(129, 140, 248, 0.3); }
.rc-tag[data-author='lixq'] { background: rgba(244, 114, 182, 0.15); color: #fbcfe8; border-color: rgba(244, 114, 182, 0.3); }
.rc-tag[data-priority='high'] { background: rgba(244, 63, 94, 0.2); color: #fecdd3; border-color: rgba(244, 63, 94, 0.4); }
.rc-tag[data-priority='medium'] { background: rgba(245, 158, 11, 0.18); color: #fde68a; border-color: rgba(245, 158, 11, 0.38); }
.rc-tag.is-repeat { background: rgba(99, 102, 241, 0.18); color: #e0e7ff; border-color: rgba(99, 102, 241, 0.38); }
.rc-remaining { margin-left: auto; font-variant-numeric: tabular-nums; color: rgba(255, 255, 255, 0.72); }
.rc-editor { padding-top: 6px; border-top: 1px solid rgba(255, 255, 255, 0.06); flex-wrap: wrap; gap: 8px; }
.rc-editor .field.is-compact {
  min-height: 30px; padding: 3px 8px; border-radius: 8px; font-size: 12px;
  border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(2, 6, 23, 0.4); color: var(--text-strong);
}
</style>
