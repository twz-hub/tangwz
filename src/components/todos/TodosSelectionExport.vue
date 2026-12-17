<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue'
import type { CoupleTodo } from '@/lib/api'
import {
  TODO_EXPORT_LIMITS,
  TODO_EXPORT_MAX_RECORDS,
  TODO_EXPORT_MAX_SOURCE,
  buildTodoExport,
  todoExportBytes,
  todoExportFilename,
  type TodoExportFormat,
  type TodoExportReminder,
  type TodoExportResult,
} from '@/lib/todo-export'

const props = defineProps<{
  panelId: string
  todos: readonly CoupleTodo[]
  reminders: Readonly<Record<string, TodoExportReminder | undefined>>
  scopeKey: string
  active: boolean
}>()
const emit = defineEmits<{ close: [] }>()
const id = useId()
const format = ref<TodoExportFormat>('json')
const byteLimit = ref(250_000)
const includeCreatedDate = ref(false)
const includeLocalSchedule = ref(false)
const selectedIds = ref<number[]>([])
const page = ref(1)
const prepared = shallowRef<TodoExportResult | null>(null)
const notice = ref('')
const error = ref('')
const pageSize = 20
let preparedSignature = ''
let objectUrl: string | null = null
let cleanupTimer: ReturnType<typeof setTimeout> | null = null
let disposed = false

const pageCount = computed(() => Math.max(1, Math.ceil(props.todos.length / pageSize)))
const pageItems = computed(() => props.todos.slice((page.value - 1) * pageSize, page.value * pageSize))
const overSourceLimit = computed(() => props.todos.length > TODO_EXPORT_MAX_SOURCE)
const selectedSet = computed(() => new Set(selectedIds.value))
const options = computed(() => ({
  includeCreatedDate: includeCreatedDate.value,
  includeLocalSchedule: includeLocalSchedule.value,
}))

// Fingerprint only the export contract, not comments, activity, tokens or arbitrary metadata.
// Equivalent parent rerenders do not erase a visitor's in-progress selection.
const sourceSignature = computed(() => JSON.stringify([
  props.scopeKey,
  props.active,
  props.todos.map((todo) => [todo.id, todo.content, todo.author, todo.done, todo.created_at]),
]))
const scheduleSignature = computed(() => !includeLocalSchedule.value ? '' : JSON.stringify(
  props.todos.map((todo) => {
    const reminder = props.reminders[String(todo.id)]
    return [todo.id, reminder?.dueAt ?? null, reminder?.priority ?? null]
  }),
))
const currentSignature = computed(() => JSON.stringify([
  sourceSignature.value, scheduleSignature.value, selectedIds.value,
  format.value, byteLimit.value, includeCreatedDate.value, includeLocalSchedule.value,
]))
const canPrepare = computed(() => props.active && !overSourceLimit.value
  && selectedIds.value.length > 0 && selectedIds.value.length <= TODO_EXPORT_MAX_RECORDS)
const canDownload = computed(() => props.active && prepared.value !== null
  && preparedSignature === currentSignature.value)

function releaseDownload(): void {
  if (cleanupTimer !== null) clearTimeout(cleanupTimer)
  cleanupTimer = null
  if (objectUrl !== null) URL.revokeObjectURL(objectUrl)
  objectUrl = null
}

function invalidatePreview(): void {
  prepared.value = null
  preparedSignature = ''
  releaseDownload()
  notice.value = ''
  error.value = ''
}

function clearPrivateState(): void {
  invalidatePreview()
  selectedIds.value = []
  page.value = 1
}

watch(sourceSignature, clearPrivateState, { flush: 'sync' })
watch(currentSignature, invalidatePreview, { flush: 'sync' })

function trusted(event: Event): boolean {
  return !disposed && event.isTrusted && props.active && !document.hidden
}

function toggleSelection(todoId: number, event: Event): void {
  if (!trusted(event) || overSourceLimit.value || !props.todos.some((todo) => todo.id === todoId)) return
  if (selectedSet.value.has(todoId)) {
    selectedIds.value = selectedIds.value.filter((id) => id !== todoId)
  } else if (selectedIds.value.length < TODO_EXPORT_MAX_RECORDS) {
    selectedIds.value = [...selectedIds.value, todoId]
  } else {
    error.value = `一次最多选择 ${TODO_EXPORT_MAX_RECORDS} 项；请先取消部分勾选。`
  }
}

function selectPage(event: Event): void {
  if (!trusted(event) || overSourceLimit.value) return
  const next = new Set([...selectedIds.value, ...pageItems.value.map((todo) => todo.id)])
  if (next.size > TODO_EXPORT_MAX_RECORDS) {
    error.value = '加入本页后会超过选择上限；未更改选择。'
    return
  }
  selectedIds.value = [...next]
}

function clearSelection(event: Event): void {
  if (trusted(event)) clearPrivateState()
}

