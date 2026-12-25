<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  BLOCKER_LABELS,
  COLLAB_PLAYBOOK_TEMPLATES,
  HANDOFF_LABELS,
  appendTodoCollabCheckin,
  applyCollabPlaybookTemplate,
  applyWorkloadRebalance,
  batchAssignTodos,
  buildCollabActivityFeed,
  buildTodosCollabBoard,
  collectHandoffNudges,
  computeCollabVelocityMetrics,
  computePartnerWorkloadSummary,
  exportCollabBoardJson,
  filterCollabActivityFeed,
  formatCollabSummaryMarkdown,
  removeTodoSubtask,
  setTodoCollabBlocker,
  setTodoEffortPoints,
  suggestWorkloadRebalance,
  toggleTodoSubtask,
  upsertTodoSubtask,
  type CollabHandoffState,
  type CollabHandoffNudge,
  type TodoAssignee,
  type TodoBlockerState,
  type TodoCollabMap,
  type TodoCollabMeta,
} from '@/lib/todosCollab'

const props = defineProps<{
  todos: ReadonlyArray<{
    id: number
    author: string
    content: string
    done: boolean
    created_at?: number
  }>
  assignees: Record<string, TodoAssignee>
  collabMap: TodoCollabMap
  authorName: (key: string) => string
  canEditTodo: (id: number) => boolean
}>()

const emit = defineEmits<{
  'update:assignees': [next: Record<string, TodoAssignee>]
  'update:collabMap': [next: TodoCollabMap]
  'toggle-todo': [id: number]
}>()

const handoffFilter = ref<'all' | CollabHandoffState | 'blocked'>('all')
const selectedIds = ref<number[]>([])
const expandedTodoId = ref<number | null>(null)
const subtaskDrafts = ref<Record<number, string>>({})
const subtaskAssignees = ref<Record<number, TodoAssignee>>({})
const checkinDrafts = ref<Record<number, string>>({})
const checkinAuthors = ref<Record<number, TodoAssignee>>({})
const showActivityFeed = ref(false)
const feedAuthorFilter = ref<'all' | TodoAssignee>('all')
const feedSearchQuery = ref('')
const copied = ref(false)
const jsonExported = ref(false)
let copyTimer: ReturnType<typeof setTimeout> | null = null

const EFFORT_OPTIONS = [1, 2, 3, 5, 8] as const
const BLOCKER_OPTIONS: TodoBlockerState[] = ['clear', 'blocked', 'waiting-external']

const board = computed(() =>
  buildTodosCollabBoard(props.todos, {
    assignees: props.assignees,
    collabMap: props.collabMap,
  }),
)

const velocity = computed(() =>
  computeCollabVelocityMetrics(props.todos, {
    assignees: props.assignees,
    collabMap: props.collabMap,
  }),
)

const recommendation = computed(() =>
  suggestWorkloadRebalance(props.todos, {
    assignees: props.assignees,
    collabMap: props.collabMap,
  }),
)

const canRebalance = computed(() => {
  const ids = recommendation.value.candidateTodoIds
  return ids.length > 0 && ids.every(props.canEditTodo)
})
const canBatchAssign = computed(() => selectedIds.value.length > 0 && selectedIds.value.every(props.canEditTodo))

const workloadSummary = computed(() =>
  computePartnerWorkloadSummary(props.todos, {
    assignees: props.assignees,
    collabMap: props.collabMap,
  }),
)

const workloadSegments = computed(() => {
  const p = workloadSummary.value.partners
  const total = p.tangwz.pendingPoints + p.shared.pendingPoints + p.lixq.pendingPoints
  if (total <= 0) {
    return { tangwz: 34, shared: 32, lixq: 34, empty: true }
  }
  return {
    tangwz: Math.round((p.tangwz.pendingPoints / total) * 100),
    shared: Math.round((p.shared.pendingPoints / total) * 100),
    lixq: Math.max(0, 100 - Math.round((p.tangwz.pendingPoints / total) * 100) - Math.round((p.shared.pendingPoints / total) * 100)),
    empty: false,
  }
})

const nudges = computed(() =>
  collectHandoffNudges(props.todos, {
    assignees: props.assignees,
    collabMap: props.collabMap,
  }),
)

const activityFeed = computed(() =>
  buildCollabActivityFeed(props.todos, {
    collabMap: props.collabMap,
    limit: 30,
  }),
)

const filteredActivityFeed = computed(() =>
  filterCollabActivityFeed(activityFeed.value, {
    author: feedAuthorFilter.value,
    query: feedSearchQuery.value,
  }),
)

