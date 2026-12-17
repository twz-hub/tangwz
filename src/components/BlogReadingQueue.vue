<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { PostSummary } from '@/lib/api'
import { readReadingMemory, refreshReadingMemoryExport, READING_MEMORY_KEY } from '@/lib/blog-reading-memory'
import {
  decodeQueue, encodeQueue, encodeQueueTagStatistics, encodeQueueTagStatisticsCsv, encodeQueueTagStatisticsMarkdown, encodeQueueTagStatisticsCounts,
  planQueueImport, queueItem, queueKey, queueLimit, queueStore, reminderKey,
  filterQueueItems, planQueueTagBatch, queueTagFilterKey, queueTagLength, queueTagLimit, queueTags, queueTagStatistics,
  emptyQueueTagStatisticsFilter, filterQueueTagStatistics, applyQueueBatchMove, planQueueBatchMove,
  emptyQueueFilterRefinement, refineQueueItems, encodeQueueFilterProfile, decodeQueueFilterProfile,
  missingQueueFilterKeys, filterQueueByProfile, queueFilterShareLimit, type QueueFilterProfile,
  type QueueBatchDestination, type QueueBatchMovePlan,
  type QueueItem, type QueueMergePolicy, type QueueTagMatch,
} from '@/lib/blog-reading-queue'

import {
  appendQueueTagSnapshot, captureQueueTagSnapshot, compareQueueTagSnapshots, encodeQueueTagTrend, encodeQueueTagTrendCsv,
  applyQueueTagSnapshotRemoval, encodeQueueTagSnapshotSeries, planQueueTagSnapshotRemoval,
  queueTagSnapshotLimit, emptyQueueTagSnapshotFilter, filterQueueTagSnapshots, summarizeQueueTagComparison,
  queueTagObservationStatistics, queueTagSnapshotSteps, appendQueueTagExportRequest, queueTagExportHistoryLimit,
  applyQueueTagComparison, planQueueTagComparison, emptyQueueTagExportFilter, filterQueueTagExportRequests,
  summarizeQueueTagExportRequests, encodeQueueTagExportRequests, queueTagTrendExportLimit,
  planQueueTagSelectedExport, currentQueueTagSelectedExport, type QueueTagSelectedExportPlan,
  emptyQueueTagTrendFilter, filterQueueTagTrendRows, summarizeQueueTagTrendRows, encodeQueueTagTrendCountSummary,
  emptyQueueTagIntervalFilter, filterQueueTagIntervals, groupQueueTagExportRequests, type QueueTagIntervalDirection,
  type QueueTagSnapshot, type QueueTagSnapshotRemoval, type QueueTagExportRecord, type QueueTagExportRequest,
} from '@/lib/blog-queue-tag-trends'

const props = defineProps<{ posts: PostSummary[]; results: PostSummary[]; saved: ReadonlySet<string> }>()
const ReadingMemoryTools = defineAsyncComponent(() => import('@/components/BlogReadingMemoryTools.vue'))
const progressToolsOpen = ref(false)
const initial = queueStore.read()
const queue = shallowRef(initial.items)
const temporary = ref(initial.sessionOnly)
const status = ref('')
const savedOnly = ref(false)
const limit = ref(8)
const queued = computed(() => new Map(queue.value.map(row => [row.slug, row])))
const available = computed(() => props.results.filter(row => !queued.value.has(row.slug) && (!savedOnly.value || props.saved.has(row.slug))))
watch([() => props.results, savedOnly], () => { limit.value = 8 })
const progressRevision = ref(0)
const progress = computed(() => {
  progressRevision.value
  return queue.value.map((row, index) => ({ ...row, position: index + 1, ...readReadingMemory(row.slug) }))
})
function refreshProgress(): void { progressRevision.value++ }
const target = (slug: string) => ({ name: 'blog-post', params: { slug } })

// Prefix user labels so even a tag named 未标记 has a group of its own.
const group = ref('')
const groups = computed(() => {
  const result = new Map<string, typeof progress.value>()
  for (const item of progress.value) {
    for (const label of item.tags?.map(tag => `#${tag}`) ?? ['未标记']) {
      const rows = result.get(label) ?? []
      rows.push(item)
      result.set(label, rows)
    }
  }
  return result
})
const visible = computed(() => groups.value.get(group.value) ?? progress.value)
watch(groups, () => { if (group.value && !groups.value.has(group.value)) group.value = '' })

const selectedTags = ref<string[]>([])
const tagMatch = ref<QueueTagMatch>('any')
const queueTitleQuery = ref('')
const queueRefinement = ref(emptyQueueFilterRefinement())
const tagFilters = computed(() => {
  const counts = new Map<string, number>()
  for (const item of progress.value) {
    const keys = item.tags?.length ? item.tags.map(queueTagFilterKey) : ['未标记']
    for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts].map(([key, count]) => ({ key, count }))
})
const queueExcludedFilters = computed(() => tagFilters.value)
const filtered = computed(() => refineQueueItems(
  filterQueueItems(visible.value, selectedTags.value, tagMatch.value, queueTitleQuery.value), queue.value, queueRefinement.value))
const queueFiltersActive = computed(() => !!group.value || selectedTags.value.length > 0 || !!queueTitleQuery.value.trim() ||
  queueRefinement.value.excluded.length > 0 || queueRefinement.value.from !== 1 || queueRefinement.value.to !== queueLimit)
const queueFilterShare = ref('')
const queueFilterNotice = ref('')
const queueFilterCopying = ref(false)
const queueFilterRevision = ref(0)
let queueFilterPendingPayload = ''
const queueFilterProfile = computed<QueueFilterProfile>(() => ({ group: group.value, tags: [...selectedTags.value],
  match: tagMatch.value, query: queueTitleQuery.value,
  refinement: { excluded: [...queueRefinement.value.excluded], from: queueRefinement.value.from, to: queueRefinement.value.to } }))
watch([group, selectedTags, tagMatch, queueTitleQuery, queueRefinement, queue], () => {
  const hadShare = !!(queueFilterShare.value || queueFilterPendingPayload)
  queueFilterRevision.value++
  queueFilterCopying.value = false
  queueFilterPendingPayload = ''
  queueFilterShare.value = ''
  queueFilterNotice.value = hadShare ? '清单或筛选条件变化，旧分享预览已清除。' : ''
  if (queueFilterIncoming.value) clearQueueFilterImport('本机清单或筛选已变化，接收预览已作废；请重新检查。')
}, { deep: true, flush: 'sync' })
function prepareQueueFilterShare(): void {
  queueFilterRevision.value++
  queueFilterCopying.value = false
  queueFilterPendingPayload = ''
  queueFilterShare.value = ''
  try {
    queueFilterShare.value = encodeQueueFilterProfile(queueFilterProfile.value)
    queueFilterPendingPayload = queueFilterShare.value
    queueFilterNotice.value = '预览包含个人标签、分组和标题查询；确认复制前不会访问剪贴板。收件人须有对应标签才能完整应用。'
  } catch { queueFilterNotice.value = '筛选条件无效，未生成分享。' }
}
const copyQueueFilterShare = computed(() => {
  const payload = queueFilterShare.value
  const revision = queueFilterRevision.value
  return async (): Promise<void> => {
    if (!payload || payload !== queueFilterShare.value || payload !== queueFilterPendingPayload ||
      revision !== queueFilterRevision.value || disposed || queueFilterCopying.value) return
    queueFilterPendingPayload = ''
    queueFilterCopying.value = true
    try {
      await navigator.clipboard.writeText(payload)
      if (!disposed && revision === queueFilterRevision.value && payload === queueFilterShare.value)
        queueFilterNotice.value = '浏览器已确认复制当前清单筛选。'
    } catch {
      if (!disposed && revision === queueFilterRevision.value) queueFilterNotice.value = '无法使用剪贴板；可从只读文本框手动复制筛选 JSON。'
    } finally { if (!disposed && revision === queueFilterRevision.value) queueFilterCopying.value = false }
  }
})
function clearQueueFilterShare(message = '已清除本页分享显示；无法撤回此前复制的数据。'): void {
  queueFilterRevision.value++
  queueFilterCopying.value = false
  queueFilterPendingPayload = ''
  queueFilterShare.value = ''
  queueFilterNotice.value = message
}
function dismissQueueFilterShare(): void { clearQueueFilterShare() }
function cancelQueueFilterImport(): void { clearQueueFilterImport() }
function cancelQueueFilterImportPreview(): void { clearQueueFilterImport('已取消接收预览。') }
function queueFilterSharingToggle(event: Event): void {
  if ((event.currentTarget as HTMLDetailsElement).open) return
  clearQueueFilterShare('分享面板已收起；此前复制的数据无法撤回。')
  clearQueueFilterImport('分享面板已收起，接收预览已清除。')
}
function queueFilterDownload(event: Event): void {
  if (event.defaultPrevented || disposed || !queueFilterShare.value) event.preventDefault()
}
const queueFilterIncoming = ref<QueueFilterProfile>()
const queueFilterImportNotice = ref('')
const queueFilterReceiveBusy = ref(false)
let queueFilterImportGeneration = 0
function clearQueueFilterImport(message = ''): void {
  queueFilterImportGeneration++
  queueFilterIncoming.value = undefined
  queueFilterImportNotice.value = message
  queueFilterReceiveBusy.value = false
}
watch([group, selectedTags, tagMatch, queueTitleQuery, queueRefinement, queue], () => {
  if (queueFilterIncoming.value) clearQueueFilterImport('本机清单或筛选已变化，接收预览已作废；请重新检查。')
}, { deep: true, flush: 'sync' })
async function readQueueFilterFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  clearQueueFilterImport()
  if (!file) return
  const generation = queueFilterImportGeneration
  queueFilterReceiveBusy.value = true
  try {
    if (file.size > queueFilterShareLimit) throw new Error('size')
    const profile = decodeQueueFilterProfile(await file.text())
    if (generation !== queueFilterImportGeneration || disposed) return
    queueFilterIncoming.value = profile
    const missing = missingQueueFilterKeys(queue.value, profile)
    queueFilterImportNotice.value = missing.length ? `此清单缺少标签：${missing.join('、')}。不会移除未知标签后扩大筛选。` : '筛选文件已解析；检查预览后再确认应用。'
  } catch {
    if (generation === queueFilterImportGeneration) queueFilterImportNotice.value = '无法读取筛选文件；仅接受本站导出的有界 JSON。'
  } finally { if (generation === queueFilterImportGeneration) queueFilterReceiveBusy.value = false }
}
function applyQueueFilterImport(): void {
  const profile = queueFilterIncoming.value
  if (!profile || missingQueueFilterKeys(queue.value, profile).length || queueFilterReceiveBusy.value) return
  group.value = profile.group
  selectedTags.value = [...profile.tags]
  tagMatch.value = profile.match
  queueTitleQuery.value = profile.query
  queueRefinement.value = { excluded: [...profile.refinement.excluded], from: profile.refinement.from, to: profile.refinement.to }
  clearQueueFilterImport('已将筛选仅应用于当前页面；未保存、自动收藏或传输文章。')
}
const queueFilterImportedMatches = computed(() => queueFilterIncoming.value ? filterQueueByProfile(queue.value, queueFilterIncoming.value) : [])
const tagStatistics = computed(() => queueTagStatistics(queue.value, filtered.value))
const statisticsScope = ref<'queue' | 'filtered'>('queue')
const statisticsFilter = ref(emptyQueueTagStatisticsFilter())
const statisticsFilterMax = ref(queueLimit)
const trendFilter = ref(emptyQueueTagTrendFilter())
const statisticsRows = computed(() => filterQueueTagStatistics(tagStatistics.value, statisticsScope.value,
  { ...statisticsFilter.value, maxCount: Math.max(0, Math.min(queueLimit, statisticsFilterMax.value || 0)) }))
const statisticsFilterNotice = computed(() => statisticsFilter.value.query || statisticsFilter.value.minCount || statisticsFilterMax.value !== queueLimit || statisticsFilter.value.presence !== 'all'
  ? '行级筛选只作用于统计标签，不改变清单、文章筛选或手动快照。' : '')
