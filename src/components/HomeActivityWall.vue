<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, useId, watch } from 'vue'
import { safeStorage } from '@/utils'
import type { PostSummary } from '@/lib/api'
import {
  applyLocalBatchRollback, emptyLocalBatchHistory, invalidateLocalBatches, localBatchActionLabel,
  localBatchHistoryLimit, localBatchStateLabel, localBatchSummary, planLocalBatchRollback, recordLocalBatch,
  emptyLocalBatchFilter, projectLocalBatchHistory, localBatchActions, localBatchFilterPresetLimit, saveLocalBatchFilterPreset,
  decodeLocalBatchFilterBundle, encodeLocalBatchFilterBundle, planLocalBatchHistoryExport, encodeLocalBatchCountSummary, localBatchFilterShareLimit,
  updateLocalBatchFilterPreset, emptyLocalBatchDetailFilter,
  type LocalBatchAction, type LocalBatchRollback, type LocalBatchFilterPreset, type LocalBatchHistoryFilter,
  type LocalBatchHistoryDetailFilter,
} from '@/lib/local-batch-history'
import { resolveProfile } from '@/composables/useSiteConfig'
import {
  activityViewConflicts, activityViewPath, batchActivityViewActions, buildHomeActivityWall, decodeActivityViews, encodeActivityViews,
  filterHomeActivityWall, HOME_ACTIVITY_VIEW_LIMIT, homeActivityWallMonths, homeActivityWallDay, homeActivityWallFacets,
  planActivityViewImport, readActivityViews, readSharedActivityView, serializeHomeActivityExport,
  appendViewResolutions, filterViewResolutionRecords, readViewResolutions, resolutionRecordKey, viewResolutionRecords,
  type ActivityView, type ActivityViewImportAction, type SavedActivityView, type ViewResolutionFilter, type ViewResolutionRecord,
} from '@/lib/home-activity-wall'

const props = defineProps<{
  posts: PostSummary[]
  moments: { id: number; author: string; content: string; created_at: number }[]
  postsReadAt?: number
  postsStatus: 'loading' | 'ready' | 'empty' | 'error'
  profileKey: string
  viewHash?: string
}>()
const id = useId()
const kind = ref<'all' | 'posts' | 'moments'>('all')
const author = ref<'all' | 'tangwz' | 'lixq'>('all')
const order = ref<'newest' | 'oldest'>('newest')
const month = ref('all')
const day = ref('all')
const query = ref('')
const viewName = ref('')
const activeProfileKey = computed(() => props.profileKey === 'lixq' ? 'lixq' : 'tangwz')
const savedViewsKey = computed(() => `tangwz:home-activity-views:${activeProfileKey.value}`)
const savedViews = ref<SavedActivityView[]>([])
const savedViewsNotice = ref('')
const resolutionRecords = ref<ViewResolutionRecord[]>([])
const resolutionNotice = ref('')
const resolutionConflictOptions = [
  { value: 'all', label: '全部冲突' }, { value: 'none', label: '无冲突' }, { value: 'id', label: '仅 ID' },
  { value: 'name', label: '仅名称' }, { value: 'both', label: 'ID 和名称' }, { value: 'multiple', label: '多重冲突' },
] as const
const resolutionQuery = ref('')
const resolutionAction = ref<ViewResolutionFilter['action']>('all')
const resolutionConflict = ref<ViewResolutionFilter['conflict']>('all')
const resolutionPeriod = ref<ViewResolutionFilter['period']>('all')
const filteredResolutionRecords = computed(() => filterViewResolutionRecords(resolutionRecords.value, {
  query: resolutionQuery.value, action: resolutionAction.value, conflict: resolutionConflict.value, period: resolutionPeriod.value,
}, Date.now()))
const resolutionFilterCount = computed(() => Number(!!resolutionQuery.value.trim()) + Number(resolutionAction.value !== 'all') +
  Number(resolutionConflict.value !== 'all') + Number(resolutionPeriod.value !== 'all'))
