<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue'
import { visitorMoods, type VisitorMood, type VisitorReactionResult } from '@/nest/visitor-reaction'
import {
  createVisitorWallEntry, createVisitorWallFavoriteGroupNames, isVisitorWallFavoriteGroup, isVisitorWallFeaturedCard,
  manageVisitorWallFavorite, nextVisitorWallFeature, normalizeVisitorWallFavoriteGroupName, toggleVisitorWallFavorite,
  visitorWallFeature, visitorWallReactionText, VISITOR_WALL_CAPACITY, VISITOR_WALL_FAVORITE_GROUPS,
  VISITOR_WALL_FAVORITE_GROUP_NAME_LIMIT, VISITOR_WALL_TEMPLATES,
  type VisitorWallEntry, type VisitorWallFavoriteAction, type VisitorWallFavoriteGroup,
  type VisitorWallFavoriteGroupNames, type VisitorWallFeature, type VisitorWallFeaturedCard, type VisitorWallTemplate,
} from '@/nest/visitor-wall'

const props = defineProps<{ available: boolean; react: (mood: VisitorMood) => VisitorReactionResult }>()
const emit = defineEmits<{ close: [] }>()
const id = useId()
const panel = ref<HTMLDialogElement>()
const feature = shallowRef<VisitorWallFeature | undefined>(visitorWallFeature(new Date()))
type Preview = Readonly<{ card: VisitorWallTemplate }>
const selected = shallowRef<Preview>()
type Favorite = Readonly<{ card: VisitorWallFeaturedCard; group: VisitorWallFavoriteGroup }>
const favoriteRows = shallowRef<readonly Favorite[]>(Object.freeze([]))
const favorites = computed(() => Object.freeze(favoriteRows.value.map(row => row.card)))
const favorited = computed(() => favorites.value.some(card => card === selected.value?.card))
const favoriteFilter = shallowRef<VisitorWallFavoriteGroup | null>(null)
// Only display order moves. New bookmarks always use the canonical ungrouped object.
const favoriteGroups = shallowRef<readonly VisitorWallFavoriteGroup[]>(VISITOR_WALL_FAVORITE_GROUPS)
const favoriteFilters = computed(() => Object.freeze([null, ...favoriteGroups.value]))
const favoriteGroupDistribution = computed(() => {
  const counts = new Map<VisitorWallFavoriteGroup, number>(favoriteGroups.value.map(group => [group, 0] as const))
  for (const row of favoriteRows.value) counts.set(row.group, (counts.get(row.group) ?? 0) + 1)
  const groups = Object.freeze(favoriteGroups.value.map(group => Object.freeze({ group, count: counts.get(group) ?? 0 })))
  const ungrouped = counts.get(VISITOR_WALL_FAVORITE_GROUPS[0]) ?? 0
  const namedGroups = groups.filter(({ group }) => group !== VISITOR_WALL_FAVORITE_GROUPS[0])
  const populatedGroups = namedGroups.filter(({ count }) => count > 0).length
  return Object.freeze({
    groups,
    grouped: favoriteRows.value.length - ungrouped,
    ungrouped,
    populatedGroups,
    emptyGroups: namedGroups.length - populatedGroups,
    namedGroupCount: namedGroups.length,
  })
})

type FavoriteCountSnapshot = Readonly<{ counts: readonly number[]; total: number }>
type FavoriteTrendExport = Readonly<{
  version: 1
  kind: 'favorite-count-comparison'
  baseline: Readonly<{ counts: readonly Readonly<{ groupId: VisitorWallFavoriteGroup['id']; count: number }>[]; total: number }>
  current: Readonly<{ counts: readonly Readonly<{ groupId: VisitorWallFavoriteGroup['id']; count: number }>[]; total: number }>
  delta: Readonly<{ counts: readonly Readonly<{ groupId: VisitorWallFavoriteGroup['id']; count: number; sharePercent: string; sharePointDelta: string }>[]; total: number }>
}>
type FavoriteTrendExportPreview = Readonly<{ samples: readonly FavoriteCountSnapshot[]; baseline: FavoriteCountSnapshot; current: FavoriteCountSnapshot; payload: FavoriteTrendExport }>
const FAVORITE_TREND_SNAPSHOT_LIMIT = 24
const FAVORITE_COMPARISON_HISTORY_LIMIT = 8
const favoriteComparisonHistory = shallowRef<readonly FavoriteTrendExport[]>(Object.freeze([]))
const favoriteTrendSnapshots = shallowRef<readonly FavoriteCountSnapshot[]>(Object.freeze([]))
const selectedFavoriteTrendBaseline = shallowRef<FavoriteCountSnapshot>()
type FavoriteTrendRangeSelection = Readonly<{ start?: FavoriteCountSnapshot; end?: FavoriteCountSnapshot; group?: VisitorWallFavoriteGroup }>
const favoriteTrendRangeSelection = shallowRef<FavoriteTrendRangeSelection>(Object.freeze({}))
const favoriteTrendRangeStartInput = ref<HTMLSelectElement>()
let favoriteTrendRangeRevision = 0
const favoriteTrendRangeAutoReset = ref(false)
const favoriteTrendHistoryTrimmed = ref(false)
const favoriteTrendSamplesOmitted = ref(false)
const favoriteTrendBaselineOptions = computed(() => favoriteTrendSnapshots.value.map((_, index) =>
  index === 0 ? (favoriteTrendHistoryTrimmed.value ? '清理后起点' : '打开时样本') : `留存样本 ${index + 1}`))
const favoriteTrendBaselineIndex = computed(() => {
  const samples = favoriteTrendSnapshots.value
  const selected = selectedFavoriteTrendBaseline.value
  const index = selected ? samples.indexOf(selected) : -1
  return index >= 0 ? index : 0
})
function favoriteTrendBaselineChange(samples: readonly FavoriteCountSnapshot[]) {
  return (event: Event) => {
    const target = event.target as HTMLSelectElement | null
    if (closed || !locked || !panel.value?.open || document.hidden || composing(event) || samples !== favoriteTrendSnapshots.value
      || event.type !== 'change' || event.isTrusted !== true || !target || !/^\d+$/.test(target.value)) return
    const index = Number(target.value)
    if (!Number.isSafeInteger(index) || index < 0 || index >= samples.length) return
    selectedFavoriteTrendBaseline.value = samples[index]
  }
}
const favoriteTrendRangeStartIndex = computed(() => {
  const samples = favoriteTrendSnapshots.value
  const selected = favoriteTrendRangeSelection.value.start
  const index = selected ? samples.indexOf(selected) : -1
  return index >= 0 ? index : 0
})
const favoriteTrendRangeEndIndex = computed(() => {
  const samples = favoriteTrendSnapshots.value
  const selected = favoriteTrendRangeSelection.value.end
  const index = selected ? samples.indexOf(selected) : -1
  return index >= 0 ? index : Math.max(0, samples.length - 1)
})
function favoriteTrendRangeChange(key: 'start' | 'end' | 'group', samples: readonly FavoriteCountSnapshot[]) {
  const selection = favoriteTrendRangeSelection.value
  const revision = favoriteTrendRangeRevision
  return (event: Event): void => {
    const target = event?.target as HTMLSelectElement | null
    if (closed || !locked || !panel.value?.open || document.hidden || !event || composing(event) || event.defaultPrevented
      || event.type !== 'change' || event.isTrusted !== true || !target || typeof target.value !== 'string'
      || !['start', 'end', 'group'].includes(key) || samples !== favoriteTrendSnapshots.value
      || selection !== favoriteTrendRangeSelection.value || revision !== favoriteTrendRangeRevision) return
    if (key === 'group') {
      const group = VISITOR_WALL_FAVORITE_GROUPS.find(candidate => candidate.id === target.value)
      if (target.value !== 'total' && !group) return
      favoriteTrendRangeSelection.value = Object.freeze({ ...selection, group })
      favoriteTrendRangeRevision++
      favoriteTrendRangeAutoReset.value = false
      return
    }
    if (!/^\d+$/.test(target.value)) return
    const index = Number(target.value)
    if (!Number.isSafeInteger(index) || index < 0 || index >= samples.length) return
    const startIndex = key === 'start' ? index : favoriteTrendRangeStartIndex.value
    const endIndex = key === 'end' ? index : favoriteTrendRangeEndIndex.value
    const start = samples[Math.min(startIndex, endIndex)]
    const end = samples[Math.max(startIndex, endIndex)]
    favoriteTrendRangeSelection.value = Object.freeze({ ...selection, start, end })
    favoriteTrendRangeRevision++
    favoriteTrendRangeAutoReset.value = false
  }
}

function favoriteCountSnapshot(): FavoriteCountSnapshot {
  const counts = VISITOR_WALL_FAVORITE_GROUPS.map(() => 0)
  for (const row of favoriteRows.value) {
    const index = VISITOR_WALL_FAVORITE_GROUPS.indexOf(row.group)
    if (index >= 0) counts[index]++
  }
  return Object.freeze({ counts: Object.freeze(counts), total: favoriteRows.value.length })
}

function beginFavoriteTrend(): void {
  favoriteTrendManagementRevision++
  favoriteTrendRangeSelection.value = Object.freeze({})
  favoriteTrendRangeRevision++
  favoriteTrendRangeAutoReset.value = false
  favoriteTrendSamplesOmitted.value = false
  selectedFavoriteTrendBaseline.value = undefined
  favoriteTrendHistoryTrimmed.value = false
  favoriteTrendManagementStatus.value = ''
  favoriteTrendSnapshots.value = Object.freeze([favoriteCountSnapshot()])
}

function clearFavoriteTrend(): void {
  favoriteTrendManagementRevision++
  favoriteTrendRangeSelection.value = Object.freeze({})
  favoriteTrendRangeRevision++
  favoriteTrendRangeAutoReset.value = false
  favoriteTrendSamplesOmitted.value = false
  favoriteTrendSnapshots.value = Object.freeze([])
  selectedFavoriteTrendBaseline.value = undefined
  favoriteTrendHistoryTrimmed.value = false
  favoriteTrendManagementStatus.value = ''
}

// Counts only, in canonical order: no card identity, text, names or invented time samples.
function recordFavoriteTrend(): void {
  const snapshot = favoriteCountSnapshot()
  const counts = snapshot.counts
  const total = snapshot.total
  const previous = favoriteTrendSnapshots.value.at(-1)
  if (previous?.total === total && counts.every((count, index) => count === previous.counts[index])) return
  const next = [...favoriteTrendSnapshots.value, snapshot]
  if (next.length > FAVORITE_TREND_SNAPSHOT_LIMIT) {
    next.splice(1, next.length - FAVORITE_TREND_SNAPSHOT_LIMIT)
    favoriteTrendSamplesOmitted.value = true
  }
  const range = favoriteTrendRangeSelection.value
  if ((range.start && !next.includes(range.start)) || (range.end && !next.includes(range.end))) {
    favoriteTrendRangeSelection.value = Object.freeze({ group: range.group })
    favoriteTrendRangeRevision++
    favoriteTrendRangeAutoReset.value = true
  }
  if (selectedFavoriteTrendBaseline.value && !next.includes(selectedFavoriteTrendBaseline.value)) {
    selectedFavoriteTrendBaseline.value = undefined
  }
  favoriteTrendManagementRevision++
  favoriteTrendSnapshots.value = Object.freeze(next)
}

function clearFavoriteTrendHistory() {
  const samples = favoriteTrendSnapshots.value
  const current = samples.at(-1)
  const revision = favoriteTrendManagementRevision
  return (event: MouseEvent): void => {
    if (!usable(event) || samples !== favoriteTrendSnapshots.value || current !== favoriteTrendSnapshots.value.at(-1)
      || revision !== favoriteTrendManagementRevision || samples.length <= 1 || !current) return
    favoriteTrendManagementRevision++
    favoriteTrendRangeSelection.value = Object.freeze({})
    favoriteTrendRangeRevision++
    favoriteTrendRangeAutoReset.value = false
    favoriteTrendSamplesOmitted.value = false
    favoriteTrendSnapshots.value = Object.freeze([current])
    selectedFavoriteTrendBaseline.value = undefined
    favoriteTrendHistoryTrimmed.value = true
    favoriteTrendManagementStatus.value = '已清除旧收藏数量样本，仅保留最新样本。'
  }
}

const favoriteGroupTrend = computed(() => {
  const start = favoriteTrendSnapshots.value[favoriteTrendBaselineIndex.value]
  const current = favoriteTrendSnapshots.value.at(-1)
  const groups = Object.freeze(VISITOR_WALL_FAVORITE_GROUPS.map((group, index) => {
    const from = start?.counts[index] ?? 0
    const to = current?.counts[index] ?? 0
    return Object.freeze({ group, from, to, delta: to - from })
  }))
  const from = start?.total ?? 0, to = current?.total ?? 0
  const total = Object.freeze({ from, to, delta: to - from })
  return Object.freeze({ groups, total, baselineIndex: favoriteTrendBaselineIndex.value,
    baselineLabel: favoriteTrendBaselineOptions.value[favoriteTrendBaselineIndex.value] ?? '当前样本',
    changed: groups.some(({ delta }) => delta !== 0) })
})

function favoriteTrendDelta(delta: number): string {
  return delta > 0 ? `+${delta}` : `${delta}`
}

