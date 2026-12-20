
<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useRoute } from 'vue-router'
import PageNav from '@/components/PageNav.vue'
const Lightbox = defineAsyncComponent(() => import('@/components/Lightbox.vue'))
import { useCopyActionFeedback } from '@/composables/useCopyActionFeedback'

const route = useRoute()
const linkagePlace = computed(() => typeof route.query.place === 'string' ? route.query.place.trim() : '')
const linkageDate = computed(() => typeof route.query.date === 'string' ? route.query.date.trim() : '')
const linkageHighlight = computed(() => typeof route.query.highlight === 'string' ? route.query.highlight.trim() : '')
const linkageDismissed = ref(false)
const hasLinkageQuery = computed(() => Boolean(linkagePlace.value || linkageDate.value || linkageHighlight.value))
const linkageSummary = computed(() => {
  const parts: string[] = []
  if (linkagePlace.value) parts.push(`地点「${linkagePlace.value}」`)
  if (linkageDate.value) parts.push(`日期「${linkageDate.value}」`)
  if (linkageHighlight.value) parts.push(`关键词「${linkageHighlight.value}」`)
  return parts.join(' · ')
})
function isYearbookLinkageMatch(entry: { key?: string; title?: string; date?: string; content?: string; author?: string }): boolean {
  if (!hasLinkageQuery.value || linkageDismissed.value) return false
  const p = linkagePlace.value.toLowerCase()
  const d = linkageDate.value.toLowerCase()
  const h = linkageHighlight.value.toLowerCase()
  const titleText = (entry.title || '').toLowerCase()
  const contentText = (entry.content || '').toLowerCase()
  const dateText = (entry.date || '').toLowerCase()
  const authorText = (entry.author || '').toLowerCase()
  const keyText = (entry.key || '').toLowerCase()
  return Boolean(
    (p && (titleText.includes(p) || contentText.includes(p)))
    || (d && dateText.includes(d))
    || (h && (keyText === h || titleText.includes(h) || contentText.includes(h) || authorText.includes(h)))
  )
}
watch([linkagePlace, linkageDate, linkageHighlight], () => { linkageDismissed.value = false })

const YearbookSlideshow = defineAsyncComponent(() => import('@/components/yearbook/asyncPanels').then((m) => m.YearbookSlideshow))
const YearbookComparePanel = defineAsyncComponent(() => import('@/components/yearbook/asyncPanels').then((m) => m.YearbookComparePanel))
const YearbookMapPanel = defineAsyncComponent(() => import('@/components/yearbook/asyncPanels').then((m) => m.YearbookMapPanel))
const YearbookSearchBar = defineAsyncComponent(() => import('@/components/yearbook/asyncPanels').then((m) => m.YearbookSearchBar))
const YearbookPrintPanel = defineAsyncComponent(() => import('@/components/yearbook/asyncPanels').then((m) => m.YearbookPrintPanel))
const CopyActionFeedback = defineAsyncComponent(() => import('@/components/CopyActionFeedback.vue'))

import { coupleCheckAuth, type CoupleAuthor, type CoupleMoment } from '@/lib/api'
import { getJournalEntry, listJournalEntries, type JournalBook, type JournalSummary } from '@/lib/nest-journal'
import { useCoupleProfile } from '@/composables/useCoupleProfile'
import { fetchJson, HttpError, safeStorage } from '@/utils'
import {
  buildYearbookCsvExport, buildYearbookExportSummary, buildYearbookHtml, buildYearbookJsonExport, countYearbookUtf8Bytes,
  measureYearbookCsvExportBytes,
  measureYearbookJsonExportBytes,
  createDefaultYearbookFilters, extractYearbookSearchSuggestions, filterYearbookTimelineAndWall,
  hasActiveYearbookFilters, isInlineYearbookPhoto, sanitizeYearbookFilenamePart, searchYearbookCandidates,
  sortYearbookRecords, YEARBOOK_SELECTION_LIMIT, YEARBOOK_STRUCTURED_EXPORT_LIMIT_BYTES,
  YearbookExportTooLargeError, yearbookSourceLabels,
  type YearbookRecord, type YearbookSortMode, type YearbookSource,
} from '@/lib/yearbook'
import {
  computeDaysTogether, computeMonthlyDistribution, downloadYearbookPoster, POSTER_THEMES,
  type YearbookPosterTheme,
} from '@/utils/yearbookExport'

interface BookState { entries: JournalSummary[]; offset: number; hasMore: boolean; loaded: boolean; loading: boolean; error: string; retryMore: boolean; limited: boolean }
interface Candidate {
  key: string
  id: number
  source: YearbookSource
  date: string
  title: string
  author: string
  excerpt: string
  photoCount: number
  moment?: CoupleMoment
}

const API_BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/+$/, '')
const TOKEN_KEY = 'tangwz:couple-token'
const AUTHOR_KEY = 'tangwz:couple-author'
const books: JournalBook[] = ['diary', 'daily', 'album']
const profile = useCoupleProfile()
const names = computed(() => [profile.value?.name1 || 'Tangwz', profile.value?.name2 || 'Lixq'])
const authorName = (value: string): string => value.toLowerCase() === 'lixq' ? names.value[1]! : value.toLowerCase() === 'tangwz' ? names.value[0]! : value
const paths = {
  lock: 'M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0v3',
  book: 'M12 5C8 2 3 3 2 4v15c4-2 7-1 10 1 3-2 6-3 10-1V4c-4-2-7-1-10 1Zm0 0v15',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  print: 'M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6z',
  share: 'M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13',
  close: 'M6 6l12 12M18 6 6 18',
  refresh: 'M20 7v5h-5M4 17v-5h5M5.3 7a8 8 0 0 1 13.2-2L20 7M4 17l1.5 2A8 8 0 0 0 18.7 17',
}
const emptyBook = (): BookState => ({ entries: [], offset: 0, hasMore: false, loaded: false, loading: false, error: '', retryMore: false, limited: false })
const emptyBooks = (): Record<JournalBook, BookState> => ({ diary: emptyBook(), daily: emptyBook(), album: emptyBook() })
const bookStates = ref(emptyBooks())
const moments = ref<CoupleMoment[]>([])
const momentsLoaded = ref(false)
const momentsLoading = ref(false)
const momentsHasMore = ref(false)
const momentsError = ref('')
const momentsRetryMore = ref(false)
const token = ref(safeStorage.get(TOKEN_KEY) ?? '')
const tokenInput = ref('')
const author = ref<CoupleAuthor | null>(null)
const authenticating = ref(false)
const authError = ref('')
const year = ref(new Date().getFullYear())
const title = ref(`${year.value} 年度回忆册`)
const sourceFilter = ref<'all' | YearbookSource>('all')
const monthFilter = ref<'all' | string>('all')
const onlyWithPhotos = ref(false)
const searchQuery = ref('')
const searchSortMode = ref<YearbookSortMode>('date-desc')
const viewMode = ref<'timeline' | 'album' | 'report' | 'map'>('timeline')
const timelineOrder = ref<'desc' | 'asc'>('desc')
const lightbox = ref<{ images: string[]; index: number } | null>(null)
const selection = ref(new Set<string>())
const previewRecords = ref<YearbookRecord[]>([])
const previewHtml = ref('')
const previewLoading = ref(false)
const error = ref('')
const notice = ref('')
const {
  state: copyActionState,
  message: copyActionMessage,
  manualText: copyActionText,
  copyText: copyYearbookText,
  reset: clearYearbookCopy,
} = useCopyActionFeedback()
let shareRevision = 0
function resetYearbookCopy(): void {
  shareRevision++
  clearYearbookCopy()
}
const printFrame = ref<HTMLIFrameElement>()
const printDocument = ref('')
const printing = ref(false)
const exportingPoster = ref(false)
const posterTheme = ref<YearbookPosterTheme>('midnight')
const posterThemeList = Object.values(POSTER_THEMES)
const posterPreviewCard = computed(() => {
  const theme = POSTER_THEMES[posterTheme.value] ?? posterThemeList[0]
  const keywords = [
    `${year.value} 年度记忆`,
    annualReport.value.busiestMonth ? `${annualReport.value.busiestMonth.label}高光` : '四季同行',
    `${annualReport.value.activeMonths} 个活跃月`,
  ]
  const milestoneSummary = `${annualReport.value.totalEntries} 条回忆 · ${annualReport.value.totalPhotos} 张精选照片 · ${annualReport.value.activeMonths} 个活跃月份`
  return {
    theme,
    keywords,
    featuredPhotos: annualReport.value.totalPhotos,
    milestoneSummary,
  }
})
const slideshowOpen = ref(false)
const showPrintStudio = ref(false)
let alive = true
let session = 0
let dataRevision = 0
let previewRevision = 0
let previewController: AbortController | undefined
let downloadUrl: string | undefined
let downloadTimer: ReturnType<typeof setTimeout> | undefined
const MAX_EXPORT_BYTES = YEARBOOK_STRUCTURED_EXPORT_LIMIT_BYTES
const exportBusy = ref(false)
const exportOptionsOpen = ref(false)
const exportFormat = ref<'json' | 'csv'>('json')
const exportIncludePhotos = ref(true)
const exportByteLimit = ref(MAX_EXPORT_BYTES)
const exportCompleted = ref(false)
const EXPORT_BYTE_LIMITS = [250_000, 500_000, 1_000_000, MAX_EXPORT_BYTES] as const
const exportSources = ['diary', 'daily', 'album', 'moment'] as const
const exportInstanceId = `yb-export-${useId()}`
const exportPreviewSnapshot = ref(0)
const structuredExportRevision = ref(0)
const controllers = new Set<AbortController>()
const currentYear = new Date().getFullYear()
const filterTabs: Array<{ key: 'all' | YearbookSource; label: string }> = [
  { key: 'all', label: '全部' },
  ...(['diary', 'daily', 'album', 'moment'] as const).map((key) => ({ key, label: yearbookSourceLabels[key] })),
]
const yearValid = computed(() => Number.isInteger(year.value) && year.value >= 1900 && year.value <= 2199)
const loading = computed(() => momentsLoading.value || books.some((book) => bookStates.value[book].loading))
const directoryLoaded = computed(() => books.some((book) => bookStates.value[book].loaded))
const anyLoaded = computed(() => directoryLoaded.value || momentsLoaded.value)
const sourceCoverage = computed(() => {
  const counts = { complete: 0, loading: 0, error: 0, unread: 0, more: 0, limited: 0 }
  for (const book of books) {
    const state = bookStates.value[book]
    counts[state.loading ? 'loading' : state.error ? 'error' : !state.loaded ? 'unread' : state.limited ? 'limited' : state.hasMore ? 'more' : 'complete']++
  }
  counts[momentsLoading.value ? 'loading' : momentsError.value ? 'error' : !momentsLoaded.value ? 'unread' : momentsHasMore.value ? 'more' : 'complete']++
  return counts
})
const sourceCoverageText = computed(() => {
  const c = sourceCoverage.value
  return [`已读完 ${c.complete}/4 个来源`, c.loading && `${c.loading} 个读取中`, c.error && `${c.error} 个读取失败，可在下方重试`, c.unread && `${c.unread} 个尚未读取`, c.more && `${c.more} 个仍有更早记录`, c.limited && `${c.limited} 个已到读取上限，更早记录未确认`].filter(Boolean).join('；') + '。'
})
const candidateEmptyText = computed(() => loading.value ? '正在读取回忆，已读取内容会保留。'
  : sourceCoverage.value.unread === 4 ? '目录还没有翻开。请先读取来源。'
    : sourceCoverage.value.complete === 4 ? '四个来源已读取完毕，没有这一年的记录。'
      : sourceCoverage.value.error ? '已读取范围内尚无这一年的记录；仍有来源未成功读取，请在上方重试。'
        : '已读取范围内尚无这一年的记录；来源尚未读完，请查看上方读取状态。')