function prepare(event: Event): void {
  if (!trusted(event) || !canPrepare.value) return
  invalidatePreview()
  try {
    const result = buildTodoExport(props.todos, selectedIds.value, format.value,
      options.value, props.reminders, byteLimit.value)
    preparedSignature = currentSignature.value
    prepared.value = result
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '无法生成预览；未发起下载。'
  }
}

function download(event: Event): void {
  if (!trusted(event) || !canDownload.value || !prepared.value) return
  const expected = prepared.value
  const signature = currentSignature.value
  releaseDownload()
  error.value = ''
  notice.value = ''
  try {
    // Rebuild from current inputs; equality checks protect even a stale rendered button.
    const result = buildTodoExport(props.todos, selectedIds.value, format.value,
      options.value, props.reminders, byteLimit.value)
    if (signature !== currentSignature.value || result.text !== expected.text
      || todoExportBytes(result.text) !== expected.summary.fileBytes) {
      invalidatePreview()
      error.value = '当前数据或设置已变化，请重新生成预览。'
      return
    }
    const mime = format.value === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8'
    const blob = new Blob([result.text], { type: mime })
    if (blob.size !== expected.summary.fileBytes || blob.size > byteLimit.value) {
      throw new Error('文件字节复核未通过；未发起下载。')
    }
    if (!trusted(event) || signature !== currentSignature.value || prepared.value !== expected) return
    const url = URL.createObjectURL(blob)
    objectUrl = url
    const anchor = document.createElement('a')
    try {
      anchor.href = url
      anchor.download = todoExportFilename(format.value)
      anchor.rel = 'noopener'
      document.body.append(anchor)
      anchor.click()
    } finally {
      anchor.remove()
    }
    cleanupTimer = setTimeout(() => { if (objectUrl === url) releaseDownload() }, 1_000)
    notice.value = `已发起 ${format.value.toUpperCase()} 下载；是否保存成功请在浏览器中确认。`
  } catch (cause) {
    releaseDownload()
    error.value = cause instanceof Error ? cause.message : '下载准备失败，请重试。'
  }
}

function onVisibilityChange(): void {
  if (document.hidden) clearPrivateState()
}
onMounted(() => document.addEventListener('visibilitychange', onVisibilityChange))
onBeforeUnmount(() => {
  disposed = true
  document.removeEventListener('visibilitychange', onVisibilityChange)
  clearPrivateState()
})
</script>