const statisticsFormat = ref<'json' | 'csv' | 'markdown'>('json')
const statisticsNotice = ref('')
const statisticsCountShare = ref('')
const statisticsCountNotice = ref('')
const statisticsCountCopying = ref(false)
const statisticsCountRevision = ref(0)
let statisticsCountPending = ''
function clearStatisticsCountShare(): void {
  statisticsCountRevision.value++
  statisticsCountShare.value = ''
  statisticsCountPending = ''
  statisticsCountCopying.value = false
  statisticsCountNotice.value = '已清除本页统计计数显示；无法撤回此前复制的数据。'
}
watch([queue, filtered, statisticsScope, statisticsFilter, statisticsFilterMax], () => {
  const hadPreview = !!statisticsCountShare.value
  clearStatisticsCountShare()
  statisticsCountNotice.value = hadPreview ? '清单或统计条件已变化，旧计数预览与复制回执已失效。' : ''
}, { deep: true, flush: 'sync' })
function prepareStatisticsCountShare(): void {
  clearStatisticsCountShare()
  try {
    statisticsCountShare.value = encodeQueueTagStatisticsCounts(tagStatistics.value, statisticsScope.value, statisticsRows.value)
    statisticsCountPending = statisticsCountShare.value
    statisticsCountNotice.value = '只含清单与当前显示行的数值，不含标签、查询、文章、时点或阅读记录；尚未访问剪贴板。'
  } catch { statisticsCountNotice.value = '统计计数无效，未生成分享。' }
}
const copyStatisticsCountShare = computed(() => {
  const payload = statisticsCountShare.value
  const revision = statisticsCountRevision.value
  return async (): Promise<void> => {
    if (disposed || !payload || revision !== statisticsCountRevision.value || payload !== statisticsCountShare.value ||
      payload !== statisticsCountPending || statisticsCountCopying.value) return
    statisticsCountPending = ''
    statisticsCountCopying.value = true
    try {
      await navigator.clipboard.writeText(payload)
      if (!disposed && revision === statisticsCountRevision.value && payload === statisticsCountShare.value)
        statisticsCountNotice.value = '浏览器已确认复制当前统计计数；不代表已分享给他人。'
    } catch {
      if (!disposed && revision === statisticsCountRevision.value) statisticsCountNotice.value = '剪贴板不可用；可从只读框手动复制计数 JSON。'
    } finally {
      if (!disposed && revision === statisticsCountRevision.value) statisticsCountCopying.value = false
    }
  }
})
function statisticsCountToggle(event: Event): void {
  if (!(event.currentTarget as HTMLDetailsElement).open) clearStatisticsCountShare()
}
function statisticsPanelToggle(event: Event): void {
  if (!(event.currentTarget as HTMLDetailsElement).open) clearStatisticsCountShare()
}
function trendPanelToggle(event: Event): void {
  if (!(event.currentTarget as HTMLDetailsElement).open) {
    clearTrendCountShare()
    clearExportSelection()
  }
}
const tagSnapshots = shallowRef<QueueTagSnapshot[]>([])
const trendFrom = ref(0)
const trendTo = ref(0)
const trendChangedOnly = ref(false)
const trendTag = ref('')
const trendNotice = ref('')
const snapshotFilter = ref(emptyQueueTagSnapshotFilter())
const filteredSnapshots = computed(() => filterQueueTagSnapshots(tagSnapshots.value, snapshotFilter.value))
const snapshotFilterTagOptions = computed(() => [...new Set(tagSnapshots.value.flatMap(snapshot => snapshot.rows.map(row => row.tag)))].sort((a, b) => a.localeCompare(b, 'zh-CN')))
const snapshotFilterNotice = ref('')
const intervalFilter = ref(emptyQueueTagIntervalFilter())
const visibleIntervals = computed(() => filterQueueTagIntervals(tagSnapshots.value, intervalFilter.value))
const intervalSummary = computed(() => visibleIntervals.value.reduce((summary, row) => {
  summary[row.direction]++
  summary.totalDelta += row.delta
  summary.intervals++
  return summary
}, { increase: 0, decrease: 0, unchanged: 0, intervals: 0, totalDelta: 0 } as Record<QueueTagIntervalDirection, number> & { intervals: number; totalDelta: number }))
const exportHistory = shallowRef<QueueTagExportRecord[]>([])
const exportHistoryFilter = ref(emptyQueueTagExportFilter())
const exportHistoryFormat = ref<'json' | 'csv' | 'markdown'>('json')
const exportHistoryRows = computed(() => filterQueueTagExportRequests(exportHistory.value, exportHistoryFilter.value))
const exportHistorySummary = computed(() => summarizeQueueTagExportRequests(exportHistoryRows.value))
const exportHistoryGroups = computed(() => groupQueueTagExportRequests(exportHistoryRows.value))
const exportHistoryPayload = computed(() => {
  try { return encodeQueueTagExportRequests(exportHistory.value, exportHistoryFilter.value, exportHistoryFormat.value) }
  catch { return '' }
})
const exportHistoryDownload = computed(() => exportHistoryFormat.value === 'json'
  ? `data:application/json;charset=utf-8,${encodeURIComponent(exportHistoryPayload.value)}`
  : exportHistoryFormat.value === 'csv'
    ? `data:text/csv;charset=utf-8,${encodeURIComponent(`﻿${exportHistoryPayload.value}`)}`
    : `data:text/markdown;charset=utf-8,${encodeURIComponent(exportHistoryPayload.value)}`)
const exportHistoryFilename = computed(() => `tangwz-reading-queue-export-requests.${exportHistoryFormat.value === 'markdown' ? 'md' : exportHistoryFormat.value}`)
function exportHistoryClick(event: Event): void {
  const anchor = event.currentTarget as HTMLAnchorElement | null
  if (event.defaultPrevented) return
  if (disposed || !exportHistoryPayload.value || !anchor ||
    anchor.getAttribute('href') !== exportHistoryDownload.value || anchor.getAttribute('download') !== exportHistoryFilename.value) {
    event.preventDefault()
    return
  }
  // Meta-export intentionally does not append another export request.
}
function setExportHistoryFormat(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'json' || value === 'csv' || value === 'markdown') exportHistoryFormat.value = value
}
const exportSelection = ref<number[]>([])
const selectedExportPreview = shallowRef<QueueTagSelectedExportPlan>()
const selectedExportNotice = ref('')
function clearSelectedExport(): void {
  selectedExportPreview.value = undefined
  selectedExportNotice.value = ''
}
watch([exportHistory, exportHistoryFilter], () => {
  const hadPreview = !!selectedExportPreview.value
  clearSelectedExport()
  exportSelection.value = []
  if (hadPreview) selectedExportNotice.value = '保留记录或筛选已变化，旧选集与下载预览已作废。'
}, { deep: true, flush: 'sync' })
watch([exportSelection, exportHistoryFormat], () => {
  if (!selectedExportPreview.value) return
  clearSelectedExport()
  selectedExportNotice.value = '选集或格式已变化，旧下载预览已作废；请重新预检。'
}, { deep: true, flush: 'sync' })
function toggleExportSelection(id: number, checked: boolean): void {
  if (!exportHistoryRows.value.some(row => row.id === id)) return
  exportSelection.value = checked ? [...new Set([...exportSelection.value, id])] : exportSelection.value.filter(value => value !== id)
}
function selectVisibleExportRequests(): void { exportSelection.value = exportHistoryRows.value.map(row => row.id) }
function clearExportSelection(): void { exportSelection.value = []; clearSelectedExport() }
function previewSelectedExport(): void {
  selectedExportPreview.value = planQueueTagSelectedExport(exportHistory.value, exportHistoryFilter.value,
    exportSelection.value, exportHistoryFormat.value) ?? undefined
  selectedExportNotice.value = selectedExportPreview.value ? '预检已生成；只有下方当前选集链接可发起下载，历史自身不会新增发起记录。'
    : '请选择仍在当前筛选中保留的记录；空选集或无效记录不会扩大到全部。'
}
const selectedExportHref = computed(() => !selectedExportPreview.value ? '' : selectedExportPreview.value.format === 'json'
  ? `data:application/json;charset=utf-8,${encodeURIComponent(selectedExportPreview.value.payload)}`
  : selectedExportPreview.value.format === 'csv'
    ? `data:text/csv;charset=utf-8,${encodeURIComponent(`﻿${selectedExportPreview.value.payload}`)}`
    : `data:text/markdown;charset=utf-8,${encodeURIComponent(selectedExportPreview.value.payload)}`)
const selectedExportFilename = computed(() => `tangwz-reading-queue-selected-requests.${selectedExportPreview.value?.format === 'markdown' ? 'md' : selectedExportPreview.value?.format ?? 'json'}`)
const selectedExportHandler = computed(() => {
  const plan = selectedExportPreview.value
  const href = selectedExportHref.value
  const filename = selectedExportFilename.value
  return (event: Event): void => {
    const anchor = event.currentTarget as HTMLAnchorElement | null
    if (event.defaultPrevented) return
    if (disposed || !plan || plan !== selectedExportPreview.value || !anchor ||
      anchor.getAttribute('href') !== href || anchor.getAttribute('download') !== filename ||
      !currentQueueTagSelectedExport(exportHistory.value, exportHistoryFilter.value, exportSelection.value,
        exportHistoryFormat.value, plan)) { event.preventDefault(); return }
    selectedExportNotice.value = '已允许发起当前选集下载；不能据此确认文件已保存。未新增递归历史。'
  }
})
function selectedExportToggle(event: Event): void {
  if (!(event.currentTarget as HTMLDetailsElement).open) clearExportSelection()
}
let disposed = false
function recordExport(request: QueueTagExportRequest): void {
  if (disposed) return
  try { exportHistory.value = appendQueueTagExportRequest(exportHistory.value, request) } catch { /* stale or invalid link: no history entry */ }
  exportHistoryFilter.value = emptyQueueTagExportFilter()
}
function makeSeriesExportHandler(payload: string, href: string, filename: string, scope: 'all' | 'tag', format: 'json' | 'csv', observations: number, rows: number) {
  return (event?: Event): void => {
    const anchor = event?.currentTarget as HTMLAnchorElement | null | undefined
    if ((event && (!anchor || anchor.getAttribute('href') !== href || anchor.getAttribute('download') !== filename)) ||
      event?.defaultPrevented || disposed || !payload || payload !== snapshotSeriesExport.value || scope !== snapshotSeriesScope.value || format !== trendFormat.value) return
    recordExport({ at: Date.now(), kind: 'series', scope, format, observations, rows, characters: payload.length })
  }
}
function makeStatisticsExportHandler(payload: string, href: string, filename: string, scope: 'queue' | 'filtered', format: 'json' | 'csv' | 'markdown', rows: number,
  filtersAtCapture: string) {
  return (event?: Event): void => {
    const anchor = event?.currentTarget as HTMLAnchorElement | null | undefined
    if ((event && (!anchor || anchor.getAttribute('href') !== href || anchor.getAttribute('download') !== filename)) ||
      event?.defaultPrevented || disposed || !payload || payload !== statisticsPayload.value || scope !== statisticsScope.value || format !== statisticsFormat.value ||
      filtersAtCapture !== JSON.stringify([statisticsFilter.value, statisticsFilterMax.value])) return
    recordExport({ at: Date.now(), kind: 'statistics', scope, format, observations: 1, rows, characters: payload.length })
  }
}
function makeTrendExportHandler(payload: string, href: string, filename: string, scope: 'all' | 'changed', format: 'json' | 'csv', rows: number) {
  const filterAtCapture = JSON.stringify(trendFilter.value)
  return (event?: Event): void => {
    const anchor = event?.currentTarget as HTMLAnchorElement | null | undefined
    if ((event && (!anchor || anchor.getAttribute('href') !== href || anchor.getAttribute('download') !== filename)) ||
      event?.defaultPrevented || disposed || !payload || payload !== trendExport.value || scope !== (trendChangedOnly.value ? 'changed' : 'all') || format !== trendFormat.value ||
      filterAtCapture !== JSON.stringify(trendFilter.value)) return
    recordExport({ at: Date.now(), kind: 'comparison', scope, format, observations: 2, rows, characters: payload.length })
  }
}
const trendTagOptions = computed(() => [...new Set(tagSnapshots.value.flatMap(snapshot => snapshot.rows.map(row => row.tag)))].sort((a, b) => a.localeCompare(b, 'zh-CN')))
const trendTagSeries = computed(() => {
  const tag = trendTag.value
  if (!tag) return []
  return tagSnapshots.value.map((snapshot, index) => {
    const count = snapshot.rows.find(row => row.tag === tag)?.count ?? 0
    const previous = index ? tagSnapshots.value[index - 1]!.rows.find(row => row.tag === tag)?.count ?? 0 : null
    return { index: index + 1, at: snapshot.at, count, delta: previous === null ? null : count - previous }
  })
})
const trendSteps = computed(() => queueTagSnapshotSteps(tagSnapshots.value))
const trend = computed(() => {
  const before = tagSnapshots.value.find(row => row.at === trendFrom.value)
  const after = tagSnapshots.value.find(row => row.at === trendTo.value)
  return before && after ? compareQueueTagSnapshots(before, after) : null
})
const trendRows = computed(() => trend.value ? filterQueueTagTrendRows(trend.value.rows, trendChangedOnly.value, trendFilter.value) : [])
const displayedTrendSummary = computed(() => summarizeQueueTagTrendRows(trendRows.value))
const trendSummary = computed(() => trend.value ? summarizeQueueTagComparison(
  tagSnapshots.value.find(row => row.at === trendFrom.value)!, tagSnapshots.value.find(row => row.at === trendTo.value)!) : null)
const selectedTagObservation = computed(() => trendTag.value ? queueTagObservationStatistics(tagSnapshots.value, trendTag.value) : null)
const trendFormat = ref<'json' | 'csv'>('json')
const snapshotSeriesScope = ref<'all' | 'tag'>('all')
const snapshotSeriesExport = computed(() => {
  if (!tagSnapshots.value.length || (snapshotSeriesScope.value === 'tag' && !trendTag.value)) return ''
  try { return encodeQueueTagSnapshotSeries(tagSnapshots.value, trendFormat.value, snapshotSeriesScope.value === 'tag' ? trendTag.value : '') } catch { return '' }
})
const snapshotSeriesDownload = computed(() => trendFormat.value === 'json'
  ? `data:application/json;charset=utf-8,${encodeURIComponent(snapshotSeriesExport.value)}`
  : `data:text/csv;charset=utf-8,${encodeURIComponent(`﻿${snapshotSeriesExport.value}`)}`)
const snapshotSeriesFilename = computed(() => `tangwz-reading-queue-tag-series-${snapshotSeriesScope.value}.${trendFormat.value}`)
const snapshotSeriesDownloadHandler = computed(() => makeSeriesExportHandler(snapshotSeriesExport.value, snapshotSeriesDownload.value, snapshotSeriesFilename.value, snapshotSeriesScope.value, trendFormat.value, tagSnapshots.value.length,
  tagSnapshots.value.reduce((sum, row) => sum + (snapshotSeriesScope.value === 'tag' ? 1 : row.rows.length), 0)))
