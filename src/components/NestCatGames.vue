<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import {
  MEMORY_PAIRS, MEMORY_PAIR_COUNT, MEMORY_CHALLENGE_PAIRS, MEMORY_CHALLENGE_MAX_MOVES,
  concealMemoryMismatch, createMemoryRound, createMemoryChallengeRound, flipMemoryCard,
  flipMemoryChallengeCard, concealMemoryChallengeMismatch, type MemoryRound, type MemoryChallengeRound,
  SEQUENCE_LEVELS, SEQUENCE_MAX_ATTEMPTS, SEQUENCE_STEPS, sequenceKeepsake, nextSequenceLevel,
  checkSequenceOrder, chooseSequenceStep, createSequenceRound, retrySequenceRound, undoSequenceStep,
  type SequenceRound, type SequenceStepId, createYarnSortRound, moveYarnBall, nextYarnSortLevel,
  YARN_SORT_LEVELS, YARN_SORT_MAX_MOVES, type YarnSortRound, type YarnSortPattern,
  createDailyLightsRound, dailyGameDay, pressDailyLight, DAILY_LIGHTS_MAX_MOVES, type DailyLightsRound,
  createSlidingRound, moveSlidingTile, SLIDING_MAX_MOVES, type SlidingRound,
  createMazeRound, moveMazeCat, MAZE_SIZE, MAZE_MAX_MOVES, MAZE_WALLS, type MazeRound,
  type CatGameId, type PuzzleGameId, PUZZLE_GAMES, puzzleBestKey, parsePuzzleBest, isPuzzleScore,
  deriveGameAchievementWall, gameBadgeProgress, litCellCount,
} from '@/nest/cat-games'
import type { YarnPushBoardId } from '@/nest/yarn-push'
import { safeStorage } from '@/utils'
import { createGameRecord, type GameRecord } from '@/nest/game-record'
const NestYarnPush = defineAsyncComponent({
  loader: () => import('@/components/NestYarnPush.vue'),
  loadingComponent: { render: () => '毛线推箱加载中…' },
  errorComponent: { render: () => '毛线推箱暂时无法打开，请关闭后重试' },
})

// The owner guards the scene session and owns four-pair history and achievements.
const props = withDefaults(defineProps<{ available?: boolean; isCurrentGame: () => boolean; record?: GameRecord; recordStorageAvailable?: boolean; memoryWon?: boolean; challengeBestMoves?: number | null }>(), {
  available: true, record: () => createGameRecord(), recordStorageAvailable: false, memoryWon: false, challengeBestMoves: null,
})
const emit = defineEmits<{
  close: []
  completed: [game: CatGameId, moves: number]
  resetRecord: []
  'replay-keepsake': [boardId: YarnPushBoardId, report: (result: 'added' | 'duplicate' | 'full' | 'invalid' | 'disposed') => void]
}>()
type PanelGameId = 'memory' | PuzzleGameId
const catalog = {
  memory: { label: '记忆翻牌', start: '开始翻牌', unit: '次尝试', badge: '记忆搭档' },
  'memory-challenge': { label: '六对挑战', start: '开始挑战', unit: '次尝试', badge: '六对巧手' },
  sequence: { label: '日常排序', start: '开始排序', unit: '次尝试', badge: '日常编排师' },
  'daily-lights': { label: '每日熄灯', start: '开始每日熄灯', unit: '步', badge: '晚安小屋' },
  sliding: { label: '数字滑块', start: '开始滑块', unit: '步', badge: '拼图巧匠' },
  maze: { label: '毛线球迷宫', start: '开始寻宝', unit: '步', badge: '寻宝向导' },
  'yarn-sort': { label: '毛线归筐', start: '开始归筐', unit: '步', badge: '收纳能手' },
} satisfies Record<PanelGameId, { label: string; start: string; unit: string; badge: string }>
const puzzleBests = ref<Partial<Record<PuzzleGameId, number>>>({})
const unsaved = ref(new Set<PuzzleGameId>())
function readBest(game: PuzzleGameId) {
  return parsePuzzleBest(game, safeStorage.get(puzzleBestKey(game)))
}
for (const game of PUZZLE_GAMES) {
  const score = readBest(game)
  if (score !== null) puzzleBests.value[game] = score
}
const wall = computed(() => deriveGameAchievementWall(props, puzzleBests.value, unsaved.value))
const ready = ref(false)
const composing = ref(false)
const SHARE_GAME_FILTERS = Object.freeze([
  Object.freeze({ value: 'all' as const, label: '全部游戏' }),
  ...Object.entries(catalog).map(([value, { label }]) => Object.freeze({ value: value as PanelGameId, label })),
])
const SHARE_SCOPE_FILTERS = Object.freeze([
  Object.freeze({ value: 'all' as const, label: '全部成绩范围' }),
  Object.freeze({ value: 'local' as const, label: '本机保存' }),
  Object.freeze({ value: 'temporary' as const, label: '临时保留' }),
  Object.freeze({ value: 'none' as const, label: '无纪录' }),
])
type ShareGameFilter = WallGameFilter
type ShareScopeFilter = typeof SHARE_SCOPE_FILTERS[number]['value']
const shareFilter = ref<Readonly<{ game: ShareGameFilter; scope: ShareScopeFilter; query: string }>>({ game: 'all', scope: 'all', query: '' })
function shareScopeMatches(row: WallRow, scope: ShareScopeFilter): boolean {
  return scope === 'all' || recordScope(row) === scope
}
function shareNameMatches(row: WallRow): boolean {
  // Search only fixed authored names, never scores, board contents or parent input.
  const name = `${catalog[row.id].label} ${catalog[row.id].badge}`.normalize('NFC').toLowerCase()
  return shareFilter.value.query.normalize('NFC').trim().toLowerCase().split(/\s+/).every(term => name.includes(term))
}
// Scope and status filtering are projections over the full canonical achievement wall.
// A zero-row projection stays empty; it is never replaced with all earned rows.
const visibleShareScopeSummary = computed(() => {
  const rows = visibleShareRows.value
  return Object.freeze({ rows, count: rows.length, recorded: rows.filter(row => row.best !== null).length,
    temporary: rows.filter(row => recordScope(row) === 'temporary').length,
    local: rows.filter(row => recordScope(row) === 'local').length,
    noRecord: rows.filter(row => recordScope(row) === 'none').length,
    badges: Object.freeze(rows.map(row => Object.freeze({ game: catalog[row.id].label, badge: catalog[row.id].badge }))),
  })
})
const shareScopeStatus = computed(() => {
  const shown = visibleShareScopeSummary.value
  const scope = SHARE_SCOPE_FILTERS.find(option => option.value === shareFilter.value.scope)?.label ?? '全部成绩范围'
  const game = SHARE_GAME_FILTERS.find(option => option.value === shareFilter.value.game)?.label ?? '全部游戏'
  return `${game} · ${scope}：显示 ${shown.count} 枚 / 全部已获 ${wall.value.earnedCount} 枚；可见有纪录 ${shown.recorded}（本机 ${shown.local}，临时 ${shown.temporary}，无纪录 ${shown.noRecord}）。`
})
const visibleShareRows = computed(() => wall.value.earnedRows.filter(row => (shareFilter.value.game === 'all' || row.id === shareFilter.value.game)
  && shareScopeMatches(row, shareFilter.value.scope) && shareNameMatches(row)))
const showShareMemoryNotes = computed(() => (shareFilter.value.game === 'all' || shareFilter.value.game === 'memory')
  && shareScopeMatches(wall.value.memory, shareFilter.value.scope) && shareNameMatches(wall.value.memory))
