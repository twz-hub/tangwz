<script setup lang="ts">
import { computed, defineAsyncComponent, h, nextTick, onErrorCaptured, onMounted, onUnmounted, ref, shallowRef, watch, type Component } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter, type LocationQueryRaw, type LocationQueryValue, type RouteLocationRaw } from 'vue-router'

const SocialLinks = defineAsyncComponent(() => import('@/components/SocialLinks.vue'))
const PageFooter = defineAsyncComponent(() => import('@/components/PageFooter.vue'))
const BlogListEmpty = defineAsyncComponent({
  loader: () => import('@/components/BlogListEmpty.vue'),
  errorComponent: () => h('p', { role: 'status' }, '暂无匹配文章，请修改筛选条件。'),
})
const BlogPostTags = defineAsyncComponent(() => import('@/components/BlogPostTags.vue'))
const BlogBookmarkButton = defineAsyncComponent(() => import('@/components/BlogBookmarkButton.vue'))
import { blogConfig, coupleConfig } from '@/config'
import { useSiteConfig } from '@/composables/useSiteConfig'
import { useProfileHome } from '@/composables/useProfileHome'
import { useSiteSettings } from '@/composables/useSiteSettings'
import { useCoupleProfile } from '@/composables/useCoupleProfile'
import type { BlogFilters, SearchClause, SearchScope } from '@/lib/blog-search-filters'
import { useBlogBookmarks } from '@/composables/useBlogBookmarks'
import {
  clearBlogBrowseSnapshot,
  saveBlogBrowseSnapshot,
  takeBlogBrowseSnapshot,
  trackBlogBrowseNavigation,
} from '@/composables/blogBrowseCache'
import { fetchPosts, type PostSummary } from '@/lib/api'
import { extractBlogCollections, parseBlogCollectionTag } from '@/lib/blog-collections-minimal'
import { browseBlogCollections } from '@/lib/blog-collection-browser'
import { suggestLoadedBlogFilters } from '@/lib/blog-search-suggestions'
import type { BlogArchiveFilter, matchesBlogArchiveFilter } from '@/lib/blog-archive'

const navigation = { '/tangwz': 'Tangwz 主页', '/love': '情侣空间', '/guestbook': '留言板', '/about': '关于' }
const siteConfig = useSiteConfig()
const { homePath } = useProfileHome()
const siteSettings = useSiteSettings()
const coupleProfile = useCoupleProfile()
const route = useRoute()
const router = useRouter()
trackBlogBrowseNavigation(router)
const restored = takeBlogBrowseSnapshot()

function queryText(value: LocationQueryValue | LocationQueryValue[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? ''
}

const filterKeys = ['q', 'tag', 'saved', 'collection', 'match', 'in', 'sort', 'where'] as const
const restoreFilters = restored && (route.fullPath === restored.listPath || !filterKeys.some(key => key in route.query))
const posts = shallowRef<PostSummary[]>(restored?.posts ?? [])
const loading = ref(!restored)
const loadingMore = ref(false)
const hasMore = ref(restored?.hasMore ?? false)
const loadMoreError = ref(restored?.loadMoreError ?? '')
const errorText = ref('')
const search = ref(restoreFilters ? restored?.search ?? '' : queryText(route.query.q))
const activeTag = ref(restoreFilters ? restored?.activeTag ?? '' : queryText(route.query.tag))
const savedQuery = restoreFilters && restored.listPath ? router.resolve(restored.listPath).query : route.query
const collectionQuery = restoreFilters ? restored.selectedCollection ?? savedQuery.collection : savedQuery.collection
const selectedCollection = ref(parseBlogCollectionTag(queryText(collectionQuery))?.tag ?? '')
const filterQuery = (restoreFilters && restored.refinements) || savedQuery
const savedOnly = ref(queryText(filterQuery.saved) === '1')
const scopes = ['all', 'title', 'summary', 'tags', 'author'] as const
function choice<T extends string>(values: readonly T[], value: string): T {
  return values.find(item => item === value) ?? values[0]!
}
function decodeClauses(value: string): SearchClause[] {
  if (!value || value.length > 1200) return []
  try {
    const rows: unknown = JSON.parse(value)
    if (!Array.isArray(rows) || rows.length > 8) return []
    const result: SearchClause[] = []
    for (const row of rows) {
      if (!row || typeof row.value !== 'string' || !row.value.trim() || row.value.length > 80
        || /[\u0000-\u001f\u007f\ud800-\udfff]/u.test(row.value)
        || !scopes.includes(row.field) || typeof row.excluded !== 'boolean') return []
      result.push({ value: row.value.trim(), field: row.field, excluded: row.excluded })
    }
    return result
  } catch { return [] }
}
function refinements(query: typeof filterQuery) {
  return {
    match: choice(['phrase', 'all', 'any', 'advanced'] as const, queryText(query.match)),
    // `advanced` is an explicit shareable label for the compound-clause workflow;
    // its matching terms keep the legacy all-token semantics.
    in: choice(scopes, queryText(query.in)),
    sort: choice(['loaded', 'newest', 'oldest', 'title', 'relevance'] as const, queryText(query.sort)),
    where: decodeClauses(queryText(query.where)),
  }
}
const initialOptions = refinements(filterQuery)
const searchMode = ref(initialOptions.match)
const searchScope = ref(initialOptions.in)
const searchOrder = ref(initialOptions.sort)
const searchClauses = ref(initialOptions.where)
const refined = computed(() => searchMode.value !== 'phrase' || searchScope.value !== 'all'
  || searchOrder.value !== 'loaded' || searchClauses.value.length > 0)
const currentFilters = computed<BlogFilters>(() => ({
  q: search.value, tag: activeTag.value, collection: selectedCollection.value, saved: savedOnly.value,
  match: searchMode.value, in: searchScope.value, sort: searchOrder.value, where: searchClauses.value,
}))
const optionsOpen = ref(false)
const queueOpen = ref(false)
const infoOpen = ref(false)
const listToolsOpen = ref(false)
const listTools = ref<HTMLDetailsElement>()
let listToolRevision = 0
function closeListTools(): void {
  listToolRevision++
  listToolsOpen.value = optionsOpen.value = queueOpen.value = infoOpen.value = reportOpen.value = false
  reportPanel.value = undefined
  archivePanel.value = undefined
  // Keep the loaded date predicate: folding tools must not silently stop an
  // active archive filter while its year/month label remains in the results.
  reportLoading.value = reportError.value = archiveLoading.value = archiveError.value = false
  if (listTools.value) listTools.value.open = false
}
function toggleListTools(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
  const summary = target?.closest('summary')
  if (!summary || summary.parentElement !== event.currentTarget) return
  event.preventDefault()
  if (listToolsOpen.value) closeListTools()
  else {
    listToolsOpen.value = true
    if (listTools.value) listTools.value.open = true
  }
}
function escapeListTools(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null
  if (target?.closest('details') !== event.currentTarget) return
  if (event.defaultPrevented || !plainSearchKey(event) || event.key !== 'Escape' || !listToolsOpen.value ||
    (event.target as HTMLElement | null)?.closest?.('input,textarea,select,[contenteditable="true"],[role="dialog"]')) return
  event.preventDefault()
  event.stopPropagation()
  closeListTools()
  listTools.value?.querySelector('summary')?.focus({ preventScroll: true })
}
const optionalToolLoaderFailures = new WeakSet<Error>()
onErrorCaptured((error) => {
  if (!(error instanceof Error) || !optionalToolLoaderFailures.has(error)) return
  optionalToolLoaderFailures.delete(error)
  return false
})
function optionalPanel(loader: () => Promise<{ default: Component }>) {
  return defineAsyncComponent({
    loader,
    errorComponent: () => h('p', { role: 'alert' }, '工具未加载，请收起后重新打开。'),
    onError: (error, _retry, fail) => {
      optionalToolLoaderFailures.add(error)
      fail()
    },
  })
}
const BlogSearchOptions = optionalPanel(() => import('@/components/BlogSearchOptions.vue'))
const BlogReadingQueue = optionalPanel(() => import('@/components/BlogReadingQueue.vue'))
const BlogListInfo = optionalPanel(() => import('@/components/BlogListInfo.vue'))
let applyingPreset = false
function applyFilters(filters: BlogFilters, preset = false): void {
  if (preset) {
    applyingPreset = true
    clearArchiveFilter()
    search.value = filters.q
    activeTag.value = filters.tag
    selectedCollection.value = filters.collection
    savedOnly.value = filters.saved
  }
  searchMode.value = filters.match
  searchScope.value = filters.in
  searchOrder.value = filters.sort
  searchClauses.value = filters.where
  if (preset) void nextTick(() => { applyingPreset = false })
}

// Local-only drilldown deliberately never occupies query keys or the browse
// snapshot: returning from an article starts with the existing URL filters.
const reportPanel = shallowRef<Component>()
const reportDetails = ref<HTMLDetailsElement>()
const reportOpen = ref(false)
const reportLoading = ref(false)
const reportError = ref(false)
async function toggleReadingReport(event: Event): Promise<void> {
  reportOpen.value = (event.currentTarget as HTMLDetailsElement).open
  if (!reportOpen.value || reportPanel.value || reportLoading.value || disposed) return
  const revision = listToolRevision
  reportLoading.value = true
  reportError.value = false
  try {
    const component = (await import('@/components/BlogReadingYearReport.vue')).default
    if (!disposed && revision === listToolRevision) reportPanel.value = component
  } catch { if (!disposed && revision === listToolRevision) reportError.value = true }
  finally { if (!disposed && revision === listToolRevision) reportLoading.value = false }
}
function closeReadingReport(): void {
  reportOpen.value = false
  if (reportDetails.value) {
    reportDetails.value.open = false
    reportDetails.value.querySelector('summary')?.focus()
  }
}
const archiveFilter = ref<BlogArchiveFilter>({ year: null, month: null })
const archivePanel = shallowRef<Component>()
const archiveLoading = ref(false)
const archiveError = ref(false)
const matchArchive = shallowRef<typeof matchesBlogArchiveFilter>()
async function openArchive(event?: Event): Promise<void> {
  if ((event && !(event.currentTarget as HTMLDetailsElement).open) || archivePanel.value || archiveLoading.value || disposed) return
  const revision = listToolRevision
  archiveError.value = false
  archiveLoading.value = true
  try {
    const [panel, dates] = await Promise.all([import('@/components/BlogAnnualArchive.vue'), import('@/lib/blog-archive')])
    if (disposed || revision !== listToolRevision) return
    matchArchive.value = dates.matchesBlogArchiveFilter
    archivePanel.value = panel.default
  } catch {
    if (!disposed && revision === listToolRevision) archiveError.value = true
  } finally {
    if (!disposed && revision === listToolRevision) archiveLoading.value = false
  }
}
const archiveFiltering = computed(() => archiveFilter.value.year !== null || archiveFilter.value.month !== null)
function clearArchiveFilter(): void {
  archiveFilter.value = { year: null, month: null }
}
const archiveLabel = computed(() => `${archiveFilter.value.year === null ? '所有已加载年份' : `${archiveFilter.value.year} 年`}${archiveFilter.value.month === null ? '' : ` · ${archiveFilter.value.month} 月`}`)
const bookmarkState = useBlogBookmarks()
const { savedSlugs, sessionOnly, toggleBookmark, removeBookmarks } = bookmarkState
const readUnavailable = bookmarkState.readUnavailable ?? ref(false)
const refreshBookmarks = bookmarkState.refresh ?? (() => {})
const savedToggle = ref<HTMLButtonElement>()
const bookmarkRetryButton = ref<HTMLButtonElement>()
let suppressBookmarkDiscovery = false
watch(readUnavailable, (unavailable, wasUnavailable) => {
  if (wasUnavailable && !unavailable && bookmarkRetryButton.value && document.activeElement === bookmarkRetryButton.value) {
    savedToggle.value?.focus({ preventScroll: true })
  }
}, { flush: 'sync' })
const postList = ref<HTMLUListElement>()
const filtersOpen = ref(restored?.filtersOpen ?? false)
const searchInput = ref<HTMLInputElement>()
const HISTORY_KEY = 'tangwz:blog-search-history'
const HISTORY_LIMIT = 6
const HISTORY_TEXT_LIMIT = 80
const searchHistory = ref<string[]>([])
const historySessionOnly = ref(false)
const removedSearchHistory = shallowRef<string[]>([])
let historyRemovalCurrent: string[] = []
const historyList = ref<HTMLUListElement>()
const focusedHistory = ref('')
let historyFocusRevision = 0
function cancelHistoryFocus(): void {
  historyFocusRevision++
  focusedHistory.value = ''
}
const searchTooLong = computed(() => search.value.length > HISTORY_TEXT_LIMIT)
const BlogSearchTextFallback = (props: { text: string }) => h('span', props.text)
const LazyHighlight = defineAsyncComponent<Component>({
  loader: () => import('@/components/BlogSearchHighlight.vue').catch(() => BlogSearchTextFallback),
  loadingComponent: BlogSearchTextFallback,
  delay: 0,
})
const BlogSearchHighlight = computed(() => search.value.trim() && searchMode.value === 'phrase' ? LazyHighlight : BlogSearchTextFallback)
const searchSuggestions = computed(() => searchTooLong.value ? [] : suggestLoadedBlogFilters(
  search.value,
  filteredPosts.value.length > 0,
  savedOnly.value ? savedTags.value : allTags.value,
  savedOnly.value ? savedCollections.value : collectionGroups.value,
))

function plainSearchKey(event: KeyboardEvent): boolean {
  return !event.isComposing && event.keyCode !== 229 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey
}

async function focusHistory(index: number): Promise<void> {
  if (!searchHistory.value.length) return
  const revision = ++historyFocusRevision
  const text = searchHistory.value[index]
  if (mobileLayout.value) filtersOpen.value = true
  await nextTick()
  if (disposed || revision !== historyFocusRevision || searchHistory.value[index] !== text) return
  const buttons = historyList.value?.querySelectorAll<HTMLButtonElement>('[data-history-term]')
  const target = buttons?.[index]
  if (target) {
    focusedHistory.value = searchHistory.value[index] ?? ''
    target.focus()
  }
}

function onSearchKeydown(event: KeyboardEvent): void {
  if (event.key === 'Tab') return cancelHistoryFocus()
  if (!plainSearchKey(event)) return
  if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && searchHistory.value.length) {
    event.preventDefault()
    void focusHistory(event.key === 'ArrowDown' ? 0 : searchHistory.value.length - 1)
  } else if (event.key === 'Escape') {
    // Keep the draft query (including the native search input's Escape behavior).
    event.preventDefault()
    cancelHistoryFocus()
  }
}