<template>
  <section :id="panelId" class="selection-export" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-scope`">
    <header class="export-heading">
      <h3 :id="`${id}-title`">选择清单并离线导出</h3>
      <button type="button" class="export-button" @click="emit('close')">关闭导出面板</button>
    </header>
    <p :id="`${id}-scope`" class="export-note">仅从清单视图当前筛中的 {{ todos.length }} 项手动勾选；分页只翻看本地结果，不请求服务器、不写入或完成待办。导出勾选独立于批量管理选择。</p>
    <p class="export-note">文件为未加密明文，包含所选正文、服务端创建者与完成状态；不会包含口令、搜索词、评论、标签、活动、分配人或重复规则，也不是可还原备份。请妥善保管。</p>
    <div class="form-row export-settings">
      <label>文件格式
        <select v-model="format" class="field"><option value="json">JSON</option><option value="csv">CSV（表格）</option></select>
      </label>
      <label>文件大小上限
        <select v-model.number="byteLimit" class="field">
          <option v-for="limit in TODO_EXPORT_LIMITS" :key="limit" :value="limit">{{ limit / 1000 }} KB</option>
        </select>
      </label>
    </div>
    <div class="form-row export-options">
      <label class="check-chip" :class="{ on: includeCreatedDate }"><input v-model="includeCreatedDate" type="checkbox" /><span class="dot" aria-hidden="true"></span>附带创建日期（访客本地）{{ includeCreatedDate ? '：已包含' : '：不包含' }}</label>
      <label class="check-chip" :class="{ on: includeLocalSchedule }"><input v-model="includeLocalSchedule" type="checkbox" /><span class="dot" aria-hidden="true"></span>附带本机到期安排与优先级{{ includeLocalSchedule ? '：已包含' : '：不包含' }}</label>
    </div>
    <p class="export-note">本机安排不代表云端或对方设备的设置，无时区、不展开重复日程；无法识别或未设置的日期输出 null／空值。CSV 加引号并保护常见电子表格公式前缀。</p>
    <p v-if="overSourceLimit" class="export-error" role="alert">当前筛选超过 {{ TODO_EXPORT_MAX_SOURCE }} 项，请先缩小筛选范围；未截取部分数据。</p>
    <div class="form-row export-actions">
      <button type="button" class="export-button" :disabled="!active || overSourceLimit || !todos.length" @click="selectPage">加入本页选择</button>
      <button type="button" class="export-button" :disabled="!selectedIds.length" @click="clearSelection">清空导出选择</button>
      <span class="export-note" role="status" aria-live="polite" aria-atomic="true">已选 {{ selectedIds.length }}／{{ TODO_EXPORT_MAX_RECORDS }} 项</span>
    </div>
    <ul class="export-selection" :aria-label="`导出候选，第 ${page} 页`">
      <li v-for="todo in pageItems" :key="todo.id">
        <label>
          <input type="checkbox" :checked="selectedSet.has(todo.id)" :disabled="!active || overSourceLimit || (!selectedSet.has(todo.id) && selectedIds.length >= TODO_EXPORT_MAX_RECORDS)" @change="toggleSelection(todo.id, $event)" />
          <span><span class="export-content">{{ todo.content }}</span><small>{{ todo.author === 'lixq' ? 'Lixq' : todo.author === 'tangwz' ? 'Tangwz' : '未知创建者' }} · {{ todo.done ? '已完成' : '待完成' }}</small></span>
        </label>
      </li>
    </ul>
    <p v-if="!todos.length" class="export-note">当前筛选无结果；空选择不会自动变为全部事项。</p>
    <nav v-if="pageCount > 1" class="form-row export-pagination" aria-label="本地导出候选分页">
      <button type="button" class="export-button" :disabled="page <= 1" @click="page--">上一页</button>
      <span class="export-note">{{ page }} / {{ pageCount }}</span>
      <button type="button" class="export-button" :disabled="page >= pageCount" @click="page++">下一页</button>
    </nav>
    <div class="form-row export-actions">
      <button type="button" class="export-button" :disabled="!canPrepare" @click="prepare">生成所选导出预览</button>
      <button type="button" class="export-button" :disabled="!canDownload" @click="download">确认下载 {{ format.toUpperCase() }}</button>
    </div>
    <div v-if="prepared" class="export-preview" role="status" aria-live="polite" aria-atomic="true">
      <p>预览 {{ prepared.summary.recordCount }} 项：待完成 {{ prepared.summary.pendingCount }}，已完成 {{ prepared.summary.doneCount }}；准确文件大小 {{ prepared.summary.fileBytes.toLocaleString() }} B。</p>
      <p v-if="prepared.summary.unavailableDates">有 {{ prepared.summary.unavailableDates }} 个日期字段未设置或不可识别，将输出空值。</p>
    </div>
    <p class="export-note">筛选、事项内容或顺序变化会清空选择；字段设置、勾选和已选用的本机安排变化会作废预览。关闭、上锁、切换视图、隐藏或离页会清理临时内容及下载 URL。导出顺序与清单一致，单次硬上限 500 KB。</p>
    <p v-if="error" class="export-error" role="alert">{{ error }}</p>
    <p v-if="notice" class="export-note" role="status" aria-live="polite" aria-atomic="true">{{ notice }}</p>
  </section>
</template>

<style scoped>
.selection-export { min-width: 0; display: grid; gap: 12px; padding: 16px 0; }
.export-heading { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.export-heading h3 { margin: 0; color: var(--text-strong); font-size: 15px; }
.export-note { margin: 0; color: var(--text-dim); font-size: 12px; line-height: 1.7; overflow-wrap: anywhere; }
.export-settings, .export-options, .export-actions, .export-pagination { flex-wrap: wrap; gap: 10px; }
.export-settings label { display: grid; flex: 1 1 150px; min-width: 0; gap: 6px; color: var(--text-normal); font-size: 12px; }
.export-settings .field { width: 100%; min-height: 44px; margin: 0; }
.export-options .check-chip { white-space: normal; min-height: 44px; padding-block: 8px; }
.export-options .dot { flex-shrink: 0; }
.export-button { min-height: 44px; max-width: 100%; padding: 8px 12px; border: 1px solid rgb(255 255 255 / 0.2); border-radius: 12px; background: transparent; color: var(--text-strong); font: inherit; font-size: 12px; cursor: pointer; }
.export-button:disabled { opacity: 0.5; cursor: not-allowed; }
.export-button:not(:disabled):hover { background: rgb(255 255 255 / 0.07); }
.export-button:focus-visible, .export-selection input:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
.export-selection { list-style: none; display: grid; gap: 0; min-width: 0; margin: 0; padding: 0; }
.export-selection li { border-bottom: 1px solid rgb(255 255 255 / 0.1); }
.export-selection label { display: flex; align-items: start; gap: 10px; min-height: 44px; padding: 10px 0; cursor: pointer; }
.export-selection input { flex: 0 0 auto; margin: 3px 0 0; accent-color: var(--brand, #6366f1); }
.export-selection label > span { min-width: 0; }
.export-content { white-space: pre-wrap; overflow-wrap: anywhere; color: var(--text-normal); font-size: 13px; }
.export-selection small { display: block; margin-top: 4px; color: var(--text-dim); font-size: 11px; }
.export-preview { color: var(--text-normal); font-size: 12px; line-height: 1.7; }
.export-preview p { margin: 0; }
.export-error { margin: 0; color: var(--text-strong); font-size: 13px; overflow-wrap: anywhere; }
@media (forced-colors: active) {
  .export-button, .export-selection li { border-color: CanvasText; }
  .export-button:disabled { color: GrayText; border-color: GrayText; }
}
</style>
