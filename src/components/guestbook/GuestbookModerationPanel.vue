<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { adminDeleteGuestbook, type GuestbookMessage } from '@/lib/api'
import {
  auditGuestbookList,
  type MessageAuditResult,
  type ModerationFilterStatus,
  type ModerationStateMap,
  type ModerationStatus,
} from '@/lib/guestbook-moderation'
const props = withDefaults(
  defineProps<{
    token: string
    allowCloudDelete?: boolean
    messages: GuestbookMessage[]
    moderationMap: ModerationStateMap
    hideFlaggedOnWall?: boolean
  }>(),
  {
    hideFlaggedOnWall: true,
  },
)

const emit = defineEmits<{
  'update:moderationMap': [map: ModerationStateMap]
  'update:hideFlaggedOnWall': [val: boolean]
  deleted: [ids: number[]]
  refresh: []
}>()

const filterTab = ref<ModerationFilterStatus>('all')
const searchQuery = ref('')
const selectedIds = ref<number[]>([])
const busyDeleting = ref(false)
const statusMessage = ref('')
const errorMessage = ref('')

const hasAdminToken = computed(() => props.token.trim().length > 0 && props.allowCloudDelete === true)
let session = 0
let disposed = false

function resetSession(): void {
  session++
  filterTab.value = 'all'
  searchQuery.value = ''
  selectedIds.value = []
  busyDeleting.value = false
  statusMessage.value = ''
  errorMessage.value = ''
}
watch(() => [props.token, props.allowCloudDelete], resetSession, { flush: 'sync' })
onBeforeUnmount(() => { disposed = true; resetSession() })

const auditReport = computed(() =>
  auditGuestbookList(props.messages, props.moderationMap),
)

const summary = computed(() => auditReport.value.summary)

const FILTER_TABS: ReadonlyArray<{ id: ModerationFilterStatus; label: string; count: (s: typeof summary.value) => number }> = [
  { id: 'all', label: '全部', count: (s) => s.total },
  { id: 'flagged', label: '待审与可疑', count: (s) => s.flagged },
  { id: 'pending', label: '待审核', count: (s) => s.pending },
  { id: 'approved', label: '已通过', count: (s) => s.approved },
  { id: 'hidden', label: '已屏蔽', count: (s) => s.hidden },
]

interface AuditedItem {
  message: GuestbookMessage
  audit: MessageAuditResult
}

const filteredItems = computed<AuditedItem[]>(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const results = auditReport.value.results
  const list: AuditedItem[] = []

  for (const msg of props.messages) {
    const audit = results.get(msg.id)
    if (!audit) continue

    if (filterTab.value === 'flagged' && !(audit.EffectiveStatus === 'pending' || audit.isAutoFlagged)) {
      continue
    }
    if (filterTab.value === 'pending' && audit.EffectiveStatus !== 'pending') {
      continue
    }
    if (filterTab.value === 'approved' && audit.EffectiveStatus !== 'approved') {
      continue
    }
    if (filterTab.value === 'hidden' && audit.EffectiveStatus !== 'hidden') {
      continue
    }

    if (q) {
      const nick = (msg.nickname || '匿名').toLowerCase()
      const text = msg.content.toLowerCase()
      const hitLabels = audit.reasons.map((r) => r.label.toLowerCase()).join(' ')
      if (!nick.includes(q) && !text.includes(q) && !hitLabels.includes(q) && !String(msg.id).includes(q)) {
        continue
      }
    }

    list.push({ message: msg, audit })
  }

  return list
})

watch(
  () => props.messages,
  (nextMessages) => {
    const valid = new Set(nextMessages.map((m) => m.id))
    selectedIds.value = selectedIds.value.filter((id) => valid.has(id))
  },
)

const allVisibleSelected = computed(() => {
  if (filteredItems.value.length === 0) return false
  const selectedSet = new Set(selectedIds.value)
  return filteredItems.value.every((item) => selectedSet.has(item.message.id))
})

function isSelected(id: number): boolean {
  return selectedIds.value.includes(id)
}

function toggleSelect(id: number): void {
  if (isSelected(id)) {
    selectedIds.value = selectedIds.value.filter((item) => item !== id)
  } else {
    selectedIds.value = [...selectedIds.value, id]
  }
}