function resolveNudge(nudge: CollabHandoffNudge): void {
  if (nudge.priority === 'normal') {
    handoffFilter.value = 'all'
    expandedTodoId.value = nudge.todoId
    return
  }
  if (!props.canEditTodo(nudge.todoId)) return
  if (nudge.blocker !== 'clear') {
    updateMeta(nudge.todoId, (prev) => setTodoCollabBlocker(prev, 'clear', ''))
  } else if (nudge.handoff === 'needs-review' || nudge.handoff === 'waiting-partner') {
    updateMeta(nudge.todoId, (prev) => ({
      ...prev,
      handoff: 'none',
      updatedAt: Date.now(),
    }))
  }
}

const lanesConfig = computed<Array<{ key: TodoAssignee; label: string }>>(() => [
  { key: 'tangwz', label: `${props.authorName('tangwz')} 负责` },
  { key: 'shared', label: '共同协作' },
  { key: 'lixq', label: `${props.authorName('lixq')} 负责` },
])

function filterLaneItems(key: TodoAssignee) {
  const list = board.value.lanes[key]
  if (handoffFilter.value === 'all') return list
  if (handoffFilter.value === 'blocked') {
    return list.filter((item) => item.blocker === 'blocked' || item.blocker === 'waiting-external')
  }
  return list.filter((item) => item.handoff === handoffFilter.value)
}

function updateMeta(todoId: number, updater: (prev: TodoCollabMeta | undefined) => TodoCollabMeta): void {
  if (!props.canEditTodo(todoId)) return
  const key = String(todoId)
  const nextMeta = updater(props.collabMap[key])
  emit('update:collabMap', {
    ...props.collabMap,
    [key]: nextMeta,
  })
}

function setAssignee(todoId: number, target: TodoAssignee): void {
  if (!props.canEditTodo(todoId)) return
  const key = String(todoId)
  emit('update:assignees', {
    ...props.assignees,
    [key]: target,
  })
  updateMeta(todoId, (prev) => ({
    ...prev,
    assignee: target,
    updatedAt: Date.now(),
  }))
}

function cycleHandoff(todoId: number, current: CollabHandoffState): void {
  const order: CollabHandoffState[] = ['none', 'co-working', 'waiting-partner', 'needs-review']
  const next = order[(order.indexOf(current) + 1) % order.length]!
  updateMeta(todoId, (prev) => ({
    ...prev,
    handoff: next,
    updatedAt: Date.now(),
  }))
}

function saveNote(todoId: number, note: string): void {
  updateMeta(todoId, (prev) => ({
    ...prev,
    note: note.trim().slice(0, 160),
    updatedAt: Date.now(),
  }))
}

function onSetEffort(todoId: number, points: number): void {
  updateMeta(todoId, (prev) => setTodoEffortPoints(prev, points))
}

function onSetBlocker(todoId: number, blocker: TodoBlockerState): void {
  const currentReason = props.collabMap[String(todoId)]?.blockerReason ?? ''
  updateMeta(todoId, (prev) => setTodoCollabBlocker(prev, blocker, currentReason))
}

function onSaveBlockerReason(todoId: number, reason: string): void {
  const currentBlocker = props.collabMap[String(todoId)]?.blocker ?? 'blocked'
  updateMeta(todoId, (prev) => setTodoCollabBlocker(prev, currentBlocker, reason))
}

function onApplyTemplate(todoId: number, templateId: string): void {
  if (!templateId) return
  updateMeta(todoId, (prev) => applyCollabPlaybookTemplate(prev, templateId))
}

function addSubtask(todoId: number): void {
  const title = (subtaskDrafts.value[todoId] ?? '').trim()
  if (!title) return
  const assignee = subtaskAssignees.value[todoId] ?? 'shared'
  updateMeta(todoId, (prev) => upsertTodoSubtask(prev, { title, assignee }))
  subtaskDrafts.value = { ...subtaskDrafts.value, [todoId]: '' }
}

function onToggleSubtask(todoId: number, subId: string): void {
  updateMeta(todoId, (prev) => toggleTodoSubtask(prev, subId))
}

function onRemoveSubtask(todoId: number, subId: string): void {
  updateMeta(todoId, (prev) => removeTodoSubtask(prev, subId))
}

function addCheckin(todoId: number): void {
  const message = (checkinDrafts.value[todoId] ?? '').trim()
  if (!message) return
  const author = checkinAuthors.value[todoId] ?? 'shared'
  updateMeta(todoId, (prev) => appendTodoCollabCheckin(prev, { author, message }))
  checkinDrafts.value = { ...checkinDrafts.value, [todoId]: '' }
}