const currentStep = computed(() => previewRecords.value.length ? 3 : anyLoaded.value ? 2 : 1)
const COMPARE_PREFS_KEY = 'tangwz:yearbook-compare-prefs'
function readComparePrefs(): { yearA?: number; yearB?: number; diffOnly?: boolean } {
  try {
    if (typeof localStorage === 'undefined') return {}
    const raw = localStorage.getItem(COMPARE_PREFS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as { yearA?: unknown; yearB?: unknown; diffOnly?: unknown }
    return {
      yearA: typeof parsed.yearA === 'number' && Number.isInteger(parsed.yearA) ? parsed.yearA : undefined,
      yearB: typeof parsed.yearB === 'number' && Number.isInteger(parsed.yearB) ? parsed.yearB : undefined,
      diffOnly: typeof parsed.diffOnly === 'boolean' ? parsed.diffOnly : false,
    }
  } catch {
    return {}
  }
}
const initialComparePrefs = readComparePrefs()
const showCompare = ref(false)
const compareYear = ref(initialComparePrefs.yearB ?? currentYear - 1)
const compareDiffOnly = ref(Boolean(initialComparePrefs.diffOnly))
if (initialComparePrefs.yearA && initialComparePrefs.yearA >= 1900 && initialComparePrefs.yearA <= 2199) {
  year.value = initialComparePrefs.yearA
}
watch([year, compareYear, compareDiffOnly], ([yearA, yearB, diffOnly]) => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(COMPARE_PREFS_KEY, JSON.stringify({ yearA, yearB, diffOnly }))
    }
  } catch {
    // ignore storage errors
  }
})

const allCompareItems = computed(() => [
  ...books.flatMap((book) =>
    bookStates.value[book].entries.map((entry) => ({
      source: book,
      date: entry.entry_date,
      photoCount: entry.photo_count || 0,
      author: entry.author,
      title: entry.title,
      excerpt: entry.excerpt,
    })),
  ),
  ...moments.value.map((moment) => ({
    source: 'moment' as const,
    date: localDate(moment.created_at),
    photoCount: moment.images.length,
    author: moment.author,
    title: moment.content.trim().split('\n')[0]?.slice(0, 60) || '一起留下的照片',
    excerpt: moment.content.slice(0, 160),
  })),
])

const discoveredYears = computed(() => {
  const set = new Set<number>([currentYear])
  for (const book of books) {
    for (const entry of bookStates.value[book].entries) {
      const y = Number(entry.entry_date.slice(0, 4))
      if (Number.isInteger(y) && y >= 1900 && y <= 2199) set.add(y)
    }
  }
  for (const item of moments.value) {
    const y = Number(localDate(item.created_at).slice(0, 4))
    if (Number.isInteger(y) && y >= 1900 && y <= 2199) set.add(y)
  }
  return [...set].sort((a, b) => b - a)
})
const candidates = computed<Candidate[]>(() => [
  ...books.flatMap((book) => bookStates.value[book].entries.map((entry) => ({
    key: `${book}:${entry.id}`, id: entry.id, source: book, date: entry.entry_date,
    title: entry.title, author: entry.author, excerpt: entry.excerpt, photoCount: entry.photo_count,
  }))),
  ...moments.value.map((moment): Candidate => ({
    key: `moment:${moment.id}`, id: moment.id, source: 'moment', date: localDate(moment.created_at),
    title: moment.content.trim().split('\n')[0]?.slice(0, 60) || '一起留下的照片', author: moment.author,
    excerpt: moment.content.slice(0, 160), photoCount: moment.images.length, moment,
  })),
].filter((entry) => entry.date.startsWith(`${year.value}-`))
  .sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key)))
const sourceCounts = computed<Record<'all' | YearbookSource, number>>(() => {
  const counts: Record<'all' | YearbookSource, number> = { all: candidates.value.length, diary: 0, daily: 0, album: 0, moment: 0 }
  for (const entry of candidates.value) counts[entry.source]++
  return counts
})
const monthTimeline = computed(() => {
  const map = new Map<string, number>()
  const base = sourceFilter.value === 'all' ? candidates.value : candidates.value.filter((entry) => entry.source === sourceFilter.value)
  for (const entry of base) {
    const m = entry.date.slice(5, 7)
    if (m) map.set(m, (map.get(m) ?? 0) + 1)
  }
  return [...map.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, count]) => ({ month, label: `${Number(month)}月`, count }))
})
const searchSuggestions = computed(() => extractYearbookSearchSuggestions(candidates.value))
const filteredCandidates = computed(() => {
  const shared = filterYearbookTimelineAndWall(candidates.value, {
    source: sourceFilter.value,
    month: monthFilter.value,
    onlyWithPhotos: onlyWithPhotos.value,
  })
  const searched = searchYearbookCandidates(
    shared.map((entry) => ({
      ...entry,
      content: entry.moment?.content ?? entry.excerpt,
      sourceLabel: yearbookSourceLabels[entry.source],
    })),
    searchQuery.value,
    { sort: searchSortMode.value },
  )
  return timelineOrder.value === 'asc' ? [...searched].reverse() : searched
})

function resetYearbookFilters(): void {
  const defaults = createDefaultYearbookFilters()
  sourceFilter.value = defaults.source
  monthFilter.value = defaults.month
  onlyWithPhotos.value = defaults.onlyWithPhotos
  searchQuery.value = ''
}

function jumpToAlbumByMonth(date: string): void {
  const m = date.slice(5, 7)
  if (m) monthFilter.value = m
  viewMode.value = 'album'
}

interface AlbumPhoto {
  id: string
  src: string
  caption: string
  title: string
  date: string
  author: string
  sourceLabel: string
}

const albumPhotos = computed<AlbumPhoto[]>(() => {
  const items: AlbumPhoto[] = []
  const previewByKey = new Map(previewRecords.value.map((r) => [r.key, r]))
  for (const entry of filteredCandidates.value) {
    const previewRecord = previewByKey.get(entry.key)
    if (previewRecord) {
      previewRecord.photos.forEach((photo, idx) => {
        if (!photo.dataUrl) return
        items.push({
          id: `${entry.key}#${idx}`,
          src: photo.dataUrl,
          caption: photo.caption || entry.title,
          title: entry.title,
          date: entry.date,
          author: authorName(entry.author),
          sourceLabel: yearbookSourceLabels[entry.source],
        })
      })
    } else if (entry.moment?.images.length) {
      entry.moment.images.forEach((src, idx) => {
        if (!src) return
        items.push({
          id: `${entry.key}#${idx}`,
          src,
          caption: entry.title,
          title: entry.title,
          date: entry.date,
          author: authorName(entry.author),
          sourceLabel: yearbookSourceLabels[entry.source],
        })
      })
    }
  }
  return items
})

function openAlbumLightbox(index: number): void {
  const images = albumPhotos.value.map((p) => p.src)
  if (!images.length) return
  lightbox.value = { images, index }
}

const annualReport = computed(() => {
  const list = candidates.value
  const totalEntries = list.length
  let totalPhotos = 0
  const monthCounts = new Map<string, number>()
  const sourceCountsMap: Record<YearbookSource, number> = { diary: 0, daily: 0, album: 0, moment: 0 }
  const tagCounts = new Map<string, number>()

  for (const entry of list) {
    totalPhotos += entry.photoCount
    sourceCountsMap[entry.source] += 1
    const m = entry.date.slice(5, 7)
    if (m) monthCounts.set(m, (monthCounts.get(m) ?? 0) + 1)
    const text = `${entry.title} ${entry.excerpt} ${entry.moment?.content ?? ''}`
    for (const match of text.matchAll(/#([^\s#.,!?，。！？]+)/g)) {
      const tag = match[1]?.trim()
      if (tag) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
    }
  }

  let busiestMonth: { label: string; count: number } | null = null
  for (const [m, count] of monthCounts.entries()) {
    if (!busiestMonth || count > busiestMonth.count) {
      busiestMonth = { label: `${Number(m)}月`, count }
    }
  }

  const chronological = [...list].sort((a, b) => a.date.localeCompare(b.date))
  const firstMemory = chronological[0] ?? null
  const lastMemory = chronological.length ? chronological[chronological.length - 1]! : null
  const topTags = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([tag, count]) => ({ tag, count }))

  return {
    totalEntries,
    totalPhotos,
    activeMonths: monthCounts.size,
    busiestMonth,
    sourceCounts: sourceCountsMap,
    firstMemory,
    lastMemory,
    topTags,
  }
})