function onHistoryKeydown(event: KeyboardEvent, index: number): void {
  if (event.key === 'Tab') return cancelHistoryFocus()
  // A modified or IME-confirmation Enter must not activate the button via native click.
  if (!plainSearchKey(event)) {
    if (event.key === 'Enter') event.preventDefault()
    return
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    cancelHistoryFocus()
    if (mobileLayout.value) closeMobileFilters()
    searchInput.value?.focus()
  } else if (event.key === 'Enter') {
    event.preventDefault()
    if (!event.repeat) selectHistory(searchHistory.value[index] ?? '')
  } else if (searchHistory.value.length && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
    event.preventDefault()
    const length = searchHistory.value.length
    const target = event.key === 'Home' ? 0 : event.key === 'End' ? length - 1
      : (index + (event.key === 'ArrowDown' ? 1 : -1) + length) % length
    void focusHistory(target)
  }
}

function validHistory(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const result: string[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (typeof item !== 'string') continue
    const text = item.trim()
    if (!text || text.length > HISTORY_TEXT_LIMIT || /[\u0000-\u001f\u007f\ud800-\udfff]/u.test(text)) continue
    // Match search's equivalence rules without changing the displayed spelling.
    const key = foldSearchText(text)
    if (seen.has(key)) continue
    seen.add(key)
    result.push(text)
    if (result.length === HISTORY_LIMIT) break
  }
  return result
}

function loadSearchHistory(): void {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY)
    searchHistory.value = raw && raw.length <= 10_000 ? validHistory(JSON.parse(raw)) : []
  } catch {
    // 损坏或禁用的存储不阻止当前会话搜索，也不自动覆盖旧内容。
    historySessionOnly.value = true
  }
}

function saveSearchHistory(): void {
  try {
    if (searchHistory.value.length) window.localStorage.setItem(HISTORY_KEY, JSON.stringify(searchHistory.value))
    else window.localStorage.removeItem(HISTORY_KEY)
    historySessionOnly.value = false
  } catch {
    historySessionOnly.value = true
  }
}

function rememberSearch(text: string): void {
  const entry = validHistory([text])[0]
  if (!entry) return
  searchHistory.value = validHistory([entry, ...searchHistory.value])
  saveSearchHistory()
}

function selectHistory(text: string): void {
  if (!text) return
  search.value = text
  rememberSearch(text)
  cancelHistoryFocus()
  if (mobileLayout.value) closeMobileFilters()
  searchInput.value?.focus()
}

async function removeHistory(text?: string | string[]): Promise<void> {
  const targets = typeof text === 'string' ? [text] : text
  removedSearchHistory.value = [...searchHistory.value]
  searchHistory.value = targets ? searchHistory.value.filter(entry => !targets.includes(entry)) : []
  historyRemovalCurrent = [...searchHistory.value]
  saveSearchHistory()
  cancelHistoryFocus()
  if (mobileLayout.value) closeMobileFilters()
  await nextTick()
  if (!disposed) searchInput.value?.focus()
}

function undoHistoryRemoval(): void {
  if (!removedSearchHistory.value.length) return
  const unchanged = searchHistory.value.length === historyRemovalCurrent.length
    && searchHistory.value.every((entry, index) => entry === historyRemovalCurrent[index])
  searchHistory.value = validHistory(unchanged ? removedSearchHistory.value : [...searchHistory.value, ...removedSearchHistory.value])
  removedSearchHistory.value = []
  saveSearchHistory()
  cancelHistoryFocus()
  searchInput.value?.focus()
}

function submitSearch(event: KeyboardEvent): void {
  if (!plainSearchKey(event) || event.repeat || searchTooLong.value || !search.value.trim() || /[\ud800-\udfff]/u.test(search.value)) return
  event.preventDefault()
  rememberSearch(search.value)
  void syncQuery()
  void loadMore()
}

function resetFilters(): void {
  savedOnly.value = false
  clearResultFilters()
}

function retryBookmarkRead(): void {
  // Re-read the same local snapshot while preserving per-tab pending choices.
  const retryHadFocus = bookmarkRetryButton.value != null && document.activeElement === bookmarkRetryButton.value
  suppressBookmarkDiscovery = true
  try {
    refreshBookmarks()
    if (!readUnavailable.value && !retryHadFocus) savedToggle.value?.focus({ preventScroll: true })
  } finally {
    // Let the saved-slug watcher observe a possible snapshot update without
    // turning this explicit storage recovery into public article pagination.
    void nextTick(() => { suppressBookmarkDiscovery = false })
  }
}

const filterToggle = ref<HTMLButtonElement>()
const filterHost = ref<HTMLElement>()
const sidebar = ref<HTMLElement>()
const resultsHeader = ref<HTMLElement>()
const collectionSection = ref<HTMLElement>()
const mobileLayout = ref(false)
let mobileQuery: MediaQueryList | undefined
const filtering = computed(() => Boolean(searchTooLong.value || search.value.trim() || activeTag.value || selectedCollection.value || refined.value))
const listFiltering = computed(() => filtering.value || archiveFiltering.value)
const missingSavedSlugs = computed(() => {
  if (!savedOnly.value || !savedSlugs.value.size) return []
  const loaded = new Set(posts.value.map(post => post.slug))
  return [...savedSlugs.value].filter(slug => !loaded.has(slug))
})
const unavailableSavedSlugs = computed(() =>
  !listFiltering.value && !loading.value && !loadingMore.value && !hasMore.value && !errorText.value && !loadMoreError.value
    ? missingSavedSlugs.value : [])