function setSnapshotSeriesScope(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'all' || value === 'tag') snapshotSeriesScope.value = value
}
const snapshotSelection = ref<number[]>([])
const comparisonSelection = ref<number[]>([])
const comparisonPreview = shallowRef<ReturnType<typeof planQueueTagComparison>>()
const comparisonNotice = ref('')
const snapshotRemovalPreview = shallowRef<QueueTagSnapshotRemoval>()
watch([trendFrom, trendTo, trendChangedOnly, trendTag, snapshotFilter, trendFilter], () => { snapshotRemovalPreview.value = undefined; comparisonPreview.value = undefined }, { deep: true, flush: 'sync' })
watch(comparisonSelection, () => { comparisonPreview.value = undefined }, { deep: true, flush: 'sync' })
watch(snapshotFilter, () => {
  snapshotRemovalPreview.value = undefined
  comparisonPreview.value = undefined
  const present = new Set(filteredSnapshots.value.map(snapshot => snapshot.at))
  snapshotSelection.value = snapshotSelection.value.filter(at => present.has(at))
  comparisonSelection.value = comparisonSelection.value.filter(at => present.has(at))
  if (present.size === filteredSnapshots.value.length && (present.has(trendFrom.value) && present.has(trendTo.value))) snapshotFilterNotice.value = ''
  else snapshotFilterNotice.value = '当前筛选隐藏了比较时点；原始快照与导出范围未变。'
}, { deep: true, flush: 'sync' })
watch(tagSnapshots, rows => {
  snapshotSelection.value = snapshotSelection.value.filter(at => rows.some(row => row.at === at))
  comparisonSelection.value = comparisonSelection.value.filter(at => rows.some(row => row.at === at))
  comparisonPreview.value = undefined
}, { flush: 'sync' })
const snapshotRemovalNotice = ref('')
const confirmCurrentSnapshotRemoval = computed(() => {
  const plan = snapshotRemovalPreview.value
  return () => confirmSnapshotRemoval(plan)
})
function toggleSnapshotRemoval(at: number, checked: boolean): void {
  snapshotSelection.value = checked ? [...new Set([...snapshotSelection.value, at])] : snapshotSelection.value.filter(value => value !== at)
  snapshotRemovalPreview.value = undefined
}
function clearSnapshotSelection(): void { snapshotSelection.value = []; snapshotRemovalPreview.value = undefined }
function toggleComparisonSelection(at: number, checked: boolean): void {
  comparisonSelection.value = checked ? [...new Set([...comparisonSelection.value, at])] : comparisonSelection.value.filter(value => value !== at)
  comparisonPreview.value = undefined
}
function previewSnapshotComparison(): void {
  comparisonPreview.value = planQueueTagComparison(tagSnapshots.value, comparisonSelection.value) ?? undefined
  comparisonNotice.value = comparisonPreview.value ? '预览将明确替换趋势比较端点；不会改变、重排或删除快照。' : '请选择两个不同且仍保留的手动快照。'
}
function cancelSnapshotComparison(): void { comparisonPreview.value = undefined; comparisonNotice.value = '已取消比较端点预览，原选择未变。' }
const confirmCurrentSnapshotComparison = computed(() => {
  const plan = comparisonPreview.value
  return () => confirmSnapshotComparison(plan)
})
function confirmSnapshotComparison(plan: typeof comparisonPreview.value): void {
  if (!plan || plan !== comparisonPreview.value) return
  const applied = applyQueueTagComparison(tagSnapshots.value, plan)
  if (!applied) { comparisonPreview.value = undefined; comparisonNotice.value = '快照已变化，旧比较预览失效。'; return }
  trendFrom.value = applied.from
  trendTo.value = applied.to
  comparisonSelection.value = []
  comparisonPreview.value = undefined
  comparisonNotice.value = '已确认比较时点；快照与序列导出未改。'
}
function previewSnapshotRemoval(): void {
  snapshotRemovalPreview.value = planQueueTagSnapshotRemoval(tagSnapshots.value, snapshotSelection.value) ?? undefined
  snapshotRemovalNotice.value = snapshotRemovalPreview.value ? '预览仅调整本面板手动快照，不触及阅读清单或标签。' : '所选快照已变化，请重新选择。'
}
function cancelSnapshotRemoval(): void { snapshotRemovalPreview.value = undefined; snapshotRemovalNotice.value = '已取消删除预览，快照未变。' }
function confirmSnapshotRemoval(plan: QueueTagSnapshotRemoval | undefined): void {
  if (!plan || plan !== snapshotRemovalPreview.value) return
  const remaining = applyQueueTagSnapshotRemoval(tagSnapshots.value, plan)
  if (!remaining) { snapshotRemovalPreview.value = undefined; snapshotRemovalNotice.value = '快照已变化，旧删除预览失效。'; return }
  tagSnapshots.value = remaining
  clearSnapshotSelection()
  trendFrom.value = remaining.length > 1 ? remaining[remaining.length - 2]!.at : (remaining[0]?.at ?? 0)
  trendTo.value = remaining.at(-1)?.at ?? 0
  if (trendTag.value && !remaining.some(row => row.rows.some(rowTag => rowTag.tag === trendTag.value))) trendTag.value = ''
  snapshotRemovalPreview.value = undefined
  snapshotRemovalNotice.value = `已从本面板移除 ${plan.removed.length} 个手动快照；阅读清单、标签及本机存储未变。`
  if (!remaining.length) {
    trendFrom.value = 0
    trendTo.value = 0
    trendTag.value = ''
  }
}
const trendCountShare = ref('')
const trendCountNotice = ref('')
const trendCountCopying = ref(false)
const trendCountRevision = ref(0)
let trendCountPendingPayload = ''
watch([trendRows, trendFrom, trendTo, trendChangedOnly, trendFilter], () => {
  const hadShare = !!(trendCountShare.value || trendCountPendingPayload)
  trendCountRevision.value++
  trendCountCopying.value = false
  trendCountPendingPayload = ''
  trendCountShare.value = ''
  trendCountNotice.value = hadShare ? '趋势比较或筛选已变化，旧分享预览与复制回执均已清除。' : ''
}, { deep: true, flush: 'sync' })
function prepareTrendCountShare(): void {
  trendCountShare.value = ''
  trendCountPendingPayload = ''
  trendCountNotice.value = ''
  trendCountRevision.value++
  trendCountCopying.value = false
  try {
    trendCountShare.value = encodeQueueTagTrendCountSummary(trendRows.value)
    trendCountPendingPayload = trendCountShare.value
    trendCountNotice.value = '预览只含当前筛选行的新增／消失／增减／未变化数量，不含标签名、查询文字、时点或快照明细。'
  } catch { trendCountNotice.value = '当前趋势行无效，未生成计数分享。' }
}
const copyTrendCountShare = computed(() => {
  const payload = trendCountShare.value
  const revision = trendCountRevision.value
  return async (): Promise<void> => {
    if (!payload || payload !== trendCountShare.value || payload !== trendCountPendingPayload ||
      revision !== trendCountRevision.value || disposed || trendCountCopying.value) return
    trendCountPendingPayload = ''
    trendCountCopying.value = true
    try {
      await navigator.clipboard.writeText(payload)
      if (disposed || revision !== trendCountRevision.value || payload !== trendCountShare.value) return
      trendCountNotice.value = '浏览器已确认复制当前趋势计数摘要。'
    } catch {
      if (!disposed && revision === trendCountRevision.value) trendCountNotice.value = '无法使用剪贴板；可从只读文本框手动复制趋势计数。'
    } finally {
      if (!disposed && revision === trendCountRevision.value) trendCountCopying.value = false
    }
  }
})
function clearTrendCountShare(): void {
  trendCountRevision.value++
  trendCountCopying.value = false
  trendCountPendingPayload = ''
  trendCountShare.value = ''
  trendCountNotice.value = '已清除本页趋势计数显示；无法撤回此前复制的数据。'
}
const trendExport = computed(() => {
  if (!trend.value) return ''
  const before = tagSnapshots.value.find(row => row.at === trendFrom.value)
  const after = tagSnapshots.value.find(row => row.at === trendTo.value)
  if (!before || !after) return ''
  try {
    return trendFormat.value === 'json' ? encodeQueueTagTrend(before, after, trendChangedOnly.value, trendFilter.value)
      : encodeQueueTagTrendCsv(before, after, trendChangedOnly.value, trendFilter.value)
  } catch { return '' }
})
const trendDownload = computed(() => trendFormat.value === 'json'
  ? `data:application/json;charset=utf-8,${encodeURIComponent(trendExport.value)}`
  : `data:text/csv;charset=utf-8,${encodeURIComponent(`﻿${trendExport.value}`)}`)
const trendFilename = computed(() => `tangwz-reading-queue-tag-trend-${trendFrom.value}-${trendTo.value}.${trendFormat.value}`)
const trendDownloadHandler = computed(() => makeTrendExportHandler(trendExport.value, trendDownload.value, trendFilename.value, trendChangedOnly.value ? 'changed' : 'all', trendFormat.value, trendRows.value.length))
function setTrendFormat(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'json' || value === 'csv') trendFormat.value = value
}
const signedCount = (value: number) => value > 0 ? `+${value}` : String(value)
function captureTagTrend(): void {
  snapshotRemovalPreview.value = undefined
  try {
    const next = captureQueueTagSnapshot(queue.value, Date.now())
    const history = appendQueueTagSnapshot(tagSnapshots.value, next)
    tagSnapshots.value = history
    clearSnapshotSelection()
    trendFrom.value = history.length > 1 ? history[history.length - 2]!.at : next.at
    trendTo.value = next.at
    if (trendTag.value && !history.some(snapshot => snapshot.rows.some(row => row.tag === trendTag.value))) trendTag.value = ''
    trendNotice.value = `已记录全清单汇总 ${history.length} / ${queueTagSnapshotLimit} 次；不受当前筛选影响，未写入本机存储。${history.length > 1 ? '可查看最近相邻区间或选择单标签轨迹。' : '再次手动记录后可比较区间。'}`
  } catch { trendNotice.value = '无法记录快照，请检查清单；同一时刻或时钟回拨时请稍后再试。' }
}
function previewClearTagTrends(): void {
  snapshotSelection.value = tagSnapshots.value.map(row => row.at)
  previewSnapshotRemoval()
}
const statisticsPayload = computed(() => {
  try {
    if (statisticsFormat.value === 'json') return encodeQueueTagStatistics(tagStatistics.value, statisticsScope.value, statisticsRows.value)
    if (statisticsFormat.value === 'csv') return encodeQueueTagStatisticsCsv(tagStatistics.value, statisticsScope.value, statisticsRows.value)
    return encodeQueueTagStatisticsMarkdown(tagStatistics.value, statisticsScope.value, statisticsRows.value)
  } catch { return '' }
})
const statisticsDownload = computed(() => statisticsFormat.value === 'json'
  ? `data:application/json;charset=utf-8,${encodeURIComponent(statisticsPayload.value)}`
  : statisticsFormat.value === 'csv'
    ? `data:text/csv;charset=utf-8,${encodeURIComponent(`﻿${statisticsPayload.value}`)}`
    : `data:text/markdown;charset=utf-8,${encodeURIComponent(statisticsPayload.value)}`)
const statisticsFilename = computed(() => `tangwz-reading-queue-tags-${statisticsScope.value}.${statisticsFormat.value === 'markdown' ? 'md' : statisticsFormat.value}`)
const statisticsDownloadHandler = computed(() => makeStatisticsExportHandler(statisticsPayload.value, statisticsDownload.value, statisticsFilename.value, statisticsScope.value, statisticsFormat.value, statisticsRows.value.length,
  JSON.stringify([statisticsFilter.value, statisticsFilterMax.value])))
function setStatisticsFormat(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'json' || value === 'csv' || value === 'markdown') statisticsFormat.value = value
}
watch([statisticsScope, statisticsFormat, statisticsFilter, statisticsFilterMax], () => { statisticsNotice.value = '' }, { deep: true })
watch(tagFilters, filters => {
  const present = new Set(filters.map(row => row.key))
  selectedTags.value = selectedTags.value.filter(key => present.has(key))
})
const batchSelection = ref(new Set<string>())
const batchMoveDestination = ref<QueueBatchDestination>('front')
const batchMoveAnchor = ref('')
const batchMovePreview = shallowRef<QueueBatchMovePlan>()
const batchMoveNotice = ref('')
const batchSelectedVisible = computed(() => new Set(filtered.value.map(item => item.slug)))
const effectiveBatchSelection = computed(() => new Set([...batchSelection.value].filter(slug => batchSelectedVisible.value.has(slug))))
const batchMoveAnchors = computed(() => queue.value.map((row, index) => ({ ...row, position: index + 1 }))
  .filter(row => !effectiveBatchSelection.value.has(row.slug)))
watch([batchMoveDestination, batchMoveAnchor, batchSelection], () => {
  if (batchMovePreview.value) batchMoveNotice.value = '排序目标或参照文章已变化，旧预览已失效。'
  batchMovePreview.value = undefined
}, { flush: 'sync' })
watch(batchMoveAnchors, anchors => {
  if (batchMoveAnchor.value && !anchors.some(row => row.slug === batchMoveAnchor.value)) batchMoveAnchor.value = ''
}, { flush: 'sync' })
watch(effectiveBatchSelection, () => {
  if (!batchMovePreview.value) return
  batchMovePreview.value = undefined
  batchMoveNotice.value = '当前筛选下的有效选择已变化，旧排序预览已失效。'
}, { flush: 'sync' })
function batchDestinationLabel(plan: QueueBatchMovePlan): string {
  if (plan.destination === 'front') return '置于队首'
  if (plan.destination === 'back') return '移至队尾'
  return `移至「${plan.anchorTitle}」${plan.destination === 'before' ? '之前' : '之后'}（参照文章原第 ${plan.anchorPosition} 位）`
}
watch([group, selectedTags, tagMatch, queueTitleQuery, queueRefinement], () => {
  if (batchMovePreview.value) batchMoveNotice.value = '筛选已变化，旧批量排序预览失效。'
  batchMovePreview.value = undefined
  clearBatch()
}, { deep: true, flush: 'sync' })
watch(batchSelection, () => {
  if (batchMovePreview.value) batchMoveNotice.value = '选择已变化，旧批量排序预览失效。'
  batchMovePreview.value = undefined
}, { deep: true, flush: 'sync' })
watch(queue, () => {
  if (batchMovePreview.value) batchMoveNotice.value = '清单已变化，旧批量排序预览失效。'
  batchMovePreview.value = undefined
  clearQueueFilterImport('清单已变化，旧筛选接收预览已取消。')
  clearQueueFilterShare()
  clearBatch()
  if (tagSnapshots.value.length > 1) trendNotice.value = '阅读清单已变化；历史快照仍是手动记录时的旧状态，可按需再记录一次。'
}, { flush: 'sync' })
const batchText = ref('')
const batchAction = ref<'add' | 'remove'>('add')
const batchPlan = computed(() => planQueueTagBatch(queue.value, effectiveBatchSelection.value, batchText.value, batchAction.value))
function toggleTag(key: string, checked: boolean): void {
  selectedTags.value = checked ? [...selectedTags.value, key] : selectedTags.value.filter(item => item !== key)
}
function toggleBatch(slug: string, checked: boolean): void {
  const next = new Set(batchSelection.value)
  if (checked) next.add(slug)
  else next.delete(slug)
  batchSelection.value = next
}
function setBatchDestination(destination: QueueBatchDestination): void {
  if (batchMoveDestination.value === destination) return
  const hadPreview = !!batchMovePreview.value
  batchMoveDestination.value = destination
  if (hadPreview) batchMoveNotice.value = '排序目标已变化，旧批量排序预览失效。'
  batchMovePreview.value = undefined
}
function selectFiltered(): void { batchSelection.value = new Set(filtered.value.map(item => item.slug)) }
function clearBatch(): void { batchSelection.value = new Set() }
function previewBatchMove(): void {
  batchMovePreview.value = undefined
  const anchored = batchMoveDestination.value === 'before' || batchMoveDestination.value === 'after'
  const plan = planQueueBatchMove(queue.value, [...effectiveBatchSelection.value], batchMoveDestination.value,
    anchored ? batchMoveAnchor.value : '')
  batchMovePreview.value = plan?.changed ? plan : undefined
  batchMoveNotice.value = !plan ? '请从当前显示结果选择有效文章；相对排序还需选择一篇未选的完整清单参照文章。' : plan.changed
    ? `预览将${batchDestinationLabel(plan)} ${plan.selectedCount} 篇；${plan.shiftedOthers} 篇未选文章位置将变化，但它们彼此相对顺序不变。筛选隐藏的文章也保留原相对顺序。`
    : '所选文章已在目标顺序，无需保存。'
}
function cancelBatchMove(): void {
  batchMovePreview.value = undefined
  batchMoveNotice.value = '已取消排序预览，清单未变。'
}
const confirmCurrentBatchMove = computed(() => {
  const plan = batchMovePreview.value
  return () => confirmBatchMove(plan)
})
function confirmBatchMove(plan: QueueBatchMovePlan | undefined): void {
  if (disposed || !plan || plan !== batchMovePreview.value) return
  const next = applyQueueBatchMove(queue.value, plan)
  if (!next) {
    batchMovePreview.value = undefined
    batchMoveNotice.value = '清单或选择已变化，旧排序预览失效；请重新预览。'
    return
  }
  if (!commit(next)) {
    batchMovePreview.value = undefined
    batchMoveNotice.value = '清单冲突或存储受限；未确认排序，请重新读取后再试。'
    return
  }
  batchMovePreview.value = undefined
  clearBatch()
  batchMoveNotice.value = temporary.value ? '排序仅在本次会话内更新，未保存到本机存储。' : '已确认排序并更新本机清单。'
}
function applyBatch(): void {
  const plan = batchPlan.value
  if (!plan.canApply || !effectiveBatchSelection.value.size) return
  if (commit(plan.items, true)) {
    clearBatch()
    batchText.value = ''
  }
}

