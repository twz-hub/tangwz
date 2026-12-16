<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import {
  blogSearchPresetShareUrl, comparePresetFilters, decodePresetFile, describeFilters, encodePresetFile, matchLabels, orderLabels,
  planPresetImport, popularTitleWords, presetFileLimit, presetKey, presetLimit, presetShareLimit, readPresets,
  readSharedSearchPreset, scopeLabels, searchKey, titleSampleLimit,
  type BlogFilters, type PresetImportDraft, type SearchClause, type SearchPreset, type SearchScope,
} from '@/lib/blog-search-filters'
import {
  applyLocalBatchRollback, emptyLocalBatchHistory, invalidateLocalBatches, localBatchActionLabel,
  localBatchHistoryLimit, localBatchStateLabel, localBatchSummary, planLocalBatchRollback, recordLocalBatch,
  emptyLocalBatchFilter, projectLocalBatchHistory, localBatchActions, localBatchFilterPresetLimit, saveLocalBatchFilterPreset,
  decodeLocalBatchFilterBundle, encodeLocalBatchFilterBundle, planLocalBatchHistoryExport, encodeLocalBatchCountSummary, localBatchFilterShareLimit,
  updateLocalBatchFilterPreset, emptyLocalBatchDetailFilter,
  type LocalBatchAction, type LocalBatchRollback, type LocalBatchFilterPreset, type LocalBatchHistoryFilter,
  type LocalBatchHistoryDetailFilter,
} from '@/lib/local-batch-history'