function runAutoRebalance(): void {
  if (!canRebalance.value) return
  const res = applyWorkloadRebalance(props.assignees, props.collabMap, recommendation.value, 'shared')
  emit('update:assignees', res.assignees)
  emit('update:collabMap', res.collabMap)
}

function toggleSelect(todoId: number): void {
  if (!props.canEditTodo(todoId)) return
  const idx = selectedIds.value.indexOf(todoId)
  if (idx >= 0) {
    selectedIds.value = selectedIds.value.filter((id) => id !== todoId)
  } else {
    selectedIds.value = [...selectedIds.value, todoId]
  }
}

function runBatchAssign(target: TodoAssignee): void {
  if (!canBatchAssign.value) return
  const nextAssignees = batchAssignTodos(props.assignees, selectedIds.value, target)
  emit('update:assignees', nextAssignees)
  const nextCollab: TodoCollabMap = { ...props.collabMap }
  const now = Date.now()
  for (const id of selectedIds.value) {
    const k = String(id)
    nextCollab[k] = {
      ...nextCollab[k],
      assignee: target,
      updatedAt: now,
    }
  }
  emit('update:collabMap', nextCollab)
  selectedIds.value = []
}

async function copySummary(): Promise<void> {
  const md = formatCollabSummaryMarkdown(board.value, props.authorName)
  try {
    await navigator.clipboard.writeText(md)
    copied.value = true
    if (copyTimer) clearTimeout(copyTimer)
    copyTimer = setTimeout(() => {
      copied.value = false
    }, 2000)
  } catch {
    copied.value = false
  }
}

async function copyBoardJson(): Promise<void> {
  const payload = exportCollabBoardJson(board.value, velocity.value)
  try {
    await navigator.clipboard.writeText(payload)
    jsonExported.value = true
    setTimeout(() => {
      jsonExported.value = false
    }, 2000)
  } catch {
    jsonExported.value = false
  }
}
</script>