const tagDraft = ref<{ slug: string; text: string; error: string }>()
function editTags(item: QueueItem): void {
  tagDraft.value = { slug: item.slug, text: item.tags?.join('、') ?? '', error: '' }
}
function updateTags(event: Event): void {
  if (!tagDraft.value) return
  tagDraft.value.text = (event.target as HTMLInputElement).value
  tagDraft.value.error = ''
}
function tagKey(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'Escape') tagDraft.value = undefined
  if (event.key === 'Enter') { event.preventDefault(); saveTags.value() }
}
function updateBatchText(event: Event): void { batchText.value = (event.target as HTMLInputElement).value }
function batchKey(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'Enter') { event.preventDefault(); applyBatch() }
}

const saveTags = computed(() => {
  const draft = tagDraft.value
  return () => {
    if (!draft || draft !== tagDraft.value || !queued.value.has(draft.slug)) return
    let tags: string[]
    try {
      tags = queueTags(draft.text.trim() ? draft.text.split(/[,，、]/u) : [])
    } catch {
      draft.error = `请填写最多 ${queueTagLimit} 个非空标签，每个不超过 ${queueTagLength} 个字，不能含控制字符。`
      return
    }
    commit(queue.value.map(row => row.slug === draft.slug ? { ...row, tags } : row))
  }
})

// Export a separate draft. A custom selection never picks up newly added articles implicitly.
const editingExport = ref(false)
const exportOrder = shallowRef<string[]>()
const outgoing = computed(() => exportOrder.value?.flatMap(slug => queued.value.get(slug) ?? []) ?? queue.value)
const exportSlugs = computed(() => outgoing.value.map(row => row.slug))
const download = computed(() => `data:application/json;charset=utf-8,${encodeURIComponent(encodeQueue(outgoing.value))}`)
watch(queue, () => { if (exportOrder.value) exportOrder.value = exportSlugs.value })
function selectExport(slug: string, checked: boolean): void {
  if (checked === exportSlugs.value.includes(slug)) return
  exportOrder.value = checked ? [...exportSlugs.value, slug] : exportSlugs.value.filter(id => id !== slug)
}

const pending = shallowRef<QueueItem[]>([])
const incomingSelection = ref(new Set<string>())
const policy = ref<QueueMergePolicy>('append')
const preview = computed(() => planQueueImport(queue.value, pending.value, incomingSelection.value, policy.value))
const confirmImport = computed(() => {
  const plan = preview.value
  return () => {
    if (plan.canApply && plan === preview.value) commit(plan.items)
  }
})
const readingFile = ref(false)
const importNotice = ref('')
let fileGeneration = 0

function selectIncoming(slug: string, checked: boolean): void {
  if (checked) incomingSelection.value.add(slug)
  else incomingSelection.value.delete(slug)
}
function setPolicy(next: QueueMergePolicy): void {
  policy.value = next
  if (next === 'append') for (const slug of queued.value.keys()) incomingSelection.value.delete(slug)
}
function cancelImport(): void {
  fileGeneration++
  readingFile.value = false
  importNotice.value = ''
  pending.value = []
  incomingSelection.value.clear()
  policy.value = 'append'
}
function commit(next: QueueItem[], batchTagSave = false): boolean {
  cancelImport()
  try {
    const result = queueStore.write(next)
    clearQueueFilterImport('清单已变化，旧筛选接收预览已取消。')
    clearQueueFilterShare('清单已变化，旧筛选分享预览已清除。')
    tagDraft.value = undefined
    temporary.value = result.sessionOnly
    queue.value = result.items
    status.value = result.conflict ? '其他页面已更改清单，已重新读取，请核对后重试。'
      : `${result.sessionOnly ? '仅本次会话' : '本机'}清单已更新，共 ${result.items.length} 篇。`
    return !result.conflict
  } catch {
    if (batchTagSave) status.value = '清单过大或标签不符合要求，批量标记未保存。请精简标签后重试。'
    else if (tagDraft.value) tagDraft.value.error = '清单过大或条目不符合要求，未保存。请精简标签后重试。'
    else status.value = '清单条目不符合要求，未保存。'
    return false
  }
}
function append(rows: PostSummary[]): void {
  const seen = new Set(queued.value.keys())
  const next = queue.value.slice()
  for (const row of rows) {
    if (seen.has(row.slug)) continue
    if (next.length === queueLimit) { status.value = '清单最多 30 篇，请先移除部分条目。'; return }
    seen.add(row.slug)
    // Article summaries have public tags of their own. Queue labels are personal.
    next.push(queueItem({ slug: row.slug, title: row.title }))
  }
  if (next.length !== queue.value.length) commit(next)
}
function reordered<T>(items: T[], index: number, to: number): T[] {
  if (!items[index] || !items[to] || to === index) return items
  const next = items.slice()
  next.splice(to, 0, ...next.splice(index, 1))
  return next
}
function move(index: number, to: number): void {
  const next = reordered(queue.value, index, to)
  if (next !== queue.value) commit(next)
}
async function readFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  cancelImport()
  if (!file) return
  status.value = ''
  const generation = fileGeneration
  readingFile.value = true
  try {
    if (file.size > 120_000) throw new Error('size')
    const raw = await file.text()
    if (generation !== fileGeneration) return
    pending.value = decodeQueue(raw)
    incomingSelection.value = new Set(pending.value.filter(item => !queued.value.has(item.slug)).map(item => item.slug))
    if (!pending.value.length) importNotice.value = '文件中的清单为空。'
  } catch {
    if (generation === fileGeneration) importNotice.value = '无法读取清单，请使用本站导出的清单 JSON（最多 30 篇、120,000 字节）。'
  } finally { if (generation === fileGeneration) readingFile.value = false }
}

// A manual checkpoint of public post timestamps, independent of any external reader.
const checkpoint = ref(0)
const reminderNotice = ref('')
function readCheckpoint(): void {
  try {
    const stamp = Number(window.localStorage.getItem(reminderKey))
    checkpoint.value = Number.isSafeInteger(stamp) && stamp > 0 && stamp <= Date.now() ? stamp : 0
  } catch { reminderNotice.value = '无法读取本机提醒。' }
}
readCheckpoint()
function stamp(post: PostSummary): number {
  return Math.max(post.created_at, post.updated_at || 0)
}
const latest = computed(() => props.posts.reduce((max, post) => {
  const value = stamp(post)
  return Number.isSafeInteger(value) && value <= Date.now() ? Math.max(value, max) : max
}, 0))
const updates = computed(() => checkpoint.value ? props.posts.filter(row => stamp(row) > checkpoint.value && stamp(row) <= latest.value) : [])
function acknowledge(enabled: boolean): void {
  try {
    if (enabled) {
      if (!latest.value) return
      const next = Math.max(latest.value, checkpoint.value)
      window.localStorage.setItem(reminderKey, String(next))
      checkpoint.value = next
    } else {
      window.localStorage.removeItem(reminderKey)
      checkpoint.value = 0
    }
    reminderNotice.value = ''
  } catch { reminderNotice.value = '本机存储受限，提醒未更改。' }
}

// Keep Markdown and its renderer off the queue's normal path, including when it is empty.
type Library = typeof import('@/lib/blog-offline-storage')
let library: Library | undefined
let revision = 0
let expiry: ReturnType<typeof setTimeout> | undefined
const indexing = ref(false)
const query = ref('')
const searchNotice = ref('')
const index = shallowRef<ReturnType<Library['indexBlogOfflineArticles']>>()
const matches = computed(() => {
  if (!index.value || !library || !query.value.trim() || query.value.length > 80 || /[\ud800-\udfff]/u.test(query.value)) return []
  const term = library.foldOfflineText(query.value.trim())
  return index.value.flatMap(row => {
    const offset = row.text.indexOf(term)
    if (offset < 0 || row.expiresAt <= Date.now()) return []
    return [{ slug: row.slug, title: row.title, before: row.text.slice(Math.max(0, offset - 36), offset),
      hit: term, after: row.text.slice(offset + term.length, offset + term.length + 48) }]
  })
})
function discardIndex(message = ''): void {
  revision++
  clearTimeout(expiry)
  indexing.value = false
  index.value = undefined
  searchNotice.value = message
}
function checkExpiry(): void {
  clearTimeout(expiry)
  if (!index.value?.length) return
  const delay = Math.min(...index.value.map(row => row.expiresAt)) - Date.now()
  if (delay <= 0) discardIndex('副本已到期，请重新建立索引。')
  else expiry = setTimeout(checkExpiry, Math.min(delay, 2_147_483_647))
}
async function buildIndex(): Promise<void> {
  discardIndex()
  const current = revision
  indexing.value = true
  try {
    const module = await import('@/lib/blog-offline-storage')
    if (revision !== current) return
    library = module
    index.value = module.indexBlogOfflineArticles(window.localStorage, window.location.origin)
    checkExpiry()
  } catch {
    if (revision === current) searchNotice.value = '离线库不可用或工具加载失败，请重试。'
  } finally { if (revision === current) indexing.value = false }
}
function storageChanged(event: StorageEvent): void {
  if (event.key === null || event.key === READING_MEMORY_KEY) {
    refreshReadingMemoryExport()
    refreshProgress()
  }
  if (event.key === null || event.key === reminderKey) readCheckpoint()
  if (event.key === null || event.key === queueKey) {
    status.value = readingFile.value || pending.value.length ? '清单有变化，已取消导入，请重新选择文件。'
      : tagDraft.value ? '清单有变化，已取消标签编辑，请核对后重试。' : ''
    tagDraft.value = undefined
    cancelImport()
    const result = queueStore.read()
    queue.value = result.items
    temporary.value = result.sessionOnly
    refreshProgress()
  }
  if ((index.value || indexing.value) && (event.key === null || !library || event.key === library.BLOG_OFFLINE_STORAGE_KEY)) {
    discardIndex('本机副本有变化，请重新建立索引。')
  }
}
onMounted(() => {
  window.addEventListener('storage', storageChanged)
  window.addEventListener('focus', checkExpiry)
})
onBeforeUnmount(() => {
  disposed = true
  batchMovePreview.value = undefined
  batchSelection.value = new Set()
  clearTrendCountShare()
  clearStatisticsCountShare()
  clearExportSelection()
  clearQueueFilterShare('阅读清单面板已关闭，分享预览已清除。')
  clearQueueFilterImport()
  tagSnapshots.value = []
  clearSnapshotSelection()
  comparisonSelection.value = []
  comparisonPreview.value = undefined
  exportHistoryFilter.value = emptyQueueTagExportFilter()
  trendTag.value = ''
  snapshotFilter.value = emptyQueueTagSnapshotFilter()
  exportHistory.value = []
  tagDraft.value = undefined
  cancelImport()
  discardIndex()
  window.removeEventListener('storage', storageChanged)
  window.removeEventListener('focus', checkExpiry)
})
</script>