async function copyReportSummary(): Promise<void> {
  if (!alive || !author.value) return
  resetYearbookCopy()
  const r = annualReport.value
  const lines = [
    `${year.value} 年度报告 · ${names.value[0]} & ${names.value[1]}`,
    `共记录 ${r.totalEntries} 条回忆，珍藏 ${r.totalPhotos} 张照片，活跃 ${r.activeMonths} 个月`,
    r.busiestMonth ? `最忙碌月份：${r.busiestMonth.label}（${r.busiestMonth.count} 条）` : '',
    r.firstMemory ? `年度第一条：${r.firstMemory.date}《${r.firstMemory.title}》` : '',
    r.lastMemory ? `年度最近一条：${r.lastMemory.date}《${r.lastMemory.title}》` : '',
    r.topTags.length ? `热门标签：${r.topTags.map((t) => `#${t.tag}(${t.count})`).join(' ')}` : '',
  ].filter(Boolean)
  notice.value = ''
  await copyYearbookText(lines.join('\n'), {
    success: '已复制年度报告摘要。',
    manual: '浏览器未允许自动复制；下方保留了年度报告摘要，请手动复制。',
  })
}
const preview = computed(() => previewRecords.value.map((record) => {
  const inlinePhotos = record.photos.filter((photo) => isInlineYearbookPhoto(photo.dataUrl))
  return { ...record, inlinePhotos, omittedPhotos: record.photos.length - inlinePhotos.length }
}))

const exportOptions = computed(() => ({ year: year.value, title: title.value, names: names.value, records: previewRecords.value }))
const exportSummary = computed(() => previewRecords.value.length
  ? buildYearbookExportSummary(exportOptions.value, {
      includeInlinePhotos: exportFormat.value === 'json' && exportIncludePhotos.value,
      includePhotoCaptions: exportIncludePhotos.value,
    })
  : null)
const exportPhotoPolicyLabel = computed(() => exportFormat.value === 'json'
  ? (exportIncludePhotos.value ? '可离线图片会嵌入 JSON；其他图片只保留省略标记。' : 'JSON 不携带图片 data URL 或说明文字。')
  : (exportIncludePhotos.value ? 'CSV 仅包含照片数量和说明文字，不携带图片 data URL。' : 'CSV 仅包含照片数量，不携带图片 data URL 或说明文字。'))
const selectedExportBuild = computed(() => {
  if (!previewRecords.value.length) return { bytes: 0, tooLarge: false, summary: null }
  const summary = exportSummary.value!
  try {
    const bytes = exportFormat.value === 'json'
      ? measureYearbookJsonExportBytes(exportOptions.value, exportIncludePhotos.value, exportByteLimit.value)
      : measureYearbookCsvExportBytes(exportOptions.value, exportIncludePhotos.value, exportByteLimit.value)
    return { bytes, tooLarge: false, summary }
  } catch (cause) {
    if (cause instanceof YearbookExportTooLargeError) {
      return { bytes: cause.observedBytes, tooLarge: true, summary: cause.summary ?? summary }
    }
    throw cause
  }
})
const selectedExportBytes = computed(() => selectedExportBuild.value.bytes)
const exportTooLarge = computed(() => selectedExportBuild.value.tooLarge || selectedExportBytes.value > exportByteLimit.value)
function buildSelectedExportText(): string {
  const result = exportFormat.value === 'csv'
    ? buildYearbookCsvExport(exportOptions.value, exportIncludePhotos.value, exportByteLimit.value)
    : buildYearbookJsonExport(exportOptions.value, exportIncludePhotos.value, exportByteLimit.value)
  if (countYearbookUtf8Bytes(result) !== selectedExportBuild.value.bytes) throw new Error('导出大小复核不一致')
  return result
}
const visibleExportSummary = computed(() => selectedExportBuild.value.summary ?? exportSummary.value)
const selectedExportByteLabel = computed(() => selectedExportBuild.value.tooLarge ? '超限下界' : '当前文件大小')
const exportReady = computed(() => Boolean(
  previewRecords.value.length && !exportBusy.value && !exportTooLarge.value,
))
const selectedExportFileName = computed(() => `${sanitizeYearbookFilenamePart(title.value || `${year.value} 年度回忆册`)}-${year.value}`)