function toggleSelectAllVisible(): void {
  if (allVisibleSelected.value) {
    const visibleSet = new Set(filteredItems.value.map((i) => i.message.id))
    selectedIds.value = selectedIds.value.filter((id) => !visibleSet.has(id))
  } else {
    const merged = new Set([...selectedIds.value, ...filteredItems.value.map((i) => i.message.id)])
    selectedIds.value = Array.from(merged)
  }
}

function setSingleStatus(id: number, status: ModerationStatus): void {
  if (disposed || !props.token.trim()) return
  const next: ModerationStateMap = {
    ...props.moderationMap,
    [String(id)]: status,
  }
  emit('update:moderationMap', next)
  statusMessage.value = `留言 #${id} 已标记为「${statusLabel(status)}」`
  errorMessage.value = ''
}

function applyBatchStatus(status: ModerationStatus): void {
  if (disposed || !props.token.trim() || selectedIds.value.length === 0) return
  const next: ModerationStateMap = { ...props.moderationMap }
  for (const id of selectedIds.value) {
    next[String(id)] = status
  }
  emit('update:moderationMap', next)
  statusMessage.value = `已将 ${selectedIds.value.length} 条留言批量设为「${statusLabel(status)}」`
  errorMessage.value = ''
  selectedIds.value = []
}

async function deleteFromCloud(targets: number[]): Promise<void> {
  const token = props.token.trim()
  if (disposed || !token || !hasAdminToken.value || !targets.length || busyDeleting.value) return
  const validIds = new Set(props.messages.map(message => message.id))
  if (targets.some(id => !Number.isSafeInteger(id) || !validIds.has(id))) return
  if (!window.confirm(`永久删除选中的 ${targets.length} 条云端留言？此操作无法在此撤销；本机审核标记不会删除云端数据。`)) return
  const ticket = session
  const current = () => !disposed && ticket === session && token === props.token.trim() && hasAdminToken.value
  if (!current()) return
  busyDeleting.value = true
  errorMessage.value = ''
  statusMessage.value = ''
  const deletedIds: number[] = []
  try {
    for (const id of targets) {
      if (!current()) return
      await adminDeleteGuestbook(token, id)
      if (!current()) return
      deletedIds.push(id)
      selectedIds.value = selectedIds.value.filter(item => item !== id)
      // Publish each success immediately, including a partial batch before failure.
      emit('deleted', [id])
    }
    statusMessage.value = `已从云端删除 ${deletedIds.length} 条留言`
  } catch (err) {
    if (current()) errorMessage.value = `已删除 ${deletedIds.length} 条；${err instanceof Error ? err.message : '云端删除中断'}`
  } finally {
    if (current()) busyDeleting.value = false
  }
}

function deleteSingleFromCloud(id: number): Promise<void> {
  return deleteFromCloud([id])
}

function deleteBatchFromCloud(): Promise<void> {
  return deleteFromCloud([...selectedIds.value])
}

function statusLabel(status: ModerationStatus): string {
  if (status === 'approved') return '已放行'
  if (status === 'pending') return '待审核'
  return '已屏蔽'
}

function riskLabel(level: MessageAuditResult['riskLevel']): string {
  if (level === 'high') return '高风险'
  if (level === 'low') return '可疑'
  return '正常'
}