const props = defineProps<{
  filters: BlogFilters
  decode: (value: string) => SearchClause[]
  tags: { name: string; count: number }[]
  posts?: { slug: string; title: string }[]
  history?: string[]
  canUndo?: boolean
  sessionOnly?: boolean
}>()
const emit = defineEmits<{
  apply: [filters: BlogFilters, preset: boolean]
  remove: [entries: string[]]
  undo: []
}>()
const words = computed(() => popularTitleWords(props.posts ?? []))
const selected = ref<string[]>([])
const historyFilter = ref('')
const matchingHistory = computed(() => {
  const needle = searchKey(historyFilter.value.trim())
  return props.history?.filter(entry => searchKey(entry).includes(needle)) ?? []
})
watch(() => props.history, () => { selected.value = [] })
watch(() => props.filters, clearShare, { deep: true })
function toggleTerm(entry: string): void {
  selected.value = selected.value.includes(entry)
    ? selected.value.filter(item => item !== entry) : [...selected.value, entry]
}
function useKeyword(q: string, titleOnly = false): void {
  emit('apply', { ...props.filters, q, ...(titleOnly ? { in: 'title', match: 'phrase' } as const : {}) }, true)
  message.value = `已选用「${q}」，保留标签、合集、收藏和附加条件。`
}
function removeSelected(): void {
  const entries = props.history?.filter(entry => selected.value.includes(entry))
  if (entries?.length) emit('remove', entries)
  selected.value = []
  historyFilter.value = ''
}
const field = ref<SearchScope>('all')
const term = ref('')
const exclude = ref(false)
const name = ref('')
const message = ref('')
const presets = ref<SearchPreset[]>([])
const editing = ref<SearchPreset>()
const draftName = ref('')
const replaceFilters = ref(false)
const share = ref<{ name: string; link: string; message: string; copying: boolean }>()
const defaultPreset = computed(() => presets.value.find(row => row.default))
const deletion = shallowRef<{ name: string; isDefault: boolean; filters: string; confirm: () => void }>()
const undoDeletion = shallowRef<{ before: SearchPreset[]; after: string }>()
let lastRead: string | null = null
let disposed = false
const readFailed = ref(false)
const exportNames = ref<string[]>([])
const exportFile = computed(() => {
  const selected = presets.value.filter(row => exportNames.value.includes(row.name))
  return selected.length ? encodePresetFile(selected, window.location.origin) : ''
})
const importLink = ref('')
const importing = ref(false)
const importNotice = ref('')
const drafts = ref<PresetImportDraft[]>([])
const merge = computed(() => planPresetImport(presets.value, drafts.value))
const mergeCounts = computed(() => ({
  skip: merge.value.skipped,
  copy: merge.value.addedValid,
  replace: merge.value.replaced,
  warnings: merge.value.rows.filter(row => !!row.warning).length,
}))
const importSelection = ref<number[]>([])
const batchImportNotice = ref('')
let readGeneration = 0
type BatchImportConfirmation = { selected: number[]; snapshot: string }
type BatchFilterReceiveTarget = 'new' | number
const batchImportConfirmation = shallowRef<BatchImportConfirmation>()
const batchHistory = shallowRef(emptyLocalBatchHistory())
const rollbackPreview = shallowRef<LocalBatchRollback>()
const batchHistoryOpen = ref(false)
const batchHistoryFilter = ref(emptyLocalBatchFilter())
const batchHistoryDetails = ref(emptyLocalBatchDetailFilter())
const batchHistoryProjection = computed(() => projectLocalBatchHistory(batchHistory.value, batchHistoryFilter.value, batchHistoryDetails.value))
const visibleBatchHistory = computed(() => batchHistoryProjection.value.entries)
function resetBatchHistoryFilter(): void {
  batchHistoryFilter.value = emptyLocalBatchFilter()
  batchHistoryDetails.value = emptyLocalBatchDetailFilter()
}
const batchFilterName = ref('')
const batchFilterPresets = shallowRef<LocalBatchFilterPreset[]>([])
const batchFilterNotice = ref('')
const batchFilterShare = ref('')
const batchFilterReplace = ref(false)
const batchFilterUpdate = shallowRef<{ presets: readonly LocalBatchFilterPreset[]; target: LocalBatchFilterPreset; name: string; filter: LocalBatchHistoryFilter; details: LocalBatchHistoryDetailFilter }>()
const batchFilterIncoming = ref('')
const batchFilterReceiveTarget = ref<BatchFilterReceiveTarget>('new')
const batchFilterPreview = shallowRef<{ raw: string; filter: LocalBatchHistoryFilter; details: LocalBatchHistoryDetailFilter; version: 1 | 2; target: BatchFilterReceiveTarget; targetPreset?: LocalBatchFilterPreset }>()
const batchHistoryFormat = ref<'json' | 'csv'>('json')
const batchSummaryShare = ref('')
const batchSummaryNotice = ref('')
const batchSummaryCopying = ref(false)
const batchSummaryRevision = ref(0)
let batchSummaryPendingPayload = ''
const batchExportNotice = ref('')
let batchExportRevision = 0
let historyDisposed = false
watch([batchFilterIncoming, batchFilterReceiveTarget], () => { batchFilterPreview.value = undefined }, { flush: 'sync' })
watch(batchFilterPresets, () => { batchFilterShare.value = ''; batchFilterPreview.value = undefined; batchFilterUpdate.value = undefined }, { flush: 'sync' })
watch([batchFilterName, batchFilterReplace, batchHistoryFilter, batchHistoryDetails], () => { batchFilterUpdate.value = undefined }, { deep: true, flush: 'sync' })
watch([batchHistory, batchHistoryFilter, batchHistoryDetails, batchHistoryFormat], () => {
  const hadShare = !!(batchSummaryShare.value || batchSummaryPendingPayload)
  const hadCopy = batchSummaryCopying.value
  batchExportRevision++
  batchSummaryRevision.value++
  batchSummaryCopying.value = false
  batchSummaryPendingPayload = ''
  batchSummaryShare.value = ''
  batchSummaryNotice.value = hadShare || hadCopy ? '历史或筛选已变化，旧计数分享预览与复制回执均已清除。' : ''
  batchExportNotice.value = ''
}, { deep: true, flush: 'sync' })
function shareBatchFilter(preset: LocalBatchFilterPreset): void {
  if (!batchFilterPresets.value.includes(preset)) return
  try { batchFilterShare.value = encodeLocalBatchFilterBundle(preset.filter, preset.details) } catch { batchFilterShare.value = '' }
}
function presetAtPosition(index: number): LocalBatchFilterPreset | undefined {
  return Number.isSafeInteger(index) && index >= 0 ? batchFilterPresets.value[index] : undefined
}
function previewBatchFilter(): void {
  batchFilterPreview.value = undefined
  try {
    const raw = batchFilterIncoming.value
    const target = batchFilterReceiveTarget.value
    const targetPreset = target === 'new' ? undefined : presetAtPosition(target)
    if (target !== 'new' && !targetPreset) throw new Error('stale target')
    batchFilterPreview.value = { raw, target, ...(targetPreset ? { targetPreset } : {}), ...decodeLocalBatchFilterBundle(raw) }
    batchFilterNotice.value = target === 'new'
      ? '仅预览四项历史显示条件及四项数量／转移细分；请填写本地名称并明确确认接收，不自动应用。'
      : `预览替换本地目标「${targetPreset!.name}」的八项筛选；保留其名称与位置，确认前不会修改预设或当前筛选。`
  } catch { batchFilterNotice.value = `无效分享：仅接受 ${localBatchFilterShareLimit} 字符内的 v1/v2 历史筛选 JSON。` }
}
const receiveBatchFilter = computed(() => {
  const preview = batchFilterPreview.value
  const nameAtCapture = batchFilterName.value
  const target = preview?.target
  const targetObject = preview?.targetPreset
  const presetsAtCapture = batchFilterPresets.value
  return () => {
    if (historyDisposed || presetsAtCapture !== batchFilterPresets.value || !preview || preview !== batchFilterPreview.value || preview.raw !== batchFilterIncoming.value ||
      preview.target !== batchFilterReceiveTarget.value || (target === 'new' && nameAtCapture !== batchFilterName.value) ||
      (target !== 'new' && (!targetObject || !presetsAtCapture.includes(targetObject)))) return
    const next = target === 'new'
      ? saveLocalBatchFilterPreset(batchFilterPresets.value, batchFilterName.value, preview.filter, preview.details)
      : targetObject ? updateLocalBatchFilterPreset(batchFilterPresets.value, targetObject, targetObject.name, preview.filter, preview.details) : null
    if (!next) { batchFilterNotice.value = target === 'new' ? '接收未保存：请核对名称、重名和三个预设上限。' : '替换未保存：原目标已失效或筛选无效。请重新预览。'; return }
    batchFilterPresets.value = next
    batchFilterName.value = ''
    batchFilterIncoming.value = ''
    batchFilterReceiveTarget.value = 'new'
    batchFilterPreview.value = undefined
    batchFilterNotice.value = target === 'new' ? '已接收为本会话筛选预设；尚未应用，未写入本机搜索方案。' : `已替换本会话预设「${targetObject!.name}」的筛选；名称、位置与当前筛选未变。`
  }
})
const batchHistoryExport = computed(() => {
  const history = batchHistory.value, format = batchHistoryFormat.value, revision = batchExportRevision
  const filter = JSON.stringify([batchHistoryFilter.value, batchHistoryDetails.value])
  try {
    const plan = planLocalBatchHistoryExport(history, batchHistoryFilter.value, format, batchHistoryDetails.value)
    const raw = plan.payload
    const href = `data:${format === 'json' ? 'application/json' : 'text/csv'};charset=utf-8,${encodeURIComponent(raw)}`
    const filename = `tangwz-blog-batch-decisions.${format}`
    return { href, filename, activate: (event: Event): void => {
      const anchor = event.currentTarget as HTMLAnchorElement | null
      if (event.defaultPrevented) return
      if (historyDisposed || revision !== batchExportRevision || history !== batchHistory.value || filter !== JSON.stringify([batchHistoryFilter.value, batchHistoryDetails.value]) ||
        format !== batchHistoryFormat.value || !anchor || anchor.getAttribute('href') !== href || anchor.getAttribute('download') !== filename) {
        event.preventDefault(); return
      }
      batchExportNotice.value = `已发起 ${plan.format.toUpperCase()} 历史摘要下载：显示 ${plan.displayed} / 保留 ${plan.retained} 次，${plan.characters} 字符（上限 ${plan.limit}）；不代表浏览器已保存文件。`
    }, plan }
  } catch { return null }
})
function prepareBatchSummaryShare(): void {
  batchSummaryShare.value = ''
  batchSummaryPendingPayload = ''
  batchSummaryNotice.value = ''
  batchSummaryRevision.value++
  batchSummaryCopying.value = false
  try {
    batchSummaryShare.value = encodeLocalBatchCountSummary(batchHistory.value, batchHistoryFilter.value, batchHistoryDetails.value)
    batchSummaryPendingPayload = batchSummaryShare.value
    batchSummaryNotice.value = '预览仅含当前筛选的计数，不含查询文字、预设名称、记录序号、决定明细或可回退快照；确认后可手动复制。'
  } catch { batchSummaryNotice.value = '当前历史无法生成安全计数分享；未生成数据。' }
}
const copyBatchSummaryShare = computed(() => {
  const payload = batchSummaryShare.value
  const revision = batchSummaryRevision.value
  return async (): Promise<void> => {
    if (!payload || payload !== batchSummaryShare.value || payload !== batchSummaryPendingPayload ||
      revision !== batchSummaryRevision.value || historyDisposed || batchSummaryCopying.value) return
    batchSummaryPendingPayload = ''
    batchSummaryCopying.value = true
    try {
      await navigator.clipboard.writeText(payload)
      if (historyDisposed || revision !== batchSummaryRevision.value || payload !== batchSummaryShare.value) return
      batchSummaryNotice.value = '浏览器已确认复制当前计数摘要；接收方仍需自行处理。'
    } catch {
      if (!historyDisposed && revision === batchSummaryRevision.value) batchSummaryNotice.value = '无法使用剪贴板；可从只读文本框手动复制当前计数摘要。'
    } finally {
      if (!historyDisposed && revision === batchSummaryRevision.value) batchSummaryCopying.value = false
    }
  }
})
function clearBatchSummaryShare(): void {
  batchSummaryRevision.value++
  batchSummaryCopying.value = false
  batchSummaryPendingPayload = ''
  batchSummaryShare.value = ''
  batchSummaryNotice.value = '已清除此页的计数分享显示；无法撤回此前复制的内容。'
}
function clearBatchFilterShare(): void {
  batchFilterShare.value = ''
  batchFilterNotice.value = '已清除本页分享显示，无法撤回已被复制的数据。'
}
function cancelBatchFilterReceive(): void {
  batchFilterPreview.value = undefined
  batchFilterIncoming.value = ''
  batchFilterReceiveTarget.value = 'new'
  batchFilterNotice.value = '已取消接收预览，预设与当前筛选未变。'
}
function previewBatchFilterUpdate(target: LocalBatchFilterPreset): void {
  if (historyDisposed || !batchFilterPresets.value.includes(target)) return
  batchFilterUpdate.value = { presets: batchFilterPresets.value, target, name: batchFilterName.value,
    filter: { ...(batchFilterReplace.value ? batchHistoryFilter.value : target.filter) },
    details: { ...(batchFilterReplace.value ? batchHistoryDetails.value : target.details ?? emptyLocalBatchDetailFilter()) } }
}
const confirmBatchFilterUpdate = computed(() => {
  const plan = batchFilterUpdate.value
  return () => {
    if (historyDisposed || !plan || plan !== batchFilterUpdate.value || plan.presets !== batchFilterPresets.value) return
    const next = updateLocalBatchFilterPreset(plan.presets, plan.target, plan.name, plan.filter, plan.details)
    if (!next) { batchFilterNotice.value = '更新未保存：名称须合法且不重复。'; return }
    batchFilterPresets.value = next
    batchFilterName.value = ''
    batchFilterReplace.value = false
    batchFilterNotice.value = '已更新本会话预设；未应用筛选，旧分享显示已清除。'
  }
})
function saveBatchFilter(): void {
  const next = saveLocalBatchFilterPreset(batchFilterPresets.value, batchFilterName.value, batchHistoryFilter.value, batchHistoryDetails.value)
  if (!next) { batchFilterNotice.value = '名称须为 1–24 字且不重复，筛选须有效；最多保留三个，不自动覆盖。'; return }
  batchFilterPresets.value = next
  batchFilterName.value = ''
  batchFilterNotice.value = '已暂存历史筛选；未改变导入草案、搜索或本机方案。'
}
function applyBatchFilter(preset: LocalBatchFilterPreset): void {
  if (!batchFilterPresets.value.includes(preset)) return
  batchHistoryFilter.value = { ...preset.filter }
  batchHistoryDetails.value = { ...(preset.details ?? emptyLocalBatchDetailFilter()) }
  batchFilterUpdate.value = undefined
  batchFilterNotice.value = '已应用历史显示筛选；回退仍按完整活动后缀处理。'
}
function removeBatchFilter(preset: LocalBatchFilterPreset): void {
  if (!batchFilterPresets.value.includes(preset)) return
  batchFilterPresets.value = batchFilterPresets.value.filter(row => row !== preset)
  batchFilterUpdate.value = undefined
  batchFilterNotice.value = '已移除筛选预设，当前筛选和草案未变。'
}
type DraftDecision = Pick<PresetImportDraft, 'include' | 'replace'> & { action: NonNullable<PresetImportDraft['action']> | null }
function importDraftSnapshot(): string {
  return JSON.stringify({ rows: drafts.value.map(draft => ({ action: draft.action ?? null, include: draft.include, replace: draft.replace })),
    selected: drafts.value.map((_draft, index) => importSelection.value.includes(index)) })
}
function decodeImportDraftSnapshot(raw: string): { rows: DraftDecision[]; selected: number[] } {
  const value = JSON.parse(raw) as { rows: DraftDecision[]; selected: boolean[] }
  if (!Array.isArray(value.rows) || value.rows.length !== drafts.value.length || !Array.isArray(value.selected) ||
    value.selected.length !== drafts.value.length || value.rows.some(row => !row || typeof row.include !== 'boolean' ||
      typeof row.replace !== 'boolean' || (row.action !== null && !['skip', 'copy', 'replace'].includes(row.action)) ||
      (row.replace && row.action !== 'replace')) || value.selected.some(selected => typeof selected !== 'boolean')) {
    throw new Error('invalid import draft snapshot')
  }
  return { rows: value.rows, selected: value.selected.flatMap((selected, index) => selected ? [index] : []) }
}
function applyImportDraftSnapshot(raw: string): void {
  const decoded = decodeImportDraftSnapshot(raw)
  drafts.value = drafts.value.map((draft, index) => {
    const { action, include, replace } = decoded.rows[index]!
    return { ...draft, ...(action === null ? { action: undefined } : { action }), include, replace }
  })
  importSelection.value = decoded.selected
}
function clearBatchHistory(): void {
  batchFilterUpdate.value = undefined
  batchFilterReplace.value = false
  batchFilterPreview.value = undefined
  batchFilterIncoming.value = ''
  batchFilterReceiveTarget.value = 'new'
  batchFilterShare.value = ''
  batchExportNotice.value = ''
  batchHistory.value = emptyLocalBatchHistory()
  rollbackPreview.value = undefined
  batchImportConfirmation.value = undefined
  batchHistoryOpen.value = false
  resetBatchHistoryFilter()
  batchFilterPresets.value = []
  batchFilterName.value = ''
  batchFilterNotice.value = ''
}
function invalidateBatchHistory(): void {
  batchHistory.value = invalidateLocalBatches(batchHistory.value)
  rollbackPreview.value = undefined
  batchImportConfirmation.value = undefined
}
const decision = (row: DraftDecision): LocalBatchAction => !row.include ? 'skip' : row.replace ? 'replace' : row.action ?? 'copy'
function recordPresetBatch(action: LocalBatchAction, before: string, selected: number, blocked = 0): void {
  const after = importDraftSnapshot()
  const previous = decodeImportDraftSnapshot(before)
  const current = decodeImportDraftSnapshot(after)
  const changedRows = new Set<number>()
  const changedSelections = new Set([...previous.selected, ...current.selected].filter(index =>
    previous.selected.includes(index) !== current.selected.includes(index)))
  const transitions = new Map<string, number>()
  for (let index = 0; index < previous.rows.length; index++) {
    const from = previous.rows[index]!, to = current.rows[index]!
    const rowChanged = from.include !== to.include || from.replace !== to.replace || from.action !== to.action
    if (rowChanged) changedRows.add(index)
    if (!rowChanged && !changedSelections.has(index)) continue
    const key = rowChanged ? `${decision(from)}→${decision(to)}` : `原状态→${action}`
    transitions.set(key, (transitions.get(key) ?? 0) + 1)
  }
  const changedSet = new Set([...changedRows, ...changedSelections])
  const changed = changedSet.size
  const rows = [...transitions].map(([pair, count]) => {
    const [from, to] = pair.split('→')
    return { from: (from ?? '原状态') as LocalBatchAction | '原状态', to: to as LocalBatchAction, count }
  })
  batchHistory.value = recordLocalBatch(batchHistory.value, before, after, {
    action, selected: Math.max(selected, changed + blocked), changed, blocked, transitions: rows,
  })
}
function importHistoryBaselineCurrent(): boolean {
  try { return window.localStorage.getItem(presetKey) === lastRead } catch { return false }
}
function prepareHistoryRollback(id: number): void {
  if (!importHistoryBaselineCurrent()) {
    invalidateBatchHistory()
    batchImportNotice.value = '本机方案在导入后发生变化，历史回退已取消；请重新读取预设。'
    return
  }
  const plan = planLocalBatchRollback(batchHistory.value, id, importDraftSnapshot())
  if (!plan) {
    invalidateBatchHistory()
    batchImportNotice.value = '导入草案已变化，批量历史回退失效。'
    return
  }
  rollbackPreview.value = plan
  batchImportConfirmation.value = undefined
}
const rollbackPlan = computed(() => {
  if (!rollbackPreview.value) return null
  const restored = decodeImportDraftSnapshot(rollbackPreview.value.before)
  const draftsAfter = drafts.value.map((draft, index) => {
    const { action, include, replace } = restored.rows[index]!
    return { ...draft, action: action ?? undefined, include, replace }
  })
  return planPresetImport(presets.value, draftsAfter)
})
function confirmHistoryRollback(plan = rollbackPreview.value): void {
  if (!plan || plan !== rollbackPreview.value) return
  if (!importHistoryBaselineCurrent()) {
    invalidateBatchHistory()
    batchImportNotice.value = '本机方案在回退预览后发生变化，草案保持不变；请重新读取预设。'
    return
  }
  const next = applyLocalBatchRollback(batchHistory.value, plan, importDraftSnapshot())
  if (!next) {
    rollbackPreview.value = undefined
    invalidateBatchHistory()
    batchImportNotice.value = '批量历史回退已失效，导入草案保持不变。'
    return
  }
  applyImportDraftSnapshot(plan.before)
  batchHistory.value = next
  rollbackPreview.value = undefined
  batchImportConfirmation.value = undefined
  batchImportNotice.value = `已回退 ${plan.steps} 个批量动作，恢复 ${plan.changed} 项草案变化；尚未写入本机。`
}
const latestUndoHandler = computed(() => {
  const history = batchHistory.value
  return () => {
    if (history !== batchHistory.value) return
    const latest = history.entries.filter(entry => entry.state === 'active').at(-1)
    if (!latest) return
    const plan = planLocalBatchRollback(history, latest.id, importDraftSnapshot())
    if (!plan) { invalidateBatchHistory(); batchImportNotice.value = '导入草案已变化，批量撤销失效。'; return }
    rollbackPreview.value = plan
    confirmHistoryRollback(plan)
  }
})
const historyRollbackHandler = computed(() => {
  const plan = rollbackPreview.value
  return () => confirmHistoryRollback(plan)
})
function batchImportAction(action: 'skip' | 'copy' | 'replace'): void {
  const before = importDraftSnapshot()
  const selected = new Set(importSelection.value)
  const selectedCount = selected.size
  const plannedRows = merge.value.rows
  let changed = 0
  let blocked = 0
  drafts.value = drafts.value.map((draft, index) => {
    if (!selected.has(index)) return draft
    if (action === 'replace' && !plannedRows[index]?.target) {
      blocked++
      return draft
    }
    const next = { ...draft, action, include: action !== 'skip', replace: action === 'replace' }
    if (next.action !== draft.action || next.include !== draft.include || next.replace !== draft.replace) changed++
    return next
  })
  if (action === 'skip') importSelection.value = importSelection.value.filter(index => !selected.has(index))
  recordPresetBatch(action, before, selectedCount, blocked)
  rollbackPreview.value = undefined
  batchImportConfirmation.value = undefined
  batchImportNotice.value = `已调整 ${changed} 项导入草案；${blocked} 项没有唯一冲突目标，保留原选择。尚未写入本机。`
}
function prepareBatchImportConfirmation(): void {
  const plan = merge.value
  if (!plan.canApply || !importSelection.value.length) return
  batchImportConfirmation.value = { selected: [...importSelection.value], snapshot: JSON.stringify(plan) }
  batchImportNotice.value = `已准备确认 ${importSelection.value.length} 项；确认会按整份计划一次写入，不会应用搜索。`
}
function confirmBatchImport(pending: BatchImportConfirmation | undefined = batchImportConfirmation.value): void {
  if (!pending || pending !== batchImportConfirmation.value || disposed || JSON.stringify(merge.value) !== pending.snapshot ||
    pending.selected.length !== importSelection.value.length || pending.selected.some(index => !importSelection.value.includes(index))) {
    if (pending === batchImportConfirmation.value) batchImportConfirmation.value = undefined
    batchImportNotice.value = '导入草案已变化，批量确认已失效；请重新预览整份计划。'
    return
  }
  const plan = merge.value
  if (!plan.canApply || persist(plan.presets)) {
    if (plan.canApply) message.value = `已新增 ${plan.added} 个方案，替换 ${plan.replaced} 个。当前筛选不变。`
    batchImportConfirmation.value = undefined
  }
}
const batchImportConfirmHandler = computed(() => {
  const pending = batchImportConfirmation.value
  return () => confirmBatchImport(pending)
})


