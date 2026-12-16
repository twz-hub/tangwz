<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { CAT_ROUTINE_WEEKDAYS, type CatStatusSnapshot } from '@/nest/cat-status'
import { CAT_ROUTINE_SCHEDULE } from '@/nest/cat-routine'
import {
  ROUTINE_REMINDER_ADVANCE_OPTIONS, ROUTINE_REMINDER_HISTORY_LIMIT, routineReminderWindowStart,
  type RoutineReminderAction, type RoutineReminderHistory, type RoutineReminderHistoryEntry, type RoutineReminderState,
} from '@/nest/routine-reminder'

export type { CatStatusSnapshot } from '@/nest/cat-status'

const REMINDER_HISTORY_FILTERS = Object.freeze(['all', ...ROUTINE_REMINDER_ADVANCE_OPTIONS] as const)
type ReminderHistoryFilter = typeof REMINDER_HISTORY_FILTERS[number]

const props = defineProps<{ snapshot: CatStatusSnapshot; reminder?: RoutineReminderState; history?: RoutineReminderHistory }>()
const emit = defineEmits<{
  reminder: [event: MouseEvent, action: RoutineReminderAction, sample: RoutineReminderState]
}>()
const id = useId()
const reportStatus = ref('')
const historyStatus = ref('')
const historyFilter = ref<ReminderHistoryFilter>('all')
const activityLabels = { all: '全部活动', play: '玩耍', sleep: '休息', feed: '进食姿态', wake: '清醒' } as const
const historyActivity = ref<keyof typeof activityLabels>('all')
type HistoryPreset = Readonly<{ advance: ReminderHistoryFilter; activity: keyof typeof activityLabels }>
type ExportActivity = Readonly<{ kind: 'history' | 'weekly'; count: number; scope: string }>
type ExportStatsSnapshot = Readonly<{ history: number; weekly: number; reminders: number }>
const EXPORT_TREND_LIMIT = 12
const historyPresets = ref<readonly HistoryPreset[]>(Object.freeze([]))
const presetShareHistory = ref<readonly HistoryPreset[]>(Object.freeze([]))
const PRESET_SHARE_HISTORY_LIMIT = 5
const exportActivities = ref<readonly ExportActivity[]>(Object.freeze([]))
const exportTrend = ref<readonly ExportStatsSnapshot[]>(Object.freeze([]))
function exportStatsSnapshot(): ExportStatsSnapshot {
  return Object.freeze({
    history: exportActivities.value.filter(entry => entry.kind === 'history').length,
    weekly: exportActivities.value.filter(entry => entry.kind === 'weekly').length,
    reminders: exportActivities.value.reduce((sum, entry) => sum + entry.count, 0),
  })
}
function beginExportTrend(): void { exportTrend.value = Object.freeze([exportStatsSnapshot()]) }
function recordExportTrend(): void {
  const next = exportStatsSnapshot(), previous = exportTrend.value.at(-1)
  if (previous && previous.history === next.history && previous.weekly === next.weekly && previous.reminders === next.reminders) return
  const samples = [...exportTrend.value, next]
  if (samples.length > EXPORT_TREND_LIMIT) samples.splice(1, samples.length - EXPORT_TREND_LIMIT)
  exportTrend.value = Object.freeze(samples)
}
const exportTrendSummary = computed(() => {
  const start = exportTrend.value[0] ?? { history: 0, weekly: 0, reminders: 0 }, current = exportTrend.value.at(-1) ?? start
  return Object.freeze({ start, current, historyDelta: current.history - start.history, weeklyDelta: current.weekly - start.weekly, reminderDelta: current.reminders - start.reminders })
})
const currentPresetSaved = computed(() => historyPresets.value.some(preset =>
  preset.advance === historyFilter.value && preset.activity === historyActivity.value))
const PRESET_SHARE_LIMIT = 256
const presetShareCode = ref('')
const presetImportCode = ref('')
const presetImportStatus = ref('')
const presetImportPreview = ref<HistoryPreset | null>(null)
const presetView = ref<HistoryPreset | null>(null)
const SHARE_FILTERS = Object.freeze({ all: '全部预设', current: '与当前相同', other: '与当前不同' })
type ShareFilter = keyof typeof SHARE_FILTERS
const shareFilter = ref<ShareFilter>('all')
const SHARE_ADVANCE_FILTERS = REMINDER_HISTORY_FILTERS
const shareActivityFilters = Object.freeze(Object.keys(activityLabels) as (keyof typeof activityLabels)[])
type ShareActivityFilter = keyof typeof activityLabels
const shareAdvanceFilter = ref<ReminderHistoryFilter>('all')
const shareActivityFilter = ref<ShareActivityFilter>('all')
function matchesShareFilter(preset: HistoryPreset, filter: ShareFilter, advance = shareAdvanceFilter.value, activity = shareActivityFilter.value): boolean {
  if (filter !== 'all') {
    const current = preset.advance === historyFilter.value && preset.activity === historyActivity.value
    if (filter === 'current' ? !current : current) return false
  }
  if (advance !== 'all' && preset.advance !== advance) return false
  return activity === 'all' || preset.activity === activity
}
const sharePresets = computed(() => historyPresets.value.filter(preset => matchesShareFilter(
  preset, shareFilter.value, shareAdvanceFilter.value, shareActivityFilter.value,
)))
const presetShareStats = computed(() => {
  const generated = presetShareHistory.value
  const matchingGenerated = generated.filter(preset => matchesShareFilter(
    preset, shareFilter.value, shareAdvanceFilter.value, shareActivityFilter.value,
  ))
  return Object.freeze({
    saved: historyPresets.value.length,
    matchingSaved: sharePresets.value.length,
    generated: generated.length,
    matchingGenerated: matchingGenerated.length,
    uniqueGenerated: new Set(matchingGenerated.map(encodePreset)).size,
  })
})
const transferRevision = ref(0)
let presetPreviewEvent: MouseEvent | null = null
let inputGeneration = 0
const presetImportBlocked = computed(() => !presetImportPreview.value ? ''
  : historyPresets.value.some(preset => preset.advance === presetImportPreview.value!.advance && preset.activity === presetImportPreview.value!.activity)
    ? '相同组合已存在，不会重复保存。' : historyPresets.value.length >= 3 ? '预设已满三组，请先移除一组；不会替换已有预设。' : '')
const EXPORT_ACTIVITY_FILTERS = Object.freeze(['all', 'history', 'weekly'] as const)
type ExportActivityFilter = typeof EXPORT_ACTIVITY_FILTERS[number]
const EXPORT_COUNT_FILTERS = Object.freeze(['all', 'none', 'one', 'multiple'] as const)
type ExportCountFilter = typeof EXPORT_COUNT_FILTERS[number]
const EXPORT_REMINDER_BANDS = Object.freeze(['all', 'none', 'one', 'two-three', 'four-plus'] as const)
type ExportReminderBand = typeof EXPORT_REMINDER_BANDS[number]
const EXPORT_RECENCY_FILTERS = Object.freeze(['all', 'latest-one', 'latest-three'] as const)
type ExportRecencyFilter = typeof EXPORT_RECENCY_FILTERS[number]
const exportActivityFilter = ref<ExportActivityFilter>('all')
const exportCountFilter = ref<ExportCountFilter>('all')
const exportReminderBand = ref<ExportReminderBand>('all')
const exportRecencyFilter = ref<ExportRecencyFilter>('all')
let activityFilterRevision = 0
watch([exportActivityFilter, exportCountFilter, exportReminderBand, exportRecencyFilter], () => { activityFilterRevision++ }, { flush: 'sync' })
const retainedExportActivities = computed(() => exportRecencyFilter.value === 'all' ? exportActivities.value
  : exportActivities.value.slice(0, exportRecencyFilter.value === 'latest-one' ? 1 : 3))
