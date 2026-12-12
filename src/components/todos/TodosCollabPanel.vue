<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  HANDOFF_LABELS,
  batchAssignTodos,
  buildTodosCollabBoard,
  formatCollabSummaryMarkdown,
  removeTodoSubtask,
  toggleTodoSubtask,
  upsertTodoSubtask,
  type CollabHandoffState,
  type TodoAssignee,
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
}>()

const emit = defineEmits<{
  'update:assignees': [next: Record<string, TodoAssignee>]
  'update:collabMap': [next: TodoCollabMap]
  'toggle-todo': [id: number]
}>()

const handoffFilter = ref<'all' | CollabHandoffState>('all')
const selectedIds = ref<number[]>([])
const expandedTodoId = ref<number | null>(null)
const subtaskDrafts = ref<Record<number, string>>({})
const subtaskAssignees = ref<Record<number, TodoAssignee>>({})
const copied = ref(false)
let copyTimer: ReturnType<typeof setTimeout> | null = null

const board = computed(() =>
  buildTodosCollabBoard(props.todos, {
    assignees: props.assignees,
    collabMap: props.collabMap,
  }),
)

const lanesConfig = computed<Array<{ key: TodoAssignee; label: string }>>(() => [
  { key: 'tangwz', label: `${props.authorName('tangwz')} 负责` },
  { key: 'shared', label: '共同协作' },
  { key: 'lixq', label: `${props.authorName('lixq')} 负责` },
])

function filterLaneItems(key: TodoAssignee) {
  const list = board.value.lanes[key]
  if (handoffFilter.value === 'all') return list
  return list.filter((item) => item.handoff === handoffFilter.value)
}

function updateMeta(todoId: number, updater: (prev: TodoCollabMeta | undefined) => TodoCollabMeta): void {
  const key = String(todoId)
  const nextMeta = updater(props.collabMap[key])
  emit('update:collabMap', {
    ...props.collabMap,
    [key]: nextMeta,
  })
}