const paginationLimitReached = computed(() => hasMore.value && nextOffset.value > 10_000)
const moreResults = computed(() => hasMore.value && !paginationLimitReached.value && (!savedOnly.value || missingSavedSlugs.value.length > 0))
const shouldSearchMore = computed(() => savedOnly.value ? missingSavedSlugs.value.length > 0 : filtering.value)
const DISCOVERY_PAGE_LIMIT = 3
const COLLECTION_DISPLAY_LIMIT = 12
const discoveryScope = computed(() => loading.value || errorText.value ? '' : `${posts.value.length} 篇，${savedOnly.value ? '本机收藏' : paginationLimitReached.value ? '已加载范围达上限' : hasMore.value ? '已加载范围内筛选' : '公开文章'}`)
const nextOffset = ref(restored?.nextOffset ?? 0)
let disposed = false
let queryTimer: ReturnType<typeof setTimeout> | undefined
let syncingQuery: ReturnType<typeof urlFilters> | undefined
const requests = new AbortController()
const feedLinksComponent = optionalPanel(() => import('@/components/BlogFeedLinks.vue'))
const feedOpen = ref(false)

function cancelQueryTimer(): void {
  clearTimeout(queryTimer)
  queryTimer = undefined
}

function urlFilters() {
  const { q, tag, collection, saved, match, in: scope, sort, where } = currentFilters.value
  return { q, tag, collection, saved: saved ? '1' : '', match: match === 'phrase' ? '' : match,
    in: scope === 'all' ? '' : scope, sort: sort === 'loaded' ? '' : sort, where: where.length ? JSON.stringify(where) : '' }
}
function matchesUrl(next: ReturnType<typeof urlFilters>): boolean {
  return filterKeys.every(key => queryText(route.query[key]) === next[key])
}
async function syncQuery(): Promise<void> {
  cancelQueryTimer()
  if (disposed || route.name !== 'blog') return
  const next = urlFilters()
  if (matchesUrl(next)) return
  syncingQuery = next
  try {
    const query: LocationQueryRaw = { ...route.query, q: next.q || undefined, tag: next.tag || undefined,
      saved: next.saved || undefined, collection: next.collection || undefined }
    for (const key of ['match', 'in', 'sort', 'where'] as const) {
      if (next[key]) query[key] = next[key]
      else delete query[key]
    }
    await router.replace({ query, hash: route.hash })
  } catch {
    // 地址同步失败不影响当前筛选或清空用户输入。
  } finally {
    if (syncingQuery === next) syncingQuery = undefined
  }
}

function scheduleQuery(): void {
  cancelQueryTimer()
  queryTimer = setTimeout(() => void syncQuery(), 180)
}

watch(filterKeys.map(key => () => route.query[key]), () => {
  if (route.name !== 'blog' || (syncingQuery && matchesUrl(syncingQuery))) return
  cancelQueryTimer()
  clearArchiveFilter()
  search.value = queryText(route.query.q)
  activeTag.value = queryText(route.query.tag)
  savedOnly.value = queryText(route.query.saved) === '1'
  selectedCollection.value = parseBlogCollectionTag(queryText(route.query.collection))?.tag ?? ''
  applyFilters({ ...currentFilters.value, ...refinements(route.query) })
})

function clearSearch(): void {
  cancelHistoryFocus()
  search.value = ''
  searchInput.value?.focus()
}

function clearResultFilters(): void {
  activeTag.value = ''
  selectedCollection.value = ''
  searchMode.value = 'phrase'
  searchScope.value = 'all'
  searchOrder.value = 'loaded'
  searchClauses.value = []
  clearArchiveFilter()
  // The clear button disappears; keep focus on a stable search control.
  clearSearch()
}

function closeMobileFilters(restoreFocus = false): void {
  cancelHistoryFocus()
  filtersOpen.value = false
  if (restoreFocus) filterToggle.value?.focus({ preventScroll: true })
}

function toggleMobileFilters(): void {
  if (filtersOpen.value) { closeMobileFilters(); return }
  filtersOpen.value = true
  void nextTick(() => {
    const panel = sidebar.value
    if (!panel || !filtersOpen.value) return
    panel.scrollTop = 0
    const target = panel.querySelector<HTMLElement>('.tag-chip.is-active, [data-collection-option][aria-pressed="true"]')
      ?? panel.querySelector<HTMLElement>('[data-collection-option], .tag-chip, .side-link')
    if (target) panel.scrollTop = Math.max(0, target.getBoundingClientRect().bottom - panel.getBoundingClientRect().bottom + 8)
    target?.focus({ preventScroll: true })
  })
}

function escapeMobileFilters(event: KeyboardEvent): void {
  if (!plainSearchKey(event) || !filtersOpen.value || !mobileLayout.value) return
  event.preventDefault()
  closeMobileFilters(true)
}

function syncLayout(): void {
  const wasMobile = mobileLayout.value
  mobileLayout.value = mobileQuery?.matches ?? false
  if (!wasMobile && mobileLayout.value && !filtersOpen.value) {
    const focusWasInTools = listTools.value?.contains(document.activeElement)
    closeListTools()
    // The summary persists when v-if removes focused tool controls. Focus it now,
    // before removal, without queuing a transfer that could steal newer focus.
    if (focusWasInTools) listTools.value?.querySelector('summary')?.focus({ preventScroll: true })
    // Search-input Arrow navigation queues its focus transfer across nextTick.
    // Invalidate that transfer on desktop -> closed-mobile transitions too.
    // The closed mobile sidebar is display:none; cancel every queued transfer.
    const focusWasInSidebar = sidebar.value?.contains(document.activeElement)
    cancelHistoryFocus()
    if (focusWasInSidebar) searchInput.value?.focus()
  }
  if (!mobileLayout.value) closeMobileFilters()
}

function closeOutside(event: Event): void {
  const node = event.target
  if (mobileLayout.value && filtersOpen.value && node instanceof Node &&
      !sidebar.value?.contains(node) && !filterToggle.value?.contains(node)) {
    // Non-focusable outside clicks can leave keyboard focus inside the hidden panel.
    closeMobileFilters(Boolean(sidebar.value?.contains(document.activeElement)))
  }
}

async function loadInitial(): Promise<void> {
  loading.value = true
  errorText.value = ''
  try {
    const page = await fetchPosts(50, 0, requests.signal)
    if (disposed) return
    posts.value = page.posts
    hasMore.value = page.hasMore
    nextOffset.value = page.posts.length
  } catch {
    if (disposed) return
    errorText.value = '文章服务暂时不可用，稍后再来看看。'
  } finally {
    if (!disposed) loading.value = false
  }
  // 首屏只读取一页；带 URL 筛选时也先展示这个已知范围，更多由用户继续加载。
}

onMounted(() => {
  loadSearchHistory()
  mobileQuery = window.matchMedia('(max-width: 900px)')
  syncLayout()
  mobileQuery.addEventListener('change', syncLayout)
  document.addEventListener('pointerdown', closeOutside)
  document.addEventListener('focusin', closeOutside)
  if (!restored) void loadInitial()
  if (restoreFilters) void syncQuery()
})
onBeforeRouteLeave((to, from) => {
  cancelQueryTimer()
  if (to.name === 'blog-post' && !loading.value && !errorText.value) {
    saveBlogBrowseSnapshot({
      listPath: from.fullPath,
      posts: posts.value,
      nextOffset: nextOffset.value,
      hasMore: hasMore.value,
      search: search.value,
      activeTag: activeTag.value,
      selectedCollection: selectedCollection.value,
      refinements: urlFilters(),
      filtersOpen: filtersOpen.value,
      loadMoreError: loadMoreError.value,
    })
  } else clearBlogBrowseSnapshot()
})
onUnmounted(() => {
  disposed = true
  closeListTools()
  cancelHistoryFocus()
  resetSearchLocation()
  searchLocations = []
  cancelQueryTimer()
  requests.abort()
  mobileQuery?.removeEventListener('change', syncLayout)
  document.removeEventListener('pointerdown', closeOutside)
  document.removeEventListener('focusin', closeOutside)
})

async function loadMore(): Promise<void> {
  if (disposed || loading.value || loadingMore.value || !moreResults.value) return
  loadingMore.value = true
  loadMoreError.value = ''
  // 每次用户筛选／继续加载最多读取三页，不能由响应改变的派生状态续开下一批。
  const pageLimit = shouldSearchMore.value ? DISCOVERY_PAGE_LIMIT : 1
  let pages = 0
  try {
    do {
      const page = await fetchPosts(50, nextOffset.value, requests.signal)
      pages++
      if (disposed) return
      const existing = new Set(posts.value.map((post) => post.slug))
      const nextPosts = page.posts.filter((post) => !existing.has(post.slug))
      if (nextPosts.length) posts.value = [...posts.value, ...nextPosts]
      // 重复页未确认读取成功；重试须从同一位置开始，避免跳过有效收藏。
      if (page.hasMore && nextPosts.length === 0) throw new Error('重复分页')
      nextOffset.value += page.posts.length
      hasMore.value = page.hasMore
    } while (pages < pageLimit && shouldSearchMore.value && hasMore.value && !paginationLimitReached.value)
  } catch {
    if (disposed) return
    loadMoreError.value = '更多文章暂时加载失败，请稍后再试。'
  } finally {
    if (!disposed) loadingMore.value = false
  }
}

// 输入、历史恢复与清空只筛选已加载内容；Enter 或继续按钮才发起搜索批次。
watch([search, searchMode, searchScope, searchOrder, searchClauses], scheduleQuery, { deep: true })
watch([search, activeTag, selectedCollection, savedOnly], clearArchiveFilter)
watch(activeTag, () => {
  scheduleQuery()
  if (!applyingPreset && activeTag.value) void loadMore()
})
watch(selectedCollection, () => {
  scheduleQuery()
  if (!applyingPreset && selectedCollection.value) void loadMore()
})
watch(savedOnly, () => {
  void syncQuery()
  if (!applyingPreset && savedOnly.value && missingSavedSlugs.value.length > 0) void loadMore()
})
watch(savedSlugs, () => {
  if (suppressBookmarkDiscovery || readUnavailable.value) return
  if (savedOnly.value && missingSavedSlugs.value.length > 0) void loadMore()
})

