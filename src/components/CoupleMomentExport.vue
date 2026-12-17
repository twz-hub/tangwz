<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue'
import type { CoupleMoment } from '@/lib/api'
import {
  COUPLE_MOMENT_EXPORT_DEFAULT_BYTES,
  COUPLE_MOMENT_EXPORT_LIMITS,
  COUPLE_MOMENT_EXPORT_RECORD_LIMIT,
  CoupleMomentExportTooLargeError,
  buildCoupleMomentExport,
  countCoupleMomentExportTextBytes,
  coupleMomentExportFilename,
  measureCoupleMomentExport,
  verifyCoupleMomentExportSize,
  type CoupleMomentExportFormat,
  type CoupleMomentExportSummary,
} from '@/lib/couple-moment-export'

const props = defineProps<{
  moments: readonly CoupleMoment[]
  loadedCount: number
  hasMore: boolean
  invalidFilter: boolean
}>()

const id = useId()
const open = ref(false)
const format = ref<CoupleMomentExportFormat>('json')
const byteLimit = ref<number>(COUPLE_MOMENT_EXPORT_DEFAULT_BYTES)
const busy = ref(false)
const notice = ref('')
const error = ref('')
let revision = 0
let downloadUrl: string | undefined
let cleanupTimer = 0

const preview = computed((): { summary: CoupleMomentExportSummary | null; overflowBytes: number; error: string } => {
  if (!open.value || !props.moments.length) return { summary: null, overflowBytes: 0, error: '' }
  try {
    return { summary: measureCoupleMomentExport(props.moments, format.value, byteLimit.value), overflowBytes: 0, error: '' }
  } catch (cause) {
    if (cause instanceof CoupleMomentExportTooLargeError) {
      return { summary: null, overflowBytes: cause.observedBytes, error: '当前导出内容超过所选大小上限；请提高本机上限或减少当前命中记录。' }
    }
    return {
      summary: null,
      overflowBytes: 0,
      error: cause instanceof Error ? cause.message : '当前命中范围不能导出。',
    }
  }
})
const summary = computed(() => preview.value.summary)
const ready = computed(() => Boolean(open.value && summary.value && !busy.value
  && !props.invalidFilter && props.moments.length > 0
  && summary.value.fileBytes <= byteLimit.value))
const limitLabel = computed(() => `${byteLimit.value.toLocaleString()} B`)

function disposeDownload(): void {
  clearTimeout(cleanupTimer)
  cleanupTimer = 0
  if (downloadUrl) URL.revokeObjectURL(downloadUrl)
  downloadUrl = undefined
}

function invalidateExport(): void {
  revision++
  disposeDownload()
  busy.value = false
  notice.value = ''
  error.value = ''
}

watch([() => props.moments, format, byteLimit, open, () => props.invalidFilter], invalidateExport, { flush: 'sync' })

async function download(): Promise<void> {
  if (!ready.value) {
    if (preview.value.error) error.value = preview.value.error
    else if (props.invalidFilter) error.value = '日期条件无效；请修正或清除条件后再导出。'
    else if (preview.value.overflowBytes) error.value = preview.value.error
    return
  }
  const currentRevision = revision
  const currentFormat = format.value
  const currentLimit = byteLimit.value
  const source = props.moments
  const expected = summary.value!
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    // Only this explicit user action serializes the file; no remote read or saved draft is used.
    const result = buildCoupleMomentExport(source, currentFormat, currentLimit)
    const measuredBytes = countCoupleMomentExportTextBytes(result.text)
    if (currentRevision !== revision || source !== props.moments || props.invalidFilter
      || measuredBytes !== expected.fileBytes || result.summary.fileBytes !== expected.fileBytes
      || !verifyCoupleMomentExportSize(result.text, expected.fileBytes, currentLimit)) {
      if (currentRevision === revision) error.value = '当前筛选或导出设置已变化；未生成文件，请重新预览。'
      return
    }
    const mime = currentFormat === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8'
    const blob = new Blob([result.text], { type: mime })
    if (blob.size !== measuredBytes || blob.size > currentLimit) {
      error.value = '文件大小复核未通过；未生成文件。'
      return
    }
    disposeDownload()
    const url = URL.createObjectURL(blob)
    try {
      downloadUrl = url
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = coupleMomentExportFilename(currentFormat)
      anchor.rel = 'noopener'
      document.body.append(anchor)
      try { anchor.click() } finally { anchor.remove() }
    } catch (cause) {
      disposeDownload()
      throw cause
    }
    cleanupTimer = window.setTimeout(() => {
      if (downloadUrl === url) disposeDownload()
    }, 1_000)
    notice.value = `已发起 ${currentFormat.toUpperCase()} 下载；浏览器是否保存由你确认。`
  } catch (cause) {
    if (currentRevision === revision) error.value = cause instanceof Error ? cause.message : '导出失败；请重试。'
  } finally {
    if (currentRevision === revision) busy.value = false
  }
}

onBeforeUnmount(() => {
  revision++
  disposeDownload()
})
</script>