function cancelImport(): void {
  readGeneration++
  importing.value = false
  importNotice.value = ''
  importLink.value = ''
  drafts.value = []
  importSelection.value = []
  clearBatchHistory()
  batchImportNotice.value = ''
}
function toggleExport(name: string): void {
  exportNames.value = exportNames.value.includes(name)
    ? exportNames.value.filter(value => value !== name) : [...exportNames.value, name]
}
function resetTransfer(): void {
  exportNames.value = []
  cancelImport()
}
function prepareImport(filters: BlogFilters[]): void {
  clearBatchHistory()
  editing.value = undefined
  deletion.value = undefined
  message.value = ''
  drafts.value = filters.map(filters => ({ filters, name: '', include: true, replace: false }))
  importSelection.value = filters.map((_filters, index) => index)
  batchImportNotice.value = ''
}
function toggleDraftIncluded(index: number, checked: boolean): void {
  const draft = drafts.value[index]
  if (!draft) return
  invalidateBatchHistory()
  draft.include = checked
  draft.action = checked ? 'copy' : 'skip'
  draft.replace = false
  importSelection.value = checked
    ? [...new Set([...importSelection.value, index])]
    : importSelection.value.filter(value => value !== index)
  batchImportConfirmation.value = undefined
}
function renameDraft(draft: PresetImportDraft, event: Event): void {
  invalidateBatchHistory()
  draft.name = (event.target as HTMLInputElement).value
  draft.include = true
  draft.replace = false
  draft.action = 'copy'
  const index = drafts.value.indexOf(draft)
  if (index >= 0 && !importSelection.value.includes(index)) importSelection.value = [...importSelection.value, index]
  batchImportConfirmation.value = undefined
}
function chooseImportAction(draft: PresetImportDraft, event: Event): void {
  const action = (event.target as HTMLSelectElement).value
  if (action !== 'skip' && action !== 'copy' && action !== 'replace') return
  invalidateBatchHistory()
  draft.action = action
  draft.include = action !== 'skip'
  draft.replace = action === 'replace'
  const index = drafts.value.indexOf(draft)
  if (index >= 0) importSelection.value = draft.include
    ? [...new Set([...importSelection.value, index])]
    : importSelection.value.filter(value => value !== index)
  batchImportConfirmation.value = undefined
}
const confirmImport = computed(() => {
  const plan = merge.value
  return () => {
    if (disposed || !plan.canApply || plan !== merge.value) return
    if (persist(plan.presets)) message.value = `已新增 ${plan.added} 个方案，替换 ${plan.replaced} 个。当前筛选不变。`
  }
})
function selectAllImportDrafts(checked: boolean): void {
  const before = importDraftSnapshot()
  const selectedCount = drafts.value.length
  const action = checked ? 'copy' : 'skip'
  drafts.value.forEach(draft => {
    draft.include = checked
    draft.action = action
    draft.replace = false
  })
  importSelection.value = checked ? drafts.value.map((_draft, index) => index) : []
  recordPresetBatch(checked ? 'select-all' : 'clear-selection', before, selectedCount)
  rollbackPreview.value = undefined
  batchImportConfirmation.value = undefined
  batchImportNotice.value = checked ? '已选择全部导入预览；请填写名称并核对每项冲突。' : '已清空批量确认选择；本机方案未变。'
}
function updateLink(event: Event): void {
  cancelImport()
  importLink.value = (event.target as HTMLTextAreaElement).value
}
function previewLink(): void {
  const link = importLink.value.trim()
  cancelImport()
  importLink.value = link
  const filters = readSharedSearchPreset(link, window.location.origin)
  if (filters) prepareImport([filters])
  else importNotice.value = `链接无效。请粘贴本站方案生成的完整分享链接（最多 ${presetShareLimit} 个字符）。`
}
async function readPresetFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  cancelImport()
  if (!file || disposed) return
  const generation = readGeneration
  importing.value = true
  try {
    if (file.size > presetFileLimit) throw new Error('size')
    const raw = await file.text()
    if (generation !== readGeneration) return
    prepareImport(decodePresetFile(raw, window.location.origin))
  } catch {
    if (generation === readGeneration) importNotice.value = `无法导入，请使用本站导出的方案 JSON（最多 ${presetFileLimit} 字节）。`
  } finally {
    if (generation === readGeneration) importing.value = false
  }
}