function toggleCardBookmark(slug: string): void {
  const removing = savedOnly.value && savedSlugs.value.has(slug)
  const index = removing ? filteredPosts.value.findIndex(post => post.slug === slug) : -1
  toggleBookmark(slug)
  if (removing) void nextTick(() => {
    const buttons = postList.value?.querySelectorAll<HTMLButtonElement>('.bookmark-button')
    const target = buttons?.[Math.min(index, buttons.length - 1)] ?? savedToggle.value
    target?.focus()
  })
}

async function clearUnavailableBookmarks(): Promise<void> {
  if (!unavailableSavedSlugs.value.length) return
  removeBookmarks(unavailableSavedSlugs.value)
  await nextTick()
  savedToggle.value?.focus()
}

/** 展开后的标签计数 */
function countTags(source: PostSummary[]) {
  const counts = new Map<string, number>()
  for (const post of source) {
    for (const name of new Set(post.tags.split(',').map((tag) => tag.trim()))) {
      if (!name) continue
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
  }
  return Array.from(counts, ([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
}

const allTags = computed(() => countTags(posts.value))
// Suggestions retain the saved-only filter, while sidebar counts cover all loaded posts.
const savedPosts = computed(() => posts.value.filter(post => savedSlugs.value.has(post.slug)))
const savedTags = computed(() => countTags(savedPosts.value))
const savedCollections = computed(() => extractBlogCollections(savedPosts.value))
const collectionGroups = computed(() => extractBlogCollections(posts.value))
const collectionSearch = ref('')
const collectionKind = ref<'all' | 'series' | 'column'>('all')
const collectionOrder = ref<'loaded' | 'count'>('loaded')
const collectionVisibleLimit = ref(COLLECTION_DISPLAY_LIMIT)
const browsableCollectionGroups = computed(() => browseBlogCollections(collectionGroups.value, {
  kind: collectionKind.value, query: collectionSearch.value, order: collectionOrder.value,
}))
const visibleCollectionGroups = computed(() => browsableCollectionGroups.value.slice(0, collectionVisibleLimit.value))
const collectionGroupsTruncated = computed(() => browsableCollectionGroups.value.length > collectionVisibleLimit.value)
watch([collectionSearch, collectionKind, collectionOrder], () => { collectionVisibleLimit.value = COLLECTION_DISPLAY_LIMIT })
const selectedCollectionKey = computed(() => parseBlogCollectionTag(selectedCollection.value)?.key ?? '')
const selectedCollectionInfo = computed(() => {
  if (!selectedCollection.value) return null
  return collectionGroups.value.find(group => group.key === selectedCollectionKey.value)
    ?? parseBlogCollectionTag(selectedCollection.value)
})

const BlogCollectionDirectory = defineAsyncComponent({
  loader: () => import('@/components/BlogCollectionDirectory.vue'),
  errorComponent: () => h('p', { role: 'alert' }, '专题目录加载失败，请重新选择合集。'),
})

interface SearchEntry { tags: string[]; author: string; fields: Record<SearchScope, string[]> }
const searchIndex = new WeakMap<PostSummary, SearchEntry>()
function foldSearchText(value: string): string {
  // Unicode lowercase is context-sensitive: Greek final sigma should match sigma anywhere.
  return value.normalize('NFKC').toLowerCase().replaceAll('ς', 'σ')
}
const filteredPosts = computed(() => {
  // Use only the loaded summaries. Never fetch bodies to build the search index.
  // Do not trim/fold or compare unbounded URL/pasted queries on every card.
  if (searchTooLong.value) return []
  const keyword = foldSearchText(search.value.trim())
  // Do not let malformed UTF-16 queries match malformed summary text.
  if (/[\ud800-\udfff]/u.test(keyword)) return []
  const tag = activeTag.value
  const collection = selectedCollection.value
  const alternateCollection = collection.startsWith('系列:') ? '系列：' + collection.slice(3) : collection.startsWith('系列：') ? '系列:' + collection.slice(3) : ''
  let source = savedOnly.value ? savedPosts.value : posts.value
  const matchDate = matchArchive.value
  if (matchDate && archiveFiltering.value) source = source.filter(post => matchDate(post, archiveFilter.value))
  const order = searchOrder.value
  const mode = searchMode.value
  const scope = searchScope.value
  const clauses = searchClauses.value.map(c => ({ ...c, value: foldSearchText(c.value) }))
  if (!keyword && !tag && !collection && !clauses.length && order === 'loaded') return source
  // NFKC can introduce leading spaces (e.g. spacing accents); an empty token
  // must not make every summary match in any-word mode. Keep phrases literal.
  const terms = mode === 'phrase' ? [keyword] : keyword.split(/\s+/u).filter(Boolean)
  const scores = new Map<PostSummary, number>()
  const matches = source.filter(post => {
    const author = foldSearchText(authorName(post.author))
    let entry = searchIndex.get(post)
    if (!entry || entry.author !== author) {
      const tags = post.tags.split(',').map(item => item.trim())
      const title = foldSearchText(post.title)
      const summary = foldSearchText(post.summary)
      const labels = tags.map(foldSearchText)
      entry = { tags, author, fields: { title: [title], summary: [summary], tags: labels, author: [author],
        all: [title, summary, ...labels, author] } }
      searchIndex.set(post, entry)
    }
    const { tags, fields } = entry
    if (tag && !tags.includes(tag)) return false
    if (collection && !tags.includes(collection) && !(alternateCollection && tags.includes(alternateCollection))) return false
    const hits = (term: string) => fields[scope].some(field => field.includes(term))
    if (keyword && !(mode === 'any' ? terms.some(hits) : terms.every(hits))) return false
    if (clauses.some(c => fields[c.field].some(field => field.includes(c.value)) === c.excluded)) return false
    if (order === 'relevance' && keyword) {
      let score = 0
      for (const term of terms) {
        if (hits(term)) score += 4
        if ((scope === 'all' || scope === 'title') && fields.title[0]!.includes(term)) score += 2
      }
      scores.set(post, score)
    }
    return true
  })
  // Stable ties retain the server's order. Only sort a new array, never the cached page.
  if (order === 'loaded') return matches
  return matches.sort((a, b) => order === 'title' ? a.title.localeCompare(b.title)
    : order === 'relevance' ? (scores.get(b) ?? 0) - (scores.get(a) ?? 0)
      : (order === 'oldest' ? 1 : -1) * (a.created_at - b.created_at))
})

// Walk the marks actually rendered by the lazy literal highlighter. No second
// text index, full-post fetch, or work outside the already-loaded result list.
const searchLocationCount = ref(0)
const activeSearchLocation = ref(-1)
const searchLocationLabel = ref('')
let searchLocations: HTMLElement[] = []
let currentSearchLocation: HTMLElement | undefined
let searchLocationRevision = 0
let locationRefreshQueued = false
function resetSearchLocation(): void {
  searchLocationRevision++
  currentSearchLocation?.removeAttribute('aria-current')
  currentSearchLocation = undefined
  activeSearchLocation.value = -1
  searchLocationLabel.value = ''
}
function refreshSearchLocations(): void {
  if (disposed) return
  searchLocations = searchMode.value === 'phrase' && search.value.trim() && !searchTooLong.value
    ? Array.from(postList.value?.querySelectorAll<HTMLElement>('[data-search-hit]') ?? []) : []
  searchLocationCount.value = searchLocations.length
  if (currentSearchLocation && !searchLocations.includes(currentSearchLocation)) resetSearchLocation()
  else if (currentSearchLocation) activeSearchLocation.value = searchLocations.indexOf(currentSearchLocation)
}
function scheduleSearchLocations(): void {
  if (locationRefreshQueued || disposed) return
  locationRefreshQueued = true
  void nextTick(() => {
    locationRefreshQueued = false
    refreshSearchLocations()
  })
}
async function navigateSearchLocation(direction: number): Promise<void> {
  const revision = ++searchLocationRevision
  cancelHistoryFocus()
  await nextTick()
  if (disposed || revision !== searchLocationRevision) return
  refreshSearchLocations()
  if (!searchLocations.length) return
  const index = activeSearchLocation.value < 0 ? (direction > 0 ? 0 : searchLocations.length - 1)
    : (activeSearchLocation.value + direction + searchLocations.length) % searchLocations.length
  currentSearchLocation?.removeAttribute('aria-current')
  const target = searchLocations[index]!
  currentSearchLocation = target
  activeSearchLocation.value = index
  const location = target.closest<HTMLElement>('[data-search-location]')?.dataset.searchLocation
    ?? (target.closest('.post-author') ? '作者' : '文字')
  searchLocationLabel.value = `${location} · ${target.closest<HTMLElement>('[data-search-title]')?.dataset.searchTitle ?? ''}`
  target.setAttribute('aria-current', 'true')
  target.focus({ preventScroll: true })
  target.scrollIntoView({ block: 'center', behavior: 'instant' })
}
function openSearchLocation(target = currentSearchLocation): void {
  if (disposed || !target || !searchLocations.includes(target)) return
  target.closest<HTMLElement>('[data-search-title]')?.querySelector<HTMLAnchorElement>('.read-post')?.click()
}
function onSearchLocationKeydown(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey || event.repeat) return
  if (event.key === 'F3' && search.value.trim() && searchLocationCount.value) {
    event.preventDefault()
    void navigateSearchLocation(event.shiftKey ? -1 : 1)
    return
  }
  if (event.shiftKey) return
  const hit = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('[data-search-hit]')
  if (!hit || !searchLocations.includes(hit)) return
  if (event.key === 'Enter') {
    event.preventDefault()
    openSearchLocation(hit)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    resetSearchLocation()
    searchInput.value?.focus()
  }
}
watch([search, activeTag, selectedCollection, savedOnly, archiveFilter, searchMode, searchScope, searchOrder, searchClauses], resetSearchLocation, { flush: 'sync', deep: true })
watch(filteredPosts, scheduleSearchLocations, { flush: 'post' })
watch(search, scheduleSearchLocations, { flush: 'post' })

function matchingSearchTags(tags: string): string[] {
  if (searchMode.value !== 'phrase' || !search.value.trim() || searchTooLong.value || /[\ud800-\udfff]/u.test(search.value)) return []
  const needle = foldSearchText(search.value.trim())
  return [...new Set(tags.split(',').map(tag => tag.trim()))].filter(tag => tag && foldSearchText(tag).includes(needle))
}
function searchArticleTarget(slug: string): RouteLocationRaw {
  const target = { name: 'blog-post', params: { slug } }
  const find = searchMode.value === 'phrase' ? search.value.trim() : ''
  return find && !searchTooLong.value && !/[\ud800-\udfff]/u.test(find)
    ? { ...target, query: { find } } : target
}
function relaxSearchFacets(): void {
  activeTag.value = ''
  selectedCollection.value = ''
  clearArchiveFilter()
  cancelHistoryFocus()
  searchInput.value?.focus()
}

function finishMobileFilterSelection(): void {
  if (!mobileLayout.value) return
  closeMobileFilters(true)
  void nextTick(() => {
    const header = resultsHeader.value
    const toolbar = filterToggle.value?.closest('header')
    if (header && toolbar && header.getBoundingClientRect().top < toolbar.getBoundingClientRect().bottom) {
      header.scrollIntoView({ block: 'start', behavior: 'instant' })
    }
  })
}

function toggleTag(name: string): void {
  activeTag.value = activeTag.value === name ? '' : name
  finishMobileFilterSelection()
}

function selectCollection(tag: string): void {
  const key = parseBlogCollectionTag(tag)?.key
  if (!key) return
  selectedCollection.value = selectedCollectionKey.value === key ? '' : tag
  finishMobileFilterSelection()
}

function selectSearchSuggestion(suggestion: { kind: 'tag' | 'collection'; value: string }): void {
  // Reselecting the same tag or collection won't trigger the filter watcher.
  clearArchiveFilter()
  activeTag.value = suggestion.kind === 'tag' ? suggestion.value : ''
  selectedCollection.value = suggestion.kind === 'collection' ? suggestion.value : ''
  if (mobileLayout.value) { finishMobileFilterSelection(); return }
  // The selected suggestion disappears with the empty state; retain keyboard focus.
  void nextTick(() => { if (!disposed) searchInput.value?.focus() })
}

function returnToCollectionIndex(): void {
  selectedCollection.value = ''
  if (mobileLayout.value) filtersOpen.value = true
  void nextTick(() => {
    const target = collectionSection.value?.querySelector<HTMLButtonElement>('[data-collection-option]')
    if (target) target.focus({ preventScroll: true })
    else filterToggle.value?.focus({ preventScroll: true })
  })
}

function formatDate(ts: number | null | undefined): string {
  // 缺失或为 0 的时间戳不显示，避免渲染成 1970年1月1日
  if (!ts || !Number.isFinite(ts) || ts <= 0) return ''
  const d = new Date(ts)
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
}


/** 文章作者显示名 */
function authorName(key: string): string {
  return key === 'lixq'
    ? coupleProfile.value?.name2 || coupleConfig.names[1] || 'Lixq'
    : coupleProfile.value?.name1 || coupleConfig.names[0] || 'Tangwz'
}

/** 系统设置里保存过的覆盖 config 默认值，再兜底情侣空间槽位 */
const brandAvatar = computed(() => siteSettings.value?.tangwz_avatar || coupleProfile.value?.avatar1 || siteConfig.avatar)
const notice = computed(() => siteSettings.value?.notice || blogConfig.notice)
const nowText = computed(() => siteSettings.value?.now_text || blogConfig.now)
</script>

<template>
  <div class="blog-page" :data-page-loading="loading" @keydown="onSearchLocationKeydown">
    <main class="shell">
      <!-- 顶栏：品牌（隐藏管理入口）+ 搜索 + 回主页/情侣空间 -->
      <header class="topbar glass enter" style="--d: 0.05s">
        <RouterLink class="brand" to="/admin" aria-label="管理">
          <img v-if="brandAvatar" class="brand-avatar" :src="brandAvatar" alt="" width="44" height="44" decoding="async" />
          <span class="brand-name">Blog</span>
        </RouterLink>
        <div class="search-field">
          <input
            ref="searchInput"
            v-model="search"
            class="search"
            type="search"
            :maxlength="HISTORY_TEXT_LIMIT"
            placeholder="搜索标题、摘要、标签或作者…"
            aria-label="搜索文章"
            aria-describedby="blog-discovery-scope blog-search-keyboard-help"
            @keydown="onSearchKeydown"
            @keydown.enter="submitSearch"
          />
          <button
            v-if="search"
            class="search-clear"
            type="button"
            aria-label="清空搜索"
            title="清空搜索"
            @click="clearSearch"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
              <path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
            </svg>
          </button>
        </div>
        <span id="blog-search-keyboard-help" class="sr-only">最多 80 字；Enter 查找更多。上下键使用记录，Enter 选用。F3 下一处高亮，Shift+F3 上一处；高亮处 Enter 阅读该文章，Escape 返回搜索框。</span>
        <button
          ref="filterToggle"
          class="icon-btn filter-toggle"
          :class="{ 'is-active': filtering }"
          type="button"
          aria-label="筛选文章"
          aria-description="展开标签、导航与 RSS/Atom 订阅入口"
          title="筛选文章、导航与订阅"
          :aria-expanded="filtersOpen"
          aria-controls="blog-filters"
          @click="toggleMobileFilters"
          @keydown.esc="escapeMobileFilters"
        >
          <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true">
            <path d="M3 4v2l7 8v6l4 2v-8l7-8V4H3zm2.7 2h12.6L12 13.2 5.7 6z" />
          </svg>
        </button>
        <div ref="filterHost" class="filter-host"></div>
        <RouterLink class="icon-btn" to="/love" aria-label="情侣空间" title="情侣空间">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true">
            <path d="M12 20.25C9.75 18 3 14.25 3 9c0-3.38 2.63-5.63 5.44-5.63 1.69 0 3 0.94 3.56 2.25 0.56-1.31 1.88-2.25 3.56-2.25C18.37 3.37 21 5.62 21 9c0 5.25-6.75 9-9 11.25Z" />
          </svg>
        </RouterLink>
        <RouterLink class="icon-btn" :to="homePath" aria-label="返回主页" title="返回主页">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true">
            <path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z" />
          </svg>
        </RouterLink>
      </header>

      <div class="columns">
        <!-- 侧栏 -->
        <Teleport :to="filterHost ?? 'body'" :disabled="!mobileLayout || !filterHost">
        <aside
          ref="sidebar"
          id="blog-filters"
          class="sidebar glass enter"
          :class="{ 'is-open': filtersOpen }"
          style="--d: 0.12s"
          aria-label="文章筛选、导航与订阅"
          @keydown.esc="escapeMobileFilters"
        >
          <button v-if="mobileLayout" class="clear-btn filter-close" type="button" @click="closeMobileFilters(true)">收起筛选</button>
          <div class="side-section" aria-labelledby="blog-history-title">
            <h2 id="blog-history-title" class="side-title">最近搜索</h2>
            <p id="blog-search-help" class="side-empty">筛选已加载内容；Enter 查找更多。最近 6 条存本机。</p>
            <p v-if="historySessionOnly" class="side-empty" role="status">历史记录存储不可用，更改仅在本次浏览中保留。</p>
            <p v-if="!searchHistory.length" class="side-empty">还没有搜索记录</p>
            <ul v-else ref="historyList" class="history-list" aria-labelledby="blog-history-title">
              <li v-for="(text, index) in searchHistory" :key="text" class="history-row">
                <button class="tag-chip history-term" :class="{ 'is-history-focused': focusedHistory === text }"
                  data-history-term type="button" :aria-label="`选用搜索记录：${text}，仅筛选已加载文章`"
                  @focus="focusedHistory = text" @blur="focusedHistory = ''"
                  @keydown="onHistoryKeydown($event, index)" @click="selectHistory(text)">{{ text }}</button>
                <button class="clear-btn" type="button" :aria-label="`删除搜索记录：${text}`" @click="removeHistory(text)">删除</button>
              </li>
            </ul>
            <button v-if="searchHistory.length" class="clear-btn" type="button" @click="removeHistory()">清空搜索记录</button>
            <div v-if="removedSearchHistory.length" class="history-undo">
              <span role="status">搜索记录已删除</span>
              <button class="clear-btn" type="button" @click="undoHistoryRemoval">撤销删除</button>
            </div>
          </div>
          <section class="side-section" aria-labelledby="blog-tags-title">
            <h2 id="blog-tags-title" class="side-title">已加载标签云</h2>
            <p class="side-empty">标签与数量来自已加载文章{{ hasMore ? '，加载后会继续补充' : '' }}。</p>
            <p v-if="!loading && !errorText && allTags.length === 0" class="side-empty">已加载文章暂无标签</p>
            <div class="tag-chips">
              <button
                v-for="tag in allTags"
                :key="tag.name"
                class="tag-chip"
                :class="{ 'is-active': activeTag === tag.name }"
                :aria-pressed="activeTag === tag.name"
                :aria-label="`${tag.name}，已加载 ${tag.count} 篇`"
                type="button"
                @click="toggleTag(tag.name)"
              >
                {{ tag.name }} <span class="tag-count">{{ tag.count }}</span>
              </button>
            </div>
          </section>
          <section v-if="posts.length || !loading" ref="collectionSection" class="side-section" aria-labelledby="blog-collections-title">
            <h2 id="blog-collections-title" class="side-title">专栏与系列</h2>
            <p class="side-empty">{{ hasMore ? `仅统计已加载 ${posts.length} 篇，之后加载可能变化。` : `统计全部 ${posts.length} 篇公开文章。` }}<template v-if="collectionGroupsTruncated">每次最多展示 {{ COLLECTION_DISPLAY_LIMIT }} 组，可继续展开已加载合集。</template></p>
            <div class="collection-browser">
              <label>查找合集<input v-model="collectionSearch" type="search" maxlength="80" placeholder="已加载的合集名称" /></label>
              <label>合集类型<select v-model="collectionKind"><option value="all">全部合集</option><option value="series">系列</option><option value="column">专栏</option></select></label>
              <label>合集排序<select v-model="collectionOrder"><option value="loaded">摘要出现顺序</option><option value="count">已加载篇数优先</option></select></label>
            </div>
            <p class="side-empty" role="status">匹配 {{ browsableCollectionGroups.length }} 组，显示 {{ visibleCollectionGroups.length }} 组。查找、排序和展开只使用已加载摘要。</p>
            <p v-if="!visibleCollectionGroups.length" class="side-empty">{{ collectionGroups.length ? '没有匹配的已加载合集，请修改合集名称或类型。' : '当前已加载文章中暂无“专栏:”或“系列:”标签。' }}</p>
            <ul v-else class="collection-list">
              <li v-for="collection in visibleCollectionGroups" :key="collection.key">
                <button
                  class="tag-chip collection-chip"
                  :class="{ 'is-active': selectedCollectionKey === collection.key }"
                  :aria-pressed="selectedCollectionKey === collection.key"
                  :aria-label="`${collection.kindLabel}：${collection.name}，已加载 ${collection.count} 篇`"
                  data-collection-option
                  type="button"
                  @click="selectCollection(collection.tag)"
                >
                  <span>{{ collection.kindLabel }} · {{ collection.name }}</span>
                  <span class="tag-count">{{ collection.count }}</span>
                </button>
              </li>
            </ul>
            <button v-if="collectionGroupsTruncated" type="button" class="tag-chip" @click="collectionVisibleLimit += COLLECTION_DISPLAY_LIMIT">展开更多已加载合集</button>
          </section>
          <nav class="side-nav" aria-label="博客导航">
            <RouterLink v-for="(label, path) in navigation" :key="path" class="side-link" :to="path">{{ label }}</RouterLink>
          </nav>

          <details class="archive-disclosure" @toggle="feedOpen = ($event.currentTarget as HTMLDetailsElement).open">
            <summary>打开博客订阅</summary>
            <component :is="feedLinksComponent" v-if="feedOpen" />
          </details>

          <!-- 公告 -->
          <div class="side-notice enter" style="--d: 0.08s">
            <h2 class="side-title">公告</h2>
            <p class="notice-text">{{ notice }}</p>
          </div>

          <div class="side-now">
            <h2 class="side-title">此刻</h2>
            <p class="now-text">{{ nowText }}</p>
          </div>
        </aside>
        </Teleport>

        <!-- 主区 -->
        <div class="main">
          <!-- 个人卡 -->
          <section class="profile glass enter" style="--d: 0.16s">
            <img v-if="brandAvatar" class="profile-avatar" :src="brandAvatar" alt="" width="64" height="64" loading="lazy" decoding="async" />
            <div class="profile-text">
              <h1 class="profile-name">{{ siteConfig.name }} の Blog</h1>
              <p class="profile-motto">「{{ siteConfig.quote }}」</p>
            </div>
            <SocialLinks class="profile-socials" />
          </section>

          <details ref="listTools" class="archive-disclosure visitor-tools-disclosure" :open="listToolsOpen" @click="toggleListTools" @keydown="escapeListTools">
            <summary>更多本机工具与站点信息</summary>
            <div v-if="listToolsOpen" class="visitor-tools-content">
              <p class="discovery-note">搜索、筛选、收藏和阅读文章无需打开此处。下面的功能只在当前浏览器运行，不修改公开文章；打开后才加载对应工具。</p>
              <details class="archive-disclosure" @toggle="optionsOpen = ($event.currentTarget as HTMLDetailsElement).open">
                <summary>热门词 · 搜索历史 · 组合筛选与本机方案{{ refined ? ' · 已启用' : '' }}</summary>
                <BlogSearchOptions v-if="optionsOpen" :filters="currentFilters" :decode="decodeClauses"
                  :tags="savedOnly ? savedTags : allTags" :posts="savedOnly ? savedPosts : posts"
                  :history="searchHistory" :can-undo="!!removedSearchHistory.length" :session-only="historySessionOnly"
                  @apply="applyFilters" @remove="removeHistory" @undo="undoHistoryRemoval" />
              </details>
              <details class="archive-disclosure" @toggle="queueOpen = ($event.currentTarget as HTMLDetailsElement).open">
                <summary>本机阅读清单 · 离线全文搜索 · 订阅提醒</summary>
                <BlogReadingQueue v-if="queueOpen" :posts="posts" :results="filteredPosts" :saved="savedSlugs" />
              </details>
              <details v-if="!loading && !errorText" class="archive-disclosure" @toggle="openArchive">
                <summary>年度归档</summary>
                <component :is="archivePanel" v-if="archivePanel" v-model="archiveFilter" :posts="posts" :partial="hasMore" />
                <p v-else-if="archiveLoading" role="status">正在加载年度归档…</p>
                <button v-else-if="archiveError" class="saved-filter" type="button" @click="openArchive()">年度归档加载失败，重试</button>
              </details>
              <details v-if="!loading && !errorText" ref="reportDetails" class="archive-disclosure" @toggle="toggleReadingReport">
                <summary>本机阅读年报</summary>
                <component :is="reportPanel" v-if="reportOpen && reportPanel" :open="reportOpen" @close="closeReadingReport" />
                <p v-else-if="reportLoading" role="status">正在加载本机阅读年报…</p>
                <p v-else-if="reportError" role="status">年报工具加载失败，请收起后重试。</p>
              </details>
              <details class="archive-disclosure" @toggle="infoOpen = ($event.currentTarget as HTMLDetailsElement).open">
                <summary>站点信息与已加载文章统计</summary>
                <BlogListInfo v-if="infoOpen" :posts="posts" :has-more="hasMore" :tag-count="allTags.length" :format-date="formatDate" />
              </details>
            </div>
          </details>

          <BlogCollectionDirectory v-if="selectedCollectionInfo" :key="selectedCollectionInfo.tag"
            :collection="selectedCollectionInfo" :posts="posts" :format-date="formatDate" />
          <section class="posts glass enter" style="--d: 0.22s" :aria-busy="loading || loadingMore">
            <header ref="resultsHeader" class="posts-header">
              <div class="posts-heading">
                <p class="section-kicker">文字存档</p>
                <h2 class="section-title">{{ selectedCollectionInfo ? `${selectedCollectionInfo.kindLabel}：${selectedCollectionInfo.name}` : savedOnly ? '我的收藏' : listFiltering ? '筛选结果' : '文章与随笔' }}</h2>
              </div>
              <button v-if="selectedCollection" class="saved-filter collection-back" type="button" @click="returnToCollectionIndex">返回专栏与系列</button>
              <button ref="savedToggle" class="saved-filter" type="button" :aria-pressed="savedOnly"
                title="只看本机收藏的文章" @click="savedOnly = !savedOnly">
                <svg viewBox="0 0 24 24" width="15" height="15" stroke="currentColor" stroke-width="1.8"
                  :fill="savedOnly ? 'currentColor' : 'none'" stroke-linejoin="round" aria-hidden="true">
                  <path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4z" />
                </svg>
                只看收藏
              </button>
              <span class="posts-count" aria-live="polite" aria-atomic="true">
                当前显示 {{ filteredPosts.length }} 篇
                <template v-if="activeTag">· {{ activeTag }}</template>
                <template v-if="selectedCollection">· {{ selectedCollection }}</template>
                <span v-if="search" class="query-label">· “{{ search }}”</span>
                <span v-if="archiveFiltering">· {{ archiveLabel }}（本次列表）</span>
                <button
                  v-if="activeTag || search || selectedCollection || archiveFiltering || refined"
                  class="clear-btn"
                  type="button"
                  @click="clearResultFilters"
                >
                  清除筛选
                </button>
              </span>
            </header>
            <p id="blog-discovery-scope" class="discovery-note" role="status">{{ discoveryScope }}</p>
            <p v-if="searchTooLong" class="discovery-note" role="status">关键词最多 80 字，请缩短后再搜索；超长关键词不会匹配或高亮。</p>
            <div v-if="readUnavailable" class="bookmark-note">
              <p role="status" aria-live="polite">本机收藏存储暂时无法读取；当前筛选沿用本次页面已知的收藏状态，请重试核对。</p>
              <button ref="bookmarkRetryButton" class="saved-filter" type="button" @click="retryBookmarkRead">重试读取本机收藏</button>
            </div>
            <p v-else-if="sessionOnly" class="bookmark-note" role="status">收藏仅在本次浏览中保留。</p>
            <div v-if="searchMode === 'phrase' && search.trim() && filteredPosts.length && !loading && !errorText" class="search-location-bar" aria-label="搜索高亮位置导航">
              <span role="status" aria-live="polite">{{ activeSearchLocation < 0 ? `已加载结果中 ${searchLocationCount} 处高亮` : `第 ${activeSearchLocation + 1} / ${searchLocationCount} 处 · ${searchLocationLabel}` }}</span>
              <div class="search-location-actions">
                <button class="tag-chip" type="button" :disabled="!searchLocationCount" @click="navigateSearchLocation(-1)">上一处</button>
                <button class="tag-chip" type="button" :disabled="!searchLocationCount" @click="navigateSearchLocation(1)">下一处</button>
                <button v-if="activeSearchLocation >= 0" class="tag-chip" type="button" @click="openSearchLocation()">阅读此篇</button>
              </div>
              <small>F3 / Shift+F3 切换；高亮处 Enter 阅读，Escape 回到搜索。不加载正文。</small>
            </div>

            <div v-if="loading" class="post-list" aria-hidden="true">
              <div v-for="n in 3" :key="n" class="post-card is-ghost">
                <span class="skeleton sk-title"></span>
                <span class="skeleton sk-line"></span>
                <span class="skeleton sk-line is-short"></span>
              </div>
            </div>
            <div v-else-if="errorText" class="state" role="alert">
              <p>{{ errorText }}</p>
              <button class="btn ghost" type="button" @click="loadInitial">重试</button>
            </div>
            <div v-else-if="filteredPosts.length === 0" class="state">
              <BlogListEmpty :saved-only="savedOnly" :has-saved="!!savedSlugs.size" :bookmarks-unavailable="readUnavailable" :filtering="listFiltering"
                :has-posts="!!posts.length" :has-more="hasMore" :searching="!!search.trim() && !searchTooLong"
                :has-facets="!!(activeTag || selectedCollection || archiveFiltering)"
                @relax="relaxSearchFacets" @show-all="savedOnly = false; searchInput?.focus()" @edit="searchInput?.focus()" />
              <ul v-if="searchSuggestions.length && !readUnavailable" class="search-suggestions" aria-label="已加载标签建议">
                <li v-for="suggestion in searchSuggestions" :key="`${suggestion.kind}:${suggestion.value}`">
                  <button class="tag-chip suggestion-chip" type="button" :aria-label="`按已加载${suggestion.kind === 'collection' ? '专栏或系列' : '标签'}筛选：${suggestion.label}，${suggestion.count} 篇`" @click="selectSearchSuggestion(suggestion)">
                    <span>{{ suggestion.label }}</span><span class="tag-count">{{ suggestion.count }}</span>
                  </button>
                </li>
              </ul>
              <p v-if="moreResults" role="status">{{ loadingMore ? '正在查找更多文章…' : '还有文章未加载，可用下方按钮继续；每次查找最多读取 3 批摘要。' }}</p>
              <button v-if="filtering || savedOnly" class="btn ghost" type="button" @click="resetFilters">清除全部筛选，浏览文章</button>
              <RouterLink v-else :to="homePath" class="btn ghost">返回主页</RouterLink>
            </div>
            <ul v-else ref="postList" class="post-list">
              <li v-for="(post, i) in filteredPosts" :key="post.slug" v-reveal
                class="post-card spotlight" :data-search-title="post.title" :data-search-slug="post.slug" :style="{ '--rd': `${(i % 6) * 0.06}s` }">
                  <div class="post-title-row">
                    <h3 class="post-title" data-search-location="标题"><RouterLink class="read-post" :to="searchArticleTarget(post.slug)"><BlogSearchHighlight :text="post.title" :query="search" @ready="scheduleSearchLocations" /></RouterLink></h3>
                    <BlogBookmarkButton :title="post.title" :saved="savedSlugs.has(post.slug)" @toggle="toggleCardBookmark(post.slug)" />
                  </div>
                  <p v-if="post.summary" class="post-summary" data-search-location="摘要"><BlogSearchHighlight :text="post.summary" :query="search" @ready="scheduleSearchLocations" /></p>
                  <p class="post-meta">
                    <span class="post-author" data-search-location="作者"><BlogSearchHighlight :text="authorName(post.author)" :query="search" @ready="scheduleSearchLocations" /></span>
                    <template v-if="formatDate(post.created_at)">
                      <span class="meta-dot" aria-hidden="true">·</span>
                      <span>{{ formatDate(post.created_at) }}</span>
                    </template>
                    <BlogPostTags :tags="post.tags" :active-tag="activeTag" @toggle="name => activeTag = activeTag === name ? '' : name" />
                  </p>
                  <p v-if="matchingSearchTags(post.tags).length" class="search-tag-matches" data-search-location="标签">
                    命中标签：<span v-for="tag in matchingSearchTags(post.tags)" :key="tag"><BlogSearchHighlight :text="tag" :query="search" @ready="scheduleSearchLocations" /></span>
                  </p>
              </li>
            </ul>
            <div v-if="unavailableSavedSlugs.length" class="load-more">
              <span class="bookmark-note">{{ unavailableSavedSlugs.length }} 篇收藏已不在公开文章中。</span>
              <button class="btn ghost" type="button" @click="clearUnavailableBookmarks">清理失效收藏</button>
            </div>
            <p v-if="loadMoreError && moreResults" class="state" role="alert">{{ loadMoreError }}</p>
            <div v-if="!loading && !errorText && moreResults" class="load-more" :aria-busy="loadingMore">
              <button class="btn ghost" type="button" :disabled="loadingMore" @click="loadMore">
                {{ loadingMore ? (listFiltering || savedOnly ? '正在查找…' : '正在加载…') : loadMoreError ? '重试加载' : filtering ? '继续查找更多结果' : savedOnly ? '继续查找收藏' : '加载更多文章' }}
              </button>
            </div>
          </section>
        </div>
      </div>
    </main>

    <PageFooter class="enter" style="--d: 0.5s" />
  </div>
</template>

<style scoped>
.search-location-bar {
  display: grid;
  gap: 10px;
  margin: 12px 0 18px;
  font-size: 13px;
  overflow-wrap: anywhere;
}
.search-location-actions, .history-undo, .search-tag-matches {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}
.search-location-actions .tag-chip { min-height: 40px; }
.search-location-actions .tag-chip:disabled { opacity: 0.5; cursor: default; }
.search-location-bar small { color: var(--blog-ink); }
.history-undo { font-size: 12px; margin-top: 8px; }
.search-tag-matches { margin-top: 10px; font-size: 12.5px; color: var(--blog-ink); }
.blog-page {
  color: var(--text-normal);
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  position: relative;
  z-index: 1;
  padding: 4vh 16px 0;
}

.shell {
  width: min(1180px, 100%);
  margin: 0 auto;
  flex: 1;
  display: grid;
  gap: 20px;
  align-content: start;
}

/* ---------- 顶栏 ---------- */
.topbar {
  position: sticky;
  top: 16px;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 16px;
  background: rgba(13, 18, 42, 0.72);
  backdrop-filter: blur(18px) saturate(1.6);
  -webkit-backdrop-filter: blur(18px) saturate(1.6);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: var(--radius-chip);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.12),
    0 10px 30px rgba(2, 6, 23, 0.35);
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}

.brand-avatar,
.profile-avatar {
  object-fit: cover;
  box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.12);
}
.brand-avatar { width: 44px; height: 44px; border-radius: 12px; }

.brand-name {
  font-family: 'Pacifico', 'Segoe Script', cursive;
  font-size: 21px;
  color: var(--blog-ink-strong);
}

.search-field {
  position: relative;
  flex: 1;
  min-width: 0;
  max-width: 460px;
  margin: 0 auto;
}

.search {
  width: 100%;
  min-width: 0;
  height: 44px;
  padding: 9px 44px 9px 16px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(2, 6, 23, 0.25);
  box-shadow:
    inset 0 2px 5px rgba(2, 6, 23, 0.35),
    inset 0 -1px 1px rgba(255, 255, 255, 0.08);
  color: var(--blog-ink-strong);
}

.search::placeholder {
  color: var(--text-dim);
}

.search:focus-visible {
  outline: 2px solid var(--accent-soft);
  outline-offset: 2px;
  border-color: var(--accent);
  box-shadow:
    inset 0 2px 5px rgba(2, 6, 23, 0.35),
    0 0 0 3px rgba(129, 140, 248, 0.25);
}

.search::-webkit-search-cancel-button {
  -webkit-appearance: none;
}

.search-clear {
  position: absolute;
  top: 0;
  right: 0;
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--text-normal);
  cursor: pointer;
  touch-action: manipulation;
}