function matchesReminderBand(count: number, band: ExportReminderBand): boolean {
  if (band === 'all') return true
  if (band === 'none') return count === 0
  if (band === 'one') return count === 1
  if (band === 'two-three') return count >= 2 && count <= 3
  return count >= 4
}
function reminderBandLabel(band: ExportReminderBand): string {
  return band === 'all' ? '任意量级' : band === 'none' ? '零条' : band === 'one' ? '一条' : band === 'two-three' ? '两至三条' : '四条以上'
}
const filteredExportActivities = computed(() => Object.freeze(retainedExportActivities.value.filter(entry =>
  (exportActivityFilter.value === 'all' || entry.kind === exportActivityFilter.value)
  && (exportCountFilter.value === 'all' || (exportCountFilter.value === 'none' ? entry.count === 0
    : exportCountFilter.value === 'one' ? entry.count === 1 : entry.count > 1))
  && matchesReminderBand(entry.count, exportReminderBand.value))))
const exportActivityStats = computed(() => Object.freeze({
  reminders: filteredExportActivities.value.reduce((sum, entry) => sum + entry.count, 0),
  windowReminders: retainedExportActivities.value.reduce((sum, entry) => sum + entry.count, 0),
  retainedReminders: exportActivities.value.reduce((sum, entry) => sum + entry.count, 0),
  history: filteredExportActivities.value.filter(entry => entry.kind === 'history').length,
  weekly: filteredExportActivities.value.filter(entry => entry.kind === 'weekly').length,
}))
const composing = ref(false)
const exportSession = ref(0)
let reportUrl = ''
let statisticsUrl = ''
const statisticsStatus = ref('')
let disposed = false
function clearStatisticsUrl(): void {
  if (statisticsUrl) URL.revokeObjectURL(statisticsUrl)
  statisticsUrl = ''
}
function clearStatisticsDownload(): void {
  clearStatisticsUrl()
  statisticsStatus.value = ''
}
watch([exportActivities, exportActivityFilter, exportCountFilter, exportReminderBand, exportRecencyFilter], clearStatisticsDownload, { flush: 'sync' })
function clearReportDownload(): void {
  if (reportUrl) URL.revokeObjectURL(reportUrl)
  reportUrl = ''
  reportStatus.value = ''
  historyStatus.value = ''
}
function visitScope(): string {
  return `${props.snapshot.available ? 'available' : 'unavailable'}:${props.snapshot.routineCalendar?.dateLabel ?? ''}`
}
function invalidateReportDownload(clearVisit = false): void {
  inputGeneration++
  exportSession.value++
  clearReportDownload()
  clearStatisticsDownload()
  if (clearVisit) {
    shareFilter.value = 'all'
    shareAdvanceFilter.value = 'all'
    shareActivityFilter.value = 'all'
    clearPresetTransfer()
    historyPresets.value = Object.freeze([])
    exportActivities.value = Object.freeze([])
    exportTrend.value = Object.freeze([])
    presetShareHistory.value = Object.freeze([])
    exportActivityFilter.value = 'all'
    exportCountFilter.value = 'all'
    exportReminderBand.value = 'all'
    exportRecencyFilter.value = 'all'
    composing.value = false
  }
}
function compositionStart(): void { composing.value = true; exportSession.value++; clearPresetTransfer(false) }
function compositionEnd(): void { composing.value = false; exportSession.value++; clearPresetTransfer(false) }
function visibilityChanged(): void {
  if (document.hidden) invalidateReportDownload(true)
}
onMounted(() => {
  beginExportTrend()
  document.addEventListener('visibilitychange', visibilityChanged)
  document.addEventListener('compositionstart', compositionStart)
  document.addEventListener('compositionend', compositionEnd)
})
onBeforeUnmount(() => {
  disposed = true
  invalidateReportDownload(true)
  document.removeEventListener('visibilitychange', visibilityChanged)
  document.removeEventListener('compositionstart', compositionStart)
  document.removeEventListener('compositionend', compositionEnd)
})
watch(() => [props.snapshot.available, props.snapshot.routineCalendar?.dateLabel] as const, (next, previous) => {
  if (next[0] !== previous[0] || next[1] !== previous[1]) invalidateReportDownload(true)
}, { flush: 'sync' })
// Fresh scene samples retire handlers/URLs, not same-visit presets or dispatch metadata.
watch(() => [props.snapshot, props.history] as const, () => invalidateReportDownload(), { flush: 'sync' })
watch([historyFilter, historyActivity], () => invalidateReportDownload(), { flush: 'sync' })
function reminderAdvanceLabel(filter: ReminderHistoryFilter): string {
  return filter === 'all' ? '全部' : filter === 0 ? '准点' : `提前 ${filter} 分钟`
}
function presetLabel(preset: HistoryPreset): string {
  return `${reminderAdvanceLabel(preset.advance)} · ${activityLabels[preset.activity]}`
}
function clearPresetTransfer(clearInput = true, retireInput = true): void {
  if (retireInput) inputGeneration++
  transferRevision.value++
  presetPreviewEvent = null
  presetShareCode.value = ''
  presetView.value = null
  if (clearInput) presetImportCode.value = ''
  presetImportStatus.value = ''
  presetImportPreview.value = null
}
function encodePreset(preset: HistoryPreset): string {
  return JSON.stringify({ version: 1, advance: preset.advance, activity: preset.activity })
}
function decodePreset(value: string): HistoryPreset | null {
  if (!value || value.length > PRESET_SHARE_LIMIT) return null
  try {
    const parsed: unknown = JSON.parse(value)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const record = parsed as Record<string, unknown>
    const keys = Object.keys(record).sort()
    if (keys.length !== 3 || keys[0] !== 'activity' || keys[1] !== 'advance' || keys[2] !== 'version'
      || record.version !== 1 || (record.advance !== 'all' && !ROUTINE_REMINDER_ADVANCE_OPTIONS.includes(record.advance as 0 | 5 | 10))
      || typeof record.activity !== 'string' || !Object.hasOwn(activityLabels, record.activity)) return null
    return Object.freeze({ advance: record.advance as ReminderHistoryFilter, activity: record.activity as keyof typeof activityLabels })
  } catch { return null }
}
const transferInputAvailable = computed(() => props.snapshot.available && !!props.snapshot.routineCalendar)
const localControlsAvailable = computed(() => transferInputAvailable.value && !composing.value)
function localHandler(action: (current: () => boolean, event: MouseEvent) => void) {
  const session = exportSession.value, snapshot = props.snapshot, history = props.history, scope = visitScope()
  const current = () => !disposed && session === exportSession.value && snapshot === props.snapshot
    && scope === visitScope() && history === props.history && localControlsAvailable.value && !document.hidden
  return (event: MouseEvent & { isComposing?: boolean; keyCode?: number }): void => {
    if (current() && event instanceof MouseEvent && event.type === 'click' && event.isTrusted && !event.defaultPrevented
      && !event.isComposing && event.keyCode !== 229) action(current, event)
  }
}
function presetHandler(action: 'save' | 'apply' | 'remove' | 'move-up' | 'move-down' | 'clear', preset?: HistoryPreset) {
  const presets = historyPresets.value
  const advance = historyFilter.value, activity = historyActivity.value
  return localHandler(() => {
    if (presets !== historyPresets.value) return
    if (action === 'save') {
      if (presets.length < 3 && !presets.some(item => item.advance === advance && item.activity === activity)) {
        historyPresets.value = Object.freeze([...presets, Object.freeze({ advance, activity })])
      }
    } else if (action === 'clear') historyPresets.value = Object.freeze([])
    else if (preset && presets.includes(preset)) {
      if (action === 'remove') historyPresets.value = Object.freeze(presets.filter(item => item !== preset))
      else if (action === 'move-up' || action === 'move-down') {
        const index = presets.indexOf(preset), target = index + (action === 'move-up' ? -1 : 1)
        if (target < 0 || target >= presets.length) return
        const reordered = [...presets]
        reordered[index] = presets[target]
        reordered[target] = preset
        historyPresets.value = Object.freeze(reordered)
      } else { historyFilter.value = preset.advance; historyActivity.value = preset.activity }
    }
  })
}
watch([historyFilter, historyActivity, historyPresets], (next, previous) => {
  clearPresetTransfer()
  if (next[0] !== previous[0] || next[1] !== previous[1]) {
    shareFilter.value = 'all'
    shareAdvanceFilter.value = 'all'
    shareActivityFilter.value = 'all'
  }
}, { flush: 'sync' })
function shareFilterClick(filter: ShareFilter) {
  const previous = shareFilter.value, presets = historyPresets.value, revision = transferRevision.value
  return localHandler(() => {
    if (previous !== shareFilter.value || presets !== historyPresets.value || revision !== transferRevision.value
      || !Object.hasOwn(SHARE_FILTERS, filter)) return
    if (shareFilter.value !== filter) {
      shareFilter.value = filter
      clearPresetTransfer()
    }
  })
}
function shareAdvanceFilterClick(filter: ReminderHistoryFilter) {
  const previous = shareAdvanceFilter.value, presets = historyPresets.value, revision = transferRevision.value
  return localHandler(() => {
    if (previous !== shareAdvanceFilter.value || presets !== historyPresets.value || revision !== transferRevision.value
      || !SHARE_ADVANCE_FILTERS.includes(filter)) return
    if (shareAdvanceFilter.value !== filter) {
      shareAdvanceFilter.value = filter
      clearPresetTransfer()
    }
  })
}
function shareActivityFilterClick(activity: ShareActivityFilter) {
  const previous = shareActivityFilter.value, presets = historyPresets.value, revision = transferRevision.value
  return localHandler(() => {
    if (previous !== shareActivityFilter.value || presets !== historyPresets.value || revision !== transferRevision.value
      || !shareActivityFilters.includes(activity)) return
    if (shareActivityFilter.value !== activity) {
      shareActivityFilter.value = activity
      clearPresetTransfer()
    }
  })
}
function presetTransferClick(action: 'share-preview' | 'share-confirm' | 'preview' | 'confirm' | 'cancel', preset?: HistoryPreset) {
  const revision = transferRevision.value, presets = historyPresets.value, input = presetImportCode.value
  const preview = presetImportPreview.value, view = presetView.value, previousEvent = presetPreviewEvent
  const share = action === 'share-confirm' || action === 'share-preview'
  return localHandler((current, event) => {
    if (!current() || revision !== transferRevision.value || presets !== historyPresets.value || input !== presetImportCode.value) return
    if (action === 'cancel') { clearPresetTransfer(); return }
    if ((action === 'share-preview' && presetPreviewEvent) || (!share && presetView.value)) return
    if (action === 'share-preview') {
      if (!preset || !presets.includes(preset) || !matchesShareFilter(
        preset, shareFilter.value, shareAdvanceFilter.value, shareActivityFilter.value,
      )) return
      clearPresetTransfer(false)
      presetView.value = preset
      presetPreviewEvent = event
    } else if (action === 'share-confirm') {
      if (!presetView.value || presetView.value !== view || !presets.includes(presetView.value) || !previousEvent || event === previousEvent) return
      inputGeneration++
      transferRevision.value++
      presetShareCode.value = encodePreset(presetView.value)
      presetShareHistory.value = Object.freeze([Object.freeze({ ...presetView.value }), ...presetShareHistory.value].slice(0, PRESET_SHARE_HISTORY_LIMIT))
      presetView.value = null
      presetPreviewEvent = null
      presetImportCode.value = ''
      presetImportStatus.value = ''
      presetImportPreview.value = null
    } else if (action === 'preview') {
      clearPresetTransfer(false)
      presetImportPreview.value = decodePreset(input)
      presetImportStatus.value = presetImportPreview.value ? '' : '分享码无效：仅接受 256 字符以内的 v1 固定筛选组合。'
      if (presetImportPreview.value) presetPreviewEvent = event
    } else if (action === 'confirm') {
      if (!preview || preview !== presetImportPreview.value || !previousEvent || event === previousEvent || presetImportBlocked.value) return
      const label = presetLabel(preview)
      historyPresets.value = Object.freeze([...presets, Object.freeze({ advance: preview.advance, activity: preview.activity })])
      clearPresetTransfer()
      presetImportStatus.value = `已保存「${label}」，尚未应用筛选。`
    }
  })
}
function clearPresetShareHistory() {
  const history = presetShareHistory.value
  return localHandler(() => {
    if (history === presetShareHistory.value) presetShareHistory.value = Object.freeze([])
  })
}
const presetSharePanel = ref<HTMLDetailsElement>()
function removePresetShareHistory(index: number, preset: HistoryPreset) {
  const history = presetShareHistory.value
  return localHandler((current, event) => {
    if (history !== presetShareHistory.value || history[index] !== preset) return
    const button = event.currentTarget as HTMLButtonElement | null
    const restoreFocus = !!button && button === document.activeElement
    const next = Object.freeze(history.filter((_, row) => row !== index))
    presetShareHistory.value = next
    if (!restoreFocus) return
    void nextTick(() => {
      if (!current() || presetShareHistory.value !== next
        || (document.activeElement !== button && document.activeElement !== document.body)) return
      const buttons = presetSharePanel.value?.querySelectorAll<HTMLButtonElement>('[data-preset-share-history-remove]')
      const target = buttons?.[Math.min(index, next.length - 1)]
        ?? presetSharePanel.value?.querySelector<HTMLElement>('summary')
      target?.focus({ preventScroll: true })
    })
  })
}
function presetCodeInput() {
  const generation = inputGeneration
  return (event: Event): void => {
    if (disposed || document.hidden || !transferInputAvailable.value || generation !== inputGeneration || event?.type !== 'input') return
    const value = (event.target as HTMLTextAreaElement | null)?.value
    if (typeof value !== 'string') return
    inputGeneration++
    clearPresetTransfer(false, false)
    presetImportCode.value = value.length <= PRESET_SHARE_LIMIT ? value : ''
    if (value.length > PRESET_SHARE_LIMIT) presetImportStatus.value = '分享码超过 256 字符，未保留输入。'
  }
}
function exportActivityFilterClick(filter: ExportActivityFilter) {
  const entries = exportActivities.value, revision = activityFilterRevision
  return localHandler(() => {
    if (entries === exportActivities.value && revision === activityFilterRevision && EXPORT_ACTIVITY_FILTERS.includes(filter)) exportActivityFilter.value = filter
  })
}
function exportCountFilterClick(filter: ExportCountFilter) {
  const entries = exportActivities.value, revision = activityFilterRevision
  return localHandler(() => {
    if (entries === exportActivities.value && revision === activityFilterRevision && EXPORT_COUNT_FILTERS.includes(filter)) exportCountFilter.value = filter
  })
}
function exportRecencyFilterClick(filter: ExportRecencyFilter) {
  const entries = exportActivities.value, revision = activityFilterRevision
  return localHandler(() => {
    if (entries === exportActivities.value && revision === activityFilterRevision && EXPORT_RECENCY_FILTERS.includes(filter)) exportRecencyFilter.value = filter
  })
}
function exportReminderBandClick(band: ExportReminderBand) {
  const entries = exportActivities.value, revision = activityFilterRevision
  return localHandler(() => {
    if (entries === exportActivities.value && revision === activityFilterRevision && EXPORT_REMINDER_BANDS.includes(band)) exportReminderBand.value = band
  })
}
function resetExportActivityFilters() {
  const entries = exportActivities.value, revision = activityFilterRevision
  return localHandler(() => {
    if (entries !== exportActivities.value || revision !== activityFilterRevision) return
    exportActivityFilter.value = 'all'
    exportCountFilter.value = 'all'
    exportReminderBand.value = 'all'
    exportRecencyFilter.value = 'all'
  })
}
function clearExportActivity() {
  const entries = exportActivities.value, revision = activityFilterRevision
  return localHandler(() => {
    if (entries !== exportActivities.value || revision !== activityFilterRevision) return
    exportActivities.value = Object.freeze([])
    exportTrend.value = Object.freeze([exportStatsSnapshot()])
    exportActivityFilter.value = 'all'
    exportCountFilter.value = 'all'
    exportReminderBand.value = 'all'
    exportRecencyFilter.value = 'all'
  })
}
function exportStatistics() {
  const entries = exportActivities.value, filtered = filteredExportActivities.value, revision = activityFilterRevision
  const type = exportActivityFilter.value, count = exportCountFilter.value, band = exportReminderBand.value, recency = exportRecencyFilter.value
  const stats = exportActivityStats.value
  return localHandler(current => {
    if (!filtered.length || entries !== exportActivities.value || filtered !== filteredExportActivities.value || revision !== activityFilterRevision
      || type !== exportActivityFilter.value || count !== exportCountFilter.value || band !== exportReminderBand.value || recency !== exportRecencyFilter.value) return
    clearStatisticsUrl()
    // Projection contains only aggregate dispatch counts and fixed filter IDs.
    const payload = { version: 1, kind: 'download-dispatch-statistics', filter: { type, count, band, recency },
      retainedDispatches: entries.length, matchedDispatches: filtered.length,
      historyDispatches: stats.history, weeklyDispatches: stats.weekly,
      reminderCount: stats.reminders, retainedReminderCount: stats.retainedReminders }
    try {
      statisticsUrl = URL.createObjectURL(new Blob([JSON.stringify(payload)], { type: 'application/json;charset=utf-8' }))
      const anchor = document.createElement('a')
      anchor.href = statisticsUrl
      anchor.download = 'maimai-download-statistics-v1.json'
      if (!current()) { clearStatisticsDownload(); return }
      anchor.click()
      if (!current()) { clearStatisticsDownload(); return }
      statisticsStatus.value = '已发起筛选统计 JSON 下载；统计文件自身不计入提醒 CSV 发起记录，不代表文件已保存。'
    } catch {
      clearStatisticsDownload()
      if (current()) statisticsStatus.value = '未能导出筛选统计，请重试。'
    }
  })
}
const validHistory = computed(() => {
  const keys = new Set<number>()
  const entries: RoutineReminderHistoryEntry[] = []
  for (const entry of props.history?.slice(0, ROUTINE_REMINDER_HISTORY_LIMIT) ?? []) {
    if (routineReminderWindowStart(entry) === null || keys.has(entry.key)) continue
    const slot = CAT_ROUTINE_SCHEDULE.find(item => item.timeLabel === entry.timeLabel && item.label === entry.label)
    if (!slot) continue
    keys.add(entry.key)
    entries.push(Object.freeze({ key: entry.key, dateLabel: entry.dateLabel, timeLabel: slot.timeLabel, label: slot.label, advanceMinutes: entry.advanceMinutes }))
  }
  return Object.freeze(entries.sort((a, b) => b.key - a.key))
})
const filteredHistory = computed(() => Object.freeze(validHistory.value.filter(entry =>
  (historyFilter.value === 'all' || entry.advanceMinutes === historyFilter.value)
  && (historyActivity.value === 'all' || CAT_ROUTINE_SCHEDULE.some(slot =>
    slot.timeLabel === entry.timeLabel && slot.label === entry.label && slot.activity === historyActivity.value)))))