function storageChanged(event: StorageEvent): void {
  if (event.key !== presetKey && event.key !== null) return
  loadPresets()
  batchImportConfirmation.value = undefined
  if (!readFailed.value) message.value = '其他页面已更新方案，请核对后重试。'
}
onMounted(() => {
  if (typeof window.addEventListener === 'function') window.addEventListener('storage', storageChanged)
})
onBeforeUnmount(() => {
  historyDisposed = true
  disposed = true
  clearBatchSummaryShare()
  resetTransfer()
  undoDeletion.value = undefined
  deletion.value = undefined
  if (typeof window.removeEventListener === 'function') window.removeEventListener('storage', storageChanged)
})

function setDefault(preset: SearchPreset): void {
  const next = presets.value.map(row => {
    const { default: _default, ...rest } = row
    return row.name === preset.name && !preset.default ? { ...rest, default: true as const } : rest
  })
  persist(next)
}
function previewDelete(preset: SearchPreset): void {
  cancelImport()
  editing.value = undefined
  clearShare()
  const plan: { name: string; isDefault: boolean; filters: string; confirm: () => void } = {
    name: preset.name, isDefault: !!preset.default, filters: describeFilters(preset), confirm: () => {
    if (disposed || deletion.value !== plan || !presets.value.includes(preset)) return
    const before = presets.value
    if (persist(before.filter(row => row !== preset))) {
      undoDeletion.value = { before, after: lastRead! }
      message.value = `已删除「${preset.name}」${preset.default ? '并取消默认标记' : ''}；未改变当前筛选。`
    }
  } }
  deletion.value = plan
}
function undoDelete(): void {
  const pending = undoDeletion.value
  if (disposed || !pending) return
  // persist rechecks the exact stored revision; never overwrite another tab's changes.
  try {
    if (window.localStorage.getItem(presetKey) !== pending.after) {
      undoDeletion.value = undefined
      loadPresets()
      message.value = '方案已在其他页面更改，撤销已取消；请重新核对。'
      return
    }
  } catch {
    message.value = '无法核对方案存储，本次撤销未写入。'
    return
  }
  if (persist(pending.before)) message.value = '已恢复删除前的方案与默认标记；当前筛选不变。'
}

function clearShare(): void {
  share.value = undefined
}
function sharePreset(preset: SearchPreset): void {
  if (share.value?.name === preset.name) return clearShare()
  const link = blogSearchPresetShareUrl(preset, window.location.origin)
  share.value = { name: preset.name, link, copying: false, message: link ? '' : '无法生成分享链接，请检查方案内容或缩短筛选条件。' }
}
async function copyShareLink(): Promise<void> {
  const current = share.value
  if (!current?.link || current.copying) return
  current.copying = true
  current.message = ''
  try {
    await navigator.clipboard.writeText(current.link)
    current.message = '已复制筛选链接，链接不包含方案名称。'
  } catch {
    current.message = '无法自动复制，请从只读地址栏手动复制。'
  } finally { current.copying = false }
}

function editPreset(preset: SearchPreset): void {
  cancelImport()
  deletion.value = undefined
  editing.value = preset
  draftName.value = preset.name
  replaceFilters.value = false
  message.value = ''
}
function confirmEdit(): void {
  const original = editing.value
  if (!original || !draftName.value.trim() || !presets.value.includes(original)) return
  const next = { ...(replaceFilters.value ? props.filters : original), name: draftName.value.trim(),
    ...(original.default ? { default: true as const } : {}) }
  if (persist(presets.value.map(row => row === original ? next : row))) editing.value = undefined
}
function loadPresets(): void {
  clearShare()
  resetTransfer()
  editing.value = undefined
  deletion.value = undefined
  undoDeletion.value = undefined
  clearBatchHistory()
  readFailed.value = false
  try {
    lastRead = window.localStorage.getItem(presetKey)
    presets.value = readPresets(lastRead, props.decode, true)
  } catch {
    readFailed.value = true
    presets.value = []
    message.value = '无法完整读取本机方案，已暂停写入以保留原数据；仍可直接筛选。'
  }
}
loadPresets()