function setAssignee(todoId: number, target: TodoAssignee): void {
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

function toggleSelect(todoId: number): void {
  const idx = selectedIds.value.indexOf(todoId)
  if (idx >= 0) {
    selectedIds.value = selectedIds.value.filter((id) => id !== todoId)
  } else {
    selectedIds.value = [...selectedIds.value, todoId]
  }
}

function runBatchAssign(target: TodoAssignee): void {
  if (selectedIds.value.length === 0) return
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
</script>

<template>
  <section class="collab-panel glass enter" style="--d: 0.18s" aria-label="双人协作看板">
    <header class="cp-head">
      <div>
        <h2 class="cp-title">双人协作二期 · 默契看板</h2>
        <p class="cp-sub">{{ board.workloadBalance.suggestion }}</p>
      </div>
      <div class="cp-head-actions">
        <span class="cp-score glass-chip" title="综合完成率、共创占比、子步骤推进与负载均衡">
          默契度 <strong>{{ board.synergyScore }}</strong>/100
        </span>
        <button type="button" class="cp-btn glass-chip" @click="copySummary">
          {{ copied ? '已复制简报' : '复制协作简报' }}
        </button>
      </div>
    </header>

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
      </div>

      <div v-if="selectedIds.length > 0" class="cp-batch">
        <span class="cp-batch-label">已选 {{ selectedIds.length }} 项：</span>
        <button type="button" class="cp-mini-btn" @click="runBatchAssign('tangwz')">指派 {{ authorName('tangwz') }}</button>
        <button type="button" class="cp-mini-btn" @click="runBatchAssign('shared')">设为共同</button>
        <button type="button" class="cp-mini-btn" @click="runBatchAssign('lixq')">指派 {{ authorName('lixq') }}</button>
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
                <input type="checkbox" :checked="selectedIds.includes(item.id)" @change="toggleSelect(item.id)" />
              </label>
              <button type="button" class="cp-done-toggle" :aria-label="item.done ? '标为未完成' : '标为已完成'" @click="emit('toggle-todo', item.id)">
                {{ item.done ? '✓' : '○' }}
              </button>
              <span class="cp-card-text" @click="expandedTodoId = expandedTodoId === item.id ? null : item.id">{{ item.content }}</span>
            </div>

            <div class="cp-card-meta">
              <button type="button" class="cp-badge" :data-handoff="item.handoff" title="点击切换交接状态" @click="cycleHandoff(item.id, item.handoff)">
                {{ HANDOFF_LABELS[item.handoff] }}
              </button>
              <div class="cp-assign-switch">
                <button type="button" :class="{ on: lane.key === 'tangwz' }" @click="setAssignee(item.id, 'tangwz')">T</button>
                <button type="button" :class="{ on: lane.key === 'shared' }" @click="setAssignee(item.id, 'shared')">共</button>
                <button type="button" :class="{ on: lane.key === 'lixq' }" @click="setAssignee(item.id, 'lixq')">L</button>
              </div>
              <button type="button" class="cp-expand-btn" @click="expandedTodoId = expandedTodoId === item.id ? null : item.id">
                子步骤 {{ item.subtaskDone }}/{{ item.subtaskTotal }} {{ expandedTodoId === item.id ? '▴' : '▾' }}
              </button>
            </div>

            <p v-if="item.note && expandedTodoId !== item.id" class="cp-note-preview">{{ item.note }}</p>

            <div v-if="expandedTodoId === item.id" class="cp-detail">
              <input
                type="text"
                class="field cp-note-input"
                :value="collabMap[String(item.id)]?.note ?? ''"
                placeholder="添加交接备注（如：已买好门票，等你选座位）..."
                maxlength="160"
                @change="saveNote(item.id, ($event.target as HTMLInputElement).value)"
              />

              <ul v-if="(collabMap[String(item.id)]?.subtasks ?? []).length > 0" class="cp-subtasks">
                <li v-for="sub in collabMap[String(item.id)]?.subtasks" :key="sub.id" class="cp-sub-item" :class="{ done: sub.done }">
                  <button type="button" class="cp-sub-check" @click="onToggleSubtask(item.id, sub.id)">
                    {{ sub.done ? '☑' : '☐' }}
                  </button>
                  <span class="cp-sub-title">{{ sub.title }}</span>
                  <span class="cp-sub-who">{{ sub.assignee === 'shared' ? '共同' : authorName(sub.assignee) }}</span>
                  <button type="button" class="cp-sub-del" aria-label="删除子步骤" @click="onRemoveSubtask(item.id, sub.id)">×</button>
                </li>
              </ul>

              <div class="cp-sub-form">
                <select
                  class="field cp-sub-select"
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
                  :value="subtaskDrafts[item.id] ?? ''"
                  placeholder="拆解子步骤..."
                  maxlength="60"
                  @input="subtaskDrafts = { ...subtaskDrafts, [item.id]: ($event.target as HTMLInputElement).value }"
                  @keydown.enter.prevent="addSubtask(item.id)"
                />
                <button type="button" class="cp-mini-btn" @click="addSubtask(item.id)">添加</button>
              </div>
            </div>
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>

<style scoped>
.collab-panel{padding:20px 24px;display:grid;gap:14px}
.cp-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}
.cp-title{margin:0;font-size:15px;color:var(--text-strong)}
.cp-sub{margin:3px 0 0;font-size:12px;color:rgba(255,255,255,.72)}
.cp-head-actions{display:flex;align-items:center;gap:8px}
.cp-score{padding:4px 10px;border-radius:999px;font-size:12px;color:var(--text-normal)}
.cp-score strong{color:#f472b6;font-size:14px}
.cp-btn{padding:5px 12px;border-radius:999px;font-size:12px;color:var(--text-strong);cursor:pointer}
.cp-toolbar{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
.cp-filters,.cp-batch{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.cp-chip,.cp-mini-btn{padding:3px 10px;border-radius:999px;font-size:12px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:rgba(255,255,255,.8);cursor:pointer}
.cp-chip.active{border-color:rgba(236,72,153,.5);background:rgba(236,72,153,.18);color:#fff}
.cp-batch-label{font-size:12px;color:rgba(255,255,255,.7)}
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
.cp-badge[data-handoff="needs-review"]{border-color:rgba(251,191,36,.45);color:#fde68a}
.cp-badge[data-handoff="waiting-partner"]{border-color:rgba(99,102,241,.45);color:#c7d2fe}
.cp-badge[data-handoff="co-working"]{border-color:rgba(236,72,153,.45);color:#fbcfe8}
.cp-assign-switch{display:inline-flex;border-radius:999px;overflow:hidden;border:1px solid rgba(255,255,255,.14)}
.cp-assign-switch button{background:transparent;border:none;color:rgba(255,255,255,.65);font-size:11px;padding:1px 6px;cursor:pointer}
.cp-assign-switch button.on{background:rgba(236,72,153,.28);color:#fff}
.cp-note-preview{margin:0;font-size:11px;color:rgba(255,255,255,.62)}
.cp-detail{display:grid;gap:6px;padding-top:6px;border-top:1px dashed rgba(255,255,255,.1)}
.cp-note-input,.cp-sub-input,.cp-sub-select{font-size:12px;padding:4px 8px;height:28px}
.cp-subtasks{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.cp-sub-item{display:flex;align-items:center;gap:6px;font-size:12px}
.cp-sub-item.done .cp-sub-title{text-decoration:line-through;opacity:.55}
.cp-sub-title{flex:1;word-break:break-word}
.cp-sub-who{font-size:11px;color:rgba(255,255,255,.55)}
.cp-sub-form{display:flex;gap:4px;align-items:center}
.cp-sub-select{width:72px}
.cp-sub-input{flex:1}
@media (max-width:860px){.cp-lanes{grid-template-columns:1fr}}
</style>