const reminderSlot = computed(() => {
  const calendar = props.snapshot.routineCalendar
  const reminder = props.reminder
  if (!props.snapshot.available || !calendar || !reminder || calendar.weekday !== reminder.weekday) return null
  return calendar.slot === reminder.slot && CAT_ROUTINE_SCHEDULE.includes(calendar.slot) ? calendar.slot : null
})

const playTimes = CAT_ROUTINE_SCHEDULE.filter(slot => slot.activity === 'play').map(slot => slot.timeLabel).join('、')
function csvField(value: string): string {
  return `"${value.replaceAll('"', '""')}"`
}
const weeklyReport = computed(() => {
  const calendar = props.snapshot.routineCalendar
  if (!props.snapshot.available || !calendar) return null

  // The ISO label is already local. Use UTC only for date arithmetic so a DST
  // change cannot move a reminder across the Monday–Sunday boundary.
  const day = new Date(calendar.dateLabel)
  if (day.getUTCDay() !== calendar.weekday || day.toISOString().slice(0, 10) !== calendar.dateLabel) return null
  day.setUTCDate(day.getUTCDate() - (calendar.weekday + 6) % 7)
  const monday = day.toISOString().slice(0, 10)
  day.setUTCDate(day.getUTCDate() + 6)
  const sunday = day.toISOString().slice(0, 10)

  const dates = new Set<string>()
  const keys = new Set<number>()
  const entries: RoutineReminderHistoryEntry[] = []
  let onTime = 0
  for (const entry of props.history?.slice(0, ROUTINE_REMINDER_HISTORY_LIMIT) ?? []) {
    const start = routineReminderWindowStart(entry)
    if (start === null || keys.has(entry.key) || entry.dateLabel < monday || entry.dateLabel > calendar.dateLabel
      || (entry.dateLabel === calendar.dateLabel && start > calendar.minuteOfDay)) continue
    keys.add(entry.key)
    dates.add(entry.dateLabel)
    entries.push(entry)
    if (!entry.advanceMinutes) onTime++
  }
  return { monday, sunday, days: dates.size, count: keys.size, onTime, entries }
})

