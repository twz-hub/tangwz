<script setup lang="ts">
import { computed, defineAsyncComponent, h, nextTick, onMounted, onUnmounted, ref, shallowRef, watch, type Component } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter, type LocationQueryRaw, type LocationQueryValue, type RouteLocationRaw } from 'vue-router'

const SocialLinks = defineAsyncComponent(() => import('@/components/SocialLinks.vue'))
const PageFooter = defineAsyncComponent(() => import('@/components/PageFooter.vue'))
const BlogListEmpty = defineAsyncComponent({
  loader: () => import('@/components/BlogListEmpty.vue'),
  errorComponent: () => h('p', { role: 'status' }, '暂无匹配文章，请修改筛选条件。'),
})
const BlogPostTags = defineAsyncComponent(() => import('@/components/BlogPostTags.vue'))
const BlogBookmarkButton = defineAsyncComponent(() => import('@/components/BlogBookmarkButton.vue'))
import { coupleConfig } from '@/config'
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
import { parseBlogCollectionTag } from '@/lib/blog-collections-minimal'
import { suggestLoadedBlogFilters } from '@/lib/blog-search-suggestions'
const siteConfig = useSiteConfig()
const { homePath } = useProfileHome()
const siteSettings = useSiteSettings()
const coupleProfile = useCoupleProfile()
const route = useRoute()
const router = useRouter()
trackBlogBrowseNavigation(router)
const restored = takeBlogBrowseSnapshot()

function queryText(value: LocationQueryValue | LocationQueryValue[] | undefined): string {
  return typeof value === 'string' ? value : ''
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
function applyFilters(filters: BlogFilters): void {
  searchMode.value = filters.match
  searchScope.value = filters.in
  searchOrder.value = filters.sort
  searchClauses.value = filters.where
}

const { savedSlugs, sessionOnly, toggleBookmark, removeBookmarks } = useBlogBookmarks()
const savedToggle = ref<HTMLButtonElement>()
const postList = ref<HTMLUListElement>()
const searchInput = ref<HTMLInputElement>()
const SEARCH_TEXT_LIMIT = 80
const searchTooLong = computed(() => search.value.length > SEARCH_TEXT_LIMIT)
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
  [],
))

function submitSearch(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229 || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
    || searchTooLong.value || !search.value.trim() || /[\ud800-\udfff]/u.test(search.value)) return
  event.preventDefault()
  void syncQuery()
  void loadMore()
}

function resetFilters(): void {
  savedOnly.value = false
  clearResultFilters()
}

const filtering = computed(() => Boolean(searchTooLong.value || search.value.trim() || activeTag.value || selectedCollection.value || refined.value))
const listFiltering = computed(() => filtering.value)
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
const discoveryScope = computed(() => loading.value || errorText.value ? '' : `${posts.value.length} 篇，${savedOnly.value ? '本机收藏' : paginationLimitReached.value ? '已加载范围达上限' : hasMore.value ? '已加载范围内筛选' : '公开文章'}`)
const nextOffset = ref(restored?.nextOffset ?? 0)
let disposed = false
let queryTimer: ReturnType<typeof setTimeout> | undefined
let syncingQuery: ReturnType<typeof urlFilters> | undefined
const requests = new AbortController()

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
  search.value = queryText(route.query.q)
  activeTag.value = queryText(route.query.tag)
  savedOnly.value = queryText(route.query.saved) === '1'
  selectedCollection.value = parseBlogCollectionTag(queryText(route.query.collection))?.tag ?? ''
  applyFilters({ ...currentFilters.value, ...refinements(route.query) })
})