function change(patch: Partial<BlogFilters>): void {
  message.value = ''
  emit('apply', { ...props.filters, ...patch }, false)
}
function addClause(): void {
  const value = term.value.trim()
  const next = [...props.filters.where, { field: field.value, value, excluded: exclude.value }]
  if (props.filters.where.some(row => row.field === field.value && row.excluded === exclude.value && searchKey(row.value) === searchKey(value))) {
    message.value = '这条条件已经添加。'
    return
  }
  const where = props.decode(JSON.stringify(next))
  if (where.length !== next.length) {
    message.value = '条件需为 1–80 字，最多 8 条。若分享地址过长，请缩短条件。'
    return
  }
  change({ where })
  term.value = ''
  exclude.value = false
}
function onEnter(event: KeyboardEvent, action: () => void): void {
  if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229 || event.repeat
    || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  action()
}
function persist(next: SearchPreset[]): boolean {
  if (disposed || readFailed.value) return false
  try {
    const raw = JSON.stringify(next)
    const rows = readPresets(raw, props.decode, true)
    if (rows.length !== next.length) {
      message.value = '请检查方案名称、关键词和条件长度，每个方案需有不同名称。'
      return false
    }
    if (window.localStorage.getItem(presetKey) !== lastRead) {
      undoDeletion.value = undefined
      loadPresets()
      message.value = '其他页面已更新方案，请核对后重试。'
      return false
    }
    const canonical = JSON.stringify(rows)
    window.localStorage.setItem(presetKey, canonical)
    lastRead = canonical
    presets.value = rows
    clearShare()
    resetTransfer()
    editing.value = undefined
    deletion.value = undefined
    undoDeletion.value = undefined
    message.value = '本机方案已更新。'
    return true
  } catch {
    message.value = '存储不可用，本次修改未保存。'
    return false
  }
}
function save(): void {
  if (presets.value.length >= presetLimit || !name.value.trim()) return
  if (persist([...presets.value, { ...props.filters, name: name.value.trim() }])) name.value = ''
}
function applyPreset(preset: SearchPreset): void {
  if (disposed) return
  const { name: _, default: __, ...filters } = preset
  emit('apply', { ...filters, where: preset.where.map(row => ({ ...row })) }, true)
  term.value = ''
  message.value = `已应用「${preset.name}」，仅筛选已加载摘要。`
}
</script>