const defaultView = computed(() => savedViews.value.find(view => view.isDefault))
const temporaryViews = ref(false)
const restoredFrom = ref('')
const share = ref<{ id: string; url: string; status: string; copying: boolean }>()
let lastRead: string | null = null
const importOpen = ref(false)
const importReading = ref(false)
const incomingViews = ref<SavedActivityView[]>([])
const importActions = shallowRef<Record<string, ActivityViewImportAction>>({})
const importSelection = ref<string[]>([])
const batchImportNotice = ref('')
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
const batchFilterReceiveTarget = ref<'new' | number>('new')
const batchFilterPreview = shallowRef<{ raw: string; filter: LocalBatchHistoryFilter; details: LocalBatchHistoryDetailFilter; version: 1 | 2; target: 'new' | number; targetPreset?: LocalBatchFilterPreset }>()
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
  batchFilterShare.value = encodeLocalBatchFilterBundle(preset.filter, preset.details)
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
  const name = batchFilterName.value
  const target = preview?.target
  const targetObject = preview?.targetPreset
  const presetsAtCapture = batchFilterPresets.value
  return () => {
    if (historyDisposed || presetsAtCapture !== batchFilterPresets.value || !preview || preview !== batchFilterPreview.value || preview.raw !== batchFilterIncoming.value ||
      preview.target !== batchFilterReceiveTarget.value || (target === 'new' && name !== batchFilterName.value) ||
      (target !== 'new' && (!targetObject || !presetsAtCapture.includes(targetObject)))) return
    const next = target === 'new'
      ? saveLocalBatchFilterPreset(batchFilterPresets.value, name, preview.filter, preview.details)
      : targetObject ? updateLocalBatchFilterPreset(batchFilterPresets.value, targetObject, targetObject.name, preview.filter, preview.details) : null
    if (!next) { batchFilterNotice.value = target === 'new' ? '接收未保存：请核对名称、重名和三个预设上限。' : '替换未保存：原目标已失效或筛选无效。请重新预览。'; return }
    batchFilterPresets.value = next
    batchFilterName.value = ''
    batchFilterIncoming.value = ''
    batchFilterReceiveTarget.value = 'new'
    batchFilterPreview.value = undefined
    batchFilterNotice.value = target === 'new' ? '已接收为本会话筛选预设；尚未应用，未写入本机视图。' : `已替换本会话预设「${targetObject!.name}」的筛选；名称、位置与当前筛选未变。`
  }
})
const batchHistoryExport = computed(() => {
  const history = batchHistory.value, format = batchHistoryFormat.value, revision = batchExportRevision
  const filter = JSON.stringify([batchHistoryFilter.value, batchHistoryDetails.value])
  try {
    const plan = planLocalBatchHistoryExport(history, batchHistoryFilter.value, format, batchHistoryDetails.value)
    const raw = plan.payload
    const href = `data:${format === 'json' ? 'application/json' : 'text/csv'};charset=utf-8,${encodeURIComponent(raw)}`
    const filename = `tangwz-home-batch-decisions.${format}`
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
  batchFilterNotice.value = '已暂存历史筛选；未改变导入草案或本机视图。'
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
const homeBatchSnapshot = (actions: Readonly<Record<string, ActivityViewImportAction>>, selection: readonly string[] = importSelection.value) =>
  JSON.stringify({ actions: incomingViews.value.map(view => actions[view.id] ?? null),
    selected: incomingViews.value.map(view => selection.includes(view.id)) })
function parseHomeBatchSnapshot(raw: string): { actions: Record<string, ActivityViewImportAction>; selection: string[] } {
  const value = JSON.parse(raw) as { actions: Array<ActivityViewImportAction | null>; selected: boolean[] }
  if (!Array.isArray(value.actions) || value.actions.length !== incomingViews.value.length ||
    value.actions.some(action => action !== null && action !== 'skip' && action !== 'copy' && action !== 'replace') ||
    !Array.isArray(value.selected) || value.selected.length !== incomingViews.value.length ||
    value.selected.some(selected => typeof selected !== 'boolean')) throw new Error('invalid batch snapshot')
  return { actions: Object.fromEntries(incomingViews.value.flatMap((view, index) => value.actions[index] ? [[view.id, value.actions[index]!]] : [])),
    selection: incomingViews.value.filter((_view, index) => value.selected[index]).map(view => view.id) }
}
function clearBatchHistory(): void {
  clearBatchSummaryShare()
  batchFilterUpdate.value = undefined
  batchFilterReplace.value = false
  batchFilterPreview.value = undefined
  batchFilterIncoming.value = ''
  batchFilterReceiveTarget.value = 'new'
  batchFilterShare.value = ''
  batchExportNotice.value = ''
  batchHistory.value = emptyLocalBatchHistory()
  rollbackPreview.value = undefined
  batchHistoryOpen.value = false
  resetBatchHistoryFilter()
  batchFilterPresets.value = []
  batchFilterName.value = ''
  batchFilterNotice.value = ''
}
function invalidateBatchHistory(): void {
  batchHistory.value = invalidateLocalBatches(batchHistory.value)
  rollbackPreview.value = undefined
}
function undoBatchImportAction(expected = batchHistory.value): void {
  if (expected !== batchHistory.value) return
  const latest = [...batchHistory.value.entries].reverse().find(entry => entry.state === 'active')
  if (!latest) return
  prepareBatchRollback(latest.id)
  if (rollbackPreview.value) confirmBatchRollback(rollbackPreview.value)
}
function prepareBatchRollback(id: number): void {
  if (!importBaselineCurrent()) {
    invalidateBatchHistory()
    batchImportNotice.value = '本机视图在导入后发生变化，历史回退已取消；请重新读取导入文件。'
    return
  }
  const plan = planLocalBatchRollback(batchHistory.value, id, homeBatchSnapshot(importActions.value))
  if (!plan) {
    invalidateBatchHistory()
    batchImportNotice.value = '历史草案已发生变化，批量回退已失效。'
    return
  }
  rollbackPreview.value = plan
}
function confirmBatchRollback(plan = rollbackPreview.value): void {
  if (!plan || plan !== rollbackPreview.value) return
  if (!importBaselineCurrent()) {
    invalidateBatchHistory()
    batchImportNotice.value = '本机视图在预览后发生变化，历史回退已失效；当前草案保持不变。'
    return
  }
  const next = applyLocalBatchRollback(batchHistory.value, plan, homeBatchSnapshot(importActions.value))
  if (!next) {
    invalidateBatchHistory()
    batchImportNotice.value = '批量回退已失效；当前草案保持不变。'
    return
  }
  const snapshot = parseHomeBatchSnapshot(plan.before)
  importActions.value = snapshot.actions
  importSelection.value = snapshot.selection
  batchHistory.value = next
  rollbackPreview.value = undefined
  batchImportNotice.value = `已回退 ${plan.steps} 次批量操作，恢复 ${plan.changed} 项累计草案变化；尚未写入本机。`
}
function selectImportView(id: string, checked: boolean): void {
  if (importSelection.value.includes(id) === checked) return
  invalidateBatchHistory()
  importSelection.value = checked ? [...importSelection.value, id] : importSelection.value.filter(value => value !== id)
  batchImportNotice.value = '逐项选择已更新，之前的批量历史失效；当前草案未写入本机。'
}
function selectImportBatch(action: LocalBatchAction, selection: string[]): void {
  const before = homeBatchSnapshot(importActions.value)
  const changed = incomingViews.value.filter(view => importSelection.value.includes(view.id) !== selection.includes(view.id)).length
  importSelection.value = selection
  batchHistory.value = recordLocalBatch(batchHistory.value, before, homeBatchSnapshot(importActions.value), {
    action, selected: incomingViews.value.length, changed, blocked: 0,
    transitions: changed ? [{ from: '原状态', to: action, count: changed }] : [],
  })
  rollbackPreview.value = undefined
  batchImportNotice.value = `已改变 ${changed} 项批量选择；处理动作与本机视图均未改变。`
}
function selectAllImportViews(): void { selectImportBatch('select-all', incomingViews.value.map(view => view.id)) }
function selectConflictingImportViews(): void {
  selectImportBatch('select-conflicts', importPlan.value.rows.filter(row => row.conflicts.length).map(row => row.view.id))
}
function clearImportViewSelection(): void { selectImportBatch('clear-selection', []) }
const batchImportUndoHandler = computed(() => {
  const history = batchHistory.value
  return () => undoBatchImportAction(history)
})
const batchRollbackHandler = computed(() => {
  const plan = rollbackPreview.value
  return () => confirmBatchRollback(plan)
})
const rollbackPlan = computed(() => rollbackPreview.value
  ? planActivityViewImport(savedViews.value, incomingViews.value, parseHomeBatchSnapshot(rollbackPreview.value.before).actions) : null)
function batchImportAction(action: ActivityViewImportAction): void {
  const before = { ...importActions.value }
  const beforeSnapshot = homeBatchSnapshot(before)
  const result = batchActivityViewActions(savedViews.value, incomingViews.value, before,
    new Set(importSelection.value), action)
  const beforeRows = new Map(Object.entries(before))
  const afterRows = new Map(Object.entries(result.actions))
  const transitions = new Map<string, number>()
  for (const id of new Set([...beforeRows.keys(), ...afterRows.keys()])) {
    const previous = beforeRows.get(id) ?? '原状态'
    const next = afterRows.get(id)
    if (next !== undefined && previous !== next) {
      const key = `${previous}→${next}`
      transitions.set(key, (transitions.get(key) ?? 0) + 1)
    }
  }
  const afterSnapshot = homeBatchSnapshot(result.actions)
  const transitionRows = [...transitions].map(([transition, count]) => {
    const [from, to] = transition.split('→')
    return { from: (from ?? '原状态') as '原状态' | ActivityViewImportAction, to: to as ActivityViewImportAction, count }
  })
  batchHistory.value = recordLocalBatch(batchHistory.value, beforeSnapshot, afterSnapshot, {
    action, selected: importSelection.value.length, changed: result.changed, blocked: result.blocked,
    transitions: transitionRows,
  })
  rollbackPreview.value = undefined
  importActions.value = result.actions
  batchImportNotice.value = `已调整 ${result.changed} 项草案；${result.blocked} 项因目标不唯一或重复占用而保持原选择。尚未保存，仍需确认合并。`
}
const importNotice = ref('')
const importPlan = computed(() => planActivityViewImport(savedViews.value, incomingViews.value, importActions.value))
const canConfirmImport = computed(() => !importPlan.value.error && importPlan.value.added + importPlan.value.replaced > 0)
const mergedDefault = computed(() => importPlan.value.views.find(view => view.isDefault))
const viewExportHref = computed(() => `data:application/json;charset=utf-8,${encodeURIComponent(encodeActivityViews(activeProfileKey.value, savedViews.value))}`)
let importGeneration = 0
let importBaseline: string | null = null
let importMemory = ''
function importBaselineCurrent(): boolean {
  return importMemory === JSON.stringify(savedViews.value) && importBaseline === safeStorage.get(savedViewsKey.value)
}

function describeView(view: ActivityView): string {
  const source = sourceChoices.find(choice => choice.value === view.kind)!
  return [source.label, view.author === 'all' ? '全部作者' : resolveProfile(view.author).name,
    view.month === 'all' ? '全部月份' : view.month, view.day === 'all' ? '不限日期' : view.day,
    view.order === 'newest' ? '最新发布优先' : '最早发布优先', view.query ? `搜索「${view.query}」` : '不限关键词',
  ].join(' · ')
}
function cancelViewImport(): void {
  importGeneration++
  importReading.value = false
  incomingViews.value = []
  importActions.value = {}
  importSelection.value = []
  clearBatchHistory()
  batchImportNotice.value = ''
  importNotice.value = ''
}
function toggleViewImport(): void {
  cancelViewImport()
  importOpen.value = !importOpen.value
}
async function chooseViewFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  cancelViewImport()
  const generation = importGeneration
  const profile = activeProfileKey.value
  importBaseline = lastRead
  importMemory = JSON.stringify(savedViews.value)
  importReading.value = true
  importNotice.value = ''
  try {
    if (file.size > 64_000) throw new Error('size')
    const rows = decodeActivityViews(await file.text(), profile)
    if (generation !== importGeneration || profile !== activeProfileKey.value) return
    incomingViews.value = rows
    importActions.value = Object.fromEntries(rows.map(row => [row.id,
      activityViewConflicts(savedViews.value, row).length ? 'skip' : 'copy']))
    importNotice.value = rows.length ? '已预览，尚未写入。冲突项默认跳过，请逐项核对。' : '文件内没有视图，已有视图未变。'
  } catch {
    if (generation === importGeneration) importNotice.value = '无法导入：需使用当前主页导出的 v1 视图文件，最多 8 个且条件有效。'
  } finally {
    if (generation === importGeneration) importReading.value = false
  }
}
function chooseViewAction(id: string, event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if ((value === 'skip' || value === 'copy' || value === 'replace') && value !== importActions.value[id]) {
    importActions.value = { ...importActions.value, [id]: value }
    invalidateBatchHistory()
    batchImportNotice.value = '逐项选择已更新，之前的批量撤销已失效；尚未写入本机。'
  }
}
function confirmViewImport(): void {
  if (!canConfirmImport.value) return
  if (importBaseline !== safeStorage.get(savedViewsKey.value) || importMemory !== JSON.stringify(savedViews.value)) {
    loadSavedViews()
    importNotice.value = '预览后其他页面已更新视图，合并已取消。请重新选择文件核对。'
    return
  }
  const confirmedPlan = importPlan.value
  const { views, added, replaced, skipped } = confirmedPlan
  if (persistSavedViews(views)) {
    const now = Date.now()
    const records = viewResolutionRecords(confirmedPlan, now)
    try {
      const key = resolutionRecordKey(activeProfileKey.value)
      const baseline = safeStorage.get(key)
      if (baseline !== null || records.length) {
        const stored = appendViewResolutions({
          getItem: safeStorage.get,
          setItem: safeStorage.set,
        }, activeProfileKey.value, baseline, records, now)
        if (!stored) resolutionNotice.value = '视图已合并，但其他页面同时更新了冲突记录；本次记录未写入。'
        else resolutionRecords.value = readViewResolutions(safeStorage.get(key), activeProfileKey.value, now)
      }
    } catch { resolutionNotice.value = '视图已合并，但本次有限冲突记录无法保存。' }
    if (replaced) share.value = undefined
    cancelViewImport()
    importNotice.value = `${temporaryViews.value ? '本机存储不可用；本次更改仅保留在当前活动墙会话。' : ''}已合并：另存 ${added} 个、替换 ${replaced} 个、跳过 ${skipped} 个。默认标记未从文件导入；当前筛选不变。`
  }
}
onBeforeUnmount(() => { historyDisposed = true; clearBatchSummaryShare(); cancelViewImport() })

function loadSavedViews(): void {
  cancelViewImport()
  share.value = undefined
  temporaryViews.value = false
  lastRead = safeStorage.get(savedViewsKey.value)
  savedViews.value = readActivityViews(lastRead)
  try {
    const raw = safeStorage.get(resolutionRecordKey(activeProfileKey.value))
    resolutionRecords.value = readViewResolutions(raw, activeProfileKey.value, Date.now())
    resolutionNotice.value = ''
  } catch {
    resolutionRecords.value = []
    resolutionNotice.value = '冲突记录格式无效，已忽略旧记录；视图数据未受影响。'
  }
}
function persistSavedViews(next: SavedActivityView[]): boolean {
  const current = safeStorage.get(savedViewsKey.value)
  if (lastRead !== current) {
    loadSavedViews()
    savedViewsNotice.value = '其他页面已更新视图。已重新读取，请核对后重试。'
    return false
  }
  const raw = JSON.stringify(next)
  const validated = readActivityViews(raw)
  if (validated.length !== next.length) {
    savedViewsNotice.value = '请检查视图名称与筛选文字。'
    return false
  }
  const stored = safeStorage.set(savedViewsKey.value, raw)
  if (stored) {
    lastRead = raw
    temporaryViews.value = false
    savedViewsNotice.value = '已保存到本机当前主页。'
  } else {
    temporaryViews.value = true
    savedViewsNotice.value = '本机存储不可用，保存视图仅在当前活动墙打开期间有效，不能作为下次默认视图。'
  }
  savedViews.value = validated
  return true
}
function toggleDefault(view: SavedActivityView): void {
  const next = savedViews.value.map(row => {
    const copy = { ...row }
    if (row.id === view.id && !view.isDefault) copy.isDefault = true
    else delete copy.isDefault
    return copy
  })
  persistSavedViews(next)
}
function showShare(view: SavedActivityView): void {
  const path = activityViewPath(activeProfileKey.value, view)
  if (path) share.value = { id: view.id, url: window.location.origin + path, status: '', copying: false }
}
async function copyShare(): Promise<void> {
  const current = share.value
  if (!current || current.copying) return
  current.copying = true
  current.status = ''
  try {
    await navigator.clipboard.writeText(current.url)
    current.status = '已复制视图链接。'
  } catch {
    current.status = '无法自动复制，请从上方地址手动复制。'
  } finally { current.copying = false }
}
function saveCurrentView(): void {
  const name = viewName.value.trim().slice(0, 32)
  if (!name || savedViews.value.length >= HOME_ACTIVITY_VIEW_LIMIT) return
  const view: SavedActivityView = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name, kind: kind.value, author: author.value, order: order.value,
    month: month.value, day: day.value, query: query.value,
  }
  if (persistSavedViews([...savedViews.value, view])) viewName.value = ''
}
// A restored date or author may only occur in the second response, or no longer
// be represented at all. Keep the view exact, including when there are zero hits.
const restoredView = ref<ActivityView>()
function applySavedView(view: ActivityView, source: string): void {
  kind.value = view.kind
  author.value = view.author
  order.value = view.order
  month.value = view.month
  day.value = view.day
  query.value = view.query
  restoredView.value = view
  restoredFrom.value = source
}
function deleteSavedView(id: string): void {
  if (persistSavedViews(savedViews.value.filter(view => view.id !== id)) && share.value?.id === id) share.value = undefined
}
watch(activeProfileKey, () => {
  viewName.value = ''
  importOpen.value = false
  importNotice.value = ''
  savedViewsNotice.value = ''
  loadSavedViews()
}, { immediate: true, flush: 'sync' })
watch([activeProfileKey, () => props.viewHash], ([profile, hash]) => {
  share.value = undefined
  resetFilters()
  const shared = hash && readSharedActivityView(profile, hash)
  if (shared) applySavedView(shared, '已从分享链接恢复筛选，未改动本机视图。')
  else {
    if (defaultView.value) applySavedView(defaultView.value, `已恢复本机默认视图「${defaultView.value.name}」。`)
    if (hash) restoredFrom.value = `分享链接无效，已忽略。${restoredFrom.value}`
  }
}, { immediate: true })
const postsReceiptDate = computed(() => {
  if (props.postsStatus === 'loading' || props.postsStatus === 'error' || props.postsReadAt === undefined) return null
  const date = new Date(props.postsReadAt)
  return Number.isFinite(date.getTime()) ? date : null
})
const entries = computed(() => buildHomeActivityWall(props.posts, props.moments))
const postCount = computed(() => entries.value.filter(entry => entry.kind === 'post').length)
const authors = computed(() => (['tangwz', 'lixq'] as const)
  .filter(value => author.value === value || entries.value.some(entry => entry.author === value)))
const months = computed(() => homeActivityWallMonths(entries.value))
const sourceChoices = [
  { value: 'all', label: '全部片段', detail: '文章与公开动态合排' },
  { value: 'posts', label: '只看文章', detail: '前往博客继续阅读' },
  { value: 'moments', label: '只看动态', detail: '前往情侣空间查看' },
] as const
// 月份索引与类型／作者／文字联动，但不使用当前月份，避免选中后其他月份消失。
const monthMatches = computed(() => {
  const items = filterHomeActivityWall(entries.value, { kind: kind.value, author: author.value, query: query.value })
  return months.value.map(value => ({ value, count: filterHomeActivityWall(items, { kind: 'all', author: 'all', month: value }).length }))
})
const selection = computed(() => ({
  kind: kind.value, author: author.value, query: query.value,
  ...(month.value === 'all' ? {} : { month: month.value }),
  ...(day.value === 'all' ? {} : { day: day.value }),
}))
const facets = computed(() => homeActivityWallFacets(entries.value, selection.value))
function chooseMonth(value: string): void {
  if (value !== 'all' && !months.value.includes(value)) return
  month.value = value
  // An explicit switch to another month replaces an incompatible day, not the other filters.
  if (day.value !== 'all' && value !== 'all' && !day.value.startsWith(`${value}-`)) day.value = 'all'
}
function chooseDay(value: string): void {
  if (value === 'all' || facets.value.days.some(item => item.value === value)) day.value = value
}
function entryMonth(timestamp: number): string {
  const date = new Date(timestamp)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}
const visibleEntries = computed(() => filterHomeActivityWall(entries.value, selection.value)
  .sort((a, b) => (order.value === 'newest' ? b.createdAt - a.createdAt : a.createdAt - b.createdAt)))
const resultContext = computed(() => ({
  posts: visibleEntries.value.filter(item => item.kind === 'post').length,
  moments: visibleEntries.value.filter(item => item.kind === 'moment').length,
  authors: new Set(visibleEntries.value.map(item => item.author)).size,
  days: new Set(visibleEntries.value.map(item => homeActivityWallDay(item.createdAt))).size,
}))
const exportHref = computed(() => `data:application/json;charset=utf-8,${encodeURIComponent(serializeHomeActivityExport(visibleEntries.value))}`)
const selectedFilters = computed(() => [
  ...(kind.value === 'all' ? [] : [{ key: 'kind', label: kind.value === 'posts' ? '类型：文章' : '类型：动态' }]),
  ...(author.value === 'all' ? [] : [{ key: 'author', label: `作者：${resolveProfile(author.value).name}` }]),
  ...(month.value === 'all' ? [] : [{ key: 'month', label: `月份：${month.value}` }]),
  ...(day.value === 'all' ? [] : [{ key: 'day', label: `发布日：${day.value}` }]),
  ...(!query.value ? [] : [{ key: 'query', label: `文字：${query.value}` }]),
])
const recoveryChoices = computed(() => {
  if (visibleEntries.value.length) return []
  return selectedFilters.value.map(filter => {
    const relaxed = { ...selection.value, [filter.key]: filter.key === 'query' ? '' : filter.key === 'kind' || filter.key === 'author' ? 'all' : undefined }
    return { ...filter, count: filterHomeActivityWall(entries.value, relaxed).length }
  }).filter(item => item.count > 0)
})
function removeFilter(key: string): void {
  if (key === 'kind') kind.value = 'all'
  if (key === 'author') author.value = 'all'
  if (key === 'month') month.value = 'all'
  if (key === 'day') day.value = 'all'
  if (key === 'query') query.value = ''
}

// Restored filters remain exact across staggered replies. After editing, normal
// ad hoc filters once again follow replacement data. Never replay a view on fetch.
watch([kind, author, order, month, day, query], () => {
  restoredView.value = undefined
  restoredFrom.value = ''
}, { flush: 'sync' })
watch(entries, (items) => {
  if (restoredView.value) return
  if (!items.length) resetFilters()
  else {
    if (author.value !== 'all' && !items.some(item => item.author === author.value)) author.value = 'all'
    if (month.value !== 'all' && !homeActivityWallMonths(items).includes(month.value)) month.value = 'all'
    if (day.value !== 'all' && !items.some(item => homeActivityWallDay(item.createdAt) === day.value)) day.value = 'all'
  }
}, { flush: 'sync' })

function resetFilters(): void {
  // Switching away from an unfiltered shared view changes no controls.
  restoredFrom.value = ''
  restoredView.value = undefined
  kind.value = 'all'
  author.value = 'all'
  order.value = 'newest'
  month.value = 'all'
  day.value = 'all'
  query.value = ''
}
function changeQuery(event: Event): void {
  query.value = (event.target as HTMLInputElement).value.slice(0, 120).replace(/[\ud800-\udbff]$/, '')
}
function changeOrder(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'newest' || value === 'oldest') order.value = value
}
function changeMonth(event: Event): void {
  const input = event.target as HTMLInputElement
  const value = input.value
  if (!value) chooseMonth('all')
  else if (/^\d{4,}-(0[1-9]|1[0-2])$/u.test(value) && months.value.includes(value)) chooseMonth(value)
  else input.value = month.value === 'all' ? '' : month.value
}
function changeKind(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'all' || value === 'posts' || value === 'moments') kind.value = value
}
function changeAuthor(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'all' || authors.value.some(item => item === value)) author.value = value as typeof author.value
}
function dateLabel(timestamp: number): string {
  const date = new Date(timestamp)
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`
}
</script>

<template>
  <section class="activity-wall" aria-label="公开活动墙" :aria-describedby="`${id}-scope`" :aria-busy="postsStatus === 'loading'">
    <p :id="`${id}-scope`" class="activity-scope">仅筛选本次已读取的最多 3 篇文章与 2 条公开动态，不代表完整历史；不会自动刷新或补页。首页不展示照片。类型数量为本次可展示片段数，不随筛选变化。排序依据内容发布时间，不是接收时间。</p>
    <p v-if="postsReceiptDate" class="activity-state">文章摘要接收于 <time :datetime="postsReceiptDate.toISOString()">{{ postsReceiptDate.toLocaleString() }}</time>（本机时间）。时间线按内容发布时间排序，不按接收时间排序。</p>
    <div class="activity-filters" role="group" aria-label="筛选本次公开片段">
      <label :for="`${id}-kind`">内容类型
        <select :id="`${id}-kind`" :value="kind" :aria-describedby="`${id}-scope`" @change="changeKind">
          <option value="all">全部类型（本次 {{ entries.length }} 条）</option>
          <option value="posts">博客文章（本次 {{ postCount }} 篇）</option>
          <option value="moments">公开动态（本次 {{ entries.length - postCount }} 条）</option>
        </select>
      </label>
      <label :for="`${id}-author`">作者
        <select :id="`${id}-author`" :value="author" :aria-describedby="`${id}-scope`" @change="changeAuthor">
          <option value="all">全部作者</option>
          <option v-for="value in authors" :key="value" :value="value">{{ resolveProfile(value).name }}</option>
        </select>
      </label>
      <label :for="`${id}-order`">排列顺序
        <select :id="`${id}-order`" :value="order" :aria-describedby="`${id}-scope`" @change="changeOrder">
          <option value="newest">最新发布优先</option>
          <option value="oldest">最早发布优先</option>
        </select>
      </label>
      <label :for="`${id}-query`">片段文字搜索
        <input :id="`${id}-query`" type="search" :value="query" maxlength="120" :aria-describedby="`${id}-search-scope`" @input="changeQuery">
      </label>
      <label :for="`${id}-month`">发布时间月份（留空为全部）
        <input :id="`${id}-month`" type="month" :value="month === 'all' ? '' : month" :min="months.at(-1)" :max="months[0]" :aria-describedby="`${id}-month-scope`" @change="changeMonth">
      </label>
      <button type="button" :disabled="kind === 'all' && author === 'all' && order === 'newest' && month === 'all' && day === 'all' && !query" @click="resetFilters">清除搜索、筛选与排序</button>
      <a v-if="visibleEntries.length" class="activity-export" :href="exportHref" download="tangwz-home-activity.json">下载当前筛选结果（{{ visibleEntries.length }}）</a>
    </div>
    <section class="activity-saved-views" aria-label="保存的活动墙视图">
      <form class="activity-view-save" @submit.prevent="saveCurrentView">
        <label :for="`${id}-view-name`">为当前组合命名
          <input :id="`${id}-view-name`" :value="viewName" maxlength="32" autocomplete="off" placeholder="例如：只看冬天的文章" @input="viewName = ($event.target as HTMLInputElement).value.slice(0, 32)">
        </label>
        <button type="submit" :disabled="!viewName.trim() || savedViews.length >= HOME_ACTIVITY_VIEW_LIMIT">保存当前筛选</button>
        <span>{{ savedViews.length }} / {{ HOME_ACTIVITY_VIEW_LIMIT }} 个本机视图</span>
      </form>
      <ul v-if="savedViews.length" class="activity-view-list" aria-label="已保存视图">
        <li v-for="view in savedViews" :key="view.id">
          <button type="button" @click="applySavedView(view, `已恢复视图「${view.name}」。`)">{{ view.name }}</button>
          <button type="button" :aria-label="`${view.isDefault ? '取消默认' : '设为默认'}视图：${view.name}`"
            @click="toggleDefault(view)">{{ view.isDefault ? '取消默认' : '设为默认' }}</button>
          <button type="button" :aria-label="`分享视图：${view.name}`" :aria-expanded="share?.id === view.id"
            @click="share?.id === view.id ? share = undefined : showShare(view)">分享视图</button>
          <button type="button" :aria-label="`删除视图：${view.name}`" @click="deleteSavedView(view.id)">删除</button>
          <div v-if="share && share.id === view.id" class="view-share">
            <p class="activity-scope">链接包含筛选条件和排序，不含视图名称或片段内容。{{ view.query ? `接收方能看到搜索文字「${view.query}」。` : '' }}打开后需手动加载公开动态，结果可能因时间和时区而异。</p>
            <label>视图分享链接<input readonly :value="share.url" @focus="($event.target as HTMLInputElement).select()" /></label>
            <button type="button" :disabled="share.copying" @click="copyShare">{{ share.copying ? '正在复制…' : '复制链接' }}</button>
            <p v-if="share.status" class="activity-state" role="status">{{ share.status }}</p>
          </div>
        </li>
      </ul>
      <p class="activity-scope">视图文件含明文筛选文字，等同可见的信息应仅通过可信渠道交接。临时分享 fragment 与备份文件互不导入。当前主页最多保存 8 个本机视图。<template v-if="!temporaryViews">下次打开活动墙将{{ defaultView ? `使用默认视图「${defaultView.name}」` : '显示全部片段' }}。</template>分享链接优先，只恢复筛选和排序，不补载历史。</p>
      <div class="activity-view-transfer">
        <a v-if="savedViews.length" class="activity-export" :href="viewExportHref" :download="`tangwz-${activeProfileKey}-views.json`">导出当前主页视图 JSON</a>
        <button type="button" :aria-expanded="importOpen" :aria-controls="importOpen ? `${id}-view-import` : undefined" @click="toggleViewImport">{{ importOpen ? '收起视图导入' : '导入与合并视图' }}</button>
        <section v-if="importOpen" :id="`${id}-view-import`" class="view-share" aria-label="主页视图导入预览">
          <p class="activity-scope">仅在本机读取当前主页的 v1 视图文件。文件含明文名称与搜索词，不上传。名称比较忽略大小写、全半角和多余空格。文件的默认标记不会导入，替换会保留本机目标的 ID 和默认状态。</p>
          <label>选择当前主页视图文件<input type="file" accept=".json,application/json" :disabled="importReading" @change="chooseViewFile" /></label>
          <p v-if="importReading" role="status">正在读取文件，尚未更改视图…</p>
          <template v-if="incomingViews.length">
            <p class="activity-scope">按文件顺序预览。只有另存占用新名额。确认合并只保存视图，当前筛选保持不变，也不会读取动态。</p>
            <fieldset class="view-import-batch">
              <legend>批量冲突解决（仅调整所选草案）</legend>
              <p class="activity-scope">批量操作不会写入。替换仅适用于唯一且未被其他导入项占用的原本机目标；名额不足仍阻止整次合并，可逐项覆盖批量选择。</p>
              <div class="activity-view-transfer">
                <button type="button" @click="selectAllImportViews">选择全部导入项</button>
                <button type="button" @click="selectConflictingImportViews">仅选择冲突项</button>
                <button type="button" :disabled="!importSelection.length" @click="clearImportViewSelection">清空批量选择</button>
                <button type="button" :disabled="!importSelection.length" @click="batchImportAction('skip')">所选全部跳过</button>
                <button type="button" :disabled="!importSelection.length" @click="batchImportAction('copy')">所选全部另存</button>
                <button type="button" :disabled="!importSelection.length" @click="batchImportAction('replace')">所选唯一目标替换</button>
                <button type="button" :disabled="!batchHistory.entries.some(entry => entry.state === 'active')" @click="batchImportUndoHandler">撤销最近批量操作</button>
              </div>
              <p class="activity-scope">逐项改动会使决定历史失效，选择仍独立保留。历史只涵盖当前文件的草案操作；不会保存搜索条件或恢复已合并的本机视图。</p>
              <details v-if="batchHistory.entries.length" class="batch-history" :open="batchHistoryOpen" @toggle="batchHistoryOpen = ($event.currentTarget as HTMLDetailsElement).open">
                <summary>本次批量决定历史 · {{ batchHistory.entries.length }} / {{ localBatchHistoryLimit }}</summary>
                <div class="resolution-filters" role="group" aria-label="筛选批量决定历史">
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
                  <p>仅暂存当前文件会话的显示条件，不保存草案、名称或内容；关闭导入、换文件、切换主页或清空历史后释放。</p>
                  <label>筛选预设名称<input type="text" maxlength="24" aria-label="历史筛选预设名称" :value="batchFilterName" @input="batchFilterName = ($event.target as HTMLInputElement).value" /></label>
                  <button type="button" :disabled="batchFilterPresets.length >= localBatchFilterPresetLimit" @click="saveBatchFilter">保存当前历史筛选</button>
                  <p>预设与显式 v2 分享含四项基础条件和四项数量／转移细分；旧 v1 分享接收时细分归中性默认。应用预设会恢复全部八项历史显示条件。关键词为明文，复制前请核对。</p>
                  <label><input type="checkbox" aria-label="更新预设时替换全部八项筛选" :checked="batchFilterReplace" @change="batchFilterReplace = ($event.target as HTMLInputElement).checked" />更新时用当前全部八项筛选替换；不勾选则仅改名</label>
                  <ul aria-label="本次历史筛选预设"><li v-for="preset in batchFilterPresets" :key="preset.name"><span>{{ preset.name }}</span><button type="button" @click="applyBatchFilter(preset)">应用筛选「{{ preset.name }}」</button><button type="button" @click="shareBatchFilter(preset)">分享筛选「{{ preset.name }}」</button><button type="button" @click="previewBatchFilterUpdate(preset)">预览更新筛选「{{ preset.name }}」</button><button type="button" @click="removeBatchFilter(preset)">移除筛选「{{ preset.name }}」</button></li></ul>
                  <section v-if="batchFilterUpdate" aria-label="历史筛选预设更新预览"><p>「{{ batchFilterUpdate.target.name }}」→「{{ batchFilterUpdate.name || '未命名' }}」；关键词「{{ batchFilterUpdate.filter.query || '不限' }}」、动作 {{ batchFilterUpdate.filter.action }}、状态 {{ batchFilterUpdate.filter.state }}、阻止 {{ batchFilterUpdate.filter.blocked }}、最低改变 {{ batchFilterUpdate.details.minChanged }}、最低阻止 {{ batchFilterUpdate.details.minBlocked }}、转移前 {{ batchFilterUpdate.details.from }}、转移后 {{ batchFilterUpdate.details.to }}。确认只更新预设，不应用。</p><button type="button" v-bind="{ onClick: confirmBatchFilterUpdate }">确认更新筛选预设</button><button type="button" @click="batchFilterUpdate = undefined">取消预设更新</button></section>
                  <div v-if="batchFilterShare"><label>分享数据（关键词明文可读，v2 含全部八项条件）<textarea readonly aria-label="历史筛选分享数据" :value="batchFilterShare"></textarea></label><button type="button" @click="clearBatchFilterShare">清除分享显示</button><p>清除仅隐藏本页数据，不能撤回已复制的分享。</p></div>
                  <details class="batch-filter-transfer"><summary>接收历史筛选分享</summary><p>接收方可看到分享中的全部基础与细分条件；v1 老分享的细分采用中性默认。不会自动应用或写入本机视图或搜索方案。可新建预设，或明确选择一个现有目标进行替换；替换保留本地名称与位置。</p><textarea maxlength="1024" aria-label="历史筛选分享数据输入" :value="batchFilterIncoming" @input="batchFilterIncoming = ($event.target as HTMLTextAreaElement).value"></textarea><label>接收方式<select aria-label="历史筛选接收方式" :value="batchFilterReceiveTarget" @change="batchFilterReceiveTarget = ($event.target as HTMLSelectElement).value === 'new' ? 'new' : Number(($event.target as HTMLSelectElement).value)"><option value="new">新建预设（需填写名称）</option><option v-for="(preset, index) in batchFilterPresets" :key="preset.name" :value="index">替换「{{ preset.name }}」</option></select></label><label v-if="batchFilterReceiveTarget === 'new'">新预设名称<input type="text" maxlength="24" aria-label="接收分享新预设名称" :value="batchFilterName" @input="batchFilterName = ($event.target as HTMLInputElement).value" /></label><button type="button" @click="previewBatchFilter">预览分享筛选</button><button type="button" @click="cancelBatchFilterReceive">取消接收分享</button><div v-if="batchFilterPreview" role="status"><p>分享 v{{ batchFilterPreview.version }} 八项：关键词「{{ batchFilterPreview.filter.query || '不限' }}」；动作 {{ batchFilterPreview.filter.action }}；状态 {{ batchFilterPreview.filter.state }}；阻止 {{ batchFilterPreview.filter.blocked }}；最低改变 {{ batchFilterPreview.details.minChanged }}；最低阻止 {{ batchFilterPreview.details.minBlocked }}；转移前 {{ batchFilterPreview.details.from }}；转移后 {{ batchFilterPreview.details.to }}。</p><p>本地目标「{{ batchFilterPreview.target === 'new' ? '新建预设' : batchFilterPreview.targetPreset?.name }}」当前：关键词「{{ batchFilterPreview.targetPreset?.filter.query || '不限' }}」；动作 {{ batchFilterPreview.targetPreset?.filter.action ?? 'all' }}；状态 {{ batchFilterPreview.targetPreset?.filter.state ?? 'all' }}；阻止 {{ batchFilterPreview.targetPreset?.filter.blocked ?? 'all' }}；最低改变 {{ batchFilterPreview.targetPreset?.details?.minChanged ?? 0 }}；最低阻止 {{ batchFilterPreview.targetPreset?.details?.minBlocked ?? 0 }}；转移前 {{ batchFilterPreview.targetPreset?.details?.from ?? 'all' }}；转移后 {{ batchFilterPreview.targetPreset?.details?.to ?? 'all' }}。确认前不修改。</p><button type="button" :disabled="batchFilterPreview.target === 'new' && !batchFilterName.trim()" v-bind="{ onClick: receiveBatchFilter }">{{ batchFilterPreview.target === 'new' ? '确认接收为本地预设' : `确认替换「${batchFilterPreview.targetPreset?.name}」` }}</button></div></details>
                  <p v-if="batchFilterNotice" role="status">{{ batchFilterNotice }}</p>
                </fieldset>
                <p role="status">匹配 {{ batchHistoryProjection.statistics.displayed }} / {{ batchHistoryProjection.statistics.retained }} 次；当前显示 {{ batchHistoryProjection.statistics.displayed }} 条 / 保留 {{ batchHistoryProjection.statistics.retained }} 条。下方统计与导出均基于同一筛选投影。活动 {{ batchHistoryProjection.statistics.active }}、已撤销 {{ batchHistoryProjection.statistics.undone }}、已失效 {{ batchHistoryProjection.statistics.invalid }}；覆盖项重复合计 {{ batchHistoryProjection.statistics.selected }}、改变项重复合计 {{ batchHistoryProjection.statistics.changed }}、阻止项重复合计 {{ batchHistoryProjection.statistics.blocked }}（均按每次批量动作累计，不是跨批次唯一项目数）。只查固定摘要，不查名称或筛选内容；回退仍包含被筛选隐藏的后续活动批次。</p>
                <p v-if="!visibleBatchHistory.length">没有匹配的批量决定；重置筛选可查看全部保留记录。</p>
                <ol v-if="visibleBatchHistory.length" aria-label="当前导入会话的批量决定历史">
                  <li v-for="entry in visibleBatchHistory" :key="entry.id">
                    <span>第 {{ entry.id }} 次 · {{ localBatchActionLabel(entry.action) }} · 覆盖 {{ entry.selected }} 项 · 改变 {{ entry.changed }} 项 · 阻止 {{ entry.blocked }} 项 · {{ localBatchSummary(entry) }} · {{ localBatchStateLabel(entry.state) }}</span>
                    <button v-if="entry.state === 'active'" type="button" @click="prepareBatchRollback(entry.id)">预览回退此批及后续批次</button>
                  </li>
                </ol>
                <p>只显示固定动作摘要；逐项修改、载入新文件、切换主页、确认合并或关闭导入会话后，旧历史不可恢复。清空历史不会改变当前草案。</p>
                <div class="history-export"><label>历史导出格式<select v-model="batchHistoryFormat" aria-label="主页批量历史导出格式"><option value="json">JSON</option><option value="csv">CSV</option></select></label><span v-if="batchHistoryExport" role="status">导出预览：{{ batchHistoryExport.plan.format.toUpperCase() }} · 显示 {{ batchHistoryExport.plan.displayed }} / 保留 {{ batchHistoryExport.plan.retained }} 次 · 活动 {{ batchHistoryExport.plan.statistics.active }}、撤销 {{ batchHistoryExport.plan.statistics.undone }}、失效 {{ batchHistoryExport.plan.statistics.invalid }} · 覆盖 {{ batchHistoryExport.plan.statistics.selected }}、改变 {{ batchHistoryExport.plan.statistics.changed }}、阻止 {{ batchHistoryExport.plan.statistics.blocked }}（累计次数）· {{ batchHistoryExport.plan.characters }} 字符（上限 {{ batchHistoryExport.plan.limit }}）；内容与下方下载相同，仅含脱敏摘要。</span><a v-if="batchHistoryExport" :href="batchHistoryExport.href" :download="batchHistoryExport.filename" @click="batchHistoryExport.activate">下载当前历史摘要</a><span v-else role="status">当前筛选没有可导出的安全摘要；不回退到全部记录。</span></div>
                <details class="batch-count-share"><summary>分享当前历史计数（不含筛选条件）</summary><p>手动生成并明确复制的 JSON 只包含当前过滤结果的聚合计数，不含筛选关键词、预设名、记录序号、动作明细或可回退内容；分享是主动披露，不能撤回已复制数据。</p><button type="button" @click="prepareBatchSummaryShare">生成计数分享预览</button><label v-if="batchSummaryShare">只读计数分享 JSON<textarea readonly aria-label="当前批量历史计数分享 JSON" :value="batchSummaryShare"></textarea></label><div v-if="batchSummaryShare" class="actions"><button type="button" :disabled="batchSummaryCopying" v-bind="{ onClick: copyBatchSummaryShare }">{{ batchSummaryCopying ? '正在复制…' : '复制计数摘要' }}</button><button type="button" @click="clearBatchSummaryShare">清除分享显示</button></div><p v-if="batchSummaryNotice" role="status">{{ batchSummaryNotice }}</p></details><p v-if="batchExportNotice" role="status">{{ batchExportNotice }}</p>
                <button type="button" @click="clearBatchHistory(); batchImportNotice = '本次批量历史已清空，当前草案和本机视图未变。'">清空本次操作历史</button>
              </details>
              <section v-if="rollbackPreview" class="activity-state" role="group" aria-label="批量草案回退预览">
                <p>回退会覆盖 {{ rollbackPreview.steps }} 次后续批量决定，共恢复 {{ rollbackPreview.changed }} 个变更。仍然只是草案操作，尚未更改本机。</p>
                <p v-if="rollbackPlan">回退后的整份计划：另存 {{ rollbackPlan.added }} 个、替换 {{ rollbackPlan.replaced }} 个、跳过 {{ rollbackPlan.skipped }} 个；合并后需 {{ savedViews.length + rollbackPlan.added }} / {{ HOME_ACTIVITY_VIEW_LIMIT }} 个名额。{{ rollbackPlan.error ? `仍有阻塞：${rollbackPlan.error}` : '仍需核对并单独确认整份合并。' }}</p>
                <button type="button" v-bind="{ onClick: batchRollbackHandler }">确认回退草案</button>
                <button type="button" @click="rollbackPreview = undefined">取消回退预览</button>
              </section>
              <p class="activity-state" role="status">已选 {{ importSelection.length }} / {{ incomingViews.length }} 项。{{ batchImportNotice }}</p>
            </fieldset>
            <ul class="view-import-list" aria-label="待合并的视图">
              <li v-for="({ view, action, conflicts, result }, index) in importPlan.rows" :key="view.id">
                <label class="view-batch-choice"><input type="checkbox" :checked="importSelection.includes(view.id)" :aria-label="`批量处理视图：${view.name}`" @change="selectImportView(view.id, ($event.target as HTMLInputElement).checked)" />加入批量操作</label>
                <div :id="`${id}-view-match-${index}`">
                  <strong>文件第 {{ index + 1 }} 项「{{ view.name }}」</strong>
                  <p class="activity-scope">{{ describeView(view) }}{{ view.isDefault ? ' · 文件内默认（忽略此标记）' : '' }}</p>
                  <p v-if="conflicts.length > 1" class="activity-scope">与多个本机视图冲突，只能跳过或另存。</p>
                  <p v-else-if="!conflicts.length" class="activity-scope">本机没有同名或同 ID 视图。</p>
                  <p v-for="{ target, byId, byName } in conflicts" :key="target.id" class="activity-scope"><strong>{{ byId ? (byName ? 'ID 和名称均相同' : '仅 ID 相同') : '仅名称相同' }}</strong> · 本机目标「{{ target.name }}」{{ target.isDefault ? '（本机默认）' : '' }} · {{ describeView(target) }}</p>
                </div>
                <label>处理「{{ view.name }}」
                  <select :value="action" :aria-label="`合并方式：${view.name}`" :aria-describedby="`${id}-view-match-${index} ${id}-view-result-${index}`" @change="chooseViewAction(view.id, $event)">
                    <option value="skip">跳过此项</option>
                    <option value="copy">另存，重名时自动加后缀</option>
                    <option v-if="conflicts.length === 1" value="replace">替换冲突目标的名称与条件</option>
                  </select>
                </label>
                <p :id="`${id}-view-result-${index}`" class="activity-state">
                  <template v-if="action === 'skip'">将跳过此项。</template>
                  <template v-else-if="result">
                    <strong>{{ action === 'copy' ? '另存为' : `替换「${conflicts[0]?.target.name}」为` }}「{{ result.name }}」</strong>{{ result.isDefault ? '（保留本机默认）' : '（非默认）' }} · {{ describeView(result) }}
                    <template v-if="action === 'copy' && result.id !== view.id"> · 原 ID 已占用，将分配新 ID</template>
                  </template>
                  <template v-else>当前组合无法合并，请查看下方提示。</template>
                </p>
              </li>
            </ul>
            <div :id="`${id}-view-summary`" class="activity-state" role="status" aria-atomic="true">
              <p>预计另存 {{ importPlan.added }} 个、替换 {{ importPlan.replaced }} 个、跳过 {{ importPlan.skipped }} 个。当前 {{ savedViews.length }} 个，按此选择需 {{ savedViews.length + importPlan.added }} / {{ HOME_ACTIVITY_VIEW_LIMIT }} 个名额，{{ importPlan.remaining < 0 ? `超出 ${-importPlan.remaining} 个` : `还可另存 ${importPlan.remaining} 个` }}。</p>
              <p v-if="importPlan.error">无法合并。{{ importPlan.error }}</p>
              <p v-else-if="!canConfirmImport">全部跳过，没有需要写入的视图。</p>
              <p v-else>{{ mergedDefault ? `合并后本机默认视图为「${mergedDefault.name}」。` : '合并后仍未设置本机默认视图。' }}</p>
            </div>
            <button type="button" :disabled="!canConfirmImport" :aria-describedby="`${id}-view-summary`" @click="confirmViewImport">确认合并视图</button>
          </template>
          <button v-if="importReading || incomingViews.length" type="button" @click="cancelViewImport">取消本次导入</button>
          <p v-if="importNotice" class="activity-state" role="status">{{ importNotice }}</p>
        </section>
      </div>
      <p v-if="restoredFrom" class="activity-state" role="status">{{ restoredFrom }}</p>
      <details v-if="resolutionRecords.length || resolutionNotice" class="view-share">
        <summary>最近冲突解决记录（{{ resolutionRecords.length }} / 16）</summary>
        <p class="activity-scope">仅保存最近有限的本机元数据：时间、视图名称、跳过／另存／替换及结果名称。不含筛选文字、文章／动态正文、照片或完整活动墙数据；记录按主页身份隔离并在 30 天后忽略。</p>
        <div class="resolution-filters" role="group" aria-label="搜索冲突解决记录">
          <label>查找记录<input type="search" maxlength="80" placeholder="名称、日期、动作或冲突类型" :value="resolutionQuery" @input="resolutionQuery = ($event.target as HTMLInputElement).value" /></label>
          <label>处理动作<select :value="resolutionAction" @change="resolutionAction = ($event.target as HTMLSelectElement).value as ViewResolutionFilter['action']"><option value="all">全部动作</option><option value="skip">跳过</option><option value="copy">另存</option><option value="replace">替换</option></select></label>
          <label>冲突类型<select :value="resolutionConflict" @change="resolutionConflict = ($event.target as HTMLSelectElement).value as ViewResolutionFilter['conflict']"><option v-for="option in resolutionConflictOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
          <label>时间范围<select :value="resolutionPeriod" @change="resolutionPeriod = ($event.target as HTMLSelectElement).value as ViewResolutionFilter['period']"><option value="all">近 30 天</option><option value="7d">近 7 天</option><option value="30d">近 30 天</option></select></label>
          <button type="button" :disabled="!resolutionFilterCount" @click="resolutionQuery = ''; resolutionAction = 'all'; resolutionConflict = 'all'; resolutionPeriod = 'all'">清除记录筛选</button>
        </div>
        <p role="status">匹配 {{ filteredResolutionRecords.length }} / {{ resolutionRecords.length }} 条；搜索只检查这些有限元数据，不读取活动墙内容。</p>
        <ul class="view-import-list">
          <li v-for="(record, index) in filteredResolutionRecords" :key="`${record.at}-${index}`">{{ new Date(record.at).toLocaleString() }} · 「{{ record.name }}」 · {{ record.action === 'skip' ? '跳过' : record.action === 'copy' ? '另存为' : '替换为' }}{{ record.result ? `「${record.result}」` : '' }} · 冲突：{{ record.conflict }}</li>
        </ul>
        <p v-if="!filteredResolutionRecords.length">没有符合当前记录筛选的元数据。</p>
        <p v-if="resolutionNotice" class="activity-state" role="status">{{ resolutionNotice }}</p>
      </details>
      <p v-if="savedViewsNotice" class="activity-state" role="status">{{ savedViewsNotice }}</p>
    </section>
    <div class="activity-explorer">
      <nav class="activity-sources" aria-label="按内容类型浏览本次片段">
        <button v-for="source in sourceChoices" :key="source.value" :data-activity-kind="source.value" type="button" :aria-pressed="kind === source.value" :aria-controls="`${id}-results`" @click="kind = source.value">
          <strong>{{ source.label }}</strong><small>{{ source.detail }}</small>
          <small>匹配 {{ facets.kinds[source.value] }} 条</small>
        </button>
      </nav>
      <div class="activity-months" role="group" aria-label="按作者浏览本次片段">
        <button type="button" data-activity-author="all" :aria-pressed="author === 'all'" :aria-controls="`${id}-results`" @click="author = 'all'">全部作者 · 匹配 {{ facets.authors.all }} 条</button>
        <button v-for="value in authors" :key="value" type="button" :data-activity-author="value" :aria-pressed="author === value" :aria-controls="`${id}-results`" @click="author = value">{{ resolveProfile(value).name }} · 匹配 {{ facets.authors[value] }} 条</button>
      </div>
      <p class="activity-scope">类型、作者按钮的匹配数保留其他筛选条件，仅替换本组选择；与上方固定的本次数量不同，零匹配仍可选。</p>
      <div v-if="months.length" class="activity-months" role="group" aria-label="按发布月份定位本次片段" :aria-describedby="`${id}-month-index-scope`">
        <button type="button" :aria-pressed="month === 'all'" :aria-controls="`${id}-results`" @click="chooseMonth('all')">全部月份</button>
        <button v-for="item in monthMatches" :key="item.value" type="button" :aria-pressed="month === item.value" :aria-controls="`${id}-results`" @click="chooseMonth(item.value)">{{ item.value }} · 匹配 {{ item.count }} 条</button>
      </div>
      <p :id="`${id}-month-index-scope`" class="activity-scope">月份索引与类型、作者和文字搜索联动；匹配数不受当前月份或发布日限制。切换到其他月份会解除不属于该月的发布日，保留其余条件。零匹配月份仍可选，不会请求历史。</p>
      <div v-if="facets.days.length || day !== 'all'" class="activity-months" role="group" aria-label="同日公开片段" :aria-describedby="`${id}-day-scope`">
        <button type="button" :aria-pressed="day === 'all'" :aria-controls="`${id}-results`" @click="chooseDay('all')">不限发布日</button>
        <button v-for="item in facets.days" :key="item.value" type="button" :data-activity-day="item.value" :aria-pressed="day === item.value" :aria-controls="`${id}-results`" @click="chooseDay(item.value)">{{ item.value }} · {{ item.count }} 条（文章 {{ item.posts }} / 动态 {{ item.moments }}）</button>
      </div>
      <p :id="`${id}-day-scope`" class="activity-scope">同日片段按本机日期合并两种来源，仅列符合类型、作者、月份和文字条件的发布日；不受当前发布日选择限制。相同文字不视为同一记录。</p>
      <div v-if="selectedFilters.length" class="activity-months" role="group" aria-label="当前筛选，可逐项移除">
        <button v-for="filter in selectedFilters" :key="filter.key" type="button" :data-remove-filter="filter.key" :aria-controls="`${id}-results`" @click="removeFilter(filter.key)">移除{{ filter.label }}</button>
      </div>
      <nav v-if="recoveryChoices.length" class="activity-months" aria-label="保留其他条件的空结果恢复">
        <button v-for="choice in recoveryChoices" :key="choice.key" type="button" :data-recover-filter="choice.key" :aria-controls="`${id}-results`" @click="removeFilter(choice.key)">仅移除{{ choice.label }}，显示 {{ choice.count }} 条</button>
      </nav>
    </div>
    <p :id="`${id}-month-scope`" class="activity-scope">月份按本机时区计算，仅接受本次已读取片段实际覆盖的月份；不会补载历史。{{ months.length ? `本次可选月份：${months.join('、')}。` : '' }}</p>
    <p :id="`${id}-search-scope`" class="activity-scope">仅匹配本次片段的标题与文字摘录，不搜索全文或更早历史；忽略大小写与全半角差异，不会发起请求。</p>
    <p v-if="postsStatus === 'loading'" class="activity-state" role="status">文章摘要仍在读取，已读取的公开片段可继续浏览。</p>
    <p v-else-if="postsStatus === 'error'" class="activity-state" role="status">文章摘要暂时无法读取，已读取的公开片段仍保留。</p>
    <p v-else-if="postsStatus === 'empty'" class="activity-state" role="status">本次没有公开文章摘要。</p>
    <p v-if="entries.length" class="activity-state" role="status">本次 {{ entries.length }} 条可展示片段中，筛选显示 {{ visibleEntries.length }} 条；{{ month !== 'all' ? `已按本机月份 ${month} 筛选；` : '' }}{{ query ? '已应用文字搜索；' : '' }}{{ order === 'newest' ? '最新发布优先' : '最早发布优先' }}。</p>
    <p v-if="entries.length" class="activity-state" role="status">当前结果：文章 {{ resultContext.posts }} 篇、动态 {{ resultContext.moments }} 条；涉及 {{ resultContext.authors }} 位作者、{{ resultContext.days }} 个发布日。</p>
    <div :id="`${id}-results`" class="activity-results">
    <ol v-if="visibleEntries.length" class="activity-list" role="list" :aria-label="`本次公开片段，按发布时间${order === 'newest' ? '从新到旧' : '从旧到新'}排列`">
      <li v-for="(entry, index) in visibleEntries" :key="entry.key">
        <h3 v-if="index === 0 || entryMonth(visibleEntries[index - 1]!.createdAt) !== entryMonth(entry.createdAt)" class="activity-month-heading">{{ entryMonth(entry.createdAt) }} <span>发布片段</span></h3>
        <article class="activity-card">
          <div class="activity-meta">
            <span>{{ entry.kind === 'post' ? '博客文章' : '情侣空间 · 公开动态' }}</span>
            <span>{{ resolveProfile(entry.author).name }}</span>
            <time :datetime="new Date(entry.createdAt).toISOString()">发布于 {{ dateLabel(entry.createdAt) }}</time>
          </div>
          <RouterLink class="activity-link" :to="entry.href">
            <h3>{{ entry.kind === 'post' ? entry.title : '公开动态' }}</h3>
            <span v-if="entry.kind === 'moment'" class="activity-destination">前往情侣空间</span>
          </RouterLink>
          <p v-if="entry.kind === 'moment' || entry.text" class="activity-excerpt">{{ entry.kind === 'moment' ? entry.title : entry.text }}</p>
        </article>
      </li>
    </ol>
    <p v-else-if="entries.length || postsStatus !== 'loading'" class="activity-state" role="status">{{ entries.length ? '本次已读取的片段中，没有符合当前筛选的内容。可清除筛选查看其他片段。' : '本次尚无可展示的公开片段。' }}</p>
    </div>
  </section>
</template>

<style scoped>
.activity-wall { min-width: 0; color: var(--home-ink); font-family: var(--home-font-body); overflow-wrap: anywhere; }
.view-import-batch { min-width: 0; padding: 12px; border: 1px solid var(--home-line); border-radius: 10px; }
.view-batch-choice { display: flex; align-items: center; min-height: 44px; gap: 8px; cursor: pointer; }
.view-batch-choice input[type=checkbox] { width: 18px; min-height: 18px; flex: none; }
.activity-scope,.activity-state,.activity-meta,.activity-destination { color: var(--home-ink-muted); font-size: var(--home-size-meta); line-height: var(--home-leading-body); }
.activity-scope,.activity-state { margin: var(--home-space-2) 0; }
.activity-filters { display: flex; align-items: end; flex-wrap: wrap; gap: var(--home-space-3); margin: var(--home-space-4) 0; }
.activity-filters label { display: flex; flex: 1 1 140px; flex-direction: column; gap: var(--home-space-1); min-width: 0; max-width: 100%; font-size: var(--home-size-meta); }
select,button { min-width: 44px; min-height: 44px; max-width: 100%; padding: var(--home-space-2) var(--home-space-3); border: 1px solid var(--home-ink-line); border-radius: 6px; background: transparent; color: var(--home-ink-strong); font: inherit; }
select { width: 100%; color-scheme: dark; }
.activity-export { display: inline-flex; min-height: 44px; align-items: center; color: var(--home-ink-strong); overflow-wrap: anywhere; }
.activity-saved-views { display: grid; gap: var(--home-space-2); margin-block: var(--home-space-4); padding-block: var(--home-space-3); border-block: 1px solid var(--home-ink-line); }
.activity-view-save { display: flex; flex-wrap: wrap; align-items: end; gap: var(--home-space-2); }
.activity-view-save label { display: grid; flex: 1 1 220px; gap: var(--home-space-1); color: var(--home-ink-muted); font-size: var(--home-size-meta); }
.activity-view-save > span { align-self: center; color: var(--home-ink-muted); font-size: var(--home-size-meta); }
.activity-view-list { display: flex; flex-wrap: wrap; gap: var(--home-space-2); margin: 0; padding: 0; list-style: none; }
.activity-view-list li { display: flex; gap: var(--home-space-1); }
.activity-view-list button { min-height: 44px; }
.activity-view-transfer { display: flex; flex-wrap: wrap; gap: var(--home-space-2); }
.history-export, .batch-filter-transfer { display: grid; gap: var(--home-space-2); }
.history-export { grid-template-columns: minmax(120px, 180px) minmax(0, 1fr); align-items: end; }
.history-export label { display: grid; gap: var(--home-space-1); }
.batch-filter-transfer textarea { min-height: 80px; resize: vertical; }
.view-import-list { display: grid; gap: var(--home-space-3); margin: 0; padding-inline-start: var(--home-space-5); }
.view-import-list li { min-width: 0; border-bottom: 1px solid var(--home-ink-line); padding-bottom: var(--home-space-3); }
.view-import-list :is(strong,p) { white-space: pre-wrap; }
.view-import-list strong { color: var(--home-ink-strong); }
.activity-view-list li { flex-wrap: wrap; min-width: 0; }
.view-share { display: grid; flex: 1 1 100%; gap: var(--home-space-2); min-width: min(100%, 420px); padding: var(--home-space-3); border: 1px solid var(--home-ink-line); border-radius: 6px; }
.view-share label { display: grid; gap: var(--home-space-1); color: var(--home-ink-muted); font-size: var(--home-size-meta); }
.view-share input { font-family: var(--home-font-mono); font-size: var(--home-size-meta); }
.resolution-filters { display: flex; flex-wrap: wrap; align-items: end; gap: var(--home-space-2); }
.resolution-filters label { display: grid; flex: 1 1 150px; gap: var(--home-space-1); color: var(--home-ink-muted); font-size: var(--home-size-meta); }
.resolution-filters select { width: 100%; }
select option { background: #151824; color: #fff; }
button,input { white-space: normal; overflow-wrap: anywhere; cursor: pointer; }
input { min-width: 44px; min-height: 44px; max-width: 100%; width: 100%; padding: var(--home-space-2) var(--home-space-3); border: 1px solid var(--home-ink-line); border-radius: 6px; background: transparent; color: var(--home-ink-strong); font: inherit; }
input::placeholder { color: var(--home-ink-muted); }
button:disabled { color: var(--home-ink-muted); cursor: default; }
.activity-explorer { display: grid; gap: var(--home-space-3); margin-block: var(--home-space-4); }
.activity-sources { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--home-space-3); }
.activity-sources button { display: grid; gap: var(--home-space-2); text-align: left; min-width: 0; padding: var(--home-space-4); }
.activity-sources strong { font-size: var(--home-size-body); font-weight: 500; }
.activity-sources small { color: var(--home-ink-muted); font-size: var(--home-size-meta); line-height: var(--home-leading-body); }
.activity-months { display: flex; flex-wrap: wrap; gap: var(--home-space-2); }
.activity-explorer button[aria-pressed='true'] { border-color: var(--home-accent-focus); box-shadow: inset 3px 0 var(--home-accent-focus); }
.activity-month-heading { margin: var(--home-space-5) 0 var(--home-space-2); color: var(--home-ink-strong); font-family: var(--home-font-mono); }
.activity-month-heading span { margin-left: var(--home-space-2); color: var(--home-ink-muted); font-family: var(--home-font-body); font-size: var(--home-size-meta); }
@media (max-width: 540px) { .activity-sources { grid-template-columns: minmax(0, 1fr); } }
.activity-list { list-style: none; margin: var(--home-space-4) 0 0; padding: 0; }
.activity-list li { min-width: 0; }
.activity-card { padding: var(--home-space-4) 0; border-top: 1px solid var(--home-ink-line); }
.activity-meta { display: flex; flex-wrap: wrap; gap: var(--home-space-1) var(--home-space-3); }
time { font-family: var(--home-font-mono); font-variant-numeric: tabular-nums; }
.activity-link { display: flex; align-items: center; flex-wrap: wrap; gap: var(--home-space-1) var(--home-space-3); min-width: 44px; min-height: 44px; border-radius: 4px; color: var(--home-ink-strong); }
h3 { margin: 0; min-width: 0; font-size: var(--home-size-body); font-weight: 500; line-height: var(--home-leading-body); }
.activity-excerpt { margin: var(--home-space-1) 0 0; white-space: pre-wrap; font-size: var(--home-size-meta); line-height: var(--home-leading-body); }
:is(select,input,button,.activity-link):focus-visible { outline: 2px solid var(--home-accent-focus); outline-offset: 3px; }
button:not(:disabled):active,.activity-link:active { color: var(--home-accent-soft); }
@media (hover: hover) and (pointer: fine) {
  button:not(:disabled):hover,.activity-link:hover { color: var(--home-accent-soft); }
}
@media print {
  .activity-wall { color: #000; text-shadow: none; }
  .activity-wall :is(p,span,time,a,h3) { color: inherit; }
  .activity-filters { display: none; }
  .activity-explorer { display: none; }
  .activity-card { break-inside: avoid; border-color: #999; }
}
</style>