function clearSearch(): void {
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
  // The clear button disappears; keep focus on a stable search control.
  clearSearch()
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
      loadMoreError: loadMoreError.value,
    })
  } else clearBlogBrowseSnapshot()
})
onUnmounted(() => {
  disposed = true
  resetSearchLocation()
  searchLocations = []
  cancelQueryTimer()
  requests.abort()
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
watch(activeTag, tag => {
  if (tag === queryText(route.query.tag)) return
  scheduleQuery()
  if (tag) void loadMore()
})
watch(selectedCollection, collection => {
  if (collection === queryText(route.query.collection).trim()) return
  scheduleQuery()
  if (collection) void loadMore()
})
watch(savedOnly, saved => {
  if (saved === (queryText(route.query.saved) === '1')) return
  void syncQuery()
  if (saved && missingSavedSlugs.value.length > 0) void loadMore()
})
watch(savedSlugs, () => {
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
// Suggestions retain the saved-only filter and use only loaded article tags.
const savedPosts = computed(() => posts.value.filter(post => savedSlugs.value.has(post.slug)))
const savedTags = computed(() => countTags(savedPosts.value))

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
  const alternateCollection = collection[2] ? collection.slice(0, 2) + (collection[2] === ':' ? '：' : ':') + collection.slice(3) : ''
  const source = savedOnly.value ? savedPosts.value : posts.value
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
watch([search, activeTag, selectedCollection, savedOnly, searchMode, searchScope, searchOrder, searchClauses], resetSearchLocation, { flush: 'sync', deep: true })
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
  searchInput.value?.focus()
}

function selectSearchSuggestion(suggestion: { value: string }): void {
  activeTag.value = suggestion.value
  selectedCollection.value = ''
  // The selected suggestion disappears with the empty state; retain keyboard focus.
  void nextTick(() => { if (!disposed) searchInput.value?.focus() })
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
            :maxlength="SEARCH_TEXT_LIMIT"
            placeholder="搜索标题、摘要、标签或作者…"
            aria-label="搜索文章"
            aria-describedby="blog-discovery-scope blog-search-keyboard-help"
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
        <span id="blog-search-keyboard-help" class="sr-only">最多 80 字；Enter 查找更多。F3 下一处高亮，Shift+F3 上一处；高亮处 Enter 阅读该文章，Escape 返回搜索框。</span>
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

          <section class="posts glass enter" style="--d: 0.22s" :aria-busy="loading || loadingMore">
            <header class="posts-header">
              <div class="posts-heading">
                <p class="section-kicker">文字存档</p>
                <h2 class="section-title">{{ savedOnly ? '我的收藏' : listFiltering ? '筛选结果' : '文章与随笔' }}</h2>
              </div>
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
                <button
                  v-if="activeTag || search || selectedCollection || refined"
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
            <p v-if="sessionOnly" class="bookmark-note" role="status">收藏仅在本次浏览中保留。</p>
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
              <BlogListEmpty :saved-only="savedOnly" :has-saved="!!savedSlugs.size" :filtering="listFiltering"
                :has-posts="!!posts.length" :has-more="hasMore" :searching="!!search.trim() && !searchTooLong"
                :has-facets="!!(activeTag || selectedCollection)"
                @relax="relaxSearchFacets" @show-all="savedOnly = false; searchInput?.focus()" @edit="searchInput?.focus()" />
              <ul v-if="searchSuggestions.length" class="search-suggestions" aria-label="已加载标签建议">
                <li v-for="suggestion in searchSuggestions" :key="`${suggestion.kind}:${suggestion.value}`">
                  <button class="tag-chip suggestion-chip" type="button" :aria-label="`按已加载标签筛选：${suggestion.label}，${suggestion.count} 篇`" @click="selectSearchSuggestion(suggestion)">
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
.search-location-actions, .search-tag-matches {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}
.search-location-actions .tag-chip { min-height: 40px; }
.search-location-actions .tag-chip:disabled { opacity: 0.5; cursor: default; }
.search-location-bar small { color: var(--blog-ink); }
.search-tag-matches { margin-top: 10px; font-size: 12.5px; color: var(--blog-ink); }
.blog-page {
  --home-font-display: 'Pacifico', 'Segoe Script', 'Comic Sans MS', cursive;
  --home-font-body:
    system-ui,
    -apple-system,
    'Segoe UI',
    'PingFang SC',
    'Hiragino Sans GB',
    'Microsoft YaHei',
    sans-serif;
  font-family: var(--home-font-body);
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

@media (hover: hover) and (pointer: fine) {
  .icon-btn:hover,
  .search-clear:hover {
    background: var(--glass-hover);
    color: var(--blog-ink-strong);
  }
}

.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }

.tag-count {
  margin-inline-start: 4px;
  font-size: 12px;
  color: var(--blog-ink-muted);
  font-variant-numeric: tabular-nums;
}

.search-suggestions {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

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
  font-family: var(--home-font-display);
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
  font-family: var(--home-font-display);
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

.brand:focus-visible, .tag-chip:focus-visible,
.clear-btn:focus-visible, .btn.ghost:focus-visible {
  outline: 2px solid var(--accent-soft);
  outline-offset: 2px;
}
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
  font-family: var(--home-font-display);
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