const favoriteGroupComparison = computed(() => {
  const { groups, total } = favoriteGroupTrend.value
  return favoriteGroups.value.map(group => {
    const comparison = groups.find(row => row.group === group)
    const from = comparison?.from ?? 0, to = comparison?.to ?? 0
    const openingShare = total.from ? from / total.from * 100 : 0
    const currentShare = total.to ? to / total.to * 100 : 0
    const delta = Math.round((currentShare - openingShare) * 10) / 10
    return { group, from, to, share: currentShare.toFixed(1), points: `${delta > 0 ? '+' : ''}${delta.toFixed(1)}` }
  })
})
const FAVORITE_TREND_FILTERS = Object.freeze({ all: '全部净变化', up: '数量增加', down: '数量减少', same: '数量不变' })
type FavoriteTrendFilter = keyof typeof FAVORITE_TREND_FILTERS
const favoriteTrendFilter = ref<FavoriteTrendFilter>('all')
function matchesFavoriteTrend(delta: number, filter: FavoriteTrendFilter): boolean {
  return filter === 'all' || (filter === 'up' ? delta > 0 : filter === 'down' ? delta < 0 : delta === 0)
}
const visibleFavoriteGroupTrend = computed(() => favoriteGroupTrend.value.groups.filter(row => matchesFavoriteTrend(row.delta, favoriteTrendFilter.value)))
const favoriteTrendFilterCounts = computed(() => {
  const groups = favoriteGroupTrend.value.groups
  return Object.freeze({
    all: groups.length,
    up: groups.filter(row => row.delta > 0).length,
    down: groups.filter(row => row.delta < 0).length,
    same: groups.filter(row => row.delta === 0).length,
  })
})
const visibleFavoriteGroupComparison = computed(() => favoriteGroupComparison.value.filter(row => {
  const counts = favoriteGroupTrend.value.groups.find(item => item.group === row.group)
  return matchesFavoriteTrend(counts?.delta ?? 0, favoriteTrendFilter.value)
}))
let favoriteTrendFilterRevision = 0
function favoriteTrendFilterClick(filter: FavoriteTrendFilter) {
  const revision = favoriteTrendFilterRevision
  const samples = favoriteTrendSnapshots.value
  const baseline = favoriteTrendBaselineIndex.value
  const groups = favoriteGroups.value
  const names = favoriteGroupNames.value
  return (event: MouseEvent): void => {
    if (!usable(event) || revision !== favoriteTrendFilterRevision || samples !== favoriteTrendSnapshots.value
      || baseline !== favoriteTrendBaselineIndex.value || groups !== favoriteGroups.value || names !== favoriteGroupNames.value
      || !Object.hasOwn(FAVORITE_TREND_FILTERS, filter)) return
    favoriteTrendFilter.value = filter
  }
}
const favoriteTrendExportPreview = shallowRef<FavoriteTrendExportPreview>()
const favoriteTrendExportButton = ref<HTMLButtonElement>()
const favoriteTrendExportStatus = ref('')
const favoriteTrendManagementStatus = ref('')
let favoriteTrendExportUrl = ''
let favoriteTrendPreviewEvent: MouseEvent | null = null
let favoriteTrendExportRevision = 0
let favoriteTrendManagementRevision = 0
function createFavoriteTrendExportPreview(): FavoriteTrendExportPreview | null {
  const samples = favoriteTrendSnapshots.value
  const baseline = samples[favoriteTrendBaselineIndex.value]
  const current = samples.at(-1)
  if (!samples.length || !baseline || !current || !samples.includes(baseline)) return null
  const baselineCounts = VISITOR_WALL_FAVORITE_GROUPS.map((group, index) => Object.freeze({ groupId: group.id, count: baseline.counts[index] ?? 0 }))
  const currentCounts = VISITOR_WALL_FAVORITE_GROUPS.map((group, index) => Object.freeze({ groupId: group.id, count: current.counts[index] ?? 0 }))
  const baseTotal = baseline.total, currentTotal = current.total
  const deltaCounts = VISITOR_WALL_FAVORITE_GROUPS.map((group, index) => {
    const from = baseline.counts[index] ?? 0, to = current.counts[index] ?? 0
    const fromShare = baseTotal ? from / baseTotal * 100 : 0
    const toShare = currentTotal ? to / currentTotal * 100 : 0
    const points = Math.round((toShare - fromShare) * 10) / 10
    return Object.freeze({ groupId: group.id, count: to - from, sharePercent: toShare.toFixed(1), sharePointDelta: `${points > 0 ? '+' : ''}${points.toFixed(1)}` })
  })
  const payload = Object.freeze({ version: 1 as const, kind: 'favorite-count-comparison' as const,
    baseline: Object.freeze({ counts: Object.freeze(baselineCounts), total: baseTotal }),
    current: Object.freeze({ counts: Object.freeze(currentCounts), total: currentTotal }),
    delta: Object.freeze({ counts: Object.freeze(deltaCounts), total: currentTotal - baseTotal }),
  })
  return Object.freeze({ samples, baseline, current, payload })
}
function favoriteTrendExportClick(action: 'preview' | 'confirm' | 'cancel') {
  const existing = favoriteTrendExportPreview.value
  const captured = action === 'confirm' ? existing : createFavoriteTrendExportPreview()
  const revision = favoriteTrendExportRevision
  const previousEvent = favoriteTrendPreviewEvent
  return (event: MouseEvent): void => {
    if (!usable(event) || revision !== favoriteTrendExportRevision) return
    if (action === 'cancel') {
      if (!existing || existing !== favoriteTrendExportPreview.value) return
      clearFavoriteTrendExport()
      favoriteTrendExportButton.value?.focus()
      return
    }
    if (!captured || captured.samples !== favoriteTrendSnapshots.value || captured.baseline !== favoriteTrendSnapshots.value[favoriteTrendBaselineIndex.value]
      || captured.current !== favoriteTrendSnapshots.value.at(-1)) return
    if (action === 'preview') {
      if (favoriteTrendExportPreview.value) clearFavoriteTrendExport()
      favoriteTrendExportPreview.value = captured
      favoriteTrendPreviewEvent = event
      favoriteTrendExportStatus.value = '已准备收藏数量比较预览；尚未下载。'
      return
    }
    if (action !== 'confirm' || !existing || existing !== favoriteTrendExportPreview.value || existing !== captured
      || !previousEvent || event === previousEvent
      || existing.samples !== favoriteTrendSnapshots.value || existing.baseline !== favoriteTrendSnapshots.value[favoriteTrendBaselineIndex.value]
      || existing.current !== favoriteTrendSnapshots.value.at(-1)) return
    if (favoriteTrendExportUrl) URL.revokeObjectURL(favoriteTrendExportUrl)
    favoriteTrendExportUrl = ''
    try {
      favoriteTrendExportUrl = URL.createObjectURL(new Blob([JSON.stringify(existing.payload)], { type: 'application/json;charset=utf-8' }))
      const anchor = document.createElement('a')
      anchor.href = favoriteTrendExportUrl
      anchor.download = 'maimai-favorite-count-comparison-v1.json'
      anchor.click()
      if (!usable(event) || existing !== favoriteTrendExportPreview.value || existing.samples !== favoriteTrendSnapshots.value) {
        clearFavoriteTrendExport()
        return
      }
      favoriteTrendExportPreview.value = undefined
      favoriteTrendPreviewEvent = null
      favoriteTrendExportRevision++
      favoriteComparisonHistory.value = Object.freeze([existing.payload, ...favoriteComparisonHistory.value].slice(0, FAVORITE_COMPARISON_HISTORY_LIMIT))
      favoriteTrendExportStatus.value = '已发起收藏数量比较 JSON 下载；仅含固定分组聚合数据，不含纸条内容。'
      favoriteTrendExportButton.value?.focus()
    } catch {
      clearFavoriteTrendExport()
      if (usable(event)) favoriteTrendExportStatus.value = '未能导出收藏数量比较，请重试。'
    }
  }
}
// Retained count samples are not a complete event history after the cap is reached.
function retainedCountComparison(values: readonly number[]) {
  const to = values.at(-1) ?? 0, from = values.at(-2) ?? to
  return Object.freeze({ from, to, delta: to - from,
    min: values.length ? Math.min(...values) : 0, max: values.length ? Math.max(...values) : 0 })
}
const favoriteRetainedTrend = computed(() => {
  const samples = favoriteTrendSnapshots.value
  return Object.freeze({
    count: samples.length,
    groups: Object.freeze(favoriteGroups.value.map(group => Object.freeze({ group,
      ...retainedCountComparison(samples.map(sample => sample.counts[VISITOR_WALL_FAVORITE_GROUPS.indexOf(group)] ?? 0)),
    }))),
    total: retainedCountComparison(samples.map(sample => sample.total)),
  })
})
const favoriteTrendRange = computed(() => {
  const samples = favoriteTrendSnapshots.value
  if (!samples.length) return Object.freeze({ rows: Object.freeze([]), observations: 0, start: 0, end: 0,
    first: 0, latest: 0, net: 0, min: 0, max: 0, increases: 0, decreases: 0, unchanged: 0,
    increaseTotal: 0, decreaseTotal: 0, skipped: 0, scope: '总收藏' })
  const start = favoriteTrendRangeStartIndex.value
  const end = Math.max(start, favoriteTrendRangeEndIndex.value)
  const selectedGroup = favoriteTrendRangeSelection.value.group
  const groupIndex = selectedGroup ? VISITOR_WALL_FAVORITE_GROUPS.indexOf(selectedGroup) : -1
  const scope = selectedGroup ? favoriteGroupNames.value[selectedGroup.id] : '总收藏'
  const values = samples.slice(start, end + 1).map((sample, offset) => {
    const index = start + offset
    const count = groupIndex < 0 ? sample.total : sample.counts[groupIndex] ?? 0
    const previous = index > start ? samples[index - 1] : undefined
    // The cap retains the opening sample and the latest suffix, not their missing transition.
    const crossesEvictedSamples = !!previous && favoriteTrendSamplesOmitted.value && index === 1
    const before = previous && !crossesEvictedSamples
      ? groupIndex < 0 ? previous.total : previous.counts[groupIndex] ?? 0
      : undefined
    const delta = before === undefined ? undefined : count - before
    return Object.freeze({ index, label: favoriteTrendBaselineOptions.value[index] ?? `留存样本 ${index + 1}`,
      count, delta, gap: crossesEvictedSamples })
  })
  const counts = values.map(row => row.count)
  const deltas = values.flatMap(row => row.delta === undefined ? [] : [row.delta])
  return Object.freeze({ rows: Object.freeze(values), observations: values.length, start, end,
    first: counts[0] ?? 0, latest: counts.at(-1) ?? 0, net: (counts.at(-1) ?? 0) - (counts[0] ?? 0),
    min: counts.length ? Math.min(...counts) : 0, max: counts.length ? Math.max(...counts) : 0,
    increases: deltas.filter(delta => delta > 0).length, decreases: deltas.filter(delta => delta < 0).length,
    unchanged: deltas.filter(delta => delta === 0).length,
    increaseTotal: deltas.filter(delta => delta > 0).reduce((sum, delta) => sum + delta, 0),
    decreaseTotal: Math.abs(deltas.filter(delta => delta < 0).reduce((sum, delta) => sum + delta, 0)),
    skipped: values.filter(row => row.gap).length, scope,
  })
})
function resetFavoriteTrendRange() {
  const selection = favoriteTrendRangeSelection.value
  const samples = favoriteTrendSnapshots.value
  const revision = favoriteTrendRangeRevision
  return (event: MouseEvent): void => {
    if (!usable(event) || selection !== favoriteTrendRangeSelection.value || samples !== favoriteTrendSnapshots.value
      || revision !== favoriteTrendRangeRevision) return
    const button = event.currentTarget
    const restoreFocus = !!button && document.activeElement === button
    favoriteTrendRangeSelection.value = Object.freeze({})
    favoriteTrendRangeRevision++
    favoriteTrendRangeAutoReset.value = false
    const focusRevision = favoriteTrendRangeRevision
    if (restoreFocus) void nextTick(() => {
      if (!usable(event) || focusRevision !== favoriteTrendRangeRevision
        || (document.activeElement !== button && document.activeElement !== document.body)) return
      favoriteTrendRangeStartInput.value?.focus()
    })
  }
}

const favoriteGroupNames = shallowRef<VisitorWallFavoriteGroupNames>(createVisitorWallFavoriteGroupNames())
watch([favoriteTrendSnapshots, favoriteGroups, favoriteGroupNames], () => { favoriteTrendRangeRevision++ }, { flush: 'sync' })
watch([favoriteTrendSnapshots, selectedFavoriteTrendBaseline, favoriteRows, favoriteGroups, favoriteGroupNames], clearFavoriteTrendExport, { flush: 'sync' })
watch([favoriteTrendSnapshots, selectedFavoriteTrendBaseline, favoriteTrendFilter, favoriteGroups, favoriteGroupNames],
  () => { favoriteTrendFilterRevision++ }, { flush: 'sync' })