.search-clear:focus-visible {
  outline-offset: -5px;
}

.icon-btn {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.05);
  color: var(--text-normal);
  cursor: pointer;
  touch-action: manipulation;
  transition:
    background 0.2s,
    color 0.2s;
}

.icon-btn:focus-visible,
.icon-btn.is-active,
.icon-btn[aria-expanded='true'] {
  background: var(--glass-hover);
  color: var(--blog-ink-strong);
}

.filter-toggle {
  display: none;
}

.filter-host { display: contents; }

@media (hover: hover) and (pointer: fine) {
  .icon-btn:hover,
  .search-clear:hover {
    background: var(--glass-hover);
    color: var(--blog-ink-strong);
  }
}

/* ---------- 双栏 ---------- */
.columns {
  display: grid;
  grid-template-columns: 264px minmax(0, 1fr);
  gap: 20px;
  /* 侧栏与主列等高，底边对齐 */
  align-items: stretch;
}

/* 长文章列表旁的固定侧栏。 */
@media (min-width: 901px) {
  .sidebar {
    position: sticky;
    top: 92px;
    max-height: calc(100vh - 118px);
    overflow: auto;
  }
}

/* ---------- 侧栏 ---------- */
.sidebar {
  min-width: 0;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.side-nav {
  display: grid;
  gap: 4px;
}

.side-link {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 8px 12px;
  border-radius: 10px;
  font-size: 13.5px;
  color: var(--text-normal);
  transition:
    background 0.2s,
    color 0.2s;
}

.side-link:hover {
  background: var(--glass-hover);
  color: var(--blog-ink-strong);
}

.side-notice {
  padding: 12px 14px;
  border-radius: 12px;
  background: rgba(129, 140, 248, 0.1);
  border: 1px solid rgba(129, 140, 248, 0.22);
}

.notice-text,
.now-text {
  font-size: 13px;
  line-height: 1.7;
}
.notice-text { margin-top: 6px; }
.now-text { margin-top: 8px; }

.side-section {
  display: grid;
  gap: 8px;
  padding-bottom: 14px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.12);
}