function formatTime(ts: number): string {
  const d = new Date(ts)
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
</script>

<template>
  <section class="gb-mod-panel glass" aria-label="留言审核工作台">
    <div class="gb-mod-header">
      <div class="gb-mod-title-group">
        <h3 class="gb-mod-title">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          </svg>
          <span>留言审核与巡检工作台</span>
        </h3>
        <span class="gb-mod-sub">按固定规则提示外链与可疑内容；审核标记仅本机生效，永久删除另需确认与服务端授权。</span>
      </div>

      <div class="gb-mod-header-actions">
        <button
          type="button"
          class="check-chip"
          :class="{ on: props.hideFlaggedOnWall }"
          :aria-pressed="props.hideFlaggedOnWall"
          @click="emit('update:hideFlaggedOnWall', !props.hideFlaggedOnWall)"
        >
          <span class="chip-dot" aria-hidden="true"></span>
          <span>仅本浏览器隐藏待审与已屏蔽留言</span>
        </button>
        <button
          type="button"
          class="gb-mod-btn"
          title="重新拉取最新留言"
          @click="emit('refresh')"
        >
          刷新列表
        </button>
      </div>
    </div>

    <!-- 统计摘要栏 -->
    <div class="gb-mod-stats" role="region" aria-label="审核统计概览">
      <div class="gb-stat-card">
        <span class="gb-stat-label">全部留言</span>
        <strong class="gb-stat-val">{{ summary.total }}</strong>
      </div>
      <div class="gb-stat-card is-approved">
        <span class="gb-stat-label">已放行</span>
        <strong class="gb-stat-val">{{ summary.approved }}</strong>
      </div>
      <div class="gb-stat-card is-pending">
        <span class="gb-stat-label">待审 / 可疑</span>
        <strong class="gb-stat-val">{{ summary.flagged }}</strong>
      </div>
      <div class="gb-stat-card is-hidden">
        <span class="gb-stat-label">已屏蔽</span>
        <strong class="gb-stat-val">{{ summary.hidden }}</strong>
      </div>
    </div>

    <!-- 筛选与搜索栏 -->
    <div class="gb-mod-toolbar">
      <div class="gb-mod-tabs" role="tablist" aria-label="审核状态筛选">
        <button
          v-for="tab in FILTER_TABS"
          :key="tab.id"
          type="button"
          role="tab"
          class="gb-mod-tab"
          :class="{ 'is-active': filterTab === tab.id }"
          :aria-selected="filterTab === tab.id"
          @click="filterTab = tab.id"
        >
          <span>{{ tab.label }}</span>
          <span class="gb-tab-count">{{ tab.count(summary) }}</span>
        </button>
      </div>

      <div class="gb-mod-search">
        <input
          v-model="searchQuery"
          class="field gb-search-input"
          type="search"
          placeholder="搜索昵称、内容或命中规则…"
          aria-label="搜索待审留言"
        />
      </div>
    </div>

    <!-- 批量操作栏 -->
    <div v-if="filteredItems.length > 0" class="gb-mod-batch">
      <label class="gb-select-all">
        <input
          type="checkbox"
          :checked="allVisibleSelected"
          aria-label="全选当前筛选列表"
          @change="toggleSelectAllVisible"
        />
        <span>全选当前 ({{ selectedIds.length }}/{{ filteredItems.length }})</span>
      </label>

      <div class="gb-batch-actions" role="group" aria-label="批量审核操作">
        <button
          type="button"
          class="gb-mod-btn is-approve"
          :disabled="selectedIds.length === 0"
          @click="applyBatchStatus('approved')"
        >
          批量通过
        </button>
        <button
          type="button"
          class="gb-mod-btn is-pending"
          :disabled="selectedIds.length === 0"
          @click="applyBatchStatus('pending')"
        >
          批量转待审
        </button>
        <button
          type="button"
          class="gb-mod-btn is-hide"
          :disabled="selectedIds.length === 0"
          @click="applyBatchStatus('hidden')"
        >
          批量屏蔽
        </button>
        <button
          v-if="hasAdminToken"
          type="button"
          class="gb-mod-btn is-danger"
          :disabled="selectedIds.length === 0 || busyDeleting"
          @click="deleteBatchFromCloud"
        >
          {{ busyDeleting ? '删除中…' : '批量云端删除' }}
        </button>
      </div>
    </div>

    <p v-if="statusMessage" class="gb-mod-feedback is-ok" role="status">{{ statusMessage }}</p>
    <p v-if="errorMessage" class="gb-mod-feedback is-err" role="alert">{{ errorMessage }}</p>

    <!-- 审核列表 -->
    <div v-if="filteredItems.length === 0" class="gb-mod-empty">
      当前筛选条件下没有匹配的留言记录
    </div>

    <ul v-else class="gb-mod-list" aria-label="留言审核列表">
      <li
        v-for="{ message, audit } in filteredItems"
        :key="message.id"
        class="gb-mod-row"
        :class="[
          `status-${audit.EffectiveStatus}`,
          { 'is-flagged': audit.isAutoFlagged, 'is-selected': isSelected(message.id) },
        ]"
      >
        <div class="gb-row-check">
          <input
            type="checkbox"
            :checked="isSelected(message.id)"
            :aria-label="`选择 #${message.id} ${message.nickname || '匿名'} 的留言`"
            @change="toggleSelect(message.id)"
          />
        </div>

        <div class="gb-row-main">
          <div class="gb-row-meta">
            <span class="gb-row-id">#{{ message.id }}</span>
            <strong class="gb-row-author">{{ message.nickname.trim() || '匿名' }}</strong>
            <span v-if="message.parent_id" class="gb-row-reply-tag">回复 #{{ message.parent_id }}</span>
            <span class="gb-row-time">{{ formatTime(message.created_at) }}</span>

            <span class="gb-risk-badge" :class="`risk-${audit.riskLevel}`">
              {{ riskLabel(audit.riskLevel) }}
              <template v-if="audit.score > 0"> ({{ audit.score }})</template>
            </span>

            <span class="gb-status-badge" :class="`is-${audit.EffectiveStatus}`">
              {{ statusLabel(audit.EffectiveStatus) }}
            </span>

            <span
              v-for="hit in audit.reasons"
              :key="hit.code"
              class="gb-rule-tag"
            >
              {{ hit.label }}
            </span>
          </div>

          <p class="gb-row-content">{{ message.content }}</p>
        </div>

        <div class="gb-row-actions" role="group" :aria-label="`操作留言 #${message.id}`">
          <button
            type="button"
            class="gb-action-chip"
            :class="{ active: audit.EffectiveStatus === 'approved' }"
            :aria-pressed="audit.EffectiveStatus === 'approved'"
            @click="setSingleStatus(message.id, 'approved')"
          >
            通过
          </button>
          <button
            type="button"
            class="gb-action-chip"
            :class="{ active: audit.EffectiveStatus === 'pending' }"
            :aria-pressed="audit.EffectiveStatus === 'pending'"
            @click="setSingleStatus(message.id, 'pending')"
          >
            待审
          </button>
          <button
            type="button"
            class="gb-action-chip"
            :class="{ active: audit.EffectiveStatus === 'hidden' }"
            :aria-pressed="audit.EffectiveStatus === 'hidden'"
            @click="setSingleStatus(message.id, 'hidden')"
          >
            屏蔽
          </button>
          <button
            v-if="hasAdminToken"
            type="button"
            class="gb-action-chip is-danger"
            :disabled="busyDeleting"
            @click="deleteSingleFromCloud(message.id)"
          >
            云端删除
          </button>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.gb-mod-panel {
  display: grid;
  gap: 14px;
  padding: 20px 22px;
  border-radius: var(--radius-card, 22px);
}