<template>
  <section class="options" aria-label="组合筛选">
    <div class="fields">
      <label>关键词匹配
        <select :value="filters.match" @change="change({ match: ($event.target as HTMLSelectElement).value as BlogFilters['match'] })">
          <option v-for="(label, key) in matchLabels" :key="key" :value="key">{{ label }}</option>
        </select>
      </label>
      <label>搜索范围
        <select :value="filters.in" @change="change({ in: ($event.target as HTMLSelectElement).value as SearchScope })">
          <option v-for="(label, key) in scopeLabels" :key="key" :value="key">{{ label }}</option>
        </select>
      </label>
      <label>结果排序
        <select :value="filters.sort" @change="change({ sort: ($event.target as HTMLSelectElement).value as BlogFilters['sort'] })">
          <option v-for="(label, key) in orderLabels" :key="key" :value="key">{{ label }}</option>
        </select>
      </label>
    </div>
    <p>在顶部搜索框输入关键词。全部词和任一词按空格拆分，完整词句支持高亮。其他条件须同时满足。</p>
    <fieldset>
      <legend>标题热门词</legend>
      <p>取已加载{{ filters.saved ? '收藏' : '文章' }}的前 {{ Math.min(posts?.length ?? 0, titleSampleLimit) }} 篇，按含词标题篇数排列，最多 8 个。点词改为标题完整词句搜索，保留其他条件，不记入历史。</p>
      <div v-if="words.length" class="row">
        <button v-for="item in words" :key="item.word" type="button" @click="useKeyword(item.word, true)">
          {{ item.word }} · {{ item.count }} 篇
        </button>
      </div>
      <p v-else>还没有在两篇以上标题中出现的候选词。</p>
    </fieldset>
    <details class="history-manager">
      <summary>管理最近搜索（{{ history?.length ?? 0 }} / 6）</summary>
      <p v-if="sessionOnly" role="status">无法使用本机存储，改动只在本次浏览中保留。</p>
      <template v-if="history?.length">
        <label>查找记录 <input v-model="historyFilter" type="search" maxlength="80" placeholder="在最近搜索中查找" /></label>
        <p>点词沿用当前搜索范围，不改变历史顺序。改动查找词会保留已勾选的项目。</p>
        <ul aria-label="匹配的搜索记录">
          <li v-for="entry in matchingHistory" :key="entry" class="row">
            <label class="pick"><input type="checkbox" :checked="selected.includes(entry)" :aria-label="`选择记录：${entry}`" @change="toggleTerm(entry)" /></label>
            <button type="button" @click="useKeyword(entry)">{{ entry }}</button>
          </li>
        </ul>
        <p v-if="!matchingHistory.length">没有匹配的记录。</p>
        <p v-if="selected.length">将删除 {{ selected.join('、') }}</p>
        <div class="row">
          <button type="button" :disabled="!selected.length" @click="removeSelected">删除所选 {{ selected.length }} 条</button>
          <button type="button" :disabled="!selected.length" @click="selected = []">取消选择</button>
        </div>
      </template>
      <p v-else>最近没有搜索记录。</p>
      <button v-if="canUndo" type="button" @click="emit('undo')">撤销上次删除</button>
    </details>
    <div v-if="tags.length" class="row" role="group" aria-label="热门标签">
      热门标签 · 已加载篇数
      <button v-for="tag in tags.slice(0, 6)" :key="tag.name" type="button"
        @click="field = 'tags'; term = tag.name; exclude = false; addClause()">包含 {{ tag.name }}（{{ tag.count }}）</button>
    </div>
    <fieldset>
      <legend>附加条件 {{ filters.where.length }} / 8</legend>
      <div class="row">
        <label>字段<select v-model="field">
          <option v-for="(label, key) in scopeLabels" :key="key" :value="key">{{ label }}</option>
        </select></label>
        <label><input v-model="exclude" type="checkbox" /> 排除</label>
        <input v-model="term" maxlength="80" aria-label="匹配词句" placeholder="输入词句" @keydown="onEnter($event, addClause)" />
        <button type="button" :disabled="!term.trim() || filters.where.length >= 8" @click="addClause">添加条件</button>
      </div>
      <ul aria-label="当前组合条件">
        <li v-for="(item, i) in filters.where" :key="i" class="row">
          <span>{{ item.excluded ? '排除' : '包含' }} · {{ scopeLabels[item.field] }} · {{ item.value }}</span>
          <button type="button" :aria-label="`移除条件 ${i + 1}：${item.value}`" @click="change({ where: filters.where.filter((_, index) => index !== i) })">移除</button>
        </li>
      </ul>
    </fieldset>
    <p>复制地址栏可分享关键词、标签、合集、收藏开关和以上条件。收藏只看接收方本机记录，年月归档不随链接或方案保存。</p>
    <div class="row">
      <label>本机方案 {{ presets.length }} / {{ presetLimit }}
        <input v-model="name" maxlength="32" placeholder="给筛选组合起名" @keydown="onEnter($event, save)" />
      </label>
      <button type="button" :disabled="readFailed || !name.trim() || presets.length >= presetLimit" @click="save">保存当前筛选</button>
    </div>
    <p>名称最多 32 字，同名（含全半角和大小写差异）不能重复。默认只是本机快捷入口，打开面板不自动应用，不覆盖地址栏或当前筛选；更换默认也不会发起搜索。</p>
    <div v-if="defaultPreset" class="row" aria-label="默认搜索方案">
      <span>默认方案：{{ defaultPreset.name }}</span>
      <button type="button" @click="applyPreset(defaultPreset)">应用默认方案</button>
      <button type="button" @click="setDefault(defaultPreset)">取消默认方案</button>
    </div>
    <section v-if="deletion" aria-label="删除方案预览" class="share-preset">
      <p>即将删除「{{ deletion.name }}」{{ deletion.isDefault ? '，同时取消默认标记' : '' }}。只删除此本机方案，不清空历史、收藏或当前筛选。</p>
      <p>{{ deletion.filters }}</p>
      <div class="row">
        <button type="button" v-bind="{ onClick: deletion.confirm }">确认删除方案</button>
        <button type="button" @click="deletion = undefined">取消删除方案</button>
      </div>
    </section>
    <button v-if="undoDeletion" type="button" @click="undoDelete">撤销删除方案</button>
    <ul v-if="presets.length" aria-label="已保存方案">
      <li v-for="preset in presets" :key="preset.name" class="preset">
        <div class="row">
          <button type="button" @click="applyPreset(preset)">{{ preset.name }}</button>
          <button type="button" :aria-label="`编辑方案：${preset.name}`" @click="editPreset(preset)">编辑</button>
          <button type="button" :aria-label="`分享方案：${preset.name}`" :aria-expanded="share?.name === preset.name"
            @click="sharePreset(preset)">分享链接</button>
          <button type="button" :aria-label="`设为默认方案：${preset.name}`" :aria-pressed="!!preset.default" @click="setDefault(preset)">{{ preset.default ? '默认 · 取消' : '设为默认' }}</button>
          <button type="button" :aria-label="`删除方案：${preset.name}`" @click="previewDelete(preset)">删除</button>
        </div>
        <div v-if="share && share.name === preset.name" class="share-preset">
          <p>接收方能看到链接中的关键词和筛选条件。链接不含方案名称、本机收藏数据或搜索历史。收藏结果取决于接收方的本机记录。</p>
          <label>筛选分享链接 <input readonly :value="share.link" @focus="($event.target as HTMLInputElement).select()" /></label>
          <button type="button" :disabled="!share.link || share.copying" @click="copyShareLink">{{ share.copying ? '正在复制…' : '复制链接' }}</button>
          <p v-if="share.message" role="status">{{ share.message }}</p>
        </div>
        <p>{{ describeFilters(preset) }}</p>
        <fieldset v-if="editing === preset">
          <legend>编辑「{{ preset.name }}」</legend>
          <label>方案名称 <input v-model="draftName" maxlength="32" /></label>
          <label class="pick"><input v-model="replaceFilters" type="checkbox" /> 同时用当前筛选替换原条件</label>
          <p v-if="replaceFilters">即将保存的条件 · {{ describeFilters(filters) }}</p>
          <div class="row">
            <button type="button" :disabled="!draftName.trim()" @click="confirmEdit">确认更新方案</button>
            <button type="button" @click="editing = undefined">取消编辑</button>
          </div>
        </fieldset>
      </li>
    </ul>
    <details class="history-manager" @toggle="!($event.currentTarget as HTMLDetailsElement).open && resetTransfer()">
      <summary>分享与导入搜索方案</summary>
      <p>文件只含勾选方案的筛选链接，不含名称、默认标记、搜索历史或本机收藏数据。关键词与附加条件是明文，请先核对再交接。导入只保存方案，不应用筛选、不访问链接、不发请求。</p>
      <fieldset v-if="presets.length">
        <legend>选择分享的方案</legend>
        <label v-for="preset in presets" :key="preset.name" class="pick">
          <input type="checkbox" :checked="exportNames.includes(preset.name)" :aria-label="`导出方案：${preset.name}`" @change="toggleExport(preset.name)" />{{ preset.name }}
        </label>
        <a v-if="exportFile" :href="`data:application/json;charset=utf-8,${encodeURIComponent(exportFile)}`" download="tangwz-search-presets.json">导出所选方案 JSON（{{ exportNames.length }} 个）</a>
        <p v-else>请至少勾选一个方案。</p>
      </fieldset>
      <label>粘贴本站分享链接
        <input type="url" :value="importLink" :maxlength="presetShareLimit" placeholder="本站 /blog 分享链接" @input="updateLink" @keydown="onEnter($event, previewLink)" />
      </label>
      <div class="row">
        <button type="button" :disabled="readFailed || !importLink.trim()" @click="previewLink">预览链接方案</button>
        <label>读取方案 JSON<input type="file" accept=".json,application/json" :disabled="readFailed" @change="readPresetFile" @cancel="cancelImport" /></label>
      </div>
      <p role="status">{{ importing ? '正在读取文件，尚未保存…' : importNotice }}</p>
      <ol v-if="drafts.length" aria-label="待导入的搜索方案">
        <li v-for="(row, index) in merge.rows" :key="index" class="share-preset">
          <label class="pick"><input type="checkbox" :checked="row.draft.include" :aria-label="`导入第 ${index + 1} 个方案`" @change="toggleDraftIncluded(index, ($event.target as HTMLInputElement).checked)" />导入第 {{ index + 1 }} 项</label>
          <p>{{ describeFilters(row.draft.filters) }}</p>
          <label>本机名称（不从链接导入）<input :value="row.draft.name" maxlength="32" :aria-label="`导入方案名称 ${index + 1}`" @input="renameDraft(row.draft, $event)" /></label>
          <p v-if="row.conflict !== 'none'" class="conflict-state">{{ row.conflict === 'name' ? '名称冲突' : row.conflict === 'duplicate-name' ? '导入项重名' : row.conflict === 'same-filters' ? '筛选条件重复' : row.conflict === 'capacity' ? '本机名额不足' : '数据无效' }}</p>
          <label>解决方式
            <select :value="row.action" :disabled="!row.draft.include" :aria-label="`导入冲突处理：第 ${index + 1} 项`" @change="chooseImportAction(row.draft, $event)">
              <option value="skip">跳过此项</option>
              <option value="copy">改名另存到本机</option>
              <option v-if="row.target" value="replace">明确替换本机同名方案</option>
            </select>
          </label>
          <p v-if="row.target">同名目标「{{ row.target.name }}」{{ row.target.default ? '（本机默认）' : '' }} · {{ describeFilters(row.target) }}</p>
          <p v-if="row.action === 'replace' && row.result">确认后只替换筛选条件，保留本机原名、列表位置和默认标记。</p>
          <p v-if="row.action === 'copy' && row.result">将以「{{ row.result.name }}」另存；本机方案不会被替换。</p>
          <details class="preset-difference">
            <summary>逐项条件对照 · {{ row.target ? '本机目标与导入条件' : '新方案条件' }}</summary>
            <p>只读对照不应用筛选；即使选择跳过仍可核对。替换保留本机原名、位置与默认，另存不继承默认。</p>
            <dl>
              <template v-for="difference in comparePresetFilters(row.target, row.draft.filters)" :key="difference.field">
                <dt>{{ difference.field }} · {{ difference.changed ? '变化' : '保持' }}</dt>
                <dd>本机：{{ difference.before }} → 导入：{{ difference.after }}</dd>
              </template>
            </dl>
          </details>
          <p v-if="row.warning" role="note">{{ row.warning }}</p>
          <p v-if="row.error" role="status">{{ row.error }}</p>
        </li>
      </ol>
      <template v-if="drafts.length">
        <fieldset class="import-batch-actions">
          <legend>批量确认冲突预览</legend>
          <p>批量操作只改变选中的导入草案，不会绕过名称、重复筛选、默认状态或五项容量检查。最终确认仍以整份计划为准，并且只写入一次。</p>
          <div class="row">
            <button type="button" @click="selectAllImportDrafts(true)">选择全部导入项</button>
            <button type="button" @click="selectAllImportDrafts(false)">清空批量选择</button>
            <button type="button" :disabled="!importSelection.length" @click="batchImportAction('skip')">所选全部跳过</button>
            <button type="button" :disabled="!importSelection.length" @click="batchImportAction('copy')">所选全部另存</button>
            <button type="button" :disabled="!importSelection.length" @click="batchImportAction('replace')">所选冲突替换</button>
            <button type="button" :disabled="!batchHistory.entries.some(entry => entry.state === 'active')" :onClick="latestUndoHandler">撤销最近批量动作</button>
          </div>
          <p class="history-scope">历史只保留本次文件内的最多六个动作与状态，不含方案名或筛选内容；逐项编辑、换文件、关闭导入、确认写入后失效。</p>
          <p role="status">已选 {{ importSelection.length }} / {{ drafts.length }} 项。{{ batchImportNotice }}</p>
          <details v-if="batchHistory.entries.length" class="batch-history" :open="batchHistoryOpen" @toggle="batchHistoryOpen = ($event.currentTarget as HTMLDetailsElement).open">
            <summary>本次批量决定历史 · {{ batchHistory.entries.length }} / {{ localBatchHistoryLimit }}</summary>
            <div class="fields" role="group" aria-label="筛选批量决定历史">
              <label>查找动作摘要<input type="search" maxlength="80" aria-label="查找批量历史摘要" placeholder="动作、状态或阻止数" :value="batchHistoryFilter.query" @input="batchHistoryFilter.query = ($event.target as HTMLInputElement).value" /></label>
              <label>批量动作<select :value="batchHistoryFilter.action" aria-label="历史批量动作" @change="batchHistoryFilter.action = ($event.target as HTMLSelectElement).value as typeof batchHistoryFilter.action"><option value="all">全部动作</option><option v-for="action in localBatchActions" :key="action" :value="action">{{ localBatchActionLabel(action) }}</option></select></label>
              <label>决定状态<select :value="batchHistoryFilter.state" aria-label="历史决定状态" @change="batchHistoryFilter.state = ($event.target as HTMLSelectElement).value as typeof batchHistoryFilter.state"><option value="all">全部状态</option><option value="active">可撤销草案</option><option value="undone">已撤销</option><option value="invalid">逐项编辑后已失效</option></select></label>
              <label>阻止情况<select :value="batchHistoryFilter.blocked" aria-label="历史阻止情况" @change="batchHistoryFilter.blocked = ($event.target as HTMLSelectElement).value as typeof batchHistoryFilter.blocked"><option value="all">不限阻止数</option><option value="blocked">有被阻止项目</option><option value="unblocked">没有被阻止项目</option></select></label>
              <label>最低改变项数<input type="number" min="0" max="8" aria-label="历史最低改变项数" :value="batchHistoryDetails.minChanged" @input="batchHistoryDetails.minChanged = Number(($event.target as HTMLInputElement).value)" /></label>
              <label>最低阻止项数<input type="number" min="0" max="8" aria-label="历史最低阻止项数" :value="batchHistoryDetails.minBlocked" @input="batchHistoryDetails.minBlocked = Number(($event.target as HTMLInputElement).value)" /></label>
              <label>转移前<select aria-label="历史转移前" :value="batchHistoryDetails.from" @change="batchHistoryDetails.from = ($event.target as HTMLSelectElement).value as typeof batchHistoryDetails.from"><option value="all">不限</option><option value="原状态">原状态</option><option v-for="action in localBatchActions" :key="action" :value="action">{{ localBatchActionLabel(action) }}</option></select></label>
              <label>转移后<select aria-label="历史转移后" :value="batchHistoryDetails.to" @change="batchHistoryDetails.to = ($event.target as HTMLSelectElement).value as typeof batchHistoryDetails.to"><option value="all">不限</option><option v-for="action in localBatchActions" :key="action" :value="action">{{ localBatchActionLabel(action) }}</option></select></label>
              <button type="button" @click="resetBatchHistoryFilter">重置历史筛选</button>
            </div>
            <fieldset class="batch-filter-presets">
              <legend>历史筛选预设 · {{ batchFilterPresets.length }} / {{ localBatchFilterPresetLimit }}</legend>
              <p>仅暂存当前文件会话的显示条件，不保存方案或草案；关闭导入、换文件、确认写入或清空历史后释放。</p>
              <label>筛选预设名称<input type="text" maxlength="24" aria-label="历史筛选预设名称" :value="batchFilterName" @input="batchFilterName = ($event.target as HTMLInputElement).value" /></label>
              <button type="button" :disabled="batchFilterPresets.length >= localBatchFilterPresetLimit" @click="saveBatchFilter">保存当前历史筛选</button>
              <p>预设与显式 v2 分享含四项基础条件和四项数量／转移细分；旧 v1 分享接收时细分归中性默认。应用预设会恢复全部八项历史显示条件。关键词为明文，复制前请核对。</p>
              <label><input type="checkbox" aria-label="更新预设时替换全部八项筛选" :checked="batchFilterReplace" @change="batchFilterReplace = ($event.target as HTMLInputElement).checked" />更新时用当前全部八项筛选替换；不勾选则仅改名</label>
              <ul aria-label="本次历史筛选预设"><li v-for="preset in batchFilterPresets" :key="preset.name"><span>{{ preset.name }}</span><button type="button" @click="applyBatchFilter(preset)">应用筛选「{{ preset.name }}」</button><button type="button" @click="shareBatchFilter(preset)">分享筛选「{{ preset.name }}」</button><button type="button" @click="previewBatchFilterUpdate(preset)">预览更新筛选「{{ preset.name }}」</button><button type="button" @click="removeBatchFilter(preset)">移除筛选「{{ preset.name }}」</button></li></ul>
              <section v-if="batchFilterUpdate" aria-label="历史筛选预设更新预览"><p>「{{ batchFilterUpdate.target.name }}」→「{{ batchFilterUpdate.name || '未命名' }}」；关键词「{{ batchFilterUpdate.filter.query || '不限' }}」、动作 {{ batchFilterUpdate.filter.action }}、状态 {{ batchFilterUpdate.filter.state }}、阻止 {{ batchFilterUpdate.filter.blocked }}、最低改变 {{ batchFilterUpdate.details.minChanged }}、最低阻止 {{ batchFilterUpdate.details.minBlocked }}、转移前 {{ batchFilterUpdate.details.from }}、转移后 {{ batchFilterUpdate.details.to }}。确认只更新预设，不应用。</p><button type="button" v-bind="{ onClick: confirmBatchFilterUpdate }">确认更新筛选预设</button><button type="button" @click="batchFilterUpdate = undefined">取消预设更新</button></section>
              <div v-if="batchFilterShare"><label>分享数据（关键词明文可读，v2 含全部八项条件）<textarea readonly aria-label="历史筛选分享数据" :value="batchFilterShare"></textarea></label><button type="button" @click="clearBatchFilterShare">清除分享显示</button><p>清除仅隐藏本页数据，不能撤回已复制的分享。</p></div>
              <details class="batch-filter-transfer"><summary>接收历史筛选分享</summary><p>接收方可看到分享中的全部基础与细分条件；v1 老分享的细分采用中性默认。不会自动应用或写入本机搜索方案。可新建预设，或明确选择一个现有目标进行替换；替换保留本地名称与位置。</p><textarea maxlength="1024" aria-label="历史筛选分享数据输入" :value="batchFilterIncoming" @input="batchFilterIncoming = ($event.target as HTMLTextAreaElement).value"></textarea><label>接收方式<select aria-label="历史筛选接收方式" :value="batchFilterReceiveTarget" @change="batchFilterReceiveTarget = ($event.target as HTMLSelectElement).value === 'new' ? 'new' : Number(($event.target as HTMLSelectElement).value)"><option value="new">新建预设（需填写名称）</option><option v-for="(preset, index) in batchFilterPresets" :key="preset.name" :value="index">替换「{{ preset.name }}」</option></select></label><label v-if="batchFilterReceiveTarget === 'new'">新预设名称<input type="text" maxlength="24" aria-label="接收分享新预设名称" :value="batchFilterName" @input="batchFilterName = ($event.target as HTMLInputElement).value" /></label><button type="button" @click="previewBatchFilter">预览分享筛选</button><button type="button" @click="cancelBatchFilterReceive">取消接收分享</button><div v-if="batchFilterPreview" role="status"><p>分享 v{{ batchFilterPreview.version }} 八项：关键词「{{ batchFilterPreview.filter.query || '不限' }}」；动作 {{ batchFilterPreview.filter.action }}；状态 {{ batchFilterPreview.filter.state }}；阻止 {{ batchFilterPreview.filter.blocked }}；最低改变 {{ batchFilterPreview.details.minChanged }}；最低阻止 {{ batchFilterPreview.details.minBlocked }}；转移前 {{ batchFilterPreview.details.from }}；转移后 {{ batchFilterPreview.details.to }}。</p><p>本地目标「{{ batchFilterPreview.target === 'new' ? '新建预设' : batchFilterPreview.targetPreset?.name }}」当前：关键词「{{ batchFilterPreview.targetPreset?.filter.query || '不限' }}」；动作 {{ batchFilterPreview.targetPreset?.filter.action ?? 'all' }}；状态 {{ batchFilterPreview.targetPreset?.filter.state ?? 'all' }}；阻止 {{ batchFilterPreview.targetPreset?.filter.blocked ?? 'all' }}；最低改变 {{ batchFilterPreview.targetPreset?.details?.minChanged ?? 0 }}；最低阻止 {{ batchFilterPreview.targetPreset?.details?.minBlocked ?? 0 }}；转移前 {{ batchFilterPreview.targetPreset?.details?.from ?? 'all' }}；转移后 {{ batchFilterPreview.targetPreset?.details?.to ?? 'all' }}。确认前不修改。</p><button type="button" :disabled="batchFilterPreview.target === 'new' && !batchFilterName.trim()" v-bind="{ onClick: receiveBatchFilter }">{{ batchFilterPreview.target === 'new' ? '确认接收为本地预设' : `确认替换「${batchFilterPreview.targetPreset?.name}」` }}</button></div></details>
              <p v-if="batchFilterNotice" role="status">{{ batchFilterNotice }}</p>
            </fieldset>
            <p role="status">匹配 {{ batchHistoryProjection.statistics.displayed }} / {{ batchHistoryProjection.statistics.retained }} 次；当前显示 {{ batchHistoryProjection.statistics.displayed }} 条 / 保留 {{ batchHistoryProjection.statistics.retained }} 条。下方统计与导出均基于同一筛选投影。活动 {{ batchHistoryProjection.statistics.active }}、已撤销 {{ batchHistoryProjection.statistics.undone }}、已失效 {{ batchHistoryProjection.statistics.invalid }}；覆盖项重复合计 {{ batchHistoryProjection.statistics.selected }}、改变项重复合计 {{ batchHistoryProjection.statistics.changed }}、阻止项重复合计 {{ batchHistoryProjection.statistics.blocked }}（均按每次批量动作累计，不是跨批次唯一项目数）。只查固定摘要，不查名称或筛选内容；回退仍包含被筛选隐藏的后续活动批次。</p>
            <p v-if="!visibleBatchHistory.length">没有匹配的批量决定；重置筛选可查看全部保留记录。</p>
            <ol v-if="visibleBatchHistory.length" aria-label="当前导入会话的批量决定历史">
              <li v-for="entry in visibleBatchHistory" :key="entry.id">
                <span>第 {{ entry.id }} 次 · {{ localBatchActionLabel(entry.action) }} · 覆盖 {{ entry.selected }} 项 · 改变 {{ entry.changed }} 项 · 阻止 {{ entry.blocked }} 项 · {{ localBatchSummary(entry) }} · {{ localBatchStateLabel(entry.state) }}</span>
                <button v-if="entry.state === 'active'" type="button" @click="prepareHistoryRollback(entry.id)">预览回退此批及后续批次</button>
              </li>
            </ol>
            <p>历史只保留本次文件的有界动作与决策状态；逐项编辑、换文件、关闭或确认保存后失效，不含筛选文本和方案名称。</p>
            <div class="history-export"><label>历史导出格式<select v-model="batchHistoryFormat" aria-label="博客批量历史导出格式"><option value="json">JSON</option><option value="csv">CSV</option></select></label><span v-if="batchHistoryExport" role="status">导出预览：{{ batchHistoryExport.plan.format.toUpperCase() }} · 显示 {{ batchHistoryExport.plan.displayed }} / 保留 {{ batchHistoryExport.plan.retained }} 次 · 活动 {{ batchHistoryExport.plan.statistics.active }}、撤销 {{ batchHistoryExport.plan.statistics.undone }}、失效 {{ batchHistoryExport.plan.statistics.invalid }} · 覆盖 {{ batchHistoryExport.plan.statistics.selected }}、改变 {{ batchHistoryExport.plan.statistics.changed }}、阻止 {{ batchHistoryExport.plan.statistics.blocked }}（累计次数）· {{ batchHistoryExport.plan.characters }} 字符（上限 {{ batchHistoryExport.plan.limit }}）；内容与下方下载相同，仅含脱敏摘要。</span><a v-if="batchHistoryExport" :href="batchHistoryExport.href" :download="batchHistoryExport.filename" @click="batchHistoryExport.activate">下载当前历史摘要</a><span v-else role="status">当前筛选没有可导出的安全摘要；不回退到全部记录。</span></div>
            <details class="batch-count-share"><summary>分享当前历史计数（不含筛选条件）</summary><p>手动生成并明确复制的 JSON 只包含当前过滤结果的聚合计数，不含筛选关键词、预设名、记录序号、动作明细或可回退内容；分享是主动披露，不能撤回已复制数据。</p><button type="button" @click="prepareBatchSummaryShare">生成计数分享预览</button><label v-if="batchSummaryShare">只读计数分享 JSON<textarea readonly aria-label="当前批量历史计数分享 JSON" :value="batchSummaryShare"></textarea></label><div v-if="batchSummaryShare" class="actions"><button type="button" :disabled="batchSummaryCopying" v-bind="{ onClick: copyBatchSummaryShare }">{{ batchSummaryCopying ? '正在复制…' : '复制计数摘要' }}</button><button type="button" @click="clearBatchSummaryShare">清除分享显示</button></div><p v-if="batchSummaryNotice" role="status">{{ batchSummaryNotice }}</p></details><p v-if="batchExportNotice" role="status">{{ batchExportNotice }}</p>
            <button type="button" @click="clearBatchHistory(); batchImportNotice = '本次批量历史已清空，导入草案和本机方案未变。'">清空本次操作历史</button>
          </details>
          <section v-if="rollbackPreview" class="share-preset" role="group" aria-label="批量导入草案回退预览">
            <p>回退会恢复 {{ rollbackPreview.steps }} 个后续动作的草案状态，共 {{ rollbackPreview.changed }} 项变化；尚未写入本机。</p>
            <p v-if="rollbackPlan">回退后的整份计划：新增 {{ rollbackPlan.added }} 个、替换 {{ rollbackPlan.replaced }} 个、跳过 {{ rollbackPlan.skipped }} 个；{{ rollbackPlan.canApply ? '仍需单独确认整份导入。' : '当前计划尚不可保存，请核对逐项提示与容量。' }}</p>
            <button type="button" @click="historyRollbackHandler">确认回退草案</button>
            <button type="button" @click="rollbackPreview = undefined">取消回退预览</button>
          </section>
        </fieldset>
        <p role="status" aria-atomic="true">预计新增 {{ mergeCounts.copy }} 个、替换 {{ mergeCounts.replace }} 个、跳过 {{ mergeCounts.skip }} 个；{{ mergeCounts.warnings ? `另有 ${mergeCounts.warnings} 项筛选重复警示。` : '' }}本机最多 {{ presetLimit }} 个。{{ merge.overBy ? `超出 ${merge.overBy} 个，请取消部分项目或替换同名项。` : '每项可单独跳过、另存或替换；确认前会再次检查本机存储版本。' }}</p>
        <details>
          <summary>拟议保存顺序与默认（{{ merge.proposedCount }} / {{ presetLimit }}）</summary>
          <p>仅为草案，{{ merge.canApply ? `保存后剩余 ${merge.remaining} 个名额。` : `按当前另存选择将超出 ${Math.max(0, -merge.remaining)} 个名额或仍有阻塞项；本机内容不会被部分写入。` }}</p>
          <ol aria-label="预设导入后的拟议顺序"><li v-for="(preset, index) in merge.proposed" :key="index">{{ index + 1 }} · {{ preset.name }}{{ preset.default ? '（保留本机默认）' : '（非默认）' }}</li></ol>
        </details>
        <button type="button" :disabled="readFailed || !merge.canApply" v-bind="{ onClick: confirmImport }">确认导入方案</button>
        <button type="button" :disabled="readFailed || !merge.canApply || !importSelection.length" @click="prepareBatchImportConfirmation">预览所选冲突的批量确认</button>
        <div v-if="batchImportConfirmation" class="share-preset" role="alert">
          <p>已生成整份保存计划：新增 {{ merge.added }} 个、替换 {{ merge.replaced }} 个、跳过 {{ merge.skipped }} 个。该预览不应用筛选，确认后只调用一次本机写入。</p>
          <button type="button" :disabled="readFailed || !merge.canApply" v-bind="{ onClick: batchImportConfirmHandler }">确认批量导入方案</button>
          <button type="button" @click="batchImportConfirmation = undefined; batchImportNotice = '已取消批量确认；本机方案未变。'">取消批量确认</button>
        </div>
      </template>
      <button v-if="drafts.length || importing || importLink" type="button" @click="cancelImport">取消方案导入</button>
    </details>
    <button v-if="readFailed" type="button" @click="loadPresets">重新读取本机方案</button>
    <p role="status">{{ message }}</p>
  </section>