type FavoriteGroupExport = Readonly<{
  version: 1
  groupOrder: readonly VisitorWallFavoriteGroup['id'][]
  groupNames: readonly Readonly<{ id: VisitorWallFavoriteGroup['id']; name: string }>[]
  cards: readonly Readonly<{ id: VisitorWallFeaturedCard['id']; groupId: VisitorWallFavoriteGroup['id'] }>[]
}>
type FavoriteExportPreview = Readonly<{
  rows: readonly Favorite[]; groups: readonly VisitorWallFavoriteGroup[]; names: VisitorWallFavoriteGroupNames
  revision: number; payload: FavoriteGroupExport
}>
const favoriteExportPreview = shallowRef<FavoriteExportPreview>()
const favoriteExportButton = ref<HTMLButtonElement>()
const favoriteExportSummary = computed(() => {
  const payload = favoriteExportPreview.value?.payload
  return payload?.groupOrder.map(id => ({ id, name: payload.groupNames.find(group => group.id === id)!.name,
    count: payload.cards.filter(card => card.groupId === id).length })) ?? []
})
const favoriteExportStatus = ref('')
let favoriteExportUrl = ''
function releaseFavoriteExportUrl(): void {
  if (favoriteExportUrl) URL.revokeObjectURL(favoriteExportUrl)
  favoriteExportUrl = ''
}
function clearFavoriteExport(): void {
  releaseFavoriteExportUrl()
  favoriteExportPreview.value = undefined
  favoriteExportStatus.value = ''
}
function clearFavoriteTrendExport() {
  favoriteTrendExportRevision++
  favoriteTrendPreviewEvent = null
  if (favoriteTrendExportUrl) URL.revokeObjectURL(favoriteTrendExportUrl)
  favoriteTrendExportUrl = ''
  favoriteTrendExportPreview.value = undefined
  favoriteTrendExportStatus.value = ''
}
function exportFavoriteGroups() {
  const rows = favoriteRows.value, groups = favoriteGroups.value, names = favoriteGroupNames.value
  const revision = groupRevision
  return (event: MouseEvent): void => {
    if (!usable(event) || revision !== groupRevision || rows !== favoriteRows.value
      || groups !== favoriteGroups.value || names !== favoriteGroupNames.value) return
    clearFavoriteExport()
    if (groups.length !== VISITOR_WALL_FAVORITE_GROUPS.length || new Set(groups).size !== groups.length
      || !Array.from(groups).every(isVisitorWallFavoriteGroup)
      || !Array.from(rows).every(row => row && isVisitorWallFeaturedCard(row.card) && isVisitorWallFavoriteGroup(row.group))
      || new Set(rows.map(row => row.card)).size !== rows.length) return
    const groupNames = VISITOR_WALL_FAVORITE_GROUPS.map(group => ({
      id: group.id, name: normalizeVisitorWallFavoriteGroupName(names[group.id]),
    }))
    const normalizedNames = groupNames.map(group => group.name)
    if (normalizedNames.some(name => !name || name === '全部') || new Set(normalizedNames).size !== normalizedNames.length) return
    const cards = rows.map(row => Object.freeze({ id: row.card.id, groupId: row.group.id }))
      .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    const payload: FavoriteGroupExport = Object.freeze({ version: 1,
      groupOrder: Object.freeze(groups.map(group => group.id)),
      groupNames: Object.freeze(groupNames.map(group => Object.freeze({ id: group.id, name: group.name! }))),
      cards: Object.freeze(cards),
    })
    favoriteExportPreview.value = Object.freeze({ rows, groups, names, revision, payload })
    favoriteExportStatus.value = `已准备 ${groups.length} 个分组、${cards.length} 张收藏的配置预览；尚未下载。`
  }
}
function favoriteExportClick(preview: FavoriteExportPreview, action: 'download' | 'cancel') {
  return (event: MouseEvent): void => {
    if (!usable(event) || !preview || preview !== favoriteExportPreview.value || preview.revision !== groupRevision
      || preview.rows !== favoriteRows.value || preview.groups !== favoriteGroups.value || preview.names !== favoriteGroupNames.value) return
    if (action === 'cancel') { clearFavoriteExport(); favoriteExportButton.value?.focus(); return }
    if (action !== 'download') return
    releaseFavoriteExportUrl()
    try {
      favoriteExportUrl = URL.createObjectURL(new Blob([JSON.stringify(preview.payload)], { type: 'application/json;charset=utf-8' }))
      const anchor = document.createElement('a')
      anchor.href = favoriteExportUrl
      anchor.download = 'maimai-favorite-groups-v1.json'
      anchor.click()
      if (usable(event)) {
        favoriteExportPreview.value = undefined
        favoriteExportStatus.value = '已发起收藏分组 JSON 下载；仅含分组配置，不含纸条内容。'
        favoriteExportButton.value?.focus()
      }
    } catch {
      releaseFavoriteExportUrl()
      if (usable(event)) favoriteExportStatus.value = '未能导出收藏分组，请重试。'
    }
  }
}
type RenameEdit = { draft: string; composing: boolean; error: string }
const renameEdit = ref<RenameEdit | null>(null)
const renameInput = ref<HTMLInputElement>()
const renameButton = ref<HTMLButtonElement>()
let groupRevision = 0
watch(() => renameEdit.value?.composing, () => { favoriteTrendRangeRevision++ }, { flush: 'sync' })
watch(() => [favoriteRows.value, favoriteGroups.value, favoriteGroupNames.value] as const,
  () => { if (favoriteExportPreview.value) clearFavoriteExport() }, { flush: 'sync' })

function groupLabel(group: VisitorWallFavoriteGroup): string {
  return favoriteGroupNames.value[group.id]
}

function favoritesIn(group: VisitorWallFavoriteGroup | null) {
  return group ? Object.freeze(favoriteRows.value.filter(row => row.group === group)) : favoriteRows.value
}
const visibleFavorites = computed(() => favoritesIn(favoriteFilter.value))
function favoriteShare(count: number): number {
  const total = favorites.value.length
  return total ? Math.round(count / total * 100) : 0
}

function clearRename(): void {
  groupRevision++
  clearFavoriteExport()
  renameEdit.value = null
}

function updateRename(event: Event): void {
  const edit = renameEdit.value
  const input = renameInput.value
  if (!edit || !input || event.currentTarget !== input || document.hidden) return
  if (event.type === 'compositionstart') edit.composing = true
  if (event.type === 'compositionend') edit.composing = false
  if (!edit.composing) {
    edit.draft = input.value
    edit.error = ''
  }
}

// A preview change or a rename session retires captured group actions, even on the same group.
function groupClick(act: (event: MouseEvent, group: VisitorWallFavoriteGroup) => void) {
  const group = favoriteFilter.value
  const revision = groupRevision
  return (event: MouseEvent) => {
    if (!usable(event) || !group || favoriteFilter.value !== group || revision !== groupRevision) return
    act(event, group)
  }
}

function renameClick(action: 'begin' | 'save' | 'cancel') {
  return groupClick((event, group) => {
    const edit = renameEdit.value
    status.value = ''
    if (action === 'begin') {
      clearFavoriteExport()
      groupRevision++
      renameEdit.value = { draft: groupLabel(group), composing: false, error: '' }
    } else if (edit) {
      if (action === 'save') {
        const name = normalizeVisitorWallFavoriteGroupName(edit.draft)
        if (!name) {
          edit.error = `请输入 1 至 ${VISITOR_WALL_FAVORITE_GROUP_NAME_LIMIT} 个字的分组名。`
          return
        }
        if (name === '全部' || VISITOR_WALL_FAVORITE_GROUPS.some(other => other !== group && groupLabel(other) === name)) {
          edit.error = '这个名称已在使用，请换一个。'
          return
        }
        favoriteGroupNames.value = Object.freeze({ ...favoriteGroupNames.value, [group.id]: name })
        status.value = `已将分组改名为「${name}」。`
      }
      clearRename()
    }
    const current = groupRevision
    void nextTick(() => {
      if (current !== groupRevision || !usable(event)) return
      const target = renameEdit.value ? renameInput.value : renameButton.value
      target?.focus()
    })
  })
}

// Keep assignments with the original cards across moves. Removed rows have no history.
function replaceFavorites(cards: readonly VisitorWallFeaturedCard[]): void {
  favoriteRows.value = Object.freeze(cards.map(card => favoriteRows.value.find(row => row.card === card)
    ?? Object.freeze({ card, group: VISITOR_WALL_FAVORITE_GROUPS[0] })))
  if (!cards.length) favoriteFilter.value = null
}

const status = ref('')
type PostedNote = Readonly<VisitorWallEntry & { id: number }>
// Posted entries are immutable identities; adding/removing a note retires captured actions.
const notes = shallowRef<readonly PostedNote[]>(Object.freeze([]))
const full = computed(() => notes.value.length >= VISITOR_WALL_CAPACITY)
const visitorStats = computed(() => {
  const templates: VisitorWallTemplate[] = [...VISITOR_WALL_TEMPLATES]
  for (const note of notes.value) if (!templates.includes(note.template)) templates.push(note.template)
  return Object.freeze({
    total: notes.value.length,
    remaining: Math.max(0, VISITOR_WALL_CAPACITY - notes.value.length),
    templates: Object.freeze(templates.map(template => Object.freeze({
      id: template.id, label: template.label, count: notes.value.filter(note => note.template === template).length,
    }))),
    greetings: Object.freeze({
      accepted: notes.value.filter(note => note.reaction === 'accepted').length,
      cooldown: notes.value.filter(note => note.reaction === 'cooldown').length,
      unavailable: notes.value.filter(note => note.reaction === 'unavailable').length,
    }),
  })
})
const NOTE_REACTIONS = Object.freeze({ all: '全部招呼结果', none: '未招呼', accepted: '已触发', cooldown: '冷却中', unavailable: '暂不可用' })
type NoteReactionFilter = keyof typeof NOTE_REACTIONS
const noteFilter = shallowRef<Readonly<{ template: VisitorWallTemplate | null; reaction: NoteReactionFilter }>>({ template: null, reaction: 'all' })
const noteTemplates = computed(() => {
  const cards: VisitorWallTemplate[] = [...VISITOR_WALL_TEMPLATES]
  for (const note of notes.value) if (!cards.includes(note.template)) cards.push(note.template)
  // A removed final match must not leave the select without its selected option.
  if (noteFilter.value.template && !cards.includes(noteFilter.value.template)) cards.push(noteFilter.value.template)
  return cards
})
const visibleNotes = computed(() => notes.value.filter(note => (!noteFilter.value.template || note.template === noteFilter.value.template)
  && (noteFilter.value.reaction === 'all' || (note.reaction ?? 'none') === noteFilter.value.reaction)))
let noteFilterRevision = 0
watch(() => renameEdit.value?.composing, () => { noteFilterRevision++ }, { flush: 'sync' })
watch(notes, () => { noteFilterRevision++ }, { flush: 'sync' })
watch(noteFilter, () => { noteFilterRevision++ }, { flush: 'sync' })
function noteFilterChange(key: 'template' | 'reaction') {
  const filter = noteFilter.value, source = visitorStats.value, revision = noteFilterRevision
  return (event: Event): void => {
    const value = (event.target as HTMLSelectElement | null)?.value
    if (!locked || closed || !panel.value?.open || document.hidden || composing(event) || event.defaultPrevented
      || event.type !== 'change' || event.isTrusted !== true || filter !== noteFilter.value || source !== visitorStats.value
      || revision !== noteFilterRevision || typeof value !== 'string') return
    if (key === 'template') {
      const template = value === 'all' ? null : noteTemplates.value.find(card => card.id === value)
      if (template === undefined) return
      noteFilter.value = Object.freeze({ ...filter, template })
    } else if (Object.hasOwn(NOTE_REACTIONS, value)) {
      noteFilter.value = Object.freeze({ ...filter, reaction: value as NoteReactionFilter })
    }
  }
}
function resetNoteFilters() {
  const filter = noteFilter.value, source = visitorStats.value, revision = noteFilterRevision
  return (event: MouseEvent): void => {
    if (!usable(event) || filter !== noteFilter.value || source !== visitorStats.value || revision !== noteFilterRevision) return
    noteFilter.value = Object.freeze({ template: null, reaction: 'all' })
  }
}
type VisitorStatsFilter = Readonly<{
  template: VisitorWallTemplate | null; reaction: NoteReactionFilter; minimumCount: number; showEmpty: boolean
}>
function defaultVisitorStatsFilter(): VisitorStatsFilter {
  return Object.freeze({ template: null, reaction: 'all', minimumCount: 0, showEmpty: false })
}
const visitorStatsFilter = shallowRef<VisitorStatsFilter>(defaultVisitorStatsFilter())
const visitorStatsMinimums = Object.freeze(Array.from({ length: VISITOR_WALL_CAPACITY + 1 }, (_, count) => count))
function canonicalVisitorTemplate(template: unknown): template is VisitorWallTemplate {
  if (!template || typeof template !== 'object' || !('id' in template)) return false
  return createVisitorWallEntry(template.id)?.template === template
}
function canonicalPostedNote(note: PostedNote): boolean {
  return !!note && Number.isSafeInteger(note.id) && note.id >= 0 && Object.isFrozen(note)
    && canonicalVisitorTemplate(note.template)
    && (note.reaction === null || ['accepted', 'cooldown', 'unavailable'].includes(note.reaction))
}
const visitorStatsTemplates = computed(() => {
  const templates: VisitorWallTemplate[] = [...VISITOR_WALL_TEMPLATES]
  for (const note of notes.value) if (canonicalPostedNote(note) && !templates.includes(note.template)) templates.push(note.template)
  const current = visitorStatsFilter.value.template
  // Keep a removed featured type selectable, so a zero match never silently becomes "all".
  if (current && !templates.includes(current)) templates.push(current)
  return Object.freeze(templates)
})
type NoteAggregate = Readonly<{ count: number; none: number; accepted: number; cooldown: number; unavailable: number }>
type NoteAggregateRow = NoteAggregate & Readonly<{ templateId: VisitorWallTemplate['id'] }>
function countPostedNotes(source: readonly PostedNote[]): NoteAggregate {
  return Object.freeze({ count: source.length,
    none: source.filter(note => note.reaction === null).length,
    accepted: source.filter(note => note.reaction === 'accepted').length,
    cooldown: source.filter(note => note.reaction === 'cooldown').length,
    unavailable: source.filter(note => note.reaction === 'unavailable').length,
  })
}
const filteredVisitorStats = computed(() => {
  const filter = visitorStatsFilter.value
  const posted = notes.value.filter(canonicalPostedNote)
  const scoped = posted.filter(note => (!filter.template || note.template === filter.template)
    && (filter.reaction === 'all' || (note.reaction ?? 'none') === filter.reaction))
  const rows = visitorStatsTemplates.value.filter(template => !filter.template || template === filter.template).map(template => {
    const counts = countPostedNotes(scoped.filter(note => note.template === template))
    return Object.freeze({ template, ...counts })
  }).filter(row => row.count >= filter.minimumCount && (filter.showEmpty || row.count > 0))
  const totals = rows.reduce((sum, row) => ({ count: sum.count + row.count, none: sum.none + row.none,
    accepted: sum.accepted + row.accepted, cooldown: sum.cooldown + row.cooldown, unavailable: sum.unavailable + row.unavailable }),
  { count: 0, none: 0, accepted: 0, cooldown: 0, unavailable: 0 })
  return Object.freeze({ rows: Object.freeze(rows), totals: Object.freeze(totals), postedCount: posted.length, scopeCount: scoped.length })
})
const selectedPostedNotes = shallowRef<readonly PostedNote[]>(Object.freeze([]))
type NoteRemovalProposal = Readonly<{
  source: readonly PostedNote[]; selection: readonly PostedNote[]; filter: typeof noteFilter.value
  revision: number; items: readonly PostedNote[]
}>
const noteRemovalProposal = shallowRef<NoteRemovalProposal>()
const noteSelectionButton = ref<HTMLButtonElement>()
const noteManagementStatus = ref('')
let noteRemovalPreviewEvent: MouseEvent | null = null
// Handler factories read this during render; even a canceled IME session must rebind them.
const visitorActionRevision = ref(0)
const VISITOR_STATS_EXPORT_LIMIT = 8192
const VISITOR_STATS_ROW_LIMIT = 14 // Six standard and eight canonical featured types, not note identities.
type VisitorStatsExport = Readonly<{
  version: 1; kind: 'posted-note-statistics'
  scope: Readonly<{ templateId: VisitorWallTemplate['id'] | null; reaction: NoteReactionFilter; minimumCount: number; showEmpty: boolean }>
  postedCount: number; scopeCount: number; rows: readonly NoteAggregateRow[]; totals: NoteAggregate
}>
type VisitorStatsExportPreview = Readonly<{
  source: readonly PostedNote[]; filter: VisitorStatsFilter; revision: number
  format: 'json' | 'csv'; payload: VisitorStatsExport; contents: string
}>
const visitorStatsExportPreview = shallowRef<VisitorStatsExportPreview>()
const visitorStatsJsonButton = ref<HTMLButtonElement>()
const visitorStatsCsvButton = ref<HTMLButtonElement>()
const visitorStatsExportStatus = ref('')
let visitorStatsExportUrl = ''
let visitorStatsPreviewEvent: MouseEvent | null = null
function clearVisitorStatsExport(): void {
  if (visitorStatsExportUrl) URL.revokeObjectURL(visitorStatsExportUrl)
  visitorStatsExportUrl = ''
  visitorStatsExportPreview.value = undefined
  visitorStatsPreviewEvent = null
  visitorStatsExportStatus.value = ''
}
function retireVisitorActions(clearSelection = false): void {
  visitorActionRevision.value++
  noteRemovalProposal.value = undefined
  noteRemovalPreviewEvent = null
  noteManagementStatus.value = ''
  if (clearSelection && selectedPostedNotes.value.length) selectedPostedNotes.value = Object.freeze([])
  clearVisitorStatsExport()
}
watch([notes, noteFilter], () => retireVisitorActions(true), { flush: 'sync' })
watch([selectedPostedNotes, visitorStatsFilter, noteFilter, favoriteFilter, favoriteTrendFilter, selectedFavoriteTrendBaseline,
  favoriteTrendRangeSelection, favoriteGroups, favoriteGroupNames, () => renameEdit.value?.draft,
  () => renameEdit.value?.composing], () => retireVisitorActions(), { flush: 'sync' })