.gb-mod-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.gb-mod-title-group {
  display: grid;
  gap: 4px;
}

.gb-mod-title {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 600;
  color: var(--text-strong, #fff);
}

.gb-mod-sub {
  font-size: 12.5px;
  color: rgba(255, 255, 255, 0.62);
}

.gb-mod-header-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.gb-mod-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.gb-stat-card {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 10px 14px;
  border-radius: 14px;
  background: rgba(15, 23, 42, 0.35);
  border: 1px solid rgba(255, 255, 255, 0.09);
}

.gb-stat-card.is-approved {
  border-color: rgba(52, 211, 153, 0.28);
}

.gb-stat-card.is-pending {
  border-color: rgba(251, 191, 36, 0.32);
}

.gb-stat-card.is-hidden {
  border-color: rgba(248, 113, 113, 0.28);
}

.gb-stat-label {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.68);
}

.gb-stat-val {
  font-size: 18px;
  font-weight: 700;
  color: #fff;
  font-variant-numeric: tabular-nums;
}

.gb-mod-toolbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}

.gb-mod-tabs {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
}

.gb-mod-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
  color: rgba(255, 255, 255, 0.78);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}

.gb-mod-tab.is-active {
  border-color: rgba(99, 102, 241, 0.6);
  background: rgba(99, 102, 241, 0.24);
  color: #fff;
}

.gb-tab-count {
  font-size: 11px;
  opacity: 0.78;
  font-variant-numeric: tabular-nums;
}

.gb-mod-search {
  flex: 1 1 220px;
  max-width: 300px;
}

.gb-search-input {
  width: 100%;
  padding: 6px 12px;
  font-size: 12.5px;
}