function dispatchDownload(rows: string[][], filename: string, metadata: ExportActivity, current: () => boolean): boolean {
  clearReportDownload()
  try {
    reportUrl = URL.createObjectURL(new Blob([`﻿${rows.map(row => row.map(csvField).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = reportUrl
    anchor.download = filename
    if (!current()) { clearReportDownload(); return false }
    anchor.click()
    if (!current()) { clearReportDownload(); return false }
    exportActivities.value = Object.freeze([Object.freeze(metadata), ...exportActivities.value].slice(0, 5))
    recordExportTrend()
    return true
  } catch {
    clearReportDownload()
    return false
  }
}
function exportReminderHistory(history: RoutineReminderHistory) {
  const source = validHistory.value
  const entries = Object.freeze(history.slice(0, ROUTINE_REMINDER_HISTORY_LIMIT))
  const scope = presetLabel({ advance: historyFilter.value, activity: historyActivity.value })
  return localHandler(current => {
    if (!entries.length || history !== filteredHistory.value || source !== validHistory.value
      || entries.length !== history.length || entries.some((entry, index) => history[index] !== entry)) return
    const rows = [
      ['本次访问作息提醒历史'],
      ['范围说明', `仅导出本次访问最多 ${ROUTINE_REMINDER_HISTORY_LIMIT} 条提醒；不代表实际活动或整周历史`],
      ['日期', '时段', '名称', '方式'],
      ...entries.map(entry => [entry.dateLabel, entry.timeLabel, entry.label, reminderAdvanceLabel(entry.advanceMinutes)]),
    ]
    const dispatched = dispatchDownload(rows, 'maimai-reminder-history.csv', { kind: 'history', count: entries.length, scope }, current)
    if (current()) historyStatus.value = dispatched
      ? `已发起 ${entries.length} 条提醒历史 CSV 下载；文件仅含固定提醒记录。` : '未能导出提醒历史，请重试。'
  })
}

function exportWeeklyReport(report: NonNullable<typeof weeklyReport.value>) {
  return localHandler(current => {
    if (report !== weeklyReport.value) return
    const rows = [
      ['麦麦作息周报', report.monday, report.sunday],
      ['范围说明', '访客本地时间；提醒仅为本次访问留存，最多五条，不代表整周实际活动'],
      ['固定计划', `每天 ${CAT_ROUTINE_SCHEDULE.length} 段，全周 ${CAT_ROUTINE_SCHEDULE.length * CAT_ROUTINE_WEEKDAYS.length} 段`],
      ['每天玩耍时段', playTimes],
      ['提醒汇总', `本周 ${report.days} 天共 ${report.count} 条；准点 ${report.onTime} 条；提前 ${report.count - report.onTime} 条`],
      ['固定日程时段', '名称', '活动'],
      ...CAT_ROUTINE_SCHEDULE.map(slot => [slot.timeLabel, slot.label, slot.activity === 'play' ? '玩耍' : slot.activity === 'sleep' ? '休息' : slot.activity === 'feed' ? '进食姿态' : '清醒']),
    ]
    if (report.entries.length) rows.push(['本周留存提醒', '时段', '名称', '方式'],
      ...report.entries.map(entry => [entry.dateLabel, entry.timeLabel, entry.label, reminderAdvanceLabel(entry.advanceMinutes)]))
    const dispatched = dispatchDownload(rows, `maimai-routine-${report.monday}.csv`,
      { kind: 'weekly', count: report.count, scope: `${report.monday} 至 ${report.sunday}` }, current)
    if (current()) reportStatus.value = dispatched
      ? '已发起 CSV 周报下载；仅含固定日程和本次访问留存提醒。' : '未能导出周报，请重试。'
  })
}

// A detached button must not snooze a different slot or undo a newer preference.
function reminderHandler(action: RoutineReminderAction) {
  const sample = props.reminder
  return (event: MouseEvent) => {
    if (sample && sample === props.reminder && reminderSlot.value && !document.hidden
      && event instanceof MouseEvent && event.type === 'click' && event.isTrusted) emit('reminder', event, action, sample)
  }
}
</script>

<template>
  <section class="cat-status" data-cat-status :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-note`">
    <h3 :id="`${id}-title`">麦麦现在的状态</h3>
    <p :id="`${id}-note`" class="status-note">场景状态，不是真实动物健康监测。</p>
    <dl class="status-list">
      <div>
        <dt>场景</dt>
        <dd>{{ props.snapshot.availabilityLabel }}</dd>
      </div>
      <div>
        <dt>行为</dt>
        <dd>{{ props.snapshot.behaviorLabel }}</dd>
      </div>
      <div>
        <dt>心情</dt>
        <dd>{{ props.snapshot.moodLabel }}</dd>
      </div>
      <div>
        <dt>日常节律</dt>
        <dd>{{ props.snapshot.routineLabel }}</dd>
      </div>
      <div>
        <dt>季节小动作</dt>
        <dd>{{ props.snapshot.seasonalLabel }}</dd>
      </div>
    </dl>
    <div v-if="props.reminder" class="reminder" role="group" aria-label="作息时段提醒" :aria-describedby="`${id}-reminder`">
      <p :id="`${id}-reminder`" data-routine-reminder role="status" aria-live="polite" aria-atomic="true">
        <template v-if="!reminderSlot">作息提醒等待有效场景帧。</template>
        <template v-else-if="props.reminder.muted">本次访问的作息提醒已静音。</template>
        <template v-else-if="props.reminder.snoozed">作息提醒已暂缓至下个时段。</template>
        <template v-else>作息提醒 · {{ reminderSlot.timeLabel }} · {{ reminderSlot.label }}。22:00–06:00 静默；仅提示日程，实际动作以场景为准。</template>
      </p>
      <button type="button" :disabled="!reminderSlot" :onClick="reminderHandler(props.reminder.muted ? 'unmute' : 'mute')">
        {{ props.reminder.muted ? '取消静音' : '静音作息提醒' }}
      </button>
      <button type="button" :disabled="!reminderSlot || props.reminder.muted" :onClick="reminderHandler(props.reminder.snoozed ? 'resume' : 'snooze')">
        {{ props.reminder.snoozed ? '取消暂缓' : '暂缓至下个时段' }}
      </button>
      <div class="reminder-advance" role="group" aria-label="提前提醒量">
        <span>提前提醒</span>
        <button v-for="minutes in ROUTINE_REMINDER_ADVANCE_OPTIONS" :key="minutes" type="button" :aria-pressed="props.reminder.advanceMinutes === minutes" :disabled="!reminderSlot" :onClick="reminderHandler(minutes)">
          {{ reminderAdvanceLabel(minutes) }}
        </button>
      </div>
    </div>
    <details v-if="validHistory.length || historyPresets.length" class="reminder-history" data-routine-reminder-history>
      <summary>本次访问近期提醒 · {{ validHistory.length }} 条</summary>
      <div class="reminder-history-filters" role="group" aria-label="筛选提醒历史">
        <button v-for="filter in REMINDER_HISTORY_FILTERS" :key="filter" type="button"
          :aria-pressed="historyFilter === filter" @click="historyFilter = filter">{{ reminderAdvanceLabel(filter) }}</button>
      </div>
      <div class="reminder-history-filters" role="group" aria-label="按日程活动筛选提醒历史">
        <button v-for="(label, activity) in activityLabels" :key="activity" type="button"
          :data-history-activity="activity" :aria-pressed="historyActivity === activity" @click="historyActivity = activity">{{ label }}</button>
      </div>
      <div class="reminder-history-filters" role="group" aria-label="本次筛选组合预设" data-history-presets>
        <button type="button" data-history-preset-save :disabled="!localControlsAvailable || currentPresetSaved || historyPresets.length >= 3" :onClick="presetHandler('save')">保存当前组合 · {{ historyPresets.length }}/3</button>
        <button v-if="historyPresets.length" type="button" data-history-preset-clear :disabled="!localControlsAvailable" :onClick="presetHandler('clear')">清空筛选预设</button>
        <div v-for="preset in historyPresets" :key="`${preset.advance}-${preset.activity}`" class="reminder-history-filters">
          <button type="button" data-history-preset-apply :aria-label="`应用筛选：${presetLabel(preset)}`" :aria-pressed="historyFilter === preset.advance && historyActivity === preset.activity" :disabled="!localControlsAvailable" :onClick="presetHandler('apply', preset)">{{ presetLabel(preset) }}</button>
          <button type="button" data-history-preset-move-up :disabled="!localControlsAvailable || historyPresets.indexOf(preset) === 0" :aria-label="`将 ${presetLabel(preset)} 上移`" :onClick="presetHandler('move-up', preset)">上移</button>
          <button type="button" data-history-preset-move-down :disabled="!localControlsAvailable || historyPresets.indexOf(preset) === historyPresets.length - 1" :aria-label="`将 ${presetLabel(preset)} 下移`" :onClick="presetHandler('move-down', preset)">下移</button>
          <button type="button" data-history-preset-remove :disabled="!localControlsAvailable" :onClick="presetHandler('remove', preset)">移除 {{ presetLabel(preset) }}</button>
        </div>
        <p v-if="!historyPresets.length" class="reminder-history-empty">暂无筛选预设；最多保留三组，仅本次面板可用。</p>
      </div>
      <p v-if="!filteredHistory.length" class="reminder-history-empty">当前筛选没有提醒。</p>
      <ul v-else>
        <li v-for="entry in filteredHistory" :key="entry.key">{{ entry.dateLabel }} · {{ entry.timeLabel }} · {{ entry.label }}<small>{{ reminderAdvanceLabel(entry.advanceMinutes) }}</small></li>
      </ul>
      <button type="button" data-routine-history-export :disabled="!localControlsAvailable || !filteredHistory.length" :onClick="exportReminderHistory(filteredHistory)">导出当前筛选历史 CSV</button>
      <p v-if="historyStatus" role="status" aria-live="polite">{{ historyStatus }}</p>
    </details>
    <details v-if="transferInputAvailable && (validHistory.length || historyPresets.length || presetShareHistory.length)" ref="presetSharePanel" class="reminder-history" data-preset-transfer>
      <summary>筛选预设分享与接收</summary>
      <p :id="`${id}-preset-transfer-note`" class="reminder-history-empty" role="note">分享码仅含 v1 固定筛选值，不含提醒、日期或下载记录。预览分享后须再次确认才生成可手动复制的代码；粘贴只供预览，另需独立确认保存，保存不应用筛选。预设仅本次面板可用，最多三组；排序和移除不改变当前筛选。</p>
      <p :id="`${id}-share-filter-note`" class="reminder-history-empty">以下筛选只控制待分享的已保存预设，不应用提醒筛选、不删除预设；切换会清空分享码和接收预览。</p>
      <div class="reminder-history-filters" role="group" aria-label="筛选待分享预设" :aria-describedby="`${id}-share-filter-note`">
        <button v-for="(label, filter) in SHARE_FILTERS" :key="filter" type="button" :data-preset-share-filter="filter" :aria-pressed="shareFilter === filter" :disabled="!localControlsAvailable" :onClick="shareFilterClick(filter)">{{ label }} {{ historyPresets.filter(preset => matchesShareFilter(preset, filter)).length }}</button>
      </div>
      <div class="reminder-history-filters" role="group" aria-label="按提前提醒量筛选待分享预设">
        <button v-for="filter in SHARE_ADVANCE_FILTERS" :key="filter" type="button" :data-preset-share-advance="filter" :aria-pressed="shareAdvanceFilter === filter" :disabled="!localControlsAvailable" :onClick="shareAdvanceFilterClick(filter)">{{ reminderAdvanceLabel(filter) }} {{ historyPresets.filter(preset => matchesShareFilter(preset, shareFilter, filter, shareActivityFilter)).length }}</button>
      </div>
      <div class="reminder-history-filters" role="group" aria-label="按活动筛选待分享预设">
        <button v-for="activity in shareActivityFilters" :key="activity" type="button" :data-preset-share-activity="activity" :aria-pressed="shareActivityFilter === activity" :disabled="!localControlsAvailable" :onClick="shareActivityFilterClick(activity)">{{ activityLabels[activity] }} {{ historyPresets.filter(preset => matchesShareFilter(preset, shareFilter, shareAdvanceFilter, activity)).length }}</button>
      </div>
      <p data-preset-share-count role="status" aria-live="polite" aria-atomic="true">待分享预设 {{ sharePresets.length }} / {{ historyPresets.length }} 组；本次留存生成记录 {{ presetShareStats.matchingGenerated }} / {{ presetShareStats.generated }} 次（去重匹配组合 {{ presetShareStats.uniqueGenerated }}）。</p>
      <div class="reminder-history-filters">
        <button v-for="preset in sharePresets" :key="`${preset.advance}-${preset.activity}`" type="button" data-history-preset-share :disabled="!localControlsAvailable" :onClick="presetTransferClick('share-preview', preset)">预览分享 {{ presetLabel(preset) }}</button>
      </div>
      <p v-if="!sharePresets.length" class="reminder-history-empty">当前分享筛选没有预设；可切换到全部预设，不影响已有组合。</p>
      <div v-if="presetView" data-preset-share-proposal>
        <p>将手动分享「{{ presetLabel(presetView) }}」。仅包含固定筛选值，不会发送或应用。</p>
        <button type="button" data-preset-share-confirm :disabled="!localControlsAvailable" :onClick="presetTransferClick('share-confirm')">确认生成分享码</button>
      </div>
      <details v-if="presetShareHistory.length" data-preset-share-history>
        <summary>本次已生成分享码记录 · {{ presetShareHistory.length }}/{{ PRESET_SHARE_HISTORY_LIMIT }}</summary>
        <p>仅表示本次成功生成过分享码，不表示已复制、发送、接收或应用；记录只保留固定筛选组合，不含分享码、日期或收件人。</p>
        <ol>
          <li v-for="(preset, index) in presetShareHistory" :key="`${index}-${preset.advance}-${preset.activity}`">
            已生成分享码 · {{ presetLabel(preset) }}
            <button type="button" data-preset-share-history-remove :aria-label="`移除第 ${index + 1} 条分享生成记录：${presetLabel(preset)}`" :disabled="!localControlsAvailable" :onClick="removePresetShareHistory(index, preset)">移除本条</button>
          </li>
        </ol>
        <button type="button" data-preset-share-history-clear :disabled="!localControlsAvailable" :onClick="clearPresetShareHistory()">清除全部生成记录</button>
      </details>
      <template v-if="presetShareCode">
        <label :for="`${id}-preset-share`">可手动复制的预设分享码</label>
        <textarea :id="`${id}-preset-share`" data-preset-share-code readonly :value="presetShareCode" :aria-describedby="`${id}-preset-transfer-note`" rows="2" />
      </template>
      <label :for="`${id}-preset-import`">粘贴预设分享码</label>
      <textarea :id="`${id}-preset-import`" data-preset-import-code :value="presetImportCode" :maxlength="PRESET_SHARE_LIMIT" :disabled="!transferInputAvailable" :aria-describedby="`${id}-preset-transfer-note`" :onInput="presetCodeInput()" rows="2" />
      <div class="reminder-history-filters">
        <button type="button" data-preset-import-preview :disabled="!localControlsAvailable || !presetImportCode" :onClick="presetTransferClick('preview')">预览分享组合</button>
        <button v-if="presetShareCode || presetImportCode || presetImportPreview || presetView" type="button" data-preset-transfer-clear :disabled="!localControlsAvailable" :onClick="presetTransferClick('cancel')">清空分享与接收</button>
      </div>
      <div v-if="presetImportPreview" data-preset-import-proposal>
        <p>拟保存：{{ presetLabel(presetImportPreview) }}。确认只加入预设，不改变当前筛选。</p>
        <p v-if="presetImportBlocked" role="status">{{ presetImportBlocked }}</p>
        <button type="button" data-preset-import-confirm :disabled="!localControlsAvailable || !!presetImportBlocked" :onClick="presetTransferClick('confirm')">确认保存此预设</button>
      </div>
      <p v-if="presetImportStatus" role="status" aria-live="polite">{{ presetImportStatus }}</p>
    </details>
    <details class="routine" data-cat-routine-schedule>
      <summary>查看麦麦的一周作息</summary>
      <p>按访客本地时间安排的虚构作息；一周七天沿用同一套固定日程。进食只是姿态，不代表饥饿值。睡眠与进食等到安全静止处才开始，不打断走动、跳跃或当前互动。手动室内昼夜不改变作息。</p>
      <div class="week-overview" data-routine-week>
        <span class="week-caption">周概览 · 每天同一日程<span v-if="props.snapshot.routineCalendar"> · 今天周{{ CAT_ROUTINE_WEEKDAYS[props.snapshot.routineCalendar.weekday] }}</span></span>
        <div class="week-days" role="list" aria-label="一周作息日历">
          <span v-for="(weekday, index) in CAT_ROUTINE_WEEKDAYS" :key="weekday" role="listitem"
            :data-routine-weekday="index"
            :data-current-day="index === props.snapshot.routineCalendar?.weekday ? 'true' : undefined"
            :aria-label="`周${weekday}，固定十段作息${index === props.snapshot.routineCalendar?.weekday ? '，今天' : ''}`"
            :aria-current="index === props.snapshot.routineCalendar?.weekday ? 'date' : undefined">{{ weekday }}</span>
        </div>
        <p v-if="props.snapshot.routineCalendar" class="current-slot" data-routine-current-slot>
          当前采样 {{ props.snapshot.routineCalendar.minuteLabel }} · {{ props.snapshot.routineCalendar.slot.timeLabel }} ·
          <strong>{{ props.snapshot.routineCalendar.slot.label }}</strong>
        </p>
        <p v-else class="current-slot">当前时段未知；等待有效场景帧，固定日程仍可浏览。</p>
      </div>
      <ol>
        <li v-for="slot in CAT_ROUTINE_SCHEDULE" :key="slot.startMinute" :data-routine-start="slot.startMinute"
          :data-active-slot="props.snapshot.routineCalendar?.slot.startMinute === slot.startMinute ? 'true' : undefined"
          :aria-current="props.snapshot.routineCalendar?.slot.startMinute === slot.startMinute ? 'time' : undefined">
          <span>{{ slot.timeLabel }}</span> · {{ slot.label }}
        </li>
      </ol>
    </details>
    <details class="routine week-overview" data-routine-weekly-report>
      <summary>麦麦的作息周报</summary>
      <template v-if="weeklyReport">
        <p>本地时间 · 周一至周日<br>{{ weeklyReport.monday }} 至 {{ weeklyReport.sunday }}</p>
        <p><strong>固定计划</strong> · 每天 {{ CAT_ROUTINE_SCHEDULE.length }} 段，全周 {{ CAT_ROUTINE_SCHEDULE.length * CAT_ROUTINE_WEEKDAYS.length }} 段。每天的玩耍时段为 {{ playTimes }}。</p>
        <p v-if="weeklyReport.count"><strong>本周留存提醒</strong> · {{ weeklyReport.days }} 天共 {{ weeklyReport.count }} 条，准点 {{ weeklyReport.onTime }} 条，提前 {{ weeklyReport.count - weeklyReport.onTime }} 条。</p>
        <p v-else>近期记录中暂无本周提醒。</p>
        <p>本次访问只保留最近 {{ ROUTINE_REMINDER_HISTORY_LIMIT }} 条提醒，无法反映整周的实际活动。</p>
        <button type="button" data-routine-report-export :disabled="!localControlsAvailable" :onClick="exportWeeklyReport(weeklyReport)">导出本周 CSV 周报</button>
        <p v-if="reportStatus" role="status" aria-live="polite">{{ reportStatus }}</p>
      </template>
      <p v-else>本周日期未知，等待有效场景帧。</p>
    </details>
    <details class="reminder-history" data-routine-export-activity>
      <summary>本次下载发起记录 · {{ exportActivities.length }}/5</summary>
      <p :id="`${id}-export-activity-note`" class="reminder-history-empty">仅记录已发起下载，不代表文件已保存。最新范围先从最多五条留存发起记录中取样，再与类型、数量和量级筛选取交集；类型、数量和量级按钮计数仍统计全部留存条目。提醒计数按每次发起重复累加，不是去重提醒或实际活动；不改变提醒历史或 CSV。</p>
      <div v-if="exportActivities.length" class="reminder-history-filters" role="group" aria-label="按下载发起类型筛选" :aria-describedby="`${id}-export-activity-note`">
        <button v-for="filter in EXPORT_ACTIVITY_FILTERS" :key="filter" type="button" :data-export-activity-filter="filter" :aria-pressed="exportActivityFilter === filter" :disabled="!localControlsAvailable" :onClick="exportActivityFilterClick(filter)">{{ filter === 'all' ? '全部发起' : filter === 'history' ? '提醒历史 CSV' : '作息周报 CSV' }} {{ filter === 'all' ? exportActivities.length : exportActivities.filter(entry => entry.kind === filter).length }}</button>
      </div>
      <div v-if="exportActivities.length" class="reminder-history-filters" role="group" aria-label="按提醒数量筛选" :aria-describedby="`${id}-export-activity-note`">
        <button v-for="filter in EXPORT_COUNT_FILTERS" :key="filter" type="button" :data-export-count-filter="filter" :aria-pressed="exportCountFilter === filter" :disabled="!localControlsAvailable" :onClick="exportCountFilterClick(filter)">{{ filter === 'all' ? '任意数量' : filter === 'none' ? '零条提醒' : filter === 'one' ? '单条提醒' : '多条提醒' }} {{ filter === 'all' ? exportActivities.length : exportActivities.filter(entry => filter === 'none' ? entry.count === 0 : filter === 'one' ? entry.count === 1 : entry.count > 1).length }}</button>
      </div>
      <div v-if="exportActivities.length" class="reminder-history-filters" role="group" aria-label="按提醒量级筛选" :aria-describedby="`${id}-export-activity-note`">
        <button v-for="band in EXPORT_REMINDER_BANDS" :key="band" type="button" :data-export-reminder-band="band" :aria-pressed="exportReminderBand === band" :disabled="!localControlsAvailable" :onClick="exportReminderBandClick(band)">{{ reminderBandLabel(band) }} {{ band === 'all' ? exportActivities.length : exportActivities.filter(entry => matchesReminderBand(entry.count, band)).length }}</button>
      </div>
      <div v-if="exportActivities.length" class="reminder-history-filters" role="group" aria-label="按最近留存发起范围筛选" :aria-describedby="`${id}-export-activity-note`">
        <button v-for="filter in EXPORT_RECENCY_FILTERS" :key="filter" type="button" :data-export-recency-filter="filter" :aria-pressed="exportRecencyFilter === filter" :disabled="!localControlsAvailable" :onClick="exportRecencyFilterClick(filter)">{{ filter === 'all' ? '全部留存记录' : filter === 'latest-one' ? '最新 1 条先筛' : '最新 3 条先筛' }} {{ filter === 'all' ? exportActivities.length : filter === 'latest-one' ? Math.min(1, exportActivities.length) : Math.min(3, exportActivities.length) }}</button>
      </div>
      <p data-export-activity-count role="status" aria-live="polite" aria-atomic="true" :aria-describedby="`${id}-export-statistics`">当前显示 {{ filteredExportActivities.length }} / {{ exportActivities.length }} 条下载发起记录。</p>
      <p :id="`${id}-export-statistics`" data-export-activity-statistics :aria-describedby="`${id}-export-activity-note`">当前筛选统计：提醒历史 {{ exportActivityStats.history }} 次，作息周报 {{ exportActivityStats.weekly }} 次，提醒条数合计 {{ exportActivityStats.reminders }}；最近范围 {{ retainedExportActivities.length }} / {{ exportActivities.length }} 条中的提醒合计 {{ exportActivityStats.windowReminders }} 条；全部留存 {{ exportActivityStats.retainedReminders }} 条（重复累加）。量级筛选：{{ reminderBandLabel(exportReminderBand) }}。</p>
      <p data-export-activity-trend>本次弹窗下载趋势：提醒历史 {{ exportTrendSummary.start.history }} → {{ exportTrendSummary.current.history }}（净变化 {{ exportTrendSummary.historyDelta >= 0 ? '+' : '' }}{{ exportTrendSummary.historyDelta }}），作息周报 {{ exportTrendSummary.start.weekly }} → {{ exportTrendSummary.current.weekly }}（净变化 {{ exportTrendSummary.weeklyDelta >= 0 ? '+' : '' }}{{ exportTrendSummary.weeklyDelta }}），提醒条数 {{ exportTrendSummary.start.reminders }} → {{ exportTrendSummary.current.reminders }}（净变化 {{ exportTrendSummary.reminderDelta >= 0 ? '+' : '' }}{{ exportTrendSummary.reminderDelta }}）。仅聚合本次弹窗，最多留存 {{ EXPORT_TREND_LIMIT }} 份变化样本，不代表时间序列。</p>
      <p v-if="!exportActivities.length" class="reminder-history-empty">暂无已发起下载。</p>
      <p v-else-if="!filteredExportActivities.length" class="reminder-history-empty">当前组合没有匹配的下载发起记录，可调整类型、数量、量级或最近范围筛选。</p>
      <ul v-else>
        <li v-for="(entry, index) in filteredExportActivities" :key="index" :data-export-kind="entry.kind">已发起下载 · {{ entry.kind === 'history' ? '提醒历史 CSV' : '作息周报 CSV' }} · {{ entry.count }} 条提醒<small>{{ entry.scope }}</small></li>
      </ul>
      <button v-if="exportActivityFilter !== 'all' || exportCountFilter !== 'all' || exportReminderBand !== 'all' || exportRecencyFilter !== 'all'" type="button" data-export-activity-reset :disabled="!localControlsAvailable" :onClick="resetExportActivityFilters()">重置活动筛选</button>
      <button v-if="exportActivities.length" type="button" data-export-activity-json :disabled="!localControlsAvailable || !filteredExportActivities.length" :onClick="exportStatistics()">导出当前筛选统计 JSON</button>
      <p v-if="statisticsStatus" role="status" aria-live="polite" data-export-statistics-status>{{ statisticsStatus }}</p>
      <button v-if="exportActivities.length" type="button" data-routine-export-activity-clear :disabled="!localControlsAvailable" :onClick="clearExportActivity()">清空全部下载发起记录</button>
    </details>
    <div class="care">
      <h4>本次访问的陪伴</h4>
      <ul>
        <li v-for="label in props.snapshot.careLabels" :key="label">{{ label }}</li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.cat-status { min-width: 0; color: #fff; font-size: 14px; line-height: 1.6; overflow-wrap: anywhere; }
h3, h4, p { margin: 0; }
h3 { font-size: 1rem; font-weight: 600; }
h4 { font-size: 13px; font-weight: 600; }
.status-note { margin-top: 6px; color: #d5d9e0; font-size: 12px; }
.status-list { display: grid; gap: 6px; margin: 12px 0; }
.status-list div { display: flex; align-items: baseline; justify-content: space-between; gap: 14px; border-top: 1px solid #ffffff26; padding-top: 6px; }
dt { color: #d5d9e0; }
dd { margin: 0; text-align: end; }
.reminder { display: flex; flex-wrap: wrap; gap: 6px; }
.reminder p { width: 100%; color: #fff1cf; font-size: 13px; }
button { flex: 1 1 auto; min-height: 36px; border: 1px solid #ffffff38; border-radius: 8px; background: transparent; color: inherit; font-size: 12px; cursor: pointer; }
[data-routine-weekly-report] > button, [data-routine-reminder-history] > button { width: 100%; margin-top: 8px; }
button:disabled { opacity: .6; cursor: default; }
button:focus-visible, textarea:focus-visible { outline: 2px solid #fff1cf; outline-offset: 2px; }
[data-preset-transfer] label { display: block; margin-top: 6px; font-size: 12px; }
[data-preset-transfer] textarea { box-sizing: border-box; display: block; width: 100%; max-width: 100%; min-width: 0; resize: vertical; margin-block: 4px; padding: 6px; border: 1px solid #ffffff38; border-radius: 6px; background: transparent; color: inherit; font: 12px/1.5 monospace; overflow-wrap: anywhere; }
.reminder-advance, .reminder-history-filters { display: flex; flex: 1 1 100%; flex-wrap: wrap; align-items: center; gap: 4px; }
.reminder-advance span { color: #d5d9e0; font-size: 12px; }
.reminder-advance button, .reminder-history-filters button { min-height: 30px; }
button[aria-pressed='true'] { background: #ffffff24; outline: 1px solid #ffffff80; }
.reminder-history { margin: 10px 0; border-top: 1px solid #ffffff26; padding-top: 8px; }
.reminder-history summary { cursor: pointer; color: #d5d9e0; font-size: 12px; }
.reminder-history-filters { margin-top: 6px; }
.reminder-history ul { display: grid; gap: 4px; margin: 6px 0 0; padding-left: 18px; }
.reminder-history li { font-size: 12px; }
.reminder-history small, .reminder-history-empty { display: block; color: #d5d9e0; }
.reminder-history-empty { margin: 6px 0 0; font-size: 12px; }
.routine { margin: 12px 0; }
.routine summary { cursor: pointer; }
.routine p { margin-top: 8px; color: #d5d9e0; font-size: 12px; }
.week-overview { margin-top: 8px; padding: 8px; border: 1px solid #ffffff26; border-radius: 8px; background: #ffffff08; }
.week-caption { display: block; margin-bottom: 6px; color: #d5d9e0; font-size: 11px; }
.week-days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
.week-days span { display: grid; min-width: 0; min-height: 26px; place-items: center; border: 1px solid #ffffff26; border-radius: 6px; color: #e5e7eb; font-size: 12px; }
.week-days [data-current-day='true'] { border-color: #f0d6a4; color: #fff6db; background: #c99a4b44; box-shadow: inset 0 0 0 1px #f0d6a466; }
.routine .current-slot { margin: 7px 0 0; color: #e9dcc0; font-size: 11px; line-height: 1.5; font-variant-numeric: tabular-nums; }
.routine .current-slot strong { color: #fff1cf; }
.routine ol { display: grid; gap: 4px; margin: 8px 0; padding-left: 22px; }
.routine li { padding: 0; border: 0; border-radius: 0; font-size: 13px; }
.routine li span { font-variant-numeric: tabular-nums; }
.routine li[data-active-slot='true'] { margin-left: -4px; padding: 2px 4px; border-radius: 4px; color: #fff2cc; background: #c99a4b38; outline: 1px solid #f0d6a444; }
.care { border-top: 1px solid #ffffff26; padding-top: 8px; }
ul { display: flex; flex-wrap: wrap; gap: 6px; margin: 7px 0 0; padding: 0; list-style: none; }
li { padding: 2px 8px; border: 1px solid #ffffff38; border-radius: 999px; color: #f4f4ed; font-size: 12px; }
</style>