const activeShareFilters = computed(() => [
  ...(shareFilter.value.game === 'all' ? [] : [{ key: 'game' as const, label: `游戏：${catalog[shareFilter.value.game].label}` }]),
  ...(shareFilter.value.scope === 'all' ? [] : [{ key: 'scope' as const, label: `范围：${SHARE_SCOPE_FILTERS.find(option => option.value === shareFilter.value.scope)!.label}` }]),
  ...(shareFilter.value.query ? [{ key: 'query' as const, label: '名称条件' }] : []),
])
function shareFilterCount(game: ShareGameFilter = shareFilter.value.game, scope: ShareScopeFilter = shareFilter.value.scope): number {
  return wall.value.earnedRows.filter(row => (game === 'all' || row.id === game) && shareScopeMatches(row, scope) && shareNameMatches(row)).length
}
let shareFilterRevision = 0
function shareFilterClick(key: 'game', value: ShareGameFilter): (event: MouseEvent & { isComposing?: boolean; keyCode?: number }) => void
function shareFilterClick(key: 'scope', value: ShareScopeFilter): (event: MouseEvent & { isComposing?: boolean; keyCode?: number }) => void
function shareFilterClick(key: 'query' | 'reset'): (event: MouseEvent & { isComposing?: boolean; keyCode?: number }) => void
function shareFilterClick(key: 'game' | 'scope' | 'query' | 'reset', value?: ShareGameFilter | ShareScopeFilter) {
  const filter = shareFilter.value, snapshot = wall.value, revision = shareFilterRevision
  return (event: MouseEvent & { isComposing?: boolean; keyCode?: number }): void => {
    if (!usable() || !props.isCurrentGame() || filter !== shareFilter.value || snapshot !== wall.value || revision !== shareFilterRevision
      || event?.type !== 'click' || event.isTrusted !== true || event.defaultPrevented || event.isComposing || event.keyCode === 229) return
    if (key === 'game' && SHARE_GAME_FILTERS.some(option => option.value === value)) shareFilter.value = Object.freeze({ ...filter, game: value as ShareGameFilter })
    else if (key === 'scope' && SHARE_SCOPE_FILTERS.some(option => option.value === value)) shareFilter.value = Object.freeze({ ...filter, scope: value as ShareScopeFilter })
    else if (key === 'query') shareFilter.value = Object.freeze({ ...filter, query: '' })
    else if (key === 'reset') shareFilter.value = Object.freeze({ game: 'all', scope: 'all', query: '' })
  }
}
function shareFilterClear(key: 'game' | 'scope' | 'query') {
  const filter = shareFilter.value, snapshot = wall.value, revision = shareFilterRevision
  return (event: MouseEvent & { isComposing?: boolean; keyCode?: number }): void => {
    if (!usable() || !props.isCurrentGame() || filter !== shareFilter.value || snapshot !== wall.value || revision !== shareFilterRevision
      || event?.type !== 'click' || event.isTrusted !== true || event.defaultPrevented || event.isComposing || event.keyCode === 229) return
    if (key === 'game') shareFilter.value = Object.freeze({ ...filter, game: 'all' })
    else if (key === 'scope') shareFilter.value = Object.freeze({ ...filter, scope: 'all' })
    else shareFilter.value = Object.freeze({ ...filter, query: '' })
  }
}
function shareQueryInput() {
  const filter = shareFilter.value, snapshot = wall.value, revision = shareFilterRevision
  return (event: Event & { isComposing?: boolean; keyCode?: number }): void => {
    const target = event?.target as HTMLInputElement | null
    if (!usable() || !props.isCurrentGame() || filter !== shareFilter.value || snapshot !== wall.value || revision !== shareFilterRevision
      || event?.type !== 'input' || event.isTrusted !== true || event.defaultPrevented || event.isComposing || event.keyCode === 229
      || !target || typeof target.value !== 'string' || target.value.length > 40) return
    shareFilter.value = Object.freeze({ ...filter, query: target.value })
  }
}
function shareQueryCompositionEnd() {
  const filter = shareFilter.value, snapshot = wall.value, revision = shareFilterRevision
  return (event: Event & { keyCode?: number }): void => {
    const target = event?.target as HTMLInputElement | null
    if (closed || !ready.value || !panel.value?.open || !props.available || document.hidden || !props.isCurrentGame()
      || filter !== shareFilter.value || snapshot !== wall.value || revision !== shareFilterRevision
      || event?.type !== 'compositionend' || event.isTrusted !== true || event.defaultPrevented || event.keyCode === 229
      || !target || typeof target.value !== 'string' || target.value.length > 40) return
    shareFilter.value = Object.freeze({ ...filter, query: target.value })
  }
}
watch([wall, shareFilter, ready, composing, () => props.available], () => { shareFilterRevision++ }, { flush: 'sync' })
type ShareReportFormat = 'json' | 'csv'
type ShareReportRow = Readonly<{ id: PanelGameId; badge: string; recorded: boolean; scope: Exclude<ShareScopeFilter, 'all'> }>
type ShareReport = Readonly<{
  version: 1; kind: 'game-badge-share'
  rows: readonly ShareReportRow[]
  summary: Readonly<{ shownEarned: number; totalEarned: number; totalGames: number }>
}>
type ShareReportPreview = Readonly<{ format: ShareReportFormat; payload: ShareReport; contents: string }>
const shareReportPreview = ref<ShareReportPreview | null>(null)
const shareReportStatus = ref('')
let shareReportUrl = ''
let shareReportRevision = 0
let shareReportPreviewEvent: MouseEvent | null = null
const SHARE_REPORT_CHARACTER_LIMIT = 12_000
function clearShareReport(): void {
  shareReportRevision++
  if (shareReportUrl) URL.revokeObjectURL(shareReportUrl)
  shareReportUrl = ''
  shareReportPreviewEvent = null
  shareReportPreview.value = null
  shareReportStatus.value = ''
}
function shareReportContents(payload: ShareReport, format: ShareReportFormat): string {
  if (format === 'json') return JSON.stringify(payload, null, 2)
  // Every cell is a fixed catalog label, enum, boolean or bounded count, never the name query.
  const cell = (value: string | number | boolean) => `"${String(value).replaceAll('"', '""')}"`
  return '﻿' + [
    ['rowType', 'gameId', 'badge', 'recorded', 'scope', 'shownEarned', 'totalEarned', 'totalGames'],
    ...payload.rows.map(row => ['badge', row.id, row.badge, row.recorded, row.scope, '', '', '']),
    ['summary', '', '', '', '', payload.summary.shownEarned, payload.summary.totalEarned, payload.summary.totalGames],
  ].map(row => row.map(cell).join(',')).join('\r\n') + '\r\n'
}
function shareReportClick(action: 'preview' | 'cancel' | 'confirm', format: ShareReportFormat = 'json') {
  const snapshot = wall.value, filter = shareFilter.value, rows = visibleShareRows.value
  const revision = shareReportRevision, existing = shareReportPreview.value
  const previewEvent = shareReportPreviewEvent
  return (event: MouseEvent & { isComposing?: boolean; keyCode?: number }): void => {
    if (!usable() || !props.isCurrentGame() || snapshot !== wall.value || filter !== shareFilter.value
      || rows !== visibleShareRows.value || revision !== shareReportRevision
      || event?.type !== 'click' || event.isTrusted !== true || event.defaultPrevented || event.isComposing || event.keyCode === 229) return
    if (action === 'cancel') {
      if (existing && existing === shareReportPreview.value) clearShareReport()
      return
    }
    if (action === 'preview') {
      if (format !== 'json' && format !== 'csv') return
      clearShareReport()
      const reportRows = Object.freeze(rows.map(row => Object.freeze({ id: row.id, badge: catalog[row.id].badge,
        recorded: row.best !== null, scope: recordScope(row) })))
      const payload: ShareReport = Object.freeze({ version: 1, kind: 'game-badge-share', rows: reportRows,
        summary: Object.freeze({ shownEarned: reportRows.length, totalEarned: snapshot.earnedCount, totalGames: snapshot.rows.length }) })
      const contents = shareReportContents(payload, format)
      if (contents.length > SHARE_REPORT_CHARACTER_LIMIT) { shareReportStatus.value = '分享报告超出本地文件上限，未准备下载。'; return }
      shareReportPreview.value = Object.freeze({ format, payload, contents })
      shareReportPreviewEvent = event
      shareReportStatus.value = `已准备 ${reportRows.length} 枚可见徽章的 ${format.toUpperCase()} 预览；尚未下载。`
      return
    }
    if (action !== 'confirm' || !existing || existing !== shareReportPreview.value || existing.format !== format
      || !previewEvent || event === previewEvent || existing.contents.length > SHARE_REPORT_CHARACTER_LIMIT) return
    if (shareReportUrl) URL.revokeObjectURL(shareReportUrl)
    shareReportUrl = ''
    try {
      shareReportUrl = URL.createObjectURL(new Blob([existing.contents], { type: format === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8' }))
      const anchor = document.createElement('a')
      anchor.href = shareReportUrl
      anchor.download = `maimai-badge-share-v1.${format}`
      anchor.click()
      if (!usable() || !props.isCurrentGame() || existing !== shareReportPreview.value || revision !== shareReportRevision) { clearShareReport(); return }
      shareReportPreview.value = null
      shareReportPreviewEvent = null
      shareReportRevision++
      shareReportStatus.value = `已发起 ${existing.payload.rows.length} 枚可见徽章的 ${format.toUpperCase()} 下载，不代表浏览器已经保存文件。`
    } catch {
      clearShareReport()
      if (usable()) shareReportStatus.value = '未能发起分享报告下载，请重试。'
    }
  }
}
watch([wall, shareFilter, ready, composing, () => props.available], clearShareReport, { flush: 'sync' })
type AchievementAggregate = Readonly<{ earnedCount: number; bestCount: number }>
const ACHIEVEMENT_TREND_LIMIT = 12
const achievementTrend = ref<readonly AchievementAggregate[]>(Object.freeze([]))
const selectedAchievementTrendBaseline = ref<AchievementAggregate>()
const achievementTrendHistoryTrimmed = ref(false)
const achievementTrendSamplesOmitted = ref(false)
const selectedAchievementTrendEnd = ref<AchievementAggregate>()
const achievementTrendRangeChoices = Object.freeze([
  Object.freeze({ value: 'all' as const, label: '全部留存' }),
  Object.freeze({ value: 'recent-five' as const, label: '最近五份' }),
  Object.freeze({ value: 'latest-pair' as const, label: '最近两份' }),
])
type AchievementTrendRange = typeof achievementTrendRangeChoices[number]['value'] | 'custom'
type AchievementTrendMetric = keyof AchievementAggregate
const achievementTrendMetrics = Object.freeze([
  Object.freeze({ key: 'earnedCount' as const, label: '已获徽章（枚）' }),
  Object.freeze({ key: 'bestCount' as const, label: '有最佳纪录（款）' }),
])
const achievementTrendRelations = Object.freeze([
  Object.freeze({ value: 'all' as const, label: '全部样本' }),
  Object.freeze({ value: 'higher' as const, label: '高于起点' }),
  Object.freeze({ value: 'same' as const, label: '等于起点' }),
  Object.freeze({ value: 'lower' as const, label: '低于起点' }),
])
type AchievementTrendRelation = typeof achievementTrendRelations[number]['value']
type AchievementTrendEvent = Event & { isComposing?: boolean; keyCode?: number }
const achievementTrendRange = ref<AchievementTrendRange>('all')
const achievementTrendMetric = ref<AchievementTrendMetric>('earnedCount')
const achievementTrendRelation = ref<AchievementTrendRelation>('all')
const achievementTrendRangeNotice = ref('')
const achievementTrendBaselineIndex = computed(() => {
  if (achievementTrendRange.value === 'recent-five') return Math.max(0, achievementTrend.value.length - 5)
  if (achievementTrendRange.value === 'latest-pair') return Math.max(0, achievementTrend.value.length - 2)
  const index = selectedAchievementTrendBaseline.value ? achievementTrend.value.indexOf(selectedAchievementTrendBaseline.value) : -1
  return index >= 0 ? index : 0
})
const achievementTrendEndIndex = computed(() => {
  const index = selectedAchievementTrendEnd.value ? achievementTrend.value.indexOf(selectedAchievementTrendEnd.value) : -1
  return index >= 0 ? index : Math.max(0, achievementTrend.value.length - 1)
})
const achievementTrendBaselineOptions = computed(() => achievementTrend.value.map((_, index) =>
  index === 0 ? (achievementTrendHistoryTrimmed.value ? '清理后起点' : '打开时样本') : `留存样本 ${index + 1}`))
const achievementTrendBaselineLabel = computed(() => {
  const label = achievementTrendBaselineOptions.value[achievementTrendBaselineIndex.value] ?? '打开时样本'
  if (achievementTrendRange.value === 'recent-five' || achievementTrendRange.value === 'latest-pair') return `${label}（随最新留存移动）`
  return selectedAchievementTrendBaseline.value ? label : `${label}${achievementTrend.value.length > 1 ? '（默认）' : ''}`
})
const achievementTrendEndLabel = computed(() => selectedAchievementTrendEnd.value
  ? `${achievementTrendBaselineOptions.value[achievementTrendEndIndex.value]}（固定）`
  : '最新一份（随数量样本更新）')
const achievementTrendStartOptions = computed(() => Object.freeze(achievementTrendBaselineOptions.value
  .map((label, index) => Object.freeze({ label, index }))
  .filter(option => option.index <= achievementTrendEndIndex.value)))
const achievementTrendEndOptions = computed(() => Object.freeze(achievementTrendBaselineOptions.value
  .map((label, index) => Object.freeze({ label, index }))
  .filter(option => option.index >= achievementTrendBaselineIndex.value)))
let achievementTrendBaselineRevision = 0
function acceptsAchievementTrendEvent(event: AchievementTrendEvent, samples: readonly AchievementAggregate[], revision: number, type: 'click' | 'change'): boolean {
  return usable() && props.isCurrentGame() && samples === achievementTrend.value && revision === achievementTrendBaselineRevision
    && event?.type === type && event.isTrusted === true && !event.defaultPrevented && !event.isComposing && event.keyCode !== 229
}
function achievementTrendControlChange(control: 'start' | 'end' | 'metric' | 'relation', samples: readonly AchievementAggregate[]) {
  const revision = achievementTrendBaselineRevision
  return (event: AchievementTrendEvent): void => {
    if (!acceptsAchievementTrendEvent(event, samples, revision, 'change')) return
    const value = (event.target as HTMLSelectElement | null)?.value
    if (typeof value !== 'string') return
    if (control === 'metric') {
      const metric = achievementTrendMetrics.find(option => option.key === value)
      if (!metric) return
      achievementTrendMetric.value = metric.key
    } else if (control === 'relation') {
      const relation = achievementTrendRelations.find(option => option.value === value)
      if (!relation) return
      achievementTrendRelation.value = relation.value
    } else {
      const followsLatest = control === 'end' && value === 'latest'
      if (!followsLatest && !/^\d+$/.test(value)) return
      const index = followsLatest ? samples.length - 1 : Number(value)
      if (!Number.isSafeInteger(index) || index < 0 || index >= samples.length) return
      if (control === 'start') {
        if (index > achievementTrendEndIndex.value) return
        selectedAchievementTrendBaseline.value = samples[index]
      } else {
        if (index < achievementTrendBaselineIndex.value) return
        // Capture a moving preset's current start before switching to a fixed range.
        selectedAchievementTrendBaseline.value = samples[achievementTrendBaselineIndex.value]
        selectedAchievementTrendEnd.value = followsLatest ? undefined : samples[index]
      }
      achievementTrendRange.value = 'custom'
    }
    achievementTrendRangeNotice.value = ''
  }
}
function achievementTrendBaselineChange(samples: readonly AchievementAggregate[]) {
  return achievementTrendControlChange('start', samples)
}
function achievementTrendEndChange(samples: readonly AchievementAggregate[]) {
  return achievementTrendControlChange('end', samples)
}
function achievementTrendMetricChange(samples: readonly AchievementAggregate[]) {
  return achievementTrendControlChange('metric', samples)
}
function achievementTrendRelationChange(samples: readonly AchievementAggregate[]) {
  return achievementTrendControlChange('relation', samples)
}
function achievementTrendRangeClick(value: Exclude<AchievementTrendRange, 'custom'> | 'reset') {
  const samples = achievementTrend.value, revision = achievementTrendBaselineRevision
  return (event: AchievementTrendEvent): void => {
    if (!acceptsAchievementTrendEvent(event, samples, revision, 'click') || !samples.length
      || (value !== 'reset' && !achievementTrendRangeChoices.some(choice => choice.value === value))) return
    selectedAchievementTrendBaseline.value = undefined
    selectedAchievementTrendEnd.value = undefined
    achievementTrendRange.value = value === 'reset' ? 'all' : value
    achievementTrendRangeNotice.value = ''
    if (value === 'reset') {
      achievementTrendMetric.value = 'earnedCount'
      achievementTrendRelation.value = 'all'
    }
  }
}
function clearAchievementTrendControls(): void {
  selectedAchievementTrendBaseline.value = undefined
  selectedAchievementTrendEnd.value = undefined
  achievementTrendRange.value = 'all'
  achievementTrendMetric.value = 'earnedCount'
  achievementTrendRelation.value = 'all'
  achievementTrendRangeNotice.value = ''
}
function achievementAggregate(): AchievementAggregate {
  return Object.freeze({ earnedCount: wall.value.earnedCount, bestCount: wall.value.bestCount })
}
function beginAchievementTrend(): void {
  clearAchievementTrendControls()
  achievementTrendSamplesOmitted.value = false
  achievementTrendHistoryTrimmed.value = false
  achievementTrend.value = Object.freeze([achievementAggregate()])
}
function clearAchievementTrendHistory() {
  const samples = achievementTrend.value
  const current = samples.at(-1)
  const revision = achievementTrendBaselineRevision
  return (event: MouseEvent & { isComposing?: boolean; keyCode?: number }): void => {
    if (!usable() || !props.isCurrentGame() || event?.type !== 'click' || event.isTrusted !== true || event.defaultPrevented || event.isComposing || event.keyCode === 229
      || samples !== achievementTrend.value || current !== achievementTrend.value.at(-1) || revision !== achievementTrendBaselineRevision
      || samples.length <= 1 || !current) return
    achievementTrendHistoryTrimmed.value = true
    achievementTrendSamplesOmitted.value = false
    clearAchievementTrendControls()
    achievementTrend.value = Object.freeze([current])
  }
}
function recordAchievementTrend(): void {
  if (!ready.value || closed || document.hidden || !props.isCurrentGame()) return
  const next = achievementAggregate()
  const previous = achievementTrend.value.at(-1)
  if (previous && previous.earnedCount === next.earnedCount && previous.bestCount === next.bestCount) return
  const snapshots = [...achievementTrend.value, next]
  if (snapshots.length > ACHIEVEMENT_TREND_LIMIT) {
    snapshots.splice(1, snapshots.length - ACHIEVEMENT_TREND_LIMIT)
    achievementTrendSamplesOmitted.value = true
  }
  if (selectedAchievementTrendBaseline.value && !snapshots.includes(selectedAchievementTrendBaseline.value)) {
    selectedAchievementTrendBaseline.value = undefined
    selectedAchievementTrendEnd.value = undefined
    achievementTrendRange.value = 'all'
    achievementTrendRangeNotice.value = `固定起点已移出留存范围；已回到${achievementTrendHistoryTrimmed.value ? '清理后起点' : '打开时样本'}和最新终点。`
  }
  if (selectedAchievementTrendEnd.value && !snapshots.includes(selectedAchievementTrendEnd.value)) {
    selectedAchievementTrendEnd.value = undefined
    if (achievementTrendRange.value === 'custom') {
      selectedAchievementTrendBaseline.value = undefined
      achievementTrendRange.value = 'all'
    }
    achievementTrendRangeNotice.value = '固定终点已移出留存范围；终点已回到最新样本。'
  }
  achievementTrend.value = Object.freeze(snapshots)
}
const achievementTrendSummary = computed(() => {
  const start = achievementTrend.value[achievementTrendBaselineIndex.value] ?? { earnedCount: 0, bestCount: 0 }
  const current = achievementTrend.value[achievementTrendEndIndex.value] ?? start
  return Object.freeze({
    start, current,
    earnedDelta: current.earnedCount - start.earnedCount,
    bestDelta: current.bestCount - start.bestCount,
  })
})
const achievementTrendWindow = computed(() => Object.freeze(achievementTrend.value.slice(
  achievementTrendBaselineIndex.value, achievementTrendEndIndex.value + 1)))
// The retained anchor and latest suffix can have an evicted middle between them.
// Compare endpoints, but never classify that missing boundary as an observed interval.
const achievementTrendIntervals = computed(() => Object.freeze(achievementTrendWindow.value.slice(1).map((sample, offset) => {
  const index = achievementTrendBaselineIndex.value + offset + 1
  if (achievementTrendSamplesOmitted.value && index === 1) return null
  return sample[achievementTrendMetric.value] - achievementTrendWindow.value[offset]![achievementTrendMetric.value]
})))
const achievementTrendMetricSummary = computed(() => {
  const metric = achievementTrendMetric.value
  const values = achievementTrendWindow.value.map(sample => sample[metric])
  const first = values[0] ?? 0
  let higherIntervals = 0, lowerIntervals = 0, unchangedIntervals = 0
  for (const delta of achievementTrendIntervals.value) {
    if (delta === null) continue
    if (delta > 0) higherIntervals++
    else if (delta < 0) lowerIntervals++
    else unchangedIntervals++
  }
  return Object.freeze({ metric, first, current: values.at(-1) ?? first,
    min: values.length ? Math.min(...values) : 0, max: values.length ? Math.max(...values) : 0,
    higherIntervals, lowerIntervals, unchangedIntervals, observations: values.length,
    higherFromStart: values.filter(value => value > first).length,
    equalToStart: values.filter(value => value === first).length,
    lowerFromStart: values.filter(value => value < first).length })
})
const matchingAchievementTrendSamples = computed(() => {
  const start = achievementTrendWindow.value[0] ?? { earnedCount: 0, bestCount: 0 }
  const metric = achievementTrendMetric.value
  const rows = achievementTrendWindow.value.map((sample, offset) => {
    const index = achievementTrendBaselineIndex.value + offset
    const relation = sample[metric] - start[metric]
    const omittedBoundary = achievementTrendSamplesOmitted.value && index === 1 && achievementTrendBaselineIndex.value === 0
    const matches = achievementTrendRelation.value === 'all'
      || (achievementTrendRelation.value === 'higher' && relation > 0)
      || (achievementTrendRelation.value === 'same' && relation === 0)
      || (achievementTrendRelation.value === 'lower' && relation < 0)
    return matches ? Object.freeze({ index, label: achievementTrendBaselineOptions.value[index] ?? `留存样本 ${index + 1}`,
      sample, earnedDelta: sample.earnedCount - start.earnedCount, bestDelta: sample.bestCount - start.bestCount,
      metricDelta: relation, omittedBoundary }) : null
  }).filter((row): row is NonNullable<typeof row> => row !== null)
  return Object.freeze(rows)
})
const achievementTrendShape = computed(() => {
  const values = achievementTrendWindow.value.map(sample => sample[achievementTrendMetric.value])
  const changes = achievementTrendIntervals.value
  let reversals = 0
  let previousDirection = 0
  let flatRun = 0
  let flatStart = 0
  let longestFlatIntervals = 0
  let longestFlatStart = -1
  for (const [offset, delta] of changes.entries()) {
    if (delta === null) { previousDirection = 0; flatRun = 0; continue }
    const direction = Math.sign(delta)
    if (direction !== 0 && previousDirection !== 0 && direction !== previousDirection) reversals++
    if (direction !== 0) {
      previousDirection = direction
      flatRun = 0
    } else {
      if (!flatRun) flatStart = offset
      flatRun++
      if (flatRun > longestFlatIntervals) {
        longestFlatIntervals = flatRun
        longestFlatStart = flatStart
      }
    }
  }
  const start = achievementTrendBaselineIndex.value
  const flatFromIndex = longestFlatStart < 0 ? -1 : start + longestFlatStart
  const flatToIndex = flatFromIndex < 0 ? -1 : flatFromIndex + longestFlatIntervals
  const minimum = values.length ? Math.min(...values) : 0
  const maximum = values.length ? Math.max(...values) : 0
  const minAt = values.flatMap((value, offset) => value === minimum ? [start + offset] : [])
  const maxAt = values.flatMap((value, offset) => value === maximum ? [start + offset] : [])
  return Object.freeze({
    largestObservedRise: Math.max(0, ...changes.filter((delta): delta is number => delta !== null)),
    largestObservedDrop: Math.abs(Math.min(0, ...changes.filter((delta): delta is number => delta !== null))),
    reversals,
    distinctValues: new Set(values).size,
    intervalCount: changes.filter(delta => delta !== null).length,
    omittedBoundaries: changes.filter(delta => delta === null).length,
    netChange: (values.at(-1) ?? 0) - (values[0] ?? 0),
    longestFlatIntervals,
    longestFlatSamples: longestFlatIntervals ? longestFlatIntervals + 1 : 0,
    longestFlatFrom: flatFromIndex < 0 ? '' : achievementTrendBaselineOptions.value[flatFromIndex] ?? `留存样本 ${flatFromIndex + 1}`,
    longestFlatTo: flatToIndex < 0 ? '' : achievementTrendBaselineOptions.value[flatToIndex] ?? `留存样本 ${flatToIndex + 1}`,
    minLabels: minAt.map(index => achievementTrendBaselineOptions.value[index] ?? `留存样本 ${index + 1}`),
    maxLabels: maxAt.map(index => achievementTrendBaselineOptions.value[index] ?? `留存样本 ${index + 1}`),
  })
})
const achievementTrendDistribution = computed(() => {
  const samples = achievementTrendWindow.value
  const counts = new Map<number, { value: number; observations: number; firstIndex: number; lastIndex: number }>()
  samples.forEach((sample, offset) => {
    const value = sample[achievementTrendMetric.value]
    const index = achievementTrendBaselineIndex.value + offset
    const existing = counts.get(value)
    if (existing) {
      existing.observations++
      existing.lastIndex = index
    } else {
      counts.set(value, { value, observations: 1, firstIndex: index, lastIndex: index })
    }
  })
  return Object.freeze([...counts.values()].sort((left, right) => left.value - right.value).map(row => Object.freeze({
    ...row,
    percent: samples.length ? Math.round(row.observations / samples.length * 100) : 0,
    firstLabel: achievementTrendBaselineOptions.value[row.firstIndex] ?? `留存样本 ${row.firstIndex + 1}`,
    lastLabel: achievementTrendBaselineOptions.value[row.lastIndex] ?? `留存样本 ${row.lastIndex + 1}`,
  })))
})
// Ranges and interval directions derive only from retained aggregate snapshots.
const retainedAchievementTrend = computed(() => Object.freeze(achievementTrendMetrics.map(({ key, label }) => {
  const values = achievementTrendWindow.value.map(sample => sample[key])
  const current = values.at(-1) ?? 0, previous = values.at(-2) ?? current
  const omittedBoundary = achievementTrendSamplesOmitted.value && achievementTrendBaselineIndex.value === 0 && values.length === 2
  return Object.freeze({ key, label, previous, current, delta: omittedBoundary ? null : current - previous,
    min: values.length ? Math.min(...values) : 0, max: values.length ? Math.max(...values) : 0 })
})))
// Four-pair records and badges can be cleared separately. Only filter the list,
// keeping the game picker, next badge and share card on the full snapshot.
const wallFilters = [
  { key: 'badge', label: '按徽章筛选', choices: [
    { value: null, label: '全部徽章' }, { value: true, label: '已获得' }, { value: false, label: '待获得' },
  ] },
  { key: 'best', label: '按最佳纪录筛选', choices: [
    { value: null, label: '全部纪录' }, { value: true, label: '有纪录' }, { value: false, label: '无纪录' },
  ] },
] as const
const wallScopeChoices = [
  { value: 'all', label: '全部范围' }, { value: 'local', label: '本机保存' },
  { value: 'temporary', label: '临时保留' }, { value: 'none', label: '无纪录' },
] as const
const wallGameChoices = Object.freeze([
  Object.freeze({ value: 'all' as const, label: '全部游戏' }),
  ...Object.entries(catalog).map(([value, { label }]) => Object.freeze({ value: value as PanelGameId, label })),
])
type WallFilter = typeof wallFilters[number]['key']
type WallScopeFilter = typeof wallScopeChoices[number]['value']
type WallGameFilter = typeof wallGameChoices[number]['value']
const wallAchievementStates = Object.freeze(['all', 'earned', 'pending'] as const)
type WallAchievementState = typeof wallAchievementStates[number]
type WallFilterKey = WallFilter | 'scope' | 'game' | 'state'
type AchievementManagement = 'catalog' | 'earned-first' | 'pending-first'
const wallFilter = ref<Record<WallFilter, boolean | null> & { scope: WallScopeFilter; game: WallGameFilter; state: WallAchievementState }>({ badge: null, best: null, scope: 'all', game: 'all', state: 'all' })
const achievementManagement = ref<AchievementManagement>('catalog')
type AchievementExportRow = Readonly<{ id: PanelGameId; label: string; badge: string; goal: string; rule: string; earned: boolean; best: number | null; scope: string | null }>
type AchievementExport =
  | Readonly<{ version: 1; kind: 'achievement-catalog'; rows: readonly Readonly<{ id: PanelGameId; earned: boolean; best: number | null; scope: string | null }>[]; summary: Readonly<{ games: number; earned: number; recorded: number }> }>
  | Readonly<{ version: 2; kind: 'achievement-catalog'; selection: 'visible'; rows: readonly AchievementExportRow[]; summary: Readonly<{ games: number; earned: number; pending: number; recorded: number }> }>
type AchievementExportPreview = Readonly<{ selection: 'all' | 'visible'; rows: readonly AchievementExportRow[]; summary: Readonly<{ games: number; earned: number; pending: number; recorded: number }>; payload: AchievementExport }>
const achievementExportPreview = ref<AchievementExportPreview | null>(null)
const achievementExportStatus = ref('')
let achievementExportUrl = ''
let achievementExportRevision = 0
function clearAchievementExport(): void {
  achievementExportRevision++
  if (achievementExportUrl) URL.revokeObjectURL(achievementExportUrl)
  achievementExportUrl = ''
  achievementExportPreview.value = null
  achievementExportStatus.value = ''
}
watch([wall, wallFilter, achievementManagement, ready, composing, () => props.available], () => { if (achievementExportPreview.value || achievementExportUrl) clearAchievementExport() }, { flush: 'sync' })
function achievementExportClick(action: 'preview' | 'cancel' | 'confirm', selection: 'all' | 'visible' = 'all') {
  const captured = action === 'confirm' ? achievementExportPreview.value : null
  const revision = achievementExportRevision, snapshot = wall.value, rowsSnapshot = selection === 'visible' ? visibleAchievements.value : snapshot.rows
  return (event: MouseEvent & { isComposing?: boolean; keyCode?: number }): void => {
    if (!usable() || !props.isCurrentGame() || revision !== achievementExportRevision || snapshot !== wall.value
      || rowsSnapshot !== (selection === 'visible' ? visibleAchievements.value : snapshot.rows)
      || event?.type !== 'click' || event.isTrusted !== true || event.defaultPrevented || event.isComposing || event.keyCode === 229) return
    if (action === 'cancel') { clearAchievementExport(); return }
    if (action === 'preview') {
      const rows = Object.freeze(rowsSnapshot.map(row => Object.freeze({ id: row.id, label: catalog[row.id].label, badge: catalog[row.id].badge,
        goal: row.goal, rule: row.rule, earned: row.earned, best: row.best, scope: row.scope })))
      const earned = rows.filter(row => row.earned).length
      const summary = Object.freeze({ games: rows.length, earned, pending: rows.length - earned, recorded: rows.filter(row => row.best !== null).length })
      const payload: AchievementExport = selection === 'all'
        ? Object.freeze({ version: 1, kind: 'achievement-catalog', rows: Object.freeze(rowsSnapshot.map(row => Object.freeze({ id: row.id, earned: row.earned, best: row.best, scope: row.scope }))),
          summary: Object.freeze({ games: summary.games, earned: summary.earned, recorded: summary.recorded }) })
        : Object.freeze({ version: 2, kind: 'achievement-catalog', selection: 'visible', rows, summary })
      achievementExportPreview.value = Object.freeze({ selection, rows, summary, payload })
      achievementExportStatus.value = `已准备${selection === 'all' ? '全部七款' : '当前可见'}游戏成就 JSON 预览；尚未下载。`
      return
    }
    if (action !== 'confirm' || !captured || captured !== achievementExportPreview.value || captured.selection !== selection) return
    if (achievementExportUrl) URL.revokeObjectURL(achievementExportUrl)
    try {
      achievementExportUrl = URL.createObjectURL(new Blob([JSON.stringify(captured.payload)], { type: 'application/json;charset=utf-8' }))
      const anchor = document.createElement('a')
      anchor.href = achievementExportUrl
      anchor.download = captured.selection === 'all' ? 'maimai-achievements-v1.json' : 'maimai-achievements-v2-visible.json'
      anchor.click()
      if (!usable() || captured !== achievementExportPreview.value) { clearAchievementExport(); return }
      achievementExportPreview.value = null
      achievementExportStatus.value = `已发起${captured.selection === 'all' ? '完整图鉴' : '当前筛选'}成就 JSON 下载；仅含固定成就条件、最佳成绩与范围，不含牌局、身份或时间。`
    } catch {
      clearAchievementExport()
      if (usable()) achievementExportStatus.value = '未能导出成就，请重试。'
    }
  }
}
const ACHIEVEMENT_MANAGEMENT_OPTIONS = Object.freeze([
  Object.freeze({ value: 'catalog' as const, label: '图鉴顺序' }),
  Object.freeze({ value: 'pending-first' as const, label: '待获得优先' }),
  Object.freeze({ value: 'earned-first' as const, label: '已获得优先' }),
])
function setAchievementManagement(value: AchievementManagement): void {
  if (!usable() || !props.isCurrentGame() || !ACHIEVEMENT_MANAGEMENT_OPTIONS.some(option => option.value === value)) return
  achievementManagement.value = value
}
function achievementManagementClick(value: AchievementManagement) {
  const filter = wallFilter.value, management = achievementManagement.value, generation = roundGeneration.value, revision = wallFilterRevision
  return (event: MouseEvent & { isComposing?: boolean; keyCode?: number }): void => {
    if (!usable() || !props.isCurrentGame() || filter !== wallFilter.value || management !== achievementManagement.value || generation !== roundGeneration.value
      || revision !== wallFilterRevision || event?.type !== 'click' || event.isTrusted !== true || event.isComposing || event.keyCode === 229) return
    setAchievementManagement(value)
  }
}
function clearWallFilter(key: WallFilterKey): void {
  if (!usable() || !props.isCurrentGame()) return
  if (key === 'badge' || key === 'best') wallFilter.value = { ...wallFilter.value, [key]: null }
  else wallFilter.value = { ...wallFilter.value, [key]: 'all' }
}
const activeWallFilterControls = computed<readonly Readonly<{ key: WallFilterKey; label: string }>[]>(() => {
  const { badge, best, scope, game, state } = wallFilter.value
  return [
    ...(badge === null ? [] : [{ key: 'badge' as const, label: `徽章：${badge ? '已获得' : '待获得'}` }]),
    ...(best === null ? [] : [{ key: 'best' as const, label: `纪录：${best ? '有纪录' : '无纪录'}` }]),
    ...(scope === 'all' ? [] : [{ key: 'scope' as const, label: `范围：${wallScopeChoices.find(choice => choice.value === scope)!.label}` }]),
    ...(state === 'all' ? [] : [{ key: 'state' as const, label: `状态：${state === 'earned' ? '已获得' : '待获得'}` }]),
    ...(game === 'all' ? [] : [{ key: 'game' as const, label: `游戏：${catalog[game].label}` }]),
  ]
})
type WallRow = (typeof wall.value.rows)[number]
function recordScope(row: WallRow): Exclude<WallScopeFilter, 'all'> {
  return row.best === null ? 'none' : row.scope === '本机' ? 'local' : 'temporary'
}
const matchingAchievementStates = computed(() => {
  const { badge, best, scope } = wallFilter.value
  const rows = wall.value.rows.filter(row => (badge === null || row.earned === badge)
    && (best === null || (row.best !== null) === best)
    && (scope === 'all' || recordScope(row) === scope)
    && (wallFilter.value.game === 'all' || row.id === wallFilter.value.game))
  const earned = rows.filter(row => row.earned).length
  return Object.freeze({ all: rows.length, earned, pending: rows.length - earned })
})
const matchingAchievements = computed(() => {
  const { badge, best, scope, state } = wallFilter.value
  return wall.value.rows.filter(row => (badge === null || row.earned === badge)
    && (best === null || (row.best !== null) === best)
    && (scope === 'all' || recordScope(row) === scope)
    && (state === 'all' || (state === 'earned' ? row.earned : !row.earned)))
})
const visibleAchievements = computed(() => {
  const rows = matchingAchievements.value.filter(row => wallFilter.value.game === 'all' || row.id === wallFilter.value.game)
  if (achievementManagement.value === 'catalog') return rows
  return rows.slice().sort((left, right) => {
    const leftPriority = left.earned === (achievementManagement.value === 'earned-first') ? 0 : 1
    const rightPriority = right.earned === (achievementManagement.value === 'earned-first') ? 0 : 1
    return leftPriority - rightPriority || wall.value.rows.indexOf(left) - wall.value.rows.indexOf(right)
  })
})
function wallGameCount(game: WallGameFilter): number {
  return game === 'all' ? matchingAchievements.value.length : Number(matchingAchievements.value.some(row => row.id === game))
}
function wallStats(rows: readonly WallRow[]): string {
  const counts = { local: 0, temporary: 0, none: 0 }
  let earned = 0
  for (const row of rows) {
    counts[recordScope(row)]++
    if (row.earned) earned++
  }
  return `${rows.length} 款 · 已获徽章 ${earned}，待获 ${rows.length - earned} · 有纪录 ${rows.length - counts.none}（本机保存 ${counts.local}，临时保留 ${counts.temporary}），无纪录 ${counts.none}`
}
const allStats = computed(() => wallStats(wall.value.rows))
const filteredStats = computed(() => wallStats(visibleAchievements.value))
type WallStatsScope = Exclude<WallScopeFilter, 'all'> | 'total'
type WallStatsRow = Readonly<{
  scope: WallStatsScope
  label: string
  games: number
  earned: number
  pending: number
  recorded: number
  noRecord: number
  earnedPercent: number
}>
const wallStatsScopes = Object.freeze([
  Object.freeze({ scope: 'local' as const, label: '本机保存' }),
  Object.freeze({ scope: 'temporary' as const, label: '临时保留' }),
  Object.freeze({ scope: 'none' as const, label: '无纪录' }),
])
function wallStatsBreakdown(rows: readonly WallRow[]): readonly WallStatsRow[] {
  const build = (scope: WallStatsScope, label: string, scopedRows: readonly WallRow[]): WallStatsRow => {
    const games = scopedRows.length
    const earned = scopedRows.reduce((count, row) => count + Number(row.earned), 0)
    const recorded = scopedRows.reduce((count, row) => count + Number(row.best !== null), 0)
    return Object.freeze({
      scope, label, games, earned, pending: games - earned, recorded, noRecord: games - recorded,
      earnedPercent: games ? Math.round((earned / games) * 100) : 0,
    })
  }
  return Object.freeze([
    ...wallStatsScopes.map(({ scope, label }) => build(scope, label, rows.filter(row => recordScope(row) === scope))),
    build('total', '合计', rows),
  ])
}
const STATISTICS_MANAGEMENT = Object.freeze([
  { key: 'section', label: '统计表范围', choices: [
    { value: 'both', label: '全部与筛选对照' }, { value: 'all', label: '仅全部游戏' }, { value: 'filtered', label: '仅当前筛选' },
  ] },
  { key: 'empty', label: '统计空范围', choices: [
    { value: 'show', label: '保留零款范围' }, { value: 'hide', label: '隐藏零款范围' },
  ] },
  { key: 'order', label: '统计范围顺序', choices: [
    { value: 'scope', label: '默认范围顺序' }, { value: 'games', label: '游戏数多的优先' },
  ] },
] as const)
const statisticsManagement = ref({ section: 'both' as 'both' | 'all' | 'filtered', empty: 'show' as 'show' | 'hide', order: 'scope' as 'scope' | 'games' })
let statisticsManagementRevision = 0
const wallStatistics = computed(() => {
  const management = statisticsManagement.value
  const sections = [
    { key: 'all' as const, title: '全部七款游戏统计', rows: wallStatsBreakdown(wall.value.rows) },
    ...(hasWallFilters.value ? [{ key: 'filtered' as const, title: '当前筛选结果统计', rows: wallStatsBreakdown(visibleAchievements.value) }] : []),
  ]
  if (management.section === 'filtered' && !sections.some(section => section.key === 'filtered')) {
    sections.push({ key: 'filtered', title: '当前筛选结果统计', rows: wallStatsBreakdown(visibleAchievements.value) })
  }
  return Object.freeze(sections.filter(section => management.section === 'both' || section.key === management.section).map(section => {
    const rows = section.rows.filter(row => row.scope !== 'total' && (management.empty === 'show' || row.games > 0))
    if (management.order === 'games') rows.sort((left, right) => right.games - left.games || wallStatsScopes.findIndex(row => row.scope === left.scope) - wallStatsScopes.findIndex(row => row.scope === right.scope))
    // The total is always visible, including a real zero-result filter; never widen it to all games.
    return Object.freeze({ ...section, rows: Object.freeze([...rows, section.rows.at(-1)!]) })
  }))
})
function statisticsManagementClick(key: keyof typeof statisticsManagement.value, value: string) {
  const management = statisticsManagement.value, snapshot = wallStatistics.value, revision = statisticsManagementRevision
  return (event: MouseEvent & { isComposing?: boolean; keyCode?: number }): void => {
    if (!usable() || !props.isCurrentGame() || management !== statisticsManagement.value || snapshot !== wallStatistics.value
      || revision !== statisticsManagementRevision || event?.type !== 'click' || event.isTrusted !== true || event.defaultPrevented
      || event.isComposing || event.keyCode === 229 || !STATISTICS_MANAGEMENT.find(group => group.key === key)?.choices.some(choice => choice.value === value)) return
    statisticsManagement.value = Object.freeze({ ...management, [key]: value })
  }
}
const wallStatisticsExportPreview = ref<Readonly<{ version: 1; kind: 'game-statistics'; rows: readonly (WallStatsRow & { section: 'all' | 'filtered' })[] }> | null>(null)
const wallStatisticsExportStatus = ref('')
let wallStatisticsExportUrl = ''
let wallStatisticsExportRevision = 0
function clearWallStatisticsExport(): void {
  wallStatisticsExportRevision++
  if (wallStatisticsExportUrl) URL.revokeObjectURL(wallStatisticsExportUrl)
  wallStatisticsExportUrl = ''
  wallStatisticsExportPreview.value = null
  wallStatisticsExportStatus.value = ''
}
function wallStatisticsExportClick(action: 'preview' | 'cancel' | 'confirm') {
  const captured = action === 'confirm' ? wallStatisticsExportPreview.value : null
  const revision = wallStatisticsExportRevision, snapshot = wallStatistics.value
  return (event: MouseEvent & { isComposing?: boolean; keyCode?: number }): void => {
    if (!usable() || !props.isCurrentGame() || revision !== wallStatisticsExportRevision || snapshot !== wallStatistics.value
      || event?.type !== 'click' || event.isTrusted !== true || event.defaultPrevented || event.isComposing || event.keyCode === 229) return
    if (action === 'cancel') { clearWallStatisticsExport(); return }
    if (action === 'preview') {
      const rows = Object.freeze(snapshot.flatMap(stats => stats.rows.map(row => Object.freeze({ ...row, section: stats.key as 'all' | 'filtered' }))))
      wallStatisticsExportPreview.value = Object.freeze({ version: 1, kind: 'game-statistics', rows })
      wallStatisticsExportStatus.value = '已准备聚合统计 JSON 预览；尚未下载。'
      return
    }
    if (action !== 'confirm' || !captured || captured !== wallStatisticsExportPreview.value) return
    if (wallStatisticsExportUrl) URL.revokeObjectURL(wallStatisticsExportUrl)
    try {
      wallStatisticsExportUrl = URL.createObjectURL(new Blob([JSON.stringify(captured)], { type: 'application/json;charset=utf-8' }))
      const anchor = document.createElement('a')
      anchor.href = wallStatisticsExportUrl
      anchor.download = 'maimai-game-statistics-v1.json'
      anchor.click()
      if (!usable() || captured !== wallStatisticsExportPreview.value) { clearWallStatisticsExport(); return }
      wallStatisticsExportPreview.value = null
      wallStatisticsExportStatus.value = '已发起统计 JSON 下载；仅含当前统计投影的聚合数量与固定范围，不含单局成绩或身份。'
    } catch {
      clearWallStatisticsExport()
      if (usable()) wallStatisticsExportStatus.value = '未能导出统计，请重试。'
    }
  }
}
function filterWall(key: WallFilter, value: boolean | null): void {
  if (!usable() || !props.isCurrentGame() || !wallFilters.find(filter => filter.key === key)?.choices.some(choice => choice.value === value)) return
  wallFilter.value = { ...wallFilter.value, [key]: value }
}
function filterWallScope(value: WallScopeFilter): void {
  if (!usable() || !props.isCurrentGame() || !wallScopeChoices.some(choice => choice.value === value)) return
  wallFilter.value = { ...wallFilter.value, scope: value }
}
function filterWallState(value: WallAchievementState): void {
  if (!usable() || !props.isCurrentGame() || !wallAchievementStates.includes(value)) return
  wallFilter.value = { ...wallFilter.value, state: value }
}
function filterWallGame(choice: typeof wallGameChoices[number]): void {
  if (!usable() || !props.isCurrentGame() || !wallGameChoices.includes(choice)) return
  wallFilter.value = { ...wallFilter.value, game: choice.value }
}
let wallFilterRevision = 0
function wallFilterClick(action: () => void) {
  const filter = wallFilter.value, generation = roundGeneration.value, revision = wallFilterRevision
  return (event: MouseEvent & { isComposing?: boolean; keyCode?: number }): void => {
    if (!usable() || !props.isCurrentGame() || filter !== wallFilter.value || generation !== roundGeneration.value
      || revision !== wallFilterRevision || event?.type !== 'click' || event.isTrusted !== true || event.isComposing || event.keyCode === 229) return
    action()
  }
}
const activeWallFilterLabels = computed(() => {
  const { badge, best, scope, state, game } = wallFilter.value
  const labels: string[] = []
  if (badge !== null) labels.push(`徽章：${badge ? '已获得' : '待获得'}`)
  if (best !== null) labels.push(`纪录：${best ? '有纪录' : '无纪录'}`)
  if (scope !== 'all') labels.push(`范围：${wallScopeChoices.find(choice => choice.value === scope)!.label}`)
  if (state !== 'all') labels.push(`状态：${state === 'earned' ? '已获得' : '待获得'}`)
  if (game !== 'all') labels.push(`游戏：${catalog[game].label}`)
  return labels
})
const hasWallFilters = computed(() => activeWallFilterLabels.value.length > 0)
const wallFilterFeedback = computed(() => visibleAchievements.value.length
  ? `筛选结果 · ${visibleAchievements.value.length} / ${wall.value.rows.length} 款游戏${hasWallFilters.value ? ` · ${activeWallFilterLabels.value.join(' · ')}` : ''}`
  : `没有符合条件的游戏${hasWallFilters.value ? `（${activeWallFilterLabels.value.join(' · ')}）` : ''}，试试重置筛选。`)
function resetWallFilters(): void {
  if (!usable() || !props.isCurrentGame()) return
  wallFilter.value = { badge: null, best: null, scope: 'all', game: 'all', state: 'all' }
}
watch([wallStatistics, statisticsManagement, ready, composing, () => props.available], () => { if (wallStatisticsExportPreview.value || wallStatisticsExportUrl) clearWallStatisticsExport() }, { flush: 'sync' })
const bestMoves = computed(() => wall.value.memory.best)
function bestLabel(row: WallRow, showScope = false): string {
  if (row.best === null) return '暂无纪录'
  const prefix = showScope || row.scope === '本弹窗' ? row.scope : '最佳'
  return `${prefix} ${row.best} ${catalog[row.id].unit}`
}
function recordPuzzleBest(game: PuzzleGameId, score: number): void {
  if (!usable() || !props.isCurrentGame() || gameId.value !== game || !isPuzzleScore(game, score)) return
  // Another tab may have improved this game since the dialog opened.
  const stored = readBest(game)
  const best = Math.min(score, puzzleBests.value[game] ?? Infinity, stored ?? Infinity)
  puzzleBests.value[game] = best
  if (stored === best || safeStorage.set(puzzleBestKey(game), String(best))) unsaved.value.delete(game)
  else unsaved.value.add(game)
}
const confirmingRecordReset = ref(false)
let resetGeneration = 0
function cancelRecordReset(): void { confirmingRecordReset.value = false; resetGeneration++ }
const id = useId()
const panel = ref<HTMLDialogElement>()
// Only explicit advancement keeps an actually won level. Restart retains the
// current board's level but discards its series score, never blocking later play.
let priorLevels: number[] = []
function seriesScore(level: number, score: number): number | null {
  return priorLevels.length === level ? priorLevels.reduce((sum, value) => sum + value, score) : null
}
const gameId = ref<PanelGameId>('memory')
const yarnSort = ref<YarnSortRound | null>(null)
const yarnSource = ref<number | null>(null)
const yarnNotice = ref('')
const yarnRules = '毛线归筐：先选来源筐，再选目标筐，每次只移动最上方一球。只能放进空筐或相同图案的球上，每筐最多三球。把每种图案各归成一整筐即过关；共三关，每关 40 步，不计时。选中来源后再点一次可取消；走不通可重开本关。'
function yarnLabel(pattern: YarnSortPattern): string { return MEMORY_PAIRS.find(pair => pair.id === pattern)!.label }
function yarnPath(pattern: YarnSortPattern): string { return MEMORY_PAIRS.find(pair => pair.id === pattern)!.path }
const maze = ref<MazeRound | null>(null)
let mazeSeed = 1
const sliding = ref<SlidingRound | null>(null)
const slidingScores = ref<number[]>([])
const playGarden = computed(() => Math.min(3, dailyScores.value.length + slidingScores.value.length))
const daily = ref<DailyLightsRound | null>(null)
const dailyScores = ref<number[]>([])
const dailyDay = ref<string | null>(null)
const confirmingDailyReset = ref(false)
const dailyBest = computed(() => dailyScores.value.length ? { day: dailyDay.value, moves: dailyScores.value[0]! } : null)
const dailyRules = '每日熄灯：点击一格会翻转自己及上下左右邻格，27 步内全部熄灭即成功，不计时。按浏览器本地日期生成，同一天重开同题；日期改变后下次操作使旧题失效，需手动重开。不是服务器每日赛事。'
const round = ref<MemoryRound | null>(null)
const challenge = ref<MemoryChallengeRound | null>(null)
const challengeBestStreak = computed(() => challenge.value?.bestStreak ?? 0)
const challengeReward = computed(() => challengeBestStreak.value >= 4 ? '四连彩带' : challengeBestStreak.value >= 3 ? '三连花签' : challengeBestStreak.value >= 2 ? '双叶纸饰' : '')
const sequence = ref<SequenceRound | null>(null)
const currentRound = computed(() => round.value ?? challenge.value ?? daily.value ?? sliding.value ?? maze.value ?? yarnSort.value ?? sequence.value)
const badgeProgress = computed(() => {
  const { rows } = wall.value
  const next = rows.find(row => row.id === gameId.value && !row.earned) ?? rows.find(row => !row.earned)
  if (!next) return '已获得全部游戏徽章。'
  const { label, badge } = catalog[next.id]
  const hint = next.id === gameId.value && currentRound.value
    ? gameBadgeProgress(currentRound.value, priorLevels.length, dailyDay.value)
    : `尚未开始本局；目标是${next.goal}`
  return `下一枚徽章「${badge}」 · ${label} · ${hint}。`
})
const keepsake = computed(() => sequenceKeepsake(sequence.value))
const keepsakeOpen = ref(false)
const roundGeneration = ref(0)
const yarnPushOpen = ref(false)
const yarnPushEntryId = `${id}-yarn-push-entry`
function toggleYarnPush(event: MouseEvent & { isComposing?: boolean; keyCode?: number }): void {
  if (!usable() || !props.isCurrentGame() || event?.isTrusted !== true || event.defaultPrevented || event.isComposing || event.keyCode === 229) return
  yarnPushOpen.value = !yarnPushOpen.value
}
function yarnPushDisclosure(event: Event): void {
  const details = event.target as HTMLDetailsElement
  if (!details?.open) yarnPushOpen.value = false
}
function yarnPushKeepsake(boardId: unknown, report: (result: 'added' | 'duplicate' | 'full' | 'invalid' | 'disposed') => void): void {
  if (!usable() || !props.isCurrentGame() || !yarnPushOpen.value
    || !['porch', 'window', 'alcove'].includes(boardId as string)) { report('invalid'); return }
  const expected = roundGeneration.value
  emit('replay-keepsake', boardId as YarnPushBoardId, result => {
    if (expected !== roundGeneration.value || !usable() || !props.isCurrentGame() || !yarnPushOpen.value) {
      report('invalid')
      return
    }
    report(result)
  })
}
watch([
  achievementTrend, selectedAchievementTrendBaseline, selectedAchievementTrendEnd,
  achievementTrendRange, achievementTrendMetric, achievementTrendRelation, composing,
], () => { achievementTrendBaselineRevision++ }, { flush: 'sync' })
watch([wallFilter, achievementManagement, roundGeneration, ready, () => props.available, composing],
  () => { wallFilterRevision++ }, { flush: 'sync' })
watch(statisticsManagement, () => { statisticsManagementRevision++ }, { flush: 'sync' })
watch([ready, composing, () => props.available], () => { statisticsManagementRevision++ }, { flush: 'sync' })
watch(() => [wall.value.earnedCount, wall.value.bestCount] as const, recordAchievementTrend, { flush: 'sync' })
// Present the choices out of order; the authored answer never sets button order.
const sequenceChoices = [SEQUENCE_STEPS[2]!, SEQUENCE_STEPS[0]!, SEQUENCE_STEPS[3]!, SEQUENCE_STEPS[1]!]
const status = computed(() => {
  if (gameId.value === 'yarn-sort') {
    const game = yarnSort.value
    if (!game) return '点击“开始归筐”，先选来源筐，再选目标筐。'
    const progress = `第 ${game.level + 1} / ${YARN_SORT_LEVELS.length} 关 · ${YARN_SORT_LEVELS[game.level]!.name} · ${game.moves} / ${YARN_SORT_MAX_MOVES} 步。`
    if (game.phase === 'won') return `${progress}${game.level + 1 === YARN_SORT_LEVELS.length ? '三关归筐完成！' : '归筐成功！可手动开始下一关。'}`
    if (game.phase === 'exhausted') return `${progress}步数已用完，可重新开始本关。`
    return `${progress}${yarnNotice.value || (yarnSource.value === null ? '请选择有球的来源筐。' : `已选第 ${yarnSource.value + 1} 筐，请选择目标筐；再点来源可取消。`)}`
  }
  if (gameId.value === 'maze') return maze.value ? `已收集 ${maze.value.collected.length} / 3 个毛线球 · ${maze.value.moves} / ${MAZE_MAX_MOVES} 步${maze.value.phase === 'won' ? ' · 找齐毛线球了！' : maze.value.phase === 'exhausted' ? ' · 步数已用完' : ' · 帮麦麦在小屋里寻宝'}` : '开始后用方向键帮麦麦寻找三个毛线球。'
  if (gameId.value === 'sliding') return sliding.value ? `已移动 ${sliding.value.moves} / ${SLIDING_MAX_MOVES} 步 · ${sliding.value.phase === 'won' ? '拼图完成' : sliding.value.phase === 'exhausted' ? '请重新开始' : '把数字按 1–8 排好，空格在最后'}` : '点击开始，移动空格旁的数字。'
  if (gameId.value === 'daily-lights') {
    const game = daily.value
    if (!game) return '准备好后点击“开始每日熄灯”。'
    if (game.phase === 'expired') return '本地日期已变化，这一题已失效；点击重新开始读取今天的题目。'
    const progress = `还亮着 ${litCellCount(game)} 格，已走 ${game.moves} / ${DAILY_LIGHTS_MAX_MOVES} 步。`
    if (game.phase === 'won') return `今日熄灯完成！${progress}${dailyBest.value?.day === game.day ? ` 本页最佳 ${dailyBest.value.moves} 步。` : ''}`
    if (game.phase === 'exhausted') return `步数已用完，请重新开始今天的题目。${progress}`
    return `${game.moves ? '继续点按相邻灯格。' : '把九格灯全部熄灭。'}${progress}`
  }
  if (gameId.value === 'memory-challenge') {
    const game = challenge.value
    if (!game) return '准备好后点击“开始挑战”。六对卡片最多可尝试配对二十四次，不计时。'
    const progress = `已配对 ${game.matched.length / 2} / 6，尝试 ${game.moves} / ${MEMORY_CHALLENGE_MAX_MOVES} 次。`
    if (game.phase === 'won') return `六对全部找到！本轮最好连续配对 ${game.bestStreak} 对。${progress}`
    if (game.phase === 'exhausted') return `挑战次数已用完，请重新开始。${progress}`
    if (game.phase === 'mismatch') return `两张图案不同，记住后点击盖回继续。${progress}`
    return `${game.revealed.length ? '再找一张相同图案。' : '挑战六对记忆。'}${progress}`
  }
  if (gameId.value === 'sequence') {
    const game = sequence.value
    if (!game) return '准备好后点击“开始排序”。没有倒计时，可以慢慢想。'
    const progress = `已排好 ${game.order.length} / ${SEQUENCE_STEPS.length} 步，尝试 ${game.attempts} 次。`
    if (game.phase === 'won') return `顺序正确！本轮获得「${keepsake.value?.name}」，可展开纸上小景。${game.level + 1 === SEQUENCE_LEVELS.length ? '本次三关已完成。' : '点击“开始下一关”继续。'}${progress}`
    if (game.phase === 'exhausted') return `本轮已达到最多 ${SEQUENCE_MAX_ATTEMPTS} 次尝试，请重新开始。${progress}`
    if (game.phase === 'incorrect') return `顺序还不对，记住这次排列后点击“重新排序”。${progress}`
    return `${game.order.length ? '继续选择下一步，或撤回最后一步。' : '请按麦麦的日常动作顺序排列。'}${progress}`
  }
  const game = round.value
  if (!game) return '准备好后点击“开始翻牌”。没有倒计时，可以慢慢想。'
  const progress = `已配对 ${game.matched.length / 2} / ${MEMORY_PAIR_COUNT}，尝试 ${game.moves} 次。`
  if (game.phase === 'won') return `全部配对成功！麦麦陪你完成了这一轮。${progress}`
  if (game.phase === 'mismatch') return `这两张不同，记住它们后点击“盖回两张，继续”。${progress}`
  return `${game.revealed.length ? '再翻一张，找相同的图案。' : '请选择两张卡片。'}${progress}`
})
const privacy = computed(() => gameId.value === 'memory'
  ? '完整胜局会在本机徽章中记录是否完成，并在本页临时排行榜留下匿名尝试次数。刷新或离页清空排行，不保存牌局。四对历史最佳可单独清空。关闭、切到后台或离开即清空本轮牌局。'
  : '每种游戏只在本机保存一个最低分数，不上传。换游戏清空本轮，关闭或切到后台清空临时榜和纸饰。不会获得四对记忆徽章或增加陪伴进度。')
let seed = 1
let completed = false
let closed = false
let locked = false
let opener: HTMLElement | null = null
let previousOverflow = ''

function usable(): boolean {
  return ready.value && !closed && !!panel.value?.open && props.available && !composing.value && !document.hidden
}
function invalidateRound(): void {
  cancelRecordReset()
  roundGeneration.value += 1
  round.value = null
  sequence.value = null
  challenge.value = null
  daily.value = null
  sliding.value = null
  maze.value = null
  yarnSort.value = null
  yarnSource.value = null
  yarnNotice.value = ''
  keepsakeOpen.value = false
  completed = false
}
function selectGame(next: PanelGameId): void {
  if (!usable()) return
  yarnPushOpen.value = false
  if (gameId.value === next) return
  priorLevels = []
  gameId.value = next
  invalidateRound()
}
function start(expectedGeneration = roundGeneration.value): void {
  if (!usable() || expectedGeneration !== roundGeneration.value) return
  yarnPushOpen.value = false
  const level = sequence.value?.level ?? 0
  const yarnLevel = yarnSort.value?.level ?? 0
  priorLevels = []
  invalidateRound()
  if (gameId.value === 'yarn-sort') { yarnSort.value = createYarnSortRound(yarnLevel); return }
  if (gameId.value === 'sliding') { sliding.value = createSlidingRound(seed++); return }
  if (gameId.value === 'maze') { maze.value = createMazeRound(mazeSeed++); return }
  if (gameId.value === 'daily-lights') daily.value = createDailyLightsRound(dailyDate())
  else if (gameId.value === 'sequence') sequence.value = createSequenceRound(level)
  else if (gameId.value === 'memory-challenge') {
    challenge.value = createMemoryChallengeRound(seed)
    seed = (seed + 1) >>> 0
  } else {
    round.value = createMemoryRound(seed)
    seed = (seed + 1) >>> 0
  }
}
function dailyDate(): Date {
  const date = new Date()
  const day = dailyGameDay(date)
  if (dailyDay.value !== day) {
    confirmingDailyReset.value = false
    dailyDay.value = day
    dailyScores.value = []
  }
  return date
}
function resetDailyClick(generation: number, confirm = false): () => void {
  return () => {
    if (!usable() || gameId.value !== 'daily-lights' || generation !== roundGeneration.value) return
    dailyDate()
    if (!confirm) { confirmingDailyReset.value = true; return }
    if (!confirmingDailyReset.value) return
    dailyScores.value = []
    confirmingDailyReset.value = false
  }
}
function dailyClick(index: number, generation: number): () => void {
  return () => {
    if (!usable() || gameId.value !== 'daily-lights' || generation !== roundGeneration.value || !daily.value) return
    const before = daily.value
    const after = pressDailyLight(before, index, dailyDate())
    daily.value = after
    if (after !== before && after.phase === 'won') {
      dailyScores.value = [...dailyScores.value, after.moves].sort((a, b) => a - b).slice(0, 5)
      recordPuzzleBest('daily-lights', after.moves)
    }
    // Deliberately no completed event: owner memory/sequence bookkeeping is unrelated.
  }
}
function yarnClick(index: number, generation: number): () => void {
  return () => {
    if (!usable() || gameId.value !== 'yarn-sort' || generation !== roundGeneration.value || yarnSort.value?.phase !== 'playing') return
    const game = yarnSort.value
    if (!Number.isInteger(index) || !game.baskets[index]) return
    // Every selection invalidates detached callbacks, including a queued second destination click.
    roundGeneration.value++
    yarnNotice.value = ''
    if (yarnSource.value === index) { yarnSource.value = null; return }
    if (yarnSource.value === null) {
      if (game.baskets[index]!.length) yarnSource.value = index
      else yarnNotice.value = '空筐没有球，请先选有球的来源筐。'
      return
    }
    const next = moveYarnBall(game, yarnSource.value, index)
    if (next === game) { yarnNotice.value = '不能放入：目标筐需有空位，且为空筐或顶球图案相同。来源保持选中。'; return }
    yarnSort.value = next
    yarnSource.value = null
    if (next.phase === 'won' && next.level + 1 === YARN_SORT_LEVELS.length) {
      const score = seriesScore(next.level, next.moves)
      if (score !== null) recordPuzzleBest('yarn-sort', score)
    }
  }
}
function yarnNextClick(generation: number): () => void {
  return () => {
    if (!usable() || gameId.value !== 'yarn-sort' || generation !== roundGeneration.value || !yarnSort.value) return
    const next = nextYarnSortLevel(yarnSort.value)
    if (next === yarnSort.value) return
    if (priorLevels.length === yarnSort.value.level) priorLevels.push(yarnSort.value.moves)
    invalidateRound()
    yarnSort.value = next
  }
}
function mazeClick(direction: 'up' | 'right' | 'down' | 'left', generation: number): () => void {
  return () => {
    if (!usable() || gameId.value !== 'maze' || generation !== roundGeneration.value || !maze.value) return
    const before = maze.value
    const after = moveMazeCat(before, direction)
    maze.value = after
    if (after !== before && after.phase === 'won') recordPuzzleBest('maze', after.moves)
  }
}
function slideClick(index: number, generation: number): () => void {
  return () => {
    if (!usable() || gameId.value !== 'sliding' || generation !== roundGeneration.value || !sliding.value) return
    const before = sliding.value
    const after = moveSlidingTile(before, index)
    sliding.value = after
    if (after !== before && after.phase === 'won') {
      slidingScores.value = [...slidingScores.value, after.moves].sort((a, b) => a - b).slice(0, 5)
      recordPuzzleBest('sliding', after.moves)
    }
  }
}
function flipChallenge(index: number, expectedGeneration = roundGeneration.value): void {
  if (!usable() || gameId.value !== 'memory-challenge' || expectedGeneration !== roundGeneration.value || !challenge.value) return
  const before = challenge.value
  const after = flipMemoryChallengeCard(before, index)
  challenge.value = after
  if (after !== before && after.phase === 'won' && !completed) {
    completed = true
    recordPuzzleBest('memory-challenge', after.moves)
    if (props.isCurrentGame()) emit('completed', 'memory-challenge', after.moves)
  }
}
function continueChallenge(expectedGeneration = roundGeneration.value): void {
  if (usable() && gameId.value === 'memory-challenge' && expectedGeneration === roundGeneration.value && challenge.value) challenge.value = concealMemoryChallengeMismatch(challenge.value)
}
function flip(index: number, expectedGeneration = roundGeneration.value): void {
  if (!usable() || gameId.value !== 'memory' || expectedGeneration !== roundGeneration.value || !round.value) return
  const before = round.value
  const after = flipMemoryCard(before, index)
  round.value = after
  if (after !== before && after.phase === 'won' && !completed) {
    completed = true // Set before synchronous parent listeners can run.
    if (props.isCurrentGame()) emit('completed', 'memory', after.moves)
  }
}
function continueRound(expectedGeneration = roundGeneration.value): void {
  if (usable() && gameId.value === 'memory' && expectedGeneration === roundGeneration.value && round.value) round.value = concealMemoryMismatch(round.value)
}
function chooseSequence(step: SequenceStepId, expectedGeneration = roundGeneration.value): void {
  if (!usable() || gameId.value !== 'sequence' || expectedGeneration !== roundGeneration.value || !sequence.value) return
  sequence.value = chooseSequenceStep(sequence.value, step)
}
function submitSequence(expectedGeneration = roundGeneration.value): void {
  if (!usable() || gameId.value !== 'sequence' || expectedGeneration !== roundGeneration.value || !sequence.value) return
  const before = sequence.value
  const after = checkSequenceOrder(before)
  sequence.value = after
  if (after !== before && after.phase === 'won' && !completed) {
    completed = true
    if (after.level + 1 === SEQUENCE_LEVELS.length) {
      const score = seriesScore(after.level, after.attempts)
      if (score !== null) recordPuzzleBest('sequence', score)
    }
    if (props.isCurrentGame()) emit('completed', 'sequence', after.attempts)
  }
}
function undoSequence(expectedGeneration = roundGeneration.value): void {
  if (usable() && gameId.value === 'sequence' && expectedGeneration === roundGeneration.value && sequence.value) sequence.value = undoSequenceStep(sequence.value)
}
function retrySequence(expectedGeneration = roundGeneration.value): void {
  if (!usable() || gameId.value !== 'sequence' || expectedGeneration !== roundGeneration.value || !sequence.value) return
  const next = retrySequenceRound(sequence.value)
  if (next !== sequence.value) roundGeneration.value += 1
  sequence.value = next
}
function nextLevel(generation: number): void {
  if (!usable() || gameId.value !== 'sequence' || generation !== roundGeneration.value || !sequence.value) return
  const next = nextSequenceLevel(sequence.value)
  if (next === sequence.value) return
  if (priorLevels.length === sequence.value.level) priorLevels.push(sequence.value.attempts)
  invalidateRound()
  sequence.value = next
}
function keepsakeClick(generation: number): () => void {
  return () => {
    if (!usable() || gameId.value !== 'sequence' || generation !== roundGeneration.value || !keepsake.value) return
    keepsakeOpen.value = !keepsakeOpen.value
  }
}
function requestRecordReset(): void {
  if (!usable() || gameId.value !== 'memory' || bestMoves.value === null) return
  resetGeneration++
  confirmingRecordReset.value = true
}
function confirmRecordReset(generation: number): () => void {
  return () => {
    if (!usable() || gameId.value !== 'memory' || generation !== resetGeneration || !confirmingRecordReset.value || bestMoves.value === null) return
    cancelRecordReset()
    emit('resetRecord')
  }
}
watch(() => props.record, cancelRecordReset, { flush: 'sync' })
function startClick(generation: number): () => void { return () => start(generation) }
function nextLevelClick(generation: number): () => void { return () => nextLevel(generation) }
function challengeClick(index: number, generation: number): () => void { return () => flipChallenge(index, generation) }
function challengeContinueClick(generation: number): () => void { return () => continueChallenge(generation) }
function memoryClick(index: number, generation: number): () => void { return () => flip(index, generation) }
function sequenceStepClick(step: SequenceStepId, generation: number): () => void { return () => chooseSequence(step, generation) }
function sequenceSubmitClick(generation: number): () => void { return () => submitSequence(generation) }
function sequenceUndoClick(generation: number): () => void { return () => undoSequence(generation) }
function sequenceRetryClick(generation: number): () => void { return () => retrySequence(generation) }
function visible(index: number, game: MemoryRound | MemoryChallengeRound | null = round.value): boolean {
  return !!game && (game.revealed.includes(index) || game.matched.includes(index))
}
function cardLabel(index: number, game: MemoryRound | MemoryChallengeRound | null = round.value, pairs = MEMORY_PAIRS): string {
  if (!game) return ''
  const prefix = `第 ${index + 1} 张，`
  if (!visible(index, game)) return `${prefix}未翻开`
  const label = pairs.find(pair => pair.id === game.cards[index]?.pair)?.label ?? ''
  return `${prefix}${label}${game.matched.includes(index) ? '，已配对' : '，已翻开'}`
}
function closeNative(): void {
  try { if (panel.value?.open) panel.value.close() } catch { /* Still release our own lifecycle. */ }
}
function release(): void {
  document.removeEventListener('visibilitychange', visibilityChanged)
  if (!locked) return
  locked = false
  document.body.style.overflow = previousOverflow
  if (opener?.isConnected) {
    try { opener.focus({ preventScroll: true }) } catch { /* A removed opener cannot trap cleanup. */ }
  }
  opener = null
}
function clear(): void {
  ready.value = false
  yarnPushOpen.value = false
  clearShareReport()
  clearAchievementTrendControls()
  priorLevels = []
  clearAchievementExport()
  wallFilter.value = { badge: null, best: null, scope: 'all', game: 'all', state: 'all' }
  achievementManagement.value = 'catalog'
  puzzleBests.value = {}
  unsaved.value.clear()
  slidingScores.value = []
  composing.value = false
  shareFilter.value = Object.freeze({ game: 'all', scope: 'all', query: '' })
  statisticsManagement.value = { section: 'both', empty: 'show', order: 'scope' }
  achievementTrend.value = Object.freeze([])
  achievementTrendSamplesOmitted.value = false
  achievementTrendHistoryTrimmed.value = false
  clearWallStatisticsExport()
  invalidateRound()
  dailyScores.value = []
  dailyDay.value = null
  confirmingDailyReset.value = false
}
function close(): void {
  if (closed) return
  closed = true
  clear()
  closeNative()
  release()
  emit('close')
}
function keydown(event: KeyboardEvent): void {
  event.stopPropagation()
  if (composing.value || event.isComposing || event.keyCode === 229) {
    if (event.key === 'Enter' || event.key === 'Escape' || event.key === ' ') event.preventDefault()
    return
  }
  if (event.key === 'Escape') { event.preventDefault(); close() }
  // Tab, Enter and Space retain the native button/focus behavior.
}
function cancel(event: Event): void {
  event.preventDefault()
  if (!composing.value && !(event as Event & { isComposing?: boolean; keyCode?: number }).isComposing
    && (event as Event & { keyCode?: number }).keyCode !== 229) close()
}
function visibilityChanged(): void { if (document.hidden) close() }
watch(() => props.available, available => { if (!available) close() }, { flush: 'sync' })
onMounted(() => {
  if (closed) return
  if (!props.available || document.hidden) { close(); return }
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
  previousOverflow = document.body.style.overflow
  locked = true
  try {
    if (!panel.value || typeof panel.value.showModal !== 'function') { close(); return }
    panel.value.showModal() // Native modality supplies inertness and focus containment.
    if (!panel.value.open) { close(); return }
  } catch { close(); return }
  document.body.style.overflow = 'hidden'
  document.addEventListener('visibilitychange', visibilityChanged)
  ready.value = true
  beginAchievementTrend()
})
onBeforeUnmount(() => {
  closed = true
  clear()
  closeNative()
  release()
})
</script>

<template>
  <Teleport to="body">
    <dialog ref="panel" class="cat-games" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-rules`" @close="close" @cancel="cancel" @keydown="keydown" @keyup.stop @pointerdown.stop @pointerup.stop @compositionstart.stop="composing = true" @compositionend.stop="composing = false">
      <header>
        <h2 :id="`${id}-title`">麦麦小游戏合集 · {{ catalog[gameId].label }}</h2>
        <button type="button" class="close" autofocus aria-label="关闭游戏并清空本轮" @click="close">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z" /></svg>
        </button>
      </header>
      <div class="game-content">
        <div class="game-picker" role="group" aria-label="选择游戏" data-game-library>
          <button v-for="row in wall.rows" :key="row.id" type="button" :data-game-select="row.id"
            :aria-pressed="gameId === row.id" :disabled="!ready || !available || composing" @click="selectGame(row.id)">
            <strong>{{ catalog[row.id].label }}</strong>
            <small :data-game-best="row.id">{{ bestLabel(row) }}</small>
          </button>
        </div>
        <details class="yarn-push-entry" data-yarn-push-entry @toggle="yarnPushDisclosure">
          <summary>独立离线玩法 · 毛线推箱（不计徽章）</summary>
          <p>按本地日期选择固定题目，最多 100 步。棋局、撤回历史和匿名成绩只在本次弹窗内存；回放只可记住本题路径指纹、位置和手动步长，不保存棋盘或完成状态，不访问网络或记入成长、访客记忆、游戏徽章。</p>
          <button type="button" data-yarn-push-open :aria-expanded="yarnPushOpen" :aria-controls="yarnPushEntryId" :disabled="!ready || !available || composing" @click="toggleYarnPush">{{ yarnPushOpen ? '收起并清空本轮' : '打开毛线推箱' }}</button>
          <NestYarnPush v-if="yarnPushOpen" :id="yarnPushEntryId" :is-current="isCurrentGame" :available="available && !composing" :ready="ready" @replay-keepsake="yarnPushKeepsake" />
        </details>
        <details :key="ready ? 'active' : 'inactive'" class="game-wall" data-game-achievement-wall>
          <summary :id="`${id}-wall`">游戏成就墙 · 有纪录 {{ wall.bestCount }} / {{ wall.rows.length }} · 已获徽章 {{ wall.earnedCount }} / {{ wall.rows.length }}{{ unsaved.size ? '（含本弹窗成绩）' : '' }}</summary>
          <p data-game-badge-progress>{{ badgeProgress }}</p>
          <p :id="`${id}-wall-note`">筛选不打断游戏。游戏按钮数量按其余筛选统计，只查看成就，不切换或开始游戏。临时保留包括仅限本弹窗的成绩和本页尚未确认保存的成绩。记忆搭档沿用访客徽章，与四对最佳分别记录。其余徽章随最佳显示，不另存，也不计入访客成就。</p>
          <section class="achievement-trend-tools" :aria-labelledby="`${id}-achievement-trend-title`" :aria-describedby="`${id}-achievement-trend-note`" data-game-achievement-trend-tools>
            <h3 :id="`${id}-achievement-trend-title`">本次打开的成就趋势</h3>
            <p v-if="achievementTrend.length > 1" class="score-note" data-game-trend-opening-note>{{ achievementTrendHistoryTrimmed ? '清理时的最新样本' : '开弹窗时的真实样本' }}作为固定参照，不补造更早的样本。</p>
            <p data-game-achievement-trend role="status" aria-live="polite" aria-atomic="true">比较起点：{{ achievementTrendBaselineLabel }}；比较终点：{{ achievementTrendEndLabel }}。已获徽章 {{ achievementTrendSummary.start.earnedCount }} → {{ achievementTrendSummary.current.earnedCount }}（净变化 {{ achievementTrendSummary.earnedDelta >= 0 ? '+' : '' }}{{ achievementTrendSummary.earnedDelta }}）；有最佳纪录 {{ achievementTrendSummary.start.bestCount }} → {{ achievementTrendSummary.current.bestCount }}（净变化 {{ achievementTrendSummary.bestDelta >= 0 ? '+' : '' }}{{ achievementTrendSummary.bestDelta }}）。仅当前弹窗聚合，不含时间戳或历史。</p>
            <p :id="`${id}-achievement-trend-note`">趋势只观察本次弹窗留存的真实汇总样本；切换起点、终点和查看范围不会改变徽章、成绩或游戏。{{ achievementTrendHistoryTrimmed ? '清理后起点' : '打开时样本' }}保留为固定参照，另留最近 {{ ACHIEVEMENT_TREND_LIMIT - 1 }} 份真实数量变化；滚出后固定选择会回退。没有按时间记录，样本间可能跨过多次变化；间隔方向是相邻已观察数量的比较，不代表发生次数、频率或每一局结果。占比分母仅为当前选择的样本份数并四舍五入，不能代表时间或访客比例。</p>
            <div class="trend-range-controls" role="group" aria-label="成就趋势留存范围" data-game-achievement-trend-ranges>
              <button v-for="choice in achievementTrendRangeChoices" :key="choice.value" type="button" :data-game-trend-range="choice.value" :aria-pressed="achievementTrendRange === choice.value" :disabled="!ready || !available || composing || achievementTrend.length < 2" :onClick="achievementTrendRangeClick(choice.value)">{{ choice.label }}</button>
              <button type="button" data-game-trend-reset :disabled="!ready || !available || composing" :onClick="achievementTrendRangeClick('reset')">重置趋势分析</button>
            </div>
            <div v-if="achievementTrend.length > 1" class="trend-selectors">
              <label :for="`${id}-achievement-trend-baseline`">比较起点</label>
              <select :id="`${id}-achievement-trend-baseline`" data-game-achievement-trend-baseline :value="achievementTrendBaselineIndex" :disabled="!ready || !available || composing" :onChange="achievementTrendBaselineChange(achievementTrend)">
                <option v-for="option in achievementTrendStartOptions" :key="option.index" :value="option.index">{{ option.label }}</option>
              </select>
              <label :for="`${id}-achievement-trend-end`">比较终点</label>
              <select :id="`${id}-achievement-trend-end`" data-game-achievement-trend-end :value="selectedAchievementTrendEnd ? achievementTrendEndIndex : 'latest'" :disabled="!ready || !available || composing" :onChange="achievementTrendEndChange(achievementTrend)">
                <option value="latest">最新留存样本</option>
                <option v-for="option in achievementTrendEndOptions" :key="option.index" :value="option.index">{{ option.label }}</option>
              </select>
            </div>
            <p v-if="achievementTrendRangeNotice" data-game-trend-range-notice role="status" aria-live="polite">{{ achievementTrendRangeNotice }}</p>
            <details data-game-retained-trend>
              <summary>成就数量留存样本 · {{ achievementTrend.length }}/{{ ACHIEVEMENT_TREND_LIMIT }} · 分析 {{ achievementTrendWindow.length }} 份</summary>
              <p :id="`${id}-retained-trend-note`">此处只显示所选当前区间，不随筛选变化；全部留存和预设窗口只切换读取范围。最低/最高仅指当前区间，旧样本移出后可能变化，不是全程极值或完整历史。徽章与最佳纪录独立，不混合各游戏分数或单位；最近两份不是时间区间。</p>
              <div v-if="achievementTrend.length > 1" class="form-row">
                <button type="button" data-game-trend-clear-history :aria-describedby="`${id}-retained-trend-note`" :disabled="!ready || !available || composing" :onClick="clearAchievementTrendHistory()">清除旧样本，仅保留最新</button>
              </div>
              <p v-if="achievementTrendHistoryTrimmed" data-game-trend-management-status role="status" aria-live="polite">旧样本已清除，仅保留清理时的最新样本作为新比较起点；之后的真实数量变化仍会留存。</p>
              <div class="trend-selectors">
                <label :for="`${id}-achievement-trend-metric`">分析数量</label>
                <select :id="`${id}-achievement-trend-metric`" data-game-trend-metric :value="achievementTrendMetric" :disabled="!ready || !available || composing" :onChange="achievementTrendMetricChange(achievementTrend)">
                  <option v-for="metric in achievementTrendMetrics" :key="metric.key" :value="metric.key">{{ metric.label }}</option>
                </select>
                <label :for="`${id}-achievement-trend-relation`">筛选相对起点</label>
                <select :id="`${id}-achievement-trend-relation`" data-game-trend-relation :value="achievementTrendRelation" :disabled="!ready || !available || composing" :onChange="achievementTrendRelationChange(achievementTrend)">
                  <option v-for="relation in achievementTrendRelations" :key="relation.value" :value="relation.value">{{ relation.label }}</option>
                </select>
              </div>
              <p v-if="achievementTrendShape.omittedBoundaries" data-game-trend-gap-note role="status">有 {{ achievementTrendShape.omittedBoundaries }} 处跨已淘汰样本的边界，未计入相邻变化、方向反转或持平区间；端点净差仍仅表示现存两端数量之差。</p>
              <p data-game-trend-metric-summary aria-live="polite" aria-atomic="true">{{ achievementTrendMetrics.find(metric => metric.key === achievementTrendMetric)?.label }}：区间 {{ achievementTrendMetricSummary.first }} → {{ achievementTrendMetricSummary.current }}，范围 {{ achievementTrendMetricSummary.min }}–{{ achievementTrendMetricSummary.max }}；观察 {{ achievementTrendMetricSummary.observations }} 份样本，相邻区间数量上升 {{ achievementTrendMetricSummary.higherIntervals }}、下降 {{ achievementTrendMetricSummary.lowerIntervals }}、相同 {{ achievementTrendMetricSummary.unchangedIntervals }}；高于／等于／低于区间起点的样本 {{ achievementTrendMetricSummary.higherFromStart }} / {{ achievementTrendMetricSummary.equalToStart }} / {{ achievementTrendMetricSummary.lowerFromStart }}。观测形态：{{ achievementTrendShape.intervalCount }} 个相邻样本区间，最大单段增加 {{ achievementTrendShape.largestObservedRise }}、最大单段减少 {{ achievementTrendShape.largestObservedDrop }}，方向反转 {{ achievementTrendShape.reversals }} 次，出现 {{ achievementTrendShape.distinctValues }} 种数量值，端点净变化 {{ achievementTrendShape.netChange >= 0 ? '+' : '' }}{{ achievementTrendShape.netChange }}。最长数量持平 {{ achievementTrendShape.longestFlatIntervals }} 个相邻区间／{{ achievementTrendShape.longestFlatSamples }} 份样本（{{ achievementTrendShape.longestFlatFrom || '无' }} 至 {{ achievementTrendShape.longestFlatTo || '无' }}）；区间低值样本 {{ achievementTrendShape.minLabels.join('、') || '无' }}，高值样本 {{ achievementTrendShape.maxLabels.join('、') || '无' }}。</p>
              <div class="wall-stats-scroll" role="region" tabindex="0" :aria-labelledby="`${id}-trend-distribution-caption`">
                <table data-game-trend-distribution :aria-describedby="`${id}-retained-trend-note`">
                  <caption :id="`${id}-trend-distribution-caption`">所选数量指标在留存区间内的观测分布</caption>
                  <thead><tr><th scope="col">观测数量</th><th scope="col">样本份数</th><th scope="col">区间占比</th><th scope="col">首次出现</th><th scope="col">最近出现</th></tr></thead>
                  <tbody>
                    <tr v-for="row in achievementTrendDistribution" :key="row.value" :data-game-trend-distribution="row.value">
                      <th scope="row">{{ row.value }}</th><td>{{ row.observations }}</td><td>{{ row.percent }}%</td><td>{{ row.firstLabel }}</td><td>{{ row.lastLabel }}</td>
                    </tr>
                    <tr v-if="!achievementTrendDistribution.length"><td colspan="5">当前没有留存样本。</td></tr>
                  </tbody>
                </table>
              </div>
              <p v-if="achievementTrend.length < 2" data-game-retained-empty>尚不足两份数量样本；前后相同，净变化按 0 计。</p>
              <div class="wall-stats-scroll" role="region" tabindex="0" :aria-labelledby="`${id}-retained-trend-caption`">
                <table data-game-retained-table :aria-describedby="`${id}-retained-trend-note`">
                  <caption :id="`${id}-retained-trend-caption`">所选区间的留存数量范围与最近相邻样本比较</caption>
                  <thead><tr><th scope="col">统计项</th><th scope="col">区间最低</th><th scope="col">区间最高</th><th scope="col">前一份</th><th scope="col">最新一份</th><th scope="col">最近净变化</th></tr></thead>
                  <tbody>
                    <tr v-for="row in retainedAchievementTrend" :key="row.key" :data-game-retained-row="row.key">
                      <th scope="row">{{ row.label }}</th><td>{{ row.min }}</td><td>{{ row.max }}</td><td>{{ row.previous }}</td><td>{{ row.current }}</td><td>{{ row.delta === null ? '未比较（中间已淘汰）' : `${row.delta > 0 ? '+' : ''}${row.delta}` }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p class="trend-samples-caption">筛选结果 {{ matchingAchievementTrendSamples.length }} / {{ achievementTrendWindow.length }} 份。每行只列现有样本及相对区间起点净变化；这些不是新增记录或独立游戏结果。</p>
              <div class="wall-stats-scroll" role="region" tabindex="0" :aria-labelledby="`${id}-trend-samples-caption`">
                <table data-game-trend-samples :aria-describedby="`${id}-retained-trend-note`">
                  <caption :id="`${id}-trend-samples-caption`">{{ achievementTrendMetricSummary.observations }} 份所选区间样本的数量比较</caption>
                  <thead><tr><th scope="col">留存样本</th><th scope="col">已获徽章</th><th scope="col">有最佳纪录</th><th scope="col">选定指标净变化</th></tr></thead>
                  <tbody>
                    <tr v-for="row in matchingAchievementTrendSamples" :key="row.index" :data-game-trend-sample="row.index">
                      <th scope="row">{{ row.label }}{{ row.omittedBoundary ? ' · 前序样本已淘汰' : '' }}</th><td>{{ row.sample.earnedCount }}（{{ row.earnedDelta > 0 ? '+' : '' }}{{ row.earnedDelta }}）</td><td>{{ row.sample.bestCount }}（{{ row.bestDelta > 0 ? '+' : '' }}{{ row.bestDelta }}）</td><td>{{ row.metricDelta > 0 ? '+' : '' }}{{ row.metricDelta }}</td>
                    </tr>
                    <tr v-if="!matchingAchievementTrendSamples.length"><td colspan="4">当前区间没有符合条件的留存样本；更改比较指标、相对起点筛选或范围。</td></tr>
                  </tbody>
                </table>
              </div>
            </details>
          </section>
          <div v-for="filter in wallFilters" :key="filter.key" class="wall-filter" role="group" :aria-label="filter.label">
            <button v-for="choice in filter.choices" :key="choice.label" type="button"
              :aria-pressed="wallFilter[filter.key] === choice.value" :disabled="!ready || !available || composing"
              :onClick="wallFilterClick(() => filterWall(filter.key, choice.value))">{{ choice.label }}</button>
          </div>
          <div class="wall-filter" role="group" aria-label="按成绩保存范围筛选">
            <button v-for="choice in wallScopeChoices" :key="choice.value" type="button" :data-game-wall-scope="choice.value"
              :aria-pressed="wallFilter.scope === choice.value" :disabled="!ready || !available || composing"
              :onClick="wallFilterClick(() => filterWallScope(choice.value))">{{ choice.label }}</button>
          </div>
          <div class="wall-filter" role="group" aria-label="按成就状态筛选">
            <button v-for="state in wallAchievementStates" :key="state" type="button" :data-game-wall-state="state"
              :aria-pressed="wallFilter.state === state" :disabled="!ready || !available || composing"
              :onClick="wallFilterClick(() => filterWallState(state))">{{ state === 'all' ? '全部状态' : state === 'earned' ? '已获得状态' : '待获得状态' }} {{ matchingAchievementStates[state] }}</button>
          </div>
          <div class="wall-filter" role="group" aria-label="按游戏筛选成就">
            <button v-for="choice in wallGameChoices" :key="choice.value" type="button" :data-game-wall-game="choice.value"
              :aria-pressed="wallFilter.game === choice.value" :disabled="!ready || !available || composing"
              :onClick="wallFilterClick(() => filterWallGame(choice))">{{ choice.label }} {{ wallGameCount(choice.value) }}</button>
          </div>
          <div class="wall-feedback">
            <p role="status" aria-atomic="true" data-game-wall-count>{{ wallFilterFeedback }}</p>
            <div class="wall-filter" role="group" aria-label="成就图鉴管理顺序" data-game-achievement-management>
              <button v-for="option in ACHIEVEMENT_MANAGEMENT_OPTIONS" :key="option.value" type="button" :data-game-achievement-management="option.value" :aria-pressed="achievementManagement === option.value" :disabled="!ready || !available || composing" :onClick="achievementManagementClick(option.value)">{{ option.label }}</button>
            </div>
            <p v-if="achievementManagement !== 'catalog'" data-game-achievement-management-note>仅调整成就墙的显示顺序；相同状态保持原图鉴顺序，不改筛选、成绩或徽章。</p>
            <div v-if="activeWallFilterControls.length" role="group" aria-label="移除单项成就筛选" data-game-wall-active-filters>
              <button v-for="filter in activeWallFilterControls" :key="filter.key" type="button" :data-game-wall-clear-filter="filter.key" :aria-label="`移除${filter.label}筛选`" :disabled="!ready || !available || composing" :onClick="wallFilterClick(() => clearWallFilter(filter.key))">{{ filter.label }} · 移除</button>
            </div>
            <button v-if="hasWallFilters" type="button" data-game-wall-reset :disabled="!ready || !available || composing" :onClick="wallFilterClick(resetWallFilters)">重置全部筛选</button>
          </div>
          <p data-game-wall-stats="all">成就统计 · 全部 {{ allStats }}</p>
          <div v-for="group in STATISTICS_MANAGEMENT" :key="group.key" class="wall-filter" role="group" :aria-label="group.label" data-game-statistics-management>
            <button v-for="choice in group.choices" :key="choice.value" type="button" :data-game-statistics-management-key="group.key" :data-game-statistics-management="choice.value" :aria-pressed="statisticsManagement[group.key] === choice.value" :disabled="!ready || !available || composing" :onClick="statisticsManagementClick(group.key, choice.value)">{{ choice.label }}</button>
          </div>
          <p data-game-statistics-management-note>统计管理只改变表格展示和导出投影，不改变成就、筛选或游戏；空筛选仍明确显示合计 0 款，不会回退为全部游戏。</p>
          <p :id="`${id}-achievement-export-note`" data-game-achievement-export-note>导出只使用既有七款游戏的固定成就规则、有效最佳成绩和保存范围；可选择全图鉴或当前可见项。只生成本地 JSON，不含牌局、身份、时间或筛选文字；预览不下载，确认只表示发起下载。</p>
          <div class="form-row">
            <button type="button" data-game-achievement-export-preview="all" :aria-expanded="achievementExportPreview?.selection === 'all'" :aria-describedby="`${id}-achievement-export-note`" :onClick="achievementExportClick('preview', 'all')">预览完整图鉴 JSON</button>
            <button type="button" data-game-achievement-export-preview="visible" :aria-expanded="achievementExportPreview?.selection === 'visible'" :aria-describedby="`${id}-achievement-export-note`" :onClick="achievementExportClick('preview', 'visible')">预览当前可见成就</button>
            <button v-if="achievementExportPreview" type="button" data-game-achievement-export-cancel :onClick="achievementExportClick('cancel')">取消预览</button>
          </div>
          <div v-if="achievementExportPreview" data-game-achievement-export-proposal :data-game-achievement-export-selection="achievementExportPreview.selection">
            <p>导出预览 · {{ achievementExportPreview.selection === 'all' ? '完整图鉴' : '当前可见项' }} · {{ achievementExportPreview.summary.games }} 款游戏 · 已获 {{ achievementExportPreview.summary.earned }} · 待获 {{ achievementExportPreview.summary.pending }} · 有纪录 {{ achievementExportPreview.summary.recorded }}。</p>
            <ul class="achievement-export-rows" aria-label="将导出的成就项目">
              <li v-for="row in achievementExportPreview.rows" :key="row.id" :data-game-achievement-export-row="row.id">{{ row.badge }} · {{ row.label }} · {{ row.earned ? '已获得' : `待获得：${row.goal}` }} · {{ row.best === null ? '暂无纪录' : `${row.scope} ${row.best} ${catalog[row.id].unit}` }}<small>{{ row.rule }}</small></li>
            </ul>
            <button type="button" data-game-achievement-export-confirm :onClick="achievementExportClick('confirm', achievementExportPreview.selection)">确认下载成就 JSON</button>
          </div>
          <p v-if="achievementExportStatus" data-game-achievement-export-status role="status" aria-live="polite">{{ achievementExportStatus }}</p>
          <p v-if="hasWallFilters" data-game-wall-stats="filtered">当前筛选 {{ filteredStats }}</p>
          <div v-for="stats in wallStatistics" :key="stats.key" class="wall-stats-scroll" role="region" tabindex="0" :aria-labelledby="`${id}-wall-stats-${stats.key}-caption`" :aria-describedby="`${id}-wall-stats-note`" :data-game-wall-stats-scroll="stats.key">
            <table :data-game-wall-stats-table="stats.key" :aria-describedby="`${id}-wall-stats-note`">
              <caption :id="`${id}-wall-stats-${stats.key}-caption`">{{ stats.title }}</caption>
              <thead><tr><th scope="col">纪录范围</th><th scope="col">游戏数</th><th scope="col">已获徽章</th><th scope="col">待获徽章</th><th scope="col">有最佳纪录</th><th scope="col">无最佳纪录</th><th scope="col">已获比例（已获／本行游戏）</th></tr></thead>
              <tbody>
                <tr v-for="row in stats.rows" :key="row.scope" :data-game-wall-stats-row="row.scope">
                  <th scope="row">{{ row.label }}</th><td>{{ row.games }}</td><td>{{ row.earned }}</td><td>{{ row.pending }}</td><td>{{ row.recorded }}</td><td>{{ row.noRecord }}</td><td>{{ row.earnedPercent }}%</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p :id="`${id}-wall-stats-note`" data-game-wall-stats-note>已获比例以本行游戏数为分母，四舍五入至整数；0 款按 0% 计。最佳纪录覆盖仅指有纪录数与无纪录数。临时保留包括本页尚未确认保存和仅本弹窗的成绩。徽章独立于最佳纪录，记忆搭档可以在“无纪录”中已获；不汇总不同游戏的成绩单位。</p>
          <div class="form-row">
            <button type="button" data-game-statistics-export-preview :aria-expanded="!!wallStatisticsExportPreview" :onClick="wallStatisticsExportClick('preview')">预览聚合统计 JSON</button>
            <button v-if="wallStatisticsExportPreview" type="button" data-game-statistics-export-cancel :onClick="wallStatisticsExportClick('cancel')">取消统计预览</button>
          </div>
          <div v-if="wallStatisticsExportPreview" data-game-statistics-export-proposal>
            <p>导出预览 · {{ wallStatisticsExportPreview.rows.length }} 条聚合范围统计 · {{ wallStatistics.map(stats => stats.title).join('、') }}；与当前表格顺序和零款范围设置一致，不包含单局成绩明细。</p>
            <button type="button" data-game-statistics-export-confirm :onClick="wallStatisticsExportClick('confirm')">确认下载聚合统计</button>
          </div>
          <p v-if="wallStatisticsExportStatus" data-game-statistics-export-status role="status" aria-live="polite">{{ wallStatisticsExportStatus }}</p>
          <p v-if="!visibleAchievements.length" data-game-wall-empty>没有符合条件的游戏；可以调整筛选，或重置全部条件。</p>
          <ul v-if="visibleAchievements.length" :aria-labelledby="`${id}-wall`" :aria-describedby="`${id}-wall-note`">
            <li v-for="row in visibleAchievements" :key="row.id" :data-game-achievement="row.id" :class="{ earned: row.earned }">
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="9" r="7" :stroke-dasharray="row.earned ? undefined : '2 2'" />
                <path v-if="row.earned" d="m9 9 2 2 4-4M8 15l-2 7 6-3 6 3-2-7" />
              </svg>
              <details :name="`${id}-achievement`" :data-game-achievement-detail="row.id">
                <summary>
                  <strong>{{ catalog[row.id].label }} · {{ catalog[row.id].badge }}</strong>
                  <small>{{ bestLabel(row, true) }} · {{ row.earned ? '已获得' : `尚未获得 · ${row.goal}` }}</small>
                </summary>
                <p>{{ row.earned ? `${row.goal}。` : '' }}{{ row.rule }}</p>
                <p v-if="row.id === 'memory'">访客徽章{{ row.earned ? '已记录四对胜局' : '尚未记录四对胜局' }}。清空历史最佳不影响徽章。</p>
                <p v-else>{{ row.earned ? `依据${row.scope}最佳成绩显示，取最低分。` : '完成后按有效最佳成绩显示徽章。' }}</p>
              </details>
            </li>
          </ul>
        </details>
        <details v-if="ready" class="game-share" data-game-share>
          <summary>成就分享卡 · 可自行截图，不会上传</summary>
          <div class="wall-filter" role="group" aria-label="分享卡筛选游戏" data-game-share-game-filter>
            <button v-for="option in SHARE_GAME_FILTERS" :key="option.value" type="button" :data-game-share-game="option.value" :aria-pressed="shareFilter.game === option.value" :disabled="!ready || !available || composing" :onClick="shareFilterClick('game', option.value)">{{ option.label }} {{ shareFilterCount(option.value) }}</button>
          </div>
          <div class="wall-filter" role="group" aria-label="分享卡筛选成绩范围" data-game-share-scope-filter>
            <button v-for="option in SHARE_SCOPE_FILTERS" :key="option.value" type="button" :data-game-share-scope="option.value" :aria-pressed="shareFilter.scope === option.value" :disabled="!ready || !available || composing" :onClick="shareFilterClick('scope', option.value)">{{ option.label }} {{ shareFilterCount(shareFilter.game, option.value) }}</button>
          </div>
          <label :for="`${id}-share-name-filter`">按游戏或徽章名称筛选分享卡</label>
          <input :id="`${id}-share-name-filter`" class="share-name-filter" type="search" maxlength="40" autocomplete="off" :value="shareFilter.query" :disabled="!ready || !available" data-game-share-name-filter :onInput="shareQueryInput()" :onCompositionend="shareQueryCompositionEnd()">
          <div v-if="activeShareFilters.length" class="wall-filter" role="group" aria-label="移除分享卡筛选" data-game-share-active-filters>
            <button v-for="filter in activeShareFilters" :key="filter.key" type="button" :data-game-share-clear-filter="filter.key" :disabled="!ready || !available || composing" :onClick="shareFilterClear(filter.key)">{{ filter.label }} · 移除</button>
            <button type="button" data-game-share-reset :disabled="!ready || !available || composing" :onClick="shareFilterClick('reset')">重置分享筛选</button>
          </div>
          <p data-game-share-filter-summary role="status" aria-live="polite" aria-atomic="true">分享卡显示 {{ visibleShareRows.length }} / {{ wall.earnedRows.length }} 枚已获徽章 · {{ SHARE_GAME_FILTERS.find(option => option.value === shareFilter.game)?.label }} · {{ SHARE_SCOPE_FILTERS.find(option => option.value === shareFilter.scope)?.label }} · {{ activeShareFilters.length ? `${activeShareFilters.length} 项筛选` : '未筛选' }}{{ shareFilter.query ? ` · 名称“${shareFilter.query.slice(0, 40)}”` : '' }}。上方徽章和纪录总数保持全局统计。</p>
          <p :id="`${id}-share-scope-summary`" data-game-share-scope-summary role="status" aria-live="polite" aria-atomic="true">{{ shareScopeStatus }} 名称搜索只检查固定游戏与徽章标签，不按成绩筛选或读取自定义文本。</p>
          <ul class="share-scope-breakdown" aria-label="当前分享可见徽章名称" data-game-share-scope-rows>
            <li v-for="row in visibleShareScopeSummary.badges" :key="row.badge">{{ row.game }} · {{ row.badge }}</li>
            <li v-if="!visibleShareScopeSummary.count" data-game-share-scope-empty>当前筛选没有可见徽章名称；不回退显示其它项目。</li>
          </ul>
          <article class="share-card" data-game-share-card :aria-labelledby="`${id}-share-title`">
            <svg viewBox="0 0 128 40" width="128" height="40" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M46 28q-3-5 0-12L45 5l11 6q8-3 16 0l11-6-1 11q3 7 0 12M53 19q2 3 5 0m12 0q2 3 5 0M60 24q2 3 4 0 2 3 4 0" />
              <path d="M4 31h40m12 0h16m12 0h40M44 31a6 5 0 1 1 12 0q0 4-6 4t-6-4Zm28 0a6 5 0 1 1 12 0q0 4-6 4t-6-4ZM24 11v8m-4-4h8m76-4v8m-4-4h8" />
            </svg>
            <h3 :id="`${id}-share-title`">麦麦小游戏 · {{ wall.earnedCount === wall.rows.length ? '徽章集齐' : '徽章册' }}</h3>
            <p data-game-share-headline>已获 {{ wall.earnedCount }} / {{ wall.rows.length }} 枚徽章，{{ wall.bestCount }} 款游戏有最佳纪录。</p>
            <ul v-if="visibleShareRows.length" aria-label="已获游戏徽章">
              <li v-for="row in visibleShareRows" :key="row.id">
                {{ catalog[row.id].badge }}<small v-if="row.scope === '本弹窗'">成绩仅限本弹窗</small>
              </li>
            </ul>
            <small v-else-if="wall.earnedCount">当前条件没有已获徽章显示；总徽章数仍按全部七款游戏计算。</small>
            <small v-else-if="!wall.bestCount">第一枚徽章等你来收集。</small>
            <template v-if="showShareMemoryNotes">
              <small v-if="wall.memory.earned && wall.memory.best === null">四对记忆已获徽章，暂无最佳纪录。</small>
              <small v-else-if="!wall.memory.earned && wall.memory.best !== null">四对记忆已有最佳纪录，尚未获得徽章。</small>
              <small v-if="wall.memory.scope && wall.memory.scope !== '本机'">四对最佳成绩暂留本页，尚未确认保存。</small>
            </template>
          </article>
          <section class="share-report" :aria-labelledby="`${id}-share-report-title`" :aria-describedby="`${id}-share-report-note`" data-game-share-report>
            <h4 :id="`${id}-share-report-title`">当前分享卡的徽章报告</h4>
            <p :id="`${id}-share-report-note`">只导出上方分享卡实际显示的已获徽章、固定游戏 ID、是否有纪录及保存范围，不含最佳分数、名称筛选文字、牌局、身份、日期或图片。空筛选报告保留 0 枚，不改为全部；总徽章数仍明确标为全部游戏。只在本机生成，不会上传或调用系统分享。</p>
            <div class="form-row">
              <button type="button" data-game-share-report-preview="json" :aria-expanded="shareReportPreview?.format === 'json'" :disabled="!ready || !available || composing" :onClick="shareReportClick('preview', 'json')">预览分享 JSON</button>
              <button type="button" data-game-share-report-preview="csv" :aria-expanded="shareReportPreview?.format === 'csv'" :disabled="!ready || !available || composing" :onClick="shareReportClick('preview', 'csv')">预览分享 CSV</button>
              <button v-if="shareReportPreview" type="button" data-game-share-report-cancel :disabled="!ready || !available || composing" :onClick="shareReportClick('cancel')">取消分享预览</button>
            </div>
            <div v-if="shareReportPreview" data-game-share-report-proposal>
              <p>待导出 {{ shareReportPreview.format.toUpperCase() }} · 显示 {{ shareReportPreview.payload.summary.shownEarned }} 枚／全部已获 {{ shareReportPreview.payload.summary.totalEarned }} 枚，全部 {{ shareReportPreview.payload.summary.totalGames }} 款游戏；正文 {{ shareReportPreview.contents.length }}／{{ SHARE_REPORT_CHARACTER_LIMIT }} 字符。</p>
              <ul v-if="shareReportPreview.payload.rows.length" aria-label="分享文件中的徽章">
                <li v-for="row in shareReportPreview.payload.rows" :key="row.id" :data-game-share-report-row="row.id">{{ row.badge }} · {{ row.recorded ? '有纪录' : '无纪录' }} · {{ SHARE_SCOPE_FILTERS.find(option => option.value === row.scope)?.label }}</li>
              </ul>
              <p v-else data-game-share-report-empty>当前分享条件没有已获徽章；文件仅包含空列表和明确的数量摘要。</p>
              <button type="button" data-game-share-report-confirm :disabled="!ready || !available || composing" :aria-describedby="`${id}-share-report-note`" :onClick="shareReportClick('confirm', shareReportPreview.format)">确认下载分享 {{ shareReportPreview.format.toUpperCase() }}</button>
            </div>
            <p v-if="shareReportStatus" data-game-share-report-status role="status" aria-live="polite">{{ shareReportStatus }}</p>
          </section>
        </details>
        <p class="score-note">本机最佳取最低分。排序和归筐按连续三关合计；重开本关会作废本次合计，可切换游戏后从第一关重试。每日熄灯跨日期比较。切换游戏会清空当前棋局。</p>
        <p v-if="unsaved.size" class="score-note" data-puzzle-fallback>保存失败，标有「本弹窗」的成绩只保留到关闭。</p>
        <p :id="`${id}-rules`">{{ gameId === 'memory' ? '翻开两张卡片，找齐四对相同的猫咪小物。不同的卡片会等你确认后再盖回，没有计时或失败惩罚。可用 Tab 选择按钮、Enter 或空格翻牌。' : gameId === 'sequence' ? '三关排序：按提示排列四步并提交。正确后可展开本轮纸签，再手动进入下一关。重开只重算本关。无计时，支持 Tab、Enter 或空格。' : gameId === 'memory-challenge' ? '六对挑战：限 24 次配对尝试，不限时间。错牌需手动确认盖回。连对纸饰只在本轮生效。' : gameId === 'sliding' ? '滑动相邻数字，排成 1–8 和末尾空格。题目由合法移动生成，120 步封顶，无倒计时。' : gameId === 'maze' ? '在 5×5 小屋地图里用方向键寻三个毛线球，避开家具。24 步封顶，不计时。' : gameId === 'yarn-sort' ? yarnRules : dailyRules }}</p>
        <div class="form-row">
          <button type="button" data-game-start :disabled="!ready || !available || composing" :onClick="startClick(roundGeneration)">{{ currentRound ? '重新开始（清空本轮）' : catalog[gameId].start }}</button>
        </div>
        <p :id="`${id}-status`" class="status" role="status" aria-live="polite" aria-atomic="true">{{ status }}</p>
        <section v-if="gameId === 'daily-lights' || gameId === 'sliding'" data-play-garden>
          <svg viewBox="0 0 90 40" width="120" height="54" fill="none" stroke="currentColor" aria-hidden="true"><path d="M5 36h80M20 36V20m-7 5 7 5 7-5"/><path v-if="playGarden >= 1" d="M45 36V12m-8 7 8 6 8-6"/><path v-if="playGarden >= 2" d="M70 36V8m-8 7 8 6 8-6"/><path v-if="playGarden >= 3" d="m45 3 4 5-4 5-4-5Z"/></svg>
          <p>游戏纸景 {{ playGarden }} / 3 · 每个真实滑块或每日胜局长一枝，仅本弹窗装饰。</p>
        </section>
        <section v-if="gameId === 'yarn-sort'" data-yarn-sort>
          <p>每筐最多三球；只能把顶球放进空筐或顶端图案相同的筐。空筐是缓冲位，四筐位置固定。选来源后再选目标；点同一筐取消选择。</p>
          <div v-if="yarnSort" class="yarn-board" role="group" aria-label="毛线归筐棋盘" :aria-describedby="`${id}-status`">
            <button v-for="(basket, index) in yarnSort.baskets" :key="index" type="button" class="yarn-basket" :data-yarn-basket="index" :aria-label="`第 ${index + 1} 筐，${basket.length ? basket.map(yarnLabel).join('、') : '空筐'}${basket.length < 3 ? '，可放入' : '，已满'}${yarnSource === index ? '，已选为来源' : ''}`" :aria-pressed="yarnSource === index" :disabled="!ready || !available || composing || yarnSort.phase !== 'playing'" :onClick="yarnClick(index, roundGeneration)">
              <span class="yarn-stack" aria-hidden="true">
                <svg v-for="(pattern, ballIndex) in basket" :key="ballIndex" viewBox="0 0 24 24" class="yarn-ball" :data-yarn-ball="pattern" :aria-label="yarnLabel(pattern)" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path :d="yarnPath(pattern)" /></svg>
                <small v-if="!basket.length">空筐</small>
              </span>
              <span>第 {{ index + 1 }} 筐 · {{ basket.length }} / 3</span>
            </button>
          </div>
          <div v-if="yarnSort?.phase === 'won' && yarnSort.level + 1 < YARN_SORT_LEVELS.length" class="form-row">
            <button type="button" data-yarn-next :disabled="!ready || !available || composing" :onClick="yarnNextClick(roundGeneration)">手动开始下一关</button>
          </div>
          <p v-if="yarnSort?.phase === 'exhausted'" class="status">本关达到 40 步上限；可以重开本关，不会自动换题。</p>
        </section>
        <section v-if="gameId === 'maze'" data-maze-game>
          <p>麦麦从门廊出发，墙格代表家具；路过毛线球自动收集。纸景只留在本轮。</p>
          <div v-if="maze" class="daily-board maze-board" role="group" aria-label="小屋毛线球迷宫">
            <span v-for="cell in MAZE_SIZE * MAZE_SIZE" :key="cell - 1" class="daily-cell" :data-maze-cell="cell - 1"
              :class="{ 'maze-wall': MAZE_WALLS.has(cell - 1), 'maze-treat': maze.treats.includes(cell - 1) && !maze.collected.includes(cell - 1), 'maze-cat': maze.position === cell - 1 }">
              {{ maze.position === cell - 1 ? '麦' : maze.treats.includes(cell - 1) && !maze.collected.includes(cell - 1) ? '球' : '' }}
            </span>
          </div>
          <div v-if="maze" class="form-row">
            <button type="button" data-maze-move="up" :disabled="!ready || !available || composing || maze.phase !== 'playing'" :onClick="mazeClick('up', roundGeneration)">向上</button>
            <button type="button" data-maze-move="left" :disabled="!ready || !available || composing || maze.phase !== 'playing'" :onClick="mazeClick('left', roundGeneration)">向左</button>
            <button type="button" data-maze-move="down" :disabled="!ready || !available || composing || maze.phase !== 'playing'" :onClick="mazeClick('down', roundGeneration)">向下</button>
            <button type="button" data-maze-move="right" :disabled="!ready || !available || composing || maze.phase !== 'playing'" :onClick="mazeClick('right', roundGeneration)">向右</button>
          </div>
          <p>步数 {{ maze?.moves ?? 0 }} / {{ MAZE_MAX_MOVES }} · 已找到 {{ maze?.collected.length ?? 0 }} / 3 个</p>
        </section>
        <section v-if="gameId === 'sliding'">
          <p>本弹窗匿名榜：{{ slidingScores.length ? slidingScores.join(' / ') + ' 步' : '暂无胜局' }}</p>
          <div v-if="sliding" class="daily-board" role="group" aria-label="数字滑块棋盘">
            <button v-for="(tile, index) in sliding.tiles" :key="index" type="button" class="daily-cell" :data-sliding-cell="index" :disabled="!ready || !available || composing || !tile || sliding.phase !== 'playing'" :aria-label="tile ? `移动 ${tile}` : '空格'" :onClick="slideClick(index, roundGeneration)">{{ tile || '空' }}</button>
          </div>
        </section>
        <section v-if="gameId === 'daily-lights'" class="daily-game" data-daily-record>
          <p>今日本机匿名榜：<strong>{{ dailyScores.length ? dailyScores.map((score, index) => `${index + 1}. ${score} 步`).join(' · ') : '暂无胜局' }}</strong></p>
          <small>今日榜仅在弹窗内临时保留五条。清空今日榜不影响跨日期的本机最佳。</small>
          <div v-if="confirmingDailyReset" class="form-row" role="group" aria-label="确认清空每日熄灯本页榜">
            <span>清空今日最多五条成绩？</span>
            <button type="button" data-daily-reset-cancel :disabled="!ready || !available || composing" @click="confirmingDailyReset = false">取消</button>
            <button type="button" data-daily-reset-confirm :disabled="!ready || !available || composing" :onClick="resetDailyClick(roundGeneration, true)">确认清空</button>
          </div>
          <button v-else type="button" data-daily-reset :disabled="!ready || !available || composing || !dailyScores.length" :onClick="resetDailyClick(roundGeneration)">清空本页榜…</button>
          <div v-if="daily" class="daily-board" role="group" aria-label="每日九格熄灯棋盘" :aria-describedby="`${id}-status`">
            <button v-for="index in 9" :key="index" type="button" class="daily-cell" :data-daily-cell="index - 1" :aria-label="`第 ${index} 格，${daily.lights & (1 << (index - 1)) ? '亮着' : '已熄灭'}`" :aria-pressed="!!(daily.lights & (1 << (index - 1)))" :disabled="!ready || !available || composing || daily.phase !== 'playing'" :onClick="dailyClick(index - 1, roundGeneration)">{{ daily.lights & (1 << (index - 1)) ? '亮' : '灭' }}</button>
          </div>
        </section>
        <section v-if="gameId === 'memory-challenge'" class="game-record" data-challenge-record>
          <p>本页六对挑战最佳：<strong>{{ challengeBestMoves === null ? '尚无完整胜局' : `${challengeBestMoves} 次尝试` }}</strong></p>
          <small>本页成绩随页面关闭清空。合集另存六对最佳，和四对记忆分开。</small>
        </section>
        <section v-if="gameId === 'memory'" class="game-record" data-game-record>
          <p>本机历史最佳：<strong>{{ bestMoves === null ? '暂无完整胜局' : `${bestMoves} 次尝试` }}</strong></p>
          <p data-game-badge>{{ catalog.memory.badge }} · {{ wall.memory.earned ? '本机已获得' : '尚未获得，完整赢一局才记录' }}</p>
          <p v-if="!recordStorageAvailable" data-game-record-fallback>尚未确认可保存；新成绩暂留本页，保存失败时刷新可能丢失。</p>
          <div v-if="confirmingRecordReset" class="form-row" role="group" aria-label="确认清空历史最佳">
            <span>只清空历史最佳，不影响徽章、本次排行或牌局。</span>
            <button type="button" data-game-record-cancel :disabled="!ready || !available || composing" @click="cancelRecordReset">取消清空</button>
            <button type="button" data-game-record-confirm :disabled="!ready || !available || composing" :onClick="confirmRecordReset(resetGeneration)">确定清空历史最佳</button>
          </div>
          <button v-else type="button" data-game-record-reset :disabled="!ready || !available || composing || bestMoves === null" @click="requestRecordReset">清空历史最佳…</button>
        </section>
        <section v-if="gameId === 'memory' && round" class="memory-streak" data-memory-streak>
          <p>连续配对 {{ round.streak }} 对 · 本轮最高 {{ round.bestStreak }} 对</p>
          <div v-if="round.bestStreak >= 2" class="streak-reward" :data-memory-reward="round.bestStreak">
            <svg viewBox="0 0 64 32" width="96" height="48" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true">
              <path d="M8 7h14v23l-7-4-7 4V7Zm4 5h6m-6 5h6" />
              <path v-if="round.bestStreak >= 3" d="M30 7h14v23l-7-4-7 4V7Zm3 7 3 3 5-6" />
              <path v-if="round.bestStreak >= 4" d="m49 12 3-8 4 5 5-2-2 12H48l-2-11 3 4Zm0 11h10" />
            </svg>
            <span>{{ round.bestStreak === 4 ? '四连对 · 皇冠纸饰' : round.bestStreak === 3 ? '三连对 · 双书签纸饰' : '两连对 · 书签纸饰' }}<small>仅本轮奖励，不解锁徽章或物品。</small></span>
          </div>
        </section>
        <section v-if="gameId === 'memory-challenge' && challenge" class="memory-streak" data-challenge-streak>
          <p>连续配对 {{ challenge.streak }} 对 · 本轮最高 {{ challenge.bestStreak }} 对 · 还可尝试 {{ MEMORY_CHALLENGE_MAX_MOVES - challenge.moves }} 次</p>
          <div v-if="challengeReward" class="streak-reward" :data-challenge-reward="challenge.bestStreak">
            <svg viewBox="0 0 72 32" width="96" height="48" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M8 7h14v23l-7-4-7 4V7Zm4 5h6m-6 5h6" /><path v-if="challenge.bestStreak >= 3" d="M30 7h14v23l-7-4-7 4V7Zm3 7 3 3 5-6" /><path v-if="challenge.bestStreak >= 4" d="m53 12 3-8 4 5 5-2-2 12H52l-2-11 3 4Zm0 11h10" /></svg>
            <span>{{ challengeReward }}<small>仅本轮评分装饰，不是记忆徽章或物品。</small></span>
          </div>
        </section>
        <ol v-if="gameId === 'memory' && round" class="cards" aria-label="四对记忆卡片" :aria-describedby="`${id}-status`">
          <li v-for="(card, index) in round.cards" :key="card.id">
            <button type="button" class="card" :class="{ revealed: visible(index), matched: round.matched.includes(index) }" :data-memory-card="index" :aria-label="cardLabel(index)" :aria-pressed="visible(index)" :aria-disabled="!ready || !available || visible(index) || round.phase !== 'playing'" :onClick="memoryClick(index, roundGeneration)">
              <template v-if="visible(index)">
                <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="MEMORY_PAIRS.find(pair => pair.id === card.pair)?.path" /></svg>
                <span>{{ MEMORY_PAIRS.find(pair => pair.id === card.pair)?.label }}</span>
                <small v-if="round.matched.includes(index)">已配对</small>
              </template>
              <template v-else><span class="card-back" aria-hidden="true">?</span><span>第 {{ index + 1 }} 张</span></template>
            </button>
          </li>
        </ol>
        <button v-if="gameId === 'memory' && round?.phase === 'mismatch'" type="button" data-game-continue :disabled="!ready || !available" @click="continueRound(roundGeneration)">盖回两张，继续</button>
        <div v-if="gameId === 'memory-challenge' && challenge" class="challenge-board">
          <ol class="cards challenge-cards" aria-label="六对挑战卡片" :aria-describedby="`${id}-status`">
            <li v-for="(card, index) in challenge.cards" :key="card.id">
              <button type="button" class="card" :class="{ revealed: visible(index, challenge), matched: challenge.matched.includes(index) }" :data-challenge-card="index" :aria-label="cardLabel(index, challenge, MEMORY_CHALLENGE_PAIRS)" :aria-pressed="visible(index, challenge)" :aria-disabled="!ready || !available || visible(index, challenge) || challenge.phase !== 'playing'" :onClick="challengeClick(index, roundGeneration)">
                <template v-if="visible(index, challenge)"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="MEMORY_CHALLENGE_PAIRS.find(pair => pair.id === card.pair)?.path" /></svg><span>{{ MEMORY_CHALLENGE_PAIRS.find(pair => pair.id === card.pair)?.label }}</span><small v-if="challenge.matched.includes(index)">已配对</small></template>
                <template v-else><span class="card-back" aria-hidden="true">?</span><span>第 {{ index + 1 }} 张</span></template>
              </button>
            </li>
          </ol>
          <button v-if="challenge.phase === 'mismatch'" type="button" data-challenge-continue :disabled="!ready || !available || composing" :onClick="challengeContinueClick(roundGeneration)">盖回两张，继续</button>
          <p v-else-if="challenge.phase === 'exhausted'" class="status">挑战已结束；重新开始可再试一轮。</p>
          <p v-if="challenge.phase === 'won'" class="status">本轮完成！</p>
        </div>
        <div v-if="gameId === 'sequence' && sequence" class="sequence-board" :aria-describedby="`${id}-status ${id}-hint`">
          <p :id="`${id}-hint`" data-sequence-level>第 {{ sequence.level + 1 }} / {{ SEQUENCE_LEVELS.length }} 关 · {{ SEQUENCE_LEVELS[sequence.level]!.name }}<br>{{ SEQUENCE_LEVELS[sequence.level]!.hint }}</p>
          <ol class="sequence-list" aria-label="已选择的日常动作">
            <li v-for="(step, index) in sequence.order" :key="step"><span>{{ index + 1 }}. {{ SEQUENCE_STEPS.find(item => item.id === step)?.label }}</span></li>
          </ol>
          <div class="sequence-steps" role="group" aria-label="选择日常动作">
            <button v-for="step in sequenceChoices" :key="step.id" type="button" :data-sequence-step="step.id" :aria-pressed="sequence.order.includes(step.id)" :disabled="!ready || !available || sequence.phase !== 'playing' || sequence.order.includes(step.id)" :onClick="sequenceStepClick(step.id, roundGeneration)">{{ step.label }}</button>
          </div>
          <section v-if="keepsake" :key="roundGeneration" class="keepsake" :data-sequence-keepsake="keepsake.id" :aria-labelledby="`${id}-keepsake-title`" :aria-describedby="`${id}-keepsake-boundary`">
            <svg class="keepsake-art" viewBox="0 0 24 24" width="64" height="64" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="keepsake.path" /></svg>
            <div class="keepsake-copy">
              <small>正确提交 · 本轮限定纸签</small>
              <h3 :id="`${id}-keepsake-title`">{{ keepsake.name }}</h3>
              <p :id="`${id}-keepsake-boundary`">仅本轮展示，不是物品解锁或成就进度；重玩或下一关即清空。</p>
              <button type="button" data-sequence-keepsake-toggle :aria-expanded="keepsakeOpen" :aria-controls="`${id}-keepsake-note`" :disabled="!ready || !available || composing" :onClick="keepsakeClick(roundGeneration)">{{ keepsakeOpen ? '折起' : '展开' }}「{{ keepsake.name }}」纸上小景</button>
              <p :id="`${id}-keepsake-note`" :hidden="!keepsakeOpen" class="keepsake-note" data-sequence-keepsake-note>{{ keepsake.note }}</p>
            </div>
          </section>
          <div class="form-row sequence-actions">
            <button type="button" data-sequence-undo :disabled="!ready || !available || sequence.phase !== 'playing' || !sequence.order.length" :onClick="sequenceUndoClick(roundGeneration)">撤回一步</button>
            <button type="button" data-sequence-submit :disabled="!ready || !available || sequence.phase !== 'playing' || sequence.order.length !== SEQUENCE_STEPS.length" :onClick="sequenceSubmitClick(roundGeneration)">提交顺序</button>
            <button v-if="sequence.phase === 'won' && sequence.level + 1 < SEQUENCE_LEVELS.length" type="button" data-sequence-next :disabled="!ready || !available || composing" :onClick="nextLevelClick(roundGeneration)">开始下一关</button>
            <button v-if="sequence.phase === 'incorrect'" type="button" data-sequence-retry :disabled="!ready || !available" :onClick="sequenceRetryClick(roundGeneration)">重新排序</button>
          </div>
        </div>
        <p class="privacy">{{ privacy }}</p>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
.cat-games { position: fixed; inset: 0; box-sizing: border-box; margin: auto; width: min(560px, calc(100% - 24px)); max-height: calc(100dvh - 24px); padding: 0; overflow: auto; overscroll-behavior: contain; border: 1px solid #ffffff45; border-radius: 10px; background: #192b27; color: #f5f5ed; letter-spacing: 0; box-shadow: 0 16px 70px #061b1866; }
.cat-games::backdrop { background: #081311b3; }
header { display: flex; align-items: center; gap: 8px; padding: 10px 10px 10px 20px; border-bottom: 1px solid #ffffff26; }
h2 { margin: 0; font: 500 19px/1.5 'Songti SC', SimSun, serif; }
button { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; min-height: 44px; min-width: 44px; padding: 8px 12px; border: 1px solid #ffffff55; border-radius: 6px; background: transparent; color: #fff; font: inherit; cursor: pointer; touch-action: manipulation; }
button:hover { background: #ffffff12; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
button:disabled { opacity: .55; cursor: default; }
.close { flex: 0 0 44px; margin-left: auto; border: 0; }
.game-content { padding: 16px 20px; font-size: 14px; line-height: 1.65; }
p { margin: 0 0 14px; overflow-wrap: anywhere; }
.form-row { flex-wrap: wrap; }
.sequence-steps, .sequence-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.game-picker { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(108px, 100%), 1fr)); gap: 8px; margin-bottom: 8px; }
.game-picker button { flex-direction: column; align-items: start; text-align: start; padding: 8px 10px; overflow-wrap: anywhere; }
.game-picker small, .score-note { font-size: 12px; color: #d3dfd6; }
.game-picker button[aria-pressed="true"], .wall-filter button[aria-pressed="true"] { background: #385445; border-style: dashed; }
.wall-filter { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 6px; }
.wall-filter button { flex: 1 1 5em; font-size: 13px; padding-inline: 4px; }
.wall-filter[aria-label="按成绩保存范围筛选"] button { flex-basis: 8em; }
.wall-feedback { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin-bottom: 8px; }
.wall-feedback p { flex: 1 1 12em; margin: 0; }
.wall-feedback button { flex: 0 1 auto; min-height: 40px; font-size: 13px; }
.share-name-filter { box-sizing: border-box; width: 100%; min-height: 44px; padding: 8px; margin-bottom: 8px; border: 1px solid #ffffff55; border-radius: 6px; background: #15221e; color: inherit; font: inherit; }
.share-name-filter:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.share-scope-breakdown { margin: 0 0 8px; padding-inline-start: 1.5em; font-size: 12px; }
.share-scope-breakdown:empty { display: none; }
.share-report { margin-bottom: 12px; padding-top: 8px; border-top: 1px dashed #ffffff40; }
.share-report h4 { margin: 0 0 6px; font-size: 14px; }
.share-report p, .share-report li { font-size: 12px; overflow-wrap: anywhere; }
.share-report .form-row > button { flex: 1 1 8em; }
.share-report ul { padding-inline-start: 1.5em; margin-block: 8px; }
.game-wall .achievement-export-rows li { display: block; padding-block: 6px; font-size: 12px; }
.achievement-trend-tools { margin: 8px 0 12px; padding: 10px; border: 1px dashed #ffffff45; border-radius: 6px; background: #10221b55; }
.achievement-trend-tools h3 { margin: 0 0 6px; font: 500 15px/1.5 'Songti SC', SimSun, serif; }
.achievement-trend-tools > p { margin-bottom: 8px; color: #d3dfd6; font-size: 12px; }
.achievement-trend-tools [role="status"] { color: #f2f5e8; }
.trend-range-controls, .trend-selectors { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 6px 0 10px; }
.trend-range-controls button { flex: 1 1 7em; min-height: 44px; font-size: 12px; }
.trend-range-controls button[aria-pressed="true"] { background: #385445; border-style: dashed; }
.trend-selectors label { flex: 0 0 auto; font-size: 12px; color: #e0e8df; }
.trend-selectors select { flex: 1 1 9em; min-width: 0; min-height: 44px; padding: 6px; border: 1px solid #ffffff55; border-radius: 6px; background: #192b27; color: #fff; font: inherit; }
.trend-selectors select:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.trend-selectors select:disabled, .trend-range-controls button:disabled { opacity: .55; }
.trend-samples-caption { font-size: 12px; color: #d3dfd6; }
.achievement-trend-tools .wall-stats-scroll { border-top: 1px solid #ffffff20; }
.wall-stats-scroll { max-width: 100%; overflow-x: auto; margin-bottom: 10px; }
.wall-stats-scroll:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.wall-stats-scroll table { width: 100%; min-width: 450px; border-collapse: collapse; font-size: 12px; text-align: end; }
.wall-stats-scroll caption { padding: 6px 0; text-align: start; font-weight: 600; }
.wall-stats-scroll th, .wall-stats-scroll td { border-bottom: 1px solid #ffffff26; padding: 6px; }
.wall-stats-scroll th:first-child { text-align: start; }
.game-wall [data-game-wall-empty] { margin: 0 0 10px; padding: 10px; border: 1px dashed #ffffff55; border-radius: 6px; color: #e2e9e3; }
.game-wall, .game-share { margin: 0 0 8px; border: 1px solid #ffffff40; border-radius: 6px; padding: 0 10px; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.game-wall summary, .game-share summary { padding: 11px 0; font-weight: 600; cursor: pointer; }
.game-wall summary:focus-visible, .game-share summary:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.share-card { margin-bottom: 10px; padding: 16px 12px; border: 3px double #ffffff65; border-radius: 12px; background: radial-gradient(ellipse at top, #385445, #203832); text-align: center; text-wrap: balance; }
.share-card svg { max-width: 100%; color: #fff; }
.share-card h3 { margin: 2px 0 6px; font: 500 20px/1.5 'Songti SC', SimSun, serif; }
.share-card p { margin: 0; }
.share-card ul { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; margin: 12px 0 0; padding: 12px 0 0; border-top: 1px dashed #ffffff55; list-style: none; }
.share-card li { padding: 4px 10px; border: 1px solid #ffffff55; border-radius: 12px; }
.share-card small { display: block; font-size: 12px; color: #d7e3da; }
.share-card > small { margin-top: 8px; }
.game-wall ul { margin: 0; padding: 0; list-style: none; }
.game-wall li { display: grid; grid-template-columns: 24px minmax(0, 1fr); gap: 8px; align-items: start; border-top: 1px solid #ffffff26; }
.game-wall li svg { margin-top: 11px; }
.game-wall li small { font-weight: 400; }
.game-wall p, .game-wall small { display: block; color: #d3dfd6; font-size: 12px; }
.game-wall p { margin-bottom: 8px; }
.game-wall .earned svg { border-radius: 50%; background: #385445; color: #fff; }
.status { margin-top: 14px; }
.game-record { padding: 12px; margin-bottom: 14px; border: 1px dashed #ffffff55; border-radius: 6px; }
.game-record p, .memory-streak p { margin-bottom: 8px; }
.game-record .form-row { gap: 8px; }
.memory-streak { margin-bottom: 12px; }
.daily-game { padding: 12px; margin: 12px 0; border: 1px dashed #ffffff55; border-radius: 6px; }
.daily-game p { margin-bottom: 6px; }
.daily-game small { display: block; color: #c1d0c7; }
.daily-board { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; max-width: 300px; margin: 14px auto 2px; }
.daily-cell { min-height: 64px; font-size: 16px; }
.daily-cell[aria-pressed="true"] { background: #385445; border-style: dashed; }
.daily-cell[aria-pressed="false"] { opacity: .78; }
.yarn-board { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; max-width: 390px; margin: 14px auto; }
.yarn-basket { min-height: 132px; flex-direction: column; gap: 8px; justify-content: flex-end; }
.yarn-basket[aria-pressed="true"] { background: #385445; border-style: dashed; }
.yarn-stack { display: flex; flex: 1; width: 100%; min-height: 78px; flex-direction: column-reverse; justify-content: flex-start; align-items: center; gap: 2px; }
.yarn-stack small { margin: auto; color: #c1d0c7; }
.yarn-ball { box-sizing: border-box; width: 35px; height: 24px; padding: 3px; border: 1px solid #ffffff45; border-radius: 5px; background: #243d33; }
.maze-board { grid-template-columns: repeat(5, minmax(0, 1fr)); max-width: 320px; }
.maze-board .daily-cell { display: grid; place-items: center; min-height: 42px; padding: 0; }
.maze-wall { background: #15221e; border-color: #54705e; }
.maze-treat { color: #ffd88a; border-style: dashed; }
.maze-cat { background: #385445; color: #fff; }
@media (max-width: 380px) { .daily-cell { min-height: 54px; } }
.streak-reward { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; color: #fff; }
.streak-reward svg { flex: 0 0 96px; }
.streak-reward small { display: block; color: #c1d0c7; }
.cards { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; padding: 4px; margin: 0 0 16px; list-style: none; }
.cards li { min-width: 0; }
.card { display: flex; flex-direction: column; gap: 2px; width: 100%; min-height: 116px; padding: 8px 2px; transition: background-color .15s ease; }
.card[aria-disabled="true"] { cursor: default; }
.card.revealed { background: #385445; border-style: dashed; }
.card.matched { background: #243d33; border-style: solid; }
.card-back { font: 500 34px/1.2 serif; }
.card small { font-size: 11px; }
.sequence-board { display: grid; gap: 14px; }
.sequence-list { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; min-height: 52px; padding: 0; margin: 0; list-style: none; }
.sequence-list li { display: grid; place-items: center; min-height: 52px; padding: 6px; border: 1px dashed #ffffff55; border-radius: 6px; text-align: center; }
.sequence-list li:empty { visibility: hidden; }
.sequence-steps button[aria-pressed="true"] { background: #385445; border-style: dashed; }
.sequence-actions { margin-top: 2px; }
.keepsake { display: flex; align-items: flex-start; gap: 14px; padding: 14px; border: 1px solid #ffffff70; border-left: 4px double #fff; border-radius: 4px 14px 14px 4px; background: #ffffff09; }
.keepsake-art { flex: 0 0 64px; padding: 6px; box-sizing: border-box; border: 1px dashed #ffffff70; border-radius: 50%; }
.keepsake-copy { min-width: 0; }
.keepsake small { color: #d7e3da; }
.keepsake h3 { margin: 2px 0 6px; font: 500 20px/1.5 'Songti SC', SimSun, serif; }
.keepsake p { margin: 0 0 8px; }
.keepsake button { text-align: left; }
.keepsake .keepsake-note { margin: 10px 0 0; padding-top: 10px; border-top: 1px dashed #ffffff55; }
.privacy { margin: 16px 0 0; color: #c1d0c7; }
@media (max-width: 380px) { .keepsake { flex-direction: column; gap: 8px; padding: 10px; } .game-content { padding: 12px; } .cards { gap: 8px; } .card { min-height: 110px; font-size: 12px; } }
@media (max-height: 430px) { .game-content { padding: 10px 14px; } .card { min-height: 94px; } }
@media (prefers-reduced-motion: reduce) { .card, .card:hover, .card:focus-visible, .card:active { transition: none; animation: none; transform: none; } }
</style>