function localDate(timestamp: number): string {
  const date = new Date(timestamp)
  return Number.isFinite(date.getTime())
    ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` : ''
}

function disposeDownload(): void {
  clearTimeout(downloadTimer)
  if (downloadUrl) URL.revokeObjectURL(downloadUrl)
  downloadUrl = undefined
}

function scheduleDownloadCleanup(url: string): void {
  downloadTimer = setTimeout(() => {
    if (downloadUrl === url) disposeDownload()
  }, 1000)
}

function clearPreview(): void {
  previewRevision++
  resetYearbookCopy()
  previewController?.abort()
  previewController = undefined
  previewRecords.value = []
  previewHtml.value = ''
  printDocument.value = ''
  printing.value = false
  previewLoading.value = false
  exportBusy.value = false
  exportCompleted.value = false
  exportOptionsOpen.value = false
  exportPreviewSnapshot.value = 0
  structuredExportRevision.value++
  disposeDownload()
}

function clearSelection(): void {
  selection.value = new Set()
  clearPreview()
  error.value = ''
  notice.value = ''
}

function clearData(): void {
  dataRevision++
  for (const controller of controllers) controller.abort()
  controllers.clear()
  clearSelection()
  sourceFilter.value = 'all'
  bookStates.value = emptyBooks()
  moments.value = []
  momentsLoaded.value = false
  momentsLoading.value = false
  momentsHasMore.value = false
  momentsError.value = ''
  momentsRetryMore.value = false
}

function lock(message = ''): void {
  session++
  authenticating.value = false
  clearData()
  token.value = ''
  tokenInput.value = ''
  author.value = null
  authError.value = message
  safeStorage.remove(TOKEN_KEY)
  safeStorage.remove(AUTHOR_KEY)
}

function handleFailure(cause: unknown): boolean {
  if (!(cause instanceof HttpError) || cause.status !== 401) return false
  lock('口令已失效，请重新解锁。')
  return true
}

async function login(saved?: string): Promise<void> {
  if (authenticating.value) return
  const candidate = (saved ?? tokenInput.value).trim()
  if (!candidate) { authError.value = '请输入情侣口令'; return }
  const current = ++session
  authenticating.value = true
  authError.value = ''
  try {
    const who = await coupleCheckAuth(candidate)
    if (!alive || current !== session) return
    if (!who) { lock('口令不对，再想想'); return }
    token.value = candidate
    tokenInput.value = ''
    author.value = who
    safeStorage.set(TOKEN_KEY, candidate)
    safeStorage.set(AUTHOR_KEY, who)
  } catch (cause) {
    if (alive && current === session) authError.value = cause instanceof Error ? cause.message : '暂时无法解锁，请稍后重试'
  } finally {
    if (alive && current === session) authenticating.value = false
  }
}

function finishSourceRead(trigger?: HTMLElement): void {
  if (!trigger || document.activeElement !== trigger) return
  const status = trigger.previousElementSibling as HTMLElement | null
  void nextTick(() => {
    if (alive && status?.isConnected && !trigger.isConnected && document.activeElement === document.body) status.focus({ preventScroll: true })
  })
}

async function readSource(source: YearbookSource, event: Event): Promise<void> {
  const state = source === 'moment' ? { loading: momentsLoading.value, error: momentsError.value, retryMore: momentsRetryMore.value } : bookStates.value[source]
  if (state.loading || previewLoading.value) return
  const more = state.error ? state.retryMore : true
  const trigger = event.currentTarget as HTMLElement
  if (source === 'moment') await loadMoments(more, trigger, true)
  else await loadBook(source, more, trigger, true)
}

async function loadBook(book: JournalBook, more = false, trigger?: HTMLElement, preserveSelection = false): Promise<void> {
  const state = bookStates.value[book]
  if (!author.value || state.loading || previewLoading.value || (more && state.limited)) return
  const clearAfterSuccess = !preserveSelection && !more && state.loaded && !state.error && !loading.value && !momentsError.value && books.every((key) => !bookStates.value[key].error)
  const current = session
  const revision = dataRevision
  const controller = new AbortController()
  controllers.add(controller)
  state.loading = true
  state.retryMore = more
  try {
    const result = await listJournalEntries(token.value, book, more ? state.offset : 0, controller.signal)
    if (!alive || current !== session || revision !== dataRevision) return
    const known = new Set(state.entries.map((entry) => entry.id))
    state.entries = more ? [...state.entries, ...result.entries.filter((entry) => !known.has(entry.id))] : result.entries
    state.offset = (more ? state.offset : 0) + result.entries.length
    // At the last full allowed page, the API can no longer prove completeness.
    state.limited = state.offset > 10_000 && result.entries.length === 20
    state.hasMore = !state.limited && result.hasMore && result.entries.length > 0
    state.loaded = true
    state.error = result.hasMore && !result.entries.length ? '目录暂时无法继续，请稍后重新读取。' : ''
    if (clearAfterSuccess && !state.error) clearSelection()
  } catch (cause) {
    if (!alive || current !== session || revision !== dataRevision || handleFailure(cause)) return
    state.error = cause instanceof Error ? cause.message : '这一册没能取回来'
  } finally {
    controllers.delete(controller)
    if (current === session && revision === dataRevision) {
      finishSourceRead(trigger)
      state.loading = false
    }
  }
}

async function loadDirectory(): Promise<void> {
  if (!author.value || loading.value || previewLoading.value) return
  const current = session
  const revision = dataRevision
  const recovering = books.some((book) => !bookStates.value[book].loaded || bookStates.value[book].error)
  const preserveSelection = recovering || !!momentsError.value
  const targets = recovering ? books.filter((book) => !bookStates.value[book].loaded || !!bookStates.value[book].error) : books
  await Promise.all(targets.map((book) => loadBook(book, !!bookStates.value[book].error && bookStates.value[book].retryMore, undefined, true)))
  if (!preserveSelection && alive && current === session && revision === dataRevision && books.every((book) => bookStates.value[book].loaded && !bookStates.value[book].error)) clearSelection()
}

async function loadAllSources(): Promise<void> {
  if (!author.value || loading.value || previewLoading.value) return
  const current = session
  const revision = dataRevision
  const recovering = books.some((book) => !bookStates.value[book].loaded || !!bookStates.value[book].error) || !momentsLoaded.value || !!momentsError.value
  const booksToRead = recovering ? books.filter((book) => !bookStates.value[book].loaded || !!bookStates.value[book].error) : books
  const readMoments = recovering ? !momentsLoaded.value || !!momentsError.value : true
  await Promise.all([
    ...booksToRead.map((book) => loadBook(book, !!bookStates.value[book].error && bookStates.value[book].retryMore, undefined, true)),
    ...(readMoments ? [loadMoments(!!momentsError.value && momentsRetryMore.value, undefined, true)] : []),
  ])
  if (!recovering && alive && current === session && revision === dataRevision && books.every((book) => bookStates.value[book].loaded && !bookStates.value[book].error) && momentsLoaded.value && !momentsError.value) clearSelection()
}

async function loadMoments(more = false, trigger?: HTMLElement, preserveSelection = false): Promise<void> {
  if (!author.value || momentsLoading.value || previewLoading.value) return
  const clearAfterSuccess = !preserveSelection && !more && momentsLoaded.value && !momentsError.value && !loading.value && books.every((book) => !bookStates.value[book].error)
  const current = session
  const revision = dataRevision
  const oldest = more ? moments.value.at(-1)?.id : undefined
  if (more && oldest === undefined) return
  const params = new URLSearchParams({ limit: '20' })
  if (oldest !== undefined) params.set('before_id', String(oldest))
  const controller = new AbortController()
  controllers.add(controller)
  momentsLoading.value = true
  momentsRetryMore.value = more
  try {
    const result = await fetchJson<{ moments: CoupleMoment[] }>(`${API_BASE}/api/couple/moments?${params}`, 15_000, {
      signal: controller.signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
    })
    if (!alive || current !== session || revision !== dataRevision) return
    const known = new Set(moments.value.map((item) => item.id))
    const next = result.moments.filter((item) => !known.has(item.id))
    moments.value = more ? [...moments.value, ...next] : result.moments
    momentsHasMore.value = result.moments.length === 20 && (!more || next.length > 0)
    momentsLoaded.value = true
    momentsError.value = more && result.moments.length === 20 && !next.length ? '动态暂时无法继续，请稍后重试。' : ''
  } catch (cause) {
    if (!alive || current !== session || revision !== dataRevision || handleFailure(cause)) return
    momentsError.value = cause instanceof Error ? cause.message : '动态没能取回来'
  } finally {
    controllers.delete(controller)
    if (current === session && revision === dataRevision) {
      if (clearAfterSuccess && !momentsError.value) clearSelection()
      finishSourceRead(trigger)
      momentsLoading.value = false
    }
  }
}

function select(entry: Candidate, event: Event): void {
  const input = event.target as HTMLInputElement
  const next = new Set(selection.value)
  if (input.checked) {
    if (next.size >= YEARBOOK_SELECTION_LIMIT) {
      input.checked = false
      error.value = `一本回忆册最多选 ${YEARBOOK_SELECTION_LIMIT} 条，可以按月份分册保存。`
      return
    }
    next.add(entry.key)
  } else next.delete(entry.key)
  selection.value = next
  clearPreview()
  error.value = ''
  notice.value = ''
}

function toggleSelectKey(key: string): void {
  if (previewLoading.value || loading.value) return
  const next = new Set(selection.value)
  if (next.has(key)) next.delete(key)
  else if (next.size >= YEARBOOK_SELECTION_LIMIT) {
    error.value = `一本回忆册最多选 ${YEARBOOK_SELECTION_LIMIT} 条，可以按月份分册保存。`
    return
  } else next.add(key)
  selection.value = next
  clearPreview()
  error.value = ''
  notice.value = ''
}

function selectVisible(): void {
  if (previewLoading.value || loading.value) return
  const next = new Set(selection.value)
  let added = 0
  let capped = false
  for (const entry of filteredCandidates.value) {
    if (next.has(entry.key)) continue
    if (next.size >= YEARBOOK_SELECTION_LIMIT) { capped = true; break }
    next.add(entry.key)
    added++
  }
  if (added) {
    selection.value = next
    clearPreview()
  }
  notice.value = ''
  error.value = capped ? `一本回忆册最多选 ${YEARBOOK_SELECTION_LIMIT} 条，已选满上限。` : ''
}

function autoSelectHighlights(): void {
  if (previewLoading.value || loading.value || !candidates.value.length) return
  const pool = [...candidates.value].sort((a, b) => {
    if (b.photoCount !== a.photoCount) return b.photoCount - a.photoCount
    return b.date.localeCompare(a.date)
  })
  const next = new Set<string>()
  const bySource = new Map<string, Candidate[]>()
  for (const item of pool) {
    const list = bySource.get(item.source) ?? []
    list.push(item)
    bySource.set(item.source, list)
  }
  let round = 0
  while (next.size < YEARBOOK_SELECTION_LIMIT) {
    let pickedInRound = false
    for (const list of bySource.values()) {
      const item = list[round]
      if (item && !next.has(item.key)) {
        next.add(item.key)
        pickedInRound = true
        if (next.size >= YEARBOOK_SELECTION_LIMIT) break
      }
    }
    if (!pickedInRound) break
    round++
  }
  selection.value = next
  clearPreview()
  error.value = ''
  notice.value = `已自动精选 ${next.size} 条年度亮点`
}

async function generatePreview(): Promise<void> {
  if (!author.value || !yearValid.value || previewLoading.value || loading.value) return
  const selected = candidates.value.filter((entry) => selection.value.has(entry.key))
  if (!selected.length) { error.value = '请先选择要留下的回忆'; return }
  clearPreview()
  const revision = previewRevision
  const current = session
  const selectedYear = year.value
  const controller = new AbortController()
  previewController = controller
  previewLoading.value = true
  error.value = ''
  const records: YearbookRecord[] = []
  try {
    // Details are read only for the hand-picked private pages, one at a time.
    for (const candidate of selected) {
      if (candidate.source === 'moment') {
        const moment = candidate.moment!
        records.push({
          key: candidate.key, source: 'moment', title: candidate.title, date: candidate.date,
          author: authorName(candidate.author), content: moment.content,
          photos: moment.images.map((dataUrl) => ({ dataUrl, caption: '' })),
        })
      } else {
        const entry = await getJournalEntry(token.value, candidate.id, controller.signal)
        if (!alive || current !== session || revision !== previewRevision) return
        if (!entry.entry_date.startsWith(`${selectedYear}-`)) throw new Error('有一页的日期已经变化，请重新读取目录再选。')
        records.push({
          key: `${entry.book}:${entry.id}`, source: entry.book, title: entry.title, date: entry.entry_date,
          author: authorName(entry.author), content: entry.content,
          photos: entry.photos.map((photo) => ({ dataUrl: photo.dataUrl, caption: photo.caption })),
        })
      }
    }
    if (!alive || current !== session || revision !== previewRevision) return
    const html = buildYearbookHtml({ year: selectedYear, title: title.value, names: names.value, records })
    previewRecords.value = sortYearbookRecords(records)
    exportPreviewSnapshot.value = previewRevision
    previewHtml.value = html
    notice.value = '预览已整理好。'
    await nextTick()
    document.querySelector<HTMLElement>('.yearbook-preview')?.focus({ preventScroll: true })
  } catch (cause) {
    if (!alive || current !== session || revision !== previewRevision || handleFailure(cause)) return
    error.value = cause instanceof Error ? cause.message : '回忆册暂时没能整理好，请重试'
  } finally {
    if (current === session && revision === previewRevision) {
      previewLoading.value = false
      previewController = undefined
    }
  }
}

function download(): void {
  if (!previewHtml.value) return
  disposeDownload()
  downloadUrl = URL.createObjectURL(new Blob([previewHtml.value], { type: 'text/html;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = downloadUrl
  anchor.download = `memories-${year.value}.html`
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  scheduleDownloadCleanup(downloadUrl)
}

async function downloadStructuredExport(): Promise<void> {
  if (!exportReady.value) {
    if (exportTooLarge.value) error.value = '导出内容超过当前本机文件大小上限，请提高上限或改用回忆册 HTML。'
    return
  }
  const revision = previewRevision
  const optionsRevision = structuredExportRevision.value
  if (exportPreviewSnapshot.value !== revision) {
    error.value = '当前预览已变化，请重新生成后再导出。'
    return
  }
  exportBusy.value = true
  exportCompleted.value = false
  error.value = ''
  try {
    // Build only on this explicit download action; do not cache private output in a computed ref.
    const text = buildSelectedExportText()
    const bytes = countYearbookUtf8Bytes(text)
    if (!text || bytes > exportByteLimit.value || bytes > MAX_EXPORT_BYTES) {
      if (revision === previewRevision && optionsRevision === structuredExportRevision.value && alive) error.value = '当前导出内容超过所选或绝对大小上限；未生成文件。'
      return
    }
    const mime = exportFormat.value === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8'
    const blob = new Blob([text], { type: mime })
    if (blob.size !== bytes || blob.size > exportByteLimit.value || blob.size > MAX_EXPORT_BYTES || revision !== previewRevision || optionsRevision !== structuredExportRevision.value || !alive) {
      if (revision === previewRevision && optionsRevision === structuredExportRevision.value && alive) error.value = '导出预检未通过；尚未生成文件。'
      return
    }
    disposeDownload()
    const url = URL.createObjectURL(blob)
    try {
      downloadUrl = url
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `${selectedExportFileName.value}.${exportFormat.value}`
      anchor.rel = 'noopener'
      document.body.append(anchor)
      try { anchor.click() } finally { anchor.remove() }
      scheduleDownloadCleanup(downloadUrl)
    } catch (cause) {
      disposeDownload()
      throw cause
    }
    exportCompleted.value = true
    notice.value = `已发起 ${exportFormat.value.toUpperCase()} 下载；是否保存由浏览器决定。`
  } catch (cause) {
    if (revision === previewRevision && optionsRevision === structuredExportRevision.value && alive) error.value = cause instanceof Error ? cause.message : '导出失败，请重试。'
  } finally {
    if (revision === previewRevision && optionsRevision === structuredExportRevision.value && alive) exportBusy.value = false
  }
}

function printYearbook(): void {
  window.print()
}
async function print(): Promise<void> {
  if (!previewHtml.value || printing.value) return
  const revision = previewRevision
  printing.value = true
  printDocument.value = ''
  await nextTick()
  if (alive && revision === previewRevision) printDocument.value = previewHtml.value
}

async function share(): Promise<void> {
  if (!alive || !author.value || !previewRecords.value.length) return
  resetYearbookCopy()
  const action = shareRevision
  const current = session
  const revision = previewRevision
  const isCurrent = (): boolean => alive && Boolean(author.value)
    && current === session && revision === previewRevision && action === shareRevision
  const heading = title.value.trim() || `${year.value} 年度回忆册`
  const summary = `${heading} · 收录 ${previewRecords.value.length} 段回忆（${names.value[0]} & ${names.value[1]}）`
  const shareUrl = window.location.href
  notice.value = ''
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: heading, text: summary, url: shareUrl })
      if (isCurrent()) notice.value = '已调用系统分享'
      return
    } catch (cause) {
      if ((cause as { name?: string })?.name === 'AbortError' || !isCurrent()) return
    }
  }
  if (!isCurrent()) return
  await copyYearbookText(`${summary}\n${shareUrl}`, {
    success: '已复制回忆册分享文案。',
    manual: '系统分享或剪贴板不可用；下方保留了回忆册分享文案与当前地址，请手动复制。',
  })
}

async function printReady(): Promise<void> {
  if (!printing.value || !printFrame.value) return
  const frame = printFrame.value
  if (!frame.contentDocument?.querySelector('.cover')) return
  const revision = previewRevision
  try {
    await Promise.all([...frame.contentDocument?.images ?? []].map((image) => image.decode().catch(() => {})))
    if (!alive || revision !== previewRevision || !printing.value) return
    frame.contentWindow?.focus()
    frame.contentWindow?.print()
  } catch {
    if (alive && revision === previewRevision) error.value = '打印窗口未能打开，可以先下载回忆册后打印。'
  } finally { if (revision === previewRevision) printing.value = false }
}

async function exportPoster() {
  if (exportingPoster.value || !yearValid.value) return
  exportingPoster.value = true
  error.value = ''
  notice.value = ''
  try {
    const prefix = `${year.value}-`
    const counts = { diary: 0, daily: 0, album: 0, moment: 0 }
    let totalPhotos = 0
    const months = new Set<string>()
    for (const book of books) {
      for (const entry of bookStates.value[book].entries) {
        if (!entry.entry_date.startsWith(prefix)) continue
        counts[book] += 1
        totalPhotos += entry.photo_count || 0
        months.add(entry.entry_date.slice(0, 7))
      }
    }
    for (const item of moments.value) {
      const d = localDate(item.created_at)
      if (!d.startsWith(prefix)) continue
      counts.moment += 1
      totalPhotos += item.images.length
      months.add(d.slice(0, 7))
    }
    const yearCandidates = candidates.value.filter((c) => c.date.startsWith(prefix))
    const monthlyCounts = computeMonthlyDistribution(yearCandidates.map((c) => c.date), year.value)
    const firstRecord = previewRecords.value[0]
    const firstCandidate = yearCandidates[0]
    const highlight = firstRecord
      ? { title: firstRecord.title, date: firstRecord.date, excerpt: firstRecord.content }
      : firstCandidate
        ? { title: firstCandidate.title, date: firstCandidate.date, excerpt: firstCandidate.excerpt }
        : null

    await downloadYearbookPoster({
      year: year.value,
      title: title.value.trim() || `${year.value} 年度回忆册`,
      names: [names.value[0]!, names.value[1]!],
      daysTogether: computeDaysTogether(profile.value?.anniversary),
      stats: {
        ...counts,
        totalEntries: counts.diary + counts.daily + counts.album + counts.moment,
        totalPhotos,
        activeMonths: months.size,
      },
      highlight,
      quote: profile.value?.quotes || undefined,
      theme: posterTheme.value,
      monthlyCounts,
      topTags: annualReport.value.topTags,
    })
    if (alive) notice.value = `已导出 PNG（tangwz-yearbook-${year.value}.png）`
  } catch (err) {
    if (alive) error.value = err instanceof Error ? err.message : '导出年鉴海报失败，请稍后重试。'
  } finally {
    if (alive) exportingPoster.value = false
  }
}

watch(year, () => { clearSelection(); title.value = `${year.value || ''} 年度回忆册` }, { flush: 'sync' })
watch(title, () => { clearPreview(); notice.value = '' }, { flush: 'sync' })
watch([exportFormat, exportIncludePhotos, exportByteLimit], () => {
  structuredExportRevision.value++
  exportCompleted.value = false
  error.value = ''
}, { flush: 'sync' })
onMounted(() => { if (token.value) void login(token.value) })
onBeforeUnmount(() => {
  alive = false
  session++
  clearData()
})
</script>

<template>
  <div class="yearbook-page" data-private-surface>
    <main class="yearbook-container">
      <PageNav back-to="/love" back-label="返回情侣空间" />
      <header class="yearbook-header">
        <div><p class="yearbook-eyebrow">{{ names[0] }} &amp; {{ names[1] }}</p><h1>年度回忆册</h1></div>
        <button v-if="author || authenticating" class="yb-button" type="button" @click="lock()"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.lock" /></svg>{{ authenticating ? '取消解锁' : '锁上回忆册' }}</button>
      </header>
      <div v-if="hasLinkageQuery && !linkageDismissed" class="yb-linkage-banner" role="status" aria-live="polite">
        <span>跨页联动高亮：{{ linkageSummary }}</span>
        <button type="button" class="yb-linkage-close" aria-label="关闭跨页联动高亮提示" @click="linkageDismissed = true">关闭</button>
      </div>

      <form v-if="!author" class="yearbook-unlock glass" @submit.prevent="login()">
        <h2>两个人的这一年</h2>
        <label for="yearbook-token">情侣口令</label>
        <div class="form-row"><input id="yearbook-token" v-model="tokenInput" class="yb-field" type="password" autocomplete="current-password" :disabled="authenticating" required /><button class="yb-button primary" type="submit" :disabled="authenticating"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.lock" /></svg>{{ authenticating ? '正在解锁…' : '解锁' }}</button></div>
        <p v-if="authError" class="yb-error" role="alert">{{ authError }}</p>
      </form>

      <template v-else>
        <ol class="yb-steps" aria-label="制作进度">
          <li :class="{ active: currentStep === 1, done: currentStep > 1 }" :aria-current="currentStep === 1 ? 'step' : undefined"><span>01</span>设定年册</li>
          <li :class="{ active: currentStep === 2, done: currentStep > 2 }" :aria-current="currentStep === 2 ? 'step' : undefined"><span>02</span>挑选回忆</li>
          <li :class="{ active: currentStep === 3 }" :aria-current="currentStep === 3 ? 'step' : undefined"><span>03</span>预览珍藏</li>
        </ol>

        <section class="yearbook-setup" aria-label="回忆册设置">
          <div class="form-row yearbook-fields">
            <label class="yb-input-label year-input" for="yearbook-year">年份<input id="yearbook-year" v-model.number="year" class="yb-field" type="number" min="1900" max="2199" step="1" :disabled="previewLoading" /></label>
            <label class="yb-input-label title-input" for="yearbook-title">册名<input id="yearbook-title" v-model="title" class="yb-field" maxlength="120" :disabled="previewLoading" /></label>
          </div>
          <div v-if="discoveredYears.length" class="yb-chips yb-year-row" role="group" aria-label="快速切换年份">
            <button v-for="y in discoveredYears" :key="y" type="button" class="yb-chip" :class="{ active: year === y }" :aria-pressed="year === y" :disabled="previewLoading" @click="year = y">{{ y }} 年</button>
            <button v-if="anyLoaded" type="button" class="yb-chip" :class="{ active: showCompare }" :aria-pressed="showCompare" @click="showCompare = !showCompare">年度对比</button>
          </div>
          <YearbookComparePanel
            v-if="showCompare && anyLoaded"
            v-model:primary-year="year"
            v-model:compare-year="compareYear"
            v-model:diff-only="compareDiffOnly"
            :items="allCompareItems"
            :available-years="discoveredYears"
            :author-name="authorName"
          />
          <p v-if="!yearValid" class="yb-error" role="alert">年份应在 1900 至 2199 之间。</p>
          <div class="yearbook-load-actions">
            <button class="yb-button primary" type="button" :disabled="loading || previewLoading" @click="loadAllSources"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.refresh" /></svg>全部读取</button>
            <button class="yb-button" type="button" :disabled="loading || previewLoading" @click="loadDirectory"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="directoryLoaded ? paths.refresh : paths.book" /></svg>{{ directoryLoaded ? '重新读取三册目录' : '读取三册目录' }}</button>
            <button class="yb-button" type="button" :disabled="momentsLoading || previewLoading" @click="loadMoments()"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.refresh" /></svg>{{ momentsLoaded ? '重新读取动态' : '读取动态' }}</button>
          </div>
          <p class="yearbook-boundary">每册与动态每次读取最近 20 条。以下只显示已读取范围内的 {{ year || '所选年份' }} 年记录。<span role="status" aria-live="polite" aria-atomic="true">{{ sourceCoverageText }}</span></p>
          <ul class="yearbook-sources" aria-label="回忆来源">
            <li v-for="book in books" :key="book" :data-source="book">
              <div tabindex="-1"><strong>{{ yearbookSourceLabels[book] }}</strong><span class="yb-status" :class="{ ok: bookStates[book].loaded && !bookStates[book].error && !bookStates[book].limited, busy: bookStates[book].loading, err: !!bookStates[book].error }">{{ bookStates[book].loading ? '读取中…' : bookStates[book].error ? '读取失败' : bookStates[book].limited ? '已到读取上限，更早记录未确认' : bookStates[book].loaded ? `已读取 ${bookStates[book].entries.length} 条` : '尚未读取' }}</span></div>
              <button v-if="bookStates[book].error || bookStates[book].hasMore" class="yb-text-button" type="button" :aria-disabled="bookStates[book].loading || previewLoading" :aria-label="`${bookStates[book].error ? '重试读取' : '读取更早的'}${yearbookSourceLabels[book]}`" @click="readSource(book, $event)">{{ bookStates[book].loading ? '读取中…' : bookStates[book].error ? '重试' : '更早的记录' }}</button>
              <p v-if="bookStates[book].error" class="yb-error" role="alert">{{ bookStates[book].error }}</p>
            </li>
            <li data-source="moment">
              <div tabindex="-1"><strong>{{ yearbookSourceLabels.moment }}</strong><span class="yb-status" :class="{ ok: momentsLoaded && !momentsError, busy: momentsLoading, err: !!momentsError }">{{ momentsLoading ? '读取中…' : momentsError ? '读取失败' : momentsLoaded ? `已读取 ${moments.length} 条` : '尚未读取' }}</span></div>
              <button v-if="momentsError || momentsHasMore" class="yb-text-button" type="button" :aria-disabled="momentsLoading || previewLoading" :aria-label="`${momentsError ? '重试读取' : '读取更早的'}${yearbookSourceLabels.moment}`" @click="readSource('moment', $event)">{{ momentsLoading ? '读取中…' : momentsError ? '重试' : '更早的动态' }}</button>
              <p v-if="momentsError" class="yb-error" role="alert">{{ momentsError }}</p>
            </li>
          </ul>
        </section>

        <section class="yearbook-picking" aria-labelledby="yearbook-picking-heading">
          <header class="yearbook-section-header">
            <h2 id="yearbook-picking-heading">留在这一册</h2>
            <span>{{ viewMode === 'album' ? `${albumPhotos.length} 张照片` : viewMode === 'report' || viewMode === 'map' ? `${annualReport.totalEntries} 条回忆` : `${selection.size} / ${YEARBOOK_SELECTION_LIMIT}` }}</span>
            <div v-if="anyLoaded" class="yb-mode-toggle glass" role="group" aria-label="视图模式">
              <button type="button" class="glass-chip yb-mode-btn" :class="{ active: viewMode === 'timeline' }" :aria-pressed="viewMode === 'timeline'" @click="viewMode = 'timeline'">时间轴</button>
              <button type="button" class="glass-chip yb-mode-btn" :class="{ active: viewMode === 'album' }" :aria-pressed="viewMode === 'album'" @click="viewMode = 'album'">相册模式</button>
              <button type="button" class="glass-chip yb-mode-btn" :class="{ active: viewMode === 'report' }" :aria-pressed="viewMode === 'report'" @click="viewMode = 'report'">年度报告</button>
              <button type="button" class="glass-chip yb-mode-btn" :class="{ active: viewMode === 'map' }" :aria-pressed="viewMode === 'map'" @click="viewMode = 'map'">年鉴地图</button>
              <button type="button" class="glass-chip yb-mode-btn yb-print-btn" @click="printYearbook">打印年鉴</button>
            </div>
            <button v-if="viewMode === 'timeline'" class="yb-icon-button" type="button" title="清空选择" aria-label="清空选择" :disabled="!selection.size || previewLoading" @click="clearSelection"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.close" /></svg></button>
          </header>
          <div v-if="anyLoaded" class="yb-filter-bar">
            <YearbookSearchBar
              v-model="searchQuery"
              v-model:sort-mode="searchSortMode"
              :total-count="candidates.length"
              :matched-count="filteredCandidates.length"
              :suggestions="searchSuggestions"
            />
            <div class="yb-chips" role="group" aria-label="按来源筛选">
              <button v-for="tab in filterTabs" :key="tab.key" type="button" class="yb-chip" :class="{ active: sourceFilter === tab.key }" :aria-pressed="sourceFilter === tab.key" @click="sourceFilter = tab.key; monthFilter = 'all'">{{ tab.label }} {{ sourceCounts[tab.key] }}</button>
            </div>
            <div v-if="monthTimeline.length > 1" class="yb-chips" role="group" aria-label="月份时间线">
              <button type="button" class="yb-chip" :class="{ active: monthFilter === 'all' }" :aria-pressed="monthFilter === 'all'" @click="monthFilter = 'all'">全部月份 {{ sourceCounts[sourceFilter] }}</button>
              <button v-for="m in monthTimeline" :key="m.month" type="button" class="yb-chip" :class="{ active: monthFilter === m.month }" :aria-pressed="monthFilter === m.month" @click="monthFilter = monthFilter === m.month ? 'all' : m.month">{{ m.label }} {{ m.count }}</button>
              <button type="button" class="yb-chip" :class="{ active: onlyWithPhotos }" :aria-pressed="onlyWithPhotos" @click="onlyWithPhotos = !onlyWithPhotos">仅看有图</button>
              <button type="button" class="yb-chip" :class="{ active: timelineOrder === 'asc' }" :aria-pressed="timelineOrder === 'asc'" @click="timelineOrder = timelineOrder === 'desc' ? 'asc' : 'desc'">{{ timelineOrder === 'desc' ? '最新优先' : '最早优先' }}</button>
            </div>
            <button class="yb-text-button" type="button" :disabled="!filteredCandidates.length || previewLoading || loading" @click="selectVisible">一键全选当前（最多 {{ YEARBOOK_SELECTION_LIMIT }} 条）</button>
            <button class="yb-text-button" type="button" :disabled="!candidates.length || previewLoading || loading" @click="autoSelectHighlights">自动精选年度亮点</button>
          </div>
          <p v-if="!candidates.length" class="yb-state">{{ candidateEmptyText }}</p>
          <div v-else-if="!filteredCandidates.length" class="yb-state">
            <p>{{ searchQuery.trim() ? `已读取范围内没有与“${searchQuery.trim()}”相关的记录。` : '已读取范围内没有符合当前筛选的记录。' }}</p>
            <button v-if="hasActiveYearbookFilters({ source: sourceFilter, month: monthFilter, onlyWithPhotos }) || searchQuery.trim()" type="button" class="yb-text-button" @click="resetYearbookFilters">重置筛选</button>
          </div>
          <ul v-else-if="viewMode === 'timeline'" class="yearbook-candidates">
            <li v-for="entry in filteredCandidates" :key="entry.key" class="yearbook-candidate" :class="{ 'is-selected': selection.has(entry.key) }" :data-memory-key="entry.key">
              <label><input type="checkbox" :checked="selection.has(entry.key)" :disabled="previewLoading || loading" :aria-label="`选入《${entry.title}》`" @change="select(entry, $event)" /><span class="candidate-copy"><strong>{{ entry.title }}</strong><span class="candidate-meta"><span class="yb-pill">{{ yearbookSourceLabels[entry.source] }}</span><span>{{ authorName(entry.author) }}</span><span v-if="entry.photoCount" class="yb-pill photo">{{ entry.photoCount }} 张照片</span></span><small v-if="entry.excerpt">{{ entry.excerpt }}</small></span><time>{{ entry.date }}</time></label>
              <button v-if="entry.photoCount > 0" type="button" class="yb-text-button" @click="jumpToAlbumByMonth(entry.date)">定位到照片墙</button>
            </li>
          </ul>
          <section v-else-if="viewMode === 'report'" class="yb-report glass" aria-label="年度报告">
            <header class="yb-report-head">
              <div>
                <p class="yearbook-eyebrow">{{ names[0] }} &amp; {{ names[1] }}</p>
                <h3>{{ year }} 年度报告</h3>
              </div>
              <div class="yb-report-actions">
                <div class="yb-chips" role="group" aria-label="海报主题">
                  <button
                    v-for="t in posterThemeList"
                    :key="t.key"
                    type="button"
                    class="yb-chip"
                    :class="{ active: posterTheme === t.key }"
                    :aria-pressed="posterTheme === t.key"
                    @click="posterTheme = t.key"
                  >
                    {{ t.label }}
                  </button>
                </div>
                <button type="button" class="yb-button" @click="copyReportSummary">复制摘要</button>
                <button type="button" class="yb-button primary" :disabled="exportingPoster" @click="exportPoster">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.download" /></svg>
                  {{ exportingPoster ? '正在导出…' : '导出报告' }}
                </button>
              </div>
            </header>
            <CopyActionFeedback
              v-if="copyActionState !== 'idle' && viewMode === 'report'"
              :state="copyActionState"
              :message="copyActionMessage"
              :text="copyActionText"
              @dismiss="resetYearbookCopy"
            />
            <div class="yb-report-grid">
              <div class="yb-report-stat"><span>回忆总数</span><strong>{{ annualReport.totalEntries }}</strong></div>
              <div class="yb-report-stat"><span>珍藏照片</span><strong>{{ annualReport.totalPhotos }}</strong></div>
              <div class="yb-report-stat"><span>最忙碌月份</span><strong>{{ annualReport.busiestMonth ? `${annualReport.busiestMonth.label} · ${annualReport.busiestMonth.count} 条` : '—' }}</strong></div>
              <div class="yb-report-stat"><span>活跃月份</span><strong>{{ annualReport.activeMonths }} 个月</strong></div>
            </div>
            <div
              class="yb-poster-preview-card"
              :style="{ '--poster-bg': posterPreviewCard.theme?.bgStops?.[0] || '#0f172a', '--poster-accent': posterPreviewCard.theme?.accentText || '#38bdf8' }"
              aria-label="年度回顾海报预览卡"
            >
              <div class="yb-poster-preview-head">
                <span class="yb-poster-badge">{{ posterPreviewCard.theme?.label || '主题' }}海报预览</span>
                <span class="yb-poster-photos">精选照片 {{ posterPreviewCard.featuredPhotos }} 张</span>
              </div>
              <p class="yb-poster-milestone">{{ posterPreviewCard.milestoneSummary }}</p>
              <div class="yb-poster-keywords">
                <span v-for="kw in posterPreviewCard.keywords" :key="kw" class="yb-poster-keyword"># {{ kw }}</span>
              </div>
            </div>
            <div class="yb-report-sources">
              <span v-for="src in (['diary', 'daily', 'album', 'moment'] as const)" :key="src" class="yb-pill">
                {{ yearbookSourceLabels[src] }} {{ annualReport.sourceCounts[src] }}
              </span>
            </div>
            <div v-if="annualReport.firstMemory || annualReport.lastMemory" class="yb-report-milestones">
              <div v-if="annualReport.firstMemory" class="yb-report-milestone">
                <span>年度第一条</span>
                <strong>{{ annualReport.firstMemory.title }}</strong>
                <small>{{ annualReport.firstMemory.date }} · {{ yearbookSourceLabels[annualReport.firstMemory.source] }}</small>
              </div>
              <div v-if="annualReport.lastMemory" class="yb-report-milestone">
                <span>年度最近一条</span>
                <strong>{{ annualReport.lastMemory.title }}</strong>
                <small>{{ annualReport.lastMemory.date }} · {{ yearbookSourceLabels[annualReport.lastMemory.source] }}</small>
              </div>
            </div>
            <div v-if="annualReport.topTags.length" class="yb-report-tags">
              <span>热门标签</span>
              <div class="yb-chips">
                <span v-for="item in annualReport.topTags" :key="item.tag" class="yb-pill">#{{ item.tag }} ({{ item.count }})</span>
              </div>
            </div>
          </section>
          <YearbookMapPanel
            v-else-if="viewMode === 'map'"
            :items="filteredCandidates"
            :year="year"
            :selected-keys="selection"
            :author-name="authorName"
            @toggle-select="toggleSelectKey"
            @filter-keyword="searchQuery = $event; viewMode = 'timeline'"
          />
          <template v-else>
            <p v-if="!albumPhotos.length" class="yb-state glass" role="status">当前筛选下还没有包含照片的回忆。</p>
            <div v-else class="yb-album-grid" role="list" aria-label="回忆相册">
              <button
                v-for="(photo, idx) in albumPhotos"
                :key="photo.id"
                type="button"
                class="yb-album-card glass"
                role="listitem"
                :aria-label="`查看大图：${photo.caption || photo.title}（${photo.date}）`"
                @click="openAlbumLightbox(idx)"
              >
                <div class="yb-album-thumb">
                  <img :src="photo.src" :alt="photo.caption || photo.title" loading="lazy" />
                </div>
                <div class="yb-album-meta">
                  <span class="yb-album-caption">{{ photo.caption }}</span>
                  <span class="yb-album-sub">
                    <time>{{ photo.date }}</time>
                    <span class="yb-pill">{{ photo.sourceLabel }}</span>
                  </span>
                </div>
              </button>
            </div>
          </template>
          <div class="yearbook-generate"><span>{{ selection.size ? `已选 ${selection.size} 条回忆` : '还未选择记录' }}</span><button class="yb-button primary" type="button" :disabled="!selection.size || !yearValid || previewLoading || loading" @click="generatePreview"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.book" /></svg>{{ previewLoading ? '正在整理…' : '生成预览' }}</button></div>
          <p v-if="error" class="yb-error" role="alert">{{ error }}</p>
          <p v-if="notice" class="yb-notice" role="status">{{ notice }}</p>
        </section>

        <section v-if="previewRecords.length" class="yearbook-preview" tabindex="-1" aria-label="回忆册预览">
          <header class="yearbook-section-header preview-actions"><h2>这一年，留在这里</h2><div><button class="yb-button" type="button" :disabled="!preview.length" @click="slideshowOpen = true">幻灯片</button><button class="yb-button" type="button" :aria-expanded="exportOptionsOpen" :aria-controls="`${exportInstanceId}-panel`" @click="exportOptionsOpen = !exportOptionsOpen">{{ exportOptionsOpen ? '收起数据导出' : '导出数据' }}</button><button class="yb-button" type="button" @click="showPrintStudio = !showPrintStudio"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.print" /></svg>{{ showPrintStudio ? '收起装帧' : '印前装帧' }}</button><button class="yb-button" type="button" @click="share"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.share" /></svg>分享</button><button class="yb-button" type="button" :disabled="exportingPoster" @click="exportPoster"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.download" /></svg>{{ exportingPoster ? '正在生成海报…' : '导出年鉴海报' }}</button><button class="yb-button" type="button" @click="download"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.download" /></svg>下载回忆册</button><button class="yb-button" type="button" :disabled="printing" @click="print"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.print" /></svg>{{ printing ? '准备打印…' : '打印' }}</button></div></header>
          <CopyActionFeedback
            v-if="copyActionState !== 'idle' && viewMode !== 'report'"
            :state="copyActionState"
            :message="copyActionMessage"
            :text="copyActionText"
            @dismiss="resetYearbookCopy"
          />
          <section v-if="exportOptionsOpen" :id="`${exportInstanceId}-panel`" class="yb-export-panel" :aria-labelledby="`${exportInstanceId}-heading`">
            <header class="yb-export-heading"><div><h3 :id="`${exportInstanceId}-heading`">导出已选回忆数据</h3><p>仅包含本次明确选择并已生成预览的 {{ previewRecords.length }} 条记录，不会导出整个私密目录。</p></div><button class="yb-button" type="button" @click="exportOptionsOpen = false">收起</button></header>
            <div class="yb-export-controls" role="group" aria-label="结构化导出选项">
              <label class="yb-export-field" :for="`${exportInstanceId}-format`">文件格式<select :id="`${exportInstanceId}-format`" v-model="exportFormat" class="yb-field"><option value="json">JSON（含可离线保存照片）</option><option value="csv">CSV（表格文本，不含图片）</option></select></label>
              <label class="yb-export-field" :for="`${exportInstanceId}-limit`">本次最大文件大小<select :id="`${exportInstanceId}-limit`" v-model.number="exportByteLimit" class="yb-field"><option v-for="limit in EXPORT_BYTE_LIMITS" :key="limit" :value="limit">{{ limit >= 1_000_000 ? `${(limit / 1_000_000).toFixed(limit % 1_000_000 ? 2 : 0)} MB` : `${Math.round(limit / 1000)} KB` }}</option></select></label>
              <label class="yb-export-check"><input v-model="exportIncludePhotos" type="checkbox" /><span>{{ exportFormat === 'csv' ? '纳入照片说明文字' : '纳入可离线照片数据与说明' }}</span></label>
            </div>
            <p class="yb-export-policy"><strong>{{ exportPhotoPolicyLabel }}</strong><br />{{ exportFormat === 'json' ? 'JSON 只嵌入通过格式签名与大小校验的内嵌照片；远程、不支持或过大的照片不会携带 URL。' : 'CSV 不包含图片 data URL；可选导出照片说明文字与本地照片计数，避免表格文件暴涨。' }}</p>
            <div v-if="visibleExportSummary" class="yb-export-summary">
              <div class="yb-export-kpis" aria-label="本次导出摘要">
                <p><strong>{{ visibleExportSummary.recordCount }}</strong><span>条回忆</span></p><p><strong>{{ visibleExportSummary.totalPhotos }}</strong><span>张照片</span></p><template v-if="exportFormat === 'json'"><p><strong>{{ visibleExportSummary.inlinePhotoCount }}</strong><span>张将离线嵌入</span></p><p><strong>{{ visibleExportSummary.omittedPhotoCount }}</strong><span>张将省略</span></p></template>
              </div>
              <div class="yb-export-breakdowns">
                <section :aria-labelledby="`${exportInstanceId}-sources`"><h4 :id="`${exportInstanceId}-sources`">来源分布</h4><ul><li v-for="source in exportSources" :key="source"><span>{{ yearbookSourceLabels[source] }}</span><strong>{{ visibleExportSummary.sourceCounts[source] }}</strong></li></ul></section>
                <section :aria-labelledby="`${exportInstanceId}-authors`"><h4 :id="`${exportInstanceId}-authors`">作者分布</h4><ul><li v-for="entry in visibleExportSummary.authorCounts" :key="entry.author"><span>{{ entry.author }}</span><strong>{{ entry.count }}</strong></li></ul></section>
                <section :aria-labelledby="`${exportInstanceId}-months`"><h4 :id="`${exportInstanceId}-months`">月份分布</h4><ul><li v-for="entry in visibleExportSummary.monthCounts" :key="entry.month"><span>{{ entry.label }}</span><strong>{{ entry.count }} 条 · {{ entry.photoCount }} 张</strong></li></ul></section>
              </div>
              <p class="yb-export-size" role="status" aria-live="polite"><span>{{ selectedExportByteLabel }}</span><strong>{{ selectedExportBytes.toLocaleString() }}{{ selectedExportBuild.tooLarge ? '+' : '' }} / {{ exportByteLimit.toLocaleString() }} B</strong><small>标题、日期、作者、正文与说明 {{ visibleExportSummary.textBytes.toLocaleString() }} B · {{ exportFormat === 'json' ? `图片数据 ${visibleExportSummary.inlinePhotoBytes.toLocaleString()} B` : 'CSV 不包含图片数据' }} · 最大记录内容 {{ visibleExportSummary.largestRecordBytes.toLocaleString() }} B</small></p>
            </div>
            <p v-if="exportCompleted" class="yb-export-complete" role="status">下载已发起；浏览器是否保存成功由你确认。</p>
            <button class="yb-button primary yb-export-download" type="button" :disabled="!exportReady" @click="downloadStructuredExport"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.download" /></svg>{{ exportBusy ? '正在准备…' : exportTooLarge ? '文件超出大小上限' : `导出 ${exportFormat.toUpperCase()}` }}</button>
          </section>
          <YearbookPrintPanel v-if="showPrintStudio" :year="year" :title="title" :names="names" :records="previewRecords" :printing="printing" @update-html="previewHtml = $event" @trigger-download="previewHtml = $event; download()" @trigger-print="previewHtml = $event; print()" />
          <div class="yearbook-paper">
            <header class="yearbook-cover"><p class="yb-cover-year">{{ year }}</p><h3>{{ title || `${year} 年度回忆册` }}</h3><p class="yb-cover-names">{{ names[0] }} &amp; {{ names[1] }}</p><small>{{ preview.length }} 段一起走过的时光</small></header>
            <nav class="yb-toc" aria-label="本册目录"><p class="yb-toc-title">本册目录</p><ol class="yb-toc-list"><li v-for="(entry, index) in preview" :key="entry.key"><a :href="`#yb-mem-${index + 1}`"><span class="yb-toc-idx">{{ String(index + 1).padStart(2, '0') }}</span><span class="yb-toc-name">{{ entry.title }}</span><time class="yb-toc-date">{{ entry.date }}</time></a></li></ol></nav>
            <article v-for="(entry, index) in preview" :id="`yb-mem-${index + 1}`" :key="entry.key" class="yearbook-memory" :class="{ 'is-linkage-highlight': isYearbookLinkageMatch(entry) }">
              <p class="yearbook-memory-meta"><span class="yb-mem-idx">{{ String(index + 1).padStart(2, '0') }}</span><time>{{ entry.date }}</time><span class="yb-mem-src">{{ yearbookSourceLabels[entry.source] }}</span><span>{{ entry.author }}</span></p>
              <h3>{{ entry.title }}</h3><p v-if="entry.content" class="yearbook-memory-content">{{ entry.content }}</p>
              <div class="yb-memory-links">
                <RouterLink class="yb-cross-link" :to="{ path: '/trips', query: { view: 'places', place: entry.title, date: entry.date } }">查看同地足迹</RouterLink>
                <RouterLink class="yb-cross-link" :to="{ path: '/guestbook', query: { date: entry.date, highlight: entry.title } }">查看同日留言</RouterLink>
              </div>
              <div v-if="entry.inlinePhotos.length" class="yearbook-memory-photos" :class="{ single: entry.inlinePhotos.length === 1 }"><figure v-for="(photo, pIdx) in entry.inlinePhotos" :key="pIdx"><img :src="photo.dataUrl" :alt="photo.caption || '这一刻'" loading="lazy" /><figcaption v-if="photo.caption">{{ photo.caption }}</figcaption></figure></div>
              <p v-if="entry.omittedPhotos" class="yearbook-omitted">{{ entry.omittedPhotos }} 张远程或不可嵌入的照片未纳入离线册。</p>
            </article>
            <footer class="yb-paper-footer">私密回忆册 · 仅包含手动选中的记录与可离线保存的照片 · {{ names[0] }} &amp; {{ names[1] }}</footer>
          </div>
        </section>
        <iframe v-if="printDocument" ref="printFrame" class="yearbook-print-frame" title="打印回忆册" :srcdoc="printDocument" sandbox="allow-same-origin allow-modals" tabindex="-1" aria-hidden="true" @load="printReady" />
      </template>
    </main>
    <Lightbox v-if="lightbox" :images="lightbox.images" :index="lightbox.index" @close="lightbox = null" />
    <YearbookSlideshow
      v-if="slideshowOpen && preview.length"
      :entries="preview.map((item) => ({ id: item.key, title: item.title, date: item.date, authorLabel: item.author, summary: item.content, source: item.source, images: item.inlinePhotos.map((p) => p.dataUrl) }))"
      @close="slideshowOpen = false"
    />
  </div>
</template>

<style scoped src="./YearbookStyles.css"></style>
<style scoped src="./YearbookPreview.css"></style>
<style scoped src="./YearbookStructuredExport.css"></style>

<style scoped>
.yb-linkage-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  margin-bottom: 14px;
  border-radius: 12px;
  background: rgba(217, 119, 6, 0.12);
  border: 1px solid rgba(217, 119, 6, 0.45);
  color: #78350f;
  font-size: 0.875rem;
}
.yb-linkage-close {
  min-height: 44px;
  min-width: 44px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid rgba(120, 53, 15, 0.35);
  background: transparent;
  color: #78350f;
  cursor: pointer;
}
.is-linkage-highlight {
  outline: 2px solid #d97706;
  outline-offset: 3px;
  background: rgba(251, 191, 36, 0.12);
}
.yb-memory-links {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 8px;
}
.yb-cross-link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 10px;
  font-size: 0.85rem;
  color: #78350f;
  text-decoration: underline;
}
.yearbook-page :deep(button:focus-visible),
.yearbook-page :deep(a:focus-visible),
.yearbook-page :deep(input:focus-visible),
.yearbook-page :deep(select:focus-visible) {
  outline: 2px solid #b45309;
  outline-offset: 2px;
}
@media (max-width: 640px) {
  .yearbook-page :deep(button),
  .yearbook-page :deep(.yb-button) {
    min-height: 44px;
    min-width: 44px;
  }
}
.yb-mode-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.25rem;
  border-radius: 999px;
}