function visitorStatsFilterChange(key: 'template' | 'reaction' | 'minimum' | 'empty') {
  const filter = visitorStatsFilter.value, source = notes.value, revision = visitorActionRevision.value
  return (event: Event): void => {
    const value = (event?.target as HTMLSelectElement | null)?.value
    if (!locked || closed || !panel.value?.open || document.hidden || !event || composing(event) || event.defaultPrevented
      || event.type !== 'change' || event.isTrusted !== true || filter !== visitorStatsFilter.value || source !== notes.value
      || revision !== visitorActionRevision.value || typeof value !== 'string') return
    if (key === 'template') {
      const template = value === 'all' ? null : visitorStatsTemplates.value.find(card => card.id === value && canonicalVisitorTemplate(card))
      if (template !== undefined) visitorStatsFilter.value = Object.freeze({ ...filter, template })
    } else if (key === 'reaction' && Object.hasOwn(NOTE_REACTIONS, value)) {
      visitorStatsFilter.value = Object.freeze({ ...filter, reaction: value as NoteReactionFilter })
    } else if (key === 'minimum' && /^[0-6]$/.test(value) && visitorStatsMinimums.includes(Number(value))) {
      visitorStatsFilter.value = Object.freeze({ ...filter, minimumCount: Number(value) })
    } else if (key === 'empty' && (value === 'posted' || value === 'all')) {
      visitorStatsFilter.value = Object.freeze({ ...filter, showEmpty: value === 'all' })
    }
  }
}
function resetVisitorStatsFilters() {
  const filter = visitorStatsFilter.value, source = notes.value, revision = visitorActionRevision.value
  return (event: MouseEvent): void => {
    if (!usable(event) || filter !== visitorStatsFilter.value || source !== notes.value || revision !== visitorActionRevision.value) return
    visitorStatsFilter.value = defaultVisitorStatsFilter()
  }
}
function selectPostedNote(note: PostedNote) {
  const source = notes.value, revision = visitorActionRevision.value
  return (event: MouseEvent): void => {
    if (!usable(event) || source !== notes.value || revision !== visitorActionRevision.value
      || !canonicalPostedNote(note) || !visibleNotes.value.includes(note)) return
    selectedPostedNotes.value = Object.freeze(selectedPostedNotes.value.includes(note)
      ? selectedPostedNotes.value.filter(item => item !== note) : [...selectedPostedNotes.value, note])
  }
}
function selectPostedNotes(action: 'visible' | 'clear') {
  const source = notes.value, filter = noteFilter.value, revision = visitorActionRevision.value
  return (event: MouseEvent): void => {
    if (!usable(event) || source !== notes.value || filter !== noteFilter.value || revision !== visitorActionRevision.value) return
    if (action === 'clear') {
      selectedPostedNotes.value = Object.freeze([])
      restoreVisitorFocus(event, 'notes')
    } else if (action === 'visible' && visibleNotes.value.length && visibleNotes.value.every(canonicalPostedNote)) {
      selectedPostedNotes.value = Object.freeze([...visibleNotes.value])
    }
  }
}
function restoreVisitorFocus(event: MouseEvent, target: 'notes' | 'json' | 'csv', wasFocused = document.activeElement === event.currentTarget): void {
  const button = event.currentTarget
  if (!button || !wasFocused) return
  const revision = visitorActionRevision.value
  void nextTick(() => {
    if (!usable(event) || revision !== visitorActionRevision.value
      || (document.activeElement !== button && document.activeElement !== document.body)) return
    const control = target === 'notes' ? noteSelectionButton.value
      : target === 'json' ? visitorStatsJsonButton.value : visitorStatsCsvButton.value
    if (control?.isConnected && !control.disabled) control.focus()
    else if (target === 'notes') panel.value?.querySelector<HTMLSelectElement>('[data-visitor-note-template]')?.focus()
  })
}
function noteRemovalClick(action: 'preview' | 'confirm' | 'cancel') {
  const source = notes.value, selection = selectedPostedNotes.value, filter = noteFilter.value
  const proposal = noteRemovalProposal.value, previewEvent = noteRemovalPreviewEvent, revision = visitorActionRevision.value
  return (event: MouseEvent): void => {
    if (!usable(event) || revision !== visitorActionRevision.value || source !== notes.value || selection !== selectedPostedNotes.value
      || filter !== noteFilter.value) return
    if (action === 'cancel') {
      if (!proposal || proposal !== noteRemovalProposal.value) return
      retireVisitorActions()
      noteManagementStatus.value = '已取消取下预览，纸条未改变。'
      restoreVisitorFocus(event, 'notes')
      return
    }
    if (!selection.length || selection.length > VISITOR_WALL_CAPACITY || new Set(selection).size !== selection.length
      || selection.some(note => !canonicalPostedNote(note) || !source.includes(note) || !visibleNotes.value.includes(note))) return
    if (action === 'preview') {
      retireVisitorActions()
      noteRemovalProposal.value = Object.freeze({ source, selection, filter, revision: visitorActionRevision.value,
        items: Object.freeze([...selection]) })
      noteRemovalPreviewEvent = event
      noteManagementStatus.value = '已冻结所选纸条的取下预览；尚未取下，仍需另一次明确确认。'
      return
    }
    if (action !== 'confirm' || !proposal || proposal !== noteRemovalProposal.value || !previewEvent || event === previewEvent
      || proposal.revision !== visitorActionRevision.value || proposal.source !== source || proposal.selection !== selection
      || proposal.filter !== filter || proposal.items.length !== selection.length
      || proposal.items.some((note, index) => note !== selection[index])) return
    const removed = proposal.items.length
    notes.value = Object.freeze(source.filter(note => !proposal.items.includes(note)))
    noteManagementStatus.value = `已取下所选 ${removed} 张纸条；未招呼麦麦。`
    restoreVisitorFocus(event, 'notes')
  }
}
function removePostedNoteClick(note: PostedNote) {
  const source = notes.value, revision = visitorActionRevision.value
  return (event: MouseEvent): void => {
    if (!usable(event) || source !== notes.value || revision !== visitorActionRevision.value
      || !canonicalPostedNote(note) || !visibleNotes.value.includes(note)) return
    remove(event, note.id)
    restoreVisitorFocus(event, 'notes')
  }
}
function visitorStatsCsv(payload: VisitorStatsExport): string {
  const header = 'row_type,template_id,scope_template_id,reaction,minimum_count,show_empty,posted_count,scope_count,count,none,accepted,cooldown,unavailable'
  const { scope } = payload
  const row = (type: 'template' | 'total', templateId: string, counts: NoteAggregate) => [type, templateId,
    scope.templateId ?? 'all', scope.reaction, scope.minimumCount, scope.showEmpty, payload.postedCount, payload.scopeCount,
    counts.count, counts.none, counts.accepted, counts.cooldown, counts.unavailable].join(',')
  // Every cell is a fixed enum, boolean or bounded integer; no names, text or spreadsheet formulas.
  return [header, ...payload.rows.map(counts => row('template', counts.templateId, counts)), row('total', '', payload.totals)].join('\r\n') + '\r\n'
}
function projectVisitorStats(): VisitorStatsExport | null {
  const filter = visitorStatsFilter.value, source = notes.value, stats = filteredVisitorStats.value
  if (source.length > VISITOR_WALL_CAPACITY || !source.every(canonicalPostedNote) || new Set(source.map(note => note.id)).size !== source.length
    || !Object.hasOwn(NOTE_REACTIONS, filter.reaction) || !visitorStatsMinimums.includes(filter.minimumCount)
    || typeof filter.showEmpty !== 'boolean' || (filter.template && !canonicalVisitorTemplate(filter.template))) return null
  const rows = stats.rows.map(({ template, ...counts }) => Object.freeze({ templateId: template.id, ...counts }))
  if (rows.length > VISITOR_STATS_ROW_LIMIT || rows.some(row => row.count !== row.none + row.accepted + row.cooldown + row.unavailable)) return null
  return Object.freeze({ version: 1, kind: 'posted-note-statistics',
    scope: Object.freeze({ templateId: filter.template?.id ?? null, reaction: filter.reaction,
      minimumCount: filter.minimumCount, showEmpty: filter.showEmpty }),
    postedCount: stats.postedCount, scopeCount: stats.scopeCount, rows: Object.freeze(rows), totals: stats.totals,
  })
}
function visitorStatsExportClick(action: 'preview' | 'confirm' | 'cancel', format: 'json' | 'csv' = 'json') {
  const source = notes.value, filter = visitorStatsFilter.value, revision = visitorActionRevision.value
  const preview = visitorStatsExportPreview.value, previewEvent = visitorStatsPreviewEvent
  return (event: MouseEvent): void => {
    if (!usable(event) || revision !== visitorActionRevision.value || source !== notes.value || filter !== visitorStatsFilter.value
      || (format !== 'json' && format !== 'csv')) return
    if (action === 'cancel') {
      if (!preview || preview !== visitorStatsExportPreview.value || preview.format !== format) return
      retireVisitorActions()
      restoreVisitorFocus(event, format)
      return
    }
    if (action === 'preview') {
      const payload = projectVisitorStats()
      if (!payload) return
      const contents = format === 'json' ? JSON.stringify(payload) : visitorStatsCsv(payload)
      // Projection contains ASCII allowlists only, so this is also the UTF-8 byte limit.
      if (contents.length > VISITOR_STATS_EXPORT_LIMIT) return
      retireVisitorActions()
      visitorStatsExportPreview.value = Object.freeze({ source, filter, revision: visitorActionRevision.value, format, payload, contents })
      visitorStatsPreviewEvent = event
      visitorStatsExportStatus.value = `已准备 ${format.toUpperCase()} 聚合预览；尚未下载。`
      return
    }
    if (action !== 'confirm' || !preview || preview !== visitorStatsExportPreview.value || preview.format !== format
      || preview.revision !== visitorActionRevision.value || preview.source !== source || preview.filter !== filter
      || !previewEvent || event === previewEvent || JSON.stringify(projectVisitorStats()) !== JSON.stringify(preview.payload)) return
    clearVisitorStatsExport()
    const restoreFocus = document.activeElement === event.currentTarget
    try {
      const url = URL.createObjectURL(new Blob([preview.contents], { type: format === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8' }))
      visitorStatsExportUrl = url
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `maimai-posted-note-statistics-v1.${format}`
      anchor.click()
      if (!usable(event) || revision !== visitorActionRevision.value || source !== notes.value || filter !== visitorStatsFilter.value) {
        if (visitorStatsExportUrl === url) clearVisitorStatsExport()
        return
      }
      visitorActionRevision.value++
      visitorStatsExportStatus.value = `已发起 ${format.toUpperCase()} 下载；仅含当前筛选的固定纸条类型与招呼聚合，不含纸条身份或内容。`
      restoreVisitorFocus(event, format)
    } catch {
      clearVisitorStatsExport()
      visitorActionRevision.value++
      if (usable(event)) {
        visitorStatsExportStatus.value = '未能导出纸条聚合统计，请重新预览后重试。'
        restoreVisitorFocus(event, format, restoreFocus)
      }
    }
  }
}
const greeting = computed(() => visitorMoods.find(option => option.value === selected.value?.card.mood)?.label)
let nextId = 0
let closed = false
let locked = false
let previousFocus: HTMLElement | null = null
let background: HTMLElement | null = null
let previousInert = false
let previousOverflow = ''

let previewRevision = 0
function showPreview(card?: VisitorWallTemplate): void {
  // A cleared preview can return to the same card or to no selection at all.
  previewRevision++
  selected.value = card ? Object.freeze({ card }) : undefined
  status.value = ''
  clearRename()
}

function reset(): void {
  showPreview()
  retireVisitorActions(true)
  notes.value = Object.freeze([])
  noteFilter.value = Object.freeze({ template: null, reaction: 'all' })
  visitorStatsFilter.value = defaultVisitorStatsFilter()
  noteFilterRevision++
}

function release(): void {
  retireVisitorActions(true)
  clearFavoriteExport()
  // Clearing posted notes is independent of the dialog's private bookmarks.
  replaceFavorites([])
  clearFavoriteTrend()
  favoriteComparisonHistory.value = Object.freeze([])
  favoriteTrendFilter.value = 'all'
  favoriteGroups.value = VISITOR_WALL_FAVORITE_GROUPS
  favoriteGroupNames.value = createVisitorWallFavoriteGroupNames()
  feature.value = undefined
  document.removeEventListener('visibilitychange', visibilityChanged)
  if (panel.value?.open) panel.value.close()
  if (!locked) return
  locked = false
  document.body.style.overflow = previousOverflow
  if (background) background.inert = previousInert
  if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
}

function close(): void {
  if (closed) return
  closed = true
  reset()
  release()
  emit('close')
}

function composing(event: Event): boolean {
  const key = event as KeyboardEvent
  return !!renameEdit.value?.composing || key.isComposing || key.keyCode === 229
}

function usable(event: MouseEvent): boolean {
  return locked && !closed && !!panel.value?.open && !document.hidden && event?.type === 'click'
    && event.isTrusted === true && !event.defaultPrevented && !composing(event)
}

function select(event: MouseEvent, card: typeof VISITOR_WALL_TEMPLATES[number]): void {
  if (!usable(event) || !VISITOR_WALL_TEMPLATES.includes(card)) return
  showPreview(card)
}

function favoriteClick(preview: Preview) {
  return (event: MouseEvent) => {
    if (!usable(event) || !preview || selected.value !== preview) return
    const next = toggleVisitorWallFavorite(favorites.value, preview.card)
    if (!next) return
    replaceFavorites(next)
    recordFavoriteTrend()
    // Keep showing the same card while retiring every action from the old preview.
    showPreview(preview.card)
    status.value = favorited.value
      ? `已收藏「${preview.card.label}」，可在「${groupLabel(VISITOR_WALL_FAVORITE_GROUPS[0])}」中查看。`
      : `已取消收藏「${preview.card.label}」。`
  }
}

// Retire old posting and greeting actions even when the preview stays visible.
function refreshFavoritePreview(): void {
  const card = selected.value?.card
  showPreview(favorited.value && !visibleFavorites.value.some(row => row.card === card) ? undefined : card)
}

function filterFavoritesClick(group: VisitorWallFavoriteGroup | null) {
  const revision = previewRevision
  return (event: MouseEvent) => {
    if (!usable(event) || previewRevision !== revision || !favorites.value.length || group === favoriteFilter.value) return
    if (group !== null && !isVisitorWallFavoriteGroup(group)) return
    favoriteFilter.value = group
    refreshFavoritePreview()
    status.value = `「${group ? groupLabel(group) : '全部'}」共 ${visibleFavorites.value.length} 张收藏。`
  }
}

function favoriteRowClick(card: VisitorWallFeaturedCard, act: (event: MouseEvent, index: number) => void) {
  const revision = previewRevision
  return (event: MouseEvent) => {
    if (!usable(event) || previewRevision !== revision || !isVisitorWallFeaturedCard(card)) return
    const index = visibleFavorites.value.findIndex(row => row.card === card)
    if (index >= 0) act(event, index)
  }
}

function favoritePreviewClick(card: VisitorWallFeaturedCard) {
  return favoriteRowClick(card, () => showPreview(card))
}

// A disabled move button falls back to the moved card or, for group moves, the selected filter.
function restoreFavoriteFocus(event: MouseEvent, position?: number): void {
  const button = event.currentTarget as HTMLButtonElement | null
  if (!button || button !== document.activeElement) return
  const revision = groupRevision
  void nextTick(() => {
    if (!usable(event) || groupRevision !== revision) return
    if (document.activeElement !== button && document.activeElement !== document.body) return
    if (button.isConnected && !button.disabled) return button.focus()
    const rows = visibleFavorites.value
    const target = position === undefined ? undefined : rows[position] ?? rows.at(-1)
    const fallback = favoriteFilter.value ? '[data-filter][aria-pressed="true"]' : '.featured'
    panel.value?.querySelector<HTMLButtonElement>(target ? `[data-favorite="${target.card.id}"]` : fallback)?.focus()
  })
}

function groupFavoriteClick(card: VisitorWallFeaturedCard, group: VisitorWallFavoriteGroup) {
  return favoriteRowClick(card, (event, index) => {
    const current = visibleFavorites.value[index]!
    if (!isVisitorWallFavoriteGroup(group) || current.group === group) return
    favoriteRows.value = Object.freeze(favoriteRows.value.map(row => row === current ? Object.freeze({ card, group }) : row))
    recordFavoriteTrend()
    refreshFavoritePreview()
    status.value = `已将「${card.label}」移到「${groupLabel(group)}」。`
    restoreFavoriteFocus(event, index)
  })
}

const moveActions = { up: '上移', down: '下移' } as const
const favoriteActions = { ...moveActions, remove: '移除' } as const

function moveGroupClick(action: keyof typeof moveActions) {
  return groupClick((event, group) => {
    if (renameEdit.value) return
    const index = favoriteGroups.value.indexOf(group)
    const target = action === 'up' ? index - 1 : action === 'down' ? index + 1 : -1
    const neighbor = favoriteGroups.value[target]
    if (index < 0 || !neighbor) return
    const next = [...favoriteGroups.value]
    next[index] = neighbor
    next[target] = group
    favoriteGroups.value = Object.freeze(next)
    showPreview(selected.value?.card)
    status.value = `分组「${groupLabel(group)}」已移至第 ${target + 1} 位。`
    restoreFavoriteFocus(event)
  })
}

function manageFavoriteClick(card: VisitorWallFeaturedCard, action: VisitorWallFavoriteAction) {
  return favoriteRowClick(card, (event, index) => {
    const removing = action === 'remove'
    if (favoriteFilter.value && !removing) return
    const next = manageVisitorWallFavorite(favorites.value, card, action)
    if (!next) return
    const position = removing ? index : next.indexOf(card)
    replaceFavorites(next)
    recordFavoriteTrend()
    showPreview(removing && selected.value?.card === card ? undefined : selected.value?.card)
    status.value = removing ? `已从收藏中移除「${card.label}」。` : `「${card.label}」已移至第 ${position + 1} 位。`
    restoreFavoriteFocus(event, position)
  })
}

function featureClick(pick: VisitorWallFeature, action: 'preview' | 'next' | 'switch') {
  return (event: MouseEvent) => {
    if (!usable(event) || !pick || feature.value !== pick) return
    if (action === 'preview') {
      showPreview(pick.card)
    } else if (action === 'next' || action === 'switch') {
      const next = nextVisitorWallFeature(pick, action === 'switch')
      if (!next) return
      // Even a full cycle must retire the old preview and its captured actions.
      feature.value = next
      showPreview()
    }
  }
}

function postClick(preview: Preview, greet = false) {
  return (event: MouseEvent) => {
    if (!usable(event) || !preview || full.value || selected.value !== preview || (greet && !props.available)) return
    showPreview()
    const entry = createVisitorWallEntry(preview.card.id, greet ? props.react : undefined)
    if (!entry || closed || document.hidden) return
    notes.value = Object.freeze([Object.freeze({ ...entry, id: nextId++ }), ...notes.value])
    status.value = `「${entry.template.label}」已贴上。${entry.reaction ? visitorWallReactionText(entry.reaction) : ''}`
  }
}

function remove(event: MouseEvent, noteId: number): void {
  const note = notes.value.find(item => item.id === noteId)
  if (!usable(event) || !note || !canonicalPostedNote(note) || !visibleNotes.value.includes(note)) return
  notes.value = Object.freeze(notes.value.filter(item => item !== note))
  status.value = '已取下纸条。'
}

function keydown(event: KeyboardEvent): void {
  event.stopPropagation()
  if (composing(event)) {
    // Never turn an IME confirmation keystroke into an implicit dialog action.
    if (event.key === 'Enter' || event.key === 'Escape') event.preventDefault()
    return
  }
  if (event.key === 'Escape') { event.preventDefault(); close() }
}

function cancel(event: Event): void {
  event.preventDefault()
  if (!composing(event)) close()
}

function visibilityChanged(): void {
  if (document.hidden) close()
}

onMounted(() => {
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  try {
    panel.value?.showModal()
    if (!panel.value?.open) { close(); return }
  } catch { close(); return }
  previousOverflow = document.body.style.overflow
  background = document.getElementById('app')
  if (background) { previousInert = background.inert; background.inert = true }
  document.body.style.overflow = 'hidden'
  locked = true
  beginFavoriteTrend()
  document.addEventListener('visibilitychange', visibilityChanged)
  if (document.hidden) close()
})
onBeforeUnmount(() => {
  closed = true
  retireVisitorActions(true)
  clearFavoriteTrendExport()
  reset()
  release()
})
</script>

<template>
  <Teleport to="body">
    <dialog ref="panel" class="visitor-wall" data-private-surface :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-privacy`" @keydown="keydown" @keyup.stop @cancel="cancel" @close="close">
      <header>
        <h2 :id="`${id}-title`">本次访问的本机留言墙</h2>
        <button type="button" class="close" autofocus aria-label="关闭并清空本机留言墙" @click="close">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z" /></svg>
        </button>
      </header>
      <div class="wall-content">
        <p :id="`${id}-privacy`" class="privacy">纸条和收藏仅在当前弹窗可见，不会上传、发送给站主或共享给其他访客。关闭、切到后台或离开即清空。</p>
        <fieldset>
          <legend>选一张写好的纸条</legend>
          <div class="templates">
            <button v-for="card in VISITOR_WALL_TEMPLATES" :key="card.id" type="button" :aria-pressed="selected?.card === card" @click="select($event, card)">{{ card.label }}</button>
          </div>
        </fieldset>
        <fieldset v-if="feature">
          <legend>{{ feature.holiday ? '节日' : '日常' }}纸条精选</legend>
          <small>打开时按本地日期推荐，节日纸条全年可选。预览后可以收藏，不占纸条墙的位置。</small>
          <div class="form-row">
            <button type="button" class="featured" :aria-pressed="selected?.card === feature.card" :onClick="featureClick(feature, 'preview')">
              <span aria-live="polite" aria-atomic="true">预览「{{ feature.card.label }}」</span>
            </button>
            <button type="button" :onClick="featureClick(feature, 'next')">换一张</button>
            <button type="button" :onClick="featureClick(feature, 'switch')">{{ feature.holiday ? '看日常纸条' : '看节日纸条' }}</button>
          </div>
        </fieldset>
        <fieldset v-if="favorites.length">
          <legend>本次收藏 · {{ favorites.length }} 张</legend>
          <section class="favorite-distribution" :aria-label="`全部 ${favorites.length} 张收藏的分布`">
            <p>已分组 {{ favoriteGroupDistribution.grouped }} 张 · 未分组 {{ favoriteGroupDistribution.ungrouped }} 张；有收藏的命名分组 {{ favoriteGroupDistribution.populatedGroups }}/{{ favoriteGroupDistribution.namedGroupCount }} 个（空 {{ favoriteGroupDistribution.emptyGroups }} 个）。</p>
            <ol aria-label="按当前分组顺序统计收藏">
              <li v-for="({ group, count }) in favoriteGroupDistribution.groups" :key="group.id">
                <span>{{ groupLabel(group) }}</span>
                <span>{{ count }} 张 · {{ favoriteShare(count) }}%</span>
              </li>
            </ol>
            <small>按全部 {{ favorites.length }} 张收藏统计，不随当前筛选变化。</small>
          </section>
          <div class="group-options" role="group" aria-label="按分组查看收藏">
            <button v-for="group in favoriteFilters" :key="group?.id ?? 'all'" type="button"
              :data-filter="group?.id ?? 'all'" :aria-pressed="favoriteFilter === group"
              :onClick="filterFavoritesClick(group)">{{ group ? groupLabel(group) : '全部' }} {{ favoritesIn(group).length }}</button>
          </div>
          <small v-if="favoriteFilter && visibleFavorites.length">回到「全部」可以调整收藏顺序。</small>
          <small v-if="!favoriteFilter">选中分组可改名或调整分组顺序，名称和顺序只在本次弹窗内保留。</small>
          <div v-else-if="!renameEdit" class="group-options" role="group" :aria-label="`管理分组「${groupLabel(favoriteFilter)}」`">
            <button ref="renameButton" type="button" class="rename-group"
              :onClick="renameClick('begin')">重命名分组「{{ groupLabel(favoriteFilter) }}」</button>
            <button v-for="(label, action) in moveActions" :key="action" type="button"
              :aria-label="`${label}分组「${groupLabel(favoriteFilter)}」`"
              :disabled="favoriteFilter === (action === 'up' ? favoriteGroups[0] : favoriteGroups.at(-1))"
              :onClick="moveGroupClick(action)">{{ label }}分组</button>
          </div>
          <div v-else class="form-row rename-group-form">
            <label :for="`${id}-group`">「{{ groupLabel(favoriteFilter) }}」的新名称</label>
            <input :id="`${id}-group`" ref="renameInput" class="field" :value="renameEdit.draft" autocomplete="off"
              :maxlength="VISITOR_WALL_FAVORITE_GROUP_NAME_LIMIT" :aria-invalid="!!renameEdit.error"
              :aria-describedby="renameEdit.error ? `${id}-group-error` : undefined"
              @input="updateRename" @compositionstart="updateRename" @compositionend="updateRename" />
            <button type="button" :onClick="renameClick('save')">保存名称</button>
            <button type="button" :onClick="renameClick('cancel')">取消</button>
            <small v-if="renameEdit.error" :id="`${id}-group-error`" role="alert">{{ renameEdit.error }}</small>
          </div>
          <ol v-if="visibleFavorites.length" class="favorites" :aria-label="favoriteFilter ? `${groupLabel(favoriteFilter)}的收藏` : '收藏顺序'">
            <li v-for="({ card, group }, index) in visibleFavorites" :key="card.id">
              <div class="form-row">
                <button type="button" :data-favorite="card.id" :aria-pressed="selected?.card === card" :onClick="favoritePreviewClick(card)">预览收藏「{{ card.label }}」</button>
                <div :class="{ templates: !favoriteFilter }">
                  <template v-for="(label, action) in favoriteActions" :key="action">
                    <button v-if="!favoriteFilter || action === 'remove'" type="button"
                      :aria-label="`${label}收藏「${card.label}」`"
                      :disabled="(action === 'up' && index === 0) || (action === 'down' && index === favorites.length - 1)"
                      :onClick="manageFavoriteClick(card, action)">{{ favoriteFilter ? '移除收藏' : label }}</button>
                  </template>
                </div>
              </div>
              <details class="favorite-group">
                <summary :aria-label="`更改分组 · ${groupLabel(group)}，收藏「${card.label}」`">更改分组 · {{ groupLabel(group) }}</summary>
                <div class="group-options" role="group" :aria-label="`「${card.label}」的分组`">
                  <button v-for="option in favoriteGroups" :key="option.id" type="button"
                    :aria-pressed="group === option" :aria-label="`将「${card.label}」移到「${groupLabel(option)}」`"
                    :onClick="groupFavoriteClick(card, option)">{{ groupLabel(option) }}</button>
                </div>
              </details>
            </li>
          </ol>
          <p v-else class="empty">「{{ favoriteFilter ? groupLabel(favoriteFilter) : '全部' }}」还没有收藏。回到「全部」，点「更改分组」即可移入。</p>
        </fieldset>
        <small v-else>还没有收藏。预览精选纸条后，点「收藏」就能留在这里。</small>
        <section class="favorite-trend" :aria-labelledby="`${id}-favorite-trend`">
          <h3 :id="`${id}-favorite-trend`">收藏分组趋势</h3>
          <p>按全部收藏统计；本次打开起最多 24 份手动采样。可选一个已有留存样本作为比较起点；默认以{{ favoriteTrendHistoryTrimmed ? '清理后的最新样本' : '打开时样本' }}为起点，所选起点若移出留存范围则回到{{ favoriteTrendHistoryTrimmed ? '清理后的起点' : '打开时样本' }}。只表示数量差异，不代表时间走势。</p>
          <label v-if="favoriteTrendSnapshots.length > 1" :for="`${id}-favorite-trend-baseline`">趋势比较起点</label>
          <select v-if="favoriteTrendSnapshots.length > 1" :id="`${id}-favorite-trend-baseline`" data-favorite-trend-baseline :value="favoriteTrendBaselineIndex" :onChange="favoriteTrendBaselineChange(favoriteTrendSnapshots)">
            <option v-for="(label, index) in favoriteTrendBaselineOptions" :key="index" :value="index">{{ label }}</option>
          </select>
          <p data-favorite-trend-baseline-label role="status" aria-live="polite" aria-atomic="true">比较起点：{{ favoriteGroupTrend.baselineLabel }}；当前为最新留存样本。</p>
          <p v-if="!favoriteGroupTrend.changed" class="empty">各组与总计均无净变化{{ favorites.length ? '。' : '，当前没有收藏。' }}</p>
          <div class="group-options" role="group" aria-label="筛选收藏分组净变化">
            <button v-for="(label, filter) in FAVORITE_TREND_FILTERS" :key="filter" type="button"
              :data-favorite-trend-filter="filter" :aria-pressed="favoriteTrendFilter === filter"
              :onClick="favoriteTrendFilterClick(filter)">{{ label }} {{ favoriteTrendFilterCounts[filter] }}</button>
          </div>
          <ul aria-label="所选留存样本到当前的收藏数量净变化">
            <li v-for="({ group, from, to, delta }) in visibleFavoriteGroupTrend" :key="group.id">
              {{ groupLabel(group) }}：{{ from }} → {{ to }} 张（净变化 {{ favoriteTrendDelta(delta) }}）
            </li>
            <li v-if="favoriteTrendFilter === 'all' || matchesFavoriteTrend(favoriteGroupTrend.total.delta, favoriteTrendFilter)">总计：{{ favoriteGroupTrend.total.from }} → {{ favoriteGroupTrend.total.to }} 张（净变化 {{ favoriteTrendDelta(favoriteGroupTrend.total.delta) }}）</li>
            <li v-if="!visibleFavoriteGroupTrend.length && favoriteTrendFilter !== 'all' && !matchesFavoriteTrend(favoriteGroupTrend.total.delta, favoriteTrendFilter)" class="empty">当前筛选没有匹配的分组或总计变化。</li>
          </ul>
          <div class="favorite-comparison-scroll" role="region" :aria-labelledby="`${id}-favorite-comparison-title`" tabindex="0">
            <table class="favorite-comparison" :aria-describedby="`${id}-favorite-share-note`" data-favorite-group-comparison>
              <caption :id="`${id}-favorite-comparison-title`">全部收藏的分组占比净比较 · {{ FAVORITE_TREND_FILTERS[favoriteTrendFilter] }} · {{ visibleFavoriteGroupComparison.length }} / {{ favoriteGroupComparison.length }} 组</caption>
              <thead><tr><th scope="col">分组</th><th scope="col">比较起点（张）</th><th scope="col">当前（张）</th><th scope="col">当前占比（%）</th><th scope="col">占比变化（百分点）</th></tr></thead>
              <tbody>
                <tr v-for="row in visibleFavoriteGroupComparison" :key="row.group.id" :data-favorite-comparison-group="row.group.id">
                  <th scope="row">{{ groupLabel(row.group) }}</th><td>{{ row.from }}</td><td>{{ row.to }}</td><td>{{ row.share }}%</td><td>{{ row.points }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <small :id="`${id}-favorite-share-note`">分母为比较起点全部 {{ favoriteGroupTrend.total.from }} 张、当前全部 {{ favoriteGroupTrend.total.to }} 张收藏，不随筛选变化。总数为 0 时该侧占比按 0% 计；占比变化是当前减所选起点的百分点差，按未舍入占比计算后保留一位小数。仅为两端净比较，不是实时活动或时间线。</small>
          <p :id="`${id}-favorite-trend-export-note`" data-favorite-trend-export-note>导出只含规范分组 ID、比较起点与当前数量以及净变化和占比，不含纸条内容、分组自定义名称、时间戳或收藏清单。</p>
          <div class="form-row">
            <button ref="favoriteTrendExportButton" type="button" data-favorite-trend-export-preview :aria-expanded="!!favoriteTrendExportPreview" :aria-describedby="`${id}-favorite-trend-export-note`" :onClick="favoriteTrendExportClick('preview')">预览数量比较 JSON</button>
            <button v-if="favoriteTrendExportPreview" type="button" data-favorite-trend-export-cancel :onClick="favoriteTrendExportClick('cancel')">取消预览</button>
          </div>
          <div v-if="favoriteTrendExportPreview" data-favorite-trend-export-proposal>
            <p>比较起点：{{ favoriteGroupTrend.baselineLabel }} · {{ favoriteTrendExportPreview.payload.baseline.total }} 张；当前 {{ favoriteTrendExportPreview.payload.current.total }} 张。确认后导出固定分组数量和占比净变化。</p>
            <button type="button" data-favorite-trend-export-confirm :aria-describedby="`${id}-favorite-trend-export-note`" :onClick="favoriteTrendExportClick('confirm')">确认下载比较 JSON</button>
          </div>
          <p v-if="favoriteTrendExportStatus" data-favorite-trend-export-status role="status" aria-live="polite">{{ favoriteTrendExportStatus }}</p>
          <small>固定分组身份统计，筛选、改名或调整顺序不计变化。关闭、切到后台或离开即清空。</small>
          <details v-if="favoriteComparisonHistory.length" data-favorite-comparison-history>
            <summary>本次比较下载历史 · {{ favoriteComparisonHistory.length }}/{{ FAVORITE_COMPARISON_HISTORY_LIMIT }}</summary>
            <p>仅保留本次弹窗成功发起的最近 {{ FAVORITE_COMPARISON_HISTORY_LIMIT }} 次聚合比较，不含下载时间、卡片、分组名称或纸条内容；不代表完整事件历史。</p>
            <ol>
              <li v-for="(entry, index) in favoriteComparisonHistory" :key="index">比较 {{ index + 1 }} · 基线 {{ entry.baseline.total }} 张 → 当前 {{ entry.current.total }} 张 · 净变化 {{ entry.delta.total >= 0 ? '+' : '' }}{{ entry.delta.total }}</li>
            </ol>
          </details>
          <details data-favorite-retained-trend>
            <summary>留存数量样本比较 · {{ favoriteRetainedTrend.count }}/{{ FAVORITE_TREND_SNAPSHOT_LIMIT }}</summary>
            <p :id="`${id}-favorite-retained-note`">仅使用已有留存样本：最多 {{ FAVORITE_TREND_SNAPSHOT_LIMIT }} 份，保留{{ favoriteTrendHistoryTrimmed ? '清理时的最新样本作为新起点，及其后的' : '打开时与最近' }} {{ favoriteTrendHistoryTrimmed ? favoriteTrendSnapshots.length - 1 : FAVORITE_TREND_SNAPSHOT_LIMIT - 1 }} 份数量变化。最低/最高仅指留存范围，旧样本移出或手动清理后可能变化，不是全程极值；最近两份不是时间区间，不推断频率、次数或累计增减。不足两份时比较起点与最新样本相同，净变化按 0 计。</p>
            <div class="form-row" v-if="favoriteTrendSnapshots.length > 1">
              <button type="button" data-favorite-trend-clear-history :aria-describedby="`${id}-favorite-retained-note`" :onClick="clearFavoriteTrendHistory()">清除旧样本，仅保留最新</button>
            </div>
            <p v-if="favoriteTrendManagementStatus" data-favorite-trend-management-status role="status" aria-live="polite">{{ favoriteTrendManagementStatus }}</p>
            <div class="favorite-comparison-scroll" role="region" :aria-labelledby="`${id}-favorite-retained-title`" tabindex="0">
              <table class="favorite-comparison" :aria-describedby="`${id}-favorite-retained-note`" data-favorite-retained-comparison>
                <caption :id="`${id}-favorite-retained-title`">全部收藏的留存数量范围与最近两份比较（张）</caption>
                <thead><tr><th scope="col">分组</th><th scope="col">留存最低</th><th scope="col">留存最高</th><th scope="col">前一份</th><th scope="col">最新一份</th><th scope="col">最近净变化</th></tr></thead>
                <tbody>
                  <tr v-for="row in favoriteRetainedTrend.groups" :key="row.group.id" :data-favorite-retained-group="row.group.id">
                    <th scope="row">{{ groupLabel(row.group) }}</th><td>{{ row.min }}</td><td>{{ row.max }}</td><td>{{ row.from }}</td><td>{{ row.to }}</td><td>{{ favoriteTrendDelta(row.delta) }}</td>
                  </tr>
                </tbody>
                <tfoot><tr data-favorite-retained-total><th scope="row">全部收藏</th><td>{{ favoriteRetainedTrend.total.min }}</td><td>{{ favoriteRetainedTrend.total.max }}</td><td>{{ favoriteRetainedTrend.total.from }}</td><td>{{ favoriteRetainedTrend.total.to }}</td><td>{{ favoriteTrendDelta(favoriteRetainedTrend.total.delta) }}</td></tr></tfoot>
              </table>
            </div>
            <section class="retained-range" :aria-labelledby="`${id}-retained-range-title`" data-favorite-retained-range>
              <h4 :id="`${id}-retained-range-title`">按样本范围查看数量变化</h4>
              <p>从已留存的真实计数样本中选择范围和固定分组；这是观察序号，不是日期或等间隔时间。默认覆盖全部留存样本，选择端点后固定范围；端点倒序时按前后顺序排列，移出留存范围时回到全部留存样本。只汇总范围内可比较的相邻样本，不补造清理掉的样本，不推断新增或移除收藏的操作次数。</p>
              <div class="form-row retained-range-controls" role="group" :aria-describedby="`${id}-retained-range-note`" aria-label="选择留存样本与收藏分组">
                <label :for="`${id}-retained-range-start`">从样本</label>
                <select :id="`${id}-retained-range-start`" ref="favoriteTrendRangeStartInput" data-favorite-range-start :value="favoriteTrendRangeStartIndex" :onChange="favoriteTrendRangeChange('start', favoriteTrendSnapshots)">
                  <option v-for="(label, index) in favoriteTrendBaselineOptions" :key="`start-${index}`" :value="index">{{ label }}</option>
                </select>
                <label :for="`${id}-retained-range-end`">到样本</label>
                <select :id="`${id}-retained-range-end`" data-favorite-range-end :value="favoriteTrendRangeEndIndex" :onChange="favoriteTrendRangeChange('end', favoriteTrendSnapshots)">
                  <option v-for="(label, index) in favoriteTrendBaselineOptions" :key="`end-${index}`" :value="index">{{ label }}</option>
                </select>
                <label :for="`${id}-retained-range-group`">统计范围</label>
                <select :id="`${id}-retained-range-group`" data-favorite-range-group :value="favoriteTrendRangeSelection.group?.id ?? 'total'" :onChange="favoriteTrendRangeChange('group', favoriteTrendSnapshots)">
                  <option value="total">全部收藏</option>
                  <option v-for="group in VISITOR_WALL_FAVORITE_GROUPS" :key="group.id" :value="group.id">{{ groupLabel(group) }}</option>
                </select>
                <button v-if="favoriteTrendRangeSelection.start || favoriteTrendRangeSelection.end || favoriteTrendRangeSelection.group" type="button" data-favorite-range-reset :onClick="resetFavoriteTrendRange()">重置范围</button>
              </div>
              <p v-if="favoriteTrendRangeAutoReset" role="status" aria-live="polite" data-favorite-range-reset-status>所选样本已移出留存范围，范围已回到当前可用样本；没有重建旧样本。</p>
              <p :id="`${id}-retained-range-note`" role="status" aria-live="polite" aria-atomic="true" data-favorite-range-summary>
                {{ favoriteTrendRange.scope }} · {{ favoriteTrendRange.observations }} 份实际样本 · {{ favoriteTrendRange.first }} → {{ favoriteTrendRange.latest }} 张，端点净变化 {{ favoriteTrendDelta(favoriteTrendRange.net) }}；留存最低/最高 {{ favoriteTrendRange.min }}/{{ favoriteTrendRange.max }} 张。可比较相邻变化：增加 {{ favoriteTrendRange.increases }} 次（差值合计 {{ favoriteTrendDelta(favoriteTrendRange.increaseTotal) }} 张）· 减少 {{ favoriteTrendRange.decreases }} 次（差值合计 {{ favoriteTrendDelta(-favoriteTrendRange.decreaseTotal) }} 张）· 不变 {{ favoriteTrendRange.unchanged }} 次。{{ favoriteTrendRange.skipped ? `另有 ${favoriteTrendRange.skipped} 处跨已淘汰样本边界，未计作相邻变化。` : '' }}仅为当前保留数据范围，不代表全程。
              </p>
              <div class="favorite-comparison-scroll" role="region" :aria-labelledby="`${id}-retained-range-table-title`" tabindex="0">
                <table class="favorite-comparison retained-range-table" :aria-describedby="`${id}-retained-range-note`" data-favorite-retained-range-table>
                  <caption :id="`${id}-retained-range-table-title`">{{ favoriteTrendRange.scope }} · 所选留存样本计数（张）</caption>
                  <thead><tr><th scope="col">样本</th><th scope="col">张数</th><th scope="col">与前一份相邻留存样本之差</th></tr></thead>
                  <tbody>
                    <tr v-for="row in favoriteTrendRange.rows" :key="row.index" :data-favorite-range-sample="row.index">
                      <th scope="row">{{ row.label }}{{ row.gap ? ' · 前序样本已淘汰' : '' }}</th>
                      <td>{{ row.count }}</td>
                      <td>{{ row.delta === undefined ? '不可比较' : favoriteTrendDelta(row.delta) }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <small>此范围面板只显示聚合数量，不接入比较下载，不导出分组自定义名称、纸条、身份、日期或样本时间。</small>
            </section>
          </details>
        </section>
        <section class="favorite-trend" :aria-labelledby="`${id}-favorite-export-title`">
          <h3 :id="`${id}-favorite-export-title`">收藏分组文件预览</h3>
          <p>预览仅列出固定分组名称与各组收藏数量；只有再次确认才下载既有 v1 JSON 配置。</p>
          <button ref="favoriteExportButton" type="button" data-favorite-groups-export :aria-expanded="!!favoriteExportPreview" :aria-controls="favoriteExportPreview ? `${id}-favorite-export-preview` : undefined" :onClick="exportFavoriteGroups()">预览分组 JSON</button>
          <div v-if="favoriteExportPreview" :id="`${id}-favorite-export-preview`" data-favorite-groups-export-preview>
            <p>导出预览 · {{ favoriteExportPreview.payload.groupOrder.length }} 个分组 · {{ favoriteExportPreview.payload.cards.length }} 张收藏</p>
            <ul aria-label="待导出的分组收藏数量">
              <li v-for="row in favoriteExportSummary" :key="row.id" :data-favorite-export-group="row.id">{{ row.name }} · {{ row.count }} 张</li>
            </ul>
            <small>文件只含版本、固定分组顺序、规范化分组名称及精选纸条 ID／分组 ID；不含纸条内容、身份、时间戳或趋势。</small>
            <div class="form-row">
              <button type="button" data-favorite-groups-export-cancel :onClick="favoriteExportClick(favoriteExportPreview, 'cancel')">取消预览</button>
              <button type="button" data-favorite-groups-export-confirm :onClick="favoriteExportClick(favoriteExportPreview, 'download')">确认下载 JSON</button>
            </div>
          </div>
        </section>
        <p v-if="favoriteExportStatus" data-favorite-groups-export-status role="status" aria-live="polite">{{ favoriteExportStatus }}</p>
        <div v-if="selected" class="preview">
          <p class="message">{{ selected.card.text }}</p>
          <button v-if="isVisitorWallFeaturedCard(selected.card)" type="button" :aria-pressed="favorited" :onClick="favoriteClick(selected)">{{ favorited ? '取消收藏' : '收藏' }}「{{ selected.card.label }}」</button>
          <div class="form-row end">
            <button type="button" class="add" :disabled="full" :onClick="postClick(selected)">只贴纸条</button>
            <button type="button" :disabled="full || !available" :onClick="postClick(selected, true)">贴上并招呼麦麦 · {{ greeting }}</button>
          </div>
          <small>{{ available ? '招呼只传递固定情绪。5 秒冷却期间仍可贴纸条，不会自动重试。' : '场景暂不可用，仍可只贴纸条。' }}</small>
        </div>
        <p class="result" role="status" aria-live="polite" aria-atomic="true">{{ status }}</p>
        <section class="visitor-statistics favorite-distribution" :aria-labelledby="`${id}-visitor-statistics-title`" data-visitor-statistics>
          <h3 :id="`${id}-visitor-statistics-title`">本次纸条统计</h3>
          <p role="status" aria-live="polite" aria-atomic="true">已贴 {{ visitorStats.total }} / {{ VISITOR_WALL_CAPACITY }} 张 · 还可贴 {{ visitorStats.remaining }} 张。仅统计当前弹窗内的固定纸条，不代表访客人数、访问次数或站点流量。</p>
          <ul aria-label="本次固定纸条张数">
            <li v-for="row in visitorStats.templates" :key="row.id"><span>{{ row.label }}</span><span>{{ row.count }} 张</span></li>
          </ul>
          <small>显式招呼结果：触发 {{ visitorStats.greetings.accepted }} 次 · 冷却 {{ visitorStats.greetings.cooldown }} 次 · 不可用 {{ visitorStats.greetings.unavailable }} 次。未触发招呼的纸条不计入此项。</small>
        </section>
        <section class="visitor-aggregate" :aria-labelledby="`${id}-visitor-aggregate-title`" data-visitor-aggregate>
          <h3 :id="`${id}-visitor-aggregate-title`">按条件查看纸条聚合</h3>
          <p>独立筛选当前已贴的固定纸条，不改变纸条墙筛选、容量、收藏或招呼；没有访客人数统计。</p>
          <div class="form-row visitor-controls" role="group" aria-label="筛选纸条聚合统计" :aria-describedby="`${id}-visitor-aggregate-note`">
            <label :for="`${id}-stats-template`">统计纸条类型</label>
            <select :id="`${id}-stats-template`" data-visitor-stats-template :value="visitorStatsFilter.template?.id ?? 'all'" :onChange="visitorStatsFilterChange('template')">
              <option value="all">全部固定类型</option>
              <option v-for="card in visitorStatsTemplates" :key="card.id" :value="card.id">{{ card.label }}</option>
            </select>
            <label :for="`${id}-stats-reaction`">统计招呼结果</label>
            <select :id="`${id}-stats-reaction`" data-visitor-stats-reaction :value="visitorStatsFilter.reaction" :onChange="visitorStatsFilterChange('reaction')">
              <option v-for="(label, value) in NOTE_REACTIONS" :key="value" :value="value">{{ label }}</option>
            </select>
            <label :for="`${id}-stats-minimum`">每种至少（张）</label>
            <select :id="`${id}-stats-minimum`" data-visitor-stats-minimum :value="visitorStatsFilter.minimumCount" :onChange="visitorStatsFilterChange('minimum')">
              <option v-for="count in visitorStatsMinimums" :key="count" :value="count">{{ count }}</option>
            </select>
            <label :for="`${id}-stats-empty`">零张类型</label>
            <select :id="`${id}-stats-empty`" data-visitor-stats-empty :value="visitorStatsFilter.showEmpty ? 'all' : 'posted'" :onChange="visitorStatsFilterChange('empty')">
              <option value="posted">隐藏零张类型</option><option value="all">显示零张类型（仍需满足最少张数）</option>
            </select>
            <button type="button" data-visitor-stats-reset :onClick="resetVisitorStatsFilters()">重置统计筛选</button>
          </div>
          <p :id="`${id}-visitor-aggregate-note`" data-visitor-stats-summary role="status" aria-live="polite" aria-atomic="true">
            {{ visitorStatsFilter.template?.label ?? '全部固定类型' }} · {{ NOTE_REACTIONS[visitorStatsFilter.reaction] }} · 每种至少 {{ visitorStatsFilter.minimumCount }} 张 · {{ visitorStatsFilter.showEmpty ? '允许零张类型' : '隐藏零张类型' }}。
            显示 {{ filteredVisitorStats.rows.length }} 种，行合计 {{ filteredVisitorStats.totals.count }} 张；类型与招呼条件内 {{ filteredVisitorStats.scopeCount }} 张 / 全墙当前 {{ filteredVisitorStats.postedCount }} 张。
          </p>
          <p v-if="!filteredVisitorStats.rows.length" class="empty" data-visitor-stats-empty-state>当前统计筛选没有匹配类型，行合计为 0；不会改用全部纸条。可调整条件或重置统计筛选。</p>
          <p v-else-if="!filteredVisitorStats.totals.count" class="empty" data-visitor-stats-zero-state>当前显示的类型均为零张，没有符合条件的已贴纸条；零行不是访客。</p>
          <div class="favorite-comparison-scroll" role="region" :aria-labelledby="`${id}-visitor-aggregate-table-title`" tabindex="0">
            <table class="favorite-comparison visitor-aggregate-table" data-visitor-stats-table :aria-describedby="`${id}-visitor-aggregate-note ${id}-visitor-aggregate-denominator`">
              <caption :id="`${id}-visitor-aggregate-table-title`">当前筛选的固定纸条类型与招呼结果（张）</caption>
              <thead><tr><th scope="col">固定类型</th><th scope="col">张数</th><th scope="col">未招呼</th><th scope="col">已触发</th><th scope="col">冷却中</th><th scope="col">暂不可用</th></tr></thead>
              <tbody>
                <tr v-for="row in filteredVisitorStats.rows" :key="row.template.id" :data-visitor-stats-row="row.template.id">
                  <th scope="row">{{ row.template.label }}</th><td>{{ row.count }}</td><td>{{ row.none }}</td><td>{{ row.accepted }}</td><td>{{ row.cooldown }}</td><td>{{ row.unavailable }}</td>
                </tr>
              </tbody>
              <tfoot><tr data-visitor-stats-total><th scope="row">可见行合计</th><td>{{ filteredVisitorStats.totals.count }}</td><td>{{ filteredVisitorStats.totals.none }}</td><td>{{ filteredVisitorStats.totals.accepted }}</td><td>{{ filteredVisitorStats.totals.cooldown }}</td><td>{{ filteredVisitorStats.totals.unavailable }}</td></tr></tfoot>
            </table>
          </div>
          <small :id="`${id}-visitor-aggregate-denominator`">每张纸条只属于一种固定类型和一种招呼结果；分母仅为当前已贴纸条张数。最少张数与零张选项只筛选统计行，合计只加当前可见行；不推算访客、历史访问或累计招呼。</small>
          <section class="visitor-export" :aria-labelledby="`${id}-visitor-stats-export-title`">
            <h4 :id="`${id}-visitor-stats-export-title`">分享纸条聚合文件</h4>
            <p :id="`${id}-visitor-stats-export-note`">仅导出上表可见行、行合计、条件与当前纸条分母，最多 {{ VISITOR_STATS_ROW_LIMIT }} 种、{{ VISITOR_STATS_EXPORT_LIMIT }} 字节。仅含固定模板 ID 与招呼数量，不含纸条身份、正文、名称、会话、时间、口令或收藏。空筛选导出空行与零合计。</p>
            <div class="form-row" role="group" aria-label="预览纸条聚合导出" :aria-describedby="`${id}-visitor-stats-export-note`">
              <button ref="visitorStatsJsonButton" type="button" data-visitor-stats-preview-json :aria-expanded="visitorStatsExportPreview?.format === 'json'" :aria-controls="visitorStatsExportPreview?.format === 'json' ? `${id}-visitor-stats-export-preview` : undefined" :onClick="visitorStatsExportClick('preview', 'json')">预览统计 JSON</button>
              <button ref="visitorStatsCsvButton" type="button" data-visitor-stats-preview-csv :aria-expanded="visitorStatsExportPreview?.format === 'csv'" :aria-controls="visitorStatsExportPreview?.format === 'csv' ? `${id}-visitor-stats-export-preview` : undefined" :onClick="visitorStatsExportClick('preview', 'csv')">预览统计 CSV</button>
            </div>
            <div v-if="visitorStatsExportPreview" :id="`${id}-visitor-stats-export-preview`" class="visitor-proposal" data-visitor-stats-export-proposal :aria-labelledby="`${id}-visitor-stats-export-preview-title`">
              <h4 :id="`${id}-visitor-stats-export-preview-title`">{{ visitorStatsExportPreview.format.toUpperCase() }} 冻结预览 · 尚未下载</h4>
              <p data-visitor-stats-export-summary>{{ visitorStatsExportPreview.payload.rows.length }} 种可见类型 · 行合计 {{ visitorStatsExportPreview.payload.totals.count }} 张 · 条件内 {{ visitorStatsExportPreview.payload.scopeCount }} / 全墙 {{ visitorStatsExportPreview.payload.postedCount }} 张。变更条件、纸条或重命名后此预览失效。</p>
              <pre class="visitor-export-source" tabindex="0" :aria-label="`待下载的 ${visitorStatsExportPreview.format.toUpperCase()} 聚合文件内容`" data-visitor-stats-export-source>{{ visitorStatsExportPreview.contents }}</pre>
              <div class="form-row">
                <button type="button" data-visitor-stats-export-cancel :onClick="visitorStatsExportClick('cancel', visitorStatsExportPreview.format)">取消统计预览</button>
                <button type="button" data-visitor-stats-export-confirm :aria-describedby="`${id}-visitor-stats-export-note`" :onClick="visitorStatsExportClick('confirm', visitorStatsExportPreview.format)">确认下载统计 {{ visitorStatsExportPreview.format.toUpperCase() }}</button>
              </div>
            </div>
            <p v-if="visitorStatsExportStatus" data-visitor-stats-export-status role="status" aria-live="polite">{{ visitorStatsExportStatus }}</p>
          </section>
        </section>
        <div class="form-row">
          <strong>纸条墙 · {{ visitorStats.total }} / {{ VISITOR_WALL_CAPACITY }}</strong>
          <button v-if="notes.length" type="button" @click="usable($event) && reset()">清空纸条</button>
        </div>
        <div class="form-row visitor-controls" role="group" :aria-describedby="`${id}-note-filter-summary`" aria-label="筛选已贴纸条">
          <label :for="`${id}-note-template`">纸条类型</label>
          <select :id="`${id}-note-template`" data-visitor-note-template :value="noteFilter.template?.id ?? 'all'" :onChange="noteFilterChange('template')">
            <option value="all">全部纸条</option>
            <option v-for="card in noteTemplates" :key="card.id" :value="card.id">{{ card.label }}</option>
          </select>
          <label :for="`${id}-note-reaction`">招呼结果</label>
          <select :id="`${id}-note-reaction`" data-visitor-note-reaction :value="noteFilter.reaction" :onChange="noteFilterChange('reaction')">
            <option v-for="(label, value) in NOTE_REACTIONS" :key="value" :value="value">{{ label }}</option>
          </select>
          <button v-if="noteFilter.template || noteFilter.reaction !== 'all'" type="button" data-visitor-note-reset :onClick="resetNoteFilters()">重置纸条筛选</button>
        </div>
        <p :id="`${id}-note-filter-summary`" data-visitor-note-summary role="status" aria-live="polite" aria-atomic="true">显示 {{ visibleNotes.length }} / {{ notes.length }} 张 · {{ noteFilter.template?.label ?? '全部纸条' }} · {{ NOTE_REACTIONS[noteFilter.reaction] }}。筛选仅影响展示，不改变容量、统计或招呼结果。</p>
        <section class="visitor-note-management" :aria-labelledby="`${id}-note-management-title`" data-visitor-note-management>
          <h3 :id="`${id}-note-management-title`">管理已贴纸条</h3>
          <p :id="`${id}-note-selection-note`">仅选择当前可见的已贴纸条；选择与预览不会取下或招呼麦麦。筛选、纸条变化会清除选择，重命名或输入法组合会取消旧预览；批量取下仍需另一次明确确认。</p>
          <div class="form-row" role="group" aria-label="选择要管理的已贴纸条" :aria-describedby="`${id}-note-selection-note ${id}-note-selection-summary`">
            <button ref="noteSelectionButton" type="button" data-visitor-notes-select-visible :disabled="!visibleNotes.length" :onClick="selectPostedNotes('visible')">选择当前可见 {{ visibleNotes.length }} 张</button>
            <button type="button" data-visitor-notes-clear-selection :disabled="!selectedPostedNotes.length" :onClick="selectPostedNotes('clear')">清除纸条选择</button>
            <button type="button" data-visitor-notes-remove-preview :disabled="!selectedPostedNotes.length" :aria-expanded="!!noteRemovalProposal" :aria-controls="noteRemovalProposal ? `${id}-note-removal-proposal` : undefined" :onClick="noteRemovalClick('preview')">预览取下所选</button>
          </div>
          <p :id="`${id}-note-selection-summary`" data-visitor-notes-selection-summary role="status" aria-live="polite" aria-atomic="true">已选 {{ selectedPostedNotes.length }} / 当前可见 {{ visibleNotes.length }} 张 · 全墙 {{ notes.length }} / {{ VISITOR_WALL_CAPACITY }} 张。</p>
          <div v-if="noteRemovalProposal" :id="`${id}-note-removal-proposal`" class="visitor-proposal" data-visitor-notes-remove-proposal :aria-labelledby="`${id}-note-removal-title`">
            <h4 :id="`${id}-note-removal-title`">取下所选 {{ noteRemovalProposal.items.length }} 张 · 尚未执行</h4>
            <ul aria-label="冻结的待取下纸条">
              <li v-for="note in noteRemovalProposal.items" :key="note.id">第 {{ noteRemovalProposal.source.indexOf(note) + 1 }} 张 · {{ note.template.label }} · {{ NOTE_REACTIONS[note.reaction ?? 'none'] }}</li>
            </ul>
            <p :id="`${id}-note-removal-note`">只取下这里列出的当前规范纸条，不影响未选择纸条、收藏或麦麦。条件变化后必须重新选择和预览。</p>
            <div class="form-row">
              <button type="button" data-visitor-notes-remove-cancel :onClick="noteRemovalClick('cancel')">取消取下预览</button>
              <button type="button" data-visitor-notes-remove-confirm :aria-describedby="`${id}-note-removal-note`" :onClick="noteRemovalClick('confirm')">确认取下所选 {{ noteRemovalProposal.items.length }} 张</button>
            </div>
          </div>
          <p v-if="noteManagementStatus" data-visitor-notes-management-status role="status" aria-live="polite">{{ noteManagementStatus }}</p>
        </section>
        <p v-if="full">墙已满，取下一张就能贴新的。</p>
        <ol v-if="visibleNotes.length" class="notes" aria-label="仅你可见的本机留言">
          <li v-for="note in visibleNotes" :key="note.id" :data-visitor-note="note.id">
            <strong>{{ note.template.label }}</strong>
            <p class="message">{{ note.template.text }}</p>
            <small v-if="note.reaction">{{ visitorWallReactionText(note.reaction) }}</small>
            <div class="form-row">
              <button type="button" :data-visitor-note-select="note.id" :aria-pressed="selectedPostedNotes.includes(note)" :aria-label="`${selectedPostedNotes.includes(note) ? '已选择 · 再点取消' : '选择这张纸条'} · 第 ${notes.indexOf(note) + 1} 张纸条 · ${note.template.label}`" :aria-describedby="`${id}-note-selection-note`" :onClick="selectPostedNote(note)">{{ selectedPostedNotes.includes(note) ? '已选择 · 再点取消' : '选择这张纸条' }}</button>
              <button type="button" :aria-label="`取下第 ${notes.indexOf(note) + 1} 张纸条`" :onClick="removePostedNoteClick(note)">取下</button>
            </div>
          </li>
        </ol>
        <p v-else-if="notes.length" class="empty" data-visitor-note-empty>没有符合条件的纸条。可重置筛选查看全部，隐藏的纸条仍占用墙面容量。</p>
        <p v-else class="empty">这里还是空的。选好纸条后，点「只贴纸条」就能把它留在墙上。</p>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
.visitor-wall { position: fixed; inset: 0; margin: auto; box-sizing: border-box; width: min(540px, calc(100% - 24px)); max-height: calc(100dvh - 24px); padding: 0; overflow: auto; overscroll-behavior: contain; border: 1px solid #ffffff45; border-radius: 10px; background: #192b27; color: #f5f5ed; letter-spacing: 0; box-shadow: 0 16px 70px #061b1866; }
.visitor-wall::backdrop { background: #0813119c; }
header { display: flex; align-items: center; gap: 8px; padding: 10px 10px 10px 20px; border-bottom: 1px solid #ffffff26; }
h2 { margin: 0; font: 500 19px/1.5 'Songti SC', SimSun, serif; }
button { min-height: 44px; min-width: 44px; max-width: 100%; padding: 8px 10px; border: 1px solid #ffffff40; border-radius: 6px; background: transparent; color: #fff; font: inherit; cursor: pointer; touch-action: manipulation; overflow-wrap: anywhere; }
button:focus-visible, summary:focus-visible, .visitor-export-source:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
button:hover { background: #ffffff12; } button:disabled { opacity: .55; cursor: default; }
.close { display: grid; place-items: center; margin-left: auto; flex: 0 0 44px; border: 0; }
.wall-content { padding: 16px 20px; font-size: 14px; line-height: 1.65; }
.privacy { margin: 0 0 12px; color: #e0e8df; }
.empty { color: #d3e0d8; }
.notes { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(170px, 100%), 1fr)); gap: 16px; margin: 16px 0; padding: 0; list-style: none; }
.notes li { position: relative; padding: 16px 14px 10px; background: #f4ebd7; color: #253a32; border-radius: 2px 2px 12px; box-shadow: 0 5px 9px #071b1640; }
.notes li:nth-child(even) { background: #deeadf; }
.notes li::before { content: ''; position: absolute; top: -5px; left: calc(50% - 22px); width: 44px; height: 12px; background: #dec48bd9; transform: rotate(-4deg); }
.notes small, .notes button { color: inherit; } .notes button { border: 0; text-decoration: underline; }
.notes button[aria-pressed='true'] { color: #fff; }
.notes button:focus-visible { outline-color: #253a32; }
.message { margin: 6px 0; overflow-wrap: anywhere; font: 500 16px/1.6 'Songti SC', SimSun, serif; }
fieldset { padding: 0; margin: 0 0 16px; border: 0; min-width: 0; } legend { margin-bottom: 8px; }
.templates { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.favorite-distribution { margin: 8px 0 12px; padding: 10px 12px; border-inline-start: 2px solid #dec48b; background: #ffffff08; }
.favorite-distribution p { margin: 0 0 6px; }
.favorite-distribution ol, .visitor-statistics ul { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(130px, 100%), 1fr)); gap: 4px 12px; margin: 0; padding: 0; list-style: none; }
.favorite-distribution li { display: flex; justify-content: space-between; gap: 8px; min-width: 0; overflow-wrap: anywhere; }
.favorite-distribution li span:last-child { flex: 0 0 auto; color: #e0e8df; font-variant-numeric: tabular-nums; }
.favorite-trend { margin: 12px 0 16px; }
.favorite-trend h3, .visitor-statistics h3 { margin: 0 0 6px; font-size: 14px; font-weight: 650; }
.favorite-trend h4, .visitor-aggregate h4 { margin: 12px 0 6px; font-size: 13px; font-weight: 650; }
.visitor-note-management, .visitor-aggregate { margin: 14px 0; padding: 12px; border: 1px solid #ffffff26; border-radius: 8px; background: #ffffff08; }
.visitor-note-management h3, .visitor-aggregate h3 { margin: 0 0 6px; font-size: 15px; font-weight: 650; }
.visitor-note-management p, .visitor-aggregate p { margin: 4px 0 8px; }
.visitor-note-management .form-row, .visitor-aggregate .form-row { align-items: center; }
.visitor-controls label { flex: 0 0 auto; font-size: 12px; color: #e0e8df; }
.visitor-controls select { flex: 1 1 10em; min-width: min(9em, 100%); min-height: 44px; padding: 8px 26px 8px 10px; border: 1px solid #ffffff55; border-radius: 6px; background: #0c1c18; color: #fff; font: inherit; }
.visitor-controls select:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.visitor-proposal { margin: 10px 0; padding: 12px; border-inline-start: 3px solid #dec48b; background: #ffffff0c; }
.visitor-proposal h4 { margin-top: 0; }
.visitor-proposal ul { margin: 6px 0; padding-inline-start: 1.5em; }
.visitor-aggregate-table { min-width: 520px; }
.visitor-export-source { max-height: 14em; overflow: auto; padding: 10px; border: 1px solid #ffffff30; border-radius: 6px; background: #0c1c18; color: #fff; white-space: pre-wrap; overflow-wrap: anywhere; font: 12px/1.5 ui-monospace, SFMono-Regular, Consolas, monospace; }
.visitor-export > p { overflow-wrap: anywhere; }
.favorite-trend p { margin: 0 0 6px; }
.retained-range { margin-top: 14px; padding: 12px; border: 1px solid #ffffff26; border-radius: 8px; background: #ffffff08; }
.retained-range-controls { align-items: center; }
.retained-range-controls label { flex: 0 0 auto; font-size: 12px; color: #e0e8df; }
.retained-range-controls select { flex: 1 1 8em; min-width: 7em; min-height: 40px; padding: 6px 24px 6px 8px; border: 1px solid #ffffff55; border-radius: 6px; background: #0c1c18; color: #fff; font: inherit; }
.retained-range-controls select:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.retained-range [data-favorite-range-summary] { font-variant-numeric: tabular-nums; }
.retained-range [data-favorite-range-reset-status] { color: #e0e8df; }
.favorite-trend ul { margin: 0 0 6px; padding-inline-start: 1.5em; font-variant-numeric: tabular-nums; }
.favorite-comparison-scroll { max-width: 100%; margin-block: 10px 6px; overflow-x: auto; overscroll-behavior-inline: contain; }
.favorite-comparison-scroll:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.favorite-comparison { width: 100%; min-width: 440px; margin: 0; border-collapse: collapse; color: #fff; font-size: 12px; font-variant-numeric: tabular-nums; }
.favorite-comparison caption { text-align: start; padding-bottom: 6px; }
.favorite-comparison th, .favorite-comparison td { padding: 6px 4px; border-bottom: 1px solid #ffffff40; text-align: end; vertical-align: top; overflow-wrap: anywhere; }
.favorite-comparison th:first-child { text-align: start; }
.retained-range-table { min-width: 360px; }
.favorites { margin: 0; padding-inline-start: 1.5em; }
.favorites .form-row > .templates, .favorites .form-row > button { flex: 1 1 12em; min-width: 0; }
.group-options { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 6px; }
.group-options button { flex: 1 1 auto; }
.favorite-group summary { width: fit-content; padding-block: 12px; color: #e0e8df; cursor: pointer; overflow-wrap: anywhere; }
.rename-group { min-height: 32px; padding: 4px 8px; font-size: 12px; }
.rename-group-form { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 4px 0 8px; }
.rename-group-form label { font-size: 12px; }
.rename-group-form input { min-width: 0; flex: 1 1 10em; min-height: 36px; padding: 6px 8px; border: 1px solid #ffffff55; border-radius: 6px; background: #0c1c18; color: #fff; font: inherit; }
.rename-group-form button { min-height: 36px; font-size: 12px; }
button[aria-pressed='true'] { background: #425b4c; border-color: #fff; font-weight: 650; }
.preview { border-left: 2px solid #dec48b; padding-left: 12px; }
.preview small { margin-top: 8px; }
small { display: block; color: #c1d0c7; font-size: 12px; overflow-wrap: anywhere; }
.form-row { margin-top: 12px; flex-wrap: wrap; gap: 8px; }
.add { background: #385445; } .result { margin: 10px 0; overflow-wrap: anywhere; }
@media (max-height: 430px) { .wall-content { padding: 10px 16px; } .privacy, fieldset { margin-bottom: 10px; } }
</style>