.gb-mod-batch {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.gb-select-all {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: rgba(255, 255, 255, 0.82);
  cursor: pointer;
}

.gb-batch-actions {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
}

.gb-mod-btn {
  padding: 5px 11px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.06);
  color: rgba(255, 255, 255, 0.88);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.gb-mod-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.gb-mod-btn.is-primary {
  border-color: rgba(99, 102, 241, 0.55);
  background: rgba(99, 102, 241, 0.25);
  color: #fff;
}

.gb-mod-btn.is-approve {
  border-color: rgba(52, 211, 153, 0.45);
  background: rgba(16, 185, 129, 0.18);
}

.gb-mod-btn.is-pending {
  border-color: rgba(251, 191, 36, 0.45);
  background: rgba(245, 158, 11, 0.18);
}

.gb-mod-btn.is-hide {
  border-color: rgba(148, 163, 184, 0.45);
  background: rgba(100, 116, 139, 0.22);
}

.gb-mod-btn.is-danger {
  border-color: rgba(248, 113, 113, 0.55);
  background: rgba(239, 68, 68, 0.22);
  color: #fecaca;
}

.gb-mod-feedback {
  margin: 0;
  font-size: 12.5px;
  padding: 6px 10px;
  border-radius: 8px;
}

.gb-mod-feedback.is-ok {
  background: rgba(16, 185, 129, 0.16);
  color: #a7f3d0;
}

.gb-mod-feedback.is-err {
  background: rgba(239, 68, 68, 0.18);
  color: #fecaca;
}

.gb-mod-empty {
  padding: 20px;
  text-align: center;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.58);
}

.gb-mod-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 8px;
  max-height: 420px;
  overflow-y: auto;
}

.gb-mod-row {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(15, 23, 42, 0.34);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.gb-mod-row.status-pending {
  border-color: rgba(251, 191, 36, 0.32);
  background: rgba(120, 53, 15, 0.16);
}

.gb-mod-row.status-hidden {
  opacity: 0.68;
  border-color: rgba(248, 113, 113, 0.24);
}

.gb-row-main {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.gb-row-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}

.gb-row-id,
.gb-row-time {
  color: rgba(255, 255, 255, 0.52);
  font-variant-numeric: tabular-nums;
}

.gb-row-author {
  color: #fff;
  font-weight: 600;
}

.gb-row-reply-tag {
  padding: 1px 6px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.07);
  color: rgba(255, 255, 255, 0.7);
  font-size: 11px;
}

.gb-risk-badge,
.gb-status-badge,
.gb-rule-tag {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 1.5;
}

.gb-risk-badge.risk-clean {
  background: rgba(52, 211, 153, 0.14);
  color: #6ee7b7;
}

.gb-risk-badge.risk-low {
  background: rgba(251, 191, 36, 0.18);
  color: #fde68a;
}

.gb-risk-badge.risk-high {
  background: rgba(239, 68, 68, 0.24);
  color: #fca5a5;
}

.gb-status-badge.is-approved {
  background: rgba(16, 185, 129, 0.2);
  color: #a7f3d0;
}

.gb-status-badge.is-pending {
  background: rgba(245, 158, 11, 0.24);
  color: #fde68a;
}

.gb-status-badge.is-hidden {
  background: rgba(100, 116, 139, 0.3);
  color: #cbd5e1;
}

.gb-rule-tag {
  background: rgba(244, 114, 182, 0.18);
  border: 1px solid rgba(244, 114, 182, 0.35);
  color: #fbcfe8;
}

.gb-row-content {
  margin: 0;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.86);
  word-break: break-word;
}

.gb-row-actions {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 5px;
}

.gb-action-chip {
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.04);
  color: rgba(255, 255, 255, 0.78);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
}

.gb-action-chip.active {
  border-color: rgba(99, 102, 241, 0.6);
  background: rgba(99, 102, 241, 0.28);
  color: #fff;
}

.gb-action-chip.is-danger {
  border-color: rgba(248, 113, 113, 0.45);
  color: #fca5a5;
}

@media (max-width: 680px) {
  .gb-mod-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .gb-mod-row {
    grid-template-columns: auto 1fr;
  }

  .gb-row-actions {
    grid-column: 1 / -1;
    justify-content: flex-end;
  }
}
</style>