.yb-mode-btn {
  padding: 0.35rem 0.85rem;
  border-radius: 999px;
  font-size: 0.85rem;
  color: inherit;
  cursor: pointer;
  transition: background-color 0.2s ease, color 0.2s ease, transform 0.2s ease;
}

.yb-mode-btn.active {
  background: rgba(255, 255, 255, 0.2);
  font-weight: 600;
}

.yb-mode-btn:focus-visible,
.yb-album-card:focus-visible {
  outline: 2px solid rgba(255, 255, 255, 0.85);
  outline-offset: 2px;
}

.yb-album-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 1rem;
  margin-top: 1rem;
}

.yb-album-card {
  display: flex;
  flex-direction: column;
  padding: 0;
  border-radius: 12px;
  overflow: hidden;
  text-align: left;
  color: inherit;
  cursor: pointer;
  transition: transform 0.22s ease, box-shadow 0.22s ease;
}

.yb-album-card:hover {
  transform: translateY(-2px);
}

.yb-album-thumb {
  width: 100%;
  aspect-ratio: 4 / 3;
  overflow: hidden;
  background: rgba(0, 0, 0, 0.2);
}

.yb-album-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  transition: transform 0.3s ease;
}

.yb-album-card:hover .yb-album-thumb img {
  transform: scale(1.04);
}