.side-title,
.side-empty {
  font-size: 12.5px;
  color: var(--text-dim);
}
.side-title { font-weight: 600; letter-spacing: 0; }

.history-list { list-style: none; display: grid; gap: 4px; }
.history-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
.history-term { flex: 1; min-width: 0; text-align: start; min-height: 44px; overflow-wrap: anywhere; }
.history-term.is-history-focused { outline: 2px solid var(--blog-accent-soft); outline-offset: 2px; }
.history-row .clear-btn { min-height: 44px; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
.history-row .clear-btn { flex-shrink: 0; }

.tag-count {
  margin-inline-start: 4px;
  font-size: 12px;
  color: var(--blog-ink-muted);
  font-variant-numeric: tabular-nums;
}

.tag-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.collection-list,
.search-suggestions {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.collection-chip,
.suggestion-chip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  min-width: 0;
  min-height: 48px;
  text-align: start;
  overflow-wrap: anywhere;
}

.tag-chip {
  min-height: 44px;
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
  color: var(--text-normal);
  font-size: 12.5px;
  cursor: pointer;
  transition:
    background 0.2s,
    color 0.2s;
}

.tag-chip:hover {
  background: var(--glass-hover);
}

.tag-chip.is-active {
  background: color-mix(in srgb, var(--blog-accent) 20%, transparent);
  border-color: var(--blog-accent);
  color: var(--blog-ink-strong);
}

.side-now {
  /* 钉在侧栏底部，内容少时也和右列对齐 */
  margin-top: auto;
  padding-top: 14px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}

/* ---------- 主区卡片 ---------- */
.main {
  display: grid;
  gap: 20px;
  min-width: 0;
}

.profile {
  display: flex;
  align-items: center;
  gap: 18px;
  flex-wrap: wrap;
}

.profile-avatar { width: 64px; height: 64px; border-radius: 16px; }

.profile-text {
  flex: 1;
  min-width: min(200px, 100%);
}

.profile-name {
  font-size: 21px;
  font-weight: 700;
  color: var(--blog-ink-strong);
}

.profile-motto {
  margin-top: 4px;
  font-size: 13.5px;
  color: var(--text-dim);
}

.profile-socials {
  gap: 10px;
}

.archive-disclosure { min-width: 0; }
.visitor-tools-disclosure { margin-top: 18px; padding: 0 14px; border: 1px solid var(--blog-line); border-radius: 10px; background: rgba(255,255,255,.025); }
.visitor-tools-disclosure > summary { color: var(--blog-ink-strong); }
.visitor-tools-content { min-width: 0; padding-bottom: 8px; }
.visitor-tools-content > .archive-disclosure { margin-top: 10px; border-top: 1px solid var(--blog-line); }
.visitor-tools-content > .archive-disclosure:first-of-type { margin-top: 0; }
.visitor-tools-content .discovery-note { margin: 4px 0 10px; }
.archive-disclosure summary:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 2px; }
.archive-disclosure summary { min-height: 44px; padding: 10px 12px; line-height: 24px; cursor: pointer; }