<template>
  <div class="reading-tools">
    <section aria-label="本机阅读清单">
      <h2>阅读清单 · {{ queue.length }} / {{ queueLimit }}</h2>
      <p>点标题打开文章，有记录时可在文章页选择「继续上次阅读」。移除只影响清单，保留收藏、阅读进度与离线副本。</p>
      <p v-if="temporary" role="status">存储受限或数据异常，清单修改仅在本次页面会话中保留。</p>
      <p v-if="progress.some(item => item.sessionOnly)">阅读位置仅保留在当前会话。</p>
      <label v-if="queue.length">按清单标题查找
        <input type="search" maxlength="80" aria-label="按清单标题筛选" placeholder="仅查找本机清单标题" :value="queueTitleQuery" @input="queueTitleQuery = ($event.target as HTMLInputElement).value" />
      </label>
      <button v-if="queueFiltersActive" type="button" @click="queueTitleQuery = ''; selectedTags = []; group = ''; tagMatch = 'any'; queueRefinement = emptyQueueFilterRefinement()">重置清单筛选</button>
      <label v-if="queue.length">按清单标签浏览
        <select :value="group" @change="group = ($event.target as HTMLSelectElement).value">
          <option value="">全部（{{ queue.length }} 篇）</option>
          <option v-for="[label, rows] in groups" :key="label" :value="label">{{ label }}（{{ rows.length }} 篇）</option>
        </select>
      </label>
      <details v-if="queue.length" class="queue-filter-sharing" @toggle="queueFilterSharingToggle">
        <summary>分享 / 接收当前清单筛选（仅当前页面）</summary>
        <p>包只含个人标签、标题查询、分组和序号条件；查询文字及标签名会暴露给收件人。文件不含文章标题／标识或阅读记录，不上传、不保存为持久筛选方案，应用前检查本机标签兼容性。</p>
        <div class="actions">
          <button type="button" @click="prepareQueueFilterShare">生成筛选分享预览</button>
          <label>导入筛选 JSON<input type="file" accept=".filter.json,application/json" aria-label="导入阅读清单筛选 JSON" :disabled="queueFilterReceiveBusy" @change="readQueueFilterFile" @cancel="cancelQueueFilterImport" /></label>
          <button v-if="queueFilterIncoming" type="button" @click="cancelQueueFilterImportPreview">取消接收预览</button>
        </div>
        <label v-if="queueFilterShare">只读筛选 JSON<textarea readonly aria-label="当前阅读清单筛选分享 JSON" :value="queueFilterShare"></textarea></label>
        <div v-if="queueFilterShare" class="actions">
          <button type="button" :disabled="queueFilterCopying" v-bind="{ onClick: copyQueueFilterShare }">{{ queueFilterCopying ? '正在复制…' : '复制筛选条件' }}</button>
          <a :href="`data:application/json;charset=utf-8,${encodeURIComponent(queueFilterShare)}`" download="tangwz-reading-queue-filter.json" @click="queueFilterDownload">下载筛选条件 JSON</a>
          <button type="button" @click="dismissQueueFilterShare">清除分享显示</button>
        </div>
        <p v-if="queueFilterNotice" role="status">{{ queueFilterNotice }}</p>
        <template v-if="queueFilterIncoming">
          <p role="status">筛选预览：{{ queueFilterIncoming.group || '全部分组' }}，{{ queueFilterIncoming.tags.length ? queueFilterIncoming.tags.join('、') : '无包含标签' }}，{{ queueFilterIncoming.match === 'any' ? '任一标签' : '全部标签' }}，排除 {{ queueFilterIncoming.refinement.excluded.join('、') || '无' }}，标题查询 {{ queueFilterIncoming.query ? `“${queueFilterIncoming.query}”` : '空' }}；原始序号 {{ queueFilterIncoming.refinement.from }}–{{ queueFilterIncoming.refinement.to }}；本机将命中 {{ queueFilterImportedMatches.length }} / {{ queue.length }} 篇。{{ queueFilterImportNotice }}</p>
          <button type="button" :disabled="queueFilterReceiveBusy || missingQueueFilterKeys(queue, queueFilterIncoming).length > 0" @click="applyQueueFilterImport">确认仅本页应用筛选</button>
        </template>
        <p role="status">{{ queueFilterImportNotice }}</p>
      </details>
      <fieldset v-if="tagFilters.length" class="tag-filters">
        <legend>多标签筛选</legend>
        <div class="actions">
          <label v-for="filter in tagFilters" :key="filter.key" class="choice">
            <input type="checkbox" :checked="selectedTags.includes(filter.key)" :aria-label="`筛选清单标签：${filter.key}`"
              @change="toggleTag(filter.key, ($event.target as HTMLInputElement).checked)" />
            {{ filter.key }}（{{ filter.count }}）
          </label>
        </div>
        <div class="actions">
          <button type="button" :aria-pressed="tagMatch === 'any'" @click="tagMatch = 'any'">任一标签</button>
          <button type="button" :aria-pressed="tagMatch === 'all'" @click="tagMatch = 'all'">全部标签</button>
          <button type="button" :disabled="!selectedTags.length" @click="selectedTags = []">重置多标签</button>
        </div>
        <fieldset class="excluded-tag-filters">
          <legend>排除标签（任一命中即隐藏）</legend>
          <label v-for="filter in queueExcludedFilters" :key="filter.key" class="choice">
            <input type="checkbox" :checked="queueRefinement.excluded.includes(filter.key)" :aria-label="`排除清单标签：${filter.key}`"
              @change="queueRefinement.excluded = ($event.target as HTMLInputElement).checked
                ? [...queueRefinement.excluded, filter.key] : queueRefinement.excluded.filter(key => key !== filter.key)" />
            排除 {{ filter.key }}（{{ filter.count }}）
          </label>
        </fieldset>
        <div class="queue-position-filter" role="group" aria-label="清单原始序号范围">
          <label>起始位置<input type="number" min="1" :max="queueLimit" aria-label="清单筛选起始位置" :value="queueRefinement.from"
            @input="queueRefinement.from = Math.max(1, Math.min(queueLimit, Number(($event.target as HTMLInputElement).value) || 1))" /></label>
          <label>结束位置<input type="number" min="1" :max="queueLimit" aria-label="清单筛选结束位置" :value="queueRefinement.to"
            @input="queueRefinement.to = Math.max(1, Math.min(queueLimit, Number(($event.target as HTMLInputElement).value) || 1))" /></label>
          <button type="button" :disabled="!queueRefinement.excluded.length && queueRefinement.from === 1 && queueRefinement.to === queueLimit"
            @click="queueRefinement = emptyQueueFilterRefinement()">重置排除 / 序号细分</button>
        </div>
        <p role="status">{{ selectedTags.length ? `已选 ${selectedTags.length} 个标签，${tagMatch === 'any' ? '命中任一项' : '必须全部符合'}` : '未启用多标签筛选' }} · 当前 {{ filtered.length }} / {{ visible.length }} 篇</p>
      </fieldset>
      <details class="tag-statistics" @toggle="statisticsPanelToggle">
        <summary>阅读清单标签统计（{{ tagStatistics.rows.length }} 种个人标签）</summary>
        <p>只统计本机清单，含全部 {{ tagStatistics.total }} 篇、已标记 {{ tagStatistics.tagged }} 篇、未标记 {{ tagStatistics.untagged }} 篇、多标签 {{ tagStatistics.multiple }} 篇，合计 {{ tagStatistics.assignments }} 次标签关联。不读取公开文章标签，不代表已读或已收藏。</p>
        <p>每篇在同一标签内只计一次，多个标签可重叠，行数不能相加当作文章总数。当前筛选同时保留分组与任一／全部标签条件。统计行细分只作用于聚合结果，不代表额外文章筛选。</p>
        <div class="actions" role="group" aria-label="标签统计范围">
          <button type="button" :aria-pressed="statisticsScope === 'queue'" @click="statisticsScope = 'queue'">全部标签统计</button>
          <button type="button" :aria-pressed="statisticsScope === 'filtered'" @click="statisticsScope = 'filtered'">仅列筛选命中标签</button>
        </div>
        <p role="status">当前结果 {{ tagStatistics.visibleTotal }} / {{ tagStatistics.total }} 篇，其中未标记 {{ tagStatistics.visibleUntagged }} 篇。切换统计范围只改变表格，不改变清单、筛选或批量选择。</p>
        <div class="statistics-filter" role="group" aria-label="个人标签统计行筛选"><label>查找标签<input type="search" maxlength="80" aria-label="查找统计标签" :value="statisticsFilter.query" @input="statisticsFilter.query = ($event.target as HTMLInputElement).value" /></label><label>最低篇数<input type="number" min="0" :max="queueLimit" aria-label="统计标签最低篇数" :value="statisticsFilter.minCount" @input="statisticsFilter.minCount = Number(($event.target as HTMLInputElement).value)" /></label><label>最高篇数<input type="number" min="0" :max="queueLimit" aria-label="统计标签最高篇数" :value="statisticsFilterMax" @input="statisticsFilterMax = Number(($event.target as HTMLInputElement).value)" /></label><label>行级范围<select aria-label="统计标签行级范围" :value="statisticsFilter.presence" @change="statisticsFilter.presence = ($event.target as HTMLSelectElement).value as typeof statisticsFilter.presence"><option value="all">全部统计行</option><option value="visible">当前筛选有篇</option><option value="hidden">当前筛选无篇</option></select></label><button type="button" @click="statisticsFilter = emptyQueueTagStatisticsFilter(); statisticsFilterMax = queueLimit">重置统计行筛选</button></div>
        <p v-if="statisticsFilterNotice" role="status">{{ statisticsFilterNotice }}当前显示 {{ statisticsRows.length }} / {{ statisticsScope === 'queue' ? tagStatistics.rows.length : tagStatistics.rows.filter(row => row.visibleCount > 0).length }} 个标签行；表格与下载保持一致。细分仅本页生效，不含在历史分享 v1 内。</p>
        <div class="statistics-export">
          <label>导出格式
            <select :value="statisticsFormat" aria-label="个人标签统计导出格式" @change="setStatisticsFormat">
              <option value="json">JSON（结构化数据）</option>
              <option value="csv">CSV（表格软件）</option>
              <option value="markdown">Markdown（便于阅读）</option>
            </select>
          </label>
          <a v-if="statisticsPayload" :href="statisticsDownload" :download="statisticsFilename" @click="statisticsDownloadHandler">
            下载{{ statisticsFormat.toUpperCase() }}标签统计 · {{ statisticsScope === 'queue' ? '全部清单' : '筛选范围' }}
          </a>
          <span v-else role="status">统计导出数据无效或超出本机导出上限，未生成文件。</span>
        </div>
        <p role="note">导出文件仅包含本机标签名称、汇总篇数与范围，不包含文章标题、标识、正文、公开标签、收藏或阅读位置。标签名称可能属于个人信息，请妥善保管。</p>
        <p v-if="statisticsNotice" role="status">{{ statisticsNotice }}</p>
        <details class="statistics-count-share" @toggle="statisticsCountToggle">
          <summary>分享统计计数（不含个人标签）</summary>
          <p>与上方带标签下载分开：只分享全清单计数、当前命中篇数和当前显示标签行的数量／关联次数／最小最大篇数。行可重叠，不是独立文章或已读数量；空行范围的最值为 null，不伪造零观察。</p>
          <button type="button" @click="prepareStatisticsCountShare">生成统计计数预览</button>
          <label v-if="statisticsCountShare">只读统计计数 JSON
            <textarea readonly aria-label="当前统计计数分享 JSON" :value="statisticsCountShare"></textarea>
          </label>
          <div v-if="statisticsCountShare" class="actions">
            <button type="button" :disabled="statisticsCountCopying" v-bind="{ onClick: copyStatisticsCountShare }">{{ statisticsCountCopying ? '正在复制统计计数…' : '复制统计计数' }}</button>
            <button type="button" @click="clearStatisticsCountShare">清除统计计数显示</button>
          </div>
          <p v-if="statisticsCountNotice" role="status">{{ statisticsCountNotice }}</p>
        </details>
        <div class="statistics-table">
          <table>
            <caption>个人标签篇数（按全清单频次降序，同数保留首次出现顺序）</caption>
            <thead><tr><th scope="col">标签</th><th scope="col">全清单篇数</th><th scope="col">当前筛选篇数</th></tr></thead>
            <tbody>
              <tr v-for="row in statisticsRows" :key="row.key"><th scope="row">#{{ row.tag }}</th><td>{{ row.count }}</td><td>{{ row.visibleCount }}</td></tr>
              <tr><th scope="row">未标记（无标签）</th><td>{{ tagStatistics.untagged }}</td><td>{{ tagStatistics.visibleUntagged }}</td></tr>
            </tbody>
          </table>
        </div>
        <p v-if="!statisticsRows.length">此统计范围没有个人标签，未标记篇数仍列在表中。</p>
        <details class="tag-trends" @toggle="trendPanelToggle">
          <summary>标签统计趋势 · 手动快照 {{ tagSnapshots.length }} / {{ queueTagSnapshotLimit }}</summary>
          <p>这里只比较手动记录的全清单汇总，不代表历史访问、阅读完成或每日趋势。最多保留最近六次，收起阅读清单卸载面板后清空；没有自动采样、后台记录或持久化。序列导出可选全部保留时点或单标签实际轨迹；不补造中间日期，文件不含文章身份、标题、正文或阅读状态。</p>
          <div class="actions">
            <label>显示快照标签<select :value="snapshotFilter.tag" aria-label="手动快照标签筛选" @change="snapshotFilter.tag = ($event.target as HTMLSelectElement).value"><option value="">全部标签</option><option v-for="tag in snapshotFilterTagOptions" :key="tag" :value="tag">{{ tag }}</option></select></label>
            <label>快照清单范围<select :value="snapshotFilter.population" aria-label="手动快照清单范围" @change="snapshotFilter.population = ($event.target as HTMLSelectElement).value as typeof snapshotFilter.population"><option value="all">全部快照</option><option value="tagged">仅有标签</option><option value="untagged">含未标记</option></select></label>
            <label>最低总篇数<input type="number" min="0" :max="queueLimit" :value="snapshotFilter.minTotal" aria-label="手动快照最低总篇数" @input="snapshotFilter.minTotal = Math.max(0, Math.min(queueLimit, Number(($event.target as HTMLInputElement).value) || 0))" /></label>
            <button type="button" @click="snapshotFilter = emptyQueueTagSnapshotFilter()">重置快照筛选</button>
            <label>快照序列范围<select :value="snapshotSeriesScope" aria-label="快照序列导出范围" @change="setSnapshotSeriesScope"><option value="all">全部保留快照</option><option value="tag">所选标签轨迹</option></select></label>
            <label>趋势导出格式<select :value="trendFormat" aria-label="个人标签趋势导出格式" @change="setTrendFormat"><option value="json">JSON（结构化数据）</option><option value="csv">CSV（表格软件）</option></select></label>
            <label>选择个人标签<select :value="trendTag" aria-label="标签轨迹" @change="trendTag = ($event.target as HTMLSelectElement).value"><option value="">请选择标签</option><option v-for="tag in trendTagOptions" :key="tag" :value="tag">{{ tag }}</option></select></label>
            <button type="button" @click="captureTagTrend">记录当前全清单快照</button>
            <button type="button" :disabled="!tagSnapshots.length" @click="previewClearTagTrends">预览移除全部快照</button>
            <a v-if="snapshotSeriesExport" :href="snapshotSeriesDownload" :download="snapshotSeriesFilename" @click="snapshotSeriesDownloadHandler">下载{{ snapshotSeriesScope === 'tag' ? `标签「${trendTag || '未选择'}」轨迹` : '全部快照序列' }} {{ trendFormat.toUpperCase() }}</a>
          </div>
          <p v-if="tagSnapshots.length && snapshotSeriesScope === 'tag' && !trendTag" role="status">请先选择个人标签，再下载单标签轨迹。</p>
          <p v-if="tagSnapshots.length && snapshotSeriesScope === 'all' && !snapshotSeriesExport" role="status">快照序列无效或超过导出上限，未生成文件；可尝试单标签范围。</p>
          <p>快照管理仅作用于本面板内存中的最多六条手动记录。可选择若干时点，预览后确认移除选集；收起阅读清单后全部释放。当前显示 {{ filteredSnapshots.length }} / {{ tagSnapshots.length }} 条；筛选只改变列表，不改变原始快照、比较端点或导出范围。</p>
          <p v-if="snapshotFilterNotice" role="status">{{ snapshotFilterNotice }}</p>
          <p role="status">{{ trendNotice }} {{ snapshotRemovalNotice }}</p>
          <fieldset v-if="tagSnapshots.length" class="snapshot-manager">
            <legend>选择要管理的手动快照</legend>
            <p v-if="!filteredSnapshots.length">没有符合当前快照筛选的记录，不会自动显示全部快照。</p>
            <ol v-else aria-label="本面板标签汇总快照">
              <li v-for="snapshot in filteredSnapshots" :key="snapshot.at"><label><input type="checkbox" :checked="snapshotSelection.includes(snapshot.at)" @change="toggleSnapshotRemoval(snapshot.at, ($event.target as HTMLInputElement).checked)" />第 {{ tagSnapshots.findIndex(row => row.at === snapshot.at) + 1 }} 次 · {{ new Date(snapshot.at).toLocaleString() }} · 全清单 {{ snapshot.total }} 篇、未标记 {{ snapshot.untagged }} 篇、{{ snapshot.rows.length }} 种标签</label></li>
            </ol>
            <div class="actions"><button type="button" :disabled="!snapshotSelection.length" @click="previewSnapshotRemoval">预览移除所选快照（{{ snapshotSelection.length }}）</button><button type="button" :disabled="!snapshotSelection.length" @click="clearSnapshotSelection">清空选择</button></div>
          </fieldset>
          <fieldset v-if="tagSnapshots.length > 1" class="snapshot-comparison-manager">
            <legend>管理比较端点</legend>
            <p>独立选择两个不同的手动时点，预览后显式确认替换起点／终点；不会修改快照或序列导出。当前已选 {{ comparisonSelection.length }} / 2 个。</p>
            <p v-if="!filteredSnapshots.length">当前快照筛选为空，不能从隐藏记录选择比较端点。</p>
            <ol v-else aria-label="手动趋势比较端点选择"><li v-for="snapshot in filteredSnapshots" :key="snapshot.at"><label><input type="checkbox" :checked="comparisonSelection.includes(snapshot.at)" :aria-label="`选择比较端点：${new Date(snapshot.at).toLocaleString()}`" :disabled="!comparisonSelection.includes(snapshot.at) && comparisonSelection.length >= 2" @change="toggleComparisonSelection(snapshot.at, ($event.target as HTMLInputElement).checked)" />第 {{ tagSnapshots.findIndex(row => row.at === snapshot.at) + 1 }} 次 · {{ new Date(snapshot.at).toLocaleString() }} · {{ snapshot.total }} 篇</label></li></ol>
            <div class="actions"><button type="button" :disabled="comparisonSelection.length !== 2" @click="previewSnapshotComparison">预览设置比较端点</button><button type="button" :disabled="!comparisonSelection.length" @click="comparisonSelection = []; comparisonPreview = undefined">清空比较选择</button></div>
          </fieldset>
          <p v-if="comparisonNotice" role="status">{{ comparisonNotice }}</p>
          <section v-if="comparisonPreview" class="activity-state" role="group" aria-label="手动快照比较端点预览">
            <p>将按原快照时间顺序把第 {{ tagSnapshots.findIndex(row => row.at === comparisonPreview!.from) + 1 }} 次设为起点、第 {{ tagSnapshots.findIndex(row => row.at === comparisonPreview!.to) + 1 }} 次设为终点；不会重排或移除记录。</p>
            <button type="button" v-bind="{ onClick: confirmCurrentSnapshotComparison }">确认比较端点</button><button type="button" @click="cancelSnapshotComparison">取消比较预览</button>
          </section>
          <section v-if="snapshotRemovalPreview" class="activity-state" role="group" aria-label="手动快照移除预览">
            <p>将从当前面板的 {{ tagSnapshots.length }} 个快照中移除 {{ snapshotRemovalPreview.removed.length }} 个，保留 {{ snapshotRemovalPreview.remaining.length }} 个；不会改动阅读清单、标签或浏览器存储。</p>
            <button type="button" v-bind="{ onClick: confirmCurrentSnapshotRemoval }">确认移除所选快照</button><button type="button" @click="cancelSnapshotRemoval">取消移除预览</button>
          </section>
          <div v-if="tagSnapshots.length > 1" class="actions" role="group" aria-label="选择标签趋势比较时点">
            <label>起点<select :value="trendFrom" aria-label="趋势起点" @change="trendFrom = Number(($event.target as HTMLSelectElement).value)"><option v-for="(snapshot, index) in tagSnapshots" :key="snapshot.at" :value="snapshot.at">第 {{ index + 1 }} 次 · {{ new Date(snapshot.at).toLocaleTimeString() }}</option></select></label>
            <label>终点<select :value="trendTo" aria-label="趋势终点" @change="trendTo = Number(($event.target as HTMLSelectElement).value)"><option v-for="(snapshot, index) in tagSnapshots" :key="snapshot.at" :value="snapshot.at">第 {{ index + 1 }} 次 · {{ new Date(snapshot.at).toLocaleTimeString() }}</option></select></label>
            <button type="button" :aria-pressed="trendChangedOnly" @click="trendChangedOnly = !trendChangedOnly">仅显示变化标签</button>
          </div>
          <template v-if="trend">
            <p>趋势行筛选只影响本表和本次比较导出，不改变快照序列范围或手动快照。当前筛选后 {{ trendRows.length }} / {{ trend.rows.length }} 行。所选起点 → 终点：清单篇数变化 {{ signedCount(trend.totalDelta) }}；未标记篇数变化 {{ signedCount(trend.untaggedDelta) }}；标签关联次数变化 {{ signedCount(trend.assignmentsDelta) }}。{{ trend.changed }} 种标签篇数改变。</p>
            <p v-if="trendSummary" role="status">完整端点比较：新增 {{ trendSummary.appeared }}，消失 {{ trendSummary.disappeared }}，增加 {{ trendSummary.increased }}，减少 {{ trendSummary.decreased }}，未变化 {{ trendSummary.unchanged }}；共比较 {{ trendSummary.labels }} 种实际标签。</p>
            <p role="status">当前筛选显示 {{ displayedTrendSummary.labels }} 行：新增 {{ displayedTrendSummary.appeared }}，消失 {{ displayedTrendSummary.disappeared }}，增加 {{ displayedTrendSummary.increased }}，减少 {{ displayedTrendSummary.decreased }}，未变化 {{ displayedTrendSummary.unchanged }}。此摘要与下表及比较导出一致。</p>
            <p v-if="selectedTagObservation" role="status">「{{ trendTag }}」实际观察 {{ selectedTagObservation.observations }} 次：首 {{ selectedTagObservation.first }}、末 {{ selectedTagObservation.last }}、最小 {{ selectedTagObservation.minimum }}、最大 {{ selectedTagObservation.maximum }}、观测范围 {{ selectedTagObservation.range }}、净变化 {{ signedCount(selectedTagObservation.delta) }}。相邻保留观察的篇数差值：增加 {{ selectedTagObservation.increasing }} 次、减少 {{ selectedTagObservation.decreasing }} 次、未变 {{ selectedTagObservation.unchanged }} 次；正向差值合计 {{ selectedTagObservation.positiveDelta }}、负向差值绝对值合计 {{ selectedTagObservation.negativeDelta }}。这些仅是标签篇数差值，不代表文章增删事件或连续趋势。</p>
            <table v-if="trendSteps.length"><caption>相邻手动观察摘要（仅保留时点）</caption><thead><tr><th>时点</th><th>总篇数</th><th>相对前次</th><th>结果</th></tr></thead><tbody><tr v-for="step in trendSteps" :key="step.at"><th>{{ new Date(step.at).toLocaleString() }}</th><td>{{ step.total }}</td><td>{{ step.totalDelta === null ? '起点' : signedCount(step.totalDelta) }}</td><td>{{ step.outcomes ? `新增 ${step.outcomes.appeared}、消失 ${step.outcomes.disappeared}、增加 ${step.outcomes.increased}、减少 ${step.outcomes.decreased}、未变化 ${step.outcomes.unchanged}` : '无前一观察，不计算变化' }}</td></tr></tbody></table>
            <div class="actions" role="group" aria-label="相邻手动观察区间筛选">
              <label>清单变化<select :value="intervalFilter.direction" aria-label="手动区间变化方向" @change="intervalFilter.direction = ($event.target as HTMLSelectElement).value as typeof intervalFilter.direction"><option value="all">全部方向</option><option value="increase">清单增加</option><option value="decrease">清单减少</option><option value="unchanged">清单不变</option></select></label>
              <label>最小绝对变化<input type="number" min="0" :max="queueLimit" aria-label="手动区间最小变化" :value="intervalFilter.minDelta" @input="intervalFilter.minDelta = Number(($event.target as HTMLInputElement).value)" /></label>
              <button type="button" @click="intervalFilter = emptyQueueTagIntervalFilter()">重置区间筛选</button>
            </div>
            <p role="status">相邻保留快照区间显示 {{ visibleIntervals.length }} 项：增加 {{ intervalSummary.increase }}、减少 {{ intervalSummary.decrease }}、不变 {{ intervalSummary.unchanged }}；所选区间清单净变化累计 {{ signedCount(intervalSummary.totalDelta) }}。筛选仅隐藏实际相邻区间，不跨隐藏时点拼接；累计值不代表连续活动或文章增删事件。</p>
            <div v-if="visibleIntervals.length" class="statistics-table"><table>
              <caption>实际相邻手动快照区间</caption><thead><tr><th scope="col">起点 → 终点</th><th scope="col">清单篇数</th><th scope="col">净变化</th><th scope="col">标签结果</th></tr></thead>
              <tbody><tr v-for="interval in visibleIntervals" :key="`${interval.from}-${interval.to}`"><th scope="row">{{ new Date(interval.from).toLocaleString() }} → {{ new Date(interval.to).toLocaleString() }}</th><td>{{ interval.beforeTotal }} → {{ interval.total }}</td><td>{{ signedCount(interval.delta) }}</td><td>新增 {{ interval.outcomes.appeared }} · 消失 {{ interval.outcomes.disappeared }} · 增加 {{ interval.outcomes.increased }} · 减少 {{ interval.outcomes.decreased }} · 未变 {{ interval.outcomes.unchanged }}</td></tr></tbody>
            </table></div>
            <p v-else-if="tagSnapshots.length > 1">没有符合条件的实际相邻区间；首条观察不会伪造起点差值。</p>
            <fieldset class="trend-tag-series">
              <legend>单个标签的手动时间序列</legend>
              <p>按记录顺序列出最多六次实际快照，不补造中间日期或零值来源之外的记录；新出现标签在前次未记录按 0 篇显示。</p>
              <table v-if="trendTagSeries.length">
                <caption>个人标签「{{ trendTag }}」篇数轨迹（最多 {{ queueTagSnapshotLimit }} 个手动时点）</caption>
                <thead><tr><th scope="col">时点</th><th scope="col">记录时间</th><th scope="col">篇数</th><th scope="col">较前次变化</th></tr></thead>
                <tbody><tr v-for="point in trendTagSeries" :key="point.at"><th scope="row">第 {{ point.index }} 次</th><td>{{ new Date(point.at).toLocaleString() }}</td><td>{{ point.count }}</td><td>{{ point.delta === null ? '起点' : signedCount(point.delta) }}</td></tr></tbody>
              </table>
              <p v-else>选择一个至少在某次快照中出现的标签查看轨迹；标签改名会表现为旧标签归零、新标签出现。</p>
            </fieldset>
            <div class="trend-row-filter" role="group" aria-label="趋势聚合行筛选"><label>查找标签<input type="search" maxlength="80" aria-label="查找趋势标签" :value="trendFilter.query" @input="trendFilter.query = ($event.target as HTMLInputElement).value" /></label><label>结果类别<select aria-label="趋势结果类别" :value="trendFilter.state" @change="trendFilter.state = ($event.target as HTMLSelectElement).value as typeof trendFilter.state"><option value="all">全部类别</option><option value="新增标签">新增标签</option><option value="已消失标签">已消失标签</option><option value="篇数增加">篇数增加</option><option value="篇数减少">篇数减少</option><option value="未变化">未变化</option></select></label><label>最小绝对变化<input type="number" min="0" :max="queueLimit" aria-label="趋势最小绝对变化" :value="trendFilter.minDelta" @input="trendFilter.minDelta = Number(($event.target as HTMLInputElement).value)" /></label>
              <label>最大绝对变化<input type="number" min="0" :max="queueLimit" aria-label="趋势最大绝对变化" :value="trendFilter.maxDelta" @input="trendFilter.maxDelta = Number(($event.target as HTMLInputElement).value)" /></label>
              <label>起点最低篇数<input type="number" min="0" :max="queueLimit" aria-label="趋势起点最低篇数" :value="trendFilter.minPrevious" @input="trendFilter.minPrevious = Number(($event.target as HTMLInputElement).value)" /></label>
              <label>起点最高篇数<input type="number" min="0" :max="queueLimit" aria-label="趋势起点最高篇数" :value="trendFilter.maxPrevious" @input="trendFilter.maxPrevious = Number(($event.target as HTMLInputElement).value)" /></label>
              <label>终点最低篇数<input type="number" min="0" :max="queueLimit" aria-label="趋势终点最低篇数" :value="trendFilter.minCurrent" @input="trendFilter.minCurrent = Number(($event.target as HTMLInputElement).value)" /></label>
              <label>终点最高篇数<input type="number" min="0" :max="queueLimit" aria-label="趋势终点最高篇数" :value="trendFilter.maxCurrent" @input="trendFilter.maxCurrent = Number(($event.target as HTMLInputElement).value)" /></label>
              <button type="button" @click="trendFilter = emptyQueueTagTrendFilter()">重置趋势行筛选</button>
            </div>
            <p>起点／终点篇数和绝对变化使用闭区间，均为 0–{{ queueLimit }} 的整数；反向范围或非法数值显示空集，不扩大条件。范围只过滤所选真实端点的标签行，不修改快照或相邻区间。</p>
            <div class="statistics-export">
              <label>趋势导出格式
                <select :value="trendFormat" aria-label="个人标签趋势导出格式" @change="setTrendFormat">
                  <option value="json">JSON（结构化数据）</option>
                  <option value="csv">CSV（表格软件）</option>
                </select>
              </label>
              <a v-if="trendExport" :href="trendDownload" :download="trendFilename" @click="trendDownloadHandler">下载{{ trendFormat.toUpperCase() }}趋势比较</a>
              <span v-else role="status">趋势数据无效或超过本机导出上限，未生成文件。</span>
            </div>
            <p role="note">比较文件只含所选两次手动快照的时间、汇总计数和个人标签篇数变化；上方“快照序列”文件可选导出所有保留时点或一个标签的完整记录轨迹。所有文件都不含文章标题、标识、正文、收藏或阅读位置；不会补造日期。</p>
            <p>改名视为旧标签消失与新标签出现；多标签篇数可重叠，净变化为零也不代表文章或标签从未改变。</p>
            <div class="statistics-table"><table>
              <caption>全清单标签篇数比较（按变化绝对值降序，当前显示 {{ trendRows.length }} / {{ trend.rows.length }} 行）</caption>
              <thead><tr><th scope="col">标签</th><th scope="col">起点</th><th scope="col">终点</th><th scope="col">变化篇数</th><th scope="col">状态</th></tr></thead>
              <tbody><tr v-for="row in trendRows" :key="row.tag"><th scope="row">#{{ row.tag }}</th><td>{{ row.previous }}</td><td>{{ row.current }}</td><td>{{ signedCount(row.delta) }}</td><td>{{ row.state }}</td></tr></tbody>
            </table></div>
            <details class="trend-count-share"><summary>分享当前趋势计数（不含标签）</summary><p>手动生成的 JSON 只包括当前显示行的分类计数，不包含个人标签名、查询文字、快照时点、清单身份或趋势行；确认复制前不会调用剪贴板。</p><button type="button" @click="prepareTrendCountShare">生成趋势计数预览</button><label v-if="trendCountShare">只读趋势计数 JSON<textarea readonly aria-label="当前趋势计数分享 JSON" :value="trendCountShare"></textarea></label><div v-if="trendCountShare" class="actions"><button type="button" :disabled="trendCountCopying" v-bind="{ onClick: copyTrendCountShare }">{{ trendCountCopying ? '正在复制…' : '复制趋势计数' }}</button><button type="button" @click="clearTrendCountShare">清除分享显示</button></div><p v-if="trendCountNotice" role="status">{{ trendCountNotice }}</p></details>
            <p v-if="!trendRows.length">所选范围没有符合显示条件的个人标签变化。</p>
          </template>
          <p v-else>{{ tagSnapshots.length > 1 ? '请选择先后不同的起点和终点，不倒推或补造时间。' : '至少手动记录两次，才可比较变化。' }}</p>
          <details v-if="exportHistory.length" class="export-history" @toggle="selectedExportToggle">
            <summary>导出发起记录 · {{ exportHistory.length }} / {{ queueTagExportHistoryLimit }}</summary>
            <p>这里只记录当前面板内明确点击下载链接的安全元数据，不代表浏览器已保存文件；不保留文件名、链接、标签名或导出内容。范围只按基础导出选项分类，不记录额外行级筛选；“基础全部”不保证包含全部标签行。累计行次和字符数是发起记录的简单相加，可能重复，不代表独立条目数。</p>
            <p role="status">保留 {{ exportHistory.length }} 次，当前显示 {{ exportHistoryRows.length }} 次；统计 {{ exportHistorySummary.statistics }}、比较 {{ exportHistorySummary.comparison }}、序列 {{ exportHistorySummary.series }}；基础全部 {{ exportHistorySummary.whole }}、基础子集 {{ exportHistorySummary.limited }}；JSON {{ exportHistorySummary.json }}、CSV {{ exportHistorySummary.csv }}、Markdown {{ exportHistorySummary.markdown }}；观测 {{ exportHistorySummary.observations }} 次、累计 {{ exportHistorySummary.rows }} 行次与 {{ exportHistorySummary.characters }} 字符。</p>
            <table v-if="exportHistoryGroups.length" class="export-history-groups"><caption>当前记录筛选的请求分组统计（重复发起逐次计数）</caption><thead><tr><th scope="col">类型 / 格式</th><th scope="col">请求次数</th><th scope="col">零行</th><th scope="col">累计行次</th><th scope="col">字符总和</th><th scope="col">最小 / 最大载荷字符</th></tr></thead><tbody><tr v-for="row in exportHistoryGroups" :key="`${row.kind}-${row.format}`"><th scope="row">{{ row.kind }} / {{ row.format.toUpperCase() }}</th><td>{{ row.requests }}</td><td>{{ row.empty }}</td><td>{{ row.rows }}</td><td>{{ row.characters }}</td><td>{{ row.smallest }} / {{ row.largest }}</td></tr></tbody></table>
            <p>分组只描述当前筛选下的安全元数据；累计字符不是字节数，不证明文件保存；重复请求不会去重。</p>
            <div class="actions" role="group" aria-label="导出历史筛选"><label>记录类型<select aria-label="导出记录类型" :value="exportHistoryFilter.kind" @change="exportHistoryFilter.kind = ($event.target as HTMLSelectElement).value as typeof exportHistoryFilter.kind"><option value="all">全部类型</option><option value="statistics">标签统计</option><option value="comparison">趋势比较</option><option value="series">快照序列</option></select></label><label>格式<select aria-label="导出记录格式" :value="exportHistoryFilter.format" @change="exportHistoryFilter.format = ($event.target as HTMLSelectElement).value as typeof exportHistoryFilter.format"><option value="all">全部格式</option><option value="json">JSON</option><option value="csv">CSV</option><option value="markdown">Markdown</option></select></label><label>范围<select aria-label="导出记录范围" :value="exportHistoryFilter.scope" @change="exportHistoryFilter.scope = ($event.target as HTMLSelectElement).value as typeof exportHistoryFilter.scope"><option value="all">全部范围</option><option value="whole">基础全部</option><option value="limited">基础子集</option></select></label><label>最少聚合行数<input type="number" min="0" :max="queueLimit * queueTagLimit * queueTagSnapshotLimit" :value="exportHistoryFilter.minRows" aria-label="导出记录最少行数" @input="exportHistoryFilter.minRows = Number(($event.target as HTMLInputElement).value)" /></label><button type="button" @click="exportHistoryFilter = emptyQueueTagExportFilter()">重置导出记录筛选</button><label>记录导出格式<select :value="exportHistoryFormat" aria-label="导出记录导出格式" @change="setExportHistoryFormat"><option value="json">JSON</option><option value="csv">CSV</option><option value="markdown">Markdown</option></select></label><a v-if="exportHistoryPayload" :href="exportHistoryDownload" :download="exportHistoryFilename" @click="exportHistoryClick">下载当前记录筛选 · {{ exportHistoryRows.length }} 条</a></div>
            <div class="actions">
              <button type="button" :disabled="!exportHistoryRows.length" @click="selectVisibleExportRequests">选择当前筛选记录</button>
              <button type="button" :disabled="!exportSelection.length" @click="clearExportSelection">清空导出选集</button>
              <button type="button" :disabled="!exportSelection.length" @click="previewSelectedExport">预检所选历史导出（{{ exportSelection.length }}）</button>
            </div>
            <p>选集 {{ exportSelection.length }} 条；空选集、已淘汰 ID、重复 ID、过期筛选或改过的格式均拒绝预检，不自动导出全部。</p>
            <ol v-if="exportHistoryRows.length" aria-label="阅读清单导出发起记录"><li v-for="record in exportHistoryRows" :key="record.id"><label><input type="checkbox" :aria-label="`选择导出发起记录：${record.id}`" :checked="exportSelection.includes(record.id)" @change="toggleExportSelection(record.id, ($event.target as HTMLInputElement).checked)" />第 {{ record.id }} 次</label> · {{ new Date(record.at).toLocaleString() }} · {{ record.kind === 'statistics' ? '标签统计' : record.kind === 'comparison' ? '趋势比较' : '快照序列' }} · 范围 {{ record.scope }} · {{ record.format.toUpperCase() }} · {{ record.observations }} 个观测 · {{ record.rows }} 行 · {{ record.characters }} 字符</li></ol>
            <p v-else>没有匹配的记录；不会回退显示全部记录。</p>
            <p role="status">{{ selectedExportNotice }}</p>
            <section v-if="selectedExportPreview" class="activity-state" role="group" aria-label="选中导出历史预检">
              <p>版本化安全元数据选集：保留 {{ selectedExportPreview.retained }} 条，当前筛选命中 {{ selectedExportPreview.matched }} 条，明确选中 {{ selectedExportPreview.selected }} 条；聚合 {{ selectedExportPreview.summary.rows }} 行次、{{ selectedExportPreview.summary.characters }} 字符；{{ selectedExportPreview.format.toUpperCase() }} 实际编码 {{ selectedExportPreview.characters }} 字符（上限 {{ queueTagTrendExportLimit }}），分组 {{ selectedExportPreview.groups.length }} 组。</p>
              <a :href="selectedExportHref" :download="selectedExportFilename" @click="selectedExportHandler">下载所选安全历史（不递归记录）</a>
              <button type="button" @click="clearSelectedExport">取消选集预检</button>
            </section>
          </details>
        </details>
      </details>
      <p v-if="group" role="status">{{ group }} · {{ visible.length }} 篇，序号为清单原位。切回「全部」可调整顺序。导出范围单独选择。</p>
      <fieldset v-if="queue.length" class="tag-batch">
        <legend>批量打标（只作用于当前可见篇目）</legend>
        <div class="actions">
          <button type="button" @click="selectFiltered" :disabled="!filtered.length">选择筛选结果（{{ filtered.length }} 篇）</button>
          <button type="button" @click="clearBatch" :disabled="!batchSelection.size">清空选择</button>
          <span>当前选中 {{ effectiveBatchSelection.size }} / {{ queue.length }} 篇</span>
        </div>
        <label>批量标签（逗号或顿号分隔，最多 {{ queueTagLimit }} 个，每个 {{ queueTagLength }} 字）
          <input type="text" maxlength="120" autocomplete="off" :value="batchText"
            :aria-invalid="batchPlan.invalid || batchPlan.overLimitCount > 0 || batchPlan.tooLarge"
            @input="updateBatchText" @keydown="batchKey" />
        </label>
        <div class="actions" role="group" aria-label="批量标签操作">
          <button type="button" :aria-pressed="batchAction === 'add'" @click="batchAction = 'add'">添加标签</button>
          <button type="button" :aria-pressed="batchAction === 'remove'" @click="batchAction = 'remove'">移除输入标签</button>
        </div>
        <p role="status" aria-atomic="true">
          预览：{{ batchPlan.selectedCount }} 篇已选，{{ batchPlan.changedCount }} 篇将更改，{{ batchPlan.unchangedCount }} 篇无需更改。
          <template v-if="batchPlan.invalid">请填写最多 {{ queueTagLimit }} 个非空合法标签；每个不超过 {{ queueTagLength }} 字。</template>
          <template v-else-if="batchPlan.overLimitCount">{{ batchPlan.overLimitCount }} 篇会超过每篇 {{ queueTagLimit }} 个标签上限，请减少标签或缩小选择。</template>
          <template v-else-if="batchPlan.tooLarge">合并后清单超出存储上限，请精简标签。</template>
          <template v-else-if="!batchPlan.changed">没有可保存的变化。</template>
        </p>
        <button type="button" :disabled="!batchPlan.canApply" @click="applyBatch">保存批量标签</button>
      </fieldset>
      <fieldset v-if="queue.length" class="queue-batch-move">
        <legend>批量调整阅读顺序（只作用于已选文章）</legend>
        <p>选择来自当前显示结果，但确认会在完整清单上稳定排序：已选文章彼此保持原顺序，未选文章（包括被筛选隐藏的文章）也保持彼此相对顺序。</p>
        <div class="actions" role="group" aria-label="批量调整阅读顺序目标">
          <button type="button" :aria-pressed="batchMoveDestination === 'front'" :disabled="!effectiveBatchSelection.size" @click="setBatchDestination('front')">置于队首</button>
          <button type="button" :aria-pressed="batchMoveDestination === 'back'" :disabled="!effectiveBatchSelection.size" @click="setBatchDestination('back')">移至队尾</button>
          <button type="button" :aria-pressed="batchMoveDestination === 'before'" :disabled="!effectiveBatchSelection.size" @click="setBatchDestination('before')">移至参照之前</button>
          <button type="button" :aria-pressed="batchMoveDestination === 'after'" :disabled="!effectiveBatchSelection.size" @click="setBatchDestination('after')">移至参照之后</button>
          <label v-if="batchMoveDestination === 'before' || batchMoveDestination === 'after'">完整清单参照文章
            <select :value="batchMoveAnchor" aria-label="批量排序参照文章" @change="batchMoveAnchor = ($event.target as HTMLSelectElement).value">
              <option value="">请选择未选文章</option>
              <option v-for="row in batchMoveAnchors" :key="row.slug" :value="row.slug">原第 {{ row.position }} 位 · {{ row.title }}</option>
            </select>
          </label>
          <button type="button" :disabled="!effectiveBatchSelection.size" @click="previewBatchMove">预览批量排序</button>
          <button v-if="batchMovePreview" type="button" @click="cancelBatchMove">取消排序预览</button>
        </div>
        <p role="status">当前用于排序的选择 {{ effectiveBatchSelection.size }} / {{ queue.length }} 篇。{{ batchMoveNotice }}</p>
        <section v-if="batchMovePreview" role="group" aria-label="批量排序确认预览">
          <p>即将{{ batchDestinationLabel(batchMovePreview) }} {{ batchMovePreview.selectedCount }} 篇；{{ batchMovePreview.affectedPositions.length }} 篇文章的绝对序号会变化，其中 {{ batchMovePreview.shiftedOthers }} 篇未选文章。每篇移动列出标题、原／新序号；筛选隐藏的未选文章也会按完整清单移动，但彼此相对顺序不变。</p>
          <ol aria-label="批量排序全部受影响文章位置变化"><li v-for="row in batchMovePreview.affectedPositions" :key="row.slug">{{ row.title }}{{ row.selected ? '（已选）' : '（未选，含筛选隐藏项）' }}：第 {{ row.from }} → 第 {{ row.to }} 位</li></ol>
          <button type="button" v-bind="{ onClick: confirmCurrentBatchMove }">确认批量排序</button>
        </section>
      </fieldset>
      <p v-if="queueFiltersActive" role="status">当前组合筛选命中 {{ filtered.length }} / {{ visible.length }} 篇；序号按完整清单原位，不按过滤后重新编号。标题只在本机清单中查找；排除条件优先隐藏，筛选变化会清空批量勾选，不请求文章正文或扩展目录。</p>
      <p v-if="queue.length && !filtered.length" role="status">没有符合当前清单筛选的文章；可调整条件或重置筛选，不会自动显示全部。</p>
      <ol aria-label="阅读顺序">
        <li v-for="(item, i) in filtered" :key="item.slug" :value="item.position">
          <RouterLink :to="target(item.slug)">{{ item.title }}</RouterLink>
          <span>{{ item.record ? `上次约 ${Math.round(item.record.ratio * 100)}%` : '暂无位置' }}</span>
          <p>{{ item.tags?.map(tag => `#${tag}`).join(' · ') ?? '未标记' }}</p>
          <div class="actions">
            <template v-if="!queueFiltersActive">
              <button type="button" :disabled="i === 0" :aria-label="`置顶：${item.title}`" @click="move(i, 0)">置顶</button>
              <button type="button" :disabled="i === 0" :aria-label="`上移：${item.title}`" @click="move(i, i - 1)">上移</button>
              <button type="button" :disabled="i === queue.length - 1" :aria-label="`下移：${item.title}`" @click="move(i, i + 1)">下移</button>
            </template>
            <label class="choice batch-choice"><input type="checkbox" :checked="batchSelection.has(item.slug)"
              :aria-label="`批量选择：${item.title}`" @change="toggleBatch(item.slug, ($event.target as HTMLInputElement).checked)" />批量选择</label>
            <button type="button" :aria-label="`编辑标签：${item.title}`" :aria-expanded="tagDraft?.slug === item.slug"
              @click="tagDraft?.slug === item.slug ? tagDraft = undefined : editTags(item)">编辑标签</button>
            <button type="button" :aria-label="`移除：${item.title}`" @click="commit(queue.filter(row => row.slug !== item.slug))">移除</button>
          </div>
          <template v-if="tagDraft && tagDraft.slug === item.slug">
            <label>清单标签（用逗号或顿号分隔，最多 {{ queueTagLimit }} 个，每个 {{ queueTagLength }} 字以内，留空清除）
              <input type="text" autocomplete="off" maxlength="240" :value="tagDraft.text" :aria-invalid="!!tagDraft.error"
                @input="updateTags" @keydown="tagKey" />
            </label>
            <p role="alert">{{ tagDraft.error }}</p>
            <div class="actions">
              <button type="button" v-bind="{ onClick: saveTags }">保存标签</button>
              <button type="button" @click="tagDraft = undefined">取消编辑</button>
            </div>
          </template>
        </li>
      </ol>
      <p role="status">{{ status }}</p>
      <details>
        <summary>从筛选结果加入（可选 {{ available.length }} 篇）</summary>
        <div class="actions">
          <button type="button" :aria-pressed="savedOnly" @click="savedOnly = !savedOnly">仅列出已收藏</button>
          <button type="button" :disabled="!available.length || queue.length >= queueLimit" @click="append(available.slice(0, queueLimit - queue.length))">按结果顺序加入前 {{ Math.min(available.length, queueLimit - queue.length) }} 篇</button>
        </div>
        <ul><li v-for="item in available.slice(0, limit)" :key="item.slug">
          <button type="button" :disabled="queue.length >= queueLimit" @click="append([item])">加入 · {{ item.title || item.slug }}</button>
        </li></ul>
        <button v-if="available.length > limit" type="button" @click="limit += 8">查看更多候选</button>
      </details>
      <details class="transfer" @toggle="!($event.currentTarget as HTMLDetailsElement).open && cancelImport()">
        <summary>迁移清单</summary>
        <p>JSON 明文含标题、文章标识、顺序和清单标签，请核对标签后再传到另一台设备。文件不上传，进度、收藏与正文不随清单迁移。</p>
        <details v-if="queue.length" @toggle="editingExport = ($event.currentTarget as HTMLDetailsElement).open">
          <summary>选择导出文章与顺序（{{ outgoing.length }} / {{ queue.length }} 篇）</summary>
          <template v-if="editingExport">
            <p>只调整文件顺序，不改变本机清单。新勾选的文章排在文件末尾。</p>
            <div class="actions">
              <button type="button" @click="exportOrder = undefined">全选并恢复清单顺序</button>
              <button type="button" :disabled="!outgoing.length" @click="exportOrder = []">清空导出选择</button>
            </div>
            <ul aria-label="选择导出文章">
              <li v-for="item in queue" :key="item.slug">
                <label class="choice">
                  <input type="checkbox" :checked="exportSlugs.includes(item.slug)" :aria-label="`导出：${item.title}（${item.slug}）`"
                    @change="selectExport(item.slug, ($event.target as HTMLInputElement).checked)" />
                  {{ item.title }}（{{ item.slug }}）{{ item.tags?.join('、') }}
                </label>
              </li>
            </ul>
            <p role="status">导出顺序 · 已选 {{ outgoing.length }} 篇</p>
            <ol v-if="outgoing.length" aria-label="导出顺序">
              <li v-for="(item, i) in outgoing" :key="item.slug">
                {{ item.title }}（{{ item.slug }}）
                <div class="actions">
                  <button type="button" :disabled="!i" :aria-label="`导出上移：${item.title}`" @click="exportOrder = reordered(exportSlugs, i, i - 1)">上移</button>
                  <button type="button" :disabled="i === outgoing.length - 1" :aria-label="`导出下移：${item.title}`" @click="exportOrder = reordered(exportSlugs, i, i + 1)">下移</button>
                </div>
              </li>
            </ol>
          </template>
        </details>
        <a v-if="outgoing.length" :href="download" download="tangwz-reading-queue.json">导出清单 JSON（{{ outgoing.length }} 篇）</a>
        <p v-else>{{ queue.length ? '请至少选择一篇导出。' : '本机清单为空，可从文件导入。' }}</p>
        <p>只导入可信文件。确认合并前不会修改清单。已有文章按标识去重，保留本机标题和清单标签。旧文件中的新文章默认为未标记。</p>
        <div class="actions">
          <label>导入清单 JSON<input type="file" accept=".json,application/json" @change="readFile" @cancel="cancelImport" /></label>
          <button v-if="readingFile || pending.length" type="button" @click="cancelImport">取消导入</button>
        </div>
        <p role="status">{{ readingFile ? '正在读取文件…' : importNotice }}</p>
        <template v-if="pending.length">
          <p role="status">文件共 {{ pending.length }} 篇，其中新文章 {{ pending.length - preview.duplicates }} 篇、本机已有 {{ preview.duplicates }} 篇。清单还能加入 {{ preview.capacity }} 篇。</p>
          <div class="actions" role="group" aria-label="合并方式">
            <button type="button" :aria-pressed="policy === 'append'" @click="setPolicy('append')">追加新文章</button>
            <button type="button" :aria-pressed="policy === 'prioritize'" @click="setPolicy('prioritize')">所选优先</button>
          </div>
          <p>{{ policy === 'append' ? '按文件顺序追加到末尾，跳过本机已有文章。' : '勾选的文章按文件顺序排在最前，可勾选已有文章前移。其余本机文章保持原顺序。' }}</p>
          <div class="actions">
            <button type="button" @click="incomingSelection = new Set(preview.rows.filter(row => row.selectable).map(row => row.slug))">全选可导入文章</button>
            <button type="button" :disabled="!preview.selectedCount" @click="incomingSelection.clear()">清空导入选择</button>
          </div>
          <ol aria-label="文件中的文章">
            <li v-for="item in preview.rows" :key="item.slug">
              <label class="choice">
                <input type="checkbox" :checked="item.checked" :disabled="!item.selectable"
                  @change="selectIncoming(item.slug, ($event.target as HTMLInputElement).checked)" />
                {{ item.duplicate ? '本机已有' : '新文章' }} · {{ item.title }}（{{ item.slug }}）{{ item.tags?.join('、') }}
              </label>
            </li>
          </ol>
          <p role="status" aria-atomic="true">
            已选 {{ preview.selectedCount }} 篇，新增 {{ preview.additions }} 篇，合并后 {{ preview.items.length }} / {{ queueLimit }} 篇。
            <template v-if="preview.additions > preview.capacity">请至少取消勾选 {{ preview.additions - preview.capacity }} 篇新文章。</template>
            <template v-else-if="preview.tooLarge">合并后文件过大，请减少所选文章。</template>
            <template v-else-if="!preview.changed">清单没有变化。</template>
          </p>
          <details v-if="preview.canApply">
            <summary>预览合并顺序（{{ preview.items.length }} 篇）</summary>
            <ol aria-label="合并后的阅读顺序"><li v-for="item in preview.items" :key="item.slug">{{ item.title }}（{{ item.slug }}）{{ item.tags?.join('、') }}</li></ol>
          </details>
          <button type="button" :disabled="!preview.canApply" v-bind="{ onClick: confirmImport }">
            {{ policy === 'append' ? '确认追加' : '确认优先合并' }} {{ preview.selectedCount }} 篇
          </button>
        </template>
      </details>
    </section>
    <details class="progress-export" @toggle="progressToolsOpen = ($event.currentTarget as HTMLDetailsElement).open">
      <summary>导出 / 导入本机阅读位置</summary>
      <ReadingMemoryTools v-if="progressToolsOpen" @updated="refreshProgress" />
    </details>
    <section aria-label="本机订阅更新提醒">
      <h2>订阅更新提醒</h2>
      <p>只在这里对比已加载文章的发布和更新时间。记住时间后，下次打开此面板可见较新的条目。无后台轮询或推送。</p>
      <p v-if="checkpoint" role="status">上次标记到 {{ new Date(checkpoint).toLocaleString() }}，已加载范围内有 {{ updates.length }} 篇更新。</p>
      <ul><li v-for="post in updates.slice(0, 12)" :key="post.slug"><RouterLink :to="target(post.slug)">{{ post.title || post.slug }}</RouterLink></li></ul>
      <p v-if="updates.length > 12">仅列出前 12 篇，标记会包括全部已加载更新。</p>
      <div class="actions">
        <button type="button" :disabled="!latest || latest <= checkpoint" @click="acknowledge(true)">{{ checkpoint ? '标记已加载更新为已查看' : '从当前最新时间开始提醒' }}</button>
        <button v-if="checkpoint" type="button" @click="acknowledge(false)">关闭并清除提醒</button>
      </div>
      <p role="status">{{ reminderNotice }}</p>
    </section>
    <section aria-label="离线全文搜索">
      <h2>离线全文搜索</h2>
      <p>只检索从文章页保存的有效 Markdown 副本，忽略内嵌图片数据。词句留在面板内，收起阅读清单后释放索引。</p>
      <div class="actions">
        <button type="button" :disabled="indexing" @click="buildIndex">{{ indexing ? '正在建立索引…' : index ? '刷新全文索引' : '建立全文索引' }}</button>
        <button v-if="index || indexing" type="button" @click="discardIndex(); query = ''">清除索引与词句</button>
      </div>
      <p role="status">{{ searchNotice }}</p>
      <template v-if="index">
        <label>搜索副本正文<input v-model="query" type="search" maxlength="80" autocomplete="off" /></label>
        <p role="status">已索引 {{ index.length }} 篇{{ query.trim() ? `，命中 ${matches.length} 篇` : '' }}。摘录已统一大小写和空格。</p>
        <ul><li v-for="row in matches" :key="row.slug">
          <RouterLink :to="target(row.slug)">打开在线原文 · {{ row.title }}</RouterLink>
          <p>{{ row.before }}<mark>{{ row.hit }}</mark>{{ row.after }}</p>
        </li></ul>
      </template>
    </section>
  </div>