<template>
  <section class="collab-panel glass enter" style="--d: 0.18s" aria-label="双人协作看板">
    <header class="cp-head">
      <div>
        <h2 class="cp-title">双人协作四期 · 负载平衡与动态看板</h2>
        <p class="cp-sub">{{ board.workloadBalance.suggestion }}</p>
      </div>
      <div class="cp-head-actions">
        <span class="cp-score glass-chip" title="综合完成率、共创占比、子步骤推进与负载均衡">
          默契度 <strong>{{ board.synergyScore }}</strong>/100
        </span>
        <span class="cp-score glass-chip">
          能量点 <strong>{{ velocity.completedEffortPoints }}/{{ velocity.totalEffortPoints }}</strong> ({{ velocity.effortCompletionPct }}%)
        </span>
        <span class="cp-score glass-chip" :class="{ 'is-alert': velocity.blockedCount > 0 }">
          阻塞项 <strong>{{ velocity.blockedCount }}</strong>
        </span>
        <span class="cp-score glass-chip">
          协作打卡 <strong>{{ velocity.checkinCount }}</strong>
        </span>
        <span class="cp-score glass-chip">
          共 <strong>{{ props.todos.length }}</strong> 项
        </span>
        <span
          v-if="props.todos.length > 0"
          class="cp-score glass-chip"
          title="非阻塞待办占比"
        >
          顺畅度 <strong>{{ Math.round(((props.todos.length - velocity.blockedCount) / props.todos.length) * 100) }}%</strong>
        </span>
        <button
          v-if="handoffFilter !== 'all'"
          type="button"
          class="cp-btn glass-chip"
          @click="handoffFilter = 'all'"
        >
          重置筛选
        </button>
        <button
          v-if="selectedIds.length > 0"
          type="button"
          class="cp-btn glass-chip"
          @click="selectedIds = []"
        >
          取消已选 ({{ selectedIds.length }})
        </button>
        <button
          v-if="velocity.blockedCount > 0"
          type="button"
          class="cp-btn glass-chip"
          :class="{ 'is-active': handoffFilter === 'blocked' }"
          :aria-pressed="handoffFilter === 'blocked'"
          @click="handoffFilter = handoffFilter === 'blocked' ? 'all' : 'blocked'"
        >
          {{ handoffFilter === 'blocked' ? '显示全部' : `仅看阻塞 (${velocity.blockedCount})` }}
        </button>
        <button type="button" class="cp-btn glass-chip" @click="copySummary">
          {{ copied ? '已复制简报' : '复制协作简报' }}
        </button>
        <button type="button" class="cp-btn glass-chip" @click="copyBoardJson">
          {{ jsonExported ? '已导出JSON' : '导出JSON' }}
        </button>
      </div>
    </header>

    <div class="cp-workload-bar glass-chip" aria-label="双人负载概览">
      <span>均衡度 <strong>{{ workloadSummary.balanceScore }}%</strong></span>
      <span>总待办 <strong>{{ todos.filter((t) => !t.done).length }}</strong> 项</span>
      <span>{{ authorName('tangwz') }} 待办 {{ workloadSummary.partners.tangwz.pendingCount }} 项 ({{ workloadSummary.partners.tangwz.pendingPoints }}pt)</span>
      <span>共同 {{ workloadSummary.partners.shared.pendingCount }} 项 ({{ workloadSummary.partners.shared.pendingPoints }}pt)</span>
      <span>{{ authorName('lixq') }} 待办 {{ workloadSummary.partners.lixq.pendingCount }} 项 ({{ workloadSummary.partners.lixq.pendingPoints }}pt)</span>
      <span
        class="cp-workload-meter"
        :class="{ 'is-empty': workloadSegments.empty }"
        role="img"
        :aria-label="`负载分布：${authorName('tangwz')} ${workloadSegments.tangwz}%、共同 ${workloadSegments.shared}%、${authorName('lixq')} ${workloadSegments.lixq}%`"
        :title="`${authorName('tangwz')} ${workloadSegments.tangwz}% · 共同 ${workloadSegments.shared}% · ${authorName('lixq')} ${workloadSegments.lixq}%`"
      >
        <span class="cp-wm-seg is-tangwz" :style="{ width: `${workloadSegments.tangwz}%` }"></span>
        <span class="cp-wm-seg is-shared" :style="{ width: `${workloadSegments.shared}%` }"></span>
        <span class="cp-wm-seg is-lixq" :style="{ width: `${workloadSegments.lixq}%` }"></span>
      </span>
      <button
        v-if="recommendation.candidateTodoIds.length > 0"
        type="button"
        class="cp-mini-btn cp-rebalance-btn"
        :disabled="!canRebalance"
        :title="canRebalance ? `将 ${recommendation.candidateTodoIds.length} 项待办转为共同协作以均衡负载` : '建议包含他人创建的待办，无法一键调整'"
        @click="runAutoRebalance"
      >
        智能均衡 ({{ recommendation.candidateTodoIds.length }})
      </button>
      <button type="button" class="cp-mini-btn" @click="showActivityFeed = !showActivityFeed">
        {{ showActivityFeed ? '收起动态流' : `协作动态 (${activityFeed.length})` }}
      </button>
    </div>

    <div v-if="nudges.length > 0" class="cp-nudges glass-chip" role="status">
      <div class="cp-nudges-head">
        <span>待关注提醒 ({{ nudges.length }})</span>
      </div>
      <ul class="cp-nudge-list">
        <li v-for="nudge in nudges.slice(0, 3)" :key="nudge.todoId" class="cp-nudge-item" :data-priority="nudge.priority">
          <span class="cp-nudge-text">{{ nudge.content }} · <em>{{ nudge.reason }}</em></span>
          <button type="button" class="cp-mini-btn" :disabled="nudge.priority !== 'normal' && !canEditTodo(nudge.todoId)" @click="resolveNudge(nudge)">
            {{ nudge.priority === 'normal' ? '查看' : nudge.blocker !== 'clear' ? '解除阻塞' : '确认接力' }}
          </button>
        </li>
      </ul>
    </div>

    <div v-if="showActivityFeed" class="cp-feed glass-chip" aria-label="协作动态审计流">
      <div class="cp-feed-head">
        <div class="cp-filters">
          <button type="button" class="cp-chip" :class="{ active: feedAuthorFilter === 'all' }" @click="feedAuthorFilter = 'all'">全部</button>
          <button type="button" class="cp-chip" :class="{ active: feedAuthorFilter === 'tangwz' }" @click="feedAuthorFilter = 'tangwz'">{{ authorName('tangwz') }}</button>
          <button type="button" class="cp-chip" :class="{ active: feedAuthorFilter === 'shared' }" @click="feedAuthorFilter = 'shared'">共同</button>
          <button type="button" class="cp-chip" :class="{ active: feedAuthorFilter === 'lixq' }" @click="feedAuthorFilter = 'lixq'">{{ authorName('lixq') }}</button>
        </div>
        <input
          v-model="feedSearchQuery"
          type="search"
          class="field cp-feed-search"
          placeholder="筛选打卡关键词..."
          maxlength="40"
        />
      </div>
      <div v-if="filteredActivityFeed.length === 0" class="cp-empty">暂无匹配的协作打卡记录</div>
      <ul v-else class="cp-subtasks">
        <li v-for="entry in filteredActivityFeed.slice(0, 10)" :key="entry.id" class="cp-sub-item">
          <span class="cp-sub-who">[{{ entry.author === 'shared' ? '共同' : authorName(entry.author) }}]</span>
          <span class="cp-sub-title">{{ entry.todoContent }}：{{ entry.message }}</span>
        </li>
      </ul>
    </div>

    <div v-if="recommendation.candidateTodoIds.length > 0" class="cp-rebalance glass-chip" role="status">
      <span class="cp-rebalance-text">智能减负调度建议：{{ recommendation.summaryText }}</span>
      <button type="button" class="cp-mini-btn cp-rebalance-btn" :disabled="!canRebalance" @click="runAutoRebalance">
        一键均衡负载
      </button>
    </div>

    <div class="cp-toolbar">
      <div class="cp-filters" role="group" aria-label="交接状态筛选">
        <button type="button" class="cp-chip" :class="{ active: handoffFilter === 'all' }" @click="handoffFilter = 'all'">
          全部 ({{ todos.length }})
        </button>
        <button type="button" class="cp-chip" :class="{ active: handoffFilter === 'co-working' }" @click="handoffFilter = 'co-working'">
          双人共创 ({{ board.handoffCounts['co-working'] }})
        </button>
        <button type="button" class="cp-chip" :class="{ active: handoffFilter === 'waiting-partner' }" @click="handoffFilter = 'waiting-partner'">
          等对方接力 ({{ board.handoffCounts['waiting-partner'] }})
        </button>
        <button type="button" class="cp-chip" :class="{ active: handoffFilter === 'needs-review' }" @click="handoffFilter = 'needs-review'">
          需对方确认 ({{ board.handoffCounts['needs-review'] }})
        </button>
        <button type="button" class="cp-chip" :class="{ active: handoffFilter === 'blocked' }" @click="handoffFilter = 'blocked'">
          受阻/待援 ({{ velocity.blockedCount }})
        </button>
      </div>

      <div v-if="selectedIds.length > 0" class="cp-batch">
        <span class="cp-batch-label">已选 {{ selectedIds.length }} 项：</span>
        <button type="button" class="cp-mini-btn" :disabled="!canBatchAssign" @click="runBatchAssign('tangwz')">指派 {{ authorName('tangwz') }}</button>
        <button type="button" class="cp-mini-btn" :disabled="!canBatchAssign" @click="runBatchAssign('shared')">设为共同</button>
        <button type="button" class="cp-mini-btn" :disabled="!canBatchAssign" @click="runBatchAssign('lixq')">指派 {{ authorName('lixq') }}</button>
        <button type="button" class="cp-mini-btn is-muted" @click="selectedIds = []">取消</button>
      </div>
    </div>

    <div class="cp-lanes">
      <div v-for="lane in lanesConfig" :key="lane.key" class="cp-lane glass-chip" :data-lane="lane.key">
        <div class="cp-lane-head">
          <h3 class="cp-lane-title">{{ lane.label }}</h3>
          <span class="cp-lane-count">{{ filterLaneItems(lane.key).length }}</span>
        </div>

        <div v-if="filterLaneItems(lane.key).length === 0" class="cp-empty">暂无匹配任务</div>

        <ul v-else class="cp-card-list">
          <li v-for="item in filterLaneItems(lane.key)" :key="item.id" class="cp-card" :class="{ 'is-done': item.done }">
            <div class="cp-card-top">
              <label class="cp-select">
                <input type="checkbox" :disabled="!canEditTodo(item.id)" :aria-label="`选择待办：${item.content}`" :checked="selectedIds.includes(item.id)" @change="toggleSelect(item.id)" />
              </label>
              <button type="button" class="cp-done-toggle" :disabled="!canEditTodo(item.id)" :aria-label="item.done ? '标为未完成' : '标为已完成'" @click="emit('toggle-todo', item.id)">
                {{ item.done ? '✓' : '○' }}
              </button>
              <span class="cp-card-text" @click="expandedTodoId = expandedTodoId === item.id ? null : item.id">{{ item.content }}</span>
              <span class="cp-pt-tag">{{ item.effortPoints }}pt</span>
            </div>

            <div class="cp-card-meta">
              <button type="button" class="cp-badge" :disabled="!canEditTodo(item.id)" :data-handoff="item.handoff" :title="canEditTodo(item.id) ? '点击切换交接状态' : '仅待办作者可切换交接状态'" @click="cycleHandoff(item.id, item.handoff)">
                {{ HANDOFF_LABELS[item.handoff] }}
              </button>
              <span v-if="item.blocker !== 'clear'" class="cp-badge cp-blocker-tag" :data-blocker="item.blocker">
                {{ BLOCKER_LABELS[item.blocker] }}
              </span>
              <div class="cp-assign-switch">
                <button type="button" :disabled="!canEditTodo(item.id)" :class="{ on: lane.key === 'tangwz' }" @click="setAssignee(item.id, 'tangwz')">T</button>
                <button type="button" :disabled="!canEditTodo(item.id)" :class="{ on: lane.key === 'shared' }" @click="setAssignee(item.id, 'shared')">共</button>
                <button type="button" :disabled="!canEditTodo(item.id)" :class="{ on: lane.key === 'lixq' }" @click="setAssignee(item.id, 'lixq')">L</button>
              </div>
              <button
                type="button"
                class="cp-expand-btn"
                :aria-label="`子步骤 ${item.subtaskDone}/${item.subtaskTotal}：${item.content}`"
                :aria-expanded="expandedTodoId === item.id"
                @click="expandedTodoId = expandedTodoId === item.id ? null : item.id"
              >
                子步骤 {{ item.subtaskDone }}/{{ item.subtaskTotal }} {{ expandedTodoId === item.id ? '▴' : '▾' }}
              </button>
            </div>

            <p v-if="item.note && expandedTodoId !== item.id" class="cp-note-preview">{{ item.note }}</p>

            <div v-if="expandedTodoId === item.id" class="cp-detail">
              <div class="cp-v3-row">
                <div class="cp-assign-switch" role="group" aria-label="能量点估算">
                  <button
                    v-for="pt in EFFORT_OPTIONS"
                    :key="pt"
                    type="button"
                    :disabled="!canEditTodo(item.id)"
                    :class="{ on: (collabMap[String(item.id)]?.effortPoints ?? 1) === pt }"
                    @click="onSetEffort(item.id, pt)"
                  >
                    {{ pt }}pt
                  </button>
                </div>

                <div class="cp-assign-switch" role="group" aria-label="阻塞状态">
                  <button
                    v-for="st in BLOCKER_OPTIONS"
                    :key="st"
                    type="button"
                    :disabled="!canEditTodo(item.id)"
                    :class="{ on: (collabMap[String(item.id)]?.blocker ?? 'clear') === st }"
                    @click="onSetBlocker(item.id, st)"
                  >
                    {{ BLOCKER_LABELS[st] }}
                  </button>
                </div>

                <select
                  class="field cp-tpl-select"
                  :disabled="!canEditTodo(item.id)"
                  aria-label="套用协作模板"
                  value=""
                  @change="onApplyTemplate(item.id, ($event.target as HTMLSelectElement).value); ($event.target as HTMLSelectElement).value = ''"
                >
                  <option value="">套用协作模板...</option>
                  <option v-for="tpl in COLLAB_PLAYBOOK_TEMPLATES" :key="tpl.id" :value="tpl.id">
                    {{ tpl.name }} ({{ tpl.effortPoints }}pt)
                  </option>
                </select>
              </div>

              <input
                v-if="(collabMap[String(item.id)]?.blocker ?? 'clear') !== 'clear'"
                type="text"
                class="field cp-note-input"
                :disabled="!canEditTodo(item.id)"
                :value="collabMap[String(item.id)]?.blockerReason ?? ''"
                placeholder="填写受阻/等待原因（如：等周末天气预报确认）..."
                maxlength="100"
                @change="onSaveBlockerReason(item.id, ($event.target as HTMLInputElement).value)"
              />

              <input
                type="text"
                class="field cp-note-input"
                :disabled="!canEditTodo(item.id)"
                :value="collabMap[String(item.id)]?.note ?? ''"
                placeholder="添加交接备注（如：已买好门票，等你选座位）..."
                maxlength="160"
                @change="saveNote(item.id, ($event.target as HTMLInputElement).value)"
              />

              <ul v-if="(collabMap[String(item.id)]?.subtasks ?? []).length > 0" class="cp-subtasks">
                <li v-for="sub in collabMap[String(item.id)]?.subtasks" :key="sub.id" class="cp-sub-item" :class="{ done: sub.done }">
                  <button type="button" class="cp-sub-check" :disabled="!canEditTodo(item.id)" @click="onToggleSubtask(item.id, sub.id)">
                    {{ sub.done ? '☑' : '☐' }}
                  </button>
                  <span class="cp-sub-title">{{ sub.title }}</span>
                  <span class="cp-sub-who">{{ sub.assignee === 'shared' ? '共同' : authorName(sub.assignee) }}</span>
                  <button type="button" class="cp-sub-del" :disabled="!canEditTodo(item.id)" aria-label="删除子步骤" @click="onRemoveSubtask(item.id, sub.id)">×</button>
                </li>
              </ul>

              <div class="cp-sub-form">
                <select
                  class="field cp-sub-select"
                  :disabled="!canEditTodo(item.id)"
                  :value="subtaskAssignees[item.id] ?? 'shared'"
                  @change="subtaskAssignees = { ...subtaskAssignees, [item.id]: ($event.target as HTMLSelectElement).value as TodoAssignee }"
                >
                  <option value="shared">共同</option>
                  <option value="tangwz">{{ authorName('tangwz') }}</option>
                  <option value="lixq">{{ authorName('lixq') }}</option>
                </select>
                <input
                  type="text"
                  class="field cp-sub-input"
                  :disabled="!canEditTodo(item.id)"
                  :value="subtaskDrafts[item.id] ?? ''"
                  placeholder="拆解子步骤..."
                  maxlength="60"
                  @input="subtaskDrafts = { ...subtaskDrafts, [item.id]: ($event.target as HTMLInputElement).value }"
                  @keydown.enter.prevent="addSubtask(item.id)"
                />
                <button type="button" class="cp-mini-btn" :disabled="!canEditTodo(item.id)" @click="addSubtask(item.id)">添加</button>
              </div>

              <div class="cp-checkins">
                <span class="cp-sub-who">接力打卡日志 ({{ (collabMap[String(item.id)]?.checkins ?? []).length }})</span>
                <ul v-if="(collabMap[String(item.id)]?.checkins ?? []).length > 0" class="cp-subtasks">
                  <li v-for="chk in collabMap[String(item.id)]?.checkins" :key="chk.id" class="cp-sub-item">
                    <span class="cp-sub-who">[{{ chk.author === 'shared' ? '共同' : authorName(chk.author) }}]</span>
                    <span class="cp-sub-title">{{ chk.message }}</span>
                  </li>
                </ul>
                <div class="cp-sub-form">
                  <select
                    class="field cp-sub-select"
                    :disabled="!canEditTodo(item.id)"
                    :value="checkinAuthors[item.id] ?? 'shared'"
                    @change="checkinAuthors = { ...checkinAuthors, [item.id]: ($event.target as HTMLSelectElement).value as TodoAssignee }"
                  >
                    <option value="shared">共同</option>
                    <option value="tangwz">{{ authorName('tangwz') }}</option>
                    <option value="lixq">{{ authorName('lixq') }}</option>
                  </select>
                  <input
                    type="text"
                    class="field cp-sub-input"
                    :disabled="!canEditTodo(item.id)"
                    :value="checkinDrafts[item.id] ?? ''"
                    placeholder="记录接力进展打卡..."
                    maxlength="140"
                    @input="checkinDrafts = { ...checkinDrafts, [item.id]: ($event.target as HTMLInputElement).value }"
                    @keydown.enter.prevent="addCheckin(item.id)"
                  />
                  <button type="button" class="cp-mini-btn" :disabled="!canEditTodo(item.id)" @click="addCheckin(item.id)">打卡</button>
                </div>
              </div>
            </div>
          </li>
        </ul>
      </div>
    </div>

    <div class="cp-sub-who" role="status" aria-label="协作看板底栏摘要">
      已追踪协作项 {{ Object.keys(collabMap).length }} 项 · 待办总数 {{ todos.length }} 项
    </div>
  </section>