</template>

<style scoped>
.options, fieldset { display: grid; min-width: 0; gap: 12px; padding: 14px; border: 1px solid var(--blog-line); border-radius: 14px; }
.options { font-size: 14px; color: var(--blog-ink-strong); background: rgb(10 20 42 / 68%); overflow-wrap: anywhere; }
.fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr)); gap: 10px; }
.fields label { display: grid; gap: 5px; }
.history-manager summary { cursor: pointer; line-height: 1.6; padding-block: 12px; }
.history-manager[open] > * + * { margin-top: 8px; }
.pick { display: inline-flex; min-width: 44px; min-height: 44px; align-items: center; justify-content: center; gap: 8px; cursor: pointer; }
.preset { display: grid; gap: 6px; min-width: 0; padding-block: 10px; border-top: 1px solid var(--blog-line); }
.preset p { font-size: 13px; }
.share-preset { display: grid; min-width: 0; gap: 8px; padding: 10px; border: 1px solid var(--blog-line); border-radius: 10px; }
.import-batch-actions { margin-block: 8px; }
.conflict-state { display: inline-flex; width: fit-content; padding: 2px 8px; border: 1px solid var(--blog-line); border-radius: 999px; font-size: 12px; }
.preset-difference summary { cursor: pointer; min-height: 44px; padding-block: 10px; }
.preset-difference dl { display: grid; gap: 6px; margin-block: 8px; }
.preset-difference dt { font-weight: 600; }
.preset-difference dd { margin-inline-start: 12px; line-height: 1.65; }
.share-preset label { display: grid; min-width: 0; gap: 6px; overflow-wrap: anywhere; }
.row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.row + .row { margin-top: 6px; }
.history-export, .batch-filter-transfer { display: grid; gap: 8px; }
.history-export { grid-template-columns: minmax(120px, 180px) minmax(0, 1fr); align-items: end; }
.history-export label { display: grid; gap: 5px; }
.batch-filter-transfer textarea { min-height: 80px; resize: vertical; }
p { line-height: 1.65; }
ul { padding: 0; }
label, input, select, button { min-width: 0; max-width: 100%; }
input:not([type=checkbox]), select, button { border: 1px solid var(--blog-line); border-radius: 10px; font: inherit; color: inherit; background: #182339; min-height: 44px; padding: 8px 12px; }
button { cursor: pointer; overflow-wrap: anywhere; }
button:disabled { opacity: .65; cursor: default; }
button:hover:not(:disabled) { background: #303d59; }
:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 2px; }
</style>