</template>

<style scoped>
.reading-tools { display: grid; min-width: 0; padding: 0 14px; font-size: 14px; line-height: 1.65; overflow-wrap: anywhere; background: rgb(10 20 42 / 65%); border-radius: 14px; color: var(--blog-ink-strong); }
section { min-width: 0; padding-block: 14px; }
fieldset { min-width: 0; margin-block: 12px; padding: 12px; border: 1px solid var(--blog-line); border-radius: 10px; }
legend { padding-inline: 6px; font-weight: 600; }
.tag-filters .choice, .batch-choice { display: inline-flex; align-items: center; min-height: 44px; gap: 8px; cursor: pointer; }
.tag-filters input[type=checkbox], .batch-choice input[type=checkbox] { flex: none; width: 18px; min-height: 18px; padding: 0; }
.tag-batch > label { display: block; margin-block: 8px; }
.statistics-table { max-width: 100%; overflow-x: auto; }
.statistics-export { display: flex; flex-wrap: wrap; align-items: end; gap: 8px; }
.statistics-export label { display: grid; gap: 5px; }
.statistics-export a { display: inline-flex; align-items: center; min-height: 44px; color: inherit; text-decoration: underline; text-underline-offset: 3px; }
.statistics-export select { min-height: 44px; max-width: 100%; padding: 8px 12px; border: 1px solid var(--blog-line); border-radius: 10px; color: inherit; background: #182339; font: inherit; }
table { width: 100%; border-collapse: collapse; text-align: left; font-variant-numeric: tabular-nums; }
.tag-trends { margin-block: 12px; }
.tag-trends summary { cursor: pointer; min-height: 44px; padding-block: 10px; }
.tag-trends label { display: grid; gap: 4px; }
.tag-trends select { min-height: 44px; padding: 8px; border: 1px solid var(--blog-line); border-radius: 10px; color: inherit; background: #182339; font: inherit; }
caption { text-align: left; padding-block: 8px; }
th, td { padding: 8px; border-bottom: 1px solid var(--blog-line); overflow-wrap: anywhere; }
section + section, li + li { border-top: 1px solid var(--blog-line); }
h2 { font-size: 16px; }
ol, ul { padding-inline-start: 22px; }
li, p:not(:empty) { padding-block: 6px; }
li span { margin-inline-start: 10px; }
.actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.transfer .choice { display: flex; align-items: center; min-height: 44px; gap: 10px; cursor: pointer; }
.transfer input[type=checkbox] { flex: none; width: 18px; min-height: 18px; padding: 0; }
.transfer input[type=file] { display: block; box-sizing: border-box; }
.transfer > a { display: inline-flex; align-items: center; min-height: 44px; }
button, input, select, label, a { max-width: 100%; min-width: 0; font: inherit; color: inherit; }
button, input, select { min-height: 44px; padding: 8px 12px; border: 1px solid var(--blog-line); border-radius: 10px; background: #182339; }
select, input[type=text] { display: block; width: 100%; box-sizing: border-box; margin-block: 6px; }
button, summary { cursor: pointer; overflow-wrap: anywhere; }
button:disabled { cursor: default; opacity: .65; }
button[aria-pressed=true], button:hover:enabled { background: #354369; }
a { text-decoration: underline; text-underline-offset: 3px; }
summary { padding-block: 12px; }
:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 2px; }
</style>