.section-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-dim);
  letter-spacing: 0;
}

.profile,
.posts { padding: 22px 26px; }

/* ---------- 文章列表 ---------- */
.posts { display: grid; gap: 16px; }

.posts-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--blog-line);
}

.posts-heading { display: grid; gap: 4px; }
.section-kicker {
  color: var(--blog-ink-muted);
  font-size: 11px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.posts-header .section-title {
  color: var(--blog-ink-strong);
  font-size: clamp(19px, 2.2vw, 24px);
  line-height: 1.25;
}
.discovery-note {
  margin-top: -8px;
  color: var(--blog-ink-muted);
  font-size: 12.5px;
  line-height: 1.6;
}

.posts-count {
  font-size: 12.5px;
  color: var(--text-dim);
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.saved-filter {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-right: auto;
  min-height: 44px;
  padding: 0 9px;
  border: 1px solid transparent;
  border-radius: var(--radius-chip);
  background: transparent;
  color: var(--text-normal);
  font-size: 13px;
  cursor: pointer;
}
.collection-back { margin-right: 0; }
.collection-browser { display: grid; gap: 8px; margin-block: 10px; }
.collection-browser label { display: grid; gap: 4px; color: var(--blog-ink-muted); font-size: 12px; }
.collection-browser input, .collection-browser select { width: 100%; max-width: 100%; min-width: 0; min-height: 44px; padding: 8px; border: 1px solid var(--blog-line); border-radius: 8px; background: var(--surface-0, #111827); color: var(--blog-ink-strong); font: inherit; }
.collection-browser input:focus-visible, .collection-browser select:focus-visible { outline: 2px solid var(--blog-accent-soft); outline-offset: 2px; }
.saved-filter[aria-pressed='true'] {
  border-color: rgba(255, 255, 255, .25);
  background: rgba(255, 255, 255, .08);
  color: var(--blog-ink-strong);
}
.saved-filter:focus-visible { outline: 2px solid currentColor; }
@media (hover: hover) {
  .saved-filter:hover { background: var(--glass-hover); }
}
.bookmark-note { font-size: 13px; color: var(--text-normal); }
.post-title-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.post-title-row .bookmark-button { margin: -10px -9px -10px 0; }

.query-label {
  max-width: min(34vw, 260px);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.clear-btn {
  min-width: 44px;
  min-height: 44px;
  padding: 6px 4px;
  border: none;
  background: none;
  font-size: 12.5px;
  color: var(--accent);
  cursor: pointer;
}

.clear-btn:hover {
  text-decoration: underline;
}

.brand:focus-visible, .side-link:focus-visible, .tag-chip:focus-visible,
.clear-btn:focus-visible, .btn.ghost:focus-visible {
  outline: 2px solid var(--accent-soft);
  outline-offset: 2px;
}
.filter-close { justify-self: start; }

.state {
  display: grid;
  justify-items: center;
  gap: 12px;
  padding: 20px;
  text-align: center;
  color: var(--text-dim);
}

.post-list {
  list-style: none;
  display: grid;
  min-width: 0;
  gap: 14px;
}

.post-card {
  position: relative;
  isolation: isolate;
  display: block;
  padding: var(--blog-space-5);
  border-radius: var(--radius-chip);
  /* A restrained dark veil keeps metadata legible over the moving backdrop. */
  background: rgba(8, 14, 32, 0.22);
  border: 1px solid var(--blog-line);
  transition: background 0.25s var(--ease-spring);
}

/* 整卡阅读热区在标签下方；标题链接和标签各自接受键盘焦点。 */
.read-post::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: var(--radius-chip);
}
.read-post:focus-visible::after { outline: 2px solid currentColor; outline-offset: 2px; }
@media (hover: hover) {
  .post-card:has(.read-post:hover) { background: var(--glass-hover); }
  .read-post:hover { text-decoration: underline; text-underline-offset: 4px; }
}

/* 加载中的骨架卡 */
.post-card.is-ghost {
  display: grid;
  gap: 12px;
  pointer-events: none;
}

.sk-title {
  width: 45%;
  height: 16px;
}

.sk-line {
  width: 92%;
  height: 12px;
}

.sk-line.is-short {
  width: 30%;
  height: 11px;
}

.post-title {
  font-size: clamp(17px, 1.65vw, 20px);
  font-weight: 700;
  line-height: 1.45;
  color: var(--blog-ink-strong);
  text-shadow: 0 1px 12px rgba(4, 10, 26, 0.38);
}

.post-title,
.post-summary,
.profile-name,
.profile-motto,
.notice-text,
.now-text,
.tag-chip {
  overflow-wrap: anywhere;
}

.post-summary {
  margin-top: 10px;
  font-size: 14px;
  line-height: 1.75;
  color: var(--blog-ink);
  text-shadow: 0 1px 10px rgba(4, 10, 26, 0.34);
}

.post-author {
  color: var(--blog-ink-strong);
  font-weight: 600;
}

.post-meta {
  margin-top: 10px;
  font-size: 12.5px;
  color: var(--text-dim);
  text-shadow: 0 1px 8px rgba(4, 10, 26, 0.3);
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  overflow-wrap: anywhere;
  gap: 8px;
}

.load-more {
  display: flex;
  justify-content: center;
  padding-top: 4px;
}

.btn.ghost {
  min-height: 44px;
  padding: 9px 18px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.06);
  color: var(--text-normal);
  cursor: pointer;
  transition: background 0.2s, color 0.2s, transform 0.25s var(--ease-spring);
}

.btn.ghost:hover:not(:disabled) {
  background: var(--glass-hover);
  color: var(--blog-ink-strong);
  transform: translateY(-1px);
}

/* ---------- 移动端 ---------- */
@media (max-width: 900px) {
  .topbar {
    top: 10px;
    flex-wrap: wrap;
    gap: 8px;
  }

  .brand {
    margin-right: auto;
    gap: 8px;
  }

  .brand-avatar {
    width: 36px;
    height: 36px;
  }

  .search-field {
    order: 3;
    flex-basis: 100%;
    max-width: none;
  }

  .search {
    font-size: 16px;
  }

  .filter-toggle {
    display: grid;
  }

  .columns {
    grid-template-columns: 1fr;
  }

  .sidebar {
    position: static;
    display: none;
  }

  .sidebar.is-open {
    display: flex;
    position: absolute;
    inset: calc(100% + 6px) 0 auto;
    max-height: min(56dvh, calc(100dvh - 154px), 480px);
    overflow-y: auto;
    overscroll-behavior: contain;
    background: #182034;
    box-shadow: 0 12px 28px rgba(2, 6, 23, 0.45);
    animation: none;
  }

  .posts-header {
    scroll-margin-top: 144px;
  }

  .profile {
    display: grid;
    grid-template-columns: 48px minmax(0, 1fr);
    gap: 16px;
    padding-top: 18px;
    padding-bottom: 18px;
  }

  .profile-avatar {
    width: 48px;
    height: 48px;
    border-radius: 12px;
  }

  .profile-text {
    min-width: 0;
  }

  .profile-socials {
    grid-column: 1 / -1;
    justify-content: flex-start;
  }

  .profile-name {
    font-size: 19px;
  }

  .profile-motto {
    line-height: 1.65;
  }

}

@media (max-width: 520px) {
  .blog-page {
    padding-top: 16px;
  }

  .brand-name {
    font-size: 19px;
  }

  .profile,
  .posts {
    padding-left: 18px;
    padding-right: 18px;
  }

  .profile-socials { width: 100%; }

  .post-meta { row-gap: 3px; }

  .post-card {
    padding: 16px;
  }
}
</style>