<template>
  <details class="moment-export" :open="open" @toggle="open = ($event.currentTarget as HTMLDetailsElement).open">
    <summary :aria-describedby="`${id}-scope`">导出当前命中动态</summary>
    <div class="moment-export-panel" role="group" :aria-labelledby="`${id}-title`" :aria-busy="busy">
      <h3 :id="`${id}-title`">已加载公开动态导出</h3>
      <p :id="`${id}-scope`" class="export-note">
        只使用当前可见的 {{ props.moments.length }} 条已加载命中记录（共已加载 {{ loadedCount }} 条）；不会自动加载历史、读取私密手账或访问服务器。
        {{ hasMore ? '更早记录须先经原分页控件手动读取。' : '本次分页没有更多记录。' }}
      </p>
      <p class="export-note">JSON／CSV 仅含访客本地日期、作者、正文和照片数量，不包含照片 URL、图片字节、搜索词、筛选条件或口令；导出动作本身不会再次请求服务器。文件会保存在本地设备，可能包含私密正文。</p>
      <div class="form-row export-controls" role="group" :aria-label="`${id} 导出设置`">
        <label :for="`${id}-format`">格式
          <select :id="`${id}-format`" v-model="format" class="field">
            <option value="json">JSON</option>
            <option value="csv">CSV（表格）</option>
          </select>
        </label>
        <label :for="`${id}-limit`">本机大小上限
          <select :id="`${id}-limit`" v-model.number="byteLimit" class="field">
            <option v-for="limit in COUPLE_MOMENT_EXPORT_LIMITS" :key="limit" :value="limit">{{ (limit / 1000).toLocaleString() }} KB</option>
          </select>
        </label>
      </div>
      <div class="export-summary" aria-label="导出摘要">
        <p><strong>{{ props.moments.length.toLocaleString() }}</strong><span>条命中动态</span></p>
        <p v-if="summary"><strong>{{ summary.photoCount.toLocaleString() }}</strong><span>张照片（仅数量）</span></p>
        <p v-if="summary"><strong>{{ summary.contentBytes.toLocaleString() }} B</strong><span>作者与正文 UTF-8</span></p>
        <p v-if="summary"><strong>{{ summary.fileBytes.toLocaleString() }} B</strong><span>预览文件／{{ limitLabel }}</span></p>
        <p v-else-if="preview.overflowBytes" role="status"><strong>至少 {{ preview.overflowBytes.toLocaleString() }} B</strong><span>已超过上限</span></p>
      </div>
      <p class="export-note">当前命中 {{ props.moments.length.toLocaleString() }} 条；单次最多 {{ COUPLE_MOMENT_EXPORT_RECORD_LIMIT.toLocaleString() }} 条，硬上限 {{ (COUPLE_MOMENT_EXPORT_LIMITS.at(-1)! / 1000).toLocaleString() }} KB。日期不可用时导出为 null／空值。CSV 单元格会加引号并保护常见电子表格公式前缀。</p>
      <p v-if="preview.error" class="export-error" role="alert">{{ preview.error }}</p>
      <p v-if="props.invalidFilter" class="export-error" role="alert">日期筛选无效，已暂停导出。</p>
      <p v-if="error" class="export-error" role="alert">{{ error }}</p>
      <p v-if="notice" class="export-status" role="status" aria-live="polite" aria-atomic="true">{{ notice }}</p>
      <button class="export-button" type="button" :disabled="!ready" @click="download">
        {{ busy ? '正在准备…' : `下载 ${format.toUpperCase()}` }}
      </button>
      <p class="export-note" role="status" aria-live="polite" aria-atomic="true">筛选、命中动态、格式或大小上限变化会使旧预览失效并回收下载 URL。</p>
    </div>
  </details>
</template>

<style scoped>
.moment-export {
  min-width: 0;
  margin-top: 10px;
  border: 1px solid rgb(255 255 255 / 0.12);
  border-radius: 12px;
  background: rgb(10 14 25 / 0.24);
}
.moment-export > summary {
  min-height: 44px;
  padding: 12px;
  color: var(--text-strong);
  cursor: pointer;
}
.moment-export > summary:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
.moment-export-panel { display: grid; gap: 10px; padding: 0 12px 14px; }
.moment-export-panel h3 { margin: 0; color: var(--text-strong); font-size: 14px; }
.export-note { margin: 0; color: var(--text-dim); font-size: 12px; line-height: 1.65; overflow-wrap: anywhere; }
.export-controls { align-items: end; flex-wrap: wrap; }
.export-controls label { display: grid; flex: 1 1 150px; min-width: 0; gap: 6px; color: var(--text-normal); font-size: 12px; }
.export-controls .field { width: 100%; min-height: 44px; margin: 0; }
.export-summary { display: flex; flex-wrap: wrap; gap: 8px; }
.export-summary p { display: grid; min-width: 110px; gap: 2px; margin: 0; padding: 8px 10px; border: 1px solid rgb(255 255 255 / 0.1); border-radius: 10px; }
.export-summary strong { color: var(--text-strong); font-size: 14px; font-variant-numeric: tabular-nums; }
.export-summary span { color: var(--text-dim); font-size: 11px; }
.export-button { min-height: 44px; width: fit-content; max-width: 100%; padding: 8px 14px; border: 1px solid rgb(255 255 255 / 0.24); border-radius: 12px; background: transparent; color: var(--text-strong); font: inherit; cursor: pointer; }
.export-button:disabled { opacity: 0.55; cursor: not-allowed; }
.export-button:not(:disabled):hover { background: rgb(255 255 255 / 0.07); }
.export-button:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
.export-error { margin: 0; color: var(--text-strong); font-size: 13px; }
.export-status { margin: 0; color: var(--text-strong); font-size: 12px; }
@media (forced-colors: active) {
  .moment-export { border-color: CanvasText; }
  .export-button:disabled { border-color: GrayText; color: GrayText; }
}
</style>