.yb-album-meta {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.75rem 0.85rem;
}

.yb-album-caption {
  font-size: 0.9rem;
  font-weight: 500;
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.yb-album-sub {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.78rem;
  opacity: 0.8;
}

.yb-report {
  display: grid;
  gap: 1rem;
  padding: 1.25rem;
  border-radius: 12px;
}

.yb-report-head,
.yb-report-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.yb-report-head h3 {
  margin: 0.15rem 0 0;
  font-size: 1.25rem;
}

.yb-report-grid,
.yb-report-milestones {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 0.75rem;
}

.yb-report-stat,
.yb-report-milestone {
  display: grid;
  gap: 0.25rem;
  padding: 0.75rem;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.04);
}

.yb-report-stat span,
.yb-report-milestone span,
.yb-report-tags > span {
  font-size: 0.78rem;
  opacity: 0.75;
}

.yb-report-stat strong {
  font-size: 1.1rem;
}

.yb-report-sources,
.yb-report-tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

@media print {
  .yb-mode-toggle,
  .yb-report-actions,
  .yb-chips,
  .yb-linkage-banner,
  .yb-button,
  .yb-icon-button,
  .yearbook-print-frame {
    display: none !important;
  }
  .yb-report,
  .yb-poster-preview-card,
  .yb-report-stat,
  .yb-album-card {
    background: #fff !important;
    color: #1f2937 !important;
    box-shadow: none !important;
    page-break-inside: avoid;
    break-inside: avoid;
  }
}
.yb-poster-preview-card {
  margin-top: 14px;
  padding: 14px 16px;
  border-radius: 12px;
  background: var(--poster-bg, #0f172a);
  border: 1px solid color-mix(in srgb, var(--poster-accent, #38bdf8) 40%, transparent);
  color: #f8fafc;
}
.yb-poster-preview-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
  font-size: 0.85rem;
}
.yb-poster-badge {
  font-weight: 600;
  color: var(--poster-accent, #38bdf8);
}
.yb-poster-milestone {
  margin: 0 0 10px;
  font-size: 0.92rem;
  opacity: 0.92;
}
.yb-poster-keywords {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.yb-poster-keyword {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.78rem;
  background: rgba(255, 255, 255, 0.12);
}
</style>