</template>

<style scoped>
.collab-panel{padding:20px 24px;display:grid;gap:14px}
.cp-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}
.cp-title{margin:0;font-size:15px;color:var(--text-strong)}
.cp-sub{margin:3px 0 0;font-size:12px;color:rgba(255,255,255,.72)}
.cp-head-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.cp-score{padding:4px 10px;border-radius:999px;font-size:12px;color:var(--text-normal)}
.cp-score strong{color:#f472b6;font-size:14px}
.cp-btn{padding:5px 12px;border-radius:999px;font-size:12px;color:var(--text-strong);cursor:pointer}
.cp-rebalance{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 12px;border-radius:10px;font-size:12px}
.cp-rebalance-btn{border-color:rgba(236,72,153,.5);color:#fbcfe8}
.cp-toolbar{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
.cp-filters,.cp-batch,.cp-v3-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.cp-chip,.cp-mini-btn{padding:3px 10px;border-radius:999px;font-size:12px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:rgba(255,255,255,.8);cursor:pointer}
.cp-chip.active{border-color:rgba(236,72,153,.5);background:rgba(236,72,153,.18);color:#fff}
.cp-batch-label,.cp-pt-tag{font-size:11px;color:rgba(255,255,255,.65)}
.cp-lanes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.cp-lane{padding:12px;border-radius:14px;display:grid;align-content:start;gap:10px}
.cp-lane-head{display:flex;justify-content:space-between;align-items:center}
.cp-lane-title{margin:0;font-size:13px;color:var(--text-strong)}
.cp-lane-count{font-size:11px;padding:1px 7px;border-radius:999px;background:rgba(255,255,255,.08)}
.cp-empty{font-size:12px;color:rgba(255,255,255,.45);text-align:center;padding:16px 0}
.cp-card-list{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.cp-card{padding:9px 10px;border-radius:10px;border:1px solid rgba(255,255,255,.09);background:rgba(255,255,255,.03);display:grid;gap:6px}
.cp-card.is-done .cp-card-text{text-decoration:line-through;opacity:.55}
.cp-card-top{display:flex;align-items:center;gap:6px}
.cp-done-toggle,.cp-expand-btn,.cp-sub-check,.cp-sub-del{background:none;border:none;color:rgba(255,255,255,.75);cursor:pointer;padding:0;font-size:12px}
.cp-card-text{font-size:13px;color:var(--text-strong);flex:1;cursor:pointer;word-break:break-word}
.cp-card-meta{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
.cp-badge{font-size:11px;padding:2px 7px;border-radius:999px;border:1px solid rgba(255,255,255,.15);background:rgba(255,255,255,.06);color:rgba(255,255,255,.85);cursor:pointer}
.cp-badge[data-handoff="needs-review"],.cp-blocker-tag{border-color:rgba(251,191,36,.45);color:#fde68a}
.cp-badge[data-handoff="waiting-partner"]{border-color:rgba(99,102,241,.45);color:#c7d2fe}
.cp-badge[data-handoff="co-working"]{border-color:rgba(236,72,153,.45);color:#fbcfe8}
.cp-assign-switch{display:inline-flex;border-radius:999px;overflow:hidden;border:1px solid rgba(255,255,255,.14)}
.cp-assign-switch button{background:transparent;border:none;color:rgba(255,255,255,.65);font-size:11px;padding:1px 6px;cursor:pointer}
.cp-assign-switch button.on{background:rgba(236,72,153,.28);color:#fff}
.cp-note-preview{margin:0;font-size:11px;color:rgba(255,255,255,.62)}
.cp-detail,.cp-checkins{display:grid;gap:6px;padding-top:6px;border-top:1px dashed rgba(255,255,255,.1)}
.cp-note-input,.cp-sub-input,.cp-sub-select,.cp-tpl-select{font-size:12px;padding:4px 8px;height:28px}
.cp-subtasks{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.cp-sub-item{display:flex;align-items:center;gap:6px;font-size:12px}
.cp-sub-item.done .cp-sub-title{text-decoration:line-through;opacity:.55}
.cp-sub-title{flex:1;word-break:break-word}
.cp-sub-who{font-size:11px;color:rgba(255,255,255,.55)}
.cp-sub-form{display:flex;gap:4px;align-items:center}
.cp-sub-select{width:72px}
.cp-sub-input,.cp-tpl-select{flex:1}
.cp-workload-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:8px 12px;border-radius:10px;font-size:12px;color:rgba(255,255,255,.82)}
.cp-workload-bar strong{color:#f472b6}
.cp-nudges,.cp-feed{display:grid;gap:8px;padding:10px 12px;border-radius:10px;font-size:12px}
.cp-nudges-head,.cp-feed-head{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
.cp-nudge-list{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.cp-nudge-item{display:flex;justify-content:space-between;align-items:center;gap:8px}
.cp-nudge-text{color:rgba(255,255,255,.88);word-break:break-word}
.cp-nudge-text em{font-style:normal;color:#fde68a}
.cp-feed-search{width:170px;height:26px;font-size:12px;padding:3px 8px}
@media (max-width:860px){.cp-lanes{grid-template-columns:1fr}}
.cp-score.is-alert { border-color: rgba(244, 114, 182, 0.45); color: #fbcfe8; }
.cp-workload-meter { display: inline-flex; width: 5.5rem; height: 6px; border-radius: 999px; overflow: hidden; background: rgba(255, 255, 255, 0.08); vertical-align: middle; }
.cp-workload-meter.is-empty { opacity: 0.45; }
.cp-wm-seg { height: 100%; transition: width 0.25s ease; }
.cp-wm-seg.is-tangwz { background: rgba(96, 165, 250, 0.85); }
.cp-wm-seg.is-shared { background: rgba(167, 139, 250, 0.85); }
.cp-wm-seg.is-lixq { background: rgba(244, 114, 182, 0.85); }
.cp-rebalance-btn { border-color: rgba(167, 139, 250, 0.45); color: #e9d5ff; }
</style>
